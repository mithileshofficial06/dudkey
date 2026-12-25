/** Headlines that hang from the telephone wires, letter by letter, and swing. */

import * as THREE from 'three';
import glyphs from '../../../src/letters.json' with { type: 'json' };
import { UNIT } from './glsl.ts';
import { HIGH, type Stage } from './stage.ts';

type Step = [string, ...number[]];
const GLYPHS = glyphs as unknown as Record<string, { width: number; steps: Step[] }>;

const SPACE = 0.2;
const GAP = 0.055;
/** Space between two lines, in letter heights. */
const LINE = 1.42;
/** How far a letter hangs below its wire. */
const THREAD = 0.2;
/** In front of the stone pier, behind the roof of the office. */
const DEPTH = 0.7;
/** Where the letters wait until somebody comes, in letter heights above their place. */
const AWAY = 5;

interface Letter {
  pivot: THREE.Group;
  /** Along the wire, from the middle, in letter heights. */
  at: number;
  angle: number;
  speed: number;
  /** How far above its place it is, in letter heights. */
  up: number;
  upSpeed: number;
  weight: number;
}

interface Line {
  letters: Letter[];
  width: number;
  wire: THREE.Mesh;
}

export interface Headline {
  /** Lines for a wide page, and for a narrow one. */
  wide: string[];
  narrow: string[];
}

const shapes = new Map<string, THREE.BufferGeometry>();

function letterShape(sign: string): THREE.BufferGeometry {
  const known = shapes.get(sign);
  if (known) return known;
  const path = new THREE.ShapePath();
  for (const [kind, ...p] of GLYPHS[sign]!.steps) {
    if (kind === 'M') path.moveTo(p[0]!, p[1]!);
    else if (kind === 'L') path.lineTo(p[0]!, p[1]!);
    else if (kind === 'Q') path.quadraticCurveTo(p[0]!, p[1]!, p[2]!, p[3]!);
  }
  const geometry = new THREE.ExtrudeGeometry(path.toShapes(), {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.008,
    bevelOffset: -0.006,
    bevelSegments: 2,
    curveSegments: 8,
  });
  // It hangs from the middle of its upper edge.
  geometry.translate(-GLYPHS[sign]!.width / 2, -1 - THREAD, -0.025);
  shapes.set(sign, geometry);
  return geometry;
}

const thread = new THREE.CylinderGeometry(0.006, 0.006, THREAD + 0.1, 5);
thread.translate(0, -(THREAD + 0.1) / 2, 0);

export class Wires {
  calm = false;
  /** Whether there is enough sky for the words. */
  fits = true;
  readonly #stage: Stage;
  readonly #headline: Headline;
  readonly #group = new THREE.Group();
  readonly #ink: THREE.ShaderMaterial;
  readonly #wire: THREE.MeshBasicMaterial;
  #lines: Line[] = [];
  #narrow = false;
  #hangs = false;
  /** Size of a letter, and where the words are, in metres. */
  #size = 1;
  #top = 6;
  #middle = 0;

