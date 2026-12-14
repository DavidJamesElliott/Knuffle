# Knuffle

A score keeper for Knuffle dice games, made for one phone or tablet passed around the table.

## Using it

Open the published link, or double-click `v4/index.html` on a computer.
Games and history are saved in that browser on that device only.

On a phone, the published link can be installed so it opens like an app and keeps working offline after the first visit.

- Android, Chrome: use the install prompt, or the browser menu, then Install app.
- iPhone, Safari: Share, then Add to Home Screen.

The single file `dist/Knuffle.html` is for sending as an attachment. It is not the installed app.

Inter is included in `v4/fonts/` under the SIL Open Font License (`v4/fonts/OFL.txt`) and is built into the single-file copies, so the app does not load a font from the network. The device's system font is the fallback.

## Working on it

- `v4/` — the app (`index.html`, `css/styles.css`, `js/*.js`, `fonts/`, `icons/`). No build step is needed to run it.
- `python build.py` — bundles the app into one file, including the font:
  - `dist/Knuffle.html` to send as an attachment (not committed).
  - `docs/index.html`, which GitHub Pages publishes. Rebuild and commit it after changing anything in `v4/`.
- `python tools/make_icons.py` — redraws the favicon and the home-screen icon in `v4/icons/`. Run `python build.py` afterwards so the single-file copies pick them up.
- `node --test` — runs the scoring, turn and history checks in `tests/`. It uses Node's built-in test runner, so there is nothing to install.

GitHub Actions runs `node --test` on every push and pull request, then runs `python build.py` and fails if the committed `docs/` files are out of date. That includes the page, the manifest, the icons and the service worker.
