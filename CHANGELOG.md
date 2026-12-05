# Changelog

## 2026-12-06 — Click-only screenshot loading / lower idle cost

- Removed the current-map screenshot preloads. The idle callback now loads only the next map's base
  image; screenshots are not decoded until needed.
- Hover previews are metadata only and show a **“Click a lineup to load its screenshot”** placeholder.
  The panel image, detail zoom and reference marks are decoded/drawn only after a lineup is pinned.
- Reduced the decoded screenshot LRU from **24 to 8** images.
- Stopped the panel reference-mark pulse animation.
- Verification: **0** screenshot resources on load and on hover; **1** after clicking a lineup;
  60/60 data tests still pass.

## 2026-12-05 — Branding, reference-point naming, whole-app performance check

- Site title and wordmark renamed to **LINEUP LARRY'S LAIR**; the browser title, tests page title,
  README title and wordmark are all caps, with the wordmark using one font/size.
- Quiz labels: “lineup point” and “arrow end” are both now **reference point**. The reference point
  is still where the first red arrow would end, but the arrow/marks are hidden until the result.
- Whole-app performance measured on Chrome 158 headless GPU at 1440×900:
  - **Initial load, cache disabled:** 24 requests, **1,508 KB transfer / 1,501 KB encoded** — 14
    current-map screenshots 1,291 KB, JS 113 KB, CSS 44 KB, data 61 KB. **428 DOM nodes**, map 130,
    heap 3.3 MB. Quiz JS/CSS/dialog absent.
  - **Idle 10 s:** 22.6 ms of tasks (**0.23% CPU**), 0 script, 0 nodes/listeners, flat heap.
  - **All 13 map switches:** 0 long tasks, frame max 16.6 ms, CLS 0.0008.
  - **Hover sweep, click/pin, pan/zoom, rotation:** 0 long tasks, frame max 22.2 ms.
  - **Quiz:** 0 long tasks; +281 nodes / +9 listeners only when open; 0.2% idle; up to 5 rounds;
    close clears the image and map. CLS is 0.0014 after fixing the modal height reflow.
  - **300-line stress (GPU):** 0 long tasks; LoAF 5 frames, last 54.6 ms with script 0.0 /
    style/layout 0.0 / paint 1.3 ms.
- The fixed quiz dialog height and stored screenshot aspect remove the 0.4176 CLS that the modal
  produced when its content changed after opening.


## 2026-12-05 — Quiz mode

- New **Quiz** button next to Add lineup. A **session of up to five lineups** runs on the currently
  active map: each round uses a random quiz-ready lineup (image, arrow mark, `from` start, `to` end),
  with no repeats in the session, round progress (`Round n / 5`) and a running score.
- The screenshot is shown **with no marks, arrows or labels**. The first click is the **reference
  point** (where the first red arrow would end). The quiz map is the live map base with labels **but
  its spots are hidden**; the player then clicks the **starting point** and the **end point**.
- Clicking the map after both points are placed **retargets the pair**: the next click is a new start,
  the one after a new end. A solid line connects the player’s start/end; the reference start/end and
  dashed line are revealed with the result.
- The quiz screenshot now has a static dark **circle** over the game minimap at the top-left, so the
  minimap can’t be used to find the answer. The top-right is left untouched.
- Scoring is 3 points per round: reference point (9% of the image), start and end (6 map units each).
  A retarget replaces the round’s points instead of adding another round. The session total is up to
  15 points.
- Results show the round points (out of 3) and running session points; after up to five rounds, a
  session summary shows the total and offers **Play again**. **Done** closes and clears the image/map.
- Native `<dialog>` + `showModal()`; Escape closes. App hotkeys are suppressed while the dialog is
  open.
- Contained by design: `js/quiz.js` is a dynamic import, `css/quiz.css` is linked on first open, the
  dialog DOM is created on first open, and only one screenshot is decoded at a time. The map markup
  is generated on demand from the active map. Synthetic stress lineups are excluded via
  `persistable()`.
