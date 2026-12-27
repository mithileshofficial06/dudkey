/** The way along the motel. The page scrolls down, and the visitor walks to the right. */

export const STOPS = ['sign', 'office', '101', '102', '103', 'road'] as const;
export type Stop = (typeof STOPS)[number];

const isStop = (name: string | undefined): name is Stop =>
  (STOPS as readonly (string | undefined)[]).includes(name);

/** The page starts at the sign if its address names no stop. */
const placeIn = (hash: string): Stop => {
  const name = hash.slice(1);
  return isStop(name) ? name : 'sign';
};

/** How fast the visitor catches up with the page. */
const PACE = 5.2;

export class Walk {
  /** 0 at the sign, 5 at the road, and everything in between. */
  at = 0;
  calm = false;
  #speed = 0;
  #near: Stop | undefined;
  readonly #sections = STOPS.map((stop) => document.getElementById(`stop-${stop}`)!);
  readonly #screens = document.querySelector<HTMLElement>('.road i')!;
  readonly #you = document.querySelector<HTMLElement>('.plan .you')!;
  readonly #links = [...document.querySelectorAll<HTMLAnchorElement>('.plan a')];
  readonly #arrive: (stop: Stop) => void;
  #noted: ReturnType<typeof setTimeout> | undefined;

  /** `arrive` hears about each stop when the visitor gets near it. */
  constructor(arrive: (stop: Stop) => void) {
    this.#arrive = arrive;
    this.#listen();
    // The address names the stop, also after a reload or on the way back.
    history.scrollRestoration = 'manual';
    this.#scrollTo(placeIn(location.hash));
    this.at = this.#goal;
  }

