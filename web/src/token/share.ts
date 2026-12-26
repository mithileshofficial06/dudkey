/** The badge of a token, and how others can read what this page says. */

import { badge } from '../../../src/badge.ts';
import type { Report } from '../../../src/report.ts';
import { copied, el } from '../parts.ts';
import { row } from './register.ts';

/**
 * Each link names the network and the code names the days, so that nobody has to guess them later
 * and everybody gets the answer that this page has shown. For the same reason both name the
 * `spenders` whom somebody has looked for by hand.
 */
export function shareRow(report: Report, days: number, spenders: string[]): HTMLElement {
  const { network } = report;
  const name = report.token.replace(':', '-');
  const code = report.token.split(':')[0]!;
  const at = (path: string) => new URL(path, location.origin + location.pathname).href;
  const tag = picture(badge(report));
  const { width, height } = tag.querySelector('svg')!.viewBox.baseVal;
  const size = `width="${width}" height="${height}"`;
  const saved = `data:image/svg+xml,${encodeURIComponent(badge(report))}`;
  const suspects = spenders.map((spender) => `&spender=${spender}`).join('');
  const options = [
    `network: '${network}'`,
    `days: ${days}`,
    ...(spenders.length > 0
      ? [`spenders: [${spenders.map((spender) => `'${spender}'`).join(', ')}]`]
      : []),
  ].join(', ');
  return row(
    'Show it',
    tag,
    copied(
      'For a website. It looks at the ledger each time',
      `<iframe src="${at(`../badge/?${name}&${network}${suspects}`)}" ${size} title="Who can make more ${code}" style="border:0"></iframe>`,
    ),
    copied(
      'For a wallet or an exchange, as data',
      `import { decide } from '${at('../dudkey.js')}'\nconst { yes, rules, report } = await decide('${name}', { ${options} })`,
    ),
    ...(spenders.length > 0
      ? [
          el(
            'p',
            { className: 'small' },
            spenders.length === 1
              ? 'Both also look for the address that you have asked about.'
              : `Both also look for the ${spenders.length} addresses that you have asked about.`,
          ),
        ]
      : []),
    el(
      'p',
      { className: 'small' },
      'Or ',
      el('a', { href: saved, download: `${code}-dudkey.svg` }, 'save it as a picture'),
      ' with the date of today on it.',
    ),
  );
}

export function picture(svg: string): HTMLElement {
  const place = el('p', { className: 'badge' });
  place.append(new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement);
  return place;
}
