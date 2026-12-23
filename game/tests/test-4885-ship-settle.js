'use strict';
/*
  test-4885-ship-settle.js

      node game/tests/test-4885-ship-settle.js

  #4885. A piece collected or taken from a ship is marked as being handed
  out before it goes into a pack, and finished after. A server stop or a
  failed write between the two leaves it waiting, a ship with one waiting
  cannot sail or move, and trade-cargo's finish and undo were called by
  nothing staff could reach: the only way out was an edit of the register by
  hand. Decided: staff settle it from the ports and routes panel, after
  looking in the person's pack.

    L  the panel's word (/ship settle <ship> <piece> have|back) and the staff
       view's list of what is waiting, oldest first, with whom it was for
    W  the ships block with a fake world and a register a stop left with
       two pieces waiting: only staff, only proven; have finishes one under
       a staff receipt, back puts the other aboard; a piece already settled
       or never there is refused; the ship then sails
    V  the panel has the two buttons, and the staff pages name the word

  Writes only in a scratch folder, removed at the end.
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

const IRON = 0x5ace4;
const CELL = '3c:Skyrim.esm';
const ROUTES = {
  v: 1,
  ports: [
    { key: 'solitude', name: 'Solitude docks', hold: 'solitude', world: CELL, pos: [0, 0, 0], crate: '1a001:Skyrim.esm' },
    { key: 'windhelm', name: 'Windhelm docks', hold: 'windhelm', world: CELL, pos: [5000, 0, 0], crate: '1a002:Skyrim.esm' }
  ],
  routes: [
    { from: 'solitude', to: 'windhelm', minutes: 90, crew: [] },
    { from: 'windhelm', to: 'solitude', minutes: 120 }
  ]
};
const PA = { actor: 0xff000a01, profile: 5001 }, PB = { actor: 0xff000a02, profile: 5002 };
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-4885-'));

try {
  // ================================================================== L
  yes('L1 the word is read: ship, piece, have or back',
      JSON.stringify(D.parse(['/ship', 'settle', 'ship-1', '4', 'have'])) === '{"verb":"settle","hold":"ship-1","out":4,"how":"have"}' &&
      D.parse(['/ship', 'settle', 'ship-1', '4', 'back']).how === 'back');
  yes('L2 and anything else is not', !!D.parse(['/ship', 'settle', 'ship-1', '4', 'maybe']).why &&
      !!D.parse(['/ship', 'settle', 'ship-1', 'x', 'have']).why && !!D.parse(['/ship', 'settle', 'ship-1']).why);

  // A register a stop left behind: ship-1 docked at solitude, two pieces
  // begun and never finished, one finished.
  const rw = T.adoptRoutes(T.openRegister(null), ROUTES);
  rw.ships.open(rw.state, 'ship-1', 'solitude');
  rw.ships.load(rw.state, 'ship-1', { by: PA, for: PB, receipt: 'w1', entry: { baseId: IRON, count: 5 } });
  const done = rw.ships.begin(rw.state, 'ship-1', 1, 1, 'taken', PB, 100);
  rw.ships.finish(rw.state, 'ship-1', done.out, 'credit:old:1');
  const p1 = rw.ships.begin(rw.state, 'ship-1', 1, 2, 'taken', PB, 200);
  const p2 = rw.ships.begin(rw.state, 'ship-1', 1, 1, 'taken', PA, 300);
  const sv = D.staffView(T, rw, null, null, { nameOf: function (p) { return p.actor === PB.actor ? 'Brynja' : 'Arn'; }, itemName: function () { return 'Iron Ore'; } });
  yes('L3 the staff view lists the two pieces waiting, oldest first, with whom they were for (' + JSON.stringify(sv.waiting) + ')',
      Array.isArray(sv.waiting) && sv.waiting.length === 2 &&
      sv.waiting[0].out === p1.out && sv.waiting[0].count === 2 && sv.waiting[0].to === 'Brynja' && sv.waiting[0].item === 'Iron Ore' &&
      sv.waiting[1].out === p2.out && sv.waiting[1].to === 'Arn' && sv.waiting[0].hold === 'ship-1');

  // ================================================================== W
  const gm = fs.readFileSync(path.join(REPO, 'game', 'gamemode.js'), 'utf8').split(String.fromCharCode(13)).join('');
  const blockSrc = gm.slice(gm.indexOf('// ==== thornswood trade ships ===='), gm.indexOf('// ==== end thornswood trade ships ===='));
  const ACT = { a: 0xff000a01, staff: 0xff000a05 };
  const PID = {}; PID[ACT.a] = 5001; PID[ACT.staff] = 5005;
  const dir = path.join(scratch, 'world');
  fs.mkdirSync(path.join(dir, 'private'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'server-settings.json'), JSON.stringify({ privDir: 'private' }));
  fs.writeFileSync(path.join(dir, 'private', 'trade-cargo.json'), T.saveRegister(rw));
  const store = {};
  function put(id, k, v) { (store[id] = store[id] || {})[k] = JSON.parse(JSON.stringify(v)); }
  [ACT.a, ACT.staff].forEach(function (id) {
    put(id, 'inventory', { entries: [] });
    put(id, 'profileId', PID[id]); put(id, 'worldOrCellDesc', CELL); put(id, 'pos', [10, 0, 0]);
    put(id, 'appearance', { name: id === ACT.a ? 'Brynja' : 'Staff' });
  });
  const logs = [];
  const box = {
    console: { log: function () { logs.push(Array.prototype.join.call(arguments, ' ')); } },
    require: require, Buffer: Buffer, JSON: JSON, Math: Math,
    Date: { now: function () { return 5000; } },
    setTimeout: function () { return {}; }, setInterval: function () { return 1; }, clearInterval: function () { }, clearTimeout: function () { },
    log: function () { logs.push(Array.prototype.join.call(arguments, ' ')); },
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
  function say(actor, line, cmd) { process.chdir(dir); try { return ts.command(line.split(' '), actor, PID[actor], cmd); } finally { process.chdir(back); } }
  function view() { return (store[ACT.staff] || {}).thornswoodShipView || {}; }
  function disk() { return JSON.parse(fs.readFileSync(path.join(dir, 'private', 'trade-cargo.json'), 'utf8')).cargo.holds['ship-1']; }
  function outOf(seq) { return disk().outs.filter(function (o) { return o.seq === seq; })[0]; }
  const PROVEN = { proven: true };

  yes('W0 the start says how many pieces are waiting (2 and 1) and where staff settle them',
      logs.some(function (l) { return /3 piece\(s\) were being handed out/.test(l) && /Being handed out on the ports and routes panel/.test(l); }));
  say(ACT.staff, '/ship staff', PROVEN);
  yes('W1 the staff panel lists both pieces', (view().waiting || []).length === 2);

  yes('W2 only staff settle a piece', /Only staff/.test(say(ACT.a, '/ship settle ship-1 ' + p1.out + ' have', PROVEN)) && outOf(p1.out).receipt === null);
  const unp = 'Staff commands need the chat to have proved who you are.';
  box.__thornswoodStaff = { unproven: function (cmd) { return (!cmd || !cmd.proven) ? unp : ''; } };
  yes('W3 and only proven', say(ACT.staff, '/ship settle ship-1 ' + p1.out + ' have', { proven: false }) === unp && outOf(p1.out).receipt === null);

  const aboard = disk().lines['1'].aboard;
  say(ACT.staff, '/ship settle ship-1 ' + p1.out + ' have', PROVEN);
  const f = outOf(p1.out);
  yes('W4 They have it finishes the piece under a staff receipt, written, nothing put back (' + view().note + ')',
      !!f && /^staff:/.test(String(f.receipt)) && disk().lines['1'].aboard === aboard && /they have it/.test(view().note || ''));
  say(ACT.staff, '/ship settle ship-1 ' + p2.out + ' back', PROVEN);
  yes('W5 Put it back aboard takes the piece off and puts its count back on the line (' + view().note + ')',
      !outOf(p2.out) && disk().lines['1'].aboard === aboard + 1 && /back aboard ship-1/.test(view().note || ''));
  say(ACT.staff, '/ship settle ship-1 ' + p1.out + ' back', PROVEN);
  yes('W6 a piece already settled is refused, and stays as it was (' + view().note + ')',
      /Nothing is waiting/.test(view().note || '') && /^staff:/.test(String(outOf(p1.out).receipt)));
  say(ACT.staff, '/ship settle ship-9 1 have', PROVEN);
  yes('W7 a ship that is not there is refused (' + view().note + ')', /There is no ship ship-9/.test(view().note || ''));
  yes('W8 the staff log names each settle', logs.some(function (l) { return /staff settled piece/.test(l) && /as received/.test(l); }) &&
      logs.some(function (l) { return /staff settled piece/.test(l) && /back aboard/.test(l); }));
  yes('W9 and the panel lists nothing waiting now', (view().waiting || []).length === 0);
  const after = T.openRegister(fs.readFileSync(path.join(dir, 'private', 'trade-cargo.json'), 'utf8'));
  let sailed = '';
  try { after.ships.depart(after.state, 'ship-1', 'windhelm', 6000, 7000); sailed = 'yes'; } catch (e) { sailed = String(e && e.message); }
  yes('W10 the register still adds up, and the ship can sail again (' + sailed + ')', sailed === 'yes');

  // ================================================================== V
  const ui = fs.readFileSync(path.join(REPO, 'game', 'ui', 'thornswood-ship.js'), 'utf8');
  yes('V1 the panel has They have it and Put it back aboard, each sending /ship settle with its piece',
      /button\('They have it', '', 'data-act="settle" data-how="have"/.test(ui) && /button\('Put it back aboard', '', 'data-act="settle" data-how="back"/.test(ui) &&
      /'settle ' \+ h \+ ' ' \+ el\.getAttribute\('data-out'\)/.test(ui));
  const cmds = fs.readFileSync(path.join(REPO, 'docs', 'guide', 'staff-commands.md'), 'utf8');
  const list = fs.readFileSync(path.join(REPO, 'docs', 'systems', 'commands.md'), 'utf8');
  yes('V2 the staff commands page and the commands table name it',
      /`\/ship settle <ship> <piece> have\\\|back`/.test(cmds) && /They have it or Put it back aboard/.test(cmds) && /`move`, `settle`/.test(list));
} catch (e) {
  yes('the harness ran to the end: ' + (e && e.stack || e), false);
}
try { fs.rmSync(scratch, { recursive: true, force: true }); } catch (e) { }
console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