- Quiz tests added (`scoreImage`, `scoreMap`, `fromOf`, `arrowOf`, `targetOf`, `pickQuiz`): **60/60**
  data tests pass. Browser checks confirm the quiz map has **0 spots**, the image has no arrow, the
  three clicks work, the solid player line and dashed reference line appear, and clicking again
  retargets the start/end pair with no exceptions.
- Fixed during verification: duplicate `#quizMap` id (the map-name span swallowed the SVG lookup)
  and the map `<image>` being parsed as an HTML `<img>`; the map markup is now parsed with
  `DOMParser` and imported as SVG.


## 2026-12-05 — Correctness: stress safety, camera model, hover re-pick, orientation/keep, container dimming

### Interaction / camera
- `js/camera.js` now owns viewport, rotation, screen↔content conversion and the transient CSS
  transform. While a gesture runs the SVG keeps the committed viewBox and a transform maps it to the
  live view; after 120 ms idle it commits the viewBox and clears the transform. Used by the main map
  and the add-form map.
- Wheel/pan uses time-based smoothing (`1-exp(-dt/90)`), normalized wheel deltas (`deltaMode`
  16/800) and a normalized center anchor. Manual rotation gets the 200 ms transition; map-switch
  rotation is instant.
- The last pointer is retained; camera changes schedule a re-pick on the next frame. Panning
  suppresses hover; rotation invalidates geometry and re-picks on transition end; hover-leave is
  delayed 80 ms. `will-change: transform` exists only while a gesture is active.
- Panel preview uses pointer speed: below 0.3 px/ms it updates immediately (one frame); fast sweeps
  use the 80 ms intent. Labels still dim after 150 ms continuous hover.

### Rotation / dimming
- `MAP_ORIENTATION` in `data.js` replaces label-text detection: 90° for abyss/ascent/corrode/haven/
  split, 270° for icebox, 0° for the rest. “Keep my rotation” is a persisted toggle (default off),
  stored in `bs_keeprot`; first load and map switches apply the same rule.
- Line and spot dimming is one container class (`.lines.dimmed/locked`, `.spotlayer.dimmed/locked`)
  with CSS `:not(.hot,.on,.pin)` / `:not(.hov,.sel)`. Only hot/active/pinned lines and the hovered/
  selected spot transition; the several-hundred element bulk snap is gone.

### Safety
- Stress records carry `synthetic: true`. `persistable()` filters Save to site, Download bundle,
  Publish and Optimize images; the export controls are disabled and a persistent fixed banner is
  shown while `?stress` is active. 47 data tests, including synthetic exclusion, pass.

### In-page tests
- `?debug=1&selftest=1` runs the hover re-pick and stroke-thickness checks in the page and shows
  PASS/FAIL/SKIP in a fixed panel. It passes at 1440×900: hover matches a fresh pick before and
  after a stationary-cursor camera change; stroke is 2.25 px at 1× and 4×. A narrow viewport where
  the probe is outside the viewport shows SKIP instead of a false failure.
- `?debug=1` now includes a `long-animation-frame` observer: count, last duration, script,
  style/layout and paint attribution.

### GPU measurement (Chrome 158, headless, 300 stress = 306 lines / 593 spots / 2,183 nodes)

- Cursor sweep: **0 long-task entries**; 11 panel previews; drawMap 1; nodes constant.
- Pan/zoom: **0 long-task entries**; 116/81 frames; LoAF 5 frames total, last 50.8 ms with
  **script 0.0, style/layout 0.0, paint 9.7 ms** — the remaining frame time is not JS/style.
- 13-map auto-rotate y-fraction 0.813–0.939. CLS was 0.023 from the stress banner entering layout;
  the banner is now `position:fixed` so it cannot shift the stage.

