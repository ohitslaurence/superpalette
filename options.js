// SuperPalette — settings page. Every change saves immediately to chrome.storage.sync.

const $ = (id) => document.getElementById(id);
const IS_MAC = /Mac/i.test(navigator.userAgentData?.platform || navigator.platform);

let settings = { ...SP.DEFAULTS };
let openTabs = [];

// ---------- saving ----------

let saveTimer, statusTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    await SP.save(settings);
    const s = $('status');
    s.textContent = 'Saved';
    s.classList.add('show');
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => s.classList.remove('show'), 1200);
  }, 250);
}

// ---------- rules ----------

const parsePatterns = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);

function matchCount(rule) {
  if (rule.enabled === false || !rule.name.trim()) return 0;
  const match = SP.matcher([rule]);
  return openTabs.filter((t) => match(t.url)).length;
}

function renderRules() {
  const list = $('rules');
  list.replaceChildren(...settings.rules.map(ruleEl));
  renderPresets();
  renderTest();
}

function ruleEl(rule) {
  const node = $('ruleTpl').content.firstElementChild.cloneNode(true);
  const q = (sel) => node.querySelector(sel);
  const paint = () => {
    node.style.setProperty('--dot', SP.COLORS[rule.color] || SP.COLORS.grey);
    node.classList.toggle('off', rule.enabled === false);
    const n = matchCount(rule);
    q('.rule-count').textContent = n ? `${n} open tab${n === 1 ? '' : 's'}` : '';
  };

  const name = q('.rule-name');
  name.value = rule.name;
  let committedName = rule.name;
  name.addEventListener('input', () => { rule.name = name.value; paint(); renderPresets(); renderTest(); save(); });
  // Renaming a rule renames its existing groups too.
  name.addEventListener('change', async () => {
    const from = committedName, to = rule.name.trim();
    committedName = rule.name;
    if (!from || !to || from === to) return;
    for (const g of await chrome.tabGroups.query({ title: from })) {
      if (g.title === from) chrome.tabGroups.update(g.id, { title: to }).catch(() => {});
    }
  });

  const patterns = q('.rule-patterns');
  patterns.value = rule.patterns.join('\n');
  patterns.rows = Math.max(2, rule.patterns.length);
  patterns.addEventListener('input', () => { rule.patterns = parsePatterns(patterns.value); paint(); renderTest(); save(); });

  const enabled = q('.rule-enabled');
  enabled.checked = rule.enabled !== false;
  enabled.addEventListener('change', () => { rule.enabled = enabled.checked; paint(); renderTest(); save(); });

  q('.rule-delete').addEventListener('click', () => {
    settings.rules = settings.rules.filter((r) => r !== rule);
    renderRules();
    save();
  });

  const swatches = q('.swatches');
  for (const [color, hex] of Object.entries(SP.COLORS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.title = color[0].toUpperCase() + color.slice(1);
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(rule.color === color));
    b.style.setProperty('--dot', hex);
    b.addEventListener('click', async () => {
      rule.color = color;
      swatches.querySelectorAll('.swatch').forEach((s) => s.setAttribute('aria-checked', String(s === b)));
      paint();
      save();
      // Recolour this rule's existing groups.
      for (const g of await chrome.tabGroups.query({})) {
        if (g.title === rule.name) chrome.tabGroups.update(g.id, { color }).catch(() => {});
      }
    });
    swatches.append(b);
  }

  paint();
  return node;
}

function addRule(preset) {
  const rule = SP.newRule(preset ? structuredClone(preset) : {});
  settings.rules.push(rule);
  renderRules();
  save();
  if (!preset) $('rules').lastElementChild?.querySelector('.rule-name').focus();
}

function renderPresets() {
  const have = new Set(settings.rules.map((r) => r.name.trim().toLowerCase()));
  $('presets').replaceChildren(...SP.PRESETS.filter((p) => !have.has(p.name.toLowerCase())).map((p) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn chip';
    b.textContent = `+ GitHub ${p.name}`;
    b.title = p.patterns.join('\n');
    b.addEventListener('click', () => addRule(p));
    return b;
  }));
}

// ---------- URL tester ----------

function renderTest() {
  const url = $('testUrl').value.trim();
  const out = $('testResult');
  if (!url) return out.replaceChildren();
  const full = /^[a-z][\w+.-]*:\/\//i.test(url) ? url : `https://${url}`;
  const rule = SP.matcher(settings.rules)(full);
  if (!rule) return out.replaceChildren('No rule matches');
  const dot = document.createElement('span');
  dot.className = 'dot';
  dot.style.setProperty('--dot', SP.COLORS[rule.color] || SP.COLORS.grey);
  const strong = document.createElement('strong');
  strong.textContent = rule.name;
  out.replaceChildren('Goes to', dot, strong);
}

// ---------- shortcut ----------

async function renderShortcut() {
  const cmd = (await chrome.commands.getAll()).find((c) => c.name === 'open-palette');
  const keys = cmd?.shortcut || '';
  const box = $('shortcut');
  if (!keys) return (box.textContent = 'Not set');
  const parts = IS_MAC ? [...keys] : keys.split('+');
  box.replaceChildren(...parts.map((k) => {
    const el = document.createElement('kbd');
    el.textContent = k;
    return el;
  }));
}

// ---------- boot ----------

(async function init() {
  [settings, openTabs] = await Promise.all([SP.load(), chrome.tabs.query({})]);
  settings.rules = settings.rules.map((r) => SP.newRule(r)); // fill in missing fields

  for (const key of ['autoGroup', 'ungroupOnLeave', 'globalCloseKey']) {
    const box = $(key);
    box.checked = settings[key] !== false;
    box.addEventListener('change', () => { settings[key] = box.checked; save(); });
  }

  $('addRule').addEventListener('click', () => addRule());
  $('testUrl').addEventListener('input', renderTest);
  $('changeShortcut').addEventListener('click', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));
  $('groupNow').addEventListener('click', async () => {
    const res = await chrome.runtime.sendMessage({ type: 'command', id: 'group-tabs-now' });
    const n = res?.result || 0;
    $('groupResult').textContent = res?.ok
      ? (n ? `Moved ${n} tab${n === 1 ? '' : 's'} into groups.` : 'Everything is already grouped.')
      : `Couldn't group tabs: ${res?.error || 'unknown error'}`;
    openTabs = await chrome.tabs.query({});
  });
  $('version').textContent = `Version ${chrome.runtime.getManifest().version}`;

  renderRules();
  renderShortcut();
})();
