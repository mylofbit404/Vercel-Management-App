export type AppRole = 'admin' | 'operator' | 'viewer';

export type TokenScope = 'full-account' | 'team' | 'project' | 'unknown';

export type Tier = 'free' | 'paid' | 'unknown';

export type Plan = 'hobby' | 'pro' | 'enterprise' | 'unknown';

export interface Capabilities {
  canReadUser: boolean;
  canListTeams: boolean;
  canReadTeam: boolean;
  canCreateProjects: boolean;
  canUpdateProjects: boolean;
  canDeleteProjects: boolean;
  canDeploy: boolean;
  canReadBilling: boolean;
  canManageTeam: boolean;
  canManageDomains: boolean;
  canManageEnv: boolean;
  canMintTokens: boolean;
  notes: string[];
}

export interface AccountProfile {
  id: string;
  label: string;
  scope: TokenScope;
  tier: Tier;
  plan: Plan;
  teamId?: string;
  teamName?: string;
  teamSlug?: string;
  userId?: string;
  userName?: string;
  userEmail?: string;
  projectId?: string;
  projectName?: string;
  capabilities: Capabilities;
  lastVerifiedAt?: number;
  lastError?: string;
}

export interface SavedAccount {
  id: string;
  label: string;
  token: string;
  scope: TokenScope;
  tier: Tier;
  plan: Plan;
  teamId?: string;
  teamName?: string;
  teamSlug?: string;
  projectId?: string;
  projectName?: string;
  lastVerifiedAt?: number;
}

export interface VercelUser {
  id: string;
  name?: string | null;
  username?: string;
  email?: string;
  defaultTeamId?: string | null;
  billing?: Record<string, unknown> | null;
  limited?: boolean;
  [key: string]: unknown;
}

export interface VercelTeam {
  id: string;
  name: string;
  slug?: string;
  limited?: boolean;
  billing?: { plan?: string } | null;
  [key: string]: unknown;
}

export interface VercelProject {
  id: string;
  name: string;
  accountId?: string;
  framework?: string | null;
  rootDirectory?: string | null;
  createdAt?: number;
  updatedAt?: number;
  paused?: boolean;
  latestDeployments?: VercelDeployment[];
  targets?: Record<string, VercelDeployment | undefined>;
  link?: {
    type?: string;
    repo?: string;
    repoId?: number | string;
    repoOwner?: string;
    org?: string;
    productionBranch?: string;
    [key: string]: unknown;
  } | null;
  alias?: string[];
  [key: string]: unknown;
}

export type DeploymentState =
  | 'QUEUED'
  | 'INITIALIZING'
  | 'BUILDING'
  | 'READY'
  | 'ERROR'
  | 'CANCELED'
  | 'UNKNOWN';

export interface VercelDeployment {
  id: string;
  uid?: string;
  name?: string;
  url?: string;
  alias?: string[];
  readyState?: string;
  state?: string;
  target?: string | null;
  createdAt?: number;
  created?: number;
  buildingAt?: number;
  ready?: number;
  readyAt?: number;
  creator?: { username?: string; email?: string } | null;
  meta?: Record<string, unknown>;
  inspectorUrl?: string;
  errorMessage?: string | null;
  projectId?: string;
  [key: string]: unknown;
}

export interface VercelDomain {
  name: string;
  projectId?: string;
  createdAt?: number;
  updatedAt?: number;
  verified?: boolean;
  verification?: { type: string; domain: string; value: string; reason?: string }[];
  redirect?: string | null;
  [key: string]: unknown;
}

export interface GitNamespace {
  id: string | number;
  name: string;
  slug?: string;
  provider?: string;
  [key: string]: unknown;
}

export interface GitRepo {
  id?: string | number;
  name: string;
  slug?: string;
  owner?: string;
  namespace?: string;
  defaultBranch?: string;
  private?: boolean;
  url?: string;
  updatedAt?: number | string;
  [key: string]: unknown;
}

export interface ApiError {
  status: number;
  code?: string;
  message: string;
}

export interface RateLimit {
  limit?: number;
  remaining?: number;
  reset?: number;
  retryAfter?: number;
}

export interface DeploymentEvent {
  id?: string;
  type?: string;
  created?: number;
  level?: string;
  text?: string;
  payload?: {
    text?: string;
    date?: number | string;
    deploymentId?: string;
    id?: string;
    serial?: string;
    statusCode?: number | string;
    info?: { name?: string; type?: string; path?: string; readyState?: string };
    [key: string]: unknown;
  };
  date?: number;
  deploymentId?: string;
  serial?: string;
  [key: string]: unknown;
}

export interface BulkItemResult {
  id: string;
  label: string;
  ok: boolean;
  message: string;
}

export interface BulkSummary {
  action: string;
  total: number;
  succeeded: number;
  failed: number;
  results: BulkItemResult[];
}
