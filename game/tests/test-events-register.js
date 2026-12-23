'use strict';
// test-events-register.js
//
//     node game/tests/test-events-register.js
//
// Events, and the gold they give (Patrick, 21 Dec 2026): a group's event is
// paid by its host, only an event of staff's own makes new gold, staff press
// the button that pays, and somebody away is paid when they are next on.
//
// This runs the whole of game/gamemode/events-register.ts and the real
// game/quest-transactions.js over packs, receipts and a file that live
// through a restart, and counts every gold coin.
//
//   A  who may send one in, and what is asked of it
//   B  a group's event: the gold leaves the host's pack once, and staff see it
//      only when that is saved; a stopped server on either side of the save
//      neither loses the gold nor takes it twice
//   C  a Gamemaster, a Loremaster or the Council approves it, other staff not
//   D  signing up, the last place, and what of the list others see
//   E  the pay: who came, once each, over restarts, refusals and an absence;
//      the host gets the rest back; no coin is made
//   F  cancelling, and an event nobody closed
//   G  an event of staff's own makes the gold; over 1,000 each waits for the
//      Council; goods; nobody gives themselves a reward
//   H  what is said before it starts, the first register carried over, a
//      deleted character, and a file that cannot be written
//   I  who is shown a group's event, and whose it is
//
// Read only.
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const transfer = require('../quest-transactions');
const standInEngine = require('../../tests/stand-in-engine');
const src = fs.readFileSync(path.join(__dirname, '../gamemode/events-register.ts'), 'utf8');
let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why === undefined ? '' : '  (' + JSON.stringify(why) + ')')); }
}
const copy = (v) => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
const SWORD = { desc: '12eb7:Skyrim.esm', name: 'Iron Sword' }, HOUR = 3600000, DAY = 24 * HOUR;
const GOLD = 15, STAFF = 1, HOST = 2, ANA = 3, BO = 4, GM = 5, LORE = 6, COUNCIL = 7, STAFF2 = 8, PINE = 'book:pine';

