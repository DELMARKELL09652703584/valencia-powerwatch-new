import express from "express"
import { config, corsMiddleware } from "./config.js"
import { initializeAlertWorker } from "./pushDelivery.js"
import { registerAdvisoryRoutes } from "./routes/advisories.js"
import { registerPushRoutes } from "./routes/push.js"
import { registerAssistantRoutes } from "./routes/assistant.js"

const app = express()
app.disable("x-powered-by")
app.use(corsMiddleware)

const smallJson = express.json({ limit: "64kb" })
const largeJson = express.json({ limit: "16mb" })
const wakeWorker = initializeAlertWorker()

app.get("/api/health", (_req, res) => {
  res.json({ ok: true })
})

registerAdvisoryRoutes(app)
registerPushRoutes(app, { smallJson, wakeWorker })
registerAssistantRoutes(app, { smallJson, largeJson })

const server = app.listen(config.port, "0.0.0.0", () => {
  // Report the actual bound OS port (test suites spawn with PORT=0 and parse stdout).
  console.log(`API listening on :${server.address().port}`)
})
