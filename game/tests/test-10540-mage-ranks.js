// test-10540-mage-ranks.js
//
// #10540, #10541, #10543 and #10546. docs/systems/magic.md: "What a rank
// takes off", "What counts as work", "A lesson" and "The Archmage".
//
//   A  A school's rank takes 10, 20 and 30% off the price of its spells, and
//      nothing off another school's. Strength is not touched.
//   B  Teaching a spell is 5 work for the teacher, after a yes on the prompt,
//      and costs the learner a point like any pick. Every gate holds.
//   C  Healing somebody who was hurt is 2 work, once a day for each person,
//      through a relog. Healing nobody, or yourself, is nothing.
//   D  Casting in a tier that comes down is 3 work in each school used there,
//      for those still inside, and a cast on its own is nothing.
//   E  A master opens a lesson in a hall. Fifteen minutes in one stay is the
//      semester with a point more, on the desk's own 24 hours, and the
//      master is given work.
//   F  Whoever holds the Hall of the Elements is the Archmage: members, five
//      Master Wizards, the halls' doors, a deletion, and nothing for magic.
//
// It runs the real blocks out of game/gamemode.js over a fake mp that keeps
// properties as JSON the way the server does. Its one written file is
// college.json in a scratch folder, which goes at the end.
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const REPO = path.join(__dirname, '..', '..');
const src = require('../../tests/gamemode-tables.js')
  .joined(fs.readFileSync(process.env.GM || path.join(REPO, 'game', 'gamemode.js'), 'utf8')).replace(/\r/g, '');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function between(a, b) {
  const i = src.indexOf(a), j = i < 0 ? -1 : src.indexOf(b, i);
  if (j < 0) { throw new Error('not in the gamemode: ' + a); }
  return src.slice(i, j + b.length);
}
function block(name) { return between('// ==== thornswood ' + name + ' ====', '// ==== end thornswood ' + name + ' ===='); }

const MIN = 60000, HOUR = 60 * MIN;
const START = 1800000000000;
const HALLS = { elements: '1380e:Skyrim.esm', arcanaeum: '13810:Skyrim.esm' };
const STREET = '3c:Skyrim.esm';

