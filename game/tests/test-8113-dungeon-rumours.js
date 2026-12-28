// test-8113-dungeon-rumours.js
//
// Clues and rumours (#8113): a guild trader's panel tells of a place with a
// pick of tiers, the chest that counts a tier 1 run holds a clue to a place
// that goes to tier 3 or deeper, and each says where the place is. Runs the
// dungeon rumours block of game/gamemode.js over the real tier table, door
// table, guild towns and trader catalogue, with the outside doors where the
// masters put them (measured on One, 7 Dec 2026, read only: Ops
// issues/8113.md). Every check fails on the gamemode before the change,
// which had no such block.
//
//   node game/tests/test-8113-dungeon-rumours.js
'use strict';
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');

const REPO = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
const json = function (rel) { return JSON.parse(fs.readFileSync(path.join(REPO, rel), 'utf8').replace(/^\uFEFF/, '')); };
const GM = require('../../tests/gamemode-tables.js').joined(fs.readFileSync(path.join(REPO, 'game', 'gamemode.js'), 'utf8'));
const START = GM.indexOf('// ==== thornswood dungeon rumours ====');
const END = GM.indexOf('// ==== end thornswood dungeon rumours ====');
const block = START >= 0 && END > START ? GM.slice(START, END) : '';
yes('the gamemode has the dungeon rumours block', !!block);

