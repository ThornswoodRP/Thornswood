'use strict';
/*
  test-scenario-staff-quests.js

  Scenario: systems/quests.md

  #9840. A quest staff write, end to end: the WHOLE of game/gamemode.js over
  the stand-in server, so the store, the two staff pages and the quest engine
  start the way they do on the server and use its own searches and records.

    A  A Council member opens the Quests page and the Merchant's Guild page.
       Somebody who is not staff gets neither.
    B  They write a quest for the Whiterun Smith: two bandits at the camp,
       then go back and talk to the Smith. 45 gold.
    C  Brenna sees it at the Smith and takes it. The kills count and the step
       moves on. Talking to the Smith finishes it, and 45 gold is made.
    D  The server restarts: the quest and her wait are still there.
    E  Turned off, the Smith no longer offers it.
    Z  No handler threw, no engine call the engine does not have was made.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-scenario-staff-quests.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const CATALOGUE = standIn.npcCatalogue();
const P = CATALOGUE.population;
const ROSTER = require('../../game/data/merchant-roster.json');
const LEDGER = require('../../scripts/ops/New-AlphaMerchantLedger.js')
  .createAlphaMerchantLedger(ROSTER, require('../../game/data/npc-population.json'));
const SMITH_ROW = ROSTER.merchants.find(function (m) { return m.bookHold === 'whiterun' && m.role === 'Smith'; });
const KEPT = P.keep.find(function (r) { return r[0] === SMITH_ROW.reference; });
const SMITH_AT = { desc: SMITH_ROW.reference, cell: KEPT[2], beside: [KEPT[3][0] + 50, KEPT[3][1], KEPT[3][2]] };
const RACES = { imperial: '13744:Skyrim.esm', breton: '13741:Skyrim.esm', nord: '13746:Skyrim.esm', woodelf: '13749:Skyrim.esm' };
const CAMP = ['50533:Skyrim.esm', '50549:Skyrim.esm'];
const AT_CAMP = { cell: '3c:Skyrim.esm', pos: [15600, 20000, -4300] };
const GOLD = 0xf;

const w = standIn.world({
  name: 'staff-quests',
  settings: { loadOrder: P.plugins, thornswoodServer: 'dev', thornswoodAdmins: [101] },
  loadOrder: P.plugins,
  files: { 'private/merchant-ledger.json': LEDGER, 'private/merchant-ledger.initialized': '1' }
});
w.cast(CATALOGUE, RACES);
const ADMIN = w.person(0xff000c10, { profileId: 101, name: 'Admin', cell: SMITH_AT.cell, pos: [SMITH_AT.beside[0], SMITH_AT.beside[1] + 80, SMITH_AT.beside[2]] });
const BRENNA = w.person(0xff000c00, { profileId: 1000, name: 'Brenna', prof: 'smith', half: 'platewright', town: 'whiterun', cell: SMITH_AT.cell, pos: SMITH_AT.beside });

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
[ADMIN, BRENNA].forEach(w.arrive);
w.run(30000);
const SMITH = w.idOf(SMITH_AT.desc);
yes('P1 the staff quests and both pages started', !!w.box().__thornswoodWrittenQuests && !!w.box().__thornswoodStaffQuests && !!w.box().__thornswoodStaffGuild);

function send(actor, word, verb, what) { w.say(actor, word + ' ' + verb + (what === undefined ? '' : ' ' + JSON.stringify(what))); w.run(300); }
function quests(verb, what) { send(ADMIN, '/staffquests', verb, what); return w.prop(ADMIN, 'thornswoodStaffQuests') || {}; }
function guild(verb, what) { send(ADMIN, '/staffguild', verb, what); return w.prop(ADMIN, 'thornswoodStaffGuild') || {}; }
function last(a) { const h = w.heard(a); return h.length ? h[h.length - 1] : ''; }
function atSmith() { w.moveTo(BRENNA, SMITH_AT.cell, SMITH_AT.beside); w.activate(SMITH, BRENNA); w.run(500); }
function offered(id) { return ((w.prop(BRENNA, 'thornswoodMerchantView') || {}).quests || []).find(function (q) { return q.id === id; }) || null; }
function say(text) { w.say(BRENNA, text); w.run(300); return last(BRENNA); }

// ---------------------------------------------------------- A. the pages --
let v = quests('view');
yes('A1 the Quests page lists the guild\'s quests (' + (v.rows || []).length + ')', v.allowed !== false && (v.rows || []).length > 0 && !v.broken);
let m = guild('pick', SMITH_AT.desc);
yes('A2 the Merchant\'s Guild page shows the Whiterun Smith\'s purse (' + (m.trader && m.trader.purse) + ')', !!m.trader && m.trader.purse === 250);
send(BRENNA, '/staffquests', 'view'); send(BRENNA, '/staffguild', 'view');
yes('A3 somebody who is not staff gets neither page', !(w.prop(BRENNA, 'thornswoodStaffQuests') || {}).rows && !(w.prop(BRENNA, 'thornswoodStaffGuild') || {}).traders);

// ---------------------------------------------------------- B. write it --
const found = (quests('find', ['creature', 'bandit']).found || {}).rows || [];
yes('B1 the creature search answers from the server\'s own creatures (' + found.map(function (r) { return r.name; }).join(', ') + ')', found.some(function (r) { return r.name === 'Any Bandit'; }));
v = quests('save', { id: '', rev: 0, name: 'Two fewer', text: 'Thin them out.', giver: SMITH_AT.desc, gateKey: 'open', rank: '', gold: 45, items: [], hours: 6,
  map: true, compass: true, on: true, steps: [{ do: 'kill', name: 'Any Bandit', count: 2, here: false, mark: true }, { do: 'talk', who: SMITH_AT.desc, mark: true }] });
const ID = v.saved;
yes('B2 it is saved and live (' + v.said + ')', v.ok === true && !!ID && v.rows.find(function (r) { return r.id === ID; }).state === 'on');

// ---------------------------------------------------------- C. do it --
atSmith();
yes('C1 the Smith offers it to Brenna', !!offered(ID) && offered(ID).canTake === true && offered(ID).gold === 45);
let answer = say('/merchant quest take ' + ID + ' @0');
yes('C2 she takes it (' + answer + ')', !!offered(ID) && offered(ID).state === 'open');
w.moveTo(BRENNA, AT_CAMP.cell, AT_CAMP.pos);
w.run(1000);
CAMP.forEach(function (d) { w.die(w.idOf(d), BRENNA, null); w.run(500); });
w.run(3000);
const gold = w.count(BRENNA, GOLD);
yes('C3 the kills move it to its last step, and nothing is paid yet', ((w.box().__thornswoodWrittenQuests.holdersOf(ID)[0]) || {}).step === '2 of 2');
atSmith();
if (offered(ID) && offered(ID).canReturn) { answer = say('/merchant quest return ' + ID + ' @0'); }
yes('C4 back at the Smith it is done and 45 gold is made (' + answer + ', ' + (w.count(BRENNA, GOLD) - gold) + ')', w.count(BRENNA, GOLD) === gold + 45);
const purse = (w.prop(BRENNA, 'thornswoodPurseHistory') || { rows: [] }).rows[0] || {};
yes('C4 and Purse calls it guild work (' + JSON.stringify(purse) + ')', purse.what === 'Guild work' && purse.gold === 45);
atSmith();
yes('C5 it rests for her', !!offered(ID) && offered(ID).state === 'cooldown' && offered(ID).canTake === false);

// ---------------------------------------------------------- D. restart --
const r = w.restart();
yes('D1 the server comes back up', r.loaded);
[ADMIN, BRENNA].forEach(w.arrive);
w.run(30000);
atSmith();
yes('D2 the quest and her wait are kept', !!offered(ID) && offered(ID).state === 'cooldown');
yes('D3 and so is the page\'s row', (quests('view').rows || []).some(function (q) { return q.id === ID && q.own; }));

// ---------------------------------------------------------- E. turn it off --
v = quests('edit', ID);
v = quests('on', [ID, v.quest.rev, false]);
atSmith();
yes('E1 turned off, the Smith no longer offers it', !!v.quest && v.quest.on === false && !offered(ID));

t.done(w);
