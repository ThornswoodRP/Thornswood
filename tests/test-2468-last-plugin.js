'use strict';
/*
  test-2468-last-plugin.js

  #2468: the NPCs the 1 October rules cut flashed for a moment in every
  person's game before the client's world cleaner removed them, and vanilla
  quests played their gate, door and arrival talk. game/content/
  Thornswood-Last.esp, built by scripts/mods/Build-LastPlugin.py, switches
  every cut placed actor off at the record and stops every vanilla quest from
  starting, except the ones game/data/last-plugin-policy.json keeps while
  Patrick decides.

  It reads the plugin with its own reader and holds it to the manifest
  (game/data/last-plugin.json), the catalogue (game/data/npc-population.json)
  and the policy. No repository holds the plugin since #2791 step 3, so it is
  made from its recipe out of the game's plugins (tests/last-plugin-made.js);
  without the game, the checks that read its records print SKIP and the rest,
  the manifest's, still run:

    P  the plugin: full, not light (#10186), exactly the declared new records, the manifest's bytes
    A  every actor the catalogue cuts is switched off here or listed with
       why it is not; every one switched off is off, with nothing that could
       switch it on again; every kept spot drawn from a leveled list places
       the creature the catalogue picked for it (#7482), through copies of
       its own head NPCs where they own something (#9465); every kept
       placement and leveled spot is switched off with no enable parent,
       since the server makes them (#8886)
    Q  every vanilla quest the manifest stops cannot start; the kept ones
       are exactly the policy's and are not in the plugin
    G  the gate, door and arrival talk the manifest lists is all stopped or
       kept, and the Whiterun gate's quest is stopped
    S  the server's own cut list in game/gamemode.js stays exactly as long as
       the plugin is not in the servers' load order (the catalogue's), and
       goes in the same change that puts it there
    B  the bytes it was built against are the ones the collection installs
       (records/collection-plugins.json) and the repository's content plugin,
       so a new collection revision or a content change without a rebuild
       turns this red (#2486)

  On a machine with the game (C:\Thornswood\Game\Data, or THORNSWOOD_DATA)
  holding the catalogue's load order, it also rebuilds the plugin and the
  manifest and gets the committed bytes back, which also reads the load order
  with the plugin at its end and finds no cut actor able to show and no cut
  quest able to start.
*/
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const lastPlugin = require('./last-plugin-made.js');
const MANIFEST = path.join(ROOT, 'game', 'data', 'last-plugin.json');
const POLICY = path.join(ROOT, 'game', 'data', 'last-plugin-policy.json');
const CATALOGUE = path.join(ROOT, 'game', 'data', 'npc-population.json');
const GM = path.join(ROOT, 'game', 'gamemode.js');
const COLLECTION = process.env.THORNSWOOD_COLLECTION_PLUGINS || path.join(ROOT, 'records', 'collection-plugins.json');
const CONTENT = path.join(ROOT, 'game', 'content', 'Thornswood-Content.esp');
const TOOL = path.join(ROOT, 'scripts', 'mods', 'Build-LastPlugin.py');
const POP_TOOL = path.join(ROOT, 'scripts', 'dev', 'Build-NpcPopulation.py');
const NAME = 'Thornswood-Last.esp';
const VANILLA = ['skyrim.esm', 'update.esm', 'dawnguard.esm', 'hearthfires.esm', 'dragonborn.esm'];
const COMPRESSED = 0x00040000, DISABLED = 0x800, DELETED = 0x20, LIGHT = 0x200;
const NEVER_TRUE = Buffer.from('80000000000000002f000000' + '0f000000' + '00000000' + '00000000' + '00000000' + 'ffffffff', 'hex');

let pass = 0, fail = 0;
function yes(w, c) { if (c) { pass++; console.log('PASS  ' + w); } else { fail++; console.log('FAIL  ' + w); } }

function subs(d) {
  const out = [];
  let i = 0, big = null;
  while (i + 6 <= d.length) {
    const t = d.toString('latin1', i, i + 4);
    let n = d.readUInt16LE(i + 4);
    if (t === 'XXXX') { big = d.readUInt32LE(i + 6); i += 6 + n; continue; }
    if (big !== null) { n = big; big = null; }
    out.push({ t: t, b: d.subarray(i + 6, i + 6 + n) });
    i += 6 + n;
  }
  return out;
}

