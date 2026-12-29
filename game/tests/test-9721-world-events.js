// test-9721-world-events.js
//
// #9721. World events: the undead uprising and the held cities ship to Main
// in full but stay off until an admin switches each on in Staff World, on
// Main and on Dev. While one is on its groups stand and what it locks cannot
// be claimed; switched off, its members are taken out of the world and the
// locks lift. A member killed stays gone until the event is switched off and
// on again (game/gamemode/world-events.ts says how). #9737: the last member of
// a run falling is a story beat, and the block asks the world stage to
// propose the next war stage for staff to confirm; switching off asks nothing.
//
// Read only. Runs the real policy section and the real world events block
// against stand-ins for the engine, the disk and the runtime, and reads the
// wiring in the built gamemode and the menu.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const gm = fs.readFileSync(path.join(ROOT, 'game', 'gamemode.js'), 'utf8').split('\r\n').join('\n');
// The Esc menu's files: the tabs are listed in -tabs.js and Staff World's pages drawn in -world.js.
const menu = ['thornswood-menu.js', 'thornswood-menu-tabs.js', 'thornswood-menu-world.js', 'thornswood-menu-world-events.js']
  .map((f) => fs.readFileSync(path.join(ROOT, 'game', 'ui', f), 'utf8')).join('\n');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function between(a, b) {
  const i = gm.indexOf(a);
  const j = i < 0 ? -1 : gm.indexOf(b, i + a.length);
  return i < 0 || j < 0 ? null : gm.slice(i, j + b.length);
}
const clone = o => JSON.parse(JSON.stringify(o));

const POLICY = between('// NPC POPULATION POLICY BEGIN', '// NPC POPULATION POLICY END');
const BLOCK = between('// ==== thornswood world events ====', '// ==== end thornswood world events ====');
const STARTUP = between('// NPC SERVER STARTUP BEGIN', '// NPC SERVER STARTUP END');
yes('W1 the policy, the world events block and the NPC startup are in the gamemode', !!POLICY && !!BLOCK && !!STARTUP);
yes('W1 the block comes after the NPC startup, so the population it admits into exists',
    gm.indexOf('// ==== thornswood world events ====') > gm.indexOf('// NPC SERVER STARTUP END'));
