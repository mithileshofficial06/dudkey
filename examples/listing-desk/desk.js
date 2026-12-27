/** A desk that decides which tokens an exchange sells. It knows Dudkey only by its public address. */

import { decide, pretty, toUnits } from 'dudkey';
import { nextStep } from './next-step.js';

/** Network and issuer are written down. The name alone would fit any token that borrows it. */
const REQUESTS = {
  SEALED: 'SEALED:GAZCKKFN6VIPFLYTPXTOKQ4EFASQIHRKWA24ZEJDWP45DABMG7P6WY5T',
  BYBOOK: 'BYBOOK:GD56GHLOGMPXULQEYNI723AVVVS5YOIZELAY7QBQRETVTS4TPVCUMMFX',
  OPENED: 'OPENED:GDIVPBQLXSLS6OF7UXKGYUZZF23ILZILYI3PD4THCZKXXCFZQEQCWWCH',
};
const RULES = {
  small: { days: 30, xlm: toUnits('50') },
  main: { days: 90, xlm: toUnits('1000') },
};

const form = document.querySelector('form');
const step = document.querySelector('#step');
const why = document.querySelector('#why');
const seen = document.querySelector('#seen');
/** Counts the questions, so that an answer that comes late does not replace a newer one. */
let asked = 0;

async function ask() {
  const turn = ++asked;
  const { token, rule, line } = Object.fromEntries(new FormData(form));
  step.textContent = 'Asking the ledger';
  step.dataset.kind = 'wait';
  why.replaceChildren();
  seen.textContent = '';
  let decision;
  try {
    if (line === 'cut') throw new Error('This is the switch above, and not a real failure');
    decision = await decide(REQUESTS[token], { network: 'testnet', ...RULES[rule] });
  } catch (error) {
    if (turn === asked) seen.textContent = `${error.message}.`;
  }
  if (turn !== asked) return;
  const next = nextStep(decision, pretty);
  step.textContent = next.action;
  step.dataset.kind = next.kind;
  why.append(
    ...next.why.map((reason) => {
      const item = document.createElement('li');
      item.textContent = `${reason}.`;
      return item;
    }),
  );
  if (decision) {
    const { ledger, time } = decision.report;
    const when = new Date(time * 1000).toLocaleString('en-GB', { timeZone: 'UTC' });
    seen.textContent = `Read from testnet at ledger ${ledger}, ${when} UTC. Rules ${decision.version}.`;
  }
}

form.addEventListener('change', () => void ask());
form.addEventListener('submit', (event) => {
  event.preventDefault();
  void ask();
});
// Whoever comes back finds their choices as they were, but the browser puts them there only after
// this file has run. So the first question waits until the page is shown.
addEventListener('pageshow', () => void ask());
