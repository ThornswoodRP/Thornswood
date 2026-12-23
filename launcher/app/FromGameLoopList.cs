// Written by scripts\mods\Build-HandLoops.py from what List-HandLoops.py read on
// the box. Run it again rather than editing this: an edit here fails the
// launcher's byte for byte check (#9742).
using System;
using System.Collections.Generic;

namespace Thornswood
{
    /// <summary>
    /// Skyrim's one-handed weapons' models FromGameLoops.cs puts a left-hand belt
    /// loop into. On its own, so OwnGame can know their paths without the code
    /// that makes them.
    /// </summary>
    public static class HandLoopList
    {
        /// <summary>path | Skyrim's archive | size and sha256 it is made from | size and sha256 it comes out as</summary>
        public static readonly string[] Rows =
        {
            @"Data\meshes\Clutter\Common\PickAxe02.nif|Skyrim - Meshes0.bsa|27419|13163f78832e21b26294fac874c0d72168306af3b275cee250e01c6fbc2b3859|34182|eeb4af4fcfe911e904e194e9c0dade5bc85c8a2ca124705945a458279ad42ce0",
            @"Data\meshes\DLC01\Weapons\Dragonbone\Sword.nif|Skyrim - Meshes0.bsa|134495|42b21498cdc5df6b294dd9db22d66301f46fced43cf854618a78d83d4458d763|149394|faf16137060eae861b4cf9c22e4cba948d87f4f2917355345aa9194cb6e2fbe0",
            @"Data\meshes\DLC01\Weapons\Dragonbone\WarAxe.nif|Skyrim - Meshes0.bsa|77729|c01da83a2090b7d6bbe2eea89c3225c3555d8a39b43d386857eaea16fccdbeb5|84492|50f2e4c8ac02b355f46eb4869147e8535db8e64aaadb3a1cfb2384f7770c41e4",
            @"Data\meshes\DLC01\Weapons\Hunter Axe\HunterAxe.nif|Skyrim - Meshes0.bsa|28432|3116ab31a3d45a08865d9068270fefdf09cd4491153f81b9f855fe80f8fdf36d|35191|752fbe37969cb3048753b88cae2d530e1db6602795c5254d94e0a4ada4eca9c3",
            @"Data\meshes\DLC01\Weapons\Hunter Axe\MagicHunterAxe.nif|Skyrim - Meshes0.bsa|28437|fbed7c0e57b3d1d7fd305bd96179df7047745c18d4aa0c7ab98ebb66b35c1027|35196|67e81fa32efa42c4a8aa4f243904c89cfe59704d18396f9883c7e4c59746daa6",
            @"Data\meshes\DLC02\Weapons\Nordic\NordicWarAxe.nif|Skyrim - Meshes0.bsa|114278|267aa378a5d20348ce671b50d98e0fe7ce5f8e3f128710a2043dc083d763705a|121037|43ffd04bc71f5c363ca896f217d46a9c72a39cd55daa9ce639366b72d6707209",
            @"Data\meshes\Weapons\BladeofWoe\BladeofWoe.nif|Skyrim - Meshes1.bsa|23701|724818012b4246b58b1085f7e3fef339b8e6ae38fc919736c6bddafef52c8a3e|32972|278fd0888119b08b6d4ccfa0671cd59c208be5862b234aa8957a3633d09acb3d",
            @"Data\meshes\Weapons\CeremonialBlade\CeremonialBlade.nif|Skyrim - Meshes1.bsa|35121|48b68f36eabfbd24c8079ca2a2f13a416f352fdf7aef16b6894beae4b2a7511a|44392|20125ba194a9c9e0badb4d6014fc6393d08419f219b595466c0c52c85499629c",
            @"Data\meshes\Weapons\Daedric\1stPersonDaedricMace.nif|Skyrim - Meshes1.bsa|213802|eaf3f6ce98bc86c2f3fae6d483426d3f2d873c4203459a425b52fdf2db83085b|220561|238db6f0ab2d08f632309cff25a1e185fe55aec6595c01d08ea7036792348396",
            @"Data\meshes\Weapons\Daedric\DaedricDagger.nif|Skyrim - Meshes1.bsa|55605|17851214eeb2858f6af33955d4ac93c006d4d5c4614a5df9bbe39173e3a5d150|62364|befecdbd17169217697b29eefd2549670ce25bab7c7dfe1dd03eeee0cd3e23d2",
            @"Data\meshes\Weapons\Daedric\DaedricSword.nif|Skyrim - Meshes1.bsa|60894|b074ab1cdca050808e5cfbe5e9968d7db5d405e2dfd8d63f29fc616a07592fbd|67653|d4eedea857ecf9b1703b5f3e3ab38518f1b8ac5517cd117a0948966b0e2f912f",
            @"Data\meshes\Weapons\Daedric\DaedricWarAxe.nif|Skyrim - Meshes1.bsa|88684|03c674fc5d9c7d785bcbfb9db4b12e706ed8cbc6b702508f9c800f1d89481dbc|95443|6c397b865ecd63ebfeb3c27686df750ab5a17741a6369fef9399bcaf23a55eb0",
            @"Data\meshes\Weapons\Dawnbreaker\Dawnbreaker.nif|Skyrim - Meshes1.bsa|56362|667ea4c280db18af5a440d1e023b09eda5d25418440fde886c3170d6b5fcff93|65633|1b440568f094245ceb5974386012696d61a9b31633a8f9d2ef52edc9757f3f53",
            @"Data\meshes\Weapons\Dwarven\DwarvenDagger.nif|Skyrim - Meshes1.bsa|69234|af5bfafe69bf69ccbd0355d40b6e2cb765b4549244bcdcc974b778cef8b7c411|84133|e8e32f2ae4946b112bce30607779829c05fa2ba28b99143357547234a4e7e232",
            @"Data\meshes\Weapons\Dwarven\DwarvenHandAxe.nif|Skyrim - Meshes1.bsa|70850|02e9c3672b1283f2cc32f60cff1c58246b00954e2ab6e550d54ef35aec348812|77613|1ddf19038755a092b3cf8fe1492983027df84ab832d2061f662a043ff0f7bf52",
            @"Data\meshes\Weapons\Ebony\EbonyDagger.nif|Skyrim - Meshes1.bsa|37976|382cac36c89d1bf0e88ed184d73c36dbcc4f97478aadade64fb677f68504fe8e|49519|664af0d7ea5ed71bd3745cbf0bea6154fcc25e7beb83456968d06753bba6427f",
            @"Data\meshes\Weapons\Ebony\EbonyMace.nif|Skyrim - Meshes1.bsa|73738|53810ed95a1d1c0bb3dd0068536a0927014089fdd6433272755302f1db98a92d|80501|76135e0781151ab3e56b88d91cc3192372a428850dd457c7974c621dff26b4f4",
            @"Data\meshes\Weapons\Ebony\EbonySword.nif|Skyrim - Meshes1.bsa|34408|e3e6b7bd86909a1ac052730a372f8a527a72f9485b226493583c0277dfa219af|44871|f26768d23d45a5251611ffba22b8b7612aa5dc927bb2bde7aa9393239806e1b5",
            @"Data\meshes\Weapons\Ebony\EbonyWarAxe.nif|Skyrim - Meshes1.bsa|37059|243829e529591f61af647fc95351ed14847c81bd42543f5d29a1afb1c90c9a2d|43822|bdbf067a2f7fa6d394dd857656248cc28bf952b596f0828d6b424a3d2bdb017b",
            @"Data\meshes\Weapons\Elven\1stPersonElvenDagger.nif|Skyrim - Meshes1.bsa|47786|01136c66a31d7ae19433078b3a890acc7c85ce2d80a6a32d2248b6c8ff4ae128|62946|d83394a127da2e51729b2a64bbb36ffd277a1e11e88b733946e22cfe2dcb2b7e",
            @"Data\meshes\Weapons\Elven\ElvenMace.nif|Skyrim - Meshes1.bsa|59910|9c6d74e53e5a2dc79286e633cb2455e05e36053f8eb6a1d1b587ec282aaf63a0|66694|116d04df17c339b00839e973c4cd4dacf23d55168915c761b2745ba0d2f30b01",
            @"Data\meshes\Weapons\Elven\ElvenSword.nif|Skyrim - Meshes1.bsa|69369|cd9667d9dc396cea641c314a062a898f3099d7775f428ff8fd128ff4341037c1|93409|947f7d4731881101a023c67d9f6e2763f06fa3324246f57bf3607263f8620b65",
            @"Data\meshes\Weapons\Elven\ElvenWarAxe.nif|Skyrim - Meshes1.bsa|50462|e56c524f47c87070f4399a4bf2c3e6bffd4a7d1d1ab7b90ef9d947e3157c7170|57246|287e10d2c1120f1e80bcf00e4752004889e19f5be6adb9aad026154b1f274595",
            @"Data\meshes\Weapons\Forsworn\ForswornSword.nif|Skyrim - Meshes1.bsa|81270|1e8a316b9106e9ef664e7c198288bae14bb7407523d69c67e8331959dbc5f101|88033|1d89e8598cffddcfca64b2e59c49c5609cb30b2b8fafa7115418095c2f1d69c3",
            @"Data\meshes\Weapons\Glass\GlassDagger.nif|Skyrim - Meshes1.bsa|71234|c0e5f6fc8e910f8c7bc4dd817e77de2503b851f6e703058bf17e2e65c95ceb7d|87865|6c7f1f67677c6cd41b9639277d30a63987532b692468a9c70d153f2842077938",
            @"Data\meshes\Weapons\Glass\GlassMace.nif|Skyrim - Meshes1.bsa|81494|1a8ada72ad22ae3dac5501be1fddfba49feee8c3116f10d27509b8b31d09fad8|88257|4300130b5f74f38478482665b29fb93fd375e728245f86cedf775e2759777dfc",
            @"Data\meshes\Weapons\Glass\GlassSword.nif|Skyrim - Meshes1.bsa|110084|225ed3bfaf7192a4b9e303d1baa42bc80a910faed5cb1e3903866ded0975b1e0|126715|ce9132f64ee20f380671cd7e356d34b9617009b9088605d58db7d208d419bfda",
            @"Data\meshes\Weapons\Glass\GlassSwordChillRend.nif|Skyrim - Meshes1.bsa|110167|004c04f32afa11fb7d26626784c62ecddbdb5ca98e7768b53f9522e5f954ef37|126798|feccdd3fcecb0af3d15fc03c7769d8c792bbf469f58e8c9c52bdab36624d07d6",
            @"Data\meshes\Weapons\Glass\GlassWarAxe.nif|Skyrim - Meshes1.bsa|84836|357e8430b6a712c93039301a1f1e4155c6de29be494356aa90ad522253a96c3b|91599|bfc609934e0cc87d7ae6b062466049d34d25e2e7cf429fbd19e8396003427376",
            @"Data\meshes\Weapons\Imperial\ImperialSword.nif|Skyrim - Meshes1.bsa|32149|fbf01403223a50a0c39c3684c378da12198a16784e90115c1bfb66efac79edfa|41264|69ea11567e069c43f8246383bfbc77f0e8b7fc6f1f3c822a8c01dbbb041c0fd6",
            @"Data\meshes\Weapons\Iron\IronDagger.nif|Skyrim - Meshes1.bsa|22669|439c047402a7d6c142d1d0f92832ef08c00f9f8fb36ae4897f8b710e828c5208|28260|bb72a3e042d4a61507c1d873eeb30545c27b0895851924a074020e633c2a2593",
            @"Data\meshes\Weapons\Iron\IronMace.nif|Skyrim - Meshes1.bsa|35656|ced2457b9edf551c0704fb5b37f9318785a6e4a1c84b20f3f53e4b0b3da00b67|41591|9525f1b11523becf3a85c693bc5ce3be807ffd6aa7639da7864ef407d1051dd4",
            @"Data\meshes\Weapons\Iron\LongSword.nif|Skyrim - Meshes1.bsa|24152|9691f3957437a81880afa25683c7b68c0643c924c15c9b426ca4b8a48fdf295d|29695|61d0bcc803ac3522b0611662ed035c09cce8592466c97bc7a0dc2082477131a0",
            @"Data\meshes\Weapons\Iron\WarAxe.nif|Skyrim - Meshes1.bsa|26680|98c287a3584d992f3972eee9723832f62b1401fcb1fcb79be35041dfddd84427|32615|0c08c347af3e098e649fdf461fc4a7bc9ad04cb34a4a8361e25354bc260734d5",
            @"Data\meshes\Weapons\Keening\Keening.nif|Skyrim - Meshes1.bsa|37020|e2381f9d9603cab84521b3855200515f7f1e66552078929e0257c2f0cc2f161d|46291|fd2054ccdd3f72d86a959afa57062ce7ebc13f756ae5e57dcc9300703dafce73",
            @"Data\meshes\Weapons\MaceOfMolagBal\RustyMaceOfMolagBal.nif|Skyrim - Meshes1.bsa|94375|a7a880582f45b22fd857f6b419b2ec2b31196181abcd7f70bdd275a26cf9a839|101138|c6aba57312b38fdc5e50d8555d13bf5c3f5fc0f362a472f913150740ab2ddd4f",
            @"Data\meshes\Weapons\MaceOfMolagBal\TestMaceOfMolagBal.nif|Skyrim - Meshes1.bsa|94371|77b6250b6f417fc6f1aa433b0e7296a7571cebfb1de62ccedda733d45ffeb44f|101134|c5ac3db0990b94f156c8faa08069eb7a5bce3879faef69f52983221dc2e08372",
            @"Data\meshes\Weapons\MehrunesRazor\MehrunesRazor.nif|Skyrim - Meshes1.bsa|54041|7f64efaaa97a09ff2a16ba8196b23956072c56b77a8757ad69d4b885491782fe|70564|d57c8ff5c4c38de0984a689dd1ce91ea96b65f73c1b95b6b7d9b8f25f605024a",
            @"Data\meshes\Weapons\Orcish\OrcishDagger.nif|Skyrim - Meshes1.bsa|36042|5b8ee49959c12c042ca813b733bdcc9c982e308569c0f704627d003422af04fd|40857|a954e48d686c9f428fe775323ae4dd75d9db826d16fd84fa5fe880ebbe08418f",
            @"Data\meshes\Weapons\Orcish\OrcishHandAxe.nif|Skyrim - Meshes1.bsa|62167|0e7dda65a197f9e355f6dc4d08811746a70eef916bc07b7e527066c6de8f7c16|68926|0872d2ae62ead453e012a8df7479aa3f8edfd091fcc50b01efeb2177a353dd8e",
            @"Data\meshes\Weapons\Orcish\OrcishMace.nif|Skyrim - Meshes1.bsa|58931|7a990d5e11d80926391c97f42ddd6f2162bb10932543c1fa8ef80cd5f62a3cbc|65690|d99bc8a882a3a382a5d47599e2a7328c1c39760fee1f1cd5660266dbf4dbac10",
            @"Data\meshes\Weapons\Orcish\OrcishSword.nif|Skyrim - Meshes1.bsa|51432|0a999f50730e03c60b177c8d1aac6d17e004ca81be1e0ce2dc8416baadf72881|66903|ed8c88ebdebdeb96ef73998d1114d885cbfd919e73fc8b3fa5d20765bdadcdbb",
            @"Data\meshes\Weapons\Scimitar\Scimitar.nif|Skyrim - Meshes1.bsa|34017|4107f3304461b2f236c234aa39314d9eda9412df897d0dadf45b8b651c37bcd0|43288|8d3fd8aba639a057faf304f82badd21999c1d428d14124580ef694d08799868e",
            @"Data\meshes\Weapons\Silver\SilverSword.nif|Skyrim - Meshes1.bsa|43074|221c75de16d5b779c0982ada09f016462426875b5fccecbb07361586381f9201|52345|beaf3e3f7ccb42d03a91fe2c4234e6c7f58e3a1d50076a6d0b825fbb732f9399",
            @"Data\meshes\Weapons\Steel\SteelDagger.nif|Skyrim - Meshes1.bsa|39258|dea76328a1cc69173db3bd8422d2c78b9542882f6b67001de40d7b3cdc69f810|54801|bca75ff0f64cfbcb14ef0d9ac37a9d238d6dbf46a3b4c6caf1149c584b6bbc7f",
            @"Data\meshes\Weapons\Steel\SteelMace.nif|Skyrim - Meshes1.bsa|65142|d012dae22eecee1972272ab96ac6be8db694260ca6e8b41420a7aa18a6c609eb|71905|522b3a1572b61f1899b602e9b807cba6e0cbacc0cbf5688e92e43fc720ba07bd",
            @"Data\meshes\Weapons\Steel\SteelSword.nif|Skyrim - Meshes1.bsa|50436|b2f440547c8cbdc392f9108543fb6177f11615672c75e5acf10eaa717f61683c|74131|b2e149e81c6e6945746d84fc4c21c3e0bef06b619b4a3b1fef48d205a6c7c41a",
            @"Data\meshes\Weapons\Steel\SteelWarAxe.nif|Skyrim - Meshes1.bsa|50654|2c58fa950e1ceec135b4c5728fbc4d53454b174434130acc22014fec44b4b93b|57413|18745acc84994df5a9c05eca621114d59490809937091afa4a16d5d2f474cf42",
        };

        /// <summary>Their paths under the game folder.</summary>
        public static readonly string[] Files = Array.ConvertAll(Rows, delegate(string row) { return row.Substring(0, row.IndexOf('|')); });

        static readonly HashSet<string> files = new HashSet<string>(Files, StringComparer.OrdinalIgnoreCase);

        public static bool Has(string rel) { return files.Contains(rel); }
    }
}
