// test-4800-mode-rate.js
//
//     node voice/tests/test-4800-mode-rate.js
//
// Issue #4800: voice mode changes were passed on with no limit on how often.
//
// Each { t: 'vmode' } a connection sent went to everybody in the room at
// once, so a client flipping between whisper and yell as fast as its socket
// goes made the service send every flip to every person there. A person
// changes mode by pressing a key.
//
// Now a profile's changes are passed on at most MODE_BURST (3) at once and
// one each MODE_REFILL_MS (250) after that. A change past that is held, and
// the position tick passes on the latest held one when there is room, so the
// room ends on the mode the speaker is in.
//
// This runs voice/voice-server.js in a temp folder on a port the system hands
// out, with real join tokens from a stand-in site, and stands in for the
// gamemode's position feed so two people share a room. VOICE= runs another
// copy of the service (main's, to see it fail).
//
//   A. one change is passed on at once: it reaches the other person before
//      their own next ping is answered;
//   B. 200 flips from one connection, as fast as it can send: the other
//      person is told a few, at the allowance's rate, never 200;
//   C. and the last one they are told is the mode the speaker ended on. The
//      three told at once end on yell, so without the held change passed on
//      by the tick, the room would stay on yell;
//   D. a quiet second later, one change goes out at once again.
//
// The waits are on pings: a socket's pong comes after everything the service
// sent that socket before it. Only C waits, for the tick that carries the
// held mode, and it is bounded; the two quiet seconds let the allowance
// fill again.
//
// Read only. Nothing outside the temp folder is touched.
'use strict';
const fs = require('fs');
const os = require('os');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const SERVER = process.env.VOICE || path.join(ROOT, 'voice', 'voice-server.js');

let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

const BOUND_MS = 15000;

function siteThatSaysYes() {
  return new Promise((ok) => {
    const site = http.createServer((req, res) => {
      req.resume();
      req.on('end', () => {
        if (req.method === 'POST' && req.url === '/api/play/owns') {
          res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
        } else {
          res.writeHead(404).end();
        }
      });
    });
    site.listen(0, '127.0.0.1', () => { site.unref(); ok('http://127.0.0.1:' + site.address().port); });
  });
}

/* Waits for srv's own "listening on ...:port" line and gives the port it
   names. Each copy starts on port 0, so the system gives it a port as it
   binds and no other process can take that port first (#7364). Given another
   port, it waits for that one. If the service stops first, the error says
   why, with what it printed. */
function listening(srv, port) {
  return new Promise((ok, bad) => {
    let out = '';
    const said = (d) => {
      out += d;
      const m = /\[voice\] listening on \S+:(\d+)/.exec(out);
      if (m && (port === 0 || Number(m[1]) === port)) { end(null, Number(m[1])); }
    };
    const more = (d) => { out += d; };
    const gone = (code) => end(new Error((/EADDRINUSE/.test(out) ? 'something else already holds port ' + port + ', so ' : '') +
                                         'the voice service stopped (exit ' + code + ') before it was listening. It printed:\n' + out));
    const late = setTimeout(() => end(new Error('the voice service did not say it was listening' + (port ? ' on ' + port : '') +
                                                ' within fifteen seconds. It printed:\n' + out)), 15000);
    function end(err, got) {
      clearTimeout(late);
      srv.stdout.removeListener('data', said);
      srv.stderr.removeListener('data', more);
      srv.removeListener('exit', gone);
      if (err) { bad(err); } else { ok(got); }
    }
    srv.stdout.on('data', said);
    srv.stderr.on('data', more);
    srv.on('exit', gone);
  });
}

async function service(site) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-4800-'));
  fs.copyFileSync(SERVER, path.join(dir, 'voice-server.js'));
  fs.copyFileSync(path.join(ROOT, 'voice', 'headlines.js'), path.join(dir, 'headlines.js'));
  const env = Object.assign({}, process.env, {
    THORNSWOOD_VOICE_PORT: '0',
    THORNSWOOD_VOICE_BIND: '127.0.0.1',
    THORNSWOOD_SITE: site,
    THORNSWOOD_CHAT_DIR: path.join(dir, 'chat')
  });
  const srv = spawn(process.execPath, ['voice-server.js'], { cwd: dir, env: env });
  const s = { dir: dir, port: 0, proc: srv, log: '' };
  srv.stdout.on('data', (d) => { s.log += d; });
  srv.stderr.on('data', (d) => { s.log += d; });
  s.port = await listening(srv, 0);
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

async function inWorld(s, pids) {
  const who = pids.map((pid, i) => ({ profileId: pid, actor: 0x14000 + pid, pos: [i * 70, 0, 0], angleZ: 0,
                                      cell: 'a room', name: 'Person ' + pid }));
  const r = await request(s, 'POST', '/positions', { who: who });
  if (r.status !== 204) throw new Error('/positions answered ' + r.status + ' ' + r.body);
}

async function joinToken(s, pid) {
  const r = await request(s, 'POST', '/token', { profileId: pid, ticket: 'a ticket the stand-in site takes' });
  let doc = null;
  try { doc = JSON.parse(r.body); } catch (e) { }
  if (r.status === 200 && doc && typeof doc.token === 'string') return doc.token;
  throw new Error('no token for profile ' + pid + ': ' + r.status + ' ' + r.body.slice(0, 200));
}

