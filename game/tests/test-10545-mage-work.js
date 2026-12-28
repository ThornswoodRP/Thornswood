// test-10545-mage-work.js
//
// The traders' work only a mage can do (#10545). Patrick, 27 December 2026:
// three jobs for each school at each rank, in the words of the list he said
// yes to, one limit a day for all of them, and none asks for armour.
//
// This proves:
//   1. the list is 60 jobs, three for each school at each rank, each from a
//      trader who stands in the world, and a job nobody could do stops the
//      build (scripts/dev/MageWorkSources.js);
//   2. each kind of step is done by the thing it names and by nothing else,
//      and a job pays its gold and the price of what was written for it;
//   3. the limit a day, the rest of a day and the off switch;
//   4. what the engine says is told to those steps (mage-work.ts);
//   5. no delivery is for a mage any more: the helmets and cloaks are gone.
//
// Read only.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const ROOT = path.join(__dirname, '..', '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r/g, '');
const json = rel => JSON.parse(read(rel));
let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }
const gm = read('game/gamemode.js');
const part = name => gm.split('// ==== thornswood ' + name + ' ====')[1].split('// ==== end thornswood ' + name + ' ====')[0];
const JOBS = json('game/gamemode-tables/MAGE_WORK.json'), PRICES = json('game/gamemode-tables/COMMISSION_REWARD_PRICES.json').items;
const SCHOOLS = ['destruction', 'restoration', 'alteration', 'conjuration', 'illusion'], RANKS = ['novice', 'advanced', 'expert', 'master'];

// ------------------------------------------------------------ 1. the list --
yes('1 there are 60 jobs, three for each school at each rank', JOBS.length === 60 &&
  SCHOOLS.every(s => RANKS.every(r => JOBS.filter(q => q.gate.profession === 'mage' && q.gate.school === s && q.gate.rank === r).length === 3)));
yes('1 each has its own id and name', new Set(JOBS.map(q => q.id)).size === 60 && new Set(JOBS.map(q => q.name)).size === 60);
yes('1 they pay 15, 35, 60 and 100, and come back after a day',
  JOBS.every(q => q.gold === [15, 35, 60, 100][RANKS.indexOf(q.gate.rank)] && q.hours === 24 && !q.items.length));
const traders = json('game/data/merchant-traders.json').byRef;
yes('1 each is given by the trader it names', JOBS.every(q => traders[q.giver] && traders[q.giver].role + ', ' + traders[q.giver].locationName === q.giverName));
yes('1 a cast is always at a place the job sent them to', JOBS.every(q => q.steps.every((s, i) => s.do !== 'cast' || q.steps.slice(0, i).some(x => x.do === 'go'))));
yes('1 what is written is brought back, and is the last step', JOBS.every(q => q.steps.every((s, i) => s.do !== 'write' || q.steps[i + 1].written && i + 2 === q.steps.length)));
yes('1 no job asks for armour: the only goods are what the mage wrote', JOBS.every(q => q.steps.every(s => s.do !== 'bring' || s.written)));
yes('1 the names and texts fit the trader\'s panel', JOBS.every(q => q.name.length <= 60 && q.text.length <= 600));

const { mageWork } = require('../../scripts/dev/MageWorkSources.js');
const listed = json('game/data/mage-work.json');
const box = { JSON, Object, Array, String, Number, Math, Date, isFinite, parseInt, Buffer, console: { log() {} },
  table: n => n === 'SPELL_IDS' ? json('game/gamemode-tables/SPELL_IDS.json') : {}, mp: standInEngine({ makeProperty() {}, get() {}, set() {} }) };