const TIERS = json('game/data/dungeon-tiers.json');
const TABLES = {
  MERCHANT_GUILD_SITES: json('game/gamemode-tables/MERCHANT_GUILD_SITES.json'),
  MERCHANT_TRADERS: json('game/gamemode-tables/MERCHANT_TRADERS.json')
};
const BUILDING_BY_DOOR = json('game/gamemode-tables/BUILDING_BY_DOOR.json');
// Each place's door outside, in Tamriel, as the masters place it.
const OUTSIDE = {
  '60c5f:Skyrim.esm': [160123, -60755], '15e65:Skyrim.esm': [-9182, -76567], '15dc9:Skyrim.esm': [-48066, 92207],
  '15d7d:Skyrim.esm': [-102212, 59098], '15e01:Skyrim.esm': [-137261, 55311], '54b68:Skyrim.esm': [-99552, -8248],
  '52537:Skyrim.esm': [55231, -82412], '15de7:Skyrim.esm': [90230, -64493], '465a1:Skyrim.esm': [-87741, 101298],
  '15da5:Skyrim.esm': [-3043, -43338], '354cd:Skyrim.esm': [-23574, 40679], '197f0:Skyrim.esm': [94966, 120769],
  // The Legends and the designer's places (#8112, #9587): every door of each in Tamriel.
  '2ddd0:Skyrim.esm': [145499, 72032], '20a87:Skyrim.esm': [137308, 76514], 'b7aac:Skyrim.esm': [87391, 15391],
  '90125:Skyrim.esm': [88304, 19262], 'bfef6:Skyrim.esm': [-612, 85617], '15e51:Skyrim.esm': [4929, 85919],
  '62ed6:Skyrim.esm': [-67264, 54432], '2f72:Dawnguard.esm': [14452, 51690], '2f6e:Dawnguard.esm': [6186, 64722],
  '17081:Skyrim.esm': [40522, 100547], 'd15b:Dawnguard.esm': [-169242, 149956], 'f5b80:Skyrim.esm': [-17091, 18297],
  '15e4b:Skyrim.esm': [118907, 19791], '15e09:Skyrim.esm': [68268, 95516], '15d85:Skyrim.esm': [55705, 31670],
  '15def:Skyrim.esm': [50430, -2979], '15e79:Skyrim.esm': [-14861, 7771], '15d6d:Skyrim.esm': [-51790, -15187],
  '8220f:Skyrim.esm': [-19495, -49943], '821c0:Skyrim.esm': [-23054, -36143], '54d5d:Skyrim.esm': [-47612, 37134],
  '54d1e:Skyrim.esm': [-47001, 32622], '15de9:Skyrim.esm': [-31079, 76818], '15d73:Skyrim.esm': [-54924, 42639],
  '4ba93:Skyrim.esm': [-67520, 36512], '54610:Skyrim.esm': [83914, 43786], '15ea2:Skyrim.esm': [59179, 55056],
  '15ebc:Skyrim.esm': [10240, 70208], '643e6:Skyrim.esm': [79359, 64743], '3ed72:Skyrim.esm': [72077, 58261],
  'b6f29:Skyrim.esm': [16375, -54616], 'b6cce:Skyrim.esm': [8889, -58186], '6b227:Skyrim.esm': [-54250, -89095],
  '59bc1:Skyrim.esm': [-56133, -87820], '59b94:Skyrim.esm': [-55206, -87904], 'c5f3e:Skyrim.esm': [-26072, -77597],
  'a8128:Skyrim.esm': [-27648, -72373], 'a8123:Skyrim.esm': [-28212, -75608], '4fe71:Skyrim.esm': [-28762, -50050],
  '15e11:Skyrim.esm': [-31200, -49163], '715a9:Skyrim.esm': [30848, 61832], '52625:Skyrim.esm': [29417, 59802],
  '525f7:Skyrim.esm': [28027, 59563], '525e9:Skyrim.esm': [28654, 63445], '525e5:Skyrim.esm': [27013, 63004],
  '52479:Skyrim.esm': [29370, 63938], '15dd3:Skyrim.esm': [27664, 60701], '44740:Skyrim.esm': [43545, 70943],
  '15dd5:Skyrim.esm': [43985, 70770],
  // White River Watch, Bloated Man's Grotto and the hold lists (#9578, #9579, #9582 to #9585).
  '71aa3:Skyrim.esm': [62496, 8816], // Fellglow Keep
  'b6048:Skyrim.esm': [81511, -1211], // Darkshade
  'a312f:Skyrim.esm': [15423, 20639], // Halted Stream Camp
  '60777:Skyrim.esm': [77240, 24822], // Irkngthand
  '56c25:Skyrim.esm': [-1712, 118925], // Wreck of the Brinehammer
  '7a1b4:Skyrim.esm': [-72207, -69203], // Knifepoint Ridge
  '16eb1:Skyrim.esm': [476, -110576], // Bloodlet Throne
  '485a6:Skyrim.esm': [20961, -70037], // North Skybound Watch
  '1bb3a:Skyrim.esm': [-37241, -37801], // Bloated Man's Grotto
  '5fc0e:Skyrim.esm': [2466, -91989], // Bonechill Passage
  '42477:Skyrim.esm': [-45041, 1474], // Swindler's Den
  '1951a:Skyrim.esm': [31558, 113673], // Dawnstar Sanctuary
  '2e762:Skyrim.esm': [-4037, 64619], // Rockwallow Mine
  '1d437:Skyrim.esm': [-12494, 47249], // Lost Valkygg
  '240ec:Skyrim.esm': [-826, 51502], // Shrine of Mehrunes Dagon
  '15d6b:Skyrim.esm': [31731, -106978], // Southfringe Sanctum
  '15d7b:Skyrim.esm': [-22755, 87923], // Ustengrav
  '15dbb:Skyrim.esm': [47039, 60429], // Duskglow Crevice
  '15df1:Skyrim.esm': [15389, -91253], // Greywater Grotto
  '15dfd:Skyrim.esm': [-43672, -95614], // Halldir's Cairn
  '15e03:Skyrim.esm': [-18802, 105830], // High Gate Ruins
  '15e05:Skyrim.esm': [9806, 31726], // Volunruud
  '15e4d:Skyrim.esm': [-56343, -48828], // Moss Mother Cavern
  '15e71:Skyrim.esm': [-45209, 27191], // Rannveig's Fast
  '15e9a:Skyrim.esm': [58994, 43947], // Shrouded Grove
  '15ea0:Skyrim.esm': [2891, 14774], // Silent Moons Camp
  '15ed2:Skyrim.esm': [42654, -14295], // White River Watch
  '15edc:Skyrim.esm': [57668, 116020], // Yngvild
  '48d7:Dawnguard.esm': [-12724, -96503], // Ancestor Glade
  '2801:Dawnguard.esm': [-101868, 4775], // Moldering Ruins
  // The places of the six other areas (#10508).
  '15d54:Skyrim.esm': [174721, -35190], // Ansilvund
  '15d89:Skyrim.esm': [166386, -34589], // Cragslane Cavern
  '15d8b:Skyrim.esm': [156730, -2304], // Cragwallow Slope
  '15d8d:Skyrim.esm': [120893, -5391], // Cronvangr Cave
  '15de5:Skyrim.esm': [100319, 6003], // Gallows Rock
  '15e21:Skyrim.esm': [95413, -29963], // Lost Knife Cave
  '68095:Skyrim.esm': [116569, -56431], // Snapleg Cave
  '25402:Skyrim.esm': [191296, -29168], // Stony Creek Cave and Kagrenzel
  '80e7c:Skyrim.esm': [175576, -24801], // Stony Creek Cave and Kagrenzel
  '7bc2f:Skyrim.esm': [102982, 20534], // Uttering Hills Cave
  '15e53:Skyrim.esm': [168990, -13914], // Mzulft
  '15d79:Skyrim.esm': [-67668, 140893], // Broken Oar Grotto
  '15e5b:Skyrim.esm': [-145264, 117107], // Northwatch Keep
  '15e61:Skyrim.esm': [-115768, 92854], // Pinemoon Cave
  '15e73:Skyrim.esm': [-91544, 125178], // Ravenscar Hollow
  '15eb6:Skyrim.esm': [-128597, 114269], // Steepfall Burrow
  '15ed8:Skyrim.esm': [-96522, 107471], // Wolfskull Cave
  '15e88:Skyrim.esm': [-75655, 123516], // Shadowgreen Cavern
  '15ecc:Skyrim.esm': [-132605, 91951], // Volskygge
  '15d5d:Skyrim.esm': [145220, 91154], // Bleakcoast Cave
  '15db3:Skyrim.esm': [55960, 79703], // Driftshade Refuge
  '15de3:Skyrim.esm': [64575, 88989], // Frostflow Lighthouse
  '15e82:Skyrim.esm': [92008, 92098], // Saarthal
  '819f9:Skyrim.esm': [100096, 78272], // Sightless Pit
  '15eb8:Skyrim.esm': [128851, 63314], // Stillborn Cave
  '15d48:Skyrim.esm': [78049, 76985], // Alftand
  '15db5:Skyrim.esm': [-152257, 57653], // Druadach Redoubt
  '15ded:Skyrim.esm': [-100971, -25608], // Gloomreach
  '15e1b:Skyrim.esm': [-113349, 50979], // Liar's Retreat
  '15ee0:Skyrim.esm': [-134598, -12295], // Reachcliff Cave
  '4c0e:Dawnguard.esm': [-155320, 72397], // Darkfall Cave
  '15eae:Skyrim.esm': [-117867, 5342], // Soljund's Sinkhole
  '8d5ca:Skyrim.esm': [-115214, -32912], // Valthume
  'a91a7:Skyrim.esm': [-109688, 23696], // Rebel's Cairn
  '15e6f:Skyrim.esm': [-176467, 27746], // Ragnvald
  '15d77:Skyrim.esm': [-171904, 44160], // Bthardamz
  '15d9b:Skyrim.esm': [-132061, 79619], // Deepwood Redoubt and Hag's End
  '15d50:Skyrim.esm': [112539, -97922], // Angarvunde
  '15d6f:Skyrim.esm': [190812, -109189], // Broken Helm Hollow
  '5eb4:Dawnguard.esm': [135439, -75755], // Redwater Den
  '7b24:Dawnguard.esm': [183899, -58798], // Ruunvald Excavation
  '15d91:Skyrim.esm': [148616, -116524], // Darklight Tower
  '15dc1:Skyrim.esm': [146305, -93727], // Faldar's Tooth
  '6ccbc:Skyrim.esm': [79791, -62059], // Shroud Hearth Barrow
  '15ec2:Skyrim.esm': [179654, -46030], // Tolvald's Cave
  '476fb:Skyrim.esm': [111443, -82062], // Treva's Watch
  '15dc3:Skyrim.esm': [194070, -83867], // Fallowstone Cave
  '15d95:Skyrim.esm': [112785, -45846], // Darkwater Pass
  '15dcb:Skyrim.esm': [182930, -113715], // Forelhost
  '15d5a:Skyrim.esm': [120992, -107322], // Avanchnzel
};

