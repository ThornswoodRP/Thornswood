'use strict';
/*
  test-scenario-dungeon-loot.js

  Scenario: systems/dungeon-loot.md

  #5198. Dungeon loot, end to end: the WHOLE of game/gamemode.js over the
  stand-in server (tests/stand-in-server.js), every step a message the
  engine sends in the order it sends them. A chest is a container opened
  (onActivate, then the engine opens it); a body is a press on a dead actor;
  a death is onDying and onDeath. What a chest or a body paid is in the
  private ledger, private/dungeon-rewards-ledger.json, as on the live server. The dice
  are held where a roll is checked.

  Bob and Aldis are in a tier 1 cave. The cave has a draugr chest, a barrel
  and a burnt body (an urn by its record's name, and a person). A tier 2
  and a tier 4 place each have their boss chest; a tier 3 place has a
  chest. Whiterun's square has a chest too.

    A  Bob opens the tier 1 chest: its list goes up (#8989) and he takes
       all of it. The gold is inside the tier's span and the goods go into
       his pack, not the chest, and he is told what he took. The ledger
       holds what paid.
    B  It pays once: Aldis opening it gets nothing, and neither does Bob
       again, a day on in the same opening too; each is told when it fills
       again (#8606). Once the cave opens again it pays again.
    C  What does not pay: a barrel, a burnt body, a chest in a city, a chest
       somebody placed, and a chest opened from more than 400 units away.
    D  A tier 3 chest can hold a novice tome and a dungeon exclusive. The
       tier 2 boss chest pays the tier above's gold; the tier 4 boss chest
       pays tier 4, and when neither roll comes up it still holds a tome or
       an exclusive.
    E  Bodies: a camp bandit's pile is rolled at death and taken by the
       first search, said once, and a second search is silence (#5477). A
       draugr whose every roll missed still carries one common supply
       (#6715) and says so once. Standing back up clears it, and the next
       life is a new roll. A person's body is not searched. A draugr out in
       the world, where no table drop applies, carries bone meal, never the
       mixed pile's food (#8604).
    F  A restart: the emptied chest and the searched body are as they were.
    G  Three tier 1 runs (#8103). Cara's first chest in the cave starts a
       run and a second chest there keeps it, hours later too. The next two
       times the cave opens are runs two and three. The fourth pays her
       nothing, says why, and leaves the chest for Aldis, who is paid. A
       tier 1 body is nothing for her too, and stays for Aldis. The door
       panel says how many runs are left. Tier 2 still pays her, and a
       restart does not give a run back.
    Z  No handler threw, no engine call the engine does not have was made,
       and no timer threw.

  The odds behind each row are driven in game/tests/test-dungeon-loot.js; the
  ledger's refusals of damaged state are tests/test-dungeon-reward-safety.js.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-scenario-dungeon-loot.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const w = standIn.world({ name: 'dungeon-loot' });

/* A container base, named as its record's EDID says. */
function cont(desc, edid) {
  w.record(desc, 'CONT', { editorId: edid, fields: [{ type: 'EDID', data: Array.from(Buffer.from(edid + '\0', 'latin1')) }] });
  return desc;
}
const CHEST = cont('20671:Skyrim.esm', 'TreasDraugrChest');
const BARREL = cont('1ab9a:Skyrim.esm', 'BarrelFood01');
const BURNT = cont('35d8e:Skyrim.esm', 'TreasBurntCorpse01');
const BOSS = cont('3ac15:Skyrim.esm', 'TreasDraugrBossChest');

