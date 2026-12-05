# Changelog

## 2026-12-05 — Phase 0, Phase 1, publish to GitHub

### Structure (Phase 0)
- Split the single-file app into `index.html`, `css/app.css` and native ES modules: `js/app.js`,
  `js/data.js`, `js/storage.js`, `js/publish.js`.
- Removed `'unsafe-inline'` from `script-src` and `style-src`; moved the six inline style attributes
  to classes. The only external origin is `https://api.github.com` (Publish to GitHub).
- Added `tests.html` + `js/tests.js`: 36 assertions over `sanitize()`, `sanitizeLabel()` and
  `clusters()`, openable over the static server.

### Performance (Phase 1)
- LRU cap of 24 decoded screenshots with eviction.
- `drawShot()` returns early when the previewed state is unchanged; removed the duplicate
  `drawPanelImage()` call; 80 ms hover-intent delay on line hover.
- One delegated pointer handler on the map SVG instead of per-line/per-spot listeners.
- Removed all `backdrop-filter`; map halos/rings render only for the focused/hovered lineup;
  removed spot `<title>` tooltips; labels got a dark outline.
- Screenshots encode to WebP quality 0.9 (max 1440 px) with a PNG fallback; `SRC_RE` accepts both.
- Owner-only **Optimize images** converts existing PNGs inside the page, updates the lineup srcs,
  and leaves the write to Save to site (which removes the old PNG).
- Preloads the current map's screenshots (bounded by the LRU) and the next map's art in idle time.

### Ease of use (Phase 2, partial)
- Save to site persists the `FileSystemDirectoryHandle` in IndexedDB; later saves are one click and
  re-request permission on the user gesture each session.
- **Publish to GitHub** (owner mode): one commit per publish via the Git Data API (blobs → tree →
  commit → ref), only new/changed images, deletes images for removed lineups, one-commit message,
  stale-remote diff with confirmation, 401/403/404/409/422/rate-limit messages, one conflict retry,
  commit link, Pages note.
- Token rules: `type=password`, never prefilled; sessionStorage by default; optional localStorage
  "Remember" with a warning; Forget; token only in the `Authorization` header to
  `https://api.github.com`; never in files, exports, URLs, logs or errors.

### Tests run
- Data tests: 36 passed.
- ESM app boot test (DOM/IndexedDB stubs): 15 checks passed.
- Publish pure tests: signature, diff and git blob SHA‑1 passed.
- `node --check` on the extracted app was not used because Node's `--check` ignores the test
  package's `type: module`; syntax is covered by the boot import.

### Not yet in this pass
- PWA: manifest, icons, service worker, install hint.
- Legend stance toggles, map/rotate/arrow hotkeys, `?` cheat sheet.
- Clicking a label to filter by plant-spot radius.
- Add form: Save and add another, Duplicate, draggable endpoints, arrow choice for the crop,
  cursor-following magnifier.
- Safety net: beforeunload, stale-overwrite guard for Save to site, undo for delete.
- Phase 3 polish: visible focus on map elements, reduced-motion coverage, first-run hint.
