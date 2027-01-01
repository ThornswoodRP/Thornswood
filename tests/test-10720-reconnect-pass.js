// test-10720-reconnect-pass.js
//
//     node tests/test-10720-reconnect-pass.js
//
// #10720. A game whose connection drops connects again by itself, and that is
// a new session, which needs a join pass of its own (#1320). Nothing asked the
// launcher for one, so it came with the launcher's next renewal, up to a
// minute later, and nothing the person did counted until then. The front
// plugin now asks at every connection the server accepts after a session's
// pass was used, the way a pick asks: the choice file with a new time.
//
// The real join pass block of thornswood-front.js and the real one of
// gamemode.js run here against each other on one clock, with a stand-in for
// the launcher between them: it looks at the choice file every two seconds,
// asks for a pass at a new time in it and a minute after the last one, and the
// site takes a second to answer. test-join-pass-launcher.ps1 holds the real
// launcher to that. The longest wait is told for a drop at every second of the
// launcher's minute.
//
// The second part is the server's: a pass that comes when the last connection
// has gone, before the sweep has seen it go, is the next session's.
//
// Read only. Nothing connects to anything.
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const standInEngine = require('./stand-in-engine');
const CR = String.fromCharCode(13);
const ROOT = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8').split(CR).join('');
const front = read('game', 'plugins', 'thornswood-front.js');
const game = read('game', 'gamemode.js');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function between(text, from, to) {
  const a = text.indexOf(from);
  const b = a < 0 ? -1 : text.indexOf(to, a);
  return b < 0 ? '' : text.slice(a, b);
}

const PARTS = {
  reader: between(front, '  function backgroundReader(paths) {', '\n  /*\n'),
  profile: between(front, '  function passProfile(raw) {', '\n\n'),
  storage: between(front, '  function connectionInStorage() {', '\n  /*'),
  pass: between(front, "  const PASS_FILE = 'Data/Platform/thornswood-pass.txt';", '\n  /*\n    Field of view'),
  server: between(game, '// ==== thornswood join pass ====', '// ==== end thornswood join pass ====')
};
for (const k of Object.keys(PARTS)) { yes('the ' + k + ' part is where this expects it', PARTS[k].length > 100); }
if (fail) { done(); return; }

const KEY = 'test-10720-key-not-a-real-one';
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function mint(p, i) {
  const body = b64u(JSON.stringify({ p, s: 'dev', v: '1.3.323', d: '111', i, x: i + 600000 }));
  return 'jp1.' + body + '.' + b64u(crypto.createHmac('sha256', KEY).update('jp1.' + body).digest());
}
const PRIV = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-10720-'));
fs.writeFileSync(path.join(PRIV, 'door.json'), JSON.stringify({ site: 'https://thornswood.net/dev', key: 'k', passKey: KEY }));

const T0 = 1790000000000;
const ACTOR = 0xff000a01;
const CHOICE = 'Data/Platform/thornswood-choice.txt';
const PASS = 'Data/Platform/thornswood-pass.txt';
const PASS_KEY = 'Data/Platform/thornswood-pass-key.txt';
const sign = (key, text) => b64u(crypto.createHmac('sha256', key).update(text).digest());
function keyFile(raw) {
  const id = raw.split('.')[2];
  return id + ' ' + sign(KEY, 'jpk1.' + id);
}

