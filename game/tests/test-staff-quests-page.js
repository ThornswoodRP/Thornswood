// test-staff-quests-page.js
//
// The two staff pages the Esc menu draws for the Merchant's Guild: the traders
// with their purses, wares and prices (game/gamemode/staff-guild.ts), and the
// quests with their editor (game/gamemode/staff-quests.ts). Both blocks are
// the built gamemode's, with the real books, the real trader and commission
// tables, the real eligibility rules and the real written quest engine; the
// world, the packs and the staff list around them are pretend.
//
// Read only: the books and the quests are kept in a temp folder.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const { table } = require('../../tests/gamemode-tables');
const standInEngine = require('../../tests/stand-in-engine');
const gm = fs.readFileSync(path.join(__dirname, '..', 'gamemode.js'), 'utf8').replace(/\r/g, '');
function block(name) { return gm.split('// ==== ' + name + ' ====')[1].split('// ==== end ' + name + ' ====')[0]; }
let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-staff-quests-'));
const TRADERS = table('MERCHANT_TRADERS').byRef;
const ALCHEMIST = '1a66d:Skyrim.esm', SMITH = '1a67c:Skyrim.esm';
const THINGS = [{ desc: '12eb7:Skyrim.esm', name: 'Iron Sword', type: 'WEAP', value: 25 }, { desc: '3eadd:Skyrim.esm', name: 'Healing Potion', type: 'ALCH', value: 600 },
  { desc: '3eade:Skyrim.esm', name: 'Healing Potion, Strong', type: 'ALCH', value: 20 }, { desc: 'f:Skyrim.esm', name: 'Gold', type: 'MISC', value: 1 }];
const ids = {}, actorsOf = { 101: 11, 102: 12, 103: 13 }, props = {}, told = [], records = [], ledger = [], timers = [], went = [];
Object.keys(TRADERS).concat(THINGS.map(t => t.desc), ['165b6:Skyrim.esm', 'a10']).forEach((d, i) => { ids[d] = d === 'f:Skyrim.esm' ? 15 : 1000 + i; });
const nameOfId = {}; Object.keys(ids).forEach(d => { nameOfId[ids[d]] = d; });
// 101 is a Council admin, 102 a Loremaster, 103 nobody.
const grants = { 101: { quests: 'admin', rules: 'admin', movement: 'admin' }, 102: { quests: 'staff', rules: 'staff' }, 103: {} };
let proven = true;

const box = { Buffer, JSON, Object, Array, Number, Math, Error, String, Date, Map, Set, RegExp, console: { log() {} }, require,
  guard: (_n, f) => f, setInterval: f => { timers.push(f); return timers.length; }, clearInterval() {}, log() {},
  table, BUILDING_NAME: { '165b6:Skyrim.esm': 'Arcadia\'s Cauldron' }, WORLDSPACES: new Set(),
  NPC_POPULATION_DATA: { keep: [] },
  mp: standInEngine({
    makeProperty() {}, set: (a, k, v) => { props[a + k] = v; }, get: (id, key) => {
      if (key === 'onlinePlayers') { return [11, 12, 13]; }
      if (key === 'profileId') { return id === 11 ? 101 : id === 12 ? 102 : id === 13 ? 103 : -1; }
      if (key === 'baseDesc') { return id === ids['a10'] ? 'ralof' : 'rock'; }
      return null;
    },
    getActorRuntimeIdentity: a => 'life' + a, getIdFromDesc: d => ids[d] || 0, getDescFromId: id => nameOfId[id] || '', getServerSettings: () => ({ privDir: dir }),
    writeFileWhole: (f, text) => fs.writeFileSync(f, text)
  }),
  __thornswoodStaffPermissions: { allows: (pid, key, tier) => { const has = (grants[pid] || {})[key]; return !!has && (tier !== 'admin' || has === 'admin'); }, council: pid => pid === 101 },
  __thornswoodStaff: { authorizeTool: (_c, pid) => !proven ? 'Not proven.' : Object.keys(grants[pid] || {}).length ? '' : 'That is for staff.', tell: (...a) => told.push(a), nameOf: a => 'Staff ' + a,
    record: (...a) => records.push(a), goToSpot: (...a) => went.push(a) },
  __thornswoodCommandTools: { register() {} },
  __thornswoodMapLocation: () => null,
  __thornswoodResolveItem: name => { const t = THINGS.filter(x => x.name === name)[0]; return t ? { baseId: ids[t.desc], name: t.name } : { error: 'No item by that name.' }; },
  __thornswoodLookups: { searchThings: q => THINGS.filter(t => t.desc === q || t.name.toLowerCase().includes(q.toLowerCase())),
    searchPlaces: q => 'redoran\'s retreat'.includes(q.toLowerCase()) ? [{ key: 'redoran', name: 'Redoran\'s Retreat' }] : [],
    findPlace: k => k === 'redoran' ? { where: { desc: '165b6:Skyrim.esm', pos: [1, 2, 3] } } : { why: 'no' } },
  __thornswoodLedger: { trader: (...a) => ledger.push(a) }
};
box.globalThis = box;
vm.createContext(box);
require('../../tests/quest-eligibility-fixture')(box, gm);

