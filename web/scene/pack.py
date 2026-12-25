"""Turns what bake.py wrote into the files that the page loads.

    python web/scene/pack.py <folder with raw files>

Light maps become WebP pictures, geometry becomes a glTF file with small numbers,
packed with gzip. Every browser can unpack that by itself.
"""

import gzip
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / 'public' / 'scene'
GAMMA = 2.2


def pack_light(folder):
    """Light can be brighter than white. Each picture says how much its white stands for."""
    scales = {}
    for file in sorted(folder.glob('*.npy')):
        name = file.stem
        light = np.maximum(np.load(file).astype(np.float32)[..., :3], 0)
        used = light[light.max(axis=2) > 1e-4]
        white = float(np.percentile(used, 99.7)) if len(used) else 1.0
        if name == 'around':
            white = min(float(np.percentile(used, 99.95)), 30.0)
        small = np.clip(light / white, 0, 1) ** (1 / GAMMA)
        # A trace of noise hides the steps between shades. It takes up room, so only a trace.
        noise = np.random.default_rng(1).random(small.shape[:2])[..., None] - 0.5
        picture = Image.fromarray(np.clip(small * 255 + noise * 0.5 + 0.5, 0, 255).astype(np.uint8)[::-1])
        sizes = {OUT: picture}
        if picture.width > 2048:
            # Phones get a quarter of the pixels.
            sizes = {OUT: picture, OUT / 'small': picture.resize((picture.width // 2, picture.height // 2), Image.Resampling.BOX)}
        for target, version in sizes.items():
            target.mkdir(exist_ok=True)
            version.save(target / f'{name}.webp', quality=84, method=6)
            print(f"{name:14} {version.size} white {white:7.3f} {(target / f'{name}.webp').stat().st_size / 1024:6.0f} KB")
        scales[name] = round(white, 4)
    return scales


def pack_geometry(folder):
    about = json.loads((folder / 'geometry.json').read_text())
    arrays = np.load(folder / 'geometry.npz')
    blob, views, accessors, meshes, nodes = bytearray(), [], [], [], []

    def store(data, component, kind, count, normalized=False, target=34962, bounds=None, stride=None):
        while len(blob) % 4:
            blob.append(0)
        view = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data), 'target': target}
        if stride:
            view['byteStride'] = stride
        blob.extend(data)
        views.append(view)
        accessor = {'bufferView': len(views) - 1, 'componentType': component, 'count': count, 'type': kind}
        if normalized:
            accessor['normalized'] = True
        if bounds:
            accessor['min'], accessor['max'] = bounds
        accessors.append(accessor)
        return len(accessors) - 1

    triangles = 0
    for piece in about['pieces']:
        at, normal, uv = (arrays[f"{piece['key']}_{part}"] for part in ('at', 'n', 'uv'))
        # Blender has z up, the page has y up.
        at = np.stack([at[:, 0], at[:, 2], -at[:, 1]], axis=1)
        normal = np.stack([normal[:, 0], normal[:, 2], -normal[:, 1]], axis=1)
        low, size = at.min(axis=0), float((at.max(axis=0) - at.min(axis=0)).max()) or 1.0
        points = np.round((at - low) / size * 65535).astype(np.uint16)
        normals = np.clip(np.round(normal * 127), -127, 127).astype(np.int8)
        spots = np.round(np.clip(uv, 0, 1) * 65535).astype(np.uint16)
        row = np.zeros(len(points), dtype=[('p', '<u2', 4), ('n', 'i1', 4), ('t', '<u2', 2)])
        row['p'][:, :3], row['n'][:, :3], row['t'] = points, normals, spots
        unique, index = np.unique(row, return_inverse=True)
        # Keep the vertices in the order in which they are used. That packs better.
        first = np.full(len(unique), len(index), dtype=np.int64)
        np.minimum.at(first, index, np.arange(len(index)))
        order = np.argsort(first)
        rank = np.empty_like(order)
        rank[order] = np.arange(len(order))
        unique, index = unique[order], rank[index].astype(np.uint32)
        count = len(unique)
        triangles += len(index) // 3
        bounds = ([int(v) for v in unique['p'][:, :3].min(axis=0)], [int(v) for v in unique['p'][:, :3].max(axis=0)])
        wide = count > 65535
        attributes = {
            'POSITION': store(unique['p'].tobytes(), 5123, 'VEC3', count, True, bounds=bounds, stride=8),
            'NORMAL': store(unique['n'].tobytes(), 5120, 'VEC3', count, True, stride=4),
        }
        if spots.any():
            attributes['TEXCOORD_0'] = store(unique['t'].tobytes(), 5123, 'VEC2', count, True)
        indices = store(index.astype(np.uint32 if wide else np.uint16).tobytes(), 5125 if wide else 5123, 'SCALAR', len(index), target=34963)
        meshes.append({'primitives': [{'attributes': attributes, 'indices': indices}]})
        nodes.append({
            'name': f"{piece['part']}|{piece['paint']}",
            'mesh': len(meshes) - 1,
            'translation': [round(float(v), 5) for v in low],
            'scale': [round(size, 5)] * 3,
        })
    while len(blob) % 4:
        blob.append(0)
    gltf = {
        'asset': {'version': '2.0', 'generator': 'web/scene/pack.py'},
        'extensionsUsed': ['KHR_mesh_quantization'],
        'extensionsRequired': ['KHR_mesh_quantization'],
        'scene': 0,
        'scenes': [{'nodes': list(range(len(nodes)))}],
        'nodes': nodes, 'meshes': meshes, 'accessors': accessors, 'bufferViews': views,
        'buffers': [{'byteLength': len(blob)}],
    }
    text = json.dumps(gltf, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    whole = struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(blob))
    whole += struct.pack('<II', len(text), 0x4E4F534A) + text
    whole += struct.pack('<II', len(blob), 0x004E4942) + bytes(blob)
    target = OUT / 'motel.glb.gz'
    target.write_bytes(gzip.compress(whole, 9, mtime=0))
    print(f'geometry {len(nodes)} meshes, {triangles} triangles, {len(whole) / 1024:.0f} KB, packed {target.stat().st_size / 1024:.0f} KB')
    return about


def main():
    folder = Path(sys.argv[1])
    OUT.mkdir(parents=True, exist_ok=True)
    about = pack_geometry(folder)
    scales = pack_light(folder)
    told = {'white': scales, 'ground': about['ground'], 'paints': about['paints']}
    (OUT / 'scene.json').write_text(json.dumps(told, separators=(',', ':')) + '\n')


if __name__ == '__main__':
    main()
