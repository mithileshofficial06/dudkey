/** Finds out how much this computer can draw, while it draws. */

/** Milliseconds between two pictures from which on people see it stutter. */
const SLOW = 26;
/** Fewer pixels than this look worse than a motel that stands still. */
export const FEWEST = 0.5;
/** So many pictures at the start, and after each change, say nothing about the rest. */
const FIRST = 6;
/** Measurements in a row, about five seconds together. */
const A_WHILE = 12;

export class Pace {
  /** Pixels of the picture for each pixel of the page. */
  ratio = Math.min(devicePixelRatio, 2);
  /** Motion would only stutter here. */
  still = false;
  /** It knows what this computer can do, at least for now. */
  settled = false;
  #busy = false;
  /** The first pictures are slow everywhere: the graphics card is still learning them. */
  #early = FIRST;
  #times: number[] = [];
  #slow = 0;
  /** How it was with more pixels, until we know whether fewer are faster. */
  #before: { ratio: number; middle: number } | undefined;
  #helps = true;
  /** It may try all pixels once more, after it was fast for a while. */
  readonly #best = this.ratio;
  #tried = false;
  #fast = 0;

  constructor() {
    // Browsers hardly draw a page that is out of sight. That says nothing.
    document.addEventListener('visibilitychange', () => (this.#times = []));
  }

  /** Something else takes its time just now, so the pictures say nothing about the computer. */
  set busy(busy: boolean) {
    this.#busy = busy;
    this.#times = [];
    this.#early = FIRST;
  }

  /**
   * One more picture took this long. Says whether anything changes for the next ones. `rests`
   * means that nobody walks just now.
   */
  changes(ms: number, rests: boolean): boolean {
    if (this.still || this.#busy || this.#early-- > 0) return false;
    this.#times.push(ms);
    const sum = this.#times.reduce((all, one) => all + one, 0);
    if (this.#times.length < 3 || (this.#times.length < 24 && sum < 1200)) return false;
    // The middle one counts, so that a single hiccup does not.
    const middle = this.#times.sort((a, b) => a - b)[this.#times.length >> 1]!;
    this.#times = [];
    const before = this.#before;
    this.#before = undefined;
    if (before && middle > 0.8 * before.middle) {
      // It was not the pixels. Some browsers draw 30 pictures a second to save power, for example.
      this.#helps = false;
      return this.#change(before.ratio);
    }
    if (middle <= SLOW) {
      this.settled = true;
      this.#slow = 0;
      this.#fast++;
      if (this.ratio === this.#best || this.#tried || this.#fast < A_WHILE || !rests) return false;
      // Perhaps the computer was only busy with something else, as when the page came.
      this.#tried = true;
      return this.#change(this.#best);
    }
    this.#fast = 0;
    if (++this.#slow === 1 && middle < 4 * SLOW) return false;
    this.#slow = 0;
    if (this.#helps && this.ratio > FEWEST) {
      this.#before = { ratio: this.ratio, middle };
      const less = Math.min(0.85, Math.sqrt(16 / middle));
      return this.#change(Math.max(FEWEST, this.ratio * less));
    }
    this.settled = true;
    this.still = middle > 3 * SLOW;
    return this.still;
  }

  #change(ratio: number): true {
    this.ratio = ratio;
    this.#early = FIRST;
    return true;
  }
}
