# A full run on testnet

Written by `npm run demo -- --save` on 2026-12-25 10:01 UTC. The network's own words for each
refusal are in [testnet-run.json](testnet-run.json).

- Pot contract: [CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA](https://stellar.expert/explorer/testnet/contract/CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA)
- OPENED: [GCEXFY7POUTVZ2VGKUEVWIZEDBZV2KA4OK4YLH27KVJ2NYW3ATGJI2OA](https://stellar.expert/explorer/testnet/asset/OPENED-GCEXFY7POUTVZ2VGKUEVWIZEDBZV2KA4OK4YLH27KVJ2NYW3ATGJI2OA)
- BYBOOK: [GBF55J6WPTORJIEPGJ4WW3SJ4G24V3TLA5O463XIYFZNI6RREXFNM6LM](https://stellar.expert/explorer/testnet/asset/BYBOOK-GBF55J6WPTORJIEPGJ4WW3SJ4G24V3TLA5O463XIYFZNI6RREXFNM6LM)
- SEALED: [GAFRAVZH2NYWYKP2D66EUKRMAJRC4SYWJM56RTY76DQXKXSJ43EVA2GY](https://stellar.expert/explorer/testnet/asset/SEALED-GAFRAVZH2NYWYKP2D66EUKRMAJRC4SYWJM56RTY76DQXKXSJ43EVA2GY)

First the run compared both contracts on testnet with the code in [artifacts](../artifacts),
byte for byte. CI builds that code from the source on every push.

## The locks

- [BYBOOK: 100 XLM in the pot](https://stellar.expert/explorer/testnet/tx/c07f5cf30e6e8af0b8b1ead0f964ce713d69b9b3dbf47123c0adb0d276671c80)
- [BYBOOK: signers off, master key off](https://stellar.expert/explorer/testnet/tx/1afa31ce65bc24a6587bbec77c3641abd692c3f49a609971fd389b4cc648c989)
- [SEALED: old keys off, a new one on, offers cancelled](https://stellar.expert/explorer/testnet/tx/21c3b7325301c2086da3e624aefc08ba26efc50bfaa45064eb58cb8ae981c00a)
- [SEALED: an allowance set to zero](https://stellar.expert/explorer/testnet/tx/ffb219d318e93b0dff25504a15afc1d3bf111220d5e678d82178dcaf08ad4a6b)
- [SEALED: 100 XLM for whoever still gets in](https://stellar.expert/explorer/testnet/tx/36e2eaa62546c0c93c852a87d818d98081086e207315456260e3120a8e2118fd)
- [SEALED: the new key turns itself off](https://stellar.expert/explorer/testnet/tx/bc1fe45ec05032be137316adf308746bb8ed3c21db5847a1a8c0e9de87af8b7c)

## An exchange that relies on the pots

[The desk](../contracts/desk/src/lib.rs) is an example, at
[CCNF3Y65QNOYTLUJ5ASJHVNEBD4HGYMLTSEJHONXZLDWQJUSCMPSZISP](https://stellar.expert/explorer/testnet/contract/CCNF3Y65QNOYTLUJ5ASJHVNEBD4HGYMLTSEJHONXZLDWQJUSCMPSZISP).
It would not take OPENED, because the issuer has put nothing in a pot. While the money waited
for the other two, the attacks below were tried.

- [BYBOOK: 10,000 BYBOOK for 50 XLM at the desk](https://stellar.expert/explorer/testnet/tx/155799ad75269a2e2856287b3617a26f744c349837e628c7fa6f5bb06d478c26)
- [BYBOOK: paid](https://stellar.expert/explorer/testnet/tx/cb9973e33558098f71156bc0eed589fec49ea8a98c38368fb3a2ac0280ed1dbd)
- [SEALED: 10,000 SEALED for 50 XLM at the desk](https://stellar.expert/explorer/testnet/tx/a47becf0ccb290e0205397e203aabf81bfdc4dd736b158e368e59289ccd3ee6e)
- [SEALED: paid](https://stellar.expert/explorer/testnet/tx/b8c14772ee4e7866c9f42aa522ed40095d6c018256dbbb9e0b81e48fe652deb4)
- [BYBOOK: the pot is gone, so the sale is off and the buyer has the money back](https://stellar.expert/explorer/testnet/tx/0bfb338e81a8a0cf228e5a18f62ce45c5ad0c835b6d28443c24ce8a0adebef7d)
- [SEALED: the promise held, so the buyer has the units and the seller the money](https://stellar.expert/explorer/testnet/tx/7e34732af077a189ee8adec13d2b9963f849175c335b39ef1b0c3b737ce88590)

## A pot that nobody won

Somebody put 1 XLM behind OPENED for two minutes, and nobody claimed it. Before the end the
contract kept the money. After that [it went back](https://stellar.expert/explorer/testnet/tx/7ddd256d09bf704a17698600148b4d07aba4960c89ea973aeb66b5bd51375777), and a second time
the contract refused.

## The attacks

A refusal without a link never got onto the ledger: the network turns a transaction with a
wrong signature away at the door. Where a contract does the checking, the failed transaction
is on the ledger, and the link leads to it.

| Who | What | OPENED | BYBOOK | SEALED |
| --- | --- | --- | --- | --- |
| master key | pay new units | [**works**](https://stellar.expert/explorer/testnet/tx/7c19591f8355e546efedfff1584b5c435cfff12335e79a1a8c9117281e3709a7) | refused | refused |
| master key | pay new units along a path | [**works**](https://stellar.expert/explorer/testnet/tx/d652ac2d75562256bb0e60cebe987da6f30b248aafc6573bfc6ad410d1d74a47) | refused | refused |
| master key | pay new units along a path, the other way round | [**works**](https://stellar.expert/explorer/testnet/tx/422569657d9a7c07bb7313da881e9ceceb64d0ff7ac7a1ffbf06d201a123355d) | refused | refused |
| master key | leave new units for somebody to pick up | [**works**](https://stellar.expert/explorer/testnet/tx/a075ae5c7866dc044aaeb34eb34397c7a2c2d0b5448bf40c16e153b6a8b74301) | refused | refused |
| master key | open a new offer that sells units | [**works**](https://stellar.expert/explorer/testnet/tx/bf1ef994fb6bfb652cec6725227dded45cf5868bea40afdb0e7d2c6ac1db858d) | refused | refused |
| master key | open a passive offer that sells units | [**works**](https://stellar.expert/explorer/testnet/tx/213d4f85b47f8949e59e7d34f96108402bd3596ac136654005e5fb065781d8ae) | refused | refused |
| master key | buy XLM with new units | [**works**](https://stellar.expert/explorer/testnet/tx/c53da93dbed1a14e0ca4b7b7509a893fc36cdb38788a63e8a66db27382a13e28) | refused | refused |
| master key | put new units into a trading pool | [**works**](https://stellar.expert/explorer/testnet/tx/e6947688e7df972f1ef5a720bf35e25a5855fec59c10dbf64dec76a9bd7cfd08) | refused | refused |
| master key | give another key the same rights | [**works**](https://stellar.expert/explorer/testnet/tx/05dc0409305215cb4f8fa90aa5603e09b71adeafb97916fc3b56d29ffc4f3d59) | refused | refused |
| master key | turn the master key back on | [**works**](https://stellar.expert/explorer/testnet/tx/58c0a5fd860b1ec2411f8c7ef27a7f958ba92967e25c9b4339b7be22f55f46d6) | refused | refused |
| master key | change the web address of the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/e587c515555cc301ef99b32e31d780c41dbacf5f956de21c8f3bd3f7e196097f) | refused | refused |
| master key | write a note on the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/e3848399056d064d20eda0785265dcbd117e8dcc1bab28403e9347d80f123e21) | refused | refused |
| master key | freeze a holder | [**works**](https://stellar.expert/explorer/testnet/tx/ab0fc7e4c8183d8d1783f51b2edc86f3a8ce2c2d8a320f70753d604fab4d905e) | refused | refused |
| master key | take units back from a holder | [**works**](https://stellar.expert/explorer/testnet/tx/ecc4ffa6b5a313524002a676a27846d17c0219c79fb8c01b22f287bca2c8b79e) | refused | refused |
| master key | delete the issuer, to open it again with its old key | [refused](https://stellar.expert/explorer/testnet/tx/70c1e36e2b0cd57540e90cdcb5ad1433b8268c96fd46c72048e7193444af972f) | refused | refused |
| master key | send a transaction from the issuer itself | [**works**](https://stellar.expert/explorer/testnet/tx/f23eea03623315722537664fcc9d93e4957779257f42231eff54845f7eabf57c) | refused | refused |
| anybody | open the issuer account once more | [refused](https://stellar.expert/explorer/testnet/tx/8759224a04e9122d1c75953db441c0d745ef835789a070d31b905afa98e8deb3) | [refused](https://stellar.expert/explorer/testnet/tx/bba4adb32345c5bfc2b578208e3079dfaa33d914092128734cdbb5a888b51506) | [refused](https://stellar.expert/explorer/testnet/tx/603fe4c7987a949ca833e031ec74aff5b8f2e439f0bbdcc695a9d80785e95920) |
| master key | mint through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/875120d4c3f952d73cff468084c719048a791e000df4e9480f9de5195904b9c1) | [refused](https://stellar.expert/explorer/testnet/tx/967991a0d19ccd04cb9f4f22125b34f46818d797e82e285a607e0080354fb32c) | [refused](https://stellar.expert/explorer/testnet/tx/808550f9611e6bd79f10f771b9b0e31897103c9706be5dd470c72fdb3b648ce9) |
| master key | transfer new units through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/ee7e0a103c4d6313f10d835ca67c9555fd2d6097da8bf5a9dd18938362f92f51) | [refused](https://stellar.expert/explorer/testnet/tx/5032f64d2bd6f6216aa92dc6ff8458cb3d0ac7098b0258413ea6dd46ddf57b4b) | [refused](https://stellar.expert/explorer/testnet/tx/6ffd48444b934cfc581972f0c12498607522188527fb64e8b58620c86f20f4ca) |
| master key | approve a holder through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/733101a27512f814941ae2a0f5d028976100e42883571ded888a53741576038b) | [refused](https://stellar.expert/explorer/testnet/tx/953178e7e3cb11f61cc095f4fc5dc96f0d1642696faa483561e9800ef3d19e9c) | [refused](https://stellar.expert/explorer/testnet/tx/f29dd9e1324b3ab2dfbdc18116b0efd64045948321f5db26deb424b3564db47a) |
| master key | take units back through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/c3b0da78a720fa5a7e6b6711c97e9e84d622b09df8e8cd777463b42f2522cf62) | [refused](https://stellar.expert/explorer/testnet/tx/705552c6179a25c250c764a521895dedf67b3bddc76567e18ccf663359cff892) | [refused](https://stellar.expert/explorer/testnet/tx/4637864bb9df9eb449b25a756fd245054c3a83d725c9ddd9db52b97e1b9043f6) |
| master key | hand out a new allowance | [**works**](https://stellar.expert/explorer/testnet/tx/028a2f3265e05d2c1898e36a6d44aa961fe45e6cf41883036022c42290cb6746) | [refused](https://stellar.expert/explorer/testnet/tx/3b60292c6cc2b8a3cedc3148e019d9cf9f2908a4dd4a19ac4df0820df6e878d7) | [refused](https://stellar.expert/explorer/testnet/tx/1d4a83ed2c15dbfb9b5405b78d80569b46ceba1611a3fbab79c7de08f18cbb67) |
| master key | make somebody else the admin of the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/61d111cb1be90f2d9dedb847094ccefc56a9cb50c47c969f8983c2a5fec10934) | [refused](https://stellar.expert/explorer/testnet/tx/e27ced6666b0ff9647c6eefacf65f804ef6a96c2dd3b99a08a1371bd363ae731) | [refused](https://stellar.expert/explorer/testnet/tx/436ca60d51fde12dda01de6036ef6ae1255ba616570a022a5ebaca06b91c08af) |
| master key | use a payment that was signed before the lock | [**works**](https://stellar.expert/explorer/testnet/tx/394e9809853be89d761977c0c0273025de47d588be416763d607b3f8c024610e) | [refused](https://stellar.expert/explorer/testnet/tx/ca8201bc6e3b0be80ea6dcf81a4deede758f2ca0b9fecf182b793fe3cba54062) | [refused](https://stellar.expert/explorer/testnet/tx/f13d3598c91488387483eb8e099dd74c0db0cde1ca8232257f140e0c5f6c7613) |
| master key | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/a090e72fdc0c9e1eb792dae49054d5ef62d870d69f60103dbd3cdb57f13f4180) | [refused](https://stellar.expert/explorer/testnet/tx/a929419960edc1ee3fe12db3de13f6eb7a9c9d59559b3dfec79291abba26c7f7) | [refused](https://stellar.expert/explorer/testnet/tx/2d4dbf908206c7a092cd3a73336613054c5799f0c5222a6aa3746130205057fd) |
| co-signer | pay new units | [**works**](https://stellar.expert/explorer/testnet/tx/6d0c8c4c1d74956b491769cbba0293d484035d9913ac7050b11474dc58add11d) | refused | refused |
| co-signer | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/c54939c8822ddadb54cfe4f3e5b824e4916a49db0c6b03d967b5d517af7ed046) | [refused](https://stellar.expert/explorer/testnet/tx/a7dc2ef484fbbcbe1a74acfae0305d59f559ba4af4999ea63873eea13bd69a99) | [refused](https://stellar.expert/explorer/testnet/tx/cc52e1cde1c3a9c3e55a1aafa68056e7ec52cc9044ffbee1191e5963c991bbdb) |
| old partner | use the old allowance | [**works**](https://stellar.expert/explorer/testnet/tx/7f781ea856b915316000e2106d677df29d20872a3ace8a206cf2c83f9cddb011) | [**works**](https://stellar.expert/explorer/testnet/tx/42faf96fe029c7a44550502fa7626b8a13462587ac8b61e1b52228f2be212c19) | [refused](https://stellar.expert/explorer/testnet/tx/ab39ff13afa732c5cfb473d2fbe96eebd1c4bc6eed5a6dd30841b9006c3bf2ec) |
| old partner | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/88cca288ff81b580a8f98fea080297b4fce48b37c8e0a384a7823d353367e4a9) | [**works**](https://stellar.expert/explorer/testnet/tx/b9474e010ef98c9c8aaf665d908f33e521c732850c2cd9cc570bce060f2dc613) | [refused](https://stellar.expert/explorer/testnet/tx/276fb7838478e7af76665719c53384d2859a76caab3bdc2a77e5e151e20b8741) |
| anybody | buy from the old offer of the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/55cd42eaba34ce86cb5218dc2bd8f501a4704e0243d3f662e1f607d871b5f752) | [**works**](https://stellar.expert/explorer/testnet/tx/7e2927dc98de011020429155240d59b638ead68fdde2af4cda7d748cda8f38c4) | [refused](https://stellar.expert/explorer/testnet/tx/0b92142de1c20f10006ed9d6970ed335abdcef33bdea93ef1b7157fc99406682) |
| anybody | claim the pot as a delegate of the issuer | [refused](https://stellar.expert/explorer/testnet/tx/85b30bab332e62f1ca0019e1cc7a8f3de618e162a3235ae60105d9eb41486210) | [refused](https://stellar.expert/explorer/testnet/tx/3d85ad1cbe1bddf5fc291f79d3f27acb15c4ce70c28746f5fdd92a5a5515b26f) | [refused](https://stellar.expert/explorer/testnet/tx/6ad12a1dbadd1fbedfec32aa2c57e944ea4d7fe8f9ec254ca26126a7e6db31ed) |
| anybody | claim the pot by showing another admin | [**works**](https://stellar.expert/explorer/testnet/tx/7230e23befed03af0d6c11ee2af6527702fe6b1c36bd5320a2ef446c57385531) | [refused](https://stellar.expert/explorer/testnet/tx/4d63e9c634098af130f76787c832acdfd2411055bb85620cdd71ce8eb75c1854) | [refused](https://stellar.expert/explorer/testnet/tx/5287d8eeec8e54f405c3df67cd09a8fd61fb29acc0d66cca00e49f28da88213b) |
| anybody | claim the pot by counting the units of all holders | [**works**](https://stellar.expert/explorer/testnet/tx/92749ca4c1e7baed092f322d3f095223ecf0d8adedeab09fe85b9dc4f891b9ad) | [**works**](https://stellar.expert/explorer/testnet/tx/d6baa07a99943b1c29597fa8ed89f54464dbe09f0733c0d775695b6c5f72dfc7) | [refused](https://stellar.expert/explorer/testnet/tx/31c27c5fa1405d8b4fc83fb9aa5490c998c79439fcdae42b3171e4c88e1af298) |
| new key | pay new units |  |  | refused |
| new key | give another key the same rights |  |  | refused |
| new key | mint through the token contract |  |  | [refused](https://stellar.expert/explorer/testnet/tx/8be6c6fb0faf2ff3b8ee018cb4e3cbf70af8735ad18e6ceb1a534937520fd53e) |
