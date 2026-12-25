"""Prepares the two typefaces for the page.

Writes small WOFF2 files, and the outlines of the letters that hang from the wires and
stand on the badge.
"""

import json
from pathlib import Path

from fontTools import subset
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

WEB = Path(__file__).resolve().parent.parent
LATIN = ''.join(map(chr, range(0x20, 0x7F))) + '\u00a0\u2019\u201c\u201d\u00d7'
DRAWN = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,?!'&"


def shrink(font, target, name=None):
    if name:
        # Its licence keeps the original name for the original font.
        for record in font['name'].names:
            if record.nameID in (1, 4, 6, 16):
                record.string = name.replace(' ', '') if record.nameID == 6 else name
    options = subset.Options()
    options.flavor = 'woff2'
    options.layout_features = ['kern', 'liga', 'tnum']
    options.name_IDs = [0, 1, 2, 13, 14]
    tool = subset.Subsetter(options)
    tool.populate(text=LATIN)
    tool.subset(font)
    subset.save_font(font, str(target), options)
    print(target.name, target.stat().st_size, 'bytes')


def outlines(font):
    """Each letter as a list of drawing steps, in units of the height of a capital."""
    glyphs, names = font.getGlyphSet(), font.getBestCmap()
    high = font['OS/2'].sCapHeight or glyphs['H'].height
    if not high:
        high = 1434
    letters = {}
    for sign in DRAWN:
        pen = DecomposingRecordingPen(glyphs)
        glyphs[names[ord(sign)]].draw(pen)
        steps = []
        for kind, points in pen.value:
            flat = [round(v / high, 4) for point in points if point is not None for v in point]
            if kind == 'moveTo':
                steps.append(['M', *flat])
            elif kind == 'lineTo':
                steps.append(['L', *flat])
            elif kind == 'qCurveTo':
                # Points between the off-curve ones are left out in TrueType.
                off = [(flat[i], flat[i + 1]) for i in range(0, len(flat), 2)]
                for i in range(len(off) - 1):
                    cx, cy = off[i]
                    ex, ey = off[i + 1]
                    if i < len(off) - 2:
                        ex, ey = (cx + ex) / 2, (cy + ey) / 2
                    steps.append(['Q', cx, cy, round(ex, 4), round(ey, 4)])
            elif kind == 'closePath':
                steps.append(['Z'])
        letters[sign] = {'width': round(glyphs[names[ord(sign)]].width / high, 4), 'steps': steps}
    return letters


def main():
    league = instantiateVariableFont(TTFont(WEB / 'fonts' / 'LeagueGothic.ttf'), {'wdth': 100})
    file = WEB.parent / 'src' / 'letters.json'
    file.write_text(json.dumps(outlines(league), separators=(',', ':')) + '\n', newline='\n')
    print(file.name, file.stat().st_size, 'bytes')
    shrink(league, WEB / 'src' / 'fonts' / 'league-gothic.woff2')
    for file, name in (('routed-gothic', 'Dudkey Engraved'), ('routed-gothic-wide', 'Dudkey Engraved Wide')):
        shrink(TTFont(WEB / 'fonts' / f'{file}.ttf'), WEB / 'src' / 'fonts' / f"{name.lower().replace(' ', '-')}.woff2", name)


main()
