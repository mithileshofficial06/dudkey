/** Reads the shapes that web/scene/pack.py wrote. */

import * as THREE from 'three';

interface About {
  /** The paints. A vertex names one by its number. */
  paints: string[];
  meshes: {
    name: string;
    at: [number, number, number];
    step: number;
    vertices: number;
    corners: number;
    /** Whether it has paint on it and baked light. The rest shines by itself. */
    lit: boolean;
  }[];
}

export interface Model {
  paints: string[];
  meshes: Map<string, THREE.Mesh>;
}

export const loadModel = async (url: string): Promise<Model> => read(await fetchPacked(url));

/** Fetches a file that was packed with gzip. */
export async function fetchPacked(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const packed = new Uint8Array(await response.arrayBuffer());
  // Some servers unpack it on the way.
  const open = packed[0] !== 0x1f || packed[1] !== 0x8b;
  return open ? packed : await unpack(packed);
}

async function unpack(packed: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Our files say in JSON what is in them, and then come numbers. See web/scene/small.py. */
export function reader<About>(bytes: Uint8Array) {
  const long = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true);
  const about = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + long))) as About;
  let next = 4 + long;

  const part = (count: number) => bytes.subarray(next, (next += count));
  /** The low bytes come first, then the high ones. */
  const words = (count: number): Uint16Array<ArrayBuffer> => {
    const [low, high] = [part(count), part(count)];
    return Uint16Array.from(low, (byte, i) => byte | (high[i]! << 8));
  };
  /** Numbers that were written as the way from one to the next. */
  const steps = (count: number): Uint16Array<ArrayBuffer> => {
    const all = words(count);
    let now = 0;
    all.forEach((way, i) => (all[i] = now += (way >>> 1) ^ -(way & 1)));
    return all;
  };
  return { about, part, words, steps };
}

export function read(bytes: Uint8Array): Model {
  const { about, part, words, steps } = reader<About>(bytes);
  const { paints, meshes } = about;
  /** Puts columns side by side. `wide` leaves room, because graphics cards like fours. */
  const rows = <T extends Uint16Array | Uint8Array | Int8Array>(
    into: T,
    columns: ArrayLike<number>[],
    wide: number,
  ): T => {
    columns.forEach((column, c) => {
      for (let i = 0; i < column.length; i++) into[i * wide + c] = column[i]!;
    });
    return into;
  };

  const made = meshes.map(({ name, at, step, vertices, corners, lit }) => {
    const geometry = new THREE.BufferGeometry();
    const index = words(corners);
    let known = 0;
    index.forEach((back, i) => {
      index[i] = known - back;
      if (back === 0) known++;
    });
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    const put = (
      what: string,
      data: Uint16Array | Uint8Array | Int8Array,
      wide: number,
      shown = 3,
    ) =>
      geometry.setAttribute(
        what,
        new THREE.InterleavedBufferAttribute(
          new THREE.InterleavedBuffer(data, wide),
          shown,
          0,
          what !== 'paint',
        ),
      );
    const place = [steps(vertices), steps(vertices), steps(vertices)];
    put('position', rows(new Uint16Array(vertices * 4), place, 4), 4);
    const facing = [part(vertices), part(vertices), part(vertices)].map(
      (column) => new Int8Array(column.buffer, column.byteOffset, vertices),
    );
    put('normal', rows(new Int8Array(vertices * 4), facing, 4), 4);
    if (lit) {
      put('uv', rows(new Uint16Array(vertices * 2), [steps(vertices), steps(vertices)], 2), 2, 2);
      put('paint', rows(new Uint8Array(vertices * 4), [part(vertices), part(vertices)], 4), 4, 2);
    }
    const mesh = new THREE.Mesh(geometry);
    mesh.name = name;
    mesh.position.set(...at);
    mesh.scale.setScalar(step * 65535);
    return [name, mesh] as const;
  });
  return { paints, meshes: new Map(made) };
}
