'use strict';
// test-10894-rename-carries.js
//
//     node game/tests/test-10894-rename-carries.js
//
// A staff rename reaches what the character holds now (#10894). /rename
// wrote only the appearance, and every register that copied the holder's
// name when it was made kept that copy, so a door went on saying the house
// was held by the old name. Now each block that keeps such a copy puts its
// part in g.__thornswoodRenamed, and the rename asks every part once the
// appearance is written.
//
//   R  The rename asks every part with the profile, the new name and the
//      character, after the appearance is written; a part whose write did
//      not take, or that stops, is named to the staff member and in the
//      staff log, and the rest still take the name. A rename that is
//      refused asks no part.
//   P  The property part: their claim, storage claim, office, bed as a
//      guest, rent they still owe and tax a hold counts on them carry the
//      new name; somebody else's keep theirs; a notice board post and the
//      drop box record keep the name they were written under; each file is
//      written only when something in it changed.
//   F  The farming part: their farm carries the new name, written once.
//   C  The courts: a seat and a Thaneship carry the new name, written once,
//      and somebody else's keep theirs.
//   K  The College: their place carries the new name, written once.
//   E  The embassy rolls: their row carries the new name, by profile or, on
//      a row with no profile, by character; a roll that could not be read
//      says the write did not take.
//   G  The books: their place in a group carries the new name, written once,
//      and the pages are shown again; another group's owner keeps theirs.
//   V  The events: an event they host and a place they took carry the new
//      name, written once, each changed event counted as changed; a staff
//      event keeps Staff; a register that could not be read says so.
//   U  The furniture: their place on a room's list of who may arrange it and
//      their road bedroll carry the new name, written once; somebody
//      else's keep theirs; a refused write says so.
//   L  Every one of these blocks puts its part in the registry.
//
// The staff rename block is run out of the built game/gamemode.js in a vm,
// over a stand-in engine. Each part is run on its own: the courts and the
// College and the books whole, over scratch folders that go at the end, and
// the property, farming, embassy and events parts lifted out of their blocks with the
// registers they read given in front of them.
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const writeWhole = require('../../tests/fixtures/write-whole');

const ROOT = path.join(__dirname, '..', '..');
const gm = fs.readFileSync(process.env.GM || path.join(ROOT, 'game', 'gamemode.js'), 'utf8').split('\r').join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function block(name) {
  const a = gm.indexOf('// ==== thornswood ' + name + ' ===='), b = gm.indexOf('// ==== end thornswood ' + name + ' ====');
  return a >= 0 && b > a ? gm.slice(a, b) : '';
}
function between(a, b) {
  const i = gm.indexOf(a), j = i < 0 ? -1 : gm.indexOf(b, i);
  return j < 0 ? '' : gm.slice(i, j + b.length);
}
// The function that starts at `start` after `anchor`, to its closing line.
function lift(anchor, start) {
  const i = gm.indexOf(anchor), j = i < 0 ? -1 : gm.indexOf(start, i);
  if (j < 0) { return ''; }
  const k = gm.indexOf('\n  }\n', j);
  return k < 0 ? '' : gm.slice(j, k + 4);
}

// ---------------------------------------------------------------- R -------
const RENAME = block('admin rename');
yes('R the staff rename block is in the built gamemode', !!RENAME);
const ME = 0xff000a01, HER = 0xff000b02;
const props = { [ME]: { profileId: 7, appearance: { name: 'Sam', race: 1 } },
                [HER]: { profileId: 42, appearance: { name: 'Aela', race: 2 } } };