const made = lastPlugin.made();
const esp = made.buf;
if (!esp) { console.log('SKIP  P, A3, A4, A7, A8, Q1, Q2, Q4b: ' + made.why); }
// A check that reads the plugin's records, only where it was made.
function yesR(w, c) { if (esp) { yes(w, c()); } }
const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const policy = JSON.parse(fs.readFileSync(POLICY, 'utf8'));
const catalogue = JSON.parse(fs.readFileSync(CATALOGUE, 'utf8'));
const gm = fs.readFileSync(GM, 'utf8');

// ---------------------------------------------------------------- P
const hs = esp ? esp.readUInt32LE(4) : 0;
const hflags = esp ? esp.readUInt32LE(8) : 0;
const head = esp ? subs(esp.subarray(24, 24 + hs)) : [];
const masters = esp ? head.filter((s) => s.t === 'MAST').map((s) => s.b.toString('latin1').replace(/\0+$/, '')) : manifest.masters;
yesR('P1 the plugin starts with a TES4 header', () => esp.toString('latin1', 0, 4) === 'TES4');
yesR('P2 it is a full plugin, so its own records can take more than 2,048 ids (#10186)', () => (hflags & LIGHT) === 0);
yesR('P3 it is not localised: every name in it is written out', () => (hflags & 0x80) === 0);
yesR('P4 the manifest names its size and sha256', () =>
    manifest.plugin.name === NAME && manifest.plugin.size === esp.length &&
    manifest.plugin.sha256 === crypto.createHash('sha256').update(esp).digest('hex'));
yesR('P5 its masters are the manifest\'s: ' + masters.length, () => JSON.stringify(masters) === JSON.stringify(manifest.masters));
const loIndex = {};
manifest.loadOrder.forEach((n, i) => { loIndex[n.toLowerCase()] = i; });
yes('P6 its masters are in load order', masters.every((m, i) => i === 0 || loIndex[m.toLowerCase()] > loIndex[masters[i - 1].toLowerCase()]));
const catalogueOrder = catalogue.loadOrder.map((r) => r.name).filter((n) => n !== NAME);
yes('P7 it was built against the catalogue\'s load order (rebuild it after the catalogue)',
    JSON.stringify(manifest.loadOrder) === JSON.stringify(catalogueOrder));

const recs = {};
const own = [];
let count = 0, groups = 0;
if (esp) (function walk(s, e) {
  let p = s;
  while (p + 24 <= e) {
    const tag = esp.toString('latin1', p, p + 4);
    const size = esp.readUInt32LE(p + 4);
    if (tag === 'GRUP') { groups++; walk(p + 24, p + size); p += size; continue; }
    const flags = esp.readUInt32LE(p + 8), fid = esp.readUInt32LE(p + 12);
    let d = esp.subarray(p + 24, p + 24 + size);
    if (flags & COMPRESSED) { d = zlib.inflateSync(d.subarray(4)); }
    if ((fid >>> 24) === masters.length) { own.push(tag + ':' + fid); }
    recs[tag + ':' + fid] = { tag: tag, flags: flags, fid: fid, subs: subs(d) };
    count++;
    p += 24 + size;
  }
})(24 + hs, esp.length);
yesR('P9 the header counts every record and group', () => head[0].t === 'HEDR' && head[0].b.readInt32LE(4) === count + groups);

function fidOf(desc) {
  const at = desc.indexOf(':');
  const obj = parseInt(desc.slice(0, at), 16), plugin = desc.slice(at + 1).toLowerCase();
  const i = plugin === NAME.toLowerCase() ? masters.length : masters.findIndex((m) => m.toLowerCase() === plugin);
  return i < 0 ? null : ((i << 24) | obj) >>> 0;
}

const ownExpected = (manifest.newSeams?.seams || []).concat(manifest.dwemerWreckage?.wreckage || [])
  .map((row) => 'REFR:' + fidOf(row.ref));
if (manifest.questSatchels?.length) {
  ownExpected.push('CONT:' + fidOf('ff3:Thornswood-Last.esp'));
}
if (manifest.harmugstahlChestLight) {
  ownExpected.push('REFR:' + fidOf(manifest.harmugstahlChestLight.ref));
}
const daynasClue = manifest.folgunthurIvoryClaw;
if (daynasClue) {
  ownExpected.push('ACTI:' + fidOf(daynasClue.base), 'REFR:' + fidOf(daynasClue.ref));
}
for (const row of (manifest.leveledSpots?.heads || [])) {
  ownExpected.push('NPC_:' + fidOf(row.id));
}
yesR('P8 the plugin owns exactly the measured seams and Dwemer wreckage, chest light, Ivory Claw pickup and leveled spot heads', () =>
  JSON.stringify(own.sort()) === JSON.stringify(ownExpected.sort()));