yes('W1 the startup hands the population the events that are on', /events:\(\)=>globalThis\.__thornswoodWorldEventTable/.test(STARTUP));
yes('W1 the staff data carries world-events.json', /^"world-events\.json":\{/m.test(gm));

// ------------------------------------------------------------ the wiring --

const respawn = between('mp.onRespawn = guard(', '\n});');
yes('W2 mp.onRespawn asks the block before standing a dead NPC up, and refuses a member',
    !!respawn && /memberFallen\(actorId\)/.test(respawn) && /gone for its run'\);\s*return false;/.test(respawn) &&
    respawn.indexOf('memberFallen') < respawn.indexOf('isTemporarySpawn(actorId)'));
const claimFn = between('  function claim(actorId, profileId, toProfile) {', '\n  }\n');
yes('W2 a claim is refused while an event locks the building', !!claimFn && /var locked = eventLock\(building\);\s*if \(locked\) \{\s*toProfile\(profileId, locked\);\s*return true;/.test(claimFn));
yes('W2 a steward\'s grant is refused the same way', /var lockedGrant = eventLock\(building\);\s*if \(lockedGrant\) \{\s*toProfile\(profileId, lockedGrant\);\s*return true;/.test(gm));
const world = between('// ==== thornswood staff world controls ====', '// ==== end thornswood staff world controls ====');
yes('W2 Staff World has a World events tab, and only an admin may switch', !!world && /'dungeons','worldevents'\]\.indexOf\(tab\)<0/.test(world) &&
    /tab==='worldevents'&&action==='switch'[\s\S]{0,200}if\(!permit\(pid,'admin',tab\)\)said=\{no:'Only an authorized admin may switch a world event\.'\}/.test(world) &&
    /typeof flip\[2\]!=='boolean'[\s\S]{0,120}worldEvents\.setOn\(flip\[0\],flip\[1\],flip\[2\]\)/.test(world));
yes('W2 every switch is in the staff log', /staff\.record\('worldevent',pid/.test(world));
yes('W2 the menu lists the World events tab, placed under World, and its switch sends the view\'s revision',
    /\['dungeons','Dungeons'\],\['worldevents','World events'\]/.test(menu) && /'staff-patrols', 'staff-worldevents'/.test(menu) &&
    /K\.worldPage\('worldevents'/.test(menu) && /me\.send\('switch', \[v\.revision, r\.id, false\]\)/.test(menu) && /me\.send\('switch', \[v\.revision, r\.id, true\]\)/.test(menu));
yes('W2 the menu file is loaded with the others', /'thornswood-menu-world-dungeons\.js', 'thornswood-menu-world-events\.js'/.test(fs.readFileSync(path.join(ROOT, 'game', 'plugins', 'thornswood-front.js'), 'utf8')));

yes('W2 an admin can switch every event at once and bring a freed city\'s people back, each in the staff log',
    /tab==='worldevents'&&action==='all'[\s\S]{0,200}if\(!permit\(pid,'admin',tab\)\)/.test(world) && /allEvents\.setAll\(every\[0\],every\[1\]\)/.test(world) &&
    /tab==='worldevents'&&action==='people'[\s\S]{0,200}if\(!permit\(pid,'admin',tab\)\)/.test(world) && /peopleEvents\.bringBack\(back\[0\],back\[1\]\)/.test(world) &&
    /'every event '\+\(every\[1\]\?'on':'off'\)/.test(world) && /back\[1\]\+' people back'/.test(world));
yes('W2 the menu has the two all-at-once buttons and brings people back only for a freed city',
    /me\.send\('all', \[v\.revision, true\]\)/.test(menu) && /me\.send\('all', \[v\.revision, false\]\)/.test(menu) &&
    /!r\.on && r\.peopleGone[\s\S]{0,200}me\.send\('people', \[v\.revision, r\.id\]\)/.test(menu));

// ------------------------------------------------ the creation cellar (#9722) --

const heldTownFn = between('function heldTown(townKey) {', '\n}\n');
yes('W3 the cellar asks the world events which event holds a town', !!heldTownFn && /__thornswoodWorldEvents/.test(heldTownFn) && /heldBy\(/.test(heldTownFn));
yes('W3 a held town is left off the panel\'s list of towns', /if \(t && t\.start && !heldTown\(t\.key\)\) \{ out\.push/.test(gm));
const doorFn = between('function activateInHall(refrId, actorId, baseDesc) {', '\n}\n');
yes('W3 a held city\'s door stays shut and says so, before any pick is made', !!doorFn &&
    /const held = heldTown\(door\.town\);\s*if \(held\) \{\s*say\(actorId, 'This door is shut: '[^;]*;\s*return true;/.test(doorFn) &&
    doorFn.indexOf('heldTown(door.town)') < doorFn.indexOf('state.doorTown = door.town'));
const arriveFn = between('function arriveAt(actorId, townKey) {', '\n}\n');
yes('W3 nobody arrives in a held city, whenever their pick was made', !!arriveFn &&
    /const held = heldTown\(entry\.key\);\s*if \(held\) \{[\s\S]{0,240}return false;/.test(arriveFn) &&
    arriveFn.indexOf('heldTown(entry.key)') < arriveFn.indexOf("mp.set(actorId, 'spawnPoint'"));
yes('W3 the panel\'s town pick refuses a held city with why', /\} else if \(chargen\.heldBy && chargen\.heldBy\(town\)\) \{\s*r = \{ ok: false, why: 'it is held \(/.test(gm) &&
    /heldBy: heldTown,/.test(gm));

// ------------------------------------------------------- the staff's file --

const dataText = fs.readFileSync(path.join(ROOT, 'game', 'data', 'world-events.json'), 'utf8');
yes('D1 world-events.json is UTF-8 without a BOM', dataText.charCodeAt(0) !== 0xFEFF);
const SHIPPED = JSON.parse(dataText);

// ------------------------------------------------------------ the engine --

function engine(files) {
  const ids = new Map(), descs = new Map(), props = new Map();
  let nextDesc = 0x100, nextRef = 0xff000100;
  const e = {
    placed: [], removed: [],
    getIdFromDesc(d) { if (!ids.has(d)) { ids.set(d, nextDesc); descs.set(nextDesc, d); nextDesc++; } return ids.get(d); },
    getDescFromId(id) { if (descs.has(id)) return descs.get(id); return (id >>> 0).toString(16) + ':Runtime'; },
    makeProperty() {},
    setServerMadeNpcPlacements() {},
    get(id, key) { if (!props.has(id)) throw new Error('Form ' + id.toString(16) + ' not found'); return props.get(id)[key]; },
    set(id, key, value) { if (!props.has(id)) throw new Error('Form ' + id.toString(16) + ' not found'); props.get(id)[key] = value; },
    place(baseId) { const id = nextRef++; props.set(id, { baseDesc: descs.get(baseId) }); e.placed.push(id); return id; },
    getNpcAIState(id) {
      const p = props.get(id);
      return { isHuman: false, isDead: !!p.isDead, isDisabled: !!p.isDisabled, pos: p.locationalData.pos.slice(), cellOrWorld: e.getIdFromDesc(p.locationalData.cellOrWorldDesc) };
    },
    destroyActor(id) { props.delete(id); },
    setNpcServerControlled() {},
    callPapyrusFunction() {},
    getServerSettings() { return { privDir: 'priv' }; },
    writeFileWhole(p, text) { files[String(p).split('\\').join('/')] = String(text); },
    exists: id => props.has(id),
    props
  };
  return e;
}

function memoryDisk(files) {
  return {
    readFileSync(p) {
      const k = String(p).split('\\').join('/');
      if (!Object.prototype.hasOwnProperty.call(files, k)) { const er = new Error('ENOENT ' + k); er.code = 'ENOENT'; throw er; }
      return files[k];
    },
    mkdirSync() {}
  };
}

const DATA_FILE = 'gm/data/world-events.json';
// The catalogue's kept actors (NPC_POPULATION_DATA keep): two town animals of
// Falkreath, one on its ground and one in its inn, a sewer enemy on its ground,
// and a town animal of somewhere else.
const KEEP = [
  ['a1:Skyrim.esm', 'c1:Skyrim.esm', '3c:Skyrim.esm', [-36000, -89000, -3000], 512, 30, 'animal', 'city', 0, 4, 'falk-goats', 0, 'goat'],
  ['a2:Skyrim.esm', 'c2:Skyrim.esm', 'dead-mans-drink', [10, 10, 0], 512, 30, 'animal', 'city', 0, 4, 'falk-dog', 0, 'dog'],
  ['a3:Skyrim.esm', 'c3:Skyrim.esm', '3c:Skyrim.esm', [-36100, -89100, -3000], 512, 30, 'enemy', 'sewer', 1, 4, 'falk-rats', 0, 'skeever'],
  ['a4:Skyrim.esm', 'c1:Skyrim.esm', '3c:Skyrim.esm', [20000, -12000, -4500], 512, 30, 'animal', 'city', 0, 4, 'wr-goats', 0, 'goat']
];
const STATE = 'priv/world-events.json';

function server(files) {
  const mp = engine(files);
  const logs = [];
  const ctx = {
    mp, console: { log: line => logs.push(String(line)) }, Math, JSON, Number, Array, Object, Set, Map, Error, Reflect, String, parseInt, Date,
    __dirname: 'gm',
    require: name => name === 'fs' ? memoryDisk(files) : name === 'path' ? path.posix : require(name),
    setTimeout: (f) => f(),
    STAFF_DATA: { 'world-events.json': JSON.parse(files[DATA_FILE]) }
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(POLICY + '\nconst NPC_POPULATION_DATA={version:1,plugins:["Skyrim.esm"],keep:' + JSON.stringify(KEEP) + '};', ctx);
  // The catalogue's placed actors are the world's own forms.
  KEEP.forEach(row => mp.props.set(mp.getIdFromDesc(row[0]), { baseDesc: row[1], locationalData: { cellOrWorldDesc: row[2], pos: row[3].slice(), rot: [0, 0, 0] } }));
  const discarded = [];
  ctx.removeSpawned = id => { mp.removed.push(id); try { ctx.__thornswoodNpcPopulation.release(id); } catch (e) {} mp.destroyActor(id); return true; };
  function start() {
    vm.runInContext('globalThis.__thornswoodNpcPopulation=createNpcPopulation(mp,NPC_POPULATION_DATA,["Skyrim.esm"],null,' +
      '{run:"r",discard:id=>{globalThis.__discarded.push(id);removeSpawned(id);},events:()=>globalThis.__thornswoodWorldEventTable});' +
      'globalThis.__enrolled=[];globalThis.__thornswoodNpcRuntime={enroll:id=>globalThis.__enrolled.push(id)};', Object.assign(ctx, { __discarded: discarded }));
    const before = mp.placed.length;
    logs.length = 0;
    vm.runInContext(BLOCK, ctx);
    return { made: mp.placed.slice(before), logs: logs.slice(), api: ctx.__thornswoodWorldEvents };
  }
  function discover() {
    const out = [];
    for (const id of mp.props.keys()) out.push([id, ctx.__thornswoodNpcPopulation.configure(id, mp.getNpcAIState(id))]);
    return out;
  }
  return { mp, ctx, start, discover, discarded, logs };
}
function withFile(doc) { const files = {}; files[DATA_FILE] = JSON.stringify(doc); return files; }

{
  const s = server(withFile(SHIPPED));
  const r = s.start();
  yes('D1 the shipped file reads and every event in it starts off', !!r.api && r.api.view().error === '' &&
      r.api.view().rows.length === SHIPPED.events.length && r.api.view().rows.every(x => x.on === false));
  yes('D1 the shipped undead uprising fights at tier 2, the designer\'s difficulty', SHIPPED.events.find(e => e.id === 'undead-uprising').tier === 2);
  const t = r.api.worldEventsTable;
  const throwsOn = doc => { try { t(doc); return false; } catch (e) { return true; } };
  const one = { version: 1, events: [{ id: 'a', name: 'A', about: 'x', leash: 1024, tier: 2, bodyMinutes: 5, groups: [], locks: { buildings: [], holds: [] } }] };
  const bad = f => { const d = clone(one); f(d); return d; };
  yes('D2 a file with anything wrong is thrown out whole', !throwsOn(one) &&
      throwsOn(bad(d => { d.version = 2; })) && throwsOn(bad(d => { d.events.push(clone(d.events[0])); })) &&
      throwsOn(bad(d => { d.events[0].tier = 6; })) && throwsOn(bad(d => { d.events[0].locks.holds = ['nowhere']; })) &&
      throwsOn(bad(d => { d.events[0].groups = [{ id: 'g', name: 'G', world: '3c:Skyrim.esm', points: [[0, 0, 0]], bases: [] }]; })) &&
      throwsOn(bad(d => { d.events[0].groups = [{ id: 'g', name: 'G', world: '3c:Skyrim.esm', points: [[0, 0]], bases: ['1:Skyrim.esm'] }]; })));
  yes('K1 as shipped nothing is stood up and no state is written', r.made.length === 0 && s.mp.placed.length === 0);
  const up = SHIPPED.events.find(e => e.id === 'undead-uprising');
  yes('D3 the uprising: five groups in each of the four undead areas of Patrick\'s map, three to five members each, at dungeon doors in Tamriel',
      up.groups.length === 20 && up.groups.every(g => g.points.length >= 3 && g.points.length <= 5 && g.world === '3c:Skyrim.esm') &&
      ['Hjaalmarch', 'west Whiterun hold', 'the Pale and Winterhold border', 'Falkreath hold'].every(z => up.groups.filter(g => g.name.endsWith('(' + z + ')')).length === 5));
  // Patrick, 22 Dec 2026, C on q-uprising-zombies: the Storyteller's undead besides the map's.
  const doors = SHIPPED.events.find(e => e.id === 'undead-dungeon-doors'), roads = SHIPPED.events.find(e => e.id === 'undead-roads');
  const uprisingPlaces = new Set(up.groups.map(g => g.id));
  yes('D3 a few undead outside every other undead dungeon: three each, in Tamriel, none at a dungeon the map already holds',
      !!doors && doors.groups.length >= 30 && doors.groups.every(g => g.points.length === 3 && g.world === '3c:Skyrim.esm' && !uprisingPlaces.has(g.id)) &&
      doors.locks.buildings.length === 0 && doors.locks.holds.length === 0 && !doors.town);
  const HOLD9 = ['eastmarch', 'falkreath', 'haafingar', 'hjaalmarch', 'pale', 'reach', 'rift', 'whiterun', 'winterhold'];
  yes('D3 five small groups on the roads of each of the nine holds, three each, locking nothing',
      !!roads && roads.groups.length === 45 && HOLD9.every(h => roads.groups.filter(g => g.id.startsWith('roads-' + h + '-')).length === 5) &&
      roads.groups.every(g => g.points.length === 3 && g.world === '3c:Skyrim.esm') && roads.locks.buildings.length === 0 && !roads.town);
  const HELD = { markarth: 'the Forsworn', riften: 'the Black-Briar group', falkreath: 'the undead', winterhold: 'necromancers', whiterun: 'its corrupt court', morthal: 'the undead' };
  const holdTable = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'gamemode-tables', 'BUILDING_HOLD.json'), 'utf8'));
  yes('D3 six held cities, each on its own switch: its hold, its ground, its occupiers and its buildings, every one a building of that hold',
      Object.keys(HELD).every(h => {
        const e = SHIPPED.events.find(x => x.id === 'held-' + h);
        return e && e.name.endsWith(' held by ' + HELD[h]) && JSON.stringify(e.locks.holds) === JSON.stringify([h]) && e.town &&
          e.groups.length >= 3 && e.locks.buildings.length >= 10 && e.locks.buildings.every(b => holdTable[b] === h);
      }) && ['solitude', 'dawnstar', 'windhelm'].every(h => !SHIPPED.events.some(e => e.locks.holds.indexOf(h) >= 0)));
  // The staff panel counts the buildings, and one that is gone locks nothing.
  const DROPPED = JSON.parse(fs.readFileSync(path.join(ROOT, 'records', 'collection-dropped.json'), 'utf8')).dropped.map(p => ':' + p.name.toLowerCase());
  const told = JSON.stringify(SHIPPED.events).toLowerCase();
  yes('D3 no event names a building, a spot or a person of a plugin the servers stopped loading', DROPPED.length > 0 && DROPPED.every(n => told.indexOf(n + '"') < 0));
}

const DOC = {
  version: 1,
  events: [
    { id: 'uprising', name: 'The undead uprising', about: 'Remnants at dungeon doors.', leash: 1024, tier: 2, bodyMinutes: 5,
      groups: [{ id: 'bleak', name: 'At Bleak Falls', world: '3c:Skyrim.esm', points: [[100, 200, 300], [140, 200, 300], [180, 200, 300]],
        bases: ['567c8:Skyrim.esm', 'bccc7:Skyrim.esm', 'bccc7:Skyrim.esm'] }],
      locks: { buildings: ['shack-1'], holds: [] } },
    { id: 'falkreath-held', name: 'The undead hold Falkreath', about: 'Falkreath is held.', leash: 1024, tier: 3, bodyMinutes: 5,
      town: { worlds: [], squares: { '3c:Skyrim.esm': ['-9,-22'] } },
      groups: [], locks: { buildings: ['dead-mans-drink'], holds: ['falkreath'] } }
  ]
};

{
  const files = withFile(DOC);
  const s = server(files);
  let r = s.start();
  const api = () => s.ctx.__thornswoodWorldEvents;
  yes('K2 before a switch nothing stands, nothing is locked and no city is held', r.made.length === 0 &&
      api().claimRefusal('shack-1') === null && api().heldBy('falkreath') === null);
  yes('K2 a switch on a revision the view did not show is refused', api().setOn(5, 'uprising', true) === false && s.mp.placed.length === 0);
  yes('K2 switching off an event that is off is refused', api().setOn(0, 'uprising', false) === false);
  yes('K3 switched on: the three of its group stand', api().setOn(0, 'uprising', true) === true && s.mp.placed.length === 3);
  const st = JSON.parse(files[STATE]);
  const first = s.mp.props.get(parseInt(st.slots['uprising/bleak#0'], 16));
  yes('K3 a member stands at its own point, made from its record, marked with its event, group, slot and run',
      first.locationalData.cellOrWorldDesc === '3c:Skyrim.esm' && JSON.stringify(first.locationalData.pos) === '[100,200,300]' &&
      first.baseDesc === '567c8:Skyrim.esm' && first.thornswoodWorldEvent.event === 'uprising' && first.thornswoodWorldEvent.slot === 0 &&
      first.thornswoodWorldEvent.run === st.events.uprising.run && /^[0-9a-f]{16}$/.test(st.events.uprising.run));
  yes('K3 the policy gave it the event\'s rule: home at its point, a five minute body, not disabled',
      first.spawnDelay === 5 * 60 && JSON.stringify(first.spawnPoint.pos) === '[100,200,300]' &&
      first.thornswoodNpcHome.source === 'event:uprising/bleak' && !first.isDisabled && first.thornswoodNpcCommanded === undefined);
  yes('K3 every member is enrolled in the shared runtime', s.ctx.__enrolled.length === 3);
  yes('K3 while it is on its building cannot be claimed, and the other event\'s can', /^The undead uprising: nobody can claim this/.test(api().claimRefusal('shack-1')) &&
      api().claimRefusal('dead-mans-drink') === null && api().heldBy('falkreath') === null);
  yes('K3 the state names nobody: events, slots and form ids only', !/profile|name|actor/i.test(files[STATE]));
  const view = api().view().rows.find(x => x.id === 'uprising');
  yes('K3 the view shows it on, three standing of three', view.on && view.standing === 3 && view.slots === 3 && view.fallen === 0);

  const again = s.start(), seen = s.discover();
  yes('K4 a restart stands up nothing new and discards nothing', again.made.length === 0 && s.discarded.length === 0 && seen.every(([, p]) => !!p));

  // a member is killed: its body lies, then the engine would stand it up
  const deadId = parseInt(st.slots['uprising/bleak#1'], 16);
  s.mp.props.get(deadId).isDead = true;
  yes('K5 a dead member whose body still lies is not replaced', s.start().made.length === 0);
  yes('K5 at its return the block claims it as a member', api().memberFallen(deadId) === true);
  const st5 = JSON.parse(files[STATE]);
  yes('K5 it is taken out of the world and its slot is dead for the run', !s.mp.exists(deadId) && st5.dead.indexOf('uprising/bleak#1') >= 0 && !st5.slots['uprising/bleak#1']);
  yes('K5 a restart does not stand it up again', s.start().made.length === 0);
  yes('K5 a creature that is no member is left to the engine', (function () { const id = s.mp.place(s.mp.getIdFromDesc('1:Skyrim.esm')); s.mp.set(id, 'locationalData', { cellOrWorldDesc: '3c:Skyrim.esm', pos: [0, 0, 0], rot: [0, 0, 0] }); return api().memberFallen(id) === false && s.mp.exists(id); })());

  // switched off: every member goes and the lock lifts
  const rev = JSON.parse(files[STATE]).revision;
  const standing = Object.values(JSON.parse(files[STATE]).slots).map(h => parseInt(h, 16));
  yes('K6 switched off, every member is taken out of the world', api().setOn(rev, 'uprising', false) === true && standing.every(id => !s.mp.exists(id)));
  const st6 = JSON.parse(files[STATE]);
  yes('K6 its slots and its dead are forgotten and its building can be claimed', Object.keys(st6.slots).length === 0 && st6.dead.length === 0 &&
      api().claimRefusal('shack-1') === null && s.ctx.__thornswoodWorldEventTable.events.length === 0);

  // on again: a new run, everyone stands, the one killed before too
  const before = s.mp.placed.length;
  yes('K7 switched on again, a new run stands all three again', api().setOn(st6.revision, 'uprising', true) === true && s.mp.placed.length - before === 3 &&
      JSON.parse(files[STATE]).events.uprising.run !== st.events.uprising.run);

  // a form of an earlier run is discarded when the population meets it
  const old = s.mp.place(s.mp.getIdFromDesc('567c8:Skyrim.esm'));
  s.mp.set(old, 'locationalData', { cellOrWorldDesc: '3c:Skyrim.esm', pos: [100, 200, 300], rot: [0, 0, 0] });
  s.mp.set(old, 'thornswoodWorldEvent', { event: 'uprising', group: 'bleak', slot: 0, run: st.events.uprising.run });
  s.discover();
  yes('K8 a member of a run that is over is taken out of the world', s.discarded.includes(old) && !s.mp.exists(old));

  // the held city
  const rev9 = JSON.parse(files[STATE]).revision;
  yes('K9 a held city: its hold is held and its building locked while its event is on', api().setOn(rev9, 'falkreath-held', true) === true &&
      api().heldBy('Falkreath') === 'The undead hold Falkreath' && /nobody can claim this/.test(api().claimRefusal('dead-mans-drink')));
  const P = d => s.mp.props.get(s.mp.getIdFromDesc(d));
  yes('K11 its own people die: the town animal on its ground and the one in its locked inn are out of the world, marked with what they were',
      P('a1:Skyrim.esm').isDisabled === true && P('a2:Skyrim.esm').isDisabled === true &&
      P('a1:Skyrim.esm').thornswoodWorldEventGone.event === 'falkreath-held' && P('a1:Skyrim.esm').thornswoodWorldEventGone.disabled === false);
  yes('K11 a sewer enemy on its ground and a town animal of another city are left alone',
      P('a3:Skyrim.esm').isDisabled === undefined && P('a4:Skyrim.esm').isDisabled === undefined);
  const row11 = api().view().rows.find(x => x.id === 'falkreath-held');
  yes('K11 the view counts its two people, gone', row11.people === 2 && row11.peopleGone === true);
  const rev11 = JSON.parse(files[STATE]).revision;
  yes('K11 nobody can bring its people back while the city is held', api().bringBack(rev11, 'falkreath-held') === false && P('a1:Skyrim.esm').isDisabled === true);
  yes('K11 freed, the city opens but its people stay dead', api().setOn(rev11, 'falkreath-held', false) === true &&
      api().heldBy('falkreath') === null && api().claimRefusal('dead-mans-drink') === null &&
      P('a1:Skyrim.esm').isDisabled === true && JSON.parse(files[STATE]).events['falkreath-held'].peopleGone === true);
  const again11 = s.start();
  yes('K11 a restart keeps them dead', again11.api.view().rows.find(x => x.id === 'falkreath-held').peopleGone === true && P('a2:Skyrim.esm').isDisabled === true);
  const rev11b = JSON.parse(files[STATE]).revision;
  yes('K11 an admin brings them back while it is off: as they were, unmarked', api().bringBack(rev11b, 'falkreath-held') === true &&
      P('a1:Skyrim.esm').isDisabled === false && P('a2:Skyrim.esm').isDisabled === false && P('a1:Skyrim.esm').thornswoodWorldEventGone === null &&
      JSON.parse(files[STATE]).events['falkreath-held'].peopleGone === false);
  yes('K11 an event with no city has no people to bring back', api().bringBack(JSON.parse(files[STATE]).revision, 'uprising') === false);

  // every event at once
  const rev12 = JSON.parse(files[STATE]).revision;
  yes('K12 every event switched on in one press', api().setAll(rev12, true) === true && api().isOn('uprising') && api().isOn('falkreath-held') &&
      JSON.parse(files[STATE]).revision === rev12 + 1 && P('a1:Skyrim.esm').isDisabled === true);
  const rev12b = JSON.parse(files[STATE]).revision;
  yes('K12 nothing to switch is refused', api().setAll(rev12b, true) === false);
  yes('K12 every event switched off in one press: no member stands, nothing held', api().setAll(rev12b, false) === true &&
      !api().isOn('uprising') && !api().isOn('falkreath-held') && Object.keys(JSON.parse(files[STATE]).slots).length === 0 && api().heldBy('falkreath') === null);
  yes('K12 a press on an old revision is refused', api().setAll(rev12b, true) === false);
}

{
  const files = withFile(DOC);
  files[STATE] = '{not json';
  const s = server(files);
  const r = s.start();
  yes('K10 a state file that will not read: nothing stood up, nothing locked, no switch, and the view says why',
      r.made.length === 0 && r.api.setOn(0, 'uprising', true) === false && r.api.claimRefusal('shack-1') === null &&
      /would not read/.test(r.api.view().error) && files[STATE] === '{not json');
}

// #9737: a run people cleared is a story beat, and the server proposes the next war stage.
{
  const files = withFile(DOC);
  const s = server(files);
  const beats = [];
  s.ctx.__thornswoodWorldStage = { suggestAfter: b => { beats.push(b); return { ok: true }; } };
  s.start();
  const api = () => s.ctx.__thornswoodWorldEvents;
  api().setOn(0, 'uprising', true);
  const ids = Object.values(JSON.parse(files[STATE]).slots).map(h => parseInt(h, 16));
  const fall = id => { s.mp.props.get(id).isDead = true; return api().memberFallen(id); };
  fall(ids[0]); fall(ids[1]);
  yes('C1 two of three fallen is not the end of it: nothing is proposed', ids.length === 3 && beats.length === 0);
  fall(ids[2]);
  yes('C2 the last member falls: the world stage is asked once, saying what people cleared',
      beats.length === 1 && beats[0] === 'The undead uprising cleared' && s.logs.some(l => /uprising: cleared; the server proposes/.test(l)));
  const st = JSON.parse(files[STATE]);
  yes('C3 the event stays on and its dead stay dead: the proposal moves nothing here', st.events.uprising.on === true && st.dead.length === 3);
  yes('C4 the same member coming back again asks nothing more', (api().memberFallen(ids[2]), beats.length === 1));
  yes('C5 switching it off is staff\'s own act, not a beat, so it proposes nothing', api().setOn(st.revision, 'uprising', false) === true && beats.length === 1);
  api().setOn(JSON.parse(files[STATE]).revision, 'uprising', true);
  const ids2 = Object.values(JSON.parse(files[STATE]).slots).map(h => parseInt(h, 16));
  ids2.forEach(fall);
  yes('C6 a new run cleared again is a new beat', beats.length === 2);
  delete s.ctx.__thornswoodWorldStage;
  api().setOn(JSON.parse(files[STATE]).revision, 'uprising', false);
  api().setOn(JSON.parse(files[STATE]).revision, 'uprising', true);
  Object.values(JSON.parse(files[STATE]).slots).map(h => parseInt(h, 16)).forEach(fall);
  yes('C7 with no world stage loaded the log says nothing was proposed', s.logs.some(l => /cleared, and the world stage is not loaded/.test(l)));
  const code = BLOCK.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  yes('C8 the events block never moves or proposes a stage itself: it only asks suggestAfter',
      !/setWorldStage|proposeWorldStage|confirmWorldStage/.test(code) && /suggestAfter\(/.test(code));
}

console.log(fail ? 'FAIL ' + fail + ' of ' + (pass + fail) : 'PASS all ' + pass);
process.exitCode = fail ? 1 : 0;