/* One server process over a store; a second one over the same store is a restart. */
function server(store, clock) {
  const said = [], granted = [];
  let online = [], offers = {};
  const mp = standInEngine({
    makeProperty: function () { },
    get: function (id, key) {
      if (id === 0) { return key === 'onlinePlayers' ? online.slice() : undefined; }
      const p = store[id] || {};
      return Object.prototype.hasOwnProperty.call(p, key) ? JSON.parse(p[key]) : undefined;
    },
    set: function (id, key, value) { (store[id] = store[id] || {})[key] = JSON.stringify(value); },
    getIdFromDesc: function (d) { return parseInt(String(d), 16) >>> 0; },
    getDescFromId: function (id) { return (id & 0xffffff).toString(16) + ':Skyrim.esm'; },
    lookupEspmRecordById: function () { return null; },
    callPapyrusFunction: function (kind, cls, fn, self, args) {
      if (fn === 'AddSpell') { granted.push(args[0].desc); return true; }
      return fn === 'GetSpellCount' ? 0 : undefined;
    }
  });
  const FakeDate = function () { return new Date(clock); };
  FakeDate.now = function () { return clock; };
  const errors = [];
  const ctx = {
    mp: mp, JSON: JSON, Object: Object, Array: Array, String: String, Number: Number, Math: Math, Date: FakeDate,
    isFinite: isFinite, parseInt: parseInt, Infinity: Infinity, console: { log: function () { }, error: function () { } },
    guard: function (name, fn) { return function () { try { return fn.apply(null, arguments); } catch (e) { errors.push(name + ': ' + e.stack); } }; },
    setInterval: function () { return 1; }, clearInterval: function () { }, setTimeout: function () { return 1; },
    notify: function () { }, log: function () { }, giveTool: function () { return null; },
    workStepThrew: function (a, b, c, e) { return e; },
    say: function (id, m) { said.push({ id: id, text: m }); }
  };
  ctx.globalThis = ctx;
  ctx.__thornswoodSocial = {
    SOCIAL: { offerFor: 45000 },
    findPerson: function (w) { const id = parseInt(w, 16); return online.indexOf(id) >= 0 ? { actorId: id } : {}; },
    offer: function (kind, from, to, about) { offers[mp.get(to, 'profileId')] = { kind: kind, from: mp.get(from, 'profileId'), about: about }; return ''; },
    standingOffer: function (pid) { return offers[pid]; },
    profileOf: function (id) { return mp.get(id, 'profileId'); },
    nameInLine: function (v, o) { return 'P' + mp.get(o, 'profileId'); },
    nameSeenBy: function (v, o) { return 'P' + mp.get(o, 'profileId'); },
    push: function () { }
  };
  vm.createContext(ctx);
  const run = function (code, name) { vm.runInContext(code, ctx, { filename: name }); };
  run(between('const SHRINES = {', '\nfunction restoreShrineBlessing').replace(/\nfunction restoreShrineBlessing$/, ''), 'shrines');
  run(between('function spellOn(actorId, spellDesc, on) {', '\n}\n'), 'spellOn');
  run(block('progression'), 'rules');
  run(block('character'), 'character');
  run(block('spell tomes'), 'tomes');
  run(require('../../tests/fixtures/form-desc-helpers') + block('college'), 'college');
  run(between('function creditWork(actorId, key, n) {', '\n}\n'), 'creditWork');
  run(block('magic for others'), 'magic for others');
  run(block('college lessons'), 'lessons');
  const C = ctx.__thornswoodCharacter;
  return {
    ctx: ctx, mp: mp, C: C, P: ctx.__thornswoodProgression, CO: ctx.__thornswoodCollege, M: ctx.__thornswoodMagicForOthers,
    L: ctx.__thornswoodLessons, offers: offers, granted: granted, errors: errors,
    at: function (t) { clock = t; }, now: function () { return clock; }, online: function (ids) { online = ids; },
    told: function (id) { const t = said.filter(function (x) { return x.id === id; }).map(function (x) { return x.text; }); said.length = 0; return t.join(' | '); },
    pick: function (id, words) {
      const lines = [];
      C.command('/pick', ('/pick ' + words).split(/\s+/), id, Number(mp.get(id, 'profileId')), function (p, m) { lines.push(m); });
      return lines.join(' | ');
    },
    work: function (id, school) { return Number((C.stateOf(id).work || {})[school]) || 0; }
  };
}

const store = {};
function put(id, cell, pos) {
  store[id] = store[id] || {};
  store[id].worldOrCellDesc = JSON.stringify(cell);
  store[id].pos = JSON.stringify(pos || [0, 0, 0]);
}
function mage(srv, id, pid, schools, change, cell) {
  put(id, cell || STREET);
  store[id].profileId = JSON.stringify(pid);
  store[id].appearance = JSON.stringify({ name: 'P' + pid });
  const s = srv.P.pickProfession(srv.P.fresh(), 'mage', schools).state;
  if (change) { change(s); }
  srv.C.writeState(id, s);
  return id;
}

const srv = server(store, START);
const P = srv.P, STUDY = P.TUNING.study;
const TEACHER = 0xff000001, PUPIL = 0xff000002, HURT = 0xff000003, SMITH = 0xff000004;
const FLAMES = 0x12fcd, HANDS = 0x4d3f2;

// ------------------------------------------------------------ A. the price --
{
  const s = P.pickProfession(P.fresh(), 'mage', ['destruction', 'restoration']).state;
  const got = ['novice', 'advanced', 'expert', 'master'].map(function (r) { s.ranks.destruction = r; return P.cheaperOf(s, 'destruction'); });
  yes('A1 a rank takes 0, 10, 20 and 30% off its own school (' + got.join(', ') + ')', got.join() === '0,10,20,30');
  yes('A2 and nothing off another school', P.cheaperOf(s, 'restoration') === 0 && P.cheaperOf(s, 'illusion') === 0);
}