const CAVE = '1382e:Skyrim.esm';           // tier 1
const T2 = '15290:Skyrim.esm';             // tier 2: Duskglow Crevice, whose skeevers have no boss
const T3 = '151fc:Skyrim.esm';             // tier 3
const T4 = '558000:Thornswood-Content.esp'; // tier 4: White Ridge Barrow's
const CITY = '1a26f:Skyrim.esm';
const C1 = w.ref(w.idOf('3a100:Skyrim.esm'), { base: CHEST, cell: CAVE, pos: [0, 0, 0] });
const C1B = w.ref(w.idOf('3a108:Skyrim.esm'), { base: CHEST, cell: CAVE, pos: [0, -80, 0] });
const BAR = w.ref(w.idOf('3a101:Skyrim.esm'), { base: BARREL, cell: CAVE, pos: [60, 0, 0] });
const URN = w.ref(w.idOf('3a102:Skyrim.esm'), { base: BURNT, cell: CAVE, pos: [120, 0, 0] });
const FAR = w.ref(w.idOf('3a103:Skyrim.esm'), { base: CHEST, cell: CAVE, pos: [1000, 0, 0] });
const PLACED = w.ref(0xff200070, { base: CHEST, cell: CAVE, pos: [180, 0, 0] });
const C3 = w.ref(w.idOf('3a104:Skyrim.esm'), { base: CHEST, cell: T3, pos: [0, 0, 0] });
const B3 = w.ref(w.idOf('3a114:Skyrim.esm'), { base: BOSS, cell: T3, pos: [0, 40, 0] });
const B2 = w.ref(w.idOf('3a105:Skyrim.esm'), { base: BOSS, cell: T2, pos: [0, 0, 0] });
const B4 = w.ref(w.idOf('3a106:Skyrim.esm'), { base: BOSS, cell: T4, pos: [0, 0, 0] });
const CC = w.ref(w.idOf('3a107:Skyrim.esm'), { base: CHEST, cell: CITY, pos: [20000, -8000, -3500] });
const PINEWATCH = '1522f:Skyrim.esm';
const CABIN_CUPBOARD = w.ref(w.idOf('7861a:Skyrim.esm'), {
  base: cont('24ca4:Skyrim.esm', 'Cupboard01'), cell: PINEWATCH, pos: [-1993, -446, 384]
});

// A camp bandit (the population catalogue names this one at a bandit camp) and a cave draugr.
const BANDIT_BASE = 'b623b:Skyrim.esm', DRAUGR_BASE = '567c8:Skyrim.esm';
w.record(BANDIT_BASE, 'NPC_');
w.record(DRAUGR_BASE, 'NPC_');
const BANDIT = w.ref(w.idOf('15a56:Skyrim.esm'), { base: BANDIT_BASE, type: 'NPC_', cell: CAVE, pos: [0, 200, 0] });
const DRAUGR = w.ref(w.idOf('1006ac:Skyrim.esm'), { base: DRAUGR_BASE, type: 'NPC_', cell: CAVE, pos: [0, 260, 0] });
const CABIN_BANDIT = w.ref(w.idOf('10de80:Skyrim.esm'), { base: BANDIT_BASE, type: 'NPC_', cell: PINEWATCH, pos: [-1739, -426, 385] });
// A draugr outside every tier room, its race the one Skyrim gives it.
const OUT = '3c:Skyrim.esm';
const OUT_BASE = '4a04e:Skyrim.esm';
w.record(OUT_BASE, 'NPC_', { race: 'd53:Skyrim.esm' });
const OUT_DRAUGR = w.ref(w.idOf('9ff20:Skyrim.esm'), { base: OUT_BASE, type: 'NPC_', cell: OUT, pos: [0, 0, 0] });
[BANDIT, DRAUGR, CABIN_BANDIT, OUT_DRAUGR].forEach(function (n) { Object.assign(w.row(n), { profileId: -1, percentages: { health: 1, magicka: 1, stamina: 1 } }); });

const BOB = w.person(0xff001500, { profileId: 1000, name: 'Bob', cell: CAVE, pos: [40, 0, 0], inventory: { entries: [] } });
const ALDIS = w.person(0xff001501, { profileId: 1001, name: 'Aldis', cell: CAVE, pos: [40, 40, 0], inventory: { entries: [] } });
const CARA = w.person(0xff001502, { profileId: 1002, name: 'Cara', cell: CAVE, pos: [40, -40, 0], inventory: { entries: [] } });
const ALL = [BOB, ALDIS, CARA];
ALL.forEach(function (a) { w.row(a).thornswoodNeeds = { food: 90, drink: 90, rest: 90, temp: 50, at: w.now() }; });

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
// A dungeon rests on its own clock (#9570), which test-9570-dungeon-rest.js
// drives over this same world. This scenario is the loot of active places,
// so after each boot the rest block is stopped, as a reload stops it, and
// reopen() below says a place opened, as that block does.
function stopRest() {
  const rest = w.box().__thornswoodDungeonRest;
  if (rest && rest.shutdown) rest.shutdown();
  return !!(rest && rest.shutdown);
}
yes('P1 the dungeon rest block loaded, and is stopped for this scenario', stopRest());
ALL.forEach(w.arrive);
w.run(30000);

