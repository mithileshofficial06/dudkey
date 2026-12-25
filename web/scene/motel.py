"""Builds the motel. Run inside Blender by render.py and bake.py.

Every room is a token. Its issuer is the lock on the door.
"""

import json
import math
import random
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

import neon
from kit import (
    SKY, VIEWER, arc, box, cut, glass, lathe, letters, light, linear, paint, put, put_open, ribbon, sheet, side_slab,
    slab, tube, width_of,
)

HERE = Path(__file__).resolve().parent
FONTS = HERE.parent / 'fonts'
# Where 100 coins lie after they fell into the pot. From coins.py.
HEAP = json.loads((HERE / 'heap.json').read_text())

WALK = 0.14  # the top of the walkway
CEILING = 2.95
BAY = 4.5
ROOMS = {'101': 0.6, '102': 6.9, '103': 12.6}
OFFICE = (-4.9, -0.6)
SCREENS = [(-0.6, 0.6), (11.4, 12.6)]
ALCOVE = (5.1, 6.9)
END = 17.1

DOOR = (0.45, 1.4)  # from the left side of a room
HINGE = (0.456, 0.042)  # the same, and how deep it sits
AJAR = 1.25  # how far a door opens, as an angle
LOCK = (1.285, 0.98)  # the keyhole, from the left side of a room, and its height
WINDOW = (2.3, 4.12)
SILL, HEAD = 0.98, 2.2
POT = (3.1, 0.54)
METER = (0.02, -1.85)


class Paints:
    """Everything in the motel is painted from this small tin."""

    def __init__(self):
        self.wall = paint('wall', '#ead9be', 0.85, bump=0.25, scale=60)
        self.band = paint('band', '#b5523b', 0.7, bump=0.2, scale=60)
        self.trim = paint('trim', '#f3e8d2', 0.45)
        self.redcoat = paint('redcoat', '#b5523b', 0.7, coat=True)
        self.creamcoat = paint('creamcoat', '#f3e8d2', 0.6, coat=True)
        self.suncoat = paint('suncoat', '#d9a13b', 0.6, coat=True)
        self.inkcoat = paint('inkcoat', '#23292a', 0.6, coat=True)
        self.roof = paint('roof', '#4a4f4c', 0.9, bump=0.4, scale=90)
        self.soffit = paint('soffit', '#c98d54', 0.55)
        self.fascia = paint('fascia', '#8fbfae', 0.45)
        self.steel = paint('steel', '#d9d3c4', 0.35, metal=0.0)
        self.chrome = paint('chrome', '#d8d8d4', 0.18, metal=1.0)
        self.brass = paint('brass', '#c79a4b', 0.28, metal=1.0)
        self.gold = paint('gold', '#d9a548', 0.3, metal=1.0)
        self.potwhite = paint('potwhite', '#f1ead8', 0.2)
        self.potrim = paint('potrim', '#27506b', 0.25)
        self.needle = paint('needle', '#b8321c', 0.4)
        self.poster = paint('poster', '#efe0c0', 0.9)
        self.dark = paint('dark', '#23292a', 0.6)
        self.concrete = paint('concrete', '#a9a294', 0.9, bump=0.3, scale=30)
        self.block = paint('block', '#efe2cc', 0.85, bump=0.15, scale=60)
        self.asphalt = paint('asphalt', '#2b3032', 0.55, bump=0.35, scale=120)
        self.sand = paint('sand', '#b98d62', 0.95, bump=0.5, scale=6)
        self.line = paint('line', '#d8d2c2', 0.8)
        self.doors = {
            '101': paint('door101', '#d9a13b', 0.35),
            '102': paint('door102', '#2a8c82', 0.35),
            '103': paint('door103', '#c65a3f', 0.35),
        }
        self.inside = {
            '101': paint('inside101', '#7fa08c', 0.85),
            '102': paint('inside102', '#d8a65c', 0.85),
            '103': paint('inside103', '#b9694f', 0.85),
        }
        self.carpet = paint('carpet', '#7a3f33', 0.95)
        self.curtain = paint('curtain', '#e9c987', 0.9)
        self.wood = paint('wood', '#8a5a34', 0.5)
        self.stones = [
            paint('stone1', '#a5846a', 0.9, bump=0.3, scale=20),
            paint('stone2', '#8d7a6b', 0.9, bump=0.3, scale=20),
            paint('stone3', '#b79a7c', 0.9, bump=0.3, scale=20),
            paint('stone4', '#7c6a62', 0.9, bump=0.3, scale=20),
        ]
        self.sign = paint('sign', '#24565a', 0.4)
        self.signred = paint('signred', '#c24a30', 0.4)
        self.enamel = paint('enamel', '#e9e4d6', 0.2)
        self.cactus = paint('cactus', '#7f9f6a', 0.8)
        self.agave = paint('agave', '#8fb5a0', 0.65)
        self.mint = paint('mint', '#9fd8c4', 0.35)
        self.mints = paint('mints', '#8fd4ba', 0.3)
        self.chair = paint('chair', '#4f9a92', 0.35)
        self.chair2 = paint('chair2', '#d9a13b', 0.35)
        self.mat = paint('mat', '#5b4a38', 0.98)
        self.glass = glass('glass')


def glowing(name, colour, strength, group):
    """Something that shines by itself. It hangs on a switch, like the lamps."""
    material = paint(name, colour, 0.6, glow=strength)
    material['group'] = group
    material['strength'] = strength
    return material


def build():
    random.seed(7)
    paints = Paints()
    fonts = {
        'league': bpy.data.fonts.load(str(FONTS / 'LeagueGothic.ttf')),
        'routed': bpy.data.fonts.load(str(FONTS / 'routed-gothic.ttf')),
        'wide': bpy.data.fonts.load(str(FONTS / 'routed-gothic-wide.ttf')),
    }
    ground(paints)
    for number, x in ROOMS.items():
        room(paints, fonts, number, x)
    alcove(paints, fonts)
    for x in SCREENS:
        passage(paints, x)
    office(paints, fonts)
    roof(paints)
    roof_signs(paints)
    road_sign(paints, fonts)
    garden(paints)
    road_out(paints, fonts)
    horizon(paints)
    sky()


# ---- Ground ----


def ground(p):
    bm = bmesh.new()
    for x0, x1, y0, y1 in [(-60, 80, -45, -2.0)]:
        bm.faces.new([bm.verts.new(v) for v in [(x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0)]])
    put('asphalt', bm, p.asphalt, 'ground', look=SKY)
    wet(p.asphalt)

    # Behind the motel, and the island that the road sign stands on.
    bm = bmesh.new()
    n = 60
    size = (-140, 180, 3.3, 260)
    grid = []
    for j in range(n + 1):
        row = []
        for i in range(n + 1):
            x = size[0] + (size[1] - size[0]) * i / n
            y = size[2] + (size[3] - size[2]) * (j / n) ** 2
            row.append(bm.verts.new((x, y, 0.02 + 0.35 * math.sin(x * 0.21) * math.sin(y * 0.13) * (j / n))))
        grid.append(row)
    for j in range(n):
        for i in range(n):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    put('desert', bm, p.sand, 'far', look=SKY)
    island(p, 'island', -14.6, -5.9, -5.3, 3.4)
    island(p, 'garden', 17.5, 34.0, -1.9, 3.4)

    box('walk', (-5.9, 17.5), (-2.2, 0.25), (0, WALK), p.concrete, bevel=0.02)
    for x in [-4.4, -2.9, -1.4, 0.6, 2.1, 3.6, 5.1, 6.9, 8.4, 9.9, 11.4, 12.6, 14.1, 15.6]:
        box('joint', (x - 0.008, x + 0.008), (-2.18, 0.0), (WALK - 0.01, WALK + 0.0015), p.dark, bevel=0)

    for i in range(7):
        x = 0.6 + i * 2.75
        box('line', (x - 0.05, x + 0.05), (-7.8, -3.0), (0.001, 0.003), p.line, 'lines', bevel=0)
    for i in range(6):
        x = 0.6 + (i + 0.5) * 2.75
        side = [(-3.36, 0), (-3.32, 0.12), (-3.12, 0.12), (-3.08, 0)]
        side_slab('stop', side, (x - 0.85, x + 0.85), p.concrete, bevel=0.015)


def wet(material):
    """It rained an hour ago: puddles that mirror, and tar that has dried in between."""
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = nodes['Principled BSDF']
    where = nodes.new('ShaderNodeTexCoord')
    stretch = nodes.new('ShaderNodeMapping')
    stretch.inputs['Scale'].default_value = (0.32, 0.75, 1)
    links.new(where.outputs['Object'], stretch.inputs['Vector'])
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 1.0
    noise.inputs['Detail'].default_value = 5
    links.new(stretch.outputs['Vector'], noise.inputs['Vector'])
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.45, (0.42, 0.42, 0.42, 1)
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.68, (0.05, 0.05, 0.05, 1)
    links.new(noise.outputs['Fac'], ramp.inputs[0])
    links.new(ramp.outputs['Color'], shader.inputs['Roughness'])
    grain = nodes['Bump']
    flat = nodes.new('ShaderNodeMapRange')
    flat.inputs['From Min'].default_value, flat.inputs['From Max'].default_value = 0.45, 0.68
    flat.inputs['To Min'].default_value, flat.inputs['To Max'].default_value = 0.35, 0.02
    links.new(noise.outputs['Fac'], flat.inputs['Value'])
    links.new(flat.outputs['Result'], grain.inputs['Strength'])


