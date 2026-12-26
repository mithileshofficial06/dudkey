# A full run on testnet

Written by `npm run demo -- --save` on 2026-12-26 06:52 UTC. The network's own words for each
refusal are in [testnet-run.json](testnet-run.json).

- Pot contract: [CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA](https://stellar.expert/explorer/testnet/contract/CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA)
- OPENED: [GDIPZTEKED2625RWO7O52EDHRLXPCQY5E3EG73F2XSON7UDVOOG7D5K3](https://stellar.expert/explorer/testnet/asset/OPENED-GDIPZTEKED2625RWO7O52EDHRLXPCQY5E3EG73F2XSON7UDVOOG7D5K3)
- BYBOOK: [GBX5VSLTRW2M6C6ARRBO4EIRGHTMGR32SSUTBILQZDDQMX66FWZYKCIY](https://stellar.expert/explorer/testnet/asset/BYBOOK-GBX5VSLTRW2M6C6ARRBO4EIRGHTMGR32SSUTBILQZDDQMX66FWZYKCIY)
- SEALED: [GA5RGKTOFVFP4JJLEYM7BNDMB2OKMXOQW6BK3YOWC2YVM47DB4QBJQ2E](https://stellar.expert/explorer/testnet/asset/SEALED-GA5RGKTOFVFP4JJLEYM7BNDMB2OKMXOQW6BK3YOWC2YVM47DB4QBJQ2E)
- BACKED: [GBWPXJGKS62OJ6RYJLEPNX6VJQIEZ7CVNBFJEQ6QCLNYAIBJ4NUSHF6S](https://stellar.expert/explorer/testnet/asset/BACKED-GBWPXJGKS62OJ6RYJLEPNX6VJQIEZ7CVNBFJEQ6QCLNYAIBJ4NUSHF6S)

First the run compared both contracts on testnet with the code in [artifacts](../artifacts),
byte for byte. CI builds that code from the source on every push.

## The locks

- [BYBOOK: 100 XLM in the pot](https://stellar.expert/explorer/testnet/tx/a91b6029bce9e21d5a7ced615b6c624dc96c17ad53a2dfb73b2535c7f8cd696d)
- [BYBOOK: signers off, master key off](https://stellar.expert/explorer/testnet/tx/609a74015fcbdf5ad58bfb3da46c52ce121cc5ddb8965be305dd8812e6838579)
- [SEALED: adds a key, with a copy of the master key](https://stellar.expert/explorer/testnet/tx/79fe804a05e38319124db1f033aa435ca73bb2ee63381dcd0e45a5e2c1e70559)
- [SEALED: old keys off, a new one on, offers cancelled](https://stellar.expert/explorer/testnet/tx/c6e52f55b6c7e2d78656994ede73884e77eef61c26e18236aab7e7c777468f44)
- [SEALED: the key of the thief is off](https://stellar.expert/explorer/testnet/tx/9f689fdc843a75c8eb4a8d1d64dcd8ef960f18a2407d14c96b051f01a3bf615b)
- [SEALED: an allowance set to zero](https://stellar.expert/explorer/testnet/tx/abd94e230440b910841a25ae5c9953a04ee796eefeb924b9298cd0bb13e7e201)
- [SEALED: 100 XLM for whoever still gets in](https://stellar.expert/explorer/testnet/tx/671724b209bf622e13b4e066e64772088134077505189e052b40560909c0bf95)
- [SEALED: the new key turns itself off](https://stellar.expert/explorer/testnet/tx/94b33a735af4538b42ac83d8f798716f337c02e9606955409916f16944635c4e)
- [BACKED: made, handed out and locked in one transaction](https://stellar.expert/explorer/testnet/tx/4e9852b9d8a5cbd9c4938bb13918e25cf27231767a8a87ca6cd6a3ac47fbd980)
- [BACKED: 50 XLM of an exchange in the pot](https://stellar.expert/explorer/testnet/tx/4c05aa7a47bbf99f60c26fc77a29035e16499d7d228513efdd8d62ddb702df07)

## Five people who bought with a warranty

[The warranty](../contracts/warranty/src/lib.rs) is a contract of its own, at
[CDK2QT36BHU7CWP554D77P4GOVBVVY3W56EYQZNQJOC5UWUBTW5LWGLW](https://stellar.expert/explorer/testnet/contract/CDK2QT36BHU7CWP554D77P4GOVBVVY3W56EYQZNQJOC5UWUBTW5LWGLW).
Each buyer paid 50 XLM, and 40 of them stayed there at first. Then the attacks below
were tried. One proof at the pot of BYBOOK was enough for all three who had bought it.

- [BACKED: offered with a warranty](https://stellar.expert/explorer/testnet/tx/cc79d76bec0a356965268b1c890e97172396657a8e25077936cb8cd5290c21fd)
- [BACKED: bought](https://stellar.expert/explorer/testnet/tx/ef831d55c7d0b41b4fadb627b193ea7ab62967294cbdbb97c3f528b91711d73e)
- [SEALED: offered with a warranty](https://stellar.expert/explorer/testnet/tx/df6bca7c40d4e5043459cac1d418058e8f9ab9e865e9e3e53b63b3a2d1bcb916)
- [SEALED: bought](https://stellar.expert/explorer/testnet/tx/b3236e0db900b6f44d9d4b6b3ab8fb276f76865f702050760b022f7ad1add72c)
- [BYBOOK: offered with a warranty](https://stellar.expert/explorer/testnet/tx/7856bf5ffceed0961e4c4aa8b85dbc63997359da4076c758bb7a03fe66b71046)
- [BYBOOK: bought](https://stellar.expert/explorer/testnet/tx/c7768de278ced0289c74e297929cdd1f2cf9d2d8039b9e32a5198ad47d6dd79c)
- [BYBOOK: offered with a warranty](https://stellar.expert/explorer/testnet/tx/2942b5f882d9ccc2ec19f50d9e90ea65226af215e7e24458a93d2cae9574c77c)
- [BYBOOK: bought](https://stellar.expert/explorer/testnet/tx/fd410015d0e9f77fc6b60fd266bd265eaa71b064a1d7fc99917c4aa93df7309f)
- [BYBOOK: offered with a warranty](https://stellar.expert/explorer/testnet/tx/04d7cc75ea88ef230321b49b8edbd5d2a8cd2f3d9d817be9c24779879873e210)
- [BYBOOK: bought](https://stellar.expert/explorer/testnet/tx/2e971266f2e0ffab175e385cf046110a9c0a17a31233e1ca34f3cfc32b945ac8)
- [BYBOOK: the promise was broken, so the buyer gets 40 XLM back](https://stellar.expert/explorer/testnet/tx/0b50b73c592fbc4645e0da5b499f06082fb2a90fbb354d1374ada2dd475d0406)
- [BYBOOK: the promise was broken, so the buyer gets 40 XLM back](https://stellar.expert/explorer/testnet/tx/316c2611ad0a0ac6c7cd706049a54cca6a4573647d27bb02be163eec8ad2256d)
- [BACKED: the promise held, so the seller gets the other 40 XLM](https://stellar.expert/explorer/testnet/tx/f2201261a57ad162b0358533597e58d9772c088af69be01575bed90f3518b4ae)
- [BYBOOK: the promise was broken, so the buyer gets 40 XLM back](https://stellar.expert/explorer/testnet/tx/badc35a129167d88182832ce12669afab4ce17ea1687660e32f95557cb18aa55)
- [SEALED: the promise held, so the seller gets the other 40 XLM](https://stellar.expert/explorer/testnet/tx/b5ac58cebb759a021c8ff26ba75244d4a4f56e36b3170a1125b131545c63775d)

## A pot that nobody won

Somebody put 1 XLM behind OPENED for two minutes, and nobody claimed it. Before the end the
contract kept the money. After that [it went back](https://stellar.expert/explorer/testnet/tx/a51c6b0d41f731a47e760c5884b0147e570edb44e6fca6e1e7a3022335aed396), and a second time
the contract refused.

## What an exchange is told

[The rule](../src/decide.ts) that `npm run dudkey decide` uses, for money that has to stay for 30 days:

- BYBOOK: **no**. One way to make more is open. No money says so.
- SEALED: **yes**. No way to make more was found. We could look everywhere. 100 XLM say so, and stay for 30 days at least. Nobody offers XLM for new ones right now.
- BACKED: **yes**. No way to make more was found. We could look everywhere. 50 XLM say so, and stay for 30 days at least. Nobody offers XLM for new ones right now.

## The attacks

A refusal without a link never got onto the ledger: the network turns a transaction with a
wrong signature away at the door. Where a contract does the checking, the failed transaction
is on the ledger, and the link leads to it.

| Who | What | OPENED | BYBOOK | SEALED |
| --- | --- | --- | --- | --- |
| master key | pay new units | [**works**](https://stellar.expert/explorer/testnet/tx/004e3fe09160205b16fe378efd0b0400fe7bcdcc1170f75233d4dc69db79abb0) | refused | refused |
| master key | pay new units along a path | [**works**](https://stellar.expert/explorer/testnet/tx/941464022db8561b90cc4790dd057c491bb9afabc3265a46dfa2f66d7ed0f749) | refused | refused |
| master key | pay new units along a path, the other way round | [**works**](https://stellar.expert/explorer/testnet/tx/20c597b6ba77cc7e9095dd6eb8ca3020ac848755812af7fc66046eba7b29d73c) | refused | refused |
| master key | leave new units for somebody to pick up | [**works**](https://stellar.expert/explorer/testnet/tx/c83582ac435ba805039bfdbcc1a4631406c74f5bba5969627cf1f80764528279) | refused | refused |
| master key | open a new offer that sells units | [**works**](https://stellar.expert/explorer/testnet/tx/7375d848c29b21a4abcf513ff208776c8950edb5bd7b723856faaf2c33d1028f) | refused | refused |
| master key | open a passive offer that sells units | [**works**](https://stellar.expert/explorer/testnet/tx/a8c2d546a722dd6fd8a63887950bcab61d26816d156f0649a53fc8b904339fcc) | refused | refused |
| master key | buy XLM with new units | [**works**](https://stellar.expert/explorer/testnet/tx/2bb70325f1f5f3351f04afe00f96c5fa21376f3d452f655fc186edfa91f677af) | refused | refused |
| master key | put new units into a trading pool | [**works**](https://stellar.expert/explorer/testnet/tx/d4fbe71a8f2a0841e25b83a142dfdd3e691a459d7e71d4cba8eb165a6b497778) | refused | refused |
| master key | give another key the same rights | [**works**](https://stellar.expert/explorer/testnet/tx/8fc3347914f5ba5674d6c841843b724c8cccca3094debebe8a9292e98cd3f0f3) | refused | refused |
| master key | turn the master key back on | [**works**](https://stellar.expert/explorer/testnet/tx/81fb2ead0c1e46dd3e255d09da4cc2739228cbb12238c003f9d89cb79777f4d8) | refused | refused |
| master key | change the web address of the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/398e59a67eeb2264b42d935b5116b338d51126a1ef27f6bab38fb17b85a58020) | refused | refused |
| master key | write a note on the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/0b2a9bce98a4d150f27b8bfeb5418f23553c57f8a218c347ec588405e56b91fd) | refused | refused |
| master key | freeze a holder | [**works**](https://stellar.expert/explorer/testnet/tx/678003923747b0c2ca6aec5a0ae79ddad43ec15e7251cad99ff8c9baecf48f7f) | refused | refused |
| master key | take units back from a holder | [**works**](https://stellar.expert/explorer/testnet/tx/f724b610ea25a0a83b014001e5b0d1f3a5c6a51bd7a168b0e55af0309bbb4d97) | refused | refused |
| master key | delete the issuer, to open it again with its old key | [refused](https://stellar.expert/explorer/testnet/tx/995af21b2355695605ec8851b7414b1f1d492e01fe613001e26afa96ff20c7fb) | refused | refused |
| master key | send a transaction from the issuer itself | [**works**](https://stellar.expert/explorer/testnet/tx/967932e3b36f0b77f7dbc81d38a88864d4a2c557a83ff79a6c1270b72fe9018a) | refused | refused |
| anybody | open the issuer account once more | [refused](https://stellar.expert/explorer/testnet/tx/d356611b5ec339efd8f671ec925b7e702b66010559bd6037298e4e1d2bb56c11) | [refused](https://stellar.expert/explorer/testnet/tx/370aea66f870df36d837ec66da6a6d3e71b35c41c8b802ee71574fc4dc0b028d) | [refused](https://stellar.expert/explorer/testnet/tx/c4a9b561c1215c983a675683d2123d0566fc0912aec3867b943e455f47418752) |
| master key | mint through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/a18c7c932efd7cac79aff539b75e8038ff96187db2d46614662973d240596687) | [refused](https://stellar.expert/explorer/testnet/tx/33e82035a16b53b7641304513cd58c65ad73d7df0c2b3ae09a05a3ab5f64af5d) | [refused](https://stellar.expert/explorer/testnet/tx/51e2a7baa377931e96539515a92be305939aea54acc08cf932a70de7a0fe4128) |
| master key | transfer new units through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/cc27b92b4e8d1a427b9f51895def678d6798eac1e6820cfc13e77549817526bf) | [refused](https://stellar.expert/explorer/testnet/tx/c2a708db08d38da250e9ba48264385c3e785015bda742698d98f7cba6b304f5a) | [refused](https://stellar.expert/explorer/testnet/tx/77edf71d3893c58f998220a84bb6f81459161f90281335be3e7065fa06cb9159) |
| master key | approve a holder through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/3a9d2d78760b35e733b8f8a2d46907328d65dfc6e3c4c581ecb9af6af8aa207e) | [refused](https://stellar.expert/explorer/testnet/tx/67c4ccb30fc458075d37be1428a6617edaf3b1ed2cf21757c9cd2da95586bacd) | [refused](https://stellar.expert/explorer/testnet/tx/12c4e9efc587ec79407bbc503ddbb0e61d707af7a3b32b8b0c260669cb66b8ac) |
| master key | take units back through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/8a1e8227165aa2598d66ffedbfeda287659a19e2a6d7eea2e971aaf1e6f296ce) | [refused](https://stellar.expert/explorer/testnet/tx/d41103560f63d6c6a37c1aaf6fb08087cde1ed764ce63f20ee83ea43e8b17ea9) | [refused](https://stellar.expert/explorer/testnet/tx/672728010e9abe791f4c41a8b0d27efe0756a9fd022f8b8fff8879fad349c274) |
| master key | hand out a new allowance | [**works**](https://stellar.expert/explorer/testnet/tx/620eed0aa7aa02444fceab93d866fcfd165dfdef4c9ae8ec10e15f7ed1ac74ab) | [refused](https://stellar.expert/explorer/testnet/tx/6e185ae9a1e7695b9bde88b5558a32f43cf4966730aec9671df69cec6579d043) | [refused](https://stellar.expert/explorer/testnet/tx/a26ff9c86e770ae074185511dba381aab91313321866646cbcf879a0d8562d09) |
| master key | make somebody else the admin of the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/5ee94dbf70b4b522411a59e2443674a7c4d445622a628092b055a39fe1da4c78) | [refused](https://stellar.expert/explorer/testnet/tx/5b3a2c8d910815626308d4c4a62d4147acb4d1e8bcdefb2d8ded3763c027a93c) | [refused](https://stellar.expert/explorer/testnet/tx/3ca19e2a97bc204c810073dbc6e3d7c6a20f2eaa32e8de915f52f15e9558b674) |
| master key | use a payment that was signed before the lock | [**works**](https://stellar.expert/explorer/testnet/tx/157a17ecf7ea19119249a02197a22e738cbcb67d26ebe043ed9559dd0226d452) | [refused](https://stellar.expert/explorer/testnet/tx/083e78501560239684a10333945b50603a4e8641dd23f9d6c084593f4502683c) | [refused](https://stellar.expert/explorer/testnet/tx/6636ffc7544748c3feb291a3d3390e03de18cadd7c6e9dee11f45bdcedab7006) |
| master key | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/a5ca884c9c7b5a5a7309e5e0e54e5f50bb8c13f0316cede4a9ca4619172c3b94) | [refused](https://stellar.expert/explorer/testnet/tx/5934bd6940bb2074c494212a68d49548d773a3e4aa7e177a8cfeda5cc702e56a) | [refused](https://stellar.expert/explorer/testnet/tx/2875dd06568ee4cad9b981e965713b663988f4119607eb7696c38c024c02ffc8) |
| co-signer | pay new units | [**works**](https://stellar.expert/explorer/testnet/tx/770181f0095ddf9c0161ea0a3738ea3ac322525156a859b35a7dcca7e4a3c9d7) | refused | refused |
| co-signer | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/359ed909495d33ec6fcea7ba8eeffdfd0e92659abff26e384d9b274f094778f9) | [refused](https://stellar.expert/explorer/testnet/tx/fefce2b8a1a80f759ed41ea3c4e8595b3334c0cc5581d4771418925fa08ef282) | [refused](https://stellar.expert/explorer/testnet/tx/deabf7cd6b3e003334c3682cda83f01bcd15f0cc6e7f2938fdf9856ec3f8e85a) |
| old partner | use the old allowance | [**works**](https://stellar.expert/explorer/testnet/tx/17b7bdfb60ee48159101b421b6dcb05c1b9ef96dd69687a7c2f1fec868d36863) | [**works**](https://stellar.expert/explorer/testnet/tx/b5b6737cada4a98b26f136ffe09ef19c81e03da440c57cd6e42d9bfa3171e6c9) | [refused](https://stellar.expert/explorer/testnet/tx/967dc923aece266c3269d9e81b56e22910147e377f9a779d898727b6ba02a144) |
| old partner | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/0e2948e2dc13a2cc7e08822456b4efb7d7f34fd074c55788c1f774c56992be6a) | [**works**](https://stellar.expert/explorer/testnet/tx/c4297f75071aab942fc24137c9c292284200c97705588596d49df2d5488fd82f) | [refused](https://stellar.expert/explorer/testnet/tx/295fdab209cdb12b9f03cfe55798aabf3d4f16dbb529ac12be899d5b532d82b9) |
| anybody | buy from the old offer of the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/24fe25d0fc2e21281ea929db8d5ec67f02ff0abf6cd44efdac84b787d3f2a0b4) | [**works**](https://stellar.expert/explorer/testnet/tx/31bed2afe68d7e64bec56bd30489d533d4f93152fb79e338e7ebedfda707ac43) | [refused](https://stellar.expert/explorer/testnet/tx/4f8c9c11cc5f390ea316c7e593659234de0d1d8eace1fd01f17c86650bec67d7) |
| anybody | claim the pot as a delegate of the issuer | [refused](https://stellar.expert/explorer/testnet/tx/05cce864aff0e505b01d6785019edb304bef37a915151143459e21a90320343e) | [refused](https://stellar.expert/explorer/testnet/tx/a8f75d43c807d854d37e1559b4063dc9ef0a45262c6e07a12c25e167d09608e1) | [refused](https://stellar.expert/explorer/testnet/tx/9e732ad2622268710aa7c0bed5d757f4f9caeff19d1229d16fc1dc6c822843be) |
| anybody | claim the pot by showing another admin | [**works**](https://stellar.expert/explorer/testnet/tx/aa7b10789b789a7d23756fb29f2a7a6bfbc8c5dd4f4003f290253955e39a9ea1) | [refused](https://stellar.expert/explorer/testnet/tx/c2d3a991cc9cef21349866a3fc8cb9bbafaaf58b692232b48d4a3565f322ec90) | [refused](https://stellar.expert/explorer/testnet/tx/b7af36d2616d1a89689c02e5fd8c1525ed8f8f2e565eb5ce8baa16f13607f15b) |
| anybody | claim the pot by counting the units of all holders | [**works**](https://stellar.expert/explorer/testnet/tx/2ee3d7214f85b3569e2744239bb9bc4e88d06a4b0ae76f3d5f0cbc5f8626a5a0) | [**works**](https://stellar.expert/explorer/testnet/tx/56659fb008cca67b88bb7ea101aede1bf34ab6d860d1d2e2225a22991ac44598) | [refused](https://stellar.expert/explorer/testnet/tx/cf5175b2b8eff6ff85b4a0d2e5bdfa3b275ba678189ccb097eac680771ec3aaf) |
| new key | pay new units |  |  | refused |
| new key | give another key the same rights |  |  | refused |
| new key | mint through the token contract |  |  | [refused](https://stellar.expert/explorer/testnet/tx/0612150cce73ebcc2c9ffb584553d75226fabab4b01171de1c1daca4e73a0f64) |
| slipped in | pay new units |  |  | refused |
| slipped in | mint through the token contract |  |  | [refused](https://stellar.expert/explorer/testnet/tx/6ffc53f6feca8d36d0d796c33f0b0bf7477f0e30c88c2b78ed759ad998e38dd3) |
| slipped in | claim the pot |  |  | [refused](https://stellar.expert/explorer/testnet/tx/5721950f13f216bf91f94961e00f58a9a3e2002db92f09cfabd277db6a193f78) |
