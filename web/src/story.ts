/** The visit: what each step sends to the network, what its slip says, and what the motel shows. */

import type { Asset } from '@stellar/stellar-sdk';
import { pretty, rough, rounded, toUnits } from '../../src/amount.ts';
import { called, promiseInWords, takenFor } from '../../src/census.ts';
import type { Way } from '../../src/find.ts';
import type { Report } from '../../src/report.ts';
import { capital, shorten } from '../../src/shorten.ts';
import { whoCan } from '../../src/signers.ts';
import { timeInWords } from '../../src/time.ts';
import { Guide, NEXT_PAGE, type Told, type Way as Choice, type Work, taped } from './guide.ts';
import { $, away, el, line } from './parts.ts';
import { motelAt } from './places.ts';
import type { Look } from './scene/props.ts';
import type { Scenery } from './scenery.ts';
import { BOUGHT_NONE, type StepId } from './steps.ts';
import {
  CHECK_IN,
  type Entry,
  type Item,
  NoToken,
  type Outcome,
  type RoomNumber,
  SEAL,
  type Visit,
} from './visit.ts';
import type { Stop } from './walk.ts';

/** The part that talks to the network. It is large, so nothing else waits for it. */
const network = () =>
  import('./stay.ts').catch((cause: unknown) => {
    throw new Error('A part of this page did not arrive', { cause });
  });

const TOKENS: Record<RoomNumber, string> = { '101': 'BYBOOK', '102': 'SEALED' };
const MILLION = toUnits('1000000');
const NOT_THE_LOCK = 'That was the network, not the lock. What is done stays done.';

const FOBS: Record<RoomNumber, { colour: string; ink: string }> = {
  '101': { colour: '#d9a13b', ink: '#3a2210' },
  '102': { colour: '#1f7d78', ink: '#fbf1dc' },
};

interface Thing {
  item: Item;
  name: string;
  /** What it is, in a few words. */
  about: string;
  /** What happens while it is tried. */
  now: string;
  /** Why the ledger refuses it. */
  dud: string;
  look: (teeth: Uint8Array, room: RoomNumber) => Look;
}

const key =
  (bow: Look['bow'], metal: string, small: string): Thing['look'] =>
  (teeth, room) => ({
    kind: 'key',
    bow,
    metal,
    teeth,
    fob: { ...FOBS[room], big: room, small },
  });

const THINGS: Thing[] = [
  {
    item: 'master',
    name: 'Master key',
    about: 'The first key of the team',
    now: 'The [master key] asks for more. The network looks whether it still counts.',
    dud: 'It was turned off',
    look: key('round', '#d9a850', 'Master'),
  },
  {
    item: 'coSigner',
    name: 'Second signer',
    about: 'A key for a colleague',
    now: 'The key of the [second signer] asks for more.',
    dud: 'Off the list by now',
    look: key('square', '#cdd2d0', 'Second signer'),
  },
  {
    item: 'letter',
    name: 'Old letter',
    about: 'An order from before the lock',
    now: 'An order for more arrives. The master key signed it long before the lock.',
    dud: 'It came too late',
    look: () => ({ kind: 'letter' }),
  },
  {
    item: 'partner',
    name: 'Partner\u2019s key',
    about: 'Was allowed to make some',
    now: 'An old partner asks for more, with an [allowance] that the team once gave out.',
    dud: 'Its right was taken back',
    look: key('clover', '#c57f55', 'Partner'),
  },
  {
    item: 'coin',
    name: 'Coin',
    about: 'For an old offer in the machine',
    now: 'The team had an [offer] on the market. Somebody pays for 5,000 new ones.',
    dud: 'The offer is gone',
    look: () => ({ kind: 'coin' }),
  },
  {
    item: 'locksmith',
    name: 'Last key',
    about: 'A copy of it, made in time',
    now: 'A copy of the key that locked this door asks for more.',
    dud: 'It turned itself off',
    look: key('hexagon', '#6d7880', 'Last key'),
  },
];

/** One of the things on the rail, and what became of it. */
interface Hung extends Thing {
  hook: HTMLElement;
  button: HTMLButtonElement;
  fate: HTMLElement;
  state: 'free' | 'in line' | 'tried';
}