// ------------------------------------------------------------ B. teaching --
mage(srv, TEACHER, 11, ['destruction', 'restoration'], function (s) { s.spells.known = ['Flames', 'Healing Hands']; });
mage(srv, PUPIL, 12, ['destruction', 'illusion'], function (s) { s.spells = { points: 1, known: [] }; });
put(SMITH, STREET); store[SMITH].profileId = '14';
srv.C.writeState(SMITH, P.pickProfession(P.fresh(), 'smith', 'edgewright').state);
srv.online([TEACHER, PUPIL, SMITH]);
{
  const rec = srv.M.teacherRecord(TEACHER);
  const mark = srv.M.teachMark(rec, PUPIL);
  yes('B1 the list offers what they could learn: Flames, and not a school they do not hold', Array.isArray(mark) && mark.join() === 'Flames');
  yes('B2 a smith is offered nothing, and has nothing to teach', srv.M.teachMark(rec, SMITH) === null && srv.M.teacherRecord(SMITH) === null);
  put(PUPIL, STREET, [2000, 0, 0]);
  yes('B3 nothing is offered from across the street', /too far away/.test(srv.pick(TEACHER, 'teach ff000002 Flames')) && !srv.offers[12]);
  put(PUPIL, STREET, [100, 0, 0]);
  const line = srv.pick(TEACHER, 'teach ff000002 Flames');
  yes('B4 beside them the offer stands, and nothing is learned or counted yet (' + line + ')',
      /^Offered Flames to P12/.test(line) && srv.offers[12].kind === 'teach' && srv.C.stateOf(PUPIL).spells.known.length === 0 && srv.work(TEACHER, 'destruction') === 0);
  const r = srv.M.accept(PUPIL, TEACHER, srv.offers[12]);
  const p = srv.C.stateOf(PUPIL);
  yes('B5 on a yes they know Flames for their one point, and hold it', p.spells.known.join() === 'Flames' && P.spellPoints(p) === 0 && srv.granted.length === 1 && /^You learn Flames/.test(r.learner));
  yes('B6 and it is 5 work for the teacher, said so (' + r.teacher + ')', srv.work(TEACHER, 'destruction') === 5 && /counts as 5 work in Destruction/.test(r.teacher));
  const again = srv.M.accept(PUPIL, TEACHER, srv.offers[12]);
  yes('B7 the same offer answered again teaches nothing and counts nothing', /cannot be taught now/.test(again.learner) && srv.work(TEACHER, 'destruction') === 5);
  yes('B8 with no point left nothing more is offered', srv.M.teachMark(rec, PUPIL) === null);
}

