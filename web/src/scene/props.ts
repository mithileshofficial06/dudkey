/** Keys, fobs, a letter, a coin and a bell. One unit is the length of a key. */

import * as THREE from 'three';
import { BAKED, NOISE } from './glsl.ts';
import type { Switches } from './paint.ts';

export type ThingKind = 'key' | 'letter' | 'coin';

export interface Look {
  kind: ThingKind;
  /** The teeth of a key come from these bytes: its public key. */
  teeth?: Uint8Array;
  metal?: string;
  bow?: 'round' | 'square' | 'clover' | 'hexagon';
  fob?: { colour: string; ink?: string; big: string; small: string };
}

/** Metal, plastic or paper, lit by the motel that is reflected in it. */
export function prop(
  switches: Switches,
  colour: string,
  rough: number,
  metal: number,
  text?: THREE.Texture,
  ink = '#fff6e4',
  worn = 1,
) {
  const { uAround, uWhite, uAroundLight, uLamps, uDay } = switches;
  return new THREE.ShaderMaterial({
    uniforms: {
      ...switches,
      uAround,
      uWhite,
      uAroundLight,
      uLamps,
      uDay,
      uColour: { value: new THREE.Color(colour) },
      uInk: { value: new THREE.Color(ink) },
      uRough: { value: rough },
      uMetal: { value: metal },
      uWorn: { value: worn },
      uText: { value: text ?? null },
      uBox: { value: new THREE.Vector4(0, 0, 1, 1) },
      /** How far the thing glows with heat. */
      uHot: { value: 0 },
    },
    defines: text ? { TEXT: 1 } : {},
    vertexShader: /* glsl */ `
      varying vec3 vFacing, vPlace;
      void main() {
        vPlace = position;
        vFacing = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${NOISE}
      ${BAKED}
      uniform vec3 uColour, uInk;
      uniform float uRough, uMetal, uWorn, uHot;
      uniform vec4 uBox;
      #ifdef TEXT
      uniform sampler2D uText;
      #endif
      varying vec3 vFacing, vPlace;
      void main() {
        vec3 n = normalize(vFacing);
        vec3 way = vec3(0.0, 0.0, -1.0);
        vec3 paint = uColour;
        float rough = uRough;
        #ifdef TEXT
          vec2 at = (vPlace.xy - uBox.xy) / (uBox.zw - uBox.xy);
          float written = texture2D(uText, at).a * step(0.7, abs(normalize(vFacing).z));
          if (vPlace.z < 0.0) written = 0.0;
          paint = mix(paint, uInk, written);
          rough = mix(rough, 0.7, written);
        #endif
        // Dull from years in pockets, here more and there less.
        float worn = cloud(vPlace.xy * vec2(7.0, 5.0)) - 0.48;
        rough = clamp(rough + worn * 0.55 * uMetal * uWorn, 0.04, 1.0);
        vec3 mirrored = reflect(way, n);
        float edge = pow(1.0 - clamp(n.z, 0.0, 1.0), 4.0);
        vec3 shine = mix(vec3(0.045), paint, uMetal);
        shine += (max(vec3(1.0 - rough), shine) - shine) * edge;
        vec3 seen = around(vec3(mirrored.x, mirrored.y, -mirrored.z * 0.6), rough * 0.8) * shine * mix(1.0, 1.9, uMetal);

        // The light of the motel behind, and of the sky above.
        vec3 light = vec3(0.30, 0.34, 0.36) * (0.55 + 0.45 * n.y) * uDay
          + vec3(1.0, 0.70, 0.42) * (0.34 + 0.45 * max(dot(n, normalize(vec3(-0.5, 0.65, 0.55))), 0.0)) * uLamps;
        float tight = mix(70.0, 5.0, uMetal);
        float warm = pow(max(dot(mirrored, normalize(vec3(-0.45, 0.62, 0.64))), 0.0), tight);
        float cool = pow(max(dot(mirrored, normalize(vec3(0.72, 0.10, 0.68))), 0.0), tight);
        vec3 tint = mix(vec3(0.8), paint, uMetal);
        vec3 colour = paint * light * mix(1.0, 0.45, uMetal) + seen;
        colour += tint * (1.0 - rough) * (vec3(1.0, 0.76, 0.5) * warm * 0.95 + vec3(0.6, 0.8, 0.85) * cool * 0.35);
        colour = mix(colour, vec3(3.4, 0.95, 0.16) * (0.75 + 0.5 * noise(vPlace.xy * 24.0)), uHot);
        gl_FragColor = vec4(colour, 1.0);
      }`,
  });
}