/** A door and everything that is tried there. */
class Door {
  readonly room: RoomNumber;
  readonly step: StepId;
  readonly rail: HTMLElement;
  readonly things: Hung[];
  readonly answers = new Map<Item, Promise<Outcome>>();
  readonly outcomes = new Map<Item, Outcome>();
  /** Things are tried one after the other, like at a real door. */
  line: Promise<void> = Promise.resolve();
  waiting = 0;
  trouble: unknown;
  work: Work | undefined;

  constructor(room: RoomNumber, step: StepId, things: Thing[]) {
    this.room = room;
    this.step = step;
    this.rail = $(`#rail-${room}`);
    this.things = things.map((thing) => {
      const fate = el('span', { className: 'fate' }, thing.about);
      const name = el('span', { className: 'name' }, el('b', {}, thing.name), fate);
      const button = el('button', { className: 'thing', type: 'button' }, name);
      return { ...thing, button, fate, state: 'free', hook: el('div', {}, button) };
    });
    this.rail.replaceChildren(...this.things.map(({ hook }) => hook));
  }

  worked(item: Item): boolean {
    return this.outcomes.get(item)?.works ?? false;
  }
}

export class Story {
  /** Comes a little later than the words, or not at all. */
  #scenery: Scenery | undefined;
  readonly #guide: Guide;
  #visit: Visit | undefined;
  readonly #doors: Partial<Record<RoomNumber, Door>> = {};
  /** What the last slip tells about the visit. */
  readonly #summary = new Map<string, [words: string, proof?: string]>();
  /** How long the warranty is that the visitor has bought. */
  #warranty = '';
  #entries = 0;
  #looked = 0;

  /** Whether the visitor has asked for the recorded run, and needs no accounts. */
  readonly #recorded: boolean;

