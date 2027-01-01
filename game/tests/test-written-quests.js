// test-written-quests.js
//
// The quests staff write in the game (game/gamemode/written-quests.ts): the
// book they are kept in, the seven kinds of step, and what taking, doing,
// finishing and leaving one does to somebody's pack and record. The block is
// the built gamemode's own; the world around it is pretend.
//
// Read only.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const gm = fs.readFileSync(path.join(__dirname, '..', 'gamemode.js'), 'utf8').replace(/\r/g, '');
const block = gm.split('// ==== thornswood written quests ====')[1].split('// ==== end thornswood written quests ====')[0];
let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }

const box = { Buffer, JSON, Object, Array, Number, Math, Error, String };
box.globalThis = box;
vm.createContext(box);
vm.runInContext(block, box);
const make = box.__thornswoodWrittenQuestsCreate, parts = box.__thornswoodWrittenQuestsParts;

const TAILOR = '1a66d:Skyrim.esm', SMITH = '1a672:Skyrim.esm', GUARD = 'a1b2:Skyrim.esm', PLACED = 'a10';
const LEATHER = 'db5d2:Skyrim.esm', POTION = '39be5:Skyrim.esm', GOLD = 'f:Skyrim.esm';
const FIELD = '1a26f:Skyrim.esm', CAVE = '15203:Skyrim.esm';
const WORTH = { [LEATHER]: 10, [POTION]: 400 };
const HOUR = 3600000;

let disk = null, diskFails = false, now = 1e9, closed = false, leave = 0, mode = 'ok';
const forms = {}, said = [], held = [], where = {}, refs = { 1: TAILOR, 2: SMITH, 3: GUARD, 4: PLACED };
function form(a) { return forms[a] || (forms[a] = { rec: null, pack: {} }); }
function bookOf() {
  return make.book({ log() {}, read: () => disk, write: t => { if (diskFails) { throw Error('disk'); } disk = t; }, value: d => WORTH[d] });
}
let book = bookOf(), eligible = () => ({ ok: true }), kin = {};
function boot() {
  return make.quests({
    book, log() {}, goldDesc: GOLD, now: () => now, load: a => form(a).rec, identity: a => 'who' + a,
    commit(actor, expected, next, changes, admission) {
      if (admission && admission() !== true || mode === 'refused') { return { ok: false }; }
      const f = form(actor);
      if (JSON.stringify(f.rec) !== JSON.stringify(expected)) { return { ok: false }; }
      const pack = Object.assign({}, f.pack);
      for (const c of changes) { pack[c.item] = (pack[c.item] || 0) + c.count; if (pack[c.item] < 0) { return { ok: false }; } }
      forms[actor] = { rec: JSON.parse(JSON.stringify(next)), pack };
      return { ok: true };
    },
    ready: () => true, kin: a => kin[a] || [], eligible: (a, gate) => eligible(a, gate), closed: () => closed, leaveSeconds: () => leave,
    descOf: id => refs[id] || '', isTrader: d => d === TAILOR || d === SMITH, same: (a, b) => a === b, goods: (a, item) => form(a).pack[item] || 0,
    at: a => where[a] || null, outdoors: cell => cell === FIELD, nameOfCell: cell => cell === CAVE ? 'Redoran\'s Retreat' : '',
    locationOf: d => d === GUARD ? { cell: FIELD, position: [9, 9, 9] } : null,
    mark: (a, at) => ({ cell: at.cell, position: at.position, map: null }), say: (a, line) => said.push([a, line]), changed: (a, open) => held.push([a, Object.keys(open)])
  });
}
let quests = boot();

