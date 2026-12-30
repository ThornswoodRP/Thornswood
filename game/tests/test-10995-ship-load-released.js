// test-10995-ship-load-released.js
//
// #10995. A load onto a trade ship waits in the loads book until the pack it
// came out of is saved, and only its own character could settle it. A
// character deleted while one of theirs waited left the row there for good,
// and the ship it named could never sail again. Now the cargo release
// settles each of their rows as the settle tick would, and strikes off one
// that neither landed nor came back, since the pack goes with them.
//
// The real trade ships block of game/gamemode.js runs over a pretend engine
// whose pack saves can be held back. Read only (a folder of its own under
// the temp folder, removed at the end of each run).
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const REPO = path.join(__dirname, '..', '..');
const T = require(path.join(REPO, 'game', 'trade-cargo.js'));
const standInEngine = require(path.join(REPO, 'tests', 'stand-in-engine'));
const stackMark = require(path.join(REPO, 'tests', 'fixtures', 'stack-mark'));
const PACK_IDS = require(path.join(REPO, 'tests', 'fixtures', 'pack-ids-engine'));
const packFirst = require(path.join(REPO, 'tests', 'fixtures', 'pack-first'));
const fx = require(path.join(REPO, 'tests', 'fixtures', 'ordinary-quest-items')) + require(path.join(REPO, 'tests', 'fixtures', 'form-desc-helpers'));

const IRON = 0x5ace4, CELL = '3c:Skyrim.esm';
const ROUTES = { v: 1,
  ports: [{ key: 'solitude', name: 'Solitude docks', hold: 'solitude', world: CELL, pos: [0, 0, 0], crate: '1a001:Skyrim.esm' },
          { key: 'windhelm', name: 'Windhelm docks', hold: 'windhelm', world: CELL, pos: [5000, 0, 0], crate: '1a002:Skyrim.esm' }],
  routes: [{ from: 'solitude', to: 'windhelm', minutes: 90, crew: [] }, { from: 'windhelm', to: 'solitude', minutes: 120 }] };
const A = 0xff000a01, B = 0xff000a02, STAFF = 0xff000a05, CRATE = 0x1a001;
const PID = { [A]: 5001, [B]: 5002, [STAFF]: 5005 };
const gm = fs.readFileSync(path.join(REPO, 'game', 'gamemode.js'), 'utf8').split('\r').join('');
const blockSrc = gm.slice(gm.indexOf('// ==== thornswood trade ships ===='), gm.indexOf('// ==== end thornswood trade ships ===='));
let dir;
function freshDir() {
dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-10995-'));
fs.mkdirSync(path.join(dir, 'private'));
fs.writeFileSync(path.join(dir, 'server-settings.json'), JSON.stringify({ privDir: 'private' }));
const r0 = T.adoptRoutes(T.openRegister(null), ROUTES);
r0.ships.open(r0.state, 'ship-1', 'solitude');
fs.writeFileSync(path.join(dir, 'private', 'trade-cargo.json'), T.saveRegister(r0));
}

function start(opt) {
  const store = {}, releases = {}, people = opt.people;
  const put = (id, k, v) => { (store[id] = store[id] || {})[k] = JSON.parse(JSON.stringify(v)); };
  people.forEach(id => {
    put(id, 'inventory', { entries: id === A ? [{ baseId: IRON, count: 40 }] : [] });
    put(id, 'profileId', PID[id]); put(id, 'worldOrCellDesc', CELL); put(id, 'pos', [10, 0, 0]);
    put(id, 'appearance', { name: 'P' + id.toString(16) });
  });
  put(CRATE, 'worldOrCellDesc', CELL); put(CRATE, 'pos', [0, 0, 0]);
  const box = {
    console: { log: () => {} }, require, Buffer, JSON, Math, Date: { now: () => 1000000 },
    setTimeout: () => ({}), setInterval: () => 1, clearInterval() {}, clearTimeout() {}, log() {},
    kindIsContainer: () => false,
    __thornswoodIsStaff: pid => pid === 5005, __thornswoodIsAdmin: () => false,
    __thornswoodIsCompany: pid => pid === 5001 || pid === 5002,
    __thornswoodCompany: { terms: () => ({}), freightFor: () => 0, mayCharter: w => w.company || w.staff },
    __thornswoodSocial: { nameSeenBy: () => 'Stranger' },
    __thornswoodRelease: (name, fn) => { releases[name] = fn; },
    mp: standInEngine({ ...PACK_IDS,
      getServerSettings: () => ({ privDir: 'private' }),
      get: (id, k) => { if (k === 'onlinePlayers') return people.slice(); const v = (store[id] || {})[k]; return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); },
      set: (id, k, v) => put(id, k, v),
      getDescFromId: id => (id >>> 0).toString(16) + ':Skyrim.esm',
      // A deleted character's desc resolves to nothing.
      getIdFromDesc: d => { const id = parseInt(String(d).split(':')[0], 16); return id >= 0xff000000 && people.indexOf(id) < 0 ? 0 : id; },
      makeProperty() {} })
  };
  box.mp = packFirst.receipts(box.mp);
  if (opt.holdSave) {   // the engine has not yet saved the pack: the saved receipt lags the live one
    const live = box.mp.getInventoryReceipt, frozen = {};
    box.mp.getSavedInventoryReceipt = id => { if (!opt.holdSave() || !(id in frozen)) frozen[id] = live(id); return frozen[id]; };
  }
  box.__thornswoodMerchantTrade = { withQuestInventoryMutation: box.mp.admitPackDebit };
  box.globalThis = box;
  vm.createContext(box);
  const back = process.cwd(); process.chdir(dir);
  try { vm.runInContext(fx + blockSrc, box); } finally { process.chdir(back); }
  const ts = box.__thornswoodTradeShips;
  const run = f => { process.chdir(dir); try { return f(); } finally { process.chdir(back); } };
  return {
    box, releases,
    say: (who, line) => run(() => { ts.command(line.split(' '), who, PID[who], { proven: true }); return (store[who].thornswoodShipView || {}).note; }),
    press: who => run(() => ts.activated(CRATE, who, 'crate')),
    settle: () => run(() => box.__thornswoodCargoHands.settleLoads()),
    view: who => store[who].thornswoodShipView
  };
}
const debits = () => JSON.parse(fs.readFileSync(path.join(dir, 'private', 'cargo-pack-debits.json'), 'utf8')).debits;
const load = n => '/ship load ship-1 5ace4%3ASkyrim.esm ' + stackMark({ baseId: IRON }) + ' ' + n + ' ' + B.toString(16);

