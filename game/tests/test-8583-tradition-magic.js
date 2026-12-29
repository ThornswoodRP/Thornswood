// test-8583-tradition-magic.js
//
// #8583, magic outside the College. Patrick, 13 December 2026, on his page:
// q-8583-spells A, three short lists of a tradition's own spells, taken from
// spells already in the load order that the College's book does not list,
// learned under the same three gates and only by members; q-8583-daedric B,
// the Daedric list belongs to a Daedric Cults faction with a Leader role.
// Patrick, 23 December 2026, on his page: q-9569-tradition-spells A, once
// Apocalypse and Triumvirate left the collection, 18 of Odin's spells move
// out of the College book into the three lists; two of them, Shadow Weave and
// Daedric Thrall, are lost spells since 27 December (#10544).
//
// This runs the real blocks out of game/gamemode.js in one sandbox over a fake
// mp: the rules, the character store and its /pick, the spell tomes block, the
// staff spells block with the one mp.onReadBook, and the college block. The
// faction books are a stand-in that answers factionsOf(pid) the way the books
// block does. Fake records stand for the tradition tomes and their spells.
// It proves:
//   A. the table: three traditions, each named by its Leader role, every tome
//      the one ADMIN_ITEMS.json (read out of the records) calls "Spell Tome:
//      <name>", none of them in the dungeon loot pool
//   B. the spell is read off its tome's record: desc, school and rank; a tome
//      that cannot be read is not offered
//   C. a Mage who is not a member is refused on K and by the tome, and the
//      tome is kept; a member learns it for a point, and the engine is handed
//      the spell the tome teaches
//   D. the gates still hold for a member: school, rank, a spell one rank down;
//      a tradition spell opens the rank above it; a master one needs its tome
//   E. a learned tradition spell stays when its record cannot be read; one in
//      a hand that was never learned is off the book, one learned is not
//   F. the K page: the server sends a member their traditions' spells, and the
//      spell book page draws them beside the College's
//   G. a faction's place: its semester for members on the College's clock,
//      and a master spell of its list learned there with no tome
//
// Read only.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const REPO = path.join(__dirname, '..', '..');
const SRC = process.env.GM || path.join(REPO, 'game', 'gamemode.js');
const CR = String.fromCharCode(13);
const src = require('../../tests/gamemode-tables.js').joined(fs.readFileSync(SRC, 'utf8')).split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function between(a, b) {
  const i = src.indexOf(a);
  const j = i < 0 ? -1 : src.indexOf(b, i);
  return (i >= 0 && j >= 0) ? src.slice(i, j + b.length) : null;
}

const RULES = between('// ==== thornswood progression ====', '// ==== end thornswood progression ====');
const CHARACTER = between('// ==== thornswood character ====', '// ==== end thornswood character ====');
const TOMES = between('// ==== thornswood spell tomes ====', '// ==== end thornswood spell tomes ====');
const COLLEGE = between('// ==== thornswood college ====', '// ==== end thornswood college ====');
const STAFF = between('// ==== thornswood staff spells ====', '// ==== end thornswood staff spells ====');
const LOOT = between('// ==== thornswood dungeon loot ====', '// ==== end thornswood dungeon loot ====');
const SPELL_ON = between('function spellOn(actorId, spellDesc, on) {', '\n}\n');
yes('the rules, the character store, the spell tomes, the college, the staff spells and spellOn are in the gamemode',
    !!(RULES && CHARACTER && TOMES && COLLEGE && STAFF && SPELL_ON));
