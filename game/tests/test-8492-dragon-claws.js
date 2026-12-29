// test-8492-dragon-claws.js
//
// #8492. Seven of Skyrim's claw doors had no key: their claws lie loose in the
// world, and the last plugin switches off every loose item (#3077). Now what
// lies there is an activator that gives each character the claw once.
//
// Runs the dragon claws block of game/gamemode.js, with the property block's
// own standStation, over a small world:
//   T  the table: every claw is quest-bound, asked of the server first, and
//      made by the content plugin's topic under the id the table names;
//   S  where they stand: in the room and pose the table says, in every tier
//      copy of the room, once, and the same ones after a restart;
//   P  a press: the claw once for each character, only within reach, and any
//      other thing left alone;
//   G  the pedestal: its gate opens at the first press of somebody who has the
//      claw, never twice, a restart between or not, and in a tier copy it is the copy's own pedestal; a
//      pedestal with traps and no gate goes off once for each claw taken.
//
//     node game/tests/test-8492-dragon-claws.js
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const standInEngine = require('../../tests/stand-in-engine');
const { createQuestItemPolicy } = require('../quest-items');
const REPO = path.join(__dirname, '..', '..');
const gm = fs.readFileSync(path.join(REPO, 'game', 'gamemode.js'), 'utf8').replace(/\r/g, '');
const TIERS = JSON.parse(fs.readFileSync(path.join(REPO, 'game', 'data', 'dungeon-tiers.json'), 'utf8')).places;

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function slice(start, end) {
  const a = gm.indexOf(start), b = a < 0 ? -1 : gm.indexOf(end, a);
  return b > a ? gm.slice(a, b + end.length) : '';
}
const BLOCK = slice('// ==== thornswood dragon claws ====', '// ==== end thornswood dragon claws ====');
const TABLE = slice('const DRAGON_CLAWS = {', '\n};');
const STAND = ['refSelf(id)', 'refCall(fn, id, args)', 'refStands(id, baseDesc, cell)', 'refAt(id, baseDesc, cell, pos, turn)',
  'placedBase(desc)', 'moveOnto(id, anchor, pos)', 'loadBenchRefs()', 'standStation(site, row)'].map((name) => {
  const line = gm.slice(gm.indexOf('  function ' + name + ' {')).split('\n')[0];
  return /\}$/.test(line) ? line : slice('  function ' + name + ' {', '\n  }\n');
});
yes('the claws block, its table and standStation are in the built gamemode', !!BLOCK && !!TABLE && STAND.every(Boolean));
if (!BLOCK || !TABLE || !STAND.every(Boolean)) { done(); return; }
const CLAWS = new Function(TABLE + '\nreturn DRAGON_CLAWS;')();
const KEYS = Object.keys(CLAWS), NEW = KEYS.filter((k) => k !== 'ivory');

