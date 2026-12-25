import assert from 'node:assert/strict';
import { suite, test } from 'node:test';

// The page tells it how sharp the screen is, and when nobody looks.
Object.assign(globalThis, { devicePixelRatio: 2, document: new EventTarget() });
const { FEWEST, Pace } = await import('../web/src/pace.ts');

/** Lets a computer draw for a while. `ms` says how long one picture takes there. */
function draw(ms: (ratio: number) => number, pictures = 400) {
  const pace = new Pace();
  let changes = 0;
  for (let i = 0; i < pictures; i++) if (pace.changes(ms(pace.ratio))) changes++;
  return { ratio: pace.ratio, still: pace.still, changes };
}

suite('how many pixels the page draws', () => {
  test('all of them, if the computer is fast enough', () => {
    assert.deepEqual(
      draw(() => 16.7),
      { ratio: 2, still: false, changes: 0 },
    );
  });

  test('fewer, if that makes it fast enough', () => {
    const { ratio, still, changes } = draw((ratio) => 12 * ratio * ratio);
    assert.ok(ratio > 1 && ratio < 1.5, String(ratio));
    assert.equal(still, false);
    assert.equal(changes, 1);
  });

  test('all of them again, if fewer change nothing', () => {
    // A browser that saves power draws 30 pictures a second, however small they are.
    assert.deepEqual(
      draw(() => 33.3),
      { ratio: 2, still: false, changes: 2 },
    );
  });

  test('few that stand still, if a processor has to draw them', () => {
    const { ratio, still } = draw((ratio) => 700 * ratio * ratio);
    assert.equal(ratio, FEWEST);
    assert.equal(still, true);
  });

  test('and one slow moment does not count', () => {
    let i = 0;
    assert.equal(draw(() => (i++ % 60 === 30 ? 400 : 12)).changes, 0);
  });
});
