import { recount } from './census.ts';
import { FEWEST, Pace } from './pace.ts';
import { askForMotel } from './scene/files.ts';
import type { Scenery } from './scenery.ts';
import { Sound } from './sound.ts';
import { Story } from './story.ts';
import { type Stop, Walk } from './walk.ts';
import { explainWords } from './words.ts';

/** How long a visitor waits for the motel before we offer to go on without it, in ms. */
const PATIENCE = 4_000;

/** The billboard is as wide as nine tenths of the height of the page, and at most half of it. */
const SMALL_BOARD = matchMedia('(max-aspect-ratio: 1/1), (max-height: 605px), (max-width: 1100px)');

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const page = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sound = new Sound();

// The words are there already, and everything that belongs to them works. Only then comes the
// motel. It is a hundred times as large.
/** Without a scene the page is one long read, and its links jump. */
let go = (stop: Stop): void => void (location.hash = stop);
explainWords();
/** A link can lead right into the recorded run, without a bell and without waiting. */
const recorded = new URLSearchParams(location.search).has('recorded');
const story = new Story((stop) => go(stop), recorded);
if (recorded) $('#arrival').textContent = 'The recorded run starts as soon as the motel is here.';

/** A way that somebody wanted to go before there was a motel. */
let wanted: HTMLElement | undefined;
document.addEventListener('click', remember);
const scenery = await build();
document.removeEventListener('click', remember);
// Until here all of the line belonged to the motel.
story.getReady();
recount().catch(() => {}); // The numbers on the page are a little older then.
if (scenery) await run(scenery);
else readOnly();
if (recorded) void story.replay();
page.classList.remove('arriving');
// The headline fades while its letters come into sight.
if (scenery) page.classList.add('arrived');
setTimeout(() => page.classList.remove('arrived'), 1_000);
Object.assign(window, { ready: true });
// First one sees where one is, then one goes.
if (wanted) setTimeout((link: HTMLElement) => link.click(), scenery && !calm ? 900 : 0, wanted);

function remember(event: Event): void {
  const link = (event.target as Element).closest<HTMLElement>('main [data-go]');
  if (!link) return;
  event.preventDefault();
  wanted = link;
  $('#arrival').textContent = 'You go in as soon as the motel is here.';
}

/** Asked first, so that nobody loads a motel that their computer cannot draw. */
function canDraw(): boolean {
  const context = document.createElement('canvas').getContext('webgl2');
  context?.getExtension('WEBGL_lose_context')?.loseContext(); // A page may have only a few.
  return context !== null;
}

/** Phones and small computers keep the small pictures. */
function hasRoom(): boolean {
  // Not every browser tells how much memory there is, in GB.
  const { deviceMemory = 8 } = navigator as { deviceMemory?: number };
  return !matchMedia('(pointer: coarse)').matches && deviceMemory > 4;
}

/** Without WebGL there is no motel. The page and everything it does still work. */
async function build(): Promise<Scenery | undefined> {
  if (!canDraw()) return undefined;
  const off = new AbortController();
  askForMotel(off.signal);
  const progress = $<HTMLProgressElement>('#progress');
  const without = $<HTMLButtonElement>('#without');
  const offer = setTimeout(() => (without.hidden = false), PATIENCE);
  const open = async () => {
    const { Scenery } = await import('./scenery.ts');
    const guest = { sound, calm, signal: off.signal };
    return Scenery.open($<HTMLCanvasElement>('#scene'), guest, (part) => {
      progress.value = part;
      // Everything is there. Unpacking it takes a second or two.
      if (part === 1) without.hidden = true;
    });
  };
  const leave = new Promise<undefined>((go) => {
    without.addEventListener('click', () => {
      off.abort();
      go(undefined);
    });
  });
  try {
    return await Promise.race([open(), leave]);
  } catch (error) {
    console.warn('No scene:', error);
    return undefined;
  } finally {
    clearTimeout(offer);
  }
}

/** One long page to read. The links of the floor plan jump instead of walking. */
function readOnly(): void {
  document.documentElement.classList.add('flat');
  const jump = () => document.getElementById(`stop-${location.hash.slice(1)}`)?.scrollIntoView();
  addEventListener('hashchange', jump);
  jump();
}

