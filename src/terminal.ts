/** Questions to whoever sits in front of the screen. */

import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { Keypair, StrKey } from '@stellar/stellar-sdk';

export async function ask(question: string): Promise<string> {
  if (!stdin.isTTY) throw new Error(`Nobody is here to answer: ${question}`);
  const lines = createInterface({ input: stdin, output: stdout });
  const answer = await lines.question(`${question} `);
  lines.close();
  return answer.trim();
}

/** Asks for a secret key without showing it. Nothing at all is an answer too. */
export async function askKey(question: string): Promise<Keypair | undefined> {
  if (!stdin.isTTY) throw new Error('Nobody is here to type a key. Put it in DUDKEY_KEYS.');
  for (;;) {
    const typed = (await hidden(question)).trim();
    if (!typed) return undefined;
    if (StrKey.isValidEd25519SecretSeed(typed)) return Keypair.fromSecret(typed);
    console.log('  A secret key starts with S and has 56 letters and digits.');
  }
}

function hidden(question: string): Promise<string> {
  stdout.write(`${question} `);
  stdin.setRawMode(true).setEncoding('utf8').resume();
  return new Promise((done) => {
    let typed = '';
    const hear = (text: string) => {
      for (const letter of text) {
        if (letter === '\u0003') process.exit(130); // Ctrl+C
        if (letter === '\r' || letter === '\n') {
          stdin.off('data', hear).setRawMode(false).pause();
          stdout.write('\n');
          return done(typed);
        }
        typed = letter === '\b' || letter === '\u007f' ? typed.slice(0, -1) : typed + letter;
      }
    };
    stdin.on('data', hear);
  });
}
