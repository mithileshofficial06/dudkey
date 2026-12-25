/** The visit: what the page says, what it sends to the network, and what the motel shows of it. */

import { pretty } from '../../src/amount.ts';
import type { Findings, Way } from '../../src/find.ts';
import type { Step } from '../../src/seal.ts';
import type { Look } from './scene/props.ts';
import type { Scenery } from './scenery.ts';
import type { Entry, Item, Outcome, RoomNumber, Stay } from './stay.ts';

/** The network part is large. It loads while the visitor looks at the sign. */
const network = import('./stay.ts');

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

const FOBS: Record<RoomNumber, { colour: string; ink: string }> = {
  '101': { colour: '#d9a13b', ink: '#3a2210' },
  '102': { colour: '#1f7d78', ink: '#fbf1dc' },
};

interface Offered {
  item: Item;
  name: string;
  /** What to say when the ledger refuses it. */
  dud: string;
  look: (stay: Stay, room: RoomNumber) => Look;
}

const key =
  (
    bow: Look['bow'],
    metal: string,
    small: string,
    whose: (stay: Stay, room: RoomNumber) => Uint8Array,
  ) =>
  (stay: Stay, room: RoomNumber): Look => ({
    kind: 'key',
    bow,
    metal,
    teeth: whose(stay, room),
    fob: { ...FOBS[room], big: room, small },
  });
const keyOf = (stay: Stay, room: RoomNumber) => stay.suites[room]!.room;

const OFFERED: Offered[] = [
  {
    item: 'master',
    name: 'Master key',
    dud: 'The master key counts for nothing now.',
    look: key('round', '#d9a850', 'Master', (stay, room) =>
      keyOf(stay, room).master.rawPublicKey(),
    ),
  },
  {
    item: 'coSigner',
    name: 'Second signer\u2019s key',
    dud: 'The second signer was taken off the list.',
    look: key('square', '#cdd2d0', 'Second signer', (stay, room) =>
      keyOf(stay, room).coSigner.rawPublicKey(),
    ),
  },
  {
    item: 'letter',
    name: 'Payment signed before the lock',
    dud: 'It was signed in time, but the ledger checks the key when the letter arrives.',
    look: () => ({ kind: 'letter' }),
  },
  {
    item: 'partner',
    name: 'Old partner\u2019s key',
    dud: 'The allowance was taken back before the last key was turned off.',
    look: key('clover', '#c57f55', 'Partner', (stay, room) =>
      keyOf(stay, room).partner.rawPublicKey(),
    ),
  },
  {
    item: 'coin',
    name: 'Coin for the old offer',
    dud: 'The offer was cancelled. The machine gave the coin back.',
    look: () => ({ kind: 'coin' }),
  },
  {
    item: 'locksmith',
    name: 'Copy of the last key',
    dud: 'It locked the door and turned itself off. A copy is no better.',
    look: key('hexagon', '#6d7880', 'Last key', (stay) => stay.fresh.rawPublicKey()),
  },
];

export class Story {
  readonly #scenery: Scenery | undefined;
  #stay: Stay | undefined;
  /** Keys are tried one after the other, like at a real door. */
  #door: Promise<void> = Promise.resolve();
  readonly #tried: Record<RoomNumber, Item[]> = { '101': [], '102': [] };
  #looked = 0;

