"""Small tools for building the motel: shapes, paint and light. Units are metres.

x runs along the front of the motel, y away from the viewer, z up.
"""

import math

import bmesh
import bpy
from mathutils import Matrix, Vector

# Every object belongs to a part. Parts are exported as separate meshes.
PART = 'part'


def linear(hex_colour):
    """#rrggbb as the linear light values that a renderer wants."""
    channels = [int(hex_colour[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]


# ---- Paint ----


def paint(name, colour, rough=0.6, metal=0.0, bump=0.0, scale=40.0, glow=0.0, coat=False):
    """A material. The page knows it by its name, colour and roughness.

    A `coat` is painted on something else. It throws no shadow on what is behind it.
    """
    found = bpy.data.materials.get(name)
    if found:
        return found
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = nodes['Principled BSDF']
    rgba = (*linear(colour), 1)
    shader.inputs['Base Color'].default_value = rgba
    shader.inputs['Roughness'].default_value = rough
    shader.inputs['Metallic'].default_value = metal
    if glow:
        shader.inputs['Emission Color'].default_value = rgba
        shader.inputs['Emission Strength'].default_value = glow
    if bump:
        noise = nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = scale
        noise.inputs['Detail'].default_value = 6
        height = nodes.new('ShaderNodeBump')
        height.inputs['Strength'].default_value = bump
        height.inputs['Distance'].default_value = 0.02
        where = nodes.new('ShaderNodeTexCoord')
        links.new(where.outputs['Object'], noise.inputs['Vector'])
        links.new(noise.outputs['Fac'], height.inputs['Height'])
        links.new(height.outputs['Normal'], shader.inputs['Normal'])
    if coat:
        path = nodes.new('ShaderNodeLightPath')
        clear = nodes.new('ShaderNodeBsdfTransparent')
        either = nodes.new('ShaderNodeMath')
        either.operation = 'MAXIMUM'
        links.new(path.outputs['Is Shadow Ray'], either.inputs[0])
        links.new(path.outputs['Is Diffuse Ray'], either.inputs[1])
        mix = nodes.new('ShaderNodeMixShader')
        links.new(either.outputs[0], mix.inputs[0])
        links.new(shader.outputs[0], mix.inputs[1])
        links.new(clear.outputs[0], mix.inputs[2])
        links.new(mix.outputs[0], nodes['Material Output'].inputs['Surface'])
    material['colour'] = colour
    material['rough'] = rough
    material['metal'] = metal
    return material


def glass(name):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = material.node_tree.nodes['Principled BSDF']
    shader.inputs['Transmission Weight'].default_value = 1
    shader.inputs['Roughness'].default_value = 0
    shader.inputs['IOR'].default_value = 1.1
    return material


# ---- Shapes ----


def put_open(name, bm, material, part):
    """For a shape with holes in it. Its faces look the right way already."""
    return put(name, bm, material, part, look=(0, 0, 0))


def put(name, bm, material, part, smooth=False, look=None):
    """Turns a bmesh into an object in the scene. `look` is where a flat one should face."""
    if look:
        bm.normal_update()
        wrong = [face for face in bm.faces if face.normal.dot(Vector(look)) < 0]
        bmesh.ops.reverse_faces(bm, faces=wrong)
    else:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
    thing = bpy.data.objects.new(name, mesh)
    thing.data.materials.append(material)
    thing[PART] = part
    bpy.context.scene.collection.objects.link(thing)
    return thing


UNROLLED = 'unrolled'
VIEWER, SKY = (0, -1, 0), (0, 0, 1)


def unroll(bm, faces, places):
    """Says where the corners of a face go when the shape is rolled out flat, in metres."""
    layer = bm.loops.layers.uv.get(UNROLLED) or bm.loops.layers.uv.new(UNROLLED)
    for face, spots in zip(faces, places):
        for loop in face.loops:
            loop[layer].uv = spots[loop.vert]


def soften(bm, width, steps=2):
    if width <= 0:
        return
    bmesh.ops.bevel(
        bm, geom=bm.edges[:], offset=width, segments=steps, affect='EDGES', profile=0.6,
        clamp_overlap=True,
    )


def box(name, x, y, z, material, part='motel', bevel=0.008, turn=0.0):
    """x, y and z are (from, to) pairs. `turn` rotates around the middle, in degrees."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    size = [b - a for a, b in (x, y, z)]
    middle = Vector([(a + b) / 2 for a, b in (x, y, z)])
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    soften(bm, min(bevel, min(size) * 0.45))
    place = Matrix.Translation(middle) @ Matrix.Rotation(math.radians(turn), 4, 'Z')
    bmesh.ops.transform(bm, matrix=place, verts=bm.verts)
    return put(name, bm, material, part)


def slab(name, outline, y, material, part='motel', bevel=0.008, steps=1):
    """A flat shape seen from the front: an outline of (x, z) points, between two depths."""
    bm = bmesh.new()
    front = [bm.verts.new((px, y[0], pz)) for px, pz in outline]
    face = bm.faces.new(front)
    pushed = bmesh.ops.extrude_face_region(bm, geom=[face])
    moved = [v for v in pushed['geom'] if isinstance(v, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, y[1] - y[0], 0), verts=moved)
    soften(bm, bevel, steps)
    return put(name, bm, material, part)


def side_slab(name, outline, x, material, part='motel', bevel=0.008):
    """A flat shape seen from the side: an outline of (y, z) points, between two x."""
    bm = bmesh.new()
    left = [bm.verts.new((x[0], py, pz)) for py, pz in outline]
    face = bm.faces.new(left)
    pushed = bmesh.ops.extrude_face_region(bm, geom=[face])
    moved = [v for v in pushed['geom'] if isinstance(v, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(x[1] - x[0], 0, 0), verts=moved)
    soften(bm, bevel, 1)
    return put(name, bm, material, part)


def tube(name, points, radius, material, part='motel', sides=10, closed=False, caps=True):
    """A round bar along a line of points. `radius` can be a list, one for each point."""
    points = [Vector(p) for p in points]
    count = len(points)
    radii = radius if isinstance(radius, (list, tuple)) else [radius] * count
    bm = bmesh.new()
    rings = []
    normal = None
    for i, point in enumerate(points):
        before = points[i - 1] if (i > 0 or closed) else point
        after = points[(i + 1) % count] if (i < count - 1 or closed) else point
        along = (after - before).normalized()
        if normal is None:
            normal = along.orthogonal().normalized()
        else:
            normal = (normal - along * normal.dot(along)).normalized()
        across = along.cross(normal)
        ring = []
        for s in range(sides):
            angle = 2 * math.pi * s / sides
            out = normal * math.cos(angle) + across * math.sin(angle)
            ring.append(bm.verts.new(point + out * radii[i]))
        rings.append(ring)
    pairs = list(zip(rings, rings[1:]))
    if closed:
        pairs.append((rings[-1], rings[0]))
    around = 2 * math.pi * max(radii) / sides
    along, faces, places = 0.0, [], []
    for i, (a, b) in enumerate(pairs):
        step = (points[(i + 1) % count] - points[i]).length
        for s in range(sides):
            t = (s + 1) % sides
            faces.append(bm.faces.new((a[s], a[t], b[t], b[s])))
            x0, x1 = s * around, (s + 1) * around
            places.append({a[s]: (x0, along), a[t]: (x1, along), b[t]: (x1, along + step), b[s]: (x0, along + step)})
        along += step
    unroll(bm, faces, places)
    if caps and not closed:
        bm.faces.new(rings[0])
        bm.faces.new(rings[-1])
    return put(name, bm, material, part, smooth=True)


def lathe(name, profile, centre, material, part='motel', sides=32):
    """A turned shape. The profile is a list of (radius, height)."""
    bm = bmesh.new()
    rings = []
    for r, h in profile:
        if r <= 1e-5:
            rings.append([bm.verts.new((centre[0], centre[1], centre[2] + h))])
            continue
        rings.append(
            [
                bm.verts.new(
                    (
                        centre[0] + r * math.cos(2 * math.pi * s / sides),
                        centre[1] + r * math.sin(2 * math.pi * s / sides),
                        centre[2] + h,
                    )
                )
                for s in range(sides)
            ]
        )
    around = 2 * math.pi * max(r for r, _ in profile) / sides
    along, faces, places = 0.0, [], []
    for i, (a, b) in enumerate(zip(rings, rings[1:])):
        step = math.dist(profile[i], profile[i + 1])
        for s in range(sides):
            t = (s + 1) % sides
            x0, x1 = s * around, (s + 1) * around
            spots = {}
            for vertex, spot in [(a[s % len(a)], (x0, along)), (a[t % len(a)], (x1, along)),
                                 (b[t % len(b)], (x1, along + step)), (b[s % len(b)], (x0, along + step))]:
                spots.setdefault(vertex, spot)
            if len(spots) > 2:
                faces.append(bm.faces.new(list(spots)))
                places.append(spots)
        along += step
    unroll(bm, faces, places)
    return put(name, bm, material, part, smooth=True)


def sheet(name, across, up, at, material, part='motel', thick=0.0):
    """A curved surface: `at(u, v)` gives the point for u and v between 0 and 1."""
    bm = bmesh.new()
    grid = [
        [bm.verts.new(at(i / across, j / up)) for i in range(across + 1)] for j in range(up + 1)
    ]
    wide = [0.0]
    for i in range(across):
        wide.append(wide[-1] + (grid[0][i + 1].co - grid[0][i].co).length + 1e-5)
    high = [0.0]
    for j in range(up):
        high.append(high[-1] + (grid[j + 1][across // 2].co - grid[j][across // 2].co).length + 1e-5)
    faces, places = [], []
    for j in range(up):
        for i in range(across):
            a, b, c, d = grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]
            faces.append(bm.faces.new((a, b, c, d)))
            places.append({a: (wide[i], high[j]), b: (wide[i + 1], high[j]), c: (wide[i + 1], high[j + 1]), d: (wide[i], high[j + 1])})
    unroll(bm, faces, places)
    thing = put(name, bm, material, part, smooth=True)
    if thick:
        solid = thing.modifiers.new('solid', 'SOLIDIFY')
        solid.thickness = thick
        solid.offset = 0
        bake_modifiers(thing)
    return thing


def ribbon(bm, points, width, depth, closed=False):
    """A flat bar that follows a line of (x, z) points. Adds to an existing bmesh."""
    count = len(points)
    rings = []
    for i, (px, pz) in enumerate(points):
        ax, az = points[i - 1] if (i > 0 or closed) else points[i]
        bx, bz = points[(i + 1) % count] if (i < count - 1 or closed) else points[i]
        length = math.hypot(bx - ax, bz - az) or 1
        nx, nz = -(bz - az) / length * width / 2, (bx - ax) / length * width / 2
        rings.append(
            [
                bm.verts.new((px + nx, depth[0], pz + nz)),
                bm.verts.new((px - nx, depth[0], pz - nz)),
                bm.verts.new((px - nx, depth[1], pz - nz)),
                bm.verts.new((px + nx, depth[1], pz + nz)),
            ]
        )
    pairs = list(zip(rings, rings[1:]))
    if closed:
        pairs.append((rings[-1], rings[0]))
    for a, b in pairs:
        for s in range(4):
            bm.faces.new((a[s], a[(s + 1) % 4], b[(s + 1) % 4], b[s]))
    if not closed:
        bm.faces.new(rings[0])
        bm.faces.new(rings[-1])


def cut(thing, holes):
    """Cuts openings into a wall. Each hole is ((x0, x1), (z0, z1)) and goes right through."""
    for x, z in holes:
        knife = box('knife', x, (-50, 50), z, thing.data.materials[0], bevel=0)
        cutter = thing.modifiers.new('cut', 'BOOLEAN')
        cutter.operation = 'DIFFERENCE'
        cutter.solver = 'EXACT'
        cutter.object = knife
        bake_modifiers(thing)
        bpy.data.objects.remove(knife, do_unlink=True)
    return thing


def letters(name, words, font, size, at, material, part='motel', thick=0.01, align='CENTER', bevel=0.0):
    """Letters that stand upright and face the viewer. `at` is the middle of the base line."""
    curve = bpy.data.curves.new(name, 'FONT')
    curve.body = words
    curve.font = font
    curve.size = size
    curve.align_x = align
    curve.extrude = thick / 2
    curve.bevel_depth = bevel
    curve.resolution_u = 4
    thing = bpy.data.objects.new(name, curve)
    thing.location = at
    thing.rotation_euler = (math.pi / 2, 0, 0)
    bpy.context.scene.collection.objects.link(thing)
    select_only([thing])
    bpy.ops.object.convert(target='MESH')
    thing = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    thing.data.materials.clear()
    thing.data.materials.append(material)
    thing[PART] = part
    return thing


def width_of(thing):
    xs = [v.co.x for v in thing.data.vertices]
    return min(xs), max(xs)


def bake_modifiers(thing):
    select_only([thing])
    for modifier in list(thing.modifiers):
        bpy.ops.object.modifier_apply(modifier=modifier.name)


def select_only(things):
    bpy.ops.object.select_all(action='DESELECT')
    for thing in things:
        thing.select_set(True)
    bpy.context.view_layer.objects.active = things[0]


# ---- Light ----


def light(name, kind, at, power, colour, group, size=0.1, aim=None, angle=None, tall=None):
    """`group` names the switch this light hangs on. Each group is baked on its own."""
    data = bpy.data.lights.new(name, kind)
    data.energy = power
    data.color = linear(colour)
    if kind == 'AREA':
        data.size = size
        if tall:
            data.shape = 'RECTANGLE'
            data.size_y = tall
    elif kind == 'SUN':
        data.angle = size
    else:
        data.shadow_soft_size = size
    if angle:
        data.spot_size = math.radians(angle)
        data.spot_blend = 0.9
    lamp = bpy.data.objects.new(name, data)
    lamp.location = at
    if aim is not None:
        lamp.rotation_euler = (Vector(aim) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    lamp['group'] = group
    lamp.visible_camera = False
    bpy.context.scene.collection.objects.link(lamp)
    return lamp


def arc(cx, cz, r, start, end, steps):
    """Points on a circle, in degrees."""
    return [
        (
            cx + r * math.cos(math.radians(start + (end - start) * i / steps)),
            cz + r * math.sin(math.radians(start + (end - start) * i / steps)),
        )
        for i in range(steps + 1)
    ]
