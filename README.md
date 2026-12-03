# Brimstone Lineups

A single-file lineup reference for Brimstone mollies, built for a second monitor while you play.
No build step, no dependencies, no backend.

Pick the map you are on and hover any line on the minimap: the reference screenshot with its aim
marks appears in the side panel. The line runs from where you stand to where the molly lands, and
the stance is colour-coded (orange = normal, cyan = jump throw, green = crouch). A fire icon with a
number means several lineups land in the same spot — hover it to see every position that reaches it.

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

or the same with `chrome.exe`. Pin it with PowerToys → Always On Top (Win+Ctrl+T) or your monitor
tool of choice. The layout is fixed-height; only the lineup list scrolls.

## Using it

- **Hover a line** → that lineup's screenshot appears in the panel.
- **Hover a numbered fire icon** → every lineup landing there is highlighted and listed, so you can
  compare all the positions you can throw from; **Show all** clears it.
- **Click a line / fire icon** → pin it.
- **Drag** → pan, **scroll** → zoom, **Reset** restores the whole map.
- **Sites** (header) filters the map to one bomb site; it is hidden behind the toggle to keep the
  map clean.
- **Labels** (header) → type a name, then click the map to place it. Click a label to select it and
  **Delete**. Labels are per map and saved with the rest of the data.
- **Delete** and the **Walk / Jump / Crouch** switch in the panel edit the lineup currently shown.

## Adding a lineup

1. Click **+ Add lineup**.
2. Pick map, site and stance, then click where you stand and where it lands.
3. Add **one** screenshot — browse, drag & drop, press **Ctrl+V**, or use **Paste** (Chrome asks for
   clipboard access once) — then draw circles/lines over the reference point (up to 6 marks).
4. **Save lineup**. It goes straight into the browser database and appears on the map.

Screenshots are re-encoded to PNG (max 1440 px wide, metadata stripped) and stored in the browser.

## Saving into the site

The browser database is the working copy; the website is a static folder. Two ways to sync:

- **Save to site** (Chrome/Edge): pick the repository folder once. It writes
  `data/lineups.json`, `data/labels.json` and `img/lineups/<id>.png`, then you commit and push:
  ```
  git add -A && git commit -m "lineups" && git push
  ```
  The folder is remembered; the browser asks for write permission once per session.
- **Download bundle** (download icon, or the main button in Firefox/Safari): a zip with the same
  files. Unzip it into the repository root and commit.

On load, lineups and labels from `data/*.json` are merged with the browser copy by id, so new
entries from another machine appear as soon as you pull. Deletions are remembered locally until
you save.

## Data format

`data/lineups.json` is an array of:

```json
{
  "id": "l2f3a91c4",
  "map": "ascent",
  "site": "A",
  "from": [38.2, 62.7],
  "to": [30.1, 14.4],
  "stance": "jump",
  "created": 1730000000000,
  "image": { "src": "img/lineups/l2f3a91c4.png", "ar": 0.5625 },
  "marks": [
    { "k": "circle", "x": 0.5, "y": 0.5, "r": 0.2 },
    { "k": "line", "x1": 0.1, "y1": 0.2, "x2": 0.9, "y2": 0.8 }
  ]
}
```

- `from` / `to` are 0–100 map units (percent of the minimap).
- `stance` is `walk`, `jump` or `crouch`.
- `ar` is image height ÷ width.
- Marks are normalized to the image: `x`/`y` are 0–1, a circle's `r` is relative to the image
  width, a line is `x1,y1 → x2,y2`. Only `circle` and `line` exist.
- Map art lives in `img/maps/<map>.png` (real PNG, 1000×1000, transparent background).

`data/labels.json` is an array of:

```json
{ "id": "g2f3a91c4", "map": "ascent", "text": "A Main", "x": 30.5, "y": 62 }
```

- `x` / `y` are the centre of the label in the same 0–100 map units.
- `text` is plain text (max 24 characters); it is escaped when rendered.

## Notes

- Everything is local: no accounts, no tracking, no server, no external requests.
- The only storage is IndexedDB (lineups, labels, images, the remembered folder) and two small
  `localStorage` keys (last map, hint dismissed).
- Adding the same spot for both teams? The site field (`A`, `B`, `C`) keeps them apart.

## Credits

Map art from the original project. Rebuilt UI.