box.globalThis = box;
vm.createContext(box);
vm.runInContext(part('progression'), box);
const P = box.__thornswoodProgression;
const good = { item: 'a1:Skyrim.esm', name: 'x' }, all = [];
SCHOOLS.forEach(school => RANKS.forEach(rank => P.TABLE.spells[school][rank].forEach(spell => all.push(Object.assign({ school, rank, spell }, good)))));
const src = { traders, spells: P.TABLE.spells, lost: Array.from(P.LOST), tomes: all, scrolls: all };
function stops(change) {
  const next = JSON.parse(JSON.stringify(listed)), job = next.jobs[0];
  change(job, next);
  try { mageWork(next, src); return ''; } catch (e) { return e.message; }
}
yes('1 the list as it stands builds', stops(() => {}) === '');
yes('1 a trader nobody is stops the build', /nobody is/.test(stops(j => { j.trader = 'Baker, Whiterun'; })));
yes('1 so does a spell above the job\'s rank', /cannot know Fireball/.test(stops(j => { j.steps[0].spells = ['Fireball']; })));
yes('1 and one of another school', /cannot know Healing/.test(stops(j => { j.steps[0].spells = ['Healing']; })));
yes('1 and a lost spell', /is a lost spell/.test(stops((j, n) => { n.jobs.filter(x => x.id === 'm-destruction-master-3')[0].steps = [{ do: 'cast', at: 'college-ice', spells: ['Black Winter'], count: 1 }]; })));
yes('1 and a place that is not listed', /no place/.test(stops(j => { j.steps[0].at = 'moon'; })));
yes('1 and a creature the world has no word for', /no creature/.test(stops(j => { j.steps = [{ do: 'kill', creature: 'cow', count: 1, with: 'school' }]; })));

// ------------------------------------------------- 2. doing one, step by step --
const GOLD = 'f:Skyrim.esm', HOUR = 3600000;
const world = { Buffer, JSON, Object, Array, Number, Math, Error, String };
world.globalThis = world;
vm.createContext(world);
vm.runInContext(part('written quests'), world);
const refs = {}, forms = {}, said = [], where = {};
Object.keys(traders).forEach((ref, i) => { refs[i + 1] = ref; });
const idAt = ref => Number(Object.keys(refs).filter(k => refs[k] === ref)[0]);
let now = 1e12, off = {}, kin = {}, gate = () => ({ ok: true });
const form = a => forms[a] || (forms[a] = { rec: null, pack: {} });
const PRICE = {};
PRICES.forEach(p => { PRICE[p.item] = p.gold; });
const quests = world.__thornswoodWrittenQuestsCreate.quests({
  book: { get: () => null, all: () => [], live: () => false, waits: () => false }, work: JOBS, off: id => !!off[id], worth: item => PRICE[item] || 0,
  log() {}, goldDesc: GOLD, now: () => now, load: a => form(a).rec, identity: a => 'who' + a,
  commit(a, expected, next, changes) {
    const pack = Object.assign({}, form(a).pack);
    for (const c of changes) { pack[c.item] = (pack[c.item] || 0) + c.count; if (pack[c.item] < 0) { return { ok: false }; } }
    forms[a] = { rec: JSON.parse(JSON.stringify(next)), pack };
    return { ok: true };
  },
  ready: () => true, kin: a => kin[a] || [], eligible: (a, g) => gate(a, g), closed: () => false, leaveSeconds: () => 3600,
  descOf: id => refs[id] || '', isTrader: d => !!traders[d], same: (a, b) => a === b, goods: (a, item) => form(a).pack[item] || 0,
  at: a => where[a] || null, outdoors: cell => cell !== '2c778:Skyrim.esm', nameOfCell: () => '',
  locationOf: () => null, mark: (a, at) => ({ cell: at.cell, position: at.position, map: null }), say: (a, line) => said.push(line), changed() {}
});
const job = id => JOBS.filter(q => q.id === id)[0];
const open = (a, id) => (form(a).rec.open[id]);
const row = (a, id) => quests.describe(a, idAt(job(id).giver)).filter(r => r.id === id)[0];
const take = (a, id) => quests.act(a, 'take', id, idAt(job(id).giver));
const give = (a, id) => quests.act(a, 'return', id, idAt(job(id).giver));
const goTo = (a, step) => { where[a] = { cell: step.cell, pos: step.pos }; quests.tick(a); };
const flames = { do: 'cast', spell: 'Flames', school: 'destruction', rank: 'novice' };

const forge = 'm-destruction-novice-1';
yes('2 the trader offers it with what it pays', row(1, forge).canTake && row(1, forge).gold === 15 && row(1, forge).does === 'magic' && !row(1, forge).gives);
gate = () => ({ ok: false, why: 'rank' });
yes('2 somebody who is no mage of that school and rank cannot take it', row(1, forge).state === 'locked' && !take(1, forge).ok);
gate = () => ({ ok: true });
yes('2 a mage takes it', take(1, forge).ok);
quests.did(1, flames);
yes('2 a cast before being there counts for nothing', open(1, forge).step === 0);
goTo(1, job(forge).steps[0]);
quests.did(1, { do: 'cast', spell: 'Sparks', school: 'destruction', rank: 'novice' });
yes('2 nor does another spell', open(1, forge).step === 1 && open(1, forge).have === 0);
quests.did(1, flames);
where[1] = { cell: job(forge).steps[0].cell, pos: [0, 0, 0] };
quests.did(1, flames);
yes('2 nor a cast after walking away', open(1, forge).have === 1 && /Cast Flames at the forge in Whiterun \(1 of 5\)\./.test(said[said.length - 1]));
goTo(1, job(forge).steps[0]);
for (let i = 0; i < 4; i++) { quests.did(1, flames); }
yes('2 the fifth pays its gold and closes it', form(1).pack[GOLD] === 15 && !open(1, forge) && row(1, forge).state === 'cooldown');

