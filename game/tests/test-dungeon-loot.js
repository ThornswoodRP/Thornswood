// test-dungeon-loot.js
//
// A chest in a dungeon pays from the tier of the place.
// Gold, ordinary goods, a spell tome, and a short exclusive list.
// The world's own coin is still stripped. This pile is created on the open.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..', '..');
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');
const SRC = process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js');
const CR = String.fromCharCode(13);
const src = fs.readFileSync(SRC, 'utf8').split(CR).join('');

// Every roll here, the harness's and the gamemode's, comes from one seeded
// generator (mulberry32), so a count of many piles is the same count on every
// run. With real dice an urn sample missed its share about once in 270 (#10086).
let dice = 1;
Math.random = function () {
  dice = (dice + 0x6D2B79F5) | 0;
  let t = Math.imul(dice ^ (dice >>> 15), 1 | dice);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const A = '// ==== thornswood dungeon loot ====';
const B = '// ==== end thornswood dungeon loot ====';
const a = src.indexOf(A);
const b = a < 0 ? -1 : src.indexOf(B, a);
const block = (a >= 0 && b >= 0) ? src.slice(a, b) : null;
yes('the dungeon loot block is in the gamemode', block !== null);
// What the built gamemode carries for the block (Build-StaffData.js).
const TIERS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'dungeon-tiers.json'), 'utf8'));
const SMALL = fs.readFileSync(path.join(__dirname, '..', 'gamemode', 'small-helpers.ts'), 'utf8');
// The client's half of a descriptor, which the glow's script carries (#6245).
const CLIENT_FORMS = ['clientIdOfDesc', 'clientFormOfDesc'].map(function (name) {
  const at = SMALL.indexOf('function ' + name + '() {');
  return SMALL.slice(at, SMALL.indexOf('\n}', at) + 2);
}).join('\n');
const PEOPLE = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'dungeon-people.json'), 'utf8'));
const PLANS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'dungeon-plans.json'), 'utf8'));
const STAFF = { 'dungeon-tiers.json': TIERS, 'dungeon-people.json': PEOPLE, 'dungeon-plans.json': PLANS,
  'world-events.json': JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'world-events.json'), 'utf8')) };

function edidRecord(text) {
  const data = [];
  for (let i = 0; i < text.length; i++) data.push(text.charCodeAt(i));
  data.push(0);
  return { record: { fields: [{ type: 'EDID', data: data }] } };
}

function rig(random, seed, extraKeep, themes, rumours) {
  const store = {};
  const records = {};
  const given = [];
  const said = [];
  let clock = 1000000000000;
  const ids = {};
  let nextId = 0x200;
  let saved=seed ? JSON.parse(JSON.stringify(seed)) : {version:1,entries:{}};
  const storage={saveBody(key,body) {
    if(body) saved.entries[key]=JSON.parse(JSON.stringify(body));
    else delete saved.entries[key];
  },load:()=>JSON.parse(JSON.stringify(saved)),save:next=>{
    if (storage.fail) throw new Error('write refused');
    saved=JSON.parse(JSON.stringify({version:next.version, entries:next.entries}));
  }};

  function idOf(desc) {
    if (!ids[desc]) { ids[desc] = nextId++; }
    return ids[desc];
  }
  const blasts = [];
  const near = [], props = {};
  let looks = 0;
  const mp = standInEngine({
    makeProperty: (name, how) => { props[name] = how; },
    getNeighborsByPosition: () => { looks++; return near.slice(); },
    callPapyrusFunction: (...args) => blasts.push(args),
    getServerSettings:()=>({thornswoodServer:'dev'}),
    getNpcAIState: function (id) {
      return (store[id] && store[id].ai) ? store[id].ai : {isHuman:true,profileId:1,isDead:false,isDisabled:false};
    },
    getDescFromId:id=>id.toString(16)+(id === 0x2a4126 ? ':Thornswood-Content.esp' : ':Skyrim.esm'),
    get: function (id, key) {
      const row = store[id] || {};
      return row[key];
    },
    set: function (id, key, v) {
      if (!store[id]) { store[id] = {}; }
      store[id][key] = v;
    },
    lookupEspmRecordById: function (baseId) {
      return records[baseId] || null;
    }
  });
  function addItem(actorId, desc, count) {
    given.push({ actorId: actorId, desc: desc, count: count });
    return true;
  }
  function addItemsAtomic(actorId,goods) {
    for(const good of goods) given.push(Object.assign({actorId,desc:good.item,count:good.count}, good.cond ? {cond:good.cond} : {}));
    return true;
  }
  function say(actorId, text) { said.push(String(text)); }
  const FakeDate = { now: function () { return clock; } };
  const fn = new Function(
    'globalThis', 'mp', 'console', 'idOf', 'addItem', 'say',
    'Math', 'Date', 'Number', 'String', 'Object', 'Array', 'RegExp',
    'require','createPrivateEconomyLedger','withinResourceReach','addItemsAtomic','STAFF_DATA',
    'const ORES_BY_BASE = {"10db60:Skyrim.esm":{name:"Iron Ore"}};\n' +
    'function isVein(base) { return Object.prototype.hasOwnProperty.call(ORES_BY_BASE,base); }\n' +
    'function depositBackMs(name) { return name === "Iron Ore" ? 900000 : 1800000; }\n' +
    CLIENT_FORMS + '\n' +
    'function isCarcass(desc){ return String(desc).indexOf("wolf")>=0; }\n' +
    'function raceEdidOf(id){ return (globalThis.__races || {})[id] || ""; }\n' +
    block + '\nreturn globalThis.__thornswoodDungeonLoot;');
  const g = {
    NPC_POPULATION_DATA: {
      keep: [
        ['20:Skyrim.esm', 'b:Skyrim.esm', 'c:Skyrim.esm', [0, 0, 0], 400, 30, 'enemy', 'bandit-camp', null, 4, '20:Skyrim.esm'],
        ['21:Skyrim.esm', 'b:Skyrim.esm', 'c:Skyrim.esm', [0, 0, 0], 400, 30, 'enemy', 'dungeon', 2, 4, '21:Skyrim.esm'],
        ['22:Skyrim.esm', 'wolf:Skyrim.esm', 'c:Skyrim.esm', [0, 0, 0], 400, 30, 'animal', 'wilderness', null, 4, '22:Skyrim.esm']
      ].concat(extraKeep || []),
      themes: themes || {}
    },
    __thornswoodDungeonRumours: rumours
  };
  const math = {
    floor: Math.floor, max: Math.max,
    random: typeof random === 'function' ? random : Math.random
  };
  const api = fn(
    g, mp, { log: function () { } }, idOf, addItem, say,
    math, FakeDate, Number, String, Object, Array, RegExp,
    require,()=>storage,()=>true,addItemsAtomic,STAFF);
  api.given = given;
  api.blasts = blasts;
  api.refuseWrite = () => { storage.fail = true; };
  api.said = said;
  // #8989: a press shows the list. These checks are about what a roll pays,
  // so onChest and onBody here are the press and then Take all, whose line
  // is said; openChest and openBody are the press alone.
  api.openChest = api.onChest;
  api.openBody = api.onBody;
  api.onChest = function (actorId, refrId) {
    const shown = api.openChest(actorId, refrId);
    if (shown) { const done = api.take(actorId, 'all', ''); if (done.line) said.push(done.line); }
    return shown;
  };
  api.onBody = function (actorId, refrId) {
    const shown = api.openBody(actorId, refrId);
    if (shown !== '') return shown;
    return api.take(actorId, 'all', '').line || null;
  };
  api.box = g;
  api.lists = function (id) { return ((store[id] || {}).thornswoodLootView) || null; };
  api.idOf = idOf;
  api.near = near;
  api.props = props;
  api.looks = () => looks;
  api.clock = function (n) { if (n !== undefined) clock = n; return clock; }
  api.advance = function (ms) { clock += ms; };
  // The place opens again, after a day of its chests paying nothing.
  api.reopen = function (cell) { clock += 24 * 60 * 60 * 1000; return api.opened({ [cell.toLowerCase()]: true }); };
  api.putActor = function (id, cell) {
    store[id] = { worldOrCellDesc: cell };
  };
  api.setAi = function (id, ai) {
    if (!store[id]) { store[id] = {}; }
    store[id].ai = ai;
  };
  api.putBody = function (id, baseDesc, ai) {
    store[id] = { baseDesc: baseDesc, ai: ai };
  };
  // An enemy's body in a room: its base named edid, its race in race.
  api.putEnemy = function (id, cell, edid, race, ai) {
    const desc = edid + ':Skyrim.esm';
    store[id] = { baseDesc: desc, ai: ai, worldOrCellDesc: cell };
    records[idOf(desc)] = edidRecord(edid);
    if (!g.__races) g.__races = {};
    g.__races[id] = race || '';
  };
  api.putChest = function (id, edid) {
    const desc = edid + ':Skyrim.esm';
    store[id] = { baseDesc: desc };
    records[idOf(desc)] = edidRecord(edid);
  };
  api.ledger = function () { return JSON.parse(JSON.stringify(saved)); };
  api.store = function (id) { return store[id] || {}; };
  return api;
}

