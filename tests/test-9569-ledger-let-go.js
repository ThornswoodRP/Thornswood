'use strict';
/*
  test-9569-ledger-let-go.js

  #9569, revision 7. ONE-TIME: delete with letGoOfRevision7Traders in
  game/gamemode/npc-merchant-purses.ts in the next release.

  Revision 7 took 97 traders out of the guild's history (#10739), all placed
  by mods the collection dropped, and the saved ledgers of Main and Dev still
  had an entry for each, so the start refused them ("Saved merchant ledger
  manifest cannot be verified") and the server closed itself. Measured on
  both servers on 29 Dec 2026: 88 null, 9 with only the starting purse of
  250 and no stock (5 of Main's also carry revision and spoilClock), nothing
  naming a character. This checks, over a ledger of that shape:
    - the start lets the 97 go, once, saves the ledger of the 160, and says so;
    - the next start reads that ledger and saves nothing;
    - an entry of a dropped mod that names a character (a trade under way, a
      supply wait, a commission or its cooling down, quest work) stops the
      start, by name;
    - an entry the history does not name of a mod revision 7 kept is still
      refused, and so is a damaged entry of a dropped mod;
    - the WHOLE gamemode starts over a Dev world holding that ledger (the
      stand-in server, with the content build laid), its NPCs and guild work
      start, the ledger on disk is the 160 after it, and a restart starts
      again and lets nothing more go.
*/
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const roster = require('../game/data/merchant-roster.json');
const standInEngine = require('./stand-in-engine');
let passed = 0, failed = 0;
function check(name, ok) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name);
  if (ok) passed++; else failed++;
}
function throwsLike(name, fn, re) {
  try { fn(); check(name + ' (it did not stop)', false); }
  catch (e) { check(name, re.test(String(e && e.message))); if (!re.test(String(e && e.message))) console.log('  said: ' + (e && e.message)); }
}
const copy = (v) => JSON.parse(JSON.stringify(v));
const source = fs.readFileSync(path.join(__dirname, '..', 'game', 'gamemode.js'), 'utf8');
const logged = [];
const context = { Map, Set, Number, JSON, require, console: { log: (line) => logged.push(String(line)) } };
vm.createContext(context);
vm.runInContext(source.slice(source.indexOf('// NPC MERCHANT PURSES BEGIN'), source.indexOf('// NPC MERCHANT PURSES END')), context);