// ------------------------------------------------------------------ the world
const PLUGINS = ['Skyrim.esm', 'Thornswood-Content.esp', 'Thornswood-Last.esp'];
function idOf(desc) {
  const m = /^([0-9a-f]+):(.+)$/i.exec(String(desc || ''));
  const at = m ? PLUGINS.findIndex((p) => p.toLowerCase() === m[2].toLowerCase()) : -1;
  return at < 0 ? 0 : (at * 0x1000000) + parseInt(m[1], 16);
}
function descOf(id) {
  return id >= 0xff000000 ? (id - 0xff000000).toString(16) : (id & 0xffffff).toString(16) + ':' + PLUGINS[id >>> 24];
}
// The copy map the box builds (DUNGEON_COPY_REFS), for the things the claws are stood beside.
const COPY_REFS = {}, COPIES = [];
let made = 0x700000;
for (const key of KEYS) {
  const row = CLAWS[key];
  for (const place of TIERS.filter((p) => p.cells.includes(row.cell))) {
    for (const tier of Object.keys(place.copies || {})) {
      const beside = (made++).toString(16) + ':Thornswood-Content.esp';
      (COPY_REFS[row.beside.toLowerCase()] = COPY_REFS[row.beside.toLowerCase()] || {})[tier] = beside;
      COPIES.push({ key, tier, cell: place.copies[tier].cells[row.cell], beside });
    }
  }
}
const PEDESTAL_BASE = '75d2b:Skyrim.esm', PEDESTAL_AT = { iron: [-439, -4731, 6762], ruby: [-2672, 8496, -252], glass: [1536, 9152, 1152] };
function newWorld() {
  const w = { refs: {}, activated: [], said: [], saved: {}, moved: 0, packs: {}, taken: {}, next: 0xff000001 };
  function put(desc, baseDesc, cell, pos) { w.refs[idOf(desc)] = { baseDesc, worldOrCellDesc: cell, pos, angle: [0, 0, 0] }; }
  for (const key of KEYS) {
    const row = CLAWS[key];
    put(row.beside, 'aaa:Skyrim.esm', row.cell, [10, 20, 30]);
    if (row.pedestal) { put(row.pedestal, PEDESTAL_BASE, row.cell, PEDESTAL_AT[key]); }
  }
  for (const c of COPIES) {
    put(c.beside, 'aaa:Skyrim.esm', c.cell, [10, 20, 30]);
    if (CLAWS[c.key].pedestal) {
      c.pedestal = (parseInt(c.beside, 16) + 0x1000).toString(16) + ':Thornswood-Content.esp';
      // Something else at the same spot, which is not the pedestal.
      put((parseInt(c.beside, 16) + 0x2000).toString(16) + ':Thornswood-Content.esp', 'bbb:Skyrim.esm', c.cell, PEDESTAL_AT[c.key]);
      put(c.pedestal, PEDESTAL_BASE, c.cell, PEDESTAL_AT[c.key]);
    }
  }
  w.mp = standInEngine({
    getDescFromId: descOf, getIdFromDesc: idOf,
    lookupEspmRecordById: () => ({ record: {} }),
    get: (id, key) => { if (!w.refs[id]) { throw new Error('no form ' + id.toString(16)); } return w.refs[id][key]; },
    place: (base) => { const id = w.next++; w.refs[id] = { baseDesc: descOf(base), worldOrCellDesc: '3c:Skyrim.esm', pos: [0, 0, 0], angle: [0, 0, 0] }; return id; },
    getNeighborsByPosition: (cell) => Object.keys(w.refs).map(Number).filter((id) => w.refs[id].worldOrCellDesc === cell),
    set: (id, key, value) => { w.refs[id][key] = value; },
    makeProperty: () => {},
    callPapyrusFunction: (how, type, fn, self, args) => {
      const id = self.desc.includes(':') ? idOf(self.desc) : 0xff000000 + parseInt(self.desc, 16), me = w.refs[id];
      if (fn === 'SetAngle') { me.angle = args.slice(0, 3); return; }
      if (fn === 'MoveTo') {
        const to = w.refs[idOf(args[0].desc)]; w.moved++;
        me.worldOrCellDesc = to.worldOrCellDesc; me.pos = [0, 1, 2].map((i) => to.pos[i] + args[i + 1]); return;
      }
      if (fn === 'Activate') { w.activated.push({ id, by: args[0].desc, childrenOnly: args[1] }); return; }
      throw new Error('unexpected Papyrus ' + fn);
    }
  });
  return w;
}
function boot(w, globals) {
  const box = Object.assign({
    __thornswoodDungeonLoot: { TIER_PLACES: TIERS },
    __thornswoodPlacedScripts: {
      lookup: (id) => (w.refs[id] ? { id } : null), fieldsOf: (res) => [res.id], u32: (id) => id,
      globalOf: (res, id) => idOf(w.refs[id].baseDesc) },
    // custom-quests.ts' takeClaw, which test-1621 runs whole: once for each character.
    __thornswoodQuests: { takeClaw: (actor, row, inReach) => {
      const had = (w.taken[actor] = w.taken[actor] || {})[row.kept];
      if (w.full) { return { held: false, given: false, line: 'busy' }; }
      if (had) { return { held: true, given: false, line: 'already' }; }
      if (!inReach()) { return { held: false, given: false, line: 'far' }; }
      w.taken[actor][row.kept] = true; return { held: true, given: true, line: 'given' };
    } }
  }, globals || {});
  const log = [];
  const code = 'const benchRead = { doc: JSON.parse(JSON.stringify(saved)) }, WOODWORKING_BENCHES = {}, STATIONS_THE_SERVER_STANDS = {}, roomStations = {};\n' +
    'function plog() { log.push([].slice.call(arguments).join(" ")); }\n' +
    'function saveBenchRefs() { Object.assign(saved, benchRefs); }\n' + STAND.join('\n') +
    '\nvar benchRefs = loadBenchRefs();\nglobalThis.__thornswoodProperty = { standStation: standStation };\n' + TABLE + '\n' + BLOCK;
  new Function('globalThis', 'mp', 'idOf', 'say', 'withinResourceReach', 'DUNGEON_COPY_REFS', 'console', 'saved', 'log', code)(
    box, w.mp, idOf, (actor, line) => w.said.push(line), (actor) => actor !== 'far', COPY_REFS,
    { log: (line) => log.push(line) }, w.saved, log);
  return { claws: box.__thornswoodClaws, box, log };
}
const refOf = (w, name) => w.refs[w.saved[name]];
const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.01);