  constructor(scenery: Scenery | undefined) {
    this.#scenery = scenery;
    $('#bell').addEventListener('click', () => void this.#checkIn());
    $('#locksmith').addEventListener('click', () => void this.#seal());
    $('#look').addEventListener('submit', (event) => {
      event.preventDefault();
      void this.#look($<HTMLInputElement>('#token').value);
    });
    $('.examples').addEventListener('click', ({ target }) => {
      const { token } = (target as HTMLElement).dataset;
      if (!token) return;
      $<HTMLInputElement>('#token').value = token;
      void this.#look(token);
    });
  }

  // ---- The office ----

  async #checkIn(): Promise<void> {
    const bell = $<HTMLButtonElement>('#bell');
    if (bell.ariaDisabled === 'true') return;
    bell.ariaDisabled = 'true';
    this.#scenery?.ring();
    const name = bell.querySelector<HTMLElement>('.name')!;
    name.textContent = 'One moment';
    $('#stop-office .before').hidden = true;
    const log = $('#checkin-log');
    log.replaceChildren(waiting('Filling a purse from the testnet tap'));
    $('#register').replaceChildren();

    const { Stay } = await network;
    const stay = new Stay((entry) => {
      this.#register(entry);
      $('#checkin-log .waits')?.before(line(entry.what, entry));
      this.#scenery?.addKey();
    });
    try {
      await stay.checkIn((next) => {
        const pending = $('#checkin-log .waits');
        if (pending) pending.firstElementChild!.textContent = next;
        log.scrollTop = log.scrollHeight;
      });
    } catch (error) {
      $('#checkin-log .waits')?.replaceWith(sorry(error, 'Ring again to start over.'));
      name.textContent = 'Ring again';
      bell.ariaDisabled = 'false';
      return;
    }
    log.replaceChildren();
    $('#checked-in').hidden = false;
    this.#stay = stay;
    this.#offer(
      '101',
      OFFERED.filter(({ item }) => item !== 'locksmith'),
    );
    name.textContent = 'Welcome';
    for (const element of document.querySelectorAll('.closed')) element.classList.remove('closed');
    $('#to-101').focus({ preventScroll: true });
  }

  // ---- The rooms ----

  #offer(room: RoomNumber, things: Offered[]): void {
    const stay = this.#stay!;
    const rail = $(`#rail-${room}`);
    rail.replaceChildren();
    for (const thing of things) {
      const fate = el('span', { className: 'fate' });
      const button = el(
        'button',
        { className: 'thing', type: 'button' },
        el('span', { className: 'name' }, thing.name, fate),
      );
      rail.append(button);
      this.#scenery?.hang(`${room} ${thing.item}`, thing.look(stay, room), button);
      button.addEventListener('click', () => this.#queue(room, thing, button, fate));
    }
    $(`#all-${room}`).onclick = () =>
      rail.querySelectorAll('button').forEach((button) => button.click());
  }

