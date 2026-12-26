#!/usr/bin/env python3
"""Generate plugin icons: deep indigo tile, gold orbit ring, teal companion.

Elgato wants PNGs at 1x and 2x, referenced in the manifest without an
extension. Run from the repo root: python3 scripts/make-icons.py
"""

from pathlib import Path

from PIL import Image, ImageDraw

BG = (20, 20, 43, 255)        # deep indigo
GOLD = (232, 179, 75, 255)
TEAL = (45, 212, 191, 255)
TRACK = (42, 42, 74, 255)

ROOT = Path(__file__).resolve().parent.parent
IMGS = ROOT / "net.adamstirtan.infographic.sdPlugin" / "imgs"


def tile(size: int, arc_fraction: float = 0.78, dot: bool = True) -> Image.Image:
    scale = 4  # supersample, then downscale for clean edges
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=s // 6, fill=BG)
    pad = s * 0.18
    box = [pad, pad, s - pad, s - pad]
    width = max(2, int(s * 0.075))
    d.arc(box, start=0, end=360, fill=TRACK, width=width)
    d.arc(box, start=-90, end=-90 + 360 * arc_fraction, fill=GOLD, width=width)
    if dot:
        r = s * 0.055
        cx, cy = s * 0.80, s * 0.24
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=TEAL)
    return img.resize((size, size), Image.LANCZOS)


def save(img: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path)
    print(path.relative_to(ROOT), img.size)


def pair(base: Path, size: int, **kwargs) -> None:
    save(tile(size, **kwargs), base.with_suffix(".png"))
    save(tile(size * 2, **kwargs), Path(str(base) + "@2x.png"))


# Plugin marketplace icon (256) and category icon (28).
pair(IMGS / "plugin" / "marketplace", 256)
pair(IMGS / "plugin" / "category-icon", 28)

# Per-action list icon (20) and default key image (72).
for name, fraction in [
    ("rack", 1.0),
    ("ollama", 0.6),
    ("h3", 0.75),
    ("github", 0.5),
    ("norgard", 0.4),
    ("dex", 0.9),
]:
    pair(IMGS / "actions" / name / "icon", 20, arc_fraction=fraction, dot=False)
    pair(IMGS / "actions" / name / "key", 72, arc_fraction=fraction)
