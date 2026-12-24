/** The board of the road sign. Its letters are taken off and put on by hand. */

import * as THREE from 'three';
import type { Motel } from './motel.ts';

const WIDE = 1520;
const HIGH = 660;
const ROWS = 4;

export class Board {
  readonly #canvas = document.createElement('canvas');
  readonly #texture: THREE.CanvasTexture;
  #shown: string[] = [];
  #wanted: string[] = [];
  #clock = 0;

  constructor(motel: Motel) {
    this.#canvas.width = WIDE;
    this.#canvas.height = HIGH;
    this.#texture = new THREE.CanvasTexture(this.#canvas);
    this.#texture.anisotropy = 8;
    const box = new THREE.Box3().setFromObject(motel.board);
    const size = box.getSize(new THREE.Vector3());
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(size.x, size.y),
      new THREE.MeshBasicMaterial({ map: this.#texture, transparent: true, color: '#1b1514' }),
    );
    box.getCenter(face.position);
    face.position.z = box.max.z + 0.02;
    motel.scene.add(face);
  }

  /** Four lines at most. The letters change one by one. */
  say(lines: string[], atOnce = false): void {
    this.#wanted = Array.from({ length: ROWS }, (_, i) => lines[i] ?? '');
    if (atOnce || this.#shown.length === 0) {
      this.#shown = [...this.#wanted];
      this.#draw();
    }
  }

  move(step: number): void {
    this.#clock += step;
    if (this.#clock < 0.035) return;
    this.#clock = 0;
    for (let row = 0; row < ROWS; row++) {
      const [now, then] = [this.#shown[row] ?? '', this.#wanted[row] ?? ''];
      if (now === then) continue;
      let same = 0;
      while (same < now.length && now[same] === then[same]) same++;
      // First the wrong letters come off, then the right ones go on.
      this.#shown[row] = now.length > same ? now.slice(0, -1) : then.slice(0, same + 1);
      this.#draw();
      return;
    }
  }

  #draw(): void {
    const c = this.#canvas.getContext('2d')!;
    c.clearRect(0, 0, WIDE, HIGH);
    c.fillStyle = '#fff';
    c.textBaseline = 'alphabetic';
    c.font = '148px "League Gothic"';
    const high = HIGH / ROWS;
    this.#shown.forEach((line, row) => {
      const gap = 7;
      const widths = [...line].map((sign) => (sign === ' ' ? 34 : c.measureText(sign).width + gap));
      let x = (WIDE - widths.reduce((sum, w) => sum + w, 0)) / 2;
      [...line].forEach((sign, i) => {
        // Nobody ever hangs them quite straight.
        const seed = Math.sin(row * 91.7 + i * 37.3 + sign.charCodeAt(0)) * 43758.5;
        const off = seed - Math.floor(seed) - 0.5;
        c.save();
        c.translate(x + widths[i]! / 2, (row + 1) * high - 27 + off * 5);
        c.rotate(off * 0.045);
        c.fillText(sign, -(widths[i]! - gap) / 2, 0);
        c.restore();
        x += widths[i]!;
      });
    });
    this.#texture.needsUpdate = true;
  }
}
