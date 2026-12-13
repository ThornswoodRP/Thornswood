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
// G. How many go in (#8107).
// H. The party's leader picks (#8998): a member waits for the leader at the
//    door, follows the leader's tier once the leader is inside, and the
//    leader's Enter takes the members at the door in with them.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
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
  copies: { 2: { first: '200000', cells: { [MINE]: MINE2 } }, 3: { first: '204000', cells: { [MINE]: MINE3 } } }
};
// #8107: a crypt whose one tier is 4, which needs 3 or more of a party at its door.
const CRYPT = 'F1:Skyrim.esm';
const DOOR_CRYPT = 'd7:Skyrim.esm';   // on the road, into the crypt
const REFS = {
  [DOOR_IN]: { id: 0xd1, cell: WORLD, pos: [100, 0, 0] },
  [DOOR_OUT]: { id: 0xd2, cell: TEMPLE, pos: [0, 0, 0] },
  [DOOR_DEEPER]: { id: 0xd3, cell: TEMPLE, pos: [900, 0, 0] },
  [DOOR_BACK]: { id: 0xd4, cell: BARROW, pos: [0, 0, 0] },
  [DOOR_HOUSE]: { id: 0xd5, cell: WORLD, pos: [3000, 0, 0] },
  [DOOR_MINE]: { id: 0xd6, cell: WORLD, pos: [-3000, 0, 0] },
  [DOOR_CRYPT]: { id: 0xd7, cell: WORLD, pos: [6000, 0, 0] }
};
const ME = 0x14, FRIEND = 0x15, STRANGER = 0x16, OTHER = 0x17, PAL = 0x18;
function world() {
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
  const W = { actors: actors, sets: sets, calls: calls, logs: logs, props: props, onActivate: null, reads: 0, party: [100, 101], said: [] };
  const mp = {
    makeProperty: function (name, o) { props[name] = o; },
    set: function (id, name, v) {
      sets.push({ id: id, name: name, v: v });
      if (name === 'locationalData' && actors[id]) { actors[id].cell = v.cellOrWorldDesc; actors[id].pos = v.pos.slice(); }
    },
    getIdFromDesc: function (d) { W.reads++; return REFS[d] ? REFS[d].id : 0; },
    getDescFromId: function (id) { return byId[id] || ('ff' + Number(id).toString(16) + ':Skyrim.esm'); },
    get: function (id, what) {
      if (id === 0 && what === 'onlinePlayers') { return Object.keys(actors).map(Number); }
      const a = actors[id];
      if (a) {
        if (what === 'profileId') { return a.profileId; }
        if (what === 'worldOrCellDesc') { return a.cell; }
        if (what === 'pos') { return a.pos.slice(); }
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
  };
  const loot = {
    tierOf: function (desc) {
      return { 'a1:skyrim.esm': 2, 'b1:skyrim.esm': 2, 'e1:skyrim.esm': 1, '200000:thornswood-content.esp': 2,
        '204000:thornswood-content.esp': 3, 'f1:skyrim.esm': 4 }[desc] || 0;
    },
    TIER_PLACES: [MINE_PLACE],
    PILES: {
      1: { chest: { gold: [2, 5] }, end: { gold: [5, 10], gear: 'low' } }, 2: { chest: { gold: [3, 6] }, end: { gold: [10, 20], gear: 'low' } },
      3: { chest: { gold: [5, 10] }, end: { gold: [20, 40], gear: 'low' } }, 4: { chest: { gold: [10, 20] }, end: { gold: [50, 100], gear: 'medium' } },
      5: { chest: { gold: [20, 40] }, end: { gold: [100, 250], gear: 'high' } }
    },
    RETURN_MIN: { 1: 30, 2: 45, 3: 60, 4: 90, 5: 120 }
  };
  const social = {
    // The first of W.party leads it, as social.ts has a party's leader.
    partyOf: function (pid) { return W.party.indexOf(pid) >= 0 ? { leader: W.party[0], members: W.party.slice() } : null; },
    actorForProfile: function (pid) {
      return Number(Object.keys(actors).filter(function (a) { return actors[a].profileId === pid; })[0]) || 0;
    }
  };
  const box = {
    mp: mp, console: console, JSON: JSON, Object: Object, Number: Number, String: String, Math: Math, Date: Date,
    log: function () { logs.push(Array.prototype.slice.call(arguments).join(' ')); },
    say: function (id, text) { W.said.push({ id: id, text: text }); },
    BUILDING_BY_DOOR: { [DOOR_IN]: TEMPLE, [DOOR_OUT]: TEMPLE, [DOOR_DEEPER]: BARROW, [DOOR_BACK]: TEMPLE, [DOOR_HOUSE]: HOUSE,
      [DOOR_MINE]: MINE, [DOOR_CRYPT]: CRYPT },
    BUILDING_NAME: { [TEMPLE]: 'Bleak Falls Temple', [BARROW]: 'Bleak Falls Barrow', [HOUSE]: 'Riverwood Trader' }
  };
  box.globalThis = box;
  box.__thornswoodDungeonLoot = loot;
  box.__thornswoodSocial = social;
  box.__thornswoodProperty = { wayOut: function (d) { return d === DOOR_OUT; } };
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
  yes('A6 it says what tier 2 means for its enemies, as the engine has it (health 1.25, damage 1.1)',
      v.enemies === 'Its enemies have a quarter more health and hit a tenth harder.');
  yes('A7 and for its chests, from the dungeon loot table\'s gold and rest',
      v.chests === 'Its chests hold 3 to 6 gold and supplies, the end chest 10 to 20 gold and a piece of low quality gear, and each fills again 45 minutes after it is opened.');
  yes('A8 it counts everybody inside the whole place, the room past the first too, and who of them is in the party',
      v.people === 2 && v.party === 1 && v.inside === '2 other people are inside now, 1 of them from your party.');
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
  yes('A24 with only the party inside it says so', last.inside === '1 other person is inside now, from your party.');
  W.actors[FRIEND].cell = WORLD;
  api.pressed(ME, 0xd1, DOOR_IN);
  yes('A25 and with nobody inside it says that', W.views(ME)[W.views(ME).length - 1].v.inside === 'Nobody else is inside now.');

  const reads = W.reads;
  api.pressed(ME, 0xd1, DOOR_IN);
  yes('A26 where each door stands is read from the server once', W.reads === reads);

  yes('A27 every tier has words for its enemies', [1, 2, 3, 4, 5].every(function (t) { return !!api.ENEMIES[t]; }));
  yes('A28 the words are clean', clean(block.split("'onlinePlayers'").join('')) && [1, 2, 3, 4].every(function (t) { return clean(api.ENEMIES[t]); }));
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
  const ch = v.choices || [];
  yes('F1 E on a way in of the tier table asks, and names the place as the table does',
      asked === 'asked' && v.open === true && v.name === 'Redbelly Mine');
  yes('F2 it offers every tier the place has, the lowest first, each with its own words',
      ch.length === 3 && ch.map(function (c) { return c.tier; }).join() === '1,2,3' &&
      ch[0].enemies === api.ENEMIES[1] && ch[2].enemies === api.ENEMIES[3] && /5 to 10 gold and supplies, the end chest 20 to 40 gold/.test(ch[2].chests));
  yes('F3 each tier counts who is inside its own rooms: the original, then each copy',
      ch[0].people === 0 && ch[1].people === 1 && ch[1].party === 0 && ch[2].people === 1 && ch[2].party === 1);
  yes('F4 the top of the view is the lowest tier, as a one-tier door has it', v.tier === 1 && v.inside === ch[0].inside);
  const said = [];
  W.sets.length = 0;
  api.command(['/dungeon', 'enter', '2'], ME, 100, function (p, line) { said.push(line); });
  const moved = W.sets.filter(function (x) { return x.id === ME && x.name === 'locationalData'; });
  const to = (moved[0] || {}).v || {};
  yes('F5 Enter tier 2 puts them in the tier 2 copy of the room, where the door puts people in the original',
      moved.length === 1 && to.cellOrWorldDesc === MINE2 && to.pos.join() === '1521.5,-340.5,217.75' && W.calls.length === 0);
  yes('F6 with the door\'s turn in degrees, as the server takes it', Math.abs(to.rot[2] + 90) < 1e-9 && to.rot[0] === 0);
  yes('F7 the panel closes and nothing is said', said.length === 0 && W.views(ME)[W.views(ME).length - 1].v.open === false);
  W.actors[ME].cell = WORLD; W.actors[ME].pos = [-2970, 0, 0];
  api.pressed(ME, 0xd6, DOOR_MINE);
  api.command(['/dungeon', 'enter', '1'], ME, 100, function () { });
  yes('F8 Enter tier 1 presses the door itself, the place as Skyrim has it',
      W.calls.length === 1 && W.calls[0].self.desc === DOOR_MINE && W.calls[0].letThrough === true);
  W.calls.length = 0;
  W.actors[ME].cell = WORLD; W.actors[ME].pos = [-2970, 0, 0];
  api.pressed(ME, 0xd6, DOOR_MINE);
  W.sets.length = 0;
  const odd = [];
  api.command(['/dungeon', 'enter', '4'], ME, 100, function (p, line) { odd.push(line); });
  yes('F9 a tier the door does not offer goes nowhere and says so',
      W.calls.length === 0 && !W.sets.some(function (x) { return x.name === 'locationalData'; }) &&
      odd.length === 1 && /does not offer that tier/.test(odd[0]));
  api.pressed(ME, 0xd6, DOOR_MINE);
  W.actors[ME].pos = [0, 0, 0];
  const far = [];
  api.command(['/dungeon', 'enter', '3'], ME, 100, function (p, line) { far.push(line); });
  yes('F10 a higher tier after walking away from the door goes nowhere',
      !W.sets.some(function (x) { return x.name === 'locationalData'; }) && /no longer at the door/.test(far[0] || ''));
  W.actors[ME].pos = [-2970, 0, 0];
  api.pressed(ME, 0xd6, DOOR_MINE);
  api.command(['/dungeon', 'enter'], ME, 100, function () { });
  yes('F11 Enter with no tier named is the lowest', W.calls.length === 1 && W.calls[0].self.desc === DOOR_MINE);
  W.actors[ME].cell = MINE3;
  yes('F12 a door that is not a way in asks with its one tier, as before',
      (function () { W.actors[ME].cell = WORLD; W.actors[ME].pos = [130, 0, 0]; api.pressed(ME, 0xd1, DOOR_IN);
        const t = W.views(ME)[W.views(ME).length - 1].v; return t.choices.length === 1 && t.choices[0].tier === 2; })());
}

// ===================================================================== G. how many go in (#8107)
if (block) {
  const W = world();
  const api = W.api;
  const last = function () { return W.views(ME)[W.views(ME).length - 1].v; };
  W.actors[ME].pos = [-2970, 0, 0];
  api.pressed(ME, 0xd6, DOOR_MINE);
  const mine = last().choices;
  yes('G1 tier 3 says it is best with 2 to 4 people, and tiers 1 and 2 say no group size',
      mine[2].group === 'It is best with 2 to 4 people.' && mine[0].group === '' && mine[1].group === '');
  W.sets.length = 0;
  api.command(['/dungeon', 'enter', '3'], ME, 100, function () { });
  yes('G2 tier 3 has no minimum: one person goes in', W.sets.some(function (x) { return x.name === 'locationalData' && x.v.cellOrWorldDesc === MINE3; }));
  W.actors[ME].cell = WORLD; W.actors[ME].pos = [6030, 0, 0];
  W.actors[STRANGER].cell = WORLD; W.actors[STRANGER].pos = [6050, 0, 0];
  api.pressed(ME, 0xd7, DOOR_CRYPT);
  const alone = last().choices;
  yes('G3 a tier 4 door says it needs 3 or more of the party, and that the person is on their own',
      alone.length === 1 && alone[0].tier === 4 && /needs 3 or more people from your party at this door\. You are on your own here now\./.test(alone[0].group));
  const said = [];
  api.command(['/dungeon', 'enter'], ME, 100, function (p, line) { said.push(line); });
  yes('G4 Enter alone at tier 4 is refused, says why, and the door stays shut',
      W.calls.length === 0 && said.length === 1 && /Tier 4 needs 3 or more people from your party at this door, and you are on your own\./.test(said[0]));
  yes('G5 somebody at the door who is not in the party is not counted', api.partyAtDoor(ME, 0xd7) === 1);
  W.actors[FRIEND].cell = WORLD; W.actors[FRIEND].pos = [6100, 0, 0];
  W.party = [100, 101, 104];
  api.pressed(ME, 0xd7, DOOR_CRYPT);
  yes('G6 the panel counts the party at the door', /2 of you are here now\./.test(last().choices[0].group));
  const two = [];
  api.command(['/dungeon', 'enter'], ME, 100, function (p, line) { two.push(line); });
  yes('G7 two of a party of three is still refused, with the count',
      W.calls.length === 0 && /only 2 of you are here/.test(two[0] || ''));
  yes('G8 a party member far from the door is not counted', api.partyAtDoor(ME, 0xd7) === 2);
  W.actors[PAL].pos = [5900, 0, 0];
  api.pressed(ME, 0xd7, DOOR_CRYPT);
  api.command(['/dungeon', 'enter'], ME, 100, function () { });
  yes('G9 three of the party at the door go in by the door itself, the leader taking the other two',
      W.calls.length === 3 && W.calls.every(function (c) { return c.self.desc === DOOR_CRYPT && c.letThrough === true; }) &&
      W.calls[0].args[0].desc === 'ff14:Skyrim.esm');
  W.actors[PAL].cell = TEMPLE;
  yes('G10 a party member in another cell is not at the door', api.partyAtDoor(ME, 0xd7) === 2);
}

// ===================================================================== H. the party's leader picks (#8998)
if (block) {
  const W = world();
  const api = W.api;
  const lastOf = function (who) { const v = W.views(who); return v.length ? v[v.length - 1].v : {}; };
  // ME leads a party of ME, FRIEND and PAL; all three stand at the mine door.
  W.party = [100, 101, 104];
  W.actors[ME].pos = [-2970, 0, 0];
  W.actors[FRIEND].cell = WORLD; W.actors[FRIEND].pos = [-2980, 0, 0];
  W.actors[PAL].pos = [-2990, 0, 0];
  yes('H1 the party\'s leader is not waiting', api.partyRule(ME, DOOR_MINE, MINE).leader === true);
  api.pressed(FRIEND, 0xd6, DOOR_MINE);
  const waits = lastOf(FRIEND);
  yes('H2 a member who presses the door before the leader is in sees the tiers and is told to wait',
      waits.open === true && waits.wait === true && waits.choices.length === 3 &&
      waits.note === 'Your party\'s leader picks the tier and takes the party in. Wait for them at the door.');
  const refused = [];
  api.command(['/dungeon', 'enter', '2'], FRIEND, 101, function (p, line) { refused.push(line); });
  yes('H3 and an Enter of theirs goes nowhere, and says why',
      W.calls.length === 0 && !W.sets.some(function (x) { return x.id === FRIEND && x.name === 'locationalData'; }) &&
      /Wait for them at the door/.test(refused[0] || ''));
  // The member waits with the panel up; the leader picks tier 2 and the members at the door go in with them.
  api.pressed(FRIEND, 0xd6, DOOR_MINE);
  api.pressed(ME, 0xd6, DOOR_MINE);
  W.sets.length = 0;
  api.command(['/dungeon', 'enter', '2'], ME, 100, function () { });
  const movedTo = function (who) {
    return W.sets.filter(function (x) { return x.id === who && x.name === 'locationalData'; }).map(function (x) { return x.v.cellOrWorldDesc; });
  };
  yes('H4 the leader\'s Enter takes the leader and both members at the door into the tier 2 copy',
      movedTo(ME).join() === MINE2 && movedTo(FRIEND).join() === MINE2 && movedTo(PAL).join() === MINE2);
  yes('H5 the member\'s own open panel closes', lastOf(FRIEND).open === false);
  yes('H6 a member taken in is told where the party went',
      W.said.some(function (x) { return x.id === FRIEND && /took the party into Redbelly Mine, Tier 2\.$/.test(x.text); }));
  // A member who was elsewhere comes to the door later: their pick is the leader's tier.
  W.actors[PAL].cell = WORLD; W.actors[PAL].pos = [-2990, 0, 0];
  api.pressed(PAL, 0xd6, DOOR_MINE);
  const follows = lastOf(PAL);
  yes('H7 a member at the door once the leader is inside is offered only the leader\'s tier',
      follows.wait === false && follows.choices.length === 1 && follows.choices[0].tier === 2 &&
      follows.note === 'Your party\'s leader is inside, in Tier 2. Enter takes you to them.');
  const other = [];
  api.command(['/dungeon', 'enter', '3'], PAL, 104, function (p, line) { other.push(line); });
  yes('H8 an Enter into another tier is refused', movedTo(PAL).length === 1 && other.length === 1);
  api.pressed(PAL, 0xd6, DOOR_MINE);
  api.command(['/dungeon', 'enter', '2'], PAL, 104, function () { });
  yes('H9 and Enter takes them to the leader\'s tier', movedTo(PAL).length === 2 && movedTo(PAL)[1] === MINE2);
  // A member far from the door when the leader goes in is told, not moved.
  const W2 = world();
  W2.party = [100, 101, 104];
  W2.actors[ME].pos = [-2970, 0, 0];
  W2.actors[FRIEND].cell = WORLD; W2.actors[FRIEND].pos = [-2980, 0, 0];
  W2.api.pressed(ME, 0xd6, DOOR_MINE);
  W2.api.command(['/dungeon', 'enter', '1'], ME, 100, function () { });
  yes('H10 the leader going into a tier 1 room by the door takes the member at the door through it too',
      W2.calls.length === 2 && W2.calls[1].args[0].desc === 'ff15:Skyrim.esm' && W2.calls[1].letThrough === true);
  yes('H11 a member far from the door stays where they are',
      W2.actors[PAL].cell === WORLD && W2.actors[PAL].pos[0] === 9000);
  yes('H12 and is told where the party went', W2.said.some(function (x) { return x.id === PAL && /Press its door to join them\.$/.test(x.text); }));
  yes('H13 every line the party is told is clean', W2.said.concat(W.said).every(function (s) { return clean(s.text); }));
}

// ===================================================================== B. where onActivate asks
{
  const on = slice(gm, "mp.onActivate = guard('onActivate', function (refrId, casterRefrId) {", '\n});');
  const lock = on ? on.indexOf('was refused a locked door into') : -1;
  const asks = on ? on.indexOf('dungeonDoor.pressed(casterRefrId, refrId, mp.getDescFromId(refrId))') : -1;
  const cameIn = on ? on.indexOf('noteCameIn(casterRefrId') : -1;
  yes('B1 onActivate asks the dungeon door after the locks', lock > 0 && asks > lock);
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
  const wrong = ways.filter(function (w) { return lowerDoors[w.door.toLowerCase()] !== w.way.room.toLowerCase() || out[w.door]; });
  yes('C4 every way in of the tier table is a door the door table sends into its room, and asks (' + ways.length +
      ' doors, ' + wrong.length + ' not)', ways.length >= 10 && wrong.length === 0);
  yes('C5 and every tier past a way in\'s lowest has a copy of the room it opens into',
      ways.every(function (w) {
        return w.place.tiers.slice(1).every(function (t) { return !!(w.place.copies[String(t)] || {}).cells[w.way.room]; });
      }));
}

// ===================================================================== D. the panel
{
  const view = { open: true, name: 'Bleak Falls Temple', tier: 2, tierWord: 'Tier 2', of: 5,
    enemies: 'Its enemies have a quarter more health and hit a tenth harder.',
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
  yes('D4 it says what the tier means and who is inside', /a quarter more health/.test(all) && /12 to 35 gold/.test(all) &&
      /2 other people are inside now, 1 of them from your party\./.test(all));
  yes('D5 two tier marks of five are lit', (all.match(/class="pip on"/g) || []).length === 2 && (all.match(/class="pip( on)?"/g) || []).length === 5);
  const enter = p.doc.querySelector('[data-do="enter"]');
  const back = p.doc.querySelector('[data-do="back"]');
  yes('D6 it has Enter and Turn back buttons', !!enter && !!back && /Enter/.test(enter.textContent + enter._html) &&
      /Turn back/.test(back.textContent + back._html));
  enter.click();
  yes('D7 Enter sends /dungeon enter with its tier, once, and waits for the server', p.sent.length === 1 && p.sent[0] === '/dungeon enter 2' &&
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
  const picks = Object.assign({}, view, { at: 5, tier: 1, choices: [1, 2, 3].map(function (t) {
    return { tier: t, tierWord: 'Tier ' + t, enemies: 'Enemies ' + t + '.', chests: 'Chests ' + t + '.', inside: 'Inside ' + t + '.',
      runs: t === 1 ? 'Runs left 1.' : '', group: t === 3 ? 'Group 3.' : '' };
  }) });
  api.setData(picks);
  const more = root.innerHTML;
  const enters = p.doc.querySelectorAll('[data-do="enter"]');
  yes('D14 a pick of tiers shows each tier with its own words and its own Enter',
      enters.length === 3 && /Enemies 3\./.test(more) && /Inside 2\./.test(more) && /Enter Tier 3/.test(more) &&
      (more.match(/class="pip on"/g) || []).length === 6);
  yes('D16 tier 1 shows its runs line, and only tier 1 (#8103)', (more.match(/Runs left/g) || []).length === 1);
  yes('D17 a tier shows its group size (#8107)', (more.match(/Group 3\./g) || []).length === 1);
  enters[2].click();
  yes('D15 Enter on tier 3 sends /dungeon enter 3, once', p.sent[p.sent.length - 1] === '/dungeon enter 3' &&
      p.doc.querySelectorAll('[data-do="enter"]')[0].disabled);
  api.setData({ open: false, at: 6 });
}

// ===================================================================== E. the front plugin
{
  const overlays = /const OVERLAYS = (\[[\s\S]*?\]);/.exec(front);
  yes('E1 the front plugin loads the page', !!overlays && new Function('return ' + overlays[1])().indexOf('thornswood-dungeon.js') >= 0);
  yes('E2 it holds the keyboard while the panel is up and lets it go when it closes',
      /what === 'dungeon:opened'\) \{ T\.claimFocus\('dungeon', true\)/.test(front) &&
      /what === 'dungeon:closed'\) \{ T\.claimFocus\('dungeon', false\)/.test(front));
  yes('E3 and the keyboard cap can close it', /dungeon: 'thornswoodDungeon'/.test(front));
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
