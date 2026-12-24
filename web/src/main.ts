import { type Scenery } from './scenery.ts';
import { Sound } from './sound.ts';
import { Story } from './story.ts';
import { Walk } from './walk.ts';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sound = new Sound();

const scenery = await build();
if (scenery) run(scenery);
else document.documentElement.classList.add('flat');
new Story(scenery);
$('#curtain').classList.add('up');
Object.assign(window, { ready: true });

/** Without WebGL there is no motel. The page and everything it does still work. */
async function build(): Promise<Scenery | undefined> {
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

function run(scenery: Scenery): void {
  const walk = new Walk((stop) => scenery.arrive(stop));
  walk.calm = calm;
  const billboard = $('#billboard');
  const road = $('#stop-road');
  const asides = [$('.sheet.own'), $('.sheet.limits')];

  // Sharp on good screens, but never slow: fewer pixels when a frame takes too long.
  let ratio = Math.min(devicePixelRatio, 2);
  const fit = () => {
    // A phone has room for one thing on the billboard. The rest stands on the road.
    if (innerWidth < innerHeight) $('#stop-road .words').prepend(...asides);
    else billboard.append(...asides);
    scenery.resize(innerWidth, innerHeight, ratio);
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
  let slow = 0;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const passed = (now - last) / 1000;
    // 60 pictures a second are enough, whatever the screen can do.
    if (passed < 1 / 75) return;
    last = now;
    const step = Math.min(passed, 1 / 20);
    walk.move(step);
    scenery.frame(walk.at, walk.speed, now / 1000, step);
    if (walk.at > 3.5) placeBillboard();

    slow = passed > 1 / 38 && passed < 0.5 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 40 && ratio > 0.6) {
      ratio *= 0.8;
      slow = 0;
      scenery.resize(innerWidth, innerHeight, ratio);
    }
  };

  addEventListener('resize', fit);
  walk.move(0);
  fit();
  requestAnimationFrame(frame);
  void scenery.start();

  const toggle = $<HTMLButtonElement>('.sound');
  toggle.addEventListener('click', () => {
    sound.on = !sound.on;
    toggle.textContent = sound.on ? 'Sound on' : 'Sound off';
    toggle.ariaPressed = String(sound.on);
  });
}
