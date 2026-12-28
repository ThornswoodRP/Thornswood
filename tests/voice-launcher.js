'use strict';
// voice-launcher.js
//
// The launcher's voice for the JavaScript harnesses. Since #4823 voice is C#
// in the launcher (launcher\app\VoiceSession.cs and the Voice*.cs beside it),
// not a page, so a harness that ran voice-host.html's script in node's vm runs
// this instead: tests\voice-launcher\VoiceDriver.csproj, which compiles the
// launcher's own voice files with a stand-in for the Windows audio, built here
// with the .NET 10 SDK on any machine and started once per launcher.
//
//   const VL = require('./voice-launcher');
//   const a = await VL.start({ clock: 'manual', wire: 'fake', jitter: 0.5 });
//   await a.send({ do: 'configure', profileId: 7, name: 'Aela', token: 't',
//                  base: 'https://example.invalid/voice' });
//   a.events            every line the driver wrote, in order
//   a.dials()           the sockets the session opened ({ n, url, protocols })
//   a.sent(n)           what it wrote to socket n
//   a.host(kind)        what it told the launcher, by kind (log, status, ...)
//   await a.until(fn, ms, what)   real clock: waits for fn(a) to hold
//   a.listeners.push(fn)          fn(event) as each line comes
//   await a.quit()
//
// With clock 'manual' every send resolves once the session has nothing left
// to do, so what it did is all in events; with 'real' it resolves once the
// call is made, and until() waits for the effect. The build goes to the
// machine's temp folder, one folder per set of sources, so a second harness
// starts at once and nothing is written into the repository.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');
const readline = require('readline');

const REPO = path.join(__dirname, '..');
const PROJ = path.join(__dirname, 'voice-launcher', 'VoiceDriver.csproj');

// What the driver is built from: its own files, the launcher's voice files it
// links, and the launcher's project, whose package versions it takes.
function sources() {
  const own = path.join(__dirname, 'voice-launcher');
  const list = [PROJ, path.join(REPO, 'launcher', 'app', 'Thornswood.csproj')]
    .concat(fs.readdirSync(own).filter((f) => /\.cs$/.test(f)).sort().map((f) => path.join(own, f)));
  const proj = fs.readFileSync(PROJ, 'utf8');
  const re = /<Compile Include="\.\.\/\.\.\/launcher\/app\/([^"]+)"/g;
  let m;
  while ((m = re.exec(proj))) { list.push(path.join(REPO, 'launcher', 'app', m[1])); }
  const res = /<EmbeddedResource Include="\.\.\/\.\.\/launcher\/([^"]+)"/g;
  while ((m = res.exec(proj))) { list.push(path.join(REPO, 'launcher', m[1])); }
  return list;
}

function findDotnet() {
  const tries = [];
  if (process.env.DOTNET) { tries.push(process.env.DOTNET); }
  if (process.env.DOTNET_ROOT) { tries.push(path.join(process.env.DOTNET_ROOT, os.platform() === 'win32' ? 'dotnet.exe' : 'dotnet')); }
  tries.push(path.join(os.homedir(), '.dotnet', os.platform() === 'win32' ? 'dotnet.exe' : 'dotnet'));
  if (os.platform() === 'win32') { tries.push(path.join(process.env.ProgramFiles || 'C:\\Program Files', 'dotnet', 'dotnet.exe')); }
  for (const t of tries) { if (fs.existsSync(t)) { return t; } }
  // On PATH.
  const r = cp.spawnSync(os.platform() === 'win32' ? 'where' : 'which', ['dotnet'], { encoding: 'utf8' });
  const hit = (r.stdout || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)[0];
  return hit || null;
}

let built = null;
/* Builds the driver once per set of sources; returns { dotnet, dll }. Throws,
   with the build's own words, when there is no SDK or the build fails: the
   launcher needs the same SDK, so a harness never passes without it. */
