# Dudkey

**You threw away the master key of your token. Who else has one?**

Dudkey locks the issuer of a Stellar token for good. Then it leaves money behind for anyone
who can still make more. Whoever makes one more unit, 0.0000001 of a token, takes it all.
Nobody has to judge the claim: a contract watches it happen and pays.

**[Try it in your browser](https://mithileshofficial06.github.io/dudkey/)** (testnet, no wallet) ·
[A full run with every transaction](evidence/testnet-run.md) ·
[The pot contract](https://stellar.expert/explorer/testnet/contract/CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA)

[![CI](https://github.com/mithileshofficial06/dudkey/actions/workflows/ci.yml/badge.svg)](https://github.com/mithileshofficial06/dudkey/actions/workflows/ci.yml)
[![Demo](https://github.com/mithileshofficial06/dudkey/actions/workflows/demo.yml/badge.svg)](https://github.com/mithileshofficial06/dudkey/actions/workflows/demo.yml)

[![The Dudkey motel at dusk. Letters on the wires say: You threw away the master key. Who else has one?](docs/motel.jpg)](https://mithileshofficial06.github.io/dudkey/)

## The problem

A team says "our supply is fixed". The standard for Stellar tokens has a field for this
promise, [`fixed_number`](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0001.md),
but that is a line in a text file. So the team takes the other signers away and turns the
master key off, and explorers show a locked issuer. But a lock only stops new signatures. What
was handed out before goes on working:

- an **allowance**: an old partner can make units for up to 180 days,
- an **open offer** of the issuer: it makes units for whoever buys,
- **another admin** of the token's contract: that one can mint,
- a **deleted issuer**: its old key can open the account again.

We read the whole mainnet ledger to see how common this is, all 132 million entries, on
24 December 2026 ([result](data/mainnet-census.json), [script](scripts/census.ts),
[the run on GitHub](https://github.com/mithileshofficial06/dudkey/actions/runs/51668082154)):

| Tokens that somebody holds     |                                                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------------------------ |
| Their issuer is locked         | 120,040                                                                                          |
| **and more can still be made** | **47**: 32 through an offer, 15 because their contract obeys another one, 0 through an allowance |
| Their issuer was deleted       | 15,001                                                                                           |

So leftovers are rare, and some are there on purpose: an offer can be the original sale, and
BLND obeys Blend's own contract. But the holders cannot tell. The largest token with an old
offer has 2,499 of them, and 8.4 billion more of it are for sale.

And no scan finds a copied key. In 2024 somebody used a minter key of GALA that had
[not been used for about six months](https://halborn.com/blog/post/explained-the-gala-games-hack-may-2024),
and made 5 billion tokens. For what a scan cannot see, there is the pot.

## What Dudkey does

**Find** lists every way in which more of a token can still be made. It reads any token on
mainnet or testnet, and says so when it cannot be sure.

**Seal** closes them in an order that a stolen key cannot disturb:

1. One transaction turns every old key off and one new key on, which has never been anywhere
   else. From here on nobody can add anything back.
2. The new key ends what is left: allowances, offers.
3. It puts XLM into the pot, behind the promise "never more than what exists now".
4. It turns itself off, and sends the spare XLM home in the same transaction.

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
honest team pays nothing but the wait.

One call reads a pot: who promised what, how much is behind it, and whether it was broken. A
wallet or an exchange can show that next to the token.

**Who it is for:** teams that issue a token with a fixed supply and have to be believed, and
the exchanges and holders who have to believe them. 120,040 tokens that somebody holds have a
locked issuer, 2,953 of them with a hundred holders or more. So far that lock is all their
teams can show.

## How to run

You need Node 22.18 or newer. No wallet, no Rust, no key, no settings.

```sh
git clone https://github.com/mithileshofficial06/dudkey
cd dudkey
npm install
npm run demo
```

In two to three minutes this makes three tokens on testnet, all with the same leftovers. Then
it tries everything we know on each of them, with real transactions, and keeps all the links:

|                   | OPENED, not locked | BYBOOK, locked the usual way | SEALED      |
| ----------------- | ------------------ | ---------------------------- | ----------- |
| Attacks that work | 30 of 32           | **4 of 32**                  | **0 of 35** |
| The 100 XLM       |                    | taken with an old allowance  | still there |

The two that fail on OPENED fail for everybody. The three more on SEALED use a copy of the
last key. The run stops with an error if any answer is not the expected one. This is
[the last run we kept](evidence/testnet-run.md). GitHub
[repeats it every day](https://github.com/mithileshofficial06/dudkey/actions/workflows/demo.yml)
on a clean computer.

The page does the same with your own hands: `npm run web`, or
[live](https://mithileshofficial06.github.io/dudkey/).

### Your own token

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

### Tests

```sh
npm test                  # scanner, seal and our own claims, without a network
npm run check             # types and formatting
cargo test                # the contract, needs Rust
npm run build:contract    # needs the Stellar CLI
```

CI builds the contract on every push and stops if the code on testnet is not exactly that.

## What works and what does not

|                                    |                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------ |
| Pot contract, seal, claims, refund | Work on testnet, contract `CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA` |
| Scanner                            | Works on mainnet and testnet                                                         |
| Census of mainnet                  | Done once, on 24 December 2026                                                       |
| Audit                              | None. `seal` refuses mainnet until there is one                                      |
| Users                              | None yet                                                                             |

## Limits

- A pot does not stop a thief. Whoever can make one unit can make a billion, and take the pot
  too. The pot makes them show it, in public.
- A full pot is no proof. It says what a lie would cost.
- A team can win its own pot. It gets its money back, and the pot says "broken" for good.
- Anybody can open a pot, with any promise. Trust one only if the issuer itself paid it.
  `dudkey pot` shows that.
- The proofs `admin` and `holders` need no signature. Somebody who sees such a claim may be
  faster.
- The contract can add up what accounts and contracts hold, but not what lies in the
  network's own pools and claimable balances. One claim has room for 199 holders. If a token
  has many more, this proof only shows a large excess.
- The public count of a token leaves out what a contract owns once nobody has touched it for
  months. A promise below the real number would lose the pot, so `seal` asks the team for the
  number where this can be.
- `seal` locks an account, and with it every token of that account. It says which ones.
- The network keeps no list of allowances. `find` sees those of the last week. Older ones are
  ruled out for issuers on mainnet that were locked before the census, and for issuers
  younger than a week. Otherwise it says that one could be missing.
- The census did not read token contracts that the network has archived. `find` does.

## What was there before

Several projects of this hackathon look at the same weakness. We read their code or their
documents on 24 December 2026.

- [Ceiling](https://github.com/mikemoulder/ceiling) puts a live token under a contract that
  limits minting, and closes the same leftovers on the way, also with a new key. If you want
  to go on minting, use that. Dudkey is for tokens that are finished.
- [Ballast](https://github.com/shiran-yu/ballast) puts minting behind post-quantum signatures
  and shows who can print an asset.
- [Atropos](https://github.com/aoyamari/atropos) checks nine ways to mint, allowances among
  them, and writes down its evidence.
- [Lifeboat](https://github.com/dotandev/lifeboat) has a canary, which falls when somebody
  forges a signature.
- Paying whoever breaks a contract's promise is older than all of us:
  [OpenZeppelin's Bounty](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/v1.12.0/contracts/Bounty.sol)
  did it on Ethereum.

What we have not found anywhere is a reward for proof that a real, classic token can still
grow. The proof is one unit, made in front of the contract. It does no harm and needs no jury.
Nor have we found a count of the whole ledger.

## Where things are

|                                                              |                                                                    |
| ------------------------------------------------------------ | ------------------------------------------------------------------ |
| [contracts/pot](contracts/pot/src/lib.rs)                    | The pot, in Rust, with 27 tests                                    |
| [src/find.ts](src/find.ts), [src/seal.ts](src/seal.ts)       | The scanner and the seal                                           |
| [src/attacks.ts](src/attacks.ts), [src/demo.ts](src/demo.ts) | Every attack, and the run that tries them all                      |
| [src/cli.ts](src/cli.ts)                                     | The command line                                                   |
| [web/](web)                                                  | The page. It uses the same code in `src/`, and draws with three.js |
| [web/scene](web/scene)                                       | The motel, modelled and lit in Blender by script                   |
| [test/](test)                                                | Tests that need no network                                         |

MIT licence. The typefaces are League Gothic and Routed Gothic, both under the SIL Open Font
License.
