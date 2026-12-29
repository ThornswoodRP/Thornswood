'use strict';
/*
  test-mechanics-dungeons.js

  Built dungeons: the Server Mechanics package's dungeons, ported onto
  Thornswood (Patrick, 14 Dec 2026: the server spawns the enemies, anybody
  may build a dungeon, and the panels are plain HTML in game/ui). The
  dungeons block runs on a pretend server here, with a fake mp, a files map
  for private/ and the chat block's roles. What it holds to:

    A  load: no file is an empty store with the package's default themes
       and loot tiers; the monster policy is the package's.
    B  building: anybody makes a draft where they stand, adds enemy points
       and picks a reward chest with E; the file is written each time.
    C  refusals: another person's dungeon, a stale revision, a sixth draft,
       an unknown kind, a thing that is not a chest, a chest that belongs to
       somebody, a theme that does not fit, turning on before the walk or
       with somebody inside, the admin lines for a builder, and a failed
       write that changes nothing.
    V  the walk: the builder's own game is asked about each point and chest
       they come near, with the size of the monster that waits there; a
       point with no room is left out and the panel says why; the proof is
       written, and the world's own enemies near a point are listed to be
       switched off (#10574).
    S  spawning: somebody coming in starts a run, the chests are emptied and
       marked, the server places the pool's creatures two a tick with the
       dungeon's tier and its markers, up to the alive cap.
    Z  the zone title: coming in sends the name, tier and count; a kill
       moves the count; leaving sends nothing.
    K  the clear: the chest stays shut until every enemy is down, then the
       run's grant is rolled once, put in, opened, and the cooldown starts;
       the spoils block does not pay its pile in that chest; after the
       cooldown with nobody inside the run ends and the chests are emptied.
    T  the tier copies (#8100): a dungeon over a place of the tier table runs
       each tier in its own rooms, the copy's for a higher one, at once.
    O  closed and opened by staff (#10484), and one they shut down.
    P  persistence: a restart reads the file back, a live enemy becomes a
       suspended one and its body is taken away, a dead one counts as
       defeated; a file that does not read turns the block off and is kept.
    E  the engine natives: used when the fork has them, stubbed otherwise.
    W  the wiring: build order, /dungeons in the command router and the
       chat words, the chest press before spoils, the front's overlay list,
       cap and focus lines, the ui README, no custom packets but the walk's.
    U  the page: the panel and the zone title in game/ui/thornswood-dungeons.js.

    node game/tests/test-mechanics-dungeons.js

  Read only.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const ROOT = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split(String.fromCharCode(13)).join('');
const makePage = require('../../tests/fixtures/panel-page');

let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
function slice(src, a, b) {
  const i = src.indexOf(a);
  if (i < 0) return null;
  const j = src.indexOf(b, i);
  return j < 0 ? null : src.slice(i, j + b.length);
}

const gm = read('game/gamemode.js');
const BLOCK = slice(gm, '// ==== thornswood dungeons ====', '// ==== end thornswood dungeons ====');
yes('the dungeons block is in the built gamemode', !!BLOCK);

const ADMIN = 1, STAFF = 2, BUILDER = 3, OTHER = 4;
const ACTOR = { 1: 0xff000001, 2: 0xff000002, 3: 0xff000003, 4: 0xff000004 };
const CAVE = '1a2b3:Skyrim.esm';           // an interior cell
const OUTSIDE = '3c:Skyrim.esm';           // Tamriel
const FILE = 'private/dungeons.json';
const CHEST = 0x000c0001, CHEST2 = 0x000c0002, OWNED = 0x000c0003, DOOR = 0x000c0004, VANILLA = 0x000abcde;
const CHEST_BASE = 0x000c0de0, DOOR_BASE = 0x000d0000;
const FIREWOOD = 0x6f993;
// #8100: the tier 2 copy of the cave in the content plugin, its chest and the enemy it switches off.
const COPY_CELL = '200000:Thornswood-Content.esp';
const COPY_CHEST = 0x05200010, COPY_VANILLA = 0x05200011;

function bytes(s) { return Array.from(s).map((c) => c.charCodeAt(0)).concat([0]); }

/* The block on one pretend server. world is kept between rigs: a restart keeps the changeforms. */
function rig(files, world, extra) {
  files = files || {};
  world = world || { props: {}, placed: 0 };
  extra = extra || {};
  const props = world.props;
  // The builder's game: every challenge a walk sent it, answered at once with
  // room for all, unless a check holds the answer back and gives its own.
  const game = { asked: [], hold: false };
  const told = [], placed = [], destroyed = [], tiers = [], combat = [], rewards = [];
  const box = { console: { log: function () {} }, Math: Math, JSON: JSON, Date: Date, Map: Map, Set: Set };
  box.globalThis = box;
  box.__thornswoodCommandRoles = {
    admin: (pid) => pid === ADMIN,
    staff: (pid) => pid === ADMIN || pid === STAFF,
    playtester: () => false
  };
  box.__thornswoodToProfile = (pid, text) => told.push({ pid, text });
  const fakeFs = {
    readFileSync: (f) => { if (!(f in files)) { const e = new Error('no file'); e.code = 'ENOENT'; throw e; } return files[f]; },
    mkdirSync: () => {}
  };
  box.require = (name) => name === 'fs' ? fakeFs : require(name);
  const desc = (id) => (id >>> 0) >= 0xff000000 ? (id >>> 0).toString(16)
    : (id & 0xffffff).toString(16) + ((id >>> 24) === 5 ? ':Thornswood-Content.esp' : ':Skyrim.esm');
  const idOf = (d) => {
    const m = /^([0-9a-f]+)(?::(Skyrim\.esm|Thornswood-Content\.esp))?$/i.exec(String(d));
    return m ? (/content/i.test(m[2] || '') ? 0x05000000 : 0) + parseInt(m[1], 16) : 0;
  };
  const records = {};
  records[CHEST_BASE] = { type: 'CONT', flags: 0, fields: [{ type: 'EDID', data: bytes('TreasDraugrChest') }] };
  records[CHEST] = { type: 'REFR', flags: 0, fields: [] };
  records[CHEST2] = { type: 'REFR', flags: 0, fields: [] };
  records[OWNED] = { type: 'REFR', flags: 0, fields: [{ type: 'XOWN', data: [1, 2, 3, 4] }] };
  records[DOOR_BASE] = { type: 'DOOR', flags: 0, fields: [] };
  // As Thornswood-Last.esp places every enemy the server makes: initially disabled, 0x800 (#8886).
  records[VANILLA] = { type: 'ACHR', flags: 0x800, fields: [] };
  records[FIREWOOD] = { type: 'MISC', flags: 0, fields: [] };
  records[COPY_CHEST] = { type: 'REFR', flags: 0, fields: [] };
  records[COPY_VANILLA] = { type: 'ACHR', flags: 0x800, fields: [] };
  props[COPY_CHEST + ':baseDesc'] = desc(CHEST_BASE);
  props[COPY_CHEST + ':worldOrCellDesc'] = COPY_CELL; props[COPY_CHEST + ':pos'] = [600, 0, 10];
  if (!(COPY_VANILLA + ':type' in props)) {
    props[COPY_VANILLA + ':type'] = 'MpActor'; props[COPY_VANILLA + ':worldOrCellDesc'] = COPY_CELL; props[COPY_VANILLA + ':pos'] = [0, 120, 0];
    props[COPY_VANILLA + ':baseDesc'] = '23ab7:Skyrim.esm';
  }
  records[0x41fb5] = records[0x23ab7] = records[0x23aba] = { type: 'NPC_', flags: 0, fields: [] };
  props[CHEST + ':baseDesc'] = desc(CHEST_BASE);
  props[CHEST2 + ':baseDesc'] = desc(CHEST_BASE);
  props[OWNED + ':baseDesc'] = desc(CHEST_BASE);
  props[DOOR + ':baseDesc'] = desc(DOOR_BASE);
  props[CHEST + ':worldOrCellDesc'] = CAVE; props[CHEST + ':pos'] = [600, 0, 10];
  props[CHEST2 + ':worldOrCellDesc'] = CAVE; props[CHEST2 + ':pos'] = [900, 200, 10];
  props[OWNED + ':worldOrCellDesc'] = CAVE; props[OWNED + ':pos'] = [100, 100, 10];
  if (!(VANILLA + ':type' in props)) {
    props[VANILLA + ':type'] = 'MpActor'; props[VANILLA + ':worldOrCellDesc'] = CAVE; props[VANILLA + ':pos'] = [0, 120, 0];
    props[VANILLA + ':baseDesc'] = '23ab7:Skyrim.esm';
  }
  for (const p in ACTOR) {
    props[ACTOR[p] + ':type'] = 'MpActor';
    if (!(ACTOR[p] + ':worldOrCellDesc' in props)) { props[ACTOR[p] + ':worldOrCellDesc'] = OUTSIDE; props[ACTOR[p] + ':pos'] = [0, 0, 0]; }
    props[ACTOR[p] + ':appearance'] = { name: ['', 'Ada', 'Sten', 'Bryn', 'Orla'][p] };
  }
  box.mp = standInEngine({
    makeProperty: function () {},
    getServerSettings: () => ({ privDir: 'private' }),
    get: (id, key) => {
      if (id === 0 && key === 'onlinePlayers') return [ACTOR[1], ACTOR[2], ACTOR[3], ACTOR[4]];
      if (key === 'profileId') { for (const p in ACTOR) if (ACTOR[p] === id) return Number(p); return 0; }
      const v = props[id + ':' + key];
      return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
    },
    set: (id, key, v) => { props[id + ':' + key] = v === undefined || v === null ? v : JSON.parse(JSON.stringify(v)); },
    writeFileWhole: (f, text) => { if (box.failWrite) throw new Error('disk full'); files[f] = text; },
    getIdFromDesc: idOf,
    getDescFromId: desc,
    lookupEspmRecordById: (id) => records[id] ? { record: records[id] } : null,
    getEspmLoadOrder: () => world.loadOrder || ['Skyrim.esm', 'Update.esm', 'Thornswood.esp'],
    getNeighborsByPosition: () => [VANILLA, ACTOR[3]],
    place: (base) => {
      const id = 0xff100000 + (++world.placed);
      placed.push({ id, base });
      props[id + ':type'] = 'MpActor'; props[id + ':baseDesc'] = desc(base);
      return id;
    },
    destroyActor: (id) => { destroyed.push(id); delete props[id + ':type']; },
    setNpcDifficultyTier: (id, t) => tiers.push({ id, t }),
    getNpcAIState: () => ({}),
    getUserByActor: (id) => (id >>> 0) - 0xff000000 + 100,
    getUserActor: (user) => 0xff000000 + user - 100,
    isConnected: () => true,
    sendCustomPacket: (user, json) => {
      const c = JSON.parse(json);
      game.asked.push({ user, c });
      if (!game.hold) {
        r.answer(c.probes.map((x) => x.kind === 'chest' ? { id: x.id, status: 'valid', reason: 'reachable_chest' }
          : { id: x.id, status: 'valid', reason: 'checked', groundZ: x.pos[2] }));
      }
    }
  }, { without: ['getPersistenceCapabilities'].concat(extra.reward ? [] : ['configureDungeonReward'], extra.combat ? [] : ['setNpcCombatStats']) });
  if (extra.reward) { box.mp.configureDungeonReward = (id, cmd) => rewards.push({ id, cmd: JSON.parse(cmd) }); }
  if (extra.combat) { box.mp.setNpcCombatStats = (id, s) => combat.push({ id, s: JSON.parse(s) }); }
  box.removeSpawned = (id) => { destroyed.push(id); delete props[id + ':type']; };
  box.serverRunId = () => 'run-1';
  box.setInterval = () => 0; box.clearInterval = () => {};
  box.guard = (n, f) => f; box.log = () => {};
  box.WORLDSPACES = new Set([OUTSIDE]);
  box.BUILDING_BY_DOOR = { 'a1:Skyrim.esm': CAVE, 'a2:Skyrim.esm': 'ab:Skyrim.esm', 'a3:Skyrim.esm': 'cd:Skyrim.esm' };
  box.BUILDING_NAME = { [CAVE]: 'Bleak Falls Barrow', 'ab:Skyrim.esm': 'Embershard Mine', 'cd:Skyrim.esm': 'Riverwood Inn' };
  box.__thornswoodDungeonLoot = { tierOf: (c) => (c === CAVE.toLowerCase() ? 2 : c === 'ab:skyrim.esm' ? 1 : 0) };
  if (extra.copies) {
    // game/data/dungeon-tiers.json's row for the cave, and the table Build-DungeonCopyRefs.py writes.
    box.__thornswoodDungeonLoot.TIER_PLACES = [{ name: 'Bleak Falls Barrow', tiers: [1, 2], cells: [CAVE],
      copies: { 2: { first: '200000', cells: { [CAVE]: COPY_CELL } } } }];
    box.DUNGEON_COPY_REFS = { [desc(CHEST).toLowerCase()]: { 2: desc(COPY_CHEST) }, [desc(VANILLA).toLowerCase()]: { 2: desc(COPY_VANILLA) } };
  }
  vm.createContext(box);
  vm.runInContext(BLOCK, box);
  const D = box.__thornswoodDungeons;
  const r = { box, files, world, props, told, placed, destroyed, tiers, combat, rewards, D, game };
  /* What dungeonValidationService sends back for the last challenge. */
  r.answer = (results, more) => {
    const last = game.asked[game.asked.length - 1];
    const say = Object.assign({ token: last.c.token, results: results }, more || {});
    const user = say.user || last.user; delete say.user;
    box.__thornswoodCustomPackets.ownerPanelDungeonProbeResult(user, 'ownerPanelDungeonProbeResult', say);
  };
  r.say = (pid, line) => D.command(line.split(/\s+/), ACTOR[pid], pid, box.__thornswoodToProfile);
  r.view = (pid) => props[ACTOR[pid] + ':thornswoodDungeons'];
  r.zone = (pid) => props[ACTOR[pid] + ':thornswoodDungeonZone'];
  r.at = (pid, cell, pos) => { props[ACTOR[pid] + ':worldOrCellDesc'] = cell; props[ACTOR[pid] + ':pos'] = pos; };
  r.doc = () => JSON.parse(files[FILE]);
  r.def = (id) => D.engine.definitions.get(id);
  r.run = (id) => D.engine.runs.get(id);
  return r;
}

