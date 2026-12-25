/** The car park after the rain. It mirrors the motel: sharp in the puddles, smeared where it dried. */

import * as THREE from 'three';
import { BAKED, EVENING, PATTERNS } from './glsl.ts';
import type { SceneFile, Switches } from './paint.ts';

export type GroundLight = Record<'sky' | 'lamps' | 'rooms' | 'open' | 'roof', THREE.Texture>;

/** How many places of the mirror image the damp asphalt mixes. */
const LOOKS = 9;

export function makeGround(
  file: SceneFile,
  light: GroundLight,
  switches: Switches,
  night: THREE.IUniform<number>,
) {
  const { white, ground: strip } = file;
  const uniforms = {
    ...switches,
    uSkyLight: { value: light.sky },
    uLampLight: { value: light.lamps },
    uRoomLight: { value: light.rooms },
    uOpenLight: { value: light.open },
    uWhite: {
      value: new THREE.Vector4(
        white['ground-sky'],
        white['ground-lamps'],
        white['ground-rooms'],
        white.around,
      ),
    },
    uOpenWhite: { value: white['ground-open'] ?? 0 },
    uRoofLight: { value: light.roof },
    uRoofWhite: { value: white['ground-roof'] },
    /** How bright VACANCY and NO are over each room. */
    uVacancy: { value: new THREE.Vector3(1, 1, 1) },
    uNo: { value: new THREE.Vector3(0, 0, 0) },
    uNight: night,
    uMirror: { value: null as THREE.Texture | null },
    /** Where the ground is in the mirror image. */
    uMirrorAt: { value: 0 },
    /** Metres at the wall that the page is high, and how far away the eye is. */
    uView: { value: new THREE.Vector2(8, 32) },
    uStrip: { value: new THREE.Vector4(...strip) },
    uSize: { value: new THREE.Vector2(1, 1) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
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
      ${EVENING}
      uniform sampler2D uRoofLight, uMirror;
      uniform float uRoofWhite, uTime, uMirrorAt;
      uniform vec3 uVacancy, uNo;
      uniform vec4 uStrip;
      uniform vec2 uSize, uView;
      varying vec3 vWorld;

      vec2 hash2(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.xx + q.yz) * q.zy);
      }

      /** How much light water sends back, for the sine of the angle at which it is hit. */
      float fresnel(float low) {
        float x = 1.0 - clamp(low, 0.0, 1.0);
        return 0.02 + 0.98 * x * x * x * x * x;
      }

      /** Rings of the last drops. Each cell of a grid has one, now and then. */
      vec2 rings(vec2 at) {
        vec2 lean = vec2(0.0);
        for (int layer = 0; layer < 2; layer++) {
          vec2 p = at * (layer == 0 ? 0.62 : 0.87) + float(layer) * 17.3;
          vec2 cell = floor(p);
          float clock = uTime * 0.31 + hash2(cell + 3.0).x * 7.0;
          float age = fract(clock) * 2.6;
          vec2 to = fract(p) - (0.3 + 0.4 * hash2(cell + floor(clock) * 1.7));
          float far = length(to);
          float wave = (far - age * 0.16) * 52.0;
          float fade = exp(-wave * wave * 0.022 - age * 2.0) * smoothstep(0.30, 0.18, far);
          lean += to / max(far, 0.001) * sin(wave) * fade;
        }
        return lean;
      }

      void main() {
        vec2 at = vec2(vWorld.x, -vWorld.z);
        vec2 spot = vec2((at.x - uStrip.x) / (uStrip.y - uStrip.x), (at.y - uStrip.z) / (uStrip.w - uStrip.z));
        vec2 inside = clamp(spot, 0.004, 0.996);

        vec4 large = texture2D(uNoise, at * vec2(0.052, 0.105) + vec2(0.13, 0.37));
        vec4 patches = texture2D(uNoise, at * vec2(0.21, 0.29) + 0.4);
        vec4 grit = texture2D(uGrit, at * 0.62);
        vec4 coarse = texture2D(uGrit, at.yx * 0.23 + 0.31);

        // Water collects where the ground is low. Around it the tar is still soaked.
        float low = large.r + (patches.g - 0.5) * 0.16;
        float wet = smoothstep(0.505, 0.56, low);
        float damp = smoothstep(0.30, 0.52, low);

        vec3 light = bakedLight(inside, 0.0);
        // The red words on the roof. NO hangs to the left of VACANCY and is shorter.
        vec3 red = vec3(1.0, 0.105, 0.03);
        vec3 words = unpack(texture2D(uRoofLight, inside).rgb, uRoofWhite);
        vec3 no = unpack(texture2D(uRoofLight, clamp(inside + vec2(0.031, 0.0), 0.004, 0.996)).rgb, uRoofWhite) * 0.4;
        light += red * 2.6 * (dot(words, uVacancy) + dot(no, uNo));
        float beyond = smoothstep(0.0, 0.05, min(min(spot.x, 1.0 - spot.x), spot.y));
        light = mix(vec3(0.10, 0.12, 0.13) * uDay, light, beyond);

        // Stones in tar, with patches that were mended.
        float stones = mix(grit.b, coarse.b, 0.35);
        vec3 tar = vec3(0.062, 0.066, 0.066) * (0.45 + 1.1 * stones) * (0.72 + 0.56 * patches.r);
        tar *= mix(1.0, 0.55, damp);
        float crack = texture2D(uNoise, at * vec2(0.085, 0.125) + 0.71).b;
        tar *= mix(0.4, 1.0, smoothstep(0.02, 0.10, crack));

        // White lines, worn by tyres.
        float bay = (at.x - 0.6) / 2.75;
        float near = abs(fract(bay + 0.5) - 0.5) * 2.75;
        float width = fwidth(at.x) * 0.75;
        float painted = smoothstep(0.055 + width, 0.055 - width, near)
          * step(-0.1, bay) * step(bay, 6.1) * step(-7.8, at.y) * step(at.y, -3.0);
        float worn = painted * smoothstep(0.34, 0.56, patches.a * 0.5 + grit.a * 0.3 + large.g * 0.3);
        tar = mix(tar, vec3(0.50, 0.47, 0.40) * (0.7 + 0.35 * stones) * mix(1.0, 0.7, damp), worn * 0.85);

        // ---- What it mirrors ----
        vec3 way = normalize(vWorld - cameraPosition);
        float slope = -way.y;
        // Things that stand close to where they are mirrored smear less.
        float reach = clamp((-at.y - 1.7) / uView.y, 0.004, 1.0);
        vec2 screen = gl_FragCoord.xy / uSize;
        vec2 from = vec2(screen.x, uMirrorAt - screen.y);
        // One radian that a facet leans, in heights of the mirror image.
        float scale = 2.0 * uView.y / uView.x * reach;

        // Puddles: a still surface, a breeze now and then, and the last drops.
        vec2 breeze = texture2D(uNoise, at * vec2(0.35, 0.9) + vec2(uTime * 0.011, uTime * 0.017)).rg
          + texture2D(uNoise, at * vec2(0.52, 1.3) - vec2(uTime * 0.013, uTime * 0.009)).gr - 1.0;
        vec3 water = vec3(0.0);
        if (wet > 0.0) {
          vec2 lean = breeze * 0.016 + rings(at) * 0.035;
          vec2 puddle = from + vec2(lean.x * 0.35, lean.y) * scale;
          water = textureLod(uMirror, clamp(puddle, 0.002, 0.995), 0.4).rgb * fresnel(slope + lean.y);
        }

        // Damp asphalt: every stone leans a little differently and shows another part of the picture.
        vec2 stone = (grit.rg - 0.5) * 0.35 + (coarse.rg - 0.5) * 0.25;
        float rough = mix(0.125, 0.07, damp);
        float shake = hash2(floor(at * vec2(90.0, 45.0))).x;
        float fine = clamp(log2(rough * scale * uSize.y * 0.12), 0.0, 5.0);
        vec3 sum = vec3(0.0);
        float total = 0.0;
        for (int i = 0; i < ${LOOKS}; i++) {
          float q = (float(i) + shake) / ${LOOKS}.0 * 3.1 - 0.75;
          float weight = exp(-0.5 * q * q);
          total += weight;
          float turn = rough * q + stone.y * 0.12;
          vec2 there = from + vec2(stone.x * 0.05, turn) * scale;
          // Facets that lean away look into the ground.
          float open = smoothstep(-0.02, 0.03, slope + turn * 2.0);
          vec3 seen = textureLod(uMirror, clamp(there, vec2(0.002, 0.03), vec2(0.998, 0.985)), fine).rgb;
          sum += seen * fresnel(slope + turn) * weight * open;
        }
        vec3 shine = sum / total * mix(0.62, 1.0, damp) * (0.55 + 0.75 * grit.a);
        shine *= 1.0 - 0.55 * worn;

        vec3 colour = tar * light * mix(3.4, 1.4, wet) + mix(shine, water, wet);
        // The edge of the water catches the light.
        float rim = smoothstep(0.495, 0.512, low) * smoothstep(0.545, 0.515, low);
        colour += shine * rim * 0.5;
        gl_FragColor = vec4(colour, 1.0);
      }`,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 110), material);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(8, 0, 57);
  // After the motel, which hides a part of it.
  ground.renderOrder = 7;
  return { ground, uniforms };
}
