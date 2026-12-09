# Security

This app handles **Vercel access tokens** (full account / team / project). Treat them as secrets with the power to deploy, read env vars, and delete projects. The design minimizes exposure; nothing here is a substitute for a security audit in your environment.

## Threat model summary

- **Browser is untrusted**: no secrets in JS bundle; no token in `localStorage` in plaintext; no token in URLs; no logging.
- **Server is stateless**: no DB; no secret persistence; no logging of token/body.
- **Upstream is pinned**: only `https://api.vercel.com`; SSRF-safe path sanitization.
- **App login required**; no insecure defaults; fail-closed.
- **Least privilege**: recommend narrowest Vercel token scope; app cannot exceed your Vercel role.

## Vercel token handling

- User-supplied per account; **never** read from env server-side; **never** stored server-side; **never** logged; **never** returned to browser after saving (browser holds it encrypted; proxy reads header per request).
- **Client-side encrypted vault**: `localStorage`, AES-GCM, key = PBKDF2-SHA256(password, random 16B salt, 250,000 iters, 32B). Salt stored (not secret). Key in memory only while unlocked; `lock()` on logout. **Web Crypto**; no custom crypto.
- **Sent same-origin only** as `X-Vercel-Token` to `/api/vercel/*`; not in query string; not persisted by server.
- **Remove account** deletes local copy; **does not revoke** Vercel token. **Wipe local data** clears vault + salt + theme + session. **Revoke the real token in Vercel** to fully disable.
- Recommend **narrowest scope** (Project or Team over Full Account), **short expiration**, **revoke when done**, and **don't paste tokens you can't revoke**. On Vercel, minting requires appropriate scope; project-scoped tokens can't mint.
- **Secrets in UI**: environment variables are listed **names only**. Vercel can expose decrypted env values to authorized API calls; this app does not fetch or display them, and sensitive/write-only Vercel vars are not readable. Protect any future "reveal" feature.
- **No `VERCEL_TOKEN` in env**; app never uses a server-owned Vercel token.

## App credentials: `.env`-only, no defaults, no leaks

- App login user + password are stored **only in `.env`** (gitignored, never committed, never in source, never sent to client, never logged, never exposed via API). `.env.example` has placeholders only. `.env` is not in `dist`. **No hardcoded credentials.** **No UI/DB/other config.** On hosting platforms, `.env` values map to platform env; nothing else. **No Vercel token in `.env`.**
- Tiny zero-dep `server/env.mjs` loads `.env` (and does not override already-set env); **does not log**. Fail-closed. `.env` **mode 600**. **`npm run set-credentials`** securely writes `APP_USERNAME`/`APP_PASSWORD`, never prints, never commits, no secret on argv, no shell-history leak (stdin/no-echo/env). **Current password is never printed back.** No insecure defaults.
- The pasted Vercel key in testing was used **in-memory only**, never written/stored/printed in screenshots/logs; **revoke + rotate**.

## App-level RBAC

- Roles **`admin`, `operator`, `viewer`**. Source: `APP_ROLE` (single user) or `APP_USERS` JSON in `.env`. Session stores role; `GET /api/auth/me` returns role.
- **Server-enforced in proxy**, not just UI hiding:
  - `viewer`: **GET only** (all mutations 403).
  - `operator`: can create/update/pause/deploy projects + domains + env + remove deployments; **cannot** delete projects, manage team members/invites, mint tokens, change billing, or team-level mutations.
  - `admin`: all app actions.
  - **Team-level mutations require admin**; `DELETE /v9/projects/*` requires admin; `/v1/auth`, `/v1/teams`, `/v2/teams`, `/v1/billing`, `/members`, `/invites`, `DELETE /v1/user` restricted.
- **App RBAC cannot exceed Vercel RBAC.** Effective permission = app role **and** Vercel token scope **and** Vercel team/project role. **Vercel enforces** server-side regardless; disabling UI is not a security boundary. Works across **all token scopes + all plans + all Vercel roles**. See `VERCEL-SCOPES.md`.

## App login
- `APP_USERNAME`, `APP_PASSWORD` (or `APP_USERS`) env; **no default password**; `appConfigured()`; login **503** if unset, **401** on mismatch; `safeEqual` constant-time; per-user role.
- **Stateless session**: `vma_session=base64url(json).HMAC-SHA256`; `exp`; `nonce`; `sub`; `role`. `SESSION_SECRET` (>=16) or ephemeral per-process. `verifySession` re-validates. No session store. No session data returned except `ok`+`role`+`username`.
- Cookie: `HttpOnly`, `SameSite=Strict`, `Secure` when https, `Path=/`, `Max-Age` 8h. No `Domain`. Logout clears.
- **Rate limit**: 8 attempts / 15 min / client key in-memory (per process; on serverless per instance); 429. Strong `APP_PASSWORD` recommended; `SESSION_SECRET` recommended.
- **CSRF**: mutating endpoints require `X-VMA-Request: 1`; **Origin host must match effective host** (`request.url` host + `Host` + `X-Forwarded-Host`, any; `X-Forwarded-Proto` for `Secure`/https; needed on Vercel/serverless where `request.url` host is internal); `SameSite=Strict`; no state-changing GET.
- **No insecure defaults**: no default app username/password; no `Access-Control-Allow-Origin: *`; no reflecting Origin; no `null` origin.

