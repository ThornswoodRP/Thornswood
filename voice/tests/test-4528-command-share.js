/*
  test-4528-command-share.js

      node voice/tests/test-4528-command-share.js

  Issue #4528: slash lines had no per-connection limit and all went into one
  queue of COMMAND_CAP (200). One connection sending them faster than the
  game server takes them filled it, and from then on everybody else's
  commands and plugin reports were refused for as long as it kept sending.

  Against the real service, spawned in a temp folder on a port of its own:

    A. one connection floods: it is held to its share (COMMAND_SHARE), the
       rest of its lines are refused, and it is told once;
    B. a second connection's command is still queued while the first
       floods, and it is what the game server's end (GET /commands?ack=1)
       hands out, with no refusal said to it;
    C. once the game server acknowledges them, the queue is empty and the
       first connection can queue again.

  Nothing here waits on a timer. Each socket's turn is ended by a plain line
  sent after its commands: the service sends a plain line back to everybody
  in the room, its sender too, and a socket's lines are handled in order, so
  once it is back every line before it was handled. VOICE points it at
  another copy of the service, which is how it was shown to fail on main.
*/
const REPO_DIR = require('path').join(__dirname, '..', '..');
const fs = require('fs');
const crypto = require('crypto');
const os = require('os');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');

const CR = String.fromCharCode(13);
const VOICE = process.env.VOICE || path.join(REPO_DIR, 'voice', 'voice-server.js');
const voiceSrc = fs.readFileSync(VOICE, 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + String(why).slice(0, 600).split('\n').join('\n      ') : '')); }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, ms) {
  const end = Date.now() + (ms || 3000);
  while (Date.now() < end) {
    if (await cond()) { return true; }
    await wait(25);
  }
  return false;
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-4528-'));
fs.copyFileSync(VOICE, path.join(dir, 'voice-server.js'));
fs.copyFileSync(path.join(path.dirname(VOICE), 'headlines.js'), path.join(dir, 'headlines.js'));
const KEY = crypto.randomBytes(32).toString('hex');
fs.writeFileSync(path.join(dir, 'token-key.txt'), KEY);
function tokenFor(pid) {
  const body = 'v2.' + pid + '.' + Date.now() + '.' + crypto.randomBytes(16).toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return body + '.' + crypto.createHmac('sha256', KEY).update(body).digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/* A port of this run's own (#1703), asked of nothing until the service has
   said it is listening there. */
function freePort(host) {
  return new Promise((ok, bad) => {
    const s = net.createServer();
    s.on('error', bad);
    s.listen(0, host, () => { const p = s.address().port; s.close(() => ok(p)); });
  });
}
function listening(srv, port) {
  return new Promise((ok, bad) => {
    let out = '';
    const said = (d) => {
      out += d;
      const m = /\[voice\] listening on \S+:(\d+)/.exec(out);
      if (m && Number(m[1]) === port) { end(null); }
    };
    const more = (d) => { out += d; };
    const gone = (code) => end(new Error((/EADDRINUSE/.test(out) ? 'something else already holds port ' + port + ', so ' : '') +
                                         'the voice service stopped (exit ' + code + ') before it was listening. It printed:\n' + out));
    const late = setTimeout(() => end(new Error('the voice service did not say it was listening on ' + port +
                                                ' within fifteen seconds. It printed:\n' + out)), 15000);
    function end(err) {
      clearTimeout(late);
      srv.stdout.removeListener('data', said);
      srv.stderr.removeListener('data', more);
      srv.removeListener('exit', gone);
      if (err) { bad(err); } else { ok(); }
    }
    srv.stdout.on('data', said);
    srv.stderr.on('data', more);
    srv.on('exit', gone);
  });
}
let PORT = 0, srv = null, srvLog = '', base = '';
async function startVoice() {
  PORT = await freePort('0.0.0.0');
  base = 'http://127.0.0.1:' + PORT;
  srv = spawn(process.execPath, ['voice-server.js'], {
    cwd: dir,
    env: Object.assign({}, process.env, {
      THORNSWOOD_VOICE_PORT: String(PORT), THORNSWOOD_SITE: '', THORNSWOOD_CHAT_DIR: path.join(dir, 'chat'),
    }),
  });
  srv.stdout.on('data', (d) => { srvLog += d; });
  srv.stderr.on('data', (d) => { srvLog += d; });
  await listening(srv, PORT);
}
async function queued() {
  try { const r = await fetch(base + '/health'); if (r.ok) { return (await r.json()).queuedCommands; } } catch (e) { }
  return -1;
}
async function getCommands() {
  const r = await fetch(base + '/commands?ack=1');
  try { return (await r.json()).commands || []; } catch (e) { return null; }
}
async function ack(ids) {
  const r = await fetch(base + '/commands/ack', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids: ids }),
  });
  try { return await r.json(); } catch (e) { return { status: r.status }; }
}