function draft(more) {
  return Object.assign({ id: '', rev: 0, name: 'A clear road for cloth', text: 'Kill the bandits.', giver: TAILOR, giverName: 'Tailor, Whiterun', gate: { open: true }, who: 'Anybody',
    steps: [{ do: 'go', name: 'Redoran\'s Retreat', cell: CAVE, pos: [0, 0, 0], mark: true }, { do: 'kill', name: 'Any Bandit', match: { any: 'Bandit', family: 'person' }, count: 2, here: true, mark: true },
      { do: 'talk', who: TAILOR, name: 'the Tailor, Whiterun', mark: true }], gold: 15, items: [], hours: 6, map: true, compass: true, on: true }, more);
}
function lastTo(a) { const mine = said.filter(s => s[0] === a); return mine.length ? mine[mine.length - 1][1] : ''; }
function row(a, id, ref) { return quests.describe(a, ref || 1).filter(r => r.id === id)[0]; }
const bandit = { name: 'Bandit Outlaw', family: 'person', at: { cell: CAVE, pos: [1, 1, 1] } };

// ------------------------------------------------------------- the book --
const wrong = (more, want) => { const r = book.save(draft(more), false, false); return !r.ok && r.why.indexOf(want) >= 0; };
yes('a quest needs a name', wrong({ name: ' ' }, 'name'));
yes('a quest needs a step', wrong({ steps: [] }, '1 to 12 steps'));
yes('a kill step names a creature from the list', wrong({ steps: [{ do: 'kill', name: 'x', count: 1, match: {} }] }, 'creature'));
yes('a kill at a place needs that place before it', wrong({ steps: [{ do: 'kill', name: 'Wolf', count: 1, match: { name: 'Wolf' }, here: true }] }, 'Go to'));
yes('a wait is at most 7 days', wrong({ steps: [{ do: 'wait', minutes: 10081 }] }, '7 days'));
yes('gold is a whole number', wrong({ gold: -1 }, 'gold') && wrong({ gold: 1.5 }, 'gold'));
yes('nothing wrong was written', disk === null);
let one = book.save(draft(), false, false);
yes('a quest is saved with a number of its own', one.ok && one.quest.id === 'w-1' && one.quest.rev === 1 && JSON.parse(disk).quests['w-1'].name === 'A clear road for cloth');
yes('one worth 1,000 gold or less is live at once', !one.waits && book.live(one.quest));
yes('a save over somebody else\'s change is refused', (() => { const r = book.save(draft({ id: 'w-1', rev: 9 }), false, false); return !r.ok && /Somebody else/.test(r.why); })());
diskFails = true;
const lost = book.save(draft({ id: 'w-1', rev: 1, name: 'Lost' }), false, false);
diskFails = false;
yes('a save the disk refuses changes nothing', !lost.ok && book.get('w-1').name === 'A clear road for cloth');

const big = book.save(draft({ name: 'A rich job', gold: 600, items: [{ item: POTION, name: 'Potion', count: 1 }, { item: LEATHER, name: 'Leather', count: 1 }] }), false, false);
yes('a reward worth over 1,000 in gold and items waits for the Council', big.ok && big.waits && !book.live(big.quest) && book.worth(big.quest) === 1010);
yes('nobody is offered it while it waits', !row(10, big.quest.id));
book.yes(big.quest.id, 1);
yes('the Council\'s yes makes it live', book.live(book.get(big.quest.id)) && row(10, big.quest.id).canTake);
let same = book.save(draft({ id: big.quest.id, rev: 2, name: 'A rich job, renamed', gold: 600, items: big.quest.items }), false, false);
yes('new words keep the Council\'s yes', same.ok && !same.waits);
same = book.save(draft({ id: big.quest.id, rev: 3, name: 'A rich job', gold: 700, items: big.quest.items }), false, false);
yes('a new reward waits again', same.ok && same.waits);
yes('exactly 1,000 needs no yes', !book.save(draft({ name: 'Just under', gold: 1000 }), false, false).waits);
yes('a Council member\'s own save is their yes', !book.save(draft({ name: 'By Council', gold: 5000 }), true, false).waits);
yes('the book is read back whole after a restart', bookOf().all().length === book.all().length && bookOf().live(bookOf().get('w-1')));
{
  const good = disk; disk = '{"v":1,"next":1,"quests":{"w-1":{"id":"w-1"}}}';
  const bad = bookOf();
  yes('a book that cannot be read offers nothing and is never written over', bad.error() && !bad.all().length && !bad.save(draft(), false, false).ok && disk.indexOf('"next":1') > 0);
  disk = good;
}

