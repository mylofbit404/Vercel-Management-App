# Architecture

## Overview

Vercel Management App is a **single-page web app** plus a **thin same-origin server**. The browser never talks to api.vercel.com directly; it talks to our own `/api/*`. One shared request handler is deployed two ways.

```
Browser (React SPA)
  | same-origin HTTPS
  v
+-----------------------------+
| handleApi(request)          |   server/handler.mjs (zero-dependency Node ESM)
|  /api/auth/*  app login     |
|  /api/vercel/* proxy        |   pinned -> https://api.vercel.com
|  /api/health                |
|  static + SPA fallback      |
+-----------------------------+
   Adapters:
     api/index.mjs      Vercel serverless (Node runtime, web fetch handler)
     server.mjs         standalone Node http server, serves dist/
```

## Frontend (`src/`)

- **React 18 + TypeScript strict**, no UI framework, no router (explicit state machine), no global state lib.
- **Stages**: `login` -> `accounts` -> `dashboard`. `App.tsx` owns stage, vault, selected account, profile, theme.
- **Dashboard** (`Dashboard.tsx`): responsive sidebar (mobile menu), team switcher (full-account), views `overview | projects | add-project | deployments | account | settings`, plus `ProjectDetail`.
- **`lib/`**:
  - `api.ts` proxy client `vercelFetch`, error/rate-limit extraction, CSRF header.
  - `vercel.ts` Vercel REST wrappers.
  - `scope.ts` tier + scope probing -> `AccountProfile` + `Capabilities`.
  - `deployment.ts` status mapping/URL extraction.
  - `crypto.ts` PBKDF2-SHA256 (250k) + AES-GCM; base64url.
  - `storage.ts` encrypted `localStorage` vault + theme; no server persistence.
  - `session.ts` app auth client; `validation.ts`.
- **Styling**: hand-written `styles.css`, CSS variables, light + dark, mobile-first, `prefers-reduced-motion`, no emoji, no em dash, WCAG AA.
- **States**: every async view has loading / empty / error; `aria-live`, labels, focus-visible, keyboard.

## Server (`server/`, `api/`, `server.mjs`)

- `handler.mjs` `handleApi(request, { staticDir }) -> Promise<Response>` (Web Fetch API; Node 18+).
- **App auth**: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`. **Credentials `.env`-only** (`server/env.mjs`, no defaults, no override, no logging, never exposed); `APP_USERNAME`+`APP_PASSWORD` (or `APP_USERS`); **app RBAC** `APP_ROLE`/`APP_USERS` `admin|operator|viewer`, server-enforced in proxy, layered on Vercel RBAC; `safeEqual` (timing-safe); fail-closed; login rate limit; **stateless HMAC-SHA256 session** `vma_session` (HttpOnly, SameSite=Strict, Secure on https, 8h). `SESSION_SECRET` or ephemeral.
- **CSRF**: custom header `X-VMA-Request: 1` required on mutating calls + Origin host match + SameSite=Strict.
- **Proxy** `/api/vercel/*`: requires session; requires `X-Vercel-Token`; method allowlist; **`sanitizeApiPath`** pins `https://api.vercel.com`, blocks `..`, `\\`, absolute/protocol, query passthrough; upstream `Authorization: Bearer`; **response header allowlist**; `Cache-Control: no-store`; token never reflected/logged/stored; 502 on unreachable.
- **Security headers** on every response: strict CSP, `X-Content-Type-Options`, `X-Frame-Options DENY`, `Referrer-Policy no-referrer`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, HSTS on https. No CORS allowlist emitted.
- **Static**: safe path containment, MIME, immutable cache for `/assets`, SPA fallback only for extensionless paths, 404 otherwise.

## Why a proxy is mandatory

Vercel's api.vercel.com does **not** emit CORS headers. A client-only static site cannot call it from the browser. The same-origin proxy solves CORS, keeps the Vercel token out of any third party, and centralizes auth/CSRF/header hygiene. (Vercel's own docs recommend proxying server-to-server.)

## "Never dies even on one visited"

- No background worker, no long-running process, no database, no required external state.
- Stateless auth + client-side vault; ephemeral filesystem safe; horizontally scalable; scales to zero.
- Env read **lazily** at request time; never throws at import; app renders + shows error states when Vercel is unreachable; no required env besides `APP_PASSWORD` to log in; works on a single visit.
- On serverless, set `SESSION_SECRET` (ephemeral per instance otherwise) and `APP_PASSWORD`.

## Data flow

1. App login -> server sets session cookie; client derives vault key (PBKDF2 from app password); unlock encrypted vault.
2. Add account -> `probeAccount(token)` calls user/teams/team/projects -> tier + scope + team -> save encrypted. 
3. Select account -> re-probe live -> dashboard.
4. All Vercel calls go `browser -> /api/vercel -> api.vercel.com` with the chosen token + `teamId`.
5. Nothing about the token is sent anywhere except our proxy + Vercel; nothing is stored server-side.

## v1.8.0 update

- Client libs: `src/lib/naming.ts` (sanitized unique project names), `src/lib/bulk.ts` (sequential bulk runner), `src/lib/github.ts` (all-public-repos paging + sorting), `src/lib/domainStatus.ts` (probe client), `src/lib/clipboard.ts`.
- Views: bulk import (`AddProject`), bulk management (`Projects`, `Deployments`), `LogsPanel` (build/runtime logs, copy/download), `PublicDomains` (aggregate all project domains; live status probe; eye hide/unhide; count-up top cards), `RateLimitCard` (exact refresh time).
- Server proxies: existing `/api/vercel/*` plus `GET /api/github/users/{username}/repos` (public repos, no credentials) and `GET /api/domain-status` (validated HEAD probe). Same handler drives Vercel serverless (`api/index.mjs`) and standalone (`server.mjs`).
