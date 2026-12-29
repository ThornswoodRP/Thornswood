// test-8108-dungeon-quests.js
//
// #8108. Patrick's dungeon design, 6 Dec 2026: tier 3 is the first tier with
// quest lines (short ones, like fetching something) and tier 4 has bigger
// storied ones, some needing a key, a clue or an earlier quest to get in;
// the quests come from the Merchant's Guild traders, and no new kind of NPC.
//
// A. The dungeon quests block from game/gamemode.js, in a box with the real
//    tier table and the guild's two Bleak Falls Barrow jobs:
//    - each job is bound to its tier's copy of the sanctum;
//    - opening that end chest while holding the job marks it done, once, and
//      says so; without the job, or in another tier's room, nothing;
//    - the tier 4 door refuses until the account finished the tier 3 job,
//      and says who to ask; tier 3 and other places never refuse;
//    - a job whose room the tier table lacks is not bound.
// B. Where it is asked: the dungeon loot block at an end chest whose boss is
//    down, before its rest; the dungeon entry block's Enter, before the party
//    count; and it loads after the custom quests block whose jobs it reads.
// C. The jobs are the guild's: the Whiterun Enchanter's, from the roster.
//    test-1621-quest-state.js runs them through the custom quests block.
// D. The words.
// E. The Golden Claw (Patrick 10 and 13 Dec 2026): the warrior's kill work is
//    bound to the halls above the sanctum at every tier, and slainIn names it
//    for a body lying in any of them and nothing else; it is the Whiterun
//    Smith's, once per character, and no guild row sells the claw.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');
const REPO_DIR = path.join(__dirname, '..', '..');
function read(p) { return fs.readFileSync(path.join(REPO_DIR, p), 'utf8').replace(/\r/g, ''); }

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function slice(src, start, end) {
  const a = src.indexOf(start);
  const b = a < 0 ? -1 : src.indexOf(end, a);
  return (a >= 0 && b > a) ? src.slice(a, b + end.length) : null;
}

const gm = read('game/gamemode.js');
const BLOCK = slice(gm, '// ==== thornswood dungeon quests ====', '// ==== end thornswood dungeon quests ====');
yes('the dungeon quests block is in the built gamemode', !!BLOCK);
if (!BLOCK) { done(); return; }

const SOURCE = read('game/gamemode/custom-quests.ts');
// The guild's two jobs as the custom quests block holds them.
function jobsOf(src) {
  const a = src.indexOf("{id:'q-bleak-falls-carving'"), b = src.indexOf('\n  ];', a);
  return a < 0 || b < 0 ? [] : new Function('return [' + src.slice(a, b) + '];')();
}
const ALL = jobsOf(SOURCE);
const LONE = ALL.filter(j => /^q-stolen-dead-/.test(j.id));
const JOBS = ALL.filter(j => !j.claw && j.delve.place === 'Bleak Falls Barrow');
const WATCH = ALL.filter(j => j.delve.place === 'White River Watch');
const CLAWS = ALL.filter(j => !!j.claw);
yes('the custom quests block holds the two barrow jobs, each a lesson with a delve',
  JOBS.length === 2 && JOBS.every(j => j.kind === 'lesson' && j.delve && j.delve.place === 'Bleak Falls Barrow'));
yes('and the one Golden Claw row, once per character',
  CLAWS.length === 1 && CLAWS.every(j => j.kind === 'lesson' && j.perCharacter === true && j.claw === '39647:Skyrim.esm'));
const TIERS = JSON.parse(read('game/data/dungeon-tiers.json'));

const A = 0xff000001, B = 0xff000002;
function box(jobs) {
  const props = {}, said = [], logs = [];
  const open = {}, finished = {};
  const mp = standInEngine({
    makeProperty() { },
    get(id, key) { const v = (props[id] || {})[key]; return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); },
    set(id, key, v) { (props[id] = props[id] || {})[key] = JSON.parse(JSON.stringify(v)); }
  });
  const g = {
    __thornswoodDungeonLoot: { TIER_PLACES: TIERS.places },
    __thornswoodQuests: {
      delves() { return JSON.parse(JSON.stringify(jobs)); },
      holdsOpen(who, id) { return !!open[who + ':' + id]; },
      lessonComplete(who, id) { return !!finished[id]; }
    }
  };
  new Function('globalThis', 'mp', 'say', 'console', BLOCK)(g, mp, (id, line) => said.push({ id, line }), { log: l => logs.push(String(l)) });
  return { g, props, said, logs, open, finished, Q: g.__thornswoodDungeonQuests };
}

