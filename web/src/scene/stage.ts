/** Points a camera at the motel and draws it, and whatever hangs in front of it. */

import * as THREE from 'three';
import { Lens } from './lens.ts';
import type { Motel } from './motel.ts';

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
  exposure = 1;
  readonly #lens: Lens;
  readonly #mirrorCamera = new THREE.PerspectiveCamera();
  readonly #mirror: THREE.WebGLRenderTarget;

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
    this.#mirror = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    motel.ground.uniforms.uMirror.value = this.#mirror.texture;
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
    const { view } = this;
    const distance = view.high * DISTANCE;
    const zoom = (this.height / view.high) * (distance / (distance + y));
    const middle = this.width / 2;
    const eye = this.height - ((EYE - view.bottom) * this.height) / view.high;
    return { x: middle + (x - view.x) * zoom, y: eye - (z - EYE) * zoom, scale: zoom };
  }

  draw(time: number): void {
    const { renderer, motel, view } = this;
    const aspect = this.width / this.height;
    this.#aim(this.camera, view, aspect, EYE);
    // The mirror world is what an eye below the ground would see.
    this.#aim(this.#mirrorCamera, view, aspect, -EYE);

    motel.switches.uTime.value = time;
    motel.ground.ground.visible = false;
    renderer.setRenderTarget(this.#mirror);
    renderer.clear();
    renderer.render(motel.scene, this.#mirrorCamera);
    motel.ground.ground.visible = true;

    renderer.setRenderTarget(this.#lens.picture);
    renderer.clear();
    renderer.render(motel.scene, this.camera);
    renderer.clearDepth();
    renderer.render(this.overlay, this.overlayCamera);
    this.#lens.develop(time, this.exposure);
  }

  /** The lens is shifted, not tilted, so that upright lines stay upright. */
  #aim(camera: THREE.PerspectiveCamera, view: View, aspect: number, eye: number): void {
    const distance = view.high * DISTANCE;
    // Nothing is closer than the ground at the lower edge of the picture.
    const near = distance * Math.min(0.2, (0.8 * EYE) / (EYE - view.bottom));
    const k = near / distance;
    const sign = Math.sign(eye);
    const top = (view.bottom + view.high - EYE) * k;
    const bottom = (view.bottom - EYE) * k;
    const half = ((view.high * aspect) / 2) * k;
    camera.position.set(view.x, eye, distance);
    camera.updateMatrixWorld();
    camera.projectionMatrix.makePerspective(
      -half,
      half,
      sign > 0 ? top : -bottom,
      sign > 0 ? bottom : -top,
      near,
      1500,
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
}
