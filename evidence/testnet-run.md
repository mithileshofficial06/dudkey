# A full run on testnet

Written by `npm run demo -- --save` on 2026-12-25 00:03 UTC. The network's own words for each
refusal are in [testnet-run.json](testnet-run.json).

- Pot contract: [CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA](https://stellar.expert/explorer/testnet/contract/CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA)
- OPENED: [GAUWIRI2RE4P3RK3ZNZSSXNH5RVTLTQOC2VB6HFNNIGUFQTOTHUCZYGS](https://stellar.expert/explorer/testnet/asset/OPENED-GAUWIRI2RE4P3RK3ZNZSSXNH5RVTLTQOC2VB6HFNNIGUFQTOTHUCZYGS)
- BYBOOK: [GBI67ODV7H72GGISQ776M6PYHXDEFXAX4GJ575V6QNXYJBWR4VKMQZSX](https://stellar.expert/explorer/testnet/asset/BYBOOK-GBI67ODV7H72GGISQ776M6PYHXDEFXAX4GJ575V6QNXYJBWR4VKMQZSX)
- SEALED: [GD2CR4UW4AZ4XEWEG3TQ6CCTNW3FZKXA5WK4NKQQSWPUCTA25QCLRCVX](https://stellar.expert/explorer/testnet/asset/SEALED-GD2CR4UW4AZ4XEWEG3TQ6CCTNW3FZKXA5WK4NKQQSWPUCTA25QCLRCVX)

## The locks

- [BYBOOK: 100 XLM in the pot](https://stellar.expert/explorer/testnet/tx/b7deea94476ed9a4cd9fd0720a1b325de7ba2e2830918884b47aad5645e86c4e)
- [BYBOOK: signers off, master key off](https://stellar.expert/explorer/testnet/tx/f7b59afbc9ba97757ba5f3b1f73fb7da334561e920c86298632a184f3099465b)
- [SEALED: old keys off, a new one on, offers cancelled](https://stellar.expert/explorer/testnet/tx/ab83dc084cd326c31325e7b5b20d566364ff32672ff7484a768063a21e1739ca)
- [SEALED: an allowance set to zero](https://stellar.expert/explorer/testnet/tx/f42e708acbf39f67957c7952d96e78d170bab35600a938a34ab9c4096eda4083)
- [SEALED: 100 XLM for whoever still gets in](https://stellar.expert/explorer/testnet/tx/640279d6c45cb8dc934f71d84cd1750526f4f9ad64ab35a43aae6a641260a103)
- [SEALED: the new key turns itself off](https://stellar.expert/explorer/testnet/tx/02cec8a77f0187cee93e356f0295358e15742a23d1147e9202dcb45c477a825f)

## The attacks

A refusal without a link never got onto the ledger: the network turns a transaction with a
wrong signature away at the door. Where a contract does the checking, the failed transaction
is on the ledger, and the link leads to it.

| Who | What | OPENED | BYBOOK | SEALED |
| --- | --- | --- | --- | --- |
| master key | pay new units | [**works**](https://stellar.expert/explorer/testnet/tx/47c5136700a3a6bd6584a130265e54e04724dbd20bd6d0afabf4e157e8a82805) | refused | refused |
| master key | pay new units along a path | [**works**](https://stellar.expert/explorer/testnet/tx/d7fe2667ff8f9e8cd2cfb080447db6a70d4a866550db8921720fb25a3de7901b) | refused | refused |
| master key | pay new units along a path, the other way round | [**works**](https://stellar.expert/explorer/testnet/tx/39a33df627cc4c325cd68443d4db566a23563a57a8f0ec8c856e5beed05fe5d9) | refused | refused |
| master key | leave new units for somebody to pick up | [**works**](https://stellar.expert/explorer/testnet/tx/cc15d564255d672d012b8c3b1c195515ff0c40d4ee805c5118867970d50a8538) | refused | refused |
| master key | open a new offer that sells units | [**works**](https://stellar.expert/explorer/testnet/tx/7a14c22cba65e7fb88bdc5bddae2ee7b2469895c9dbc8d1a0b21e64eb39b2929) | refused | refused |
| master key | open a passive offer that sells units | [**works**](https://stellar.expert/explorer/testnet/tx/c46228e5e6e1dd99db632a5a3cb2c993bf5b7e922d815884687acb8ea13f4b4b) | refused | refused |
| master key | buy XLM with new units | [**works**](https://stellar.expert/explorer/testnet/tx/c180b4b19e3c2e78362a97c8c2e6737c99ff09fc010f019c6a675f520d489905) | refused | refused |
| master key | give another key the same rights | [**works**](https://stellar.expert/explorer/testnet/tx/a4ae3a1593b7ddfc07a9e43e0f08a2d2a22b3553b3a49b0e8e18d0be1b1fa445) | refused | refused |
| master key | turn the master key back on | [**works**](https://stellar.expert/explorer/testnet/tx/bd61b084ac043f1d9aadd57649a7591413e9bc79eded54330ac60126a5149482) | refused | refused |
| master key | change the web address of the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/363a74a6f3f8a554ea677b420f8331b60744620dedded7663cdfd36c9c3ea45c) | refused | refused |
| master key | write a note on the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/c5d1395e570ada9cfaef4aeffa30770f10ef612a2f652817f49740a61b75b856) | refused | refused |
| master key | freeze a holder | [**works**](https://stellar.expert/explorer/testnet/tx/22695a1949f1a0d03110a65a86cccf4b20117721194368f8b868d61726f06624) | refused | refused |
| master key | take units back from a holder | [**works**](https://stellar.expert/explorer/testnet/tx/5c329a46a4b801ed52062cc55058893466cae3fb7d72bdf545e5c8889e2837c0) | refused | refused |
| master key | delete the issuer, to open it again with its old key | [refused](https://stellar.expert/explorer/testnet/tx/a604b8d5c352ad98fc0b4af3ef3226add62129b1a95c02ddc7d5967cc693fde5) | refused | refused |
| master key | send a transaction from the issuer itself | [**works**](https://stellar.expert/explorer/testnet/tx/a8cee2e2585d7c637477741d5390097c875ff4698fa1408322b024871c7e07aa) | refused | refused |
| anybody | open the issuer account once more | [refused](https://stellar.expert/explorer/testnet/tx/7aeb740f0f2807ceb6462ff3d03afd68ed3c8afd65f988b669be9eacdc81501c) | [refused](https://stellar.expert/explorer/testnet/tx/dc1458498d97d89ae3fde03c52d35b4574536c1ac91ee4ddae5a436ee5f3e3cb) | [refused](https://stellar.expert/explorer/testnet/tx/c8f8ea590c27edc7f95de90c657670bb2de74af01567da20caf1724768443684) |
| master key | mint through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/a725b02b1e9895f3dd8fe8ba7196d9169253eb465cfb0655f465a630ea1a52bb) | [refused](https://stellar.expert/explorer/testnet/tx/a8079adbe08dd4d3e74faa049efb1ba1436620e776f0b1b090a16e5575c790ad) | [refused](https://stellar.expert/explorer/testnet/tx/6f4d2297d947e6c93df156ba246e0a4024e9fa1ddc753e6090125280f0ba97e0) |
| master key | transfer new units through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/9a49a41bca234fe40dae842c2aa01c175eff916e7d6ebca4d13ae161982ff3e2) | [refused](https://stellar.expert/explorer/testnet/tx/dd3129cb257d4e5e3ff58ba07a55fc6287cda95832cba5ea8c675978d4aa7308) | [refused](https://stellar.expert/explorer/testnet/tx/0c232852c2e00a12e07eb986649cece92f5a78dda4df3c80497c4216ea4d4177) |
| master key | approve a holder through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/e5ad781de3e30c0a882bc751aa5fdc8378db6956c5674ef66aa53e211b447d36) | [refused](https://stellar.expert/explorer/testnet/tx/ae60e583d820b1a575aed7fed7a6fa5ed33cad8b0b2ea8baec9b0582acfb78ca) | [refused](https://stellar.expert/explorer/testnet/tx/a4f2ee3cdbdd9c05c6b0ceafe1e72af822a0cc3b3c6458ebae8c56c9ba67b7ad) |
| master key | take units back through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/42821f41cfef6a433a57be93f1ee9ae293d6fde0335b1006e9ec367eb2ffbfd3) | [refused](https://stellar.expert/explorer/testnet/tx/19ffd8e78d473b5f88baced6c588f589e790da3fdb74b83187b38a93304aa190) | [refused](https://stellar.expert/explorer/testnet/tx/033aafe463b52ab9b50c287b90d2bdee334289c819e3eac02cdd8190056a6a62) |
| master key | hand out a new allowance | [**works**](https://stellar.expert/explorer/testnet/tx/0b873f26e9c42f31ec5a46fa55323ffa7d2fa295be0bccb04a8a45e6fbddfc2c) | [refused](https://stellar.expert/explorer/testnet/tx/cd13f143b40bf9cba3d8819d2a182c8c56ca1e76260fe02e29624daf49640695) | [refused](https://stellar.expert/explorer/testnet/tx/90f4dfc51aa9b2aa67de1eb18195c9e094f98a55dffbc5a08ba62fc7ca13f284) |
| master key | make somebody else the admin of the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/0abbb493c391ede477252478d84ac2b6315e7b7a5d86cd29c560f45dfbcd3445) | [refused](https://stellar.expert/explorer/testnet/tx/e635400ce5b0040322ccd47966ef2b560dbbdcd3f43965206484a05648b90944) | [refused](https://stellar.expert/explorer/testnet/tx/b21c4ee9b34c94f320bffae03d19db59d6da512172192e1cb25af122a4c75c85) |
| master key | use a payment that was signed before the lock | [**works**](https://stellar.expert/explorer/testnet/tx/67495438f62a2bbdaba5aee19a36a440dd7c8bb15dfd1b81281837f46aaff03b) | [refused](https://stellar.expert/explorer/testnet/tx/04267f191fefc5b257e25508ee8cb8c03cb021d87420ab630b85beeb51293554) | [refused](https://stellar.expert/explorer/testnet/tx/a848a60343e4717c8d57b581e30f542bae99d64ebc5150a094ecfc6f26bd5920) |
| master key | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/921805a739bbefb818de024a7b6a287e0b0aad74c13ec4a689aeea886a30efb0) | [refused](https://stellar.expert/explorer/testnet/tx/c84fadb8ae1e8b04bb65123a1dc89423f401f7d75caf185d445b08db6e56ee50) | [refused](https://stellar.expert/explorer/testnet/tx/9ac7d3de7a704970d1673655220dd5336d3c5c2bc3e76c9c3491d23f4f774de3) |
| co-signer | pay new units | [**works**](https://stellar.expert/explorer/testnet/tx/7c5c8818775c1ae969fdcef2b184cca58cf400d071b8f706f26cc1b436533eef) | refused | refused |
| co-signer | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/9d8c7793c05ddce2bded56589320c10cb9fef055ecafa99874665b051ecc8279) | [refused](https://stellar.expert/explorer/testnet/tx/3769a830bfbdd5539e2e3cf2cc91a3433c31de41c6be58edde8a7af390f906d0) | [refused](https://stellar.expert/explorer/testnet/tx/6bd1ebe63cdd4011a4d39c2427110626e2d349dab68d2ab6d9757aa8d4bb64cd) |
| old partner | use the old allowance | [**works**](https://stellar.expert/explorer/testnet/tx/cad9bcc5bbf3808225843f8cfbf784ecac644fbf2b9b3e7b0d68fdb48580999a) | [**works**](https://stellar.expert/explorer/testnet/tx/02ad8a22a4178cbd3d57730aa471c4d41f4489bd5a6eafdd1510796f940f5122) | [refused](https://stellar.expert/explorer/testnet/tx/8e74c74e3dab04ffff78836a578f44b0338c2f25d8b83f2d38063473ab0c6802) |
| old partner | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/117c015332876cc60eb988f2b816ec1e27cf808c06e560a3ed25571974d3394d) | [**works**](https://stellar.expert/explorer/testnet/tx/eba3f9397a3d5af2d4dd06d35f9e374a9ff8b32f7aa12d10421c31f1999a47f2) | [refused](https://stellar.expert/explorer/testnet/tx/1cbf47d7e6988802421c8d4ec87fae71586c674032bc196fed1519ef1a253e74) |
| anybody | buy from the old offer of the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/c7026f5e018056070dd4f4d639ce9435f06ce0a0d22e43273dcbaf46af0e0654) | [**works**](https://stellar.expert/explorer/testnet/tx/ce3f4b9805ac23cb90aa549478e8088cc94a1ac621c6ccf959f4ac168f5c50ce) | [refused](https://stellar.expert/explorer/testnet/tx/dcd180080a0be648472ee5d72131e95a52029f7a386e50fe0e26515cc7772438) |
| anybody | claim the pot by counting the units of all holders | [**works**](https://stellar.expert/explorer/testnet/tx/b516cde1d7e8fc4084642b764959788ef2170b018de42f7f9353406def725962) | [**works**](https://stellar.expert/explorer/testnet/tx/8b8bc06256321d329d824633b5eb8b5e3045543d56778a1ce7752cf825d1558b) | [refused](https://stellar.expert/explorer/testnet/tx/33938d32575b313ab17c7afeb91c9a11b7f0dcda3d8c513752a5eb7e5759a990) |
| new key | pay new units |  |  | refused |
| new key | give another key the same rights |  |  | refused |
| new key | mint through the token contract |  |  | [refused](https://stellar.expert/explorer/testnet/tx/0dfaf4d89af48ea2235d81c8617a01b4c736a9c0939fcecfabb4d5f085023adc) |
