# RBAC

Two independent layers. **Effective permission = app role AND Vercel token scope AND Vercel role.** Nothing here can exceed Vercel; Vercel always enforces server-side. UI hiding is not a security boundary.

## 1. App-level RBAC

Stored in `.env` only.

Roles:

| Role | View | Create/update/pause/deploy projects | Domains + env | Remove deployment | **Delete project** | **Team members / invites** | **Mint tokens** | **Billing** | **Team-level mutations** |
|------|------|-------------------------------------|---------------|-------------------|--------------------|----------------------------|-----------------|-------------|--------------------------|
| `viewer` | yes | no | no | no | no | no | no | read-only | no |
| `operator` | yes | **yes** | **yes** | **yes** | no | no | no | read-only | no |
| `admin` | yes | yes | yes | yes | **yes** | **yes** | **yes** | **yes** | **yes** |

- Single user: `APP_USERNAME`, `APP_PASSWORD`, `APP_ROLE` (default `admin`).
- Multi-user: `APP_USERS` JSON `[{ "username": "...", "password": "...", "role": "admin|operator|viewer" }]` (overrides single user). 
- **Server-enforced** in `handleVercelProxy`, not just hiding buttons. `GET /api/auth/me` returns `role`. Mutating requests require app role + CSRF + Origin.
  - `viewer` -> all mutations `403`.
  - `operator` -> `DELETE /v9/projects/*` `403`; `/v1/teams`,`/v2/teams`,`/members`,`/invites`,`/v1/auth`,`/v1/billing`,`DELETE /v1/user` `403`.
  - `admin` -> no app-level block. **Still bounded by Vercel.**
- App role never grants Vercel permissions; Vercel token scope + Vercel role still apply. Removing a local saved account does not revoke a Vercel token. **Least privilege recommended.**

## 2. Vercel RBAC

- **Token scope**: Full Account / Team / Project (see `VERCEL-SCOPES.md`).
- **Team roles** (Pro team-level; Enterprise team+project): Owner / Admin / Member / Developer / Viewer (+ extended permissions; e.g. "Create Project"; Viewer read-only). 
- **Project-level roles** (Enterprise). **Access groups** (Enterprise). **SAML/SCIM** (Enterprise).
- **Hobby (free)**: no RBAC, 1 seat.
- A Vercel token cannot exceed its creator's Vercel role. Project-scoped cannot read user/team or other projects. Effective capabilities shown in app are **hints**; Vercel returns `403`.

## 3. Combined checklist

1. `.env` app credentials (no leaks); pick app role. 
2. Pick **narrowest Vercel token scope** + short expiry + revocable `vcp_`. 
3. Ensure Vercel role permits the action. 
4. App-level viewer/operator reduce blast radius; admin reserved. 
5. Destructive actions confirm + admin. 
6. **Revoke app access** (remove `.env`, wipe, revoke Vercel token). 

## Sources

Vercel Access tokens; RBAC / Access roles; Extended permissions; Project-level roles; Team-level roles; Access groups; Pricing; Limits. See `SECURITY.md`, `VERCEL-SCOPES.md`, `API.md`.

## v1.8.0 update

- Bulk operations run sequentially through the same proxy RBAC checks as single actions (viewer read-only; operator cannot delete projects/team-level; admin only for deletions/team mutations). Bulk delete additionally requires typed confirmation.
- Public-domains eye hide/unhide is local UI state only (not a permission); domain probes are GET-only and allowed for viewer.
