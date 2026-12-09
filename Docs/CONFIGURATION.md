# Configuration

**App credentials are stored only in `.env`.** `.env` is gitignored; use `.env.example`. No hardcoded secrets; no UI/DB/other source; `.env` never committed; never sent to client; never logged. A zero-dependency `server/env.mjs` loads `.env` (does not override already-set env; does not log). On Vercel (free tier) or any host, `.env` values map to platform environment variables; nothing else is required. **`.env` is gitignored + not committed; Vercel production does not read a committed `.env`; set keys in Vercel Environment Variables.** **No Vercel token is configured here.**

## Server

| Variable | Purpose | Default | Required |
|----------|---------|---------|----------|
| `APP_USERNAME` | App login username. `.env` only. | (unset; required) | **yes** |
| `APP_PASSWORD` | App login password. **No default; login fails closed (503). `.env` only.** | (unset; required) | **yes** |
| `APP_ROLE` | App RBAC role for single user: `admin`, `operator`, `viewer` | `admin` | no |
| `APP_USERS` | Optional JSON `[{username,password,role}]`; `.env` only; overrides single user | (unset) | no |
| `SESSION_SECRET` | HMAC session secret, >=16 chars | ephemeral per process | recommended (required for stable sessions across restarts / serverless) |
| `PORT` | Standalone port | `8787` | no |
| `HOST` | Standalone bind host | `0.0.0.0` | no |
| `NODE_ENV` | Standard Node mode | (unset) | no |

`.env.example` contains placeholders only. Load `.env` with your runner or `node --env-file=.env server.mjs` on Node 20+.

## Not configured

- **No `VERCEL_TOKEN` / `VERCEL_ACCESS_TOKEN`.** Vercel API keys are entered per account in the UI, encrypted client-side, forwarded per request. Never put a Vercel token in env or in this repo.
- **No database.** Nothing else to configure.
- **Vercel deployment**: `APP_USERNAME`, `APP_PASSWORD`, `SESSION_SECRET`. Build `npm run build`, output `dist`, `npm ci`. `vercel.json` preset.

## Browser-local data (not env)

- `vma.vault.v1` encrypted vault; `vma.vaultSalt.v1`; `vma.theme.v1`. Not server config. Wipe in Settings.

## Safe example

```bash
APP_USERNAME=admin
APP_PASSWORD=use-a-long-random-password-store-in-secret-manager
SESSION_SECRET=32-byte-random-hex-or-base64
PORT=8787
```

### `GET /api/auth/configured`
`200 { configured }` boolean only (no secrets). Login page hides the `APP_USERNAME`/`APP_PASSWORD` setup hint **unless `configured:false`.**

## v1.8.0 update

- No new environment variables. App credentials remain `.env`-only (`APP_USERNAME`, `APP_PASSWORD`, optional `APP_ROLE`/`APP_USERS`, `SESSION_SECRET`); on Vercel set the same keys as Environment Variables (`.env` is not read in production and is never committed).
- `GET /api/auth/configured` returns only `{configured}` so the login page shows the setup hint only when unset.
- Domain/GitHub proxies need no keys: GitHub public repos are unauthenticated (rate-limited per IP); domain probes are server-side HEAD checks.
