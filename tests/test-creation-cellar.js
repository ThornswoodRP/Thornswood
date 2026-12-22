// test-creation-cellar.js
//
// Character creation in the creation cellar (20 Dec 2026). Patrick chose to
// take Skyrim Unbound out of the collection (#9569) and to make characters in
// "a copy of the Inn rooms that are under the Inns" with doors to walk
// through. His answers on the page: one cellar with nine doors, a copy of the
// Frozen Hearth's cellar, each door leading to its hold's outdoor start spot,
// the copy apart from the world, a door choosing where to start once the face
// is made and bringing up the confirmation page, the cellar's own farmhouse
// door, everything in the cellar copied, and "Just make it so they can't
// interact with naything except the doors".
//
// This checks, from the files themselves:
//   - chargen.json's cellar and nine doors are Thornswood-Content.esp forms,
//     one door per hold, inside the cellar, each a base and a placement of
//     its own, and the cellar table builds them from the cellar's farmhouse
//     door;
//   - the start point the deploy scripts write (ServerOrder.ps1) and the
//     emotes plugin's cellar are chargen.json's cellar;
//   - the real activateInHall answers every press in the cellar, so the
//     engine uses nothing there, and only a hold door pressed from inside the
//     cellar, once the face is made, chooses where to start: it ends the walk
//     and opens the panel, and moves nobody;
//   - the page's real applyHallDoorView takes a door press to Review, never
//     sends anything by itself, and puts the panel down for the walk;
//   - the game's own return keys take a walk back to the panel.
//
// Read only.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function read(file) {
  return fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/^\uFEFF/, '').replace(/\r/g, '');
}
let pass = 0, fail = 0;
function ok(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

const chargen = read('game/gamemode/character-creation.ts');
const skills = read('game/ui/thornswood-skills.js');
const front = read('game/plugins/thornswood-front.js');
const emotes = read('game/plugins/thornswood-emotes.js');
const order = read('scripts/deploy/ServerOrder.ps1');
const config = JSON.parse(read('game/data/chargen.json'));
const cellar = JSON.parse(read('game/data/creation-cellar.json'));

// ----------------------------------------------------------- the files --
const CONTENT = /^([0-9a-f]+):Thornswood-Content\.esp$/;
const hall = config.hall;
ok('the cellar is a Thornswood-Content.esp cell, the one the cellar table builds',
  CONTENT.test(hall.desc) && hall.desc === cellar.cell && cellar.source === '5d01d:Skyrim.esm');
const townKeys = Object.values(config.towns).map((town) => town.key);
ok('one door for each of the nine holds', townKeys.length === 9 &&
  JSON.stringify(Object.keys(config.hallDoors).sort()) === JSON.stringify(townKeys.slice().sort()));
const doorForms = Object.values(config.hallDoors).flatMap((door) => [door.base, door.ref]);
ok('each door is a base and a placement of its own, in Thornswood-Content.esp',
  new Set(doorForms).size === 18 && doorForms.every((d) => CONTENT.test(d)));
const local = (d) => parseInt(CONTENT.exec(d)[1], 16);
ok('and no door form is one of the copied placements',
  doorForms.every((d) => local(d) < local(cellar.refs) || local(d) > local(cellar.refsEnd)));
ok('the doors are the cellar\'s own farmhouse door (FarmhouseLDoor01)', cellar.doorModel === '29cb0:Skyrim.esm');
// The copied cellar spans x 672 to 2720 and y -608 to 672 at its walls.
ok('every door stands in the cellar\'s walls, on the floor',
  Object.values(config.hallDoors).every((d) => d.pos[0] >= 600 && d.pos[0] <= 2800 && d.pos[1] >= -700 && d.pos[1] <= 700 && d.pos[2] === 0));
const spots = Object.values(config.hallDoors).map((d) => Math.round(d.pos[0]) + ',' + Math.round(d.pos[1]));
ok('and no two doors share a doorway', new Set(spots).size === 9 &&
  Object.values(config.hallDoors).every((a) => Object.values(config.hallDoors).every((b) => a === b || Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1]) >= 200)));
ok('the cellar has no door of its own left in it: the stairs up are left out of the copy',
  (cellar.leave || []).some((row) => (row.ref || row[0] || '').toString().indexOf('5d044') === 0));

const startPos = /pos = @\((-?\d+), (-?\d+), (-?\d+)\)/.exec(order);
const startAngle = /angleZ = (-?\d+)/.exec(order);
const startCell = /\+ 0x([0-9A-F]+)\)\)\s*\n\s*angleZ/.exec(order);
ok('the deploy scripts start new characters at chargen.json\'s cellar spot and heading (ServerOrder.ps1)',
  !!startPos && !!startAngle && !!startCell &&
  [Number(startPos[1]), Number(startPos[2]), Number(startPos[3])].join() === hall.pos.join() &&
  Number(startAngle[1]) === hall.rot[2] && parseInt(startCell[1], 16) === local(hall.desc));