yesR('the Ivory Dragon Claw stands on its original ledge independently of the actor or quest', () => {
  if (!daynasClue || daynasClue.positionSource !== '861a1:Skyrim.esm') return false;
  const base = recs['ACTI:' + fidOf(daynasClue.base)];
  const ref = recs['REFR:' + fidOf(daynasClue.ref)];
  if (!base || !ref || base.flags || ref.flags) return false;
  const fields = Object.fromEntries(base.subs.map(({t, b}) => [t, b]));
  const placed = Object.fromEntries(ref.subs.map(({t, b}) => [t, b]));
  return !fields.VMAD && !placed.XESP && !placed.VMAD &&
    fields.FULL?.toString('latin1') === 'Ivory Dragon Claw\0' &&
    fields.RNAM?.toString('latin1') === 'Take\0' &&
    fields.MODL?.toString('latin1') === 'Clutter\\Ruins\\RuinsDragonClawIvory.nif\0' &&
    placed.NAME?.readUInt32LE(0) === fidOf(daynasClue.base) &&
    [5929.91357421875, 9054.873046875, 830.3544921875].every((value, i) =>
      placed.DATA?.readFloatLE(i * 4) === value && daynasClue.pos[i] === value);
});

// #7468. The Palace of the Kings throne keeps its model and sitting markers.
yesR('the Windhelm throne keeps its seat and drops only the camera keyword', () => {
  const throne = recs['FURN:' + fidOf('10f636:Skyrim.esm')];
  if (!throne || recs['REFR:' + fidOf('94124:Skyrim.esm')]) { return false; }
  const fields = Object.fromEntries(throne.subs.map(({ t, b }) => [t, b]));
  return fields.KSIZ?.readUInt32LE(0) === 2 && fields.KWDA?.length === 8 &&
    fields.KWDA.readUInt32LE(0) === fidOf('6e9c7:Skyrim.esm') &&
    fields.KWDA.readUInt32LE(4) === fidOf('10651b:Skyrim.esm') &&
    fields.MODL?.toString('latin1') === 'Furniture\\Windhelm\\WindhelmThrone.nif\0' &&
    fields.KNAM?.readUInt32LE(0) === fidOf('13794:Skyrim.esm') &&
    fields.MNAM?.readUInt32LE(0) === 0x40000001 &&
    fields.FNPR?.readUInt32LE(0) === 0x00010001;
});

// #8981. Every throne a person sits on drops the camera keyword, not only
// Windhelm's: a tester sat on Dawnstar's on 13 Dec 2026 and could not look round.
yesR('every throne drops the camera keyword and keeps its seat', () => {
  const thrones = ['10f636:Skyrim.esm', '7fbc2:Skyrim.esm', 'b244b:Skyrim.esm', '1075fe:Skyrim.esm',
    '107355:Skyrim.esm', '107354:Skyrim.esm', '107353:Skyrim.esm', '107352:Skyrim.esm', '107351:Skyrim.esm',
    '985c2:Skyrim.esm', '5e511:Skyrim.esm', '19a7d:Dawnguard.esm'];
  const force = fidOf('a56d8:Skyrim.esm');
  return thrones.every(desc => {
    const throne = recs['FURN:' + fidOf(desc)];
    if (!throne) { return false; }
    const fields = Object.fromEntries(throne.subs.map(({ t, b }) => [t, b]));
    const kw = fields.KWDA || Buffer.alloc(0);
    for (let i = 0; i < kw.length; i += 4) { if (kw.readUInt32LE(i) === force) { return false; } }
    return !!fields.MODL && !!fields.FNPR && (fields.KSIZ ? fields.KSIZ.readUInt32LE(0) * 4 === kw.length : !fields.KWDA);
  });
});

// #8631. The first passage stays open without moving or replacing the gate.
yesR('Ysgramor’s entrance gate starts disabled without its vanilla quest script', () => {
  const gate = recs['REFR:' + fidOf('ab10b:Skyrim.esm')];
  if (!gate || !(gate.flags & DISABLED) || gate.flags & DELETED ||
      gate.subs.map(({ t }) => t).join(',') !== 'NAME,DATA' ||
      recs['REFR:' + fidOf('ab105:Skyrim.esm')]) { return false; }
  const [{ b: base }, { b: position }] = gate.subs;
  return base.readUInt32LE(0) === fidOf('24207:Skyrim.esm') && position.length === 24 &&
    [256, 512, -384].every((value, index) => position.readFloatLE(index * 4) === value);
});

