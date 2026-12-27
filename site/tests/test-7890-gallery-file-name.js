'use strict';
/*
  test-7890-gallery-file-name.js

      node site/tests/test-7890-gallery-file-name.js
      node site/tests/test-7890-gallery-file-name.js <an older server.js>

  Issue #7890. A picture sent to the gallery from the site kept its own file
  name. The form sent file.name, and POST /api/gallery/submit handed it to
  receiveUpload, which saved the picture as <stamp>-<random>-<name>: that is
  the saved file and its public link. The door also kept the name as orig
  on uploads.json. A phone names a picture by when it was taken
  (IMG_20261130_154212.png), so that went into all three.

  Against a copy of the site in a scratch folder on a spare port, this holds:
    A  a picture sent with a phone's name is saved as shot plus its
       extension, and the name is in neither the answer, the saved file,
       the queue for staff nor uploads.json, which keeps no orig;
    B  the extension still decides what is taken: a .gif is saved as
       shot.gif, and a name with no picture extension is refused 415;
    C  the site's form sends shot plus the extension, never file.name.

  Nothing leaves the machine: no bot token, so Discord is asked nothing. The
  scratch folder is removed at the end.
*/
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const siteFiles = require('../../tests/site-files');

const APP = path.join(__dirname, '..');
const SITE_SRC = path.resolve(process.argv[2] || path.join(APP, 'server.js'));
const HOME = fs.readFileSync(path.join(path.dirname(SITE_SRC), 'public', 'home.js'), 'utf8');

let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + String(why).slice(0, 300) : '')); }
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-7890-'));
const SECRET = crypto.randomBytes(32).toString('hex');
const PASSWORD = crypto.randomBytes(12).toString('hex');
const UPDIR = path.join(dir, 'uploads');
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da6360000002000154a24f0e0000000049454e44ae426082', 'hex');
const GIF = Buffer.from('47494638396101000100800000000000ffffff21f90401000000002c00000000010001000002024401003b', 'hex');
const PHONE = 'IMG_20261130_154212';

let PORT = 0, MEMBER = '';
function signIn() {
  return new Promise((done, failed) => {
    const text = JSON.stringify({ password: PASSWORD });
    const req = http.request({ host: '127.0.0.1', port: PORT, method: 'POST', path: '/api/login', agent: false,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text), origin: 'http://127.0.0.1:' + PORT } }, (res) => {
      res.resume();
      const c = String((res.headers['set-cookie'] || []).find((x) => /^tw=/.test(x)) || '').split(';')[0];
      if (res.statusCode === 200 && c) done(c); else failed(new Error('the hub sign in answered ' + res.statusCode));
    });
    req.on('error', failed);
    req.end(text);
  });
}
function submit(name, type, body) {
  return new Promise((done) => {
    const where = '/api/gallery/submit?name=' + encodeURIComponent(name) + '&by=Ada&alt=A%20test%20picture';
    const req = http.request({ host: '127.0.0.1', port: PORT, method: 'POST', path: where, agent: false,
      headers: { 'content-type': type, 'content-length': body.length, cookie: MEMBER, origin: 'http://127.0.0.1:' + PORT } }, (res) => {
      const chunks = [];
      res.on('data', (d) => { chunks.push(d); });
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (e) { json = null; }
        done({ status: res.statusCode, body: text, json: json });
      });
    });
    req.on('error', (e) => done({ status: 0, body: String(e), json: null }));
    req.end(body);
  });
}
const readText = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');

(async () => {
  let srv = null, out = '';
  try {
    siteFiles.copy(dir, SITE_SRC);
    fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
      password: PASSWORD,
      discord: { clientId: '', clientSecret: '', botToken: '', guildId: '', invite: '' },
      botKey: crypto.randomBytes(16).toString('hex'),
      admins: ['111111111111111111'],
      secret: SECRET,
      gameCheckPort: 1,
      onlineFile: path.join(dir, 'online.json')
    }, null, 2));
    srv = spawn(process.execPath, ['server.js'], {
      cwd: dir, stdio: ['ignore', 'pipe', 'pipe'],
      env: Object.assign({}, process.env, { THORNSWOOD_DOCS_PORT: '0', THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1',
        THORNSWOOD_DOCS_LOCAL: '1', THORNSWOOD_CHAT_DIR: path.join(dir, 'chat') })
    });
    srv.stdout.on('data', (d) => { out += d; });
    srv.stderr.on('data', (d) => { out += d; });
    PORT = (await siteFiles.listening(srv)).port;
    MEMBER = await signIn();

    console.log('A. a picture sent with a phone\'s name:');
    let r = await submit(PHONE + '.png', 'image/png', PNG);
    const name = r.json && r.json.name;
    yes('it is taken (' + r.status + ')', r.status === 200 && !!name, r.body);
    yes('and saved as shot.png after the stamp (' + name + ')', /-shot\.png$/.test(String(name)));
    yes('its own name is not in the answer', r.body.indexOf(PHONE) < 0, r.body);
    yes('nor in the saved file\'s name or link', !!name && fs.existsSync(path.join(UPDIR, name)) &&
        !fs.readdirSync(UPDIR).some((n) => n.indexOf(PHONE) >= 0), fs.readdirSync(UPDIR).join(', '));
    const pending = readText(path.join(dir, 'data', 'gallery-pending.json'));
    yes('nor in the queue for staff', pending.indexOf(name) >= 0 && pending.indexOf(PHONE) < 0, pending);
    const notes = readText(path.join(UPDIR, 'uploads.json'));
    let note = null;
    try { note = JSON.parse(notes)[name]; } catch (e) { note = null; }
    yes('uploads.json has its note, with no orig', !!note && !('orig' in note), JSON.stringify(note));
    yes('and the name is nowhere in uploads.json', notes.indexOf(PHONE) < 0, notes);

    console.log('\nB. the extension still decides what is taken:');
    r = await submit('Holiday 2026.GIF', 'image/gif', GIF);
    yes('a .GIF is saved as shot.gif (' + (r.json && r.json.name) + ')', r.status === 200 && /-shot\.gif$/.test(String(r.json && r.json.name)), r.body);
    r = await submit(PHONE + '.exe', 'image/png', PNG);
    yes('a name with no picture extension is refused 415 (' + r.status + ')', r.status === 415, r.body);

    console.log('\nC. the site\'s form:');
    const at = HOME.indexOf("'/api/gallery/submit?name='");
    const line = at >= 0 ? HOME.slice(at, HOME.indexOf('\n', at)) : '';
    yes('sends shot plus the extension as the name (' + line.trim() + ')', /encodeURIComponent\('shot' \+ ext\)/.test(line));
    yes('and never file.name', at >= 0 && line.indexOf('file.name') < 0);
  } catch (e) {
    fail++;
    console.log('FAIL  the harness itself threw: ' + (String(e && e.stack || e) + '\n' + out.slice(-2000)).replace(/\n/g, '\n      '));
  } finally {
    if (srv) { const gone = new Promise((r) => srv.once('exit', r)); srv.kill(); await gone; }
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
