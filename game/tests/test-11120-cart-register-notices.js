'use strict';
const PACK_IDS = require('../../tests/fixtures/pack-ids-engine');
/*
  test-11120-cart-register-notices.js

      node game/tests/test-11120-cart-register-notices.js

  #11120. Voice keeps the newest raid notice each character was told, by
  profile and stream, and answers accepted without saying any number at or
  below it (#8797). The carts named the stream by the cart alone and numbered
  it by the register's own count, so after a wipe, or with an older register
  put back, a new take had a number voice had already been told: it was marked
  told and never said.

  The real carts block runs here over a fake world, and what it hands over
  goes through voice's own notice code, cut out of voice/voice-server.js, with
  its record on disk. A start is a new server run; voice's record stays.

    1  the takes of one register, each told once
    2  a wipe: a new register, its first take told
    3  an older register put back: a take since is told, the ones before
       it was kept are not told again
    4  a restart with the same register, the answer to a notice lost before
       it: not said again
    5  a notice still waiting from before this change, already said or not:
       neither lost nor said twice
    6  a gamemode reload: the next take is told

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

const IRON = 0x5ace4;
const CELL = '3c:Skyrim.esm';
const MIN = 60000;
const ROADS = {
  v: 1,
  ports: [
    { key: 'whiterun', name: 'Whiterun stables', hold: 'whiterun', world: CELL, pos: [0, 0, 0], crate: '1a001:Skyrim.esm' },
    { key: 'riften', name: 'Riften stables', hold: 'riften', world: CELL, pos: [50000, 0, 0], crate: '1a002:Skyrim.esm' }
  ],
  routes: [{ from: 'whiterun', to: 'riften', minutes: 30 }, { from: 'riften', to: 'whiterun', minutes: 30 }]
};
const DRIVER = { actor: 0xff000a01, profile: 5001 }, RAIDER = { actor: 0xff000a02, profile: 5002 };
const PID = { [DRIVER.actor]: DRIVER.profile, [RAIDER.actor]: RAIDER.profile };

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-11120-'));
const lf = function (file) { return fs.readFileSync(path.join(REPO, file), 'utf8').split(String.fromCharCode(13)).join(''); };
function cut(text, from, to) {
  const a = text.indexOf(from), z = text.indexOf(to, a);
  if (a < 0 || z < 0) { throw new Error('could not find ' + JSON.stringify(from) + ' to ' + JSON.stringify(to)); }
  return text.slice(a, z);
}
const gm = lf('game/gamemode.js');
const blocks = cut(gm, '// ==== thornswood trade ships ====', '// ==== end thornswood trade ships ====') +
  cut(gm, '// ==== thornswood trade carts ====', '// ==== end thornswood trade carts ====');
const runSrc = cut(gm, '\nfunction serverRunId(', '\n}\n') + '\n}\n';
const voiceSrc = cut(lf('voice/voice-server.js'), 'const NOTICE_FILE = ', '\nfunction chatWrite(');

/* Voice as it starts: its own code, its record read off this folder. said is every line written to the driver. */
function startVoice(folder, said) {
  const ws = { send: function (out, done) { said.push(out.text); done(true); } };
  return new Function('fs', 'path', 'process', 'CHAT_DIR', 'peers', 'console',
    voiceSrc + '\nreturn { noticeOf: noticeOf, handOff: noticeHandOff };')(
    fs, path, { env: {} }, folder, new Map([[1, { profileId: DRIVER.profile, ws: ws }]]), console);
}

/* A register with cart-1 on the road, forty ingots aboard and Brynja driving. */
function fresh() {
  const reg = T.adoptRoutes(T.openRegister(null, { driven: true }), ROADS);
  reg.ships.open(reg.state, 'cart-1', 'whiterun');
  reg.ships.load(reg.state, 'cart-1', { by: DRIVER, for: RAIDER, receipt: 'cart-load:first', entry: { baseId: IRON, count: 40 } });
  reg.ships.depart(reg.state, 'cart-1', 'riften', 1, 30 * MIN, DRIVER);
  return reg;
}

