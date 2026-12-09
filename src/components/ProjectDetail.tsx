import { useState } from 'react';
import { useAsync } from '../hooks/useAsync';
import { createDeployment, deploymentGitSource, getProject, listDeployments, listProjectDomains, listProjectEnv, pauseProject, unpauseProject, deleteProject, removeDeployment } from '../lib/vercel';
import { LogsPanel } from './LogsPanel';
import { deploymentState, deploymentUrls, stateClass } from '../lib/deployment';
import { useToast } from './Toast';
import { ConfirmDialog } from './ConfirmDialog';
import type { AccountProfile, VercelProject } from '../lib/types';
import { safeHttpsUrl } from '../lib/validation';
import { updateProject } from '../lib/vercel';
import { sanitizeProjectName } from '../lib/naming';

interface ProjectDetailProps {
  profile: AccountProfile;
  token: string;
  teamId?: string;
  projectId: string;
  onBack: () => void;
  onDeleted: () => void;
}

export function ProjectDetail({ profile, token, teamId, projectId, onBack, onDeleted }: ProjectDetailProps): JSX.Element {
  const toast = useToast();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rename, setRename] = useState('');
  const [logsForId, setLogsForId] = useState<string | null>(null);
  const [removeDep, setRemoveDep] = useState<{ id: string; name: string } | null>(null);

  const project = useAsync(() => getProject(token, projectId, teamId), [token, teamId, projectId]);
  const deployments = useAsync(() => listDeployments(token, { projectId, teamId, limit: 10 }), [token, teamId, projectId]);
  const domains = useAsync(() => listProjectDomains(token, projectId, teamId), [token, teamId, projectId]);
  const env = useAsync(() => listProjectEnv(token, projectId, teamId), [token, teamId, projectId]);

  const name = project.data?.name ?? projectId;
  const urls = collectUrls(project.data);

  async function handleDeploy(target: 'production' | 'preview'): Promise<void> {
    setBusy(true);
    try {
      await createDeployment(token, deploymentBody(project.data, name, target), teamId);
      toast.push('success', `Deploy started (${target})`);
      deployments.reload();
    } catch (error) {
      toast.push('error', error instanceof Error ? error.message : 'Deploy failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleRename(): Promise<void> {
    const next = rename.trim();
    if (!next || next === name) return;
    setBusy(true);
    try {
      await updateProject(token, projectId, { name: sanitizeProjectName(next) }, teamId);
      toast.push('success', `Renamed to ${next}`);
      setRename('');
      project.reload();
    } catch (error) {
      toast.push('error', error instanceof Error ? error.message : 'Rename failed');
    } finally {
      setBusy(false);
    }
  }

  async function handlePause(paused: boolean): Promise<void> {
    setBusy(true);
    try {
      if (paused) await pauseProject(token, projectId, teamId);
      else await unpauseProject(token, projectId, teamId);
      project.reload();
      toast.push('success', paused ? 'Paused' : 'Resumed');
    } catch (error) {
      toast.push('error', error instanceof Error ? error.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleRedeployDeployment(deploymentId: string, depName?: string | null): Promise<void> {
    setBusy(true);
    try {
      await createDeployment(token, { name: depName ?? name, project: projectId, target: 'production', deploymentId, withLatestCommit: true }, teamId);
      toast.push('success', 'Redeploy started');
      deployments.reload();
    } catch (error) {
      toast.push('error', error instanceof Error ? error.message : 'Redeploy failed');
    } finally { setBusy(false); }
  }

  async function handleRestart(): Promise<void> {
    setBusy(true);
    try {
      if (project.data?.paused) await unpauseProject(token, projectId, teamId);
      await createDeployment(token, deploymentBody(project.data, name, 'production'), teamId);
      toast.push('success', 'Deploy restarted');
      project.reload(); deployments.reload();
    } catch (error) {
      toast.push('error', error instanceof Error ? error.message : 'Restart failed');
    } finally { setBusy(false); }
  }

  async function handleRemoveDeployment(): Promise<void> {
    if (!removeDep) return;
    const target = removeDep;
    setRemoveDep(null);
    setBusy(true);
    try {
      await removeDeployment(token, target.id, teamId);
      toast.push('success', 'Deployment removed');
      deployments.reload();
    } catch (error) {
      toast.push('error', error instanceof Error ? error.message : 'Remove failed');
    } finally { setBusy(false); }
  }

  async function handleDelete(): Promise<void> {
    setConfirmDelete(false);
    setBusy(true);
    try {
      await deleteProject(token, projectId, teamId);
      toast.push('success', `Deleted ${name}`);
      onDeleted();
    } catch (error) {
      toast.push('error', error instanceof Error ? error.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="project-title">
      <button type="button" className="btn btn-ghost back" onClick={onBack}>Back to projects</button>
      <div className="section-head">
        <h1 id="project-title" className="mono">{name}</h1>
        <div className="row-actions wrap">
          {profile.capabilities.canDeploy ? (
            <>
              <button type="button" className="btn btn-primary" disabled={busy || project.data?.paused} onClick={() => handleDeploy('production')}>Deploy production</button>
              <button type="button" className="btn btn-secondary" disabled={busy || project.data?.paused} onClick={() => handleDeploy('preview')}>Deploy preview</button>
            </>
          ) : null}
          {profile.capabilities.canUpdateProjects ? (
            <>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => handlePause(!project.data?.paused)}>{project.data?.paused ? 'Resume' : 'Pause'}</button>
              {profile.capabilities.canDeploy ? <button type="button" className="btn btn-secondary" disabled={busy} onClick={handleRestart}>Restart</button> : null}
            </>
          ) : null}
        </div>
      </div>

      {project.loading ? <p className="muted">Loading project...</p> : null}
      {project.error ? <p className="form-error" role="alert">{project.error}</p> : null}

      <div className="detail-grid">
        <section className="panel">
          <h2>Overview</h2>
          <dl className="meta">
            <div><dt>ID</dt><dd className="mono">{project.data?.id ?? '-'}</dd></div>
            <div><dt>Framework</dt><dd>{project.data?.framework ?? 'Other'}</dd></div>
            <div><dt>Root directory</dt><dd>{project.data?.rootDirectory ?? '/'}</dd></div>
            <div><dt>Status</dt><dd>{project.data?.paused ? 'Paused' : 'Active'}</dd></div>
            <div><dt>Git</dt><dd className="mono">{project.data?.link?.repo ? String(project.data.link.repo) : 'Not connected'}</dd></div>
          </dl>
          {profile.capabilities.canUpdateProjects ? (
            <div className="rename-row">
              <label className="field inline grow">
                <span className="field-label">Rename project</span>
                <input className="input" value={rename} onChange={(e) => setRename(e.target.value)} placeholder={name} autoComplete="off" spellCheck={false} />
              </label>
              <button type="button" className="btn btn-secondary" disabled={busy || !rename.trim() || rename.trim() === name} onClick={handleRename}>Save name</button>
            </div>
          ) : null}
        </section>

        <section className="panel">
          <h2>URLs</h2>
          {urls.length === 0 ? <p className="muted">No URLs yet. Deploy to generate a vercel.app URL.</p> : (
            <ul className="url-list">
              {urls.map((url) => <li key={url}><a href={safeHttpsUrl(url) ?? '#'} target="_blank" rel="noreferrer noopener">{url}</a></li>)}
            </ul>
          )}
          <h3>Domains</h3>
          {domains.loading ? <p className="muted">Loading domains...</p> : null}
          {domains.error ? <p className="form-error" role="alert">{domains.error}</p> : null}
          {!domains.loading && !domains.error && (domains.data?.length ?? 0) === 0 ? <p className="muted">No custom domains.</p> : null}
          <ul className="url-list">
            {(domains.data ?? []).map((d) => (
              <li key={d.name}>
                <a href={safeHttpsUrl(`https://${d.name}`) ?? '#'} target="_blank" rel="noreferrer noopener">{d.name}</a>
                <span className={d.verified ? 'badge badge-free' : 'badge badge-unknown'}>{d.verified ? 'Verified' : 'Unverified'}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="panel">
        <h2>Recent deployments</h2>
        {deployments.loading ? <p className="muted">Loading deployments...</p> : null}
        {deployments.error ? <p className="form-error" role="alert">{deployments.error}</p> : null}
        {!deployments.loading && !deployments.error && (deployments.data?.deployments.length ?? 0) === 0 ? <p className="muted">No deployments.</p> : null}
        <ul className="deploy-list">
          {(deployments.data?.deployments ?? []).map((d) => {
            const state = deploymentState(d);
            const urls = deploymentUrls(d);
            const open = logsForId === d.id;
            return (
              <li key={d.id} className="deploy-row anim-card">
                <div className="deploy-main">
                  <span className={stateClass(state)}>{state}</span>
                  <span className="muted">{d.target ?? 'preview'}</span>
                  {urls[0] ? <a href={safeHttpsUrl(urls[0]) ?? '#'} target="_blank" rel="noreferrer noopener">{urls[0]}</a> : <span className="muted">no url</span>}
                </div>
                <div className="row-actions wrap">
                  <button type="button" className="btn btn-secondary" aria-expanded={open} onClick={() => setLogsForId(open ? null : d.id)}>{open ? 'Hide logs' : 'Logs'}</button>
                  {profile.capabilities.canDeploy ? <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => handleRedeployDeployment(d.id, d.name)}>Redeploy</button> : null}
                  <button type="button" className="btn btn-ghost btn-danger-text" disabled={busy} onClick={() => setRemoveDep({ id: d.id, name: d.name ?? d.id })}>Remove</button>
                </div>
                {open ? <LogsPanel token={token} teamId={teamId} deployment={d} /> : null}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="panel">
        <h2>Environment variables</h2>
        <p className="muted small">Names only. Secret values are never shown here; protect any retrieval in your UI.</p>
        {env.loading ? <p className="muted">Loading...</p> : null}
        {env.error ? <p className="form-error" role="alert">{env.error}</p> : null}
        {!env.loading && !env.error && (env.data?.length ?? 0) === 0 ? <p className="muted">No environment variables.</p> : null}
        <ul className="chip-list">
          {(env.data ?? []).map((item, index) => <li key={index} className="chip">{envName(item)}</li>)}
        </ul>
      </section>

      {profile.capabilities.canDeleteProjects ? (
        <section className="panel danger-zone">
          <h2>Danger zone</h2>
          <p className="muted">Deleting removes the project, deployments, domains, environment variables, and settings. Cannot be undone.</p>
          <button type="button" className="btn btn-danger" disabled={busy} onClick={() => setConfirmDelete(true)}>Delete project</button>
        </section>
      ) : null}

      <ConfirmDialog
        open={removeDep !== null}
        title="Remove deployment"
        description={`Remove deployment "${removeDep?.name ?? ''}"? This removes that deployment, not the project.`}
        confirmLabel="Remove"
        danger
        onConfirm={handleRemoveDeployment}
        onCancel={() => setRemoveDep(null)}
      />

      <ConfirmDialog
        open={confirmDelete}
        title="Delete project"
        description={`Permanently delete "${name}". Type the project name to confirm.`}
        confirmLabel="Delete project"
        danger
        requireText={name}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </section>
  );
}

function envName(item: unknown): string {
  if (item && typeof item === 'object' && 'key' in item) {
    const key = (item as { key?: unknown }).key;
    return typeof key === 'string' ? key : 'unnamed';
  }
  return 'unnamed';
}

function collectUrls(project: VercelProject | null): string[] {
  if (!project) return [];
  const urls = new Set<string>();
  for (const alias of project.alias ?? []) urls.add(alias.startsWith('http') ? alias : `https://${alias}`);
  const targets = project.targets ?? {};
  for (const target of Object.values(targets)) {
    if (!target) continue;
    for (const u of deploymentUrls(target)) urls.add(u);
  }
  const latest = project.latestDeployments ?? [];
  for (const d of latest) for (const u of deploymentUrls(d)) urls.add(u);
  return [...urls];
}

function deploymentBody(project: VercelProject | null, name: string, target: 'production' | 'preview'): Record<string, unknown> {
  const body: Record<string, unknown> = { name, project: project?.id ?? name, target };
  const gitSource = deploymentGitSource(project?.link);
  if (gitSource) body['gitSource'] = gitSource;
  return body;
}
