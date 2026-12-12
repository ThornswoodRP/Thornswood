// test-4532-signal-flood.js
//
//     node voice/tests/test-4532-signal-flood.js
//
// Issue #4532: the voice service passed offers and candidates on at any size
// up to its one-megabyte frame and at any rate, and what is sent to a page
// waits in that page's own queue. A burst of near-megabyte offers aimed at
// one person filled their queue past QUEUE_CEILING, and the service closed
// the person who was sent them (voice, or the game's chat socket, which is
// on the roster too) while the sender stayed. Now an offer or candidate past
// a size near a real one goes nowhere, and what one profile passes on comes
// out of an allowance (AND HOW MUCH OF IT, HOW FAST in voice-server.js).
//
// Against the real service in a temp folder on a port the system hands out,
// with real join tokens (a stand-in site says yes) and the gamemode's
// position feed stood in for, five times a second as it sends it, so the
// three people stand together in one cell and each has the others in reach:
//
//   A  one sender bursts two dozen offers of 900,000 characters at one
//      person: that person stays connected and is sent none of them;
//   B  another sends two hundred offers of 30,000 characters, each under the
//      size limit: that person stays connected, is sent no more than the
//      allowance holds, and the service log says it held the sender back;
//   C  a real offer from the first sender still reaches them.
//
// Each burst ends on a ping from the sender, answered after every message
// it sent before it was handled. VOICE points it at another copy of the
// service, which is how it was shown to fail on main. Read only apart from
// its temp folder.
const fs = require('fs');
const os = require('os');
const net = require('net');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const SERVER = process.env.VOICE || path.join(ROOT, 'voice', 'voice-server.js');

let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + String(why).slice(0, 600).split('\n').join('\n      ') : '')); }
}
const BOUND_MS = 15000;

/* The site, as far as the service asks it anything: every ticket owns its profile. */
function siteThatSaysYes() {
  return new Promise((ok) => {
    const site = http.createServer((req, res) => {
      req.resume();
      req.on('end', () => {
        if (req.method === 'POST' && req.url === '/api/play/owns') {
          res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
        } else { res.writeHead(404).end(); }
      });
    });
    site.listen(0, '127.0.0.1', () => { site.unref(); ok({ url: 'http://127.0.0.1:' + site.address().port, site: site }); });
  });
}
function freePort() {
  return new Promise((ok, bad) => {
    const s = net.createServer();
    s.on('error', bad);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); });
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
async function service(site) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-4532-'));
  fs.copyFileSync(SERVER, path.join(dir, 'voice-server.js'));
  fs.copyFileSync(path.join(path.dirname(SERVER), 'headlines.js'), path.join(dir, 'headlines.js'));
  const port = await freePort();
  const env = Object.assign({}, process.env, {
    THORNSWOOD_VOICE_PORT: String(port), THORNSWOOD_VOICE_BIND: '127.0.0.1',
    THORNSWOOD_SITE: site, THORNSWOOD_CHAT_DIR: path.join(dir, 'chat'),
  });
  const srv = spawn(process.execPath, ['voice-server.js'], { cwd: dir, env: env });
  const s = { dir: dir, port: port, proc: srv, log: '' };
  srv.stdout.on('data', (d) => { s.log += d; });
  srv.stderr.on('data', (d) => { s.log += d; });
  await listening(srv, port);
  return s;
}
function request(s, method, route, body) {
  return new Promise((ok, bad) => {
    const data = body == null ? '' : JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port: s.port, path: route, method: method, agent: false,
                               headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } }, (res) => {
      let b = '';
      res.on('data', (d) => { b += d; });
      res.on('end', () => { ok({ status: res.statusCode, body: b }); });
    });
    req.on('error', bad);
    req.end(data);
  });
}
/* The gamemode's position feed, five times a second like the gamemode's,
   since a view goes stale after three seconds without it. */
let rows = [];
let feeding = null;
async function inWorld(s, now) {
  rows = now.map((r) => ({ profileId: r.pid, actor: 0x14000 + r.pid, pos: r.pos, angleZ: 0,
                           cell: r.cell, name: 'Person ' + r.pid, party: '' }));
  const r = await request(s, 'POST', '/positions', { who: rows });
  if (r.status !== 204) throw new Error('/positions answered ' + r.status + ' ' + r.body);
  if (!feeding) feeding = setInterval(() => { request(s, 'POST', '/positions', { who: rows }).catch(() => { }); }, 200);
}
async function joinToken(s, pid) {
  const r = await request(s, 'POST', '/token', { profileId: pid, ticket: 'a ticket the stand-in site takes' });
  let doc = null;
  try { doc = JSON.parse(r.body); } catch (e) { }
  if (r.status === 200 && doc && typeof doc.token === 'string') return doc.token;
  throw new Error('no token for profile ' + pid + ': ' + r.status + ' ' + r.body.slice(0, 200));
}
const opened = [];
/* One page's socket, resolved once welcomed. Keeps its last roster, the sdp
   it was sent, and how many pongs came back. */
