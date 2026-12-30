# Exports real letter outlines (vector paths) from a typeface into tools/glyphs.json,
# so the graphics can draw crisp type without depending on fonts installed on the viewer's machine.
#
#   python3 tools/glyphs.py
#
# Needs fontTools (pip install fonttools). Futura ships with macOS.
import json
from fontTools.ttLib import TTCollection
from fontTools.pens.svgPathPen import SVGPathPen

FONT, FACE = '/System/Library/Fonts/Supplemental/Futura.ttc', 2  # Futura Bold
CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789·&+-./'

font = TTCollection(FONT).fonts[FACE]
cmap, glyphs = font.getBestCmap(), font.getGlyphSet()
os2 = font['OS/2']
out = {'unitsPerEm': font['head'].unitsPerEm, 'capHeight': os2.sCapHeight, 'xHeight': os2.sxHeight, 'glyphs': {}}
for ch in CHARS + ' ':
    name = cmap.get(ord(ch))
    if not name:
        continue
    pen = SVGPathPen(glyphs)
    glyphs[name].draw(pen)
    out['glyphs'][ch] = {'d': pen.getCommands(), 'adv': glyphs[name].width}
json.dump(out, open(__file__.replace('glyphs.py', 'glyphs.json'), 'w'))
print('glyphs:', len(out['glyphs']), 'capHeight', out['capHeight'], 'xHeight', out['xHeight'])
