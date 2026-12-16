'use strict';
/*
  test-mechanics-admin-esc-menu.js

  The Esc menu: the Server Mechanics package's admin panels, adapted onto
  Thornswood (Patrick, 14 Dec 2026: "A new Esc menu, as in the package",
  replacing the K panel's Office page; Gamemasters get the gameplay, rest
  and fishing panels, Admins the recipe, damage and dungeon panels; 16 Dec:
  the package's own panels, each its own tab, in the package's look with
  Thornswood's colours). What it holds to:

    R  roles. Admin is level 2, staff (the Gamemaster tier) level 3, anybody
       else or anybody the chat block does not prove has no level; an unknown
       permission is refused whoever asks; each person sees only their tabs.
    S  the settings. The XP and Exhaustion tabs carry the progression and needs
       tables' own numbers; a save is checked (range, whole numbers, known
       keys, the session and revision it was drawn from), written whole to
       private/gameplay-settings.json and laid over the tables at once; a
       refused save changes nothing; a file that does not read is kept and
       turns saving off; a saved file is laid over the tables at the next load.
    X  the XP multiplier divides the work a rank needs, by class or
       profession, a half and a school counting as theirs, and the rest
       multiplier scales what a piece of work costs.
    P  the package's requests: ownerPanelGameplayQuery and
       ownerPanelGameplaySave, sent as /menustaff packet, are answered as the
       package's ServerGameplaySettings answers them (ownerPanelGameplayState,
       in the next view), and nobody else's is answered at all.
    W  the wiring: /menustaff is a staff word routed to this block, the part
       is in the build order, and the staff log has a sentence for a save.
    M  the menu page: the package's MechanicsPanel (op-tabs, op-result, one
       panel per tab, the package's labels and order), its XP panel asking
       and saving through the server menu block, the other panels sending
       the package's own requests, a not-ready tab saying the server's words,
       the Office tab the old Office page's cards in the package's look, and
       Escape closing it and asking for Skyrim's menu next.
    T  the look: thornswood-package-theme.js is the package's stylesheet
       with every colour a Thornswood custom property, and the menu puts it
       in the page.
    K  the K panel no longer has an Office page, and hands officePage on.
    F  thornswood-front.js: Escape opens the menu only for somebody it has a
       tab for, the game's menu opener does not see that Escape, and the next
       Escape after the menu closes is Skyrim's.

    node game/tests/test-mechanics-admin-esc-menu.js

  Read only.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split(String.fromCharCode(13)).join('');
const makePage = require('../../tests/fixtures/panel-page');

let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
function slice(src, a, b) {
  const i = src.indexOf(a);
  if (i < 0) return null;
  const j = src.indexOf(b, i);
  return j < 0 ? null : src.slice(i, j + b.length);
}

const gm = read('game/gamemode.js');
const PROG = slice(gm, '// ==== thornswood progression ====', '// ==== end thornswood progression ====');
const NEEDS = slice(gm, '// ==== thornswood needs: hunger, thirst and exhaustion ====', '// ==== end thornswood needs ====');
const MENU = slice(gm, '// ==== thornswood server menu ====', '// ==== end thornswood server menu ====');
yes('the progression, needs and server menu blocks are in the gamemode', !!PROG && !!NEEDS && !!MENU);

const ADMIN = 1, STAFF = 2, NOBODY = 3, UNPROVEN = 4;
const ACTOR = { 1: 0xff000001, 2: 0xff000002, 3: 0xff000003 };

/* The three blocks on one pretend server: a fake mp, a files map, the chat block's roles. */
function rig(files) {
  files = files || {};
  const props = {};
  const told = [];
  const records = [];
  const box = { console: { log: function () {} }, Math: Math, JSON: JSON, Date: Date };
  box.globalThis = box;
  box.__thornswoodCommandRoles = {
    admin: (pid) => pid === ADMIN,
    staff: (pid) => pid === ADMIN || pid === STAFF
  };
  box.__thornswoodToProfile = (pid, text) => told.push({ pid, text });
  box.__thornswoodStaff = { record: function () { records.push(Array.prototype.slice.call(arguments)); } };
  box.__thornswoodSocial = { together: () => false };
  const fakeFs = {
    readFileSync: (f) => { if (!(f in files)) { const e = new Error('no file'); e.code = 'ENOENT'; throw e; } return files[f]; },
    mkdirSync: () => {}
  };
  box.require = (name) => name === 'fs' ? fakeFs : require(name);
  box.mp = {
    makeProperty: function () {},
    getServerSettings: () => ({ privDir: 'private' }),
    get: (id, key) => {
      if (id === 0 && key === 'onlinePlayers') return [ACTOR[1], ACTOR[2], ACTOR[3]];
      if (key === 'profileId') { for (const p in ACTOR) if (ACTOR[p] === id) return Number(p); return 0; }
      if (key === 'worldOrCellDesc') return 'cell:X.esm';
      return props[id + ':' + key];
    },
    set: (id, key, v) => { props[id + ':' + key] = JSON.parse(JSON.stringify(v)); },
    writeFileWhole: (f, text) => { if (box.failWrite) throw new Error('disk full'); files[f] = text; }
  };
  box.setInterval = () => 0; box.clearInterval = () => {};
  box.guard = (n, f) => f; box.notify = () => {}; box.say = () => {}; box.log = () => {};
  box.WORLDSPACES = new Set(['cell:X.esm']);
  // The tables read out of the load order are not in git (#5191); these blocks read none this harness needs.
  box.table = () => ({});
  vm.createContext(box);
  vm.runInContext(PROG, box);
  vm.runInContext(NEEDS, box);
  vm.runInContext(MENU, box);
  return { box, files, told, records, props, M: box.__thornswoodServerMenu, P: box.__thornswoodProgression, N: box.__thornswoodNeeds,
           view: (pid) => props[ACTOR[pid] + ':thornswoodMenu'] };
}