// ------------------------------------------------------------- C. healing --
mage(srv, HURT, 13, ['alteration', 'illusion']);
{
  srv.told(TEACHER);
  const heal = srv.ctx.mp.onSpellHealed;
  heal(HURT, TEACHER, HANDS, 0);
  heal(TEACHER, TEACHER, HANDS, 20);
  yes('C1 healing nobody hurt, or yourself, is nothing', srv.work(TEACHER, 'restoration') === 0);
  heal(HURT, TEACHER, HANDS, 20);
  yes('C2 healing somebody hurt is 2 work in Restoration, said once', srv.work(TEACHER, 'restoration') === 2 && /Healing P13 counts as 2 work in Restoration/.test(srv.told(TEACHER)));
  heal(HURT, TEACHER, HANDS, 20);
  srv.at(START + 23 * HOUR); heal(HURT, TEACHER, HANDS, 20);
  yes('C3 the same person again within a day is nothing', srv.work(TEACHER, 'restoration') === 2);
  heal(PUPIL, TEACHER, HANDS, 5);
  yes('C4 somebody else is', srv.work(TEACHER, 'restoration') === 4);
  const later = server(store, START + 23 * HOUR + 30 * MIN);
  later.online([TEACHER, HURT]);
  later.ctx.mp.onSpellHealed(HURT, TEACHER, HANDS, 20);
  yes('C5 a restart starts no new day', later.work(TEACHER, 'restoration') === 4);
  srv.at(START + 25 * HOUR); heal(HURT, TEACHER, HANDS, 20);
  yes('C6 a day later they count again', srv.work(TEACHER, 'restoration') === 6);
  heal(HURT, TEACHER, FLAMES, 20);
  yes('C7 a spell of another school heals nobody for work', srv.work(TEACHER, 'restoration') === 6);
  const perks = srv.ctx.__thornswoodPerks, shares = [];
  srv.ctx.__thornswoodPerks = Object.assign({}, perks, { healed: function (who, by, spell, given) { shares.push([who, by, spell, given]); } });
  heal(HURT, TEACHER, HANDS, 20);
  srv.ctx.__thornswoodPerks = perks;
  yes('C8 the same heal is told to the skill tree, for Mender (#9823)', JSON.stringify(shares) === JSON.stringify([[HURT, TEACHER, HANDS, 20]]));
  const jobs = [];
  srv.ctx.__thornswoodMageWork = { healed: function (by, who) { jobs.push([by, who]); } };
  heal(HURT, TEACHER, HANDS, 0); heal(TEACHER, TEACHER, HANDS, 20); heal(HURT, TEACHER, HANDS, 20);
  yes('C9 a healing job hears of every heal of somebody else, healer first', JSON.stringify(jobs) === JSON.stringify([[TEACHER, HURT]]) && srv.work(TEACHER, 'restoration') === 6);
  delete srv.ctx.__thornswoodMageWork;
  yes('C10 no handler threw (' + srv.errors.join('; ') + ')', srv.errors.length === 0);
}

// ----------------------------------------------------------- D. a dungeon --
{
  let tier = '';
  srv.ctx.__thornswoodDungeonRest = { standingTier: function () { return tier; } };
  const before = srv.work(TEACHER, 'destruction'), other = srv.work(TEACHER, 'restoration'), left = srv.work(PUPIL, 'destruction');
  srv.M.cast(TEACHER, FLAMES);
  yes('D1 a cast in the street is noted nowhere', !srv.M.castAnywhere());
  tier = 'barrow 0';
  srv.M.cast(TEACHER, FLAMES); srv.M.cast(TEACHER, FLAMES);
  srv.M.cast(TEACHER, HANDS); srv.M.cast(PUPIL, FLAMES);
  yes('D2 casting there is not work by itself', srv.work(TEACHER, 'destruction') === before && srv.M.castIn('barrow 0'));
  srv.told(TEACHER);
  srv.M.down('barrow 0', 'the barrow', [TEACHER, HURT]);
  yes('D3 when it comes down it is 3 work in each school used, said once',
      srv.work(TEACHER, 'destruction') === before + 3 && srv.work(TEACHER, 'restoration') === other + 3 &&
      /clearing the barrow counts as 3 work in (Destruction and Restoration|Restoration and Destruction)/.test(srv.told(TEACHER)));
  yes('D4 whoever left first, and whoever cast nothing, is given nothing', srv.work(PUPIL, 'destruction') === left && srv.told(HURT) === '');
  srv.M.down('barrow 0', 'the barrow', [TEACHER]);
  yes('D5 and it is counted once', srv.work(TEACHER, 'destruction') === before + 3 && !srv.M.castAnywhere());
}