{
  const Q = box(LONE).Q, rows = Q.rows();
  const place = j => TIERS.places.find(p => p.name === j.delve.place);
  yes('the three jobs for one person are each bound to the end chest\'s room of a tier 3 made for one person, one after the other',
    LONE.length === 3 && LONE.every((j, i) => j.delve.tier === 3 && place(j).solo.join() === '3' && Q.bound(j.id) &&
      rows[j.id].room === place(j).copies[3].cells[place(j).cells[0]].toLowerCase() && (j.delve.after || '') === (i ? LONE[i - 1].id : '')));
  yes('and their doors ask for no earlier work: that is tier 4\'s', LONE.every(j => Q.doorRefusal(B, j.delve.place, 3) === ''));
  const cook = JSON.parse(read('game/data/merchant-roster.json')).merchants.find(m => m.reference === '1a66e:Skyrim.esm');
  yes('they are the Whiterun Cook\'s', cook.role === 'Cook' && cook.hold === 'Whiterun' && LONE.every(j => j.merchantRef === cook.reference && j.role === 'Cook'));
}
{
  // #9578: the designer's rewards for White River Watch at tier 3.
  const j = WATCH[0], place = TIERS.places.find(p => p.name === 'White River Watch');
  yes('and the one White River Watch row: tier 3, 40 to 70 gold, a weapon, a piece of armor, and more for the ledger',
    WATCH.length === 1 && j.delve.tier === 3 && j.gold === 40 && j.goldTo === 70 && j.draws.length === 2 &&
    j.draws[0].every(r => /^(Steel|Orcish) /.test(r[1])) && j.bonus.gold > 0);
  const w = box(WATCH), T = place.copies['3'].cells['151f9:Skyrim.esm'];
  yes('it is bound to the tier 3 copy, and its end chest does the work', w.Q.bound(j.id) && (w.open[A + ':' + j.id] = true) &&
    w.Q.endChest(A, T).join() === j.id && w.Q.done(A, j.id));
}

// ===================================================================== A
{
  const w = box(JOBS);
  const Q = w.Q;
  const rows = Q.rows();
  const bfb = TIERS.places.find(p => p.name === 'Bleak Falls Barrow');
  const T3 = bfb.copies[3].cells['371dd:Skyrim.esm'], T4 = bfb.copies[4].cells['371dd:Skyrim.esm'];
  yes('A: the tier 3 job is bound to the tier 3 copy of the sanctum', rows['q-bleak-falls-carving'] && rows['q-bleak-falls-carving'].room === T3.toLowerCase());
  yes('A: the tier 4 job to the tier 4 copy, after the tier 3 job',
    rows['q-bleak-falls-deep'] && rows['q-bleak-falls-deep'].room === T4.toLowerCase() && rows['q-bleak-falls-deep'].after === 'q-bleak-falls-carving');
  yes('A: both are bound', Q.bound('q-bleak-falls-carving') && Q.bound('q-bleak-falls-deep') && !Q.bound('q-other'));

  yes('A: an end chest opened without the job marks nothing', Q.endChest(A, T3).length === 0 && !Q.done(A, 'q-bleak-falls-carving'));
  w.open[A + ':q-bleak-falls-carving'] = true;
  yes('A: in another tier\'s room it marks nothing', Q.endChest(A, T4).length === 0 && Q.endChest(A, '371dd:Skyrim.esm').length === 0);
  const marked = Q.endChest(A, T3.toUpperCase());
  yes('A: opened while holding the job, it is done', marked.join() === 'q-bleak-falls-carving' && Q.done(A, 'q-bleak-falls-carving'));
  yes('A: and the character is told to go back to the trader',
    w.said.length === 1 && w.said[0].id === A && /The carving in the sanctum/.test(w.said[0].line) && /Return to the trader/.test(w.said[0].line));
  yes('A: a second opening says nothing more', Q.endChest(A, T3).length === 0 && w.said.length === 1);
  yes('A: it is this character\'s, not another\'s', !Q.done(B, 'q-bleak-falls-carving'));

  const shut = Q.doorRefusal(B, 'Bleak Falls Barrow', 4);
  yes('A: the tier 4 door refuses before the tier 3 job is finished, and names it', /tier 4/.test(shut) && /The carving in the sanctum/.test(shut));
  yes('A: tier 3 there, and other places, never refuse',
    Q.doorRefusal(B, 'Bleak Falls Barrow', 3) === '' && Q.doorRefusal(B, "Geirmund's Hall", 3) === '');
  w.finished['q-bleak-falls-carving'] = true;
  yes('A: once the account has finished it, the tier 4 door lets them in', Q.doorRefusal(B, 'Bleak Falls Barrow', 4) === '');
}
{
  const bad = JSON.parse(JSON.stringify(JOBS));
  bad[0].delve.tier = 4;
  bad[0].delve.place = 'Redbelly Mine';
  const w = box(bad);
  yes('A: a job whose tier room the table lacks is not bound, and the log says so',
    !w.Q.bound(bad[0].id) && w.logs.some(l => /is not offered/.test(l)));
}