const sockets = [];
let marks = 0;
function join(profileId, name) {
  return new Promise((done, bad) => {
    const ws = new WebSocket('ws://127.0.0.1:' + PORT + '/', ['thornswood', tokenFor(profileId)]);
    const heard = [];
    sockets.push(ws);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', profileId: profileId, name: name }));
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'welcome') { done(who); }
      if (m.t === 'chat') { heard.push(m); }
    };
    ws.onerror = () => bad(new Error('could not join'));
    const who = {
      ws: ws, heard: heard,
      say: (text) => ws.send(JSON.stringify({ t: 'chat', text: text })),
      // From the server, to this socket alone.
      told: () => heard.filter((m) => m.from === 0 && m.name === 'Thornswood'),
      // The marker: a plain line, which comes back to its sender once every
      // line sent before it on this socket has been handled.
      settle: async () => {
        const mark = 'marker ' + (++marks);
        ws.send(JSON.stringify({ t: 'chat', text: mark }));
        return until(() => heard.some((m) => m.from !== 0 && m.text === mark), 15000);
      },
    };
  });
}

(async () => {
  try {
    await startVoice();
    const shareMatch = /const COMMAND_SHARE = (\d+);/.exec(voiceSrc);
    const SHARE = shareMatch ? Number(shareMatch[1]) : 0;
    const capMatch = /const COMMAND_CAP = (\d+);/.exec(voiceSrc);
    const CAP = capMatch ? Number(capMatch[1]) : 0;
    yes('one connection\'s share is a small part of the queue (' + SHARE + ' of ' + CAP + ')', SHARE > 4 && SHARE * 5 <= CAP);

    // ------------------------------------------------------------------ A --
    console.log('\nA. one connection floods:');
    const a = await join(4528, 'Flooder');
    const FLOOD = 300;
    for (let i = 1; i <= FLOOD; i++) { a.say('/flood ' + i); }
    yes('every line of the flood is handled', await a.settle());
    const held = await queued();
    yes('it holds only its share of the queue (' + held + ' waiting, its share ' + SHARE + ')', SHARE > 0 && held === SHARE);
    const toldA = a.told();
    yes('and it is told once that the rest were not run (' + toldA.length + ')',
        toldA.length === 1 && /faster than the server can take them/.test(String(toldA[0].text)), JSON.stringify(toldA));

    // ------------------------------------------------------------------ B --
    console.log('\nB. somebody else, while the first floods:');
    const b = await join(4529, 'Bystander');
    for (let i = FLOOD + 1; i <= FLOOD + 50; i++) { a.say('/flood ' + i); }
    b.say('/tp whiterun');
    yes('the flood goes on, and both turns are handled', (await a.settle()) && (await b.settle()));
    const refusedB = b.told();
    yes('the second connection is told no refusal', refusedB.length === 0, JSON.stringify(refusedB));
    const offered = await getCommands();
    const theirs = (offered || []).filter((c) => c.profileId === 4529);
    yes('its command is what the game server\'s end hands out (' + theirs.length + ' of ' + (offered || []).length + ')',
        theirs.length === 1 && theirs[0].text === '/tp whiterun' && theirs[0].name === 'Bystander');
    yes('beside the first connection\'s share and no more',
        !!offered && offered.filter((c) => c.profileId === 4528).length === SHARE && offered.length === SHARE + 1);
    yes('and nothing about whose share it is goes to the game server', !!offered && offered.every((c) => !('conn' in c)));

    // ------------------------------------------------------------------ C --
    console.log('\nC. once the game server has run them:');
    const done = await ack((offered || []).map((c) => c.id));
    yes('acknowledging them empties the queue', !!done && done.removed === SHARE + 1 && (await queued()) === 0);
    a.say('/flood again');
    yes('and the first connection can queue again', (await a.settle()) && (await queued()) === 1);
  } catch (e) {
    yes('the harness ran to the end: ' + (e && e.stack || e), false, srvLog);
  } finally {
    for (const s of sockets) { try { s.close(); } catch (e) { } }
    // The folder goes once the service has exited, and a folder that will
    // not go is a failure.
    if (srv && srv.exitCode === null && srv.signalCode === null) {
      await new Promise((r) => { srv.once('exit', r); srv.kill(); });
    }
    try { fs.rmSync(dir, { recursive: true, force: true }); }
    catch (e) { yes('the temp folder is removed (' + (e.code || e.message) + ')', false); }
  }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
