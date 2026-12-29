/*
  test-4305-business-frozen.js

      node tests/test-4305-business-frozen.js

  #4305. Business Owner (or a Dev seat) was read only when a business was
  founded, so an account that lost the role kept setting the book's prices and
  its lists in the holds' boxes kept counting in traders' prices. Patrick's
  answer (dec_lSLk_WE82TPJfLmaZjbetg, A, 6 Dec 2026): freeze it until the role
  returns. The book, its members and its chat stay; nobody sets or submits its
  prices; its lists stop counting; all of it works again once the role is back.

    D  the door answers whether a profile's account holds Business Owner or the
       Dev role, from the role list itself: true or false, and null when the
       list is not there (no file, or the site sent none), so a missing list is
       never read as everybody losing it. It needs no pass proof, so an owner
       who is offline still holds it, and another character on the account
       counts.
    F  the books block freezes a business whose owner's account no longer
       holds it: prices and submit refused, its copies left out of the hold
       price and the catalogue but still stored, the book, members and chat
       kept; and it all comes back with the role. Unknown (null) freezes
       nothing. Staff can hand it to a member whose account holds the role.
    J  the business's own pages say it is frozen and why.

  Runs the door and book blocks out of the built game/gamemode.js.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const standInEngine = require('./stand-in-engine');
const writeWhole = require('./fixtures/write-whole');

const ROOT = path.join(__dirname, '..');
const GM = process.env.GM || path.join(ROOT, 'game', 'gamemode.js');
const gm = fs.readFileSync(GM, 'utf8').split(String.fromCharCode(13)).join('');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// ------------------------------------------------------------------- D
{
  const d0 = gm.indexOf('// ==== thornswood door ====');
  const d1 = gm.indexOf('// ==== end thornswood door ====');
  const files = {};
  const FILE = path.join('private', 'allowed.json');
  const clock = { t: 1700000000000 };
  class FakeDate extends Date { static now() { return clock.t; } }
  const fakeFs = {
    readFileSync: function (p) { if (!Object.prototype.hasOwnProperty.call(files, p)) { const e = new Error('ENOENT'); e.code = 'ENOENT'; throw e; } return files[p]; },
    writeFileSync: function (p, s) { files[p] = String(s); }, appendFileSync: function () { }, existsSync: function () { return true; },
    mkdirSync: function () { }, statSync: function () { return { mtimeMs: 0 }; }
  };
  const box = {
    console: { log: function () { }, error: function () { } },
    require: function (m) { if (m === 'fs') return fakeFs; if (m === 'path') return path; return { get: function () { return { on: function () { }, setTimeout: function () { } }; }, request: function () { return { on: function () { }, end: function () { }, setTimeout: function () { } }; } }; },
    Buffer: Buffer, Date: FakeDate, Math: Math, Number: Number, String: String, Array: Array, Object: Object, JSON: JSON,
    setTimeout: function () { return 1; }, setInterval: function () { return 1; }, clearInterval: function () { }, clearTimeout: function () { },
    mp: standInEngine({ getServerSettings: function () { return {}; }, get: function () { return []; }, kick: function () { } })
  };
  box.globalThis = box;
  box.__thornswoodPassTrusts = function () { return false; };
  vm.createContext(box);
  let ran = true;
  try { vm.runInContext(gm.slice(d0, d1), box, { filename: 'gamemode.js (door)' }); } catch (e) { ran = false; console.log('      ' + e); }
  const held = ran ? box.__thornswoodBusinessHeld : null;
  yes('D the door block runs and answers __thornswoodBusinessHeld', ran && typeof held === 'function');
  function write(doc) { files[FILE] = JSON.stringify(doc); clock.t += 31000; }
  // Account a: 500 and 501. Account b: 600. Account c: 700 (Dev role).
  const people = [{ id: 'a', profiles: [500, 501] }, { id: 'b', profiles: [600] }, { id: 'c', profiles: [700] }];
  if (typeof held === 'function') {
    write({ enforce: false, profiles: [500, 501, 600, 700], people: people, businessOwnerProfiles: [500, 501], devRoleProfiles: [700] });
    yes('D an owner on the list holds it, with no pass proof (offline)', held(500) === true);
    yes('D an account without it does not', held(600) === false);
    yes('D the Dev role counts, as at founding', held(700) === true);
    write({ enforce: false, profiles: [500, 501, 600, 700], people: people, businessOwnerProfiles: [501], devRoleProfiles: [700] });
    yes('D another character on the account still holding it counts (one left off, as a killed one is)', held(500) === true);
    write({ enforce: false, profiles: [500, 501, 600, 700], people: people, businessOwnerProfiles: [], devRoleProfiles: [700] });
    yes('D once the list no longer names the account, it does not hold it', held(500) === false);
    write({ enforce: false, profiles: [500, 501, 600, 700], people: people });
    yes('D a list the site did not send is unknown (null), not a loss', held(500) === null);
    delete files[FILE]; clock.t += 31000;
    yes('D no file at all is unknown (null) too', held(500) === null);
  }
}

// ------------------------------------------------------------------- F
const start = gm.indexOf('/* BOOKS-START */');
const end = gm.indexOf('/* BOOKS-END */');
const block = start >= 0 && end > start ? gm.slice(start, end) : '';
yes('F the book block is in gamemode.js', !!block);

