'use strict';
/*
  Build-PictureCodecs.js: writes site/lib/picture-codecs.js, the picture
  decoders, the resizer and the WebP encoder the site makes a gallery
  picture's smaller copies with (#5279), from jSquash's npm packages and
  the WebP decoder scripts/dev/Build-WebPDecoder.sh builds (#9101).

      npm pack --ignore-scripts @jsquash/jpeg@1.6.0 @jsquash/png@3.1.1 @jsquash/webp@1.5.0 @jsquash/resize@2.1.1
      bash scripts/dev/Build-WebPDecoder.sh <emsdk folder> <inputs folder> <decoder folder>

      node scripts/dev/Build-PictureCodecs.js <folder holding the four .tgz files> <decoder folder>
      node scripts/dev/Build-PictureCodecs.js <folder> <decoder folder> --check

  WHY THE CODE IS INSIDE A .js FILE. The site installs no packages and both
  ways it reaches the box carry only the .js files at the top of site/lib:
  Deploy-Docs.ps1 sends lib/*.js, and the deploy agent lets a Release put
  lib/<name>.js and nothing deeper (tools/DeployAgent/App.cs, Allowed). So
  each piece jSquash ships (an ES module that sets up the codec, and its
  WebAssembly) goes into one CommonJS module as base64, byte for byte as
  the package has it, with its sha256. site/lib/picture-maker.js imports the
  ES modules from data: addresses and compiles the WebAssembly from the
  bytes, so nothing is read from disk at run time and nothing is changed.

  WHAT IS TAKEN. Only what making a copy needs: the JPEG, PNG and WebP
  decoders, the resizer, and the WebP encoder. Each tarball is held to the
  sha512 npm publishes for it (PACKAGES), so the file is the same whoever
  builds it. --check builds it in memory and fails when the file in the
  repository is not that.

  THE WEBP DECODER is not the package's. Its decoder is libwebp 1.1.0,
  older than the fix for CVE-2023-4863 in libwebp's lossless decoder
  (1.3.2), so the site could not open a lossless or see-through WebP.
  Build-WebPDecoder.sh builds jSquash's same decoder on libwebp 1.6.0, its
  inputs held to their sha256 there, and its two files are held to the
  sha256 that build gives (DECODER). The package's encoder is still taken:
  it writes the copies from pixels the site drew, and reads no picture.

  Both folders are downloaded or built data: this script only reads their
  bytes, and runs nothing in them.
*/
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'site', 'lib', 'picture-codecs.js');

// Each package, its tarball's sha512 as npm's dist.integrity gives it, and
// the files taken from it under package/.
const PACKAGES = [
  { name: '@jsquash/jpeg', version: '1.6.0', tgz: 'jsquash-jpeg-1.6.0.tgz',
    integrity: 'sha512-zwN46Awh1VM6gXlIcALwb5WzqK5H2e6+Awcs1QP8AvS8ohsK/sbE4esvmH4jhlhW7+CgiUUww66vg0aTnlSIMA==',
    files: ['codec/dec/mozjpeg_dec.js', 'codec/dec/mozjpeg_dec.wasm'] },
  { name: '@jsquash/png', version: '3.1.1', tgz: 'jsquash-png-3.1.1.tgz',
    integrity: 'sha512-C10pc+0H6j0h8fENOfnGOvkXCmvpSQTDGlfGd0sHphZhPSGTyLjIrHba0FaZZdsKqA/wlmhYicUHb92vfZphaw==',
    files: ['codec/pkg/squoosh_png.js', 'codec/pkg/squoosh_png_bg.wasm'] },
  { name: '@jsquash/webp', version: '1.5.0', tgz: 'jsquash-webp-1.5.0.tgz',
    integrity: 'sha512-KggLoj2MnRSfIqTeKe1EmbljTX2vuV7mh79k89PCL1pyqiDULcPM1L47twxXt0hkb68F70bXiL31MxsuoZtKFw==',
    files: ['codec/enc/webp_enc.js', 'codec/enc/webp_enc.wasm'] },
  { name: '@jsquash/resize', version: '2.1.1', tgz: 'jsquash-resize-2.1.1.tgz',
    integrity: 'sha512-0R5UL1ZLHUT+carjVikcE1QfA+kfNQ2YamYyGVRmhfh4zttU5EY3bQBGxPIPtY2xIAw1P4Kgyxm2xrceRw1r2w==',
    files: ['lib/resize/pkg/squoosh_resize.js', 'lib/resize/pkg/squoosh_resize_bg.wasm'] }
];

