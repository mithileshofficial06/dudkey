/** Loads the motel that Blender built, and hands out its moving parts. */

import * as THREE from 'three';
import { type GroundLight, makeGround } from './ground.ts';
import { loadModel } from './model.ts';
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

const LIGHTS = ['motel-sky', 'motel-lamps', 'motel-rooms', 'motel-open'] as const;
const GROUND_LIGHTS = ['ground-sky', 'ground-lamps', 'ground-rooms', 'ground-open', 'ground-roof'];

/** `small` loads the light in half the size, for phones. */
export async function loadMotel(
  base: string,
  small: boolean,
  onProgress: (part: number) => void,
): Promise<Motel> {
  let done = 0;
  const all = LIGHTS.length + GROUND_LIGHTS.length + 2;
  const step = <T>(value: T): T => {
    onProgress(++done / all);
    return value;
  };
  const picture = (name: string) => loadPicture(`${base}${name}.webp`).then(step);
  const light = (name: string) => picture(small ? `small/${name}` : name);
  const [file, model, around, wall, floor] = await Promise.all([
    fetch(`${base}scene.json`).then((answer) => answer.json() as Promise<SceneFile>),
    loadModel(`${base}motel.shape.gz`).then(step),
    picture('around'),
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

  const painted = surface(switches, THREE.FrontSide);
  const cloth = surface(switches, THREE.DoubleSide);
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
      mesh.material = painted;
      coins[number].add(mesh);
      continue;
    }
    if (part.startsWith('still')) mesh.material = painted;
    else if (part.startsWith('glass')) {
      mesh.material = panes;
      mesh.renderOrder = 5;
    } else if (part === 'far') mesh.material = farPaint(paint, file, night, switches);
    else if (paint === 'curtain') mesh.material = cloth;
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
  scene.add(verge);
  const pictures = [...wall, ...floor, around, paints];
  return { scene, switches, night, ground, doors, coins, neon, board: board!, pictures };
}

/** The lamp on the dresser, seen from both sides. */
function shade(switches: Switches): THREE.ShaderMaterial {
  const paint = glow(switches, { colour: '#ffae58', core: '#ffdca6', power: 0.7, dim: 0.9 });
  paint.side = THREE.DoubleSide;
  return paint;
}

async function loadPicture(url: string): Promise<THREE.Texture> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  // These are numbers, not colours. The shader unpacks them. So nobody may improve them.
  const bitmap = await createImageBitmap(await answer.blob(), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  const texture = new THREE.Texture(bitmap);
  texture.flipY = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
