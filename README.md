# Brimstone Lineups

A single-file lineup reference for Brimstone mollies, built for a second monitor while you play.
No build step, no dependencies, no backend.

Pick the map, then hover a line: the reference screenshot with its arrows appears in the side panel.
The line runs from where you throw (red **molly spot**) to where the molly lands (blue **plant
spot**), and the stance is colour-coded (orange = normal, cyan = jump throw, green = crouch).

This is a modern take on the abandoned mollylineups.com: the same map-first browsing, but with
hover previews, no position screenshots (the map already shows where you stand), arrows instead of
text instructions, and no tutorial/changelog/agent tabs.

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
tool of choice. The map and the picture stay side by side on desktop.

## Using it

- **Map row** across the top — one click to switch maps.
- **Hover a line** → that lineup's screenshot appears in the panel.
- **Hover a red molly spot** → filter to every lineup thrown from that spot, with all their lines
  highlighted. **Hover a blue plant spot** → filter to every lineup landing there.
- **Click a spot** to lock the filter; click it again (or **Show all**) to clear. Hovering a line
  outside the filter clears it too.
- Numbers on a spot mean several lineups share it.
- **Time badge** in the top-right of the picture when the lineup has a pop time.
- **Drag** → pan, **scroll** → zoom, **Reset** restores the whole map.
- **Labels** (header) → type a name, then click the map to place it. Click a label to select it and
  **Delete**. Labels are per map and saved with the rest of the data.
- **Delete** and the **Walk / Jump / Crouch** switch in the panel edit the lineup currently shown.

## Adding a lineup

1. Click **+ Add lineup**.
2. Pick the map and stance, optionally enter the pop time, then click where you stand and where it
   lands.
3. Add **one** screenshot — browse, drag & drop, press **Ctrl+V**, or use **Paste** (Chrome asks for
   clipboard access once).
4. Drag on the screenshot to draw thin arrows pointing at the reference (up to 6). **Undo** /
   **Clear** fix mistakes.
5. **Save lineup**. It goes straight into the browser database and appears on the map.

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

- `from` / `to` are 0–100 map units (percent of the minimap): the molly spot and the plant spot.
- `stance` is `walk`, `jump` or `crouch`.
- `time` is the optional seconds-to-pop (0–30, two decimals) or `null`.
- `ar` is image height ÷ width.
- Arrows are normalized to the image: `x1,y1` is the tail, `x2,y2` the tip, both 0–1. Up to 6.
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
- There is no site field: a lineup is just a molly spot → plant spot on the map. The minimap
  already shows the sites.
- Lineups within 5 map units of a landing share one plant spot; throws within 3 units share one
  molly spot. Tune `plantR` / `mollyR` in `CONFIG`.

## Credits

Map art from the original project. Rebuilt UI.
