"""Bakes the light of the motel into textures and writes the geometry for the page.

    blender -b --python web/scene/bake.py -- <folder for raw files> [size] [samples]

The page adds the baked lights up again, so each can be dimmed or flicker on its own.
pack.py then turns the raw files into what the page loads. With size 0 only the
geometry is written: good enough after a change to things that have no baked light.
"""

import json
import math
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))

import motel  # noqa: E402
from kit import PART, UNROLLED, linear, select_only  # noqa: E402

# The strip of asphalt that gets baked light. The rest is only lit by the sky.
GROUND = (-18.0, 34.0, -16.0, -2.0)
EYES = [(x, -d, z) for x in range(-14, 33, 3) for d in (24, 40) for z in (1.55, -1.55)]
# The camera comes close to the locks, the pots and the meters.
EYES += [(x + aside, -d, 1.55) for x in motel.ROOMS.values() for aside in (0.4, 1.3, 3.1) for d in (6, 11)]
# These shine by themselves or have paint that needs no light.
UNLIT = {'neon', 'bulbs', 'machineface', 'meterface', 'board', 'glass', 'lines', 'boardletters', 'far'}
LIT = {'sky': {'sky'}, 'lamps': {'lamps', 'sign', 'machine', 'billboard'}}
ROOM_LIGHTS = {'room101': (1, 0, 0), 'room102': (0, 1, 0), 'room103': (0, 0, 1)}
OPEN_LIGHTS = {'open101': (1, 0, 0), 'open102': (0, 1, 0), 'open103': (0, 0, 1)}
ROOF_LIGHTS = {'vacancy101': (1, 0, 0), 'vacancy102': (0, 1, 0), 'vacancy103': (0, 0, 1)}


def log(*words):
    print('BAKE', f'{time.time() - STARTED:6.1f}s', *words, flush=True)


STARTED = time.time()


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
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 5
    scene.cycles.sample_clamp_indirect = 6
    scene.cycles.use_denoising = False


# ---- One mesh to bake on ----


def merge(things):
    """Joins objects, and remembers for each face which part it came from."""
    parts = sorted({thing[PART] for thing in things})
    for thing in things:
        mesh = thing.data
        number = mesh.attributes.new(PART, 'INT', 'FACE')
        number.data.foreach_set('value', [parts.index(thing[PART])] * len(mesh.polygons))
    select_only(things)
    bpy.ops.object.join()
    whole = bpy.context.object
    whole.name = 'whole'
    return whole, parts


def seen(whole, parts):
    """Which faces can ever be seen from the road, or in a puddle."""
    mesh = whole.data
    number = np.empty(len(mesh.polygons), dtype=np.int32)
    mesh.attributes[PART].data.foreach_get('value', number)
    moving = {i for i, part in enumerate(parts) if part != 'motel'}
    vertices = [v.co for v in mesh.vertices]
    # Doors open and coins leave, so they hide nothing.
    solid = [tuple(p.vertices) for p in mesh.polygons if number[p.index] not in moving]
    tree = BVHTree.FromPolygons(vertices, solid)
    keep = np.zeros(len(mesh.polygons), dtype=bool)
    eyes = [Vector(eye) for eye in EYES]
    for polygon in mesh.polygons:
        normal, centre = polygon.normal, polygon.center
        if number[polygon.index] in moving:
            keep[polygon.index] = normal.y < 0.35
            continue
        points = [centre]
        if polygon.area > 0.01:
            points += [centre.lerp(vertices[v], 0.8) for v in polygon.vertices]
        if polygon.area > 0.6:
            points += [vertices[a].lerp(vertices[b], t).lerp(centre, 0.1) for a, b in polygon.edge_keys for t in (0.25, 0.5, 0.75)]
        for eye in eyes:
            if abs(eye.x - centre.x) > 13 + 0.5 * math.sqrt(polygon.area):
                continue
            if normal.dot(eye - centre) <= 0:
                continue
            hit = False
            for point in points:
                start = point + normal * 0.002
                way = eye - start
                far = way.length
                if tree.ray_cast(start, way / far, far)[0] is None:
                    hit = True
                    break
            if hit:
                keep[polygon.index] = True
                break
    return keep


