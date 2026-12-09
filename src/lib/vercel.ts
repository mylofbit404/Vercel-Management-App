import { vercelFetch } from './api';
import type {
  DeploymentEvent,
  GitNamespace,
  GitRepo,
  VercelDeployment,
  VercelDomain,
  VercelProject,
  VercelTeam,
  VercelUser
} from './types';

export interface ProjectsPage {
  projects: VercelProject[];
  pagination?: { count: number; next: number | null; prev?: number | null };
}

export async function getUser(token: string): Promise<VercelUser> {
  const data = await vercelFetch<{ user: VercelUser }>({ token, path: '/v2/user' });
  return data.user;
}

export async function listTeams(token: string): Promise<VercelTeam[]> {
  const data = await vercelFetch<{ teams: VercelTeam[] }>({ token, path: '/v2/teams', query: { limit: 100 } });
  return data.teams ?? [];
}

export async function getTeam(token: string, teamId: string): Promise<VercelTeam> {
  return vercelFetch<VercelTeam>({ token, path: `/v2/teams/${encodeURIComponent(teamId)}` });
}

export async function listTeamMembers(token: string, teamId: string): Promise<unknown[]> {
  const data = await vercelFetch<{ members?: unknown[] }>({
    token,
    path: `/v3/teams/${encodeURIComponent(teamId)}/members`,
    query: { limit: 100 }
  });
  return data.members ?? [];
}

export async function listProjects(
  token: string,
  teamId?: string,
  options: { limit?: number; search?: string; until?: number } = {}
): Promise<ProjectsPage> {
  const query: Record<string, string | number | boolean | undefined> = { limit: options.limit ?? 100 };
  if (options.search) query['search'] = options.search;
  if (options.until !== undefined) query['until'] = options.until;
  return vercelFetch<ProjectsPage>({ token, path: '/v10/projects', query, teamId });
}

export async function getProject(token: string, idOrName: string, teamId?: string): Promise<VercelProject> {
  return vercelFetch<VercelProject>({ token, path: `/v9/projects/${encodeURIComponent(idOrName)}`, teamId });
}

export async function createProject(
  token: string,
  body: Record<string, unknown>,
  teamId?: string
): Promise<VercelProject> {
  return vercelFetch<VercelProject>({ token, method: 'POST', path: '/v11/projects', body, teamId });
}

export async function updateProject(
  token: string,
  idOrName: string,
  body: Record<string, unknown>,
  teamId?: string
): Promise<VercelProject> {
  return vercelFetch<VercelProject>({ token, method: 'PATCH', path: `/v9/projects/${encodeURIComponent(idOrName)}`, body, teamId });
}

export async function deleteProject(token: string, idOrName: string, teamId?: string): Promise<void> {
  await vercelFetch<unknown>({ token, method: 'DELETE', path: `/v9/projects/${encodeURIComponent(idOrName)}`, teamId });
}

export async function pauseProject(token: string, projectId: string, teamId?: string): Promise<void> {
  await vercelFetch<unknown>({ token, method: 'POST', path: `/v1/projects/${encodeURIComponent(projectId)}/pause`, teamId });
}

export async function unpauseProject(token: string, projectId: string, teamId?: string): Promise<void> {
  await vercelFetch<unknown>({ token, method: 'POST', path: `/v1/projects/${encodeURIComponent(projectId)}/unpause`, teamId });
}

export async function listDeployments(
  token: string,
  options: { projectId?: string; teamId?: string; limit?: number; state?: string; target?: string } = {}
): Promise<{ deployments: VercelDeployment[]; pagination?: unknown }> {
  const query: Record<string, string | number | boolean | undefined> = { limit: options.limit ?? 20 };
  if (options.projectId) query['projectId'] = options.projectId;
  if (options.state) query['state'] = options.state;
  if (options.target) query['target'] = options.target;
  return vercelFetch({ token, path: '/v7/deployments', query, teamId: options.teamId });
}

export async function getDeployment(token: string, idOrUrl: string, teamId?: string): Promise<VercelDeployment> {
  return vercelFetch<VercelDeployment>({ token, path: `/v13/deployments/${encodeURIComponent(idOrUrl)}`, teamId });
}

export async function createDeployment(token: string, body: Record<string, unknown>, teamId?: string): Promise<VercelDeployment> {
  return vercelFetch<VercelDeployment>({ token, method: 'POST', path: '/v13/deployments', body, teamId });
}