// ------------------------------------------------------ taking and doing --
yes('the trader who gives it offers it, no other', row(10, 'w-1').canTake && !row(10, 'w-1', 2));
eligible = () => ({ ok: false, why: 'rank' });
yes('somebody it is not for sees it locked and cannot take it', row(10, 'w-1').state === 'locked' && !quests.act(10, 'take', 'w-1', 1).ok);
eligible = () => ({ ok: true });
yes('it is taken from its giver only', !quests.act(10, 'take', 'w-1', 2).ok && quests.act(10, 'take', 'w-1', 1).ok);
yes('and once', !quests.act(10, 'take', 'w-1', 1).ok);
yes('the Quests tab shows the step under way and marks its place', (() => { const v = quests.activeView(10)[0]; return v.progress === 'Step 1 of 3: Go to Redoran\'s Retreat.' && v.cell === CAVE && v.active; })());
quests.killed([10], bandit);
yes('a kill before its step counts for nothing', form(10).rec.open['w-1'].step === 0);
where[10] = { cell: FIELD, pos: [0, 0, 0] }; quests.tick(10);
yes('being somewhere else is not being there', form(10).rec.open['w-1'].step === 0);
where[10] = { cell: CAVE, pos: [90000, 0, 0] }; quests.tick(10);
yes('anywhere inside the place is there', form(10).rec.open['w-1'].step === 1 && /Kill 2 Any Bandit at Redoran/.test(lastTo(10)));
quests.killed([10], { name: 'Bandit', family: 'person', at: { cell: FIELD, pos: [0, 0, 0] } });
quests.killed([10], { name: 'Wolf', family: 'wolf', at: bandit.at });
yes('a kill elsewhere, or of something else, counts for nothing', form(10).rec.open['w-1'].have === 0);
quests.killed([10], bandit);
yes('each kill is counted', form(10).rec.open['w-1'].have === 1 && /1 of 2/.test(lastTo(10)));
quests = boot();
yes('a restart keeps the step and the count', /Step 2 of 3: .*1 of 2/.test(quests.activeView(10)[0].progress));
quests.killed([10], bandit);
quests.press(10, 2);
yes('E on somebody else does nothing', form(10).rec.open['w-1'].step === 2);
mode = 'refused'; quests.press(10, 1); mode = 'ok';
yes('a save the server refuses pays nothing and keeps the quest', !form(10).pack[GOLD] && !!form(10).rec.open['w-1']);
quests.press(10, 1);
yes('the last step pays the gold once and closes it', form(10).pack[GOLD] === 15 && !form(10).rec.open['w-1'] && /You are given 15 gold/.test(lastTo(10)));
quests.press(10, 1);
yes('and never again', form(10).pack[GOLD] === 15);
yes('it can be taken again after its hours', row(10, 'w-1').state === 'cooldown' && row(10, 'w-1').waitMinutes === 360 && !quests.act(10, 'take', 'w-1', 1).ok);
kin = { 11: [10] };
yes('the wait is the person\'s, on every character of theirs', row(11, 'w-1').state === 'cooldown' && quests.act(11, 'take', 'w-1', 1).why === 'cooldown');
now += 6 * HOUR;
yes('then it is offered again', row(11, 'w-1').canTake && row(10, 'w-1').canTake);

// ------------------------------------------------ bring, send, use, wait --
let long = book.save(draft({ name: 'Straps', steps: [{ do: 'bring', item: LEATHER, name: 'Leather', count: 3 }, { do: 'send', who: PLACED, name: 'Ralof' }, { do: 'bring', item: LEATHER, name: 'Leather', count: 1 },
  { do: 'use', item: POTION, name: 'Potion' }, { do: 'wait', minutes: 60 }], gold: 0, items: [{ item: POTION, name: 'Potion', count: 2 }], hours: 0 }), false, false).quest.id;
