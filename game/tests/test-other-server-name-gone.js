// test-other-server-name-gone.js
//
// The name of the SkyMP server Thornswood-Content.esp was salvaged from, and
// its two short forms, are in no tracked file: not in code, comments, tests,
// records, data, documents, docs\archive, the plugins themselves, or any
// tracked file's path. Nor in what the content build lays over the checkout
// (#5191: the content plugin and the tables are built, never committed).
//
// WHY THIS EXISTS. Issue #400. Patrick, 12 October, answering the decision on
// the plugin's header description: "B and yes they can just don't mention
// [it] at all", and later the same day, "no records may keep it". The
// salvaged records stay in the plugin; the name goes from everything. On 15
// October it stood in 18 tracked files, the plugin's header among them, and
// they were reworded: "the other server" in prose, OtherServer in file,
// folder and code names, as #497 did for the old multiplayer mod
// (tests\test-old-name-gone.js). Git history is not rewritten.
//
// THE SHORT FORMS. Patrick, 15 October, decision C on #400: the other
// server's two abbreviations (a three letter prefix on its editor ids,
// scripts and folders, and a six letter one, also spelled with two letters in
// front, on its board and its records) go the same way, from paths, tools,
// prose and docs\archive. On 16 October they stood on 86 lines of 27 tracked
// files; the ones in text were reworded, and the checks that find the other
// server's leftovers on a machine match them by shape instead of by name.
//
// The name and the short forms are written here as their code points, so
// that this file does not carry them either and needs no exception for
// itself. A spelling of the name with one a fewer or an extra i (one quote in
// the archive had that) is caught too.
//
// WHERE EACH IS LOOKED FOR.
//   - Every tracked file's path: all of them, in any case.
//   - Text: all of them, in any case, except inside a PEM block (a
//     certificate written out as base64, where any three letters turn up by
//     chance: tests\fixtures\3111-roots.pem holds eight).
//   - A plugin (.esp, .esm, .esl): its header and every record, compressed
//     records inflated first, all of them, in any case. That is where the
//     short forms last lived, on 33 editor ids and one attached script.
//     A dead body's pose (XRGD: 28 bytes a bone, its number, three unused
//     bytes and six floats) holds no text, so all but the numbers are blanked
//     first: any three letters turn up there by chance (measured 23 December:
//     the three letter form in the unused bytes of one body Dawnguard.esm
//     places, in each of the four copies of its dungeon).
//   - Pictures, video, sound and fonts: the name and the six letter form, as
//     single bytes and as UTF-16. Not the three letter form: these are
//     compressed or pixel data, where three letters turn up by chance
//     (measured 16 October: nine of them hold it, in mixed case, inside
//     their compressed data, and none as a word).
//   - A Wabbajack modlist (.wabbajack, records/collection-modlist.wabbajack,
//     #6244): a zip, so its compressed bytes are not searched; every entry's
//     name and every entry inflated are, all of them, in any case. In the
//     modlist JSON each file's xxHash64 is eight random bytes written as
//     base64 (eleven letters and "="), where any three letters turn up by
//     chance (measured 16 November: 13 of revision 8's 35,443 hold the
//     three letter form, in mixed case), so those are blanked first, as a
//     PEM block is.
//   - site/lib/picture-codecs.js (#5279): the site's picture codecs, each a
//     package's file written as base64, where any three letters turn up by
//     chance (measured 14 December: the three letter form twice, in mixed
//     case). Each piece is blanked in the text, as a PEM block is, and
//     searched decoded instead, as the file it is, all of them, as single
//     bytes and as UTF-16, in any case, its WebAssembly as strictly as any
//     other program.
//   - Every other binary file (meshes, interface files, programs): all of
//     them, as single bytes and as UTF-16, in any case.
//   - Thornswood-Last.esp, which no repository holds since #2791 step 3: it
//     is made from game/data/last-plugin.recipe (tests/last-plugin-made.js)
//     and searched as a plugin. The recipe itself is searched as a binary
//     file. Without a game Data folder to make it from, that one check
//     prints SKIP and the rest still run.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const c = String.fromCharCode;
// k e i z a, then a, i, both or neither, then l.
const NAME_SRC = c(107, 101, 105, 122, 97) + '(?:' + c(97) + '?' + c(105) + '?)' + c(108);
// The same four spellings, lower case, for the binary search.
const SPELLINGS = ['', c(97), c(105), c(97, 105)].map(function (mid) { return c(107, 101, 105, 122, 97) + mid + c(108); });
// The short forms, lower case: the three letter prefix, and the six letter
// one, which its longer spelling contains.
const SHORT3 = c(107, 122, 108);
const SHORT6 = c(111, 108, 105, 118, 97, 114);
const ALL_SRC = NAME_SRC + '|' + SHORT3 + '|' + SHORT6;
const ALL = new RegExp(ALL_SRC, 'gi');

