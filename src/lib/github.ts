import { csrfHeader } from './session';
import type { GitRepo } from './types';

export type RepoSort = 'title-asc' | 'title-desc' | 'updated-desc' | 'updated-asc';

export function repoUpdatedMs(repo: GitRepo): number {
  const v = repo.updatedAt;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const n = Date.parse(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

export function sortRepos(repos: readonly GitRepo[], sort: RepoSort): GitRepo[] {
  const list = [...repos];
  switch (sort) {
    case 'title-asc':
      return list.sort((a, b) => a.name.localeCompare(b.name));
    case 'title-desc':
      return list.sort((a, b) => b.name.localeCompare(a.name));
    case 'updated-asc':
      return list.sort((a, b) => repoUpdatedMs(a) - repoUpdatedMs(b));
    case 'updated-desc':
    default:
      return list.sort((a, b) => repoUpdatedMs(b) - repoUpdatedMs(a));
  }
}

interface GithubRepoRaw {
  id?: number;
  name?: string;
  full_name?: string;
  private?: boolean;
  default_branch?: string;
  html_url?: string;
  updated_at?: string;
  owner?: { login?: string };
}

export interface PublicReposPage {
  repos: GitRepo[];
  page: number;
  hasMore: boolean;
}

/**
 * One page of ALL public repos for a GitHub user via our same-origin proxy
 * (/api/github/users/{username}/repos). No GitHub token is sent.
 */
export async function listPublicReposPage(username: string, page: number): Promise<PublicReposPage> {
  const res = await fetch(`/api/github/users/${encodeURIComponent(username)}/repos?page=${page}`, {
    credentials: 'same-origin',
    headers: { ...csrfHeader() }
  });
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!res.ok) {
    const msg = data && typeof data === 'object' && 'error' in data
      ? String((data as { error?: { message?: string } }).error?.message ?? 'GitHub request failed')
      : `GitHub request failed (${res.status})`;
    throw new Error(msg);
  }
  const raw = Array.isArray(data) ? (data as GithubRepoRaw[]) : [];
  const repos: GitRepo[] = raw.map((r) => ({
    id: r.id,
    name: r.name ?? '',
    slug: r.full_name,
    owner: r.owner?.login,
    defaultBranch: r.default_branch,
    private: r.private ?? false,
    url: r.html_url,
    updatedAt: r.updated_at ? Date.parse(r.updated_at) : 0
  }));
  return { repos, page, hasMore: raw.length === 100 };
}

/** Fetch up to `maxPages` pages of public repos (100/page). */
export async function listAllPublicRepos(username: string, maxPages = 10): Promise<GitRepo[]> {
  const all: GitRepo[] = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const { repos, hasMore } = await listPublicReposPage(username, page);
    all.push(...repos);
    if (!hasMore) break;
  }
  return all;
}