async function page(s, pid) {
  const token = await joinToken(s, pid);
  return new Promise((ok) => {
    const ws = new WebSocket('ws://127.0.0.1:' + s.port + '/', ['thornswood', token]);
    opened.push(ws);
    const me = { pid: pid, ws: ws, welcomed: false, closed: false, peer: 0, roster: null, sdp: [], pongs: 0 };
    const late = setTimeout(() => ok(me), BOUND_MS);
    ws.onopen = () => { ws.send(JSON.stringify({ t: 'join', profileId: pid, name: 'Person ' + pid })); };
    ws.onmessage = (ev) => {
      let m = null;
      try { m = JSON.parse(String(ev.data)); } catch (e) { return; }
      if (m.t === 'welcome') { me.welcomed = true; me.peer = m.peer; clearTimeout(late); ok(me); }
      if (m.t === 'peers') me.roster = m.peers;
      if (m.t === 'sdp') me.sdp.push(m);
      if (m.t === 'pong') me.pongs++;
    };
    ws.onclose = () => { me.closed = true; clearTimeout(late); ok(me); };
    ws.onerror = () => { };
  });
}
function send(me, msg) { me.ws.send(JSON.stringify(msg)); }
async function until(test) {
  const end = Date.now() + BOUND_MS;
  while (!test() && Date.now() < end) await new Promise((r) => setTimeout(r, 25));
  return test();
}
function onRoster(me, other) { return !!me.roster && me.roster.some((r) => r.peer === other.peer); }
/* The marker: a ping, answered once everything the page sent before it was
   handled, or the page closed. */
async function settled(me) {
  const n = me.pongs;
  if (!me.closed) send(me, { t: 'ping' });
  return until(() => me.pongs > n || me.closed);
}

(async () => {
  let s = null, site = null;
  try {
    site = await siteThatSaysYes();
    s = await service(site.url);
    const src = fs.readFileSync(SERVER, 'utf8');
    const num = (name) => Number((new RegExp('const ' + name + ' = (?:[^;]*\\|\\| )?(\\d+);').exec(src) || [])[1]) || 0;
    const SDP_CHARS = num('SIGNAL_SDP_CHARS'), UNIT = num('SIGNAL_UNIT'), BURST = num('SIGNAL_BURST');
    const CEILING = 1024 * 1024;
    yes('the service names a size for an offer and an allowance (' + SDP_CHARS + ' characters, ' + BURST + ' of ' + UNIT + ' bytes)',
        SDP_CHARS >= 8192 && SDP_CHARS < 100000 && UNIT > 0 && BURST * UNIT <= CEILING / 2);

    await inWorld(s, [
      { pid: 301, pos: [0, 0, 0], cell: 'the inn' },
      { pid: 302, pos: [50, 0, 0], cell: 'the inn' },
      { pid: 303, pos: [0, 50, 0], cell: 'the inn' },
    ]);
    const a = await page(s, 301);
    const b = await page(s, 302);
    const c = await page(s, 303);
    yes('three voice pages are let in', a.welcomed && b.welcomed && c.welcomed);
    yes('and each has the others on its roster',
        await until(() => onRoster(a, b) && onRoster(b, a) && onRoster(c, b) && onRoster(b, c)));

    // ------------------------------------------------------------------ A --
    console.log('\nA. two dozen offers of 900,000 characters at one person:');
    const huge = 'v=0\r\n' + 'a=x-'.padEnd(900000, 'x');
    for (let i = 0; i < 24; i++) send(a, { t: 'sdp', to: b.peer, sdp: { type: 'offer', sdp: huge + i } });
    yes('the sender\'s burst is handled', await settled(a));
    yes('the person they were sent at is still connected', (await settled(b)) && !b.closed);
    yes('and was sent none of them (' + b.sdp.filter((m) => m.from === a.peer).length + ')',
        b.sdp.filter((m) => m.from === a.peer).length === 0);
    yes('the service closed nobody for a full queue', !/closed a connection whose queue passed/.test(s.log), s.log.slice(-600));

    // ------------------------------------------------------------------ B --
    console.log('\nB. two hundred offers under the size limit, as fast as they go:');
    const big = 'v=0\r\n' + 'a=x-'.padEnd(30000, 'y');
    for (let i = 0; i < 200; i++) send(c, { t: 'sdp', to: b.peer, sdp: { type: 'offer', sdp: big + i } });
    yes('the sender\'s burst is handled', await settled(c));
    yes('the person they were sent at is still connected', (await settled(b)) && !b.closed);
    const got = b.sdp.filter((m) => m.from === c.peer).length;
    const most = Math.ceil(BURST * UNIT / 30000) + 2;
    yes('and was sent no more than the allowance holds (' + got + ' of 200, at most ' + most + ')', got > 0 && got <= most);
    yes('the service log says it held the sender back, once',
        (s.log.match(new RegExp('held back signalling from peer ' + c.peer + ' ', 'g')) || []).length === 1, s.log.slice(-600));
    yes('and closed nobody for a full queue', !/closed a connection whose queue passed/.test(s.log));

    // ------------------------------------------------------------------ C --
    console.log('\nC. a real offer after it:');
    send(a, { t: 'sdp', to: b.peer, sdp: { type: 'offer', sdp: 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n' } });
    send(a, { t: 'ice', to: b.peer, candidate: { candidate: 'candidate:1 1 udp 2122260223 192.0.2.9 50000 typ host', sdpMid: '0', sdpMLineIndex: 0 } });
    yes('the first sender\'s real offer reaches them',
        (await settled(a)) && (await until(() => b.sdp.some((m) => m.from === a.peer && /m=audio/.test(m.sdp.sdp)))));
    yes('both are still connected', !a.closed && !b.closed && !c.closed);
  } catch (e) {
    yes('the harness ran to the end: ' + (e && e.stack || e), false, s ? s.log : '');
  } finally {
    if (feeding) clearInterval(feeding);
    for (const ws of opened) { try { ws.close(); } catch (e) { } }
    // The folder goes once the service has exited, and a folder that will
    // not go is a failure.
    if (s) {
      if (s.proc.exitCode === null && s.proc.signalCode === null) {
        await new Promise((r) => { s.proc.once('exit', r); s.proc.kill(); });
      }
      try { fs.rmSync(s.dir, { recursive: true, force: true }); }
      catch (e) { yes('the temp folder is removed (' + (e.code || e.message) + ')', false); }
    }
    if (site) site.site.close();
  }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
