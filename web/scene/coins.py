"""Lets coins fall the way coins fall. Run inside Blender, takes a minute or two:

    blender -b --python web/scene/coins.py

There are three falls. The team pours 100 coins into the pot, one for each XLM. A thief gets the
door open, and they come out of it. And a machine that somebody forgot sells mints.

Writes web/scene/heap.json, where the coins lie in the pot in the end, for motel.py. And
web/public/scene/coins.gz with all falls, for web/src/scene/money.ts.
"""

import gzip
import json
import math
import random
import struct
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from small import steps  # noqa: E402

HEAP = HERE / 'heap.json'
FALLS = HERE.parent / 'public' / 'scene' / 'coins.gz'

# Bullet is made for things the size of a football. So everything is ten times as large, and
# falls ten times as hard, which takes the same time.
BIG = 10
FPS = 60
# The page mixes two pictures. So it needs only every second one.
EVERY = 2
# The smallest step between two places, in metres.
STEP = 0.0005

COIN = (0.05, 0.011)  # radius, thickness
MINT = (0.055, 0.03)
# The same as in motel.py.
POT = {'r': 0.27, 'high': 0.29}
# Nobody sees into the pot. So the coins lie on a floor just below its rim.
FLOOR = 0.215


def start(frames):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.frame_start, scene.frame_end = 1, frames
    scene.gravity = (0, 0, -9.81 * BIG)
    bpy.ops.rigidbody.world_add()
    world = scene.rigidbody_world
    world.substeps_per_frame = 16
    world.solver_iterations = 40
    world.point_cache.frame_start, world.point_cache.frame_end = 1, frames


def body(name, bm, kind, shape, at=(0, 0, 0), friction=0.5, bounce=0.2, weight=1.0):
    mesh = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    thing = bpy.data.objects.new(name, mesh)
    thing.location = Vector(at) * BIG
    bpy.context.scene.collection.objects.link(thing)
    bpy.context.view_layer.objects.active = thing
    thing.select_set(True)
    bpy.ops.rigidbody.object_add()
    thing.select_set(False)
    rigid = thing.rigid_body
    rigid.type = kind
    rigid.collision_shape = shape
    rigid.friction, rigid.restitution = friction, bounce
    rigid.use_margin = True
    rigid.collision_margin = 0.002 * BIG if kind == 'PASSIVE' else 0.0005 * BIG
    if kind == 'ACTIVE':
        rigid.mass = weight
        rigid.linear_damping, rigid.angular_damping = 0.04, 0.12
        rigid.use_deactivation = True
        rigid.deactivate_linear_velocity = 0.08 * BIG
        rigid.deactivate_angular_velocity = 0.8
    return thing


