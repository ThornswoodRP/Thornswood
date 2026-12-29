// test-special-edition-only.js
//
//     node tests\test-special-edition-only.js
//
// Issue #479, Patrick, 28 September: "Yes base only". Thornswood needs only
// Skyrim Special Edition. Nobody has to own the Anniversary upgrade (the
// Creation Club files, ccXXXSSE000-Name.esm and the rest), and somebody who
// owns it still plays.
//
// Patrick, 14 Dec 2026, overturned "base only" for four files: Thornswood is
// Skyrim Special Edition plus its four free Creation Club plugins, which every
// 1.6.1170 copy has (ccBGSSSE001-Fish.esm, ccQDRSSE001-SurvivalMode.esl,
// ccBGSSSE037-Curios.esl, ccBGSSSE025-AdvDSGS.esm). On 15 Dec: Thornswood
// supplies Fish.esm, the one that loads, from each person's own Steam copy.
// Every other Creation Club file is paid and stays refused (docs\DECIDED.md).
// This holds that true, on a machine with no game at all:
//
//   0. The free list is exactly those four, in Skyrim.ccc's order, each a
//      file of records\skyrim-files.json, defined once in
//      scripts\mods\Check-CreationForms.js (FREE_CREATION), and the launcher's
//      copy (LoadOrder.FreeCreation) is the same list.
//   1. The reader in scripts\mods\Check-CreationForms.js finds what it says it
//      finds, over plugins built here byte by byte: a paid Creation Club
//      master and not a free one, a record pointing at one of Update.esm's
//      Creation Club records (plain and compressed), and not an override of
//      one, not a reference the base game already makes, not an ordinary
//      record.
//   2. No plugin the server requires is a paid Creation Club file: the order
//      table of docs\COLLECTION-REVISION-2.md, which
//      tests\test-collection-revision-2.ps1 holds to both servers' manifests,
//      and every list of base game files the installer, the launcher and the
//      scripts carry. A free one may be in any of them.
//   3. No gamemode table hands out, spawns or sends anybody to paid Creation
//      Club content: no form key names a paid Creation Club file (a free one
//      may), and one of Update.esm's Creation Club records
//      (records\update-creation-club.json) appears only in a table that
//      describes a record. The table scripts skip the list.
//   4. The launcher does not stop an Anniversary owner over Creation Club
//      plugins switched on in their list (LoadOrder.NotInBuild in Verify.cs;
//      tests\test-load-order.ps1 drives the rule itself), Thornswood's own
//      game folder still leaves every paid Creation Club plugin out, keeps a
//      free one the release's plugins.txt names, copies it from the person's
//      own Steam copy, and says to verify the game files in Steam when that
//      copy does not have it.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const REPO = path.join(__dirname, '..');
const C = require(path.join(REPO, 'scripts', 'mods', 'Check-CreationForms.js'));

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function read(rel) {
  try { return fs.readFileSync(path.join(REPO, rel), 'utf8').replace(/\r/g, ''); } catch (e) { return ''; }
}

// ------------------------------------------------------ plugins built here --

function sub(type, data) {
  const h = Buffer.alloc(6);
  h.write(type, 0, 'latin1');
  h.writeUInt16LE(data.length, 4);
  return Buffer.concat([h, data]);
}
function zstr(s) { return Buffer.from(s + '\0', 'latin1'); }
function u32(n) { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0, 0); return b; }
function record(type, formId, subs, compressed) {
  let data = Buffer.concat(subs);
  let flags = 0;
  if (compressed) {
    data = Buffer.concat([u32(data.length), zlib.deflateSync(data)]);
    flags = 0x40000;
  }
  const h = Buffer.alloc(24);
  h.write(type, 0, 'latin1');
  h.writeUInt32LE(data.length, 4);
  h.writeUInt32LE(flags, 8);
  h.writeUInt32LE(formId >>> 0, 12);
  return Buffer.concat([h, data]);
}
function group(label, recs) {
  const body = Buffer.concat(recs);
  const h = Buffer.alloc(24);
  h.write('GRUP', 0, 'latin1');
  h.writeUInt32LE(body.length + 24, 4);
  h.write(label, 8, 'latin1');
  return Buffer.concat([h, body]);
}
function plugin(masters, groups, flags) {
  const subs = [sub('HEDR', Buffer.alloc(12))];
  for (const m of masters) { subs.push(sub('MAST', zstr(m))); subs.push(sub('DATA', Buffer.alloc(8))); }
  const head = record('TES4', 0, subs);
  head.writeUInt32LE(flags || 0, 8);
  return Buffer.concat([head].concat(groups));
}

