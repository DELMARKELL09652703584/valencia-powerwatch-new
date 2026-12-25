# Valencia PowerWatch panel revisions

The references follow Group 21’s secretary minutes, page 2. These changes are in the local project. A completed local check does not establish production readiness or client approval.

## What to demonstrate

| Items | Where to check | Expected result |
| --- | --- | --- |
| P01, P07, G04 | Community → Profile, Admin → Residents | Submit a guided optional selfie, preview it as admin and approve it or request another. Flag a resident or clear a flag with a reason. The admin-only history records the reviewer and timestamp. No identity decision blocks reporting. |
| P02, P04, P07, G01 | Community → Submit report | Select multiple symptoms. Separate reports about one incident are accepted. Sync retries retain the same submission ID. Within ten minutes the fifth submission or third with the same area, type, notes and pin prompts review. AI evidence warnings are review hints. |
| P03, P04, P08, G01 | Admin → Reports → Review | Inspect the location and select related pending reports. Verify one alone or link selected reports to the incident. Each owner keeps their reference, evidence and status. Only the main incident appears on the public map after linking. |
| P06, P09, P15 | Admin → Reports | Verification prepares a numbered job and a snapshot of the location, category, severity, symptoms and barangay liaison. Verification and rejection trigger resident notifications. Saving assignments updates dispatch, access and the audit history together. |
| P05, P10, P12, G02 | Admin → Reports → Repair orders | Select multiple teams or one technician. Each order can start immediately or use a Philippine time window. Edit the set to reassign or confirm cancellation. Overlapping scheduled work for the same assignee is rejected. |
| P11, G02 | Admin → Teams → Personnel availability and transfers | Review active status, duty preference and workload. Transfer one technician through the existing assignment system. Check access and stop stale GPS sharing on reassignment. |
| P13, G03, G04 | Staff → Jobs or Home, Admin → Reports, Community → Report detail | Enter progress remarks and optional ETA, photos or video. Inspect the timeline on the open admin review and both resident references. The last crew to finish resolves the incident. |
| P14, P15, G03 | Admin → Announcements | The auto-publish switch starts on for new installations. Verification, dispatch, arrival, progress and restoration each publish a linked update for a known area. Disable it to review drafts. Previously prepared drafts still require review. Check suppression on linked, flagged duplicate and demo reports. |
| P04, P16, G03 | Admin → Schedules and Announcements, Community → Notifications | Choose two affected barangays. Check inclusion and exclusion on three test accounts. Test scheduled publication, emergency publication, opt-in reminders 24 hours and 1 hour before the outage, changes and cancellation. |
| G05, G06 | Adviser and service provider walkthrough | Pending. Record the decisions below, verify on a test project and retain the review date and approvers before the next defense. |

## Database upgrade

Use a Supabase test project with the current base schemas including teams and audit logs. The local database test uses these existing migrations in sequence before the upgrade.

- `secure_staff_provisioning.sql`
- `report_arrivals.sql`
- `staff_live_tracking.sql`
- `resident_live_tracking.sql`
- `offline_report_sync.sql`
- `push_and_alert_triggers.sql`
- `harden_public_security_and_demo_tags.sql`

For an existing installation that already has those prerequisites, run only the following six files from [backend/database/migrations](backend/database/migrations) in **Supabase Dashboard → SQL Editor**, one complete file at a time, in order. Stop on any error. The earlier schema files also use the active-admin check on fresh installations.

1. [incident_consolidation.sql](backend/database/migrations/incident_consolidation.sql)
2. [consumer_verification.sql](backend/database/migrations/consumer_verification.sql)
3. [repair_job_orders.sql](backend/database/migrations/repair_job_orders.sql)
4. [repair_progress_updates.sql](backend/database/migrations/repair_progress_updates.sql)
5. [automated_outage_alerts.sql](backend/database/migrations/automated_outage_alerts.sql)
6. [incident_operations.sql](backend/database/migrations/incident_operations.sql)

Each file uses its own transaction. File 3 creates orders for existing verified incidents and keeps existing assignments. File 5 prepares future reminder times for already published schedules without sending a new publication notice. Existing duplicates stay separate until an admin links them. No seed scripts or mass location changes are needed. File 6 installs the private dispatch packet, trust history, resident repair access, Realtime updates and publishing toggle. If you ran the earlier five-file draft, rerun all six in order to pick up changes to the existing functions. Reapplying them preserves your publishing setting. An unrecognized location stays in the manual review queue.

Coordinate the database upgrade and app release. The new assignment and progress functions replace direct staff writes. Before upgrading, sync old devices where possible. After updating, accept the PWA update and reopen the app without clearing IndexedDB. The current client looks up the staff member’s active order for older queued entries without an order ID. Resolve any changed assignments with the dispatcher before retrying a failed update.