def island(p, name, x0, x1, y0, y1):
    """Sand with a kerb around it."""
    r = 0.9
    outline = []
    for cx, cy, a in [(x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180), (x1 - r, y0 + r, 270)]:
        outline += arc(cx, cy, r, a, a + 90, 6)
    tube(name + ' kerb', [(x, y, 0.05) for x, y in outline], 0.09, p.concrete, sides=8, closed=True)
    bm = bmesh.new()
    bm.faces.new([bm.verts.new((x, y, 0.09)) for x, y in outline])
    put(name, bm, p.sand, 'motel', look=SKY)


# ---- Rooms ----


def room(p, fonts, number, x):
    part = 'motel'
    door = (x + DOOR[0], x + DOOR[1])
    window = (x + WINDOW[0], x + WINDOW[1])
    wall = box('wall' + number, (x, x + BAY), (0, 0.18), (WALK, 3.0), p.wall, bevel=0)
    cut(wall, [(door, (0.0, 2.28)), (window, (SILL, HEAD))])

    band = box('band' + number, (x, x + BAY), (-0.012, 0.0), (WALK, 0.84), p.band, bevel=0)
    cut(band, [((door[0] - 0.07, door[1] + 0.07), (0.0, 2.0))])
    stripe = box('stripe' + number, (x, x + BAY), (-0.008, 0.0), (0.875, 0.9), p.redcoat, bevel=0)
    cut(stripe, [((door[0] - 0.07, door[1] + 0.07), (0.0, 2.0))])

    # Door frame and door.
    for a, b in [(door[0] - 0.07, door[0]), (door[1], door[1] + 0.07)]:
        box('jamb', (a, b), (-0.03, 0.2), (WALK, 2.35), p.trim)
    box('lintel', (door[0] - 0.07, door[1] + 0.07), (-0.03, 0.2), (2.28, 2.35), p.trim)
    box('threshold', door, (-0.04, 0.2), (WALK, WALK + 0.02), p.chrome)
    the_door(p, fonts, number, door)

    # Window: frame, sill, glass.
    a, b = window
    for u, v in [((a - 0.05, a + 0.03), (SILL - 0.04, HEAD + 0.05)), ((b - 0.03, b + 0.05), (SILL - 0.04, HEAD + 0.05)),
                 ((a, b), (HEAD - 0.03, HEAD + 0.05)), ((a, b), (SILL - 0.04, SILL + 0.03))]:
        box('frame', u, (-0.025, 0.09), v, p.steel, bevel=0.006)
    box('sill', (a - 0.09, b + 0.09), (-0.08, 0.02), (SILL - 0.075, SILL - 0.035), p.trim)
    box('ledge', (a, b), (0.16, 0.92), (SILL - 0.05, SILL - 0.01), p.wood)
    pane = box('pane' + number, (a + 0.02, b - 0.02), (0.03, 0.036), (SILL + 0.02, HEAD - 0.02), p.glass, 'glass', bevel=0)
    pane['number'] = number

    inside(p, number, x)

    # A curtain on each side, gathered.
    gather = {'101': (0.42, 0.36), '102': (0.4, 0.4), '103': (0.34, 0.46)}[number]
    for left, wide, folds in [(True, gather[0], 5), (False, gather[1], 5)]:
        start = a - 0.02 if left else b + 0.02 - wide

        def cloth(u, v, start=start, wide=wide, folds=folds, left=left):
            pull = 0.10 * math.sin(math.pi * v) * (1 if left else -1)
            wave = 0.035 * math.sin(u * folds * 2 * math.pi + 0.6 * math.sin(v * 5))
            return (start + u * wide - pull * (u if left else 1 - u), 0.24 + wave, SILL - 0.02 + v * (HEAD - SILL + 0.06))

        sheet('curtain', 44, 8, cloth, p.curtain, part)

    pot(p, number, x + POT[0], POT[1], SILL - 0.01)

    # The number, painted on the wall between door and window.
    middle = (door[1] + 0.07 + window[0] - 0.05) / 2
    letters('number' + number, number, fonts['league'], 0.86, (middle, -0.0025, 1.18), p.redcoat, part, thick=0.004)

    # A lamp that washes the wall up and down.
    tube('lamp', [(middle, -0.1, 2.18), (middle, -0.1, 2.46)], 0.055, p.brass, sides=20)
    box('arm', (middle - 0.015, middle + 0.015), (-0.1, 0.0), (2.305, 2.335), p.brass)
    light('wash down' + number, 'SPOT', (middle, -0.12, 2.17), 34, '#ffb56b', 'lamps', 0.03, (middle, -0.05, 0), angle=100)
    light('wash up' + number, 'SPOT', (middle, -0.12, 2.47), 20, '#ffb56b', 'lamps', 0.03, (middle, -0.05, 5), angle=100)

    # A mat, a chair, a cooler in the wall.
    box('mat' + number, (door[0] + 0.03, door[1] - 0.03), (-0.78, -0.22), (WALK, WALK + 0.018), p.mat, bevel=0.006)
    chair(p, x + 3.78, -0.95, p.chair if number != '102' else p.chair2, -0.12 if number != '103' else 0.1)
    meter(p, fonts, number, x + METER[0], METER[1])
    cooler(p, x + 2.42, x + 3.12)
    light('under roof' + number, 'SPOT', (door[0] + 0.47, -1.1, 3.0), 170, '#ffc27d', 'lamps', 0.05, (door[0] + 0.47, -1.0, 0), angle=95)
    lathe('downlight', [(0.0, 0.0), (0.075, 0.0), (0.085, 0.02), (0.085, 0.07)], (door[0] + 0.47, -1.1, 3.03), p.brass, sides=20)
    # It only falls out when the door stands open.
    light('behind the door' + number, 'AREA', (x + 1.15, 2.4, 2.35), 210, '#ffc07a', 'open' + number, 0.7, (x + 0.95, -3.2, 0.0))


def pot(p, number, x, y, z):
    """An enamel pot with the money in it, a coin for each XLM. The page moves the coins."""
    r, part = 0.27, 'pot' + number
    wall = [(0.0, 0.0), (r * 0.86, 0.0), (r * 0.95, 0.018), (r, 0.07), (r, 0.268), (r + 0.016, 0.278), (r + 0.016, 0.29),
            (r - 0.014, 0.29), (r - 0.016, 0.16), (0.0, 0.16)]
    lathe('pot', wall[:5], (x, y, z), p.potwhite, part, sides=56)
    lathe('potinside', wall[-4:], (x, y, z), p.potwhite, part, sides=56)
    rim = [(r + 0.002 + 0.0155 * math.cos(t), 0.283 + 0.0125 * math.sin(t)) for t in [i * math.pi / 4 for i in range(9)]]
    lathe('potrim', rim, (x, y, z), p.potrim, part, sides=56)
    lathe('potband', [(r + 0.0005, 0.085), (r + 0.0025, 0.089), (r + 0.0025, 0.1), (r + 0.0005, 0.104)], (x, y, z), p.potrim, part, sides=56)
    for side in (-1, 1):
        grip = [(x + side * (r - 0.004 + 0.066 * math.sin(math.pi * t / 10) ** 0.75), y, z + 0.13 + 0.105 * t / 10) for t in range(11)]
        tube('grip', grip, 0.0125, p.potrim, part, sides=10)
    heap(p, number, x, y, z, r)


def heap(p, number, x, y, z, r):
    """The coins where they came to rest, in each room turned a little further."""
    turn = Matrix.Rotation(2 * math.pi * list(ROOMS).index(number) / len(ROOMS), 4, 'Z')
    places = []
    for cx, cy, cz, ax, ay, az in HEAP:
        axis = Vector((ax, ay, az)) * (1 if az >= 0 else -1)
        places.append(Matrix.Translation((x, y, z)) @ turn @ Matrix.Translation((cx, cy, cz)) @ axis.to_track_quat('Z', 'Y').to_matrix().to_4x4())
    coins = []
    for place in places:
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=22, radius1=0.05, radius2=0.05, depth=0.011)
        bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6], offset=0.0022, segments=1, affect='EDGES')
        bmesh.ops.transform(bm, matrix=place, verts=bm.verts)
        coins.append(bm)
    # Most of them lie under others. Nobody needs those.
    points, faces = [], []
    for bm in coins:
        first = len(points)
        bm.verts.index_update()
        points += [v.co.copy() for v in bm.verts]
        faces += [[first + v.index for v in face.verts] for face in bm.faces]
    tree = BVHTree.FromPolygons(points, faces)
    eyes = [Vector((x + aside, -14, high)) for aside in (-5, 0, 5) for high in (1.5, 2.6)]
    for bm in coins:
        bm.normal_update()
        hidden = [face for face in bm.faces if not any(clear(tree, face, eye) for eye in eyes)]
        bmesh.ops.delete(bm, geom=hidden, context='FACES')
        if bm.faces:
            put_open('loose coin', bm, p.gold, 'coins' + number)
        else:
            bm.free()


def clear(tree, face, eye):
    """Whether an eye sees any corner of a face, or its middle."""
    middle = face.calc_center_median()
    if face.normal.dot(eye - middle) <= 0:
        return False
    for point in [middle, *(v.co.lerp(middle, 0.06) for v in face.verts)]:
        start = point + face.normal * 0.0004
        way = eye - start
        if tree.ray_cast(start, way.normalized(), way.length)[0] is None:
            return True
    return False