export type Prop = ReturnType<typeof prop>;

// ---- Shapes ----

const BOWS = {
  round: (s: THREE.Shape) => s.absarc(0, 0, 0.17, -1.25, Math.PI + 1.25, false),
  square: (s: THREE.Shape) => {
    for (const [x, y] of [
      [0.15, -0.12],
      [0.165, 0.09],
      [0.12, 0.15],
      [-0.12, 0.15],
      [-0.165, 0.09],
      [-0.15, -0.12],
    ] as const)
      s.lineTo(x, y);
  },
  clover: (s: THREE.Shape) => {
    s.absarc(0.1, -0.055, 0.1, -1.4, 0.7, false);
    s.absarc(0, 0.085, 0.105, -0.35, Math.PI + 0.35, false);
    s.absarc(-0.1, -0.055, 0.1, Math.PI - 0.7, Math.PI + 1.4, false);
  },
  hexagon: (s: THREE.Shape) => {
    for (const [x, y] of [
      [0.17, -0.09],
      [0.17, 0.08],
      [0, 0.18],
      [-0.17, 0.08],
      [-0.17, -0.09],
    ] as const)
      s.lineTo(x, y);
  },
};

const HOLE_Y = 0.07;

/** A key that hangs from the hole in its bow. */
function keyShape(teeth: Uint8Array, bow: NonNullable<Look['bow']>): THREE.Shape {
  const shape = new THREE.Shape();
  const half = 0.052;
  const top = -0.17;
  const tip = -0.83;
  shape.moveTo(-half, top);
  shape.lineTo(-half, tip + 0.03);
  shape.lineTo(-half + 0.03, tip);
  shape.lineTo(0.005, tip);
  // Seven cuts. Their depth is written in the public key.
  const step = 0.074;
  let y = tip + 0.03;
  shape.lineTo(half - 0.01, y);
  for (let i = 0; i < 7; i++) {
    const deep = 0.014 + ((teeth[i * 3 + 1] ?? 90) % 6) * 0.0085;
    shape.lineTo(half, y + 0.012);
    shape.lineTo(half - deep, y + 0.032);
    shape.lineTo(half - deep, y + 0.05);
    shape.lineTo(half, y + step - 0.006);
    y += step;
  }
  shape.lineTo(half, top - 0.05);
  shape.lineTo(half + 0.028, top - 0.045);
  shape.lineTo(half + 0.028, top);
  BOWS[bow](shape);
  shape.lineTo(-half - 0.028, top);
  shape.lineTo(-half - 0.028, top - 0.045);
  shape.lineTo(-half, top - 0.05);
  const hole = new THREE.Path();
  hole.absarc(0, HOLE_Y, 0.034, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return shape;
}

const extrude = (shape: THREE.Shape, depth: number, bevel: number, curves = 10) => {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 3,
    curveSegments: curves,
  });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
};

