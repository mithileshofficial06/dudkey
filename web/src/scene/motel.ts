/** Loads the motel that Blender built, and hands out its moving parts. */

import * as THREE from 'three';
import { GROUND_LIGHTS, LIGHTS, lightOf, takeFile } from './files.ts';
import { type GroundLight, makeGround } from './ground.ts';
import { loadModel } from './model.ts';
import { gold } from './money.ts';
import { type SceneFile, type Switches, glass, glow, lights, palette, surface } from './paint.ts';
import { farPaint, makeSky } from './sky.ts';

export type Number = '101' | '102' | '103';
export const NUMBERS: Number[] = ['101', '102', '103'];

export interface Motel {
  scene: THREE.Scene;
  switches: Switches;
  night: THREE.IUniform<number>;
  ground: ReturnType<typeof makeGround>;
  /** Each door turns around its hinge. */
  doors: Record<Number, THREE.Group>;
  coins: Record<Number, THREE.Object3D>;
  /** What the locksmith takes out of a door, and what comes in its place. Hung at the keyhole. */
  locks: Record<Number, { old: THREE.Group; fresh: THREE.Group }>;
  /** The needle of each meter. Upright is half of the time. */
  needles: Record<Number, THREE.Group>;
  neon: {
    no: Record<Number, THREE.ShaderMaterial>;
    vacancy: Record<Number, THREE.ShaderMaterial>;
    name: THREE.ShaderMaterial;
    bulbs: THREE.ShaderMaterial;
  };
  /** The white board of the road sign. */
  board: THREE.Mesh;
  /** All pictures, so that the graphics card can take them one after the other. */
  pictures: THREE.Texture[];
}

/** Left side of each room, and where its door hangs. */
export const ROOM_X: Record<Number, number> = { '101': 0.6, '102': 6.9, '103': 12.6 };
const HINGE = 0.456;
/** Where things are, from the left side of a room: along the front, height, and depth. */
export const KEYHOLE = { x: 1.285, z: 0.98, y: -0.01 };
export const POT = { x: 3.1, z: 0.97, y: 0.54 };
/** The middle of the dial of a meter. */
const DIAL = { x: 0.02, z: 1.579, y: -1.965 };

export async function loadMotel(onProgress: (part: number) => void): Promise<Motel> {
  let done = 0;
  const all = LIGHTS.length + GROUND_LIGHTS.length + 2;
  const step = <T>(value: T): T => {
    onProgress(++done / all);
    return value;
  };
  const picture = (name: string) => loadPicture(name).then(step);
  const light = (name: string) => picture(lightOf(name));
  const [file, model, around, wall, floor] = await Promise.all([
    takeFile('scene.json').then(async (file) => JSON.parse(await file.text()) as SceneFile),
    loadModel('motel.shape.gz').then(step),
    picture('around.webp'),
    Promise.all(LIGHTS.map(light)),
    Promise.all(GROUND_LIGHTS.map(light)),
  ]);
  around.wrapS = THREE.RepeatWrapping;

  const [sky, lamps, rooms, open] = wall as [
    THREE.Texture,
    THREE.Texture,
    THREE.Texture,
    THREE.Texture,
  ];
  const paints = palette(model.paints, file.paints);
  const switches = lights({ sky, lamps, rooms, open, around }, paints, file);
  const night = { value: 0 };
  const scene = new THREE.Scene();
  scene.add(makeSky(night, switches));
  const [gSky, gLamps, gRooms, gOpen, gRoof] = floor as THREE.Texture[];
  const groundLight: GroundLight = {
    sky: gSky!,
    lamps: gLamps!,
    rooms: gRooms!,
    open: gOpen!,
    roof: gRoof!,
  };
  const ground = makeGround(file, groundLight, switches, night);
  scene.add(ground.ground);

  const byNumber = <T>(make: (number: Number) => T) =>
    Object.fromEntries(NUMBERS.map((number) => [number, make(number)])) as Record<Number, T>;
  const tube = () => glow(switches, { colour: '#ff1e0c', core: '#ff7a5c', power: 5 });
  const neon: Motel['neon'] = {
    no: byNumber(tube),
    vacancy: byNumber(tube),
    name: tube(),
    bulbs: glow(switches, { colour: '#ffb04a', core: '#ffe2a8', power: 3.4, runs: true }),
  };
  const group = () => {
    const made = new THREE.Group();
    scene.add(made);
    return made;
  };
  const doors = byNumber((number) => {
    const door = group();
    door.position.set(ROOM_X[number] + HINGE, 0, -0.042);
    return door;
  });
  const coins = byNumber(group);
  const locks = byNumber((number) => {
    const [old, fresh] = [new THREE.Group(), new THREE.Group()];
    for (const lock of [old, fresh]) {
      lock.position.set(KEYHOLE.x - HINGE, KEYHOLE.z, 0.042 - KEYHOLE.y);
      doors[number].add(lock);
    }
    fresh.visible = false;
    return { old, fresh };
  });
  const needles = byNumber((number) => {
    const needle = group();
    needle.position.set(ROOM_X[number] + DIAL.x, DIAL.z, -DIAL.y);
    return needle;
  });

  const painted = surface(switches, THREE.FrontSide);
  const cloth = surface(switches, THREE.DoubleSide);
  const coin = gold(switches);
  const panes = glass(switches);
  /** Things that shine, by the name of their paint. */
  const shining = (paint: string): THREE.Material => {
    const [, word, number] = /^neon (name|no|vacancy)(\d*)$/.exec(paint) ?? [];
    if (word === 'name') return neon.name;
    if (word) return neon[word as 'no' | 'vacancy'][number as Number];
    if (paint === 'arrowbulb') return neon.bulbs;
    if (paint === 'machineface')
      return glow(switches, { colour: '#c4f5e6', power: 0.25, dim: 0.62 });
    if (paint === 'board') return glow(switches, { colour: '#ffeccb', power: 0.1, dim: 0.58 });
    if (paint === 'meterface') return glow(switches, { colour: '#ffe6bd', power: 0.12, dim: 0.62 });
    return glow(switches, { colour: '#ffcf8e', core: '#fff0cc', power: 2.6 });
  };

  let board: THREE.Mesh | undefined;
  for (const [name, mesh] of model.meshes) {
    const [part = '', paint = ''] = name.split('|');
    const number = part.slice(-3) as Number;
    // The ground draws these itself.
    if (part === 'lines') continue;
    if (part.startsWith('door')) {
      mesh.material = painted;
      mesh.position.sub(doors[number].position);
      doors[number].add(mesh);
      continue;
    }
    if (part.startsWith('coins')) {
      mesh.material = coin;
      coins[number].add(mesh);
      continue;
    }
    if (part.startsWith('movelock')) {
      mesh.material = painted;
      const { old, fresh } = locks[number];
      mesh.position.sub(doors[number].position).sub(old.position);
      old.add(mesh);
      fresh.add(repaint(mesh, model.paints.indexOf('brass'), model.paints.indexOf('chrome')));
      continue;
    }
    if (part.startsWith('moveneedle')) {
      mesh.material = painted;
      mesh.position.sub(needles[number].position);
      needles[number].add(mesh);
      continue;
    }
    if (part.startsWith('still')) mesh.material = painted;
    else if (part.startsWith('glass')) {
      mesh.material = panes;
      mesh.renderOrder = 5;
    } else if (part === 'far') {
      mesh.material = farPaint(paint, file, night, switches);
      mesh.renderOrder = 8;
    } else if (paint === 'curtain') mesh.material = cloth;
    else if (paint.startsWith('shade')) mesh.material = shade(switches);
    else mesh.material = shining(paint);
    if (part === 'board') board = mesh;
    scene.add(mesh);
  }

  // Where the asphalt ends, the desert has not begun yet.
  const verge = new THREE.Mesh(
    new THREE.PlaneGeometry(320, 8),
    farPaint('sand', file, night, switches),
  );
  verge.rotation.x = -Math.PI / 2;
  verge.position.set(20, -0.02, -2);
  verge.renderOrder = 8;
  scene.add(verge);
  const pictures = [...wall, ...floor, around, paints];
  return {
    scene,
    switches,
    night,
    ground,
    doors,
    coins,
    locks,
    needles,
    neon,
    board: board!,
    pictures,
  };
}

