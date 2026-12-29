# Dudkey

**"No more of this token will ever be made." Says who?**

With Dudkey the team behind a crypto token can put money on that sentence. Whoever shows a contract
that more can be made takes the money, and whoever has bought the token with a warranty gets most of
the price back. Nobody has to judge anything: the contracts look and pay. It runs on Stellar's test
network.

| Start here                                                                                                                                                                                                                                                                      |                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Watch the film](https://mithileshofficial06.github.io/dudkey/film.mp4), 2 minutes 22 seconds                                                                                                                                                                                   | The idea as a short story, then the real page on testnet and mainnet. Waiting is shortened there. With a narrator and captions                    |
| [See who got paid](https://mithileshofficial06.github.io/dudkey/payout/), ten seconds                                                                                                                                                                                           | A recorded run. Three buyers got 120 of their 150 XLM back, and 100 went to whoever had the proof                                                 |
| [Do it yourself](https://mithileshofficial06.github.io/dudkey/), five minutes                                                                                                                                                                                                   | Break into a token that was locked the usual way, then lock one for good. Live on testnet, no wallet                                              |
| [Look up any token](https://mithileshofficial06.github.io/dudkey/token/)                                                                                                                                                                                                        | Who can still make more of it, on mainnet and testnet                                                                                             |
| [Paste a whole list](https://mithileshofficial06.github.io/dudkey/list/)                                                                                                                                                                                                        | Which of your tokens can still grow, and the next time what has changed                                                                           |
| [One payout](https://mithileshofficial06.github.io/dudkey/receipt/?560cd6ece307a7c44c3d7ed2560d291bf1fd94e0b741b495a0eed772aa7cc62a), and [one refusal](https://mithileshofficial06.github.io/dudkey/receipt/?4d0481e812a4072ea2d4174bc8893f5bd38105b3ae9e8c62f344d0bcdb22cb35) | Receipts say in plain words who got how much from whom, and link to the ledger                                                                    |
| [The tokens in your wallet](https://mithileshofficial06.github.io/dudkey/wallet/)                                                                                                                                                                                               | 114 tokens that wallets call verified, looked at on mainnet. More can be made of 89. That was on 27 December, and the page has looked again since |
| `npm ci && npm run demo`                                                                                                                                                                                                                                                        | All of it from the command line, with every attack we know. [How to run](#how-to-run)                                                             |
| [Check it yourself](docs/check-it-yourself.md)                                                                                                                                                                                                                                  | One page of things to try, what should happen, and what is live, recorded or made up                                                              |

Not audited, not on mainnet, and nobody uses it yet. [What works and what does not](#what-works-and-what-does-not),
and [the limits](#limits).

[![CI](https://github.com/mithileshofficial06/dudkey/actions/workflows/ci.yml/badge.svg)](https://github.com/mithileshofficial06/dudkey/actions/workflows/ci.yml)
[![Demo](https://github.com/mithileshofficial06/dudkey/actions/workflows/demo.yml/badge.svg)](https://github.com/mithileshofficial06/dudkey/actions/workflows/demo.yml)
[![Security](https://github.com/mithileshofficial06/dudkey/actions/workflows/security.yml/badge.svg)](https://github.com/mithileshofficial06/dudkey/actions/workflows/security.yml)

[![The Dudkey motel after the rain. Letters on the wires say: No more will ever be made. Says who?](docs/motel.jpg)](https://mithileshofficial06.github.io/dudkey/)

**For whom.** Tools and platforms that make, lock or list tokens, and whoever buys there. Teams pay for
this promise today. [Bitbond](https://tokentool.bitbond.com/stellar/create-token/classic-asset/mainnet)
takes 5 dollars to lock an existing token, and writes: "The supply can never grow". At
[StellarMint](https://stellarmint.io/) a team can "lock the supply forever". Neither page says that
[an old offer or allowance](#what-a-lock-forgets) can still make more, or who pays if one does
(read on 26 December 2026).

**Of use today, on mainnet, for nothing.** Anybody can
[look up a token](https://mithileshofficial06.github.io/dudkey/token/), or paste
[a whole list](#a-whole-list) and hear the next time what has changed. A tool can show the answer with
[one line](#what-others-can-build-on-it). The pot and the warranty stay on testnet until somebody has
audited them.

**What is new.** One proof pays two kinds of people. Whoever has found the way in gets the pot, and
whoever has bought with a warranty gets most of the price back.
[Others](#what-was-there-before-and-when-to-take-that) look for such ways too. We have found nobody else
who pays for proof that a real token can still grow, and gives the buyers their money back for it.

**From this hackathon.** [Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit)
counts work since 14 December 2026. The first commit is from 24 December, 20:30 UTC, and
[all of them](https://github.com/mithileshofficial06/dudkey/commits/main) are here.

## In four parts

1. **Find** who can still make more of a token, on mainnet and testnet. If something may be missing,
   it says so.
2. **Seal** its issuer for good, even if somebody has copied a key.
3. **The pot** holds the reward for whoever has a proof. A team fills it as it locks its token. If
   the lock is an old one, anybody else can: an exchange, a lending pool, the holders.
4. **The warranty** sells such a token and keeps a part of the price back for a while. If somebody
   takes the pot in that time, that part goes back to the buyer. If nobody does, to the seller. It
   is the buyer's own money, and never comes out of the pot.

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
  and made 5 billion tokens. GALA had no lock that could fail, its minters were meant to make more. But
  it shows how long nobody notices an old key.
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

We read the whole mainnet ledger to see how common this is, 139 million records, on
25 December 2026 ([result](data/mainnet-census.json), [script](scripts/census.ts),
[the run on GitHub](https://github.com/mithileshofficial06/dudkey/actions/runs/51821596459)):

| On mainnet                     | Tokens that somebody holds                                                                       | With 100 holders or more |
| ------------------------------ | ------------------------------------------------------------------------------------------------ | ------------------------ |
| Their issuer is locked         | 120,047                                                                                          | 2,953                    |
| **and more can still be made** | **48**: 32 through an offer, 16 because their contract obeys another one, 0 through an allowance | 6                        |
| Their issuer was deleted       | 15,001                                                                                           | 3,155                    |

So leftovers are rare: 0.04 % of all locked tokens have one, and 0.2 % of those with a hundred holders
or more. An open way is not a theft, and some are there on purpose. An offer can be the original sale,
and BLND obeys Blend's own contract. But the holders cannot tell. The 48 tokens have 6,029 of them, if
somebody with two of these tokens counts twice. The largest token with an old offer has 2,498 of them, and
8.4 billion more of it are for sale. (The old allowance in our own runs is one that we make ourselves. On
mainnet none was left on that day.)

The page counts again every week, so it says a later day. What has changed lies in several files of the
ledger's archive until these are merged. That is why a later count can read fewer records, although
the ledger grows.

A check that looks only at the issuer would call all 48 locked. [This comparison](docs/comparison.md)
puts such checks next to Dudkey, on tokens for which we know the truth. It counts wrong answers, and
also where each of them cannot tell.

### What a promise is worth

Stellar has [a standard file](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0001.md)
in which a team can promise how many there will be. Nothing stands behind it. We compared these
files with the ledger, for all tokens with a hundred holders or more. They name 4,520 websites,
and 726 of these answered. 615 tokens of 309 issuers have such a promise, and of **303** there are more
already. Only 76 issuers have made those, and most of the tokens borrow names like XRP and USDT.
Their line looks like everybody else's.

Such a file can say that the number never changes, or that it is never passed. The ledger knows
neither. What it shows is whether anybody can still make more, and that is what a pot is about.

An open way does not have to break such a promise. One of the 48 tokens has one, of 88,888,888 at most.
Its issuer is locked and still sells what is left of them, and with every offer used up there would be
88,888,887.997108. So `find` says two numbers: how many there are, and how many there can be at most.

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
| `issuer`    | Somebody signs for the issuer, and one new unit arrives at an address | [with the master key](https://stellar.expert/explorer/testnet/tx/384246f753fcca0f9d170768a061764412f83e314eb316486d0ed81b8114caf3)                                                                                                                                       |
| `allowance` | Somebody spends from the issuer, and one new unit arrives             | [after the usual lock](https://stellar.expert/explorer/testnet/tx/6aeb238863cfe85e9b5c93e5d25f630dbfe9a503592d3a6abfe700fd1ea0bdc1)                                                                                                                                      |
| `admin`     | The token's contract names an admin other than the issuer             | [without any key](https://stellar.expert/explorer/testnet/tx/cecd4ba7b9c96600e64348f8a4df19af7da17be33bdcfe626948dd740dc79784)                                                                                                                                           |
| `holders`   | The balances of the listed holders add up to more than was promised   | [after the usual lock](https://stellar.expert/explorer/testnet/tx/2ba04bb7a9023a7f28969ab200fd04c2032b9e101d67569c0a2645d14523abd8), and [with 199 holders](https://stellar.expert/explorer/testnet/tx/1e151089e95d357f056376c21409fe23c916c2f764e0c2b71e4bb78d050934a5) |

If nobody can show one, the money goes back after the end date. The contract has no owner, no
upgrade and no pause.

It matters who has paid. The money of an issuer is its own word. The money of somebody else says
that they have looked too, and believe it. The page, the badge and `find` keep the two apart.

**The warranty** relies on a pot, no matter whose money is in it. In [the last run](evidence/testnet-run.md) three people bought
BYBOOK, a token that was locked the usual way. Each paid 50 XLM and had the units at once. 10 XLM
went to the seller, and 40 stayed with the contract. Then an old partner came with an allowance
and took the pot. That one proof was enough for all three: they got their 40 XLM back
([one](https://mithileshofficial06.github.io/dudkey/receipt/?560cd6ece307a7c44c3d7ed2560d291bf1fd94e0b741b495a0eed772aa7cc62a),
[two](https://mithileshofficial06.github.io/dudkey/receipt/?6ae63e8b2d9fac63b7fa85a073a1a874fcbbc52c5587603c07faacf5b4fb64b7),
[three](https://mithileshofficial06.github.io/dudkey/receipt/?c70314369dd76e99629a7c247d2bd10b13df479357e7a79c7f3426eed2836b2c)). The promise of
SEALED held, so there
[the seller got the rest](https://mithileshofficial06.github.io/dudkey/receipt/?3ae0d707b82ba59f5d837ef231034384c3bf99d73f2b05c18c4ad47ee253c5ba).

A proof counts for each sale that relies on that pot and still has time. We tried that with four
sales of another token and [one proof](https://mithileshofficial06.github.io/dudkey/receipt/?ca4ec7aaebfe75492195fe0fde7fddb061fcd9a991f4f0d0edc5498e8bf83130):

| The sale relied on       | It had     | The proof came   | The 40 XLM that were left went                                                                                                              |
| ------------------------ | ---------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| the pot of the proof     | 2 minutes  | too late         | [to the seller](https://mithileshofficial06.github.io/dudkey/receipt/?d2cfdacedae0108d3d717d59f6ab867bd32d2d1c964aee78f1e93d2f40be3856)     |
| the pot of the proof     | 9 minutes  | in time          | [back to the buyer](https://mithileshofficial06.github.io/dudkey/receipt/?7bbe4796335ac2cc00f6d1e27b723b38a9b54ea0409da39f74508a1ef43e8780) |
| the pot of the proof     | 12 minutes | in time          | [back to the buyer](https://mithileshofficial06.github.io/dudkey/receipt/?11cbb941c1bd793d325defe05c71f0be6409779ce8be00f39d771a32a4091839) |
| the pot of somebody else | 6 minutes  | to the other pot | [to the seller](https://mithileshofficial06.github.io/dudkey/receipt/?2047b56358edd235535b4f5327d431f50f9005c179f2512326a39ca0bcd87364)     |

Nobody had settled the first sale when the proof came. That money went to the seller all the same,
because the contract compares the two times. [The page](https://mithileshofficial06.github.io/dudkey/payout/)
draws it, and `node scripts/deadlines.ts` tries it again.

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

A thief can show the way in and take the pot, or say nothing and sell. So our rule is that a pot
has to hold more XLM than wait for sellers of the token: all that others offer for it on the markets
of the network itself, and all that lies in its pool with XLM. `find` adds that up at this moment.
On 25 December 2026 we did it for the 2,947 tokens with a hundred holders or more that are locked and
have no way left:

| A pot of    | holds more than waited for sellers of |
| ----------- | ------------------------------------- |
| 100 XLM     | 2,319 of them, 79 %                   |
| 1,000 XLM   | 2,733 of them, 93 %                   |
| 10,000 XLM  | 2,916 of them, 99 %                   |
| 100,000 XLM | 2,940 of them, all but 7              |

Most of them are hardly traded. AQUA is one of the seven. It took 975,097 XLM when we counted, and
1.2 million a quarter of an hour later, because somebody had placed one large order.

How long is such a sum right? On 26 December 2026 we added it up twelve times within three hours, for
the hundred of these tokens with the most holders ([what we saw](evidence/size-rule.json),
[how](scripts/size-rule.ts)). For 74 of them it never moved, and for 1 by more than a tenth. Since the
count of the day before it had for 3, and for AQUA by more than half. A pot of any size in the table
would have got the same answer each time, for each of the hundred. But for 13 of them a single order
was more than half of the sum, and whoever has placed it can take it back. So `decide` does not go by
the count. It adds the offers up again each time, and if it cannot, it says neither yes nor no.

This is a measure and no guarantee. Nobody could sell for exactly that much, and markets against
other tokens, exchanges that are made of contracts and those outside the ledger are not in it.
Whoever thinks of another sum names it with `--pot`.

## Who it is for

**A platform that sells new tokens for their teams** is the one we have in mind first. Somebody there
has to say yes or no each time a team promises a fixed number. They look at the lock anyway. With
Dudkey they ask one question, and know what to do with each answer:

- Nobody can make more, and enough money says so: sell it, with a warranty.
- Nobody can make more, but too little money says so: ask the team for the rest.
- Somebody can make more: turn it down.
- We could not look everywhere, or not at all, or its issuer has broken a promise before: send it to a
  person.

[This desk](https://mithileshofficial06.github.io/dudkey/example/) does just that. The exchange does not
exist, but its questions go to testnet each time. It is a page of its own that knows us only by the
address of `dudkey.js`. Its rules are [one function](examples/listing-desk/next-step.js), and
`node --test test/example.test.ts` tries each answer.

### An example with numbers

A team sells 10,000 tokens for 50 XLM. 40 of these wait for 30 days, and for a year there are 100 XLM
in a pot.

|                        | At once                      | Later                                                                         |
| ---------------------- | ---------------------------- | ----------------------------------------------------------------------------- |
| The buyer              | pays 50 XLM, gets the tokens | gets 40 XLM back if somebody had a proof in the 30 days, and keeps the tokens |
| The seller             | gets 10 XLM                  | gets the 40 XLM after 30 days if nobody had one                               |
| Whoever fills the pot  | puts 100 XLM into it         | gets them back after a year, unless somebody has won them                     |
| Whoever finds a way in |                              | gets the 100 XLM, whether anybody has bought or not                           |

So 80 % of the price can come back, and 10 XLM never do. The seller waits 30 days for most of the
money, and nobody does that for nothing. It pays only if more people buy, and **we do not know whether
they do**. A platform could find out: show the same token with a warranty to one half of its
visitors and without one to the other, then count who buys and for how much. Until somebody has done
that, we promise nothing.

### Who else

**Tools that lock a token for its team.** They sell the promise, and their customers could show that it
holds. 52 tokens with a hundred holders or more have their page at StellarMint. All 52 are locked, and
we found no way to make more of any of them. Whoever buys one has to take somebody's word for it. One
line on each page would show it, today and on mainnet. And before a tool turns a key off, `check`
names every offer and allowance that would stay. [A look at all 52](#a-whole-list) takes a minute.

**Whoever relies on somebody else's token**: a pool that lends against it, an app that shows it.
Whoever proves them wrong gets paid for it. 2,953 tokens with a hundred holders or more have a locked
issuer. Of 2,947 nobody can make more, as far as the ledger shows. A pot can stand behind each of
these, and nobody has to ask its team.

**Teams that are about to lock theirs.** The seal does it in the right order, and leaves their own
money behind. 436 tokens with a hundred holders or more promise an end while their issuer can go
on. There are more already of 300 of them, which 73 issuers have made. The other 136, of 95
issuers, have kept their word so far and could still be sealed.

**Whoever holds one.** They see who has promised what, how much money says so, and whether
somebody has shown it false.

These are the people we have in mind. Nobody uses it yet. And until somebody has audited it, the
pots are on testnet, where money is worth nothing.

### The tokens in a wallet

**A wallet calls a token verified if it is on a list. Whether more of it can be made is not on the
list.** A new Varial wallet starts with
[four of them](https://github.com/stellar/freighter/blob/5a67fd84b55d79dbef43d8d4649eca59b5a9fd0a/%40shared/constants/soroban/asset-list.ts),
those of Stellar, Soroswap, StellarExpert and LOBSTR. On 27 December 2026 we looked at
[all 114 classic tokens](data/lists.json) on these lists:

|                                                                   | Tokens |
| ----------------------------------------------------------------- | ------ |
| Their issuer has a key                                            | 83     |
| Their issuer is locked, and a contract can make more all the same | 6      |
| We found no way to make more                                      | 25     |

[The page](https://mithileshofficial06.github.io/dudkey/wallet/) reads the lists again whenever we publish it, so its numbers can be a little different.

Most of the 89 are no fault. A dollar has to grow with the money in the bank. But whoever holds one
cannot see which kind it is. The four lists have 217 entries, and one of them has a note. The
standard has a field for such notes, and [one command](#for-a-wallet-or-a-list) fills it.

### Does anybody pay to be believed?

On Stellar, teams can buy a lock for 5 dollars ([above](#dudkey)). On other chains they lock up the money
that trades against their token. On 27 December 2026 29 services for that held 177 million dollars
([DefiLlama](https://api.llama.fi/protocols), category Token Locker), and none of them was on Stellar.
That is another promise: it says that the market stays, and not that the number does. It shows that
teams pay for a lock that buyers can check. **Whether they also put money behind it, nobody has shown.**

### From here to the first user

1. **Whoever shows or locks tokens, now.** This part needs no audit, because it only reads. A tool like
   StellarMint needs one line on the page of each token. The four lists need one command. Varial would
   also have to show the note, which it does not do today.
2. **An audit.** The [Audit Bank](https://stellar.gitbook.io/scf-handbook/supporting-programs/audit-bank/official-rules)
   of the Stellar Community Fund pays for one if the fund has backed a project before. The team adds
   5 %, and gets that back if it repairs what matters within 20 business days. So the way goes through a
   grant. The two contracts are small: 382 and 334 lines without their tests.
3. **The teams that have kept their word.** That is the 136 tokens of 95 issuers above. Their names are
   in [the count](data/mainnet-census.json).
4. **One platform** that shows the same token with a warranty and without one, and counts who buys.

**What would show that we are wrong:** if no tool and no list wants to show the answer, if none of the first
twenty teams that we ask puts its own money on its promise, or if a warranty does not sell more. Then
Dudkey is a good scanner, and not a market.

## How to run

All you need is Node 22.18 or newer. CI tries 22.18, 24 and 26. The run makes its own accounts and gets
test XLM for them.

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
key, and three with a key that a thief adds in the middle of the seal. A fourth token, BACKED, was
locked before it had a pot. There an exchange puts 50 XLM of its own on it, and that is enough for a warranty. The run stops with an error if any answer is not the expected one.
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
| Look at many, and hear what has changed since    | yes         |                | yes                   |
| Break into a token that was locked the usual way | yes         | yes            |                       |
| Seal a token                                     | yes         | yes            | yes                   |
| Put your own money on a token that is locked     | yes         | yes            | yes                   |
| Take a pot                                       | yes         | yes            | yes                   |
| Every attack we know                             |             | yes            |                       |
| Buy with a warranty, and get the money back      | yes         | yes            | yes                   |
| Sell with a warranty                             | yes         | yes            | yes                   |
| See who got how much in a transaction            | yes         |                | yes                   |

### Your own token

[Every token has a page](https://mithileshofficial06.github.io/dudkey/token/). It shows what is
still open. It also makes tokens to try things on, and seals them. Whoever holds the keys of the
issuer signs once, in a wallet. The same from the command line:

```sh
npm run dudkey find CODE:ISSUER     # who can still make more, mainnet or testnet
npm run dudkey decide CODE:ISSUER   # yes or no, for whoever lists a token or lends against it
npm run dudkey watch FILE           # the same for a whole list, and what has changed since
npm run dudkey notes ADDRESS        # what to write next to each token of a list for wallets
npm run dudkey new                  # a test token with leftovers, to try the rest on
npm run dudkey seal CODE:ISSUER     # lock it for good, with money behind it
npm run dudkey back CODE:ISSUER     # put your own money on one that is locked already
npm run dudkey pot CODE:ISSUER      # what was promised, by whom, for how long
npm run dudkey claim CODE:ISSUER    # take the pot, if you can show it false
npm run dudkey refund CODE:ISSUER   # send back what nobody won in time
npm run dudkey sell CODE:ISSUER     # sell some of it with a warranty
npm run dudkey buy NUMBER           # buy that, once we have looked at the token and its pot
npm run dudkey settle NUMBER        # pay out what stayed back, to whoever it belongs to
npm run dudkey receipt TRANSACTION  # who got how much from whom in it, and why
```

`seal` asks before it changes anything, and goes on where it stopped if it is interrupted.
`npm run dudkey` lists the options for scripts.

### A whole list

[Paste it](https://mithileshofficial06.github.io/dudkey/list/) the way your spreadsheet has it. What can
still grow comes first, and the page names the way. Your list stays in your browser. When you come
back, the page says what has changed: a new way, more tokens than there should be, less money behind a
promise, or one that somebody has shown false. On a server a file does the same, with one
`CODE:ISSUER` in each line:

```
$ npm run dudkey watch tokens.txt

Nothing has changed since the last look.

3 of 4 can still grow.

  no   BLND          The contract CCOQ...RGRR may make more.
  no   NLT           An open offer makes 8,430,418,794.4736658 more for 1 SDEXEX each.
  no   USDC          4 signers still count for the issuer, and any 2 of them together can make more. The contract CCPL...4D5W may make more. There is one more way. An allowance from before ledger 66,100,090 may still be alive.
  yes  AQUA          No way to make more was found. We looked everywhere.
```

It ends with 0 if all is as it was, with 2 if there is something that you should see, and with 1 if it
could not read one of them. So a server can look every morning, and write to you only if it has to:

```sh
npm run --silent dudkey watch tokens.txt > news.txt || cat news.txt | mail -s "Look at this" you@example.org
```

With `--pot 100 --days 30` it asks for money as well, and writes to you on the first morning on which a pot
has fewer than 30 days left.

On 26 December 2026 it took 68 seconds for the 52 tokens of StellarMint. Nobody can make more of any of
them. Three have the name of a token with more holders, and it says so.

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
const { version, network, verdict, complete, ways, limit, backing } = await check('CODE-ISSUER');
```

| `verdict` | What it says                                                                       |
| --------- | ---------------------------------------------------------------------------------- |
| `sealed`  | We found no way to make more, and money of the issuer says the same                |
| `backed`  | We found no way, and money of somebody else says the same                          |
| `locked`  | We found no way. No money that counts today says the same                          |
| `unsure`  | We found no way, but could not look everywhere. Then `complete` is false           |
| `leaking` | The issuer is locked, and more can be made all the same. `ways` says how           |
| `open`    | The issuer can make more                                                           |
| `broken`  | Somebody has taken a pot of the issuer with a proof, and it has not put up another |

`limit` says how many there can be at most, with every open offer and allowance used up. It is missing
if somebody can make as many as they like, or if we could not look everywhere.

`backing` has the money of the issuer, that of others, and the day until which all of it stays.
Money counts as long as it has to stay, and if its promise allows for at least as many as there
are. `pots` has all of it, also what was won or went back. `potContract` says whether there can be any:
it is `not here` on mainnet, and `wiped` after a reset of testnet. `version` goes up when one of these
words changes its meaning.

Not all of this can be read from one ledger, but nothing in it is older than `time`, when the network
closed its newest one. The issuer is from `ledger`. Its offers and allowances, the supply, the pots and
the offers of others are from that one or a newer one, and a server that lags behind is asked again.
Only what the last count knows is as old as `counted`. `decide` gives no answer if the newest ledger is
more than ten minutes old.

Amounts are whole numbers of the smallest unit in code, and decimal text in JSON:

```js
import { toJson, toUnits } from 'https://mithileshofficial06.github.io/dudkey/dudkey.js';
toUnits('1000'); // 10000000000n
toJson({ xlm: 10000000000n }); // {"xlm": "1000"}
```

### For a wallet or a list

**Take the file.** It has all tokens of the four lists above, with a sentence about each. Any page may
load it, and it is made anew at least once a week:

```js
const file = 'https://mithileshofficial06.github.io/dudkey/lists.json';
const { readAt, tokens } = await (await fetch(file)).json();
const note = tokens.find(({ token }) => token === 'CODE:ISSUER')?.note;
// We found no way to make more. Dudkey, 26 Dec 2026
```

Whoever takes the file trusts us. `check` above reads the ledger itself, in about a second for a token,
and knows every other token too.

**Keep your own list.** Wallets share lists in one form
([SEP-42](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0042.md)), and each token
has a field `comment` for "alerts, messages, or other additional information". This writes the answer
there and leaves the rest as it is:

```sh
npm run --silent dudkey -- notes https://lobstr.co/api/v1/sep/assets/curated.json --json > with-notes.json
```

What the list says itself stays in front, and is never cut short. A token without an answer gets no
note, and the command ends with 1. Without `--json` it prints a table. `notes` also takes a file.

**Take the final ones.** [final.json](https://mithileshofficial06.github.io/dudkey/final.json) is a list
in the same form, with those tokens of the four lists of which we found no way to make more. A test
holds it against [the official schema](test/recorded/sep-0042.schema.json). It has no other tokens,
because a wallet calls everything on a list verified, and some locked tokens borrow the name of a
well-known one.

### For a platform

**Decide with it.** An exchange has a list of tokens and one question for each. `decide` answers
it with yes or no, and says why. This is what it said about AQUA on 27 December 2026:

```
$ npm run dudkey decide AQUA:GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA

Asked for: more XLM in pots than new ones would sell for, for 30 days,
on a promise of at most 100,924,562,737 AQUA. Rules 4.

  yes  No way to make more was found.
  yes  We looked everywhere.
  no   Nobody can put money on it yet. The contract for that is on testnet only.
  no   Whoever made more could sell it for up to 920,688 XLM on the network's own markets right now, so a pot has to hold more.

No. This is about how many there are, not about what they are worth.
```

It ends with 0 for yes and with 2 for no, so a script can ask before it lists anything. `--pot 1000`
names a sum that is enough, `--days 90` how long it has to stay, and `--pot 0` asks about the lock
alone. AQUA passes that one. `--most 88888888` allows for so many: then a locked issuer may still sell
the rest, as long as its offers end there. It is always a no if there are more already than that, or than
its website has promised, if somebody has won a pot of the issuer and no other money stands behind it, or if
a better known token has the same name. The rules are ours, in [one short file](src/decide.ts). Whoever
thinks that one of them is wrong can see which. The same in any page:

```js
import { decide, toUnits } from 'https://mithileshofficial06.github.io/dudkey/dudkey.js';
const { yes, rules, asked, money, pots } = await decide('CODE-ISSUER', {
  days: 90, // 30 if you do not say
  xlm: toUnits('1000'), // or leave it out, for more than new ones would sell for
});
```

TypeScript knows all of these words with
[one file](https://mithileshofficial06.github.io/dudkey/dudkey.d.ts) next to your code. Its first lines say how, and
[a test](test/library.test.ts) holds it to what the code does.

A promise that allows for far more tokens than there are does not count, and neither does money that
can leave too early. Both stay visible: `pots` says of each one what speaks against it, and `money` has
what is `deposited`, what of it counts today, and what is `eligible` for what you asked. A seller,
a buyer, the badge and the page all ask [the same few lines](src/money.ts), and
[these cases](test/money.test.ts) hold them together.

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

| What                                | How it stands                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Seal, pot, claims, refund, warranty | Work on testnet, [the pot](https://stellar.expert/explorer/testnet/contract/CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA) is `CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA` and [the warranty](https://stellar.expert/explorer/testnet/contract/CDK2QT36BHU7CWP554D77P4GOVBVVY3W56EYQZNQJOC5UWUBTW5LWGLW) is `CDK2QT36BHU7CWP554D77P4GOVBVVY3W56EYQZNQJOC5UWUBTW5LWGLW` |
| Scanner, lists, pages, badges       | Work for mainnet and testnet                                                                                                                                                                                                                                                                                                                                                                    |
| Notes for the lists of wallets      | Work for mainnet. We have not asked anybody yet whether they take them                                                                                                                                                                                                                                                                                                                          |
| Warranty on the page                | From the offer to the payout. A sale has a link, and whoever opens it can buy, see how it stands, and have it paid out                                                                                                                                                                                                                                                                          |
| Signing with a wallet               | Locking, backing, buying, putting up for sale and winning a pot: [done by hand](#signed-by-hand) with Varial                                                                                                                                                                                                                                                                                    |
| Signing elsewhere                   | The page takes a transaction that one or several people have signed in other places                                                                                                                                                                                                                                                                                                             |
| Count of mainnet                    | Every Sunday, on GitHub. The page shows the latest one                                                                                                                                                                                                                                                                                                                                          |
| Reset of testnet                    | The demo and the page put the contracts back when they need them                                                                                                                                                                                                                                                                                                                                |
| Audit                               | None. `seal` refuses mainnet until there is one                                                                                                                                                                                                                                                                                                                                                 |
| Users                               | None yet                                                                                                                                                                                                                                                                                                                                                                                        |

### Signed by hand

On 26 December 2026 we went through the page with two [Varial](https://docs.varialwallet.com/) wallets of our own,
and on 27 December one of them won a pot. All ten transactions went through. [A script](scripts/wallets.ts)
has read them back from the network and checked the signatures, see
[what it found](evidence/wallets.json). The times are in UTC.

| What we did                                       | One wallet                                                                                                                                                                                                                                 | The other one                                                                                                                                                                                                                              |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Lock a token                                      | [16:39](https://stellar.expert/explorer/testnet/tx/99444effa17361c6fb1464e8804014ed32dc2f8631825da7303a24eef9a24269)                                                                                                                       | [17:04](https://stellar.expert/explorer/testnet/tx/d5be4c2c36ea5a3b7f248f7a51b8f3ea1fe2a7d901b773cc83fe197b0d04c043)                                                                                                                       |
| Put 10 XLM behind it                              | [16:42](https://stellar.expert/explorer/testnet/tx/a7552ab111d2393bd73e542f12ce1eec14641873241ac87f72cfd7eed27dfa40), [16:52](https://stellar.expert/explorer/testnet/tx/037e35bdcb8f0c96e56bffd782e90f2d8240547513aea95c304bd4d6ed9b9cca) | [17:07](https://stellar.expert/explorer/testnet/tx/8aab5a09b4d7efe7091847e96d99ad10db9e5acfeeb6c5ef4854edee11c1071b)                                                                                                                       |
| Buy some with a warranty                          | [16:47](https://stellar.expert/explorer/testnet/tx/263d8b6965ff46a5be7677618f9af165b41fb728f9e05d1757c94e934cc0475e)                                                                                                                       | [17:11](https://stellar.expert/explorer/testnet/tx/22b85ab993c1fb52af46af7e7def36da2698dfa30c0923c0ff76651978da5d3f)                                                                                                                       |
| Put some up for sale, and take them back          |                                                                                                                                                                                                                                            | [17:30](https://stellar.expert/explorer/testnet/tx/d3be8af4f296cac221cab06a5719426ec618ed053dec2e52d75a368c04aba036), [17:57](https://stellar.expert/explorer/testnet/tx/2425977dadbac95df212c83e61113b32b31178867857f41b8097b2658c1f8346) |
| Win a pot, with an allowance from before the lock | [10:59 on the next day](https://stellar.expert/explorer/testnet/tx/a421eb7efaf540480d4509f366257fa4941fae260b82a79502b566f9a13e2db9)                                                                                                       |                                                                                                                                                                                                                                            |

### Tried by others

Whoever tries it can [write down what they found](https://github.com/mithileshofficial06/dudkey/issues/new/choose), good or bad. Three people
outside the team have done that so far, all on 28 December 2026:

- [MariaSherlin-A](https://github.com/mithileshofficial06/dudkey/issues/5), a friend of the author, went through all seven steps, was not blocked
  anywhere, and looked up a real token: "It is easy to try, with no wallet and no money, and you can look up
  real tokens."
- [jefrinmsa](https://github.com/mithileshofficial06/dudkey/issues/4) could not follow the film that was on the page then. Nobody spoke
  in it, and it showed too many details. So there is another one now, which tells the idea first, with a narrator.
- [nasa777-debug](https://github.com/mithileshofficial06/dudkey/issues/6) used Firefox, where nothing broke, and would use it. But asked what
  Dudkey does, they wrote about rooms with vacancies, as if it were a real motel. So the first
  sentence on the page now says that it is none, and what the rooms stand for.

[One more entry](https://github.com/mithileshofficial06/dudkey/issues/3) does not count: ChatGPT did that test for one of us, and it says so. All
of this shows that the page can be used. It does not show that somebody needs it.

## Limits

- A pot does not stop a thief. Whoever can make one unit can make a billion, and take the pot
  too. The pot makes them show it, in public.
- A full pot is no proof. It says what others can win, so it has to be
  [large enough](#how-large-a-pot-has-to-be), and to grow with the token. It does not say what a lie
  costs the team, because a team can also win its own pot. It gets its money back. But the pot says
  "broken" for good, and whoever bought with a warranty can take back the part that was held.
- A sealed token is not a good token. Anybody can make one with a well-known name. The badge says who
  made it. It warns if the name is XLM, and on mainnet also if it belongs to one of the 500 tokens that
  most accounts know. Nothing here says what a token is worth.
- Anybody can open a pot, with any promise. So look at what it says, until when, and whose money
  it is. After its end it can still be won, until somebody sends the money back.
- The warranty pays for a promise that somebody has proved false in time, and only what stayed
  back. The seller takes a risk with it: somebody who has a key could buy first and break the pot
  afterwards. Before anybody sells with it for real money, a lawyer has to look at it.
- All sales with a warranty get their numbers from one counter. If several are offered in the same
  five seconds, one goes through. The others pay a fee and have to be signed once more. A busy market
  needs a contract that counts for each seller.
- One claim has room for 199 holders. If a token has many more, the proof `holders` only shows a
  large excess. It cannot add up what lies in the network's own pools and claimable balances.
- `seal` locks an account, and with it every token of that account. It says which ones.
- The network keeps no list of allowances. `find` sees those of the last week, and those that
  the last count found on mainnet. If an older one could be missing, it says that.
- The public count of a token leaves out what a contract owns once nobody has touched it for
  months. Where this can be, `seal` asks the team for the number.

[SECURITY.md](SECURITY.md) says who could cheat whom, and what we did about it.

## What was there before, and when to take that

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
sends three visitors through the page: one with a mouse, one with a finger on a phone, and one with
a keyboard and without 3D. Two look at who got paid and open the receipts. Two more come on a bad line,
one of whom cannot wait and the other goes on without the motel. Another two go back, or load the page
again halfway, and for one the graphics card forgets the motel. Every day somebody goes through the
published page on testnet, and somebody else signs with a wallet: they lock a token, put money on it,
sell, buy and win a pot. While they still look at one of these, we let another seller be faster, and the
page has to say why it asks once more. A third one loses the page after each step of a lock, and has to
find what is done without paying twice. Then we ask the ledger whether it says the same as the page.
Every week, machines play random histories against the contracts, plant mistakes in them to see
whether a test notices, and look for known bugs. Here is
[what was tried, and what came of it](SECURITY.md#what-was-tried).

## Where things are

[CONTRIBUTING.md](CONTRIBUTING.md) says how to set it up, where to start, and what to leave alone.

| Where                                                          | What                                                                                                   |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| [contracts/pot](contracts/pot/src/lib.rs)                      | The pot, in Rust, with 28 tests                                                                        |
| [contracts/warranty](contracts/warranty/src/lib.rs)            | A contract that relies on it, with 25 tests                                                            |
| [fuzz](fuzz)                                                   | Random histories for both                                                                              |
| [src/find.ts](src/find.ts), [src/seal.ts](src/seal.ts)         | The scanner and the seal                                                                               |
| [src/attacks.ts](src/attacks.ts), [src/demo.ts](src/demo.ts)   | Every attack, and the run that tries them all                                                          |
| [src/market.ts](src/market.ts), [src/decide.ts](src/decide.ts) | What a thief could get, and yes or no about a token                                                    |
| [src/money.ts](src/money.ts)                                   | Which money behind a token counts, for everybody who asks                                              |
| [src/receipt.ts](src/receipt.ts), [src/story.ts](src/story.ts) | Who got how much, and how a sale stands                                                                |
| [src/cli.ts](src/cli.ts), [src/commands](src/commands)         | The command line                                                                                       |
| [web](web)                                                     | The page. It uses the same code in `src/`, and draws with three.js                                     |
| [web/scene](web/scene)                                         | The motel, modelled and lit in Blender by script                                                       |
| [scripts/census.ts](scripts/census.ts)                         | The count of the whole ledger                                                                          |
| [src/watch.ts](src/watch.ts), [src/lists.ts](src/lists.ts)     | Many tokens at once: your own list, and those that wallets share                                       |
| [examples](examples/listing-desk)                              | A site of somebody else that uses `dudkey.js`                                                          |
| [evidence](evidence)                                           | The last run that we kept, with a receipt for each transaction                                         |
| [test](test)                                                   | Tests that need no network                                                                             |
| [test/page](test/page/visit.test.ts)                           | The visitors that go through the page in a real browser, [one with a wallet](test/page/wallet.test.ts) |

MIT licence. The typefaces are League Gothic and Routed Gothic, both under the SIL Open Font
License. In the second one we have drawn the 0 and the 1 again, so that nobody takes them for an O
and an I.

The animation, tune and noises of [the film](https://mithileshofficial06.github.io/dudkey/film.mp4) are our own. Its narrator is a computer voice,
[Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0), and its bass and guitar are played with samples by
Karoryfer (CC0).
