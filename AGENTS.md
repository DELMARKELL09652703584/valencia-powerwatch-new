# AGENTS.md

## Scope

- React 19 + Vite 8 PWA lives in `frontend/`. Run frontend commands from `frontend/`.
- Node.js + Express API lives in `backend/api/`. Entrypoint: `backend/api/src/index.js` (modularized into `config.js`, `pushDelivery.js`, `alertWorker.js`, and `routes/{advisories,push,assistant}.js`).
- PostgreSQL schemas, migrations, and read-only health/seed scripts live in `backend/database/{schema,migrations,seeds-and-checks}/`.
- Entry: `frontend/src/main.jsx` → `frontend/src/routes/App.jsx`.

## Commands

- From `frontend/`:
  - `npm run dev` — Vite dev server
  - `npm run lint` — ESLint (`dist/` ignored)
  - `npm run build` — production build (`vite-plugin-pwa` generates `dist/sw.js` and `dist/app-version.json`)
  - `npm run preview` — serve `dist`
  - `node --test tests/*.test.mjs` — unit and PGlite SQL security/workflow tests
  - `npm run test:navigation`, `test:pwa`, `test:offline`, `test:push`, `test:advisories`, `node tests/panel-e2e.mjs` — Playwright E2E suites
  - Use `npm install --legacy-peer-deps` when adding dependencies (`vite-plugin-pwa@1.1.0` peers cap at Vite 7 while this app uses Vite 8).
- From `backend/api/`:
  - `npm start` / `node --check src/index.js`

## Routing

- No React Router usage. `frontend/src/routes/App.jsx` renders `Guard.jsx` around `resolvePage()` from `routes.jsx` (`pageRoutes` Map + report detail regex). Pages load via `React.lazy()` and `Suspense`, and navigation uses `<a href>`.
- Section guard in `src/routes/Guard.jsx` resolves `public.users.role` and enforces `/community/*`, `/staff/*`, and `/admin/*` boundaries (`/login` shared for resident & staff, `/admin/login` for admin).

## Shared Frontend Utilities & Modules

- `frontend/src/lib/supabase.js` — Supabase client initialization plus shared `requireSupabaseClient` / `requireCurrentUserId` guards.
- `frontend/src/lib/formatters.js` — Shared date/time, relative time, coordinate, and barangay/text normalization utilities.
- `frontend/src/components/common/MapHelpers.jsx` — Shared React-Leaflet size, click-pin, and viewport helpers.
- `frontend/src/lib/locales/{fil,bce}.js` — Dependency-free Filipino and Bisaya dictionaries consumed via `useLanguage()` (`src/lib/i18n.js`).

## Styling and UI

- Tailwind v4 via `@tailwindcss/vite` (theme tokens in `frontend/src/index.css` under `@theme`: `brand-blue`, `brand-navy`, `brand-yellow`, `brand-paper`, `sidebar-*`, and `pw-*` motion utilities).
- shadcn (`base-nova` style, JSX, `lucide-react` icons, `@base-ui/react` primitives) lives in `frontend/src/components/ui/`. `@` aliases `frontend/src/`.
- `dist/` is generated and gitignored; rebuild instead of editing it.
