// #10052: the door's note() and the gamemode's log() keep each entry on one
// line. Both write what they are given; the door notes the site's answers
// (an error, a reason, the keys sent and up to 120 characters of a reply that
// is not JSON), and a line break in that split one entry into two, the second
// half reading as an entry of its own. Each is lifted out of gamemode.js by
// text and run in a temp folder, and every control character it is handed
// must come out as a space, on the console and in the file.
//
// GM names another gamemode.js to read, so the check can be run against an
// older build.

const fs = require('fs');
const path = require('path');
const os = require('os');
const standInEngine = require('../../tests/stand-in-engine');

const SRC = process.env.GM || path.join(__dirname, '..', '..', 'game', 'gamemode.js');
const text = fs.readFileSync(SRC, 'utf8');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function slice(from, to) {
  const a = text.indexOf(from);
  const b = a < 0 ? -1 : text.indexOf(to, a);
  return a < 0 || b < 0 ? '' : text.slice(a, b);
}
function quietly(fn) {
  const said = [];
  const was = console.log;
  console.log = function () { said.push(Array.prototype.slice.call(arguments).join(' ')); };
  try { fn(); } finally { console.log = was; }
  return said;
}
// Every control character there is, between words, so each one is seen.
const NASTY = 'one\ntwo\r\nthree\rfour\tfive\u0000six\u001bseven\u007feight';
const FLAT = 'one two  three four five six seven eight';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-10052-'));
const home = process.cwd();
process.chdir(work);
process.on('exit', function () {
  try { process.chdir(home); } catch (e) { }
  try { fs.rmSync(work, { recursive: true, force: true }); } catch (e) { }
});

// ------------------------------------------------------------ the door ---
const doorBlock = slice("  var logFailed = '';", '\n  // Everybody this pass has already decided about');
yes('the door\'s note() is in gamemode.js the way this expects', /function note\(line\)/.test(doorBlock));
if (doorBlock) {
  const LOG = path.join(work, 'door.log');
  // eslint-disable-next-line no-unused-vars
  const note = new Function('fs', 'LOG', doorBlock + '\nreturn note;')(fs, LOG);
  const said = quietly(function () { note('the site sent something that is not a list: ' + NASTY); });
  const file = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : '';
  const lines = file.split('\n').filter(Boolean);
  yes('D1 a note with control characters is one line in door.log (' + lines.length + ' lines)',
      lines.length === 1 && lines[0].endsWith('not a list: ' + FLAT));
  yes('D2 and one line on the console, its control characters spaces',
      said.length === 1 && said[0] === '[thornswood door] the site sent something that is not a list: ' + FLAT);
}

// ----------------------------------------------------- the gamemode's log ---
const a = text.indexOf('let logFile = null;');
const idAt = text.indexOf('Which gamemode.js this is.');
const b = idAt < 0 ? -1 : text.lastIndexOf('/*', idAt);
yes('the gamemode\'s log() is in gamemode.js the way this expects', a >= 0 && b > a);
if (a >= 0 && b > a) {
  fs.writeFileSync('server-settings.json', JSON.stringify({ dataDir: 'data' }));
  fs.mkdirSync('data');
  // The engine's whole-file write, through which the log says its state.
  // eslint-disable-next-line no-unused-vars
  const mp = standInEngine({ writeFileWhole: function (p, t) { fs.writeFileSync(p, t); } });
  const block = text.slice(a, b);
  // eslint-disable-next-line no-eval
  const gmLog = (function () { return eval(block + '\n;({ log: log })'); })().log;
  const said = quietly(function () { gmLog('a reason', NASTY, undefined, 'last'); });
  const file = fs.existsSync('thornswood.log') ? fs.readFileSync('thornswood.log', 'utf8') : '';
  const lines = file.split('\n').filter(Boolean);
  const want = '[thornswood] a reason ' + FLAT + '  last';
  yes('L1 a log line with control characters is one line in thornswood.log (' + lines.length + ' lines)',
      lines.length === 1 && lines[0].endsWith(want));
  yes('L2 and one line on the console, its control characters spaces',
      said.filter(function (l) { return l.indexOf('[thornswood] a reason') === 0; }).join('|') === want);
  const before = said.length;
  const plain = quietly(function () { gmLog('plain', 3, null); });
  yes('L3 a line with none is written as it was given, an empty part left empty',
      before > 0 && plain.indexOf('[thornswood] plain 3 ') !== -1);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
