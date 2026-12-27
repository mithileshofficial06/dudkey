/** Points a camera at the motel and draws it, and whatever hangs in front of it. */

import * as THREE from 'three';
import { Lens, lightIn } from './lens.ts';
import { largeOf } from './files.ts';
import { type Motel, decode, refill, release, roomFor } from './motel.ts';
import { makePatterns } from './patterns.ts';

/** Where the camera stands: along the front, and how much of it is in the picture. */
export interface View {
  x: number;
  /** Height of the picture, measured at the wall. */
  high: number;
  /** Lower edge of the picture, measured at the wall. */
  bottom: number;
}

const EYE = 1.55;
/** A long lens from far away keeps the front flat, like a drawing. */
const DISTANCE = 4;
/** The mirror image begins a little below the ground and goes far up into the sky. */
const MIRROR_LOW = -0.05;
/** So many rows of a picture reach the graphics card between two pictures of the motel. */
const STRIP = 256;
/** Whatever is on this layer hangs so high that no puddle shows it. */
export const HIGH = 1;

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly motel: Motel;
  readonly camera = new THREE.PerspectiveCamera();
  readonly overlay = new THREE.Scene();
  readonly overlayCamera = new THREE.OrthographicCamera();
  /** Size of the page in CSS pixels. */
  width = 1;
  height = 1;
  view: View = { x: 0, high: 8, bottom: -2 };
  /** How far the eye steps aside, in metres. The front stays, everything else moves a little. */
  aside = 0;
  exposure = 1;
  /** How many pictures are large by now. */
  sharp = 0;
  readonly #lens: Lens;
  readonly #mirrorCamera = new THREE.PerspectiveCamera();
  readonly #mirror: THREE.WebGLRenderTarget;
  /** The graphics card has forgotten everything, so there is nothing to draw with. */
  #lost = false;

  constructor(canvas: HTMLCanvasElement, motel: Motel) {
    this.motel = motel;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.autoClear = false;
    // The lens does all of this itself.
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.#lens = new Lens(this.renderer, 4);
    this.camera.layers.enable(HIGH);
    this.#mirror = new THREE.WebGLRenderTarget(4, 4, {
      ...lightIn(this.renderer),
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    motel.ground.uniforms.uMirror.value = this.#mirror.texture;
    this.#paint();
    // It happens after a nap, or when its driver starts again.
    canvas.addEventListener('webglcontextlost', () => (this.#lost = true));
    canvas.addEventListener('webglcontextrestored', () => {
      this.#relearn().catch((error) => console.warn('The motel stays dark:', error));
    });
  }

  /** The patterns exist on the graphics card only. */
  #paint(): void {
    const { noise, grit, clouds } = makePatterns(this.renderer);
    const { uNoise, uGrit, uClouds } = this.motel.switches;
    uNoise.value = noise;
    uGrit.value = grit;
    uClouds.value = clouds;
  }

  async #relearn(): Promise<void> {
    await Promise.all(this.motel.pictures.map(refill));
    this.#paint();
    await this.prepare();
    this.#lost = false;
  }

  /** Teaches the graphics card everything before the curtain goes up. */
  async prepare(): Promise<void> {
    const { renderer, motel, camera, overlay, overlayCamera } = this;
    const pause = () => new Promise((done) => setTimeout(done));
    for (const picture of motel.pictures) {
      renderer.initTexture(picture);
      release(picture);
      await pause();
    }
    await Promise.all([
      renderer.compileAsync(motel.scene, camera),
      renderer.compileAsync(overlay, overlayCamera),
    ]);
  }

  /**
   * Puts the large pictures in the place of the small ones, one after the other. The graphics card
   * gets them in strips. All at once would stop everything for a third of a second. `rest` waits
   * for the next moment in which nobody walks.
   */
  async sharpen(rest: () => Promise<void>): Promise<void> {
    const { pictures, switches, ground } = this.motel;
    for (const [at, picture] of pictures.entries()) {
      const name = largeOf(picture.name);
      if (!name) continue;
      const image = await decode(name);
      const { width, height } = image;
      const [from, to] = [new THREE.Texture(image), roomFor(picture, name, image)];
      this.renderer.initTexture(to);
      for (let row = 0; row < height; row += STRIP) {
        await rest();
        // It has forgotten the strips before this one. The small pictures are good enough then.
        if (this.#lost) return;
        const end = Math.min(row + STRIP, height);
        const strip = new THREE.Box2(new THREE.Vector2(0, row), new THREE.Vector2(width, end));
        // The smaller copies, for whatever is far away, are made once it has the whole picture.
        to.generateMipmaps = end === height;
        this.renderer.copyTextureToTexture(from, to, strip, strip.min);
      }
      image.close();
      for (const one of [...Object.values(switches), ...Object.values(ground.uniforms)]) {
        if (one.value === picture) one.value = to;
      }
      picture.dispose();
      pictures[at] = to;
      this.sharp++;
    }
  }

  /**
   * Draws everything at once, also what is out of the picture or hidden. A graphics card learns
   * the last part of its work only when it does it, and that would stop a walk for a moment.
   */
  rehearse(): void {
    const back: (() => void)[] = [];
    for (const scene of [this.motel.scene, this.overlay]) {
      scene.traverse((object) => {
        const { visible, frustumCulled } = object;
        back.push(() => Object.assign(object, { visible, frustumCulled }));
        Object.assign(object, { visible: true, frustumCulled: false });
      });
    }
    this.draw(0);
    for (const undo of back) undo();
    // Reading a point of the picture waits until all of it is done.
    const gl = this.renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  resize(width: number, height: number, ratio: number): void {
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.#lens.resize(size.x, size.y);
    this.#mirror.setSize(size.x >> 1, size.y >> 1);
    this.motel.ground.uniforms.uSize.value.copy(size);
    Object.assign(this.overlayCamera, {
      left: 0,
      right: width,
      top: 0,
      bottom: -height,
      near: -2000,
      far: 2000,
    });
    this.overlayCamera.updateProjectionMatrix();
  }

  /** Where a point of the motel is on the page, in CSS pixels. x to the right, z up, y away. */
  toPage(x: number, z: number, y = 0): { x: number; y: number; scale: number } {
    const { view, aside } = this;
    const distance = view.high * DISTANCE;
    const metre = this.height / view.high;
    const zoom = metre * (distance / (distance + y));
    const middle = this.width / 2 + aside * metre;
    const eye = this.height - (EYE - view.bottom) * metre;
    return { x: middle + (x - view.x - aside) * zoom, y: eye - (z - EYE) * zoom, scale: zoom };
  }

  draw(time: number): void {
    if (this.#lost) return;
    const { renderer, motel, view } = this;
    const { ground, uniforms } = motel.ground;
    this.#aim(this.camera, EYE, view.bottom, view.bottom + view.high);
    // The mirror world is what an eye below the ground would see.
    const low = MIRROR_LOW * view.high;
    this.#aim(this.#mirrorCamera, -EYE, low, low + view.high);
    uniforms.uMirrorAt.value = -view.bottom / view.high - MIRROR_LOW;
    uniforms.uView.value.set(view.high, view.high * DISTANCE);

    motel.switches.uTime.value = time;
    ground.visible = false;
    motel.switches.uMirrored.value = 1;
    renderer.setRenderTarget(this.#mirror);
    renderer.clear();
    renderer.render(motel.scene, this.#mirrorCamera);
    ground.visible = true;
    motel.switches.uMirrored.value = 0;

    const { picture } = this.#lens;
    const { samples } = picture;
    renderer.setRenderTarget(picture);
    renderer.clear();
    // three.js smooths the edges after each scene. That is a third of all the work for a
    // small graphics card, and once is enough. So it does not hear of it the first time.
    picture.samples = 0;
    renderer.render(motel.scene, this.camera);
    picture.samples = samples;
    renderer.clearDepth();
    renderer.render(this.overlay, this.overlayCamera);
    this.#lens.develop(time, this.exposure);
  }

  /**
   * Shows the wall from one height to another. The lens is shifted, not tilted, so that
   * upright lines stay upright.
   */
  #aim(camera: THREE.PerspectiveCamera, eye: number, from: number, to: number): void {
    const { view, aside } = this;
    const distance = view.high * DISTANCE;
    // Nothing is closer than the ground at the lower edge of the picture.
    const near = distance * Math.min(0.2, (0.8 * EYE) / (EYE - view.bottom));
    const k = near / distance;
    const half = (view.high * this.width) / this.height / 2;
    camera.position.set(view.x + aside, eye, distance);
    camera.updateMatrixWorld();
    camera.projectionMatrix.makePerspective(
      (-half - aside) * k,
      (half - aside) * k,
      (to - eye) * k,
      (from - eye) * k,
      near,
      1500,
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
}
