/** What somebody has typed after `npm run dudkey`. */

import { parseArgs } from 'node:util';

export const HELP = `
  npm run dudkey find   CODE:ISSUER   who can still make more of a token
  npm run dudkey decide CODE:ISSUER   yes or no, for whoever lists a token or lends against it
  npm run dudkey watch  FILE          the same for each token in a list, and what has changed
                                      since the last time
  npm run dudkey notes  ADDRESS       the same for a list as wallets share them. With --json it
                                      gives back the list with a note about each token
  npm run dudkey seal   CODE:ISSUER   lock the issuer for good, with money behind it
  npm run dudkey back   CODE:ISSUER   put your own money on a token that is locked already
  npm run dudkey pot    CODE:ISSUER   the pots of a token, and what they promise
  npm run dudkey claim  CODE:ISSUER   take the money, if you can show that a promise is false
  npm run dudkey refund CODE:ISSUER   send back what nobody won in time
  npm run dudkey sell   CODE:ISSUER   sell some of a locked token with a warranty
  npm run dudkey buy    NUMBER        buy what somebody sells under that number
  npm run dudkey settle NUMBER        after a sale: pay out what stayed back. Before it: take
                                      back what nobody has bought
  npm run dudkey receipt TRANSACTION  what it did: who got how much from whom
  npm run dudkey new                  make a test token to try all this on

find, decide, watch, notes and receipt read mainnet and testnet. All else works on testnet only.

Each question can be answered in advance. Put two dashes before the options:
  npm run dudkey -- seal CODE:ISSUER --pot 100 --days 365 --refund-to G...

  --pot XLM            seal, back: how much to put behind the promise. decide: how much has to
                       be there. Without it, more than new units would sell for right now.
                       watch: the same, and no money is asked for without it
  --days NUMBER        seal, back: how long it stays there. sell: how long the warranty is.
                       decide: how long the money has to stay, 30 if you do not say
  --most AMOUNT        seal, back: how many there are, if our count may miss some. sell, buy: how
                       many a pot may allow for, if that is more than we count. decide: how many
                       there may ever be, so that a locked issuer may still sell the rest
  --refund-to ADDRESS  seal, back: who gets the pot if nobody wins it. After a seal this
                       account also gets the spare XLM of the issuer, at once
  --to ADDRESS         claim: who gets the money
  --amount AMOUNT      sell: how much of the token
  --price XLM          sell: for all of it
  --keep XLM           sell: the part of the price that stays back until the warranty is over
  --spender ADDRESS    look for an allowance of this address, however old
  --same-name          decide: this is the right one, although a larger one has the same name
  --unsure             seal, back, sell, buy: go on although an old allowance may be alive
  --yes                take the usual answers, and do not ask whether you mean it
  --mainnet, --testnet find, decide: look there, instead of where the token is known. A receipt
                       is from testnet if you do not say, and a list for notes from mainnet
  --json               find, decide, watch, notes, receipt: answer in JSON

decide ends with 0 for yes, 2 for no, and 1 if it could not look. watch ends with 2 if something
has happened that you should see. watch and notes end with 1 if they could not look at all of them.
Keys are asked for and not shown. A script can hand them over in DUDKEY_KEYS.
`;

export const { values: flags, positionals } = read();

function read() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        pot: { type: 'string' },
        days: { type: 'string' },
        most: { type: 'string' },
        'refund-to': { type: 'string' },
        to: { type: 'string' },
        amount: { type: 'string' },
        price: { type: 'string' },
        keep: { type: 'string' },
        spender: { type: 'string', multiple: true, default: [] },
        'same-name': { type: 'boolean', default: false },
        unsure: { type: 'boolean', default: false },
        yes: { type: 'boolean', default: false },
        mainnet: { type: 'boolean', default: false },
        testnet: { type: 'boolean', default: false },
        json: { type: 'boolean', default: false },
        help: { type: 'boolean', default: false },
      },
    });
  } catch (error) {
    // Its second sentence is about something that nobody has tried to do.
    console.error(`${(error as Error).message.split('. ')[0]}. "npm run dudkey" lists them all.`);
    process.exit(1);
  }
}