  constructor(stage: Stage, headline: Headline) {
    this.#stage = stage;
    this.#headline = headline;
    this.#ink = new THREE.ShaderMaterial({
      uniforms: { uNight: stage.motel.night },
      vertexShader: /* glsl */ `
        ${UNIT}
        varying vec3 vFacing;
        varying float vUp;
        void main() {
          vFacing = unit(mat3(modelMatrix) * normal);
          vUp = position.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${UNIT}
        uniform float uNight;
        varying vec3 vFacing;
        varying float vUp;
        void main() {
          // Black board against the evening sky. The lights of the motel catch its lower edges.
          vec3 n = unit(vFacing);
          vec3 colour = vec3(0.012, 0.018, 0.020);
          colour += vec3(0.95, 0.42, 0.20) * max(-n.y, 0.0) * 0.55;
          colour += vec3(0.30, 0.45, 0.46) * max(n.y, 0.0) * 0.35;
          colour += vec3(0.10, 0.045, 0.022) * smoothstep(-0.55, -1.25, vUp) * max(n.z, 0.0);
          gl_FragColor = vec4(colour, 1.0);
        }`,
    });
    this.#wire = new THREE.MeshBasicMaterial({ color: '#0b1112' });
    this.#group.visible = false;
    stage.motel.scene.add(this.#group);
    this.#build();
  }

  /** The words come down, one letter after the other, or go up again. */
  hang(down: boolean): void {
    if (down === this.#hangs) return;
    this.#hangs = down;
    if (!down) return;
    this.#group.visible = true;
    for (const { letters } of this.#lines) {
      letters.forEach((letter, i) => {
        if (letter.up < AWAY * 0.8) return;
        letter.up = this.calm ? 0 : AWAY + i * 0.32 + Math.random() * 0.3;
        letter.angle = this.calm ? 0 : (Math.random() - 0.5) * 0.5;
      });
    }
  }

  /**
   * Fits the words into a part of the sky: `x` is the middle, `wide` the space from
   * left to right, `top` and `bottom` its edges, in metres at the wall.
   */
  fit(x: number, wide: number, top: number, bottom: number, narrow: boolean): void {
    if (narrow !== this.#narrow) {
      this.#narrow = narrow;
      this.#build();
    }
    const longest = Math.max(...this.#lines.map(({ width }) => width));
    const tall = this.#lines.length * LINE + 0.05;
    this.#size = Math.min(wide / longest, (top - bottom) / tall);
    // What is left over goes above, so that the words stay near the roof.
    const spare = top - bottom - tall * this.#size;
    this.#top = top - spare * 0.55;
    this.#middle = x;
    this.#place();
  }

  /** They have been hanging there all the time. */
  settle(): void {
    for (const letter of this.#lines.flatMap(({ letters }) => letters)) {
      Object.assign(letter, { up: 0, upSpeed: 0, angle: 0, speed: 0 });
    }
  }

  /** Something shook the wires. */
  shake(force: number): void {
    if (this.calm || !this.#hangs) return;
    for (const { letters } of this.#lines) {
      for (const letter of letters) letter.speed += force * letter.weight;
    }
  }

  /** A finger or a pointer brushes past, at a place on the page. */
  brush(pageX: number, pageY: number, speed: number): void {
    if (this.calm || !this.#hangs) return;
    this.#lines.forEach(({ letters }, n) => {
      for (const letter of letters) {
        const at = this.#stage.toPage(
          this.#middle + letter.at * this.#size,
          this.#heightOf(n) - 0.7 * this.#size,
          -DEPTH,
        );
        const near = Math.hypot(at.x - pageX, at.y - pageY) / (0.6 * this.#size * at.scale);
        if (near < 1) letter.speed += THREE.MathUtils.clamp(speed * 0.004, -0.5, 0.5) * (1 - near);
      }
    });
  }

  move(time: number, step: number): void {
    if (this.fits && this.#hangs) this.#group.visible = true;
    if (!this.#group.visible) return;
    let gone = !this.#hangs;
    for (const { letters } of this.#lines) {
      for (const letter of letters) {
        const place = this.#hangs ? 0 : AWAY * 1.1;
        if (this.calm) {
          Object.assign(letter, { angle: 0, speed: 0, up: place, upSpeed: 0 });
        } else {
          const gust =
            Math.sin(time * 0.7 + letter.at * 0.55) * Math.sin(time * 0.31 + letter.at * 0.21);
          letter.speed += (-letter.angle * 26 + gust * 0.55) * step;
          letter.speed *= Math.exp(-1.5 * step);
          letter.angle += letter.speed * step;
          const [pull, brake] = this.#hangs ? [120, 15] : [60, 15];
          letter.upSpeed += ((place - letter.up) * pull - letter.upSpeed * brake) * step;
          letter.up += letter.upSpeed * step;
        }
        if (letter.up < AWAY) gone = false;
        letter.pivot.rotation.z = letter.angle;
      }
    }
    if (gone) this.#group.visible = false;
    if (!this.fits) return void (this.#group.visible = false);
    this.#place();
  }

  #heightOf(line: number): number {
    return this.#top - line * LINE * this.#size;
  }

  #build(): void {
    this.#group.clear();
    for (const { wire } of this.#lines) wire.geometry.dispose();
    this.#lines = this.#headline[this.#narrow ? 'narrow' : 'wide'].map((text) => {
      const letters: Letter[] = [];
      let x = 0;
      for (const sign of text) {
        if (sign === ' ') {
          x += SPACE;
          continue;
        }
        const { width } = GLYPHS[sign]!;
        const pivot = new THREE.Group();
        pivot.add(new THREE.Mesh(letterShape(sign), this.#ink), new THREE.Mesh(thread, this.#wire));
        this.#group.add(pivot);
        letters.push({
          pivot,
          at: x + width / 2,
          angle: 0,
          speed: 0,
          up: this.#hangs ? 0 : AWAY * 1.1,
          upSpeed: 0,
          weight: 0.7 + Math.random() * 0.6,
        });
        x += width + GAP;
      }
      const width = x - GAP;
      for (const letter of letters) letter.at -= width / 2;
      const wire = new THREE.Mesh(new THREE.BufferGeometry(), this.#wire);
      this.#group.add(wire);
      return { letters, width, wire };
    });
    this.#group.traverse((object) => object.layers.set(HIGH));
  }

  #place(): void {
    const size = this.#size;
    this.#lines.forEach(({ letters, wire }, n) => {
      const y = this.#heightOf(n);
      for (const { pivot, at, up } of letters) {
        const x = at * size;
        // The thread is a little elastic, but nothing jumps over the wire.
        pivot.position.set(this.#middle + x, y + sag(x) + Math.max(up, -0.12) * size, DEPTH);
        pivot.scale.setScalar(size);
      }
      wire.position.y = Math.max(...letters.map(({ up }) => up)) * size * 0.9;
      const key = `${this.#middle.toFixed(2)} ${y.toFixed(3)}`;
      if (wire.userData.key !== key) {
        wire.userData.key = key;
        wire.geometry.dispose();
        const points = Array.from({ length: 41 }, (_, i) => {
          const x = (i / 40 - 0.5) * 40;
          return new THREE.Vector3(this.#middle + x, y + sag(x), DEPTH);
        });
        wire.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 80, 0.011, 5);
      }
    });
  }
}

/** A wire between two poles hangs lowest in the middle. */
const sag = (x: number): number => 0.0034 * x * x;
