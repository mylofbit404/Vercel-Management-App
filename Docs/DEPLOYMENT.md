# Deployment

This app is **portable**, **stateless**, and **database-free**. It runs on **Vercel free tier (Hobby)** or **any machine with Node**.

## Vercel free tier (Hobby)

**Project name must be lowercase, no spaces, no `---`.** The app source is fine; **`npx vercel build --yes`** in a **lowercase no-space directory** -> **`Build completed successfully`, `.vercel/output`**. (Fails only if directory/project name is e.g. `Vercel Management App`.) **On Vercel you don't run `node server.mjs`.**

`vercel.json` is preset.

```bash
npx vercel@latest deploy          # connect repo in dashboard. Vercel runs npm ci + npm run build itself.
# Do NOT manually run npm ci / npm run build / node server.mjs on Vercel.
```

On Vercel, set environment variables (`.env` pattern; not in code; not committed). **`.env` is gitignored and not read in Vercel production; set the same keys as Vercel Environment Variables.** `.env` is the local source + `.env.example` template; nothing secret is committed.

| Var | Value |
|-----|-------|
| `APP_USERNAME` | your app login username (`.env` only; required) |
| `APP_PASSWORD` | strong password (required; no default; `.env` only) |
| `SESSION_SECRET` | random >=16 chars |

What happens:

- **Framework** `vite`, **build** `npm run build`, **install** `npm ci`, **output** `dist`.
- Static SPA served by Vercel CDN; SPA fallback `/index.html`; `/api/*` rewritten to `api/index.mjs`.
- **One Node serverless function** (`api/index.mjs`, `runtime: nodejs`). Fits Hobby.
- Security headers in `vercel.json` + handler; CSP; HSTS (Vercel HTTPS).
- **No database, no always-on process, no cron, no websockets, no persistent FS, no Vercel token env.**
- **No Vercel-only runtime features required**; works if you copy `dist` + `server` to any Node host instead.
- **Hobby fair use applies to the Vercel account hosting this app** (non-commercial); that is separate from which Vercel accounts this app *manages*. The app itself has no required paid features.

## Standalone on any machine / server

```bash
npm ci
npm run build
# configure env (see CONFIGURATION.md), e.g.:
APP_USERNAME=admin APP_PASSWORD=... SESSION_SECRET=... PORT=8787 node server.mjs
```

- `server.mjs` serves `dist/` + `/api/*`. Node 18+ runtime; project pins Node 20.19+ for build.
- Put behind **HTTPS reverse proxy** (Caddy/Nginx/Traefik) in production; forward `X-Forwarded-Proto: https` + `X-Forwarded-For`.
- Set `HOST=127.0.0.1` if only local + proxy. `PORT`.
- **No persistent storage**; can run read-only FS; ephemeral; multiple replicas (set `SESSION_SECRET` shared); scales to zero; **idle-safe**.
- `GET /api/health` for liveness.

## Other serverless / static+functions hosts

- Deploy `dist` static + `api/index.mjs` as a Node serverless function; ensure `/api/*` reaches it; ensure `server/` is included in the function bundle. Provide env. No DB.

## Build

- `npm run build` (`tsc` strict + `vite build`). `npm run typecheck`. `npm run audit`. `npm run clean`.
- `.npmrc` `legacy-peer-deps=true`; `package-lock.json` committed.

## Secrets

- Only `APP_PASSWORD`, `SESSION_SECRET`, `APP_USERNAME`. **No Vercel token.** Never log. See `SECURITY.md`.

## Production checklist

1. HTTPS + HSTS; **no `APP_PASSWORD`/`SESSION_SECRET` in repo**; `.env` gitignored; strong values; app creds `.env`-only.
2. `SESSION_SECRET` set (stable, shared).
3. `npm ci && npm run build && npm audit`.
4. Confirm CSP/security headers; `no-store` API; `SameSite=Strict` cookie; `Secure`.
5. Reverse proxy preserves `Origin`/`Host`; `X-Forwarded-Proto`.
6. Users connect Vercel with narrowest token scope + short expiry; revoke on removal.

## v1.8.0 update

- Deploy unchanged: Vercel free tier (lowercase project name, `npm ci || npm install`, `npm run build`, `dist` + one Node serverless `api/index.mjs`) or standalone (`npm ci && npm run build && node server.mjs`).
- Ensure `package-lock.json` is committed (required by `npm ci`); never commit `.env`.
- Post-deploy: set `APP_USERNAME`, `APP_PASSWORD`, `SESSION_SECRET` (+ optional `APP_ROLE`/`APP_USERS`) in the host environment, redeploy, then log in and add a revocable `vcp_` token in the UI.

## Troubleshooting: `STATIC_BUILD_NO_OUT_DIR` (No Output Directory named "public" found)

Symptom: build completes, then Vercel fails looking for a `public` output directory. This means the deployment used the **Other** framework preset instead of Vite, so `vercel.json` (`framework: "vite"`, `outputDirectory: "dist"`) did not take effect for that project/deployment. Verified locally: `npx vercel build --yes` on this repo finishes with `Build completed successfully` and `.vercel/output/static/index.html`.

Fix (pick both, then redeploy as a NEW deployment, not Retry):

1. Confirm the deployed commit's repo root contains `vercel.json`, `package.json`, and `vite.config.ts` (Vite `build.outDir: "dist"`).
2. Vercel Dashboard > Project > Settings > Build and Deployment:
   - Framework Preset: **Vite**
   - Root Directory: **empty** (package.json is at repo root)
   - Build Command: `npm run build`
   - Output Directory: `dist` (override on, value `dist`)
   - Install Command: `npm ci`
3. Redeploy (Deployments > Redeploy / new deployment). Settings apply to the next deployment only.
4. If the project was created via bulk import with framework auto-detect (`null`), it stays on the Other preset until you set Vite above (or delete and re-import via the dashboard so Vercel detects Vite).

### Bulk-imported static repos failing with `STATIC_BUILD_NO_OUT_DIR`

If a bulk-imported repo's build writes `dist/` but the project expects `public/` (Other preset), set that project's Output Directory to match its build output (check build logs: `Build complete: dist/` => `dist`; site files updated at repo root => `.`), then redeploy. In this app: Dashboard -> Public domains shows Down domains with Redeploy actions once detected; project Output Directory can be set via the Vercel API (`PATCH /v9/projects/{id}` with `{"outputDirectory":"dist"}` or `"."`).
