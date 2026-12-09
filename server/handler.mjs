import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import {
  SESSION_COOKIE,
  appConfigured,
  clearCookie,
  clearLoginAttempts,
  issueSession,
  loginRateLimited,
  parseCookies,
  securityHeaders,
  serializeCookie,
  verifyCredentials,
  verifySession
} from './security.mjs';

const VERCEL_API = 'https://api.vercel.com';
const MAX_BODY_BYTES = 1024 * 1024;
const CSRF_HEADER = 'x-vma-request';
const ALLOWED_METHODS = new Set(['GET', 'POST', 'PATCH', 'PUT', 'DELETE']);
const RESPONSE_HEADER_ALLOWLIST = new Set([
  'content-type',
  'x-ratelimit-limit',
  'x-ratelimit-remaining',
  'x-ratelimit-reset',
  'retry-after',
  'link'
]);
const GITHUB_API = 'https://api.github.com';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8'
};

function jsonResponse(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }
  });
}

function isHttpsRequest(request, url) {
  const proto = request.headers.get('x-forwarded-proto');
  if (proto) return proto.split(',')[0].trim() === 'https';
  return url.protocol === 'https:';
}

function isSameOrigin(request, url) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  let originHost;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const allowed = new Set();
  allowed.add(url.host);
  const hostHeader = request.headers.get('host');
  if (hostHeader) allowed.add(hostHeader.trim());
  const forwardedHost = request.headers.get('x-forwarded-host');
  if (forwardedHost) {
    for (const part of forwardedHost.split(',')) {
      const trimmed = part.trim();
      if (trimmed) allowed.add(trimmed);
    }
  }
  return allowed.has(originHost);
}

function hasCsrfHeader(request) {
  return request.headers.get(CSRF_HEADER) === '1';
}

async function readJsonBody(request) {
  const length = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) throw new Error('payload too large');
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new Error('payload too large');
  if (!text) return {};
  return JSON.parse(text);
}

function requireAuth(request) {
  const cookies = parseCookies(request.headers.get('cookie'));
  return verifySession(cookies[SESSION_COOKIE]);
}

