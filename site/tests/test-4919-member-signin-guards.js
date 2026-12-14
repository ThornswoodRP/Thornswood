'use strict';
/*
  test-4919-member-signin-guards.js

      node site/tests/test-4919-member-signin-guards.js

  Issue #4919. Four guards on the member sign in (POST /api/login,
  site/lib/serve.js, and the cookie secret in site/lib/config.js) could each
  be taken out with every site test still passing:

    A  while Discord sign in is set up, the member password is refused (403)
       and no member cookie is set, even when it is the right one;
    B  a config.json whose password is empty never lets an empty password
       in. This one is held twice: config.js gives a config with no
       password a random one, and /api/login refuses when no password is
       set, so B fails only when both are gone;
    C  a right password clears the growing wait (#1308): after it, the next
       full window starts that wait from 30 seconds again, not from where the
       guesses before it left it;
    D  while config.json will not parse, cookies are signed with a throwaway
       secret, so an admin cookie signed with the empty default secret is
       not taken.

  Against copies of the site in scratch folders on port 0, each told it is
  behind Caddy (THORNSWOOD_DOCS_LOCAL) and pointed at 127.0.0.1:1 for GitHub,
  so nothing leaves the machine. For C a preload moves the copy's clock
  forward by what clock.json says, so a ten minute window passes in a step,
  not a sleep. Each copy is stopped and waited for before its folder goes.
*/
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const siteFiles = require('../../tests/site-files');

const SITE_SRC = path.resolve(process.argv[2] || path.join(__dirname, '..', 'server.js'));
let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + String(why).slice(0, 600).split('\n').join('\n      ') : '')); }
}

/* The copy's clock: Date.now() plus the milliseconds in clock.json. */
function clockShift() {
  const fs = require('fs');
  const real = Date.now;
  Date.now = function () {
    let ahead = 0;
    try { ahead = Number(JSON.parse(fs.readFileSync(process.env.TS_CLOCK, 'utf8'))) || 0; } catch (e) { ahead = 0; }
    return real() + ahead;
  };
}

const copies = [];
/* A copy of the site with this config.json text, started on port 0. */
async function start(configText) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-4919-'));
  siteFiles.copy(dir, SITE_SRC);
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), configText);
  fs.writeFileSync(path.join(dir, 'clock.js'), '(' + clockShift.toString() + ')();\n');
  const clock = path.join(dir, 'clock.json');
  fs.writeFileSync(clock, '0');
  const srv = spawn(process.execPath, ['-r', path.join(dir, 'clock.js'), 'server.js'], {
    cwd: dir, stdio: ['ignore', 'pipe', 'pipe'],
    env: Object.assign({}, process.env, { THORNSWOOD_DOCS_PORT: '0', THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1',
      THORNSWOOD_DOCS_LOCAL: '1', TS_CLOCK: clock })
  });
  const copy = { dir: dir, srv: srv, out: '', port: 0, ahead: (ms) => fs.writeFileSync(clock, String(ms)) };
  copies.push(copy);
  srv.stdout.on('data', (d) => { copy.out += d; });
  srv.stderr.on('data', (d) => { copy.out += d; });
  copy.port = (await siteFiles.listening(srv)).port;
  return copy;
}
const config = (over) => JSON.stringify(Object.assign({
  password: 'harness-password-' + crypto.randomBytes(6).toString('hex'),
  discord: { clientId: '', clientSecret: '', botToken: '', guildId: '', invite: '' },
  botKey: crypto.randomBytes(16).toString('hex'), admins: [],
  secret: crypto.randomBytes(32).toString('hex'),
  gameCheckPort: 1, onlineFile: path.join(os.tmpdir(), 'ts-4919-online.json')
}, over || {}), null, 2);