if (block) {
  const api = rig();
  const canonical = require('../../tests/gamemode-tables.js').table('ITEM_NAMES');
  const ordinary = api.goodsFor(4);
  const comparable = ordinary.filter(function (row) { return canonical[row.name.toLowerCase()]; });
  yes('the ordinary loot rows agree with canonical item names', comparable.length > 20 &&
    comparable.every(function (row) { return row.desc === canonical[row.name.toLowerCase()][1]; }));
  ['petty soul gem', 'orichalcum ingot'].forEach(function (name) {
    const row = ordinary.find(function (it) { return it.name === name; });
    yes(name + ' is the ordinary recipe-backed record, not its quest homonym',
      !!row && !!canonical[name] && row.desc === canonical[name][1]);
  });
  yes('Bleak Falls Temple is tier 1', api.tierOf('371de:Skyrim.esm') === 1);
  yes('Haemar’s Cavern and Haemar’s Shame share Tier 1',
      api.tierOf('15268:Skyrim.esm') === 1 && api.tierOf('216bb:Skyrim.esm') === 1);
  yes('the lookup ignores case', api.tierOf('371DE:Skyrim.esm') === 1);
  yes('Temple of Miraak is tier 4', api.tierOf('142f0:Dragonborn.esm') === 4);
  yes('a town temple is not a dungeon', api.tierOf('165a7:Skyrim.esm') === 0);
  // #8100, #8101: the places with a pick of tiers pay by the tier table.
  yes('a place with a pick of tiers is its lowest tier as Skyrim has it (Kilkreath Ruins, 3 on the old list)',
    api.tierOf('4624f:Skyrim.esm') === 1 && api.tierOf('27d1c:Skyrim.esm') === 1);
  yes('and each copy of its rooms is the copy\'s tier',
    api.tierOf('224000:Thornswood-Content.esp') === 2 && api.tierOf('228000:Thornswood-Content.esp') === 3 &&
    api.tierOf('234000:thornswood-content.esp') === 4);
  yes('a tier 5 place with no copies is tier 5 (Ysgramor\'s Tomb)', api.tierOf('15254:Skyrim.esm') === 5);
  // #9587: Labyrinthian offers tiers 1 to 5 (Patrick's answer C, 20 Dec 2026).
  yes('Labyrinthian as Skyrim has it is tier 1 and its last copy is its Legend tier 5',
    api.tierOf('83559:Skyrim.esm') === 1 && api.tierOf('2f8000:Thornswood-Content.esp') === 5);
  yes('every room of every place and copy has its tier', TIERS.places.every(function (p) {
    return p.cells.every(function (c) { return api.tierOf(c) === p.tiers[0]; }) &&
      Object.keys(p.copies || {}).every(function (t) {
        return Object.keys(p.copies[t].cells).every(function (c) { return api.tierOf(p.copies[t].cells[c]) === Number(t); });
      });
  }));
  yes('the block hands the places to the door panel', api.TIER_PLACES.length === TIERS.places.length);
  const kilkreath = rig(() => 0);
  // The Temple, the Ruins and the Catacombs are the place with a pick of
  // tiers, whose own rooms are its tier 1 (#8100); the Temple joined them on
  // Patrick's answer A of 13 Dec 2026 (#8635), where it kept the catalogue's
  // tier 3 before. Each room has a person of its own, so the tier 1 rooms
  // don't spend one character's three runs (#8103) before the last check.
  for (const [cell, chest, tier, who] of [['15255:Skyrim.esm', 0x462ce, 1, 1], ['4624f:Skyrim.esm', 0xc89bb, 1, 2], ['27d1c:Skyrim.esm', 0xc89bd, 1, 3]]) {
    kilkreath.putActor(who, cell);
    kilkreath.putChest(chest, 'TreasDraugrChest');
    const first = kilkreath.onChest(who, chest);
    yes(cell + ' grants standard Tier ' + tier + ' rewards', first && first.tier === tier);
    kilkreath.advance(24 * 60 * 60 * 1000);
    yes(cell + ' chest does not pay again while the dungeon stays open, a day on', kilkreath.onChest(who, chest) === null);
    kilkreath.reopen(cell);
    yes(cell + ' chest pays again once the dungeon opens again', !!kilkreath.onChest(who, chest));
  }
  // #8628: Kilkreath's end chest stands out in Tamriel, by the Ruins door,
  // and pays as the Catacombs, where its boss is (#8635): the place as
  // Skyrim has it, tier 1, with the designer's tier 1 end pile. Each tier
  // copy has its own end chest inside (dungeon-tiers.json endChest).
  const balcony = rig(() => 0);
  const balconyChest = 0xf8b48;
  balcony.putActor(1, '3c:Skyrim.esm');
  balcony.putActor(2, '3c:Skyrim.esm');
  balcony.putChest(balconyChest, 'TreasDraugrChestBoss');
  balcony.putChest(0xf8b49, 'TreasDraugrChestBoss');
  yes('Tamriel stays outside the dungeon tier table', balcony.tierOf('3c:Skyrim.esm') === 0);
  yes('an unrelated wilderness chest with the same base earns no loot',
      balcony.onChest(1, 0xf8b49) === null && balcony.given.length === 0);
  const balconyFirst = balcony.onChest(1, balconyChest);
  yes('the end chest outside is the table\'s, in the Catacombs', balcony.CHEST_ROOMS['f8b48:skyrim.esm'] === '27d1c:skyrim.esm');
  yes('the Kilkreath end chest outside earns the Catacombs\' tier 1 end pile',
      balconyFirst && balconyFirst.tier === 1 && balconyFirst.gold === balcony.PILES[1].end.gold[0] &&
      /^You take .* from the end chest of this dungeon\.$/.test(balcony.said[0]));
  yes('the balcony chest pays once for everybody, a different character too',
      balcony.onChest(2, balconyChest) === null);
  balcony.advance(24 * 60 * 60 * 1000);
  yes('nor again while Kilkreath stays open, a day on', balcony.onChest(2, balconyChest) === null);
  balcony.reopen('27d1c:Skyrim.esm');
  const balconyNext = balcony.onChest(2, balconyChest);
  yes('the end chest outside pays again as the Catacombs open again, at tier 1',
      balconyNext && balconyNext.tier === 1);
  yes('every chest outside its rooms names a room with a tier', Object.keys(balcony.CHEST_ROOMS).every(function (k) {
    return balcony.tierOf(balcony.CHEST_ROOMS[k]) > 0;
  }));
  // The Bleak Falls tables are the template for every dungeon (Patrick, 13
  // Dec 2026), and their urns pay: Kilkreath's urns that Skyrim leaves
  // empty pay the urn pile as every other place's do (#8635).
  kilkreath.putActor(4, '27d1c:Skyrim.esm');
  kilkreath.putChest(0x47087, 'TreasRuinsUrnLarge02EMPTY');
  const kilkreathUrn = kilkreath.onChest(4, 0x47087);
  yes('an urn Skyrim leaves empty in Kilkreath pays the tier 1 urn pile',
    !!kilkreathUrn && kilkreathUrn.tier === 1 && kilkreathUrn.gold >= kilkreath.PILES[1].urn.gold[0] &&
    kilkreathUrn.gold <= kilkreath.PILES[1].urn.gold[1]);
  yes('more than a hundred interiors are on the table', (function () {
    const n = (block.match(/': [1-4],/g) || []).length;
    return n > 100;
  })());

  yes('tier 1 has no spell tomes', api.tomesFor(1).length === 0);
  yes('tier 2 has no spell tomes', api.tomesFor(2).length === 0);
  yes('tier 3 is novice and master', api.ranksFor(3).join(',') === 'novice,master');
  yes('tier 4 reaches master', api.ranksFor(4).indexOf('master') >= 0);
  yes('Raven Rock Mine is tier 4', api.tierOf('142fc:Dragonborn.esm') === 4);

  const low = api.goodsFor(1).map(function (g) { return g.name; });
  yes('a tier 1 chest can hold a lockpick', low.indexOf('lockpick') >= 0);
  yes('a tier 1 chest can hold an iron sword', low.indexOf('iron sword') >= 0);
  yes('a tier 1 chest cannot hold ebony', low.indexOf('ebony ingot') < 0);
  const high = api.goodsFor(4).map(function (g) { return g.name; });
  yes('a tier 4 chest can hold ebony', high.indexOf('ebony ingot') >= 0);

  const excl = api.exclusiveFor(4).map(function (g) { return g.name; });
  const goods = api.goodsFor(4).map(function (g) { return g.name; });
  yes('the exclusive list is not the ordinary pile', excl.every(function (n) {
    return goods.indexOf(n) < 0;
  }));
  yes('tier 1 exclusive is only the amulet', api.exclusiveFor(1).length === 1
    && api.exclusiveFor(1)[0].name === 'Ancient Nord Amulet');
  yes('the embalming tool is not a dungeon find', excl.indexOf('Embalming Tool') < 0);
  yes('a black soul gem waits for tier 4', api.exclusiveFor(3).every(function (g) {
    return g.name !== 'Black Soul Gem';
  }) && api.exclusiveFor(4).some(function (g) { return g.name === 'Black Soul Gem'; }));

  // rng order: gold, how many goods, each good, the gear, tome, exclusive, the sure exclusive.
  const amulet = api.rollPile(1, 'end', function () { return 0; }, 'general');
  yes('a quiet tier 1 end pile is the least gold, one good, the gear and the amulet',
    amulet.gold === 5 && amulet.items.length === 3
    && amulet.items.some(function (it) { return it.name === 'Ancient Nord Amulet'; }));
  yes('the line names the gold and the amulet',
    /^The chest held 5 gold, .* and an Ancient Nord Amulet\.$/.test(api.heldLine(amulet)));
  let master = 0;
  for (let i = 0; i < 2000; i++) {
    if (api.rollPile(4, 'end', Math.random, 'general').items.some(function (it) { return it.rank === 'master'; })) master++;
  }
  yes('a tier 4 end chest can hold a master tome', master > 0);

  yes('no container in tiers 1 and 2 holds a spell tome', [1, 2].every((tier) => ['urn', 'chest', 'end'].every((kind) =>
    [0, 0.05, 0.22, 0.4, 0.99].every((draw) => api.rollPile(tier, kind, () => draw, 'general').items.every((item) => !item.rank)))));

  const actor = 1;
  const chest = 0x1000;
  const barrel = 0x1001;
  const made = 0xff000010;
  api.putActor(actor, '371de:Skyrim.esm');
  api.putChest(chest, 'TreasureChestLarge');
  api.putChest(barrel, 'BarrelEmpty');
  api.putChest(made, 'TreasureChestLarge');

  const paid = api.onChest(actor, chest);
  yes('opening a dungeon chest pays', paid && paid.gold >= api.PILES[1].chest.gold[0]);
  yes('the gold goes into the pack as coin', api.given.some(function (g) {
    return g.desc === 'f:Skyrim.esm' && g.count === paid.gold;
  }));
  yes('the chest says what was taken from it', api.said.length === 1 && /^You take .* from the chest\.$/.test(api.said[0]));
  yes('the ledger remembers the pay', (api.ledger().entries[chest.toString(16) + ':Skyrim.esm'] || {}).at === api.clock());

  const before = api.given.length;
  yes('the same chest does not pay twice', api.onChest(actor, chest) === null);
  yes('nothing else was handed over', api.given.length === before);
  yes('an emptied chest says so and when it fills again (#8606)',
    api.said[api.said.length - 1] === 'This chest is empty. It fills again the next time this dungeon opens.');
  api.advance(7 * 24 * 60 * 60 * 1000);
  yes('no clock fills it: a week on in the same opening it is still empty', api.onChest(actor, chest) === null);
  api.opened({ '15255:skyrim.esm': true });
  yes('another place opening does not fill it', api.onChest(actor, chest) === null);
  api.reopen('371de:Skyrim.esm');
  const again = api.onChest(actor, chest);
  yes('and as its own place opens it pays again', again && again.gold >= api.PILES[1].chest.gold[0]);

  const mid = api.given.length;
  yes('a barrel in the same place does not pay', api.onChest(actor, barrel) === null);
  yes('a container somebody placed does not pay', api.onChest(actor, made) === null);
  api.putActor(2, '165a7:Skyrim.esm');
  api.putChest(0x1002, 'TreasureChestLarge');
  yes('a chest in a temple that is not a dungeon does not pay', api.onChest(2, 0x1002) === null);
  yes('those three opens handed nothing', api.given.length === mid);

  // #510: the lists match inside a name. "sack" refused every knapsack and
  // "urn" paid out of burnt corpses (TreasBurntCorpse01) and a journal box.
  api.putChest(0x1003, 'TreasKnapsack');
  const knap = api.onChest(actor, 0x1003);
  yes('a dungeon knapsack pays, though "sack" is on the refused list', knap && knap.gold >= api.PILES[1].chest.gold[0]);

  api.putChest(0x1004, 'TreasBurntCorpse01');
  yes('a burnt corpse is not an urn and does not pay', api.onChest(actor, 0x1004) === null);
  api.putChest(0x1005, 'MQ104BurntCorpse03');
  yes('nor the burnt corpses of the dragon attack', api.onChest(actor, 0x1005) === null);
  api.putChest(0x1006, 'EE_JournalsStorage');
  yes('a journal box is not an urn', api.onChest(actor, 0x1006) === null);
  api.putChest(0x1007, 'TreasRuinsUrnSmall01');
  const urn = api.onChest(actor, 0x1007);
  yes('a real urn still pays, the urn pile (#8854)', urn && urn.gold >= api.PILES[1].urn.gold[0] && urn.gold <= api.PILES[1].urn.gold[1]);
  api.putChest(0x1008, 'DLC2WB01JournalChest');
  yes('a chest named for a journal is still a chest', !!api.onChest(actor, 0x1008));
  api.putChest(0x1009, 'NobleChestDrawers01');
  yes('a chest of drawers is still a dresser', api.onChest(actor, 0x1009) === null);
  api.putChest(0x100a, 'SackSmall01');
  yes('a sack still does not pay', api.onChest(actor, 0x100a) === null);
  yes('the knapsack pays once like any chest', api.onChest(actor, 0x1003) === null);

  // #8854: the boss chest at the end of a place pays its own tier's end
  // pile, the designer's (it paid the tier above since #510). The rest is
  // still the place's.
  const bossRig = rig(function () { return 0; });
  bossRig.putActor(1, '371de:Skyrim.esm');
  bossRig.putChest(0x2000, 'TreasDraugrChestBoss');
  bossRig.putChest(0x2001, 'TreasureChestLarge');
  const boss1 = bossRig.onChest(1, 0x2000);
  const plain1 = bossRig.onChest(1, 0x2001);
  const lowGear = function (rolled) {
    return !!rolled && rolled.items.some(function (it) { return /^(iron (sword|war axe|dagger|greatsword|mace)|hunting bow|hide |fur )/.test(it.name); });
  };
  yes('#8854 a boss chest in a tier 1 place pays the tier 1 end pile, with a low quality weapon or light armour',
    !!boss1 && boss1.tier === 1 && boss1.gold === bossRig.PILES[1].end.gold[0] && lowGear(boss1));
  yes('#8854 an ordinary chest in the same place pays the chest pile and no gear',
    !!plain1 && plain1.tier === 1 && plain1.gold === bossRig.PILES[1].chest.gold[0] && !lowGear(plain1));
  yes('the boss chest says it is the end chest of the dungeon (#8606)',
    bossRig.said.some(function (l) { return /^You take .* from the end chest of this dungeon\.$/.test(l); }) &&
    bossRig.said.filter(function (l) { return /^You take .* from the chest\.$/.test(l); }).length === 1);
  yes('the boss chest gold goes into the pack', bossRig.given.some(function (g) {
    return g.desc === 'f:Skyrim.esm' && g.count === bossRig.PILES[1].end.gold[0];
  }));
  bossRig.reopen('371de:Skyrim.esm');
  const boss1Again = bossRig.onChest(1, 0x2000);
  yes('the boss chest pays again as its place opens, tier 1 still',
    !!boss1Again && boss1Again.tier === 1);
  yes('the paid tier is what the ledger keeps',
    bossRig.ledger().entries['2000:Skyrim.esm'].tier === 1);
  const reloaded = rig(function () { return 0; }, bossRig.ledger());
  reloaded.putActor(1, '371de:Skyrim.esm');
  reloaded.putChest(0x2002, 'TreasureChestLarge');
  yes('a ledger holding a boss chest pile still loads after a restart',
    !!reloaded.onChest(1, 0x2002));
  yes('the reloaded ledger keeps the boss chest resting',
    reloaded.onChest(1, 0x2000) === null);
  // An event's chest that is one of its things, and a body of its own, go by a name and not a place in a plugin (#10494).
  const opens = extra => {
    const book = bossRig.ledger();
    Object.assign(book.entries, extra);
    const r = rig(function () { return 0; }, book);
    r.putActor(1, '371de:Skyrim.esm'); r.putChest(0x2003, 'TreasureChestLarge');
    return !!r.onChest(1, 0x2003);
  };
  const chestRow = bossRig.ledger().entries['2000:Skyrim.esm'], bodyRow = { kind: 'body', at: 1, taken: false, gold: 0, items: [] };
  yes('a ledger with an event\'s own chest and body in it loads after a restart',
    opens({ 'event:falkreath-cleansing/a-chest': chestRow, 'event:falkreath-cleansing/farm#0': bodyRow }));
  yes('and a name an event never gives turns the rewards off',
    !opens({ 'event:falkreath-cleansing/farm#0': chestRow }) && !opens({ 'event:falkreath-cleansing/a-chest': bodyRow }) && !opens({ 'somewhere': chestRow }));

  // #9580: both end chests use TreasDwarvenChestSmall. The placed
  // reference distinguishes them from another chest of the same make.
  for (const high of [false, true]) {
    const water = rig(() => high ? 0.9999 : 0);
    water.putActor(1, '54226:Skyrim.esm');
    water.putChest(0xc76c9, 'TreasDwarvenChestSmall');
    const first = water.onChest(1, 0xc76c9);
    yes('#9580 the first chest opens with skeletons alive and has one iron weapon',
      first && first.gold === (high ? 8 : 4) && first.items.length === 1 &&
      /^iron (sword|war axe|mace|dagger|greatsword)$/.test(first.items[0].name) && first.items[0].count === 1);
    yes('#9580 taking the weapon leaves nothing to take again', !water.onChest(1, 0xc76c9));
    const cell = '2a4000:Thornswood-Content.esp';
    const guard = '2a405d:Thornswood-Content.esp';
    const cave = rig(() => high ? 0.9999 : 0, null, [[guard, '23abb:Skyrim.esm', cell, [0,0,0], 1536, 45, 'animal', 'cave', 2, 1, 'x', 4, 'troll']]);
    cave.putActor(1, cell);
    cave.putChest(0x2a4126, 'TreasDwarvenChestSmall');
    cave.putChest(0x2605, 'TreasDwarvenChestSmall');
    cave.setAi(cave.idOf(guard), { isHuman:false, isDead:false, isDisabled:false });
    yes('#9580 only the marked chest waits for the frost troll', !cave.onChest(1, 0x2a4126) && !!cave.onChest(1, 0x2605));
    cave.setAi(cave.idOf(guard), { isHuman:false, isDead:true, isDisabled:false });
    const second = cave.onChest(1, 0x2a4126);
    yes('#9580 the guard releases ten to twenty gold and a single iron or steel weapon',
      second && second.gold === (high ? 20 : 10) && second.items.length === 1 &&
      second.items[0].name === (high ? 'steel dagger' : 'iron sword') && second.items[0].count === 1);
  }

  // #8105: from tier 2 up the end chest waits for its room's boss. Bleak
  // Falls Sanctum's tier 2 copy, with its Draugr Overlord (a keep row with
  // flag 4) standing, then dead. Fails before the change, where it paid.
  {
    const bf = TIERS.places.find(function (p) { return p.name === 'Bleak Falls Barrow'; });
    const sanctum2 = bf.copies['2'].cells['371dd:Skyrim.esm'];
    const sanctum3 = bf.copies['3'].cells['371dd:Skyrim.esm'];
    const overlord = '4000:Thornswood-Content.esp';
    const bossRow = [overlord, 'b7989:Skyrim.esm', sanctum2, [0, 0, 0], 1536, 45, 'enemy', 'dungeon', 2, 12, 'x', 4, 'draugr'];
    const plainRow = ['4001:Thornswood-Content.esp', 'b7989:Skyrim.esm', sanctum2, [0, 0, 0], 1536, 45, 'enemy', 'dungeon', 2, 12, 'x', 0, 'draugr'];
    const end = rig(function () { return 0; }, null, [bossRow, plainRow]);
    end.putActor(1, sanctum2);
    end.putChest(0x2600, 'TreasDraugrChestBoss');
    end.putChest(0x2601, 'TreasureChestLarge');
    const bossId = end.idOf(overlord);
    end.setAi(bossId, { isHuman: false, isDead: false, isDisabled: false });
    end.setAi(end.idOf('4001:Thornswood-Content.esp'), { isHuman: false, isDead: true, isDisabled: false });
    yes('#8105 the catalogue\'s boss of the room is found by its mark', end.bossesIn(sanctum2.toUpperCase()).join() === overlord);
    yes('#8105 an end chest at tier 2 stays shut while its boss stands', end.onChest(1, 0x2600) === null);
    yes('#8105 and says why', end.said.some(function (l) { return /end chest/.test(l) && /boss/.test(l); }));
    yes('#8105 nothing is paid and the chest is not spent',
      !end.ledger().entries['2600:Skyrim.esm'] && !end.given.length);
    yes('#8105 an ordinary chest in that room still pays', !!end.onChest(1, 0x2601));
    end.setAi(bossId, { isHuman: false, isDead: true, isDisabled: false });
    const opened = end.onChest(1, 0x2600);
    yes('#8105 once the boss is down the end chest opens and pays its end pile', !!opened && opened.tier === 2 &&
      opened.gold === end.PILES[2].end.gold[0]);
    end.reopen(sanctum2);
    end.setAi(bossId, { isHuman: false, isDead: false, isDisabled: false });
    yes('#8105 when the boss has come back, the refilled chest waits for it again', end.onChest(1, 0x2600) === null);
    end.setAi(bossId, null);
    yes('#8105 a boss the server cannot read keeps the chest shut', end.onChest(1, 0x2600) === null);
    end.setAi(bossId, { isHuman: false, isDead: false, isDisabled: true });
    yes('#8105 a boss the world does not hold is no guard', !!end.onChest(1, 0x2600));
    // Tier 1 is for scavenging: its end chest has no guard.
    const t1 = rig(function () { return 0; }, null, [[overlord, 'b7989:Skyrim.esm', '371dd:Skyrim.esm', [0, 0, 0], 1536, 30, 'enemy', 'dungeon', 1, 8, 'x', 4, 'draugr']]);
    t1.putActor(1, '371dd:Skyrim.esm');
    t1.putChest(0x2602, 'TreasDraugrChestBoss');
    t1.setAi(t1.idOf(overlord), { isHuman: false, isDead: false, isDisabled: false });
    yes('#8105 at tier 1 the end chest opens with its boss standing', !!t1.onChest(1, 0x2602));
    // A boss in another room is not this chest's.
    const other = rig(function () { return 0; }, null, [bossRow]);
    other.putActor(1, sanctum3);
    other.putChest(0x2603, 'TreasDraugrChestBoss');
    other.setAi(other.idOf(overlord), { isHuman: false, isDead: false, isDisabled: false });
    yes('#8105 the tier 3 copy\'s chest does not wait for the tier 2 copy\'s boss', !!other.onChest(1, 0x2603));
  }

  bossRig.putActor(3, '142f0:Dragonborn.esm');
  bossRig.putChest(0x2003, 'DLC2TreasRieklingChestBoss');
  const boss4 = bossRig.onChest(3, 0x2003);
  yes('#8854 a boss chest in a tier 4 place pays the tier 4 end pile',
    !!boss4 && boss4.tier === 4 && boss4.gold === bossRig.PILES[4].end.gold[0]);
  bossRig.putChest(0x2004, 'DLC2RR02BossChest');
  const bossName = bossRig.onChest(1, 0x2004);
  yes('a chest named BossChest is a boss chest too', !!bossName && bossName.gold === bossRig.PILES[1].end.gold[0]);
  bossRig.putChest(0x2005, 'TreasBanditChestBossEMPTY');
  const bossEmpty = bossRig.onChest(1, 0x2005);
  yes('the boss chests Skyrim leaves empty pay the end pile', !!bossEmpty && bossEmpty.gold === bossRig.PILES[1].end.gold[0]);
  yes('the tier above is gone: nothing pays another tier\'s pile (#8854)', bossRig.payTierFor === undefined &&
    bossRig.roll === undefined && bossRig.GOLD_SPAN === undefined);
  // #8102: tier 5 is a whole row, the next step of every column.
  yes('tier 5 has a row in every table', [bossRig.PILES, bossRig.TOME_CHANCE,
    bossRig.EXCL_CHANCE].every(function (t) { return t[5] !== undefined; }));
  yes('tier 5 pays the most gold',
    ['urn', 'chest', 'end'].every(function (k) {
      return bossRig.PILES[5][k].gold[0] > bossRig.PILES[4][k].gold[0] && bossRig.PILES[5][k].gold[1] > bossRig.PILES[4][k].gold[1];
    }));
  yes('tier 5 tomes reach master more often than tier 4', bossRig.ranksFor(5).indexOf('master') >= 0);
  const top = bossRig.rollPile(5, 'end', function () { return 0; }, 'general');
  yes('a tier 5 end pile stays tier 5 and pays its least gold', top.tier === 5 && top.gold === bossRig.PILES[5].end.gold[0]);
  yes('a pile above the top is a tier 5 pile', bossRig.rollPile(9, 'chest', function () { return 0; }, 'general').tier === 5);

  // #510, Patrick 12 Oct, the extras: every boss chest holds a tome or a
  // burial piece for certain, and a boss chest in a tier 5 place (tier 4 until
  // #8102) rolls the
  // burial piece a second time. These fail on the gamemode before the extras.
  const special = function (rolled) {
    return !!rolled && rolled.items.some(function (it) { return it.exclusive || !!it.rank; });
  };
  const burials = function (rolled) {
    let n = 0;
    (rolled ? rolled.items : []).forEach(function (it) { if (it.exclusive) n += it.count; });
    return n;
  };
  // RNG order: gold, how many goods, each good, the gear, tome, exclusive, then the sure burial piece.
  const quiet = bossRig.rollPile(1, 'end', seqRng([0, 0, 0, 0, 0.99, 0.99, 0]), 'general');
  yes('an end pile that missed both still holds a burial piece or a tome', special(quiet));
  let novice = 0;
  for (let i = 0; i < 3000; i++) {
    if (bossRig.rollPile(3, 'end', Math.random, 'general').items.some(function (it) { return it.rank === 'novice'; })) novice++;
  }
  yes('a rare tome can turn up in an end chest from tier 3', novice > 0);
  const luckyTier2Boss = bossRig.rollPile(2, 'end', function () { return 0; }, 'general');
  yes('a tier 2 end chest gives no tome even on the luckiest rolls',
    special(luckyTier2Boss) && luckyTier2Boss.items.every((item) => !item.rank));
  // #8613: the tables keep the equipment for the final chest. Rolled on every
  // urn and chest, these added up to 3.5 tomes and 6.6 burial pieces a clear of
  // Bleak Falls Barrow at tier 4.
  let astray = 0;
  [1, 2, 3, 4, 5].forEach(function (t) {
    ['urn', 'chest'].forEach(function (k) {
      if (special(bossRig.rollPile(t, k, function () { return 0; }, 'barrow'))) astray++;
      for (let i = 0; i < 400; i++) if (special(bossRig.rollPile(t, k, Math.random, 'barrow'))) astray++;
    });
  });
  yes('#8613 no urn or ordinary chest at any tier holds a tome or a burial piece', astray === 0);

  const unluckyRig = rig(function () { return 0.99; });
  unluckyRig.putActor(1, '371de:Skyrim.esm');
  unluckyRig.putChest(0x2100, 'TreasDraugrChestBoss');
  unluckyRig.putChest(0x2101, 'TreasureChestLarge');
  yes('opening a boss chest on the unluckiest rolls still pays a tome or a burial piece',
    special(unluckyRig.onChest(1, 0x2100)));
  yes('an ordinary chest on the same rolls pays neither', !special(unluckyRig.onChest(1, 0x2101)));

  const luckyRig = rig(function () { return 0; });
  luckyRig.putActor(3, '142f0:Dragonborn.esm');
  luckyRig.putChest(0x2200, 'TreasDraugrChestBoss');
  luckyRig.putChest(0x2201, 'TreasureChestLarge');
  const fromFour = luckyRig.onChest(3, 0x2200);
  yes('a boss chest in a tier 4 place pays its end pile and rolls the burial piece once',
    !!fromFour && fromFour.tier === 4 && burials(fromFour) === 1);
  yes('an ordinary chest there holds no tome or burial piece on the luckiest rolls (#8613)', !special(luckyRig.onChest(3, 0x2201)));
  yes('an end pile at the top tier rolls the burial piece twice',
    burials(luckyRig.rollPile(5, 'end', function () { return 0; }, 'general')) === 2);
  luckyRig.putActor(4, '142f3:Dragonborn.esm');
  luckyRig.putChest(0x2202, 'TreasDraugrChestBoss');
  const fromThree = luckyRig.onChest(4, 0x2202);
  yes('a boss chest in a tier 3 place pays its end pile and rolls the burial piece once',
    !!fromThree && fromThree.tier === 3 && burials(fromThree) === 1);

  const act = src.slice(src.indexOf('function activate(actorId, refrId, baseDesc)'),
                        src.indexOf('// ------------------------------------------------- where gold comes from --'));
  yes('opening a container asks the dungeon table',
    /dungeonLoot\.onChest\(actorId, refrId\)/.test(act));
  yes('a press the hunter does not answer can search a body',
    src.indexOf('bodyLoot.onBody') >= 0);

  function seqRng(seq) {
    let i = 0;
    return function () { return seq[Math.min(i++, seq.length - 1)]; };
  }
  const campPile = api.rollBody(true, seqRng([0, 0, 0, 0, 0.99, 0.99, 0.99]));
  yes('a camp body can carry a little coin and a common supply',
    campPile.gold === 1 && campPile.items.length === 1 && campPile.items[0].name === 'lockpick');
  const wildEmpty = api.rollBody(false, seqRng([0.99, 0.99, 0.99, 0.99, 0.99, 0]));
  yes('a wild body whose every roll misses still carries one common supply (#6715)',
    wildEmpty.gold === 0 && wildEmpty.items.length === 1 && wildEmpty.items[0].name === 'lockpick');
  let neverEmpty = true;
  for (let n = 0; n < 2000 && neverEmpty; n++) {
    const body = api.rollBody(n % 2 === 0, Math.random);
    if (!body.gold && !body.items.length) neverEmpty = false;
  }
  yes('no body, camp or wild, ever rolls empty (2000 rolls)', neverEmpty);
  const wildGood = api.rollBody(false, seqRng([0.99, 0.99, 0.99, 0, 0, 0.99]));
  yes('a good find on a body is ordinary gear',
    wildGood.items.length === 1 && wildGood.items[0].name === 'iron sword');
  const rare = api.rollBody(false, seqRng([0.99, 0.99, 0.99, 0.99, 0, 0]));
  yes('a rare body find can be a master tome',
    rare.items.length === 1 && rare.items[0].name === 'Spell Tome: Fire Storm');
  const lowBody = api.rollBody(false, seqRng([0.99, 0.99, 0.99, 0.99, 0, 0]), 2);
  yes('a tier 2 dungeon body replaces its rare tome with a burial piece',
    lowBody.items.length === 1 && lowBody.items[0].exclusive && !lowBody.items[0].rank);
  yes('body coin stays under the chest minimum',
    api.rollBody(true, seqRng([0, 0.99])).gold <= 6);

  const dead = { isHuman: false, profileId: 0, isDead: true, isDisabled: false };
  const campRig = rig(function () { return 0; });
  campRig.putActor(1, '371de:Skyrim.esm');
  campRig.putBody(0x20, 'bandit:Skyrim.esm', dead);
  const taken = campRig.onBody(1, 0x20);
  const handed = campRig.given.length;
  yes('searching a camp enemy hands over what was on the body',
    taken && taken.indexOf('You take ') === 0 && handed > 0);
  yes('the same body does not pay a second time', campRig.onBody(1, 0x20) === null);
  yes('the second search hands nothing more', campRig.given.length === handed);
  campRig.onStand(0x20);
  const stood = campRig.onBody(1, 0x20);
  yes('standing up clears the body so the next life can be searched',
    stood && stood.indexOf('You take ') === 0);

  const wildRig = rig(function () { return 0.99; });
  wildRig.putActor(1, '371de:Skyrim.esm');
  wildRig.putBody(0x21, 'draugr:Skyrim.esm', dead);
  const wildTaken = wildRig.onBody(1, 0x21);
  yes('a wild body whose rolls all missed still hands over a common supply (#6715)',
    !!wildTaken && wildTaken.indexOf('You take ') === 0 && wildRig.given.length > 0);
  yes('a second search of it is silence', wildRig.onBody(1, 0x21) === null);

  // #8989: a body keeps what was rolled on it, as what is left, until it is taken.
  const keptBook = rare.items[0];
  const keptBody = { kind: 'body', at: 1000000000000, taken: false, gold: 0, items: [keptBook], left: { gold: 0, items: [keptBook] } };
  const keptRig = rig(() => 0.99, { version: 1, entries: { '20:Skyrim.esm': keptBody } });
  keptRig.putActor(1, '371de:Skyrim.esm');
  keptRig.putBody(0x20, 'bandit:Skyrim.esm', dead);
  yes('a saved body still pays the tome it rolled',
    /Fire Storm/.test(keptRig.onBody(1, 0x20)) && keptRig.given.some(item => item.desc === keptBook.desc) &&
    keptRig.ledger().entries['20:Skyrim.esm'].taken === true);

  const personRig = rig(function () { return 0; });
  personRig.putActor(1, '371de:Skyrim.esm');
  personRig.putBody(0x30, 'person:Skyrim.esm',
    { isHuman: true, profileId: 7, isDead: true, isDisabled: false });
  yes('a dead person is not looted', personRig.onBody(1, 0x30) === null);
  yes('a dead person hands nothing', personRig.given.length === 0);

  const wolfRig = rig(function () { return 0; });
  wolfRig.putActor(1, '371de:Skyrim.esm');
  wolfRig.putBody(0x22, 'wolf:Skyrim.esm', dead);
  yes('a hunter carcass is not paid by the body table', wolfRig.onBody(1, 0x22) === null);
  yes('a hunter carcass hands nothing', wolfRig.given.length === 0);
}

// #10158. Both people see the same armed rune before somebody steps on it.
if (block) {
  const r = rig();
  const at = (id, room, pos) => ({ id, cell: room + ':Thornswood-Content.esp', pos });
  const mark = id => r.store(id).thornswoodDungeonRune;
  const ice = [-8377.669, 7332.182, 475.680];
  const spark = [-27119.213, 37156.336, -195.895];
  const near = ice.slice();
  near[2] += 151;
  const outside = { id: 1, cell: '81dec:Skyrim.esm', pos: ice };
  r.checkRunes([outside], r.clock());
  yes('#10158 tier one keeps its own trap', !mark(1) && r.blasts.length === 0);
  const failed = rig();
  failed.refuseWrite();
  failed.checkRunes([at(1, '260000', ice)], failed.clock());
  yes('#10158 no blast until it is saved as spent', !failed.blasts.length && !failed.ledger().entries.runes);
  const a = at(1, '260000', near), b = at(2, '260000', near), c = at(3, '264000', near);
  r.checkRunes([a, b, c], r.clock());
  yes('#10158 one frost mark per copy, no blast a floor above',
    mark(1).model === 0x9f623e && mark(2).room === mark(1).room && mark(3).room === 0x264000 && !r.blasts.length);
  a.pos = b.pos = ice;
  r.setAi(1, { isDead:true });
  r.setAi(2, { isDisabled:true });
  r.checkRunes([a, b], r.clock());
  yes('#10158 a dead or disabled actor cannot set the trap off', !r.blasts.length);
  r.setAi(1, { isDead:false });
  r.setAi(2, { isDead:false });
  r.checkRunes([a, b, c], r.clock());
  yes('#10158 the first step spends one rune for both people and leaves tier 3 armed',
    r.blasts.length === 1 && r.blasts[0][2] === 'PlaceAtMe' && r.blasts[0][3].desc === '1:Skyrim.esm' &&
    r.blasts[0][4][0].desc === '44089:Skyrim.esm' && !mark(1).room && !mark(2).room && mark(3).room === 0x264000);
  const again = rig(null, r.ledger());
  again.putActor(3, '260000:Thornswood-Content.esp');
  again.store(3).thornswoodDungeonRune = { room: 0x260000 };
  again.checkRunes([at(3, '260000', near)], again.clock());
  yes('#10158 reconnect clears a mark spent while away', !again.store(3).thornswoodDungeonRune.room);
  again.advance(24 * 60 * 60000);
  again.checkRunes([a, b], again.clock());
  yes('#10158 it stays spent over a restart, and a day on', !again.blasts.length);
  again.reopen('260000:Thornswood-Content.esp');
  again.checkRunes([a, b], again.clock());
  yes('#10158 it is set again as its place opens, and fires once', again.blasts.length === 1);
  const copies = ['2ec002','2f0002','2f4002','2f8002'];
  copies.forEach((room, i) => {
    const p = at(i + 6, room, [-27119, 37156, 420]);
    r.checkRunes([p], r.clock());
    yes('#10158 the tilted lightning mark in tier ' + (i + 2) + ' uses its world',
      mark(p.id).room === parseInt(room, 16) && mark(p.id).angles[0] > 1.57 && mark(p.id).scale === 0.73);
    p.pos = spark;
    r.checkRunes([p], r.clock());
    yes('#10158 the lightning blast reaches tier ' + (i + 2),
      r.blasts.length === 2 + i && r.blasts[i + 1][4][0].desc === '73326:Skyrim.esm' && !mark(p.id).room);
  });
  r.checkRunes([Object.assign({}, c, { pos: ice })], r.clock());
  yes('#10158 all six copies are spent apart', Object.keys(r.ledger().entries.runes).length === 6);
}

// A used trap comes back as its dungeon opens again (#8918, dungeon-rest.ts
// and the engine's putRoomsBack), so it is given no time of its own there. In
// any other room it gets one, as the reference's reloot time in seconds.
if (block) {
  const api = rig();
  api.box.__thornswoodDungeonRest = { putsBack: cell => /^(371de|142f0):/i.test(cell) };
  function setOff(id, cell, oldStage) {
    api.putActor(id, cell);
    return api.onDestructionStage(id, oldStage);
  }
  const back = id => api.store(id).relootTime;
  yes('a pool set off in a dungeon waits for its dungeon to open again, in every tier',
    setOff(0x9b0ed, '371de:Skyrim.esm', 0) === true && back(0x9b0ed) === undefined &&
    setOff(0x501, '142f0:Dragonborn.esm', 0) === true && back(0x501) === undefined);
  yes('one in a room that is no dungeon comes back after 30 minutes',
    setOff(0x502, '165a7:Skyrim.esm', 0) === true && back(0x502) === 30 * 60);
  api.box.__thornswoodDungeonRest.putsBack = () => true;
  api.putActor(0x10ea9e, '3e908:Skyrim.esm');
  api.store(0x10ea9e).baseDesc = '10db60:Skyrim.esm';
  yes('the ore vein in Chillwind Depths rests for its own iron clock, in a dungeon too',
    api.onDestructionStage(0x10ea9e, 0) && back(0x10ea9e) === 15 * 60);
  api.putActor(0x504, '142f0:Dragonborn.esm');
  yes('a later stage is not timed again (the engine asks for the reloot once)',
    api.onDestructionStage(0x504, 2) === false && back(0x504) === undefined);
  const after = src.slice(b);
  yes('the gamemode answers OnDestructionStageChanged through guard() and never refuses it',
    /mp\['onPapyrusEvent:OnDestructionStageChanged'\] = guard\('onPapyrusEvent:OnDestructionStageChanged', function \(refrId, oldStage\) \{[\s\S]*?onDestructionStage\(refrId, oldStage\);\s*return true;\s*\}\);/.test(after));
  const page = fs.readFileSync(path.join(REPO_DIR, 'docs', 'systems', 'dungeon-loot.md'), 'utf8').replace(/\s+/g, ' ');
  yes('the loot page says when a used trap comes back', /## Traps/.test(page) && /is whole again when the dungeon opens again/.test(page));
}

// The burial set is dungeon only (Patrick, 26 October 2026, #4676): its four
// Skyforge armour recipes are cuts since the first pass, which every recipe
// build applies (game/tests/test-1714-cut-file.js), the maker check exempts
// #8104: loot is themed by place. Every check here fails on the gamemode
// before the change, where every chest of a tier drew from one mixed pile.
if (block) {
  const api = rig();
  const names = function (rows) { return rows.map(function (r) { return r.name; }); };
  const all = api.goodsFor(5, 'general');
  yes('#8104 every row names only known themes', api.goodsFor(5, 'barrow').concat(all).every(function (r) {
    return !r.themes || r.themes.every(function (t) { return api.THEMES.indexOf(t) >= 0; });
  }) && api.THEMES.indexOf('general') === 0);
  yes('#8104 every theme has a pile of its own at every tier', api.THEMES.every(function (t) {
    return [1, 2, 3, 4, 5].every(function (n) { return api.goodsFor(n, t).length > 0; });
  }));
  yes('#8104 tier 1 keeps food and ingredients in every theme\'s pile', api.THEMES.every(function (t) {
    const n = names(api.goodsFor(1, t));
    return n.indexOf('bread') >= 0 && n.indexOf('imp stool') >= 0 && n.indexOf('lockpick') >= 0;
  }));
  const barrow = names(api.goodsFor(5, 'barrow'));
  yes('#8104 a barrow pays burial goods and no steel sword or fur boots',
    barrow.indexOf('silver ring') >= 0 && barrow.indexOf('nordic sword') >= 0 && barrow.indexOf('steel sword') < 0 &&
    barrow.indexOf('fur boots') < 0 && barrow.indexOf('iron ore') < 0 && barrow.indexOf('hide armor') < 0);
  const den = names(api.goodsFor(5, 'den'));
  yes('#8104 a den pays hunter gear and no plate', den.indexOf('fur boots') >= 0 && den.indexOf('hunting bow') >= 0 &&
    den.indexOf('steel armor') < 0 && den.indexOf('garnet') < 0);
  const falmer = names(api.goodsFor(5, 'falmer'));
  yes('#8104 a falmer hive pays falmer gear and chaurus chitin', falmer.indexOf('falmer sword') >= 0 &&
    falmer.indexOf('chaurus chitin') >= 0 && falmer.indexOf('iron sword') < 0);
  yes('#8104 a dwarven ruin pays dwarven gear and metal', names(api.goodsFor(5, 'dwemer')).indexOf('dwarven metal ingot') >= 0 &&
    names(api.goodsFor(5, 'dwemer')).indexOf('steel sword') < 0);
  yes('#8104 a warlock\'s lair pays robes', names(api.goodsFor(4, 'warlock')).indexOf('master robes') >= 0 &&
    names(api.goodsFor(4, 'warlock')).indexOf('iron armor') < 0);
  yes('#8104 the general pile is the mixed pile it was: no theme\'s own rows', all.every(function (r) {
    return !r.themes || r.themes.indexOf('general') >= 0;
  }) && names(all).indexOf('silver ring') < 0 && names(all).indexOf('steel sword') >= 0);
  yes('#8104 no theme draws past its tier', api.goodsFor(1, 'dwemer').every(function (r) { return r.tier === 1; }));
}
if (block) {
  const bf = TIERS.places.find(function (p) { return p.name === 'Bleak Falls Barrow'; });
  const copy2 = bf.copies['2'].cells['371de:Skyrim.esm'];
  const t = rig(null, null, null, { '371de:skyrim.esm': 'barrow', '1382e:skyrim.esm': 'mine', 'ab:skyrim.esm': 'nonsense' });
  yes('#8104 a room\'s theme is the catalogue\'s', t.themeOf('371DE:Skyrim.esm') === 'barrow' && t.themeOf('1382e:Skyrim.esm') === 'mine');
  yes('#8104 a tier copy takes its original\'s theme', t.themeOf(copy2) === 'barrow');
  yes('#8104 a room the catalogue does not name, or names wrongly, is general', t.themeOf('99:Skyrim.esm') === 'general' &&
    t.themeOf('ab:Skyrim.esm') === 'general');
  // A chest in a barrow draws only from the barrow's pile.
  let seed = 7;
  const lcg = function () { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const r = rig(lcg, null, null, { '371de:skyrim.esm': 'barrow' });
  r.putActor(9, '371de:Skyrim.esm');
  r.putChest(0x4000, 'TreasureChestLarge');
  const pile = {};
  r.goodsFor(2, 'barrow').forEach(function (g) { pile[g.desc] = true; });
  const outside = [];
  let themed = 0, paid = 0;
  for (let i = 0; i < 40; i++) {
    r.reopen('371de:Skyrim.esm');
    r.release({ actor: function (n) { return n === 9; } });
    const got = r.onChest(9, 0x4000);
    if (got) paid++;
    (got ? got.items : []).forEach(function (it) {
      if (it.rank || it.exclusive) return;
      if (!pile[it.desc]) outside.push(it.name);
      if (/ring|necklace|sword|armor|helmet|boots|bow/.test(it.name)) themed++;
    });
  }
  yes('#8104 forty chests in a barrow pay nothing from outside the barrow\'s pile', paid === 40 && outside.length === 0);
  yes('#8854 and a chest pays no gear: the gear is the end chest\'s', themed === 0);
}
// #8854: tiers 1 to 4 pay the designer's piles: an urn, a chest and the end
// chest, each with its own gold and number of goods; gear only at the end.
if (block) {
  const api = rig(Math.random);
  const P = api.PILES;
  const want = {
    1: [[1, 2], [2, 5], [5, 10]], 2: [[2, 3], [3, 6], [10, 20]],
    3: [[4, 6], [5, 10], [20, 40]], 4: [[4, 10], [10, 20], [50, 100]]
  };
  yes('#8854 the gold is the designer\'s for each tier\'s urn, chest and end chest',
    [1, 2, 3, 4].every(function (t) {
      return JSON.stringify([P[t].urn.gold, P[t].chest.gold, P[t].end.gold]) === JSON.stringify(want[t]);
    }));
  yes('#8854 tier 5 follows the same scaling: urn 6 to 15, chest 20 to 40, end chest 100 to 250 gold, high quality gear',
    JSON.stringify([P[5].urn.gold, P[5].chest.gold, P[5].end.gold]) === '[[6,15],[20,40],[100,250]]' &&
    JSON.stringify([P[5].urn.items, P[5].chest.items, P[5].end.items]) === '[[2,3],[5,7],[3,4]]' && P[5].end.gear === 'high');
  yes('#8854 a chest holds 1 to 3 small items at tier 1, 2 to 3 at tier 2, 3 to 5 at tier 3, 4 to 6 at tier 4',
    JSON.stringify([1, 2, 3, 4].map(function (t) { return P[t].chest.items; })) === '[[1,3],[2,3],[3,5],[4,6]]');
  yes('#8854 the end chest\'s gear is low quality to tier 3 and medium at tier 4',
    P[1].end.gear === 'low' && P[2].end.gear === 'low' && P[3].end.gear === 'low' && P[4].end.gear === 'medium');
  yes('#8854 a container named for an urn pays the urn pile, the end chest the end pile, the rest the chest pile',
    api.pileKind('TreasRuinsUrnSmall01', false) === 'urn' && api.pileKind('TreasDraugrChestBoss', true) === 'end' &&
    api.pileKind('TreasureChestLarge', false) === 'chest' && api.pileKind('TreasBurntCorpse01', false) === 'chest');
  let bone = 0, all = 0, odd = [];
  const urnNames = ['bone meal', 'salt pile', 'imp stool', 'deathbell', 'nightshade', 'garlic', 'lavender',
    'blue mountain flower', 'red mountain flower', 'purple mountain flower', 'swamp fungal pod', 'glowing mushroom'];
  let chestGear = 0, endGear = true, mediumSeen = false;
  for (let i = 0; i < 400; i++) {
    const t = 1 + (i % 4);
    const u = api.rollPile(t, 'urn', Math.random, 'barrow');
    u.items.forEach(function (it) {
      all++; if (it.name === 'bone meal') bone++;
      if (urnNames.indexOf(it.name) < 0) odd.push(it.name);
    });
    const c = api.rollPile(t, 'chest', Math.random, 'general');
    if (c.items.some(function (it) { return api.goodsFor(5, 'general').some(function (g) { return g.desc === it.desc && g.kind === 'gear'; }); })) chestGear++;
    const e = api.rollPile(t, 'end', Math.random, 'barrow');
    const gear = e.items.filter(function (it) {
      return !it.exclusive && !it.rank && api.goodsFor(5, 'general').concat(api.goodsFor(5, 'den')).some(function (g) { return g.kind === 'gear' && g.desc === it.desc; });
    });
    if (gear.length !== 1) endGear = false;
    if (/^(steel |leather )/.test((gear[0] || {}).name || '')) { if (t !== 4) endGear = false; else mediumSeen = true; }
  }
  yes('#8854 an urn holds only alchemy ingredients', odd.length === 0 && all > 0);
  yes('#8854 and mostly bone meal', bone * 2 > all);
  yes('#8854 a chest holds no gear', chestGear === 0);
  yes('#8854 every end chest holds one piece of gear, steel or leather only at tier 4, even in a barrow',
    endGear && mediumSeen);
  const one = api.rollPile(2, 'chest', function () { return 0; }, 'general');
  yes('#8854 a tier 2 chest on the lowest rolls pays 3 gold and 2 goods', one.gold === 3 &&
    one.items.reduce(function (n) { return n + 1; }, 0) >= 1);
  let highOk = true;
  for (let i = 0; i < 200; i++) {
    const e5 = api.rollPile(5, 'end', Math.random, 'barrow');
    const g5 = e5.items.filter(function (it) {
      return !it.exclusive && !it.rank && api.goodsFor(5, 'general').some(function (g) { return g.kind === 'gear' && g.desc === it.desc; });
    });
    if (g5.length !== 1 || /^(iron |hide |fur |leather |hunting )/.test(g5[0].name)) highOk = false;
  }
  yes('#8854 a tier 5 end chest holds one piece of high quality gear, never iron, hide, fur or leather', highOk);
  yes('#8854 a tier 5 chest pays its pile', api.rollPile(5, 'chest', Math.random, 'general').tier === 5);
}

// #8854: each enemy in a room with a tier carries one thing that fits it:
// bone meal from a skeleton, draugr things from a draugr, gold and gear
// from a bandit. Fails on the gamemode before, where bodies paid the wild pile.
if (block) {
  const api = rig(Math.random);
  yes('#8854 a skeleton and a draugr are known by race, a bandit by its base',
    api.enemyKind('SkeletonRace', 'LvlSkeleton') === 'skeleton' && api.enemyKind('DLC1BlackSkeletonRace', '') === 'skeleton' &&
    api.enemyKind('DraugrRace', 'LvlDraugrMeleeMale') === 'draugr' && api.enemyKind('DLC2HulkingDraugrRace', '') === 'draugr' &&
    api.enemyKind('NordRace', 'LvlBanditMelee1H') === 'bandit' && api.enemyKind('NordRace', 'LvlForswornMelee') === '' &&
    api.enemyKind('WolfRace', 'WolfGrey') !== 'bandit');
  const bone = api.rollDrop('skeleton', 3, Math.random);
  yes('#8854 a skeleton carries one bone meal and no gold',
    bone.gold === 0 && bone.items.length === 1 && bone.items[0].name === 'bone meal' && bone.items[0].count === 1);
  let draugrOk = true, draugrBone = 0;
  const burialish = ['bone meal', 'garnet', 'silver ingot', 'amethyst', 'gold ingot', 'flawless garnet', 'ruby', 'sapphire',
    'emerald', 'diamond', 'flawless diamond', 'fire salts', 'frost salts', 'void salts'];
  for (let i = 0; i < 300; i++) {
    const d = api.rollDrop('draugr', 4, Math.random);
    if (d.gold !== 0 || d.items.length !== 1 || burialish.indexOf(d.items[0].name) < 0) draugrOk = false;
    if (d.items[0] && d.items[0].name === 'bone meal') draugrBone++;
  }
  yes('#8854 a draugr carries one burial thing, bone meal about half the time', draugrOk && draugrBone > 100 && draugrBone < 200);
  yes('#8854 a tier 2 draugr reaches no tier 3 gem', [0, 0.5, 0.99].every(function (r) {
    return ['bone meal', 'garnet', 'silver ingot', 'fire salts', 'frost salts'].indexOf(api.rollDrop('draugr', 2, () => r).items[0].name) >= 0;
  }));
  const bandit = api.rollDrop('bandit', 3, function () { return 0; });
  yes('#8854 a bandit carries its tier\'s urn gold and one thing', bandit.gold === 4 && bandit.items.length === 1);
  yes('#8854 a body of no kind carries no table drop', api.rollDrop('', 2, Math.random) === null);

  // #8604: a draugr gave a cheese wedge, because every body drew from the one
  // mixed pile. Each kind that is not a person has its own list, with no food.
  const FOOD = new Set(Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'food.json'), 'utf8')).items).map(d => d.toLowerCase()));
  // Raw plants a spriggan or a hagraven carries can be eaten too; these are the pile's meals, drinks and crops.
  const MEALS = ['ale', 'bread', 'goat cheese wedge', 'eidar cheese wedge', 'cabbage', 'potato', 'venison', 'honey nut treat',
    'sweet roll', 'grilled leeks', 'baked potatoes', 'boiled creme treat', 'garlic', 'wheat', 'leek'];
  const pileNames = new Set(api.goodsFor(5, 'general').map(g => g.name));
  yes('#8604 every meal the test looks for is in the mixed pile', MEALS.every(n => pileNames.has(n)) && FOOD.has('64b31:skyrim.esm'));
  const kinds = Object.keys(api.BODY_GOODS);
  const mealsFrom = roll => {
    const bad = {};
    for (const kind of kinds) for (let i = 0; i < 1500; i++) {
      const got = roll(kind, i);
      if (!got.gold && !got.items.length) bad[kind + ' empty'] = 1;
      for (const it of got.items) if (MEALS.includes(it.name) || it.name === 'lockpick') bad[kind + ' ' + it.name] = 1;
    }
    return Object.keys(bad);
  };
  const outside = mealsFrom((kind, i) => api.rollBody(i % 2 === 0, Math.random, null, kind));
  yes('#8604 no kind that is not a person carries food or a lockpick outside a tier room, and none is empty (' + outside.join(', ') + ')', outside.length === 0);
  const inside = mealsFrom((kind, i) => api.rollDrop(kind, 1 + i % 5, Math.random));
  yes('#8604 nor in a tier room (' + inside.join(', ') + ')', inside.length === 0);
  yes('#8604 in a tier room each kind carries one thing at every tier', kinds.every(kind => [1, 2, 3, 4, 5].every(t => {
    const got = api.rollDrop(kind, t, Math.random);
    return got.items.length === 1 && got.items[0].count === 1 && got.gold === 0;
  })));
  yes('#8604 every supply a list names is in the piles', kinds.every(kind => api.BODY_GOODS[kind].also.every(d =>
    api.goodsFor(5, 'general').some(g => g.desc === d))));
  const known = { FalmerRace: 'falmer', DwarvenSpiderRace: 'machine', DwarvenCenturionRace: 'machine', BretonRaceVampire: 'vampire',
    SprigganMatronRace: 'spriggan', HagravenRace: 'hagraven', DLC2AshSpawnRace: 'spirit', IceWraithRace: 'spirit', AtronachFrostRace: 'spirit',
    DragonPriestRace: 'draugr', FrostbiteSpiderRaceGiant: 'beast', WolfRace: 'beast', DLC1DeathHoundRace: 'beast',
    NordRace: '', DarkElfRace: '', GiantRace: '', DLC2RieklingRace: '', '': '' };
  const wrong = Object.keys(known).filter(r => api.enemyKind(r, '') !== known[r]);
  yes('#8604 each race is the right kind (' + wrong.join(', ') + ')', wrong.length === 0);
  yes('#8604 a person\'s body still carries food', Array.from({ length: 1500 }, () => api.rollBody(true, Math.random, null, ''))
    .some(p => p.items.some(it => MEALS.includes(it.name))));
  yes('#8604 a rare find off a machine is never a tome or a burial piece',
    api.rollBody(false, seqOf([0.99, 0.99, 0.99, 0.99, 0, 0]), null, 'machine').items.every(it => !it.rank && !it.exclusive));
  function seqOf(seq) { let i = 0; return () => seq[Math.min(i++, seq.length - 1)]; }

  const dead = { isHuman: false, profileId: 0, isDead: true, isDisabled: false };
  const r = rig(function () { return 0; });
  r.putActor(1, '371de:Skyrim.esm');
  r.putEnemy(0x40, '371de:Skyrim.esm', 'LvlSkeletonMelee', 'SkeletonRace', dead);
  r.putEnemy(0x41, '371de:Skyrim.esm', 'LvlBanditMelee1H', 'NordRace', dead);
  r.putEnemy(0x42, '', 'LvlBanditMelee1H', 'NordRace', dead);
  r.putEnemy(0x43, '', 'LvlDraugrMelee1H', 'DraugrRace', dead);
  yes('#8604 a draugr outside a dungeon hands gold and burial things, never the mixed pile (' + r.onBody(1, 0x43) + ')',
    r.ledger().entries['43:Skyrim.esm'].items.length > 0 &&
    r.ledger().entries['43:Skyrim.esm'].items.every(it => it.exclusive || it.rank || /^(bone meal|garnet|silver|gold|fire salts|frost salts)/.test(it.name)));
  yes('#8854 searching a skeleton in a dungeon hands one bone meal', r.onBody(1, 0x40) === 'You take some bone meal off the body.');
  yes('#8854 searching a bandit in a dungeon hands gold and one thing', /^You take 1 gold and /.test(r.onBody(1, 0x41) || ''));
  const before = r.given.length;
  yes('#8854 a thing that is its own plural is "some", not "a"',
    r.heldLine({ gold: 0, items: [{ name: 'iron ore', plural: 'iron ore', count: 1 }, { name: 'garnet', plural: 'garnets', count: 1 }] }) ===
    'The chest held some iron ore and a garnet.');
  yes('#8854 a bandit outside any tiered room keeps the old body pile', /^You take /.test(r.onBody(1, 0x42) || '') && r.given.length > before);
}