// The pattern itself works: the name and its misspelling, in any case, and
// not a word that only starts the same way; and the short forms, in any case,
// as a prefix, inside a word and inside a path.
const probe = c(75, 101, 105, 122, 97, 97, 108);
const once = function (s) { return new RegExp(ALL_SRC, 'i').test(s); };
yes('the pattern finds the name, in any case', once('x ' + probe + ' y') && once(probe.toUpperCase()));
yes('  and the one misspelling the archive had', once(c(75, 101, 105, 122, 97, 97, 105, 108)));
yes('  and nothing that only starts the same way', !once('keizer'));
yes('  and the three letter form as a prefix, inside a name and in a path, in any case',
    once(c(75) + SHORT3.slice(1) + 'Chop') && once('Data\\_disabledBy' + c(75) + SHORT3.slice(1)) &&
    once('meshes\\weapons\\' + SHORT3 + '\\' + SHORT3 + '_haybale.nif') && once(SHORT3.toUpperCase()));
yes('  and the six letter form, in its longer spelling too, in any case',
    once(c(107, 122) + SHORT6 + 'messageboard') && once('meshes\\' + SHORT6 + '-messageboard\\x.nif') && once(SHORT6.toUpperCase()));

let tracked = [];
try {
  tracked = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\0').filter(Boolean);
} catch (e) {
  console.log('git ls-files failed: ' + e.message);
}
yes('git lists the tracked files (' + tracked.length + ')', tracked.length > 100);
// #5191: the content plugin, its Last plugin's recipe and every table are
// built on the box and never committed. The build laid over this checkout
// (scripts/release/Get-ContentBuild.ps1, temp/content-laid.json) is searched
// with the tracked files, the plugin's records above all.
let laid = [];
try {
  laid = Object.keys(JSON.parse(fs.readFileSync(path.join(ROOT, 'temp', 'content-laid.json'), 'utf8')).files || {});
} catch (e) {
  console.log('NOTE  no content build is laid here (' + e.message + '); pwsh scripts/release/Get-ContentBuild.ps1 -Newest lays one');
}
const searched = Array.from(new Set(tracked.concat(laid)));

function lineOf(text, at) {
  let n = 1;
  for (let i = 0; i < at; i++) if (text.charCodeAt(i) === 10) n++;
  return n;
}

// Text with every PEM block blanked, keeping the line breaks so line numbers
// still match the file.
const PEM = /-----BEGIN [A-Z0-9 ]+-----[\s\S]*?-----END [A-Z0-9 ]+-----/g;
function withoutPem(s) {
  return s.replace(PEM, function (block) { return block.replace(/[^\n]/g, ' '); });
}
yes('a PEM block is blanked and nothing else is',
    withoutPem('a\n-----BEGIN CERTIFICATE-----\nAB' + SHORT3 + 'Z\n-----END CERTIFICATE-----\n' + SHORT3 + '\n')
      .split('\n').length === 6 &&
    new RegExp(ALL_SRC, 'gi').exec(withoutPem('a\n-----BEGIN CERTIFICATE-----\nAB' + SHORT3 + 'Z\n-----END CERTIFICATE-----\n' + SHORT3 + '\n')).index > 40);

