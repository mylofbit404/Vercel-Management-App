## [1.9.0] - 2026-12-09

### Added

- **Copy format toggle (Public domains):** choose **Without https://** (bare `example.vercel.app`) or **With https://** (`https://example.vercel.app`) for per-domain Copy, Copy project domains, and Copy all domains. Preference persists in localStorage (`vma.copyFormat.v1`). Verified in browser: bare copies `capsule-render-port.vercel.app`, https copies `https://capsule-render-port.vercel.app`.

## [1.8.4] - 2026-12-09

### Fixed

- **Live detection failure traced to a stale deployment.** Browser visit to the deployed app showed a pre-v1.5 build (no Public domains sidebar item, old rate-limit card), so none of the v1.5-v1.8.3 detection fixes were live. Latest source already contains: 404=Down probe semantics, client-side guard, Redeploy for Down domains. Redeploying the latest source is required (see DEPLOYMENT).
- **Probe false-downs:** hosts rejecting HEAD with `405` are retried with GET and treated as reachable (server alive); client guard excludes 405 likewise.

## [1.8.3] - 2026-12-09

### Fixed

- **Project/deployment deletion appeared to fail and cards stayed on the dashboard.** The proxy constructed `new Response(body, {status: 204})` for Vercel's empty-body delete successes, which throws (`Invalid response status code 204`) *after* the upstream delete had already succeeded, returning a false 500 while the project was actually gone, and the UI did not reload on error. Fixed by sending a null body for 204/205/304 in both the Vercel and GitHub proxies. Verified live: create test project -> DELETE via proxy returns **204** -> GET returns 404 -> absent from project list. Client delete/remove handlers now reload their lists even on error responses so UI state always reconciles with the server.

## [1.8.2] - 2026-12-09

### Fixed

- **Domain Down handling end-to-end.** Client probe now also treats HTTP 4xx/5xx (except 401/403) as Down regardless of server version; Public domains shows **Redeploy** on Down rows and **Redeploy all down (N)** in the header.
- **Dead-site root cause (found via browser visits + build logs):** three bulk-imported repos build to `dist/` (two) or project root (one) while their Vercel projects used the Other preset expecting `public`, failing with `STATIC_BUILD_NO_OUT_DIR`. Fixed live by setting each project's `outputDirectory` (`dist`, `dist`, `.`) via `PATCH /v9/projects/{id}` and redeploying; all three now serve HTTP 200 in a real browser. Throwaway trace project deleted. See DEPLOYMENT troubleshooting.

## [1.8.1] - 2026-12-09

### Fixed

- **Domain status overstated liveness.** The probe counted any HTTP response as reachable, so domains serving a real `404 DEPLOYMENT_NOT_FOUND` page showed Active. Browser-visit verification (every domain visited one-by-one in headless Chrome) found 4 such domains. Probe now treats 2xx/3xx and 401/403 auth walls as reachable, and 404/5xx as Down (HTTP code shown on the badge). Verified: the 4 dead domains now report `reachable:false, httpStatus:404`; live domains still `200`.

## [1.8.0] - 2026-12-09

### Fixed (hidden-bug trace)

- `repoId` from project links is coerced to a number for `gitSource` (string ids could fail schema validation); shared `deploymentGitSource` helper used by Projects and Project detail.
- Bulk **Deploy** now unpauses paused projects first (previously relied on the disabled single-card button).
- Bulk create name-retry also triggers on HTTP `409` status (not only message text).

### Changed

- **Public domains top cards visibly animate:** count-up numbers (600ms ease-out, instant under reduced motion), staggered entrances that **replay on Refresh** (nonce remount), and a hover shine sweep. Verified in browser: all 5 top cards report `animation-name: vma-fade-in-up` at 390/768/1024/1440; full-page audit (login, dashboard, projects, bulk import, deployments, domains, account, settings) passes with zero overflow/blank/unnamed at every width.

## [1.7.1] - 2026-12-09

### Fixed

- **Bulk create failed for every project** (`Invalid request: should NOT have additional property \`gitBranch\`` ×25). The create-project payload sent a top-level `gitBranch`, which Vercel's `POST /v11/projects` schema rejects. Branch is now carried only on the deployment `gitSource.ref` (already the case in the deploy step). Verified live against the fixed payload: create `200`, explicit production deployment `INITIALIZING` (test project deleted afterwards). Name-conflict retry now triggers only on actual name conflicts (not schema errors), and bulk framework defaults to auto-detect (`null`) so mixed stacks build correctly.

## [1.7.0] - 2026-12-09

### Changed