def block(name, x, y, z, **more):
    """A solid one. Discs fall through a mesh when they are fast."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=[(b - a) * BIG for a, b in (x, y, z)], verts=bm.verts)
    return body(name, bm, 'PASSIVE', 'BOX', at=[(a + b) / 2 for a, b in (x, y, z)], **more)


def drum(name, radius, z, at=(0, 0), **more):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=32, radius1=radius * BIG, radius2=radius * BIG, depth=(z[1] - z[0]) * BIG)
    return body(name, bm, 'PASSIVE', 'CYLINDER', at=(*at, (z[0] + z[1]) / 2), **more)


def turned(name, profile, sides=48, **more):
    """A turned shape around the middle, from (radius, height) points."""
    bm = bmesh.new()
    rings = [
        [bm.verts.new((r * BIG * math.cos(2 * math.pi * s / sides), r * BIG * math.sin(2 * math.pi * s / sides), h * BIG)) for s in range(sides)]
        for r, h in profile
    ]
    for a, b in zip(rings, rings[1:]):
        for s in range(sides):
            bm.faces.new((a[s], a[(s + 1) % sides], b[(s + 1) % sides], b[s]))
    return body(name, bm, 'PASSIVE', 'MESH', **more)


def disc(i, size, **more):
    radius, thick = size
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=radius * BIG, radius2=radius * BIG, depth=thick * BIG)
    return body(f'disc{i}', bm, 'ACTIVE', 'CYLINDER', **more)


def throw(thing, frame, at, way, turn, spin, seat):
    """Holds a disc until its frame comes. Then it goes off, with speed and spin."""
    rigid = thing.rigid_body
    lead = 3
    for f, on in ((1, True), (frame, True), (frame + 1, False)):
        rigid.kinematic = on
        rigid.keyframe_insert('kinematic', frame=f)
    # Until then it waits far away. If all waited at the start, they would push each other aside.
    thing.location = Vector((40 + seat, 40, 40)) * BIG
    thing.keyframe_insert('location', frame=0)
    for f in (frame - lead, frame):
        before = (frame - f) / FPS
        thing.location = (Vector(at) - Vector(way) * before) * BIG
        thing.rotation_euler = [t - s * before for t, s in zip(turn, spin)]
        thing.keyframe_insert('location', frame=f)
        thing.keyframe_insert('rotation_euler', frame=f)
    for curve in thing.animation_data.action.fcurves:
        for key in curve.keyframe_points:
            waits = 'kinematic' in curve.data_path or key.co.x < frame - lead
            key.interpolation = 'CONSTANT' if waits else 'LINEAR'


class Throws:
    """Finds places to throw from. Two discs that start inside each other fly apart like shot."""

    def __init__(self, size, apart=1.08):
        self.clear = 2 * size[0] * apart
        self.flying = []

    def place(self, frame, choose):
        """`choose` gives a place and a speed. The first pair that is clear of all others is taken."""
        for _ in range(400):
            at, way = choose()
            if all((Vector(at) - (a + w * (frame - f) / FPS)).length > self.clear for f, a, w in self.flying if frame - f < 9):
                break
        self.flying.append((frame, Vector(at), Vector(way)))
        return at, way


def calm_down(things, frames, seconds):
    """Nobody waits for the last coin that still turns on its edge. The air gets thicker."""
    for thing in things:
        rigid = thing.rigid_body
        for name, last in (('linear_damping', 0.985), ('angular_damping', 0.997)):
            rigid.keyframe_insert(name, frame=frames - int(seconds * FPS))
            setattr(rigid, name, last)
            rigid.keyframe_insert(name, frame=frames - 24)


def play(things, starts, frames, calm=1.3):
    """Lets time run. Gives (frame, disc, [x, y, z, axis x, axis y, axis z]) in metres."""
    calm_down(things, frames, calm)
    scene = bpy.context.scene
    shown = []
    for frame in range(1, frames + 1):
        scene.frame_set(frame)
        graph = bpy.context.evaluated_depsgraph_get()
        if (frame - 1) % EVERY:
            continue
        row = []
        for thing, begin in zip(things, starts):
            place = thing.evaluated_get(graph).matrix_world
            axis = place.to_3x3() @ Vector((0, 0, 1))
            axis.normalize()
            # Before its time a disc is nowhere.
            hidden = frame < begin
            row.append([*(place.translation / BIG), *axis] if not hidden else [0, 0, -9, 0, 0, 1])
        shown.append(row)
    path = np.array(shown, dtype=np.float64)
    # A disc looks the same from both sides. So its axis can stay on the side where it was.
    for i in range(1, len(path)):
        turned_over = (path[i, :, 3:] * path[i - 1, :, 3:]).sum(axis=1) < 0
        path[i, turned_over, 3:] *= -1
    return path


def settle(path, soft=9):
    """Physics on a computer trembles for ever. Who hardly moves any more comes to a real rest."""
    frames, discs, _ = path.shape
    for d in range(discs):
        way = np.linalg.norm(np.diff(path[:, d, :3], axis=0), axis=1)
        turn = np.linalg.norm(np.diff(path[:, d, 3:], axis=0), axis=1)
        busy = np.nonzero((way > 0.0035) | (turn > 0.09))[0]
        last = min(int(busy[-1]) + 1 if len(busy) else 0, frames - soft - 2)
        end = path[-1, d].copy()
        for f in range(last, frames):
            t = min(1, (f - last) / soft)
            t = t * t * (3 - 2 * t)
            path[f, d] = path[f, d] * (1 - t) + end * t
    path[..., 3:] /= np.linalg.norm(path[..., 3:], axis=2, keepdims=True)
    return path


def rest(path):
    """How far each disc still moves at the end, before anybody helps it, in millimetres."""
    last = path[-7:, :, :3]
    return np.ptp(last, axis=0).max(axis=1) * 1000


# ---- The three falls ----


def pour(seed=20):
    """100 coins fall into the pot. Its middle is the origin, and its foot is at zero."""
    random.seed(seed)
    frames = 210
    start(frames)
    r, high = POT['r'], POT['high']
    drum('floor', r - 0.01, (0.05, FLOOR), friction=0.8, bounce=0.05)
    turned('pot', [(0.001, FLOOR), (r - 0.016, FLOOR), (r - 0.014, high), (r + 0.016, high), (r + 0.016, high - 0.012), (r, high - 0.02), (r, 0.07), (r * 0.9, 0.0)], friction=0.7, bounce=0.1)
    block('ledge', (-0.95, 0.95), (-0.36, 0.42), (-0.2, 0.0), friction=0.7, bounce=0.1)
    things, starts = [], []
    throws = Throws(COIN)
    for i in range(100):
        frame = 5 + int(i * 1.02)

        def choose(i=i):
            # A hand that pours goes round a little.
            turn, far = i * 2.4 + random.gauss(0, 0.3), random.uniform(0.02, 0.14)
            return (far * math.cos(turn), far * math.sin(turn), 1.42), (random.gauss(0, 0.05), random.gauss(0, 0.05), -2.0 + random.uniform(-0.3, 0.3))

        at, way = throws.place(frame, choose)
        thing = disc(i, COIN, friction=0.8, bounce=0.08)
        throw(thing, frame, at, way, [random.uniform(-1.4, 1.4) for _ in range(3)], [random.uniform(-7, 7) for _ in range(3)], i)
        things.append(thing)
        starts.append(frame)
    return play(things, starts, frames)


def all_in():
    """The contract does not lose a coin, so the pot must not either."""
    # The first seed that works is known. After a change to the pot it may be another one.
    for seed in range(36, 80):
        path = pour(seed)
        end = path[-1]
        lost = int((end[:, 2] < FLOOR).sum() + (np.hypot(end[:, 0], end[:, 1]) > POT['r'] - 0.01).sum())
        print('POUR', seed, 'lost', lost, 'top', end[:, 2].max().round(3), flush=True)
        if not lost:
            return path
    raise SystemExit('There is always a coin that misses the pot.')


def spill():
    """They come out of the door of room 101. The left side of the room is the origin."""
    random.seed(4)
    frames = 250
    start(frames)
    x = 0.6
    block('walk', (-6, 14), (-2.2, 3.0), (-0.3, 0.14), friction=0.42, bounce=0.35)
    block('asphalt', (-9, 16), (-14, -2.0), (-0.4, 0.0), friction=0.42, bounce=0.35)
    block('mat', (0.48, 1.37), (-0.78, -0.22), (0.1, 0.158), friction=0.7, bounce=0.1)
    block('wall left', (-3, 0.45), (0.0, 0.18), (0, 3), friction=0.3)
    block('wall right', (1.4, 6), (0.0, 0.18), (0, 3), friction=0.3)
    block('leaf', (0.42, 0.47), (0.1, 1.0), (0.14, 2.3), friction=0.3)
    for i in range(3):
        middle = 0.6 + (i + 0.5) * 2.75 - x
        block(f'stop{i}', (middle - 0.85, middle + 0.85), (-3.36, -3.08), (0, 0.12), friction=0.5, bounce=0.3)
    drum('meter foot', 0.13, (0.1, 0.17), at=(0.02, -1.85))
    drum('meter pole', 0.034, (0.1, 1.2), at=(0.02, -1.85))
    for px in (3.55, 4.07):
        block('chair', (px - 0.02, px + 0.02), (-1.2, -0.7), (0.14, 0.7), friction=0.4)
    things, starts = [], []
    throws = Throws(COIN)
    for i in range(100):
        # It starts with a rush and ends with a few that are late.
        frame = 5 + int(66 * (i / 100) ** 1.35)
        late = i / 100

        def choose(late=late):
            wide = random.uniform(-1, 1)
            at = (0.925 + wide * 0.36, random.uniform(0.3, 0.55), random.uniform(0.32, 1.5) - 0.2 * late)
            fast = random.uniform(1.9, 3.7) * (1 - 0.3 * late)
            return at, (wide * 0.5 + random.gauss(0, 0.25), -fast, random.uniform(0.2, 1.5))

        at, way = throws.place(frame, choose)
        thing = disc(i, COIN, friction=0.5, bounce=0.42)
        throw(thing, frame, at, way, [random.uniform(-3, 3) for _ in range(3)], [random.uniform(-16, 16) for _ in range(3)], i)
        things.append(thing)
        starts.append(frame)
    return play(things, starts, frames)


def mints():
    """The machine gives out more than anybody paid for. Its tray is at the origin of x."""
    random.seed(9)
    frames = 200
    start(frames)
    block('walk', (-6, 8), (-2.2, 3.0), (-0.3, 0.14), friction=0.5, bounce=0.3)
    block('asphalt', (-9, 12), (-14, -2.0), (-0.4, 0.0), friction=0.5, bounce=0.3)
    block('machine', (-0.48, 0.48), (0.15, 0.95), (0.14, 2.0), friction=0.4)
    things, starts = [], []
    throws = Throws(MINT, 1.02)
    for i in range(50):
        frame = 5 + int(i * 1.35)

        def choose():
            at = (random.uniform(-0.25, 0.25), 0.07, 0.45 + random.uniform(-0.05, 0.05))
            return at, (random.gauss(0, 0.35), -random.uniform(1.0, 2.1), random.uniform(0.3, 1.2))

        at, way = throws.place(frame, choose)
        thing = disc(i, MINT, friction=0.5, bounce=0.35)
        throw(thing, frame, at, way, [random.uniform(-3, 3) for _ in range(3)], [random.uniform(-12, 12) for _ in range(3)], i)
        things.append(thing)
        starts.append(frame)
    return play(things, starts, frames)


# ---- Writing it down ----


def pack(path):
    """Column by column, and only the way from each number to the next."""
    columns = np.concatenate([path[..., :3] / STEP, path[..., 3:] * 30000], axis=2)
    numbers = np.round(columns).astype(np.int32)
    # frame, disc, column -> column, disc, frame
    flat = numbers.transpose(2, 1, 0).ravel()
    return steps(np.mod(flat, 65536))


def main():
    falls = {}
    for name, make, size in (('pour', all_in, COIN), ('spill', spill, COIN), ('mints', mints, MINT)):
        path = make()
        moving = rest(path)
        print('FALL', name, path.shape, 'still moving', int((moving > 3).sum()), 'most', moving.max().round(1), 'mm, lowest', path[-1, :, 2].min().round(3), 'highest', path[-1, :, 2].max().round(3), flush=True)
        falls[name] = (settle(path), size)

    heap = falls['pour'][0][-1]
    HEAP.write_text(json.dumps([[round(float(v), 4) for v in coin] for coin in heap], separators=(',', ':')) + '\n')
    about = {
        name: {'discs': path.shape[1], 'frames': path.shape[0], 'radius': size[0], 'thick': size[1]}
        for name, (path, size) in falls.items()
    }
    text = json.dumps({'fps': FPS / EVERY, 'step': STEP, 'falls': about}, separators=(',', ':')).encode()
    blob = b''.join(pack(path) for path, _ in falls.values())
    FALLS.write_bytes(gzip.compress(struct.pack('<I', len(text)) + text + blob, 9, mtime=0))
    print('WROTE', HEAP.stat().st_size, 'bytes and', FALLS.stat().st_size, 'bytes')


if __name__ == '__main__':
    main()
