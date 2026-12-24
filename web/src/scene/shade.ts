/** The road gets darker where words stand on it, so that they can be read. */

import * as THREE from 'three';
import type { Stage } from './stage.ts';

export class Shade {
  readonly #mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  /** `reach` is how much of the darkness is left at the right edge of the page. */
  constructor(stage: Stage, reach: number) {
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uReach: { value: reach }, uNarrow: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vAt;
        void main() {
          vAt = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uReach, uNarrow;
        varying vec2 vAt;
        void main() {
          // Wide pages have their words on the left, narrow ones above the keys.
          float wide = mix(0.87, 0.87 * uReach, smoothstep(0.26, 0.62, vAt.x + (1.0 - vAt.y) * 0.05));
          float narrow = mix(0.55, 0.88, smoothstep(0.25, 0.6, vAt.y)) * smoothstep(1.0, 0.93, vAt.y);
          gl_FragColor = vec4(0.0050, 0.0085, 0.0100, mix(wide, narrow, uNarrow));
        }`,
    });
    this.#mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    stage.overlay.add(this.#mesh);
  }

  /** `away` is how far the page has moved from this stop, in widths of the page. */
  place(away: number, width: number, height: number, lot: number, narrow: boolean): void {
    this.#mesh.visible = Math.abs(away) < 1;
    this.#mesh.position.set((away + 0.5) * width, lot / 2 - height, -1000);
    this.#mesh.scale.set(width, lot, 1);
    this.#mesh.material.uniforms.uNarrow!.value = narrow ? 1 : 0;
  }
}