## Proxy security (SSRF / injection)

- `sanitizeApiPath`: must start `/`, no `..`, no `\`, no NUL, no `scheme://`, no `//`, `URL.origin === https://api.vercel.com`, path must be API path; query passthrough; length cap.
- Method allowlist `GET/POST/PATCH/PUT/DELETE`. Body size cap 1 MiB. `Content-Type` restricted to incoming JSON. Upstream only `Authorization` + `Accept` + `Content-Type` added.
- **Response header allowlist** (content-type + rate-limit + retry-after). `Cache-Control: no-store`. Upstream `set-cookie`/`www-authenticate` not forwarded.
- 502 `upstream_unreachable`; no internal details leaked. 401/403/404 mapped. Errors sanitized to `{error:{code,message}}`.

## Browser hardening

- **CSP** `default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'`. No inline scripts; no remote scripts; no `eval`.
- `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy` (camera/mic/geo/payment/usb off), `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, `X-Permitted-Cross-Domain-Policies`, **HSTS** on https, `<meta name="referrer" content="no-referrer">`, `robots noindex`.
- External links `rel="noreferrer noopener"`, `target="_blank"`. URLs sanitized (`safeHttpsUrl`, only `https:` for external). `word-break` + no overflow.
- No `dangerouslySetInnerHTML`. Inputs validated (`validation.ts`). `spellCheck=false` on tokens. `autoComplete` appropriate. `password` type. `noopener`.
- **Recommend HTTPS in production** (cookie `Secure`, HSTS). Self-host behind TLS reverse proxy.

## Destructive-action safety

- Project delete, deployment remove, wipe local data, account removal require **confirmation dialog**; **project delete requires typing exact name**; clear warnings; not reversible; removing local account != revoking Vercel token; **pause** offered as reversible alternative.
- App never auto-runs destructive ops; no GET mutations; CSRF on mutations; no hiding actions.

## Scope honesty

- UI gating is a **hint**, not a security boundary; Vercel enforces server-side. Unknown scope/tier shown as **unknown**, never guessed. Non-destructive probing only. Sensitive data hidden. Read `Docs/VERCEL-SCOPES.md`.

## Dependencies / supply chain

- **Minimal**: `react`, `react-dom` runtime; dev `vite`, `@vitejs/plugin-react`, `typescript`, `@types/*`. **Zero-dependency server.** No `@vercel/sdk`. No lockfile bypass; `npm ci`; `.npmrc` `legacy-peer-deps` (peer-only, not skipping audit). **Stable pinned versions.**
- **`npm audit` -> 0 vulnerabilities** in this build; `npm run audit` = `npm audit --audit-level=high`. Re-run on install; `npm audit fix`; pin. CSP `script-src 'self'`.
- `.gitignore` excludes `node_modules`, `dist`, `.env*`, logs. **No secrets committed.** `.env.example` placeholders only. **No secrets in Docs/README.**

## Build-time

- `tsc` strict; no `any`; no `eval`; no inline JS. `npm audit` clean. `sourcemap:false`. 
- **No emoji**, no em dash. 

## Security audit checklist (for reviewers)

1. `npm ci && npm run build && npm audit`.
2. Confirm no `VERCEL_TOKEN`/`APP_PASSWORD` in source, `.env`, logs, `dist`.
3. Confirm `APP_PASSWORD` + `SESSION_SECRET` set in production; HTTPS; no CORS `*`.
4. Review `server/handler.mjs` (auth, CSRF, origin, sanitize, headers, no-store).
5. Review `src/lib/crypto.ts`, `src/lib/storage.ts`.
6. Confirm destructive actions gated + CSRF; tokens revocable; scope minimal.
7. Confirm no `dangerouslySetInnerHTML`, no open redirects, no SSRF (`sanitizeApiPath`).
8. Rate limits + `Retry-After` handled; no secret logging.

## v1.8.0 update

- New server routes are pinned and session-gated: GitHub public proxy (api.github.com, username/page validated, no credentials forwarded) and domain-status probe (public-hostname validated, https HEAD only, redirects not followed, 6s timeout). Bulk actions are sequential through existing CSRF/RBAC checks.
- Note: domain probes reveal only reachability of domains already returned by your Vercel token; no new data is exposed.