// A small Update.esm: two Creation Club records of its own, one ordinary one,
// its override of Skyrim.esm's navmesh map naming a Creation Club door, as the
// real one does, and a Creation Club record of Skyrim.esm's it overrides,
// which is not its own and so not on the list.
const update = plugin(['Skyrim.esm'], [
  group('INGR', [record('INGR', 0x0100306e, [sub('EDID', zstr('ccBGS_RootScreamingMawIngredient'))])]),
  group('REFR', [record('REFR', 0x01003057, [sub('EDID', zstr('ccBGSSSE025_DungeonEntrance'))])]),
  group('MISC', [record('MISC', 0x01000800, [sub('EDID', zstr('SomethingOrdinary'))]),
                 record('MISC', 0x00012345, [sub('EDID', zstr('ccNotUpdatesOwn'))])]),
  group('NAVI', [record('NAVI', 0x00012fb4, [sub('EDID', zstr('')), sub('NVMI', Buffer.concat([u32(7), u32(0x01003057)]))])])
]);
const cc = C.creationRecords(update);
yes('Update.esm\'s own records with a cc editor id are the list', JSON.stringify(Object.keys(cc).sort()) === JSON.stringify(['3057', '306e']));
yes('...each with its editor id and type', cc['306e'] === 'ccBGS_RootScreamingMawIngredient INGR');
const base = C.baseReferences(update, cc);
yes('what Update.esm itself points at is the base game\'s part', base.has('12fb4:skyrim.esm|3057:update.esm'));

// A plugin with Skyrim.esm and Update.esm as masters (index 1 is Update.esm).
const mod = plugin(['Skyrim.esm', 'Update.esm'], [
  group('CONT', [record('CONT', 0x02000801, [sub('EDID', zstr('MyChest')), sub('CNTO', Buffer.concat([u32(0x0100306e), u32(1)]))])]),
  group('LVLI', [record('LVLI', 0x02000802, [sub('EDID', zstr('MyList')), sub('LVLO', Buffer.concat([u32(1), u32(0x01000800), u32(1)]))])]),
  group('COBJ', [record('COBJ', 0x02000803, [sub('EDID', zstr('MyRecipe')), sub('CNAM', u32(0x0100306e))], true)]),
  group('INGR', [record('INGR', 0x0100306e, [sub('EDID', zstr('ccBGS_RootScreamingMawIngredient')), sub('DATA', u32(0x01003057))])]),
  group('NAVI', [record('NAVI', 0x00012fb4, [sub('NVMI', Buffer.concat([u32(7), u32(0x01003057)]))])]),
  group('ALCH', [record('ALCH', 0x02000804, [sub('FULL', zstr('\u0001\u0001\u0001 text is not an id')), sub('DATA', Buffer.from([0x6e, 0x30, 0x00, 0x05]))])])
]);
const uses = C.pluginUses(mod, cc, base, 'Mine.esp');
const where = uses.refs.map(function (r) { return r.edid + '.' + r.field + '>' + r.target; }).sort();
yes('a container stocking one is found', where.indexOf('MyChest.CNTO>306e:Update.esm') >= 0);
yes('a compressed recipe making one is found', where.indexOf('MyRecipe.CNAM>306e:Update.esm') >= 0);
yes('an ordinary Update.esm record is not', where.filter(function (w) { return /MyList/.test(w); }).length === 0);
yes('an override of the Creation Club record itself is not', where.filter(function (w) { return /ccBGS_Root/.test(w); }).length === 0);
yes('a reference the base game already makes, carried whole, is not', where.filter(function (w) { return /NVMI/.test(w); }).length === 0);
yes('text, and a four byte value with another master\'s index, are not', uses.refs.every(function (r) { return r.record !== 'ALCH'; }));
yes('so exactly the two', uses.refs.length === 2);
yes('it declares no Creation Club master', uses.masters.length === 0);

// Dawnguard.esm places a door on a Creation Club base, and Thornswood-Last.esp
// carries that door switched off (#10478). The same base on any other door is not the game's.
const dawnguard = plugin(['Skyrim.esm', 'Update.esm'], [
  group('REFR', [record('REFR', 0x0201534f, [sub('NAME', u32(0x01003057))])])
]);
const onTop = plugin(['Skyrim.esm', 'Update.esm', 'Dawnguard.esm'], [
  group('REFR', [record('REFR', 0x0201534f, [sub('NAME', u32(0x01003057))]),
                 record('REFR', 0x02015350, [sub('NAME', u32(0x01003057))]),
                 record('REFR', 0x0301534f, [sub('NAME', u32(0x01003057))])])
]);
const dawnguardBase = C.baseReferences(dawnguard, cc, 'Dawnguard.esm');
yes('what Dawnguard.esm itself points at is the base game\'s part too', dawnguardBase.has('1534f:dawnguard.esm|3057:update.esm'));
yes('...so a door of its carried on is not found, and any other door on that base is',
    C.pluginUses(onTop, cc, dawnguardBase, 'Mine.esp').refs.map(function (r) { return r.formId; }).join() === '2015350,301534f');
