/** Everything that is seen and moves. The story says what happened, this shows it. */

import * as THREE from 'three';
import { Board } from './scene/board.ts';
import { type Motel, NUMBERS, type Number, loadMotel } from './scene/motel.ts';
import { Player, clamp, easeOut, flicker, mix, smooth } from './scene/motion.ts';
import { type Look, makeBell, makeThing } from './scene/props.ts';
import { Rail } from './scene/rail.ts';
import { Shade } from './scene/shade.ts';
import { Stage, type View } from './scene/stage.ts';
import { type Headline, Wires } from './scene/wires.ts';
import type { Sound } from './sound.ts';
import { STOPS, type Stop } from './walk.ts';

const HEADLINES: Record<Stop, Headline> = {
  sign: {
    wide: ['YOU THREW AWAY', 'THE MASTER KEY.', 'WHO ELSE HAS ONE?'],
    narrow: ['YOU THREW AWAY', 'THE MASTER KEY.', 'WHO ELSE', 'HAS ONE?'],
  },
  office: { wide: ['CHECK IN. GET TWO TOKENS.'], narrow: ['CHECK IN.', 'GET TWO TOKENS.'] },
  '101': { wide: ['LOCKED BY THE BOOK.'], narrow: ['LOCKED', 'BY THE BOOK.'] },
  '102': {
    wide: ['CHANGE THE LOCK. MELT THE KEY.'],
    narrow: ['CHANGE THE LOCK.', 'MELT THE KEY.'],
  },
  '103': { wide: ['WHO HAS A KEY TO YOUR TOKEN?'], narrow: ['WHO HAS A KEY', 'TO YOUR TOKEN?'] },
  road: { wide: ['LEAVE THE KEY IN THE DOOR.'], narrow: ['LEAVE THE KEY', 'IN THE DOOR.'] },
};

const BOARD = ['TOKENS LOCKED', 'WHILE YOU WAIT', 'CASH IN EVERY ROOM', 'FREE TO BURGLARS'];

/** It gets darker on the way. */
const NIGHT: Record<Stop, number> = {
  sign: 0,
  office: 0.12,
  '101': 0.26,
  '102': 0.38,
  '103': 0.46,
  road: 0.5,
};

const WIDE: Record<Stop, View> = {
  sign: { x: -4.2, high: 14, bottom: -3.6 },
  office: { x: -2.2, high: 8.4, bottom: -2.6 },
  '101': { x: 3.6, high: 8.4, bottom: -2.6 },
  '102': { x: 8.9, high: 8.4, bottom: -2.6 },
  '103': { x: 14.9, high: 8.4, bottom: -2.6 },
  road: { x: 25.4, high: 10, bottom: -2.6 },
};
const NARROW: Record<Stop, View> = {
  sign: { x: -9.9, high: 19, bottom: -5.3 },
  office: { x: -3.1, high: 13.2, bottom: -5.6 },
  '101': { x: 3.5, high: 13.2, bottom: -5.6 },
  '102': { x: 8.6, high: 13.2, bottom: -5.6 },
  '103': { x: 14.8, high: 13.2, bottom: -5.6 },
  road: { x: 25.4, high: 22, bottom: -9.6 },
};
/** Stops with words on the right side too. */
const SHADE: Partial<Record<Stop, number>> = { '103': 0.62, road: 0.85 };

/** The billboard: from left to right, from bottom to top, and how far back. */
const POSTER = { x0: 20.72, x1: 30.08, z0: 1.47, z1: 5.33, y: 1.1 };
/** The hooks behind the counter. */
const HOOKS = Array.from({ length: 18 }, (_, i) => ({
  x: -3.95 + (i % 6) * 0.276,
  z: 2.212 - Math.floor(i / 6) * 0.28,
}));
const CLOCK = { x: -1.4, z: 2.35, y: 2.945 };

export interface Result {
  works: boolean;
  potTaken: boolean;
}

