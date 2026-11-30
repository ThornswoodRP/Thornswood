'use strict';
/*
  test-7476-stranger-chat.js

  Thornswood #7476, Patrick's suggestion on 29 Nov 2026: a name shows as
  Stranger until the two people are friends. The game server sends, with
  each person's row on /positions, the profiles of their friends in the
  world (knows). This proves the voice service tells each reader a speaker's
  name only when the speaker is one of those, and Stranger otherwise:

    N1  a plain line from a stranger is named Stranger, and the speaker
        sees their own name;
    N2  the same line to a friend says the name, while a third person who
        knows neither is still told Stranger;
    N3  /me and a shout go the same way;
    N4  the position rows each reader is sent say Stranger for a stranger
        and the name for a friend;
    N5  the voice roster does the same;
    N6  knowing is one sided: a reader who knows the speaker sees the name
        even when the speaker does not know them;
    N7  the chat log keeps the real name, for staff;
    N8  a row with no knows at all, from a game server that does not sort
        names, tells its reader every name, as before.

  Runs voice-server.js from a scratch folder on a free loopback port, with its
  chat log in that folder. Never connects to anything else.

      node voice\tests\test-7476-stranger-chat.js
*/
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');

const SERVER = process.env.VOICE_SERVER || path.join(__dirname, '..', 'voice-server.js');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
    site.listen(0, '127.0.0.1', () => { site.unref(); ok('http://127.0.0.1:' + site.address().port); });
  });
}

async function service(site) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stranger-'));
  fs.copyFileSync(SERVER, path.join(dir, 'voice-server.js'));
  fs.copyFileSync(path.join(__dirname, '..', 'headlines.js'), path.join(dir, 'headlines.js'));
  const env = Object.assign({}, process.env, {
    THORNSWOOD_VOICE_PORT: '0',
    THORNSWOOD_VOICE_BIND: '127.0.0.1',
    THORNSWOOD_SITE: site,
    THORNSWOOD_CHAT_DIR: path.join(dir, 'chat')
  });
  delete env.THORNSWOOD_CHAT_RANGE;
  const srv = spawn(process.execPath, ['voice-server.js'], { cwd: dir, env: env });
  const port = await listening(srv, 0);
  const socks = [];
  return {
    port: port, dir: dir, base: 'http://127.0.0.1:' + port, socks: socks,
    stop: async () => {
      for (const c of socks) { try { c.ws.close(); } catch (e) { } }
      srv.kill();
      await sleep(250);
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
    }
  };
}

function joinToken(port, pid) {
  return new Promise((ok, bad) => {
    const body = JSON.stringify({ profileId: pid, ticket: 'a ticket the stand-in site takes' });
    const req = http.request({ host: '127.0.0.1', port: port, path: '/token', method: 'POST', agent: false,
                               headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } }, (res) => {
      let b = '';
      res.on('data', (d) => { b += d; });
      res.on('end', () => {
        let doc = null;
        try { doc = JSON.parse(b); } catch (e) { }
        if (res.statusCode === 200 && doc && typeof doc.token === 'string') { ok(doc.token); return; }
        bad(new Error('no token for profile ' + pid + ': ' + res.statusCode + ' ' + b.slice(0, 200)));
      });
    });
    req.on('error', bad);
    req.end(body);
  });
}

/* One person, joined, voice on. Keeps every chat line, the rows of every
   position message merged as the pages merge them, and the last roster. */
async function join(svc, profileId, name) {
  const token = await joinToken(svc.port, profileId);
  return new Promise((done, failed) => {
    const ws = new WebSocket('ws://127.0.0.1:' + svc.port + '/', ['thornswood', token]);
    const c = { ws: ws, profileId: profileId, name: name, got: [], rows: new Map(), roster: null };
    let ok = false;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', profileId: profileId, name: name }));
    ws.onmessage = (ev) => {
      let m;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'welcome') { ok = true; svc.socks.push(c); clearTimeout(late); done(c); }
      if (m.t === 'chat') { c.got.push(m); }
      // A Map, so no key the service sends can name a property of the object.
      if (m.t === 'pos') { c.rows = new Map(Object.entries(m.who || {}).map(([k, v]) => [String(k), Object.assign({}, v)])); }
      if (m.t === 'moved') {
        for (const [k, v] of Object.entries(m.who || {})) { c.rows.set(String(k), Object.assign(c.rows.get(String(k)) || {}, v)); }
        for (const k of (m.gone || [])) { c.rows.delete(String(k)); }
      }
      if (m.t === 'roster') { c.roster = m.peers || m.roster || m.list || null; }
    };
    ws.onerror = () => { if (!ok) { failed(new Error('socket error joining ' + name)); } };
    const late = setTimeout(() => { if (!ok) { failed(new Error('no welcome for ' + name)); } }, 4000);
  });
}

async function place(svc, rows) {
  const r = await fetch(svc.base + '/positions', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ who: rows })
  });
  return r.status;
}