/* One server and one voice service over one folder, each started and stopped on its own. */
function place(name) {
  const dir = path.join(scratch, name), chat = path.join(dir, 'chat');
  const file = path.join(dir, 'private', 'trade-carts.json');
  fs.mkdirSync(path.join(dir, 'private'), { recursive: true });
  fs.mkdirSync(chat);
  fs.writeFileSync(path.join(dir, 'server-settings.json'), JSON.stringify({ privDir: 'private' }));
  const said = [];
  const p = { said: said, loseReply: false, voice: startVoice(chat, said), box: null };
  const back = process.cwd();
  function inDir(fn) { process.chdir(dir); try { return fn(); } finally { process.chdir(back); } }
  const settled = function () { return new Promise(function (resolve) { setImmediate(resolve); }); };
  p.register = function (text) { if (text !== undefined) { fs.writeFileSync(file, text); } return fs.readFileSync(file, 'utf8'); };
  p.untold = function () {
    const r = T.openRegister(p.register(), { driven: true });
    return r.ships.untold(r.state, 'cart-1').length;
  };
  p.startVoice = function () { p.voice = startVoice(chat, said); };
  /* The gamemode over the world: again in the same context is a reload. */
  p.reload = function () {
    inDir(function () {
      vm.runInContext('(function () {' + require('../../tests/fixtures/ordinary-quest-items') + require('../../tests/fixtures/form-desc-helpers') +
        runSrc + blocks + '\n})();', p.box, { filename: 'gamemode.js (trade ships and carts)' });
    });
  };
  p.start = function () {
    const store = {};
    const put = function (id, k, v) { (store[id] = store[id] || {})[k] = JSON.parse(JSON.stringify(v)); };
    [DRIVER, RAIDER].forEach(function (who) {
      put(who.actor, 'inventory', { entries: [] });
      put(who.actor, 'profileId', who.profile); put(who.actor, 'worldOrCellDesc', CELL); put(who.actor, 'pos', [20000, 0, 0]);
      put(who.actor, 'appearance', { name: who === DRIVER ? 'Brynja' : 'Onund' });
    });
    const box = {
      console: { log: function () { } }, require: require, Buffer: Buffer, JSON: JSON, Math: Math,
      Date: { now: function () { return 1000000; } },
      setTimeout: function () { return 1; }, clearTimeout: function () { },
      setInterval: function () { return 1; }, clearInterval: function () { },
      log: function () { },
      __thornswoodIsStaff: function () { return false; }, __thornswoodIsAdmin: function () { return false; },
      __thornswoodToProfile: function () { },
      sayTargeted: async function (actor, text, notice) {
        const n = p.voice.noticeOf(notice);
        if (!n) { throw new Error('voice refuses the notice ' + JSON.stringify(notice)); }
        const answer = await p.voice.handOff(PID[actor], n, text);
        return p.loseReply ? 'unconfirmed' : answer;
      },
      mp: standInEngine({
        ...PACK_IDS,
        getServerSettings: function () { return { privDir: 'private' }; },
        get: function (id, k) {
          if (k === 'onlinePlayers') { return [DRIVER.actor, RAIDER.actor]; }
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
    p.box = box;
    p.reload();
  };
  /* Onund takes this many ingots off the cart beside its driver. */
  p.take = async function (count) {
    const say = function (line) { return inDir(function () { return p.box.__thornswoodTradeCarts.command(line.split(' '), RAIDER.actor, RAIDER.profile); }); };
    say('/cart raid ' + DRIVER.actor.toString(16));
    say('/cart take cart-1 1 ' + count);
    await settled();
  };
  /* The pass that tells a driver what is still waiting. */
  p.pass = async function () {
    await inDir(function () { return p.box.__thornswoodTradeCarts.back(DRIVER.actor, DRIVER.profile); });
    await settled();
  };
  p.heard = function (count) { return said.filter(function (t) { return t.indexOf(' ' + count + ' ') >= 0; }).length; };
  return p;
}

(async function run() {
  try {
    // ================================================================ 1, 2
    const w = place('wipe');
    w.register(T.saveRegister(fresh()));
    w.start();
    await w.take(1); await w.take(2); await w.take(3);
    yes('1 every take from one register is told once (' + w.said.length + ')',
        w.said.length === 3 && [1, 2, 3].every(function (n) { return w.heard(n) === 1; }) && w.untold() === 0);
    w.register(T.saveRegister(fresh()));
    w.start();
    await w.take(4);
    yes('2 after a wipe, the first take from the new cart-1 is told to its driver', w.heard(4) === 1);
    yes('2 and it is marked told', w.untold() === 0);
    await w.pass();
    yes('2 and not said again', w.said.length === 4);

    // ================================================================ 3
    const o = place('older');
    o.register(T.saveRegister(fresh()));
    o.start();
    await o.take(1);
    const kept = o.register();
    await o.take(2); await o.take(3);
    o.register(kept);
    o.start();
    await o.pass();
    yes('3 an older register put back says nothing it had already told', o.said.length === 3);
    await o.take(4); await o.take(5);
    yes('3 and a take made since is told, once each', o.heard(4) === 1 && o.heard(5) === 1 && o.said.length === 5 && o.untold() === 0);
    // The same copy a second time: its numbers have now been used twice.
    o.register(kept);
    o.start();
    await o.take(6);
    yes('3 and so is one after the same copy is put back again', o.heard(6) === 1 && o.said.length === 6);

    // ================================================================ 4
    const r = place('restart');
    r.register(T.saveRegister(fresh()));
    r.start();
    r.loseReply = true;
    await r.take(1);
    yes('4 a notice voice wrote whose answer was lost still waits', r.heard(1) === 1 && r.untold() === 1);
    r.loseReply = false;
    r.startVoice();
    r.start();
    await r.pass();
    yes('4 after a restart of both with the same register it is marked told and not said again', r.said.length === 1 && r.untold() === 0);
    await r.take(2);
    yes('4 and the next take is told', r.heard(2) === 1 && r.said.length === 2);
    // A copy that still holds the waiting take: it was said, so it stays said.
    const held = place('held');
    held.register(T.saveRegister(fresh()));
    held.start();
    held.loseReply = true;
    await held.take(1);
    const waiting = held.register();
    held.loseReply = false;
    await held.pass();
    held.register(waiting);
    held.start();
    await held.pass();
    yes('4 nor is it said again when a copy that still had it waiting is put back', held.said.length === 1 && held.untold() === 0);

    // ================================================================ 5
    for (const before of ['said', 'not said']) {
      const reg = fresh();
      const out = reg.ships.begin(reg.state, 'cart-1', 1, 7, 'taken', RAIDER, 5 * MIN);
      reg.ships.finish(reg.state, 'cart-1', out.out, 'cart-credit:mabc123-x1y2z3:9');
      const l = place('waiting-' + before.replace(' ', '-'));
      l.register(T.saveRegister(reg));
      if (before === 'said') {
        await l.voice.handOff(DRIVER.profile, { stream: 'cart-raid:cart-1', seq: out.out }, 'Somebody takes 7 Iron Ingot from your cart.');
        l.startVoice();
      }
      l.start();
      await l.pass();
      await l.pass();
      yes('5 a notice waiting from before this change, ' + before + ' by voice, has been said once in all', l.heard(7) === 1 && l.said.length === 1);
      yes('5 and is marked told', l.untold() === 0);
      await l.take(2);
      yes('5 and the next take is told', l.heard(2) === 1 && l.said.length === 2);
    }

    // ================================================================ 6
    const g = place('reload');
    g.register(T.saveRegister(fresh()));
    g.start();
    await g.take(1);
    g.reload();
    await g.take(2);
    yes('6 a take after a gamemode reload is told, and none twice', g.heard(1) === 1 && g.heard(2) === 1 && g.said.length === 2);
  } catch (e) {
    yes('the run finished (' + ((e && e.stack) || e) + ')', false);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
    console.log('');
    console.log(pass + ' passed, ' + fail + ' failed');
    process.exitCode = fail ? 1 : 0;
  }
})();
