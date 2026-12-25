# A full run on testnet

Written by `npm run demo -- --save` on 2026-12-25 17:28 UTC. The network's own words for each
refusal are in [testnet-run.json](testnet-run.json).

- Pot contract: [CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA](https://stellar.expert/explorer/testnet/contract/CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA)
- OPENED: [GDCWJGP5AXLNTPDFI62MXUMJNCWEEINF4USSS3J446L3SEQGYFZGFE7E](https://stellar.expert/explorer/testnet/asset/OPENED-GDCWJGP5AXLNTPDFI62MXUMJNCWEEINF4USSS3J446L3SEQGYFZGFE7E)
- BYBOOK: [GCMGKZVFY4IZJNFEXH6XQCEGKMWVYDFR3Q2AMV22WB6245CC6EDA2NQL](https://stellar.expert/explorer/testnet/asset/BYBOOK-GCMGKZVFY4IZJNFEXH6XQCEGKMWVYDFR3Q2AMV22WB6245CC6EDA2NQL)
- SEALED: [GBQ4YHKW4LMOHXTIMXXVA47PSOOXAJN5QFVXF7QO6TXRP63RBJDJ5CGC](https://stellar.expert/explorer/testnet/asset/SEALED-GBQ4YHKW4LMOHXTIMXXVA47PSOOXAJN5QFVXF7QO6TXRP63RBJDJ5CGC)
- BACKED: [GDFYBI5KGIBRE2YMV7AOXHGWWRITCESWWW2BFQKC5TVYZNJCFHPLI6PZ](https://stellar.expert/explorer/testnet/asset/BACKED-GDFYBI5KGIBRE2YMV7AOXHGWWRITCESWWW2BFQKC5TVYZNJCFHPLI6PZ)

First the run compared both contracts on testnet with the code in [artifacts](../artifacts),
byte for byte. CI builds that code from the source on every push.

## The locks

- [BYBOOK: 100 XLM in the pot](https://stellar.expert/explorer/testnet/tx/2daae905089f0620bc9e56c752b935c539d8933ef7cd4f6aeb5a8bcf3eec5065)
- [BYBOOK: signers off, master key off](https://stellar.expert/explorer/testnet/tx/3b711d2e7c699dc1e45b83279fad6960e11541bc9f80dacb146b0addc634b641)
- [SEALED: old keys off, a new one on, offers cancelled](https://stellar.expert/explorer/testnet/tx/33134e81ece6be2d63424e778b9f0699a272f94588473b4d777e328d444a7631)
- [SEALED: an allowance set to zero](https://stellar.expert/explorer/testnet/tx/b0c7858aed3d7a7d7d39d5dd38932f70acdc4ca80013fc12c1fe80e010b7152d)
- [SEALED: 100 XLM for whoever still gets in](https://stellar.expert/explorer/testnet/tx/120565832c30dad61ade972a55eb92832d6b2141590895ee7be86baab6ea6b87)
- [SEALED: the new key turns itself off](https://stellar.expert/explorer/testnet/tx/66387446b7cfed20db8ae757f6f824ad45ca5c39e0abc42aafde11993d0fbb3e)
- [BACKED: made, handed out and locked in one transaction](https://stellar.expert/explorer/testnet/tx/a7b68726a22dabcb0b4d62dbbdc348ae6606cf054bd5e855cabd0a7da443bf0a)
- [BACKED: 50 XLM of an exchange in the pot](https://stellar.expert/explorer/testnet/tx/0c2fcb22dc5724dcdb65388627d065b45a6bdac3b6e002fe0d634678b121903f)

## Five people who bought with a warranty

[The warranty](../contracts/warranty/src/lib.rs) is a contract of its own, at
[CDK2QT36BHU7CWP554D77P4GOVBVVY3W56EYQZNQJOC5UWUBTW5LWGLW](https://stellar.expert/explorer/testnet/contract/CDK2QT36BHU7CWP554D77P4GOVBVVY3W56EYQZNQJOC5UWUBTW5LWGLW).
Each buyer paid 50 XLM, and 40 of them stayed there at first. Then the attacks below
were tried. One proof at the pot of BYBOOK was enough for all three who had bought it.

- [BACKED: offered with a warranty](https://stellar.expert/explorer/testnet/tx/184755d0fd218e0d36d64de5102eed10ec89aa6c2fac5e99f23e2687e611dbbf)
- [BACKED: bought](https://stellar.expert/explorer/testnet/tx/3c301c8fc7a400788f9a7fca2bae8aeb6e641c9ef8c19ad35829a957d5a040b9)
- [SEALED: offered with a warranty](https://stellar.expert/explorer/testnet/tx/06d3a89910958617483ab71fcfcd4c532f4a95d975908dfb62dc61bd3b4a176d)
- [SEALED: bought](https://stellar.expert/explorer/testnet/tx/c2298b6b287227758f8f821588fdb9e3fc439e6f5444dd61487c1e56ce32f876)
- [BYBOOK: offered with a warranty](https://stellar.expert/explorer/testnet/tx/d11e1f1e64e2ee8548afa45e89f133c98585de16d9faecb0c89702955e663722)
- [BYBOOK: bought](https://stellar.expert/explorer/testnet/tx/1bdb6ca9b698f76608a0735bd1308fb7f54de03d459433ab3a38fd28197f87d8)
- [BYBOOK: offered with a warranty](https://stellar.expert/explorer/testnet/tx/d9133596b4b51fd8a809f63db1e8be44f2d49affdd9be7e25fbe5d58405a2171)
- [BYBOOK: bought](https://stellar.expert/explorer/testnet/tx/42d73895e640565a0cebff2b43c2dd5f3a40e7650cd8249daf16dc2bbc849a9e)
- [BYBOOK: offered with a warranty](https://stellar.expert/explorer/testnet/tx/7bfaa9833c8cc67d3431ff9a27ed191a3741b999ebe9c899ffc84e2f999662f1)
- [BYBOOK: bought](https://stellar.expert/explorer/testnet/tx/2acb73fe8477fa9cd2ac8d3ae2a4f9b545e47f869e283d90bafa306e8c9bf714)
- [BYBOOK: the promise was broken, so the buyer gets 40 XLM back](https://stellar.expert/explorer/testnet/tx/3c19aad480c90c79e202c109f4f2388ca86b73e1dc21974bed9f00728ef58b08)
- [SEALED: the promise held, so the seller gets the other 40 XLM](https://stellar.expert/explorer/testnet/tx/a50bd817700757f48c9c5f44c71c5d394ba5cf4455d9dd017b4519602c26ed75)
- [BYBOOK: the promise was broken, so the buyer gets 40 XLM back](https://stellar.expert/explorer/testnet/tx/95d93ddba364ec3321224f2193a3219a1f94408f826086baa898c14cefb0e65b)
- [BYBOOK: the promise was broken, so the buyer gets 40 XLM back](https://stellar.expert/explorer/testnet/tx/a615fb0fd1c3ae6e6bb35d0aebd539e7bb84738921c64368d0d165f9925e878f)
- [BACKED: the promise held, so the seller gets the other 40 XLM](https://stellar.expert/explorer/testnet/tx/d1e53f0dc3fe94f30cc38e4973d8cebb93359c39b7a37aed7f14edeb8a1a6f9d)

## A pot that nobody won

Somebody put 1 XLM behind OPENED for two minutes, and nobody claimed it. Before the end the
contract kept the money. After that [it went back](https://stellar.expert/explorer/testnet/tx/2a88078b240f4d85dee62eaccf8926fd7ac1be0845065991220f06096de9dc0d), and a second time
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
| master key | pay new units | [**works**](https://stellar.expert/explorer/testnet/tx/f9053cb86fb4abd91d9b5ead76669506db1bd65b4a898779a8580969702895cf) | refused | refused |
| master key | pay new units along a path | [**works**](https://stellar.expert/explorer/testnet/tx/d6a6ce54cbdb235774c4a3a4cb9a74f88b41ac137cf48c34d47ca583dc84a3ae) | refused | refused |
| master key | pay new units along a path, the other way round | [**works**](https://stellar.expert/explorer/testnet/tx/e51612b9d734b5d087d10bf6877638b79ebad1c0ae68e2a058281d4b4a472e4f) | refused | refused |
| master key | leave new units for somebody to pick up | [**works**](https://stellar.expert/explorer/testnet/tx/d7a0b2ef0a47cb726c8a97b6e0639c1c33c495e4af668c9415652e78a58c267c) | refused | refused |
| master key | open a new offer that sells units | [**works**](https://stellar.expert/explorer/testnet/tx/14adde931c14981cdcf304d866cfaea873a6b0596ffeb60bd74399146adafbf7) | refused | refused |
| master key | open a passive offer that sells units | [**works**](https://stellar.expert/explorer/testnet/tx/03e1103ba0db6a0c25d13fcdcd35a51e55bf1ddf621342c38699ab2772d7c59a) | refused | refused |
| master key | buy XLM with new units | [**works**](https://stellar.expert/explorer/testnet/tx/94dedbdd1b56a568c0af374b4bada379bd296ff69624e8186e56fb24e6782313) | refused | refused |
| master key | put new units into a trading pool | [**works**](https://stellar.expert/explorer/testnet/tx/ce7e0abc767902ec4b9d3606472266d2c5d10214416e1e5419d046633f7298fc) | refused | refused |
| master key | give another key the same rights | [**works**](https://stellar.expert/explorer/testnet/tx/8c68f2a3ccecb6e57e03053213569c927cb41b6198e207a0e6d26e1039b6c973) | refused | refused |
| master key | turn the master key back on | [**works**](https://stellar.expert/explorer/testnet/tx/86c81b436de89f9f3f295f20639bcc7505994961fd8e2477e8962a8d6d490410) | refused | refused |
| master key | change the web address of the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/abdcacf15dd48229d0bdd4c5f3adaadd37988aa72f707203f82b79cb1b01fb04) | refused | refused |
| master key | write a note on the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/d2e93b15d90da5b7617a0a3d66f659d99e18fa3d8ec40cee0afdf84c01e6a901) | refused | refused |
| master key | freeze a holder | [**works**](https://stellar.expert/explorer/testnet/tx/07ec05d24f21b7fd7d8f71e6f750ff6a3e384d0dffbd957b98b5472b89aa189b) | refused | refused |
| master key | take units back from a holder | [**works**](https://stellar.expert/explorer/testnet/tx/1f3b3c156f22e584155cafd857ec9482f9076215157adfa36d277e4edb4fa203) | refused | refused |
| master key | delete the issuer, to open it again with its old key | [refused](https://stellar.expert/explorer/testnet/tx/0b842f2e3f27afd3d0c00f644dc3f25b6a247894c0a87798bc1638841e98791e) | refused | refused |
| master key | send a transaction from the issuer itself | [**works**](https://stellar.expert/explorer/testnet/tx/0bead3c1031db780da8c5de1bebe1415dca479222d66d1ff56fa23fea3a5b011) | refused | refused |
| anybody | open the issuer account once more | [refused](https://stellar.expert/explorer/testnet/tx/43d5575ef4f84ef22e2d150309eacff0712cc80446b089bc5377b54b46266f2e) | [refused](https://stellar.expert/explorer/testnet/tx/732c4b4102e161d556064634bf366c6821828883333551d7de114fb9d04d2b5c) | [refused](https://stellar.expert/explorer/testnet/tx/d89f7920cf6c7b659b1ab58bdb4a15a180f600106459fcf96bd0cd6dfc4cf10e) |
| master key | mint through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/d8f6afd6af9571aa3f6f76b765c5abd232696cbea9b81b25b3ef66132143eb2f) | [refused](https://stellar.expert/explorer/testnet/tx/8ea30baea7a458c44ab6a99c5635ca92f2df8790e7ebcc53962a1e255f8339e4) | [refused](https://stellar.expert/explorer/testnet/tx/8845aef38943f27e6a44142c25ab5342d8598509067f0f9745d31c041e5edf01) |
| master key | transfer new units through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/62a1fc5b54561da7b2f245219618b26101f0c28b4216f0d973b9210138fcf983) | [refused](https://stellar.expert/explorer/testnet/tx/9387bda56b6dc82e5e1425bb76822aeff654a28062d5292bd4774613b7bb63b3) | [refused](https://stellar.expert/explorer/testnet/tx/04573aae937ff9863a785041c12ce7821ec530dcd95a4e3fd6663dfc53c8fe82) |
| master key | approve a holder through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/e80280516c3fba63b7898a66996d18180b193fdbed36c787c030b3238f02b8c7) | [refused](https://stellar.expert/explorer/testnet/tx/0c34778e2855101205d6bb7da3d0b0fef52e40ca1432b6f7160661b4979d28aa) | [refused](https://stellar.expert/explorer/testnet/tx/84b3ed13f7d09b9a9869ce90f2312ae906ca5d8cec0e8e0b14db222ffab0c83a) |
| master key | take units back through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/eb4589c4900b2f811c322d5bad6922685649800d47b87186817a0f177286e38d) | [refused](https://stellar.expert/explorer/testnet/tx/f8a588deb9f876519d9acc44e0b4ec3b1232ace81aeddb21451fdcad9c94adb5) | [refused](https://stellar.expert/explorer/testnet/tx/7cb9dca522f17c068cbae172a327fc559ef1bb755777d1b2c1e333f28162b28a) |
| master key | hand out a new allowance | [**works**](https://stellar.expert/explorer/testnet/tx/2782ddb91e1e6ef19c297098586c03ce4072b22f469977a28e1c063ecf23ffa7) | [refused](https://stellar.expert/explorer/testnet/tx/4b34a79f82b4c093a5bf8e40295c1d60a2960f71025dd9248b327a9cd660d144) | [refused](https://stellar.expert/explorer/testnet/tx/6e5bfc36b6009576e662db1e643cdbd740c9da23d88c585008a002a6fe2da5f1) |
| master key | make somebody else the admin of the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/a512c7e8dfec8ee3007dcb38594b94615a1fdf8e316c004bdca829dd0dbda0ee) | [refused](https://stellar.expert/explorer/testnet/tx/68cef141756ade8fcdc1dfa659873a6192bbde3a78b1d648a8a3c56c5df93afb) | [refused](https://stellar.expert/explorer/testnet/tx/39e8e47bf8896301d924be37edc5b2bc3d28ca4fd9eb9a24c7d2dc7554c468b4) |
| master key | use a payment that was signed before the lock | [**works**](https://stellar.expert/explorer/testnet/tx/9b042983d87fd6ac9275f491707eaac971c445c18a60cc5585372d5d57537294) | [refused](https://stellar.expert/explorer/testnet/tx/af7582d9daf8e669ef851a074b92a7e9b99f5e1606dd36863c142b5f733ddc01) | [refused](https://stellar.expert/explorer/testnet/tx/5cd34dc5efaa31e2cefab889fd6f3d6dcacfba610fa56d6ea44cadc55c9edc81) |
| master key | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/bf4f0f36a8819083e34bb606347b559c487625b2cdc4cd7f530652958d6c6464) | [refused](https://stellar.expert/explorer/testnet/tx/2bf3cab4ab00a2999bffaf099c032a6be576238dcc7769170e66158f83bc61a9) | [refused](https://stellar.expert/explorer/testnet/tx/4095b50956713741fbafb7073cae7042ff4c59a8b364115c4bedbad117b33d47) |
| co-signer | pay new units | [**works**](https://stellar.expert/explorer/testnet/tx/dc8c416269a8b6d29833b116bb77c4e97f8949bf0ba842316d3dee2549d40818) | refused | refused |
| co-signer | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/7eb9844ad260a82631c77ffb8a512e3db33d4971bb8393ffe0f2ad2f2afe5ab5) | [refused](https://stellar.expert/explorer/testnet/tx/176e3464837a8991614a8ae4953f5754f89fb75b3533377cfbcad5d0e8244aa9) | [refused](https://stellar.expert/explorer/testnet/tx/b081e14ce99c46b990781d945c2e8c9b0a5d0c6ea6d4635d3d184237c9141ee8) |
| old partner | use the old allowance | [**works**](https://stellar.expert/explorer/testnet/tx/c38a8b82552bfa55d4b34ca9ac67101ca1e79b88512845bd67ca1dd38ba57d50) | [**works**](https://stellar.expert/explorer/testnet/tx/8de343fcc3402c6881ab8be6bd0c1e05198e6354a9115a73daa74281b514b177) | [refused](https://stellar.expert/explorer/testnet/tx/4f296240050b98c5332e384da04c67308ae7b3af52ddd72ff7db11f8e3a0f323) |
| old partner | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/26a49e918218b1e9565c0c17dae5ce2140451b68df203563861ccea996def3aa) | [**works**](https://stellar.expert/explorer/testnet/tx/fcf5aab05ffa7fb977534250111921bc6ca00f8e43892300942e4b44c07f05a8) | [refused](https://stellar.expert/explorer/testnet/tx/9104c1343ba00ac9358bdc00dc09fc9777cf9852dee3bfe688d09b0d5696e39a) |
| anybody | buy from the old offer of the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/1c92beb2508efdd903c0fa89b87933d890562f57f3d0f56647d8b08788e2fb35) | [**works**](https://stellar.expert/explorer/testnet/tx/4a2c3236580e59da256b7057415e6a3df1b40bfa4895a45c847b62dbc746c9ea) | [refused](https://stellar.expert/explorer/testnet/tx/085541ce7d8216b779a8a671bff84285bca39a41ff353bc2544f907bbf8cbc85) |
| anybody | claim the pot as a delegate of the issuer | [refused](https://stellar.expert/explorer/testnet/tx/3a4ac5671f1ab5379d3b030c160860a0cee9840754edc9255e0482e40fadc6cf) | [refused](https://stellar.expert/explorer/testnet/tx/f488379bd73cf954db6d967359d203d63af58180c254c41234556c3fd83444e0) | [refused](https://stellar.expert/explorer/testnet/tx/41422c09e2f6841646059e30963b33c542b3349fb401272664ca6239618c72e6) |
| anybody | claim the pot by showing another admin | [**works**](https://stellar.expert/explorer/testnet/tx/6138f1fa11626359bd75f8d7ef33ffc5f5452b209239b777da45a501f26dea74) | [refused](https://stellar.expert/explorer/testnet/tx/fdf96f569031f08a0e157c21af570200925ada6a6e6fc211aacf5319605e4e42) | [refused](https://stellar.expert/explorer/testnet/tx/adadf49b67a5e2e7c5045a9b262ed91c1725a411b6e2e3748cd341d277db4864) |
| anybody | claim the pot by counting the units of all holders | [**works**](https://stellar.expert/explorer/testnet/tx/195e341eeb1ecece06cdf16e74b87e28240860bce4f5596fbb71f8cbf60508de) | [**works**](https://stellar.expert/explorer/testnet/tx/eb9208ce2dcd3315a572407e6c75f00473183b8ef9ab87cc507700ec32d52280) | [refused](https://stellar.expert/explorer/testnet/tx/b33ea912272816079e29014ce099450c3da139ce20c81605f11cc2c1b3223916) |
| new key | pay new units |  |  | refused |
| new key | give another key the same rights |  |  | refused |
| new key | mint through the token contract |  |  | [refused](https://stellar.expert/explorer/testnet/tx/aa5281a5474e107e67fad85942781c78d24fe2c15c471ddeac0e46dd697b6317) |
