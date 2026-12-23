'use strict';
/*
  test-4686-ship-move.js

      node game/tests/test-4686-ship-move.js

  #4686. A confirm that removes a port is refused while a ship is docked
  there or sailing to it, and staff had no way to move a ship: /ship had
  draft, confirm and add, and trade-cargo's amend (a voyage under way sent
  elsewhere) was never called. An empty ship cannot sail, so a port that
  ever had a ship stayed on the list until somebody loaded it and sailed.

    C  the manifest: move puts a docked ship at another port on the list,
       aboard untouched; a ship at sea is not moved but sent (W); each
       refusal says why
    P  proposeRoutes counts a route as stranded only when this edit removes
       it, so a ship staff sent along a route that is not on the list does
       not block every confirm until it lands
    W  the trade ships block with a fake world: a port with a ship docked at
       it, and one with a ship bound for it, are each removed after staff
       move the ship from the panel; only staff, and only proven, move one
    V  staff see every ship, where it is or where it is bound, and the panel
       has a Move button that sends the word

  Nothing leaves this machine. The scratch folder goes at the end.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const T = require('../../game/trade-cargo.js');
const D = require('../../game/trade-ship-dock.js');
const standInEngine = require('../../tests/stand-in-engine');

const REPO = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function throws(what, fn, re) {
  let msg = null;
  try { fn(); } catch (e) { msg = String(e && e.message); }
  yes(what + (msg ? ' (' + msg + ')' : ''), msg !== null && (!re || re.test(msg)));
}

const IRON = 0x5ace4;
const CELL = '3c:Skyrim.esm';
const ROUTES = {
  v: 1,
  ports: [
    { key: 'solitude', name: 'Solitude docks', hold: 'solitude', world: CELL, pos: [0, 0, 0], crate: '1a001:Skyrim.esm' },
    { key: 'windhelm', name: 'Windhelm docks', hold: 'windhelm', world: CELL, pos: [5000, 0, 0], crate: '1a002:Skyrim.esm' },
    { key: 'dawnstar', name: 'Dawnstar quay', hold: 'dawnstar', world: CELL, pos: [9000, 0, 0], crate: '1a003:Skyrim.esm' }
  ],
  routes: [
    { from: 'solitude', to: 'windhelm', minutes: 90, crew: [] },
    { from: 'windhelm', to: 'solitude', minutes: 120 },
    { from: 'windhelm', to: 'dawnstar', minutes: 45 }
  ]
};
const PA = { actor: 0xff000a01, profile: 5001 }, PB = { actor: 0xff000a02, profile: 5002 };
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-4686-'));

try {
  // ================================================================== C
  const r = T.adoptRoutes(T.openRegister(null), ROUTES);
  const ships = r.ships;
  yes('C0 the manifest has a move', typeof ships.move === 'function');
  if (typeof ships.move === 'function') {
    ships.open(r.state, 'ship-1', 'solitude');
    ships.load(r.state, 'ship-1', { by: PA, for: PB, receipt: 'x1', entry: { baseId: IRON, count: 5 } });
    const before = JSON.stringify(r.state.holds['ship-1'].lines);
    ships.move(r.state, 'ship-1', 'windhelm');
    yes('C1 a docked ship moves to another port on the list, with what is aboard as it was',
        r.state.holds['ship-1'].port === 'windhelm' && JSON.stringify(r.state.holds['ship-1'].lines) === before);
    throws('C2 not to the port it is at', function () { ships.move(r.state, 'ship-1', 'windhelm'); }, /already at/);
    throws('C3 not to a port that is not on the list', function () { ships.move(r.state, 'ship-1', 'riften'); }, /No port riften/);
    throws('C4 not a ship that is not there', function () { ships.move(r.state, 'ship-9', 'solitude'); }, /No hold ship-9/);
    ships.depart(r.state, 'ship-1', 'solitude', 10, 20);
    throws('C5 a ship at sea is not moved, it is sent elsewhere', function () { ships.move(r.state, 'ship-1', 'dawnstar'); }, /at sea/);
    ships.arrive(r.state, 20);
    const b = ships.begin(r.state, 'ship-1', 1, 1, 'taken', PB, 30);
    throws('C6 not while something is being handed out of it', function () { ships.move(r.state, 'ship-1', 'dawnstar'); }, /handed out/);
    ships.undo(r.state, 'ship-1', b.out);
    ships.move(r.state, 'ship-1', 'dawnstar');
    yes('C7 and once nothing is being handed out it moves', r.state.holds['ship-1'].port === 'dawnstar');
    const carts = T.openRegister(null, { driven: true });
    throws('C8 a cart is brought in, never moved', function () { carts.ships.move(carts.state, 'cart-1', 'solitude'); }, /brought in/);
  }

  // ================================================================== P
  const rp = T.adoptRoutes(T.openRegister(null), ROUTES);
  rp.ships.open(rp.state, 'ship-1', 'solitude');
  rp.ships.load(rp.state, 'ship-1', { by: PA, for: PB, receipt: 'p1', entry: { baseId: IRON, count: 1 } });
  rp.ships.depart(rp.state, 'ship-1', 'windhelm', 10, 20);
  rp.ships.amend(rp.state, 'ship-1', { to: 'dawnstar' });
  const days = JSON.parse(JSON.stringify(ROUTES)); days.uncollectedDays = 3;
  const pr = T.proposeRoutes(ROUTES, days, rp.state);
  yes('P1 a ship staff sent along a route the list does not have (solitude to dawnstar) strands nothing an edit leaves alone (' + pr.strands.join(' ') + ')',
      pr.strands.length === 0);
  const noSol = JSON.parse(JSON.stringify(ROUTES));
  noSol.ports = noSol.ports.filter(function (p) { return p.key !== 'dawnstar'; });
  noSol.routes = noSol.routes.filter(function (x) { return x.from !== 'dawnstar' && x.to !== 'dawnstar'; });
  yes('P2 but removing the port it is bound for still strands it', T.proposeRoutes(ROUTES, noSol, rp.state).strands.length === 1);
  const rq = T.adoptRoutes(T.openRegister(null), ROUTES);
  rq.ships.open(rq.state, 'ship-1', 'windhelm');
  rq.ships.load(rq.state, 'ship-1', { by: PA, for: PB, receipt: 'q1', entry: { baseId: IRON, count: 1 } });
  rq.ships.depart(rq.state, 'ship-1', 'dawnstar', 10, 20);
  const noRoute = JSON.parse(JSON.stringify(ROUTES));
  noRoute.routes = noRoute.routes.filter(function (x) { return !(x.from === 'windhelm' && x.to === 'dawnstar'); });
  yes('P3 and removing the route it is sailing still strands it', T.proposeRoutes(ROUTES, noRoute, rq.state).strands.length === 1);

  // ================================================================== W
  const gm = fs.readFileSync(path.join(REPO, 'game', 'gamemode.js'), 'utf8').split(String.fromCharCode(13)).join('');
  const blockSrc = gm.slice(gm.indexOf('// ==== thornswood trade ships ===='), gm.indexOf('// ==== end thornswood trade ships ===='));
  const ACT = { a: 0xff000a01, staff: 0xff000a05 };
  const PID = {}; PID[ACT.a] = 5001; PID[ACT.staff] = 5005;

  function start(dir, clock) {
    const store = {}, timers = [];
    function put(id, k, v) { (store[id] = store[id] || {})[k] = JSON.parse(JSON.stringify(v)); }
    [ACT.a, ACT.staff].forEach(function (id) {
      put(id, 'inventory', { entries: [] });
      put(id, 'profileId', PID[id]); put(id, 'worldOrCellDesc', CELL); put(id, 'pos', [10, 0, 0]);
      put(id, 'appearance', { name: id === ACT.a ? 'Brynja' : 'Staff' });
    });
    const box = {
      console: { log: function () { } },
      require: require, Buffer: Buffer, JSON: JSON, Math: Math,
      Date: { now: function () { return clock.now; } },
      setTimeout: function (fn, ms) { const t = { fn: fn, ms: ms, live: true }; timers.push(t); return t; },
      setInterval: function () { return 1; }, clearInterval: function () { },
      clearTimeout: function (t) { if (t) { t.live = false; } },
      log: function () { },
      kindIsContainer: function (desc) { return desc === 'container'; },
      __thornswoodIsStaff: function (pid) { return pid === 5005; },
      __thornswoodIsAdmin: function () { return false; },
      __thornswoodIsCompany: function () { return false; },
      mp: standInEngine({
        ...require('../../tests/fixtures/pack-ids-engine'),
        getServerSettings: function () { return { privDir: 'private', thornswoodTradeShips: true }; },
        get: function (id, k) {
          if (k === 'onlinePlayers') { return [ACT.a, ACT.staff]; }
          const v = (store[id] || {})[k];
          return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
        },
        set: function (id, k, v) { put(id, k, v); },
        getDescFromId: function (id) { return (id >>> 0).toString(16) + ':Skyrim.esm'; },
        getIdFromDesc: function (d) { return parseInt(String(d).split(':')[0], 16); },
        makeProperty: function () { }
      })
    };
    box.mp = require('../../tests/fixtures/pack-first').receipts(box.mp);
    box.__thornswoodMerchantTrade = { withQuestInventoryMutation: box.mp.admitPackDebit };
    box.globalThis = box;
    vm.createContext(box);
    const back = process.cwd();
    process.chdir(dir);
    try { vm.runInContext(require('../../tests/fixtures/ordinary-quest-items') + require('../../tests/fixtures/form-desc-helpers') + blockSrc, box, { filename: 'gamemode.js (trade ships)' }); } finally { process.chdir(back); }
    const ts = box.__thornswoodTradeShips;
    return {
      box: box, ts: ts,
      say: function (actor, line, cmd) { process.chdir(dir); try { return ts.command(line.split(' '), actor, PID[actor], cmd); } finally { process.chdir(back); } },
      view: function (actor) { return (store[actor] || {}).thornswoodShipView; },
      disk: function () { return JSON.parse(fs.readFileSync(path.join(dir, 'private', 'trade-cargo.json'), 'utf8')); }
    };
  }
  function server(name, register) {
    const dir = path.join(scratch, name);
    fs.mkdirSync(path.join(dir, 'private'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'server-settings.json'), JSON.stringify({ privDir: 'private' }));
    fs.writeFileSync(path.join(dir, 'private', 'trade-cargo.json'), register);
    return dir;
  }

  // ship-1 empty, docked at solitude; ship-2 carrying, sailing windhelm to solitude.
  const rw = T.adoptRoutes(T.openRegister(null), ROUTES);
  rw.ships.open(rw.state, 'ship-1', 'solitude');
  rw.ships.open(rw.state, 'ship-2', 'windhelm');
  rw.ships.load(rw.state, 'ship-2', { by: PA, for: PB, receipt: 'w1', entry: { baseId: IRON, count: 3 } });
  rw.ships.depart(rw.state, 'ship-2', 'solitude', 1000, 1000 + 60 * 60000);
  const w = start(server('world', T.saveRegister(rw)), { now: 2000 });
  const PROVEN = { proven: true };

  w.say(ACT.staff, '/ship staff', PROVEN);
  w.say(ACT.staff, '/ship draft unport solitude', PROVEN);
  const sv = w.view(ACT.staff);
  w.say(ACT.staff, '/ship confirm ' + sv.base + ' Test reason', PROVEN);
  yes('W1 a confirm removing a port with a ship at it and one bound for it is refused (' + sv.strands.length + ' stranded)',
      sv.strands.length === 2 && !sv.canConfirm && w.disk().routes.ports.length === 3);

  yes('W2 only staff move a ship', /Only staff/.test(w.say(ACT.a, '/ship move ship-1 windhelm', PROVEN)) && w.disk().cargo.holds['ship-1'].port === 'solitude');
  const unp = 'Staff commands need the chat to have proved who you are.';
  w.box.__thornswoodStaff = { unproven: function (cmd) { return (!cmd || !cmd.proven) ? unp : ''; } };
  yes('W3 and only proven', w.say(ACT.staff, '/ship move ship-1 windhelm', { proven: false }) === unp && w.disk().cargo.holds['ship-1'].port === 'solitude');

  w.say(ACT.staff, '/ship move ship-1 windhelm', PROVEN);
  yes('W4 staff move the docked ship from the panel: at Windhelm, written (' + w.view(ACT.staff).note + ')',
      w.disk().cargo.holds['ship-1'].port === 'windhelm' && /Windhelm docks/.test(w.view(ACT.staff).note));
  w.say(ACT.staff, '/ship move ship-2 dawnstar', PROVEN);
  const s2 = w.disk().cargo.holds['ship-2'];
  yes('W5 and send the ship at sea to Dawnstar: same cargo, same time to arrive (' + w.view(ACT.staff).note + ')',
      !!s2.sailing && s2.sailing.to === 'dawnstar' && s2.sailing.arriveAt === 1000 + 60 * 60000 && s2.lines['1'].aboard === 3 &&
      /Dawnstar quay/.test(w.view(ACT.staff).note));
  w.say(ACT.staff, '/ship move ship-2 windhelm', PROVEN);
  yes('W6 not back to the port it sailed from (' + w.view(ACT.staff).note + ')', /No voyage from windhelm to windhelm/.test(w.view(ACT.staff).note) &&
      w.disk().cargo.holds['ship-2'].sailing.to === 'dawnstar');

  w.say(ACT.staff, '/ship draft unport solitude', PROVEN);
  const sv2 = w.view(ACT.staff);
  w.say(ACT.staff, '/ship confirm ' + sv2.base + ' Test reason', PROVEN);
  yes('W7 now the port is removed, with both ships kept (' + sv2.strands.join(' ') + ')',
      sv2.strands.length === 0 && w.disk().routes.ports.map(function (p) { return p.key; }).join() === 'windhelm,dawnstar' &&
      w.disk().cargo.holds['ship-1'].port === 'windhelm' && w.disk().cargo.holds['ship-2'].sailing.to === 'dawnstar');

  // ================================================================== V
  w.say(ACT.staff, '/ship staff', PROVEN);
  const vs = w.view(ACT.staff).ships || [];
  yes('V1 staff see every ship and where it is or is bound (' + JSON.stringify(vs) + ')',
      vs.length === 2 && vs[0].id === 'ship-1' && vs[0].at === 'Windhelm docks' && !vs[0].to &&
      vs[1].id === 'ship-2' && vs[1].to === 'Dawnstar quay');
  yes('V2 the word is the panel\'s, never typed', JSON.stringify(D.parse(['/ship', 'move', 'ship-1', 'dawnstar'])) === '{"verb":"move","hold":"ship-1","to":"dawnstar"}' &&
      !!D.parse(['/ship', 'move', 'ship-1']).why);
  const ui = fs.readFileSync(path.join(REPO, 'game', 'ui', 'thornswood-ship.js'), 'utf8');
  yes('V3 the staff panel has a Move button per ship that sends /ship move with the port chosen',
      /data-act="move"/.test(ui) && /'move ' \+ h \+ ' ' \+/.test(ui));
  const cmds = fs.readFileSync(path.join(REPO, 'docs', 'guide', 'staff-commands.md'), 'utf8');
  yes('V4 the staff commands page names it', /`\/ship move <ship> <port>`/.test(cmds));
} catch (e) {
  yes('the harness ran to the end: ' + (e && e.stack || e), false);
}
try { fs.rmSync(scratch, { recursive: true, force: true }); } catch (e) { }
console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
