/** Finds out how much this computer can draw, while it draws. */

/** Milliseconds between two pictures from which on people see it stutter. */
const SLOW = 26;
/** Fewer pixels than this look worse than a motel that stands still. */
export const FEWEST = 0.5;

export class Pace {
  /** Pixels of the picture for each pixel of the page. */
  ratio = Math.min(devicePixelRatio, 2);
  /** Motion would only stutter here. */
  still = false;
  /** The first pictures are slow everywhere: the graphics card is still learning them. */
  #early = 6;
  #times: number[] = [];
  #slow = 0;

  constructor() {
    // Browsers hardly draw a page that is out of sight. That says nothing.
    document.addEventListener('visibilitychange', () => (this.#times = []));
  }

  /** One more picture took this long. Says whether the next ones have to be cheaper. */
  tooSlow(ms: number): boolean {
    if (this.still || this.#early-- > 0) return false;
    this.#times.push(ms);
    const sum = this.#times.reduce((all, one) => all + one, 0);
    if (this.#times.length < 3 || (this.#times.length < 24 && sum < 1200)) return false;
    // The middle one counts, so that a single hiccup does not.
    const middle = this.#times.sort((a, b) => a - b)[this.#times.length >> 1]!;
    this.#times = [];
    this.#slow = middle > SLOW ? this.#slow + 1 : 0;
    if (this.#slow === 0 || (this.#slow === 1 && middle < 4 * SLOW)) return false;
    this.#slow = 0;
    if (this.ratio > FEWEST) {
      const less = Math.min(0.85, Math.sqrt(16 / middle));
      this.ratio = Math.max(FEWEST, this.ratio * less);
      return true;
    }
    this.still = middle > 3 * SLOW;
    return this.still;
  }
}