if (!(RULES && CHARACTER && TOMES && COLLEGE && STAFF && SPELL_ON)) { done(); } else {

// ------------------------------------------------------------ the records --
const IDS = {};
const DESCS = {};
let nextId = 0x100;
function idOf(desc) {
  if (!Object.prototype.hasOwnProperty.call(IDS, desc)) { IDS[desc] = ++nextId; DESCS[nextId] = desc; }
  return IDS[desc];
}
function u32(n) { return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]; }
function zeros(n) { const a = []; for (let i = 0; i < n; i++) { a.push(0); } return a; }
const RECORDS = {};
/** A BOOK whose DATA says it teaches spellDesc (flag 0x04, the spell at offset 4). */
function tome(tomeDesc, spellDesc) {
  RECORDS[idOf(tomeDesc)] = { type: 'BOOK', editorId: 'SpellTome', flags: 0, id: idOf(tomeDesc), fields: [
    { type: 'DATA', data: [4, 0, 0, 0].concat(u32(idOf(spellDesc)), u32(750), [0, 0, 128, 63]) }
  ] };
}
/** A SPEL of the spell type whose half cost perk names its school and rank (SPIT: type at 8, perk at 32). */
function spell(spellDesc, perkEdid) {
  const perkDesc = 'perk-' + perkEdid + ':Skyrim.esm';
  RECORDS[idOf(perkDesc)] = { type: 'PERK', editorId: perkEdid, flags: 0, id: idOf(perkDesc), fields: [] };
  RECORDS[idOf(spellDesc)] = { type: 'SPEL', editorId: 'Spell', flags: 0, id: idOf(spellDesc), fields: [
    { type: 'SPIT', data: zeros(8).concat(u32(0), zeros(20), u32(idOf(perkDesc))) }
  ] };
}

// -------------------------------------------------------------- the server --
const store = {};
const said = [];
const learned = {};   // actor desc -> [spell desc] the engine holds
const factions = {};  // pid -> [Leader role] of the faction books they are in
function actorDesc(id) { return 'actor' + Number(id).toString(16) + ':Runtime'; }
const mp = standInEngine({
  makeProperty: function () { },
  get: function (id, key) {
    if (id === 0 && key === 'onlinePlayers') { return []; }
    const p = store[id] || {};
    return Object.prototype.hasOwnProperty.call(p, key) ? JSON.parse(p[key]) : undefined;
  },
  set: function (id, key, value) { (store[id] = store[id] || {})[key] = JSON.stringify(value); },
  getIdFromDesc: function (d) { return idOf(d); },
  getDescFromId: function (id) { return DESCS[id] || actorDesc(id); },
  lookupEspmRecordById: function (id) {
    const r = RECORDS[id];
    return r ? { record: r, toGlobalRecordId: function (local) { return local; } } : null;
  },
  callPapyrusFunction: function (kind, cls, fn, self, args) {
    const who = self ? self.desc : '';
    const list = learned[who] || [];
    if (fn === 'GetSpellCount') { return list.length; }
    if (fn === 'GetNthSpell') { return list[args[0]] ? { type: 'espm', desc: list[args[0]] } : null; }
    if (fn === 'RemoveSpell') { const at = list.indexOf(args[0].desc); if (at !== -1) { list.splice(at, 1); } return true; }
    if (fn === 'AddSpell') { if (list.indexOf(args[0].desc) === -1) { list.push(args[0].desc); } learned[who] = list; return true; }
    return undefined;
  }
});
const ctx = {
  mp: mp, JSON: JSON, Object: Object, Array: Array, String: String, Number: Number, Math: Math, Date: Date,
  isFinite: isFinite, parseInt: parseInt, Infinity: Infinity, RegExp: RegExp, Error: Error,
  console: { log: function () { }, error: function () { } },
  guard: function (name, fn) { return fn; },
  setInterval: function () { return 1; }, clearInterval: function () { },
  setTimeout: function () { return 1; },
  notify: function () { },
  say: function (id, m) { said.push({ id: id, text: m }); },
  log: function () { },
  giveTool: function () { return null; },
  INSTRUMENT_SPELL: '9456:PlayFluteLuteDrum.esp'
};
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(SPELL_ON, ctx, { filename: 'spellOn' });
vm.runInContext(RULES, ctx, { filename: 'gamemode.js rules' });
vm.runInContext(CHARACTER, ctx, { filename: 'gamemode.js character' });
vm.runInContext('function aWord(name) { return "a " + name; }', ctx);
vm.runInContext(TOMES, ctx, { filename: 'gamemode.js spell tomes' });
vm.runInContext(COLLEGE, ctx, { filename: 'gamemode.js college' });
vm.runInContext(STAFF, ctx, { filename: 'gamemode.js staff spells' });
// The faction books, as the books block answers factionsOf (staff-spells.ts).
ctx.__thornswoodBooks = { factionsOf: function (pid) { return (factions[pid] || []).slice(); } };
const C = ctx.__thornswoodCharacter;
const P = ctx.__thornswoodProgression;
const CO = ctx.__thornswoodCollege;
yes('the rules, the character store and the college registered', !!C && !!C.command && !!P && !!P.TRADITIONS && !!CO && !!CO.traditionsOf);

