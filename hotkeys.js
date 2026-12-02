// SuperPalette — page hotkeys (content script).
// ⇧3 (Superhuman "#"): close the current tab and jump back to the previously used tab.
// Ignored while typing in a text field, and when the site already handled the key itself.
(() => {
  // Re-injection (extension reload) replaces the old listener, whose runtime is dead.
  window.__paletteHotkeysOff?.();

  // Can be turned off on the settings page.
  let enabled = true;
  const readSetting = (settings) => { enabled = settings?.globalCloseKey !== false; };
  try {
    chrome.storage.sync.get('settings').then((v) => readSetting(v.settings), () => {});
    chrome.storage.onChanged.addListener((c, area) => {
      if (area === 'sync' && c.settings) readSetting(c.settings.newValue);
    });
  } catch {}

  const isEditable = (el) => {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (n.isContentEditable) return true;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName)) return true;
      if (n.getAttribute?.('role') === 'textbox') return true;
    }
    return false;
  };

  const onKeyDown = (e) => {
    if (!enabled || e.code !== 'Digit3' || !e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.defaultPrevented || e.repeat || e.isComposing) return;
    if (isEditable(e.composedPath()[0]) || isEditable(document.activeElement)) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      chrome.runtime.sendMessage({ type: 'command', id: 'close-current' });
    } catch {}
  };

  // Bubble phase on window: the site gets first go (e.g. Gmail's own "#").
  window.addEventListener('keydown', onKeyDown);
  window.__paletteHotkeysOff = () => window.removeEventListener('keydown', onKeyDown);
})();
