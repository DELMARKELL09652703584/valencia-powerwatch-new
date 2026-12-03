# React + Vite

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
