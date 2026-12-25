/** How every surface of the motel is drawn: its paint times the light that was baked on it. */

import * as THREE from 'three';
import { BAKED, PATTERNS, UNIT } from './glsl.ts';

export interface Paint {
  colour: string;
  rough?: number;
  metal?: number;
  foot?: string;
  high?: number;
}

export interface SceneFile {
  /** What the white of each light picture stands for. */
  white: Record<string, number>;
  /** The strip of asphalt with baked light: x from, x to, depth from, depth to. */
  ground: [number, number, number, number];
  paints: Record<string, Paint>;
}

type Light = 'sky' | 'lamps' | 'rooms' | 'open';

/** The switches of the motel. All materials share them. */
export function lights(
  maps: Record<Light | 'around', THREE.Texture>,
  paints: THREE.Texture,
  file: SceneFile,
) {
  const { white } = file;
  return {
    uSkyLight: { value: maps.sky },
    uLampLight: { value: maps.lamps },
    uRoomLight: { value: maps.rooms },
    uOpenLight: { value: maps.open },
    uAround: { value: maps.around },
    uWhite: {
      value: new THREE.Vector4(
        white['motel-sky'],
        white['motel-lamps'],
        white['motel-rooms'],
        white.around,
      ),
    },
    uOpenWhite: { value: white['motel-open'] ?? 0 },
    uDay: { value: new THREE.Color(1, 1, 1) },
    uLamps: { value: 1 },
    uRooms: { value: new THREE.Vector3(1, 1, 1) },
    uOpen: { value: new THREE.Vector3(0, 0, 0) },
    uAroundLight: { value: new THREE.Color(1, 1, 1) },
    uTime: { value: 0 },
    /** Set while the mirror image is drawn. */
    uMirrored: { value: 0 },
    uPaints: { value: paints },
    /** These come from the graphics card, see `patterns.ts`. */
    uNoise: { value: null as THREE.Texture | null },
    uGrit: { value: null as THREE.Texture | null },
    uClouds: { value: null as THREE.Texture | null },
  };
}

export type Switches = ReturnType<typeof lights>;

const VERTEX = /* glsl */ `
${UNIT}
attribute vec2 paint; // Its number, and how light or dark this piece came out
uniform sampler2D uPaints;
varying vec2 vLight;
varying vec3 vWorld, vFacing;
varying vec3 vColour;
varying vec4 vLook;
void main() {
  ivec2 tin = ivec2(int(paint.x + 0.5), 0);
  vColour = pow(texelFetch(uPaints, tin, 0).rgb, vec3(2.2)) * (paint.y / 128.0);
  vLook = texelFetch(uPaints, tin + ivec2(0, 1), 0);
  vLight = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vFacing = unit(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = /* glsl */ `