// #4612. Only the frost effect should remain in each winning food override.
const foodEffects = policy.foodEffects;
if (foodEffects) {
  const frostStats = {
    '12010f:WindhelmSSE.esp': [5, 60, 60],
    '12f9c4:WindhelmSSE.esp': [3, 0, 60],
    '17167b:WindhelmSSE.esp': [5, 0, 30],
  };
  for (const row of foodEffects.foods) {
    yesR(row.name + ' keeps frost resistance and drops recovery', () => {
      const food = recs['ALCH:' + fidOf(row.food)];
      if (!food || food.flags & DELETED) { return false; }
      const effects = food.subs.filter((s) => s.t === 'EFID' || s.t === 'EFIT');
      const [magnitude, area, duration] = frostStats[row.food];
      return effects.length === 2 &&
        effects[0].t === 'EFID' && effects[0].b.length === 4 &&
        effects[0].b.readUInt32LE(0) === fidOf(foodEffects.keep) &&
        effects[1].t === 'EFIT' && effects[1].b.length === 12 &&
        effects[1].b.readFloatLE(0) === magnitude &&
        effects[1].b.readUInt32LE(4) === area &&
        effects[1].b.readUInt32LE(8) === duration;
    });
  }
}

// Every armour piece armourRatings names wins here with that rating.
for (const row of (policy.armourRatings || {}).pieces || []) {
  yesR(row.name + ' (' + row.armour + ') protects as ' + row.rating, () => {
    const m = (manifest.armourRatings || []).find((r) => r.armour === row.armour && r.rating === row.rating);
    const piece = recs['ARMO:' + fidOf(row.armour)];
    const dnam = piece && !(piece.flags & DELETED) && piece.subs.find((s) => s.t === 'DNAM');
    return !!m && !!dnam && dnam.b.readUInt32LE(0) === row.rating * 100;
  });
}

// #4650. Every armour piece armourMaterials names wins here carrying the
// material keyword its crafting menu group and its warmth are read from.
const armourPieces = (policy.armourMaterials || {}).pieces || [];
for (const row of armourPieces) {
  yesR(row.name + ' (' + row.armour + ') carries ' + row.keyword, () => {
    const m = (manifest.armourMaterials || []).find((r) => r.armour === row.armour && r.keyword === row.keyword);
    const piece = recs['ARMO:' + fidOf(row.armour)];
    if (!m || !piece || piece.flags & DELETED) { return false; }
    const kw = fidOf(m.keywordId);
    const ids = piece.subs.filter((s) => s.t === 'KWDA').map((s) => {
      const out = [];
      for (let i = 0; i + 4 <= s.b.length; i += 4) { out.push(s.b.readUInt32LE(i)); }
      return out;
    }).flat();
    const size = piece.subs.find((s) => s.t === 'KSIZ');
    return kw !== null && ids.indexOf(kw) >= 0 && size && size.b.readUInt32LE(0) === ids.length;
  });
}

// ---------------------------------------------------------------- A
const cut = catalogue.npcs.filter((r) => !r.keep && r.ref !== '14:Skyrim.esm');
const lists = manifest.refs;
const listed = {};
let twice = 0;
for (const k of ['disabled', 'deleted', 'alreadyOff', 'corpseKept', 'heldByServer']) {
  for (const d of (lists[k] || [])) { if (listed[d]) { twice++; } listed[d] = k; }
}
yes('A1 the catalogue cuts ' + cut.length + ' placed actors, and each is in exactly one of the manifest\'s lists',
    twice === 0 && cut.every((r) => listed[r.ref]) && Object.keys(listed).length === cut.length);
const corpses = cut.filter((r) => r.reason === 'Authored corpse, not a living encounter' &&
                              listed[r.ref] !== 'deleted' && listed[r.ref] !== 'alreadyOff' && listed[r.ref] !== 'heldByServer');