function ask(copy, method, where, body, headers) {
  return new Promise((done) => {
    const text = body === undefined ? '' : JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port: copy.port, method: method, path: where, agent: false,
      headers: Object.assign({ 'content-type': 'application/json', 'content-length': Buffer.byteLength(text),
        origin: 'http://127.0.0.1:' + copy.port }, headers || {}) }, (res) => {
      let b = ''; res.setEncoding('utf8');
      res.on('data', (d) => { b += d; });
      res.on('end', () => done({ status: res.statusCode, headers: res.headers, body: b }));
    });
    req.on('error', (e) => done({ status: 0, headers: {}, body: String(e) }));
    req.setTimeout(10000, () => req.destroy(new Error('timed out')));
    req.end(text);
  });
}
const login = (copy, password) => ask(copy, 'POST', '/api/login', { password: password });
const memberCookie = (r) => [].concat(r.headers['set-cookie'] || []).some((c) => /^tw=[^;]/.test(c));
const retryOf = (r) => Number(r.headers['retry-after']);

(async () => {
  try {
    // ------------------------------------------------------------------ A --
    console.log('A. while Discord sign in is set up:');
    const pw = 'harness-password-a';
    const a = await start(config({ password: pw, discord: { clientId: 'harness-client', clientSecret: 'harness-secret',
      botToken: '', guildId: '', invite: '' } }));
    let r = await login(a, pw);
    yes('the right member password is refused 403 (' + r.status + ')', r.status === 403 && /Discord sign in only/.test(r.body), r.body);
    yes('and no member cookie is set', !memberCookie(r));

    // ------------------------------------------------------------------ B --
    console.log('\nB. a config.json whose password is empty:');
    const b = await start(config({ password: '' }));
    r = await login(b, '');
    yes('an empty password is refused 401 (' + r.status + ')', r.status === 401, r.body);
    yes('and no member cookie is set', !memberCookie(r));

    // ------------------------------------------------------------------ C --
    console.log('\nC. a right password clears the growing wait:');
    const cpw = 'harness-password-c';
    const c = await start(config({ password: cpw }));
    for (let i = 0; i < 8; i++) await login(c, 'wrong');
    const first = await login(c, 'wrong');
    const second = await login(c, 'wrong');
    yes('a full window answers 429, and the wait grows (' + retryOf(first) + ', then ' + retryOf(second) + ')',
        first.status === 429 && second.status === 429 && retryOf(second) - retryOf(first) >= 29);
    c.ahead(11 * 60000);
    r = await login(c, cpw);
    yes('once the window has passed, the right password signs in (' + r.status + ')', r.status === 200 && memberCookie(r), r.body);
    for (let i = 0; i < 7; i++) await login(c, 'wrong');
    const after = await login(c, 'wrong');
    yes('the next full window starts the wait from 30 seconds again (' + retryOf(after) + ', at most 630)',
        after.status === 429 && retryOf(after) > 600 && retryOf(after) <= 630, after.status + ' ' + after.body);

    // ------------------------------------------------------------------ D --
    console.log('\nD. while config.json will not parse:');
    const d = await start('{ "password": "x", "secret": ');
    yes('the copy says config.json will not parse', /config\.json is on disk but will not parse/.test(d.out));
    const at = String(Date.now());
    const body = '111|Forged|' + at;
    const forged = encodeURIComponent(body + '|' + crypto.createHmac('sha256', '').update(body).digest('hex').slice(0, 32));
    r = await ask(d, 'GET', '/api/hello', undefined, { cookie: 'twa=' + forged });
    let hello = {};
    try { hello = JSON.parse(r.body); } catch (e) { hello = {}; }
    // /api/hello is 401 for anybody who is not staff, so what it says about
    // the account is what shows whether the cookie was taken: a taken one
    // carries its name and, with no bot set, play.
    yes('an admin cookie signed with the empty default secret is not taken (' + r.status + ', play ' + hello.play + ', name ' + JSON.stringify(hello.name) + ')',
        r.status === 401 && hello.play === false && hello.name !== 'Forged', r.body);
  } catch (e) {
    yes('the harness ran to the end: ' + (e && e.stack || e), false, copies.map((x) => x.out).join('\n----\n'));
  } finally {
    // Each copy has exited before its folder goes, and a folder that will
    // not go is a failure.
    for (const copy of copies) {
      if (copy.srv.exitCode === null && copy.srv.signalCode === null) {
        await new Promise((done) => { copy.srv.once('exit', done); copy.srv.kill(); });
      }
      try { fs.rmSync(copy.dir, { recursive: true, force: true }); }
      catch (e) { yes('the scratch folder ' + path.basename(copy.dir) + ' is removed (' + (e.code || e.message) + ')', false); }
    }
  }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
