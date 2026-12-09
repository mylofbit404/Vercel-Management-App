# Vercel scopes and tiers

How this app reads token scope + plan tier, and what changes in the UI. (Verified against Vercel docs; some fields are not guaranteed for every scope, and "unknown" is shown honestly, never guessed.)

## Token type

Use a **Vercel access token** (`vcp_...`; Account > Settings > Tokens; personal access tokens). **Not** a Vercel **AI Gateway** key (`vck_...`; for `https://ai-gateway.vercel.sh/v1`, model calls; returns `limited` user + no teams + no projects on `api.vercel.com`). Not Sign in with Vercel OAuth (`vca_`/`vcr_`, separate, private-beta granular permissions) and not OIDC.

## Token scopes (not per-endpoint scopes)

Personal Vercel access tokens have **three scope levels**, not GitHub-style per-permission checkboxes:

| Scope | Can read/write | `teamId`/`slug` |
|-------|----------------|-----------------|
| **Full Account** | Personal account + every team you belong to | optional; `teamId`/`slug` target a team |
| **Team** | One team's resources across all its projects | inferred; membership required; 2FA/SAML may be required |
| **Project** | One project in a team only; **denies** other projects, **user-level**, and **team-level** resources | inferred |

- **Effective permission = app role ∩ token scope ∩ your Vercel role** (RBAC). Cannot exceed your account/team/project role or app role.
- **App-level RBAC** (`admin/operator/viewer`, `.env`) is **server-enforced** and **never exceeds Vercel RBAC**. Vercel RBAC (Pro team-level; Enterprise team+project+access groups; roles Owner/Admin/Member/Developer/Viewer + extended permissions; Hobby no RBAC/1 seat) applies regardless. Disabling UI is not a security boundary. See `SECURITY.md`.
- **Project-scoped token cannot**: list all projects, read `/v2/user`, read team-level data, manage team, mint tokens. It **can** read/write its own project. 
- **Token minting**: full-account token required for full-account/team tokens; team token can mint project tokens in team; project token cannot mint. Project token creation can be requested with `projectId`.
- **Granular per-permission tokens** are **not** a stable personal-token feature. Vercel's separate **Sign in with Vercel** OAuth exposes fine-grained permissions (`Read Only/Read and Write/Manage/Use`, team vs project) but **permissions are private beta**; OIDC is separate. See Vercel docs.

## How this app detects scope (non-destructive probing)

`probeAccount(token, ...)`:

1. `GET /v2/user` -> `canReadUser`. (200 full, 403 restricted.)
2. `GET /v2/teams` -> `canListTeams` + `teams`.
3. pick `teamId` (`user.defaultTeamId` or first team); `GET /v2/teams/{teamId}` -> `canReadTeam`, `teamName`, `teamSlug`, `billing.plan`.
4. `GET /v10/projects` -> `canListProjects`, `projects`.
5. Classify:
   - `canReadUser && canListTeams` -> **full-account**
   - `!canListTeams && canReadTeam` -> **team**
   - `!canListTeams && !canReadUser && canListProjects && exactly 1 project` -> **project** (+`projectId`/`projectName`); or single team inference
   - else **unknown**
6. Capabilities (hints, **not** a security boundary; Vercel enforces server-side):

| Capability | Condition |
|-----------|-----------|
| canReadUser | `GET /v2/user` ok |
| canListTeams | `GET /v2/teams` ok |
| canReadTeam | `GET /v2/teams/{id}` ok |
| canCreateProjects | scope != project + can list projects (+role on Vercel) |
| canUpdateProjects | can list projects |
| canDeleteProjects | project scope can delete own; otherwise can list (+role) |
| canDeploy | can list projects |
| canManageDomains / canManageEnv | can list projects |
| canManageTeam | full-account or team scope (+role) |
| canReadBilling | can read team/user (+plan exposure) |
| canMintTokens | full-account or team scope |

## Tier: free vs paid

`resolvePlan(raw)` -> `hobby|pro|enterprise|unknown`; `planToTier`: `hobby`->**free**, `pro`/`enterprise`->**paid**, else **unknown**. Source order: `GET /v2/teams/{id}.billing.plan`, `GET /v2/teams[].billing.plan`, `GET /v2/user.billing`, else unknown. Display **Free tier (Hobby)** / **Paid tier (Pro/Enterprise)** + plan + **team name** (`name`,`slug`) or Personal.

`billing.plan` enum on teams is documented `enterprise|hobby|pro`. Exact user `billing` shape varies; **plan is read if present, not invented**. Hard limits are in Vercel docs (Limits); not a complete API.

## Saved account display

Each saved account shows **scope**, **tier**, **plan**, **team name/slug**, **project** (if project-scoped), **last verified**. Re-check re-probes. Unknown is unknown. 

## What differs by tier + scope in the UI

| Feature | Free Hobby | Paid Pro/Enterprise | Project-scoped token | Team-scoped | Full-account |
|---------|-----------|---------------------|----------------------|-------------|--------------|
| Create project | yes (1 seat; **no org-owned Git repos**; caps) | yes | **no** | yes (role) | yes |
| Delete project | yes (owner) | yes | own project | yes (role) | yes |
| Connected GitHub | personal repos only; GitHub App required | + org repos; GHE (Enterprise); `github-limited` | per project | yes | yes |
| Team switching | n/a (1 seat; Hobby team) | yes | **no** | inferred | **yes** |
| Team view / members | limited | yes | **no** | yes | yes |
| RBAC | no | Pro team-level; Enterprise team+project+access groups | follows role | follows role | follows role |
| Deploy limits | 100/day +100/hour +flood; 1 concurrent | 6000/day +450/hour; up to 500* | per project | per team | per team |
| Projects cap | 200 | unlimited | n/a | per plan | per plan |
| Domains/project | 50 | unlimited (soft cap) | per project | per plan | per plan |
| API rate limits | lower; 429 sooner | higher | per scope | per scope | per scope |
| Billing view | basic; **no extra purchase**; caps | full; credit; `GET /v1/billing/charges`; spend mgmt | **denied** (project scope) | team-level | full |
| Audit logs | no | (Pro base: no in current table) | no | per plan | Enterprise |
| Commercial use | **no (fair use personal)** | **yes** | n/a | per plan | per plan |

\* see Vercel Limits. 

## Sources

Vercel REST API reference; Access tokens; Limits; Hobby plan; Pricing; RBAC/Access roles; Sign in with Vercel Scopes & Permissions; Managing projects; create/delete project; create deployment; integrations. See `Docs/API.md`.

## v1.8.0 update

- Bulk import creates projects via `POST /v11/projects` with sanitized unique names (`framework: null` = auto-detect, `gitRepository {type, repo}`; **no top-level `gitBranch`** : branch travels on deployment `gitSource.ref`), then optionally `POST /v13/deployments`.
- All-public-repos mode uses the GitHub REST API (`/users/{username}/repos`, paginated), because Vercel connected search returns first results only (8 observed vs 37 public). Connected mode remains for private/org repos the GitHub App can access.
- Logs: build `GET /v3/deployments/{id}/events`, runtime `GET /v1/projects/{id}/deployments/{id}/runtime-logs` (best-effort).
