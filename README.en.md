<div align="center">

<img src="docs/logo.png" width="88" height="88" alt="TimeFlow History icon">

# TimeFlow History

**Browse Chrome history in a toolbar popup or side panel**

[简体中文](README.md) · English

[![CI](https://github.com/Tiyaaa3/timeflow-history/actions/workflows/ci.yml/badge.svg)](https://github.com/Tiyaaa3/timeflow-history/actions/workflows/ci.yml)
Desktop Chrome 141+ · [Privacy](PRIVACY.en.md) · [MIT license](LICENSE)

</div>

Click the TimeFlow icon to search your browsing history, switch to an open tab, or restore a page you just closed. Pin the panel to keep your history alongside the page you're reading.

TimeFlow sorts pages by **when you last viewed them**. Switching back to a tab moves the page to the top of today's list, even without a reload. Chrome's original visit times stay unchanged.

| Recently viewed | Search | Recently closed |
| :---: | :---: | :---: |
| <img src="docs/screenshots/history.png" width="320" alt="History grouped by date in the popup"> | <img src="docs/screenshots/search.png" width="286" alt="Highlighted matches in the dark side panel"> | <img src="docs/screenshots/closed.png" width="286" alt="An expanded window with individual tabs available to restore"> |

The screenshots use fictional pages and sessions. The extension interface is currently in Simplified Chinese.

## Installation

**Building from source** requires Node.js 22 or later.

```sh
git clone https://github.com/Tiyaaa3/timeflow-history.git
cd timeflow-history
npm ci
npm run build
```

1. Open `chrome://extensions/` in Chrome and enable **Developer mode**.
2. Click **Load unpacked** and select the generated `dist/` directory.
3. Pin TimeFlow History in the extensions menu and click the clock icon.

**For a packaged build**, look for `timeflow-history-<version>.zip` under a published [release](https://github.com/Tiyaaa3/timeflow-history/releases). If no package is available yet, build from source. Extract the package to a permanent directory and follow steps 1–3, selecting the folder containing `manifest.json`. GitHub's automatic source archives require a build.

**To upgrade**, replace the extension files in the same directory and click **Reload** at `chrome://extensions/`. Reload the extension if the panel reports a background version mismatch.

## Using TimeFlow

| Goal | Action |
| --- | --- |
| Find a page | Type part of its title or URL. Scroll down for earlier dates. Click a date to collapse it. Clear the search to return to the list. |
| Switch to a page | Click to reuse a matching tab in the current window, or open a new one if needed. Normal windows in one profile share history. |
| Keep reading | Middle-click or Ctrl+click to open a history item in the background. Identified background visits wait until you view them before moving to the top. |
| Recover a closed tab | Under 最近关闭 (Recently closed), expand a window and select one tab. Select the window title to restore the whole window. |
| Copy a link or delete a visit | Right-click a history item to copy its URL or select 在 Chrome 历史记录中查看 (View in Chrome history). Verify the date and address in Chrome before deleting. |

**Keyboard shortcuts**　Ctrl+F selects the query. Use ↑ and ↓ to move focus. After typing a query, Enter opens the first history result. In Recently closed, the first Enter moves focus and the second restores the item. Esc dismisses the menu, clears the query, then closes the popup.

## Why can the list differ from Chrome's?

- **Order.** Switching tabs can change the displayed time. TimeFlow keeps up to 256 viewing or background markers per session. After a browser restart, extension reload or marker eviction, affected entries use Chrome's visit times. Unviewed background pages may then appear.
- **Duplicates.** History shows HTTP and HTTPS pages. For each local day it keeps the latest match for a URL or for identical full titles on the same host. Different pages can share a title. Search for part of the URL to narrow the results.
- **Deletion.** The displayed day can differ from the original visit date. TimeFlow leaves deletion to Chrome to avoid removing other visits to the same URL.

## Data and development

TimeFlow processes browsing data locally. It sends no browsing data to the developer, injects no scripts into websites and does not run in Incognito. A new installation creates no separate history database. The [privacy notice](PRIVACY.en.md) covers all six permissions, temporary storage and legacy data cleanup.

Run `npm test` to build and test. The extension has no third-party npm dependencies at runtime.

[Contributing](CONTRIBUTING.md) · [Architecture](docs/architecture.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)
