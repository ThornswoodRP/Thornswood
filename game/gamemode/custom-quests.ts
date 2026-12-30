// ==== thornswood custom quests ====
/*
  Scarce quests and scene quests, from the two tables on
  docs/systems/quests.md. Supply is not this block. Scene gold is created
  in the quest's atomic inventory commit. It is not taken from a trader purse.

  The rare mine is bound: RARE_PLACES below is the one building each rare
  seam is, and every vein of that seam anywhere else stays shut. The other
  scarce sources and scene places are specified in quest-locations.md.
  Seven retrievals use measured original sources and their appointed specialists;
  the mammoth ground and existing Farmer orchard use their verified source controllers. The miner offer requires an explicit
  choice among the six gems on the miner page.
*/
(function () {
  var HOUR = 60 * 60 * 1000;
  // The field of a quest record that says a dragon claw was taken, one for each
  // of DRAGON_CLAWS (scripted-activators.ts).
  var CLAWS_KEPT = ['folgunthurIvoryClaw', 'ironClaw', 'ebonyClaw', 'rubyClaw', 'emeraldClaw', 'glassClaw', 'coralClaw',
    'sapphireClaw'];
  var GEMS = ['Amethyst', 'Emerald', 'Ruby', 'Sapphire', 'Garnet', 'Diamond'];
  var RARE = {
    'Ebony Ore': 'ebony',
    'Amethyst': 'gem',
    'Emerald': 'gem',
    'Ruby': 'gem',
    'Sapphire': 'gem',
    'Garnet': 'gem',
    'Diamond': 'gem',
    'Stalhrim': 'stalhrim',
    'Heart Stone': 'heartstone'
  };
  /*
    THE ONE PLACE EACH RARE SEAM IS (#1380).

    Patrick, 4 Oct: ebony is Raven Rock Mine, stalhrim Kolbjorn Barrow, heart
    stone Coldcinder Cave, ruby White Ridge Sanctum, sapphire Highpoint Tower,
    emerald Kolbjorn Barrow, amethyst Highpoint Tower. A place is the
    building, keyed by its cell as game/data/mine-buildings.json keys it, so
    every vein of that seam inside it is the place (thirteen ebony in Raven
    Rock Mine) and the same seam in any other building or on open ground is
    shut. The trader's scarce quest is the only way in. Once it is turned in
    the place is shut to that person until the quest's cooldown ends, which
    turnIn stamps below. No steward has any part in it.

    Garnet and diamond (#4674, Patrick's A on 26 Oct: from the master
    Miner's gem geodes like the other four): garnet Fort Frostmoth, diamond
    White Ridge Barrow. Bethesda set three and four ruby geodes there, and
    every one stood shut, because ruby is White Ridge Sanctum's. The content
    plugin makes a garnet and a diamond geode of each ruby geode's shape
    (scripts/mods/content_records/gem_geodes.py), and Thornswood-Last.esp gives each
    of those placed geodes the geode of the gem whose place it stands in
    (scripts/mods/Build-LastPlugin.py, step 10b), so the rock, the spot and
    the model are Bethesda's own.
  */
  var RARE_PLACES = {
    ebony: { cell: '142fc:Dragonborn.esm' },
    stalhrim: { cell: '142ee:Dragonborn.esm' },
    heartstone: { cell: '3929e:Dragonborn.esm' },
    gem: {
      cells: {
        Ruby: '3c7f5:Dragonborn.esm',
        Sapphire: '184f0:Dragonborn.esm',
        Emerald: '142ee:Dragonborn.esm',
        Amethyst: '184f0:Dragonborn.esm',
        Garnet: '142f8:Dragonborn.esm',
        Diamond: '142ed:Dragonborn.esm'
      }
    }
  };
  /*
    THE FLAWLESS ROLL (#4674, #9760). Done when: "a master Miner can mine
    garnets and diamonds from their own geodes, with flawless as the rarer
    roll." A swing at a gem's place gives the flawless gem one time in five,
    the master's 20% chance of one more at a common seam, and the plain gem
    the other four. It is still one gem and one of the work's draws. Every
    gem of the six rolls it: the world hands out flawless garnets and
    diamonds in its dungeon goods, and the open jewellery recipes ask for a
    flawless amethyst, emerald, ruby or sapphire (#9133, #9760), and nothing
    else makes any of them.
  */
  var FLAWLESS = {
    'Amethyst': '6851e:Skyrim.esm',
    'Emerald': '68520:Skyrim.esm',
    'Ruby': '68522:Skyrim.esm',
    'Sapphire': '68523:Skyrim.esm',
    'Garnet': '68521:Skyrim.esm',
    'Diamond': '6851f:Skyrim.esm'
  };
  var FLAWLESS_PCT = 20;
  var SCARCE = [
    { gate: {classKey: 'miner', rank: 'master'}, id: 'ebony', name: 'The ebony', who: 'Miner, master', classKey: 'miner', rank: 'master', ask: 4, holds: 12, hours: 24, scarce: true },
    { gate: {classKey: 'miner', rank: 'master'}, id: 'gem', name: 'A gem', who: 'Miner, master', classKey: 'miner', rank: 'master', ask: 2, holds: 6, hours: 24, scarce: true, gems: GEMS },
    { gate: {classKey: 'miner', rank: 'master'}, id: 'stalhrim', name: 'The stalhrim', who: 'Miner, master', classKey: 'miner', rank: 'master', ask: 3, holds: 8, hours: 24, scarce: true },
    { gate: {classKey: 'miner', rank: 'master'}, id: 'heartstone', name: 'The heart stone', who: 'Miner, master', classKey: 'miner', rank: 'master', ask: 3, holds: 8, hours: 24, scarce: true },
    { gate: {classKey: 'fisher', rank: 'master'}, id: 'longfin', name: 'The longfin', who: 'Fisher, master', classKey: 'fisher', rank: 'master', ask: 2, holds: 8, hours: 12, scarce: true },
    { gate: {classKey: 'fisher', rank: 'expert'}, id: 'pearl', name: 'The pearl bed', who: 'Fisher, expert', classKey: 'fisher', rank: 'expert', ask: 1, holds: 3, hours: 8, scarce: true },
    { gate: {classKey: 'gatherer', rank: 'novice'}, id: 'crimson', name: 'The crimson', who: 'Gatherer', classKey: 'gatherer', rank: '', ask: 3, holds: 8, hours: 12, scarce: true },
    { gate: {classKey: 'hunter', rank: 'master'}, id: 'mammoth', name: 'The mammoth ground', who: 'Hunter, master', classKey: 'hunter', rank: 'master', ask: 1, holds: 3, hours: 24, scarce: true },
    { gate: {classKey: 'farmer', rank: 'expert'}, id: 'orchard', name: 'The orchard', who: 'Farmer, expert', classKey: 'farmer', rank: 'expert', ask: 4, holds: 10, hours: 12, scarce: true },
    { gate: {profession: 'enchanter', rank: 'novice'}, id: 'geode', name: 'The geode', who: 'Enchanter', profession: 'enchanter', ask: 2, holds: 6, hours: 12, scarce: true }
  ];
  var SCENE = [
    { gate: {open: true}, id: 'satchel', name: 'The satchel', check: 'A satchel in a sack they name, by a road in this hold.', gold: 20, hours: 3, kind: 'retrieval', count: 0, match: null },
    { gate: {open: true}, id: 'ledger', name: 'The ledger', check: 'A book on a shelf they name. It grants no skill.', gold: 30, hours: 6, kind: 'retrieval', count: 0, match: null },
    { gate: {open: true}, id: 'signet', name: 'The signet', check: 'A ring in a chest they name.', gold: 40, hours: 8, kind: 'retrieval', count: 0, match: null },
    { gate: {open: true}, id: 'locket', name: 'The locket', check: 'A locket in an urn they name.', gold: 45, hours: 10, kind: 'retrieval', count: 0, match: null },
    { gate: {open: true}, id: 'case', name: 'The case', check: 'A sealed case in a strongbox they name. It does not open.', gold: 50, hours: 8, kind: 'retrieval', count: 0, match: null },
    { gate: {open: true}, id: 'dispatch', name: 'The dispatch', check: 'That same kind of case, in a chest in this hold, handed to the trader in a hold they name.', gold: 60, hours: 12, kind: 'retrieval', count: 0, match: null, handoff: true },
    { gate: {open: true}, id: 'seal', name: 'The seal', check: 'A stamp in a chest in a ruin they name.', gold: 70, hours: 14, kind: 'retrieval', count: 0, match: null },
    { gate: {open: true}, id: 'wolf', name: 'A wolf', check: 'You kill a wolf in the place they name in this hold.', gold: 25, hours: 3, kind: 'kill', count: 1, match: 'wolf' },
    { gate: {open: true}, id: 'sabre', name: 'A sabre cat', check: 'You kill a sabre cat in the place they name.', gold: 40, hours: 6, kind: 'kill', count: 1, match: 'sabre cat' },
    { gate: {open: true}, id: 'camp', name: 'The camp', check: 'You kill three different bandits in the camp they name.', gold: 45, hours: 6, kind: 'kill', count: 3, match: 'bandit' },
    { gate: {open: true}, id: 'bear', name: 'A bear', check: 'You kill a bear in the place they name.', gold: 50, hours: 8, kind: 'kill', count: 1, match: 'bear' },
    { gate: {open: true}, id: 'barrow', name: 'The barrow', check: 'You kill a skeleton in the barrow they name.', gold: 60, hours: 10, kind: 'kill', count: 1, match: 'skeleton' },
    { gate: {open: true}, id: 'giant', name: 'A giant', check: 'You kill a giant in this hold.', gold: 100, hours: 18, kind: 'kill', count: 1, match: 'giant' }
  ];
  var expandedRows=typeof MERCHANT_TRADING!=='undefined' && typeof MERCHANT_TRADING.expandedScenes==='function' ?
    MERCHANT_TRADING.expandedScenes() : [];
  SCENE=SCENE.concat(expandedRows.map(function(source){
    const standing=source.gate.half || source.gate.school || source.gate.profession;
    return {expanded:true,sourceHash:source.sourceHash,id:source.id,kind:'kill',count:source.count,
      name:source.tier.charAt(0).toUpperCase()+source.tier.slice(1)+': '+source.name,
      who:source.gate.rank.charAt(0).toUpperCase()+source.gate.rank.slice(1)+' '+
        standing.charAt(0).toUpperCase()+standing.slice(1),gate:source.gate,
      check:source.text+' New guild jobs share a 150-gold daily payment limit, with up to three open jobs.',
      gold:source.rewardGold,hours:source.cooldownHours,merchantRef:source.merchant.reference,role:source.merchant.role};
  }));
  const bakeryOrder = {
    id: 'q-whiterun-novice-dumplings',
    kind: 'bakery',
    name: 'Dumplings for the Bannered Mare',
    who: 'Novice Confectioner',
    check: 'Hulda supplies two Red Apples, two Sacks of Flour, and two Butter. Use the Bannered Mare oven to bake two Apple Dumplings. Bring back your two practice portions. Hulda accepts burnt portions too.',
    gate: {profession: 'cook', half: 'confectioner', rank: 'novice'},
    role: 'Cook',
    merchantRef: '1a66e:Skyrim.esm',
    recipe: '117f9:HearthFires.esm',
    goods: [
      {item: '64b2e:Skyrim.esm', count: 2},
      {item: '3538:HearthFires.esm', count: 2},
      {item: '353c:HearthFires.esm', count: 2}
    ],
    product: '3533:HearthFires.esm',
    oven: '35:GourmetTables.esp',
    count: 2,
    hours: 24,
    gold: 15
  };
  SCENE.push(bakeryOrder);
  const lessons = [
    {id:'q-novice-blightbrewer-first-tastes', kind:'lesson', name:'First tastes for a Blightbrewer',
      gate:{profession:'alchemist',half:'blightbrewer',rank:'novice'}, who:'Novice Blightbrewer',
      role:'Alchemist', merchantRef:'1a66d:Skyrim.esm', place:"Arcadia's Cauldron in Whiterun", gold:15,
      check:'Eat one Red Mountain Flower and one Nightshade to learn their tastes. Return to Arcadia when both are in your alchemy journal.',
      ingredients:['77e1d:Skyrim.esm','2f44c:Skyrim.esm']},
    {id:'q-novice-bladebinder-first-spell', kind:'lesson', name:'First spell for a staff',
      gate:{profession:'enchanter',half:'bladebinder',rank:'novice'}, who:'Novice Bladebinder',
      role:'Enchanter', merchantRef:'1a672:Skyrim.esm', place:'Belethor’s General Goods in Whiterun', gold:15,
      check:'Open Staff spells in the Esc menu and use a point to unlock any Novice staff spell. Return to Belethor to show your choice.'},
    /*
      DUNGEON WORK FROM TIER 3 UP (#8108). Patrick's dungeon design, 6 Dec
      2026: tier 3 is the first tier with quest lines, short ones like
      fetching something, and tier 4 has bigger storied ones, some needing a
      key, a clue or an earlier quest to get in; the quests come from the
      Merchant's Guild traders, and no new kind of NPC is added. Each is a
      lesson in how it is held (once per account, a set gold, turned in to the
      trader who gave it), and its progress is the dungeon's: delve names the
      place, the tier and the room whose end chest the character must open
      while holding the work (dungeon-quests.ts). The end chest from tier 2 up
      waits for the room's boss (#8105), so opening it is beating the place.
      after names the work that must be finished first: the work is not
      offered before it, and at tier 4 the door refuses until it is.
    */
    {id:'q-bleak-falls-carving', kind:'lesson', name:'The carving in the sanctum',
      gate:{open:true}, who:'Open to anyone',
      role:'Enchanter', merchantRef:'1a672:Skyrim.esm', place:'Bleak Falls Barrow, tier 3', gold:60,
      check:'Belethor has heard of a carving above the end chest in the sanctum of Bleak Falls Barrow. Go in at tier 3, beat what guards the sanctum and open its end chest to copy the carving. Return to Belethor in Whiterun.',
      delve:{place:'Bleak Falls Barrow', tier:3, room:'371dd:Skyrim.esm', from:'the Enchanter in Whiterun'}},
    {id:'q-bleak-falls-deep', kind:'lesson', name:'The deep barrow',
      gate:{open:true}, who:'Open to anyone who has finished The carving in the sanctum',
      role:'Enchanter', merchantRef:'1a672:Skyrim.esm', place:'Bleak Falls Barrow, tier 4', gold:150,
      check:'The carving shows the way into the deep barrow, where the dead are stronger. Go into Bleak Falls Barrow at tier 4 with your party, beat the bandit leader who has taken the sanctum and open the end chest there. Return to Belethor in Whiterun.',
      delve:{place:'Bleak Falls Barrow', tier:4, room:'371dd:Skyrim.esm', after:'q-bleak-falls-carving'}},
    /*
      THE GOLDEN CLAW (#8108, #8492). The claw door before the sanctum of
      Bleak Falls Barrow opens only for somebody carrying the Golden Claw
      (#8106), and the claw came only from Arvel the Swift, who is cut, so it
      never existed. Patrick, 10 Dec 2026, on the designer's tier tables: "have
      it be one of the Merchant's Guild Quests ... one of the warrior quests,
      and you can only get one claw per character, and then non-warriors could
      buy it so they can do that dungeon as well". Buying is from a person,
      not from the trader's own stock (Patrick, 13 Dec 2026): a trader sells a
      claw only once somebody sold it one, at the hold's price book like any
      other good. So one row gives it, the warrior's work, once per CHARACTER
      (perCharacter, not once per account like the other lessons), and a
      character that has had it, or carries a claw, is not offered it (claw
      names the item it gives). The work is a kill delve: kills of anything in
      the named room at any tier (its copies too) count while it is held.
      Adrianne Avenicci at Warmaiden's is the Smith who gives it.
    */
    {id:'q-bleak-falls-claw', kind:'lesson', name:'The Golden Claw', perCharacter:true, claw:'39647:Skyrim.esm',
      gate:{profession:'warrior',rank:'novice'}, who:'Novice Warrior',
      role:'Smith', merchantRef:'1a67c:Skyrim.esm', place:'Bleak Falls Barrow, any tier', gold:20,
      check:'Adrianne holds a golden claw, the key to the sanctum door of Bleak Falls Barrow, left with her by a thief who never came back for it. She gives it to a warrior who shows they can face what waits there: go into Bleak Falls Barrow at any tier and defeat three of the things that stand in its halls above the sanctum. Return to Adrianne at Warmaiden’s in Whiterun.',
      delve:{place:'Bleak Falls Barrow', room:'371de:Skyrim.esm', kills:3}},
    /*
      THE STOLEN DEAD OF WHITERUN HOLD. Patrick's design, 6 Dec 2026: a few
      special tier 3 dungeons for lone wolves, short and led by a quest. Three
      small places, each for one person at a time at tier 3 (solo in
      dungeon-tiers.json, dungeon-entry.ts), and one story told in three
      jobs, each offered once the one before it is finished. The door asks
      for none of them.
    */
    {id:'q-stolen-dead-cave', kind:'lesson', name:'The light in Broken Fang Cave',
      gate:{open:true}, who:'Open to anyone',
      role:'Cook', merchantRef:'1a66e:Skyrim.esm', place:'Broken Fang Cave, tier 3, alone', gold:60,
      check:'Three graves by the road stand open, and a hunter at the Bannered Mare saw a light in Broken Fang Cave. Whoever is in there watches the road and hides from a crowd, but one person can slip in. Go in alone at tier 3, beat the necromancer and open the end chest to see what was taken. Return to Hulda in Whiterun.',
      delve:{place:'Broken Fang Cave', tier:3, room:'152b1:Skyrim.esm'}},
    {id:'q-stolen-dead-pass', kind:'lesson', name:'The teacher in Brittleshin Pass',
      gate:{open:true}, who:'Open to anyone who has finished The light in Broken Fang Cave',
      role:'Cook', merchantRef:'1a66e:Skyrim.esm', place:'Brittleshin Pass, tier 3, alone', gold:60,
      check:'The chest in the cave held letters and no bodies. The necromancer was a pupil, and sent the dead on to a teacher in Brittleshin Pass. The teacher knows the pupil is gone and has set a watch, so go alone again. Go in at tier 3, beat the teacher and open the end chest to learn who wanted the dead. Return to Hulda in Whiterun.',
      delve:{place:'Brittleshin Pass', tier:3, room:'81dec:Skyrim.esm', after:'q-stolen-dead-cave'}},
    {id:'q-stolen-dead-bluff', kind:'lesson', name:'The bargain at Serpent’s Bluff',
      gate:{open:true}, who:'Open to anyone who has finished The teacher in Brittleshin Pass',
      role:'Cook', merchantRef:'1a66e:Skyrim.esm', place:'Serpent’s Bluff Redoubt, tier 3, alone', gold:90,
      check:'The teacher sold the dead to a hagraven at Serpent’s Bluff Redoubt, for spells no school teaches. Their ghosts walk her halls now. She counts the footsteps at her door and flees from more than one. Go in alone at tier 3, beat the hagraven and open the end chest so the dead can rest. Return to Hulda in Whiterun.',
      delve:{place:'Serpent\'s Bluff Redoubt', tier:3, room:'151fa:Skyrim.esm', after:'q-stolen-dead-pass'}},
    /*
      THE BROKEN OATH (#9578). The designer's tier 3 quest for White River
      Watch, given by the Skyrim Army's lieutenant on the road below it
      (game/data/quest-givers.json), who is no guild trader: Patrick's answer B,
      27 Dec 2026, an exception for this quest alone. It pays 40 to 70 gold,
      one steel or orcish weapon and one mid-tier piece of armor, each drawn
      when the work is turned in (goldTo, draws), and more for the ledger the
      deserters' lieutenant carries (bonus), which is handed over with it.
      gives says what comes with the gold.
    */
    {id:'q-white-river-oath', kind:'lesson', name:'The broken oath',
      gate:{open:true}, who:'Open to anyone',
      role:'Army', merchantRef:'9b6a02:Thornswood-Content.esp', place:'White River Watch, tier 3', gold:40, goldTo:70,
      gives:'up to 30 more, a steel or orcish weapon and a piece of armor',
      check:'“They once swore an oath to defend Skyrim. Now they prey upon the very people they were sworn to protect. White River Watch has become their refuge. Put an end to their betrayal.” Go into White River Watch at tier 3, defeat the deserter lieutenant and the sergeant in the upper chamber and open the end chest there. The lieutenant carries the ledger they stole from the Army: bring it too and the Army pays 25 gold more. Return to the Army lieutenant on the road below White River Watch.',
      draws:[
        [['13989:Skyrim.esm','Steel Sword'],['13983:Skyrim.esm','Steel War Axe'],['13986:Skyrim.esm','Steel Dagger'],['13988:Skyrim.esm','Steel Mace'],['13987:Skyrim.esm','Steel Greatsword'],['13984:Skyrim.esm','Steel Battleaxe'],['1398a:Skyrim.esm','Steel Warhammer'],
          ['13991:Skyrim.esm','Orcish Sword'],['1398b:Skyrim.esm','Orcish War Axe'],['13990:Skyrim.esm','Orcish Mace'],['1398e:Skyrim.esm','Orcish Dagger']],
        [['13952:Skyrim.esm','Steel Armor'],['13954:Skyrim.esm','Steel Helmet'],['13955:Skyrim.esm','Steel Shield'],['1b3a3:Skyrim.esm','Scaled Armor'],['1b39f:Skyrim.esm','Scaled Boots'],['1b3a0:Skyrim.esm','Scaled Bracers'],['1b3a1:Skyrim.esm','Scaled Helmet'],
          ['1cd97:Dragonborn.esm','Nordic Carved Armor'],['1cd96:Dragonborn.esm','Nordic Carved Boots'],['1cd98:Dragonborn.esm','Nordic Carved Gauntlets']]],
      bonus:{item:'c1aacf:Thornswood-Content.esp', gold:25},
      delve:{place:'White River Watch', tier:3, room:'151f9:Skyrim.esm'}}
  ];
  /*
    GUILD WORK FOR EVERY OTHER TIER 3 AND 4 DUNGEON (#10510). Each row of
    game/data/dungeon-work.json is one work: its place and tier in
    dungeon-tiers.json, or in dungeon-camps.json for an outdoor camp (#9587),
    the trader who gives it (role, in the place's own hold
    unless hold says another), and what they say of it (story). The rest is
    built here from the tier table, so it cannot disagree with the place: what
    to do there, what guards the end chest, the pay of its tier and the town
    to return to. The work is the end chest, plus:
      kills  that many of anything in that tier's rooms, and the end chest too
             only when chest says so;
      fetch  a guild token that lies in the end chest (quest-content.json),
             put in the pack as it opens and handed over at the turn-in;
      after  the work that has to be finished first, whose tier door is shut
             until it is (dungeon-quests.ts).
    A dungeon that gets a tier 3 or 4 needs a row there and nothing here.
  */
  const FETCH = {satchel:['17000','Guild Satchel'],ledger:['17001','Guild Ledger'],signet:['17002','Guild Signet'],locket:['17003','Guild Locket'],
    'case':['17004','Sealed Guild Case'],dispatch:['17005','Sealed Guild Dispatch'],seal:['17006','Guild Seal']};
  function dungeonWork() {
    var tables=null;
    try {
      const fs=require('fs'), path=require('path');
      tables={
        work: typeof STAFF_DATA !== 'undefined' && STAFF_DATA['dungeon-work.json']
          ? JSON.parse(JSON.stringify(STAFF_DATA['dungeon-work.json']))
          : JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'dungeon-work.json'), 'utf8').replace(/^\uFEFF/, '')),
        tiers: typeof STAFF_DATA !== 'undefined' && STAFF_DATA['dungeon-tiers.json']
          ? JSON.parse(JSON.stringify(STAFF_DATA['dungeon-tiers.json']))
          : JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'dungeon-tiers.json'), 'utf8').replace(/^\uFEFF/, '')),
        camps: typeof STAFF_DATA !== 'undefined' && STAFF_DATA['dungeon-camps.json']
          ? JSON.parse(JSON.stringify(STAFF_DATA['dungeon-camps.json']))
          : JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'dungeon-camps.json'), 'utf8').replace(/^\uFEFF/, '')),
        traders: typeof STAFF_DATA !== 'undefined' && STAFF_DATA['merchant-traders.json']
          ? JSON.parse(JSON.stringify(STAFF_DATA['merchant-traders.json']))
          : JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'merchant-traders.json'), 'utf8').replace(/^\uFEFF/, ''))
      };
    } catch (e) {
      console.log('[quests] the dungeon work could not be read, so none of it is offered: ' + e);
      return [];
    }
    const names={};
    lessons.concat(tables.work.work).forEach(function(row){names[row.id]=row.name;});
    return tables.work.work.map(function(row){
      const camp=tables.camps.camps.find(function(c){return c.name===row.place;});
      const place=camp || tables.tiers.places.find(function(p){return p.name===row.place;});
      const hold=row.hold || place && place.hold;
      const ref=Object.keys(tables.traders.byRef).find(function(r){const t=tables.traders.byRef[r];return t.hold===hold && t.role===row.role;});
      if(!place || !ref || row.fetch && !FETCH[row.fetch] || camp && row.after) {
        console.log('[quests] no such place, trader or token for ' + row.id + ', or a camp with work before it; it is not offered');
        return null;
      }
      const town=tables.traders.byRef[ref].locationName, guard=camp && (camp.wants[row.tier] || {}).boss;
      const boss=camp ? guard && {word:tables.camps.kinds[guard].boss} : (place.bosses || {})[row.tier];
      const giver='the '+row.role+(/College$/.test(town) ? ' at ' : ' in ')+town;
      const open=boss ? 'defeat what guards its end chest, '+boss.word+', and open the chest' : 'open its end chest';
      const task=(row.kills ? (row.chest ? ', defeat ' : ' and defeat ')+row.kills+' of the enemies there'+(row.chest ? ', then '+open : '') :
        (boss ? ', ' : ' and ')+open)+'.'+
        (row.fetch ? ' The '+FETCH[row.fetch][1]+' is in it: bring it back.' : '');
      const delve={place:row.place, tier:row.tier, from:giver};
      ['kills','chest','after','room'].forEach(function(key){if(row[key])delve[key]=row[key];});
      if(row.fetch)delve.fetch=FETCH[row.fetch][0]+':Thornswood-Content.esp';
      return {id:row.id, kind:'lesson', name:row.name, gate:{open:true},
        who:row.after ? 'Open to anyone who has finished '+names[row.after] : 'Open to anyone',
        role:row.role, merchantRef:ref, place:row.place+', tier '+row.tier, gold:row.gold || tables.work.pay[row.tier],
        check:row.story+(camp ? ' Go to ' : ' Go into ')+(/^(Shrine|Wreck|Temple) /.test(row.place) ? 'the ' : '')+row.place+' at tier '+row.tier+(row.tier>3 ? ' with your party' : '')+task+' Return to '+giver+'.',
        delve:delve};
    }).filter(Boolean);
  }
  lessons.push.apply(lessons,dungeonWork());
  SCENE=SCENE.concat(lessons);
  var byId = {};
  SCARCE.concat(SCENE).forEach(function (row) { byId[row.id] = row; });
  var LEGACY_TRADE = {longfin:'Alchemist',pearl:'Enchanter',ebony:'Smith',gem:'Enchanter',stalhrim:'Smith',heartstone:'Smith',
    wolf:'Tailor',sabre:'Tailor',camp:'Smith',bear:'Tailor',barrow:'Smith',giant:'Smith',crimson:'Alchemist',geode:'Enchanter',mammoth:'Cook',orchard:'Cook'};
  // Each of these jobs has one appointed specialist, who offers it, takes it
  // back and pays for it.
  var LEGACY_OFFER_REF = {longfin:'198d2:Skyrim.esm',pearl:'177da:Dragonborn.esm',ebony:'1828f:Dragonborn.esm',gem:'177da:Dragonborn.esm',
    stalhrim:'1828f:Dragonborn.esm',heartstone:'1828f:Dragonborn.esm',
    wolf:'1a684:Skyrim.esm',sabre:'1b124:Skyrim.esm',camp:'1a67c:Skyrim.esm',
    bear:'4e0b3:Skyrim.esm',barrow:'3a19f:Skyrim.esm',giant:'1a67c:Skyrim.esm',crimson:'1c1aa:Skyrim.esm',geode:'1e7d6:Skyrim.esm',mammoth:'1a66e:Skyrim.esm',orchard:'1a66e:Skyrim.esm'};

  function createCustomQuests(deps) {
    deps = deps || {};
    var active = true;
    var GOLD_DESC = deps.goldDesc;
    var places = {};
    var huntBundles=deps.huntBundles || (typeof MERCHANT_TRADING!=='undefined' && MERCHANT_TRADING.huntBundles);
    var retrievalRows=deps.retrievalData ? JSON.parse(JSON.stringify(deps.retrievalData.sources)) : [];
    var retrievalByQuest=Object.create(null);
    var retrievalPlaces={satchel:'The roadside sack outside Whiterun',ledger:'The upstairs books at Riverwood Trader',
      signet: "The chest in Redoran's Retreat",locket:'The urn in Bleak Falls Temple',
      case:'The strongbox at Whiterun Stables',dispatch:'The chest in Halted Stream Camp',
      seal:'The chest inside the Silent Moons Camp ruins'};
    retrievalRows.forEach(function(source){retrievalByQuest[source.quest]=source;});
    var eligibility = deps.eligibility, gates = Object.create(null);
    if (!eligibility || typeof eligibility.validate !== 'function' || typeof eligibility.check !== 'function' ||
        typeof deps.readCharacter !== 'function') throw new Error('The custom quests have no eligibility rules.');
    SCARCE.concat(SCENE).forEach(function(row){gates[row.id]=eligibility.validate(row.gate);});
    var kills = deps.killContracts;
    var budget=typeof MERCHANT_TRADING!=='undefined' ? MERCHANT_TRADING.sceneBudget : null;
    if(expandedRows.length && !budget)throw new Error('Expanded scene reward authority is unavailable.');
    var rules=deps.questRules || {leaveSeconds:0,pay:{},revision:0};
    function payBounds(row) { return row.expanded ? [10,150] : [0,100000]; }
    function validPay(row, gold) {
      var bounds=payBounds(row);
      return Number.isSafeInteger(gold) && gold>=bounds[0] && gold<=bounds[1];
    }
    function payFor(row,open) {
      var rule=rules.pay[row.id];
      if(!open)return rule ? rule.gold : row.gold;
      var revision=Number.isSafeInteger(open.payRevision)?open.payRevision:0;
      if(rule && rule.liveRevision>revision)return rule.liveGold;
      var saved=row.expanded ? open.terms && open.terms.gold : open.rewardGold;
      return saved===undefined ? row.gold : saved;
    }
    function staffSettings() {
      return {leaveSeconds:rules.leaveSeconds,mode:rules.mode||'new',on:rules.closed!==true,rows:SCENE.filter(row=>row.kind==='kill').map(function(row){
        var rule=rules.pay[row.id], bounds=payBounds(row);
        return {id:row.id,name:row.name,gold:payFor(row,null),mode:rule&&rule.mode||'new',min:bounds[0],max:bounds[1]};
      })};
    }
    /*
      WHAT STAFF TURNED OFF: one job, or every guild job there is (id ''). It
      is offered to nobody new; whoever holds it finishes it as they took it.
      Commissions and the staff's own quests ask here too.
    */
    function isOff(id) { return rules.closed===true || !!id && !!rules.off && rules.off[id]===true; }
    function isJobOff(id) { return !!rules.off && rules.off[id]===true; }
    /* Every job written in the game's files, for the staff page. */
    function catalogue() {
      return SCARCE.concat(SCENE).map(function(row){
        var retrieval=retrievalByQuest[row.id];
        var ref=row.merchantRef || retrieval && retrieval.merchant || LEGACY_OFFER_REF[row.id] || '';
        return {id:row.id,name:row.name,kind:row.kind==='kill'?'kill':row.kind==='lesson'?'lesson':'bring',giver:ref,who:row.who||'Anybody',gate:row.gate,
          text:row.check||(row.scarce?'Draw up to '+row.holds+', return '+row.ask+' and keep the rest.':''),count:row.count||row.ask||1,
          gold:row.kind==='kill'?payFor(row,null):row.scarce?0:row.gold,hours:row.hours||0,off:isJobOff(row.id),
          pay:row.kind==='kill'?{min:payBounds(row)[0],max:payBounds(row)[1]}:null};
      });
    }
    function changeSettings(words,council) {
      if(!deps.writeQuestRules || rules.error)return {ok:false,why:'Quest settings storage is unavailable.'};
      var next=JSON.parse(JSON.stringify(rules));
      if(words[0]==='leave' && words.length===2 && /^\d+$/.test(words[1])) {
        var seconds=Number(words[1]);
        if(!Number.isSafeInteger(seconds)||seconds<0||seconds>604800)return {ok:false,why:'Choose a wait from 0 to 604800 seconds.'};
        next.leaveSeconds=seconds;
      } else if(words[0]==='mode' && words.length===2 && ['new','live'].includes(words[1])) {
        next.mode=words[1];
      } else if(words[0]==='all' && words.length===2 && ['on','off'].includes(words[1])) {
        if(words[1]==='off')next.closed=true; else delete next.closed;
      } else if(words[0]==='job' && words.length===3 && /^[a-z0-9][a-z0-9-]{0,60}$/.test(words[1]) && ['on','off'].includes(words[2])) {
        next.off=next.off||{};
        if(words[2]==='off')next.off[words[1]]=true; else delete next.off[words[1]];
      } else if(words[0]==='pay' && words.length===4 && /^\d+$/.test(words[2]) && ['new','live'].includes(words[3])) {
        var row=byId[words[1]], gold=Number(words[2]);
        if(!row||row.kind!=='kill'||!validPay(row,gold))return {ok:false,why:'Choose a valid kill job and reward within its limits.'};
        if(gold>1000 && council!==true)return {ok:false,why:'Only the Council sets a reward over 1,000 gold.'};
        if(next.revision===Number.MAX_SAFE_INTEGER)return {ok:false,why:'The quest settings revision is exhausted.'};
        var previous=next.pay[row.id]||{}, revision=++next.revision;
        next.pay[row.id]={gold:gold,mode:words[3],liveRevision:words[3]==='live'?revision:previous.liveRevision||0,
          liveGold:words[3]==='live'?gold:previous.liveGold===undefined?row.gold:previous.liveGold};
      } else return {ok:false,why:'Use /questsettings leave <seconds>, mode <new|live>, all <on|off>, job <quest-id> <on|off> or pay <quest-id> <gold> <new|live>.'};
      if(!deps.writeQuestRules(next))return {ok:false,why:'Quest settings could not be saved.'};
      rules=next;
      return {ok:true};
    }
    /*
      WHO GAVE EACH WORK AND WHEN IT WAS LAST PAID, for the Quests page: one row
      a work, { from, at, gold }, on the same record. A finished one is shown for
      thirty days and let go at the next one handed in.
    */
    var KEPT_MS=30*24*HOUR;
    function given(b,id,ref) {
      var name='';
      try { name=String(deps.traderName && deps.traderName(ref) || ''); } catch(e) { name=''; }
      var log=b.log=b.log||{};
      log[id]=Object.assign({},log[id],{from:name});
    }
    function handedIn(b,id,gold) {
      var log=b.log=b.log||{}, now=deps.now();
      Object.keys(log).forEach(function(k){if(!own(b.open,k) && !(log[k].at>now-KEPT_MS))delete log[k];});
      log[id]={from:log[id]&&log[id].from||'',at:now,gold:gold};
    }
    function finishedView(actor) {
      var held=questsOf(actor), log=held&&held.log||{}, since=deps.now()-KEPT_MS;
      return Object.keys(log).filter(function(id){return own(byId,id) && log[id].at>since;}).map(function(id){
        return {source:'Guild',kind:'Guild work',title:byId[id].name,from:log[id].from,paid:log[id].gold,at:log[id].at,keptTo:log[id].at+KEPT_MS};
      }).concat(deps.written?deps.written().finishedView(actor):[]);
    }
    function leaveWait(b,id) {
      var until=deps.now()+rules.leaveSeconds*1000;
      if(rules.leaveSeconds>0 && Number.isSafeInteger(until)) {
        b.cool[id]=Math.max(b.cool[id]||0,until);
        b.leftUntil[id]=b.cool[id];
      }
    }
    function traderFor(row,ref,recovery) {
      if(row.id==='mammoth'||row.id==='orchard')return active && typeof deps.traderRole==='function' && deps.traderRole(ref)==='Cook' && descOf(ref)===LEGACY_OFFER_REF[row.id];
      var retrieval=retrievalByQuest[row.id];
      if(retrieval) {
        if(!active || typeof deps.traderRole!=='function' || deps.traderRole(ref)!==retrieval.role)return false;
        var desc=descOf(ref);
        return desc===retrieval.merchant || recovery===true && desc===retrieval.destination;
      }
      if ((row.kind==='bakery' || row.kind==='lesson'))return active && typeof deps.traderRole==='function' &&
        deps.traderRole(ref)===row.role && descOf(ref)===row.merchantRef;
      if (typeof deps.traderRole!=='function') return !row.expanded;
      var role=deps.traderRole(ref);
      if(row.expanded)return active && typeof row.role==='string' && row.role.length>0 &&
        role===row.role && descOf(ref)===row.merchantRef;
      return active && (role==='' || typeof role==='string' && role===(row.role || LEGACY_TRADE[row.id]) &&
        descOf(ref)===LEGACY_OFFER_REF[row.id]);
    }
    function captureAdmission(actor,ref) {
      if(typeof deps.traderRole!=='function')return undefined;
      return typeof deps.traderAdmission==='function' ? deps.traderAdmission(actor,ref) || null : null;
    }
    function admitted(check) {
      return check===undefined || typeof check==='function' && check()===true;
    }
    /*
      WHAT EACH PERSON HOLDS IS ON THE CHARACTER (#1621), not in a map here.
      A map in this process was emptied by every restart: a scarce quest open
      at the time was gone while what it had drawn stayed in the pack, so
      twelve ebony out of Raven Rock Mine were kept with nothing left to put
      them back, and every cooldown came back at once. deps.load and deps.commit
      read one record on the character, { v, open, cool }. The server
      keeps it in the character's change form beside the pack and saves that
      form whole, so no save holds the goods without the quest that drew them.
      Nothing else holds it, so what the server enforces is what a restart
      reads.

      Inventory steps commit the complete next pack and quest record together.
      No intermediate save can close a quest without its reward, or count a
      draw without its goods. There is no compensating add, take or reopen.
    */
    if (typeof deps.load !== 'function' ||
        typeof deps.commit !== 'function' || typeof deps.identity !== 'function') {
      throw new Error('the custom quests have nowhere on the character to keep them');
    }
    var note = deps.log || function () {
      console.log('[quests] ' + Array.prototype.join.call(arguments, ' '));
    };
    var UNREAD = 'Your quests could not be read just now, so nothing changed. Tell staff with /helpme.';
    var UNWRITTEN = 'Quest work could not be committed just now. Tell staff with /helpme.';
    var traders = new Set();
    try {
      var data = (typeof NPC_POPULATION_DATA !== 'undefined') ? NPC_POPULATION_DATA : null;
      if (data && data.keep) {
        data.keep.forEach(function (row) {
          if (row[6] === 'trader') traders.add(row[0]);
        });
      }
    } catch (e) { /* the harness has no population table */ }

    function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
    function whole(n) {
      n = typeof n==='number' || typeof n==='string' ? Number(n) : 0;
      return (n > 0 && Math.floor(n) === n) ? n : 0;
    }
    /*
      One person's working quest view, read field by field rather than
      trusted whole. Unknown entries and expired cooldowns stay outside that
      view, but remain in the saved record. An unrelated action must preserve
      them and any malformed fields awaiting explicit recovery. Nothing
      there yet is nothing open and nothing waiting. A read that throws, or a
      value that is there and is not this record, is null: every step refuses
      and nothing is written over it, because writing would hand back every
      cooldown and forget what was drawn.
    */
    function questsOf(actor) {
      if (!active || deps.available && !deps.available()) return null;
      var raw,owner;
      try {
        owner=deps.identity(actor);
        if(!owner)return null;
        raw=deps.load(actor);
        if(deps.identity(actor)!==owner)return null;
      } catch (e) {
        note('could not read the quests of', actor + ':', e);
        return null;
      }
      return recordOf(actor, raw, owner);
    }
    // A saved quest record read into the working view, or null when it is not one.
    function recordOf(actor, raw, owner) {
      var out = { open: {}, cool: {}, lessons: {}, leftUntil:{}, owner:owner, expected: raw === undefined ? null : raw,
        before: {open: {}, cool: {}, lessons: {}, leftUntil:{}} };
      if (raw === undefined || raw === null) return out;
      if (typeof raw !== 'object' || Array.isArray(raw) || raw.v !== 1 ||
          ['open','cool'].some(function(key){return own(raw,key) &&
            (!raw[key] || typeof raw[key] !== 'object' || Array.isArray(raw[key]));})) {
        note('the quests on', actor, 'are not a quest record, so nothing is written over them');
        return null;
      }
      var open = (raw.open && typeof raw.open === 'object') ? raw.open : {};
      Object.keys(open).forEach(function (id) {
        var o = open[id];
        if(id==='mammoth') {out.open[id]=JSON.parse(JSON.stringify(o));return;}
        if (own(byId,id) && ['kill','bakery'].includes(byId[id].kind)) {
          out.open[id]=JSON.parse(JSON.stringify(o));
          return;
        }
        if (!own(byId, id) || !o || typeof o !== 'object') return;
        out.open[id] = {
          drawn: whole(o.drawn),
          kills: whole(o.kills),
          gem: (byId[id].gems && byId[id].gems.indexOf(o.gem) >= 0) ? o.gem : undefined,
          itemDesc: (typeof o.itemDesc === 'string' && o.itemDesc) ? o.itemDesc : null
        };
        // How many of the draws were the flawless gem (#4674), never more
        // than were drawn, and only for a gem that has one.
        var flawless = Math.min(whole(o.flawless), out.open[id].drawn);
        if (flawless > 0 && FLAWLESS[out.open[id].gem]) out.open[id].flawless = flawless;
      });
      var cool = (raw.cool && typeof raw.cool === 'object') ? raw.cool : {};
      var t = deps.now();
      Object.keys(cool).forEach(function (id) {
        if (!own(byId,id)) return;
        var until = whole(cool[id]);
        if (until > t) out.cool[id] = until;
      });
      if(own(raw,'lessons')) {
        if(!raw.lessons || typeof raw.lessons!=='object' || Array.isArray(raw.lessons))out.lessons=null;
        else for(const lesson of lessons) {
          const id=lesson.id;
          if(own(raw.lessons,id))out.lessons[id]=raw.lessons[id]===true;
        }
      }
      if(raw.leftUntil && typeof raw.leftUntil==='object')Object.keys(out.cool).forEach(function(id){
        if(raw.leftUntil[id]===out.cool[id])out.leftUntil[id]=out.cool[id];
      });
      out.before = JSON.parse(JSON.stringify({open: out.open, cool: out.cool, lessons:out.lessons,leftUntil:out.leftUntil}));
      if(raw.log && typeof raw.log==='object' && !Array.isArray(raw.log)) {
        out.log=JSON.parse(JSON.stringify(raw.log));
        out.before.log=JSON.parse(JSON.stringify(raw.log));
      }
      if(own(raw,'sceneBudget')) {
        out.sceneBudget=JSON.parse(JSON.stringify(raw.sceneBudget));
        out.before.sceneBudget=JSON.parse(JSON.stringify(raw.sceneBudget));
      }
      CLAWS_KEPT.forEach(function (key) {
        if (own(raw, key)) { out[key] = out.before[key] = raw[key]; }
      });
      return out;
    }
    /*
      THE WAITS AND THE DAILY ALLOWANCE ARE THE PERSON'S (#4843), not the
      character's. Each record stays on its own character, where the pack it
      drew into is, and a job is offered only when none of the account's
      other characters on this server has it open or waiting, and the
      allowance counts what they were paid and hold too. Without this, three
      characters took each job three times in one wait and the 150 gold a day
      three times. deps.kin names the account's other characters, forgotten
      ones included (the door list), or null when the list names no account
      for this one, which leaves it alone. A record of theirs that does not
      read refuses the job, the same as this character's own would.
    */
    function othersOf(actor, requireKin) {
      var out = {open: {}, cool: {}, lessons: {}, leftUntil:{}, gold: 0, count: 0};
      var kin = null;
      try { kin = typeof deps.kin === 'function' ? deps.kin(actor) : null; } catch (e) { return null; }
      if (!Array.isArray(kin)) return requireKin ? null : out;
      out.account=true;
      for (var i = 0; i < kin.length; i++) {
        var raw;
        try { raw = deps.load(kin[i]); } catch (e) { note('could not read the quests of', kin[i] + ':', e); return null; }
        var o = recordOf(kin[i], raw, null);
        if (!o) return null;
        if(!o.lessons)out.account=false;
        else Object.assign(out.lessons,Object.fromEntries(Object.entries(o.lessons).filter(([,done])=>done)));
        Object.keys(o.open).forEach(function (k) { out.open[k] = true; });
        Object.keys(o.cool).forEach(function (k) { if (o.cool[k] > (out.cool[k] || 0)) out.cool[k] = o.cool[k]; });
        Object.keys(o.leftUntil).forEach(function(k){out.leftUntil[k]=Math.max(out.leftUntil[k]||0,o.leftUntil[k]);});
        if (o.sceneBudget !== undefined && budget) {
          var v = budget.inspect(o.sceneBudget, deps.now());
          if (!v.ok) return null;
          out.gold += v.paidGold + v.reservedGold;
          out.count += v.openCount;
        }
      }
      return out;
    }

    // Whether the work a dungeon lesson follows (#8108) is finished on this account.
    /* A dungeon that is away until its turn comes (dungeon-rest.ts, #10367): its work has no last day, so it may be taken and waits. */
    function awayWords(place) {return ' '+place+' is quiet now, with nothing to fight there. This work waits until it is dangerous again.';}
    /* One staff shut down: nobody is sent there, and work already held waits. */
    function shutWords(place) {return ' '+place+' is closed for now, and nobody is sent there.';}
    function delveShut(row) {return !!row.delve && typeof deps.roomShut==='function' && deps.roomShut(row);}
    function delveOpen(row,held,others) {
      var after=row.delve && row.delve.after;
      if(!after)return true;
      return !!(held && held.lessons && held.lessons[after] || others && others.lessons && others.lessons[after]);
    }
    /*
      For the dungeon (#8108, dungeon-quests.ts): whether this character holds
      the work open now, and whether the account has finished it.
    */
    function holdsOpen(actor,id) {
      var b=questsOf(actor);
      return !!(b && own(b.open,id));
    }
    function lessonComplete(actor,id) {
      var b=questsOf(actor),others=b && othersOf(actor);
      if(!b || !others)return false;
      return !!(b.lessons && b.lessons[id] || others.lessons[id]);
    }
    function lessonAvailable(actor,id,held,accepting) {
      if(byId[id].perCharacter)return !!(held.before.lessons && !held.before.lessons[id]);
      const others=othersOf(actor);
      return !!(held.before.lessons && others && others.account && !held.before.lessons[id] &&
        !others.lessons[id] && (!accepting || !own(others.open,id)));
    }
    /*
      ONE CLAW PER CHARACTER (#8108). Why this character may not take or turn
      in work that gives a claw: it carries the claw now. '' when it does not.
      Having done the work once is the lesson's own once.
    */
    function clawRefusal(actor,row) {
      return row.claw && deps.countGoods(actor,row.claw)>0 ? 'claw-had' : '';
    }
    // The token a fetch delve put in the pack (#10510), taken back at the turn-in and on leaving.
    function tokenBack(actor,row,open) {
      return row.delve && row.delve.fetch && open && open.drawn>0 && deps.countGoods(actor,row.delve.fetch)>0 ?
        [{item:row.delve.fetch,count:-1}] : [];
    }
    /*
      The end chest of a fetch delve was opened (#10510, dungeon-quests.ts
      endChest): the token goes into the pack in the same save that marks it
      found. True when it was given now.
    */
    function tokenFound(actor,id) {
      const row=byId[id], b=questsOf(actor), open=b && b.open[id];
      if(!open || !row.delve || !row.delve.fetch || open.drawn>0)return false;
      open.drawn=1;open.itemDesc=row.delve.fetch;
      return keep(actor,b,[{item:row.delve.fetch,count:1}]);
    }
    // For the dungeon: whether work this character holds is ready to turn in.
    function lessonReady(actor,id) {
      const b=questsOf(actor);
      return !!(b && own(b.open,id) && lessonFinished(actor,byId[id],b));
    }
    // Whether the lesson's own task is done: kills and a found token are on the held work itself.
    function lessonFinished(actor,row,held) {
      const open=held.open[row.id], delve=row.delve;
      if(delve && delve.kills && !(open && open.kills>=delve.kills))return false;
      if(delve && delve.fetch)return !!open && open.drawn>0;
      return !!(delve && delve.kills && !delve.chest) || deps.lessonDone(actor,row);
    }
    // When this job opens again for the person: the latest wait on any of their characters.
    function waitOf(b, others, id) {
      return Math.max(b.cool[id] || 0, others && others.cool[id] || 0);
    }
    // Apply only edits made to the working view, never its read normalization.
    // This keeps newer quest fields and unrelated damaged records verbatim.
    function recordEdits(raw, before, after) {
      var next = JSON.parse(JSON.stringify(raw || {}));
      Object.keys(before).forEach(function(key){
        if (!own(after,key)) delete next[key];
      });
      Object.keys(after).forEach(function(key){
        if (JSON.stringify(before[key]) === JSON.stringify(after[key])) return;
        var left=before[key], right=after[key], original=next[key];
        if (left && right && typeof left==='object' && typeof right==='object' &&
            !Array.isArray(left) && !Array.isArray(right)) {
          next[key]=recordEdits(original && typeof original==='object' && !Array.isArray(original) ? original : {},left,right);
        } else next[key]=right;
      });
      return next;
    }
    function keep(actor, b, changes, eligible, abandoned) {
      try {
        if (!active || deps.available && !deps.available() || deps.identity(actor)!==b.owner) return false;
        var after={open:b.open,cool:b.cool,lessons:b.lessons,leftUntil:b.leftUntil};
        ['killHistory','killUncertain','sceneBudget','log'].concat(CLAWS_KEPT).forEach(function(key){if(own(b,key))after[key]=b[key];});
        var next = recordEdits(b.expected || {v:1,open:{},cool:{}}, b.before, after);
        next.v = 1;
        if(Buffer.byteLength(JSON.stringify(next),'utf8')>16384)return false;
        if(deps.identity(actor)!==b.owner)return false;
        var original=b.admission, finalSession=b.finalAdmission, admission=original;
        // Caller checks may reenter, then eligibility reads the final snapshot.
        // Only the captured callback-free session check follows that read.
        if(eligible)admission=function(){return admitted(original) && eligible() && admitted(finalSession);};
        if(!admitted(admission))return false;
        if (changes && changes.length && globalThis.__thornswoodPurse) globalThis.__thornswoodPurse.about(actor, 'Guild work', '');
        var kept=deps.commit(actor, b.expected, next, changes || [],admission,abandoned).ok === true;
        if(kept&&deps.held)deps.held(actor,next.open);
        return kept;
      } catch (e) {
        note('could not write the quests of', actor + ', so nothing changed:', e);
        return false;
      }
    }
    function usable() {
      // These are callback-free service flags and metadata references. No
      // native query may follow the final character read at commit admission.
      return (!deps.available || deps.available()) && (!deps.rulesCurrent || deps.rulesCurrent()) && active;
    }
    function sceneTerms(row,b) {
      var entry=b.open[row.id],terms=entry && entry.terms;
      if(!row.expanded || !budget || b.sceneBudget===undefined || !budget.inspect(b.sceneBudget,deps.now()).ok ||
          !terms || terms.hash!==row.sourceHash || !validPay(row,terms.gold) || terms.hours!==row.hours ||
          terms.merchant!==row.merchantRef || terms.role!==row.role)return false;
      var held=b.sceneBudget.held[row.id];
      return !!held && held.token===terms.token && held.gold===terms.gold;
    }
    function sceneActionToken(row,b) {
      if(!row.expanded || !budget || b.sceneBudget===undefined || !budget.inspect(b.sceneBudget,deps.now()).ok)return null;
      var held=b.sceneBudget.held[row.id],entry=b.open[row.id];
      var token=held ? held.token : entry && entry.terms && entry.terms.token;
      return Number.isSafeInteger(token) && token>0 ? token : null;
    }
    function sceneActionCurrent(row,b,token) {
      var current=sceneActionToken(row,b);
      return current!==null && token==='@'+current;
    }
    function current(actor, owner) {return owner && deps.identity(actor)===owner && usable();}
    function qualify(actor, row, held, atCommit) {
      try {
        if (!held || !current(actor,held.owner)) return {ok:false,why:'unwritten'};
        var gate=gates[row.id], state=gate.open===true ? null : deps.readCharacter(actor);
        var result=eligibility.check(gate,state);
        // During final admission the native CAS owns the original body fence.
        // An identity query here could invalidate the progression just read.
        if(!(atCommit ? usable() : current(actor,held.owner)))return {ok:false,why:'unwritten'};
        return result;
      } catch(error) {return {ok:false,why:'eligibility'};}
    }
    function creatureOk(match, name) {
      var n = String(name || '').toLowerCase().trim();
      if (n.indexOf('dragon') >= 0) return false;
      if (match === 'wolf') return /(?:^|\s)wolf(?:$|\s)/.test(n);
      if (match === 'sabre cat') return n.indexOf('sabre cat') >= 0 || n.indexOf('sabrecat') >= 0;
      if (match === 'bandit') return n.indexOf('bandit') >= 0;
      if (match === 'bear') return /(?:^|\s)bear(?:$|\s)/.test(n);
      if (match === 'skeleton') return n.indexOf('skeleton') >= 0;
      if (match === 'giant') return /(?:^|\s)giant(?:$|\s)/.test(n) && n.indexOf('spider') < 0;
      return false;
    }
    function lineup() {
      return {
        scarce: SCARCE.map(function (row) {
          return { id: row.id, name: row.name, who: row.who, ask: row.ask, holds: row.holds, hours: row.hours };
        }),
        scene: SCENE.map(function (row) {
          return {
            id: row.id, name: row.name, check: row.check, gold: row.gold, hours: row.hours,
            kind: row.kind, count: row.count, match: row.match
          };
        })
      };
    }
    function offerWork(actor, id, opts, held) {
      var row = byId[id];
      if (!row) return { ok: false, why: 'unknown' };
      if(typeof deps.traderRole==='function' && !boundOffer(row))return {ok:false,why:'unbound'};
      if (isOff(id)) return {ok:false,why:'retired'};
      if (!traderFor(row,opts && opts.traderRef)) return {ok:false,why:'role'};
      var b = held || questsOf(actor);
      if (!b) return { ok: false, why: 'unread' };
      if (own(b.open,id)) return { ok: false, why: 'open' };
      var others = othersOf(actor,row.kind==='bakery');
      if (!others) return { ok: false, why: 'unread' };
      if (own(others.open,id) && !row.perCharacter) return { ok: false, why: 'open' };
      if(row.kind==='lesson') {
        if(!b.lessons || !row.perCharacter && !others.account)return {ok:false,why:'unavailable'};
        if(b.lessons[id] || !row.perCharacter && others.lessons[id])return {ok:false,why:'lesson-complete'};
        var had=clawRefusal(actor,row);
        if(had)return {ok:false,why:had};
        // Dungeon work that follows other work (#8108) waits for it.
        if(!delveOpen(row,b,others))return {ok:false,why:'delve-before'};
        if(delveShut(row))return {ok:false,why:'unavailable'};
      }
      var left=waitOf(b,row.perCharacter?null:others,id)-deps.now();
      if (left>0) return {ok:false,why:'cooldown',waitMinutes:Math.ceil(left/60000)};
      var gate = qualify(actor, row, b);
      if (!gate.ok) return gate;
      var eligible=function(){return traderFor(row,opts && opts.traderRef) &&
        (row.kind!=='lesson' || lessonAvailable(actor,id,b,true)) && qualify(actor,row,b,true).ok;};
      given(b,id,opts && opts.traderRef);
      if (row.kind==='kill') {
        if(!kills)return {ok:false,why:'unbound'};
        if(typeof deps.traderRole==='function') {
          var source=kills.rows.find(function(r){return r.id===id;});
          if(!source || !deps.traderHold || deps.traderHold(opts && opts.traderRef)!==source.hold)return {ok:false,why:'hold'};
        }
        var accepted=kills.take(b,id);
        if(!accepted.ok)return accepted;
        var gold=payFor(row,null);
        if(rules.pay[id]) { b.open[id].rewardGold=gold; b.open[id].payRevision=rules.revision; }
        if(row.expanded) {
          var mine=budget.inspect(b.sceneBudget,deps.now());
          if(!mine.ok)return mine;
          if(mine.openCount+others.count>=3)return {ok:false,why:'open-limit'};
          if(mine.availableGold-others.gold<gold)return {ok:false,why:'allowance'};
          var reserved=budget.reserve(b.sceneBudget,id,gold,deps.now());
          if(!reserved.ok)return reserved;
          b.sceneBudget=reserved.next;
          b.open[id].terms={hash:row.sourceHash,gold:gold,hours:row.hours,
            merchant:row.merchantRef,role:row.role,token:reserved.token};
        }
        return keep(actor,b,[],eligible) ? {ok:true} : {ok:false,why:'unwritten'};
      }
      if (row.kind==='bakery') {
        const accepted=deps.now();
        const nextOrder=accepted+row.hours*HOUR;
        if(!Number.isSafeInteger(nextOrder) || accepted<=0)return {ok:false,why:'unwritten'};
        b.open[id]={token:accepted};
        // Reserve the supply interval in the same write that issues ingredients.
        // Finishing or leaving can never collect a second kit during that interval.
        b.cool[id]=nextOrder;
        return keep(actor,b,row.goods,eligible) ? {ok:true} : {ok:false,why:'unwritten'};
      }
      if (row.gems) {
        var gem = opts && opts.gem;
        if (row.gems.indexOf(gem) < 0) return { ok: false, why: 'gem' };
      }
      b.open[id] = { drawn: 0, kills: 0, gem: opts && opts.gem, itemDesc: null };
      if(id==='mammoth')b.open[id].bundles=[];
      if (!keep(actor, b, [], eligible)) return { ok: false, why: 'unwritten' };
      return { ok: true };
    }
    function drawScarce(actor,ref,row,data,sources,rules,stockReader,messages) {
      var unavailable={ok:false,text:messages.unavailable};
      if(!active || !data || data.quest!==row.id || !sources || typeof rules!=='function' || typeof stockReader!=='function')return unavailable;
      var held=questsOf(actor),open=held && held.open[row.id],item=data.sources[0].item;
      if(!held)return unavailable;
      if(!open)return {ok:false,text:messages.closed};
      if(open.drawn>=row.holds)return {ok:false,text:messages.full};
      if(open.drawn>0 && open.itemDesc!==item)return unavailable;
      var eligible=function(atCommit){return active && sources.verify(actor,ref) && !rules(actor) && qualify(actor,row,held,atCommit===true).ok;};
      if(!eligible())return {ok:false,text:messages.refused};
      var stock=stockReader(),wrote=false;
      if(!stock || typeof stock.take!=='function')return unavailable;
      open.drawn+=1;open.itemDesc=item;
      var taken=stock.take(ref,data.sources[0].returnMinutes*60000,function(){
        wrote=keep(actor,held,[{item:item,count:1}],function(){return eligible(true);});
        // Unknown native outcomes retain the reservation; only definite refusal releases it.
        return wrote || typeof deps.available==='function' && !deps.available();
      });
      if(!wrote)return taken.waitMs>0?{ok:false,text:messages.wait}:unavailable;
      return {ok:true,count:1};
    }
    function harvestOrchard(actor,ref,base,sowing) {
      var row=byId.orchard,held=questsOf(actor),open=held && held.open.orchard;
      var unavailable={ok:false,text:'The orchard work is unavailable for now.'};
      if(!held || !deps.orchardSources || !deps.orchardPlots || !deps.orchardPlots.available() || !deps.orchardSources.verify(actor,ref))return unavailable;
      if(!open && !qualify(actor,row,held).ok)return {ok:false,text:"This orchard needs Expert Farmer standing."};
      var farm=deps.orchardFarming && deps.orchardFarming();
      if(!farm || typeof farm.harvestQuest!=='function' || sowing && typeof farm.sowQuest!=='function')return unavailable;
      var owner=held.owner,wrote=false;
      var currentOwner=function(){return active && current(actor,owner);};
      function award(item,n,fence) {
        if(item!=='64b2e:Skyrim.esm' || !Number.isSafeInteger(n) || n<=0 || open && !Number.isSafeInteger(open.drawn) ||
          open && (open.drawn+n>row.holds || open.drawn>0 && open.itemDesc!==item))return false;
        if(open){open.drawn+=n;open.itemDesc=item;}
        wrote=keep(actor,held,[{item:item,count:n}],function(){
          return currentOwner() && fence() && deps.orchardSources.verify(actor,ref) && qualify(actor,row,held,true).ok;
        });
        return wrote ? true : typeof deps.available==='function' && !deps.available() ? null : false;
      }
      award.current=currentOwner;
      award.sourceCurrent=function(){return currentOwner() && deps.orchardSources.verify(actor,ref);};
      award.seed=function(item,fence) {
        if(item!=='64b2e:Skyrim.esm')return false;
        var done=keep(actor,held,[{item:item,count:-1}],function(){
          return currentOwner() && fence() && deps.orchardSources.verify(actor,ref) && qualify(actor,row,held,true).ok;
        });
        return done ? true : typeof deps.available==='function' && !deps.available() ? null : false;
      };
      var text=sowing ? farm.sowQuest(actor,ref,base,award) : farm.harvestQuest(actor,ref,base,award);
      return {ok:wrote,text:text || unavailable.text};
    }
    function harvestScarce(actor,ref) {
      return drawScarce(actor,ref,byId.crimson,deps.harvestData,deps.harvestSources,deps.harvestRules,deps.harvestStock,{
        unavailable:'This crimson plant is unavailable for now.',closed:'Take the crimson work from the Winterhold Alchemist first.',
        full:'This work has given you all eight plants. Return or abandon it first.',
        refused:'This plant needs Gatherer standing and a closer approach.',
        wait:'This crimson plant has already been picked. Come back after it returns.'});
    }
    function fishScarce(actor,ref) {
      return drawScarce(actor,ref,byId.pearl,deps.fishingData,deps.fishingSources,deps.fishingRules,deps.fishingStock,{
        unavailable:'This pearl bed is unavailable for now.',closed:'Take the pearl-bed work from the Solstheim Enchanter first.',
        full:'This work has given you all three pearls. Return or abandon it first.',
        refused:'This bed needs Expert Fisher standing, a suitable pole and a closer approach.',
        wait:'This pearl bed has already been gathered. Come back after it returns.'});
    }
    function longfinScarce(actor,ref) {
      return drawScarce(actor,ref,byId.longfin,deps.longfinData,deps.longfinSources,deps.longfinRules,deps.fishingStock,{
        unavailable:'This longfin water is unavailable for now.',closed:'Take the longfin work from the Haafingar Alchemist first.',
        full:'This work has given you all eight fish. Return or abandon it first.',
        refused:'This water needs Master Fisher standing, a suitable pole and a closer approach.',
        wait:'This longfin water has already been gathered. Come back after it returns.'});
    }
    function geodeScarce(actor,ref) {
      return drawScarce(actor,ref,byId.geode,deps.geodeData,deps.geodeSources,deps.geodeRules,deps.geodeStock,{
        unavailable:'This geode is unavailable for now.',closed:'Take the geode work from the Winterhold Enchanter first.',
        full:'This work has given you all six gems. Return or abandon it first.',
        refused:'This geode needs Enchanter standing and a closer approach.',
        wait:'This geode has already been worked. Come back after it returns.'});
    }
    function dressMammoth(actor,ref,base) {
      var unavailable={ok:false,text:'This mammoth ground is unavailable for now.'};
      if(!active || !huntBundles || !deps.mammothSources || !deps.mammothGoods || !deps.mammothStock || base!=='dd641:Skyrim.esm')return unavailable;
      var held=questsOf(actor),entry=held && held.open.mammoth,row=byId.mammoth;
      if(!held)return unavailable;
      if(!entry)return {ok:false,text:'Take the mammoth-ground work from the Whiterun Cook first.'};
      var before=huntBundles.readMammothDraw(entry);
      if(!before)return unavailable;
      if(before.drawn>=3)return {ok:false,text:'This work has given you all three mammoths. Return or abandon it first.'};
      var body=deps.mammothSources.read(actor,ref);
      if(!body || !qualify(actor,row,held).ok)return {ok:false,text:'This ground needs Master Hunter standing and a closer approach to an undisturbed mammoth carcass.'};
      var goods=deps.mammothGoods(actor,base);
      var appended=huntBundles.appendMammothDraw(before,Object.assign({},body,{goods:goods}));
      if(!appended.ok)return unavailable;
      var stock=deps.mammothStock(),wrote=false;
      if(!stock || typeof stock.dress!=='function')return unavailable;
      held.open.mammoth=appended.next;
      var fence=function(){return active && deps.mammothSources.verify(actor,ref,body);};
      var changes=[{item:'3ad6c:Skyrim.esm',count:goods[0]},{item:'669a4:Skyrim.esm',count:goods[1]}];
      var claimed=stock.dress(ref,function(){
        wrote=keep(actor,held,changes,function(){return fence() && qualify(actor,row,held,true).ok;});
        return wrote || typeof deps.available==='function' && !deps.available();
      },fence);
      if(!wrote)return claimed.ok ? unavailable : {ok:false,text:'This carcass cannot be dressed now.'};
      return {ok:true,text:'You take '+goods[0]+' Mammoth Tusk and '+goods[1]+' Mammoth Snout off the mammoth.'};
    }
    function bindPlace(id, place) {
      if (!byId[id]) return null;
      places[id] = place || {};
      return places[id];
    }
    function rareShut(actor, refrId, seam, held) {
      var id = RARE[seam && seam.name];
      if (!id) return null;
      var row = byId[id];
      var gate = qualify(actor, row, held);
      if (!gate.ok) return row.name + ' takes ' + (row.rank ? row.rank.charAt(0).toUpperCase() + row.rank.slice(1) + ' ' : '') + row.classKey.charAt(0).toUpperCase() + row.classKey.slice(1) + '.';
      if (!held) return UNREAD;
      var open = held.open[id];
      if (!open) return 'This place is shut.';
      var place = places[id] || {};
      if (row.gems && seam.name !== open.gem) return 'This place is shut.';
      var cell = row.gems ? (place.cells && place.cells[open.gem]) : place.cell;
      var veinCell = deps.cellOf ? deps.cellOf(refrId) : '';
      if (!cell || veinCell !== cell) return 'This place is shut.';
      if (open.drawn >= row.holds) return 'This place has nothing left until you turn the work in.';
      return null;
    }
    /* The flawless gem a swing gives instead of the plain one, or null. */
    function flawlessOf(seam, roll) {
      var item = seam && FLAWLESS[seam.name];
      var r = Number(roll) * 100;
      return item && r >= 0 && r < FLAWLESS_PCT ? item : null;
    }
    function giveRare(actor, refrId, seam, held) {
      var b = held || questsOf(actor);
      var shut = rareShut(actor, refrId, seam, b);
      if (shut) return { ok: false, text: shut };
      var id = RARE[seam.name];
      var row = byId[id];
      var open = b.open[id];
      var flawless = flawlessOf(seam, (deps.random || Math.random)());
      open.drawn += 1;
      open.itemDesc = seam.ore;
      if (flawless) open.flawless = (open.flawless || 0) + 1;
      if (!keep(actor, b, [{item: flawless || seam.ore, count: 1}], function(){return qualify(actor,row,b,true).ok;}))
        return { ok: false, text: UNWRITTEN };
      return { ok: true, text: open.drawn >= row.holds ? 'That is all this place will give you.' : '' };
    }
    function mineRare(actor, refrId, seam) {
      var held=questsOf(actor),original=held && held.owner;
      if(!original)return UNREAD;
      var classGateFn = deps.classGate || classGate;
      var toolGateFn = deps.toolGate || toolGate;
      var miningFn = deps.mining || mining;
      var stopMiningFn = deps.stopMining || stopMining;
      var swingingFn = deps.swinging || swinging;
      var toolIdFn = deps.toolIdIn || toolIdIn;
      var swingFn = deps.swing || swing;
      var notifyFn = deps.notify || notify;
      var sayFn = deps.say || say;
      var creditFn = deps.creditWork || creditWork;
      var wearFn = deps.wearTool || wearTool;
      var anim = deps.swingAnim || SWING_MINE;
      var refused = classGateFn(actor, 'mine');
      if (refused) return refused;
      var tool = toolGateFn(actor, 'miner');
      if (tool) return tool;
      var shut = rareShut(actor, refrId, seam, held);
      if (shut) return shut;
      if(deps.identity(actor)!==original)return UNREAD;
      if (deps.ready && !deps.ready(actor)) return 'Quest work is waiting on a saved inventory change.';
      if (deps.identity(actor)!==original || !active || deps.available && !deps.available()) return UNREAD;
      var wasMining = miningFn(actor);
      if (deps.identity(actor)!==original || !active || deps.available && !deps.available()) return UNREAD;
      if (wasMining) { stopMiningFn(actor); return 'You put the pick down.'; }
      if (swingingFn(actor)) return '';
      var pick = toolIdFn(actor, 'miner');
      if(deps.identity(actor)!==original)return UNREAD;
      swingFn(actor, anim, function () {
        if (!active || deps.identity(actor) !== original) return;
        var result = giveRare(actor, refrId, seam, held);
        if (result.text) { notifyFn(actor, result.text); sayFn(actor, result.text); }
        if (!result.ok || !active || deps.available && !deps.available() || deps.identity(actor) !== original) return;
        try { creditFn(actor, 'mine'); } catch (e) {}
        if (!active || deps.available && !deps.available() || deps.identity(actor)!==original) return;
        try { wearFn(actor, 'miner'); } catch (e) {}
      }, { tool: pick, alive: function(){return active && (!deps.available || deps.available()) && deps.identity(actor) === original;} });
      return '';
    }
    function bakeryDelivery(actor,row) {
      let remaining=row.count;
      const changes=[];
      // Plain, burnt, then fine, so a player can keep their best portions.
      for(const item of deps.bakeryPortions) {
        const count=Math.min(remaining,deps.countGoods(actor,item));
        if(count>0)changes.push({item,count:-count});
        remaining-=count;
      }
      return remaining===0 ? changes : null;
    }
    function bakeryToken(open) {
      return open && Number.isSafeInteger(open.token) && open.token>0 ? open.token : null;
    }
    /* What an open scarce work has drawn, as [{item, count}]: the plain
       draws, then the flawless ones (#4674). */
    function drawnGoods(open) {
      var flawlessItem = open.flawless > 0 ? FLAWLESS[open.gem] : null;
      var flawless = flawlessItem ? Math.min(open.flawless, open.drawn) : 0;
      var out = [];
      if (open.drawn - flawless > 0) out.push({item: open.itemDesc, count: open.drawn - flawless});
      if (flawless > 0) out.push({item: flawlessItem, count: flawless});
      return out;
    }
    function walkAway(actor, id, held, token) {
      var b = held || questsOf(actor);
      if (!b) return { ok: false, why: 'unread' };
      if(own(byId,id) && byId[id].expanded) {
        if(!budget || b.sceneBudget===undefined || !budget.inspect(b.sceneBudget,deps.now()).ok)
          return {ok:false,why:'recovery'};
        if(!sceneActionCurrent(byId[id],b,token))return {ok:false,why:'session'};
        var liability=b.sceneBudget.held[id],hasOpen=own(b.open,id);
        if(!liability && !hasOpen)return {ok:false,why:'none'};
        if(liability) {
          // Abandon owns this same-ID liability in the current actor snapshot.
          // It pays nothing, including when progress or copied terms are damaged.
          var released=budget.cancel(b.sceneBudget,id,liability.token,deps.now());
          if(!released.ok)return released;
          b.sceneBudget=released.next;
        }
        if(hasOpen) {
          var left=kills && kills.abandon(b,id);
          if(!left || !left.ok)return left || {ok:false,why:'unbound'};
        }
        leaveWait(b,id);
        return keep(actor,b,[]) ? {ok:true} : {ok:false,why:'unwritten'};
      }
      if (own(byId,id) && byId[id].kind==='kill') {
        if(!kills)return {ok:false,why:'unbound'};
        var left=kills.abandon(b,id);
        if(!left.ok)return left;
        leaveWait(b,id);
        return keep(actor,b,[]) ? {ok:true} : {ok:false,why:'unwritten'};
      }
      var open = b.open[id];
      if (!open) return { ok: false, why: 'none' };
      if(byId[id].kind==='bakery') {
        const current=bakeryToken(open);
        if(current===null || token!=='@'+current)return {ok:false,why:'session'};
        delete b.open[id];
        leaveWait(b,id);
        return keep(actor,b,[]) ? {ok:true,left:true} : {ok:false,why:'unwritten'};
      }
      if(byId[id].kind==='lesson') {
        // A token the dungeon gave for this work (#10510) goes back with it.
        const back=tokenBack(actor,byId[id],open);
        delete b.open[id];
        leaveWait(b,id);
        return keep(actor,b,back) ? {ok:true,left:true} : {ok:false,why:'unwritten'};
      }
      var hours=byId[id] && byId[id].hours, now=deps.now(), until=now+hours*3600000;
      // Use only this work's existing normal duration. A partial collection
      // with unavailable terms must fail closed inside the locked snapshot.
      var abandoned={quest:id,until:typeof hours==='number' && isFinite(hours) && hours>0 &&
        Number.isSafeInteger(until) && until>now ? until : null};
      if(id==='mammoth') {
        var bundle=huntBundles && huntBundles.mammothAbandon(open);
        if(!bundle || !bundle.ok)return {ok:false,why:'unavailable'};
        var changes=bundle.changes.map(function(change){return Object.assign({},change,{upTo:true});});
        delete b.open[id];
        leaveWait(b,id);
        return keep(actor,b,changes,undefined,changes.length?abandoned:undefined) ? {ok:true} : {ok:false,why:'unwritten'};
      }
      var changes = drawnGoods(open).map(function (c) { return {item: c.item, count: -c.count, upTo: true}; });
      delete b.open[id];
      leaveWait(b,id);
      if (!keep(actor, b, changes, undefined, changes.length?abandoned:undefined)) return { ok: false, why: 'unwritten' };
      return { ok: true };
    }
    function offer(actor,id,opts,held) {
      if(!byId[id])return {ok:false,why:'unknown'};
      var admission=captureAdmission(actor,opts && opts.traderRef);
      if(!admitted(admission))return {ok:false,why:'session'};
      var b=held || questsOf(actor);
      if(!b)return {ok:false,why:'unread'};
      b.admission=admission;
      b.finalAdmission=admission;
      return offerWork(actor,id,opts,b);
    }
    function turnIn(actor,id,traderRef,held,token) {
      if(!byId[id])return {ok:false,why:'none'};
      var admission=captureAdmission(actor,traderRef);
      if(!admitted(admission))return {ok:false,why:'session'};
      var b=held || questsOf(actor);
      if(!b)return {ok:false,why:'unread'};
      b.admission=admission;
      b.finalAdmission=admission;
      return turnInWork(actor,id,traderRef,b,token);
    }
    function turnInWork(actor, id, traderRef, held, token) {
      var row = byId[id];
      var b = row ? held || questsOf(actor) : null;
      if (row && !b) return { ok: false, why: 'unread' };
      var open = row && b.open[id];
      if (!row || !open) return { ok: false, why: 'none' };
      if (!traderFor(row,traderRef,true)) return {ok:false,why:'role'};
      if(row.expanded && !sceneActionCurrent(row,b,token))return {ok:false,why:'session'};
      if (row.kind==='bakery') {
        const current=bakeryToken(open);
        if(current===null || token!=='@'+current)return {ok:false,why:'session'};
        const gate=qualify(actor,row,b);
        if(!gate.ok)return gate;
        const changes=bakeryDelivery(actor,row);
        if(!changes)return {ok:false,why:'goods-short'};
        changes.push({item:GOLD_DESC,count:row.gold});
        delete b.open[id];
        handedIn(b,id,row.gold);
        const eligible=function(){return traderFor(row,traderRef) && qualify(actor,row,b,true).ok;};
        return keep(actor,b,changes,eligible) ? {ok:true,gold:row.gold} : {ok:false,why:'unwritten'};
      }
      if(row.kind==='lesson') {
        const others=othersOf(actor);
        if(!others || !b.lessons || !row.perCharacter && !others.account)return {ok:false,why:'unavailable'};
        if(b.lessons[id] || !row.perCharacter && others.lessons[id])return {ok:false,why:'lesson-complete'};
        const gate=qualify(actor,row,b);
        if(!gate.ok)return gate;
        if(!lessonFinished(actor,row,b))
          return {ok:false,why:!row.delve?'lesson-progress':row.delve.kills && b.open[id].kills<row.delve.kills?'delve-kills':'delve-progress'};
        const had=clawRefusal(actor,row);
        if(had)return {ok:false,why:had};
        // What is counted on this record was checked above; the dungeon's own answer is asked again at the commit.
        const counted=!!(row.delve && (row.delve.fetch || row.delve.kills && !row.delve.chest));
        const eligible=function(){
          return traderFor(row,traderRef) && lessonAvailable(actor,id,b,false) && (counted || deps.lessonDone(actor,row)) &&
            qualify(actor,row,b,true).ok && (!row.claw || deps.countGoods(actor,row.claw)===0);
        };
        const rand=deps.random || Math.random;
        const brought=!!row.bonus && deps.countGoods(actor,row.bonus.item)>0;
        const pay=row.gold+(row.goldTo ? Math.floor(rand()*(row.goldTo-row.gold+1)) : 0)+(brought ? row.bonus.gold : 0);
        const drawn=(row.draws||[]).map(function(list){return list[Math.floor(rand()*list.length)];});
        const changes=[{item:GOLD_DESC,count:pay}].concat(drawn.map(function(got){return {item:got[0],count:1};}));
        if(row.claw)changes.push({item:row.claw,count:1});
        if(brought)changes.push({item:row.bonus.item,count:-1});
        changes.push.apply(changes,tokenBack(actor,row,b.open[id]));
        delete b.open[id];
        b.lessons[id]=true;
        handedIn(b,id,pay);
        return keep(actor,b,changes,eligible) ?
          {ok:true,gold:pay,items:drawn.map(function(got){return got[1];})} : {ok:false,why:'unwritten'};
      }
      if (!row.scarce && row.kind !== 'retrieval' && row.kind !== 'kill') return { ok: false, why: 'unknown' };
      var changes = [], reward=row.gold;
      if (id==='mammoth') {
        var returned=huntBundles && huntBundles.mammothReturn(open);
        if(!returned || !returned.ok)return {ok:false,why:'short'};
        changes=returned.changes;
      } else if (row.scarce) {
        if (open.drawn < row.ask) return { ok: false, why: 'short' };
        // The plain gems first, and flawless ones only for what the plain
        // draws fall short of (#4674).
        var left = row.ask;
        drawnGoods(open).forEach(function (c) {
          var take = Math.min(left, c.count);
          if (take > 0) changes.push({item: c.item, count: -take});
          left -= take;
        });
        if (left > 0) return { ok: false, why: 'short' };
      } else if (row.kind === 'retrieval') {
        if (open.drawn < 1) return { ok: false, why: 'short' };
        var retrieval=retrievalByQuest[id];
        if(retrieval && (descOf(traderRef)!==retrieval.destination || open.drawn!==1 || open.itemDesc!==retrieval.item))
          return {ok:false,why:'destination'};
        var place = places[id] || {};
        if (row.handoff && !retrieval) {
          var hold = deps.traderHold ? deps.traderHold(traderRef) : '';
          if (!place.handoffHold || hold !== place.handoffHold) return { ok: false, why: 'hold' };
        }
        changes.push({item: open.itemDesc, count: -1}, {item: GOLD_DESC, count: row.gold});
      } else {
        var source=kills && kills.rows.find(function(r){return r.id===id;});
        if(!source)return {ok:false,why:'unbound'};
        if(!deps.traderHold || deps.traderHold(traderRef)!==source.hold)return {ok:false,why:'hold'};
        if(!kills.ready(b,id)) return { ok: false, why: 'short' };
        reward=payFor(row,open);
        if(!validPay(row,reward))return {ok:false,why:'recovery'};
        if(row.expanded) {
          if(!sceneTerms(row,b))return {ok:false,why:'recovery'};
          if(reward!==open.terms.gold) {
            var others=othersOf(actor), mine=budget.inspect(b.sceneBudget,deps.now());
            if(!others || !mine.ok || mine.availableGold-others.gold+open.terms.gold<reward)return {ok:false,why:'allowance'};
            var adjusted=budget.resize(b.sceneBudget,id,open.terms.token,reward,deps.now());
            if(!adjusted.ok)return adjusted;
            b.sceneBudget=adjusted.next;
          }
          var paid=budget.complete(b.sceneBudget,id,open.terms.token,deps.now());
          if(!paid.ok || paid.gold!==reward)return {ok:false,why:'recovery'};
          b.sceneBudget=paid.next;
          changes.push({item:GOLD_DESC,count:reward});
        } else if(reward>0)changes.push({item: GOLD_DESC, count: reward});
      }
      delete b.open[id];
      b.cool[id] = deps.now() + (row.expanded ? open.terms.hours : row.hours) * HOUR;
      delete b.leftUntil[id];
      handedIn(b,id,row.scarce ? 0 : reward);
      var eligible=retrieval ? function(){return traderFor(row,traderRef,true) && descOf(traderRef)===retrieval.destination && qualify(actor,row,b,true).ok;} : (id==='mammoth'||id==='orchard') ? function(){return traderFor(row,traderRef,true) && qualify(actor,row,b,true).ok;} : undefined;
      if (!keep(actor, b, changes,eligible)) return { ok: false, why: 'unwritten' };
      return { ok: true, gold: row.scarce ? 0 : reward };
    }
    // A party's kill counts for everybody in it who took the work and is near
    // (Patrick, 21 Dec 2026): deps.nearKill names them, the killer first.
    function noteKill(killer, victim) {
      var near=typeof deps.nearKill==='function' ? deps.nearKill(killer,victim) : [killer];
      var credited=near.map(function(actor){return creditKill(actor,victim);});
      return credited[0];
    }
    function creditKill(killer, victim) {
      var b = questsOf(killer);
      if (!b) return { ok: false, why: 'unread' };
      var slain=delveKill(b,victim);
      var credited=kills ? kills.credit(b,killer,victim) : {ok:false,why:'unbound'};
      if(!credited.ok && !slain)return credited;
      if(!keep(killer,b,[]))return {ok:false,why:'unwritten'};
      var tell=deps.say || (typeof say==='function' ? say : null);
      if(slain && slain.length && tell)slain.forEach(function(row){
        tell(killer,row.delve.chest && !lessonFinished(killer,row,b) ?
          'You have defeated enough for '+row.name+'. Its end chest is still to be opened.' :
          'You have done what '+row.name+' asks. Return to the trader who gave you the work.');
      });
      return {ok:true};
    }
    /*
      A kill delve (#8108, the Golden Claw) held open counts a kill in its
      room. The victim's room is asked of the dungeon only when this character
      holds such work, so other deaths cost nothing more. Answers null when
      none was counted, or the work whose count this kill finished.
    */
    function delveKill(b,victim) {
      var counted=null,rooms=null;
      for(const row of lessons) {
        var open=b.open[row.id];
        if(!row.delve || !row.delve.kills || !open || open.kills>=row.delve.kills)continue;
        if(rooms===null)rooms=typeof deps.delveRooms==='function' ? deps.delveRooms(victim) : [];
        if(rooms.indexOf(row.id)<0)continue;
        open.kills+=1;
        counted=counted || [];
        if(open.kills>=row.delve.kills)counted.push(row);
      }
      return counted;
    }
    function noteContainer(actor, ref, cell, held, allowStorage) {
      var selected=retrievalRows.find(function(source){return source.reference===descOf(ref);});
      if(selected) {
        if(!active || !deps.retrievalSources)return 'This retrieval source is unavailable for now.';
        held=held || questsOf(actor);
        if(!held)return UNREAD;
        var row=byId[selected.quest],open=held.open[selected.quest];
        if(!open)return allowStorage ? null : 'Take this retrieval work from its appointed specialist first.';
        if(open.drawn)return allowStorage ? null : 'You already have this quest item.';
        var eligible=function(atCommit){return deps.retrievalSources.verify(actor,ref) && qualify(actor,row,held,atCommit).ok;};
        if(!eligible(false))return 'This retrieval needs a closer approach to its original source.';
        open.drawn=1;open.itemDesc=selected.item;
        return keep(actor,held,[{item:selected.item,count:1}],function(){return eligible(true);}) ? 'You take it.' : UNWRITTEN;
      }
      if(deps.retrievalData)return null;
      held = held || questsOf(actor);
      if (!held) return null;
      var said = null;
      SCENE.forEach(function (row) {
        if (said || row.kind !== 'retrieval') return;
        var open = held.open[row.id];
        if (!open || open.drawn) return;
        var place = places[row.id] || {};
        if (!place.ref || place.ref !== ref || !place.item) return;
        if (place.cell && cell !== place.cell) return;
        open.drawn = 1;
        open.itemDesc = place.item;
        if (!keep(actor, held, [{item: place.item, count: 1}])) { said = UNWRITTEN; return; }
        said = 'You take it.';
      });
      return said;
    }
    function descOf(refrId) {
      if (deps.descOf) return deps.descOf(refrId);
      try { return mp.getDescFromId(refrId); } catch (e) { return ''; }
    }
    function isTrader(refrId) {
      return traders.has(descOf(refrId));
    }
    var mineNames = {
      ebony: 'Raven Rock Mine', stalhrim: 'Kolbjorn Barrow', heartstone: 'Coldcinder Cave',
      pearl: 'Raven Rock coast', orchard:'Chillfurrow Farm orchard outside Whiterun', mammoth:'Bleakwind Basin and its western tundra',
      gem: {Ruby: 'White Ridge Sanctum', Sapphire: 'Highpoint Tower', Emerald: 'Kolbjorn Barrow', Amethyst: 'Highpoint Tower',
        Garnet: 'Fort Frostmoth', Diamond: 'White Ridge Barrow'}
    };
    function bound(row) {
      if(row.id==='orchard')return !!deps.orchardSources && !!deps.orchardPlots;
      if(row.id==='mammoth')return !!deps.mammothSources && !!huntBundles;
      if(row.kind==='retrieval' && typeof deps.traderRole==='function')return !!retrievalByQuest[row.id] && !!deps.retrievalSources;
      if(row.id==='longfin')return !!deps.longfinSources && !!deps.longfinData;
      if(row.id==='pearl')return !!deps.fishingSources && !!deps.fishingData;
      if(row.id==='geode')return !!deps.geodeSources && !!deps.geodeData;
      var place = places[row.id];
      return !!place && !!(row.gems ? place.cells && row.gems.every(function(gem){return !!place.cells[gem];}) : place.cell);
    }
    function boundOffer(row) {
      if(row.kind==='bakery')return deps.bakeryReady===true && Array.isArray(deps.bakeryPortions) && typeof deps.countGoods==='function';
      if(row.kind==='lesson')return typeof deps.lessonReady==='function' && deps.lessonReady(row);
      return (row.scarce || row.kind==='retrieval') && bound(row) || row.kind==='kill' && !!kills;
    }
    function markerFor(actor,row,open,source,retrieval,held) {
      if(!open)return null;
      var known={longfin:deps.longfinSources,pearl:deps.fishingSources,crimson:deps.harvestSources,
        geode:deps.geodeSources,orchard:deps.orchardSources,mammoth:deps.mammothSources};
      var service=row.kind==='retrieval'?deps.retrievalSources:known[row.id];
      var targets=service&&service.locations?service.locations():[];
      if(retrieval)targets=targets.filter(target=>target.reference===retrieval.reference);
      if(source&&source.position)targets=[{position:source.position,cell:source.world}];
      var place=places[row.id];
      if(!targets.length && place && (row.gems||['ebony','stalhrim','heartstone'].includes(row.id)) && deps.entrancesOf) {
        targets=deps.entrancesOf(row.gems?place.cells&&place.cells[open.gem]:place.cell);
      }
      // Dungeon work marks the dungeon's doors until it is done, then its trader (#10510).
      if(row.delve && deps.delveDoors && !lessonFinished(actor,row,held))targets=deps.delveDoors(row);
      if(!targets.length && (row.kind==='lesson'||row.kind==='bakery') && deps.locationOf) {
        var target=deps.locationOf(row.kind==='bakery'?row.oven:row.merchantRef);
        if(target)targets=[target];
      }
      return nearestMark(actor,targets);
    }
    function nearestMark(actor,targets) {
      var here=deps.locationOfActor&&deps.locationOfActor(actor);
      if(here&&deps.entrancesOf) {
        var entrances=Object.create(null);
        targets=targets.flatMap(target=>{
          if(target.cell===here.cell)return [target];
          if(!own(entrances,target.cell))entrances[target.cell]=deps.entrancesOf(target.cell);
          return [target].concat(entrances[target.cell]);
        });
        targets.sort((a,b)=>{
          var distance=target=>target.cell===here.cell?Math.hypot(...target.position.map((v,i)=>v-here.position[i])):Infinity;
          return distance(a)-distance(b)||0;
        });
      }
      var nearest=targets[0]||null;
      if(nearest&&deps.mapLocation){
        var display=deps.mapLocation(nearest.cell,nearest.position);
        if(display)nearest=Object.assign({},nearest,{map:display});
      }
      return nearest;
    }
    function activeView(actor){
      var written=deps.written?deps.written().activeView(actor):[];
      // The work of a world event, whose story keeps it (event-story.ts).
      var story=typeof globalThis!=='undefined'&&globalThis.__thornswoodEventStory;
      if(story)written=written.concat(story.journal(actor));
      var held=questsOf(actor),others=othersOf(actor);
      if(!held||!others)return written;
      var ids=Object.keys(held.open).concat(Object.keys(held.leftUntil||{}));
      if(held.sceneBudget&&held.sceneBudget.held)ids=ids.concat(Object.keys(held.sceneBudget.held));
      var seen={};
      return ids.filter(function(id){if(seen[id]||!byId[id])return false;seen[id]=true;return !!held.open[id]||!!(held.sceneBudget&&held.sceneBudget.held&&held.sceneBudget.held[id])||waitOf(held,others,id)>deps.now();}).map(function(id){
        var row=byId[id],open=held.open[id],source=kills&&kills.rows.find(function(k){return k.id===id;}),liability=held.sceneBudget&&held.sceneBudget.held&&held.sceneBudget.held[id];
        var isOpen=!!open||!!liability;
        var token=row.expanded?sceneActionToken(row,held):row.kind==='bakery'?bakeryToken(open):null;
        var mine=mineNames[id], retrieval=retrievalByQuest[id];
        var place=source&&source.place||(typeof mine==='string'?mine:mine&&open&&mine[open.gem])||retrievalPlaces[id]||row.place||(row.kind==='bakery'?'The Bannered Mare in Whiterun':'');
        var marker=markerFor(actor,row,open,source,retrieval,held);
        var drawn=open?Number(open.drawn)||0:0;
        return {id:id,title:row.name,kind:row.kind,source:'Guild',active:isOpen,from:held.log&&held.log[id]&&held.log[id].from||'',check:row.check||'',
          progress:row.kind==='kill'?(Number(open&&open.kills)||0)+' / '+row.count:row.ask?drawn+' / '+row.ask:row.kind==='retrieval'||row.delve&&row.delve.fetch?drawn+' / 1':
            row.delve&&row.delve.kills?(Number(open&&open.kills)||0)+' / '+row.delve.kills:'',
          gold:row.kind==='kill'?payFor(row,open):Number(row.gold)||0,location:place,
          waitUntil:isOpen?0:waitOf(held,others,id),token:token===null?'':'@'+token,
          position:marker&&marker.position,cell:marker&&marker.cell,map:marker&&marker.map,
          canLeave:isOpen&&(!(row.expanded||row.kind==='bakery')||token!==null)};
      }).concat(written);
    }
    function abandonFromJournal(actor,id,token){
      if(deps.written&&deps.written().has(id))return deps.written().abandon(actor,id);
      var held=questsOf(actor),row=byId[id];
      if(!held||!own(byId,id)||!row||deps.ready&&!deps.ready(actor))return {ok:false,why:'unavailable'};
      if(!current(actor,held.owner))return {ok:false,why:'identity'};
      return walkAway(actor,id,held,token);
    }
    function describe(actor,traderRef) {
      var rows=ownWork(actor,traderRef).filter(function(offer){return offer.state==='open' || !isOff(offer.id);});
      return deps.written ? rows.concat(deps.written().describe(actor,traderRef)) : rows;
    }
    function ownWork(actor,traderRef) {
      var held = questsOf(actor);
      if (!held) return [];
      // What the account's other characters hold or wait on (#4843).
      var others = othersOf(actor);
      if (!others) return [];
      var ready = active && (!deps.ready || deps.ready(actor));
      var offers=SCARCE.filter(bound).filter(function(row){return traderFor(row,traderRef,own(held.open,row.id));}).map(function(row){
        var open = held.open[row.id], gate = qualify(actor,row,held), until = waitOf(held,others,row.id);
        var validDraw=row.id!=='mammoth' || !open || !!huntBundles.readMammothDraw(open);
        var huntCheck=row.id==='mammoth' ? 'Master Hunters may dress up to three mammoths. Return the tusks and snouts from the first carcass and keep the other draws. Leaving the work returns all outstanding goods.' : '';
        if(row.id==='mammoth' && validDraw && open && open.drawn>0)huntCheck+=' Return '+open.bundles[0].goods[0]+' Mammoth Tusk and '+open.bundles[0].goods[1]+' Mammoth Snout.';
        var state = open ? 'open' : own(others.open,row.id) ? 'unavailable' : until > deps.now() ? 'cooldown' : gate.ok ? 'available' : 'locked';
        var location = mineNames[row.id] || '';
        return {id:row.id,name:row.name,who:row.who,ask:row.ask,holds:row.holds,hours:row.hours,check:row.id==='orchard' ? 'Expert Farmers use the existing orchard plots, claims, shovel and seasonal growth. Return four apples, draw at most ten, and keep extras. A complete ripe harvest must fit the remaining allowance.' : huntCheck,
          state:state,drawn:open ? open.drawn : 0,gem:open && open.gem || '',
          gems:row.gems ? row.gems.slice() : [],locations:location,
          waitUntil:until,left:Math.max(held.leftUntil[row.id]||0,others.leftUntil[row.id]||0)===until,waitMinutes:until ? Math.max(0,Math.ceil((until-deps.now())/60000)) : 0,
          canTake:ready && validDraw && state==='available',canReturn:ready && validDraw && !!open && open.drawn>=row.ask && (!['mammoth','orchard'].includes(row.id) || gate.ok),
          canAbandon:ready && validDraw && !!open};
      });
      var hold=deps.traderHold && deps.traderHold(traderRef);
      retrievalRows.forEach(function(source){
        var row=byId[source.quest],open=held.open[row.id],until=waitOf(held,others,row.id),elsewhere=own(others.open,row.id);
        if(!bound(row)||!traderFor(row,traderRef,!!open))return;
        var gate=qualify(actor,row,held),atOffer=descOf(traderRef)===source.merchant,atReturn=descOf(traderRef)===source.destination;
        offers.push({id:row.id,name:row.name,kind:'retrieval',who:'Open to anyone',check:row.check,gold:row.gold,hours:row.hours,
          locations:retrievalPlaces[row.id]+'. Return to the '+(row.handoff?'Eastmarch ':source.hold+' ')+source.role+'.',
          state:open?'open':elsewhere?'unavailable':until>deps.now()?'cooldown':gate.ok?'available':'locked',drawn:open?open.drawn:0,
          waitUntil:until,left:Math.max(held.leftUntil[row.id]||0,others.leftUntil[row.id]||0)===until,waitMinutes:Math.max(0,Math.ceil((until-deps.now())/60000)),
          canTake:ready && gate.ok && atOffer && !open && !elsewhere && until<=deps.now(),
          canReturn:ready && gate.ok && atReturn && !!open && open.drawn===1 && open.itemDesc===source.item,
          canAbandon:ready && !!open});
      });
      if(boundOffer(bakeryOrder) && traderFor(bakeryOrder,traderRef)) {
        const row=bakeryOrder, open=held.open[row.id], token=bakeryToken(open);
        const gate=qualify(actor,row,held), until=waitOf(held,others,row.id);
        const known=others.account===true;
        const state=open?'open':!known || own(others.open,row.id)?'unavailable':
          until>deps.now()?'cooldown':gate.ok?'available':'locked';
        offers.push({id:row.id,name:row.name,kind:row.kind,who:row.who,check:row.check,gold:row.gold,
          hours:row.hours,token,state,locations:'The Bannered Mare in Whiterun',
          waitUntil:until,left:Math.max(held.leftUntil[row.id]||0,others.leftUntil[row.id]||0)===until,waitMinutes:Math.max(0,Math.ceil((until-deps.now())/60000)),
          canTake:ready && state==='available',canAbandon:ready && token!==null,
          canReturn:ready && token!==null && gate.ok && !!bakeryDelivery(actor,row)});
      }
      for(const row of lessons) {
        if(!boundOffer(row) || !traderFor(row,traderRef))continue;
        const id=row.id, open=held.open[id], gate=qualify(actor,row,held), mine=!!row.perCharacter, until=waitOf(held,mine?null:others,id);
        const account=(mine || others.account) && held.lessons;
        const complete=account && (held.lessons[id] || !mine && others.lessons[id]);
        const had=!complete && !open && clawRefusal(actor,row);
        const state=complete?'complete':open?'open':!account || !mine && own(others.open,id) || had || delveShut(row)?'unavailable':
          until>deps.now()?'cooldown':gate.ok && delveOpen(row,held,others)?'available':'locked';
        offers.push({id,name:row.name,kind:row.kind,delve:!!row.delve,who:row.who,
          check:row.check+(!row.delve || open && lessonFinished(actor,row,held) ? '' : delveShut(row) ? shutWords(row.delve.place) : typeof deps.roomAway==='function' && deps.roomAway(row) ? awayWords(row.delve.place) : ''),gold:row.gold,locations:row.place,
          once:mine?'character':'account',gives:row.gives || (row.claw ? 'the Golden Claw' : ''),
          count:row.delve && row.delve.kills || 0,kills:open && row.delve && row.delve.kills ? open.kills : 0,
          state,waitUntil:until,left:Math.max(held.leftUntil[id]||0,mine?0:others.leftUntil[id]||0)===until,
          canTake:ready && state==='available',canAbandon:ready && state==='open',
          canReturn:ready && account && state==='open' && gate.ok && lessonFinished(actor,row,held)});
      }
      if(kills)kills.rows.forEach(function(source){
        if(source.hold!==hold || !traderFor(byId[source.id],traderRef,own(held.open,source.id)))return;
        var row=byId[source.id],hasOpen=own(held.open,row.id),open=held.open[row.id],until=waitOf(held,others,row.id),elsewhere=own(others.open,row.id);
        var liability=row.expanded && held.sceneBudget && held.sceneBudget.held && own(held.sceneBudget.held,row.id);
        var recovered=row.expanded && (hasOpen || liability) && !sceneTerms(row,held);
        var effectiveOpen=hasOpen || !!liability;
        var allowance=row.expanded ? budget.inspect(held.sceneBudget,deps.now()) : null;
        var canLeave=!row.expanded || held.sceneBudget!==undefined && allowance.ok;
        var funds=!row.expanded || allowance.ok && allowance.openCount+others.count<3 && allowance.availableGold-others.gold>=payFor(row,null);
        var gate=qualify(actor,row,held),available=kills.available(row.id),done=hasOpen && kills.ready(held,row.id) && !recovered;
        var count=open && Number.isSafeInteger(open.kills)?open.kills:0;
        offers.push({id:row.id,name:row.name,kind:'kill',
          check:row.check+(row.expanded && effectiveOpen && !canLeave ? ' Ask staff to recover the saved work before changing it.' : '')+
            (kills.shut(row.id) ? shutWords(source.place) : kills.away(row.id) ? awayWords(source.place) : ''),
          gold:payFor(row,open),count:row.count,foe:row.match||'',exactMerchant:!!row.expanded,token:row.expanded ? sceneActionToken(row,held) : null,
          who:row.who,hours:row.hours,locations:source.place,kills:count,state:effectiveOpen?'open':elsewhere?'unavailable':until>deps.now()?'cooldown':!gate.ok?'locked':available&&funds?'available':'unavailable',
          waitUntil:until,left:Math.max(held.leftUntil[row.id]||0,others.leftUntil[row.id]||0)===until,waitMinutes:until?Math.max(0,Math.ceil((until-deps.now())/60000)):0,
          recovery:canLeave && (recovered || !kills.verified(held,row.id)),
          canTake:ready && gate.ok && !effectiveOpen && !elsewhere && until<=deps.now() && available && funds && kills.verified(held,row.id),
          canReturn:ready && done,canAbandon:ready && effectiveOpen && canLeave && (!row.expanded || sceneActionToken(row,held)!==null)});
      });
      return current(actor,held.owner) ? offers : [];
    }
    function act(actor, verb, id, gem, traderRef, held, admission) {
      if(deps.written&&deps.written().has(id))return deps.written().act(actor,verb,id,traderRef,admission);
      var row = byId[id];
      if (!row || !boundOffer(row)) return {ok:false,why:'unbound'};
      var origin=admission,current=captureAdmission(actor,traderRef);
      admission=function(){return admitted(origin) && admitted(current);};
      if(!admitted(admission))return {ok:false,why:'session'};
      held=held || questsOf(actor);
      if(!held)return {ok:false,why:'unread'};
      held.admission=admission;
      held.finalAdmission=current;
      if (!active || deps.ready && !deps.ready(actor)) return {ok:false,why:'unavailable'};
      if(deps.identity(actor)!==held.owner)return {ok:false,why:'identity'};
      if(!traderFor(row,traderRef,verb!=='take' && own(held.open,id)))return {ok:false,why:'role'};
      if(row.kind==='kill') {
        var source=kills.rows.find(function(r){return r.id===id;});
        if(!source || !deps.traderHold || deps.traderHold(traderRef)!==source.hold)return {ok:false,why:'hold'};
      }
      if(admission!==undefined && (typeof admission!=='function' || admission()!==true))return {ok:false,why:'session'};
      if (verb === 'take') return offerWork(actor,id,{gem:gem,traderRef:traderRef},held);
      if (verb === 'return') return turnInWork(actor,id,traderRef,held,gem);
      if (verb === 'abandon') return walkAway(actor,id,held,gem);
      return {ok:false,why:'unknown'};
    }
    function speak(actor, refrId) {
      if (!isTrader(refrId)) return null;
      return describe(actor,refrId);
    }
    /*
      A dragon claw taken where it lies (#8742, #8492): one of each for a
      character, for good, since a claw is quest-bound and cannot be sold,
      dropped or stored (quest-items.js). row is DRAGON_CLAWS' (gamemode.js:
      const DRAGON_CLAWS): kept is the field that says it was taken. Answers
      {held, given, line}: whether the character has the claw now, whether
      this press gave it, and what to say.
    */
    function takeClaw(actor, row, stillInReach) {
      var held = questsOf(actor);
      var busy = {held: false, given: false, line: 'You cannot take the claw right now. Try again in a moment.'};
      if (!held || CLAWS_KEPT.indexOf(row.kept) < 0) { return busy; }
      if (own(held, row.kept) || deps.countGoods(actor, row.claw) > 0) {
        return {held: true, given: false, line: 'You have already recovered the ' + row.name + '.'};
      }
      if (typeof stillInReach !== 'function' || !admitted(stillInReach)) {
        return {held: false, given: false, line: 'You are too far away to take the claw.'};
      }
      held[row.kept] = true;
      held.admission = stillInReach;
      if (!keep(actor, held, [{ item: row.claw, count: 1 }], function () { return deps.countGoods(actor, row.claw) === 0; })) {
        return busy;
      }
      return {held: true, given: true, line: 'You recover the ' + row.name + '.'};
    }

    function onActivate(actor, refrId, baseDesc, allowStorage) {
      if(deps.retrievalData)return noteContainer(actor,refrId,undefined,undefined,allowStorage);
      var held = questsOf(actor);
      if (!held) return null;
      var retrieval = false;
      Object.keys(held.open).forEach(function (id) {
        if (byId[id] && byId[id].kind === 'retrieval' && held.open[id].drawn < 1) retrieval = true;
      });
      if (!retrieval) return null;
      var cell = deps.cellOf ? (deps.cellOf(refrId) || '') : '';
      return noteContainer(actor, refrId, cell, held);
    }
    return {
      staffSettings:staffSettings,changeSettings:changeSettings,catalogue:catalogue,isOff:isOff,isJobOff:isJobOff,
      markAt:function(actor,at){return nearestMark(actor,[at]);},activeView:activeView,finishedView:finishedView,abandonFromJournal:abandonFromJournal,leaveSeconds:function(){return rules.leaveSeconds;},
      lineup: lineup, offer: offer, bindPlace: bindPlace, walkAway: walkAway,
      turnIn: turnIn, noteKill: noteKill, noteContainer: noteContainer,
      mineRare: mineRare, dressMammoth:dressMammoth, isRareSeam: function (seam) { return !!RARE[seam && seam.name]; },
      onActivate: onActivate, takeClaw: takeClaw, speak: speak, describe: describe, act: act, capture: questsOf,
      holdsOpen: holdsOpen, lessonComplete: lessonComplete, tokenFound: tokenFound, lessonReady: lessonReady,
      delves: function () { return JSON.parse(JSON.stringify(lessons.filter(function (row) { return !!row.delve; }))); }, fishScarce:fishScarce, longfinScarce:longfinScarce, sowOrchard:function(actor,ref,base){return harvestOrchard(actor,ref,base,true);},harvestOrchard:harvestOrchard,harvestScarce:harvestScarce, geodeScarce:geodeScarce,
      shutdown: function () { active = false; }
    };
  }

  /*
    Where each person's quests are kept (#1621): on the character, seen by
    nobody's client, the way the perk clocks and the journals are. Never set
    reads as nothing open and nothing waiting.
  */
  var QUEST_PROPERTY = 'thornswoodQuests';
  var NONE_WRITTEN = {has:function(){return false;},activeView:function(){return [];},finishedView:function(){return [];},describe:function(){return [];}};
  if (typeof mp !== 'undefined' && mp && typeof addItem === 'function') {
    try {
      try {
        mp.makeProperty(QUEST_PROPERTY, {
          isVisibleByOwner: false, isVisibleByNeighbors: false,
          updateOwner: '', updateNeighbor: ''
        });
      } catch (e) { /* made by an earlier load. harmless. */ }
      if (globalThis.__thornswoodQuests && typeof globalThis.__thornswoodQuests.shutdown === 'function') globalThis.__thornswoodQuests.shutdown();
      if (globalThis.__thornswoodQuestTransactions) globalThis.__thornswoodQuestTransactions.shutdown();
      var questTransactions = MERCHANT_TRADING.createQuestTransactions({mp: mp, log: log,
        withInventoryMutation: function (actor, change) {
          var merchants = globalThis.__thornswoodMerchantTrade;
          return merchants ? merchants.withQuestInventoryMutation(actor, change) : {ok: false, why: 'unavailable'};
        }
      });
      globalThis.__thornswoodQuestTransactions = questTransactions;
      var retrievalData=typeof MERCHANT_TRADING.retrievalSources==='function'?MERCHANT_TRADING.retrievalSources():null;
      var retrievalSources=null,retrievalRefs=Object.create(null);
      globalThis.__thornswoodQuestRetrievalRefs=retrievalRefs;
      if(retrievalData) {
        retrievalData.sources.forEach(function(source){
          var ref=mp.getIdFromDesc(source.reference);
          if(!Number.isInteger(ref)||ref<=0||ref>=0xff000000||mp.getDescFromId(ref)!==source.reference||retrievalRefs[ref])
            throw new Error('The retrieval reference register cannot be resolved.');
          retrievalRefs[ref]=source.baseType === 'CONT' ? source.base : true;
        });
        Object.freeze(retrievalRefs);
        try {retrievalSources=MERCHANT_TRADING.createQuestRetrievalSources(mp,retrievalData.sources);}
        catch(error){log('The retrieval work stays unavailable: '+String(error));}
      }
      var questRulesSource=globalThis.__thornswoodProgression;
      var questCharacterSource=globalThis.__thornswoodCharacter;
      var mammothSources=null;
      if(typeof MERCHANT_TRADING.createQuestMammothSources==='function') {
        try {mammothSources=MERCHANT_TRADING.createQuestMammothSources(mp,NPC_POPULATION_DATA);}
        catch(error){log('The mammoth ground stays unavailable: '+String(error));}
      }
      var fishingData=typeof MERCHANT_TRADING.scarceFishing==='function'?MERCHANT_TRADING.scarceFishing():null;
      var longfinData=typeof MERCHANT_TRADING.scarceLongfin==='function'?MERCHANT_TRADING.scarceLongfin():null;
      var fishingSources=null,longfinSources=null,fishingRefs=Object.create(null);
      // Register every selected water before fallible source construction.
      // Missing services cannot make a selected reference ordinary fishing.
      [fishingData,longfinData].filter(Boolean).forEach(function(data){
        data.sources.forEach(function(source){
          var ref=mp.getIdFromDesc(source.reference);
          if(!Number.isInteger(ref) || ref<=0 || ref>=0xff000000 || mp.getDescFromId(ref)!==source.reference || fishingRefs[ref])
            throw new Error('The scarce fishing reference register cannot be resolved.');
          fishingRefs[ref]=source.base;
        });
      });
      globalThis.__thornswoodQuestFishingRefs=Object.freeze(fishingRefs);
      if(fishingData) {
        try {fishingSources=MERCHANT_TRADING.createQuestFishingSources(mp,fishingData.sources);}
        catch(error){log('The pearl bed stays unavailable: '+String(error));}
      }
      if(longfinData) {
        try {longfinSources=MERCHANT_TRADING.createQuestLongfinSources(mp,longfinData.sources);}
        catch(error){log('The longfin work stays unavailable: '+String(error));}
      }
      var harvestData=typeof MERCHANT_TRADING.scarceHarvest==='function'?MERCHANT_TRADING.scarceHarvest():null;
      var harvestSources=null;
      if(harvestData) {
        try {harvestSources=MERCHANT_TRADING.createQuestHarvestSources(mp,harvestData.sources);}
        catch(error){log('The crimson work stays unavailable: '+String(error));}
      }
      var geodeData=typeof MERCHANT_TRADING.scarceGeodes==='function'?MERCHANT_TRADING.scarceGeodes():null;
      var orchardData=typeof MERCHANT_TRADING.orchardSources==='function' ? MERCHANT_TRADING.orchardSources() : null,orchardSources=null,orchardPlots=null;
      var orchardRefs=Object.create(null);globalThis.__thornswoodQuestOrchardRefs=null;
      try {
      if(!orchardData || !Array.isArray(orchardData.sources) || orchardData.sources.length!==10)throw Error('Orchard source evidence unavailable');
      orchardData.sources.forEach(function(source){
        var id=mp.getIdFromDesc(source.reference);
        if(!Number.isInteger(id)||id<=0||id>=0xff000000||mp.getDescFromId(id)!==source.reference||orchardRefs[id])throw Error('Invalid orchard references');
        orchardRefs[id]=source.reference;
      });
      Object.freeze(orchardRefs);globalThis.__thornswoodQuestOrchardRefs=orchardRefs;
      }catch(error){log("The orchard reference register is unavailable: "+String(error));}
      if(globalThis.__thornswoodOrchardPlots)globalThis.__thornswoodOrchardPlots.shutdown();
      globalThis.__thornswoodOrchardPlots=null;
      var orchardOwner={};globalThis.__thornswoodOrchardPlotOwner=orchardOwner;
      try {
        orchardSources=MERCHANT_TRADING.createQuestOrchardSources(mp,orchardData.sources);
        var refs=orchardData.sources.map(function(r){return r.reference;});
        var storage=MERCHANT_TRADING.orchardPlots.createOrchardStorage(require('fs'),require('path'),mp.getServerSettings(),mp.writeFileWhole.bind(mp),refs);
        storage.current=function(){return globalThis.__thornswoodOrchardPlotOwner===orchardOwner;};
        orchardPlots=MERCHANT_TRADING.orchardPlots.createOrchardPlots(storage,refs);
        globalThis.__thornswoodOrchardPlots=orchardPlots;
      }catch(error){log('The orchard work stays unavailable: '+String(error));}
      var geodeSources=null;
      if(geodeData) {
        try {geodeSources=MERCHANT_TRADING.createQuestGeodeSources(mp,geodeData.sources);}
        catch(error){log('The geode work stays unavailable: '+String(error));}
      }
      const bakeryRecipe=typeof RECIPES_BY_ID!=='undefined' && RECIPES_BY_ID && RECIPES_BY_ID[bakeryOrder.recipe];
      const foodQuality=typeof FOOD_GROUPS!=='undefined' && FOOD_GROUPS && FOOD_GROUPS.quality;
      const cookedBakeryId=typeof COOKED_DISHES==='undefined' ? 0 : COOKED_DISHES[bakeryOrder.product];
      const bakeryPortions=[
        bakeryOrder.product,
        foodQuality?.burnt,
        foodQuality?.fine?.[bakeryOrder.product],
        cookedBakeryId && cookedBakeryId.toString(16) + ':Thornswood-Content.esp'
      ];
      let bakeryOven=0;
      try { bakeryOven=mp.getIdFromDesc(bakeryOrder.oven); } catch (error) { /* The offer needs its oven. */ }
      var questRules={leaveSeconds:3600,pay:{},revision:0};
      var questRulesFile=null;
      try {
        questRulesFile=require('path').join((mp.getServerSettings()||{}).privDir||'private','guild-quest-rules.json');
        var savedRules=JSON.parse(require('fs').readFileSync(questRulesFile,'utf8'));
        if(!savedRules || !Number.isSafeInteger(savedRules.revision)||savedRules.revision<0 ||
            !Number.isSafeInteger(savedRules.leaveSeconds)||savedRules.leaveSeconds<0||savedRules.leaveSeconds>604800 ||
            !savedRules.pay||typeof savedRules.pay!=='object'||Array.isArray(savedRules.pay) ||
            savedRules.mode!==undefined&&!['new','live'].includes(savedRules.mode) || savedRules.closed!==undefined&&savedRules.closed!==true ||
            savedRules.off!==undefined&&(!savedRules.off||typeof savedRules.off!=='object'||Array.isArray(savedRules.off)||
              !Object.keys(savedRules.off).every(function(id){return savedRules.off[id]===true;})))throw Error('Invalid guild quest rules.');
        Object.keys(savedRules.pay).forEach(function(id){
          var row=byId[id],rule=savedRules.pay[id],min=row&&row.expanded?10:0,max=row&&row.expanded?150:100000;
          if(!row||row.kind!=='kill'||!rule||!['new','live'].includes(rule.mode)||
              ![rule.gold,rule.liveGold].every(n=>Number.isSafeInteger(n)&&n>=min&&n<=max)||
              !Number.isSafeInteger(rule.liveRevision)||rule.liveRevision<0||rule.liveRevision>savedRules.revision)throw Error('Invalid guild quest reward.');
        });
        questRules=savedRules;
      } catch(error) {
        if(error.code!=='ENOENT'){questRules.error=true;log('Guild quest settings failed to read: '+error);}
      }
      function questLocation(id) {
        try {
          var loc=mp.get(id,'locationalData');
          if(!loc||typeof loc.cellOrWorldDesc!=='string'||!loc.cellOrWorldDesc||!Array.isArray(loc.pos)||loc.pos.length!==3||!loc.pos.every(Number.isFinite))return null;
          return {cell:loc.cellOrWorldDesc,position:loc.pos.slice()};
        }catch(error){return null;}
      }
      function locationOf(ref) {
        try {
          var id=mp.getIdFromDesc(ref);
          if(!Number.isInteger(id)||id<=0||id>=0xff000000||mp.getDescFromId(id)!==ref||mp.get(id,'isDisabled')!==false)return null;
          return questLocation(id);
        }catch(error){return null;}
      }
      var entranceRefs=Object.create(null);
      if(typeof BUILDING_BY_DOOR!=='undefined'&&typeof WAY_OUT!=='undefined') {
        for(var ref of Object.keys(BUILDING_BY_DOOR)) {
          if(!WAY_OUT[ref]) (entranceRefs[BUILDING_BY_DOOR[ref]] ||= []).push(ref);
        }
      }
      function entrancesOf(cell) {
        var candidates=[];
        for(var ref of entranceRefs[cell]||[]) {
          var location=locationOf(ref);
          if(!location||location.cell===cell)continue;
          try {
            var id=mp.getIdFromDesc(location.cell),record=mp.lookupEspmRecordById(id);
            if(record&&record.record&&record.record.type==='WRLD')candidates.push(location);
          }catch(error){log('quest entrance world could not be read:',ref,String(error));}
        }
        return candidates;
      }
      // A delve that names no room goes by the first room it is done in, as dungeon-quests.ts bound it.
      const delveRest=function(row,ask){
        const rest=globalThis.__thornswoodDungeonRest, dq=globalThis.__thornswoodDungeonQuests;
        const bound=rest && dq && dq.rows()[row.id];
        return !!bound && ask(rest,bound.room);
      };
      globalThis.__thornswoodQuests = createCustomQuests({
        // The quests staff write (written-quests.ts): offered, held and marked beside these.
        written:function(){return globalThis.__thornswoodWrittenQuests || NONE_WRITTEN;},
        nearKill:function(killer,victim){var written=globalThis.__thornswoodWrittenQuests;return written?written.near(killer,victim):[killer];},
        held:function(actor,open){var written=globalThis.__thornswoodWrittenQuests;if(written)written.noteHeld(actor,open,'guild');},
        questRules:questRules,locationOf:locationOf,locationOfActor:questLocation,entrancesOf:entrancesOf,mapLocation:(cell,pos)=>typeof globalThis.__thornswoodMapLocation==='function'?globalThis.__thornswoodMapLocation(cell,pos):null,
        writeQuestRules:function(next){try{if(!questRulesFile)return false;mp.writeFileWhole(questRulesFile,JSON.stringify(next));return true;}catch(error){log('Guild quest settings failed to save: '+error);return false;}},
        bakeryReady:!!bakeryRecipe && bakeryRecipe.out===bakeryOrder.product && bakeryRecipe.makes===1 &&
          bakeryRecipe.owner==='Cook' && bakeryRecipe.half==='Confectioner' && bakeryRecipe.rank==='novice' &&
          bakeryRecipe.open===true && bakeryRecipe.race==='' && typeof packCount==='function' &&
          bakeryOven>0 && bakeryPortions.every(item=>typeof item==='string' && item) &&
          new Set(bakeryPortions).size===bakeryPortions.length,
        bakeryPortions:bakeryPortions,
        countGoods:function(actor,item){return packCount(actor,item);},
        lessonReady:function(row){
          // Dungeon work (#8108) is bound while the dungeon's own record is.
          if(row.delve){const dq=globalThis.__thornswoodDungeonQuests;return !!dq && typeof dq.done==='function' && dq.bound(row.id);}
          const alchemy=globalThis.__thornswoodAlchemy, staff=globalThis.__thornswoodStaffSpells;
          return row.ingredients ? !!alchemy && typeof alchemy.tasteRefusal==='function' :
            !!staff && typeof staff.rankOf==='function' && typeof questRulesSource.staffKnown==='function';
        },
        // The kill delves (#8108) whose room the victim lies in.
        delveRooms:function(victim){
          const dq=globalThis.__thornswoodDungeonQuests;
          return dq && typeof dq.slainIn==='function' ? dq.slainIn(victim) : [];
        },
        // The dungeon's own front doors (#10510), for the map mark.
        delveDoors:function(row){
          const dq=globalThis.__thornswoodDungeonQuests, way=dq && dq.rows()[row.id];
          if(!way)return [];
          const doors=way.doors.map(locationOf).filter(Boolean);
          return doors.length ? doors : way.cells.flatMap(entrancesOf);
        },
        lessonDone:function(actor,row){
          try {
            if(row.delve)return globalThis.__thornswoodDungeonQuests.done(actor,row.id);
            if(row.ingredients)return globalThis.__thornswoodAlchemy.tasteRefusal(actor,row.ingredients)==='';
            const state=mp.get(actor,questCharacterSource.PROPERTY), staff=globalThis.__thornswoodStaffSpells;
            return questRulesSource.staffKnown(state).some(spell=>staff.rankOf(spell)==='novice');
          } catch (error) { return false; }
        },
        orchardSources:orchardSources,orchardPlots:orchardPlots,orchardFarming:function(){return globalThis.__thornswoodFarming;},
        mammothSources:mammothSources,mammothStock:function(){return globalThis.__thornswoodResourceStock;},
        mammothGoods:function(actor,base){
          var row=HUNTS_BY_BASE[base],pair=row && row.yield && row.yield[3];
          if(!pair || pair[0]!==1 || pair[1]!==5 || !row.gives || row.gives.length!==2 ||
            row.gives[0].item!=='3ad6c:Skyrim.esm' || row.gives[1].item!=='669a4:Skyrim.esm')return null;
          return row.gives.map(function(){return randInt(pair[0],pair[1]);});
        },
        retrievalData:retrievalData,retrievalSources:retrievalSources,
        geodeData:geodeData,geodeSources:geodeSources,geodeRules:function(actor){return toolGate(actor,'enchanter');},
        geodeStock:function(){return globalThis.__thornswoodResourceStock;},
        harvestData:harvestData,harvestSources:harvestSources,
        harvestStock:function(){return globalThis.__thornswoodResourceStock;},
        harvestRules:function(actor){
          var plant=plantAt('b6fb9:Skyrim.esm');
          if(!plant || plant.produce!=='b701a:Skyrim.esm')return 'The crimson plant cannot be verified.';
          var refusal=classGate(actor,'harvest');if(refusal)return refusal;
          var want=RANK_LADDER.indexOf(plant.rank);
          return want>0 && rankStep(actor,'gatherer')<want ? 'This plant needs a higher Gatherer rank.' : null;
        },
        longfinData:longfinData,longfinSources:longfinSources,
        longfinRules:function(actor){return classGate(actor,'fish') || toolGate(actor,'fisher') ||
          (typeof poleTooWeak==='function'?poleTooWeak(actor,'master'):null);},
        fishingData:fishingData,fishingSources:fishingSources,
        fishingStock:function(){return globalThis.__thornswoodResourceStock;},
        fishingRules:function(actor){return classGate(actor,'fish') || toolGate(actor,'fisher') ||
          (typeof poleTooWeak==='function'?poleTooWeak(actor,'expert'):null);},
        eligibility: MERCHANT_TRADING.createQuestEligibility({table:questRulesSource.TABLE,spellIds:questRulesSource.SPELL_IDS}),
        rulesCurrent: function(){return globalThis.__thornswoodProgression===questRulesSource &&
          globalThis.__thornswoodCharacter===questCharacterSource;},
        now: function () { return Date.now(); },
        goldDesc: globalThis.__thornswoodDungeonLoot && globalThis.__thornswoodDungeonLoot.GOLD_DESC,
        load: function (actor) { return mp.get(actor, QUEST_PROPERTY); },
        // The account's other characters on this server, its forgotten ones
        // too, from the door list (#4843); null when it names no account.
        kin: function (actor) {
          var pid = Number(mp.get(actor, 'profileId')) || 0;
          var all = pid > 0 && typeof globalThis.__thornswoodAccountProfiles === 'function' ?
            globalThis.__thornswoodAccountProfiles(pid) : null;
          if (!Array.isArray(all) || typeof mp.getActorsByProfileId !== 'function') return null;
          var out = [];
          all.forEach(function (p) {
            (mp.getActorsByProfileId(Number(p) || 0) || []).forEach(function (a) {
              if (a !== actor && out.indexOf(a) < 0) out.push(a);
            });
          });
          return out;
        },
        log: function () {
          var a = Array.prototype.slice.call(arguments);
          a.unshift('custom quests:');
          log.apply(null, a);
        },
        commit: questTransactions.commit,
        identity: questTransactions.identity,
        killContracts: MERCHANT_TRADING.createKillContracts({mp:mp,population:NPC_POPULATION_DATA,expandedRows:expandedRows,
          raceOf:raceEdidOf,identity:questTransactions.identity,
          away:function(id){const rest=globalThis.__thornswoodDungeonRest;return !!rest && rest.isAway(id);},
          shut:function(id){const rest=globalThis.__thornswoodDungeonRest;return !!rest && rest.isShutFor(id);}}),
        roomAway:function(row){return delveRest(row,function(rest,room){return !rest.isActive(room);});},
        roomShut:function(row){return delveRest(row,function(rest,room){return rest.isShut(room);});},
        available: questTransactions.available,
        ready: function (actor) {
          var merchants = globalThis.__thornswoodMerchantTrade;
          return questTransactions.available() && !!merchants && merchants.questReady(actor);
        },
        readCharacter: function (actor) {
          var c = questCharacterSource;
          if (!c || typeof c.PROPERTY !== 'string' || !c.PROPERTY) return '';
          try {
            // Read only. The shared evaluator validates saved standing;
            // character initialization alone owns migration and repair.
            return mp.get(actor, c.PROPERTY);
          } catch (e) { return undefined; }
        },
        creatureName: function (id) {
          try {
            var desc = mp.get(id, 'baseDesc');
            var baseId = idOf(desc);
            var rec = mp.lookupEspmRecordById(baseId);
            var fields = (rec && rec.record && rec.record.fields) || [];
            for (var i = 0; i < fields.length; i++) {
              if (fields[i].type === 'FULL') {
                var data = fields[i].data;
                if (typeof data === 'string') return data.replace(/\0+$/, '');
                if (data && data.length) return Buffer.from(data).toString('utf8').replace(/\0+$/, '');
              }
            }
            return String(desc || '');
          } catch (e) { return ''; }
        },
        cellOf: function (id) {
          try {
            var loc = mp.get(id, 'locationalData');
            return (loc && loc.cellOrWorldDesc) || '';
          } catch (e) { return ''; }
        },
        traderName: function (ref) {
          var merchants=globalThis.__thornswoodMerchantTrade;
          return merchants && merchants.questName ? merchants.questName(ref) : '';
        },
        traderHold: function (ref) {
          var merchants=globalThis.__thornswoodMerchantTrade;
          return merchants ? merchants.questHold(ref) : '';
        },
        traderRole: function (ref) {
          var merchants=globalThis.__thornswoodMerchantTrade;
          return merchants && typeof merchants.questRole==='function' ? merchants.questRole(ref) : null;
        },
        traderAdmission: function (actor,ref) {
          var merchants=globalThis.__thornswoodMerchantTrade;
          return merchants && typeof merchants.questAdmission==='function' ? merchants.questAdmission(actor,ref) : null;
        }
      });
      if(globalThis.__thornswoodCommandTools)globalThis.__thornswoodCommandTools.register('quest-settings',{
        command:function(cmd,word,parts,pid,actor){
          if(word!=='/questsettings')return false;
          var staff=globalThis.__thornswoodStaff,refused=staff.authorizeTool(cmd,pid,actor,'staff'),policy=globalThis.__thornswoodStaffPermissions;
          if(refused){staff.tell(pid,refused);return true;}
          var result=globalThis.__thornswoodQuests.changeSettings(parts.slice(1),!!policy&&policy.council(pid));
          if(result.ok) {
            staff.record('settings',pid,staff.nameOf(actor),0,'',parts.slice(1).join(' '),0,{});
            var c=globalThis.__thornswoodCharacter;
            if(c&&c.writeState)c.writeState(actor,c.stateOf(actor),true);
          }
          staff.tell(pid,result.ok?'Guild quest settings saved.':result.why);
          return true;
        },help:[{word:'/questsettings',role:'staff',syntax:'/questsettings leave <seconds> | pay <quest-id> <gold> <new|live>',
          text:'Set the wait after leaving guild work, or what a kill job pays.'}]
      });
      if(longfinSources)globalThis.__thornswoodQuests.bindPlace('longfin',{cell:'3c:Skyrim.esm'});
      if(geodeSources)globalThis.__thornswoodQuests.bindPlace('geode',{cell:'1ee62:Skyrim.esm'});
      if(harvestSources)globalThis.__thornswoodQuests.bindPlace('crimson',{cell:'1ee62:Skyrim.esm'});
      Object.keys(RARE_PLACES).forEach(function (id) {
        globalThis.__thornswoodQuests.bindPlace(id, RARE_PLACES[id]);
      });
    } catch (e) {
      try { log('custom quests failed to start:', e); } catch (e2) {}
    }
  }
  globalThis.__thornswoodCustomQuestsCreate = createCustomQuests;
})();
// ==== end thornswood custom quests ====

