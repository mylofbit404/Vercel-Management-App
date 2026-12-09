import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from './env.mjs';

export const SESSION_COOKIE = 'vma_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 8;

export const APP_ROLES = ['admin', 'operator', 'viewer'];

let ephemeralSecret = null;

export function sessionSecret() {
  const configured = env('SESSION_SECRET');
  if (configured && configured.length >= 16) return configured;
  if (!ephemeralSecret) ephemeralSecret = randomBytes(32).toString('hex');
  return ephemeralSecret;
}

function normalizeRole(role) {
  const value = String(role ?? '').toLowerCase();
  return APP_ROLES.includes(value) ? value : 'admin';
}

function parseAppUsers() {
  const raw = env('APP_USERS');
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const users = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue;
      const username = typeof entry.username === 'string' ? entry.username.trim() : '';
      const password = typeof entry.password === 'string' ? entry.password : '';
      if (!username || !password) continue;
      users.push({ username, password, role: normalizeRole(entry.role) });
    }
    return users;
  } catch {
    return [];
  }
}

export function appUsers() {
  const fromList = parseAppUsers();
  if (fromList.length > 0) return fromList;
  const username = env('APP_USERNAME');
  const password = env('APP_PASSWORD');
  if (!username || !password) return [];
  return [{ username: username.trim(), password, role: normalizeRole(env('APP_ROLE')) }];
}

export function appConfigured() {
  return appUsers().length > 0;
}

export function safeEqual(a, b) {
  const aBuf = Buffer.from(String(a));
  const bBuf = Buffer.from(String(b));
  const max = Math.max(aBuf.length, bBuf.length);
  const aPadded = Buffer.concat([aBuf, Buffer.alloc(max - aBuf.length)]);
  const bPadded = Buffer.concat([bBuf, Buffer.alloc(max - bBuf.length)]);
  return timingSafeEqual(aPadded, bPadded) && aBuf.length === bBuf.length;
}

export function verifyCredentials(username, password) {
  const users = appUsers();
  let match = null;
  for (const user of users) {
    const userOk = safeEqual(username, user.username);
    const passOk = safeEqual(password, user.password);
    if (userOk && passOk) match = user;
  }
  return match;
}

function b64url(input) {
  return Buffer.from(input).toString('base64url');
}

function sign(payload, secret) {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

export function issueSession(subject, role = 'admin') {
  const secret = sessionSecret();
  const body = b64url(JSON.stringify({ sub: subject, role: normalizeRole(role), exp: Date.now() + SESSION_TTL_MS, nonce: randomBytes(8).toString('hex') }));
  return `${body}.${sign(body, secret)}`;
}

export function verifySession(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, signature] = parts;
  const secret = sessionSecret();
  const expected = sign(body, secret);
  if (!safeEqual(signature, expected)) return null;
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
  return { ...parsed, role: normalizeRole(parsed.role) };
}

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

export function serializeCookie(name, value, { maxAgeMs, secure }) {
  const segments = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${Math.floor(maxAgeMs / 1000)}`
  ];
  if (secure) segments.push('Secure');
  return segments.join('; ');
}

export function clearCookie(name, secure) {
  const segments = [`${name}=`, 'Path=/', 'HttpOnly', 'SameSite=Strict', 'Max-Age=0'];
  if (secure) segments.push('Secure');
  return segments.join('; ');
}

const loginAttempts = new Map();
const LOGIN_WINDOW_MS = 1000 * 60 * 15;
const LOGIN_MAX = 8;

export function loginRateLimited(key) {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt < now) {
    loginAttempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > LOGIN_MAX;
}

export function clearLoginAttempts(key) {
  loginAttempts.delete(key);
}

export function securityHeaders(isHttps) {
  const headers = {
    'Content-Security-Policy': [
      "default-src 'self'",
      "img-src 'self' data:",
      "style-src 'self' 'unsafe-inline'",
      "script-src 'self'",
      "connect-src 'self'",
      "font-src 'self'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "object-src 'none'"
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Permitted-Cross-Domain-Policies': 'none'
  };
  if (isHttps) headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  return headers;
}
