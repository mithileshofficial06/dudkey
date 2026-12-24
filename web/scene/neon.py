"""The letters that a glass bender would make: one line for each tube.

Blender and the page both read web/src/scene/neon.json, which this file writes.
A letter is one unit high. Its strokes are lines of (x, height) points.
"""

import json
import math
from pathlib import Path

HERE = Path(__file__).resolve().parent
TARGET = HERE.parent / 'src' / 'scene' / 'neon.json'


def arc(cx, cy, r, start, end, steps=10):
    points = []
    for i in range(steps + 1):
        angle = math.radians(start + (end - start) * i / steps)
        points.append((cx + r * math.cos(angle), cy + r * math.sin(angle)))
    return points


def bend(points, r=0.07, steps=4, closed=False):
    """Glass has no sharp corners."""
    count = len(points)
    out = []
    for i, (x, y) in enumerate(points):
        if not closed and i in (0, count - 1):
            out.append((x, y))
            continue
        ax, ay = points[i - 1]
        bx, by = points[(i + 1) % count]
        la, lb = math.hypot(ax - x, ay - y), math.hypot(bx - x, by - y)
        cut = min(r, la / 2, lb / 2)
        sx, sy = x + (ax - x) / la * cut, y + (ay - y) / la * cut
        ex, ey = x + (bx - x) / lb * cut, y + (by - y) / lb * cut
        for s in range(steps + 1):
            t = s / steps
            a, b, c = (1 - t) ** 2, 2 * t * (1 - t), t * t
            out.append((a * sx + b * x + c * ex, a * sy + b * y + c * ey))
    if closed:
        out.append(out[0])
    return out


R = 0.25  # half the width of a round letter

LETTERS = {
    'A': (0.54, [bend([(0, 0), (0.27, 1), (0.54, 0)]), [(0.11, 0.3), (0.43, 0.3)]]),
    'C': (0.5, [arc(R, 0.75, R, 8, 180) + arc(R, 0.25, R, 180, 352)]),
    'D': (0.5, [bend([(0, 0), (0, 1), (0.2, 1)])[:-1]
                + arc(0.22, 0.72, 0.28, 90, 0) + arc(0.22, 0.28, 0.28, 0, -90) + [(0, 0)]]),
    'E': (0.44, [bend([(0.44, 1), (0, 1), (0, 0), (0.44, 0)]), [(0.02, 0.52), (0.36, 0.52)]]),
    'F': (0.44, [bend([(0.44, 1), (0, 1), (0, 0)]), [(0.02, 0.52), (0.36, 0.52)]]),
    'I': (0.0, [[(0, 0), (0, 1)]]),
    'K': (0.5, [[(0, 0), (0, 1)], bend([(0.48, 1), (0.05, 0.47), (0.5, 0)], 0.05)]),
    'L': (0.42, [bend([(0, 1), (0, 0), (0.42, 0)])]),
    'M': (0.64, [bend([(0, 0), (0, 1), (0.32, 0.3), (0.64, 1), (0.64, 0)])]),
    'N': (0.5, [bend([(0, 0), (0, 1), (0.5, 0), (0.5, 1)])]),
    'O': (0.5, [arc(R, 0.75, R, 0, 180) + arc(R, 0.25, R, 180, 360) + [(0.5, 0.75)]]),
    'T': (0.5, [[(0, 1), (0.5, 1)], [(0.25, 0.97), (0.25, 0)]]),
    'U': (0.5, [[(0, 1)] + arc(R, 0.25, R, 180, 360) + [(0.5, 1)]]),
    'V': (0.52, [bend([(0, 1), (0.26, 0), (0.52, 1)])]),
    'Y': (0.52, [bend([(0, 1), (0.26, 0.48), (0.52, 1)]), [(0.26, 0.46), (0.26, 0)]]),
}

GAP = 0.2


def lay(word, height, at=(0.0, 0.0), gap=GAP):
    """The strokes of a word, letter by letter, with its base line starting at `at`.

    Returns (letters, width). Each letter is a list of strokes.
    """
    x = 0.0
    letters = []
    for sign in word:
        if sign == ' ':
            x += 0.42
            continue
        width, strokes = LETTERS[sign]
        letters.append(
            [[(at[0] + (x + px) * height, at[1] + py * height) for px, py in s] for s in strokes]
        )
        x += width + gap
    return letters, (x - gap) * height


def write():
    plain = {
        sign: {'width': width, 'strokes': [[[round(x, 4), round(y, 4)] for x, y in s] for s in strokes]}
        for sign, (width, strokes) in LETTERS.items()
    }
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    TARGET.write_text(json.dumps({'gap': GAP, 'letters': plain}, separators=(',', ':')) + '\n')


if __name__ == '__main__':
    write()
    print(TARGET, TARGET.stat().st_size, 'bytes')