export class Scenery {
  readonly stage: Stage;
  readonly #motel: Motel;
  readonly #player = new Player();
  readonly #rail: Rail;
  readonly #board: Board;
  readonly #wires: Record<Stop, Wires>;
  readonly #shades: Record<Stop, { shade: Shade; lot: number }>;
  readonly #sound: Sound;
  #calm = false;
  readonly #bell: ReturnType<typeof makeBell> & { box: HTMLElement; swing: number };
  readonly #hands: { hour: THREE.Object3D; minute: THREE.Object3D };
  #views = WIDE;
  #keys = 0;
  #hum = 0;

  static async open(
    canvas: HTMLCanvasElement,
    sound: Sound,
    calm: boolean,
    progress: (part: number) => void,
  ) {
    const fonts = ['League Gothic', 'Dudkey Engraved', 'Dudkey Engraved Wide'];
    const phone = matchMedia('(pointer: coarse)').matches;
    const [motel] = await Promise.all([
      loadMotel(`${import.meta.env.BASE_URL}scene/`, phone, progress),
      ...fonts.map((name) => document.fonts.load(`20px "${name}"`)),
    ]);
    return new Scenery(canvas, motel, sound, calm);
  }

  private constructor(canvas: HTMLCanvasElement, motel: Motel, sound: Sound, calm: boolean) {
    this.#motel = motel;
    this.#sound = sound;
    this.stage = new Stage(canvas, motel);
    this.stage.exposure = 1.5;
    this.#rail = new Rail(this.stage, this.#player);
    this.#board = new Board(motel);
    const each = <T>(make: (stop: Stop) => T) =>
      Object.fromEntries(STOPS.map((stop) => [stop, make(stop)])) as Record<Stop, T>;
    this.#wires = each((stop) => new Wires(this.stage, HEADLINES[stop]));
    this.#shades = each((stop) => ({ shade: new Shade(this.stage, SHADE[stop] ?? 0), lot: 0 }));
    for (const number of NUMBERS) this.#sign('no', number, 0);
    motel.coins['102'].visible = false;
    this.#sign('name', undefined, 0);
    this.#board.say([], true);
    this.calm = calm;

    const box = document.getElementById('bell')!;
    this.#bell = { ...makeBell(motel.switches), box, swing: 0 };
    this.#bell.group.rotation.x = 0.24;
    this.stage.overlay.add(this.#bell.group);
    this.#hands = this.#makeClock();
    addEventListener('pointermove', ({ clientX, clientY, movementX }) => {
      for (const stop of STOPS) this.#wires[stop].brush(clientX, clientY, movementX);
    });
  }

  /** Everything stands still, for eyes or computers that cannot follow. */
  set calm(calm: boolean) {
    this.#calm = calm;
    for (const thing of [this.#player, this.#rail, ...Object.values(this.#wires)])
      thing.calm = calm;
    if (calm) this.#board.say(BOARD, true);
  }

  /** The curtain goes up. */
  async start(): Promise<void> {
    this.#board.say(BOARD);
    this.#board.move(1);
    await this.#player.play(1.5, (t) => this.#sign('name', undefined, flicker(t)));
  }

  // ---- What the story asks for ----

  hang(id: string, look: Look, button: HTMLElement): void {
    this.#rail.rod(button.parentElement!);
    this.#rail.hang(id, look, button);
  }

  take(id: string): void {
    this.#rail.take(id);
  }

  ring(): void {
    this.#sound.ding();
    this.#bell.swing = 1;
  }

  /** One more key on the board behind the counter. */
  addKey(): void {
    const hook = HOOKS[this.#keys++];
    if (!hook) return;
    const teeth = crypto.getRandomValues(new Uint8Array(32));
    const { group } = makeThing({ kind: 'key', teeth }, this.#motel.switches);
    group.position.set(hook.x, hook.z, -2.9);
    this.#motel.scene.add(group);
    void this.#player.play(0.7, (t) => {
      group.scale.setScalar(0.235 * easeOut(clamp(t * 2)));
      group.rotation.z = 0.9 * Math.sin(t * 22) * (1 - t);
    });
  }

  /** Takes a thing to a door, waits for the ledger, and shows what it said. */
  async tryOn<T extends Result>(
    number: Number,
    id: string,
    count: number,
    answer: Promise<T>,
  ): Promise<T> {
    // Nobody waits for it before the key has arrived.
    answer.catch(() => {});
    await this.#rail.reach(id, number);
    this.#sound.insert();
    this.#rail.rattle(id, number);
    let result: T;
    try {
      result = await answer;
    } catch (error) {
      await this.#rail.back(id);
      throw error;
    }
    if (result.works) {
      await this.#letIn(number, id, result.potTaken);
    } else {
      this.#sound.stuck();
      setTimeout(() => this.#sound.fall(), this.#calm ? 0 : 620);
      await this.#rail.drop(id, number, count);
    }
    return result;
  }

  async #letIn(number: Number, id: string, potTaken: boolean): Promise<void> {
    const { doors, switches, coins } = this.#motel;
    const room = NUMBERS.indexOf(number);
    const machine = id.endsWith('coin');
    this.#sound.turn();
    this.#shakeWires(0.5);
    await this.#rail.open(id, number);
    const swing = (t: number) => {
      if (!machine) doors[number].rotation.y = 1.25 * t;
      switches.uRooms.value.setComponent(room, 1 + 1.3 * t);
    };
    await this.#player.play(0.9, (t) => swing(easeOut(t)));
    if (potTaken) {
      this.#sound.coins(22);
      void this.#player.play(1.1, (t) => coins[number].scale.setScalar(Math.max(0.001, 1 - t)));
      await this.#rail.pay(number, id);
      coins[number].visible = false;
    }
    await this.#rail.back(id);
    void this.#player.play(1.4, (t) => swing(1 - smooth(t)));
  }

  /** The locksmith works on a door. */
  work(number: Number): void {
    this.#sound.turn();
    this.#shakeWires(0.4);
    const door = this.#motel.doors[number];
    void this.#player.play(0.7, (t) => {
      door.rotation.y = 0.05 * Math.sin(t * 30) * (1 - t);
    });
  }

  /** The last key turns itself off. */
  melt(number: Number, look: Look): Promise<void> {
    return this.#rail.melt(number, look, () => this.#sound.turn());
  }

  /** Money goes into the pot in the window. */
  fill(number: Number): void {
    const heap = this.#motel.coins[number];
    heap.visible = true;
    this.#sound.coins(16);
    void this.#player.play(1.2, (t) => {
      // The heap grows from the bottom of the pot, which is not at the origin.
      const s = Math.max(0.001, easeOut(t));
      heap.scale.set(1, s, 1);
      heap.position.y = (1 - s) * 1.0;
    });
  }

  /** NO VACANCY, or room for one more. */
  full(number: Number, full: boolean): void {
    const now = this.#motel.neon.no[number].uniforms.uOn!.value as number;
    if (now > 0.5 === full) return;
    if (full) this.#sound.buzz();
    void this.#player.play(full ? 1.3 : 0.2, (t) =>
      this.#sign('no', number, full ? flicker(t) : 1 - t),
    );
  }

  // ---- Frames ----

  arrive(stop: Stop): void {
    for (const each of STOPS) this.#wires[each].hang(each === stop);
  }

  /** The page has a new size. */
  resize(width: number, height: number, ratio: number): void {
    const { stage } = this;
    const { view: here } = stage;
    stage.resize(width, height, ratio);
    const aspect = width / height;
    const narrow = aspect < 1;
    this.#views = narrow ? NARROW : WIDE;
    // The road sign is on the left of the first picture, whatever the shape of the page.
    WIDE.sign.x = Math.min(-3.7, -14.6 + (WIDE.sign.high * aspect) / 2);
    for (const stop of STOPS) {
      const view = (stage.view = this.#views[stop]);
      const wide = view.high * aspect;
      const top = view.bottom + view.high;
      const style = document.getElementById(`stop-${stop}`)!.style;
      const kerb = stage.toPage(0, 0, -2.1).y;
      const lot = (this.#shades[stop].lot = Math.round(height - kerb));
      style.setProperty('--lot', `${lot}px`);
      style.setProperty('--roof', `${Math.round(stage.toPage(0, 4.15, -1.7).y)}px`);
      if (narrow) {
        const plate =
          (document.querySelector<HTMLElement>('.plate')!.offsetHeight * view.high) / height;
        const low = { sign: 9.1, office: 4.95, '101': 5.4, '102': 5.4, '103': 4.5, road: 6.2 }[
          stop
        ];
        this.#wires[stop].fit(view.x, wide * 0.9, top - plate * 1.15, low, true);
      } else if (stop === 'sign') {
        const right = view.x + wide / 2 - 0.9;
        this.#wires.sign.fit((right - 6.1) / 2, right + 6.1, top - 0.35, 4.45, false);
      } else {
        // Between the floor plan and the numbers. In the office, right of the stone pier.
        const metres = wide / width;
        const plan = document.querySelector<HTMLElement>('.plate')!.offsetWidth * 1.2;
        const left = stop === 'office' ? -4.55 : view.x - wide / 2 + plan * metres + 0.4;
        const numbers =
          { sign: 0, office: 0.09, '101': 0.255, '102': 0.255, '103': 0.145, road: 0.27 }[stop] *
          wide;
        // The billboard comes into the picture beside room 103. The words end before it.
        const poster = (stage.toPage(POSTER.x0 - 0.45, 0, POSTER.y).x - width / 2) * metres;
        const right = view.x + Math.min(wide / 2 - numbers, stop === '103' ? poster : Infinity);
        this.#wires[stop].fit(
          (left + right) / 2,
          right - left,
          top - 0.28,
          stop === 'road' ? 6.05 : 4.3,
          false,
        );
      }
    }
    stage.view = here;
  }

  /** One step in time. `at` is where the visitor is, from 0 at the sign to 5 at the road. */
  move(at: number, speed: number, time: number, step: number): void {
    const [here, next] = [STOPS[Math.floor(at)]!, STOPS[Math.ceil(at)]!];
    const [a, b, t] = [this.#views[here], this.#views[next], at % 1];
    this.stage.view = {
      x: mix(a.x, b.x, t),
      high: mix(a.high, b.high, t),
      bottom: mix(a.bottom, b.bottom, t),
    };
    this.#dim(mix(NIGHT[here], NIGHT[next], t));

    this.#player.move(step);
    this.#board.move(step);
    // Walking makes a wind.
    if (Math.abs(speed) > 0.05) {
      this.#rail.shake(-speed * step * 1.6);
      this.#shakeWires(speed * step * 0.5);
    }
    for (const stop of STOPS) this.#wires[stop].move(time, step);
    STOPS.forEach((stop, i) => {
      const { shade, lot } = this.#shades[stop];
      shade.place(i - at, this.stage.width, this.stage.height, lot, this.#views === NARROW);
    });
    this.#rail.move(time, step);
    this.#moveBell(step);
    this.#moveClock();
    this.#moveSigns(time);
  }

  draw(time: number): void {
    this.stage.draw(this.#calm ? 0 : time);
  }

  /** A number for what there is to see. Nothing changed as long as it stays the same. */
  get look(): number {
    let sum = 0;
    const add = (value: number) => (sum = (Math.imul(sum, 31) + Math.round(value * 100)) | 0);
    for (const scene of [this.#motel.scene, this.stage.overlay]) {
      scene.updateMatrixWorld();
      scene.traverseVisible((object) => {
        object.matrixWorld.elements.forEach(add);
        const { material } = object as THREE.Mesh;
        if (!(material instanceof THREE.ShaderMaterial)) return;
        for (const { value } of Object.values(material.uniforms)) {
          if (typeof value === 'number') add(value);
          else if (value?.isColor || value?.isVector3) value.toArray().forEach(add);
        }
      });
    }
    return sum;
  }

  /** Where the billboard is on the page, in CSS pixels. */
  get poster(): { x: number; y: number; width: number; height: number } {
    const low = this.stage.toPage(POSTER.x0, POSTER.z0, POSTER.y);
    const high = this.stage.toPage(POSTER.x1, POSTER.z1, POSTER.y);
    return { x: low.x, y: high.y, width: high.x - low.x, height: low.y - high.y };
  }

  #dim(night: number): void {
    const { switches } = this.#motel;
    this.#motel.night.value = night;
    switches.uDay.value.setRGB(mix(1, 0.2, night), mix(1, 0.27, night), mix(1, 0.4, night));
    switches.uAroundLight.value.setRGB(
      mix(1, 0.3, night),
      mix(1, 0.34, night),
      mix(1, 0.42, night),
    );
  }

  #shakeWires(force: number): void {
    for (const stop of STOPS) this.#wires[stop].shake(force);
  }

  /** A word of neon, and what the wet ground shows of it. */
  #sign(word: 'no' | 'name', number: Number | undefined, on: number): void {
    const { neon, ground } = this.#motel;
    if (word === 'name') {
      neon.name.uniforms.uOn!.value = on;
    } else {
      neon.no[number!].uniforms.uOn!.value = on;
      ground.uniforms.uNo.value.setComponent(NUMBERS.indexOf(number!), on);
    }
  }

  /** Old tubes are never quite still. */
  #moveSigns(time: number): void {
    if (this.#calm) return;
    if (time > this.#hum) this.#hum = time + 4 + Math.random() * 9;
    const left = this.#hum - time;
    const dip = left < 0.22 ? 0.35 + 0.65 * Math.abs(Math.sin(left * 60)) : 1;
    this.#motel.neon.vacancy['103'].uniforms.uOn!.value = dip;
    this.#motel.ground.uniforms.uVacancy.value.z = dip;
  }

  #moveBell(step: number): void {
    const bell = this.#bell;
    const box = bell.box.getBoundingClientRect();
    const name = bell.box.querySelector<HTMLElement>('.name')!.offsetHeight;
    const size = Math.min((box.height - name) / 0.78, box.width / 1.15);
    bell.group.visible = size > 8 && box.right > -100 && box.left < this.stage.width + 100;
    if (!bell.group.visible) return;
    bell.swing = this.#calm ? 0 : bell.swing * Math.exp(-3.2 * step);
    const swing = bell.swing;
    const lift = bell.box.matches(':hover, :focus-visible') ? 1.03 : 1;
    bell.group.scale.setScalar(size * lift);
    bell.group.position.set((box.left + box.right) / 2, -(box.bottom - name - size * 0.13), -100);
    bell.shell.rotation.z = 0.035 * swing * Math.sin(swing * 90);
    bell.button.position.y = -0.055 * Math.max(0, (swing - 0.72) / 0.28);
  }

  #makeClock() {
    const paint = new THREE.MeshBasicMaterial({ color: '#17100c' });
    const [hour, minute] = (
      [
        [0.09, 0.014],
        [0.135, 0.009],
      ] as const
    ).map(([long, wide]) => {
      const shape = new THREE.BoxGeometry(wide, long, 0.004);
      shape.translate(0, long / 2 - 0.02, 0);
      const hand = new THREE.Mesh(shape, paint);
      hand.position.set(CLOCK.x, CLOCK.z, -CLOCK.y);
      this.#motel.scene.add(hand);
      return hand;
    });
    return { hour: hour!, minute: minute! };
  }

  /** The clock in the office shows the time where the visitor is. */
  #moveClock(): void {
    const now = new Date();
    const minutes = now.getMinutes();
    this.#hands.minute.rotation.z = (-minutes / 60) * Math.PI * 2;
    this.#hands.hour.rotation.z = (-(now.getHours() + minutes / 60) / 12) * Math.PI * 2;
  }
}