function sanitizeApiPath(rawPath) {
  if (typeof rawPath !== 'string' || rawPath.length === 0) return null;
  if (rawPath.length > 4096) return null;
  if (!rawPath.startsWith('/')) return null;
  if (rawPath.includes('\\') || rawPath.includes('\0')) return null;
  const [pathOnly] = rawPath.split('?');
  if (pathOnly.includes('..')) return null;
  if (/^[a-z]+:\/\//i.test(rawPath) || rawPath.startsWith('//')) return null;
  let url;
  try {
    url = new URL(rawPath, VERCEL_API);
  } catch {
    return null;
  }
  if (url.origin !== VERCEL_API) return null;
  if (!url.pathname.startsWith('/v') && url.pathname !== '/' && !url.pathname.startsWith('/scim')) return null;
  return url;
}

async function handleAuthLogin(request, isHttps) {
  if (!appConfigured()) {
    return jsonResponse(503, { error: 'Server is not configured. Set APP_USERNAME and APP_PASSWORD (`.env` locally / Vercel Environment Variables in production).' });
  }
  const clientKey = request.headers.get('x-forwarded-for') ?? 'local';
  if (loginRateLimited(clientKey)) {
    return jsonResponse(429, { error: 'Too many attempts. Try again later.' });
  }
  let body;
  try {
    body = await readJsonBody(request);
  } catch {
    return jsonResponse(400, { error: 'Invalid request.' });
  }
  const givenUser = typeof body.username === 'string' ? body.username : '';
  const givenPassword = typeof body.password === 'string' ? body.password : '';
  const matched = verifyCredentials(givenUser, givenPassword);
  if (!matched) {
    return jsonResponse(401, { error: 'Invalid credentials.' });
  }
  clearLoginAttempts(clientKey);
  const token = issueSession(matched.username, matched.role);
  const cookie = serializeCookie(SESSION_COOKIE, token, { maxAgeMs: 1000 * 60 * 60 * 8, secure: isHttps });
  return jsonResponse(200, { ok: true }, { 'Set-Cookie': cookie });
}

function handleAuthLogout(isHttps) {
  return jsonResponse(200, { ok: true }, { 'Set-Cookie': clearCookie(SESSION_COOKIE, isHttps) });
}

async function handleVercelProxy(request, url) {
  const session = requireAuth(request);
  if (!session) return jsonResponse(401, { error: { code: 'unauthorized', message: 'Not authenticated.' } });

  if (!ALLOWED_METHODS.has(request.method)) return jsonResponse(405, { error: { code: 'method_not_allowed', message: 'Method not allowed.' } });

  const vercelToken = request.headers.get('x-vercel-token');
  if (!vercelToken || vercelToken.length < 1 || vercelToken.length > 8192 || /\s/.test(vercelToken)) {
    return jsonResponse(400, { error: { code: 'invalid_token', message: 'A valid Vercel access token header is required.' } });
  }

  const rawPath = url.pathname.replace(/^\/api\/vercel/, '') + url.search;
  const target = sanitizeApiPath(rawPath);
  if (!target) return jsonResponse(400, { error: { code: 'invalid_path', message: 'Invalid API path.' } });

  const mutating = request.method !== 'GET';
  if (mutating && !hasCsrfHeader(request)) return jsonResponse(403, { error: { code: 'csrf', message: 'Missing request header.' } });
  if (mutating && !isSameOrigin(request, url)) return jsonResponse(403, { error: { code: 'origin', message: 'Origin not allowed.' } });

  const role = session.role ?? 'admin';
  if (mutating && role === 'viewer') return jsonResponse(403, { error: { code: 'rbac', message: 'Viewer role cannot modify resources.' } });
  if (mutating && role !== 'admin' && isTeamLevelMutation(request.method, target.pathname)) {
    return jsonResponse(403, { error: { code: 'rbac', message: 'Requires admin role.' } });
  }
  if (mutating && role !== 'admin' && isProjectDeletion(request.method, target.pathname)) {
    return jsonResponse(403, { error: { code: 'rbac', message: 'Requires admin role.' } });
  }

  const upstreamHeaders = new Headers();
  upstreamHeaders.set('Authorization', `Bearer ${vercelToken}`);
  upstreamHeaders.set('Accept', 'application/json');
  const contentType = request.headers.get('content-type');
  if (contentType) upstreamHeaders.set('Content-Type', contentType);

  let body;
  if (mutating && request.method !== 'DELETE') {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return jsonResponse(413, { error: { code: 'too_large', message: 'Payload too large.' } });
    body = text.length ? text : undefined;
  }

  let upstream;
  try {
    upstream = await fetch(target.toString(), { method: request.method, headers: upstreamHeaders, body });
  } catch {
    return jsonResponse(502, { error: { code: 'upstream_unreachable', message: 'Could not reach Vercel API.' } });
  }

  const responseHeaders = new Headers({ 'Cache-Control': 'no-store' });
  for (const [key, value] of upstream.headers) {
    if (RESPONSE_HEADER_ALLOWLIST.has(key.toLowerCase())) responseHeaders.set(key, value);
  }

  const responseBody = await upstream.arrayBuffer();
  const nullBodyStatus = upstream.status === 204 || upstream.status === 205 || upstream.status === 304;
  return new Response(nullBodyStatus ? null : responseBody, { status: upstream.status, headers: responseHeaders });
}

/**
 * Public GitHub repos proxy (no credentials): GET /api/github/users/{username}/repos?page=N
 * Pinned to api.github.com, session required, GET only. per_page fixed at 100.
 */
async function handleGitHubPublic(request, url) {
  const session = requireAuth(request);
  if (!session) return jsonResponse(401, { error: { code: 'unauthorized', message: 'Not authenticated.' } });
  if (request.method !== 'GET') return jsonResponse(405, { error: { code: 'method_not_allowed', message: 'Method not allowed.' } });
  const m = url.pathname.match(/^\/api\/github\/users\/([^/]+)\/repos$/);
  if (!m) return jsonResponse(404, { error: { code: 'not_found', message: 'Not found.' } });
  const username = decodeURIComponent(m[1]);
  if (!/^[A-Za-z0-9-]{1,39}$/.test(username) || username.startsWith('-') || username.endsWith('-')) {
    return jsonResponse(400, { error: { code: 'invalid_username', message: 'Invalid GitHub username.' } });
  }
  const pageRaw = Number(url.searchParams.get('page') ?? '1');
  const page = Number.isFinite(pageRaw) ? Math.min(20, Math.max(1, Math.floor(pageRaw))) : 1;
  const target = `${GITHUB_API}/users/${encodeURIComponent(username)}/repos?per_page=100&page=${page}&sort=updated&direction=desc&type=owner`;
  let upstream;
  try {
    upstream = await fetch(target, {
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'vercel-management-app'
      }
    });
  } catch {
    return jsonResponse(502, { error: { code: 'upstream_unreachable', message: 'Could not reach GitHub API.' } });
  }
  const responseHeaders = new Headers({ 'Cache-Control': 'no-store' });
  for (const [key, value] of upstream.headers) {
    if (RESPONSE_HEADER_ALLOWLIST.has(key.toLowerCase())) responseHeaders.set(key, value);
  }
  const body = await upstream.arrayBuffer();
  const nullBodyStatus = upstream.status === 204 || upstream.status === 205 || upstream.status === 304;
  return new Response(nullBodyStatus ? null : body, { status: upstream.status, headers: responseHeaders });
}