let r = null;
if (BLOCK) {
  try { r = rig(); } catch (e) { console.log('  (' + (e && e.stack || e) + ')'); }
}
yes('the block runs on a pretend server', !!r && !!r.D);

if (r && r.D) {
  const D = r.D;
  let now = Date.now();
  // ------------------------------------------------------------ A: load
  {
    yes('A1 no file is an empty store, no error, and nothing is written yet',
      D.engine.definitions.size === 0 && !D.store.error && !(FILE in r.files));
    yes('A2 the default themes are the package\'s three, the Dwemer one for Dwarven ruins only',
      D.store.content.themes.map((t) => t.id).join(',') === 'dwemer,undead,cave' &&
      D.store.content.themes.find((t) => t.id === 'dwemer').dwarvenOnly === true);
    yes('A3 the default loot tiers are 1 to 3, 90% full, firewood when nothing rolls',
      D.store.content.lootTiers.map((t) => t.tier).join(',') === '1,2,3' &&
      D.store.content.lootTiers.every((t) => t.chest.fillChance === 0.9 && t.chest.fallback.baseId === FIREWOOD && t.chest.fallback.count === 1));
    yes('A4 the monster policy: no people, no Dragon Priest, Dwemer machines only in a Dwarven ruin',
      !D.monsterAllowed('bandit_chief', 'cave') && !D.monsterAllowed('dragon_priest', 'nordic_ruin') &&
      !D.monsterAllowed('dwarven_spider', 'cave') && D.monsterAllowed('dwarven_spider', 'dwarven_ruin') && D.monsterAllowed('skeever', 'cave'));
    yes('A5 every monster in the pools has a Thornswood record',
      Object.keys(D.DEFAULT_POOLS).every((k) => D.DEFAULT_POOLS[k].every((m) => !!D.MONSTERS[m] && /^[0-9a-f]+:Skyrim\.esm$/.test(D.MONSTERS[m].base))));
    yes('A6 a boss is 1.5 times and an elite 1.2 times the dungeon\'s multipliers',
      (() => { const d = { monsterOverrides: {}, healthMultiplier: 2, damageMultiplier: 1 };
        const b = D.resolveCombat(d, 'troll', 'boss'), e = D.resolveCombat(d, 'troll', 'elite');
        return b.healthMultiplier === 3 && b.damageMultiplier === 1.5 && e.healthMultiplier === 2.4; })());
    const a = D.seededRandom('x'), b = D.seededRandom('x');
    yes('A7 the seeded roll is the same every time', a() === b() && a() === b());
  }

  // ------------------------------------------------------------ B: building
  let id = null;
  {
    r.at(BUILDER, CAVE, [0, 0, 0]);
    r.say(BUILDER, '/dungeons create cave Frost Hollow');
    const v = r.view(BUILDER);
    id = v && v.detail && v.detail.id;
    const d = id && r.def(id);
    yes('B1 somebody with no role makes a draft where they stand', !!d && d.owner.profile === BUILDER && d.owner.name === 'Bryn' &&
      d.name === 'Frost Hollow' && d.kind === 'cave' && !d.enabled && !d.verified && d.home.cell === CAVE);
    yes('B2 the panel says so, owns it and shows it', !!v && v.ok && v.open && v.detail.mine && v.detail.may && /Made Frost Hollow/.test(v.said));
    yes('B3 the draft is written whole to private/dungeons.json', !!r.files[FILE] && r.doc().definitions.length === 1 && r.doc().version === 1);
    yes('B4 a cave takes the cave pool', d && d.monsters.join(',') === 'frostbite_spider,skeever,troll' && d.themeId === 'cave');
    r.say(BUILDER, '/dungeons point ' + id + ' ' + d.revision + ' normal');
    r.at(BUILDER, CAVE, [800, 0, 0]);
    r.say(BUILDER, '/dungeons point ' + id + ' ' + r.def(id).revision + ' boss');
    const d2 = r.def(id);
    yes('B5 each point is an enemy where the builder stood, in its own section joined to the last',
      d2.slots.length === 2 && d2.slots[0].pos[0] === 0 && d2.slots[1].pos[0] === 800 && d2.slots[1].role === 'boss' &&
      d2.segments.length === 2 && d2.segments[0].neighbors.indexOf('p2') >= 0 && d2.segments[1].neighbors.indexOf('p1') >= 0 &&
      d2.segments.every((s) => s.interior === true && s.cell === CAVE));
    yes('B6 a boss point takes the pool\'s boss when it has one, and the troll is never a plain point',
      d2.slots[0].monsterKey !== '' && d2.slots.every((s) => d2.monsters.indexOf(s.monsterKey) >= 0));
    r.say(BUILDER, '/dungeons chest ' + id + ' ' + d2.revision);
    yes('B7 Add a chest arms the next press and the panel says to press E', r.view(BUILDER).detail.picking && /Press E/.test(r.view(BUILDER).said));
    yes('B8 pressing a door while armed lets the door open and stays armed', D.pressed(ACTOR[BUILDER], DOOR) === '' && r.view(BUILDER).detail.picking);
    const held = D.pressed(ACTOR[BUILDER], CHEST);
    const d3 = r.def(id);
    yes('B9 pressing a chest while armed takes it as a reward chest and holds the press',
      held === 'held' && d3.chests.length === 1 && d3.chests[0].id === 'c0001:Skyrim.esm' && d3.chests[0].kind === 'chest' &&
      d3.chests[0].cell === CAVE && !r.view(BUILDER).detail.picking);
    yes('B10 a changed layout needs a walk', !d3.verified && d3.warnings.indexOf('native_geometry_validation_required') >= 0);
  }

  // ------------------------------------------------------------ C: refusals
  {
    const rev = () => r.def(id).revision;
    const before = r.files[FILE];
    r.at(OTHER, CAVE, [0, 0, 0]);
    r.say(OTHER, '/dungeons point ' + id + ' ' + rev() + ' normal');
    yes('C1 somebody else cannot change your dungeon', /not yours/.test(r.view(OTHER).said) && !r.view(OTHER).ok && r.def(id).slots.length === 2);
    r.say(BUILDER, '/dungeons point ' + id + ' 1 normal');
    yes('C2 a stale revision is refused', /changed since the panel was drawn/.test(r.view(BUILDER).said) && r.def(id).slots.length === 2);
    r.say(BUILDER, '/dungeons enable ' + id + ' ' + rev());
    yes('C3 a dungeon cannot be turned on before its walk', /Walk the dungeon first/.test(r.view(BUILDER).said) && !r.def(id).enabled);
    r.say(BUILDER, '/dungeons create volcano Hot');
    yes('C4 an unknown kind is refused', /kind of place/.test(r.view(BUILDER).said));
    r.say(BUILDER, '/dungeons theme ' + id + ' ' + rev() + ' dwemer');
    yes('C5 the Dwemer theme does not fit a cave', /fits this kind of place/.test(r.view(BUILDER).said) && r.def(id).themeId === 'cave');
    r.say(BUILDER, '/dungeons chest ' + id + ' ' + rev());
    D.pressed(ACTOR[BUILDER], OWNED);
    yes('C6 a chest that belongs to somebody cannot pay', r.told.some((t) => t.pid === BUILDER && /belongs to somebody/.test(t.text)) && r.def(id).chests.length === 1);
    r.say(BUILDER, '/dungeons chest ' + id + ' ' + rev());
    D.pressed(ACTOR[BUILDER], CHEST);
    yes('C7 a chest already paying for a dungeon cannot be taken twice', r.told.some((t) => /already pays/.test(t.text)) && r.def(id).chests.length === 1);
    r.say(BUILDER, '/dungeons scan');
    const s1 = r.view(BUILDER).said;
    r.say(BUILDER, '/dungeons bulk * tier=3');
    const s2 = r.view(BUILDER).said;
    r.say(BUILDER, '/dungeons themesave ' + D.store.content.revision + ' x 0 skeever Rats');
    const s3 = r.view(BUILDER).said;
    r.say(BUILDER, '/dungeons teleport ' + id);
    const s4 = r.view(BUILDER).said;
    yes('C8 the scan, bulk changes, the themes and the teleport are not a builder\'s',
      /Only an admin/.test(s1) && /Only an admin/.test(s2) && /Only an admin/.test(s3) && /Only staff/.test(s4));
    r.say(BUILDER, '/dungeons set ' + id + ' ' + rev() + ' tier=9');
    const s5 = r.view(BUILDER).said;
    r.say(BUILDER, '/dungeons set ' + id + ' ' + rev() + ' owner=1');
    yes('C9 a setting out of range or one the panel does not have is refused', /Tier is from 1 to 5/.test(s5) && /did not read/.test(r.view(BUILDER).said));
    for (let i = 0; i < 5; i++) { r.say(BUILDER, '/dungeons create mine Spare ' + i); }
    yes('C10 a builder holds five dungeons, no more', Array.from(D.engine.definitions.values()).filter((d) => d.owner.profile === BUILDER).length === 5 &&
      /already have 5/.test(r.view(BUILDER).said));
    const spare = Array.from(D.engine.definitions.values()).filter((d) => d.name.indexOf('Spare') === 0);
    spare.forEach((d) => r.say(BUILDER, '/dungeons delete ' + d.id + ' ' + d.revision));
    yes('C11 the builder deletes their own drafts', D.engine.definitions.size === 1);
    r.box.failWrite = true;
    const kept = r.files[FILE];
    r.say(BUILDER, '/dungeons point ' + id + ' ' + rev() + ' normal');
    r.box.failWrite = false;
    yes('C12 a write that fails changes nothing', /disk full/.test(r.view(BUILDER).said) && r.def(id).slots.length === 2 && r.files[FILE] === kept);
    r.say(BUILDER, '/dungeons fly');
    yes('C13 a line the panel does not know changes nothing', /does not know that one/.test(r.view(BUILDER).said));
    yes('C14 the refusals left the first draft as it was', before !== undefined && r.def(id).slots.length === 2);
  }

  // ------------------------------------------------------------ V: the walk
  {
    r.game.hold = true;
    r.say(BUILDER, '/dungeons validate ' + id + ' ' + r.def(id).revision);
    yes('V1 the walk starts', D.walks.has(BUILDER) && r.view(BUILDER).detail.walk.status === 'checking' && r.view(BUILDER).detail.walk.total === 3);
    r.at(BUILDER, CAVE, [10, 20, 4]);
    D.tick(now += 1000);
    const size = (n) => D.MONSTERS[r.def(id).slots[n].monsterKey];
    const c = r.game.asked[0].c, said = () => D.walks.get(BUILDER).progress();
    yes('V2 the builder\'s own game is asked about the points and the chest near them, and nothing counts before it answers',
      r.game.asked.length === 1 && r.game.asked[0].user === 103 && c.customPacketType === 'dungeonProbeChallenge' && c.cellId === 0x1a2b3 &&
      c.probes.map((x) => x.id).join() === 'slot:p1,slot:p2,chest:c0001:Skyrim.esm' && c.probes[2].referenceId === CHEST && said().checked === 0);
    yes('V2a each point is asked with the size of the monster that waits there',
      [0, 1].every((n) => c.probes[n].radius === size(n).radius && c.probes[n].height === size(n).height && size(n).height > 0));
    D.tick(now += 1000);
    yes('V2b one question at a time', r.game.asked.length === 1);
    const all = [{ id: 'slot:p1', status: 'valid', reason: 'checked', groundZ: 4 },
      { id: 'slot:p2', status: 'unloaded', reason: 'cell_not_loaded' }, { id: 'chest:c0001:Skyrim.esm', status: 'valid', reason: 'reachable_chest' }];
    r.answer(all, { token: 'walk-old-1' });
    r.answer(all, { user: 104 });
    yes('V2c an answer to another question, or from somebody else\'s game, counts for nothing', said().checked === 0);
    r.answer(all);
    yes('V2d the answers count, and a point not loaded is still to check', said().accepted === 2 && said().remaining.join() === 'slot:p2');
    D.tick(now += 1000);
    const still = r.game.asked.length;
    r.at(BUILDER, CAVE, [500, 0, 6]);
    D.tick(now += 1000);
    yes('V2e a point not loaded is asked again once the builder has moved, not from the same spot', still === 1 && r.game.asked.length === 2 &&
      r.game.asked[1].c.probes.map((x) => x.id).join() === 'slot:p2' && r.game.asked[1].c.token !== c.token);
    r.answer([{ id: 'slot:p2', status: 'valid', reason: 'checked', groundZ: 6 }]);
    D.tick(now += 1000);
    r.game.hold = false;
    const d = r.def(id);
    yes('V3 the last answer finishes the walk and writes the proof',
      d.verified && d.validation && d.validation.version === 2 && d.validation.checkedBy === BUILDER && d.validation.acceptedSlots === 2 &&
      d.validation.acceptedChests === 1 && d.validation.excluded === 0 && d.validation.layoutHash === D.layoutHash(d) && d.validation.geometry === 'probe');
    yes('V4 a point takes the floor the game found under it', d.slots[0].pos[2] === 4 && d.slots[1].pos[2] === 6);
    yes('V5 the world\'s own enemy near a point is listed to be switched off, and the builder is not',
      d.replacementActors.length === 1 && d.replacementActors[0].id === 'abcde:Skyrim.esm' && d.nativeActors.length === 1);
    yes('V6 the walk records the load order it was walked on', !!d.manifestHash);
    r.say(BUILDER, '/dungeons enable ' + id + ' ' + d.revision);
    yes('V7 it cannot be turned on with somebody inside', /must be empty/.test(r.view(BUILDER).said) && !r.def(id).enabled);
    r.at(BUILDER, OUTSIDE, [0, 0, 0]); r.at(OTHER, OUTSIDE, [0, 0, 0]);
    r.say(BUILDER, '/dungeons enable ' + id + ' ' + d.revision);
    yes('V8 with everybody out the builder turns it on', r.def(id).enabled && /is on/.test(r.view(BUILDER).said) && r.doc().definitions[0].enabled);
    r.say(BUILDER, '/dungeons point ' + id + ' ' + r.def(id).revision + ' normal');
    yes('V9 its layout cannot change while it is on', /Turn the dungeon off/.test(r.view(BUILDER).said));
  }

  // ------------------------------------------------------------ V: a walk that finds no room
  {
    // Two enemies and the boss, and a chest; the builder's game gives answer.
    const walked = (answer, more) => {
      const w = rig();
      w.at(BUILDER, CAVE, [0, 0, 0]);
      w.say(BUILDER, '/dungeons create cave Low Cellar');
      const wid = w.view(BUILDER).detail.id;
      [[0, 0, 0], [400, 0, 0], [800, 0, 0]].forEach((pos, n) => {
        w.at(BUILDER, CAVE, pos);
        w.say(BUILDER, '/dungeons point ' + wid + ' ' + w.def(wid).revision + (n === 2 ? ' boss' : ' normal'));
      });
      w.say(BUILDER, '/dungeons chest ' + wid + ' ' + w.def(wid).revision);
      w.D.pressed(ACTOR[BUILDER], CHEST);
      w.game.hold = true;
      w.say(BUILDER, '/dungeons validate ' + wid + ' ' + w.def(wid).revision);
      const before = w.def(wid).slots;
      let t = Date.now();
      w.D.tick(t += 1000);
      w.answer(w.game.asked[0].c.probes.map((x) => Object.assign({ id: x.id, status: 'valid', reason: 'checked', groundZ: x.pos[2] }, answer(x) || {})), more);
      w.D.tick(t += 1000);
      return { w, before, d: w.def(wid), walk: w.view(BUILDER).detail.walk };
    };
    const low = walked((x) => x.id === 'slot:p2' ? { status: 'blocked', reason: 'insufficient_headroom', groundZ: undefined } : null);
    yes('V10 a point with no headroom is left out of the dungeon, and the rest is walked', low.d.verified && low.d.validation.excluded === 1 &&
      low.d.slots.map((s) => s.id).join() === 'p1,p3');
    const name = low.w.D.MONSTERS[low.before[1].monsterKey].name;
    yes('V11 the panel names the point and says why', /1 has no room and is left out/.test(low.walk.message) && low.walk.noRoom.length === 1 &&
      low.walk.noRoom[0].what === 'p2 (' + name + ')' && low.walk.noRoom[0].why === 'the ceiling is too low for it');
    const page = makePage();
    page.run('dungeons', read('game/ui/thornswood-dungeons.js'));
    page.win.thornswoodDungeons.setData(low.w.view(BUILDER));
    yes('V12 the page shows it', page.doc.querySelectorAll('.warn').some((n) => /Left out: p2 \(.+\), because the ceiling is too low for it\./.test(n.textContent || '')));
    const far = walked((x) => x.id === 'slot:p1' ? { groundZ: 5000 } : null);
    yes('V13 a floor further off than the check looks is no floor', far.d.slots.map((s) => s.id).join() === 'p2,p3' && far.walk.noRoom[0].why === 'there is no level floor under it');
    const none = walked((x) => x.kind === 'chest' ? { status: 'blocked', reason: 'no_clear_chest_approach' } : null);
    yes('V14 with no chest anybody can reach the walk fails, says why, and nothing is written', !none.d.verified && none.d.chests.length === 1 &&
      none.walk.status === 'failed' && /No enemy point or chest is left/.test(none.walk.message) && none.walk.noRoom[0].why === 'there is no room to stand beside it');
    const old = walked(() => null, { results: [], error: 'Error: Dungeon geometry support is missing or outdated.' });
    yes('V15 a game that cannot check stops the walk and says so', !old.d.verified && old.walk.status === 'failed' && /could not check the points: .*missing or outdated/.test(old.walk.message));
  }

  // ------------------------------------------------------------ S, Z, K: a run
  let spawned = [];
  {
    D.tick(now += 1000);
    yes('S1 nobody near, no run', !r.run(id) && r.placed.length === 0);
    yes('Z1 outside, no zone title', !r.zone(OTHER) || r.zone(OTHER).payload === null);
    r.at(OTHER, CAVE, [0, 0, 0]);
    D.tick(now += 1000);
    const run = r.run(id);
    yes('S2 somebody coming in starts a run', !!run && ['active', 'suspended'].indexOf(run.status) >= 0 && run.chestsPrepared);
    const mark = r.props[CHEST + ':' + D.REWARD_MARK];
    yes('S3 the reward chest is emptied and marked for the run, not yet ready',
      !!mark && mark.runId === run.id && mark.ready === false && mark.grantId === '' && JSON.stringify(r.props[CHEST + ':inventory']) === '{"entries":[]}');
    yes('S4 the world\'s own enemy is switched off while it runs, with a marker saying whose',
      r.props[VANILLA + ':isDisabled'] === true && r.props[VANILLA + ':private.thornswoodDungeonSuppressed'].dungeonId === id);
    spawned = Object.keys(run.slots).map((k) => run.slots[k]).filter((s) => s.status === 'alive');
    const ids = Object.keys(D.MONSTERS).map((k) => parseInt(D.MONSTERS[k].base, 16));
    yes('S5 the server places the creatures itself, two a tick', r.placed.length === 2 && spawned.length === 2 &&
      r.placed.every((p) => ids.indexOf(p.base) >= 0));
    const p0 = r.placed[0];
    const loc = r.props[p0.id + ':locationalData'];
    yes('S6 each stands on its point, in the dungeon\'s cell', !!loc && loc.cellOrWorldDesc === CAVE &&
      spawned.some((s) => s.actorId === p0.id));
    const am = r.props[p0.id + ':' + D.ACTOR_MARK];
    yes('S7 each carries the run, its point and its own instance', !!am && am.runId === run.id && /^p[12]$/.test(am.slotId) && !!am.instance);
    yes('S8 each takes the dungeon\'s tier', r.tiers.length === 2 && r.tiers.every((t) => t.t === 1));
    yes('S9 the run is written as it goes', r.doc().runs.length === 1 && r.doc().runs[0].id === run.id);
    const z = r.zone(OTHER);
    yes('Z2 coming in sends the zone title: name, tier and 0 of 2', !!z && !!z.payload && z.payload.protocolVersion === 3 &&
      z.payload.zoneName === 'Frost Hollow' && z.payload.isDungeon && z.payload.tier === 1 && z.payload.defeated === 0 && z.payload.total === 2);
    const seq = z.sequence;
    D.tick(now += 1000);
    yes('Z3 nothing changed, nothing sent again', r.zone(OTHER).sequence === seq);
    yes('K1 the reward chest stays shut while its enemies stand', D.pressed(ACTOR[OTHER], CHEST) === 'held' &&
      r.told.some((t) => t.pid === OTHER && /stays shut until every enemy in Frost Hollow is down/.test(t.text)));
    yes('K2 and the spoils block knows it is a built dungeon\'s chest', D.ownsChest(CHEST) && !D.ownsChest(CHEST2));
    r.props[spawned[0].actorId + ':isDead'] = true;
    D.tick(now += 1000);
    yes('K3 a kill counts', r.run(id).slots[Object.keys(r.run(id).slots).find((k) => r.run(id).slots[k].actorId === spawned[0].actorId)].status === 'defeated');
    yes('Z4 and the zone title moves to 1 of 2', r.zone(OTHER).payload.defeated === 1 && r.zone(OTHER).sequence > seq);
    r.props[spawned[1].actorId + ':isDead'] = true;
    // What a mage cast there is work at the clear (#10541): asked for once, with who is inside.
    const down = [];
    yes('K3b the run is what a cast in its room is noted against', D.runIn(CAVE) === 'run ' + run.id && D.runIn('1:Nowhere.esp') === '');
    r.box.__thornswoodMagicForOthers = { down: (tier, name, inside) => down.push([tier, name, inside.join()]) };
    D.tick(now += 1000);
    D.tick(now);
    yes('K3c its clear is told to the magic block once', JSON.stringify(down) === JSON.stringify([['run ' + run.id, 'Frost Hollow', String(ACTOR[OTHER])]]) && D.runIn(CAVE) === '');
    delete r.box.__thornswoodMagicForOthers;
    const rewarded = r.run(id);
    yes('K4 the last kill opens each reward once; an unlooted chest delays cooldown',
      ['reward_pending','cooldown'].includes(rewarded.status) && rewarded.grants.length === 1 && rewarded.grants[0].applied && rewarded.grants[0].opened &&
      (rewarded.grants[0].entries.length ? rewarded.status === 'reward_pending' && !rewarded.cooldownEndsAt : rewarded.status === 'cooldown'));
    const g = rewarded.grants[0];
    yes('K5 the grant is the loot tier', g.entries.length === 0 || (g.entries.length === 1 && g.entries[0].baseId === FIREWOOD && g.entries[0].count === 1));
    const m2 = r.props[CHEST + ':' + D.REWARD_MARK];
    yes('K6 the chest holds the grant and is marked ready', m2.ready === true && m2.grantId === g.id &&
      JSON.stringify(r.props[CHEST + ':inventory'].entries) === JSON.stringify(g.entries));
    yes('K7 the same run rolls the same grant again', JSON.stringify(D.createGrants(JSON.parse(JSON.stringify(rewarded)))[0].entries) === JSON.stringify(g.entries));
    let reserved = false;
    r.box.__thornswoodDungeonLoot.reserveManaged = (actors, cell, runId) => reserved && actors[0] === ACTOR[OTHER] && cell === CAVE && runId === rewarded.id;
    if (rewarded.status === 'reward_pending') {
      yes('K8a reward refuses a Tier 1 character whose run cannot be reserved', D.pressed(ACTOR[OTHER], CHEST) === 'held');
    }
    reserved = true;
    yes('K8 the chest opens now', D.pressed(ACTOR[OTHER], CHEST) === '');
    delete r.box.__thornswoodDungeonLoot.reserveManaged;
    r.props[CHEST + ':inventory'] = {entries: []};
    D.tick(now += 1000);
    const done = r.run(id);
    yes('Z5 the zone title shows the time until it opens again after looting', done.status === 'cooldown' && r.zone(OTHER).payload.cooldownRemainingSeconds > 0 && r.zone(OTHER).payload.defeated === 2);
    D.tick(done.cooldownEndsAt + 1000);
    yes('K9 with somebody inside, the cooldown does not end', !!r.run(id));
    r.at(OTHER, OUTSIDE, [0, 0, 0]);
    D.tick(done.cooldownEndsAt + 2000);
    yes('Z6 leaving sends no title', r.zone(OTHER).payload === null);
    yes('K10 after the cooldown with nobody inside the run ends and the chest is emptied for the next one',
      !r.run(id) && r.props[CHEST + ':' + D.REWARD_MARK].runId === done.id + ':expired' &&
      JSON.stringify(r.props[CHEST + ':inventory']) === '{"entries":[]}' && r.doc().runs.length === 0);
    yes('K11 and the world\'s own enemy comes back', r.props[VANILLA + ':isDisabled'] === false && r.props[VANILLA + ':private.thornswoodDungeonSuppressed'] === null);
    now = done.cooldownEndsAt + 3000;
  }

  // The Staff World place list uses the same director and saved encounter.
  {
    const rr=rig(Object.assign({},r.files));const director=rr.D;const at=Date.now();director.tick(at);
    Object.keys(ACTOR).forEach(pid=>rr.at(Number(pid),OUTSIDE,[0,0,0]));
    const current=()=>director.staffPopulationRows().find(d=>d.id===id);
    const edit=(pid,action,values)=>{var d=current();return director.staffPopulationChange(pid,id,d.revision,d.runId,d.runRevision,action,values);};
    yes('staff population exposes actual cap and hunt targets',current().cap===rr.def(id).maxAlive&&current().required===2&&current().fill);
    let denied=false;try{edit(STAFF,'fill');}catch(e){denied=/admin/.test(e.message);}yes('ordinary staff cannot fill a dungeon',denied&&!rr.run(id));
    rr.at(OTHER,CAVE,[0,0,0]);denied=false;try{edit(ADMIN,'fill');}catch(e){denied=/leave/.test(e.message);}yes('occupied dungeon refuses fill',denied&&!rr.run(id));rr.at(OTHER,OUTSIDE,[0,0,0]);
    edit(ADMIN,'fill');yes('empty verified dungeon queues normal fill after saving',rr.run(id).staffFillUntil>at&&rr.placed.length===0);
    director.tick(at+1000);yes('fill uses normal director budget and cap',rr.placed.length===2&&current().alive===2&&rr.run(id).grants.length===0);
    const run=rr.run(id),live=Object.values(run.slots).find(s=>s.status==='alive');rr.props[live.actorId+':percentages']={health:0.5,stamina:1,magicka:1};
    rr.at(OTHER,CAVE,[0,0,0]);denied=false;try{edit(ADMIN,'clear');}catch(e){denied=/leave/.test(e.message);}yes('occupied dungeon refuses clear',denied&&current().alive===2);rr.at(OTHER,OUTSIDE,[0,0,0]);
    const before=run.id;edit(ADMIN,'clear');yes('clear preserves current run, hunt targets, health and reward state',run.id===before&&current().alive===0&&current().defeated===0&&run.grants.length===0&&Object.values(run.slots).some(s=>s.healthRatio===0.5));
    director.tick(at+2000);yes('clear cancels queued fill and empty run stays empty',current().alive===0&&!current().filling);
    edit(ADMIN,'save',[1,90,120]);yes('population edit saves next-run cap and cooldown, preserving active snapshot',rr.def(id).maxAlive===1&&rr.def(id).cooldownMinSeconds===90&&run.definition.maxAlive!==1);
    director.shutdown();
  }

  // ------------------------------------------------------------ suspension, and P: a restart
  {
    r.at(OTHER, CAVE, [0, 0, 0]);
    D.tick(now += 1000);
    const run = r.run(id);
    const alive = Object.keys(run.slots).filter((k) => run.slots[k].status === 'alive');
    yes('S10 coming back starts a fresh run and spawns again', !!run && alive.length === 2);
    r.props[run.slots.p1.actorId + ':percentages'] = { health: 0.5, magicka: 1, stamina: 1 };
    D.tick(now += 1000);
    yes('S11 a hurt enemy\'s health is kept', r.run(id).slots.p1.healthRatio === 0.5);
    r.props[run.slots.p2.actorId + ':isDead'] = true;
    // A restart: the same files and the same world, a new block.
    D.shutdown();
    const r2 = rig(r.files, r.world);
    const run2 = r2.run(id);
    yes('P1 a restart reads the dungeon and its run back from the file', !!r2.def(id) && r2.def(id).enabled && r2.def(id).owner.profile === BUILDER && !!run2);
    yes('P2 a live enemy becomes a suspended one with its health, and its body is taken away',
      run2.slots.p1.status === 'suspended' && run2.slots.p1.healthRatio === 0.5 && !run2.slots.p1.actorId &&
      r2.destroyed.indexOf(run.slots.p1.actorId) >= 0);
    yes('P3 a dead one counts as defeated', run2.slots.p2.status === 'defeated');
    r2.D.tick(now += 1000);
    const back = r2.run(id).slots.p1;
    yes('P4 with somebody inside it comes back with the health it had', back.status === 'alive' &&
      r2.props[back.actorId + ':percentages'].health === 0.5);
    r2.at(OTHER, OUTSIDE, [0, 0, 0]);
    r2.D.tick(now += 1000);
    r2.D.tick(now += 200000);
    yes('S12 nobody near for the sleep time: the enemy is taken away and the run sleeps',
      r2.run(id).slots.p1.status === 'suspended' && r2.run(id).status === 'suspended');
    r2.D.shutdown();
    const bad = Object.assign({}, r.files, { [FILE]: '{"version":1,' });
    const r3 = rig(bad, r.world);
    yes('P5 a file that does not read turns the block off', !!r3.D.store.error && r3.D.engine.definitions.size === 0);
    r3.at(BUILDER, CAVE, [0, 0, 0]);
    r3.say(BUILDER, '/dungeons create cave Again');
    yes('P6 and every change is refused, and the file is kept as it was', /could not be read|refused/.test(r3.view(BUILDER).said) && bad[FILE] === '{"version":1,');
    r3.D.shutdown();
    const r4 = rig(r.files, Object.assign({}, r.world, { loadOrder: ['Skyrim.esm', 'Other.esp'] }));
    r4.D.tick(now += 1000);
    yes('P7 a changed load order turns its run to failed, not to a clear', r4.run(id).status === 'faulted' && /load order changed/.test(r4.run(id).error));
    r4.say(BUILDER, '/dungeons recover ' + id + ' ' + r4.def(id).revision + ' yes');
    yes('P8 a builder cannot close a failed run', /Only an admin/.test(r4.view(BUILDER).said) && !!r4.run(id));
    r4.say(ADMIN, '/dungeons recover ' + id + ' ' + r4.def(id).revision);
    yes('P9 an admin is asked to say yes', /Say yes/.test(r4.view(ADMIN).said) && !!r4.run(id));
    r4.at(BUILDER, OUTSIDE, [0, 0, 0]);
    r4.say(ADMIN, '/dungeons recover ' + id + ' ' + r4.def(id).revision + ' yes');
    const backup = Object.keys(r4.files).find((f) => /^private\/dungeon-run-backup-[0-9a-f]+\.json$/.test(f));
    yes('P10 then the run is backed up whole, closed with no reward and the dungeon turned off',
      !!backup && JSON.parse(r4.files[backup]).run.dungeonId === id && !r4.run(id) && !r4.def(id).enabled);
    r4.D.shutdown();
  }

  // ------------------------------------------------------------ T: the tier copies (#8100, #8101)
  // Patrick, 20 Dec 2026: the tier copies rebuilt on the built dungeons, so
  // groups at different tiers are in the same dungeon at once. The cave is a
  // place with a tier 2 copy; the dungeon offers tiers 1 and 2.
  {
    const doc = JSON.parse(r.files[FILE]);
    doc.runs = [];
    doc.definitions.forEach((d) => { if (d.id === id) { d.offeredTiers = [1, 2]; d.enabled = true; } });   // P10 turned it off
    const old = JSON.parse(JSON.stringify(doc));
    delete old.definitions.find(d => d.id === id).offeredTiers;
    const original = rig({ [FILE]: JSON.stringify(old) }, { props: {}, placed: 0 }, { copies: true });
    yes('T0 a saved dungeon without a staff override inherits the tier copies at the door',
        original.D.entryState(CAVE).offered.join() === '1,2' && !!original.D.selectEntryTier(CAVE, 2));
    original.D.shutdown();
    old.definitions.find(d => d.id === id).offeredTiers = [1];
    const limited = rig({ [FILE]: JSON.stringify(old) }, { props: {}, placed: 0 }, { copies: true });
    yes('T0 an explicit staff restriction still excludes the copy',
        limited.D.entryState(CAVE).offered.join() === '1' && !limited.D.selectEntryTier(CAVE, 2));
    limited.D.shutdown();
    const rt = rig({ [FILE]: JSON.stringify(doc) }, { props: {}, placed: 0 }, { copies: true });
    const T = rt.D;
    const st = T.entryState(CAVE);
    yes('T1 a dungeon over a place with copies offers each of its tiers at once', !!st && st.copies === true && st.offered.join() === '1,2');
    const low = T.selectEntryTier(CAVE, 1), high = T.selectEntryTier(CAVE, 2);
    yes('T2 each tier is a run of its own: tier 1 in the place itself, tier 2 beside it',
      !!low && !!high && rt.run(id) === low && rt.run(id + '@tier2') === high && low.definition.tier === 1 && high.definition.tier === 2);
    const hd = high ? high.definition : { segments: [], slots: [], chests: [{}], replacementActors: [{}] };
    yes('T3 tier 2 runs in the copy: its rooms, its reward chest and the placed enemy it switches off are the copy\'s',
      hd.segments.length > 0 && hd.segments.every((x) => x.cell === COPY_CELL) && hd.slots.every((x) => x.cell === COPY_CELL) &&
      hd.chests[0].id === '200010:Thornswood-Content.esp' && hd.replacementActors[0].id === '200011:Thornswood-Content.esp' && hd.copyOf === id);
    yes('T4 at the same spots as the place itself', !!low &&
      JSON.stringify(hd.slots.map((x) => x.pos)) === JSON.stringify(low.definition.slots.map((x) => x.pos)));
    rt.at(OTHER, COPY_CELL, [0, 0, 0]);
    rt.at(BUILDER, CAVE, [0, 0, 0]);
    T.tick(now += 1000); T.tick(now += 1000); T.tick(now += 1000);
    const where = (rid) => Object.keys(rt.run(rid).slots).map((k) => rt.run(rid).slots[k]).filter((x) => x.status === 'alive')
      .map((x) => (rt.props[x.actorId + ':locationalData'] || {}).cellOrWorldDesc);
    const tierOf = (rid) => Object.keys(rt.run(rid).slots).map((k) => rt.run(rid).slots[k].actorId)
      .map((a) => (rt.tiers.find((t) => t.id === a) || {}).t);
    yes('T5 the group in the copy fights tier 2 there while the group in the place fights tier 1, at the same time',
      where(id + '@tier2').length === 2 && where(id + '@tier2').every((c) => c === COPY_CELL) && tierOf(id + '@tier2').every((t) => t === 2) &&
      where(id).length === 2 && where(id).every((c) => c === CAVE) && tierOf(id).every((t) => t === 1));
    const mark = rt.props[COPY_CHEST + ':' + T.REWARD_MARK], hush = rt.props[COPY_VANILLA + ':private.thornswoodDungeonSuppressed'];
    yes('T6 each run keeps to its own rooms: the copy\'s chest and enemy are tier 2\'s, the place\'s are tier 1\'s',
      !!mark && mark.runId === high.id && rt.props[COPY_VANILLA + ':isDisabled'] === true && !!hush && hush.dungeonId === id + '@tier2' &&
      rt.props[CHEST + ':' + T.REWARD_MARK].runId === low.id && rt.props[VANILLA + ':private.thornswoodDungeonSuppressed'].dungeonId === id);
    yes('T7 a tier the place has no rooms for is not offered and starts nothing', T.selectEntryTier(CAVE, 3) === null && !rt.run(id + '@tier3'));
    rt.D.shutdown();
    const back = rig(rt.files, rt.world, { copies: true });
    yes('T8 a restart reads both runs back, each with its own rooms', !!back.run(id) && !!back.run(id + '@tier2') &&
      back.run(id + '@tier2').definition.segments.every((x) => x.cell === COPY_CELL));
    back.D.engine.runs.delete(id); back.D.engine.rebuildIndex();   // the place's own run is over; the copy's goes on
    back.say(BUILDER, '/dungeons validate ' + id + ' ' + back.def(id).revision);
    yes('T9 while only the copy runs, the dungeon is not walked again', /current run to end/.test(back.view(BUILDER).said) && !!back.run(id + '@tier2'));
    const failed = back.run(id + '@tier2');
    failed.status = 'faulted'; failed.error = 'test';
    back.at(OTHER, OUTSIDE, [0, 0, 0]); back.at(BUILDER, OUTSIDE, [0, 0, 0]);
    back.D.tick(now += 1000);
    back.say(ADMIN, '/dungeons recover ' + id + ' ' + back.def(id).revision + ' yes');
    yes('T10 an admin closes a failed run in a copy as in the place', !back.run(id + '@tier2') && !back.def(id).enabled);
    back.D.shutdown();
  }

  // ------------------------------------------------------------ O: closed and opened by staff
  // Patrick, 27 Dec 2026: a dungeon made with the builder is openable and closable too (dungeon-rest.ts asks this).
  {
    const doc = JSON.parse(r.files[FILE]);
    doc.runs = [];
    doc.definitions.forEach((d) => { if (d.id === id) { d.enabled = true; d.offeredTiers = [1]; } });
    // A chest is filled nine times in ten, by the run's own id, and this is about a reward that is there.
    doc.content.lootTiers.forEach((t) => { t.chest.fillChance = 1; });
    const o = rig({ [FILE]: JSON.stringify(doc) }, { props: {}, placed: 0 });
    const S = o.D, line = () => S.staffBuilt().find((b) => b.id === id);
    o.at(OTHER, CAVE, [0, 0, 0]);
    S.tick(now += 1000); S.tick(now += 1000); S.tick(now += 1000);
    Object.keys(o.run(id).slots).forEach((k) => { o.props[o.run(id).slots[k].actorId + ':isDead'] = true; });
    S.tick(now += 1000);
    yes('O1 cleared with its reward not taken, it is open yet', o.run(id).grants.length === 1 && o.run(id).grants[0].opened && !line().closed);
    const kept = JSON.stringify(o.run(id)), status = o.run(id).status;
    o.box.failWrite = true;
    let why = '';
    try { S.staffClose(id, now); } catch (e) { why = String(e.message || e); }
    o.box.failWrite = false;
    yes('O2 a write that fails closes nothing', /disk full/.test(why) && JSON.stringify(o.run(id)) === kept);
    const ends = S.staffClose(id, now);
    yes('O3 closed: on its own cooldown, the reward taken back and its chest shut', status === 'cooldown' || o.run(id).status === 'cooldown' && ends === o.run(id).cooldownEndsAt &&
      ends >= now + 1000 * o.def(id).cooldownMinSeconds && ends <= now + 1000 * o.def(id).cooldownMaxSeconds && line().closed && o.run(id).grants.length === 0 &&
      o.props[CHEST + ':' + S.REWARD_MARK].ready === false && S.pressed(ACTOR[OTHER], CHEST) === 'held');
    S.staffOpen(id, now);
    S.tick(now += 1000); S.tick(now += 1000);
    yes('O4 opened with somebody inside: a new run, and the cooldown behind it', !line().closed && o.run(id).status === 'active' && o.run(id).startedAt === now);
    let off = true;
    o.box.__thornswoodDungeonRest = { builtShut: (d, rooms) => off && d === id && rooms.join() === CAVE.toLowerCase(), builtOpened: () => {} };
    S.staffClose(id, now);
    S.tick(now += 24 * 3600 * 1000);
    o.at(OTHER, OUTSIDE, [0, 0, 0]);
    S.tick(now += 1000);
    yes('O5 shut down, no cooldown ends', o.run(id).status === 'cooldown' && line().closed && line().until === 0 && S.entryState(CAVE).shut === true && !S.selectEntryTier(CAVE, 1));
    off = false;
    S.tick(now += 1000);
    yes('O6 and it ends once it is not', !o.run(id) && !line().closed && S.entryState(CAVE).status === 'ready');
    o.D.shutdown();
  }

  // ------------------------------------------------------------ admins, and E: the engine natives
  {
    const r5 = rig({}, { props: {}, placed: 0 }, { reward: true, combat: true });
    r5.say(ADMIN, '/dungeons scan');
    yes('A8 an admin drafts the dungeon places the loot block gives a tier, and not an inn',
      r5.D.engine.definitions.size === 2 && !!r5.def('place:' + CAVE.toLowerCase()) && r5.def('place:' + CAVE.toLowerCase()).kind === 'nordic_ruin' &&
      r5.def('place:' + CAVE.toLowerCase()).tier === 2 && r5.def('place:ab:skyrim.esm').kind === 'mine' && /Drafted 2/.test(r5.view(ADMIN).said));
    r5.say(ADMIN, '/dungeons scan');
    yes('A9 a second scan keeps what is there', r5.D.engine.definitions.size === 2 && /Drafted 0 dungeon places and kept 2/.test(r5.view(ADMIN).said));
    r5.say(ADMIN, '/dungeons themesave ' + r5.D.store.content.revision + ' beasts 0 skeever,troll Beasts of the deep');
    yes('A10 an admin saves a theme', r5.D.store.content.themes.some((t) => t.id === 'beasts' && t.monsters.join() === 'skeever,troll'));
    r5.say(ADMIN, '/dungeons themesave ' + r5.D.store.content.revision + ' bad 0 dwarven_spider Bad');
    yes('A11 a Dwemer machine in a theme for everywhere is refused', /does not fit/.test(r5.view(ADMIN).said));
    r5.say(ADMIN, '/dungeons tiersave ' + r5.D.store.content.revision + ' 4 chest 1 6f993:2 6f993:1:3:0.5');
    const t4 = r5.D.store.content.lootTiers.find((t) => t.tier === 4);
    yes('A12 an admin saves a loot tier', !!t4 && t4.chest.items.length === 1 && t4.chest.items[0].chance === 0.5 && t4.chest.fallback.count === 2);
    // E: a whole run on a fork that has the natives.
    r5.at(BUILDER, CAVE, [0, 0, 0]);
    r5.say(BUILDER, '/dungeons create cave Deep');
    const did = r5.view(BUILDER).detail.id;
    r5.say(BUILDER, '/dungeons point ' + did + ' ' + r5.def(did).revision + ' normal');
    r5.say(BUILDER, '/dungeons chest ' + did + ' ' + r5.def(did).revision);
    r5.D.pressed(ACTOR[BUILDER], CHEST2);
    r5.say(BUILDER, '/dungeons validate ' + did + ' ' + r5.def(did).revision);
    let t = Date.now();
    r5.D.tick(t += 1000);
    r5.at(BUILDER, CAVE, [900, 200, 0]);
    r5.D.tick(t += 1000);
    r5.at(BUILDER, OUTSIDE, [0, 0, 0]);
    r5.say(BUILDER, '/dungeons enable ' + did + ' ' + r5.def(did).revision);
    r5.at(OTHER, CAVE, [0, 0, 0]);
    r5.D.tick(t += 1000);
    yes('E1 with the fork\'s reward native the chest is prepared through it, not by the gamemode',
      r5.rewards.some((x) => x.id === CHEST2 && x.cmd.operation === 'prepare') && r5.props[CHEST2 + ':' + r5.D.REWARD_MARK] === undefined);
    yes('E2 with the fork\'s combat native a spawn gets its stats', r5.combat.length === 1 && r5.combat[0].s.healthMultiplier === 1);
    yes('E3 the block says which natives it has', r5.D.ENGINE.reward() && r5.D.ENGINE.combat() && !r5.D.ENGINE.fences());
    yes('E4 without them it says so too', !r.D.ENGINE.reward() && !r.D.ENGINE.combat());
    r5.say(STAFF, '/dungeons teleport ' + did);
    yes('E5 staff go straight to a dungeon\'s first point', r5.props[ACTOR[STAFF] + ':locationalData'].cellOrWorldDesc === CAVE);
    yes('E6 an admin sees every dungeon, a builder only theirs', r5.view(ADMIN) && (r5.say(ADMIN, '/dungeons'), r5.view(ADMIN).total === 3) &&
      (r5.say(BUILDER, '/dungeons'), r5.view(BUILDER).total === 1));
    r5.say(BUILDER, '/dungeons close');
    yes('E7 closing sends a closed view', r5.view(BUILDER).open === false);
    r5.say(BUILDER,'/dungeons esc');yes('ordinary builder cannot open staff embedded catalog',!r5.view(BUILDER).open);
    r5.say(STAFF,'/dungeons esc');yes('staff embedded catalog sees all real dungeons but cannot edit arbitrary ones',r5.view(STAFF).open&&r5.view(STAFF).embedded&&r5.view(STAFF).rows.length===3);
    r5.say(STAFF,'/dungeons view '+did);yes('read-only nonowner staff detail exposes actual progress and permission',r5.view(STAFF).detail.id===did&&!r5.view(STAFF).detail.may&&r5.view(STAFF).detail.progress.total>0);
    const stamp=r5.view(STAFF).at;r5.D.tick(t+=3000);yes('open embedded catalog receives fresh persisted dungeon progress',r5.view(STAFF).at>stamp&&r5.view(STAFF).detail.id===did);
    r5.box.__thornswoodCommandRoles.staff=pid=>pid===ADMIN;r5.D.tick(t+=3000);yes('role loss closes embedded catalog and removes stale contents',!r5.view(STAFF).open&&r5.view(STAFF).embedded&&!r5.view(STAFF).detail);
    r5.say(ADMIN,'/dungeons esc');r5.say(ADMIN,'/dungeons view '+did);yes('admin embedded detail retains existing settings writes',r5.view(ADMIN).detail.may&&r5.view(ADMIN).admin);
    r5.say(ADMIN,'/dungeons escclose');const closed=r5.view(ADMIN).at;r5.D.tick(t+=3000);yes('closing embedded catalog ends live refresh',!r5.view(ADMIN).open&&r5.view(ADMIN).at===closed);

    r5.D.shutdown();
  }
}

