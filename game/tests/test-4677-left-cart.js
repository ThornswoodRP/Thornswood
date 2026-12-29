'use strict';
const stackMark = require('../../tests/fixtures/stack-mark');
const PACK_IDS = require('../../tests/fixtures/pack-ids-engine');
/*
  test-4677-left-cart.js

      node game/tests/test-4677-left-cart.js

  #4677. Patrick, 26 Oct 2026: a cart stays where its driver left it, anybody
  there can raid it until the driver comes back, and a shipment is lost only
  when people raid it.

  The cause: a cart on the road has no place of its own, only its driver, and
  the raid asked for the driver in the world beside the raider. So the
  moment a driver left the world, nobody could raid their cart, and leaving
  was a way past raiders. The engine keeps a character that leaves where it
  stood (ActorsMap::Erase drops only who is playing it), so the server still
  reads where the driver left the cart.

    M  the manifest: a journey keeps which takes its driver has been told
       of; a register saved before this reads with every earlier take told
    W  the carts block, started as the server starts it with a fake world:
       a driver leaves mid-road; the cart is listed for people near the spot
       and nobody else; a second person raids it there; the driver is told
       nothing while away and, back in the world, is told once what was
       taken; then drives on and pulls in at the far stop. A raid on a driver
       in the world is told at once and never again.
    P  the P panel lists a cart left near you with a Raid cart button
    S  a stranger to the driver reads Stranger for them, on Carts left on
       the road and in the raid window; a friend reads their name (#10861)

  Nothing leaves this machine. The scratch folder goes at the end.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const T = require('../trade-cargo.js');
const standInEngine = require('../../tests/stand-in-engine');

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

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-4677-'));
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

/* The carts block over a fake world, as tests/test-3158-trade-carts.js starts it. who.online is who is in the world. */
function start(dir) {
  const clock = { now: 1000000 };
  const who = { online: [ACT.a, ACT.b, ACT.c] };
  const store = {}, logged = [], told = [], attempts = [], replies = [];
  const accepted = new Set();
  // Whose name each knows (#7476): the friend system, as social.ts answers it.
  const friends = new Set();
  function put(id, k, v) { (store[id] = store[id] || {})[k] = JSON.parse(JSON.stringify(v)); }
  put(ACT.a, 'inventory', { entries: [{ baseId: IRON, count: 40, name: 'Iron Ingot' }, { baseId: GOLD, count: 100 }, { baseId: SALT, count: 40, name: 'Salt' }] });
  put(ACT.b, 'inventory', { entries: [] });
  put(ACT.c, 'inventory', { entries: [] });
  [ACT.a, ACT.b, ACT.c].forEach(function (id) {
    put(id, 'profileId', PID[id]); put(id, 'worldOrCellDesc', CELL); put(id, 'pos', [10, 0, 0]);
    put(id, 'appearance', { name: id === ACT.a ? 'Brynja' : id === ACT.b ? 'Onund' : 'Kari' });
  });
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
    __thornswoodIsStaff: function () { return false; },
    __thornswoodIsAdmin: function () { return false; },
    __thornswoodToProfile: function (pid, text) { told.push({ pid, text }); },
    __thornswoodSocial: {
      nameSeenBy: function (viewer, other) {
        if (viewer === other || friends.has(viewer + '>' + other)) { return store[other].appearance.name; }
        return 'Stranger';
      }
    },
    sayTargeted: async function (actor, text, notice) {
      const pid = PID[actor];
      const key = JSON.stringify([pid, notice.stream, notice.seq]);
      attempts.push(key);
      if (accepted.has(key)) return 'accepted';
      const reply = replies.length ? await replies.shift() : 'accepted';
      if (reply === 'accepted' || reply === 'lost_reply') {
        accepted.add(key);
        told.push({ pid, text });
      }
      return reply === 'lost_reply' ? 'unconfirmed' : reply;
    },
    mp: standInEngine({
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
    })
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
    tc: tc, store: store, clock: clock, who: who, told: told, attempts, replies,
    befriend: function (viewer, other) { friends.add(viewer + '>' + other); },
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

(async function run() {
try {
  // ================================================================== M
  const roads = T.checkRoutes(ROADS);
  const carts = T.createTradeCargo({ ports: ['whiterun', 'riften'], routes: roads.routes, driven: true });
  const cs = carts.empty();
  carts.open(cs, 'cart-1', 'whiterun');
  carts.load(cs, 'cart-1', { by: A, for: B, receipt: 'd1', entry: { baseId: IRON, count: 10 } });
  carts.depart(cs, 'cart-1', 'riften', 0, 30 * MIN, A);
  yes('M1 a journey starts with every take before it told', cs.holds['cart-1'].sailing.told === cs.seq);
  const o1 = carts.begin(cs, 'cart-1', 1, 3, 'taken', B, 5 * MIN);
  carts.finish(cs, 'cart-1', o1.out, 'c1');
  const untold = typeof carts.untold === 'function' ? carts.untold(cs, 'cart-1') : null;
  yes('M2 a take on the road is not yet told', Array.isArray(untold) && untold.length === 1 && untold[0].count === 3 && untold[0].entry.baseId === IRON);
  if (typeof carts.told === 'function') { carts.told(cs, 'cart-1', untold[0].seq); }
  yes('M3 once told, it is told', typeof carts.untold === 'function' && carts.untold(cs, 'cart-1').length === 0);
  const older = JSON.parse(JSON.stringify(cs));
  delete older.holds['cart-1'].sailing.told;
  let readOld = null;
  try { readOld = T.openRegister(JSON.stringify({ v: 1, routes: ROADS, cargo: older }), { driven: true }); } catch (e) { readOld = null; }
  yes('M4 a register saved before #4677 reads, every earlier take told (a raid then needed the driver in the world, who was told at once)',
      !!readOld && readOld.state.holds['cart-1'].sailing.told === readOld.state.seq && readOld.ships.untold(readOld.state, 'cart-1').length === 0);
  const badTold = JSON.parse(JSON.stringify(cs));
  badTold.holds['cart-1'].sailing.told = cs.seq + 5;
  let refused = '';
  try { carts.audit(badTold); } catch (e) { refused = String(e.message); }
  yes('M5 a journey told of takes that are not there does not verify (' + refused + ')', /voyage cannot be verified/.test(refused));

  // ================================================================== W
  const r0 = T.adoptRoutes(T.openRegister(null, { driven: true }), ROADS);
  r0.ships.open(r0.state, 'cart-1', 'whiterun');
  const w = start(server('world', T.saveRegister(r0)));
  w.press(ACT.a, CRATE.whiterun);
  w.say(ACT.a, '/cart load cart-1 ' + encodeURIComponent('5ace4:Skyrim.esm') + ' ' + stackMark({ baseId: 0x5ace4, name: 'Iron Ingot' }) + ' 10 ' + ACT.b.toString(16));
  w.settle();
  w.say(ACT.a, '/cart drive cart-1 riften');
  yes('W0 Brynja drives the cart off with ten on it', !!w.disk().cargo.holds['cart-1'].sailing && w.disk().cargo.holds['cart-1'].lines['1'].aboard === 10);

  // Brynja leaves the world mid-road. Her character stays where she stood.
  w.at(ACT.a, [20000, 0, 0]);
  w.who.online = [ACT.b, ACT.c];
  w.at(ACT.b, [20300, 0, 0]);
  w.at(ACT.c, [40000, 0, 0]);
  const nearB = w.near(ACT.b);
  yes('W1 the cart stays where its driver left it: listed for somebody at that spot',
      Array.isArray(nearB) && nearB.length === 1 && nearB[0].id === ACT.a.toString(16));
  yes('S1 Onund does not know Brynja: Carts left on the road says Stranger, not her name (' + (nearB && nearB[0] && nearB[0].name) + ')',
      Array.isArray(nearB) && nearB.length === 1 && nearB[0].name === 'Stranger');
  yes('W2 and for nobody away from it', Array.isArray(w.near(ACT.c)) && w.near(ACT.c).length === 0);
  w.say(ACT.b, '/cart raid ' + ACT.a.toString(16));
  const rv = w.view(ACT.b);
  yes('W3 somebody there opens it with Raid cart, its driver gone', !!rv && rv.open === true && rv.mode === 'raid' && rv.cart === 'cart-1' && rv.lines[0].count === 10);
  yes('S2 and the raid window calls the driver Stranger too (' + (rv && rv.driver) + ')', !!rv && rv.driver === 'Stranger');
  w.say(ACT.b, '/cart take cart-1 1 3');
  yes('W4 and takes from it: three into their pack, written as taken', count(w.pack(ACT.b), IRON) === 3 &&
      w.disk().cargo.holds['cart-1'].lines['1'].aboard === 7 && w.disk().cargo.holds['cart-1'].outs[0].how === 'taken');
  w.befriend(ACT.b, ACT.a);
  const nearFriend = w.near(ACT.b);
  w.say(ACT.b, '/cart raid ' + ACT.a.toString(16));
  yes('S3 once Onund is Brynja\'s friend, both name her', Array.isArray(nearFriend) && nearFriend[0] && nearFriend[0].name === 'Brynja' &&
      !!w.view(ACT.b) && w.view(ACT.b).driver === 'Brynja');
  yes('W5 nobody raids it from afar', /Get closer/.test(w.say(ACT.c, '/cart raid ' + ACT.a.toString(16))));
  yes('W6 the driver is told nothing while away', toldTo(w, 5001).length === 0);
  yes('W7 nor is anybody else told it is theirs to drive', w.back(ACT.b) === '' && toldTo(w, 5002).length === 0);

  // Brynja comes back.
  w.who.online = [ACT.a, ACT.b, ACT.c];
  const cursor = () => w.disk().cargo.holds['cart-1'].sailing.told;
  const before = cursor();
  let finishFirst;
  w.replies.push(new Promise(resolve => { finishFirst = resolve; }), 'lost_reply');
  const first = w.back(ACT.a);
  await w.back(ACT.a);
  yes('W7a an outstanding handoff does not start a second send', w.attempts.length === 1 && cursor() === before);
  finishFirst('send_failed');
  await first;
  yes('W7b a failed socket write leaves the cursor pending', w.attempts.length === 1 && cursor() === before && toldTo(w, 5001).length === 0);
  await w.back(ACT.a);
  yes('W7c a lost confirmation leaves the cursor pending', w.attempts.length === 2 && cursor() === before && toldTo(w, 5001).length === 1);
  const said = await w.back(ACT.a);
  yes('W7d the same notice confirms without another line', w.attempts.length === 3 && new Set(w.attempts).size === 1 && cursor() > before);
  yes('W8 back in the world, the driver is told what was taken, and that they can drive on (' + said + ')',
      typeof said === 'string' && /While you were away/.test(said) && /3 Iron Ingot/.test(said) && /Riften stables/.test(said) &&
      toldTo(w, 5001).length === 1 && toldTo(w, 5001)[0] === said);
  yes('W9 and only once', (await w.back(ACT.a)) === '' && toldTo(w, 5001).length === 1);
  yes('W10 once back, the cart is with its driver again and not listed as left', Array.isArray(w.near(ACT.b)) && w.near(ACT.b).length === 0);
  w.say(ACT.c, '/cart raid ' + ACT.a.toString(16));
  w.at(ACT.c, [20200, 0, 0]);
  w.say(ACT.c, '/cart raid ' + ACT.a.toString(16));
  w.say(ACT.c, '/cart take cart-1 1 1');
  await new Promise(resolve => setImmediate(resolve));
  yes('W11 a raid on a driver in the world is told at once', toldTo(w, 5001).length === 2 && /^Somebody takes 1 /.test(toldTo(w, 5001)[1]));
  yes('W12 and not told again', (await w.back(ACT.a)) === '' && toldTo(w, 5001).length === 2);
  // Dock while a live raid notice is still in flight, then lose its reply.
  let finishDock;
  w.replies.push(new Promise(resolve => { finishDock = resolve; }));
  w.say(ACT.c, '/cart take cart-1 1 1');
  const dockNotice = w.attempts.at(-1);
  w.clock.now = 1000000 + 30 * MIN;
  w.at(ACT.a, [50010, 0, 0]);
  w.press(ACT.a, CRATE.riften);
  w.say(ACT.a, '/cart pullin cart-1');
  yes('W13 the driver drives on and brings the cart in at the far stop with what is left', w.disk().cargo.holds['cart-1'].sailing === null &&
      w.disk().cargo.holds['cart-1'].port === 'riften' && w.disk().cargo.holds['cart-1'].lines['1'].aboard === 5);
  finishDock('lost_reply');
  await new Promise(resolve => setImmediate(resolve));
  const savedDock = T.openRegister(JSON.stringify(w.disk()), { driven: true });
  yes('W14 the docked register still names the pending notice after a lost reply',
      typeof savedDock.ships.raidNotice === 'function' && !!savedDock.ships.raidNotice(savedDock.state, 'cart-1', A));
  await w.back(ACT.b);
  yes('W15 the docked notice stays private', w.attempts.at(-1) === dockNotice && toldTo(w, 5002).length === 0);
  const attemptsAtDock = w.attempts.length;
  await w.back(ACT.a);
  await w.back(ACT.a);
  yes('W16 the docked notice confirms under its original key without another line',
      w.attempts.length === attemptsAtDock + 1 && w.attempts.at(-1) === dockNotice && toldTo(w, 5001).length === 3);

  // ================================================================== P
  const social = fs.readFileSync(path.join(REPO, 'game', 'gamemode', 'social.ts'), 'utf8');
  const party = fs.readFileSync(path.join(REPO, 'game', 'ui', 'thornswood-party.js'), 'utf8');
  yes('P1 the P panel is handed the carts left near you', /leftCarts:\s*\(function \(\) \{[\s\S]{0,300}cartsNear\.leftNear\(actorId\)/.test(social));
  yes('P2 and the driver is told on the pass that finds them back', /cartsBack\.back\(all\[[a-z]+\], profileOf\(all\[[a-z]+\]\)\)/.test(social));
  yes('P3 the panel shows each with a Raid cart button, never a typed word',
      /data\.leftCarts/.test(party) && /data-do="raid" data-who="' \+ esc\(lc\.id\) \+ '">Raid Cart<\/button>/.test(party));
} catch (e) {
  fail++;
  console.log('FAIL  the harness itself threw: ' + String(e && e.stack ? e.stack : e).replace(/\n/g, '\n      '));
} finally {
  done();
}
})();