if (policy.corpses.action === 'keep') {
  yes('A2 the policy keeps the authored corpses, and those ' + corpses.length + ' are the only ones left on',
      lists.corpseKept.length === corpses.length && corpses.every((r) => listed[r.ref] === 'corpseKept'));
} else if (policy.corpses.action === 'remove-scenery') {
  // Build-LastPlugin verifies the actual live dependencies against the source
  // plugins. Independently check that this policy partitions the catalogue and
  // that the plugin has no override disabling a body the manifest preserves.
  const corpseRefs = new Set(corpses.map((r) => r.ref));
  yes('A2 the scenery policy cuts unneeded bodies and leaves a protected subset of the authored corpses',
      lists.corpseKept.length > 0 && lists.corpseKept.length < corpseRefs.size &&
      lists.corpseKept.every((ref) => corpseRefs.has(ref) && !recs['ACHR:' + fidOf(ref)]) &&
      corpses.every((r) => listed[r.ref] === 'corpseKept' || listed[r.ref] === 'disabled'));
} else if (policy.corpses.action === 'remove-all') {
  yes('A2 all pre-placed dead actors are removed, including the previously scripted ones',
      corpses.length > 0 && lists.corpseKept.length === 0 &&
      corpses.every((r) => listed[r.ref] === 'disabled') &&
      ['861a1:Skyrim.esm', '6c6ce:WindhelmSSE.esp'].every((ref) => listed[ref] === 'disabled'));
  const models = manifest.corpseModelsOff || [];
  yes('A2b corpse models include Geirmund, with the mod quest objects listed separately',
      models.includes('a6075:Skyrim.esm') && models.length === manifest.floorItems.byType['corpse model'] &&
      new Set(models).size === models.length &&
      JSON.stringify(manifest.questSatchels) === JSON.stringify(['10e4c6:Arena - Markarth Side.esp', '6c6c9:WindhelmSSE.esp']));
  yesR('A2c corpse models are disabled in the plugin, including the Geirmund container', () =>
    models.every((ref) => {
      const record = recs['REFR:' + fidOf(ref)];
      return record && (record.flags & DISABLED) && !(record.flags & DELETED) &&
        record.subs.every((field) => ['EDID', 'NAME', 'DATA'].includes(field.t));
    }));
  yesR('A2d satchels preserve the quest alias, enable parent and both items from Tedril', () => {
    const [relic, tedril] = manifest.questSatchels.map((ref) => recs['REFR:' + fidOf(ref)]);
    const bag = recs['CONT:' + fidOf('ff3:Thornswood-Last.esp')];
    const field = (r, tag) => r.subs.find((s) => s.t === tag)?.b;
    return relic && tedril && bag && !((relic.flags | tedril.flags | bag.flags) & (DISABLED | DELETED)) &&
      field(relic, 'NAME').readUInt32LE() === fidOf('acd6f:Skyrim.esm') &&
      field(relic, 'XESP').readUInt32LE() === fidOf('113607:Arena - Markarth Side.esp') &&
      field(tedril, 'NAME').readUInt32LE() === bag.fid && !field(tedril, 'VMAD') &&
      field(bag, 'COCT').readUInt32LE() === 2 &&
      JSON.stringify(bag.subs.filter((s) => s.t === 'CNTO').map((s) => [s.b.readUInt32LE(), s.b.readUInt32LE(4)])) ===
        JSON.stringify([[fidOf('6c6d0:WindhelmSSE.esp'), 1], [fidOf('2cec2e:WindhelmSSE.esp'), 1]]);
  });
} else {
  yes('A2 the corpse policy is recognized', false);
}
let off = 0, bad = [];
for (const d of lists.disabled) {
  const f = fidOf(d);
  const r = f === null ? null : recs['ACHR:' + f];
  const tags = r ? r.subs.map((s) => s.t).join(',') : '';
  if (r && (r.flags & DISABLED) && !(r.flags & DELETED) && (tags === 'NAME,DATA' || tags === 'EDID,NAME,DATA')) { off++; } else { bad.push(d); }
}
yesR('A3 all ' + lists.disabled.length + ' switched off: initially disabled, keeping only their base and place, ' +
    'with no enable parent, script or link that could switch one on' + (bad.length ? ' (not: ' + bad.slice(0, 5).join(', ') + ')' : ''),
    () => off === lists.disabled.length && lists.disabled.length > 0);
// #7482: a kept spot drawn from a leveled list places the creature the
// catalogue picked for it, as the winning record with only its base changed.
const picked = (manifest.leveledSpots || {}).picked || [];
const wanted = catalogue.npcs.filter((r) => r.keep && r.listBase && r.base !== r.listBase);
const pickedBy = {};
for (const p of picked) { pickedBy[p.ref] = p; }
yes('A6 the leveled spots the manifest lists (' + picked.length + ') are the ones the catalogue picked a creature for',
    picked.length === wanted.length &&
    wanted.every((r) => pickedBy[r.ref] && pickedBy[r.ref].draws === r.base && pickedBy[r.ref].list === r.listBase));
