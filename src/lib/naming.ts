export type SuffixMode = 'numbering' | 'random' | 'none';

const MAX_LEN = 100;

function randomSuffix(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < 4; i += 1) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

/**
 * Convert any repo / title string into a valid Vercel project name:
 * lowercase, letters/digits/._- only, starts with letter or digit,
 * collapsed separators, no leading/trailing separator, max 100 chars.
 * Never returns an empty string.
 */
export function sanitizeProjectName(raw: string): string {
  let s = raw.trim().toLowerCase();
  // strip common git suffix / url noise
  s = s.replace(/\.git$/i, '');
  s = s.replace(/^https?:\/\/(www\.)?[^/]+\//i, '');
  s = s.replace(/[^a-z0-9._-]+/g, '-');
  s = s.replace(/\.{2,}/g, '.');
  s = s.replace(/-{2,}/g, '-');
  s = s.replace(/^[^a-z0-9]+/, '');
  s = s.replace(/[^a-z0-9]+$/, '');
  if (!s) s = 'project';
  if (!/^[a-z0-9]/.test(s)) s = `p-${s}`;
  if (s.length > MAX_LEN) s = s.slice(0, MAX_LEN).replace(/[^a-z0-9]+$/, '');
  if (!s) s = 'project';
  return s;
}

function withSuffix(base: string, suffix: string): string {
  const tail = suffix ? `-${suffix}` : '';
  const maxBase = MAX_LEN - tail.length;
  const trimmed = base.slice(0, maxBase).replace(/[^a-z0-9]+$/, '') || 'project';
  return `${trimmed}${tail}`;
}

/**
 * Return a sanitized name not present in `existing` (case-insensitive).
 * - numbering: base, base-2, base-3, ...
 * - random: base, base-xxxx (retry), ...
 * - none: sanitized once (may collide; caller handles Vercel 409)
 */
export function uniqueProjectName(raw: string, existing: Iterable<string>, mode: SuffixMode = 'numbering'): string {
  const base = sanitizeProjectName(raw);
  const taken = new Set([...existing].map((n) => n.toLowerCase()));
  if (!taken.has(base)) return base;
  if (mode === 'none') return base;
  if (mode === 'random') {
    for (let i = 0; i < 20; i += 1) {
      const cand = withSuffix(base, randomSuffix());
      if (!taken.has(cand)) return cand;
    }
    return withSuffix(base, randomSuffix() + randomSuffix());
  }
  let n = 2;
  while (true) {
    const cand = withSuffix(base, String(n));
    if (!taken.has(cand)) return cand;
    n += 1;
  }
}

/** Suggest the next free numbered name after a taken one (retry helper after a 409). */
export function nextNumberedName(name: string): string {
  const clean = sanitizeProjectName(name);
  const m = clean.match(/^(.*?)-(\d+)$/);
  if (m && m[1]) return withSuffix(m[1], String(Number(m[2]) + 1));
  return withSuffix(clean, '2');
}