// A record's fields with every body pose blanked, at the same length.
// A pose that is not whole 28 byte rows is no pose, and is left to be searched.
function withoutPoses(data) {
  let out = data, p = 0, big = 0;
  while (p + 6 <= data.length) {
    const tag = data.toString('latin1', p, p + 4);
    let size = data.readUInt16LE(p + 4);
    if (tag === 'XXXX') { big = data.readUInt32LE(p + 6); p += 6 + size; continue; }
    if (big) { size = big; big = 0; }
    if (tag === 'XRGD' && size > 0 && size % 28 === 0 && p + 6 + size <= data.length) {
      if (out === data) out = Buffer.from(data);
      for (let row = p + 6; row < p + 6 + size; row += 28) out.fill(0, row + 1, row + 28);
    }
    p += 6 + size;
  }
  return out;
}
// A plugin's header and every record, compressed ones inflated, as one string.
// Null when it does not read as records, which is itself a finding.
function pluginText(buf) {
  try {
    if (buf.toString('latin1', 0, 4) !== 'TES4') return null;
    const parts = [buf.subarray(0, 24 + buf.readUInt32LE(4))];
    (function walk(start, end) {
      let p = start;
      while (p + 24 <= end) {
        const tag = buf.toString('latin1', p, p + 4);
        const size = buf.readUInt32LE(p + 4);
        if (tag === 'GRUP') { walk(p + 24, p + size); p += size; continue; }
        const raw = buf.subarray(p + 24, p + 24 + size);
        parts.push(buf.subarray(p, p + 24));
        const data = (buf.readUInt32LE(p + 8) & 0x00040000) ? zlib.inflateSync(raw.subarray(4)) : raw;
        parts.push(tag === 'ACHR' || tag === 'REFR' ? withoutPoses(data) : data);
        p += 24 + size;
      }
      if (p !== end) throw new Error('a group does not add up');
    })(parts[0].length, buf.length);
    return Buffer.concat(parts).toString('latin1');
  } catch (e) { return null; }
}

