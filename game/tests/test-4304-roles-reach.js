/*
  test-4304-roles-reach.js

  #4304. In a business or faction book, the Roles permission let its holder
  set any role's permissions and put anybody, themselves too, on any role. So
  Roles handed out every other permission: a member could light Prices on
  their own role and move a hold's trader prices from the book.

  Roles now reaches only as far as the permissions its holder holds
  (docs/systems/factions.md, Roles). Run here against the real
  thornswoodBooks() taken out of game/gamemode.js: a Roles holder cannot
  switch on a permission they lack, cannot touch a role that holds one, and
  cannot move anybody onto or off such a role; the owner and staff still can;
  and the view tells J which buttons are out of reach.

  Read only. Prints PASS or FAIL per check and exits 1 when any fails.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const GM = process.env.GM || path.join(ROOT, 'game', 'gamemode.js');
// Every permission a role can hold, in the order the Roles page shows them.
const EVERY = ['Read', 'Speak', 'Prices', 'Invite', 'Roles', 'Coffer', 'Gold', 'Storage', 'Board', 'Events', 'Look'];
const CR = String.fromCharCode(13);
const src = fs.readFileSync(GM, 'utf8').split(CR).join('');
const start = src.indexOf('/* BOOKS-START */');
const end = src.indexOf('/* BOOKS-END */');
const block = start >= 0 && end > start ? src.slice(start, end) : '';

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

