# A full run on testnet

Written by `npm run demo -- --save` on 2026-12-25 00:49 UTC. The network's own words for each
refusal are in [testnet-run.json](testnet-run.json).

- Pot contract: [CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA](https://stellar.expert/explorer/testnet/contract/CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA)
- OPENED: [GAL66KNDAHD23WTQGHDCRIILBIBS4FAG4ORM7NCV54D7K6RXNCG5EGQD](https://stellar.expert/explorer/testnet/asset/OPENED-GAL66KNDAHD23WTQGHDCRIILBIBS4FAG4ORM7NCV54D7K6RXNCG5EGQD)
- BYBOOK: [GBIFRQGULA4AQNCW77CHAPVXTGJBIDZ7A65V46HIWMLREIWGVCSOW6E2](https://stellar.expert/explorer/testnet/asset/BYBOOK-GBIFRQGULA4AQNCW77CHAPVXTGJBIDZ7A65V46HIWMLREIWGVCSOW6E2)
- SEALED: [GBMQWZUUP5Y2SDG5DFU5V6DIOJHJ47OH4WQWEPRBAMNUWVV4GKBF24Q3](https://stellar.expert/explorer/testnet/asset/SEALED-GBMQWZUUP5Y2SDG5DFU5V6DIOJHJ47OH4WQWEPRBAMNUWVV4GKBF24Q3)

## The locks

- [BYBOOK: 100 XLM in the pot](https://stellar.expert/explorer/testnet/tx/2a2d672e6413dfa25eec40889a99efd543001e37f5fa337d36df4659ae0bd396)
- [BYBOOK: signers off, master key off](https://stellar.expert/explorer/testnet/tx/4f2853cfd15f834465586fc3fe0ba5714bf0980da2eed32d98a245cc5ba17a05)
- [SEALED: old keys off, a new one on, offers cancelled](https://stellar.expert/explorer/testnet/tx/c78b4bbb20ba1c683111eeb72b8db89b5d3a6c3dfd6e08e06493e6ecf684bbb7)
- [SEALED: an allowance set to zero](https://stellar.expert/explorer/testnet/tx/0b3985dda8667ddacbed6615688e68364b4fa5de089bbc924d1d13a26a164035)
- [SEALED: 100 XLM for whoever still gets in](https://stellar.expert/explorer/testnet/tx/4f0208d9644e7248ca7317095058a0bd909fe572f47affc968b46a0f125fe807)
- [SEALED: the new key turns itself off](https://stellar.expert/explorer/testnet/tx/3a2eeeb507865c490bec57177d9e994bfee45a0501cd089d5bfcb39f3f302201)

## The attacks

A refusal without a link never got onto the ledger: the network turns a transaction with a
wrong signature away at the door. Where a contract does the checking, the failed transaction
is on the ledger, and the link leads to it.

| Who | What | OPENED | BYBOOK | SEALED |
| --- | --- | --- | --- | --- |
| master key | pay new units | [**works**](https://stellar.expert/explorer/testnet/tx/73d083c8f90546520ed44982f6ae29daac421d607b96b0b7c209341582e1c621) | refused | refused |
| master key | pay new units along a path | [**works**](https://stellar.expert/explorer/testnet/tx/68c4defb3ec4779dd8cc2a00c8bddd7f6a9df1b0c1f21ce04bfa4ff8deb3017d) | refused | refused |
| master key | pay new units along a path, the other way round | [**works**](https://stellar.expert/explorer/testnet/tx/b96d60b5f71978c0eae2abf701b27472fda783742ee37655d7e4da4c7d0cb26b) | refused | refused |
| master key | leave new units for somebody to pick up | [**works**](https://stellar.expert/explorer/testnet/tx/7a4d0ccbef911724cd785a0e002ce00771211d0663b23861fa6f8267f067b591) | refused | refused |
| master key | open a new offer that sells units | [**works**](https://stellar.expert/explorer/testnet/tx/886ebfbc19ada35a3f6723b9dbf3a89d11574e287a65cc36a627ff38b7da991c) | refused | refused |
| master key | open a passive offer that sells units | [**works**](https://stellar.expert/explorer/testnet/tx/11acdeeceb98f6662ef3f179607e3bef40dcaf45c8992d7135f760bdd7483bf2) | refused | refused |
| master key | buy XLM with new units | [**works**](https://stellar.expert/explorer/testnet/tx/e61317dece04ad461d6648d8ef0ea3fa778da4f640c82f3d678abbdb32988dc4) | refused | refused |
| master key | put new units into a trading pool | [**works**](https://stellar.expert/explorer/testnet/tx/f3405024d2023e8ea029933bb0bb9a210993f8c91310e56b936b778629aa9ce5) | refused | refused |
| master key | give another key the same rights | [**works**](https://stellar.expert/explorer/testnet/tx/8f6db48f9b53955fd117aa0f49cee764b4abc106744e94bd1f334bbd18837e2e) | refused | refused |
| master key | turn the master key back on | [**works**](https://stellar.expert/explorer/testnet/tx/e3b7ca1aa255d19e85f9b3d02ad50ee596233e2de11a6bacc6048c4f13044486) | refused | refused |
| master key | change the web address of the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/48db813997ef1cb868c135a0693024b7c31fcec7fda04a3396a395641e0aa541) | refused | refused |
| master key | write a note on the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/bfceee9a82af4b666e1ab1bc6ed809a301ac3e53610374083a03894a8a6de310) | refused | refused |
| master key | freeze a holder | [**works**](https://stellar.expert/explorer/testnet/tx/3ef37f912579d97a1a754f572b27b80dc06347b892d67b93fc7100bdd1768a71) | refused | refused |
| master key | take units back from a holder | [**works**](https://stellar.expert/explorer/testnet/tx/17e5a5de26dffd6e7ba457e7b1faea9296179d061cc22972fed087e03b60008c) | refused | refused |
| master key | delete the issuer, to open it again with its old key | [refused](https://stellar.expert/explorer/testnet/tx/c4deef765ea0d47351d03fe437a4e09c5bb9b98d4de7eedcdedd081c5d5f8a46) | refused | refused |
| master key | send a transaction from the issuer itself | [**works**](https://stellar.expert/explorer/testnet/tx/5331edea992c002f094f7959eb79dd737153b90e84c5b987eb1439a381c469cc) | refused | refused |
| anybody | open the issuer account once more | [refused](https://stellar.expert/explorer/testnet/tx/02fce760b9c9989d1ff836462ef8bdda870e766da4f592cd3ccfd42f9fe35ca3) | [refused](https://stellar.expert/explorer/testnet/tx/73486a17314b1ee24347daf43c480c51e1d591611d836f75d7d3a0e24aceb7c7) | [refused](https://stellar.expert/explorer/testnet/tx/3669ccdacbdbccec108613e08fcf16cf2fecba38def3cd0a92ff28788951ccdf) |
| master key | mint through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/97c786c2817d863adaf4135a6c996a742139af062696b7428be3bf0131f2498c) | [refused](https://stellar.expert/explorer/testnet/tx/d7aa9674466eb73cb8a38c105019cb4399e25ce95b3e6e8f9a0670d2f32a489a) | [refused](https://stellar.expert/explorer/testnet/tx/ff1acd1f78355319f24d5276b1a3aee52a191787f47283388afdda71a0f5afeb) |
| master key | transfer new units through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/acb8e68a1fb134808c4b65daf0a4e96ffd68c011aed6a2619016560a64b53791) | [refused](https://stellar.expert/explorer/testnet/tx/c3a599fd453d692b92e063e69a9dd4b2a70b3c3d2ff03fb9beb10762e61f17ec) | [refused](https://stellar.expert/explorer/testnet/tx/1f426c86686c78d76bcfbbe5f79a9f34c1f7b853f1dffe6b9b75be4f38b04ba5) |
| master key | approve a holder through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/a2e2abb87a58274cc3bc1f91f082f730eaa62e7e9fe6ff2d46a9e29735257bef) | [refused](https://stellar.expert/explorer/testnet/tx/df91a3e67426030a0d8661d08f0149cfdb2f3c5b20dda94bacafa51091c3cf66) | [refused](https://stellar.expert/explorer/testnet/tx/d354bfcb4b7ca6fc9357885527fe34e62aeb1a4e8b3474aa91140c41a67f088e) |
| master key | take units back through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/3e08b75c6d77b4580a2badc88bdfe2c236f7a489ab62ba6e2fbcf4d9d832c217) | [refused](https://stellar.expert/explorer/testnet/tx/4017b31b5220fb1053b4010e151d47e2225b184fffa7eb531ac0c35383ed4f02) | [refused](https://stellar.expert/explorer/testnet/tx/28c930b74a7a71bbf1bfaf4964eb188fa676f48f1b71aad4e5045d11afa3ff75) |
| master key | hand out a new allowance | [**works**](https://stellar.expert/explorer/testnet/tx/3aaa6f3d353a50ece150666293770118a451ef1a8a4203ec2ddc0e684ade1123) | [refused](https://stellar.expert/explorer/testnet/tx/eb22d9c1abe547ef8caaf3841c6a6956d07fdfa208ca5b505f17ab5fd5e15d42) | [refused](https://stellar.expert/explorer/testnet/tx/e36716f321ad2aca5f4384114d21ffbdaf402461bb8122184315fa1652e669a0) |
| master key | make somebody else the admin of the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/f99c13c18b725d79fcd0600f20a6ce087180e7df396fb1abc901cc46589956fa) | [refused](https://stellar.expert/explorer/testnet/tx/4845a29103087dcd1cf12808d86b79a45aeba535813238c90005d18a5751f3e1) | [refused](https://stellar.expert/explorer/testnet/tx/ae9de124ca3438e15333b7f7ee4de00c8526de5c3cf86f940e34cb64bfc9a46a) |
| master key | use a payment that was signed before the lock | [**works**](https://stellar.expert/explorer/testnet/tx/563ea33bffdfafaa1440c73d871c7d80e0adebc2f6181644109d9988d6561570) | [refused](https://stellar.expert/explorer/testnet/tx/c0b91a70be0824f94a99f30d325f0becdca0da56798324a0f75f767d06b743f0) | [refused](https://stellar.expert/explorer/testnet/tx/7a888d3af7d4da152d52e189615ba504e28eed96e0dbe8c843e132e73a1ffcd1) |
| master key | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/051936ec80883a344a7d8d21a5aa1d8b854b3e6cde7663997ed5e9463599dc1b) | [refused](https://stellar.expert/explorer/testnet/tx/5fa9da41a0301625a65a411762fd843257fadb71c21a78a7b9a6dbed7575b437) | [refused](https://stellar.expert/explorer/testnet/tx/fbc0764ee6e3d9ec6199a25d8c2950c0ec623bf1426eaf46c608754cb7f54e9c) |
| co-signer | pay new units | [**works**](https://stellar.expert/explorer/testnet/tx/dbb9de56d434759399df3a7efd2d5be3dac6a717fd7b8288bb05059d71df3454) | refused | refused |
| co-signer | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/ff97dc4496b9ddadb6948461cea74f0631371c3afea59ce704984c9cbef9f5a0) | [refused](https://stellar.expert/explorer/testnet/tx/1f25dffe9d455ec84b2cfe61f45e13ff0eb1be6b71741cb8b23fafda49ee4470) | [refused](https://stellar.expert/explorer/testnet/tx/93f217c9b59802381c2b3257c25f6a2ba7a180c8edcdcc8dcafa351c3c0539a2) |
| old partner | use the old allowance | [**works**](https://stellar.expert/explorer/testnet/tx/a99b5d7bc1d01a430c11067217a502531e604a04f1c9e53ae823fe8c6cf4bc6d) | [**works**](https://stellar.expert/explorer/testnet/tx/8ab1f690a21040048d63bda1065bacf99aee6896e9525a5fe239478cea9630cd) | [refused](https://stellar.expert/explorer/testnet/tx/af0a1184d3bf129ef782b929d2b22105909bd9523caf0d040d3eafa3b86d6c5f) |
| old partner | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/e153eed34350f026c0654e0164f532f2bccabe271209fc4f4813ad508a25718f) | [**works**](https://stellar.expert/explorer/testnet/tx/53982f25539ae152b18d6144c5e46bd88bd7ca613ee64550e190e6015902bd99) | [refused](https://stellar.expert/explorer/testnet/tx/a03ee76aaac9f051f3f6e82bb2c8155c68cdabb9f648134b5a4360f9a35af38a) |
| anybody | buy from the old offer of the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/ea8e0fcde9a342fa4605af442cabd715e17e281cb53a8659631b7202a8316a1e) | [**works**](https://stellar.expert/explorer/testnet/tx/5d38c8083edde93b32165019c1d718cdd096f9f1759f5861a171affac750db7d) | [refused](https://stellar.expert/explorer/testnet/tx/601dd1aaddf43f42f95f1bbb48951a7188a0d2a7b96a4422afacc6eca6ddf5fa) |
| anybody | claim the pot by showing another admin | [**works**](https://stellar.expert/explorer/testnet/tx/091500e8712c0f3910d9b45a158aa9e702866b2eaa097f8ac0ec628ecac22fa9) | [refused](https://stellar.expert/explorer/testnet/tx/6135a8aaf6e61f3c2ed25c3dd183e8bd3c31b79e5137d7994b73f69f95bf22a0) | [refused](https://stellar.expert/explorer/testnet/tx/5ea047ba72252f9d0d2831f68bd4a70e7d1c49d4cc3b3e49a4044ba6beecc52e) |
| anybody | claim the pot by counting the units of all holders | [**works**](https://stellar.expert/explorer/testnet/tx/a64e3b13352ddfa2fc3970f5a82b2487590970e91b9842cf461deea1cd5746d5) | [**works**](https://stellar.expert/explorer/testnet/tx/fe08e4240b86fa7989e3228089ca8fcd075ba299ff341d200beb982907517d7a) | [refused](https://stellar.expert/explorer/testnet/tx/a0b46eed1df77b3ff1713ce3b514a68a43a04d4ac857b7e894774022d14cc352) |
| new key | pay new units |  |  | refused |
| new key | give another key the same rights |  |  | refused |
| new key | mint through the token contract |  |  | [refused](https://stellar.expert/explorer/testnet/tx/59f0dcfbb2b6ceb2f7f8903e089df4dfd5b4079f1931652450da6cea6d9812a6) |