function isPublicHostname(name) {
  if (!name || name.length > 253) return false;
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(name)) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(name)) return false; // IPv4 literal
  if (name.includes(':') || name.includes('/') || name.includes('@')) return false;
  const labels = name.split('.');
  if (labels.length < 2) return false;
  if (!/^[a-z]{2,}$/i.test(labels[labels.length - 1])) return false;
  return labels.every((l) => /^(?!-)[a-z0-9-]{1,63}(?<!-)$/i.test(l));
}

/**
 * Liveness probe for a domain we already know from the Vercel API.
 * GET /api/domain-status?domain=example.com (session required).
 * 2xx/3xx (and 401/403 auth walls) = reachable; 404/5xx and network/DNS/timeout = down. Never follows to internal hosts:
 * hostname is validated public-style, https only, redirects not followed.
 */
async function handleDomainStatus(request, url) {
  const session = requireAuth(request);
  if (!session) return jsonResponse(401, { error: { code: 'unauthorized', message: 'Not authenticated.' } });
  const domain = (url.searchParams.get('domain') ?? '').trim().toLowerCase();
  if (!isPublicHostname(domain)) {
    return jsonResponse(400, { error: { code: 'invalid_domain', message: 'Invalid domain.' } });
  }
  let httpStatus = null;
  let reachable = false;
  const probeHeaders = { 'User-Agent': 'vercel-management-app-domain-check' };
  try {
    let upstream = await fetch(`https://${domain}/`, {
      method: 'HEAD',
      redirect: 'manual',
      signal: AbortSignal.timeout(6000),
      headers: probeHeaders
    });
    httpStatus = upstream.status;
    if (httpStatus === 405) {
      // Some hosts reject HEAD; retry with a lightweight GET (body discarded).
      const getRes = await fetch(`https://${domain}/`, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(6000),
        headers: { ...probeHeaders, Range: 'bytes=0-1023' }
      });
      httpStatus = getRes.status;
      try { await getRes.body?.cancel(); } catch { /* ignore */ }
    }
    // 2xx/3xx = up. 401/403 (auth wall) and 405 (method rejected = server alive) = reachable.
    // 404/410/5xx = down/died (a responding error page is NOT a live site; browser-verified).
    reachable = httpStatus < 400 || httpStatus === 401 || httpStatus === 403 || httpStatus === 405;
  } catch {
    reachable = false;
  }
  return jsonResponse(200, { domain, reachable, httpStatus, checkedAt: Date.now() });
}