const survey = 'm-alteration-novice-1', candle = { do: 'cast', spell: 'Candlelight', school: 'alteration', rank: 'novice' };
take(1, survey);
goTo(1, job(survey).steps[0]); quests.did(1, candle);
quests.did(1, candle);
yes('2 the second watchtower asks for its own cast', open(1, survey).step === 2);
goTo(1, job(survey).steps[2]); quests.did(1, candle);
yes('2 and then the survey is done', form(1).pack[GOLD] === 30);

const anyMaster = 'm-destruction-master-3';
take(2, anyMaster); goTo(2, job(anyMaster).steps[0]);
quests.did(2, { do: 'cast', spell: 'Fireball', school: 'destruction', rank: 'advanced' });
quests.did(2, { do: 'cast', spell: 'Blizzard', school: 'destruction', rank: 'master' });
yes('2 "any Master spell" takes a Master spell of the school only', open(2, anyMaster).have === 1);

const tome = 'm-destruction-expert-3', TOME = PRICES.filter(p => p.gold === 60 && /^Spell Tome: /.test(p.name))[0].item;
yes('2 a job for a tome says it pays what the tome is worth', row(3, tome).gives === 'what the Expert Destruction tome is worth');
take(3, tome);
form(3).pack[TOME] = 1;
yes('2 a tome from somewhere else is no use', open(3, tome).step === 0 && !give(3, tome).ok);
quests.did(3, { do: 'write', what: 'tome', item: TOME, count: 1, spell: 'x', school: 'destruction', rank: 'advanced' });
yes('2 nor one of another rank', open(3, tome).step === 0);
quests.did(3, { do: 'write', what: 'tome', item: TOME, count: 1, spell: 'x', school: 'destruction', rank: 'expert' });
yes('2 writing one is the first step', open(3, tome).step === 1 && row(3, tome).canReturn);
yes('2 and bringing it takes the tome and pays 60 and its price, 60', give(3, tome).ok && form(3).pack[GOLD] === 120 && form(3).pack[TOME] === 0);

const scrolls = 'm-destruction-advanced-3', FIRE = '96598:Skyrim.esm', ICE = '96599:Skyrim.esm';
take(4, scrolls);
quests.did(4, { do: 'write', what: 'scroll', item: FIRE, count: 1, spell: 'Firebolt', school: 'destruction', rank: 'advanced' });
yes('2 one scroll of the two asked for is half of it', open(4, scrolls).step === 0 && open(4, scrolls).have === 1);
quests.did(4, { do: 'write', what: 'scroll', item: ICE, count: 3, spell: 'Ice Spike', school: 'destruction', rank: 'advanced' });
form(4).pack[FIRE] = 1; form(4).pack[ICE] = 3;
yes('2 only as many as were asked for are taken, and the rest are kept', give(4, scrolls).ok && form(4).pack[FIRE] === 0 && form(4).pack[ICE] === 2 && form(4).pack[GOLD] === 35 + 2 * 15);

const nest = 'm-destruction-novice-3', wolves = 'm-conjuration-novice-1';
take(5, nest); take(5, wolves);
quests.did(5, { do: 'kill', creatures: ['skeever'], called: false, school: '' });
quests.did(5, { do: 'kill', creatures: ['wolf'], called: false, school: 'destruction' });
yes('2 a skeever killed with a sword and a wolf the mage killed count for nothing', open(5, nest).have === 0 && open(5, wolves).have === 0);
quests.did(5, { do: 'kill', creatures: ['skeever'], called: false, school: 'destruction' });
quests.did(5, { do: 'kill', creatures: ['wolf'], called: true, school: '' });
yes('2 a skeever by Destruction does, and a wolf by a creature they called', open(5, nest).have === 1 && open(5, wolves).have === 1);
quests.killed([5], { name: 'Skeever', family: 'skeever', at: null });
yes('2 the staff quests\' own count of a kill leaves these alone', open(5, nest).have === 1);