quests.act(12, 'take', long, 1);
yes('goods are handed over in the trader\'s window, only when they are carried', !row(12, long).canReturn && quests.act(12, 'return', long, 1).why === 'short-goods');
form(12).pack[LEATHER] = 4;
yes('and exactly what was asked is taken', row(12, long).canReturn && quests.act(12, 'return', long, 1).ok && form(12).pack[LEATHER] === 1);
quests.press(12, 4);
yes('the quest goes with the NPC it was sent to, one staff placed too', form(12).rec.open[long].step === 2 && /Bring 1 Leather to Ralof/.test(lastTo(12)));
yes('its giver no longer takes the goods', !row(12, long).canReturn && quests.act(12, 'return', long, 1).why === 'role');
quests.press(12, 4);
yes('that NPC takes them with E', form(12).pack[LEATHER] === 0 && form(12).rec.open[long].step === 3);
quests.used(12, LEATHER); quests.used(12, POTION);
yes('using the item is a step', form(12).rec.open[long].step === 4);
quests.tick(12); now += 59 * 60000; quests.tick(12);
yes('a wait is its whole time', !!form(12).rec.open[long]);
now += 60000; quests.tick(12);
yes('and pays items', form(12).pack[POTION] === 2 && !form(12).rec.open[long]);
yes('the Quests page lists it as finished', (() => { const d = quests.finishedView(12)[0]; return d.title === book.get(long).name && d.from === book.get(long).giverName && d.at === now && d.keptTo === now + 30 * 24 * HOUR; })());
{
  const then = now; now += 31 * 24 * HOUR;
  yes('for thirty days', quests.finishedView(12).length === 0);
  now = then;
}

// ---------------------------------------------------------------- leaving --
leave = 1800;
quests.act(13, 'take', 'w-1', 1);
yes('leaving starts the wait staff set', quests.act(13, 'abandon', 'w-1', 1).ok && row(13, 'w-1').state === 'cooldown' && row(13, 'w-1').left && row(13, 'w-1').waitMinutes === 30);
leave = 0; now += 1800000;

// ------------------------------------------------- what staff change live --
quests.act(14, 'take', 'w-1', 1); quests.act(15, 'take', 'w-1', 1);
one = book.save(draft({ id: 'w-1', rev: 1, gold: 40 }), false, false);
where[14] = { cell: CAVE, pos: [0, 0, 0] };
quests.tick(14); quests.killed([14], bandit); quests.killed([14], bandit); quests.press(14, 1);
yes('with "New takers only" who holds it is paid what they took it for', form(14).pack[GOLD] === 15);
one = book.save(draft({ id: 'w-1', rev: 2, gold: 50 }), false, true);
where[15] = { cell: CAVE, pos: [0, 0, 0] };
quests.tick(15); quests.killed([15], bandit); quests.killed([15], bandit); quests.press(15, 1);
yes('with "Everyone, live" they are paid the new reward', form(15).pack[GOLD] === 50);
one = book.save(draft({ id: 'w-1', rev: 3, gold: 2000 }), false, true);
now += 6 * HOUR; one = book.save(draft({ id: 'w-1', rev: 4, gold: 50 }), false, false);
quests.act(16, 'take', 'w-1', 1); quests.act(17, 'take', 'w-1', 1);
one = book.save(draft({ id: 'w-1', rev: 5, gold: 2000 }), false, true);
where[16] = { cell: CAVE, pos: [0, 0, 0] };
quests.tick(16); quests.killed([16], bandit); quests.killed([16], bandit); quests.press(16, 1);
yes('a live reward that waits for the Council is not paid', form(16).pack[GOLD] === 50);
book.turn('w-1', 6, false);
yes('a quest turned off is offered to nobody', !row(18, 'w-1') && quests.act(18, 'take', 'w-1', 1).why === 'retired');
book.remove('w-1', 7);
where[17] = { cell: CAVE, pos: [0, 0, 0] };
quests.tick(17); quests.killed([17], bandit); quests.killed([17], bandit); quests.press(17, 1);
yes('whoever holds one that was deleted can still finish it', !book.get('w-1') && form(17).pack[GOLD] === 50);
closed = true;
yes('with guild quests off nothing is offered', !quests.describe(18, 1).length);
closed = false;