def meter(p, fonts, number, x, y):
    """Holds the money of a warranty for a while, in front of the room it is for."""
    part = 'motel'
    light('meter' + number, 'SPOT', (x - 0.7, y - 2.4, 3.1), 75, '#ffdcae', 'lamps', 0.12, (x, y, 1.52), angle=24)
    foot = [(0.0, 0.0), (0.135, 0.0), (0.135, 0.016), (0.12, 0.024), (0.06, 0.042), (0.036, 0.085)]
    lathe('meterfoot', foot[::-1], (x, y, WALK), p.potrim, sides=32)
    for i in range(4):
        turn = math.pi / 4 + i * math.pi / 2
        lathe('bolt', [(0.0, 0.012), (0.009, 0.012), (0.012, 0.0)], (x + 0.1 * math.cos(turn), y + 0.1 * math.sin(turn), WALK + 0.026), p.chrome, sides=8)
    tube('meterpole', [(x, y, WALK + 0.05), (x, y, 1.21)], 0.031, p.chrome, sides=24)
    lathe('metercollar', [(0.033, 0.0), (0.052, 0.012), (0.056, 0.03), (0.05, 0.046), (0.09, 0.075)], (x, y, 1.14), p.chrome, sides=32)

    # The head: a shield with a round top.
    half, middle, low = 0.222, 1.565, 1.205
    outline = [(x - 0.125, low), (x + 0.125, low), (x + 0.19, low + 0.055), (x + half, low + 0.15)]
    outline += arc(x, middle, half, 0, 180, 26)[0:] + [(x - half, low + 0.15), (x - 0.19, low + 0.055)]
    front, back = y - 0.115, y + 0.115
    slab('meterhead', outline, (front, back), p.potwhite, bevel=0.034, steps=4)
    seam = bmesh.new()
    ribbon(seam, [(x + (px - x) * 1.012, middle + (pz - middle) * 1.012) for px, pz in outline], 0.022, (y - 0.016, y + 0.016), closed=True)
    put('meterseam', seam, p.potrim, part)

    # The dial, with a needle that the page turns.
    r, base = 0.172, middle - 0.012
    face = glowing('meterface', '#ffe9c4', 0.9, 'lamps')
    slab('dial', [(x - r, base), *arc(x, base, r, 180, 0, 28)[1:-1], (x + r, base)], (front - 0.003, front + 0.004), face, 'meterface', bevel=0)
    rim = bmesh.new()
    ribbon(rim, [*arc(x, base, r + 0.007, 0, 180, 28), (x - r - 0.007, base - 0.008), (x + r + 0.007, base - 0.008)], 0.016, (front - 0.018, front + 0.004), closed=True)
    put('dialrim', rim, p.chrome, part)
    for i in range(13):
        turn = math.radians(20 + i * 140 / 12)
        inner, outer, wide = (0.112, 0.15, 0.0075) if i % 3 == 0 else (0.13, 0.15, 0.0045)
        bm = bmesh.new()
        ribbon(bm, [(x + math.cos(turn) * far, base + math.sin(turn) * far) for far in (inner, outer)], wide, (front - 0.0046, front - 0.003))
        put('tick', bm, p.needle if i > 10 else p.inkcoat, part)
    needle = [(-0.0085, -0.03), (0.0085, -0.03), (0.0055, 0.05), (0.0, 0.142), (-0.0055, 0.05)]
    slab('needle', [(x + px, base + 0.026 + pz) for px, pz in needle], (front - 0.0135, front - 0.0095), p.needle, 'moveneedle' + number, bevel=0)
    disc = lathe('hub', [(0.0, 0.009), (0.012, 0.007), (0.017, 0.0)], (0, 0, 0), p.chrome, part, sides=20)
    upright(disc, x, front - 0.012, base + 0.026)

    # What it is for, where the coins go in, and where they come out again.
    box('meterplate', (x - 0.172, x + 0.172), (front - 0.008, front + 0.002), (1.432, 1.503), p.potrim, bevel=0.004)
    # The strokes are too thin for the light map. They are lit like the dial.
    word = letters('meterword', 'WARRANTY', fonts['wide'], 0.053, (x, front - 0.0085, 1.4485), face, 'meterface', thick=0.002)
    a, b = width_of(word)
    if b - a > 0.31:
        squeeze(word, x, 0.31 / (b - a))
    box('slotplate', (x - 0.05, x + 0.05), (front - 0.012, front + 0.002), (1.318, 1.41), p.chrome, bevel=0.006)
    box('slot', (x - 0.0045, x + 0.0045), (front - 0.0135, front - 0.01), (1.334, 1.394), p.dark, bevel=0)
    cup = [(0.0, 0.0), (0.05, 0.006), (0.068, 0.026), (0.073, 0.058), (0.066, 0.058), (0.06, 0.03), (0.0, 0.016)]
    lathe('returncup', cup, (x, front + 0.006, 1.232), p.chrome, sides=36)
    knob = lathe('meterknob', [(0.0, 0.034), (0.03, 0.03), (0.034, 0.016), (0.016, 0.0)], (0, 0, 0), p.chrome, part, sides=24)
    for vertex in knob.data.vertices:
        px, py, pz = vertex.co
        vertex.co = (x + half - 0.004 + pz, y + px, 1.44 + py)


def upright(thing, x, y, z):
    """Turns something that was made lying, so that it looks at the viewer."""
    for vertex in thing.data.vertices:
        px, py, pz = vertex.co
        vertex.co = (x + px, y - pz, z + py)


def squeeze(thing, x, share):
    for vertex in thing.data.vertices:
        vertex.co.x = x + (vertex.co.x - x) * share


def the_door(p, fonts, number, door):
    """Three stacked lozenges and a round knob."""
    a, b = door
    part = 'door' + number
    z0, z1 = WALK + 0.02, 2.275
    box('leaf', (a + 0.006, b - 0.006), (0.02, 0.065), (z0, z1), p.doors[number], part, bevel=0.004)
    cx = (a + b) / 2 + 0.05
    for i, cz in enumerate([0.72, 1.2, 1.68]):
        w, h = 0.2, 0.19
        bm = bmesh.new()
        ribbon(bm, [(cx - w, cz), (cx, cz + h), (cx + w, cz), (cx, cz - h)], 0.03, (0.002, 0.022), closed=True)
        put('lozenge', bm, p.trim if i == 1 else p.doors[number], part)
    # A plate with a knob and a lock. The page puts its keys into the lock of the room.
    kx, kz = a - DOOR[0] + LOCK[0], LOCK[1]
    plate = [(kx - 0.058, kz - 0.1), (kx - 0.036, kz - 0.125), (kx + 0.036, kz - 0.125), (kx + 0.058, kz - 0.1),
             (kx + 0.058, kz + 0.255), (kx + 0.036, kz + 0.28), (kx - 0.036, kz + 0.28), (kx - 0.058, kz + 0.255)]
    slab('plate', plate, (0.008, 0.021), p.brass, part, bevel=0.005, steps=2)
    for pz in (kz - 0.098, kz + 0.252):
        upright(lathe('screw', [(0.0, 0.0035), (0.006, 0.003), (0.009, 0.0)], (0, 0, 0), p.chrome, part, sides=12), kx, 0.0085, pz)
    knob = [(0.0, 0.098), (0.026, 0.095), (0.042, 0.084), (0.05, 0.066), (0.046, 0.047), (0.03, 0.036), (0.019, 0.026), (0.019, 0.01), (0.036, 0.004), (0.036, 0.0)]
    upright(lathe('knob', knob, (0, 0, 0), p.brass, part, sides=36), kx, 0.009, kz + 0.165)
    upright(lathe('lockrose', [(0.037, 0.012), (0.044, 0.01), (0.047, 0.0)], (0, 0, 0), p.brass, part, sides=36), kx, 0.009, kz)
    cylinder(p.brass, p, kx, kz, 'movelock' + number)
    lathe('peep', [(0, 0), (0.012, 0), (0.012, 0.01)], (0, 0, 0), p.brass, part, sides=16)
    peep = bpy.context.scene.collection.objects[-1]
    for vertex in peep.data.vertices:
        x, y, z = vertex.co
        vertex.co = (cx + x, 0.02 - z, 1.98 + y)


def cylinder(metal, p, kx, kz, part):
    """What a locksmith takes out and puts in: a short barrel with a keyhole."""
    barrel = [(0.0, 0.017), (0.03, 0.017), (0.0355, 0.012), (0.0355, 0.0)]
    upright(lathe('cylinder', barrel, (0, 0, 0), metal, part, sides=36), kx, 0.009, kz)
    bm = bmesh.new()
    outline = arc(kx, kz + 0.008, 0.0095, -58, 238, 14) + [(kx - 0.0062, kz - 0.021), (kx + 0.0062, kz - 0.021)]
    bm.faces.new([bm.verts.new((px, -0.0084, pz)) for px, pz in outline])
    put('keyhole', bm, p.inkcoat, part, look=VIEWER)


