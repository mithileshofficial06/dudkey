/**
 * The slips of paper that lead through the motel. Each step has one, always at the same place
 * and with the same rows: what you see, what you do and why, then what the network does, then
 * what happened and what it means.
 */

import { $, away, el } from './parts.ts';
import { PLAY, STEPS, type Step, type StepId, numberOf, stepOf } from './steps.ts';
import { STOPS, type Stop } from './walk.ts';
import { rich } from './words.ts';

/** What became of a step. */
export interface Told {
  happened: string;
  means: string;
  proofs?: [words: string, link: string | undefined][];
  /** What to look for behind these links, if it is not obvious. */
  hint?: string;
  stamp?: string;
  /** The rubber stamp is red if a promise was broken. */
  bad?: boolean;
  /** There is more to do before the step is done: what the button says, and what it does. */
  go?: Way;
  /** Something else that the visitor can do here. */
  other?: Way;
}

export type Way = [words: string, act: () => void];

interface Part {
  words: string;
  link?: string | undefined;
  done?: boolean;
}

/** Says what goes on while the network works. */
export interface Work {
  /** What happens now, what the page waits for, and for about how many seconds. */
  say(now: string, wait?: string, seconds?: number): void;
  /** Ticks something off on the list. `words` can say better what it was. */
  tick(at: number, link?: string, words?: string): void;
  /** There is more to wait for than it seemed at first. */
  longer(seconds: number): void;
  /** Something else that the visitor can do, because it takes long. */
  offer(way: Way): void;
}

interface Working {
  phase: 'working';
  now: string;
  wait: string;
  seconds: number;
  since: number;
  list: Part[];
  ways: Way[];
}
type State =
  | { phase: 'before' }
  | Working
  | { phase: 'after'; told: Told }
  | { phase: 'failed'; said: string; hint: string; ways: Way[] };
export type Phase = State['phase'];

/** Somebody who has never seen a ledger wants to know why nothing happens. */
export const NEXT_PAGE =
  'The network writes a new page of its [ledger] about every five seconds. What stands there is final.';

export class Guide {
  readonly #slips = new Map<Stop, HTMLElement>();
  readonly #shown = new Map<Stop, Step>();
  readonly #states = new Map<StepId, State>(STEPS.map(({ id }) => [id, { phase: 'before' }]));
  readonly #finished = new Set<StepId>();
  readonly #stamped = new Set<StepId>();
  readonly #acts = new Map<StepId, () => void>();
  /** Things that belong into the row "You do", such as a field. */
  readonly #tools = new Map<StepId, HTMLElement>();
  /** Other words for a step, where what somebody did before makes its own ones wrong. */
  readonly #instead = new Map<StepId, Partial<Step>>();
  readonly #go: (stop: Stop) => void;
  readonly #live = el('p', { className: 'heard', ariaLive: 'polite' });
  /** Set if everything on the slips happened on another day. */
  #day: string | undefined;
  /** Something to know as long as nobody has checked in. */
  note: string | undefined;
  /** Hears which step a slip shows now. */
  onShow: (step: Step, phase: Phase) => void = () => {};

