/** The files of the motel. They are on their way while the code that draws it still loads. */

/** The light on the walls and on the ground, as web/scene/bake.py computed it. */
export const LIGHTS = ['motel-sky', 'motel-lamps', 'motel-rooms', 'motel-open'] as const;
export const GROUND_LIGHTS = [
  'ground-sky',
  'ground-lamps',
  'ground-rooms',
  'ground-open',
  'ground-roof',
] as const;

const BASE = `${import.meta.env.BASE_URL}scene/`;
const TRIES = 3;

const asked = new Map<string, Promise<Blob>>();

const SMALL = 'small/';
/** The first picture is made with these. They are half as wide, and a third of the large ones to load. */
export const lightOf = (name: string) => `${SMALL}${name}.webp`;
/** The large picture of the same thing, if there is one. */
export const largeOf = (name: string): string | undefined =>
  name.startsWith(SMALL) ? name.slice(SMALL.length) : undefined;

/** Asks for everything that the first picture needs. */
export function askForMotel(signal: AbortSignal): void {
  const lights = [...LIGHTS, ...GROUND_LIGHTS].map(lightOf);
  for (const name of ['scene.json', 'motel.shape.gz', 'around.webp', ...lights]) {
    const file = fetchFile(name, signal);
    file.catch(() => {}); // Whoever takes it hears about it.
    asked.set(name, file);
  }
}

export function takeFile(name: string): Promise<Blob> {
  const file = asked.get(name) ?? fetchFile(name);
  asked.delete(name);
  return file;
}

/** Lines break now and then. One lost file must not cost a visitor the whole motel. */
async function fetchFile(name: string, signal?: AbortSignal): Promise<Blob> {
  for (let tried = 1; ; tried++) {
    try {
      const answer = await fetch(BASE + name, signal ? { signal } : {});
      if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
      return await answer.blob();
    } catch (error) {
      if (tried === TRIES || signal?.aborted) throw error;
      await new Promise((again) => setTimeout(again, 600 * tried));
    }
  }
}