  constructor(go: (stop: Stop) => void, recorded = false) {
    this.#recorded = recorded;
    this.#guide = new Guide(go);
    const form = $('#look');
    if (hasBegun()) {
      this.#guide.note =
        'The page was loaded again, so your visit starts from the beginning. The test tokens of the last one stay on the ledger.';
    }
    this.#guide.on('check-in', () => void this.#checkIn());
    this.#guide.on('buy', () => void this.#buy());
    this.#guide.on('break-in', () => this.#tryAll('101'));
    this.#guide.on('money-back', () => void this.#moneyBack());
    this.#guide.on('seal', () => void this.#seal());
    this.#guide.on('try-again', () => this.#tryAll('102'));
    this.#guide.on('look', () => {}, form);
    this.#guide.onShow = ({ id, stop }, phase) => {
      // Keys belong to the thief. The others need the place in front of the door.
      const rail = document.getElementById(`rail-${stop}`);
      if (rail) rail.hidden = id !== 'break-in' && id !== 'try-again' && id !== 'look';
      // From far there is the whole house to see, and what the roof says when a room is sealed.
      const first = id === 'buy' || id === 'seal' || id === 'look';
      const far =
        stop === 'office'
          ? phase !== 'working'
          : (first && phase === 'before') || (id === 'seal' && phase === 'after');
      this.#scenery?.aim(stop, far ? 'wide' : 'near');
    };
    this.#guide.draw();
    this.#conclude();

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void this.#look($<HTMLInputElement>('#token').value);
    });
    form.addEventListener('click', ({ target }) => {
      const { token } = (target as HTMLElement).dataset;
      if (!token) return;
      $<HTMLInputElement>('#token').value = token;
      void this.#look(token);
    });
    // Whoever is on the way to the desk will ring the bell. The accounts can be opened by then.
    document.addEventListener('click', ({ target }) => {
      if ((target as Element).closest('[data-early]')) void this.#early();
    });
  }

  /** Loads what the first step needs, before anybody asks. If that fails, the bell tries again. */
  getReady(): void {
    network().catch(() => {});
  }

  /** The motel is there. */
  furnish(scenery: Scenery): void {
    this.#scenery = scenery;
    this.#guide.draw();
  }

  /** The visitor has got to a stop. */
  arrive(stop: Stop): void {
    if (stop === 'office') void this.#early();
  }

  /** The visit of this guest. It begins when somebody first asks for it. */
  async #stay(): Promise<Visit> {
    if (this.#visit) return this.#visit;
    const { Stay } = await network();
    const stay: Visit = new Stay((entry) => {
      // An answer can come so late that the guest is on another visit by then.
      if (stay === this.#visit) this.#register(entry);
    });
    return (this.#visit ??= stay);
  }

  /** Nothing is said if this fails. The bell tries it again. */
  async #early(): Promise<void> {
    if (this.#visit || this.#recorded) return;
    try {
      await (await this.#stay()).getReady();
    } catch {
      // It is ready to be tried again.
    }
  }

  // ---- 1. The office ----

  async #checkIn(): Promise<void> {
    if (this.#guide.phase('check-in') === 'working') return;
    this.#scenery?.ring();
    const work = this.#guide.work('check-in', '', NEXT_PAGE, 30, [
      'A purse with free test money',
      'Two tokens, a million of each',
      'Keys for a colleague and a partner',
      '100 XLM in the window of 101',
      '101 is locked, the way the guides say',
    ]);
    const again: [string, () => void] = ['Ring again', () => void this.#checkIn()];
    const other: [string, () => void] = ['See a recorded run', () => void this.replay()];
    // Now and then the network is slow. Nobody should have to stand at the desk for long.
    const patience = setTimeout(() => work.offer(other), 60_000);
    let visit: Visit | undefined;
    try {
      visit = await this.#stay();
      let last: string | undefined;
      await visit.checkIn((part, link) => {
        if (visit !== this.#visit) return;
        work.tick(CHECK_IN.indexOf(part), link);
        this.#scenery?.addKey();
        if (part === 'tokens') {
          this.#scenery?.tag('office left', `${pretty(MILLION)} ${TOKENS['101']}`);
          this.#scenery?.tag('office right', `${pretty(MILLION)} ${TOKENS['102']}`);
        }
        last = link;
      });
      if (visit !== this.#visit) return;
      this.#open(last);
    } catch (error) {
      if (visit !== this.#visit) return;
      this.#visit = undefined;
      const hint =
        'Ring again, or walk through our last recorded run. Every link leads to its transactions.';
      this.#guide.fail('check-in', error, hint, [again, other]);
    } finally {
      clearTimeout(patience);
    }
  }

  /** The same walk with the transactions of another day. */
  async replay(): Promise<void> {
    let visit: Visit & { readonly day: string };
    try {
      const { Recorded } = await import('./recorded.ts');
      visit = await Recorded.load((entry) => this.#register(entry));
    } catch (cause) {
      const error = new Error('The recorded run did not arrive', { cause });
      this.#visit = undefined;
      this.#guide.fail('check-in', error, 'This computer may not be online.', [
        ['Ring again', () => void this.#checkIn()],
        ['Ask for the run again', () => void this.replay()],
      ]);
      return;
    }
    $('#register').replaceChildren();
    this.#entries = 0;
    this.#visit = visit;
    this.#guide.reset('check-in');
    this.#guide.replay(visit.day);
    this.#tape(visit.day);
    await this.#checkIn();
  }

  /** What happened on that day is not what the visitor has proved, so the last slip says whose it is. */
  #tape(day: string): void {
    $('#slip-road .taped')?.remove();
    $('#slip-road .paper').prepend(taped(day));
    $('#proved-title').textContent = 'What this recording shows';
    $('#whose').textContent = 'The transactions of that run';
  }

  #open(lock: string | undefined): void {
    for (const [room, step] of [
      ['101', 'break-in'],
      ['102', 'try-again'],
    ] as const) {
      const things = THINGS.filter(({ item }) => room === '102' || item !== 'locksmith');
      const door = (this.#doors[room] = new Door(room, step, things));
      for (const thing of door.things) {
        const look = thing.look(this.#visit!.teeth(room, thing.item), room);
        this.#scenery?.hang(`${room} ${thing.item}`, look, thing.button, door.rail);
        thing.button.onclick = () => this.#try(door, thing);
      }
      this.#scenery?.tag(`${room} door`, `${pretty(MILLION)} ${TOKENS[room]}`);
    }
    this.#scenery?.tag('101 window', '100 XLM');
    this.#guide.done('check-in', {
      happened:
        'Both tokens exist, a million of each. BYBOOK is locked the way most guides say: its [master key] is off. And 100 [XLM] of its team lie in the window.',
      means:
        'The team promises that there will never be more. Whoever makes more all the same takes the 100 XLM.',
      proofs: [['The lock of BYBOOK', lock]],
      // Whoever has come for the recorded run may have seen enough.
      ...(this.#recorded && {
        other: ['Do it live instead', () => void location.assign(motelAt('#office'))],
      }),
      stamp: 'Checked in',
    });
    for (const step of ['buy', 'break-in', 'seal'] as const) this.#guide.reset(step);
    $('#receipt').hidden = false;
    began();
    this.#conclude();
  }

  // ---- 2 and 4. The buyer in 101 ----

  async #buy(): Promise<void> {
    const guide = this.#guide;
    if (guide.phase('buy') === 'working') return;
    guide.work(
      'buy',
      'Your 50 XLM and the 10,000 BYBOOK change hands. It is one transaction, so nobody can take the money and run.',
      NEXT_PAGE,
      6,
    );
    try {
      const { link, time, left } = await this.#visit!.buy();
      this.#warranty = timeInWords(time);
      // Somebody may have broken in while the network was still at it.
      this.#guide.reword('break-in');
      this.#guide.reword('money-back');
      this.#scenery?.pay('101');
      void this.#scenery?.meter('101', left);
      this.#scenery?.tag('101 meter', '40 XLM wait');
      guide.done('buy', {
        happened: `You own 10,000 BYBOOK. The seller got 10 XLM, and 40 wait with a [contract] for ${this.#warranty}.`,
        means: 'If anybody makes more BYBOOK in that time, the 40 XLM come back to you.',
        proofs: [['Your purchase', link]],
        stamp: 'Bought',
      });
    } catch (error) {
      if (this.#doors['101']!.worked('partner') || this.#doors['101']!.worked('coin')) {
        guide.done('buy', {
          happened: 'The contract did not sell you any.',
          means:
            'Somebody has broken the promise already, and with a broken promise it sells none.',
        });
      } else {
        guide.fail('buy', error, NOT_THE_LOCK, [['Try again', () => void this.#buy()]]);
      }
    }
  }

  async #moneyBack(): Promise<void> {
    const guide = this.#guide;
    if (guide.phase('money-back') === 'working') return;
    guide.work(
      'money-back',
      'The contract looks at the pot. Nobody has to tell it what happened.',
      NEXT_PAGE,
      6,
    );
    try {
      const settled = await this.#visit!.settle('101');
      if (!settled) {
        guide.done('money-back', {
          happened: 'You did not buy any, so nothing of yours is waiting here.',
          means:
            'Whoever had bought some with a [warranty] would now get 40 of 50 XLM back, and keep the tokens.',
        });
        return;
      }
      const { held, link } = settled;
      this.#scenery?.payBack('101', !held);
      this.#scenery?.tag('101 meter', undefined);
      if (held) {
        guide.done('money-back', {
          happened: 'Your warranty was over before the promise broke, so the seller got the rest.',
          means: `A [warranty] covers a certain time. This one was ${this.#warranty} long.`,
          proofs: [['The end of the warranty', link]],
        });
        return;
      }
      guide.done('money-back', {
        happened: '40 of your 50 XLM are back, and you keep the 10,000 BYBOOK.',
        means:
          'The usual lock did not hold. It cost you 10 XLM instead of 50. Next door is a better lock.',
        proofs: [['Your money back', link]],
        stamp: 'Paid back',
      });
      this.#summary.set('Warranty', ['The buyer got 40 of 50 XLM back.', link]);
      this.#conclude();
    } catch (error) {
      guide.fail('money-back', error, NOT_THE_LOCK, [['Try again', () => void this.#moneyBack()]]);
    }
  }

  // ---- 3 and 6. The thief ----

  #tryAll(room: RoomNumber): void {
    const door = this.#doors[room]!;
    for (const thing of door.things) this.#try(door, thing);
  }

  #try(door: Door, thing: Hung): void {
    if (thing.state !== 'free') return;
    thing.state = 'in line';
    thing.button.ariaDisabled = 'true';
    thing.fate.textContent = 'Waits its turn';
    if (door.waiting++ === 0) {
      door.trouble = undefined;
      door.work = this.#guide.work(door.step, thing.now, NEXT_PAGE, 9);
    } else {
      door.work?.longer(4);
    }
    // All of them are sent at once. Only the coin waits for the partner: two cannot take one pot.
    const before = thing.item === 'coin' ? door.answers.get('partner') : undefined;
    const answer = Promise.resolve(before)
      .catch(() => {})
      .then(() => this.#visit!.try(door.room, thing.item));
    answer.catch(() => {});
    door.answers.set(thing.item, answer);
    door.line = door.line.then(async () => {
      await this.#show(door, thing, answer);
      if (--door.waiting === 0) await this.#judge(door);
    });
  }

  /** Shows one try, from the rail to the door and what comes of it. */
  async #show(door: Door, thing: Hung, answer: Promise<Outcome>): Promise<void> {
    const { room } = door;
    const { button, fate, hook, item, name } = thing;
    door.work?.say(thing.now);
    fate.textContent = 'At the door';
    button.classList.add('trying');
    try {
      const id = `${room} ${item}`;
      const outcome = await (this.#scenery?.tryOn(room, id, door.outcomes.size, answer) ?? answer);
      thing.state = 'tried';
      door.outcomes.set(item, outcome);
      const { works, link, made, potTaken } = outcome;
      hook.className = works ? 'works' : 'dud';
      const why = el('span', { className: 'why' }, thing.dud);
      const no = el('span', { className: 'no' }, 'Refused. ');
      fate.replaceChildren(...(works ? [`It works: ${pretty(made)} more`] : [no, why]));
      if (link) hook.append(away(link, 'proof'));
      button.ariaLabel = `${name}: ${fate.textContent}`;
      if (potTaken) this.#scenery?.tag(`${room} window`, 'Taken', true);
      if (works) void this.#count(room);
    } catch (error) {
      thing.state = 'free';
      button.ariaDisabled = 'false';
      fate.textContent = 'No answer. Try again';
      door.trouble = error;
    } finally {
      button.classList.remove('trying');
    }
  }

  /** The number over the door comes from the network, a few seconds later. */
  async #count(room: RoomNumber): Promise<void> {
    try {
      const units = await this.#visit!.count(room);
      this.#scenery?.tag(`${room} door`, `${pretty(units)} ${TOKENS[room]}`, units > MILLION);
    } catch {
      // The old number is wrong by now, and nobody knows the new one.
      this.#scenery?.tag(`${room} door`, `More ${TOKENS[room]} than promised`, true);
    }
  }

  /** Nobody is at the door any more. What do the tries so far say? */
  async #judge(door: Door): Promise<void> {
    const { room, step, trouble, outcomes, things } = door;
    const guide = this.#guide;
    const all: [string, () => void] = ['Try the others', () => this.#tryAll(room)];
    if (trouble) {
      guide.fail(step, trouble, NOT_THE_LOCK, [['Try again', all[1]]]);
      return;
    }
    if (room === '101') {
      const told = broken(door);
      if (told) {
        // With a broken promise the contract sells none, so it stays like this.
        if (!this.#warranty) {
          guide.reword('break-in', BOUGHT_NONE['break-in']);
          guide.reword('money-back', BOUGHT_NONE['money-back']);
        }
        guide.done(step, told);
        this.#summary.set('101', [
          'The usual lock: more was made, and the pot paid 100 XLM for it.',
          told.proofs?.[0]?.[1],
        ]);
        this.#conclude();
      } else {
        guide.done(step, { ...refused(outcomes.size), go: all });
      }
      return;
    }
    if (outcomes.size < things.length) {
      guide.done(step, { ...refused(outcomes.size), go: all });
      return;
    }
    const told: Told = {
      happened: 'Six tries, no way in. The 100 XLM are still there.',
      means:
        'The promise of SEALED holds. When the minute of the [warranty] is over, the seller gets the 40 XLM that were held back.',
      // These two worked in 101. Most of the others are refused before they reach the ledger.
      proofs: [
        ['The partner is refused', outcomes.get('partner')?.link],
        ['The offer is gone', outcomes.get('coin')?.link],
      ],
      stamp: 'No way\u00a0in',
    };
    this.#summary.set('102', [
      'Dudkey’s lock: six tries, no way in.',
      outcomes.get('partner')?.link,
    ]);
    this.#conclude();
    guide.done(step, told);
    try {
      // Nobody has to wait for this. The slip says it when it has happened.
      const settled = await this.#visit!.settle('102');
      if (!settled?.held) return;
      this.#scenery?.payBack('102', false);
      this.#scenery?.tag('102 meter', undefined);
      told.means =
        'The promise of SEALED holds. The minute of the [warranty] is over, so the seller got the 40 XLM that were held back.';
      told.proofs?.push(['The end of the warranty', settled.link]);
      guide.done(step, told);
    } catch {
      // The lock held, and that is what this step is about. The rest can wait for another day.
    }
  }

  // ---- 5. The team in 102 ----

  async #seal(): Promise<void> {
    const guide = this.#guide;
    if (guide.phase('seal') === 'working') return;
    const work = guide.work('seal', '', NEXT_PAGE, 55, [
      'Look for everything that still opens the door',
      'Change the lock: old keys and old letters count no more',
      'Clear out what is left',
      'Put 100 XLM in the window',
      'Melt the last key: it turns itself off',
      'Look again',
    ]);
    const links: Partial<Record<(typeof SEAL)[number], string>> = {};
    // The network goes ahead. The list follows what there is to see, one thing after the other.
    let scene = Promise.resolve();
    try {
      for await (const { step, count, link } of this.#visit!.seal()) {
        if (link) links[step] = link;
        const words =
          step === 'find' && count
            ? `Found ${count} of the five. An old letter is on no list`
            : undefined;
        scene = scene
          .then(() => this.#work(step))
          .then(() => work.tick(SEAL.indexOf(step), link, words));
      }
      await scene;
    } catch (error) {
      await scene;
      const hint = 'The locksmith goes on where this stopped.';
      guide.fail('seal', error, hint, [['Call again', () => void this.#seal()]]);
      return;
    }
    void this.#scenery?.full('102', true);
    void this.#scenery?.meter('102', 60);
    this.#scenery?.tag('102 meter', '40 XLM wait');
    guide.done('seal', {
      happened:
        'All old keys are off, the leftovers are gone, 100 XLM lie in the window, and the last key turned itself off.',
      means:
        'Nobody can make more SEALED now, not even its team. Whoever shows otherwise takes the money. Meanwhile a test buyer has bought some, with a [warranty] of one minute. 40 XLM of that price wait in the meter.',
      proofs: [
        ['The new lock', links.swap],
        ['The money', links.pot],
        ['The last key', links.lock],
      ],
      stamp: 'Sealed',
    });
  }

  /** What the locksmith does at the door of 102. */
  async #work(step: (typeof SEAL)[number]): Promise<void> {
    if (step === 'swap') await this.#scenery?.work('102');
    if (step === 'pot') {
      await this.#scenery?.fill('102');
      this.#scenery?.tag('102 window', '100 XLM');
    }
    if (step === 'lock') {
      const { look } = THINGS.find(({ item }) => item === 'locksmith')!;
      await this.#scenery?.melt('102', look(this.#visit!.teeth('102', 'locksmith'), '102'));
    }
  }

  // ---- 7. Any token of the real network ----

  async #look(text: string): Promise<void> {
    const turn = ++this.#looked;
    const guide = this.#guide;
    this.#clear();
    guide.work(
      'look',
      'We read who can still make more of it.',
      'This is the real network. Nothing is sent.',
      12,
    );
    try {
      const { look, loot } = await network();
      const { token, report } = await look(text);
      if (turn !== this.#looked) return;
      const told = this.#found(token, report);
      // For a token that is still open this would only help a thief.
      if (report.ways.length > 0) return;
      const xlm = await loot(token).catch(() => 0n);
      if (turn !== this.#looked || xlm === 0n) return;
      told.means += ` It should be more than ${rough(xlm)} XLM, because new ones would sell for that right now.`;
      guide.done('look', told);
    } catch (error) {
      if (turn !== this.#looked) return;
      const another: Choice = ['Try another', () => this.#another()];
      if (error instanceof NoToken) {
        // Asking for the same once more would not help.
        const hint = 'Copy both from any explorer, or pick one of the examples.';
        guide.fail('look', error, hint, [another]);
        return;
      }
      const hint =
        'It may be too busy, or this computer is not online. Nothing is wrong with the token.';
      const again: Choice = ['Try again', () => void this.#look(text)];
      guide.fail('look', error, hint, [again, another]);
    }
  }

  #found(token: Asset, report: Report): Told {
    const code = called(token);
    const { ways, complete, supply, promised, namesake } = report;
    const shown = ways.slice(0, 4);
    const things = shown.map((way) => {
      const [name, about] = shortly(way);
      const words = el('span', { className: 'fate' }, about);
      const label = el('span', { className: 'name' }, el('b', {}, name), words);
      return el('div', {}, el('div', { className: 'thing' }, label));
    });
    $('#rail-103').replaceChildren(...things);
    shown.forEach((way, i) => {
      const button = things[i]!.firstElementChild as HTMLElement;
      this.#scenery?.hang(`103 ${i}`, lookOf(way), button, $('#rail-103'));
    });
    void this.#scenery?.full('103', ways.length === 0);
    void this.#scenery?.ajar('103', ways.length > 0);
    this.#scenery?.tag('103 door', `${rounded(supply)} ${code}`);

    // Anybody can use a name again, and most people only look at the name.
    const other = takenFor(report.token, namesake);
    const careful = other ? `Careful, this is not the ${other}. ` : '';
    const says = promised ? ` ${promiseInWords(promised, report)}` : '';
    const how = ways.length === 1 ? 'one way' : `${ways.length} ways`;
    const told: Told =
      ways.length > 0
        ? {
            happened: `${careful}There ${ways.length === 1 ? 'is' : 'are'} ${how} to make more ${code}. ${sentence(ways[0]!, code)}${says}`,
            means: meaning(ways[0]!),
            stamp: ways.some(isMeant) ? 'Open' : 'Left open',
            bad: true,
          }
        : {
            happened: `${careful}We found no way to make more ${code}${complete ? '' : ' so far'}.${says}`,
            means: `Its lock seems to hold${complete ? '' : ', but the network keeps no list of old allowances'}. Anybody can put money on it, as soon as the [contract] has been audited.`,
            stamp: 'No\u00a0key found',
          };
    told.proofs = [[`Everything about ${code}`, pageOf(token)]];
    told.other = ['Look at another', () => this.#another()];
    this.#guide.done('look', told);
    this.#summary.set('103', [
      ways.length > 0 ? `${code}: ${how} to make more.` : `${code}: no key found.`,
      pageOf(token),
    ]);
    this.#conclude();
    return told;
  }

  /** The field again, for the next token. */
  #another(): void {
    this.#looked++; // What is still on its way belongs to the token before.
    this.#clear();
    this.#guide.reset('look');
    $('#token').focus({ preventScroll: true });
  }

  #clear(): void {
    for (let i = 0; i < 4; i++) this.#scenery?.take(`103 ${i}`);
    $('#rail-103').replaceChildren();
    void this.#scenery?.full('103', false);
    void this.#scenery?.ajar('103', false);
    this.#scenery?.tag('103 door', undefined);
  }

  // ---- The road ----

  /** What has been shown so far, by the visitor or by the recorded run. */
  #conclude(): void {
    const place = $('#proved');
    const steps: [string, StepId, string][] = [
      ['101', 'break-in', 'Nobody has broken in yet.'],
      ['Warranty', 'money-back', 'No money back yet.'],
      ['102', 'try-again', 'The new lock is still untried.'],
      ['103', 'look', 'No real token looked up yet.'],
    ];
    const lines = steps.map(([name, id, missing]) => {
      const [words, proof] = this.#summary.get(name) ?? [];
      const text = el('dd', {}, words ?? missing, ' ');
      if (proof) text.append(away(proof, name === '103' ? 'its page' : 'proof'));
      if (!words) {
        const go = el('button', { className: 'plain', type: 'button' }, 'Go there');
        go.onclick = () => this.#guide.open(id);
        text.append(go);
      }
      return el('div', { className: words ? 'row' : 'row open' }, el('dt', {}, name), text);
    });
    place.replaceChildren(...lines);
    $('#proved-all').hidden = this.#summary.size === 0;
    $('#proved-none').hidden = this.#summary.size > 0;
  }

  /** Every transaction of the visit, for the last stop. */
  #register(entry: Entry): void {
    this.#entries++;
    $('#register').append(line(entry.what, entry));
    $('#entries').textContent = String(this.#entries);
  }
}

