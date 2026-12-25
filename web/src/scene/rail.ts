/**
 * The keys in front of the motel. Each one hangs above a real button of the page
 * and follows it around, so the page decides the layout and the keys come along.
 */

import * as THREE from 'three';
import { ROOM_X } from './motel.ts';
import { type Player, clamp, easeIn, easeOut, mix, smooth } from './motion.ts';
import { type Look, type Thing, makeThing, prop } from './props.ts';
import type { Stage } from './stage.ts';

/** A place at the motel, in metres: along the front, height, depth. */
type Place = { x: number; z: number; y: number };

/** A place on the page, and how large a coin is there, in pixels. */
export interface Spot {
  x: number;
  y: number;
  size: number;
}

interface Pose {
  x: number;
  y: number;
  size: number;
  /** Leans the blade away from the viewer. */
  tilt: number;
  /** Turns the thing around its long axis, as in a lock. */
  turn: number;
  yaw: number;
  roll: number;
}

interface Hung extends Thing {
  look: Look;
  button: HTMLElement;
  /** Nothing hangs there while it is hidden. */
  rail: HTMLElement;
  /** Carries the part that flies. */
  carrier: THREE.Group;
  /** How the key leans on its ring. */
  rest: { position: THREE.Vector3; rotation: THREE.Euler };
  angle: number;
  speed: number;
  lift: number;
  /** Set while the thing is not on its hook. */
  pose?: () => Pose;
}

const keyhole = (number: '101' | '102' | '103'): Place => ({
  x: ROOM_X[number] + 1.294,
  z: 1.055,
  y: 0,
});
const mat = (number: '101' | '102' | '103'): Place => ({
  x: ROOM_X[number] + 0.92,
  z: 0.16,
  y: -0.55,
});
const SLOT: Place = { x: 6.326, z: 1.39, y: 0.12 };

export class Rail {
  readonly #stage: Stage;
  readonly #player: Player;
  readonly #things = new Map<string, Hung>();
  readonly #rods = new Map<HTMLElement, THREE.Mesh>();
  readonly #rodPaint: THREE.ShaderMaterial;
  readonly #coinPaint: THREE.ShaderMaterial;
  calm = false;

  constructor(stage: Stage, player: Player) {
    this.#stage = stage;
    this.#player = player;
    this.#rodPaint = prop(stage.motel.switches, '#c99b4e', 0.25, 1);
    this.#coinPaint = prop(stage.motel.switches, '#e0aa48', 0.25, 1);
  }

