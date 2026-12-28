/** Everything that is seen and moves. The story says what happened, this shows it. */

import * as THREE from 'three';
import { Board } from './scene/board.ts';
import { type Fall, Money } from './scene/money.ts';
import { type Motel, NUMBERS, type Number, POT, ROOM_X, loadMotel } from './scene/motel.ts';
import { Player, clamp, easeIn, easeOut, flicker, mix, pushed, smooth } from './scene/motion.ts';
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
  /** For a close look: where it ends below on a narrow page, instead of on the ground. */
  low?: number;
}
type ShotName = 'wide' | 'near' | 'machine' | 'lock' | 'window';

const room = (x: number): Record<ShotName, Shot> => ({
  wide: { from: x - 0.4, to: x + 4.9, high: 8.4, bottom: -2.6, top: 4.5 },
  near: { from: x - 0.35, to: x + 4.35, high: 5.4, bottom: -1.72, top: 2.95 },
  machine: { from: 4.3, to: 8.3, high: 5.4, bottom: -1.72, top: 2.95 },
  lock: { from: x + 0.45, to: x + 1.95, high: 1.9, bottom: 0.06, top: 1.7, low: 0.15 },
  window: { from: x + 2.2, to: x + 4.2, high: 2.5, bottom: 0.2, top: 2.35, low: 0.55 },
});
const only = (shot: Shot, near = shot) => ({
  wide: shot,
  near,
  machine: near,
  lock: near,
  window: near,
});
const SHOTS: Record<Stop, Record<ShotName, Shot>> = {
  sign: only({ from: -13.4, to: -6.4, high: 14, bottom: -3.75, top: 9 }),
  office: only(
    { from: -5.2, to: 0.8, high: 8.4, bottom: -2.6, top: 4.5 },
    { from: -4.8, to: -0.7, high: 5.4, bottom: -1.72, top: 3.35 },
  ),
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
  meter: { x: 0.02, z: 1.98, y: -1.85, left: 0.3, right: 9 },
};
/** The two tokens that a guest gets, on the counter of the office. */
const COUNTER = {
  left: { x: -4.02, z: 1.34, y: 1.2, left: 9, right: 9, only: 'office' },
  right: { x: -2.48, z: 1.34, y: 1.2, left: 9, right: 9, only: 'office' },
} as const;
type TagId = `${Number} ${keyof typeof TAGS}` | `office ${keyof typeof COUNTER}`;

function placeOf(id: TagId): Tag['place'] {
  const [where, what] = id.split(' ') as [Number | 'office', string];
  if (where === 'office') return COUNTER[what as keyof typeof COUNTER];
  const { x, ...rest } = TAGS[what as keyof typeof TAGS];
  return { x: ROOM_X[where] + x, ...rest };
}

/** Where a meter takes coins and gives them back, from the left side of a room. */
const SLOT = { x: 0.02, z: 1.364, y: -1.98 };
const CUP = { x: 0.02, z: 1.27, y: -2.02 };
/** How far a door opens, as an angle. */
const AJAR = 1.25;
/** The needle of a meter goes from the left, where nothing is left, to the right. */
const EMPTY = 1.2217;

/** Pixels between a sign and the edge of the page. */
const MARGIN = 6;

export interface Result {
  works: boolean;
  potTaken: boolean;
}

/** The time that a warranty still has. */
interface Meter {
  /** When it is over, by the clock of this page. */
  until: number;
  whole: number;
  /** Where the needle is, and how fast it moves. */
  at: number;
  speed: number;
}

