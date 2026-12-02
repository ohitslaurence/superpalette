// SuperPalette — UI. Runs as an extension page, either inside an overlay iframe or a popup window.

const params = new URLSearchParams(location.search);
const MODE = params.get('mode') === 'window' ? 'window' : 'overlay';
const ORIGIN_TAB = Number(params.get('tab')) || null;
const ORIGIN_WIN = Number(params.get('win')) || null;
const IS_MAC = /Mac/i.test(navigator.userAgentData?.platform || navigator.platform);
const MOD = IS_MAC ? '⌘' : 'Ctrl';
document.documentElement.dataset.mode = MODE;

const $ = (id) => document.getElementById(id);
const input = $('q');
const listEl = $('list');
const scopesEl = $('scopes');

// ---------- config ----------

const SCOPES = [
  { id: 'all', label: 'All', placeholder: 'Search tabs, bookmarks, history…' },
  { id: 'tab', label: 'Tabs', prefix: '@', placeholder: 'Search open tabs…' },
  { id: 'bookmark', label: 'Bookmarks', prefix: '*', placeholder: 'Search bookmarks…' },
  { id: 'history', label: 'History', prefix: '!', placeholder: 'Search history…' },
  { id: 'command', label: 'Commands', prefix: '>', placeholder: 'Run a command…' },
];
const PREFIXES = Object.fromEntries(SCOPES.filter((s) => s.prefix).map((s) => [s.prefix, s.id]));

const KIND = {
  tab: { tag: 'Tab', action: 'Switch to Tab', boost: 18 },
  group: { tag: 'Tab Group', action: 'Switch to Group', boost: 16 },
  folder: { tag: 'Folder', action: 'Open as Group', boost: 8 },
  command: { tag: 'Command', action: 'Run', boost: 12 },
  bookmark: { tag: 'Bookmark', action: 'Open', boost: 10 },
  closed: { tag: 'Recently Closed', action: 'Reopen', boost: 4 },
  history: { tag: 'History', action: 'Open', boost: 0 },
  url: { tag: '', action: 'Open URL', boost: 0 },
  search: { tag: '', action: 'Search', boost: 0 },
};

const COMMANDS = [
  { id: 'new-tab', title: 'New Tab', icon: 'plus', keys: 'create open blank' },
  { id: 'new-window', title: 'New Window', icon: 'window' },
  { id: 'new-incognito', title: 'New Incognito Window', icon: 'incognito', keys: 'private' },
  { id: 'reopen-closed', title: 'Reopen Closed Tab', icon: 'undo', keys: 'restore undo' },
  { id: 'close-tab', title: 'Close Tab', icon: 'x' },
  { id: 'duplicate', title: 'Duplicate Tab', icon: 'copy', keys: 'clone' },
  { id: 'toggle-pin', title: (t) => (t?.pinned ? 'Unpin Tab' : 'Pin Tab'), icon: 'pin' },
  { id: 'toggle-mute', title: (t) => (t?.mutedInfo?.muted ? 'Unmute Tab' : 'Mute Tab'), icon: 'volume', keys: 'sound audio silence' },
  { id: 'reload', title: 'Reload Page', icon: 'refresh', keys: 'refresh' },
  { id: 'hard-reload', title: 'Hard Reload', icon: 'refresh', keys: 'refresh bypass cache' },
  { id: 'go-back', title: 'Go Back', icon: 'left', keys: 'previous history' },
  { id: 'go-forward', title: 'Go Forward', icon: 'right', keys: 'next history' },
  { id: 'copy-url', title: 'Copy URL', icon: 'link', local: true, keys: 'clipboard address link' },
  { id: 'copy-markdown', title: 'Copy as Markdown Link', icon: 'link', local: true, keys: 'clipboard md' },
  { id: 'group-tabs-now', title: 'Group Tabs by Rules', icon: 'layers', keys: 'tab groups organize sort tidy' },
  { id: 'ungroup-tab', title: 'Remove Tab from Group', icon: 'x', keys: 'ungroup tab group' },
  { id: 'extension-settings', title: 'SuperPalette Settings', icon: 'settings', keys: 'preferences options rules tab groups' },
  { id: 'move-to-new-window', title: 'Move Tab to New Window', icon: 'external', keys: 'detach pop out' },
  { id: 'merge-windows', title: 'Merge All Windows', icon: 'layers', keys: 'combine gather join' },
  { id: 'close-other-tabs', title: 'Close Other Tabs', icon: 'x', keys: 'only' },
  { id: 'close-tabs-right', title: 'Close Tabs to the Right', icon: 'x' },
  { id: 'close-duplicates', title: 'Close Duplicate Tabs', icon: 'x', keys: 'dedupe clean tidy' },
  { id: 'open-history', title: 'Open History', icon: 'clock', url: 'chrome://history' },
  { id: 'open-downloads', title: 'Open Downloads', icon: 'download', url: 'chrome://downloads' },
  { id: 'open-bookmarks', title: 'Open Bookmark Manager', icon: 'bookmark', url: 'chrome://bookmarks' },
  { id: 'open-extensions', title: 'Open Extensions', icon: 'puzzle', url: 'chrome://extensions', keys: 'addons plugins' },
  { id: 'open-settings', title: 'Open Settings', icon: 'settings', url: 'chrome://settings', keys: 'preferences' },
  { id: 'open-shortcuts', title: 'Change SuperPalette Shortcut', icon: 'keyboard', url: 'chrome://extensions/shortcuts', keys: 'keyboard hotkey keybinding' },
];

const ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  window: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/>',
  incognito: '<circle cx="7" cy="16" r="3"/><circle cx="17" cy="16" r="3"/><path d="M10 16h4M3 11h18M6 11l2-6h8l2 6"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-4"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  pin: '<path d="M12 17v5M9 3h6l-1 7 4 4H6l4-4z"/>',
  volume: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
  muted: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6M16 9l6 6"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>',
  left: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  right: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  bookmark: '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
  puzzle: '<path d="M4 8h3.5a2.5 2.5 0 1 1 5 0H16v3.5a2.5 2.5 0 1 1 0 5V20H4z"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  settings: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  windowSmall: '<rect x="3" y="4" width="18" height="16" rx="2"/>',
};

// ---------- state ----------

const state = {
  scope: 'all',
  originTab: null,
  tabs: [],
  groups: [],
  commands: [],
  bookmarks: [],
  folders: [],
  historyMap: new Map(),
  history: [],
  closed: [],
  openUrls: new Set(),
  bookmarkUrls: new Set(),
  results: [],
  sel: 0,
};

// ---------- helpers ----------

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else node.setAttribute(k, v);
  }
  for (const c of children) if (c != null && c !== false) node.append(c);
  return node;
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[name] || ICONS.globe;
  return svg;
}

const kbd = (k) => el('kbd', {}, k);
const groupDot = (color, size = '') =>
  el('span', { class: `dot ${size}`, style: `--dot:${SP.COLORS[color] || SP.COLORS.grey}` });
const favicon = (url) =>
  `${chrome.runtime.getURL('/_favicon/')}?pageUrl=${encodeURIComponent(url)}&size=32`;
const prettyUrl = (url = '') =>
  url.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');
