"""Bundle the Knuffle v4 app into one self-contained HTML file for sharing.

Usage:  python build.py
Output: dist/Knuffle.html  - the single file to send by WhatsApp or email
        docs/index.html    - the same file, published by GitHub Pages
Styles, scripts and icons are inlined; only the optional Inter font is still loaded
from Google Fonts, falling back to the system font offline.
"""
import base64
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "v4"
OUT = ROOT / "dist" / "Knuffle.html"
PAGES = ROOT / "docs" / "index.html"


def inline_css(match: re.Match) -> str:
    css = (SRC / match.group(1)).read_text(encoding="utf-8")
    return "<style>\n" + css.replace("</style", "<\\/style") + "\n</style>"


def inline_js(match: re.Match) -> str:
    js = (SRC / match.group(1)).read_text(encoding="utf-8")
    return "<script>\n" + js.replace("</script", "<\\/script") + "\n</script>"


ICON_TYPES = {".svg": "image/svg+xml", ".png": "image/png"}


def inline_icon(match: re.Match) -> str:
    path = SRC / match.group(1)
    data = base64.b64encode(path.read_bytes()).decode("ascii")
    return f'href="data:{ICON_TYPES[path.suffix]};base64,{data}"'


def main() -> None:
    html = (SRC / "index.html").read_text(encoding="utf-8")
    html = re.sub(r'href="(icons/[^"]+)"', inline_icon, html)
    html, css_count = re.subn(r'<link rel="stylesheet" href="(css/[^"]+)"\s*/?>', inline_css, html)
    html, js_count = re.subn(r'<script src="(js/[^"]+)"></script>', inline_js, html)
    if css_count == 0 or js_count == 0:
        raise SystemExit("Nothing was inlined - has index.html changed?")
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(html, encoding="utf-8")
    PAGES.parent.mkdir(exist_ok=True)
    PAGES.write_text(html, encoding="utf-8")
    print(f"Built {OUT.relative_to(ROOT)} and {PAGES.relative_to(ROOT)}: {css_count} stylesheet, {js_count} scripts, {OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