let pass = 0, fail = 0;
function yes(what, cond) { if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }
const aboard = () => {
  const r = T.openRegister(fs.readFileSync(path.join(dir, 'private', 'trade-cargo.json'), 'utf8'));
  return JSON.stringify(r.state).match(/"count":\s*\d+/g) || [];
};
const GONE = { actor: id => id === A, profile: p => p === 5001 };

// 1. Brynja loads 5 iron (saved, aboard), then 3 more whose save never lands, and she is deleted.
freshDir();
let held = false;
let people = [A, B, STAFF];
let w = start({ people, holdSave: () => held });
w.press(A);
w.say(A, load(5));
held = true;
w.say(A, load(3));
yes('L1 the second load waits on her pack save', debits().length === 1);
let rel = w.releases.cargo(GONE);
yes('L2 the release counts her waiting load and writes the book (' + JSON.stringify(rel.counts) + ')',
    rel.saved === true && rel.counts.loads === 1 && debits().length === 0);
people.splice(people.indexOf(A), 1);
for (let i = 0; i < 5; i++) { w.settle(); }
w.press(B);
yes('L3 the charterer sails the ship afterwards', /has sailed/.test(String(w.say(B, '/ship sail ship-1 windhelm'))));
fs.rmSync(dir, { recursive: true, force: true });

// 2. The save lands but no settle tick has run when she is deleted: the release puts the load aboard.
freshDir();
held = false;
people = [A, B, STAFF];
w = start({ people, holdSave: () => held });
w.press(A);
held = true;
w.say(A, load(3));
held = false;
const before = aboard().join();
rel = w.releases.cargo(GONE);
yes('S1 a load whose save landed goes aboard in the release, not struck off',
    rel.saved === true && rel.counts.loads === 1 && debits().length === 0 && aboard().join() !== before && /"count":\s*3/.test(aboard().join()));

// 3. Somebody else's waiting load is left as it is.
held = true;
w.press(A);
w.say(A, load(2));
rel = w.releases.cargo({ actor: id => id === STAFF, profile: p => p === 5005 });
yes('O1 another character\'s release leaves her waiting load alone', rel.saved === true && rel.counts.loads === 0 && debits().length === 1);

// 4. A waiting load of a kind no block has said how to land yet (the carts start after the ships):
// the part waits for the list's next turn and strikes nothing off.
const book = JSON.parse(fs.readFileSync(path.join(dir, 'private', 'cargo-pack-debits.json'), 'utf8'));
const cartRow = JSON.parse(JSON.stringify(book.debits[0]));
cartRow.kind = 'cart-load'; cartRow.marker = cartRow.marker.replace(/.$/, c => c === '0' ? '1' : '0');
book.debits.push(cartRow);
fs.writeFileSync(path.join(dir, 'private', 'cargo-pack-debits.json'), JSON.stringify(book));
w = start({ people, holdSave: () => held });
rel = w.releases.cargo(GONE);
yes('C1 with a cart load and no carts block up, the release runs again later and strikes nothing off', rel.saved === false && debits().length === 2);
fs.rmSync(dir, { recursive: true, force: true });

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