// ===================================================================== B
{
  const LOOT = read('game/gamemode/dungeon-loot.ts');
  const at = LOOT.indexOf('questsHere.endChest(actorId, cell)');
  yes('B: the dungeon loot block marks the work at an end chest whose boss is down',
    at > 0 && /if \(boss && !chest\.standing && !chest\.event\) \{/.test(LOOT.slice(at - 400, at)) &&
    /standing: boss && tier >= 2 && bossStanding\(cell\)/.test(LOOT));
  const spent = LOOT.indexOf("if (chest.state === 'left')");
  yes('B: before the chest says it is empty, so one somebody already emptied still counts', at > 0 && at < spent);
  const ENTRY = read('game/gamemode/dungeon-entry.ts');
  const ask = ENTRY.indexOf('quests.doorRefusal(id, way.place.name, pickedTier)');
  yes('B: Enter asks the door of each person before the party count and before going in',
    ask > 0 && ask < ENTRY.indexOf('var need = ask && !shutOut ? needOf(') && ask < ENTRY.indexOf('done = enter(id);'));
  yes('B: the block loads after the custom quests block it reads',
    gm.indexOf('// ==== thornswood dungeon quests ====') > gm.indexOf('// ==== end thornswood custom quests ===='));
}

// ===================================================================== C
{
  const roster = JSON.parse(read('game/data/merchant-roster.json')).merchants;
  const trader = roster.find(m => m.reference === '1a672:Skyrim.esm');
  yes('C: both jobs are the Whiterun Enchanter\'s, a guild trader on the roster',
    !!trader && trader.role === 'Enchanter' && trader.hold === 'Whiterun' &&
    JOBS.every(j => j.merchantRef === trader.reference && j.role === trader.role));
  yes('C: the merchant panel words what the server answers', /'delve-progress':/.test(read('game/merchant-trading.js')) &&
    /'delve-before':/.test(read('game/merchant-trading.js')) && /if \(quest\.delve && !quest\.canReturn\) \{ return quest\.count > \(quest\.kills \|\| 0\) \? \(quest\.kills \|\| 0\) \+ ' of ' \+ quest\.count : 'On the way'; \}/.test(read('game/ui/thornswood-merchant.js')));
}

// ===================================================================== D
{
  const EM = String.fromCharCode(0x2014);
  const BANNED = new RegExp('pla' + 'yer', 'i');
  const words = [read('game/gamemode/dungeon-quests.ts'), JSON.stringify(ALL),
    slice(read('docs/systems/quests.md'), '## Dungeon work', '## Who may take one')];
  yes('D: no em dash and never the banned word', words.every(t => !!t && t.indexOf(EM) < 0 && !BANNED.test(t)));
}

// ===================================================================== E
{
  const w = box(ALL.filter(j => !!j.delve));
  const Q = w.Q, rows = Q.rows();
  const bfb = TIERS.places.find(p => p.name === 'Bleak Falls Barrow');
  const halls = ['371de:Skyrim.esm'].concat([2, 3, 4].map(t => bfb.copies[t].cells['371de:Skyrim.esm'])).map(c => c.toLowerCase());
  const claw = rows['q-bleak-falls-claw'];
  yes('E: the warrior\'s claw work is bound to the halls above the sanctum and each tier copy of them',
    !!claw && claw.kills === 3 && claw.rooms.join() === halls.join() && Q.bound('q-bleak-falls-claw'));
  const body = 0xff0000aa;
  w.props[body] = { worldOrCellDesc: bfb.copies[3].cells['371de:Skyrim.esm'] };
  yes('E: a body in a tier copy of the halls names the work', Q.slainIn(body).join() === 'q-bleak-falls-claw');
  w.props[body] = { worldOrCellDesc: '371dd:Skyrim.esm' };
  yes('E: a body in the sanctum, or anywhere else, names nothing', Q.slainIn(body).length === 0);
  yes('E: the claw work marks nothing at an end chest', Q.endChest(A, '371de:Skyrim.esm').length === 0);
  const plain = box(JOBS);
  w.props[body] = { worldOrCellDesc: '371de:Skyrim.esm' };
  yes('E: with no kill work, a death reads nothing', plain.Q.slainIn(body).length === 0);
  yes('E: no guild row sells the claw: a trader sells one only once a person sold it one',
    ALL.every(j => !('cost' in j)) && !/\bcost:/.test(SOURCE.slice(SOURCE.indexOf("{id:'q-bleak-falls-carving'"), SOURCE.indexOf('SCENE=SCENE.concat(lessons)'))));
  const earn = CLAWS.find(j => j.id === 'q-bleak-falls-claw');
  yes('E: the warrior\'s work asks a Novice Warrior', !!earn && earn.gate.profession === 'warrior' && earn.gate.rank === 'novice');
  const roster = JSON.parse(read('game/data/merchant-roster.json')).merchants;
  const smith = roster.find(m => m.reference === '1a67c:Skyrim.esm');
  yes('E: it is the Whiterun Smith\'s, a guild trader on the roster',
    !!smith && smith.role === 'Smith' && smith.hold === 'Whiterun' &&
    CLAWS.every(j => j.merchantRef === smith.reference && j.role === smith.role));
  const TRADE = read('game/merchant-trading.js');
  yes('E: the merchant panel words the claw answers',
    /'delve-kills':/.test(TRADE) && /'claw-had':/.test(TRADE));
  const HOOK = read('game/gamemode/event-handlers.ts');
  yes('E: the custom quests block hears every NPC a person kills', /questKill\.noteKill\(killerId, actorId\)/.test(HOOK));
}

done();
