"""メイクテンのアイコン（オリジナルの図形）: python3 tools/make_icons.py"""
from PIL import Image, ImageDraw, ImageFont
import os
S = 1024
img = Image.new("RGB", (S, S), (14, 17, 13))
d = ImageDraw.Draw(img)
fp = None
for f in ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"]:
    if os.path.exists(f):
        fp = f
        break
big = ImageFont.truetype(fp, 360) if fp else None
mid = ImageFont.truetype(fp, 150) if fp else None
def ctext(x, y, t, font, fill):
    bb = d.textbbox((0, 0), t, font=font)
    d.text((x - (bb[2] - bb[0]) / 2 - bb[0], y - (bb[3] - bb[1]) / 2 - bb[1]), t, font=font, fill=fill)
# 4枚のカード
for i, t in enumerate("1158"):
    x = 92 + i * 220
    d.rounded_rectangle([x, 96, x + 180, 316], radius=34, fill=(241, 239, 230))
    if mid:
        ctext(x + 90, 206, t, mid, (27, 29, 24))
# 10
d.rounded_rectangle([212, 420, 812, 930], radius=80, fill=(169, 212, 106))
if big:
    ctext(512, 675, "10", big, (20, 32, 5))
out = os.path.join(os.path.dirname(__file__), "..", "icons")
os.makedirs(out, exist_ok=True)
for k in (180, 192, 512):
    img.resize((k, k), Image.LANCZOS).save(os.path.join(out, f"icon-{k}.png"), optimize=True)
print("ok")