const heal = 'm-restoration-advanced-1';
take(6, heal);
quests.did(6, { do: 'heal', who: 41 }); quests.did(6, { do: 'heal', who: 41 }); quests.did(6, { do: 'heal', who: 42 });
yes('2 the same person counts once a day', open(6, heal).have === 2);
now += 25 * HOUR;
quests.did(6, { do: 'heal', who: 41 });
yes('2 and again the day after', !open(6, heal) && form(6).pack[GOLD] === 35);

const wager = 'm-illusion-advanced-3', other = job(wager).steps[2].who;
take(7, wager); goTo(7, job(wager).steps[0]);
quests.did(7, { do: 'cast', spell: 'Invisibility', school: 'illusion', rank: 'advanced' });
quests.press(7, idAt(job(wager).giver));
yes('2 the wager is not over with the one who made it', open(7, wager).step === 2);
quests.press(7, idAt(other));
yes('2 but with the Smith in Dawnstar', !open(7, wager) && form(7).pack[GOLD] === 35);

// ------------------------------------------------- 3. a day's worth of work --
now += 100 * HOUR;
const masters = JOBS.filter(q => q.gate.rank === 'master'), experts = JOBS.filter(q => q.gate.rank === 'expert');
take(8, masters[0].id);
yes('3 a Master job, 100 gold, leaves 50 of the day\'s 150', !row(8, masters[1].id).canTake && take(8, masters[1].id).why === 'allowance' && take(8, experts[0].id).why === 'allowance');
yes('3 so an Advanced one, 35, still fits, and then no other', take(8, 'm-illusion-advanced-1').ok && take(8, 'm-illusion-advanced-2').why === 'allowance' && take(8, forge).ok);
kin = { 9: [8] };
yes('3 the limit is the person\'s, on every character of theirs', take(9, 'm-illusion-advanced-2').why === 'allowance');
quests.act(8, 'abandon', masters[0].id, idAt(masters[0].giver));
yes('3 a job that was left gives its gold back to the day, and rests before it is offered again', take(8, experts[0].id).ok && row(8, masters[0].id).left);
now += 24 * HOUR;
off[forge] = true;
yes('3 staff can turn one off: nobody new is offered it, and whoever holds it keeps it', !row(1, forge) && take(1, forge).why === 'retired' && !!open(8, forge));
off = {};
yes('3 a day later there is a day\'s work again', row(1, forge).canTake);

// ------------------------------------------- 4. what the engine tells them --
const told = [], people = { 100: 1, 101: 2 }, health = { 101: 0.5 };
const RACE = { 7: 'WolfRace', 8: 'NordRaceVampire', 9: 'NordRace', 10: 'FalmerFrozenVampRace', 11: 'DraugrRace', 12: 'WolfRace' }, NAME = { 9: 'Bandit Outlaw' };
const DESC = { 500: P.spellDesc('Firebolt'), 501: P.spellDesc('Heal Other'), 502: '12eb7:Skyrim.esm', 503: FIRE, 504: TOME };
const engine = { JSON, Object, Array, String, Number, Math, Map, RegExp, console: { log() {} },
  WARRIOR_KILL: new Function(gm.slice(gm.indexOf('const WARRIOR_KILL = {'), gm.indexOf('\n};\n', gm.indexOf('const WARRIOR_KILL = {')) + 4) + 'return WARRIOR_KILL;')(),
  raceEdidOf: id => RACE[id] || '', idOf: d => Number(Object.keys(DESC).filter(k => DESC[k] === d)[0]) || Number(d) || 0, table: () => JOBS,
  mp: standInEngine({ get: (id, key) => key === 'profileId' ? people[id] || 0 : key === 'percentages' ? { health: health[id] } : null, getDescFromId: id => DESC[id] || '' }),
  __thornswoodProgression: P,
  __thornswoodTomes: { record: { lookup: () => null }, tomeSpell: id => id === 504 ? { name: 'Incinerate', school: 'destruction', rank: 'expert' } : null },
  __thornswoodScrolls: { scrollOf: id => id === 503 ? { spell: 'Firebolt', school: 'destruction', rank: 'advanced' } : null },
  __thornswoodSummons: { isSummon: id => id === 12, casterOf: id => id === 60 ? 100 : 0 },
  __thornswoodHurt: { spellRank: s => s.desc === DESC[501] ? { name: 'Heal Other' } : null },
  __thornswoodWrittenQuests: { did: (a, w) => told.push([a, w]), victim: id => ({ name: NAME[id] || '' }) } };
