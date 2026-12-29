// Write-CutItems.js
//
// Builds docs/systems/cut-items.md and game/data/cut-items.json from the
// recipe table. It does not edit recipes.json. The markdown is the plan for
// what leaves the open craft book. The json is the same list, one row per
// reference, so a row can be put back for an event without hunting the plugin.
//
// A TABLE THAT IS ALREADY CUT (issue #1714). The rules below sorted the table
// once, before anything was cut (#1391), and wrote 3342 references. Since #1622
// Build-RecipeTable.ps1 reads cut-items.json and writes a table that is already
// cut: a cut row nobody owned is in the refused map, and the rows kept after the
// first pass have owners (the smelt and leather rows, #1400; the kits, #1384;
// the poles and the trap, #1379). The rules read that table wrongly. Measured
// on 5 October: 231 cut rows dropped out of the list because they are refused
// now, and 20 kept rows were cut because they are owned now, so a recipe build
// after this would have put 231 rows back in the open book and taken 20 out.
// So on a table that is already cut this starts from the cut file it has and
// writes both files from that list. The rules run only on a table with nothing
// cut, and that table only exists before the first cut.
//
//   node scripts/dev/Write-CutItems.js
const fs = require('fs');
const path = require('path');
const { layout } = require('./DocSections.js');

const ROOT = path.join(__dirname, '..', '..');
const recipes = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', 'recipes.json'), 'utf8'));
const CUT_JSON = path.join(ROOT, 'game', 'data', 'cut-items.json');
const cutFile = fs.existsSync(CUT_JSON) ? JSON.parse(fs.readFileSync(CUT_JSON, 'utf8')) : null;
// Every row the rules left out of the cut file, so a row a plugin adds later
// is told from one already decided (#4087). Its own file, because
// merchant-role-tables.json pins cut-items.json's bytes and reads nothing here.
const KEPT_JSON = path.join(ROOT, 'game', 'data', 'cut-kept.json');
const keptFile = fs.existsSync(KEPT_JSON) ? JSON.parse(fs.readFileSync(KEPT_JSON, 'utf8')) : null;

// Cut means the recipe build has applied a cut file to it: an owned row marked
// out of the open book or onto a roll, or a refused row the cut file names.
function tableIsCut() {
  const ids = {};
  ((cutFile && cutFile.items) || []).forEach(function (item) { ids[item.id] = true; });
  const owned = recipes.recipes || {};
  for (const id in owned) {
    if (owned[id].book === 'cut' || owned[id].roll) { return true; }
  }
  for (const id in (recipes.refused || {})) {
    if (ids[id]) { return true; }
  }
  return false;
}
const ALREADY_CUT = tableIsCut();
if (ALREADY_CUT && !cutFile) {
  console.log('STOP. game/data/recipes.json is already cut and there is no game/data/cut-items.json to start from.');
  console.log('The rules cannot sort a table that is already cut, so nothing was written.');
  process.exitCode = 1;
  return;
}

function clean(s) {
  return String(s == null ? '' : s)
    .replace(/\u2014/g, ',')
    .replace(/\u2013/g, '-')
    .replace(/\|/g, '/')
    .replace(/\r?\n/g, ' ')
    .trim();
}

// The College's book, by the spell record each name is (SPELL_IDS, which
// scripts/dev/Build-SpellTable.ps1 writes earlier in the chain). A staff stays
// when the spell its recipe asks the maker to know is one of these. Until the
// Odin spells went into the book (Patrick's page, 20 December 2026) this was a
// hand list of thirteen names held to the spell's editor id, so a staff whose
// spell Odin gave an editor id of its own (Staff of Fireballs asks for
// ODN_Des_Fire3_Spell_Fireball, which is Skyrim's Fireball) was cut as off the
// book while its spell was in it.
const bookByDesc = {};
(function () {
  const ids = require(path.join(ROOT, 'scripts', 'dev', 'GamemodeTables.js')).read('SPELL_IDS');
  Object.keys(ids).forEach(function (name) { bookByDesc[ids[name]] = name; });
})();

function spellNeed(row) {
  const needs = row.needs || [];
  for (let i = 0; i < needs.length; i++) {
    if (needs[i].ofType === 'SPEL') { return needs[i]; }
  }
  return null;
}

function spellEditor(row) {
  const need = spellNeed(row);
  return need ? clean(need.of) : '';
}

function inBook(row) {
  const need = spellNeed(row);
  return need && need.ofDesc ? (bookByDesc[need.ofDesc] || '') : '';
}

const ARMOR_KEEP = new Set([
  'Iron Armor', 'Iron Boots', 'Iron Gauntlets', 'Iron Helmet', 'Iron Shield',
  'Hide Armor', 'Hide Boots', 'Hide Bracers', 'Hide Helmet', 'Hide Shield',
  'Leather Armor', 'Leather Boots', 'Leather Bracers', 'Leather Helmet',
  'Steel Armor', 'Steel Helmet', 'Steel Shield', 'Steel Imperial Gauntlets', 'Steel Shin Boots',
  'Steel Plate Armor', 'Steel Plate Boots', 'Steel Plate Gauntlets', 'Steel Plate Helmet',
  'Elven Armor', 'Elven Boots', 'Elven Gauntlets', 'Elven Helmet', 'Elven Shield',
  'Glass Armor', 'Glass Boots', 'Glass Gauntlets', 'Glass Helmet', 'Glass Shield',
  'Ebony Armor', 'Ebony Boots', 'Ebony Gauntlets', 'Ebony Helmet', 'Ebony Shield',
  'Orcish Armor', 'Orcish Boots', 'Orcish Gauntlets', 'Orcish Helmet', 'Orcish Shield',
  'Dwarven Armor', 'Dwarven Boots', 'Dwarven Gauntlets', 'Dwarven Helmet', 'Dwarven Shield',
  'Nordic Carved Armor', 'Nordic Carved Boots', 'Nordic Carved Gauntlets', 'Nordic Carved Helmet', 'Nordic Shield',
  'Stalhrim Armor', 'Stalhrim Boots', 'Stalhrim Gauntlets', 'Stalhrim Helmet',
  'Stalhrim Light Armor', 'Stalhrim Light Boots', 'Stalhrim Light Bracers', 'Stalhrim Light Helmet', 'Stalhrim Shield',
  'Ancient Nord Armor', 'Ancient Nord Boots', 'Ancient Nord Gauntlets', 'Ancient Nord Helmet',
  'Bonemold Armor', 'Bonemold Helmet', 'Bonemold Gauntlets', 'Bonemold Boots', 'Bonemold Shield',
  'Chitin Armor', 'Chitin Boots', 'Chitin Bracers', 'Chitin Helmet', 'Chitin Shield',
  'Chitin Heavy Armor', 'Chitin Heavy Boots', 'Chitin Heavy Gauntlets', 'Chitin Heavy Helmet',
  'Falmer Armor', 'Falmer Boots', 'Falmer Gauntlets', 'Falmer Helmet', 'Falmer Shield',
  'Falmer Heavy Armor', 'Falmer Heavy Boots', 'Falmer Heavy Gauntlets', 'Falmer Heavy Helm',
  'Scaled Armor', 'Scaled Helmet', 'Scaled Bracers', 'Scaled Boots',
  // Put back for the Skyrim Army's deserters, who wear it (#9578): what a dungeon hands out, a smith can make.
  'Studded Armor',
  'Fur Armor', 'Fur Boots', 'Fur Bracers', 'Fur Helmet',
  'Wolf Armor', 'Wolf Boots', 'Wolf Gauntlets', 'Wolf Helmet', 'Wolf Shield',
  'Banded Iron Armor', 'Banded Iron Shield'
]);

