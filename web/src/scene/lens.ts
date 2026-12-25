/** What happens in the camera: light that spills over, film, a little grain. */

import * as THREE from 'three';

const LEVELS = 6;

/**
 * Light can be stronger than white. This takes half the room of the usual numbers for that, and
 * small graphics cards spend most of their time with reading and writing. Not all can draw it.
 */
export const lightIn = ({ extensions }: THREE.WebGLRenderer): THREE.RenderTargetOptions =>
  extensions.has('EXT_color_buffer_float')
    ? { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type }
    : { type: THREE.HalfFloatType };

const COVER = /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/**
 * One broken pixel would be enough to turn half of the picture black, because the glow spreads
 * it. Nothing compares as true with a number that is none, so such a pixel is left out here.
 */
const SANE = /* glsl */ `
vec4 sane(vec4 c) {
  vec4 low = vec4(-1.0), high = vec4(9999.0);
  return all(greaterThan(c, low)) && all(lessThan(c, high)) ? max(c, 0.0) : vec4(0.0);
}`;

export class Lens {
  readonly #renderer: THREE.WebGLRenderer;
  readonly #picture: THREE.WebGLRenderTarget;
  readonly #down: THREE.WebGLRenderTarget[] = [];
  readonly #up: THREE.WebGLRenderTarget[] = [];
  readonly #cover = new THREE.Mesh(new THREE.BufferGeometry());
  readonly #camera = new THREE.Camera();
  readonly #shrink: THREE.ShaderMaterial;
  readonly #grow: THREE.ShaderMaterial;
  readonly #develop: THREE.ShaderMaterial;

