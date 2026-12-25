/** The sky, the mountains and everything else that is too far away to walk to. */

import * as THREE from 'three';
import { EVENING, PATTERNS } from './glsl.ts';
import type { SceneFile, Switches } from './paint.ts';

const HAZE = /* glsl */ `
uniform float uNight;
vec3 darken(vec3 colour) {
  return mix(colour * 0.92, colour * vec3(0.16, 0.19, 0.23), uNight);
}`;

export function makeSky(night: THREE.IUniform<number>, switches: Switches): THREE.Mesh {
  const { uTime, uClouds, uNoise, uGrit } = switches;
  const material = new THREE.ShaderMaterial({
    depthWrite: false,
    uniforms: { uNight: night, uTime, uClouds, uNoise, uGrit },
    vertexShader: /* glsl */ `
      varying vec3 vWay;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWay = world.xyz - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      ${PATTERNS}
      ${EVENING}
      uniform float uTime;
      varying vec3 vWay;
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      void main() {
        vec3 way = normalize(vWay);
        float up = max(way.y, 0.0);
        vec3 colour = evening(up);

        // Two layers of clouds: large ones with a glowing belly, and thin veils high above.
        float flat_ = way.x / max(-way.z, 0.2);
        vec2 at = vec2(flat_ * 0.92 + uTime * 0.00025, up * 3.4 + 0.10);
        vec4 near = texture2D(uClouds, at);
        vec4 high = texture2D(uClouds, vec2(flat_ * 0.55 - uTime * 0.00012 + 0.37, up * 2.1 + 0.43));
        vec3 belly = mix(vec3(1.00, 0.42, 0.24), vec3(0.42, 0.17, 0.14), uNight);
        vec3 rim = mix(vec3(1.05, 0.74, 0.50), vec3(0.30, 0.20, 0.19), uNight);
        vec3 body = mix(vec3(0.42, 0.33, 0.34), vec3(0.060, 0.085, 0.10), uNight);
        float veil = high.r * 0.42 * smoothstep(0.02, 0.09, up);
        colour = mix(colour, mix(rim, belly, 0.35), veil * 0.55);
        float thick = near.r * smoothstep(0.004, 0.045, up) * smoothstep(0.30, 0.10, up);
        vec3 cloud = mix(body, belly, smoothstep(0.30, 0.85, near.g));
        cloud = mix(cloud, rim, smoothstep(0.75, 1.0, near.g) * (1.0 - near.r) * 0.8);
        colour = mix(colour, cloud, thick * 0.82);

        // The first stars.
        vec2 grid = way.xy * 210.0;
        float star = step(0.985, hash(floor(grid)));
        float blink = 0.6 + 0.4 * sin(uTime * 1.7 + hash(floor(grid) + 3.0) * 40.0);
        star *= smoothstep(0.32, 0.0, length(fract(grid) - 0.5)) * blink * (1.0 - thick);
        colour += star * smoothstep(0.08, 0.2, up) * uNight * 0.9;
        gl_FragColor = vec4(colour * 0.92, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2400, 900), material);
  sky.position.set(0, 330, -700);
  // After everything that hides a part of it, so that nobody paints what nobody sees.
  sky.renderOrder = 10;
  return sky;
}

/** Rock that is paler and more dusty towards the ground. */
export function farPaint(
  name: string,
  file: SceneFile,
  night: THREE.IUniform<number>,
  { uNoise, uGrit, uClouds }: Switches,
): THREE.ShaderMaterial {
  const { colour = '#23292a', foot = colour, high = 1 } = file.paints[name] ?? {};
  const kind = name.startsWith('mesa') ? 0 : name === 'sand' ? 1 : 2;
  return new THREE.ShaderMaterial({
    uniforms: {
      uNight: night,
      uNoise,
      uGrit,
      uClouds,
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
      ${PATTERNS}
      ${HAZE}
      uniform vec3 uTop, uFoot;
      uniform float uHigh;
      varying vec3 vWorld;
      void main() {
        vec3 colour;
        #if KIND == 0
          float up = clamp(vWorld.y / uHigh, 0.0, 1.0);
          colour = mix(uFoot, uTop, smoothstep(0.0, 0.78, up));
          // Layers of stone that lie a little askew, cliffs that the rain has cut, and rubble below.
          vec2 bent = texture2D(uNoise, vec2(vWorld.x * 0.0047, up * 0.31)).rg - 0.5;
          float layer = texture2D(uNoise, vec2(vWorld.x * 0.0008 + bent.x * 0.03, up * 1.7 + bent.y * 0.36)).g - 0.5;
          float cut = texture2D(uNoise, vec2(vWorld.x * 0.021 + bent.x * 0.55 + up * 0.05, up * 0.045 + bent.y * 0.12)).g;
          float cliff = smoothstep(0.34, 0.62, up + bent.y * 0.25);
          float rubble = texture2D(uNoise, vWorld.xy * vec2(0.031, 0.047)).g - 0.5;
          colour *= 1.0 + layer * 0.24 * cliff - smoothstep(0.52, 0.80, cut) * 0.26 * cliff + rubble * 0.18 * (1.0 - cliff);
        #elif KIND == 1
          float far = smoothstep(4.0, 120.0, -vWorld.z);
          float tuft = texture2D(uNoise, vWorld.xz * vec2(0.05, 0.016)).g * (1.0 - far);
          colour = mix(uTop * (0.42 + 0.22 * tuft), vec3(0.86, 0.55, 0.36), far);
        #else
          colour = uTop * 0.55;
        #endif
        gl_FragColor = vec4(darken(colour), 1.0);
      }`,
  });
}
