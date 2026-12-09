# API

Two layers: **our app API** (`/api/*`, same origin) and the **Vercel REST API** reached through our proxy.

## App API (`/api/*`)

Content-Type `application/json`. No CORS (same-origin). Security headers on all. No-store on API.

### `POST /api/auth/login`
Body `{ "username": string, "password": string }`. Requires header `X-VMA-Request: 1`, same Origin.
- `200 { "ok": true }` + `Set-Cookie: vma_session=...; HttpOnly; SameSite=Strict; Secure?; Max-Age=28800`.
- `400` invalid body; `401` invalid credentials; `403` missing CSRF/origin; `429` rate limited; `503` `APP_PASSWORD` not configured.

### `POST /api/auth/logout`
Requires `X-VMA-Request: 1`. `200`, clears cookie.

### `GET /api/auth/configured`
`200 { configured }` boolean; no secrets; login page shows setup hint only when `false`.

### `GET /api/auth/me`
`200 { ok: true, role, username }` if session valid; `401` otherwise. `role` = app RBAC `admin|operator|viewer`. App credentials `.env`-only.

### `GET /api/health`
`200 { ok: true, time }`. No auth.

### `ANY /api/vercel/<path...>`
Vercel proxy. Requires valid session cookie + `X-Vercel-Token: <Vercel access token>`.
- Methods `GET/POST/PATCH/PUT/DELETE`. Body JSON passthrough. Query passthrough. `teamId`/`slug` supported.
- Mutating methods require `X-VMA-Request: 1` + same-origin.
- Target pinned `https://api.vercel.com`; `<path>` sanitized; only API paths.
- Forwards Vercel status; response header allowlist (`Content-Type`, `X-RateLimit-*`, `Retry-After`); `Cache-Control: no-store`. Token not reflected.
- `400` invalid token/path; `401` no session; `403` CSRF/origin; `405` method; `413` too large; `502` upstream unreachable.
- **Vercel token used is whichever account is selected in the UI; not read from server env.** Must be a **Vercel access token** (`vcp_...`, Account > Settings > Tokens). **A Vercel AI Gateway key (`vck_...`) is NOT a management token**; it authenticates `ai-gateway.vercel.sh`, returns `limited` user + no teams + no projects on api.vercel.com, scope `unknown`, empty dashboard.
- **App RBAC enforced on mutations** in addition to Vercel RBAC; `viewer` GET-only; `operator` cannot delete projects / manage team / mint tokens / billing; `admin` all; cannot exceed Vercel permissions.

## Vercel REST API (through proxy)

Base `https://api.vercel.com`, Bearer (added by proxy), JSON, `?teamId=`/`?slug=`. Standard Vercel errors `{error:{code,message}}`; `401/403/404/409/410/429`; `X-RateLimit-*`; `Retry-After`. Full list: Vercel REST API reference + machine-readable OpenAPI. Versioned paths can change; verify.

### Scope / tier endpoints used

| Purpose | Method + path |
|---------|---------------|
| User | `GET /v2/user`; `PATCH /v2/user`; `DELETE /v1/user` |
| Teams | `GET /v2/teams`; `GET /v2/teams/{teamId}`; `PATCH /v2/teams/{teamId}`; `DELETE /v1/teams/{teamId}`; `POST /v1/teams` |
| Members | `GET /v3/teams/{teamId}/members`; `POST /v2/teams/{teamId}/members`; `PATCH/DELETE /v1/teams/{teamId}/members/{uid}` |
| Tier | `billing.plan` on team/user (`hobby|pro|enterprise`); `GET /v1/billing/charges`; plan retrieval; **unknown** if not exposed for scope |
| Events | `GET /v3/events`; `GET /v1/events/types` |

### Projects

| Purpose | Method + path |
|---------|---------------|
| List | `GET /v10/projects` (paginated; `limit`, `search`, `until`, `teamId`) |
| Get | `GET /v9/projects/{idOrName}` |
| Create | `POST /v11/projects` (`name` required; `framework`, `rootDirectory`, `installCommand`, `buildCommand`, `outputDirectory`, `environmentVariables`, `gitRepository{type,repo}`, `gitBranch`, `ssoProtection`, regions...) |
| Update | `PATCH /v9/projects/{idOrName}` |
| Delete | `DELETE /v9/projects/{idOrName}` -> 204 (destructive; cannot undo; removes deployments/domains/env/settings) |
| Pause / resume | `POST /v1/projects/{projectId}/pause`, `POST /v1/projects/{projectId}/unpause` |
| Domains | `GET /v9/projects/{idOrName}/domains`, `POST /v10/projects/{idOrName}/domains`, `GET/PATCH/DELETE /v9/projects/{idOrName}/domains/{domain}`, `POST /v9/projects/{idOrName}/domains/{domain}/verify`, `POST /v1/projects/{idOrName}/domains/{domain}/move` |
| Env names | `GET /v10/projects/{idOrName}/env` (names; values not displayed by app); manage `POST/PATCH/DELETE` env endpoints |
| Members | `/v1/projects/{idOrName}/members...` |
| Promote / rollback | `POST /v10/projects/{id}/promote/{deploymentId}`, `POST /v1/projects/{id}/rollback/{deploymentId}` |
| Protection bypass | `PATCH /v1/projects/{id}/protection-bypass` |