// #8113: the chest that starts a tier 1 run holds a clue to a deeper place,
// said with the chest's line; the next chest of the same run holds none.
if (block) {
  const asked = [];
  const rumours = { clue: function (cell, run) { asked.push([cell, run]); return 'Tucked in it is a torn page (run ' + run + ').'; } };
  const r = rig(function () { return 0; }, null, null, null, rumours);
  r.putActor(1, '371de:Skyrim.esm');
  r.putChest(0x5200, 'TreasureChestLarge');
  r.putChest(0x5201, 'TreasureChestLarge');
  r.onChest(1, 0x5200);
  yes('#8113 the chest that starts a tier 1 run says a clue after what was taken',
    r.said.some(function (l) { return /^You take .* from the chest\. .*torn page \(run 1\)\.$/.test(l); }) &&
    asked.length === 1 && asked[0][0] === '371de:Skyrim.esm');
  r.onChest(1, 0x5201);
  yes('#8113 the next chest of the same run holds no clue', asked.length === 1);
  const t2 = rig(function () { return 0; }, null, null, null, rumours);
  const bf = TIERS.places.find(function (p) { return p.name === 'Bleak Falls Barrow'; });
  t2.putActor(1, bf.copies['2'].cells['371de:Skyrim.esm']);
  t2.putChest(0x5202, 'TreasureChestLarge');
  t2.onChest(1, 0x5202);
  yes('#8113 a tier 2 chest holds no clue', asked.length === 1);
  // An end chest leads on, for whoever takes from it first after it opened.
  const ends = [];
  const on = rig(function () { return 0; }, null, null, null,
    { clue: function () { return ''; }, endClue: function (cell, tier, actor) { ends.push([cell, tier, actor]); return 'Under it lies a report.'; } });
  const deep = bf.copies['3'].cells['371dd:Skyrim.esm'];
  on.putActor(1, deep);
  on.putActor(2, deep);
  on.putChest(0x5203, 'TreasDraugrChestBoss');
  on.putChest(0x5204, 'TreasureChestLarge');
  on.onChest(1, 0x5204);
  yes('#8113 an ordinary chest of tier 3 leads nowhere', ends.length === 0);
  on.openChest(1, 0x5203);
  const row = on.lists(1).rows[0];
  const one = on.take(1, row.id, row.desc).line;
  yes('#8113 the first take from the end chest gives its report', / Under it lies a report\.$/.test(one) &&
    JSON.stringify(ends) === JSON.stringify([[deep, 3, 1]]));
  on.openChest(2, 0x5203);
  yes('#8113 whoever takes the rest gets none', !/report/.test(on.take(2, 'all', '').line) && ends.length === 1);
  on.reopen(deep);
  on.onChest(2, 0x5203);
  yes('#8113 it holds one again once the place opens again', ends.length === 2 && ends[1][2] === 2);
}