// A live reward is a snapshot, not a pointer to the current offer.
{
  const q = book.save(draft({ hours: 0 }), false, false).quest;
  const id = q.id;
  yes('an earlier taker accepts the original reward', quests.act(30, 'take', id, 1).ok && quests.act(32, 'take', id, 1).ok && quests.act(33, 'take', id, 1).ok);
  const edit = (gold, items, live) => book.save(draft({ id, rev: book.get(id).rev, hours: 0, gold, items }), false, live);
  yes('staff save a live reward and then a new offer', edit(50, [{ item: LEATHER, name: 'Leather', count: 1 }], true).ok &&
    edit(500, [{ item: POTION, name: 'Potion', count: 1 }], false).ok);
  book = bookOf(); quests = boot();
  yes('a new taker sees and accepts the new offer after reload', row(31, id).gold === 500 && quests.act(31, 'take', id, 1).ok);
  function finish(actor) {
    where[actor] = { cell: CAVE, pos: [0, 0, 0] };
    quests.tick(actor); quests.killed([actor], bandit); quests.killed([actor], bandit); quests.press(actor, 1);
  }
  finish(30); finish(31);
  yes('an earlier taker gets the live gold and items after a new offer', form(30).pack[GOLD] === 50 && form(30).pack[LEATHER] === 1 && !form(30).pack[POTION]);
  yes('a new taker gets the new offer gold and items', form(31).pack[GOLD] === 500 && form(31).pack[POTION] === 1 && !form(31).pack[LEATHER]);
  yes('a new offer over the limit waits for the Council', edit(2000, [], false).waits && !row(34, id));
  finish(32);
  yes('a pending new offer does not roll an earlier taker back', form(32).pack[GOLD] === 50 && form(32).pack[LEATHER] === 1);
  yes('a live reward over the limit waits too', edit(2500, [], true).waits);
  yes('the Council can approve the pending live reward', book.yes(id, book.get(id).rev).ok);
  finish(33);
  yes('an approved live reward reaches the earlier taker', form(33).pack[GOLD] === 2500);

  const legacy = JSON.parse(disk);
  delete legacy.quests[id].liveReward;
  disk = JSON.stringify(legacy);
  book = bookOf(); quests = boot();
  yes('a legacy book recovers a live reward when its revision still matches', book.get(id).liveReward.gold === 2500);
  legacy.quests[id].rev++;
  legacy.quests[id].gold = 500;
  disk = JSON.stringify(legacy);
  book = bookOf(); quests = boot();
  yes('a legacy book does not guess a live reward from a later revision', !book.get(id).liveReward);
}

// ---------------------------------------------------------------- the test --
const before = JSON.stringify(form(20));
yes('a test runs unsaved', quests.test(20, draft({ steps: [{ do: 'bring', item: LEATHER, name: 'Leather', count: 3 }, { do: 'wait', minutes: 60 }] })) === '');
yes('and is shown as one', /^Test: /.test(quests.activeView(20)[0].title));
quests.act(20, 'return', 'test', 1); quests.tick(20);
yes('it takes nothing, waits for nothing and pays nothing', JSON.stringify(form(20)) === before && /Test finished/.test(lastTo(20)) && !quests.testing(20));

// ----------------------------------------------------------- a bad record --
forms[21] = { rec: { v: 9 }, pack: {} };
yes('a record that cannot be read is never written over', !quests.describe(21, 1).length && quests.act(21, 'take', big.quest.id, 1).why === 'unread' && forms[21].rec.v === 9);
yes('a Giant is not a Giant Frostbite Spider', !parts.isCreature({ any: 'Giant', family: 'giant' }, 'Giant Frostbite Spider', 'frostbitespider') && parts.isCreature({ any: 'Wolf', family: 'wolf' }, 'Ice Wolf', 'wolf'));
yes('every race of person is one kind', ['NordRace', 'KhajiitRace', 'NordRaceVampire'].every(r => parts.family(r) === 'person') && parts.family('WolfRace') === 'wolf');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