let pbad = [];
for (const p of picked) {
  const r = recs['ACHR:' + fidOf(p.ref)];
  const name = r ? r.subs.find((s) => s.t === 'NAME') : null;
  // Its base is the picked creature, or this plugin's own copy of the
  // spot's head NPC whose templates lead to it (#9465).
  let base = name ? name.b.readUInt32LE(0) : null;
  const seen = new Set();
  while (base !== null && (base >>> 24) === masters.length && !seen.has(base)) {
    seen.add(base);
    const head = recs['NPC_:' + base];
    const tplt = head ? head.subs.find((s) => s.t === 'TPLT') : null;
    base = tplt ? tplt.b.readUInt32LE(0) : null;
  }
  // Switched off like every kept actor (#8886): the server makes it from
  // the catalogue, so the game's own copy never stands, and nothing (no
  // enable parent) can switch it on.
  if (!r || !(r.flags & DISABLED) || (r.flags & DELETED) || r.subs.some((s) => s.t === 'XESP') ||
      !name || name.b.readUInt32LE(0) !== fidOf(p.base || p.draws) ||
      base !== fidOf(p.draws)) { pbad.push(p.ref); }
}
yesR('A7 each leveled spot is in the plugin, switched off with no enable parent (#8886), its base the picked creature or a copy of its head leading to it' +
    (pbad.length ? ' (not: ' + pbad.slice(0, 5).join(', ') + ')' : ''), () => pbad.length === 0);
// #8886: every other placement the catalogue keeps, switched off the same
// way; the server makes them.
const keptOff = ((manifest.keptOff || {}).refs) || [];
const kbad = keptOff.filter((ref) => {
  const r = recs['ACHR:' + fidOf(ref)];
  return !r || !(r.flags & DISABLED) || (r.flags & DELETED) || r.subs.some((s) => s.t === 'XESP');
});
yesR('A8 the ' + keptOff.length + ' kept placements are in the plugin, switched off with no enable parent' +
    (kbad.length ? ' (not: ' + kbad.slice(0, 5).join(', ') + ')' : ''), () => keptOff.length > 0 && kbad.length === 0);
const achr = Object.keys(recs).filter((k) => k.startsWith('ACHR:')).length;
// A leveled spot is a kept actor too, so it is in keptOff with the rest (#8886).
const placedRefs = new Set(lists.disabled.concat(keptOff));
const keptRefs = new Set(keptOff);
yesR('A4 the plugin switches off nothing else and places no other actor: ' + achr + ' placed actors, ' +
    lists.disabled.length + ' cut and ' + keptOff.length + ' kept, ' + picked.length + ' of them leveled spots',
    () => achr === placedRefs.size && placedRefs.size === lists.disabled.length + keptOff.length && picked.every((p) => keptRefs.has(p.ref)));
const guard = catalogue.npcs.find((r) => r.name === 'Whiterun Guard' && !r.keep && listed[r.ref] === 'disabled');
yes('A5 a cut Whiterun guard is among them' + (guard ? ' (' + guard.ref + ')' : ''), !!guard);

// ---------------------------------------------------------------- Q
const qrecs = Object.keys(recs).filter((k) => k.startsWith('QUST:')).map((k) => recs[k]);
const stopped = manifest.quests.stopped, kept = manifest.quests.kept, modStopped = manifest.quests.modStopped;
// The mods' quests stopped because somebody in them speaks (#9995). A build
// made before that step lists none.
const talkStopped = manifest.quests.talkStopped || [];
const propped = manifest.questScriptProperties || [];
const werewolfQuest = 'e46:Skyrim.esm';
const stoppedQuests = stopped.concat(modStopped, talkStopped);
const contentQuests = stoppedQuests.concat(propped).map((q) => q.quest).concat(werewolfQuest);
yesR('Q1 the plugin overrides only stopped quests, quest script properties, and the werewolf voice quest',
    () => qrecs.length === contentQuests.length &&
    contentQuests.every((quest) => recs['QUST:' + fidOf(quest)]));
const stoppedFids = new Set(stoppedQuests.map((q) => fidOf(q.quest)));
let qbad = [];
for (const r of qrecs.filter((x) => stoppedFids.has(x.fid))) {
  const t = r.subs.map((s) => s.t);
  const dnam = r.subs.find((s) => s.t === 'DNAM').b;
  const n = t.indexOf('NEXT');
  if ((dnam.readUInt16LE(0) & 1) || n < 0 || t.lastIndexOf('NEXT') !== n || !r.subs[n + 1] ||
      r.subs[n + 1].t !== 'CTDA' || !r.subs[n + 1].b.equals(NEVER_TRUE)) { qbad.push(r.fid.toString(16)); }
}
yesR('Q2 stopped quests never start with the game and their first Story Manager condition is never true' +
    (qbad.length ? ' (not: ' + qbad.slice(0, 5).join(', ') + ')' : ''), () => qbad.length === 0);