  /** Puts a rod where an element of the page is. Things hang from it. */
  rod(element: HTMLElement): void {
    if (this.#rods.has(element)) return;
    const geometry = new THREE.CylinderGeometry(3.2, 3.2, 1, 14);
    geometry.rotateZ(Math.PI / 2);
    const rod = new THREE.Mesh(geometry, this.#rodPaint);
    this.#stage.overlay.add(rod);
    this.#rods.set(element, rod);
  }

  hang(id: string, look: Look, button: HTMLElement, rail: HTMLElement): void {
    this.take(id);
    const thing = makeThing(look, this.#stage.motel.switches);
    const carrier = new THREE.Group();
    carrier.rotation.order = 'YXZ';
    this.#stage.overlay.add(thing.group, carrier);
    const rest = { position: thing.key.position.clone(), rotation: thing.key.rotation.clone() };
    const hung: Hung = {
      ...thing,
      look,
      button,
      rail,
      carrier,
      rest,
      angle: 0.35 * (Math.random() - 0.5) - 0.3,
      speed: 0,
      lift: 0,
    };
    this.#things.set(id, hung);
    button.addEventListener('pointerenter', () => {
      hung.speed += 1.6 * (Math.random() > 0.5 ? 1 : -1);
    });
  }

  take(id: string): void {
    const hung = this.#things.get(id);
    if (!hung) return;
    this.#stage.overlay.remove(hung.group, hung.carrier);
    for (const material of hung.materials) material.dispose();
    this.#things.delete(id);
  }

  /** Everything on the rail swings when the page moves. */
  shake(force: number): void {
    if (this.calm) return;
    for (const hung of this.#things.values()) hung.speed += force * (0.7 + Math.random() * 0.6);
  }

  move(time: number, step: number): void {
    const { height } = this.#stage;
    for (const [element, rod] of this.#rods) {
      const box = element.getBoundingClientRect();
      const [first, last] = [element.firstElementChild, element.lastElementChild];
      rod.visible =
        !element.hidden &&
        first !== null &&
        box.right > -50 &&
        box.left < this.#stage.width + 50 &&
        box.top < height;
      if (!rod.visible) continue;
      // It is as long as the things that hang from it need.
      const from = first!.getBoundingClientRect().left;
      const to = last!.getBoundingClientRect().right;
      rod.position.set((from + to) / 2, -box.top - 5, -260);
      rod.scale.set(to - from + 24, 1, 1);
    }
    for (const hung of this.#things.values()) {
      const wanted = hung.button.matches(':hover, :focus-visible') && !hung.pose ? 1 : 0;
      if (this.calm) {
        Object.assign(hung, { angle: 0, speed: 0, lift: wanted });
      } else {
        const wind = Math.sin(time * 0.9 + hung.button.offsetLeft * 0.01) * 0.12;
        hung.speed += (-hung.angle * 38 + wind) * step;
        hung.speed *= Math.exp(-1.9 * step);
        hung.angle += hung.speed * step;
        hung.lift += (wanted - hung.lift) * Math.min(1, step * 12);
      }
      this.#hold(hung);
    }
  }

  /** Where a thing hangs on the page. */
  #hook({ button, lift, angle }: Hung): Pose {
    const box = button.getBoundingClientRect();
    const name = button.querySelector<HTMLElement>('.name')?.offsetHeight ?? 20;
    const room = box.height - name - 8;
    const size = Math.min(room / 1.24, box.width / 0.66);
    return {
      x: (box.left + box.right) / 2,
      y: -box.top - 5,
      size: size * (1 + 0.05 * lift),
      tilt: 0,
      turn: 0,
      yaw: 0.25 * lift,
      roll: angle,
    };
  }

  #hold(hung: Hung): void {
    const { group, carrier, key } = hung;
    const hook = this.#hook(hung);
    const onPage = hook.x > -200 && hook.x < this.#stage.width + 200 && hook.size > 8;
    group.visible = onPage && !hung.rail.hidden;
    group.position.set(hook.x, hook.y, 0);
    group.scale.setScalar(Math.max(hook.size, 0.001));
    group.rotation.set(0, hook.yaw, hook.roll);
    if (!hung.pose) {
      if (key.parent !== group) {
        group.add(key);
        key.position.copy(hung.rest.position);
        key.rotation.copy(hung.rest.rotation);
      }
      return;
    }
    if (key.parent !== carrier) {
      carrier.add(key);
      key.position.set(0, 0, 0);
      key.rotation.set(0, 0, 0);
    }
    const pose = hung.pose();
    carrier.position.set(pose.x, pose.y, 300);
    carrier.scale.setScalar(Math.max(pose.size, 0.001));
    carrier.rotation.set(pose.tilt, pose.yaw, pose.roll);
    key.rotation.y = pose.turn;
  }

  /** A thing at a place of the motel. It stays there when the camera moves. */
  #at(place: Place, size: number, rest: Partial<Pose>, end = 0): Pose {
    const { x, y, scale } = this.#stage.toPage(place.x, place.z, place.y);
    const pose = { x, y: -y, size: size * scale, tilt: 0, turn: 0, yaw: 0, roll: 0, ...rest };
    if (end) {
      // The tip of the blade is at the place, not the bow.
      const { tilt, yaw } = pose;
      pose.y += Math.cos(tilt) * end * pose.size;
      pose.x += Math.sin(yaw) * Math.sin(tilt) * end * pose.size;
    }
    return pose;
  }

  static #between(a: Pose, b: Pose, t: number, arch: number): Pose {
    const s = smooth(t);
    const pose = {} as Pose;
    for (const key of Object.keys(a) as (keyof Pose)[]) pose[key] = mix(a[key], b[key], s);
    pose.y += Math.sin(Math.PI * t) * arch;
    return pose;
  }

