"""Renders the room that the page of a token shows, at night, in layers.

    blender -b --python web/scene/still.py -- <folder for raw files> [height] [samples]

The browser puts the layers on top of each other: the empty room, the door when it is
open, the money in the window, and each word of neon with the light that it throws.
pack_still.py then turns the raw files into what the page loads.
"""

import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))

import motel  # noqa: E402
from kit import PART, light  # noqa: E402

ROOM = '102'
ASPECT = 2 / 3
WIDE = 5.5  # metres of wall in the picture
BOTTOM = -1.6
EYE = 1.55
LENS = 82.0
POT = 1.75
SENSOR = 36.0


def gpu(samples):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    cycles = bpy.context.preferences.addons['cycles'].preferences
    cycles.compute_device_type = 'OPTIX'
    cycles.get_devices()
    for device in cycles.devices:
        device.use = device.type == 'OPTIX'
    scene.cycles.device = 'GPU'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 7
    scene.cycles.sample_clamp_indirect = 5
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'


def camera(middle):
    data = bpy.data.cameras.new('eye')
    data.sensor_fit = 'HORIZONTAL'
    data.sensor_width = SENSOR
    data.lens = LENS
    data.clip_end = 1000
    eye = bpy.data.objects.new('eye', data)
    eye.location = (middle, -WIDE * LENS / SENSOR, EYE)
    eye.rotation_euler = (math.pi / 2, 0, 0)
    # The lens is shifted, not tilted, so that upright lines stay upright.
    data.shift_y = (BOTTOM + WIDE / ASPECT / 2 - EYE) / WIDE
    bpy.context.scene.collection.objects.link(eye)
    bpy.context.scene.camera = eye


def parts(name):
    return [thing for thing in bpy.data.objects if thing.get(PART) == name]


def frame(x, z):
    """Renders only this part of the picture. x and z are (from, to) pairs in metres."""
    render = bpy.context.scene.render
    render.use_border = x is not None
    render.use_crop_to_border = False
    if x:
        left = bpy.context.scene.camera.location.x - WIDE / 2
        render.border_min_x, render.border_max_x = ((at - left) / WIDE for at in x)
        render.border_min_y, render.border_max_y = ((at - BOTTOM) / (WIDE / ASPECT) for at in z)


def main():
    args = sys.argv[sys.argv.index('--') + 1 :]
    folder = Path(args[0]).resolve()
    height = int(args[1]) if len(args) > 1 else 800
    samples = int(args[2]) if len(args) > 2 else 48
    folder.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    motel.build()
    scene = bpy.context.scene
    gpu(samples)
    scene.render.resolution_x = int(height * ASPECT)
    scene.render.resolution_y = height
    left = motel.ROOMS[ROOM]
    camera(left + motel.BAY / 2)

    # The page paints the name of the token where the number was.
    for thing in bpy.data.objects:
        if thing.name.startswith('number' + ROOM):
            thing.hide_render = True
    # Later in the evening than at the motel, so that the neon has something to do.
    world = scene.world
    world['strength'] = 0.2
    for lamp in bpy.data.objects:
        if lamp.type == 'LIGHT' and lamp['group'] == 'sky':
            lamp.data.energy *= 0.25

    lamps = {'sky', 'lamps', 'room' + ROOM, 'room101', 'room103', 'machine'}
    coins = parts('coins' + ROOM)
    door = parts('door' + ROOM)
    hinge = Matrix.Translation((left + motel.DOOR[0] + 0.006, 0.042, 0))

    # The pot is what this page is about, so it is a big one.
    foot = Matrix.Translation(Vector((left + 2.98, 0.42, motel.SILL - 0.01)))
    grow = foot @ Matrix.Scale(POT, 4) @ Matrix.Translation(Vector((-left - 2.98, -0.4, 0.01 - motel.SILL)))
    for thing in parts('pot' + ROOM) + coins:
        thing.matrix_world = grow
    # What falls out of the open door. A closed one keeps it in.
    middle = left + (motel.DOOR[0] + motel.DOOR[1]) / 2 + 0.2
    light('hall', 'SPOT', (middle, 2.6, 2.5), 900, '#ffb76a', 'room' + ROOM, 0.12, (middle - 0.1, -1.6, 0), angle=70)
    # A small lamp over the pot, so that gold looks like gold.
    light('till', 'SPOT', (left + 2.98, 0.12, motel.HEAD - 0.06), 55, '#ffd9a0', 'room' + ROOM, 0.03,
          (left + 2.98, 0.42, motel.SILL + 0.3), angle=38)
    # Neon has more to say at night.
    for lamp in bpy.data.objects:
        if lamp.type == 'LIGHT' and lamp['group'] in ('no' + ROOM, 'vacancy' + ROOM):
            lamp.data.energy *= 3

    def picture(name, groups, money=False, ajar=0.0, x=None, z=None):
        motel.switch(groups)
        for coin in coins:
            coin.hide_render = not money
        turn = hinge @ Matrix.Rotation(ajar, 4, 'Z') @ hinge.inverted()
        for thing in door:
            thing.matrix_world = turn
        frame(x, z)
        scene.render.filepath = str(folder / f'{name}.png')
        bpy.ops.render.render(write_still=True)
        print('STILL', name, flush=True)

    picture('room', lamps)
    window = (left + motel.WINDOW[0] - 0.2, left + motel.WINDOW[1] + 0.2)
    picture('money', lamps, money=True, x=window, z=(motel.SILL - 0.2, motel.SILL + 0.8))
    picture('ajar', lamps, ajar=1.0, x=(left - 0.5, left + 3.4), z=(BOTTOM, motel.CEILING))
    picture('no', {'no' + ROOM})
    picture('vacancy', {'vacancy' + ROOM})


main()
