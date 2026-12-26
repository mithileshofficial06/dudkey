"""Prepares the two typefaces for the page.

Writes small WOFF2 files, and the outlines of the letters that hang from the wires and
stand on the badge.
"""

import json
from math import atan2, cos, pi, sin
from pathlib import Path

from fontTools import subset
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

WEB = Path(__file__).resolve().parent.parent
LATIN = ''.join(map(chr, range(0x20, 0x7F))) + '\u00a0\u2019\u201c\u201d\u00d7'
DRAWN = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,?!'&"


def stroke(pen, start, end, width):
    """A line with round ends, drawn clockwise like all outer lines of a TrueType letter."""
    r, turn = width / 2, atan2(end[1] - start[1], end[0] - start[0])
    at = lambda middle, angle, far=r: (round(middle[0] + far * cos(angle)), round(middle[1] + far * sin(angle)))
    pen.moveTo(at(start, turn + pi / 2))
    pen.lineTo(at(end, turn + pi / 2))
    for middle, first in ((end, turn + pi / 2), (start, turn - pi / 2)):
        for i in range(4):
            angle = first - i * pi / 4
            pen.qCurveTo(at(middle, angle - pi / 8, r / cos(pi / 8)), at(middle, angle - pi / 4))
        if middle is end:
            pen.lineTo(at(start, turn - pi / 2))
    pen.closePath()


def redraw(font):
    """In the original a 1 is a bare stroke like an I, and a 0 is as wide as an O. In numbers and
    in names of tokens nobody could tell them apart. So the 1 gets its flag, and the 0 gets
    narrower. There is a 0 with a stroke through it as well, for names."""
    glyf, wide = font['glyf'], font['hmtx']
    contours = lambda glyph: [
        [(x, y, on) for (x, y), on in zip(glyph.coordinates[a:b], glyph.flags[a:b])]
        for a, b in zip([0] + [e + 1 for e in glyph.endPtsOfContours], [e + 1 for e in glyph.endPtsOfContours])
    ]

    def put(name, lines, width, *strokes):
        pen = TTGlyphPen(None)
        for a, b, thick in strokes:
            stroke(pen, a, b, thick)
        added = pen.glyph()
        glyph = type(added)()
        glyph.numberOfContours = len(lines) + max(0, added.numberOfContours if strokes else 0)
        points = [p for line in lines for p in line]
        ends = [sum(len(line) for line in lines[: i + 1]) - 1 for i in range(len(lines))]
        if strokes:
            ends += [len(points) + end for end in added.endPtsOfContours]
            points += [(x, y, on) for (x, y), on in zip(added.coordinates, added.flags)]
        glyph.coordinates = type(glyf['one'].coordinates)([(round(x), round(y)) for x, y, _ in points])
        glyph.flags = bytearray(on & 1 for _, _, on in points)
        glyph.flags[0] |= 0x40  # Its parts lie on top of each other.
        glyph.endPtsOfContours = ends
        glyph.program = type(glyf['one'].program)()
        glyph.program.fromBytecode(b'')
        glyf[name] = glyph
        glyph.recalcBounds(glyf)
        wide[name] = (round(width), glyph.xMin)

    [stem] = contours(glyf['one'])
    left, right = min(x for x, _, _ in stem), max(x for x, _, _ in stem)
    high, thick, room = max(y for _, y, _ in stem), right - left, wide['one'][0] - right
    step = thick * 1.25 * wide['zero'][0] / 672
    top = ((left + right) / 2 + step, high - thick / 2)
    flag = (top[0] - 1.45 * step, top[1] - thick * 1.45)
    put('one', [[(x + step, y, on) for x, y, on in stem]], right + step + room, (top, flag, thick))

    outer, inner = contours(glyf['zero'])
    x0, x1 = min(x for x, _, _ in outer), max(x for x, _, _ in outer)
    pen_width, new, side = min(x for x, _, _ in inner) - x0, (x1 - x0) * 0.79, x0 * 1.15
    squeeze = lambda line, start, size: [
        (start + (x - min(p[0] for p in line)) * size / (max(p[0] for p in line) - min(p[0] for p in line)), y, on)
        for x, y, on in line
    ]
    ring = [squeeze(outer, side, new), squeeze(inner, side + pen_width, new - 2 * pen_width)]
    put('zero', ring, new + 2 * side)
    middle, dx, dy = (side + new / 2, 368), new * 0.25, 210
    bar = ((middle[0] - dx, middle[1] - dy), (middle[0] + dx, middle[1] + dy), pen_width * 0.72)
    font.setGlyphOrder([*font.getGlyphOrder(), 'zero.slash'])
    put('zero.slash', ring, new + 2 * side, bar)
    addOpenTypeFeaturesFromString(font, 'feature zero { sub zero by zero.slash; } zero;')
    return font


def shrink(font, target, name=None):
    if name:
        # Its licence keeps the original name for the original font.
        for record in font['name'].names:
            if record.nameID in (1, 4, 6, 16):
                record.string = name.replace(' ', '') if record.nameID == 6 else name
    options = subset.Options()
    options.flavor = 'woff2'
    options.layout_features = ['kern', 'liga', 'tnum', 'zero']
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
        shrink(redraw(TTFont(WEB / 'fonts' / f'{file}.ttf')), WEB / 'src' / 'fonts' / f"{name.lower().replace(' ', '-')}.woff2", name)


main()