function isTeamLevelMutation(method, pathname) {
  if (pathname.startsWith('/v1/auth') || pathname.startsWith('/v1/teams') || pathname.startsWith('/v2/teams')) return true;
  if (pathname.startsWith('/v1/billing')) return true;
  if (pathname === '/v1/user' && method === 'DELETE') return true;
  if (pathname.includes('/members')) return true;
  if (pathname.includes('/invites')) return true;
  return false;
}

function isProjectDeletion(method, pathname) {
  return method === 'DELETE' && pathname.startsWith('/v9/projects');
}

async function serveStatic(rootDir, url, request) {
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === '/') pathname = '/index.html';

  const rootResolved = resolve(rootDir);
  const requested = normalize(join(rootResolved, pathname));
  const inside = requested === rootResolved || requested.startsWith(rootResolved + sep);

  const headers = { ...securityHeaders(isHttpsRequest(request, url)) };

  if (inside) {
    try {
      const data = await readFile(requested);
      const type = MIME[extname(requested)] ?? 'application/octet-stream';
      const cache = pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
      return new Response(data, { status: 200, headers: { ...headers, 'Content-Type': type, 'Cache-Control': cache } });
    } catch {
      // fall through to SPA fallback
    }
  }

  if (extname(pathname) === '') {
    try {
      const html = await readFile(join(rootResolved, 'index.html'));
      return new Response(html, { status: 200, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' } });
    } catch {
      return jsonResponse(500, { error: 'App not built. Run npm run build.' });
    }
  }

  return new Response('Not found', { status: 404, headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' } });
}

export async function handleApi(request, options = {}) {
  const url = new URL(request.url);
  const isHttps = isHttpsRequest(request, url);
  const baseHeaders = securityHeaders(isHttps);
  const path = url.pathname;

  if (path.startsWith('/api/')) {
    let response;
    if (path === '/api/auth/login' && request.method === 'POST') {
      if (!hasCsrfHeader(request) || !isSameOrigin(request, url)) {
        response = jsonResponse(403, { error: 'Forbidden.' });
      } else {
        response = await handleAuthLogin(request, isHttps);
      }
    } else if (path === '/api/auth/logout' && request.method === 'POST') {
      response = handleAuthLogout(isHttps);
    } else if (path === '/api/auth/configured' && request.method === 'GET') {
      response = jsonResponse(200, { configured: appConfigured() });
    } else if (path === '/api/auth/me' && request.method === 'GET') {
      const session = requireAuth(request);
      response = session
        ? jsonResponse(200, { ok: true, role: session.role, username: session.sub })
        : jsonResponse(401, { ok: false });
    } else if (path === '/api/health' && request.method === 'GET') {
      response = jsonResponse(200, { ok: true, time: new Date().toISOString() });
    } else if (path === '/api/domain-status' && request.method === 'GET') {
      response = await handleDomainStatus(request, url);
    } else if (path.startsWith('/api/github/')) {
      response = await handleGitHubPublic(request, url);
    } else if (path.startsWith('/api/vercel/')) {
      response = await handleVercelProxy(request, url);
    } else {
      response = jsonResponse(404, { error: 'Not found.' });
    }
    for (const [key, value] of Object.entries(baseHeaders)) response.headers.set(key, value);
    return response;
  }

  if (options.staticDir) return serveStatic(options.staticDir, url, request);

  return jsonResponse(404, { error: 'Not found.' });
}

export default handleApi;
