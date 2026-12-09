import { useEffect, useMemo, useState } from 'react';
import { createDeployment, deploymentGitSource, listProjectDomains, listProjects } from '../lib/vercel';
import { probeDomains } from '../lib/domainStatus';
import { copyText } from '../lib/clipboard';
import { safeHttpsUrl } from '../lib/validation';
import { useToast } from './Toast';
import { useCountUp } from '../hooks/useCountUp';
import { RateLimitCard } from './RateLimitCard';
import type { AccountProfile } from '../lib/types';

interface PublicDomainsProps {
  profile: AccountProfile;
  token: string;
  teamId?: string;
}

type DomainSort = 'title-asc' | 'title-desc' | 'updated-desc' | 'updated-asc';
type DomainStatus = 'checking' | 'active' | 'paused' | 'down';

interface DomainRow {
  domain: string;
  projectName: string;
  projectId: string;
  projectLink?: { type?: string; repoId?: number | string; productionBranch?: string; repo?: string } | null;
  verified: boolean;
  redirect: string | null;
  updatedMs: number;
  isVercelApp: boolean;
  projectPaused: boolean;
  status: DomainStatus;
  httpStatus: number | null;
}

const HIDDEN_KEY = 'vma.hiddenDomains.v1';
const COPY_FORMAT_KEY = 'vma.copyFormat.v1';

interface HiddenState {
  domains: string[];
  projects: string[];
}

function loadHidden(): HiddenState {
  try {
    const raw = window.localStorage.getItem(HIDDEN_KEY);
    if (!raw) return { domains: [], projects: [] };
    const parsed = JSON.parse(raw) as HiddenState;
    return {
      domains: Array.isArray(parsed.domains) ? parsed.domains : [],
      projects: Array.isArray(parsed.projects) ? parsed.projects : []
    };
  } catch {
    return { domains: [], projects: [] };
  }
}

function saveHidden(state: HiddenState): void {
  try {
    window.localStorage.setItem(HIDDEN_KEY, JSON.stringify(state));
  } catch {
    return;
  }
}