let r0 = null;
if (PROG && NEEDS && MENU) {
  try { r0 = rig(); } catch (e) { console.log('  (' + (e && e.stack || e) + ')'); }
}
yes('the three blocks run together on a pretend server', !!r0 && !!r0.M && !!r0.P && !!r0.N);

if (r0 && r0.M) {
  // ------------------------------------------------------------ R: roles
  {
    const M = r0.M;
    yes('R1 the role levels are the addendum\'s: owner 1, admin 2, and the Gamemaster tier above them',
      M.ROLE_HIERARCHY.owner === 1 && M.ROLE_HIERARCHY.admin === 2 && M.ROLE_HIERARCHY.gamemaster === 3);
    yes('R2 an admin is level 2, staff level 3, anybody else and anybody unproven no level',
      M.roleLevel(ADMIN) === 2 && M.roleLevel(STAFF) === 3 && M.roleLevel(NOBODY) === Infinity && M.roleLevel(UNPROVEN) === Infinity &&
      M.roleLevel(0) === Infinity);
    yes('R3 Gamemasters get gameplay, rest and fishing; admins also recipes, weapon damage and spell damage',
      ['panel.gameplay', 'panel.exhaustion', 'panel.fishing'].every((p) => M.allows(STAFF, p) && M.allows(ADMIN, p)) &&
      ['panel.crafting', 'panel.equipment', 'panel.spellDamage'].every((p) => !M.allows(STAFF, p) && M.allows(ADMIN, p)));
    yes('R4 an unknown permission is refused, even to an admin; the dungeon panels are admins\' only',
      !M.allows(ADMIN, 'panel.nothing') && !M.allows(ADMIN, 'toString') && M.allows(ADMIN, 'panel.dungeons') && !M.allows(STAFF, 'panel.dungeons'));
    yes('R5 nobody else gets any tab', M.tabsFor(NOBODY).length === 0 && M.tabsFor(UNPROVEN).length === 0);
    const staffTabs = M.tabsFor(STAFF).map((t) => t.key).join(',');
    const adminTabs = M.tabsFor(ADMIN).map((t) => t.key).join(',');
    yes('R6 staff see XP, Exhaustion and Fishing, admins all eight (' + staffTabs + ' / ' + adminTabs + ')',
      staffTabs === 'gameplay,exhaustion,fishing' &&
      adminTabs === 'gameplay,exhaustion,fishing,crafting,equipment,spellDamage,dungeons,dungeonContent' &&
      M.TABS.find((t) => t.key === 'exhaustion').label === 'Exhaustion');
    const later = M.TABS.filter((t) => !t.ready).map((t) => t.key).join(',');
    yes('R7 fishing, recipes, item damage, spell damage and the dungeon panels are shown as not ready, saying why',
      later === 'fishing,crafting,equipment,spellDamage,dungeons,dungeonContent' &&
      M.TABS.filter((t) => /^dungeon/.test(t.key)).every((t) => /ownerPanelDungeon/.test(t.needs)) &&
      M.TABS.filter((t) => !t.ready && ['crafting', 'equipment', 'spellDamage'].indexOf(t.key) >= 0).every((t) => /engine update/.test(t.needs)) &&
      /laid over the generated recipe table every time it is rebuilt/.test(M.TABS.find((t) => t.key === 'crafting').needs) &&
      /damage over time/.test(M.TABS.find((t) => t.key === 'spellDamage').needs));
    const sv = r0.view(STAFF);
    yes('R8 at load every staff member in the world is sent their view, and nobody else is',
      !!sv && !!sv.pages.gameplay && !!sv.pages.exhaustion && !r0.view(NOBODY));
  }

  // ------------------------------------------------------------ S: settings
  {
    const r = rig();
    const v = r.view(STAFF);
    const gp = v.pages.gameplay.fields, ex = v.pages.exhaustion.fields;
    const f = (list, k) => list.find((x) => x.key === k);
    yes('S1 the XP tab carries each class and profession at 1, and the ranks and study from TUNING',
      f(gp, 'xp.miner').value === 1 && f(gp, 'xp.smith').value === 1 && f(gp, 'xp.mage').value === 1 &&
      f(gp, 'work.advanced').def === r.P.TUNING.workPerRank.advanced && f(gp, 'work.master').def === r.P.TUNING.workPerRank.master &&
      f(gp, 'study.perSpell').def === r.P.TUNING.study.perSpell);
    yes('S2 the Exhaustion tab carries the rest clock, the cost by rank and by class or profession, and every place\'s rest',
      f(ex, 'rest.drain').def === r.N.NEEDS.drain.rest && f(ex, 'rest.work.novice').def === r.N.NEEDS.work.novice &&
      f(ex, 'rest.workBy.miner').def === 1 && f(ex, 'rest.recover.bed').def === r.N.NEEDS.recover.bed &&
      Object.keys(r.N.NEEDS.recover).every((k) => !!f(ex, 'rest.recover.' + k)) && f(ex, 'rest.bard').def === r.N.NEEDS.bard);
    yes('S3 no label on either tab uses the word the house rules forbid', !gp.concat(ex).some((x) => /\bplayers?\b/i.test(x.label)));

    const save = (pid, scope, pairs, session, revision) => r.M.command(['save', scope, session || r.M.state.session,
      String(revision === undefined ? r.M.state.revision : revision)].concat(pairs), pid, ACTOR[pid], 'Name' + pid);
    save(STAFF, 'gameplay', ['xp.miner=2', 'work.advanced=80']);
    const file = r.files['private/gameplay-settings.json'];
    const doc = file ? JSON.parse(file) : null;
    yes('S4 a save is written whole to private/gameplay-settings.json, version 1, revision 1, with who and when',
      !!doc && doc.version === 1 && doc.revision === 1 && doc.gameplay['xp.miner'] === 2 && doc.gameplay['work.advanced'] === 80 &&
      doc.changedBy === 'Name2' && doc.changedByProfile === STAFF && !!doc.changedAt);
    yes('S5 only what differs from the table\'s own number is kept', !('xp.smith' in doc.gameplay) && Object.keys(doc.gameplay).length === 2);
    yes('S6 it is laid over the tables at once', r.P.TUNING.xp.miner === 2 && r.P.TUNING.workPerRank.advanced === 80);
    yes('S7 the staff log has it, and the saver is told on the tab',
      r.records.length === 1 && r.records[0][0] === 'settings' && /xp\.miner 1 to 2/.test(r.records[0][5]) &&
      /^Saved\. 2 settings changed/.test(r.view(STAFF).said));
    yes('S8 the other staff in the world are sent the new revision', r.view(ADMIN).revision === 1);

    const before = r.files['private/gameplay-settings.json'];
    save(STAFF, 'gameplay', ['xp.miner=3'], undefined, 0);
    yes('S9 a save drawn from an older revision is refused and changes nothing',
      r.files['private/gameplay-settings.json'] === before && r.P.TUNING.xp.miner === 2 && /have changed/.test(r.view(STAFF).said) &&
      r.view(STAFF).ok === false);
    save(STAFF, 'gameplay', ['xp.miner=3'], 'old-session');
    yes('S10 a save from another load (an older session) is refused', r.P.TUNING.xp.miner === 2);
    save(STAFF, 'gameplay', ['xp.miner=500']);
    save(STAFF, 'gameplay', ['work.advanced=12.5']);
    save(STAFF, 'gameplay', ['nonsense=1']);
    save(STAFF, 'gameplay', ['xp.miner=abc']);
    yes('S11 out of range, not whole, unknown and unreadable values are refused and change nothing',
      r.files['private/gameplay-settings.json'] === before && r.P.TUNING.xp.miner === 2 && r.P.TUNING.workPerRank.advanced === 80);
    save(STAFF, 'crafting', ['x=1']);
    const toldCraft = r.told.filter((t) => t.pid === STAFF).pop();
    yes('S12 a tab that waits for the engine saves nothing', /saves nothing yet/.test(toldCraft && toldCraft.text));
    const recWas = r.records.length;
    save(NOBODY, 'gameplay', ['xp.miner=5']);
    const toldNobody = r.told.filter((t) => t.pid === NOBODY).pop();
    yes('S13 somebody with no role is refused on this block too, even past the staff block',
      r.P.TUNING.xp.miner === 2 && /not yours to run/.test(toldNobody && toldNobody.text) && r.records.length === recWas);
    r.M.command(['frobnicate'], STAFF, ACTOR[STAFF], 'Name2');
    yes('S14 an unknown line is refused', /does not know that one/.test(r.told.filter((t) => t.pid === STAFF).pop().text));
    r.box.failWrite = true;
    save(STAFF, 'exhaustion', ['rest.drain=20']);
    r.box.failWrite = false;
    yes('S15 a save the disk refuses changes nothing in the game', r.N.NEEDS.drain.rest === 12.5 &&
      /could not keep/.test(r.view(STAFF).said));
    save(ADMIN, 'exhaustion', ['rest.drain=20', 'rest.workBy.smith=0', 'rest.recover.bed=90']);
    yes('S16 the Exhaustion tab lays over NEEDS at once', r.N.NEEDS.drain.rest === 20 && r.N.NEEDS.workBy.smith === 0 && r.N.NEEDS.recover.bed === 90);

    // The next load reads the file back.
    const again = rig(r.files);
    yes('S17 the next load lays the saved file over the fresh tables',
      again.P.TUNING.xp.miner === 2 && again.P.TUNING.workPerRank.advanced === 80 && again.N.NEEDS.drain.rest === 20 &&
      again.M.state.revision === 2 && again.M.state.error === '');
    const bad = rig({ 'private/gameplay-settings.json': JSON.stringify({ version: 1, revision: 4, gameplay: { 'xp.miner': 9999 } }) });
    yes('S18 a file that does not read is kept as it was, the tables keep their numbers, and saving is off',
      bad.P.TUNING.xp.miner === 1 && !!bad.M.state.error && /refused/.test(bad.view(STAFF).error) &&
      bad.files['private/gameplay-settings.json'].indexOf('9999') > 0);
    bad.M.command(['save', 'gameplay', bad.M.state.session, '0', 'xp.miner=2'], STAFF, ACTOR[STAFF], 'Name2');
    yes('S19 and a save while it is refused writes nothing', JSON.parse(bad.files['private/gameplay-settings.json']).revision === 4);
  }

  // ------------------------------------------------------------ X: the multipliers
  {
    const r = rig();
    const P = r.P;
    let s = P.fresh();
    s = P.setClassForTesting ? P.setClassForTesting(s, 'miner').state || s : s;
    yes('X1 a half and a school count as their profession, a class verb as its class',
      P.xpGroupOf('edgewright') === 'smith' && P.xpGroupOf('destruction') === 'mage' && P.xpGroupOf('mine') === 'miner' &&
      P.xpGroupOf('miner') === 'miner' && P.xpGroupOf('nothing') === null);
    const st = { ranks: { miner: 'novice' }, work: {} };
    const base = P.workNeeded(st, 'miner');
    P.TUNING.xp.miner = 2;
    const doubled = P.workNeeded(st, 'miner');
    P.TUNING.xp.miner = 0.5;
    const halved = P.workNeeded(st, 'miner');
    P.TUNING.xp.miner = 1000;
    const most = P.workNeeded(st, 'miner');
    delete P.TUNING.xp.miner;
    yes('X2 XP 2 halves the work a rank needs, 0.5 doubles it, and it never falls under one piece (' +
        base + ', ' + doubled + ', ' + halved + ', ' + most + ')',
      base === P.TUNING.workPerRank.advanced && doubled === Math.ceil(base / 2) && halved === base * 2 && most === 1);
    const N = r.N;
    r.box.__thornswoodCharacter = { stateOf: () => ({ ranks: { miner: 'novice' } }) };
    const ME = ACTOR[NOBODY];
    N.settle(ME);
    const restOf = () => N.settle(ME).rest;
    const r1 = restOf(); N.worked(ME, 'mine'); const r2 = restOf();
    N.NEEDS.workBy.miner = 2;
    N.worked(ME, 'mine'); const r3 = restOf();
    N.NEEDS.workBy.miner = 0;
    N.worked(ME, 'mine'); const r4 = restOf();
    yes('X3 the rest multiplier scales a piece of work: 1 as it was, 2 twice it, 0 free (' +
        [r1, r2, r3, r4].map((x) => Math.round(x * 100) / 100).join(', ') + ')',
      Math.abs((r1 - r2) - N.NEEDS.work.novice) < 0.01 && Math.abs((r2 - r3) - 2 * N.NEEDS.work.novice) < 0.01 && Math.abs(r3 - r4) < 0.01);
  }
}

