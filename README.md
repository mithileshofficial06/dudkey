# Dudkey

**You threw away the master key of your token. Who else has one?**

Dudkey locks the issuer of a Stellar token for good. Then it leaves money behind for anyone
who can still make more. Whoever makes one more unit, 0.0000001 of a token, takes it all.
Nobody has to judge the claim: a contract watches it happen and pays.

**[Try it in your browser](https://mithileshofficial06.github.io/dudkey/)** (testnet, no wallet) ·
[Look up any token](https://mithileshofficial06.github.io/dudkey/token/) ·
[A full run with every transaction](evidence/testnet-run.md) ·
[The pot contract](https://stellar.expert/explorer/testnet/contract/CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA)

[![CI](https://github.com/mithileshofficial06/dudkey/actions/workflows/ci.yml/badge.svg)](https://github.com/mithileshofficial06/dudkey/actions/workflows/ci.yml)
[![Demo](https://github.com/mithileshofficial06/dudkey/actions/workflows/demo.yml/badge.svg)](https://github.com/mithileshofficial06/dudkey/actions/workflows/demo.yml)
[![Security](https://github.com/mithileshofficial06/dudkey/actions/workflows/security.yml/badge.svg)](https://github.com/mithileshofficial06/dudkey/actions/workflows/security.yml)

[![The Dudkey motel at dusk. Letters on the wires say: You threw away the master key. Who else has one?](docs/motel.jpg)](https://mithileshofficial06.github.io/dudkey/)

## The problem

A team says "our supply is fixed". Stellar has
[a standard field](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0001.md)
for this promise, in a file on the team's website. Nothing stands behind that line. We compared
these files with the ledger: 608 tokens with a hundred holders or more have such a promise,
and of **303** there are more already. Most of these borrow names like XRP and USDT. Their line
looks like everybody else's.

So teams go further. They take the other signers away and turn the master key off, and explorers
show a locked issuer. But a lock only stops new signatures. What was handed out before goes on
working:

- an **allowance**: an old partner can make units for up to 180 days,
- an **open offer** of the issuer: it makes units for whoever buys,
- **another admin** of the token's contract: that one can mint,
- a **deleted issuer**: its old key can open the account again.

We read the whole mainnet ledger to see how common this is, all 135 million entries, on
25 December 2026 ([result](data/mainnet-census.json), [script](scripts/census.ts),
[the run on GitHub](https://github.com/mithileshofficial06/dudkey/actions/runs/51788111175)):

| On mainnet                     | Tokens that somebody holds                                                                       | With 100 holders or more |
| ------------------------------ | ------------------------------------------------------------------------------------------------ | ------------------------ |
| Their issuer is locked         | 120,041                                                                                          | 2,953                    |
| **and more can still be made** | **48**: 32 through an offer, 16 because their contract obeys another one, 0 through an allowance | 6                        |
| Their issuer was deleted       | 15,001                                                                                           | 3,155                    |

So leftovers are rare, and some are there on purpose: an offer can be the original sale, and
BLND obeys Blend's own contract. But the holders cannot tell. The largest token with an old
offer has 2,499 of them, and 8.4 billion more of it are for sale.

No scan finds a copied key. In 2024 somebody used a minter key of GALA that had
[not been used for about six months](https://halborn.com/blog/post/explained-the-gala-games-hack-may-2024),
and made 5 billion tokens.

And a contract cannot scan at all. A person can look up who signs for an issuer. A contract that
is about to take a token cannot: none of the
[202 functions that Stellar gives it](https://github.com/stellar/rs-soroban-env/blob/v30.0.1/soroban-env-common/env.json)
reads the signers of an account, its offers, or how much of a classic token there is. What it can
read is a pot, in one call. That is why there is money in it: everybody who could take it would.

## How it works

![Find: next to a locked door hang the keys that the usual lock forgets, which are an old key, a co-signer, an allowance, an offer and an admin. Seal: one new key turns them all off. Pot: the new key puts 100 XLM behind the promise and breaks. And then: somebody makes one more unit and gets everything, or nobody can and the money goes home.](docs/how-it-works.svg)

**Find** reads any token on mainnet or testnet, and says so when it cannot be sure.

**Seal** works in an order that a stolen key cannot disturb. Its first transaction turns every
old key off and one new key on, which has never been anywhere else. From here on nobody can add
anything back. The new key ends the allowances and offers that are left, fills the pot, and
turns itself off. The spare XLM goes home in the same transaction.

**The pot** pays the first who proves the promise false. A Stellar contract cannot read how
many units of a classic token exist. So it asks for one of four things that it can see:

| Proof       | What has to happen in front of the contract                                  |
| ----------- | ---------------------------------------------------------------------------- |
| `issuer`    | Somebody signs for the locked issuer, and one new unit arrives at an address |
| `allowance` | Somebody spends from the issuer, and one new unit arrives                    |
| `admin`     | The token's contract names an admin other than the issuer                    |
| `holders`   | The balances of the listed holders add up to more than was promised          |

Each of the four has won pots [on testnet](evidence/testnet-run.md). If nobody can show one, the
money goes back after the end date. The contract has no owner, no upgrade and no pause. An
honest team pays for the wait, and about 0.15 XLM in fees.

## Who it is for

**Teams that are about to lock a token with a fixed supply, and want to be believed.** Many get
that far: 2,953 tokens with a hundred holders or more have a locked issuer. The pot has to come
before the last key is off, so it is for those who have not locked yet. 430 such tokens promise an
end while their issuer can go on. But 300 of them have more already, so nobody can help these. 130
have kept their word so far. They come first, and then whoever makes the next one.

**Contracts that take such a token.** An exchange or a lending pool reads the pot, and does not
have to trust a scanner or us. [The warranty](contracts/warranty/src/lib.rs) shows how.

**Everybody who has to believe them.** Anybody can copy a line on a website. With a pot, a lie
costs the money that is in it. Holders and wallets see who promised what, how much money says so,
and whether somebody has shown it false.

## How to run

All you need is Node 22.18 or newer. The run makes its own accounts and gets test XLM for them.

```sh
git clone https://github.com/mithileshofficial06/dudkey
cd dudkey
npm install
npm run demo
```

In three to four minutes this makes three tokens on testnet, all with the same leftovers. Then
it tries everything we know on each of them, with real transactions, and keeps all the links:

|                               | OPENED, not locked | BYBOOK, locked the usual way | SEALED                 |
| ----------------------------- | ------------------ | ---------------------------- | ---------------------- |
| Attacks that work             | 30 of 33           | **4 of 33**                  | **0 of 36**            |
| The 100 XLM in the pot        |                    | taken with an old allowance  | still there            |
| Who bought it with a warranty | nobody could       | has 40 of 50 XLM back        | has what they paid for |

Three attacks fail even on OPENED. The three more on SEALED use a copy of the last key. The run
stops with an error if any answer is not the expected one. This is
[the last run we kept](evidence/testnet-run.md). GitHub
[repeats it every day](https://github.com/mithileshofficial06/dudkey/actions/workflows/demo.yml)
on a clean computer.

The page does the same with your own hands: `npm run web`, or
[live](https://mithileshofficial06.github.io/dudkey/).

### Your own token

[Every token has a page](https://mithileshofficial06.github.io/dudkey/token/). It shows what is
still open. It also makes tokens to try things on, and seals them. Whoever holds the keys of the
issuer signs once, in a wallet. The same from the command line:

```sh
npm run dudkey find CODE:ISSUER     # every way to make more, mainnet or testnet
npm run dudkey new                  # a test token with leftovers, to try the rest on
npm run dudkey seal CODE:ISSUER     # lock it for good, with money behind it
npm run dudkey pot CODE:ISSUER      # what was promised, by whom, for how long
npm run dudkey claim CODE:ISSUER    # take the pot, if you can show it false
npm run dudkey refund CODE:ISSUER   # send back what nobody won in time
```

`seal` asks before it changes anything, and goes on where it stopped if it is interrupted.
`npm run dudkey` lists the options for scripts.

### Claim

`claim` looks for a proof that the promise is false, asks for your key if the proof needs one,
and sends it. On the token's page a wallet signs instead.

You know a way in that neither of them finds? Make units with it until the 199 largest holders
own more than was promised. Then nobody has to sign anything: the pot pays whoever lists them.

## What others can build on it

**Show it.** The badge of a token reads the ledger each time somebody looks at it. These two are
pictures from the last run:

![No more SEALED can be made. 100 XLM say so, 25 Dec 2026](docs/badge-sealed.svg)
![BYBOOK broke its promise. Somebody made more and took the pot, 25 Dec 2026](docs/badge-bybook.svg)

```html
<iframe src="https://mithileshofficial06.github.io/dudkey/badge/?CODE-ISSUER"></iframe>
```

**Ask for it.** In any page, or as JSON with `npm run --silent dudkey -- find CODE:ISSUER --json`:

```js
import { check } from 'https://mithileshofficial06.github.io/dudkey/dudkey.js';
const { verdict, supply, ways, pots } = await check('CODE-ISSUER');
// verdict is sealed, locked, leaking, open or broken
```

**Rely on it.** A contract needs one call to know what a pot is worth:

```rust
let pot = pots.pot(&token, &number).unwrap();
assert!(pot.state == State::Open); // Nobody has shown the promise false,
assert!(pot.ends >= until);        // the money has to stay long enough,
assert!(pot.most <= most);         // and it does not allow for more units than you know of.
```

[The warranty](contracts/warranty/src/lib.rs) does that. It sells units of a locked token, and a
part of the price stays with the contract for a while. If somebody breaks the promise meanwhile,
the buyer gets it back. In the last run that happened
[to a buyer of BYBOOK](https://stellar.expert/explorer/testnet/tx/5cf1a0e84b963ec43e0596ae2e6dec8c3556038fee99a1343b503b6292fbf57e).
The promise of SEALED held, so
[the seller got the money](https://stellar.expert/explorer/testnet/tx/5b6902adbc9065824f76c89be25002c3b03096ac3c85a8a6f8455bd11db4886d).

## What works and what does not

| What                               | How it stands                                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Pot contract, seal, claims, refund | Work on testnet, contract `CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA`                          |
| Scanner, pages, badges             | Work for mainnet and testnet                                                                                  |
| Signing with a wallet              | Tested with a stand-in that answers like [Varial](https://docs.varialwallet.com/), not yet with Varial itself |
| Signing elsewhere                  | The page takes a transaction that one or several people have signed in other places                           |
| Count of mainnet                   | Every Sunday, on GitHub. The page shows the latest one                                                        |
| Reset of testnet                   | The demo and the page put the contracts back when they need them                                              |
| Audit                              | None. `seal` refuses mainnet until there is one                                                               |
| Users                              | None yet                                                                                                      |

## Limits

- A pot does not stop a thief. Whoever can make one unit can make a billion, and take the pot
  too. The pot makes them show it, in public.
- A full pot is no proof. It says what a lie would cost, so it has to grow with the token. 100 XLM
  are enough to try it, but not for a token that is traded: a thief would rather sell in silence.
  A team can also win its own pot. It gets its money back, and the pot says "broken" for good.
- A sealed token is not a good token. Anybody can make one with a well-known name. So the badge
  says who made it, and nothing here says what a token is worth.
- Anybody can open a pot, with any promise. Trust one only if the issuer itself paid it. The
  page, the badge and `dudkey pot` make that difference.
- One claim has room for 199 holders. If a token has many more, the proof `holders` only shows a
  large excess. It cannot add up what lies in the network's own pools and claimable balances.
- `seal` locks an account, and with it every token of that account. It says which ones.
- The network keeps no list of allowances. `find` sees those of the last week, and those that
  the last count found on mainnet. If an older one could be missing, it says that.
- The public count of a token leaves out what a contract owns once nobody has touched it for
  months. Where this can be, `seal` asks the team for the number.

[SECURITY.md](SECURITY.md) says who could cheat whom, and what we did about it.

## What was there before

Others in this hackathon look at the same weakness. We read their code or their documents on
25 December 2026. These three are the closest:

|                                   | [Ceiling](https://github.com/mikemoulder/ceiling)                         | [Ballast](https://github.com/shiran-yu/ballast) | [Atropos](https://github.com/aoyamari/atropos)         | Dudkey                                                      |
| --------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------- |
| For tokens that                   | go on growing                                                             | go on growing                                   | somebody wants to check                                | are finished                                                |
| Looks for what a lock leaves open | Yes                                                                       | Signers and admins, not offers and allowances   | Yes, with evidence that others can check again         | Yes                                                         |
| Closes it on a live token         | Yes                                                                       | Takes the signers off                           | No, it makes new tokens that are closed from the start | Yes                                                         |
| More units after that             | Up to a limit, or after a public wait                                     | If enough post-quantum keys agree               | Never                                                  | Never                                                       |
| What speaks for it                | Proofs of the limit, and a search through every order of up to five moves | Tests and a recorded run                        | Evidence, and a comparison of four scanners            | Every attack we know, every day, and money for the next one |
| Mainnet tokens it has read        | The 1,000 best rated                                                      | The 100 best rated                              | 11                                                     | All 399,867 that somebody holds                             |

If more units have to come, use one of the first two. Dudkey is for the other case.

[Weakest Signer](https://github.com/RaceeyXo/weakest-signer) counts how many stolen keys it takes
to make more of a token, and a contract can ask it for the answer. That contract has to trust the
key of a scanner. With a pot, it trusts that nobody leaves money lying around.

**Money for whoever breaks a promise** is older than all of us.
[OpenZeppelin's Bounty](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/v1.12.0/contracts/Bounty.sol)
paid for a broken contract on Ethereum. On Stellar,
[Decoy](https://github.com/capinhoooo/decoy) pays whoever breaks a pool that is there as bait,
[Fusebell](https://github.com/taqume/fusebell) pays for proof that the code of a wallet was
hijacked, and [Lifeboat](https://github.com/dotandev/lifeboat) for a forged signature. What we have
not found anywhere is money for proof that a real, classic token can still grow. The proof is one
unit, made in front of the contract. It does no harm and needs no jury.

**Counts of mainnet** exist too. [Lapse](https://github.com/big14way/lapse) has counted what
accounts allow others to spend, and [Every Balance](https://github.com/EliaquimTek/every-balance)
lists what each account holds. We have not found another one that asks of every token whether more
of it can be made.

## What it uses of Stellar

- **The contract that every classic token has.** The pot makes one unit through it and compares
  two balances, in one call. That is the whole proof.
- **Contracts can open trustlines** since Protocol 26 ([CAP-73](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0073.md)).
  Somebody who has never held a token buys it with a warranty in one transaction.
- **Accounts can let others sign** since Protocol 27 ([CAP-71](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0071-01.md)).
  That could be a new way in, so the demo tries to claim as a delegate of the locked issuer. The
  network refuses.
- **What was put away comes back by itself** since Protocol 23
  ([CAP-66](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0066.md)). So a pot can lie for years.
- **[History archives](https://github.com/stellar/stellar-core/blob/master/docs/history.md).**
  The count reads the whole ledger from one of them, 16 GB unpacked, in a few minutes.
- **Wallets share one interface** ([SEP-43](https://stellar.org/protocol/sep-43)). The page asks
  for signatures that way, and checks each one before it counts.

## Tests

```sh
npm test                  # scanner, seal, signatures and our own claims, without a network
npm run check             # types and formatting
cargo test                # both contracts, needs Rust
npm run build:contract    # needs the Stellar CLI
```

CI builds both contracts on every push and stops if the code on testnet is not exactly that.
Every week, machines play random histories against the contracts, plant mistakes in them to see
whether a test notices, and look for known bugs. Here is
[what was tried, and what came of it](SECURITY.md#what-was-tried).

## Where things are

| Where                                                        | What                                                               |
| ------------------------------------------------------------ | ------------------------------------------------------------------ |
| [contracts/pot](contracts/pot/src/lib.rs)                    | The pot, in Rust, with 28 tests                                    |
| [contracts/warranty](contracts/warranty/src/lib.rs)          | A contract that relies on it, with 24 tests                        |
| [fuzz](fuzz)                                                 | Random histories for both                                          |
| [src/find.ts](src/find.ts), [src/seal.ts](src/seal.ts)       | The scanner and the seal                                           |
| [src/attacks.ts](src/attacks.ts), [src/demo.ts](src/demo.ts) | Every attack, and the run that tries them all                      |
| [src/cli.ts](src/cli.ts)                                     | The command line                                                   |
| [web](web)                                                   | The page. It uses the same code in `src/`, and draws with three.js |
| [web/scene](web/scene)                                       | The motel, modelled and lit in Blender by script                   |
| [scripts/census.ts](scripts/census.ts)                       | The count of the whole ledger                                      |
| [test](test)                                                 | Tests that need no network                                         |

MIT licence. The typefaces are League Gothic and Routed Gothic, both under the SIL Open Font
License.