yes('...and each of the game\'s own plugins that can name one is read', C.BASE_GAME.join() === 'Update.esm,Dawnguard.esm,HearthFires.esm,Dragonborn.esm');

const paid = plugin(['Skyrim.esm', 'Update.esm', 'ccASVSSE001-ALMSIVI.esm'], []);
yes('a plugin declaring a paid Creation Club master is found', JSON.stringify(C.pluginUses(paid, cc, base, 'Paid.esp').masters) === '["ccASVSSE001-ALMSIVI.esm"]');
const free = plugin(['Skyrim.esm', 'Update.esm', 'ccBGSSSE001-Fish.esm', 'ccQDRSSE001-SurvivalMode.esl'], []);
yes('a plugin declaring a free one as a master is not', C.pluginUses(free, cc, base, 'Free.esp').masters.length === 0);
const both = plugin(['Skyrim.esm', 'ccBGSSSE001-Fish.esm', 'ccBGSSSE034-MntUni.esl'], []);
yes('...and with a free one and a paid one, only the paid one is', JSON.stringify(C.pluginUses(both, cc, base, 'Both.esp').masters) === '["ccBGSSSE034-MntUni.esl"]');
const noUpdate = plugin(['Skyrim.esm'], [group('CONT', [record('CONT', 0x01000801, [sub('CNTO', Buffer.concat([u32(0x0100306e), u32(1)]))])])]);
yes('with no Update.esm master, index 1 is its own record, not Update.esm\'s', C.pluginUses(noUpdate, cc, base, 'Own.esp').refs.length === 0);
const updateFirst = plugin(['Update.esm'], [group('CONT', [record('CONT', 0x01000801, [sub('CNTO', Buffer.concat([u32(0x0000306e), u32(1)]))])])]);
yes('with Update.esm as master 0, index 0 is read as Update.esm', C.pluginUses(updateFirst, cc, base, 'First.esp').refs.length === 1);

// ------------------------------------------------ the names, three copies --

for (const n of ['ccBGSSSE001-Fish.esm', 'ccQDRSSE001-SurvivalMode.esl', 'CCASVSSE001-ALMSIVI.ESM', 'ccKRTSSE001_Altar.esl']) {
  yes(n + ' is a Creation Club plugin', C.isCreation(n));
}
for (const n of ['_ResourcePack.esl', 'Update.esm', 'ccCustomMod.esp', 'CC Hunting.esp', 'ccBGSSSE001-Fish.bsa']) {
  yes(n + ' is not', !C.isCreation(n));
}
{
  const js = /function isCreation[\s\S]*?\/(\^cc[^/]*)\/i/.exec(read('scripts/mods/Check-CreationForms.js'));
  const cs = /Regex\.IsMatch\(name\.Trim\(\), @"(\^cc[^"]*)"/.exec(read('launcher/app/LoadOrder.cs'));
  const ps = /function Test-LoadOrderCreation[\s\S]*?-match '(\^cc[^']*)'/.exec(read('scripts/mods/LoadOrder.ps1'));
  yes('the reader, the launcher and the publisher name Creation Club plugins by one pattern',
      !!js && !!cs && !!ps && js[1] === cs[1] && cs[1] === ps[1]);
}

// ---------------------------------------------------- the free four, one list --

const FREE = ['ccBGSSSE001-Fish.esm', 'ccQDRSSE001-SurvivalMode.esl', 'ccBGSSSE037-Curios.esl', 'ccBGSSSE025-AdvDSGS.esm'];
yes('the free list is exactly the four, in Skyrim.ccc\'s order (' + (C.FREE_CREATION || []).join(', ') + ')',
    JSON.stringify(C.FREE_CREATION) === JSON.stringify(FREE));