// ------------------------------------------------------------ P: the package's requests
if (r0) {
  const r = rig();
  const ask = (pid, type, payload) => r.M.command(['packet', type, encodeURIComponent(JSON.stringify(payload))], pid, ACTOR[pid], 'Name' + pid);
  const last = (pid) => { const v = r.view(pid); const list = (v && v.packets) || []; return list[list.length - 1] || null; };
  const v0 = r.view(STAFF);
  yes('P1 the view says which of the package\'s requests this block answers, by scope',
    JSON.stringify(v0.answers) === JSON.stringify({ ownerPanelGameplayQuery: ['gameplay', 'exhaustion'], ownerPanelGameplaySave: ['gameplay', 'exhaustion'] }) &&
    Array.isArray(v0.packets) && v0.canMigrate === false && r.view(ADMIN).canMigrate === true);
  ask(STAFF, 'ownerPanelGameplayQuery', { requestId: 'q1' });
  const a1 = last(STAFF);
  const fields = r.M.FIELDS.gameplay;
  yes('P2 a query is answered with the package\'s ownerPanelGameplayState: every value, the fields that name them, the session and revision',
    !!a1 && a1.type === 'ownerPanelGameplayState' && a1.detail.ok === true && a1.detail.requestId === 'q1' &&
    a1.detail.session === r.M.state.session && a1.detail.revision === 0 &&
    Object.keys(a1.detail.value).length === fields.length && a1.detail.value['xp.miner'] === 1 &&
    a1.detail.fields.length === fields.length && a1.detail.fields.every((f) => f.scale === 1 && typeof f.min === 'number'));
  ask(STAFF, 'ownerPanelGameplayQuery', { scope: 'exhaustion', requestId: 'q2' });
  yes('P3 the exhaustion scope answers with the Exhaustion tab\'s values',
    last(STAFF).detail.requestId === 'q2' && last(STAFF).detail.value['rest.drain'] === r.N.NEEDS.drain.rest);
  const value = Object.assign({}, a1.detail.value, { 'xp.miner': 2.5 });
  ask(STAFF, 'ownerPanelGameplaySave', { session: r.M.state.session, expectedRevision: 0, value: value, requestId: 's1' });
  const a2 = last(STAFF);
  yes('P4 a save is checked, written, laid over the tables and logged, and answered "Server settings saved." with the new revision',
    r.P.TUNING.xp.miner === 2.5 && a2.detail.ok === true && a2.detail.message === 'Server settings saved.' && a2.detail.revision === 1 &&
    r.records.length === 1 && JSON.parse(r.files['private/gameplay-settings.json']).gameplay['xp.miner'] === 2.5 &&
    r.view(ADMIN).revision === 1);
  ask(STAFF, 'ownerPanelGameplaySave', { session: r.M.state.session, expectedRevision: 0, value: value, requestId: 's2' });
  yes('P5 a save from an older revision is answered ok false, saying so, and changes nothing',
    last(STAFF).detail.ok === false && last(STAFF).detail.requestId === 's2' && /have changed/.test(last(STAFF).detail.message) && r.M.state.revision === 1);
  ask(STAFF, 'ownerPanelGameplaySave', { session: r.M.state.session, expectedRevision: 1, value: { 'xp.miner': 5000 }, requestId: 's3' });
  yes('P6 a value out of range is answered ok false and changes nothing', last(STAFF).detail.ok === false && r.P.TUNING.xp.miner === 2.5);
  const seqs = r.view(STAFF).packets.map((x) => x.seq);
  yes('P7 the answers waiting are the last four, numbered in order', seqs.length === 4 && seqs.every((x, i) => i === 0 || x > seqs[i - 1]));
  const nobodyWas = r.view(NOBODY);
  ask(NOBODY, 'ownerPanelGameplayQuery', { requestId: 'n1' });
  ask(STAFF, 'ownerPanelGameplayQuery', { scope: 'fishing', requestId: 'f1' });
  yes('P8 as in the package, a request the person may not make, or for a tab this block does not answer, has no answer',
    r.view(NOBODY) === nobodyWas && last(STAFF).detail.requestId !== 'f1');
  r.M.command(['packet', 'ownerPanelCraftingSave', '%7B%7D'], STAFF, ACTOR[STAFF], 'Name2');
  r.M.command(['packet', 'ownerPanelGameplayQuery', '%7Bbroken'], STAFF, ACTOR[STAFF], 'Name2');
  yes('P9 a request this block does not answer is refused, and one that does not read has no answer',
    /does not answer that one/.test(r.told.filter((t) => t.pid === STAFF).pop().text) && last(STAFF).detail.requestId !== undefined);
}

