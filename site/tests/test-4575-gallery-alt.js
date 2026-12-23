'use strict';
/*
  test-4575-gallery-alt.js

      node site/tests/test-4575-gallery-alt.js

  A gallery picture's description (#4575, decided 22 Oct: required at
  upload, and staff check it at Accept). Every picture told a screen reader
  the same line, "Skyrim scene shared by" and a name, because the site never
  asked for, kept or showed a description.

  Against a real copy of the site in a scratch folder on a port the system
  hands out, the launcher's door (a ticket) and the site's alike:
    - a picture with no description, one of only spaces and line breaks, or
      one over 200 characters is refused 400, and nothing is kept;
    - one with a description is taken, and it is kept, cleaned the way the
      launcher's GalleryAlt.Clean cleans it, on the queue and the upload's
      note;
    - staff read it on the queue, and Accept puts it on the gallery; what
      staff send at Accept wins, held to the same rule, and a picture with
      none is not put up without one;
    - /api/public (the gallery page and the front page's slideshow) and the
      /gallery page give it as the picture's alt text;
    - the upload form, the hub's Accept and the slideshow are wired to it.

  Nothing leaves the machine: no bot token, so the admin list decides who is
  staff.
*/
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const siteFiles = require('../../tests/site-files');

const APP = path.join(__dirname, '..');

let pass = 0, fail = 0;
function yes(what, cond, got) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (got === undefined ? '' : '\n      got ' + String(got).slice(0, 400))); }
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-4575-'));
const SECRET = crypto.randomBytes(32).toString('hex');
const ADMIN_ID = '111111111111111111';
const MEMBER_ID = '222222222222222222';

siteFiles.copy(dir);
fs.mkdirSync(path.join(dir, 'public'), { recursive: true });
fs.copyFileSync(path.join(APP, 'public', 'home.html'), path.join(dir, 'public', 'home.html'));
fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
  password: crypto.randomBytes(12).toString('hex'),
  discord: { clientId: '', clientSecret: '', botToken: '', guildId: '', invite: '' },
  botKey: crypto.randomBytes(16).toString('hex'),
  admins: [ADMIN_ID],
  secret: SECRET,
  gameCheckPort: 1,
  onlineFile: path.join(dir, 'online.json')
}, null, 2));

function ticket(id) {
  const b = Buffer.from(JSON.stringify({ d: String(id), n: 'x', x: Date.now() + 3600000 })).toString('base64url');
  return 'tk1.' + b + '.' + crypto.createHmac('sha256', SECRET).update('ticket:' + b).digest('hex').slice(0, 32);
}
const T = (id) => 'ticket=' + encodeURIComponent(ticket(id));
function png(w, h) {
  const b = Buffer.alloc(33);
  Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(b, 0);
  b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  b[24] = 8; b[25] = 6;
  return b;
}

let PORT = 0;
function ask(method, where, headers, body) {
  return new Promise((done) => {
    const data = body === undefined ? null : (Buffer.isBuffer(body) ? body : Buffer.from(body));
    const h = Object.assign({}, headers || {});
    if (data) h['content-length'] = data.length;
    const req = http.request({ host: '127.0.0.1', port: PORT, method: method, path: where, headers: h, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (d) => chunks.push(d));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (e) { json = null; }
        done({ status: res.statusCode, body: text, json: json });
      });
    });
    req.on('error', (e) => done({ status: 0, body: String(e), json: null }));
    req.setTimeout(10000, () => req.destroy(new Error('timed out')));
    if (data) req.write(data);
    req.end();
  });
}
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (e) { return null; } };
const pending = () => readJson('data/gallery-pending.json') || [];
const shown = (name) => (readJson('data/gallery.json') || []).find((x) => x.name === name);
const files = () => (fs.existsSync(path.join(dir, 'uploads')) ? fs.readdirSync(path.join(dir, 'uploads')).filter((n) => /\.png$/.test(n)) : []);
const submit = (file, alt) => ask('POST', '/api/gallery/submit?' + T(MEMBER_ID) + '&name=' + encodeURIComponent(file) + '&by=Djinn' +
  (alt === undefined ? '' : '&alt=' + encodeURIComponent(alt)), { 'content-type': 'image/png' }, png(1200, 800));