// The 97 references 10739 took out of the history, and the 9 that held a purse.
const GONE = ["ab16:AnotherOakwood.esp", "a553:AnotherOakwood.esp", "aadd:AnotherOakwood.esp", "41dae:AnotherOakwood.esp", "a547:AnotherOakwood.esp", "109aa9:Arena - Markarth Side.esp", "13bffc:Arena - Markarth Side.esp", "a3d26:Arena - Markarth Side.esp", "136edc:Arena - Markarth Side.esp", "c7596:Arena - Markarth Side.esp", "b818d:Arena - Markarth Side.esp", "13c008:Arena - Markarth Side.esp", "b818c:Arena - Markarth Side.esp", "127bb6:Arena - Markarth Side.esp", "bd300:Arena - Markarth Side.esp", "e24:JKs Skyrim.esp", "418a:JKs Skyrim.esp", "6311:JKs Skyrim.esp", "33a2:JKs Skyrim.esp", "e1c1:JKs Skyrim.esp", "24004:JKs Skyrim.esp", "3a22:JKs Skyrim.esp", "72c89:North Keep.esp", "6d8e8:North Keep.esp", "684a1:North Keep.esp", "6d8e9:North Keep.esp", "922b:OarsRest.esp", "33b45:OarsRest.esp", "9226:OarsRest.esp", "8759:OarsRest.esp", "542f:OarsRest.esp", "8755:OarsRest.esp", "8751:OarsRest.esp", "ffe0:Populated Cities Towns Villages Legendary.esp", "9ea8:Populated Cities Towns Villages Legendary.esp", "e897:Populated Cities Towns Villages Legendary.esp", "1000a:Populated Cities Towns Villages Legendary.esp", "eee8:Populated Cities Towns Villages Legendary.esp", "e899:Populated Cities Towns Villages Legendary.esp", "eee9:Populated Cities Towns Villages Legendary.esp", "e2d9:Populated Cities Towns Villages Legendary.esp", "fffe:Populated Cities Towns Villages Legendary.esp", "fff0:Populated Cities Towns Villages Legendary.esp", "eee3:Populated Cities Towns Villages Legendary.esp", "fff2:Populated Cities Towns Villages Legendary.esp", "9eae:Populated Cities Towns Villages Legendary.esp", "b4a3:Populated Cities Towns Villages Legendary.esp", "a453:Populated Cities Towns Villages Legendary.esp", "ffec:Populated Cities Towns Villages Legendary.esp", "e898:Populated Cities Towns Villages Legendary.esp", "e2d7:Populated Cities Towns Villages Legendary.esp", "160715:Riften Expansion.esp", "179c40:Riften Expansion.esp", "1e9f93:Riften Expansion.esp", "1e9f92:Riften Expansion.esp", "31efc3:Riften Expansion.esp", "5cc07:SkyrimSewers.esp", "5cbf8:SkyrimSewers.esp", "60752:SkyrimSewers.esp", "5d1b8:SkyrimSewers.esp", "1021:Solitude Arena.esp", "d587:The Great City of Solitude.esp", "8c5a:The Great City of Solitude.esp", "1aa35:The Great City of Solitude.esp", "1d503:The Great City of Solitude.esp", "6c730:WindhelmSSE.esp", "a4982:WindhelmSSE.esp", "149aca:WindhelmSSE.esp", "4d53e:WindhelmSSE.esp", "16d752:WindhelmSSE.esp", "2214de:WindhelmSSE.esp", "52e7f:WindhelmSSE.esp", "207af8:WindhelmSSE.esp", "52e81:WindhelmSSE.esp", "4d594:WindhelmSSE.esp", "15cfcd:WindhelmSSE.esp", "80c74:WindhelmSSE.esp", "172ca7:WindhelmSSE.esp", "135227:WindhelmSSE.esp", "4d593:WindhelmSSE.esp", "80c5e:WindhelmSSE.esp", "80c73:WindhelmSSE.esp", "a4910:WindhelmSSE.esp", "3abab:aaaGraniteHill.esp", "68b0:aaaGraniteHill.esp", "7e5b:aaaGraniteHill.esp", "3abac:aaaGraniteHill.esp", "3fcce:aaaGraniteHill.esp", "5f3a5c:aaaGraniteHill.esp", "5f3a63:aaaGraniteHill.esp", "21612:aaaGraniteHill.esp", "8472:aaaGraniteHill.esp", "1939ba:aaaGraniteHill.esp", "5d16:aaaGraniteHill.esp", "3abad:aaaGraniteHill.esp", "2b82e:aaaGraniteHill.esp", "44dd7:aaaGraniteHill.esp"];
const HELD = ["b818d:Arena - Markarth Side.esp", "13c008:Arena - Markarth Side.esp", "e24:JKs Skyrim.esp", "33a2:JKs Skyrim.esp", "3a22:JKs Skyrim.esp", "72c89:North Keep.esp", "b4a3:Populated Cities Towns Villages Legendary.esp", "31efc3:Riften Expansion.esp", "1939ba:aaaGraniteHill.esp"];
const MAIN_EXTRA = ['e24:JKs Skyrim.esp', '33a2:JKs Skyrim.esp', '3a22:JKs Skyrim.esp', '31efc3:Riften Expansion.esp', '1939ba:aaaGraniteHill.esp'];
check('the history names none of the 97', GONE.every((r) => !roster.history.some(([ref]) => ref === r)) && GONE.length === 97);

const ids = new Map(roster.history.map(([ref], i) => [ref, i + 1]));
const data = { keep: roster.merchants.map((row) => [row.reference, row.base, null, null, null, null, 'trader']),
  merchantHistory: roster.history, merchantRoster: { version: 1, worldMode: 'alpha' } };
const native = standInEngine({ makeProperty() {}, getIdFromDesc: (d) => ids.get(d), getNpcAIState: () => ({ isHuman: false, profileId: 0 }),
  get: (id, key) => (key === 'baseDesc' ? roster.history.find(([ref]) => ids.get(ref) === id)[1] : undefined), set() {} });

// A ledger as the servers hold it: the 160 as the alpha reset wrote them, and the 97.
function savedLedger(server) {
  const entries = {};
  for (const [ref, base] of roster.history) entries[ref] = roster.merchants.some((m) => m.reference === ref) ?
    { version: 1, reference: ref, base, revision: 0, purse: 250, stock: [], supply: {} } : null;
  for (const ref of GONE) {
    if (!HELD.includes(ref)) { entries[ref] = null; continue; }
    const row = { version: 1, reference: ref, base: '1:Skyrim.esm', purse: 250, stock: [] };
    if (server === 'main' && MAIN_EXTRA.includes(ref)) Object.assign(row, { revision: 3, spoilClock: 1798500000000 });
    entries[ref] = row;
  }
  return { version: 2, entries };
}
function start(ledger) {
  const disk = { doc: ledger, saves: 0 };
  const storage = { load: () => copy(disk.doc), durable: true, namespace: {}, save: (next) => { disk.saves++; disk.doc = copy(next); return true; } };
  const service = context.createNpcMerchantPurses(native, copy(data), storage);
  service.shutdown();
  return disk;
}