// #8114: a one-of-a-kind item is made once, by its place's end chest at its
// tier, and the ledger says who took it. Every check here fails on the
// gamemode before the change, which had no such item and no such record.
if (block) {
  const WUUTHRAD = '956b5:Skyrim.esm', CLAW = '39647:Skyrim.esm';
  const tomb = '15254:Skyrim.esm';
  const got = function (r, actor, desc) { return r.given.some(function (x) { return x.actorId === actor && x.desc === desc; }); };
  const r = rig(function () { return 0; });
  r.putActor(1, tomb);
  r.putActor(2, tomb);
  r.putChest(0x5000, 'TreasDraugrChestBoss');
  r.putChest(0x5001, 'TreasDraugrChest');
  yes('#8114 the table names Wuuthrad at its place and tier, and not the Golden Claw, which is a guild quest\'s',
    r.UNIQUES.length === 5 && r.UNIQUES.some(function (u) { return u.desc === WUUTHRAD && u.tier === 5 && u.place === 'Ysgramor\'s Tomb'; }) &&
    !r.UNIQUES.some(function (u) { return u.desc === CLAW; }));
  yes('#8114 every place the table names is a place with that tier', r.UNIQUES.every(function (u) {
    const p = TIERS.places.find(function (q) { return q.name === u.place; });
    return !!p && p.tiers.indexOf(u.tier) >= 0;
  }));
  // Morokei's chamber is a worldspace, tier 5's own (#9540).
  const MOROKEI = '61c8b:Skyrim.esm', TRIBUNE = '21edb:Skyrim.esm';
  const m = rig(function () { return 0; });
  m.putActor(1, TRIBUNE);
  m.putChest(0x5000, 'TreasDraugrChestBoss');
  const mask = m.onChest(1, 0x5000);
  yes('#9540 the Tribune is tier 5, and its end chest makes the mask Morokei once', m.tierOf(TRIBUNE) === 5 && !!mask &&
    mask.items.some(function (it) { return it.desc === MOROKEI && it.count === 1; }) && got(m, 1, MOROKEI) && !got(m, 1, WUUTHRAD));
  yes('#8114 nobody holds it before the end chest is opened', r.uniqueHolder(WUUTHRAD) === null);
  r.onChest(2, 0x5001);
  yes('#8114 an ordinary chest in the place does not make it', !got(r, 2, WUUTHRAD) && r.uniqueHolder(WUUTHRAD) === null);
  const first = r.onChest(1, 0x5000);
  yes('#8114 the end chest at its tier puts it in the pile of whoever opens it first',
    !!first && first.items.some(function (it) { return it.desc === WUUTHRAD && it.count === 1; }) && got(r, 1, WUUTHRAD));
  yes('#8114 the ledger says who took it, when and in which room',
    r.uniqueHolder(WUUTHRAD).actor === 1 && r.uniqueHolder(WUUTHRAD).at === r.clock() && r.uniqueHolder(WUUTHRAD).place === '15254:skyrim.esm' &&
    r.ledger().entries['unique:956b5:skyrim.esm'].kind === 'unique' && r.ledger().entries['unique:956b5:skyrim.esm'].actor === 1);
  yes('#8114 and says what it is', r.said.some(function (l) { return /Wuuthrad/.test(l) && /only one Wuuthrad/.test(l); }));
  r.reopen(tomb);
  const second = r.onChest(2, 0x5000);
  yes('#8114 a second clear pays the end chest\'s pile and no second Wuuthrad',
    !!second && !second.items.some(function (it) { return it.desc === WUUTHRAD; }) && !got(r, 2, WUUTHRAD));
  const back = rig(function () { return 0; }, r.ledger());
  back.putActor(3, tomb);
  back.putChest(0x5000, 'TreasDraugrChestBoss');
  back.reopen(tomb);
  back.onChest(3, 0x5000);
  yes('#8114 after a restart it is still made only once', !got(back, 3, WUUTHRAD) && back.uniqueHolder(WUUTHRAD).actor === 1);
  const out = back.release({ actor: function (n) { return n === 1; } });
  yes('#8114 a deleted character\'s item goes home with the delete, and the name goes from the ledger',
    out.saved && out.counts.uniques === 1 && back.uniqueHolder(WUUTHRAD) === null && back.ledger().entries['unique:956b5:skyrim.esm'].actor === 0);
  back.onChest(3, 0x5000);
  yes('#8114 and lies in its end chest at once, for whoever gets there', got(back, 3, WUUTHRAD) && back.uniqueHolder(WUUTHRAD).actor === 3);
  // One they had put away is still somewhere in the world, so no second one is made.
  back.store(3).inventory = { entries: [] };
  back.wentOut(3);
  back.release({ actor: function (n) { return n === 3; } });
  back.reopen(tomb);
  back.given.length = 0;
  back.onChest(4, 0x5000);
  yes('#8114 one a deleted character had put away stays where it is, and no second one is made',
    back.uniqueHolder(WUUTHRAD).actor === 0 && !got(back, 4, WUUTHRAD));
  // Bleak Falls Barrow: no tier's end chest makes the Golden Claw (Patrick, 10 Dec: a guild quest's).
  const bf = TIERS.places.find(function (p) { return p.name === 'Bleak Falls Barrow'; });
  const claws = {};
  ['1', '2', '3', '4'].forEach(function (t) {
    const room = t === '1' ? '371dd:Skyrim.esm' : bf.copies[t].cells['371dd:Skyrim.esm'];
    const c = rig(function () { return 0; });
    c.putActor(5, room);
    c.putChest(0x5100, 'TreasDraugrChestBoss');
    c.onChest(5, 0x5100);
    claws[t] = got(c, 5, CLAW);
  });
  yes('#8114 no tier of Bleak Falls Barrow makes the Golden Claw in its end chest',
    !claws['4'] && !claws['1'] && !claws['2'] && !claws['3']);
  const broken = rig(function () { return 0; }, { version: 1, entries: { 'unique:956b5:skyrim.esm': { kind: 'unique', actor: 1, at: 1 } } });
  broken.putActor(1, tomb);
  broken.putChest(0x5000, 'TreasDraugrChestBoss');
  yes('#8114 a holder record that does not read right turns rewards off instead of making another', broken.onChest(1, 0x5000) === null);
}