const EMBASSY_KEEP = new Set([
  'Imperial Light Armor', 'Imperial Light Boots', 'Imperial Light Bracers', 'Imperial Light Helmet', 'Imperial Light Shield',
  'Imperial Soldier\'s Armor', 'Imperial Boots', 'Imperial Bracers', 'Imperial Helmet', 'Imperial Heavy Shield'
]);

const RIEKLING_KEEP = new Set([
  'Riekling Fur Armour', 'Riekling Fur Boots', 'Riekling Fur Gauntlets', 'Riekling Fur Cloak', 'Riekling Horned Helmet',
  'Riekling Chief Fur Iron Armour', 'Riekling Chief Helmet',
  'Riekling Spear', 'Riekling Bone Club',
  // A riekling's plain clothes, put back by Patrick on 12 October 2026 (#614):
  // a new riekling starts in them, and a riekling tailor makes them.
  'Riekling Belted Tunic', 'Riekling Footwraps'
]);

const ARROW_KEEP = new Set([
  'Iron Arrow', 'Steel Arrow', 'Dwarven Arrow', 'Elven Arrow', 'Orcish Arrow',
  'Glass Arrow', 'Ebony Arrow', 'Nordic Arrow', 'Stalhrim Arrow', 'Falmer Arrow',
  'Steel Bolt', 'Dwarven Bolt', 'Crossbow', 'Dwarven Crossbow'
]);

const WEAPON_METALS = [
  'Skyforge Steel', 'Ancient Nord', 'Nordic', 'Stalhrim', 'Dwarven', 'Orcish',
  'Elven', 'Ebony', 'Glass', 'Steel', 'Iron', 'Silver', 'Falmer'
];
const WEAPON_TYPE = {
  'Swords': 'Sword',
  'Greatswords': 'Greatsword',
  'Daggers': 'Dagger',
  'War axes': 'War Axe',
  'Battleaxes': 'Battleaxe',
  'Maces': 'Mace',
  'Warhammers': 'Warhammer',
  'Bows': 'Bow'
};

// The bench the Mage writes spell tomes at (#4672), and nothing else.
const WRITING_DESK = 'ThornswoodCraftingWritingDesk';

function isDragon(name) {
  const n = name.toLowerCase();
  return n.indexOf('dragonbone') !== -1 || n.indexOf('dragon bone') !== -1 ||
    n.indexOf('dragonscale') !== -1 || n.indexOf('dragon scale') !== -1 ||
    n.indexOf('dragonplate') !== -1 || n.indexOf('dragon plate') !== -1 ||
    n.indexOf('dragonsteel') !== -1 || n.indexOf('dragon steel') !== -1 ||
    n.indexOf('dragonhide') !== -1 || n.indexOf('dragon hide') !== -1 ||
    n.indexOf('alduin') !== -1 || n.indexOf('dragon armor') !== -1 ||
    n.indexOf('dragon armour') !== -1;
}

function isDaedra(name) {
  const n = name.toLowerCase();
  return n.indexOf('daedric') !== -1 || n.indexOf('daedra') !== -1 ||
    n.indexOf('aether') !== -1 || n.indexOf('boethiah') !== -1 ||
    n.indexOf('mehrunes') !== -1 || n.indexOf('azura') !== -1 ||
    n.indexOf('molag') !== -1 || n.indexOf('vaermina') !== -1 ||
    n.indexOf('nocturnal') !== -1 || n.indexOf('clavicus') !== -1 ||
    n.indexOf('sheogorath') !== -1 || n.indexOf('sanguine') !== -1 ||
    n.indexOf('namira') !== -1 || n.indexOf('meridia') !== -1 ||
    n.indexOf('peryite') !== -1 || n.indexOf('hircine') !== -1 ||
    n.indexOf('mephala') !== -1 || n.indexOf('malacath') !== -1 ||
    n.indexOf('hermaeus') !== -1;
}

function isThalmor(name) {
  const n = name.toLowerCase();
  return n.indexOf('thalmor') !== -1 || n.indexOf('justiciar') !== -1;
}

function isImperial(name) {
  return name.indexOf('Imperial') !== -1 || name.indexOf('Penitus') !== -1;
}

function isRiekling(name) {
  return name.toLowerCase().indexOf('riekling') !== -1;
}

function isCloak(name) {
  const n = name.toLowerCase();
  return n.indexOf('cloak') !== -1 || n.indexOf('cape') !== -1;
}

const CULTURE_KEEP = new Set([
  'Bosmer Cuirass', 'Bosmer Boots', 'Bosmer Bracers', 'Bosmer Helmet',
  'Stormcloak Cuirass', 'Stormcloak Helmet',
  'Forsworn Armor', 'Forsworn Boots', 'Forsworn Gauntlets', 'Forsworn Headdress',
  'Forsworn Sword', 'Forsworn Axe',
  'Dawnguard Armor', 'Dawnguard Boots', 'Dawnguard Gauntlets', 'Dawnguard Full Helmet', 'Dawnguard Shield',
  'Dawnguard Heavy Armor', 'Dawnguard Heavy Boots', 'Dawnguard Heavy Gauntlets',
  'Tribunal Heavy Robe Black', 'Tribunal Heavy Hood Black', 'Tribunal Heavy Gloves Black', 'Tribunal Heavy Boots Black',
  'Tribunal Light Robe Black', 'Tribunal Light Hood Black', 'Tribunal Light Gloves Black', 'Tribunal Light Boots Black',
  'Wolf Sword'
]);

// The fishing poles here are Thornswood-Content.esp's own (#1379). Until
// 5 October this named the fishing mod's three instead, which the first pass
// kept before ours existed; they are in CUT_SINCE below.
const GOODS_KEEP = new Set([
  'Woodcutter\'s Axe', 'Shovel', 'Pickaxe', 'Tool Handle',
  'Crude Fishing Pole', 'Fine Fishing Pole', 'Master Fishing Pole', 'Fish Trap',
  'Drum', 'Flute', 'Lute', 'Key', 'Key Mold'
]);