function EyeIcon({ hidden }: { hidden: boolean }): JSX.Element {
  return (
    <span key={hidden ? 'off' : 'on'} className={`eye-icon${hidden ? ' eye-off' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" focusable="false">
        <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z" />
        <circle className="eye-pupil" cx="12" cy="12" r="3" />
        {hidden ? <line className="eye-slash" x1="3" y1="3" x2="21" y2="21" /> : null}
      </svg>
    </span>
  );
}

export function PublicDomains({ profile, token, teamId }: PublicDomainsProps): JSX.Element {
  const toast = useToast();
  const [rows, setRows] = useState<DomainRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<DomainSort>('title-asc');
  const [publicOnly, setPublicOnly] = useState(true);
  const [copiedAll, setCopiedAll] = useState(false);
  const [hidden, setHidden] = useState<HiddenState>(() => loadHidden());
  const [showHidden, setShowHidden] = useState(false);
  const [copyWithHttps, setCopyWithHttps] = useState<boolean>(() => {
    try { return window.localStorage.getItem(COPY_FORMAT_KEY) === 'https'; } catch { return false; }
  });

  function setCopyFormat(withHttps: boolean): void {
    setCopyWithHttps(withHttps);
    try { window.localStorage.setItem(COPY_FORMAT_KEY, withHttps ? 'https' : 'bare'); } catch { /* storage unavailable */ }
  }

  function formatDomain(domain: string): string {
    return copyWithHttps ? `https://${domain}` : domain;
  }

  function persistHidden(next: HiddenState): void {
    setHidden(next);
    saveHidden(next);
  }

  function isHiddenDomain(domain: string): boolean {
    return hidden.domains.includes(domain.toLowerCase());
  }

  function isHiddenProject(name: string): boolean {
    return hidden.projects.includes(name);
  }

  function toggleDomain(domain: string): void {
    const key = domain.toLowerCase();
    persistHidden({
      domains: hidden.domains.includes(key) ? hidden.domains.filter((d) => d !== key) : [...hidden.domains, key],
      projects: hidden.projects
    });
  }

  function toggleProject(name: string): void {
    persistHidden({
      domains: hidden.domains,
      projects: hidden.projects.includes(name) ? hidden.projects.filter((p) => p !== name) : [...hidden.projects, name]
    });
  }

  function hideAllVisible(): void {
    const domains = new Set(hidden.domains);
    const projects = new Set(hidden.projects);
    for (const r of visible) {
      domains.add(r.domain.toLowerCase());
    }
    persistHidden({ domains: [...domains], projects: [...projects] });
    toast.push('success', `Hid ${visible.length} visible domain(s). Use Show hidden to bring them back.`);
  }

  function unhideAll(): void {
    persistHidden({ domains: [], projects: [] });
    toast.push('success', 'Unhid all domains and projects.');
  }

  async function load(): Promise<void> {
    setStatsNonce((n) => n + 1);
    setLoading(true);
    setError(null);
    try {
      const page = await listProjects(token, teamId, { limit: 100 });
      const projects = page.projects ?? [];
      setProgress({ done: 0, total: projects.length });
      const collected: DomainRow[] = [];
      let done = 0;
      for (const project of projects) {
        try {
          const domains = await listProjectDomains(token, project.id, teamId);
          for (const d of domains) {
            const updatedMs = d.updatedAt ?? d.createdAt ?? project.updatedAt ?? project.createdAt ?? 0;
            collected.push({
              domain: d.name,
              projectName: project.name,
              projectId: project.id,
              projectLink: project.link ?? null,
              verified: d.verified ?? false,
              redirect: d.redirect ?? null,
              updatedMs,
              isVercelApp: d.name.endsWith('.vercel.app'),
              projectPaused: Boolean(project.paused),
              status: project.paused ? 'paused' : !(d.verified || d.name.endsWith('.vercel.app')) ? 'down' : 'checking',
              httpStatus: null
            });
          }
        } catch {
          // Per-project failure (scope/permission) should not sink the whole view.
        }
        done += 1;
        setProgress({ done, total: projects.length });
      }
      setRows(collected);
      setLoading(false);
      setProgress(null);
      void probeAll(collected);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load domains.');
      setLoading(false);
      setProgress(null);
    }
  }

  async function probeAll(current: DomainRow[]): Promise<void> {
    const toCheck = current.filter((r) => r.status === 'checking').map((r) => r.domain);
    const unique = [...new Set(toCheck)];
    if (unique.length === 0) return;
    await probeDomains(unique, (result) => {
      setRows((prev) => prev.map((r) => (r.domain === result.domain && r.status === 'checking'
        ? { ...r, status: result.reachable ? 'active' : 'down', httpStatus: result.httpStatus }
        : r)));
    });
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, teamId]);

  const stats = useMemo(() => {
    let active = 0; let paused = 0; let down = 0; let checking = 0;
    for (const r of rows) {
      if (r.status === 'active') active += 1;
      else if (r.status === 'paused') paused += 1;
      else if (r.status === 'down') down += 1;
      else checking += 1;
    }
    return { total: rows.length, active, paused, down, checking };
  }, [rows]);

  const animatedTotal = useCountUp(stats.total);
  const animatedActive = useCountUp(stats.active);
  const animatedPaused = useCountUp(stats.paused);
  const animatedDown = useCountUp(stats.down);
  const animatedChecking = useCountUp(stats.checking);
  const [statsNonce, setStatsNonce] = useState(0);

  const hiddenCount = useMemo(() => {
    let n = 0;
    for (const r of rows) {
      if (isHiddenDomain(r.domain) || isHiddenProject(r.projectName)) n += 1;
    }
    return n;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, hidden]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = rows.filter((r) => {
      if (publicOnly && !(r.verified || r.isVercelApp)) return false;
      if (!showHidden && (isHiddenDomain(r.domain) || isHiddenProject(r.projectName))) return false;
      if (q && !`${r.domain} ${r.projectName}`.toLowerCase().includes(q)) return false;
      return true;
    });
    list = [...list].sort((a, b) => {
      switch (sortBy) {
        case 'title-desc': return b.domain.localeCompare(a.domain);
        case 'updated-desc': return b.updatedMs - a.updatedMs;
        case 'updated-asc': return a.updatedMs - b.updatedMs;
        case 'title-asc':
        default: return a.domain.localeCompare(b.domain);
      }
    });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, search, publicOnly, sortBy, showHidden, hidden]);

  async function copyOne(domain: string): Promise<void> {
    const formatted = formatDomain(domain);
    const ok = await copyText(formatted);
    toast.push(ok ? 'success' : 'error', ok ? `Copied ${formatted}` : 'Copy failed');
  }

  async function copyProjectDomains(projectName: string): Promise<void> {
    const list = visible.filter((r) => r.projectName === projectName).map((r) => formatDomain(r.domain));
    const ok = await copyText(list.join('\n'));
    toast.push(ok ? 'success' : 'error', ok ? `Copied ${list.length} domain(s) for ${projectName}` : 'Copy failed');
  }

  const [redeployBusy, setRedeployBusy] = useState<string | null>(null);

  async function redeployProject(row: DomainRow): Promise<void> {
    setRedeployBusy(row.projectId);
    try {
      const gitSource = deploymentGitSource(row.projectLink ?? undefined);
      const body: Record<string, unknown> = { name: row.projectName, project: row.projectId, target: 'production' };
      if (gitSource) body['gitSource'] = gitSource;
      await createDeployment(token, body, teamId);
      toast.push('success', `Redeploy started for ${row.projectName}`);
      window.setTimeout(() => void load(), 4000);
    } catch (err) {
      toast.push('error', err instanceof Error ? err.message : 'Redeploy failed');
    } finally {
      setRedeployBusy(null);
    }
  }

  async function redeployAllDown(): Promise<void> {
    const targets = [...new Map(rows.filter((r) => r.status === 'down' && !r.projectPaused).map((r) => [r.projectId, r])).values()];
    if (targets.length === 0) { toast.push('error', 'No down domains to redeploy.'); return; }
    setRedeployBusy('all');
    let ok = 0; let fail = 0;
    for (const row of targets) {
      try {
        const gitSource = deploymentGitSource(row.projectLink ?? undefined);
        const body: Record<string, unknown> = { name: row.projectName, project: row.projectId, target: 'production' };
        if (gitSource) body['gitSource'] = gitSource;
        await createDeployment(token, body, teamId);
        ok += 1;
      } catch { fail += 1; }
    }
    setRedeployBusy(null);
    toast.push(fail === 0 ? 'success' : 'error', `Redeploy down: ${ok} started, ${fail} failed`);
    window.setTimeout(() => void load(), 4000);
  }

  async function copyAll(): Promise<void> {
    if (visible.length === 0) { toast.push('error', 'No domains to copy.'); return; }
    const ok = await copyText(visible.map((r) => formatDomain(r.domain)).join('\n'));
    if (ok) {
      setCopiedAll(true);
      toast.push('success', `Copied all ${visible.length} domain(s)`);
      window.setTimeout(() => setCopiedAll(false), 2000);
    } else {
      toast.push('error', 'Copy failed. Select the domains and copy manually.');
    }
  }

  const grouped = useMemo(() => {
    const map = new Map<string, DomainRow[]>();
    for (const r of visible) {
      const arr = map.get(r.projectName) ?? [];
      arr.push(r);
      map.set(r.projectName, arr);
    }
    return [...map.entries()];
  }, [visible]);

  return (
    <section aria-labelledby="domains-title">
      <div className="section-head">
        <h1 id="domains-title">Public domains</h1>
        <div className="row-actions wrap">
          <button type="button" className="btn btn-primary" disabled={loading || visible.length === 0} onClick={copyAll}>{copiedAll ? 'Copied all' : `Copy all domains (${visible.length})${copyWithHttps ? ' · https://' : ''}`}</button>
          {stats.down > 0 ? (
            <button type="button" className="btn btn-secondary" disabled={redeployBusy !== null} onClick={() => void redeployAllDown()}>{redeployBusy === 'all' ? 'Redeploying...' : `Redeploy all down (${stats.down})`}</button>
          ) : null}
          <button type="button" className="btn btn-ghost" onClick={() => void load()} disabled={loading}>Refresh</button>
        </div>
      </div>

      <div key={statsNonce} className="stat-grid domain-stats" aria-label="Domain totals">
        <div className="stat-card anim-card"><span className="stat-label">Total domains</span><span className="stat-value">{animatedTotal}</span></div>
        <div className="stat-card anim-card stat-active"><span className="stat-label">Active</span><span className="stat-value">{animatedActive}</span></div>
        <div className="stat-card anim-card stat-paused"><span className="stat-label">Paused</span><span className="stat-value">{animatedPaused}</span></div>
        <div className="stat-card anim-card stat-down"><span className="stat-label">Down / died</span><span className="stat-value">{animatedDown}</span></div>
        {stats.checking > 0 ? <div className="stat-card anim-card"><span className="stat-label">Checking...</span><span className="stat-value">{animatedChecking}</span></div> : null}
        {hiddenCount > 0 ? <div className="stat-card anim-card"><span className="stat-label">Hidden</span><span className="stat-value">{hiddenCount}</span></div> : null}
        <RateLimitCard />
      </div>

      <p className="muted">
        Every domain attached to your projects ({profile.teamName ?? 'Personal'}).{" "}
        {publicOnly ? 'Showing verified / vercel.app domains that are publicly accessible.' : 'Showing all domains, including unverified.'}{" "}
        Status is live-checked from this server: Active = reachable, Paused = project paused, Down = unreachable or unverified.
      </p>

      <div className="toolbar">
        <label className="field grow">
          <span className="field-label">Search domains or projects</span>
          <input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter by domain or project" autoComplete="off" spellCheck={false} />
        </label>
        <label className="field grow">
          <span className="field-label">Sort domains</span>
          <select className="input" value={sortBy} onChange={(e) => setSortBy(e.target.value as DomainSort)}>
            <option value="title-asc">Title (A to Z)</option>
            <option value="title-desc">Title (Z to A)</option>
            <option value="updated-desc">Last updated (newest first)</option>
            <option value="updated-asc">Last updated (oldest first)</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={publicOnly} onChange={(e) => setPublicOnly(e.target.checked)} />
          Public / verified only
        </label>
        <label className="check">
          <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} />
          Show hidden
        </label>
        <div className="field copy-format-field">
          <span className="field-label" id="copy-format-label">Copy format</span>
          <div className="segmented copy-format" role="group" aria-labelledby="copy-format-label">
            <button type="button" aria-pressed={!copyWithHttps} className={!copyWithHttps ? 'seg-active' : ''} onClick={() => setCopyFormat(false)}>Without https://</button>
            <button type="button" aria-pressed={copyWithHttps} className={copyWithHttps ? 'seg-active' : ''} onClick={() => setCopyFormat(true)}>With https://</button>
          </div>
        </div>
      </div>

      <div className="row-actions wrap visibility-actions" aria-label="Visibility actions">
        <button type="button" className="btn btn-secondary" disabled={visible.length === 0} onClick={hideAllVisible}>
          <EyeIcon hidden /> Hide all visible
        </button>
        <button type="button" className="btn btn-ghost" disabled={hiddenCount === 0} onClick={unhideAll}>
          <EyeIcon hidden={false} /> Unhide all ({hiddenCount})
        </button>
      </div>

      {progress ? (
        <p className="muted small" aria-live="polite">Scanning projects for domains... {progress.done}/{progress.total}</p>
      ) : null}
      {loading ? <p className="muted" aria-live="polite">Loading domains...</p> : null}
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {!loading && !error && visible.length === 0 ? (
        <div className="empty-state">
          <p>{hiddenCount > 0 && !showHidden ? 'All matching domains are hidden.' : 'No public domains found.'}</p>
          <p className="muted">{hiddenCount > 0 && !showHidden ? 'Turn on Show hidden, or Unhide all, to bring them back.' : 'Try turning off Public / verified only, clearing the search, or deploying a project first.'}</p>
          {hiddenCount > 0 && !showHidden ? (
            <button type="button" className="btn btn-primary" onClick={() => setShowHidden(true)}><EyeIcon hidden={false} /> Show hidden ({hiddenCount})</button>
          ) : null}
        </div>
      ) : null}

      <div className="domain-groups">
        {grouped.map(([projectName, list], gi) => {
          const projHidden = isHiddenProject(projectName);
          return (
            <section key={projectName} className={`panel anim-card${projHidden ? ' is-hidden-group' : ''}`} style={{ animationDelay: `${Math.min(gi * 40, 320)}ms` }} aria-label={`Domains for ${projectName}`}>
              <div className="section-head">
                <h2 className="domain-project"><span className="mono">{projectName}</span> <span className="muted small">({list.length})</span></h2>
                <div className="row-actions wrap">
                  <button type="button" className="btn btn-ghost" onClick={() => copyProjectDomains(projectName)}>Copy project domains</button>
                  <button
                    type="button"
                    className="btn btn-ghost eye-btn"
                    aria-pressed={projHidden}
                    aria-label={projHidden ? `Unhide project ${projectName}` : `Hide project ${projectName}`}
                    title={projHidden ? 'Unhide project' : 'Hide project'}
                    onClick={() => toggleProject(projectName)}
                  >
                    <EyeIcon hidden={projHidden} /> {projHidden ? 'Unhide' : 'Hide'}
                  </button>
                </div>
              </div>
              <ul className="domain-list">
                {list.map((r) => {
                  const rowHidden = isHiddenDomain(r.domain) || projHidden;
                  return (
                    <li key={`${r.projectId}-${r.domain}`} className={`domain-row${rowHidden ? ' is-hidden-row' : ''}`}>
                      <span className="domain-main">
                        <a href={safeHttpsUrl(`https://${r.domain}`) ?? '#'} target="_blank" rel="noreferrer noopener">{r.domain}</a>
                        <StatusBadge status={r.status} httpStatus={r.httpStatus} />
                        <span className={r.verified ? 'badge badge-free' : r.isVercelApp ? 'badge badge-paid' : 'badge badge-unknown'}>
                          {r.verified ? 'Verified' : r.isVercelApp ? 'vercel.app' : 'Unverified'}
                        </span>
                        {r.redirect ? <span className="muted small">redirects to {r.redirect}</span> : null}
                        {r.updatedMs ? <span className="muted small">updated {new Date(r.updatedMs).toLocaleDateString()}</span> : null}
                      </span>
                      <span className="row-actions wrap">
                        <button type="button" className="btn btn-secondary" onClick={() => copyOne(r.domain)}>Copy</button>
                        <a className="btn btn-ghost" href={safeHttpsUrl(`https://${r.domain}`) ?? '#'} target="_blank" rel="noreferrer noopener">Open</a>
                    {r.status === 'down' ? (
                      <button type="button" className="btn btn-ghost" disabled={redeployBusy !== null} onClick={() => void redeployProject(r)}>{redeployBusy === r.projectId ? 'Redeploying...' : 'Redeploy'}</button>
                    ) : null}
                        <button
                          type="button"
                          className="btn btn-ghost eye-btn"
                          aria-pressed={rowHidden}
                          aria-label={rowHidden ? `Unhide ${r.domain}` : `Hide ${r.domain}`}
                          title={rowHidden ? 'Unhide domain' : 'Hide domain'}
                          onClick={() => toggleDomain(r.domain)}
                        >
                          <EyeIcon hidden={rowHidden} /> {rowHidden ? 'Unhide' : 'Hide'}
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </section>
  );
}

function StatusBadge({ status, httpStatus }: { status: DomainStatus; httpStatus: number | null }): JSX.Element {
  if (status === 'checking') return <span className="badge badge-checking"><span className="status-dot checking-dot" aria-hidden="true" />Checking...</span>;
  if (status === 'active') return <span className="badge badge-active"><span className="status-dot dot-active" aria-hidden="true" />Active{httpStatus ? ` · HTTP ${httpStatus}` : ''}</span>;
  if (status === 'paused') return <span className="badge badge-paused"><span className="status-dot dot-paused" aria-hidden="true" />Paused</span>;
  return <span className="badge badge-down"><span className="status-dot dot-down" aria-hidden="true" />Down / died{httpStatus ? ` · HTTP ${httpStatus}` : ''}</span>;
}