const L = w.box().__thornswoodDungeonLoot;
const GOLD = w.idOf('f:Skyrim.esm');
/* A place opens again, as dungeon-rest.ts says it to the loot. */
function reopen(cell) { return w.box().__thornswoodDungeonLoot.opened({ [cell.toLowerCase()]: true }); }
function packSize(a) { return (w.row(a).inventory.entries || []).reduce(function (n, e) { return n + e.count; }, 0); }
function ledger() {
  const fs = require('fs'), path = require('path');
  const source = fs.readFileSync(w.SRC, 'utf8');
  const ctx = {require};
  require('vm').runInNewContext(source.slice(source.indexOf('// NPC MERCHANT PURSES BEGIN'), source.indexOf('// NPC MERCHANT PURSES END')), ctx);
  return ctx.createPrivateEconomyLedger(fs, path, {privDir:path.join(w.dir,'private'), dataDir:path.join(w.dir,'data')}, 'dungeon-rewards', []).load();
}
/*
  A press, and when the list of what it holds went up (#8989), its Take all,
  which the list's button sends as /loot all.
*/
function listed(ref, a) {
  const seen = (w.row(a).thornswoodLootView || {}).at;
  w.activate(ref, a);
  const v = w.row(a).thornswoodLootView;
  if (v && v.open && v.at !== seen) { w.say(a, '/loot all'); return true; }
  return false;
}
/* Open a container the way a person does: a container whose list did not go up opens in the engine, and a second press closes it. */
function open(ref, a) {
  if (w.row(ref).isOpen) { w.activate(ref, a); }
  const m = w.heard(a).length;
  const before = { gold: w.count(a, GOLD), size: packSize(a) };
  if (!listed(ref, a)) { w.activate(ref, a); }
  return { line: w.heardSince(a, m).join(' | '), gold: w.count(a, GOLD) - before.gold, got: packSize(a) - before.size };
}
/* Search a body: its list, if one went up, and Take all. */
function search(body, a) { listed(body, a); }
function stand(a, cell, pos) { w.moveTo(a, cell, pos); }

// ------------------------------------------------------- A. the first chest --
w.dice(0.5);
const a1 = open(C1, BOB);
yes('A1 Bob opens the tier 1 chest: 4 gold, inside the designer\'s 2 to 5, and two goods into his pack (#8854) (' + a1.line + ')',
    a1.gold === 4 && a1.got > 4 && /^You take 4 gold and .* from the chest\./.test(a1.line));
yes('A1 the chest itself holds nothing', (w.row(C1).inventory.entries || []).length === 0);
const entry = (ledger() || { entries: {} }).entries['3a100:Skyrim.esm'];
yes('A2 the ledger holds what paid: its time, tier, gold and goods (' + JSON.stringify(entry || {}).slice(0, 100) + ')',
    !!entry && entry.tier === 1 && entry.gold === 4 && entry.actor === BOB && entry.items.length > 0);

// ----------------------------------------------------------- B. it pays once --
const b1 = open(C1, ALDIS);
yes('B1 Aldis opening it gets nothing, and is told when it fills again (#8606) (' + b1.line + ')',
    b1.got === 0 && b1.line === 'This chest is empty. It fills again the next time this dungeon opens.');
const b2 = open(C1, BOB);
yes('B1 nor Bob again, told the same (' + b2.line + ')', b2.got === 0 && b2.line === b1.line);
w.run(3 * 60 * 60 * 1000);
yes('B2 three hours on in the same opening it is still empty', open(C1, ALDIS).got === 0);
yes('B2 the cave opens again', reopen(CAVE) === true);
const b3 = open(C1, ALDIS);
yes('B2 and it pays again, to whoever opens it (' + b3.line + ')', b3.gold === 4 && /^You take .* from the chest\./.test(b3.line));

stand(BOB, PINEWATCH, [-1900, -446, 384]);
stand(ALDIS, PINEWATCH, [-1920, -446, 384]);
yes('Pinewatch cupboard gives nothing while the cabin bandit lives', open(CABIN_CUPBOARD, BOB).got === 0);
w.row(CABIN_BANDIT).isDead = true;
const pinewatchReward = open(CABIN_CUPBOARD, BOB);
yes('after the cabin encounter, the cupboard gives five gold and one bread',
    pinewatchReward.gold === 5 && pinewatchReward.got === 6 &&
    /^You take 5 gold and .*bread from the cupboard\./i.test(pinewatchReward.line));
