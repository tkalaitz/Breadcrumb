"""
Generates Breadcrumb's logo and icon assets from brand/breadcrumb-logo.png: a near-white slab-serif wordmark
with a mint full stop, on a solid black background.

  python3 scripts/brand.py

Outputs:
  packages/ui/src/brand/logo-on-dark.png   the wordmark as supplied, with the black keyed out, trimmed
  packages/ui/src/brand/logo-on-light.png  the same, with the letters in ink for light backgrounds (the dot stays mint)
  apps/extension/public/icons/icon-{16,32,48,128}.png  toolbar and store icons: the wordmark's "B." on a dark square
Requires Pillow.
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "brand" / "breadcrumb-logo.png"

INK = (10, 10, 10)          # --text in light mode
TILE = (20, 20, 20)         # the icon's square: the panel's ink
PAPER = (240, 243, 245)     # the wordmark's own near-white
MINT = (80, 206, 174)       # the full stop
HEADER_HEIGHT = 84          # px; the panel shows the wordmark at about 20-28 CSS px, so this stays sharp
NOISE = 6                   # the black background carries values up to about 1-2; anything this dark is background


def is_mint(r, g, b):
    """The full stop, including its anti-aliased edge over black (a darker mint keeps the same proportions)."""
    return g > 12 and g > r * 1.6


def keyed():
    """The source with the black background turned into transparency: colour stays, brightness becomes alpha."""
    src = Image.open(SOURCE).convert("RGB")
    out = Image.new("RGBA", src.size, (0, 0, 0, 0))
    sp, op = src.load(), out.load()
    for y in range(src.height):
        for x in range(src.width):
            r, g, b = sp[x, y]
            if max(r, g, b) <= NOISE:
                continue
            if is_mint(r, g, b):
                op[x, y] = (*MINT, min(255, round(255 * g / MINT[1])))
            else:
                op[x, y] = (*PAPER, min(255, round(255 * max(r, g, b) / max(PAPER))))
    return out.crop(out.getchannel("A").getbbox())


def wordmarks(mark):
    pad = 6
    dark = Image.new("RGBA", (mark.width + 2 * pad, mark.height + 2 * pad), (0, 0, 0, 0))
    dark.paste(mark, (pad, pad))
    light = dark.copy()
    px = light.load()
    for y in range(light.height):
        for x in range(light.width):
            r, g, b, a = px[x, y]
            if a and (r, g, b) == PAPER:
                px[x, y] = (*INK, a)
    out = ROOT / "packages" / "ui" / "src" / "brand"
    out.mkdir(parents=True, exist_ok=True)
    width = round(dark.width * HEADER_HEIGHT / dark.height)
    for name, img in (("logo-on-dark.png", dark), ("logo-on-light.png", light)):
        img.resize((width, HEADER_HEIGHT), Image.LANCZOS).save(out / name, optimize=True)
    return width


def first_letter(mark):
    """The "B": cut at the faintest column where the B ends and the r begins (the source has faint noise there)."""
    alpha = mark.getchannel("A").load()
    h = mark.height
    # The B is a little narrower than it is tall; search the band where its right edge must be.
    band = range(round(h * 0.6), round(h * 1.3))
    x = min(band, key=lambda c: max(alpha[c, y] for y in range(h)))
    letter = mark.crop((0, 0, x, h))
    solid = letter.getchannel("A").point(lambda a: 255 if a > 40 else 0)
    return letter.crop(solid.getbbox())


def icon(size, letter):
    """The wordmark's "B" and its mint full stop on a dark rounded square."""
    s = 8  # supersample
    S = size * s
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, S - 1, S - 1), radius=round(S * 0.22), fill=(*TILE, 255))
    # In the wordmark the full stop is about 0.3 of the B's height, set about 0.1 of it after the letter.
    dot_d, gap = 0.3, 0.1
    group_w = letter.width / letter.height + gap + dot_d          # in units of the B's height
    margin = 0.16 if size > 16 else 0.12
    h = min(S * (1 - 2 * margin) / group_w, S * 0.62)
    w = round(letter.width * h / letter.height)
    x0 = round((S - group_w * h) / 2)
    y0 = round((S - h) / 2)
    img.alpha_composite(letter.resize((w, round(h)), Image.LANCZOS), (x0, y0))
    r = dot_d * h / 2
    cx, cy = x0 + w + gap * h + r, y0 + h - r
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(*MINT, 255))
    return img.resize((size, size), Image.LANCZOS)


def icons(mark):
    letter = first_letter(mark)
    out = ROOT / "apps" / "extension" / "public" / "icons"
    out.mkdir(parents=True, exist_ok=True)
    for size in (16, 32, 48, 128):
        icon(size, letter).save(out / f"icon-{size}.png", optimize=True)


if __name__ == "__main__":
    mark = keyed()
    w = wordmarks(mark)
    icons(mark)
    print(f"wordmarks: {w}x{HEADER_HEIGHT}px; icons: 16, 32, 48, 128")
