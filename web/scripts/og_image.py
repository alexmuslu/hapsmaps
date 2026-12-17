import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

WIDTH, HEIGHT = 1200, 630
BACKGROUND = (17, 17, 20)
BUILDING = (52, 52, 58)
GROUND = (12, 12, 14)
COLOURS = ["#e5484d", "#ee8a1f", "#00a888", "#9887ef", "#e24d8b", "#0aac23", "#d28e05", "#338ced"]


def hex_rgb(value):
    return tuple(int(value[i:i + 2], 16) for i in (1, 3, 5))


def shade(rgb, factor):
    return tuple(max(0, min(255, round(c * factor))) for c in rgb)


def block(draw, x, base, width, height, depth, colour):
    front = [(x, base), (x + width, base), (x + width, base - height), (x, base - height)]
    side = [(x + width, base), (x + width + depth, base - depth * 0.6), (x + width + depth, base - height - depth * 0.6), (x + width, base - height)]
    top = [(x, base - height), (x + width, base - height), (x + width + depth, base - height - depth * 0.6), (x + depth, base - height - depth * 0.6)]
    draw.polygon(side, fill=shade(colour, 0.7))
    draw.polygon(front, fill=colour)
    draw.polygon(top, fill=shade(colour, 1.25))


def skyline(draw, seed=7):
    rng = random.Random(seed)
    base = HEIGHT - 70
    x = 600
    coloured = {1: 0, 3: 3, 5: 7, 7: 1, 9: 2, 11: 5, 13: 4, 15: 6}
    index = 0
    while x < WIDTH - 40:
        width = rng.randint(30, 50)
        height = rng.randint(90, 360) if index % 3 else rng.randint(160, 420)
        colour = hex_rgb(COLOURS[coloured[index]]) if index in coloured else BUILDING
        block(draw, x, base, width, height, 18, colour)
        x += width + rng.randint(4, 10)
        index += 1
    draw.rectangle([0, base, WIDTH, HEIGHT], fill=GROUND)


def font(size, bold=False):
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for path in candidates:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default(size=size)


def main(output):
    image = Image.new("RGB", (WIDTH, HEIGHT), BACKGROUND)
    draw = ImageDraw.Draw(image)
    skyline(draw)
    draw.text((72, 150), "Haps", font=font(132, bold=True), fill=(244, 244, 247))
    draw.text((76, 318), "Auckland businesses", font=font(40), fill=(212, 212, 220))
    draw.text((76, 368), "on a 3D map", font=font(40), fill=(212, 212, 220))
    draw.text((76, 452), "haps.co.nz", font=font(30), fill=(111, 178, 255))
    output.parent.mkdir(parents=True, exist_ok=True)
    image.save(output)
    print(f"{output} {WIDTH}x{HEIGHT} {output.stat().st_size // 1024} KiB")


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else Path("web/public/og.png"))