def unwrap(whole, keep):
    """Lays the visible faces out on a square. The hidden ones shrink to a point."""
    mesh = whole.data
    for old in [layer.name for layer in mesh.uv_layers if layer.name != UNROLLED]:
        mesh.uv_layers.remove(mesh.uv_layers[old])
    layer = mesh.uv_layers.new(name='light')
    mesh.uv_layers.active = layer
    layer.active_render = True
    select_only([whole])
    mesh.polygons.foreach_set('select', keep.tolist())
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_mode(type='FACE')
    bpy.ops.object.mode_set(mode='OBJECT')
    mesh.polygons.foreach_set('select', keep.tolist())
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    use_unrolled(mesh)
    log('projected')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='CARDINAL', margin_method='FRACTION', margin=0.0011, shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')
    layer = mesh.uv_layers['light']
    spots = np.empty(len(mesh.loops) * 2, dtype=np.float32)
    layer.uv.foreach_get('vector', spots)
    spots = spots.reshape(-1, 2)
    starts = np.empty(len(mesh.polygons), dtype=np.int32)
    totals = np.empty(len(mesh.polygons), dtype=np.int32)
    mesh.polygons.foreach_get('loop_start', starts)
    mesh.polygons.foreach_get('loop_total', totals)
    hidden = np.repeat(~keep, totals)
    spots[hidden] = -0.5
    layer.uv.foreach_set('vector', spots.ravel())
    return spots, starts, totals


def use_unrolled(mesh):
    """Round things already know how they lie flat, in one piece."""
    flat = np.empty(len(mesh.loops) * 2, dtype=np.float32)
    mesh.uv_layers[UNROLLED].uv.foreach_get('vector', flat)
    chosen = np.empty(len(mesh.loops) * 2, dtype=np.float32)
    mesh.uv_layers['light'].uv.foreach_get('vector', chosen)
    flat, chosen = flat.reshape(-1, 2), chosen.reshape(-1, 2)
    starts = np.empty(len(mesh.polygons), dtype=np.int32)
    totals = np.empty(len(mesh.polygons), dtype=np.int32)
    mesh.polygons.foreach_get('loop_start', starts)
    mesh.polygons.foreach_get('loop_total', totals)
    known = np.add.reduceat(np.abs(flat).sum(axis=1), starts) > 0
    corners = np.repeat(known, totals)
    chosen[corners] = flat[corners]
    mesh.uv_layers['light'].uv.foreach_set('vector', chosen.ravel())


def area_used(spots, starts, totals, keep):
    used = 0.0
    for i in np.nonzero(keep)[0]:
        corner = spots[starts[i] : starts[i] + totals[i]]
        x, y = corner[:, 0], corner[:, 1]
        used += abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1))) / 2
    return used


# ---- Baking ----


def bake(thing, name, size, folder):
    image = bpy.data.images.new(name, size[0], size[1], alpha=False, float_buffer=True)
    image.colorspace_settings.name = 'Non-Color'
    for slot in thing.material_slots:
        nodes = slot.material.node_tree.nodes
        node = nodes.get('bake target') or nodes.new('ShaderNodeTexImage')
        node.name = 'bake target'
        node.image = image
        for other in nodes:
            other.select = False
        node.select = True
        nodes.active = node
    select_only([thing])
    settings = bpy.context.scene.render.bake
    settings.margin = 6
    settings.margin_type = 'EXTEND'
    settings.use_clear = True
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=6)
    clean(image, folder, name, size)
    bpy.data.images.remove(image)


def clean(image, folder, name, size):
    """Takes the noise out."""
    scene = bpy.data.scenes.new('clean')
    scene.use_nodes = True
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'OPEN_EXR'
    scene.render.image_settings.color_depth = '16'
    scene.view_settings.view_transform = 'Raw'
    tree = scene.node_tree
    tree.nodes.clear()
    source = tree.nodes.new('CompositorNodeImage')
    source.image = image
    denoise = tree.nodes.new('CompositorNodeDenoise')
    denoise.use_hdr = True
    out = tree.nodes.new('CompositorNodeComposite')
    tree.links.new(source.outputs['Image'], denoise.inputs['Image'])
    tree.links.new(denoise.outputs['Image'], out.inputs['Image'])
    scene.render.filepath = str(folder / f'{name}.exr')
    bpy.ops.render.render(write_still=True, scene=scene.name)
    bpy.data.scenes.remove(scene)
    keep_numbers(folder, name)
    log(name, 'cleaned')


