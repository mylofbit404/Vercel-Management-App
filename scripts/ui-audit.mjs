// Automated UI/UX audit via headless Chrome CDP. No npm deps. Not visual; checks DOM/layout/console.
// Usage: APP_USERNAME=.. APP_PASSWORD=.. node server.mjs & ; VMA_TEST_TOKEN=<revocable> node scripts/ui-audit.mjs
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.VMA_BASE_URL ?? 'http://127.0.0.1:8787';
const DEBUG_PORT = Number(process.env.CHROME_DEBUG_PORT ?? 9222);
const WIDTH = Number(process.env.VMA_WIDTH ?? 1440);
const appUser = process.env.APP_USERNAME ?? '';
const appPass = process.env.APP_PASSWORD ?? '';
const vercelToken = process.env.VMA_TEST_TOKEN ?? '';
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function main() {
  const profileDir = await mkdtemp(join(tmpdir(), 'vma-audit-'));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profileDir}`, `--window-size=${WIDTH},900`, 'about:blank'], { stdio: 'ignore' });
  const consoleErrors = [];
  try {
    const target = await waitForTarget();
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await once(ws, 'open');
    const cdp = makeCdp(ws, consoleErrors);
    await cdp.send('Page.enable'); await cdp.send('Runtime.enable'); await cdp.send('Log.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: 900, deviceScaleFactor: 1, mobile: WIDTH < 600 });

    await cdp.send('Page.navigate', { url: BASE });
    await waitFor(cdp, `document.querySelector('#login-title')`, 15000);
    await sleep(200);
    report('LOGIN', await audit(cdp));

    if (appUser && appPass && vercelToken) {
      await evalJs(cdp, `(()=>{const s=(sel,v)=>{const el=document.querySelector(sel);if(!el)return;Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));};s('input[name=username]',${JSON.stringify(appUser)});s('input[name=password]',${JSON.stringify(appPass)});document.querySelector('form').requestSubmit();return true;})()`);
      await waitFor(cdp, `document.querySelector('#accounts-title')`, 15000);
      await evalJs(cdp, `(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Add new API key');if(b)b.click();return true;})()`);
      await waitFor(cdp, `document.querySelector('#add-account-title')`, 5000);
      await evalJs(cdp, `(()=>{const s=(el,v)=>{if(!el)return;Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));};const ins=[...document.querySelectorAll('.add-account input')];s(ins.find(i=>i.type==='password'),${JSON.stringify(vercelToken)});s(ins.find(i=>i.type!=='password'),'Audit');[...document.querySelectorAll('.add-account button')].find(x=>x.textContent.includes('Verify and add'))?.click();return true;})()`);
      await waitFor(cdp, `[...document.querySelectorAll('.account-item')].some(x=>x.textContent.includes('Audit'))`, 20000).catch(()=>{});
      await evalJs(cdp, `(()=>{[...document.querySelectorAll('.account-item button')].find(x=>x.textContent.trim()==='Use account')?.click();return true;})()`);
      await waitFor(cdp, `document.querySelector('#overview-title')`, 20000);
      await sleep(400);
      report('DASHBOARD', await audit(cdp));

      // Exercise Public domains hide/unhide (single + all) without mutating Vercel data.
      await evalJs(cdp, `(()=>{[...document.querySelectorAll('.nav-item')].find(x=>x.textContent.trim()==='Public domains')?.click();return true;})()`);
      await waitFor(cdp, `document.querySelector('#domains-title')`, 20000);
      await waitFor(cdp, `document.querySelectorAll('.domain-row').length > 0`, 60000).catch(() => {});
      const before = await evalJs(cdp, `document.querySelectorAll('.domain-row').length`);
      await evalJs(cdp, `(()=>{[...document.querySelectorAll('.domain-row .eye-btn')].find(x=>x.textContent.includes('Hide'))?.click();return true;})()`);
      await sleep(400);
      const afterHide = await evalJs(cdp, `document.querySelectorAll('.domain-row').length`);
      await evalJs(cdp, `(()=>{[...document.querySelectorAll('.visibility-actions button')].find(x=>x.textContent.includes('Unhide all'))?.click();return true;})()`);
      await sleep(400);
      const afterUnhide = await evalJs(cdp, `document.querySelectorAll('.domain-row').length`);
      console.log('[DOMAINS-HIDE-TEST]', JSON.stringify({ before, afterHide, afterUnhide, ok: afterHide < before && afterUnhide >= before }));
      report('DOMAINS', await audit(cdp));

      // Visit every remaining sidebar page; report overflow/blank/buttons per view.
      for (const [navLabel, headingId] of [['Projects', '#projects-title'], ['Add / bulk import', '#add-project-title'], ['Account and team', '#account-title'], ['Settings', '#settings-title']]) {
        await evalJs(cdp, `(()=>{[...document.querySelectorAll('.nav-item')].find(x=>x.textContent.trim().includes(${JSON.stringify(navLabel)}))?.click();return true;})()`);
        await waitFor(cdp, `document.querySelector('${headingId}')`, 15000).catch(() => {});
        await sleep(700);
        report('VIEW:' + navLabel, await audit(cdp));
      }
      // Back to Projects: exercise a bulk checkbox (read-only selection, no submit).
      await evalJs(cdp, `(()=>{[...document.querySelectorAll('.nav-item')].find(x=>x.textContent.trim()==='Projects')?.click();return true;})()`);
      await waitFor(cdp, `document.querySelector('#projects-title')`, 15000);
      await waitFor(cdp, `document.querySelector('.project-card input[type=checkbox]') !== null`, 20000).catch(() => {});
      await sleep(300);
      const sel = await evalJs(cdp, `(()=>{const c=document.querySelector('.project-card input[type=checkbox]'); if(c && !c.checked) c.click(); const bar=document.querySelector('.bulk-bar'); return { checked: c ? c.checked : null, bulkBar: bar ? bar.innerText.includes('selected') : false }; })()`);
      console.log('[PROJECTS-SELECT-TEST]', JSON.stringify(sel));
      // Top domain stat cards must expose a running/finished entrance animation.
      await evalJs(cdp, `(()=>{[...document.querySelectorAll('.nav-item')].find(x=>x.textContent.trim()==='Public domains')?.click();return true;})()`);
      await waitFor(cdp, `document.querySelector('#domains-title')`, 20000);
      await waitFor(cdp, `document.querySelectorAll('.domain-stats .stat-card').length >= 4`, 20000).catch(() => {});
      const cardAnim = await evalJs(cdp, `(()=>{const cards=[...document.querySelectorAll('.domain-stats .stat-card')]; return cards.map(c=>getComputedStyle(c).animationName);})()`);
      console.log('[TOP-CARDS-ANIMATION]', JSON.stringify(cardAnim));
    }
    ws.close();
  } finally { chrome.kill('SIGKILL'); }
  console.log('console errors:', consoleErrors.length ? consoleErrors : 'none');
}