// The real books, with one price list in Whiterun.
{
  const start = gm.indexOf('/* BOOKS-START */'), end = gm.indexOf('/* BOOKS-END */');
  box.env = { fs, path, privDir: dir, saveWhole: require('../../tests/fixtures/write-whole'), now: () => Date.now(), roles: () => ({ business: true, leads: [], staff: false, account: 'a' }), silenced: () => false, nameOf: () => 'Ada',
    find: () => ({ actorId: 0, pid: 0, name: '', why: 'no' }), offer: () => '', refresh() {}, online: () => ({}), atBox: () => 'whiterun', rewardPrices: table('COMMISSION_REWARD_PRICES') };
  vm.runInContext(require('../../tests/fixtures/character-number-source')(gm) + '\n' + gm.slice(start, end) + '\nthis.__thornswoodBooks = thornswoodBooks(env);', box);
}
const books = box.__thornswoodBooks;
function book(line) { return books.command({ actorId: 5, profileId: 5, parts: line.split(' ') }); }

// A trader's shelf and purse, changed the way game/merchant-trading.js does.
const shelf = { [ALCHEMIST]: { purse: 250, revision: 4, pending: false, stock: [{ name: 'Healing Potion', count: 6, desc: THINGS[1].desc }] } };
box.__thornswoodNpcMerchants = {
  staffRoster: () => Object.keys(shelf).map(r => ({ reference: r, purse: shelf[r].purse, wares: shelf[r].stock.length })),
  staffLedgerView: r => shelf[r] ? JSON.parse(JSON.stringify(Object.assign({ reference: r }, shelf[r]))) : null
};
box.__thornswoodMerchantTrade = {
  allows: (ref, way, id) => ref === ALCHEMIST && [THINGS[1].desc, THINGS[2].desc].some(d => ids[d] === id),
  staffChange: (id, ref, rev, change, caller) => {
    const s = shelf[ref];
    if (!caller()) { return { ok: false, why: 'Trading is unavailable.' }; }
    if (!s || s.revision !== rev) { return { ok: false, why: 'This trader changed since you looked. Check it and save again.' }; }
    if (s.purse + (change.gold || 0) < 0) { return { ok: false, why: 'The purse holds only ' + s.purse + ' gold.' }; }
    const moved = [];
    s.purse += change.gold || 0;
    (change.counts || []).forEach(c => { moved.push({ name: s.stock[c[0]].name, count: c[1] - s.stock[c[0]].count }); s.stock[c[0]].count = c[1]; });
    (change.add || []).forEach(a => { moved.push({ name: a.name, count: a.count }); s.stock.push({ name: a.name, count: a.count }); });
    s.revision++;
    return { ok: true, gold: change.gold || 0, moved };
  }
};

