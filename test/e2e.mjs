// End-to-end tests: loads the extension into a headless Helium (or any Chromium via BROWSER_BIN)
// and drives it over the DevTools protocol. No dependencies; needs Node 22+ (global WebSocket).
//
//   npm test
//   BROWSER_BIN=/path/to/chromium npm test

import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const EXT = resolve(process.env.EXT_DIR || resolve(import.meta.dirname, '..'));
const BIN = process.env.BROWSER_BIN || '/Applications/Helium.app/Contents/MacOS/Helium';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- local test pages ----------

const PAGES = {
  '/alpha': '<title>Alpha Page</title><p>alpha</p><input id="field">',
  '/bravo': '<meta name="color-scheme" content="dark"><style>:root{color-scheme:dark;background:#111}</style><title>Bravo Dark</title><input id="field">',
  '/charlie': '<title>Charlie Page</title><p>charlie</p>',
};
const server = createServer((req, res) => {
  res.writeHead(PAGES[req.url] ? 200 : 404, { 'content-type': 'text/html' });
  res.end(PAGES[req.url] || 'not found');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;
const url = (path) => ORIGIN + path;

// ---------- browser ----------

const profile = await mkdtemp(join(tmpdir(), 'superpalette-e2e-'));
const browser = spawn(BIN, [
  '--headless=new',
  `--user-data-dir=${profile}`,
  '--remote-debugging-port=0',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-features=DisableLoadExtensionCommandLineSwitch',
  `--load-extension=${EXT}`,
  '--window-size=1200,800',
  url('/alpha'),
], { stdio: 'ignore' });

let port;
for (let i = 0; i < 100 && !port; i++) {
  try { port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; } catch { await sleep(100); }
}
assert.ok(port, 'browser did not start (set BROWSER_BIN?)');

const targets = async () => (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
async function waitFor(fn, { timeout = 3000, interval = 25 } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) return v;
    await sleep(interval);
  }
}
async function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    pending.get(d.id)?.(d);
    pending.delete(d.id);
  };
  const send = (method, params = {}) => new Promise((r, j) => {
    const myId = ++id;
    const timer = setTimeout(() => {
      pending.delete(myId);
      j(new Error(`CDP timeout: ${method} ${String(params.expression || '').slice(0, 80)}`));
    }, 8000);
    pending.set(myId, (d) => { clearTimeout(timer); r(d); });
    ws.send(JSON.stringify({ id: myId, method, params }));
  });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'eval failed');
    return r.result?.result?.value;
  };
  return { send, ev, close: () => ws.close() };
}

const swTarget = await waitFor(async () =>
  (await targets()).find((t) => t.type === 'service_worker' && t.url.startsWith('chrome-extension://')), { timeout: 8000 });
assert.ok(swTarget, 'extension service worker not found (did the extension load?)');
const sw = await connect(swTarget);
// The worker can accept the connection before it's ready to evaluate; wait until it answers.
assert.ok(await waitFor(() => sw.ev('chrome.runtime.id').catch(() => null), { timeout: 20000 }), 'service worker unresponsive');

// ---------- helpers ----------

const tabUrls = () => sw.ev(`chrome.tabs.query({windowType:'normal'}).then(t=>t.map(x=>(x.active?'*':'')+x.url))`);

async function resetTabs(paths = ['/alpha', '/bravo', '/charlie'], active = '/alpha') {
  await sw.ev(`(async()=>{
    const want=${JSON.stringify(paths.map(url))};
    const tabs=await chrome.tabs.query({windowType:'normal'});
    for (const u of want) if (!tabs.some(t=>t.url===u)) await chrome.tabs.create({url:u,active:false});
    const extra=tabs.filter(t=>!want.includes(t.url)).map(t=>t.id);
    if (extra.length) await chrome.tabs.remove(extra);
  })()`);
  await waitFor(async () => (await tabUrls()).filter((u) => u.startsWith(ORIGIN)).length === paths.length);
  await activate(active);
  await sleep(300); // let content scripts settle
}

