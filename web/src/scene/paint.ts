/** How every surface of the motel is drawn: its paint times the light that was baked on it. */

import * as THREE from 'three';
import { BAKED, NOISE } from './glsl.ts';

export interface SceneFile {
  /** What the white of each light picture stands for. */
  white: Record<string, number>;
  /** The strip of asphalt with baked light: x from, x to, depth from, depth to. */
  ground: [number, number, number, number];
  paints: Record<
    string,
    { colour: string; rough?: number; metal?: number; foot?: string; high?: number }
  >;
  places: { arrow: [number, number][] };
}

export type Uniforms = Record<string, THREE.IUniform>;

/** The switches of the motel. All materials share them. */
export function lights(
  maps: Record<'sky' | 'lamps' | 'rooms' | 'around', THREE.Texture>,
  file: SceneFile,
) {
  const { white } = file;
  return {
    uSkyLight: { value: maps.sky },
    uLampLight: { value: maps.lamps },
    uRoomLight: { value: maps.rooms },
    uAround: { value: maps.around },
    uWhite: {
      value: new THREE.Vector4(
        white['motel-sky'],
        white['motel-lamps'],
        white['motel-rooms'],
        white.around,
      ),
    },
    uDay: { value: new THREE.Color(1, 1, 1) },
    uLamps: { value: 1 },
    uRooms: { value: new THREE.Vector3(1, 1, 1) },
    uAroundLight: { value: new THREE.Color(1, 1, 1) },
    uTime: { value: 0 },
  };
}

export type Switches = ReturnType<typeof lights>;

const VERTEX = /* glsl */ `
varying vec2 vLight;
varying vec3 vWorld, vFacing;
void main() {
  vLight = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vFacing = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = /* glsl */ `
${NOISE}
${BAKED}
uniform vec3 uColour;
uniform float uRough, uMetal, uGrain;
varying vec2 vLight;
varying vec3 vWorld, vFacing;
void main() {
  vec3 facing = normalize(vFacing);
  vec3 way = normalize(vWorld - cameraPosition);
  vec3 light = bakedLight(vLight);

  // Plaster and stone are not even, up close.
  vec2 flat_ = abs(facing.y) > 0.6 ? vWorld.xz : (abs(facing.x) > 0.6 ? vWorld.zy : vWorld.xy);
  float rub = cloud(flat_ * 26.0) - 0.48;
  float stain = cloud(vec2(flat_.x * 3.1, flat_.y * 0.55)) - 0.48;
  vec3 paint = uColour * (1.0 + uGrain * (rub * 0.26 + stain * 0.16));

  vec3 mirrored = reflect(way, facing);
  float edge = pow(1.0 - max(dot(-way, facing), 0.0), 5.0);
  vec3 shine = mix(vec3(0.04), uColour, uMetal);
  shine += (max(vec3(1.0 - uRough), shine) - shine) * edge;
  // Corners that get no light show no reflections either.
  float shelter = clamp(dot(light, vec3(0.6)) + 0.12, 0.0, 1.0);
  vec3 seen = around(mirrored, uRough) * shine * mix(shelter, 1.0, 0.25 * uMetal) * (1.0 - 0.6 * uRough);

  // Worn metal also scatters some of the light that falls on it.
  vec3 colour = paint * light * mix(1.0, 0.7, uMetal) + seen;
  // Two lamps that only smooth things notice: a warm one on the left, a cool one on the right.
  float polish = 1.0 - smoothstep(0.15, 0.5, uRough);
  vec3 tint = mix(vec3(0.5), uColour, uMetal);
  float tight = mix(60.0, 2.6, uMetal);
  float warm = pow(max(dot(mirrored, normalize(vec3(-0.55, 0.62, 0.56))), 0.0), tight);
  float cool = pow(max(dot(mirrored, normalize(vec3(0.80, 0.25, 0.55))), 0.0), tight * 0.8);
  colour += tint * polish * mix(0.45, 1.0, uMetal)
    * (vec3(1.0, 0.72, 0.42) * warm * uLamps * 0.62 + vec3(0.55, 0.75, 0.82) * cool * uDay * 0.30);
  gl_FragColor = vec4(colour, 1.0);
}`;

const ROUGH_SURFACES = /^(wall|band|block|concrete|stone\d|sand|roof|carpet|inside\d+|mat)$/;

export function paint(name: string, file: SceneFile, switches: Switches): THREE.ShaderMaterial {
  const { colour = '#888888', rough = 0.6, metal = 0 } = file.paints[name] ?? {};
  return new THREE.ShaderMaterial({
    name,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: name === 'curtain' || name.startsWith('shade') ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: {
      ...switches,
      uColour: { value: new THREE.Color(colour) },
      uRough: { value: rough },
      uMetal: { value: metal },
      uGrain: { value: ROUGH_SURFACES.test(name) ? 1 : 0.18 },
    },
  });
}

/**
 * Something that shines by itself. `power` above one makes it glow. With a clock,
 * its light runs along the arrow of the road sign.
 */
export function glow(
  colour: string,
  power: number,
  clock?: THREE.IUniform<number>,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    defines: clock ? { RUNS: 1 } : {},
    vertexShader: /* glsl */ `
      varying vec3 vWorld, vFacing;
      void main() {
        vFacing = normalize(mat3(modelMatrix) * normal);
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColour, uOff;
      uniform float uPower, uOn, uTime;
      varying vec3 vWorld, vFacing;
      void main() {
        float on = uOn;
        #ifdef RUNS
          // The arrow goes to the right and then down.
          float along = floor((vWorld.x - vWorld.y) / 0.195);
          on *= mix(0.3, 1.0, smoothstep(0.45, 0.8, fract(along / 6.0 - uTime * 0.75)));
        #endif
        // The gas is hottest in the middle of the tube.
        float middle = pow(clamp(normalize(vFacing).z, 0.0, 1.0), 2.2);
        vec3 lit = mix(uColour, vec3(1.0, 0.62, 0.42), 0.42 * middle * on) * uPower * (0.7 + 0.5 * middle);
        vec3 dark = uOff * (0.35 + 0.65 * middle);
        gl_FragColor = vec4(mix(dark, lit, on), 1.0);
      }`,
    uniforms: {
      uColour: { value: new THREE.Color(colour) },
      uOff: { value: new THREE.Color('#5a3a35') },
      uPower: { value: power },
      uOn: { value: 1 },
      uTime: clock ?? { value: 0 },
    },
  });
}