function world(disk) {
  const w = { clock: 1800000000000, disk: disk || null, online: [STAFF, HOST, ANA, BO, GM, LORE, COUNCIL, STAFF2], staff: new Set([STAFF, GM, LORE, COUNCIL, STAFF2]),
    said: [], audits: [], views: {}, calls: [], failSave: false, refuse: false, throwAfter: false, autosave: true, release: null, packs: {}, records: {}, receipts: {}, saved: {}, commits: 0 };
  w.online.forEach((id) => { w.packs[id] = { entries: id === HOST ? [{ baseId: GOLD, count: 1000 }] : [] }; w.receipts[id] = w.saved[id] = 'null'; });
  // What of a pack is on the disk: a stopped server comes back with this.
  w.kept = {};
  w.save = (id) => { w.kept[id] = copy([w.packs[id], w.records[id], w.receipts[id]]); w.saved[id] = w.receipts[id]; };
  w.online.forEach(w.save);
  const mp = standInEngine({
    getServerSettings: () => ({ privDir: 'private' }), makeProperty() {},
    writeFileWhole(file, text) { if (w.failSave) { throw Error('failed disk'); } w.disk = text; },
    get(id, key) {
      if (id === 0) { return key === 'onlinePlayers' ? w.online.slice() : undefined; }
      return { profileId: id, inventory: copy(w.packs[id]), thornswoodEventRewards: copy(w.records[id]), pos: [10, 20, 30], worldOrCellDesc: '3c:Skyrim.esm' }[key];
    },
    set(id, key, value) { w.views[id] = copy(value); },
    getIdFromDesc: (d) => d === SWORD.desc ? 0x12eb7 : d === 'f:Skyrim.esm' ? GOLD : 0, getDescFromId: (id) => 'c' + id,
    lookupEspmRecordById: () => ({ record: { type: 'WEAP' } }),
    getNpcAIState: (id) => ({ isHuman: true, profileId: id, lifeGeneration: 0 }), getActorRuntimeIdentity: (id) => String(id),
    getInventoryReceipt: (id) => w.receipts[id], getSavedInventoryReceipt: (id) => w.saved[id],
    compareAndSetActorProperty() { throw Error('no movement here is of a record alone'); },
    compareAndSetInventoryAndProperty(id, before, receipt, next, sequence, profile, change) {
      if (w.refuse || receipt !== w.receipts[id] || JSON.stringify(before) !== JSON.stringify(w.packs[id]) ||
          JSON.stringify(copy(change.expected)) !== JSON.stringify(w.records[id] || null)) { return false; }
      w.packs[id] = copy(next); w.records[id] = copy(change.replacement);
      w.receipts[id] = JSON.stringify({ actor: 'c' + id, profile: id, sequence: sequence });
      w.commits++;
      if (w.autosave) { w.save(id); }
      if (w.throwAfter) { throw Error('the write went in and the answer was lost'); }
      return true;
    }
  });
  w.boot = function () {
    const file = { mkdirSync() {}, readFileSync() { if (w.disk === null) { throw Object.assign(Error('missing'), { code: 'ENOENT' }); } return w.disk; } };
    const box = {
      mp: mp, require: (n) => n === 'fs' ? file : n === 'path' ? path : crypto, MERCHANT_TRADING: transfer, log() {},
      setInterval: (fn) => { w.tick = fn; return 1; }, clearInterval() {},
      Date: class extends Date { static now() { return w.clock; } },
      __thornswoodCommandRoles: { staff: (id) => w.staff.has(id), playtester: (id) => id < 90 },
      __thornswoodOwnRoleFacts: (id) => ({ roles: id === GM ? ['Gamemaster'] : id === LORE ? ['Loremaster'] : ['Helper'] }),
      __thornswoodDungeonLoot: { GOLD_DESC: 'f:Skyrim.esm' },
      __thornswoodIsCouncil: (id) => id === COUNCIL,
      // The Grey Pine Company: the host's role makes its events, Ana is in it, Bo is not.
      __thornswoodOffice: { nameOf: (key) => key === PINE ? 'Grey Pine Company' : '',
        groupsWith: (id, perm) => id === HOST || id === ANA && perm === 'Read' ? [{ key: PINE, name: 'Grey Pine Company' }] : [] },
      __thornswoodStaff: { unproven: (cmd) => cmd.proven ? '' : 'unproven', nameOf: (id) => 'Character ' + id, record: (...row) => w.audits.push(row) },
      __thornswoodToProfile: (id, text) => w.said.push([id, text]),
      __thornswoodStaffWorld: { receiveRemote: (rows) => w.calls.push(...copy(rows)) },
      __thornswoodRelease: (part, fn) => { w.release = fn; },
      __thornswoodLookups: { searchThings: (q) => [SWORD].filter((r) => r.desc === q || r.name.indexOf(q) >= 0) },
      __thornswoodMerchantTrade: { withQuestInventoryMutation: (id, fn) => fn({ desc: 'c' + id, profileId: id }, () => true) }
    };
    vm.createContext(box); vm.runInContext(src, box);
    w.api = box.__thornswoodEvents;
  };
  // The server stops: every pack is what was last saved of it.
  w.crash = function () { Object.keys(w.kept).forEach((id) => { [w.packs[id], w.records[id], w.receipts[id]] = copy(w.kept[id]); w.saved[id] = w.receipts[id]; }); w.boot(); };
  w.say = (pid, ...values) => { w.api.command(pid, pid, { proven: true, text: '/event-v1 ' + JSON.stringify(values) }); return (w.said.filter((s) => s[0] === pid).pop() || [])[1]; };
  w.rows = (pid) => copy(w.api.view(pid)).rows;
  w.row = (pid, title) => w.rows(pid).filter((r) => r.title === title)[0];
  w.act = (pid, verb, title, ...more) => { const r = w.row(STAFF, title); return w.say(pid, verb, r.id, r.revision, ...more); };
  w.gold = (id) => w.packs[id].entries.filter((e) => e.baseId === GOLD).reduce((n, e) => n + e.count, 0);
  w.goldIn = () => Object.keys(w.packs).reduce((n, id) => n + w.gold(id), 0);
  w.form = (more) => Object.assign({ group: PINE, only: false, title: 'Log race', place: 'Riverwood mill', details: 'First log down wins.',
    when: w.clock + HOUR, until: w.clock + 3 * HOUR, gold: 50, places: 4 }, more);
  w.boot();
  return w;
}