function world(hidden, refusal, open, resting, places) {
  const ids = {}, byId = {};
  let next = 0x100;
  function idOf(desc) {
    if (!ids[desc]) { ids[desc] = next++; byId[ids[desc]] = desc; }
    return ids[desc];
  }
  const mp = standInEngine({
    get: function (id, key) {
      const desc = byId[id];
      const out = Object.keys(OUTSIDE).find(function (d) { return d.toLowerCase() === String(desc).toLowerCase(); });
      if (key === 'worldOrCellDesc') return out && !(hidden || []).includes(out) ? '3c:Skyrim.esm' : String(BUILDING_BY_DOOR[desc] || '');
      if (key === 'pos') return out ? [OUTSIDE[out][0], OUTSIDE[out][1], 0] : [0, 0, 0];
      return undefined;
    }
  });
  // The Legends as the legends block stands them on a new server (#8112):
  // the first ten tier 5 places of the table open, the rest wait sealed.
  // A place with a tier 5 is a Legend: the place itself, or its own tier 5
  // copy when it offers lower tiers too (#9587).
  const all = places || TIERS.places;
  const line = all.filter(function (p) { return (p.tiers || [])[0] === 5 || !!(p.copies || {})['5']; }).map(function (p) { return p.name; });
  const g = { __thornswoodDungeonLoot: { TIER_PLACES: all },
    __thornswoodLegends: { standing: function (name) {
      const i = line.indexOf(name);
      return { state: i < 0 ? '' : (i < (open === undefined ? 10 : open) ? 'open' : 'waiting') };
    } } };
  if (resting) g.__thornswoodDungeonRest = { isShut: function () { return false; }, isActive: function (cell) { return !resting(cell); } };
  if (refusal) g.__thornswoodDungeonQuests = { doorRefusal: refusal };
  const run = new Function('globalThis', 'mp', 'idOf', 'table', 'BUILDING_BY_DOOR', 'console',
    block + '\nreturn globalThis.__thornswoodDungeonRumours;');
  return run(g, mp, idOf, function (name) { return JSON.parse(JSON.stringify(TABLES[name])); }, BUILDING_BY_DOOR, { log: function () { } });
}