yes('reopening the cupboard cannot give somebody else the same reward',
    open(CABIN_CUPBOARD, ALDIS).got === 0 && !!ledger().entries['7861a:Skyrim.esm']);
stand(BOB, CAVE, [40, 0, 0]);
stand(ALDIS, CAVE, [40, 40, 0]);

// ------------------------------------------------------ C. what does not pay --
yes('C1 a barrel does not pay', open(BAR, BOB).got === 0);
yes('C2 a burnt body, an urn by its record\'s name, does not pay', open(URN, BOB).got === 0);
yes('C3 a chest somebody placed does not pay', open(PLACED, BOB).got === 0);
stand(BOB, CAVE, [1000 - 450, 0, 0]);
yes('C4 a chest opened from 450 units away does not pay', open(FAR, BOB).got === 0 && !ledger().entries['3a103:Skyrim.esm']);
stand(BOB, CITY, [20040, -8000, -3500]);
yes('C5 a chest in a city does not pay', open(CC, BOB).got === 0);

// ------------------------------------------------- D. tomes, exclusives, bosses --
w.dice(0.01);
stand(BOB, T3, [40, 0, 0]);
const d1 = open(C3, BOB);
yes('D1 an ordinary tier 3 chest holds no tome or exclusive on rolls that would hit both (#8613) (' + d1.line + ')',
    d1.gold === 5 && !/Spell Tome: |Ancient Nord/.test(d1.line));
const d1end = open(B3, BOB);
yes('D1 the tier 3 end chest on the same rolls holds both (' + d1end.line + ')',
    d1end.gold === 20 && /Spell Tome: /.test(d1end.line) && /Ancient Nord/.test(d1end.line));
const novice = L.tomesFor(3).filter(function (x) { return x.rank === 'novice' || !x.rank; }).map(function (x) { return x.name; });
yes('D1 and the tome is a novice one', novice.some(function (n) { return d1end.line.indexOf(n) >= 0; }));
w.dice(0.99);
stand(BOB, T2, [40, 0, 0]);
const d2 = open(B2, BOB);
yes('D2 the tier 2 end chest pays its own end pile (#8854): 20 gold, the top of 10 to 20, and a piece of gear (' + d2.line + ')',
    d2.gold === 20 && /(iron|hide|fur|hunting bow)/i.test(d2.line));
yes('D2 and holds a tome or an exclusive for certain, though neither roll came up', /Spell Tome: |Ancient Nord|Black Soul Gem/.test(d2.line));
stand(BOB, T4, [40, 0, 0]);
const d3 = open(B4, BOB);
yes('D3 the tier 4 end chest pays its own end pile: 100 gold, the top of 50 to 100, and a sure tome or burial piece (' + d3.line + ')', d3.gold === 100 && /Spell Tome: |Ancient Nord|Black Soul Gem/.test(d3.line));
yes('D3 and the log says each end chest rolled its own tier',
    w.logged(/\[dungeon\] tier 2 rolled 20 gold/).length === 1 && w.logged(/\[dungeon\] tier 4 rolled 100 gold/).length === 1 &&
    w.logged(/boss chest paid tier/).length === 0);
w.dice(null);

// --------------------------------------------------------------- E. bodies --
stand(BOB, CAVE, [40, 200, 0]);
stand(ALDIS, CAVE, [40, 240, 0]);
w.dice(0.01);
w.die(BANDIT, BOB, null);
w.dice(0.99);
w.die(DRAUGR, BOB, null);
w.dice(null);
const bandit = ledger().entries['15a56:Skyrim.esm'], draugr = ledger().entries['1006ac:Skyrim.esm'];
yes('E1 each pile is rolled at the death and kept on that life (' + JSON.stringify([bandit, draugr]).slice(0, 160) + ')',
    !!bandit && bandit.kind === 'body' && bandit.camp === true && bandit.taken === false && bandit.gold >= 1 &&
    !!draugr && draugr.kind === 'body' && draugr.camp === false && draugr.gold === 0 && draugr.items.length === 1);
