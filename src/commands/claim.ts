/** claim and refund: they get the money out of a pot. */

import type { Asset, Keypair } from '@stellar/stellar-sdk';
import { pretty } from '../amount.ts';
import { called } from '../census.ts';
import { inWords, supplyOf, wordWeight, workingSigners } from '../find.ts';
import { type Party, own } from '../network.ts';
import { claimPot, readPots, refundPot, stands } from '../pot.ts';
import { investigate } from '../proof.ts';
import { issuerOf } from '../token.ts';
import { existing, keysFor, keysFromScript, passerBy, want } from './ask.ts';
import { testnet } from './nets.ts';
import { flags } from './options.ts';
import { describe, say } from './say.ts';
import { askKey } from './terminal.ts';

export async function claimPots(token: Asset): Promise<void> {
  const [all, supply, { time }] = await Promise.all([
    readPots(testnet, token),
    supplyOf(testnet, token),
    testnet.now(),
  ]);
  const open = all.flatMap((pot, number) => (pot.state === 'open' ? [{ pot, number }] : []));
  for (const { pot, number } of open) describe(pot, number, token, supply, time);
  if (open.length === 0) throw new Error(`${called(token)} has no open pot.`);

  const given = keysFromScript();
  const first = given ? undefined : await askKey('\nA key that may still open it, or nothing:');
  const keys = given ?? (first ? [first] : []);
  const addresses = keys.map((key) => key.publicKey());
  const { ways, against } = await investigate(testnet, token, addresses);
  const payer = await passerBy();
  let finder: string | undefined;
  let signers: Keypair[] | undefined;
  let won = 0;
  say();
  for (const { pot, number } of open) {
    const found = await against(pot);
    if ('why' in found) {
      say(`Pot ${number}: ${found.why}.`);
      continue;
    }
    const { proof } = found;
    const signer: Party[] = [];
    if (proof.by === 'issuer') {
      // One key can be enough to look, and too light to sign.
      signers ??= await issuerKeys(token, keys);
      signer.push({ address: issuerOf(token), keys: signers });
    }
    if (proof.by === 'allowance') {
      signer.push(own(keys.find((key) => key.publicKey() === proof.spender)!));
    }
    // Never the issuer by itself: others may have its key too.
    const usual = proof.by === 'allowance' ? proof.spender : undefined;
    finder ??= await want(flags.to, 'Who gets the money?', existing, usual);
    const claim = claimPot(testnet, token, number, finder, proof);
    const answer = await testnet.call(payer, claim, signer);
    if (!answer.ok) throw new Error(`Pot ${number}: ${answer.said}`);
    won++;
    say(`Pot ${number}: ${pretty(pot.xlm)} XLM paid to ${finder}, proof: ${proof.by}`);
    say(`  ${testnet.link('tx', answer.hash!)}`);
  }
  if (won > 0) return;
  const offer = ways.find(({ way }) => way === 'offer');
  if (offer) say(`But ${inWords(offer)}. Take some, then try again.`);
  process.exitCode = 1;
}

/** Keys that together have a say for the issuer. Asks for more if those at hand are too light. */
async function issuerKeys(token: Asset, keys: Keypair[]) {
  const account = (await testnet.account(issuerOf(token)))!;
  return keysFor(workingSigners(account), wordWeight(account), [...keys]);
}

export async function refundPots(token: Asset): Promise<void> {
  const [pots, { time }] = await Promise.all([readPots(testnet, token), testnet.now()]);
  const due = pots.flatMap((pot, number) =>
    pot.state === 'open' && !stands(pot, time) ? [{ pot, number }] : [],
  );
  if (due.length === 0) throw new Error('No pot has reached its end date.');
  const payer = await passerBy();
  for (const { pot, number } of due) {
    const answer = await testnet.call(payer, refundPot(testnet, token, number));
    if (!answer.ok) throw new Error(`Pot ${number}: ${answer.said}`);
    say(`Pot ${number}: ${pretty(pot.xlm)} XLM back to ${pot.refundTo}`);
    say(`  ${testnet.link('tx', answer.hash!)}`);
  }
}
