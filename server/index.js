import express from "express"
import dotenv from "dotenv"
import { createClient } from "@supabase/supabase-js"

dotenv.config()

const app = express()
app.disable("x-powered-by")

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

const port = process.env.PORT ?? 3001
const server = app.listen(port, "0.0.0.0", () => {
  console.log(`API listening on :${server.address().port}`)
})
