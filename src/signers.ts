/** How many of its keys an issuer needs, in words. The first page says it too, without the SDK. */

import type { Way } from './find.ts';

type Signed = Extract<Way, { way: 'sign' }>;

/** How many keys it takes to make more. Nothing, if that depends on which ones they are. */
export function keysNeeded({ signers, need }: Signed): number | undefined {
  const weights = signers.map(({ weight }) => weight);
  // Any so many of them are enough, even the lightest. With fewer not even the heaviest would do.
  const [any, fewest] = [Math.min(...weights), Math.max(...weights)].map((weight) =>
    Math.ceil(need / weight),
  );
  return any === fewest ? any : undefined;
}

/** Which of several keys can make more. "Two of them" is not the same as "each of them". */
export function whoCan(way: Signed): string {
  const needed = keysNeeded(way);
  if (needed === 1) return 'each of them alone';
  if (needed === way.signers.length) return 'only all of them together';
  return needed ? `any ${needed} of them together` : `those with a weight of ${way.need} together`;
}