// --------------------------------------------------------------- A. table --
const T = P.TRADITIONS;
yes('A three traditions: the Volkihar Clan, the Forsworn and the Daedric Cults',
    JSON.stringify(Object.keys(T)) === JSON.stringify(['volkihar', 'forsworn', 'daedric']) &&
    T.volkihar.leader === 'Volkihar Clan Leader' && T.forsworn.leader === 'Forsworn Leader' && T.daedric.leader === 'Daedric Cults Leader');
const ADMIN = JSON.parse(fs.readFileSync(path.join(REPO, 'game', 'gamemode-tables', 'ADMIN_ITEMS.json'), 'utf8'));
const wrongTome = [];
const bookNames = [];
Object.keys(P.SPELLS).forEach(function (sc) { Object.keys(P.SPELLS[sc]).forEach(function (r) { P.SPELLS[sc][r].forEach(function (n) { bookNames.push(n.toLowerCase()); }); }); });
const inBook = [];
let count = 0;
Object.keys(T).forEach(function (key) {
  Object.keys(T[key].tomes).forEach(function (name) {
    count++;
    const row = ADMIN['spell tome: ' + name.toLowerCase()];
    if (!row || String(row[1]).toLowerCase() !== T[key].tomes[name].toLowerCase()) { wrongTome.push(name); }
    if (bookNames.indexOf(name.toLowerCase()) !== -1) { inBook.push(name); }
  });
});
yes('A 24 spells, as the page cards listed them (13 December, 23 December once Apocalypse and Triumvirate left, and two of those lost spells since 27 December)', count === 24 &&
    Object.keys(T.volkihar.tomes).length === 10 && Object.keys(T.forsworn.tomes).length === 8 && Object.keys(T.daedric.tomes).length === 6);
yes('A every tome is the record ADMIN_ITEMS.json, read out of the load order, calls "Spell Tome: <name>"' +
    (wrongTome.length ? ' (wrong: ' + wrongTome.join(', ') + ')' : ''), wrongTome.length === 0);
