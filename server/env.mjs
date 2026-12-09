import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let loaded = false;

function parseEnv(text) {
  const out = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (!key) continue;
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    value = value.replace(/\\n/g, '\n').replace(/\\r/g, '\r');
    out[key] = value;
  }
  return out;
}

export function loadDotEnv(dirs) {
  if (loaded) return;
  loaded = true;
  const candidates = [];
  for (const dir of dirs) {
    if (!dir) continue;
    candidates.push(resolve(dir, '.env'));
  }
  for (const file of candidates) {
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const parsed = parseEnv(text);
    for (const [key, value] of Object.entries(parsed)) {
      if (process.env[key] === undefined) process.env[key] = value;
    }
  }
}

export function env(name) {
  const value = process.env[name];
  return typeof value === 'string' ? value : '';
}
