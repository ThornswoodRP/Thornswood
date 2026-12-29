'use strict';
const STATE=typeof MERCHANT_COMMISSION_STATE!=='undefined'?MERCHANT_COMMISSION_STATE:require('./merchant-commission-state');
const INVENTORY=typeof MERCHANT_SETTLEMENT!=='undefined'?MERCHANT_SETTLEMENT:require('./merchant-settlement');
const copy=value=>JSON.parse(JSON.stringify(value));
const hash=value=>require('node:crypto').createHash('sha256').update(JSON.stringify(value)).digest('hex');
// A published job's definition is immutable: accepted jobs are bound to its
// hash. The world began again at the wipe of 29 November 2026, so a job is
// published or gone, and none is kept only to finish old promises (#7488).
const publication=Object.freeze({
 'q-whiterun-smith-straps':'8f03bdc903aaf1e37727f54a3e49bfdea5a2b817bc7534ba0111c88d25502734',
 'q-rift-carpenter-hunt-arrows':'cd592ba3cb759ee23ef4dd865592dd0c4f2161ab0bada121cebbf633ec9deecf',
 'q-falkreath-tailor-mourning-threads':'82e482f5a894a0051905ae7ffea42aa91cc419e2559afe1dde95c070b91f78f3',
 'q-haafingar-cook-dock-supper':'cfd57250d82ce20c23fa8db5c802509e103d6dd8c0e0a55654b1ed4da12c8a11',
 'q-hjaalmarch-alchemist-marsh-poultices':'5b8b08e462680c7249f9359498a84f1e1ccbc7ff30020ed1d15fbdd204703652',
 'q-whiterun-smith-spare-hafted-pick':'9062605b7b98b0154bdf4a94f6c1e14f394b3d1860a699b7ae2d016322b98a71',
 'q-rift-carpenter-spare-pole':'dfdcdc14acd56e04d3fbee6b9e0562d02955ee29b71b7dfce168fe9c39b87ca4',
 'q-falkreath-tailor-trail-boot-pair':'2e097c719e056c4c5861430d3a09f8d0189e548a49408c95bc8f4a824d34b3aa',
 'q-haafingar-cook-field-soup':'7f3e208a1bf02b1e44e007a77e18baa712e74a70c12c06efeea716f6af0210ac',
 'q-hjaalmarch-alchemist-cotton-dressings':'7dd3a8f94cecd900b4211180e69ed764bd684b32512d1d262ae97feb972b78a9',
 'q-whiterun-smith-ebony-seam-hafted-account':'307753f8957260f8fb286f721b9e3349f106350791aba81f7d6d6f73321d8e3a',
 'q-whiterun-carpenter-outfitter-reserve':'d530b6a98867584becb397a4a0ef303b39998783f57a64edaa2edc8ce797b2fa',
 'q-whiterun-tailor-winter-vestments':'68f0406f1fe3db80d3b820d13413c0419a960da038eef3a54ac103091d9af2e0',
 'q-whiterun-enchanter-ward-demonstration':'8f19b0da990fc2102dd312016717dc92a48f23d6bcfdec622aaf3adc621d169e',
 'q-whiterun-cook-mammoth-supper':'d8731860a77c3864c7b01ab6fa45c5311e0dfc1b68e8fbfec91e7b2b34fab5d4',
 'q-whiterun-alchemist-ash-expedition':'75d2ee9fbfc5902fe6b9d200feeb7ede1b0773d57c1dbad4e6b14db5b11479df',
 'q-whiterun-alchemist-travelling-case':'7131990508cefa6f7c7601227b888ed4f4c70c28990dda2a863b37436760a9da',
 'q-whiterun-enchanter-commission-rack':'531aabc2aaf3355f9867da014fb417e68b0a6171df577e82d7b39b61c5713787',
 'q-whiterun-smith-steel-blade-set':'b40b831c7c694b54bc1ae5d771e78136855044c542e78c02b492d0232970a43c',
 'q-whiterun-smith-glass-defence':'73dfbb47e450f923db0f711e78948c1130462184d24e9e5a2cd5a995395ba9b9',
 'q-whiterun-carpenter-first-water-kit':'2888929026b5ba4a36f2f328334e469cbd22d6a64562b7a90b4a0ff00d1085cb',
 'q-whiterun-carpenter-orcish-bow-kit':'916e37b08ac16b2e079d1689e3a7e3f0bd1276e4713d6dcc44eb9f07668855c7',
 'q-whiterun-carpenter-briquette-tools':'29bd42f28aa3da4855182a00143239378446f3955c5ab6018f5f0be5e68ae69c',
 'q-whiterun-tailor-hunt-feast-ribbons':'ebc1fece8c87c358e29c25945d428355036fd4bfe89d2c220c4f630d78b9ad89',
 'q-whiterun-tailor-outfit-trade':'bedab68b9b15561e69ffc3099dd03cacef2ddecdec350b83a9275223d185aad5',
 'q-whiterun-enchanter-glass-blade-supplies':'9b7585d22ff171b69fdd036ac4a72b191f34797d92350b77dde6c766d24eab37',
 'q-whiterun-cook-field-meal-parcel':'2ea942805da47f530b5bacfac762e1d6fa70c4c2f8d04603e0d06b266c977d79',
 'q-whiterun-cook-tomato-bread-order':'cc4f4f0682b62ef1b3029f500cf17baa8aa0fe689e93bbeaaf7e58260adcff63',
 'q-whiterun-cook-apple-dessert-order':'8abf81285bad8141f47e8908b28158537dd2856e240ba88317a541ede5411ddf',
 'q-whiterun-alchemist-lavender-cotton':'67ab5bbdfc39ab76203ab4b745ee9273277966436811ea357144d99efa1107ae',
 'q-whiterun-alchemist-fungal-collection':'5cb145a895c223d243bdb074f7ff5bd9f5704b75567358fbfab6b87105d87286',
 'q-solitude-smith-novice-pack':'5c845c98d88af98bd24360cfaefe9b469fd3c96f07a3e37141d41a5ed0dd0e92',
 'q-solitude-smith-advanced-pack':'a936b59f39e8b373ed34abfcb20f74d86be86f898499c7a58c883636ba26ff82',
 'q-solitude-smith-expert-pack':'1248dc5c9dfdc74f40b8cc5b72144a0adf9c8304d9a57fce327d3a6d348bea49',
 'q-solitude-smith-master-pack':'90dca4108c5332d094513ff4142aeacda1f24cb28855f26fe9db1672a2f939f8',
 'q-solitude-carpenter-novice-pack':'f545b462cbc752a439a3537f98d16f5b5d8e0550814ee8314dca0f6be93575d7',
 'q-solitude-carpenter-advanced-pack':'be778bed6f09ebcea724a95d682425468da688b35c12c30e258236470655f880',
 'q-solitude-carpenter-expert-pack':'29e34beec01cc5040bf95fb3184fc76b009e20d44b83ca63d06dd2c13bbf127b',
 'q-solitude-carpenter-master-pack':'54c88b088d823e19724d13439e9615e0ace093efbe4d6d73d2305b51d2de94b0',
 'q-solitude-tailor-novice-pack-trade':'7bfef26fa1acff44841e9e5dcb56eb2f87a4ee97e5960988a3568fac1c149440',
 'q-solitude-tailor-advanced-pack':'4668d12d49c3fe23dff02dd5871509c1130d2261ac98a68ce357c712e60e5b0c',
 'q-solitude-tailor-expert-pack':'b6ed92b7064633296af367d7f3b3b18036398a89e0c85628e55b86130beb98ab',
 'q-solitude-tailor-master-pack':'0afdecc7f55595ea49f377477daaad18609c84bc162d208e350332ba48d7ae85',
 'q-solitude-enchanter-novice-pack':'f176b7ab619dc5149b5348f0d355eef1b52d8b62a74a4f8e9f9e47d37c3296ec',
 'q-solitude-enchanter-advanced-steel-pack':'460ec02ba2b629d6636c4c7844e25f6e5bc8b4fcab226ca48b87e987cb9ba3c8',
 'q-solitude-enchanter-expert-pack-trade':'40c520e3c1dccb0b56fe7d261d7b80cc53d86a8f7436edefa18abde724e44595',
 'q-solitude-enchanter-master-pack':'c69f0424248733c58294f733ed2849dd04fd831ab2f58244ec28f9e86ce8138d',
 'q-solitude-cook-advanced-pack':'15da70c79cea603be1e6264e5e809f1a0967a0d38d88d498d64e5ddaf5abf673',
 'q-solitude-cook-expert-pack':'d57361b182bfdcf7a8f577b608bd51f5a1c71b52594498feccd964d204d98721',
 'q-solitude-cook-master-pack':'beb2981f2fd053f1250633a14a55ddc970f788ac897f593670f233059d5ea180',
 'q-solitude-alchemist-novice-pack':'0e786657f773931dc8d49d7b240a5f8fe987fd601c0c386caecaa968a8ea891f',
 'q-solitude-alchemist-advanced-pack':'9d46ed0efd09231f0a4fead38e11656da078d8ebad8754f666d22066b57581b6',
 'q-solitude-alchemist-expert-pack':'cf44aa9385955b4b6809f97185835bb7717629d273be43a232130459928bce3b',
 'q-solitude-alchemist-master-pack':'589efdf2e21ec37049008224363e2134ed466f5f7e813e332b14992712dc49e4',
 'q-riften-smith-novice-hafted-pack':'144dafdcb7875da9105ff80b53e0b48c65c526c02ca36b31419788a88626e3cd',
 'q-riften-smith-advanced-steel-pack':'1543178fbac7b82b1cf20c1eb3579cae294a1f69b8462b81f49e5bb30aeb90ee',
 'q-riften-smith-expert-pack':'dd9207d3b7b50638c13c2c45d0e8c9208011cc2b3af4c0001774056ddbd446e2',
 'q-riften-smith-master-hafted-pack':'8fdead010345032d0e00c80c6dd9200a4e18d4cd147492371c61c42b66fac7a9',
 'q-riften-carpenter-advanced-pack':'a469afc6f6e1b5d6f26660f12782a42cd15e26240178eb402f17eb54ce4ad44e',
 'q-riften-carpenter-expert-pack':'11c772d779676d187f800c10fb23f130995d753efdaeb1b029d8045cbef0bbe3',
 'q-riften-carpenter-master-pack':'f29f1ef9eb51fe485bca46e28094c67b705f11dfdebdc79a61496afcd2cb4f8e',
 'q-riften-tailor-novice-goods-trade':'04cc60ea54d4cb11c84868dcf65f2a74a73191fb73ad8f1aabe9459884c3c840',
 'q-riften-tailor-expert-goods':'f93c21a1cf050def9aa50445a88a2a518c6bba30f18ba07a2d1f7d76c5659ff5',
 'q-riften-tailor-master-goods':'9122c615142e532e4ac92a786e561256685b818c6e1b569b0c20d30a7d1e4bdc',
 'q-riften-enchanter-novice-pack-trade':'d28066c7ec8bd388a07dd5d79bd13fce43e8ed83f2e750d6f58cd122a0d33129',
 'q-riften-enchanter-advanced-pack':'b94f4b366d32f2ff6cb95eeb778af567220860720521cce33f17c17ae681435c',
 'q-riften-enchanter-expert-pack':'55f196282a1ab221f13e2a9777f4358814d5371804a378b0ae0c0a7f4732a10b',
 'q-riften-enchanter-master-pack':'c1b8ed16db43d1c9c7aa796f26b2bc1a79dbc9e2b35e3711d599bef0e71a4dd6',
 'q-riften-cook-novice-pack':'d90bb66057950afd79ba77824a6cb9e933ae72b24263fe4a39d786ebf9cb7a80',
 'q-riften-cook-advanced-pack':'6346f9731a7d9e3dc49c1fe0bdbb443fcdec53d915d942d5c5754de089d87fd9',
 'q-riften-cook-expert-pack':'7e1841b128b6d4f14cc27fd538e0b86ba398e5a6a91e276140f770105a5c89c9',
 'q-riften-cook-master-pack':'7c1d677c1d1664c605bb5e40a577e16aaa6cf7445a34032b22ac49ae37e5b23f',
 'q-riften-alchemist-novice-pack':'5bdc649aeb6cec286c22ed469863374eea9b5d3135167b3fd8b2cd969835f82e',
 'q-riften-alchemist-advanced-pack':'b1a253fa8eff4df4a97041190b4a05dfc9dc692f4b613214d370da09e34a471b',
 'q-riften-alchemist-expert-pack':'bcf31541dc0e5393586e8934f6c8fca374874ecaee6e19ce204a04ffb6b11649',
 'q-riften-alchemist-master-pack':'60759faaf3a87443a7b071289bccad15fb860d392f71df504b962ab6aabde682',
 'q-markarth-smith-novice-pack':'9a61399e50e2b41ea64d8ecc2b2f7a7962cb5058e3c6fb152edc89ec1ffa2074',
 'q-markarth-smith-advanced-pack':'87e8c9c30ba6f6e7e5e3b341472a2b6062da8dcfe1c666ab6181135fa2ce9adc',
 'q-markarth-smith-expert-pack':'f625fb845bdfb50dcd5165480bd62f5049b31596ef30979b5a03faa412541afd',
 'q-markarth-smith-master-pack':'f84b5743cd33a4f24e6ce925d0a5065f2331230fb812b42af01b0d383280ea8c',
 'q-markarth-carpenter-novice-pack':'9b46b33cb663208dab38c6aceba0896286ea37516b55629b93f7208cf3cbe9bb',
 'q-markarth-carpenter-advanced-charcoal-pack':'dfc2b5a02adf0b3f5e8ce0885667d11e89a83d901e52b3aaf08076a0d280935e',
 'q-markarth-carpenter-expert-pack':'94c669eea76219d968c06fb270610b4304519d349d44c29106a2c8fa1e2bbb7a',
 'q-markarth-carpenter-master-pack':'b3c835473f8d3e6ef0adbcce4fe1c4b0c6335c6d660cb43533b424240f3ea80f',
 'q-markarth-tailor-novice-pack-trade':'d10405bebb5304de43afe8cc8ca436ed73e617eb807b1bff1106275c772d06c7',
 'q-markarth-tailor-advanced-pack-trade':'4562af88a133ac0dd20922febac5d96bae27b018b2ce5fe1f003a07d01df7b27',
 'q-markarth-tailor-expert-pack-trade':'9f6c4998aa12746d11d8ec9dba1d70ee14e4ce44e40838812703fe64822aedc0',
 'q-markarth-tailor-master-pack-trade':'4c6e14133431a78c31d5a1d6a148e6c508ac230cc5b68ed316e9ad03e4c30735',
 'q-markarth-enchanter-novice-pack':'7b0e0bdd4ace558e647a4fa1e86078a58698f9c8ca4a495099ece7d9070b0973',
 'q-markarth-enchanter-advanced-pack':'944914188c3920df58f311761601348e747e40ad2f97a1c4fb63541645c722d4',
 'q-markarth-enchanter-expert-pack-trade':'a843431c36fb539d72c4b49fad6b04901dc184d2f3225c4c3d244b4903039926',
 'q-markarth-enchanter-master-pack':'db6457cdd67b6a1f586e0e38eebc6b6c6fcff389b6707b9742224b9af53a41de',
 'q-markarth-cook-novice-pack':'23eded2742c443a8c3dec9b88fc821a8d8151ee1748c578ad46257e8108a6dbd',
 'q-markarth-cook-advanced-pack':'c4bbfa633029712074f935f9a4994f5de2e8091b01245c6f5b261f0749d6835a',
 'q-markarth-cook-expert-pack':'259c1e6abf575eaf4cba4dd6482f95c3be449325044d82bcb495781f2a09f69f',
 'q-markarth-cook-master-pack':'8ba7017874e5426976a3d7cdb2d200f0a677919eabf137b232e86c59b453d051',
 'q-markarth-alchemist-novice-pack':'af65b855f47d9419336b0f750d2d8570cbd6b3b07f7f9039e8e627e5326f3b9a',
 'q-markarth-alchemist-advanced-pack':'450dee87c53791cb7f745ba6121d101a84bd9b7e758075221c3f206ba60f2019',
 'q-markarth-alchemist-expert-pack':'40f10b5af33775738e0ccd5273b070ff01d9024b10fed402c6b342b49fcf0ef5',
 'q-markarth-alchemist-master-pack':'4116e632786c0a80c5d504310dd0c9edf3d810ce11116adb698e987dec61c74e',
 'q-windhelm-smith-novice-pack':'f54a1a6a40a5cf9b1cacdb4a5574ffe2e66e8871bc214815bc2b87fd9f0614d4',
 'q-windhelm-smith-advanced-pack':'09b0c388e06431fa1a94873b15c1aa3318ab3f86bdfe29eb49c2d0f75345f990',
 'q-windhelm-smith-expert-pack':'e42626f4e0ff68665ec59564981abc69d7b920a400d3e1a7671e8ba6abc7adfa',
 'q-windhelm-smith-master-pack':'a23b21b4382aeba72e6f27faf233168aa193b74f37cb2f2730dd12b537bc5856',
 'q-windhelm-carpenter-novice-pack':'795ea2674d5b3a3c985e1f75ca0f8d71b6d4136b7273e608f566baab9082866c',
 'q-windhelm-carpenter-advanced-pack':'5225ec87fb953f726a0dcb91064a02d882f100a6def0fcf7fcdf094b3a704468',
 'q-windhelm-carpenter-expert-pack':'94fe4d43e7052f39edaa29b86344c9184ca508c47bf5579d1107b4d850b890c0',
 'q-windhelm-carpenter-master-pack':'0df03bf91c8e4150058f9ea0390c6a941ef855646cf2fe9e1666b707da172ef3',
 'q-windhelm-tailor-novice-pack-trade':'0bf2c8cb873b821598560b00bee30e711891466556d13c9f24b4cb89acc5e82e',
 'q-windhelm-tailor-advanced-pack-trade':'75c40ac022c00648c602b57c57e7211a7e66b4f54d00a48cd0f2f43ba5440b3b',
 'q-windhelm-tailor-expert-pack-trade':'40336faa940615e526730094f6ee9d6803a397c1779450f0bcd17ebe4f5dd31e',
 'q-windhelm-tailor-master-pack':'3045fad265b9988b7a8074ede5691d67fee37a25879717a3b3fbb373faf2c49e',
 'q-windhelm-enchanter-novice-pack':'0974a299c1c6a3afd8a1cbba2b421e06fabaf3bf7e26504bc80a930b8b8d75ef',
 'q-windhelm-enchanter-advanced-pack':'dd33c45e9a91d5fff627ff1dc7248e9d0598ae2287bd3747fcdbd22fb3ac3798',
 'q-windhelm-enchanter-expert-pack':'480cfb7dc61b298ad7cd52f7dda1217d16c10519461c861e79dc09cbfb083abd',
 'q-windhelm-enchanter-master-pack':'b572706efbd20440dcff8497231ce912878bdda96cc8104c048167330bf4aecd',
 'q-windhelm-cook-novice-pack':'dec142ea8117f8bde8e1778d7dc1d7199814f0268ba07739b1cdaa213c0a56d5',
 'q-windhelm-cook-advanced-pack':'9617382563d544bfd820c528165efb1b11f0630eb642fde80e6b1c641e890e5f',
 'q-windhelm-cook-expert-pack':'392dac8ff55ec5fa07bfef6beb4b3f2227f1a398c93964b79887530ae30256ef',
 'q-windhelm-cook-master-pack':'26b2f648905bd66bafaa77ccea260a6cea5c366e523f0c181f842fc032671685',
 'q-windhelm-alchemist-novice-pack':'2b7e8011216788ffa7d614c67d51fd279505e6ce90053c1313096592e2b850ca',
 'q-windhelm-alchemist-advanced-pack':'f060cb0f8c8fe45991cd042654f95cf8790ed5c7140f8fcc2ea7623d9b2c9199',
 'q-windhelm-alchemist-expert-pack':'35a4b3ecaa18630b3064d4c415d0fad243cfe325f9a10785ca0f9290998d5957',
 'q-windhelm-alchemist-master-pack':'341b12572448730c14ddffeb55c80076c594736ba1c88ff46f4d2021fb9918cd',
 'q-morthal-smith-novice-goods':'bc63c44c71780afc642ed8e4b6b075e6bf5482678c0b9e0e0142a7c02c86200e',
 'q-morthal-smith-advanced-goods':'1bc89603c66a9c0dc75ac345f27819f9167ecc17ef4acd15e356655b5eefe99f',
 'q-morthal-smith-expert-goods':'c0811094cccca327fc86cbc7d5138890bdb6be0fe36d49ddedfcf0eeb3d926f5',
 'q-morthal-smith-master-goods':'5a8c4bcc4c213cbfbbe1fa0059bbde36064fb06242a95fd9747a25d91240f3de',
 'q-morthal-carpenter-novice-goods':'fd0b69724f221fb31fc20ed0758dd803066328dc4ee603774b0674b8d7c4bc1e',
 'q-morthal-carpenter-advanced-charcoal-goods':'e5184456257173736220097e302398defcd02fc5044ed89c89b40d7ec6d97ed7',
 'q-morthal-carpenter-expert-goods':'2386a49a932b93677d7e5164198bf3d39ae8d7e255afee72bc0f840251e4d1bf',
 'q-morthal-carpenter-master-goods':'15d7008375d5ee3c343c67c494e5923627b1f21b2c77b45648f4c450bffba741',
 'q-morthal-tailor-novice-goods-trade':'e4e224ce38bc4e489137d66631b1276193ed8b46034223e5b16dc13fbaf1bf19',
 'q-morthal-tailor-advanced-goods-trade':'811c2f58e636be8ec254790198469602d13112931601b0086685c6e3d1acadf9',
 'q-morthal-tailor-expert-goods-trade':'5a0b7039d896262f0ebb807386321fc9ff09f627a398cfa0e3d54406c7e8ce9c',
 'q-morthal-tailor-master-goods':'a317d925bbb613b2fe6e3f592daadf5ae71f9fe3011dc722d34ef168343b4492',
 'q-morthal-enchanter-novice-pack-trade':'49d95184d8e76fb1eaae35645b5b3553dbd9c1a7f38c4c67e34781080bfa7a19',
 'q-morthal-enchanter-advanced-pack':'8e107cf288967c7374d5a24db5e18321d371cc8f6af01b6abaefe00cf6aa9b30',
 'q-morthal-enchanter-expert-pack':'f1302d398c51cb7609cfde6e1e6d599913dd67fb2d38ec7db67286549e3dc546',
 'q-morthal-enchanter-master-pack':'d19c719f88ea1e031f2431448ab1b4430979a570f3f0b32e30eb8a22a2464329',
 'q-morthal-cook-novice-pack':'f22b8bd615df62eb56cfb00bad5b5716c7c4f8368fe280c37f91dc1d12160037',
 'q-morthal-cook-advanced-pack':'eb5ed7137c41abd158984f5611adcf3013a2da777b7bc0f1f0ddf6dd70fcc23d',
 'q-morthal-cook-expert-pack':'6f9b642bbbcdfda2840bed053d3018d97e4b9a75c8e617b5a2a870d226c86408',
 'q-morthal-cook-master-pack':'7e798ff55b389bba062bff86573c400767273465c2f98998f74b99e9005840ee',
 'q-morthal-alchemist-advanced-pack':'69c412bc597483791e7c15e4a667bc6a75111cf93e404ae086daeab9ca53473e',
 'q-morthal-alchemist-expert-pack':'e34bdd9f9a8dba2989e7d67b329739cbc853d75cc7958e296b873f93ae6e85b9',
 'q-morthal-alchemist-master-pack':'bd1c378b0c3d92ce05b0f82839a2a3fd800f9a734b620c855ba88c3ff1e3285e',
 'q-dawnstar-smith-novice-pack':'d537551b676b298ba7b5f73e727f90dc23376aa57a3ecf433d5a768d874f4973',
 'q-dawnstar-smith-advanced-pack':'44d5a595a0316707d3bae739b32616c0481752b452a8c73ae7f44ffd31563617',
 'q-dawnstar-smith-expert-pack':'fec8ff97701ee1c5ef4907b3158f505c0d67ad796d660ae46822e3689f836cc0',
 'q-dawnstar-smith-master-pack':'89dc2ec880bfba115c009ebfb2ccb1d81975ef0fdcfe6b4d45c38306ee4af04c',
 'q-dawnstar-carpenter-novice-goods':'45f27a9aa28cc951e71857287408d200fff75e95f16fda5b8e8fcc9cd41a01d8',
 'q-dawnstar-carpenter-advanced-goods':'d8f7cc0353aa77e6ff89dbc7d357d920587022b40c268bdadd00b90472ab7267',
 'q-dawnstar-carpenter-expert-goods':'9af3f5b08b6e2985ee1da1597a8dfd50cc0e06dc6f66e8fe7380bd1f2322e7f7',
 'q-dawnstar-carpenter-master-goods':'aed71f44a21809c4a63f98da67e8b037ae8c1c4eb3fd34c5403fe874065e6f65',
 'q-dawnstar-tailor-novice-pack-trade':'b8ac62692e0875df0391386712bb59b60e19567bbb1bd539671042d3185219d7',
 'q-dawnstar-tailor-advanced-pack-trade':'6758957baf3b41a9eae896739823f766af0ecd1a2fc6609cf7f4b0e2a3f258db',
 'q-dawnstar-tailor-expert-pack-trade':'0f7d7ed4a4d48cd9e3d504f415eaac9e897657c2e372a64632c188a7819a25c1',
 'q-dawnstar-tailor-master-pack':'dd41f356b1115f862898421cb895b0083a17f34b3e2c934300cac774ec9de1fe',
 'q-dawnstar-enchanter-novice-pack':'41b7bcd55c91fea8d6f2c26e3aaeccfe19e64599f8181133c21b7883fd8df626',
 'q-dawnstar-enchanter-advanced-pack':'ca5cbfdfe7a970d95a6a00499c35490dc33c285cdf7fbc36101e58d95b8dde0c',
 'q-dawnstar-enchanter-expert-pack':'8869d552afda4fd0a3f9e44b812f9f139a788bc7969d75fed9fad511e00102a0',
 'q-dawnstar-enchanter-master-pack':'3ae01d86ce51ed193e432e71956fa199b93eb6fc738ae66090c7d65513d8ab9c',
 'q-dawnstar-cook-novice-goods':'cf72020d27255b7741d10b11e6807d952cbb0615efb586aea2c52bbd93a5007e',
 'q-dawnstar-cook-advanced-goods':'20e8d38c08a2cee476864700469bb5dcaf750cbb5cd08032a287a6aa35cf6855',
 'q-dawnstar-cook-expert-goods':'ced39016e2b1e7a51d58be990f81c13c584eba3fdf21f93dc8ae4acd0bd67a10',
 'q-dawnstar-cook-master-goods':'3991d6f0f8077beba14cc23222fee295b81c00b11903d608354354d5ac757ab6',
 'q-dawnstar-alchemist-novice-pack':'4a146556527d4c033c6220832fb018e7359e7c84d6f428c656f5f336ad8a7d91',
 'q-dawnstar-alchemist-advanced-pack':'2c6583c3dcd57093fadfeb2bb65342941f1f061b1581ae95042671f7a4395b5a',
 'q-dawnstar-alchemist-expert-pack':'3b09872853ab5fd80dec8646d929323bc4e95136a0e3f4b6aa12a3010c4e5b85',
 'q-dawnstar-alchemist-master-pack':'f924999be60e92fcbf9b560cbfa87187a209c1228f38c79e0667dddb16c73a2c',
 'q-winterhold-smith-novice-pack':'56bc0f5fb8963bf28182b26c1fb7bbd82fe7a1728539a94a9e6e10db91a62b2e',
 'q-winterhold-smith-advanced-pack':'cc4f7cf999db510c2be14272bc99487dad390ed129e0443f8b2e6a5e87c2560d',
 'q-winterhold-smith-expert-pack':'51cff239e682177b4b009cd0c5066c349115415c5428fdd1aa69e7a0081d9eb5',
 'q-winterhold-smith-master-pack':'30f6b3e7478c91f4ffeefc51ae15d1b49d664ac47fb16a85d52a3c18b7272b57',
 'q-winterhold-carpenter-novice-goods':'e2caf9118e4a0bff11643d7a30d2b47d2b7d3b4c9297cb84abbe4a55a1167dba',
 'q-winterhold-carpenter-advanced-charcoal-goods':'176111ceb27f907b2235af264e2d17cdcf5f1abbfa0eccf5126d19da9e9c2776',
 'q-winterhold-carpenter-expert-goods':'00ceccf0cb5624308856ba28d15551b75e229e8b7948fa469f7ee1651709d4ba',
 'q-winterhold-carpenter-master-charcoal-goods':'e6db9025e53fbb4448598677dfdd9c810a1c9564163244541a3739c2cc124690',
 'q-winterhold-tailor-novice-pack':'189ca1ae529e0faecc4dc33d86ec35dfb65ac23db9c7900639add7f6559b1d4f',
 'q-winterhold-tailor-advanced-pack':'27dcc0d41a9bb8da724862eb9f8cee85944f04cc868e20df429c8b4091b86240',
 'q-winterhold-tailor-expert-pack-trade':'4bdf7fb3f78f0c8b30ed47d20e786a73b5dac5c56f5efc05eb8f305d8b061d30',
 'q-winterhold-tailor-master-pack':'06e29bbf62ae227975e12eea67d0847e8b8f13ef881b3415b0d6d95e753f23ac',
 'q-winterhold-enchanter-advanced-pack':'f31b32a54a98503b7215d7a95fcd16ef1d3d6e3f6ecfe6941ced6840b8a7724e',
 'q-winterhold-enchanter-expert-pack':'1520f678c4a1d36879361d1e8686a05469fb5f95da3dea1c9cf96d581fae28c4',
 'q-winterhold-enchanter-master-pack-trade':'ebd8cb9eeb224bd74501bd3e08ce056d388dc01f7f237e73ed0f15f28d14efc0',
 'q-winterhold-cook-novice-pack':'4b9231bfde8cd98aefff58a27a69b07eae2d9b59300e1dd0aa6bf2af72210d31',
 'q-winterhold-cook-advanced-pack':'6c755a1e33179b35b18130cd9346e44f368489284b31ad76a4011177e05d8de7',
 'q-winterhold-cook-expert-pack':'bf9f8b538bbbfe9b0bc559b5527dfcf7b49ea8c04667de5f828465ec1db47432',
 'q-winterhold-cook-master-pack':'21eb939d463e3b5caa9fd1037b3e2762c02b1f80e3b3a838b9ce52c8675f516a',
 'q-winterhold-alchemist-novice-pack':'d860eda885eaf8f2f6799a8c6b16e12f04735dccdbbc845f417e47dda574e40e',
 'q-winterhold-alchemist-advanced-pack':'9dbedbd355c8628954da8ba10d3dba3999537dfc3aaeee5e012e7226dcffab4d',
 'q-winterhold-alchemist-expert-pack':'0bfe057968896037345d66397f4a670455d3c46f3ae711ad42d4a7a9959b2093',
 'q-winterhold-alchemist-master-pack':'6f57b3f291d639e3be9725320258f8c21ce70791250d8f21ae16c8fdb48e6f46',
 'q-falkreath-smith-novice-pack':'e09d18416255814c47d386cb89a45cc17d5b74059515db0582d4c57e2e893148',
 'q-falkreath-smith-advanced-pack':'bb4f3a9426d042c1ef2d41a809313e01625aa9e555a09ee4ea21f8b81c9ce0dd',
 'q-falkreath-smith-expert-pack':'88384a2bb3318d18edbc9922c5d82a09226635ed8cee36062698bc1d8b5492f5',
 'q-falkreath-smith-master-pack':'8ac58960b2f4afb88a4b47c2022b53da426f584e626933e6b72f4a6c23dbc864',
 'q-falkreath-carpenter-novice-pack':'47c54fd48a82a755f58f62bc4b8cc184c99ba89aa673ecc1fc2b994517e2cb4c',
 'q-falkreath-carpenter-advanced-pack':'b060482deb40fbb11af1516ec467f65aeae2a0716e4a5504231f8cf7df586ff4',
 'q-falkreath-carpenter-expert-pack':'cb745c6c2879ac2d3c56d0cc552be195d95d65978d80af3810e45bdb67bd5ce6',
 'q-falkreath-carpenter-master-pack':'a71d5d2d2282518274460f53a3b3bcc5c8ba68c6d47f762f1c97f1afaf41e8ea',
 'q-falkreath-tailor-advanced-goods-trade':'9e6de8f911f9608d5f7cbd08771607acf9ae6b1d23a4654a979faeddb48cdea4',
 'q-falkreath-tailor-expert-goods-trade':'88024464bed1a15025f21036429a28138436cbaf0ecdf8862e60870c0d2adf6f',
 'q-falkreath-tailor-master-goods':'ea989e8a8099db53ba652e59c78678cd10f33f2c09275a06c007787061c1964e',
 'q-falkreath-enchanter-novice-goods':'856ccce95371b205af3c11274acbee62b71f00200cad9ac07fb2188cb4074888',
 'q-falkreath-enchanter-advanced-goods-trade':'aa0d65b2b700c5cb912f452fcb418687fc09bbc06d9199e10ac8fea51cf020b1',
 'q-falkreath-enchanter-expert-goods':'1aca8ebbbabfa20f923637f1683fbf156bb35d6e02ae029e1103a31075fcb7bb',
 'q-falkreath-enchanter-master-goods':'35288d64809ead85f8208dfc297f978bbe0eb39424dece3aa852320b76c3560f',
 'q-falkreath-cook-novice-pack':'e2588576d3f16d6beb3c6974f9597cb89f5bb8e15c97fdf68c7da89e28746c6b',
 'q-falkreath-cook-advanced-pack':'9651fefb1b79d4402a35d98d3b1b6ea472b7a3b9602d7d5ecf98ab6f4b2d18a3',
 'q-falkreath-cook-expert-pack':'afa4d8ed00dc85c8afc0ef1211f0a74731aada4fae49a513a09a98c4a95ca899',
 'q-falkreath-cook-master-pack':'349de73ba42cc55c850afdfe05f85b593a7439a9f264c8c09663c361a7671a13',
 'q-falkreath-alchemist-novice-pack':'72d0933da5e45e0925226e3779a88c7c938c7b3b05a9609b03fd27a0a95f3e40',
 'q-falkreath-alchemist-advanced-pack':'ecab44cb03d68ee2d3078c2f0f4ca40019d5c9dd03c23cc2f10d8a48daeb1670',
 'q-falkreath-alchemist-expert-pack':'05114dd44233148fd37d31cf37cb31c3c9e01f7ed6aae095e21d0ac9026beed7',
 'q-falkreath-alchemist-master-pack':'c348522a13d6a42849c30ef2e6b25e927bc350e9548d04a76785f479705bd0f5',
 'q-ravenrock-smith-novice-pack':'85d27e0f20fcc283eeadc84e4624a1a144f804a77fa134239895bc304a7a2e23',
 'q-ravenrock-smith-advanced-pack':'1c9d5d92d133817f9f66d1555973647a453ee6e0ca5c644c31042d1185240349',
 'q-ravenrock-smith-expert-pack':'5ab5397eb5e022661f65117b9c6f498e0069aa0ddf4fea0c2a77fecb548933b5',
 'q-ravenrock-smith-master-pack':'abe8a54f37f3582b65b2c9927ef875682db4d456927b26923f20fbafe599b1be',
 'q-ravenrock-carpenter-novice-pack':'1c77c7107de4bbd91fecc79b41efe2e6413ec76b68fece7fa7e0edc474d2680d',
 'q-ravenrock-carpenter-advanced-pack':'948c2392160df4d9c92aa63d9949256ebf89a1375950c049cef742dc71ab4207',
 'q-ravenrock-carpenter-expert-pack':'928a40dbd3c8eaeca72e7606a24419413861572bd7e9e6332eeacf484e5ed493',
 'q-ravenrock-carpenter-master-pack':'31466aa9c368f1035e6b3b18cea2e123583ec83092c3973cea25f91375a9a4c5',
 'q-ravenrock-tailor-novice-pack':'4a0c6d949c831dfce0fc17a02d39d4d9c3f4fc56ed272d0e5324acac9b4e6eb4',
 'q-ravenrock-tailor-advanced-pack':'085596257ec4a94e83e27fe69464a0e9bf6665dd5b98ad03d49d05522f559eb0',
 'q-ravenrock-tailor-expert-pack-trade':'15255fbb8c82000fb0bb6263ffb69c35d2d15bf2fe51ad0849bf166b3e35c72f',
 'q-ravenrock-tailor-master-pack-trade':'a2195473ab93caa9e0507c99c2ed7be76bed26d8f05c89cc133de4f96d04ad62',
 'q-ravenrock-enchanter-novice-pack-trade':'d75a2062781558e4ce4498ba38f8d80f0ceb2a1364c6809d64bd990565812d7c',
 'q-ravenrock-enchanter-advanced-pack':'e74192de82e7d08ec916c7e5f811f4f89ac7276926acc8f7f09a3462500f5ce3',
 'q-ravenrock-enchanter-expert-pack':'899bf31506fdf53c095821bfc849b8c19c6bacbdc5307c48dcc1f20a5d07f33d',
 'q-ravenrock-enchanter-master-pack':'81b109b69748d5295a7caca0de6b217d26feb9927b5eaa294454564a5d9b5a01',
 'q-ravenrock-cook-novice-pack':'c3cd3f8f963a33db6516610c0f383e6acb443d39fb536dd185bfea5cad4246bc',
 'q-ravenrock-cook-advanced-pack':'500455dc18ac1905a4d74ab2c9240063417e1cb0fa450bc6b624f9052f25c2b3',
 'q-ravenrock-cook-expert-pack':'80427103dd4d638e5a6a143b404bc27b871fad6972572ccbb2307cf6b8086cea',
 'q-ravenrock-cook-master-pack':'75dcd4940bbe1143f87a5f68aceda64f94ab6a816d53e7ca1525a932b9a1d7be',
 'q-ravenrock-alchemist-novice-pack':'a05b6a8ca0905d850a43ce322a5b47aab387b1b2b6b330003163b54427a13235',
 'q-ravenrock-alchemist-advanced-pack':'cc338394974eb6fac334fd139e52978a78ba98e7c59c4e828d981c1b80ba860f',
 'q-ravenrock-alchemist-expert-pack':'89d64e7cfea213847c26a8051c61b8d5720eee416b7107a0cdf9a4974140ef45',
 'q-ravenrock-alchemist-master-pack':'228a0e25516321fd72acab016f04a2bc3879c894cdf402b73ac8241b3fbee927',
 'q-whiterun-woodcutter-forge-supply':'d2bca5c616b0c318956d81a0003aebda72ddb879bcc0d5f6ad98fed1e0293b3d',
 'q-whiterun-carpenter-tavern-seats':'74d7c63e93ba6adf940b6b878a0e454dda542e2d3224d871423c22a1855f3ebb',
 'q-solitude-carpenter-dock-table':'37186693e3674d9be52ce2bd50e710ac082d4f6452585efff58b031d98229569',
 'q-riften-carpenter-bunkhouse':'6aa77fe4e2cd57ead7fef6d4ba61b4d5de34e82259f8ce8c102d9b1f70ed52ba',
 'q-markarth-carpenter-storeroom':'bde69593097f8afa6cb351475d333892523358ca42a853957e7204095dd0820a',
 'q-windhelm-carpenter-fine-parlour':'306375cf314927bf947f531e08454359521a2bd9f1796335d2fed88ddf302e5f',
 'q-morthal-carpenter-travellers-kit':'1646daf0448f57505711abfa3378ead5e0f7193e36efc7a59281ddaa76750701',
 'q-dawnstar-carpenter-bedchamber':'4089d529532a282237a0c5afde597d663a0d7c964c42e116c623d686cd5a4b2a',
 'q-falkreath-carpenter-long-table':'12ed67cf4724e3d61bf9ecc5cd396202ea5b1dcf06b974ae34e0b66cba4bcaf0',
 'q-winterhold-carpenter-two-beds':'ab9e1a6ff8b49ab6c7b65b632353b4d3bb8ddfcc6efa9b42bc37abb6b3698129',
 'q-ravenrock-carpenter-household':'fb2b37ba510c36b5e6ec3259bd82b196d068d57ace62c9e9fea50d14f1e4eab4'
});
function prepareCommissions(author,catalog,native) {
 if(!Array.isArray(author)||author.length!==Object.keys(publication).length)throw Error('Invalid published commission catalogue.');
 author=copy(author);catalog=copy(catalog);
 if(new Set(author.map(row=>row&&row.id)).size!==author.length||author.some(row=>{
   if(!row||publication[row.id]!==row.sourceHash)return true;
   const {sourceHash,itemType,itemTypes,...definition}=row;return hash(definition)!==sourceHash;
  }))
  throw Error('Published commission definitions must remain available.');
 const ids=new Set();
 return author.map(source=>{
  const row=copy(source),merchant=row.merchant,place=merchant&&catalog.byRef[merchant.reference];
  const bundle=row.deliveryVersion===2;
  if(row.kind!=='commission'||!['novice','advanced','expert','master'].includes(row.tier)||
    row.cooldownHours!==[6,12,24,48][['novice','advanced','expert','master'].indexOf(row.tier)]||ids.has(row.id)||
    !place||place.role!==merchant.role||place.hold!==merchant.hold||place.bookHold!==merchant.bookHold||
    !Array.isArray(row.goods)||row.goods.length<(bundle?2:1)||row.goods.length>(bundle?5:1)||!row.reward||row.reward.source!=='merchant-purse'||
    row.reward.pricing!=='submitted-hold-price')throw Error('Commission source or appointed merchant cannot be verified.');
  ids.add(row.id);
  const good=row.goods[0];
  return {id:row.id,name:row.name,text:row.text,tier:row.tier,gate:row.gate,
   who:[row.gate.classKey||row.gate.profession,row.gate.half||row.gate.school,row.gate.rank].filter(Boolean).join(', '),
   merchantId:native.resolveMerchant(merchant.reference,merchant.base),merchantRef:merchant.reference,
   role:merchant.role,hold:merchant.hold,bookHold:merchant.bookHold,
   ...(bundle?{deliveryVersion:2,hours:row.cooldownHours,goods:row.goods.map(part=>({
     itemId:native.resolveItem(part.item,row.itemTypes[part.item]),itemDesc:part.item,count:part.count}))}:
     {itemId:native.resolveItem(good.item,row.itemType),itemDesc:good.item,count:good.count}),sourceHash:row.sourceHash};
 });
}
function createCommissions(deps) {
 const rows=new Map(),now=deps.now||Date.now,purses=deps.purses,transfer=deps.transfer;
 // Turned-in goods go on the trader's shelf, so they are the plain piece the
 // work's pay was priced for, as a sale's are (#4721): never a piece with a
 // condition, a tier, an enchantment, or one being worn.
 const offShelf=typeof deps.offShelf==='function'?deps.offShelf:entry=>!INVENTORY.plainPiece(entry);
 for(const source of deps.rows||[]) {
  const row=copy(source);
  const goods=row.deliveryVersion===2?row.goods:[row];
  if(!/^q-[a-z0-9-]{1,46}$/.test(row.id)||rows.has(row.id)||!Number.isInteger(row.merchantId)||row.merchantId<=0||
    !Array.isArray(goods)||goods.length<1||goods.length>5||new Set(goods.map(good=>good.itemId)).size!==goods.length||
    goods.some(good=>!Number.isInteger(good.itemId)||good.itemId<=0||good.itemId===15||
      !Number.isSafeInteger(good.count)||good.count<1||good.count>100000)||
    row.deliveryVersion===2&&![6,12,24,48].includes(row.hours)||
    typeof row.sourceHash!=='string'||!/^[0-9a-f]{64}$/.test(row.sourceHash)||typeof row.role!=='string'||!row.role)
   throw Error('Published commission authority cannot be verified.');
  rows.set(row.id,row);
 }
 function namespace() {
  if(purses.callerGuard!==true||typeof purses.ledgerStates!=='function'||typeof purses.stats!=='function')
   throw Error('Commission ledger admission is unavailable.');
  const stats=purses.stats(),all=purses.ledgerStates(),size=stats.catalogue+(stats.retired||0);
  if(!Array.isArray(all)||!Number.isInteger(size)||size<1||all.length!==size||
    new Set(all.map(row=>row.reference)).size!==size)throw Error('The complete commission ledger cannot be verified.');
  return all.filter(row=>row.state!==null).map(row=>{STATE.spendable(row.state);return row.state;});
 }
 // The staff's reward price for the good (#6180, Patrick, 15 Nov 2026,
 // q-6180-guild-prices): guild work is set by staff, every good it asks for has
 // a starting reward price, and staff change it in the game. The hold ledgers
 // (deps.prices) set only what the trader itself buys and sells.
 function quoteGood(row,good) {
  const price=deps.rewards&&typeof deps.rewards.price==='function'?deps.rewards.price(good.itemDesc):null;
  if(!price||!Number.isSafeInteger(price.gold)||price.gold<0||price.gold>2147483647||
    !Number.isSafeInteger(price.gold*good.count)||price.gold*good.count>2147483647||typeof price.name!=='string'||!price.name)return null;
  return {unit:price.gold,name:price.name};
 }
 function quoted(row) {
  const parts=row.deliveryVersion===2?row.goods:[row],goods=[];
  for(const part of parts) {
   const quote=quoteGood(row,part);if(!quote)return null;
   goods.push({item:{baseId:part.itemId,name:quote.name},count:part.count,unit:quote.unit});
  }
  const gold=goods.reduce((sum,good)=>sum+good.count*good.unit,0);
  if(!Number.isSafeInteger(gold)||gold>2147483647)return null;
  return {goods,gold,argument:row.deliveryVersion===2?hash([row.sourceHash,goods]):String(goods[0].unit)};
 }
 function promised(row,held) {
  const goods=held.goods||[{item:held.item,count:held.count,unit:held.unit}];
  const parts=row.deliveryVersion===2?row.goods:[row];
  return held.hash===row.sourceHash&&goods.length===parts.length&&goods.every((part,i)=>
   part.item.baseId===parts[i].itemId&&part.count===parts[i].count)&&
   (row.deliveryVersion===2?held.hours===row.hours:held.goods===undefined);
 }
 function eligibility(actor,row) {
  const result=typeof deps.eligible==='function'&&deps.eligible(actor,row.gate);
  return result===true ? {ok:true} : result && typeof result==='object' ? result : {ok:false,why:'eligibility'};
 }
 function context(actor,merchant,row) {
  if(!row||row.merchantId!==merchant)return null;
  const state=purses.read(merchant),human=transfer.identity(actor);
  if(!state||state.reference!==row.merchantRef||!STATE.owner(human))return null;
  STATE.spendable(state);
  return {state,human,key:STATE.key(human,row.id),jobs:STATE.read(state.commissions)};
 }
 // Work a character holds whose definition is no longer published (the
 // generated parcels republished under new IDs, #4163, Patrick's answer on
 // dec_8FzYKRdn6WnvL9dqIZZdpw, 6 Dec 2026) stays theirs at the trader whose
 // ledger holds it: it is listed there as retired, and they can leave it
 // without payment. Otherwise it would count against their three open jobs
 // with no row to see it on and no way to leave it.
 function retiredHeld(actor,merchant) {
  const state=purses.read(merchant),human=transfer.identity(actor),who=STATE.owner(human);
  if(!state||!who)return null;
  STATE.spendable(state);
  const jobs=STATE.read(state.commissions);
  const held=Object.keys(jobs.held).filter(name=>{const row=jobs.held[name];
   return row.owner===who&&!rows.has(row.job)&&STATE.key(human,row.job)===name;}).map(name=>jobs.held[name]);
  return {state,human,jobs,held};
 }
 function retiredContext(actor,merchant,id) {
  const found=rows.has(id)?null:retiredHeld(actor,merchant);
  if(!found||!found.held.some(row=>row.job===id))return null;
  return {state:found.state,human:found.human,key:STATE.key(found.human,id),jobs:found.jobs};
 }
 function matchesGood(entry, baseId) {
  if(offShelf(entry))return false;
  if(entry.baseId===baseId)return true;
  return typeof deps.baseDish==='function'&&deps.baseDish(entry.baseId)===baseId;
 }
 function isOff(id) {return typeof deps.off==='function'&&deps.off(id)===true;}
 function view(actor,merchant) {
  const result=[];
  for(const row of rows.values()) {
   const ctx=context(actor,merchant,row);if(!ctx)continue;
   const {state,human,key,jobs}=ctx,held=jobs.held[key],last=jobs.cool[key],at=now();
   const pending=state.pending&&state.pending.kind==='commission'&&state.pending.human&&
     STATE.owner(state.pending.human)===STATE.owner(human)&&state.pending.previous.commissions&&
     state.pending.previous.commissions.held[key];
   const original=held||pending;
   // Turned off by staff: offered to nobody new (Esc, Staff, Quests).
   if(!original&&isOff(row.id))continue;
   const quote=original?{goods:original.goods||[{item:original.item,count:original.count,unit:original.unit}],gold:original.gold}:quoted(row);
   const requirement=original?{ok:true}:eligibility(actor,row),gate=requirement.ok===true,waiting=!!state.pending;
   const cooldown=last&&at-STATE.cooldownAt(last)<STATE.cooldownWait(last);
   const inventory=original?INVENTORY.inventory(transfer.inventory(actor)):null;
   const enough=!!original&&quote.goods.every(good=>inventory.entries.filter(item=>matchesGood(item,good.item.baseId))
     .reduce((sum,item)=>sum+item.count,0)>=good.count);
   const open=!!original,openLimit=STATE.openCount(namespace(),human)>=3;
   const activeCool=Object.keys(jobs.cool).filter(key=>at-STATE.cooldownAt(jobs.cool[key])<STATE.cooldownWait(jobs.cool[key])).length;
   const room=jobs.serial<Number.MAX_SAFE_INTEGER&&Object.keys(jobs.held).length<STATE.MAX_HELD&&
     Object.keys(jobs.held).length+activeCool<STATE.MAX_COOL;
   const ready=deps.settlement.available()&&deps.settlement.canInventoryMutation(actor);
   const reason=waiting?'This trader is finishing a saved transfer.':!ready?'Trading is waiting for a saved inventory.':
     !gate?(requirement.detail || 'You do not meet this work\'s requirements.'):cooldown?'This work is still resting. Come back in '+(m=>m+(m===1?' minute.':' minutes.'))(Math.ceil((STATE.cooldownWait(last)-(at-STATE.cooldownAt(last)))/60000)):!quote?'Staff have set no reward for this work.':
     !open&&openLimit?'You already hold three commissions.':!open&&!room?'This trader cannot accept more work yet.':'';
   result.push({id:row.id,name:row.tier[0].toUpperCase()+row.tier.slice(1)+': '+row.name,kind:'commission',
    who:row.who,check:row.text+' '+reason,text:row.text,reason:reason,locations:row.hold+'; return to this '+row.role+'.',exactMerchant:true,
    state:open?'open':cooldown?'cooldown':!gate?'locked':reason?'unavailable':'available',
    hours:original&&original.hours||row.hours||6,count:row.count,item:quote?quote.goods[0].item.name:row.itemName||'the requested goods',gold:quote?quote.gold:null,
    goods:row.deliveryVersion===2?(row.goods.map((part,i)=>({count:part.count,name:quote?quote.goods[i].item.name:part.itemDesc}))):undefined,
    have:original?quote.goods.map(good=>inventory.entries.filter(item=>matchesGood(item,good.item.baseId))
      .reduce((sum,item)=>sum+item.count,0)):undefined,
    quoteToken:row.deliveryVersion===2&&quote&&!original?quote.argument:null,
    quotedUnit:row.deliveryVersion!==2&&quote?quote.goods[0].unit:null,token:original?original.token:null,waiting:waiting,
    waitUntil:cooldown?STATE.cooldownWait(last)+STATE.cooldownAt(last):0,left:STATE.abandonedCooldown(last),
    waitMinutes:cooldown?Math.ceil((STATE.cooldownWait(last)-at+STATE.cooldownAt(last))/60000):0,
    canTake:!open&&!reason,canReturn:open&&!waiting&&ready&&enough,canAbandon:open&&!waiting&&ready});
  }
  const retired=retiredHeld(actor,merchant);
  for(const held of retired?retired.held:[]) {
   const waiting=!!retired.state.pending,ready=deps.settlement.available()&&deps.settlement.canInventoryMutation(actor);
   const goods=held.goods||[{item:held.item,count:held.count}];
   result.push({id:held.job,name:'Retired work',kind:'commission',who:'',
    check:'That work is no longer offered. You can leave it without payment.'+
     (waiting?' This trader is finishing a saved transfer.':!ready?' Trading is waiting for a saved inventory.':''),
    locations:'Leave it with this trader.',exactMerchant:true,state:'open',hours:held.hours||6,count:goods[0].count,
    item:goods[0].item.name,gold:null,retired:true,goods:held.goods?goods.map(good=>({count:good.count,name:good.item.name})):undefined,
    quoteToken:null,quotedUnit:null,token:held.token,waiting,waitMinutes:0,
    canTake:false,canReturn:false,canAbandon:!waiting&&ready});
  }
  return result;
 }
 function act(actor,merchant,verb,id,argument,guards) {
  const row=rows.get(id),ctx=row?context(actor,merchant,row):retiredContext(actor,merchant,id);
  if(!ctx||!guards||typeof guards.current!=='function'||typeof guards.alive!=='function')return {ok:false,why:'session'};
  if(!row&&verb!=='abandon')return {ok:false,why:'retired'};
  const {state,human,key,jobs}=ctx;
  if(state.pending||!deps.settlement.available()||!deps.settlement.canInventoryMutation(actor))return {ok:false,why:'waiting'};
  if(typeof argument!=='string')return {ok:false,why:'session'};
  const number=/^@(0|[1-9][0-9]*)$/.test(argument)?Number(argument.slice(1)):NaN;
  if(!(verb==='take'&&row.deliveryVersion===2? /^@[0-9a-f]{64}$/.test(argument):Number.isSafeInteger(number)))return {ok:false,why:'session'};
  function current(fresh,quote) {
   if(!guards.current()||STATE.owner(transfer.identity(actor))!==STATE.owner(human))return false;
   if(fresh) {
    const again=quoted(row);
    if(!again||again.argument!==quote.argument||eligibility(actor,row).ok!==true)return false;
   }
   const count=STATE.openCount(namespace(),human);
   return (!fresh||count<3)&&guards.current()&&guards.alive();
  }
  if(verb==='take') {
   if(isOff(id))return {ok:false,why:'retired'};
   const requirement=eligibility(actor,row);
   if(requirement.ok!==true)return requirement;
   const quote=quoted(row);if(!quote||'@'+quote.argument!==argument)return {ok:false,why:'price'};
   if(STATE.openCount(namespace(),human)>=3)return {ok:false,why:'open-limit'};
   const terms=row.deliveryVersion===2?{hash:row.sourceHash,goods:quote.goods,hours:row.hours}:
     {hash:row.sourceHash,...quote.goods[0]},at=now();
   const accepted=STATE.reserve(jobs,human,id,terms,at);
   if(!accepted.ok)return accepted;
   const next=Object.assign({},state,{commissions:accepted.next});
   const saved=deps.settlement.changeCommissions(merchant,state,next,human,()=>current(true,quote),{kind:'reserve',job:id,terms,at});
   return {ok:!!saved,why:saved?'':'session'};
  }
  const held=jobs.held[key];
  if(!held||held.token!==number)return {ok:false,why:'session'};
  if(verb==='abandon') {
   const at=now(),leaveSeconds=typeof deps.leaveSeconds==='function'?deps.leaveSeconds():0,released=STATE.cancel(jobs,human,id,number,at,leaveSeconds);if(!released.ok)return released;
   const saved=deps.settlement.changeCommissions(merchant,state,Object.assign({},state,{commissions:released.next}),human,()=>current(false),
     {kind:'cancel',job:id,token:number,at,leaveSeconds});
   return {ok:!!saved,why:saved?'':'session'};
  }
  if(verb!=='return')return {ok:false,why:'request'};
  if(!promised(row,held))return {ok:false,why:'recovery'};
  const completed=STATE.finish(jobs,human,id,number,now());if(!completed.ok)return completed;
  const expected=INVENTORY.inventory(transfer.inventory(actor));
  let debit=expected,stock=copy(state.stock);
  try {
   for(const good of held.goods||[{item:held.item,count:held.count,unit:held.unit}]) {
    const outgoing=INVENTORY.takeEntries(debit,good.item.baseId,good.count,offShelf,deps.baseDish);
    debit=outgoing.inventory;stock=deps.addStock(stock,outgoing.entries,good.item.name);
   }
  }catch(error){return {ok:false,why:'short'};}
  // The pay is new gold: the trader's purse is the same after (#6180).
  const next={purse:state.purse,stock,supply:copy(state.supply||{}),commissions:completed.next};
  const moved=deps.settlement.begin({merchantId:merchant,humanId:actor,profileId:human.profileId,kind:'commission',
   previous:state,next,expected,debit,credit:held.gold?[{baseId:15,count:held.gold}]:[],caller:()=>current(false)});
  // A turn-in finishes once the save storage acknowledges it, a later tick (#5419): the trader says it then.
  return {ok:!!moved.done,why:moved.done?'':'waiting',
   settling:!moved.done&&moved.accepted&&typeof moved.id==='string'?{id:moved.id,gold:held.gold,name:row.name}:undefined};
 }
 return {has:(id,actor,merchant)=>rows.has(id)||actor!==undefined&&!!retiredContext(actor,merchant,id),view,act};
}
module.exports={createCommissions,prepareCommissions,publication};