// CUT SINCE THE FIRST PASS. A row cut by a decision taken after the rules
// sorted the table, by its recipe id, with the reason the cut file gives it.
// On a table that is already cut the rules do not run (see the top), so this
// is where a later cut is written: each one not yet in the cut file is added
// to it. On a table with nothing cut these are cut before the rules run.
const MOD_POLE = 'The fishing mod\'s pole. The fisher page plans Thornswood-Content.esp\'s three poles ' +
  'and says the fishing mod\'s rows are not the plan; only ours fish (TOOLS in the gamemode). ' +
  'Not found and not made (issue #1766).';
// The Ancient Nord burial set is found in the barrows and never made
// (Patrick, 26 October 2026, on #4676: it stays dungeon only, and is exempt
// from everything having a recipe). Its weapons and amulet have no recipe;
// the first pass kept its four Skyforge pieces as the set's one recipe each.
const BURIAL_SET = 'The Ancient Nord burial set, found in the barrows and never made (Patrick, 26 October 2026, ' +
  'issue #4676). Not made. The reference stays here so it can come back for an event.';
// Two inputs nobody here has, and so no recipe that asks for them is made
// (Patrick, 22 December 2026, A on q-9760-missing-ingredients, issue #9760):
// no person's heart is taken, and no dragon is in the world to give scales
// (dragons are cut, above). The rows came back with their plugins (#9569),
// and nothing makes either input.
const HUMAN_HEART = 'Asks for a Human Heart, and no person\'s heart is taken here (Patrick, 22 December 2026, ' +
  'issue #9760). Not found and not made. The reference stays here so it can come back for an event.';
const DRAGON_SCALES = 'Asks for Dragon Scales, and no dragon is in the world to give them (Patrick, 22 December 2026, ' +
  'issue #9760). Not found and not made. The reference stays here so it can come back for an event.';
// The free Creation Club fishing plugin came into the load order on 22 December
// 2026 (#9874) with its own recipes. Our three poles are the ones that fish
// (Patrick, 21 December 2026, on the fishing cards: its rods stay out), and a
// dish is made only of a fish or a meat somebody can come by.
const FISH_ESM = ':ccBGSSSE001-Fish.esm';
const PLUGIN_ROD = 'The fishing plugin\'s rod. Only Thornswood-Content.esp\'s three poles fish, and the ' +
  'plugin\'s rods stay out (Patrick, 21 December 2026, issue #9809). Not found and not made.';
// What each cut dish asks for that nothing here gives: no spot, no water and
// no animal. A dish comes back when its fish gets a source.
const PLUGIN_DISHES = {
  'Vampire Fish': ['8a7', 'f86'],
  'Pogfish': ['8a8', 'f87'],
  'Glass Catfish': ['8b8', 'f90'],
  'Scorpion Fish': ['8b3', 'f83'],
  'Arctic Grayling': ['8ad', 'f7e'],
  'Pygmy Sunfish': ['8bb', 'f8c'],
  'Angler Larvae': ['8bc', 'f7c'],
  'Lyretail Anthias': ['8ba', 'f8d'],
  'Slaughterfish': ['f26', 'f89'],
  'Crab Meat': ['f01', 'f03', 'f05', 'f0d', 'f0e', 'f0f', 'f79', 'f7a', 'f7b']
};
const CUT_SINCE = {
  '21479:Hothtrooper44_ArmorCompilation.esp': HUMAN_HEART,
  '2147d:Hothtrooper44_ArmorCompilation.esp': HUMAN_HEART,
  '272fc:Immersive Weapons.esp': HUMAN_HEART,
  '272fd:Immersive Weapons.esp': HUMAN_HEART,
  '478d2:Immersive Weapons.esp': HUMAN_HEART,
  '23914:Hothtrooper44_ArmorCompilation.esp': DRAGON_SCALES,
  '23916:Hothtrooper44_ArmorCompilation.esp': DRAGON_SCALES,
  '23917:Hothtrooper44_ArmorCompilation.esp': DRAGON_SCALES,
  '1f24f:FishingInSkyrim.esp': MOD_POLE,
  '2180d:FishingInSkyrim.esp': MOD_POLE,
  '1f252:FishingInSkyrim.esp': MOD_POLE + ' It also asked for dragon bone, which is cut.',
  'f46cc:Skyrim.esm': BURIAL_SET,
  'f46cd:Skyrim.esm': BURIAL_SET,
  'f46cf:Skyrim.esm': BURIAL_SET,
  'f46d0:Skyrim.esm': BURIAL_SET
};
['e94', 'e95', 'e96', 'ae5'].forEach(function (id) { CUT_SINCE[id + FISH_ESM] = PLUGIN_ROD; });
Object.keys(PLUGIN_DISHES).forEach(function (what) {
  PLUGIN_DISHES[what].forEach(function (id) {
    CUT_SINCE[id + FISH_ESM] = 'The fishing plugin\'s dish of ' + what + ', which nothing here gives: no fishing spot, ' +
      'no water and no animal (issue #9902). Not made until something does.';
  });
});

// The plugin gives each cooked fish two recipes with the same fish and salt,
// one for the cooking pot and one for a campfire, and both are at our cooking
// pot (#9902). The campfire's is the second row of the same dish.
const PLUGIN_CAMPFIRE = 'The fishing plugin\'s campfire recipe of a fish its cooking pot recipe makes from the ' +
  'same things. Both are at the cooking pot here, so the dish is there once (issue #9902).';
['f7d', 'f7f', 'f80', 'f81', 'f82', 'f84', 'f88', 'f8a', 'f8b', 'f8e', 'f8f', 'f91', 'f92', 'f93', 'f94'].forEach(function (id) {
  CUT_SINCE[id + FISH_ESM] = PLUGIN_CAMPFIRE;
});

// PLUGINS ADDED FOR WHAT THEY ADD (#9569, #9203). The first pass thinned the
// book to one piece per material and type, so it cut the shapes and suits
// these plugins are in the collection for. Patrick, 20 December 2026, on the
// collection review: Immersive Weapons "we want all of these", Immersive
// Armors and More Craftable Equipment open their switched-off pieces at
// ranks, and Common Clothes' armour comes back with its clothes. The rules
// named here, by the reason each wrote, do not run on these plugins' rows.
// The rules about what cannot be had here (a temper, a recipe that asks for
// something this file cuts, dragon, Daedric, Thalmor, Empire) still do: a row
// put back is sorted by those as a new row is, below. On a table that is
// already cut each row these took is taken out of the file and sorted again.
const THINNING_SUIT = 'Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made.';
const THINNING_AMMO = 'Extra ammunition or an extra crossbow. Plain arrows, plain bolts, and one crossbow per metal stay.';
const ADDED_FOR_WHAT_THEY_ADD = {
  'Immersive Weapons.esp': [THINNING_SUIT, THINNING_AMMO],
  'Hothtrooper44_ArmorCompilation.esp': [THINNING_SUIT],
  'MoreCraftableEquipment.esp': [THINNING_SUIT],
  'CommonClothes.esp': [THINNING_SUIT]
};
// What stays cut of those plugins by name, with its reason (Patrick, 20
// December 2026, B on q-craftmods-iw-which: all of Immersive Weapons but
// these three, whose names do not fit Thornswood's Skyrim).
const NAME_DOES_NOT_FIT = 'A name that does not fit here, left out when the rest of its plugin was put back ' +
  '(Patrick, 20 December 2026, issue #9569). Not found and not made.';
