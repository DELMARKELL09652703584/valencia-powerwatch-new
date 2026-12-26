import { authenticateBearerUser, config, safeGeminiModel, supabase } from "../config.js"

// Lightweight in-memory rate limit (20 requests/min/IP) for the public resident chatbot.
const chatBuckets = new Map()
function allowChatRequest(ip) {
  const now = Date.now()
  const key = ip || "unknown"
  const entry = chatBuckets.get(key)
  if (!entry || now > entry.resetAt) {
    chatBuckets.set(key, { count: 1, resetAt: now + 60_000 })
    if (chatBuckets.size > 500) {
      for (const [bucketKey, bucket] of chatBuckets) {
        if (now > bucket.resetAt) chatBuckets.delete(bucketKey)
      }
    }
    return true
  }
  if (entry.count >= 20) return false
  entry.count += 1
  return true
}

function buildLanguageInstruction(language) {
  if (language === "bce") {
    return "Reply in natural Bisaya (Cebuano) by default, or match Filipino/English if the user clearly wrote in that language."
  }
  if (language === "fil") {
    return "Reply in natural Filipino / Tagalog by default, or match Bisaya/English if the user clearly wrote in that language."
  }
  return "Reply in concise English by default, or match Bisaya/Filipino if the user clearly wrote in that language."
}

/** Registers server-side Gemini proxy and grounded resident chatbot routes. */
export function registerAssistantRoutes(app, { smallJson, largeJson }) {
  // Authenticated Gemini proxy so client bundles never expose GEMINI_API_KEY.
  app.post("/api/ai/generate", largeJson, async (req, res) => {
    res.set("Cache-Control", "no-store")
    const token = req.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1]
    if (!token) return res.status(401).json({ error: "Sign in to use the AI assistant." })
    if (!config.geminiApiKey) {
      return res.status(503).json({ error: "GEMINI_API_KEY is not configured on the server." })
    }

    try {
      const auth = await authenticateBearerUser(req, {
        missingTokenMessage: "Sign in to use the AI assistant.",
        invalidTokenMessage: "Invalid session token.",
      })
      if (auth.error) return res.status(auth.status).json({ error: auth.error })
      if (auth.profile && auth.profile.is_active === false) {
        return res.status(403).json({ error: "Account is deactivated." })
      }

      const { contents, systemInstruction, prompt, generationConfig, model } = req.body ?? {}
      const resolvedModel = safeGeminiModel(model)

      let requestBody
      if (Array.isArray(contents) && contents.length > 0) {
        requestBody = {
          contents,
          ...(systemInstruction
            ? {
                systemInstruction:
                  typeof systemInstruction === "string"
                    ? { parts: [{ text: systemInstruction }] }
                    : systemInstruction,
              }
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

      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${resolvedModel}:generateContent?key=${config.geminiApiKey}`
      const upstream = await fetch(geminiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
        signal: AbortSignal.timeout(25000),
      })

      const text = await upstream.text()
      if (!upstream.ok) {
        return res.status(502).json({
          error: "Upstream AI request failed.",
          status: upstream.status,
          detail: text.slice(0, 400),
        })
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
    if (!config.geminiApiKey) return res.json({ reply: null, source: "fallback" })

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
${buildLanguageInstruction(language)}
Rules:
- Only cite outage reports, schedules, advisories, ETAs, and user report status present in GROUNDED_DATA below. Never invent outages, times, barangays, or crew names.
- Never claim PowerWatch restores electricity itself; PowerWatch tracks reports and coordinates verification and field crew dispatch.
- If the user mentions fallen poles, sparks, explosions, or dangling live wires, warn immediately to stay at least 10 meters away and advise switching off the main breaker only if safe indoors.
- When the user describes an issue without a report submitted, suggest the matching outage category and mention that reporting works offline via IndexedDB.
- Keep replies practical, structured, and under 130 words.`

      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${safeGeminiModel()}:generateContent?key=${config.geminiApiKey}`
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
}