async function activate(path) {
  await sw.ev(`(async()=>{const [t]=await chrome.tabs.query({url:${JSON.stringify(url(path))}});await chrome.tabs.update(t.id,{active:true})})()`);
}

async function page(path) {
  const t = await waitFor(async () => (await targets()).find((t) => t.type === 'page' && t.url === url(path)));
  const c = await connect(t);
  await c.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  return c;
}

async function openPalette(path) {
  await activate(path);
  const t0 = await sw.ev(`(async()=>{const [t]=await chrome.tabs.query({url:${JSON.stringify(url(path))}});const t0=Date.now();openPalette(t);return t0})()`);
  const target = await waitFor(async () => (await targets()).find((t) => t.url.includes('palette.html')));
  assert.ok(target, 'palette did not open');
  const pal = await connect(target);
  await waitFor(() => pal.ev(`typeof state!=='undefined' && state.results.length>0`));
  return { pal, t0 };
}

async function key(c, { key, code, text, vk, mods = 0 }) {
  await c.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code, text, windowsVirtualKeyCode: vk, modifiers: mods });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, modifiers: mods });
}
const META = 4, SHIFT = 8;
const KEYS = {
  esc: { key: 'Escape', code: 'Escape', vk: 27 },
  cmdBackspace: { key: 'Backspace', code: 'Backspace', vk: 8, mods: META },
  shift3: { key: '#', code: 'Digit3', text: '#', vk: 51, mods: SHIFT },
};
const overlayOpen = (p) => p.ev(`!!document.getElementById('__palette_overlay__')`);

// ---------- tests ----------

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('overlay opens sized to the panel, not full-screen (no white sheet on dark pages)', async () => {
  await resetTabs();
  const p = await page('/bravo');
  await openPalette('/bravo');
  const box = await p.ev(`(()=>{const f=document.querySelector('#__palette_overlay__ iframe').getBoundingClientRect();return {w:f.width,h:f.height,vw:innerWidth,vh:innerHeight}})()`);
  assert.ok(box.w <= 680 && box.h < box.vh * 0.8, `iframe ${box.w}x${box.h} in ${box.vw}x${box.vh}`);
  await key(p, KEYS.esc);
  await waitFor(async () => !(await overlayOpen(p)));
});

test('typing goes into the palette even when a page input had focus', async () => {
  await resetTabs();
  const p = await page('/alpha');
  await p.ev(`document.getElementById('field').focus()`);
  const { pal } = await openPalette('/alpha');
  await sleep(200);
  await p.send('Input.insertText', { text: 'char' });
  assert.equal(await pal.ev(`document.getElementById('q').value`), 'char');
  assert.equal(await p.ev(`document.getElementById('field').value`), '');
  await key(p, KEYS.esc); await key(p, KEYS.esc);
  assert.ok(await waitFor(async () => !(await overlayOpen(p))), 'Esc Esc should close');
});

test('results are grouped: Tabs before Bookmarks', async () => {
  await resetTabs();
  await sw.ev(`chrome.bookmarks.create({title:'Charlie bookmark',url:'https://charlie.example/'}).then(()=>1)`);
  const p = await page('/alpha');
  const { pal } = await openPalette('/alpha');
  await pal.ev(`(()=>{const q=document.getElementById('q');q.value='charlie';q.dispatchEvent(new Event('input'))})()`);
  const sections = await pal.ev(`[...document.querySelectorAll('.section')].map(s=>s.firstChild.textContent)`);
  assert.ok(sections.indexOf('Tabs') > -1 && sections.indexOf('Tabs') < sections.indexOf('Bookmarks'), sections.join(','));
  await key(p, KEYS.esc); await key(p, KEYS.esc);
});

