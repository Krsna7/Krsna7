# Turns words into pixel bitmaps for the "painted in contribution squares" text in the graphics.
# The words are drawn with a real typeface (Futura Bold here) at a small size with no smoothing,
# so the letters keep the typeface's proportions instead of a hand-made 5x7 pixel font.
# Prints JavaScript arrays to paste into tools/make-svgs.mjs (BITMAPS).
#
#   python3 tools/name-bitmap.py
#
# Needs Pillow (pip install pillow) and the font file below (it ships with macOS).
import json
from PIL import Image, ImageDraw, ImageFont

FONT = '/System/Library/Fonts/Supplemental/Futura.ttc'
FACE = 2  # Futura Bold

def bitmap(text, size):
    font = ImageFont.truetype(FONT, size, index=FACE)
    img = Image.new('1', (600, 80), 0)
    draw = ImageDraw.Draw(img)
    draw.fontmode = '1'  # hard pixels, no anti-aliasing
    draw.text((4, 4), text, font=font, fill=1)
    img = img.crop(img.getbbox())
    w, h = img.size
    return [''.join('#' if img.getpixel((x, y)) else '.' for x in range(w)) for y in range(h)]

words = {'Krishna': 12, 'Nimmala': 12, 'Eurus': 15}
for word, size in words.items():
    print(f'  {word}: {json.dumps(bitmap(word, size))},')
