"""
Generates Breadcrumb's logo and icon assets from brand/breadcrumb-logo-dark.png (placeholder logo:
near-white wordmark and mint dots on a transparent background, made for dark backgrounds).

  python3 scripts/brand.py

Outputs:
  packages/ui/src/brand/logo-on-dark.png   wordmark as supplied, trimmed
  packages/ui/src/brand/logo-on-light.png  same, with the wordmark recoloured to ink for light backgrounds
  apps/extension/public/icons/icon-{16,32,48,128}.png  toolbar/store icons (dot trail + nib)
Requires Pillow.
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "brand" / "breadcrumb-logo-dark.png"

INK = (28, 27, 25)          # --text in light mode
PAPER = (237, 241, 244)     # the wordmark's own near-white
MINT = (91, 207, 176)       # the logo's dots
HEADER_HEIGHT = 84          # px; shown at 28 CSS px, so 3x for sharp rendering


def is_dot(r, g, b):
    return g - r > 40


def wordmarks():
    src = Image.open(SOURCE).convert("RGBA")
    # The source has faint, almost-transparent noise across the canvas: drop it before trimming.
    alpha = src.getchannel("A").point(lambda a: 0 if a < 24 else a)
    src.putalpha(alpha)
    box = alpha.getbbox()
    pad = 6
    src = src.crop((box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad))
    light = src.copy()
    px = light.load()
    for y in range(light.height):
        for x in range(light.width):
            r, g, b, a = px[x, y]
            if a and not is_dot(r, g, b):
                px[x, y] = (*INK, a)
    out = ROOT / "packages" / "ui" / "src" / "brand"
    out.mkdir(parents=True, exist_ok=True)
    width = round(src.width * HEADER_HEIGHT / src.height)
    for name, img in (("logo-on-dark.png", src), ("logo-on-light.png", light)):
        img.resize((width, HEADER_HEIGHT), Image.LANCZOS).save(out / name, optimize=True)
    return width


def icon(size):
    """Dark rounded square, a trail of mint dots growing toward a pen nib (as in the logo). 16 px: dots only."""
    s = 8  # supersample
    S = size * s
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, S - 1, S - 1), radius=round(S * 0.22), fill=(*INK, 255))
    cy = S * 0.5
    if size <= 16:
        dots = [(0.18, 0.07), (0.42, 0.1), (0.74, 0.15)]  # about 1 px apart at 16 px
    else:
        dots = [(0.13, 0.06), (0.28, 0.085), (0.46, 0.115)]
    for fx, fr in dots:
        cx, r = S * fx, S * fr
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(*MINT, 255))
    if size > 16:
        # Fountain-pen nib pointing left, toward the dots: leaf-shaped body, slit, breather hole, collar.
        tip, L = S * 0.6, S * 0.36
        h = L * 0.44
        body = [(tip, cy), (tip + L * 0.5, cy - h * 0.85), (tip + L * 0.78, cy - h), (tip + L * 0.78, cy + h), (tip + L * 0.5, cy + h * 0.85)]
        d.polygon(body, fill=(*PAPER, 255))
        d.rectangle((tip + L * 0.84, cy - h * 1.05, tip + L * 0.96, cy + h * 1.05), fill=(*PAPER, 255))
        d.line((tip + L * 0.04, cy, tip + L * 0.5, cy), fill=(*INK, 255), width=max(1, round(L * 0.05)))
        hr = L * 0.075
        d.ellipse((tip + L * 0.5 - hr, cy - hr, tip + L * 0.5 + hr, cy + hr), fill=(*INK, 255))
    return img.resize((size, size), Image.LANCZOS)


def icons():
    out = ROOT / "apps" / "extension" / "public" / "icons"
    out.mkdir(parents=True, exist_ok=True)
    for size in (16, 32, 48, 128):
        icon(size).save(out / f"icon-{size}.png", optimize=True)


if __name__ == "__main__":
    w = wordmarks()
    icons()
    print(f"wordmarks: {w}x{HEADER_HEIGHT}px; icons: 16, 32, 48, 128")
