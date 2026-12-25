/** Shows that the promise of a pot is false, if it is. */

import type { Asset } from '@stellar/stellar-sdk';
import { type Way, find, topHolders } from './find.ts';
import type { Net } from './network.ts';
import type { Pot, Proof } from './pot.ts';

export interface Case {
  /** What is still open. */
  ways: Way[];
  /** What to bring against a pot. Nothing, if its promise seems to hold. */
  proofFor: (pot: Pick<Pot, 'most'>) => Proof | undefined;
}

/** `who` can sign for this address. Some proofs need nobody's signature. */
export async function investigate(net: Net, token: Asset, who?: string): Promise<Case> {
  const [{ ways }, holders] = await Promise.all([
    find(net, token, who ? [who] : []),
    topHolders(net, token),
  ]);
  const held = holders.reduce((sum, { units }) => sum + units, 0n);
  // The new unit has to go to somebody who can hold it.
  const to = holders[0]?.holder;
  const signs = ways.some(
    (way) => way.way === 'sign' && way.signers.some(({ key }) => key === who),
  );
  const takes = ways.some((way) => way.way === 'allowance' && way.spender === who);
  const proofFor: Case['proofFor'] = ({ most }) => {
    if (ways.some(({ way }) => way === 'admin')) return { by: 'admin' };
    if (held > most) return { by: 'holders', holders: holders.map(({ holder }) => holder) };
    if (!to || !who) return undefined;
    if (signs) return { by: 'issuer', to };
    return takes ? { by: 'allowance', spender: who, to } : undefined;
  };
  return { ways, proofFor };
}
