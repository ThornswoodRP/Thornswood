/*
  test-10619-text-saved-twice.js

      node tests/test-10619-text-saved-twice.js

  #10619. The middle dot in the site's page titles (site/lib/serve.js) was
  saved as UTF-8, read back as Windows-1252 and saved again, so every page
  title showed an A with a circumflex before the dot. A comment in
  voice/voice-server.js had the same fault. Nothing read for it, so both
  reached main.

  A  no tracked text file holds UTF-8 that was read as Windows-1252 and
     saved again. Read that way, the first byte of a character from U+0080
     to U+FFFF becomes a letter from A with a circumflex to i with a
     diaeresis, and each byte after it becomes a sign from Windows-1252's
     upper half, so the saved text holds such a letter followed at once by
     such a sign. Real text here never does.
  B  and the check finds each of those in a sample, so it cannot pass
     because it reads nothing.

  A file is text when its first 8,000 bytes hold no zero byte, as git
  decides. Nothing is written.
*/
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function yes(name, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + name); }
  else { fail++; console.log('FAIL  ' + name + (why ? ' | ' + why : '')); }
}

// Windows-1252's bytes 80 to 9F: the characters they stand for. Bytes A0 to
// FF stand for U+00A0 to U+00FF, and the five it leaves unset for the same
// code points, as an editor that reads them keeps them.
const CP1252 = { 0x80: 0x20AC, 0x82: 0x201A, 0x83: 0x0192, 0x84: 0x201E, 0x85: 0x2026, 0x86: 0x2020,
  0x87: 0x2021, 0x88: 0x02C6, 0x89: 0x2030, 0x8A: 0x0160, 0x8B: 0x2039, 0x8C: 0x0152, 0x8E: 0x017D,
  0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201C, 0x94: 0x201D, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014,
  0x98: 0x02DC, 0x99: 0x2122, 0x9A: 0x0161, 0x9B: 0x203A, 0x9C: 0x0153, 0x9E: 0x017E, 0x9F: 0x0178 };
const upper = [];
for (let b = 0x80; b <= 0xBF; b++) upper.push(String.fromCharCode(CP1252[b] || b));
const leads = [];
for (let b = 0xC2; b <= 0xEF; b++) leads.push(String.fromCharCode(b));
const esc = (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0');
const SAVED_TWICE = new RegExp('[' + leads.map(esc).join('') + '][' + upper.map(esc).join('') + ']');

function found(bytes) {
  const text = bytes.toString('utf8');
  const out = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) if (SAVED_TWICE.test(lines[i])) out.push(i + 1);
  return out;
}

function savedTwice(s) {
  // What an editor writes when it reads UTF-8 as Windows-1252 and saves UTF-8.
  let back = '';
  for (const b of Buffer.from(s, 'utf8')) back += String.fromCharCode(CP1252[b] || b);
  return Buffer.from(back, 'utf8');
}

// B first: the check reads each kind of damage.
for (const [name, s] of [['a middle dot', 'Rules \u00B7 Thornswood'], ['a section sign', '\u00A75.5.3'],
                         ['an e with an acute', 'caf\u00E9'], ['a curly quote', '\u201Cyes\u201D'],
                         ['a dash', 'one \u2014 two'], ['a euro sign', '\u20AC5']]) {
  yes('B  the check finds ' + name + ' saved twice', found(savedTwice(s)).length === 1, savedTwice(s).toString('latin1'));
  yes('B  and not ' + name + ' saved once', found(Buffer.from(s, 'utf8')).length === 0);
}

// A: every tracked text file.
const files = cp.execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, maxBuffer: 1 << 28 })
  .toString('utf8').split('\0').filter(Boolean);
let read = 0;
const bad = [];
for (const f of files) {
  let bytes;
  try { bytes = fs.readFileSync(path.join(ROOT, f)); } catch (e) { continue; }
  if (bytes.subarray(0, 8000).includes(0)) continue;
  read++;
  for (const line of found(bytes)) bad.push(f + ':' + line);
}
yes('A  the tracked text files were read (' + read + ')', read > 1000);
yes('A  no tracked text file holds UTF-8 saved again as if it were Windows-1252', bad.length === 0, bad.join(', '));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