## Alert delivery

- The database creates in-app notifications when the relevant action occurs. Configure a timer for future reminders. If Supabase `pg_cron` is enabled when file 5 runs, it installs a minute-by-minute job. If enabled later, run file 5 again. The API worker can also run reminders. Row locks and sent timestamps protect against repeated runs.
- For closed-app delivery and automatic relays, set `POWERWATCH_ALERT_WORKER=true` on the **backend API only** with `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and the existing `WEB_PUSH_PUBLIC_KEY`, `WEB_PUSH_PRIVATE_KEY`, `WEB_PUSH_SUBJECT` or a configured `WEB_PUSH_WEBHOOK_URL`. The API must stay running. Staff and admins can wake the worker through `/api/alerts/dispatch`. Only admins can send custom alerts. The worker claims pending deliveries on a 15-second timer and skips queued notices older than an hour.
- Set `ALERT_SMS_WEBHOOK_URL` and `ALERT_EMAIL_WEBHOOK_URL` on the API to use these channels. New area publications queue SMS to each distinct matching barangay liaison and email to active matching resident subscribers. Validate real liaison contacts, service consent and directory names before enabling delivery. The worker sends each email separately. Provider webhooks can use the delivery ID for deduplication. The schedule reminder preference controls advance notices. Cancellation invalidates pending reminders.
- The coordinator and residents see changes through authenticated Realtime subscriptions with a 12-second fallback poll. The private repair attachments and remarks are visible to the submitting resident and linked reporters. Staff must keep their updates suitable for that audience. Other residents' original evidence and private dispatch packets are excluded from shared history.
- Keep all private credentials on the server. AI calls use the existing Express proxy with `GEMINI_API_KEY` on the API if configured. The local assistant still works without the provider. The existing SMS and email relays require their configured webhooks. A queued log entry alone does not confirm delivery.
- Verify on a test account with an actual device before relying on background delivery. Check Admin → Push, SMS & Email Logs and compare the timestamp and target area. Use isolated test data and provider test endpoints. Demo records are excluded from automatic public drafts and scheduled notifications.

## Decisions to confirm with the adviser and client

| Decision | Current assumption to review | Approved by and date |
| --- | --- | --- |
| Identity and fraud | Optional selfie on the profile, manual admin review and a reason for resubmission. Reporting remains available. No biometric matching. Set a retention and deletion period for submitted photos before collecting real selfies. The rapid-submission flag prompts review only. | Pending |
| Location and multi-select | Same barangay, outage type and dataset within three hours, within 300 metres when both pins exist. Check missing pins manually. Admin multi-select applies to related reports, responding teams and affected barangays. Residents can select several symptoms. | Pending |
| Operations | Admin chooses crews based on priority, duty and open work. A high-priority report suggests a support crew. The linked order references the original location, description and evidence. Confirm shift coverage, cancellation rules and the person authorized to declare restoration. | Pending |
| Evidence | An in-progress update needs remarks. Photos and videos are optional and private. Existing completion flow remains available. Confirm any mandatory proof, retention period and supervisor checks. | Pending |
| Publication and alerts | Automatic public text uses only a known barangay and stage. Manual approval is available. The area selector supports several directory names, with no selection covering the city. Confirm recipient rules, channel permissions and reminder timing. | Pending |
| Coverage | Confirm the provider’s 31 names, codes and map centres against the live directory. The app and base schema use Bagontapay, Bantuanon, Dampas, Datu Salumay and Musuan where a separate seed list contains Bagontaas, Banlag, Maapag, Nabag-o and Sinabuagan. These sets do not imply one-to-one replacements. | Pending |

## Repeat the local checks

From `frontend/` on Windows, with the dependencies installed, run the following in PowerShell. The browser suites use local fixtures. The database suite uses PGlite with simulated Supabase authentication and storage tables.

```powershell
npm.cmd run lint
npm.cmd run build
$tests = (Get-ChildItem -LiteralPath tests -Filter '*.test.mjs').FullName
node --test $tests
$env:PLAYWRIGHT_BROWSER_EXECUTABLE = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$env:VITE_POWERWATCH_API_URL = 'http://127.0.0.1:1'
npm.cmd run test:navigation
npm.cmd run test:pwa
npm.cmd run test:offline
npm.cmd run test:push
npm.cmd run test:advisories
node tests/panel-e2e.mjs
Remove-Item Env:VITE_POWERWATCH_API_URL
Set-Location ..\backend\api
node --check src/index.js
node --check src/alertWorker.js
```