/** Whether this tab has seen a visit before. The keys of a visit are gone with its page. */
const BEGUN = 'dudkey visit';

function began(): void {
  try {
    sessionStorage.setItem(BEGUN, 'yes');
  } catch {
    // Then nobody hears of it after a reload.
  }
}

function hasBegun(): boolean {
  try {
    return sessionStorage.getItem(BEGUN) !== null;
  } catch {
    return false;
  }
}

/** What the slip says once somebody got into 101, or nothing if nobody did. */
function broken(door: Door): Told | undefined {
  const [partner, coin] = [door.worked('partner'), door.worked('coin')];
  if (!partner && !coin) return undefined;
  const link = (item: Item) => door.outcomes.get(item)?.link;
  const who = partner
    ? coin
      ? 'The old partner\u2019s key made 0.0000001 BYBOOK, and the forgotten [offer] sold 5,000 more.'
      : 'The old partner\u2019s key made 0.0000001 BYBOOK more.'
    : 'The forgotten [offer] sold 5,000 new BYBOOK.';
  const why = partner
    ? 'The team once gave a partner an [allowance], and this lock does not take it back.'
    : 'This lock does not close the offers of the team.';
  return {
    happened: `${who} That should have been impossible.`,
    means: `${why} Even the [smallest piece|unit] too many breaks the promise. The [contract] saw it and paid the 100 XLM to you, the thief. Nobody had to judge.`,
    proofs: [
      ...(partner ? [['The piece, and the payout', link('partner')] as [string, string]] : []),
      ...(coin ? [['5,000 more', link('coin')] as [string, string]] : []),
    ],
    stamp: 'Broken in',
    bad: true,
  };
}

