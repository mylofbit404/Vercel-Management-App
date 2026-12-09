import { useAsync } from '../hooks/useAsync';
import { listDeployments, listProjects } from '../lib/vercel';
import { apiErrorInfo } from '../lib/api';
import { planLabel, scopeLabel, tierLabel } from '../lib/scope';
import type { AccountProfile } from '../lib/types';
import { RateLimitCard } from './RateLimitCard';

interface OverviewProps {
  profile: AccountProfile;
  token: string;
  teamId?: string;
}

export function Overview({ profile, token, teamId }: OverviewProps): JSX.Element {
  const projects = useAsync(() => listProjects(token, teamId, { limit: 100 }), [token, teamId]);
  const deployments = useAsync(() => listDeployments(token, { teamId, limit: 20 }), [token, teamId]);


  return (
    <section aria-labelledby="overview-title">
      <h1 id="overview-title">Overview</h1>
      <p className="muted">Live view of your Vercel account, scope, tier, and team. All numbers below come from the Vercel API.</p>

      <div className="scope-banner" role="note">
        <strong>Scope:</strong> {scopeLabel(profile.scope)}
        {' · '}<strong>Tier:</strong> {tierLabel(profile.tier)} ({planLabel(profile.plan)})
        {' · '}<strong>Team:</strong> {profile.teamName ?? profile.teamSlug ?? 'Personal'}
        {profile.projectName ? <> {' · '}<strong>Project:</strong> {profile.projectName}</> : null}
      </div>

      <div className="stat-grid">
        <StatCard label="Projects" state={projects.loading ? 'loading' : projects.error ? 'error' : 'ok'} value={projects.data?.projects.length ?? null} error={projects.error} />
        <StatCard label="Recent deployments" state={deployments.loading ? 'loading' : deployments.error ? 'error' : 'ok'} value={deployments.data?.deployments.length ?? null} error={deployments.error} />
        <RateLimitCard />
      </div>

      <h2>Effective capabilities for this token</h2>
      <CapabilityList profile={profile} />

      {profile.capabilities.notes.length > 0 ? (
        <section className="notes">
          <h2>Scope notes</h2>
          <ul>
            {profile.capabilities.notes.map((note, index) => <li key={index}>{note}</li>)}
          </ul>
        </section>
      ) : null}

      <section>
        <h2>Recent deployments</h2>
        {deployments.loading ? <p className="muted">Loading deployments...</p> : null}
        {deployments.error ? <p className="form-error" role="alert">{deployments.error}</p> : null}
        {!deployments.loading && !deployments.error && (deployments.data?.deployments.length ?? 0) === 0 ? (
          <p className="muted">No deployments yet.</p>
        ) : null}
        {deployments.data && deployments.data.deployments.length > 0 ? (
          <ul className="deploy-list">
            {deployments.data.deployments.slice(0, 8).map((d) => (
              <li key={d.id}>
                <span className="mono">{d.name ?? d.id}</span>
                <span className="muted">{(d.readyState ?? d.state ?? 'UNKNOWN')}</span>
                {d.url ? <a href={`https://${d.url}`} target="_blank" rel="noreferrer noopener">https://{d.url}</a> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </section>
  );
}

function StatCard({ label, value, state, error }: { label: string; value: number | null; state: 'loading' | 'error' | 'ok'; error: string | null }): JSX.Element {
  return (
    <div className="stat-card">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{state === 'loading' ? '...' : state === 'error' ? 'n/a' : (value ?? 0)}</span>
      {error ? <span className="muted small">{apiErrorInfo(error).message}</span> : null}
    </div>
  );
}

function CapabilityList({ profile }: { profile: AccountProfile }): JSX.Element {
  const c = profile.capabilities;
  const items: { label: string; on: boolean }[] = [
    { label: 'Read account', on: c.canReadUser },
    { label: 'List teams', on: c.canListTeams },
    { label: 'Read team', on: c.canReadTeam },
    { label: 'Create projects', on: c.canCreateProjects },
    { label: 'Update projects', on: c.canUpdateProjects },
    { label: 'Delete projects', on: c.canDeleteProjects },
    { label: 'Deploy', on: c.canDeploy },
    { label: 'Manage domains', on: c.canManageDomains },
    { label: 'Manage env vars', on: c.canManageEnv },
    { label: 'Manage team', on: c.canManageTeam },
    { label: 'Read billing', on: c.canReadBilling },
    { label: 'Mint tokens', on: c.canMintTokens }
  ];
  return (
    <ul className="capability-grid">
      {items.map((item) => (
        <li key={item.label} className={item.on ? 'cap cap-on' : 'cap cap-off'}>
          <span aria-hidden="true">{item.on ? '[on]' : '[off]'}</span> {item.label}
        </li>
      ))}
    </ul>
  );
}