// ------------------------------------------------------------ W: wiring
{
  const staff = read('game/gamemode/staff.ts');
  const words = read('game/gamemode/chat-commands.ts');
  const order = JSON.parse(read('game/gamemode/order.json')).parts;
  const bot = read('bot/bot_moderation.py');
  yes('W1 /menustaff is a staff word, so the staff block asks for staff, the proven chat and the join pass first',
    /'\/menustaff'\];/.test(staff) && /word === '\/menustaff'[\s\S]{0,300}__thornswoodServerMenu[\s\S]{0,300}menu\.command\(words, pid, actorId, me\)/.test(staff));
  yes('W2 the chat block answers the word and never names it to anybody', /'\/menustaff',/.test(words) &&
    !/const PLAYER_WORDS = \[[^\]]*\/menustaff/.test(words));
  yes('W3 the server menu part loads after the staff blocks, progression and needs',
    order.indexOf('server-menu.ts') > order.indexOf('staff.ts') && order.indexOf('server-menu.ts') > order.indexOf('needs.ts') &&
    order.indexOf('server-menu.ts') > order.indexOf('progression.ts'));
  yes('W4 the staff log reads a save as a sentence on Discord', /'settings': 'changed the game settings'/.test(bot));
  yes('W5 the state goes out as an actor property with an owner script, no packet of its own',
    /mp\.makeProperty\(MENU_PROPERTY/.test(MENU || '') && /window\.thornswoodMenu\.setData/.test(MENU || '') && !/customPacket|sendCustomPacket/.test(MENU || ''));
  yes('W6 no gamemode text a person reads still sends them to the Office page of K',
    !/Office page of K|Office page on K|K panel's Office page/.test(gm));
}

// ------------------------------------------------------------ M: the menu page
function menuPage() {
  const p = makePage();
  p.doc.createElementNS = (_, tag) => p.doc.createElement(tag);
  p.run('bridge', read('game/ui/thornswood-bridge.js'));
  p.run('menu', read('game/ui/thornswood-menu.js'));
  p.api = p.win.thornswoodMenu;
  p.tabs = () => p.doc.querySelectorAll('[data-tab]').map((n) => n.getAttribute('data-tab'));
  p.tab = (k) => p.doc.querySelectorAll('[data-tab]').find((n) => n.getAttribute('data-tab') === k).click();
  return p;
}
{
  const p = menuPage();
  yes('M1 the menu says it is in, and has nothing for somebody with no office and no role',
    p.told.indexOf('thornswood-front menu:ready') >= 0 && !p.api.has());
  p.api.open();
  yes('M2 and Escape does not open it for them', !p.api.isOpen());
  p.api.setOffice({ stewardOf: [{ hold: 'whiterun', where: 'Whiterun' }], steward: true, staff: false, door: null, boards: [{ hold: 'whiterun', where: 'Whiterun' }] });
  yes('M3 an office gives it a tab, and the plugin is told', p.api.has() && p.told.indexOf('thornswood-front menu:has 1') >= 0);
  p.api.open();
  yes('M4 it opens on the Office tab, asks for the view again, and says it is open',
    p.api.isOpen() && p.tabs().join(',') === 'office' && p.sent.indexOf('/pick refresh') >= 0 &&
    p.told.indexOf('thornswood-front menu:opened') >= 0 && p.sent.indexOf('/menustaff view') < 0);
  const board = p.doc.querySelectorAll('.stop').find((n) => n.textContent === 'Whiterun');
  yes('M5 the Office tab is the Office page\'s cards: the steward\'s board button is there', !!board);
  board.click(); board.click();
  yes('M6 its buttons still ask twice and send the server\'s own line', p.sent.indexOf('/board move whiterun') >= 0);
  p.key('Escape');
  yes('M7 Escape closes it and asks for Skyrim\'s menu on the next Escape',
    !p.api.isOpen() && p.told.indexOf('thornswood-front menu:closed') >= 0 && p.told.indexOf('thornswood-front menu:escape') >= 0);
}
{
  const r = r0 ? rig() : null;
  const p = menuPage();
  const view = r ? r.view(STAFF) : null;
  p.api.setOffice({ staff: true, door: null });
  p.api.setData(view);
  p.api.open();
  yes('M8 staff get the package\'s XP, Exhaustion and Fishing, then Office, as op-tabs, and the view is asked for',
    p.tabs().join(',') === 'gameplay,exhaustion,fishing,office' && p.sent.indexOf('/menustaff view') >= 0 &&
    p.doc.querySelectorAll('[data-tab]').map((n) => String(n._text || '')).join(',') === 'XP,Exhaustion,Fishing,Office' &&
    p.doc.querySelectorAll('.op-tab.active').length === 1 && !!p.doc.querySelector('.op-root .op-tabs'));
  const query = p.sent.filter((l) => /^\/menustaff packet ownerPanelGameplayQuery /.test(l)).pop() || '';
  yes('M9 the XP panel asks the server menu block with the package\'s own request', !!query &&
    typeof JSON.parse(decodeURIComponent(query.split(' ')[3])).requestId === 'string');
  if (r) {
    r.M.command(query.split(' ').slice(1), STAFF, ACTOR[STAFF], 'Name2');
    p.api.setData(r.view(STAFF));
  }
  const boxes = p.doc.querySelectorAll('input').filter((n) => n.getAttribute('type') === 'number');
  yes('M10 the answer draws the package\'s Setting, Value and Unit table with a named number field for every setting',
    !!r && boxes.length === r.M.FIELDS.gameplay.length && boxes.every((n) => !!n.getAttribute('aria-label')) &&
    p.doc.querySelectorAll('.gameplay-settings th').map((n) => n.textContent).join(',') === 'Setting,Value,Unit');
  const miner = boxes.find((n) => /^Miner XP/.test(n.getAttribute('aria-label')));
  if (miner) { miner.value = '1.5'; miner.oninput({ target: miner }); }
  p.doc.querySelectorAll('button').find((n) => n.textContent === 'Save').click();
  const line = p.sent.filter((l) => /^\/menustaff packet ownerPanelGameplaySave /.test(l)).pop() || '';
  const sent = line ? JSON.parse(decodeURIComponent(line.split(' ')[3])) : {};
  yes('M11 Save sends the package\'s ownerPanelGameplaySave: the session, the revision and every value',
    !!view && sent.session === view.session && sent.expectedRevision === 0 && sent.value && sent.value['xp.miner'] === 1.5 &&
    Object.keys(sent.value).length === (r ? r.M.FIELDS.gameplay.length : -1));
  if (r) {
    r.M.command(line.split(' ').slice(1), STAFF, ACTOR[STAFF], 'Name2');
    p.api.setData(r.view(STAFF));
    yes('M12 that request, run on the server, saves the change, and the panel says the server\'s answer',
      r.P.TUNING.xp.miner === 1.5 && /Server settings saved\./.test(p.doc.querySelector('.gameplay-settings').textContent));
  }
  if (miner) { miner.value = '0'; miner.oninput({ target: miner }); }
  const save = p.doc.querySelectorAll('button').find((n) => n.textContent === 'Save');
  yes('M13 a value out of range keeps Save from being pressed, as the package\'s panel does', !!save && save.disabled === true);
  p.tab('fishing');
  const sentFish = p.told.filter((x) => /^ownerPanelGameplayQuery /.test(x)).length;
  yes('M14 the Fishing tab is the package\'s panel sending its own request the package\'s way, the server\'s words on the result line',
    sentFish === 1 && /fishing part of the port/.test(p.doc.querySelector('.op-result.bad').textContent) &&
    /Rates apply to new catches/.test(p.doc.querySelector('.body').textContent));
  p.tab('office');
  yes('M15 the Office tab is its cards in the package\'s look', !!p.doc.querySelector('.cards.op-office') && !!p.doc.querySelector('.op-office .card'));
  p.doc.querySelectorAll('button').find((n) => n.textContent === 'Skyrim\'s menu').click();
  yes('M16 Skyrim\'s menu closes it and lets the next Escape through', !p.api.isOpen() && p.told.indexOf('thornswood-front menu:skyrim') >= 0);
}
if (r0) {
  const p = menuPage();
  p.api.setData(r0.box.__thornswoodServerMenu.viewFor(ADMIN));
  p.api.open();
  yes('M17 an admin has the package\'s eight tabs, in its order, with its names',
    p.tabs().join(',') === 'gameplay,exhaustion,fishing,crafting,equipment,spellDamage,dungeons,dungeonContent' &&
    p.doc.querySelectorAll('[data-tab]').map((n) => n.textContent).join(',') ===
      'XP,Exhaustion,Fishing,Recipes,Item damage,Spell damage,Dungeons,Dungeon themes and loot');
  p.tab('crafting');
  yes('M18 Recipes is the package\'s recipe editor, with the server\'s words that it needs the engine update',
    !!p.doc.querySelector('.crafting-editor .ce-filters') && /engine update/.test(p.doc.querySelector('.op-result.bad').textContent));
  p.tab('equipment');
  yes('M19 Item damage is the package\'s item damage editor', !!p.doc.querySelector('.equipment-balance .eb-layout'));
  p.tab('spellDamage');
  yes('M20 Spell damage is the package\'s panel, and asks the package\'s way',
    !!p.doc.querySelector('input.op-search') && p.told.some((x) => /^ownerPanelSpellDamageQuery /.test(x)));
  p.tab('dungeons');
  yes('M21 Dungeons is the package\'s catalogue, asking with ownerPanelDungeonQuery, and offers the scan to an admin',
    !!p.doc.querySelector('.op-dungeon-pane') && p.told.some((x) => /^ownerPanelDungeonQuery /.test(x)) &&
    p.doc.querySelectorAll('button').some((n) => n.textContent === 'Scan server files and merge dungeons'));
  p.tab('dungeonContent');
  yes('M22 Dungeon themes and loot is the package\'s panel, asking with ownerPanelDungeonManage',
    p.told.some((x) => /^ownerPanelDungeonManage /.test(x)) && /Loading themes and loot settings/.test(p.doc.querySelector('.body').textContent));
  // An answer the package's way, as the client's OwnerPanelService would hand it on.
  const ls = p.win._ls.filter((l) => l.type === 'ownerPanelDungeonContentState');
  ls.forEach((l) => l.fn({ detail: { version: 1, revision: 3, themes: [{ id: 't1', name: 'Crypt dead', monsters: ['draugr'], dwarvenOnly: false }],
    lootTiers: [{ tier: 1, chest: { fillChance: 0.9, items: [], fallback: { baseId: 0x6f993, count: 1 } }, barrel: { fillChance: 0.5, items: [], fallback: { baseId: 0x6f993, count: 1 } } }],
    monsterChoices: [{ key: 'draugr', name: 'Draugr', dwarvenOnly: false }] } }));
  yes('M23 its answer, heard as a window event, draws the package\'s theme list',
    p.doc.querySelectorAll('.op-list-item').some((n) => n.textContent === 'Crypt dead'));
  const dl = p.win._ls.filter((l) => l.type === 'ownerPanelResult');
  dl.forEach((l) => l.fn({ detail: { ok: false, message: 'Settings changed. Refresh.' } }));
  yes('M24 a dungeon result is said on the package\'s result line', /Settings changed/.test((p.doc.querySelector('.op-result') || { textContent: '' }).textContent));
}

// ------------------------------------------------------------ T: the look
{
  const theme = read('game/ui/thornswood-package-theme.js');
  const p = menuPage();
  p.run('theme', theme);
  p.api.setOffice({ staff: true, door: null });
  p.api.open();
  const css = (p.win.thornswoodPackageTheme && p.win.thornswoodPackageTheme.css) || '';
  const rules = css.replace(/:root\{[^}]*\}/, '');
  yes('T1 the menu puts the package\'s stylesheet in the page once', p.doc.querySelectorAll('style').filter((n) => n.id === 'ts-package-theme').length === 1);
  yes('T2 it has the package\'s rules: the tabs, the result line, the fields, the recipe and item damage editors, the dungeon panels',
    ['.op-root .op-tabs{', '.op-root .op-tab.active{', '.op-root .op-result.bad{', '.op-root .op-fields-grid{', '.crafting-editor .ce-layout{',
      '.equipment-balance .eb-layout{', '.op-loot-profile{', '.op-root .op-fishing-rates{'].every((x) => css.indexOf(x) >= 0));
  yes('T3 every colour in its rules is a Thornswood custom property, set once in :root',
    !/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(rules) && /:root\{[^}]*--tw-accent:/.test(css) && /var\(--tw-ok\)/.test(css) && /var\(--tw-bad\)/.test(css));
  const front = read('game/plugins/thornswood-front.js');
  yes('T4 the front plugin loads the stylesheet before the menu', /'thornswood-package-theme\.js', 'thornswood-menu\.js'\]/.test(front));
}

