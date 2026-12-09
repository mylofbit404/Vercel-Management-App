import { useMemo, useState } from 'react';
import { useAsync } from '../hooks/useAsync';
import { deleteProject, listProjects, pauseProject, unpauseProject, createDeployment, listDeployments, deploymentGitSource } from '../lib/vercel';
import { runBulk } from '../lib/bulk';
import { useToast } from './Toast';
import { ConfirmDialog } from './ConfirmDialog';
import type { AccountProfile, BulkSummary, VercelProject } from '../lib/types';

interface ProjectsProps {
  profile: AccountProfile;
  token: string;
  teamId?: string;
  onOpen: (project: VercelProject) => void;
  onOpenLogs?: (projectId: string) => void;
}

export function Projects({ profile, token, teamId, onOpen, onOpenLogs }: ProjectsProps): JSX.Element {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [showPaused, setShowPaused] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<VercelProject | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkSummary, setBulkSummary] = useState<BulkSummary | null>(null);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null);

  const query = useAsync(() => listProjects(token, teamId, { limit: 100, search: search || undefined }), [token, teamId, search]);

  const projects = useMemo(() => {
    const list = query.data?.projects ?? [];
    return showPaused ? list : list.filter((p) => !p.paused);
  }, [query.data, showPaused]);

  const selectedProjects = useMemo(() => projects.filter((p) => selected.has(p.id)), [projects, selected]);
  const allVisibleSelected = projects.length > 0 && projects.every((p) => selected.has(p.id));

  function toggle(id: string): void {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleAll(): void {
    setSelected((prev) => {
      if (projects.every((p) => prev.has(p.id))) return new Set();
      return new Set(projects.map((p) => p.id));
    });
  }

  async function handlePause(project: VercelProject, paused: boolean): Promise<void> {
    setBusyId(project.id);
    try {
      if (paused) await pauseProject(token, project.id, teamId);
      else await unpauseProject(token, project.id, teamId);
      toast.push('success', paused ? `Paused ${project.name}` : `Resumed ${project.name}`);
      query.reload();
    } catch (error) {
      toast.push('error', error instanceof Error ? error.message : 'Action failed');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeploy(project: VercelProject): Promise<void> {
    setBusyId(project.id);
    try {
      await createDeployment(token, deploymentBodyFor(project), teamId);
      toast.push('success', `Deploy started for ${project.name}`);
    } catch (error) {
      toast.push('error', error instanceof Error ? error.message : 'Deploy failed');
    } finally {
      setBusyId(null);
    }
  }

  async function handleRedeploy(project: VercelProject): Promise<void> {
    setBusyId(project.id);
    try {
      const deps = await listDeployments(token, { projectId: project.id, teamId, limit: 1 });
      const latest = deps.deployments[0];
      const body: Record<string, unknown> = latest
        ? { name: project.name, project: project.id, target: 'production', deploymentId: latest.id, withLatestCommit: true }
        : deploymentBodyFor(project);
      await createDeployment(token, body, teamId);
      toast.push('success', `Redeploy started for ${project.name}`);
    } catch (error) {
      toast.push('error', error instanceof Error ? error.message : 'Redeploy failed');
    } finally {
      setBusyId(null);
    }
  }

  /** Restart = unpause (if paused) then redeploy latest commit. */
  async function handleRestart(project: VercelProject): Promise<void> {
    setBusyId(project.id);
    try {
      if (project.paused) await unpauseProject(token, project.id, teamId);
      await handleRedeployInner(project);
      toast.push('success', `Restarted ${project.name}`);
      query.reload();
    } catch (error) {
      toast.push('error', error instanceof Error ? error.message : 'Restart failed');
    } finally {
      setBusyId(null);
    }
  }

  async function handleRedeployInner(project: VercelProject): Promise<void> {
    const deps = await listDeployments(token, { projectId: project.id, teamId, limit: 1 });
    const latest = deps.deployments[0];
    const body: Record<string, unknown> = latest
      ? { name: project.name, project: project.id, target: 'production', deploymentId: latest.id, withLatestCommit: true }
      : deploymentBodyFor(project);
    await createDeployment(token, body, teamId);
  }

  async function handleDelete(): Promise<void> {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setBusyId(target.id);
    try {
      await deleteProject(token, target.id, teamId);
      toast.push('success', `Deleted ${target.name}`);
      setSelected((prev) => { const n = new Set(prev); n.delete(target.id); return n; });
      query.reload();
    } catch (error) {
      toast.push('error', error instanceof Error ? error.message : 'Delete failed');
      query.reload();
    } finally {
      setBusyId(null);
    }
  }

  async function runBulkAction(action: string, makeTask: (p: VercelProject) => () => Promise<void>): Promise<void> {
    const targets = selectedProjects;
    if (targets.length === 0) { toast.push('error', 'Select at least one project first.'); return; }
    setBulkBusy(true);
    setBulkSummary(null);
    setBulkProgress({ done: 0, total: targets.length });
    let done = 0;
    const tasks = targets.map((p) => ({
      id: p.id,
      label: p.name,
      run: async () => {
        await makeTask(p)();
        done += 1;
        setBulkProgress({ done, total: targets.length });
      }
    }));
    const summary = await runBulk(targets, tasks);
    setBulkSummary({ ...summary, action });
    setBulkBusy(false);
    setBulkProgress(null);
    if (summary.failed === 0) toast.push('success', `${action}: ${summary.succeeded} project(s) done`);
    else toast.push('error', `${action}: ${summary.succeeded} succeeded, ${summary.failed} failed`);
    query.reload();
  }

  async function handleBulkDelete(): Promise<void> {
    setConfirmBulkDelete(false);
    setBulkBusy(true);
    setBulkSummary(null);
    const targets = selectedProjects;
    let done = 0;
    setBulkProgress({ done: 0, total: targets.length });
    const tasks = targets.map((p) => ({
      id: p.id,
      label: p.name,
      run: async () => {
        await deleteProject(token, p.id, teamId);
        done += 1;
        setBulkProgress({ done, total: targets.length });
      }
    }));
    const summary = await runBulk(targets, tasks);
    setBulkSummary({ ...summary, action: 'Delete' });
    setBulkBusy(false);
    setBulkProgress(null);
    setSelected(new Set());
    if (summary.failed === 0) toast.push('success', `Deleted ${summary.succeeded} project(s)`);
    else toast.push('error', `Delete: ${summary.succeeded} succeeded, ${summary.failed} failed`);
    query.reload();
  }

  const canBulk = profile.capabilities.canDeploy || profile.capabilities.canUpdateProjects || profile.capabilities.canDeleteProjects;

  return (
    <section aria-labelledby="projects-title">
      <div className="section-head">
        <h1 id="projects-title">Projects</h1>
        <div className="row-actions">
          <button type="button" className="btn btn-ghost" onClick={query.reload}>Refresh</button>
        </div>
      </div>

      <div className="toolbar">
        <label className="field grow">
          <span className="field-label">Search projects</span>
          <input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter by name" autoComplete="off" />
        </label>
        <label className="check">
          <input type="checkbox" checked={showPaused} onChange={(e) => setShowPaused(e.target.checked)} />
          Show paused
        </label>
        <label className="check">
          <input type="checkbox" checked={allVisibleSelected} onChange={toggleAll} aria-label="Select all visible projects" />
          Select all
        </label>
      </div>

      {canBulk ? (
        <div className="bulk-bar" role="region" aria-label="Bulk actions">
          <span className="bulk-count" aria-live="polite">{selected.size} selected</span>
          <div className="row-actions wrap">
            {profile.capabilities.canDeploy ? (
              <>
                <button type="button" className="btn btn-primary" disabled={bulkBusy || selected.size === 0} onClick={() => runBulkAction('Deploy', (p) => async () => { if (p.paused) await unpauseProject(token, p.id, teamId); await createDeployment(token, deploymentBodyFor(p), teamId); })}>Deploy selected</button>
                <button type="button" className="btn btn-secondary" disabled={bulkBusy || selected.size === 0} onClick={() => runBulkAction('Redeploy', (p) => async () => { await handleRedeployInner(p); })}>Redeploy selected</button>
                <button type="button" className="btn btn-secondary" disabled={bulkBusy || selected.size === 0} onClick={() => runBulkAction('Restart', (p) => async () => { if (p.paused) await unpauseProject(token, p.id, teamId); await handleRedeployInner(p); })}>Restart selected</button>
              </>
            ) : null}
            {profile.capabilities.canUpdateProjects ? (
              <>
                <button type="button" className="btn btn-ghost" disabled={bulkBusy || selected.size === 0} onClick={() => runBulkAction('Pause', (p) => async () => { await pauseProject(token, p.id, teamId); })}>Pause selected</button>
                <button type="button" className="btn btn-ghost" disabled={bulkBusy || selected.size === 0} onClick={() => runBulkAction('Resume', (p) => async () => { await unpauseProject(token, p.id, teamId); })}>Resume selected</button>
              </>
            ) : null}
            {profile.capabilities.canDeleteProjects ? (
              <button type="button" className="btn btn-danger" disabled={bulkBusy || selected.size === 0} onClick={() => setConfirmBulkDelete(true)}>Delete selected</button>
            ) : null}
            <button type="button" className="btn btn-ghost" disabled={selected.size === 0 || bulkBusy} onClick={() => setSelected(new Set())}>Clear</button>
          </div>
          {bulkProgress ? (
            <div className="bulk-progress" aria-live="polite">
              <span>Working {bulkProgress.done}/{bulkProgress.total}...</span>
              <span className="progress-track"><span className="progress-fill" style={{ width: `${Math.round((bulkProgress.done / Math.max(1, bulkProgress.total)) * 100)}%` }} /></span>
            </div>
          ) : null}
        </div>
      ) : null}

      {bulkSummary ? (
        <div className="panel bulk-result" role="status" aria-label="Bulk result">
          <h2>{bulkSummary.action} result: {bulkSummary.succeeded} succeeded, {bulkSummary.failed} failed</h2>
          <ul className="bulk-result-list">
            {bulkSummary.results.map((r) => (
              <li key={r.id} className={r.ok ? 'bulk-ok' : 'bulk-fail'}>
                <span className="mono">{r.label}</span> <span className="muted">{r.message}</span>
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-ghost" onClick={() => setBulkSummary(null)}>Dismiss</button>
        </div>
      ) : null}

      {query.loading ? <p className="muted" aria-live="polite">Loading projects...</p> : null}
      {query.error ? <p className="form-error" role="alert">{query.error}</p> : null}

      {!query.loading && !query.error && projects.length === 0 ? (
        <div className="empty-state">
          <p>No projects found.</p>
          <p className="muted">{profile.capabilities.canCreateProjects ? 'Add a project or clear your search.' : 'This token scope cannot see projects here, or there are none.'}</p>
        </div>
      ) : null}

      <div className="card-grid">
        {projects.map((project, index) => (
          <article key={project.id} className={`project-card anim-card${selected.has(project.id) ? ' card-selected' : ''}`} style={{ animationDelay: `${Math.min(index * 40, 320)}ms` }}>
            <label className="card-check">
              <input type="checkbox" checked={selected.has(project.id)} onChange={() => toggle(project.id)} aria-label={`Select ${project.name} for bulk actions`} />
              <span className="muted small">Select</span>
            </label>
            <header className="project-card-head">
              <button type="button" className="linklike" onClick={() => onOpen(project)}>
                <strong>{project.name}</strong>
              </button>
              <span className={project.paused ? 'badge badge-unknown' : 'badge badge-free'}>{project.paused ? 'Paused' : 'Active'}</span>
            </header>
            <dl className="meta">
              <div><dt>Framework</dt><dd>{project.framework ?? 'Other'}</dd></div>
              <div><dt>Root</dt><dd>{project.rootDirectory ?? '/'}</dd></div>
              {project.link?.repo ? <div><dt>Git</dt><dd className="mono">{String(project.link.repo)}</dd></div> : <div><dt>Git</dt><dd>Not connected</dd></div>}
            </dl>
            <div className="row-actions wrap">
              <button type="button" className="btn btn-secondary" onClick={() => onOpen(project)}>View</button>
              {onOpenLogs ? <button type="button" className="btn btn-ghost" onClick={() => onOpenLogs(project.id)}>Logs</button> : null}
            </div>
            <div className="row-actions wrap">
              <button type="button" className="btn btn-primary" disabled={busyId === project.id || !profile.capabilities.canDeploy || project.paused} onClick={() => handleDeploy(project)}>Deploy</button>
              {profile.capabilities.canDeploy ? (
                <button type="button" className="btn btn-secondary" disabled={busyId === project.id || project.paused} onClick={() => handleRedeploy(project)}>Redeploy</button>
              ) : null}
              {profile.capabilities.canUpdateProjects ? (
                <>
                  <button type="button" className="btn btn-ghost" disabled={busyId === project.id} onClick={() => handlePause(project, !project.paused)}>
                    {project.paused ? 'Resume' : 'Pause'}
                  </button>
                  <button type="button" className="btn btn-ghost" disabled={busyId === project.id} onClick={() => handleRestart(project)}>Restart</button>
                </>
              ) : null}
              {profile.capabilities.canDeleteProjects ? (
                <button type="button" className="btn btn-ghost btn-danger-text" disabled={busyId === project.id} onClick={() => setDeleteTarget(project)}>Delete</button>
              ) : null}
            </div>
          </article>
        ))}
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete project"
        description={`Permanently delete "${deleteTarget?.name ?? ''}". This cannot be undone. It also removes its deployments, domains, environment variables, and settings. Type the project name to confirm.`}
        confirmLabel="Delete project"
        danger
        requireText={deleteTarget?.name}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        title="Delete selected projects"
        description={`Permanently delete ${selected.size} selected project(s). This cannot be undone. Type DELETE-selected to confirm.`}
        confirmLabel="Delete selected"
        danger
        requireText="DELETE-selected"
        onConfirm={handleBulkDelete}
        onCancel={() => setConfirmBulkDelete(false)}
      />
    </section>
  );
}

function deploymentBodyFor(project: VercelProject): Record<string, unknown> {
  const body: Record<string, unknown> = { name: project.name, project: project.id, target: 'production' };
  const gitSource = deploymentGitSource(project.link);
  if (gitSource) body['gitSource'] = gitSource;
  return body;
}