def keep_numbers(folder, name):
    """Python outside of Blender cannot read EXR files, but it can read these."""
    file = folder / f'{name}.exr'
    image = bpy.data.images.load(str(file))
    wide, high = image.size
    pixels = np.empty(wide * high * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    np.save(folder / f'{name}.npy', pixels.reshape(high, wide, 4)[..., :3].astype(np.float16))
    bpy.data.images.remove(image)
    file.unlink()


def code(lights):
    """Gives each light a colour channel of its own, so that three fit in one picture."""
    before = []
    for lamp in bpy.data.objects:
        if lamp.type == 'LIGHT' and lamp['group'] in lights:
            before.append((lamp.data, tuple(lamp.data.color)))
            lamp.data.color = lights[lamp['group']]
    for material in bpy.data.materials:
        if material.get('group') in lights:
            socket = material.node_tree.nodes['Principled BSDF'].inputs['Emission Color']
            before.append((socket, tuple(socket.default_value)))
            socket.default_value = (*lights[material['group']], 1)

    def undo():
        for thing, value in before:
            if hasattr(thing, 'default_value'):
                thing.default_value = value
            else:
                thing.color = value

    return undo


def swing(whole, parts, angle):
    """Opens the doors of all rooms, or closes them again."""
    mesh = whole.data
    number = np.empty(len(mesh.polygons), dtype=np.int32)
    mesh.attributes[PART].data.foreach_get('value', number)
    for room, x in motel.ROOMS.items():
        leaf = {i for i, part in enumerate(parts) if part in (f'door{room}', f'movelock{room}')}
        corners = {v for polygon in mesh.polygons if number[polygon.index] in leaf for v in polygon.vertices}
        hinge = Vector((x + motel.HINGE[0], motel.HINGE[1], 0))
        turn = Matrix.Translation(hinge) @ Matrix.Rotation(angle, 4, 'Z') @ Matrix.Translation(-hinge)
        for i in corners:
            mesh.vertices[i].co = turn @ mesh.vertices[i].co
    mesh.update()


def panorama(folder, samples):
    """What a chrome key sees when it hangs in front of the motel."""
    scene = bpy.context.scene
    motel.switch(LIT['sky'] | LIT['lamps'] | set(ROOM_LIGHTS) | set(ROOF_LIGHTS))
    data = bpy.data.cameras.new('ball')
    data.type = 'PANO'
    data.panorama_type = 'EQUIRECTANGULAR'
    ball = bpy.data.objects.new('ball', data)
    ball.location = (6.4, -6.5, 1.3)
    ball.rotation_euler = (math.pi / 2, 0, 0)
    scene.collection.objects.link(ball)
    scene.camera = ball
    scene.render.resolution_x, scene.render.resolution_y = 1024, 512
    scene.render.image_settings.file_format = 'OPEN_EXR'
    scene.view_settings.view_transform = 'Raw'
    scene.cycles.samples = 256
    scene.cycles.use_denoising = True
    scene.render.filepath = str(folder / 'around.exr')
    bpy.ops.render.render(write_still=True)
    keep_numbers(folder, 'around')
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    log('panorama')


# ---- Geometry for the page ----


def corners(thing, keep=None, spots=None):
    """Triangles with position, normal and place in the light map, grouped by part and paint."""
    mesh = thing.data
    mesh.calc_loop_triangles()
    count = len(mesh.loop_triangles)
    loops = np.empty(count * 3, dtype=np.int32)
    faces = np.empty(count, dtype=np.int32)
    paints = np.empty(count, dtype=np.int32)
    mesh.loop_triangles.foreach_get('loops', loops)
    mesh.loop_triangles.foreach_get('polygon_index', faces)
    mesh.loop_triangles.foreach_get('material_index', paints)
    where = np.empty(len(mesh.loops), dtype=np.int32)
    mesh.loops.foreach_get('vertex_index', where)
    points = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertices.foreach_get('co', points)
    points = points.reshape(-1, 3)
    normals = np.empty(len(mesh.loops) * 3, dtype=np.float32)
    mesh.corner_normals.foreach_get('vector', normals)
    normals = normals.reshape(-1, 3)
    if keep is not None:
        chosen = keep[faces]
        loops = loops.reshape(-1, 3)[chosen].ravel()
        faces, paints = faces[chosen], paints[chosen]
    uv = spots[loops] if spots is not None else np.zeros((len(loops), 2), dtype=np.float32)
    return points[where[loops]], normals[loops], uv, faces, paints


def main():
    args = sys.argv[sys.argv.index('--') + 1 :]
    folder = Path(args[0]).resolve()
    size = int(args[1]) if len(args) > 1 else 2048
    samples = int(args[2]) if len(args) > 2 else 128
    folder.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    motel.build()
    gpu(samples)
    log('built')

    meshes = [thing for thing in bpy.data.objects if thing.type == 'MESH']
    # Baked light goes through the window panes as if they were open.
    for thing in meshes:
        if thing[PART] in ('glass', 'boardletters', 'lines'):
            thing.hide_render = True
    lit = [thing for thing in meshes if thing[PART] not in UNLIT and thing[PART] != 'ground']
    whole, parts = merge(lit)
    rest = [thing for thing in bpy.data.objects if thing.type == 'MESH' and thing != whole]
    keep = seen(whole, parts)
    log('faces', len(keep), 'visible', int(keep.sum()))
    spots, starts, totals = unwrap(whole, keep)
    log('texture used', round(area_used(spots, starts, totals, keep), 3))

    # The ground: a strip that is baked, in place of the big plane.
    old = next(thing for thing in rest if thing[PART] == 'ground')
    x0, x1, y0, y1 = GROUND
    strip = bpy.data.meshes.new('strip')
    strip.from_pydata([(x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0)], [], [(0, 1, 2, 3)])
    layer = strip.uv_layers.new(name='light')
    for i, uv in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
        layer.uv[i].vector = uv
    ground = bpy.data.objects.new('strip', strip)
    dry = bpy.data.materials.new('dry')
    dry.use_nodes = True
    dry.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*linear('#2b3032'), 1)
    strip.materials.append(dry)
    bpy.context.scene.collection.objects.link(ground)
    old.location.z = -0.01
    old.data.materials[0] = dry

    export(folder, whole, parts, keep, spots, rest)
    if size == 0:
        return
    wide = (size, max(64, round(size * (y1 - y0) / (x1 - x0) / 8) * 8))
    for name, groups in LIT.items():
        motel.switch(groups)
        bake(whole, f'motel-{name}', (size, size), folder)
        bake(ground, f'ground-{name}', wide, folder)
    motel.switch(set(ROOM_LIGHTS))
    undo = code(ROOM_LIGHTS)
    bake(whole, 'motel-rooms', (size, size), folder)
    bake(ground, 'ground-rooms', wide, folder)
    undo()
    # What falls out of each room when its door is open.
    swing(whole, parts, motel.AJAR)
    motel.switch(set(OPEN_LIGHTS))
    undo = code(OPEN_LIGHTS)
    bake(whole, 'motel-open', (size, size), folder)
    bake(ground, 'ground-open', wide, folder)
    undo()
    swing(whole, parts, -motel.AJAR)
    motel.switch(set(ROOF_LIGHTS))
    undo = code(ROOF_LIGHTS)
    bake(ground, 'ground-roof', wide, folder)
    undo()
    old.data.materials[0] = bpy.data.materials['asphalt']
    panorama(folder, samples)
    log('done')


