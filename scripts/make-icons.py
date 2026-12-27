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
IMGS = ROOT / "net.adamstirtan.krelldeck.sdPlugin" / "imgs"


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


def calendar_tile(size: int) -> Image.Image:
    """Calendar glyph: gold header bar, teal day dots, on indigo."""
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=s // 6, fill=BG)
    x0, y0, x1, y1 = s * 0.20, s * 0.22, s * 0.80, s * 0.80
    d.rounded_rectangle([x0, y0, x1, y1], radius=s * 0.06, outline=TRACK, width=max(2, int(s * 0.045)))
    d.rounded_rectangle([x0, y0, x1, y0 + s * 0.16], radius=s * 0.06, fill=GOLD)
    d.rectangle([x0, y0 + s * 0.10, x1, y0 + s * 0.16], fill=GOLD)
    for row in range(2):
        for col in range(3):
            cx = x0 + (col + 0.5) * (x1 - x0) / 3
            cy = y0 + s * 0.30 + row * s * 0.18
            r = s * 0.045
            fill = TEAL if (row, col) != (0, 1) else GOLD
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=fill)
    return img.resize((size, size), Image.LANCZOS)


def calendar_pair(base: Path, size: int) -> None:
    save(calendar_tile(size), base.with_suffix(".png"))
    save(calendar_tile(size * 2), Path(str(base) + "@2x.png"))


# Plugin marketplace icon (256) and category icon (28).
pair(IMGS / "plugin" / "marketplace", 256)
pair(IMGS / "plugin" / "category-icon", 28)

# Per-action list icon (20) and default key image (72).
for name, fraction in [
    ("cpu", 0.65),
    ("ram", 0.5),
]:
    pair(IMGS / "actions" / name / "icon", 20, arc_fraction=fraction, dot=False)
    pair(IMGS / "actions" / name / "key", 72, arc_fraction=fraction)

calendar_pair(IMGS / "actions" / "calendar" / "icon", 20)
calendar_pair(IMGS / "actions" / "calendar" / "key", 72)


def github_tile(size: int) -> Image.Image:
    """Contribution squares in GitHub greens on indigo."""
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=s // 6, fill=BG)
    greens = [(33, 38, 45, 255), (14, 68, 41, 255), (0, 109, 50, 255),
              (38, 166, 65, 255), (57, 211, 83, 255)]
    pattern = [0, 1, 2, 0, 3, 1, 2, 4, 1, 0, 2, 3, 1, 2, 0, 4, 3, 2,
               0, 1, 3, 2, 4, 1, 2, 0, 1, 3, 2, 4]
    cols, rows, pad, gap = 6, 5, s * 0.14, s * 0.035
    cell = (s - pad * 2 - gap * (cols - 1)) / cols
    top = (s - (rows * cell + (rows - 1) * gap)) / 2
    for i, level in enumerate(pattern):
        x = pad + (i % cols) * (cell + gap)
        y = top + (i // cols) * (cell + gap)
        d.rounded_rectangle([x, y, x + cell, y + cell], radius=cell * 0.18,
                            fill=greens[level])
    return img.resize((size, size), Image.LANCZOS)


def github_pair(base: Path, size: int) -> None:
    save(github_tile(size), base.with_suffix(".png"))
    save(github_tile(size * 2), Path(str(base) + "@2x.png"))


github_pair(IMGS / "actions" / "github" / "icon", 20)
github_pair(IMGS / "actions" / "github" / "key", 72)


def music_tile(size: int, kind: str) -> Image.Image:
    """Music keys: gold glyph, teal companion dot, on indigo."""
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=s // 6, fill=BG)
    pad = s * 0.18
    box = [pad, pad, s - pad, s - pad]
    width = max(2, int(s * 0.075))
    d.arc(box, start=0, end=360, fill=TRACK, width=width)
    if kind == "play":
        d.polygon([(s * 0.40, s * 0.32), (s * 0.40, s * 0.68), (s * 0.68, s * 0.50)], fill=GOLD)
    else:
        d.polygon([(s * 0.30, s * 0.34), (s * 0.30, s * 0.66), (s * 0.52, s * 0.50)], fill=GOLD)
        d.polygon([(s * 0.48, s * 0.34), (s * 0.48, s * 0.66), (s * 0.70, s * 0.50)],
                  fill=(232, 179, 75, 184))
        d.rounded_rectangle([s * 0.72, s * 0.34, s * 0.78, s * 0.66], radius=s * 0.015, fill=GOLD)
    r = s * 0.055
    cx, cy = s * 0.80, s * 0.24
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=TEAL)
    return img.resize((size, size), Image.LANCZOS)


