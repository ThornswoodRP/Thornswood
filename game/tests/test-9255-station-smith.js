// test-9255-station-smith.js
//
// A crafting station for a home is made at the forge by a Master of the trade
// that works at it, with a Smith there (Patrick, 18 December 2026, #9255). The
// maker counts if they are a Smith. This runs the gamemode's own functions:
//
//   - stationSmith: every station of game/data/furniture.json asks for one and
//     no other recipe does; the Smith is in the same place, within
//     limits.smithReach and on their feet;
//   - benchGate: the forge opens for a Master Cook only while a Smith is there,
//     and says why when none is;
//   - unownedRefusal: the open forge gives them their station and not the
//     recipes nobody owns, which stay the Smiths';
//   - a chest being picked up with what it holds (furniture.ts, leaving):
//     nothing goes in and nothing comes out meanwhile.
//
// Read only.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const ROOT = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').split('\r\n').join('\n');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const gm = read('game/gamemode.js');
const doc = JSON.parse(read('game/data/furniture.json'));
function lift(start) {
  const s = gm.indexOf(start), e = gm.indexOf('\n}\n', s);
  if (s < 0 || e < 0) { throw new Error('game/gamemode.js has no ' + start); }
  return gm.slice(s, e + 2);
}

const FORGE = 'cae0b:Skyrim.esm', KEY = '88105:Skyrim.esm', ESP = ':Thornswood-Content.esp';
const oven = doc.pieces.find((p) => p.key === 'oven');
const chair = doc.pieces.find((p) => p.key === 'chair');
const COOK = 0x14, SMITH = 0x15;
const ROWS = {
  oven: { out: oven.item + ESP, name: oven.name, half: 'Hearthcook' },
  sword: { out: '12eb7:Skyrim.esm', name: 'Iron Sword', half: 'Edgewright' }
};
const W = {
  people: { [COOK]: { prof: 'cook' }, [SMITH]: { prof: 'smith' } },
  cell: { [COOK]: 'a', [SMITH]: 'a' }, pos: { [COOK]: [0, 0, 0], [SMITH]: [100, 0, 0] }, online: [COOK, SMITH], down: {}
};
const context = {
  STAFF_DATA: { 'furniture.json': doc },
  mp: standInEngine({ get: (id, k) => k === 'onlinePlayers' ? W.online : k === 'worldOrCellDesc' ? W.cell[id] : k === 'pos' ? W.pos[id] : k === 'baseDesc' ? FORGE : null }),
  BENCH_BY_BASE: { [FORGE]: KEY }, BENCH_ACCESS: { [KEY]: { name: 'CraftingSmithingForge', halves: { hearthcook: 'novice', edgewright: 'novice' }, rows: ['oven', 'sword'] } },
  NO_PROFESSION_AT_A_BENCH: 'none', log() {}, rankWord: (r) => r, professionOfHalf: () => 'smith',
  craftRow: (id) => ROWS[id], benchToolKey: () => '', toolGate: () => null,
  craftAnswer: (id, row) => ({ refusal: row.half === 'Hearthcook' ? (W.people[id].prof === 'cook' ? '' : 'not theirs') : (W.people[id].prof === 'smith' ? '' : 'not theirs') }),
  aWord: (n) => 'an ' + n
};
context.globalThis = context;
context.__thornswoodCharacter = { stateOf: (id) => W.people[id], nameOf: (h) => h };
context.__thornswoodProgression = { canWork: () => true, rankOf: () => 'master' };
context.__thornswoodHurt = { lookOf: (id) => ({ down: !!W.down[id] }) };
vm.createContext(context);
vm.runInContext('var stationItems = null;\n' + ['function stationDoc() {', 'function isStationRow(row) {', 'function stationSmith(actorId, row) {',
  'function unownedRefusal(actorId, workbenchId) {', 'function benchGate(actorId, baseDesc, withoutStations = false) {'].map(lift).join('\n'), context);

// ------------------------------------------------------------ the Smith
const stations = doc.pieces.filter((p) => doc.categories[p.category].smith);
yes('every station is one, and nothing else is (' + stations.length + ')', doc.pieces.every((p) =>
  context.isStationRow({ out: p.item + ESP }) === (stations.indexOf(p) >= 0)) && !context.isStationRow(ROWS.sword));
yes('a chair asks for no Smith', context.stationSmith(COOK, { out: chair.item + ESP, name: chair.name }) === null);
yes('with a Smith beside them a Cook may make an oven', context.stationSmith(COOK, ROWS.oven) === null);
yes('a Smith needs no other Smith', context.stationSmith(SMITH, ROWS.oven) === null);
const NEEDS = /^A Smith has to be at the forge with you to make an Oven\.$/;
W.pos[SMITH] = [doc.limits.smithReach + 1, 0, 0];
yes('a Smith too far away is not there', NEEDS.test(context.stationSmith(COOK, ROWS.oven)));
W.pos[SMITH] = [100, 0, 0]; W.cell[SMITH] = 'b';
yes('nor is one in another place', NEEDS.test(context.stationSmith(COOK, ROWS.oven)));
W.cell[SMITH] = 'a'; W.down[SMITH] = true;
yes('nor one who is down', NEEDS.test(context.stationSmith(COOK, ROWS.oven)));
W.down = {}; W.online = [COOK];
yes('nor one who has left', NEEDS.test(context.stationSmith(COOK, ROWS.oven)));

// ------------------------------------------------------------- the forge
yes('without a Smith the forge does not open for a Cook, and says why', NEEDS.test(context.benchGate(COOK, FORGE)));
W.online = [COOK, SMITH];
yes('with a Smith there it opens for them', context.benchGate(COOK, FORGE) === null);
yes('it opens for a Smith alone', context.benchGate(SMITH, FORGE) === null);
yes('what nobody owns is still refused the Cook at the open forge', typeof context.unownedRefusal(COOK, 1) === 'string');
yes('and is the Smith\'s to make', context.unownedRefusal(SMITH, 1) === null);
yes('the craft asks for the Smith again when it starts and when it is done',
  (gm.match(/\|\| stationSmith\(actorId, row\)/g) || []).length === 2 && (gm.match(/unownedRefusal\(actorId, workbenchId\)/g) || []).length === 3);

// ----------------------------------------------- a chest on its way into a pack
['Put', 'Take'].forEach(function (verb) {
  const s = gm.indexOf("mp.on" + verb + "Item = guard('on" + verb + "Item'");
  const e = gm.indexOf('\n});\n', s);
  const said = [];
  const box = {
    mp: standInEngine({}), guard: (n, f) => f, say: (id, t) => said.push(t), notify() {}, log() {}, questItemBlocked: () => false,
    __thornswoodFurniture: { leaving: (ref) => ref === 7 }
  };
  box.globalThis = box;
  vm.createContext(box);
  vm.runInContext(gm.slice(s, e + 5), box);
  yes('on' + verb + 'Item refuses a chest that is being picked up, and says so',
    s > 0 && box.mp['on' + verb + 'Item'](7, COOK, 0xf, 1) === false && said.indexOf('That chest is being picked up.') >= 0);
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
