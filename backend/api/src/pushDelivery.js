import { sendNotification } from "web-push"
import { startAlertWorker } from "./alertWorker.js"
import { config, createServiceClient, nativePushReady } from "./config.js"

/** Delivers an alert payload to an external HTTPS webhook with a 4.5s timeout. */
export async function sendWebhookAlert(webhookUrl, payload) {
  if (!webhookUrl) {
    return { status: "skipped", providerMessage: "Delivery webhook not configured" }
  }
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

/** Sends a VAPID-signed Web Push batch and deactivates any 404/410 expired subscriptions. */
export async function sendNativeWebPushBatch(client, pushSubs, payload) {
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
      // Ignore subscription cleanup failures so delivery counts remain reported.
    }
  }

  return {
    status: sentCount > 0 ? "sent" : "failed",
    providerMessage: `Native VAPID push: ${sentCount} sent, ${failedCount} failed`,
  }
}

/** Starts the background alert queue worker when service credentials are configured. */
export function initializeAlertWorker() {
  if (!config.workerEnabled) return undefined

  const workerClient = createServiceClient()
  return startAlertWorker(
    workerClient,
    (devices, payload, recipients) => {
      if (config.webPushWebhookUrl) {
        return sendWebhookAlert(config.webPushWebhookUrl, {
          ...payload,
          ...recipients,
          subscriptions: devices,
        })
      }
      if (nativePushReady) {
        return sendNativeWebPushBatch(workerClient, devices, payload)
      }
      return { status: "skipped", providerMessage: "Web Push not configured" }
    },
    Boolean(config.webPushWebhookUrl),
    (row) => {
      const notice = { deliveryId: row.id, eventType: row.event_type, barangay: row.barangay }
      if (row.channel === "sms") {
        return sendWebhookAlert(config.smsWebhookUrl, {
          ...notice,
          to: row.recipient_contact,
          recipientName: row.recipient_label,
          title: row.title,
          message: row.body,
        })
      }
      return sendWebhookAlert(config.emailWebhookUrl, {
        ...notice,
        to: [row.recipient_contact],
        subject: row.title,
        text: row.body,
      })
    },
  )
}
