"""Draw the Knuffle app icons (no image libraries needed).

Usage:  python tools/make_icons.py
Writes: v4/icons/favicon.svg              - browser tab icon
        v4/icons/apple-touch-icon.png     - 180x180 home-screen icon (iOS rounds the corners itself)
        v4/icons/icon-192.png             - install icon
        v4/icons/icon-512.png             - install icon
        v4/icons/icon-maskable-512.png    - same tile, pips kept inside the mask safe zone

The design matches the setup-screen logo: a mint tile with the five face of a die.
"""
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "v4" / "icons"

TILE = (0xD4, 0xEF, 0xE3)  # --mint-tint
PIP = (0x2F, 0x5E, 0x4A)   # --mint-ink

# Pip centres and radius on a 64-unit grid, shared by the SVG and the PNG.
PIPS = [(21, 21), (43, 21), (32, 32), (21, 43), (43, 43)]
PIP_R = 5.5

SVG = (
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'>"
    "<rect width='64' height='64' rx='16' fill='#D4EFE3'/>"
    "<g fill='#2F5E4A'>"
    + "".join(f"<circle cx='{x}' cy='{y}' r='{PIP_R}'/>" for x, y in PIPS)
    + "</g></svg>\n"
)


def png(size: int, supersample: int = 4, inset: float = 0.0) -> bytes:
    """Mint tile with anti-aliased pips, as RGB PNG bytes.

    inset is the fraction of the canvas left empty on each edge. Maskable
    icons use 0.1 so the pips stay inside the centre 80% safe zone; the mint
    fill still covers the whole icon, so a circular mask stays mint.
    """
    span = 1.0 - 2.0 * inset
    rows = []
    for py in range(size):
        row = bytearray([0])  # filter type: none
        for px in range(size):
            hits = 0
            for sy in range(supersample):
                for sx in range(supersample):
                    gx = (px + (sx + 0.5) / supersample) / size
                    gy = (py + (sy + 0.5) / supersample) / size
                    x = (gx - inset) / span * 64
                    y = (gy - inset) / span * 64
                    if any((x - cx) ** 2 + (y - cy) ** 2 <= PIP_R ** 2 for cx, cy in PIPS):
                        hits += 1
            a = hits / supersample ** 2
            row += bytes(round(TILE[i] * (1 - a) + PIP[i] * a) for i in range(3))
        rows.append(bytes(row))

    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    header = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)  # 8-bit RGB
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(b"".join(rows), 9)) + chunk(b"IEND", b"")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "favicon.svg").write_text(SVG, encoding="utf-8")
    (OUT / "apple-touch-icon.png").write_bytes(png(180))
    (OUT / "icon-192.png").write_bytes(png(192))
    (OUT / "icon-512.png").write_bytes(png(512))
    (OUT / "icon-maskable-512.png").write_bytes(png(512, inset=0.1))
    print("Wrote", ", ".join(str(p.relative_to(ROOT)) for p in sorted(OUT.iterdir())))


if __name__ == "__main__":
    main()