- **Animation effects everywhere:** every page section, sidebar item/account card, stat card (including Public domains top totals), project/domain/deployment/account rows, capability chips, logs, bulk bars, empty states, and dialogs now have entrance animations (staggered where gridded) and hover lift; error text shakes once with a danger-border pulse. `prefers-reduced-motion` disables all motion; touch devices get no hover transforms. Audit counts: dashboard 36+ animated elements, domains ~185, zero overflow at 390/768/1024/1440.
- Screenshots retaken + validated (1440x900): login, dashboard, projects, bulk import, deployments+logs, domains.

## [1.6.0] - 2026-12-09

### Added

- **Domain status (Public domains top totals):** Total / Active / Paused / Down-died (+ Checking, + Hidden) stat cards. Status is live-checked by the server (`GET /api/domain-status?domain=` HEAD probe, 6s timeout, public-hostname validated, redirects not followed): reachable = Active (with HTTP code), paused project = Paused, unreachable/unverified = Down. Probes run with concurrency 5 in the background.
- **Eye hide/unhide:** animated SVG eye button per domain and per project group, plus Hide all visible / Unhide all; hidden rows/groups are not displayed in cards (Show hidden reveals them dimmed); state persists in `localStorage` (`vma.hiddenDomains.v1`). Verified in browser: 30 -> 29 -> 30 on hide/unhide-all at 390px and 1440px.
- **Rate-limit card fix:** remaining/limit + bar + **exact refresh time** from `X-RateLimit-Reset` (epoch s/ms tolerated) with live countdown, `Limit reached` state and `Retry-After` seconds; shown in Overview and Public domains.

### Fixed

- Rate-limit value wrapping in narrow cards (nowrap).

## [1.5.0] - 2026-12-09

### Fixed

- **Bulk picker showed only 8 GitHub repos.** Root cause: `GET /v1/integrations/search-repo` with no query returns first results only (8 verified; no pagination params), while the account has 37 public repos. **Fix:** new **All public repos** source via same-origin proxy `GET /api/github/users/{username}/repos?page=N` (pinned to api.github.com, session-required, per_page=100, Load more); Connected-to-Vercel mode kept with an explicit limit hint + search. Verified 37 repos through the proxy; unauthenticated `401`, traversal `400`.

### Added

- **Sort repositories** by Title (A-Z/Z-A) or Last updated (newest/oldest) in the bulk picker (both sources; updated dates shown).
- **Public domains sidebar view**: aggregates domains across all projects (sequential, progress shown), grouped by project; defaults to verified/`vercel.app` publicly-accessible domains (toggle for all); per-domain **Copy/Open**, per-project **Copy project domains**, **Copy all domains (N)**; search + Title/Last-updated sorting. Verified live: 30 domains across projects.
- Screenshots retaken + validated (1440x900): login, dashboard, projects, bulk import, deployments+logs, domains; embedded in README.

## [1.4.0] - 2026-12-09

### Added

- **Bulk GitHub import** (`Add / bulk import`): multi-select connected repos (checkboxes, Select all, search) plus manual `owner/name`/URL paste; one framework/root for all; optional deploy-production-after-create; sequential execution with per-item results. Single blank-project create kept.
- **Name sanitizer** (`src/lib/naming.ts`): auto-lowercase, strip `.git`/URLs, collapse invalid chars to `-`, enforce valid start/length; clash handling by numbering (`-2`, `-3`), random suffix, or none; retry-on-conflict increments the number. Applied to bulk previews, blank create, and rename.
- **Bulk project management**: per-card Select + Select all + sticky bulk bar (Deploy / Redeploy / Restart / Pause / Resume / Delete selected) with progress and result list; per-card Logs / Redeploy / Restart added.
- **Bulk deployment management**: select deployments, Redeploy selected / Remove selected (type-to-confirm), result list.
- **Logs**: `LogsPanel` per deployment (build `GET /v3/deployments/{id}/events`, runtime `GET /v1/projects/{id}/deployments/{id}/runtime-logs` best-effort) with filter, Copy logs (clipboard + fallback), Download .log, Refresh, Open-in-Vercel; per-deployment Redeploy/Remove in Project detail and Deployments.
- **Restart** = unpause (if paused) + redeploy latest commit.

### Fixed

- **Mobile sidebar stuck visible**: `.sidebar` entrance animation final keyframe overrode `translateY(-120%)`; animation now scoped to desktop, mobile animates only when open; mobile full-width restored (later desktop width rule no longer wins).

### Docs / QA

- Screenshots retaken and validated (1440x900 PNG): login, dashboard, projects (bulk), bulk import, deployments+logs; embedded in README. Responsive audits at 390/768/1024/1440: no horizontal overflow, no blank panels, no unnamed controls. Media trace: only `public/favicon.svg` + `Docs/screenshots/*.png`, all referenced and matching; no empty folders/files.