def export(folder, whole, parts, keep, spots, rest):
    """Everything pack.py needs to know."""
    number = np.empty(len(whole.data.polygons), dtype=np.int32)
    whole.data.attributes[PART].data.foreach_get('value', number)
    arrays, pieces = {}, []

    def add(part, material, points, normals, uv):
        name = f'p{len(pieces)}'
        arrays[name + '_at'], arrays[name + '_n'], arrays[name + '_uv'] = points, normals, uv
        pieces.append({'part': part, 'paint': material.name, 'key': name})

    points, normals, uv, faces, paints = corners(whole, keep, spots)
    group = number[faces] * 1000 + paints
    for value in np.unique(group):
        chosen = np.repeat(group == value, 3)
        material = whole.material_slots[int(value % 1000)].material
        add(parts[int(value // 1000)], material, points[chosen], normals[chosen], uv[chosen])
    for thing in rest:
        part = thing[PART]
        if part not in UNLIT or part == 'boardletters':
            continue
        select_only([thing])
        points, normals, uv, faces, paints = corners(thing)
        tag = f"{part}:{thing['number']}" if 'number' in thing else part
        add(tag, thing.material_slots[0].material, points, normals, uv)
    used = {piece['paint'] for piece in pieces} | {'asphalt', 'line'}
    paints = {
        m.name: {key: m[key] for key in ('colour', 'rough', 'metal', 'foot', 'high', 'group') if key in m}
        for m in bpy.data.materials if m.name in used
    }
    np.savez(folder / 'geometry.npz', **arrays)
    about = {'pieces': pieces, 'paints': paints, 'ground': GROUND}
    (folder / 'geometry.json').write_text(json.dumps(about, indent=1))
    log('geometry', len(pieces), 'pieces', sum(len(a) for k, a in arrays.items() if k.endswith('_at')) // 3, 'triangles')


main()