test('⌘⌫ closes the selected tab and keeps the palette open', async () => {
  await resetTabs();
  const p = await page('/alpha');
  const { pal } = await openPalette('/alpha');
  const selected = await pal.ev(`state.results[state.sel].url`);
  await key(p, KEYS.cmdBackspace);
  assert.ok(await waitFor(async () => !(await tabUrls()).some((u) => u.endsWith(selected))), `${selected} still open`);
  assert.ok(await overlayOpen(p), 'palette should stay open');
  await key(p, KEYS.esc);
});

test('⇧3 in an empty palette closes the current tab and returns to the previous one', async () => {
  await resetTabs();
  await activate('/charlie'); await sleep(150);
  const p = await page('/alpha');
  await openPalette('/alpha');
  await key(p, KEYS.shift3);
  const tabs = await waitFor(async () => { const t = await tabUrls(); return !t.some((u) => u.endsWith('/alpha')) && t; });
  assert.ok(tabs, 'alpha should be closed');
  assert.ok(tabs.includes('*' + url('/charlie')), `previous tab should be active: ${tabs}`);
});

test('global ⇧3 on a page closes the tab; in a text field it types #', async () => {
  await resetTabs();
  const p = await page('/alpha');
  await p.ev(`document.getElementById('field').focus()`);
  await key(p, KEYS.shift3);
  await sleep(400);
  assert.equal(await p.ev(`document.getElementById('field').value`), '#');
  assert.ok((await tabUrls()).some((u) => u.endsWith('/alpha')), 'tab must not close while typing');
  await p.ev(`document.activeElement.blur()`);
  await key(p, KEYS.shift3);
  assert.ok(await waitFor(async () => !(await tabUrls()).some((u) => u.endsWith('/alpha'))), 'tab should close');
});

test('restricted pages fall back to a popup window', async () => {
  await resetTabs();
  await sw.ev(`chrome.tabs.create({url:'chrome://version',active:true}).then(t=>openPalette(t))`);
  const t = await waitFor(async () => (await targets()).find((t) => t.url.includes('palette.html?mode=window')));
  assert.ok(t, 'popup palette not opened');
  await sw.ev(`chrome.windows.getAll({windowTypes:['popup']}).then(ws=>Promise.all(ws.map(w=>chrome.windows.remove(w.id))))`);
});

test('reopening starts at the final panel height (no jump)', async () => {
  await resetTabs();
  const p = await page('/alpha');
  const frameH = () => p.ev(`document.querySelector('#__palette_overlay__ iframe')?.style.height`);
  await openPalette('/alpha');
  await sleep(300);
  const settled = await frameH();
  await p.ev(`document.getElementById('__palette_overlay__').remove()`);
  // Watch the iframe height from the moment it is inserted.
  await p.ev(`window.__heights=[];new MutationObserver(()=>{const f=document.querySelector('#__palette_overlay__ iframe');if(f&&__heights.at(-1)!==f.style.height)__heights.push(f.style.height)}).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['style']})`);
  await openPalette('/alpha');
  await sleep(300);
  const seen = await p.ev('window.__heights');
  assert.deepEqual(seen, [settled], `heights over time: ${seen.join(' → ')}`);
  await key(p, KEYS.esc);
});

// ---------- tab groups ----------

const setSettings = (v) => sw.ev(`chrome.storage.sync.set({settings:${JSON.stringify(v)}}).then(()=>1)`);
const RULES = [
  { id: 'a', name: 'Actions', color: 'purple', patterns: ['127.0.0.1:*/*/*/actions'], enabled: true },
  { id: 'p', name: 'PRs', color: 'green', patterns: ['127.0.0.1:*/*/*/pull'], enabled: true },
];
const groupOf = (path) => sw.ev(`(async()=>{const [t]=await chrome.tabs.query({url:${JSON.stringify(url(path))}});
  if(!t||t.groupId<0)return null;return (await chrome.tabGroups.get(t.groupId)).title})()`);