const refused = (tries: number): Told => ({
  happened: tries === 1 ? 'The network refused it.' : `The network refused all ${tries}.`,
  means:
    'It checks every signature by itself. Something that was turned off opens nothing any more.',
});

/** The page that says all about a token of the real network. */
const pageOf = (token: Asset) => `./token/?${token.getCode()}-${token.getIssuer()}&mainnet`;

/** A way in, in as few words as fit below a key. */
function shortly(way: Way): [name: string, about: string] {
  switch (way.way) {
    case 'sign':
      return way.signers.length > 1
        ? [`${way.signers.length} signers`, `${whoCan(way)} can make any amount`]
        : ['One key', 'can make any amount'];
    case 'reopen':
      return ['The deleted issuer', 'can come back'];
    case 'admin':
      return ['Another contract', `${shorten(way.who)} may make more`];
    case 'offer':
      return [
        'An open offer',
        `${rounded(way.amount)} more for ${Number(way.price)} ${called(way.wants)} each`,
      ];
    case 'allowance':
      return ['An allowance', `${shorten(way.spender)} may make ${rounded(way.amount)}`];
  }
}

/** The first way in as a sentence. */
function sentence(way: Way, code: string): string {
  switch (way.way) {
    case 'sign':
      return way.signers.length > 1
        ? `${way.signers.length} people or machines hold a key. ${capital(whoCan(way))} can make any amount.`
        : 'Whoever has its key can make any amount.';
    case 'reopen':
      return 'The account behind it was deleted, and its owner can open it again.';
    case 'admin':
      return 'Another contract may make more.';
    case 'offer':
      return `An offer that was open when the lock closed still sells up to ${rounded(way.amount)} new ${code}.`;
    case 'allowance':
      return `Somebody may still make up to ${rounded(way.amount)}.`;
  }
}