const approve = (body) => ask('POST', '/api/gallery/approve?' + T(ADMIN_ID), { 'content-type': 'application/json' }, JSON.stringify(body));

(async () => {
  const srv = spawn(process.execPath, ['server.js'], {
    cwd: dir,
    env: Object.assign({}, process.env, { THORNSWOOD_DOCS_PORT: '0', THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1', THORNSWOOD_DOCS_LOCAL: '1',
      THORNSWOOD_CHAT_DIR: path.join(dir, 'chat') })
  });
  let out = '';
  srv.stdout.on('data', (d) => { out += d; });
  srv.stderr.on('data', (d) => { out += d; });
  try {
    PORT = (await siteFiles.listening(srv)).port;

    // ---- refused without a description ------------------------------------
    console.log('\nWithout a description:');
    let r = await submit('none.png');
    yes('no description: refused 400 (' + r.status + ')', r.status === 400 && r.json && r.json.why === 'alt', r.body);
    yes('  with a sentence saying what to do', !!(r.json && /what the picture shows/.test(r.json.error || '')), r.body);
    r = await submit('blank.png', ' \r\n\t ');
    yes('only spaces and line breaks: refused 400 (' + r.status + ')', r.status === 400 && r.json && r.json.why === 'alt', r.body);
    r = await submit('long.png', 'x'.repeat(201));
    yes('201 characters: refused 400 (' + r.status + ')', r.status === 400 && r.json && /200 characters/.test(r.json.error || ''), r.body);
    yes('  and none of the three is kept, on the queue or as a file', pending().length === 0 && files().length === 0,
        JSON.stringify(pending()) + ' ' + files().join(','));

    // ---- taken and kept with one ------------------------------------------
    console.log('\nWith one:');
    r = await submit('dragon.png', '  A dragon over\nWhiterun at dusk  ');
    yes('a description of a few words: taken (' + r.status + ')', r.status === 200 && r.json && r.json.ok, r.body);
    const A = r.json ? r.json.name : '';
    const entry = pending().find((x) => x.name === A);
    yes('it is kept on the queue, cleaned as the launcher cleans it', !!entry && entry.alt === 'A dragon over Whiterun at dusk', JSON.stringify(entry));
    const note = (readJson('uploads/uploads.json') || {})[A];
    yes('and on the upload\'s note', !!note && note.alt === 'A dragon over Whiterun at dusk', JSON.stringify(note));
    r = await submit('exact.png', 'y'.repeat(200));
    yes('200 characters: taken (' + r.status + ')', r.status === 200, r.body);
    const B = r.json ? r.json.name : '';

    // ---- staff see it, and Accept ------------------------------------------
    console.log('\nAt Accept:');
    r = await ask('GET', '/api/gallery/pending?' + T(ADMIN_ID));
    const seen = r.json && (r.json.pending || []).find((x) => x.name === A);
    yes('staff read it on the queue', !!seen && seen.alt === 'A dragon over Whiterun at dusk', r.body);
    r = await approve({ name: A, alt: '   ' });
    yes('an Accept with an empty description is refused 400 (' + r.status + ')', r.status === 400 && r.json && r.json.why === 'alt', r.body);
    yes('  and the picture still waits', !shown(A) && pending().some((x) => x.name === A));
    r = await approve({ name: A });
    yes('Accept with no box puts it up with the description it was sent with (' + r.status + ')',
        r.status === 200 && !!shown(A) && shown(A).alt === 'A dragon over Whiterun at dusk', JSON.stringify(shown(A)));
    r = await approve({ name: B, alt: 'A frost troll in the snow' });
    yes('what staff write at Accept wins (' + r.status + ')', r.status === 200 && !!shown(B) && shown(B).alt === 'A frost troll in the snow', JSON.stringify(shown(B)));

    // A picture sent before the description was asked for.
    fs.writeFileSync(path.join(dir, 'uploads', '20261101-1200-0123456789ab-old.png'), png(900, 600));
    const q = pending();
    q.push({ name: '20261101-1200-0123456789ab-old.png', by: 'Djinn', note: '', at: Date.now(), from: 'launcher' });
    fs.writeFileSync(path.join(dir, 'data', 'gallery-pending.json'), JSON.stringify(q));
    r = await approve({ name: '20261101-1200-0123456789ab-old.png' });
    yes('one sent with none is not put up without one (' + r.status + ')',
        r.status === 400 && r.json && r.json.why === 'alt' && !shown('20261101-1200-0123456789ab-old.png'), r.body);
    r = await approve({ name: '20261101-1200-0123456789ab-old.png', alt: 'Two guards at the Riften gate' });
    yes('  and goes up once staff write one (' + r.status + ')',
        r.status === 200 && (shown('20261101-1200-0123456789ab-old.png') || {}).alt === 'Two guards at the Riften gate', r.body);

    // ---- what people are shown ---------------------------------------------
    console.log('\nWhat the pages give:');
    r = await ask('GET', '/api/public?galleryLimit=24');
    const pub = r.json && (r.json.gallery || []).find((x) => x.name === A);
    yes('/api/public, which the gallery and the front page\'s slideshow read, hands it out', !!pub && pub.alt === 'A dragon over Whiterun at dusk', r.body);
    r = await ask('GET', '/gallery');
    yes('the /gallery page uses it as the picture\'s alt text', r.body.indexOf('alt="A dragon over Whiterun at dusk"') >= 0, r.status);

    const HOME = fs.readFileSync(path.join(APP, 'public', 'home.js'), 'utf8');
    const HUB = fs.readFileSync(path.join(APP, 'public', 'hub.js'), 'utf8');
    yes('the upload form sends each picture with its own description',
        /'&alt=' \+ encodeURIComponent\(alt\)/.test(HOME) && /altOf\.get\(list\[a\]\)/.test(HOME) && /altBox\.maxLength = 200;/.test(HOME));
    yes('  and sends none of them while one has no description',
        HOME.indexOf('if (!text) {') > 0 && HOME.indexOf('if (!text) {') < HOME.indexOf("send.textContent = 'Sending'"));
    yes('the gallery page and the slideshow use g.alt for the picture',
        /function describe\(g\) \{ return g\.alt \|\| 'Skyrim scene shared by '/.test(HOME) && /description = esc\(describe\(g\)\)/.test(HOME) && /img\.alt = s\.alt \|\| 'Skyrim scene shared by '/.test(HOME));
    yes('the hub shows each waiting picture\'s description in a box staff can correct',
        /data-galalt="' \+ esc\(g\.name\) \+ '" value="' \+ esc\(alt\)/.test(HUB) &&
        /var alt = [^;]*GALALT\[g\.name\] : \(g\.alt \|\| ''\);/.test(HUB));
    yes('  and Accept sends what that box holds', /send\('\/api\/gallery\/approve', \{ name: name, alt: alt\.value,/.test(HUB));
    yes('  and not while it is empty', /if \(!alt \|\| !alt\.value\.trim\(\)\) \{ announce\('Write a description before Accept\.'\)/.test(HUB));
  } catch (e) {
    yes('the harness ran to the end: ' + (e && e.stack || e), false, out.slice(-800));
  } finally {
    if (srv.exitCode === null && srv.signalCode === null) await new Promise((r) => { srv.once('exit', r); srv.kill(); });
    try { fs.rmSync(dir, { recursive: true, force: true }); }
    catch (e) { yes('the scratch folder is removed (' + (e.code || e.message) + ')', false); }
  }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