// The entries of a zip, each { name, data } with its data inflated. Throws
// when it does not read as a zip of stored and deflated entries.
function zipEntries(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('no end of central directory');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = [];
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('a central directory entry does not start where it should');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error(name + ' has no local header where the directory says');
    const at = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(at, at + csize);
    if (method !== 0 && method !== 8) throw new Error(name + ' is packed by method ' + method);
    out.push({ name: name, data: method === 8 ? zlib.inflateRawSync(raw) : raw });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

// A JSON string that is an xxHash64 in base64: eleven letters and "=", its
// plus written as \u002B where the writer escapes it. Blanked to as many
// spaces, so offsets still match.
const HASH64 = /"(?:[A-Za-z0-9\/]|\\u002B|\+){11}="/g;
function withoutHashes(s) {
  return s.replace(HASH64, function (h) { return '"' + ' '.repeat(h.length - 2) + '"'; });
}
yes('an xxHash64 in base64 is blanked and nothing else is',
    withoutHashes('{"Hash":"NW\\u002Bt1' + SHORT3 + 'eQY=","To":"' + SHORT3 + '"}').indexOf(SHORT3) === withoutHashes('{"Hash":"NW\\u002Bt1' + SHORT3 + 'eQY=","To":"' + SHORT3 + '"}').lastIndexOf(SHORT3) &&
    withoutHashes('"' + SHORT3.toUpperCase() + 'FbvVgYZk="').toLowerCase().indexOf(SHORT3) < 0 && withoutHashes('"a path, not a hash="') === '"a path, not a hash="');

// The codec module's pieces: each a quoted base64 string after "base64:".
// withoutCodecs blanks them to as many spaces, so line numbers still match;
// codecPieces gives each decoded, with the line it starts on.
const CODECS = 'site/lib/picture-codecs.js';
const CODEC_PIECE = /(base64: ')([A-Za-z0-9+\/=]*)(')/g;
function withoutCodecs(s) {
  return s.replace(CODEC_PIECE, function (all, a, b64, z) { return a + ' '.repeat(b64.length) + z; });
}
function codecPieces(s) {
  const out = [];
  let m;
  CODEC_PIECE.lastIndex = 0;
  while ((m = CODEC_PIECE.exec(s)) !== null) out.push({ line: lineOf(s, m.index), bytes: Buffer.from(m[2], 'base64') });
  return out;
}
// Every spelling and both short forms, folded to lower case byte by byte (A
// to Z only), as single bytes and as UTF-16. Each form found is one hit.
function bytesHits(buf, forms) {
  const low = Buffer.from(buf);
  for (let i = 0; i < low.length; i++) if (low[i] >= 65 && low[i] <= 90) low[i] += 32;
  const found = [];
  forms.forEach(function (sp) {
    if (low.indexOf(Buffer.from(sp, 'latin1')) >= 0) found.push('as bytes');
    if (low.indexOf(Buffer.from(sp, 'utf16le')) >= 0) found.push('as UTF-16');
  });
  return found;
}
{
  const planted = "    base64: '" + Buffer.from('ab' + SHORT3.toUpperCase() + 'c').toString('base64') + "'\n    base64: 'QV" + SHORT3 + "Q='\n";
  const blank = withoutCodecs(planted);
  yes('a codec piece is blanked in the text and nothing else is',
      blank.split('\n').length === 3 && !new RegExp(ALL_SRC, 'i').test(blank) && blank.indexOf("    base64: '") === 0);
  const pieces = codecPieces(planted);
  yes('  and found decoded, with the line it starts on',
      pieces.length === 2 && pieces[0].line === 1 && pieces[1].line === 2 &&
      bytesHits(pieces[0].bytes, [SHORT3]).length === 1 && bytesHits(pieces[1].bytes, [SHORT3]).length === 0);
}
function searchModlist(rel, buf) {
  let entries;
  try { entries = zipEntries(buf); } catch (e) { hits.push(rel + ' (a modlist that does not read as a zip, so it could not be searched: ' + e.message + ')'); return; }
  entries.forEach(function (e) {
    ALL.lastIndex = 0;
    if (ALL.test(e.name)) hits.push(rel + ' (the name of its entry ' + JSON.stringify(e.name) + ')');
    const s = withoutHashes(e.data.toString('latin1'));
    let m;
    ALL.lastIndex = 0;
    while ((m = ALL.exec(s)) !== null) hits.push(rel + ' (its entry ' + e.name + ', at byte ' + m.index + ')  ' + JSON.stringify(m[0]));
  });
}

// Compressed or pixel data, where three letters turn up by chance.
const MEDIA = /\.(png|jpe?g|gif|webp|ico|bmp|tga|dds|mp3|mp4|webm|ogg|wav|flac|xwm|fuz|ttf|otf|woff2?)$/i;

const hits = [];
let text = 0, binary = 0, plugins = 0;
const pluginNames = [];
function searchPlugin(rel, buf) {
  const s = pluginText(buf);
  if (s === null) { hits.push(rel + ' (a plugin that does not read as records, so it could not be searched)'); return; }
  let m;
  ALL.lastIndex = 0;
  while ((m = ALL.exec(s)) !== null) hits.push(rel + ' (plugin, at byte ' + m.index + ' of its inflated records)  ' + JSON.stringify(m[0]));
}
searched.forEach(function (rel) {
  ALL.lastIndex = 0;
  if (ALL.test(rel)) hits.push(rel + ' (its path)');

  let buf;
  try {
    const st = fs.statSync(path.join(ROOT, rel));
    if (!st.isFile()) return;
    buf = fs.readFileSync(path.join(ROOT, rel));
  } catch (e) { return; }
  let m;
  if (/\.es[pml]$/i.test(rel)) {
    plugins++;
    pluginNames.push(path.basename(rel));
    searchPlugin(rel, buf);
    return;
  }
  if (/\.wabbajack$/i.test(rel)) {
    binary++;
    searchModlist(rel, buf);
    return;
  }
  if (buf.indexOf(0) < 0) {
    text++;
    let s = withoutPem(buf.toString('utf8'));
    if (rel === CODECS) {
      codecPieces(s).forEach(function (p) {
        bytesHits(p.bytes, SPELLINGS.concat([SHORT6, SHORT3])).forEach(function (how) {
          hits.push(rel + ':' + p.line + ' (its codec piece, decoded, ' + how + ')');
        });
      });
      s = withoutCodecs(s);
    }
    ALL.lastIndex = 0;
    while ((m = ALL.exec(s)) !== null) hits.push(rel + ':' + lineOf(s, m.index) + '  ' + JSON.stringify(m[0]));
    return;
  }
  binary++;
  // Searched natively for every spelling (bytesHits): a string of a large
  // video is slow to build and search with a regular expression.
  const forms = SPELLINGS.concat([SHORT6]).concat(MEDIA.test(rel) ? [] : [SHORT3]);
  bytesHits(buf, forms).forEach(function (how) { hits.push(rel + ' (binary, ' + how + ')'); });
});

yes('read the tracked and laid text files (' + text + '), plugins (' + plugins + ') and other binary files (' + binary + '), the build\'s ' + laid.length + ' among them',
    text > 100 && pluginNames.indexOf('Thornswood-Content.esp') >= 0 && searched.indexOf('game/data/last-plugin.recipe') >= 0 && binary > 0);
const last = require('../../tests/last-plugin-made.js').made();
if (last.buf) { searchPlugin('Thornswood-Last.esp (made from game/data/last-plugin.recipe)', last.buf); yes('read Thornswood-Last.esp, made from its recipe', true); }
else { console.log('SKIP  Thornswood-Last.esp: ' + last.why); }
hits.forEach(function (h) { console.log('      ' + h); });
yes('no tracked file names the server the content plugin was salvaged from, or its short forms (' + hits.length + ' found)', hits.length === 0);

// A body's pose is blanked, and nothing else of its record is.
{
  const sub = function (tag, data) { const h = Buffer.alloc(6); h.write(tag, 0, 'latin1'); h.writeUInt16LE(data.length, 4); return Buffer.concat([h, data]); };
  const pose = Buffer.alloc(56); pose.write(SHORT3, 29, 'latin1'); pose.write(SHORT3, 40, 'latin1');
  const named = sub('EDID', Buffer.from(SHORT3 + 'Body\x00', 'latin1'));
  const count = function (b) { return (b.toString('latin1').match(new RegExp(ALL_SRC, 'gi')) || []).length; };
  const body = Buffer.concat([named, sub('XRGD', pose), sub('XEMI', Buffer.from(SHORT3 + 'a', 'latin1'))]);
  const read = withoutPoses(body);
  yes('a body\'s pose is blanked and nothing else of its record is', count(body) === 4 && count(read) === 2 && read.length === body.length);
  yes('  and one that is not whole rows is still searched', count(withoutPoses(sub('XRGD', Buffer.from(SHORT3, 'latin1')))) === 1);
}

// The plugin reader finds a short form inside a compressed record, where a
// byte search of the file cannot see it.
{
  const edid = Buffer.from('EDID\x0b\x00' + c(75) + SHORT3.slice(1) + 'Example\x00', 'latin1');
  const packed = zlib.deflateSync(edid);
  const rec = Buffer.alloc(24 + 4 + packed.length);
  rec.write('MISC', 0, 'latin1'); rec.writeUInt32LE(4 + packed.length, 4); rec.writeUInt32LE(0x00040000, 8);
  rec.writeUInt32LE(edid.length, 24); packed.copy(rec, 28);
  const grup = Buffer.alloc(24); grup.write('GRUP', 0, 'latin1'); grup.writeUInt32LE(24 + rec.length, 4); grup.write('MISC', 8, 'latin1');
  const head = Buffer.alloc(24); head.write('TES4', 0, 'latin1');
  const planted = Buffer.concat([head, grup, rec]);
  yes('a short form inside a compressed record is invisible to a byte search',
      planted.toString('latin1').toLowerCase().indexOf(SHORT3) < 0);
  const s = pluginText(planted);
  yes('  and found by the plugin reader', s !== null && new RegExp(ALL_SRC, 'i').test(s));
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
