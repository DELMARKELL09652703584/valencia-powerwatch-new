import { isPushEndpoint, startAlertWorker } from "./alertWorker.js"
import express from "express"
import dotenv from "dotenv"
import { setVapidDetails, sendNotification } from "web-push"
import { createClient } from "@supabase/supabase-js"

dotenv.config()

const app = express()
app.disable("x-powered-by")

const smallJson = express.json({ limit: "64kb" })
const largeJson = express.json({ limit: "16mb" })

const corsOrigin = process.env.CORS_ORIGIN?.trim() || "*"
app.use((req, res, next) => {
  res.set("Access-Control-Allow-Origin", corsOrigin)
  res.set("Access-Control-Allow-Headers", "Authorization, Content-Type")
  res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
  if (req.method === "OPTIONS") {
    return res.status(204).end()
  }
  return next()
})

const vapidPublicKey = process.env.WEB_PUSH_PUBLIC_KEY?.trim() || ""
const vapidPrivateKey = process.env.WEB_PUSH_PRIVATE_KEY?.trim() || ""
const vapidSubject = process.env.WEB_PUSH_SUBJECT?.trim() || "mailto:admin@valencia-powerwatch.local"
const webPushWebhookUrl = process.env.WEB_PUSH_WEBHOOK_URL?.trim() || ""
const smsWebhookUrl = process.env.ALERT_SMS_WEBHOOK_URL?.trim() || ""
const emailWebhookUrl = process.env.ALERT_EMAIL_WEBHOOK_URL?.trim() || ""
const geminiApiKey = (process.env.GEMINI_API_KEY || "").trim()
const defaultGeminiModel = (process.env.GEMINI_MODEL || process.env.VITE_GEMINI_MODEL || "gemini-2.5-flash").trim()

const nativePushReady = Boolean(vapidPublicKey && vapidPrivateKey)
if (nativePushReady) {
  try {
    setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey)
  } catch (err) {
    console.warn("[PowerWatch API] Invalid VAPID keys, native web-push disabled:", err?.message || err)
  }
}

const supabaseUrl = process.env.SUPABASE_URL
const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY
if (!supabaseUrl || !supabaseKey) {
  throw new Error("Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY).")
}

const authOptions = { persistSession: false, autoRefreshToken: false }
const supabase = createClient(supabaseUrl, supabaseKey, { auth: authOptions })
const announcementColumns = "id, title, body, barangay, category, published_at, created_at, is_demo"

// Lightweight in-memory rate limit for public assistant requests per IP.
const chatBuckets = new Map()
function allowChatRequest(ip) {
  const now = Date.now()
  const key = ip || "unknown"
  const entry = chatBuckets.get(key)
  if (!entry || now > entry.resetAt) {
    chatBuckets.set(key, { count: 1, resetAt: now + 60_000 })
    if (chatBuckets.size > 500) {
      for (const [k, v] of chatBuckets) {
        if (now > v.resetAt) chatBuckets.delete(k)
      }
    }
    return true
  }
  if (entry.count >= 20) return false
  entry.count += 1
  return true
}

function resolveNotificationUrl(eventType, reportReference) {
  if (eventType === "dispatch" && reportReference) {
    return `/staff/map?job=${encodeURIComponent(reportReference)}`
  }
  if (reportReference) {
    return `/community/reports/${encodeURIComponent(reportReference)}`
  }
  if (eventType === "scheduled_advisory") return "/community/schedule"
  if (eventType === "emergency_advisory") return "/community/announcements"
  return "/community/notifications"
}

function safeGeminiModel(requested) {
  const candidate = typeof requested === "string" ? requested.trim() : ""
  if (/^gemini-[a-z0-9.-]+$/i.test(candidate)) return candidate
  return defaultGeminiModel
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true })
})

app.get("/api/announcements", async (req, res) => {
  // Advisories are public in Supabase. The three portals can read them from a static site.
  res.set("Cache-Control", "no-store")

  const limit = req.query.limit ?? "20"
  if (typeof limit !== "string" || !/^(?:[1-9][0-9]?|100)$/.test(limit)) {
    return res.status(400).json({ error: "Limit must be an integer from 1 to 100." })
  }

  try {
    const { data, error } = await supabase
      .from("announcements")
      .select(announcementColumns)
      .order("published_at", { ascending: false })
      .limit(Number(limit))

    if (error) throw error
    return res.json({ announcements: data ?? [] })
  } catch {
    return res.status(502).json({ error: "Could not load advisories." })
  }
})

