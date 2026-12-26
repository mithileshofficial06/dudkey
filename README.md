# Dudkey

**"No more of this token will ever be made." Says who?**

Dudkey puts money on the promise that no more of a token will ever be made. The first who makes
one more unit, 0.0000001 of a token, takes it all. Nobody has to judge the claim: a contract
watches it happen and pays.

1. **Find** who can still make more of a token, on mainnet and testnet. If something may be missing,
   it says so.
2. **Seal** its issuer for good, even if somebody has copied a key.
3. **The pot** holds the money. A team fills it as it locks its token. If the lock is an old one,
   anybody else can: an exchange, a lending pool, the holders.
4. **The warranty** sells such a token and keeps a part of the price back for a while. One proof at
   the pot is enough, and every buyer gets that part back.

**[Try it in your browser](https://mithileshofficial06.github.io/dudkey/)** (testnet, no wallet) ·
[Look up any token](https://mithileshofficial06.github.io/dudkey/token/) ·
[A full run with every transaction](evidence/testnet-run.md) ·
[The pot contract](https://stellar.expert/explorer/testnet/contract/CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA) ·
[The warranty](https://stellar.expert/explorer/testnet/contract/CDK2QT36BHU7CWP554D77P4GOVBVVY3W56EYQZNQJOC5UWUBTW5LWGLW)

[![CI](https://github.com/mithileshofficial06/dudkey/actions/workflows/ci.yml/badge.svg)](https://github.com/mithileshofficial06/dudkey/actions/workflows/ci.yml)
[![Demo](https://github.com/mithileshofficial06/dudkey/actions/workflows/demo.yml/badge.svg)](https://github.com/mithileshofficial06/dudkey/actions/workflows/demo.yml)
[![Security](https://github.com/mithileshofficial06/dudkey/actions/workflows/security.yml/badge.svg)](https://github.com/mithileshofficial06/dudkey/actions/workflows/security.yml)

[![The Dudkey motel after the rain. Letters on the wires say: No more will ever be made. Says who?](docs/motel.jpg)](https://mithileshofficial06.github.io/dudkey/)

The page is a motel, and each room is a token. In seven steps you buy a token
that was locked the usual way, break into it, get your money back, seal a better one, and fail to
break into that. All of it happens on testnet, and every step links to its transactions.

## The problem

128,640 accounts hold a token called AQUA. Its website says:
["There will only ever be 100 billion AQUA tokens in existence."](https://aqua.network/.well-known/stellar.toml)
Its issuer is locked, and
[we found no way to make more](https://mithileshofficial06.github.io/dudkey/token/?AQUA-GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA).
That is as good as such a promise gets. Two things are missing all the same:

- **Nobody pays if it turns out wrong.** We could have missed something, and nobody finds a copied
  key by looking. In 2024 somebody used a minter key of GALA that had
  [not been used for about six months](https://halborn.com/blog/post/explained-the-gala-games-hack-may-2024),
  and made 5 billion tokens.
- **A contract cannot look.** An exchange or a lending pool on the ledger should know whether more
  can be made before it takes a token. None of the
  [202 functions that Stellar gives a contract](https://github.com/stellar/rs-soroban-env/blob/v30.0.1/soroban-env-common/env.json)
  reads the signers of an account, its offers, or how much of a classic token there is.

A pot helps with both. It is money that everybody who can make more would take, and a contract
reads it in one call.

### What a lock forgets

To lock a token, teams take the other signers of its issuer away and turn the master key off. Then
explorers show a locked issuer. But this only stops new signatures. What was handed out before
goes on working:

- an **allowance**: an old partner can make units for up to 180 days,
- an **open offer** of the issuer: it makes units for whoever buys,
- **another admin** of the token's contract: that one can mint,
- a **deleted issuer**: its old key can open the account again.

We read the whole mainnet ledger to see how common this is, all 139 million entries, on
25 December 2026 ([result](data/mainnet-census.json), [script](scripts/census.ts),
[the run on GitHub](https://github.com/mithileshofficial06/dudkey/actions/runs/51821596459)):

| On mainnet                     | Tokens that somebody holds                                                                       | With 100 holders or more |
| ------------------------------ | ------------------------------------------------------------------------------------------------ | ------------------------ |
| Their issuer is locked         | 120,047                                                                                          | 2,953                    |
| **and more can still be made** | **48**: 32 through an offer, 16 because their contract obeys another one, 0 through an allowance | 6                        |
| Their issuer was deleted       | 15,001                                                                                           | 3,155                    |

So leftovers are rare, and some are there on purpose: an offer can be the original sale, and
BLND obeys Blend's own contract. But the holders cannot tell. The largest token with an old
offer has 2,498 of them, and 8.4 billion more of it are for sale.

### What a promise is worth

Stellar has [a standard file](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0001.md)
in which a team can promise how many there will be. Nothing stands behind it. We compared these
files with the ledger, for all tokens with a hundred holders or more. They name 4,520 websites,
and 726 of these answered. 615 tokens of 309 issuers have such a promise, and of **303** there are more
already. Only 76 issuers have made those, and most of the tokens borrow names like XRP and USDT.
Their line looks like everybody else's.

Such a file can say that the number never changes, or that it is never passed. The ledger knows
neither. What it shows is whether anybody can still make more, and that is what a pot is about.

## How it works

![Find: next to a locked door hang the keys that the usual lock forgets, which are an old key, a co-signer, an allowance, an offer and an admin. Seal: one new key turns them all off. Pot: the new key puts 100 XLM behind the promise and breaks. Whoever makes one more unit takes the money. Warranty: a buyer pays 50 XLM, and 40 of them wait. If somebody takes the pot in time, the buyer gets them back. If not, the seller does.](docs/how-it-works.svg)

**Find** reads any token on mainnet or testnet, and says so when it cannot be sure.

**Seal** works in an order that a stolen key cannot disturb. Its first transaction turns every
old key off and one new key on, which has never been anywhere else. A thief may have added a key
right before that, so the new one looks again and throws out whoever is left. Once it is alone,
nobody can add anything back, and not before that does any money move. If the thief has made new
units in that moment, the seal stops and says so. Otherwise it ends the allowances and offers that
are left, fills the pot, and turns itself off. The spare XLM goes home in the same transaction.

**The pot** pays the first who proves the promise false. A Stellar contract cannot read how
many units of a classic token exist. So it asks for one of four things that it can see, and each
of them has won pots on testnet:

| Proof       | What has to happen in front of the contract                           | Seen on testnet                                                                                                                                                                                                                                                          |
| ----------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `issuer`    | Somebody signs for the issuer, and one new unit arrives at an address | [with the master key](https://stellar.expert/explorer/testnet/tx/a5ca884c9c7b5a5a7309e5e0e54e5f50bb8c13f0316cede4a9ca4619172c3b94)                                                                                                                                       |
| `allowance` | Somebody spends from the issuer, and one new unit arrives             | [after the usual lock](https://stellar.expert/explorer/testnet/tx/c4297f75071aab942fc24137c9c292284200c97705588596d49df2d5488fd82f)                                                                                                                                      |
| `admin`     | The token's contract names an admin other than the issuer             | [without any key](https://stellar.expert/explorer/testnet/tx/aa7b10789b789a7d23756fb29f2a7a6bfbc8c5dd4f4003f290253955e39a9ea1)                                                                                                                                           |
| `holders`   | The balances of the listed holders add up to more than was promised   | [after the usual lock](https://stellar.expert/explorer/testnet/tx/56659fb008cca67b88bb7ea101aede1bf34ab6d860d1d2e2225a22991ac44598), and [with 199 holders](https://stellar.expert/explorer/testnet/tx/1e151089e95d357f056376c21409fe23c916c2f764e0c2b71e4bb78d050934a5) |

If nobody can show one, the money goes back after the end date. The contract has no owner, no
upgrade and no pause.

It matters who has paid. The money of an issuer is its own word. The money of somebody else says
that they have looked too, and believe it. The page, the badge and `find` keep the two apart.

**The warranty** relies on a pot, no matter whose money is in it. In [the last run](evidence/testnet-run.md) three people bought
BYBOOK, a token that was locked the usual way. Each paid 50 XLM and had the units at once. 10 XLM
went to the seller, and 40 stayed with the contract. Then an old partner came with an allowance
and took the pot. That one proof was enough for all three: they got their 40 XLM back
([one](https://stellar.expert/explorer/testnet/tx/0b50b73c592fbc4645e0da5b499f06082fb2a90fbb354d1374ada2dd475d0406),
[two](https://stellar.expert/explorer/testnet/tx/316c2611ad0a0ac6c7cd706049a54cca6a4573647d27bb02be163eec8ad2256d),
[three](https://stellar.expert/explorer/testnet/tx/badc35a129167d88182832ce12669afab4ce17ea1687660e32f95557cb18aa55)). The promise of
SEALED held, so there
[the seller got the rest](https://stellar.expert/explorer/testnet/tx/b5ac58cebb759a021c8ff26ba75244d4a4f56e36b3170a1125b131545c63775d).

### What it costs

| On testnet                                        | Fee                                |
| ------------------------------------------------- | ---------------------------------- |
| Lock an issuer and fill the pot, all transactions | 0.15 XLM                           |
| Put your own money on a token that is locked      | 0.15 XLM                           |
| Take a pot                                        | 0.03 XLM, or 0.06 with 199 holders |
| Try to take one, and be refused                   | 0.002 XLM                          |
| Sell with a warranty, buy, and settle             | 0.12, 0.01 and 0.001 XLM           |

An exchange that puts 1,000 XLM on a token for 90 days gets 1,000 XLM back if nobody shows it
wrong. So it pays with the wait, and with 0.15 XLM.

### How large a pot has to be

A thief can show the way in and take the pot, or say nothing and sell. So a pot only means
something if it holds more than selling would bring. `find` says how much that is right now, on the
markets of the network itself: all XLM that others offer for the token, and all that lies in its
pool. The last count added it up for the 2,947 tokens with a hundred holders or more that are locked
and have no way left:

| A pot of    | is enough for            |
| ----------- | ------------------------ |
| 100 XLM     | 2,319 of them, 79 %      |
| 1,000 XLM   | 2,733 of them, 93 %      |
| 10,000 XLM  | 2,916 of them, 99 %      |
| 100,000 XLM | 2,940 of them, all but 7 |

Most of them are hardly traded, so a small pot does. AQUA is one of the seven. It took 975,097 XLM
when we counted, and 1.2 million a quarter of an hour later, because somebody had placed one large
order. So `decide` does not go by the count. It adds the offers up again each time.

Markets against other tokens, exchanges that are made of contracts, and those outside the ledger
come on top. So this is the least that a pot should hold.

## Who it is for

**Whoever has to say yes or no to somebody else's token.** An exchange that lists it, a pool that
lends against it, an app that shows it. They have to look at the lock anyway. A pot turns that into
something others can rely on: whoever proves them wrong gets paid for it. 2,953 tokens with a
hundred holders or more have a locked issuer. Of 2,947 nobody can make more, as far as the ledger
shows. A pot can stand behind each of these, and nobody has to ask its team.

**Teams that are about to lock theirs.** The seal does it in the right order, and leaves their own
money behind. 436 tokens with a hundred holders or more promise an end while their issuer can go
on. There are more already of 300 of them, which 73 issuers have made. The other 136, of 95
issuers, have kept their word so far and could still be sealed.

**Whoever sells a locked token to people who do not know them.** With a warranty the buyer does
not have to believe them. A part of the price waits until the time is over.

**Whoever holds one.** They see who has promised what, how much money says so, and whether
somebody has shown it false.

These are the people we have in mind. Nobody uses it yet. And until somebody has audited it, the
pots are on testnet, where money is worth nothing.

## How to run

All you need is Node 22.18 or newer. The run makes its own accounts and gets test XLM for them.

```sh
git clone https://github.com/mithileshofficial06/dudkey
cd dudkey
npm ci
npm run demo
```

In about five minutes this makes three tokens on testnet, all with the same leftovers. Then it
tries everything we know on each of them, with real transactions, and keeps all the links:

|                        | OPENED, not locked                 | BYBOOK, locked the usual way             | SEALED                                         |
| ---------------------- | ---------------------------------- | ---------------------------------------- | ---------------------------------------------- |
| Attacks that work      | 30 of 33                           | **4 of 33**                              | **0 of 39**                                    |
| The 100 XLM in the pot |                                    | taken with an old allowance              | still there                                    |
| Bought with a warranty | refused, because its pot is broken | three buyers get 40 of their 50 XLM back | the promise held, and the seller gets the rest |

Three attacks fail even on OPENED. Six more are for SEALED alone: three with a copy of the last
key, and three with a key that a thief adds in the middle of the seal. A fourth token, BACKED, was locked before it had a pot. There an exchange puts 50 XLM of its own on it, and
that is enough for a warranty. The run stops with an error if any answer is not the expected one.
This is [the last run we kept](evidence/testnet-run.md). GitHub
[repeats it every day](https://github.com/mithileshofficial06/dudkey/actions/workflows/demo.yml)
on a clean computer.

The page is there to do it with your own hands: `npm run web`, or
[live](https://mithileshofficial06.github.io/dudkey/). If testnet does not answer, it offers the last run
we kept instead, and says so.

[![Room 101 after a break-in. The door is open and the pot in the window is empty. A slip of paper says what happened, what it means, and where the proof is. Below hang five keys: two of them worked.](docs/break-in.jpg)](https://mithileshofficial06.github.io/dudkey/)

|                                                  | On the page | `npm run demo` | From the command line |
| ------------------------------------------------ | ----------- | -------------- | --------------------- |
| Look at a real token                             | yes         |                | yes                   |
| Break into a token that was locked the usual way | yes         | yes            |                       |
| Seal a token                                     | yes         | yes            | yes                   |
| Put your own money on a token that is locked     | yes         | yes            | yes                   |
| Take a pot                                       | yes         | yes            | yes                   |
| Every attack we know                             |             | yes            |                       |
| Buy with a warranty, and get the money back      | yes         | yes            | yes                   |
| Sell with a warranty                             |             | yes            | yes                   |

### Your own token

[Every token has a page](https://mithileshofficial06.github.io/dudkey/token/). It shows what is
still open. It also makes tokens to try things on, and seals them. Whoever holds the keys of the
issuer signs once, in a wallet. The same from the command line:

```sh
npm run dudkey find CODE:ISSUER     # who can still make more, mainnet or testnet
npm run dudkey decide CODE:ISSUER   # yes or no, for whoever lists a token or lends against it
npm run dudkey new                  # a test token with leftovers, to try the rest on
npm run dudkey seal CODE:ISSUER     # lock it for good, with money behind it
npm run dudkey back CODE:ISSUER     # put your own money on one that is locked already
npm run dudkey pot CODE:ISSUER      # what was promised, by whom, for how long
npm run dudkey claim CODE:ISSUER    # take the pot, if you can show it false
npm run dudkey refund CODE:ISSUER   # send back what nobody won in time
npm run dudkey sell CODE:ISSUER     # sell some of it with a warranty
npm run dudkey buy NUMBER           # buy that, once we have looked at the token and its pot
npm run dudkey settle NUMBER        # pay out what stayed back, to whoever it belongs to
```

`seal` asks before it changes anything, and goes on where it stopped if it is interrupted.
`npm run dudkey` lists the options for scripts.

### Claim

`claim` looks for a proof that the promise is false, asks for your key if the proof needs one,
and sends it. On the token's page a wallet signs instead.

You know a way in that neither of them finds? Make units with it until the 199 largest holders
own more than was promised. Then nobody has to sign anything: the pot pays whoever lists them.

## What others can build on it

**Show it.** The badge of a token reads the ledger each time somebody looks at it. These three are
pictures from the last run:

![No key to SEALED found. Its issuer pays 100 XLM to whoever has one](docs/badge-sealed.svg)
![No key to BACKED found. Somebody pays 50 XLM to whoever has one](docs/badge-backed.svg)
![BYBOOK broke its promise. An old allowance still worked. The finder got 100 XLM](docs/badge-bybook.svg)

```html
<iframe src="https://mithileshofficial06.github.io/dudkey/badge/?CODE-ISSUER"></iframe>
```

**Ask for it.** In any page, or as JSON with `npm run --silent dudkey -- find CODE:ISSUER --json`:

```js
import { check } from 'https://mithileshofficial06.github.io/dudkey/dudkey.js';
const { version, network, verdict, complete, ways, backing } = await check('CODE-ISSUER');
```

| `verdict` | What it says                                                                       |
| --------- | ---------------------------------------------------------------------------------- |
| `sealed`  | We found no way to make more, and money of the issuer says the same                |
| `backed`  | We found no way, and money of somebody else says the same                          |
| `locked`  | We found no way. No money says so                                                  |
| `unsure`  | We found no way, but could not look everywhere. Then `complete` is false           |
| `leaking` | The issuer is locked, and more can be made all the same. `ways` says how           |
| `open`    | The issuer can make more                                                           |
| `broken`  | Somebody has taken a pot of the issuer with a proof, and it has not put up another |

`backing` has the money of the issuer, that of others, and the day until which all of it stays.
Amounts are whole numbers of the smallest unit, so 10,000,000 is one XLM. `version` goes up when
one of these words changes its meaning.

**Decide with it.** An exchange has a list of tokens and one question for each. `decide` answers
it with yes or no, and says why. This is what it said about AQUA on 25 December 2026:

```
$ npm run dudkey decide AQUA:GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA

  yes  No way to make more was found.
  yes  We could look everywhere.
  no   No money says so.
  no   New ones would sell for about 975,094 XLM right now, so a pot has to hold more.

No. This is about how many there are, not about what they are worth.
```

It ends with 0 for yes and with 2 for no, so a script can ask before it lists anything. `--pot 1000`
names a sum that is enough, `--days 90` how long it has to stay, and `--pot 0` asks about the lock
alone. AQUA passes that one. The rules are ours, in [one short file](src/decide.ts). Whoever thinks
that one of them is wrong can see which. The same in any page:

```js
import { decide } from 'https://mithileshofficial06.github.io/dudkey/dudkey.js';
const { yes, rules } = await decide('CODE-ISSUER', { days: 90 });
```

**Rely on it.** A contract needs [this file](artifacts/dudkey_pot.wasm) to know what a pot looks
like, and one call to know what it says:

```rust
mod pot {
    soroban_sdk::contractimport!(file = "dudkey_pot.wasm");
}
use pot::State;

let pot = pot::Client::new(&env, &pots).pot(&token, &number).unwrap();
assert!(pot.state == State::Open); // Nobody has shown the promise false,
assert!(pot.ends >= until);        // the money has to stay for as long as you need it,
assert!(pot.most <= most);         // it does not allow for more units than you know of,
assert!(pot.xlm >= enough);        // and there is enough of it.
```

[The warranty](contracts/warranty/src/lib.rs) does just that with the first three, in `good_pot`.
The last one it leaves to the buyer.

## What works and what does not

| What                                | How it stands                                                                                                                                        |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Seal, pot, claims, refund, warranty | Work on testnet, contracts `CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA` and `CDK2QT36BHU7CWP554D77P4GOVBVVY3W56EYQZNQJOC5UWUBTW5LWGLW` |
| Scanner, pages, badges              | Work for mainnet and testnet                                                                                                                         |
| Warranty on the page                | In the motel, from the purchase to the money back. To sell your own token with one, use the command line                                             |
| Signing with a wallet               | Tested with a stand-in that answers like [Varial](https://docs.varialwallet.com/), not yet with Varial itself                                        |
| Signing elsewhere                   | The page takes a transaction that one or several people have signed in other places                                                                  |
| Count of mainnet                    | Every Sunday, on GitHub. The page shows the latest one                                                                                               |
| Reset of testnet                    | The demo and the page put the contracts back when they need them                                                                                     |
| Audit                               | None. `seal` refuses mainnet until there is one                                                                                                      |
| Users                               | None yet                                                                                                                                             |

## Limits

- A pot does not stop a thief. Whoever can make one unit can make a billion, and take the pot
  too. The pot makes them show it, in public.
- A full pot is no proof. It says what a lie would cost, so it has to be
  [large enough](#how-large-a-pot-has-to-be), and to grow with the token. A team can also win its own
  pot. It gets its money back, and the pot says "broken" for good.
- A sealed token is not a good token. Anybody can make one with a well-known name. The badge says who
  made it, and on mainnet it warns if that name belongs to one of the 500 that most accounts know.
  Nothing here says what a token is worth.
- Anybody can open a pot, with any promise. So look at what it says, until when, and whose money
  it is. After its end it can still be won, until somebody sends the money back.
- The warranty pays for a promise that somebody has proved false in time, and only what stayed
  back. The seller takes a risk with it: somebody who has a key could buy first and break the pot
  afterwards. Before anybody sells with it for real money, a lawyer has to look at it.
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
| Mainnet tokens it has read        | The 1,000 best rated                                                      | The 100 best rated                              | 11                                                     | All 399,877 that somebody holds                             |

If more units have to come, use one of the first two. Dudkey is for the other case.

[Weakest Signer](https://github.com/RaceeyXo/weakest-signer) counts how many stolen keys it takes
to make more of a token, and a contract can ask it for the answer. That contract has to trust the
key of a scanner. With a pot, it trusts that nobody leaves money lying around.

**Money for whoever shows a statement false** is older than all of us. On Ethereum,
[OpenZeppelin's Bounty](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/v1.12.0/contracts/Bounty.sol)
paid for a broken contract. [Ante](https://github.com/antefinance/ante-community-tests) comes closest
to the pot. Since 2021 anybody can put money on a statement there, also on
[how many of a token there will be](https://github.com/antefinance/ante-community-tests/blob/main/contracts/examples/AnteWBTCSupplyTest.sol).
Its contracts ask the token for the number. On Stellar a contract cannot ask a classic token for
that, so the pot has somebody make one unit in front of it. This also shows a way in before
anybody has used it for more.

On Stellar, [Decoy](https://github.com/capinhoooo/decoy) pays whoever breaks a pool that is there
as bait, [Fusebell](https://github.com/taqume/fusebell) pays for proof that the code of a wallet was
hijacked, and [Lifeboat](https://github.com/dotandev/lifeboat) for a forged signature. We have not
found anybody who pays for proof that a real, classic token can still grow.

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
npm run test:page         # a browser goes through the page, needs Chrome and `npm run build:web`
npm run check             # types and formatting
cargo test                # both contracts, needs Rust
npm run build:contract    # needs the Stellar CLI
```

CI builds both contracts on every push and stops if the code on testnet is not exactly that. It also
sends three visitors through the page: one with a mouse, one with a finger on a phone, and one with a
keyboard and without 3D. Two more come on a bad line, one of whom cannot wait and the other goes on
without the motel. Every day another one goes through the published page on testnet, and then asks
the ledger whether it says the same.
Every week, machines play random histories against the contracts, plant mistakes in them to see
whether a test notices, and look for known bugs. Here is
[what was tried, and what came of it](SECURITY.md#what-was-tried).

## Where things are

| Where                                                          | What                                                               |
| -------------------------------------------------------------- | ------------------------------------------------------------------ |
| [contracts/pot](contracts/pot/src/lib.rs)                      | The pot, in Rust, with 28 tests                                    |
| [contracts/warranty](contracts/warranty/src/lib.rs)            | A contract that relies on it, with 24 tests                        |
| [fuzz](fuzz)                                                   | Random histories for both                                          |
| [src/find.ts](src/find.ts), [src/seal.ts](src/seal.ts)         | The scanner and the seal                                           |
| [src/attacks.ts](src/attacks.ts), [src/demo.ts](src/demo.ts)   | Every attack, and the run that tries them all                      |
| [src/market.ts](src/market.ts), [src/decide.ts](src/decide.ts) | What a thief could get, and yes or no about a token                |
| [src/cli.ts](src/cli.ts), [src/commands](src/commands)         | The command line                                                   |
| [web](web)                                                     | The page. It uses the same code in `src/`, and draws with three.js |
| [web/scene](web/scene)                                         | The motel, modelled and lit in Blender by script                   |
| [scripts/census.ts](scripts/census.ts)                         | The count of the whole ledger                                      |
| [test](test)                                                   | Tests that need no network                                         |
| [test/page](test/page/visit.test.ts)                           | The visitors that go through the page in a real browser            |

MIT licence. The typefaces are League Gothic and Routed Gothic, both under the SIL Open Font
License.
