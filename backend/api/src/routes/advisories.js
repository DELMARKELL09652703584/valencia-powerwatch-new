import { announcementColumns, authenticateBearerUser, supabase } from "../config.js"

/** Registers advisory feed and admin user-directory routes. */
export function registerAdvisoryRoutes(app) {
  app.get("/api/announcements", async (req, res) => {
    // Advisories are public in Supabase so all three portals can read them even as static hosts.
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

    const columns =
      role === "resident"
        ? "id, full_name, email, contact_number, address"
        : "id, full_name, email, contact_number, role"

    try {
      const auth = await authenticateBearerUser(req, {
        missingTokenMessage: "Sign in as an administrator.",
      })
      if (auth.error) return res.status(auth.status).json({ error: auth.error })
      if (auth.profile?.role !== "admin" || !auth.profile.is_active) {
        return res.status(403).json({ error: "An active administrator account is required." })
      }

      const { data, error } = await auth.client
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
}
