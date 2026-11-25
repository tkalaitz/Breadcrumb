"""
Generates Breadcrumb's logo and icon assets from brand/logo 3.png: a near-white slab-serif wordmark over a trail
that runs mint, yellow, orange (typed text, text that arrived in one edit, questions), on a solid black background.

  python3 scripts/brand.py

Outputs:
  packages/ui/src/brand/logo-on-dark.png   the wordmark and trail as supplied, with the black keyed out, trimmed
  packages/ui/src/brand/logo-on-light.png  the same, with the letters in ink for light backgrounds (the trail keeps its colours)
  apps/extension/public/icons/icon-{16,32,48,128}.png  toolbar and store icons: the wordmark's "B" and three dots
                                                        (mint, yellow, orange) on a dark rounded square
Requires Pillow.
"""
import colorsys
from pathlib import Path
from statistics import median
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "brand" / "logo 3.png"

INK = (10, 10, 10)          # --text in light mode
TILE = (20, 20, 20)         # the icon's square: the panel's ink
NOISE = 8                   # the black background carries values up to a few units; anything this dark is background
GREY = 0.25                 # below this saturation a pixel belongs to the white letters, above it to the trail
HEADER_HEIGHT = 120         # px; the panel shows the logo at about 24-28 CSS px, so this stays sharp at 3-4x
HUES = {"mint": 150, "yellow": 48, "orange": 25}   # rough hue of each part of the trail, in degrees


def hue(r, g, b):
    return colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)[0] * 360


def nearest(h):
    return min(HUES, key=lambda k: min(abs(h - HUES[k]), 360 - abs(h - HUES[k])))


def cores(src):
    """The trail's three colours as drawn: the median of the brightest pixels of each hue."""
    groups = {k: [] for k in HUES}
    px = src.load()
    for y in range(src.height):
        for x in range(src.width):
            r, g, b = px[x, y]
            mx, mn = max(r, g, b), min(r, g, b)
            if mx > 120 and (mx - mn) / mx > 0.4:
                groups[nearest(hue(r, g, b))].append((mx, (r, g, b)))
    out = {}
    for k, pix in groups.items():
        top = max(m for m, _ in pix)
        bright = [c for m, c in pix if m >= top * 0.92]
        out[k] = tuple(round(median(c[i] for c in bright)) for i in range(3))
    return out


def keyed():
    """The source with the black turned into transparency. Letters stay near-white; each trail pixel takes the exact
    colour of its part of the trail, and its brightness becomes its alpha (the anti-aliased edges over black)."""
    src = Image.open(SOURCE).convert("RGB")
    core = cores(src)
    paper = max(max(c) for c in [src.getpixel((x, y)) for x in range(0, src.width, 7) for y in range(0, src.height, 7)])
    out = Image.new("RGBA", src.size, (0, 0, 0, 0))
    letters = Image.new("RGBA", src.size, (0, 0, 0, 0))
    sp, op, lp = src.load(), out.load(), letters.load()
    for y in range(src.height):
        for x in range(src.width):
            r, g, b = sp[x, y]
            mx, mn = max(r, g, b), min(r, g, b)
            if mx <= NOISE:
                continue
            if (mx - mn) / mx < GREY:
                a = min(255, round(255 * mx / paper))
                op[x, y] = lp[x, y] = (245, 245, 245, a)
            else:
                c = core[nearest(hue(r, g, b))]
                op[x, y] = (*c, min(255, round(255 * mx / max(c))))
    box = out.getchannel("A").getbbox()
    return out.crop(box), letters.crop(box), core


def wordmarks(mark):
    pad = 8
    dark = Image.new("RGBA", (mark.width + 2 * pad, mark.height + 2 * pad), (0, 0, 0, 0))
    dark.paste(mark, (pad, pad))
    light = dark.copy()
    px = light.load()
    for y in range(light.height):
        for x in range(light.width):
            r, g, b, a = px[x, y]
            if a and (r, g, b) == (245, 245, 245):
                px[x, y] = (*INK, a)
    out = ROOT / "packages" / "ui" / "src" / "brand"
    out.mkdir(parents=True, exist_ok=True)
    width = round(dark.width * HEADER_HEIGHT / dark.height)
    for name, img in (("logo-on-dark.png", dark), ("logo-on-light.png", light)):
        img.resize((width, HEADER_HEIGHT), Image.LANCZOS).save(out / name, optimize=True)
    return width


def first_letter(letters):
    """The "B", from the letters alone (the trail runs under every column): cut at the first empty column after it."""
    alpha = letters.getchannel("A")
    box = alpha.getbbox()
    a = alpha.load()
    x = box[0]
    while x < box[2] and any(a[x, y] > 40 for y in range(box[1], box[3])):
        x += 1
    letter = letters.crop((box[0], box[1], x, box[3]))
    return letter.crop(letter.getchannel("A").point(lambda v: 255 if v > 40 else 0).getbbox())


def icon(size, letter, core):
    """The wordmark's "B" over three dots (mint, yellow, orange) on a dark rounded square, as on the brand board."""
    s = 8  # supersample
    S = size * s
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, S - 1, S - 1), radius=round(S * 0.22), fill=(*TILE, 255))
    # Small icons get bigger dots and less room around, so the three colours stay apart at 16 px.
    small = size <= 16
    b_h = S * (0.5 if small else 0.46)
    b_w = letter.width * b_h / letter.height
    dot = S * (0.17 if small else 0.12)
    gap = S * (0.06 if small else 0.065)
    space = S * (0.07 if small else 0.08)
    total_h = b_h + space + dot
    y0 = (S - total_h) / 2
    img.alpha_composite(letter.resize((round(b_w), round(b_h)), Image.LANCZOS), (round((S - b_w) / 2), round(y0)))
    row_w = 3 * dot + 2 * gap
    cy = y0 + b_h + space + dot / 2
    for i, k in enumerate(("mint", "yellow", "orange")):
        cx = (S - row_w) / 2 + dot / 2 + i * (dot + gap)
        d.ellipse((cx - dot / 2, cy - dot / 2, cx + dot / 2, cy + dot / 2), fill=(*core[k], 255))
    return img.resize((size, size), Image.LANCZOS)


def icons(letters, core):
    letter = first_letter(letters)
    out = ROOT / "apps" / "extension" / "public" / "icons"
    out.mkdir(parents=True, exist_ok=True)
    for size in (16, 32, 48, 128):
        icon(size, letter, core).save(out / f"icon-{size}.png", optimize=True)


if __name__ == "__main__":
    mark, letters, core = keyed()
    w = wordmarks(mark)
    icons(letters, core)
    print(f"trail colours: {core}; wordmarks: {w}x{HEADER_HEIGHT}px; icons: 16, 32, 48, 128")
