// test-8088-dungeon-door.js
//
// #8088. Patrick, 6 Dec 2026: a panel when somebody tries to go into a
// dungeon, saying it is active and which tier it is. E on a door into a
// cave, dungeon or sewer with a tier is held back and the panel goes up with
// the place's name, its tier, what the tier means for its enemies and chests,
// and how many people are inside (and of them, how many in your party).
// Enter presses the same door again for that person, and that press is let
// through; Turn back or Escape leaves it shut. A door between rooms of one
// place, the way out, and a door into anywhere with no tier never ask.
//
// A. The dungeon entry block from game/gamemode.js, in a box with a world
//    of two joined dungeon rooms, a house and three people.
// B. Where onActivate asks it: after the locks, before the door they came in by.
// C. The real door table and the real tiers: doors ask, and every tier has words.
// D. The real panel, with the real bridge.
// E. The front plugin loads it and holds the keyboard while it is up.
// F. A pick of tiers (#8101): a way in of the tier table offers each tier
//    the place has, and a higher tier is entered in its copy of the room.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const REPO_DIR = path.join(__dirname, '..', '..');
const makePage = require('../../tests/fixtures/panel-page');
const CR = String.fromCharCode(13);
function read(p) { return fs.readFileSync(path.join(REPO_DIR, p), 'utf8').split(CR).join(''); }

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function slice(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) { return null; }
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? null : src.slice(a, b + end.length);
}
const EM = String.fromCharCode(0x2014);
const BANNED = new RegExp('pla' + 'yer', 'i');
function clean(s) { return String(s).indexOf(EM) < 0 && !BANNED.test(String(s)); }

const gm = read('game/gamemode.js');
const front = read('game/plugins/thornswood-front.js');
const page = read('game/ui/thornswood-dungeon.js');
const block = slice(gm, '// ==== thornswood dungeon entry ====', '// ==== end thornswood dungeon entry ====');
yes('the dungeon entry block is in the built gamemode', !!block);

// ===================================================================== A. the block
const WORLD = '3c:Skyrim.esm';
const TEMPLE = 'A1:Skyrim.esm';   // tier 2, the first room
const BARROW = 'B1:Skyrim.esm';   // tier 2, the room past it
const HOUSE = 'C1:Skyrim.esm';    // no tier
const DOOR_IN = 'd1:Skyrim.esm';      // on the road, into the temple
const DOOR_OUT = 'd2:Skyrim.esm';     // in the temple, out to the road
const DOOR_DEEPER = 'd3:Skyrim.esm';  // in the temple, into the barrow
const DOOR_BACK = 'd4:Skyrim.esm';    // in the barrow, back to the temple
const DOOR_HOUSE = 'd5:Skyrim.esm';   // on the road, into the house
// #8101: a mine with a pick of three tiers, its tier 2 and 3 copies.
const MINE = 'E1:Skyrim.esm';
const MINE2 = '200000:Thornswood-Content.esp';
const MINE3 = '204000:Thornswood-Content.esp';
const DOOR_MINE = 'd6:Skyrim.esm';    // on the road, into the mine
const MINE_PLACE = {
  name: 'Redbelly Mine', tiers: [1, 2, 3], cells: [MINE],
  waysIn: { [DOOR_MINE]: { room: MINE, pos: [1521.5, -340.5, 217.75], rot: [0, 0, -Math.PI / 2] } },
  copies: { 2: { first: '200000', cells: { [MINE]: MINE2 } }, 3: { first: '204000', cells: { [MINE]: MINE3 } } },
  // #8854: who stands in each tier and who guards its end chest.
  enemies: { 1: ['skeever'], 2: ['spider', 'skeever'], 3: ['spider', 'skeever', 'bandit'] },
  bosses: { 2: { word: 'a bandit chief' } }
};
const MINE_ENEMIES = {
  bases: { skeever: { word: 'skeevers' }, spider: { word: 'frostbite spiders' }, bandit: { word: 'bandits' } },
  endChestLock: { 2: 1, 3: 25, 4: 50, 5: 75 }
};
// #8107: a crypt whose one tier is 4, which needs 3 or more of a party going in together.
const CRYPT = 'F1:Skyrim.esm';
const DOOR_CRYPT = 'd7:Skyrim.esm';   // on the road, into the crypt
// #9541: a chamber every tier of the mine shares, which only tier 3 reaches,
// and its door back into the mine, which leads into tier 3's copy.
const CHAMBER = 'C9:Skyrim.esm';
const DOOR_CHAMBER_BACK = 'd8:Skyrim.esm';
MINE_PLACE.waysOut = { [DOOR_CHAMBER_BACK]: { room: MINE, tier: 3, why: 'the way back from a chamber only tier 3 reaches' } };
const REFS = {
  [DOOR_IN]: { id: 0xd1, cell: WORLD, pos: [100, 0, 0] },
  [DOOR_OUT]: { id: 0xd2, cell: TEMPLE, pos: [0, 0, 0] },
  [DOOR_DEEPER]: { id: 0xd3, cell: TEMPLE, pos: [900, 0, 0] },
  [DOOR_BACK]: { id: 0xd4, cell: BARROW, pos: [0, 0, 0] },
  [DOOR_HOUSE]: { id: 0xd5, cell: WORLD, pos: [3000, 0, 0] },
  [DOOR_MINE]: { id: 0xd6, cell: WORLD, pos: [-3000, 0, 0] },
  [DOOR_CRYPT]: { id: 0xd7, cell: WORLD, pos: [6000, 0, 0] },
  [DOOR_CHAMBER_BACK]: { id: 0xd8, cell: CHAMBER, pos: [0, 0, 0] }
};
const ME = 0x14, FRIEND = 0x15, STRANGER = 0x16, OTHER = 0x17, PAL = 0x18;
function world(extra) {
  const actors = {
    [ME]: { profileId: 100, cell: WORLD, pos: [130, 0, 0] },
    [FRIEND]: { profileId: 101, cell: BARROW, pos: [10, 0, 0] },
    [STRANGER]: { profileId: 102, cell: TEMPLE, pos: [10, 0, 0] },
    [OTHER]: { profileId: 103, cell: WORLD, pos: [5000, 0, 0] },
    [PAL]: { profileId: 104, cell: WORLD, pos: [9000, 0, 0] }
  };
  const byId = {};
  for (const d of Object.keys(REFS)) { byId[REFS[d].id] = d; }
  const sets = [], calls = [], logs = [], props = {};
  const W = { actors: actors, sets: sets, calls: calls, logs: logs, props: props, onActivate: null, reads: 0, party: [100, 101] };
  const mp = standInEngine({
    makeProperty: function (name, o) { props[name] = o; },
    set: function (id, name, v) {
      sets.push({ id: id, name: name, v: v });
      if (name === 'locationalData' && actors[id]) { actors[id].cell = v.cellOrWorldDesc; actors[id].pos = v.pos.slice(); }
    },
    getIdFromDesc: function (d) { W.reads++; return REFS[d] ? REFS[d].id : 0; },
    getDescFromId: function (id) { return byId[id] || ('ff' + Number(id).toString(16) + ':Skyrim.esm'); },
    get: function (id, what) {
      if (id === 0 && what === 'onlinePlayers') { return W.online || Object.keys(actors).map(Number); }
      const a = actors[id];
      if (a) {
        if (what === 'profileId') { return a.profileId; }
        if (what === 'isDead') { return a.dead === true; }
        if (what === 'worldOrCellDesc') { return a.cell; }
        if (what === 'pos') { return a.pos.slice(); }
        if (what === 'isDead') { return !!a.dead; }
      }
      const d = byId[id];
      if (d) {
        if (what === 'worldOrCellDesc') { return REFS[d].cell; }
        if (what === 'pos') { return REFS[d].pos.slice(); }
      }
      throw new Error('no ' + what + ' on ' + id);
    },
    callPapyrusFunction: function (kind, cls, fn, self, args) {
      calls.push({ kind: kind, cls: cls, fn: fn, self: self, args: args });
      // The engine's Activate fires onActivate again, inside this call.
      const door = REFS[self.desc];
      const actor = Number('0x' + String(args[0].desc).split(':')[0].replace(/^ff/, ''));
      const answer = W.onActivate(actor, door.id, self.desc);
      calls[calls.length - 1].letThrough = answer === '';
      if (answer === '') { actors[actor].cell = door === REFS[DOOR_IN] ? TEMPLE : actors[actor].cell; }
    }
  });
  const loot = {
    tierOf: function (desc) {
      return { 'a1:skyrim.esm': 2, 'b1:skyrim.esm': 2, 'e1:skyrim.esm': 1, '200000:thornswood-content.esp': 2,
        '204000:thornswood-content.esp': 3, 'f1:skyrim.esm': 4 }[desc] || 0;
    },
    TIER_PLACES: [MINE_PLACE],
    TIER_ENEMIES: MINE_ENEMIES,
    PILES: {
      1: { chest: { gold: [2, 5] }, end: { gold: [5, 10], gear: 'low' } }, 2: { chest: { gold: [3, 6] }, end: { gold: [10, 20], gear: 'low' } },
      3: { chest: { gold: [5, 10] }, end: { gold: [20, 40], gear: 'low' } }, 4: { chest: { gold: [10, 20] }, end: { gold: [50, 100], gear: 'medium' } },
      5: { chest: { gold: [20, 40] }, end: { gold: [100, 250], gear: 'high' } }
    }
  };
  const social = {
    partyOf: function (pid) { return W.party.indexOf(pid) >= 0 ? { leader: W.party[0], members: W.party.slice() } : null; },
    actorForProfile: function (pid) { return { 100: ME, 101: FRIEND, 102: STRANGER, 103: OTHER, 104: PAL }[pid] || 0; }
  };
  const box = {
    mp: mp, console: console, JSON: JSON, Object: Object, Number: Number, String: String, Math: Math, Date: Date,
    log: function () { logs.push(Array.prototype.slice.call(arguments).join(' ')); },
    BUILDING_BY_DOOR: { [DOOR_IN]: TEMPLE, [DOOR_OUT]: TEMPLE, [DOOR_DEEPER]: BARROW, [DOOR_BACK]: TEMPLE, [DOOR_HOUSE]: HOUSE,
      [DOOR_MINE]: MINE, [DOOR_CRYPT]: CRYPT, [DOOR_CHAMBER_BACK]: MINE },
    BUILDING_NAME: { [TEMPLE]: 'Bleak Falls Temple', [BARROW]: 'Bleak Falls Barrow', [HOUSE]: 'Riverwood Trader' }
  };
  box.globalThis = box;
  box.__thornswoodDungeonClaims = require('../../tests/no-claim-rules');
  box.__thornswoodDungeonLoot = loot;
  box.__thornswoodSocial = social;
  box.__thornswoodProperty = { wayOut: function (d) { return d === DOOR_OUT; } };
  Object.assign(box, extra || {});
  vm.createContext(box);
  vm.runInContext(block, box);
  W.api = box.__thornswoodDungeonEntry;
  W.onActivate = function (actor, refrId, desc) { return W.api.pressed(actor, refrId, desc); };
  W.views = function (who) { return sets.filter(function (s) { return s.id === who && s.name === 'thornswoodDungeonView'; }); };
  return W;
}