def inside(p, number, x):
    a, b = x + 0.0, x + BAY
    back, top = 3.3, 2.72
    box('floor', (a, b), (0.18, back), (0.02, WALK), p.carpet, bevel=0)
    paper = p.inside[number]
    box('back', (a, b), (back, back + 0.1), (WALK, top), paper, bevel=0)
    box('side', (a - 0.06, a + 0.04), (0.18, back), (WALK, top), paper, bevel=0)
    box('side', (b - 0.04, b + 0.06), (0.18, back), (WALK, top), paper, bevel=0)
    box('ceiling', (a, b), (0.18, back), (top, top + 0.1), p.trim, bevel=0)

    # A picture of somewhere else, a dresser with a lamp, the foot of a bed.
    m = x + 3.2
    box('picture', (m - 0.45, m + 0.45), (back - 0.04, back), (1.5, 2.08), p.wood)
    box('canvas', (m - 0.39, m + 0.39), (back - 0.045, back - 0.03), (1.56, 2.02), p.creamcoat, bevel=0)
    bm = bmesh.new()
    hill = [(m - 0.39, 1.56), (m + 0.39, 1.56), (m + 0.39, 1.7), (m + 0.2, 1.82), (m + 0.08, 1.82), (m - 0.02, 1.7), (m - 0.2, 1.74), (m - 0.39, 1.66)]
    bm.faces.new([bm.verts.new((px, back - 0.047, pz)) for px, pz in hill])
    put('hill', bm, p.redcoat, 'motel', look=VIEWER)
    bm = bmesh.new()
    bm.faces.new([bm.verts.new((px, back - 0.046, pz)) for px, pz in arc(m - 0.17, 1.86, 0.07, 0, 345, 23)])
    put('sun', bm, p.suncoat, 'motel', look=VIEWER)

    box('dresser', (x + 3.85, x + 4.4), (back - 0.6, back - 0.05), (WALK, 0.95), p.wood)
    lathe('lampfoot', [(0.0, 0), (0.09, 0), (0.09, 0.02), (0.03, 0.05), (0.05, 0.16), (0.02, 0.3), (0.012, 0.42)], (x + 4.1, back - 0.32, 0.95), p.enamel, sides=20)
    shade = glowing('shade' + number, '#ffcf8a', 2.6, 'room' + number)
    lathe('shade', [(0.2, 0), (0.12, 0.24)], (x + 4.1, back - 0.32, 1.32), shade, sides=28)
    light('bulb' + number, 'POINT', (x + 4.1, back - 0.5, 1.55), 60, '#ffb76a', 'room' + number, 0.08)
    light('ceiling' + number, 'AREA', (x + 2.6, 1.6, 2.68), 60, '#ffc587', 'room' + number, 1.2, (x + 2.6, 1.6, 0))
    box('bed', (x + 1.9, x + 3.5), (1.2, back - 0.1), (WALK, 0.62), p.trim, bevel=0.06)
    box('cover', (x + 1.88, x + 3.52), (1.18, 2.3), (0.3, 0.66), p.doors[number], bevel=0.05)


def chair(p, cx, cy, colour, turn):
    """The metal shell chair that stands in front of every motel."""
    def place(px, py, pz):
        c, s = math.cos(turn), math.sin(turn)
        return (cx + px * c - py * s, cy + px * s + py * c, WALK + pz)

    def back(u, v):
        # A scallop: ribs fan out from the bottom.
        spread = 0.17 + 0.14 * math.sin(min(v * 1.25, 1) * math.pi / 2)
        top = 0.5 + 0.10 * math.cos((u - 0.5) * math.pi) + 0.018 * abs(math.sin(u * 7 * math.pi))
        rib = 0.014 * abs(math.sin(u * 7 * math.pi)) * (0.3 + 0.7 * v)
        px = (u - 0.5) * 2 * spread
        bow = 0.10 * ((u - 0.5) * 2) ** 2
        return place(px, 0.2 + 0.22 * v - bow - rib, 0.40 + v * top)

    def seat(u, v):
        px = (u - 0.5) * 2 * 0.24
        dip = 0.05 * math.sin(math.pi * u) * math.sin(math.pi * min(v * 1.1, 1))
        return place(px, -0.28 + 0.5 * v, 0.44 - dip - 0.03 * v + 0.03 * max(0, 0.15 - v) / 0.15 * -1)

    sheet('shell', 42, 10, back, colour, thick=0.006)
    sheet('seat', 20, 10, seat, colour, thick=0.006)
    for side in (-1, 1):
        path = [(0.24, 0.24, 0.62), (0.29, 0.05, 0.64), (0.29, -0.22, 0.63), (0.285, -0.3, 0.58), (0.275, -0.28, 0.35),
                (0.27, -0.25, 0.08), (0.265, -0.2, 0.02), (0.25, 0.1, 0.015), (0.235, 0.26, 0.015)]
        smooth = []
        for a, b in zip(path, path[1:]):
            for t in (0, 0.5):
                smooth.append(tuple(a[i] + (b[i] - a[i]) * t for i in range(3)))
        smooth.append(path[-1])
        tube('chairtube', [place(side * px, py, pz) for px, py, pz in smooth], 0.013, p.steel, sides=8)
    tube('chairtube', [place(px, 0.26, 0.015) for px in (-0.235, 0.235)], 0.013, p.steel, sides=8)


def cooler(p, x0, x1):
    z0, z1 = 0.3, 0.68
    box('cooler', (x0, x1), (-0.26, 0.02), (z0, z1), p.steel, bevel=0.012)
    for i in range(9):
        z = z0 + 0.05 + i * 0.033
        box('louver', (x0 + 0.03, x1 - 0.2), (-0.272, -0.255), (z, z + 0.014), p.dark, bevel=0)
    box('knobs', (x1 - 0.15, x1 - 0.04), (-0.268, -0.255), (z0 + 0.06, z1 - 0.06), p.chrome, bevel=0.004)


# ---- The machine that sells on its own ----


def alcove(p, fonts):
    a, b = ALCOVE
    box('alcove back', (a, b), (1.25, 1.4), (WALK, 3.0), p.fascia, bevel=0)
    box('alcove floor', (a, b), (0.2, 1.3), (0.02, WALK), p.concrete, bevel=0)
    box('alcove side', (a - 0.08, a), (0.0, 1.3), (WALK, 3.0), p.wall, bevel=0)
    box('alcove side', (b, b + 0.08), (0.0, 1.3), (WALK, 3.0), p.wall, bevel=0)
    box('alcove top', (a, b), (0, 1.3), (2.72, 3.0), p.wall, bevel=0)

    x0, x1, y0, y1 = 5.52, 6.48, 0.15, 0.95
    z0, z1 = WALK + 0.06, 2.06
    outline = [(x0, z0), (x1, z0), (x1, z1 - 0.16)] + arc(x1 - 0.16, z1 - 0.16, 0.16, 0, 90, 6) + arc(x0 + 0.16, z1 - 0.16, 0.16, 90, 180, 6) + [(x0, z1 - 0.16)]
    slab('machine', outline, (y0, y1), p.signred, bevel=0.018)
    box('feet', (x0 + 0.05, x1 - 0.05), (y0 + 0.05, y1 - 0.05), (WALK, z0), p.dark)

    face = glowing('machineface', '#c8fff0', 2.4, 'machine')
    box('header', (x0 + 0.06, x1 - 0.06), (y0 - 0.012, y0), (1.63, 1.97), face, 'machineface', bevel=0.005)
    letters('fresh', 'FRESH MINTS', fonts['league'], 0.27, ((x0 + x1) / 2, y0 - 0.014, 1.715), p.redcoat, thick=0.004)
    box('window', (x0 + 0.06, x0 + 0.66), (y0 - 0.01, y0), (0.72, 1.57), face, 'machineface', bevel=0.004)
    for row in range(4):
        z = 0.76 + row * 0.2
        box('shelf', (x0 + 0.06, x0 + 0.66), (y0 - 0.05, y0 - 0.008), (z, z + 0.012), p.chrome, bevel=0.002)
        for col in range(4):
            cx = x0 + 0.135 + col * 0.15
            coin(p, cx, y0 - 0.032, z + 0.012 + 0.058, 0.055)
    for u, v in [((x0 + 0.045, x0 + 0.06), (0.7, 1.59)), ((x0 + 0.66, x0 + 0.675), (0.7, 1.59)),
                 ((x0 + 0.045, x0 + 0.675), (1.575, 1.59)), ((x0 + 0.045, x0 + 0.675), (0.7, 0.72))]:
        box('rim', u, (y0 - 0.06, y0), v, p.chrome, bevel=0.003)
    box('slotplate', (x0 + 0.73, x1 - 0.06), (y0 - 0.014, y0), (0.98, 1.5), p.chrome, bevel=0.004)
    box('slot', (x0 + 0.80, x0 + 0.812), (y0 - 0.016, y0), (1.36, 1.42), p.dark, bevel=0)
    for i in range(4):
        box('button', (x0 + 0.765, x0 + 0.85), (y0 - 0.026, y0 - 0.01), (1.04 + i * 0.07, 1.085 + i * 0.07), p.enamel, bevel=0.004)
    box('tray', (x0 + 0.1, x1 - 0.1), (y0 - 0.02, y0), (0.32, 0.58), p.chrome, bevel=0.006)
    box('traydark', (x0 + 0.14, x1 - 0.14), (y0 - 0.022, y0 - 0.01), (0.36, 0.54), p.dark, bevel=0.003)
    letters('price', '0.01 XLM', fonts['routed'], 0.062, (x0 + 0.805, y0 - 0.017, 1.43), p.inkcoat, thick=0.002)
    light('machine glow', 'AREA', ((x0 + x1) / 2, y0 - 0.03, 1.3), 26, '#c8fff0', 'machine', 0.8, ((x0 + x1) / 2, -4, 0.9), tall=1.2)


def coin(p, x, y, z, r):
    disc = lathe('coin', [(0, 0), (r * 0.78, 0.0), (r * 0.8, 0.004), (r, 0.004), (r, 0.014), (0, 0.014)], (0, 0, 0), p.mints, sides=24)
    for vertex in disc.data.vertices:
        vx, vy, vz = vertex.co
        vertex.co = (x + vx, y - vz, z + vy)


