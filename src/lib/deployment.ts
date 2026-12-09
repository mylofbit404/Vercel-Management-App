import type { DeploymentState, VercelDeployment } from './types';

export function deploymentState(d: VercelDeployment): DeploymentState {
  const raw = (d.readyState ?? d.state ?? '').toUpperCase();
  switch (raw) {
    case 'QUEUED': return 'QUEUED';
    case 'INITIALIZING': return 'INITIALIZING';
    case 'BUILDING': return 'BUILDING';
    case 'READY': return 'READY';
    case 'ERROR': return 'ERROR';
    case 'CANCELED':
    case 'CANCELLED': return 'CANCELED';
    default: return 'UNKNOWN';
  }
}

export function isTerminal(state: DeploymentState): boolean {
  return state === 'READY' || state === 'ERROR' || state === 'CANCELED';
}

export function deploymentUrls(d: VercelDeployment): string[] {
  const urls = new Set<string>();
  if (d.url) urls.add(d.url.startsWith('http') ? d.url : `https://${d.url}`);
  for (const alias of d.alias ?? []) {
    urls.add(alias.startsWith('http') ? alias : `https://${alias}`);
  }
  return [...urls];
}

export function stateClass(state: DeploymentState): string {
  switch (state) {
    case 'READY': return 'state state-ready';
    case 'ERROR': return 'state state-error';
    case 'CANCELED': return 'state state-canceled';
    case 'BUILDING':
    case 'INITIALIZING':
    case 'QUEUED': return 'state state-building';
    default: return 'state state-unknown';
  }
}
