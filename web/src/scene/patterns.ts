/**
 * Patterns that the surfaces share: stains, grain, cracks, asphalt and clouds. The graphics card
 * draws them once at the start. Nobody has to load them, and every picture after that is cheap.
 */

import * as THREE from 'three';

/** Noise that repeats without a seam, `cells` times on one tile. */
const TILED = /* glsl */ `
varying vec2 vAt;
vec2 hash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
float value(vec2 at, vec2 cells, float seed) {
  vec2 p = at * cells, i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 a = mod(i, cells), b = mod(i + 1.0, cells);
  return mix(mix(hash2(a + seed).x, hash2(vec2(b.x, a.y) + seed).x, f.x),
             mix(hash2(vec2(a.x, b.y) + seed).x, hash2(b + seed).x, f.x), f.y);
}
float cloudy(vec2 at, vec2 cells, int octaves, float seed) {
  float sum = 0.0, size = 0.5, all = 0.0;
  for (int i = 0; i < octaves; i++) {
    sum += value(at, cells, seed + float(i) * 17.0) * size;
    all += size;
    cells *= 2.0;
    size *= 0.5;
  }
  return sum / all;
}`;

const COVER = /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

export interface Patterns {
  /** Large clouds, finer ones, cracks and grain, one in each channel. */
  noise: THREE.Texture;
  /** Asphalt from above: how each stone leans (two channels), its shade and its height. */
  grit: THREE.Texture;
  /** Long flat clouds: how thick they are, and how much of the evening they catch. */
  clouds: THREE.Texture;
}

export function makePatterns(renderer: THREE.WebGLRenderer): Patterns {
  const corners = new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(corners, 3));
  const camera = new THREE.Camera();
  const sharp = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const draw = (width: number, height: number, main: string): THREE.Texture => {
    const target = new THREE.WebGLRenderTarget(width, height, {
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      anisotropy: sharp,
    });
    const material = new THREE.ShaderMaterial({
      vertexShader: COVER,
      fragmentShader: `${TILED}\nvoid main() {${main}}`,
      depthTest: false,
      depthWrite: false,
    });
    const cover = new THREE.Mesh(geometry, material);
    cover.frustumCulled = false;
    renderer.setRenderTarget(target);
    renderer.render(cover, camera);
    renderer.setRenderTarget(null);
    material.dispose();
    return target.texture;
  };

  const noise = draw(
    1024,
    1024,
    /* glsl */ `
    float large = cloudy(vAt, vec2(4.0), 7, 3.0);
    float fine = cloudy(vAt, vec2(18.0), 5, 91.0);
    // Two veins of different size. Where the noise passes its middle, there is a crack.
    vec2 bent = vAt + (vec2(cloudy(vAt, vec2(9.0), 3, 7.0), cloudy(vAt, vec2(9.0), 3, 57.0)) - 0.5) * 0.09;
    float vein = min(abs(value(bent, vec2(5.0), 31.0) - 0.5) * 2.2, abs(value(bent, vec2(11.0), 77.0) - 0.5) * 3.4 + 0.02);
    float grain = cloudy(vAt, vec2(150.0), 3, 13.0);
    gl_FragColor = vec4(large, fine, clamp(vein * 6.0, 0.0, 1.0), grain);`,
  );

  const grit = draw(
    1024,
    1024,
    /* glsl */ `
    // Broken stones, pressed flat by the roller. The nearest one is on top.
    vec2 cells = vec2(150.0);
    vec2 p = vAt * cells, home = floor(p);
    float best = 9.0, next = 9.0;
    vec2 away = vec2(0.0), own = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 cell = home + vec2(x, y);
      vec2 spot = hash2(mod(cell, cells) + 5.0);
      vec2 to = cell + 0.15 + 0.7 * spot - p;
      float far = dot(to, to);
      if (far < best) { next = best; best = far; away = to; own = hash2(mod(cell, cells) + 61.0); }
      else if (far < next) next = far;
    }
    float edge = sqrt(next) - sqrt(best);
    float top = smoothstep(0.0, 0.34, edge);
    // Each stone lies a little differently, and is round at its edge.
    vec2 lean = (own - 0.5) * 0.9 * top - away * (1.0 - top) * 1.6;
    vec2 swell = vec2(cloudy(vAt, vec2(12.0), 3, 21.0), cloudy(vAt, vec2(12.0), 3, 43.0)) - 0.5;
    lean += swell * 0.8;
    float shade = mix(0.25, 0.45 + 0.55 * own.x * own.y + 0.2 * own.x, top);
    gl_FragColor = vec4(lean * 0.5 + 0.5, shade, top * (0.6 + 0.4 * own.y));`,
  );

  const clouds = draw(
    2048,
    512,
    /* glsl */ `
    vec2 at = vAt;
    vec2 warp = vec2(cloudy(at, vec2(6.0, 5.0), 4, 5.0), cloudy(at, vec2(6.0, 5.0), 4, 85.0)) - 0.5;
    vec2 bent = at + warp * vec2(0.09, 0.05);
    float body = cloudy(bent, vec2(5.0, 9.0), 7, 11.0);
    float body2 = cloudy(bent + vec2(0.0, -0.022), vec2(5.0, 9.0), 6, 11.0);
    float comb = cloudy(at + warp * 0.03, vec2(26.0, 20.0), 5, 47.0);
    float dense = smoothstep(0.47, 0.74, body + (comb - 0.5) * 0.24);
    float below = smoothstep(0.47, 0.74, body2 + (comb - 0.5) * 0.16);
    float lit = clamp(0.35 + (dense - below) * 2.4 + (comb - 0.5) * 0.9, 0.0, 1.0);
    gl_FragColor = vec4(dense, lit, comb, 1.0);`,
  );
  return { noise, grit, clouds };
}
