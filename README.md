# Brimstone Lineups

A static site: no build step, no dependencies. Everything is in `index.html`.

```
index.html          the whole app (CONFIG block at the top of the script)
data/lineups.json   published lineups (start empty: [])
data/regions.json   named map regions used to auto-title lineups (start empty: [])
img/maps/*.png      map backgrounds (replace with real minimaps, keep the file names)
img/lineups/        screenshots referenced by lineups.json
```

## Host it free on GitHub Pages

1. Create a GitHub account and a new **public** repository (e.g. `brimstone-lineups`).
2. Upload everything in this folder (drag and drop in the browser works), or with git:
   ```
   git init && git add . && git commit -m "first version"
   git branch -M main
   git remote add origin https://github.com/YOU/brimstone-lineups.git
   git push -u origin main
   ```
3. Repository **Settings → Pages → Build and deployment**: Source "Deploy from a branch", branch `main`, folder `/ (root)`. Save.
4. After about a minute it is live at `https://YOU.github.io/brimstone-lineups/`. Every push to `main` redeploys it.

Alternatives with the same workflow: Cloudflare Pages, Netlify, GitLab Pages (all have free tiers).

## Add lineups (the Git workflow)

1. Open the site, click **Add lineup**, place it, add screenshots and markers.
2. Click **Copy share code**, or go to **Admin → Export lineups.json**.
3. Paste the entries into `data/lineups.json` (it is a JSON array) and commit.
4. Screenshots: save them as JPG/PNG/WebP in `img/lineups/` and reference them as
   `"images": {"stand": "img/lineups/a-stand.jpg", "aim": "img/lineups/a-aim.jpg", "land": "img/lineups/a-land.jpg"}`.
   Only paths under `img/` are accepted.

Other people can send you lineups as share codes (Discord is fine). Paste them under
**Admin → Bulk import**, then export and commit.

## Regions and titles

Lineups have no typed name. The title is generated as "start region → end region" from named
rectangles on each map. Add them in **Admin → Regions** (drag a box, name it, add). Smaller regions
win where boxes overlap, and titles update everywhere automatically. To keep regions in Git, copy the
entries from your browser's saved regions into `data/regions.json` as
`[{"map":"ascent","name":"A Main","x":40,"y":50,"w":30,"h":40}]` (values are 0-100 map units,
multiples of the grid size). Optional "time to land" is a `"time": 1.4` field (seconds).

## Change graphics

- Colors: the `:root` block at the top of the `<style>`.
- Fire icon, jump icon, grid size, molly radius, limits, map backgrounds: the `CONFIG` object in the script.
- Add or edit a map: the `M('id','Name',multiplier,[[site,x,y],...])` lines under `CONFIG`.

## User submissions need a backend

GitHub Pages only serves files, so it cannot store what visitors submit. Options:

- **No backend (simplest):** visitors copy a share code and send it to you; you review and import it.
- **Free backend:** Supabase or Firebase (free tiers). Create a `submissions` table, allow anonymous
  insert only (no read, no update, no delete), and review rows yourself before copying them into
  `data/lineups.json`. Keep the review step: never publish submissions automatically.

Whatever you use, validate on the server as well. The client checks in `sanitize()` are for
convenience, not a security boundary. Server rules to apply:

- Accept only JSON with the same fields and limits as `sanitize()` (known map and site, numeric
  coordinates in range, short plain-text titles, at most 6 markers).
- Images: accept only JPEG/PNG/WebP, cap the size, and re-encode on the server before storing.
  Never store or serve SVG or HTML uploads. Serve images from a separate storage domain with
  `Content-Type` set and `X-Content-Type-Options: nosniff`.
- Rate limit per IP/user, and require an account (or captcha) to submit.
- Never insert submitted text into the page with `innerHTML`; this app always escapes it.
