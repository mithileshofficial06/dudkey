/** Loads the motel that Blender built, and hands out its moving parts. */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { type GroundLight, makeGround } from './ground.ts';
import { type SceneFile, type Switches, glow, lights, paint } from './paint.ts';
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
  neon: {
    no: Record<Number, THREE.ShaderMaterial>;
    vacancy: Record<Number, THREE.ShaderMaterial>;
    name: THREE.ShaderMaterial;
    bulbs: THREE.ShaderMaterial;
  };
  /** The white board of the road sign. */
  board: THREE.Mesh;
}

/** Left side of each room, and where its door hangs. */
export const ROOM_X: Record<Number, number> = { '101': 0.6, '102': 6.9, '103': 12.6 };
const HINGE = 0.456;

/** `small` loads the light in half the size, for phones. */
export async function loadMotel(
  base: string,
  small: boolean,
  onProgress: (part: number) => void,
): Promise<Motel> {
  const file = (await (await fetch(`${base}scene.json`)).json()) as SceneFile;
  let done = 0;
  const all = 9;
  const step = <T>(value: T): T => {
    onProgress(++done / all);
    return value;
  };
  const picture = (name: string) => loadPicture(`${base}${name}.webp`).then(step);
  const light = (name: string) => picture(small ? `small/${name}` : name);
  const [model, sky, lamps, rooms, around, gSky, gLamps, gRooms, gRoof] = await Promise.all([
    loadModel(`${base}motel.glb.gz`).then(step),
    light('motel-sky'),
    light('motel-lamps'),
    light('motel-rooms'),
    picture('around'),
    light('ground-sky'),
    light('ground-lamps'),
    light('ground-rooms'),
    light('ground-roof'),
  ]);

  around.generateMipmaps = true;
  around.minFilter = THREE.LinearMipmapLinearFilter;
  around.wrapS = THREE.RepeatWrapping;

  const switches = lights({ sky, lamps, rooms, around }, file);
  const night = { value: 0 };
  const scene = new THREE.Scene();
  scene.add(makeSky(night, switches.uTime));
  const groundLight: GroundLight = { sky: gSky, lamps: gLamps, rooms: gRooms, roof: gRoof };
  const ground = makeGround(file, groundLight, switches, night);
  scene.add(ground.ground);

  const byNumber = <T>(make: (number: Number) => T) =>
    Object.fromEntries(NUMBERS.map((number) => [number, make(number)])) as Record<Number, T>;
  const neon: Motel['neon'] = {
    no: byNumber(() => glow('#ff3a1c', 3.4)),
    vacancy: byNumber(() => glow('#ff3a1c', 3.4)),
    name: glow('#ff3a1c', 3.2),
    bulbs: glow('#ffc46b', 3.6, switches.uTime),
  };
  const doors = byNumber((number) => {
    const door = new THREE.Group();
    door.position.set(ROOM_X[number] + HINGE, 0, -0.042);
    scene.add(door);
    return door;
  });
  const coins = byNumber(() => {
    const heap = new THREE.Group();
    scene.add(heap);
    return heap;
  });

  const paints = new Map<string, THREE.Material>();
  const paintFor = (part: string, name: string): THREE.Material => {
    // Sand near the motel has baked light, sand on the horizon has none.
    const key = part === 'far' ? `far ${name}` : name;
    const known = paints.get(key);
    if (known) return known;
    const made = choosePaint(part, name);
    paints.set(key, made);
    return made;
  };
  const choosePaint = (part: string, name: string): THREE.Material => {
    const [, word, number] = /^neon (name|no|vacancy)(\d*)$/.exec(name) ?? [];
    if (word === 'name') return neon.name;
    if (word) return neon[word as 'no' | 'vacancy'][number as Number];
    if (name === 'arrowbulb') return neon.bulbs;
    if (name === 'officebulb' || name === 'boardlamp') return glow('#ffd9a0', 2.6);
    if (name === 'machineface') return glow('#c9fff0', 1.25);
    if (name === 'board') return glow('#fff0d2', 1.15);
    if (part === 'far') return farPaint(name, file, night);
    return paint(name, file, switches);
  };

  // Where the asphalt ends, the desert has not begun yet.
  const verge = new THREE.Mesh(new THREE.PlaneGeometry(320, 8), paintFor('far', 'sand'));
  verge.rotation.x = -Math.PI / 2;
  verge.position.set(20, -0.02, -2);
  scene.add(verge);

  let board: THREE.Mesh | undefined;
  const pieces: THREE.Mesh[] = [];
  model.traverse((thing) => {
    if (thing instanceof THREE.Mesh) pieces.push(thing);
  });
  for (const mesh of pieces) {
    const [part = '', name = ''] = nameOf(mesh).split('|');
    // The page draws these itself, or leaves them out.
    if (part === 'boardletters' || part === 'lines' || part.startsWith('glass')) continue;
    mesh.material = paintFor(part, name);
    mesh.matrixAutoUpdate = true;
    const number = part.slice(-3) as Number;
    if (part.startsWith('door')) {
      const door = doors[number];
      mesh.position.sub(door.position);
      door.add(mesh);
    } else if (part.startsWith('coins')) {
      coins[number].add(mesh);
    } else {
      scene.add(mesh);
    }
    if (part === 'board') board = mesh;
  }
  return { scene, switches, night, ground, doors, coins, neon, board: board! };
}

const nameOf = (thing: THREE.Object3D): string => thing.userData.name ?? thing.name;

async function loadModel(url: string): Promise<THREE.Group> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`${url}: ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  // Some servers unpack it on the way.
  const packed = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const stream = new Blob([bytes]).stream();
  const open = packed ? stream.pipeThrough(new DecompressionStream('gzip')) : stream;
  const { scene } = await new GLTFLoader().parseAsync(await new Response(open).arrayBuffer(), '');
  return scene;
}

function loadPicture(url: string): Promise<THREE.Texture> {
  return new Promise((done, fail) => {
    new THREE.TextureLoader().load(
      url,
      (texture) => {
        // These are numbers, not colours. The shader unpacks them.
        texture.colorSpace = THREE.NoColorSpace;
        texture.anisotropy = 4;
        done(texture);
      },
      undefined,
      () => fail(new Error(`${url} did not load`)),
    );
  });
}