// ----------------------------------------------------------- E. a lesson --
const MASTER = 0xff000011, A = 0xff000012, B = 0xff000013, LATE = 0xff000014;
{
  const T0 = START + 100 * HOUR;
  srv.at(T0);
  mage(srv, MASTER, 21, ['destruction', 'restoration'], function (s) { s.ranks.destruction = 'master'; });
  mage(srv, A, 22, ['destruction', 'illusion'], null, HALLS.elements);
  mage(srv, B, 23, ['destruction', 'illusion'], null, HALLS.elements);
  mage(srv, LATE, 24, ['destruction', 'illusion'], function (s) { s.studied = T0 - HOUR; }, HALLS.elements);
  srv.online([MASTER, A, B, LATE]);
  yes('E1 a lesson is opened in a hall, not in the street', /in one of the College's halls/.test(srv.pick(MASTER, 'lesson open restoration')));
  put(MASTER, HALLS.elements);
  yes('E2 only somebody at Master opens one, in a school they hold',
      /only a mage at Master/.test(srv.pick(A, 'lesson open destruction')) && /teach the schools you hold/.test(srv.pick(MASTER, 'lesson open illusion')));
  srv.told(A); 
  const open = srv.pick(MASTER, 'lesson open restoration');
  yes('E3 the master opens it (' + open + ')', /Your lesson in Restoration is open. Whoever stays 15 minutes/.test(open));
  const heard = srv.told(A);
  yes('E4 who is there hears what it gives (' + heard + ')', /Stay 15 minutes for your semester: 3 spell points/.test(heard));
  yes('E5 the page has it, with their minutes', srv.L.rows(A).length === 1 && srv.L.rows(A)[0].ready === T0 + 15 * MIN && srv.L.viewFor(MASTER, srv.C.stateOf(MASTER)).teach.length === 0);
  const had = P.spellPoints(srv.C.stateOf(A));
  srv.at(T0 + 10 * MIN); put(B, STREET); srv.L.tick();
  srv.at(T0 + 11 * MIN); put(B, HALLS.elements); srv.L.tick();
  srv.at(T0 + 14 * MIN); srv.L.tick();
  yes('E6 nothing before the 15 minutes', P.spellPoints(srv.C.stateOf(A)) === had);
  srv.told(MASTER); srv.at(T0 + 15 * MIN); srv.L.tick();
  yes('E7 then their semester, 2 points and 1 more', P.spellPoints(srv.C.stateOf(A)) === had + 3 && srv.C.stateOf(A).studied === T0 + 15 * MIN);
  yes('E8 the master is given 5 work in the school taught, said so',
      srv.work(MASTER, 'restoration') === STUDY.perLesson && /Teaching P22 counts as 5 work in Restoration/.test(srv.told(MASTER)));
  yes('E9 whoever walked out starts their minutes again, and whoever studied an hour ago gets nothing',
      P.spellPoints(srv.C.stateOf(B)) === had && P.spellPoints(srv.C.stateOf(LATE)) === had);
  srv.at(T0 + 26 * MIN); srv.L.tick();
  yes('E10 a full stay later they have it too', P.spellPoints(srv.C.stateOf(B)) === had + 3 && srv.work(MASTER, 'restoration') === 2 * STUDY.perLesson);
  srv.L.tick();
  yes('E11 once a stay', P.spellPoints(srv.C.stateOf(A)) === had + 3 && srv.work(MASTER, 'restoration') === 2 * STUDY.perLesson);
  yes('E12 the desk keeps the same 24 hours', !P.study(srv.C.stateOf(A), srv.now()).ok && P.study(srv.C.stateOf(A), T0 + 15 * MIN + 24 * HOUR).gained === 2);
  put(MASTER, STREET); srv.L.tick();
  yes('E13 the lesson ends when the master walks out', srv.L.rows(A).length === 0 && /The lesson in .* is over/.test(srv.told(LATE)));
  yes('E14 no handler threw (' + srv.errors.join('; ') + ')', srv.errors.length === 0);
}

// ----------------------------------------------------------- F. the Archmage --
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-10546-'));
try {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(between('/* COLLEGE-OFFICE-START */', '/* COLLEGE-OFFICE-END */') + '\nthis.make = thornswoodCollegeOffice;', ctx);
  const holder = { '1380e:Skyrim.esm': { by: 1, name: 'Arch' }, '13810:Skyrim.esm': { by: 1, name: 'Arch' } };
  const people = [1, 2, 3, 4], told = [], asked = [];
  let near = true, full = false;
  const make = function () {
    return ctx.make({
      fs: fs, path: path, privDir: scratch, log: function () { }, now: function () { return START; },
      write: function (f, t) { if (full) { throw new Error('the disk is full'); } fs.writeFileSync(f, t); },
      property: function () { return { holderOf: function (c) { return holder[c] || null; } }; },
      halls: function () { return srv.CO.HALLS; }, lessons: function () { return [{ hall: 'the Arcanaeum' }]; },
      online: function () { return people.map(function (p) { return { pid: p, actor: p * 10 }; }); },
      beside: function () { return near; }, seenBy: function (v, o) { return 'P' + o; },
      tell: function (pid, line) { told.push(pid + ' ' + line); }, refresh: function () { }, show: function () { },
      offer: function (from, to) { asked.push(to); return ''; }
    });
  };
  let col = make();
  const say = function (pid, verb) { return col.provider.command(verb, col.KEY, [].slice.call(arguments, 2).map(String), { pid: pid, actorId: pid * 10 }); };
  const row = function (pid) { return JSON.parse(JSON.stringify(col.provider.row(col.KEY, pid, pid * 10))); };
  // The page is a tab of a faction, so it names one the server has.
  const FACTIONS = JSON.stringify(require('../../bot/factions.json'));
  yes('F1 whoever holds the Hall of the Elements is the Archmage, with a page', col.isArchmage(1) && !col.isArchmage(2) && row(1).names === true && row(1).role === 'Archmage' && FACTIONS.indexOf(JSON.stringify(row(1).within)) >= 0 && col.provider.keys(2).length === 0);
  yes('F2 nobody else names or invites', /Only the Archmage/.test(say(2, 'invite', 3)) && /Only the Archmage/.test(say(2, 'wizard', 'illusion', 2)));
  near = false;
  yes('F3 they invite somebody beside them', /Stand beside/.test(say(1, 'invite', 2)) && asked.length === 0);
  near = true;
  say(1, 'invite', 2);
  yes('F4 who is no member until they say yes', asked.join() === '20' && !col.isMember(2) && !col.opens(2, HALLS.elements, 1));
  const y = col.accept(2, 1, 'Two'); col.accept(3, 1, 'Three');
  yes('F5 then the halls the Archmage holds open to them, and no other door', y.ok && col.isMember(2) && col.opens(2, HALLS.elements, 1) && col.opens(2, HALLS.arcanaeum, 1) &&
      !col.opens(2, HALLS.arcanaeum, 9) && !col.opens(2, '1234:Skyrim.esm', 1) && !col.opens(4, HALLS.elements, 1));
  yes('F6 a member sees the lessons and may not name anybody', row(2).lessons.length === 1 && row(2).names === false && row(2).near === undefined && col.provider.keys(2).join() === col.KEY);
  yes('F7 a Master Wizard is a member first, one for each school', /member first/.test(say(1, 'wizard', 'illusion', 4)) && /not a school/.test(say(1, 'wizard', 'smithing', 2)));
  say(1, 'wizard', 'illusion', 2); say(1, 'wizard', 'restoration', 3); say(1, 'wizard', 'alteration', 2);
  const s = row(1).schools;
  yes('F8 five seats, and taking another school frees the first', s.length === 5 && s.map(function (x) { return x.pid; }).join() === '2,0,0,0,3' && row(2).role === 'Master Wizard of Alteration');
  col = make();
  yes('F9 a restart keeps them', col.isMember(2) && col.isMember(3) && row(3).role === 'Master Wizard of Restoration');
  // #11007: two invites sent while one place was left were both taken. Its own list, and the one before it goes back after.
  const list = path.join(scratch, 'college.json'), before = fs.readFileSync(list, 'utf8'), many = {};
  for (let p = 101; p < 300; p++) { many[p] = { name: 'M' + p, at: START }; }
  fs.writeFileSync(list, JSON.stringify({ version: 1, members: many, wizards: {} }));
  col = make(); asked.length = 0;
  const sent = [say(1, 'invite', 2), say(1, 'invite', 3)], first = col.accept(2, 1, 'Two'), second = col.accept(3, 1, 'Three');
  yes('with one place left two invites go out, and the first yes takes it', sent.join() === 'Asked.,Asked.' && asked.join() === '20,30' && first.ok && col.isMember(2));
  yes('the second yes is refused, and says the College is full (' + second.text + ')', !second.ok && /200 members, the most it can/.test(second.text) && !col.isMember(3) && row(1).people.length === 200);
  yes('somebody in it already is told that, full or not', /a member already/.test(col.accept(2, 1, 'Two').text));
  say(1, 'remove', 101);
  yes('and once a place is free the yes is taken', col.accept(3, 1, 'Three').ok && col.isMember(3) && row(1).people.length === 200);
  fs.writeFileSync(list, before);
  col = make();
  holder['1380e:Skyrim.esm'] = { by: 4, name: 'New' };
  yes('F10 the College changes hands with its door: the new holder is the Archmage and the list stays', col.isArchmage(4) && !col.isArchmage(1) && row(4).people.length === 2 && col.provider.keys(1).length === 0);
  yes('F11 and a hall somebody else still holds is shut to the members', col.opens(2, HALLS.elements, 4) && !col.opens(2, HALLS.arcanaeum, 1));
  say(4, 'remove', 3);
  yes('F12 somebody taken off loses the seat and the doors, and is told', !col.isMember(3) && !col.opens(3, HALLS.elements, 4) && row(4).schools[4].pid === 0 && told.indexOf('3 You are no longer a member of the College.') >= 0);
  const gone = col.release({ profile: function (p) { return p === 2; } });
  yes('F13 a deleted character\'s place goes', gone.saved && gone.counts.members === 1 && !col.isMember(2) && row(4).people.length === 0);
  delete holder['1380e:Skyrim.esm'];
  yes('F14 with nobody holding it there is no Archmage', row(4).archmage === '' && !col.isArchmage(4) && !col.isArchmage(0));
  fs.writeFileSync(path.join(scratch, 'college.json'), '{ not json');
  col = make(); holder['1380e:Skyrim.esm'] = { by: 1, name: 'Arch' };
  yes('F15 a register that cannot be read is said and never written over', /cannot be read/.test(say(1, 'invite', 2)) && fs.readFileSync(path.join(scratch, 'college.json'), 'utf8') === '{ not json');

  // #11006: a leave that could not be saved said nothing.
  fs.rmSync(path.join(scratch, 'college.json'));
  col = make(); col.accept(2, 1, 'Two'); say(1, 'wizard', 'illusion', 2);
  told.length = 0; full = true;
  const stuck = say(2, 'leave');
  yes('F16 a leave that cannot be saved says why (' + stuck + ')', stuck === 'The server could not save that. Nothing changed.');
  yes('F17 and they are a member still, with their seat and the doors, and are not told they left',
      col.isMember(2) && row(2).role === 'Master Wizard of Illusion' && col.opens(2, HALLS.elements, 1) && told.length === 0);
  yes('F18 the Archmage is told the same when a removal cannot be saved', say(1, 'remove', 2) === stuck && col.isMember(2) && told.length === 0);
  full = false;
  yes('F19 a leave that is saved takes them off, and they are told once', say(2, 'leave') === '' && !col.isMember(2) && !col.opens(2, HALLS.elements, 1) &&
      row(1).schools[3].pid === 0 && told.join() === '2 You are no longer a member of the College.');
  yes('F20 and somebody who is no member is told so', say(2, 'leave') === 'You are not a member.');
  col = make();
  yes('F21 a restart has them gone', !col.isMember(2));
} finally { fs.rmSync(scratch, { recursive: true, force: true }); }

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
