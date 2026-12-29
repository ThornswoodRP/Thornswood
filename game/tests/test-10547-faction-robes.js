// test-10547-faction-robes.js
//
// #10547, a faction's own clothes are a robe for its members. Patrick, 27
// December 2026, page answer A: Volkihar clothing, Forsworn furs and the
// cultists' clothes count as a robe for that faction's members, and for
// nobody else.
//
// The engine checks the cast (its own tests, "[SpellcastingRobes]"). This runs
// the real faction robes block and the real books out of game/gamemode.js,
// over a fake mp that keeps what the engine was told, and proves:
//   A. every garment is a body piece the load order has, named once
//   B. at load the engine is told them all, and everybody in the world theirs
//   C. taken into a faction's book and put out of it, a character is told at
//      once; somebody in none is told none
//   D. the arrival tells a character that comes in
//
// Read only; the books are kept in a temporary folder.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const REPO = path.join(__dirname, '..', '..');
const src = fs.readFileSync(process.env.GM || path.join(REPO, 'game', 'gamemode.js'), 'utf8').replace(/\r/g, '');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function between(a, b, from) {
  const i = src.indexOf(a, from ? src.indexOf(from) : 0), j = i < 0 ? -1 : src.indexOf(b, i);
  if (i < 0 || j < 0) { throw new Error('not in the gamemode: ' + a); }
  return src.slice(i, j + b.length);
}

const ROBES = between('// ==== thornswood faction robes ====', '// ==== end thornswood faction robes ====');
const RULES = between('// ==== thornswood progression ====', '// ==== end thornswood progression ====');
const BOOKS = between('/* BOOKS-START */', '/* BOOKS-END */');
const TRADITIONS_OF = between('  function traditionsOf(actorId) {', '\n  }\n', '// ==== thornswood college ====');
const TRADITIONS_OF_PROFILE = between('  function traditionsOfProfile(pid) {', '\n  }\n', '// ==== thornswood college ====');

const ids = {};
const LEADER = 0xff000001, FURS = 0xff000002, LATE = 0xff000003;
const people = { [LEADER]: 1, [FURS]: 2, [LATE]: 3 };
let here = [LEADER, FURS];
const told = {};
let members = null;
const mp = require('../../tests/stand-in-engine.js')({
  get(id, name) { return id === 0 ? here.slice() : name === 'profileId' ? people[id] : undefined; },
  getIdFromDesc(desc) { ids[desc] = ids[desc] || 0x1000 + Object.keys(ids).length; return ids[desc]; },
  setMemberRobes(list) { members = Array.from(list); },
  setOwnRobes(id, list) { told[id] = Array.from(list); }
});
const tables = require('../../tests/gamemode-tables.js');
const box = { mp, table: (name) => tables.table(name), console: { log() {} }, require, Date, setTimeout, clearTimeout };
box.globalThis = box;
vm.createContext(box);
vm.runInContext(RULES, box);
vm.runInContext('(function () { var g = globalThis, P = g.__thornswoodProgression; function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }\n' +
  TRADITIONS_OF + TRADITIONS_OF_PROFILE + '\ng.__thornswoodCollege = { traditionsOf: traditionsOf }; })();', box);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-10547-'));
box.env = {
  fs, path, privDir: dir, saveWhole: require('../../tests/fixtures/write-whole'), now: () => Date.now(),
  roles: (pid) => ({ business: false, leads: Number(pid) === 1 ? ['Forsworn Leader'] : [], staff: false, account: 'a' + pid }),
  silenced: () => false, nameOf: (actorId, pid) => 'M' + pid,
  find: (actorId, who) => ({ actorId: 0xff000000 + Number(who), pid: Number(who), name: 'M' + who, why: '' }),
  offer: () => '', refresh() {}, online: () => ({}), atBox: () => '',
  saved() { if (box.__thornswoodFactionRobes) { box.__thornswoodFactionRobes.tellAll(); } }
};
vm.runInContext(BOOKS + '\nglobalThis.__thornswoodBooks = thornswoodBooks(env);', box);
vm.runInContext(ROBES, box);
const R = box.__thornswoodFactionRobes;
const idsOf = (key) => Array.from(R.CLOTHES[key]).map((d) => ids[d]);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ------------------------------------------------------------- A. the table
const warmth = JSON.parse(fs.readFileSync(path.join(REPO, 'game', 'data', 'warmth.json'), 'utf8')).items;
const traditions = Object.keys(box.__thornswoodProgression.TRADITIONS);
yes('A every tradition has its clothes, and nothing else has any', same(Object.keys(R.CLOTHES).sort(), traditions.sort()));
const all = [].concat(...Object.keys(R.CLOTHES).map((k) => Array.from(R.CLOTHES[k])));
const not = all.filter((d) => !warmth[d] || warmth[d].c !== 'body');
yes('A each is a body piece in the load order (' + (not.join(', ') || 'all ' + all.length) + ')', not.length === 0);
yes('A and is named once', new Set(all).size === all.length);
const WORDS = { volkihar: /vampire/i, forsworn: /forsworn/i, daedric: /cultist/i };
const listed = new Set(all);
// Not clothes of the Clan: the skins of vampires' creatures, and a mod's dress.
const NEITHER = (d) => /Skin/.test(warmth[d].e) || d === '32528:SkyrimSewers.esp';
const missed = Object.keys(warmth).filter((d) => warmth[d].c === 'body' && !listed.has(d) && !NEITHER(d) &&
  Object.values(WORDS).some((w) => w.test(warmth[d].e || '')));
yes('A no other body piece in the load order is named for one of them (' + (missed.map((d) => d + ' ' + warmth[d].e).join(', ') || 'none') + ')',
    missed.length === 0);

// ------------------------------------------------------------- B. at load
yes('B the engine is told every garment', same(members, all.map((d) => ids[d])));
yes('B and somebody in no faction that they cast in none', same(told[FURS], []));

// ------------------------------------------------------------- C. the book
const books = require('../../tests/fixtures/books-driver')(box.__thornswoodBooks);
const say = (actorId, pid, line) => books.command({ actorId, profileId: pid, parts: line.split(' ') });
const founded = say(LEADER, 1, '/book new faction The Forsworn');
yes('C the Leader who founds the book casts in Forsworn furs (' + founded + ')', same(told[LEADER], idsOf('forsworn')));
yes('C and nobody else does', same(told[FURS], []));
const id = books.books()[0].id;
const invited = say(LEADER, 1, '/book invite ' + id + ' 2');
const joined = books.accept(2, 'M2');
yes('C a member taken in casts in them at once (' + JSON.stringify(joined || invited) + ')', same(told[FURS], idsOf('forsworn')));
const out = say(FURS, 2, '/book leave ' + id);
yes('C and stops when they leave (' + out + ')', same(told[FURS], []));

// ------------------------------------------------------------- D. arriving
yes('D somebody who was not here was not told', told[LATE] === undefined);
here.push(LATE);
R.tell(LATE);
yes('D and is when they arrive', same(told[LATE], []));
yes('D the arrival does that for everybody who comes in',
    /__thornswoodFactionRobes\.tell\(actorId\)/.test(between('  function arrival(actorId) {', '\n  }\n')));
yes('D and the books tell the block of every save',
    /saved: function \(\) \{ if \(g\.__thornswoodFactionRobes\) \{ g\.__thornswoodFactionRobes\.tellAll\(\); \} \}/.test(src));

fs.rmSync(dir, { recursive: true, force: true });
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