// Patrick, 27 Dec 2026: gear found at tiers 1 to 3 is worn, 30 to 60%, and as new at 4 and 5.
if (block) {
  const GEAR = /sword|axe|dagger|mace|bow|armor|helmet|boots|bracers|shield/i;
  const at = function (tier, roll) {
    const cell = tier === 1 ? '371dd:Skyrim.esm' : TIERS.places.find(function (p) { return p.name === 'Bleak Falls Barrow'; }).copies[tier].cells['371dd:Skyrim.esm'];
    const w = rig(function () { return roll; });
    w.box.__thornswoodDurability = { pieceKind: function (id) { return Object.keys(w.names).some(function (d) { return w.names[d] === id && w.isGear(d); }) ? 'weapon' : ''; } };
    w.names = {}; const seen = w.idOf;
    w.isGear = function (d) { return w.goods.some(function (g) { return g.desc === d && GEAR.test(g.name) && !/arrow/i.test(g.name); }); };
    w.goods = w.goodsFor(5).concat(w.exclusiveFor(5));
    w.goods.forEach(function (g) { w.names[g.desc] = seen(g.desc); });
    w.putActor(1, cell); w.putChest(0x5000, 'TreasDraugrChestBoss');
    w.openChest(1, 0x5000);
    w.rows = w.lists(1).rows; w.take(1, 'all', '');
    w.gear = w.given.filter(function (g) { return w.isGear(g.desc); });
    w.rest = w.given.filter(function (g) { return !w.isGear(g.desc); });
    return w;
  };
  const low = at(1, 0), high = at(3, 0.999), top = at(4, 0);
  yes('worn: gear from a tier 1 end chest is between 30 and 60%, and nothing else has a condition',
    low.gear.length > 0 && low.gear.every(function (g) { return g.cond === 30; }) && low.rest.length > 0 && low.rest.every(function (g) { return g.cond === undefined; }));
  yes('worn: the list says so before anybody takes it', low.rows.some(function (r) { return / \(30%\)$/.test(r.name); }));
  yes('worn: at tier 3 too, never above 60%', high.gear.length > 0 && high.gear.every(function (g) { return g.cond === 60; }));
  yes('worn: at tier 4 it is as new', top.gear.length > 0 && top.gear.every(function (g) { return g.cond === undefined; }));
  yes('worn: the piece goes in the pack under its condition, apart from a sound one', (function () {
    const G = fs.readFileSync(SRC, 'utf8').replace(/\r/g, '');
    const src = G.slice(G.indexOf('function addItemsAtomic(actorId'));
    const body = src.slice(0, src.indexOf('\n}\n') + 2);
    let pack = { entries: [{ baseId: 7, count: 1 }] };
    const add = new Function('mp', 'idOf', 'mintedEntry', 'globalThis', body + '\nreturn addItemsAtomic;')(
      { get: function () { return pack; }, set: function (id, key, v) { pack = v; } }, function () { return 7; }, function () { return false; },
      { __thornswoodDurability: { withCondition: function (e, c) { return Object.assign({}, e, { name: 'Iron Sword (' + c + '%)' }); } } });
    add(1, [{ item: 'x', count: 1, cond: 45 }, { item: 'x', count: 1 }]);
    return JSON.stringify(pack.entries) === JSON.stringify([{ baseId: 7, count: 2 }, { baseId: 7, count: 1, name: 'Iron Sword (45%)' }]);
  })());
  yes('worn: a one-of-a-kind thing is whole anywhere', (function () {
    const r = top.aged({ items: [{ desc: 'x', unique: true }] }, 1, function () { return 0; });
    return r.items[0].cond === undefined;
  })());
}