engine.globalThis = engine;
vm.createContext(engine);
vm.runInContext(part('mage work'), engine);
const M = engine.__thornswoodMageWork, last = () => JSON.stringify(told[told.length - 1]);
M.cast(100, 500);
yes('4 a cast is told with its spell, school and rank', last() === JSON.stringify([100, { do: 'cast', spell: 'Firebolt', school: 'destruction', rank: 'advanced' }]));
M.cast(100, 503);
yes('4 and a scroll\'s with the spell it holds', JSON.parse(last())[1].spell === 'Firebolt');
let before = told.length;
M.cast(9, 500); M.cast(100, 502);
yes('4 an NPC\'s cast and a sword are neither', told.length === before);
M.wrote(100, 503, 3);
yes('4 a writing of scrolls is told with how many', last() === JSON.stringify([100, { do: 'write', what: 'scroll', item: FIRE, count: 3, spell: 'Firebolt', school: 'destruction', rank: 'advanced' }]));
M.wrote(100, 504, 1);
yes('4 and a tome', JSON.parse(last())[1].what === 'tome' && JSON.parse(last())[1].rank === 'expert');
before = told.length; M.wrote(100, 502, 1);
yes('4 a sword somebody made is no writing', told.length === before);
const from = id => ({ desc: String(id) }), by = id => ({ desc: DESC[id] });
M.hit(7, from(100), by(502)); M.hit(7, from(100), by(500)); M.slain(100, 7);
yes('4 a kill is told with the school of its last blow', last() === JSON.stringify([100, { do: 'kill', creatures: ['wolf'], called: false, school: 'destruction' }]));
M.hit(7, from(100), by(500)); M.hit(7, from(100), by(502)); M.slain(100, 7);
yes('4 a sword that finishes it makes it no spell\'s', JSON.parse(last())[1].school === '');
M.slain(100, 7);
yes('4 and a blow is never used twice', JSON.parse(last())[1].school === '');
M.hit(8, from(60), by(502)); M.slain(60, 8);
yes('4 a kill by a creature somebody called is theirs, and a vampire is undead', last() === JSON.stringify([100, { do: 'kill', creatures: ['undead'], called: true, school: '' }]));
yes('4 draugr are undead, a bandit is told by name, and a frozen falmer is neither',
  M.creaturesOf('DraugrRace', '').join() === 'undead' && M.creaturesOf('NordRace', 'Bandit Outlaw').join() === 'bandit' && !M.creaturesOf(RACE[10], 'Falmer').length);
before = told.length; M.slain(100, 12);
yes('4 a creature a spell made is nobody\'s kill', told.length === before);
M.hit(101, from(100), by(501));
yes('4 a healing spell on somebody hurt is told once with who they are', last() === JSON.stringify([100, { do: 'heal', who: 2 }]) && told.length === before + 1);
health[101] = 1; M.hit(101, from(100), by(501)); M.healed(100, 100);
yes('4 not on somebody whole, and not on themselves', told.length === before + 1);
const every = new Set(JOBS.flatMap(q => q.steps).filter(s => s.do === 'kill').map(s => s.creature));
yes('4 every creature a job names is one it can tell', Array.from(every).every(c => M.CREATURES.indexOf(c) >= 0));
yes('4 the engine\'s events reach it', ['work.cast(casterId, Number(spell) || 0)', 'work.hit(targetId, aggressor, source)', 'mageWork.slain(killerId, actorId)',
  'work.wrote(actorId, Number(base) || 0, Number(made) || 0)'].every(call => gm.indexOf(call) >= 0));

// ------------------------------------------- 5. the helmets and the cloaks --
yes('5 no delivery is for a mage', json('game/gamemode-tables/MERCHANT_COMMISSION_ROWS.json').every(r => r.gate.profession !== 'mage'));
yes('5 every tome and scroll a job takes has a price, by its rank', PRICES.filter(p => /^Spell Tome: /.test(p.name)).every(p => [15, 30, 60, 120].indexOf(p.gold) >= 0) &&
  PRICES.filter(p => /^Scroll of /.test(p.name)).every(p => [15, 30, 60].indexOf(p.gold) >= 0) && PRICES.some(p => /^Scroll of /.test(p.name)));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
