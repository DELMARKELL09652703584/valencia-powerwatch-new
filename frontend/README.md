# Valencia PowerWatch

## Technology stack

| Layer | Technology | Where PowerWatch uses it |
| --- | --- | --- |
| Frontend | HTML, CSS, JavaScript and JSX, React with Vite | The Admin, Resident, and Staff portals |
| Interface | Tailwind CSS and shadcn/ui | Layout, theme, and shared controls |
| Backend | JavaScript on Node.js with Express | The advisories REST endpoint and the admin-only user directory endpoint |
| Data and accounts | Supabase PostgreSQL, Auth, Storage, and Data REST API | Advisories, reports, profiles, and evidence uploads |

### Connect the advisories REST API

1. In `server/.env`, set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` to the values for the same project used by the portals. `SUPABASE_ANON_KEY` is also supported for projects using an anon key.
2. From `server/`, run `npm ci` and `npm start`. The local API listens on port `3001` by default.
3. In `client/.env.local`, set `VITE_POWERWATCH_API_URL=http://localhost:3001` along with the regular `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` values. Start or restart Vite.

The three portals use `GET /api/announcements?limit=20` through the shared announcement loader when the API URL is configured. The list comes from the existing Supabase announcements table, newest first. The loader uses the Supabase Data API if the Express service is unavailable or the URL is unset. The Admin portal saves announcements through the authenticated Supabase client under its existing database policies. `GET /api/users?role=staff` requires an active administrator's Supabase bearer token.

After installing both projects' dependencies and Playwright Chromium, run `npm run test:advisories` from `client/` to check publishing, reading across the three portals, and the Supabase fallback with local test data.

For Render, host `server/` as a [Node web service](https://render.com/docs/web-services) with the build command `npm ci`, the start command `npm start`, and the health path `/api/health`. Set the two server variables in that service. Set `VITE_POWERWATCH_API_URL` to the web service's HTTPS base URL in the frontend service and rebuild the frontend.

## App updates and releases

Resident and Staff use one installed PWA. All portals show an in-app notice
when a new service worker is waiting; Resident and Staff can also check from
their profile. Applying the update reloads open pages, so save unfinished work
first. Updates require connectivity and an open app; this is not a push
notification. Each frontend build writes an `app-version.json` precache entry,
which makes a new deployment detectable even when its frontend files are unchanged.

Before a release run `npm ci --legacy-peer-deps`, `npm run lint`, and
`npx playwright install chromium` followed by `npm run test:pwa`. The browser
test makes two production builds and tests the update flow without production
credentials. To use an existing browser instead, set
`PLAYWRIGHT_BROWSER_EXECUTABLE` to its executable path. GitHub Actions runs these
checks on pushes and pull requests. Render automatic deployment is configured
separately; to prevent an unverified deployment, require these checks in branch
protection and configure Render to deploy only after they pass.

Changes made directly in Supabase or a separately deployed API do not trigger a
frontend build. Verify backwards-compatible schema/API migrations and backups,
then deploy a frontend build when installed clients need to receive a new app
version. The update mechanism does not migrate or alter database records.

## Staff navigation and arrival

After applying `supabase/report_arrivals.sql` to the target project, assigned
staff can open a job on the map, review its pin, notes and evidence, and start
driving directions. The map uses the reported pin when supplied; a barangay
center is approximate and cannot be used to confirm arrival. Location access
requires HTTPS and browser permission. Navigation follows the phone while the
page is active and sends its current location and destination to OSRM; the
public OSRM endpoint is a demonstration service, not a production SLA or live
traffic source. Alternative routes are shown only when the service returns them.

Arrival requires an active assigned staff member, a recent device GPS fix with
accuracy at most 50 m, and distance plus accuracy within 150 m of the reported
pin. It records the confirmation time, staff identity, estimated GPS accuracy
and distance, but not the staff coordinates. Browser GPS can be inaccurate or
spoofed; arrival is a staff confirmation, not proof of physical presence or a
repair. It does not resolve the report. Continuous team location sharing is
separate and defaults off when no choice is saved; deployments should review
team location RLS before enabling it. GPS availability, map tiles and routing
depend on the device, network and providers; installed PWAs do not guarantee
background tracking. Test with `npm run test:arrival` and
`npm run test:navigation` as well as lint and the PWA checks.

## Valencia PowerWatch landing page

Replace `[SITE_URL]` and `[CONTACT_EMAIL]` in `index.html`, `public/robots.txt`,
`public/sitemap.xml`, and the landing page JSON-LD with production values before
deployment. The public page links into the Resident and Staff portals with
`?install=1`; each portal should link its matching manifest from its own entry
HTML (`/community-manifest.webmanifest` or `/staff-manifest.webmanifest`).

To test installation, serve the production build over HTTPS (or localhost),
open the relevant portal, and use the browser's install prompt. On iOS Safari,
use Share, then Add to Home Screen. For a Lighthouse audit, run `npm run build`,
serve `dist` with a static server, and run Lighthouse against `/`.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
# Live staff navigation sharing

Apply `supabase/resident_live_tracking.sql` after `staff_live_tracking.sql` to enable
the optional resident view. The staff member must explicitly opt in to sharing with
the report owner in addition to admin sharing. Only the owner of the assigned,
verified report can fetch that shared location, and only while the fix is fresh.
Opening the resident route view sends the staff location and report pin to OSRM;
the displayed distance and time are estimates without live traffic.

Apply `supabase/staff_live_tracking.sql` in Supabase before deploying this feature.
An assigned staff member explicitly enables sharing from the active navigation
screen. An active administrator can then view that person's latest position on
the admin incident map. The app sends a new GPS fix approximately every 15 seconds
while the page is visible; the admin map polls every 10 seconds and hides readings
older than two minutes. The table stores only each staff member's most recent fix,
not a movement history. Ending navigation or stopping sharing deletes the fix when
the network is available; if the app closes or the connection drops, the last fix
can remain stored but is hidden after two minutes. Browser permissions, GPS accuracy,
connectivity and background restrictions affect availability. This feature does not
alter the separate legacy team-location sharing setting.

