// test-4149-helpme-faults.js
//
//     node game/tests/test-4149-helpme-faults.js
//
// #4149. A fault line sent people to one of three places: most said "Say so
// in the dev channel.", one said "#bugs" and the unreadable-quests and
// unreadable-character lines said /helpme. The commands page names /helpme as
// how anybody reaches staff, and the glossary's "dev channel" is the dev
// build's update channel, so somebody told to go there could not tell where
// it was. Each line was written by hand where it is said, and nothing held
// them to one place.
//
//   H  the help names /helpme as how anybody reaches staff, and the gamemode
//      answers it
//   D  no string literal in the gamemode or the panels sends anybody to the
//      dev channel, but the lines only staff are shown (a staff command, a
//      staff card's answer, a staff press), which are listed below with why
//   B  none sends anybody to #bugs
//   P  the lines that send a person on say "Tell staff with /helpme"
//
// Reads files only.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n'); }
function sources() {
  const out = [];
  for (const d of ['game/gamemode', 'game/ui']) {
    for (const n of fs.readdirSync(path.join(ROOT, d)).sort()) {
      if (/\.(ts|js)$/.test(n)) { out.push(d + '/' + n); }
    }
  }
  return out;
}
// The single and double quoted literals of a line, as written.
function literals(code) {
  const out = [];
  const re = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g;
  let m;
  while ((m = re.exec(code))) { out.push(m[1] !== undefined ? m[1] : m[2]); }
  return out;
}
// Lines of code without the comment lines, so a comment's words are not taken
// for something said.
function codeLines(src) {
  return src.split('\n').map(function (ln) {
    const t = ln.trim();
    return (t.indexOf('//') === 0 || t.indexOf('*') === 0 || t.indexOf('/*') === 0) ? '' : ln;
  });
}

// Only staff see these, and staff are in the dev channel, where a fault in a
// staff tool is put right. Each is the file and words of its literal.
const STAFF_ONLY = [
  ['game/gamemode/staff.ts', 'The staff crafting tools are not running', '/craftstaff, a staff command'],
  ['game/gamemode/staff.ts', 'Property is not running on this server right now', '/unclaim, a staff command'],
  ['game/gamemode/staff-crafting.ts', 'The staff crafting tools are not running', 'the staff crafting command'],
  ['game/gamemode/staff.ts', 'The staff down tools are not running', '/downstaff, a staff command'],
  ['game/gamemode/staff.ts', 'settings are not running on this server', '/menustaff, a staff command from the Esc menu'],
  ['game/gamemode/staff-down.ts', 'The staff down tools are not running', 'the staff down command'],
  ['game/gamemode/embassy-and-remnant.ts', 'changes until it is put right', '/embassy and /remnant, admin commands'],
  ['game/gamemode/embassy-and-remnant.ts', 'The roll could not be written', '/embassy and /remnant, admin commands'],
  ['game/gamemode/company-terms.ts', 'no staff press is taken', 'a staff press'],
  ['game/gamemode/furniture.ts', 'no staff press is taken', 'a staff press'],
  ['game/gamemode/market-stalls-bundle.ts', 'no staff press is taken', 'a staff press'],
  ['game/gamemode/property.ts', 'no staff press is taken', 'a staff press'],
  ['game/gamemode/world-stage.ts', 'no staff press is taken', 'a staff press'],
  ['game/gamemode/property.ts', 'The world stage is not running', 'the world card on the Esc menu\'s Office tab, for staff'],
  ['game/gamemode/property.ts', 'terms are not running on this server', 'the company terms card on the Esc menu\'s Office tab, for staff'],
  ['game/ui/thornswood-menu-craft.js', 'say in the dev channel what changed for them', 'the staff crafting card on the Esc menu\'s Office tab']
];
function staffOnly(f, lit) {
  return STAFF_ONLY.some(function (s) { return s[0] === f && lit.indexOf(s[1]) >= 0; });
}

// ---- H. where people go --------------------------------------------------
const help = read('site/data/help.md');
yes('H1 the help says /helpme is how anybody reaches staff', /Type \*\*\/helpme\*\*/.test(help) && /staff/.test(help));
yes('H2 and the gamemode answers /helpme', /'\/helpme'/.test(read('game/gamemode/asking-staff.ts')));

// ---- D, B, P. every literal ----------------------------------------------
const dev = [], bugs = [], seen = {};
let helpme = 0;
for (const f of sources()) {
  if (/(^|\/)gamemode\.js$/.test(f)) { continue; }
  codeLines(read(f)).forEach(function (ln, i) {
    for (const s of literals(ln)) {
      if (/dev channel/i.test(s)) {
        if (staffOnly(f, s)) { seen[f + '|' + s] = true; }
        else { dev.push(f + ':' + (i + 1)); }
      }
      if (/#bugs\b/.test(s)) { bugs.push(f + ':' + (i + 1)); }
      if (/Tell staff with \/helpme/.test(s)) { helpme++; }
    }
  });
}
yes('D1 no line people are shown sends them to the dev channel' + (dev.length ? ' (' + dev.length + ': ' + dev.join(', ') + ')' : ''),
  dev.length === 0);
const staffSeen = Object.keys(seen).length;
yes('D2 the staff-only lines that name it are the ' + STAFF_ONLY.length + ' listed here (' + staffSeen + ' found)',
  staffSeen === STAFF_ONLY.length);
yes('B1 none sends anybody to #bugs' + (bugs.length ? ' (' + bugs.join(', ') + ')' : ''), bugs.length === 0);
yes('P1 the lines that send a person on say "Tell staff with /helpme" (' + helpme + ')', helpme >= 40);

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
