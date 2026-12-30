# Check it yourself

Everything here runs on Stellar's test network, with money that is worth nothing. You need no wallet
and no account, except where it says so.

| Kind         | What it is                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------ |
| **Live**     | Happens on testnet while you wait. Each step has a receipt, and the receipt links to the ledger              |
| **Recorded** | Happened on testnet on the day that the page names. The amounts come from the receipts of that day           |
| **Made up**  | The people. We play the team, the buyers and the thief ourselves. The exchange in the example does not exist |

Links to the ledger open the explorer stellar.expert. If it is down, take the second link on a receipt: that one leads
to what the network itself says about the transaction.

## 1. Does it work?

**Watch it first. Recorded, 2 minutes 22 seconds.**
[The film](https://mithileshofficial06.github.io/dudkey/film.mp4) tells the idea as a story first, and that part is animation. What
is marked "THE REAL PAGE" was filmed on 26 December 2026 (UTC): two parts with real transactions on testnet, and one that
reads mainnet. Waiting is shortened there. The narrator is a computer voice. Then try the same yourself.

**Look at a payout. Recorded, ten seconds.** Open
[who got paid](https://mithileshofficial06.github.io/dudkey/payout/). Three buyers had paid 150 XLM: 30 went
to the seller at once and 120 waited. A forgotten key still worked, so the 120 went back to the
buyers, and 100 XLM of the team went to whoever had shown it. Each amount links to its receipt.

Further down, "The clock" shows one proof and four sales. It counted for two of them. One was over
before the proof came, and one relied on the pot of somebody else, so there the seller got the rest.
`node scripts/deadlines.ts` tries that again on testnet, in eight minutes.

**Do it yourself. Live, about five minutes.** Open [the motel](https://mithileshofficial06.github.io/dudkey/)
and press "Check in and try it".

| Step         | What should happen                                                                    |
| ------------ | ------------------------------------------------------------------------------------- |
| 1 Check in   | You get two new tokens, a million of each. 100 XLM stand behind the promise of BYBOOK |
| 2 Buy some   | You pay 50 XLM and have 10,000 BYBOOK. 40 of the 50 XLM wait                          |
| 3 Break in   | Of five old keys, two still work. One of them takes the 100 XLM                       |
| 4 Money back | 40 of your 50 XLM come back, and you keep the BYBOOK                                  |
| 5 Seal       | SEALED gets the better lock                                                           |
| 6 Try again  | Six keys, and none works. The 100 XLM stay where they are                             |
| 7 Look       | Any token of the real network. We only read there                                     |

If testnet does not answer, the page offers the recorded run instead, and says so on every slip.
[This link](https://mithileshofficial06.github.io/dudkey/?recorded#office) goes there at once.

**Sell something. Live, two minutes and then ten more.** On
[the page for tokens](https://mithileshofficial06.github.io/dudkey/token/) press "Make it", type the name to
lock it, and find "Sell some". Choose ten minutes and sell from the account that has all of it. Send
yourself the link and open it in another browser: that one can buy with free test money. A second
buyer is refused. After ten minutes the page says that the rest belongs to the seller, and that it has
not been paid out yet. Press the button, and you get the receipt.

**See one that was refused.** The table at the top of [the README](../README.md) has a receipt of each kind: one
payout, and one try that the contract turned away.

**How long it took us.** Measured on 27 December 2026 on the published page, each time with an empty browser: three
times on our line, which brought 2 MB a second, and twice slowed down to a tenth of that.

|                                           | Window of a laptop | Window of a phone | At 0.2 MB a second |
| ----------------------------------------- | ------------------ | ----------------- | ------------------ |
| The first words, and buttons that work    | 1 to 5 seconds     | 2 to 3 seconds    | 1 to 2 seconds     |
| The motel behind them, in 3D              | 4 to 7 seconds     | 4 to 5 seconds    | 10 to 12 seconds   |
| Its sharp pictures, which a phone skips   | 11 to 15 seconds   |                   | 27 to 30 seconds   |
| Who got paid, after the click             | 2 to 3 seconds     | 1 to 2 seconds    | 1 to 5 seconds     |
| The recorded run, until the money is back | 26 to 29 seconds   | 26 to 29 seconds  | 35 to 37 seconds   |
| All seven steps live, done by a program   | 2 to 4 minutes     |                   |                    |

**From the command line. Live, about five minutes.** `npm ci && npm run demo` makes three tokens,
tries every attack that we know on each, and stops with an error if one answer is not the expected
one. `npm run demo -- --save` writes [a list like this one](../evidence/testnet-run.md).

## 2. What is new about it?

- **A contract on Stellar cannot ask how many units of a classic token there are.** So the pot has
  somebody make one in front of it, and compares two balances in the same call. That is the whole
  proof, and nobody has to believe anybody: [contracts/pot](../contracts/pot/src/lib.rs).
- **One proof pays two kinds of people.** Whoever had it gets the pot. Whoever bought gets most of
  their own money back: [contracts/warranty](../contracts/warranty/src/lib.rs).
- **A lock that a copied key cannot disturb.** One transaction turns all old keys off and a new one
  on: [src/seal.ts](../src/seal.ts).
- What others do, and when to take that instead, is
  [here](details.md#what-was-there-before-and-when-to-take-that). How other kinds of checks answer is in
  [the comparison](comparison.md).

## 3. Who needs it?

**Teams pay for this promise already. One minute.** Read what
[Bitbond](https://tokentool.bitbond.com/stellar/create-token/classic-asset/mainnet) writes about locking
an issuer, which costs 5 dollars there, and what [StellarMint](https://stellarmint.io/) does. Then look
for what happens to old offers and allowances, and who pays if the supply grows after all. We found
nothing about either on 26 December 2026. Dudkey says the first today, on mainnet, and pays for the
second on testnet.

**A desk that lists tokens. Live, one minute.** Open
[the example](https://mithileshofficial06.github.io/dudkey/example/). The same token gets another next step when
you change the house rules, and yet another when you cut the line to the network. A token whose promise
was broken goes to a person, and one that is not locked is turned down. The page is not ours in the way
that matters: it only uses the public `dudkey.js`.

**A whole list. Live, one minute.** Open [the page for lists](https://mithileshofficial06.github.io/dudkey/list/)
and press "Try it with four known ones". These are real tokens of mainnet. On 26 December 2026 three of them
could still grow, and the page says how. Press "Look at all of them" once more, or come back tomorrow: then
it says what has changed. `npm run dudkey watch FILE` does the same on a server
([how](details.md#a-whole-list)). For the 52 tokens of StellarMint it took 68 seconds.

**The tokens in a wallet. Recorded, half a minute.** Open
[the board](https://mithileshofficial06.github.io/dudkey/wallet/). A new Varial wallet starts with four lists, and calls
the tokens on them verified. A key hangs where more can be made: 89 of 114 on 27 December 2026. The page
reads the lists again whenever we publish it, so its numbers can be a little different. Press one, and its page
looks again, live on mainnet.
`npm run dudkey notes https://lobstr.co/api/v1/sep/assets/curated.json` does the same for one list, in about a minute.

**The need itself.** We read the whole mainnet ledger on 25 December 2026. Of 120,047 locked tokens more can
still be made of 48. That is little, and nobody who buys one can see which.
[The numbers](../data/mainnet-census.json), [the script](../scripts/census.ts), and
[a new count every Sunday](https://github.com/mithileshofficial06/dudkey/actions/workflows/pages.yml).

Nobody uses Dudkey yet, and we have not shown that a warranty sells more.
[The details](details.md#from-here-to-the-first-user) says how to find out, and what would show that we are
wrong.

## 4. How is it built?

| Command                                  | What it tries                                                                     | Takes                  |
| ---------------------------------------- | --------------------------------------------------------------------------------- | ---------------------- |
| `npm ci && npm test`                     | Scanner, seal, money, receipts, and every number that we write. Needs no network  | a minute               |
| `npm run check`                          | Types and formatting                                                              | seconds                |
| `cargo test --locked`                    | Both contracts                                                                    | minutes                |
| `npm run build:web && npm run test:page` | Visitors in a real browser. With `LIVE=1` they go to testnet, three with a wallet | 6 minutes, or up to 16 |
| `npm run verify`                         | Our 120 recorded receipts, compared with what the network says                    | seconds                |
| `npm run demo`                           | Everything on testnet, with real transactions                                     | 5 minutes              |

What testnet runs is what is in this repository. The demo reads the code of both contracts from the
network and compares it byte for byte. On 26 December 2026 its sha256 was:

- the pot: `7267445d0c9326301a1d3cfb080e69e77a147f1c10d1f876602503df36415d80`
- the warranty: `4e45cda0f3e7d3f61a549b3fc19fb4f0bd998db1fe338ee862a20fb4ed268813`

[CI](https://github.com/mithileshofficial06/dudkey/actions/workflows/ci.yml) builds both from the source on every push,
and stops if the result is another one. That says that the code is right.
[The daily demo](https://github.com/mithileshofficial06/dudkey/actions/workflows/demo.yml) says that testnet
works today. They are two different things, so they are two runs.

**One revision through all of it, from an empty folder.** In the night to 31 December 2026 GitHub's computers took
[`654efe8`](https://github.com/mithileshofficial06/dudkey/commit/654efe8), with Node 22.18.0, 24.22.3 and 26.13.1, and
Rust 1.100.1. Both runs went through on the first try:

| Run                                                                            | What went through                                                                                                                                                                 | How long                                       |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| [CI](https://github.com/mithileshofficial06/dudkey/actions/runs/52822907416)   | `npm ci`, `npm run check` and 390 tests on each of the three, 53 tests of the contracts, both contracts built and compared with testnet, 34 checks in a browser without a network | 12 minutes, after four hours in GitHub's queue |
| [Demo](https://github.com/mithileshofficial06/dudkey/actions/runs/52864252231) | `npm run demo`, and every transaction of it read back from the network. Then ten visits to the published page in fresh browsers, three of them with the stand-in for a wallet     | 6 minutes                                      |

The transactions of that run are attached to it, and GitHub wants an account from whoever downloads
them. Those of [the recorded run](../evidence/testnet-run.md) are open to everybody.
[What has changed since `654efe8`](https://github.com/mithileshofficial06/dudkey/compare/654efe8...main).

## 5. What is missing

- Nobody has audited the contracts. `seal` refuses mainnet until somebody has.
- Nobody has tried another wallet than Varial. With two of those we have locked, backed, sold, bought and won by hand:
  `node scripts/wallets.ts` reads that back from the network, into [evidence/wallets.json](../evidence/wallets.json).
  [The test](../test/page/wallet.test.ts) does the same with a stand-in that answers like Varial.
- Testnet forgets everything a few times a year. The receipts of the recorded run stay in
  [evidence/receipts.json](../evidence/receipts.json), and the page says when it shows one from there.
- [The limits](details.md#limits) of the idea itself.