// ------------------------------------------------------------------ T
const policy = createQuestItemPolicy(standInEngine({ getDescFromId: descOf }));
yes('T1 the seven claws of #8492 and Folgunthur\'s, each with its own item, base and mark', NEW.length === 7 &&
  ['claw', 'base', 'kept', 'name'].every((f) => new Set(KEYS.map((k) => CLAWS[k][f])).size === 8));
yes('T2 each is quest-bound: never sold, dropped or stored', KEYS.every((k) => policy.blocked(idOf(CLAWS[k].claw))));
yes('T3 a gate is named only where a pedestal opens it', KEYS.every((k) => !CLAWS[k].gate || !!CLAWS[k].pedestal));
const python = ['python3', 'python', 'py'].find((exe) => !spawnSync(exe, ['--version']).error);
const ids = python ? spawnSync(python, [path.join(REPO, 'scripts', 'mods', 'content_ids.py')].concat(
  NEW.map((k) => 'ThornswoodTake' + k[0].toUpperCase() + k.slice(1) + 'Claw')), { encoding: 'utf8' }).stdout : '';
const topic = fs.readFileSync(path.join(REPO, 'scripts', 'mods', 'content_records', 'dragon_claws.py'), 'utf8');
yes('T4 the content plugin makes what lies there, under the id the table names', NEW.every((k) => {
  const name = k[0].toUpperCase() + k.slice(1);
  return topic.includes("('" + name + "', 'RuinsDragonClaw" + name) &&
    ids.split(/\r?\n/).some((l) => l.includes('ThornswoodTake' + name + 'Claw') && l.trim().endsWith(CLAWS[k].base));
}));

// ------------------------------------------------------------------ S
const w = newWorld();
let run = boot(w);
yes('S1 every claw stands in its room, at its spot, in the pose Skyrim gives it', NEW.every((k) => {
  const r = refOf(w, 'claw:' + k), row = CLAWS[k];
  return r && r.baseDesc === row.base && r.worldOrCellDesc === row.cell && same(r.pos, row.pos) && same(r.angle, row.angle);
}));
yes('S2 and in every tier copy of its room: four of Dead Men\'s Respite, one of Folgunthur (' + COPIES.length + ')',
  COPIES.filter((c) => c.key === 'ruby').length === 4 && COPIES.filter((c) => c.key === 'ivory').length === 1 &&
  COPIES.every((c) => {
    const r = refOf(w, 'claw:' + c.key + ':' + c.tier);
    return r && r.baseDesc === CLAWS[c.key].base && r.worldOrCellDesc === c.cell && same(r.pos, CLAWS[c.key].pos);
  }));
