import { useEffect, useMemo, useState } from 'react';
import { createProject, createDeployment, listGitNamespaces, listProjects, searchRepos } from '../lib/vercel';
import { validateRepo } from '../lib/validation';
import { sanitizeProjectName, uniqueProjectName, nextNumberedName, type SuffixMode } from '../lib/naming';
import { runBulk } from '../lib/bulk';
import { isApiError } from '../lib/api';
import { listPublicReposPage, repoUpdatedMs, sortRepos, type RepoSort } from '../lib/github';
import { useToast } from './Toast';
import type { AccountProfile, BulkSummary, GitNamespace, GitRepo } from '../lib/types';

interface AddProjectProps {
  profile: AccountProfile;
  token: string;
  teamId?: string;
  onCreated: (projectId: string) => void;
}

const FRAMEWORKS = ['nextjs', 'vite', 'react', 'vue', 'svelte', 'nuxt', 'astro', 'remix', 'hugo', 'jekyll', 'static', null] as const;

interface ManualRepo { full: string; name: string; }

export function AddProject({ profile, token, teamId, onCreated }: AddProjectProps): JSX.Element {
  const toast = useToast();
  const [mode, setMode] = useState<'blank' | 'github'>('github');
  const [name, setName] = useState('');
  const [framework, setFramework] = useState<string | null>(null);
  const [rootDirectory, setRootDirectory] = useState('');
  const [suffixMode, setSuffixMode] = useState<SuffixMode>('numbering');
  const [deployAfterCreate, setDeployAfterCreate] = useState(true);
  const [busy, setBusy] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkSummary, setBulkSummary] = useState<BulkSummary | null>(null);
  const [existingNames, setExistingNames] = useState<string[]>([]);

  const [namespaces, setNamespaces] = useState<GitNamespace[]>([]);
  const [namespaceId, setNamespaceId] = useState<string>('');
  const [repos, setRepos] = useState<GitRepo[]>([]);
  const [repoQuery, setRepoQuery] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [manual, setManual] = useState('');
  const [manualList, setManualList] = useState<ManualRepo[]>([]);
  const [gitLoading, setGitLoading] = useState(false);
  const [gitError, setGitError] = useState<string | null>(null);
  const [provider] = useState('github');
  const [repoSource, setRepoSource] = useState<'public' | 'connected'>('public');
  const [ghUsername, setGhUsername] = useState('');
  const [ghPage, setGhPage] = useState(1);
  const [ghHasMore, setGhHasMore] = useState(false);
  const [sortBy, setSortBy] = useState<RepoSort>('updated-desc');

  const isProjectScoped = profile.scope === 'project';
  const isHobby = profile.tier === 'free';

  const sanitizedPreview = useMemo(() => sanitizeProjectName(name || 'project'), [name]);

  // Load existing project names once (for unique-name suggestions)
  useEffect(() => {
    let cancelled = false;
    listProjects(token, teamId, { limit: 100 })
      .then((d) => { if (!cancelled) setExistingNames((d.projects ?? []).map((p) => p.name)); })
      .catch(() => { if (!cancelled) setExistingNames([]); });
    return () => { cancelled = true; };
  }, [token, teamId]);

  useEffect(() => {
    if (mode !== 'github') return;
    let cancelled = false;
    setGitLoading(true);
    setGitError(null);
    listGitNamespaces(token, provider, teamId)
      .then((list) => {
        if (cancelled) return;
        setNamespaces(list);
        if (list[0]) {
          setNamespaceId(String(list[0].id));
          const slug = list[0].slug;
          if (slug) setGhUsername((prev) => prev || slug);
        }
      })
      .catch((error: unknown) => { if (!cancelled) setGitError(error instanceof Error ? error.message : 'Could not load Git namespaces'); })
      .finally(() => { if (!cancelled) setGitLoading(false); });
    return () => { cancelled = true; };
  }, [mode, token, teamId, provider]);

  useEffect(() => {
    if (mode !== 'github') return;
    if (repoSource === 'connected' && !namespaceId) return;
    if (repoSource === 'public' && !ghUsername.trim()) return;
    let cancelled = false;
    setGitLoading(true);
    setGitError(null);
    const request = repoSource === 'connected'
      ? searchRepos(token, { provider, namespaceId, query: repoQuery || undefined }, teamId)
      : listPublicReposPage(ghUsername.trim(), 1).then((pg) => { if (!cancelled) { setGhPage(1); setGhHasMore(pg.hasMore); } return pg.repos; });
    request
      .then((list) => { if (!cancelled) setRepos(list); })
      .catch((error: unknown) => { if (!cancelled) setGitError(error instanceof Error ? error.message : 'Could not load repositories'); })
      .finally(() => { if (!cancelled) setGitLoading(false); });
    return () => { cancelled = true; };
    // repoQuery intentionally only refetches in connected mode (public filters locally below)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, token, teamId, provider, namespaceId, repoSource, ghUsername, repoQuery]);

  async function loadMorePublic(): Promise<void> {
    if (!ghHasMore || gitLoading) return;
    const next = ghPage + 1;
    setGitLoading(true);
    try {
      const pg = await listPublicReposPage(ghUsername.trim(), next);
      setRepos((prev) => {
        const seen = new Set(prev.map(repoFullName));
        return [...prev, ...pg.repos.filter((r) => !seen.has(repoFullName(r)))];
      });
      setGhPage(next);
      setGhHasMore(pg.hasMore);
    } catch (error) {
      toast.push('error', error instanceof Error ? error.message : 'Could not load more repositories');
    } finally {
      setGitLoading(false);
    }
  }

  const selectedRepos = useMemo(() => repos.filter((r) => selected.has(repoFullName(r))), [repos, selected]);
  const displayRepos = useMemo(() => {
    const q = repoSource === 'public' ? repoQuery.trim().toLowerCase() : '';
    const filtered = q ? repos.filter((r) => `${repoFullName(r)} ${r.name}`.toLowerCase().includes(q)) : repos;
    return sortRepos(filtered, sortBy);
  }, [repos, repoQuery, repoSource, sortBy]);
  const allReposSelected = displayRepos.length > 0 && displayRepos.every((r) => selected.has(repoFullName(r)));

  function toggleRepo(full: string): void {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(full)) next.delete(full); else next.add(full);
      return next;
    });
  }

  function toggleAllRepos(): void {
    setSelected((prev) => {
      if (repos.every((r) => prev.has(repoFullName(r)))) return new Set();
      return new Set(displayRepos.map(repoFullName));
    });
  }

  function addManual(): void {
    const trimmed = manual.trim().replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/\.git$/i, '').replace(/\/$/, '');
    const err = validateRepo(trimmed);
    if (err) { toast.push('error', err); return; }
    const namePart = trimmed.split('/').pop() ?? trimmed;
    setManualList((prev) => (prev.some((m) => m.full === trimmed) ? prev : [...prev, { full: trimmed, name: namePart }]));
    setManual('');
  }

  function removeManual(full: string): void {
    setManualList((prev) => prev.filter((m) => m.full !== full));
  }

  // Build preview names for bulk: unique against existing + within batch
  function previewBulkNames(): Map<string, string> {
    const taken = new Set(existingNames);
    const map = new Map<string, string>();
    const add = (key: string, raw: string) => {
      const u = uniqueProjectName(raw, taken, suffixMode);
      taken.add(u);
      map.set(key, u);
    };
    for (const r of selectedRepos) add(repoFullName(r), r.name);
    for (const m of manualList) add(m.full, m.name);
    return map;
  }

  const previewMap = useMemo(() => {
    const taken = new Set(existingNames);
    const map = new Map<string, string>();
    const add = (key: string, raw: string) => {
      const u = uniqueProjectName(raw, taken, suffixMode);
      taken.add(u);
      map.set(key, u);
    };
    for (const r of selectedRepos) add(repoFullName(r), r.name);
    for (const m of manualList) add(m.full, m.name);
    return map;
    // preview only; create uses fresh map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRepos, manualList, existingNames, suffixMode]);

  if (isProjectScoped) {
    return (
      <section aria-labelledby="add-project-title">
        <h1 id="add-project-title">Add / bulk import projects</h1>
        <div className="empty-state">
          <p>This token is project-scoped.</p>
          <p className="muted">Project-scoped tokens cannot create projects. Use a Full Account or Team token, then create projects here.</p>
        </div>
      </section>
    );
  }

  async function createOne(fullRepo: string, _repoName: string, desiredName: string, branch?: string, repoId?: string | number): Promise<string> {
    let attemptName = desiredName;
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      try {
        const body: Record<string, unknown> = { name: attemptName, framework };
        if (rootDirectory.trim()) body['rootDirectory'] = rootDirectory.trim();
        body['gitRepository'] = { type: provider, repo: fullRepo };
        // NOTE: no top-level gitBranch (Vercel schema rejects it); branch is used on deployment gitSource.ref below.
        const created = await createProject(token, body, teamId);
        if (deployAfterCreate) {
          try {
            const linkRepoId = repoId ?? (created as { link?: { repoId?: string | number } }).link?.repoId;
            const gitSource: Record<string, unknown> = linkRepoId !== undefined
              ? { type: 'github', repoId: linkRepoId, ref: branch ?? 'main' }
              : { type: 'github', org: fullRepo.split('/')[0], repo: fullRepo.split('/')[1], ref: branch ?? 'main' };
            await createDeployment(token, { name: created.name, project: created.id, target: 'production', gitSource }, teamId);
          } catch {
            // Created but deploy trigger failed; project still exists. Surface via label only.
          }
        }
        setExistingNames((prev) => [...prev, created.name]);
        return created.name;
      } catch (error) {
        lastError = error;
        const msg = error instanceof Error ? error.message : '';
        const isNameConflict = (isApiError(error) && error.status === 409) || /already exists|already in use|name.*taken|conflict|not available/i.test(msg);
        if (!isNameConflict) throw error;
        attemptName = nextNumberedName(attemptName);
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Create failed');
  }

  async function handleCreateSingle(): Promise<void> {
    const finalName = uniqueProjectName(name, existingNames, suffixMode);
    setBusy(true);
    try {
      const body: Record<string, unknown> = { name: finalName, framework };
      if (rootDirectory.trim()) body['rootDirectory'] = rootDirectory.trim();
      if (mode === 'github') {
        const first = selectedRepos[0];
        if (first) {
          body['gitRepository'] = { type: provider, repo: repoFullName(first) };
        } else if (manualList[0]) {
          body['gitRepository'] = { type: provider, repo: manualList[0].full };
        }
      }
      const created = await createProject(token, body, teamId);
      toast.push('success', `Created ${created.name}`);
      onCreated(created.id);
    } catch (error) {
      toast.push('error', error instanceof Error ? error.message : 'Create failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleBulkCreate(): Promise<void> {
    const names = previewBulkNames();
    const tasks: { id: string; label: string; run: () => Promise<void> }[] = [];
    for (const r of selectedRepos) {
      const full = repoFullName(r);
      const desired = names.get(full) ?? sanitizeProjectName(r.name);
      tasks.push({ id: full, label: `${desired} (${full})`, run: async () => { await createOne(full, r.name, desired, r.defaultBranch, r.id); } });
    }
    for (const m of manualList) {
      const desired = names.get(m.full) ?? sanitizeProjectName(m.name);
      tasks.push({ id: m.full, label: `${desired} (${m.full})`, run: async () => { await createOne(m.full, m.name, desired); } });
    }
    if (tasks.length === 0) { toast.push('error', 'Select at least one repository.');
      return; }
    setBulkBusy(true);
    setBulkSummary(null);
    const summary = await runBulk(tasks.map((t) => t.id), tasks);
    setBulkSummary({ ...summary, action: deployAfterCreate ? 'Create + deploy' : 'Create' });
    setBulkBusy(false);
    if (summary.failed === 0) toast.push('success', `Created ${summary.succeeded} project(s)`);
    else toast.push('error', `Bulk: ${summary.succeeded} succeeded, ${summary.failed} failed`);
  }

  return (
    <section aria-labelledby="add-project-title">
      <h1 id="add-project-title">Add / bulk import projects</h1>

      <div className="scope-banner" role="note">
        Scope: <strong>{profile.scope}</strong> · Tier: <strong>{profile.tier}</strong> · Team: <strong>{profile.teamName ?? 'Personal'}</strong>
        {isHobby ? <> · Free tier cannot connect Git repositories owned by an organization. Use a personal GitHub repo or upgrade.</> : null}
      </div>

      <div className="segmented" role="tablist" aria-label="Project source">
        <button type="button" role="tab" aria-selected={mode === 'github'} className={mode === 'github' ? 'seg-active' : ''} onClick={() => setMode('github')}>From GitHub (bulk)</button>
        <button type="button" role="tab" aria-selected={mode === 'blank'} className={mode === 'blank' ? 'seg-active' : ''} onClick={() => setMode('blank')}>Blank project</button>
      </div>

      <div className="form-panel anim-panel">
        {mode === 'blank' ? (
          <>
            <label className="field">
              <span className="field-label">Project name (auto-sanitized)</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="My App!" autoComplete="off" spellCheck={false} />
            </label>
            <p className="muted small">Will be saved as: <span className="mono">{sanitizedPreview}</span></p>
          </>
        ) : null}

        <div className="form-row">
          <label className="field grow">
            <span className="field-label">Framework preset (all)</span>
            <select className="input" value={framework ?? ''} onChange={(e) => setFramework(e.target.value === '' ? null : e.target.value)}>
              {FRAMEWORKS.map((fw) => <option key={fw ?? 'none'} value={fw ?? ''}>{fw ?? 'Auto-detect (recommended)'}</option>)}
            </select>
          </label>
          <label className="field grow">
            <span className="field-label">Root directory (optional, all)</span>
            <input className="input" value={rootDirectory} onChange={(e) => setRootDirectory(e.target.value)} placeholder="apps/web" autoComplete="off" spellCheck={false} />
          </label>
        </div>

        <div className="form-row">
          <label className="field grow">
            <span className="field-label">Name clash handling</span>
            <select className="input" value={suffixMode} onChange={(e) => setSuffixMode(e.target.value as SuffixMode)}>
              <option value="numbering">Auto numbering (-2, -3...)</option>
              <option value="random">Random suffix (-xxxx)</option>
              <option value="none">No suffix (fail on clash)</option>
            </select>
          </label>
          <label className="check bulk-deploy-check">
            <input type="checkbox" checked={deployAfterCreate} onChange={(e) => setDeployAfterCreate(e.target.checked)} />
            Deploy production right after create
          </label>
        </div>

        {mode === 'github' ? (
          <fieldset className="git-picker">
            <legend>GitHub repositories (pick one or many)</legend>
            <p className="muted small">All public repos lists every public repo for the username (paginated). Connected to Vercel lists only repos the Vercel GitHub App can access (Vercel returns first results only; use search to narrow). Names are auto-lowercased and de-duplicated. Free tier cannot connect organization-owned repositories.</p>
            {gitLoading ? <p className="muted">Loading...</p> : null}
            {gitError ? <p className="form-error" role="alert">{gitError}</p> : null}

            <div className="segmented" role="tablist" aria-label="Repository source">
              <button type="button" role="tab" aria-selected={repoSource === 'public'} className={repoSource === 'public' ? 'seg-active' : ''} onClick={() => { setRepoSource('public'); setSelected(new Set()); }}>All public repos</button>
              <button type="button" role="tab" aria-selected={repoSource === 'connected'} className={repoSource === 'connected' ? 'seg-active' : ''} onClick={() => { setRepoSource('connected'); setSelected(new Set()); }}>Connected to Vercel</button>
            </div>
            {repoSource === 'public' ? (
              <label className="field">
                <span className="field-label">GitHub username (public repos)</span>
                <input className="input" value={ghUsername} onChange={(e) => { setGhUsername(e.target.value); setSelected(new Set()); }} placeholder="your-github-username" autoComplete="off" spellCheck={false} />
              </label>
            ) : (
              <p className="muted small">Connected view is limited by Vercel (first results only; use search to narrow, or switch to All public repos to see every public repo).</p>
            )}
            <label className="field">
              <span className="field-label">Sort repositories</span>
              <select className="input" value={sortBy} onChange={(e) => setSortBy(e.target.value as RepoSort)}>
                <option value="title-asc">Title (A to Z)</option>
                <option value="title-desc">Title (Z to A)</option>
                <option value="updated-desc">Last updated (newest first)</option>
                <option value="updated-asc">Last updated (oldest first)</option>
              </select>
            </label>
            {repoSource === 'connected' && namespaces.length > 0 ? (
              <label className="field">
                <span className="field-label">GitHub account / namespace</span>
                <select className="input" value={namespaceId} onChange={(e) => { setNamespaceId(e.target.value); setSelected(new Set()); }}>
                  {namespaces.map((ns) => <option key={String(ns.id)} value={String(ns.id)}>{ns.name}</option>)}
                </select>
              </label>
            ) : (repoSource === 'connected' && !gitLoading && !gitError ? <p className="muted">No connected GitHub namespaces found. Connect GitHub in Vercel first.</p> : null)}

            <div className="toolbar">
              <label className="field grow">
                <span className="field-label">Search repositories</span>
                <input className="input" value={repoQuery} onChange={(e) => setRepoQuery(e.target.value)} placeholder="Filter" autoComplete="off" spellCheck={false} />
              </label>
              <label className="check">
                <input type="checkbox" checked={allReposSelected} onChange={toggleAllRepos} aria-label="Select all visible repositories" />
                Select all
              </label>
            </div>

            <p className="muted small" aria-live="polite">{selected.size + manualList.length} selected to import</p>

            <ul className="repo-list" aria-label="Repositories">
              {displayRepos.map((repo, index) => {
                const full = repoFullName(repo);
                const active = selected.has(full);
                const preview = previewMap.get(full);
                return (
                  <li key={full} className="anim-card" style={{ animationDelay: `${Math.min(index * 30, 240)}ms` }}>
                    <label className="repo-item repo-check">
                      <input type="checkbox" checked={active} onChange={() => toggleRepo(full)} aria-label={`Select ${full} to import`} />
                      <span className="repo-main">
                        <span className="mono">{full}</span>
                        <span className="muted small">{repo.private ? 'private' : 'public'}{repo.defaultBranch ? ` · ${repo.defaultBranch}` : ''}{repoUpdatedMs(repo) ? ` · updated ${new Date(repoUpdatedMs(repo)).toLocaleDateString()}` : ''}{preview ? ` · will become "${preview}"` : ''}</span>
                      </span>
                    </label>
                  </li>
                );
              })}
              {!gitLoading && displayRepos.length === 0 ? <li className="muted">No repositories found. Try another username or clear the filter.</li> : null}
            </ul>

            <p className="muted small" aria-live="polite">Showing {displayRepos.length} of {repos.length} loaded{repoSource === 'public' ? ' public' : ''} repositor{repos.length === 1 ? 'y' : 'ies'}</p>
            {repoSource === 'public' && ghHasMore ? (
              <button type="button" className="btn btn-secondary" disabled={gitLoading} onClick={loadMorePublic}>{gitLoading ? 'Loading...' : 'Load more public repos'}</button>
            ) : null}
            <div className="manual-add">
              <label className="field grow">
                <span className="field-label">Or paste a GitHub repo (owner/name or URL)</span>
                <input className="input" value={manual} onChange={(e) => setManual(e.target.value)} placeholder="owner/my-repo" autoComplete="off" spellCheck={false} />
              </label>
              <button type="button" className="btn btn-secondary" onClick={addManual}>Add to bulk list</button>
            </div>
            {manualList.length > 0 ? (
              <ul className="chip-list" aria-label="Manually added repositories">
                {manualList.map((m) => (
                  <li key={m.full} className="chip-row">
                    <span className="mono">{m.full}</span>
                    <span className="muted small">becomes "{previewMap.get(m.full) ?? sanitizeProjectName(m.name)}"</span>
                    <button type="button" className="btn btn-ghost btn-danger-text btn-chip-remove" onClick={() => removeManual(m.full)} aria-label={`Remove ${m.full}`}>Remove</button>
                  </li>
                ))}
              </ul>
            ) : null}
          </fieldset>
        ) : null}

        {bulkSummary ? (
          <div className="panel bulk-result" role="status" aria-label="Bulk import result">
            <h2>{bulkSummary.action} result: {bulkSummary.succeeded} succeeded, {bulkSummary.failed} failed</h2>
            <ul className="bulk-result-list">
              {bulkSummary.results.map((r) => (
                <li key={r.id} className={r.ok ? 'bulk-ok' : 'bulk-fail'}><span className="mono">{r.label}</span> <span className="muted">{r.message}</span></li>
              ))}
            </ul>
            <button type="button" className="btn btn-ghost" onClick={() => setBulkSummary(null)}>Dismiss</button>
          </div>
        ) : null}

        <div className="row-actions wrap">
          {mode === 'github' ? (
            <button type="button" className="btn btn-primary" disabled={bulkBusy || (selected.size + manualList.length) === 0} onClick={handleBulkCreate}>
              {bulkBusy ? 'Importing...' : `Create + deploy ${selected.size + manualList.length} selected`}
            </button>
          ) : (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={handleCreateSingle}>{busy ? 'Creating...' : 'Create project'}</button>
          )}
        </div>
      </div>
    </section>
  );
}

function repoFullName(repo: GitRepo): string {
  if (repo.slug) return repo.slug;
  const owner = repo.owner ?? repo.namespace;
  if (owner) return `${owner}/${repo.name}`;
  return repo.name;
}