// Patrick, 27 Dec 2026: a one-of-a-kind thing goes home after 60 days away, and a
// faction's relic brought back to it is worth more than keeping it.
if (block) {
  const WUUTHRAD = '956b5:Skyrim.esm', CROWN = 'da750:Skyrim.esm';
  const tomb = '15254:Skyrim.esm', KEY = 'unique:956b5:skyrim.esm', DAY = 24 * 60 * 60 * 1000;
  const world = function (over, clearedAt) {
    const w = rig(function () { return 0; });
    w.notes = []; w.renown = {};
    w.box.__thornswoodLegends = Object.assign({
      placeOfRoom: function (c) { return /^(15254:Skyrim|38c002:Thornswood-Content)/i.test(c) ? 'a Legend' : ''; },
      clearedAt: function () { return clearedAt === undefined ? 1 : clearedAt; },
      factionsOf: function (pid) { return pid === 22 ? ['Companions'] : pid === 33 ? ['Thieves Guild'] : []; },
      theFaction: function (n) { return 'the ' + n; },
      addRenown: function (id, n) { w.renown[id] = (w.renown[id] || 0) + n; return w.renown[id]; },
      note: function (row) { w.notes.push(row); return true; }
    }, over || {});
    return w;
  };
  const holds = function (w, id, has) { w.store(id).inventory = { entries: [{ baseId: 0xf, count: 9 }].concat(has ? [{ baseId: w.idOf(WUUTHRAD), count: 1 }] : []) }; };
  const taken = function () {
    const w = world();
    [1, 2, 3].forEach(function (id) { w.putActor(id, tomb); w.store(id).profileId = id * 11; holds(w, id, id === 1); });
    w.putChest(0x5000, 'TreasDraugrChestBoss');
    w.onChest(1, 0x5000);
    return w;
  };
  let w = taken();
  yes('relic: whoever takes it is told which faction would honour them',
    w.said.some(function (l) { return /only one Wuuthrad in the world\. The Companions would honour whoever brings it to one of them\./.test(l); }));
  w.uniquesTick([1], w.clock());
  w.advance(59 * DAY); w.uniquesTick([2], w.clock());
  yes('home: 59 days away changes nothing', w.uniqueHolder(WUUTHRAD).actor === 1 && w.store(1).inventory.entries.length === 2);
  w.advance(DAY); w.uniquesTick([2], w.clock());
  yes('home: 60 days away takes it out of the pack, and nothing else',
    w.uniqueHolder(WUUTHRAD) === null && w.store(1).inventory.entries.length === 1 && w.store(1).inventory.entries[0].baseId === 0xf);
  w.uniquesTick([2], w.clock() + 1000); w.uniquesTick([2], w.clock() + 2000);
  yes('home: the timeline says so once', w.notes.length === 1 && w.notes[0].what === 'lost' && w.notes[0].item === 'Wuuthrad' && w.notes[0].place === "Ysgramor's Tomb");
  w.given.length = 0;
  w.onChest(2, 0x5000);
  yes('home: it lies in its end chest at once, though that chest has paid', w.given.length === 1 && w.given[0].desc === WUUTHRAD && w.uniqueHolder(WUUTHRAD).actor === 2);
  w.said.length = 0;
  w.uniquesTick([1, 2], w.clock() + 3000); w.uniquesTick([1, 2], w.clock() + 4000);
  yes('home: whoever it was is told when they are back, once, also when somebody else has it by then',
    w.said.filter(function (l) { return /away for a long time\. Wuuthrad is no longer in your pack/.test(l); }).length === 1 && !w.ledger().entries[KEY].was);

  w = taken();
  holds(w, 1, false); w.wentOut(1);
  w.advance(80 * DAY); w.uniquesTick([2], w.clock());
  yes('home: one that was put away stays where it is', w.uniqueHolder(WUUTHRAD).actor === 1 && !w.notes.length);
  holds(w, 3, true); w.uniquesTick([2, 3], w.clock() + 2 * 60 * 60 * 1000);
  yes('home: and belongs to whoever carries it next', w.uniqueHolder(WUUTHRAD).actor === 3);

  w = taken();
  w.uniquesTick([1], w.clock()); w.advance(61 * DAY); w.uniquesTick([1], w.clock());
  yes('home: somebody who is here keeps it however long they have had it', w.uniqueHolder(WUUTHRAD).actor === 1 && w.store(1).inventory.entries.length === 2);

  w = taken();
  w.advance(61 * DAY); w.refuseWrite(); w.uniquesTick([2], w.clock());
  yes('home: when the ledger cannot be written it stays in the pack', w.uniqueHolder(WUUTHRAD).actor === 1 && w.store(1).inventory.entries.length === 2);

  w = taken();
  w.traded(1, 3, [w.idOf(WUUTHRAD)]);
  yes('relic: a trade to somebody of another faction pays nothing', !w.renown[1] && !w.notes.length && w.uniqueHolder(WUUTHRAD).actor === 3);
  w.traded(3, 2, [0xf]);
  yes('relic: and other goods change nothing', w.uniqueHolder(WUUTHRAD).actor === 3);
  w.traded(3, 2, [w.idOf(WUUTHRAD)]);
  yes('relic: brought back to its faction it gives renown to who brought it, and a line on the timeline',
    w.renown[3] === w.RELIC_RENOWN && w.notes.length === 1 && w.notes[0].what === 'returned' && w.notes[0].faction === 'Companions' &&
    w.said.some(function (l) { return l === 'You brought Wuuthrad back to the Companions. Your renown is 2.'; }));
  w.traded(2, 1, [w.idOf(WUUTHRAD)]); w.traded(1, 2, [w.idOf(WUUTHRAD)]);
  yes('relic: once each time it is found', w.renown[3] === 2 && !w.renown[1] && w.notes.length === 1);

  // Korvanjund's tier 5 end room, where no actor here is marked as its boss: the crown waits for the clear.
  const hall = TIERS.places.find((p) => p.name === 'Korvanjund').copies['5'].cells['2954d:Skyrim.esm'], got = function (x, d) { return x.given.some(function (y) { return y.desc === d; }); };
  let at = 0;
  w = world({ clearedAt: function () { return at; } });
  w.putActor(1, hall); w.putChest(0x5000, 'TreasBanditChestBoss');
  w.onChest(1, 0x5000);
  yes('Legend: with no marked boss the end chest keeps its one thing back until the place is cleared, and says so',
    w.given.length > 0 && !got(w, CROWN) && w.said.some(function (l) { return /will not come free while anything here still fights/.test(l); }));
  at = 5; w.onChest(1, 0x5000);
  yes('Legend: and gives it once it is cleared, though it has paid', got(w, CROWN) && w.uniqueHolder(CROWN).actor === 1);

  // The file from before the ledger kept when a holder was last here.
  const old = rig(function () { return 0; }, { version: 1, entries: { [KEY]: { kind: 'unique', actor: 7, at: 5, place: tomb.toLowerCase() } } });
  yes('home: an older record counts its 60 days from now', old.ledger().entries[KEY].seen === old.clock());
}

