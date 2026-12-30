# Working on Dudkey

Whoever finds another way to make more of a locked token helps most.
[An issue](https://github.com/mithileshofficial06/dudkey/issues) is enough for that, with a transaction or a test
that shows it. If you want to change something larger, please say so there before you write much of it.
If you have only tried it, [this form](https://github.com/mithileshofficial06/dudkey/issues/new?template=tried-it.yml)
takes two minutes.

## Set it up

You need Node 22.18 or newer. For the contracts you also need Rust 1.100.1 with the target
`wasm32v1-none`, and [the Stellar CLI](https://github.com/stellar/stellar-cli) 30.1.0 to build them.

```sh
npm ci
npm test         # a minute or two, without a network
npm run check    # types and formatting. `npm run format` repairs the formatting
npm run web      # the page, on http://localhost:5199
npm run demo     # everything on testnet, about five minutes
```

## Where to start

| You want to                          | Look at                                                                                                                         | What holds it together                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Try another way in                   | [src/attacks.ts](src/attacks.ts) plays it, and [src/find.ts](src/find.ts) has to see it                                         | `npm run demo`, [test/find.test.ts](test/find.test.ts) |
| Change which money counts            | [src/money.ts](src/money.ts), and nowhere else                                                                                  | [test/money.test.ts](test/money.test.ts)               |
| Change when `decide` says yes        | [src/decide.ts](src/decide.ts). `RULES` goes up with it                                                                         | [test/decide.test.ts](test/decide.test.ts)             |
| Change what counts as news in a list | [src/watch.ts](src/watch.ts), for the page and the command line                                                                 | [test/watch.test.ts](test/watch.test.ts)               |
| Ask Dudkey from a site of your own   | [examples/listing-desk](examples/listing-desk), and [the types](web/public/dudkey.d.ts)                                         | [test/library.test.ts](test/library.test.ts)           |
| Change words on the page             | [web/src/steps.ts](web/src/steps.ts) has the seven steps, [web/src/words.ts](web/src/words.ts) explains each word that needs it | `npm run build:web && npm run test:page`               |

## What to leave alone

- **The contracts.** They have no owner and no upgrade, and CI compares what is on testnet with this
  source, byte for byte. So any change to `contracts/*/src/lib.rs` that ends up in the code means a
  new contract at a new address. More tests are always welcome.
- **`data/` and `evidence/`.** Only scripts write there. The counts in the README and in docs/details.md come from these two
  folders, and [test/claims.test.ts](test/claims.test.ts) compares them.
- **Keys.** They are made while the code runs. None belongs in a commit, not even one of testnet.

Small commits are easier to read. Their titles say in one sentence what is different now.
