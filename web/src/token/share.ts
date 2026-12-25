/** The badge of a token, and how others can read what this page says. */

import { badge } from '../../../src/badge.ts';
import type { Report } from '../../../src/report.ts';
import { copied, el } from '../parts.ts';
import { row } from './register.ts';

/** `testnet`: mainnet has an issuer with the same address, so the network has to be named. */
export function shareRow(report: Report, testnet: boolean): HTMLElement {
  const name = report.token.replace(':', '-');
  const code = report.token.split(':')[0]!;
  const at = (path: string) => new URL(path, location.origin + location.pathname).href;
  const tag = picture(badge(report));
  const { width, height } = tag.querySelector('svg')!.viewBox.baseVal;
  const size = `width="${width}" height="${height}"`;
  const saved = `data:image/svg+xml,${encodeURIComponent(badge(report, new Date()))}`;
  return row(
    'Show it',
    tag,
    copied(
      'For a website. It looks at the ledger each time',
      `<iframe src="${at(`../badge/?${name}${testnet ? '&testnet' : ''}`)}" ${size} title="Who can make more ${code}" style="border:0"></iframe>`,
    ),
    copied(
      'For a wallet or an exchange, as data',
      `import { check } from '${at('../dudkey.js')}'\nconst { verdict, supply, ways, pots } = await check('${name}'${testnet ? ', { testnet: true }' : ''})`,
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