yes('the book block is in gamemode.js', !!block && /function thornswoodBooks\(/.test(block));

function rolesFor(pid) {
  pid = Number(pid);
  if (pid === 1) { return { business: true, leads: [], staff: false, account: 'discord-a' }; }
  if (pid === 9) { return { business: false, leads: [], staff: true, account: 'discord-staff' }; }
  return { business: false, leads: [], staff: false, account: 'p:' + pid };
}

function make(dir) {
  const box = {
    globalThis: null,
    env: {
      fs: fs, saveWhole: require('../../tests/fixtures/write-whole'),
      path: path,
      privDir: dir,
      now: function () { return 1700000000000; },
      roles: rolesFor,
      silenced: function () { return false; },
      nameOf: function (actorId, pid) {
        if (Number(pid) === 1) { return 'Ada'; }
        if (Number(pid) === 4) { return 'Bjorn'; }
        return 'M' + pid;
      },
      find: function (actorId, who) {
        const n = Number(who);
        if (!n) { return { actorId: 0, pid: 0, name: '', why: 'Nobody here by that name.' }; }
        return { actorId: 50 + n, pid: n, name: 'M' + n, why: '' };
      },
      offer: function () { return ''; },
      refresh: function () { },
      online: function () { return {}; },
      atBox: function () { return ''; }
    }
  };
  box.globalThis = box;
  vm.createContext(box);
  vm.runInContext(block + '\nthis.api = thornswoodBooks(env);', box, { filename: 'books.js' });
  return require('../../tests/fixtures/books-driver')(box.api);
}

function parts(line) { return line.trim().split(/\s+/); }

if (block) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-4304-'));
  const api = make(dir);
  function say(pid, line) { return api.command({ actorId: pid, profileId: pid, parts: parts(line) }); }
  function book() { return api.books()[0]; }
  function role(name) { return book().roles.filter(function (r) { return r.name === name; })[0]; }
  function roleOf(name) { return book().members.filter(function (m) { return m.name === name; })[0].role; }

  yes('Ada founds The Bee', say(1, '/book new business The Bee') === 'Founded The Bee.');
  const id = book().id;
  for (const n of [4, 5, 6]) {
    say(1, '/book invite ' + id + ' ' + n);
    api.accept(n, n === 4 ? 'Bjorn' : 'M' + n);
  }
  yes('Bjorn, M5 and M6 are in the book on Member', book().members.length === 4 &&
      roleOf('Bjorn') === 'Member' && roleOf('M5') === 'Member' && roleOf('M6') === 'Member');

  // The owner makes a Steward who sets roles, and a Clerk who sets prices.
  say(1, '/book role ' + id + ' new | Steward');
  say(1, '/book role ' + id + ' new | Clerk');
  yes('the owner sets Steward to Read, Roles and Speak',
      say(1, '/book role ' + id + ' perm | Steward | Read Roles Speak') === 'Set Steward.');
  yes('the owner sets Clerk to Read, Prices and Speak',
      say(1, '/book role ' + id + ' perm | Clerk | Read Prices Speak') === 'Set Clerk.');
  yes('the owner puts Bjorn on Steward', say(1, '/book member ' + id + ' role | Bjorn | Steward') === 'Bjorn is Steward.');
  yes('the owner puts M5 on Clerk', say(1, '/book member ' + id + ' role | M5 | Clerk') === 'M5 is Clerk.');

  // The report: light Prices on your own role.
  const ownPrices = say(4, '/book role ' + id + ' perm | Steward | Read Roles Speak Prices');
  yes('a Roles holder cannot light Prices on their own role, and is told why',
      /do not hold Prices/.test(ownPrices) && JSON.stringify(role('Steward').perms) === '["Read","Speak","Roles"]');
  yes('nor Invite on Member',
      /do not hold Invite/.test(say(4, '/book role ' + id + ' perm | Member | Read Speak Invite')) &&
      JSON.stringify(role('Member').perms) === '["Read","Speak"]');
  yes('and the price line is still refused to them',
      /cannot set prices/.test(say(4, '/book price ' + id + ' | Iron dagger | 12 | -')) && book().prices.length === 0);

  // The other way round: put yourself on a role that already holds Prices.
  yes('a Roles holder cannot put themselves on a role holding Prices',
      /Clerk holds Prices/.test(say(4, '/book member ' + id + ' role | Bjorn | Clerk')) && roleOf('Bjorn') === 'Steward');
  yes('nor somebody else',
      /Clerk holds Prices/.test(say(4, '/book member ' + id + ' role | M6 | Clerk')) && roleOf('M6') === 'Member');
  yes('nor move somebody off it',
      /Clerk holds Prices/.test(say(4, '/book member ' + id + ' role | M5 | Member')) && roleOf('M5') === 'Clerk');
  yes('nor take Prices off it',
      /Clerk holds Prices/.test(say(4, '/book role ' + id + ' perm | Clerk | Read Speak')) &&
      JSON.stringify(role('Clerk').perms) === '["Read","Speak","Prices"]');
  yes('nor rename it',
      /Clerk holds Prices/.test(say(4, '/book role ' + id + ' rename | Clerk | Member Two')) && !!role('Clerk'));

  // What stays theirs: the roles within their own.
  yes('a Roles holder still makes a role', say(4, '/book role ' + id + ' new | Runner') === 'Made the role Runner.');
  yes('and gives it what they hold themselves, Roles included',
      say(4, '/book role ' + id + ' perm | Runner | Read Speak Roles') === 'Set Runner.' &&
      JSON.stringify(role('Runner').perms) === '["Read","Speak","Roles"]');
  yes('and puts somebody on it', say(4, '/book member ' + id + ' role | M6 | Runner') === 'M6 is Runner.');
  yes('and moves them back', say(4, '/book member ' + id + ' role | M6 | Member') === 'M6 is Member.');
  yes('and renames a role within their reach', say(4, '/book role ' + id + ' rename | Runner | Porter') === 'Renamed Runner to Porter.');

  // What J is told, so the out-of-reach buttons are shut before a press.
  const bjornBook = api.view(4, {}).books[0];
  const locked = {};
  bjornBook.roles.forEach(function (r) { locked[r.name] = r.locked; });
  yes('the view tells the Roles holder which permissions they can give',
      JSON.stringify(bjornBook.grant) === '["Read","Speak","Roles"]');
  yes('and that Clerk is out of their reach and the rest are not',
      locked.Clerk === true && locked.Member === false && locked.Steward === false && locked.Porter === false);
  const adaBook = api.view(1, {}).books[0];
  yes('the owner can give every permission and no role is locked to them',
      JSON.stringify(adaBook.grant) === JSON.stringify(EVERY) &&
      adaBook.roles.every(function (r) { return r.locked === false; }));
  const memberBook = api.view(6, {}).books[0];
  yes('somebody without Roles is sent no roles and nothing to give',
      memberBook.roles.length === 0 && JSON.stringify(memberBook.grant) === '[]');

  // The owner and staff are not bounded.
  yes('the owner can still light Prices on Steward',
      say(1, '/book role ' + id + ' perm | Steward | Read Roles Speak Prices') === 'Set Steward.');
  yes('and once Bjorn holds Prices, Clerk is within his reach',
      say(4, '/book member ' + id + ' role | M6 | Clerk') === 'M6 is Clerk.');
  yes('staff can set any role', say(9, '/book role ' + id + ' perm | Member | Read Speak Invite') === 'Set Member.');

  // The front half: the Roles page shuts what the server would refuse.
  const page = fs.readFileSync(path.join(ROOT, 'game', 'ui', 'thornswood-menu-business.js'), 'utf8');
  yes('the Roles page reads grant and locked and shuts those switches',
      /\.grant/.test(page) && /\.locked/.test(page) && /disabled/.test(page));

  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
}

console.log((fail ? 'FAIL' : 'PASS') + '  test-4304-roles-reach: ' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