yes('S3 Folgunthur\'s own is the last plugin\'s, so none is stood there', !w.saved['claw:ivory']);
const count = Object.keys(w.refs).length, moved = w.moved;
run = boot(w);
yes('S4 after a restart the same ones stand, and none is made or moved', Object.keys(w.refs).length === count && w.moved === moved);
// The real copy map, when this machine has a content build.
const MAP = path.join(REPO, 'game', 'gamemode-tables', 'DUNGEON_COPY_REFS.json');
if (fs.existsSync(MAP)) {
  const real = JSON.parse(fs.readFileSync(MAP, 'utf8'));
  yes('S5 the built copy map holds what each copy\'s claw is stood beside',
    COPIES.every((c) => !!(real[CLAWS[c.key].beside.toLowerCase()] || {})[c.tier]));
} else { console.log('SKIP  S5: no content build here'); }

// ------------------------------------------------------------------ P and G
const press = (actor, name) => run.claws.pressed(actor, w.saved[name], refOf(w, name).baseDesc);
yes('P1 a press on anything else is not this block\'s', run.claws.pressed('ann', 5, 'aaa:Skyrim.esm') === false);
yes('P2 out of reach gives nothing, and the engine still does nothing with the press',
  press('far', 'claw:ruby') === true && !w.said.length && !w.activated.length);
yes('P3 a claw with no pedestal is given, and sets nothing off',
  press('ann', 'claw:coral') === true && w.said.join() === 'given' && !w.activated.length);

w.full = true; press('ann', 'claw:ruby'); w.full = false;
yes('G1 a press that could not give the claw opens no gate', !w.activated.length);
press('ann', 'claw:ruby');
yes('G2 taking the ruby claw activates its pedestal\'s children, once, and says a gate opened', w.activated.length === 1 &&
  w.activated[0].id === idOf(CLAWS.ruby.pedestal) && w.activated[0].childrenOnly === true && /gate grinds open/.test(w.said[w.said.length - 1]));
press('bob', 'claw:ruby'); press('ann', 'claw:ruby');
yes('G3 nobody\'s later press touches the open gate', w.activated.length === 1 && !/gate/.test(w.said[w.said.length - 1]));
run = boot(w);
press('ann', 'claw:ruby');
yes('G4 nor after a restart, which keeps the gate open: a second activation would shut it', w.activated.length === 1);
// A server whose claw was taken before anybody's press could open the gate.
const had = newWorld();
had.taken.ann = { rubyClaw: true };
run = boot(had);
run.claws.pressed('ann', had.saved['claw:ruby'], refOf(had, 'claw:ruby').baseDesc);
yes('G5 somebody who has the claw already opens a gate that is still shut', had.activated.length === 1);
run = boot(w);
w.activated = [];
const copies = COPIES.filter((c) => c.key === 'ruby');
copies.forEach((c) => { press('ann', 'claw:ruby:' + c.tier); press('ann', 'claw:ruby:' + c.tier); });
yes('G6 in each tier copy it is that copy\'s own pedestal, once',
  w.activated.map((a) => a.id).join() === copies.map((c) => idOf(c.pedestal)).join());
// The dungeon rests and its puzzles are put back (dungeon-rest.ts): the gates are shut again.
run.claws.roomsBack([CLAWS.ruby.cell.toLowerCase(), copies[0].cell.toLowerCase()]);
w.activated = [];
press('bob', 'claw:ruby'); press('bob', 'claw:ruby'); copies.forEach((c) => press('ann', 'claw:ruby:' + c.tier));
yes('G8 once its room is put back a gate opens again, once, and no other room\'s does',
  w.activated.map((a) => a.id).join() === [idOf(CLAWS.ruby.pedestal), idOf(copies[0].pedestal)].join());
w.activated = [];
press('ann', 'claw:iron'); press('ann', 'claw:iron'); press('bob', 'claw:iron');
yes('G7 Valthume\'s flamethrowers go off once for each claw taken', w.activated.map((a) => a.id).join() ===
  [CLAWS.iron.pedestal, CLAWS.iron.pedestal].map(idOf).join());
done();