const order = [];
const mp = standInEngine({
  get: function (id, key) { return props[id] ? JSON.parse(JSON.stringify(props[id][key])) : undefined; },
  set: function (id, key, value) { order.push('appearance'); props[id][key] = JSON.parse(JSON.stringify(value)); }
});
const told = [], records = [], asked = [];
const box = {
  mp: mp, console: { log: function () {} },
  __thornswoodStaff: {
    authorizeTool: function () { return ''; },
    tell: function (pid, text) { told.push({ pid: pid, text: text }); },
    takePerson: function (words) { return words[0] === 'Aela' ? { actorId: HER, pid: 42, rest: words.slice(1) } : { why: 'Nobody.' }; },
    nameOf: function () { return 'Sam'; },
    record: function () { records.push(Array.prototype.slice.call(arguments)); }
  },
  __thornswoodRenamed: {
    property: function (pid, name, actor) { order.push('property'); asked.push(['property', pid, name, actor]); return { counts: { claims: 1 }, saved: true }; },
    farms: function (pid, name, actor) { order.push('farms'); asked.push(['farms', pid, name, actor]); return { counts: { farms: 1 }, saved: false }; },
    courts: function () { order.push('courts'); throw new Error('the courts block stopped'); },
    college: function (pid, name, actor) { order.push('college'); asked.push(['college', pid, name, actor]); return { counts: {}, saved: true }; }
  }
};
box.globalThis = box;
vm.createContext(box);
vm.runInContext(RENAME, box);
const R = box.__thornswoodRename;
yes('R the rename is there', !!R && typeof R.command === 'function');
R.command({ text: '/rename Aela Aela Stormheart' }, '/rename', ['/rename', 'Aela', 'Aela', 'Stormheart'], 7, ME);
yes('R the appearance takes the new name', props[HER].appearance.name === 'Aela Stormheart' && props[HER].appearance.race === 2);
yes('R the appearance is written before any part is asked', order[0] === 'appearance' && order.length === 5);
yes('R every part is asked with the profile, the new name and the character',
  asked.length === 3 && asked.every(function (a) { return a[1] === 42 && a[2] === 'Aela Stormheart' && a[3] === HER; }));
const toStaff = told.filter(function (t) { return t.pid === 7; }).map(function (t) { return t.text; }).join(' ');
yes('R the staff member hears which parts did not take, and that they keep the old name',
  /could not write the new name on their farm, their seat at court, so those still say Aela\./.test(toStaff));
yes('R the parts that took are not named to staff', !/claims|College/.test(toStaff));
yes('R the staff log says what was not written',
  records.length === 1 && /Not written: their farm, their seat at court\./.test(records[0][5]) &&
  JSON.stringify(records[0][7].notWritten) === JSON.stringify(['their farm', 'their seat at court']));
yes('R the person renamed is told', told.some(function (t) { return t.pid === 42 && /renamed your character to Aela Stormheart/.test(t.text); }));
order.length = 0;
R.command({ text: '/rename Aela Aela<b>' }, '/rename', ['/rename', 'Aela', 'Aela<b>'], 7, ME);
R.command({ text: '/rename Aela Aela Stormheart' }, '/rename', ['/rename', 'Aela', 'Aela', 'Stormheart'], 7, ME);
yes('R a refused rename, and one to the name it already has, ask no part', order.length === 0);

// ---------------------------------------------------------------- P -------
const PROP = lift('A STAFF RENAME REACHES WHAT THEY HOLD NOW', 'function renamed(pid, name) {');
yes('P the property part is in the built gamemode', !!PROP);
function propertyWorld() {
  const w = { saves: { reg: 0, law: 0, beds: 0 }, pushed: 0 };
  w.box = {
    GUEST_NAME_MAX: 64,
    claims: { 'house:a': { by: 42, name: 'Aela' }, 'house:b': { by: 9, name: 'Brynjolf' } },
    storage: { 'chest:a': { by: 42, name: 'Aela' }, 'chest:b': { by: 9, name: 'Brynjolf' } },
    arrears: { 'house:c': [{ by: 42, name: 'Aela', owed: 30 }, { by: 9, name: 'Brynjolf', owed: 5 }] },
    courtBook: { holds: { whiterun: { owed: { 42: { name: 'Aela', gold: 10 }, 9: { name: 'Brynjolf', gold: 4 } } } } },
    law: { held: { 'steward:whiterun': { acct1: { pid: 42, name: 'Aela', at: 1 } }, 'guard:riften': { acct2: { pid: 9, name: 'Brynjolf', at: 1 } } } },
    bedBook: { guests: { 'house:b': { 42: { by: 9, at: 1, name: 'Aela' }, 11: { by: 9, at: 1, name: 'Carlotta' } } } },
    notices: { whiterun: [{ by: 42, name: 'Aela', title: 'Selling' }] },
    dropbox: { whiterun: { items: [{ by: 42, name: 'Aela' }], log: [{ who: 42, whoName: 'Aela' }] } },
    bedHas: function (o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); },
    save: function () { w.saves.reg++; return true; },
    saveLaw: function () { w.saves.law++; return true; },
    saveBedBook: function () { w.saves.beds++; return true; },
    pushAll: function () { w.pushed++; }
  };
  vm.createContext(w.box);
  vm.runInContext(PROP, w.box);
  return w;
}
const pw = propertyWorld();
const pr = pw.box.renamed(42, 'Aela Stormheart');
const B = pw.box;
yes('P their claim names the new name, the door line\'s holder', B.claims['house:a'].name === 'Aela Stormheart');
yes('P their storage claim, office, guest bed, rent owed and tax owed name the new name',
  B.storage['chest:a'].name === 'Aela Stormheart' && B.law.held['steward:whiterun'].acct1.name === 'Aela Stormheart' &&
  B.bedBook.guests['house:b'][42].name === 'Aela Stormheart' && B.arrears['house:c'][0].name === 'Aela Stormheart' &&
  B.courtBook.holds.whiterun.owed[42].name === 'Aela Stormheart');
