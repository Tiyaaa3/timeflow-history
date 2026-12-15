# TimeFlow History privacy notice

[简体中文](PRIVACY.md) · English

Applies to v1.0.0. Updated December 15, 2026.

TimeFlow processes browsing data in the current Chrome profile. The developer does not receive, sell or share your browsing data. The extension includes no telemetry, advertising or remote code. It injects no scripts into websites and does not run in Incognito.

Extension pages use `connect-src 'none'` to restrict network connections. When you open pages or restore sessions, Chrome can contact the corresponding websites according to your browser settings. Chrome account sync operates independently of TimeFlow.

## Permissions

| Permission | Purpose |
| --- | --- |
| `history` | Query history and visit details and respond to additions and removals. TimeFlow does not directly write to or delete Chrome history. |
| `tabs` | Detect tab switches and background loads, reuse current-window tabs and open pages or Chrome history on request. |
| `sessions` | Display, search and restore recently closed tabs and windows supplied by Chrome. |
| `sidePanel` | Open, pin and close the side panel. |
| `storage` | Keep the pin preference, session markers and panel handoff state, and clean up legacy settings. |
| `favicon` | Display site icons through Chrome's built-in `_favicon` interface. |

## Data access and retention

**History and search.** While you browse the list, search or scroll, TimeFlow queries Chrome history in batches and filters for HTTP and HTTPS pages locally. Visits already synced to this device may appear. Data includes titles, full URLs, timestamps, visit IDs, navigation types and local or synced origin. Even with the panel closed, the extension responds to tab, window and history events and can query visit details for affected URLs to identify tab switches and background loads. It does not read page contents.

**Pin preference.** On a new installation, only the pin preference persists in `chrome.storage.local`. TimeFlow creates no separate browsing history database.

**Session data.** `chrome.storage.session` holds tab navigation times and up to 256 ordering markers. Each marker includes a full URL, visit ID, visit time and viewing time or unviewed status. URLs may contain sensitive parameters. Closing a tab removes its navigation time. Markers can outlive the tab to order visits still present in Chrome. Session data expires when the browser session ends or the extension reloads.

**Panel handoff.** Switching panels temporarily stores search terms, scroll positions, the selected view and collapsed or expanded groups in session storage. The receiving panel removes this data on read and ignores it after ten seconds. If the panel does not open, the data may remain until the next read, window closure, a full history clear or the end of the session.

**Memory.** The background worker retains the latest resumable query, including the search term, processed URLs and matching results. A new query or history change invalidates this cache. It also holds up to 256 unmatched navigation events and 256 unmatched visit events, including URLs, timestamps, tab IDs and foreground status. Matching or subsequent events remove entries. These buffers disappear when the worker exits.

**Recently closed and clipboard.** The panel uses titles, URLs, times and session IDs provided by Chrome to search and restore windows and tabs. It keeps no separate persistent list of closed sessions. Copying a link puts the full URL on the system clipboard. Viewing a record in Chrome history uses its URL as the search term in Chrome's history page.

## Deletion and upgrades

- Manage visits in Chrome's history page. On a partial removal notification, TimeFlow refreshes the list and removes deleted or unverifiable markers. On notification of a full history clear, it resets searches, cached results, session markers and panel handoff data. **The pin preference remains.** Chrome controls how deletions sync.
- Upgrades from 0.5.0 or earlier may leave legacy IndexedDB entries containing titles, URLs, times and sources. TimeFlow no longer adds to or displays this copy and does not write it back to Chrome.
- Legacy records follow the previous retention setting of 7, 30 or 90 calendar days, with a default of 30. The worker removes expired data on startup. Cleanup cannot run while Chrome is closed or the extension is disabled. The local retention setting can remain while legacy cleanup is needed.
- Chrome removal notifications clear the listed URLs from the legacy database. A full clear notification empties the database. Partial removals may omit affected URLs, and notifications can be missed while the extension is disabled. Remaining legacy records follow the retention period above.

## Feedback

Use [GitHub Issues](https://github.com/Tiyaaa3/timeflow-history/issues) to report problems. Use fictional URLs and titles, and redact accounts, browsing history and sensitive parameters from screenshots.
