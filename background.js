// SuperPalette — background service worker.
// Opens the palette (overlay iframe, or popup window on restricted pages) and runs actions.

const POPUP_W = 680;
const POPUP_H = 520;
const DEFAULT_HEIGHT = 172;

// Last panel height (reported by the palette) so the overlay opens at its final size.
let lastHeight = DEFAULT_HEIGHT;
chrome.storage.session.get('panelHeight').then((v) => { lastHeight = v.panelHeight || DEFAULT_HEIGHT; });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && changes.panelHeight) lastHeight = changes.panelHeight.newValue;
});
let paletteWindowId = null;

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'open-palette') openPalette(tab);
});

chrome.action.onClicked.addListener((tab) => openPalette(tab));

chrome.windows.onRemoved.addListener((id) => {
  if (id === paletteWindowId) paletteWindowId = null;
});

async function openPalette(tab) {
  // Toggle: shortcut pressed while popup palette is open closes it.
  if (paletteWindowId != null) {
    const id = paletteWindowId;
    paletteWindowId = null;
    try { await chrome.windows.remove(id); } catch {}
    return;
  }
  if (!tab?.id) {
    [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!tab) return;
  }
  const qs = `tab=${tab.id}&win=${tab.windowId}`;
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: toggleOverlay,
      args: [chrome.runtime.getURL(`palette.html?mode=overlay&${qs}`), lastHeight],
    });
  } catch (err) {
    console.warn('[palette] overlay not allowed here, using popup window:', tab.url, err?.message);
    await openPopup(tab, qs);
  }
}

async function openPopup(tab, qs) {
  let left, top;
  try {
    const w = await chrome.windows.get(tab.windowId);
    left = Math.round(w.left + (w.width - POPUP_W) / 2);
    top = Math.round(w.top + Math.max(60, (w.height - POPUP_H) / 4));
  } catch {}
  const win = await chrome.windows.create({
    url: chrome.runtime.getURL(`palette.html?mode=window&${qs}`),
    type: 'popup',
    width: POPUP_W,
    height: POPUP_H,
    left,
    top,
    focused: true,
  });
  paletteWindowId = win.id;
}

// Injected into the page. Must be self-contained.
// The iframe is sized to the panel only (never full-screen transparent): Chrome paints an opaque
// white canvas behind iframes whose color-scheme differs from the page's (e.g. dark GitHub).
function toggleOverlay(src, initialHeight) {
  const ID = '__palette_overlay__';
  const existing = document.getElementById(ID);
  if (existing) {
    existing.remove();
    return;
  }
  const css = (o) => Object.entries(o).map(([k, v]) => `${k}:${v} !important`).join(';');
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;

  const root = document.createElement('div');
  root.id = ID;
  root.setAttribute('style', css({
    all: 'initial', position: 'fixed', inset: '0', 'z-index': '2147483647', display: 'block',
    background: dark ? 'rgba(0,0,0,0.42)' : 'rgba(12,12,16,0.18)',
  }));

  const maxH = () => Math.min(540, Math.round(innerHeight * 0.76));
  const clampH = (h) => `${Math.min(Math.ceil(h), maxH())}px`;
  const frame = document.createElement('iframe');
  frame.src = src;
  frame.allow = 'clipboard-write';
  frame.setAttribute('style', css({
    all: 'initial', position: 'absolute', top: '14vh', left: '50%', transform: 'translateX(-50%)',
    width: 'min(680px, calc(100vw - 32px))', height: clampH(initialHeight), border: '0', margin: '0', padding: '0',
    display: 'block', 'border-radius': '16px', overflow: 'hidden', 'color-scheme': 'light dark',
    background: dark ? '#1a1a1e' : '#ffffff',
    'box-shadow': dark
      ? '0 0 0 1px rgba(255,255,255,.08), 0 24px 70px -16px rgba(0,0,0,.7), 0 8px 20px -10px rgba(0,0,0,.5)'
      : '0 0 0 1px rgba(0,0,0,.08), 0 24px 70px -16px rgba(0,0,0,.32), 0 8px 20px -10px rgba(0,0,0,.18)',
  }));
  root.appendChild(frame);

  const prevFocus = document.activeElement;
  // Take focus away from the page, then hand it to the palette iframe.
  try { prevFocus?.blur?.(); } catch {}
  const focusFrame = () => {
    if (!root.isConnected) return;
    frame.focus();
    try { frame.contentWindow.focus(); } catch {}
  };
  // Some pages (editors, search boxes) grab focus back; keep it on the palette while open.
  const onFocusIn = (e) => {
    if (e.target !== frame) { e.stopImmediatePropagation(); focusFrame(); }
  };
  document.addEventListener('focusin', onFocusIn, true);

  const remove = () => {
    window.removeEventListener('message', onMessage, true);
    document.removeEventListener('focusin', onFocusIn, true);
    root.remove();
    try { prevFocus?.focus?.({ preventScroll: true }); } catch {}
  };
  const onMessage = (e) => {
    if (e.source !== frame.contentWindow) return;
    if (e.data?.type === 'palette:close') remove();
    if (e.data?.type === 'palette:focus') focusFrame();
    if (e.data?.type === 'palette:height') {
      frame.style.setProperty('height', clampH(e.data.height), 'important');
    }
  };
  window.addEventListener('message', onMessage, true);
  root.addEventListener('mousedown', (e) => {
    if (e.target === root) { e.preventDefault(); remove(); }
  });
  frame.addEventListener('load', focusFrame);
  document.documentElement.appendChild(root);
  focusFrame();
}

