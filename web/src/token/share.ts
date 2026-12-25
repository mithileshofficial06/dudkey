/** The badge of a token, and how others can read what this page says. */

import { badge } from '../../../src/badge.ts';
import type { Report } from '../../../src/report.ts';
import { copied, el } from '../parts.ts';
import { DAYS } from './decision.ts';
import { row } from './register.ts';

/** Each link names the network, so that nobody has to guess it later. */
export function shareRow(report: Report): HTMLElement {
  const { network } = report;
  const name = report.token.replace(':', '-');
  const code = report.token.split(':')[0]!;
  const at = (path: string) => new URL(path, location.origin + location.pathname).href;
  const tag = picture(badge(report));
  const { width, height } = tag.querySelector('svg')!.viewBox.baseVal;
  const size = `width="${width}" height="${height}"`;
  const saved = `data:image/svg+xml,${encodeURIComponent(badge(report))}`;
  return row(
    'Show it',
    tag,
    copied(
      'For a website. It looks at the ledger each time',
      `<iframe src="${at(`../badge/?${name}&${network}`)}" ${size} title="Who can make more ${code}" style="border:0"></iframe>`,
    ),
    copied(
      'For a wallet or an exchange, as data',
      `import { decide } from '${at('../dudkey.js')}'\nconst { yes, rules, report } = await decide('${name}', { network: '${network}', days: ${DAYS} })`,
    ),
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
