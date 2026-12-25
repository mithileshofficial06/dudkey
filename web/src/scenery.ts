/** Everything that is seen and moves. The story says what happened, this shows it. */

import * as THREE from 'three';
import { Board } from './scene/board.ts';
import { type Motel, NUMBERS, type Number, ROOM_X, loadMotel } from './scene/motel.ts';
import { Player, clamp, easeOut, flicker, mix, smooth } from './scene/motion.ts';
import { type Look, makeBell, makeThing } from './scene/props.ts';
import { Rail } from './scene/rail.ts';
import { Stage, type View } from './scene/stage.ts';
import { type Headline, Wires } from './scene/wires.ts';
import { change, el } from './parts.ts';
import type { Sound } from './sound.ts';
import { STOPS, type Stop } from './walk.ts';

const HEADLINES: Record<Stop, Headline> = {
  sign: {
    wide: ['NO MORE', 'WILL EVER BE MADE.', 'SAYS WHO?'],
    narrow: ['NO MORE', 'WILL EVER BE MADE.', 'SAYS WHO?'],
  },
  office: { wide: ['CHECK IN. GET TWO TOKENS.'], narrow: ['CHECK IN.', 'GET TWO TOKENS.'] },
  '101': { wide: ['LOCKED BY THE BOOK.'], narrow: ['LOCKED BY THE BOOK.'] },
  '102': {
    wide: ['CHANGE THE LOCK. MELT THE KEY.'],
    narrow: ['CHANGE THE LOCK.', 'MELT THE KEY.'],
  },
  '103': { wide: ['WHO HAS A KEY TO YOUR TOKEN?'], narrow: ['WHO HAS A KEY', 'TO YOUR TOKEN?'] },
  road: { wide: ['A LOCK WITH MONEY ON IT.'], narrow: ['A LOCK WITH', 'MONEY ON IT.'] },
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

/** What has to be in the picture, in metres along the front, and how much of the height. */
interface Shot {
  from: number;
  to: number;
  high: number;
  bottom: number;
  /** On a narrow page: how high the picture reaches above the ground. */
  top: number;
}
type ShotName = 'wide' | 'near' | 'machine';

const room = (x: number): Record<ShotName, Shot> => ({
  wide: { from: x - 0.4, to: x + 4.9, high: 8.4, bottom: -2.6, top: 4.5 },
  near: { from: x - 0.35, to: x + 4.35, high: 5.4, bottom: -1.72, top: 2.95 },
  machine: { from: 4.3, to: 8.3, high: 5.4, bottom: -1.72, top: 2.95 },
});
const only = (shot: Shot) => ({ wide: shot, near: shot, machine: shot });
const SHOTS: Record<Stop, Record<ShotName, Shot>> = {
  sign: only({ from: -13.4, to: -6.4, high: 14, bottom: -3.6, top: 9 }),
  office: only({ from: -5.2, to: 0.8, high: 8.4, bottom: -2.6, top: 4.5 }),
  '101': room(ROOM_X['101']),
  '102': room(ROOM_X['102']),
  '103': {
    ...room(ROOM_X['103']),
    near: { from: 12.2, to: 17.5, high: 8.4, bottom: -2.6, top: 4.5 },
  },
  road: only({ from: 20.6, to: 30.2, high: 10, bottom: -2.6, top: 6 }),
};
/** Seconds that the camera needs for about two thirds of the way. */
const PUSH = 0.42;
/** How far the eye steps aside at most, in heights of the picture. */
const LEAN = 0.16;

/** The billboard: from left to right, from bottom to top, and how far back. */
const POSTER = { x0: 20.72, x1: 30.08, z0: 1.47, z1: 5.33, y: 1.1 };
/** The hooks behind the counter. */
const HOOKS = Array.from({ length: 18 }, (_, i) => ({
  x: -3.95 + (i % 6) * 0.276,
  z: 2.212 - Math.floor(i / 6) * 0.28,
}));
const CLOCK = { x: -1.4, z: 2.35, y: 2.945 };
/** How far to the right the arrow of the road sign reaches, and the pole beside it. */
const ARROW = -6.1;
/**
 * Where the enamel signs hang, from the left side of a room, and how far they may reach to
 * either side. The one of the door keeps off the lamp, the one of the meter off the machine.
 */
const TAGS = {
  door: { x: 0.925, z: 2.5, y: -0.05, left: 9, right: 0.82 },
  window: { x: 3.2, z: 2.5, y: -0.05, left: 9, right: 9 },
  meter: { x: 0.02, z: 1.92, y: -1.85, left: 0.2, right: 9 },
};
/** Pixels between a sign and the edge of the page. */
const MARGIN = 6;

export interface Result {
  works: boolean;
  potTaken: boolean;
}

/** An enamel sign on the wall that says how things are. */
interface Tag {
  sign: HTMLElement;
  place: { x: number; z: number; y: number; left: number; right: number };
  wide: number;
}

/** The part of the page where nothing covers the motel, in pixels. */
interface Page {
  width: number;
  height: number;
  left: number;
  right: number;
  /** Where the ground of a narrow page ends and the paper begins. */
  floor: number;
  /** Where the floor plan at the top ends. */
  plate: number;
  narrow: boolean;
}

/** Where the camera has to stand so that a shot fits into the free part of the page. */
function frame({ from, to, high, bottom, top }: Shot, page: Page, headline: number): View {
  const { width, height, left, right, floor, plate, narrow } = page;
  const middle = (from + to) / 2;
  if (narrow) {
    const ground = 0.25;
    const metre = Math.min(width / (to - from), (floor - plate - headline) / (top + ground));
    return { x: middle, high: height / metre, bottom: -ground - (height - floor) / metre };
  }
  // The ground stays where it is on the page, however far away the camera is.
  const far = Math.max(1, (height * (to - from)) / (right - left) / high);
  const metre = height / (high * far);
  return {
    x: middle - ((left + right) / 2 - width / 2) / metre,
    high: high * far,
    bottom: bottom * far,
  };
}

/** Glides from one view of a stop to another. */
class Camera {
  readonly views: Partial<Record<ShotName, View>> = {};
  wanted: ShotName = 'wide';
  now: View = { x: 0, high: 8, bottom: -2 };
  readonly #speed: View = { x: 0, high: 0, bottom: 0 };

  jump(shot: ShotName): void {
    this.now = { ...(this.views[shot] ?? this.now) };
    Object.assign(this.#speed, { x: 0, high: 0, bottom: 0 });
  }

  move(shot: ShotName, step: number): void {
    const goal = this.views[shot] ?? this.now;
    for (const part of ['x', 'high', 'bottom'] as const) {
      const way = goal[part] - this.now[part];
      this.#speed[part] += (way / PUSH ** 2 - (2 * this.#speed[part]) / PUSH) * step;
      this.now[part] += this.#speed[part] * step;
    }
  }
}

export class Scenery {
  readonly stage: Stage;
  readonly #motel: Motel;
  readonly #player = new Player();
  readonly #rail: Rail;
  readonly #board: Board;
  readonly #wires: Record<Stop, Wires>;
  readonly #cameras: Record<Stop, Camera>;
  readonly #tags = new Map<string, Tag>();
  readonly #tagged = el('div', { className: 'tags', ariaHidden: 'true' });
  #here: Stop = 'sign';
  readonly #sound: Sound;
  #calm = false;
  /** Where the pointer is, from -1 on the left of the page to 1 on the right. */
  #pointer = 0;
  #lean = 0;
  readonly #bell: ReturnType<typeof makeBell> & { box: HTMLElement; swing: number };
  readonly #hands: { hour: THREE.Object3D; minute: THREE.Object3D };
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
    const scenery = new Scenery(canvas, motel, sound, calm);
    await scenery.stage.prepare();
    return scenery;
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
    this.#cameras = each(() => new Camera());
    document.querySelector('main')!.before(this.#tagged);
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
      this.#pointer = clamp((clientX / this.stage.width) * 2 - 1, -1, 1);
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

  hang(id: string, look: Look, button: HTMLElement, rail: HTMLElement): void {
    this.#rail.rod(rail);
    this.#rail.hang(id, look, button, rail);
  }

  /** Where the camera stands at a stop. */
  aim(stop: Stop, shot: ShotName): void {
    this.#cameras[stop].wanted = shot;
  }

  /** Hangs a sign over a door, a window or a meter, or takes it away. */
  tag(id: `${Number} ${keyof typeof TAGS}`, words: string | undefined, alarm = false): void {
    let tag = this.#tags.get(id);
    if (!tag) {
      const [number, what] = id.split(' ') as [Number, keyof typeof TAGS];
      const { x, ...rest } = TAGS[what];
      const place = { x: ROOM_X[number] + x, ...rest };
      tag = { sign: el('p', { className: 'tag' }), place, wide: 0 };
      this.#tags.set(id, tag);
      this.#tagged.append(tag.sign);
    }
    const { sign } = tag;
    sign.classList.toggle('up', words !== undefined);
    sign.classList.toggle('alarm', alarm);
    if (words === undefined) return;
    change(sign, words);
    tag.wide = sign.offsetWidth;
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

  /** The visitor puts money into the meter in front of a room. */
  pay(number: Number): void {
    this.#sound.coins(8);
    void this.#rail.toss(this.#purse, this.#slot(number), 8);
  }

  /** The meter gives it back to the visitor, or passes it on to the seller. */
  payBack(number: Number, back: boolean): void {
    this.#sound.coins(8);
    const seller = () => ({ x: this.stage.width + 60, y: this.stage.height * 0.4, size: 12 });
    void this.#rail.toss(this.#slot(number), back ? this.#purse : seller, 8);
  }

  /** For how many seconds the warranty runs. */
  meter(number: Number, seconds: number): void {
    void number;
    void seconds;
  }

  /** The lower left corner of the page is where the visitor stands. */
  readonly #purse = () => {
    const { width, height } = this.stage;
    return width < height
      ? { x: width / 2, y: height * 0.62, size: 9 }
      : { x: width * 0.3, y: height * 0.96, size: 15 };
  };

  #slot(number: Number) {
    const { x, z, y } = TAGS.meter;
    return () => {
      const at = this.stage.toPage(ROOM_X[number] + x, z - 0.4, y);
      return { x: at.x, y: at.y, size: 0.05 * at.scale };
    };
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
    this.#here = stop;
    for (const each of STOPS) this.#wires[each].hang(each === stop);
  }

  /** The page has a new size. */
  resize(width: number, height: number, ratio: number): void {
    const { stage } = this;
    stage.resize(width, height, ratio);
    const narrow = width < height;
    const [plan, sound] = [...document.querySelectorAll<HTMLElement>('.plate')] as [
      HTMLElement,
      HTMLElement,
    ];
    const plate = plan.offsetTop + plan.offsetHeight + 4;
    for (const stop of STOPS) {
      const slip = document.getElementById(`slip-${stop}`)!;
      const rail = document.getElementById(`rail-${stop}`);
      const edge = slip.offsetLeft;
      const page: Page = {
        width,
        height,
        // The slip is on the left of a wide page, and at the bottom of a narrow one.
        left: narrow ? 0 : edge + slip.offsetWidth + edge * 0.6,
        right: narrow ? width : width - edge * 0.6,
        floor: rail?.offsetTop || slip.offsetTop,
        plate,
        narrow,
      };
      const { views } = this.#cameras[stop];
      const headline = stop === 'sign' ? width * 0.33 : 0;
      for (const name of ['wide', 'near', 'machine'] as const) {
        views[name] = frame(SHOTS[stop][name], page, headline);
      }
      // The road sign is on the left of the first picture, whatever the shape of the page.
      if (stop === 'sign' && !narrow) {
        const { high } = views.wide!;
        const x = Math.min(-3.7, -14.6 + (high * width) / height / 2);
        for (const view of Object.values(views)) view.x = x;
      }
      this.#cameras[stop].jump(stop === this.#here ? this.#cameras[stop].wanted : 'wide');

      const view = views.wide!;
      const metre = height / view.high;
      const top = view.bottom + view.high;
      const words = this.#wires[stop];
      if (narrow) {
        const low = SHOTS[stop].wide.top;
        const room = top - plate / metre - low;
        words.fit(view.x, (width * 0.92) / metre, low + room, low, true);
        words.fits = room * metre > 48;
      } else if (stop === 'sign') {
        const right = view.x + width / metre / 2 - 0.9;
        words.fit((right - 6.1) / 2, right + 6.1, top - 0.35, 4.45, false);
      } else {
        const beside = view.x + (plan.offsetLeft + plan.offsetWidth + 14 - width / 2) / metre;
        // Beside the office the arrow of the road sign is in the picture.
        const left = stop === 'office' ? Math.max(beside, ARROW) : beside;
        const right = view.x + (sound.offsetLeft - 14 - width / 2) / metre;
        words.fit(
          (left + right) / 2,
          right - left,
          top - 0.28,
          stop === 'road' ? 6.05 : 4.3,
          false,
        );
      }
    }
  }

  /** One step in time. `at` is where the visitor is, from 0 at the sign to 5 at the road. */
  move(at: number, speed: number, time: number, step: number): void {
    const [here, next] = [STOPS[Math.floor(at)]!, STOPS[Math.ceil(at)]!];
    for (const stop of STOPS) {
      const camera = this.#cameras[stop];
      const shot = stop === this.#here ? camera.wanted : 'wide';
      if (this.#calm) camera.jump(shot);
      else camera.move(shot, step);
    }
    const [a, b, t] = [this.#cameras[here].now, this.#cameras[next].now, at % 1];
    this.stage.view = {
      x: mix(a.x, b.x, t),
      high: mix(a.high, b.high, t),
      bottom: mix(a.bottom, b.bottom, t),
    };
    this.#dim(mix(NIGHT[here], NIGHT[next], t));
    // The eye follows the pointer a little and is never quite still. So the depth is seen.
    const lean = this.#calm ? 0 : this.#pointer * 0.7 + Math.sin(time * 0.23) * 0.3;
    this.#lean += (lean - this.#lean) * Math.min(1, step * 1.6);
    this.stage.aside = this.#lean * LEAN * this.stage.view.high;

    this.#player.move(step);
    this.#board.move(step);
    // Walking makes a wind.
    if (Math.abs(speed) > 0.05) {
      this.#rail.shake(-speed * step * 1.6);
      this.#shakeWires(speed * step * 0.5);
    }
    for (const stop of STOPS) this.#wires[stop].move(time, step);
    this.#rail.move(time, step);
    this.#moveBell(step);
    this.#moveClock();
    this.#moveSigns(time);
    this.#moveTags();
  }

  /** The enamel signs stay on the wall, also when the camera moves. */
  #moveTags(): void {
    for (const { sign, place, wide } of this.#tags.values()) {
      const { x, y, scale } = this.stage.toPage(place.x, place.z, place.y);
      const size = Math.max(0.8, scale / 118);
      const long = wide * size;
      let from = x - long / 2;
      from = Math.min(Math.max(from, x - place.left * scale), x + place.right * scale - long);
      // As long as its place is in the picture, all of it is.
      if (x > 0 && x < this.stage.width)
        from = Math.max(MARGIN, Math.min(from, this.stage.width - MARGIN - long));
      const where = `translate(${from.toFixed(1)}px, ${y.toFixed(1)}px) scale(${size.toFixed(3)}) translateY(-50%)`;
      if (sign.style.transform !== where) sign.style.transform = where;
    }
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
