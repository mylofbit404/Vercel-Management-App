export interface LoginResult {
  ok: boolean;
  error?: string;
  role?: AppRole;
  username?: string;
}

export type AppRole = 'admin' | 'operator' | 'viewer';

const CSRF_HEADER = 'X-VMA-Request';

export interface MeResult {
  loggedIn: boolean;
  role: AppRole;
  username?: string;
}

export async function appLogin(username: string, password: string): Promise<LoginResult> {
  try {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [CSRF_HEADER]: '1' },
      credentials: 'same-origin',
      body: JSON.stringify({ username, password })
    });
    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: data.error ?? 'Login failed' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error. Check that the server is reachable.' };
  }
}

export async function appLogout(): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { [CSRF_HEADER]: '1' },
      credentials: 'same-origin'
    });
  } catch {
    return;
  }
}

export async function appMe(): Promise<MeResult> {
  try {
    const response = await fetch('/api/auth/me', { credentials: 'same-origin' });
    if (!response.ok) return { loggedIn: false, role: 'viewer' };
    const data = (await response.json().catch(() => ({}))) as { role?: AppRole; username?: string };
    return { loggedIn: true, role: data.role ?? 'admin', username: data.username };
  } catch {
    return { loggedIn: false, role: 'viewer' };
  }
}

export function csrfHeader(): Record<string, string> {
  return { [CSRF_HEADER]: '1' };
}
