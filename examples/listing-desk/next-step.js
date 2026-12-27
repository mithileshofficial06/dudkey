/**
 * What this desk does with an answer of Dudkey. Dudkey says who can make more of a token and how
 * much money stands against that. What follows from it is up to the exchange, and it is all here.
 *
 * `decision` comes from `decide` in dudkey.js. It is missing if nobody could look.
 */
export function nextStep(decision, pretty) {
  if (!decision) {
    return {
      action: 'Send it to a person',
      kind: 'unknown',
      why: ['Nobody could look, so this is neither a yes nor a no'],
    };
  }
  const { yes, rules, report, money, asked, pots } = decision;
  const why = rules.filter(({ ok }) => ok === yes).map((rule) => rule.why);
  // More can be made. No money makes up for that.
  if (report.ways.length > 0) return { action: 'Turn it down', kind: 'no', why };
  if (!report.complete) return { action: 'Send it to a person', kind: 'unknown', why };
  // Dudkey takes new money after a broken promise for an answer. This desk wants to talk first.
  if (report.breaches > 0) {
    // If nobody has paid since, the rules say it already.
    const isOld = report.verdict !== 'broken';
    const before = isOld ? ['Somebody has shown a promise of this issuer false before'] : [];
    return { action: 'Send it to a person', kind: 'unknown', why: [...before, ...why] };
  }
  if (yes) {
    // The rules count all pots, and a buyer relies on one of them.
    const [best] = pots.filter(({ flaw }) => !flaw).sort((a, b) => Number(b.xlm - a.xlm));
    const behind = `A warranty would rely on pot ${best.number}, with ${pretty(best.xlm)} XLM`;
    return { action: 'Offer it with a warranty', kind: 'yes', why: [...why, behind] };
  }
  const missing = (asked.xlm ?? money.loot + 1n) - money.eligible;
  if (missing > 0n) {
    return { action: `Ask for ${pretty(missing)} XLM more behind it`, kind: 'more', why };
  }
  return { action: 'Send it to a person', kind: 'unknown', why };
}
