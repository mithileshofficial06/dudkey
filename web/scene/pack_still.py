"""Turns what still.py rendered into the pictures that the page of a token loads.

    python -X utf8 web/scene/pack_still.py <folder with raw files>

The room is one picture. The open door and the money are small pieces that go on top of
it. The neon stands on black: the browser adds its light to whatever is below. The wear of
the rubber stamp comes from here too, although nothing had to be rendered for it.
"""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / 'public' / 'token'
PLACES = HERE.parent / 'src' / 'token' / 'still.json'

# How far the light of a tube spreads in the air, in widths of the picture, and how much of it.
GLOW = [(0.004, 0.9), (0.016, 1.3), (0.06, 1.6)]
RED = np.array([1.0, 0.32, 0.2])


def load(folder, name):
    return np.asarray(Image.open(folder / f'{name}.png').convert('RGBA')).astype(np.float32) / 255


def light(shown):
    return np.where(shown <= 0.04045, shown / 12.92, ((shown + 0.055) / 1.055) ** 2.4)


def shown(light):
    light = np.clip(light, 0, 1)
    return np.where(light <= 0.0031308, light * 12.92, 1.055 * light ** (1 / 2.4) - 0.055)


def blur(picture, radius):
    reach = int(radius * 3) + 1
    kernel = np.exp(-(np.arange(-reach, reach + 1) ** 2) / (2 * radius * radius))
    kernel /= kernel.sum()

    def down(rows):
        size = rows.shape[0] + 2 * reach
        mixed = np.fft.rfft(rows, size, axis=0) * np.fft.rfft(kernel, size)[:, None, None]
        return np.fft.irfft(mixed, size, axis=0)[reach : reach + rows.shape[0]]

    return down(down(picture).transpose(1, 0, 2)).transpose(1, 0, 2)


def save(picture, name, **options):
    noise = np.random.default_rng(1).random(picture.shape[:2])[..., None] - 0.5
    noise = noise * (np.arange(picture.shape[2]) < 3)  # Not in the alpha channel.
    file = OUT / f'{name}.webp'
    Image.fromarray(np.clip(picture * 255 + noise + 0.5, 0, 255).astype(np.uint8)).save(
        file, method=6, **options
    )
    print(f'{name:12} {picture.shape[1]}x{picture.shape[0]} {file.stat().st_size / 1024:6.0f} KB')


def piece(folder, name, room, quality):
    """The part of a picture that differs from the empty room, with soft edges."""
    top = load(folder, name)
    high, wide = top.shape[:2]
    differs = (np.abs(top[..., :3] - room).max(axis=2) > 0.03) & (top[..., 3] > 0.99)
    # Single grains of noise do not count.
    solid = blur(differs[..., None].astype(np.float32), 3)[..., 0] > 0.3
    rows, columns = np.flatnonzero(solid.any(axis=1)), np.flatnonzero(solid.any(axis=0))
    edge = wide // 60
    y0, y1 = max(rows[0] - edge, 0), min(rows[-1] + edge, high)
    x0, x1 = max(columns[0] - edge, 0), min(columns[-1] + edge, wide)
    near = np.minimum(1, blur(solid[..., None].astype(np.float32), edge / 2)[..., 0] * 3)
    alpha = np.minimum(near, top[..., 3])
    # An edge of the picture may cut the piece off. Everywhere else it fades out.
    cut = np.dstack([top[..., :3], alpha])[y0:y1, x0:x1]
    save(cut, name, quality=quality)
    share = lambda part, whole: round(100 * part / whole, 3)
    return {
        'left': share(x0, wide),
        'top': share(y0, high),
        'width': share(x1 - x0, wide),
        'height': share(y1 - y0, high),
    }


def wear(size=440):
    """A mask with small holes and thin places, as a rubber stamp leaves them. It has no seam."""
    rng = np.random.default_rng(7)

    def noise(radius):
        steps = np.fft.fftfreq(size)
        smooth = np.exp(-2 * (np.pi * radius) ** 2 * (steps[:, None] ** 2 + steps[None, :] ** 2))
        grain = np.fft.ifft2(np.fft.fft2(rng.standard_normal((size, size))) * smooth).real
        return (grain - grain.mean()) / grain.std()

    ink = np.clip(1.9 + 0.62 * noise(1.1) + 0.55 * noise(26), 0.12, 1)
    black = Image.new('L', (size, size), 0)
    alpha = Image.fromarray((ink * 255).astype(np.uint8))
    mask = Image.merge('RGBA', [black, black, black, alpha])
    mask.save(OUT / 'wear.webp', quality=60, alpha_quality=60, method=6)


def main():
    folder = Path(sys.argv[1])
    OUT.mkdir(parents=True, exist_ok=True)
    PLACES.parent.mkdir(parents=True, exist_ok=True)
    room = load(folder, 'room')[..., :3]
    high, wide = room.shape[:2]
    save(room, 'room', quality=82)
    half = room[: high // 2 * 2, : wide // 2 * 2].reshape(high // 2, 2, wide // 2, 2, 3).mean(axis=(1, 3))
    save(half, 'room-small', quality=80)
    places = {name: piece(folder, name, room, 84) for name in ('money', 'ajar')}
    for name in ('no', 'vacancy'):
        tube = light(load(folder, name)[..., :3])
        glow = sum(blur(tube, wide * radius) * share for radius, share in GLOW)
        save(shown(tube + np.maximum(glow, 0) * RED).astype(np.float32), name, quality=80)
    wear()
    told = {'width': wide, 'height': high, 'pieces': places}
    PLACES.write_text(json.dumps(told, indent=2) + '\n', newline='\n')


main()
