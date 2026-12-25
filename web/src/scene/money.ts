/**
 * Coins that fall. Blender worked out how each of them flies, bounces and rolls, see
 * web/scene/coins.py. Here they only follow their paths.
 */

import * as THREE from 'three';
import { fetchPacked, reader } from './model.ts';
import { clamp } from './motion.ts';
import { prop } from './props.ts';
import type { Switches } from './paint.ts';

/** Into the pot in a window, out of a door, and out of the machine. */
export type Fall = 'pour' | 'spill' | 'mints';

interface About {
  fps: number;
  /** The smallest step between two places, in metres. */
  step: number;
  falls: Record<Fall, { discs: number; frames: number; radius: number; thick: number }>;
}

/** What the coins are made of, wherever they are. */
export const gold = (switches: Switches) => prop(switches, '#e2992b', 0.28, 0.74);

/** Blender has z up, the page has y up. */
const COLUMNS = [0, 2, 1] as const;
const SIDES = [1, 1, -1] as const;

export class Money {
  readonly #about: About;
  readonly #paths = new Map<Fall, Int16Array>();
  readonly #switches: Switches;

  static async load(url: string, switches: Switches): Promise<Money> {
    return new Money(await fetchPacked(url), switches);
  }

  private constructor(bytes: Uint8Array, switches: Switches) {
    this.#switches = switches;
    const { about, steps } = reader<About>(bytes);
    this.#about = about;
    for (const [fall, { discs, frames }] of Object.entries(about.falls)) {
      this.#paths.set(fall as Fall, new Int16Array(steps(6 * discs * frames).buffer));
    }
  }

  /** One coin, before there are any paths. */
  static sample(switches: Switches): THREE.InstancedMesh {
    const coin = new THREE.InstancedMesh(disc(0.05, 0.01), gold(switches), 1);
    coin.setMatrixAt(0, new THREE.Matrix4());
    return coin;
  }

  /** How long a fall takes until everything lies still. */
  seconds(fall: Fall): number {
    return (this.#about.falls[fall].frames - 1) / this.#about.fps;
  }

  /** All coins of one fall. `at` says where each of them is after so many seconds. */
  make(fall: Fall): { coins: THREE.InstancedMesh; at: (seconds: number) => void } {
    const { step, fps } = this.#about;
    const { discs, frames, radius, thick } = this.#about.falls[fall];
    const path = this.#paths.get(fall)!;
    const paint = fall === 'mints' ? prop(this.#switches, '#8fd4ba', 0.3, 0) : gold(this.#switches);
    const coins = new THREE.InstancedMesh(disc(radius, thick), paint, discs);
    // They lie far from where the first of them was.
    coins.frustumCulled = false;
    const value = (column: number, coin: number, frame: number) =>
      path[(column * discs + coin) * frames + frame]!;
    const [place, axis, turn] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion()];
    const [one, none] = [new THREE.Vector3(1, 1, 1), new THREE.Vector3(0, 0, 0)];
    const matrix = new THREE.Matrix4();
    const at = (seconds: number) => {
      const now = clamp(seconds * fps, 0, frames - 1);
      const frame = Math.min(Math.floor(now), frames - 2);
      const part = now - frame;
      for (let i = 0; i < discs; i++) {
        const mixed = (column: number) => {
          const [a, b] = [value(column, i, frame), value(column, i, frame + 1)];
          return a + (b - a) * part;
        };
        // Before its time a coin is deep in the ground.
        const waits = value(2, i, frame) * step < -8;
        COLUMNS.forEach((column, c) => {
          place.setComponent(c, SIDES[c]! * step * mixed(column));
          axis.setComponent(c, SIDES[c]! * mixed(column + 3));
        });
        turn.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, axis.normalize());
        coins.setMatrixAt(i, matrix.compose(place, turn, waits ? none : one));
      }
      coins.instanceMatrix.needsUpdate = true;
    };
    at(0);
    return { coins, at };
  }
}

/** A coin with a rim, lying flat. Points close to each other keep its edges sharp. */
function disc(radius: number, thick: number): THREE.BufferGeometry {
  const half = thick / 2;
  const face = half * 0.55;
  const side = [
    [0, face],
    [0.77, face],
    [0.785, face],
    [0.835, half],
    [0.85, half],
    [0.945, half],
    [0.96, half],
    [1, half * 0.6],
    [1, half * 0.5],
  ] as const;
  const front = side.map(([far, high]) => new THREE.Vector2(far * radius, high));
  const back = side.map(([far, high]) => new THREE.Vector2(far * radius, -high));
  return new THREE.LatheGeometry([...back, ...front.reverse()], 22);
}
