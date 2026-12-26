# A full run on testnet

Written by `npm run demo -- --save` on 2026-12-26 18:34 UTC. The network's own words for each
refusal are in [testnet-run.json](testnet-run.json).

- Pot contract: [CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA](https://stellar.expert/explorer/testnet/contract/CCJUZ4GRVHP22EMQUBY3ZLKQVSWCYZMUYLPIPR73LPQZPSGH46KYXXJA)
- OPENED: [GDIVPBQLXSLS6OF7UXKGYUZZF23ILZILYI3PD4THCZKXXCFZQEQCWWCH](https://stellar.expert/explorer/testnet/asset/OPENED-GDIVPBQLXSLS6OF7UXKGYUZZF23ILZILYI3PD4THCZKXXCFZQEQCWWCH)
- BYBOOK: [GD56GHLOGMPXULQEYNI723AVVVS5YOIZELAY7QBQRETVTS4TPVCUMMFX](https://stellar.expert/explorer/testnet/asset/BYBOOK-GD56GHLOGMPXULQEYNI723AVVVS5YOIZELAY7QBQRETVTS4TPVCUMMFX)
- SEALED: [GAZCKKFN6VIPFLYTPXTOKQ4EFASQIHRKWA24ZEJDWP45DABMG7P6WY5T](https://stellar.expert/explorer/testnet/asset/SEALED-GAZCKKFN6VIPFLYTPXTOKQ4EFASQIHRKWA24ZEJDWP45DABMG7P6WY5T)
- BACKED: [GD7Y4AY4WBVU564IRI3N6GVH6Q3JEV6NFD5LCCF4FTD5AGFQINY427ZY](https://stellar.expert/explorer/testnet/asset/BACKED-GD7Y4AY4WBVU564IRI3N6GVH6Q3JEV6NFD5LCCF4FTD5AGFQINY427ZY)

First the run compared both contracts on testnet with the code in [artifacts](../artifacts),
byte for byte. CI builds that code from the source on every push. The sha256 of what testnet ran:

- the pot: `7267445d0c9326301a1d3cfb080e69e77a147f1c10d1f876602503df36415d80`
- the warranty: `4e45cda0f3e7d3f61a549b3fc19fb4f0bd998db1fe338ee862a20fb4ed268813`

## The locks

- [BYBOOK: 100 XLM in the pot](https://stellar.expert/explorer/testnet/tx/d3c24632cc24033969001de77933a877a82f28ea42123896aaf4dfa04df7f0f4)
- [BYBOOK: signers off, master key off](https://stellar.expert/explorer/testnet/tx/e854de133193ad6c17ef2fab43b05ade4a9a36c83a25b98c584e1f2d37a890d3)
- [SEALED: adds a key, with a copy of the master key](https://stellar.expert/explorer/testnet/tx/92ae976531830446bf15c8a077b132c74097c6b280c79b5744bb9f5fe02a3ae1)
- [SEALED: old keys off, a new one on, offers cancelled](https://stellar.expert/explorer/testnet/tx/d6eb8e0e758722d211668388e9f7bbd6d0c9b234cd0dd5ea31806bb538ddfabc)
- [SEALED: the key of the thief is off](https://stellar.expert/explorer/testnet/tx/7ed156da09859e411b381619152fa05c5b0f58cd92c1e7bca7ed46ad1b5815b7)
- [SEALED: an allowance set to zero](https://stellar.expert/explorer/testnet/tx/ea3a553322a4e0c20ab6e89aaf20bccd4906d87243bb9f8604c2f35376c82048)
- [SEALED: 100 XLM for whoever still gets in](https://stellar.expert/explorer/testnet/tx/a6214d31c9fd36540bb390ba3d0f54c44737c2a4427ddd2cced16c39525a82af)
- [SEALED: the new key turns itself off](https://stellar.expert/explorer/testnet/tx/b068e0058b1e7bc8f4ad99950348474a7e8545f5ea76d403671b652398346af6)
- [BACKED: made, handed out and locked in one transaction](https://stellar.expert/explorer/testnet/tx/03ab5abc99d917731856b1008e8bb64d5969580a9790235c05c1617330d9e74f)
- [BACKED: 50 XLM of an exchange in the pot](https://stellar.expert/explorer/testnet/tx/fd4ae32f90231a5355473be5a1a62b57478b2bfc54509464bf2bab44a6e9ee20)

## Five people who bought with a warranty

[The warranty](../contracts/warranty/src/lib.rs) is a contract of its own, at
[CDK2QT36BHU7CWP554D77P4GOVBVVY3W56EYQZNQJOC5UWUBTW5LWGLW](https://stellar.expert/explorer/testnet/contract/CDK2QT36BHU7CWP554D77P4GOVBVVY3W56EYQZNQJOC5UWUBTW5LWGLW).
Each buyer paid 50 XLM, and 40 of them stayed there at first. Then the attacks below
were tried. One proof at the pot of BYBOOK was enough for all three who had bought it.

- [BYBOOK: offered with a warranty](https://stellar.expert/explorer/testnet/tx/57e1041ed1bf374a42986b6e26272b9328a2e4f2c2b47b6eb5d1f1cb572d949d)
- [SEALED: offered with a warranty](https://stellar.expert/explorer/testnet/tx/4cbdc0ff8858504b9e2d3d57101db9dcc3a197f70beb3f8bcffa7e7205a8d42d)
- [BYBOOK: bought](https://stellar.expert/explorer/testnet/tx/959ba353291e7c05727604c6d9f6ba62c8ec294a77b6e14d7fd1e15d9866a5e1)
- [SEALED: bought](https://stellar.expert/explorer/testnet/tx/61e3f17b397ca076d5d7c5983df8247139b685c775f17a033800d9ec18f1fc77)
- [BACKED: offered with a warranty](https://stellar.expert/explorer/testnet/tx/41a0aa3c70fd700841282a31e2fdcc9e242498849a0f11898486a1e5f34ce923)
- [BACKED: bought](https://stellar.expert/explorer/testnet/tx/b52d929fc6f4362326d99bec32773e19bf928c3b23300c70b37be97509800cf9)
- [BYBOOK: offered with a warranty](https://stellar.expert/explorer/testnet/tx/723e155cd2f691e98d8586ed6636ccd29f65e480d57e3ab5b900f63ad4c162ee)
- [BYBOOK: bought](https://stellar.expert/explorer/testnet/tx/d7bc0132dd02890ba899f53997bbb2e9b333144a932f0b96afc56bfa0d06455c)
- [BYBOOK: offered with a warranty](https://stellar.expert/explorer/testnet/tx/a1b4e385fc10519fdab78cdee534010a7da283b9260172249a6d85a99cd99159)
- [BYBOOK: bought](https://stellar.expert/explorer/testnet/tx/6ad767d3ee6f3783c4f55fbfaef02603520534e5eef312f2163b5a212e988301)
- [BYBOOK: the promise was broken, so the buyer gets 40 XLM back](https://stellar.expert/explorer/testnet/tx/560cd6ece307a7c44c3d7ed2560d291bf1fd94e0b741b495a0eed772aa7cc62a)
- [BYBOOK: the promise was broken, so the buyer gets 40 XLM back](https://stellar.expert/explorer/testnet/tx/6ae63e8b2d9fac63b7fa85a073a1a874fcbbc52c5587603c07faacf5b4fb64b7)
- [BYBOOK: the promise was broken, so the buyer gets 40 XLM back](https://stellar.expert/explorer/testnet/tx/c70314369dd76e99629a7c247d2bd10b13df479357e7a79c7f3426eed2836b2c)
- [SEALED: the promise held, so the seller gets the other 40 XLM](https://stellar.expert/explorer/testnet/tx/3ae0d707b82ba59f5d837ef231034384c3bf99d73f2b05c18c4ad47ee253c5ba)
- [BACKED: the promise held, so the seller gets the other 40 XLM](https://stellar.expert/explorer/testnet/tx/48f4b8fb794a502b2772e175eec8738d5da9f472feadba6049e65bed9077bc26)

## A pot that nobody won

Somebody put 1 XLM behind OPENED for two minutes, and nobody claimed it. Before the end the
contract kept the money. After that [it went back](https://stellar.expert/explorer/testnet/tx/41d58a78157b5839e80bf383317fb9fb3adee04c3f08cf69a4f9bef4013e5922), and a second time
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
| master key | pay new units | [**works**](https://stellar.expert/explorer/testnet/tx/66332381f41062ef180d96939325c47089535de952c62e3fcd63b49ba4e8bdc3) | refused | refused |
| master key | pay new units along a path | [**works**](https://stellar.expert/explorer/testnet/tx/5552a91c7a6e29a24cb3b492ed20c5d77d612c42e9d4e6d8a3765e3ca5f9abbd) | refused | refused |
| master key | pay new units along a path, the other way round | [**works**](https://stellar.expert/explorer/testnet/tx/46981cba5a8ae3dfd1f4b3f40245918c55df1d8c66a35157f48f476d8d35d491) | refused | refused |
| master key | leave new units for somebody to pick up | [**works**](https://stellar.expert/explorer/testnet/tx/fd7e8f1fa3c15d6c3bacf825e668eb55f13db2fde752711d82d9a58f7f8ad855) | refused | refused |
| master key | open a new offer that sells units | [**works**](https://stellar.expert/explorer/testnet/tx/5bac3cc458820a2379e0c76e3b2664a2af457310d87fcf766288657e5cfa0b04) | refused | refused |
| master key | open a passive offer that sells units | [**works**](https://stellar.expert/explorer/testnet/tx/f83e716cac5a4f6c599aa4c6485e9f08566a856e55168cc457634c9b5546462d) | refused | refused |
| master key | buy XLM with new units | [**works**](https://stellar.expert/explorer/testnet/tx/0fc19bb3d079317fb7101f5ff21c48d70bad12085d66b001cd3bdbb038c21ba4) | refused | refused |
| master key | put new units into a trading pool | [**works**](https://stellar.expert/explorer/testnet/tx/711180831364504f09c2c85c35805c159f2d25fabc346a48749d75bcbf4bdc22) | refused | refused |
| master key | give another key the same rights | [**works**](https://stellar.expert/explorer/testnet/tx/4aba8d6452fbe304c379f01a8af0677a52facf9a8c948c12fec1cd26c86b6c32) | refused | refused |
| master key | turn the master key back on | [**works**](https://stellar.expert/explorer/testnet/tx/1bbd64ca4032b2e096d12f2bb1ee09a2c62b8190b3b4c194be2d17d7fb201897) | refused | refused |
| master key | change the web address of the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/9797e66b280b85cef82c5bedbe4a1c0aaff5bf85986f30be7270792d12b76a10) | refused | refused |
| master key | write a note on the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/181a190c9fdec6da03646aea36a793206f4c6b6f5adf98d97d90fa2bbf9df75b) | refused | refused |
| master key | freeze a holder | [**works**](https://stellar.expert/explorer/testnet/tx/584d158011095274ade00c7c79f377f6b7abae4118c057e2955f7d86bcba5c00) | refused | refused |
| master key | take units back from a holder | [**works**](https://stellar.expert/explorer/testnet/tx/62d48cb9f2a96821d693a5491f6c9651113cb8a442af02261978d5a3a0276b96) | refused | refused |
| master key | delete the issuer, to open it again with its old key | [refused](https://stellar.expert/explorer/testnet/tx/7c7d8e3056ad84d55033fc568789a4654a12f2b0cd11aeaabb924bb559f699c4) | refused | refused |
| master key | send a transaction from the issuer itself | [**works**](https://stellar.expert/explorer/testnet/tx/eb58886031772b70d7255697de08385717234e1491bca64c018e2db97a2ca76d) | refused | refused |
| anybody | open the issuer account once more | [refused](https://stellar.expert/explorer/testnet/tx/98abe78576b596cb9990482c8de9804dd818d364c5e057dab50ab528911ed9a7) | [refused](https://stellar.expert/explorer/testnet/tx/98f5c6bf9a5d0c9a38966a7b532b075b51633bb918a8db807d68d608a41efd01) | [refused](https://stellar.expert/explorer/testnet/tx/a3020dcd0ed4c9f071cb902d149acb1ff150db948598e3dd4ef1ea5ec1523805) |
| master key | mint through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/e122e6592a7950ee31aff38bf75751dbfc315b73d96eeaf87d69c7875f8b6229) | [refused](https://stellar.expert/explorer/testnet/tx/557668ce12aa9a3b8f946cc41cf0136d4c5b4d86a94b95d391bcbaaa07dd671b) | [refused](https://stellar.expert/explorer/testnet/tx/cf2fb243617880220a12a88f11f1f6f615796e0cacb2f8b1cb9f8f0f3756be1e) |
| master key | transfer new units through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/d6738fbf990de92ebf94217d3b5c3dce909dbc3c0c5199a5c4d19ad87d18e3dc) | [refused](https://stellar.expert/explorer/testnet/tx/e2d4a4fa493f8eff87c6caf906d868f463fd0e2fea4a53f1759b94ddf1869753) | [refused](https://stellar.expert/explorer/testnet/tx/7e64cc968fee03c5c1ec7fd27ffa94332ea3d8042d77c5681ec99b9c0bf55076) |
| master key | approve a holder through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/90b0cd396a18e16e49b4063429154717a8a3d312a5b224fa260b4b8682e77a24) | [refused](https://stellar.expert/explorer/testnet/tx/b819269256d68aaf142c83053a998a976c900d5938718b7f3a6e8a2c8640f49f) | [refused](https://stellar.expert/explorer/testnet/tx/dae1ed2284ddba5f6463c0320e0bebabf83f664f48fb636fb7a0719477981c8d) |
| master key | take units back through the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/70eab6963e161d53c65d86e2670ded4e704d58e7431a35861e3efce0aeb03f0a) | [refused](https://stellar.expert/explorer/testnet/tx/46075b401d2d88a51a982f8b58f3c557ea242b6adc019ebedb0bc587ebed7574) | [refused](https://stellar.expert/explorer/testnet/tx/24c171ab5550b4c1eebd647d4775030f121441ba5a4869a0d9b44f516bb682de) |
| master key | hand out a new allowance | [**works**](https://stellar.expert/explorer/testnet/tx/e6ba771085724d476f6d38dc34a9885ac3ec23749bbf99e72a50d1a478eee948) | [refused](https://stellar.expert/explorer/testnet/tx/d44fb11b044837838ac3edec0e22555e28b788ffd47f00f4e539f5c347aefaba) | [refused](https://stellar.expert/explorer/testnet/tx/fdc22251c7e67afd5040ad4f91ad0e91e4a414d5381b141bd5856e58456ba050) |
| master key | make somebody else the admin of the token contract | [**works**](https://stellar.expert/explorer/testnet/tx/cfdc0d56537d0040d13fd5abc1de77db050e1a6ab5bf9029ba3f72b8a463ca06) | [refused](https://stellar.expert/explorer/testnet/tx/17f06ed29c8c8308d727229c083195e91ec7ec48f74b02097fd18f6cf35b5bb2) | [refused](https://stellar.expert/explorer/testnet/tx/8e4d179785bf17d9bfedc3470dbafcacf236082ede397df6ffb43bf3e1053d54) |
| master key | use a payment that was signed before the lock | [**works**](https://stellar.expert/explorer/testnet/tx/64444bce63040826ae7347972a91f5b6619e52483b7bce722a5bbf70056b60ef) | [refused](https://stellar.expert/explorer/testnet/tx/d94ea460638ddbb4ba5835babb4e555bb5252f05b8e5664103f3d97957ddb02e) | [refused](https://stellar.expert/explorer/testnet/tx/3b2ae1955dd68b7205a2d714a3b8873264bb508c45e6611f7e2171503a58b184) |
| master key | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/384246f753fcca0f9d170768a061764412f83e314eb316486d0ed81b8114caf3) | [refused](https://stellar.expert/explorer/testnet/tx/7cb231116abdb7a52a2386bda3645f91527ac773f4583f4ff10e89832cf89186) | [refused](https://stellar.expert/explorer/testnet/tx/36b4b0591dc5f4968b6a4e935dd46f6f1ca10a2aaed40d34a226fd502616bb44) |
| co-signer | pay new units | [**works**](https://stellar.expert/explorer/testnet/tx/22473cc018c6f7f2e5b5f532b5d0ddb475c8a1eaf42fad65a4de1433690cf11a) | refused | refused |
| co-signer | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/0e2048616f40a1df1eb19af3753b43820443e08326d14d87867a8ddae17bbea9) | [refused](https://stellar.expert/explorer/testnet/tx/3c214450c4213989de67eb8882703714b7e2f7259d9931bdeb7eafba65531826) | [refused](https://stellar.expert/explorer/testnet/tx/42656dfbbf7f7832ffad2a2de24ef0045b434473abc5044986a8b000b82f8658) |
| old partner | use the old allowance | [**works**](https://stellar.expert/explorer/testnet/tx/e0d1d5144b48205ca2b2b421e1eab8cd262d1cac44071c22661f4a4ca45e7ec4) | [**works**](https://stellar.expert/explorer/testnet/tx/3f2c10341fd2cd9359d1ee044438d6cd368f5d77c3a68d7741d545876e157dfe) | [refused](https://stellar.expert/explorer/testnet/tx/214f0551422e0f1b02396344078675d7b413eaeb2ac97b008e57302e89aacf79) |
| old partner | claim the pot | [**works**](https://stellar.expert/explorer/testnet/tx/3f41a0d95b0a9e154bf8e3bd0200f732c7d9bd2b724e9b9ba4bd67f5ef4dc7d8) | [**works**](https://stellar.expert/explorer/testnet/tx/6aeb238863cfe85e9b5c93e5d25f630dbfe9a503592d3a6abfe700fd1ea0bdc1) | [refused](https://stellar.expert/explorer/testnet/tx/4d0481e812a4072ea2d4174bc8893f5bd38105b3ae9e8c62f344d0bcdb22cb35) |
| anybody | buy from the old offer of the issuer | [**works**](https://stellar.expert/explorer/testnet/tx/24e68f432ba2b6b019b8d33ddcfebd9a9ed39685609ddb4449bff22f269521b4) | [**works**](https://stellar.expert/explorer/testnet/tx/12f99fb3fccf47c0e8a0e7b6e130062c9c4714da1351eb162527f887d1f04850) | [refused](https://stellar.expert/explorer/testnet/tx/eb079964cc5a238022ce0bef6f580c7eb8eb001609f0227c1271fce1251df09c) |
| anybody | claim the pot as a delegate of the issuer | [refused](https://stellar.expert/explorer/testnet/tx/7f4d5a08674d763dea8597168171939deee5ab860b996fe7c701f490c1428e9a) | [refused](https://stellar.expert/explorer/testnet/tx/7af30096087f2aef5e180c3e605288d1dd2578b33cdc809b054f75ec08fb5567) | [refused](https://stellar.expert/explorer/testnet/tx/a99dd61163a4d44bfbd8855747cd13ce6d08d232210a057d7b57d79eac6cc561) |
| anybody | claim the pot by showing another admin | [**works**](https://stellar.expert/explorer/testnet/tx/cecd4ba7b9c96600e64348f8a4df19af7da17be33bdcfe626948dd740dc79784) | [refused](https://stellar.expert/explorer/testnet/tx/7d3606c62a2ff180e5f91dec9107e6eba847391bf5c36c0fdd342617b450bde9) | [refused](https://stellar.expert/explorer/testnet/tx/f9c276aa3cb7c15a89a7b54580b6bc42f6d03191931f423f7a806d5fb6622ee9) |
| anybody | claim the pot by counting the units of all holders | [**works**](https://stellar.expert/explorer/testnet/tx/fb64482e5e1562c59e290f669e22cccd94901f6567336c7d2f0c70f5797ad168) | [**works**](https://stellar.expert/explorer/testnet/tx/2ba04bb7a9023a7f28969ab200fd04c2032b9e101d67569c0a2645d14523abd8) | [refused](https://stellar.expert/explorer/testnet/tx/df702b6251bfa23136ca432354f7ad2f06ffb5dcf6a7c16b931674df678cc436) |
| new key | pay new units |  |  | refused |
| new key | give another key the same rights |  |  | refused |
| new key | mint through the token contract |  |  | [refused](https://stellar.expert/explorer/testnet/tx/300edd25aea0396cc503df8885656be298665270c73ee2d450c79e6de1cf796f) |
| slipped in | pay new units |  |  | refused |
| slipped in | mint through the token contract |  |  | [refused](https://stellar.expert/explorer/testnet/tx/0aaaefd74d74a5cb82e5a5d051a78228a16a0626f3d63039333b6d304321e6db) |
| slipped in | claim the pot |  |  | [refused](https://stellar.expert/explorer/testnet/tx/3a573767800010dc1f0b059aa5ff2d54cfff6c353957c169ed4fdeaebc9a79b7) |