/** The long lozenge that keeps guests from leaving with the key. */
function fobShape(): THREE.Shape {
  const corners = [
    [0, 0.1],
    [0.3, -0.42],
    [0.3, -0.52],
    [0, -1.02],
    [-0.3, -0.52],
    [-0.3, -0.42],
  ] as const;
  const shape = rounded(corners, 0.075);
  const hole = new THREE.Path();
  hole.absarc(0, -0.005, 0.03, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return shape;
}

function rounded(corners: readonly (readonly [number, number])[], r: number): THREE.Shape {
  const shape = new THREE.Shape();
  corners.forEach(([x, y], i) => {
    const [ax, ay] = corners[(i + corners.length - 1) % corners.length]!;
    const [bx, by] = corners[(i + 1) % corners.length]!;
    const la = Math.hypot(ax - x, ay - y);
    const lb = Math.hypot(bx - x, by - y);
    const cut = Math.min(r, la * 0.45, lb * 0.45);
    const from = [x + ((ax - x) / la) * cut, y + ((ay - y) / la) * cut] as const;
    const to = [x + ((bx - x) / lb) * cut, y + ((by - y) / lb) * cut] as const;
    if (i === 0) shape.moveTo(...from);
    else shape.lineTo(...from);
    shape.quadraticCurveTo(x, y, ...to);
  });
  shape.closePath();
  return shape;
}

/** Writes on a transparent picture. */
export function writing(
  width: number,
  height: number,
  draw: (c: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';
  draw(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return texture;
}

/** Shrinks the letters until the words fit. */
export function fitText(
  c: CanvasRenderingContext2D,
  words: string,
  x: number,
  y: number,
  most: number,
  size: number,
  font: string,
): void {
  let now = size;
  do {
    c.font = `${now}px "${font}"`;
    now -= 2;
  } while (c.measureText(words).width > most && now > 8);
  c.fillText(words, x, y);
}

const fobText = (big: string, small: string) =>
  writing(256, 448, (c) => {
    c.fillStyle = c.strokeStyle = '#fff';
    c.lineWidth = 3;
    c.beginPath();
    // A thin line that follows the edge.
    for (const [i, [x, y]] of [
      [128, 72],
      [232, 226],
      [232, 238],
      [128, 404],
      [24, 238],
      [24, 226],
    ].entries()) {
      if (i === 0) c.moveTo(x!, y!);
      else c.lineTo(x!, y!);
    }
    c.closePath();
    c.stroke();
    fitText(c, big, 128, 262, 170, 128, 'League Gothic');
    const words = small.split(' ');
    const lines =
      words.length > 1 && small.length > 9 ? [words[0]!, words.slice(1).join(' ')] : [small];
    lines.forEach((line, i) =>
      fitText(c, line, 128, 298 + i * 27, 124 - i * 34, 27, 'Dudkey Engraved Wide'),
    );
  });

const letterText = () =>
  writing(512, 340, (c) => {
    c.strokeStyle = '#fff';
    c.fillStyle = '#fff';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(12, 14);
    c.lineTo(256, 176);
    c.lineTo(500, 14);
    c.stroke();
    c.font = '30px "Dudkey Engraved"';
    c.textAlign = 'left';
    c.fillText('One more unit, please.', 52, 262);
    c.fillText('Signed before the lock', 52, 298);
  });

const coinText = () =>
  writing(256, 256, (c) => {
    c.fillStyle = c.strokeStyle = '#fff';
    c.lineWidth = 6;
    c.beginPath();
    c.arc(128, 128, 104, 0, Math.PI * 2);
    c.stroke();
    fitText(c, 'MINT', 128, 172, 150, 104, 'League Gothic');
    c.font = '22px "Dudkey Engraved Wide"';
    c.fillText('0.01 XLM', 128, 200);
  });

export interface Thing {
  /** Hangs from a ring at the origin. */
  group: THREE.Group;
  /** What flies to the door. The fob stays with it. */
  key: THREE.Object3D;
  fob?: THREE.Object3D;
  materials: Prop[];
}

export function makeThing(look: Look, switches: Switches): Thing {
  const group = new THREE.Group();
  const materials: Prop[] = [];
  const add = (geometry: THREE.BufferGeometry, material: Prop, to: THREE.Object3D = group) => {
    materials.push(material);
    if (material.defines.TEXT) {
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;
      (material.uniforms.uBox!.value as THREE.Vector4).set(min.x, min.y, max.x, max.y);
    }
    const mesh = new THREE.Mesh(geometry, material);
    to.add(mesh);
    return mesh;
  };
  add(new THREE.TorusGeometry(0.075, 0.009, 10, 40), prop(switches, '#d8d5cc', 0.2, 1)).position.y =
    -0.07;

  const key = new THREE.Group();
  group.add(key);
  if (look.kind === 'key') {
    const { teeth = new Uint8Array(32), metal = '#d9a850', bow = 'round' } = look;
    const blade = new THREE.Group();
    blade.position.y = -0.14 - HOLE_Y;
    key.add(blade);
    add(extrude(keyShape(teeth, bow), 0.03, 0.007), prop(switches, metal, 0.24, 1), blade);
    // The groove along the blade.
    const groove = add(
      new THREE.BoxGeometry(0.014, 0.5, 0.004),
      prop(switches, '#3a2c18', 0.5, 0.6),
      blade,
    );
    groove.position.set(-0.02, -0.5, 0.0225);
    key.rotation.z = 0.2;
    key.position.set(0.03, 0, -0.06);
  } else if (look.kind === 'letter') {
    const sheet = rounded(
      [
        [-0.42, 0.26],
        [0.42, 0.26],
        [0.42, -0.3],
        [-0.42, -0.3],
      ],
      0.015,
    );
    const paper = add(
      extrude(sheet, 0.012, 0.004, 3),
      prop(switches, '#e9dcbf', 0.9, 0, letterText(), '#5f6b69'),
      key,
    );
    paper.position.y = -0.4;
    const stamp = add(
      new THREE.BoxGeometry(0.13, 0.16, 0.012),
      prop(switches, '#b5432b', 0.8, 0),
      key,
    );
    stamp.position.set(0.3, -0.27, 0.012);
    add(
      new THREE.CylinderGeometry(0.05, 0.055, 0.02, 24),
      prop(switches, '#9c2f22', 0.35, 0),
      key,
    ).position.set(0, -0.42, 0.016);
    key.children.at(-1)!.rotation.x = Math.PI / 2;
    key.rotation.z = -0.07;
  } else {
    const profile = [
      [0, -0.02],
      [0.25, -0.02],
      [0.262, -0.026],
      [0.3, -0.026],
      [0.306, -0.018],
      [0.306, 0.018],
      [0.3, 0.026],
      [0.262, 0.026],
      [0.25, 0.02],
      [0, 0.02],
    ];
    const disc = new THREE.LatheGeometry(
      profile.map(([r, z]) => new THREE.Vector2(r, z)),
      56,
    );
    disc.rotateX(Math.PI / 2);
    const coin = add(disc, prop(switches, '#dfa942', 0.26, 1, coinText(), '#7a5215'), key);
    coin.position.y = -0.43;
  }

  let fob: THREE.Group | undefined;
  if (look.fob) {
    const { colour, big, small, ink } = look.fob;
    fob = new THREE.Group();
    const plate = add(
      extrude(fobShape(), 0.045, 0.016),
      prop(switches, colour, 0.16, 0, fobText(big, small), ink),
      fob,
    );
    plate.position.y = -0.15;
    fob.rotation.z = -0.13;
    fob.position.set(-0.05, 0, 0.06);
    group.add(fob);
  }
  return { group, key, fob, materials };
}

/** The bell on the counter of the office. */
export function makeBell(switches: Switches) {
  const group = new THREE.Group();
  const turn = (points: [number, number][], material: Prop) => {
    const mesh = new THREE.Mesh(
      new THREE.LatheGeometry(
        points.map(([x, y]) => new THREE.Vector2(x, y)),
        64,
      ),
      material,
    );
    group.add(mesh);
    return mesh;
  };
  turn(
    [
      [0, 0],
      [0.52, 0],
      [0.54, 0.02],
      [0.54, 0.05],
      [0.47, 0.09],
      [0.3, 0.12],
      [0, 0.12],
    ],
    prop(switches, '#7a2f22', 0.3, 0),
  );
  const dome: [number, number][] = [
    [0.455, 0.115],
    [0.47, 0.125],
    [0.468, 0.15],
    [0.45, 0.19],
  ];
  for (let i = 1; i <= 16; i++) {
    const angle = (i / 16) * Math.PI * 0.5;
    dome.push([0.45 * Math.cos(angle) + 0.0001, 0.19 + 0.31 * Math.sin(angle)]);
  }
  const shell = turn(dome, prop(switches, '#e4e2dc', 0.1, 1, undefined, undefined, 0));
  const button = turn(
    [
      [0, 0.62],
      [0.045, 0.612],
      [0.062, 0.59],
      [0.055, 0.57],
      [0.022, 0.56],
      [0.022, 0.48],
      [0, 0.48],
    ].reverse() as [number, number][],
    prop(switches, '#d9a850', 0.2, 1),
  );
  return { group, shell, button };
}