# ---- Screens of pierced blocks, with a light behind them ----


def passage(p, xs):
    a, b = xs
    size = 0.3
    bm = bmesh.new()
    columns, rows = 4, 9
    z0 = WALK + 0.06
    for row in range(rows):
        for col in range(columns):
            x, z = a + col * size, z0 + row * size
            half = size / 2
            cx, cz = x + half, z + half
            ribbon(bm, [(x + 0.012, z + 0.012), (x + size - 0.012, z + 0.012), (x + size - 0.012, z + size - 0.012), (x + 0.012, z + size - 0.012)], 0.022, (-0.06, 0.06), closed=True)
            for sx, sz, start in [(x, z, 0), (x + size, z, 90), (x + size, z + size, 180), (x, z + size, 270)]:
                ribbon(bm, arc(sx, sz, half * 0.98, start + 6, start + 84, 6), 0.024, (-0.045, 0.045))
            ribbon(bm, arc(cx, cz, 0.032, 0, 330, 11), 0.018, (-0.045, 0.045), closed=True)
    put('blocks', bm, p.block, 'motel')
    box('plinth', (a, b), (-0.08, 0.08), (WALK, z0), p.concrete)
    box('blocktop', (a, b), (-0.07, 0.07), (z0 + rows * size, 3.0), p.wall, bevel=0)
    box('passage back', (a, b), (1.7, 1.8), (WALK, 3.0), p.band, bevel=0)
    box('passage floor', (a, b), (0.2, 1.8), (0.02, WALK), p.concrete, bevel=0)
    box('passage side', (a - 0.06, a + 0.02), (0.08, 1.8), (WALK, 3.0), p.wall, bevel=0)
    box('passage side', (b - 0.02, b + 0.06), (0.08, 1.8), (WALK, 3.0), p.wall, bevel=0)
    light('passage', 'POINT', ((a + b) / 2, 0.75, 2.2), 75, '#ffae5e', 'lamps', 0.07)


# ---- Office ----


def office(p, fonts):
    a, b = OFFICE
    top = 3.55
    wall = box('officewall', (a, b), (0, 0.18), (WALK, top), p.wall, bevel=0)
    window, door = (a + 0.35, a + 2.85), (a + 3.1, a + 4.05)
    cut(wall, [(window, (0.62, 3.15)), (door, (0.0, 3.15))])
    box('officeband', (a, door[0] - 0.05), (-0.012, 0.0), (WALK, 0.56), p.band, bevel=0)

    for u, v in [((window[0] - 0.05, window[0] + 0.03), (0.58, 3.2)), ((window[1] - 0.03, window[1] + 0.05), (0.58, 3.2)),
                 (window, (3.12, 3.2)), (window, (0.58, 0.65)), (window, (2.42, 2.47)),
                 ((door[0] - 0.05, door[0] + 0.03), (WALK, 3.2)), ((door[1] - 0.03, door[1] + 0.05), (WALK, 3.2)),
                 (door, (3.12, 3.2)), (door, (2.42, 2.47))]:
        box('officeframe', u, (-0.03, 0.1), v, p.steel, bevel=0.006)
    pane = box('officepane', (window[0], window[1]), (0.03, 0.036), (0.65, 3.12), p.glass, 'glass', bevel=0)
    pane['number'] = 'office'
    pane = box('officedoorpane', (door[0], door[1]), (0.03, 0.036), (WALK + 0.1, 3.12), p.glass, 'glass', bevel=0)
    pane['number'] = 'office'
    box('officekick', (door[0] + 0.03, door[1] - 0.03), (0.01, 0.06), (WALK + 0.02, WALK + 0.24), p.steel)
    tube('pull', [(door[0] + 0.12, -0.03, 1.0), (door[0] + 0.12, -0.05, 1.05), (door[0] + 0.12, -0.05, 1.45), (door[0] + 0.12, -0.03, 1.5)], 0.013, p.chrome, sides=10)

    # Inside: counter, key board, clock, two hanging lamps.
    back, ceiling = 3.0, 3.4
    box('officefloor', (a, b), (0.18, back), (0.02, WALK), p.carpet, bevel=0)
    box('officeback', (a, b), (back, back + 0.1), (WALK, ceiling), p.inside['102'], bevel=0)
    box('officeside', (a - 0.05, a + 0.05), (0.18, back), (WALK, ceiling), p.inside['101'], bevel=0)
    box('officeside', (b - 0.05, b + 0.05), (0.18, back), (WALK, ceiling), p.inside['101'], bevel=0)
    box('officeceiling', (a, b), (0.18, back), (ceiling, ceiling + 0.1), p.trim, bevel=0)

    box('counter', (a + 0.5, a + 2.75), (1.25, 1.85), (WALK, 1.12), p.wood, bevel=0.01)
    for i in range(15):
        x = a + 0.53 + i * 0.148
        box('batten', (x, x + 0.1), (1.235, 1.252), (WALK + 0.08, 1.06), p.soffit, bevel=0.004)
    box('countertop', (a + 0.44, a + 2.81), (1.16, 1.9), (1.12, 1.165), p.mint, bevel=0.012)
    box('register', (a + 0.62, a + 1.1), (1.3, 1.7), (1.165, 1.21), p.band)

    kx0, kx1 = a + 0.78, a + 2.5
    box('keyboard', (kx0, kx1), (back - 0.05, back - 0.005), (1.45, 2.34), p.wood, bevel=0.012)
    box('keyfelt', (kx0 + 0.05, kx1 - 0.05), (back - 0.056, back - 0.04), (1.5, 2.29), p.sign, bevel=0)
    for row in range(3):
        for col in range(6):
            x = kx0 + 0.17 + col * 0.276
            z = 2.2 - row * 0.28
            tube('hook', [(x, back - 0.056, z), (x, back - 0.085, z - 0.004), (x, back - 0.095, z + 0.012)], 0.005, p.brass, sides=6)
            box('tag', (x - 0.035, x + 0.035), (back - 0.06, back - 0.052), (z + 0.022, z + 0.05), p.brass, bevel=0.002)

    clock = lathe('clock', [(0, 0.03), (0.17, 0.03), (0.19, 0.045), (0.2, 0.0)], (0, 0, 0), p.enamel, sides=40)
    for vertex in clock.data.vertices:
        x, y, z = vertex.co
        vertex.co = (a + 3.5 + x, back - z, 2.35 + y)

    for i, x in enumerate((a + 1.1, a + 2.1)):
        z = 2.62
        tube('cord', [(x, 1.5, ceiling), (x, 1.5, z + 0.2)], 0.006, p.dark, sides=6)
        lathe('cone', [(0.015, 0.22), (0.03, 0.2), (0.15, 0.02), (0.155, 0.0)], (x, 1.5, z), p.band if i else p.mint, sides=28)
        bulb = glowing('officebulb', '#ffd9a0', 9, 'lamps')
        lathe('bulb', [(0, 0), (0.035, 0.015), (0.045, 0.05), (0.03, 0.09), (0, 0.1)], (x, 1.5, z - 0.01), bulb, 'bulbs', sides=16)
        light('officelamp', 'SPOT', (x, 1.5, z - 0.02), 90, '#ffc27d', 'lamps', 0.05, (x, 1.5, 0), angle=130)
    light('officefill', 'AREA', (a + 2.1, 1.5, 3.36), 95, '#ffc887', 'lamps', 1.8, (a + 2.1, 1.5, 0))

    # The stone pier that every motel of 1958 had.
    x0, x1, y0, y1 = a - 0.95, a, -0.55, 0.45
    top = 4.24  # lower than the headline
    box('pier', (x0 + 0.05, x1 - 0.03), (y0 + 0.05, y1 - 0.05), (0, top), p.stones[3], bevel=0)
    z = 0.0
    while z < top:
        high = min(random.uniform(0.13, 0.25), top + 0.04 - z)
        if top - z - high < 0.09:
            high = top + 0.04 - z
        x = x0
        while x < x1 - 0.02:
            wide = random.uniform(0.16, 0.46)
            if x1 - (x + wide) < 0.14:
                wide = x1 - x
            out = random.uniform(0.0, 0.045)
            box('stone', (x + 0.005, x + wide - 0.005), (y0 - out, y0 + 0.08), (z + 0.006, z + high - 0.006), random.choice(p.stones), bevel=0.018)
            x += wide
        for side in (x0, x1):
            y = y0 + 0.07
            while y < y1:
                deep = random.uniform(0.2, 0.45)
                deep = min(deep, y1 - y)
                box('stone', (side - 0.03, side + 0.03), (y + 0.005, y + deep - 0.005), (z + 0.006, z + high - 0.006), random.choice(p.stones), bevel=0.012)
                y += deep
        z += high

    letters('officeword', 'OFFICE', fonts['wide'], 0.21, (a + 1.6, -2.815, 3.815), p.signred, thick=0.02)

    # What lies on the counter and hangs on the wall.
    box('book', (a + 1.32, a + 1.72), (1.35, 1.6), (1.165, 1.2), p.trim, bevel=0.004)
    box('radio', (a + 2.3, a + 2.62), (1.45, 1.62), (1.165, 1.36), p.signred, bevel=0.03)
    box('radiofront', (a + 2.33, a + 2.5), (1.44, 1.452), (1.19, 1.335), p.enamel, bevel=0.004)
    lathe('radioknob', [(0, 0.014), (0.022, 0.012), (0.026, 0)], (0, 0, 0), p.brass, sides=16)
    knob = bpy.context.scene.collection.objects[-1]
    for vertex in knob.data.vertices:
        x, y, z = vertex.co
        vertex.co = (a + 2.56 + x, 1.45 - z, 1.27 + y)
    box('rules', (a + 3.36, a + 3.66), (back - 0.02, back - 0.005), (1.5, 1.92), p.enamel, bevel=0.002)
    for i in range(7):
        box('rule', (a + 3.4, a + 3.6 - 0.02 * (i % 3)), (back - 0.023, back - 0.019), (1.82 - i * 0.045, 1.834 - i * 0.045), p.inkcoat, bevel=0)


