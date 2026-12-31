# Dudkey

**"No more of this token will ever be made." Says who?**

With Dudkey the team behind a crypto token puts money on that sentence. Whoever shows a contract that
more can be made takes the money, and whoever has bought the token with a warranty gets most of the
price back. Nobody has to judge anything: the contracts look and pay.

| Start here                                                                        |                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Watch the film](https://mithileshofficial06.github.io/dudkey/film.mp4)           | 2 minutes 22 seconds, with a narrator and captions                                                                                                                                                                                                                                                                                                  |
| [Do it yourself](https://mithileshofficial06.github.io/dudkey/)                   | Five minutes, no wallet. Break into a token that was locked the usual way, then lock one for good                                                                                                                                                                                                                                                   |
| [See who got paid](https://mithileshofficial06.github.io/dudkey/payout/)          | A recorded run. Three buyers got 120 of their 150 XLM back. Here is [one payout](https://mithileshofficial06.github.io/dudkey/receipt/?560cd6ece307a7c44c3d7ed2560d291bf1fd94e0b741b495a0eed772aa7cc62a), and [one refusal](https://mithileshofficial06.github.io/dudkey/receipt/?4d0481e812a4072ea2d4174bc8893f5bd38105b3ae9e8c62f344d0bcdb22cb35) |
| [Look up a real token](https://mithileshofficial06.github.io/dudkey/token/)       | Who can still make more of it, on mainnet. Or [paste a whole list](https://mithileshofficial06.github.io/dudkey/list/)                                                                                                                                                                                                                              |
| [The tokens in your wallet](https://mithileshofficial06.github.io/dudkey/wallet/) | 114 tokens that wallets call verified, looked at on mainnet. More can be made of 89. That was on 27 December, and the page has looked again since                                                                                                                                                                                                   |
| [Check it yourself](docs/check-it-yourself.md)                                    | What to try, what should happen, and what is live, recorded or made up                                                                                                                                                                                                                                                                              |

**It runs on Stellar's test network. It is not audited, not on mainnet, and nobody uses it yet.** Only
looking up tokens works on mainnet, today and for nothing.

[![CI](https://github.com/mithileshofficial06/dudkey/actions/workflows/ci.yml/badge.svg)](https://github.com/mithileshofficial06/dudkey/actions/workflows/ci.yml)
[![Demo](https://github.com/mithileshofficial06/dudkey/actions/workflows/demo.yml/badge.svg)](https://github.com/mithileshofficial06/dudkey/actions/workflows/demo.yml)
[![Security](https://github.com/mithileshofficial06/dudkey/actions/workflows/security.yml/badge.svg)](https://github.com/mithileshofficial06/dudkey/actions/workflows/security.yml)

[![The Dudkey motel after the rain. Letters on the wires say: No more will ever be made. Says who?](docs/motel.jpg)](https://mithileshofficial06.github.io/dudkey/)

## The problem

Teams lock a token by turning off the keys of its issuer, and explorers then show a locked issuer. But
what was handed out before goes on working: an old allowance, an open offer, another admin of the
token's contract. We read the whole mainnet ledger to see how common this is, on 25 December 2026:

- **309 issuers name a limit on their website, and 76 have gone past it already.** They made 303 such
  tokens, and 300 of these are not even locked.
- 120,047 tokens have a locked issuer, and more can still be made of **48**. That is rare, but their
  holders cannot tell.

If such a promise breaks, nobody pays. And a contract that takes the token cannot look for itself.
[How we counted, and what a lock forgets](docs/details.md#the-problem).

## How it works

![Find: next to a locked door hang the keys that the usual lock forgets, which are an old key, a co-signer, an allowance, an offer and an admin. Seal: one new key turns them all off. Pot: the new key puts 100 XLM behind the promise and breaks. Whoever makes one more unit takes the money. Warranty: a buyer pays 50 XLM, and 40 of them wait. If somebody takes the pot in time, the buyer gets them back. If not, the seller does.](docs/how-it-works.svg)

1. **Find** who can still make more of a token, on mainnet and testnet.
2. **Seal** its issuer for good, even if somebody has copied a key.
3. **The pot** holds the reward. Whoever makes one more in front of the contract takes it in the same
   transaction. The contract has no owner, no upgrade and no pause.
4. **The warranty** keeps a part of the price back for a while. If somebody takes the pot in that time,
   that part goes back to the buyer. If nobody does, to the seller.

**What is new.** A Stellar contract cannot ask how many of a classic token exist. So whoever has a way in
makes a tiny piece more in front of it, and the contract compares two balances. That one proof pays the
finder and the buyers. We found nobody else who does both, and
[name those who come closest](docs/details.md#what-was-there-before-and-when-to-take-that).

## How to run

All you need is Node 22.18 or newer. The run makes its own accounts and gets test XLM for them.

```sh
git clone https://github.com/mithileshofficial06/dudkey
cd dudkey
npm ci
npm run demo      # about five minutes: three tokens, every attack we know, real transactions
npm run verify    # seconds: compares our 120 recorded receipts with the network
npm test          # a minute, without a network
```

|                        | Not locked | Locked the usual way                     | Sealed with Dudkey                             |
| ---------------------- | ---------- | ---------------------------------------- | ---------------------------------------------- |
| Attacks that work      | 30 of 33   | **4 of 33**                              | **0 of 39**                                    |
| The 100 XLM in the pot |            | taken with an old allowance              | still there                                    |
| Bought with a warranty | refused    | three buyers get 40 of their 50 XLM back | the promise held, and the seller gets the rest |

GitHub [repeats the demo every day](https://github.com/mithileshofficial06/dudkey/actions/workflows/demo.yml)
on a clean computer. The commands for your own token are [here](docs/details.md#your-own-token).

## What works and what does not

| What                             | How it stands                                                                                                                                              |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Looking up tokens, lists, badges | Work for mainnet and testnet                                                                                                                               |
| Seal, pot, claims, warranty      | Work on testnet                                                                                                                                            |
| Signing with a wallet            | [Done by hand](docs/details.md#signed-by-hand) with Varial, ten transactions by two wallets of our own                                                     |
| Tests                            | [All pass](https://github.com/mithileshofficial06/dudkey/actions/workflows/ci.yml), on every push: 390 for the code, 53 for the contracts, 34 in a browser |
| Audit                            | None. `seal` refuses mainnet until there is one                                                                                                            |
| Users                            | None yet                                                                                                                                                   |

The pot is
[`CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA`](https://stellar.expert/explorer/testnet/contract/CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA),
and the warranty
[`CDK2QT36BHU7CWP554D77P4GOVBVVY3W56EYQZNQJOC5UWUBTW5LWGLW`](https://stellar.expert/explorer/testnet/contract/CDK2QT36BHU7CWP554D77P4GOVBVVY3W56EYQZNQJOC5UWUBTW5LWGLW).

## Who it is for

**Platforms that sell or list new tokens** come first. Somebody there has to say yes or no each time a team
promises a fixed number. [This desk](https://mithileshofficial06.github.io/dudkey/example/) shows how: the
exchange is made up, but its questions go to testnet each time.

**Tools that lock tokens** come next. Teams pay for this promise today:
[Bitbond](https://tokentool.bitbond.com/stellar/create-token/classic-asset/mainnet) takes 5 dollars to lock an
existing token. [One line](docs/details.md#what-others-can-build-on-it) on a page would show that it holds.

Three people outside the team [have tried it](docs/details.md#tried-by-others). One could not follow our first
film, and one took the page for a real motel, so we changed both. This shows that the page can be used.
It does not show that somebody needs it.
[How to find out, and what would show that we are wrong](docs/details.md#from-here-to-the-first-user).

## Limits

- A pot does not stop a thief. Whoever can make one unit can make a billion, and take the pot too. The pot
  makes them show it, in public.
- A pot is no proof. It says what others can win, and a team can win back its own. Then the pot says
  "broken" for good.
- A sealed token is not a good token. Anybody can make one with a well-known name.
- The warranty gives back only what stayed back, here 40 of 50 XLM.

[All of them](docs/details.md#limits), and [who could cheat whom](SECURITY.md).

## Where to look

| Question                        | Where                                                                                                                                                                                                                                        |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Does it do what it says?        | `npm run demo`, [what to check](docs/check-it-yourself.md), and [the last run we kept](evidence/testnet-run.md)                                                                                                                              |
| Is it new?                      | [What was there before](docs/details.md#what-was-there-before-and-when-to-take-that)                                                                                                                                                         |
| Would anybody use it?           | [Who it is for](docs/details.md#who-it-is-for), with numbers and open questions                                                                                                                                                              |
| Can another developer trust it? | [The pot](contracts/pot/src/lib.rs) and [the warranty](contracts/warranty/src/lib.rs), [what was tried on them](SECURITY.md#what-was-tried), [how to work on it](CONTRIBUTING.md), and [a map of the code](docs/details.md#where-things-are) |

Made for [Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit), which counts work
since 14 December 2026. The first commit is from 24 December, 20:30 UTC.

MIT licence. The typefaces are League Gothic and Routed Gothic, both under the SIL Open Font
License. In the second one we have drawn the 0 and the 1 again, so that nobody takes them for an O
and an I.

The animation, tune and noises of [the film](https://mithileshofficial06.github.io/dudkey/film.mp4) are our own. Its narrator is a computer voice,
[Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0), and its bass and guitar are played with samples by
Karoryfer (CC0).