app.get("/api/users", async (req, res) => {
  res.set("Cache-Control", "no-store")
  const token = req.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) return res.status(401).json({ error: "Sign in as an administrator." })

  const { role } = req.query
  if (!["resident", "staff", "admin"].includes(role)) {
    return res.status(400).json({ error: "Choose the resident, staff, or admin role." })
  }

  const client = createClient(supabaseUrl, supabaseKey, {
    auth: authOptions,
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
  const columns =
    role === "resident"
      ? "id, full_name, email, contact_number, address"
      : "id, full_name, email, contact_number, role"

  try {
    const { data: { user }, error: authError } = await client.auth.getUser(token)
    if (authError || !user) {
      return res.status(401).json({ error: "Sign in as an administrator." })
    }

    const { data: profile, error: profileError } = await client
      .from("users")
      .select("role, is_active")
      .eq("id", user.id)
      .maybeSingle()

    if (profileError) throw profileError
    if (profile?.role !== "admin" || !profile.is_active) {
      return res.status(403).json({ error: "An active administrator account is required." })
    }

    const { data, error } = await client
      .from("users")
      .select(columns)
      .eq("role", role)
      .order("created_at", { ascending: false })

    if (error) throw error
    return res.json({ users: data ?? [] })
  } catch {
    return res.status(502).json({ error: "Could not load the user directory." })
  }
})

app.get("/api/push/config", (_req, res) => {
  res.set("Cache-Control", "no-store")
  return res.json({
    pushConfigured: Boolean(vapidPublicKey || webPushWebhookUrl),
    nativePushReady,
    smsConfigured: Boolean(smsWebhookUrl),
    emailConfigured: Boolean(emailWebhookUrl),
    aiProxyConfigured: Boolean(geminiApiKey),
    publicKey: vapidPublicKey || null,
  })
})

async function sendWebhookAlert(webhookUrl, payload) {
  if (!webhookUrl) return { status: "skipped", providerMessage: "Delivery webhook not configured" }
  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4500),
    })
    return {
      status: response.ok ? "sent" : "failed",
      providerMessage: `HTTP ${response.status}`,
    }
  } catch {
    return { status: "failed", providerMessage: "Webhook request failed" }
  }
}

async function sendNativeWebPushBatch(client, pushSubs, payload) {
  let sentCount = 0
  let failedCount = 0
  const expiredEndpoints = []

  await Promise.all(
    pushSubs.map(async (sub) => {
      if (!sub?.endpoint || !sub?.p256dh || !sub?.auth) {
        failedCount += 1
        return
      }
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          JSON.stringify(payload),
          { timeout: 10000 },
        )
        sentCount += 1
      } catch (err) {
        failedCount += 1
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          expiredEndpoints.push(sub.endpoint)
        }
      }
    }),
  )

  if (expiredEndpoints.length > 0) {
    try {
      await client
        .from("push_subscriptions")
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .in("endpoint", expiredEndpoints)
    } catch {
      // Ignore cleanup failures
    }
  }

  return {
    status: sentCount > 0 ? "sent" : "failed",
    providerMessage: `Native VAPID push: ${sentCount} sent, ${failedCount} failed`,
  }
}

const workerEnabled = process.env.POWERWATCH_ALERT_WORKER === "true" && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY)
let wakeWorker
if (workerEnabled) {
  const worker = createClient(supabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: authOptions })
  wakeWorker = startAlertWorker(worker, (devices, payload, recipients) => {
    if (webPushWebhookUrl) return sendWebhookAlert(webPushWebhookUrl, { ...payload, ...recipients, subscriptions: devices })
    if (nativePushReady) return sendNativeWebPushBatch(worker, devices, payload)
    return { status: "skipped", providerMessage: "Web Push not configured" }
  }, Boolean(webPushWebhookUrl), row => {
    const notice = { deliveryId: row.id, eventType: row.event_type, barangay: row.barangay }
    if (row.channel === "sms") return sendWebhookAlert(smsWebhookUrl, {
      ...notice, to: row.recipient_contact, recipientName: row.recipient_label, title: row.title, message: row.body,
    })
    return sendWebhookAlert(emailWebhookUrl, {
      ...notice, to: [row.recipient_contact], subject: row.title, text: row.body,
    })
  })
}