# ---- Roof ----


def roof(p):
    a, b = -0.9, END + 0.75
    side = [(-2.05, 3.17), (-2.05, 3.42), (3.8, 3.2), (3.8, 3.0), (-0.1, 2.95)]
    side_slab('roof', side, (a, b), p.soffit, bevel=0)
    # The fascia is a board of its own, with a red line in it.
    box('fascia', (a - 0.02, b + 0.02), (-2.1, -2.03), (3.15, 3.44), p.fascia, bevel=0.01)
    box('redline', (a - 0.022, b + 0.022), (-2.106, -2.09), (3.2, 3.235), p.band, bevel=0)
    box('cap', (a - 0.03, b + 0.03), (-2.12, 3.8), (3.42, 3.45), p.roof, bevel=0)
    x = a + 0.3
    while x < b:
        side = [(-2.0, 3.168), (-2.0, 3.15), (-0.02, 2.925), (-0.02, 2.95)]
        side_slab('batten', side, (x, x + 0.045), p.wood, bevel=0)
        x += 0.45

    a, b = OFFICE[0] - 0.75, OFFICE[1] + 0.5
    side = [(-2.75, 3.78), (-2.75, 4.05), (3.6, 3.72), (3.6, 3.5), (0.0, 3.5)]
    side_slab('officeroof', side, (a, b), p.soffit, bevel=0)
    box('officefascia', (a - 0.02, b + 0.02), (-2.8, -2.73), (3.76, 4.07), p.trim, bevel=0.01)
    box('officeredline', (a - 0.022, b + 0.022), (-2.806, -2.79), (3.99, 4.03), p.band, bevel=0)
    x = a + 0.3
    while x < b - 0.05:
        side = [(-2.7, 3.778), (-2.7, 3.76), (-0.02, 3.48), (-0.02, 3.5)]
        side_slab('batten', side, (x, x + 0.045), p.wood, bevel=0)
        x += 0.45
    for x in (a + 1.7, a + 3.3):
        lathe('downlight', [(0.0, 0.0), (0.09, 0.0), (0.1, 0.02), (0.1, 0.08)], (x, -1.4, 3.58), p.brass, sides=20)
        light('office soffit', 'SPOT', (x, -1.4, 3.55), 85, '#ffc27d', 'lamps', 0.05, (x, -1.3, 0), angle=100)

    # Pairs of thin posts that lean apart.
    for x, top, y in [(-5.35, 3.8, -2.45), (-0.62, 3.8, -2.45), (4.93, 3.16, -1.88), (11.2, 3.16, -1.88), (17.35, 3.16, -1.88)]:
        for lean in (-0.34, 0.34):
            tube('post', [(x + lean * 0.12, y, WALK), (x + lean, y, top)], 0.026, p.steel, sides=12)
        box('foot', (x - 0.12, x + 0.12), (y - 0.08, y + 0.08), (WALK, WALK + 0.03), p.steel, bevel=0.008)


# ---- Neon ----


def neon_word(word, x, z, height, y, radius, material, part, centre=True):
    """Glass tubes on short stand-offs."""
    laid, width = neon.lay(word, height, (0, 0))
    shift = x - width / 2 if centre else x
    for letter in laid:
        for stroke in letter:
            tube('neon ' + word, [(px + shift, y, pz + z) for px, pz in stroke], radius, material, part, sides=8)
    return shift, shift + width


ROOF_WORDS = {'NO': (-0.98, 0.0), 'VACANCY': (0.32, 0.0)}
ROOF_SIGN = {'height': 0.46, 'z': 3.64, 'y': -1.7}


def roof_signs(p):
    """NO VACANCY, on a frame above every room. The page lights each word on its own."""
    for number, x in ROOMS.items():
        middle = x + BAY / 2
        h, z, y = ROOF_SIGN['height'], ROOF_SIGN['z'], ROOF_SIGN['y']
        _, wide_no = neon.lay('NO', h)
        _, wide_vacancy = neon.lay('VACANCY', h)
        space = 0.24
        start = middle - (wide_no + space + wide_vacancy) / 2
        red = glowing('neon no' + number, '#ff4b2b', 9, 'no' + number)
        pink = glowing('neon vacancy' + number, '#ff4b2b', 9, 'vacancy' + number)
        neon_word('NO', start, z, h, y, 0.0185, red, 'neon', centre=False)
        neon_word('VACANCY', start + wide_no + space, z, h, y, 0.0185, pink, 'neon', centre=False)
        end = start + wide_no + space + wide_vacancy
        for height in (z + 0.09, z + h - 0.09):
            tube('rail', [(start - 0.12, y + 0.05, height), (end + 0.12, y + 0.05, height)], 0.012, p.dark, sides=6)
        for i in range(5):
            px = start - 0.05 + (end - start + 0.1) * i / 4
            tube('stand', [(px, y + 0.06, 3.42), (px, y + 0.06, z + h - 0.05)], 0.011, p.dark, sides=6)
            tube('brace', [(px, y + 0.06, z + h - 0.09), (px, y + 0.5, 3.4)], 0.008, p.dark, sides=6)
        for word, at in (('no', start + wide_no / 2), ('vacancy', start + wide_no + space + wide_vacancy / 2)):
            light(word + ' glow' + number, 'AREA', (at, y - 0.1, z + h / 2), 14 if word == 'no' else 34, '#ff4b2b',
                  word + number, wide_no if word == 'no' else wide_vacancy, (at, y - 3, z - 0.6), tall=h)


# ---- The sign by the road ----

SIGN = {'x': -10.2, 'y': -3.2}


def road_sign(p, fonts):
    x, y = SIGN['x'], SIGN['y']
    for px, top in [(x - 1.35, 8.3), (x + 1.2, 6.7)]:
        box('signpost', (px - 0.07, px + 0.07), (y + 0.02, y + 0.16), (0, top), p.steel, bevel=0.012)
        box('signfoot', (px - 0.22, px + 0.22), (y - 0.12, y + 0.3), (0, 0.22), p.concrete, bevel=0.02)

    # The name, on a leaning panel.
    panel = [(x - 2.35, 5.05), (x - 2.0, 6.62), (x + 2.5, 6.38), (x + 2.2, 4.9)]
    slab('panel', panel, (y - 0.14, y + 0.12), p.sign, bevel=0.02)
    bm = bmesh.new()
    ribbon(bm, panel, 0.05, (y - 0.17, y + 0.1), closed=True)
    put('panelrim', bm, p.trim, 'motel')
    lit = glowing('neon name', '#ff4b2b', 8, 'sign')
    height = 0.92
    laid, wide = neon.lay('DUDKEY', height, gap=0.22)
    start = x + 0.08 - wide / 2
    for i, letter in enumerate(laid):
        rise = -0.052 * i * 0.62
        for stroke in letter:
            path = [(px + start, pz + 5.33 + rise) for px, pz in stroke]
            bm = bmesh.new()
            ribbon(bm, path, 0.15, (y - 0.2, y - 0.14))
            put('channel', bm, p.trim, 'motel')
            tube('neon name', [(px, y - 0.225, pz) for px, pz in path], 0.02, lit, 'neon', sides=8)

    # MOTEL, one letter to a plate.
    for i, sign in enumerate('MOTEL'):
        cx = x - 1.35 + i * 0.66
        tilt = [3, -2, 2, -3, 2][i]
        plate = box('plate', (cx - 0.28, cx + 0.28), (y - 0.1, y + 0.04), (4.12, 4.68), p.trim if i % 2 == 0 else p.signred, bevel=0.015)
        letter = letters('motel', sign, fonts['league'], 0.62, (cx, y - 0.104, 4.19), p.signred if i % 2 == 0 else p.trim, thick=0.008)
        for thing in (plate, letter):
            for vertex in thing.data.vertices:
                dx, dz = vertex.co.x - cx, vertex.co.z - 4.4
                c, s = math.cos(math.radians(tilt)), math.sin(math.radians(tilt))
                vertex.co.x, vertex.co.z = cx + dx * c - dz * s, 4.4 + dx * s + dz * c

    # The board with letters that a boy on a ladder can change. The page writes on it.
    bx0, bx1, bz0, bz1 = x - 1.95, x + 1.85, 2.25, 3.9
    box('boardbox', (bx0 - 0.07, bx1 + 0.07), (y - 0.06, y + 0.2), (bz0 - 0.07, bz1 + 0.07), p.steel, bevel=0.02)
    lit = glowing('board', '#fff1d6', 1.7, 'sign')
    box('board', (bx0, bx1), (y - 0.075, y - 0.055), (bz0, bz1), lit, 'board', bevel=0)
    for i in range(5):
        z = bz0 + 0.03 + i * (bz1 - bz0 - 0.06) / 4
        box('boardrail', (bx0, bx1), (y - 0.09, y - 0.07), (z - 0.009, z + 0.009), p.steel, bevel=0)
    for row, words in enumerate(['TOKENS LOCKED', 'WHILE YOU WAIT', 'CASH IN EVERY ROOM', 'FREE TO BURGLARS']):
        line = letters('row', words, fonts['league'], 0.4, (x - 0.05, y - 0.094, bz1 - 0.345 - row * 0.4), p.dark, 'boardletters', thick=0.004)
        jumble(line)
    light('board glow', 'AREA', (x, y - 0.12, 3.0), 60, '#ffeccb', 'sign', 3.6, (x, y - 5, 2.2), tall=1.5)
    light('name glow', 'AREA', (x, y - 0.3, 5.7), 60, '#ff4b2b', 'sign', 4.0, (x, y - 5, 4.9), tall=1.0)

    # An arrow that swings over the top and points at the rooms.
    path = [(x - 1.75, 7.0), (x - 0.6, 7.25)] + arc(x + 1.3, 5.62, 1.72, 95, 0, 14) + [(x + 3.02, 5.1)]
    bm = bmesh.new()
    ribbon(bm, path, 0.24, (y - 0.1, y + 0.06))
    put('arrow', bm, p.signred, 'motel')
    tip = (x + 3.02, 5.1)
    slab('arrowhead', [(tip[0] - 0.42, tip[1] + 0.02), (tip[0] + 0.42, tip[1] + 0.02), (tip[0], tip[1] - 0.52)], (y - 0.1, y + 0.06), p.signred, bevel=0.012)
    spots = []
    total = 0.0
    step = 0.2
    for (ax, az), (bx, bz) in zip(path, path[1:]):
        length = math.hypot(bx - ax, bz - az)
        while total < length:
            t = total / length
            spots.append((ax + (bx - ax) * t, az + (bz - az) * t))
            total += step
        total -= length
    spots += [(tip[0] - 0.2, tip[1] - 0.1), (tip[0] + 0.2, tip[1] - 0.1), (tip[0], tip[1] - 0.12), (tip[0], tip[1] - 0.34)]
    warm = glowing('arrowbulb', '#ffd98a', 14, 'sign')
    for px, pz in spots:
        ball = lathe('arrowbulb', [(0, -0.026), (0.02, -0.018), (0.028, 0), (0.02, 0.018), (0, 0.026)], (px, y - 0.125, pz), warm, 'bulbs', sides=10)

    # A star on the tall post.
    sx, sz = x - 1.35, 8.35
    for i in range(12):
        angle = math.pi * 2 * i / 12
        long = 0.62 if i % 2 == 0 else 0.36
        tip3 = (sx + math.cos(angle) * long, y + 0.09, sz + math.sin(angle) * long)
        tube('ray', [(sx, y + 0.09, sz), tip3], [0.022, 0.006], p.brass, sides=8)
        lathe('raybulb', [(0, -0.035), (0.026, -0.022), (0.036, 0), (0.026, 0.022), (0, 0.035)], tip3, warm, 'bulbs', sides=12)
    lathe('starball', [(0, -0.12), (0.08, -0.09), (0.12, 0), (0.08, 0.09), (0, 0.12)], (sx, y + 0.09, sz), p.brass, sides=20)