yes('...and it cannot be changed from outside', Object.isFrozen(C.FREE_CREATION));
{
  let files = null;
  try { files = JSON.parse(read('records/skyrim-files.json')).files; } catch (e) { files = null; }
  yes('...each is a file of every Special Edition 1.6.1170 copy (records\\skyrim-files.json)',
      !!files && FREE.every(function (n) { return !!files['Data\\' + n]; }));
  // The rest of the game's own files: no other Creation Club plugin is free.
  const others = files ? Object.keys(files).map(function (k) { return k.replace(/^Data\\/, ''); })
    .filter(function (n) { return C.isCreation(n) && FREE.indexOf(n) < 0; }) : ['(none read)'];
  yes('...and the game\'s own files hold no other Creation Club plugin', others.length === 0);
}
for (const n of FREE.concat(['ccbgssse001-fish.esm', ' CCQDRSSE001-SURVIVALMODE.ESL '])) {
  yes(JSON.stringify(n) + ' is free, and not paid', C.isFreeCreation(n) && !C.isPaidCreation(n) && C.isCreation(n));
}
for (const n of ['ccASVSSE001-ALMSIVI.esm', 'ccBGSSSE034-MntUni.esl', 'ccKRTSSE001_Altar.esl', 'ccBGSSSE001-Fish.esp', 'ccBGSSSE001-Fish.bsa']) {
  yes(n + ' is not free', !C.isFreeCreation(n));
}
for (const n of ['ccASVSSE001-ALMSIVI.esm', 'ccBGSSSE034-MntUni.esl', 'ccKRTSSE001_Altar.esl']) {
  yes(n + ' is paid', C.isPaidCreation(n));
}
for (const n of ['_ResourcePack.esl', 'Update.esm', 'ccCustomMod.esp']) {
  yes(n + ' is neither free nor paid', !C.isFreeCreation(n) && !C.isPaidCreation(n));
}
{
  // The launcher's copy, held to this one.
  const m = /public static readonly string\[\] FreeCreation = \{([^}]*)\}/.exec(read('launcher/app/LoadOrder.cs'));
  const cs = m ? (m[1].match(/"[^"]+"/g) || []).map(function (s) { return s.slice(1, -1); }) : [];
  yes('the launcher\'s free list (LoadOrder.FreeCreation) is the same four in the same order', JSON.stringify(cs) === JSON.stringify(FREE));
  yes('...and LoadOrder.IsFreeCreation reads it', /public static bool IsFreeCreation\(string name\)[\s\S]{0,200}foreach \(string f in FreeCreation\)/.test(read('launcher/app/LoadOrder.cs')));
  // Defined in one place: no other script, launcher or gamemode source
  // defines a free list or its test of its own.
  const define = /FREE_CREATION\s*=|function\s+isFreeCreation\b|string\[\]\s+FreeCreation\s*=|bool\s+IsFreeCreation\s*\(|Test-\w*FreeCreation|\$\w*FreeCreation\s*=/;
  const where = [];
  (function walk(rel) {
    let list = [];
    try { list = fs.readdirSync(path.join(REPO, rel), { withFileTypes: true }); } catch (e) { return; }
    for (const d of list) {
      const r = rel + '/' + d.name;
      if (d.isDirectory()) { if (!/^(node_modules|bin|obj)$/.test(d.name)) { walk(r); } continue; }
      if (/\.(js|ts|cs|ps1|psm1|py)$/i.test(d.name) && define.test(read(r))) { where.push(r); }
    }
  })('scripts');
  ['launcher/app', 'game/gamemode'].forEach(function (rel) {
    for (const f of fs.readdirSync(path.join(REPO, rel))) {
      if (/\.(js|ts|cs)$/i.test(f) && define.test(read(rel + '/' + f))) { where.push(rel + '/' + f); }
    }
  });
  yes('the free list is defined in one place, and the launcher\'s copy beside it (' + where.join(', ') + ')',
      JSON.stringify(where.sort()) === JSON.stringify(['launcher/app/LoadOrder.cs', 'scripts/mods/Check-CreationForms.js']));
}

// ------------------------------------------------- what the server requires --

{
  const doc = read('docs/COLLECTION-REVISION-2.md');
  const a = doc.indexOf('<!-- order:start -->');
  const b = doc.indexOf('<!-- order:end -->');
  const rows = a >= 0 && b > a ? doc.slice(a, b).split('\n').map(function (l) {
    const m = /^\|\s*\d+\s*\|\s*([^|]+?)\s*\|/.exec(l);
    return m ? m[1].replace(/`/g, '') : null;
  }).filter(Boolean) : [];
  yes('the server\'s order is on the page (' + rows.length + ' plugins)', rows.length >= 40);
  yes('...and none of them is a paid Creation Club file', rows.filter(C.isPaidCreation).length === 0);
  yes('...and every Creation Club file in it is one of the free four',
      rows.filter(C.isCreation).every(C.isFreeCreation));
  yes('...and _ResourcePack.esl is not in it either: it is light and the base game\'s', rows.indexOf('_ResourcePack.esl') < 0);
}

// Every list of what the base game is: none may name a paid Creation Club file.
function listed(rel, re) {
  const m = re.exec(read(rel));
  return m ? (m[1].match(/'[^']+'|"[^"]+"/g) || []).map(function (s) { return s.slice(1, -1).replace(/^Data\\\\/, ''); }) : null;
}
const baseLists = [
  ['the launcher\'s masters (OwnGame)', 'launcher/app/OwnGame.cs', /static readonly string\[\] Masters = \{([^}]*)\}/],
  ['the launcher\'s load order masters', 'launcher/app/LoadOrder.cs', /public static readonly string\[\] Masters = \{([^}]*)\}/],
  ['the publisher\'s load order masters', 'scripts/mods/LoadOrder.ps1', /\$script:LoadOrderMasters = ([^\n]*)/],
  ['what Check-Editions counts as the base game', 'scripts/mods/Check-Editions.ps1', /\$freeBase = @\(([^)]*)\)/]
];
for (const l of baseLists) {
  const names = listed(l[1], l[2]);
  yes(l[0] + ' is found (' + (names ? names.length : 0) + ' names)', !!names && names.length >= 5);
  yes('...and names no paid Creation Club file', !!names && names.filter(C.isPaidCreation).length === 0);
}

// The Windows install script says Special Edition, and the page people read before
// installing says the upgrade is not needed. Neither is rewritten here.
yes('the download page still says Anniversary Edition is not required', /Anniversary Edition is not required/.test(read('site/data/site/join.md')));

// --------------------------------------------------------------- the gamemode --

const listFile = read('records/update-creation-club.json');
let list = null;
try { list = JSON.parse(listFile); } catch (e) { list = null; }
yes('records\\update-creation-club.json is there and reads', !!list && !!list.records);
const records = list ? list.records : {};
yes('it lists Update.esm\'s Creation Club records (' + Object.keys(records).length + ')', Object.keys(records).length > 100 && list.count === Object.keys(records).length);
yes('...every one with a cc editor id', Object.keys(records).every(function (k) { return /^cc/i.test(records[k]); }));
yes('...including the three roots, their produce, the horse armor and the bone wolf',
    ['306a', '306b', '306c', '306d', '306e', '306f', '30c9', '30ca', '3025'].every(function (k) { return !!records[k]; }));

const every = C.gamemodeUses(records, null, true);
const handsOut = every.filter(function (h) { return !h.allowed; });
yes('no gamemode table hands out, spawns or sends anybody to paid Creation Club content', handsOut.length === 0);
for (const h of handsOut.slice(0, 20)) { console.log('      ' + h.file + ':' + h.line + ' ' + h.key + ' (' + h.why + ') in ' + h.table); }
yes('no form key anywhere names a paid Creation Club file', every.filter(function (h) { return h.why === 'a paid Creation Club file'; }).length === 0);
const allowedTables = {};
every.forEach(function (h) { if (h.allowed) { allowedTables[h.table] = (allowedTables[h.table] || 0) + 1; } });
yes('the mentions left are all in tables that only describe a record or list it as left out (' +
    Object.keys(allowedTables).sort().map(function (t) { return t + ' ' + allowedTables[t]; }).join(', ') + ')',
    Object.keys(allowedTables).every(function (t) { return C.DESCRIBE_ONLY.indexOf(t) >= 0 || /\.json$/.test(t); }));

{
  // The gamemode's tables are files of their own (#5191).
  const T = require('./gamemode-tables.js');
  const gm = read('game/gamemode.js');
  for (const k of ['306a', '306b', '306c', '306d', '306e', '306f', '30c9', '30ca', '3025']) {
    const re = new RegExp('"' + k + ':Update\\.esm"');
    for (const name of ['HARVESTS_BY_BASE', 'HUNTS_BY_BASE', 'ADMIN_ITEMS', 'ADMIN_ACTORS']) {
      const m = gm.indexOf("table('" + name + "')") >= 0 && fs.existsSync(T.file(name)) ? [fs.readFileSync(T.file(name), 'utf8')] : null;
      const b = [name];
      yes(b[0] + ' is in the gamemode and has no ' + k + ':Update.esm (' + records[k] + ')', !!m && !re.test(m[0]));
    }
  }
}

// The checker itself, over a pretend gamemode: a harvest row is refused, the
// same record in WARMTH is not, a paid Creation Club file anywhere is refused,
// and a free one is not.
{
  const fake = { name: 'gamemode.js', text: [
    'const WARMTH = {"items":{"306e:Update.esm":{"m":"cloth"}}};',
    'var HARVESTS_BY_BASE = {',
    '  "306a:Update.esm": { "produce": "306e:Update.esm", "name": "Screaming Maw" },',
    '  "1:Skyrim.esm": { "produce": "2:ccASVSSE001-ALMSIVI.esm" },',
    '  "3:Skyrim.esm": { "produce": "d9c:ccBGSSSE001-Fish.esm" }',
    '};'
  ].join('\n') };
  const got = C.gamemodeUses(records, [fake], true);
  yes('the checker refuses a harvest row that hands one out', got.some(function (h) { return !h.allowed && h.table === 'HARVESTS_BY_BASE' && /306e/.test(h.key); }));
  yes('...allows the same record in WARMTH, which only describes it', got.some(function (h) { return h.allowed && h.table === 'WARMTH'; }));
  yes('...refuses a paid Creation Club file wherever it is', got.some(function (h) { return !h.allowed && h.why === 'a paid Creation Club file' && /ALMSIVI/.test(h.key); }));
  yes('...and lets a free one\'s form key through, even in a harvest row', !got.some(function (h) { return /Fish/.test(h.key); }));
  // GROUND lists every room with water in it, Update.esm's own among them
  // (30e6, #8318). It may, while the needs block alone reads it, to measure the
  // cell somebody already stands in.
  const inTable = function (name) {
    return C.gamemodeUses(records, [{ name: path.join('game', 'gamemode-tables', name + '.json'),
      text: '{ "placed": { "30e6:Update.esm": [] } }' }], true);
  };
  yes('GROUND may name a room of Update.esm\'s, and a table that sends people may not',
      inTable('GROUND').length === 1 && inTable('GROUND')[0].allowed && inTable('PLACES').length === 1 && !inTable('PLACES')[0].allowed);
  const paid = C.gamemodeUses(records, [{ name: path.join('game', 'gamemode-tables', 'GROUND.json'),
    text: '{ "placed": { "801:ccBGSSSE014-SpellPack01.esl": [] } }' }], true);
  yes('...and a paid Creation Club file is refused in GROUND too',
      paid.length === 1 && !paid[0].allowed && paid[0].why === 'a paid Creation Club file');
  const readsGround = fs.readdirSync(path.join(REPO, 'game', 'gamemode')).filter(function (f) {
    if (!/\.ts$/.test(f)) { return false; }
    const code = read('game/gamemode/' + f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replace(/'[^'\n]*'/g, "''");
    return /\bGROUND\b/.test(code);
  }).sort();
  yes('...and only the needs block reads GROUND (' + readsGround.join(', ') + ')', readsGround.join() === 'header.ts,needs.ts');
  const json = { name: 'harvests.json', text: [
    '{',
    '  "harvests": {',
    '    "306a:Update.esm": { "produce": "306e:Update.esm" }',
    '  },',
    '  "unranked": {',
    '    "306b:Update.esm": { "why": "a Creation Club record" }',
    '  }',
    '}'
  ].join('\n') };
  const inJson = C.gamemodeUses(records, [json], true);
  yes('in harvests.json a row of the table is refused, and the left out list may name one',
      inJson.some(function (h) { return !h.allowed && /306a/.test(h.key); }) && inJson.some(function (h) { return h.allowed && /306b/.test(h.key); }));
  // npc-population.json is one line, so it is read row by row (#479, #1413).
  const population = { name: 'npc-population.json', text: JSON.stringify({
    npcs: [
      { role: 'cut', keep: false, reason: 'Deleted or initially switched off', ref: '3027:Update.esm', base: '3025:Update.esm' },
      { role: 'animal', keep: true, ref: '1:Skyrim.esm', base: '30c9:Update.esm' },
      { role: 'cut', keep: false, ref: '2:Skyrim.esm', base: '3:ccBGSSSE034-MntUni.esl' },
      { role: 'animal', keep: true, ref: '4:Skyrim.esm', base: '5:ccBGSSSE001-Fish.esm' }
    ],
    locations: [{ refs: ['3025:Update.esm'] }]
  }) };
  const inPopulation = C.gamemodeUses(records, [population], true);
  yes('in npc-population.json a row left out (keep false) may name one',
      inPopulation.some(function (h) { return h.allowed && /3025/.test(h.key); }));
  yes('...a kept row may not',
      inPopulation.some(function (h) { return !h.allowed && /30c9/.test(h.key); }));
  yes('...nor anything outside the rows',
      inPopulation.filter(function (h) { return !h.allowed && /3025/.test(h.key); }).length === 1);
  yes('...and a paid Creation Club file is refused even in a row left out',
      inPopulation.some(function (h) { return !h.allowed && h.why === 'a paid Creation Club file'; }));
  yes('...and a free one is not, even in a kept row',
      !inPopulation.some(function (h) { return /Fish/.test(h.key); }));
  // last-plugin.json lists the quests Thornswood-Last.esp stops (#2468).
  const last = { name: 'last-plugin.json', text: JSON.stringify({
    quests: { stopped: [{ quest: '306a:Update.esm', edid: 'ccSomething' }],
              kept: [{ quest: '306b:Update.esm', edid: 'ccOther' }] },
    arrivalTalk: [{ quest: '306c:Update.esm' }],
    unusedDoors: { disabled: ['2f98:Update.esm', '2:ccEEJSSE001-Hstead.esm'], rooms: ['2f99:Update.esm'], open: ['3057:Update.esm'] }
  }) };
  const inLast = C.gamemodeUses(records, [last], true);
  yes('in last-plugin.json a stopped quest may name one',
      inLast.some(function (h) { return h.allowed && /306a/.test(h.key); }));
  yes('...a kept quest may not, nor the arrival talk',
      inLast.some(function (h) { return !h.allowed && /306b/.test(h.key); }) &&
      inLast.some(function (h) { return !h.allowed && /306c/.test(h.key); }));
  yes('...a door it switches off and the room behind one may (#10478)',
      ['2f98', '2f99'].every(function (id) { return inLast.some(function (h) { return h.allowed && h.key.indexOf(id) === 0; }); }));
  yes('...and nothing else of that list may, nor a paid Creation Club file in it',
      inLast.some(function (h) { return !h.allowed && /3057/.test(h.key); }) &&
      inLast.some(function (h) { return !h.allowed && h.why === 'a paid Creation Club file'; }));
  // last-plugin-policy.json keeps the frozen historicPropertySites list (#7463).
  const policy = { name: 'last-plugin-policy.json', text: JSON.stringify({
    authoredDoorDefaults: {
      historicPropertySites: ['2f98:Update.esm', '2:ccEEJSSE001-Hstead.esm'],
      protectedCells: { '306b:Update.esm': 'Not historic' }
    },
    gatesUnlocked: { gates: ['306c:Update.esm'] }
  }) };
  const inPolicy = C.gamemodeUses(records, [policy], true);
  yes('in last-plugin-policy.json historicPropertySites may name an Update.esm record',
      inPolicy.some(function (h) { return h.allowed && /2f98/.test(h.key); }));
  yes('...but not a paid Creation Club file',
      inPolicy.some(function (h) { return !h.allowed && h.why === 'a paid Creation Club file'; }));
  yes('...nor any other section of last-plugin-policy.json, including object keys',
      inPolicy.some(function (h) { return !h.allowed && /306b/.test(h.key); }) &&
      inPolicy.some(function (h) { return !h.allowed && /306c/.test(h.key); }));
}

// The twenty bone wolf rows are what keeps those refs out of the world: each is
// a cut row, and Thornswood-Last.esp keeps every cut ref out (#2468): each is
// switched off there, or already deleted or off in the plugins.
{
  let pop = null;
  try { pop = JSON.parse(read('game/data/npc-population.json').replace(/^\uFEFF/, '')); } catch (e) { pop = null; }
  const wolves = pop ? pop.npcs.filter(function (r) { return r.base === '3025:Update.esm'; }) : [];
  yes('npc-population.json reads, and every row with the bone wolf as its base is left out (' + wolves.length + ')',
      !!pop && wolves.length > 0 && wolves.every(function (r) { return r.keep === false && r.role === 'cut'; }));
  let last = null;
  try { last = JSON.parse(read('game/data/last-plugin.json').replace(/^\uFEFF/, '')); } catch (e) { last = null; }
  const off = last ? [].concat(last.refs.disabled, last.refs.deleted, last.refs.alreadyOff) : [];
  yes('...and every one of their refs is kept out by Thornswood-Last.esp: switched off there, or already deleted or off',
      !!last && wolves.every(function (r) { return off.indexOf(r.ref) >= 0; }));
}

// The table scripts skip the list, so running one again cannot bring a row back.
for (const s of ['scripts/dev/Build-HarvestTable.ps1', 'scripts/dev/Build-HuntTable.ps1', 'scripts/dev/Build-AdminNameTables.py']) {
  yes(s + ' reads records\\update-creation-club.json and skips what it names', /update-creation-club\.json/.test(read(s)) && /creation/.test(read(s)));
}

// ------------------------------------------------------------- the launcher --

{
  const verify = read('launcher/app/Verify.cs');
  // Since #2627 a plugin the server hands out, which is ours, is passed
  // over too, and each issue carries what Fix does about it.
  const loop = 'foreach (string p in LoadOrder.NotInBuild(have, want, LightOrMissing))\n' +
               '            {\n' +
               '                if (ServedByServer(cfg, p)) continue;\n' +
               '                issues.Add(Issue.Of(IssueKind.Plugins, p + " is enabled but is not part of this build.",';
  yes('Verify.cs asks LoadOrder.NotInBuild what is "not part of this build", so switched on Creation Club plugins that take no place do not stop Play',
      verify.indexOf(loop) >= 0);
  yes('...and nothing else in it says so', (verify.match(/is enabled but is not part of this build/g) || []).length === 1);
  const own = read('launcher/app/OwnGame.cs');
  const unwanted = /static bool UnwantedCreation\(string rel\)\s*\{([\s\S]*?)\n        \}/.exec(own);
  const body = unwanted ? unwanted[1] : '';
  yes('Thornswood\'s own game folder still leaves out every Creation Club plugin the reference list does not name',
      body.indexOf('if (!Regex.IsMatch(rel, @"^Data\\\\cc[^\\\\]*\\.(esm|esl|esp)$", RegexOptions.IgnoreCase)) return false;') >= 0 &&
      body.indexOf('return !wantedPlugins.Contains(rel.Substring("Data\\\\".Length));') >= 0);
  yes('...and every paid one, whatever the list says, so only a free one the list names stays',
      body.indexOf('if (LoadOrder.IsCreation(name) && !LoadOrder.IsFreeCreation(name)) return true;') >= 0 &&
      body.indexOf('IsFreeCreation') < body.indexOf('wantedPlugins'));
  const place = /public static int PlaceFreeCreations\(IEnumerable<string> missing, Action<string> say\)\s*\{([\s\S]*?)\n        \}/.exec(own);
  const sources = /public static Dictionary<string, string> FreeCreationSources\(IEnumerable<string> plugins\)\s*\{([\s\S]*?)\n        \}/.exec(own);
  yes('the launcher takes a free one from the person\'s own Steam copy, as 1.6.1170\'s own bytes',
      !!sources && /LoadOrder\.IsFreeCreation\(raw\)/.test(sources[1]) && /Paths\.SteamCopy/.test(sources[1]) && /OneFilePinned\(steam, rel\)/.test(sources[1]));
  yes('...copies it, never links it, and records it as Skyrim\'s own file',
      !!place && /Place\(kv\.Value, dest, true, out linked\)/.test(place[1]) && /Origin = 'O'/.test(place[1]));
  yes('...and when the Steam copy cannot give it, says plainly to verify the game files in Steam',
      !!place && /VerifyInSteam/.test(place[1]) && /public const string VerifyInSteam =\s*"Verify the game files in Steam:/.test(own));
  yes('Fix places them before it asks Vortex for the rest',
      /free = PlaceFreeCreations\(missing, say\);\s*missing\.RemoveAll\(delegate\(string p\) \{ return LoadOrder\.IsFreeCreation\(p\); \}\);/.test(own));
  yes('Scan says the same, for a free one the list names that the folder does not have',
      /static Issue FreeCreationMissing\(string p, Dictionary<string, string> from\)[\s\S]{0,900}OwnGame\.VerifyInSteam/.test(verify) &&
      (verify.match(/issues\.Add\(FreeCreationMissing\(p, freeFrom\)\);/g) || []).length === 2);
  const checks = read('launcher/app/Checks.cs');
  yes('a paid one Skyrim.ccc loads is moved aside even when a list names it',
      /bool paid = LoadOrder\.IsCreation\(n\) && !LoadOrder\.IsFreeCreation\(n\);\s*if \(\(wanted\.Contains\(n\) && !paid\) \|\| l\.Contains\(n\)\) continue;/.test(checks));
  const clean = read('scripts/mods/Check-CleanInstall.ps1');
  yes('the clean install check does not count Creation Club plugins either', /Test-LoadOrderCreation \$n\) -or \(Test-LoadOrderLight/.test(clean));
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