function world() {
  const w = { now: T0, files: {}, conn: null, seq: 0, storage: {}, relayed: [], told: [], logged: [], asks: 0 };
  const clock = { now: () => w.now };

  // ---- the game server
  const mp = standInEngine({
    getServerSettings: () => ({ privDir: PRIV, thornswoodServer: 'dev', thornswoodRequirePass: true }),
    getUserByActor: (a) => (a === ACTOR && w.conn ? w.conn.user : -1),
    isConnected: (u) => !!w.conn && w.conn.user === u,
    getUserGuid: (u) => (w.conn && w.conn.user === u ? w.conn.guid : ''),
    get: () => [], kick: () => {}
  });
  const sbox = { console: { log: (...a) => w.logged.push(a.join(' ')) }, require: require('./fixtures/release-stamp')('1.3.323'), Buffer, Date: clock, Math, Number, String, Array, Object, JSON,
    setTimeout: () => 1, setInterval: () => 1, clearInterval: () => {}, mp };
  vm.createContext(sbox);
  vm.runInContext(PARTS.server, sbox, { filename: 'gamemode.js (join pass)' });
  sbox.__thornswoodStaff = { restraintAdmission: (pid) => pid === 700 };
  w.login = mp.onThornswoodLogin;
  w.jp = sbox.__thornswoodJoinPass;
  w.sweep = () => w.jp.sweep(w.now, w.conn && !w.atMenu ? [{ actorId: ACTOR, profileId: 700 }] : [], (p, t) => w.told.push(t));

  // ---- the front plugin
  const on = { tick: [], update: [] };
  let reads = [];
  const fbox = {
    Date: clock, Math, Number, String, JSON, Error, PROFILE: 700, CHOICE_FILE: CHOICE,
    require: () => ({ writeFileSync: (p, v) => { w.files[p] = String(v); } }),
    sp: { storage: w.storage, on: (e, fn) => on[e].push(fn), readFileInBackground: (p, cb) => reads.push([p, cb]) },
    guard: (n, fn) => fn, log: () => {}, say: () => {},
    tellServer: (line) => { w.relayed.push(line); w.jp.take(700, line.split(' ')[1], w.now); }
  };
  vm.createContext(fbox);
  vm.runInContext([PARTS.reader, PARTS.profile, PARTS.storage, PARTS.pass].join('\n'), fbox, { filename: 'thornswood-front.js (join pass)' });

  w.select = (id) => { fbox.PROFILE = id; };

  // ---- the launcher
  const l = { chose: '', due: Infinity, back: 0 };
  w.open = (guid) => { w.conn = { user: 1, guid }; w.storage.thornswoodConnection = { state: 'accepted', error: '', at: w.now, seq: ++w.seq }; };
  w.lose = () => { w.conn = null; w.storage.thornswoodConnection = { state: 'lost', error: '', at: w.now, seq: ++w.seq }; };
  w.pick = () => { w.files[CHOICE] = '700 ' + w.now + '\n'; };
  w.step = (ms) => {
    for (const end = w.now + ms; w.now < end;) {
      w.now += 100;
      if ((w.now - T0) % 2000 === 0) {
        if (w.files[CHOICE] && w.files[CHOICE] !== l.chose) { l.chose = w.files[CHOICE]; l.due = 0; }
        if (!l.back && w.now >= l.due) { l.back = w.now + 1000; w.asks++; }
      }
      if (l.back && w.now >= l.back) { w.files[PASS] = mint(700, w.now); l.back = 0; l.due = w.now + 60000; }
      const landed = reads; reads = [];
      for (const [p, cb] of landed) { cb(w.files[p] || ''); }
      on.tick.forEach((fn) => fn());
      if (w.conn && !w.atMenu) { on.update.forEach((fn) => fn()); }
      if ((w.now - T0) % 5000 === 0) { w.sweep(); }
    }
  };
  // How long until what they do counts, in ms.
  w.wait = () => { const from = w.now; do { w.step(100); } while (w.jp.held(700, w.now) && w.now - from < 200000); return w.now - from; };
  return w;
}

