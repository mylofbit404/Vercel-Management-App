// Dev utility: capture real desktop screenshots of the running app via headless Chrome (CDP).
// No npm dependencies. Uses Node's built-in WebSocket + fetch. Does NOT persist any token.
// Usage:
//   APP_USERNAME=... APP_PASSWORD=... node server.mjs &
//   VMA_TEST_TOKEN=<revocable-vercel-token> node scripts/screenshot.mjs
// Output: Docs/screenshots/{login,dashboard,projects,bulk-import,deployments-logs,domains}-desktop.png

import { spawn } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.VMA_BASE_URL ?? 'http://127.0.0.1:8787';
const DEBUG_PORT = Number(process.env.CHROME_DEBUG_PORT ?? 9222);
const OUT_DIR = resolve(process.env.VMA_SCREENSHOT_DIR ?? 'Docs/screenshots');
const WIDTH = Number(process.env.VMA_WIDTH ?? 1440);
const HEIGHT = Number(process.env.VMA_HEIGHT ?? 900);

const appUser = process.env.APP_USERNAME ?? '';
const appPass = process.env.APP_PASSWORD ?? '';
const vercelToken = process.env.VMA_TEST_TOKEN ?? '';

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function main() {
  if (!appUser || !appPass) throw new Error('Set APP_USERNAME and APP_PASSWORD for the test app login.');
  if (!vercelToken) throw new Error('Set VMA_TEST_TOKEN to a revocable Vercel access token. It is used in-memory only.');

  const profileDir = await mkdtemp(join(tmpdir(), 'vma-chrome-'));
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profileDir}`,
    `--window-size=${WIDTH},${HEIGHT}`, 'about:blank'
  ], { stdio: 'ignore' });

  try {
    const target = await waitForTarget();
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await once(ws, 'open');
    const cdp = makeCdp(ws);

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });

    // Login page screenshot
    await cdp.send('Page.navigate', { url: BASE });
    await waitFor(cdp, `document.querySelector('#login-title') && document.querySelector('input[name=username]')`, 15000);
    await sleep(300);
    await shot(cdp, join(OUT_DIR, 'login-desktop.png'));

    // Automate app login
    await evalJs(cdp, `
      (() => {
        const setVal = (sel, v) => { const el = document.querySelector(sel); if(!el) return; const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; s.call(el, v); el.dispatchEvent(new Event('input',{bubbles:true})); };
        setVal('input[name=username]', ${JSON.stringify(appUser)});
        setVal('input[name=password]', ${JSON.stringify(appPass)});
        const form = document.querySelector('form'); if(form) form.requestSubmit();
        return true;
      })()
    `);
    await waitFor(cdp, `document.querySelector('#accounts-title')`, 15000);

    // Add the test Vercel token (in-memory; never persisted)
    await evalJs(cdp, `(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Add new API key'); if(b) b.click(); return true; })()`);
    await waitFor(cdp, `document.querySelector('#add-account-title')`, 5000);
    await evalJs(cdp, `
      (() => {
        const setVal = (el, v) => { if(!el) return; const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; s.call(el, v); el.dispatchEvent(new Event('input',{bubbles:true})); };
        const inputs = [...document.querySelectorAll('.add-account input')];
        setVal(inputs.find(i=>i.type==='password'), ${JSON.stringify(vercelToken)});
        setVal(inputs.find(i=>i.type!=='password'), 'Screenshot test account');
        const b=[...document.querySelectorAll('.add-account button')].find(x=>x.textContent.includes('Verify and add')); if(b) b.click();
        return true;
      })()
    `);
    // wait for account to appear (verify against real Vercel)
    await waitFor(cdp, `[...document.querySelectorAll('.account-item')].some(x=>x.textContent.includes('Screenshot test account'))`, 20000);

    // Open dashboard
    await evalJs(cdp, `(() => { const b=[...document.querySelectorAll('.account-item button')].find(x=>x.textContent.trim()==='Use account'); if(b) b.click(); return true; })()`);
    await waitFor(cdp, `document.querySelector('#overview-title')`, 20000);
    await sleep(500);
    await evalJs(cdp, `(() => { const b=[...document.querySelectorAll('.toast-close')].find(x=>x.textContent.trim()==='Close'); if(b) b.click(); return true; })()`);
    await sleep(250);
    await shot(cdp, join(OUT_DIR, 'dashboard-desktop.png'));

    // Projects (bulk selection visible, read-only: select first card checkbox only)
    await evalJs(cdp, `(() => { const b=[...document.querySelectorAll('.nav-item')].find(x=>x.textContent.trim()==='Projects'); if(b) b.click(); return true; })()`);
    await waitFor(cdp, `document.querySelector('#projects-title')`, 20000);
    await sleep(600);
    await evalJs(cdp, `(() => { const c=document.querySelector('.project-card input[type=checkbox]'); if(c) c.click(); return true; })()`);
    await sleep(300);
    await shot(cdp, join(OUT_DIR, 'projects-desktop.png'));

    // Add / bulk import (read-only: do not submit)
    await evalJs(cdp, `(() => { const b=[...document.querySelectorAll('.nav-item')].find(x=>x.textContent.includes('bulk')); if(b) b.click(); return true; })()`);
    await waitFor(cdp, `document.querySelector('#add-project-title')`, 20000);
    await waitFor(cdp, `document.querySelectorAll('.repo-item').length > 0`, 20000).catch(() => {});
    await sleep(600);
    await shot(cdp, join(OUT_DIR, 'bulk-import-desktop.png'));

    // Deployments + logs (read-only: open first logs panel if present)
    await evalJs(cdp, `(() => { const b=[...document.querySelectorAll('.nav-item')].find(x=>x.textContent.trim()==='Deployments'); if(b) b.click(); return true; })()`);
    await waitFor(cdp, `document.querySelector('#deployments-title')`, 20000);
    await sleep(800);
    await evalJs(cdp, `(() => { const b=[...document.querySelectorAll('.deploy-row button')].find(x=>x.textContent.trim()==='Logs'); if(b) b.click(); return true; })()`);
    await waitFor(cdp, `document.querySelector('.logs-panel')`, 20000).catch(() => {});
    await sleep(800);
    await shot(cdp, join(OUT_DIR, 'deployments-logs-desktop.png'));

    // Public domains (aggregate across all projects; read-only)
    await evalJs(cdp, `(() => { const b=[...document.querySelectorAll('.nav-item')].find(x=>x.textContent.trim()==='Public domains'); if(b) b.click(); return true; })()`);
    await waitFor(cdp, `document.querySelector('#domains-title')`, 20000);
    await waitFor(cdp, `document.querySelectorAll('.domain-row').length > 0`, 60000).catch(() => {});
    await waitFor(cdp, `document.querySelector('.badge-active') !== null`, 60000).catch(() => {});
    await waitFor(cdp, `document.querySelectorAll('.badge-checking').length === 0`, 90000).catch(() => {});
    await sleep(800);
    await shot(cdp, join(OUT_DIR, 'domains-desktop.png'));

    ws.close();
  } finally {
    chrome.kill('SIGKILL');
  }
}