yes('Q3 the vanilla list holds only vanilla quests', stopped.every((q) => VANILLA.indexOf(q.quest.split(':')[1].toLowerCase()) >= 0));
const modPolicy = (policy.modQuestsStopped || []).map((q) => q.quest + ' ' + q.edid);
yes('Q3b the mod quests stopped are exactly the policy\'s ' + modPolicy.length + ', none of them vanilla',
    JSON.stringify(modStopped.map((q) => q.quest + ' ' + q.edid)) === JSON.stringify(modPolicy) &&
    modStopped.every((q) => VANILLA.indexOf(q.quest.split(':')[1].toLowerCase()) < 0));
yes('Q3f the ' + talkStopped.length + ' quests stopped for their spoken lines are mods\' and in no other list (#9995)',
    talkStopped.every((q) => VANILLA.indexOf(q.quest.split(':')[1].toLowerCase()) < 0 &&
      !modStopped.some((m) => m.quest === q.quest)));
const decided = ['13eb3:Skyrim.esm', '17f01:Skyrim.esm', '68d73:Skyrim.esm', '750ba:Skyrim.esm', '5a6dc:Skyrim.esm',
  'bcc94:Skyrim.esm', '1aa70:Dawnguard.esm', '38566:Dragonborn.esm', '39f82:Skyrim.esm', 'fc1a2:Skyrim.esm',
  '13e06:Skyrim.esm', 'eafd5:Skyrim.esm', '2ba16:Skyrim.esm', '2c09:Dawnguard.esm', '16e02:Dragonborn.esm'];
yes('Q3c Patrick\'s 12 Oct answers: barter, carriages, followers, courier and the start-up quests are stopped (15)',
    decided.every((d) => stopped.some((q) => q.quest === d)));
yes('Q3d ...and the creature voices are the only quests kept',
    kept.length > 0 && kept.every((q) => q.edid.startsWith('CreatureDialogue')));
yesR('Q3e the werewolf quest keeps its voice fields without vanilla perk stages', () => {
  const voice = recs['QUST:' + fidOf(werewolfQuest)];
  return kept.some((q) => q.quest === werewolfQuest) && voice &&
    voice.subs.map((subrecord) => subrecord.t).join(',') === 'EDID,FULL,DNAM,CTDA,NEXT,ANAM';
});
const keptNames = policy.questsKept.map((q) => q.quest);
yes('Q4 every quest the policy keeps is kept (' + keptNames.length + ' by name)',
    keptNames.every((k) => kept.some((q) => q.quest === k)));
yesR('Q4b and none of them is in the plugin', () => keptNames.every((k) => !recs['QUST:' + fidOf(k)]));
const prefixes = Object.keys(policy.questEditorIdPrefixesKept || {});
yes('Q5 and nothing else is kept: the rest are kept by the policy\'s editor id prefixes (' + prefixes.join(', ') + ')',
    kept.every((q) => keptNames.indexOf(q.quest) >= 0 || prefixes.some((p) => q.edid.startsWith(p))) &&
    stopped.every((q) => !prefixes.some((p) => q.edid.startsWith(p))));
const gate = stopped.find((q) => q.quest === 'd1984:Skyrim.esm');
yes('Q6 the Whiterun gate guard\'s quest, DialogueWhiterunGuardGateStop, is stopped', !!gate && gate.edid === 'DialogueWhiterunGuardGateStop');

// ---------------------------------------------------------------- G
const arrive = manifest.arrivalTalk;
const stoppedSet = new Set(stoppedQuests.map((q) => q.quest));
yes('G1 every quest with gate, door or arrival talk (' + arrive.length + ', vanilla and the mods\') is stopped',
    arrive.length > 0 && arrive.every((r) => stoppedSet.has(r.quest)));
const wr = manifest.arrivalTalk.find((r) => r.quest === 'd1984:Skyrim.esm');
yes('G2 the Whiterun gate is found by its door\'s script', !!wr && wr.why.indexOf('a door names it') >= 0);
const riften = stopped.find((q) => q.edid === 'DialogueRiftenGateGuards');
yes('G3 Riften\'s gate guards are stopped too', !!riften);