const normUrl = (url = '') => url.replace(/#.*$/, '').replace(/\/$/, '');

function looksLikeUrl(q) {
  if (/\s/.test(q)) return false;
  if (/^(https?|file|chrome|helium|about):/i.test(q)) return true;
  if (/^localhost(:\d+)?(\/.*)?$/i.test(q)) return true;
  return /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(:\d+)?(\/\S*)?$/i.test(q);
}
const toUrl = (q) => (/^[a-z][\w+.-]*:/i.test(q) ? q : `${/^localhost/i.test(q) ? 'http' : 'https'}://${q}`);

const send = (msg) => chrome.runtime.sendMessage({ ...msg, ctx: { tab: ORIGIN_TAB, win: ORIGIN_WIN } });

// ---------- fuzzy matching ----------

const isBoundary = (s, i) =>
  i === 0 || /[\s\-_./:#?=&|·]/.test(s[i - 1]) || (/[a-z]/.test(s[i - 1]) && /[A-Z]/.test(s[i]));

function fuzzy(q, text) {
  if (!text) return null;
  const t = text.toLowerCase();
  const at = t.indexOf(q);
  if (at !== -1) {
    let score = 100 + q.length * 4 - Math.min(at, 30);
    if (at === 0) score += 40;
    else if (isBoundary(text, at)) score += 25;
    return { score, idx: Array.from({ length: q.length }, (_, k) => at + k) };
  }
  let from = 0, prev = -2, score = 0;
  const idx = [];
  for (const ch of q) {
    const j = t.indexOf(ch, from);
    if (j === -1) return null;
    score += 1;
    if (j === prev + 1) score += 6;
    if (isBoundary(text, j)) score += 8;
    score -= Math.min(j - from, 12) * 0.5;
    idx.push(j);
    prev = j;
    from = j + 1;
  }
  return score >= q.length * 2.5 ? { score, idx } : null;
}

function match(item, tokens) {
  let total = 0;
  const hl = [];
  for (const tok of tokens) {
    const a = fuzzy(tok, item.title);
    const b = item.url ? fuzzy(tok, item.urlText) : null;
    const c = item.extra ? fuzzy(tok, item.extra) : null;
    const sa = a ? a.score : -1;
    const sb = b ? b.score * 0.75 : -1;
    const sc = c ? c.score * 0.6 : -1;
    const best = Math.max(sa, sb, sc);
    if (best < 0) return null;
    total += best;
    if (a && sa === best) hl.push(...a.idx);
  }
  return { score: total, hl };
}

// ---------- data ----------

async function loadTabs() {
  const [tabs, wins, groups] = await Promise.all([
    chrome.tabs.query({ windowType: 'normal' }),
    chrome.windows.getAll({ windowTypes: ['normal'] }),
    chrome.tabGroups.query({}),
  ]);
  const winNo = new Map(wins.map((w, i) => [w.id, i + 1]));
  const multi = wins.length > 1;
  const groupById = new Map(groups.map((g) => [g.id, g]));
  state.originTab = tabs.find((t) => t.id === ORIGIN_TAB) || null;
  tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  for (const t of tabs) t.url ||= t.pendingUrl || ''; // still loading its first page
  state.tabs = tabs.map((t, rank) => {
    const group = groupById.get(t.groupId) || null;
    return {
      kind: 'tab',
      key: `tab:${t.id}`,
      title: t.title || prettyUrl(t.url),
      url: t.url,
      urlText: prettyUrl(t.url),
      sub: prettyUrl(t.url),
      extra: group?.title || '',
      icon: t.favIconUrl && /^(https?|data):/.test(t.favIconUrl) ? t.favIconUrl : favicon(t.url),
      tab: t,
      group,
      rank,
      current: t.id === ORIGIN_TAB,
      window: multi ? `Window ${winNo.get(t.windowId)}` : null,
    };
  });
  state.groups = groups.map((g) => {
    const members = state.tabs.filter((t) => t.tab.groupId === g.id);
    const n = members.length;
    return {
      kind: 'group',
      key: `group:${g.id}`,
      title: g.title || 'Unnamed group',
      sub: [`${n} tab${n === 1 ? '' : 's'}`, g.collapsed ? 'collapsed' : '', multi ? `Window ${winNo.get(g.windowId)}` : '']
        .filter(Boolean).join('  ·  '),
      extra: members.slice(0, 20).map((t) => t.title).join(' '),
      dot: g.color,
      groupId: g.id,
      rank: Math.min(...members.map((t) => t.rank), 99),
    };
  });
  state.openUrls = new Set(tabs.map((t) => normUrl(t.url)));
  state.commands = COMMANDS.map((c) => ({
    kind: 'command',
    key: `cmd:${c.id}`,
    title: typeof c.title === 'function' ? c.title(state.originTab) : c.title,
    extra: c.keys,
    glyph: c.icon,
    cmd: c,
  }));
}

async function loadBookmarks() {
  const [root] = await chrome.bookmarks.getTree();
  const out = [];
  const walk = (n, path, depth) => {
    if (n.url) {
      if (n.url.startsWith('javascript:')) return;
      const folder = path.join(' / ');
      out.push({
        kind: 'bookmark',
        key: `bm:${n.id}`,
        title: n.title || prettyUrl(n.url),
        url: n.url,
        urlText: prettyUrl(n.url),
        sub: folder ? `${folder}  ·  ${prettyUrl(n.url)}` : prettyUrl(n.url),
        extra: folder,
        icon: favicon(n.url),
        added: n.dateAdded || 0,
      });
      return;
    }
    const next = depth >= 2 && n.title ? [...path, n.title] : path;
    const before = out.length;
    for (const c of n.children || []) walk(c, next, depth + 1);
    const links = out.length - before; // links in this folder and its subfolders
    // Your own folders (not the bookmarks bar itself) can be opened as a tab group.
    if (depth >= 2 && n.title && links > 0) {
      folders.push({
        kind: 'folder',
        key: `folder:${n.id}`,
        title: n.title,
        sub: `${path.length ? `${path.join(' / ')}  ·  ` : ''}${links} link${links === 1 ? '' : 's'}`,
        extra: path.join(' / '),
        glyph: 'folder',
        folderId: n.id,
      });
    }
  };
  const folders = [];
  walk(root, [], 0);
  state.bookmarks = out;
  state.folders = folders;
  state.bookmarkUrls = new Set(out.map((b) => normUrl(b.url)));
}

const historyItem = (h) => ({
  kind: 'history',
  key: `hist:${h.url}`,
  title: h.title || prettyUrl(h.url),
  url: h.url,
  urlText: prettyUrl(h.url),
  sub: prettyUrl(h.url),
  icon: favicon(h.url),
  visits: h.visitCount || 0,
  last: h.lastVisitTime || 0,
});

async function loadHistory() {
  const res = await chrome.history.search({
    text: '',
    startTime: Date.now() - 1000 * 60 * 60 * 24 * 90,
    maxResults: 1500,
  });
  for (const h of res) if (!state.historyMap.has(h.url)) state.historyMap.set(h.url, historyItem(h));
  syncHistory();
}

function syncHistory() {
  state.history = [...state.historyMap.values()].sort((a, b) => b.last - a.last);
}

async function loadClosed() {
  const entries = await chrome.sessions.getRecentlyClosed({ maxResults: 10 });
  state.closed = entries
    .map((e) => {
      if (e.tab) {
        return {
          kind: 'closed',
          key: `closed:${e.tab.sessionId}`,
          title: e.tab.title || prettyUrl(e.tab.url),
          url: e.tab.url,
          urlText: prettyUrl(e.tab.url),
          sub: prettyUrl(e.tab.url),
          icon: favicon(e.tab.url),
          sessionId: e.tab.sessionId,
        };
      }
      if (e.window) {
        const n = e.window.tabs?.length || 0;
        return {
          kind: 'closed',
          key: `closed:${e.window.sessionId}`,
          title: `Window with ${n} tab${n === 1 ? '' : 's'}`,
          sub: e.window.tabs?.slice(0, 3).map((t) => t.title).join(', '),
          glyph: 'windowSmall',
          sessionId: e.window.sessionId,
        };
      }
      return null;
    })
    .filter(Boolean);
}

let historyTimer;
function searchHistory() {
  clearTimeout(historyTimer);
  const q = input.value.trim();
  if (q.length < 2 || !['all', 'history'].includes(state.scope)) return;
  historyTimer = setTimeout(async () => {
    const res = await chrome.history.search({ text: q, startTime: 0, maxResults: 200 });
    let added = false;
    for (const h of res) {
      if (!state.historyMap.has(h.url)) {
        state.historyMap.set(h.url, historyItem(h));
        added = true;
      }
    }
    if (added && input.value.trim() === q) {
      syncHistory();
      render(selectedKey());
    }
  }, 120);
}

// ---------- results ----------

function pool(scope) {
  switch (scope) {
    case 'tab': return [...state.tabs, ...state.groups];
    case 'bookmark': return [...state.bookmarks, ...state.folders];
    case 'history': return state.history;
    case 'command': return state.commands;
    default: {
      // Hide history that duplicates an open tab or a bookmark.
      const hist = state.history.filter(
        (h) => !state.openUrls.has(normUrl(h.url)) && !state.bookmarkUrls.has(normUrl(h.url)));
      return [...state.tabs, ...state.groups, ...state.commands, ...state.bookmarks, ...state.folders,
        ...state.closed.filter((c) => c.url), ...hist];
    }
  }
}

function boost(item) {
  let b = KIND[item.kind].boost;
  if (item.kind === 'tab') b += item.current ? -40 : -Math.min(item.rank, 20) * 0.4;
  if (item.kind === 'group') b -= Math.min(item.rank, 20) * 0.4;
  if (item.kind === 'history') {
    b += Math.min(item.visits, 30) * 0.4;
    const days = (Date.now() - item.last) / 86400000;
    b += Math.max(0, 8 - days);
  }
  return b;
}

function emptyResults(scope) {
  const tabsMru = [...state.tabs.filter((t) => !t.current), ...state.tabs.filter((t) => t.current)];
  switch (scope) {
    case 'tab': return [{ header: 'Open Tabs' }, ...tabsMru];
    case 'bookmark':
      return [{ header: 'Recently Added' }, ...[...state.bookmarks].sort((a, b) => b.added - a.added).slice(0, 100)];
    case 'history': return [{ header: 'Recent' }, ...state.history.slice(0, 100)];
    case 'command': return [{ header: 'Commands' }, ...state.commands];
    default: {
      const out = [];
      const tabs = tabsMru.filter((t) => !t.current).slice(0, 8);
      if (tabs.length) out.push({ header: 'Recent Tabs' }, ...tabs);
      const closed = state.closed.slice(0, 4);
      if (closed.length) out.push({ header: 'Recently Closed' }, ...closed);
      if (out.length < 6) out.push({ header: 'Commands' }, ...state.commands.slice(0, 5));
      return out;
    }
  }
}

function compute() {
  const raw = input.value.trim();
  const scope = state.scope;
  if (!raw) return emptyResults(scope);

  const tokens = raw.toLowerCase().split(/\s+/).filter(Boolean);
  const scored = [];
  for (const item of pool(scope)) {
    const m = match(item, tokens);
    if (m) scored.push({ ...item, score: m.score + boost(item), hl: m.hl });
  }
  scored.sort((a, b) => b.score - a.score);

  const out = [];
  if ((scope === 'all' || scope === 'history') && looksLikeUrl(raw)) {
    const url = toUrl(raw);
    out.push({ header: 'Go to' }, { kind: 'url', key: 'url', title: url, sub: 'Open URL', glyph: 'external', url });
  }

  if (scope === 'all') {
    // Grouped by type in a fixed order; each group ranked by score and capped.
    for (const g of GROUPS) {
      const items = scored.filter((s) => g.kinds.includes(s.kind));
      if (!items.length) continue;
      out.push({ header: g.label, more: items.length - g.cap }, ...items.slice(0, g.cap));
    }
  } else {
    out.push(...scored.slice(0, 80));
  }

  if (scope === 'all' || !scored.length) {
    out.push({ header: 'Web' }, {
      kind: 'search',
      key: 'search',
      title: `Search the web for “${raw}”`,
      sub: 'Default search engine',
      glyph: 'search',
      query: raw,
    });
  }
  return out;
}

const GROUPS = [
  { kinds: ['tab'], label: 'Tabs', cap: 6 },
  { kinds: ['group'], label: 'Tab Groups', cap: 3 },
  { kinds: ['bookmark', 'folder'], label: 'Bookmarks', cap: 5 },
  { kinds: ['command'], label: 'Commands', cap: 4 },
  { kinds: ['history'], label: 'History', cap: 5 },
  { kinds: ['closed'], label: 'Recently Closed', cap: 3 },
];

// ---------- rendering ----------

function highlight(text, idx) {
  if (!idx?.length) return text;
  const set = new Set(idx);
  const frag = document.createDocumentFragment();
  let buf = '', on = false;
  const flush = () => {
    if (!buf) return;
    frag.append(on ? el('mark', {}, buf) : buf);
    buf = '';
  };
  for (let i = 0; i < text.length; i++) {
    const hit = set.has(i);
    if (hit !== on) { flush(); on = hit; }
    buf += text[i];
  }
  flush();
  return frag;
}

function rowEl(item, i) {
  const row = el('div', { class: 'row', role: 'option', id: `r${i}` });

  const ico = el('div', { class: 'ico' });
  if (item.icon) {
    const img = new Image();
    img.src = item.icon;
    img.alt = '';
    img.decoding = 'async';
    img.onerror = () => img.replaceWith(icon('globe'));
    ico.append(img);
  } else if (item.dot) {
    ico.append(groupDot(item.dot, 'lg'));
  } else {
    ico.append(icon(item.glyph));
  }

  const text = el('div', { class: 'text' },
    el('div', { class: 'title' }, highlight(item.title, item.hl)),
    item.sub ? el('div', { class: 'sub' }, item.sub) : null,
  );

  const meta = el('div', { class: 'meta' });
  if (item.kind === 'tab') {
    const t = item.tab;
    if (item.current) meta.append(el('span', { class: 'badge' }, 'Current'));
    if (item.group) meta.append(el('span', { class: 'badge group' }, groupDot(item.group.color), item.group.title || 'Group'));
    if (t.pinned) meta.append(el('span', { class: 'badge', title: 'Pinned' }, icon('pin')));
    if (t.mutedInfo?.muted) meta.append(el('span', { class: 'badge', title: 'Muted' }, icon('muted')));
    else if (t.audible) meta.append(el('span', { class: 'badge', title: 'Playing audio' }, icon('volume')));
    if (item.window) meta.append(el('span', { class: 'badge' }, item.window));
  }
  const kind = KIND[item.kind];
  meta.append(el('span', { class: 'act' }, kind.action, kbd('↵')));
  if (item.kind === 'tab') {
    const close = el('button', { class: 'close', title: `Close tab (${MOD}⌫)`, tabindex: '-1' }, icon('x'));
    close.addEventListener('mousedown', (e) => e.preventDefault());
    close.addEventListener('click', (e) => {
      e.stopPropagation();
      closeTab(item);
    });
    meta.append(close);
  }

  row.append(ico, text, meta);
  row.addEventListener('mousemove', (e) => {
    if (e.clientX === lastMouse.x && e.clientY === lastMouse.y) return;
    lastMouse = { x: e.clientX, y: e.clientY };
    if (state.sel !== i) select(i, false);
  });
  row.addEventListener('mousedown', (e) => e.preventDefault());
  row.addEventListener('click', (e) => run(item, disposition(e)));
  return row;
}
let lastMouse = { x: -1, y: -1 };

function render(keepKey = null) {
  const entries = compute();
  state.results = entries.filter((e) => !e.header);

  const frag = document.createDocumentFragment();
  let i = 0;
  for (const e of entries) {
    if (e.header) {
      frag.append(el('div', { class: 'section' },
        el('span', {}, e.header),
        e.more > 0 ? el('span', { class: 'more' }, `+${e.more} more`) : null));
    }
    else frag.append(rowEl(e, i++));
  }
  if (!state.results.length) {
    frag.append(el('div', { class: 'empty' }, input.value.trim() ? 'No results' : 'Nothing here yet'));
  }
  listEl.replaceChildren(frag);

  let sel = 0;
  if (keepKey) {
    const found = state.results.findIndex((r) => r.key === keepKey);
    if (found >= 0) sel = found;
  }
  state.sel = -1;
  select(sel, true);
  if (!keepKey) listEl.scrollTop = 0;
  postHeight();
}

// Overlay: tell the page how tall the panel wants to be (it clamps to the viewport).
function postHeight() {
  if (MODE !== 'overlay') return;
  const panel = document.querySelector('.panel');
  let h = 0;
  for (const child of panel.children) {
    if (child.classList.contains('toast')) continue;
    h += child === listEl ? listEl.scrollHeight : child.offsetHeight;
  }
  parent.postMessage({ type: 'palette:height', height: h }, '*');
  // Remember the opening view's height so the next open starts at the right size.
  if (!input.value.trim() && state.scope === 'all' && h !== lastPosted) {
    lastPosted = h;
    chrome.storage.session.set({ panelHeight: h }).catch(() => {});
  }
}
let lastPosted = 0;

function select(i, scroll = true) {
  const n = state.results.length;
  if (!n) return;
  i = Math.max(0, Math.min(n - 1, i));
  document.getElementById(`r${state.sel}`)?.classList.remove('sel');
  state.sel = i;
  const row = document.getElementById(`r${i}`);
  row?.classList.add('sel');
  input.setAttribute('aria-activedescendant', `r${i}`);
  if (scroll) row?.scrollIntoView({ block: 'nearest' });
}

const selectedKey = () => state.results[state.sel]?.key ?? null;

function renderScopes() {
  scopesEl.replaceChildren(
    ...SCOPES.map((s) => {
      const b = el('button', { class: `scope${s.id === state.scope ? ' on' : ''}`, type: 'button', tabindex: '-1', role: 'tab' },
        s.label, s.prefix ? el('span', { class: 'pfx' }, s.prefix) : null);
      b.addEventListener('mousedown', (e) => {
        e.preventDefault();
        setScope(s.id);
      });
      return b;
    }),
  );
}

function setScope(id) {
  state.scope = id;
  input.placeholder = SCOPES.find((s) => s.id === id).placeholder;
  renderScopes();
  render();
  searchHistory();
}

function renderFooter() {
  const hint = (keys, label, cls = '') => el('span', { class: cls }, ...keys.map(kbd), label);
  $('footer').replaceChildren(
    hint(['↑', '↓'], 'Navigate'),
    hint(['↵'], 'Open'),
    hint([MOD, '⌫'], 'Close selected', 'opt'),
    hint(['⇧', '3'], 'Close current', 'opt'),
    el('span', { class: 'spacer' }),
    hint(['⇥'], 'Filter'),
    hint(['esc'], 'Close'),
  );
}

// ---------- actions ----------

const disposition = (e) => (e.shiftKey ? 'window' : e.metaKey || e.ctrlKey ? 'current' : 'default');

async function run(item, d = 'default') {
  if (!item) return;
  try {
    switch (item.kind) {
      case 'tab':
        await send({ type: 'activate-tab', tabId: item.tab.id, windowId: item.tab.windowId });
        break;
      case 'bookmark':
      case 'history':
      case 'url':
        await send({ type: 'open-url', url: item.url, disposition: d });
        break;
      case 'closed':
        await send({ type: 'restore', sessionId: item.sessionId });
        break;
      case 'group':
        await send({ type: 'activate-group', groupId: item.groupId });
        break;
      case 'folder':
        await send({ type: 'open-folder', folderId: item.folderId });
        break;
      case 'search':
        await send({ type: 'search', text: item.query, disposition: d });
        break;
      case 'command': {
        const c = item.cmd;
        if (c.local) await runLocal(c.id);
        else if (c.url) await send({ type: 'open-url', url: c.url, disposition: 'default' });
        else await send({ type: 'command', id: c.id });
        break;
      }
    }
  } finally {
    close();
  }
}

async function runLocal(id) {
  const t = state.originTab;
  if (!t) return;
  const text = id === 'copy-markdown' ? `[${t.title}](${t.url})` : t.url;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = el('textarea', {}, text);
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

async function closeTab(item) {
  const next = state.results[state.sel + 1]?.key ?? state.results[state.sel - 1]?.key ?? null;
  const res = await send({ type: 'close-tab', tabId: item.tab.id });
  if (!res?.ok) return toast(`Couldn't close tab: ${res?.error || 'unknown error'}`);
  if (item.current) return close();
  await loadTabs();
  render(next);
  toast(`Closed “${item.title}”`);
}

let toastTimer;
function toast(text) {
  let t = document.querySelector('.toast');
  if (!t) document.querySelector('.panel').append((t = el('div', { class: 'toast', role: 'status' })));
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1600);
}

let closing = false;
function close() {
  if (closing) return;
  closing = true;
  if (MODE === 'window') window.close();
  else parent.postMessage({ type: 'palette:close' }, '*');
}

// ---------- events ----------

input.addEventListener('input', () => {
  const v = input.value;
  if (state.scope === 'all' && PREFIXES[v[0]]) {
    input.value = v.slice(1).trimStart();
    setScope(PREFIXES[v[0]]);
    return;
  }
  render();
  searchHistory();
});

// Close the tab you're on: ⇧3 (Superhuman "#") while the query is empty, or ⌘⇧⌫ anytime.
// Uses e.code so it works on layouts where ⇧3 isn't "#" (e.g. UK "£").
const isCloseCurrentKey = (e) => {
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.shiftKey && e.key === 'Backspace') return true;
  return !mod && !e.altKey && e.shiftKey && e.code === 'Digit3' && !input.value;
};
// ⌘⌫: close the selected tab row, palette stays open.
const isCloseTabKey = (e) => (e.metaKey || e.ctrlKey) && !e.shiftKey && e.key === 'Backspace';

input.addEventListener('keydown', (e) => {
  const mod = e.metaKey || e.ctrlKey;
  const key = e.key;
  let handled = true;

  if (key === 'ArrowDown' || (e.ctrlKey && (key === 'n' || key === 'j'))) select(state.sel + 1);
  else if (key === 'ArrowUp' || (e.ctrlKey && (key === 'p' || key === 'k'))) select(state.sel - 1);
  else if (key === 'PageDown') select(state.sel + 8);
  else if (key === 'PageUp') select(state.sel - 8);
  else if (key === 'Enter') run(state.results[state.sel], disposition(e));
  else if (key === 'Tab') {
    const i = SCOPES.findIndex((s) => s.id === state.scope);
    setScope(SCOPES[(i + (e.shiftKey ? -1 : 1) + SCOPES.length) % SCOPES.length].id);
  } else if (key === 'Escape') {
    if (input.value) { input.value = ''; render(); }
    else if (state.scope !== 'all') setScope('all');
    else close();
  } else if (isCloseCurrentKey(e)) {
    send({ type: 'command', id: 'close-current' }).finally(close);
  } else if (isCloseTabKey(e)) {
    const item = state.results[state.sel];
    if (item?.kind === 'tab') closeTab(item);
    else toast('Select a tab to close it');
  } else if (key === 'Backspace' && !input.value && state.scope !== 'all') {
    setScope('all');
  } else handled = false;

  if (handled) e.preventDefault();
});

document.addEventListener('mousedown', (e) => {
  if (e.target !== input && !e.target.closest('.close')) e.preventDefault();
});

if (MODE === 'window') window.addEventListener('blur', close);
else document.addEventListener('visibilitychange', () => document.hidden && close());

// Focus is racy in a cross-origin iframe: keep asking the page to focus us until the input has it.
function grabFocus() {
  let tries = 0;
  const tick = () => {
    if (document.hasFocus() && document.activeElement === input) return;
    if (MODE === 'overlay') parent.postMessage({ type: 'palette:focus' }, '*');
    window.focus();
    input.focus({ preventScroll: true });
    if (++tries < 40) setTimeout(tick, 25);
  };
  tick();
}
window.addEventListener('focus', () => input.focus({ preventScroll: true }));
window.addEventListener('blur', () => { if (MODE === 'overlay' && !closing) setTimeout(grabFocus, 0); });

// ---------- boot ----------

(async function init() {
  renderScopes();
  renderFooter();
  grabFocus();
  // Everything the opening view shows, in one render (no reflow as sources trickle in).
  await Promise.all([loadTabs(), loadClosed().catch((err) => console.warn('[palette]', err))]);
  render();
  // Bookmarks and history only matter once you type; re-render only if you already have.
  for (const p of [loadBookmarks(), loadHistory()]) {
    p.then(() => { if (input.value.trim()) render(selectedKey()); })
      .catch((err) => console.warn('[palette]', err));
  }
})();