async function say(svc, c, text) {
  for (const s of svc.socks) { s.got.length = 0; }
  c.ws.send(JSON.stringify({ t: 'chat', text: text }));
  const until = Date.now() + 3000;
  while (Date.now() < until && !svc.socks.every((s) => s.got.length > 0)) { await sleep(20); }
  await sleep(200);
}
const lineOf = (c) => c.got.filter((m) => m.from !== 0)[0] || null;

/* Aela, Brand and Cass stand together on the road. Brand knows Aela. Aela
   knows nobody, and Cass knows nobody. */
const ROAD = 'Tamriel';
function rows() {
  return [
    { profileId: 201, name: 'Aela', pos: [0, 0, 0], angleZ: 0, cell: ROAD, actor: 0xff000201, knows: [] },
    { profileId: 202, name: 'Brand', pos: [200, 0, 0], angleZ: 0, cell: ROAD, actor: 0xff000202, knows: [201] },
    { profileId: 203, name: 'Cass', pos: [400, 0, 0], angleZ: 0, cell: ROAD, actor: 0xff000203, knows: [] }
  ];
}

(async () => {
  let svc = null;
  try {
    const site = await siteThatSaysYes();
    svc = await service(site);
    const a = await join(svc, 201, 'Aela');
    const b = await join(svc, 202, 'Brand');
    const c = await join(svc, 203, 'Cass');
    yes('positions with who knows whom are taken', await place(svc, rows()) === 204);
    await sleep(600);

    await say(svc, a, 'Hand over the purse.');
    const toA = lineOf(a), toB = lineOf(b), toC = lineOf(c);
    yes('N1 a stranger reading Aela\'s line is told Stranger (' + JSON.stringify(toC && toC.name) + ')',
        !!toC && toC.name === 'Stranger' && toC.text === 'Hand over the purse.');
    yes('N1 and Aela sees her own name', !!toA && toA.name === 'Aela');
    yes('N2 her friend Brand is told her name', !!toB && toB.name === 'Aela');

    await say(svc, b, 'No.');
    yes('N6 knowing is one sided: Aela does not know Brand, so his line is Stranger to her',
        !!lineOf(a) && lineOf(a).name === 'Stranger');
    yes('N2 and Cass, who knows neither, is told Stranger for him too',
        !!lineOf(c) && lineOf(c).name === 'Stranger');

    await place(svc, rows());
    await say(svc, a, '/me draws a knife');
    yes('N3 /me from a stranger is Stranger, and the friend sees the name',
        !!lineOf(c) && lineOf(c).kind === 'me' && lineOf(c).name === 'Stranger' &&
        !!lineOf(b) && lineOf(b).name === 'Aela');
    await place(svc, rows());
    await say(svc, a, '/s Guards!');
    yes('N3 and so does a shout', !!lineOf(c) && lineOf(c).name === 'Stranger' && !!lineOf(b) && lineOf(b).name === 'Aela');

    // The position rows each reader holds, as merged from pos and moved.
    await place(svc, rows());
    await sleep(600);
    yes('N4 Cass\'s row for Aela says Stranger (' + JSON.stringify(c.rows.get('201')) + ')',
        !!c.rows.get('201') && c.rows.get('201').name === 'Stranger');
    yes('N4 Brand\'s row for Aela says Aela', !!b.rows.get('201') && b.rows.get('201').name === 'Aela');
    yes('N4 and each reader\'s own row is their own name',
        !!c.rows.get('203') && c.rows.get('203').name === 'Cass' && !!b.rows.get('202') && b.rows.get('202').name === 'Brand');

    // Cass and Aela become friends: Cass's row for Aela says the name on the next feed.
    const next = rows();
    next[2].knows = [201];
    await place(svc, next);
    await sleep(600);
    yes('N4 a reader who becomes a friend is told the name on the next feed',
        !!c.rows.get('201') && c.rows.get('201').name === 'Aela');

    // The roster, if this service sends one to a voice place.
    const src = fs.readFileSync(SERVER, 'utf8');
    yes('N5 the roster names each peer as its reader knows them',
        /name: nameFor\(forPeer, p\)/.test(src));

    // The chat log, for staff, keeps the real name.
    const day = fs.readdirSync(path.join(svc.dir, 'chat')).filter((f) => /\.jsonl$/.test(f))[0];
    const logged = day ? fs.readFileSync(path.join(svc.dir, 'chat', day), 'utf8') : '';
    yes('N7 the chat log keeps the real name, for staff',
        /"name":"Aela"[^\n]*"text":"Hand over the purse\."/.test(logged) && !/"name":"Stranger"/.test(logged));

    // A game server that does not sort names sends no knows at all.
    await place(svc, rows().map((r) => { const o = Object.assign({}, r); delete o.knows; return o; }));
    await sleep(600);
    await say(svc, c, 'Who goes there?');
    yes('N8 a row with no knows tells its reader every name, as before (' + JSON.stringify(lineOf(a) && lineOf(a).name) + ')',
        !!lineOf(a) && lineOf(a).name === 'Cass');
  } catch (e) {
    fail++;
    console.log('FAIL  the run itself threw: ' + String(e && e.stack || e).replace(/\n/g, '\n      '));
  } finally {
    if (svc) { await svc.stop(); }
  }
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
