<div align="center">

<img src="docs/logo.png" width="88" height="88" alt="TimeFlow History icon">

# TimeFlow History

**Browse Chrome history in a toolbar popup or side panel**

[简体中文](README.md) · English

[![CI](https://github.com/Tiyaaa3/timeflow-history/actions/workflows/ci.yml/badge.svg)](https://github.com/Tiyaaa3/timeflow-history/actions/workflows/ci.yml)
Desktop Chrome 141+ · [Privacy](PRIVACY.en.md) · [MIT license](LICENSE)

</div>

Click the clock in the Chrome toolbar to search your history, switch to an open tab, or reopen a tab you just closed. Click the pin to keep your history alongside the page you're reading.

**The pages you viewed most recently appear first.** Switch back to a tab and it moves to the top of today's list without a reload. This changes the order only in TimeFlow.

| Recently viewed | Search | Recently closed |
| :---: | :---: | :---: |
| <img src="docs/screenshots/history.png" width="320" alt="History grouped by date in the popup"> | <img src="docs/screenshots/search.png" width="286" alt="Highlighted matches in the dark side panel"> | <img src="docs/screenshots/closed.png" width="286" alt="An expanded window with individual tabs available to restore"> |

The screenshots use fictional pages and sessions. The extension interface is currently in Simplified Chinese.

## Installation

Both installation methods require desktop Chrome 141 or later.

- **Packaged extension** — Download `timeflow-history-<version>.zip` from [Releases](https://github.com/Tiyaaa3/timeflow-history/releases) and extract it to a permanent folder. If only source archives are available, follow the build instructions below.
- **Source code** — Install Node.js 22 or later, then run `npm ci` and `npm run build` in the source directory. To start from a Git clone, use the following commands.

```sh
git clone https://github.com/Tiyaaa3/timeflow-history.git
cd timeflow-history
npm ci
npm run build
```

1. Open `chrome://extensions/` in Chrome and enable **Developer mode**.
2. Click **Load unpacked**. For a packaged extension, select the extracted folder containing `manifest.json`. For a source build, select `dist/`.
3. Pin TimeFlow History in the extensions menu and click the clock icon.

**To upgrade**, replace the extension files in the same directory and click **Reload** at `chrome://extensions/`.

## Using TimeFlow

All normal windows in the same Chrome profile share browsing history. When you click a result, TimeFlow looks for an open tab in the current window only.

| Goal | Action |
| --- | --- |
| Find a page | Type part of its title or URL. Scroll down for older entries. Click a date to collapse or expand that day. |
| Open a page | Click a result to switch to a matching tab in this window. If there’s no match, TimeFlow opens a new tab. |
| Open in the background | Middle-click or Ctrl+click a result. |
| Restore a closed tab | Under 最近关闭 (Recently closed), click the arrow beside a window and choose a tab. Clicking the window title restores the entire window. |
| Copy a link | Right-click a result and choose 复制链接 (Copy link). |
| Delete a visit | Right-click a result and choose 在 Chrome 历史记录中查看 (View in Chrome history). Check the URL and date in Chrome before deleting. |

**Keyboard shortcuts**　Ctrl+F selects the search text. Use ↑ and ↓ to move focus. After typing a query, press Enter to open the first history result. When searching Recently closed, press Enter once to select a result and again to restore it. Esc dismisses the menu, clears the query, then closes the popup.

## Why can the list differ from Chrome's?

- **Order.** TimeFlow remembers when you switch back to a tab. When it detects a page opening in the background, it waits until you view the page to move it to the top. TimeFlow keeps up to 256 temporary markers. When a marker is replaced, the browser restarts or the extension reloads, affected pages revert to Chrome’s visit times.
- **Duplicates.** History shows HTTP and HTTPS pages. For each local day, TimeFlow shows the latest match for a URL or for pages with the same hostname and full title. To distinguish pages with the same title, search for a unique part of the URL.
- **Dates.** If you return to a tab on a later day, TimeFlow can show a different date from Chrome’s original visit. Check the date in Chrome before deleting a visit.

## Data and development

TimeFlow processes browsing data locally. It sends no browsing data to the developer, injects no scripts into websites and does not run in Incognito. A new installation creates no separate history database. The [privacy notice](PRIVACY.en.md) covers all six permissions, temporary storage and legacy data cleanup.

Run `npm test` to build and test. The extension has no third-party npm dependencies at runtime.

[Contributing](CONTRIBUTING.md) · [Architecture](docs/architecture.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)
