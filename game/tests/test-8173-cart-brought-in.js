'use strict';
const PACK_IDS = require('../../tests/fixtures/pack-ids-engine');
/*
  test-8173-cart-brought-in.js

      node game/tests/test-8173-cart-brought-in.js

  #8173. A cart left on the road can be raided while its driver is away, and
  the driver is told on coming back what was taken (#4677). What they were
  not told of was kept on the journey (sailing.told), so when the journey
  ended first, because staff brought the cart in (Cart stops and roads on K,
  Bring in) or the driver pulled in before the pass that tells them, it went
  with the journey and the driver was never told.

  The cause is where the record lived: on the journey, which pullIn ends. Now
  a journey that ends with takes untold leaves them on the cart as owed to its
  driver, and the driver is told from there.

    M  the manifest: pullIn keeps the untold takes as owed to the driver,
       staff or not; owedTo lists them, toldOwed takes them off; a released
       driver's go; the audit holds the shape; the register keeps them
    W  the carts block, started as the server starts it with a fake world:
       a driver leaves mid-road, somebody raids the cart, staff bring it in;
       the driver is told nothing while away, and back in the world (after a
       restart too) is told once what was taken and where the cart is. Staff
       bringing in a cart whose driver is in the world tell them at once, and
       a driver pulling in before the pass is told at the stop.

  Nothing leaves this machine. The scratch folder goes at the end.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const T = require('../trade-cargo.js');

const REPO = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const IRON = 0x5ace4, SALT = 0x34cdf, GOLD = 15;
const CELL = '3c:Skyrim.esm';
const MIN = 60000;
const ROADS = {
  v: 1,
  ports: [
    { key: 'whiterun', name: 'Whiterun stables', hold: 'whiterun', world: CELL, pos: [0, 0, 0], crate: '1a001:Skyrim.esm' },
    { key: 'riften', name: 'Riften stables', hold: 'riften', world: CELL, pos: [50000, 0, 0], crate: '1a002:Skyrim.esm' }
  ],
  routes: [
    { from: 'whiterun', to: 'riften', minutes: 30 },
    { from: 'riften', to: 'whiterun', minutes: 30 }
  ]
};
const A = { actor: 0xff000a01, profile: 5001 }, B = { actor: 0xff000a02, profile: 5002 }, C = { actor: 0xff000a03, profile: 5003 };
const ACT = { a: A.actor, b: B.actor, c: C.actor };
const PID = {}; PID[ACT.a] = 5001; PID[ACT.b] = 5002; PID[ACT.c] = 5003;
const CRATE = { whiterun: 0x1a001, riften: 0x1a002 };

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-8173-'));
function done() {
  try { fs.rmSync(scratch, { recursive: true, force: true }); } catch (e) { }
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

const gm = fs.readFileSync(path.join(REPO, 'game', 'gamemode.js'), 'utf8').split(String.fromCharCode(13)).join('');
const shipsSrc = gm.slice(gm.indexOf('// ==== thornswood trade ships ===='), gm.indexOf('// ==== end thornswood trade ships ===='));
const cartsSrc = gm.slice(gm.indexOf('// ==== thornswood trade carts ===='), gm.indexOf('// ==== end thornswood trade carts ===='));

function server(name, register) {
  const dir = path.join(scratch, name);
  fs.mkdirSync(path.join(dir, 'private'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'server-settings.json'), JSON.stringify({ privDir: 'private' }));
  if (register !== undefined) { fs.writeFileSync(path.join(dir, 'private', 'trade-carts.json'), register); }
  return dir;
}

/* The carts block over a fake world, as game/tests/test-4677-left-cart.js starts it. who.online is who is in the world; Kari is staff. */
function start(dir, keep) {
  const clock = { now: 1000000 };
  const who = { online: [ACT.a, ACT.b, ACT.c] };
  const store = {}, logged = [], told = [];
  function put(id, k, v) { (store[id] = store[id] || {})[k] = JSON.parse(JSON.stringify(v)); }
  if (keep) { Object.keys(keep).forEach(function (id) { store[id] = JSON.parse(JSON.stringify(keep[id])); }); }
  else {
  put(ACT.a, 'inventory', { entries: [{ baseId: IRON, count: 40, name: 'Iron Ingot' }, { baseId: GOLD, count: 100 }, { baseId: SALT, count: 40, name: 'Salt' }] });
  put(ACT.b, 'inventory', { entries: [] });
  put(ACT.c, 'inventory', { entries: [] });
  [ACT.a, ACT.b, ACT.c].forEach(function (id) {
    put(id, 'profileId', PID[id]); put(id, 'worldOrCellDesc', CELL); put(id, 'pos', [10, 0, 0]);
    put(id, 'appearance', { name: id === ACT.a ? 'Brynja' : id === ACT.b ? 'Onund' : 'Kari' });
  });
  }
  put(CRATE.whiterun, 'worldOrCellDesc', CELL); put(CRATE.whiterun, 'pos', [0, 0, 0]);
  put(CRATE.riften, 'worldOrCellDesc', CELL); put(CRATE.riften, 'pos', [50000, 0, 0]);
  const settings = { privDir: 'private' };
  const box = {
    console: { log: function () { logged.push(Array.prototype.join.call(arguments, ' ')); } },
    require: require, Buffer: Buffer, JSON: JSON, Math: Math,
    Date: { now: function () { return clock.now; } },
    setTimeout: function () { return 1; }, clearTimeout: function () { },
    setInterval: function () { return 1; }, clearInterval: function () { },
    log: function () { logged.push(Array.prototype.join.call(arguments, ' ')); },
    kindIsContainer: function (desc) { return desc === 'container'; },
    __thornswoodIsStaff: function (pid) { return pid === 5003; },
    __thornswoodIsAdmin: function () { return false; },
    __thornswoodToProfile: function (pid, text) { told.push({ pid: pid, text: text }); },
    mp: {
      ...PACK_IDS,
      getServerSettings: function () { return settings; },
      get: function (id, k) {
        if (k === 'onlinePlayers') { return who.online.slice(); }
        const v = (store[id] || {})[k];
        return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
      },
      set: function (id, k, v) { put(id, k, v); },
      getDescFromId: function (id) { return id === CRATE.whiterun ? '1a001:Skyrim.esm' : id === CRATE.riften ? '1a002:Skyrim.esm' : (id >>> 0) >= 0xff000000 ? ((id >>> 0) - 0xff000000).toString(16) : (id >>> 0).toString(16) + ':Skyrim.esm'; },
      getIdFromDesc: function (d) {
        const p = String(d).split(':');
        return p.length > 1 ? parseInt(p[0], 16) : (0xff000000 + parseInt(p[0], 16)) >>> 0;
      },
      makeProperty: function () { }
    }
  };
  box.mp = require('../../tests/fixtures/pack-first').receipts(box.mp);
  box.__thornswoodMerchantTrade = { withQuestInventoryMutation: box.mp.admitPackDebit };
  box.globalThis = box;
  vm.createContext(box);
  const back = process.cwd();
  process.chdir(dir);
  try {
    vm.runInContext(require('../../tests/fixtures/ordinary-quest-items') + require('../../tests/fixtures/form-desc-helpers') + shipsSrc + cartsSrc, box, { filename: 'gamemode.js (trade ships and carts)' });
  } finally { process.chdir(back); }
  const tc = box.__thornswoodTradeCarts;
  function inDir(fn) { process.chdir(dir); try { return fn(); } finally { process.chdir(back); } }
  return {
    tc: tc, store: store, clock: clock, who: who, told: told,
    say: function (actor, line) { return inDir(function () { return tc.command(line.split(' '), actor, PID[actor]); }); },
    press: function (actor, ref) { return inDir(function () { return tc.activated(ref, actor, 'crate'); }); },
    near: function (actor) { return inDir(function () { return typeof tc.leftNear === 'function' ? tc.leftNear(actor) : null; }); },
    back: function (actor) { return inDir(function () { return typeof tc.back === 'function' ? tc.back(actor, PID[actor]) : null; }); },
    view: function (actor) { return (store[actor] || {}).thornswoodCartView; },
    pack: function (actor) { return store[actor].inventory.entries; },
    at: function (actor, pos) { store[actor].pos = pos; },
    disk: function () { return JSON.parse(fs.readFileSync(path.join(dir, 'private', 'trade-carts.json'), 'utf8')); },
    settle: function () { inDir(function () { box.__thornswoodCargoHands.settleLoads(); }); }
  };
}
function count(entries, base) { return entries.filter(function (e) { return e.baseId === base; }).reduce(function (n, e) { return n + e.count; }, 0); }
function toldTo(w, pid) { return w.told.filter(function (t) { return t.pid === pid; }).map(function (t) { return t.text; }); }