const inGroup = async (path, title) => (await waitFor(async () => (await groupOf(path)) === title)) ? title : await groupOf(path);
const groupTitles = () => sw.ev(`chrome.tabGroups.query({}).then(g=>g.map(x=>x.title).sort())`);
const navigate = (from, to) => sw.ev(`chrome.tabs.query({url:${JSON.stringify(url(from))}}).then(([t])=>chrome.tabs.update(t.id,{url:${JSON.stringify(url(to))}})).then(()=>1)`);

test('tabs move into rule groups as they navigate; manual groups are left alone', async () => {
  await setSettings({ rules: RULES });
  await resetTabs();
  // Opened together: must share one group, not race into two.
  await sw.ev(`Promise.all(${JSON.stringify([url('/acme/web/actions/runs/1'), url('/acme/api/actions')])}.map(u=>chrome.tabs.create({url:u,active:false}))).then(()=>1)`);
  assert.equal(await inGroup('/acme/web/actions/runs/1', 'Actions'), 'Actions');
  assert.equal(await inGroup('/acme/api/actions', 'Actions'), 'Actions');
  assert.deepEqual(await groupTitles(), ['Actions']);

  await navigate('/acme/web/actions/runs/1', '/acme/web/pull/7');
  assert.equal(await inGroup('/acme/web/pull/7', 'PRs'), 'PRs');
  await navigate('/acme/web/pull/7', '/elsewhere');
  assert.equal(await inGroup('/elsewhere', null), null, 'should leave the PRs group');

  // A group you made yourself keeps its tabs.
  await sw.ev(`chrome.tabs.query({url:${JSON.stringify(url('/elsewhere'))}}).then(async([t])=>{const g=await chrome.tabs.group({tabIds:t.id});await chrome.tabGroups.update(g,{title:'Mine'});return 1})`);
  await navigate('/elsewhere', '/acme/web/actions');
  await sleep(400);
  assert.equal(await groupOf('/acme/web/actions'), 'Mine');
});

test('palette lists tab groups, and a group name finds its tabs', async () => {
  // Groups from the previous test are still open.
  await activate('/alpha');
  const p = await page('/alpha');
  const { pal } = await openPalette('/alpha');
  await pal.ev(`(()=>{const q=document.getElementById('q');q.value='actions';q.dispatchEvent(new Event('input'))})()`);
  const sections = await pal.ev(`[...document.querySelectorAll('.section')].map(s=>s.firstChild.textContent)`);
  assert.ok(sections.includes('Tab Groups'), sections.join(','));
  const kinds = await pal.ev(`state.results.map(r=>r.kind+':'+(r.group?.title||r.title))`);
  assert.ok(kinds.includes('group:Actions'), kinds.join(' | '));
  assert.ok(kinds.some((k) => k === 'tab:Actions'), 'tabs in the Actions group should match by group name');
  await key(p, KEYS.esc); await key(p, KEYS.esc);
  await setSettings({});
  await resetTabs();
});

test('a bookmark folder opens as one tab group', async () => {
  await resetTabs();
  await sw.ev(`(async()=>{const f=await chrome.bookmarks.create({parentId:'1',title:'Deploys'});
    for (const p of ['/d/one','/d/two']) await chrome.bookmarks.create({parentId:f.id,title:'Deploy '+p,url:'${ORIGIN}'+p});return 1})()`);
  const { pal } = await openPalette('/alpha');
  await pal.ev(`(()=>{const q=document.getElementById('q');q.value='deploys';q.dispatchEvent(new Event('input'))})()`);
  await waitFor(() => pal.ev(`state.results.some(r=>r.kind==='folder')`));
  await pal.ev(`run(state.results.find(r=>r.kind==='folder')).then(()=>1)`);
  assert.equal(await inGroup('/d/one', 'Deploys'), 'Deploys');
  assert.equal(await inGroup('/d/two', 'Deploys'), 'Deploys');
  await resetTabs();
});

