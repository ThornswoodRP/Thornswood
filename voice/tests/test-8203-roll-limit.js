/*
  test-8203-roll-limit.js

      node voice\tests\test-8203-roll-limit.js

  Issue #8203. The chat limit (chatAllow) was asked only after the slash
  branch, so no command was ever counted. That is right for the plugins'
  gameplay reports (/chopped, /place), but /roll and /r are commands the
  gamemode tells to everybody near the roller, so one socket could send rolls
  at a room as fast as it liked while its /ooc was held at five.

  Against the real service spawned in a temp folder on a loopback port of its
  own, with the chat limit's refill set long so a burst cannot earn more:

    A  twelve rolls at once: five reach the gamemode's queue (the limit's
       burst), the sender is told to slow down, and the held ones are not in
       the chat log;
    B  rolls and /ooc spend the one allowance: three /ooc, then four rolls,
       and two of the rolls go;
    C  past the limit, /R in capitals is held as well, and a command that
       reaches nobody (/chopped, /rollx) still goes to the gamemode;
    D  the words the service counts are the gamemode's: staff.ts's
       SILENCED_WORDS, and the words its roll branch answers in teleport.ts.

  VOICE points it at another copy of voice-server.js (its headlines.js
  beside it), which is how it was shown to fail on main. Read only apart from
  its own temp folder.
*/
const fs = require('fs');
const crypto = require('crypto');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const REPO_DIR = path.join(__dirname, '..', '..');
const VOICE = process.env.VOICE || path.join(REPO_DIR, 'voice', 'voice-server.js');
const STAFF = path.join(REPO_DIR, 'game', 'gamemode', 'staff.ts');
const TELEPORT = path.join(REPO_DIR, 'game', 'gamemode', 'teleport.ts');