### Not done in this batch
- `?bench=1` scripted benchmark and generated WebP stress images.
- Native `<dialog>`/showModal migration and keyboard roving over lines/spots.
- Extraction of `pick.js`, `state.js`, `panel.js` (camera.js is extracted; app.js still owns the rest).
- Firefox verification; narrow-viewport stage sizing; panel-latency sample (the preview was already
  current, so delta was null in this GPU run).


## 2026-12-05 — Composited zoom/pan + auto-rotate everywhere

### Changes
- Replaced the SVG `viewBox` zoom/pan (which re-rendered 300+ lines and 600+ spots every
  frame) with a **CSS transform on `#map`**: `translate(...) scale(...)` around a 0,0 origin.
  The SVG viewBox stays `0 0 100 100`; the map root keeps its 200ms CSS rotation.
- Wheel, double-click and label placement now use **content-space** coordinates through the
  maproot `getScreenCTM()` (`mapContentPoint`). The add-form map still uses the old
  `mapPoint` + `invRot` path.
- `ResizeObserver` re-applies the transform so a resized mapbox keeps the same view.
- **Auto-rotate now tested on all 13 maps.** The “Attacker Spawn” label lands at y ≈ 0.813–0.939
  of the map height and x ≈ 0.43–0.60 of the width. Rotations used: 90° for abyss, ascent,
  corrode, haven, split; 270° for icebox; 0° for bind, breeze, fracture, lotus, pearl, summit,
  sunset.

### Measured (headless Chrome 158, 1440×900, 300-line stress on sunset = 306 lines / 594 spots / 2,178 nodes)

| Measure | Previous step | Now |
|---|---|---|
| Long tasks during ~14s cursor sweep | 0 | **0** |
| Panel preview mutations during sweep | 10 | **7** |
| Hover-to-panel | 109ms (80 intent + frame) | **117ms** (80 intent + ~37ms) |
| drawMap / nodes / CLS during sweep | 1 / stable / 0 | 1 / 2,178 stable / **0.000** |
| Pan / zoom frames | 65 / 77 | **80 / 73** |
| Pan / zoom long tasks | 15 (max 93ms) | **6 (max 81ms)** |
| Auto-rotate | Split only | **all 13 maps checked** |
| Exceptions | 0 | 0 |

The composited transform cut pan/zoom long tasks by 60% but did not reach zero; the remaining six
are in the pan/zoom sample. The zoomed visual (scale ~4) shows the wall art crisp; the computed
line stroke remains 2px, but the CSS-scaled visual thickness at high zoom was not separately
measured.

### Unverified / still open
- 6 pan/zoom long tasks (max 81ms) in headless; real-GPU behavior unmeasured.
- Visual line thickness under the composited CSS scale at high zoom; the computed style stays 2px.
- Reduced-motion behavior still not exercised with an emulated preference.
- Save to site / Publish / add form unchanged and not re-tested.
- Automated screenshots sometimes capture the panel before its screenshot decodes; the live app
  loads it normally.


## 2026-12-05 — Performance follow-up 2 + map auto-rotate

### Changes
- **Bulk line dim/restore no longer animates 300+ elements.** The render adds `.bulk` to
  `.lines` for one frame around a spot-hover/lock change; `.lines.bulk .ln:not(.on):not(.pin):not(.hot)`
  snaps. The hot/active/pinned lines keep their 140ms fade. This removed the sweep long-task burst.
- **Spot preview now uses the same 80ms hover intent as lines.** The map highlight is still immediate;
  the panel follows the settled target. This cut panel preview mutations during a sweep to 10.
- **Panel meta is only rebuilt when the stance/owner key changes**, not on every preview id change;
  the delete-confirm timeout explicitly invalidates it so “Confirm” still reverts.
- **Geometry cache is lazy.** `applyVB`/rotation/resize mark it dirty; the next pick recomputes once.
  It did not remove the pan/zoom long tasks — the remaining cost is the SVG viewBox re-render of
  315 lines + 607 spots, not the projection loop.
