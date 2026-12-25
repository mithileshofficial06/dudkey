"""Renders a still of the motel.

    blender -b --python web/scene/render.py -- <file.png> [stop] [width] [samples] [options]

Stops: sign, office, 101, 102, 103, road, all, and closer ones, see below. Options: sealed (NO
lights up at 102), broken (the door of 101 stands open).
"""

import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))

import motel  # noqa: E402

# Middle of the picture along the front, how wide it is at the wall, and its bottom edge.
STOPS = {
    'sign': (-4.2, 21.0, -2.6),
    'office': (-2.6, 15.0, -2.6),
    '101': (3.6, 15.0, -2.6),
    '102': (8.9, 15.0, -2.6),
    '103': (14.9, 15.0, -2.6),
    'road': (25.4, 15.5, -2.6),
    'door': (8.6, 5.2, 0.1),
    'meter': (0.62, 3.0, 0.78),
    'pot': (3.7, 1.7, 0.75),
    'lock': (1.9, 0.8, 0.8),
    'machine': (6.0, 2.4, 0.1),
    'all': (3.5, 42.0, -3.0),
}
EYE = 1.55


def gpu():
    cycles = bpy.context.preferences.addons['cycles'].preferences
    cycles.compute_device_type = 'OPTIX'
    cycles.get_devices()
    for device in cycles.devices:
        device.use = device.type == 'OPTIX'
    bpy.context.scene.cycles.device = 'GPU'


def camera(stop, aspect):
    x, wide, bottom = STOPS[stop]
    lens = 80.0
    sensor = 36.0
    distance = wide * lens / sensor
    data = bpy.data.cameras.new('eye')
    data.lens = lens
    data.sensor_width = sensor
    data.clip_end = 1000
    eye = bpy.data.objects.new('eye', data)
    eye.location = (x, -distance, EYE)
    eye.rotation_euler = (math.pi / 2, 0, 0)
    high = wide / aspect
    # The lens is shifted, not tilted, so that upright lines stay upright.
    data.shift_y = (bottom + high / 2 - EYE) / wide
    bpy.context.scene.collection.objects.link(eye)
    bpy.context.scene.camera = eye


def open_door(number):
    hinge = Vector((motel.ROOMS[number] + motel.HINGE[0], motel.HINGE[1], 0))
    turn = Matrix.Translation(hinge) @ Matrix.Rotation(motel.AJAR, 4, 'Z') @ Matrix.Translation(-hinge)
    for thing in bpy.data.objects:
        if thing.get('part') in (f'door{number}', f'movelock{number}'):
            thing.matrix_world = turn @ thing.matrix_world


def main():
    args = sys.argv[sys.argv.index('--') + 1 :]
    file = Path(args[0]).resolve()
    stop = args[1] if len(args) > 1 else 'sign'
    width = int(args[2]) if len(args) > 2 else 1280
    samples = int(args[3]) if len(args) > 3 else 64
    options = args[4:]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    motel.build()
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    gpu()
    aspect = 16 / 9
    scene.render.resolution_x = width
    scene.render.resolution_y = int(width / aspect)
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    camera(stop, aspect)

    groups = motel.every_group()
    groups -= {'no101', 'no103'} | (set() if 'sealed' in options else {'no102'})
    groups -= {'open101', 'open102', 'open103'}
    if 'broken' in options:
        open_door('101')
        groups |= {'open101'}
    motel.switch(groups)
    scene.render.filepath = str(file)
    bpy.ops.render.render(write_still=True)
    faces = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
    print('OBJECTS', len(bpy.data.objects), 'FACES', faces)


main()