async function audit(cdp) {
  return evalJs(cdp, `(()=>{
    const de=document.documentElement, body=document.body;
    const overflow = Math.max(de.scrollWidth, body.scrollWidth) > window.innerWidth + 1;
    const text = body.innerText || '';
    const unknownMatches = (text.match(/unknown/gi)||[]).length;
    const naMatches = (text.match(/\\bn\\/a\\b/gi)||[]).length;
    const animations = (document.getAnimations ? document.getAnimations().length : 0);
    let transitions=0, animProps=0;
    for (const el of document.querySelectorAll('*')) { const cs=getComputedStyle(el); if(cs.transitionDuration && cs.transitionDuration!=='0s') transitions++; if(cs.animationName && cs.animationName!=='none') animProps++; }
    const blankPanels=[...document.querySelectorAll('.panel,.stat-card,.project-card')].filter(el=>!(el.innerText||'').trim()).length;
    const buttonsNoName=[...document.querySelectorAll('button,a')].filter(el=>!(el.innerText||el.getAttribute('aria-label')||el.title||'').trim()).length;
    const headings=[...document.querySelectorAll('h1,h2,h3')].map(h=>h.innerText.trim()).filter(Boolean);
    return { width: window.innerWidth, scrollWidth: Math.max(de.scrollWidth,body.scrollWidth), horizontalOverflow: overflow, textLength: text.length, unknownMatches, naMatches, animations, transitions, animProps, blankPanels, buttonsNoName, headings: headings.slice(0,30), title: document.title };
  })()`);
}

function report(name, data) { console.log(`\n[${name}]`, JSON.stringify(data, null, 2)); }

async function waitForTarget() {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) { try { const r = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`); const l = await r.json(); const p = l.find((t) => t.type === 'page'); if (p?.webSocketDebuggerUrl) return p; } catch {} await sleep(250); }
  throw new Error('CDP not ready');
}
function once(ws, ev) { return new Promise((res, rej) => { ws.addEventListener(ev, () => res(), { once: true }); ws.addEventListener('error', rej, { once: true }); }); }
function makeCdp(ws, consoleErrors) {
  let id = 0; const pending = new Map();
  ws.addEventListener('message', (event) => { let m; try { m = JSON.parse(event.data); } catch { return; }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') consoleErrors.push(JSON.stringify(m.params.args?.[0]?.value ?? 'error'));
    if (m.method === 'Log.entryAdded' && m.params.entry?.level === 'error') consoleErrors.push(m.params.entry.text);
    if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); } });
  return { send(method, params = {}) { id += 1; const msgId = id; ws.send(JSON.stringify({ id: msgId, method, params })); return new Promise((res, rej) => pending.set(msgId, { res, rej })); } };
}
async function evalJs(cdp, expression) { const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); return r?.result?.value; }
async function waitFor(cdp, expression, timeout) { const d = Date.now() + timeout; while (Date.now() < d) { if (await evalJs(cdp, `!!(${expression})`).catch(() => false)) return; await sleep(250); } throw new Error('timeout ' + expression); }

main().catch((e) => { process.stderr.write(e.message + '\n'); process.exit(1); });