const STAYS_CUT_BY_NAME = {
  'Immersive Weapons.esp': ['Dremora Halberd', 'Nightingale Bow', 'Wabba Jaxe']
};
function pluginOf(id) {
  return String(id).slice(String(id).indexOf(':') + 1);
}
function thinningSpares(row, id, why) {
  const reasons = ADDED_FOR_WHAT_THEY_ADD[pluginOf(id)];
  return !!reasons && reasons.indexOf(why) !== -1;
}
function cutByName(id, name) {
  const names = STAYS_CUT_BY_NAME[pluginOf(id)];
  return !!names && names.indexOf(name) !== -1;
}

function plainWeapon(name, family) {
  const type = WEAPON_TYPE[family];
  if (!type) { return false; }
  for (let i = 0; i < WEAPON_METALS.length; i++) {
    if (name === WEAPON_METALS[i] + ' ' + type) { return true; }
  }
  return false;
}

// On a table that is already cut the rules have nothing to read: see the top.
const owned = [];
if (!ALREADY_CUT) {
  Object.keys(recipes.recipes).forEach(function (id) {
    const row = recipes.recipes[id];
    row._id = id;
    owned.push(row);
  });
}

const cuts = [];
const kept = [];
const seen = {};

function record(row, disposition, why) {
  if (seen[row._id]) { return; }
  if (disposition === 'cut' && thinningSpares(row, row._id, why)) {
    if (cutByName(row._id, row.name || '')) {
      why = NAME_DOES_NOT_FIT;
    } else {
      disposition = 'keep';
      why = 'Its plugin is added for what it adds, so the one-piece-per-type rules do not thin it (issue #9569).';
    }
  }
  seen[row._id] = true;
  const item = {
    id: row._id,
    name: clean(row.name || row.editorId || ''),
    plugin: clean(row.plugin || ''),
    half: clean(row.half || ''),
    owner: clean(row.owner || ''),
    family: clean(row.family || ''),
    rank: clean(row.rank || ''),
    fires: row.fires === false ? false : true,
    disposition: disposition,
    why: why
  };
  if (disposition === 'keep') { kept.push(item); }
  else { cuts.push(item); }
}

owned.forEach(function (row) {
  if (CUT_SINCE[row._id]) { record(row, 'cut', CUT_SINCE[row._id]); }
});

owned.forEach(function (row) {
  if (row.fires === false) {
    const bench = String(row.benchName || '');
    if (bench.indexOf('SharpeningWheel') !== -1 || bench.indexOf('ArmorTable') !== -1) {
      record(row, 'cut', 'Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event.');
    }
    return;
  }
  const name = row.name || '';

  if (isThalmor(name)) {
    record(row, 'thalmor', 'Thalmor or Justiciar. Not found in the world. Only someone on the remnant roll may craft it.');
    return;
  }
  if (isRiekling(name)) {
    if (RIEKLING_KEEP.has(name)) {
      record(row, 'keep', 'Riekling set that stays: race locked, and a company ware.');
    } else {
      record(row, 'cut', 'Extra Riekling copy of someone else\'s gear, or a spare piece. Not found and not made.');
    }
    return;
  }
  if (isDragon(name) || isDaedra(name)) {
    record(row, 'cut', 'Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event.');
    return;
  }
  if (isImperial(name)) {
    if (EMBASSY_KEEP.has(name) || name.indexOf('Penitus') !== -1 || isCloak(name)) {
      record(row, 'embassy', 'Empire gear. Not found in Skyrim. Only the embassy roll may craft it.');
    } else {
      record(row, 'cut', 'Extra Imperial shape beyond one heavy set and one light set. Not found and not made.');
    }
    return;
  }
  if (row.half === 'Bladebinder') {
    const spell = spellEditor(row);
    const book = inBook(row);
    if (book) {
      record(row, 'keep', 'Staff whose spell is in the college book: ' + book + '.');
    } else {
      record(row, 'cut', 'Staff whose spell is not in the college book' + (spell ? ' (' + spell + ')' : '') + '. Not found and not made.');
    }
    return;
  }
  if (isCloak(name)) {
    record(row, 'keep', 'Cloak or cape. They stay craftable. A second plugin row of the same name is dropped below.');
    return;
  }
  if (ARMOR_KEEP.has(name) || CULTURE_KEEP.has(name) || plainWeapon(name, row.family) || ARROW_KEEP.has(name)) {
    record(row, 'keep', 'The one piece kept for this material, culture, or type.');
    return;
  }
  if (row.family === 'Arrows and bolts' || name === 'Crossbow' || name.indexOf('Bolt') !== -1 && row.half === 'Woodwright') {
    record(row, 'cut', 'Extra ammunition or an extra crossbow. Plain arrows, plain bolts, and one crossbow per metal stay.');
    return;
  }
  if (row.owner === 'Cook') {
    record(row, 'cook', 'Cook row, sorted into keep or duplicate below.');
    return;
  }
  if (row.half === 'Joiner' || GOODS_KEEP.has(name)) {
    record(row, 'keep', 'Furniture, a tool or its handle, a fishing pole, or an instrument. The job stays.');
    return;
  }
  if (row.owner === 'Tailor') {
    record(row, 'keep', 'Clothing, a robe, or a tailor good. The tailor book stays. Extra armour is a smith row, not this one.');
    return;
  }
  if (row.owner === 'Smith' || row.owner === 'Carpenter' || row.owner === 'Enchanter') {
    record(row, 'cut', 'Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made.');
    return;
  }
  record(row, 'keep', 'Not covered by a cut rule.');
});

// Cook: one row per dish name. Prefer the row that makes 1.
const cookRows = [];
cuts.forEach(function (item) {
  if (item.disposition !== 'cook') { return; }
  cookRows.push(item);
});
const cookByName = {};
cookRows.forEach(function (item) {
  const row = recipes.recipes[item.id];
  if (!cookByName[item.name]) { cookByName[item.name] = []; }
  cookByName[item.name].push(row);
});
Object.keys(cookByName).forEach(function (name) {
  const rows = cookByName[name];
  rows.sort(function (a, b) {
    const am = a.makes || 1;
    const bm = b.makes || 1;
    if (am !== bm) { return am - bm; }
    return a._id < b._id ? -1 : 1;
  });
  rows.forEach(function (row, index) {
    const item = cuts.filter(function (c) { return c.id === row._id; })[0];
    if (index === 0) {
      item.disposition = 'keep';
      item.why = 'The one row kept for this dish.';
      kept.push(item);
    } else {
      item.disposition = 'cut';
      item.why = 'Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back.';
    }
  });
});

