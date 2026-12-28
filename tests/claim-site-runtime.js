'use strict';
// Run the actual property block with the compiler's site tables and isolated
// server-owned actor/reference positions. No game, private save or network I/O.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const standInEngine = require('./stand-in-engine');
const ROOT = path.resolve(__dirname, '..');
const folder = process.argv[2];
assert.ok(folder, 'give the compiler fixture folder');
const read = name => JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'));
const catalogue = read('doors.json');
const tables = Object.fromEntries(['BUILDING_BY_DOOR', 'BUILDING_NAME', 'WAY_OUT', 'BUILDING_CODE']
  .map(name => [name, read(path.join('tables', name + '.json'))]));
const candidates = Object.entries(catalogue.sites).filter(([, site]) => site.passageOnly || site.kind === 'exterior-gateway' || site.kind === 'standalone');
assert.ok(candidates.length > 0, 'the compiler must admit new sites');
const script = new vm.Script(fs.readFileSync(path.join(ROOT, 'game/gamemode/property.ts'), 'utf8'));
const embassyScript = new vm.Script(fs.readFileSync(path.join(ROOT, 'game/gamemode/embassy-and-remnant.ts'), 'utf8'));
let claims = 0, refusals = 0, passages = 0, gates = 0;
// locked: the engine's locks kept over a restart (#9062), by door.
function world(doors, files = new Map(), sourceTables = tables, embassy = false, locked = {}) {
  files.set('server-settings.json', JSON.stringify({ dataDir: 'data', privDir: 'private' }));
  const key = file => path.normalize(String(file));
  const fakeFs = {
    existsSync: file => files.has(key(file)), mkdirSync() {},
    readFileSync(file) {
      if (!files.has(key(file))) { const e = new Error('fixture file absent'); e.code = 'ENOENT'; throw e; }
      return files.get(key(file));
    },
    writeFileSync(file, text) { files.set(key(file), String(text)); },
    renameSync(from, to) { files.set(key(to), files.get(key(from))); files.delete(key(from)); },
  };
  const ids = new Map(), descs = new Map(), refs = new Map();
  let next = 0x05000000;
  const idOf = desc => {
    if (!ids.has(desc)) { ids.set(desc, next); descs.set(next++, desc); }
    return ids.get(desc);
  };
  const a = 0xff000001, b = 0xff000002;
  for (const [actor, profileId] of [[a, 501], [b, 502]]) refs.set(actor, {
    profileId, appearance: { name: 'Fixture ' + profileId }, inventory: { entries: [] },
    worldOrCellDesc: '3c:Skyrim.esm', pos: [0, 0, 0],
  });
  for (const d of doors) refs.set(idOf(d), Object.assign({ worldOrCellDesc: '3c:Skyrim.esm', pos: [0, 0, 0] }, d in locked ? { isLocked: locked[d] } : {}));
  const copy = value => value && typeof value === 'object' ? JSON.parse(JSON.stringify(value)) : value;
  const mp = standInEngine({
    makeProperty() {}, getDescFromId: id => descs.get(id) || '',
    lookupEspmRecordById: () => null, getNeighborsByPosition: () => [],
    get(id, name) {
      if (id === 0 && name === 'onlinePlayers') return [a, b];
      if (!refs.has(id)) throw new Error('unknown fixture reference');
      return copy(refs.get(id)[name]);
    },
    set(id, name, value) { if (!refs.has(id)) refs.set(id, {}); refs.get(id)[name] = copy(value); },
    writeFileWhole(file, text) { fakeFs.writeFileSync(file, text); },
  });
  const box = vm.createContext({ console: { log() {} }, mp, idOf,
    BUILDING_BY_DOOR: sourceTables.BUILDING_BY_DOOR, BUILDING_NAME: sourceTables.BUILDING_NAME, WAY_OUT: sourceTables.WAY_OUT,
    BUILDING_CODE: sourceTables.BUILDING_CODE,
    table: name => sourceTables[name] || {}, require: name => name === 'fs' ? fakeFs : require(name),
    notify() {}, say() {}, log() {}, guard: (name, fn) => fn,
    setInterval: () => 1, clearInterval() {}, BENCH_BY_BASE: {},
    __thornswoodDungeonClaims: require('./no-claim-rules'),
  });
  if (embassy) embassyScript.runInContext(box);
  script.runInContext(box);
  const property = box.__thornswoodProperty;
  const command = (actor, word, args = []) => property.command(word, [word, ...args], actor,
    refs.get(actor).profileId, () => {});
  const look = actor => command(actor, '/doorlook', [idOf(doors[0]).toString(16)]);
  return { property, command, look, refs, idOf, a, b, files, box };
}
for (const [site] of candidates) {
  const doors = Object.keys(tables.BUILDING_BY_DOOR).filter(d => tables.BUILDING_BY_DOOR[d] === site);
  assert.ok(doors.length > 0, 'every site has an actual leaf');
  const { property, command, look, refs, idOf, a, b } = world(doors);
  look(a);
  assert.equal(refs.get(a).thornswoodDoorLine?.x, 'claim', site + ' offers a claim');
  // #8931: the prompt says the place in words, and only the key's, mold's
  // and deed's labels carry the code that keeps them apart.
  const code = tables.BUILDING_CODE[site];
  assert.ok(code, site + ' has a code of its own');
  assert.equal(refs.get(a).thornswoodDoorLine?.n, tables.BUILDING_NAME[site], site + ' is offered by its name');
  assert.ok(!refs.get(a).thornswoodDoorLine.n.includes(code), site + ' is offered without its code');
  command(a, '/claim');
  assert.equal(property.holderOf(site)?.by, 501, site + ' records the actual holder'); claims++;
  assert.ok(refs.get(a).inventory.entries.some(e => String(e.name).startsWith('Deed to ' + tables.BUILDING_NAME[site] + ', site ' + code)),
    'hands over a deed that carries the code');
  look(b); command(b, '/claim');
  assert.equal(property.holderOf(site)?.by, 501, site + ' refuses a second claimant'); refusals++;
  look(a);
  if (catalogue.sites[site].passageOnly) {
    // Every door of it stands inside the room (WAY_OUT), so there is no lock to turn
    // and the server's lock (#9062) stays off every one of them.
    assert.ok(!['lock', 'unlock'].includes(refs.get(a).thornswoodDoorLine?.x), site + ' offers no lock');
    command(a, '/lock');
    for (const d of doors) assert.ok(refs.get(idOf(d)).isLocked !== true, d + ' remains passable');
    passages++;
    continue;
  }
  // A gate is locked by whoever holds it, and nobody else (#9586). One standing open is swung shut first.
  look(b);
  assert.ok(!['lock', 'unlock'].includes(refs.get(b).thornswoodDoorLine?.x), site + ' offers a stranger no lock');
  assert.equal(refs.get(a).thornswoodDoorLine?.x, 'lock', site + ' offers its holder the lock');
  refs.get(idOf(doors[0])).isOpen = true;
  command(a, '/lock');
  for (const d of doors) assert.equal(refs.get(idOf(d)).isLocked, true, d + ' is locked');
  assert.equal(refs.get(idOf(doors[0])).isOpen, false, doors[0] + ' is shut');
  command(a, '/unlock');
  for (const d of doors) assert.equal(refs.get(idOf(d)).isLocked, false, d + ' is unlocked');
  gates++;
}
// A genuinely empty embassy after the reset is not a synthetic office claim.
// The real embassy module still runs, including its role/roll authority.
const EMBASSY = 'e48e:The Great City of Solitude.esp';
const EMBASSY_DOOR = '5cb0:The Great City of Solitude.esp';
const embassyTables = {
  ...tables,
  BUILDING_BY_DOOR: { ...tables.BUILDING_BY_DOOR, [EMBASSY_DOOR]: EMBASSY },
  BUILDING_NAME: { ...tables.BUILDING_NAME, [EMBASSY]: 'Abandoned Warehouse' },
  WAY_OUT: { ...tables.WAY_OUT },
};
delete embassyTables.WAY_OUT[EMBASSY_DOOR];
let e = world([EMBASSY_DOOR], new Map(), embassyTables, true);
assert.ok(e.box.__thornswoodEmbassy.holds(EMBASSY), 'actual embassy identity is loaded');
e.look(e.a);
assert.equal(e.refs.get(e.a).thornswoodDoorLine?.x, 'claim', 'empty embassy offers a claim');
e.command(e.a, '/claim'); e.command(e.a, '/lock');
assert.equal(e.property.holderOf(EMBASSY)?.by, 501, 'empty embassy records its actual owner');
assert.equal(e.refs.get(e.idOf(EMBASSY_DOOR)).isLocked, true, 'actual owner may lock proven ingress, for everybody');
e.look(e.b); e.command(e.b, '/claim');
assert.equal(e.property.holderOf(EMBASSY)?.by, 501, 'office identity does not let a stranger hijack it');
e = world([EMBASSY_DOOR], e.files, embassyTables, true, { [EMBASSY_DOOR]: e.refs.get(e.idOf(EMBASSY_DOOR)).isLocked });
assert.equal(e.property.holderOf(EMBASSY)?.by, 501, 'restart preserves the real embassy holding');
assert.equal(e.property.buildingLocked(EMBASSY), true, 'restart preserves its actual lock, the engine\'s');
e.look(e.b); e.command(e.b, '/claim');
assert.equal(e.property.holderOf(EMBASSY)?.by, 501, 'existing owner remains protected after restart');
console.log(JSON.stringify({ claims, refusedHijacks: refusals, lockedGates: gates, passableRooms: passages, embassyRestart: true }));
