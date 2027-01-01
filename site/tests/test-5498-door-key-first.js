'use strict';
/*
  test-5498-door-key-first.js

      node site/tests/test-5498-door-key-first.js

  #5498. A game server's pushes to /api/roster, /api/economy and /api/ledger
  (and their /dev forms) carried the door key only inside the JSON body, so
  the site read and parsed up to 12 MB from anybody before it could check it.
  The key now comes in the X-Thornswood-Key header, as the report and
  take-back doors have it, and is checked before the body is read.

  A copy of site\server.js runs on a spare port with a preload ahead of it
  that writes a line to a file each time the site parses a string over 1 MB,
  at the moment it parses it. Each door is sent a keyless 4 MB body: it is
  refused (401) and nothing that size was parsed. A keyed 4 MB push is
  parsed, so the spy is shown to see one, and each door still takes a small
  push that carries the key in the header.

  Nothing leaves the machine and every copy is under the temp folder.
*/
const fs = require('fs');
const os = require('os');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const siteFiles = require('../../tests/site-files');

const ROOT = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

const BOTKEY = crypto.randomBytes(16).toString('hex');
const sdir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-5498-'));
const SPY = path.join(sdir, 'parsed.log');
siteFiles.copy(sdir);
fs.mkdirSync(path.join(sdir, 'public'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'site', 'public', 'index.html'), path.join(sdir, 'public', 'index.html'));
fs.mkdirSync(path.join(sdir, 'data'), { recursive: true });
fs.writeFileSync(path.join(sdir, 'config.json'), JSON.stringify({
  password: crypto.randomBytes(12).toString('hex'),
  discord: { clientId: 'harness-client', clientSecret: 'harness-secret', botToken: 'harness-bot', guildId: '1', invite: '' },
  botKey: BOTKEY, admins: [], secret: crypto.randomBytes(16).toString('hex'), gameCheckPort: 1,
  onlineFile: path.join(sdir, 'online.json')
}, null, 2));

/* Loaded ahead of the site: nothing goes out over https, and every parse of
   a string over 1 MB is written down as it happens, before any answer. */
function spy() {
  const fs = require('fs');
  const https = require('https');
  const { EventEmitter } = require('events');
  const parse = JSON.parse;
  JSON.parse = function (text, reviver) {
    if (typeof text === 'string' && text.length > 1048576) fs.appendFileSync(process.env.TS_SPY, text.length + '\n');
    return parse.call(this, text, reviver);
  };
  function fake() {
    const req = new EventEmitter();
    req.setTimeout = () => req; req.destroy = () => { }; req.write = () => true;
    req.end = () => { setImmediate(() => req.emit('error', new Error('the harness lets no request leave this machine'))); };
    return req;
  }
  https.request = fake;
  https.get = function () { const r = fake(); r.end(); return r; };
}
fs.writeFileSync(path.join(sdir, 'spy.js'), '(' + spy.toString() + ')();\n');
const parsedBig = () => { try { return fs.readFileSync(SPY, 'utf8').split('\n').filter(Boolean).length; } catch (e) { return 0; } };

let PORT = 0;
function ask(where, headers, data) {
  return new Promise((done) => {
    const h = Object.assign({ 'content-type': 'application/json', 'content-length': data.length }, headers || {});
    const req = http.request({ host: '127.0.0.1', port: PORT, method: 'POST', path: where, headers: h, agent: false }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { text += d; });
      res.on('end', () => done({ status: res.statusCode, body: text }));
    });
    req.on('error', (e) => done({ status: 0, body: String(e) }));
    req.end(data);
  });
}
// Valid JSON, an object, just under the smallest door limit (4 MB).
const big = (o) => {
  const head = JSON.stringify(Object.assign({}, o, { pad: '' }));
  return Buffer.from(head.slice(0, -2) + 'x'.repeat(4 * 1024 * 1024 - 64 - head.length) + '"}');
};
const DOORS = ['/api/roster', '/dev/api/roster', '/api/economy', '/dev/api/economy', '/api/ledger', '/dev/api/ledger'];
const SMALL = {
  roster: (k) => ({ key: k, server: 'main', who: {} }),
  economy: (k) => ({ key: k, server: 'main', today: '2026-11-30', days: {} }),
  ledger: (k) => ({ key: k, server: 'main', rows: [] })
};

(async () => {
  const srv = spawn(process.execPath, ['-r', path.join(sdir, 'spy.js'), 'server.js'], {
    cwd: sdir,
    env: Object.assign({}, process.env, {
      THORNSWOOD_DOCS_PORT: '0', THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1', THORNSWOOD_DOCS_LOCAL: '1',
      THORNSWOOD_CHAT_DIR: path.join(sdir, 'chat'), TS_SPY: SPY
    })
  });
  let out = '';
  srv.stdout.on('data', (d) => { out += d; });
  srv.stderr.on('data', (d) => { out += d; });
  try {
    let up = false;
    try { PORT = (await siteFiles.listening(srv)).port; up = true; } catch (e) { /* it stopped first, and out says why */ }
    if (!up) throw new Error('the scratch site never came up:\n' + out);

    for (const door of DOORS) {
      const before = parsedBig();
      const r = await ask(door, {}, big({ key: BOTKEY, server: 'main' }));
      yes(door + ': a correct key only in the body is refused (' + r.status + ')', r.status === 401, r.body.slice(0, 200));
      yes('  and it was never parsed', parsedBig() === before, (parsedBig() - before) + ' parse(s) over 1 MB');
      const w = await ask(door, { 'X-Thornswood-Key': 'wrong' }, big({ key: BOTKEY, server: 'main' }));
      yes('  and nor is one with a wrong key in the header, whatever the body says (' + w.status + ')',
          w.status === 401 && parsedBig() === before);
    }

    const before = parsedBig();
    const k = await ask('/api/roster', { 'X-Thornswood-Key': BOTKEY }, big({ key: BOTKEY, server: 'main', who: {} }));
    yes('a keyed 4 MB push is taken (' + k.status + ')', k.status === 200, k.body.slice(0, 200));
    yes('  and the spy saw it parsed, so it would have seen the others', parsedBig() === before + 1);

    for (const door of DOORS) {
      const kind = door.split('/').pop();
      const body = SMALL[kind](undefined);
      delete body.key;
      const r = await ask(door, { 'X-Thornswood-Key': BOTKEY }, Buffer.from(JSON.stringify(body)));
      yes(door + ' takes a push with the key in the header only (' + r.status + ')', r.status === 200, r.body.slice(0, 200));
    }
  } catch (e) {
    fail++;
    console.log('FAIL  the harness threw: ' + String(e && e.stack ? e.stack : e).replace(/\n/g, '\n      '));
  } finally {
    if (srv.exitCode === null && srv.signalCode === null) { await new Promise((ok) => { srv.once('exit', ok); srv.kill(); }); }
    fs.rmSync(sdir, { recursive: true, force: true });
  }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