function dedupeScore(item) {
  const id = item.id || '';
  if (id.indexOf('MoreCraftableEquipment_CloaksandCapes') !== -1) { return 2; }
  if (id.indexOf('Cloaks&Capes.esp') !== -1) { return 0; }
  if (id.indexOf('Skyrim.esm') !== -1) { return 0; }
  return 1;
}

function shouldDedupe(item) {
  if (item.disposition !== 'keep') { return false; }
  if (isCloak(item.name)) { return true; }
  if (ARMOR_KEEP.has(item.name) || CULTURE_KEEP.has(item.name) || ARROW_KEEP.has(item.name)) { return true; }
  return false;
}

const dupeGroups = {};
kept.forEach(function (item) {
  if (!shouldDedupe(item)) { return; }
  if (!dupeGroups[item.name]) { dupeGroups[item.name] = []; }
  dupeGroups[item.name].push(item);
});
Object.keys(dupeGroups).forEach(function (name) {
  const rows = dupeGroups[name];
  if (rows.length < 2) { return; }
  rows.sort(function (a, b) {
    const as = dedupeScore(a);
    const bs = dedupeScore(b);
    if (as !== bs) { return as - bs; }
    return a.id < b.id ? -1 : 1;
  });
  rows.forEach(function (item, index) {
    if (index === 0) { return; }
    item.disposition = 'cut';
    item.why = 'Duplicate row of ' + name + '. One row stays. This reference is here if the second copy is wanted back.';
    cuts.push(item);
  });
});

// Unowned ingots and leather: one row per name, dragon and daedra cut entirely.
const unowned = [];
if (!ALREADY_CUT) {
  Object.keys(recipes.unowned || {}).forEach(function (id) {
    const row = recipes.unowned[id];
    row._id = id;
    unowned.push(row);
  });
}

function isSmelt(name) {
  if (!name) { return false; }
  if (name.indexOf('Ingot') !== -1) { return true; }
  if (name === 'Refined Malachite' || name === 'Refined Moonstone') { return true; }
  if (name === 'Leather' || name === 'Leather Strips') { return true; }
  if (name === 'Dragon Bone' || name === 'Dragon Scales') { return true; }
  return false;
}

const smeltByName = {};
unowned.forEach(function (row) {
  const name = row.name || '';
  if (!isSmelt(name)) { return; }
  if (!smeltByName[name]) { smeltByName[name] = []; }
  smeltByName[name].push(row);
});
Object.keys(smeltByName).forEach(function (name) {
  const rows = smeltByName[name];
  if (isDragon(name) || isDaedra(name)) {
    rows.forEach(function (row) {
      record(row, 'cut', 'Dragon or Daedric material. Not smelted. Not found and not made.');
    });
    return;
  }
  rows.sort(function (a, b) {
    const as = (a._id || '').indexOf('Skyrim.esm') !== -1 ? 0 : 1;
    const bs = (b._id || '').indexOf('Skyrim.esm') !== -1 ? 0 : 1;
    if (as !== bs) { return as - bs; }
    return a._id < b._id ? -1 : 1;
  });
  rows.forEach(function (row, index) {
    if (index === 0) {
      record(row, 'keep', 'The one smelt or tan row kept for this material. It belongs to a smith half, not to anybody.');
    } else {
      record(row, 'cut', 'Duplicate smelt or tan row for ' + name + '. One row stays.');
    }
  });
});

const outCuts = ALREADY_CUT ? cutFile.items.slice() :
  cuts.filter(function (item) { return item.disposition !== 'keep' && item.disposition !== 'cook'; });

function itemOf(id, row, disposition, why) {
  return {
    id: id,
    name: clean(row.name || row.editorId || ''),
    plugin: clean(row.plugin || ''),
    half: clean(row.half || ''),
    owner: clean(row.owner || ''),
    family: clean(row.family || ''),
    rank: clean(row.rank || ''),
    fires: row.fires === false ? false : true,
    disposition: disposition,
    why: why
  };
}

// WHAT A CUT ROW SAYS OF ITSELF IS THE RECIPE TABLE'S (#9902). Its name, its
// owner and its rank are written out again from the table each time; only what
// was decided about it, the mark and the reason, is this file's own. The file
// used to keep the words of the day the row was cut, and a rank is a place
// among the rows of the same work, so every plugin added since moved some:
// 147 of 2,842 rows named another rank than the table when the fishing plugin
// came in, and 41 another owner or name.
if (ALREADY_CUT) {
  outCuts.forEach(function (item, i) {
    const row = (recipes.recipes || {})[item.id];
    if (row) { outCuts[i] = itemOf(item.id, row, item.disposition, item.why); }
  });
}

// EVERY ROW IS DECIDED ONCE (#4087). cut-kept.json is every row of the table
// the rules or a later decision left out of the cut file: in the open book, or
// on a lock that is not a cut. A row in neither is new, a recipe a plugin
// added since (Cheddar's Mashups, collection revision 5), and is sorted below.
const keptIds = new Set();
if (ALREADY_CUT) {
  ((keptFile && keptFile.ids) || []).forEach(function (id) { keptIds.add(id); });
} else {
  const cutNow = {};
  outCuts.forEach(function (item) { cutNow[item.id] = true; });
  Object.keys(recipes.recipes || {}).concat(Object.keys(recipes.unowned || {})).forEach(function (id) {
    if (!cutNow[id]) { keptIds.add(id); }
  });
}