const emoteHall = /const HALL_LOCAL_ID = 0x([0-9A-F]+);[^\n]*\nconst HALL_PLUGIN = '([^']+)';/.exec(emotes);
ok('the emotes plugin knows the cellar by chargen.json\'s form',
  !!emoteHall && parseInt(emoteHall[1], 16) === local(hall.desc) && emoteHall[2] === 'Thornswood-Content.esp');

// ------------------------------------------------------------ the press --
const doors = Object.fromEntries(townKeys.map((key, i) => [key, { ref: 'ref' + i, base: 'base' + i }]));
const ids = new Map(townKeys.flatMap((key, i) => [[doors[key].ref, 100 + i], [doors[key].base, 200 + i]]));
const BED = 999;

function room({ state = { stage: 'choosing' }, cell = hall.desc, refCell = hall.desc, missing = 0, distance = 100 } = {}) {
  const places = [];
  const opened = [];
  const properties = new Map([['thornswoodChargen', state]]);
  const env = vm.createContext({
    CHARGEN: { ...config, hallDoors: doors },
    CHARGEN_PROPERTY: 'thornswoodChargen',
    HALL: hall,
    firstSeen: new Map([[1, 10000]]),
    TOWN_BY_KEY: Object.fromEntries(townKeys.map((key) => [key, key])),
    hallDoorRecords: undefined,
    idOf: (desc) => ids.get(desc) || 0,
    mp: {
      get(actor, property) {
        if (property === 'worldOrCellDesc') return actor === 1 ? cell : refCell;
        if (property === 'pos') return actor === 1 ? [0, 0, 0] : [distance, 0, 0];
        return structuredClone(properties.get(property));
      },
      set(actor, property, value) {
        properties.set(property, structuredClone(value));
        if (property === 'locationalData' || property === 'spawnPoint') places.push(value);
      },
      lookupEspmRecordById(id) {
        return id && id !== missing ? { record: { type: id < 200 ? 'REFR' : 'DOOR' } } : null;
      }
    },
    __thornswoodCharacter: { beginCreation(actor) { opened.push(actor); } },
    log() {}
  });
  for (const name of ['chargenOf', 'setChargen', 'openCreation', 'hallDoorForms', 'hallDoorView', 'setHallDoorWalk', 'doorTownOf', 'heldTown', 'activateInHall']) {
    const match = chargen.match(new RegExp(`^function ${name}\\([^\\n]*\\{[\\s\\S]*?^}`, 'm'));
    if (!match) throw new Error(`${name} is not in the creation module`);
    vm.runInContext(match[0], env);
  }
  return { env, places, opened, state: () => properties.get('thornswoodChargen') };
}

// A held city's door stays shut while its world event is on (#9722).
{
  const h = room();
  vm.runInContext("var said = []; function say(actor, text) { said.push(text); }\n" +
    "globalThis.__thornswoodWorldEvents = { heldBy: function (town) { return town === 'whiterun' ? 'Whiterun held by its court' : null; } };", h.env);
  h.env.setHallDoorWalk(1, true);
  ok('a held city\'s door says it is shut and chooses nothing',
    h.env.activateInHall(100, 1, 'base0') === true && h.env.doorTownOf(1) === '' && h.opened.length === 0 &&
    /This door is shut: Whiterun held by its court/.test(h.env.said.join('\n')));
  ok('the next door, not held, still chooses its hold',
    h.env.activateInHall(101, 1, 'base1') === true && h.env.doorTownOf(1) === townKeys[1]);
}

const r = room();
ok('a bed, or anything else in the cellar, is refused to the engine and chooses nothing',
  r.env.activateInHall(BED, 1, 'bedbase') === true && r.env.doorTownOf(1) === '' && r.opened.length === 0);
ok('a door pressed with another door\'s base is refused and chooses nothing',
  r.env.activateInHall(100, 1, 'base1') === true && r.env.doorTownOf(1) === '');
ok('Go to the doors puts the panel down', r.env.setHallDoorWalk(1, true) === true && r.env.hallDoorView(1).walking === true);
ok('the Whiterun door, from inside the cellar, is refused to the engine and chooses Whiterun',
  r.env.activateInHall(100, 1, 'base0') === true && r.env.doorTownOf(1) === 'whiterun');
ok('it ends the walk and opens the panel once, carrying the door, so Review asks about Whiterun',
  JSON.stringify(r.env.hallDoorView(1)) === JSON.stringify({ walking: false, town: 'whiterun', choice: 1 }) &&
  JSON.stringify(r.opened) === '[1]');
ok('and moves nobody, and sets no home: Begin on Review does that',
  r.places.length === 0 && r.state().home === undefined && r.state().stage === 'choosing');
r.env.activateInHall(101, 1, 'base1');
ok('another door later is a new choice that replaces it', r.env.doorTownOf(1) === townKeys[1] && r.env.hallDoorView(1).choice === 2);
r.env.setHallDoorWalk(1, true);
r.env.firstSeen.set(1, 20000);
ok('a reconnect while walking opens the panel again with the door chosen',
  r.env.hallDoorView(1).walking === false && r.env.hallDoorView(1).town === townKeys[1]);