def music_pair(base: Path, size: int, kind: str) -> None:
    save(music_tile(size, kind), base.with_suffix(".png"))
    save(music_tile(size * 2, kind), Path(str(base) + "@2x.png"))


music_pair(IMGS / "actions" / "music-play" / "icon", 20, "play")
music_pair(IMGS / "actions" / "music-play" / "key", 72, "play")
music_pair(IMGS / "actions" / "music-next" / "icon", 20, "next")
music_pair(IMGS / "actions" / "music-next" / "key", 72, "next")


def dex_tile(size: int) -> Image.Image:
    """Dex: amber core, tilted gold orbit ring, teal companion, indigo."""
    import math
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=s // 6, fill=BG)
    # Tilted orbit ring on its own layer, rotated about the centre.
    ring = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    rd = ImageDraw.Draw(ring)
    rx, ry = s * 0.38, s * 0.15
    rd.ellipse([s / 2 - rx, s / 2 - ry, s / 2 + rx, s / 2 + ry],
               outline=GOLD, width=max(2, int(s * 0.032)))
    img.alpha_composite(ring.rotate(18, resample=Image.BICUBIC, center=(s / 2, s / 2)))
    d = ImageDraw.Draw(img)
    r = s * 0.175
    d.ellipse([s / 2 - r, s / 2 - r, s / 2 + r, s / 2 + r], fill=(242, 193, 78, 255))
    for dx in (-0.062, 0.062):
        er = s * 0.022
        ex, ey = s * (0.5 + dx), s * 0.485
        d.ellipse([ex - er, ey - er * 1.2, ex + er, ey + er * 1.2], fill=(36, 26, 8, 255))
    d.arc([s * 0.45, s * 0.50, s * 0.55, s * 0.60], start=15, end=165,
          fill=(36, 26, 8, 255), width=max(2, int(s * 0.018)))
    # Companion on the near side of the tilted orbit.
    theta = math.radians(35)
    ex, ey = rx * math.cos(theta), ry * math.sin(theta)
    t = math.radians(-18)
    cx = s / 2 + ex * math.cos(t) - ey * math.sin(t)
    cy = s / 2 + ex * math.sin(t) + ey * math.cos(t)
    cr = s * 0.045
    d.ellipse([cx - cr, cy - cr, cx + cr, cy + cr], fill=TEAL)
    return img.resize((size, size), Image.LANCZOS)


def dex_pair(base: Path, size: int) -> None:
    save(dex_tile(size), base.with_suffix(".png"))
    save(dex_tile(size * 2), Path(str(base) + "@2x.png"))


dex_pair(IMGS / "actions" / "dex" / "icon", 20)
dex_pair(IMGS / "actions" / "dex" / "key", 72)


def dex_note_tile(size: int) -> Image.Image:
    """Dex Note: speech bubble with text lines, gold/teal on indigo."""
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=s // 6, fill=BG)
    x0, y0, x1, y1 = s * 0.18, s * 0.20, s * 0.82, s * 0.68
    d.rounded_rectangle([x0, y0, x1, y1], radius=s * 0.09, fill=(29, 29, 61, 255), outline=GOLD, width=max(2, int(s * 0.035)))
    d.polygon([(s * 0.34, y1 - 2), (s * 0.34, s * 0.84), (s * 0.54, y1 - 2)], fill=(29, 29, 61, 255))
    d.line([(s * 0.34, y1 - 2), (s * 0.34, s * 0.84), (s * 0.54, y1 - 2)], fill=GOLD, width=max(2, int(s * 0.03)))
    for i, frac in enumerate([0.62, 0.48, 0.36]):
        y = s * (0.34 + i * 0.13)
        d.rounded_rectangle([s * 0.29, y, s * (0.29 + frac * 0.62), y + s * 0.045], radius=s * 0.02, fill=TEAL if i == 0 else (245, 241, 230, 255))
    r = s * 0.055
    cx, cy = s * 0.82, s * 0.18
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=TEAL)
    return img.resize((size, size), Image.LANCZOS)


def dex_note_pair(base: Path, size: int) -> None:
    save(dex_note_tile(size), base.with_suffix(".png"))
    save(dex_note_tile(size * 2), Path(str(base) + "@2x.png"))


dex_note_pair(IMGS / "actions" / "dex-note" / "icon", 20)
dex_note_pair(IMGS / "actions" / "dex-note" / "key", 72)