  #queue(room: RoomNumber, thing: Offered, button: HTMLElement, fate: HTMLElement): void {
    if (button.ariaDisabled === 'true') return;
    button.ariaDisabled = 'true';
    fate.textContent = 'in line';
    this.#door = this.#door.then(async () => {
      fate.textContent = 'trying';
      const stay = this.#stay!;
      const count = this.#tried[room].length;
      const answer = stay.try(room, thing.item);
      try {
        const id = `${room} ${thing.item}`;
        const outcome = await (this.#scenery?.tryOn(room, id, count, answer) ?? answer);
        this.#tried[room].push(thing.item);
        button.classList.add(outcome.works ? 'works' : 'dud');
        fate.textContent = outcome.works ? 'gets in' : 'dud';
        this.#tell(room, thing, outcome);
      } catch (error) {
        button.ariaDisabled = 'false';
        fate.textContent = 'try again';
        $(`#answer-${room}`).replaceChildren(
          ...sorry(error, 'That was the network, not the lock.').childNodes,
        );
      }
    });
  }

  #tell(room: RoomNumber, thing: Offered, outcome: Outcome): void {
    const { works, said, link, made, potTaken } = outcome;
    const token = room === '101' ? 'BYBOOK' : 'SEALED';
    const words = works
      ? [
          el('b', {}, `${pretty(made)} more ${token}. `),
          thing.item === 'coin'
            ? 'The offer was open when the lock closed, and it still sells.'
            : 'The partner had an allowance, and no guide mentions those.',
          potTaken ? ' The 100 XLM went to whoever showed it.' : '',
          ' ',
        ]
      : [el('span', { className: 'duds' }, `Refused: ${said}. `), thing.dud, ' '];
    $(`#answer-${room}`).replaceChildren(
      ...words,
      ...(link ? [away(link, 'See it on the ledger')] : []),
    );
    // From here on the answers tell the story.
    if (room === '101') $('#stop-101 .intro').hidden = true;
    else $('#seal-log').hidden = true;

    const { supply, pot } = this.#stay!.suites[room]!;
    change($(`#tally-${room} .supply`), pretty(supply));
    if (pot)
      change($(`#tally-${room} .pot`), pot.state === 'open' ? `${pretty(pot.xlm)} XLM` : 'taken');

    const tried = this.#tried[room];
    if (room === '101') {
      if (tried.some((item) => item === 'partner' || item === 'coin')) $('#to-102').hidden = false;
      if (tried.length === OFFERED.length - 1) $('#stop-101 .row').hidden = true;
    } else if (tried.length === OFFERED.length) {
      $('#ask-102').hidden = true;
      $('#answer-102').replaceChildren(
        el('b', {}, 'Six tries, no way in. '),
        'The 100 XLM stay in the window for whoever finds a seventh. ',
        away(this.#stay!.potLink, 'See the pot'),
      );
      $('#to-103').hidden = false;
    }
  }

  /** The locksmith works on 102. */
  async #seal(): Promise<void> {
    const stay = this.#stay;
    if (!stay) return;
    const button = $<HTMLButtonElement>('#locksmith');
    $('#stop-102 .intro').hidden = button.hidden = true;
    const log = $('#seal-log');
    log.replaceChildren(waiting(NEXT.start));
    const tell = (step: Step) => {
      const { what, next, links } = this.#sealStep(stay, step);
      const pending = $('#seal-log .waits');
      pending.before(line(what, links[0] ? { ok: true, link: links[0] } : { ok: true }));
      if (next) pending.firstElementChild!.textContent = next;
      else pending.remove();
    };
    try {
      for await (const step of stay.callLocksmith()) {
        if (step.step === 'swap') this.#scenery?.work('102');
        if (step.step === 'pot') this.#scenery?.fill('102');
        if (step.step === 'lock') {
          const { look } = OFFERED.find(({ item }) => item === 'locksmith')!;
          await this.#scenery?.melt('102', look(stay, '102'));
        }
        tell(step);
        if (step.step === 'pot') change($('#tally-102 .pot'), '100 XLM');
      }
    } catch (error) {
      $('#seal-log .waits')?.replaceWith(
        sorry(error, 'Call again, the locksmith goes on where this stopped.'),
      );
      button.hidden = false;
      button.textContent = 'Call again';
      return;
    }
    this.#scenery?.full('102', true);
    this.#offer('102', OFFERED);
    $('#ask-102').hidden = false;
  }

  #sealStep(stay: Stay, step: Step): { what: string; next?: string; links: string[] } {
    const link = (answer: { hash?: string }) =>
      answer.hash ? [stay.net.link('tx', answer.hash)] : [];
    switch (step.step) {
      case 'find':
        return { what: `${count(step.ways.length)} in`, next: NEXT.find, links: [] };
      case 'swap':
        return {
          what: 'Old keys off, one new key on, offer gone',
          next: NEXT.swap,
          links: link(step.answer),
        };
      case 'clean':
        return {
          what: step.closed.length > 0 ? 'Allowance taken back' : 'Nothing else was left',
          next: NEXT.clean,
          links: step.answers.flatMap(link),
        };
      case 'pot':
        return { what: '100 XLM in the pot', next: NEXT.pot, links: link(step.answer) };
      case 'lock':
        return { what: 'The new key turned itself off', next: NEXT.lock, links: link(step.answer) };
      case 'check':
        return { what: 'Looked again: no way in', links: [] };
    }
  }

  // ---- Any token of the real network ----

  async #look(text: string): Promise<void> {
    const turn = ++this.#looked;
    const found = $('#found');
    $('#stop-103').classList.add('looked');
    this.#clear();
    found.replaceChildren(el('p', { className: 'waits' }, el('span', {}, 'Reading the ledger')));
    const { look } = await network;
    try {
      const { code, issuer, findings } = await look(text.trim());
      if (turn !== this.#looked) return;
      this.#show(code, issuer, findings);
    } catch (error) {
      if (turn === this.#looked) found.replaceChildren(...sorry(error, '').childNodes);
    }
  }

  #show(code: string, issuer: string, findings: Findings): void {
    const { ways, complete } = findings;
    const rail = el('div', { className: 'rail', id: 'rail-103' });
    const shown = ways.slice(0, 4);
    const things = shown.map((way) => {
      const thing = el(
        'div',
        { className: 'thing' },
        el('span', { className: 'name' }, shortly(way)),
      );
      rail.append(thing);
      return thing;
    });
    const verdict =
      ways.length > 0
        ? `${count(ways.length)} to make more ${code}`
        : `We found no way to make more ${code}`;
    const doubt = complete
      ? 'Allowances are counted too.'
      : 'An allowance from before last week could be missing: the network keeps no list of them.';
    $('#found').replaceChildren(
      el('h3', {}, verdict),
      ...(ways.length > 0 ? [rail] : []),
      el(
        'p',
        { className: 'small' },
        ...(ways.length > shown.length ? [`And ${ways.length - shown.length} more. `] : []),
        `Read at ledger ${findings.ledger.toLocaleString('en')}. ${doubt} `,
        away(`https://stellar.expert/explorer/public/asset/${code}-${issuer}`, 'The token'),
      ),
    );
    shown.forEach((way, i) => this.#scenery?.hang(`103 ${i}`, lookOf(way), things[i]!));
    this.#scenery?.full('103', ways.length === 0);
  }

  #clear(): void {
    for (let i = 0; i < 4; i++) this.#scenery?.take(`103 ${i}`);
    this.#scenery?.full('103', false);
  }

  /** Every transaction of the visit, for the last stop. */
  #register(entry: Entry): void {
    $('#register').append(line(entry.what, entry));
  }
}