if (block) {
  const W = world();
  const api = W.api;
  yes('A1 the block hangs pressed and command on __thornswoodDungeonEntry', !!api && typeof api.pressed === 'function' &&
      typeof api.command === 'function');
  yes('A2 the panel\'s view is an owner-only property', !!W.props.thornswoodDungeonView &&
      W.props.thornswoodDungeonView.isVisibleByOwner === true && W.props.thornswoodDungeonView.isVisibleByNeighbors === false);
  yes('A3 and its owner script hands each send to window.thornswoodDungeon.setData once',
      /thornswoodDungeonAt === v\.at/.test(W.props.thornswoodDungeonView.updateOwner) &&
      /window\.thornswoodDungeon\.setData\(d\)/.test(W.props.thornswoodDungeonView.updateOwner));

  // E on the door into the temple, from the road.
  const asked = api.pressed(ME, 0xd1, DOOR_IN);
  const v = (W.views(ME)[0] || {}).v || {};
  yes('A4 E on the door into a tiered place from outside is held back and asks', asked === 'asked' && v.open === true);
  yes('A5 the panel names the place and its tier, out of five',
      v.name === 'Bleak Falls Temple' && v.tier === 2 && v.tierWord === 'Tier 2' && v.of === 5);
  yes('A6 the server omits combat multipliers and loot hints', !('enemies' in v) && !('chests' in v) && !('lock' in v));
  yes('A8 the door sends no occupancy information', !('people' in v) && !('party' in v) && !('inside' in v));
  // v.at is the time it was shown (Date.now()), whose digits hold 101 or 102
  // in a few runs in a hundred, so it is left out, and an id is looked for as
  // a whole number, never inside a longer one.
  const shown = Object.keys(v).filter(function (k) { return k !== 'at'; }).map(function (k) { return JSON.stringify(v[k]); }).join(' ');
  yes('A9 and nobody is named', !/(^|[^0-9])10[12]([^0-9]|$)/.test(shown));

  // The doors that never ask.
  W.actors[ME].cell = TEMPLE;
  yes('A10 the door between two rooms of one place does not ask', api.pressed(ME, 0xd3, DOOR_DEEPER) === '');
  W.actors[ME].cell = BARROW;
  yes('A11 nor the one back', api.pressed(ME, 0xd4, DOOR_BACK) === '');
  W.actors[ME].cell = TEMPLE;
  yes('A12 nor the way out', api.pressed(ME, 0xd2, DOOR_OUT) === '');
  W.actors[ME].cell = WORLD;
  yes('A13 nor a door into a house, which has no tier', api.pressed(ME, 0xd5, DOOR_HOUSE) === '');
  yes('A14 nor a door the table does not know', api.pressed(ME, 0xd9, 'd9:Skyrim.esm') === '');
  W.actors[0xff000001] = { profileId: -1, cell: WORLD, pos: [130, 0, 0] };
  yes('A15 nor an NPC going through', api.pressed(0xff000001, 0xd1, DOOR_IN) === '');
  delete W.actors[0xff000001];
  W.actors[ME].cell = CHAMBER;
  yes('A15a nor the way back from a chamber only one tier reaches, which leads into that tier\'s copy (#9541)',
      api.pressed(ME, 0xd8, DOOR_CHAMBER_BACK) === '' && api.wayBackOf(DOOR_CHAMBER_BACK) === 3 &&
      api.wayBackOf(DOOR_MINE) === 0);
  W.actors[ME].cell = WORLD;

  // Enter.
  W.sets.length = 0;
  api.pressed(ME, 0xd1, DOOR_IN);
  const said = [];
  api.command(['/dungeon', 'enter'], ME, 100, function (p, line) { said.push(line); });
  const call = W.calls[0] || {};
  yes('A16 Enter presses the same door for the same person on the server (ObjectReference.Activate)',
      W.calls.length === 1 && call.kind === 'method' && call.cls === 'ObjectReference' && call.fn === 'Activate' &&
      call.self.type === 'form' && call.self.desc === DOOR_IN && call.args[0].type === 'form' && call.args[1] === false);
  yes('A17 and that press comes back through onActivate and is let through, so the engine moves them',
      call.letThrough === true && W.actors[ME].cell === TEMPLE);
  yes('A18 the panel closes, and nothing is said', said.length === 0 &&
      W.views(ME).length === 2 && W.views(ME)[1].v.open === false);
  yes('A19 each send has a later at than the last, so the owner script draws every one',
      W.views(ME)[1].v.at > W.views(ME)[0].v.at);
  W.actors[ME].cell = WORLD;
  yes('A20 and the next press on that door asks again', api.pressed(ME, 0xd1, DOOR_IN) === 'asked');

  // Enter from too far away.
  W.actors[ME].pos = [2000, 0, 0];
  const far = [];
  W.calls.length = 0;
  api.command(['/dungeon', 'enter'], ME, 100, function (p, line) { far.push(line); });
  yes('A21 Enter after walking away from the door presses nothing and says to press it again',
      W.calls.length === 0 && far.length === 1 && /no longer at the door/.test(far[0]));
  W.actors[ME].pos = [130, 0, 0];
  const twice = [];
  api.command(['/dungeon', 'enter'], ME, 100, function (p, line) { twice.push(line); });
  yes('A22 an Enter with no door asked about presses nothing', W.calls.length === 0 && twice.length === 1);

  // Turn back.
  api.pressed(ME, 0xd1, DOOR_IN);
  W.sets.length = 0;
  api.command(['/dungeon', 'back'], ME, 100, function () { });
  const after = [];
  api.command(['/dungeon', 'enter'], ME, 100, function (p, line) { after.push(line); });
  yes('A23 Turn back closes the panel and forgets the door, so a late Enter goes nowhere',
      W.views(ME)[0].v.open === false && W.calls.length === 0 && after.length === 1);

  // Alone, and a party all inside.
  W.actors[STRANGER].cell = WORLD;
  api.pressed(ME, 0xd1, DOOR_IN);
  const last = W.views(ME)[W.views(ME).length - 1].v;
  yes('A24 an occupied room has no count', !('inside' in last));
  W.actors[FRIEND].cell = WORLD;
  api.pressed(ME, 0xd1, DOOR_IN);
  yes('A25 an empty room has no count either', !('inside' in W.views(ME).slice(-1)[0].v));

  const reads = W.reads;
  api.pressed(ME, 0xd1, DOOR_IN);
  yes('A26 where each door stands is read from the server once', W.reads === reads);

  // The party's leader decides (#8998): ME (100) leads, FRIEND (101) follows.
  const toldH = [];
  const tell = function (pid, line) { toldH.push(pid + ': ' + line); };
  const lastView = function (who) { const v = W.views(who); return v[v.length - 1].v; };
  W.actors[FRIEND].pos = [140, 0, 0];
  W.actors[FRIEND].cell = WORLD;
  W.actors[ME].pos = [130, 0, 0];
  W.actors[ME].cell = WORLD;
  api.pressed(FRIEND, 0xd1, DOOR_IN);
  let fv = lastView(FRIEND);
  yes('H1 a member who presses first cannot pick a tier or go in, and can get ready',
    fv.canPick === false && fv.canReady === true && fv.canEnter === false && /leader picks the tier/.test(fv.note));
  const beforeMember = W.calls.length;
  api.command(['/dungeon', 'enter'], FRIEND, 101, tell);
  yes('H2 the member\'s Enter goes nowhere and says why',
    W.calls.length === beforeMember && toldH.length === 1 && toldH.every(function (l) { return /^101: .*leader picks the tier/.test(l); }));
  api.command(['/dungeon', 'tier', '2'], FRIEND, 101, tell);
  yes('H3 the member cannot pick a tier', /^101: Your party's leader picks the tier\.$/.test(toldH[toldH.length - 1]));
  api.pressed(ME, 0xd1, DOOR_IN);
  let mv = lastView(ME);
  yes('H4 the leader picks and may go in, and sees nobody ready yet',
    mv.canPick === true && mv.canEnter === true && mv.canReady === false && mv.partyCount === 1 && mv.readyCount === 0);
  api.command(['/dungeon', 'ready'], ME, 100, tell);
  yes('H5 the leader has no Ready of their own', !(W.views(ME).length && lastView(ME).ready));
  api.command(['/dungeon', 'ready'], FRIEND, 101, tell);
  api.command(['/dungeon', 'refresh'], ME, 100, tell);
  mv = lastView(ME);
  yes('H6 the member\'s Ready shows on the leader\'s panel', mv.readyCount === 1 && mv.partyCount === 1);
  W.actors[FRIEND].pos = [5000, 0, 0];
  const beforeLead = W.calls.length;
  api.command(['/dungeon', 'enter'], ME, 100, tell);
  yes('H7 a ready member who walked away is left, and the leader goes in alone', W.calls.length === beforeLead + 1 && W.actors[ME].cell === TEMPLE);
  yes('H8 the member left outside is told where the party went',
    toldH.some(function (l) { return /^101: Your party's leader took the party into .*Press its door to join them\.$/.test(l); }));
  W.actors[FRIEND].pos = [140, 0, 0];
  api.pressed(FRIEND, 0xd1, DOOR_IN);
  fv = lastView(FRIEND);
  yes('H9 with the leader inside, the member is offered the party\'s tier and Enter',
    fv.canEnter === true && fv.canReady === false && fv.offered.length === 1 && /Press Enter to join/.test(fv.note) && !/inside/.test(fv.note));
  const beforeFollow = W.calls.length;
  api.command(['/dungeon', 'enter'], FRIEND, 101, tell);
  yes('H10 and Enter takes them to the party', W.calls.length === beforeFollow + 1 && W.actors[FRIEND].cell === TEMPLE);
  W.actors[ME].cell = WORLD; W.actors[FRIEND].cell = WORLD;
  api.pressed(ME, 0xd1, DOOR_IN);
  api.pressed(FRIEND, 0xd1, DOOR_IN);
  api.command(['/dungeon', 'ready'], FRIEND, 101, tell);
  const beforeBoth = W.calls.length;
  api.command(['/dungeon', 'enter'], ME, 100, tell);
  yes('H11 the leader\'s Enter takes the ready member at the door in too', W.calls.length === beforeBoth + 2 &&
    W.actors[ME].cell === TEMPLE && W.actors[FRIEND].cell === TEMPLE && lastView(FRIEND).open === false);
  yes('H12 every line toldH is clean', toldH.every(clean));

  yes('A28 the words are clean', clean(block.split("'onlinePlayers'").join('')));
}

// ===================================================================== F. a pick of tiers
if (block) {
  const W = world();
  const api = W.api;
  W.actors[ME].pos = [-2970, 0, 0];
  W.actors[STRANGER].cell = MINE2;
  W.actors[FRIEND].cell = MINE3;
  const asked = api.pressed(ME, 0xd6, DOOR_MINE);
  const v = (W.views(ME)[0] || {}).v || {};
  const offered = (v.offered || []).map(function (c) { return c.tier; });
  yes('F1 E on a way in of the tier table asks, and names the place as the table does',
      asked === 'asked' && v.open === true && v.name === 'Redbelly Mine');
  yes('F2 it offers every tier the place has, the lowest first, and the lowest is picked',
      offered.join() === '1,2,3' && v.tier === 1);
  yes('F3 the lowest tier keeps occupancy private', !('people' in v));
  const picked = function (t) {
    api.command(['/dungeon', 'tier', String(t)], ME, 100, function () { });
    const all = W.views(ME);
    return all.length ? all[all.length - 1].v : null;
  };
  yes('F2b the lowest tier lists possible enemies', v.enemyKinds === 'Possible enemies: skeevers.');
  const t3 = picked(3);
  yes('F4 tier 3 lists only possible enemy types', t3.tier === 3 &&
      t3.enemyKinds === 'Possible enemies: frostbite spiders, skeevers and bandits.');
  const t2 = picked(2);
  yes('F2d tier 2 gives no boss, location or loot hints',
      t2.tier === 2 && t2.enemyKinds === 'Possible enemies: frostbite spiders and skeevers.' &&
      !('chests' in t2) && !('lock' in t2) && !('people' in t2) && !('foes' in t2));
  MINE_PLACE.quiet = true;
  yes('F2e a place made for stealth says so', picked(3).enemyKinds.endsWith('bandits. Most of them walk a round here, so ' +
      'you can slip past: crouch, and keep behind them.'));
  delete MINE_PLACE.quiet;
  picked(2);
  const said = [];
  W.sets.length = 0;
  api.command(['/dungeon', 'enter'], ME, 100, function (p, line) { said.push(line); });
  const moved = W.sets.filter(function (x) { return x.id === ME && x.name === 'locationalData'; });
  const to = (moved[0] || {}).v || {};
  yes('F5 Enter with tier 2 picked puts them in the tier 2 copy of the room, where the door puts people in the original',
      moved.length === 1 && to.cellOrWorldDesc === MINE2 && to.pos.join() === '1521.5,-340.5,217.75' && W.calls.length === 0);
  yes('F6 with the door\'s turn in degrees, as the server takes it', Math.abs(to.rot[2] + 90) < 1e-9 && to.rot[0] === 0);
  yes('F7 the panel closes and nothing is said', said.length === 0 && W.views(ME)[W.views(ME).length - 1].v.open === false);
  W.actors[ME].cell = WORLD; W.actors[ME].pos = [-2970, 0, 0];
  api.pressed(ME, 0xd6, DOOR_MINE);
  picked(1);
  api.command(['/dungeon', 'enter'], ME, 100, function () { });
  yes('F8 Enter with tier 1 picked presses the door itself, the place as Skyrim has it',
      W.calls.length === 1 && W.calls[0].self.desc === DOOR_MINE && W.calls[0].letThrough === true);
  W.calls.length = 0;
  W.actors[ME].cell = WORLD; W.actors[ME].pos = [-2970, 0, 0];
  api.pressed(ME, 0xd6, DOOR_MINE);
  W.sets.length = 0;
  const odd = picked(4);
  api.command(['/dungeon', 'enter'], ME, 100, function () { });
  yes('F9 a tier the door does not offer is not picked and draws nothing: Enter goes in at the lowest',
      odd === null && W.calls.length === 1 && !W.sets.some(function (x) { return x.name === 'locationalData'; }));
  W.calls.length = 0;
  W.actors[ME].cell = WORLD; W.actors[ME].pos = [-2970, 0, 0];
  api.pressed(ME, 0xd6, DOOR_MINE);
  picked(3);
  W.actors[ME].pos = [0, 0, 0];
  const far = [];
  api.command(['/dungeon', 'enter'], ME, 100, function (p, line) { far.push(line); });
  yes('F10 a higher tier after walking away from the door goes nowhere',
      !W.sets.some(function (x) { return x.name === 'locationalData'; }) && /no longer at the door/.test(far[0] || ''));
  W.actors[ME].pos = [-2970, 0, 0];
  api.pressed(ME, 0xd6, DOOR_MINE);
  api.command(['/dungeon', 'enter'], ME, 100, function () { });
  yes('F11 Enter with nothing picked is the lowest', W.calls.length === 1 && W.calls[0].self.desc === DOOR_MINE);
  yes('F12 a door that is not a way in asks with its one tier, as before',
      (function () { W.actors[ME].cell = WORLD; W.actors[ME].pos = [130, 0, 0]; api.pressed(ME, 0xd1, DOOR_IN);
        const t = W.views(ME)[W.views(ME).length - 1].v; return t.offered.length === 1 && t.offered[0].tier === 2 && t.tier === 2; })());
}

// ===================================================================== G. how many go in (#8107)
if (block) {
  const W = world();
  const api = W.api;
  const last = function () { return W.views(ME)[W.views(ME).length - 1].v; };
  const at = function (id, pid) { api.pressed(id, 0xd7, DOOR_CRYPT); return pid; };
  W.party = [100];
  W.actors[ME].pos = [-2970, 0, 0];
  api.pressed(ME, 0xd6, DOOR_MINE);
  yes('G1 tiers 1 and 2 say no group size', last().group === '');
  api.command(['/dungeon', 'tier', '3'], ME, 100, function () { });
  yes('G1b tier 3 says it is best with 2 to 4 people', last().group === 'It is best with 2 to 4 people.');
  W.sets.length = 0;
  api.command(['/dungeon', 'enter'], ME, 100, function () { });
  yes('G2 tier 3 has no minimum: one person goes in', W.sets.some(function (x) { return x.name === 'locationalData' && x.v.cellOrWorldDesc === MINE3; }));
  W.actors[ME].cell = WORLD; W.actors[ME].pos = [6030, 0, 0];
  W.actors[STRANGER].cell = WORLD; W.actors[STRANGER].pos = [6050, 0, 0];
  api.pressed(ME, 0xd7, DOOR_CRYPT);
  yes('G3 a tier 4 door says it needs 3 or more of the party going in together, and that the person is on their own',
      last().tier === 4 && /needs 3 or more people from your party going in together\. You are on your own here now\./.test(last().group));
  const said = [];
  api.command(['/dungeon', 'enter'], ME, 100, function (p, line) { said.push(line); });
  yes('G4 Enter alone at tier 4 is refused, says why, and the door stays shut',
      W.calls.length === 0 && said.length === 1 && /Tier 4 needs 3 or more people from your party going in together, and you are on your own\./.test(said[0]));
  yes('G4b staff see who was turned away, from where, and the words', (function () {
    const r = api.refused()[0];
    return r && r.pid === 100 && r.tier === 4 && r.place === last().name && r.why === said[0] && r.times === 1;
  })());
  api.pressed(ME, 0xd7, DOOR_CRYPT);
  api.command(['/dungeon', 'enter'], ME, 100, function () { });
  yes('G4c the same again soon after is the same row, twice', api.refused()[0].times === 2 &&
    api.refused().filter(function (r) { return r.tier === 4 && r.pid === 100; }).length === 1);
  yes('G5 somebody at the door who is not in the party is not counted', api.partyHere(ME, 0xd7) === 1);
  W.party = [100, 101, 104];
  W.actors[FRIEND].cell = WORLD; W.actors[FRIEND].pos = [6100, 0, 0];
  api.pressed(ME, 0xd7, DOOR_CRYPT);
  yes('G6 the panel counts the party at the door', /2 of you are here now\./.test(last().group));
  yes('G7 a party member far from the door is not counted', api.partyHere(ME, 0xd7) === 2);
  W.actors[PAL].pos = [6060, 0, 0];
  at(FRIEND); at(PAL);
  api.command(['/dungeon', 'ready'], FRIEND, 101, function () { });
  const two = [];
  api.command(['/dungeon', 'enter'], ME, 100, function (p, line) { two.push(line); });
  yes('G8 the leader with only 2 of the party ready at tier 4 is refused, with the count',
      W.calls.length === 0 && /only 2 of you are/.test(two[0] || ''));
  api.command(['/dungeon', 'ready'], PAL, 104, function () { });
  api.command(['/dungeon', 'enter'], ME, 100, function () { });
  yes('G9 the leader and the two ready at the door go in together by the door itself',
      W.calls.length === 3 && W.calls.every(function (c) { return c.self.desc === DOOR_CRYPT && c.letThrough === true; }));
  W.actors[PAL].cell = TEMPLE;
  yes('G10 a party member in another cell is not at the door', api.partyHere(ME, 0xd7) === 2);
  // Patrick, 27 Dec 2026 (A on q-9587-tier4-join): anybody may join a tier 4 fight that has 3 or more.
  W.party = [103];
  W.actors[OTHER].pos = [6030, 0, 0];
  [ME, FRIEND, PAL].forEach(function (id) { W.actors[id].cell = CRYPT; });
  W.actors[PAL].dead = true;
  const before = W.calls.length, alone = [];
  api.pressed(OTHER, 0xd7, DOOR_CRYPT);
  api.command(['/dungeon', 'enter'], OTHER, 103, function (p, line) { alone.push(line); });
  yes('G11 with two alive inside tier 4, somebody on their own is refused', W.calls.length === before && /you are on your own/.test(alone[0] || ''));
  W.actors[PAL].dead = false;
  api.pressed(OTHER, 0xd7, DOOR_CRYPT);
  const joins = W.views(OTHER)[W.views(OTHER).length - 1].v;
  yes('G12 with three fighting there the panel says they can join', /3 are fighting there now, so you can join them\./.test(joins.group));
  api.command(['/dungeon', 'enter'], OTHER, 103, function () { });
  yes('G13 and Enter lets them in', W.calls.length === before + 1 && W.calls[before].letThrough === true);
}

{
  // Whoever comes while enough are fighting in there joins them, and a leader who fell counts the party still inside.
  const W = world(), api = W.api, said = [];
  const last = function () { return W.views(ME)[W.views(ME).length - 1].v; };
  const enter = function () { said.length = 0; api.command(['/dungeon', 'enter'], ME, 100, function (p, line) { said.push(line); }); };
  const inside = function (id, dead) { W.actors[id].cell = CRYPT; W.actors[id].dead = !!dead; };
  W.party = [100];
  W.actors[ME].pos = [6030, 0, 0];
  inside(FRIEND); inside(STRANGER); inside(OTHER, true);
  api.pressed(ME, 0xd7, DOOR_CRYPT); enter();
  yes('G17 two fighting in there and one down are not enough to join at tier 4', W.calls.length === 0 && /Tier 4 needs 3 or more/.test(said[0] || ''));
  inside(OTHER); api.pressed(ME, 0xd7, DOOR_CRYPT);
  yes('G18 with three the panel says they can be joined', last().group === 'It needs 3 or more people, and 3 are fighting there now, so you can join them.');
  enter();
  yes('G19 and somebody on their own goes in', W.calls.length === 1);
  W.calls.length = 0; W.party = [100, 101, 102];
  W.actors[OTHER].cell = WORLD;
  api.pressed(ME, 0xd7, DOOR_CRYPT); enter();
  yes('G20 a leader who fell goes back in to the two of the party still fighting', W.calls.length === 1);
}

// ===================================================================== G2. a tier for one person
if (block) {
  MINE_PLACE.solo = [3];
  const W = world(), api = W.api;
  const last = function (id) { return W.views(id)[W.views(id).length - 1].v; };
  const door = function (id, x) { W.actors[id].cell = WORLD; W.actors[id].pos = [x, 0, 0]; api.pressed(id, 0xd6, DOOR_MINE); };
  const pick = function (id, pid) { api.command(['/dungeon', 'tier', '3'], id, pid, function () { }); };
  const enter = function (id, pid) { const out = []; W.sets.length = 0; api.command(['/dungeon', 'enter'], id, pid, function (p, line) { out.push(p + ' ' + line); }); return out; };
  door(ME, -2970); door(FRIEND, -2960); pick(ME, 100);
  yes('G11 the panel says it is for one person, and asks nobody to be ready',
    /^It is made for one person\./.test(last(ME).group) && last(ME).partyCount === 0 && last(FRIEND).canReady === false);
  const told = enter(ME, 100);
  yes('G12 the leader goes in without the party, and the member at the door sees it on the panel',
    W.actors[ME].cell === MINE3 && W.actors[FRIEND].cell === WORLD && told.length === 0 && last(FRIEND).tier === 3);
  yes('G13 the member cannot follow', last(FRIEND).canEnter === false && last(FRIEND).note === "Your party's leader is in there alone. Only one person goes in at a time." &&
    /^101 Somebody is in there on their own\./.test(enter(FRIEND, 101)[0]) && W.actors[FRIEND].cell === WORLD);
  door(OTHER, -2950); pick(OTHER, 103);
  yes('G14 nor can anybody else, and staff see it; the other tiers are open',
    last(OTHER).offered[2].locked && !last(OTHER).offered[1].locked && enter(OTHER, 103).length === 1 && W.actors[OTHER].cell === WORLD && api.refused()[0].pid === 103);
  // Their connection goes: the place is kept for them, then is anybody's.
  const now = Date.now, at = Date.now();
  api.wentOut(ME);
  const online = Object.keys(W.actors).map(Number).filter(function (id) { return id !== ME; });
  W.online = online;
  door(OTHER, -2950); pick(OTHER, 103);
  yes('G15 somebody whose connection went keeps the place', last(OTHER).offered[2].locked === true);
  try {
    Date.now = function () { return at + 6 * 60000; };
    door(OTHER, -2950); pick(OTHER, 103);
    yes('G16 for five minutes', !last(OTHER).offered[2].locked && enter(OTHER, 103).length === 0 && W.actors[OTHER].cell === MINE3);
  } finally { Date.now = now; }
  delete MINE_PLACE.solo;
}

// ===================================================================== H. a built dungeon over a place with copies
// Patrick, 20 Dec 2026: the tier copies rebuilt on the built dungeons, so
// groups at different tiers are in the same dungeon at once. The director
// (game/gamemode/dungeons.ts) runs each tier in its own rooms; the door
// offers every tier, shuts one whose run is cooling down, and Enter goes in
// by the tier's rooms: the door for the lowest, the copy for the rest.
{
  const picks = [];
  const runs = { 2: { runId: 'r2', status: 'active', cooldownEndsAt: 0 }, 3: { runId: 'r3', status: 'cooldown', cooldownEndsAt: 1 } };
  const director = {
    entryState: function (cell) {
      return cell === MINE.toLowerCase() ? { offered: [1, 2, 3], copies: true, runs: runs, tier: 1, status: 'cooldown', cooldownEndsAt: 1 } : null;
    },
    selectEntryTier: function (cell, tier) { picks.push(cell + ' ' + tier); return tier === 3 ? null : { id: 'run' + tier }; }
  };
  const W = world({ __thornswoodDungeons: director });
  const api = W.api;
  W.actors[FRIEND].cell = MINE3;   // the party member is already inside, so Enter takes ME alone
  const last = function () { const all = W.views(ME); return all.length ? all[all.length - 1].v : null; };
  const atDoor = function () { W.actors[ME].cell = WORLD; W.actors[ME].pos = [-2970, 0, 0]; W.sets.length = 0; W.calls.length = 0; picks.length = 0; };
  atDoor();
  const asked = api.pressed(ME, 0xd6, DOOR_MINE);
  const v = last() || {};
  yes('H1 the door asks even while the lowest tier\'s run cools down, and offers every tier at once',
      asked === 'asked' && (v.offered || []).map(function (c) { return c.tier; }).join() === '1,2,3' && v.tier === 1);
  yes('H2 a tier whose run is cooling down is shut, and the others are open',
      v.offered[2].locked === true && /resting/.test(v.offered[2].reason) && !v.offered[1].locked && !v.offered[0].locked);
  api.command(['/dungeon', 'tier', '2'], ME, 100, function () { });
  api.command(['/dungeon', 'enter'], ME, 100, function () { });
  const moved = W.sets.filter(function (x) { return x.id === ME && x.name === 'locationalData'; });
  yes('H3 Enter at tier 2 asks the director for tier 2\'s run and puts them in the tier 2 copy, not through the door',
      picks.join() === 'e1:skyrim.esm 2' && moved.length === 1 && moved[0].v.cellOrWorldDesc === MINE2 && W.calls.length === 0);
  atDoor();
  api.pressed(ME, 0xd6, DOOR_MINE);
  api.command(['/dungeon', 'enter'], ME, 100, function () { });
  yes('H4 Enter at tier 1 asks for tier 1\'s run and takes the door, the place as Skyrim has it',
      picks.join() === 'e1:skyrim.esm 1' && W.calls.length === 1 && W.calls[0].self.desc === DOOR_MINE &&
      !W.sets.some(function (x) { return x.name === 'locationalData'; }));
  atDoor();
  api.pressed(ME, 0xd6, DOOR_MINE);
  api.command(['/dungeon', 'tier', '3'], ME, 100, function () { });
  const shut = last();
  api.command(['/dungeon', 'enter'], ME, 100, function () { });
  yes('H5 the shut tier cannot be entered: no Enter, no run, nobody moved',
      shut.tier === 3 && shut.canEnter === false && W.calls.length === 0 && !W.sets.some(function (x) { return x.name === 'locationalData'; }) &&
      /could not be reserved/.test(last().note || ''));
}

// ===================================================================== W. a dungeon that is a worldspace
{
  // Bloated Man's Grotto (#9579): to the door table the door is a gate, a
  // building of its own and a way out, and the place has no name there.
  const W = world({ BUILDING_BY_DOOR: { [DOOR_MINE]: DOOR_MINE, [DOOR_OUT]: TEMPLE }, BUILDING_NAME: { [DOOR_MINE]: 'A gate' },
    __thornswoodProperty: { wayOut: function (d) { return d === DOOR_MINE || d === DOOR_OUT; } } });
  W.party = [];
  W.actors[ME].pos = [-3000, 0, 0];
  const asked = W.api.pressed(ME, REFS[DOOR_MINE].id, DOOR_MINE);
  const v = (W.views(ME)[0] || {}).v || {};
  yes('W1 the door into a dungeon that is a worldspace asks, by the tier table\'s name and tiers',
      asked === 'asked' && v.name === 'Redbelly Mine' && (v.offered || []).map(function (c) { return c.tier; }).join() === '1,2,3');
  W.api.command(['/dungeon', 'tier', '2'], ME, 100, function () {});
  W.api.command(['/dungeon', 'enter'], ME, 100, function () {});
  yes('W2 and its tier 2 is entered in that tier\'s copy', W.actors[ME].cell === MINE2);
  yes('W3 a way out the tier table does not name still asks nothing', W.api.pressed(ME, REFS[DOOR_OUT].id, DOOR_OUT) === '');
  yes('W4 and staff read the tier table\'s name for its room, which no door table names',
      W.api.nameOf(MINE) === 'Redbelly Mine' && W.api.nameOf(MINE.toLowerCase()) === 'Redbelly Mine');
}

// ===================================================================== B. where onActivate asks
{
  const on = slice(gm, "mp.onActivate = guard('onActivate', function (refrId, casterRefrId) {", '\n});');
  const asks = on ? on.indexOf('dungeonDoor.pressed(casterRefrId, refrId, mp.getDescFromId(refrId))') : -1;
  const cameIn = on ? on.indexOf('noteCameIn(casterRefrId') : -1;
  // A door locked to them is refused by the engine before onActivate (#9062,
  // MpObjectReference::LockLetsPress), so it asks nothing; onActivate keeps no lock of its own.
  yes('B1 onActivate asks the dungeon door, and refuses no lock itself (the engine refuses a shut one before it)',
      asks > 0 && on.indexOf('was refused a locked door into') === -1);
  yes('B2 and before the door they came in by is written', asks > 0 && cameIn > asks);
  yes('B3 a door it asked about is refused there', !!on && /if \(asked\) return false;/.test(on));
  yes('B4 /dungeon reaches the block\'s command', /if \(word === '\/dungeon'\) \{[\s\S]{0,400}dungeonDoor\.command\(parts, actorId, profileId, toProfile\)/.test(gm));
}

// ===================================================================== C. the real tables
{
  const doors = JSON.parse(read('game/gamemode-tables/BUILDING_BY_DOOR.json'));
  const out = JSON.parse(read('game/gamemode-tables/WAY_OUT.json'));
  const names = JSON.parse(read('game/gamemode-tables/BUILDING_NAME.json'));
  const lootSrc = read('game/gamemode/dungeon-loot.ts');
  const cellsSrc = /var CELLS = \{([\s\S]*?)\};/.exec(lootSrc);
  const cells = {};
  if (cellsSrc) {
    const re = /'([^']+)': (\d)/g;
    let m;
    while ((m = re.exec(cellsSrc[1]))) { cells[m[1]] = Number(m[2]); }
  }
  const tiered = Object.keys(cells);
  const asking = Object.keys(doors).filter(function (d) { return cells[String(doors[d]).toLowerCase()] && !out[d]; });
  const placesAsked = {};
  asking.forEach(function (d) { placesAsked[String(doors[d]).toLowerCase()] = true; });
  yes('C1 the real door table has doors into tiered places that ask (' + asking.length + ' doors into ' +
      Object.keys(placesAsked).length + ' of ' + tiered.length + ' places)', asking.length > 100 && Object.keys(placesAsked).length > 100);
  const unnamed = Object.keys(placesAsked).filter(function (c) {
    return !Object.keys(names).some(function (k) { return k.toLowerCase() === c && names[k]; });
  });
  yes('C2 every place a door asks about has a name to show (' + unnamed.length + ' without)', unnamed.length === 0);
  yes('C3 every place\'s tier is 1 to 5, the tiers the panel has words for',
      tiered.every(function (c) { return cells[c] >= 1 && cells[c] <= 5; }));
  const tiers = JSON.parse(read('game/data/dungeon-tiers.json'));
  const lowerDoors = {};
  Object.keys(doors).forEach(function (d) { lowerDoors[d.toLowerCase()] = String(doors[d]).toLowerCase(); });
  const ways = [];
  tiers.places.forEach(function (p) {
    Object.keys(p.waysIn || {}).forEach(function (d) { ways.push({ door: d, way: p.waysIn[d], place: p }); });
  });
  // Test the actual ways in, including both doors of Serpent's Bluff (#9535).
  ways.filter(w => w.place.name === 'Harmugstahl' || w.place.name === "Serpent's Bluff Redoubt").forEach(function (w) {
    const d = world({ __thornswoodDungeonLoot: { TIER_PLACES: tiers.places, tierOf: () => 1 } });
    const pick = d.api.view(w.way.room, ME, '', w.door);
    yes(w.place.name + ' ' + w.door + ' offers its table with tier 2 open',
        pick.offered.map(c => c.tier).join() === w.place.tiers.join() && pick.offered.some(c => c.tier === 2 && !c.locked));
  });
  // A room that is a worldspace is no building to the door table, so its door
  // is asked by the tier table alone (#9579, W1 below): Bloated Man's Grotto,
  // and by the hold lists Lost Valkygg, Moss Mother Cavern, Southfringe Sanctum
  // and Ancestor Glade. Shadowgreen Cavern, Fallowstone Cave and Darkwater Pass too (#10508).
  const worlds = new Set(['1fae2:skyrim.esm', '1cdd3:skyrim.esm', '1e49d:skyrim.esm', '20bfe:skyrim.esm', '48c7:dawnguard.esm',
    '2a9d8:skyrim.esm', '243de:skyrim.esm', '2c965:skyrim.esm']);
  const wrong = ways.filter(function (w) {
    if (worlds.has(w.way.room.toLowerCase())) { return !lowerDoors[w.door.toLowerCase()]; }
    return lowerDoors[w.door.toLowerCase()] !== w.way.room.toLowerCase() || out[w.door];
  });
  yes('C4 every way in of the tier table is a door the door table sends into its room, and asks (' + ways.length +
      ' doors, ' + wrong.length + ' not)', ways.length >= 10 && wrong.length === 0);
  yes('C4b every tier of a place with a pick says who stands in it, in words the table has, and every boss has a word',
      tiers.places.filter(function (p) { return p.tiers.length > 1; }).every(function (p) {
        return p.tiers.every(function (t) {
          const kinds = (p.enemies || {})[t] || [];
          const boss = (p.bosses || {})[t];
          return kinds.length > 0 && kinds.every(function (k) { return !!(tiers.enemies.bases[k] || {}).word; }) &&
            (!boss || /^(an? |[A-Z][a-z]+( [A-Z][a-z]+)?$)/.test(boss.word));
        });
      }));
  yes('C5 and every tier past a way in\'s lowest has a copy of the room it opens into',
      ways.every(function (w) {
        return w.place.tiers.slice(1).every(function (t) { return !!(w.place.copies[String(t)] || {}).cells[w.way.room]; });
      }));
}

// ===================================================================== D. the panel
{
  const view = { open: true, name: 'Bleak Falls Temple', tier: 2, tierWord: 'Tier 2', of: 5,
    enemies: 'Its enemies have a quarter more health and hit a tenth harder.',
    enemyKinds: 'Possible enemies: draugr and skeletons.', partyCount: 2, readyCount: 1,
    foes: 'Old boss hint', lock: 'Bring a lockpick.',
    chests: 'Its chests hold 12 to 35 gold, and each fills again 45 minutes after it is opened.',
    inside: '2 other people are inside now, 1 of them from your party.', people: 2, party: 1, note: '', at: 1 };
  const p = makePage();
  p.run('bridge', read('game/ui/thornswood-bridge.js'));
  p.run('dungeon', page);
  const api = p.win.thornswoodDungeon;
  yes('D1 the page puts window.thornswoodDungeon up, says it is in, and shows nothing by itself',
      !!api && p.told.indexOf('thornswood-front dungeon:ready') >= 0 && !api.isOpen());
  api.setData(view);
  const root = p.doc.getElementById('ts-dungeon');
  yes('D2 the server\'s view opens it and says so', api.isOpen() && p.told.indexOf('thornswood-front dungeon:opened') >= 0);
  const all = root ? root.innerHTML : '';
  yes('D3 it says the place, that it is active, and its tier', /Bleak Falls Temple/.test(all) && /This place is active/.test(all) && /Tier 2/.test(all));
  yes('D4 the panel keeps types and readiness and ignores old occupancy, combat and chest fields',
      /Possible enemies: draugr and skeletons/.test(all) && /Party ready: 1 of 2/.test(all) &&
      !/health|harder|inside now|gold|lockpick|boss|fills again/i.test(all));
  yes('D5 two tier marks of five are lit', (all.match(/class="pip on"/g) || []).length === 2 && (all.match(/class="pip( on)?"/g) || []).length === 5);
  const enter = p.doc.querySelector('[data-do="enter"]');
  const back = p.doc.querySelector('[data-do="back"]');
  yes('D6 it has Enter and Turn Back buttons', !!enter && !!back && /Enter/.test(enter.textContent + enter._html) &&
      /Turn Back/.test(back.textContent + back._html));
  enter.click();
  yes('D7 Enter sends /dungeon enter, once, and waits for the server', p.sent.length === 1 && p.sent[0] === '/dungeon enter' &&
      enter.disabled && back.disabled && api.isOpen());
  enter.click();
  yes('D8 a second press sends nothing', p.sent.length === 1);
  api.setData({ open: false, at: 2 });
  yes('D9 the server\'s open false closes it and says so', !api.isOpen() && p.told.indexOf('thornswood-front dungeon:closed') >= 0);
  api.setData(Object.assign({}, view, { at: 3 }));
  yes('D10 a new door asks again with live buttons', api.isOpen() && !p.doc.querySelector('[data-do="enter"]').disabled);
  p.doc.querySelector('[data-do="back"]').click();
  yes('D11 Turn back sends /dungeon back and closes it', !api.isOpen() && p.sent[p.sent.length - 1] === '/dungeon back');
  api.setData(Object.assign({}, view, { at: 4 }));
  p.key('Escape');
  yes('D12 Escape does the same', !api.isOpen() && p.sent[p.sent.length - 1] === '/dungeon back' &&
      p.sent.filter(function (l) { return l === '/dungeon back'; }).length === 2);
  yes('D13 the page\'s words are clean', clean(page) && clean(all));
  const picks = Object.assign({}, view, { at: 5, tier: 3, tierWord: 'Tier 3', enemyKinds: 'Possible enemies: spiders.', runsLeft: 2, note: 'Notice.',
    offered: [1, 2, 3].map(function (t) { return { tier: t }; }) });
  api.setData(picks);
  const more = root.innerHTML;
  const buttons = p.doc.querySelectorAll('[data-tier]');
  yes('D14 a pick of tiers shows a button for each tier, the picked one pressed, and its words',
      buttons.length === 3 && /Possible enemies: spiders/.test(more) && /<\/button><\/div><p>Tier 1 runs left:/.test(more) && more.indexOf('Tier 1 runs left:') < more.indexOf('Notice.') && /aria-pressed="true"[^>]*><b>Tier 3/.test(more) &&
      p.doc.querySelectorAll('[data-do="enter"]').length === 1);
  picks.offered[1] = {tier: 2, locked: true, reason: 'This tier is resting.'};
  api.setData(Object.assign({}, picks, { at: 6, group: 'Group 3.' }));
  yes('D16 a shut tier says why', /This tier is resting/.test(root.innerHTML));
  yes('D17 the picked tier shows its group size (#8107)', (root.innerHTML.match(/Group 3\./g) || []).length === 1);
  const buttonsAgain = p.doc.querySelectorAll('[data-tier]');
  api.setData(Object.assign({}, picks, { at: 7, offered: [{tier: 1}, {tier: 2}, {tier: 3}] }));
  p.doc.querySelectorAll('[data-tier]')[1].click();
  yes('D15 a tier button sends /dungeon tier 2, and the server sends the view back', p.sent[p.sent.length - 1] === '/dungeon tier 2');
  api.setData({ open: false, at: 6 });

  // A death for good is asked on the same panel (event-for-good.ts, #9581).
  const ask = { open: true, name: 'A held city', status: 'Asked once', at: 8,
    ask: { words: ['Going in is a choice.', 'A character who dies in there is dead for good.'], yes: 'Yes, I Accept', no: 'No, Stay Out', send: '/foreverdeath' } };
  api.setData(ask);
  const askRoot = p.doc.getElementById('ts-dungeon');
  yes('D18 a question shows its own words and buttons, and nothing of a dungeon', api.isOpen() &&
      /dead for good/.test(askRoot.innerHTML) && !/Tier|Possible enemies|runs left/.test(askRoot.innerHTML) &&
      p.doc.querySelector('[data-do="enter"]').textContent === 'Yes, I Accept' && p.doc.querySelector('[data-do="back"]').textContent === 'No, Stay Out');
  p.doc.querySelector('[data-do="enter"]').click();
  yes('D19 the yes sends the question\'s own command with yes, once', p.sent[p.sent.length - 1] === '/foreverdeath yes');
  api.setData({ open: false, at: 9 });
  api.setData(Object.assign({}, ask, { at: 10 }));
  p.key('Escape');
  yes('D20 closing it is a no, never a yes', !api.isOpen() && p.sent[p.sent.length - 1] === '/foreverdeath no' &&
      p.sent.filter(function (l) { return l === '/foreverdeath yes'; }).length === 1);
  api.setData(Object.assign({}, view, { at: 11 }));
  yes('D21 the next dungeon has its own buttons back', p.doc.querySelector('[data-do="enter"]').textContent === 'Enter' &&
      p.doc.querySelector('[data-do="back"]').textContent === 'Turn Back');
  api.setData({ open: false, at: 12 });

  // Somebody of a world event speaks on it too (event-story.ts, #9581).
  const talk = { open: true, name: 'Army Commander', status: '', at: 13,
    ask: { words: ['Five of you, no fewer.'], no: 'Leave', send: '/eventsay', choices: ['We accept.', 'Which <way>?'] } };
  api.setData(talk);
  const says = function () { return p.doc.querySelectorAll('[data-choice]'); };
  yes('D22 somebody speaking has a button for each choice and one to leave, and no yes', says().length === 2 && says()[1].textContent === 'Which <way>?' &&
      p.doc.querySelector('[data-do="enter"]').style.display === 'none' && p.doc.querySelector('[data-do="back"]').textContent === 'Leave');
  const sentBefore = p.sent.length;
  says()[1].click(); says()[1].click();
  yes('D23 a choice sends its number, once', p.sent.length === sentBefore + 1 && p.sent[p.sent.length - 1] === '/eventsay 1');
  api.setData(Object.assign({}, talk, { at: 14, ask: Object.assign({}, talk.ask, { choices: [], no: 'Close', words: ['North.'] }) }));
  yes('D24 their answer comes up in its place', says().length === 0 && /North\./.test(p.doc.getElementById('ts-dungeon').innerHTML) && p.doc.querySelector('[data-do="back"]').textContent === 'Close');
  p.key('Escape');
  yes('D25 and closing it says so', !api.isOpen() && p.sent[p.sent.length - 1] === '/eventsay no');
  api.setData(Object.assign({}, view, { at: 15 }));
  yes('D26 the next dungeon has its Enter back', p.doc.querySelector('[data-do="enter"]').style.display === '');
  api.setData({ open: false, at: 16 });
}

// ===================================================================== E. the front plugin
{
  const overlays = /const OVERLAYS = (\[[\s\S]*?\]);/.exec(front);
  yes('E1 the front plugin loads the page', !!overlays && new Function('return ' + overlays[1])().indexOf('thornswood-dungeon.js') >= 0);
  yes('E2 it holds the keyboard while the panel is up and lets it go when it closes',
      /what === 'dungeon:opened'\) \{ T\.claimFocus\('dungeon', true\)/.test(front) &&
      /what === 'dungeon:closed'\) \{ T\.claimFocus\('dungeon', false\)/.test(front));
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