app.post("/api/alerts/dispatch", smallJson, async (req, res) => {
  res.set("Cache-Control", "no-store")

  const token = req.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) return res.status(401).json({ error: "Sign in as an administrator." })

  const client = createClient(supabaseUrl, supabaseKey, {
    auth: authOptions,
    global: { headers: { Authorization: `Bearer ${token}` } },
  })

  try {
    const { data: { user }, error: authError } = await client.auth.getUser(token)
    if (authError || !user) {
      return res.status(401).json({ error: "Sign in as an administrator." })
    }

    const { data: profile, error: profileError } = await client
      .from("users")
      .select("role, is_active")
      .eq("id", user.id)
      .maybeSingle()

    if (profileError) throw profileError
    // Staff may wake the queue but cannot choose recipients or message content.
    if (req.body?.eventType === "process_queue") {
      if (!profile?.is_active || !["admin", "staff"].includes(profile.role)) {
        return res.status(403).json({ error: "Active staff or admin required." })
      }
      if (!wakeWorker) return res.status(503).json({ error: "Alert worker is disabled." })
      void wakeWorker()
      return res.status(202).json({ ok: true, queued: true })
    }
    if (profile?.role !== "admin" || !profile.is_active) {
      return res.status(403).json({ error: "An active administrator account is required." })
    }

    const {
      eventType = "manual",
      barangay = null,
      reportReference = null,
      title = "",
      body = "",
      recipientUserIds = [],
      recipientEmails = [],
    } = req.body ?? {}

    const cleanTitle = String(title).trim()
    const cleanBody = String(body).trim()
    if (!cleanTitle) return res.status(400).json({ error: "Alert title is required." })

    const logs = []
    const ids = [...new Set(Array.isArray(recipientUserIds) ? recipientUserIds.filter(Boolean) : [])]

    const advisory = ["emergency_advisory", "scheduled_advisory"].includes(eventType)
    if (advisory && wakeWorker) {
      void wakeWorker()
      return res.status(202).json({ ok: true, queued: true, deliveries: [] })
    }
    const areas = String(barangay || "").split(",").map(name => name.trim().toLowerCase()).filter(Boolean)
    if (!workerEnabled && !ids.length && advisory) {
      const query = client.from("users").select("id,address,notification_preferences").eq("role", "resident").eq("is_active", true)
      const { data: residents, error } = await query
      if (error) throw error
      for (const resident of residents || []) {
        const prefs = resident.notification_preferences || {}
        if (prefs.devicePushEnabled === false || prefs.outageAlerts === false) continue
        if (areas.length && !areas.includes(String(resident.address || "").trim().toLowerCase())) continue
        ids.push(resident.id)
      }
    }
    if (ids.length > 0 && !(workerEnabled && ["dispatch", "emergency_advisory"].includes(eventType))) {
      const { data: subs } = await client
        .from("push_subscriptions")
        .select("user_id, endpoint, p256dh, auth, mode")
        .in("user_id", ids)
        .eq("is_active", true)

      // A custom relay accepts its own provider's subscription identifiers.
      // Direct VAPID sends can only connect to supported browser push services.
      const pushSubs = (subs ?? []).filter((sub) => sub.mode === "webpush" && (webPushWebhookUrl || isPushEndpoint(sub.endpoint)))
      if (pushSubs.length > 0) {
        let pushOutcome
        if (webPushWebhookUrl) {
          pushOutcome = await sendWebhookAlert(webPushWebhookUrl, {
            eventType,
            title: cleanTitle,
            body: cleanBody,
            reportReference,
            subscriptions: pushSubs,
            recipientUserIds: ids,
          })
        } else if (nativePushReady) {
          pushOutcome = await sendNativeWebPushBatch(client, pushSubs, {
            title: cleanTitle,
            body: cleanBody,
            url: resolveNotificationUrl(eventType, reportReference),
            priority: eventType === "emergency_advisory" || eventType === "dispatch" ? "high" : "normal",
            tag: `pw-${eventType}-${reportReference || Date.now()}`,
          })
        } else {
          pushOutcome = {
            status: "skipped",
            providerMessage: "Set WEB_PUSH_PRIVATE_KEY or WEB_PUSH_WEBHOOK_URL on the API server",
          }
        }

        logs.push({
          event_type: eventType,
          channel: "pwa_push",
          recipient_label: `${pushSubs.length} subscribed device(s)`,
          barangay,
          report_reference: reportReference,
          title: cleanTitle,
          body: cleanBody,
          status: pushOutcome.status,
          provider_message: pushOutcome.providerMessage,
        })
      }
    }

    const targets = String(barangay || "").split(",").map(name => name.trim()).filter(Boolean)
    for (const target of new Set(targets)) {
      const { data: brgy } = await client
        .from("barangays")
        .select("name, captain, contact_number")
        .eq("name", target)
        .maybeSingle()

      if (brgy?.contact_number && brgy.contact_number !== "+63 917 000 0000") {
        const smsOutcome = await sendWebhookAlert(smsWebhookUrl, {
          eventType,
          to: brgy.contact_number,
          recipientName: brgy.captain,
          barangay: brgy.name,
          reportReference,
          title: cleanTitle,
          message: cleanBody || cleanTitle,
        })
        logs.push({
          event_type: eventType,
          channel: "sms",
          recipient_label: `Brgy. Liaison: ${brgy.captain || brgy.name}`,
          recipient_contact: brgy.contact_number,
          barangay: brgy.name,
          report_reference: reportReference,
          title: cleanTitle,
          body: cleanBody,
          status: smsOutcome.status,
          provider_message: smsOutcome.providerMessage,
        })
      }
    }

    const emailList = [...new Set(Array.isArray(recipientEmails) ? recipientEmails.filter(Boolean) : [])]
    if (emailWebhookUrl && (emailList.length > 0 || advisory)) {
      const emailOutcome = await sendWebhookAlert(emailWebhookUrl, {
        eventType,
        to: emailList,
        barangay,
        reportReference,
        subject: cleanTitle,
        text: cleanBody || cleanTitle,
      })
      logs.push({
        event_type: eventType,
        channel: "email",
        recipient_label:
          emailList.length > 0 ? `${emailList.length} email recipient(s)` : "Email alert broadcast",
        recipient_contact: emailList[0] || null,
        barangay,
        report_reference: reportReference,
        title: cleanTitle,
        body: cleanBody,
        status: emailOutcome.status,
        provider_message: emailOutcome.providerMessage,
      })
    }

    if (logs.length > 0) {
      try {
        await client.from("alert_deliveries").insert(logs)
      } catch {
        // Ignore logging failure when optional alert_deliveries migration is absent
      }
    }

    return res.json({ ok: true, deliveries: logs })
  } catch {
    return res.status(502).json({ error: "Could not dispatch external alerts." })
  }
})