/** The same thing in another metal. */
function repaint(mesh: THREE.Mesh, from: number, to: number): THREE.Mesh {
  const copy = mesh.clone();
  copy.geometry = mesh.geometry.clone();
  const paint = mesh.geometry.attributes.paint!;
  const tins = new Uint8Array(paint.count * 4);
  for (let i = 0; i < paint.count; i++) {
    const tin = paint.getX(i);
    tins.set([tin === from ? to : tin, paint.getY(i)], i * 4);
  }
  const rows = new THREE.InterleavedBuffer(tins, 4);
  copy.geometry.setAttribute('paint', new THREE.InterleavedBufferAttribute(rows, 2, 0));
  return copy;
}

/** The lamp on the dresser, seen from both sides. */
function shade(switches: Switches): THREE.ShaderMaterial {
  const paint = glow(switches, { colour: '#ffae58', core: '#ffdca6', power: 0.7, dim: 0.9 });
  paint.side = THREE.DoubleSide;
  return paint;
}

export async function decode(name: string): Promise<ImageBitmap> {
  // These are numbers, not colours. The shader unpacks them. So nobody may improve them.
  return createImageBitmap(await takeFile(name), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
}

/** The graphics card has its own copy by now. Ours would keep four bytes for every pixel. */
export function release({ image }: THREE.Texture): void {
  if (image instanceof ImageBitmap) image.close();
}

/** Fetches a released picture again. */
export async function refill(picture: THREE.Texture): Promise<void> {
  // The paints were never a file.
  if (picture instanceof THREE.DataTexture) return;
  picture.image = await decode(picture.name);
  picture.source.dataReady = true;
  picture.needsUpdate = true;
}

/** Room on the graphics card for a larger picture of the same thing, and nothing on it yet. */
export function roomFor(picture: THREE.Texture, name: string, { width, height }: ImageBitmap) {
  const room = picture.clone();
  room.name = name;
  room.source = new THREE.Source({ width, height });
  room.source.dataReady = false;
  room.needsUpdate = true;
  return room;
}

async function loadPicture(name: string): Promise<THREE.Texture> {
  const texture = new THREE.Texture(await decode(name));
  texture.name = name;
  texture.flipY = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