function build() {
  if (built) { return built; }
  const dotnet = findDotnet();
  if (!dotnet) { throw new Error('no .NET SDK (dotnet) on this machine: the launcher\'s voice is C# and needs it to run here (DOTNET names one)'); }
  const h = crypto.createHash('sha256');
  for (const f of sources()) { h.update(f.slice(REPO.length) + '\0'); h.update(fs.readFileSync(f)); }
  const key = h.digest('hex').slice(0, 16);
  const root = path.join(os.tmpdir(), 'thornswood-voice-driver', key);
  const dll = path.join(root, 'out', 'VoiceDriver.dll');
  if (!fs.existsSync(dll)) {
    // The gate runs several voice harnesses at once, and two builds into one
    // folder trip over each other's restore ("Cannot create a file when that
    // file already exists"). So each builds in a folder of its own and only a
    // finished build is renamed into place; when another harness's finished
    // build got there first, that one is used and this one is dropped.
    fs.mkdirSync(path.dirname(root), { recursive: true });
    const work = root + '.building-' + process.pid + '-' + crypto.randomBytes(4).toString('hex');
    // -p:EnableSourceControlManagerQueries=false: no question to git about the
    // checkout the project sits in (#5292, tests\Launcher-Csc.ps1 says why).
    const r = cp.spawnSync(dotnet, ['build', PROJ, '-c', 'Release', '-nologo', '-v', 'q', '--disable-build-servers',
      '-p:EnableSourceControlManagerQueries=false',
      '-o', path.join(work, 'out'), '-p:VoiceDriverObj=' + path.join(work, 'obj') + path.sep],
    { encoding: 'utf8', env: Object.assign({}, process.env, { DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1' }) });
    if (r.status !== 0 || !fs.existsSync(path.join(work, 'out', 'VoiceDriver.dll'))) {
      fs.rmSync(work, { recursive: true, force: true });
      throw new Error('the voice driver did not build:\n' + (r.stdout || '') + (r.stderr || '') + (r.error ? String(r.error) : ''));
    }
    try { fs.renameSync(work, root); }
    catch (e) { if (!fs.existsSync(dll)) { throw e; } }
    fs.rmSync(work, { recursive: true, force: true });
  }
  built = { dotnet: dotnet, dll: dll, root: root };
  return built;
}

/* One launcher's voice. opts: clock ('real' | 'manual'), wire ('ws' | 'fake'),
   jitter (0 to 1), tone (Hz), name (for messages). */
function start(opts) {
  opts = opts || {};
  const b = build();
  const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-voice-run-')), 'swallowed.log');
  const args = [b.dll, '--clock', opts.clock || 'real', '--wire', opts.wire || 'ws', '--log', log];
  if (opts.jitter !== undefined) { args.push('--jitter', String(opts.jitter)); }
  if (opts.tone !== undefined) { args.push('--tone', String(opts.tone)); }
  if (opts.words !== undefined) { args.push('--words', String(opts.words)); }
  const child = cp.spawn(b.dotnet, args, { stdio: ['pipe', 'pipe', 'pipe'] });
  let err = '';
  child.stderr.on('data', (d) => { err += d; });
  const me = {
    name: opts.name || 'launcher',
    events: [],
    child: child,
    seq: 0,
    waiters: [],
    listeners: [],
    exited: null,
    swallowed: function () { try { return fs.readFileSync(log, 'utf8'); } catch (e) { return ''; } },
    stderr: function () { return err; }
  };
  const lines = readline.createInterface({ input: child.stdout });
  lines.on('line', (l) => {
    let e;
    try { e = JSON.parse(l); } catch (x) { e = { ev: 'unreadable', line: l }; }
    me.events.push(e);
    for (const f of me.listeners) { f(e); }
    for (const w of me.waiters.slice()) { w(); }
  });
  child.on('exit', (code) => { me.exited = code; for (const w of me.waiters.slice()) { w(); } });

  /* Waits for fn() to hold, checked on every event; real-clock harnesses
     also call it on a timer, since a mixer's level is no event. */
  me.until = function (fn, ms, what) {
    return new Promise((ok, bad) => {
      let tick = null;
      const timer = setTimeout(() => { done(); bad(new Error(me.name + ': no ' + (what || 'answer') + ' within ' + ms + ' ms' + (err ? '\n' + err : ''))); }, ms);
      function check() {
        let v = false;
        try { v = fn(me); } catch (e) { v = false; }
        if (v) { done(); ok(v); } else if (me.exited !== null) { done(); bad(new Error(me.name + ': the driver stopped (' + me.exited + ')\n' + err)); }
      }
      function done() { clearTimeout(timer); if (tick) { clearInterval(tick); } const i = me.waiters.indexOf(check); if (i >= 0) { me.waiters.splice(i, 1); } }
      me.waiters.push(check);
      if (opts.poll !== false) { tick = setInterval(check, 50); }
      check();
    });
  };
  me.send = function (cmd) {
    const seq = ++me.seq;
    const from = me.events.length;
    child.stdin.write(JSON.stringify(Object.assign({ seq: seq }, cmd)) + '\n');
    return me.until(() => me.events.slice(from).some((e) => e.ev === 'done' && e.seq === seq), 60000, 'answer to ' + cmd.do)
      .then(() => me.events.slice(from));
  };
  me.dials = function () { return me.events.filter((e) => e.ev === 'dial'); };
  me.sent = function (n) { return me.events.filter((e) => e.ev === 'sent' && (n === undefined || e.n === n)).map((e) => e.msg); };
  me.closed = function (n) { return me.events.some((e) => e.ev === 'closed' && e.n === n); };
  me.host = function (kind) { return me.events.filter((e) => e.ev === 'host' && (!kind || e.kind === kind)).map((e) => e.text); };
  me.says = function (re) { return me.host('log').some((t) => re.test(t)); };
  me.hear = async function (tones) {
    const ev = await me.send({ do: 'hear', tones: tones });
    const h = ev.filter((e) => e.ev === 'heard')[0];
    return h ? h.levels : {};
  };
  me.quit = async function () {
    if (me.exited !== null) { return; }
    try { await me.send({ do: 'quit' }); } catch (e) { /* it stopped on its own, which exit below sees */ }
    await me.until(() => me.exited !== null, 5000, 'exit').catch(() => child.kill());
  };
  return me.until(() => me.events.some((e) => e.ev === 'ready'), 60000, 'start').then(() => me);
}

// ------------------------------------------------------------ the service
/*
  The real voice service for a launcher to join: voice\voice-server.js copied
  into a temp folder and started on port 0, so the system gives it a port of
  its own as it binds and nothing can take that port first (#1703, #7364),
  with a stand-in for the site that says every ticket owns its profile, so
  the service mints each join token itself, on its own clock (#1867, #1963).
  Nothing is asked of it until the service has said which port it took.

    const svc = await VL.service({ env: { THORNSWOOD_TURN_URL: ... } });
    svc.base            the https address a launcher is configured with; the
                        driver dials its wss as ws on loopback, which the
                        service takes as this machine, as from Caddy
    await svc.token(pid)
    await svc.feed([{ profileId, pos, angleZ, cell, name }])
    svc.log()           what it printed
    await svc.stop()
*/
function siteThatSaysYes() {
  return new Promise((ok) => {
    const site = require('http').createServer((req, res) => {
      req.resume();
      req.on('end', () => {
        if (req.method === 'POST' && req.url === '/api/play/owns') { res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}'); }
        else { res.writeHead(404).end(); }
      });
    });
    site.listen(0, '127.0.0.1', () => { site.unref(); ok({ url: 'http://127.0.0.1:' + site.address().port, server: site }); });
  });
}

/* A STUN server on 127.0.0.1 that answers a Binding request with the address
   it came from, as RFC 8489 has it (#10572). The voice service lists it as
   its STUN, so a launcher a harness runs asks for its own address here and
   never asks stun.l.google.com, which a machine with no way out cannot even
   name, and which a harness should not depend on anyway. */
function stunHere() {
  return new Promise((ok) => {
    const u = require('dgram').createSocket('udp4');
    u.on('message', (b, from) => {
      if (b.length < 20 || b.readUInt16BE(0) !== 0x0001 || b.readUInt32BE(4) !== 0x2112A442) { return; }
      const a = Buffer.alloc(12);
      a.writeUInt16BE(0x0020, 0);   // XOR-MAPPED-ADDRESS
      a.writeUInt16BE(8, 2);
      a.writeUInt8(0x01, 5);        // IPv4
      a.writeUInt16BE(from.port ^ 0x2112, 6);
      const ip = from.address.split('.').map(Number);
      for (let i = 0; i < 4; i++) { a.writeUInt8(ip[i] ^ b[4 + i], 8 + i); }
      const head = Buffer.alloc(20);
      head.writeUInt16BE(0x0101, 0); // Binding success
      head.writeUInt16BE(a.length, 2);
      b.copy(head, 4, 4, 20);        // the magic cookie and the request's transaction id
      u.send(Buffer.concat([head, a]), from.port, from.address);
    });
    u.bind(0, '127.0.0.1', () => { u.unref(); ok({ url: 'stun:127.0.0.1:' + u.address().port, close: () => { try { u.close(); } catch (e) { } } }); });
  });
}

async function service(opts) {
  opts = opts || {};
  const server = opts.server || process.env.VOICE || path.join(REPO, 'voice', 'voice-server.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-voice-svc-'));
  fs.copyFileSync(server, path.join(dir, 'voice-server.js'));
  fs.copyFileSync(path.join(REPO, 'voice', 'headlines.js'), path.join(dir, 'headlines.js'));
  const site = await siteThatSaysYes();
  const stun = await stunHere();
  let out = '';
  const srv = cp.spawn(process.execPath, ['voice-server.js'], {
    cwd: dir,
    env: Object.assign({}, process.env, {
      THORNSWOOD_VOICE_PORT: '0',
      THORNSWOOD_VOICE_BIND: '127.0.0.1',
      THORNSWOOD_SITE: site.url,
      THORNSWOOD_CHAT_DIR: path.join(dir, 'chat'),
      THORNSWOOD_STUN_URL: stun.url
    }, opts.env || {})
  });
  srv.stdout.on('data', (d) => { out += d; });
  srv.stderr.on('data', (d) => { out += d; });
  // Until it says its port or stops, with no clock of its own (#7859).
  const port = await new Promise((ok, bad) => {
    const look = () => { const m = /\[voice\] listening on \S+:(\d+)/.exec(out); if (m) { end(null, Number(m[1])); } };
    const gone = (code) => end(new Error('the voice service stopped (exit ' + code + ') before it was listening. It printed:\n' + out));
    function end(err, got) { srv.stdout.removeListener('data', look); srv.removeListener('exit', gone); if (err) { bad(err); } else { ok(got); } }
    srv.stdout.on('data', look);
    srv.on('exit', gone);
    look();
  });
  const http = require('http');
  function post(where, body) {
    return new Promise((ok, bad) => {
      const text = JSON.stringify(body);
      const req = http.request({ host: '127.0.0.1', port: port, path: where, method: 'POST', agent: false,
                                 headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) } }, (res) => {
        let b = '';
        res.on('data', (d) => { b += d; });
        res.on('end', () => ok({ status: res.statusCode, body: b }));
      });
      req.on('error', bad);
      req.end(text);
    });
  }
  let feeding = null;
  return {
    port: port,
    dir: dir,
    base: 'https://127.0.0.1:' + port,
    log: function () { return out; },
    post: post,
    token: async function (pid) {
      const r = await post('/token', { profileId: pid, ticket: 'a ticket the stand-in site takes' });
      let doc = null;
      try { doc = JSON.parse(r.body); } catch (e) { doc = null; }
      if (r.status !== 200 || !doc || typeof doc.token !== 'string') { throw new Error('the service minted no token for profile ' + pid + ': ' + r.status + ' ' + r.body.slice(0, 200)); }
      return doc.token;
    },
    // Who is in the world, as the gamemode says it: posted now, and posted
    // again five times a second until the next feed or stop, as the
    // gamemode's feed is. A position older than three seconds does not count,
    // and since #5516 a roster names only who is in view, so a feed posted
    // once would empty every roster three seconds later.
    feed: async function (who) {
      clearInterval(feeding);
      const r = await post('/positions', { who: who });
      if (r.status !== 204) { throw new Error('the service did not take the positions: ' + r.status + ' ' + r.body.slice(0, 200)); }
      feeding = setInterval(() => { post('/positions', { who: who }).catch(() => { /* the service is stopping */ }); }, 200);
    },
    stop: function () {
      clearInterval(feeding);
      return new Promise((ok) => {
        site.server.close();
        stun.close();
        const rm = () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* a file the service still held; the temp folder keeps it */ } ok(); };
        if (srv.exitCode !== null) { rm(); return; }
        srv.once('exit', rm);
        srv.kill();
      });
    }
  };
}