// #11259. A cold start has no world updates until the login is proved.
// Disk callbacks and the client's challenge handler still run on ticks.
{
  const w = world();
  w.atMenu = true;
  w.pick(); w.step(500); w.open('g-menu');
  const challenge = { userId: 1, profileId: 700, nonce: 'connection-at-the-menu-aaaa' };
  yes('the server waits for proof before loading a world', w.login(challenge) === -1);
  w.step(3500);
  const raw = w.files[PASS];
  yes('a pass without a key cannot answer the challenge', !w.storage.thornswoodJoinPass);
  const other = mint(701, w.now);
  w.files[PASS_KEY] = keyFile(other);
  w.step(1000);
  yes('a key from a different write is never paired with the pass', !w.storage.thornswoodJoinPass);
  w.files[PASS] = other;
  w.step(1000);
  yes('the previous character cannot answer for this one', !w.storage.thornswoodJoinPass);
  w.files[PASS] = raw;
  w.files[PASS_KEY] = keyFile(raw);
  w.step(1000);
  const pair = w.storage.thornswoodJoinPass;
  yes('a matching pair reaches the client before the first world update',
    pair && pair.pass === raw && pair.key === keyFile(raw).split(' ')[1]);
  const admitted = pair && w.login({ ...challenge, proof: { pass: pair.pass, mac: sign(pair.key, 'jlp1.' + challenge.nonce) } });
  yes('the server admits the chosen character on that proof', admitted === 700);
  yes('nothing used the in-world relay at the menu', w.relayed.length === 0);
  w.atMenu = admitted !== 700;
  w.step(500);
  yes('the first world update delivers the pass once', w.relayed.length === 1 && w.relayed[0] === '/joinpass ' + raw);
  w.lose(); w.step(500); w.atMenu = true; w.open('g-next'); w.step(1000);
  yes('reconnecting waits for a fresh pair', !w.storage.thornswoodJoinPass);
  w.step(3000);
  const next = w.files[PASS];
  w.files[PASS_KEY] = keyFile(next);
  w.step(1000);
  yes('a reconnect also receives its own pass before updates resume',
    next !== raw && w.storage.thornswoodJoinPass && w.storage.thornswoodJoinPass.pass === next && w.relayed.length === 1);
}

// The launcher can also finish before the connection, as in the report.
{
  const w = world();
  w.atMenu = true;
  w.pick(); w.step(3100);
  const raw = w.files[PASS];
  w.files[PASS_KEY] = keyFile(raw);
  w.open('g-pass-first'); w.step(800);
  yes('a pass already on disk is available on menu ticks without a second request',
    w.asks === 1 && w.storage.thornswoodJoinPass && w.storage.thornswoodJoinPass.pass === raw);
  w.select(701);
  w.atMenu = false; w.step(1000);
  yes('the relay checks the character again after the menu', w.relayed.length === 0);
}

// ---- entering the world, as it was
{
  const w = world();
  w.pick(); w.step(500); w.open('g-one');
  const waited = w.wait();
  yes('a pick has its pass within five seconds of the connection (' + waited / 1000 + ' s)', waited <= 5000);
  const asks = w.asks;
  w.step(50000);
  yes('  and the connection after a pick asks for no second one', w.asks === asks);
}

// ---- the connection drops and the game connects again by itself
{
  let worst = 0, told = 0, most = 0;
  for (let s = 5; s < 66; s++) {
    const w = world();
    w.pick(); w.step(500); w.open('g-one'); w.wait();
    w.step(s * 1000);
    w.lose(); w.step(1500);
    const asks = w.asks;
    w.open('g-two'); w.sweep();
    worst = Math.max(worst, w.wait());
    told += w.told.length;
    w.step(20000);
    most = Math.max(most, w.asks - asks);
  }
  yes('a game that connects again by itself has its new pass within five seconds, whenever it dropped (longest ' + worst / 1000 + ' s)', worst <= 5000);
  yes('  nobody is told their pass has not come (' + told + ' of 61)', told === 0);
  yes('  and one drop asks for one pass, or two when a renewal was already due', most <= 2);
}

// ---- a pass that comes between the last connection going and the sweep
{
  const w = world();
  w.open('g-one'); w.sweep();
  w.now += 1000; w.jp.take(700, mint(700, w.now), w.now);
  w.sweep();
  yes('a session is proved', w.jp.held(700, w.now) === false);
  w.now += 6000; w.conn = null;
  w.now += 1000;
  yes('a pass for the next session, before the sweep has seen the last one go, is taken', w.jp.take(700, mint(700, w.now), w.now).ok === true);
  w.now += 1000; w.sweep();
  w.now += 1000; w.open('g-two'); w.sweep();
  yes('  and starts the next session', w.jp.held(700, w.now) === false);
}

fs.rmSync(PRIV, { recursive: true, force: true });
done();
