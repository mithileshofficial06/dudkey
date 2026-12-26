/** Shows that the promise of a pot is false, if it is. */

import type { Asset } from '@stellar/stellar-sdk';
import { pretty } from './amount.ts';
import { type Way, find, largestHolders, readIssuer, someHolder, supplyOf } from './find.ts';
import type { Net } from './network.ts';
import type { Pot, Proof } from './pot.ts';

export interface Case {
  /** What is still open. */
  ways: Way[];
  /**
   * What to bring against a pot, or why there is nothing to bring. The cheap proofs come
   * first. Only the last one has to read who owns how much, and that can take a while.
   */
  against: (pot: Pick<Pot, 'most'>) => Promise<{ proof: Proof } | { why: string }>;
}

/** `mine` can sign for these addresses. Some proofs need nobody's signature. */
export async function investigate(net: Net, token: Asset, mine: string[] = []): Promise<Case> {
  const read = await readIssuer(net, token);
  const [{ ways }, supply] = await Promise.all([
    find(net, token, mine, read),
    supplyOf(net, token, read.ledger),
  ]);
  const signs = ways.some(
    (way) => way.way === 'sign' && way.signers.some(({ key }) => mine.includes(key)),
  );
  const spender = mine.find((address) =>
    ways.some((way) => way.way === 'allowance' && way.spender === address),
  );

  const against: Case['against'] = async ({ most }) => {
    if (ways.some(({ way }) => way === 'admin')) return { proof: { by: 'admin' } };
    // The new unit has to go to somebody who can hold it.
    const to = signs || spender ? await someHolder(net, token) : undefined;
    if (to && signs) return { proof: { by: 'issuer', to } };
    if (to && spender) return { proof: { by: 'allowance', spender, to } };
    if (supply <= most) return { why: 'Nothing shows that the promise is false' };
    const { holders, held } = await largestHolders(net, token, most);
    if (held > most) return { proof: { by: 'holders', holders } };
    return {
      why:
        `There are ${pretty(supply)}, more than the promised ${pretty(most)}. But a claim has ` +
        `room for ${holders.length} accounts, and the largest own ${pretty(held)} together`,
    };
  };
  return { ways, against };
}
