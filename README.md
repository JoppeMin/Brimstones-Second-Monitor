# Brimstone Lineups

A single-file lineup reference for Brimstone mollies, built for a second monitor while you play.
No build step, no dependencies, no backend.

Map-first, like the old mollylineups.com: red **molly spots** (where you throw), blue **plant
spots** (where it lands), and a line per lineup. Hover a line for the screenshot with thin arrows;
hover a spot to filter to everything thrown from / landing there. Text labels sit on the map for
callouts.

## Run it

The page fetches `data/lineups.json` and `data/labels.json`, so serve the folder instead of opening
the file directly:

```
python -m http.server 8000
```

Then open <http://localhost:8000>.

## Put it on a second monitor

Chromium app window (no tabs, no address bar):

```
msedge --app=http://localhost:8000 --window-size=1100,1000
```

or the same with `chrome.exe`. Pin it with PowerToys → Always On Top (Win+Ctrl+T). The map and the
picture stay side by side on desktop.

## What visitors see, and what owner mode adds

The site is static, and everyone sees the same published data:

- **Lineups** — `data/lineups.json` + `img/lineups/*.png`
- **Labels** — `data/labels.json`

Visitors get the map, spots, lines, labels, hover previews, filters, time badges and rotation.
**They cannot add anything.**

**Owner mode** reveals the editing controls. Open the site once with `?owner=1` (the parameter is
cleaned from the address bar afterwards; the normal URL remembers it), or press **Ctrl+Shift+E**.
`?viewer=1` switches back to the public view. In owner mode the header shows **+ Add lineup** and a
**⋯** menu with **Labels**, **Save to site**, **Download bundle** and **Exit owner mode**.

