import { useAsync } from '../hooks/useAsync';
import { getLastRateLimit } from '../lib/api';
import { listTeamMembers, listTeams } from '../lib/vercel';
import { planLabel, scopeLabel, tierLabel } from '../lib/scope';
import type { AccountProfile } from '../lib/types';

interface AccountViewProps {
  profile: AccountProfile;
  token: string;
}

export function AccountView({ profile, token }: AccountViewProps): JSX.Element {
  const teams = useAsync(() => listTeams(token), [token]);
  const members = useAsync(
    () => (profile.teamId ? listTeamMembers(token, profile.teamId) : Promise.resolve([])),
    [token, profile.teamId]
  );
  const rateLimit = getLastRateLimit();

  return (
    <section aria-labelledby="account-title">
      <h1 id="account-title">Account and team</h1>

      <div className="detail-grid">
        <section className="panel">
          <h2>Account specs</h2>
          <dl className="meta">
            <div><dt>Label</dt><dd>{profile.label}</dd></div>
            <div><dt>User</dt><dd>{profile.userName ?? 'not available for this scope'}</dd></div>
            <div><dt>Email</dt><dd>{profile.userEmail ?? 'Not available for this scope'}</dd></div>
            <div><dt>User id</dt><dd className="mono">{profile.userId ?? 'Not available for this scope'}</dd></div>
            <div><dt>Tier</dt><dd>{tierLabel(profile.tier)}</dd></div>
            <div><dt>Plan</dt><dd>{planLabel(profile.plan)}</dd></div>
            <div><dt>Token scope</dt><dd>{scopeLabel(profile.scope)}</dd></div>
            <div><dt>Verified</dt><dd>{profile.lastVerifiedAt ? new Date(profile.lastVerifiedAt).toLocaleString() : 'Not verified'}</dd></div>
          </dl>
        </section>

        <section className="panel">
          <h2>Team</h2>
          <dl className="meta">
            <div><dt>Name</dt><dd>{profile.teamName ?? 'Personal / none'}</dd></div>
            <div><dt>Slug</dt><dd className="mono">{profile.teamSlug ?? '-'}</dd></div>
            <div><dt>Team id</dt><dd className="mono">{profile.teamId ?? '-'}</dd></div>
          </dl>
          {profile.scope === 'project' ? <p className="muted small">Project-scoped tokens cannot read team-level resources.</p> : null}
        </section>
      </div>

      <section className="panel">
        <h2>Rate limits</h2>
        <p className="muted small">From the most recent Vercel API response headers. Hard limits per plan are in Vercel docs (Limits).</p>
        <dl className="meta inline">
          <div><dt>Limit</dt><dd>{rateLimit.limit ?? '-'}</dd></div>
          <div><dt>Remaining</dt><dd>{rateLimit.remaining ?? '-'}</dd></div>
          <div><dt>Reset</dt><dd>{rateLimit.reset ? new Date(rateLimit.reset * 1000).toLocaleTimeString() : '-'}</dd></div>
        </dl>
      </section>

      <section className="panel">
        <h2>Teams you can access</h2>
        {teams.loading ? <p className="muted">Loading teams...</p> : null}
        {teams.error ? <p className="form-error" role="alert">{teams.error}</p> : null}
        {!teams.loading && !teams.error && (teams.data?.length ?? 0) === 0 ? <p className="muted">No teams available for this token scope. (Free tier has one seat; teams need a paid plan.)</p> : null}
        <ul className="deploy-list">
          {(teams.data ?? []).map((team) => (
            <li key={team.id}>
              <span className="mono">{team.name}</span>
              <span className="muted">{team.slug ?? ''}</span>
              <span className="badge badge-scope">{planLabel(team.billing?.plan ? (team.billing.plan === 'hobby' ? 'hobby' : team.billing.plan === 'enterprise' ? 'enterprise' : 'pro') : 'unknown')}</span>
            </li>
          ))}
        </ul>
      </section>

      {profile.capabilities.canManageTeam && profile.teamId ? (
        <section className="panel">
          <h2>Team members</h2>
          {members.loading ? <p className="muted">Loading members...</p> : null}
          {members.error ? <p className="form-error" role="alert">{members.error}</p> : null}
          <ul className="deploy-list">
            {(members.data ?? []).map((m, index) => <li key={index} className="mono">{memberLabel(m)}</li>)}
          </ul>
          {(members.data?.length ?? 0) === 0 && !members.loading ? <p className="muted">No members listed for this scope.</p> : null}
        </section>
      ) : null}
    </section>
  );
}

function memberLabel(member: unknown): string {
  if (member && typeof member === 'object') {
    const record = member as Record<string, unknown>;
    const name = record['username'] ?? record['name'] ?? record['email'] ?? record['uid'];
    const role = record['role'];
    const base = typeof name === 'string' ? name : 'member';
    return typeof role === 'string' ? `${base} (${role})` : base;
  }
  return 'member';
}
