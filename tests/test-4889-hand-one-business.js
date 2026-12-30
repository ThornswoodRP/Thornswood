/*
  test-4889-hand-one-business.js

      node tests/test-4889-hand-one-business.js

  #4889. One business is capped on a Discord account (docs/systems/factions.md),
  and founding a second is refused. Staff handing a business on moved it to
  the new owner's account without that check, so one account could end up
  owning two.

    H1  staff cannot hand a business to a member whose account already owns
        another business, and the book stays where it was
    H2  handing it to another character on the owner's own account still
        works: that account still owns one
    H3  once the other business is gone, the same hand-on works

  Runs the real thornswoodBooks() out of game/gamemode.js, as test-books.js
  does; its saves go to a scratch folder.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const GM = process.env.GM || path.join(ROOT, 'game', 'gamemode.js');
const src = fs.readFileSync(GM, 'utf8').split(String.fromCharCode(13)).join('');
const start = src.indexOf('/* BOOKS-START */');
const end = src.indexOf('/* BOOKS-END */');
const block = start >= 0 && end > start ? src.slice(start, end) : '';

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
yes('the book block is in gamemode.js', !!block && /function thornswoodBooks\(/.test(block));

// Ada (1) and her second character Asa (5) share account a; Bjorn (4) is
// account b. Both accounts hold Business Owner. 9 is staff.
const NAMES = { 1: 'Ada', 4: 'Bjorn', 5: 'Asa', 9: 'Staffer' };
function roles(pid) {
  pid = Number(pid);
  if (pid === 1 || pid === 5) { return { business: true, leads: [], staff: false, account: 'discord-a' }; }
  if (pid === 4) { return { business: true, leads: [], staff: false, account: 'discord-b' }; }
  if (pid === 9) { return { business: false, leads: [], staff: true, account: 'discord-staff' }; }
  return { business: false, leads: [], staff: false, account: 'p:' + pid };
}

function make(dir, clock) {
  const box = {
    globalThis: null,
    env: {
      fs: fs, path: path, privDir: dir, saveWhole: require('./fixtures/write-whole'),
      now: function () { return clock.t; },
      roles: roles,
      silenced: function () { return false; },
      nameOf: function (actorId, pid) { return NAMES[pid] || 'M' + pid; },
      find: function (actorId, who) {
        const n = Number(who);
        if (!n) { return { actorId: 0, pid: 0, name: '', why: 'Nobody here by that name.' }; }
        return { actorId: 50 + n, pid: n, name: NAMES[n] || 'M' + n, why: '' };
      },
      offer: function () { return ''; },
      refresh: function () {},
      online: function () { return {}; },
      atBox: function () { return ''; }
    }
  };
  box.globalThis = box;
  vm.createContext(box);
  const parseNumber = require('./fixtures/character-number-source')(src);
  vm.runInContext(parseNumber + '\n' + block + '\nthis.api = thornswoodBooks(env);', box, { filename: 'books.js' });
  return require('./fixtures/books-driver')(box.api);
}
function parts(line) { return line.trim().split(/\s+/); }

if (block) {
  const clock = { t: 1700000000000 };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-4889-'));
  let api = make(dir, clock);
  const say = function (pid, line) { return api.command({ actorId: 50 + pid, profileId: pid, parts: parts(line) }); };
  const bookNamed = function (name) { return api.books().filter(function (b) { return b.name === name; })[0]; };

  yes('Ada founds The Bee', say(1, '/book new business The Bee') === 'Founded The Bee.');
  yes('Bjorn founds The Hive', say(4, '/book new business The Hive') === 'Founded The Hive.');
  const bee = bookNamed('The Bee');
  say(1, '/book invite ' + bee.id + ' 4');
  yes('Bjorn, in a business of his own, does not join a second', /in a business already/.test(api.accept(4, 'Bjorn').text));
  // Somebody in two from before that rule (21 Dec 2026) is still in both.
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'books.json'), 'utf8'));
  saved.books.filter(function (b) { return b.id === bee.id; })[0].members.push({ pid: 4, name: 'Bjorn', role: 'Member' });
  fs.writeFileSync(path.join(dir, 'books.json'), JSON.stringify(saved));
  api = make(dir, clock);
  say(1, '/book invite ' + bee.id + ' 5');
  yes('Asa, on Ada\'s account, joins The Bee', api.accept(5, 'Asa').ok === true);

  // ------------------------------------------- H1: a second business ---
  const refused = say(9, '/book give ' + bee.id + ' | #4');
  yes('H1 staff cannot hand The Bee to Bjorn, whose account owns The Hive (' + refused + ')',
      !/owns The Bee/.test(refused) && /already (has|owns) a business/.test(refused));
  const still = bookNamed('The Bee');
  yes('H1 and The Bee stays Ada\'s, on her account', still.owner === 1 && still.account === 'discord-a');
  const perAccount = api.books().filter(function (b) { return b.kind === 'business' && b.account === 'discord-b'; });
  yes('H1 Bjorn\'s account owns one business, not two', perAccount.length === 1);

  // ------------------------------------- H2: the owner's own account ---
  const alt = say(9, '/book give ' + bee.id + ' | #5');
  yes('H2 staff can hand The Bee to Asa, on the same account (' + alt + ')', /Asa owns The Bee/.test(alt));
  yes('H2 and it is still one business on that account',
      api.books().filter(function (b) { return b.kind === 'business' && b.account === 'discord-a'; }).length === 1);

  // ------------------------------------- H3: once the other is gone ---
  const hive = bookNamed('The Hive');
  yes('Bjorn disbands The Hive', /Disbanded The Hive/.test(say(4, '/book disband ' + hive.id)));
  const now = say(9, '/book give ' + bee.id + ' | #4');
  yes('H3 now staff can hand The Bee to Bjorn (' + now + ')', /Bjorn owns The Bee/.test(now));
  yes('H3 and his account owns that one business',
      api.books().filter(function (b) { return b.kind === 'business' && b.account === 'discord-b'; }).length === 1);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