let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + String(why).slice(0, 1500).split('\n').join('\n      ') : '')); }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, ms) {
  const end = Date.now() + (ms || 3000);
  while (Date.now() < end) { if (await cond()) return true; await wait(25); }
  return false;
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-8203-'));
fs.copyFileSync(VOICE, path.join(dir, 'voice-server.js'));
fs.copyFileSync(path.join(path.dirname(VOICE), 'headlines.js'), path.join(dir, 'headlines.js'));
const KEY = crypto.randomBytes(32).toString('hex');
fs.writeFileSync(path.join(dir, 'token-key.txt'), KEY);
const CHAT_DIR = path.join(dir, 'chat');
function tokenFor(pid) {
  const body = 'v2.' + pid + '.' + Date.now() + '.' + crypto.randomBytes(16).toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return body + '.' + crypto.createHmac('sha256', KEY).update(body).digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/* Waits for srv's own "listening on ...:port" line and gives the port it
   names. Each copy starts on port 0, so the system gives it a port as it
   binds and no other process can take that port first (#7364). Given another
   port, it waits for that one. If the service stops first, the error says
   why, with what it printed. It keeps no clock of its own (#7859): the
   harness's clock stops a service that never speaks. */
function listening(srv, port) {
  return new Promise((ok, bad) => {
    let out = '';
    const said = (d) => { out += d; const m = /\[voice\] listening on \S+:(\d+)/.exec(out); if (m && (port === 0 || Number(m[1]) === port)) { end(null, Number(m[1])); } };
    const more = (d) => { out += d; };
    const gone = (code) => end(new Error((/EADDRINUSE/.test(out) ? 'something else already holds port ' + port + ', so ' : '') +
                                         'the voice service stopped (exit ' + code + ') before it was listening. It printed:\n' + out));
    function end(err, got) {
      srv.stdout.removeListener('data', said); srv.stderr.removeListener('data', more); srv.removeListener('exit', gone);
      if (err) { bad(err); } else { ok(got); }
    }
    srv.stdout.on('data', said); srv.stderr.on('data', more); srv.on('exit', gone);
  });
}

let PORT = 0, srv = null, srvLog = '';
const sockets = [];
/* Join the room as somebody, and keep everything the service sends them. */
function join(profileId, name) {
  return new Promise((done, bad) => {
    const ws = new WebSocket('ws://127.0.0.1:' + PORT + '/', ['thornswood', tokenFor(profileId)]);
    const got = [];
    let peer = 0;
    sockets.push(ws);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', profileId: profileId, name: name }));
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      got.push(m);
      if (m.t === 'welcome') {
        peer = m.peer;
        done({ got: got, peer: () => peer, send: (o) => ws.send(JSON.stringify(o)) });
      }
    };
    ws.onerror = () => bad(new Error('could not join'));
    ws.addEventListener('close', (ev) => bad(new Error('the socket closed (code ' + ev.code + ') before its welcome')));
  });
}
function logged() {
  const out = [];
  if (!fs.existsSync(CHAT_DIR)) return out;
  for (const f of fs.readdirSync(CHAT_DIR)) {
    if (!/\.jsonl$/.test(f)) continue;
    for (const line of fs.readFileSync(path.join(CHAT_DIR, f), 'utf8').split('\n')) {
      if (!line) continue;
      try { out.push(JSON.parse(line)); } catch (e) { }
    }
  }
  return out;
}

(async function main() {
  try {
    srv = spawn(process.execPath, ['voice-server.js'], {
      cwd: dir,
      env: Object.assign({}, process.env, {
        THORNSWOOD_VOICE_PORT: '0', THORNSWOOD_SITE: '', THORNSWOOD_CHAT_DIR: CHAT_DIR,
        // Five at once and nothing earned back while this runs, so what is
        // counted below is the limit and not the clock.
        THORNSWOOD_CHAT_BURST: '5', THORNSWOOD_CHAT_REFILL_MS: '600000'
      })
    });
    srv.stdout.on('data', (d) => { srvLog += d; });
    srv.stderr.on('data', (d) => { srvLog += d; });
    PORT = await listening(srv, 0);

    /* Everything queued for the gamemode so far. A read without ?ack=1
       empties the queue, so each part reads only its own. */
    const queued = [];
    async function collect() {
      const doc = await (await fetch('http://127.0.0.1:' + PORT + '/commands')).json();
      for (const c of doc.commands || []) queued.push(c);
      return queued;
    }
    const of = (pid) => queued.filter((c) => c.profileId === pid).map((c) => c.text);
    const slowedNotes = (s) => s.got.filter((m) => m.t === 'chat' && m.from === 0 && /^Slow down/.test(String(m.text))).length;
    const settle = async (s, pid, want) => {
      await until(async () => { await collect(); return slowedNotes(s) > 0 && of(pid).length >= want; }, 3000);
      await wait(300);
      await collect();
    };

    // ------------------------------------------------------------------ A --
    console.log('A. a burst of rolls is slowed by the chat limit:');
    const a = await join(8231, 'Aela');
    for (let i = 0; i < 12; i++) a.send({ t: 'chat', text: '/roll 20' });
    await settle(a, 8231, 5);
    yes('twelve rolls at once: five reach the gamemode (' + of(8231).length + ')', of(8231).length === 5, JSON.stringify(of(8231)));
    yes('and the sender is told to slow down, once (' + slowedNotes(a) + ')', slowedNotes(a) === 1);
    const aLogged = logged().filter((e) => e.kind === 'command' && e.profileId === 8231).length;
    yes('five rolls are in the chat log, and none held (' + aLogged + ')', aLogged === 5);
    yes('the service log says who was slowed', /\[voice\] slowed peer \d+ \(profile 8231/.test(srvLog), srvLog);

    // ------------------------------------------------------------------ B --
    console.log('\nB. rolls and /ooc spend the same allowance:');
    const b = await join(8232, 'Brynja');
    for (let i = 0; i < 3; i++) b.send({ t: 'chat', text: '/ooc line ' + i });
    for (let i = 0; i < 4; i++) b.send({ t: 'chat', text: '/r 6' });
    await settle(b, 8232, 2);
    const oocBack = b.got.filter((m) => m.t === 'chat' && m.from === b.peer() && m.kind === 'ooc').length;
    yes('the three /ooc lines go (' + oocBack + ')', oocBack === 3);
    yes('two of the four rolls after them go (' + of(8232).length + ')', of(8232).length === 2, JSON.stringify(of(8232)));
    yes('and the sender is told to slow down', slowedNotes(b) === 1);

    // ------------------------------------------------------------------ C --
    console.log('\nC. past the limit, only what reaches the room is held:');
    const before = of(8231).length;
    a.send({ t: 'chat', text: '/R 100' });
    a.send({ t: 'chat', text: '/ROLL 3d6' });
    a.send({ t: 'chat', text: '/chopped' });
    a.send({ t: 'chat', text: '/rollx 4' });
    await until(async () => { await collect(); return of(8231).length >= before + 2; }, 3000);
    await wait(300);
    await collect();
    const after = of(8231).slice(before);
    yes('/R and /ROLL in capitals are held', !after.some((t) => /^\s*\/r(oll)?\s/i.test(t)), JSON.stringify(after));
    yes('/chopped, which reaches nobody, still goes to the gamemode', after.indexOf('/chopped') >= 0, JSON.stringify(after));
    yes('/rollx, which the gamemode does not roll, is not counted', after.indexOf('/rollx 4') >= 0, JSON.stringify(after));
    yes('the sender is still told only once (' + slowedNotes(a) + ')', slowedNotes(a) === 1);

    // ------------------------------------------------------------------ D --
    console.log('\nD. the words the service counts are the gamemode\'s:');
    const heads = require(path.join(dir, 'headlines.js'));
    const mine = (heads.ROOM_COMMANDS || []).slice().sort();
    const staffSrc = fs.readFileSync(STAFF, 'utf8');
    const listed = (/var SILENCED_WORDS = \[([^\]]*)\]/.exec(staffSrc) || [])[1] || '';
    const silenced = [];
    listed.replace(/'([^']+)'/g, (m, w) => { silenced.push(w); return m; });
    yes('staff.ts has its list (' + silenced.join(' ') + ')', silenced.length > 0);
    yes('the service counts exactly those words (' + mine.join(' ') + ')', mine.join('|') === silenced.slice().sort().join('|'));
    const tele = fs.readFileSync(TELEPORT, 'utf8');
    const branch = (/if \((word === '[^']+'(?: \|\| word === '[^']+')*)\) \{\s*\n\s*if \(!needCharacter\(\)\) \{ return; \}\s*\n\s*var spec/.exec(tele) || [])[1] || '';
    const rolled = [];
    branch.replace(/'([^']+)'/g, (m, w) => { rolled.push(w); return m; });
    yes('teleport.ts rolls for ' + (rolled.join(' ') || 'nothing found'), rolled.length > 0);
    yes('and every word it rolls for is counted', rolled.length > 0 && rolled.every((w) => mine.indexOf(w) >= 0));
    yes('roomCommand reads the first word as the gamemode does',
        heads.roomCommand('/ROLL 20') && heads.roomCommand(' /r') && !heads.roomCommand('/rollx') &&
        !heads.roomCommand('roll 20') && !heads.roomCommand('') && !heads.roomCommand(null));
  } catch (e) {
    yes('the harness ran to the end: ' + (e && e.stack || e), false, srvLog);
  } finally {
    for (const s of sockets) { try { s.close(); } catch (e) { } }
    if (srv) srv.kill();
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { console.log('      the temp folder was not removed: ' + e.message); }
  }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