// A later cut the file does not hold yet, on a table that is already cut.
let cutSinceAdded = 0;
if (ALREADY_CUT) {
  const inFile = {};
  outCuts.forEach(function (item) { inFile[item.id] = true; });
  Object.keys(CUT_SINCE).forEach(function (id) {
    if (inFile[id]) { return; }
    const row = recipes.recipes[id];
    if (!row) {
      console.log('CUT_SINCE names ' + id + ', which the recipe table does not have, so it is not added');
      return;
    }
    outCuts.push(itemOf(id, row, 'cut', CUT_SINCE[id]));
    keptIds.delete(id);
    cutSinceAdded++;
    console.log('cut since the first pass, added: ' + id + ' ' + clean(row.name));
  });
}
// NEW ROWS, on a table that is already cut (#4087). Until 30 October nothing
// sorted them: collection revision 5 brought Cheddar's Mashups' 96 tempering
// rows and Wamsu Bone Armor, whose recipe asks for Dragon Bone, into the open
// book, the K panel's guide counted the tempers the server never fires, and
// Build-MerchantRoleTables.py stopped on Dragon Bone entering a public source.
// A new row is sorted by the rules about what cannot be had here, and only
// those:
//   a temper on the grindstone or the armour table (repair is a kit),
//   a recipe that asks for something this file cuts, so nobody could make it,
//   a dragon, Daedric or Aetherium piece by its name,
//   Thalmor and Empire gear, which only their rolls make,
//   a Riekling piece, which stays only if it is one of the kept set,
//   a staff whose spell is not in the college book.
// The furniture is not sorted by them: its catalog says what is made.
// The first pass's other rules thin the book to one piece per material and
// type. A plugin is added for what it adds (#2265, Cheddar's Mashups, "more
// outfit and armor variety"), so those do not run on its rows: they stay in
// the open book, and the recipe build gives them owners.
let newCut = 0;
// The rows the plugins above had taken by the thinning rules (#9569), taken
// out of the file here and sorted below with the new rows. A row nobody owns
// (a smelter breakdown) is not one of them: it is not in the table's book.
const putBack = {};
let putBackKept = 0;
let renamedCut = 0;
if (ALREADY_CUT) {
  const ownedNow = recipes.recipes || {};
  const openNow = recipes.unowned || {};
  for (let i = outCuts.length - 1; i >= 0; i--) {
    const item = outCuts[i];
    if (!thinningSpares(null, item.id, item.why)) { continue; }
    const row = ownedNow[item.id] || openNow[item.id];
    if (!row) { continue; }
    if (cutByName(item.id, clean(row.name || item.name))) {
      item.why = NAME_DOES_NOT_FIT;
      renamedCut++;
      continue;
    }
    outCuts.splice(i, 1);
    putBack[item.id] = true;
  }
}
if (ALREADY_CUT) {
  const inFile = {};
  outCuts.forEach(function (item) { inFile[item.id] = true; });
  const ownedRows = recipes.recipes || {};
  const openRows = recipes.unowned || {};
  // THE FURNITURE (#9255). Which pieces there are is decided in
  // game/data/furniture.json, a row each (Patrick, 18 December 2026: every
  // piece is offered), so its recipes stay in the book and no rule here reads
  // their names: those rules are about arms, clothes and wares, and took the
  // Imperial candles for legion gear and the staff enchanter for a staff.
  Object.keys(ownedRows).forEach(function (id) {
    if (!inFile[id] && /^ThornswoodRecipeFurniture/.test(ownedRows[id].editorId)) { keptIds.add(id); }
  });
  const fresh = Object.keys(ownedRows).concat(Object.keys(openRows)).filter(function (id) {
    return !inFile[id] && !keptIds.has(id);
  }).sort();
  if (fresh.length && !keptFile) {
    console.log('STOP. There is no game/data/cut-kept.json, so the ' + fresh.length + ' row(s) of the recipe table outside the cut file');
    console.log('cannot be told apart: kept by the rules, or added by a plugin since. Nothing was written.');
    process.exitCode = 1;
    return;
  }
  // What this file takes away: the output of every reference in it, unless a
  // row that stays in the open book makes it too. The same reading as
  // Build-MerchantRoleTables.py's, which refuses a public recipe that asks
  // for one. The new rows count in it as they are sorted: each is open until
  // a rule takes it, and what a taken one makes is gone for the others. The
  // fishing plugin brought the temper of its Ancient Nord Dagger and the
  // recipe that forges a Nord Hero Dagger out of that one together, and the
  // recipe, read before the temper was in the file, stayed in the book (#9902).
  const everyRow = Object.assign({}, recipes.refused || {}, openRows, ownedRows);
  const taken = {};
  const madeOpenly = {};
  // A seam is a public source too (#4862): an ore a vein gives at some rank is
  // not gone when every recipe that also makes it is cut, as Gold Ore is by
  // the Immersive Weapons breakdowns. Read only to sort new rows, which is
  // all the gone list is for; Build-OreTable.ps1 writes it earlier in the chain.
  const mined = [];
  if (fresh.length) {
    const ORES_JSON = path.join(ROOT, 'game', 'data', 'ores.json');
    if (!fs.existsSync(ORES_JSON)) {
      console.log('STOP. There is no game/data/ores.json, so the ' + fresh.length + ' new row(s) cannot be sorted: an ore a seam gives');
      console.log('would read as cut, and a recipe that asks for it would be cut with it. Nothing was written.');
      process.exitCode = 1;
      return;
    }
    const ores = JSON.parse(fs.readFileSync(ORES_JSON, 'utf8')).ores || {};
    Object.keys(ores).forEach(function (vein) {
      if ((ores[vein].yield || []).some(function (pair) { return pair[1] > 0; })) { mined.push(ores[vein].ore); }
    });
  }
  const gone = {};
  function reckon() {
    Object.keys(madeOpenly).forEach(function (k) { delete madeOpenly[k]; });
    Object.keys(gone).forEach(function (k) { delete gone[k]; });
    mined.forEach(function (ore) { madeOpenly[ore] = true; });
    Object.keys(ownedRows).forEach(function (id) {
      const row = ownedRows[id];
      // A row put back is still marked cut in the table this reads (the
      // recipe build wrote it from the file before).
      if (!inFile[id] && !taken[id] && row.fires === true && (putBack[id] || row.book !== 'cut') && !row.roll) { madeOpenly[row.out] = true; }
    });
    Object.keys(openRows).forEach(function (id) {
      const row = openRows[id];
      if (!inFile[id] && !taken[id] && (row.benchName === 'CraftingSmelter' || row.benchName === 'CraftingTanningRack')) { madeOpenly[row.out] = true; }
    });
    outCuts.map(function (item) { return item.id; }).concat(Object.keys(taken)).forEach(function (id) {
      const row = everyRow[id];
      const out = row ? row.out : id;
      if (!madeOpenly[out]) { gone[out] = true; }
    });
  }
  function cutInput(row) {
    const inputs = row.inputItems || [];
    for (let i = 0; i < inputs.length; i++) {
      if (gone[inputs[i].item]) { return inputs[i]; }
    }
    return null;
  }
  function sortNew(id, row, isOwned) {
    const name = row.name || '';
    if (!isOwned) {
      if (isDragon(name) || isDaedra(name)) { return ['cut', 'Dragon or Daedric material. Not smelted. Not found and not made.']; }
      return null;
    }
    if (row.fires === false) {
      const bench = String(row.benchName || '');
      if (bench.indexOf('SharpeningWheel') !== -1 || bench.indexOf('ArmorTable') !== -1) {
        return ['cut', 'Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event.'];
      }
      return null;
    }
    const input = cutInput(row);
    if (input) {
      return ['cut', 'Asks for ' + clean(input.name || input.item) + ', which this file cuts, so nobody could make it. Not found and not made. The reference stays here so it can come back for an event.'];
    }
    // A spell tome written at the writing desk (#4672) is named for its spell,
    // not for what it is made of, so the name rules below are not about it.
    // They cut Spell Tome: Dragonhide and Spell Tome: Expel Daedra by name,
    // the makers check found nobody making them, and no content build passed
    // from 14 Dec (#8968).
    if (row.benchName === WRITING_DESK) { return null; }
    if (isDragon(name) || isDaedra(name)) {
      return ['cut', 'Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event.'];
    }
    if (isThalmor(name)) {
      return ['thalmor', 'Thalmor or Justiciar. Not found in the world. Only someone on the remnant roll may craft it.'];
    }
    if (isImperial(name)) {
      return ['embassy', 'Empire gear. Not found in Skyrim. Only the embassy roll may craft it.'];
    }
    if (isRiekling(name) || row.race === 'riekling') {
      if (RIEKLING_KEEP.has(name)) { return null; }
      return ['cut', 'Extra Riekling copy of someone else\'s gear, or a spare piece. Not found and not made.'];
    }
    if (row.half === 'Bladebinder') {
      const spell = spellEditor(row);
      if (!inBook(row)) {
        return ['cut', 'Staff whose spell is not in the college book' + (spell ? ' (' + spell + ')' : '') + '. Not found and not made.'];
      }
    }
    return null;
  }
  // A row taken can leave another without its input, so they are read again
  // until none is taken. A row taken is never given back, so this ends.
  for (let changed = true; changed;) {
    changed = false;
    reckon();
    fresh.forEach(function (id) {
      if (taken[id]) { return; }
      const isOwned = Object.prototype.hasOwnProperty.call(ownedRows, id);
      const said = sortNew(id, isOwned ? ownedRows[id] : openRows[id], isOwned);
      if (said) {
        taken[id] = said;
        changed = true;
      }
    });
  }
  fresh.forEach(function (id) {
    const row = everyRow[id];
    const said = taken[id];
    if (said) {
      outCuts.push(itemOf(id, row, said[0], said[1]));
      newCut++;
      console.log('new row, ' + said[0] + ': ' + id + ' ' + clean(row.name || row.editorId || ''));
    } else {
      keptIds.add(id);
      if (putBack[id]) { putBackKept++; }
    }
  });
  if (Object.keys(putBack).length) {
    console.log(Object.keys(putBack).length + ' row(s) the thinning rules had taken from plugins added for what they add (#9569) sorted again: ' +
      putBackKept + ' back in the open book');
  }
  if (renamedCut) {
    console.log(renamedCut + ' row(s) stay cut by name (#9569)');
  }
  if (fresh.length) {
    console.log(fresh.length + ' new row(s) sorted: ' + newCut + ' into this file, ' + (fresh.length - newCut) + ' left as they are');
  }
}
outCuts.sort(function (a, b) {
  if (a.disposition !== b.disposition) { return a.disposition < b.disposition ? -1 : 1; }
  if (a.why !== b.why) { return a.why < b.why ? -1 : 1; }
  if (a.name !== b.name) { return a.name < b.name ? -1 : 1; }
  return a.id < b.id ? -1 : 1;
});