- **Map switch auto-rotate.** On `setMap`, the app picks the quarter-turn (0/90/180/270) that puts the
  map's “Attacker Spawn” label closest to the bottom centre, applies it through `--rot`, and persists
  `bs_rot`. Manual rotation still works afterwards; the next map switch re-applies the auto choice.
  Split auto-rotates to 90°, with the label at ~86% of the map height and near horizontal centre.

### Measured (headless Chrome 158, 1440×900, 300-line stress = 315 lines / 607 spots / 2,243 nodes)

| Measure | Previous follow-up | Now |
|---|---|---|
| Long tasks during ~14s cursor sweep | 9 (max 68ms) | **0** |
| Panel preview mutations during sweep | hundreds (every spot) | **10** |
| Hover-to-panel | 6.9ms (immediate spot prev) | **109ms total**, of which 80ms is the intent; the mutation is one frame after the intent |
| drawMap / nodes / CLS during sweep | 1 / stable / 0 | 1 / 2,243 stable / **0.000** |
| Pan / zoom frames | 57 / 74 | 65 / 77 |
| Pan / zoom long tasks | 10 / max 78ms | **15 / max 93ms — still open** |
| Auto-rotate | — | Split 90°, Attacker Spawn at bottom centre |
| Exceptions | 0 | 0 |

The next pan/zoom step is a composited CSS transform wrapper (or a viewBox-free zoom layer) instead of
changing the SVG viewBox every frame; the lazy projection cache alone cannot fix the vector re-render.

### Unverified
- Pan/zoom long tasks on a real GPU/display; the headless run still shows 15 (max 93ms).
- Auto-rotate on all 13 maps: the function is data-driven and Split was measured; other maps were not
  individually checked.
- Reduced-motion behavior was not exercised with an emulated preference.
- Save to site / Publish / add form unchanged and not re-tested.


## 2026-12-05 — Follow-up: Step 0 diagnosis (recorded before the engine rewrite)

A real browser was not available in this environment, so these findings are from reading the exact
code paths and from the new `?debug=1` instrumentation. The overlay is the reproduction tool for
the remaining measurements (SVG nodes, pointer events/s, long tasks, CLS). No engine code had been
changed when this section was written.

- **a) CONFIRMED — hover filter is sticky.** `spotEnter()` set `S.filter = { kind, id, clicked:false }`
  and had no leave path. `hover(line)` then did `if (a && !a.cluster.items.some(...)) S.filter = null`
  before setting the line hover. Moving from a spot to an unrelated line silently removed the spot
  filter; lines flipped between `hot`, `dim`, `hide` and baseline. Fix: hover is transient state,
  lock is only created by a click.
- **b) CONFIRMED — overlapping hit targets.** `.ln .hit` was `stroke-width:2.8` in viewBox units and
  `.spot .hit` was `r=3.2`, also in viewBox units, so both grew with zoom. Spots are drawn after
  lines, so their hit circles sat above the line hit strokes. Crossing a boundary fired
  `pointerover`/`pointerout` pairs. Fix: no per-element hit strokes; one pointermove nearest-target
  picker with screen-pixel radii and hysteresis.
- **c) CONFIRMED — innerHTML rebuilds on state changes.** `drawMap()` assigned `$('#map').innerHTML`,
  and it was called from `setRot()`, `setMap()`, `renderAll()`, `setStance()`, `setOwner()`,
  `toggleLabels()`, `removeLabel()` and load paths. `hover` itself did not call it, but `renderAll`
  can run while the cursor is stationary on the map (save, delete, owner toggle, data sync); new
  nodes under the cursor emit synthetic pointer events, and CSS animations restart. Fix: persistent
  layers; hover/pin/lock/zoom/rotation only class/attribute diffs.
