# Development

## Requirements

Node 20.19.0+, npm. No database.

## Install

```bash
npm ci
cp .env.example .env   # set APP_PASSWORD, SESSION_SECRET
```

`.npmrc` sets `legacy-peer-deps=true` (for Vite 8 + plugin-react peer ranges); it does **not** skip audit.

## Run

```bash
# dev: Vite :5173 proxies /api -> :8787; also run server:
node server.mjs
npm run dev
```

## Build / check

```bash
npm run build        # tsc strict + vite build -> dist
npm run typecheck    # tsc --noEmit
npm audit            # 0 vulnerabilities required
npm run audit        # npm audit --audit-level=high
npm run clean        # rm dist
```

## Scripts

- `dev`, `build`, `typecheck`, `preview`, `start`, `serve`, `audit`, `clean`, `screenshot`, `set-credentials`.

## Layout

```
src/main.tsx src/App.tsx src/styles.css
src/lib/      api, vercel, scope, deployment, crypto, storage, session, validation, types
src/components/ Login AccountPicker Dashboard Sidebar Overview Projects AddProject ProjectDetail Deployments AccountView SettingsView ConfirmDialog Toast ScopeBadge
src/hooks/    useAsync
server/handler.mjs server/security.mjs
server.mjs    standalone adapter
api/index.mjs Vercel serverless adapter
vercel.json .env.example .npmrc .gitignore
README.md PLAN.md LICENSE Docs/
```

## Conventions

- TypeScript `strict`, no `any`, `noUncheckedIndexedAccess`, `noUnusedLocals/Parameters`. 
- No emoji, no em dash. No `dangerouslySetInnerHTML`. Validate inputs. 
- **RULES.md** applies. No unsolicited scope. No secrets. No comments unless valuable. 
- Server is zero-dependency ESM. SPA no UI framework. 

## Security audit

`SECURITY.md` checklist. `npm audit`. Review `server/handler.mjs`, `src/lib/crypto.ts`, `src/lib/storage.ts`. 

## Local smoke

```bash
npm run build
APP_USERNAME=admin APP_PASSWORD=secret123 SESSION_SECRET=0123456789abcdef0123 PORT=8787 node server.mjs
# open http://localhost:8787
```

Login CSRF/Origin, session, proxy guards can be checked with curl (see SECURITY.md / ARCHITECTURE.md). No real Vercel token needed to verify app auth; use a revocable Vercel token to test proxy end-to-end.

## v1.8.0 update

- New modules: `src/lib/naming.ts`, `src/lib/bulk.ts`, `src/lib/github.ts`, `src/lib/domainStatus.ts`, `src/lib/clipboard.ts`, `src/hooks/useCountUp.ts`; components `LogsPanel`, `PublicDomains`, `RateLimitCard`.
- Scripts: `screenshot` (all views incl. domains), `ui-audit` (all sidebar pages, hide/unhide + select exercises). Run `npm ci`, `npm run typecheck`, `npm run build`, `npm audit` before deploying.
