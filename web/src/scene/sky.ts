/** The sky, the mountains and everything else that is too far away to walk to. */

import * as THREE from 'three';
import { NOISE } from './glsl.ts';
import type { SceneFile } from './paint.ts';

/** Colours from the horizon up. The height is the sine of the angle above it. */
const HEIGHTS = [0, 0.035, 0.08, 0.135, 0.21, 0.45];
const DUSK = ['#e58f5f', '#f2b07c', '#edcfa0', '#b9ccb4', '#6fa29d', '#3d6f76'];
const NIGHT = ['#c0714f', '#a88069', '#6f8a84', '#3f6b70', '#24505a', '#173a46'];

const ramp = (name: string, colours: string[]) => {
  const stops = colours.map((hex) => {
    const { r, g, b } = new THREE.Color(hex);
    return `vec3(${[r, g, b].map((v) => v.toFixed(4)).join(',')})`;
  });
  const mixes = HEIGHTS.slice(1).map(
    (to, i) =>
      `c = mix(c, ${stops[i + 1]}, smoothstep(${HEIGHTS[i]!.toFixed(3)}, ${to.toFixed(3)}, up));`,
  );
  return `vec3 ${name}(float up) { vec3 c = ${stops[0]}; ${mixes.join(' ')} return c; }`;
};

const HAZE = /* glsl */ `
uniform float uNight;
const vec3 HAZE_DUSK = vec3(0.80, 0.47, 0.29);
const vec3 HAZE_NIGHT = vec3(0.22, 0.13, 0.12);
vec3 darken(vec3 colour) {
  return mix(colour * 0.86, colour * vec3(0.16, 0.19, 0.23), uNight);
}`;

export function makeSky(night: THREE.IUniform<number>, time: THREE.IUniform<number>): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    depthWrite: false,
    uniforms: { uNight: night, uTime: time },
    vertexShader: /* glsl */ `
      varying vec3 vWay;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWay = world.xyz - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      ${NOISE}
      ${ramp('dusk', DUSK)}
      ${ramp('night', NIGHT)}
      uniform float uNight, uTime;
      varying vec3 vWay;
      void main() {
        vec3 way = normalize(vWay);
        float up = max(way.y, 0.0);
        vec3 colour = mix(dusk(up), night(up), uNight);

        // Long flat clouds, lit from below.
        vec2 at = vec2(way.x * 5.0 + uTime * 0.0012, way.y * 88.0);
        float thick = smoothstep(0.52, 0.78, cloud(at + cloud(at * 0.4) * 0.9));
        thick *= smoothstep(0.0, 0.05, up) * smoothstep(0.34, 0.12, up);
        vec3 lit = mix(vec3(0.95, 0.46, 0.27), vec3(0.42, 0.19, 0.16), uNight);
        colour = mix(colour, lit, thick * 0.55);

        // The first stars.
        vec2 grid = way.xy * 210.0;
        float star = step(0.985, hash(floor(grid)));
        float blink = 0.6 + 0.4 * sin(uTime * 1.7 + hash(floor(grid) + 3.0) * 40.0);
        star *= smoothstep(0.32, 0.0, length(fract(grid) - 0.5)) * blink;
        colour += star * smoothstep(0.08, 0.2, up) * uNight * 0.9;
        gl_FragColor = vec4(colour * 0.86, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2400, 900), material);
  sky.position.set(0, 330, -700);
  sky.renderOrder = -10;
  return sky;
}

/** Rock that is paler and more dusty towards the ground. */
export function farPaint(
  name: string,
  file: SceneFile,
  night: THREE.IUniform<number>,
): THREE.ShaderMaterial {
  const { colour = '#23292a', foot = colour, high = 1 } = file.paints[name] ?? {};
  const kind = name.startsWith('mesa') ? 0 : name === 'sand' ? 1 : 2;
  return new THREE.ShaderMaterial({
    uniforms: {
      uNight: night,
      uTop: { value: new THREE.Color(colour) },
      uFoot: { value: new THREE.Color(foot) },
      uHigh: { value: high },
    },
    defines: { KIND: kind },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      ${NOISE}
      ${HAZE}
      uniform vec3 uTop, uFoot;
      uniform float uHigh;
      varying vec3 vWorld;
      void main() {
        vec3 colour;
        #if KIND == 0
          float up = clamp(vWorld.y / uHigh, 0.0, 1.0);
          colour = mix(uFoot, uTop, smoothstep(0.0, 0.78, up));
          // Layers of stone, and grooves that the rain cut.
          float layer = noise(vec2(vWorld.x * 0.05, vWorld.y * 1.9 / uHigh * 14.0));
          float groove = noise(vec2(vWorld.x * 0.9, vWorld.y * 0.05));
          colour *= 1.0 + (layer - 0.5) * 0.10 * up + (groove - 0.5) * 0.16 * smoothstep(0.35, 0.8, up);
        #elif KIND == 1
          float far = smoothstep(4.0, 120.0, -vWorld.z);
          float tuft = noise(vWorld.xz * vec2(0.8, 0.25)) * (1.0 - far);
          colour = mix(uTop * (0.42 + 0.22 * tuft), vec3(0.86, 0.55, 0.36), far);
        #else
          colour = uTop * 0.55;
        #endif
        gl_FragColor = vec4(darken(colour), 1.0);
      }`,
  });
}
