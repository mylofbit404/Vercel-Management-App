// Securely set app-login credentials in .env. NEVER prints secrets, never commits, mode 600.
// Usage (no secret on command line / shell history):
//   node scripts/set-app-credentials.mjs --username admin --password-stdin   < <(printf '%s' 'your-password')
//   printf '%s' 'your-password' | node scripts/set-app-credentials.mjs --username admin --password-stdin
//   VMA_APP_USERNAME=admin VMA_APP_PASSWORD=... node scripts/set-app-credentials.mjs   (env, not argv; still avoid committing/logging)
//   node scripts/set-app-credentials.mjs --username admin --prompt            (interactive no-echo TTY prompt)
//   npm run set-credentials -- --username admin --password-stdin

import { readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { resolve } from 'node:path';

const ENV_PATH = resolve(process.cwd(), '.env');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--password-stdin') out.passwordStdin = true;
    else if (arg === '--prompt') out.prompt = true;
    else if (arg === '--username') out.username = argv[++i];
    else if (arg === '--role') out.role = argv[++i];
  }
  return out;
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
}

function readNoEcho(promptText) {
  return new Promise((resolvePassword) => {
    process.stdout.write(promptText);
    const stdin = process.stdin;
    let value = '';
    const onData = (chunk) => {
      const str = chunk.toString('utf8');
      for (const ch of str) {
        if (ch === '\n' || ch === '\r') {
          cleanup();
          process.stdout.write('\n');
          resolvePassword(value);
          return;
        }
        if (ch === '\u0003') { cleanup(); process.exit(1); }
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else value += ch;
      }
    };
    const cleanup = () => {
      stdin.removeListener('data', onData);
      if (stdin.isTTY) stdin.setRawMode(false);
      stdin.pause();
    };
    if (stdin.isTTY) stdin.setRawMode(true);
    stdin.resume();
    stdin.on('data', onData);
  });
}

function readExisting(path) {
  try { return readFileSync(path, 'utf8'); } catch { return ''; }
}

function upsertEnv(text, key, value) {
  const lines = text.split(/\r?\n/);
  const re = new RegExp(`^${key}=`);
  let replaced = false;
  const out = lines.map((line) => {
    if (re.test(line)) { replaced = true; return `${key}=${value}`; }
    return line;
  });
  if (!replaced) out.push(`${key}=${value}`);
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const username = args.username ?? process.env.VMA_APP_USERNAME ?? '';
  let password = process.env.VMA_APP_PASSWORD ?? '';

  if (args.passwordStdin) password = await readStdin();
  else if (args.prompt) password = await readNoEcho('New app password (no echo): ');

  if (!username.trim()) { process.stderr.write('Missing username. Use --username.\n'); process.exit(1); }
  if (password.length < 8) { process.stderr.write('Password too short (min 8). Nothing written.\n'); process.exit(1); }

  let env = readExisting(ENV_PATH);
  env = upsertEnv(env, 'APP_USERNAME', username.trim());
  env = upsertEnv(env, 'APP_PASSWORD', password);
  if (args.role) env = upsertEnv(env, 'APP_ROLE', args.role);
  if (!/(^|\n)SESSION_SECRET=/.test(env)) env = upsertEnv(env, 'SESSION_SECRET', 'replace-with-a-long-random-string');

  writeFileSync(ENV_PATH, env.endsWith('\n') ? env : env + '\n');
  chmodSync(ENV_PATH, 0o600);

  // Do NOT print username/password/secrets. Only confirm.
  process.stdout.write('OK: app credentials written to .env (mode 600, gitignored; not printed; no Vercel token touched). Restart server.\n');
}

main().catch(() => { process.stderr.write('Failed; nothing secret printed.\n'); process.exit(1); });
