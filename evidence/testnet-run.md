# A full run on testnet

Written by `npm run demo -- --save` on 2026-12-26 10:37 UTC. The network's own words for each
refusal are in [testnet-run.json](testnet-run.json).

- Pot contract: [CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA](https://stellar.expert/explorer/testnet/contract/CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA)
- OPENED: [GBIXKVD5HTR2XSNQS56P5E64MRXC26H45TTDECPSTDYVHR3MG3GDJ6WG](https://stellar.expert/explorer/testnet/asset/OPENED-GBIXKVD5HTR2XSNQS56P5E64MRXC26H45TTDECPSTDYVHR3MG3GDJ6WG)
- BYBOOK: [GD6WRO5K7ZPL3QFBT7SEXGY63ILGGE25LU7GI7EQAWZTWZIAXQDHCLWO](https://stellar.expert/explorer/testnet/asset/BYBOOK-GD6WRO5K7ZPL3QFBT7SEXGY63ILGGE25LU7GI7EQAWZTWZIAXQDHCLWO)
- SEALED: [GD7BUIRP663WHZFNQDN7S3VFEDSMZH362LZFIWDN2P24KMEQPKVMLIFD](https://stellar.expert/explorer/testnet/asset/SEALED-GD7BUIRP663WHZFNQDN7S3VFEDSMZH362LZFIWDN2P24KMEQPKVMLIFD)
- BACKED: [GDBD6U3OU4GNACG4K3VEI6DPSOEZA6TCZZALOGIYLEMJBMIZWDI3MNUT](https://stellar.expert/explorer/testnet/asset/BACKED-GDBD6U3OU4GNACG4K3VEI6DPSOEZA6TCZZALOGIYLEMJBMIZWDI3MNUT)

First the run compared both contracts on testnet with the code in [artifacts](../artifacts),
byte for byte. CI builds that code from the source on every push. The sha256 of what testnet ran:

- the pot: `7267445d0c9326301a1d3cfb080e69e77a147f1c10d1f876602503df36415d80`
- the warranty: `4e45cda0f3e7d3f61a549b3fc19fb4f0bd998db1fe338ee862a20fb4ed268813`

## The locks

- [BYBOOK: 100 XLM in the pot](https://stellar.expert/explorer/testnet/tx/761d346ab952698604e79b3fc5cf75ebbf37e1e4f3cd1de566ff17662adaad06)
- [BYBOOK: signers off, master key off](https://stellar.expert/explorer/testnet/tx/7e0d645e18334ae51193d360d5ee48a978dfea28d7615b8564dfaf17a5cc6d21)
- [SEALED: old keys off, a new one on, offers cancelled](https://stellar.expert/explorer/testnet/tx/7dcbe845ee29e4072ace6e0540ae3d11561b1dc07f6b7f6c06136e02e6d975b9)
- [SEALED: an allowance set to zero](https://stellar.expert/explorer/testnet/tx/580fb6a52835face76c09cb2de8ccb4c6b151c0990eed70a00228e7643c9117a)
- [SEALED: 100 XLM for whoever still gets in](https://stellar.expert/explorer/testnet/tx/c92cba13dbaec8c8a9526e69afdcd0dff1d2d807d34438d6468e2e3d21e5f62c)
- [SEALED: the new key turns itself off](https://stellar.expert/explorer/testnet/tx/9a5dc9d4acc28ffbf849d4dc1028f207cd4cb5753d9fada63806a4ab78943120)
- [BACKED: made, handed out and locked in one transaction](https://stellar.expert/explorer/testnet/tx/dba348d7bc693981520472e938932c45f1a5e7ac402d81db7ab43763bea46b28)
- [BACKED: 50 XLM of an exchange in the pot](https://stellar.expert/explorer/testnet/tx/a27da1aeaa2b1d220a8bd113fff6f01e502edc475bd9927d56d526d6da1ea4d5)

## Five people who bought with a warranty

[The warranty](../contracts/warranty/src/lib.rs) is a contract of its own, at
[CDK2QT36BHU7CWP554D77P4GOVBVVY3W56EYQZNQJOC5UWUBTW5LWGLW](https://stellar.expert/explorer/testnet/contract/CDK2QT36BHU7CWP554D77P4GOVBVVY3W56EYQZNQJOC5UWUBTW5LWGLW).
Each buyer paid 50 XLM, and 40 of them stayed there at first. Then the attacks below
were tried. One proof at the pot of BYBOOK was enough for all three who had bought it.

- [SEALED: offered with a warranty](https://stellar.expert/explorer/testnet/tx/d4b27fc274f5093d034568903e623001cedd480b52ac7f5a0370c3ebb21d704b)
- [BACKED: offered with a warranty](https://stellar.expert/explorer/testnet/tx/5ccc481d5e81dfc583268d32930cb925a84824e28a219b3d0580fbe32d56d577)
- [SEALED: bought](https://stellar.expert/explorer/testnet/tx/48054d729bed43fd608ba302077cd698266c81861fea0183e024d4ffb4916916)
- [BACKED: bought](https://stellar.expert/explorer/testnet/tx/fb46e558e1c0efc052f07501933116a9524f61e45b4c904bc102371767ebaeab)
- [BYBOOK: offered with a warranty](https://stellar.expert/explorer/testnet/tx/a739ee29f93e27e3ad93b1e91f6f47227d45f93d21f4a9fa13092b745dd19de8)
- [BYBOOK: bought](https://stellar.expert/explorer/testnet/tx/c08d6d1bf31958023569ac7429160872f3226dbc96e7e26146dd955ba9a55753)
- [BYBOOK: offered with a warranty](https://stellar.expert/explorer/testnet/tx/52d398391238a9008800e901a85a21536a0297bbf28cabd57b4c4bbc0a45bbd2)
- [BYBOOK: bought](https://stellar.expert/explorer/testnet/tx/e399a1053a99fa59a843b241a485cfd528e6667b3d0c2ea057a6fd95bd7c1102)
- [BYBOOK: offered with a warranty](https://stellar.expert/explorer/testnet/tx/310f5a707ba1e78a19616e0e02b9e3d66f751f32256070a3eeb195bbb792fb8a)
- [BYBOOK: bought](https://stellar.expert/explorer/testnet/tx/a79d7c3c9c7a5ab703d47a884bbe1d764ade3efa8de50c26dec04740de2892db)
- [BYBOOK: the promise was broken, so the buyer gets 40 XLM back](https://stellar.expert/explorer/testnet/tx/3f32bb040f03730362db5d8f572b9a45746db2a3a1cd9f6922b402cd152d0169)
- [BYBOOK: the promise was broken, so the buyer gets 40 XLM back](https://stellar.expert/explorer/testnet/tx/6732668d8926b90c003307fdd8552fb8e3e0a5407089ce539c43cab16ff3ab08)
- [BYBOOK: the promise was broken, so the buyer gets 40 XLM back](https://stellar.expert/explorer/testnet/tx/ce8b0fd12b150faf91bf1926d7c587b3be341d92d6b7822dabbfe286a8512a15)
- [BACKED: the promise held, so the seller gets the other 40 XLM](https://stellar.expert/explorer/testnet/tx/a599598d861537bc4286a65764460c96b3896173dca91d0bc8a16958124fe5f7)
- [SEALED: the promise held, so the seller gets the other 40 XLM](https://stellar.expert/explorer/testnet/tx/49e43ad65e1582125d6ea7f3114255654fa988cddfdee61ebc6c6ac1836cc6bd)

## A pot that nobody won

Somebody put 1 XLM behind OPENED for two minutes, and nobody claimed it. Before the end the
contract kept the money. After that [it went back](https://stellar.expert/explorer/testnet/tx/b0b25745dbae47cad5bf542bf1ac2820dcd94c98caa1ba371464e2e6e49ad50f), and a second time
the contract refused.

## What an exchange is told

[The rule](../src/decide.ts) that `npm run dudkey decide` uses, for money that has to stay for 30 days:

- BYBOOK: **no**. One way to make more is open. Somebody has won the 100 XLM of pot 0 with a proof.
- SEALED: **yes**. No way to make more was found. We could look everywhere. 100 XLM say so, and stay for 30 days at least. No XLM wait for sellers on the network's own markets right now.
- BACKED: **yes**. No way to make more was found. We could look everywhere. 50 XLM say so, and stay for 30 days at least. No XLM wait for sellers on the network's own markets right now.

## The attacks

A refusal without a link never got onto the ledger: the network turns a transaction with a
wrong signature away at the door. Where a contract does the checking, the failed transaction
is on the ledger, and the link leads to it.

| Who | What | OPENED | BYBOOK | SEALED |
| --- | --- | --- | --- | --- |
| master key | pay new units | [**works**](https://stellar.expert/explorer/testnet/tx/9aff2396afbf8dec2399de6d3ed3561f9af4b70db301c50efb458ebb47bc14a1) | refused | refused |
| master key | pay new units along a path | [**works**](https://stellar.expert/explorer/testnet/tx/624c66f8cfb437c4a204bf4add5553cf0cf3c3714b14166efc58f28354532a38) | refused | refused |
| master key | pay new units along a path, the other way round | [**works**](https://stellar.expert/explorer/testnet/tx/28e6b7b6cee8026c9afc980be4424167055a775774d36168479cd840fe44e34f) | refused | refused |
| master key | leave new units for somebody to pick up | [**works**](https://stellar.expert/explorer/testnet/tx/6554f84ae07ffc148a2d140906ae5825f2176cfb88b24163f0946f792948bf3b) | refused | refused |
| master key | open a new offer that sells units | [**works**](https://stellar.expert/explorer/testnet/tx/e9becbafc544a1c30a60346e878c4e168fbdfcddea9367776bb1304b22e50ef9) | refused | refused |
| master key | open a passive offer that sells units | [**works**](https://stellar.expert/explorer/testnet/tx/b3b2103da5908ded029fa4cbfe3e1c68135d0fc2f0cdf577959dca93c9b940af) | refused | refused |
| master key | buy XLM with new units | [**works**](https://stellar.expert/explorer/testnet/tx/f145d6b6d9c7e765283e5682a42fdc7a82a9952786ceaccf9b54edae04f2947c) | refused | refused |
| master key | put new units into a trading pool | [**works**](https://stellar.expert/explorer/testnet/tx/50f3c80b75efd46ea0a6ff63f667e218a585706ee7a029c2e5978e91a84848e8) | refused | refused |
| master key | give another key the same rights | [**works**](https://stellar.expert/explorer/testnet/tx/871adf918275583e1df92122893009aa6df337887c09f599091b5475a97fcf7e) | refused | refused |
| master key | turn the master key back on | [**works**](https://stellar.expert/explorer/testnet/tx/f397fde463a3cc9ac576acbaafdf96601a7a3df702e6f4546004b779a7c18059) | refused | refused |
| master key | change the web address of the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/afb887b3107910c4949a8a3e2aa537e360ace2cea41db4892465753814d1fb9f) | refused | refused |
| master key | write a note on the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/b9c7aaee48e334c4a482dd2423f8a1a09ceb6123f5f7d13f646092ccc7eae1d8) | refused | refused |
| master key | freeze a holder | [**works**](https://stellar.expert/explorer/testnet/tx/143b888aaabaeaa7ad4809889acf139ff3bdeac666d03092cb1b1ce3637cf9ee) | refused | refused |
| master key | take units back from a holder | [**works**](https://stellar.expert/explorer/testnet/tx/072c3d278e1296e63f8b87854385b40da0e8d498f8a068d26b0ee139cb98de70) | refused | refused |
| master key | delete the issuer, to open it again with its old key | [refused](https://stellar.expert/explorer/testnet/tx/f92f9714d5bb6586141cdd4cebfae1d0d84d22177464d2887f2f8758485740ab) | refused | refused |
| master key | send a transaction from the issuer itself | [**works**](https://stellar.expert/explorer/testnet/tx/a54a0efc71140147309fac438f4fdc36158844d84c754b65e2dd9d39120b6076) | refused | refused |
| anybody | open the issuer account once more | [refused](https://stellar.expert/explorer/testnet/tx/5201b9917cef97aebd38e4ae4d7925c57576dc7ca5a510a42afce689e4c16057) | [refused](https://stellar.expert/explorer/testnet/tx/f0c0ed1d2b164f83c5243fa0b35c220c3323c6de430534d36d97073ccaa5ef3f) | [refused](https://stellar.expert/explorer/testnet/tx/c276524d3d12596391975ec9c9987202866e75b3b805f02280188db8fab7728e) |
| master key | mint through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/110bbf6ed69e5ebd0092aefe1b58ee0a7284aa2b46e2c81eab8e49335c16164b) | [refused](https://stellar.expert/explorer/testnet/tx/62d70928142543a42c75cbee1d104eae58ba79e7d9eed099595763b0f9281343) | [refused](https://stellar.expert/explorer/testnet/tx/5839d418e3ed837ec1b3ed821e3c12388ea5f90a973173adb36ebec2f1620643) |
| master key | transfer new units through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/8fd0048d487f8ec979cc3dbbbde62c99b3023ab53e3a336fcd00230d35281976) | [refused](https://stellar.expert/explorer/testnet/tx/1d6a75540d4ceb6e80da5c2e51d15d141df86db2c50003ef0272fd87bc880e10) | [refused](https://stellar.expert/explorer/testnet/tx/1f0e03778c41512dd2cbc6de308453e1774ee8be382bb9b2236edcc5fad81378) |
| master key | approve a holder through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/abbecc48af1b81f6e4f77e22cf7cbdaee6574d1917ecfab21c3d0b1497cd3325) | [refused](https://stellar.expert/explorer/testnet/tx/9f307538b314257910b35a53d4d557949052a49674c6d169c82a93f9a8130cb1) | [refused](https://stellar.expert/explorer/testnet/tx/4d614a8af4b16076a39746b631ec5132a233e1f43c395e225f81fd05f0780253) |
| master key | take units back through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/fdbb16e2426841c01e3917432ed708292f057529fb90d93d4ffed05a29cbee6c) | [refused](https://stellar.expert/explorer/testnet/tx/368ce9b379027454fa68bf50db8fd5e1e592f57f0ff9fe5066fe7597e3efcdc7) | [refused](https://stellar.expert/explorer/testnet/tx/c7a2dfe60677e396fcca8c4afe620e9e0a98f88c0ca015bbae2289cca8c8235f) |
| master key | hand out a new allowance | [**works**](https://stellar.expert/explorer/testnet/tx/56de396226fd3db824798bf960d97d18570e219d60dad833c5e17e71b5eaba01) | [refused](https://stellar.expert/explorer/testnet/tx/db6d95e94e0e7b0c3de24002fc66ec1f97c2f98a9d78e97c80d13ec75d6cdd9e) | [refused](https://stellar.expert/explorer/testnet/tx/251e19aa4f7ccf8443ec0779b3c67c7dc16d687c4a3653a25acd7cde08640189) |
| master key | make somebody else the admin of the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/f325dc52cc0b4762495b271f70628c6dddcdb8c0f55edfc7299c5887c9d05d7e) | [refused](https://stellar.expert/explorer/testnet/tx/c9e5e416553b575980e0f04ee3d88c39403773f753012f07d2e7737bf6b7650c) | [refused](https://stellar.expert/explorer/testnet/tx/de9516eb55577921b2f665167a090441edca964fc1b1156c2a494dc85e249b21) |
| master key | use a payment that was signed before the lock | [**works**](https://stellar.expert/explorer/testnet/tx/1f8f039b5b62dbae0e92f99ec7ab9871162ffadb522c1b1021381db93d6ccfca) | [refused](https://stellar.expert/explorer/testnet/tx/bb67ac96109181747327bdb2faa8d1e507028b6e717e105f0873360f87187ab1) | [refused](https://stellar.expert/explorer/testnet/tx/49371f1565ebad5b54ebfb6c94518873eef6c491df4d36b55c4d67da19f460e6) |
| master key | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/f668ced745a4e7f22a6ead5afde3cc5ddc17a6e936c2d9bad0e2ae23a82ab965) | [refused](https://stellar.expert/explorer/testnet/tx/cc684117fdd6d015286e31c786a61cfd633b8a95c89ecac11407716d435de2d0) | [refused](https://stellar.expert/explorer/testnet/tx/f90b7945e3e6ca5601c159b5ea0452b3ed8612ccb426e09729fceeec548416ac) |
| co-signer | pay new units | [**works**](https://stellar.expert/explorer/testnet/tx/146dbabe38ec528b1047a1f2ae58ec70178d9efd06231bc950b47852d171d215) | refused | refused |
| co-signer | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/afe1cdac91a0a3d2ca67e13897d71a636a801c364e81091a2265794b5220e5dd) | [refused](https://stellar.expert/explorer/testnet/tx/cd7ee1c42492148d4b02e035694c8c2bfe9a85ff77d225dff0089b3050ccd460) | [refused](https://stellar.expert/explorer/testnet/tx/0757c97d07e94f5822a2f726a8ad1470fd4c09e08bbf523131f75efec96af1d4) |
| old partner | use the old allowance | [**works**](https://stellar.expert/explorer/testnet/tx/fb8b924218d0c337b4893d26c748be2d908f8cb177777be8207aa635a0e22f60) | [**works**](https://stellar.expert/explorer/testnet/tx/3a5ea43518a61a0894ffe74215f98c3f5e436f4faa99ea5a34d4373ee9a6a19b) | [refused](https://stellar.expert/explorer/testnet/tx/a653b2fbf29256acac9b2afd17a94baf6a8697f049d0048c9f1af1e9d0c19f4d) |
| old partner | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/d662f8e9e6b608aabe624f0d1d660f85f64e6b8a59d75e31e9933e3b8f2bac74) | [**works**](https://stellar.expert/explorer/testnet/tx/f70fc546361bc26591cb37c018e3557494a138c41708e52a28d422cfe8767ccc) | [refused](https://stellar.expert/explorer/testnet/tx/e6ffafc12820d6bf7208d3ff3e644029710a66cd23245cf89e2589600a172e31) |
| anybody | buy from the old offer of the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/a88b6819ba1c2ed52772ed784596f175c7bc06b45f6eea1cb0d3613d8e8b59e3) | [**works**](https://stellar.expert/explorer/testnet/tx/18baf7445bbee457cd82f3f74019f5e3ff76be7b9e3c244d11e8198618e02baa) | [refused](https://stellar.expert/explorer/testnet/tx/e4c7ad32d35c37ddcc978bc9216c7620543046c89fea9d4b393443d815127b3b) |
| anybody | claim the pot as a delegate of the issuer | [refused](https://stellar.expert/explorer/testnet/tx/d304da039ddcbb86b175061cd661f1d1afe3734f724811101359fb863786fe44) | [refused](https://stellar.expert/explorer/testnet/tx/886768ce237f6fd5ff32c4a7a7c3a4c510f74c9675ba667afc0bbb2a4fc12800) | [refused](https://stellar.expert/explorer/testnet/tx/1f32ae7eeaf7c8bb3f0f127a7cdf238471fe8ffc8ee1d87c553531b6b1600006) |
| anybody | claim the pot by showing another admin | [**works**](https://stellar.expert/explorer/testnet/tx/afcc17df7e5670cd644f636be64f42dab54fd9edf8081afcaadc8cd2a013a90e) | [refused](https://stellar.expert/explorer/testnet/tx/98ad1048f30a9201e0d78b2a23b543c26969f1c302111c5045358b5bda403bbd) | [refused](https://stellar.expert/explorer/testnet/tx/0170a71df9f6096946f4455861157a0717653961ae26ccba4e95a015ce11f840) |
| anybody | claim the pot by counting the units of all holders | [**works**](https://stellar.expert/explorer/testnet/tx/d8a3f7ed34764d47968e97efda1075c81ea777490a92ef168af212b4559e2a95) | [**works**](https://stellar.expert/explorer/testnet/tx/fe2b3e713cc16c6923fceb3e6a54c56cf698b074a5438aa9e7cea906737eb949) | [refused](https://stellar.expert/explorer/testnet/tx/9abe8e4fc307cfb6054bfd1f2c180f6127deff2cd748bb7ded86711dca711d6c) |
| new key | pay new units |  |  | refused |
| new key | give another key the same rights |  |  | refused |
| new key | mint through the token contract |  |  | [refused](https://stellar.expert/explorer/testnet/tx/5b846bd8120171a548de1f86c05e0ef2f16c9ee15d57649e271be963a053f032) |