// ------------------------------------------------------------------ A --
{
  const w = world(), before = w.disk;
  yes('A somebody whose role has no Events cannot send one in', /may not make events for that group/.test(w.say(ANA, 'create', w.form())) && w.disk === before);
  yes('A nor in the name of a group that is not theirs', /may not make events for that group/.test(w.say(HOST, 'create', w.form({ group: 'book:companions' }))) && w.disk === before);
  yes('A nor as staff without being staff', /may not make events for that group/.test(w.say(HOST, 'create', w.form({ staff: true, group: undefined }))) && w.disk === before);
  w.api.command(HOST, HOST, { proven: false, text: '/event-v1 ' + JSON.stringify(['create', w.form()]) });
  yes('A an unproven line does nothing', w.disk === before);
  yes('A nor without saying who it is shown to', /shown to/.test(w.say(HOST, 'create', w.form({ only: undefined }))) && w.disk === before);
  const bad = { title: '', place: ' ', details: 'x'.repeat(341), when: w.clock - 1, until: w.clock + 1, gold: 1.5, places: 0 };
  const no = Object.keys(bad).filter((k) => { w.say(HOST, 'create', w.form({ [k]: bad[k] })); return w.disk !== before; });
  yes('A a part that is missing or wrong is refused, each of them', no.length === 0, no);
  yes('A gold the host does not have is refused, with what it needs', /needs 1200 gold/.test(w.say(HOST, 'create', w.form({ gold: 300 }))) && w.disk === before && w.gold(HOST) === 1000);
  yes('A minus gold is refused', /whole gold/.test(w.say(HOST, 'create', w.form({ gold: -50 }))) && w.disk === before && w.gold(HOST) === 1000);
}

// ------------------------------------------------------------------ B --
{
  const w = world();
  w.autosave = false;
  w.say(HOST, 'create', w.form());
  yes('B the gold for every place leaves the host\'s pack', w.gold(HOST) === 800, w.gold(HOST));
  yes('B and until that pack is saved the event waits', w.row(HOST, 'Log race').state === 'paying');
  w.tick(); w.tick();
  yes('B looking again takes nothing more', w.gold(HOST) === 800 && w.commits === 1);
  w.save(HOST); w.tick();
  yes('B saved, it is with staff, and the host is told what is held', w.row(STAFF, 'Log race').state === 'pending' && w.said.some((s) => s[0] === HOST && /200 gold is held/.test(s[1])));
  w.crash(); w.tick();
  yes('B a restart after that takes nothing more', w.gold(HOST) === 800 && w.row(STAFF, 'Log race').state === 'pending');

  const lost = world();
  lost.autosave = false;
  lost.say(HOST, 'create', lost.form());
  lost.crash(); lost.tick();
  yes('B a server that stopped before the pack was saved: the gold is back in the pack and there is no event', lost.gold(HOST) === 1000 && lost.rows(STAFF).length === 0);

  const refused = world();
  refused.refuse = true;
  yes('B a pack that cannot be changed is said so, with no gold taken and no event', /no gold was taken/.test(refused.say(HOST, 'create', refused.form())) && refused.gold(HOST) === 1000 && refused.rows(STAFF).length === 0);
}