yes('P somebody else\'s keep their own name',
  B.claims['house:b'].name === 'Brynjolf' && B.storage['chest:b'].name === 'Brynjolf' && B.arrears['house:c'][1].name === 'Brynjolf' &&
  B.courtBook.holds.whiterun.owed[9].name === 'Brynjolf' && B.law.held['guard:riften'].acct2.name === 'Brynjolf' &&
  B.bedBook.guests['house:b'][11].name === 'Carlotta');
yes('P a notice board post and the drop box keep the name they were written under',
  B.notices.whiterun[0].name === 'Aela' && B.dropbox.whiterun.items[0].name === 'Aela' && B.dropbox.whiterun.log[0].whoName === 'Aela');
yes('P each file is written once, and the pages are pushed', pr.saved && pw.saves.reg === 1 && pw.saves.law === 1 && pw.saves.beds === 1 && pw.pushed === 1);
yes('P the counts say what changed', JSON.stringify(pr.counts) === JSON.stringify({ claims: 1, storage: 1, offices: 1, guests: 1, owing: 1, taxes: 1 }));
const again = B.renamed(42, 'Aela Stormheart');
yes('P the same name again writes nothing', again.saved && pw.saves.reg === 1 && pw.saves.law === 1 && pw.saves.beds === 1);
const pw2 = propertyWorld();
pw2.box.save = function () { return false; };
yes('P a register write that did not take says so', pw2.box.renamed(42, 'Aela Stormheart').saved === false);
const pw3 = propertyWorld();
const none = pw3.box.renamed(77, 'Nobody Here');
yes('P a character holding nothing writes nothing', none.saved && pw3.saves.reg === 0 && pw3.saves.law === 0 && pw3.saves.beds === 0 && pw3.pushed === 0);

// ---------------------------------------------------------------- F -------
const FARM = lift('A staff rename (#10894): the farm', 'function renamed(pid, name) {');
yes('F the farming part is in the built gamemode', !!FARM);
const fw = { writes: 0 };
fw.box = { claims: { 42: { by: 42, name: 'Aela' }, 9: { by: 9, name: 'Brynjolf' } },
           P: { has: function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); } },
           saveClaims: function () { fw.writes++; return true; } };
vm.createContext(fw.box);
vm.runInContext(FARM, fw.box);
const fr = fw.box.renamed(42, 'Aela Stormheart');
yes('F their farm names the new name, written once',
  fr.saved && fw.box.claims[42].name === 'Aela Stormheart' && fw.box.claims[9].name === 'Brynjolf' && fw.writes === 1);
yes('F the same name again, or no farm, writes nothing',
  fw.box.renamed(42, 'Aela Stormheart').saved && fw.box.renamed(77, 'Nobody').saved && fw.writes === 1);

