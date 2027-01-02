// test-join-pass-game.js
//
//     node .\tests\test-join-pass-game.js
//
// The game server ends every session that has not shown a valid join pass
// within the grace, and takes a valid one (#937). Patrick, 28 Sep: "People
// should not be allowed in at all if they don't join from our launcher."
//
// The join pass block is lifted out of game\gamemode.js between its markers and
// run in a vm with a stand-in mp, a door.json in a temp folder and its own
// clock, the way test-load-order-refusal.js runs the load order block. The
// front plugin's sender is lifted out of thornswood-front.js and run the same
// way. The dispatcher hook and the voice chat log are read.
//
// THE SHARED PASS. VECTOR_PASS below is the one site\tests\test-join-pass-site.js
// checks makePass in site\server.js writes exactly, so the site and the game
// server cannot drift apart on the format.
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
const src = fs.readFileSync(path.join(ROOT, 'game', 'gamemode.js'), 'utf8').split(CR).join('');
const front = fs.readFileSync(path.join(ROOT, 'game', 'plugins', 'thornswood-front.js'), 'utf8').split(CR).join('');
const voice = fs.readFileSync(path.join(ROOT, 'voice', 'voice-server.js'), 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const KEY = 'test-join-pass-key-not-a-real-one';
const VECTOR_PASS = 'jp1.eyJwIjo3MDAsInMiOiJkZXYiLCJ2IjoiMS4xLjEwMi4zIiwiZCI6IjExMSIsImkiOjE3OTAwMDAwMDAwMDAsIngiOjE3OTAwMDA2MDAwMDB9.OfS3TF2v5kDiiBwbLyy-VZHHSTv3YE4Zd0bOnAGove8';
const VECTOR_AT = 1790000000000;

function b64u(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/* The site's makePass, written out again here from the format note. */
function mint(o, key) {
  const body = b64u(JSON.stringify({ p: o.p, s: o.s, v: o.v || '1.3.21', d: o.d || '111', i: o.i, x: o.x, ...(o.k ? { k: o.k } : {}) }));
  return 'jp1.' + body + '.' + b64u(crypto.createHmac('sha256', key || KEY).update('jp1.' + body).digest());
}

// ------------------------------------------------------------ the block
const a = src.indexOf('// ==== thornswood join pass ====');
const b = src.indexOf('// ==== end thornswood join pass ====');
yes('the join pass block is in gamemode.js between its markers', a >= 0 && b > a);
if (!(a >= 0 && b > a)) { console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exitCode = 1; return; }

const PRIV = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-pass-game-'));
function door(doc) {
  if (doc === null) { try { fs.unlinkSync(path.join(PRIV, 'door.json')); } catch (e) { } return; }
  fs.writeFileSync(path.join(PRIV, 'door.json'), JSON.stringify(doc));
}

function rig(settings) {
  const r = { told: [], logged: [], kicked: [], timers: [], online: [], packets: [], guid: 'connection' };
  r.stamp = { commit: 'one', launcherVersion: '1.3.21' };
  const box = {
    // This harness isolates login proof from the separately tested durable
    // staff authority. #4488's real staff+login tests cover unavailable books.
    __thornswoodStaff: { restraintAdmission: function () { return true; } },
    console: { log: function () { r.logged.push(Array.prototype.join.call(arguments, ' ')); } },
    require: name => name === 'fs' ? { ...fs, readFileSync(file, ...args) {
      if (file !== 'thornswood-build.json') return fs.readFileSync(file, ...args);
      if (!r.stamp) throw new Error('no server stamp');
      return typeof r.stamp === 'string' ? r.stamp : JSON.stringify(r.stamp);
    } } : require(name), Buffer: Buffer,
    Date: Date, Math: Math, Number: Number, String: String, Array: Array, Object: Object, JSON: JSON,
    setTimeout: function (fn) { r.timers.push(fn); return r.timers.length; },
    setInterval: function (fn) { r.interval = fn; return 1; },
    clearInterval: function () { },
    mp: standInEngine({
      isConnected: () => true,
      getUserGuid: user => r.guid + '-' + user,
      sendCustomPacket: (user, data) => { r.packets.push([user, JSON.parse(data)]); },
      getServerSettings: function () { return Object.assign({ privDir: PRIV }, settings); },
      getUserByActor: function (actorId) { return actorId === 0xff000a01 ? 7 : (actorId === 0xff000a02 ? 8 : -1); },
      get: function (id, what) {
        if (id === 0 && what === 'onlinePlayers') { return r.online.map(function (o) { return o.actorId; }); }
        for (let i = 0; i < r.online.length; i++) { if (r.online[i].actorId === id) { return r.online[i].profileId; } }
        throw new Error('no such actor');
      },
      kick: function (userId) { r.kicked.push(userId); }
    })
  };
  vm.createContext(box);
  vm.runInContext(src.slice(a, b), box, { filename: 'gamemode.js (join pass)' });
  r.jp = box.__thornswoodJoinPass;
  r.box = box;
  r.sweep = function (now) { return r.jp.sweep(now, r.online, function (pid, t) { r.told.push(pid + ': ' + t); }); };
  r.fire = function () { const t = r.timers.splice(0); t.forEach(function (fn) { fn(); }); };
  return r;
}

door({ site: 'https://thornswood.net/dev', key: 'door-key', passKey: KEY });

{
  const r = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  yes('the block publishes take, sweep and readPass', !!(r.jp && r.jp.take && r.jp.sweep && r.jp.readPass));
  yes('the grace is three minutes', r.jp.grace === 180000);
  const v = r.jp.readPass(VECTOR_PASS, KEY, VECTOR_AT + 1000, 'dev');
  yes('the pass the site test holds in common is read: profile 700, launcher 1.1.102.3', v.ok === true && v.p === 700 && v.v === '1.1.102.3');
  yes('and the Discord account it was signed for, which /stuck\'s staff record names (#414)', v.d === '111');
  yes('the startup line says required, the server and that the key is there',
      r.logged.some(function (s) { return /join pass REQUIRED on the dev server, key present/.test(s); }));
}

const T0 = Date.now();
function online(r, list) { r.online = list.map(function (x) { return { actorId: x[0], profileId: x[1] }; }); }

{
  const r = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  online(r, [[0xff000a01, 700]]);
  r.sweep(T0);
  const got = r.jp.take(700, mint({ p: 700, s: 'dev', i: T0, x: T0 + 600000 }), T0 + 10000);
  yes('a valid pass sent under its own profile is taken', got.ok === true);
  yes('and kept with its Discord account, for the staff record of a /stuck (#414)',
      r.box.__thornswoodPassSeen.passes[700].d === '111');
  r.sweep(T0 + 15000);
  r.sweep(T0 + 400000);
  r.fire();
  yes('and that session is never ended or told anything', r.kicked.length === 0 && r.told.length === 0);
  yes('the log names the launcher, never the pass',
      r.logged.some(function (s) { return /join pass for profile 700, launcher 1\.3\.21/.test(s); }) &&
      !r.logged.some(function (s) { return s.indexOf('jp1.') >= 0; }));
}

function refusedCase(what, send) {
  const r = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  online(r, [[0xff000a01, 700]]);
  r.sweep(T0);
  const got = send ? send(r) : null;
  if (send) yes(what + ': the pass is not taken', !!got && got.ok !== true);
  r.sweep(T0 + 170000);
  r.fire();
  // Inside the grace nothing ends, and it is told once why nothing it does
  // counts yet (#410, test-join-pass-trust.js).
  yes(what + ': nothing ends inside the grace, and it is told once why it is held',
      r.kicked.length === 0 && r.told.length === 1 && r.told[0] === '700: ' + r.jp.waiting);
  const judged = r.sweep(T0 + 181000);
  yes(what + ': at three minutes it is judged', judged.length === 1 && judged[0] === 700);
  yes(what + ': and told the one line, to update or start from the launcher',
      r.told.length === 2 && r.told[1].indexOf('700: ') === 0 && /Thornswood launcher/.test(r.told[1]) && /update/.test(r.told[1]));
  yes(what + ': not before the line is on screen', r.kicked.length === 0);
  r.fire();
  yes(what + ': then the connection is ended', r.kicked.length === 1 && r.kicked[0] === 7);
  r.sweep(T0 + 300000);
  r.fire();
  yes(what + ': once', r.kicked.length === 1 && r.told.length === 2);
  return r;
}

refusedCase('no pass at all', null);
refusedCase('an expired pass', function (r) {
  return r.jp.take(700, mint({ p: 700, s: 'dev', i: T0 - 700000, x: T0 - 100000 }), T0 + 1000);
});
refusedCase('a pass signed with another key', function (r) {
  return r.jp.take(700, mint({ p: 700, s: 'dev', i: T0, x: T0 + 600000 }, 'somebody-elses-key'), T0 + 1000);
});
refusedCase('a pass whose body was edited and signature kept', function (r) {
  const good = mint({ p: 701, s: 'dev', i: T0, x: T0 + 600000 }).split('.');
  const body = b64u(JSON.stringify({ p: 700, s: 'dev', v: '1.3.21', d: '111', i: T0, x: T0 + 600000 }));
  return r.jp.take(700, 'jp1.' + body + '.' + good[2], T0 + 1000);
});
refusedCase('a pass for another profile sent by this one', function (r) {
  return r.jp.take(700, mint({ p: 701, s: 'dev', i: T0, x: T0 + 600000 }), T0 + 1000);
});
refusedCase('a pass for the live server shown to the dev one', function (r) {
  return r.jp.take(700, mint({ p: 700, s: 'main', i: T0, x: T0 + 600000 }), T0 + 1000);
});
refusedCase('something that is not a pass', function (r) { return r.jp.take(700, 'hello', T0 + 1000); });
refusedCase('a pass for the right profile sent under the wrong one', function (r) {
  return r.jp.take(701, mint({ p: 700, s: 'dev', i: T0, x: T0 + 600000 }), T0 + 1000);
});

{
  const r = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  online(r, [[0xff000a01, 700]]);
  r.sweep(T0);
  r.jp.take(700, mint({ p: 700, s: 'dev', i: T0, x: T0 + 600000 }), T0 + 1000);
  r.jp.take(700, mint({ p: 700, s: 'dev', i: T0, x: T0 + 600000 }, 'forged'), T0 + 2000);
  r.sweep(T0 + 200000);
  r.fire();
  yes('a forged pass after a good one does not undo the good one', r.kicked.length === 0);
}

{
  const r = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  r.jp.take(700, mint({ p: 700, s: 'dev', i: T0, x: T0 + 600000 }), T0);
  online(r, [[0xff000a01, 700]]);
  r.sweep(T0 + 30000);
  r.sweep(T0 + 250000);
  r.fire();
  yes('a pass that arrived thirty seconds before the session was seen counts', r.kicked.length === 0);
}

{
  const r = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  r.jp.take(700, mint({ p: 700, s: 'dev', i: T0, x: T0 + 600000 }), T0);
  online(r, [[0xff000a01, 700]]);
  r.sweep(T0 + 120000);
  r.sweep(T0 + 120000 + 181000);
  r.fire();
  yes('one from two minutes before does not', r.kicked.length === 1);
}

{
  const r = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  online(r, [[0xff000a01, 700]]);
  r.sweep(T0);
  r.jp.take(700, mint({ p: 700, s: 'dev', i: T0, x: T0 + 600000 }), T0 + 1000);
  r.sweep(T0 + 5000);
  online(r, []);
  r.sweep(T0 + 10000);
  online(r, [[0xff000a02, 700]]);
  r.sweep(T0 + 20000);
  r.sweep(T0 + 20000 + 181000);
  r.fire();
  yes('a pass is forgotten when its profile leaves: the next session under that number needs its own',
      r.kicked.length === 1 && r.kicked[0] === 8);
}

{
  const r = rig({ thornswoodServer: 'dev', thornswoodRequirePass: false });
  online(r, [[0xff000a01, 700]]);
  r.sweep(T0);
  r.sweep(T0 + 181000);
  r.fire();
  yes('thornswoodRequirePass false: the session is still refused',
      r.kicked.length === 1 && r.kicked[0] === 7);
  yes('and told to update, with no WOULD REFUSE that lets them stay',
      r.told.length === 1 && r.told[0].indexOf('700: ') === 0 && /Thornswood launcher/.test(r.told[0]) && /update/.test(r.told[0]) &&
      r.logged.some(function (s) { return /refusing profile 700: no valid join pass in 181s online/.test(s); }) &&
      !r.logged.some(function (s) { return /WOULD REFUSE/.test(s); }));
}

// A LAUNCHER THE SERVER HAS MOVED PAST (#10247). A keep pass is what the site
// gives one. No stamp file is beside this harness, so noteRelease says when a
// release went in, as the read of thornswood-build.json does.
{
  const at = function (t, k) { return mint({ p: 700, s: 'dev', i: t, x: t + 600000, k: k }); };
  const begin = function () {
    const r = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
    r.jp.noteRelease(JSON.stringify(r.stamp), T0 - 1000);
    r.box.__thornswoodPassSeen.release.at = T0 - 1000;
    online(r, [[0xff000a01, 700]]);
    return r;
  };

  let r = begin();
  r.sweep(T0);
  let got = r.jp.take(700, at(T0 + 1000, 1), T0 + 1000);
  yes('a keep pass starts no session', !got.ok && r.jp.held(700, T0 + 1000));
  r.sweep(T0 + 5000);
  r.fire();
  yes('  it is told to update and ended at the next sweep, not after the grace', r.told.length === 1 &&
      r.told[0] === '700: ' + r.jp.behindSentence && /let the Thornswood launcher update/.test(r.told[0]) && r.kicked.length === 1);

  r = begin();
  r.online = [];
  r.jp.take(700, at(T0, 1), T0);
  online(r, [[0xff000a01, 700]]);
  r.sweep(T0 + 5000);
  r.fire();
  yes('one shown at the menu ends the session as it starts', r.kicked.length === 1 && r.told[0] === '700: ' + r.jp.behindSentence);

  r = begin();
  r.sweep(T0);
  r.jp.take(700, at(T0 + 1000), T0 + 1000);
  r.sweep(T0 + 5000);
  r.stamp = { commit: 'two', launcherVersion: '1.3.22' };
  got = r.jp.take(700, at(T0 + 59000), T0 + 60000);
  yes('a delayed ordinary renewal still proves the same established session after a swap', got.ok);
  got = r.jp.take(700, at(T0 + 120000, 1), T0 + 120000);
  r.sweep(T0 + 125000);
  r.fire();
  yes('somebody in the world when a release goes in keeps playing on a keep pass', got.ok && r.jp.proven(700, T0 + 125000) &&
      r.kicked.length === 0 && r.told.length === 0);

  r = begin();
  r.stamp = { commit: 'two', launcherVersion: '1.3.22' };
  r.sweep(T0 + 10000);
  got = r.jp.take(700, at(T0 - 1000), T0 + 11000);
  yes('a pass issued before the swap cannot prove a new session', !got.ok && !r.jp.shown(700, T0 + 11000));
  r.sweep(T0 + 15000);
  r.fire();
  yes('  the relay gives the same update notice without waiting for the site', r.kicked.length === 1 && r.told[0] === '700: ' + r.jp.behindSentence);

  r = begin();
  const menu = r.jp.take(700, at(T0), T0);
  r.stamp = { commit: 'two', launcherVersion: '1.3.22' };
  r.sweep(T0 + 1000);
  yes('a pass accepted at the menu before a swap cannot bind to a later session', menu.ok && !r.jp.shown(700, T0 + 1000));

  r = begin();
  r.online = [];
  r.jp.take(700, at(T0, 1), T0);
  got = r.jp.take(700, at(T0 + 30000), T0 + 30000);
  online(r, [[0xff000a01, 700]]);
  r.sweep(T0 + 31000);
  r.sweep(T0 + 300000);
  r.fire();
  yes('after the update, the same character is let in', got.ok && r.jp.shown(700, T0 + 31000) && r.kicked.length === 0);

  r = begin();
  got = r.jp.readPass(at(T0).split('.').map(function (x, i) {
    return i === 1 ? b64u(JSON.stringify({ p: 700, s: 'dev', v: '1', d: '111', i: T0, x: T0 + 600000 })) : x;
  }).join('.'), KEY, T0, 'dev');
  yes('the mark is under the signature, so it cannot be taken off', !got.ok);
}

{
  // Absent is the hold on (#1319): told why it is held, then refused.
  const r = rig({ thornswoodServer: 'dev' });
  online(r, [[0xff000a01, 700]]);
  r.sweep(T0);
  r.sweep(T0 + 181000);
  r.fire();
  yes('no thornswoodRequirePass: held, told why, and refused at the grace',
      r.kicked.length === 1 && r.kicked[0] === 7 && r.told.length === 2 && r.told[0] === '700: ' + r.jp.waiting);
}

{
  const r = rig({ thornswoodServer: 'dev', thornswoodRequirePass: 'yes' });
  online(r, [[0xff000a01, 700]]);
  r.sweep(T0);
  r.sweep(T0 + 181000);
  r.fire();
  yes('a value other than true does not let them stay', r.kicked.length === 1 && r.kicked[0] === 7);
}

{
  const r = rig({ thornswoodRequirePass: true });
  const got = r.jp.take(700, mint({ p: 700, s: 'main', i: T0, x: T0 + 600000 }), T0);
  yes('a server with no thornswoodServer is the main one', got.ok === true);
  const dev = r.jp.take(700, mint({ p: 700, s: 'dev', i: T0, x: T0 + 600000 }), T0);
  yes('and refuses a dev pass', dev.ok !== true);
}

door({ site: 'https://thornswood.net/dev', key: 'door-key' });
{
  const r = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  yes('with no passKey in door.json the startup line says the key is MISSING',
      r.logged.some(function (s) { return /key MISSING/.test(s); }));
  const got = r.jp.take(700, mint({ p: 700, s: 'dev', i: T0, x: T0 + 600000 }), T0);
  yes('no key: no pass can be taken', got.ok !== true);
  online(r, [[0xff000a01, 700]]);
  r.sweep(T0);
  r.sweep(T0 + 181000);
  r.fire();
  yes('no key: the session is refused, the secure side, and the log says why',
      r.kicked.length === 1 && r.logged.some(function (s) { return /refusing profile 700: this server has no join pass key in door\.json/.test(s); }));
}
door(null);
{
  const r = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  online(r, [[0xff000a01, 700]]);
  r.sweep(T0);
  r.sweep(T0 + 181000);
  r.fire();
  yes('no door.json at all: refused too', r.kicked.length === 1);
}

// ------------------------------------------------------------ the dispatcher
{
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  yes('dispatch() hands /joinpass to the block before anything else, with the relay\'s profile',
      /var word = parts\[0\]\.toLowerCase\(\);\s*if \(word === '\/joinpass'\) \{[\s\S]{0,200}jp\.take\(profileId, parts\[1\], Date\.now\(\)\)[\s\S]{0,120}return;\s*\}\s*(var jpNow = [\s\S]{0,900}?if \(enforcing && profileId && cmd\.proven !== true\) \{[\s\S]{0,500}?return;\s*\}\s*)?(if \(word === '\/line'\) \{[\s\S]{0,1400}?return;\s*\}\s*)?(if \(word === '\/afk'\) \{[\s\S]{0,500}?return;\s*\}\s*)?(if \(enforcing && profileId && passHeld\(profileId\)\) \{[\s\S]{0,900}?return;\s*\}\s*)?if \(!profileId \|\| runsNow\(word, parts\)\)/.test(code));
}

// ------------------------------------------------------------ the voice log
// Since #1131 what a command writes to the chat log is commandLogText's word,
// run here: the pass masked, whatever the case of the command. The front
// plugin's own pass, sent with press, is not written at all since #2723
// (voice\tests\test-2723-plugin-reports.js); this is the typed one.
{
  const at = voice.indexOf('function commandLogText(');
  let body = '';
  if (at >= 0) {
    let d = 0;
    for (let i = voice.indexOf('{', at); i < voice.length; i++) {
      if (voice[i] === '{') d++;
      else if (voice[i] === '}') { d--; if (d === 0) { body = voice.slice(at, i + 1); break; } }
    }
  }
  const box = {};
  if (body) vm.runInNewContext(body + '\nthis.commandLogText = commandLogText;', box);
  yes('the voice service writes /joinpass to the chat log without the pass',
      /const logged = commandLogText\(me, text, press\);\s*if \(logged\) chatWrite\('command', myId, me, logged,/.test(voice) &&
      typeof box.commandLogText === 'function' &&
      box.commandLogText({ profileId: 700 }, '/joinpass ' + VECTOR_PASS) === '/joinpass [pass]' &&
      box.commandLogText(null, '/JOINPASS ' + VECTOR_PASS) === '/joinpass [pass]');
}

// ------------------------------------------------------------ the front plugin
{
  const fa = front.indexOf('  const PASS_FILE = ');
  const fb = front.indexOf('  }));', front.indexOf("  sp.on('update', guard('joinpass', ", fa));
  yes('the front plugin\'s join pass sender is where this expects it', fa > 0 && fb > fa);
  const block = front.slice(fa, fb + 6);
  const f = { sent: [], logged: [], file: '', now: T0, handler: null };
  // Whose a pass is (#3128): only this game's character's is taken.
  const pa = front.indexOf('  function passProfile(raw) {');
  const pb = front.indexOf('\n  }\n', pa);
  yes('passProfile is in the front plugin', pa > 0 && pb > pa);
  // The files are read in the background (#4765, #8344): the engine's
  // sp.readFileInBackground answers on a later tick. One round here is the
  // update that starts a read and the frames it takes to land;
  // test-4765-reads-off-thread.js runs it frame by frame.
  const ra = front.indexOf('  function backgroundReader(paths) {');
  const rb = front.indexOf('\n  }\n', ra);
  yes('backgroundReader is in the front plugin', ra > 0 && rb > ra);
  // Which connection the game is on (#10720); test-10720-reconnect-pass.js runs that.
  const ca = front.indexOf('  function connectionInStorage() {');
  const cb = front.indexOf('\n  }\n', ca);
  yes('connectionInStorage is in the front plugin', ca > 0 && cb > ca);
  const queued = [];
  const readFileInBackground = function (p, cb) {
    const text = p === 'Data/Platform/thornswood-pass.txt' ? f.file
      : p === 'Data/Platform/thornswood-pass-key.txt' ? (f.key || '') : '';
    queued.push(function () { if (text) { cb(text); } else { cb(undefined, 'could not open ' + p); } });
  };
  const fakeFs = { readFileSync: function () { throw new Error('a synchronous read in the join pass sender'); } };
  const box = {
    PROFILE: 700, String: String, Number: Number, JSON: JSON, Error: Error,
    Date: { now: function () { return f.now; } },
    sp: { on: function (ev, fn) { if (ev === 'update') f.handler = fn; }, storage: require('./fixtures/engine-storage')(), readFileInBackground: readFileInBackground },
    guard: function (name, fn) { return fn; },
    require: function () { return fakeFs; },
    tellServer: function (line) { f.sent.push(line); },
    log: function () { f.logged.push(Array.prototype.join.call(arguments, ' ')); }
  };
  vm.createContext(box);
  vm.runInContext(front.slice(ra, rb + 4), box);
  vm.runInContext(front.slice(pa, pb + 4), box);
  vm.runInContext(front.slice(ca, cb + 4), box);
  vm.runInContext(block, box, { filename: 'thornswood-front.js (join pass)' });
  yes('it runs on update', typeof f.handler === 'function');
  f.round = function () {
    f.handler();
    for (let i = 0; i < 5 && queued.length; i++) {
      queued.splice(0).forEach(function (cb) { cb(); });
      f.handler();
    }
  };
  const p1 = mint({ p: 700, s: 'dev', i: T0, x: T0 + 600000 });
  const p2 = mint({ p: 700, s: 'dev', i: T0 + 240000, x: T0 + 840000 });
  f.round();
  yes('no file: nothing is sent', f.sent.length === 0);
  f.now += 5000; f.file = 'not a pass\n'; f.round();
  yes('a file that is not a pass is not sent', f.sent.length === 0);
  f.now += 5000; f.file = mint({ p: 701, s: 'dev', i: T0, x: T0 + 600000 }) + '\r\n'; f.round();
  yes('another character\'s pass, left from before a change of character, is not sent or stored (#3128)',
      f.sent.length === 0 && !('thornswoodJoinPass' in box.sp.storage));
  f.now += 5000; f.file = p1 + '\r\n'; f.round();
  yes('the launcher\'s pass is sent as "/joinpass <pass>" as soon as it is there', f.sent.length === 1 && f.sent[0] === '/joinpass ' + p1);
  f.now += 1000; f.round();
  f.now += 20000; f.round();
  yes('not again inside the minute', f.sent.length === 1);
  f.now += 40000; f.round();
  yes('and again after it, so a restarted server or relay has it', f.sent.length === 2 && f.sent[1] === '/joinpass ' + p1);
  f.now += 5000; f.file = p2; f.round();
  yes('a renewed pass goes at once', f.sent.length === 3 && f.sent[2] === '/joinpass ' + p2);
  yes('the pass is never written to its log', !f.logged.some(function (s) { return s.indexOf('jp1.') >= 0; }) && f.logged.length === 1);

  // The pass's own key, for the fork's login challenge (#1320).
  const st = box.sp.storage;
  yes('no key file: nothing is put in storage for the login', !('thornswoodJoinPass' in st));
  const K2 = 'k2-the-key-the-site-gave-with-p2';
  f.now += 5000; f.key = p1.split('.')[2] + ' ' + K2; f.round();
  yes('a key named for another pass is not paired with this one', !('thornswoodJoinPass' in st));
  f.now += 5000; f.key = p2.split('.')[2] + ' ' + K2 + '\r\n'; f.round();
  yes('the key named for this pass goes in storage beside it',
      !!st.thornswoodJoinPass && st.thornswoodJoinPass.pass === p2 && st.thornswoodJoinPass.key === K2);
  yes('and the key is never written to the log', !f.logged.some(function (s) { return s.indexOf(K2) >= 0; }));
}

// ------------------------------------------------------------ the login's proof (#1320)
// The fork's offline login (skymp5-server, thornswoodLogin.ts) asks
// mp.onThornswoodLogin: at the login with no proof, and again with the pass and
// the mac the client made over this connection's nonce, under the pass's own
// key. The hook must wait before handing over the pass's own profile (#4122).
{
  door({ site: 'https://thornswood.net/dev', key: 'door-key', passKey: KEY });
  const r = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  const hook = r.box.mp.onThornswoodLogin;
  yes('the block sets mp.onThornswoodLogin for the fork\'s login', typeof hook === 'function');
  // The shared pass's own key, the value site\tests\test-join-pass-site.js checks
  // passLoginKey in site\server.js derives.
  const VECTOR_LOGIN_KEY = 'Wh9OwaY7Rg7e4duCPpNl3c_DZb9RfUB0FUT9Pphs9L4';
  const ownKey = function (p) { return b64u(crypto.createHmac('sha256', KEY).update('jpk1.' + p.split('.')[2]).digest()); };
  yes('the pass\'s own key is the one the site derives for the shared pass', ownKey(VECTOR_PASS) === VECTOR_LOGIN_KEY);
  const macOf = function (k, n) { return b64u(crypto.createHmac('sha256', k).update('jlp1.' + n).digest()); };
  const N1 = 'nonce-of-connection-one-aaaa';
  const N2 = 'nonce-of-connection-two-bbbb';
  const now = Date.now();
  const p = mint({ p: 700, s: 'dev', i: now, x: now + 600000 });

  yes('there is no handover while the login waits for its proof',
      hook({ userId: 7, profileId: 700, nonce: N1, proof: null }) === -1);
  yes('and the log says it was challenged', r.logged.some(function (s) { return /login of profile 700 on user 7 challenged/.test(s); }));

  const good = { userId: 7, profileId: 700, nonce: N1, proof: { pass: p, mac: macOf(ownKey(p), N1) } };
  yes('a good proof returns its character once', hook(good) === 700 && hook(good) === -1);
  yes('and is logged as good', r.logged.some(function (s) { return /login proof from profile 700 on user 7: good/.test(s); }));
  yes('loginProof says good, for the pass\'s profile', r.jp.loginProof(good, now).ok === true && r.jp.loginProof(good, now).p === 700);

  const replay = { userId: 8, profileId: 700, nonce: N2, proof: good.proof };
  yes('the same pass and mac on another connection does not check out',
      r.jp.loginProof(replay, now).ok !== true && /does not check out for this connection/.test(r.jp.loginProof(replay, now).why));
  const guessed = { userId: 8, profileId: 700, nonce: N2, proof: { pass: p, mac: macOf('a-guess-at-the-key', N2) } };
  yes('the pass with a guessed key does not check out', r.jp.loginProof(guessed, now).ok !== true);
  const old = mint({ p: 700, s: 'dev', i: now - 700000, x: now - 100000 });
  yes('an expired pass is refused for that', /expired/.test(r.jp.loginProof({ userId: 7, profileId: 700, nonce: N1, proof: { pass: old, mac: macOf(ownKey(old), N1) } }, now).why));
  const forged = mint({ p: 700, s: 'dev', i: now, x: now + 600000 }, 'another-key');
  yes('a pass signed with another key is refused for that',
      /signature/.test(r.jp.loginProof({ userId: 7, profileId: 700, nonce: N1, proof: { pass: forged, mac: 'x' } }, now).why));
  const theirs = { userId: 7, profileId: 816507994, nonce: N1, proof: { pass: p, mac: macOf(ownKey(p), N1) } };
  const v = r.jp.loginProof(theirs, now);
  yes('a good proof for another profile than the one asked for names the pass\'s profile', v.ok === true && v.p === 700 && /logged in as 816507994/.test(v.why));
  const begin = (rig, e) => rig.box.mp.onThornswoodLogin({ ...e, proof: null });
  const answer = (rig, e) => rig.box.mp.onThornswoodLogin(e);
  const swap = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  const challenged = begin(swap, good);
  swap.stamp = { commit: 'two', launcherVersion: '1.3.22' };
  const previous = { ...good };
  yes('a swap during login rejects the previous launcher before handing over a character',
      challenged === -1 && answer(swap, previous) === 0);
  yes('the old launcher needs an update, not another character pick', previous.refusal === 'update');
  const wrongProof = { ...good, proof: { pass: p, mac: 'invalid' } };
  yes('a bad answer is not a launcher diagnosis even during an update',
      begin(swap, wrongProof) === -1 && answer(swap, wrongProof) === 0 && !wrongProof.refusal);
  swap.stamp = { commit: 'one', launcherVersion: '1.3.21' };
  yes('rollback admits the restored package on a fresh challenge without a stale reason',
      begin(swap, good) === -1 && answer(swap, good) === 700 && !good.refusal);
  swap.stamp = { commit: 'three', launcherVersion: '1.3.21' };
  yes('a new server build with the same launcher accepts the same package', begin(swap, good) === -1 && answer(swap, good) === 700);
  for (const stamp of [null, '{', {}, { launcherVersion: '' }, { launcherVersion: 'not a version' }]) {
    const cold = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
    cold.stamp = stamp;
    const undecided = { ...good, proof: null };
    yes('a cold server without the launcher version refuses before waiting for a pass (' + JSON.stringify(stamp) + ')',
        answer(cold, undecided) === 0 && undecided.refusal === 'version-unavailable' && !cold.jp.take(700, p, now).ok);
    yes('a late answer cannot revive a login denied before the wait', answer(cold, good) === -1);
  }
  const warm = swap.box.__thornswoodPassSeen.release;
  const when = warm.at;
  delete warm.launcher;
  yes('a reload with only the old text restores the number without moving the release time',
      swap.jp.loginProof(good, now + 60000).ok && warm.launcher === '1.3.21' && warm.at === when);
  const lost = { ...good };
  const started = begin(swap, lost);
  swap.stamp = null;
  yes('a warm cache cannot approve a fresh connection if the stamp disappears',
      started === -1 && answer(swap, lost) === 0 && lost.refusal === 'version-unavailable');
  const interrupted = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  begin(interrupted, good);
  interrupted.stamp = null;
  interrupted.sweep(now + 6000);
  yes('a missing stamp while the launcher is waiting returns the retry message on the next sweep',
      JSON.stringify(interrupted.packets) ===
      JSON.stringify([[7, { customPacketType: 'thornswoodLoginRefused', reason: 'version-unavailable' }]]) &&
      !interrupted.kicked.length && answer(interrupted, good) === -1);
  interrupted.sweep(now + 12000);
  yes('that login closes without a second message', interrupted.packets.length === 1 && interrupted.kicked.join() === '7');
  const admitted = [];
  r.box.__thornswoodStaff.restraintAdmission = id => { admitted.push(id); return id === 700; };
  yes('staff admission uses only the profile from the pass', begin(r, theirs) === -1 &&
      !admitted.length && answer(r, theirs) === 700 && admitted.join() === '700');
  yes('admission did not claim the relay pass or a seat', !r.jp.shown(700, now) &&
      Object.keys(r.box.__thornswoodPassSeen.used).length === 0);
  yes('the relay can still deliver that pass for this game', r.jp.take(700, p, now).ok);

  const waiting = rig({ thornswoodServer: 'dev' });
  const refused = { ...good, proof: replay.proof, nonce: N2 };
  yes('a missing setting still requires the proof', begin(waiting, refused) === -1);
  yes('an answer for the wrong challenge refuses the login', answer(waiting, refused) === 0);
  yes('the engine owns the immediate refusal, with no message to a claimed profile',
      waiting.packets.length === 0 && waiting.told.length === 0);
  waiting.sweep(Date.now() + 6000);
  yes('a refused client that stayed connected is ended before a character exists', waiting.kicked.join() === '7');

  const absent = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  const start = Date.now();
  begin(absent, good);
  absent.sweep(start + 14000);
  yes('a slow answer has time for the launcher to return', !absent.packets.length && !absent.kicked.length);
  absent.sweep(start + absent.jp.grace + 1000);
  yes('no answer tells just that connection why it cannot play',
      JSON.stringify(absent.packets) === JSON.stringify([[7, { customPacketType: 'thornswoodLoginRefused' }]]) &&
      !absent.kicked.length && !absent.told.length);
  yes('an answer after the refusal cannot start a game', answer(absent, good) === -1);
  absent.sweep(start + absent.jp.grace + 7000);
  absent.sweep(start + absent.jp.grace + 14000);
  yes('one notice, then one disconnect even with no online character',
      absent.packets.length === 1 && absent.kicked.join() === '7');

  const late = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  begin(late, good);
  late.box.Date = { now: () => Date.now() + late.jp.grace + 10 };
  yes('the clock also closes the gap between the deadline and the next sweep', answer(late, good) === 0);

  const replaced = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  begin(replaced, refused);
  answer(replaced, refused);
  replaced.guid = 'replacement';
  replaced.sweep(Date.now() + 7000);
  yes('a reused connection number never gets the earlier kick', !replaced.kicked.length && !replaced.packets.length);
  begin(replaced, good);
  replaced.guid = 'different-before-proof';
  yes('a good answer cannot transfer to another connection', answer(replaced, good) <= 0);
  begin(replaced, good);
  const fresh = { ...good, nonce: N2, proof: { pass: p, mac: macOf(ownKey(p), N2) } };
  begin(replaced, fresh);
  yes('a late answer cannot consume a subsequent challenge on the same slot',
      answer(replaced, good) === -1 && answer(replaced, fresh) === 700);
  replaced.sweep(Date.now() + 200000);
  yes('after admission no challenge timeout remains', !replaced.packets.length && !replaced.kicked.length);

  const reload = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  begin(reload, good);
  vm.runInContext(src.slice(a, b), reload.box);
  yes('an outstanding challenge survives a gamemode reload', answer(reload, good) === 700);
  const rehearsal = rig({ thornswoodServer: 'dev', thornswoodRequirePass: false });
  yes('the isolated bot copy can admit immediately when explicitly configured',
      begin(rehearsal, good) === 700 && answer(rehearsal, good) === -1);
  rehearsal.box.__thornswoodStaff = null;
  yes('the rehearsal still needs staff authority', begin(rehearsal, good) === 0);
  const broken = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  broken.box.__thornswoodStaff = null;
  yes('no restraint authority fails closed for a good proof',
      begin(broken, good) === -1 && answer(broken, good) === 0);
  const unreliable = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  unreliable.box.__thornswoodStaff.restraintAdmission = () => { throw new Error('unavailable'); };
  let failedClosed = false;
  try { failedClosed = begin(unreliable, good) === -1 && answer(unreliable, good) === 0; }
  catch (err) { failedClosed = false; }
  yes('a failed restraint check still returns the refusal to the engine', failedClosed);
  let kicks = 0;
  unreliable.box.mp.kick = () => { if (++kicks === 1) throw new Error('disconnected during sweep'); };
  unreliable.sweep(Date.now() + 6000);
  unreliable.sweep(Date.now() + 12000);
  unreliable.sweep(Date.now() + 18000);
  yes('a failed disconnect retries once the engine is available and then stops', kicks === 2);
  const renewal = mint({ p: 700, s: 'dev', i: now, x: now + 600000, k: 1 });
  const keepOnly = { ...good, proof: { pass: renewal, mac: macOf(ownKey(renewal), N1) } };
  const newGame = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  yes('a pass limited to keeping a running game cannot admit a new game',
      begin(newGame, keepOnly) === -1 && answer(newGame, keepOnly) === 0);
  yes('a renewal from the earlier build says to update', keepOnly.refusal === 'update');
  const invalid = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
  for (const item of [old, forged, mint({ p: 700, s: 'main', i: now, x: now + 600000 })]) {
    const e = { ...good, proof: { pass: item, mac: macOf(ownKey(item), N1) } };
    yes('a refused pass gives out neither a profile nor an update prompt',
        begin(invalid, e) === -1 && answer(invalid, e) === 0 && !e.refusal);
  }
  // Run the pinned engine's two calls into the real hook as well. Some
  // hosted checks lay down only the gamemode and skip the engine checkout.
  const engine = path.join(ROOT, 'engine', 'skymp', 'skymp5-server', 'ts', 'systems', 'thornswoodLogin.ts');
  if (!fs.existsSync(engine)) {
    console.log('SKIP  the pinned engine login is not checked out here');
  } else {
    const source = fs.readFileSync(engine, 'utf8').replace(/^export /gm, '');
    const js = require('node:module').stripTypeScriptTypes(source, { mode: 'transform' });
    const Login = vm.runInNewContext(js + '\nThornswoodLogin', {}, { filename: engine });
    const game = rig({ thornswoodServer: 'dev', thornswoodRequirePass: true });
    const handed = [];
    const mp = game.box.mp;
    const nonces = [N1, N2, 'no-answer'];
    const login = new Login(mp, () => mp.onThornswoodLogin,
      (u, pid) => handed.push([u, pid]), () => {}, () => nonces.shift());
    yes('the engine sends the challenge without spawning the requested profile',
        login.login(7, 701) && game.packets[0][1].n === N1 && !handed.length);
    login.proof(7, good.proof);
    login.proof(7, good.proof);
    yes('the engine spawns only the signed profile, exactly once',
        JSON.stringify(handed) === '[[7,700]]');
    login.disconnect(7);
    game.guid = 'next-connection';
    login.login(7, 701);
    login.proof(7, good.proof);
    login.proof(7, fresh.proof);
    const refusals = () => game.packets.filter(x => x[1].customPacketType === 'thornswoodLoginRefused');
    yes('a refused connection gets one refusal and no character',
        handed.length === 1 && refusals().length === 1 && refusals()[0][0] === 7 && !refusals()[0][1].reason);
    login.disconnect(7);
    game.guid = 'new-occupant';
    login.login(7, 700);
    game.sweep(Date.now() + 10000);
    yes('the old refusal cannot end a new login on the same slot', !game.kicked.length);
    game.sweep(Date.now() + game.jp.grace + 1000);
    game.sweep(Date.now() + game.jp.grace + 7000);
    yes('the engine and gamemode together expire an unanswered login before spawn',
        handed.length === 1 && refusals().length === 2 && game.kicked.join() === '7');
    for (const [stamp, reason] of [[{ launcherVersion: '1.3.22' }, 'update'], [null, 'version-unavailable']]) {
      login.disconnect(7);
      nonces.push(N1);
      game.guid = 'next-' + reason;
      const start = refusals().length;
      login.login(7, 700);
      game.stamp = stamp;
      login.proof(7, good.proof);
      login.proof(7, good.proof);
      yes('only the new connection gets one ' + reason + ' message and no spawn',
          handed.length === 1 && JSON.stringify(refusals().slice(start)) ===
          JSON.stringify([[7, { customPacketType: 'thornswoodLoginRefused', reason }]]));
    }
    login.disconnect(7);
    const before = refusals().length;
    nonces.push(N2);
    game.guid = 'cold-start';
    login.login(7, 700);
    yes('a missing stamp returns the retry instruction without waiting three minutes',
        refusals().length === before + 1 && refusals()[before][1].reason === 'version-unavailable');
    game.stamp = { launcherVersion: '1.3.21' };
    login.proof(7, fresh.proof);
    yes('a late answer after the stamp comes back can neither spawn nor send a second refusal',
        handed.length === 1 && refusals().length === before + 1);
  }
  yes('neither the pass nor the key is ever written to the log',
      !r.logged.some(function (s) { return s.indexOf('jp1.') >= 0 || s.indexOf(ownKey(p)) >= 0; }));
}

try { fs.rmSync(PRIV, { recursive: true, force: true }); } catch (e) { }
console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