- **d) REJECTED for the same lineup; PARTIAL for edits.** `drawShot()` already had a string key and
  returned early when the same lineup/stance/desc/marks were unchanged, and the duplicate
  `drawPanelImage()` had been removed. It still rewrote `#shotMk` when the key changed (a save or
  stance change), restarting the `.mk` pulse. Fix: key marker rendering only by lineup id + marks,
  and soften the pulse floor to 35%.
- **e) CONFIRMED — labels faded on any hover.** `paint()` did
  `$$('#map .labels').forEach(g => g.classList.toggle('faint', !!S.hover))`, and
  `.labels.faint .labtext{opacity:.05}` had no transition. 50% → 5% on the first hovered line.
  Fix: dim only for a pinned lineup or after ~150 ms of continuous hover, 150 ms opacity
  transition, floor ~18%.
- **f) CONFIRMED — state changes popped.** `.ln.on .vis{stroke-width:.34;opacity:1}` and
  `.ln.pin .vis` had no transition; `.ln.dim{opacity:.2}` likewise. Fix: opacity transitions only
  (140–160 ms); stroke thickness no longer animates (vector-effect keeps it constant).
- **g) PARTIAL — the stage layout is fixed; the labels were recreated and the anti-rotation was
  markup-based.** `main` already had `grid-template-rows:minmax(0,1fr)` and `.stage` used
  `container-type:size`, so the panel's description/detail bar toggling should not move the map. The
  labels were rebuilt by `drawMap()` on map/data/rotation changes, and were counter-rotated with a
  `transform="rotate(...)"` attribute. During hover only the faint class changed (opacity), not
  position. Fix: a persistent label layer; map-coordinate positions; CSS counter-rotation; fixed
  stage tracks and `contain:layout paint`. The overlay records layout-shift entries and
  `getBoundingClientRect` probes for a real-browser confirmation.

Overlay added in this step: `?debug=1` only. It is off by default and creates no observers, timers or
DOM when the query parameter is absent.

## 2026-12-05 — Follow-up: deterministic interaction engine + visual refresh

### Engine
- Persistent map layers: the map builds `base + focus + lines + spots + labels` once per map/data
  change. Hover, pin, lock, zoom and rotation only toggle classes or attributes; `innerHTML` is not
  used in any interaction path.
- One pointer pipeline: a single `pointermove` stores the latest pointer and the render rAF does the
  work. Nearest-target picking is computed in screen pixels from a cached `getScreenCTM()` geometry
  (spots 14px, lines 8px, spots win), with an 80ms switch hysteresis. No per-element
  `pointerenter/leave`, no `.ln .hit`/`.spot .hit` dependence, no per-event `getBoundingClientRect`.
- One state (`hover`, `hoverSpot`, `sel`, `filter`, `preview`) and one `render()` derive. Lock >
  pinned > hover spot > hover line. A spot hover is transient (no sticky filter); only a click
  creates a lock. The panel preview is sticky; the panel is skipped when the preview id is
  unchanged.
- Labels live in a persistent layer; map-coordinate positions; CSS counter-rotation; dim only when
  pinned or after 150ms of continuous hover (18% floor, 150ms opacity). The stage tracks are fixed
  and the panel uses `contain`.
- Rotation is a CSS transform on `.maproot` with `--rot`; no `drawMap`. Zoom/pan use cached geometry
  and rAF interpolation; double-click zooms.
- Markers are keyed by lineup id + marks, so the pulse does not restart for the same lineup; the
  pulse floor is ~35%. Screenshot decoding keeps the 24-image LRU; the canvas fades in with a
  skeleton.

### Visual
- New `css/app.css` theme (near-black blue surfaces, hairline borders, one orange accent, system-ui,
  tabular numerals, 10/14/18px radii, 4/8px spacing, static shadows). `css/engine.css` holds the
  engine-specific overrides (pixel line widths, 35% hover dim, soft pulse, map fade).
- Top bar merged with the map strip: segmented map selector with a sliding `#mapInd` pill and edge
  fade; count chip; owner actions. Inline SVG tool icons; solid toolbar.