// ------------------------------------------------------------- C and K ----
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rename-10894-'));
try {
  const COURTS = between('function thornswoodCourts(env)', '/* COURTS-END */');
  yes('C the courts are in the built gamemode', !!COURTS);
  fs.writeFileSync(path.join(scratch, 'courts.json'), JSON.stringify({ version: 1,
    limits: { stalls: [0, 20], guild: [0, 10], building: [0, 50] },
    holds: { whiterun: { titles: { housecarl: { pid: 42, name: 'Aela', at: 1 }, wizard: { pid: 9, name: 'Brynjolf', at: 1 } },
                         thanes: [{ pid: 42, name: 'Aela', at: 2 }, { pid: 9, name: 'Brynjolf', at: 2 }], ranks: {}, taxes: {} } },
    shifts: {} }));
  let courtWrites = 0;
  const cbox = { console: console };
  vm.createContext(cbox);
  vm.runInContext(COURTS + '\nthis.make = thornswoodCourts;', cbox);
  const courts = cbox.make({ fs: fs, path: path, privDir: scratch, log: function () {},
    write: function (f, text) { courtWrites++; fs.writeFileSync(f, text); } });
  const cr = courts.renamed(42, 'Aela Stormheart');
  const cdoc = JSON.parse(fs.readFileSync(path.join(scratch, 'courts.json'), 'utf8')).holds.whiterun;
  yes('C their seat and their Thaneship name the new name, written once',
    cr.saved && cr.counts.seats === 2 && courtWrites === 1 && cdoc.titles.housecarl.name === 'Aela Stormheart' &&
    cdoc.thanes[0].name === 'Aela Stormheart');
  yes('C somebody else\'s keep theirs', cdoc.titles.wizard.name === 'Brynjolf' && cdoc.thanes[1].name === 'Brynjolf');
  yes('C the same name again writes nothing', courts.renamed(42, 'Aela Stormheart').saved && courtWrites === 1);

  const COLLEGE = between('function thornswoodCollegeOffice(env)', '/* COLLEGE-OFFICE-END */');
  yes('K the College is in the built gamemode', !!COLLEGE);
  fs.writeFileSync(path.join(scratch, 'college.json'), JSON.stringify({ version: 1,
    members: { 42: { name: 'Aela', at: 1 }, 9: { name: 'Brynjolf', at: 1 } }, wizards: { destruction: 42 } }));
  let collegeWrites = 0, refreshed = 0;
  const kbox = { console: console };
  vm.createContext(kbox);
  vm.runInContext(COLLEGE + '\nthis.make = thornswoodCollegeOffice;', kbox);
  const college = kbox.make({ fs: fs, path: path, privDir: scratch, log: function () {}, now: function () { return 5; },
    write: function (f, text) { collegeWrites++; fs.writeFileSync(f, text); }, refresh: function () { refreshed++; } });
  const kr = college.renamed(42, 'Aela Stormheart');
  const kdoc = JSON.parse(fs.readFileSync(path.join(scratch, 'college.json'), 'utf8'));
  yes('K their place names the new name, written once, and the page is shown again',
    kr.saved && collegeWrites === 1 && refreshed === 1 && kdoc.members[42].name === 'Aela Stormheart' &&
    kdoc.members[9].name === 'Brynjolf' && kdoc.wizards.destruction === 42);
  yes('K the same name again, or somebody not a member, writes nothing',
    college.renamed(42, 'Aela Stormheart').saved && college.renamed(77, 'Nobody').saved && collegeWrites === 1);
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}

// ---------------------------------------------------------------- E -------
const EMB = lift('A STAFF RENAME ON BOTH ROLLS', 'function renamed(pid, name, actorId) {');
yes('E the embassy part is in the built gamemode', !!EMB);
function embassyWorld(unreadable) {
  const w = { commits: [] };
  w.box = { unreadable: unreadable || '',
    reg: { embassy: [{ actor: HER, profile: 42, name: 'Aela', at: 1, armed: true }, { actor: 0xff000c03, profile: 9, name: 'Brynjolf', at: 1, armed: false }],
           remnant: [{ actor: HER, profile: 0, name: 'Aela', at: 1 }] },
    commit: function (roll, list) { w.commits.push(roll); w.box.reg[roll] = list; return true; } };
  vm.createContext(w.box);
  vm.runInContext(EMB, w.box);
  return w;
}
const ew = embassyWorld();
const er = ew.box.renamed(42, 'Aela Stormheart', HER);
yes('E their row names the new name, by profile and, on a row with no profile, by character',
  er.saved && ew.box.reg.embassy[0].name === 'Aela Stormheart' && ew.box.reg.embassy[0].armed === true &&
  ew.box.reg.remnant[0].name === 'Aela Stormheart' && JSON.stringify(ew.commits) === '["embassy","remnant"]');