// Ada (1) owns The Bee on account a; Bjorn (4) owns The Hive on account b;
// Cai (6) on account c holds Business Owner too. 9 is staff.
const NAMES = { 1: 'Ada', 4: 'Bjorn', 6: 'Cai', 9: 'Staffer' };
const roleHeld = { 1: true, 4: true, 6: true };
function roles(pid) {
  pid = Number(pid);
  const acct = { 1: 'discord-a', 4: 'discord-b', 6: 'discord-c', 9: 'discord-staff' }[pid] || ('p:' + pid);
  return { business: roleHeld[pid] === true, dev: false, leads: [], staff: pid === 9, account: acct };
}
function makeBooks(dir, useGlobal) {
  const box = {
    globalThis: null,
    env: {
      fs: fs, path: path, privDir: dir, saveWhole: writeWhole,
      now: function () { return 1700000000000; },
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
      atBox: function () { return 'whiterun'; }
    }
  };
  const answer = function (pid) { const v = roleHeld[Number(pid)]; return v === undefined ? false : v; };
  if (useGlobal) { box.__thornswoodBusinessHeld = answer; } else { box.env.businessHeld = answer; }
  box.globalThis = box;
  vm.createContext(box);
  const parseNumber = require('./fixtures/character-number-source')(gm);
  vm.runInContext(parseNumber + '\n' + block + '\nthis.api = thornswoodBooks(env);', box, { filename: 'books.js' });
  return require('./fixtures/books-driver')(box.api);
}
function parts(line) { return line.trim().split(/\s+/); }