try {
  // ================================================================== M
  const roads = T.checkRoutes(ROADS);
  const carts = T.createTradeCargo({ ports: ['whiterun', 'riften'], routes: roads.routes, driven: true });
  function journey(cs, take) {
    carts.open(cs, 'cart-1', 'whiterun');
    carts.load(cs, 'cart-1', { by: A, for: B, receipt: 'd1', entry: { baseId: IRON, count: 10, name: 'Iron Ingot' } });
    carts.depart(cs, 'cart-1', 'riften', 0, 30 * MIN, A);
    if (take) {
      const o = carts.begin(cs, 'cart-1', 1, 3, 'taken', B, 5 * MIN);
      carts.finish(cs, 'cart-1', o.out, 'c1');
    }
    return cs;
  }
  const cs = journey(carts.empty(), true);
  carts.pullIn(cs, 'cart-1', 6 * MIN, null);
  const owed = cs.holds['cart-1'].owed;
  yes('M1 staff bringing a cart in keeps what its driver was not told of, owed to them',
      Array.isArray(owed) && owed.length === 1 && owed[0].driver.actor === A.actor && owed[0].at === 'riften' && owed[0].staff === true &&
      owed[0].takes.length === 1 && owed[0].takes[0].count === 3 && owed[0].takes[0].entry.baseId === IRON);
  const list = typeof carts.owedTo === 'function' ? carts.owedTo(cs, A) : null;
  yes('M2 owedTo lists it for the driver and nobody else',
      Array.isArray(list) && list.length === 1 && list[0].cart === 'cart-1' && list[0].takes[0].count === 3 && carts.owedTo(cs, B).length === 0);
  yes('M3 toldOwed takes it off, and a hold owing nothing has no owed',
      typeof carts.toldOwed === 'function' && carts.toldOwed(cs, A) === 1 && carts.owedTo(cs, A).length === 0 && !('owed' in cs.holds['cart-1']));

  const self = journey(carts.empty(), true);
  carts.pullIn(self, 'cart-1', 30 * MIN, A);
  yes('M4 the driver pulling in before being told keeps it owed too, not by staff',
      !!self.holds['cart-1'].owed && self.holds['cart-1'].owed[0].staff === false);
  const clean = journey(carts.empty(), false);
  carts.pullIn(clean, 'cart-1', 6 * MIN, null);
  yes('M5 a journey with nothing taken leaves nothing owed', !('owed' in clean.holds['cart-1']));
  const told = journey(carts.empty(), true);
  carts.told(told, 'cart-1', carts.untold(told, 'cart-1')[0].seq);
  carts.pullIn(told, 'cart-1', 6 * MIN, null);
  yes('M6 nor one whose takes were told on the road', !('owed' in told.holds['cart-1']));

  const gone = journey(carts.empty(), true);
  carts.pullIn(gone, 'cart-1', 6 * MIN, null);
  const rel = carts.release(gone, { actor: function (a) { return a === A.actor; }, profile: function () { return false; } });
  yes('M7 a released driver\'s owed goes, counted as owed, with every piece where it was',
      rel.owed === 1 && rel.drivers === 0 && !('owed' in gone.holds['cart-1']) && gone.holds['cart-1'].lines['1'].aboard === 7);

  function refused(state) { try { carts.audit(state); return ''; } catch (e) { return String(e.message); } }
  const bad1 = JSON.parse(JSON.stringify(self)); bad1.holds['cart-1'].owed = [];
  const bad2 = JSON.parse(JSON.stringify(self)); bad2.holds['cart-1'].owed[0].takes[0].count = 4;
  const bad3 = JSON.parse(JSON.stringify(self)); bad3.holds['cart-1'].owed[0].driver = null;
  yes('M8 the audit refuses an empty owed, a take whose count is not its piece\'s, and an owed with no driver',
      /owes its drivers/.test(refused(bad1)) && /owes its drivers/.test(refused(bad2)) && /owes its drivers/.test(refused(bad3)));
  const ships = T.createTradeCargo({ ports: ['whiterun', 'riften'] });
  const ss = ships.empty(); ships.open(ss, 'ship-1', 'whiterun');
  ss.holds['ship-1'].owed = JSON.parse(JSON.stringify(self.holds['cart-1'].owed));
  let shipWhy = ''; try { ships.audit(ss); } catch (e) { shipWhy = String(e.message); }
  yes('M9 a ship never owes a driver', /owes its drivers/.test(shipWhy));
  const r1 = T.adoptRoutes(T.openRegister(null, { driven: true }), ROADS);
  journey(r1.state, true);
  r1.ships.pullIn(r1.state, 'cart-1', 6 * MIN, null);
  const again = T.openRegister(T.saveRegister(r1), { driven: true });
  yes('M10 the register keeps what is owed', again.ships.owedTo(again.state, A).length === 1);

  // ================================================================== W
  const r0 = T.adoptRoutes(T.openRegister(null, { driven: true }), ROADS);
  r0.ships.open(r0.state, 'cart-1', 'whiterun');
  const dir = server('world', T.saveRegister(r0));
  let w = start(dir);
  w.press(ACT.a, CRATE.whiterun);
  w.say(ACT.a, '/cart load cart-1 ' + encodeURIComponent('5ace4:Skyrim.esm') + ' 0 10 ' + ACT.b.toString(16));
  w.settle();
  w.say(ACT.a, '/cart drive cart-1 riften');
  yes('W0 Brynja drives the cart off with ten on it', !!w.disk().cargo.holds['cart-1'].sailing && w.disk().cargo.holds['cart-1'].lines['1'].aboard === 10);

  // Brynja leaves mid-road; Onund raids the cart where she left it.
  w.at(ACT.a, [20000, 0, 0]);
  w.who.online = [ACT.b, ACT.c];
  w.at(ACT.b, [20300, 0, 0]);
  w.say(ACT.b, '/cart raid ' + ACT.a.toString(16));
  w.say(ACT.b, '/cart take cart-1 1 3');
  yes('W1 somebody raids it where she left it', count(w.pack(ACT.b), IRON) === 3 && w.disk().cargo.holds['cart-1'].lines['1'].aboard === 7);

  // Kari, staff, brings it in while Brynja is away.
  w.say(ACT.c, '/cart bring cart-1');
  const h = w.disk().cargo.holds['cart-1'];
  yes('W2 staff bring the cart in at its stop, and what Brynja was not told of stays owed to her',
      h.sailing === null && h.port === 'riften' && Array.isArray(h.owed) && h.owed[0].driver.actor === ACT.a && h.owed[0].staff === true);
  yes('W3 she is told nothing while away', toldTo(w, 5001).length === 0);

  // The server restarts before she is back.
  const kept = JSON.parse(JSON.stringify(w.store));
  w = start(dir, kept);
  w.who.online = [ACT.a, ACT.b, ACT.c];
  const said = w.back(ACT.a);
  yes('W4 back in the world, after a restart, she is told what was taken and where the cart is (' + said + ')',
      typeof said === 'string' && /While you were away, somebody took 3 Iron Ingot from your cart/.test(said) &&
      /Staff brought the cart in at Riften stables/.test(said) && toldTo(w, 5001).length === 1 && toldTo(w, 5001)[0] === said);
  yes('W5 only once, and nothing is left owed', w.back(ACT.a) === '' && toldTo(w, 5001).length === 1 && !('owed' in w.disk().cargo.holds['cart-1']));
  yes('W6 nobody else is told', toldTo(w, 5002).length === 0 && toldTo(w, 5003).length === 0);

  // Staff bring in a raided cart while its driver is in the world but not yet told.
  w.at(ACT.a, [50010, 0, 0]);
  w.press(ACT.a, CRATE.riften);
  w.say(ACT.a, '/cart drive cart-1 whiterun');
  w.at(ACT.a, [30000, 0, 0]);
  w.who.online = [ACT.b, ACT.c];
  w.at(ACT.b, [30100, 0, 0]);
  w.say(ACT.b, '/cart raid ' + ACT.a.toString(16));
  w.say(ACT.b, '/cart take cart-1 1 2');
  w.who.online = [ACT.a, ACT.b, ACT.c];
  w.say(ACT.c, '/cart bring cart-1');
  const now = toldTo(w, 5001);
  yes('W7 a driver in the world when staff bring the cart in is told at once (' + now[now.length - 1] + ')',
      now.length === 2 && /2 Iron Ingot/.test(now[1]) && /Staff brought the cart in at Whiterun stables/.test(now[1]) && w.back(ACT.a) === '');

  // The driver pulls in herself before the pass that tells her has run.
  w.at(ACT.a, [10, 0, 0]);
  w.press(ACT.a, CRATE.whiterun);
  w.say(ACT.a, '/cart drive cart-1 riften');
  w.at(ACT.a, [50010, 0, 0]);
  w.who.online = [ACT.b, ACT.c];
  w.at(ACT.b, [50100, 0, 0]);
  w.say(ACT.b, '/cart raid ' + ACT.a.toString(16));
  w.say(ACT.b, '/cart take cart-1 1 1');
  w.who.online = [ACT.a, ACT.b, ACT.c];
  w.clock.now += 31 * MIN;
  w.press(ACT.a, CRATE.riften);
  w.say(ACT.a, '/cart pullin cart-1');
  const atStop = toldTo(w, 5001);
  yes('W8 a driver who pulls in before being told is told at the stop (' + atStop[atStop.length - 1] + ')',
      w.disk().cargo.holds['cart-1'].sailing === null && atStop.length === 3 && /1 Iron Ingot/.test(atStop[2]) &&
      /came in with you at Riften stables/.test(atStop[2]) && w.back(ACT.a) === '');
} catch (e) {
  fail++;
  console.log('FAIL  the harness itself threw: ' + String(e && e.stack ? e.stack : e).replace(/\n/g, '\n      '));
} finally {
  done();
}
