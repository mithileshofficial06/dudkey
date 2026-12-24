/** The car park after the rain. It mirrors the motel, more in the puddles and less where it dried. */

import * as THREE from 'three';
import { BAKED, NOISE } from './glsl.ts';
import type { SceneFile, Switches } from './paint.ts';

export interface GroundLight {
  sky: THREE.Texture;
  lamps: THREE.Texture;
  rooms: THREE.Texture;
  roof: THREE.Texture;
}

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
    uWhite: {
      value: new THREE.Vector4(
        white['ground-sky'],
        white['ground-lamps'],
        white['ground-rooms'],
        white.around,
      ),
    },
    uRoofLight: { value: light.roof },
    uRoofWhite: { value: white['ground-roof'] },
    /** How bright VACANCY and NO are over each room. */
    uVacancy: { value: new THREE.Vector3(1, 1, 1) },
    uNo: { value: new THREE.Vector3(0, 0, 0) },
    uNight: night,
    uMirror: { value: null as THREE.Texture | null },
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
      ${NOISE}
      ${BAKED}
      uniform sampler2D uRoofLight, uMirror;
      uniform float uRoofWhite, uNight, uTime;
      uniform vec3 uVacancy, uNo;
      uniform vec4 uStrip;
      uniform vec2 uSize;
      varying vec3 vWorld;

      void main() {
        vec2 at = vec2(vWorld.x, -vWorld.z);
        vec2 spot = vec2((at.x - uStrip.x) / (uStrip.y - uStrip.x), (at.y - uStrip.z) / (uStrip.w - uStrip.z));
        vec2 inside = clamp(spot, 0.004, 0.996);
        vec3 light = bakedLight(inside);

        // The red words on the roof. NO hangs to the left of VACANCY and is shorter.
        vec3 red = vec3(1.0, 0.105, 0.03);
        vec3 words = unpack(texture2D(uRoofLight, inside).rgb, uRoofWhite);
        vec3 no = unpack(texture2D(uRoofLight, clamp(inside + vec2(0.031, 0.0), 0.004, 0.996)).rgb, uRoofWhite) * 0.4;
        light += red * 2.6 * (dot(words, uVacancy) + dot(no, uNo));
        float beyond = smoothstep(0.0, 0.05, min(min(spot.x, 1.0 - spot.x), spot.y));
        light = mix(vec3(0.10, 0.12, 0.13) * uDay, light, beyond);

        // Where the water stands.
        float low = cloud(at * vec2(0.30, 0.72) + 3.7);
        float wet = smoothstep(0.40, 0.66, low);
        float grit = noise(at * 34.0) * 0.5 + noise(at * 90.0) * 0.5;
        float patchy = cloud(at * vec2(0.9, 1.4) + 40.0);

        vec3 tar = vec3(0.030, 0.036, 0.039) * (0.65 + 0.7 * patchy) * (0.7 + 0.6 * grit);
        // Cracks, filled with fresh tar.
        float line = abs(noise(at * vec2(0.55, 0.8) + 9.0) - 0.5) + abs(noise(at * 2.7) - 0.5) * 0.06;
        tar *= mix(0.45, 1.0, smoothstep(0.004, 0.016, line));

        // White lines, worn by tyres.
        float bay = (at.x - 0.6) / 2.75;
        float near = abs(fract(bay + 0.5) - 0.5) * 2.75;
        float painted = step(near, 0.055) * step(-0.1, bay) * step(bay, 6.1) * step(-7.8, at.y) * step(at.y, -3.0);
        float worn = smoothstep(0.30, 0.52, cloud(at * vec2(5.0, 3.0)));
        tar = mix(tar, vec3(0.52, 0.49, 0.42) * (0.75 + 0.3 * grit), painted * worn * 0.8);

        // The mirror image, smeared upwards the rougher the ground is.
        vec2 screen = gl_FragCoord.xy / uSize;
        vec2 ripple = vec2(noise(at * vec2(2.2, 9.0) + uTime * 0.25), noise(at * vec2(1.7, 7.0) - uTime * 0.2)) - 0.5;
        float reach = clamp((-at.y - 1.9) / 9.0, 0.0, 1.0);
        float smear = mix(0.085, 0.012, wet) * (0.25 + reach);
        vec3 seen = vec3(0.0);
        float total = 0.0;
        float jitter = hash(gl_FragCoord.xy + fract(uTime)) - 0.5;
        for (int i = -4; i <= 4; i++) {
          float t = (float(i) + jitter) / 4.0;
          float w = exp(-t * t * 1.6);
          vec2 from = vec2(screen.x, 1.0 - screen.y);
          from += vec2(ripple.x * mix(0.004, 0.0028, wet), ripple.y * mix(0.02, 0.012, wet) + t * smear);
          seen += textureLod(uMirror, clamp(from, 0.001, 0.999), mix(3.2, 0.6, wet)).rgb * w;
          total += w;
        }
        seen /= total;
        vec3 way = normalize(vWorld - cameraPosition);
        float graze = pow(1.0 - clamp(-way.y, 0.0, 1.0), 5.0);
        float mirror = mix(0.10 + 0.16 * grit, 0.62, wet) * graze;
        // Paint and grit break the image.
        mirror *= 1.0 - 0.55 * painted * worn;

        vec3 colour = tar * light * mix(3.1, 1.9, wet) + seen * mirror;
        gl_FragColor = vec4(colour, 1.0);
      }`,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 110), material);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(8, 0, 57);
  return { ground, uniforms };
}
