'use strict';
/*
  test-5279-site-copies.js

      node .\site\tests\test-5279-site-copies.js

  The site makes a gallery picture's smaller copies itself (#5279). Accept
  let a still picture onto the gallery with no 800 or 1600 copy and nothing
  made them afterwards, so five of the nine pictures went out whole and the
  gallery page moved 14.1 MB. Now site/lib/picture-copies.js draws the
  copies a gallery picture lacks, with jSquash's codecs in a worker, on
  Accept and once on the way up.

  What it proves:
    - pictureKind opens JPEG, PNG and lossy WebP, and says why it does not
      open a GIF, a moving PNG or WebP, or a lossless or see-through WebP
      (libwebp 1.1.0, CVE-2023-4863), wherever in the file that chunk is;
    - makeCopies draws a real PNG at 800 and 1600, its own shape, as lossy
      WebP, and says which decoder could not read a broken picture;
    - each codec file in site/lib/picture-codecs.js is the file its sha256
      says, and THIRD-PARTY.md names that sha256;
    - on the way up, a picture on the gallery with no copies gets both, in
      uploads/small and in its srcset, and /shot/<name>?w= serves them; one
      the site cannot read keeps its full size and the log says why;
    - Accept naming no copies puts the picture out whole at once, and its
      copies follow; Accept naming the sender's 800 keeps that one, the
      site makes the 1600, and the sender's 1600 that staff did not see
      goes;
    - nothing is left in uploads/.part.

  Against a real copy of site\server.js in a scratch folder on a spare port.
  Nothing leaves the machine: no bot token, so standing() asks Discord
  nothing and the admin list decides who is staff.
*/
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawn } = require('child_process');
const siteFiles = require('../../tests/site-files');

const ROOT = path.join(__dirname, '..', '..');
const APP = path.join(ROOT, 'site');

let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + String(why).slice(0, 600).split('\n').join('\n      ') : '')); }
}

// ---- pictures ----------------------------------------------------------------
const CRC = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC[n] = c >>> 0;
}
function crc32(b) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const head = Buffer.alloc(8); head.writeUInt32BE(data.length, 0); head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'latin1'), data])), 0);
  return Buffer.concat([head, data, crc]);
}
// A real PNG w by h, red on the left half and blue on the right, which any
// decoder can read.
function realPng(w, h, extra) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x++) { if (x < w / 2) row[1 + x * 3] = 200; else row[3 + x * 3] = 200; }
  const raw = Buffer.alloc(row.length * h);
  for (let y = 0; y < h; y++) row.copy(raw, y * row.length);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr)].concat(extra || [])
    .concat([chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
// A PNG that is only its header, which says its size and holds no picture.
function headerPng(w, h) {
  const b = Buffer.alloc(33);
  Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(b, 0);
  b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); b[24] = 8; b[25] = 6;
  return b;
}
function riff(chunks) {
  const body = Buffer.concat([Buffer.from('WEBP', 'latin1')].concat(chunks));
  const head = Buffer.alloc(8); head.write('RIFF', 0, 'latin1'); head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}
function wchunk(type, data) {
  const head = Buffer.alloc(8); head.write(type, 0, 'latin1'); head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, data.length & 1 ? Buffer.alloc(1) : Buffer.alloc(0)]);
}
function vp8(w, h) {
  const d = Buffer.alloc(10); Buffer.from('9d012a', 'hex').copy(d, 3); d.writeUInt16LE(w, 6); d.writeUInt16LE(h, 8);
  return wchunk('VP8 ', d);
}
function vp8l(w, h) {
  const d = Buffer.alloc(5); d[0] = 0x2f; d.writeUInt32LE(((w - 1) & 0x3fff) | (((h - 1) & 0x3fff) << 14), 1);
  return wchunk('VP8L', d);
}
function vp8x(w, h, flags) {
  const d = Buffer.alloc(10); d[0] = flags; d.writeUIntLE(w - 1, 4, 3); d.writeUIntLE(h - 1, 7, 3);
  return wchunk('VP8X', d);
}
// A WebP's own size, off its VP8 or VP8X header.
function webpSize(b) {
  if (!b || b.length < 30 || b.subarray(0, 4).toString('latin1') !== 'RIFF') return null;
  const type = b.subarray(12, 16).toString('latin1');
  if (type === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff, type: type };
  if (type === 'VP8X') return { w: b.readUIntLE(24, 3) + 1, h: b.readUIntLE(27, 3) + 1, type: type };
  return { w: 0, h: 0, type: type };
}