// ------------------------------------------------------------ K: the K panel
{
  const skills = read('game/ui/thornswood-skills.js');
  yes('K1 the K panel has no Office page left: no section, no drawing, no title',
    !/sections\.push\('office'\)|function drawOffice|section === 'office'|title: 'Office'/.test(skills));
  yes('K2 it hands the view\'s officePage to the menu as it comes', /window\.thornswoodMenu\.setOffice\(mine\.officePage \|\| null\)/.test(skills));
  const menu = read('game/ui/thornswood-menu.js');
  yes('K3 every staff card of the Office page is on the menu\'s Office tab',
    ['officeWorld', 'officeShips', 'officeCarts', 'officeCompany', 'officeCraft', 'officeDown', 'officeDoor', 'officeBoards']
      .every((n) => new RegExp('function ' + n + '\\(').test(menu)));
}

// ------------------------------------------------------------ F: the front plugin
{
  const front = read('game/plugins/thornswood-front.js');
  const block = slice(front, '  // >>> esc menu: begin >>>', '  // <<< esc menu: end <<<');
  yes('F1 the menu is one of the overlays, and the cap closes it', /'thornswood-menu\.js'\]/.test(front) && /menu: 'thornswoodMenu'/.test(front));
  yes('F2 the key handler asks the Esc menu first for Escape', /e\.code === ESC && typeof escMenuPress === 'function' && escMenuPress\(e\)/.test(front));
  yes('F3 the Esc block is in the plugin', !!block);
  if (block) {
    const h = { on: {}, blocked: [], js: [], claims: [], said: [], focused: false, claim: false, busy: '' };
    const sp = {
      on: (n, f) => { (h.on[n] = h.on[n] || []).push(f); },
      setMenuOpenKeyBlocked: (ev, code, on) => h.blocked.push([ev, code, on]),
      browser: { isFocused: () => h.focused }
    };
    const T = { ready: true, js: (s) => h.js.push(s), claimFocus: (who, on) => h.claims.push(who + ':' + on) };
    let now = 1000;
    const fn = new Function('sp', 'T', 'guard', 'say', 'log', 'ESC', 'KEYBOARD_MENUS', 'anyClaim', 'busyMenuOpenNow', 'Date', 'manualFocusSince',
      block + '\nreturn escMenuPress;');
    const press = fn(sp, T, (n, f) => f, (x) => h.said.push(x), () => {}, 1, ['Journal Menu'], () => h.claim, () => h.busy,
      { now: () => now }, 0);
    const msg = (w) => h.on.browserMessage.forEach((f) => f({ arguments: ['thornswood-front', w] }));
    const tick = () => h.on.update.forEach((f) => f());
    const lastBlock = () => h.blocked.length ? h.blocked[h.blocked.length - 1] : null;
    tick();
    yes('F4 with no menu, Escape is the game\'s: not blocked, and the menu is not opened',
      lastBlock() && lastBlock()[2] === false && press({ code: 1, userEventName: 'Pause' }) === false && h.js.length === 0);
    msg('menu:ready'); msg('menu:has 1'); tick();
    yes('F5 once the menu has a tab, the game\'s menu opener does not see Escape as Pause',
      lastBlock()[0] === 'Pause' && lastBlock()[1] === 1 && lastBlock()[2] === true);
    yes('F6 and Escape opens the menu', press({ code: 1, userEventName: 'Pause' }) === true && /thornswoodMenu\.open\(\)/.test(h.js[0]));
    msg('menu:opened');
    yes('F7 the open menu holds the keyboard', h.claims.indexOf('menu:true') >= 0);
    msg('menu:closed'); msg('menu:escape'); tick();
    yes('F8 closed with Escape, the next Escape is let through to Skyrim\'s menu', lastBlock()[2] === false &&
      press({ code: 1, userEventName: 'Pause' }) === false && h.js.length === 1);
    tick();
    yes('F9 and only that one: the one after opens the menu again', lastBlock()[2] === true && press({ code: 1, userEventName: 'Pause' }) === true);
    msg('menu:skyrim'); now += 6000; tick();
    yes('F10 a pass not used in five seconds runs out', lastBlock()[2] === true);
    h.claim = true;
    yes('F11 not while a panel of ours holds the keyboard', press({ code: 1, userEventName: 'Pause' }) === false);
    h.claim = false; h.busy = 'InventoryMenu';
    yes('F12 not while one of the game\'s menus is up', press({ code: 1, userEventName: 'Pause' }) === false);
    h.busy = '';
    msg('menu:has 0'); tick();
    yes('F13 a menu with no tab left lets Escape go back to the game', lastBlock()[2] === false && press({ code: 1, userEventName: 'Pause' }) === false);
    msg('menu:has 1'); msg('bridge is up'); tick();
    yes('F14 a page that reloads lets Escape go until the menu is back', lastBlock()[2] === false);
  }
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
