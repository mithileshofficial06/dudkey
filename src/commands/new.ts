/** new: a token to try the other commands on. */

import { furnish } from '../rooms.ts';
import { issuerOf } from '../token.ts';
import { passerBy } from './ask.ts';
import { testnet } from './nets.ts';
import { say } from './say.ts';

export async function makeToken(): Promise<void> {
  say('Making a test token, with the leftovers that real tokens collect. Half a minute.\n');
  const { token, master, partner, holder } = await furnish(testnet, await passerBy(), 'TRYME');
  const name = `${token.getCode()}:${issuerOf(token)}`;
  say(`${testnet.link('asset', name.replace(':', '-'))}\n`);
  say(`The issuer's key           ${master.secret()}`);
  say(`An old partner's key       ${partner.secret()}`);
  say(`The key of who owns it all ${holder.secret()}`);
  say(`Somebody to send money to  ${partner.publicKey()}\n`);
  say(`npm run dudkey find ${name}`);
  say(`npm run dudkey seal ${name}`);
  say(`npm run dudkey claim ${name}`);
  say(`npm run dudkey sell ${name}`);
}