(async () => {
  // ---- what is opened ----------------------------------------------------------
  console.log('1. Which pictures the site opens:');
  const maker = require(path.join(APP, 'lib', 'picture-maker.js'));
  const kind = (b) => maker.pictureKind(b);
  yes('a JPEG is opened', kind(Buffer.from('ffd8ffe000104a464946', 'hex')).kind === 'jpeg');
  yes('a PNG is opened', kind(realPng(4, 4)).kind === 'png');
  const apng = realPng(4, 4, [chunk('acTL', Buffer.alloc(8))]);
  yes('a moving PNG is not, and it says so', !kind(apng).kind && /moving PNG/.test(kind(apng).why));
  yes('a GIF is not, and it says so', /GIF/.test(kind(Buffer.from('GIF89a' + '\0'.repeat(20), 'latin1')).why || ''));
  yes('a lossy WebP is opened', kind(riff([vp8(100, 50)])).kind === 'webp');
  yes('a lossy WebP inside VP8X with nothing else set is opened', kind(riff([vp8x(100, 50, 0), vp8(100, 50)])).kind === 'webp');
  const lossless = kind(riff([vp8l(100, 50)]));
  yes('a lossless WebP is not, and the reason names CVE-2023-4863', !lossless.kind && /CVE-2023-4863/.test(lossless.why));
  yes('nor a WebP whose VP8X says it has see-through parts', /CVE-2023-4863/.test(kind(riff([vp8x(100, 50, 0x10), vp8(100, 50)])).why || ''));
  yes('nor one with an ALPH chunk', /CVE-2023-4863/.test(kind(riff([vp8x(100, 50, 0), wchunk('ALPH', Buffer.alloc(4)), vp8(100, 50)])).why || ''));
  yes('nor one with a lossless chunk after its lossy picture', /CVE-2023-4863/.test(kind(riff([vp8(100, 50), vp8l(100, 50)])).why || ''));
  yes('nor a moving WebP', /moving WebP/.test(kind(riff([vp8x(100, 50, 0x02), wchunk('ANIM', Buffer.alloc(6))])).why || ''));
  yes('nor something that is none of these', /not a JPEG, PNG or WebP/.test(kind(Buffer.from('BM' + '\0'.repeat(40), 'latin1')).why || ''));

  // ---- drawing ------------------------------------------------------------------
  console.log('\n2. Drawing copies:');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-5279-draw-'));
  const big = path.join(work, 'big.png');
  fs.writeFileSync(big, realPng(2000, 1000));
  let drawn = null;
  try {
    drawn = await maker.makeCopies({ file: big, copies: [800, 1600].map((w) => ({ width: w, temp: path.join(work, 'c' + w + '.webp') })) });
  } catch (e) { drawn = { error: String(e && e.stack || e) }; }
  yes('a real 2000 by 1000 PNG is read at its size', !!drawn && drawn.width === 2000 && drawn.height === 1000, JSON.stringify(drawn));
  for (const w of [800, 1600]) {
    const b = fs.existsSync(path.join(work, 'c' + w + '.webp')) ? fs.readFileSync(path.join(work, 'c' + w + '.webp')) : null;
    const s = webpSize(b);
    yes('its ' + w + ' copy is a lossy WebP ' + w + ' by ' + (w / 2) + (s ? ' (' + s.type + ' ' + s.w + ' by ' + s.h + ')' : ''),
        !!s && s.type === 'VP8 ' && s.w === w && s.h === w / 2);
  }
  let broke = '';
  fs.writeFileSync(path.join(work, 'head.png'), headerPng(2000, 1000));
  try { await maker.makeCopies({ file: path.join(work, 'head.png'), copies: [{ width: 800, temp: path.join(work, 'h800.webp') }] }); }
  catch (e) { broke = String(e && e.message || e); }
  yes('a PNG that is only its header is refused, naming the decoder (' + broke + ')', /^its png decoder could not read it/.test(broke));
  yes('and no copy is written for it', !fs.existsSync(path.join(work, 'h800.webp')));
  try { fs.rmSync(work, { recursive: true, force: true }); } catch (e) { console.log('      the scratch folder was not removed: ' + e.message); }

  // ---- the codecs are the files THIRD-PARTY.md names ------------------------------
  console.log('\n3. The codecs:');
  const codecs = require(path.join(APP, 'lib', 'picture-codecs.js'));
  const notices = fs.readFileSync(path.join(ROOT, 'THIRD-PARTY.md'), 'utf8');
  const names = Object.keys(codecs);
  yes('picture-codecs.js carries the ten files picture-maker.js sets up', names.length === 10 &&
      ['mozjpeg_dec.js', 'mozjpeg_dec.wasm', 'squoosh_png.js', 'squoosh_png_bg.wasm', 'webp_dec.js', 'webp_dec.wasm',
        'webp_enc.js', 'webp_enc.wasm', 'squoosh_resize.js', 'squoosh_resize_bg.wasm'].every((n) => names.indexOf(n) >= 0), names.join(', '));
  for (const n of names) {
    const sum = crypto.createHash('sha256').update(Buffer.from(codecs[n].base64, 'base64')).digest('hex');
    yes(n + ' is the file its sha256 says, and THIRD-PARTY.md names it', sum === codecs[n].sha256 && notices.indexOf('`' + sum + '`') >= 0);
  }
  const builder = fs.readFileSync(path.join(ROOT, 'scripts', 'dev', 'Build-PictureCodecs.js'), 'utf8');
  yes('Build-PictureCodecs.js takes each from its npm package by its sha512',
      names.every((n) => builder.indexOf(n) >= 0) && (builder.match(/sha512-[A-Za-z0-9+/=]{80,}/g) || []).length === 4);

  // ---- the site ---------------------------------------------------------------------
  console.log('\n4. The site:');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-5279-'));
  const SECRET = crypto.randomBytes(32).toString('hex');
  const ADMIN_ID = '111111111111111111';
  const MEMBER_ID = '222222222222222222';
  siteFiles.copy(dir);
  fs.mkdirSync(path.join(dir, 'public'), { recursive: true });
  fs.copyFileSync(path.join(APP, 'public', 'home.html'), path.join(dir, 'public', 'home.html'));
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'uploads'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
    password: crypto.randomBytes(12).toString('hex'),
    discord: { clientId: '', clientSecret: '', botToken: '', guildId: '', invite: '' },
    botKey: crypto.randomBytes(16).toString('hex'),
    admins: [ADMIN_ID],
    secret: SECRET,
    gameCheckPort: 1,
    onlineFile: path.join(dir, 'online.json')
  }, null, 2));
  // On the gallery before the site starts: a real picture with no copies,
  // one that is only its header, and a lossless WebP.
  fs.writeFileSync(path.join(dir, 'uploads', 'Old.png'), realPng(2000, 1000));
  fs.writeFileSync(path.join(dir, 'uploads', 'Header.png'), headerPng(2000, 1000));
  fs.writeFileSync(path.join(dir, 'uploads', 'Lossless.webp'), riff([vp8l(2000, 1000)]));
  fs.writeFileSync(path.join(dir, 'data', 'gallery.json'), JSON.stringify(['Old.png', 'Header.png', 'Lossless.webp']
    .map((n) => ({ name: n, url: '/shot/' + n, by: 'Djinn', alt: 'A test picture' })), null, 2));

  function ticket(id) {
    const b = Buffer.from(JSON.stringify({ d: String(id), n: 'x', x: Date.now() + 3600000 })).toString('base64url');
    return 'tk1.' + b + '.' + crypto.createHmac('sha256', SECRET).update('ticket:' + b).digest('hex').slice(0, 32);
  }
  const T = (id) => 'ticket=' + encodeURIComponent(ticket(id));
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
          const raw = Buffer.concat(chunks);
          let json = null;
          try { json = JSON.parse(raw.toString('utf8')); } catch (e) { json = null; }
          done({ status: res.statusCode, type: String(res.headers['content-type'] || ''), raw: raw, json: json });
        });
      });
      req.on('error', (e) => done({ status: 0, raw: Buffer.from(String(e)), json: null }));
      req.setTimeout(30000, () => req.destroy(new Error('timed out')));
      if (data) req.write(data);
      req.end();
    });
  }
  const readJson = (f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'data', f), 'utf8')); } catch (e) { return null; } };
  const shownOf = (name) => (readJson('gallery.json') || []).find((x) => x.name === name);
  const small = (name, w, ext) => path.join(dir, 'uploads', 'small', name + '.w' + w + ext);
  const srcsetOf = (name, widths, full) => {
    const enc = '/shot/' + encodeURIComponent(name);
    return widths.map((w) => enc + '?w=' + w + ' ' + w + 'w').concat([enc + ' ' + full + 'w']).join(', ');
  };

  const srv = spawn(process.execPath, ['server.js'], {
    cwd: dir,
    env: Object.assign({}, process.env, { THORNSWOOD_DOCS_PORT: '0', THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1', THORNSWOOD_DOCS_LOCAL: '1',
      THORNSWOOD_CHAT_DIR: path.join(dir, 'chat') })
  });
  let out = '';
  const waits = [];
  const heard = () => { for (const w of waits.slice()) if (w.test(out)) { waits.splice(waits.indexOf(w), 1); w.done(true); } };
  srv.stdout.on('data', (d) => { out += d; process.stdout.write('      site> ' + d); heard(); });
  srv.stderr.on('data', (d) => { out += d; process.stdout.write('      site! ' + d); heard(); });
  srv.on('exit', (c, sig) => console.log('      site exit ' + c + ' ' + sig));
  srv.on('exit', () => { for (const w of waits.splice(0)) w.done(false); });
  // Until the site has printed what test looks for, or has stopped. No clock
  // of its own: the harness runner's is the one (tests/site-files.js says why).
  const until = (test) => new Promise((done) => { if (test(out)) done(true); else waits.push({ test: test, done: done }); });
  // The site says each picture's copies on one JSON line (the name came in a
  // request, so it is never written raw): read those lines back.
  const copyLines = (text) => text.split('\n').map((l) => {
    const m = /\[thornswood-docs\] gallery (\{.*\})\s*$/.exec(l);
    try { return m ? JSON.parse(m[1]) : null; } catch (e) { return null; }
  }).filter((e) => e && (e.event === 'copies-made' || e.event === 'copies-not-made'));
  const said = (name, what) => (text) => copyLines(text).some((e) => e.name === name && (e.event === 'copies-made'
    ? 'made ' + (e.made || []).join(' and ') === what
    : ('none made, because ' + e.why).indexOf(what) === 0));

  try {
    console.log('      waiting for listening');
    try { await siteFiles.listening(srv); } catch (e) { /* it stopped first, and out says why */ }
    if (!siteFiles.saidPort(out)) throw new Error('the scratch site never came up:\n' + out);
    PORT = siteFiles.saidPort(out);

    // ---- on the way up ---------------------------------------------------------------
    yes('on the way up the site says which pictures lack copies', await until((t) => /gallery copies: 3 picture\(s\) on the gallery lack them/.test(t)), out);
    yes('it makes both copies of the picture that had none', await until(said('Old.png', 'made 800 and 1600')), out);
    yes('gallery.json lists them in its srcset, then the picture at its own width',
        (shownOf('Old.png') || {}).srcset === srcsetOf('Old.png', [800, 1600], 2000), JSON.stringify(shownOf('Old.png')));
    yes('they are WebP files in uploads/small', fs.existsSync(small('Old.png', 800, '.webp')) && fs.existsSync(small('Old.png', 1600, '.webp')));
    let r = await ask('GET', '/shot/Old.png?w=800');
    yes('/shot/Old.png?w=800 serves the 800 copy as a WebP (' + r.status + ')', r.status === 200 && /image\/webp/.test(r.type) && (webpSize(r.raw) || {}).w === 800);
    r = await ask('GET', '/shot/Old.png?w=1600');
    yes('and ?w=1600 the 1600 one', r.status === 200 && (webpSize(r.raw) || {}).w === 1600);
    yes('a picture that is only its header gets none, and the log says its decoder could not read it',
        await until(said('Header.png', 'none made, because its png decoder could not read it')), out);
    yes('and it stays on the gallery whole', !!shownOf('Header.png') && !shownOf('Header.png').srcset);
    yes('a lossless WebP gets none, and the log names CVE-2023-4863',
        await until((t) => copyLines(t).some((e) => e.name === 'Lossless.webp' && e.event === 'copies-not-made' && /CVE-2023-4863/.test(e.why))), out);
    yes('and it stays on the gallery whole', !!shownOf('Lossless.webp') && !shownOf('Lossless.webp').srcset);

    // ---- on Accept --------------------------------------------------------------------
    const submit = (file, bytes) => ask('POST', '/api/gallery/submit?' + T(MEMBER_ID) + '&name=' + encodeURIComponent(file) + '&by=Djinn&alt=A%20test%20picture',
      { 'content-type': 'image/png' }, bytes);
    const approve = (name, copies) => ask('POST', '/api/gallery/approve?' + T(ADMIN_ID), { 'content-type': 'application/json' },
      JSON.stringify(copies === undefined ? { name: name } : { name: name, copies: copies }));

    r = await submit('Shot one.png', realPng(2000, 1000));
    const A = r.json ? r.json.name : '';
    yes('a real picture 2000 by 1000 goes in (' + r.status + ')', r.status === 200 && !!A);
    r = await approve(A, []);
    yes('Accept naming no copies puts it out whole at once', r.status === 200 && JSON.stringify(r.json && r.json.copies) === '[]');
    yes('and the site makes both copies after', await until(said(A, 'made 800 and 1600')), out);
    yes('gallery.json then lists both', (shownOf(A) || {}).srcset === srcsetOf(A, [800, 1600], 2000), JSON.stringify(shownOf(A)));
    r = await ask('GET', '/api/public');
    yes('/api/public hands that srcset out', !!(r.json && (r.json.gallery || []).find((g) => g.name === A && g.srcset === srcsetOf(A, [800, 1600], 2000))));

    r = await submit('Shot two.png', realPng(2000, 1000));
    const B = r.json ? r.json.name : '';
    yes('a second real picture goes in (' + r.status + ')', r.status === 200 && !!B);
    const sent800 = riff([vp8x(800, 400, 0)]);
    r = await ask('POST', '/api/gallery/copy?' + T(MEMBER_ID) + '&name=' + encodeURIComponent(B) + '&w=800', { 'content-type': 'image/webp' }, sent800);
    yes('its sender sends an 800 copy (' + r.status + ')', r.status === 200);
    const jpg1600 = Buffer.concat([Buffer.from('ffd8ffc0001108', 'hex'), Buffer.from([800 >> 8, 800 & 255, 1600 >> 8, 1600 & 255]),
      Buffer.from('03011100021101031101ffd9', 'hex')]);
    r = await ask('POST', '/api/gallery/copy?' + T(MEMBER_ID) + '&name=' + encodeURIComponent(B) + '&w=1600', { 'content-type': 'image/jpeg' }, jpg1600);
    yes('and a 1600 one as a JPEG (' + r.status + ')', r.status === 200 && fs.existsSync(small(B, 1600, '.jpg')));
    r = await approve(B, [800]);
    yes('Accept naming only the 800 copy puts that one out', r.status === 200 && JSON.stringify(r.json && r.json.copies) === '[800]');
    yes('the site makes only the 1600 one', await until(said(B, 'made 1600')), out);
    yes('gallery.json lists the sender\'s 800 and the site\'s 1600', (shownOf(B) || {}).srcset === srcsetOf(B, [800, 1600], 2000), JSON.stringify(shownOf(B)));
    yes('the 800 copy is still the one staff saw', fs.existsSync(small(B, 800, '.webp')) && fs.readFileSync(small(B, 800, '.webp')).equals(sent800));
    yes('the 1600 JPEG staff did not see is gone, and the site\'s WebP serves',
        !fs.existsSync(small(B, 1600, '.jpg')) && (webpSize(fs.readFileSync(small(B, 1600, '.webp'))) || {}).w === 1600);

    const part = path.join(dir, 'uploads', '.part');
    const left = fs.existsSync(part) ? fs.readdirSync(part).filter((n) => /^copy-/.test(n)) : [];
    yes('nothing is left in uploads/.part', left.length === 0, left.join(', '));
  } catch (e) {
    yes('the harness ran to the end: ' + (e && e.stack || e), false, out);
  } finally {
    srv.kill();
    await new Promise((done) => { if (srv.exitCode !== null) done(); else srv.once('exit', done); });
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { console.log('      the scratch folder was not removed: ' + e.message); }
  }

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
