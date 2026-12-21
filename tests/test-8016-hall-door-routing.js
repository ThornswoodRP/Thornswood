const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function read(file) {
  return fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\r/g, '');
}

const chargen = read('game/gamemode/character-creation.ts');
const skills = read('game/ui/thornswood-skills.js');
const front = read('game/plugins/thornswood-front.js');
const config = JSON.parse(read('game/data/chargen.json'));
const hall = '19bad4:Skyrim Unbound.esp';
const townKeys = Object.values(config.towns).map((town) => town.key);
assert.deepEqual(Object.keys(config.hallDoors).sort(), townKeys.slice().sort());
const doorForms = Object.values(config.hallDoors).flatMap((door) => [door.base, door.ref]);
assert.equal(new Set(doorForms).size, 18, 'one dedicated base and placement per hold');
const doors = Object.fromEntries(townKeys.map((key, i) => [key, { ref: 'ref' + i, base: 'base' + i }]));
const refs = new Map(townKeys.flatMap((key, i) => [[doors[key].ref, 100 + i], [doors[key].base, 200 + i]]));

function room({ state = { stage: 'choosing' }, cell = hall, missing = 0, distance = 100, base = 'base0' } = {}) {
  const places = [];
  const opened = [];
  const properties = new Map([['thornswoodChargen', state]]);
  const env = vm.createContext({
    CHARGEN: { ...config, hallDoors: doors },
    CHARGEN_PROPERTY: 'thornswoodChargen',
    HALL: { desc: hall },
    firstSeen: new Map([[1, 10000]]),
    TOWN_BY_KEY: Object.fromEntries(townKeys.map((key) => [key, key])),
    hallDoorRecords: undefined,
    idOf: (desc) => refs.get(desc) || 0,
    mp: {
      get(actor, property) {
        if (property === 'worldOrCellDesc') return actor === 1 ? cell : hall;
        if (property === 'pos') return actor === 1 ? [0, 0, 0] : [distance, 0, 0];
        if (property === 'baseDesc') return base;
        return structuredClone(properties.get(property));
      },
      set(actor, property, value) {
        properties.set(property, structuredClone(value));
        if (property === 'locationalData' || property === 'spawnPoint') places.push(value);
      },
      lookupEspmRecordById(id) {
        return id && id !== missing ? { record: { type: id < 200 ? 'REFR' : 'ACTI' } } : null;
      }
    },
    __thornswoodCharacter: { beginCreation(actor) { opened.push(actor); } },
    log() {}
  });
  for (const name of ['chargenOf', 'setChargen', 'openCreation', 'heldTown', 'hallDoorForms', 'hallDoorView', 'setHallDoorWalk', 'activateHallDoor']) {
    const match = chargen.match(new RegExp(`^function ${name}\\([^\\n]*\\{[\\s\\S]*?^}`, 'm'));
    assert.ok(match, `${name} is wired into the creation module`);
    vm.runInContext(match[0], env);
  }
  return { env, places, opened, state: () => properties.get('thornswoodChargen') };
}

const valid = room();
assert.equal(valid.env.hallDoorView(1).walking, false);
assert.equal(valid.env.activateHallDoor(100, 1, 'base0'), true, 'registered doors always suppress native use');
assert.equal(valid.state().doorTown, undefined, 'a regular door press does not select a town');
assert.equal(valid.env.setHallDoorWalk(1, true), true);
assert.equal(valid.env.hallDoorView(1).walking, true);
assert.equal(valid.env.activateHallDoor(999, 1, 'base0'), false, 'unregistered copy of the same base continues normal handling');
assert.equal(valid.env.activateHallDoor(100, 1, 'base1'), true, 'mismatched base is suppressed without selecting');
assert.equal(valid.env.hallDoorView(1).walking, true);
assert.equal(valid.env.activateHallDoor(100, 1, 'base0'), true);
assert.deepEqual(JSON.parse(JSON.stringify(valid.env.hallDoorView(1))), { walking: true, town: 'whiterun', choice: 1 },
  'a door press keeps the walk, so the panel is not pushed open (#8978)');
assert.deepEqual(valid.opened, [1], 'the press redraws the owner view once, carrying the door');
assert.deepEqual(valid.places, [], 'selection does not change current or future spawn');
assert.equal(valid.state().home, undefined);
assert.equal(valid.env.setHallDoorWalk(1, true), true);
assert.equal(valid.env.setHallDoorWalk(1, false), true);
assert.deepEqual(JSON.parse(JSON.stringify(valid.env.hallDoorView(1))), { walking: false, town: 'whiterun', choice: 1 });
valid.env.setHallDoorWalk(1, true);
valid.env.activateHallDoor(100, 1, 'base0');
assert.equal(valid.env.hallDoorView(1).choice, 2, 'a fresh press of the same door can supersede a different local choice');
valid.env.setHallDoorWalk(1, true);
valid.env.firstSeen.set(1, 20000);
assert.equal(valid.env.hallDoorView(1).walking, false, 'a reconnect opens the panel with the prior door choice');