// The jobs in the game's files: two of them, and the settings staff keep.
const set = { leaveSeconds: 600, mode: 'new', on: true }, off = {}, pay = { 'cook-01': 20 };
box.__thornswoodQuests = {
  staffSettings: () => Object.assign({}, set), isJobOff: id => !!off[id], isOff: id => !set.on || !!off[id],
  catalogue: () => [{ id: 'cook-01', name: 'Wolves on the road', kind: 'kill', giver: SMITH, who: 'Novice Warrior', gate: { profession: 'warrior', rank: 'novice' }, text: 'Kill six wolves.', count: 6, gold: pay['cook-01'], hours: 6, off: !!off['cook-01'], pay: { min: 10, max: 150 } }],
  changeSettings: (w, council) => {
    if (w[0] === 'leave') { set.leaveSeconds = Number(w[1]); } else if (w[0] === 'mode') { set.mode = w[1]; } else if (w[0] === 'all') { set.on = w[1] === 'on'; }
    else if (w[0] === 'job') { if (w[2] === 'off') { off[w[1]] = true; } else { delete off[w[1]]; } }
    else if (Number(w[2]) > 150) { return { ok: false, why: 'Choose a valid kill job and reward within its limits.' }; } else { pay[w[1]] = Number(w[2]); }
    return { ok: true };
  }
};

vm.runInContext(block('thornswood written quests').replace("typeof mp === 'undefined'", 'true'), box);
{
  let disk = null;
  const make = box.__thornswoodWrittenQuestsCreate, tests = {};
  const theBook = make.book({ log() {}, read: () => disk, write: t => { disk = t; }, value: d => THINGS.filter(t => t.desc === d)[0].value });
  const quests = make.quests({ book: theBook, log() {}, goldDesc: 'f:Skyrim.esm', now: () => 1, off: () => false, worth: () => 0,
    work: JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'gamemode-tables', 'MAGE_WORK.json'), 'utf8')), load: a => tests[a] || null, commit: (a, e, n) => { tests[a] = n; return { ok: true }; }, identity: a => 'who' + a, ready: () => true,
    kin: () => [], eligible: () => ({ ok: true }), closed: () => !set.on, leaveSeconds: () => 0, descOf: id => nameOfId[id] || '', isTrader: d => !!TRADERS[d], same: (a, b) => a === b, goods: () => 0, at: () => null,
    outdoors: () => false, nameOfCell: () => '', locationOf: () => null, mark: () => null, say() {}, changed() {} });
  quests.creatures = () => [{ name: 'Any Bandit', match: { any: 'Bandit', family: 'person' } }, { name: 'Bandit', match: { name: 'Bandit' } }];
  quests.recordOf = d => { const t = THINGS.filter(x => x.desc === d)[0]; return t ? { type: t.type } : null; };
  quests.personName = (ref, d) => d === 'ralof' ? 'Ralof' : '';
  quests.holdersOf = id => id === 'w-1' ? [{ name: 'Imani Saadia', step: '2 of 3' }] : [];
  quests.placed = () => ({ cell: '165b6:Skyrim.esm', pos: [1.4, 2.6, 3] });
  box.__thornswoodWrittenQuests = quests;
}
vm.runInContext(block('thornswood staff guild page'), box);
vm.runInContext(block('thornswood staff quests page'), box);

function say(who, word, verb, what) {
  const text = word + ' ' + verb + (what === undefined ? '' : ' ' + JSON.stringify(what)), actor = actorsOf[who];
  (word === '/staffguild' ? box.__thornswoodStaffGuild : box.__thornswoodStaffQuests).command({ text }, word, text.split(' '), who, actor);
  return JSON.parse(JSON.stringify(props[actor + (word === '/staffguild' ? 'thornswoodStaffGuild' : 'thornswoodStaffQuests')] || null));
}
const guild = (who, verb, what) => say(who, '/staffguild', verb, what), quests = (who, verb, what) => say(who, '/staffquests', verb, what);