  constructor(go: (stop: Stop) => void) {
    this.#go = go;
    document.body.append(this.#live);
    for (const stop of STOPS) {
      const slip = document.getElementById(`slip-${stop}`);
      const first = STEPS.find((step) => step.stop === stop);
      if (!slip || !first) continue;
      this.#slips.set(stop, slip);
      this.#shown.set(stop, first);
    }
  }

  /** What the button of a step does. A `tool` goes into the row "You do" and has its own. */
  on(id: StepId, act: () => void, tool?: HTMLElement): void {
    this.#acts.set(id, act);
    if (tool) this.#tools.set(id, tool);
  }

  /** The words of a step from its next slip on. Without `words` it has its own again. */
  reword(id: StepId, words: Partial<Step> = {}): void {
    this.#instead.set(id, words);
  }

  /** Writes all slips again. */
  draw(): void {
    for (const stop of this.#slips.keys()) this.#draw(stop);
    this.#mark();
  }

  /** From here on the slips tell what happened on that day. */
  replay(day: string): void {
    this.#day = day;
    this.draw();
  }

  /** Whoever looks at a token of the real network looks at it now, also in a recorded run. */
  #isPlayed({ id }: Step): boolean {
    return this.#day !== undefined && id !== 'look';
  }

  isDone(id: StepId): boolean {
    return this.#finished.has(id);
  }

  phase(id: StepId): Phase {
    return this.#states.get(id)!.phase;
  }

  shown(stop: Stop): Step | undefined {
    return this.#shown.get(stop);
  }

  /** Shows the slip of a step, and walks there if it is elsewhere. */
  open(id: StepId): void {
    const step = stepOf(id);
    if (this.#shown.get(step.stop) !== step) {
      this.#shown.set(step.stop, step);
      this.#draw(step.stop);
      this.#mark();
    }
    this.#go(step.stop);
  }

  /** The network has something to do. `list` names the parts, if there are several. */
  work(id: StepId, now: string, wait: string, seconds: number, list: string[] = []): Work {
    const state: Working = {
      phase: 'working',
      now,
      wait,
      seconds,
      since: performance.now(),
      list: list.map((words) => ({ words })),
      ways: [],
    };
    this.#set(id, state);
    this.#live.textContent = plain(`${now} ${list[0] ?? ''}`);
    const change = (what: () => void) => {
      if (this.#states.get(id) !== state) return;
      what();
      this.#refresh(id, state);
    };
    return {
      say: (words, why = state.wait, long) =>
        change(() => {
          Object.assign(state, { now: words, wait: why });
          if (long !== undefined) Object.assign(state, { seconds: long, since: performance.now() });
          this.#live.textContent = plain(words);
        }),
      tick: (at, link, words) =>
        change(() => {
          const part = state.list[at];
          if (!part) return;
          Object.assign(part, { done: true, link, words: words ?? part.words });
          this.#live.textContent = `${part.words}: done`;
        }),
      longer: (seconds) => change(() => (state.seconds += seconds)),
      offer: (way) => change(() => state.ways.push(way)),
    };
  }

  /** `told.go` is for a step that goes on. */
  done(id: StepId, told: Told): void {
    if (!told.go) this.#finished.add(id);
    this.#set(id, { phase: 'after', told });
    this.#live.textContent = plain(`${told.happened} ${told.means}`);
  }

  /** It did not work, and that was not the point. */
  fail(id: StepId, error: unknown, hint: string, ways: Way[]): void {
    const said = `${(error as Error).message}.`;
    this.#set(id, { phase: 'failed', said, hint, ways });
    this.#live.textContent = `${said} ${hint}`;
  }

  /** Back to the start, for one more try. */
  reset(id: StepId): void {
    this.#stamped.delete(id);
    this.#set(id, { phase: 'before' });
  }

  #set(id: StepId, state: State): void {
    this.#states.set(id, state);
    const step = stepOf(id);
    // The visitor may look at another step of the same room by now.
    this.#draw(step.stop);
    // Other rooms say what has to come first, and whether that is on its way.
    for (const [stop, shown] of this.#shown) {
      if (stop !== step.stop && shown.after === id) this.#draw(stop);
    }
    this.#mark();
  }

  // ---- One slip ----

  #draw(stop: Stop): void {
    const slip = this.#slips.get(stop)!;
    const step = this.#shown.get(stop)!;
    const state = this.#states.get(step.id)!;
    const had = slip.contains(document.activeElement);
    const paper = el('div', { className: 'paper', tabIndex: -1 });
    if (this.#isPlayed(step)) {
      paper.append(taped(this.#day!));
    }
    paper.append(this.#head(step), this.#body(step, state), this.#foot(step, state));
    slip.replaceChildren(this.#stubs(stop, step), paper);
    slip.dataset.phase = state.phase;
    if (state.phase === 'after' && state.told.stamp) {
      const { stamp, bad } = state.told;
      const mark = el('p', { className: bad ? 'stamp' : 'stamp good', ariaHidden: 'true' }, stamp);
      // It comes down once, not again when there is news.
      mark.classList.toggle('dry', this.#stamped.has(step.id));
      this.#stamped.add(step.id);
      paper.append(mark);
    }
    // Whoever came by keyboard goes on where the button was.
    if (had) {
      (paper.querySelector<HTMLElement>('.foot .arrow') ?? paper).focus({ preventScroll: true });
    }
    this.onShow(step, state.phase);
  }

  /** The same slip with news on it. */
  #refresh(id: StepId, state: Working): void {
    const step = stepOf(id);
    if (this.#shown.get(step.stop) !== step) return;
    const slip = this.#slips.get(step.stop)!;
    slip.querySelector('.rows')?.replaceWith(this.#body(step, state));
    slip.querySelector('.foot')?.replaceWith(this.#foot(step, state));
  }

  /** The upper edge: the title of this step, and the numbers of the others in the same room. */
  #stubs(stop: Stop, now: Step): HTMLElement {
    const stubs = STEPS.filter((step) => step.stop === stop).map((step) => {
      const number = el('b', {}, String(numberOf(step.id)));
      const done = this.isDone(step.id);
      const name = [done ? 'stub done' : 'stub', step === now && 'now'].filter(Boolean).join(' ');
      if (step === now) {
        return el('li', { className: name }, el('h3', {}, number, ' ', step.title));
      }
      const button = el('button', { type: 'button', title: step.title }, number);
      button.ariaLabel = `Step ${numberOf(step.id)}, ${step.title}${done ? ', done' : ''}`;
      button.onclick = () => this.open(step.id);
      return el('li', { className: name }, button);
    });
    return el('ol', { className: 'stubs' }, ...stubs);
  }

  /** A step with the words that are true for this visitor. */
  #words(step: Step): Step {
    return { ...step, ...this.#instead.get(step.id) };
  }

  #head({ id, role }: Step): HTMLElement {
    const where = `Step ${numberOf(id)} of ${STEPS.length}`;
    return el('p', { className: 'head' }, el('span', {}, role), el('span', {}, where));
  }

  #body(step: Step, state: State): HTMLElement {
    switch (state.phase) {
      case 'before': {
        const { see, act: does, why } = this.#words(step);
        const act = row('You do', does);
        const tool = this.#tools.get(step.id);
        if (tool) act.lastElementChild!.append(tool);
        const all = [row('You see', see), act, row('Why', counted(why))];
        const news = this.note && step.id !== 'look' && !this.isDone('check-in');
        return rows(...(news ? [row('News', this.note!)] : []), ...all);
      }
      case 'working': {
        const { now, wait, list } = state;
        const first = list.findIndex(({ done }) => !done);
        const parts = list.map(({ words, link, done }, at) => {
          const line = el('li', {}, el('span', {}, words), ...(link ? [away(link, 'proof')] : []));
          line.className = done ? 'done' : at === first ? 'doing' : '';
          return line;
        });
        const doing = row('Now', now);
        if (parts.length > 0) {
          doing.lastElementChild!.append(el('ol', { className: 'ticks' }, ...parts));
        }
        // Nobody waits for something that has happened already.
        return this.#isPlayed(step) ? rows(doing) : rows(doing, row('Waiting', wait));
      }
      case 'after': {
        const { happened, means, proofs = [], hint } = state.told;
        const links = proofs.flatMap(([words, link]) => (link ? [away(link, words)] : []));
        const proof = row('Proof', '');
        proof.lastElementChild!.append(...links);
        if (hint) proof.lastElementChild!.append(el('p', { className: 'hint' }, hint));
        const all = [row('What happened', happened), row('What it means', means)];
        return rows(...all, ...(links.length > 0 ? [proof] : []));
      }
      case 'failed':
        return rows(row('Sorry', state.said), row('What now', state.hint));
    }
  }

  #foot(step: Step, state: State): HTMLElement {
    const foot = el('div', { className: 'foot' });
    const words = this.#words(step);
    const button = ([words, act]: Way, quiet = false) => {
      const one = el('button', { className: 'arrow', type: 'button' }, words);
      if (quiet) one.classList.add('quiet');
      one.onclick = act;
      foot.append(one);
    };
    const takes = () => foot.append(el('span', { className: 'takes' }, `Takes ${step.takes}`));
    switch (state.phase) {
      case 'before':
        if (step.after && !this.isDone(step.after)) {
          const first = stepOf(step.after);
          const soon = this.phase(first.id) === 'working';
          const why = soon ? `Step ${numberOf(first.id)} is still going on` : step.before!;
          button([why, () => this.open(first.id)], true);
        } else if (!this.#tools.has(step.id)) {
          const played = this.#isPlayed(step);
          button([played ? PLAY : words.button, () => this.#acts.get(step.id)?.()]);
          if (!played) takes();
        }
        break;
      case 'working':
        if (state.ways.length === 0) {
          foot.append(bar(state, this.#isPlayed(step) ? 'Played faster than it was' : undefined));
        }
        state.ways.forEach((way) => button(way, true));
        break;
      case 'after': {
        const { go, other } = state.told;
        button(go ?? [words.next, () => this.#next(step)]);
        if (other) {
          const plain = el('button', { className: 'plain', type: 'button' }, other[0]);
          plain.onclick = other[1];
          foot.append(plain);
        }
        break;
      }
      case 'failed':
        state.ways.forEach((way, at) => button(way, at > 0));
    }
    return foot;
  }

  #next({ id }: Step): void {
    const next = STEPS[numberOf(id)];
    if (next) this.open(next.id);
    else this.#go('road');
  }

  /** Small marks on the floor plan: what is done, and where the visitor is. */
  #mark(): void {
    for (const place of document.querySelectorAll<HTMLElement>('.plan [data-step]')) {
      const step = stepOf(place.dataset.step as StepId);
      place.classList.toggle('done', this.isDone(step.id));
      place.classList.toggle('now', this.#shown.get(step.stop) === step);
    }
    $('.plan').ariaLabel = `Floor plan. ${this.#finished.size} of ${STEPS.length} steps are done`;
  }
}

/** A band across a slip that tells of another day. */
export const taped = (day: string) =>
  el('p', { className: 'taped' }, `A recording of ${day}. Nothing is sent.`);

function row(name: string, words: string): HTMLElement {
  return el('div', { className: 'row' }, el('dt', {}, name), el('dd', {}, ...rich(words)));
}

const rows = (...some: HTMLElement[]) => el('dl', { className: 'rows' }, ...some);

/** Fills up in about as many seconds as it takes, and never quite gets there. */
function bar({ seconds, since }: Working, instead?: string): HTMLElement {
  const line = el('i', {});
  line.style.animationDuration = `${seconds * 1.7}s`;
  line.style.animationDelay = `${(since - performance.now()) / 1000}s`;
  const words = seconds < 10 ? 'A few seconds' : `About ${Math.round(seconds / 5) * 5} seconds`;
  const track = el('span', { className: 'bar', ariaHidden: 'true' }, line);
  return el('div', { className: 'takes long' }, track, instead ?? words);
}

/** Puts the numbers of the last count into a sentence. They stand on the billboard. */
const counted = (words: string) =>
  words.replace(
    /\{(\w+)\}/g,
    (_, name: string) => document.querySelector(`[data-count="${name}"]`)?.textContent ?? 'some',
  );

/** The words without the brackets. */
const plain = (text: string) => text.replace(/\[([^\]|]+)(\|[^\]]+)?\]/g, '$1');
