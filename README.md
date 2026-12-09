# Vercel Management App

## Badges

![Version](https://img.shields.io/badge/version-1.9.0-blue)
![Stack](https://img.shields.io/badge/stack-React%2018%20%2B%20TypeScript%20%2B%20Node-3178c6)
![Platform](https://img.shields.io/badge/platform-Vercel%20Hobby%20%7C%20Node%20%7C%20any%20server-lightgrey)
![License](https://img.shields.io/badge/license-MIT-green)

## Description

Vercel Management App is a self-hosted website for managing Vercel accounts and projects. It signs you in with an app-level username and password, lets you keep multiple Vercel access tokens (encrypted on your device), detects each token's scope (full account, team, or project) and plan tier (free Hobby or paid Pro/Enterprise) plus team name, and gives you a responsive dashboard to create, view, deploy, monitor, pause, and delete projects, watch deployment status, list every URL, manage domains and environment-variable names, and read account and team info. It runs on the **Vercel free (Hobby) tier** or on **any other machine or server**, needs no database, and keeps working when idle.

## Features

- **`.env`-only app credentials**: app login username + password stored only in `.env` (gitignored, mode 600, never committed, never exposed/logged/printed, no defaults, fail-closed); configured only via `.env`; **never printed back**; reset via editing `.env` or `npm run set-credentials`.
- **App-level RBAC**: roles `admin`, `operator`, `viewer` (`.env` `APP_ROLE` or `APP_USERS`), server-enforced, **layered on top of and never exceeding Vercel RBAC** (team/project roles, access groups, plan). `GET /api/auth/me` returns role.
- **Two-layer login**: app login (username + password from `.env`) then choose a saved Vercel account or add a new API key.
- **Multiple Vercel accounts**: saved accounts, each showing scope, **Free/Paid tier**, plan, and **team name**; re-check or remove any time.
- **Scope-aware dashboard**: adapts to Full Account / Team / Project tokens; shows effective capabilities; disables actions your scope cannot perform; explains free-tier vs paid-tier vs team differences.
- **Project management**: list all active projects, search, view detail, **create** (blank or from a connected GitHub repo picked from your namespaces), **update/rename (auto-sanitized)**, **pause/resume**, **delete** (with type-to-confirm).
- **Bulk actions**: select many projects or deployments (checkboxes, Select all) and **Deploy / Redeploy / Restart / Pause / Resume / Delete** (projects) or **Redeploy / Remove** (deployments) in one run, sequentially with a live progress counter and a per-item result report. Bulk import: pick many GitHub repos (or paste `owner/name` URLs), auto-lowercase + de-duplicate names, create + optionally deploy production for all.
- **Name sanitizer**: any repo/title (e.g. `Daftar-Harga-Website`, `My App!`) becomes a valid lowercase Vercel name; clashes auto-suffix by numbering (`-2`, `-3`), random (`-xxxx`), or none, with retry-on-conflict.
- **Logs**: per-deployment **build logs** (`GET /v3/deployments/{id}/events`) and **runtime logs**, with filter, **Copy logs**, **Download .log**, Refresh, and Open-in-Vercel. Redeploy from the logs view too.
- **GitHub repo picker (all repos, not just 8)**: **All public repos** mode lists every public repo for a username via the GitHub API (paginated, Load more): Vercel's connected list returns first results only; **Connected to Vercel** mode keeps the Vercel list with search. Both support multi-select, manual `owner/name` paste, **sort by Title (A-Z/Z-A) or Last updated (newest/oldest)**, sanitized-name previews, one framework/root for all, then create + deploy all.
- **Deploy**: trigger production/preview deployment, redeploy, watch live status (QUEUED, INITIALIZING, BUILDING, READY, ERROR, CANCELED) with backoff, remove deployment.
- **URLs**: deployment URL, aliases, custom domains, verified status; production/preview links.
- **Public domains (sidebar)**: aggregates domains across **all** projects into one view (verified / `vercel.app` publicly-accessible by default, toggle to show all), grouped by project, with **Copy** per domain, **Open**, **Copy project domains**, **Copy all domains**, search, **sort by Title or Last updated**, and a **Copy format** toggle (**Without https://** bare domains like `example.vercel.app`, or **With https://** full URLs like `https://example.vercel.app`; applies to single/project/all copies and persists locally). Top stat cards show **Total / Active / Paused / Down-died** with **count-up animation, staggered entrance, and hover shine** (live-checked via server probe: reachable = Active, paused project = Paused, unreachable/unverified = Down); entrances replay on Refresh. **Eye hide/unhide** (animated SVG eye) per domain and per project, plus **Hide all visible / Unhide all**; hidden state persists locally and hidden cards are not displayed (Show hidden to restore).
- **Rate-limit card**: shows remaining/limit with a bar and the **exact refresh time** (`Refreshes at 7:37:49 PM (in 1m 10s)`, live countdown every 15s; `Limit reached` + Retry-After when exhausted) from `X-RateLimit-*` response headers.
- **Monitoring**: overview with real counts, recent deployments, rate-limit remaining, per-project deployments; filter by project.
- **Account and team**: user info, plan, scope, team, members, rate limits.
- **Secure by default**: same-origin server proxy (no browser CORS exposure), no secrets in the browser bundle, Vercel token never stored or logged server-side, client-side encrypted vault, CSRF + Origin checks, SSRF-safe pinned upstream, strict CSP and headers, no insecure defaults, fail-closed `.env`-only login, app RBAC, no credential leaks.
- **Portable**: zero-dependency Node server; static frontend; no always-on process; no database; works on Vercel free tier and any Node host.
- **Rich, animated, accessible UI**: animation on **every** card, section, sidebar item, and area (staggered entrances, hover lift, eye pop, shake-on-error; `prefers-reduced-motion` disables all), responsive, WCAG AA, no overflow: WCAG AA contrast, keyboard support, focus management, empty/loading/error states, mobile-first layout, light + dark themes, purposeful animation with reduced-motion.

## Tech Stack

- **Frontend**: React 18, TypeScript (strict), Vite, hand-written CSS (no UI framework), Web Crypto (PBKDF2 + AES-GCM).
- **Server**: zero-dependency Node ESM; shared `handleApi`; **Vercel serverless adapter** (`api/index.mjs`) and **standalone Node server** (`server.mjs`).
- **API**: Vercel REST API v10/v11/v9/v13/v7/v2/v1; no `@vercel/sdk` dependency; same-origin proxy.
- **Persistence**: browser `localStorage` encrypted vault only; nothing server-side.
- **Auth**: app username/password (`.env` only, no defaults, fail-closed); **app RBAC** `APP_ROLE`/`APP_USERS`; stateless HMAC-SHA256 session cookie; CSRF header + Origin + SameSite=Strict.
- **Build/test tooling**: `tsc`, `vite`, `npm audit`.

## Requirements

- **Node.js 20.19.0+** for building. Runtime server needs Node 18+ but the project pins 20.19.0+.
- **npm** (uses `package-lock.json`; `legacy-peer-deps` is set in `.npmrc`).
- **No database, no external services** required. **`APP_USERNAME` + `APP_PASSWORD` in `.env` required** (no defaults; login fails closed).
- To use Vercel features, a **Vercel access token** (`vcp_...`, Account > Settings > Tokens; NOT a Vercel AI Gateway `vck_` key). Free Hobby works; paid Pro/Enterprise unlocks more.
- **Vercel free tier compatible**: deploy as a Vercel project on Hobby; needs one serverless function slot (`api/index.mjs`); no commercial restriction on this app itself, but note Vercel Hobby fair-use applies to *your* Vercel account.
- Any other machine: run `npm run build` then `node server.mjs` (or `npm start`).

## Getting Started

```bash
# 1. Install
git clone <repository-url> "Vercel Management App"
cd "Vercel Management App"
npm ci

# 2. Configure app login (required). No default password.
cp .env.example .env
# edit .env ONLY: set APP_USERNAME, APP_PASSWORD, SESSION_SECRET (+ optional APP_ROLE/APP_USERS)
# or securely: printf '%s' 'your-long-password' | npm run set-credentials -- --username admin --password-stdin

# 3. Build
npm run build

# 4a. Run standalone on any machine
node server.mjs
# then open http://localhost:8787

# 4b. Or run dev (Vite on :5173 proxies /api to :8787; run `node server.mjs` too)
npm run dev
```

Then: sign in -> add a Vercel access token (label it) -> it verifies and shows tier/team/scope -> dashboard.

### Deploy to Vercel (free tier)

```bash
# vercel.json already configured. On Vercel, set environment variables:
# APP_USERNAME, APP_PASSWORD, SESSION_SECRET  (app credentials only via .env; no Vercel token here)
npx vercel@latest deploy
```

`npm ci`, `npm run build`, `dist` output, and `/api/*` rewrites are preset in `vercel.json`. **On Vercel you do not run `npm ci`/`npm run build`/`node server.mjs` yourself.** `node server.mjs` is **standalone-only**. The app itself is separate from the Vercel accounts it manages.

## Usage

- **Login page**: enter app username + password (set via `APP_USERNAME` / `APP_PASSWORD`).
- **Account picker**: choose a saved account, re-check, remove, or **Add new API key**. Each entry shows scope, free/paid tier, plan, team. The token is verified against Vercel before saving and stored encrypted on this device.
- **Dashboard** (sidebar; mobile menu):
  - **Overview**: scope, tier, team, real project/deployment counts, rate limit, effective capabilities, scope notes, recent deployments.
  - **Projects**: search, active/paused, per-card **Select** checkbox + **Select all**, sticky **bulk bar** (Deploy / Redeploy / Restart / Pause / Resume / Delete selected) with progress + result list; per-card View / Logs / Deploy / Redeploy / Pause / Restart / Delete; full-account users can switch team.
  - **Add / bulk import**: blank (auto-sanitized name preview) or **from GitHub in bulk** (namespace + multi-select repo picker + manual paste + name-clash handling + Deploy-after-create); creates via `POST /v11/projects` then `POST /v13/deployments`. Hidden/disabled for project-scoped tokens.
  - **Deployments**: filter by project, **bulk select + Redeploy/Remove selected**, status, URLs, **Watch**, **Logs (build/runtime, Copy/Download)**, redeploy, remove.
  - **Account and team**: specs, plan, scope, team, members, rate limits.
  - **Settings**: theme, saved accounts, switch, sign out, wipe local data.
- **Project detail**: overview, URLs, domains (verified), recent deployments each with **Logs / Redeploy / Remove**, environment-variable **names**, deploy production/preview, **Restart**, pause/resume, rename (auto-sanitized), **delete** (type name to confirm).
- **Destructive actions** require confirmation; project delete requires typing the exact name.

See `Docs/VERCEL-SCOPES.md` for what each token scope and each tier can and cannot do.

## Configuration

| Variable | Purpose | Default |
|----------|---------|---------|
| `APP_USERNAME` | App login username. **`.env` only.** | (unset; required) |
| `APP_PASSWORD` | App login password. **`.env` only. Required**; no default; login fails closed (503) if unset. | (unset) |
| `SESSION_SECRET` | HMAC session signing secret, >=16 chars. Set in production; otherwise ephemeral per process. | (ephemeral) |
| `PORT` | Standalone server port | `8787` |
| `HOST` | Standalone bind host | `0.0.0.0` |
| `NODE_ENV` | Standard Node mode | (unset) |

No Vercel token is read from env or stored server-side; users supply tokens in the UI. **App credentials are `.env`-only.** See `Docs/CONFIGURATION.md`, `Docs/SECURITY.md`, `.env.example`. Local theme + encrypted vault live in browser `localStorage` (`vma.*`).

## Deployment

- **Vercel (Hobby free tier)**: `vercel.json` preset; set `APP_USERNAME`, `APP_PASSWORD`, `SESSION_SECRET`. One Node serverless function. No DB. See `Docs/DEPLOYMENT.md`.
- **Standalone anywhere**: `npm ci && npm run build && node server.mjs` behind a reverse proxy with TLS. Set `PORT`/`HOST`. 
- **Build command**: `npm run build`. **Output**: `dist`. **Start**: `node server.mjs`.
- HTTPS recommended in production (session cookie `Secure`, HSTS). No persistent state; horizontally scalable; safe on ephemeral filesystems.
- **Never dies when idle / on one visit**: no background worker, no in-memory requirement, no DB; reads env lazily; renders graceful empty/error states; works when Vercel API is temporarily unreachable.

## License

MIT License. See `LICENSE`.

---

**Screenshots** (real, 1440x900, generated from the running app via `scripts/screenshot.mjs`; no credentials visible; validated PNG):

![Login](Docs/screenshots/login-desktop.png)

![Dashboard overview](Docs/screenshots/dashboard-desktop.png)

![Projects with bulk selection](Docs/screenshots/projects-desktop.png)

![Bulk import from GitHub](Docs/screenshots/bulk-import-desktop.png)

![Deployments with build logs](Docs/screenshots/deployments-logs-desktop.png)

![Public domains](Docs/screenshots/domains-desktop.png)

Full documentation in `Docs/`: `ARCHITECTURE.md`, `SECURITY.md`, `CONFIGURATION.md`, `DEPLOYMENT.md`, `API.md`, `VERCEL-SCOPES.md`, `RBAC.md`, `DESIGN.md`, `DEVELOPMENT.md`, `CHANGELOG.md`, `screenshots/`. Project plan in `PLAN.md`.