async function waitForTarget() {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) return page;
    } catch { /* retry */ }
    await sleep(250);
  }
  throw new Error('Chrome DevTools endpoint not ready');
}

function once(ws, event) {
  return new Promise((resolve, reject) => {
    ws.addEventListener(event, () => resolve(), { once: true });
    ws.addEventListener('error', (e) => reject(e), { once: true });
  });
}

function makeCdp(ws) {
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    let msg; try { msg = JSON.parse(event.data); } catch { return; }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
    }
  });
  return {
    send(method, params = {}) {
      id += 1;
      const msgId = id;
      ws.send(JSON.stringify({ id: msgId, method, params }));
      return new Promise((resolve, reject) => pending.set(msgId, { resolve, reject }));
    }
  };
}

async function evalJs(cdp, expression) {
  const result = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result?.exceptionDetails) throw new Error('evaluate failed');
  return result?.result?.value;
}

async function waitFor(cdp, expression, timeout) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const ok = await evalJs(cdp, `!!(${expression})`).catch(() => false);
    if (ok) return;
    await sleep(250);
  }
  throw new Error(`timeout waiting for: ${expression}`);
}

async function shot(cdp, file) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(file, Buffer.from(data, 'base64'));
}

main().catch((error) => { process.stderr.write(`${error.message}\n`); process.exit(1); });
