"""Draws docs/how-it-works.svg, the picture in the README: an enamel sign with four doors.

The letters are outlines, so it looks the same everywhere and loads nothing.
"""

from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

WEB = Path(__file__).resolve().parent.parent
INK, CREAM, SHADE = '#1b2426', '#f6ead2', '#d9c7a0'
MUSTARD, GREEN, RED, GOLD, LIGHT = '#d8962c', '#1f6b67', '#b5432b', '#eeb23f', '#fff6dc'
RUST = '#a99a78'

WIDE, HIGH = 1200, 590
FLOOR = 372

parts = []
letters = {}


def number(value):
    return f'{value:.1f}'.rstrip('0').rstrip('.')


def path(d, fill='none', stroke=None, width=2.0, **more):
    line = f' stroke="{stroke}" stroke-width="{number(width)}"' if stroke else ''
    rest = ''.join(f' {name.replace("_", "-")}="{value}"' for name, value in more.items())
    parts.append(f'<path fill="{fill}"{line}{rest} d="{d}"/>')


def box(x, y, w, h, fill='none', stroke=None, width=2.0, **more):
    path(f'M{number(x)} {number(y)}h{number(w)}v{number(h)}h{number(-w)}z', fill, stroke, width, **more)


def ring(x, y, r):
    return f'M{number(x - r)} {number(y)}a{r} {r} 0 1 0 {2 * r} 0a{r} {r} 0 1 0 {-2 * r} 0z'


class Face:
    def __init__(self, name, font, gap):
        self.name, self.gap = name, gap
        self.high = font['OS/2'].sCapHeight or 1434
        self.glyphs, self.names = font.getGlyphSet(), font.getBestCmap()

    def glyph(self, sign):
        return self.glyphs[self.names[ord(sign)]]

    def width(self, words, size):
        return sum(self.glyph(sign).width / self.high + self.gap for sign in words) * size

    def write(self, words, x, base, size, fill=INK):
        """`size` is the height of a capital. Each letter is drawn once and then used again."""
        placed, at = '', 0
        for sign in words:
            pen = SVGPathPen(self.glyphs, ntos=lambda value: str(round(value)))
            self.glyph(sign).draw(pen)
            if pen.getCommands():
                name = f'{self.name}{ord(sign)}'
                letters[name] = f'<path id="{name}" d="{pen.getCommands()}"/>'
                placed += f'<use href="#{name}" x="{round(at)}"/>'
            at += self.glyph(sign).width + self.gap * self.high
        scale = size / self.high
        parts.append(
            f'<g fill="{fill}" transform="translate({number(x)} {number(base)}) '
            f'scale({scale:.5f} {-scale:.5f})">{placed}</g>'
        )
        return x + at * scale


loud = Face('l', instantiateVariableFont(TTFont(WEB / 'fonts' / 'LeagueGothic.ttf'), {'wdth': 100}), 0.05)
calm = Face('r', TTFont(WEB / 'fonts' / 'routed-gothic.ttf'), 0.06)


def lines(words, x, base, wide, size=14.5, lead=27, fill=INK):
    """Breaks the text where the column ends."""
    row = ''
    for word in words.split():
        if row and calm.width(f'{row} {word}', size) > wide:
            calm.write(row, x, base, size, fill)
            row, base = word, base + lead
        else:
            row = f'{row} {word}'.strip()
    calm.write(row, x, base, size, fill)
    return base


def door(x, paint, slab=100, tall=212):
    """A motel door with its three diamonds. Returns where the lock is."""
    top = FLOOR - tall
    box(x - 9, top - 9, slab + 18, tall + 9, INK)
    box(x, top, slab, tall, paint)
    for at in (48, 104, 160):
        cx, cy = x + slab / 2 - 6, top + at
        path(f'M{number(cx)} {cy - 21}l17 21l-17 21l-17 -21z', stroke=CREAM, width=3)
    box(x + slab - 21, top + 100, 13, 30, INK)
    return x + slab - 14.5, top + 115


def key(x, y, paint, turn=0, long=46):
    """A key that points to the right. x and y are the middle of its ring."""
    teeth = f'M12 -3h{long}v6h-5v8h-5v-8h-5v6h-5v-6H12z'
    parts.append(
        f'<g transform="translate({number(x)} {number(y)}) rotate({turn})">'
        f'<path fill="{paint}" fill-rule="evenodd" d="{ring(0, 0, 13)}{ring(-3, 0, 4.5)}{teeth}"/></g>'
    )


def coins(x, floor, piles):
    for at, many in enumerate(piles):
        for n in range(many):
            box(x + at * 30 + (2 if n % 3 == 1 else 0), floor - 9 - n * 9, 27, 9, GOLD, INK, 2)


def arrow(x, y, long=34, paint=RED):
    path(f'M{number(x)} {y - 6}h{long - 18}v-10l20 16l-20 16v-10h{18 - long}z', paint)


# ---- The plate ----

box(0, 0, WIDE, HIGH, CREAM)
box(13, 13, WIDE - 26, HIGH - 26, stroke=INK, width=2.5)
for x, y in ((31, 31), (WIDE - 31, 31), (31, HIGH - 31), (WIDE - 31, HIGH - 31)):
    path(ring(x, y, 7), SHADE, INK, 1.5)
    path(f'M{x - 4} {y - 3}l8 6', stroke=INK, width=2)

