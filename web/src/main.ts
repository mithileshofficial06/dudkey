import { recount } from './census.ts';
import { FEWEST, Pace } from './pace.ts';
import { type Scenery } from './scenery.ts';
import { Sound } from './sound.ts';
import { Story } from './story.ts';
import { type Stop, Walk } from './walk.ts';
import { explainWords } from './words.ts';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sound = new Sound();

const scenery = await build();
/** Without a scene the page is one long read, and its links jump. */
let go = (stop: Stop): void => void (location.hash = stop);
if (!scenery) readOnly();
explainWords();
const story = new Story(scenery, (stop) => go(stop));
if (scenery) await run(scenery);
recount().catch(() => {}); // The numbers on the page are a little older then.
$('#curtain').classList.add('up');
Object.assign(window, { ready: true });

/** Asked first, so that nobody loads a motel that their computer cannot draw. */
function canDraw(): boolean {
  const context = document.createElement('canvas').getContext('webgl2');
  context?.getExtension('WEBGL_lose_context')?.loseContext(); // A page may have only a few.
  return context !== null;
}

/** Without WebGL there is no motel. The page and everything it does still work. */
async function build(): Promise<Scenery | undefined> {
  if (!canDraw()) return undefined;
  const progress = $<HTMLProgressElement>('#progress');
  try {
    const { Scenery } = await import('./scenery.ts');
    return await Scenery.open(
      $<HTMLCanvasElement>('#scene'),
      sound,
      calm,
      (part) => (progress.value = part),
    );
  } catch (error) {
    console.warn('No scene:', error);
    return undefined;
  }
}

/** One long page to read. The links of the floor plan jump instead of walking. */
function readOnly(): void {
  document.documentElement.classList.add('flat');
  const jump = () => document.getElementById(`stop-${location.hash.slice(1)}`)?.scrollIntoView();
  addEventListener('hashchange', jump);
  jump();
}

/** Resolves when the first picture is on the screen. Before that the curtain stays down. */
async function run(scenery: Scenery): Promise<void> {
  const walk = new Walk((stop) => {
    scenery.arrive(stop);
    story.arrive(stop);
  });
  walk.calm = calm;
  go = (stop) => walk.go(stop);
  const billboard = $('#billboard');
  const road = $('#stop-road');
  const asides = [$('.sheet.own'), $('.sheet.limits')];
  const summary = $('#slip-road .paper');

  const pace = new Pace();
  const fit = () => {
    // A phone has room for one thing on the billboard. The rest goes on the slip.
    if (innerWidth < innerHeight) summary.append(...asides);
    else billboard.append(...asides);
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
    toggle.ariaPressed = String(sound.on);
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
}
