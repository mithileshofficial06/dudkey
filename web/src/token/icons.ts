/** Small pictures in ink. A key has the teeth of its address, so no two look the same. */

const SVG = 'http://www.w3.org/2000/svg';
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

const BOWS = {
  /** A key of the issuer. */
  round: 'M17 3a15 15 0 1 0 0 30a15 15 0 1 0 0-30Zm-5 9a6 6 0 1 1 0 12a6 6 0 1 1 0-12Z',
  /** The token's contract obeys it. */
  square: 'M3 4H31V32H3ZM9 11V25H17V11Z',
  /** The issuer allowed somebody else something. */
  clover:
    'M23 9a8 8 0 1 0-13 3a8 8 0 1 0 0 12a8 8 0 1 0 13 3a10 10 0 0 0 8-6v-6a10 10 0 0 0-8-6ZM16 14a4 4 0 1 1 0 8a4 4 0 1 1 0-8Z',
};

export function key(address: string, bow: keyof typeof BOWS): SVGSVGElement {
  const teeth = [...address.slice(6, 13)].map((sign) => 3 + BASE32.indexOf(sign) / 3.2);
  let blade = 'M29 14.5H92L98 18 92 21.5';
  for (const [at, depth] of teeth.entries()) {
    const right = 91 - at * 6.2;
    blade += `L${right} ${(21.5 + depth).toFixed(1)} ${right - 4} ${(21.5 + depth).toFixed(1)} ${right - 5.2} 21.5`;
  }
  return picture('0 0 100 36', `${BOWS[bow]}`, `${blade}H29Z`);
}

/** The same key on the board behind the desk, hanging from its bow. */
export function hanging(address: string, bow: keyof typeof BOWS): SVGSVGElement {
  const svg = picture('0 0 36 100');
  const turned = document.createElementNS(SVG, 'g');
  turned.setAttribute('transform', 'translate(36 0) rotate(90)');
  turned.append(...key(address, bow).childNodes);
  svg.append(turned);
  return svg;
}

/** A hook with no key. */
export function hook(): SVGSVGElement {
  const svg = picture('0 0 36 40', 'M18 2V24A7 7 0 0 0 32 24V20');
  svg.classList.add('hook');
  return svg;
}

/** Somebody can buy more. */
export const coin = () =>
  picture(
    '0 0 100 36',
    'M50 1a17 17 0 1 0 0 34a17 17 0 1 0 0-34Zm0 3a14 14 0 1 1 0 28a14 14 0 1 1 0-28Zm0 2.5a11.5 11.5 0 1 0 0 23a11.5 11.5 0 1 0 0-23Zm0 4.5 5 7-5 7-5-7Z',
  );

function picture(viewBox: string, ...paths: string[]): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill-rule', 'evenodd');
    svg.append(path);
  }
  return svg;
}