// ---------- Actions ----------

// Content scripts only auto-load on new page loads; inject into already-open tabs on install/reload.
chrome.runtime.onInstalled.addListener(async () => {
  for (const tab of await chrome.tabs.query({})) {
    chrome.scripting
      .executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['hotkeys.js'] })
      .catch(() => {}); // restricted pages
  }
});

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  // Messages from page hotkeys carry no ctx; use the sending tab.
  if (!msg.ctx && sender.tab) msg.ctx = { tab: sender.tab.id, win: sender.tab.windowId };
  handle(msg).then(
    (result) => respond({ ok: true, result }),
    (err) => respond({ ok: false, error: String(err?.message || err) }),
  );
  return true;
});

async function handle(msg) {
  const ctx = msg.ctx || {};
  switch (msg.type) {
    case 'activate-tab':
      return activate(msg.tabId, msg.windowId);
    case 'close-tab':
      return chrome.tabs.remove(msg.tabId);
    case 'open-url':
      return openUrl(msg.url, msg.disposition, ctx);
    case 'restore':
      return chrome.sessions.restore(msg.sessionId);
    case 'search':
      return search(msg.text, msg.disposition, ctx);
    case 'command':
      return COMMANDS[msg.id]?.(ctx);
  }
}

async function activate(tabId, windowId) {
  await chrome.tabs.update(tabId, { active: true });
  if (windowId != null) await chrome.windows.update(windowId, { focused: true });
}