/*
  A launcher in the service's room, as Voice.cs runs one: configured with the
  service's address and a join token for its profile, and every later ask for
  a token answered with a fresh one from the service, as Voice.cs fetches it.
*/
async function join(svc, opts) {
  const l = await start({ clock: 'real', wire: 'ws', tone: opts.tone, name: opts.name });
  let seen = 0;
  l.child.stdout.on('data', () => {
    const asks = l.events.filter((e) => e.ev === 'host' && e.kind === 'token' && e.text === 'need').length;
    for (; seen < asks; seen++) {
      svc.token(opts.profileId).then((t) => l.send({ do: 'token', token: t }), (e) => l.send({ do: 'token', token: '', why: String(e.message) }));
    }
  });
  await l.send({ do: 'configure', profileId: opts.profileId, name: opts.name || '', token: await svc.token(opts.profileId), base: svc.base });
  return l;
}

/*
  A room this file answers in the service's place, for what the real service
  never sends but a session must still get right (a position table without
  your own row, a message from somebody who left): launchers on fake sockets
  with the real clock and real connections between them. Each socket is
  admitted and welcomed as that launcher's peer id (1, 2, ... in the order
  given), every token ask is answered, and each sdp and ice message is passed
  to the launcher it names, from its sender, as the service passes it. The
  roster, the positions and anything else are the harness's to say.

    const r = await VL.room([{ profileId: 1, name: 'Me', tone: 440 }, ...]);
    await r.say(0, { t: 'peers', peers: r.rows() });   // to the first
    await r.all({ t: 'pos', who: ... });                // to every one
    r.at(0)             that launcher
    await r.quit()
*/
async function room(list) {
  const members = [];
  for (let i = 0; i < list.length; i++) {
    const l = await start({ clock: 'real', wire: 'fake', tone: list[i].tone, name: list[i].name });
    members.push({ l: l, peer: i + 1, n: 0, opts: list[i] });
  }
  // Every roster the service sends carries its ICE list. A session keeps
  // the list it starts with, the public STUN, until a roster hands it one, so
  // a launcher's first roster here carries this room's STUN on 127.0.0.1
  // unless the harness names a list itself (#10572). Later rosters go as the
  // harness says them, so a roster with no list still tests keeping one.
  const stun = await stunHere();
  function sayTo(m, msg) {
    if (msg && msg.t === 'peers') {
      if (!m.toldIce && !('iceServers' in msg)) { msg = Object.assign({ iceServers: [{ urls: stun.url }] }, msg); }
      m.toldIce = true;
    }
    return m.n ? m.l.send({ do: 'say', n: m.n, msg: msg }) : Promise.resolve();
  }
  // Set as quit begins. Until then a command to a driver is answered before
  // anything written after it, so one sent here always settles; after it, a
  // candidate passed on to a launcher that has already quit would wait on a
  // driver that is gone, and nothing would be there to hear it fail.
  let closing = false;
  for (const m of members) {
    m.l.listeners.push((e) => {
      if (closing) { return; }
      if (e.ev === 'dial') {
        m.n = e.n;
        m.welcomed = m.l.send({ do: 'admit', n: e.n }).then(() => m.l.send({ do: 'say', n: e.n, msg: { t: 'welcome', peer: m.peer, profileId: m.opts.profileId } }));
      } else if (e.ev === 'host' && e.kind === 'token' && e.text === 'need') {
        m.l.send({ do: 'token', token: 'room-' + m.peer });
      } else if (e.ev === 'sent' && e.msg && (e.msg.t === 'sdp' || e.msg.t === 'ice')) {
        const to = members.filter((x) => x.peer === e.msg.to)[0];
        if (!to) { return; }
        const fwd = { t: e.msg.t, from: m.peer };
        if (e.msg.t === 'sdp') { fwd.sdp = e.msg.sdp; } else { fwd.candidate = e.msg.candidate; }
        sayTo(to, fwd);
      }
    });
    await m.l.send({ do: 'configure', profileId: m.opts.profileId, name: m.opts.name || '', token: 'room-' + m.peer, base: 'https://room.invalid/voice' });
  }
  await Promise.all(members.map((m) => m.l.until(() => m.l.sent(m.n).some((x) => x.t === 'join'), 15000, 'join')));
  // The service writes the welcome before anything else on a socket, so
  // nothing the harness says goes to one before its welcome has: a roster
  // ahead of it would find the session with no peer id of its own.
  await Promise.all(members.map((m) => m.welcomed));
  return {
    at: function (i) { return members[i].l; },
    peer: function (i) { return members[i].peer; },
    rows: function () { return members.map((m) => ({ peer: m.peer, profileId: m.opts.profileId, name: m.opts.name || '', mode: m.opts.mode || 'local' })); },
    say: function (i, msg) { return sayTo(members[i], msg); },
    all: function (msg) { return Promise.all(members.map((m) => sayTo(m, msg))); },
    quit: async function () { closing = true; for (const m of members) { await m.l.quit(); } stun.close(); }
  };
}

module.exports = { build: build, start: start, findDotnet: findDotnet, service: service, join: join, room: room };