yes('E somebody else\'s row keeps theirs', ew.box.reg.embassy[1].name === 'Brynjolf');
yes('E the same name again writes nothing', ew.box.renamed(42, 'Aela Stormheart', HER).saved && ew.commits.length === 2);
const eu = embassyWorld('it is not a roll file');
yes('E a roll file that could not be read says the write did not take', eu.box.renamed(42, 'Aela Stormheart', HER).saved === false && eu.commits.length === 0);

// ---------------------------------------------------------------- G -------
const BOOKS = between('/* BOOKS-START */', '/* BOOKS-END */');
yes('G the books are in the built gamemode', !!BOOKS);
const bdir = fs.mkdtempSync(path.join(os.tmpdir(), 'rename-10894-books-'));
try {
  let pushes = 0;
  const bbox = { env: { fs: fs, path: path, privDir: bdir, saveWhole: writeWhole, now: function () { return 1700000000000; },
    roles: function (pid) { return { business: true, leads: [], staff: false, account: 'discord-' + pid }; },
    silenced: function () { return false; },
    nameOf: function (actorId, pid) { return { 1: 'Ada', 4: 'Bjorn' }[pid] || 'M' + pid; },
    find: function () { return { actorId: 0, pid: 0, name: '', why: 'Nobody.' }; },
    offer: function () { return ''; }, refresh: function () { pushes++; },
    online: function () { return {}; }, atBox: function () { return ''; } } };
  bbox.globalThis = bbox;
  vm.createContext(bbox);
  const parseNumber = require('../../tests/fixtures/character-number-source')(gm);
  vm.runInContext(parseNumber + '\n' + BOOKS + '\nthis.api = thornswoodBooks(env);', bbox, { filename: 'books.js' });
  const books = bbox.api;
  books.provider.found({ actorId: 51, pid: 1 }, 'business', 'The Bee');
  books.provider.found({ actorId: 54, pid: 4 }, 'business', 'The Hive');
  const file = path.join(bdir, 'books.json');
  const names = function () {
    return JSON.parse(fs.readFileSync(file, 'utf8')).books.map(function (b) { return b.members.map(function (m) { return m.pid + ':' + m.name; }).join(','); });
  };
  yes('G two groups are founded, each naming its owner', JSON.stringify(names()) === JSON.stringify(['1:Ada', '4:Bjorn']));
  const pushed = pushes;
  const gr = books.renamed(1, 'Ada Stone');
  yes('G their place in the group names the new name, and the pages are shown again',
    gr.saved && gr.counts.members === 1 && JSON.stringify(names()) === JSON.stringify(['1:Ada Stone', '4:Bjorn']) && pushes === pushed + 1);
  const written = fs.readFileSync(file, 'utf8');
  yes('G the same name again, or somebody in no group, writes nothing',
    books.renamed(1, 'Ada Stone').saved && books.renamed(77, 'Nobody').saved && fs.readFileSync(file, 'utf8') === written);
} finally {
  fs.rmSync(bdir, { recursive: true, force: true });
}

// ---------------------------------------------------------------- V -------
const EVENTS = lift('A staff rename (#10894): an event they host', 'function renamed(pid, name) {');
yes('V the events part is in the built gamemode', !!EVENTS);
const vw = { saves: 0, refreshed: 0 };
vw.box = { error: '',
  store: { version: 2, payments: [], events: [
    { id: 'e1', owner: 42, host: 'Aela', staff: false, revision: 3, members: [{ pid: 9, name: 'Brynjolf' }] },
    { id: 'e2', owner: 9, host: 'Brynjolf', staff: false, revision: 1, members: [{ pid: 42, name: 'Aela' }, { pid: 11, name: 'Carlotta' }] },
    { id: 'e3', owner: 42, host: 'Staff', staff: true, revision: 0, members: [] }] },
  copy: function (v) { return JSON.parse(JSON.stringify(v)); },
  save: function (next) { vw.saves++; vw.box.store = next; return true; },
  refresh: function () { vw.refreshed++; } };
vm.createContext(vw.box);
vm.runInContext(EVENTS, vw.box);
const vr = vw.box.renamed(42, 'Aela Stormheart');
const ev = vw.box.store.events;
yes('V an event they host and a place they took name the new name, written once',
  vr.saved && vw.saves === 1 && vw.refreshed === 1 && ev[0].host === 'Aela Stormheart' && ev[1].members[0].name === 'Aela Stormheart');
