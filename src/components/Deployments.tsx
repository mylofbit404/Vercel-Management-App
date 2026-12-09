import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAsync } from '../hooks/useAsync';
import { getDeployment, listDeployments, listProjects, removeDeployment, createDeployment } from '../lib/vercel';
import { deploymentState, deploymentUrls, isTerminal, stateClass } from '../lib/deployment';
import { runBulk } from '../lib/bulk';
import { LogsPanel } from './LogsPanel';
import { useToast } from './Toast';
import { ConfirmDialog } from './ConfirmDialog';
import type { AccountProfile, BulkSummary, DeploymentState, VercelDeployment } from '../lib/types';
import { safeHttpsUrl } from '../lib/validation';

interface DeploymentsProps {
  profile: AccountProfile;
  token: string;
  teamId?: string;
}

export function Deployments({ profile, token, teamId }: DeploymentsProps): JSX.Element {
  const toast = useToast();
  const [projectFilter, setProjectFilter] = useState('');
  const [watchId, setWatchId] = useState<string | null>(null);
  const [watched, setWatched] = useState<VercelDeployment | null>(null);
  const [removeTarget, setRemoveTarget] = useState<VercelDeployment | null>(null);
  const [confirmBulkRemove, setConfirmBulkRemove] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [logsForId, setLogsForId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkSummary, setBulkSummary] = useState<BulkSummary | null>(null);

  const projects = useAsync(() => listProjects(token, teamId, { limit: 100 }), [token, teamId]);
  const list = useAsync(() => listDeployments(token, { teamId, projectId: projectFilter || undefined, limit: 30 }), [token, teamId, projectFilter]);

  const deps = useMemo(() => list.data?.deployments ?? [], [list.data]);
  const selectedDeps = useMemo(() => deps.filter((d) => selected.has(d.id)), [deps, selected]);
  const watchedUrls = watched ? deploymentUrls(watched) : [];
  const logsDeployment = useMemo(() => deps.find((d) => d.id === logsForId) ?? null, [deps, logsForId]);

  function toggle(id: string): void {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleAll(): void {
    setSelected((prev) => {
      if (deps.every((d) => prev.has(d.id))) return new Set();
      return new Set(deps.map((d) => d.id));
    });
  }

  const watch = useCallback(async (id: string): Promise<DeploymentState> => {
    try {
      const d = await getDeployment(token, id, teamId);
      setWatched(d);
      return deploymentState(d);
    } catch {
      return 'UNKNOWN';
    }
  }, [token, teamId]);

  useEffect(() => {
    if (!watchId) return;
    let cancelled = false;
    let attempts = 0;
    async function tick(): Promise<void> {
      const state = await watch(watchId as string);
      if (cancelled) return;
      attempts += 1;
      if (isTerminal(state) || attempts > 60) {
        setWatchId(null);
        list.reload();
        if (isTerminal(state)) toast.push(state === 'READY' ? 'success' : 'error', `Deployment ${state}`);
        return;
      }
      window.setTimeout(tick, Math.min(2000 * attempts, 15000));
    }
    void tick();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchId, watch, toast]);

  async function handleRedeployOne(d: VercelDeployment): Promise<void> {
    try {
      await createDeployment(token, { name: d.name ?? 'app', project: d.projectId ?? d.name, target: d.target ?? 'production', deploymentId: d.id, withLatestCommit: true }, teamId);
      toast.push('success', 'Redeploy started');
      list.reload();
    } catch (error) {
      toast.push('error', error instanceof Error ? error.message : 'Redeploy failed');
    }
  }

  async function handleRemove(): Promise<void> {
    if (!removeTarget) return;
    const target = removeTarget;
    setRemoveTarget(null);
    try {
      await removeDeployment(token, target.id, teamId);
      toast.push('success', 'Deployment removed');
      setSelected((prev) => { const n = new Set(prev); n.delete(target.id); return n; });
      list.reload();
    } catch (error) {
      toast.push('error', error instanceof Error ? error.message : 'Remove failed');
      list.reload();
    }
  }

  async function runBulkDeps(action: string, make: (d: VercelDeployment) => () => Promise<void>): Promise<void> {
    if (selectedDeps.length === 0) { toast.push('error', 'Select at least one deployment first.'); return; }
    setBulkBusy(true);
    setBulkSummary(null);
    const summary = await runBulk(selectedDeps, selectedDeps.map((d) => ({ id: d.id, label: d.name ?? d.id, run: make(d) })));
    setBulkSummary({ ...summary, action });
    setBulkBusy(false);
    if (summary.failed === 0) toast.push('success', `${action}: ${summary.succeeded} deployment(s) done`);
    else toast.push('error', `${action}: ${summary.succeeded} succeeded, ${summary.failed} failed`);
    list.reload();
  }

  async function handleBulkRemove(): Promise<void> {
    setConfirmBulkRemove(false);
    setBulkBusy(true);
    const targets = selectedDeps;
    const summary = await runBulk(targets, targets.map((d) => ({
      id: d.id,
      label: d.name ?? d.id,
      run: async () => { await removeDeployment(token, d.id, teamId); }
    })));
    setBulkSummary({ ...summary, action: 'Remove' });
    setBulkBusy(false);
    setSelected(new Set());
    if (summary.failed === 0) toast.push('success', `Removed ${summary.succeeded} deployment(s)`);
    else toast.push('error', `Remove: ${summary.succeeded} succeeded, ${summary.failed} failed`);
    list.reload();
  }

  return (
    <section aria-labelledby="deployments-title">
      <div className="section-head">
        <h1 id="deployments-title">Deployments</h1>
        <button type="button" className="btn btn-ghost" onClick={list.reload}>Refresh</button>
      </div>

      <div className="toolbar">
        <label className="field grow">
          <span className="field-label">Filter by project</span>
          <select className="input" value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}>
            <option value="">All projects</option>
            {(projects.data?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={deps.length > 0 && deps.every((d) => selected.has(d.id))} onChange={toggleAll} aria-label="Select all visible deployments" />
          Select all
        </label>
      </div>

      <div className="bulk-bar" role="region" aria-label="Bulk deployment actions">
        <span className="bulk-count" aria-live="polite">{selected.size} selected</span>
        <div className="row-actions wrap">
          {profile.capabilities.canDeploy ? (
            <button type="button" className="btn btn-primary" disabled={bulkBusy || selected.size === 0} onClick={() => runBulkDeps('Redeploy', (d) => async () => { await createDeployment(token, { name: d.name ?? 'app', project: d.projectId ?? d.name, target: d.target ?? 'production', deploymentId: d.id, withLatestCommit: true }, teamId); })}>Redeploy selected</button>
          ) : null}
          <button type="button" className="btn btn-danger" disabled={bulkBusy || selected.size === 0} onClick={() => setConfirmBulkRemove(true)}>Remove selected</button>
          <button type="button" className="btn btn-ghost" disabled={selected.size === 0} onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      </div>

      {bulkSummary ? (
        <div className="panel bulk-result" role="status">
          <h2>{bulkSummary.action} result: {bulkSummary.succeeded} succeeded, {bulkSummary.failed} failed</h2>
          <ul className="bulk-result-list">
            {bulkSummary.results.map((r) => <li key={r.id} className={r.ok ? 'bulk-ok' : 'bulk-fail'}><span className="mono">{r.label}</span> <span className="muted">{r.message}</span></li>)}
          </ul>
          <button type="button" className="btn btn-ghost" onClick={() => setBulkSummary(null)}>Dismiss</button>
        </div>
      ) : null}

      {watched ? (
        <div className="scope-banner anim-banner" role="status" aria-live="polite">
          Watching <span className="mono">{watched.name ?? watched.id}</span>: <span className={stateClass(deploymentState(watched))}>{deploymentState(watched)}</span>
          {watchedUrls[0] ? <> · <a href={safeHttpsUrl(watchedUrls[0]) ?? '#'} target="_blank" rel="noreferrer noopener">{watchedUrls[0]}</a></> : null}
        </div>
      ) : null}

      {list.loading ? <p className="muted">Loading deployments...</p> : null}
      {list.error ? <p className="form-error" role="alert">{list.error}</p> : null}
      {!list.loading && !list.error && deps.length === 0 ? <p className="muted">No deployments.</p> : null}

      {logsDeployment ? (
        <LogsPanel key={logsDeployment.id} token={token} teamId={teamId} deployment={logsDeployment} />
      ) : null}

      <ul className="deploy-list wide">
        {deps.map((d, index) => {
          const state = deploymentState(d);
          const urls = deploymentUrls(d);
          const isLogsOpen = logsForId === d.id;
          return (
            <li key={d.id} className={`deploy-row anim-card${selected.has(d.id) ? ' card-selected' : ''}`} style={{ animationDelay: `${Math.min(index * 30, 240)}ms` }}>
              <label className="card-check inline-check">
                <input type="checkbox" checked={selected.has(d.id)} onChange={() => toggle(d.id)} aria-label={`Select deployment ${d.name ?? d.id}`} />
                <span className="muted small">Select</span>
              </label>
              <div className="deploy-main">
                <span className={stateClass(state)}>{state}</span>
                <span className="mono">{d.name ?? d.id}</span>
                <span className="muted small">{d.target ?? 'preview'}</span>
              </div>
              <div className="deploy-urls">
                {urls.slice(0, 3).map((url) => <a key={url} href={safeHttpsUrl(url) ?? '#'} target="_blank" rel="noreferrer noopener">{url}</a>)}
              </div>
              <div className="row-actions wrap">
                <button type="button" className="btn btn-secondary" aria-expanded={isLogsOpen} onClick={() => setLogsForId(isLogsOpen ? null : d.id)}>{isLogsOpen ? 'Hide logs' : 'Logs'}</button>
                {!isTerminal(state) ? <button type="button" className="btn btn-ghost" onClick={() => setWatchId(d.id)}>Watch</button> : null}
                {profile.capabilities.canDeploy ? <button type="button" className="btn btn-ghost" onClick={() => handleRedeployOne(d)}>Redeploy</button> : null}
                <button type="button" className="btn btn-ghost btn-danger-text" onClick={() => setRemoveTarget(d)}>Remove</button>
              </div>
              {isLogsOpen ? <LogsPanel token={token} teamId={teamId} deployment={d} /> : null}
            </li>
          );
        })}
      </ul>

      <ConfirmDialog
        open={removeTarget !== null}
        title="Remove deployment"
        description={`Remove deployment "${removeTarget?.name ?? removeTarget?.id ?? ''}"? This removes that deployment, not the project.`}
        confirmLabel="Remove"
        danger
        onConfirm={handleRemove}
        onCancel={() => setRemoveTarget(null)}
      />

      <ConfirmDialog
        open={confirmBulkRemove}
        title="Remove selected deployments"
        description={`Remove ${selected.size} selected deployment(s)? Type REMOVE-selected to confirm.`}
        confirmLabel="Remove selected"
        danger
        requireText="REMOVE-selected"
        onConfirm={handleBulkRemove}
        onCancel={() => setConfirmBulkRemove(false)}
      />
    </section>
  );
}