for (const server of ['dev', 'main']) {
  logged.length = 0;
  const disk = start(savedLedger(server));
  check(server + ': the start lets the 97 go and saves once', disk.saves === 1);
  check(server + ': the saved ledger names the 160 of the history and nothing else',
    Object.keys(disk.doc.entries).length === roster.history.length && roster.history.every(([ref]) => ref in disk.doc.entries));
  check(server + ': every kept entry is as it was', roster.history.every(([ref]) => JSON.stringify(disk.doc.entries[ref]) === JSON.stringify(savedLedger(server).entries[ref])));
  check(server + ': the start says how many went', logged.some((l) => /let go of 97 traders/.test(l)));
  const again = start(disk.doc);
  check(server + ': the next start saves nothing', again.saves === 0);
}

const owed = [
  ['a trade under way', (s) => { s.pending = { kind: 'buy' }; }],
  ['a supply wait', (s) => { s.supply = { '[4278190081,7,"x"]': 1 }; }],
  ['a commission', (s) => { s.commissions = { v: 1, serial: 1, held: { '["[1,\\"\\",7]","q-x"]': {} }, cool: {} }; }],
  ['a commission', (s) => { s.commissions = { v: 1, serial: 1, held: {}, cool: { '["[1,\\"\\",7]","q-x"]': 1 } }; }],
  ['quest work', (s) => { s.giver = { at: 1 }; }],
];
for (const [what, change] of owed) {
  const ledger = savedLedger('dev');
  change(ledger.entries['e24:JKs Skyrim.esp']);
  let saves = 0;
  throwsLike('a dropped trader holding ' + what + ' of a character stops the start, by name',
    () => context.createNpcMerchantPurses(native, copy(data), { load: () => copy(ledger), durable: true, namespace: {}, save: () => { saves++; return true; } }),
    new RegExp('e24:JKs Skyrim\\.esp is of a mod revision 7 dropped but holds ' + what));
  check('  and nothing was saved', saves === 0);
}
{
  const ledger = savedLedger('dev');
  ledger.entries['dead:Skyrim.esm'] = null;
  throwsLike('an entry the history does not name, of a mod revision 7 kept, is still refused',
    () => context.createNpcMerchantPurses(native, copy(data), { load: () => copy(ledger), durable: true, namespace: {}, save: () => true }),
    /manifest cannot be verified/);
}
{
  const ledger = savedLedger('dev');
  ledger.entries['b4a3:Populated Cities Towns Villages Legendary.esp'] = { version: 1, reference: 'b4a3:Skyrim.esm', purse: 250, stock: [] };
  throwsLike('a damaged entry of a dropped mod is refused',
    () => context.createNpcMerchantPurses(native, copy(data), { load: () => copy(ledger), durable: true, namespace: {}, save: () => true }),
    /b4a3:Populated Cities Towns Villages Legendary\.esp cannot be verified/);
}
// The whole start, over a Dev world that holds the ledger as Dev does.
{
  const standIn = require('./stand-in-server.js');
  const doc = savedLedger('dev');
  doc.sha256 = require('node:crypto').createHash('sha256').update(JSON.stringify([doc.version, doc.entries])).digest('hex');
  const w = standIn.world({ name: 'ledger-let-go', settings: { thornswoodServer: 'dev' },
    files: { 'private/merchant-ledger.json': doc, 'private/merchant-ledger.initialized': '1' } });
  check('the whole gamemode starts over Dev\'s ledger' + (w.boot() ? '' : ': ' + String(w.loadError()).split('\n')[0]), w.loaded());
  w.run(60000);
  const npcs = w.logged(/NPC server runtime failed to start/), quests = w.logged(/custom quests failed to start/);
  check('its NPCs start' + (npcs.length ? ': ' + npcs[0] : ''), npcs.length === 0);
  check('its guild work starts' + (quests.length ? ': ' + quests[0] : ''), quests.length === 0);
  check('it says it let the 97 go', w.logged(/let go of 97 traders/).length === 1);
  const after = w.readPrivate('merchant-ledger.json');
  check('the ledger on disk names the 160 of the history after it',
    !!after && Object.keys(after.entries).length === roster.history.length && GONE.every((r) => !(r in after.entries)));
  const r = w.restart();
  w.run(60000);
  check('a restart starts again', r.loaded && w.logged(/NPC server runtime failed to start/).length === 0);
  check('and lets nothing more go', w.logged(/let go of 97 traders/).length === 1);
  w.done();
}
console.log(passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