def jumble(line):
    """Nobody ever hangs the letters quite straight."""
    bm = bmesh.new()
    bm.from_mesh(line.data)
    todo = set(bm.verts)
    while todo:
        piece, queue = set(), [todo.pop()]
        while queue:
            vertex = queue.pop()
            piece.add(vertex)
            for edge in vertex.link_edges:
                other = edge.other_vert(vertex)
                if other in todo:
                    todo.discard(other)
                    queue.append(other)
        cx = sum(v.co.x for v in piece) / len(piece)
        cz = sum(v.co.z for v in piece) / len(piece)
        turn, lift = math.radians(random.gauss(0, 1.3)), random.gauss(0, 0.006)
        for v in piece:
            dx, dz = v.co.x - cx, v.co.z - cz
            v.co.x = cx + dx * math.cos(turn) - dz * math.sin(turn)
            v.co.z = cz + dx * math.sin(turn) + dz * math.cos(turn) + lift
    bm.to_mesh(line.data)
    bm.free()


# ---- Plants and what stands beside the road ----


def garden(p):
    saguaro(p, -7.35, -0.6, 2.9, [(0.95, 1, 0.75), (1.35, -1, 0.55)])
    saguaro(p, 19.4, 0.6, 2.4, [(0.8, -1, 0.7)])
    saguaro(p, 31.5, 2.0, 3.3, [(1.0, 1, 0.8), (1.5, -1, 0.7)])
    for x, y, size in [(-6.55, -2.6, 0.55), (-8.4, -2.0, 0.42), (-12.6, -2.8, 0.6), (-13.4, -1.6, 0.45), (18.4, -0.9, 0.5), (20.6, -0.6, 0.38), (24.4, -1.0, 0.5)]:
        agave(p, x, y, size)
    for _ in range(34):
        x = random.choice([random.uniform(-14.2, -6.3), random.uniform(18, 33)])
        y = random.uniform(-4.8, 1.5) if x < 0 else random.uniform(-1.4, 2.5)
        r = random.uniform(0.05, 0.2)
        rock(p, x, y, r)


def rock(p, x, y, r):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
    for v in bm.verts:
        v.co *= 1 + random.uniform(-0.16, 0.16)
        v.co.z *= 0.6
        v.co += Vector((x, y, 0.09 + r * 0.25))
    put('rock', bm, random.choice(p.stones), 'motel')


def saguaro(p, x, y, high, arms):
    def limb(path, r):
        """A ribbed column along a path, closed with a dome."""
        dense = []
        for a, b in zip(path, path[1:]):
            steps = max(2, int((Vector(b) - Vector(a)).length / 0.09))
            for s in range(steps):
                dense.append(Vector(a).lerp(Vector(b), s / steps))
        dense.append(Vector(path[-1]))
        count = len(dense)
        ribs, sides = 11, 44
        bm = bmesh.new()
        rings = []
        for i, point in enumerate(dense):
            along = (dense[min(i + 1, count - 1)] - dense[max(i - 1, 0)]).normalized()
            u = along.cross(Vector((0, 1, 0))).normalized()
            w = along.cross(u)
            left = (count - 1 - i) * 0.09
            dome = math.sqrt(max(0.0, 1 - (1 - min(left / r, 1)) ** 2)) if left < r else 1.0
            ring = []
            for s in range(sides):
                angle = 2 * math.pi * s / sides
                rr = r * max(dome, 0.05) * (0.8 + 0.24 * abs(math.cos(angle * ribs / 2)) ** 0.7)
                ring.append(bm.verts.new(point + (u * math.cos(angle) + w * math.sin(angle)) * rr))
            rings.append(ring)
        for a, b in zip(rings, rings[1:]):
            for s in range(sides):
                bm.faces.new((a[s], a[(s + 1) % sides], b[(s + 1) % sides], b[s]))
        bm.faces.new(rings[-1])
        put('saguaro', bm, p.cactus, 'motel', smooth=True)

    limb([(x, y, 0.05), (x + 0.03, y, high * 0.5), (x, y, high)], 0.19)
    for at, side, long in arms:
        out = 0.42 * side
        curve = [(x + 0.1 * side, y, at), (x + out * 0.75, y - 0.03, at + 0.03), (x + out, y - 0.04, at + 0.14), (x + out * 1.04, y - 0.04, at + 0.3), (x + out * 1.04, y - 0.04, at + 0.3 + long)]
        limb(curve, 0.11)


def agave(p, x, y, size):
    leaves = 22
    for i in range(leaves):
        turn = i * 2.39996
        lift = 0.25 + 0.95 * (i / leaves)
        long = size * (1.0 - 0.35 * i / leaves)

        def leaf(u, v, turn=turn, lift=lift, long=long):
            wide = 0.085 * size / 0.5 * math.sin(math.pi * min(0.12 + v * 0.88, 1)) ** 0.7 * (1 - v) ** 0.35
            along = v * long
            z = 0.1 + along * math.sin(lift) - 0.25 * long * v * v * math.cos(lift)
            out = along * math.cos(lift) + 0.03
            s = (u - 0.5) * 2 * wide
            fold = abs(u - 0.5) * wide * 0.9
            return (x + math.cos(turn) * out - math.sin(turn) * s, y + math.sin(turn) * out + math.cos(turn) * s, z + fold)

        sheet('agave', 2, 7, leaf, p.agave)


BILLBOARD = {'x': (20.6, 30.2), 'z': (1.35, 5.45), 'y': 1.2}