// ------------------------------------------------------------- C, D, E --
{
  const w = world();
  w.say(HOST, 'create', w.form());
  yes('C others do not see it yet', w.rows(BO).length === 0);
  yes('C the host may not approve it', /cannot be done/.test(w.act(HOST, 'approve', 'Log race')));
  yes('C nor staff who are neither Gamemaster nor Loremaster', /cannot be done/.test(w.act(STAFF, 'approve', 'Log race')) && w.row(STAFF, 'Log race').mayApprove === false);
  yes('C each of the three who may is offered it', [GM, LORE, COUNCIL].every((id) => w.row(id, 'Log race').mayApprove === true));
  yes('C the host may still change the words, not what is paid for', w.act(HOST, 'edit', 'Log race', w.form({ title: 'Log race', details: 'Two heats.', gold: 900, places: 1 })) === 'Saved.' &&
      w.row(HOST, 'Log race').details === 'Two heats.' && w.row(HOST, 'Log race').gold === 50 && w.row(HOST, 'Log race').places === 4);
  const old = w.row(STAFF, 'Log race');
  yes('C a Loremaster approves it, and the host is told', w.act(LORE, 'approve', 'Log race') === 'Approved.' && w.said.some((s) => s[0] === HOST && /is approved/.test(s[1])) && w.row(ANA, 'Log race').state === 'open');
  yes('C a press from a page that is out of date does nothing', /has changed/.test(w.say(STAFF, 'cancel', old.id, old.revision)) && w.row(ANA, 'Log race').state === 'open');
  yes('C once it is open the host cannot change it', /cannot be done/.test(w.act(HOST, 'edit', 'Log race', w.form())));

  w.act(ANA, 'signup', 'Log race'); w.act(BO, 'signup', 'Log race'); w.act(ANA, 'signup', 'Log race');
  yes('D two signed up, and once each', w.row(ANA, 'Log race').count === 2 && w.row(ANA, 'Log race').joined === true && w.row(HOST, 'Log race').joined === false);
  yes('D who is on the list is for staff', w.row(ANA, 'Log race').members === undefined && w.row(HOST, 'Log race').members === undefined && w.row(STAFF, 'Log race').members.length === 2);
  w.act(GM, 'signup', 'Log race'); w.act(LORE, 'signup', 'Log race');
  yes('D past the last place nobody gets in', /Every place is taken/.test(w.act(COUNCIL, 'signup', 'Log race')) && w.row(STAFF, 'Log race').count === 4);
  w.act(LORE, 'withdraw', 'Log race');
  yes('D and a place left is free again', w.row(STAFF, 'Log race').count === 3 && /You are going/.test(w.act(COUNCIL, 'signup', 'Log race')));

  yes('E nothing is paid before it starts', /cannot be done/.test(w.act(STAFF, 'reward', 'Log race', [[ANA, 1]])) && w.gold(ANA) === 0);
  yes('E staff can start it early, and it keeps its length', w.act(STAFF, 'start', 'Log race') === 'Started.' && w.row(STAFF, 'Log race').when === w.clock && w.row(STAFF, 'Log race').until === w.clock + 2 * HOUR);
  yes('E the host cannot press the pay button', /cannot be done/.test(w.act(HOST, 'reward', 'Log race', [[ANA, 1]])));
  yes('E nobody who did not sign up can be paid, nor anybody twice in one go', /from the sign-ups/.test(w.act(STAFF, 'reward', 'Log race', [[HOST, 1]])) &&
      /from the sign-ups/.test(w.act(STAFF, 'reward', 'Log race', [[ANA, 1], [ANA, 2]])) && w.gold(ANA) === 0);
  w.online = w.online.filter((id) => id !== BO);
  w.autosave = false;
  w.act(STAFF, 'reward', 'Log race', [[ANA, 1], [BO, 2]]);
  yes('E who came and is on has their 50', w.gold(ANA) === 50 && w.row(ANA, 'Log race').came === true && w.row(ANA, 'Log race').finished === 1);
  yes('E the host has the two places nobody was paid for back', w.gold(HOST) === 900, w.gold(HOST));
  yes('E who is away is still owed it, and their Purse page can say so', w.gold(BO) === 0 && JSON.stringify(w.api.owed(BO)) === JSON.stringify([{ gold: 50, from: 'Log race' }]));
  yes('E who signed up and did not come gets nothing', w.gold(GM) === 0 && w.row(GM, 'Log race').came === false);
  yes('E it cannot be paid a second time', /cannot be done/.test(w.act(STAFF, 'reward', 'Log race', [[ANA, 1]])));
  w.tick(); w.tick();
  yes('E looking again pays nobody again', w.gold(ANA) === 50 && w.gold(HOST) === 900);
  w.save(ANA);
  w.crash(); w.tick();
  yes('E a stopped server: Ana\'s pack was saved and she is not paid again, the host\'s was not and he is', w.gold(ANA) === 50 && w.gold(HOST) === 900, [w.gold(ANA), w.gold(HOST)]);
  w.save(HOST); w.tick();
  w.online.push(BO); w.refuse = true; w.tick();
  yes('E back on with a pack that cannot be changed just then, it waits', w.gold(BO) === 0 && w.api.owed(BO).length === 1);
  w.refuse = false; w.throwAfter = true; w.tick();
  yes('E and is paid once when it can, also when the answer to the write is lost', w.gold(BO) === 50);
  w.throwAfter = false; w.tick(); w.save(BO); w.tick(); w.tick();
  yes('E and told, once', w.gold(BO) === 50 && w.api.owed(BO).length === 0 && w.said.filter((s) => s[0] === BO && /You have 50 gold from Log race/.test(s[1])).length === 1);
  yes('E not one coin was made or lost', w.goldIn() === 1000, w.goldIn());
  yes('E the pay is on the staff record with who came', w.audits.some((r) => /reward: Log race/.test(JSON.stringify(r)) && JSON.stringify(r).indexOf('"came":[3,4]') >= 0));
}

