/*
  test-5819-pack-numbers.js: the stand-in server refuses a pack the engine
  refuses (#5819).

  The engine fork read a pack the gamemode sets (mp.set(id, 'inventory', ...))
  with a bare cast, so a count of 4294967296 was written as 0 and 4294967300
  as 4. It now refuses any number its field cannot hold, and an entry with no
  item or a count of 0, before the pack is touched (Inventory::FromGamemodeJson,
  fork pull request 272). tests/stand-in-server.js stands in for the engine in
  the gamemode's harnesses, so it refuses the same, and a gamemode write the
  engine would refuse fails its harness instead of passing.

  Over a stand-in world with an empty gamemode and one person holding 100 gold
  and a sword, it checks:
    A  a count of 4294967296, 4294967300, -1, 2.5 or 0, a base id of 0 or
       past 4294967295, a soul past 255, a health past a float's range,
       entries that are not a list, and an entry that is not an object are
       each refused, and the pack is unchanged after every one;
    B  a count of 4294967295, and 4.0 (the number 4), are set as they are;
    C  a value that is not an object empties the pack, as InventoryBinding
       does;
    D  setInventoriesTogether refuses the same, with neither pack set.

  Writes only its own temp folders, which it removes.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const standIn = require('./stand-in-server');

let pass = 0, fail = 0;
function yes(what, cond, detail) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (detail === undefined ? '' : ' (' + detail + ')')); }
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-5819-'));
fs.mkdirSync(path.join(dir, 'gamemode-tables'));
fs.writeFileSync(path.join(dir, 'gamemode.js'), '');
const w = standIn.world({ gm: path.join(dir, 'gamemode.js'), name: '5819', settings: { thornswoodServer: 'test' } });
yes('0 the empty gamemode boots', w.boot());
const mp = w.mp();

const ONE = 0xff005819, TWO = 0xff00581a;
w.person(ONE, { profileId: 5819, name: 'Ysolda' });
w.person(TWO, { profileId: 5820, name: 'Brenna' });
const PACK = { entries: [{ baseId: 0xf, count: 100 }, { baseId: 0x12eb7, count: 1 }] };
mp.set(ONE, 'inventory', PACK);
mp.set(TWO, 'inventory', { entries: [{ baseId: 0xf, count: 5 }] });
const before = JSON.stringify(mp.get(ONE, 'inventory'));
const beforeTwo = JSON.stringify(mp.get(TWO, 'inventory'));
yes('0 the pack is set', before === JSON.stringify(PACK), before);

function entry(extra) { return Object.assign({ baseId: 0xf, count: 1 }, extra); }
const REFUSED = [
  ['a count of 4294967296', { entries: [entry({ count: 4294967296 })] }],
  ['a count of 4294967300', { entries: [entry({ count: 4294967300 })] }],
  ['a count of -1', { entries: [entry({ count: -1 })] }],
  ['a count of 2.5', { entries: [entry({ count: 2.5 })] }],
  ['a count of 0', { entries: [entry({ count: 0 })] }],
  ['no count', { entries: [{ baseId: 0xf }] }],
  ['a count of "4"', { entries: [entry({ count: '4' })] }],
  ['a base id of 0', { entries: [entry({ baseId: 0 })] }],
  ['a base id past 4294967295', { entries: [entry({ baseId: 4294967296 })] }],
  ['a soul of 256', { entries: [entry({ soul: 256 })] }],
  ['a health past a float', { entries: [entry({ health: 1e39 })] }],
  ['entries that are a number', { entries: 4 }],
  ['entries that are an object', { entries: {} }],
  ['an entry that is a number', { entries: [4] }],
  ['an array for a pack', [entry({})]]
];
REFUSED.forEach(function (c) {
  let threw = null;
  try { mp.set(ONE, 'inventory', c[1]); } catch (e) { threw = e; }
  const after = JSON.stringify(mp.get(ONE, 'inventory'));
  yes('A  ' + c[0] + ' is refused and the pack is unchanged', threw && after === before,
    threw ? after : 'not refused, the pack is now ' + after);
});

mp.set(ONE, 'inventory', { entries: [entry({ count: 4294967295 })] });
yes('B  a count of 4294967295 is set', mp.get(ONE, 'inventory').entries[0].count === 4294967295);
mp.set(ONE, 'inventory', { entries: [entry({ count: 4.0 })] });
yes('B  a count of 4.0 is the count 4', mp.get(ONE, 'inventory').entries[0].count === 4);

mp.set(ONE, 'inventory', null);
yes('C  null empties the pack', JSON.stringify(mp.get(ONE, 'inventory')) === '{"entries":[]}');
mp.set(ONE, 'inventory', PACK);

let together = null;
try { mp.setInventoriesTogether(ONE, { entries: [entry({ count: 4294967296 })] }, TWO, { entries: [] }); } catch (e) { together = e; }
yes('D  setInventoriesTogether refuses a count past 4294967295, with neither pack set', together &&
  JSON.stringify(mp.get(ONE, 'inventory')) === before && JSON.stringify(mp.get(TWO, 'inventory')) === beforeTwo);
together = null;
try { mp.setInventoriesTogether(ONE, { entries: [] }, TWO, { entries: [entry({ count: 0 })] }); } catch (e) { together = e; }
yes('D  setInventoriesTogether refuses a count of 0, with neither pack set', together &&
  JSON.stringify(mp.get(ONE, 'inventory')) === before && JSON.stringify(mp.get(TWO, 'inventory')) === beforeTwo);

fs.rmSync(dir, { recursive: true, force: true });
// done() leaves the world's folder before it removes it: the world works
// from inside it, and Windows will not remove the folder a process is in.
w.done();
console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
