#!/usr/bin/env node
/** The command line. `npm run dudkey` shows what it can do. The commands are in commands/. */

import './proxy.ts';
import type { Asset } from '@stellar/stellar-sdk';
import { claimPots, refundPots } from './commands/claim.ts';
import { decideToken, showPots, showReceipt, showWays } from './commands/look.ts';
import { makeToken } from './commands/new.ts';
import { writeNotes } from './commands/notes.ts';
import { HELP, flags, positionals } from './commands/options.ts';
import { backToken, sealToken } from './commands/seal.ts';
import { buySome, sellSome, settle } from './commands/sell.ts';
import { watchTokens } from './commands/watch.ts';
import { Unheard } from './network.ts';
import { parseToken } from './token.ts';

type Command = (about: string) => Promise<void>;

const ofToken =
  (command: (token: Asset) => Promise<void>): Command =>
  (text) =>
    command(parseToken(text));

const ofSale =
  (command: (sale: number) => Promise<void>): Command =>
  (text) => {
    if (!/^\d{1,9}$/.test(text)) throw new Error('A sale has a number, which "sell" gives it.');
    return command(Number(text));
  };

const COMMANDS: Record<string, Command> = {
  find: ofToken(showWays),
  decide: ofToken(decideToken),
  notes: writeNotes,
  seal: ofToken(sealToken),
  back: ofToken(backToken),
  pot: ofToken(showPots),
  claim: ofToken(claimPots),
  refund: ofToken(refundPots),
  sell: ofToken(sellSome),
  buy: ofSale(buySome),
  settle: ofSale(settle),
  receipt: showReceipt,
  watch: watchTokens,
  new: makeToken,
};

try {
  const [name = 'help', about = ''] = positionals;
  const command = COMMANDS[name];
  if (command && !flags.help) await command(about);
  else {
    console.log(HELP);
    if (name !== 'help' && !flags.help) process.exitCode = 1;
  }
} catch (error) {
  console.error((error as Error).message);
  if (error instanceof Unheard) {
    console.error(`Look before you try again: npm run dudkey receipt ${error.hash}`);
  }
  process.exitCode = 1;
}