// The WebP decoder, as scripts/dev/Build-WebPDecoder.sh writes it: each
// file's sha256 as that build gives it (two builds in different folders gave
// the same bytes, measured 14 December). It goes in before the encoder.
const DECODER = {
  from: 'libwebp 1.6.0, built by scripts/dev/Build-WebPDecoder.sh',
  files: [
    { name: 'webp_dec.js', sha256: '8e7d86deff3815b2eafbb4be4156a3fab6ab5e316a47343df597436442215bb5' },
    { name: 'webp_dec.wasm', sha256: '48662466c70aa8d39bce72169f075d352cf3257f4594b0b32ddffeae50f029c6' }
  ],
  before: 'webp_enc.js'
};

// The files in a .tgz, by their path in it.
function untar(buf) {
  const tar = zlib.gunzipSync(buf);
  const out = new Map();
  let at = 0;
  while (at + 512 <= tar.length) {
    const head = tar.subarray(at, at + 512);
    if (head.every((b) => b === 0)) break;
    const field = (from, len) => head.subarray(from, from + len).toString('latin1').replace(/\0.*$/s, '');
    const name = field(0, 100);
    const prefix = field(345, 155);
    const size = parseInt(field(124, 12).trim() || '0', 8);
    const type = field(156, 1);
    const full = prefix ? prefix + '/' + name : name;
    if (type === '' || type === '0') out.set(full, tar.subarray(at + 512, at + 512 + size));
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

function build(folder, decoderFolder) {
  const pieces = [];
  for (const p of PACKAGES) {
    const tgz = fs.readFileSync(path.join(folder, p.tgz));
    const got = 'sha512-' + crypto.createHash('sha512').update(tgz).digest('base64');
    if (got !== p.integrity) throw new Error(p.tgz + ' is not ' + p.name + ' ' + p.version + ' as npm publishes it (' + got + ')');
    const files = untar(tgz);
    for (const rel of p.files) {
      const bytes = files.get('package/' + rel);
      if (!bytes) throw new Error(p.tgz + ' has no package/' + rel);
      pieces.push({ key: path.posix.basename(rel), from: p.name + ' ' + p.version + ', package/' + rel,
        sha256: crypto.createHash('sha256').update(bytes).digest('hex'), base64: Buffer.from(bytes).toString('base64') });
    }
  }
  const built = DECODER.files.map((f) => {
    const bytes = fs.readFileSync(path.join(decoderFolder, f.name));
    const got = crypto.createHash('sha256').update(bytes).digest('hex');
    if (got !== f.sha256) throw new Error(path.join(decoderFolder, f.name) + ' is not the decoder Build-WebPDecoder.sh builds (its sha256 is ' + got + ')');
    return { key: f.name, from: DECODER.from, sha256: got, base64: bytes.toString('base64') };
  });
  pieces.splice(pieces.findIndex((x) => x.key === DECODER.before), 0, ...built);
  const lines = [
    '/*',
    '  The picture codecs the site makes a gallery picture\'s smaller copies with',
    '  (#5279): jSquash\'s JPEG, PNG and WebP decoders, its resizer and its WebP',
    '  encoder, by Jamie Sinclair and Google, under the Apache License 2.0, with',
    '  the codecs\' own licences (THIRD-PARTY.md, "Making the gallery\'s smaller',
    '  copies, on the site"). The WebP decoder is jSquash\'s, built on libwebp',
    '  1.6.0 by scripts/dev/Build-WebPDecoder.sh (#9101).',
    '',
    '  WRITTEN BY scripts/dev/Build-PictureCodecs.js; do not edit. Each piece is',
    '  its file byte for byte, as base64, with its sha256.',
    '  site/lib/picture-maker.js reads them.',
    '*/',
    '',
    "'use strict';",
    '',
    'module.exports = {'
  ];
  pieces.forEach((x, i) => {
    lines.push('  \'' + x.key + '\': {');
    lines.push('    from: \'' + x.from + '\',');
    lines.push('    sha256: \'' + x.sha256 + '\',');
    lines.push('    base64: \'' + x.base64 + '\'');
    lines.push('  }' + (i + 1 < pieces.length ? ',' : ''));
  });
  lines.push('};', '');
  return lines.join('\n');
}

function main() {
  const args = process.argv.slice(2);
  const [folder, decoderFolder] = args.filter((a) => a !== '--check');
  if (!folder || !decoderFolder) {
    console.error('Name the folder that holds the four .tgz files and the one Build-WebPDecoder.sh wrote the decoder to (see the top of this script).');
    return 2;
  }
  const text = build(path.resolve(folder), path.resolve(decoderFolder));
  if (args.indexOf('--check') >= 0) {
    const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').split('\r\n').join('\n') : '';
    if (now === text) { console.log('site/lib/picture-codecs.js is what the four packages and the decoder build'); return 0; }
    console.error('site/lib/picture-codecs.js is not what the four packages and the decoder build; run this without --check');
    return 1;
  }
  const temp = OUT + '.tmp';
  fs.writeFileSync(temp, text);
  fs.renameSync(temp, OUT);
  console.log('wrote site/lib/picture-codecs.js (' + text.length + ' characters)');
  return 0;
}

process.exitCode = main();