- Map: vector-effect non-scaling 2px lines with a wider glow on the active/pinned line, dash-flow on
  the pinned line, molly circle / plant rounded diamond, count pill; labels with a dark outline.
- Panel: framed screenshot, skeleton shimmer, 120ms fade, mono time chip, caption, detail reticle
  and 10× tag, stance badges with dots, icon Edit/Delete buttons.
- Keyboard: 1–9 maps, Ctrl/⌘+K map palette, arrows cycle visible lineups, R rotate, Esc unpin,
  ? help sheet.

### Measured (headless Chrome 158, 1440×900, static server)

| Measure | Previous build (code-level) | This build (measured) |
|---|---|---|
| Spot hover | sticky `S.filter`; `hot`/`dim`/`hide` persisted; a line hover silently cleared it | transient hover; filter bar hidden; 3 hot / 15 dim on the 18-line Ascent |
| Line after spot | filter cleared, states flipped | 1 line `.on`; 0 hot/dim; filter hidden |
| Labels | faint on any hover at 5%, no transition | faint after 150ms or pinned; 18% floor; label rects unchanged; CLS 0.000 |
| drawMap during hover | no direct call, but `renderAll`/`setRot`/`setOwner` rebuilt `#map` | drawMap 1 total; 0 during the 18s sweep; SVG nodes 2250 constant on the 300 stress |
| Panel after hover | not measured | 6.9ms pointer → `#pmeta` mutation (one frame) |
| Pan / zoom | not measured | 57 / 74 frames in the sampled pan/zoom windows (headless ≥60fps) |
| Long tasks >50ms | not measured | 10 over the 18s 300-line sweep: 1 boot (68ms) + 9 sweep; max 68ms |
| CLS | not measured | 0.000 |

Stress mode: `?debug=1&stress=300` generates 300 synthetic lineups in memory (no DB write). On the
Ascent + 300 stress the map had 315 lines, 607 spots and 2,250 SVG nodes.

### Manual QA (measured where possible)

1. Sweep across crossing lines/spots: **pass for flicker/state** (no sticky hot/dim; labels only
   after 150ms; leaving restores baseline). **Partial for long tasks**: 9 sweep long tasks remained
   (max 68ms), so the “zero >50ms” acceptance is **not fully met** in headless.
2. Hover a spot then leave: **pass** — `.ln.on/hot/dim`, `.spot.hov` all returned to 0; filter hidden.
3. Click a spot lock, hover outside: **pass** — filter bar stayed, 3 hot / 15 dim / 15 lockout,
   Show all restored baseline. A line inside the locked cluster can still get `.on`.
4. Pin a line, hover others: **pass** — pin stayed, panel preview stayed on the pinned id; Esc
   unpinned.
5. Rotate and zoom: **pass** — `--rot 90deg`, label text matrices stayed upright (`matrix(0,-1,1,0)`),
   label group positions rotated, drawMap stayed 1, nodes unchanged.
6. Switch maps rapidly: **pass** — Split 15 / Ascent 18, labels 4 each, drawMap incremented only on
   the switch, no stale nodes.
7. Reduced motion: CSS rules present (dash/pulse/shimmer/map fade off, opacity fades kept) but **not
   exercised** with an emulated preference in this pass.

### Unverified / known gaps

- Zero long tasks at 300 lines: 9 sweep tasks (max 68ms) remain in headless; the real-GPU result is
  not measured. The remaining cost is likely the 315 line-opacity transitions plus the 300-line
  panel previews.
- Real-device 60fps, real touch/pen hysteresis, and reduced-motion behavior were not measured.
- Save to site, Publish to GitHub and the add/edit form were not re-tested in this round (unchanged).
- The previous build’s before numbers are code-level, not a saved measured baseline.

### Files changed for this follow-up
`index.html`, `css/app.css`, `css/engine.css`, `js/app.js`, `js/debug.js`; `README.md`,
`CHANGELOG.md`.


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