${PATTERNS}
${UNIT}
${BAKED}
varying vec2 vLight;
varying vec3 vWorld, vFacing;
varying vec3 vColour;
varying vec4 vLook; // rough, metal, how uneven the paint is, how much it stands out
void main() {
  vec3 facing = unit(vFacing);
  vec3 way = normalize(vWorld - cameraPosition);
  float rough = vLook.x, metal = vLook.y, uneven = vLook.z, relief = vLook.w;

  // Plaster and stone are not even, up close.
  vec2 flat_ = abs(facing.y) > 0.6 ? vWorld.xz : (abs(facing.x) > 0.6 ? vWorld.zy : vWorld.xy);
  vec4 near = texture2D(uNoise, flat_ * 2.3);
  float stain = texture2D(uNoise, vec2(flat_.x * 0.72, flat_.y * 0.13)).r - 0.5;
  float rub = near.g - 0.5;
  vec3 paint = vColour * (1.0 + uneven * (rub * 0.20 + stain * 0.30 + (near.a - 0.5) * 0.12));

  // The lamps shine along the wall, from the middle of it up and down.
  float above = vWorld.y > 2.32 ? -1.0 : 1.0;
  vec4 next = texture2D(uNoise, (flat_ + vec2(0.0, 0.005 * above)) * 2.3);
  float bump = clamp((near.g - next.g) * 1.7 + (near.a - next.a) * 0.9, -0.4, 0.4) * relief;
  vec3 light = bakedLight(vLight, bump);

  // Even good enamel is a little wavy.
  vec3 waved = normalize(facing + vec3(rub, near.r - 0.5, stain) * 0.05 * (1.0 - metal));
  vec3 mirrored = reflect(way, waved);
  float edge = 1.0 - clamp(dot(-way, waved), 0.0, 1.0);
  edge *= edge * edge * edge * edge;
  vec3 shine = mix(vec3(0.04), vColour, metal);
  shine += (max(vec3(1.0 - rough), shine) - shine) * edge;
  // Corners that get no light show no reflections either.
  float shelter = clamp(dot(light, vec3(0.6)) + 0.12, 0.0, 1.0);
  float dull = clamp(rough + (near.g - 0.5) * 0.5 * metal, 0.0, 1.0);
  vec3 seen = around(mirrored, dull) * shine * mix(shelter, 1.0, 0.25 * metal) * (1.0 - 0.6 * rough);

  // Worn metal also scatters some of the light that falls on it.
  vec3 colour = paint * light * mix(1.0, 0.7, metal) + seen;
  // Two lamps that only smooth things notice: a warm one on the left, a cool one on the right.
  float polish = 1.0 - smoothstep(0.15, 0.5, rough);
  if (polish > 0.0) {
    vec3 tint = mix(vec3(0.5), vColour, metal);
    float tight = mix(60.0, 2.6, metal);
    float warm = pow(max(dot(mirrored, normalize(vec3(-0.55, 0.62, 0.56))), 0.0), tight);
    float cool = pow(max(dot(mirrored, normalize(vec3(0.80, 0.25, 0.55))), 0.0), tight * 0.8);
    colour += tint * polish * mix(0.45, 1.0, metal)
      * (vec3(1.0, 0.72, 0.42) * warm * uLamps * 0.62 + vec3(0.55, 0.75, 0.82) * cool * uDay * 0.30);
  }
  gl_FragColor = vec4(colour, 1.0);
}`;

const ROUGH_SURFACES = /^(wall|band|block|concrete|stone\d|sand|roof|carpet|inside\d+|mat)$/;
const PLASTER = /^(wall|band|block|stone\d)$/;

/** All paints as a small picture: a row of colours, and below them how each one looks. */
export function palette(names: string[], paints: SceneFile['paints']): THREE.DataTexture {
  const pixels = new Uint8Array(names.length * 8);
  names.forEach((name, i) => {
    const { colour = '#000000', rough = 0.6, metal = 0 } = paints[name] ?? {};
    const hex = parseInt(colour.slice(1), 16);
    pixels.set([hex >> 16, (hex >> 8) & 255, hex & 255, 255], i * 4);
    const uneven = ROUGH_SURFACES.test(name) ? 1 : 0.18;
    const relief = PLASTER.test(name) ? 1 : 0;
    const look = [rough, metal, uneven, relief].map((value) => Math.round(value * 255));
    pixels.set(look, (names.length + i) * 4);
  });
  const texture = new THREE.DataTexture(pixels, names.length, 2);
  texture.needsUpdate = true;
  return texture;
}

/** One material for everything that has paint on it. A vertex says which paint. */
export const surface = (switches: Switches, side: THREE.Side): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side,
    uniforms: switches,
  });

interface Shine {
  colour: string;
  /** The colour in the middle of a tube or a bulb, where it is hottest. */
  core?: string;
  /** How strong the light around it is. */
  power: number;
  /** For large faces, which would blind people if they were as bright as a tube. */
  dim?: number;
  /** The light runs along it, as on the arrow of the road sign. */
  runs?: boolean;
}

/** Something that shines by itself. */
export function glow(
  { uMirrored, uTime }: Pick<Switches, 'uMirrored' | 'uTime'>,
  { colour, core = colour, power, dim = 1, runs = false }: Shine,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    defines: runs ? { RUNS: 1 } : {},
    vertexShader: /* glsl */ `
      ${UNIT}
      varying vec3 vWorld, vFacing;
      void main() {
        vFacing = unit(mat3(modelMatrix) * normal);
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColour, uCore, uOff;
      uniform float uPower, uOn, uDim, uTime, uMirrored;
      varying vec3 vWorld, vFacing;
      void main() {
        float on = uOn;
        #ifdef RUNS
          // The arrow goes to the right and then down.
          float along = floor((vWorld.x - vWorld.y) / 0.195);
          on *= mix(0.3, 1.0, smoothstep(0.45, 0.8, fract(along / 6.0 - uTime * 0.75)));
        #endif
        // The gas is hottest in the middle of the tube.
        float middle = clamp(vFacing.z / max(length(vFacing), 1e-6), 0.0, 1.0);
        vec3 lit = mix(uColour * 1.25, uCore * 1.7, pow(middle, 3.0)) * uDim;
        vec3 dark = uOff * (0.35 + 0.65 * middle * middle);
        // Film would turn strong light white. So the picture shows its colour, and the glow
        // around it comes from the lens, which finds the power in the fourth number.
        lit *= mix(1.0, max(uPower, 1.0), uMirrored);
        gl_FragColor = vec4(mix(dark, lit, on), 1.0 + uPower * on);
      }`,
    uniforms: {
      uMirrored,
      uTime,
      uColour: { value: new THREE.Color(colour) },
      uCore: { value: new THREE.Color(core) },
      uOff: { value: new THREE.Color('#5a3a35') },
      uPower: { value: power },
      uDim: { value: dim },
      uOn: { value: 1 },
    },
  });
}

/** Window glass. It adds what it mirrors to whatever is behind it. */
export const glass = (switches: Switches): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    uniforms: switches,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      ${PATTERNS}
      ${BAKED}
      varying vec3 vWorld;
      void main() {
        vec3 way = normalize(vWorld - cameraPosition);
        vec4 dirt = texture2D(uNoise, vWorld.xy * vec2(0.55, 0.38));
        // Old panes are not quite flat, so what they mirror bends.
        vec3 facing = normalize(vec3((dirt.r - 0.5) * 0.05, (dirt.g - 0.5) * 0.035, 1.0));
        vec3 seen = around(reflect(way, facing), 0.12);
        // The last light of the sky lies across the pane.
        float across = vWorld.x * 0.62 + vWorld.y - floor((vWorld.x * 0.62 + vWorld.y) / 2.6) * 2.6;
        float band = smoothstep(0.35, 0.75, across) * smoothstep(1.75, 1.15, across)
          + 0.6 * smoothstep(1.9, 2.02, across) * smoothstep(2.3, 2.16, across);
        vec3 sheen = vec3(0.30, 0.36, 0.36) * uDay * (0.012 + 0.10 * band) * smoothstep(0.4, 2.6, vWorld.y);
        // Rain has run down here, and left its dust.
        float run = smoothstep(0.58, 0.8, texture2D(uNoise, vec2(vWorld.x * 2.6, vWorld.y * 0.16)).g);
        vec3 dust = vec3(0.022, 0.020, 0.018) * (0.25 * dirt.r + run);
        gl_FragColor = vec4(seen * 0.07 + sheen + dust, 0.03 + 0.04 * run);
      }`,
  });