if (block) {
  const R = world();
  const place = function (name) { return TIERS.places.find(function (p) { return p.name === name; }); };
  yes('W1 a place is told by the way from its hold\'s guild town and how far: Bleak Falls Barrow is north-east of Falkreath',
    R.whereIs(place('Bleak Falls Barrow')) === 'north-east of Falkreath');
  yes('W2 a near one is a short way: Kilkreath Ruins, a short way west of Solitude',
    R.whereIs(place('Kilkreath Ruins')) === 'a short way west of Solitude');
  yes('W3 and a far one is far: Serpent\'s Bluff Redoubt, at the hold\'s western edge, is far to the west of Whiterun',
    R.whereIs(place('Serpent\'s Bluff Redoubt')) === 'far to the west of Whiterun');
  yes('W4 Labyrinthian is read from its door in Tamriel, not the doors in its own worldspaces',
    /of Morthal$/.test(R.whereIs(place('Labyrinthian'))));
  const blind = world(['60c5f:Skyrim.esm']);
  yes('W5 a place whose outside door the server cannot read is said to be in its hold',
    blind.whereIs(place('Redbelly Mine')) === 'somewhere in the Rift');

  const traders = TABLES.MERCHANT_TRADERS.byRef;
  const refIn = function (hold) { return Object.keys(traders).find(function (r) { return traders[r].hold === hold; }); };
  const DAY = 24 * 60 * 60 * 1000;
  const whiterun = R.rumour(refIn('Whiterun'), 10 * DAY);
  yes('R1 a guild trader tells a rumour that names a place in its own hold, and where it is',
    (function () {
      const m = /^Talk in the shop is of (.+?), (?:a short way |far to the )?(?:north|south|east|west|north-east|north-west|south-east|south-west) of Whiterun\. (Its door offers tiers? .+\.)$/.exec(whiterun);
      const told = m && place(m[1]);
      return !!told && told.hold === 'Whiterun' && R.rumour(refIn('Whiterun'), 10 * DAY).endsWith(m[2]) &&
        m[2] === (told.tiers.length === 1 ? 'Its door offers tier ' + told.tiers[0] + ' only.' :
          'Its door offers tiers ' + told.tiers.slice(0, -1).join(', ') + ' and ' + told.tiers[told.tiers.length - 1] + '.');
    })());
  // The paper on a hold's board (Patrick, 27 Dec 2026).
  const paper = world([], null, 10, function (cell) { return place('Bleak Falls Barrow').cells.includes(cell); });
  const board = R.trouble('falkreath').map(function (r) { return r.name; });
  yes('T1 Falkreath\'s board names every active place of its hold, by name, where it is and its tiers',
    TIERS.places.every(function (p) { return p.tiers[0] === 5 || board.includes(p.name) === (p.hold === 'Falkreath'); }) &&
    board.join() === board.slice().sort().join() && R.trouble('falkreath').every(function (r) { return r.where === R.whereIs(place(r.name)) && r.tiers.length > 0; }));
  yes('T2 one that rests is not on it', place('Bleak Falls Barrow').hold === 'Falkreath' && board.includes('Bleak Falls Barrow') &&
    paper.trouble('falkreath').every(function (r) { return r.name !== 'Bleak Falls Barrow'; }));
  yes('T3 every hold in the tier table has a board that tells of it', Array.from(new Set(TIERS.places.map(function (p) { return p.hold; }))).every(function (hold) {
    return ['whiterun', 'solitude', 'riften', 'markarth', 'windhelm', 'falkreath', 'morthal', 'dawnstar', 'winterhold', 'ravenrock'].some(function (t) {
      return world([], null, 99).trouble(t).some(function (r) { return place(r.name).hold === hold; }); });
  }));
  yes('T4 a town with no board tells of nothing', R.trouble('helgen').length === 0);

  const falkreath = {};
  const falkreathPlaces = TIERS.places.filter(function (p) { return p.hold === 'Falkreath'; }).map(function (p) { return p.name; });
  for (let d = 0; d < falkreathPlaces.length; d++) falkreath[R.rumour(refIn('Falkreath'), d * DAY).split(',')[0]] = true;
  yes('R2 a hold with more than one place tells of each in turn, day by day',
    falkreathPlaces.length > 1 && Object.keys(falkreath).length === falkreathPlaces.length &&
    falkreathPlaces.every(function (n) { return falkreath['Talk in the shop is of ' + n]; }));
  const eastmarch = {};
  // Every hold has places of its own since #10508, so this one's are taken off the table.
  const bare = world([], null, undefined, null, TIERS.places.filter(function (p) { return p.hold !== 'Eastmarch'; }));
  for (let d = 0; d < 6; d++) eastmarch[bare.rumour(refIn('Eastmarch'), d * DAY).split(',')[0]] = true;
  yes('R3 a hold with none tells of the two nearest its town', Object.keys(eastmarch).length === 2 &&
    eastmarch['Talk in the shop is of Snow Veil Sanctum'] && eastmarch['Talk in the shop is of Stillborn Cave']);
  const told = function (hold) {
    return TIERS.places.map(function (p, d) { return R.rumour(refIn(hold), d * DAY); });
  };
  yes('R4 Solstheim, over the sea and in no hold, tells of its own places (#9928)',
    told('Solstheim').indexOf('Talk in the shop is of Kolbjorn Barrow, somewhere on Solstheim. Its door offers tier 4 only.') >= 0 &&
    told('Solstheim').every(function (line) { return line.indexOf(', somewhere on Solstheim.') > 0; }));
  yes('R5 the traders of one hold do not all tell the same on the same day', (function () {
    const told = {};
    Object.keys(traders).filter(function (r) { return traders[r].hold === 'Falkreath'; })
      .forEach(function (r) { told[R.rumour(r, 3 * DAY)] = true; });
    return Object.keys(told).length > 1;
  })());
  yes('R6 a reference that is no guild trader tells nothing', R.rumour('1:Skyrim.esm', 0) === '');
  yes('R7 a tier 5 place says it offers tier 5 only', told('Winterhold').some(function (line) {
    return /Snow Veil Sanctum, .*tier 5 only\.$/.test(line);
  }));

  // Only a place that is active now is told of (Patrick's design, 6 Dec 2026).
  const cellsOf = function (names) { return [].concat.apply([], names.map(function (n) { return place(n).cells; })); };
  const but = function (up) { const on = cellsOf(up); return world([], null, undefined, function (c) { return on.indexOf(c) < 0; }); };
  const oneUp = but([falkreathPlaces[1]]);
  yes('R8 with one place of the hold active, every trader tells of that one every day', Object.keys(traders)
    .filter(function (r) { return traders[r].hold === 'Falkreath'; }).every(function (r) {
      return falkreathPlaces.every(function (n, d) { return oneUp.rumour(r, d * DAY).indexOf('Talk in the shop is of ' + falkreathPlaces[1] + ',') === 0; });
    }));
  yes('R9 a hold whose places all rest hears of the nearest that is active',
    but(['Redbelly Mine']).rumour(refIn('Falkreath'), 0).indexOf('Talk in the shop is of Redbelly Mine,') === 0);
  yes('R10 with every place at rest no rumour is told', but([]).rumour(refIn('Falkreath'), 0) === '');
  yes('R11 a clue only points, so it may name a place that rests', but([]).clue('1382e:Skyrim.esm', 1) === R.clue('1382e:Skyrim.esm', 1));

  const first = R.clue('1382e:Skyrim.esm', 1);
  yes('C1 the chest that counts a tier 1 run holds a clue naming the nearest place that goes to tier 3 or deeper',
    /^Tucked in it is a torn page of an expedition report\. It names Redwater Den, .* of Riften, and says its halls go down to tier 3\.$/.test(first));
  const named = {};
  for (let run = 1; run <= 3; run++) named[R.clue('1382e:Skyrim.esm', run)] = true;
  yes('C2 each run of the three names a different place', Object.keys(named).length === 3);
  const deep = TIERS.places.filter(function (p) { return Math.max.apply(null, p.tiers) >= 3; }).map(function (p) { return p.name; });
  yes('C3 every clue from every tier 1 room names a place that goes to tier 3 or deeper, never its own',
    TIERS.places.every(function (p) {
      return p.tiers[0] !== 1 || p.cells.every(function (c) {
        return [1, 2, 3].every(function (run) {
          const line = R.clue(c, run), hit = deep.find(function (n) { return line.indexOf('names ' + n + ',') >= 0; });
          return !!hit && hit !== p.name;
        });
      });
    }));
  const bf = place('Bleak Falls Barrow');
  yes('C4 a tier copy\'s room is its place\'s', R.clue(bf.copies['2'].cells['371dd:Skyrim.esm'], 1).indexOf('names Bleak Falls Barrow') < 0 &&
    R.clue(bf.copies['2'].cells['371dd:Skyrim.esm'], 1) !== '');
  yes('C5 a room of no tiered place holds no clue', R.clue('165a7:Skyrim.esm', 1) === '');

  // The end of a tier leads on to the next (Patrick's design, 6 Dec 2026).
  const legends = TIERS.places.filter(function (p) { return p.tiers.indexOf(5) >= 0; }).map(function (p) { return p.name; });
  const T3 = bf.copies['3'].cells['371dd:Skyrim.esm'], T4 = bf.copies['4'].cells['371dd:Skyrim.esm'];
  const namesIn = function (line) { return TIERS.places.filter(function (p) { return line.indexOf(p.name + ',') >= 0; }); };
  const days = [0, 1, 2].map(function (d) { return d * DAY; });
  const reports = days.map(function (d) { return R.endClue(T3, 3, 1, d); });
  yes('D1 the end chest of a tier 3 names another place with a tier 4, and where it is', reports.every(function (l) {
    const hit = namesIn(l);
    return /^Under it lies a written expedition report\. It names .+ (of|in|on) .+ at tier 4\.$/.test(l) && hit.length === 1 &&
      hit[0].tiers.indexOf(4) >= 0 && hit[0].name !== 'Bleak Falls Barrow';
  }));
  yes('D2 a different one each day of three', new Set(reports).size === 3);
  yes('D3 the end chest of a tier 4 names a Legend that stands open', days.every(function (d) {
    const hit = namesIn(R.endClue(T4, 4, 1, d));
    return hit.length === 1 && legends.slice(0, 10).indexOf(hit[0].name) >= 0;
  }));
  yes('D4 with no Legend open it names none', world([], null, 0).endClue(T4, 4, 1, 0) === '');
  yes('D5 no other tier\'s end chest holds one', [1, 2, 5].every(function (t) { return R.endClue(T3, t, 1, 0) === ''; }) &&
    R.endClue('165a7:Skyrim.esm', 3, 1, 0) === '');
  const asked = world([], function (actor, name, tier) { return 'Ask ' + actor + ' ' + name + ' ' + tier + '.'; }).endClue(T3, 3, 7, 0);
  yes('D6 where the guild knows the way in, it says who to ask', asked.endsWith(' Ask 7 ' + namesIn(asked)[0].name + ' 4.'));
  yes('D7 a sealed Legend is no part of how deep a place goes', !/tier 5/.test(world([], null, 0).clue('1382e:Skyrim.esm', 1)) &&
    [1, 2, 3, 4, 5, 6, 7, 8].every(function (n) { return !/tier 5/.test(world([], null, 0).clue('1382e:Skyrim.esm', n)); }));
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