function run(useGlobal, tag) {
  roleHeld[1] = true; roleHeld[4] = true; roleHeld[6] = true;
  const api = makeBooks(fs.mkdtempSync(path.join(os.tmpdir(), 'tw-4305-')), useGlobal);
  const say = function (pid, line) { return api.command({ actorId: 50 + pid, profileId: pid, parts: parts(line) }); };
  const named = function (name) { return api.books().filter(function (b) { return b.name === name; })[0]; };
  const viewOf = function (pid, id) { return (api.view(pid, {}).books || []).filter(function (b) { return b.id === id; })[0]; };

  say(1, '/book new business The Bee');
  say(4, '/book new business The Hive');
  const bee = named('The Bee'), hive = named('The Hive');
  say(1, '/book invite ' + bee.id + ' 6');
  api.accept(6, 'Cai');
  say(1, '/book say ' + bee.id + ' | open at dawn');
  say(1, '/book price ' + bee.id + ' | Iron dagger | 10 | 20');
  say(1, '/book price ' + bee.id + ' | Honey | 2 | 4');
  say(4, '/book price ' + hive.id + ' | Iron dagger | 30 | 40');
  say(1, '/book submit ' + bee.id);
  say(4, '/book submit ' + hive.id);
  const both = api.guildPrice('whiterun', 'Iron dagger');
  yes(tag + 'F before: both lists price the dagger (' + JSON.stringify(both) + ')', both.buy === 20 && both.sell === 30);

  // Ada's account loses Business Owner.
  roleHeld[1] = false;
  const v = viewOf(1, bee.id);
  yes(tag + 'F the book stays, with its members and its chat', !!named('The Bee') && named('The Bee').members.length === 2 &&
      !!v && (v.chat || []).length === 1);
  yes(tag + 'F the J view says it is frozen and gives no price controls, to its owner and to staff',
      !!v && v.frozen === true && v.canPrices === false && viewOf(9, bee.id).canPrices === false);
  const refusedSet = say(1, '/book price ' + bee.id + ' | Honey | 3 | 5');
  yes(tag + 'F its prices cannot be set (' + refusedSet + ')', /frozen/i.test(refusedSet) && /Business Owner/.test(refusedSet));
  yes(tag + 'F not by staff either', /frozen/i.test(say(9, '/book price ' + bee.id + ' | Honey | 3 | 5')));
  const refusedSub = say(1, '/book submit ' + bee.id);
  yes(tag + 'F nor submitted (' + refusedSub + ')', /frozen/i.test(refusedSub));
  const only = api.guildPrice('whiterun', 'Iron dagger');
  yes(tag + 'F its list stops counting: the dagger is The Hive\'s price alone (' + JSON.stringify(only) + ')', only.buy === 30 && only.sell === 40);
  yes(tag + 'F and an item only its list priced is off the catalogue',
      !api.catalog('whiterun').some(function (r) { return /honey/i.test(r.name); }));
  yes(tag + 'F the list is still stored in the box, and in the book', !!(api.ledgers().whiterun || {})[bee.id] &&
      named('The Bee').prices.length === 2 && (v.submitted || []).indexOf('whiterun') !== -1);
  yes(tag + 'F a business whose owner holds the role is not frozen', viewOf(4, hive.id).frozen === false && viewOf(4, hive.id).canPrices === true);

  // The role comes back.
  roleHeld[1] = true;
  const back = api.guildPrice('whiterun', 'Iron dagger');
  yes(tag + 'F with the role back, its list counts again (' + JSON.stringify(back) + ')', back.buy === 20 && back.sell === 30);
  yes(tag + 'F and its prices can be set again', /Honey/.test(say(1, '/book price ' + bee.id + ' | Honey | 3 | 5')) &&
      viewOf(1, bee.id).frozen === false);

  // Unknown freezes nothing.
  roleHeld[1] = null;
  yes(tag + 'F a role list that is not there freezes nothing', viewOf(1, bee.id).frozen === false &&
      api.guildPrice('whiterun', 'Iron dagger').buy === 20);

  // Staff hand it on while it is frozen.
  roleHeld[1] = false;
  const handed = say(9, '/book give ' + bee.id + ' | #6');
  yes(tag + 'F staff can hand a frozen business to a member whose account holds the role (' + handed + ')',
      /Cai owns The Bee/.test(handed) && viewOf(6, bee.id).frozen === false &&
      api.guildPrice('whiterun', 'Iron dagger').buy === 20);
}
if (block) {
  run(false, '');
  run(true, '(global) ');
}

// ------------------------------------------------------------------- J
{
  const ui = fs.readFileSync(path.join(ROOT, 'game', 'ui', 'thornswood-menu-group.js'), 'utf8');
  yes('J the business\'s own pages show a line while it is frozen that names Business Owner',
      /row\.frozen/.test(ui) && /Business Owner/.test(ui));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