yes('V each changed event counts as changed, and the rest stay as they were',
  ev[0].revision === 4 && ev[1].revision === 2 && ev[2].revision === 0 && ev[2].host === 'Staff' &&
  ev[0].members[0].name === 'Brynjolf' && ev[1].host === 'Brynjolf' && ev[1].members[1].name === 'Carlotta');
yes('V the same name again writes nothing', vw.box.renamed(42, 'Aela Stormheart').saved && vw.saves === 1);
vw.box.error = 'The event register cannot be read.';
yes('V a register that could not be read says the write did not take', vw.box.renamed(42, 'Somebody Else').saved === false && vw.saves === 1);

// ---------------------------------------------------------------- U -------
// The furniture core, run out of its block with no engine: the block hands
// out create and stops before it reads anything of the server's.
const FURN = block('furniture');
yes('U the furniture block is in the built gamemode', !!FURN);
const ub = { console: { log: function () { } } };
ub.globalThis = ub;
vm.createContext(ub);
if (FURN) { vm.runInContext(FURN, ub, { filename: 'gamemode.js furniture' }); }
function furnitureWorld(refuse) {
  const w = { writes: [] };
  const book = { debits: [], pieces: {
    r1: { key: 'bedroll', ref: 0xa1, road: '3c:Skyrim.esm', owner: 42, ownerName: 'Aela', expires: 9e15 },
    r2: { key: 'bedroll', ref: 0xa2, road: '3c:Skyrim.esm', owner: 9, ownerName: 'Brynjolf', expires: 9e15 } },
    rooms: {
      'house:a': { generation: '9:1000', grants: { 42: 'Aela', 11: 'Carlotta' }, layouts: {}, undo: [], redo: [] },
      'house:b': { generation: '11:2000', grants: { 9: 'Brynjolf' }, layouts: {}, undo: [], redo: [] } } };
  const base = {
    catalog: { pieces: [] },
    readRegister: function () { return JSON.parse(JSON.stringify(book)); },
    writePackRegister: function (b) { if (refuse) { return false; } w.writes.push(JSON.parse(JSON.stringify(b))); return true; },
    packFirst: function () { return { begin: function () { }, settle: function () { }, ready: function () { return true; } }; },
    now: function () { return 1000; },
    log: function () { }
  };
  w.F = ub.__thornswoodFurnitureCreate(new Proxy(base, { get: function (t, k) { return k in t ? t[k] : function () { return undefined; }; } }));
  return w;
}
if (typeof ub.__thornswoodFurnitureCreate === 'function') {
  const uw = furnitureWorld(false);
  const ur = uw.F.renamed ? uw.F.renamed(42, 'Aela Stormheart') : null;
  const ud = uw.writes[0] || { rooms: { 'house:a': { grants: {} }, 'house:b': { grants: {} } }, pieces: { r1: {}, r2: {} } };
  yes('U their place on a room\'s list and their road bedroll name the new name, written once',
    !!ur && ur.saved && uw.writes.length === 1 && ud.rooms['house:a'].grants[42] === 'Aela Stormheart' &&
    ud.pieces.r1.ownerName === 'Aela Stormheart' && JSON.stringify(ur.counts) === JSON.stringify({ grants: 1, bedrolls: 1 }));
  yes('U somebody else\'s keep theirs',
    ud.rooms['house:a'].grants[11] === 'Carlotta' && ud.rooms['house:b'].grants[9] === 'Brynjolf' && ud.pieces.r2.ownerName === 'Brynjolf');
  yes('U the same name again writes nothing', !!uw.F.renamed && uw.F.renamed(42, 'Aela Stormheart').saved && uw.writes.length === 1);
  const uw2 = furnitureWorld(true);
  yes('U a register write that did not take says so, and the list keeps the old name',
    !!uw2.F.renamed && uw2.F.renamed(42, 'Aela Stormheart').saved === false && uw2.F.renamed(42, 'Aela Stormheart').saved === false);
} else {
  yes('U the furniture core is handed out', false);
}

// ---------------------------------------------------------------- L -------
['property', 'farms', 'courts', 'college', 'embassy', 'books', 'events', 'furniture'].forEach(function (part) {
  yes('L the ' + part + ' block puts its part in the registry',
    new RegExp('\\(g\\.__thornswoodRenamed = g\\.__thornswoodRenamed \\|\\| \\{\\}\\)\\.' + part + ' = ').test(gm));
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
