# Security

Nobody has audited Dudkey. It runs on testnet, where money is worth nothing, and `seal` refuses
mainnet until somebody has. This page says what could go wrong, what we did about it, and what
nobody can do anything about.

If you find something, please [open an issue](https://github.com/mithileshofficial06/dudkey/issues).
No real money is in it, so nothing has to stay secret.

## Who could cheat whom

| Who                        | What they could try                                                                      | What comes of it                                                                                                                                                                                                                                                                                                        |
| -------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A team that lies           | Keeps a key, and promises that there is none                                             | Whoever finds a way to make one unit takes the money. A key that nobody finds stays a secret: a pot is no proof, it is a price                                                                                                                                                                                          |
| A team that lies           | Wins its own pot                                                                         | It has its money back, and the pot says "broken" for good                                                                                                                                                                                                                                                               |
| Anybody                    | Opens a pot with a promise that means little                                             | Everybody can read what it says, until when, and who has paid it. The page and the badge keep the issuer's money apart from that of others. The warranty refuses a pot that ends too soon or allows for more units than the buyer knows of                                                                              |
| Anybody                    | Seals a token with the name of a well-known one                                          | On mainnet the badge says that this is not the one with so many holders, and it is never the green one. `decide` says no. Both know the 500 names that most accounts hold, from the last count                                                                                                                          |
| Anybody                    | Sees a claim coming, and sends the same one faster                                       | Works for the proofs `admin` and `holders`, which show what everybody can see. For the other two somebody signs, and that signature also says who gets the money                                                                                                                                                        |
| Anybody                    | Offers something for sale in every ledger, so that what others offer does not go through | Slows them down for as long as somebody pays the fees. All sales get their numbers from one counter, so only one goes through of those that are offered in the same ledger. The others lose a fee, and the page says why they have to sign once more. Buying, paying out and winning need no new number                 |
| Somebody with a copied key | Makes a new way in while the team is cleaning up                                         | The seal turns every old key off first, in one transaction. What was added before that is found afterwards, and cleared out: allowances, offers and other keys. No money moves before the new key is alone. If the thief is faster every time, or has given the token's contract to somebody else, the seal stops there |
| Somebody with a copied key | Makes units for themselves right before the old keys go off                              | The seal counts before and after, and stops before any money moves if there are more than the open offers and allowances explain. Whoever goes on after that promises the new number, and is told it                                                                                                                    |
| Somebody with a copied key | Uses it after the seal, or something it signed earlier                                   | The network refuses, because the key counts for nothing any more. That would not change if a quantum computer could work out keys                                                                                                                                                                                       |
| Somebody with a copied key | Makes a billion units of a token that is not sealed, and sells them                      | A pot does not stop that. But new units are public, so anybody can count the holders and take the money. Whoever bought with [the warranty](contracts/warranty/src/lib.rs) then gets back what stayed there                                                                                                             |
| Somebody with a copied key | Sells new units in silence, because the pot is smaller than what they bring              | Works. `find` says how much the network's own markets would pay for them right now, and `decide` says no if the pots do not hold more                                                                                                                                                                                   |
| Somebody with a copied key | Buys with a warranty first, and breaks the pot afterwards                                | Works. It costs the seller what stayed there, and nothing else. So a seller answers for the lock, and decides how much that is                                                                                                                                                                                          |
| A seller                   | Takes the money that has to stay, or offers units twice                                  | Nobody can take it out before the end. The units lie with the contract from the first day                                                                                                                                                                                                                               |

## The money in a pot

- Nobody can take it out, and that includes us. The contract has no owner, no pause and no
  upgrade. So nobody can repair it either: a mistake in it stays.
- It talks to two contracts only, that of XLM and that of the token. Both are built into the
  network. It checks that before it takes any money, so nobody can bring a token of their own
  making.
- It writes down that a pot is over before it pays. No pot pays twice.
- After the end date anybody can send the money back, but only to the address that was named
  when the pot was opened. Until somebody does, claims still count.
- If a sum ever got too large, the call would stop and change nothing.
- The network puts away what nobody has used for about 180 days. A pot that lies longer is not
  lost: the next call
  [brings it back](https://developers.stellar.org/docs/learn/fundamentals/contract-development/storage/state-archival).

## The seal

- It is final. Nobody can undo it, not even us.
- The new key is made on your computer. Until the last step it lies in the folder `.dudkey/`,
  or in the storage of your browser. Somebody who reads it there in that minute owns the token.
  If it gets lost in that minute, nobody can finish the seal, and what was still open stays
  open.
- It stops before it has changed anything if the issuer still owns something that would be
  stuck, if the money could not go back, or if the promise is false already.
- An allowance from long ago may be missing on its list. It says so, and takes addresses to
  look at. If one was missed, whoever has it can take the pot.

## The page

- It is as honest as this repository. Whoever can push here can change it. If that is not good
  enough for you, read the code and use the command line.
- It never asks for a secret key. A wallet signs.
- It runs no code from elsewhere, and talks to nobody but this site and the public servers of
  the network. [The browser enforces that](web/vite.config.ts).
- Those servers could lie to the page about a token. They cannot lie to the contract, which
  sees the ledger itself.

## The network

- Since Protocol 27 an account can have others sign for it
  ([CAP-71](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0071-01.md)). That
  is for accounts that are contracts. An issuer is not one, and the demo tries it on every run.
- There is a draft that would let a contract sign for an issuer
  ([CAP-72](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0072.md)). The
  issuer would have to agree to that first, and a locked one cannot agree to anything.
- Testnet forgets everything a few times a year, our contracts too. The demo and the page then
  put them back when they need them, and go on with those. The address is a new one.

## The warranty

It relies on a pot, which takes about 15 lines (`good_pot`). It has no owner either, and nobody
can change it. What both sides should know:

- It pays when somebody has shown at the pot, in time, that more can be made. A key that somebody
  uses in silence pays nobody, until others count the holders.
- It does not say what the token is worth, and nobody gets more back than what stayed there.
- It belongs to whoever has bought, and does not move on with the units.
- The proof has to come before the warranty is over. When somebody asks for the money does not
  matter: the pot remembers the time of the proof.
- It is not an insurance, and we are not lawyers. Whoever wants to sell with it for real money has
  to ask one first.
- Counting the holders has room for 199 of them. If a token has many more, only a large number
  of new units can be shown that way.

## What was tried

| What                                                                                                  | How often                                                                                  | Result                                                                                                           |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| [Every way in that we know](src/attacks.ts), with real transactions                                   | [Every day](https://github.com/mithileshofficial06/dudkey/actions/workflows/demo.yml)      | 39 on a sealed token, and none works. [The last run we kept](evidence/testnet-run.md)                            |
| Tests of the contracts. The network's own code checks real signatures in them                         | Every change                                                                               | 28 for [the pot](contracts/pot/src/test.rs), 25 for [the warranty](contracts/warranty/src/test.rs)               |
| [Random histories](fuzz), in search of one that breaks a rule. The rules are checked after every move | [Every week](https://github.com/mithileshofficial06/dudkey/actions/workflows/security.yml) | None in the 23,983 of [25 December 2026](https://github.com/mithileshofficial06/dudkey/actions/runs/51814925335) |
| Mistakes that a machine puts into the contracts on purpose                                            | Every week                                                                                 | The tests notice all 113 that the compiler lets through                                                          |
| [Scout](https://github.com/CoinFabrik/scout-audit), a scanner for known mistakes                      | Every week                                                                                 | It points at 19 places. [Why none of them is one](.github/scanner.txt)                                           |
| Known bugs in the code of others                                                                      | Every week                                                                                 | None in the contracts. [Two in the simulator](.cargo/audit.toml) that only our tests use                         |
| Is this the code on testnet?                                                                          | Every change, and every day                                                                | Yes, byte for byte                                                                                               |

## What nobody has done

Somebody who did not write this has to read the contracts and try to break them. No machine
replaces that. Until then: no real money.