let m = w.heard(BOB).length;
let gold = w.count(BOB, GOLD);
search(BANDIT, BOB);
yes('E2 Bob\'s search of the camp bandit takes the pile (' + w.heardSince(BOB, m).join(' | ') + ')',
    w.count(BOB, GOLD) - gold === bandit.gold && w.heardSince(BOB, m).length === 1 && /^You take \d gold, .* off the body\.$/.test(w.heardSince(BOB, m)[0]));
m = w.heard(ALDIS).length;
search(BANDIT, ALDIS);
yes('E2 and Aldis\'s, after him, is silence', w.heardSince(ALDIS, m).length === 0 && ledger().entries['15a56:Skyrim.esm'].taken === true);
m = w.heard(BOB).length;
search(DRAUGR, BOB);
yes('E3 a draugr whose every roll missed still carries one common supply (#6715), said once in their chat (#5477) (' + w.heardSince(BOB, m).join(' | ') + ')',
    w.heardSince(BOB, m).length === 1 && /^You take .+ off the body\.$/.test(w.heardSince(BOB, m)[0]));
m = w.heard(BOB).length;
search(DRAUGR, BOB);
yes('E3 and a second search is silence', w.heardSince(BOB, m).length === 0);
w.respawn(DRAUGR);
yes('E4 standing back up clears it', !ledger().entries['1006ac:Skyrim.esm']);
w.dice(0.01);
w.die(DRAUGR, BOB, null);
w.dice(null);
yes('E4 and the next life is a new roll', ledger().entries['1006ac:Skyrim.esm'].gold === 1);
w.die(ALDIS, 0, null);
m = w.heard(BOB).length;
gold = w.count(BOB, GOLD);
search(ALDIS, BOB);
yes('E5 a person\'s body is not searched', w.heardSince(BOB, m).length === 0 && w.count(BOB, GOLD) === gold && !ledger().entries[w.descOf(ALDIS)]);
w.respawn(ALDIS);

stand(BOB, OUT, [40, 0, 0]);
w.dice(0.99);
w.die(OUT_DRAUGR, BOB, null);
w.dice(null);
m = w.heard(BOB).length;
search(OUT_DRAUGR, BOB);
yes('E6 a draugr outside a dungeon whose every roll missed carries bone meal, not the mixed pile\'s food (#8604) (' + w.heardSince(BOB, m).join(' | ') + ')',
    /^You take .*bone meal off the body\.$/.test(w.heardSince(BOB, m).join(' | ')));

// ------------------------------------------------------------- F. restart --
stand(BOB, CAVE, [40, 0, 0]);
w.run(5 * 60 * 1000);
reopen(CAVE);
yes('F0 the tier 1 chest was opened again before the restart', open(C1, BOB).gold > 0);
const kept = JSON.stringify(ledger());
const r = w.restart();
yes('F1 the server restarts', r.loaded);
stopRest();
ALL.forEach(w.arrive);
w.run(30000);
yes('F1 the ledger is as it was', JSON.stringify(ledger()) === kept);
yes('F2 the chest is still empty', open(C1, BOB).got === 0);
m = w.heard(ALDIS).length;
search(BANDIT, ALDIS);
yes('F3 the searched bandit is still searched', w.heardSince(ALDIS, m).length === 0);

// ------------------------------------------------- G. three tier 1 runs --
const E8103 = w.box().__thornswoodDungeonEntry;
const runsOf = function (a) { const r = ledger().entries['runs:' + (a >>> 0).toString(16)]; return r ? r.runs : []; };
stand(CARA, CAVE, [40, -40, 0]);
yes('G0 the door leaves chest contents and timing private', !('chests' in E8103.view(CAVE, CARA, '')));
yes('G0 the door gives a new character three runs', E8103.view(CAVE, CARA, '').runsLeft === 3);
reopen(CAVE);
w.dice(0.5);
const g1 = open(C1, CARA);
w.run(2 * 60 * 60 * 1000);
const g1b = open(C1B, CARA);
yes('G1 her first cave chest pays and starts a run, and a second chest there two hours later keeps it (' + JSON.stringify(runsOf(CARA)) + ')',
    g1.gold === 4 && g1b.gold === 4 && runsOf(CARA).length === 1 && runsOf(CARA)[0].over === false);
