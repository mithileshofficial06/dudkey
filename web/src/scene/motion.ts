/** Small helpers for things that move. */

export const clamp = (v: number, low = 0, high = 1): number => Math.min(high, Math.max(low, v));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (t: number): number => t * t * (3 - 2 * t);
export const easeOut = (t: number): number => 1 - (1 - t) ** 3;
export const easeIn = (t: number): number => t * t * t;

/** A door that somebody pushes. It hits the stop and comes back a little. */
export function pushed(t: number): number {
  const [way, after] = [clamp(t / 0.62), clamp((t - 0.62) / 0.38)];
  return smooth(way) - 0.06 * Math.sin(Math.PI * after) * (1 - after);
}

interface Task {
  left: number;
  whole: number;
  draw: (t: number) => void;
  done: () => void;
}

/** Plays animations, one frame at a time. */
export class Player {
  #tasks: Task[] = [];
  /** For visitors who asked for less motion, everything jumps to its end. */
  calm = false;

  play(seconds: number, draw: (t: number) => void): Promise<void> {
    if (this.calm) {
      draw(1);
      return Promise.resolve();
    }
    return new Promise((done) => {
      this.#tasks.push({ left: seconds, whole: seconds, draw, done });
      draw(0);
    });
  }

  wait(seconds: number): Promise<void> {
    return this.play(this.calm ? 0 : seconds, () => {});
  }

  move(step: number): void {
    for (const task of [...this.#tasks]) {
      task.left = this.calm ? 0 : task.left - step;
      task.draw(clamp(1 - task.left / task.whole));
      if (task.left <= 0) {
        this.#tasks.splice(this.#tasks.indexOf(task), 1);
        task.done();
      }
    }
  }
}

/** A gas tube that is switched on: it stutters before it burns. */
export function flicker(t: number): number {
  if (t >= 1) return 1;
  const beats = [0.08, 0.13, 0.2, 0.24, 0.42, 0.47, 0.6];
  const on = beats.filter((beat) => t > beat).length % 2 === 1;
  return on ? 0.55 + 0.45 * t : 0.04;
}