// ---------------------------------------------------------------- S
const inOrder = catalogue.loadOrder.some((r) => r.name === NAME);
const calls = /api\.setNpcPlacementExclusions\(/.test(gm);
if (inOrder) {
  yes('S1 the plugin is in the servers\' load order, so the gamemode no longer hands the server its own cut list',
      !calls && !/"cut":\[/.test(gm));
} else {
  yes('S1 the plugin is not in the servers\' load order yet, so the gamemode still hands the server the cut list',
      calls);
}
if (inOrder) {
  const lastRow = catalogue.loadOrder[catalogue.loadOrder.length - 1];
  yes('S3 the catalogue lists it last, at the bytes the manifest names (rebuild the catalogue after the plugin)',
      lastRow.name === NAME && lastRow.sha256 === manifest.plugin.sha256);
}
const pop = fs.readFileSync(POP_TOOL, 'utf8');
yes('S2 the catalogue does not read this plugin\'s records, which are made from it',
    /LAST_PLUGIN = 'Thornswood-Last\.esp'/.test(pop) && /if name\.lower\(\) == LAST_PLUGIN\.lower\(\):\r?\n(?:.*\r?\n)?\s+continue/.test(pop) &&
    /C\.place_holds\(tables, place_rules\(policy\)\)/.test(pop));

// ---------------------------------------------------------------- B
const built = manifest.builtAgainst || [];
yes('B1 the manifest records the bytes of every plugin it was built against, in load order (' + built.length + ')',
    JSON.stringify(built.map((r) => r.name)) === JSON.stringify(manifest.loadOrder) &&
    built.every((r) => /^[0-9a-f]{64}$/.test(r.sha256) && r.size > 0));
const record = JSON.parse(fs.readFileSync(COLLECTION, 'utf8'));
const rec = {};
for (const r of record.plugins) { rec[r.name.toLowerCase()] = r; }
const other = built.filter((r) => r.name !== 'Thornswood-Content.esp' &&
  !(rec[r.name.toLowerCase()] && rec[r.name.toLowerCase()].sha256.toLowerCase() === r.sha256 && rec[r.name.toLowerCase()].size === r.size));
yes('B2 every plugin but ours is the collection\'s own bytes, revision ' + record.revision +
    (other.length ? ' (not: ' + other.slice(0, 4).map((r) => r.name).join(', ') + '; rebuild the plugin for this revision)' : ''),
    other.length === 0);
const contentRow = built.find((r) => r.name === 'Thornswood-Content.esp');
yes('B3 and the content plugin is the repository\'s (after a content change, run scripts/mods/Rebuild-ContentTables.ps1)',
    !!contentRow && contentRow.sha256 === crypto.createHash('sha256').update(fs.readFileSync(CONTENT)).digest('hex'));

// #4176: B2 looks from the built files to the release. A new plugin absent
// from both builders needs the opposite check, even without a game installed.
function missingPlugins(order) {
  const names = new Set(order.map((r) => r.name.toLowerCase()));
  return record.plugins.filter((r) => !names.has(r.name.toLowerCase())).map((r) => r.name);
}
const absentFromLast = missingPlugins(built);
const absentFromCatalogue = missingPlugins(catalogue.loadOrder);
yes('B4 the last plugin used every collection plugin' +
    (absentFromLast.length ? ' (rebuild the last plugin for ' + absentFromLast.join(', ') + ')' : ''),
    absentFromLast.length === 0);
yes('B5 the NPC catalogue used every collection plugin' +
    (absentFromCatalogue.length ? ' (rebuild the NPC catalogue for ' + absentFromCatalogue.join(', ') + ')' : ''),
    absentFromCatalogue.length === 0);

// ---------------------------------------------------------------- rebuild
function python(args) {
  for (const exe of ['python', 'py', 'python3']) {
    const p = spawnSync(exe, args, { encoding: 'utf8', maxBuffer: 1 << 26 });
    if (!p.error) { return p; }
  }
  return null;
}
const data = process.env.THORNSWOOD_DATA || 'C:\\Thornswood\\Game\\Data';
if (fs.existsSync(path.join(data, 'Skyrim.esm'))) {
  const run = python([TOOL, '--check', '--data', data]);
  const said = run ? run.stdout + run.stderr : '';
  if (run && /is not the bytes npc-population\.json was built from|is not the repository's game\/content copy/.test(said)) {
    console.log('SKIP  R1: the game at ' + data + ' is not the catalogue\'s load order:');
    console.log(said.split('\n').filter((l) => /^\s+\S/.test(l)).slice(0, 5).join('\n'));
  } else {
    yes('R1 rebuilt from the game at ' + data + ', it is the committed plugin and manifest, and it reads back ' +
        'with no cut actor able to show and no cut quest able to start', !!run && run.status === 0);
    if (!run || run.status !== 0) { console.log(said); }
  }
} else {
  console.log('SKIP  R1: no game at ' + data + ' (a machine with the game rebuilds the plugin)');
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