export async function removeDeployment(token: string, id: string, teamId?: string): Promise<void> {
  await vercelFetch<unknown>({ token, method: 'DELETE', path: `/v13/deployments/${encodeURIComponent(id)}`, teamId });
}

export async function listProjectDomains(token: string, idOrName: string, teamId?: string): Promise<VercelDomain[]> {
  const data = await vercelFetch<{ domains: VercelDomain[] }>({
    token,
    path: `/v9/projects/${encodeURIComponent(idOrName)}/domains`,
    teamId
  });
  return data.domains ?? [];
}

export async function listGitNamespaces(token: string, provider: string, _teamId?: string): Promise<GitNamespace[]> {
  const data = await vercelFetch<unknown>({
    token,
    path: '/v1/integrations/git-namespaces',
    query: { provider }
  });
  if (Array.isArray(data)) return data as GitNamespace[];
  const record = data as { namespaces?: GitNamespace[] };
  return record.namespaces ?? [];
}

export async function searchRepos(
  token: string,
  params: { provider: string; namespaceId?: string; query?: string; installationId?: string },
  teamId?: string
): Promise<GitRepo[]> {
  const query: Record<string, string | number | boolean | undefined> = { provider: params.provider };
  if (params.namespaceId !== undefined) query['namespaceId'] = params.namespaceId;
  if (params.query) query['query'] = params.query;
  if (params.installationId) query['installationId'] = params.installationId;
  const data = await vercelFetch<unknown>({ token, path: '/v1/integrations/search-repo', query, teamId });
  if (data && typeof data === 'object' && Array.isArray((data as { repos?: GitRepo[] }).repos)) {
    return (data as { repos: GitRepo[] }).repos;
  }
  return [];
}

/** Build logs (events) for a deployment. GET /v3/deployments/{idOrUrl}/events */
export async function getDeploymentEvents(
  token: string,
  idOrUrl: string,
  teamId?: string,
  limit = 500
): Promise<DeploymentEvent[]> {
  const data = await vercelFetch<unknown>({
    token,
    path: `/v3/deployments/${encodeURIComponent(idOrUrl)}/events`,
    query: { limit, direction: 'forward' },
    teamId
  });
  if (Array.isArray(data)) return data as DeploymentEvent[];
  if (data && typeof data === 'object' && Array.isArray((data as { events?: DeploymentEvent[] }).events)) {
    return (data as { events: DeploymentEvent[] }).events;
  }
  return [];
}

/** Runtime logs for a deployment (best-effort; empty on unsupported plans/scopes). */
export async function getRuntimeLogs(
  token: string,
  projectId: string,
  deploymentId: string,
  teamId?: string
): Promise<DeploymentEvent[]> {
  try {
    const data = await vercelFetch<unknown>({
      token,
      path: `/v1/projects/${encodeURIComponent(projectId)}/deployments/${encodeURIComponent(deploymentId)}/runtime-logs`,
      query: { limit: 200 },
      teamId
    });
    if (Array.isArray(data)) return data as DeploymentEvent[];
    if (data && typeof data === 'object') {
      const arr = (data as { logs?: DeploymentEvent[]; events?: DeploymentEvent[] }).logs
        ?? (data as { logs?: DeploymentEvent[]; events?: DeploymentEvent[] }).events;
      return Array.isArray(arr) ? arr : [];
    }
  } catch {
    return [];
  }
  return [];
}

export async function listProjectEnv(token: string, idOrName: string, teamId?: string): Promise<unknown[]> {
  const data = await vercelFetch<{ envs?: unknown[] }>({
    token,
    path: `/v10/projects/${encodeURIComponent(idOrName)}/env`,
    teamId
  });
  return data.envs ?? [];
}

/** Build a valid gitSource from a project link (repoId coerced to number when numeric). */
export function deploymentGitSource(link: VercelProject['link']): Record<string, unknown> | undefined {
  if (!link || link.repoId === undefined) return undefined;
  const repoIdNum = typeof link.repoId === 'number' ? link.repoId : Number(link.repoId);
  const gitSource: Record<string, unknown> = {
    type: link.type === 'github-limited' ? 'github' : (link.type ?? 'github'),
    ref: typeof link.productionBranch === 'string' ? link.productionBranch : 'main'
  };
  if (Number.isFinite(repoIdNum) && String(repoIdNum) !== 'NaN') gitSource['repoId'] = repoIdNum;
  else if (typeof link.repoId === 'string') gitSource['repoId'] = link.repoId;
  return gitSource;
}
