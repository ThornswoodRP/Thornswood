'use strict';
/*
  test-7921-ticket-key-first.js

      node site/tests/test-7921-ticket-key-first.js

  #7921. The bot files tickets on /api/ticket with the door key, which came
  only inside the JSON body, so the site read and parsed up to 40 KB from
  anybody before it could check it. The key now comes in the
  X-Thornswood-Key header, as the game servers' doors have it (#5498), and
  is checked before the body is read.

  A copy of site\server.js runs on a spare port with a preload ahead of it
  that writes a line to a file each time the site parses a string over
  16 KB, at the moment it parses it. A keyless body just under the 40 KB the
  door takes is refused (401) and was never parsed, and so is one with a
  wrong key in the header and the right one in the body. A keyed one is
  parsed, so the spy is shown to see one, and a ticket with the key in the
  header only lands in the inbox.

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
const sdir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-7921-'));
const SPY = path.join(sdir, 'parsed.log');
const BIG = 16384;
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
   a string over 16 KB is written down as it happens, before any answer. */
function spy() {
  const fs = require('fs');
  const https = require('https');
  const { EventEmitter } = require('events');
  const parse = JSON.parse;
  const over = Number(process.env.TS_SPY_OVER);
  JSON.parse = function (text, reviver) {
    if (typeof text === 'string' && text.length > over) fs.appendFileSync(process.env.TS_SPY, text.length + '\n');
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
// How many times a string of exactly this many characters was parsed: the
// body itself, never the inbox file the site reads as it saves.
const parsedOf = (n) => { try { return fs.readFileSync(SPY, 'utf8').split('\n').filter((l) => Number(l) === n).length; } catch (e) { return 0; } };

let PORT = 0;
function ask(headers, data) {
  return new Promise((done) => {
    const h = Object.assign({ 'content-type': 'application/json', 'content-length': data.length }, headers || {});
    const req = http.request({ host: '127.0.0.1', port: PORT, method: 'POST', path: '/api/ticket', headers: h, agent: false }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { text += d; });
      res.on('end', () => done({ status: res.statusCode, body: text }));
    });
    req.on('error', (e) => done({ status: 0, body: String(e) }));
    req.end(data);
  });
}
// Valid JSON, a ticket, just under the 40000 bytes this door takes.
const big = (o) => {
  const head = JSON.stringify(Object.assign({ kind: 'help', title: 'a ticket' }, o, { detail: '' }));
  return Buffer.from(head.slice(0, -2) + 'x'.repeat(40000 - 64 - head.length) + '"}');
};
const INBOX = path.join(sdir, 'data', 'for-bot', 'inbox.json');
const inbox = () => { try { return JSON.parse(fs.readFileSync(INBOX, 'utf8')); } catch (e) { return []; } };

(async () => {
  const srv = spawn(process.execPath, ['-r', path.join(sdir, 'spy.js'), 'server.js'], {
    cwd: sdir,
    env: Object.assign({}, process.env, {
      THORNSWOOD_DOCS_PORT: '0', THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1', THORNSWOOD_DOCS_LOCAL: '1',
      THORNSWOOD_CHAT_DIR: path.join(sdir, 'chat'), TS_SPY: SPY, TS_SPY_OVER: String(BIG)
    })
  });
  let out = '';
  srv.stdout.on('data', (d) => { out += d; });
  srv.stderr.on('data', (d) => { out += d; });
  try {
    let up = false;
    try { PORT = (await siteFiles.listening(srv)).port; up = true; } catch (e) { /* it stopped first, and out says why */ }
    if (!up) throw new Error('the scratch site never came up:\n' + out);

    let before = parsedBig();
    const r = await ask({}, big({}));
    yes('a keyless ticket of 40 KB is refused (' + r.status + ')', r.status === 401, r.body.slice(0, 200));
    yes('  and it was never parsed', parsedBig() === before, (parsedBig() - before) + ' parse(s) over 16 KB');
    const w = await ask({ 'X-Thornswood-Key': 'wrong' }, big({ key: BOTKEY }));
    yes('  and nor is one with a wrong key in the header, whatever the body says (' + w.status + ')',
        w.status === 401 && parsedBig() === before);
    yes('  and neither went in the inbox', inbox().length === 0);

    const keyed = big({ key: BOTKEY });
    before = parsedOf(keyed.length);
    const k = await ask({ 'X-Thornswood-Key': BOTKEY }, keyed);
    yes('a keyed ticket of 40 KB is taken (' + k.status + ')', k.status === 200, k.body.slice(0, 200));
    yes('  and the spy saw it parsed, so it would have seen the others', parsedOf(keyed.length) === before + 1);

    const s = await ask({ 'X-Thornswood-Key': BOTKEY },
      Buffer.from(JSON.stringify({ kind: 'help', title: 'key in the header only', detail: 'd', by: 'tester', discordId: '1' })));
    yes('a ticket with the key in the header only is taken (' + s.status + ')', s.status === 200, s.body.slice(0, 200));
    yes('  and it is in the inbox', inbox().some((t) => t.title === 'key in the header only'));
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