  async #fly(
    hung: Hung,
    from: () => Pose,
    to: () => Pose,
    seconds: number,
    arch = 60,
  ): Promise<void> {
    await this.#player.play(seconds, (t) => {
      hung.pose = () => Rail.#between(from(), to(), t, arch);
    });
    hung.pose = to;
  }

  /** Takes a thing to the door. Resolves when it is in the lock. */
  async reach(id: string, number: '101' | '102' | '103'): Promise<void> {
    const hung = this.#things.get(id);
    if (!hung) return;
    const from = hung.pose ?? (() => this.#hook(hung));
    if (hung.look.kind === 'coin') {
      const slot = () => this.#at(SLOT, 0.5, { yaw: 1.25 }, 0.3);
      await this.#fly(hung, from, slot, 0.95, 120);
      await this.#player.play(0.35, (t) => {
        hung.pose = () => ({ ...slot(), size: slot().size * (1 - 0.92 * easeIn(t)) });
      });
    } else if (hung.look.kind === 'letter') {
      const under: Place = { x: ROOM_X[number] + 0.92, z: 0.2, y: -0.2 };
      await this.#fly(hung, from, () => this.#at(under, 0.75, { tilt: -1.25 }), 0.95, 90);
      await this.#player.play(0.4, (t) => {
        hung.pose = () => ({
          ...this.#at(under, 0.75, { tilt: -1.25 }),
          size: this.#at(under, 0.75, {}).size * (1 - 0.6 * smooth(t)),
        });
      });
    } else {
      const lock = keyhole(number);
      await this.#fly(
        hung,
        from,
        () => this.#at(lock, 0.62, { tilt: 0.62, yaw: 0.5 }, 1.15),
        0.95,
        90,
      );
      await this.#player.play(0.22, (t) => {
        hung.pose = () =>
          this.#at(
            lock,
            0.62,
            { tilt: mix(0.62, 1.02, easeIn(t)), yaw: 0.5 },
            mix(1.15, 0.92, easeIn(t)),
          );
      });
    }
  }

  /** The key rattles while the network thinks. */
  rattle(id: string, number: '101' | '102' | '103'): void {
    const hung = this.#things.get(id);
    if (!hung || hung.look.kind !== 'key' || this.calm) return;
    const start = performance.now();
    hung.pose = () => {
      const t = (performance.now() - start) / 1000;
      const busy = Math.max(0, Math.sin(t * 5.2)) ** 3;
      return this.#at(
        keyhole(number),
        0.62,
        { tilt: 1.02, yaw: 0.5, turn: 0.32 * Math.sin(t * 34) * busy },
        0.92,
      );
    };
  }

  /** A dud. It comes out of the lock and falls on the mat. */
  async drop(id: string, number: '101' | '102' | '103', count: number): Promise<void> {
    const hung = this.#things.get(id);
    if (!hung) return;
    const place = mat(number);
    const spread = ((count * 0.37) % 1) - 0.5;
    const down: Place = { x: place.x + spread * 0.62, z: place.z, y: place.y - (count % 3) * 0.16 };
    if (hung.look.kind === 'coin') {
      // The machine gives it back.
      const tray: Place = { x: 5.95, z: 0.42, y: 0.1 };
      const at = () => this.#at(tray, 0.34, { tilt: -0.3, roll: 0.4 });
      await this.#player.play(0.5, (t) => {
        hung.pose = () => ({ ...at(), size: at().size * easeOut(t) });
      });
      hung.pose = at;
      return;
    }
    const letter = hung.look.kind === 'letter';
    const start = letter
      ? () => this.#at({ x: place.x, z: 0.2, y: -0.2 }, 0.3, { tilt: -1.25 })
      : () => this.#at(keyhole(number), 0.62, { tilt: 1.02, yaw: 0.5 }, 0.92);
    const flat = () =>
      this.#at(down, letter ? 0.56 : 0.55, {
        tilt: -1.4,
        roll: spread * 3.4 + 0.9 * (count % 2 ? 1 : -1),
        yaw: 0,
      });
    if (!letter) {
      await this.#player.play(0.3, (t) => {
        hung.pose = () => ({ ...start(), turn: 0.5 * Math.sin(t * 28) * (1 - t) });
      });
    }
    await this.#player.play(letter ? 0.5 : 0.62, (t) => {
      hung.pose = () => {
        const pose = Rail.#between(start(), flat(), t, 0);
        // It jumps out, falls and bounces once.
        const fall =
          t < 0.72 ? 1 - (t / 0.72) ** 2 : 0.09 * Math.sin(((t - 0.72) / 0.28) * Math.PI);
        pose.y =
          mix(flat().y, start().y, fall) + (letter ? 0 : Math.sin(Math.PI * clamp(t * 1.6)) * 14);
        return pose;
      };
    });
    hung.pose = flat;
  }

  /** It opened the door. The key turns all the way, and comes back. */
  async open(id: string, number: '101' | '102' | '103'): Promise<void> {
    const hung = this.#things.get(id);
    if (!hung) return;
    if (hung.look.kind === 'key') {
      await this.#player.play(0.45, (t) => {
        hung.pose = () =>
          this.#at(keyhole(number), 0.62, { tilt: 1.02, yaw: 0.5, turn: 1.5 * smooth(t) }, 0.92);
      });
    }
  }

  async back(id: string): Promise<void> {
    const hung = this.#things.get(id);
    if (!hung?.pose) return;
    await this.#fly(hung, hung.pose, () => this.#hook(hung), 0.8, 80);
    delete hung.pose;
    hung.speed += 2.4;
  }

  /** The last key turns once more, glows, and drips out of the lock. */
  async melt(number: '101' | '102' | '103', look: Look, landed: () => void): Promise<void> {
    if (this.calm) return landed();
    const { overlay, motel, width, height } = this.#stage;
    const { key, materials } = makeThing({ ...look, fob: undefined }, motel.switches);
    const carrier = new THREE.Group();
    carrier.rotation.order = 'YXZ';
    carrier.add(key);
    key.position.set(0, 0, 0);
    key.rotation.set(0, 0, 0);
    overlay.add(carrier);
    const hold = (pose: Pose, sag = 0) => {
      carrier.position.set(pose.x, pose.y - sag * pose.size * 0.35, 300);
      carrier.scale.set(
        pose.size * (1 - 0.75 * sag),
        pose.size * (1 + 0.5 * sag) * (1 - sag ** 4),
        pose.size,
      );
      carrier.rotation.set(pose.tilt, pose.yaw, pose.roll);
      key.rotation.y = pose.turn;
    };
    const heat = (hot: number) => {
      for (const { uniforms } of materials) uniforms.uHot!.value = hot;
    };
    const lock = keyhole(number);
    const inLock = (turn: number) => this.#at(lock, 0.62, { tilt: 1.02, yaw: 0.5, turn }, 0.92);
    const from: Pose = {
      x: width * 0.68,
      y: -height * 0.8,
      size: height * 0.2,
      tilt: 0,
      turn: 0,
      yaw: 0,
      roll: 0.4,
    };
    await this.#player.play(1, (t) => hold(Rail.#between(from, inLock(0), t, 80)));
    landed();
    await this.#player.play(0.5, (t) => hold(inLock(1.5 * smooth(t))));
    await this.#player.play(0.9, (t) => {
      hold(inLock(1.5));
      heat(smooth(t));
    });
    const drops = Array.from({ length: 9 }, (_, i) => this.#drip(lock, i * 0.14));
    await this.#player.play(1.3, (t) => hold(inLock(1.5), smooth(t)));
    overlay.remove(carrier);
    for (const material of materials) material.dispose();
    await Promise.all(drops);
  }

  /** Molten metal falls to the floor, and goes dark there. */
  async #drip(from: Place, after: number): Promise<void> {
    const metal = prop(this.#stage.motel.switches, '#59636b', 0.3, 1);
    const drop = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), metal);
    drop.visible = false;
    this.#stage.overlay.add(drop);
    await this.#player.wait(after);
    drop.visible = true;
    const aside = (Math.random() - 0.5) * 0.34;
    const put = (height: number, wide: number, flat: number, hot: number) => {
      const { x, y, scale } = this.#stage.toPage(
        from.x + aside * (1 - height),
        0.15 + height * (from.z - 0.15),
        -0.25,
      );
      drop.position.set(x, -y, 290);
      drop.scale.set(wide * scale, wide * flat * scale, wide * scale);
      metal.uniforms.uHot!.value = hot;
    };
    const wide = 0.018 + Math.random() * 0.016;
    await this.#player.play(0.48, (t) => put(1 - t * t, wide, 1 + t, 1));
    await this.#player.play(1.6, (t) =>
      put(0, wide * (1.5 + 0.4 * easeOut(t)), 0.35, 1 - easeOut(t)),
    );
    this.#stage.overlay.remove(drop);
    drop.geometry.dispose();
    metal.dispose();
  }

  /** Coins fly from one place of the page to another. */
  async toss(from: () => Spot, to: () => Spot, count: number): Promise<void> {
    if (this.calm) return;
    const geometry = new THREE.CylinderGeometry(1, 1, 0.16, 22);
    geometry.rotateX(Math.PI / 2);
    const all = Array.from({ length: count }, async (_, i) => {
      const coin = new THREE.Mesh(geometry, this.#coinPaint);
      coin.visible = false;
      this.#stage.overlay.add(coin);
      const [spin, high] = [5 + Math.random() * 5, 0.12 + Math.random() * 0.07];
      await this.#player.wait(i * 0.09);
      coin.visible = true;
      await this.#player.play(0.8, (t) => {
        const [a, b] = [from(), to()];
        const up = Math.sin(Math.PI * t) * high * this.#stage.height;
        coin.position.set(mix(a.x, b.x, t), -mix(a.y, b.y, t) + up, 500);
        coin.scale.setScalar(mix(a.size, b.size, t));
        coin.rotation.set(t * spin, t * spin * 0.7, 0);
      });
      this.#stage.overlay.remove(coin);
    });
    await Promise.all(all);
    geometry.dispose();
  }

  /** The money in the pot goes to whoever holds this thing. */
  async pay(number: '101' | '102' | '103', id: string): Promise<void> {
    const hung = this.#things.get(id);
    if (!hung || this.calm) return;
    const from: Place = { x: ROOM_X[number] + 2.98, z: 1.2, y: 0.3 };
    const geometry = new THREE.CylinderGeometry(1, 1, 0.16, 22);
    geometry.rotateX(Math.PI / 2);
    const all = Array.from({ length: 22 }, async (_, i) => {
      const coin = new THREE.Mesh(geometry, this.#coinPaint);
      coin.visible = false;
      this.#stage.overlay.add(coin);
      const [spin, high, aside] = [
        4 + Math.random() * 6,
        130 + Math.random() * 130,
        (Math.random() - 0.5) * 60,
      ];
      await this.#player.wait(i * 0.045);
      coin.visible = true;
      await this.#player.play(0.95, (t) => {
        const a = this.#stage.toPage(from.x, from.z, from.y);
        const b = this.#hook(hung);
        coin.position.set(
          mix(a.x, b.x + aside * 0.4, t) + aside * Math.sin(Math.PI * t),
          mix(-a.y, b.y - b.size * 0.6, t * t) + Math.sin(Math.PI * t) * high,
          500,
        );
        coin.scale.setScalar(mix(0.036 * a.scale, 0.1 * b.size, t));
        coin.rotation.set(t * spin, t * spin * 0.7, 0);
      });
      this.#stage.overlay.remove(coin);
    });
    await Promise.all(all);
    geometry.dispose();
    hung.speed += 3;
  }
}
