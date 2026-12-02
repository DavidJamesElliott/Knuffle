# Knuffle

A score keeper for Knuffle dice games, made for one phone or tablet passed around the table.

## Using it

Open the published link, or double-click `v4/index.html` on a computer.
Games and history are saved in that browser on that device only.

## Working on it

- `v4/` — the app (`index.html`, `css/styles.css`, `js/*.js`), no build step needed to run it.
- `python build.py` — bundles the app into one file:
  - `dist/Knuffle.html` to send as an attachment (not committed).
  - `docs/index.html`, which GitHub Pages publishes. Rebuild and commit it after changing anything in `v4/`.
- `KnuffleScorer_V3.1.html` — the previous single-file version, kept for reference.