test('settings page: presets add rules, URL tester, ⇧3 toggle', async () => {
  await setSettings({});
  await resetTabs();
  await sw.ev(`chrome.runtime.openOptionsPage().then(()=>1)`);
  const t = await waitFor(async () => (await targets()).find((t) => t.url.endsWith('/options.html')));
  assert.ok(t, 'settings page did not open');
  const o = await connect(t);
  await waitFor(() => o.ev(`document.querySelectorAll('#presets button').length===3`));
  await o.ev(`[...document.querySelectorAll('#presets button')].find(b=>b.textContent.includes('Actions')).click()`);
  const stored = await waitFor(() => sw.ev(`chrome.storage.sync.get('settings').then(v=>v.settings?.rules?.map(r=>r.name).join(','))`));
  assert.equal(stored, 'Actions');
  await o.ev(`(()=>{const i=document.getElementById('testUrl');i.value='github.com/acme/web/actions/runs/9';i.dispatchEvent(new Event('input'))})()`);
  assert.match(await o.ev(`document.getElementById('testResult').textContent`), /Actions/);
  await o.ev(`(()=>{const i=document.getElementById('testUrl');i.value='github.com/acme/web/actions-old';i.dispatchEvent(new Event('input'))})()`);
  assert.match(await o.ev(`document.getElementById('testResult').textContent`), /No rule/);

  await o.ev(`document.getElementById('globalCloseKey').click()`);
  assert.ok(await waitFor(() => sw.ev(`chrome.storage.sync.get('settings').then(v=>v.settings?.globalCloseKey===false)`)));
  o.close();
  await resetTabs();
  const p = await page('/alpha');
  await sleep(200);
  await key(p, KEYS.shift3);
  await sleep(500);
  assert.ok((await tabUrls()).some((u) => u.endsWith('/alpha')), '⇧3 should do nothing when turned off');
  await setSettings({});
});

test('performance: warm open renders within 150ms, keystroke re-rank within 16ms', async () => {
  await resetTabs();
  await sw.ev(`(async()=>{const P=[];for(let i=0;i<1500;i++)P.push(chrome.history.addUrl({url:'https://site'+(i%200)+'.test/p/'+i}));await Promise.all(P);
    const f=await chrome.bookmarks.create({title:'Bulk'});for(let i=0;i<300;i++)await chrome.bookmarks.create({parentId:f.id,title:'Bookmark '+i,url:'https://bm'+i+'.test/'})})()`);
  const p = await page('/alpha');
  const times = [];
  for (let i = 0; i < 3; i++) {
    const { pal, t0 } = await openPalette('/alpha');
    const paint = await waitFor(() => pal.ev(`(()=>{const e=performance.getEntriesByName('first-contentful-paint')[0];return e&&performance.timeOrigin+e.startTime})()`));
    times.push(paint - t0);
    if (i === 2) {
      const ms = await pal.ev(`(()=>{const q=document.getElementById('q');const t=performance.now();q.value='site12 p';q.dispatchEvent(new Event('input'));return performance.now()-t})()`);
      console.log(`      open: ${times.map(Math.round).join('/')}ms, keystroke: ${ms.toFixed(1)}ms`);
      assert.ok(ms < 16, `keystroke ${ms}ms`);
    }
    await p.ev(`document.getElementById('__palette_overlay__')?.remove()`);
    await sleep(200);
  }
  const warm = Math.min(...times.slice(1));
  assert.ok(warm < 150, `warm open ${warm}ms`);
});

// ---------- run ----------

let failed = 0;
for (const { name, fn } of tests) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    console.log(`  ✗ ${name}\n      ${err.message}`);
  }
}
console.log(`\n${tests.length - failed}/${tests.length} passed`);

sw.close();
browser.kill();
server.close();
await sleep(300);
await rm(profile, { recursive: true, force: true }).catch(() => {});
process.exit(failed ? 1 : 0);
