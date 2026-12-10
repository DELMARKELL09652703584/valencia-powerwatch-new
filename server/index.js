import express from "express"
import dotenv from "dotenv"
import { createClient } from "@supabase/supabase-js"

dotenv.config()

const app = express()
app.disable("x-powered-by")
app.use(express.json({ limit: "64kb" }))

const vapidPublicKey = process.env.WEB_PUSH_PUBLIC_KEY?.trim() || ""
const webPushWebhookUrl = process.env.WEB_PUSH_WEBHOOK_URL?.trim() || ""
const smsWebhookUrl = process.env.ALERT_SMS_WEBHOOK_URL?.trim() || ""
const emailWebhookUrl = process.env.ALERT_EMAIL_WEBHOOK_URL?.trim() || ""

const supabaseUrl = process.env.SUPABASE_URL
const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY
if (!supabaseUrl || !supabaseKey) {
  throw new Error("Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY).")
}

const authOptions = { persistSession: false, autoRefreshToken: false }
const supabase = createClient(supabaseUrl, supabaseKey, { auth: authOptions })
const announcementColumns = "id, title, body, barangay, category, published_at, created_at"

app.get("/api/health", (_req, res) => {
  res.json({ ok: true })
})

app.get("/api/announcements", async (req, res) => {
  // Advisories are public in Supabase. The three portals can read them from a static site.
  res.set("Access-Control-Allow-Origin", "*")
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
  res.set("Access-Control-Allow-Origin", "*")
  res.set("Cache-Control", "no-store")
  return res.json({
    pushConfigured: Boolean(vapidPublicKey || webPushWebhookUrl),
    smsConfigured: Boolean(smsWebhookUrl),
    emailConfigured: Boolean(emailWebhookUrl),
    publicKey: vapidPublicKey || null,
  })
})

app.options("/api/alerts/dispatch", (_req, res) => {
  res.set("Access-Control-Allow-Origin", "*")
  res.set("Access-Control-Allow-Headers", "Authorization, Content-Type")
  res.set("Access-Control-Allow-Methods", "POST, OPTIONS")
  return res.status(204).end()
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

app.post("/api/alerts/dispatch", async (req, res) => {
  res.set("Access-Control-Allow-Origin", "*")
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
    } = req.body ?? {}

    const cleanTitle = String(title).trim()
    const cleanBody = String(body).trim()
    if (!cleanTitle) return res.status(400).json({ error: "Alert title is required." })

    const logs = []
    const ids = [...new Set(Array.isArray(recipientUserIds) ? recipientUserIds.filter(Boolean) : [])]

    if (ids.length > 0) {
      const { data: subs } = await client
        .from("push_subscriptions")
        .select("user_id, endpoint, p256dh, auth, mode")
        .in("user_id", ids)
        .eq("is_active", true)

      const pushSubs = (subs ?? []).filter((sub) => sub.mode === "webpush")
      if (pushSubs.length > 0) {
        const pushOutcome = await sendWebhookAlert(webPushWebhookUrl, {
          eventType,
          title: cleanTitle,
          body: cleanBody,
          reportReference,
          subscriptions: pushSubs,
        })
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

    if (barangay) {
      const { data: brgy } = await client
        .from("barangays")
        .select("name, captain, contact_number")
        .ilike("name", String(barangay).trim())
        .maybeSingle()

      if (brgy?.contact_number) {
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

const port = process.env.PORT ?? 3001
const server = app.listen(port, "0.0.0.0", () => {
  console.log(`API listening on :${server.address().port}`)
})