// ------------------------------------------------------------------ F --
{
  const w = world();
  w.say(HOST, 'create', w.form());
  w.act(HOST, 'cancel', 'Log race'); w.tick();
  yes('F a host who cancels gets every coin back', w.gold(HOST) === 1000 && w.row(HOST, 'Log race').state === 'cancelled');
  w.say(HOST, 'create', w.form({ title: 'Second try' })); w.act(GM, 'approve', 'Second try'); w.act(ANA, 'signup', 'Second try');
  w.act(STAFF, 'cancel', 'Second try'); w.tick();
  yes('F and when staff do, with nobody paid', w.gold(HOST) === 1000 && w.gold(ANA) === 0 && w.api.owed(HOST).length === 0);
  yes('F and it cannot be cancelled for more', /cannot be done/.test(w.act(HOST, 'cancel', 'Second try')) && w.gold(HOST) === 1000);
  w.say(HOST, 'create', w.form({ title: 'Free talk', gold: 0 })); w.act(GM, 'approve', 'Free talk'); w.act(ANA, 'signup', 'Free talk');
  w.clock += 4 * HOUR; w.tick();
  yes('F an event with nothing to give is over by itself, and who signed up was there', w.row(ANA, 'Free talk').state === 'done' && w.row(ANA, 'Free talk').came === true);
}

// ------------------------------------------------------------------ G --
{
  const w = world(), form = (more) => w.form(Object.assign({ staff: true }, more));
  yes('G an event of staff\'s own is up at once, and takes nobody\'s gold', w.say(STAFF, 'create', form({ item: { desc: SWORD.desc, count: 2 } })) === 'The event is up.' && w.gold(STAFF) === 0);
  w.act(ANA, 'signup', 'Log race'); w.act(STAFF, 'signup', 'Log race'); w.act(STAFF, 'start', 'Log race');
  yes('G nobody gives themselves a reward', /Another staff member/.test(w.act(STAFF, 'reward', 'Log race', [[STAFF, 1]])) && w.gold(STAFF) === 0);
  w.act(STAFF2, 'reward', 'Log race', [[ANA, 1]]);
  yes('G it makes the gold, and gives the goods with it', w.gold(ANA) === 50 && w.packs[ANA].entries.some((e) => e.baseId === 0x12eb7 && e.count === 2) && w.goldIn() === 1050);
  yes('G nothing goes back to anybody', w.api.owed(STAFF).length === 0 && w.gold(STAFF) === 0);
  yes('G over 1,000 each waits for the Council', /waits for the Council/.test(w.say(STAFF, 'create', form({ title: 'Big one', gold: 1001 }))) && w.row(STAFF, 'Big one').state === 'pending');
  yes('G which a Gamemaster is not', /cannot be done/.test(w.act(GM, 'approve', 'Big one')) && w.act(COUNCIL, 'approve', 'Big one') === 'Approved.');
  w.say(STAFF, 'create', form({ title: 'Raised', gold: 1000 }));
  w.act(STAFF, 'edit', 'Raised', form({ title: 'Raised', gold: 5000 }));
  yes('G and an open one raised over it goes back to the Council', w.row(STAFF, 'Raised').state === 'pending' && w.row(STAFF, 'Raised').gold === 5000);
  yes('G a group\'s event has no goods', (w.say(HOST, 'create', w.form({ title: 'With goods', item: { desc: SWORD.desc, count: 5 } })), w.row(STAFF, 'With goods').item === null));
  yes('G gold is not goods', /Choose an item/.test(w.say(STAFF, 'create', form({ title: 'x', item: { desc: 'f:Skyrim.esm', count: 1000 } }))));
}

