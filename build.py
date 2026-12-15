"""Bundle the Knuffle v4 app into one self-contained HTML file for sharing.

Usage:  python build.py
Output: dist/Knuffle.html       - the single file to send by WhatsApp or email
        docs/index.html         - the same file, published by GitHub Pages
        docs/sw.js              - service worker, cache name stamped from this build
        docs/manifest.webmanifest
        docs/icons/             - icons the installed app and the worker cache
Styles, scripts, icons and the self-hosted Inter font are inlined into the HTML.
The system font remains the fallback. The two HTML files are byte-for-byte
identical, and the result does not depend on the clock or the machine.
"""
import base64
import hashlib
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "v4"
OUT = ROOT / "dist" / "Knuffle.html"
PAGES = ROOT / "docs" / "index.html"
DOCS = ROOT / "docs"
PUBLISHED_SHELL = """var SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/favicon.svg",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png"
];"""

FONT_TYPES = {".woff2": "font/woff2", ".woff": "font/woff"}
ICON_TYPES = {".svg": "image/svg+xml", ".png": "image/png"}


def inline_font_urls(css: str) -> tuple[str, int]:
    """Replace relative font urls with data URIs so the single file is portable."""
    count = 0

    def repl(match: re.Match) -> str:
        nonlocal count
        raw = match.group(1).strip().strip("'\"")
        if raw.startswith(("data:", "http://", "https://", "//")):
            return match.group(0)
        path = (SRC / "css" / raw).resolve()
        try:
            path.relative_to(SRC.resolve())
        except ValueError:
            raise SystemExit(f"CSS url escapes v4/: {raw}")
        if path.suffix.lower() not in FONT_TYPES:
            return match.group(0)
        if not path.is_file():
            raise SystemExit(f"Missing file for CSS url: {raw}")
        encoded = base64.b64encode(path.read_bytes()).decode("ascii")
        count += 1
        return f'url("data:{FONT_TYPES[path.suffix.lower()]};base64,{encoded}")'

    return re.sub(r"url\(\s*([^)]+?)\s*\)", repl, css), count


def inline_css(match: re.Match) -> str:
    css = (SRC / match.group(1)).read_text(encoding="utf-8")
    css, count = inline_font_urls(css)
    inline_css.font_count += count
    return "<style>\n" + css.replace("</style", "<\\/style") + "\n</style>"


inline_css.font_count = 0


def inline_js(match: re.Match) -> str:
    js = (SRC / match.group(1)).read_text(encoding="utf-8")
    return "<script>\n" + js.replace("</script", "<\\/script") + "\n</script>"


def inline_icon(match: re.Match) -> str:
    path = SRC / match.group(1)
    data = base64.b64encode(path.read_bytes()).decode("ascii")
    return f'href="data:{ICON_TYPES[path.suffix]};base64,{data}"'


def stamp_worker(version: str) -> str:
    """Published worker caches the single HTML file, not the v4 source tree."""
    text = (SRC / "sw.js").read_text(encoding="utf-8")
    text = text.replace("knuffle-dev", "knuffle-" + version, 1)
    text, count = re.subn(r"/\* SHELL_START \*/.*?/\* SHELL_END \*/", "/* SHELL_START */\n" + PUBLISHED_SHELL + "\n/* SHELL_END */", text, count=1, flags=re.S)
    if count != 1 or "knuffle-dev" in text:
        raise SystemExit("Could not stamp docs/sw.js")
    return text


def publish_shell(html: str) -> str:
    """Copy the manifest and icons, and write a service worker named for this build.

    The version is a hash of the HTML, the manifest, the worker template and the
    icons. The stamped worker is written after the hash, so it cannot change it.
    """
    digest = hashlib.sha256()
    digest.update(html.encode("utf-8"))
    digest.update((SRC / "manifest.webmanifest").read_bytes())
    digest.update((SRC / "sw.js").read_bytes())
    for icon in sorted((SRC / "icons").iterdir()):
        if icon.is_file():
            digest.update(icon.name.encode("utf-8"))
            digest.update(icon.read_bytes())
    version = digest.hexdigest()[:12]
    worker = stamp_worker(version)

    DOCS.mkdir(exist_ok=True)
    (DOCS / "sw.js").write_text(worker, encoding="utf-8", newline="\n")
    shutil.copyfile(SRC / "manifest.webmanifest", DOCS / "manifest.webmanifest")
    icon_out = DOCS / "icons"
    if icon_out.exists():
        shutil.rmtree(icon_out)
    shutil.copytree(SRC / "icons", icon_out)
    return version


def main() -> None:
    inline_css.font_count = 0
    html = (SRC / "index.html").read_text(encoding="utf-8")
    html = re.sub(r'href="(icons/[^"]+)"', inline_icon, html)
    html, css_count = re.subn(r'<link rel="stylesheet" href="(css/[^"]+)"\s*/?>', inline_css, html)
    html, js_count = re.subn(r'<script src="(js/[^"]+)"></script>', inline_js, html)
    if css_count == 0 or js_count == 0:
        raise SystemExit("Nothing was inlined - has index.html changed?")
    if inline_css.font_count != 2:
        raise SystemExit(f"Expected 2 inlined fonts, got {inline_css.font_count}")
    if "fonts.googleapis.com" in html or "fonts.gstatic.com" in html:
        raise SystemExit("Build still references Google Fonts")
    OUT.parent.mkdir(exist_ok=True)
    PAGES.parent.mkdir(exist_ok=True)
    # Always LF, so a rebuild on Windows matches the committed Pages file.
    OUT.write_text(html, encoding="utf-8", newline="\n")
    PAGES.write_text(html, encoding="utf-8", newline="\n")
    if OUT.read_bytes() != PAGES.read_bytes():
        raise SystemExit("dist/Knuffle.html and docs/index.html differ")
    version = publish_shell(html)
    size = OUT.stat().st_size
    print(
        f"Built {OUT.relative_to(ROOT)} and {PAGES.relative_to(ROOT)}: "
        f"{css_count} stylesheet, {js_count} scripts, {inline_css.font_count} fonts, {size} bytes, cache knuffle-{version}"
    )


if __name__ == "__main__":
    main()