### Deployments

| Purpose | Method + path |
|---------|---------------|
| Create | `POST /v13/deployments` (`name` required; `project`; `target` `production|preview|staging`; `gitSource` `{type:github,repoId,ref,sha?}` or `{type:github,org,repo,ref}`; `files`; `deploymentId` redeploy; `projectSettings`; `forceNew=1`; `skipAutoDetectionConfirmation=1`) |
| Get | `GET /v13/deployments/{idOrUrl}` |
| List | `GET /v7/deployments` (`projectId`, `state`, `target`, `limit`, `since`, `until`, `teamId`) |
| Remove | `DELETE /v13/deployments/{id}` (deployment undelete exists server-side) |
| Status | `readyState` `QUEUED -> INITIALIZING -> BUILDING -> READY | ERROR | CANCELED`; `aliasAssigned`; `url`; `alias[]`; `target`; `errorMessage`; `meta`; `inspectorUrl` |
| URLs | `url`, `alias[]`, project `targets`/`latestDeployments`, domains, `https://<project>.vercel.app`, `<project>-<team>.vercel.app` staging |

### Git / connected repositories

| Purpose | Method + path |
|---------|---------------|
| Namespaces | `GET /v1/integrations/git-namespaces?provider=github` |
| Search repos | `GET /v1/integrations/search-repo?provider=github&namespaceId=...&query=...&installationId=...` |
| Connect on create | `gitRepository { type: github|github-limited|gitlab|bitbucket|vercel, repo: "owner/name" }` |
| Deploy from git | `gitSource` on `POST /v13/deployments` |
| Deploy hook | trigger URL, 60/hour/project |

Requires Vercel GitHub App installed + repo access. **Free Hobby cannot connect organization-owned repos.** Only already-connected repos are listed by Vercel. 

### Tokens (Vercel)

Create in dashboard; token value once. `POST` create-auth-token (`projectId` optional); `vercel tokens` CLI. Full-account token required to mint full/team tokens; team token can mint project tokens in team; project token cannot mint. `X-Vercel-Token` here is supplied by user; this app does not manage revocation. See `VERCEL-SCOPES.md`.

## Our client wrappers (`src/lib/vercel.ts`)

`getUser, listTeams, getTeam, listTeamMembers, listProjects, getProject, createProject, updateProject, deleteProject, pauseProject, unpauseProject, listDeployments, getDeployment, createDeployment, removeDeployment, listProjectDomains, listGitNamespaces, searchRepos, listProjectEnv`, `vercelFetch`, `probeAccount`.


## Domain status probe (v1.6.0)

- `GET /api/domain-status?domain=example.com` (session required). Validates a public hostname (rejects IPs, localhost/.local/.internal, credentials, paths), then `HEAD https://{domain}/` server-side (6s timeout, redirects not followed). Any HTTP response = `reachable:true` (HTTP code returned); DNS/network/timeout = `reachable:false`. Client probes with concurrency 5; paused-project and unverified domains are classified without probing.

## GitHub public repos proxy (v1.5.0)

- `GET /api/github/users/{username}/repos?page=N` (session required, GET only). Pinned server-side to `https://api.github.com/users/{username}/repos?per_page=100&page=N&sort=updated&direction=desc&type=owner`. No GitHub token is sent or stored. Username validated (`^[A-Za-z0-9-]{1,39}$`, no leading/trailing hyphen); page clamped 1-20. Response headers allowlisted (`content-type`, `link`, `x-ratelimit-*`, `retry-after`).
- Vercel connected list (`GET /v1/integrations/search-repo`) returns first results only (8 observed with no query); use `query=` to narrow or the public source for the full list.

## Logs (v1.4.0)

- Build logs: `GET /v3/deployments/{idOrUrl}/events?limit=500&direction=forward` (JSON; `follow` streaming not used by the app to avoid hanging serverless requests).
- Runtime logs: `GET /v1/projects/{projectId}/deployments/{deploymentId}/runtime-logs?limit=200` (best-effort; empty on plans/scopes without access).
- Bulk operations are sequential client-side calls to the existing single-item endpoints (create/list/pause/unpause/delete project; create/remove deployment), so proxy rate limits and app RBAC apply unchanged. Restart = unpause + create deployment with `deploymentId` + `withLatestCommit: true`.
