"""Compress the two source illustrations, and render the Open Graph image."""
import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public/art"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("court", type=Path)
    parser.add_argument("stage", type=Path)
    parser.add_argument("font", type=Path)
    args = parser.parse_args()
    PUBLIC.mkdir(parents=True, exist_ok=True)
    for name, source, max_size, quality in [
        ("court", args.court, (1550, 1050), 88),
        ("stage", args.stage, (1240, 830), 86),
    ]:
        with Image.open(source) as raw:
            art = raw.convert("RGB")
            art.thumbnail(max_size)
            art.save(PUBLIC / f"{name}.webp", quality=quality, method=6)
    image = ImageOps.fit(Image.open(PUBLIC / "court.webp"), (1200, 630), centering=(.5, .35)).convert("RGBA")
    overlay = Image.new("RGBA", image.size)
    shade = ImageDraw.Draw(overlay)
    for x in range(750):
        shade.line((x, 0, x, 630), fill=(32, 22, 17, round(210*(1-x/750)**1.02)))
    image = Image.alpha_composite(image, overlay).convert("RGB")
    draw = ImageDraw.Draw(image)

    def font(size):
        face = ImageFont.truetype(args.font, size)
        face.set_variation_by_name("Bold")
        return face

    draw.rectangle((23, 23, 1177, 607), outline="#b78e56", width=2)
    draw.line((85, 156, 132, 156), fill="#dcaf71", width=2)
    draw.text((146, 138), "飛鳥の聴き分け遊び", font=font(26), fill="#e7c58d")
    draw.text((77, 187), "聖徳太子", font=font(112), fill="#f6e9c9")
    draw.text((87, 329), "ゲ ー ム", font=font(46), fill="#f6e9c9")
    draw.text((88, 455), "鳴らなかった音を見破る。", font=font(28), fill="#f6e9c9")
    image.save(PUBLIC / "ogp.jpg", quality=88, optimize=True)


if __name__ == "__main__":
    main()
