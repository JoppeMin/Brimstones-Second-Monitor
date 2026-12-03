# Brimstone Lineups

A single-file lineup reference for Brimstone mollies, built for a second monitor while you play.
No build step, no dependencies, no backend.

Map-first, like the old mollylineups.com: red **molly spots** (where you throw), blue **plant
spots** (where it lands), and a line per lineup. Hover a line for the screenshot with thin arrows;
hover a spot to filter to everything thrown from / landing there. No position screenshots, no
description paragraphs, no tutorial/changelog/about/agent tabs.

## Run it

The page fetches `data/lineups.json`, so serve the folder instead of opening the file directly:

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

## Public data vs owner mode

The site is a static folder. That decides the whole storage model:

- **Lineups are public.** They live in `data/lineups.json` and `img/lineups/*.png`, committed to
  the repo. Every visitor sees them, and no visitor can change them from the site.
- **Labels are private.** They are stored only in your browser (IndexedDB) and are never uploaded
  or published. Visitors don't see them, and they don't sync to other devices.
- **Owner mode** keeps the editing controls out of the public view. Open the site once with
  `?owner=1` (the parameter is cleaned from the address bar afterwards; the normal URL remembers
  it), or press **Ctrl+Shift+E**. The choice is stored in `localStorage`; `?viewer=1` switches back.
  In owner mode the header shows **+ Add lineup** and a **⋯** menu with **Labels**, **Save to site**,
  **Download bundle** and **Exit owner mode**; visitors see none of it.

Owner mode is a UI switch, not authentication. The real protection is that the published data is
static and only someone with write access to the repository can change it. A visitor can edit
their own browser copy all day; the files on GitHub do not move.

## Using it

- **Map row** across the top — one click to switch maps.
- **Hover a line** → that lineup's screenshot appears in the panel. All text labels fade to 5% while
  a lineup is hovered so they don't fight the picture.
- **Hover a red molly spot** → filter to every lineup thrown from there; **hover a blue plant spot**
  → filter to every lineup landing there. All matching lines highlight and the list filters. The
  lineup count appears on the spot while you hover it.
- **Click a spot** to lock the filter; click it again (or **Show all**) to clear. Hovering a line
  outside the filter clears it too.
- **↺ / ↻** next to the zoom buttons rotate the map in 90° steps. The map, lines, spots and label
  positions rotate; label text stays upright so it stays readable. Rotation is remembered.
- **Time badge** in the top-right of the picture when the lineup has a pop time.
- **Drag** → pan, **scroll** → zoom, **Reset** restores the zoom.
- **Delete** and the **Walk / Jump / Crouch** switch in the panel edit the lineup currently shown.

## Adding a lineup (owner mode)

1. **+ Add lineup**.
2. Pick the map and stance, optionally enter the pop time, then click where you stand and where it
   lands.
3. Add **one** screenshot — browse, drag & drop, press **Ctrl+V**, or use **Paste**.
4. Drag on the screenshot to draw thin arrows at the reference (up to 6). **Undo** / **Clear** fix
   mistakes.
5. **Save lineup**. It goes into the browser database and appears on the map immediately.

Screenshots are re-encoded to PNG (max 1440 px wide, metadata stripped) and stored in the browser.

**Labels** live in the ⋯ menu: type a name, click the map, and it is stored locally. Labels are white
at 50% and are faint (5%) on the add map. They only exist in the browser that created them.

## Publishing lineups

The browser database is the working copy; the published site is the static folder.

- **Save to site** (Chrome/Edge, from the ⋯ menu): pick the repository folder once. It writes
  `data/lineups.json` and `img/lineups/<id>.png`, then you commit and push:
  ```
  git add -A && git commit -m "lineups" && git push
  ```
  The folder is remembered; the browser asks for write permission once per session.
- **Download bundle** (⋯ menu, or the main button in Firefox/Safari): a zip with the same files.
  Unzip it into the repository root and commit.

On load, lineups from `data/lineups.json` are merged with the browser copy by id. Labels are not
published and are not part of this merge.

## Protecting the data

- GitHub Pages (or any static host) only serves files. There is no write endpoint, so a visitor
  cannot alter the published JSON or images. Publishing means committing with repo access.
- Save to site writes into a folder **you** pick on your own machine. It is not an upload.
- Owner mode only hides buttons; it is not a login. Do not treat it as a security boundary.
- If you later want other people to submit lineups, you need a backend (Cloudflare Worker + D1,
  Supabase, etc.) with accounts or captchas, rate limits, server-side validation, image re-encoding
  and a review/publish step. The client-side `sanitize()` checks are for convenience, not security.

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
- `ar` is image height ÷ width.
- Arrows are normalized to the image: `x1,y1` is the tail, `x2,y2` the tip, both 0–1. Up to 6.
- Map art lives in `img/maps/<map>.png` (real PNG, 1000×1000, transparent background).

Labels are local records shaped like
`{ "id": "g2f3a91c4", "map": "ascent", "text": "A Main", "x": 30.5, "y": 62 }` in IndexedDB; they
are never written to `data/`.

## Notes

- Everything is local: no accounts, no tracking, no server, no external requests.
- Storage: IndexedDB (lineups, labels, images, the remembered folder) and a few small
  `localStorage` keys (`bs_map`, `bs_rot`, `bs_owner`, `bs_hint`).
- Lineups within 5 map units of a landing share one plant spot; throws within 3 units share one
  molly spot. Tune `plantR` / `mollyR` in `CONFIG`.
- Rotation is a view setting; stored coordinates never change.

## Credits

Map art from the original project. Rebuilt UI.