  get near(): Stop {
    return STOPS[Math.round(this.#goal)]!;
  }

  /** Whether the visitor is where the page is. */
  get rests(): boolean {
    return this.at === this.#goal;
  }

  /** How fast the visitor walks, in stops per second. */
  get speed(): number {
    return this.#speed;
  }

  go(stop: Stop): void {
    this.#note(stop);
    this.#scrollTo(stop);
  }

  /** Each stop is a page of its own for the Back button of the browser. */
  #note(stop: Stop): void {
    clearTimeout(this.#noted);
    if (stop !== placeIn(location.hash)) history.pushState(null, '', `#${stop}`);
  }

  /** One frame. */
  move(step: number): void {
    const goal = this.#goal;
    if (this.calm) {
      this.at = goal;
    } else {
      // A spring without any bounce.
      this.#speed += ((goal - this.at) * PACE * PACE - 2 * PACE * this.#speed) * step;
      this.at += this.#speed * step;
      if (Math.abs(goal - this.at) < 0.0002 && Math.abs(this.#speed) < 0.002) {
        this.at = goal;
        this.#speed = 0;
      }
    }
    this.#sections.forEach((section, i) => {
      const away = i - this.at;
      section.style.transform = `translate3d(${(away * 100).toFixed(3)}%, 0, 0)`;
      section.classList.toggle('near', Math.abs(away) < 0.98);
    });
    this.#mark();
    if (this.near !== this.#near) {
      this.#near = this.near;
      this.#sections.forEach((section, i) => {
        section.inert = STOPS[i] !== this.near;
      });
      this.#links.forEach((link) => {
        if (link.dataset.go === this.near) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      });
      this.#arrive(this.near);
      // A finger may pass several stops. Only the one where it rests counts.
      clearTimeout(this.#noted);
      this.#noted = setTimeout(() => this.#note(this.near), 600);
    }
  }

  /** After the page changed its size, the visitor should still be at the same stop. */
  stay(): void {
    if (this.#near) this.#scrollTo(this.#near);
    this.at = this.#goal;
    this.#speed = 0;
  }

  get #goal(): number {
    const goal = scrollY / Math.max(1, this.#screens.offsetHeight);
    return Math.min(STOPS.length - 1, Math.max(0, goal));
  }

  #scrollTo(stop: Stop): void {
    scrollTo({ top: STOPS.indexOf(stop) * this.#screens.offsetHeight, behavior: 'instant' });
  }

  #by(steps: number): void {
    const next = STOPS[STOPS.indexOf(this.near) + steps];
    if (next) this.go(next);
  }

  /** The mark on the floor plan. */
  #mark(): void {
    const low = this.#links[Math.floor(this.at)]!;
    const high = this.#links[Math.ceil(this.at)]!;
    const middle = (link: HTMLElement) => link.offsetLeft + link.offsetWidth / 2;
    const x = middle(low) + (middle(high) - middle(low)) * (this.at % 1);
    this.#you.style.setProperty('--you', `${x.toFixed(1)}px`);
  }

  #listen(): void {
    addEventListener('popstate', () => {
      clearTimeout(this.#noted);
      this.#scrollTo(placeIn(location.hash));
    });

    document.addEventListener('click', (event) => {
      const link = (event.target as Element).closest<HTMLElement>('[data-go]');
      if (!link || !isStop(link.dataset.go)) return;
      event.preventDefault();
      this.go(link.dataset.go);
      // Whoever came by keyboard goes on reading at the new place.
      if (!link.closest('.plan')) {
        const heading = document.querySelector<HTMLElement>(`#h-${link.dataset.go}`)!;
        heading.tabIndex = -1;
        this.move(0);
        heading.focus({ preventScroll: true });
      }
    });

    let sum = 0;
    let last = 0;
    let turned = 0;
    addEventListener(
      'wheel',
      (event) => {
        if (event.ctrlKey || canScroll(event.target as Element, event.deltaY)) return;
        event.preventDefault();
        const by = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
        const now = event.timeStamp;
        const again = now - last > 160;
        last = now;
        // One push, one stop. A touchpad goes on sending long after the push.
        if (again) sum = turned = 0;
        if (turned && (now - turned < 700 || Math.abs(by) < 80)) return;
        sum += by;
        if (Math.abs(sum) < 50) return;
        this.#by(Math.sign(sum));
        turned = now;
        sum = 0;
      },
      { passive: false },
    );

    addEventListener('keydown', (event) => {
      const target = event.target as Element;
      if (event.altKey || event.ctrlKey || event.metaKey || target.matches('input')) return;
      const steps: Record<string, number> = {
        ArrowRight: 1,
        ArrowDown: 1,
        PageDown: 1,
        ArrowLeft: -1,
        ArrowUp: -1,
        PageUp: -1,
        ...(!target.matches('button, a, summary') && { ' ': event.shiftKey ? -1 : 1 }),
      };
      if (event.key === 'Home') this.go('sign');
      else if (event.key === 'End') this.go('road');
      else if (steps[event.key]) this.#by(steps[event.key]!);
      else return;
      event.preventDefault();
    });

    // Up and down is the browser's own scrolling. Sideways feels just as natural here.
    let start: Touch | undefined;
    addEventListener('touchstart', ({ touches }) => (start = touches[0]), { passive: true });
    addEventListener('touchend', ({ changedTouches: [end] }) => {
      if (!start || !end) return;
      const [x, y] = [end.clientX - start.clientX, end.clientY - start.clientY];
      if (Math.abs(x) > 45 && Math.abs(x) > 1.5 * Math.abs(y)) this.#by(-Math.sign(x));
    });
  }
}

/** Whether something between an element and the page still has room to scroll. */
function canScroll(from: Element, by: number): boolean {
  for (let box: Element | null = from; box && box !== document.body; box = box.parentElement) {
    if (box.scrollHeight <= box.clientHeight + 1) continue;
    if (!/auto|scroll/.test(getComputedStyle(box).overflowY)) continue;
    const left = by > 0 ? box.scrollHeight - box.clientHeight - box.scrollTop : box.scrollTop;
    if (left > 1) return true;
  }
  return false;
}
