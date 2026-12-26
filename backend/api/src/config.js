import dotenv from "dotenv"
import { createClient } from "@supabase/supabase-js"
import { setVapidDetails } from "web-push"

dotenv.config()

export const authOptions = { persistSession: false, autoRefreshToken: false }
export const announcementColumns = "id, title, body, barangay, category, published_at, created_at, is_demo"

export const config = {
  port: process.env.PORT ?? 3001,
  corsOrigin: process.env.CORS_ORIGIN?.trim() || "*",
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseKey: process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY,
  serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  workerEnabled:
    process.env.POWERWATCH_ALERT_WORKER === "true" &&
    Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
  vapidPublicKey: process.env.WEB_PUSH_PUBLIC_KEY?.trim() || "",
  vapidPrivateKey: process.env.WEB_PUSH_PRIVATE_KEY?.trim() || "",
  vapidSubject: process.env.WEB_PUSH_SUBJECT?.trim() || "mailto:admin@valencia-powerwatch.local",
  webPushWebhookUrl: process.env.WEB_PUSH_WEBHOOK_URL?.trim() || "",
  smsWebhookUrl: process.env.ALERT_SMS_WEBHOOK_URL?.trim() || "",
  emailWebhookUrl: process.env.ALERT_EMAIL_WEBHOOK_URL?.trim() || "",
  geminiApiKey: (process.env.GEMINI_API_KEY || "").trim(),
  defaultGeminiModel: (
    process.env.GEMINI_MODEL ||
    process.env.VITE_GEMINI_MODEL ||
    "gemini-2.5-flash"
  ).trim(),
}

if (!config.supabaseUrl || !config.supabaseKey) {
  throw new Error("Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY).")
}

export let nativePushReady = Boolean(config.vapidPublicKey && config.vapidPrivateKey)
if (nativePushReady) {
  try {
    setVapidDetails(config.vapidSubject, config.vapidPublicKey, config.vapidPrivateKey)
  } catch (err) {
    nativePushReady = false
    console.warn("[PowerWatch API] Invalid VAPID keys, native web-push disabled:", err?.message || err)
  }
}

export const supabase = createClient(config.supabaseUrl, config.supabaseKey, { auth: authOptions })

/** Creates a short-lived Supabase client scoped to a user JWT or service key. */
export function createScopedClient(bearerToken) {
  return createClient(config.supabaseUrl, config.supabaseKey, {
    auth: authOptions,
    global: { headers: { Authorization: `Bearer ${bearerToken}` } },
  })
}

/** Creates a service-role Supabase client for background queue delivery. */
export function createServiceClient() {
  return createClient(config.supabaseUrl, config.serviceRoleKey, { auth: authOptions })
}

/**
 * Verifies a Bearer token and returns its scoped client, auth user, and profile row.
 * Callers retain route-specific status messages and role checks.
 */
export async function authenticateBearerUser(
  req,
  {
    missingTokenMessage = "Authentication required.",
    invalidTokenMessage = missingTokenMessage,
  } = {},
) {
  const token = req.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) {
    return { status: 401, error: missingTokenMessage }
  }

  const client = createScopedClient(token)
  const { data: { user }, error: authError } = await client.auth.getUser(token)
  if (authError || !user) {
    return { status: 401, error: invalidTokenMessage }
  }

  const { data: profile, error: profileError } = await client
    .from("users")
    .select("role, is_active")
    .eq("id", user.id)
    .maybeSingle()

  if (profileError) {
    throw profileError
  }

  return { client, user, profile }
}

/** CORS middleware allowing static frontends to query advisories, auth, push, and AI endpoints. */
export function corsMiddleware(req, res, next) {
  res.set("Access-Control-Allow-Origin", config.corsOrigin)
  res.set("Access-Control-Allow-Headers", "Authorization, Content-Type")
  res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
  if (req.method === "OPTIONS") {
    return res.status(204).end()
  }
  return next()
}

/** Maps a notification event and report reference to its deep-link route in the PWA. */
export function resolveNotificationUrl(eventType, reportReference) {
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

/** Whitelists Gemini model identifiers to avoid path injection in upstream requests. */
export function safeGeminiModel(requested) {
  const candidate = typeof requested === "string" ? requested.trim() : ""
  if (/^gemini-[a-z0-9.-]+$/i.test(candidate)) return candidate
  return config.defaultGeminiModel
}
