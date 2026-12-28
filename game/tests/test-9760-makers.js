// test-9760-makers.js
//
//     node game/tests/test-9760-makers.js
//
// #9760. Inputs of the restored recipes had no maker. Patrick, 22 December
// 2026, A on the page (q-9760-missing-ingredients), each as numbered there.
// This proves the ones built in the gamemode and its builders:
//
//   A  the Sleeping Tree's sap spigot (the plant aed89 and the activator
//      e1fc1) is a Gatherer's spot at expert: an expert Gatherer takes Sleeping
//      Tree Sap off it through the gatherer's gate and ladder, a lower one is
//      told the rank, and it waits the ranked wait after
//   B  the hunt builder, run against a small Data folder made here:
//        B1 a troll also gives a Troll Skull, to an expert Hunter, and its
//           own rank is its fat's, as before
//        B2 a chicken also gives Hawk Feathers, at the body's own rank
//        B3 a ghost that is not an animal and leaves DeathItemGhost is a row
//           at expert, giving its ectoplasm
//        B4 a ghost with the Is Ghost flag, and a person who leaves nothing,
//           are not rows
//   C  the carcass panel shows a part above the Hunter's rank with the rank
//      it takes and does not give it; an expert takes it
//   D  the item sources table reads a part's own rank
//   E  the eight recipes that ask for a Human Heart or Dragon Scales are cut
//      since the first pass, with Patrick's reason
//   F  the Daedra Heart is a Conjuration Mage's, at master, at the writing desk
//
// Nothing outside a temporary folder is written.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');

const ROOT = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const gmText = fs.readFileSync(path.join(ROOT, 'game', 'gamemode.js'), 'utf8');
const src = require('../../tests/gamemode-tables.js').joined(gmText).split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function liftFn(name) {
  const a = src.indexOf('\nfunction ' + name + '(');
  if (a < 0) { return null; }
  const open = src.indexOf('{', a);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') { depth++; }
    else if (src[i] === '}') { depth--; if (!depth) { return src.slice(a + 1, i + 1); } }
  }
  return null;
}
function table(name) {
  const m = new RegExp('^(?:var|const) ' + name + ' = (?:\\{[^\\n]*\\};$|\\{[\\s\\S]*?^\\};)', 'm').exec(src);
  return m ? m[0] : null;
}

// ---- A. the sap spigot -------------------------------------------------------
const SAP = 'aed90:Skyrim.esm';
const SPIGOTS = ['aed89:Skyrim.esm', 'e1fc1:Skyrim.esm'];
let racks = null;
try { racks = new Function(table('RACKS_BY_HAND') + '\nreturn RACKS_BY_HAND;')(); } catch (e) { racks = null; }
for (const base of SPIGOTS) {
  const r = racks && racks[base];
  yes('A1 the spigot ' + base + ' is the gatherer\'s at expert and gives Sleeping Tree Sap',
    !!r && r.owner === 'gatherer' && r.rank === 'expert' && r.produce === SAP && r.name === 'Sleeping Tree Sap' && r.press === 'spigot');
}
const parts = ['FISH_TUNING', 'GAME_BY_BASE', 'GAME_TUNING', 'RACKS_BY_HAND', 'RACK_OWNERS'].map(table)
  .concat(['isGame', 'rackOf', 'game'].map(liftFn));