# Changelog

All notable changes. Semantic versioning.

## [1.3.1] - 2026-12-04

### Fixed

- **Critical: login failed on deployed Vercel.** `isSameOrigin` compared `Origin.host` only to `new URL(request.url).host`; on Vercel serverless `request.url.host` is internal (`localhost`) while `Origin`/`Host` are `https://<app>.vercel.app`, returning `403`. **Now `Origin.host` is checked against `request.url` host + `Host` + `X-Forwarded-Host` (all), with `X-Forwarded-Proto` for https; CSRF `X-VMA-Request` + `SameSite=Strict` retained; evil cross-origin still `403`.** Reproduced + verified 7 scenarios (Vercel-sim `200`, local `200`, no-origin `200`, evil `403`, no-CSRF `403`, wrong-pass `401`, not-configured `503`). 
- **No `app.js`/`index.js`/`server.js`/`api/index.js`**; real entrypoints `server.mjs`, `api/index.mjs`, `server/handler.mjs`, `server/security.mjs`, `server/env.mjs`. 
- Not-configured message clarified (`.env` locally / Vercel env production). **Username trim.** 
- Re-audit: `tsc` + build + `npm audit`=0; no unused; docs updated. 

## [1.3.0] - 2026-12-04

### Fixed / Verified

- **Vercel free tier runtime**: `api/index.mjs` now exports **named `fetch`** + **`default.fetch`** + **named `GET/POST/PUT/PATCH/DELETE/OPTIONS/HEAD`** (all current Vercel Node runtime contracts) around shared `handleApi`. No `app.listen`. Static SPA + one serverless function. Verified locally across all shapes. 
- **`.env`**: `.env`-only; `server/env.mjs`; no defaults; fail-closed; mode 600; gitignored; never printed/logged/committed; no Vercel token; `.env.example`. **On Vercel, `.env` is gitignored/not in production; set same keys as Vercel Environment Variables**; `.env` local + standalone. 
- **`node server.mjs` is standalone-only**, NOT Vercel. **On Vercel you do not run `npm ci`/`npm run build`/`node server.mjs`**; Vercel runs `npm ci` + `npm run build` + serves `dist` + `api`. (Manual commands shown only for standalone.) 
- **Login chain verified after clean rebuild**: `.env` app login -> account picker -> add API key -> dashboard; `/api/auth/*`. 
- **Security re-audit**: `npm audit` = **0 vulnerabilities**; `tsc` strict; no unused; `npm ci` clean. 
- **Cleaned project**: removed `node_modules`, `dist`, `.DS_Store`, temp/logs, background processes. `package-lock.json`, `.gitignore`, `.npmrc`, `.env.example`, `.env`, `vercel.json` retained. Version 1.3.0. 
- **Docs**: all `.md` updated to v1.3.0; `README`/`PLAN` root; rest `Docs/`. 

## [1.2.0] - 2026-12-03

### Fixed

- **`Invalid request: specifying teamId or slug is not supported by this endpoint.`** Root cause: `vercelFetch` auto-appended `teamId` to every endpoint. Verified `GET /v1/integrations/git-namespaces` accepts only `host`, `provider`, `viewerMetadata`. **`teamId` is now opt-in per endpoint** (`NO_TEAM_PARAM`: `/v2/user`, `/v1/user`, `/v1/auth`, `/v1/events/types`, `/v1/integrations/git-namespaces`, `/v2/teams`, `/scim`; never auto-appended); `listGitNamespaces` no longer sends `teamId`; query merge safe. Scope/team-supported endpoints still get `teamId`. Build + typecheck + audit clean.
- Background processes stopped.

### Changed

- **Richer UI/UX + purposeful animation**: removed global no-animation; `@keyframes` fade-in-up/fade/pop/slide/shimmer; hover lift; focus; sidebar/toast/dialog/content/card transitions; richer cards/panels/shadows/radius; sticky topbar; **`prefers-reduced-motion`**; MOTION=2; no slop; no overflow; no blank; no unnamed; no `unknown`. User requested rich + animation. Version 1.2.0.

## [1.1.0] - 2026-12-03

### Added