const count = (ways: number) => (ways === 1 ? 'One way' : `${ways} ways`);

/** What the locksmith does next. */
const NEXT = {
  start: 'Looking for ways in',
  find: 'Changing the lock',
  swap: 'Clearing out what is left',
  clean: 'Putting money in the window',
  pot: 'Turning the last key off',
  lock: 'Looking again',
};

/** A way in, in as few words as fit below a key. */
function shortly(way: Way): string {
  const short = (address: string) => `${address.slice(0, 4)}...${address.slice(-4)}`;
  switch (way.way) {
    case 'sign':
      return way.signers.length > 1
        ? `${way.signers.length} signers still count`
        : 'One key still counts';
    case 'reopen':
      return 'The deleted issuer can come back';
    case 'admin':
      return `Contract ${short(way.who)} may mint`;
    case 'offer':
      return `Offer: ${round(way.amount)} more for ${Number(way.price)} ${way.wants.split(':')[0]} each`;
    case 'allowance':
      return `${short(way.spender)} may take ${round(way.amount)}`;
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

// ---- Small pieces of page ----

type Child = string | Node;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

const away = (href: string, text: string) =>
  el('a', { href, target: '_blank', rel: 'noopener' }, text);

/** One line in a log: what happened, and where to look it up. */
function line(what: string, { ok, link }: { ok: boolean; link?: string }): HTMLElement {
  const word = ok ? 'done' : 'refused';
  const end = link ? away(link, ok ? 'proof' : 'refused') : el('span', {}, word);
  if (!ok) end.className = 'no';
  return el('li', {}, el('span', {}, what), end);
}

const waiting = (what: string) =>
  el('li', { className: 'waits' }, el('span', {}, what), el('span', {}, ''));

function sorry(error: unknown, hint: string): HTMLElement {
  const { message } = error as Error;
  // Each browser has its own words for this, and the Stellar SDK passes them on.
  const unanswered = /failed to fetch|fetch failed|load failed|networkerror|network error/i;
  const said = unanswered.test(message) ? 'The network gave no answer' : message;
  return el(
    'li',
    { className: 'none' },
    el('span', {}, el('span', { className: 'duds' }, `${said}. `), hint),
  );
}

/** A large amount without its small change. */
const round = (units: bigint) => pretty(units > 10n ** 10n ? units - (units % 10n ** 7n) : units);

function change(element: HTMLElement, text: string): void {
  if (element.textContent === text) return;
  element.textContent = text;
  element.classList.remove('changed');
  // Reading the width makes the browser notice that the class was gone.
  void element.offsetWidth;
  element.classList.add('changed');
}