// ------------------------------------------------------------------ H --
{
  const w = world();
  w.say(HOST, 'create', w.form({ when: w.clock + DAY + HOUR, until: w.clock + DAY + 2 * HOUR })); w.act(GM, 'approve', 'Log race');
  w.tick();
  yes('H nothing is said more than a day before', w.calls.length === 0);
  w.clock += HOUR + 60000; w.tick(); w.tick();
  yes('H the day before it is said, under one id however often it is handed over', w.calls.length === 2 && w.calls[0].id === w.calls[1].id && w.calls[0].text === 'Tomorrow at this time: Log race, Riverwood mill.');
  w.clock += DAY - 9 * 60000; w.calls.length = 0; w.tick();
  yes('H and ten minutes before, under another', w.calls.length === 1 && /^In ten minutes: Log race/.test(w.calls[0].text));

  // A register from before this one: an item for each, promised or given, and no gold.
  const id = 'e' + 'a'.repeat(24);
  const first = { version: 1, events: [{ id: id, owner: HOST, host: 'Grey Pine Company', title: 'Old meeting', place: 'Riften', details: 'At the gate.', when: 1800000000000 - HOUR, revision: 4, state: 'open',
    members: [{ pid: ANA, name: 'Ana', reward: { desc: SWORD.desc, name: SWORD.name, count: 3, state: 'pending', by: STAFF } }, { pid: BO, name: 'Bo', reward: null }] }] };
  const kept = world(JSON.stringify(first));
  yes('H the first register is carried over once, on the disk', JSON.parse(kept.disk).version === 2 && kept.row(STAFF, 'Old meeting').count === 2);
  kept.tick(); kept.tick();
  yes('H and a reward it had promised is given, once', kept.packs[ANA].entries.filter((e) => e.baseId === 0x12eb7).reduce((n, e) => n + e.count, 0) === 3 && kept.packs[BO].entries.length === 0);
  const landed = world(JSON.stringify(first));
  landed.records[ANA] = [id]; landed.save(ANA); landed.tick(); landed.tick();
  yes('H one the pack already holds is not given again', landed.packs[ANA].entries.length === 0 && landed.api.owed(ANA).length === 0);

  const gone = world();
  gone.say(HOST, 'create', gone.form()); gone.act(GM, 'approve', 'Log race'); gone.act(ANA, 'signup', 'Log race'); gone.act(BO, 'signup', 'Log race');
  const r1 = gone.release({ profile: (id) => id === ANA });
  yes('H a deleted character is off the list', r1.saved && r1.counts.signups === 1 && gone.row(STAFF, 'Log race').count === 1);
  const r2 = gone.release({ profile: (id) => id === HOST });
  yes('H and a deleted host\'s event is gone', r2.saved && r2.counts.events === 1 && gone.rows(STAFF).length === 0);

  const full = world();
  full.say(HOST, 'create', full.form({ title: 'First' }));
  const text = full.disk; full.failSave = true;
  yes('H a file that cannot be written: said, nothing taken, and nothing more is allowed', /could not save/.test(full.say(HOST, 'create', full.form({ title: 'Next' }))) &&
      full.gold(HOST) === 800 && full.disk === text && (full.say(HOST, 'cancel', full.row(STAFF, 'First').id, full.row(STAFF, 'First').revision), full.row(STAFF, 'First').state === 'pending'));
  const broken = world('{"version":2,"events":[{}],"payments":[]}');
  yes('H a file that cannot be read is left as it is', /cannot be read/.test(broken.say(STAFF, 'create', broken.form({ staff: true }))) && broken.disk === '{"version":2,"events":[{}],"payments":[]}');
}

// ------------------------------------------------------------------ I --
{
  const w = world();
  w.say(HOST, 'create', w.form({ only: true })); w.act(GM, 'approve', 'Log race');
  yes('I one for the group alone reaches the group, by its name', (w.row(ANA, 'Log race') || {}).host === 'Grey Pine Company' && w.row(ANA, 'Log race').only === true && !w.row(ANA, 'Log race').mine);
  yes('I and nobody outside it, who cannot sign up by its number either', w.rows(BO).length === 0 && /cannot be done/.test(w.act(BO, 'signup', 'Log race')));
  w.act(ANA, 'signup', 'Log race');
  yes('I somebody in it can', w.row(ANA, 'Log race').joined === true);
  w.clock += HOUR - 5 * 60000; w.tick();
  yes('I and it is not announced to the world or Discord', w.calls.length === 0);
  yes('I a role without Events cannot cancel it', /cannot be done/.test(w.act(ANA, 'cancel', 'Log race')));
  w.say(HOST, 'create', w.form({ title: 'Open day' })); w.act(GM, 'approve', 'Open day');
  yes('I one for everybody is by who sent it in, and does not say there is a group', w.row(BO, 'Open day').host === 'Character ' + HOST && !/pine/i.test(JSON.stringify(w.row(BO, 'Open day'))));
  w.clock += HOUR - 5 * 60000; w.tick();
  yes('I and neither does what is announced', w.calls.length === 1 && w.calls[0].name === 'Character ' + HOST && !/pine/i.test(JSON.stringify(w.calls)));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