yes('A0 the rack tables and game() are in the gamemode', parts.every(Boolean));
const rec = { gates: [], ladders: [], given: [], credited: [] };
let step = 2;
const stock = {
  readyAt: {},
  left: function (ref) { return Math.max(0, (this.readyAt[ref] || 0) - 1000); },
  take: function (ref, span, grant) {
    if (this.left(ref) > 0) { return { ok: false }; }
    const was = this.readyAt[ref];
    this.readyAt[ref] = 1000 + span;
    if (grant() === false) { this.readyAt[ref] = was; return { ok: false }; }
    return { ok: true };
  }
};
let api = null;
try {
  api = new Function('globalThis', 'withinResourceReach', 'classGate', 'rankStep', 'rankWord',
    'RANK_LADDER', 'randInt', 'addItemsAtomic', 'creditWork', 'waitWord', 'listItems',
    "'use strict';\n" + 'function economyGathered() { }\n' + parts.join('\n') + '\nreturn { game: game, isGame: isGame };')(
    { __thornswoodResourceStock: stock }, function () { return true; },
    function (a, verb) { rec.gates.push(verb); return null; },
    function (a, ladder) { rec.ladders.push(ladder); return step; },
    function (r) { return 'an ' + r; },
    ['novice', 'advanced', 'expert', 'master'],
    function (lo) { return lo; },
    function (a, goods) { rec.given.push(goods[0]); return true; },
    function (a, key) { rec.credited.push(key); return null; },
    function (s) { return Math.round(s / 60) + ' minutes'; },
    function () { return []; });
} catch (e) { console.log('      would not build: ' + e.message); }
if (api) {
  yes('A2 both spigots are presses the chain answers', SPIGOTS.every(api.isGame));
  step = 1;
  const low = api.game(0x14, 0x601, SPIGOTS[0]);
  yes('A3 an advanced Gatherer is told the rank and given nothing: "' + low + '"',
    low === 'This sap spigot takes an expert Gatherer. Work what you can until you are one.' && rec.given.length === 0);
  step = 2;
  const said = api.game(0x14, 0x601, SPIGOTS[0]);
  yes('A4 an expert Gatherer takes the sap: "' + said + '"',
    said === 'You take 1 Sleeping Tree Sap off the sap spigot.' && rec.given.length === 1 && rec.given[0].item === SAP);
  yes('A5 through the gatherer\'s gate and ladder, counted as gathering',
    rec.gates.every(function (g) { return g === 'harvest'; }) && rec.ladders.every(function (l) { return l === 'gatherer'; }) &&
    rec.credited.join() === 'harvest');
  yes('A6 then it waits the expert hour', api.game(0x15, 0x601, SPIGOTS[0]) === 'This one is picked clean for now. 60 minutes to go.');
}

// ---- B. the hunt builder -----------------------------------------------------
const script = fs.readFileSync(path.join(ROOT, 'scripts', 'dev', 'Build-HuntTable.ps1'), 'utf8');
function sub(tag, body) {
  const h = Buffer.alloc(6); h.write(tag, 0, 'ascii'); h.writeUInt16LE(body.length, 4);
  return Buffer.concat([h, body]);
}
function rc(tag, fid, subs) {
  const body = Buffer.concat(subs);
  const h = Buffer.alloc(24); h.write(tag, 0, 'ascii'); h.writeUInt32LE(body.length, 4); h.writeUInt32LE(fid, 12);
  if (tag === 'NPC_' && rc.flags) { h.writeUInt32LE(0, 8); }
  return Buffer.concat([h, body]);
}
function grup(label, recs) {
  const body = Buffer.concat(recs);
  const h = Buffer.alloc(24); h.write('GRUP', 0, 'ascii'); h.writeUInt32LE(body.length + 24, 4); h.write(label, 8, 'ascii');
  return Buffer.concat([h, body]);
}
function z(s) { return Buffer.from(s + '\0', 'ascii'); }
function u32(n) { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0, 0); return b; }
function header(masters) {
  const hedr = Buffer.alloc(12); hedr.writeFloatLE(1.7, 0);
  const subs = [sub('HEDR', hedr)];
  for (const m of masters || []) { subs.push(sub('MAST', z(m)), sub('DATA', Buffer.alloc(8))); }
  return rc('TES4', 0, subs);
}
function npc(fid, edid, o) {
  const acbs = Buffer.alloc(24); acbs.writeUInt32LE((o.flags || 0) >>> 0, 0);
  const subs = [sub('EDID', z(edid))];
  if (o.full) { subs.push(sub('FULL', z(o.full))); }
  subs.push(sub('ACBS', acbs));
  if (o.inam) { subs.push(sub('INAM', u32(o.inam))); }
  subs.push(sub('RNAM', u32(o.race)), sub('CNAM', u32(0x900)));
  return rc('NPC_', fid, subs);
}
function lvl(fid, edid, entries) {
  const subs = [sub('EDID', z(edid)), sub('LVLD', Buffer.from([0])), sub('LVLF', Buffer.from([0x04]))];
  for (const e of entries) {
    const o = Buffer.alloc(12); o.writeUInt16LE(1, 0); o.writeUInt32LE(e, 4); o.writeUInt16LE(1, 8);
    subs.push(sub('LVLO', o));
  }
  return rc('LVLI', fid, subs);
}
function item(tag, fid, edid, name, value) {
  const d = Buffer.alloc(8); d.writeUInt32LE(value, 0); d.writeFloatLE(0.5, 4);
  return rc(tag, fid, [sub('EDID', z(edid)), sub('FULL', z(name)), sub('DATA', d)]);
}
function race(fid, edid, name, kws) {
  return rc('RACE', fid, [sub('EDID', z(edid)), sub('FULL', z(name)), sub('KWDA', Buffer.concat(kws.map(u32)))]);
}
const GHOST_SPELLS = ['GhostAbility', 'GhostAbilityFire', 'GhostAbilityFireNoAlpha', 'GhostAbilityFrost',
  'GhostAbilityNew', 'GhostAbilityStorm', 'GhostAbilityViolet'];