function countBy(list, key) {
  const bag = {};
  list.forEach(function (item) {
    const k = item[key] || '';
    bag[k] = (bag[k] || 0) + 1;
  });
  return bag;
}

const byDisp = countBy(outCuts, 'disposition');
const keptCraft = kept.filter(function (item) { return item.disposition === 'keep'; });
// The rows the first pass left in the open book, less any cut since. On a table
// that is already cut that is the file's number, less what CUT_SINCE adds now.
// A new row left in the book goes in cut-kept.json and moves no count here, so
// cut-items.json, whose bytes merchant-role-tables.json pins, changes only
// when something is cut.
const keptCount = ALREADY_CUT ? cutFile.counts.kept - cutSinceAdded + putBackKept : keptCraft.length;

let md = '';
md += '# Cut items\n\n';
md += 'What leaves the open craft book. Nothing in `game/data/recipes.json` is deleted by this page. ';
md += 'Every reference listed here can be put back for an event, or if the cut was wrong, without hunting the plugin for the form id.\n\n';
md += 'The same rows are in [cut-items.json](../../game/data/cut-items.json), one object per reference.\n\n';
md += 'An item in this file is not found in the world and not made at a public bench. ';
md += 'The test server is wiped, so what is already sitting in chests does not have to be stripped by hand. ';
md += 'After that, a thing that is no longer made simply stops appearing.\n\n';
md += '## How a row is marked\n\n';
md += '| Mark | Meaning |\n| --- | --- |\n';
md += '| cut | Not found and not made. Held here. |\n';
md += '| embassy | Not found in Skyrim. The embassy roll may craft it. |\n';
md += '| thalmor | Not found. Someone on the Thalmor remnant roll may craft it. |\n\n';
md += 'Counts in this file: cut ' + (byDisp.cut || 0) + ', embassy ' + (byDisp.embassy || 0) + ', thalmor ' + (byDisp.thalmor || 0) + '. ';
md += 'Rows this pass left in the open book, or on a lock that is not a cut: ' + keptCount + '.\n\n';
md += 'The rules below sorted the recipe table once, before anything was cut. The recipe build ';
md += '(`scripts/dev/Build-RecipeTable.ps1`) reads [cut-items.json](../../game/data/cut-items.json), so the table it writes is already cut, ';
md += 'and `scripts/dev/Write-CutItems.js` run on that table writes this page from the list it has instead of sorting the table again.\n\n';
md += 'A row a plugin adds later, which is in neither this list nor [cut-kept.json](../../game/data/cut-kept.json), is sorted once, by the rules about what cannot be had here and by no others: ';
md += 'a temper, a recipe that asks for something this file cuts, a dragon, Daedric or Aetherium piece, Thalmor and Empire gear, a Riekling piece outside the kept set, and a staff whose spell is not in the college book. ';
md += 'A plugin is added for what it adds, so its other rows stay in the open book, and the recipe build gives them owners.\n\n';
md += '## Rules that built the lists\n\n';
md += 'One suit per material. Where a material has a heavy set and a light set, both stay. ';
md += 'A suit is body, head, hands, and feet. Shields are fewer than suits: one shield named Shield, not the buckler and not the painted variants.\n\n';
md += 'One weapon per type per metal. The type is sword, greatsword, dagger, war axe, battleaxe, mace, warhammer, or bow. ';
md += 'The name that stays is the plain one, such as Iron Sword. Cutlass, katana, scimitar, and the other shapes of that same metal are cut. ';
md += 'None of those shapes are standing company wares. A company event can bring one named shape back for that event, and then it leaves again.\n\n';
md += 'Four plugins are in the collection for the shapes and suits they add, so the two rules above do not thin them (Patrick, 20 December 2026, issue #9569): ';
md += 'Immersive Weapons, its weapons and arrows; Immersive Armors and More Craftable Equipment, their suits and weapons; and Common Clothes, its armour as well as its clothes. ';
md += 'The other rules still hold for them: a temper, a dragon, Daedric, Thalmor or Empire piece, and a recipe that asks for something this file cuts stay cut. ';
md += 'Immersive Weapons\' Dremora Halberd, Nightingale Bow and Wabba Jaxe stay cut by name.\n\n';
md += 'One set per culture. Bosmer keeps the plain set, not the engraved or the reinforced. Stormcloak keeps the plain cuirass and helmet. Forsworn keeps one set, a sword and an axe. Dawnguard keeps one light set and one heavy set. Tribunal keeps the black heavy set and the black light set. Wolf keeps the wolf set and the Wolf Sword. The other colors and the officer and heroic variants are cut.\n\n';
md += 'Named uniques, Chillrend and Dawnbreaker and the rest, are cut. They are not found either. A piece named for a Daedric prince is cut with the Daedric.\n\n';
md += 'The kiln stays: poor charcoal, the tool handle, charcoal, briquette, and coke. The woodcutter\'s axe, the shovel, Thornswood\'s three fishing poles and the fish trap, and the drum, flute and lute stay. ';
md += 'The fishing mod\'s three poles are cut: the [fisher](classes/fisher.md) page plans our own, and the mod\'s master pole asked for dragon bone.\n\n';
md += 'Dragonbone, dragonscale, dragonplate, dragonsteel, Alduin scale, Daedric, and Aetherium are cut, including the ingots.\n\n';
md += 'Glass, ebony, and stalhrim stay craftable. They are the scarce metals. Stalhrim keeps both the heavy set and the light set.\n\n';
md += 'Cloaks and capes stay, all of them. A second plugin row of the same cloak is a duplicate and is cut. Clothing, robes, hats, shoes, gloves and aprons stay with the tailor. They are not extra armour. That includes the five colors of Tribunal unarmored clothes. Those are garments, not a second suit of plate.\n\n';
md += 'Arrows and bolts stay when they are the plain stack for a metal that stays. Exploding bolts are cut. ';
md += 'A woodwright still makes ammunition. That is the job.\n\n';
md += 'Cook dishes stay. A second row of the same dish, the two-portion copy, is cut.\n\n';
md += 'Staves stay only when the spell the menu asks for is in the college book. The others are cut. The Aetherial Staff is cut with the Aetherium.\n\n';
md += 'Riekling gear that is a copy of a human suit is cut. What stays is one light fur set, one chief set, a spear, and a bone club, ';
md += 'and a riekling\'s plain clothes, the Riekling Belted Tunic and the Riekling Footwraps, which a new riekling starts in and a tailor makes (Patrick, 12 October 2026). ';
md += 'Those stay race locked, and they are company wares: the company may haul them, and a riekling may make them.\n\n';
md += 'Imperial and Penitus pieces are not in the open book. One heavy set and one light set, plus Penitus pieces, are embassy craft. The knight, legate, and captain variants are cut.\n\n';
md += 'Thalmor robes and Justiciar weapons are not found. The remnant roll may craft them.\n\n';
md += 'Smelting and tanning are not anybody\'s work. One row per ingot and one row for leather stay, and they belong to the smith halves. Duplicate ingot rows are cut. ';
md += 'The Hearthfire building rows, 487 of them in the unowned list, are not in this file. A house is a place already standing. They are not company wares and they are not cut.\n\n';
md += 'Tempering rows, the grindstone and the armour table, are in this file. Repair is the kit system on [Durability](durability.md). The references stay so a temper can come back for an event.\n\n';
md += '## Riekling pieces that stay\n\n';
md += 'Race locked, and company wares. Not cut.\n\n';
RIEKLING_KEEP.forEach(function (name) {
  md += '- ' + name + '\n';
});
md += '\n';