  constructor(renderer: THREE.WebGLRenderer, samples: number) {
    this.#renderer = renderer;
    const options = { ...lightIn(renderer), depthBuffer: false };
    this.#picture = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      // Nobody reads the depths afterwards, and to smooth them too is slow on small cards.
      resolveDepthBuffer: false,
      samples,
    });
    for (let i = 0; i < LEVELS; i++) {
      this.#down.push(new THREE.WebGLRenderTarget(4, 4, options));
      if (i < LEVELS - 1) this.#up.push(new THREE.WebGLRenderTarget(4, 4, options));
    }
    // One triangle that covers the whole picture.
    const corners = new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]);
    this.#cover.geometry.setAttribute('position', new THREE.BufferAttribute(corners, 3));
    this.#cover.frustumCulled = false;

    const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({
        vertexShader: COVER,
        fragmentShader,
        uniforms,
        depthTest: false,
        depthWrite: false,
      });

    this.#shrink = pass(
      /* glsl */ `
      ${SANE}
      uniform sampler2D uFrom;
      uniform vec2 uStep;
      uniform float uFirst;
      varying vec2 vAt;
      vec3 take(vec2 by) {
        vec4 c = sane(texture2D(uFrom, vAt + by * uStep));
        // What is brighter than paper spills over, and what says so in the fourth number.
        // Single sparks are held back.
        if (uFirst > 0.5) {
          float high = max(c.r, max(c.g, c.b));
          c.rgb *= smoothstep(0.75, 1.9, high) + max(c.a - 1.0, 0.0);
          c.rgb /= 1.0 + 0.10 * high;
        }
        return c.rgb;
      }
      void main() {
        vec3 sum = take(vec2(0.0)) * 4.0;
        sum += take(vec2(-1, -1)) + take(vec2(1, -1)) + take(vec2(-1, 1)) + take(vec2(1, 1));
        gl_FragColor = vec4(sum / 8.0, 1.0);
      }`,
      { uFrom: { value: null }, uStep: { value: new THREE.Vector2() }, uFirst: { value: 0 } },
    );
    this.#grow = pass(
      /* glsl */ `
      uniform sampler2D uFrom, uBase;
      uniform vec2 uStep;
      varying vec2 vAt;
      void main() {
        vec3 sum = texture2D(uFrom, vAt).rgb * 4.0;
        sum += (texture2D(uFrom, vAt + vec2(1, 0) * uStep).rgb + texture2D(uFrom, vAt - vec2(1, 0) * uStep).rgb
          + texture2D(uFrom, vAt + vec2(0, 1) * uStep).rgb + texture2D(uFrom, vAt - vec2(0, 1) * uStep).rgb) * 2.0;
        sum += texture2D(uFrom, vAt + uStep).rgb + texture2D(uFrom, vAt - uStep).rgb
          + texture2D(uFrom, vAt + vec2(1, -1) * uStep).rgb + texture2D(uFrom, vAt + vec2(-1, 1) * uStep).rgb;
        gl_FragColor = vec4(texture2D(uBase, vAt).rgb + sum / 16.0, 1.0);
      }`,
      { uFrom: { value: null }, uBase: { value: null }, uStep: { value: new THREE.Vector2() } },
    );
    this.#develop = pass(
      /* glsl */ `
      ${SANE}
      uniform sampler2D uPicture, uGlow;
      uniform float uTime, uAspect, uExposure;
      varying vec2 vAt;
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }

      // Film: shadows with a toe, highlights that roll off, colours that hold.
      const mat3 IN = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
      const mat3 OUT = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
      vec3 film(vec3 c) {
        c = IN * c;
        c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
        c = clamp(OUT * c, 0.0, 1.0);
        return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      }
      void main() {
        vec3 c = sane(texture2D(uPicture, vAt)).rgb;
        vec3 glow = sane(texture2D(uGlow, vAt)).rgb;
        c = c + glow * 0.22;
        c *= uExposure;
        vec2 off = (vAt - 0.5) * vec2(min(uAspect, 1.4), 1.0);
        c *= 1.0 - 0.34 * smoothstep(0.35, 1.05, length(off));
        c = film(c);
        c += (hash(vAt * 911.0 + fract(uTime) * 7.0) - 0.5) * 0.013;
        gl_FragColor = vec4(c, 1.0);
      }`,
      {
        uPicture: { value: null },
        uGlow: { value: null },
        uTime: { value: 0 },
        uAspect: { value: 1 },
        uExposure: { value: 1 },
      },
    );
  }

  get picture(): THREE.WebGLRenderTarget {
    return this.#picture;
  }

  resize(width: number, height: number): void {
    this.#picture.setSize(width, height);
    this.#down.forEach((target, i) => {
      target.setSize(Math.max(2, width >> (i + 1)), Math.max(2, height >> (i + 1)));
    });
    this.#up.forEach((target, i) => target.setSize(this.#down[i]!.width, this.#down[i]!.height));
  }

  /** Turns the picture into what goes on the screen. */
  develop(time: number, exposure: number): void {
    let from = this.#picture;
    this.#down.forEach((to, i) => {
      this.#set(this.#shrink, { uFrom: from.texture, uFirst: i === 0 ? 1 : 0 }, from);
      this.#draw(this.#shrink, to);
      from = to;
    });
    for (let i = LEVELS - 2; i >= 0; i--) {
      this.#set(this.#grow, { uFrom: from.texture, uBase: this.#down[i]!.texture }, from);
      this.#draw(this.#grow, this.#up[i]!);
      from = this.#up[i]!;
    }
    const { width, height } = this.#picture;
    this.#set(this.#develop, {
      uPicture: this.#picture.texture,
      uGlow: from.texture,
      uTime: time,
      uAspect: width / height,
      uExposure: exposure,
    });
    this.#draw(this.#develop, null);
  }

  #set(
    material: THREE.ShaderMaterial,
    values: Record<string, unknown>,
    from?: THREE.WebGLRenderTarget,
  ): void {
    for (const [name, value] of Object.entries(values)) material.uniforms[name]!.value = value;
    if (from)
      (material.uniforms.uStep!.value as THREE.Vector2).set(1 / from.width, 1 / from.height);
  }

  #draw(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.#cover.material = material;
    this.#renderer.setRenderTarget(target);
    this.#renderer.render(this.#cover, this.#camera);
  }
}
