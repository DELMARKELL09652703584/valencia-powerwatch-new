# Valencia PowerWatch — Deployment & Final Defense Checklist

## 1. Live Backend Hosting on Render (Web Push, SMS/Email Alerts, Secure AI Proxy & Chatbot)

`render.yaml` is configured for both services:
1. **`valencia-powerwatch-api`** (`backend/api/src/index.js` Node Web Service)
2. **`valencia-powerwatch-new`** (`frontend/` Static Site PWA)

### Setup Steps in Render Dashboard:
1. Open **Render Dashboard → Blueprints → New Blueprint Instance** (or create a Web Service manually with Root Directory `backend/api`, Build Command `npm install`, Start Command `npm start`, Health Check `/api/health`).
2. Generate VAPID keys once locally in PowerShell/Terminal:
   ```powershell
   npx --prefix backend/api web-push generate-vapid-keys
   ```
3. Set these **Environment Variables** on **`valencia-powerwatch-api`** (never commit secrets to git):
   - `SUPABASE_URL` = your Supabase Project URL
   - `SUPABASE_PUBLISHABLE_KEY` = your Supabase publishable/anon key
   - `CORS_ORIGIN` = `https://valencia-powerwatch-new.onrender.com`
   - `GEMINI_API_KEY` = your Google AI Studio Gemini API key *(kept strictly on server, never bundled in browser JS)*
   - `GEMINI_MODEL` = `gemini-2.5-flash`
   - `WEB_PUSH_PUBLIC_KEY` = generated VAPID Public Key
   - `WEB_PUSH_PRIVATE_KEY` = generated VAPID Private Key
   - `WEB_PUSH_SUBJECT` = `mailto:admin@valencia-powerwatch.example`
   - `ALERT_SMS_WEBHOOK_URL` = *(optional)* Semaphore/Twilio/Make/n8n webhook URL for Barangay Liaison SMS
   - `ALERT_EMAIL_WEBHOOK_URL` = *(optional)* Resend/Brevo/Make/n8n webhook URL for email alerts
4. Set these **Environment Variables** on **`valencia-powerwatch-new` (Static Site)**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_POWERWATCH_API_URL` = `https://valencia-powerwatch-api.onrender.com` *(your API Web Service URL)*
   - `VITE_WEB_PUSH_PUBLIC_KEY` = same VAPID Public Key
   - Remove `VITE_GEMINI_API_KEY` from the Static Site once `valencia-powerwatch-api` has `GEMINI_API_KEY` so no AI key ships in client bundles.
5. Trigger a manual rebuild/deploy on the Static Site so Vite bundles `VITE_POWERWATCH_API_URL`.
6. Verify in Admin Portal → **Notifications → Push, SMS & Email Logs**: the status banner should show **Push: Native VAPID Ready** and **AI Proxy: Secured on Server**.

---

## 2. Supabase SQL Editor Verification Before Defense

Run any missing idempotent migrations in **Supabase Dashboard → SQL Editor** in this order (skip if already applied):
1. `backend/database/migrations/offline_report_sync.sql` *(offline outbox sync + idempotency)*
2. `backend/database/migrations/push_and_alert_triggers.sql` *(`push_subscriptions` + `alert_deliveries` + dispatch/nearby/arrival triggers)*
3. `backend/database/migrations/harden_public_security_and_demo_tags.sql` *(`is_demo` tags + PII-stripped `public_outage_map`)*
4. Run the read-only queries in `backend/database/seeds-and-checks/prepare_defense_clean_data.sql` to verify live vs. sample/demo report counts before the defense demo.

For the resident-entered Purok/sitio field, run `backend/database/migrations/report_purok.sql` in the same SQL Editor before deploying the matching app update. This adds a nullable column and preserves all existing reports. Purok is stored as supplied by the resident; the project does not include verified purok boundaries or a complete authoritative purok directory.

---

## 3. Ready-to-Use Highlights for Defense Paper & Presentation Slides

Use these verified system facts when updating your defense paper (`CAPSTONE_1`) and presentation deck:
- **Unified 5-Stage Incident Lifecycle:** `Submitted → Verified → Dispatched → Arrived → Resolved` (+ `Rejected` & AI duplicate clustering) synchronized across User, Staff, and Admin portals.
- **Offline-First PWA & IndexedDB Sync Queue:** Installed Resident & Staff mobile portals open offline after an initial online sign-in, queue outage reports (with GPS coordinates, timestamps, and evidence media) and field status updates in IndexedDB, and synchronize automatically in FIFO order once connectivity resumes.
- **Real-Time Dispatch, GPS Verification & Arrival Geofencing:** Opt-in live crew tracking with explicit GPS health indicators (`Active`, `Weak`, `Stale`, `Unavailable`), accuracy telemetry, auto-stop on resolve, and GPS-validated on-site arrival confirmation.
- **Multi-Channel Alert Pipeline & Admin Audit Visibility:** Supports native VAPID Web Push (works even when app is closed once `valencia-powerwatch-api` is deployed), local PWA alerts fallback, Barangay Liaison SMS/Email webhooks, and an Admin **Push, SMS & Email Logs** viewer (`alert_deliveries`).
- **Secure AI Operations & Bisaya Resident Assistant:** Server-side Gemini proxy (`POST /api/ai/generate`) protects the API key while powering AI evidence verification, duplicate clustering, dispatch ETA recommendations, trilingual advisory drafting, executive briefings, and a Bisaya/Filipino/English **PowerWatch Assistant** grounded in live Valencia City outage & schedule records.
- **Accessible Motion & Responsive Design:** GPU-composited UI animations across login/register, dashboard charts, maps, dialogs, and lists with full `@media (prefers-reduced-motion: reduce)` support.