// ------------------------------------------------------------ W: the wiring
{
  const order = JSON.parse(read('game/gamemode/order.json')).parts;
  yes('W1 the part is built after the dungeon loot, doors, puzzles, plates and start poses', order.indexOf('dungeons.ts') === order.indexOf('start-poses.ts') + 1 &&
    order.indexOf('dungeon-loot.ts') < order.indexOf('dungeons.ts'));
  const tp = read('game/gamemode/teleport.ts');
  yes('W2 /dungeons is routed to the block', /if \(word === '\/dungeons'\) \{[\s\S]{0,400}__thornswoodDungeons[\s\S]{0,200}built\.command\(parts, actorId, profileId, toProfile\)/.test(tp));
  const cc = read('game/gamemode/chat-commands.ts');
  yes('W3 the chat block hands /dungeons on', /'\/dungeons',/.test(cc));
  const sa = read('game/gamemode/scripted-activators.ts');
  const a = sa.indexOf('builtDungeons.pressed(casterRefrId, refrId)'), b = sa.indexOf('spoils.activate(');
  yes('W4 a press asks the block before the spoils block, and a held press is refused', a > 0 && b > a && /if \(heldBy\) return false;/.test(sa));
  const sp = read('game/gamemode/spoils.ts');
  yes('W5 the spoils block pays no pile in a built dungeon\'s chest', sp.indexOf('built.ownsChest(refrId)') > 0 && sp.indexOf('built.ownsChest(refrId)') < sp.indexOf('dungeonLoot.onChest('));
  const front = read('game/plugins/thornswood-front.js');
  yes('W6 the front loads the page, claims while it is open and answers its lines',
    /'thornswood-dungeons\.js'[,\]]/.test(front) && /^\s*const OVERLAYS = \[[^\]]*'thornswood-dungeons\.js'/m.test(front) &&
    /'dungeons:opened'\) \{ T\.claimFocus\('dungeons', true\)/.test(front) && /'dungeons:closed'\) \{ T\.claimFocus\('dungeons', false\)/.test(front));
  yes('W7 the ui README lists the page', /`thornswood-dungeons\.js`/.test(read('game/ui/README.md')));
  yes('W8 the walk\'s question and answer are the only custom packets: owner-only properties to the page', !!BLOCK &&
    (BLOCK.match(/sendCustomPacket\(/g) || []).length === 1 && (BLOCK.match(/customPacketType: '(\w+)'/g) || []).join() === "customPacketType: 'dungeonProbeChallenge'" &&
    (BLOCK.match(/packets\.(\w+) = /g) || []).join() === 'packets.ownerPanelDungeonProbeResult = ' &&
    /window\.thornswoodDungeons\./.test(BLOCK) && /isVisibleByNeighbors: false/.test(BLOCK));
  yes('W9 the commands list has the /dungeons row', /`\/dungeons`/.test(read('docs/systems/commands.md')));
}

// ------------------------------------------------------------ U: the page
{
  const p = makePage();
  p.run('dungeons', read('game/ui/thornswood-dungeons.js'));
  const api = p.win.thornswoodDungeons;
  yes('U1 the page says it is in', !!api && p.told.indexOf('thornswood-front dungeons:ready') >= 0 && !api.isOpen());
  let view = null;
  if (r && r.D) {
    r.say(BUILDER, '/dungeons view ' + Array.from(r.D.engine.definitions.keys())[0]);
    view = r.view(BUILDER);
  }
  api.setData(view);
  yes('U2 the server\'s view opens it and the plugin is told', api.isOpen() && p.told.indexOf('thornswood-front dungeons:opened') >= 0);
  const rows = p.doc.querySelectorAll('.row');
  yes('U3 it lists the builder\'s dungeon and draws its points and chest', rows.length === 1 && /Frost Hollow/.test(rows[0].textContent || JSON.stringify(rows[0])) &&
    p.doc.querySelectorAll('[data-do]').some((n) => n.getAttribute('data-do') === 'enable' || n.getAttribute('data-do') === 'disable'));
  const name = p.doc.querySelectorAll('input').find((n) => n.getAttribute('name') === 'newname');
  name.value = 'Old Cellar';
  const make = p.doc.querySelectorAll('[data-do]').find((n) => n.getAttribute('data-do') === 'create');
  p.fire(make, 'click');
  yes('U4 Make it sends the create line with the kind and the name', p.sent.some((l) => /^\/dungeons create [a-z_]+ Old Cellar$/.test(l)));
  p.key('Escape');
  yes('U5 Escape closes it, tells the server and the plugin', !api.isOpen() && p.sent.indexOf('/dungeons close') >= 0 && p.told.indexOf('thornswood-front dungeons:closed') >= 0);
  api.setZone({ sequence: 1, payload: { protocolVersion: 3, zoneName: 'Frost <Hollow>', isDungeon: true, tier: 2, defeated: 1, total: 3, cooldownRemainingSeconds: 0 } });
  const z = p.doc.getElementById('ts-dungeon-zone');
  yes('U6 the zone title draws the name, escaped, with the tier and the count', !!z && /Frost &lt;Hollow&gt;/.test(z.innerHTML) && /Tier 2 \u00b7 1\/3/.test(z.innerHTML) &&
    /\bon\b/.test(z.className));
  api.setZone({ sequence: 2, payload: { protocolVersion: 3, zoneName: 'Frost <Hollow>', isDungeon: true, tier: 2, defeated: 3, total: 3, cooldownRemainingSeconds: 3725 } });
  yes('U7 a cooldown is counted down as hours, minutes and seconds', /Opens again in<b>1:02:05<\/b>/.test(z.innerHTML));
  api.setZone({ sequence: 3, payload: null });
  yes('U8 leaving fades it out', /leaving/.test(z.className));
  yes('U9 the zone title never claims the keyboard', p.told.filter((t) => /dungeons:opened/.test(t)).length === 1);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