function section(title, disposition, blurb) {
  // By name on the page, so a part's ### heading (DocSections.js, #6103)
  // says which names it holds; cut-items.json keeps the order above.
  const rows = outCuts.filter(function (item) { return item.disposition === disposition; });
  rows.sort(function (a, b) {
    if (a.name !== b.name) { return a.name < b.name ? -1 : 1; }
    return a.id < b.id ? -1 : 1;
  });
  let body = '## ' + title + '\n\n' + blurb + '\n\n';
  body += rows.length + ' references.\n\n';
  body += '| Item | Id | Half | Why |\n| --- | --- | --- | --- |\n';
  rows.forEach(function (item) {
    body += '| ' + item.name + ' | `' + item.id + '` | ' + (item.half || item.owner || '') + ' | ' + item.why + ' |\n';
  });
  body += '\n';
  return body;
}

md += section('Embassy craft', 'embassy',
  'Not found on a body, in a chest, or at a public forge. The embassy roll is who may make them.');
md += section('Thalmor remnant craft', 'thalmor',
  'Not found. A person on the remnant roll may make them. Wearing them is still the hostile marker.');
md += section('Cut', 'cut',
  'Not found and not made. Held here so the reference can come back.');

const json = {
  builtFrom: 'game/data/recipes.json',
  note: 'References held out of the open craft book. recipes.json is not edited by the script that writes this file.',
  counts: { cut: byDisp.cut || 0, embassy: byDisp.embassy || 0, thalmor: byDisp.thalmor || 0, kept: keptCount },
  rieklingKept: Array.from(RIEKLING_KEEP),
  items: outCuts
};
const keptJson = {
  builtFrom: 'game/data/recipes.json',
  note: 'Every recipe the cut rules left out of cut-items.json: in the open book, or on a lock that is not a cut. A row of the recipe table in neither file is one a plugin added since, and scripts/dev/Write-CutItems.js sorts it once (#4087).',
  ids: Array.from(keptIds).sort()
};

// Both are written with LF, the ending .gitattributes gives them on every
// checkout (#3029), so a run that changes nothing writes the same bytes.
const dir = path.join(ROOT, 'docs', 'systems');
fs.writeFileSync(path.join(dir, 'cut-items.md'), layout(md), 'utf8');
fs.writeFileSync(CUT_JSON, JSON.stringify(json, null, 2) + '\n', 'utf8');
// Written once there is something in it, so a table from before #4087 with no
// row outside the cut file writes back only the two files it always had.
if (keptFile || keptJson.ids.length) {
  fs.writeFileSync(KEPT_JSON, JSON.stringify(keptJson, null, 2) + '\n', 'utf8');
}
if (ALREADY_CUT) {
  console.log('the recipe table is already cut, so the list is the one game/data/cut-items.json has');
}
console.log('cut', byDisp.cut || 0, 'embassy', byDisp.embassy || 0, 'thalmor', byDisp.thalmor || 0, 'kept', keptCount);
console.log('wrote docs/systems/cut-items.md and game/data/cut-items.json' + (keptFile || keptJson.ids.length ? ', and cut-kept.json' : ''));
