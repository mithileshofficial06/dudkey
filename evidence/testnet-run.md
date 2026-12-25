# A full run on testnet

Written by `npm run demo -- --save` on 2026-12-25 15:23 UTC. The network's own words for each
refusal are in [testnet-run.json](testnet-run.json).

- Pot contract: [CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA](https://stellar.expert/explorer/testnet/contract/CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA)
- OPENED: [GBDUBKVWZVDEG447WO2E522PA2N7RXQKYCXMLSAMQUTBLUO77WEZJCBJ](https://stellar.expert/explorer/testnet/asset/OPENED-GBDUBKVWZVDEG447WO2E522PA2N7RXQKYCXMLSAMQUTBLUO77WEZJCBJ)
- BYBOOK: [GAG746NCBASZAAVD377OF6ZFWFL5WSU4MDBPUZM2EOEUVRXCMETSGJUC](https://stellar.expert/explorer/testnet/asset/BYBOOK-GAG746NCBASZAAVD377OF6ZFWFL5WSU4MDBPUZM2EOEUVRXCMETSGJUC)
- SEALED: [GAXZE3CI4TSTGWHC7BYD4Q4DDHDAWNBQBD4J3JW6ZJS5QQ3YKMVW4VVW](https://stellar.expert/explorer/testnet/asset/SEALED-GAXZE3CI4TSTGWHC7BYD4Q4DDHDAWNBQBD4J3JW6ZJS5QQ3YKMVW4VVW)
- BACKED: [GCMQKJA7KPQZDXILC25XNXBLYHTCCTIRUHAGX4E75S4PWPPXIN3WOWC3](https://stellar.expert/explorer/testnet/asset/BACKED-GCMQKJA7KPQZDXILC25XNXBLYHTCCTIRUHAGX4E75S4PWPPXIN3WOWC3)

First the run compared both contracts on testnet with the code in [artifacts](../artifacts),
byte for byte. CI builds that code from the source on every push.

## The locks

- [BYBOOK: 100 XLM in the pot](https://stellar.expert/explorer/testnet/tx/6824643b41f6a1d47814d558c13c19fbb80adf2fb3a63d7b37c5ed37fb4f47d8)
- [BYBOOK: signers off, master key off](https://stellar.expert/explorer/testnet/tx/a19203e2f2ab5d83e42e69b1c21cdf7cc4a3ac34d98313d41f2a0ed7cafd9619)
- [SEALED: old keys off, a new one on, offers cancelled](https://stellar.expert/explorer/testnet/tx/ca7ed2adf5eb7772d97abaf99eb2995ee47e92ae70a62d007a8e0bab65c359dd)
- [SEALED: an allowance set to zero](https://stellar.expert/explorer/testnet/tx/6fef249b5f471b1076d62979e22b9b317e957a1ab4c64de04cd67da98d3e1a9c)
- [SEALED: 100 XLM for whoever still gets in](https://stellar.expert/explorer/testnet/tx/1b8d99f150781de0a316171a9fd872f15b7c4bab419884fa6df45972827213dc)
- [SEALED: the new key turns itself off](https://stellar.expert/explorer/testnet/tx/5473078ced92b920f690a1953ca4c435c7ba4d3ed33f01d0caaf46a5385859df)
- [BACKED: made, handed out and locked in one transaction](https://stellar.expert/explorer/testnet/tx/ed9e48662224141da9ef393f0305d79f9498ff614a80a9bfd2fc2164238f7fa0)
- [BACKED: 50 XLM of an exchange in the pot](https://stellar.expert/explorer/testnet/tx/0d37230a6a16170db4a2b27527f07581a220546247b48fa42179c68f3f66016a)

## Five people who bought with a warranty

[The warranty](../contracts/warranty/src/lib.rs) is a contract of its own, at
[CDK2QT36BHU7CWP554D77P4GOVBVVY3W56EYQZNQJOC5UWUBTW5LWGLW](https://stellar.expert/explorer/testnet/contract/CDK2QT36BHU7CWP554D77P4GOVBVVY3W56EYQZNQJOC5UWUBTW5LWGLW).
Each buyer paid 50 XLM, and 40 of them stayed there at first. Then the attacks below
were tried. One proof at the pot of BYBOOK was enough for all three who had bought it.

- [SEALED: offered with a warranty](https://stellar.expert/explorer/testnet/tx/73a0b9fc98675539607de09116591dd96f8c40362eb002b87e76ba160a313413)
- [SEALED: bought](https://stellar.expert/explorer/testnet/tx/80b74cdac05873da1b33424213b717bff5abc5091d525210a2a4586bb0bb96de)
- [BACKED: offered with a warranty](https://stellar.expert/explorer/testnet/tx/cf7a1ab8361d323b8a99531b56cba1aa5c4ff3ec77f75d33f453437d69bf20d3)
- [BACKED: bought](https://stellar.expert/explorer/testnet/tx/eda0897c4559de92630d8dd1782408171f165af4fdb60bfe921802448eb16dc4)
- [BYBOOK: offered with a warranty](https://stellar.expert/explorer/testnet/tx/81e52a815968867dcc0ccad33a275b9ac74f03537609ba46c9cc59897c573ff1)
- [BYBOOK: bought](https://stellar.expert/explorer/testnet/tx/87f84dd495d4bcfd0459e0f920f14ca79b41c37dd7963c443fc84a1bf4beb1c7)
- [BYBOOK: offered with a warranty](https://stellar.expert/explorer/testnet/tx/a0ca4d80e98e33ca87a58d5497c55006176bcf22d2a7ff5dff8c4e4b3e6296fd)
- [BYBOOK: bought](https://stellar.expert/explorer/testnet/tx/0fa430a600aa3e7cfb5c9fe2bcbc99f53b235ce8be0c0beb42d94a691948872d)
- [BYBOOK: offered with a warranty](https://stellar.expert/explorer/testnet/tx/cc02b141fa3c55b08e4abf3734740166802bcda66ce41075fcd2c65f6fe1e44a)
- [BYBOOK: bought](https://stellar.expert/explorer/testnet/tx/0630972b3a136498afbb69f5e76fff6c895e62e0a3614afaf9802f15932aea89)
- [SEALED: the promise held, so the seller gets the other 40 XLM](https://stellar.expert/explorer/testnet/tx/5b6902adbc9065824f76c89be25002c3b03096ac3c85a8a6f8455bd11db4886d)
- [BACKED: the promise held, so the seller gets the other 40 XLM](https://stellar.expert/explorer/testnet/tx/173cccb3539088f14d8b9d69fbe6b3368af0147f680c7663e0f571343ab23b8e)
- [BYBOOK: the promise was broken, so the buyer gets 40 XLM back](https://stellar.expert/explorer/testnet/tx/5cf1a0e84b963ec43e0596ae2e6dec8c3556038fee99a1343b503b6292fbf57e)
- [BYBOOK: the promise was broken, so the buyer gets 40 XLM back](https://stellar.expert/explorer/testnet/tx/1736c0038d76c9e227ed6994e4575ce53fce3b0bfd9fcce36fcbed23d50ece2a)
- [BYBOOK: the promise was broken, so the buyer gets 40 XLM back](https://stellar.expert/explorer/testnet/tx/bd6e8b2099c467e9476adbaba291cf435f507c3a1d2535874cb896ec541b928e)

## A pot that nobody won

Somebody put 1 XLM behind OPENED for two minutes, and nobody claimed it. Before the end the
contract kept the money. After that [it went back](https://stellar.expert/explorer/testnet/tx/74203386e9df7045a8731d0ccc81186f8c196de2826b35fb2b69c6743d0d67e7), and a second time
the contract refused.

## The attacks

A refusal without a link never got onto the ledger: the network turns a transaction with a
wrong signature away at the door. Where a contract does the checking, the failed transaction
is on the ledger, and the link leads to it.

| Who | What | OPENED | BYBOOK | SEALED |
| --- | --- | --- | --- | --- |
| master key | pay new units | [**works**](https://stellar.expert/explorer/testnet/tx/bb571d434e9777f4857bce95920dfbc63639fa26b07af351b9f18ef102f7f44c) | refused | refused |
| master key | pay new units along a path | [**works**](https://stellar.expert/explorer/testnet/tx/5acc0c48e939f5a86016f891b4665064c079693bb098e4fea6e8282e0ce7f64d) | refused | refused |
| master key | pay new units along a path, the other way round | [**works**](https://stellar.expert/explorer/testnet/tx/c8b6f15c3de70392ce7f924a16c3d0eff3a7f587e62eb48683e16ab3c4697fe7) | refused | refused |
| master key | leave new units for somebody to pick up | [**works**](https://stellar.expert/explorer/testnet/tx/5ebca34e92ef71d889e7f15b6d3e2eccf2b36d4ac19909a08fc2bd2f49621697) | refused | refused |
| master key | open a new offer that sells units | [**works**](https://stellar.expert/explorer/testnet/tx/798c77a80104e34ffdf09a972f714f7fb6b606fae94ef34244fc5a4b97fbeceb) | refused | refused |
| master key | open a passive offer that sells units | [**works**](https://stellar.expert/explorer/testnet/tx/cbb47e16f6786fcf939d7ea13351943369773731ed2ec9cc91fa255a8bcbb8bb) | refused | refused |
| master key | buy XLM with new units | [**works**](https://stellar.expert/explorer/testnet/tx/d6a07ff84ececd080909e5876c3233f020ee3cfa74e9a991adbb3a6e550bdb22) | refused | refused |
| master key | put new units into a trading pool | [**works**](https://stellar.expert/explorer/testnet/tx/408f81f94619e73f14bd279f49916704c66b673ecaa6daa06b6158fc2ab99183) | refused | refused |
| master key | give another key the same rights | [**works**](https://stellar.expert/explorer/testnet/tx/aeaad595a76ee243846f49030d3e52252ef5ad3fcffec56c6a017ef5c89a3aa0) | refused | refused |
| master key | turn the master key back on | [**works**](https://stellar.expert/explorer/testnet/tx/cfc4c744b5cb227480cad8f9d8f40e03253210e53cac9a57059b754d33791915) | refused | refused |
| master key | change the web address of the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/27ec697a9561f6d17a2eee487ae8d31550d9148a47e47db995acc7761f2a9904) | refused | refused |
| master key | write a note on the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/987ce6ea388eb0288870bd74d3956cb0ea1f899ced009d069a68a1e15c92ca24) | refused | refused |
| master key | freeze a holder | [**works**](https://stellar.expert/explorer/testnet/tx/148a509c52140de04090a23b7bbfa98cb16d6d707e3dc51c9c4a52fd3ec79d9d) | refused | refused |
| master key | take units back from a holder | [**works**](https://stellar.expert/explorer/testnet/tx/99ea184aff365de275a33e971c21f7510fb7671fbe8f34211dd262564368eac5) | refused | refused |
| master key | delete the issuer, to open it again with its old key | [refused](https://stellar.expert/explorer/testnet/tx/aded8bd5477f6cf36edc30950ab3a51751f8e274b7d74308616178f3af6f77c6) | refused | refused |
| master key | send a transaction from the issuer itself | [**works**](https://stellar.expert/explorer/testnet/tx/bb9f36adb5ee4a9c256a7544b25f15514bb97616367e088fed0af42338c97e61) | refused | refused |
| anybody | open the issuer account once more | [refused](https://stellar.expert/explorer/testnet/tx/42b0b3a0d328e6359a42302ce2bfa231c81307505ddc59b756d36d7a55f91ca5) | [refused](https://stellar.expert/explorer/testnet/tx/c023df8d76e703d872de10a4da81ef81c1461cac643e0d55bc532c09d8b252f7) | [refused](https://stellar.expert/explorer/testnet/tx/ff6b08aeb713608f715c59411a7860f99b26e23d0479c7ea24de2545abd1aa82) |
| master key | mint through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/17a9b1ac04b3184d4c2339ea969d6af4fb93b85ba5670ac05f0d4d6cc53927ed) | [refused](https://stellar.expert/explorer/testnet/tx/04d1b22384a0f7bf64eddd6728910bb4d93d00d46df78cf61a3ada2a3d583c22) | [refused](https://stellar.expert/explorer/testnet/tx/510ec33b5b61188eca268ec5804f697069d9defe185bba83d4bda283542842a3) |
| master key | transfer new units through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/1bf4a2be36b6e19298f1c62e37fd83e65685989482eefb9c8998b461427f22d3) | [refused](https://stellar.expert/explorer/testnet/tx/7dc7987a9ecb3a7f82f9c1c75fca93d4d6a0a2ce1146eba96a10ba56d53e5854) | [refused](https://stellar.expert/explorer/testnet/tx/bf30a3c0f9320d2827bec12bf269341ed96ecd6438eec8b73fee91b4b00a2f63) |
| master key | approve a holder through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/b9350feaf9a83cdfc5bf3d770d7157717cdd52112df780dd85a3b29c6d6d4d4a) | [refused](https://stellar.expert/explorer/testnet/tx/e01211110af9e5ff8f657db54aacf462a44edc77e562a9ea6b23e2f11e8d828f) | [refused](https://stellar.expert/explorer/testnet/tx/fcb74533f08d8dab010822560a92623e1c59593fe93523cf24857ec1b932fb7b) |
| master key | take units back through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/f987afaeedfad9421caf57a61d3536b86b8b8174e563d32b7fa7cb3a7f1f59e3) | [refused](https://stellar.expert/explorer/testnet/tx/c597091359045749bb32750c75559f8f9a679956ba6783ae36291d480d9fde14) | [refused](https://stellar.expert/explorer/testnet/tx/b29ca45be71bc7f16e8baebfe65efb89983889c4ae31cf0b5804ed29ea6b28c2) |
| master key | hand out a new allowance | [**works**](https://stellar.expert/explorer/testnet/tx/ae2c7481c07c2af3ef61fd0e1ffd1fa240b98299e4605b5549bd560dafe48905) | [refused](https://stellar.expert/explorer/testnet/tx/61a652eceed03fae5e00fbb9fb2cb4686f1a770a75a68a43a2c9c3f519514c24) | [refused](https://stellar.expert/explorer/testnet/tx/eb6cd747c57e9ecc3eb50c9ac2383c973a38b92c62880c11cb0bb8b6995624b6) |
| master key | make somebody else the admin of the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/f0403eb91044be60aeb8e13ee6a320d08c9c940084c9bdd5463e839a380e2e47) | [refused](https://stellar.expert/explorer/testnet/tx/f06d851e7a6ace18d185d6d5567f7dd38ba5353df6fdf362bccc6f37d8d77806) | [refused](https://stellar.expert/explorer/testnet/tx/5ef231c9b02289bac3a22ca235196c3e1234071f05748fbc78a970ceb53222a0) |
| master key | use a payment that was signed before the lock | [**works**](https://stellar.expert/explorer/testnet/tx/0bb1e9ebee8572a1e8dd63a82d5e5242933fac92870d4870b5e8664ce22c211d) | [refused](https://stellar.expert/explorer/testnet/tx/4e4eb9d67ead68fededc65287362ed2b0d98453f94694581690cb5d21847e800) | [refused](https://stellar.expert/explorer/testnet/tx/587185a3cdd29b6a3c41c1ff052a2dde7a3dbada8217554346fd22d39593f00e) |
| master key | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/e54427b6097d707996d0b33901b6e1ddb134b4a48156c202310001daa06868d3) | [refused](https://stellar.expert/explorer/testnet/tx/4a3194a25336d069db8ff193e6d126b388eb7d13eb69de8f3de6d8f6f728f226) | [refused](https://stellar.expert/explorer/testnet/tx/0e0453d1dd637d6f4ce6d769bf9e8db038f32010fc9770eb0fe5478664186f7e) |
| co-signer | pay new units | [**works**](https://stellar.expert/explorer/testnet/tx/54ccc934b48c5c50f0d638b1bacb6d95b99046b244003cbd8358e074d073d4bb) | refused | refused |
| co-signer | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/305cd3bf42970929af27073a76d5ba29a9fe30ce3e43997f52319d4f133d92ca) | [refused](https://stellar.expert/explorer/testnet/tx/bac8b1f9191146aa539cee7d4e62ed5a0e4a471a962cdfc8bb88b593a893f6e4) | [refused](https://stellar.expert/explorer/testnet/tx/8dc4ba9c58c464cbd7258abdc6ca3d918d514aa365f64b62ed9647abb9c5b294) |
| old partner | use the old allowance | [**works**](https://stellar.expert/explorer/testnet/tx/40b2fd5a017540254785fccfa94d7d07759a93efe8ddb968740487a01da3eef4) | [**works**](https://stellar.expert/explorer/testnet/tx/bebb040b3e54c779548ef82e81af63474666a9c89924fddb466aa78a73713960) | [refused](https://stellar.expert/explorer/testnet/tx/79962ee62a5b6d8b289681797dd2e5f96efa2856e4cb7cb8127975d842eb9005) |
| old partner | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/ff9202e2904a853e9bd3733b2af55d84e4ef1525424b3c3f8df6cc41f2fd533d) | [**works**](https://stellar.expert/explorer/testnet/tx/22e0ce6adf99e61d687cf32ec3d8b96bf2b22bec879c08747d9582c7274f7518) | [refused](https://stellar.expert/explorer/testnet/tx/f6dfe4f2aaf7fc55975e568a655fe356bbfb8b14c57597192040304caf6547ae) |
| anybody | buy from the old offer of the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/d0522b70241edf8314aed78acbba62eb4eeefd4f9da8b15c7936c2608fe03bd0) | [**works**](https://stellar.expert/explorer/testnet/tx/3f9519dac524f5a157a2ba48506d54437a1ce0cdee58ea92d76774c1d8db6752) | [refused](https://stellar.expert/explorer/testnet/tx/5e7ddb7b578bc11488401cbb0bf2cbc075a3140c8a6d843c2dc7888b3f71c92e) |
| anybody | claim the pot as a delegate of the issuer | [refused](https://stellar.expert/explorer/testnet/tx/9dc9c2afcf7183f7a975ad6536c5aa3907b43da915ba40aff20aab7b972e586d) | [refused](https://stellar.expert/explorer/testnet/tx/49a87beeec4b96d76a4afadb93a5103b0974d37ad6aa702a82ce44f428d90a1b) | [refused](https://stellar.expert/explorer/testnet/tx/b178b5bf78045ae323cff296aaecf6aa4dc348cb8055a4fa764a9ed2798cbc9a) |
| anybody | claim the pot by showing another admin | [**works**](https://stellar.expert/explorer/testnet/tx/38ab34a5ab7fffd24eac03751d1db1ee16f142ac259b3342dab0ab44de6ef6ce) | [refused](https://stellar.expert/explorer/testnet/tx/6cc6d69e6a1787a6aa5a9f5027ea78ca0d82fc9506f33a38296876bea9afa451) | [refused](https://stellar.expert/explorer/testnet/tx/df7d8f381a134299aab720c72f90bab37ee3d9f621c9e26d9719768d44bdbfee) |
| anybody | claim the pot by counting the units of all holders | [**works**](https://stellar.expert/explorer/testnet/tx/f809d30dff07763a7b608cf1d78e8a14c67c8171761fec16d6405d689a8b1a1b) | [**works**](https://stellar.expert/explorer/testnet/tx/e416149dd5a40e55a1fa049af5c582ee1cfb1341ed7ae7e7400b18f0588566cb) | [refused](https://stellar.expert/explorer/testnet/tx/6cc553415bc6a817f43101b6232d7dbd94886fdb103d8551fbc96b627391dec6) |
| new key | pay new units |  |  | refused |
| new key | give another key the same rights |  |  | refused |
| new key | mint through the token contract |  |  | [refused](https://stellar.expert/explorer/testnet/tx/a22d05d651625d20af36f6f66294b59e75ed780a31aedb0c16f06ad6acffe9c2) |
