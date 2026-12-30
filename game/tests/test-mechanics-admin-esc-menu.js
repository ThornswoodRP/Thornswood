'use strict';
/*
  test-mechanics-admin-esc-menu.js

  The Esc menu: the Server Mechanics package's admin panels, adapted onto
  Thornswood (Patrick, 14 Dec 2026: "A new Esc menu, as in the package",
  replacing the K panel's Office page; Gamemasters get the gameplay, rest
  and fishing panels, Admins the recipe and damage panels). What it holds to:

    R  roles. Admin is level 2, staff (the Gamemaster tier) level 3, anybody
       else or anybody the chat block does not prove has no level; an unknown
       permission is refused whoever asks; each person sees only their tabs.
    S  the settings. The XP and Rest tabs carry the progression and needs
       tables' own numbers; a save is checked (range, whole numbers, known
       keys, the session and revision it was drawn from), written whole to
       private/gameplay-settings.json and laid over the tables at once; a
       refused save changes nothing; a file that does not read is kept and
       turns saving off; a saved file is laid over the tables at the next load.
    X  the XP multiplier divides the work a rank needs, by class or
       profession, a half and a school counting as theirs, and the rest
       multiplier scales what a piece of work costs.
    W  the wiring: /menustaff is a staff word routed to this block, the part
       is in the build order, and the staff log has a sentence for a save.
    M  the menu page: the Office tab is the old Office page's cards, the
       settings tabs draw and send a save line, the later tabs say what they
       wait for, Escape closes it and asks for Skyrim's menu next.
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
const standInEngine = require('../../tests/stand-in-engine');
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
// The spots' own numbers, as fishing.ts holds them.
const FISHING_TUNING = /^const FISHING_TUNING = (\{[\s\S]*?^\});$/m.exec(gm)[1];
function rig(files, journalSettings, fishingSettings, menuTimers) {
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
  box.__thornswoodHurt = { HURT:{bleed:{open:2}}, EXPOSED:{food:{raw:.4}}, DISEASE:{food:{lasts:30}}, MEAL_GUARD:{cooked:{mult:.5,min:20}} };
  if(fishingSettings){
    box.__thornswoodFishingRules={cooldownMs:{novice:600000,advanced:1800000,expert:3600000,master:14400000},yieldByStep:[[1,1],[1,2],[1,3],[2,4]]};
    box.__thornswoodFishingTuning=vm.runInNewContext('('+FISHING_TUNING+')');
    box.__thornswoodHangingGameRules=JSON.parse(JSON.stringify(box.__thornswoodFishingRules));
    box.__thornswoodMiningRules={depositSize:20,renew:{'iron ore':15}};
    box.__thornswoodWoodcuttingRules={perSplit:2};
  }
  if (journalSettings) box.__thornswoodSocial.SOCIAL = {mostJournals:12,mostPages:60,pageChars:4000};
  const fakeFs = {
    readFileSync: (f) => { if (!(f in files)) { const e = new Error('no file'); e.code = 'ENOENT'; throw e; } return files[f]; },
    mkdirSync: () => {}
  };
  box.require = (name) => name === 'fs' ? fakeFs : require(name);
  box.mp = standInEngine({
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
  });
  box.setInterval = () => 0; box.clearInterval = () => {};
  box.guard = (n, f) => f; box.notify = () => {}; box.say = () => {}; box.log = () => {};
  box.WORLDSPACES = new Set(['cell:X.esm']);
  // The tables read out of the load order are not in git (#5191); these blocks read none this harness needs.
  box.table = () => ({});
  vm.createContext(box);
  vm.runInContext(PROG, box);
  vm.runInContext(NEEDS, box);
  if (menuTimers) {
    let next = 0;
    box.setInterval = (tick, ms) => {
      const handle = next++;
      menuTimers.set(handle, { tick, ms });
      return handle;
    };
    box.clearInterval = handle => menuTimers.delete(handle);
  }
  vm.runInContext(MENU, box);
  return { box, files, told, records, props, M: box.__thornswoodServerMenu, P: box.__thornswoodProgression, N: box.__thornswoodNeeds,
           view: (pid) => props[ACTOR[pid] + ':thornswoodMenu'] };
}

// Reload in the same process. A timer that only returns early still owns
// its callback and the menu it closed over (#9718).
{
  const timers = new Map();
  const { box } = rig({}, false, false, timers);
  const first = timers.get(0);
  const other = box.setInterval(() => {}, 10000);
  for (let i = 0; i < 10; ++i) vm.runInContext(MENU, box);
  yes('ten menu reloads leave one permission timer and keep unrelated timers',
    timers.size === 2 && timers.has(other) && !timers.has(0));
  const current = Array.from(timers.values()).pop();
  const get = box.mp.get;
  let reads = 0;
  box.mp.get = (actor, key) => {
    if (actor === 0 && key === 'onlinePlayers') reads++;
    return get(actor, key);
  };
  if (first) first.tick();
  yes('a tick already waiting for the old menu does nothing', first && reads === 0);
  if (current) current.tick();
  yes('the new menu still checks permissions every ten seconds', current && current.ms === 10000 && reads === 1);
}

{
  const r=rig(), P=r.P, M=r.M;
  const before=P.creationPoints(P.fresh());
  yes('Skill tree rules visible only to authorized admin',M.viewFor(ADMIN).tabs.some(t=>t.key==='treeRules')&&!M.viewFor(STAFF).tabs.some(t=>t.key==='treeRules'));
  M.command(['save','treeRules',M.state.session,'0','treeCreationPoints=8','treePointsPerRank=2','treePointsAtMaster=3','unlock.locks.cost=4','unlock.ride.enabled=1','treeFirstPaidChange=9','skillCap=6','effect.vitality.health=12'],ADMIN,ACTOR[ADMIN],'Admin');
  const fresh=P.creationPoints(P.fresh());
  yes('creation grant and unlock cost affect real future purchases without rewriting historical grants',fresh.points===8&&P.pointOrigins(before).creation===5&&P.pointOrigins(fresh).creation===8&&P.buyUnlock(fresh,'locks').state.points===4);
  yes('staff cannot activate unsupported mount capability',!P.buyUnlock(fresh,'ride').ok);
  yes('point effects, cap and paid change costs update actual gameplay tables',P.treeApplies({tree:{vitality:2}}).health===24&&P.TABLE.limits.skillCap===6&&P.changeCost({choiceChanges:{class:1}},'class')===9);
  M.command(['save','treeRules',M.state.session,'1','unlock.locks.enabled=0'],ADMIN,ACTOR[ADMIN],'Admin');
  yes('pausing purchases refuses new unlocks',!P.buyUnlock(fresh,'locks').ok);
  const reload=rig(r.files);
  yes('skill tuning survives reload and retains previous revision',reload.P.TUNING.treeCreationPoints===8&&reload.P.UNLOCKS.locks.staffDisabled&&reload.M.state.revision===2);
  reload.M.command(['reset','treeRules',reload.M.state.session,'2'],ADMIN,ACTOR[ADMIN],'Admin');
  yes('tree reset restores defaults without deleting held grants',reload.P.TUNING.treeCreationPoints===5&&reload.P.UNLOCKS.locks.cost===2&&P.pointOrigins(fresh).creation===8);
}
const fishingRig=rig({},false,true), fishMenu=fishingRig.M;
yes('staff Fishing tab exposes the actual live resource tuning',fishMenu.tabsFor(STAFF).some(t=>t.key==='fishing'&&t.ready)&&
  fishMenu.viewFor(STAFF).pages.fishing.fields.length===21&&!fishMenu.tabsFor(NOBODY).some(t=>t.key==='fishing'));
fishMenu.command(['save','fishing',fishMenu.state.session,'0','renew.novice=90','yield.novice.max=3'],
  STAFF,ACTOR[STAFF],'Name2');
yes('fishing rules change the actual world cooldown and ordinary catch',fishingRig.box.__thornswoodFishingRules.cooldownMs.novice===90000&&fishingRig.box.__thornswoodFishingRules.yieldByStep[0][1]===3);
fishMenu.command(['save','fishing',fishMenu.state.session,'1','yield.novice.min=4'],STAFF,ACTOR[STAFF],'Name2');
yes('minimum catch cannot exceed the currently saved maximum',fishMenu.state.revision===1&&fishingRig.box.__thornswoodFishingRules.yieldByStep[0][0]===1);
const fishReload=rig(fishingRig.files,false,true);
{
  const spots = rig({}, false, true), own = JSON.stringify(spots.box.__thornswoodFishingTuning);
  const say = (rev, ...pairs) => spots.M.command(['save', 'fishing', spots.M.state.session, String(rev)].concat(pairs), STAFF, ACTOR[STAFF], 'Name2');
  const T = () => spots.box.__thornswoodFishingTuning;
  yes('opening the page leaves the spots on their own numbers', own === JSON.stringify(vm.runInNewContext('(' + FISHING_TUNING + ')')));
  say(0, 'spot.catches=8', 'spot.renew=30', 'rare.chance=12', 'rare.fine=6', 'double=40', 'bite.min=2', 'bite.max=5');
  yes('a save sets what the next cast reads', T().catches === 8 && T().renewMs === 1800000 && T().rareChance === 12 &&
    T().poleRare[2] === 6 && T().doubleChance === 40 && T().biteMinMs === 2000 && T().biteMaxMs === 5000);
  say(1, 'bite.min=6');
  yes('the shortest wait cannot be longer than the longest', spots.M.state.revision === 1 && T().biteMinMs === 2000);
  yes('the gold fishing makes is not on the page', !spots.M.viewFor(STAFF).pages.fishing.fields.some((f) => /gold|chest/i.test(f.key + f.label)));
  const again = rig(spots.files, false, true);
  yes('the spots keep the saved numbers after a restart', again.box.__thornswoodFishingTuning.catches === 8);
  again.M.command(['reset', 'fishing', again.M.state.session, '1'], STAFF, ACTOR[STAFF], 'Name2');
  yes('and Reset gives them their own back', JSON.stringify(again.box.__thornswoodFishingTuning) === own);
}
yes('fishing rules persist across a server reload',fishReload.box.__thornswoodFishingRules.cooldownMs.novice===90000);
fishReload.M.command(['reset','fishing',fishReload.M.state.session,'1'],STAFF,ACTOR[STAFF],'Name2');
yes('Reset restores the original fishing rules',fishReload.box.__thornswoodFishingRules.cooldownMs.novice===600000);
const craftRig=rig({},false,true), craftMenu=craftRig.M;
yes('work rules expose farming and cooking settings backed by real tables',craftMenu.viewFor(STAFF).pages.craftwork.fields.some(f=>f.key==='farm.yield.novice')&&craftMenu.viewFor(STAFF).pages.craftwork.fields.some(f=>f.key==='cook.novice.burnt'));
craftMenu.command(['save','craftwork',craftMenu.state.session,'0','farm.yield.novice=3','cook.novice.burnt=0.1','mine.deposit=25','wood.split=3','hunt.yield.novice.max=4'],STAFF,ACTOR[STAFF],'Name2');
yes('work rules change actual farm yield and cooking quality',craftRig.P.TUNING.farming.yieldByRank[0]===3&&craftRig.N.NEEDS.cookQuality.odds.novice.burnt===0.1&&craftRig.box.__thornswoodMiningRules.depositSize===25&&craftRig.box.__thornswoodWoodcuttingRules.perSplit===3&&craftRig.box.__thornswoodHangingGameRules.yieldByStep[0][1]===4);
craftMenu.command(['save','craftwork',craftMenu.state.session,'1','cook.novice.fine=1'],STAFF,ACTOR[STAFF],'Name2');
yes('combined cooking probabilities cannot exceed one',craftMenu.state.revision===1);
const journalRig = rig({},true);
const jMenu = journalRig.M;
yes('journal limits appear for authorized staff and are absent for ordinary characters',
    jMenu.tabsFor(STAFF).some(function(t){return t.key==='journals' && t.ready;}) &&
    !jMenu.tabsFor(NOBODY).some(function(t){return t.key==='journals';}));
jMenu.command(['save','journals',jMenu.state.session,'0','journal.count=10','journal.pages=45','journal.characters=3200'],
  STAFF,ACTOR[STAFF],'Name2');
yes('journal limits apply to the actual shared limits and persist',
    journalRig.box.__thornswoodSocial.SOCIAL.mostJournals===10 &&
    journalRig.box.__thornswoodSocial.SOCIAL.pageChars===3200 &&
    JSON.parse(journalRig.files['private/gameplay-settings.json']).journals['journal.pages']===45);
const reloadedJournals = rig(journalRig.files,true);
yes('journal limits survive reload',reloadedJournals.box.__thornswoodSocial.SOCIAL.mostPages===45);
jMenu.command(['save','journals',jMenu.state.session,'1','journal.characters=4001'], STAFF,ACTOR[STAFF],'Name2');
yes('journal limits cannot exceed the validated transport size',journalRig.box.__thornswoodSocial.SOCIAL.pageChars===3200);
const healthRig=rig();
healthRig.box.__thornswoodIsCouncil=p=>p===ADMIN;
healthRig.box.__thornswoodHealthSample={at:1234,cpu:5,rssMB:400,loop:{p50:4,p99:9,worst:40}};
healthRig.box.mp.getUserByActor=()=>1;
healthRig.box.mp.getConnectionStats=()=>({lastPingMs:42,packetLoss:.03});
yes('Council-only server health sends real measurements and safe per-character transport',healthRig.M.viewFor(ADMIN).health.sample.cpu===5 && healthRig.M.viewFor(ADMIN).health.connections[0].ping===42 && !healthRig.M.viewFor(STAFF).health && !healthRig.M.viewFor(UNPROVEN).health);
healthRig.box.__thornswoodIsCouncil=()=>false;
yes('revoked Council cannot receive new health samples',!healthRig.M.viewFor(ADMIN).health&&!healthRig.M.viewFor(ADMIN).tabs.some(t=>t.key==='server-health'));

const liveNeeds=rig();
const liveView=liveNeeds.M.viewFor(STAFF).pages.exhaustion.fields;
yes('Needs presents only real editable values, including live drink, water warmth and cloth', ['needs.drain.drink','needs.waterSource.river.thirst','needs.wear.material.fur','needs.place.snow','needs.cost.food.spent.health','needs.disease.food.raw','needs.injury.bleed.open'].every(k=>liveView.some(f=>f.key===k&&f.live===true)));
liveNeeds.M.command(['save','exhaustion',liveNeeds.M.state.session,'0','needs.wear.material.fur=1.2','needs.place.snow=12','needs.drain.drink=40','needs.disease.food.raw=0.2'],STAFF,ACTOR[STAFF],'Name2');
yes('Needs settings update actual live table',liveNeeds.N.NEEDS.wear.material.fur===1.2&&liveNeeds.N.NEEDS.place.snow===12&&liveNeeds.N.NEEDS.drain.drink===40&&liveNeeds.box.__thornswoodHurt.EXPOSED.food.raw===.2);
const restartedNeeds=rig(liveNeeds.files);
yes('Needs settings persist through reload',restartedNeeds.N.NEEDS.wear.material.fur===1.2&&restartedNeeds.N.NEEDS.place.snow===12);
liveNeeds.M.command(['save','exhaustion',liveNeeds.M.state.session,'1','needs.settleMinutes=0'],STAFF,ACTOR[STAFF],'Name2');
yes('Needs settings reject unsafe zero temperature settling time',liveNeeds.M.state.revision===1&&liveNeeds.N.NEEDS.settleMinutes>0);
liveNeeds.M.command(['reset','exhaustion',liveNeeds.M.state.session,'1'],STAFF,ACTOR[STAFF],'Name2');
yes('Reset restores every live Needs value through the same saved revision without a giant command',liveNeeds.N.NEEDS.wear.material.fur===1&&liveNeeds.box.__thornswoodHurt.EXPOSED.food.raw===.4&&liveNeeds.M.state.revision===2);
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
    yes('R4 an unknown permission is refused, even to an admin', !M.allows(ADMIN, 'panel.dungeons') && !M.allows(ADMIN, 'toString'));
    yes('R5 nobody else gets any tab', M.tabsFor(NOBODY).length === 0 && M.tabsFor(UNPROVEN).length === 0);
    const staffTabs = M.tabsFor(STAFF).map((t) => t.key).join(',');
    const adminTabs = M.tabsFor(ADMIN).map((t) => t.key).join(',');
    yes('R6 staff see XP, Rest and Fishing, admins also the Skill tree (' + staffTabs + ' / ' + adminTabs + ')',
      staffTabs === 'gameplay,exhaustion,fishing' && adminTabs === 'gameplay,exhaustion,fishing,crafting,equipment,spellDamage,treeRules');
    const later = M.TABS.filter((t) => !t.ready).map((t) => t.key).join(',');
    yes('R7 fishing, recipes, weapon damage and spell damage are shown as not ready, saying why',
      later === 'fishing,crafting,equipment,spellDamage' &&
      M.TABS.filter((t) => !t.ready && t.key !== 'fishing').every((t) => /engine update/.test(t.needs)) &&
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
    yes('S2 the Rest tab carries the rest clock, the cost by rank and by class or profession, and every place\'s rest',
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
    yes('S16 the Rest tab lays over NEEDS at once', r.N.NEEDS.drain.rest === 20 && r.N.NEEDS.workBy.smith === 0 && r.N.NEEDS.recover.bed === 90);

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

// ------------------------------------------------------------ W: wiring
{
  const staff = read('game/gamemode/staff.ts');
  const words = read('game/gamemode/chat-commands.ts');
  const order = JSON.parse(read('game/gamemode/order.json')).parts;
  const bot = read('bot/bot_moderation.py');
  yes('W1 /menustaff is a staff word, so the staff block asks for staff, the proven chat and the join pass first',
    /'\/menustaff'[,\]]/.test(staff) && /word === '\/menustaff'[\s\S]{0,300}__thornswoodServerMenu[\s\S]{0,300}menu\.command\(words, pid, actorId, me, cmd\)/.test(staff));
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
  p.run('menu', require('../../tests/fixtures/esc-menu').source());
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
  yes('M4 it opens on the Steward\'s Door page, asks for the view again, and says it is open',
    p.api.isOpen() && p.tabs().join(',') === 'office-door,office-board' && p.sent.indexOf('/pick refresh') >= 0 &&
    p.told.indexOf('thornswood-front menu:opened') >= 0 && p.sent.indexOf('/menustaff view') < 0);
  p.tab('office-board');
  const board = p.doc.querySelectorAll('button').find((n) => n.textContent === 'Move It Here');
  yes('M5 the steward\'s board button is on Notice board', !!board);
  if (board) board.click();
  yes('M6 its first press sends nothing', !p.sent.some((l) => l.indexOf('/board move') === 0));
  const set = p.doc.querySelectorAll('button').find((n) => /^Set It Here/.test(n.textContent));
  if (set) set.click();
  yes('M6 and Set it here sends the server\'s own line', p.sent.indexOf('/board move whiterun 0') >= 0);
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
  yes('M8 staff get XP, Needs and Fishing, in that order, and the view is asked for',
    p.tabs().join(',') === 'gameplay,exhaustion,fishing' && p.sent.indexOf('/menustaff view') >= 0);
  p.tab('gameplay');
  const boxes = p.doc.querySelectorAll('input').filter((n) => n.type === 'number');
  yes('M9 the XP tab draws a named number field for every setting',
    !!view && boxes.length === view.pages.gameplay.fields.length && boxes.every((n) => !!n.getAttribute('aria-label')));
  const miner = boxes.find((n) => /^Miner\b/.test(n.getAttribute('aria-label')));
  miner.value = '1.5';
  if (miner.oninput) miner.oninput();
  p.doc.querySelectorAll('button').find((n) => n.textContent === 'Save').click();
  const line = p.sent.filter((l) => /^\/menustaff save /.test(l)).pop() || '';
  yes('M10 Save sends one line with the tab, the session, the revision and what changed',
    line.indexOf('/menustaff save gameplay ' + view.session + ' ' + view.revision + ' ') === 0 && / xp\.miner=1\.5$/.test(line) && line.split(' ').length === 6);
  if (r) {
    const words = line.split(' ').slice(1);
    r.M.command(words, STAFF, ACTOR[STAFF], 'Name2');
    yes('M11 that line, run on the server, saves the change', r.P.TUNING.xp.miner === 1.5);
  }
  miner.value = '0';
  if (miner.oninput) miner.oninput();
  const sentWas = p.sent.length;
  p.doc.querySelectorAll('button').find((n) => n.textContent === 'Save').click();
  yes('M12 a value out of range is said on the page and nothing is sent', p.sent.length === sentWas);
  p.tab('fishing');
  yes('M13 the Fishing tab says when the server has no fishing rules, with nothing to type',
    /no fishing rules to set/.test(p.doc.querySelector('.body').textContent) &&
    p.doc.querySelectorAll('input').filter((n) => n.type === 'number').length === 0);
}
if (r0) {
  const p = menuPage();
  p.api.setData(r0.box.__thornswoodServerMenu.viewFor(ADMIN));
  p.api.open();
  p.tab('crafting');
  yes('M14 an admin sees Recipes, Weapon damage and Spell damage, each saying it needs the engine update',
    p.tabs().join(',') === 'gameplay,exhaustion,fishing,crafting,equipment,spellDamage,treeRules' &&
    /engine update/.test(p.doc.querySelector('.body').textContent));
}

// ------------------------------------------------------------ K: the K panel
{
  const skills = read('game/ui/thornswood-skills.js');
  yes('K1 the K panel has no Office page left: no section, no drawing, no title',
    !/sections\.push\('office'\)|function drawOffice|section === 'office'|title: 'Office'/.test(skills));
  yes('K2 it hands the view\'s officePage to the menu as it comes', /menu\.setOffice\(mine\.officePage \|\| null\)/.test(skills));
  const menu = require('../../tests/fixtures/esc-menu').source();
  yes('K3 every staff card of the old Office page has its page in the menu',
    ['tools: {world: view}', 'tools: {ships: routesView, carts: ridesView}', 'tools: {company: view}', 'tools: {down: clockView}', "views: {'office-door': page}", "views: {'office-board': page}"]
      .every((n) => menu.includes(n)) &&
    ['down', 'claims', 'rents', 'progression', 'give', 'boards'].every((n) => menu.includes("K.staffPage('" + n + "',")));
}

// The actual portrait bridge: update-only native calls, identity and focus
// checks, safe release when the page or world no longer owns the portrait.
const portrait=(async()=>{
  const front=read('game/plugins/thornswood-front.js');
  const block=slice(front,'  // >>> character portrait: begin >>>','  // <<< character portrait: end <<<');
  const helpers=front.slice(front.indexOf('  function previewLightRef(light) {'),front.indexOf('  function clearPreviewLight() {'));
  const events={},calls=[],js=[],holes=[],saves=[];
  let settled=false;
  // The lights the portrait stands in: placed switched off, moved, then switched on in an update of their own.
  const lights=[],soon=[],lightLog=[];
  let moveFails=false,slowOn=false;
  const lightRef=n=>({getFormID:()=>100+n.n,moveTo:(who,x,y,z)=>{n.at=[Math.round(x),Math.round(y),z];return moveFails?Promise.reject(Error('no')):Promise.resolve();},
    enableNoWait:()=>{n.on=true;},disableNoWait:()=>{n.on=false;},isDisabled:()=>!n.on||slowOn,delete:()=>{n.gone=true;return Promise.resolve();}});
  const me={getAngleZ:()=>90,getHeight:()=>70,placeAtMe:(base,count,keep,off)=>{const n={n:lights.length,on:!off,gone:false};lights.push(n);return lightRef(n);}};
  const sp={once:(name,fn)=>soon.push(fn),ObjectReference:{from:f=>f},Game:{getPlayer:()=>me,getFormFromFile:(id,file)=>id===0x803&&file==='RaceMenu.esp'?{}:null,getFormEx:id=>lights[id-100]&&!lights[id-100].gone?lightRef(lights[id-100]):null},on:(name,fn)=>(events[name]||(events[name]=[])).push(fn),setCharacterPortraitCamera:(angle,...hole)=>{calls.push(angle);if(hole.length)holes.push(hole);return angle===null?'closed':'live';},saveCharacterPortrait:who=>{saves.push(who);return settled;}};
  let focused=false,busy='',selection=false;
  const kept={};
  const T={ready:true,hasFocus:()=>focused,js:s=>js.push(s)};
  const fn=new Function('sp','T','guard','PROFILE','skillsCreating','choiceUp','busyMenuOpen','globalThis','require','log',helpers+block);
  fn(sp,T,(name,fn)=>fn,41,false,()=>selection,()=>busy,{__thornswoodInWorld:true},()=>({readFileSync:p=>{if(!kept[p])throw Error('none');return Buffer.from(kept[p]);}}),(...a)=>lightLog.push(a));
  const settle=async()=>{await new Promise(ok=>setImmediate(ok));soon.splice(0).forEach(f=>f());};
  const msg=text=>events.browserMessage[0]({arguments:['thornswood-front',text]});
  const tick=()=>events.update[0]();
  msg('menu:portrait open 42 0.16 0.52 0.2 0.45');tick();yes('portrait refuses a different character number',calls.length===0);
  msg('menu:portrait open 41 0.16 0.52 0.2 0.45');tick();yes('portrait waits for its own menu focus',calls.length===0);
  yes('portrait lights nothing before the character shows',lights.length===0);
  focused=true;tick();yes('portrait opens the local camera only in update',calls.length===1&&calls[0]===Math.PI&&js.some(s=>s.includes('41,true')));
  yes('portrait stands the character in the hole of the page',JSON.stringify(holes.at(-1))==='[0.16,0.52,0.2,0.45,1]');
  yes('portrait puts one light before them and one behind, at their own height',JSON.stringify(lights.map(l=>l.at))==='[[60,0,70],[-60,0,70]]'&&lights.every(l=>!l.on));
  tick();yes('portrait keeps no picture before the lights are on',saves.length===0);
  slowOn=true;await settle();tick();yes('nor while the game has yet to switch them on',saves.length===0&&lights.every(l=>l.on));
  slowOn=false;tick();yes('portrait keeps no picture until the engine has them in the hole',saves.length===1);
  settled=true;tick();tick();tick();yes('portrait keeps one picture an opening',saves.length===2&&saves[1]===41);
  yes('portrait sends no picture while none is kept',!js.some(s=>s.includes('setPortraitPicture')));
  msg('menu:portrait turn 41 1.25000');tick();yes('portrait sends actual bounded rotation',calls.at(-1)===1.25);
  msg('menu:portrait turn 41 999');tick();yes('portrait ignores an out of range angle',calls.at(-1)===1.25);
  msg('menu:portrait zoom 41 2.500');tick();yes('portrait comes as close as the wheel asked',holes.at(-1)[4]===2.5);
  msg('menu:portrait zoom 41 9');msg('menu:portrait zoom 42 1.5');tick();yes('and no closer than the face, nor for another character',holes.at(-1)[4]===2.5);
  busy='InventoryMenu';tick();yes('portrait ends and restores when an unrelated game menu opens',calls.at(-1)===null&&js.at(-1).includes('41,false'));
  yes('portrait takes its lights away with it, and made no more than two',lights.length===2&&lights.every(l=>l.gone&&!l.on));
  kept['Data/Platform/thornswood-portrait-41.jpg']='ab';
  busy='';msg('menu:portrait open 41 0.16 0.52 0.2 0.45');yes('portrait opens with the picture kept from the last time',js.at(-1).includes('setPortraitPicture(41,"data:image/jpeg;base64,YWI=")'));tick();events.preLoadGame[0]();tick();yes('portrait restores before dropping the world',calls.at(-1)===null);yes('and leaves the lights of the old world alone',lights.length===4&&!lights[2].gone);await settle();yes('which a late move cannot switch on in the new one',!lights[2].on&&!lights[3].on);
  { const before=calls.length;msg('menu:portrait open 41');msg('menu:portrait open 41 0.16 2 0.2 0.45');tick();yes('portrait wants a hole that is on the screen',calls.length===before); }
  msg('menu:portrait open 41 0.16 0.52 0.2 0.45');tick();msg('bridge is up');tick();yes('portrait releases on browser reload',calls.at(-1)===null);
  moveFails=true;const shots=saves.length;msg('menu:portrait open 41 0.16 0.52 0.2 0.45');tick();await settle();tick();
  yes('portrait still shows and keeps them when a light cannot be placed, and says so',saves.length===shots+1&&lights.slice(-2).every(l=>l.gone)&&lightLog.filter(l=>/could not position a light/.test(l[0])).length===2);
})();

// ------------------------------------------------------------ F: the front plugin
{
  const front = read('game/plugins/thornswood-front.js');
  const block = slice(front, '  // >>> esc menu: begin >>>', '  // <<< esc menu: end <<<');
  yes('F1 the menu is one of the overlays', /const OVERLAYS = \[[^\]]*'thornswood-menu\.js'[^\]]*\]/.test(front));
  yes('F2 the key handler asks the Esc menu first for Escape', /e\.code === ESC && typeof escMenuPress === 'function' && escMenuPress\(e\)/.test(front));
  yes('F3 the Esc block is in the plugin', !!block);
  if (block) {
    const h = { on: {}, blocked: [], js: [], claims: [], said: [], taps: [], focused: false, claim: false, busy: '' };
    const sp = {
      on: (n, f) => { (h.on[n] = h.on[n] || []).push(f); },
      setMenuOpenKeyBlocked: (ev, code, on) => h.blocked.push([ev, code, on]),
      Input: { tapKey: (code) => h.taps.push(code) },
      browser: { isFocused: () => h.focused }
    };
    const T = { ready: true, js: (s) => h.js.push(s), claimFocus: (who, on) => h.claims.push(who + ':' + on) };
    let now = 1000;
    const fn = new Function('sp', 'T', 'guard', 'say', 'log', 'ESC', 'KEYBOARD_MENUS', 'anyClaim', 'busyMenuOpenNow', 'Date', 'manualFocusSince', 'settingsToPage', 'MENU_TAB_KEYS', 'menuAvailableTabs', 'skillsCreating', 'personInFront',
      block + '\nreturn escMenuPress;');
    const press = fn(sp, T, (n, f) => f, (x) => h.said.push(x), () => {}, 1, ['Journal Menu'], () => h.claim, () => h.busy,
      { now: () => now }, 0, () => {}, [], [], false, () => null);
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
    msg('menu:skyrim'); h.claim = true; tick();
    yes('F10 "Skyrim\'s Menu" waits until our menu has let the keyboard go', lastBlock()[2] === false && h.taps.length === 0);
    h.claim = false; tick(); tick();
    yes('F10 then presses Escape once, and that press is the game\'s', h.taps.join() === '1' && press({ code: 1, userEventName: 'Pause' }) === false);
    tick();
    yes('F10 and the next Escape is ours again', lastBlock()[2] === true && h.taps.length === 1);
    msg('menu:skyrim'); h.busy = 'InventoryMenu'; tick(); h.busy = ''; tick();
    yes('F10 nothing is pressed when one of the game\'s menus came up first', h.taps.length === 1);
    now += 6000; tick();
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

process.exitCode = 1; // until the portrait's checks have run to their end
portrait.then(() => {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
});
