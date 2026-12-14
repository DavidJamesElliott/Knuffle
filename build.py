"""Bundle the Knuffle v4 app into one self-contained HTML file for sharing.

Usage:  python build.py
Output: dist/Knuffle.html  - the single file to send by WhatsApp or email
        docs/index.html    - the same file, published by GitHub Pages
Styles, scripts, icons and the self-hosted Inter font are inlined. The
system font remains the fallback. The two output files are byte-for-byte
identical, and the result does not depend on the clock or the machine.
"""
import base64
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "v4"
OUT = ROOT / "dist" / "Knuffle.html"
PAGES = ROOT / "docs" / "index.html"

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
    size = OUT.stat().st_size
    print(
        f"Built {OUT.relative_to(ROOT)} and {PAGES.relative_to(ROOT)}: "
        f"{css_count} stylesheet, {js_count} scripts, {inline_css.font_count} fonts, {size} bytes"
    )


if __name__ == "__main__":
    main()