COLUMNS = [52, 334, 616, 898]
COLUMN = 252
TITLES = ['FIND', 'SEAL', 'POT', 'WARRANTY']
for n, (x, title) in enumerate(zip(COLUMNS, TITLES)):
    loud.write(title, loud.write(str(n + 1), x, 112, 47, RED) + 11, 112, 47)

box(40, FLOOR, WIDE - 80, 5, INK)

# ---- 1. Every way in ----

x = COLUMNS[0]
door(x + 9, MUSTARD)
for n, name in enumerate(['old key', 'co-signer', 'allowance', 'offer', 'admin']):
    y = 178 + n * 43
    key(x + 170, y, INK, 180, 32)
    calm.write(name, x + 193, y + 5.5, 11.5)

# ---- 2. One new key ----

x = COLUMNS[1]
lock = door(x + 9, MUSTARD)
key(lock[0] + 66, lock[1], RED, 180, 52)
for at, turn, up in ((168, 180, 14), (208, 2, 14), (176, -16, 37), (227, 186, 38), (190, 7, 61)):
    key(x + at, FLOOR - up, RUST, turn, 30)

# ---- 3. The money in the room ----

x = COLUMNS[2]
door(x + 9, GREEN)
box(x + 138, 212, 110, 104, LIGHT)
coins(x + 149, 313, [6, 9, 4])
box(x + 138, 212, 110, 104, stroke=INK, width=7)
box(x + 131, 316, 124, 9, INK)
loud.write('100 XLM', x + 141, 196, 25, RED)
path(ring(0, 0, 13) + ring(-3, 0, 4.5) + 'M12 -3h13l4 3l-6 3H12z', RED, fill_rule='evenodd',
     transform=f'translate({x + 152} {FLOOR - 15}) rotate(9)')
path('M0 -3h24v6h-5v8h-5v-8h-5v6h-5v-6H0l5 -3z', RED, transform=f'translate({x + 196} {FLOOR - 13}) rotate(-14)')

# ---- 4. What waits for the buyer ----


def suitcase(x, floor):
    """The buyer, on the way to the next town."""
    path(f'M{x + 22} {floor - 43}v-9h20v9', stroke=INK, width=4)
    box(x, floor - 43, 64, 43, MUSTARD, INK, 4)
    for at in (13, 46):
        box(x + at, floor - 43, 5, 43, INK)


def shop(x, floor):
    """The seller, who stays."""
    path(f'M{x} {floor}v-40h64v40z', LIGHT, INK, 4)
    path(f'M{x - 5} {floor - 38}l7 -16h60l7 16z', GREEN, INK, 4)
    box(x + 38, floor - 26, 15, 26, INK)


x = COLUMNS[3]
SHELF = 222
coins(x + 8, SHELF, [2])
loud.write('10', x + 11, SHELF - 27, 22)
box(x + 84, SHELF - 78, 134, 78, LIGHT)
coins(x + 92, SHELF, [3, 5, 4, 2])
box(x + 84, SHELF - 78, 134, 78, stroke=INK, width=7)
loud.write('40 WAIT', x + 116, SHELF - 53, 17, RED)
box(x, SHELF, COLUMN - 14, 5, INK)
key(x + 20, SHELF + 41, RED, 0, 44)
arrow(x + 98, SHELF + 41, 44)
suitcase(x + 162, SHELF + 65)
path(ring(x + 40, FLOOR - 32, 19), 'none', INK, 3.5)
path(f'M{x + 40} {FLOOR - 44}v12h9', stroke=INK, width=3.5)
arrow(x + 98, FLOOR - 32, 44, GREEN)
shop(x + 162, FLOOR)

# ---- In words ----

FIRST = 416
lines('The usual lock turns off keys. What they handed out before goes on working. Dudkey lists it.', COLUMNS[0], FIRST, COLUMN)
lines('One transaction turns every old key off and one new key on. The new one clears out the rest.', COLUMNS[1], FIRST, COLUMN)
lines('The new key puts money behind the promise that no more will be made, and turns itself off. Whoever makes one more takes it all.', COLUMNS[2], FIRST, COLUMN)
lines('A buyer pays 50 XLM, and 40 of them wait. If somebody takes the pot in time, every buyer gets them back. If not, the seller does.', COLUMNS[3], FIRST, COLUMN)

told = (
    'How Dudkey works. 1, find: the usual lock turns off keys, but allowances, open offers and other '
    'admins go on working, and Dudkey lists them. 2, seal: one transaction turns every old key off and '
    'one new key on, which clears out the rest. 3, pot: the new key puts money behind the promise that '
    'no more will be made, and turns itself off. Whoever makes one more unit takes it all. '
    '4, warranty: a buyer pays 50 XLM, and 40 of them wait. If somebody takes the pot in time, every '
    'buyer gets them back. If not, the seller does.'
)
svg = (
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WIDE} {HIGH}" width="{WIDE}" height="{HIGH}" role="img">'
    f'<title>{told}</title><defs>{"".join(letters.values())}</defs>{"".join(parts)}</svg>\n'
)
file = WEB.parent / 'docs' / 'how-it-works.svg'
file.write_text(svg, encoding='utf-8', newline='\n')
print(file.name, file.stat().st_size, 'bytes')
