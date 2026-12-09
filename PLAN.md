# PLAN.md

**Version 1.9.0.** (`.env`-only app credentials; app-level RBAC; real screenshots; all docs updated.)

Implementation plan for **Vercel Management App** (website version). Status reflects work completed in this build.

## Goals

- Website (web app) version, responsive mobile/desktop, no UI/UX issues.
- Usable on **Vercel free tier (Hobby)** AND on any other machine/server.
- **Never dies when idle or on a single visit**: no always-on process, no database, no in-memory requirement, stateless; renders and fails gracefully.
- App-level **login page (username + password)** -> choose **existing saved Vercel account/API key** or **add new API key** -> dashboard. **Multiple accounts**. Saved accounts show **Free/Paid tier** + **team name** + scope.
- Manage **all projects**: active list, view, create, update, pause/resume, delete; **connected GitHub repo picker**; **deploy**; **deploy status**; **all URLs**; **overview**; **account specs**; **team**; scope-aware gating for **free tier / paid tier / team**.
- **Stable versions**, **no known vulnerabilities** (`npm audit` clean), **security audit** ready. See `Docs/SECURITY.md`.
- **README.md**, **PLAN.md**, and **Docs/*.md** (all other markdown in `Docs/`).

## Architecture decision

- **Web app** (my recommendation from brainstorming), not native app or CLI.
- **Vite + React 18 + TypeScript strict** SPA, hand-written responsive CSS, WCAG AA.
- **Same-origin server-side proxy** (`/api/vercel/*`) because api.vercel.com has no CORS; **zero-dependency Node ESM** server.
- **Two adapters, one handler**: Vercel serverless (`api/index.mjs`) + standalone Node (`server.mjs`).
- **Stateless**: HMAC session cookie; no DB; **client-side encrypted vault** (PBKDF2 + AES-GCM) for Vercel tokens; nothing secret server-side.
- Works on Vercel Hobby + any Node host. 

## Tier + scope model

- **Tier**: `billing.plan` -> `hobby`=Free, `pro`=Paid, `enterprise`=Paid, else Unknown. Source `GET /v2/teams/{id}`, `GET /v2/teams`, `GET /v2/user`. Team name from `name`/`slug`.
- **Scope** (non-destructive probing): Full Account (user + teams readable) / Team (team readable, user not) / Project (single project, no user/team) / Unknown. Capabilities computed. See `Docs/VERCEL-SCOPES.md`.
- **Dashboard adapts** to scope + tier; disables unavailable actions; shows notes.

## Phases

- [x] Security model + config (`APP_USERNAME`/`APP_PASSWORD`, `SESSION_SECRET`, fail-closed, no defaults, `.env.example`, `.gitignore`, `.npmrc`).
- [x] Zero-dep server: auth, CSRF, Origin, rate-limit, pinned SSRF-safe proxy, header filtering, security headers, SPA fallback, static.
- [x] Vercel adapter + `vercel.json` (Vite preset, rewrites, headers, npm ci, no Hobby-incompatible features).
- [x] SPA: Login, AccountPicker (+add/remove/re-probe), Dashboard (sidebar, mobile, team switcher), Overview, Projects, AddProject (blank + GitHub picker), ProjectDetail, Deployments (watch/backoff), AccountView, Settings, ConfirmDialog, Toast.
- [x] Vercel client: user, teams, members, projects, create/update/delete, pause/unpause, deployments create/get/list/remove/redeploy, domains, env names, git namespaces, search-repo.
- [x] Scope/tier engine; capabilities.
- [x] Client crypto vault; app session client; CSRF header.
- [x] Accessible states: empty/loading/error; keyboard; focus; contrast; no emoji; no em dash; reduced motion.
- [x] **npm audit clean**, typecheck clean, build passes, smoke-tested server (auth/CSRF/proxy/headers/fallback).
- [x] **Top-card animation + hidden-bug trace**: count-up numbers, replay-on-refresh entrances, hover shine on Public domains totals; repoId coercion, 409-only name retry, bulk Deploy unpauses first.
- [x] **Animation everywhere**: entrances/hover on every page, sidebar, section, card (incl. Public domains top stat cards), rows, chips, logs; error shake; reduced-motion respected.
- [x] **Domain status + eye hide/unhide + rate-limit refresh time**: live probe totals (Active/Paused/Down), animated eye toggles (single/project/all, persisted), exact `X-RateLimit` refresh countdown.
- [x] **All-public-repos source + sorting**: GitHub API proxy (`/api/github/users/{user}/repos`, paginated) fixes the 8-repo Vercel limit (37 public repos verified); Title/Last-updated sorting in picker and domains.
- [x] **Public domains sidebar view**: aggregate all project domains, Copy/Open/Copy-all/Copy-project, verified filter, Title/Last-updated sort.
- [x] **Bulk import + bulk management + logs**: multi-select GitHub import (auto-lowercase/numbering/random names), bulk Deploy/Redeploy/Restart/Pause/Resume/Delete, deployment Logs (build/runtime, copy/download), per-deployment Redeploy/Remove.
- [x] **`.env`-only app credentials** (no defaults; fail-closed; never exposed/logged/committed; `server/env.mjs`).
- [x] **App-level RBAC** `admin/operator/viewer` (`APP_ROLE`/`APP_USERS`, `.env`); server-enforced; layered on Vercel RBAC.
- [x] **Screenshots** `Docs/screenshots/*` + `scripts/screenshot.mjs`.
- [x] **README.md** (non-CLI, 11 sections), **PLAN.md**, **Docs/**: ARCHITECTURE, SECURITY, CONFIGURATION, DEPLOYMENT, API, VERCEL-SCOPES, DESIGN, DEVELOPMENT, CHANGELOG.

## Verification

- `npm ci && npm run build` (tsc strict + Vite).
- `npx tsc --noEmit` (`npm run typecheck`).
- `npm audit` -> 0 vulnerabilities (`npm run audit` = `npm audit --audit-level=high`).
- WCAG AA contrast verified for key pairs (light + dark).
- Standalone server smoke test: login CSRF, 401/403/400 paths, proxy guards, security headers, SPA fallback, static.
- No real Vercel token used; proxy to api.vercel.com verified by construction + docs, not against a live account.

## Known limits

- Tier/plan reading depends on Vercel exposing `billing.plan` for your token scope; **unknown** shown honestly, never guessed.
- Scope detection is best-effort probing; write permission ultimately enforced by Vercel; RBAC (Pro/Enterprise) not fully introspectable; disabled UI is a hint, not a security boundary.
- In-memory login rate limit is per process; on serverless it's per instance; rely on Vercel upstream limits + a strong password. 
- No CLI version and no native app in this build (CLI was recommended as a later addition).