for (const fixture of [room({ missing: 207 }), room({ state: { stage: 'appearance' } }), room({ state: { stage: 'done' } }), room({ cell: 'a different cell' })]) {
  assert.equal(fixture.env.hallDoorView(1), null);
  assert.equal(fixture.env.setHallDoorWalk(1, true), false);
  assert.equal(fixture.env.activateHallDoor(100, 1, 'base0'), true);
  assert.equal(fixture.state().doorTown, undefined);
  assert.deepEqual(fixture.places, []);
}

const far = room({ distance: 2000 });
assert.equal(far.env.setHallDoorWalk(1, true), true);
assert.equal(far.env.activateHallDoor(100, 1, 'base0'), true);
assert.equal(far.state().doorTown, undefined);
assert.equal(far.env.hallDoorView(1).walking, true);

const update = skills.match(/^  function applyHallDoorView\([^\n]*\{[\s\S]*?^  }/m);
assert.ok(update, 'client applies the owner hall-door view');
const picks = { profession: 'merchant', class: 'hunter', home: 'riften' };
const transitions = [];
const ui = vm.createContext({
  mine: { hallDoors: { walking: true }, towns: Object.values(config.towns) },
  creating: () => true,
  haveHome: () => false,
  begin: () => transitions.push('begin ' + picks.home),
  elBody: { focus() {} },
  root: { className: '' },
  tell: (message) => transitions.push(message),
  choose: (kind, what) => { picks[kind] = what; },
  goTo: (page) => transitions.push(page)
});
vm.runInContext(update[0], ui);
ui.applyHallDoorView(null);
assert.equal(ui.root.className, 'gone');
assert.deepEqual(transitions, ['closed']);
// The door press (#8978, #8979): still walking, a new choice. The panel stays
// down and Review's picks go out with the door's hold, the way Confirm sends them.
ui.mine.hallDoors = { walking: true, town: 'whiterun', choice: 1 };
ui.applyHallDoorView({ hallDoors: { walking: true } });
assert.deepEqual(picks, { profession: 'merchant', class: 'hunter', home: 'whiterun' });
assert.equal(ui.root.className, 'gone', 'a door press does not bring the panel back');
assert.deepEqual(transitions, ['closed', 'review', 'begin whiterun'], 'a door press sends the marked picks and its hold');
ui.applyHallDoorView({ hallDoors: { walking: true, town: 'whiterun', choice: 1 } });
assert.deepEqual(transitions, ['closed', 'review', 'begin whiterun'], 'the same view drawn again sends nothing twice');
// Back on the panel with K or Escape after a door: Review holds that door's hold.
ui.mine.hallDoors = { walking: false, town: 'whiterun', choice: 1 };
picks.home = 'riften';
ui.applyHallDoorView({ hallDoors: { walking: true, town: 'whiterun', choice: 1 } });
assert.equal(picks.home, 'riften', 'a redraw cannot overwrite a later panel choice');
assert.deepEqual(transitions, ['closed', 'review', 'begin whiterun'], 'and leaving the walk sends nothing');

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
assert.ok(returnKey, 'return keys are handled by the game client');
vm.runInContext(returnKey[0], client);
assert.equal(client.returnFromHallWalk({ code: 37 }), false);
client.skillsHallWalking = true;
client.claims.chat = true;
assert.equal(client.returnFromHallWalk({ code: 37 }), false, 'chat retains its key handling');
client.claims.chat = false;
assert.equal(client.returnFromHallWalk({ code: 18 }), false, 'interact remains available');
assert.equal(client.returnFromHallWalk({ code: 37 }), true);
assert.equal(client.returnFromHallWalk({ code: 1 }), true);
assert.equal(client.hallDoorEscapeAt, 1000, 'if the native menu opens next it will yield to Review');
client.journalOpen = true;
assert.equal(client.returnFromHallWalk({ code: 1 }), true);
assert.equal(client.journalShuts, 1, 'an already-open native menu closes immediately');
assert.equal(client.hallDoorEscapeAt, 0);
assert.deepEqual(commands, Array(3).fill('/pick halldoor return'));

console.log('PASS hall-door routing, native activation suppression, proximity, reconnect, and owner draft review');