/** Whether a team may well want it this way. An old offer is something that it forgot. */
const isMeant = ({ way }: Way) => way === 'sign' || way === 'admin';

/** What it says about the lock that somebody can get in this way. */
function meaning({ way }: Way): string {
  switch (way) {
    case 'sign':
      return 'Its [issuer] is open. For a token that is meant to grow, such as a stablecoin, that is normal. For one with a fixed supply it is not.';
    case 'admin':
      return 'Its [issuer] is locked, but another contract has the right to make more. Its code decides how much. That can be the plan of the team, and it is no fixed supply.';
    case 'reopen':
      return 'Deleting the [issuer] looks like the best lock of all, and it is none.';
    default:
      return 'Its [issuer] is locked, and more can be made all the same. It is what you saw in 101.';
  }
}

/** How a way in looks when it hangs on the rail. */
function lookOf(way: Way): Look {
  if (way.way === 'offer') return { kind: 'coin' };
  const [who, bow, metal, small]: [string, Look['bow'], string, string] =
    way.way === 'sign'
      ? [
          way.signers[0]!.key,
          'round',
          '#d9a850',
          way.signers.length > 1 ? `${way.signers.length} signers` : 'Signer',
        ]
      : way.way === 'admin'
        ? [way.who, 'square', '#cdd2d0', 'Contract']
        : way.way === 'allowance'
          ? [way.spender, 'clover', '#c57f55', 'Allowance']
          : ['reopen', 'round', '#8a7a5c', 'Deleted'];
  const teeth = new TextEncoder().encode(who.padEnd(32, who));
  return {
    kind: 'key',
    bow,
    metal,
    teeth,
    fob: { colour: '#b5482f', ink: '#fbf1dc', big: '103', small },
  };
}