yes('G1 the door shows two runs left without a chest timer', E8103.view(CAVE, CARA, '').runsLeft === 2 && !E8103.view(CAVE, CARA, '').note);
const g1c = open(C1, CARA);
yes('G1 the first chest does not pay her twice (' + g1c.line + ')', g1c.got === 0 && runsOf(CARA).length === 1);
reopen(CAVE);
yes('G2 the run is over as the cave opens again', runsOf(CARA)[0].over === true);
const g2 = open(C1, CARA);
reopen(CAVE);
const g3 = open(C1, CARA);
yes('G2 the next two times the cave opens are runs two and three', g2.gold === 4 && g3.gold === 4 && runsOf(CARA).length === 3);
reopen(CAVE);
const g4 = open(C1, CARA);
yes('G3 the fourth pays her nothing and says why (' + g4.line + ')',
    g4.got === 0 && /used your three tier 1 runs/.test(g4.line) && runsOf(CARA).length === 3);
yes('G3 and the chest is left as it was', !ledger().entries['3a100:Skyrim.esm']);
stand(ALDIS, CAVE, [40, 40, 0]);
const g5 = open(C1, ALDIS);
yes('G4 Aldis, who has runs left, is paid by it', g5.gold === 4);
yes('G5 the count reaches zero and a higher tier alone has no counter',
    E8103.view(CAVE, CARA, '').runsLeft === 0 && E8103.view(T2, CARA, '').runsLeft === null);
w.respawn(DRAUGR);
w.moveTo(DRAUGR, CAVE, [0, 260, 0]);
w.dice(0.01);
w.die(DRAUGR, BOB, null);
w.dice(null);
stand(CARA, CAVE, [40, 220, 0]);
m = w.heard(CARA).length;
gold = w.count(CARA, GOLD);
search(DRAUGR, CARA);
yes('G6 a tier 1 body is nothing for her too (' + w.heardSince(CARA, m).join(' | ') + ')',
    w.count(CARA, GOLD) === gold && /used your three tier 1 runs/.test(w.heardSince(CARA, m).join(' ')) &&
    ledger().entries['1006ac:Skyrim.esm'].taken === false);
gold = w.count(ALDIS, GOLD);
stand(ALDIS, CAVE, [40, 240, 0]);
search(DRAUGR, ALDIS);
yes('G6 and stays for Aldis, who has runs left', w.count(ALDIS, GOLD) - gold === 1 && ledger().entries['1006ac:Skyrim.esm'].taken === true);
w.dice(0.99);
stand(CARA, T2, [40, 0, 0]);
reopen(T2);
const g7 = open(B2, CARA);
yes('G7 a tier 2 chest still pays her (' + g7.line + ')', g7.gold === 20);
w.dice(null);
w.restart();
stopRest();
ALL.forEach(w.arrive);
w.run(30000);
stand(CARA, CAVE, [40, -40, 0]);
reopen(CAVE);
yes('G8 a restart does not give a run back', open(C1B, CARA).got === 0 && runsOf(CARA).length === 3);

// ------------------------------------------------------------- Z. clean --
yes('Z no handler threw and nothing the engine would refuse was done (' + w.faults.slice(0, 3).join(' | ') + ')', w.faults.length === 0);
yes('Z no timer threw (' + w.threw.slice(0, 2).join(' | ') + ')', w.threw.length === 0);
yes('Z the gamemode logged no handler error (' + w.logged(/\] on[A-Z][A-Za-z]+ threw/).slice(0, 2).join(' | ') + ')',
    w.logged(/\] on[A-Z][A-Za-z]+ threw/).length === 0);
// Managed runs share one durable exact run identity and count once per entrant.
const newLoot=w.box().__thornswoodDungeonLoot, usedBefore=newLoot.runsRemaining(ALDIS);
yes('managed Tier 1 entry reserves one run',usedBefore>0&&newLoot.reserveManaged([ALDIS],CAVE,'managed-test-run')&&newLoot.runsRemaining(ALDIS)===usedBefore-1);
yes('same managed run reentry never consumes another run',newLoot.reserveManaged([ALDIS],CAVE,'managed-test-run')&&newLoot.runsRemaining(ALDIS)===usedBefore-1);
yes('same managed run across cells never consumes another run',newLoot.reserveManaged([ALDIS],T2,'managed-test-run')&&newLoot.runsRemaining(ALDIS)===usedBefore-1);
yes('spent Tier 1 character cannot join a new managed run',!newLoot.canEnterManaged(CARA,CAVE,'managed-test-run'));
t.done(w);