const getTab = (id) => (id ? chrome.tabs.get(id).catch(() => null) : Promise.resolve(null));
const isBlank = (url = '') => /^(chrome|helium|about|edge):\/?\/?(newtab|new-tab-page|blank)/i.test(url);
const normUrl = (url = '') => url.replace(/#.*$/, '').replace(/\/$/, '');

// disposition: 'default' (switch if open, else new tab / reuse blank tab), 'current', 'window'
async function openUrl(url, disposition = 'default', ctx) {
  if (disposition === 'default') {
    const tabs = await chrome.tabs.query({ windowType: 'normal' });
    const hit = tabs.find((t) => normUrl(t.url) === normUrl(url));
    if (hit) return activate(hit.id, hit.windowId);
  }
  if (disposition === 'window') return chrome.windows.create({ url });
  const origin = await getTab(ctx.tab);
  if (origin && (disposition === 'current' || isBlank(origin.url))) {
    return chrome.tabs.update(origin.id, { url });
  }
  const t = await chrome.tabs.create({
    url,
    windowId: origin?.windowId ?? ctx.win,
    index: origin ? origin.index + 1 : undefined,
    active: true,
  });
  await chrome.windows.update(t.windowId, { focused: true });
}

async function search(text, disposition = 'default', ctx) {
  const origin = await getTab(ctx.tab);
  let tabId;
  if (disposition === 'window') {
    const w = await chrome.windows.create({});
    tabId = w.tabs[0].id;
  } else if (origin && (disposition === 'current' || isBlank(origin.url))) {
    tabId = origin.id;
  } else {
    const t = await chrome.tabs.create({
      windowId: origin?.windowId ?? ctx.win,
      index: origin ? origin.index + 1 : undefined,
      active: true,
    });
    tabId = t.id;
    await chrome.windows.update(t.windowId, { focused: true });
  }
  return chrome.search.query({ text, tabId });
}

const COMMANDS = {
  'new-tab': ({ win }) => chrome.tabs.create({ windowId: win }),
  'new-window': () => chrome.windows.create({}),
  'new-incognito': () => chrome.windows.create({ incognito: true }),
  'reopen-closed': () => chrome.sessions.restore(),
  'close-tab': ({ tab }) => chrome.tabs.remove(tab),
  // Superhuman-style: close the tab you're on and land on the previously used tab.
  async 'close-current'({ tab, win }) {
    const others = (await chrome.tabs.query({ windowId: win })).filter((t) => t.id !== tab);
    others.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
    if (others[0]) await chrome.tabs.update(others[0].id, { active: true });
    return chrome.tabs.remove(tab);
  },
  duplicate: ({ tab }) => chrome.tabs.duplicate(tab),
  reload: ({ tab }) => chrome.tabs.reload(tab),
  'hard-reload': ({ tab }) => chrome.tabs.reload(tab, { bypassCache: true }),
  'go-back': ({ tab }) => chrome.tabs.goBack(tab),
  'go-forward': ({ tab }) => chrome.tabs.goForward(tab),
  'move-to-new-window': ({ tab }) => chrome.windows.create({ tabId: tab }),

  async 'toggle-pin'({ tab }) {
    const t = await chrome.tabs.get(tab);
    return chrome.tabs.update(tab, { pinned: !t.pinned });
  },
  async 'toggle-mute'({ tab }) {
    const t = await chrome.tabs.get(tab);
    return chrome.tabs.update(tab, { muted: !t.mutedInfo?.muted });
  },
  async 'close-other-tabs'({ tab, win }) {
    const tabs = await chrome.tabs.query({ windowId: win, pinned: false });
    return chrome.tabs.remove(tabs.filter((t) => t.id !== tab).map((t) => t.id));
  },
  async 'close-tabs-right'({ tab, win }) {
    const origin = await chrome.tabs.get(tab);
    const tabs = await chrome.tabs.query({ windowId: win });
    return chrome.tabs.remove(tabs.filter((t) => t.index > origin.index).map((t) => t.id));
  },
  async 'close-duplicates'({ tab }) {
    const tabs = await chrome.tabs.query({ windowType: 'normal' });
    // Keep the current tab, then active tabs, then pinned, then leftmost.
    tabs.sort((a, b) =>
      (b.id === tab) - (a.id === tab) || b.active - a.active || b.pinned - a.pinned || a.index - b.index);
    const seen = new Set();
    const dupes = [];
    for (const t of tabs) {
      const key = normUrl(t.url);
      if (seen.has(key)) dupes.push(t.id);
      else seen.add(key);
    }
    if (dupes.length) return chrome.tabs.remove(dupes);
  },
  async 'merge-windows'({ win }) {
    const target = await chrome.windows.get(win);
    const wins = await chrome.windows.getAll({ windowTypes: ['normal'], populate: true });
    for (const w of wins) {
      if (w.id === win || w.incognito !== target.incognito) continue;
      try {
        await chrome.tabs.move(w.tabs.map((t) => t.id), { windowId: win, index: -1 });
      } catch {}
    }
  },
};