const far = room({ distance: 2000 });
far.env.setHallDoorWalk(1, true);
ok('a door pressed from across the room is refused and chooses nothing',
  far.env.activateInHall(100, 1, 'base0') === true && far.env.doorTownOf(1) === '' && far.env.hallDoorView(1).walking === true);
for (const [why, fixture] of [['before the face is made', room({ state: { stage: 'appearance' } })],
  ['once creation is done', room({ state: { stage: 'done' } })],
  ['by somebody outside the cellar', room({ cell: '3c:Skyrim.esm' })]]) {
  ok('a door pressed ' + why + ' is still refused to the engine, and chooses nothing',
    fixture.env.activateInHall(100, 1, 'base0') === true && fixture.state().doorTown === undefined && fixture.places.length === 0);
}
const outside = room({ refCell: '3c:Skyrim.esm' });
ok('a press on anything outside the cellar is not the cellar\'s to answer', outside.env.activateInHall(BED, 1, 'bedbase') === false);
const broken = room({ missing: 200 });
ok('a door whose base is not a DOOR record is said in the log, and its press still answered',
  broken.env.activateInHall(100, 1, 'base0') === true);

// ------------------------------------------------------------- the page --
const update = skills.match(/^  function applyHallDoorView\([^\n]*\{[\s\S]*?^  }/m);
const softHome = skills.match(/^  function softHome\(\) \{[\s\S]*?^  }/m);
ok('the page applies the door view, and reads the door\'s hold as where to start', !!update && !!softHome);
const transitions = [];
const ui = vm.createContext({
  mine: { creating: true, hallDoors: { walking: true }, towns: [{ key: 'whiterun', name: 'Whiterun', hold: 'Whiterun Hold' }] },
  creating: () => true,
  root: { className: '' },
  tell: (message) => transitions.push(message),
  goTo: (page) => transitions.push(page)
});
vm.runInContext(softHome[0] + '\n' + update[0], ui);
ui.applyHallDoorView(null);
ok('walking puts the panel down and tells the front', ui.root.className === 'gone' && transitions.join() === 'closed');
ui.mine.hallDoors = { walking: false, town: 'whiterun', choice: 1 };
ui.root.className = '';
ui.applyHallDoorView({ hallDoors: { walking: true } });
ok('a door press takes the panel to Review, and sends nothing by itself', transitions.join() === 'closed,review');
ui.applyHallDoorView({ hallDoors: { walking: false, town: 'whiterun', choice: 1 } });
ok('the same view drawn again does nothing twice', transitions.join() === 'closed,review');
ok('Review\'s Begin is the door\'s hold', JSON.stringify(ui.softHome()) === JSON.stringify({ key: 'whiterun', t: 'Whiterun', hold: 'Whiterun Hold', c: 'chosen' }));
ok('the page has no Starting Location tab: the doors are the only way to choose', !/title:\s*'Starting Location'/.test(skills));

// ---------------------------------------------------------- the front --
const commands = [];
const client = vm.createContext({
  ESC: 1, SKILLS_KEY: 37, JOURNAL_MENU: 'Journal Menu',
  skillsHallWalking: false, claims: {}, hallDoorEscapeAt: 0,
  journalOpen: false, journalShuts: 0,
  Date: { now: () => 1000 },
  tellServer: (command) => commands.push(command),
  sp: { Ui: { isMenuOpen: () => client.journalOpen } },
  shutJournal: () => { client.journalShuts++; }
});
const returnKey = front.match(/^  function returnFromHallWalk\([^\n]*\{[\s\S]*?^  }/m);
ok('the game handles the keys that take a walk back to the panel', !!returnKey);
vm.runInContext(returnKey[0], client);
ok('not walking, K is the panel\'s as always', client.returnFromHallWalk({ code: 37 }) === false);
client.skillsHallWalking = true;
client.claims.chat = true;
ok('chat keeps its keys', client.returnFromHallWalk({ code: 37 }) === false);
client.claims.chat = false;
ok('E stays the game\'s, so a door can be opened', client.returnFromHallWalk({ code: 18 }) === false);
ok('K and Escape take the walk back to the panel',
  client.returnFromHallWalk({ code: 37 }) === true && client.returnFromHallWalk({ code: 1 }) === true && client.hallDoorEscapeAt === 1000);
client.journalOpen = true;
ok('a game menu already open is shut at once',
  client.returnFromHallWalk({ code: 1 }) === true && client.journalShuts === 1 && client.hallDoorEscapeAt === 0);
ok('each sends the return to the server', JSON.stringify(commands) === JSON.stringify(Array(3).fill('/pick halldoor return')));
ok('the walk\'s notification says to open the door of the hold', /Open the door of the hold you want to start in\./.test(front));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
