"""Turns what bake.py wrote into the files that the page loads.

    python web/scene/pack.py <folder with raw files>

Light maps become WebP pictures. Geometry becomes a file of our own, see web/src/scene/model.ts:
whole numbers, as small as they get, packed with gzip. Every browser can unpack that by itself.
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
# The motel is cut where the walls are, so that the page only draws the rooms in the picture.
CUTS = [-6.05, 0.0, 5.05, 12.0, 17.6]
# What is longer than this is always drawn.
LONG = 6.0
# The smallest step between two places, in metres.
STEP = 0.0002


# Light that falls from inside the rooms is soft everywhere. Half the size is enough for it.
SOFT = ('motel-rooms', 'motel-open')


def pack_light(folder):
    """Light can be brighter than white. Each picture says how much its white stands for.

    The first row is the lowest one, the way graphics cards want it.
    """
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
        picture = Image.fromarray(np.clip(small * 255 + noise * 0.5 + 0.5, 0, 255).astype(np.uint8))
        if name in SOFT:
            picture = half(picture)
        # Phones get a quarter of the pixels.
        sizes = {OUT: picture, OUT / 'small': half(picture)} if name != 'around' else {OUT: picture}
        for target, version in sizes.items():
            target.mkdir(exist_ok=True)
            version.save(target / f'{name}.webp', quality=84, method=6)
            print(f"{name:14} {version.size} white {white:7.3f} {(target / f'{name}.webp').stat().st_size / 1024:6.0f} KB")
        scales[name] = round(white, 4)
    return scales


def half(picture):
    return picture.resize((picture.width // 2, picture.height // 2), Image.Resampling.BOX)


# ---- Geometry ----


def sort_out(about, arrays):
    """Everything with paint on it becomes a few large meshes. What shines stays on its own."""
    paints = sorted({piece['paint'] for piece in about['pieces']})
    groups = {}
    for piece in about['pieces']:
        part, paint = piece['part'], piece['paint']
        at, normal, uv = (arrays[f"{piece['key']}_{what}"] for what in ('at', 'n', 'uv'))
        tone = arrays[piece['key'] + '_tone'] if piece['key'] + '_tone' in arrays else np.full(len(at), 128)
        # Blender has z up, the page has y up.
        at = np.stack([at[:, 0], at[:, 2], -at[:, 1]], axis=1)
        normal = np.stack([normal[:, 0], normal[:, 2], -normal[:, 1]], axis=1)
        named = np.stack([np.full(len(at), paints.index(paint)), tone], axis=1).astype(np.uint8)
        corners = {'at': at, 'normal': normal, 'uv': uv, 'paint': named}
        if part.startswith(('motel', 'pot')) and not paint.startswith(('shade', 'curtain')):
            across = at[:, 0].reshape(-1, 3)
            place = np.digitize(across.mean(axis=1), CUTS) + 1
            place[np.ptp(across, axis=1) > LONG] = 0
            for number in np.unique(place):
                chosen = np.repeat(place == number, 3)
                groups.setdefault(f'still{number}', []).append({k: v[chosen] for k, v in corners.items()})
        elif part.startswith(('door', 'coins', 'move')):
            groups.setdefault(part, []).append(corners)
        else:
            groups.setdefault(f'{part}|{paint}', []).append(corners)
    whole = {name: {k: np.concatenate([p[k] for p in pieces]) for k in pieces[0]} for name, pieces in groups.items()}
    return whole, paints


def words(values):
    """The low bytes first, then the high ones. That packs better."""
    values = values.astype(np.uint16)
    return (values & 255).astype(np.uint8).tobytes() + (values >> 8).astype(np.uint8).tobytes()


def steps(values):
    """Only the way from each number to the next. Small ones pack well, also below zero."""
    way = np.diff(values.astype(np.int32), prepend=0).astype(np.int16).astype(np.int32)
    return words((way << 1) ^ (way >> 15))


def pack_mesh(name, corners):
    at, uv = corners['at'], corners['uv']
    low = at.min(axis=0)
    step = max(float(np.ptp(at, axis=0).max()) / 65535, STEP)
    lit = bool(np.any(uv))
    row = np.zeros(len(at), dtype=[('p', '<u2', 3), ('n', 'i1', 3), ('t', '<u2', 2), ('c', 'u1', 2)])
    row['p'] = np.round((at - low) / step)
    row['n'] = np.clip(np.round(corners['normal'] * 127), -127, 127)
    if lit:
        row['t'] = np.round(np.clip(uv, 0, 1) * 65535)
        row['c'] = corners['paint']
    unique, index = np.unique(row, return_inverse=True)
    index = index.ravel()
    # The vertices come in the order in which they are used.
    first = np.full(len(unique), len(index), dtype=np.int64)
    np.minimum.at(first, index, np.arange(len(index)))
    order = np.argsort(first)
    rank = np.empty_like(order)
    rank[order] = np.arange(len(order))
    unique, index = unique[order], rank[index]
    assert len(unique) < 65536, f'{name} is too large: {len(unique)}'
    # 0 stands for a new vertex, everything else for one that was used so many vertices ago.
    known = np.concatenate([[0], np.maximum.accumulate(index)[:-1] + 1])
    blob = words(known - index)
    for i in range(3):
        blob += steps(unique['p'][:, i])
    for i in range(3):
        blob += unique['n'][:, i].tobytes()
    if lit:
        for i in range(2):
            blob += steps(unique['t'][:, i])
        for i in range(2):
            blob += unique['c'][:, i].tobytes()
    about = {
        'name': name,
        'at': [round(float(v), 5) for v in low],
        'step': step,
        'vertices': len(unique),
        'corners': len(index),
        'lit': lit,
    }
    return about, blob


def pack_geometry(folder):
    about = json.loads((folder / 'geometry.json').read_text())
    groups, paints = sort_out(about, np.load(folder / 'geometry.npz'))
    meshes, blob = [], b''
    for name in sorted(groups):
        told, data = pack_mesh(name, groups[name])
        meshes.append(told)
        blob += data
    text = json.dumps({'paints': paints, 'meshes': meshes}, separators=(',', ':')).encode()
    target = OUT / 'motel.shape.gz'
    target.write_bytes(gzip.compress(struct.pack('<I', len(text)) + text + blob, 9, mtime=0))
    corners = sum(mesh['corners'] for mesh in meshes)
    print(f'geometry {len(meshes)} meshes, {corners // 3} triangles, packed {target.stat().st_size / 1024:.0f} KB')
    return about


def main():
    folder = Path(sys.argv[1])
    OUT.mkdir(parents=True, exist_ok=True)
    about = pack_geometry(folder)
    if '--shape' in sys.argv:
        return
    scales = pack_light(folder)
    told = {'white': scales, 'ground': about['ground'], 'paints': about['paints']}
    (OUT / 'scene.json').write_text(json.dumps(told, separators=(',', ':')) + '\n')


if __name__ == '__main__':
    main()