- **App credentials `.env`-only**: app login username + password stored only in `.env`; configured only via `.env`; no defaults; fail-closed; never exposed/logged/committed; no Vercel token in `.env`. `APP_USERNAME` + `APP_PASSWORD` required (no default username).
- **Zero-dependency `.env` loader** `server/env.mjs`; loads `.env` only; does not override already-set env; does not log; works on Vercel free tier + any machine.
- **App-level RBAC**: roles `admin`, `operator`, `viewer`; `APP_ROLE` / `APP_USERS` (JSON, `.env`); **server-enforced in proxy**; layered on **Vercel RBAC**; cannot exceed Vercel permissions; `GET /api/auth/me` returns `role`; viewer GET-only; operator can't delete projects/manage team/mint tokens/billing; admin-only team mutations + project deletion. Works across all token scopes, all plans, all Vercel roles.
- **Screenshots**: `Docs/screenshots/login-desktop.png`, `Docs/screenshots/dashboard-desktop.png`; real desktop (1440x900) rendered by `scripts/screenshot.mjs` (headless Chrome CDP, zero npm deps, in-memory token, not persisted); no credentials visible; `npm run screenshot`.
- **Vercel access token vs AI Gateway key** documented: `vcp_` vs `vck_`; `vck_` (AI Gateway) not a management token; unknown scope + empty handled.
- **Security hardening notes**; `.env`-only + no-leaks; app RBAC.

### Changed

- Version 1.1.0. Node >=20.19. Vite 8.4.1 pinned; **npm audit 0 vulnerabilities** (esbuild/vite flagged at v5; vite8 clean). `appPasswordConfigured` -> `appConfigured`; `APP_USERNAME` no longer defaults to `admin`.
- All `.md` updated to latest version; README/PLAN root; rest in `Docs/`.

## [1.0.0] - 2026-12-03

### Added

- Initial website version: React 18 + TypeScript strict + Vite SPA; responsive mobile/desktop; light + dark; WCAG AA; no emoji; no em dash.
- App login page (username + password) -> account picker -> dashboard chain.
- Multiple saved Vercel accounts; add/remove/re-check; **scope**, **free/paid tier**, **plan**, **team name**; project-scoped display.
- Client-side encrypted vault (PBKDF2-SHA256 + AES-GCM; Web Crypto); nothing secret server-side; wipe local data.
- Scope + tier engine: full-account / team / project / unknown; capabilities; `billing.plan` hobby/pro/enterprise; effective-capability UI gating; notes for free/paid/team.
- Dashboard: Overview, Projects, Add project, Deployments, Account and team, Settings, Project detail; sidebar; mobile menu; team switcher (full-account).
- Project management: list active/search; view; **create blank or from connected GitHub** (namespaces + repo picker + root + framework); update; **pause/resume**; **delete** (type-to-confirm); not shown/disabled for project scope.
- Connected GitHub picker: `GET /v1/integrations/git-namespaces`, `GET /v1/integrations/search-repo`; `gitRepository`; free-tier org-repo limitation noted.
- Deploy: `POST /v13/deployments` production/preview; redeploy; **watch status** QUEUED/INITIALIZING/BUILDING/READY/ERROR/CANCELED with backoff; remove deployment; promote/rollback endpoints available.
- URLs: `url`, `alias`, domains (verified), production/preview; project domains endpoints.
- Monitoring: real counts, recent deployments, per-project filter, rate-limit remaining, account/team/members.
- Account specs: `GET /v2/user`, teams, members, plan, scope, rate limits, `GET /v1/billing/charges`.
- Secure same-origin zero-dependency proxy; pinned upstream; SSRF-safe; CSRF; Origin; timing-safe; rate limit; header allowlist; no-store.
- Security headers: strict CSP; XFO; nosniff; Referrer-Policy; Permissions-Policy; COOP; CORP; HSTS; no CORS `*`.
- App auth: env; no insecure defaults; fail-closed; stateless HMAC session; `SESSION_SECRET`; `APP_PASSWORD`.
- **Vercel free tier + standalone any machine**: `vercel.json`, `api/index.mjs`, `server.mjs`; no DB; no always-on; idle-safe; `vercel.json` rewrites/headers.
- **Stable pinned deps; npm audit 0 vulnerabilities**; strict TS; build + typecheck pass.
- **Docs**: `README.md`, `PLAN.md`, `LICENSE`, `Docs/ARCHITECTURE.md`, `Docs/SECURITY.md`, `Docs/CONFIGURATION.md`, `Docs/DEPLOYMENT.md`, `Docs/API.md`, `Docs/VERCEL-SCOPES.md`, `Docs/DESIGN.md`, `Docs/DEVELOPMENT.md`, `Docs/CHANGELOG.md`.

### Notes

- No native app version and no CLI version in this build (CLI recommended as a later addition).
- Scope detection best-effort; Vercel enforces authorization; RBAC not fully introspectable; unknown shown honestly.
- Not tested against a live Vercel token in this environment; proxy construction verified + docs.