def road_out(p, fonts):
    """A billboard at the end of the lot. The page writes on it."""
    (x0, x1), (z0, z1), y = BILLBOARD['x'], BILLBOARD['z'], BILLBOARD['y']
    box('billboard', (x0, x1), (y, y + 0.08), (z0, z1), p.poster, 'motel', bevel=0)
    light('billboard fill', 'AREA', ((x0 + x1) / 2, y - 4, 3.2), 420, '#ffd9a6', 'billboard', 9.0, ((x0 + x1) / 2, y, 3.4), tall=3.0)
    bm = bmesh.new()
    ribbon(bm, [(x0, z0), (x1, z0), (x1, z1), (x0, z1)], 0.14, (y - 0.06, y + 0.12), closed=True)
    put('billboardframe', bm, p.trim, 'motel')
    for i in range(5):
        x = x0 + 0.6 + (x1 - x0 - 1.2) * i / 4
        box('leg', (x - 0.07, x + 0.07), (y + 0.1, y + 0.24), (0, z1 - 0.1), p.wood, bevel=0.01)
        box('strut', (x - 0.05, x + 0.05), (y + 0.24, y + 1.5), (0.3, 0.4), p.wood, bevel=0.01)
    box('catwalk', (x0 - 0.1, x1 + 0.1), (y - 0.75, y - 0.1), (z0 - 0.32, z0 - 0.27), p.wood, bevel=0.005)
    for i in range(4):
        x = x0 + (x1 - x0) * (i + 0.5) / 4
        path = [(x, y - 0.06, z1 + 0.05), (x, y - 0.12, z1 + 0.45), (x, y - 0.45, z1 + 0.62), (x, y - 0.85, z1 + 0.55), (x, y - 1.0, z1 + 0.42)]
        tube('gooseneck', path, 0.018, p.dark, sides=8)
        lathe('hood', [(0.02, 0.2), (0.05, 0.18), (0.17, 0.02), (0.18, 0.0)], (x, y - 1.02, z1 + 0.24), p.mint, sides=24)
        bulb = glowing('boardlamp', '#ffe3b4', 9, 'billboard')
        lathe('boardbulb', [(0, 0), (0.035, 0.015), (0.045, 0.05), (0.03, 0.09), (0, 0.1)], (x, y - 1.02, z1 + 0.23), bulb, 'bulbs', sides=16)
        light('billboard lamp', 'SPOT', (x, y - 1.02, z1 + 0.22), 170, '#ffd49a', 'billboard', 0.06, (x, y + 0.3, 1.9), angle=110)


# ---- Far away ----


def horizon(p):
    """Three rows of table mountains, each paler than the one in front."""
    rows = [
        (110, '#a26c58', '#d79a78', 4.0, 13.5, 3),
        (165, '#bf8a72', '#e3b28f', 8.0, 21, 5),
        (235, '#d6ab90', '#eec6a4', 13.0, 29, 8),
    ]
    for n, (y, colour, foot, low, high, seed) in enumerate(rows):
        random.seed(seed)
        top = skyline(low, high)
        bm = bmesh.new()
        base = [bm.verts.new((px, y, -1)) for px, _ in top]
        crest = [bm.verts.new((px, y + 6, pz)) for px, pz in top]
        for i in range(len(top) - 1):
            bm.faces.new((base[i], base[i + 1], crest[i + 1], crest[i]))
        put(f'mesa{n + 1}', bm, backdrop(f'mesa{n + 1}', colour, foot, high), 'far', look=VIEWER)
    random.seed(11)

    # Between the headlines, never behind one.
    for x in (-17.5, -6.63, 31.0):
        pole(p, x, 6.5, 8.6)


def skyline(low, high):
    """The outline of a row of mesas: rubble, a cliff in steps, a flat top."""
    x = -170.0
    top = [(x, low * 0.4)]

    def go(wide, rise, steps, rough):
        x0, z0 = top[-1]
        for i in range(1, steps + 1):
            t = i / steps
            top.append((x0 + wide * t, z0 + rise * t + random.gauss(0, rough) * (0 if i == steps else 1)))

    while x < 210:
        if random.random() < 0.5:
            rise = random.uniform(0.6, 1.0) * high
            foot = top[-1][1]
            go(rise * 0.75, rise * 0.42 - foot, 7, 0.12)
            go(rise * 0.06, rise * 0.26, 3, 0.1)
            go(rise * 0.09, rise * 0.05, 2, 0.05)
            go(rise * 0.03, rise * 0.24, 3, 0.1)
            go(random.uniform(8, 26), random.gauss(0, 0.35), 14, 0.16)
            here = top[-1][1]
            go(rise * 0.03, rise * 0.72 - here, 3, 0.1)
            go(rise * 0.08, -rise * 0.05, 2, 0.05)
            go(rise * 0.05, -rise * 0.27, 3, 0.1)
            go(rise * 0.8, low * 0.4 - top[-1][1], 7, 0.12)
        else:
            go(random.uniform(8, 20), low * random.uniform(0.3, 0.6) - top[-1][1], 6, 0.15)
        x = top[-1][0]
    return top


def backdrop(name, colour, foot, high):
    """Paint that needs no light: the colour of the rock, lost in haze towards the ground."""
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    where = nodes.new('ShaderNodeTexCoord')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(where.outputs['Object'], split.inputs[0])
    height = nodes.new('ShaderNodeMapRange')
    height.inputs['From Min'].default_value = 0
    height.inputs['From Max'].default_value = high
    links.new(split.outputs['Z'], height.inputs['Value'])
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (*linear(foot), 1)
    ramp.color_ramp.elements[1].color = (*linear(colour), 1)
    ramp.color_ramp.elements[1].position = 0.75
    links.new(height.outputs['Result'], ramp.inputs[0])
    glow = nodes.new('ShaderNodeEmission')
    glow.inputs['Strength'].default_value = 0.62
    links.new(ramp.outputs['Color'], glow.inputs['Color'])
    links.new(glow.outputs[0], nodes['Material Output'].inputs['Surface'])
    material['colour'], material['foot'], material['high'] = colour, foot, high
    material['rough'], material['metal'] = 1.0, 0.0
    return material


def pole(p, x, y, high):
    tube('pole', [(x, y, 0), (x + 0.04, y, high)], [0.13, 0.09], p.dark, 'far', sides=10)
    for z, wide in ((high - 0.35, 1.15), (high - 1.0, 0.9)):
        box('crossarm', (x - 0.05, x + 0.05), (y - wide, y + wide), (z - 0.06, z + 0.06), p.dark, 'far', bevel=0.01)
        box('crossarm', (x - wide, x + wide), (y - 0.12, y - 0.02), (z - 0.055, z + 0.055), p.dark, 'far', bevel=0.01)
        for side in (-1, -0.45, 0.45, 1):
            lathe('insulator', [(0.0, 0.0), (0.03, 0.0), (0.035, 0.05), (0.02, 0.07), (0.028, 0.1), (0.0, 0.13)], (x + side * (wide - 0.08), y - 0.07, z + 0.05), p.mint, 'far', sides=10)


# ---- Sky ----


def sky():
    """Dusk. The sun went down behind the motel a few minutes ago."""
    world = bpy.data.worlds.new('dusk')
    bpy.context.scene.world = world
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    where = nodes.new('ShaderNodeTexCoord')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(where.outputs['Generated'], split.inputs[0])

    def ramp(stops):
        node = nodes.new('ShaderNodeValToRGB')
        band = node.color_ramp
        while len(band.elements) < len(stops):
            band.elements.new(0.5)
        for element, (at, colour) in zip(band.elements, stops):
            element.position = at
            element.color = (*linear(colour), 1)
        return node

    behind = ramp([(0.0, '#e58f5f'), (0.035, '#f2b07c'), (0.08, '#edcfa0'), (0.135, '#b9ccb4'), (0.21, '#6fa29d'), (0.45, '#3d6f76'), (1.0, '#2f5560')])
    front = ramp([(0.0, '#6f7f82'), (0.15, '#7d9698'), (0.45, '#5b8389'), (1.0, '#2f5560')])
    links.new(split.outputs['Z'], behind.inputs[0])
    links.new(split.outputs['Z'], front.inputs[0])
    side = nodes.new('ShaderNodeMapRange')
    side.inputs['From Min'].default_value = -0.35
    side.inputs['From Max'].default_value = 0.6
    links.new(split.outputs['Y'], side.inputs['Value'])
    mix = nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    links.new(side.outputs['Result'], mix.inputs['Factor'])
    links.new(front.outputs['Color'], mix.inputs[6])
    links.new(behind.outputs['Color'], mix.inputs[7])
    # Long flat clouds, lit from below.
    flat = nodes.new('ShaderNodeMapping')
    flat.inputs['Scale'].default_value = (5, 5, 110)
    links.new(where.outputs['Generated'], flat.inputs['Vector'])
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 1.0
    noise.inputs['Detail'].default_value = 4
    links.new(flat.outputs['Vector'], noise.inputs['Vector'])
    thin = nodes.new('ShaderNodeValToRGB')
    thin.color_ramp.elements[0].position, thin.color_ramp.elements[0].color = 0.55, (0, 0, 0, 1)
    thin.color_ramp.elements[1].position, thin.color_ramp.elements[1].color = 0.68, (0.55, 0.55, 0.55, 1)
    links.new(noise.outputs['Fac'], thin.inputs[0])
    clouds = nodes.new('ShaderNodeMix')
    clouds.data_type = 'RGBA'
    links.new(thin.outputs['Color'], clouds.inputs['Factor'])
    links.new(mix.outputs[2], clouds.inputs[6])
    clouds.inputs[7].default_value = (*linear('#f7b98d'), 1)
    back = nodes['Background']
    links.new(clouds.outputs[2], back.inputs['Color'])
    back.inputs['Strength'].default_value = 0.9
    world['strength'] = 0.9
    light('afterglow', 'SUN', (-20, -30, 12), 0.55, '#ffc49a', 'sky', 0.35, (0, 0, 0))


def switch(groups):
    """Turns on only these groups of lights. 'sky' is the world and the last of the sun."""
    for lamp in bpy.data.objects:
        if lamp.type == 'LIGHT':
            lamp.hide_render = lamp['group'] not in groups
    for material in bpy.data.materials:
        if 'group' in material:
            shader = material.node_tree.nodes['Principled BSDF']
            on = material['group'] in groups
            shader.inputs['Emission Strength'].default_value = material['strength'] if on else 0
    world = bpy.context.scene.world
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = world['strength'] if 'sky' in groups else 0


def every_group():
    groups = {lamp['group'] for lamp in bpy.data.objects if lamp.type == 'LIGHT'}
    return groups | {m['group'] for m in bpy.data.materials if 'group' in m}
