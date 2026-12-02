# SuperPalette

Keyboard-first command palette for Helium (works in any Chromium browser). No build step, no deps.

Inspired by [Superhuman](https://superhuman.com): everything one keystroke away. ⌘K to jump anywhere, ⇧3 to close a tab like archiving an email.

## Install

1. Open `helium://extensions` (or `chrome://extensions`)
2. Enable **Developer mode**
3. **Load unpacked** → select this folder
4. Press **⌘K** (Ctrl+Shift+K on Windows/Linux), or click the toolbar icon

Change the shortcut at `chrome://extensions/shortcuts` (or run the "Change SuperPalette Shortcut" command).

## Use

| Key | Action |
| --- | --- |
| type | fuzzy search tabs, bookmarks, history, commands |
| ↑ ↓ / Ctrl+N/P / Ctrl+J/K | move |
| ↵ | open (switches to the tab if the URL is already open) |
| ⌘↵ | open in current tab |
| ⇧↵ | open in new window |
| ⌘⌫ | close the selected tab row (palette stays open) |
| ⇧3 (`#`, empty query) or ⌘⇧⌫ | close the tab you're on, jump to previous tab (Superhuman-style) |
| ⇥ / ⇧⇥ | cycle filter: All · Tabs · Bookmarks · History · Commands |
| `@` `*` `!` `>` | filter prefix: tabs, bookmarks, history, commands |
| esc | clear query → reset filter → close |

**Anywhere on a page (palette closed):** ⇧3 closes the current tab and jumps to the previous one, Superhuman-style.
Ignored while typing in a text field or when the site uses `#` itself (e.g. Gmail). Not available on `helium://` pages or the new tab page.

Empty query shows most-recently-used tabs first, so **⌘K ↵** jumps back to the previous tab.
Results are grouped: Tabs → Bookmarks → Commands → History → Recently Closed → Web.
Typing a domain (`github.com`) offers "Open URL"; anything else falls back to a web search.

## How it works

- Normal pages: an isolated, transparent iframe overlay is injected into the current tab.
- Needs "Site access: On all sites" (granted by default for unpacked extensions).
- Restricted pages (new tab page, `helium://` / `chrome://` pages, Web Store) can't be injected,
  so the palette opens as a small popup window instead.

## Development

```sh
npm test            # e2e: headless Helium + the extension, ~30s (BROWSER_BIN to override)
npm run build       # dist/superpalette-<version>.zip
EXT_DIR=dir npm test  # run the tests against an unzipped build
```

No dependencies, no bundler — the folder *is* the extension. After editing, hit reload on
the extension card in `helium://extensions`.

Release: bump `version` in `manifest.json`, `npm test`, `npm run build`, upload the zip.