// Authenticated Gemini proxy so production deployments do not expose GEMINI_API_KEY in client bundles.
app.post("/api/ai/generate", largeJson, async (req, res) => {
  res.set("Cache-Control", "no-store")
  const token = req.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) return res.status(401).json({ error: "Sign in to use the AI assistant." })
  if (!geminiApiKey) return res.status(503).json({ error: "GEMINI_API_KEY is not configured on the server." })

  const client = createClient(supabaseUrl, supabaseKey, {
    auth: authOptions,
    global: { headers: { Authorization: `Bearer ${token}` } },
  })

  try {
    const { data: { user }, error: authError } = await client.auth.getUser(token)
    if (authError || !user) return res.status(401).json({ error: "Invalid session token." })

    const { data: profile } = await client
      .from("users")
      .select("is_active")
      .eq("id", user.id)
      .maybeSingle()

    if (profile && profile.is_active === false) {
      return res.status(403).json({ error: "Account is deactivated." })
    }

    const { contents, systemInstruction, prompt, generationConfig, model } = req.body ?? {}
    const resolvedModel = safeGeminiModel(model)

    let requestBody
    if (Array.isArray(contents) && contents.length > 0) {
      requestBody = {
        contents,
        ...(systemInstruction
          ? { systemInstruction: typeof systemInstruction === "string" ? { parts: [{ text: systemInstruction }] } : systemInstruction }
          : {}),
        ...(generationConfig ? { generationConfig } : {}),
      }
    } else if (typeof prompt === "string" && prompt.trim()) {
      const parts = []
      if (typeof systemInstruction === "string" && systemInstruction.trim()) {
        parts.push({ text: systemInstruction })
      }
      parts.push({ text: prompt })
      requestBody = {
        contents: [{ role: "user", parts }],
        generationConfig: generationConfig ?? { responseMimeType: "application/json", temperature: 0.2 },
      }
    } else {
      return res.status(400).json({ error: "Provide prompt or contents." })
    }

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${resolvedModel}:generateContent?key=${geminiApiKey}`
    const upstream = await fetch(geminiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(25000),
    })

    const text = await upstream.text()
    if (!upstream.ok) {
      return res.status(502).json({ error: "Upstream AI request failed.", status: upstream.status, detail: text.slice(0, 400) })
    }

    return res.type("application/json").send(text)
  } catch {
    return res.status(502).json({ error: "Could not complete AI request." })
  }
})

// Public/Resident Bisaya-aware grounded assistant endpoint.
app.post("/api/chat", smallJson, async (req, res) => {
  res.set("Cache-Control", "no-store")
  if (!allowChatRequest(req.ip)) {
    return res.status(429).json({ error: "Too many questions right now. Please wait a moment." })
  }

  const question = typeof req.body?.question === "string" ? req.body.question.trim().slice(0, 500) : ""
  if (!question) return res.status(400).json({ error: "Enter a question." })
  if (!geminiApiKey) return res.json({ reply: null, source: "fallback" })

  const language = ["en", "fil", "bce"].includes(req.body?.language) ? req.body.language : "bce"
  const context = req.body?.context && typeof req.body.context === "object" ? req.body.context : {}
  const rawHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : []
  const history = rawHistory
    .filter((item) => item && typeof item.text === "string" && item.text.trim())
    .map((item) => ({
      role: item.role === "user" ? "user" : "model",
      parts: [{ text: item.text.trim().slice(0, 300) }],
    }))

  try {
    const [{ data: outages }, { data: advisories }, { data: schedules }] = await Promise.all([
      supabase
        .from("public_outage_map")
        .select("reference, barangay, outage_type, status, stage, priority, is_demo, created_at")
        .eq("is_demo", false)
        .order("created_at", { ascending: false })
        .limit(15),
      supabase
        .from("announcements")
        .select("title, barangay, category, published_at")
        .order("published_at", { ascending: false })
        .limit(8),
      supabase
        .from("schedules")
        .select("title, barangay, date, start_time, end_time, type")
        .gte("date", new Date().toISOString().slice(0, 10))
        .order("date", { ascending: true })
        .limit(8),
    ])

    const langHint =
      language === "bce"
        ? "Reply in natural Bisaya (Cebuano) by default, or match Filipino/English if the user clearly wrote in that language."
        : language === "fil"
          ? "Reply in natural Filipino / Tagalog by default, or match Bisaya/English if the user clearly wrote in that language."
          : "Reply in concise English by default, or match Bisaya/Filipino if the user clearly wrote in that language."

    const groundedPayload = {
      activeOutages: outages ?? context.outages ?? [],
      latestAdvisories: advisories ?? context.announcements ?? [],
      upcomingSchedules: schedules ?? context.schedules ?? [],
      userHomeBarangay: context.homeBarangay || null,
      userReportCount: typeof context.userReportCount === "number" ? context.userReportCount : null,
      pendingOfflineCount: typeof context.pendingOfflineCount === "number" ? context.pendingOfflineCount : 0,
      latestUserReport: context.latestUserReport || null,
      detectedCategoryHint: context.detectedCategoryHint || null,
    }

    const systemInstructionText = `You are the Valencia PowerWatch Resident Assistant for Valencia City, Bukidnon (31 barangays).
${langHint}
Rules:
- Only cite outage reports, schedules, advisories, ETAs, and user report status present in GROUNDED_DATA below. Never invent outages, times, barangays, or crew names.
- Never claim PowerWatch restores electricity itself; PowerWatch tracks reports and coordinates verification and field crew dispatch.
- If the user mentions fallen poles, sparks, explosions, or dangling live wires, warn immediately to stay at least 10 meters away and advise switching off the main breaker only if safe indoors.
- When the user describes an issue without a report submitted, suggest the matching outage category and mention that reporting works offline via IndexedDB.
- Keep replies practical, structured, and under 130 words.`

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${safeGeminiModel()}:generateContent?key=${geminiApiKey}`
    const upstream = await fetch(geminiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstructionText }] },
        contents: [
          ...history,
          {
            role: "user",
            parts: [
              { text: `GROUNDED_DATA:\n${JSON.stringify(groundedPayload)}` },
              { text: `USER_QUESTION:\n${question}` },
            ],
          },
        ],
        generationConfig: { temperature: 0.2 },
      }),
      signal: AbortSignal.timeout(12000),
    })

    if (!upstream.ok) return res.json({ reply: null, source: "fallback" })
    const data = await upstream.json()
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null
    return res.json({ reply, source: reply ? "ai" : "fallback" })
  } catch {
    return res.json({ reply: null, source: "fallback" })
  }
})

const port = process.env.PORT ?? 3001
const server = app.listen(port, "0.0.0.0", () => {
  console.log(`API listening on :${server.address().port}`)
})