const EXTRA_RACES = ['TrollRace', 'TrollFrostRace', 'DLC1TrollRaceArmored', 'DLC1TrollFrostRaceArmored', 'ChickenRace'];
const K_ANIMAL = 0x100, K_NPC = 0x101;
const R_NORD = 0x202, R_NETCH = 0x203, R_TROLL = 0x210, R_CHICKEN = 0x214;
const I_FAT = 0x300, I_ECTO = 0x301, I_BREAST = 0x302, I_FEATHERS = 0x310, I_SKULL = 0x311;
const D_TROLL = 0x400, D_GHOST = 0x401, D_CHICKEN = 0x402;
const IS_GHOST = 0x20000000;
// the race and the item WORKED_RACES names (#5038), which a run stops without
const R_WEREWOLF = 0x220, I_PELT = 0xfe6a9;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-9760-'));
try {
  const data = path.join(tmp, 'Data');
  fs.mkdirSync(data);
  fs.writeFileSync(path.join(data, 'Skyrim.esm'), Buffer.concat([header(),
    grup('KYWD', [rc('KYWD', K_ANIMAL, [sub('EDID', z('ActorTypeAnimal'))]), rc('KYWD', K_NPC, [sub('EDID', z('ActorTypeNPC'))])]),
    grup('SPEL', GHOST_SPELLS.map(function (s, i) { return rc('SPEL', 0x600 + i, [sub('EDID', z(s))]); })),
    grup('RACE', [race(R_NORD, 'NordRace', 'Nord', [K_NPC]), race(R_NETCH, 'DLC2NetchRace', 'Netch', [K_ANIMAL]),
      race(0x204, 'C06WolfSpiritRace', 'Wolf', [K_ANIMAL]), race(R_WEREWOLF, 'WerewolfBeastRace', 'Werewolf', [])]
      .concat(EXTRA_RACES.map(function (r, i) { return race(0x210 + i, r, r === 'ChickenRace' ? 'Chicken' : 'Troll', [K_ANIMAL]); }))),
    grup('INGR', [item('INGR', I_FAT, 'TrollFat', 'Troll Fat', 15), item('INGR', I_ECTO, 'Ectoplasm', 'Ectoplasm', 25),
      item('INGR', I_BREAST, 'FoodChicken', 'Raw Chicken', 3), item('INGR', I_FEATHERS, 'HawkFeathers', 'Hawk Feathers', 15)]),
    grup('MISC', [item('MISC', I_SKULL, 'BoneTrollSkull01', 'Troll Skull', 0), item('MISC', I_PELT, 'TestWerewolfPelt', 'Werewolf Pelt', 100)]),
    grup('LVLI', [lvl(D_TROLL, 'DeathItemTroll', [I_FAT]), lvl(D_GHOST, 'DeathItemGhost', [I_ECTO]),
      lvl(D_CHICKEN, 'DeathItemChicken', [I_BREAST])]),
    grup('NPC_', [
      npc(0x500, 'TestTroll', { race: R_TROLL, inam: D_TROLL }),
      npc(0x501, 'TestChicken', { race: R_CHICKEN, inam: D_CHICKEN }),
      npc(0x502, 'TestGhost', { race: R_NORD, inam: D_GHOST, full: 'Ghost' }),
      npc(0x503, 'TestUnstruckGhost', { race: R_NORD, inam: D_GHOST, full: 'Ghost', flags: IS_GHOST }),
      npc(0x504, 'TestNord', { race: R_NORD, full: 'Nord' })])]));
  ['Update.esm', 'Dawnguard.esm', 'HearthFires.esm'].forEach(function (m) { fs.writeFileSync(path.join(data, m), header()); });
  // DLC2EncNetchTest is named in LEFT_OUT, and a knob that names nothing stops the run
  fs.writeFileSync(path.join(data, 'Dragonborn.esm'), Buffer.concat([header(['Skyrim.esm']),
    grup('NPC_', [npc(0x0102173b, 'DLC2EncNetchTest', { race: R_NETCH, inam: D_TROLL, full: 'Netch' })])]));
  const pluginsTxt = path.join(tmp, 'plugins.txt');
  fs.writeFileSync(pluginsTxt, '# Automatically generated by Vortex\r\n');
  const repo = path.join(tmp, 'repo');
  fs.mkdirSync(path.join(repo, 'scripts', 'dev'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'game', 'data'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'records'), { recursive: true });
  const ps1 = path.join(repo, 'scripts', 'dev', 'Build-HuntTable.ps1');
  fs.writeFileSync(ps1, script);
  ['OwnPlugins.ps1', 'GamemodeTables.ps1'].forEach(function (f) {
    fs.copyFileSync(path.join(ROOT, 'scripts', 'dev', f), path.join(repo, 'scripts', 'dev', f));
  });
  fs.copyFileSync(path.join(ROOT, 'records', 'update-creation-club.json'), path.join(repo, 'records', 'update-creation-club.json'));
  const out = path.join(repo, 'game', 'data', 'hunts.json');
  const ver = cp.spawnSync('pwsh', ['--version'], { encoding: 'utf8' });
  yes('B0 pwsh is on this machine, so the hunt builder can be run', !ver.error && ver.status === 0);
  if (!ver.error && ver.status === 0) {
    const r = cp.spawnSync('pwsh', ['-NoProfile', '-File', ps1, '-Data', data, '-PluginList', pluginsTxt, '-Out', out],
      { encoding: 'utf8', timeout: 170000 });
    const said = String(r.stdout || '') + String(r.stderr || '');
    yes('B0 a run against the small Data folder writes the table (exit ' + r.status + ')', r.status === 0 && /wrote .*hunts\.json/.test(said));
    if (r.status !== 0) { console.log(said.split('\n').filter(function (l) { return /FAIL|rror/.test(l); }).slice(0, 20).join('\n')); }
    let doc = null;
    try { doc = JSON.parse(fs.readFileSync(out, 'utf8')); } catch (e) { doc = null; }
    if (doc && doc.hunts) {
      function row(fid) { return doc.hunts[fid.toString(16) + ':Skyrim.esm'] || { gives: [] }; }
      function give(fid, it) { return row(fid).gives.filter(function (g) { return g.item === it.toString(16) + ':Skyrim.esm'; })[0] || null; }
      const skull = give(0x500, I_SKULL);
      yes('B1 a troll gives its fat and a Troll Skull, the skull to an expert Hunter (' + JSON.stringify(skull) + ')',
        !!give(0x500, I_FAT) && !!skull && skull.rank === 'expert' && skull.count === 1 && skull.chance === undefined);
      yes('B1b the troll\'s own rank is still its fat\'s: advanced', row(0x500).rank === 'advanced');
      const feathers = give(0x501, I_FEATHERS);
      yes('B2 a chicken gives Hawk Feathers at its own rank (' + JSON.stringify(feathers) + ')',
        !!give(0x501, I_BREAST) && !!feathers && feathers.rank === undefined && row(0x501).rank === 'novice');
      yes('B3 a ghost that is no animal is a row at expert, giving its ectoplasm',
        row(0x502).rank === 'expert' && row(0x502).name === 'Ghost' && !!give(0x502, I_ECTO) &&
        doc.detail['502:Skyrim.esm'].deathEdid === 'DeathItemGhost');
      yes('B4 an Is Ghost ghost and a person who leaves nothing are not rows, and the run names the ghost',
        !doc.hunts['503:Skyrim.esm'] && !doc.hunts['504:Skyrim.esm'] && /never lie as a body[^\n]*TestUnstruckGhost/.test(said));
    } else {
      yes('B0 the table parses', false);
    }
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// ---- C. the carcass panel ----------------------------------------------------
const begin = gmText.indexOf('// CARCASS WORK BEGIN'), end = gmText.indexOf('// CARCASS WORK END');
yes('C0 the carcass block is in the built gamemode', begin >= 0 && end > begin);
if (begin >= 0 && end > begin) {
  const box = { JSON, Math, Number, Object, String, Array };
  vm.createContext(box);
  vm.runInContext(gmText.slice(begin, end), box);
  const TROLL = { name: 'Troll', gives: [{ item: 'fat:Skyrim.esm', name: 'Troll Fat' },
    { item: 'skull:Skyrim.esm', name: 'Troll Skull', rank: 'expert' }] };
  function world(rank) {
    const w = { time: 1000, timers: [], said: [], views: {}, given: {}, stockState: { dressed: true, steps: [] } };
    w.stock = {
      steps() { return JSON.parse(JSON.stringify(w.stockState)); },
      dress() { return { ok: false }; },
      part(ref, name, grant) {
        if (w.stockState.steps.indexOf(name) >= 0) return { ok: false };
        if (grant() === false) return { ok: false };
        w.stockState.steps.push(name); return { ok: true };
      }
    };
    w.env = {
      mp: standInEngine({ makeProperty() {}, set(id, key, v) { if (key === 'thornswoodCarcassView') w.views[id] = v; }, lookupEspmRecordById() { return {}; } }),
      now: () => w.time, setTimeout(fn, ms) { w.timers.push({ at: w.time + ms, fn }); }, state: { asked: {}, busy: {}, shownAt: 0 },
      stock: () => w.stock, hunts: {}, foods: {},
      gate() { return { body: TROLL, pair: [1, 1] }; },
      idOf: () => 1,
      give(actorId, goods) { goods.forEach((g) => { w.given[g.item] = (w.given[g.item] || 0) + g.count; }); return true; },
      gathered() {}, credit() { return ''; }, activity() {}, rankStep: () => rank,
      raceOf: () => 'TrollRace', randInt: (lo) => lo, saidInOrder: (p) => p.join(' and '),
      say(actorId, text) { w.said.push(text); }, log() {}
    };
    w.work = box.createCarcassWork(w.env);
    w.run = function (ms) {
      const until = w.time + ms;
      for (;;) {
        w.timers.sort((x, y) => x.at - y.at);
        if (!w.timers.length || w.timers[0].at > until) break;
        const t = w.timers.shift(); w.time = Math.max(w.time, t.at); t.fn();
      }
      w.time = until;
    };
    w.cmd = (what) => w.work.command(['/carcass', what], 7, 7, () => {});
    w.row = (s) => (w.views[7].steps || []).filter((x) => x.step === s)[0] || {};
    return w;
  }
  const adv = world(1);
  adv.work.open(7, 99, 'troll:Skyrim.esm');
  yes('C1 an advanced Hunter sees the skull with the rank it takes (' + JSON.stringify(adv.row('harvest').parts) + ')',
    JSON.stringify(adv.row('harvest').parts) === JSON.stringify(['Troll Fat', 'Troll Skull (expert Hunter)']) && adv.row('harvest').can === true);
  adv.cmd('harvest'); adv.run(60000);
  yes('C2 and takes the fat and not the skull (' + adv.said.slice(-1)[0] + ')',
    adv.given['fat:Skyrim.esm'] === 1 && !adv.given['skull:Skyrim.esm']);
  const exp = world(2);
  exp.work.open(7, 99, 'troll:Skyrim.esm');
  yes('C3 an expert sees both plainly', JSON.stringify(exp.row('harvest').parts) === JSON.stringify(['Troll Fat', 'Troll Skull']));
  exp.cmd('harvest'); exp.run(60000);
  yes('C4 and takes both', exp.given['fat:Skyrim.esm'] === 1 && exp.given['skull:Skyrim.esm'] === 1);
}

// ---- D. the item sources -----------------------------------------------------
const sources = fs.readFileSync(path.join(ROOT, 'scripts', 'dev', 'Build-ItemSources.js'), 'utf8');
yes('D1 the item sources table gives a hunt part its own rank where it has one',
  /by: 'hunter', rank: part\.rank \|\| h\.rank/.test(sources));

// ---- E. the cuts -------------------------------------------------------------
const cutJs = fs.readFileSync(path.join(ROOT, 'scripts', 'dev', 'Write-CutItems.js'), 'utf8');
const HEART = ['21479:Hothtrooper44_ArmorCompilation.esp', '2147d:Hothtrooper44_ArmorCompilation.esp',
  '272fc:Immersive Weapons.esp', '272fd:Immersive Weapons.esp', '478d2:Immersive Weapons.esp'];
const SCALES = ['23914:Hothtrooper44_ArmorCompilation.esp', '23916:Hothtrooper44_ArmorCompilation.esp',
  '23917:Hothtrooper44_ArmorCompilation.esp'];
yes('E1 the five recipes that ask for a Human Heart are cut since the first pass',
  HEART.every(function (id) { return cutJs.indexOf("'" + id + "': HUMAN_HEART,") >= 0; }));
yes('E2 the three that ask for Dragon Scales are too',
  SCALES.every(function (id) { return cutJs.indexOf("'" + id + "': DRAGON_SCALES,") >= 0; }));
yes('E3 each reason names Patrick\'s decision', /const HUMAN_HEART = [^;]*Patrick, 22 December 2026/.test(cutJs) &&
  /const DRAGON_SCALES = [^;]*Patrick, 22 December 2026/.test(cutJs));

// ---- F. the Daedra Heart -----------------------------------------------------
const topic = fs.readFileSync(path.join(ROOT, 'scripts', 'mods', 'content_records', 'daedra_heart.py'), 'utf8');
yes('F1 the content topic makes Skyrim\'s Daedra Heart at the writing desk',
  /DAEDRA_HEART = 0x0003AD5B/.test(topic) && /c\.cobj\(c\.own_id\(edid\), edid, inputs, DAEDRA_HEART, c\.WRITING_DESK_KEYWORD\)/.test(topic));
const owners = JSON.parse(fs.readFileSync(path.join(ROOT, 'records', 'recipe-owners.json'), 'utf8'));
const o = owners.owner.ThornswoodRecipeDaedraHeart, k = owners.rank.ThornswoodRecipeDaedraHeart;
yes('F2 it is a Conjuration Mage\'s, at master', !!o && o.Owner === 'Mage' && o.Half === 'Conjuration' && !!k && k.Rank === 'master');

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
