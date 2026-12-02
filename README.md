# SuperPalette

A fast, keyboard-first command palette for your browser. Search and switch tabs, bookmarks and
history, and run browser commands without touching the mouse.

Inspired by [Superhuman](https://superhuman.com): everything is one keystroke away. ⌘K jumps
anywhere, and ⇧3 closes a tab the way it archives an email.

Built for [Helium](https://helium.computer). Works in any Chromium browser (Chrome, Arc, Brave, Edge).

![SuperPalette searching tabs, bookmarks and commands](docs/screenshot.png)

- **Instant.** Opens in ~30–50ms, re-ranks in ~5ms per keystroke.
- **Grouped results.** Tabs → Bookmarks → Commands → History → Recently Closed → Web.
- **Fuzzy search** across titles and URLs, with recently used tabs first.
- **Tab triage.** Close tabs from the list, or close the current one from any page.
- **Automatic tab groups.** Rules like "GitHub Actions pages go in *Actions*" sort tabs as you browse.
- **Private.** No network requests, no analytics, nothing leaves your browser.
- **Tiny.** Plain JavaScript, no dependencies, no build step (~24KB).

## Install

SuperPalette isn't on the Chrome Web Store yet, so you load it as an unpacked extension.

### Download a release (easiest)

1. Download `superpalette-<version>.zip` from the
   [latest release](https://github.com/ohitslaurence/superpalette/releases/latest).
2. Unzip it. Keep the folder somewhere permanent: the browser loads it from there.
3. Open `helium://extensions` (or `chrome://extensions`).
4. Turn on **Developer mode** (top right).
5. Click **Load unpacked** and select the unzipped folder.
6. Press **⌘K** (Ctrl+Shift+K on Windows/Linux).

To update, download the new zip, replace the folder's contents, and click the reload icon on
the extension's card.

### From source

```sh
git clone https://github.com/ohitslaurence/superpalette.git
```

Then follow steps 3–6 above, selecting the cloned folder. Update with `git pull` and reload.

### Shortcut

Change the shortcut at `chrome://extensions/shortcuts`, or run **Change SuperPalette Shortcut**
from the palette. If ⌘K doesn't open it, another extension has probably claimed it; set it there.

## Keys

| Key | Action |
| --- | --- |
| type | fuzzy search tabs, bookmarks, history and commands |
| ↑ ↓ / Ctrl+N/P / Ctrl+J/K | move |
| ↵ | open (switches to the tab if the URL is already open) |
| ⌘↵ | open in the current tab |
| ⇧↵ | open in a new window |
| ⌘⌫ | close the selected tab (palette stays open) |
| ⇧3 (empty query) or ⌘⇧⌫ | close the current tab and jump back to the previous one |
| ⇥ / ⇧⇥ | cycle filter: All · Tabs · Bookmarks · History · Commands |
| `@` `*` `!` `>` | filter prefix: tabs, bookmarks, history, commands |
| esc | clear query → reset filter → close |

With an empty query, recently used tabs come first, so **⌘K ↵** jumps back to your previous tab.
Typing a domain (`github.com`) offers to open it; anything else falls back to a web search with
your default search engine.

### ⇧3 anywhere

With the palette closed, ⇧3 on any web page closes the current tab and jumps to the previous one.
It stays out of the way when you're typing in a text field, and when the site already uses `#`
itself (Gmail, for example). It doesn't work on browser pages (`helium://`, `chrome://`, the new
tab page).

## Tab groups

Open the settings page (**SuperPalette Settings** in the palette, or right-click the toolbar icon →
**Options**) and add rules. Each rule is a group name, a colour and one or more URL patterns:

| Group | Patterns |
| --- | --- |
| Actions | `github.com/*/*/actions` |
| PRs | `github.com/*/*/pull`, `github.com/*/*/pulls` |

Any tab whose address matches moves into that group in its window, created when needed. When you
navigate it somewhere else, it leaves again. Groups you make yourself are never touched. `*` matches
one part of the path, `**` matches anything, and a pattern covers everything below it, so
`github.com/*/*/actions` matches `github.com/acme/web/actions/runs/42`. Presets for GitHub Actions,
PRs and Issues are one click away, and there's a box to test a URL against your rules.

In the palette:

- Typing a group's name finds the group (↵ jumps to it) and every tab in it.
- Bookmark folders show up next to bookmarks; ↵ opens the whole folder as one tab group.
- **Group Tabs by Rules** sorts tabs that were already open; **Remove Tab from Group** ungroups the current tab.

### Commands

New tab/window/incognito window, reopen closed tab, close tab, duplicate, reload, hard reload,
back, forward, move tab to new window, pin/unpin, mute/unmute, close other tabs, close tabs to
the right, close duplicate tabs, merge all windows, group tabs by rules, remove tab from group, copy URL, copy as Markdown link, and shortcuts
to history, downloads, bookmarks, extensions and settings.

## Privacy and permissions

SuperPalette makes no network requests and collects nothing. Everything runs locally.

| Permission | Why |
| --- | --- |
| `tabs`, `bookmarks`, `history`, `sessions` | search tabs, bookmarks, history and recently closed tabs |
| `tabGroups` | sort tabs into groups by your rules, and find groups |
| `search` | run web searches with your default search engine |
| `favicon` | show site icons |
| `scripting`, `activeTab`, access to all sites | draw the palette over the current page, and the ⇧3 shortcut |
| `storage` | save your settings, and remember the palette's size so it opens without a jump |

## How it works

On a normal page, a small isolated iframe is injected over the current tab. Browser pages (the new
tab page, `helium://` / `chrome://` pages, the Web Store) can't be injected, so there the palette
opens as a small popup window instead.

## Development

```sh
npm test               # end-to-end tests in headless Helium, ~40s
npm run build          # dist/superpalette-<version>.zip
BROWSER_BIN=/path/to/chromium npm test   # use another Chromium browser
EXT_DIR=dir npm test   # test an unzipped build
```

No dependencies, no bundler: the folder *is* the extension. Needs Node 22+ for the tests.
After editing, click reload on the extension card.

Release: bump `version` in `manifest.json` and `package.json`, run `npm test` and `npm run build`, then attach the
zip to a GitHub release.

## License

[MIT](LICENSE)