yes('A none of them is a College spell', inBook.length === 0);
const lootTomes = (LOOT || '').match(/[0-9a-f]+:[^']+\.es[mpl]/gi) || [];
const allTomes = [];
Object.keys(T).forEach(function (key) { Object.keys(T[key].tomes).forEach(function (n) { allTomes.push(T[key].tomes[n].toLowerCase()); }); });
yes('A the dungeon loot pool hands out none of their tomes', !!LOOT && !lootTomes.some(function (d) { return allTomes.indexOf(d.toLowerCase()) !== -1; }));
const FACTIONS = JSON.parse(fs.readFileSync(path.join(REPO, 'bot', 'factions.json'), 'utf8'));
yes('A the Volkihar Clan and the Forsworn are factions of bot/factions.json, the ones their Leader roles lead',
    FACTIONS.indexOf('Volkihar Clan') !== -1 && FACTIONS.indexOf('Forsworn') !== -1);

// -------------------------------------------------- B. read off the tome --
const CHURL = 'gloomwraith:Odin - Skyrim Magic Overhaul.esp';
const CHAMPION = 'houndmaster:Odin - Skyrim Magic Overhaul.esp';
spell(CHURL, 'ConjurationAdept50');
spell(CHAMPION, 'ConjurationExpert75');
tome(T.daedric.tomes['Conjure Gloom Wraith'], CHURL);
tome(T.daedric.tomes['Conjure Houndmaster'], CHAMPION);
const WRATH = 'wrath:Dawnguard.esm';
spell(WRATH, 'ConjurationMaster100');
tome(T.volkihar.tomes['Conjure Wrathman'], WRATH);
const churl = P.spellAt('conjure gloom wraith');
yes('B Conjure Gloom Wraith is read off its tome: its spell, Conjuration, Advanced (the perk ConjurationAdept50)',
    !!churl && churl.name === 'Conjure Gloom Wraith' && churl.desc === CHURL && churl.school === 'conjuration' &&
    churl.rank === 'advanced' && churl.tradition === 'daedric');
yes('B the desc a character is handed is that spell, and spellByDesc finds it back',
    P.spellDesc('Conjure Gloom Wraith') === CHURL && P.spellByDesc(CHURL) && P.spellByDesc(CHURL).name === 'Conjure Gloom Wraith');
yes('B a tome with no record (Conjure Clannfear here) is not offered', P.spellAt('Conjure Clannfear') === null &&
    P.traditionSpells('daedric').map(function (x) { return x.name; }).join(',') === 'Conjure Gloom Wraith,Conjure Houndmaster');

// ------------------------------------------------- C. members, and not --
function person(id, pid, change) {
  store[id] = store[id] || {};
  store[id].profileId = JSON.stringify(pid);
  store[id].appearance = JSON.stringify({ name: 'P' + pid });
  let s = P.pickClass(P.fresh(), 'miner').state;
  change(s);
  C.writeState(id, s);
  return id;
}
function pick(id, words) {
  const parts = ('/pick ' + words).split(/\s+/);
  const lines = [];
  C.command('/pick', parts, id, Number(mp.get(id, 'profileId')) || 0, function (p, m) { lines.push(m); });
  return lines.join(' ');
}
function read(id, desc) { said.length = 0; return mp.onReadBook(id, idOf(desc)); }
function readLine(id) { return said.filter(function (x) { return x.id === id; }).map(function (x) { return x.text; }).join(' '); }
function book(id) { const s = C.stateOf(id); return (s.spells && s.spells.known) || []; }
function points(id) { const s = C.stateOf(id); return Number(s.spells && s.spells.points) || 0; }
function conjurer(s) {
  const x = P.pickProfession(s, 'mage', ['conjuration', 'destruction']).state;
  x.ranks.conjuration = 'advanced';
  x.spells.known.push('Conjure Familiar');
  x.spells.points = 3;
  Object.keys(x).forEach(function (k) { s[k] = x[k]; });
}
const OUT = 0xff000201, IN = 0xff000202;
person(OUT, 201, conjurer);
person(IN, 202, conjurer);
factions[202] = ['Daedric Cults Leader'];
yes('C the books say who is in: 202 is in the Daedric Cults, 201 in nothing',
    JSON.stringify(CO.traditionsOf(IN)) === '["daedric"]' && JSON.stringify(CO.traditionsOf(OUT)) === '[]');
const no = pick(OUT, 'spell Conjure Gloom Wraith');
yes('C a Mage who is not a member is refused on K, named whose spell it is (' + no + ')',
    /^No: Conjure Gloom Wraith is a spell of the Daedric Cults, and only its members learn it/.test(no) &&
    book(OUT).indexOf('Conjure Gloom Wraith') === -1 && points(OUT) === 3);
const outRead = read(OUT, T.daedric.tomes['Conjure Gloom Wraith']);
yes('C and by its tome: refused, so the tome is kept (' + readLine(OUT) + ')',
    outRead === false && /only its members learn it/.test(readLine(OUT)) && book(OUT).indexOf('Conjure Gloom Wraith') === -1);
const got = pick(IN, 'spell Conjure Gloom Wraith');
yes('C a member learns it on K for a point (' + got + ')',
    got === '' && book(IN).indexOf('Conjure Gloom Wraith') !== -1 && points(IN) === 2);
yes('C and the engine is handed the spell the tome teaches', (learned[actorDesc(IN)] || []).indexOf(CHURL) !== -1);
factions[201] = ['Daedric Cults Leader'];
const inRead = read(OUT, T.daedric.tomes['Conjure Gloom Wraith']);
yes('C once 201 is let into the book, the tome teaches them (' + readLine(OUT) + ')',
    inRead === undefined && /The tome teaches you Conjure Gloom Wraith, Advanced Conjuration/.test(readLine(OUT)) &&
    book(OUT).indexOf('Conjure Gloom Wraith') !== -1);

// ------------------------------------------------------- D. the gates --
{
  const base = C.stateOf(IN);
  const member = ['daedric'];
  const r1 = P.pickSpell(base, 'Conjure Houndmaster', false, member);
  yes('D Expert is above an Advanced conjurer (' + r1.why + ')', r1.ok === false && /expert conjuration is above your rank/.test(r1.why));
  const up = P.clone(base); up.ranks.conjuration = 'expert';
  const r2 = P.pickSpell(up, 'Conjure Houndmaster', false, member);
  yes('D at Expert, the Advanced tradition spell they hold opens it', r2.ok === true && r2.state.spells.known.indexOf('Conjure Houndmaster') !== -1);
  const none = P.clone(up); none.spells.known = ['Conjure Familiar'];
  const r3 = P.pickSpell(none, 'Conjure Houndmaster', false, member);
  yes('D without an Advanced conjuration spell it is refused (' + r3.why + ')', r3.ok === false && /advanced spell of conjuration first/.test(r3.why));
  const other = P.clone(up); other.schools = ['destruction', 'restoration'];
  const r4 = P.pickSpell(other, 'Conjure Houndmaster', false, member);
  yes('D a school that is not theirs is refused', r4.ok === false && /conjuration is not one of your schools/.test(r4.why));
  const m = P.clone(base); m.ranks.conjuration = 'master'; m.spells.known.push('Conjure Houndmaster');
  yes('D a master tradition spell needs its tome, the one the table names',
      P.masterTomeDesc('Conjure Wrathman') === T.volkihar.tomes['Conjure Wrathman'] &&
      P.pickSpell(m, 'Conjure Wrathman', false, ['volkihar']).ok === false &&
      P.pickSpell(m, 'Conjure Wrathman', true, ['volkihar']).ok === true);
  const taught = P.study(P.teach(P.pickProfession(P.pickClass(P.fresh(), 'miner').state, 'smith', 'edgewright').state,
    { prof: 'mage', ranks: { conjuration: 'master' } }, 'conjuration').state, 1800000000000).state;
  const r5 = P.learnFromTome(taught, P.spellAt('Conjure Gloom Wraith'), member);
  yes('D somebody a Master mage taught, a member, cannot take an Advanced one: a taught school stays Novice',
      r5.ok === false && (r5.missing || []).some(function (x) { return x.what === 'level'; }));
}

// ------------------------------------------- E. kept, and off the book --
{
  const s = C.stateOf(IN);
  P.setTraditionReader(null);
  const kept = P.bookClean(s);
  yes('E with no record readable, a learned tradition spell stays in the book and no point comes back',
      kept.removed.length === 0 && kept.state.spells.known.indexOf('Conjure Gloom Wraith') !== -1);
  P.setTraditionReader(ctx.__thornswoodTomes.readTradition);
  const kind = { type: 0, school: 'conjuration' };
  const fresh = C.stateOf(person(0xff000203, 203, conjurer));
  yes('E a tradition spell in a hand that was never learned is off the book', CO.offBook(fresh, CHURL, kind) === true);
  yes('E one the character learned is not', CO.offBook(C.stateOf(IN), CHURL, kind) === false);
  yes('E a College spell stays as it was: never off the book', CO.offBook(fresh, '12fcd:Skyrim.esm', { type: 0, school: 'destruction' }) === false);
}

// ---------------------------------------------------------- F. the page --
{
  const v = CO.traditionView(['daedric']);
  yes('F the server sends a member their tradition, with the spells it could read',
      Array.isArray(v) && v.length === 1 && v[0].key === 'daedric' && v[0].name === 'the Daedric Cults' &&
      v[0].spells.some(function (x) { return x.name === 'Conjure Gloom Wraith' && x.school === 'conjuration' && x.rank === 'advanced'; }));
  yes('F and nothing to somebody in no tradition', CO.traditionView([]) === null);
  const m = require('../../tests/fixtures/esc-pages')();
  m.show('skill-spells', { profession: 'mage', 'class': 'miner', half: null, schools: ['conjuration', 'destruction'],
    ranks: { conjuration: 'advanced', destruction: 'novice' }, spells: { 'Conjure Familiar': true }, spellPoints: 1, traditions: JSON.parse(JSON.stringify(v)) });
  m.press('Spell Book');
  const row = m.all('tr').filter(function (r) { return /^Conjure Gloom Wraith/.test(r.textContent); })[0];
  yes('F the Spells page lists each of the tradition\'s spells under its school and rank, to learn for a point (' + (row && row.textContent) + ')',
      !!row && /^Conjure Gloom WraithConjurationAdvancedLearn, 1 Point$/.test(row.textContent) && !row.querySelector('button').disabled);
  const held = m.show('skill-spells', { profession: 'mage', 'class': 'miner', half: null, schools: ['conjuration', 'destruction'],
    ranks: { conjuration: 'advanced', destruction: 'novice' }, spells: { 'Conjure Familiar': true, 'Conjure Gloom Wraith': true }, traditions: JSON.parse(JSON.stringify(v)) });
  yes('F and one they know says which tradition it came from', /Conjure Gloom WraithConjurationAdvancedthe Daedric Cults/.test(held));
  const charSrc = fs.readFileSync(path.join(REPO, 'game', 'gamemode', 'character.ts'), 'utf8');
  yes('F the K view carries them as view.traditions', /view\.traditions = trad/.test(charSrc));
}

// ------------------------------------------ G. the faction's place --
// Patrick, 13 December: A and B on q-8583-teachers, B on q-8583-daedric. A
// faction's place is its semester, on the College's clock, and teaches its
// spells: standing there, a master spell of its list needs no tome. The
// Daedric Cults' places are the Daedric shrines (tests/test-help-report.js
// holds the shrine window's half).
{
  const before = points(IN);
  const line = CO.traditionStudy(IN, 'daedric', 'at the shrine of Azura');
  yes('G a member takes the Daedric Cults\' semester: a Mage\'s 2 points (' + line + ')',
      /^A semester with the Daedric Cults, at the shrine of Azura: 2 spell points/.test(line) && points(IN) === before + 2);
  const again = CO.traditionStudy(IN, 'daedric', 'at the shrine of Azura');
  yes('G the next one waits 24 hours (' + again + ')', /^No: a semester is 24 hours/.test(again) && points(IN) === before + 2);
  yes('G and it is the College\'s clock: no semester at a College desk either', P.study(C.stateOf(IN), Date.now()).ok === false);
  const STRANGER = person(0xff000211, 211, conjurer);
  const outBefore = JSON.stringify(C.stateOf(STRANGER));
  const refused = CO.traditionStudy(STRANGER, 'daedric', 'at the shrine of Azura');
  yes('G somebody who is not a member is refused and nothing changes (' + refused + ')',
      refused === 'No: only members of the Daedric Cults study here.' && JSON.stringify(C.stateOf(STRANGER)) === outBefore);
  yes('G a faction with no list answers nothing', CO.traditionStudy(IN, 'thalmor', 'anywhere') === null);

  // The gamemode's own idOf and takeItemById, which the master spell's tome
  // check asks; a tome taken out of a pack is counted.
  const tomesTaken = [];
  ctx.idOf = function (d) { return mp.getIdFromDesc(d); };
  ctx.takeItemById = function (id, baseId, n) { tomesTaken.push(baseId); return true; };
  const placeAt = {};
  ctx.__thornswoodAskStaff = { atFactionPlace: function (id, t) { return placeAt[id] === t; } };
  const VAMP = person(0xff000210, 210, function (s) {
    conjurer(s);
    s.ranks.conjuration = 'master';
    s.spells.known.push(P.SPELLS.conjuration.expert[0]);
  });
  factions[210] = ['Volkihar Clan Leader'];
  const away = pick(VAMP, 'spell Conjure Wrathman');
  yes('G away from the place, with no tome, a master spell of the list is refused (' + away + ')',
      book(VAMP).indexOf('Conjure Wrathman') === -1 && /master spell needs its tome/.test(away));
  placeAt[VAMP] = 'daedric';
  pick(VAMP, 'spell Conjure Wrathman');
  yes('G another faction\'s place does not teach it', book(VAMP).indexOf('Conjure Wrathman') === -1);
  placeAt[VAMP] = 'volkihar';
  const pts = points(VAMP);
  const there = pick(VAMP, 'spell Conjure Wrathman');
  yes('G at the Volkihar Clan\'s place it is learned with no tome, for a point (' + there + ')',
      book(VAMP).indexOf('Conjure Wrathman') !== -1 && points(VAMP) === pts - 1 &&
      (learned[actorDesc(VAMP)] || []).indexOf(WRATH) !== -1 && tomesTaken.length === 0);
  placeAt[IN] = 'volkihar';
  const s2 = C.stateOf(IN); s2.ranks.conjuration = 'master'; s2.spells.known.push(P.SPELLS.conjuration.expert[0]); C.writeState(IN, s2);
  const notMine = pick(IN, 'spell Conjure Wrathman');
  yes('G standing at a place is no membership: a Daedric Cults member is refused the Volkihar Clan\'s spell (' + notMine + ')',
      book(IN).indexOf('Conjure Wrathman') === -1 && /only its members learn it/.test(notMine));
  delete ctx.__thornswoodAskStaff;
}

done();
}