/** An enamel sign on the wall that says how things are. */
interface Tag {
  sign: HTMLElement;
  /** `only` is the one stop where it can be seen. */
  place: { x: number; z: number; y: number; left: number; right: number; only?: Stop };
  wide: number;
  up: boolean;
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

/** The camera goes no farther away than this, in metres of height. Behind that the sky ends. */
const FARTHEST = 150;

/** Where the camera has to stand so that a shot fits into the free part of the page. */
function frame({ from, to, high, bottom, top, low }: Shot, page: Page, headline: number): View {
  const { width, height, left, right, floor, plate, narrow } = page;
  const middle = (from + to) / 2;
  if (narrow) {
    const ground = low ?? -0.25;
    const fits = Math.min(width / (to - from), (floor - plate - headline) / (top - ground));
    const metre = Math.max(fits, height / FARTHEST);
    return { x: middle, high: height / metre, bottom: ground - (height - floor) / metre };
  }
  // The ground stays where it is on the page, however far away the camera is.
  const far = Math.max(1, (height * (to - from)) / (right - left) / high);
  const metre = height / (high * far);
  return {
    x: middle - ((left + right) / 2 - width / 2) / metre,
    high: high * far,
    // In a close look the middle stays where it is.
    bottom: low === undefined ? bottom * far : bottom - (high * (far - 1)) / 2,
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

/** Who comes, and with what. */
export interface Guest {
  sound: Sound;
  /** Nothing should move. */
  calm: boolean;
  /** Tells when the guest goes on without a motel. */
  signal: AbortSignal;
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
  /** What the roof is to say about a room, also while the tubes still stutter. */
  readonly #full: Partial<Record<Number, boolean>> = {};
  readonly #tagged = el('div', { className: 'tags', ariaHidden: 'true' });
  #here: Stop = 'sign';
  /** Whether anybody has been anywhere yet. */
  #visited = false;
  readonly #sound: Sound;
  #calm = false;
  /** Where the pointer is, from -1 on the left of the page to 1 on the right. */
  #pointer = 0;
  #lean = 0;
  readonly #bell: ReturnType<typeof makeBell> & { box: HTMLElement; swing: number };
  readonly #hands: { hour: THREE.Object3D; minute: THREE.Object3D };
  #keys = 0;
  #hum = 0;
  #toHang: Parameters<Rail['hang']>[] = [];
  /** The plates of the page at the top: where the left one ends, and where the right one begins. */
  #plates = { left: 0, right: 0, low: 0 };
  readonly #meters: Record<Number, Meter>;
  /** Coins that lie around, by what let them fall. */
  readonly #lying = new Map<string, THREE.InstancedMesh>();
  #money: Money | undefined;

  static async open(
    canvas: HTMLCanvasElement,
    { sound, calm, signal }: Guest,
    progress: (part: number) => void,
  ) {
    const fonts = ['League Gothic', 'Dudkey Engraved', 'Dudkey Engraved Wide'];
    const [motel] = await Promise.all([
      loadMotel(progress),
      ...fonts.map((name) => document.fonts.load(`20px "${name}"`)),
    ]);
    signal.throwIfAborted();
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
    this.#meters = Object.fromEntries(
      NUMBERS.map((number) => [number, { until: 0, whole: 1, at: 0, speed: 0 }]),
    ) as Record<Number, Meter>;
    this.tidy();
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

  /** All rooms are the way the first guest finds them: locked, and money only in 101. */
  tidy(): void {
    const { doors, coins, locks, switches } = this.#motel;
    for (const number of NUMBERS) {
      doors[number].rotation.y = 0;
      coins[number].visible = number === '101';
      coins[number].position.set(0, 0, 0);
      locks[number].old.visible = true;
      locks[number].fresh.visible = false;
      Object.assign(this.#meters[number], { until: 0 });
      this.#sign('no', number, 0);
    }
    switches.uOpen.value.setScalar(0);
    switches.uRooms.value.setScalar(1);
    for (const what of [...this.#lying.keys()]) this.#sweep(what);
  }

  /** Everything is drawn once behind the curtain, also the things that come later. */
  rehearse(): void {
    const { switches, scene } = this.#motel;
    const teeth = new Uint8Array(32);
    const fob = { colour: '#b5482f', big: '101', small: 'Key' };
    const looks: Look[] = [{ kind: 'key', teeth, fob }, { kind: 'coin' }, { kind: 'letter' }];
    const things = looks.map((look) => makeThing(look, switches).group);
    const coin = Money.sample(switches);
    const key = makeThing({ kind: 'key', teeth }, switches).group;
    this.stage.overlay.add(...things);
    scene.add(coin, key);
    this.stage.rehearse();
    this.stage.overlay.remove(...things);
    scene.remove(coin, key);
  }

  /** The curtain goes up. */
  async start(): Promise<void> {
    // Nobody needs the falling coins for the first picture.
    void this.#fetchMoney().catch(() => {});
    this.#board.say(BOARD);
    this.#board.move(1);
    // As soon as the page's own headline is gone, a breath of wind shows that this one hangs.
    void this.#player
      .play(0.6, () => {})
      .then(() => {
        if (this.#here === 'sign') this.#wires.sign.shake(0.9);
      });
    await this.#player.play(1.5, (t) => this.#sign('name', undefined, flicker(t)));
  }

  // ---- What the story asks for ----

  hang(id: string, look: Look, button: HTMLElement, rail: HTMLElement): void {
    this.#rail.rod(rail);
    // Shaping a key takes a while. One with each picture, and nobody has to stop for it.
    this.#toHang.push([id, look, button, rail]);
  }

  /** Where the camera stands at a stop. */
  aim(stop: Stop, shot: ShotName): void {
    this.#cameras[stop].wanted = shot;
  }

  /** Hangs a sign over a door, a window or a meter, or takes it away. */
  tag(id: TagId, words: string | undefined, alarm = false): void {
    let tag = this.#tags.get(id);
    if (!tag) {
      tag = { sign: el('p', { className: 'tag' }), place: placeOf(id), wide: 0, up: false };
      this.#tags.set(id, tag);
      this.#tagged.append(tag.sign);
    }
    const { sign } = tag;
    tag.up = words !== undefined;
    sign.classList.toggle('alarm', alarm);
    if (words === undefined) {
      // It fades. A program that reads the page would find the old words all the same.
      setTimeout(() => tag.up || sign.replaceChildren(), 500);
      return;
    }
    change(sign, words);
    tag.wide = sign.offsetWidth;
  }

  take(id: string): void {
    this.#toHang = this.#toHang.filter(([other]) => other !== id);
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
    const machine = id.endsWith('coin');
    if (machine) this.aim(number, 'machine');
    // Nobody tries a key at a door that stands open.
    else await this.#turn(number, 0, 0.7);
    await this.#rail.reach(id, number);
    this.#sound.insert();
    this.#rail.rattle(id, number);
    let result: T;
    try {
      result = await answer;
    } catch (error) {
      await this.#rail.back(id);
      if (machine) this.aim(number, 'near');
      throw error;
    }
    if (!result.works) {
      this.#sound.stuck();
      setTimeout(() => this.#sound.fall(), this.#calm ? 0 : 620);
      await this.#rail.drop(id, number, count);
    } else if (machine) {
      await this.#sellMints(id, result.potTaken ? number : undefined);
    } else {
      await this.#letIn(number, id, result.potTaken);
    }
    if (machine) this.aim(number, 'near');
    return result;
  }

  /** The door flies open, light falls out, and the money comes with it. */
  async #letIn(number: Number, id: string, potTaken: boolean): Promise<void> {
    this.#sound.turn();
    this.#shakeWires(0.5);
    await this.#rail.open(id, number);
    void this.#rail.back(id);
    this.#sound.creak();
    const open = this.#player.play(1.25, (t) => this.#swing(number, pushed(t)));
    if (potTaken) {
      await this.#player.wait(0.25);
      void this.#drain(number);
      // The last ones may still roll while the visitor goes on.
      void this.#fall('spill', `${number} money`, { x: ROOM_X[number], z: 0, y: 0 });
      this.#sound.coins(70);
      await this.#player.wait(2.6);
    }
    await open;
  }

  /** The machine gives out whatever it has. */
  async #sellMints(id: string, room: Number | undefined): Promise<void> {
    this.#sound.turn();
    void this.#fall('mints', 'mints', { x: 6, z: 0, y: 0 });
    this.#sound.coins(40);
    if (room) void this.#drain(room);
    await this.#player.wait(2.4);
    void this.#rail.back(id);
  }

  /** How far a door stands open, from 0 to 1. The light of the room falls out. */
  #swing(number: Number, open: number): void {
    const { doors, switches } = this.#motel;
    const room = NUMBERS.indexOf(number);
    doors[number].rotation.y = AJAR * open;
    switches.uOpen.value.setComponent(room, clamp(open));
    switches.uRooms.value.setComponent(room, 1 + 0.25 * clamp(open));
  }

  /** A room that anybody can walk into, or one that is locked. */
  async ajar(number: Number, open: boolean): Promise<void> {
    if (open) this.#sound.creak();
    await this.#turn(number, open ? 0.55 : 0, open ? 1.4 : 0.7);
  }

  async #turn(number: Number, open: number, seconds: number): Promise<void> {
    const now = this.#motel.doors[number].rotation.y / AJAR;
    if (Math.abs(now - open) < 0.01) return;
    await this.#player.play(seconds, (t) => this.#swing(number, mix(now, open, smooth(t))));
  }

  /** The pot empties itself. Nobody sees where its bottom is. */
  async #drain(number: Number): Promise<void> {
    const heap = this.#motel.coins[number];
    if (!heap.visible) return;
    this.tag(`${number} window`, 'Taken', true);
    await this.#player.play(0.9, (t) => {
      heap.position.set(0.004 * Math.sin(t * 90) * (1 - t), -0.17 * easeIn(t), 0);
    });
    heap.visible = false;
  }

  /** The locksmith takes the lock out of a door and puts a new one in. */
  async work(number: Number): Promise<void> {
    const { old, fresh } = this.#motel.locks[number];
    if (fresh.visible) return;
    const { x, y, z } = old.position;
    await this.#closeUp(number, 'lock', async () => {
      this.#sound.turn();
      await this.#player.play(0.5, (t) => (old.rotation.z = -1.5 * smooth(t)));
      await this.#player.play(0.45, (t) => (old.position.z = z + 0.14 * smooth(t)));
      setTimeout(() => this.#sound.fall(), this.#calm ? 0 : 320);
      await this.#player.play(0.62, (t) => {
        const down =
          t < 0.65 ? (t / 0.65) ** 2 : 1 - 0.07 * Math.sin((Math.PI * (t - 0.65)) / 0.35);
        old.position.set(x - 0.12 * t, mix(y, 0.185, down), z + 0.14 + 0.2 * t);
        old.rotation.x = -1.45 * easeOut(t);
      });
      fresh.visible = true;
      await this.#player.play(0.8, (t) => {
        fresh.position.z = z + 0.4 * (1 - easeOut(t));
        fresh.rotation.z = 1.5 * (1 - smooth(clamp(t * 1.6 - 0.6)));
      });
      this.#sound.turn();
      await this.#player.wait(0.5);
    });
    // Whoever comes later finds it where it was.
    old.visible = false;
    old.position.set(x, y, z);
    old.rotation.set(0, 0, 0);
  }

  /** The last key turns itself off. */
  melt(number: Number, look: Look): Promise<void> {
    return this.#closeUp(number, 'lock', () =>
      this.#rail.melt(number, look, () => this.#sound.turn()),
    );
  }

  /** Money goes into the pot in the window, a coin for each XLM. */
  async fill(number: Number): Promise<void> {
    const heap = this.#motel.coins[number];
    await this.#closeUp(number, 'window', async () => {
      this.#sound.coins(75);
      const turn = (2 * Math.PI * NUMBERS.indexOf(number)) / NUMBERS.length;
      const place = { x: ROOM_X[number] + POT.x, z: POT.z, y: POT.y };
      await this.#fall('pour', `${number} pot`, place, turn);
      heap.position.set(0, 0, 0);
      heap.visible = true;
      this.#sweep(`${number} pot`);
      await this.#player.wait(0.5);
    });
  }

  /** Shows something from close by, and goes back to where the camera was. */
  async #closeUp(number: Number, shot: ShotName, act: () => Promise<void>): Promise<void> {
    const camera = this.#cameras[number];
    const before = camera.wanted;
    camera.wanted = shot;
    try {
      await this.#player.wait(0.7);
      await act();
    } finally {
      // The story may have turned to something else by now.
      if (camera.wanted === shot) camera.wanted = before === shot ? 'near' : before;
    }
  }

  // ---- Coins ----

  async #fetchMoney(): Promise<void> {
    this.#money = await Money.load(this.#motel.switches);
  }

  /** Lets coins fall, and leaves them where they come to rest. */
  async #fall(
    fall: Fall,
    what: string,
    { x, z, y }: { x: number; z: number; y: number },
    turn = 0,
  ): Promise<void> {
    const money = this.#money;
    if (!money) return;
    const { coins, at } = money.make(fall);
    coins.position.set(x, z, -y);
    coins.rotation.y = turn;
    this.#sweep(what);
    this.#lying.set(what, coins);
    this.#motel.scene.add(coins);
    const long = money.seconds(fall);
    await this.#player.play(long, (t) => at(t * long));
  }

  #sweep(what: string): void {
    const coins = this.#lying.get(what);
    if (!coins) return;
    this.#lying.delete(what);
    this.#motel.scene.remove(coins);
    coins.geometry.dispose();
    (coins.material as THREE.Material).dispose();
    coins.dispose();
  }

  // ---- The meters ----

  /** The visitor puts money into the meter in front of a room. */
  pay(number: Number): void {
    this.#sound.coins(8);
    void this.#rail.toss(this.#purse, this.#onMeter(number, SLOT), 8);
  }

  /** The meter gives it back to the visitor, or passes it on to the seller. */
  payBack(number: Number, back: boolean): void {
    this.#sound.coins(8);
    this.#meters[number].until = 0;
    const seller = () => ({ x: this.stage.width + 60, y: this.stage.height * 0.4, size: 12 });
    void this.#rail.toss(this.#onMeter(number, CUP), back ? this.#purse : seller, 8);
  }

  /** The warranty still runs for so many seconds. The needle shows it. */
  async meter(number: Number, left: number, whole = left): Promise<void> {
    const until = performance.now() + left * 1000;
    // The first coins have to get there.
    await this.#player.wait(0.9);
    Object.assign(this.#meters[number], { until, whole });
  }

  #moveMeters(step: number): void {
    for (const number of NUMBERS) {
      const meter = this.#meters[number];
      const left = clamp((meter.until - performance.now()) / 1000 / meter.whole);
      if (this.#calm) {
        meter.at = left;
      } else {
        meter.speed += ((left - meter.at) * 120 - meter.speed * 9) * step;
        meter.at += meter.speed * step;
      }
      this.#motel.needles[number].rotation.z = mix(EMPTY, -EMPTY, meter.at);
    }
  }

  readonly #onMeter =
    (number: Number, { x, z, y }: typeof SLOT) =>
    () => {
      const at = this.stage.toPage(ROOM_X[number] + x, z, y);
      return { x: at.x, y: at.y, size: 0.05 * at.scale };
    };

  /** The lower left corner of the page is where the visitor stands. */
  readonly #purse = () => {
    const { width, height } = this.stage;
    return width < height
      ? { x: width / 2, y: height * 0.62, size: 9 }
      : { x: width * 0.3, y: height * 0.96, size: 15 };
  };

  /** NO VACANCY, or room for one more. */
  async full(number: Number, full: boolean): Promise<void> {
    const now = this.#motel.neon.no[number].uniforms.uOn!.value as number;
    if ((this.#full[number] ?? now > 0.5) === full) return;
    this.#full[number] = full;
    // The camera has to step back first, or nobody sees the roof.
    if (full) await this.#player.wait(0.8);
    // By now somebody may have asked about another token.
    if (this.#full[number] !== full) return;
    if (full) this.#sound.buzz();
    void this.#player.play(full ? 1.3 : 0.2, (t) => {
      if (this.#full[number] === full) this.#sign('no', number, full ? flicker(t) : now * (1 - t));
    });
  }

  // ---- Frames ----

  arrive(stop: Stop): void {
    this.#here = stop;
    for (const each of STOPS) this.#wires[each].hang(each === stop);
    // The page has shown the first words before there was a motel, at the same place.
    if (stop === 'sign' && !this.#visited) this.#wires.sign.settle();
    this.#visited = true;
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
    this.#plates = {
      left: plan.offsetLeft + plan.offsetWidth,
      right: sound.offsetLeft,
      low: plate,
    };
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
      for (const [name, shot] of Object.entries(SHOTS[stop])) {
        views[name as ShotName] = frame(shot, page, headline);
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

    const late = this.#toHang.shift();
    if (late) this.#rail.hang(...late);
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
    this.#moveMeters(step);
    this.#moveSigns(time);
    this.#moveTags();
  }

  /** The enamel signs stay on the wall, also when the camera moves. */
  #moveTags(): void {
    /** Where the first sign on the counter ends. */
    let end = 0;
    for (const { sign, place, wide, up } of this.#tags.values()) {
      const { x, y: middle, scale } = this.stage.toPage(place.x, place.z, place.y);
      let y = middle;
      const size = clamp(scale / 118, 0.8, 1.35);
      const long = wide * size;
      let from = x - long / 2;
      from = Math.min(Math.max(from, x - place.left * scale), x + place.right * scale - long);
      // As long as its place is in the picture, all of it is. Half a sign says nothing.
      const inside = x > 0 && x < this.stage.width;
      from = Math.max(MARGIN, Math.min(from, this.stage.width - MARGIN - long));
      // A phone has no room for both of them side by side, so one goes above the other.
      if (place.only && up) {
        if (from < end - 2 * MARGIN) y -= 36 * size;
        else end = from + long;
      }
      const { left, right, low } = this.#plates;
      const top = y - 17 * size;
      const covered = top < low && (from < left || from + long > right);
      const seen = inside && top > 0 && !covered && (!place.only || place.only === this.#here);
      sign.classList.toggle('up', up && seen);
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
    add(this.stage.sharp);
    for (const scene of [this.#motel.scene, this.stage.overlay]) {
      scene.updateMatrixWorld();
      scene.traverseVisible((object) => {
        object.matrixWorld.elements.forEach(add);
        if (object instanceof THREE.InstancedMesh) add(object.instanceMatrix.version);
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
