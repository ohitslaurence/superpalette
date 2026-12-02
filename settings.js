// SuperPalette — settings and tab-group rules. Shared by the background worker, palette and
// settings page (plain script, exposes `SP`).
//
// Rule patterns match a URL without its scheme or leading "www.":
//   github.com/*/*/actions   `*` matches one path segment (or part of a host)
//   docs.example.com/**/api  `**` matches anything
// A pattern also matches everything below it (…/actions/runs/123) but not …/actions-old.

var SP = (() => {
  const DEFAULTS = {
    autoGroup: true,        // move tabs into groups by rule as they navigate
    ungroupOnLeave: true,   // take tabs out of a rule's group when they stop matching
    globalCloseKey: true,   // ⇧3 on any page closes the current tab
    rules: [],              // [{ id, name, color, patterns: [], enabled }]
  };

  // Chromium's tab group colours, with swatches for the UI.
  const COLORS = {
    grey: '#7c7f86', blue: '#4c8bf5', red: '#e5534b', yellow: '#e2a400', green: '#2da44e',
    pink: '#e0408a', purple: '#a371f7', cyan: '#1fa5b2', orange: '#f0883e',
  };

  const PRESETS = [
    { name: 'Actions', color: 'purple', patterns: ['github.com/*/*/actions'] },
    { name: 'PRs', color: 'green', patterns: ['github.com/*/*/pull', 'github.com/*/*/pulls', 'github.com/pulls'] },
    { name: 'Issues', color: 'yellow', patterns: ['github.com/*/*/issues', 'github.com/issues'] },
  ];

  const uid = () => Math.random().toString(36).slice(2, 10);
  const newRule = (r = {}) => ({ id: uid(), name: '', color: 'blue', patterns: [], enabled: true, ...r });

  async function load() {
    const { settings } = await chrome.storage.sync.get('settings');
    return { ...DEFAULTS, ...settings };
  }
  const save = (settings) => chrome.storage.sync.set({ settings });

  const urlKey = (url = '') => url.replace(/^[a-z][\w+.-]*:\/\//i, '').replace(/^www\./i, '');

  function compile(pattern) {
    const p = urlKey(pattern.trim()).replace(/\/+$/, '');
    if (!p) return null;
    const body = p
      .split(/(\*\*|\*)/)
      .map((part) =>
        part === '**' ? '.*' : part === '*' ? '[^/?#]*' : part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
      .join('');
    return new RegExp(`^${body}(?:[/?#].*)?$`, 'i');
  }

  const activeRules = (rules) => rules.filter((r) => r.enabled !== false && r.name.trim());

  // Returns url => first matching rule (or null). Only http(s) pages are grouped.
  function matcher(rules) {
    const compiled = activeRules(rules).map((rule) => ({
      rule,
      res: rule.patterns.map(compile).filter(Boolean),
    }));
    return (url) => {
      if (!/^https?:\/\//i.test(url || '')) return null;
      const key = urlKey(url);
      return compiled.find((c) => c.res.some((re) => re.test(key)))?.rule ?? null;
    };
  }

  return { DEFAULTS, COLORS, PRESETS, newRule, load, save, compile, matcher, activeRules };
})();