// ------------------------------------------------------ the Merchant's Guild --
let v = guild(103, 'view');
yes('somebody who is not staff is told so and sent nothing', v === null && told.length === 1);
proven = false; guild(101, 'gold', [ALCHEMIST, 4, 100]); proven = true;
yes('a command that is not proven to be theirs changes nothing', shelf[ALCHEMIST].purse === 250);
v = guild(101, 'view');
yes('all 60 traders are listed, with the purse and wares of those that opened', v.traders.length === 60 && v.traders.filter(t => t.purse !== null).length === 1 && v.traders.filter(t => t.ref === ALCHEMIST)[0].purse === 250);
v = guild(101, 'pick', ALCHEMIST);
yes('a picked trader shows its shelf, and no price where no hold has one', v.trader.wares.length === 1 && v.trader.wares[0].has === 6 && v.trader.wares[0].buy === null && v.trader.from === 'No price list in Whiterun; the other holds\' lists');
yes('and the quests it gives', v.trader.quests.length > 0 && v.trader.quests.every(q => q.kind && q.state === 'on'));
v = guild(101, 'save', [ALCHEMIST, 4, [], [], [['Healing Potion', 30, 55]]]);
yes('staff set what a trader buys and sells at', v.ok && v.saved === ALCHEMIST && v.trader.wares[0].buy === 30 && v.trader.wares[0].sell === 55 && v.trader.wares[0].from === 'staff');
yes('a trader next to it keeps the lists', books.guildPrice('whiterun', 'Healing Potion', SMITH).buy === null && books.guildPrice('whiterun', 'Healing Potion', ALCHEMIST).sell === 55);
yes('and the staff record has it', records[records.length - 1][0] === 'trader' && /buys at 30, sells at 55/.test(records[records.length - 1][5]));
v = guild(101, 'save', [ALCHEMIST, 4, [], [], [['Healing Potion', 60, 55]]]);
yes('a trader never buys for more than it sells for', !v.ok && /cannot buy for more/.test(v.said) && v.trader.wares[0].buy === 30);
v = guild(101, 'save', [ALCHEMIST, 4, [], [], [['Iron Sword', 1, 2]]]);
yes('nor prices what it does not deal in', !v.ok && /does not deal in Iron Sword/.test(v.said));
v = guild(101, 'find', 'healing');
yes('the search finds only what the trader deals in', v.found.rows.length === 2 && v.found.rows[0].id && v.found.q === 'healing' && !guild(101, 'find', 'iron').found.rows.length);
v = guild(101, 'save', [ALCHEMIST, 4, [[0, 9]], [['Healing Potion, Strong', 2]], []]);
yes('goods are changed and added in one save, and the trade log has them', v.ok && v.trader.wares.length === 2 && v.trader.wares[0].has === 9 && ledger.length === 1 && ledger[0][3].length === 2);
v = guild(101, 'save', [ALCHEMIST, 4, [[0, 1]], [], []]);
yes('a page that is out of date is refused', !v.ok && /changed since you looked/.test(v.said) && shelf[ALCHEMIST].stock[0].count === 9);
v = guild(101, 'gold', [ALCHEMIST, 5, 100]);
yes('an admin adds gold, and the trade log has it', v.ok && v.trader.purse === 350 && ledger[1][2] === 100);
v = guild(101, 'gold', [ALCHEMIST, 6, -1000]);
yes('and cannot take more than the purse holds', !v.ok && shelf[ALCHEMIST].purse === 350 && ledger.length === 2);
v = guild(102, 'pick', ALCHEMIST);
yes('staff who are no admin see the page without the purse buttons', v.trader && v.edit === false);
yes('and cannot send them either', !guild(102, 'gold', [ALCHEMIST, 6, 5]).ok && !guild(102, 'save', [ALCHEMIST, 6, [[0, 1]], [], []]).ok && shelf[ALCHEMIST].purse === 350 && shelf[ALCHEMIST].stock[0].count === 9);
yes('but do set prices', guild(102, 'save', [ALCHEMIST, 6, [], [], [['Healing Potion', 31, 56]]]).ok);
books.provider.found({ actorId: 5, pid: 5 }, 'business', 'The Bee');
const bee = books.books()[0].id;
books.provider.command('price', 'book:' + bee, ['Healing Potion', 4, 9], { actorId: 5, pid: 5 });
book('/book submit ' + bee);
v = guild(101, 'pick', ALCHEMIST);
yes('a new price list in the hold\'s box ends the staff price', v.trader.wares[0].from === 'hold' && v.trader.wares[0].sell === 9 && v.trader.from === '1 price list, Whiterun');
const good = table('COMMISSION_REWARD_PRICES').items[0], paid = guild(101, 'view').pay[0];
v = guild(101, 'pay', [[paid.item, paid.gold + 7]]);
yes('staff set what guild work pays', v.ok && v.saved === 'pay' && v.pay[0].gold === paid.gold + 7 && v.pay[0].start === paid.start && !!good);
yes('Go to moves staff the audited way', (guild(101, 'goto', ALCHEMIST), went.length === 1 && went[0][4] === 'the Alchemist, Whiterun'));
guild(102, 'view'); grants[102].rules = undefined; timers.forEach(f => f());
yes('losing the permission shuts the page within a second', props['12thornswoodStaffGuild'].allowed === false);

