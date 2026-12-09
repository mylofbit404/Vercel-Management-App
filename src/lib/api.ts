import type { ApiError, RateLimit } from './types';
import { csrfHeader } from './session';

export class VercelApiError extends Error {
  status: number;
  code?: string;
  rateLimit?: RateLimit;

  constructor(status: number, message: string, code?: string, rateLimit?: RateLimit) {
    super(message);
    this.name = 'VercelApiError';
    this.status = status;
    if (code !== undefined) this.code = code;
    if (rateLimit !== undefined) this.rateLimit = rateLimit;
  }
}

export interface VercelRequest {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' | undefined;
  path: string;
  query?: Record<string, string | number | boolean | undefined> | undefined;
  body?: unknown | undefined;
  token: string;
  teamId?: string | undefined;
  signal?: AbortSignal | undefined;
}

let lastRateLimit: RateLimit = {};

export function getLastRateLimit(): RateLimit {
  return lastRateLimit;
}

const NO_TEAM_PARAM = new Set<string>([
  '/v2/user',
  '/v1/user',
  '/v1/auth',
  '/v1/events/types',
  '/v1/integrations/git-namespaces',
  '/v2/teams',
  '/scim'
]);

function supportsTeamParam(pathname: string): boolean {
  return !NO_TEAM_PARAM.has(pathname);
}

function buildPath(path: string, query: VercelRequest['query'], teamId?: string): string {
  if (!path.startsWith('/')) throw new Error('path must start with /');
  const [pathnameRaw, existingQuery] = path.split('?');
  const pathname = pathnameRaw ?? path;
  const params = new URLSearchParams(existingQuery ?? '');
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params.set(key, String(value));
    }
  }
  if (teamId && supportsTeamParam(pathname)) params.set('teamId', teamId);
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

export async function vercelFetch<T>(request: VercelRequest): Promise<T> {
  const { method = 'GET', path, query, body, token, teamId, signal } = request;

  const target = buildPath(path, query, teamId);
  const headers: Record<string, string> = {
    'X-Vercel-Token': token,
    ...csrfHeader()
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const init: RequestInit = { method, headers, credentials: 'same-origin' };
  if (body !== undefined) init.body = JSON.stringify(body);
  if (signal) init.signal = signal;

  let response: Response;
  try {
    response = await fetch(`/api/vercel${target}`, init);
  } catch (error) {
    throw new VercelApiError(0, error instanceof Error ? error.message : 'Network error');
  }

  lastRateLimit = readRateLimit(response);

  const text = await response.text();
  const data: unknown = text ? safeJson(text) : null;

  if (!response.ok) {
    const apiError = extractError(data);
    throw new VercelApiError(
      response.status,
      apiError.message,
      apiError.code,
      lastRateLimit
    );
  }

  return data as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function extractError(data: unknown): { code?: string; message: string } {
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>;
    const err = record['error'];
    if (err && typeof err === 'object') {
      const e = err as Record<string, unknown>;
      const message = typeof e['message'] === 'string' ? e['message'] : 'Request failed';
      const code = typeof e['code'] === 'string' ? e['code'] : undefined;
      return code !== undefined ? { code, message } : { message };
    }
    if (typeof record['message'] === 'string') return { message: record['message'] };
  }
  return { message: 'Request failed' };
}

function readRateLimit(response: Response): RateLimit {
  const limit = numberHeader(response, 'x-ratelimit-limit');
  const remaining = numberHeader(response, 'x-ratelimit-remaining');
  const reset = numberHeader(response, 'x-ratelimit-reset');
  const retryAfter = numberHeader(response, 'retry-after');
  const rateLimit: RateLimit = {};
  if (limit !== undefined) rateLimit.limit = limit;
  if (remaining !== undefined) rateLimit.remaining = remaining;
  if (reset !== undefined) rateLimit.reset = reset;
  if (retryAfter !== undefined) rateLimit.retryAfter = retryAfter;
  return rateLimit;
}

function numberHeader(response: Response, name: string): number | undefined {
  const value = response.headers.get(name);
  if (value === null) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function isApiError(error: unknown): error is VercelApiError {
  return error instanceof VercelApiError;
}

export function apiErrorInfo(error: unknown): ApiError {
  if (isApiError(error)) {
    const info: ApiError = { status: error.status, message: error.message };
    if (error.code !== undefined) info.code = error.code;
    return info;
  }
  if (error instanceof Error) return { status: -1, message: error.message };
  return { status: -1, message: 'Unknown error' };
}
