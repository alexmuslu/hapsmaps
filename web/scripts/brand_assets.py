import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

NAME = "Haps Maps"
SLOGAN = "Don't miss anymore."
BLUE = (30, 144, 255)
GREY = (138, 138, 147)
GREY_ALPHA = 0.95
BACKGROUND = (17, 17, 20)
TOWER = (42, 236, 66, 200, 26)
BUILDING = (108, 236, 66, 112, 26)


def shade(rgb, factor):
    return tuple(max(0, min(255, round(c * factor))) for c in rgb)


def faces(x, base, width, height, depth):
    lift = depth * 0.6
    side = [(x + width, base), (x + width + depth, base - lift), (x + width + depth, base - height - lift), (x + width, base - height)]
    front = [(x, base), (x + width, base), (x + width, base - height), (x, base - height)]
    top = [(x, base - height), (x + width, base - height), (x + width + depth, base - height - lift), (x + depth, base - height - lift)]
    return [(side, 0.7), (front, 1.0), (top, 1.25)]


def shapes():
    return [(faces(*TOWER), BLUE, 1.0), (faces(*BUILDING), GREY, GREY_ALPHA)]


def bounds():
    points = [p for block, _, _ in shapes() for polygon, _ in block for p in polygon]
    xs, ys = [p[0] for p in points], [p[1] for p in points]
    return min(xs), min(ys), max(xs), max(ys)


def icon(size, background=None, margin=1 / 16):
    x0, y0, x1, y1 = bounds()
    side = max(x1 - x0, y1 - y0)
    pad = side * margin
    scale = 4 * size / (side + 2 * pad)
    offset_x = (side - (x1 - x0)) / 2 + pad - x0
    offset_y = (side - (y1 - y0)) / 2 + pad - y0
    canvas = Image.new("RGBA", (4 * size, 4 * size), background + (255,) if background else (0, 0, 0, 0))
    for block, colour, alpha in shapes():
        layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        draw = ImageDraw.Draw(layer)
        for polygon, factor in block:
            draw.polygon([((x + offset_x) * scale, (y + offset_y) * scale) for x, y in polygon], fill=shade(colour, factor) + (round(255 * alpha),))
        canvas = Image.alpha_composite(canvas, layer)
    return canvas.resize((size, size), Image.LANCZOS)


def svg():
    x0, y0, x1, y1 = bounds()
    side = max(x1 - x0, y1 - y0)
    pad = side / 16
    vx = x0 - (side - (x1 - x0)) / 2 - pad
    vy = y0 - (side - (y1 - y0)) / 2 - pad
    size = side + 2 * pad
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vx:.1f} {vy:.1f} {size:.1f} {size:.1f}">']
    for block, colour, alpha in shapes():
        parts.append(f'<g opacity="{alpha}">' if alpha < 1 else "<g>")
        for polygon, factor in block:
            points = " ".join(f"{x:.1f},{y:.1f}" for x, y in polygon)
            parts.append(f'<polygon points="{points}" fill="#{"".join(f"{c:02x}" for c in shade(colour, factor))}"/>')
        parts.append("</g>")
    parts.append("</svg>")
    return "\n".join(parts) + "\n"


def manifest():
    return {
        "name": NAME,
        "short_name": "Haps",
        "description": SLOGAN,
        "start_url": "/",
        "display": "standalone",
        "background_color": "#111114",
        "theme_color": "#111114",
        "icons": [
            {"src": "/icon-192.png", "sizes": "192x192", "type": "image/png"},
            {"src": "/icon-512.png", "sizes": "512x512", "type": "image/png"},
        ],
    }


def main(public):
    public.mkdir(parents=True, exist_ok=True)
    (public / "favicon.svg").write_text(svg())
    icon(32).save(public / "favicon-32.png")
    icon(64).save(public / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    icon(180, BACKGROUND, margin=1 / 8).save(public / "apple-touch-icon.png")
    icon(192, BACKGROUND, margin=1 / 8).save(public / "icon-192.png")
    icon(512, BACKGROUND, margin=1 / 8).save(public / "icon-512.png")
    (public / "site.webmanifest").write_text(json.dumps(manifest(), indent=2) + "\n")
    for name in ("favicon.svg", "favicon-32.png", "favicon.ico", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "site.webmanifest"):
        print(f"{public / name} {(public / name).stat().st_size // 1024} KiB")


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else Path("web/public"))