// --------------------------------------------------------------- the quests --
v = quests(102, 'view');
yes('a Loremaster sees every guild quest', v.rows.length === 1 + table('MERCHANT_COMMISSION_ROWS').length + table('MAGE_WORK').length && v.council === false && v.traders.length === 60);
yes('each with who gives it and who it is for', v.rows.every(r => r.by && r.who && (r.gold === null || Number.isInteger(r.gold))));
v = quests(102, 'edit', 'cook-01');
yes('a job from the game\'s files opens to read', v.quest.own === false && v.quest.pay.max === 150 && v.quest.rank === 'novice' && v.quest.gateKey === 'prof:warrior');
{
  // A trader's work for a mage (#10545): read, and turned off, and never edited.
  const id = 'm-destruction-expert-3', q = quests(102, 'edit', id).quest;
  yes('a mage\'s job opens to read, with its steps in words and what it pays beside its gold', q.own === false && q.gateKey === 'school:destruction' && q.rank === 'expert' && !q.steps.length &&
    q.does.join('|') === 'Write 1 Expert Destruction tome at a writing desk|Bring 1 Expert Destruction tome to the Enchanter, Dawnstar' && q.more === 'what the Expert Destruction tome is worth');
  yes('and is turned off, and on', quests(102, 'on', [id, 0, false]).rows.filter(r => r.id === id)[0].state === 'off' && quests(102, 'on', [id, 0, true]).quest.on === true);
}
yes('its kill pay is set', quests(102, 'pay', ['cook-01', 35]).ok && pay['cook-01'] === 35 && !quests(102, 'pay', ['cook-01', 999]).ok);
yes('and it is turned off, and on', quests(102, 'on', ['cook-01', 0, false]).rows.filter(r => r.id === 'cook-01')[0].state === 'off' && quests(102, 'on', ['cook-01', 0, true]).quest.on === true);
quests(102, 'set', ['mode', 'live']); quests(102, 'set', ['leave', 5400]); v = quests(102, 'set', ['all', 'off']);
yes('the three settings are saved', v.mode === 'live' && v.leave === 5400 && v.on === false && quests(102, 'set', ['all', 'on']).on === true);
yes('the creature list, the items and the places answer a search', quests(102, 'find', ['creature', 'band']).found.rows.length === 2 && quests(102, 'find', ['item', 'sword']).found.rows[0].name === 'Iron Sword' && quests(102, 'find', ['place', 'redo']).found.rows[0].id === 'redoran');
v = quests(102, 'here');
yes('"Where I stand" is named after the building', v.here.name === 'Arcadia\'s Cauldron' && v.here.pos.join() === '1,3,3');

