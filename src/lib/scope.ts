import { isApiError } from './api';
import {
  getTeam,
  getUser,
  listProjects,
  listTeams
} from './vercel';
import type {
  AccountProfile,
  Capabilities,
  Plan,
  Tier,
  TokenScope,
  VercelTeam,
  VercelUser
} from './types';

export function resolvePlan(raw: unknown): Plan {
  if (typeof raw !== 'string') return 'unknown';
  const value = raw.toLowerCase();
  if (value === 'hobby' || value === 'free') return 'hobby';
  if (value === 'pro') return 'pro';
  if (value === 'enterprise') return 'enterprise';
  return 'unknown';
}

export function planToTier(plan: Plan): Tier {
  if (plan === 'hobby') return 'free';
  if (plan === 'pro' || plan === 'enterprise') return 'paid';
  return 'unknown';
}

export function tierLabel(tier: Tier): string {
  if (tier === 'free') return 'Free tier';
  if (tier === 'paid') return 'Paid tier';
  return 'Tier not available';
}

export function planLabel(plan: Plan): string {
  if (plan === 'hobby') return 'Hobby';
  if (plan === 'pro') return 'Pro';
  if (plan === 'enterprise') return 'Enterprise';
  return 'not available';
}

export function scopeLabel(scope: TokenScope): string {
  if (scope === 'full-account') return 'Full account';
  if (scope === 'team') return 'Team scope';
  if (scope === 'project') return 'Project scope';
  return 'Scope not detected';
}

function planFromUnknown(value: unknown): Plan {
  if (value && typeof value === 'object') {
    const plan = (value as { plan?: unknown }).plan;
    return resolvePlan(plan);
  }
  return 'unknown';
}

function readTeamPlan(team: VercelTeam): Plan {
  return planFromUnknown(team.billing);
}

function readUserPlan(user: VercelUser): Plan {
  return planFromUnknown(user.billing);
}

async function safe<T>(promise: Promise<T>): Promise<{ ok: true; value: T } | { ok: false; status: number }> {
  try {
    return { ok: true, value: await promise };
  } catch (error) {
    return { ok: false, status: isApiError(error) ? error.status : -1 };
  }
}

export async function probeAccount(token: string, label: string, id: string): Promise<AccountProfile> {
  const notes: string[] = [];

  const userResult = await safe(getUser(token));
  const canReadUser = userResult.ok;
  const user = userResult.ok ? userResult.value : undefined;

  const teamsResult = await safe(listTeams(token));
  const canListTeams = teamsResult.ok;
  const teams = teamsResult.ok ? teamsResult.value : [];

  let teamId: string | undefined;
  let teamName: string | undefined;
  let teamSlug: string | undefined;
  let plan: Plan = 'unknown';
  let canReadTeam = false;

  if (user?.defaultTeamId) teamId = user.defaultTeamId;
  if (!teamId && teams[0]) teamId = teams[0].id;

  if (teamId) {
    const teamResult = await safe(getTeam(token, teamId));
    if (teamResult.ok) {
      canReadTeam = true;
      teamName = teamResult.value.name;
      teamSlug = teamResult.value.slug;
      plan = readTeamPlan(teamResult.value);
    }
  }

  if (plan === 'unknown' && canListTeams && teams.length > 0) {
    const first = teams.find((team) => team.id === teamId) ?? teams[0];
    if (first) {
      plan = readTeamPlan(first);
      teamName = teamName ?? first.name;
      teamSlug = teamSlug ?? first.slug;
    }
  }

  if (plan === 'unknown' && user) plan = readUserPlan(user);
  if (plan === 'unknown' && canReadTeam && teamId) {
    const teamResult = await safe(getTeam(token, teamId));
    if (teamResult.ok) plan = readTeamPlan(teamResult.value);
  }

  const projectsResult = await safe(listProjects(token, teamId, { limit: 100 }));
  const projects = projectsResult.ok ? projectsResult.value.projects ?? [] : [];
  const canListProjects = projectsResult.ok;

  let scope: TokenScope = 'unknown';
  let projectId: string | undefined;
  let projectName: string | undefined;

  const userBlocked = !canReadUser;
  const teamsBlocked = !canListTeams;

  if (canReadUser && canListTeams) {
    scope = 'full-account';
  } else if (teamsBlocked && canReadTeam) {
    scope = 'team';
  } else if (teamsBlocked && userBlocked) {
    if (canListProjects && projects.length === 1 && projects[0]) {
      scope = 'project';
      projectId = projects[0].id;
      projectName = projects[0].name;
      teamId = teamId ?? projects[0].accountId;
    } else if (canListProjects) {
      scope = 'team';
    }
  }

  if (scope === 'project') {
    notes.push('Project-scoped token: only this project is readable and writable. Team-level and user-level resources are denied.');
  } else if (scope === 'team') {
    notes.push('Team-scoped token: read and write resources in this team. User-level resources are denied.');
  } else if (scope === 'full-account') {
    notes.push('Full-account token: your personal account plus every team you belong to.');
  }

  const tier = planToTier(plan);
  if (tier === 'free') notes.push('Free tier (Hobby): 1 seat, no org-owned Git repos, no RBAC, usage caps, non-commercial fair use.');
  if (tier === 'paid') notes.push('Paid tier: team collaboration, org Git repos, higher limits; Pro adds RBAC.');

  const capabilities: Capabilities = {
    canReadUser,
    canListTeams,
    canReadTeam,
    canCreateProjects: scope !== 'project' && canListProjects,
    canUpdateProjects: canListProjects,
    canDeleteProjects: scope !== 'project' ? canListProjects : true,
    canDeploy: canListProjects,
    canReadBilling: canReadTeam || canReadUser,
    canManageTeam: scope === 'full-account' || scope === 'team',
    canManageDomains: canListProjects,
    canManageEnv: canListProjects,
    canMintTokens: scope === 'full-account' || scope === 'team',
    notes
  };

  const profile: AccountProfile = {
    id,
    label,
    scope,
    tier,
    plan,
    capabilities,
    lastVerifiedAt: Date.now()
  };
  if (teamId !== undefined) profile.teamId = teamId;
  if (teamName !== undefined) profile.teamName = teamName;
  if (teamSlug !== undefined) profile.teamSlug = teamSlug;
  if (user?.id !== undefined) profile.userId = user.id;
  if (typeof user?.name === 'string') profile.userName = user.name;
  if (typeof user?.username === 'string' && profile.userName === undefined) profile.userName = user.username;
  if (typeof user?.email === 'string') profile.userEmail = user.email;
  if (projectId !== undefined) profile.projectId = projectId;
  if (projectName !== undefined) profile.projectName = projectName;

  return profile;
}