/** Resolves when the first picture is on the screen. */
async function run(scenery: Scenery): Promise<void> {
  story.furnish(scenery);
  const walk = new Walk((stop) => {
    scenery.arrive(stop);
    story.arrive(stop);
  });
  walk.calm = calm;
  go = (stop) => walk.go(stop);
  const billboard = $('#billboard');
  const road = $('#stop-road');
  const limits = $('.sheet.limits');
  const proved = $('#proved');

  const pace = new Pace();
  const fit = () => {
    // Words that are too small to read are no use. Then the board has room for one thing, and
    // the other goes on the slip, before all that somebody could do next.
    const few = SMALL_BOARD.matches;
    billboard.classList.toggle('few', few);
    if (few) proved.after(limits);
    else billboard.append(limits);
    scenery.resize(innerWidth, innerHeight, pace.ratio);
    walk.stay();
    placeBillboard();
  };
  const placeBillboard = () => {
    const { x, y, width, height } = scenery.poster;
    // It belongs to the scene, so it does not glide with the words of its stop.
    const glide = new DOMMatrix(getComputedStyle(road).transform).m41;
    billboard.style.transform = `translate(${x - glide}px, ${y}px)`;
    billboard.style.setProperty('--board-w', `${width.toFixed(1)}px`);
    billboard.style.setProperty('--board-h', `${height.toFixed(1)}px`);
  };

  let last = 0;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const passed = now - last;
    // 60 pictures a second are enough, whatever the screen can do. And where
    // nothing moves, two will do.
    if (passed < (pace.still && walk.rests ? 500 : 1000 / 75)) return;
    last = now;
    // Springs need small steps. A slow computer makes several of them for each picture,
    // so that nothing takes longer there.
    for (let left = Math.min(passed / 1000, 0.5); left > 0; left -= 1 / 20) {
      const step = Math.min(left, 1 / 20);
      walk.move(step);
      scenery.move(walk.at, walk.speed, now / 1000, step);
    }
    if (walk.at > 3.5) placeBillboard();
    if (pace.still) return sketch();
    scenery.draw(now / 1000);

    if (pace.changes(passed, walk.rests)) {
      if (pace.still) scenery.calm = walk.calm = true;
      else scenery.resize(innerWidth, innerHeight, pace.ratio);
    }
  };

  /** Without motion there is time: a rough picture of whatever is new, then a sharp one. */
  let seen = 0;
  let sharp = false;
  const sketch = () => {
    const { look } = scenery;
    if (look === seen && sharp) return;
    sharp = look === seen;
    seen = look;
    scenery.resize(innerWidth, innerHeight, sharp ? 1 : FEWEST);
    scenery.draw(0);
  };

  const toggle = $<HTMLButtonElement>('.sound');
  toggle.addEventListener('click', () => {
    sound.on = !sound.on;
    toggle.textContent = sound.on ? 'Sound on' : 'Sound off';
  });

  for (const first of ['pointerdown', 'keydown']) {
    addEventListener(first, () => sound.wake(), { once: true });
  }

  addEventListener('resize', fit);
  walk.move(0);
  fit();
  scenery.move(walk.at, 0, 0, 0);
  if (!pace.still) scenery.rehearse();
  const picture = () => new Promise((shown) => requestAnimationFrame(shown));
  last = await picture().then(() => performance.now());
  requestAnimationFrame(frame);
  await picture();
  await picture();
  void scenery.start();

  if (!hasRoom()) return;
  const rest = async (): Promise<void> => {
    do await picture();
    while (!walk.rests);
  };
  void sharpen(scenery, pace, rest).catch((error) =>
    console.warn('The motel stays a little soft:', error),
  );
}

/** The motel came with small pictures, so that it was there sooner. Now there is time for more. */
async function sharpen(scenery: Scenery, pace: Pace, rest: () => Promise<void>): Promise<void> {
  // First of all the page finds out how much this computer can draw.
  while (!pace.settled) await rest();
  pace.busy = true;
  try {
    await scenery.stage.sharpen(rest);
  } finally {
    pace.busy = false;
  }
  Object.assign(window, { sharp: true });
}