function draft(more) {
  return Object.assign({ id: '', rev: 0, name: 'A clear road', text: 'Go.', giver: ALCHEMIST, gateKey: 'prof:warrior', rank: 'novice', gold: 15, items: [], hours: 6, map: true, compass: true, on: true,
    steps: [{ do: 'go', name: 'Redoran\'s Retreat', key: 'redoran', mark: true }, { do: 'kill', name: 'Any Bandit', count: 1, here: true, mark: true }, { do: 'talk', who: ALCHEMIST, name: 'x', mark: true }] }, more);
}
yes('a quest with a creature nobody can find is refused, and says which step', /^Step 1: choose the creature/.test(quests(102, 'save', draft({ steps: [{ do: 'kill', name: 'Karhu', count: 1 }] })).said));
yes('a "use" step takes only what can be used', /^Step 1: choose food/.test(quests(102, 'save', draft({ steps: [{ do: 'use', item: THINGS[0].desc }] })).said));
yes('gold is a reward of its own, never an item', !quests(102, 'save', draft({ items: [{ item: 'f:Skyrim.esm', count: 5 }] })).ok);
yes('somebody who gives no quests cannot give this one', /trader who gives it/.test(quests(102, 'save', draft({ giver: 'a10' })).said));
v = quests(102, 'test', draft());
yes('"Test it on me" starts it unsaved', v.ok && v.tested && v.testing && v.rows.every(r => !r.own));
v = quests(102, 'save', draft());
yes('a Loremaster\'s quest is saved, live, with the names read again', v.ok && v.saved === 'w-1' && v.quest.steps[2].name === 'the Alchemist, Whiterun' && v.quest.steps[0].cell === '165b6:Skyrim.esm' && v.rows[0].state === 'on');
yes('the editor shows who has it now', v.quest.holders[0].name === 'Imani Saadia' && v.quest.holders[0].step === '2 of 3');
yes('and never the Council\'s mark', v.quest.yes === undefined && v.quest.liveRev === undefined);
v = quests(102, 'save', Object.assign({}, v.quest, { id: '', rev: 0, name: 'A rich road', gold: 500, items: [{ item: THINGS[1].desc, count: 1 }] }));
yes('one worth over 1,000 waits for the Council', v.ok && /waits for a Council yes/.test(v.said) && v.quest.waits && v.rows[1].state === 'waits');
yes('a Loremaster\'s own yes is not the Council\'s', !quests(102, 'yes', ['w-2', 1]).ok);
v = quests(101, 'yes', ['w-2', 1]);
yes('a Council member\'s is, and is on record', v.ok && v.rows[1].state === 'on' && /Council yes to A rich road/.test(records[records.length - 1][5]));
quests(102, 'edit', 'w-1'); quests(102, 'look');
yes('"Pick by looking" takes the next NPC they press E on, once', box.__thornswoodStaffQuests.press(12, ids['a10']) === true && props['12thornswoodStaffQuests'].picked.name === 'Ralof' && props['12thornswoodStaffQuests'].quest.id === 'w-1' && box.__thornswoodStaffQuests.press(12, ids['a10']) === false);
v = quests(102, 'remove', ['w-1', 1]);
yes('a quest is deleted', v.ok && v.removed === true && v.rows.every(r => r.id !== 'w-1') && !v.quest);
yes('its trader\'s card on the Guild page lists the staff quest', guild(101, 'pick', ALCHEMIST).trader.quests.some(q => q.id === 'w-2' && q.items === 1));
grants[102].quests = undefined; timers.forEach(f => f());
yes('losing the Quests permission shuts the page', props['12thornswoodStaffQuests'].allowed === false);

fs.rmSync(dir, { recursive: true, force: true });
if (process.env.KEEP_VIEWS) {
  fs.writeFileSync(process.env.KEEP_VIEWS, JSON.stringify({ guild: guild(101, 'pick', ALCHEMIST), quests: quests(101, 'edit', 'w-2'), job: quests(101, 'edit', 'cook-01') }));
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
