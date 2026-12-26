import { isPushEndpoint } from "../alertWorker.js"
import { authenticateBearerUser, config, nativePushReady, resolveNotificationUrl } from "../config.js"
import { sendNativeWebPushBatch, sendWebhookAlert } from "../pushDelivery.js"

/** Registers push configuration and external alert dispatch routes. */
export function registerPushRoutes(app, { smallJson, wakeWorker }) {
  app.get("/api/push/config", (_req, res) => {
    res.set("Cache-Control", "no-store")
    return res.json({
      pushConfigured: Boolean(config.vapidPublicKey || config.webPushWebhookUrl),
      nativePushReady,
      smsConfigured: Boolean(config.smsWebhookUrl),
      emailConfigured: Boolean(config.emailWebhookUrl),
      aiProxyConfigured: Boolean(config.geminiApiKey),
      publicKey: config.vapidPublicKey || null,
    })
  })

  app.post("/api/alerts/dispatch", smallJson, async (req, res) => {
    res.set("Cache-Control", "no-store")

    try {
      const auth = await authenticateBearerUser(req, {
        missingTokenMessage: "Sign in as an administrator.",
      })
      if (auth.error) return res.status(auth.status).json({ error: auth.error })

      const { client, profile } = auth
      // Field staff may wake the worker queue without supplying custom recipients or payloads.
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

      const areas = String(barangay || "").split(",").map((name) => name.trim().toLowerCase()).filter(Boolean)
      if (!config.workerEnabled && !ids.length && advisory) {
        const { data: residents, error } = await client
          .from("users")
          .select("id,address,notification_preferences")
          .eq("role", "resident")
          .eq("is_active", true)
        if (error) throw error

        for (const resident of residents || []) {
          const prefs = resident.notification_preferences || {}
          if (prefs.devicePushEnabled === false || prefs.outageAlerts === false) continue
          if (areas.length && !areas.includes(String(resident.address || "").trim().toLowerCase())) continue
          ids.push(resident.id)
        }
      }

      if (ids.length > 0 && !(config.workerEnabled && ["dispatch", "emergency_advisory"].includes(eventType))) {
        const { data: subs } = await client
          .from("push_subscriptions")
          .select("user_id, endpoint, p256dh, auth, mode")
          .in("user_id", ids)
          .eq("is_active", true)

        // Custom webhooks handle provider tokens; direct VAPID sends require supported push endpoints.
        const pushSubs = (subs ?? []).filter(
          (sub) => sub.mode === "webpush" && (config.webPushWebhookUrl || isPushEndpoint(sub.endpoint)),
        )
        if (pushSubs.length > 0) {
          let pushOutcome
          if (config.webPushWebhookUrl) {
            pushOutcome = await sendWebhookAlert(config.webPushWebhookUrl, {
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

      const targets = String(barangay || "").split(",").map((name) => name.trim()).filter(Boolean)
      for (const target of new Set(targets)) {
        const { data: brgy } = await client
          .from("barangays")
          .select("name, captain, contact_number")
          .eq("name", target)
          .maybeSingle()

        if (brgy?.contact_number && brgy.contact_number !== "+63 917 000 0000") {
          const smsOutcome = await sendWebhookAlert(config.smsWebhookUrl, {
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
      if (config.emailWebhookUrl && (emailList.length > 0 || advisory)) {
        const emailOutcome = await sendWebhookAlert(config.emailWebhookUrl, {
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
          // Ignore logging failure when optional alert_deliveries migration is absent.
        }
      }

      return res.json({ ok: true, deliveries: logs })
    } catch {
      return res.status(502).json({ error: "Could not dispatch external alerts." })
    }
  })
}