// the four pieces with the set's reason, and the loot page says so. The cut
// files themselves are the content build's to write, and a checkout may hold
// an older laid copy, so this reads what writes them.
{
  const REPO = path.join(__dirname, '..', '..');
  const writer = fs.readFileSync(path.join(REPO, 'scripts', 'dev', 'Write-CutItems.js'), 'utf8');
  const waiting = require('../../scripts/dev/Check-Makers.js').waitingList(REPO);
  const page = fs.readFileSync(path.join(REPO, 'docs', 'systems', 'dungeon-loot.md'), 'utf8');
  const BURIAL = ['f46cc:Skyrim.esm', 'f46cd:Skyrim.esm', 'f46cf:Skyrim.esm', 'f46d0:Skyrim.esm'];
  const PIECES = ['18388:Skyrim.esm', '56a9d:Skyrim.esm', '56a9e:Skyrim.esm', '56b17:Skyrim.esm'];
  yes('the four Skyforge burial armour recipes are cuts since the first pass, with the set\'s reason (#4676)',
    BURIAL.every(function (id) { return writer.indexOf("'" + id + "': BURIAL_SET") >= 0; }) && /const BURIAL_SET = 'The Ancient Nord burial set/.test(writer));
  yes('the maker check exempts the four pieces as the burial set (#4676)', PIECES.every(function (d) {
    return waiting.exempt.some(function (e) { return e.desc === d && /burial set is found in a dungeon/.test(e.why); });
  }));
  yes('the loot page says the burial set is dungeon only (#4676)', /burial set is dungeon only: no bench makes any of it/.test(page.replace(/\s+/g, ' ')));
}


// ===================================================================== #8989 a list to take from
// Patrick, 13 Dec 2026: a dungeon container or body shows the server's roll
// as a list to pick from, and what is left stays for the next person until
// the place rests. Every check here fails on the gamemode before the change,
// which handed the whole pile into the pack at the press.
if (block) {
  // The least gold, then three different goods: an ordinary chest pays no
  // burial piece to make up a list (#8613).
  const dice = [0, 0.99, 0, 0.5, 0.9];
  const r = rig(function () { return dice.length ? dice.shift() : 0; });
  const chest = 0x6000, ref = '6000:Skyrim.esm';
  r.putActor(1, '371de:Skyrim.esm');
  r.putActor(2, '371de:Skyrim.esm');
  r.putChest(chest, 'TreasureChestLarge');
  const shown = r.openChest(1, chest);
  const view = r.lists(1);
  const kept = r.ledger().entries[ref];
  yes('#8989 a press on a dungeon chest hands nothing over', !!shown && r.given.length === 0);
  yes('#8989 it shows the roll as a list: the gold, then each thing, under the chest\'s name',
    view && view.open === true && view.title === 'Chest' && view.rows.length === 1 + shown.items.length &&
    view.rows[0].id === 'g' && view.rows[0].desc === 'f:Skyrim.esm' && view.rows[0].count === shown.gold &&
    view.rows.slice(1).every(function (row, i) { return row.id === 'i' + i && row.desc === shown.items[i].desc && row.count === shown.items[i].count; }));
  yes('#8989 and the ledger keeps the whole roll as what is left', kept.left.gold === shown.gold &&
    JSON.stringify(kept.left.items) === JSON.stringify(shown.items));
  yes('#8989 a tier 1 run starts at a take, not at a look', !r.ledger().entries['runs:1']);
  const one = view.rows[1];
  const took = r.take(1, one.id, one.desc);
  yes('#8989 Take hands over that one thing and nothing else',
    r.given.length === 1 && r.given[0].desc === one.desc && r.given[0].count === one.count && /^You take .* from the chest\.$/.test(took.line));
  yes('#8989 what is left is the rest, and the list is sent again without it',
    r.ledger().entries[ref].left.items.length === shown.items.length - 1 && r.lists(1).rows.length === view.rows.length - 1 && took.close === false);
  yes('#8989 the take starts the run', r.ledger().entries['runs:1'].runs.length === 1 && r.ledger().entries['runs:1'].runs[0].over === false);
  const second = r.openChest(2, chest);
  yes('#8989 the next person to open it sees what is left, not a new roll',
    !!second && second.gold === shown.gold && second.items.length === shown.items.length - 1 && r.ledger().entries[ref].at === kept.at);
  const stale = r.take(1, 'i0', 'nothing:Skyrim.esm');
  yes('#8989 a row that changed under somebody is not taken in its place', r.given.length === 1 && /gone/.test(r.lists(1).note) && stale.close === false);
  r.take(2, 'g', 'f:Skyrim.esm');
  yes('#8989 the second person takes the gold, and the first person\'s list loses it too',
    r.given.some(function (x) { return x.actorId === 2 && x.desc === 'f:Skyrim.esm' && x.count === shown.gold; }) &&
    r.lists(1).rows.every(function (row) { return row.id !== 'g'; }));
  const all = r.take(1, 'all', '');
  yes('#8989 Take all takes the rest and closes the list', all.close === true && r.ledger().entries[ref].left.items.length === 0 &&
    r.ledger().entries[ref].left.gold === 0);
  yes('#8989 and anybody else looking is told nothing is left', r.lists(2).open === true && r.lists(2).rows.length === 0 && /Nothing is left/.test(r.lists(2).note));
  r.said.length = 0;
  yes('#8989 an emptied chest shows no list and says when it fills again',
    r.openChest(1, chest) === null && /is empty\. It fills again the next time this dungeon opens\./.test(r.said[0] || ''));
  // What is left goes when the place opens again.
  const r2 = rig(function () { return 0; });
  r2.putActor(1, '371de:Skyrim.esm');
  r2.putChest(chest, 'TreasureChestLarge');
  const roll1 = r2.openChest(1, chest);
  r2.take(1, 'i0', roll1.items[0].desc);
  r2.reopen('371de:Skyrim.esm');
  const roll2 = r2.openChest(1, chest);
  yes('#8989 as its place opens the chest rolls afresh, and what was left of the old roll goes',
    !!roll2 && r2.ledger().entries[ref].at === r2.clock() && r2.ledger().entries[ref].left.items.length === roll2.items.length);
  yes('#8103 and the tier 1 run there is over, so the next take starts another', r2.ledger().entries['runs:1'].runs[0].over === true);
  // A built dungeon's run (#9179) is made at its door; a take inside it
  // never starts a second one.
  const rm = rig(function () { return 0; });
  rm.putActor(1, '371de:Skyrim.esm');
  rm.putChest(chest, 'TreasureChestLarge');
  rm.box.__thornswoodDungeons = { entryState: function () { return { runId: 'built-run', tier: 1, status: 'open' }; } };
  const unreserved = rm.openChest(1, chest);
  yes('#8989 inside a built dungeon, somebody with no run there is shown no list', unreserved === null && !rm.lists(1));
  rm.reserveManaged([1], '371de:Skyrim.esm', 'built-run');
  const mroll = rm.openChest(1, chest);
  rm.take(1, 'all', '');
  const mruns = rm.ledger().entries['runs:1'].runs;
  yes('#8989 a take inside a built dungeon\'s run is part of that run and starts no other',
    !!mroll && mruns.length === 1 && mruns[0].managed === 'built-run');
  // The command the list's buttons send.
  const lines = [];
  const c = r2.command(['/loot', 'all'], 1, 1, function (p, line) { lines.push(line); });
  yes('#8989 /loot all says what was taken and closes the list', c === true && /^You take /.test(lines[0] || '') && r2.lists(1).open === false);
  yes('#8989 /loot take with nothing open says to open it again',
    r2.command(['/loot', 'take', 'g', 'f:Skyrim.esm'], 1, 1, function (p, line) { lines.push(line); }) && /Open it again/.test(lines[1] || ''));
  // A body.
  const dead = { isHuman: false, profileId: 0, isDead: true, isDisabled: false };
  const b = rig(function () { return 0; });
  b.putActor(1, '371de:Skyrim.esm');
  b.putActor(2, '371de:Skyrim.esm');
  b.putBody(0x20, 'bandit:Skyrim.esm', dead);
  yes('#8989 a search of a body shows its list and says nothing', b.openBody(1, 0x20) === '' && b.given.length === 0 &&
    b.lists(1).title === 'Body' && b.lists(1).rows.length > 0);
  const bodyRows = b.lists(1).rows;
  const firstRow = bodyRows[bodyRows.length - 1];
  const tookOff = b.take(1, firstRow.id, firstRow.desc);
  yes('#8989 a take off a body says so', / off the body\.$/.test(tookOff.line) && b.given.length === 1);
  if (bodyRows.length > 1) {
    b.openBody(2, 0x20);
    yes('#8989 what is left on the body is there for the next person', b.lists(2).rows.length === bodyRows.length - 1);
    b.take(2, 'all', '');
  }
  yes('#8989 an emptied body is marked taken, and a search of it is silence',
    b.ledger().entries['20:Skyrim.esm'].taken === true && b.openBody(1, 0x20) === null);
  b.onStand(0x20);
  yes('#8989 standing up clears it, so the next life rolls again', b.openBody(1, 0x20) === '');
  // A one-of-a-kind item left in the end chest is made again at its next roll (#8114).
  const WUUTHRAD = '956b5:Skyrim.esm', tomb = '15254:Skyrim.esm';
  const u = rig(function () { return 0; });
  u.putActor(1, tomb);
  u.putChest(0x5000, 'TreasDraugrChestBoss');
  u.openChest(1, 0x5000);
  yes('#8114 #8989 the end chest\'s list holds the one-of-a-kind item, and nobody holds it yet',
    u.lists(1).title === 'End chest' && u.lists(1).rows.some(function (row) { return row.desc === WUUTHRAD; }) && u.uniqueHolder(WUUTHRAD).actor === 0);
  u.reopen(tomb);
  yes('#8114 left untaken as the place opens again, it is not made yet', u.uniqueHolder(WUUTHRAD) === null);
  u.openChest(1, 0x5000);
  yes('#8114 #8989 left untaken, it is in the next roll, made once',
    u.lists(1).rows.filter(function (row) { return row.desc === WUUTHRAD; }).length === 1);
  const w = u.lists(1).rows.find(function (row) { return row.desc === WUUTHRAD; });
  const wline = u.take(1, w.id, w.desc).line;
  yes('#8114 #8989 the one who takes it holds it, and is told what it is',
    u.uniqueHolder(WUUTHRAD).actor === 1 && /only one Wuuthrad in the world/.test(wline));
  // The press on a chest whose list went up is refused, so Skyrim's own window stays shut.
  const sp = fs.readFileSync(path.join(__dirname, '..', 'gamemode', 'spoils.ts'), 'utf8');
  const sa = fs.readFileSync(path.join(__dirname, '..', 'gamemode', 'scripted-activators.ts'), 'utf8');
  const tp = fs.readFileSync(path.join(__dirname, '..', 'gamemode', 'teleport.ts'), 'utf8');
  yes('#8989 the spoils press answers false when the list went up', /dungeonLoot\.onChest\(actorId, refrId\)\) \{ return false; \}/.test(sp));
  yes('#8989 and onActivate refuses that press', /listed = spoils\.activate\(casterRefrId, refrId, baseDesc\);[\s\S]{0,200}if \(listed === false\) \{ return false; \}/.test(sa));
  yes('#8989 /loot reaches the loot block\'s command', /if \(word === '\/loot'\) \{[\s\S]{0,400}dungeonLoot\.command\(parts, actorId, profileId, toProfile\)/.test(tp));
  // The ledger checks what is left as it loads.
  const bad = rig(function () { return 0; }, { version: 1, entries: { [ref]: { at: 1, actor: 1, tier: 1, gold: 2, items: [], left: { gold: -1, items: [] }, cell: '371de:skyrim.esm' } } });
  bad.putActor(1, '371de:Skyrim.esm');
  bad.putChest(chest, 'TreasureChestLarge');
  yes('#8989 a saved roll whose left does not read right turns rewards off', bad.openChest(1, chest) === null);
}

// #8112: a cleared Legend's chests do not fill again. Labyrinthian is tier 5.
// dungeon-rest.ts leaves its rooms out of what opens (test-9570, test-10367).
if (block) {
  const r = rig(function () { return 0.5; });
  const LAB_ROOM = '83559:Skyrim.esm';
  let cleared = 0;
  r.box.__thornswoodLegends = { clearedAt: function (cell) { return String(cell).toLowerCase() === LAB_ROOM.toLowerCase() ? cleared : 0; } };
  const chest = 0x1201;
  r.putActor(1, LAB_ROOM);
  r.putChest(chest, 'TreasureChestLarge');
  r.putChest(chest + 1, 'TreasureChestLarge');
  yes('#8112 a Legend chest pays before the clear', !!r.onChest(1, chest));
  cleared = r.clock();
  r.advance(1000);
  yes('#8112 one nobody opened before the clear pays once after it', !!r.onChest(1, chest + 1));
  r.advance(7 * 24 * 60 * 60 * 1000);
  const given = r.given.length;
  const shut = r.onChest(1, chest + 1) || r.onChest(1, chest);
  yes('#8112 and then neither pays again, and it says why (' + r.said[r.said.length - 1] + ')',
    shut === null && r.given.length === given &&
    r.said[r.said.length - 1] === 'This chest is empty, and it will not fill again: this Legend was cleared.');
}

/*
  BY THE ROADS AND THE CITIES (Patrick, 6 Dec 2026): a listed container that
  stands outdoors pays every character once, whatever their tier 1 runs.
*/
if (block) {
  const LISTED = Object.keys(TIERS.roadside.containers);
  yes('the listed containers are forty or more, each a container of Skyrim named once, in lower case',
    LISTED.length >= 40 && LISTED.every(function (ref) { return /^[1-9a-f][0-9a-f]{0,5}:skyrim\.esm$/.test(ref); }));
  yes('and none of them is a chest a dungeon pays for', LISTED.every(function (ref) { return !rig().CHEST_ROOMS[ref]; }));
  const chest = parseInt(LISTED[0], 16), other = parseInt(LISTED[1], 16), TAMRIEL = '3c:Skyrim.esm';
  let least = Infinity;
  for (let i = 0; i < 200; i++) {
    const one = rig();
    one.putActor(1, TAMRIEL);
    one.putChest(chest, 'TreasBanditChest');
    const pile = one.onChest(1, chest);
    least = Math.min(least, pile ? pile.gold + pile.items.length : 0);
  }
  yes('one is never empty the first time (least gold and things over 200 openings: ' + least + ')', least >= 2);

  const r = rig();
  r.putActor(1, TAMRIEL); r.putActor(2, TAMRIEL);
  r.putChest(chest, 'TreasBanditChest'); r.putChest(other, 'TreasBanditChest'); r.putChest(0x1300, 'TreasBanditChest');
  yes('a container that is not listed pays nothing outdoors', r.onChest(1, 0x1300) === null);
  r.openChest(1, chest);
  const shown = r.lists(1), gold = shown.rows[0].count;
  yes('a listed one shows what it holds as a list', shown.open && shown.rows[0].id === 'g' && gold >= 2 && gold <= 5);
  r.take(1, 'g', shown.rows[0].desc);
  r.openChest(1, chest);
  yes('what is left waits for that character, and is not rolled again',
    r.lists(1).rows.length === shown.rows.length - 1 && r.lists(1).rows.every(function (row) { return row.id !== 'g'; }));
  r.onChest(1, chest);
  const paid = r.given.length;
  r.advance(400 * 24 * 60 * 60 * 1000);
  yes('once it is all taken it never pays that character again, and says so',
    r.onChest(1, chest) === null && r.given.length === paid && r.said[r.said.length - 1] === 'You have already taken what was in this.');
  yes('the next character finds their own', !!r.onChest(2, chest) && r.given.length > paid);
  yes('and the next container still pays the first', !!r.onChest(1, other));
  yes('it uses no tier 1 run', r.runsRemaining(1) === r.TIER1_RUNS && r.runsRemaining(2) === r.TIER1_RUNS);
  const e = r.ledger().entries;
  yes('the record keeps one line for each character and no emptied pile',
    Object.keys(e).sort().join() === 'roads:1,roads:2' && e['roads:1'].had.join() === LISTED.slice(0, 2).join());

  const back = rig(undefined, r.ledger());
  back.putActor(1, TAMRIEL); back.putChest(chest, 'TreasBanditChest');
  yes('a restart does not fill it again', back.runsRemaining(1) === back.TIER1_RUNS && back.onChest(1, chest) === null);
  back.openChest(1, parseInt(LISTED[2], 16));
  const gone = back.release({ actor: function (id) { return id === 1; } });
  yes('a deleted character\'s finds go with them, and nobody else\'s',
    gone.saved && gone.counts.roads === 2 && Object.keys(back.ledger().entries).join() === 'roads:2');

  const stuck = rig();
  stuck.putActor(1, TAMRIEL); stuck.putChest(chest, 'TreasBanditChest');
  stuck.refuseWrite();
  yes('a find that cannot be written down is not shown', stuck.onChest(1, chest) === null && stuck.given.length === 0);
}

// #10368: a chest that would pay you glows, for you alone, and one that would
// not is dark. Redbelly Mine's tier 1 room and its tier 2 copy.
if (block) {
  const red = TIERS.places.find((p) => p.name === 'Redbelly Mine');
  const ONE = red.cells[0], TWO = red.copies['2'].cells[red.cells[0]];
  const bossRow = ['40aaaa:Thornswood-Content.esp', '23aab:Skyrim.esm', TWO, [0, 0, 0], 1536, 45, 'animal', 'cave', 2, 12, 'x', 4, 'spider'];
  const g = rig(() => 0.5, null, [bossRow]);
  const who = (id, cell, x) => ({ id: id, cell: cell, pos: [x || 0, 0, 0] });
  const lit = (id) => (g.store(id)[g.GLOW_PROPERTY] || { refs: [] }).refs.join();
  g.putActor(1, ONE); g.putActor(2, ONE); g.putActor(3, TWO);
  g.putChest(0x3001, 'TreasureChestLarge');
  g.putChest(0x3002, 'TreasBanditChestBoss');
  g.putChest(0x3003, 'BarrelFood01');
  g.near.push(0x3001, 0x3002, 0x3003, 1, 0xff000abc);
  const at = () => [who(1, ONE), who(2, ONE), who(3, TWO)];
  g.setAi(g.idOf(bossRow[0]), { isHuman: false, isDead: false, isDisabled: false });
  g.showGlow(at());
  yes('#10368 at tier 1 the chest and the end chest glow, and scenery does not', lit(1) === '3001:Skyrim.esm,3002:Skyrim.esm');
  yes('#10368 at tier 2 the end chest stays dark while its boss stands', lit(3) === '3001:Skyrim.esm');
  g.setAi(g.idOf(bossRow[0]), { isHuman: false, isDead: true, isDisabled: false });
  g.showGlow(at());
  yes('#10368 and lights when the boss falls', lit(3) === '3001:Skyrim.esm,3002:Skyrim.esm');
  const looked = g.looks();
  g.showGlow(at());
  yes('#10368 a room\'s containers are read once', looked === 2 && g.looks() === looked);
  g.openChest(1, 0x3001);
  g.showGlow(at());
  yes('#10368 a chest that is open with goods left in it still glows, for others too',
    /^3001:/.test(lit(1)) && /^3001:/.test(lit(2)));
  g.take(1, 'all', '');
  g.showGlow(at());
  yes('#10368 and goes dark for everybody once it is emptied', lit(1) === '3002:Skyrim.esm' && lit(2) === '3002:Skyrim.esm');
  // Out of a dungeon there is nothing to light, and what was lit is put out.
  g.showGlow([who(1, '165a7:Skyrim.esm')]);
  yes('#10368 leaving the dungeon puts the glow out', lit(1) === '');
  // What the press answers is what the glow said, chest by chest.
  const same = [0x3001, 0x3002].every((id) => {
    const says = g.chestsPaying(who(2, ONE)).indexOf(id.toString(16) + ':Skyrim.esm') >= 0;
    return says === !!g.openChest(2, id);
  });
  yes('#10368 a chest glows exactly when a press opens its list', same);

  const how = g.props[g.GLOW_PROPERTY];
  yes('#10368 only its own person is sent the glow', how.isVisibleByOwner === true && how.isVisibleByNeighbors === false && !how.updateNeighbor);
  // The owner's half, run the way the front runs it.
  const played = [], stopped = [], state = {};
  let loaded = true, clock = 1e12;
  const sp = {
    // This game has a plugin in front of the content plugin, so its forms are not the server's numbers.
    Game: { getFormEx: (id) => ({ id: id }), getModByName: (f) => ({ 'Skyrim.esm': 0, 'Thornswood-Content.esp': 9 })[f] ?? 255 },
    EffectShader: { from: (f) => f.id === 0x10272e ? { play: (c, t) => played.push(c.id + ' ' + t), stop: (c) => stopped.push(c.id) } : null },
    ObjectReference: { from: (f) => ({ id: f.id, is3DLoaded: () => loaded }) },
    printConsole: (t) => { throw new Error(t); }
  };
  const tick = (refs) => { clock += 600; new Function('ctx', 'Date', how.updateOwner)({ sp: sp, state: state, value: { refs: refs } }, { now: () => clock }); };
  const seven = '7:Skyrim.esm', eight = '8:Thornswood-Content.esp', EIGHT = 0x09000008;
  tick([seven, eight]); tick([seven, eight]);
  yes('#10368 each chest is lit once, found by its plugin in this game\'s own load order', played.join() === '7 -1,' + EIGHT + ' -1' && !stopped.length);
  tick([eight]);
  yes('#10368 one that no longer pays goes dark', stopped.join() === '7');
  loaded = false; tick([eight]); loaded = true; tick([eight]);
  yes('#10368 a chest that comes back into sight is lit again', played.join() === '7 -1,' + EIGHT + ' -1,' + EIGHT + ' -1');
  tick([]);
  yes('#10368 and nothing is left lit', stopped.join() === '7,' + EIGHT);
}

{
  // A PLACE WITH PILES OF ITS OWN (#9578): White River Watch, by the designer's list.
  const place = TIERS.places.find(p => p.name === 'White River Watch');
  const own = {}, half = () => 0.5;
  Object.keys(place.loot).forEach(function (t) { own[t] = t === '1' ? place.cells[0] : place.copies[t].cells[place.cells[0]]; });
  const g = rig(Math.random);
  const lists = g.roomLoot;
  const spans = { 1: [[3, 7], [6, 10], [1, 5], 2], 2: [[6, 10], [11, 20], [4, 9], 4], 3: [[6, 12], [15, 35], [6, 10], 5] };
  const within = (n, s) => n >= s[0] && n <= s[1];
  Object.keys(spans).forEach(function (t) {
    const list = lists(own[t]), want = spans[t];
    let chests = true, ends = true, bodies = true;
    for (let i = 0; i < 300; i++) {
      const chest = g.rollPile(+t, 'chest', Math.random, 'bandit', list), end = g.rollPile(+t, 'end', Math.random, 'bandit', list);
      const body = g.rollDrop('', +t, Math.random, list);
      chests = chests && within(chest.gold, want[0]);
      ends = ends && within(end.gold, want[1]) && !end.items.some(it => it.rank || it.exclusive) &&
        list.gear.every(l => end.items.some(it => l.some(r => r.desc === it.desc)));
      bodies = bodies && within(body.gold, want[2]) && body.items.length === want[3] - 1 &&
        new Set(body.items.map(it => it.desc)).size === body.items.length;
    }
    yes('#9578 tier ' + t + ': a chest holds ' + want[0].join(' to ') + ' gold', chests);
    yes('#9578 tier ' + t + ': the end chest holds ' + want[1].join(' to ') + ' gold, a weapon and a piece of armor, and no rare piece', ends);
    yes('#9578 tier ' + t + ': a body holds ' + want[3] + ' things, ' + want[2].join(' to ') + ' gold one of them', bodies);
  });
  yes('#9578 a wolf there still carries what a beast does', !g.rollDrop('beast', 1, half, lists(own[1])).items.some(it => /studded/.test(it.name)));
  // Bloated Man's Grotto (#9579): half of what a chest holds is hunting goods,
  // a rare piece by its chance, and each kind of body its own.
  const grotto = TIERS.places.find(p => p.name === "Bloated Man's Grotto");
  const hunt = t => lists(t === 2 ? grotto.cells[0] : grotto.copies[t].cells[grotto.cells[0]]);
  const all = (n, roll) => Array.from({ length: n }, roll);
  const share = (rolls, test) => rolls.filter(r => r.items.some(test)).length / rolls.length;
  const silver = it => /^silver (great)?sword$/.test(it.name);
  const ends2 = all(4000, () => g.rollPile(2, 'end', Math.random, 'den', hunt(2)));
  yes('#9579 tier 2: 5 in 100 end chests hold a silver weapon', Math.abs(share(ends2, silver) - 0.05) < 0.02);
  const ends4 = all(2000, () => g.rollPile(4, 'end', Math.random, 'den', hunt(4)));
  yes('#9579 tier 4: every end chest holds a silver weapon and 70 to 150 gold', share(ends4, silver) === 1 && ends4.every(r => within(r.gold, [70, 150])));
  const tomes = share(ends4, it => !!it.rank);
  yes('#9579 tier 4: a spell tome is a third of the 33 in 100 rare pieces', tomes > 0.07 && tomes < 0.15);
  const common = new Set(hunt(3).common.map(it => it.desc));
  yes('#9579 half of what a chest holds or more is hunting goods',
      share(all(2000, () => ({ items: g.rollPile(3, 'chest', Math.random, 'den', hunt(3)).items })), it => common.has(it.desc)) > 0.85);
  yes('#9579 an urn holds none of them', !all(500, () => g.rollPile(3, 'urn', Math.random, 'den', hunt(3))).some(r => r.items.some(it => /pelt|leather/.test(it.name))));
  yes('#9579 a spriggan carries sap, and a werewolf hunting gear',
      g.rollDrop('spriggan', 3, half, hunt(3)).items[0].name === 'spriggan sap' && hunt(4).bodies.beast.some(it => it.desc === g.rollDrop('beast', 4, half, hunt(4)).items[0].desc));
  yes('#9579 no person\'s heart or flesh is among its loot (Patrick, 22 Dec 2026, #9760)', !/heart|flesh/i.test(JSON.stringify(grotto.loot)));
  yes('#9578 a place with no list pays its tier', !lists('371dd:Skyrim.esm') && g.rollPile(1, 'chest', () => 0.999, 'barrow').gold === 5);
}

// ONE SHOT, 27 Dec 2026, deleted in the next release with dropOldClocks: the
// record from when a chest filled again after some minutes.
if (block) {
  const NOW = rig().clock(), MIN = 60000, chest = { actor: 1, tier: 1, gold: 2, items: [], left: { gold: 1, items: [] } };
  const old = rig(function () { return 0; }, { version: 1, entries: {
    '1000:Skyrim.esm': Object.assign({ at: NOW - 40 * 24 * 60 * MIN }, chest),
    '1001:Skyrim.esm': Object.assign({ at: NOW - MIN, takers: [1], cell: '371de:skyrim.esm' }, chest),
    'runs:1': { kind: 'runs', actor: 1, runs: [
      { place: '1382e:skyrim.esm', at: NOW - 90 * MIN, last: NOW - 60 * MIN, chests: [] },
      { place: '371de:skyrim.esm', at: NOW - 20 * MIN, last: NOW - 10 * MIN, chests: ['1001:Skyrim.esm'] }] } } });
  const e = old.ledger().entries;
  yes('a chest that paid before its record said its room is free to pay', !e['1000:Skyrim.esm']);
  yes('one that says its room stays as it was', e['1001:Skyrim.esm'].left.gold === 1 && e['1001:Skyrim.esm'].takers === undefined);
  yes('a run that last paid over half an hour ago is over and still counts, and one inside it goes on',
    e['runs:1'].runs.length === 2 && e['runs:1'].runs[0].over === true && e['runs:1'].runs[1].over === false &&
    e['runs:1'].runs.every(function (run) { return run.chests === undefined && run.last === undefined; }));
  yes('and the rewards run', old.runsRemaining(1) === old.TIER1_RUNS - 2);
}

// THE OLD PLANS (Patrick, 27 Dec 2026): one tier 4 end chest in five and every
// tier 5 one holds the plan for a piece nobody makes without it.
if (block) {
  const api = rig().api || rig();
  const plans = {};
  PLANS.pieces.forEach(function (p) { plans[p.plan] = p; });
  const held = function (t, kind, theme) {
    return api.rollPile(t, kind, Math.random, theme).items.filter(function (it) { return plans[it.desc]; });
  };
  const count = function (t, kind, theme, n) {
    let had = 0;
    for (let i = 0; i < n; i++) if (held(t, kind, theme).length === 1) had++;
    return had;
  };
  const four = count(4, 'end', 'barrow', 2000);
  yes('one tier 4 end chest in five holds a plan (' + four + ' of 2000)', four > 340 && four < 460);
  yes('every tier 5 end chest holds one plan', count(5, 'end', 'barrow', 300) === 300 && count(5, 'end', 'general', 300) === 300);
  yes('no end chest below tier 4 holds one', [1, 2, 3].every(function (t) { return count(t, 'end', 'barrow', 500) === 0; }));
  yes('no ordinary chest or urn holds one', ['chest', 'urn'].every(function (k) { return count(5, k, 'barrow', 500) === 0; }));
  const seen = {};
  ['barrow', 'dwemer', 'bandit'].forEach(function (theme) {
    seen[theme] = {};
    for (let i = 0; i < 1500; i++) seen[theme][plans[held(5, 'end', theme)[0].desc].key] = 1;
  });
  yes('a barrow holds the plans of the Nord Hero pieces and no other place does',
    seen.barrow.NordHeroSword && seen.barrow.NordHeroBow && !seen.dwemer.NordHeroSword && !seen.bandit.NordHeroSword);
  yes('a Dwemer ruin holds the crossbow\'s and no other place does',
    seen.dwemer.EnhancedDwarvenCrossbow && !seen.barrow.EnhancedDwarvenCrossbow && !seen.bandit.EnhancedDwarvenCrossbow);
  yes('the plans of no one place lie in every kind', Object.keys(seen).every(function (t) {
    return PLANS.pieces.filter(function (p) { return !p.themes; }).every(function (p) { return seen[t][p.key]; }); }));
  yes('a plan says what it is for', held(5, 'end', 'barrow').every(function (it) { return /^old plan for (an? )?[A-Z]/.test(it.name); }));
}

console.log(pass + ' passed, ' + fail + ' failed');
if (fail) process.exitCode = 1;