const opened = [];
async function page(s, pid) {
  const token = await joinToken(s, pid);
  return new Promise((ok) => {
    const ws = new WebSocket('ws://127.0.0.1:' + s.port + '/', ['thornswood', token]);
    opened.push(ws);
    const me = { pid: pid, ws: ws, open: false, welcomed: false, closed: false, peer: 0,
                 rosters: [], modes: [], pongs: 0 };
    const late = setTimeout(() => ok(me), BOUND_MS);
    ws.onopen = () => { me.open = true; ws.send(JSON.stringify({ t: 'join', profileId: pid, name: 'Person ' + pid })); };
    ws.onmessage = (ev) => {
      let m = null;
      try { m = JSON.parse(String(ev.data)); } catch (e) { return; }
      if (m.t === 'welcome') { me.welcomed = true; me.peer = m.peer; clearTimeout(late); ok(me); }
      if (m.t === 'peers') me.rosters.push(m.peers || []);
      if (m.t === 'vmode') me.modes.push({ from: Number(m.from), mode: m.mode, at: Date.now() });
      if (m.t === 'pong') me.pongs++;
    };
    ws.onclose = () => { me.closed = true; clearTimeout(late); ok(me); };
    ws.onerror = () => { if (!me.open) { me.closed = true; clearTimeout(late); ok(me); } };
  });
}

function send(me, msg) { me.ws.send(JSON.stringify(msg)); }

async function until(test, bound) {
  const end = Date.now() + (bound || BOUND_MS);
  while (!test() && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
  return test();
}
/* Everything the service sent this socket before now has arrived. */
async function settled(me) {
  const want = me.pongs + 1;
  send(me, { t: 'ping' });
  return until(() => me.pongs >= want);
}
const fromA = (b, a) => b.modes.filter((m) => m.from === a.peer);

const services = [];
function finish() {
  for (const ws of opened) { try { ws.close(); } catch (e) { } }
  for (const s of services) {
    const rm = () => { try { fs.rmSync(s.dir, { recursive: true, force: true }); } catch (e) { } };
    s.proc.once('exit', rm);
    try { s.proc.kill(); } catch (e) { }
    setTimeout(rm, 300).unref();
  }
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

(async () => {
  const site = await siteThatSaysYes();
  const s = await service(site);
  services.push(s);

  const a = await page(s, 101);
  const b = await page(s, 102);
  await inWorld(s, [101, 102]);
  const room = await until(() => {
    const r = b.rosters.length ? b.rosters[b.rosters.length - 1] : [];
    return r.some((row) => Number(row.profileId) === 101);
  });
  yes('Aela and Brand are both in the room', a.welcomed && b.welcomed && room);
  if (!room) { finish(); return; }

  // ------------------------------------------------ A. one change, at once
  send(a, { t: 'vmode', mode: 'whisper' });
  await settled(a);
  await settled(b);
  const one = fromA(b, a);
  yes('A one change reaches Brand at once, before his next ping is answered',
      one.length === 1 && one[0].mode === 'whisper', JSON.stringify(one));

  // Let the allowance fill again before the flood.
  await new Promise((r) => setTimeout(r, 1000));

  // ----------------------------------------------- B. 200 flips, fast
  const before = fromA(b, a).length;
  const started = Date.now();
  for (let i = 0; i < 200; i++) send(a, { t: 'vmode', mode: i % 2 ? 'whisper' : 'yell' });
  // The last one sent is whisper (i = 199).
  await settled(a);
  await settled(b);
  const sentFor = Date.now() - started;
  const atOnce = fromA(b, a).length - before;
  // MODE_BURST at once, plus one for each 250 ms the flood took to send.
  const allowed = 3 + Math.ceil(sentFor / 250) + 1;
  yes('B 200 flips from Aela reach Brand as a few, at the allowance, not 200 (' + atOnce + ' in ' + sentFor + ' ms, at most ' + allowed + ')',
      atOnce >= 1 && atOnce <= allowed, 'Brand was told ' + atOnce);

  // ------------------------------------------------ C. the last one wins
  const ended = await until(() => {
    const got = fromA(b, a);
    return got.length > 0 && got[got.length - 1].mode === 'whisper';
  }, 2000);
  await new Promise((r) => setTimeout(r, 600));
  await settled(b);
  const all = fromA(b, a);
  yes('C the last mode Brand is told is the one Aela ended on (whisper)',
      ended && all[all.length - 1].mode === 'whisper', JSON.stringify(all.slice(-3)));
  const total = all.length - before;
  const allowedTotal = 3 + Math.ceil((Date.now() - started) / 250) + 1;
  yes('  and the whole flood, held changes included, stayed inside the allowance (' + total + ', at most ' + allowedTotal + ')',
      total <= allowedTotal, 'Brand was told ' + total);

  // -------------------------------------- D. after a quiet second, at once
  await new Promise((r) => setTimeout(r, 1000));
  const quiet = fromA(b, a).length;
  send(a, { t: 'vmode', mode: 'yell' });
  await settled(a);
  await settled(b);
  const after = fromA(b, a).slice(quiet);
  yes('D a quiet second later, one change reaches Brand at once again',
      after.length === 1 && after[0].mode === 'yell', JSON.stringify(after));

  finish();
})().catch((e) => { fail++; console.log('FAIL  the harness itself threw: ' + String(e && e.stack || e).replace(/\n/g, '\n      ')); finish(); });