Owner mode is a UI switch, not authentication. The real protection is that the published data is
static and only someone with write access to the repository can change it. See
[Protecting the data](#protecting-the-data).

## Using it (everyone)

- **Map row** across the top — one click to switch maps.
- **Hover a line** → that lineup's screenshot appears in the panel. **All labels fade to 5%** while
  a lineup is hovered so they don't fight the picture.
- **Click a line** to pin/focus it: the panel keeps that lineup while you hover other lines and
  spots. The focused line is drawn dashed, its landing gets the estimated molly ring, and hovering
  other regions never dims it or replaces the panel. Click empty map or press **Esc** to unpin.
- **Hover a red molly spot** → preview every lineup thrown from there; **hover a blue plant spot**
  → preview every lineup landing there. All matching lines highlight and the rest dim. The lineup
  count appears on the spot while you hover it.
- **Click a spot** to lock the endpoint and **hide every line that doesn't connect to it**. A bar
  at the top of the map shows how many lineups connect and has **Show all**. Click the spot again
  or **Show all** to restore every line. A locked filter stays while you hover other spots; click
  another spot to switch it. If the focused lineup connects to that endpoint it stays pinned;
  otherwise the panel moves to one of the connected lineups.
- **Click a lineup** from the filtered set to pin it; the filter stays until you restore all.
- **↺ / ↻** next to the zoom buttons rotate the map in 90° steps. The map, lines, spots and label
  positions rotate; label text stays upright so it stays readable. Rotation is remembered.
- **Time badge** in the top-right of the picture when the lineup has a pop time.
- **Description** below the picture, centred — the one-line callout saved with the lineup.
- **Reference detail** under the picture: a large zoomed crop of the screenshot centred on the first
  arrow's tip, with the arrow itself left out, so you can see the exact pixels to line up.
- **Drag** → pan, **scroll** → zoom, **Reset** restores the zoom.
- Labels are white at 50% opacity, no background, and fade to 5% while a lineup is hovered.
- **Stance** at the bottom: the current stance is bright, the other two sit at 10% opacity so you can
  see what the lineup is relative to. In owner mode the faint ones are clickable to switch stance.

## Adding a lineup (owner mode)

1. **+ Add lineup**.
2. Pick the map and stance, optionally enter the pop time, add a **one-line description** (so the
   player knows the trick at a glance), then click where you stand and where it lands.
3. Add **one** screenshot — browse, drag & drop, press **Ctrl+V**, or use **Paste**.
4. Drag on the screenshot to draw thin arrows at the reference (up to 6). The arrows pulse quickly
   (1.6 s) between 10% and full opacity so they're easy to spot; **Undo** / **Clear** fix mistakes.
5. **Save lineup**. It goes into the browser database and appears on the map immediately.

Screenshots are re-encoded to PNG (max 1440 px wide, metadata stripped) and stored in the browser.

**Editing a lineup:** pin it (click its line), then use **Edit** in the panel. The editor reopens with
the screenshot, arrows, start/end points, stance, time and description filled in; change anything and
**Update lineup**. The id and `created` date stay the same.

**Labels** live in the ⋯ menu: type a name, click the map, and it is saved locally. Labels are
public after you save and push; only you can add or delete them. On the add map they sit at 5%
opacity for reference.

## Publishing to the web — step by step

Adding lineups and labels only changes **your browser**. To publish, write the files into your
local clone and push them to GitHub; Pages serves the result.

1. **Make sure the repo is cloned locally.** This is
   `C:\Users\joppe\Documents\Repositories\Brimstones-Second-Monitor`, remote
   `https://github.com/JoppeMin/Brimstones-Second-Monitor.git`, branch `main`.
2. **Run the site and enter owner mode:**
   ```
   cd C:\Users\joppe\Documents\Repositories\Brimstones-Second-Monitor
   python -m http.server 8000
   ```
   then open <http://localhost:8000/?owner=1> and use **+ Add lineup** / **⋯ → Labels**.
3. **Write the files into the repo:** **⋯ → Save to site**, then pick the repo folder (the one
   containing `index.html`). It writes:
   - `data/lineups.json`
   - `data/labels.json`
   - `img/lineups/<id>.png` for new screenshots

   The picker opens in the last-used folder; select the repo root and click **Select Folder**, then
   allow edit access.
4. **Commit and push:**
   ```
   cd C:\Users\joppe\Documents\Repositories\Brimstones-Second-Monitor
   git add -A
   git commit -m "Add lineups and labels"
   git push
   ```
   **Or with GitHub Desktop:** open the repository, review the changed files, click
   **Commit to main**, then **Push origin**.
5. **Wait for Pages.** GitHub Pages redeploys in about a minute; the public URL is
   <https://joppemin.github.io/Brimstones-Second-Monitor/>. Visitors now see the new lineups and
   labels.

**No-folder alternative:** **⋯ → Download bundle** gives you a zip containing the same files.
Unzip it into the repo root, then commit and push as above.

**Good to know**

- Save to site writes into your **local clone**, not to a server. `git push` is the actual upload.
- If you add lineups and close the browser without saving, they stay in that browser only. Save and
  push to make them public.
- The app treats records that came from `data/*.json` as file-sourced: when the file no longer lists
  them, they are removed on the next load. So deleting a lineup or label and saving/pushing removes
  it for everyone.
- Never paste a GitHub token into the page; the folder-picker workflow needs no token.
- If you edit the JSON by hand, keep `data/lineups.json` and `data/labels.json` as arrays and the
  image paths under `img/`.

## Data format

`data/lineups.json` is an array of:

```json
{
  "id": "l2f3a91c4",
  "map": "ascent",
  "from": [38.2, 62.7],
  "to": [30.1, 14.4],
  "stance": "jump",
  "time": 5.89,
  "desc": "Stand by the box and aim at the antenna tip.",
  "created": 1730000000000,
  "image": { "src": "img/lineups/l2f3a91c4.png", "ar": 0.5625 },
  "marks": [
    { "k": "arrow", "x1": 0.2, "y1": 0.3, "x2": 0.7, "y2": 0.6 }
  ]
}
```

- `from` / `to` are 0–100 map units: the molly spot and the plant spot.
- `stance` is `walk`, `jump` or `crouch`.
- `time` is the optional seconds-to-pop (0–30, two decimals) or `null`.
- `desc` is the optional one-line callout (max 160 characters), shown above the screenshot.
- `ar` is image height ÷ width.
- Arrows are normalized to the image: `x1,y1` is the tail, `x2,y2` the tip, both 0–1. Up to 6.
- Map art lives in `img/maps/<map>.png` (real PNG, 1000×1000, transparent background).

`data/labels.json` is an array of:

```json
{ "id": "g2f3a91c4", "map": "ascent", "text": "A Main", "x": 30.5, "y": 62 }
```

- `x` / `y` are the centre of the label in the same 0–100 map units.
- `text` is plain text (max 24 characters); it is escaped when rendered.

## Protecting the data

- Static hosting has no write endpoint, so visitors cannot alter the published JSON or images.
  Publishing means committing with repository access.
- Save to site writes into a folder you pick on your own machine. It is not an upload.
- Owner mode only hides buttons; it is not a login. Do not treat it as a security boundary.
- If you later want visitors to submit lineups, you need a backend (Cloudflare Worker + D1,
  Supabase, etc.) with accounts or captchas, rate limits, server-side validation, image re-encoding
  and a review/publish step. The client-side `sanitize()` checks are for convenience, not security.

## Notes

- Everything is local: no accounts, no tracking, no server, no external requests.
- Performance: each screenshot is decoded once into a small cache and drawn into the panel and
  reference-detail canvases, so hovering lineups doesn't re-decode a 1–2 MB PNG every time. The
  first 12 screenshots on a map are preloaded while the browser is idle.
- Pinning and endpoint filtering: click a line to keep it in the panel, click a spot to hide
  unrelated lines. The top-centre filter bar's **Show all** restores everything.
- The focused lineup's landing is ringed with the Incendiary's **4.5 m radius**, scaled per map from
  Riot's map multipliers: Abyss 3.65, Ascent 3.15, Bind 2.65, Breeze 3.15, Corrode 3.15,
  Fracture 3.5, Haven 3.35, Icebox 3.25, Lotus 3.25, Pearl 3.5, Split 3.5, Summit 3.35,
  Sunset 3.5 map units.
  Tune the third argument of `M(...)` in `index.html` if you want a different estimate.
- The map stage is an explicit `minmax(0,1fr)` grid row, so labels don't shift when the panel's
  description or reference detail changes height.
- The right panel is width-first (46vw) and has no lineup list: use the map lines and spots to
  browse, and the panel keeps the screenshot, description and reference detail as large as possible.
- Storage: IndexedDB (lineups, labels, images) and a few small `localStorage` keys (`bs_map`,
  `bs_rot`, `bs_owner`, `bs_hint`).
- Lineups snap into one spot only when the two spot icons would touch: 0.62 map units for molly
  spots, 0.76 for plant spots. Tune `plantR` / `mollyR` in `CONFIG`.
- Rotation is a view setting; stored coordinates never change.
- Arrow pulse respects `prefers-reduced-motion`.

## Credits

Map art from the original project and the official Valorant map API. Rebuilt UI.
