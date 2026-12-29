'use strict';
/*
  test-9817-board-and-watching.js

  Scenario: systems/noticeboards.md
  Scenario: systems/trade.md

  #9817 and #9818. What the server gained with the approved panels, over the
  WHOLE of game/gamemode.js and the stand-in server:

    A  A Guard pins a wanted poster in the hold's name; nobody else can.
    B  A taken bounty is put back up by a guard of the hold.
    C  A proclamation stays up behind forty newer notes, and a Guard cannot
       take it down.
    D  A Steward sets every board fee in one press, and sees the takings.
    E  A job and a haul in a business's name, paid by whoever posts them,
       and only by somebody who keeps that business's prices.
    F  The price list goes on the board with its new prices, or not at all.
    G  A parcel goes up from the board (#9818).
    H  A letter you were handed is kept to read again until you delete it.
    I  Take all shown takes each row out of the drop box, once.
    K  What was picked goes in the drop box or the parcel, wherever the pack
       has moved it since, and nothing else does (#9826).
    J  Staff who may read the trade log watch a trade: the two are not told,
       the watch is on the staff record, and it closes with the trade.

  Read only, apart from its temp folders, which it removes.
*/
const fs = require('fs'), path = require('path');
const standIn = require('../../tests/stand-in-server.js');
const { attachScenarioReservation } = require('../../tests/fixtures/pack-first');
const t = standIn.checks(), yes = t.yes;
const HOLD = 'windhelm', CITY = '1691d:Skyrim.esm', SPOT = [134265.1, 35842.3, -12397.5], GOLD = 15;
const w = standIn.world({ name: '9817-board',
  settings: { thornswoodServer: 'main', thornswoodAdmins: [5000] },
  files: { 'private/allowed.json': { profiles: [1000, 1001, 2000, 3000, 4000, 5000, 6000], businessOwnerProfiles: [1000],
    accounts: { 1000: 'a', 1001: 'b', 2000: 'g', 3000: 's', 4000: 'c', 5000: 'x', 6000: 'j' },
    offices: { 2000: { guard: [HOLD] }, 3000: { steward: [HOLD] }, 4000: { court: [HOLD] }, 6000: { jarl: [HOLD] } } } } });
w.record('593b:Thornswood-Content.esp', 'ACTI');
w.record('154d0:Thornswood-Content.esp', 'CONT');
const DAGGER = w.idOf('1397e:Skyrim.esm'), BREAD = w.idOf('65c97:Skyrim.esm');
w.record('1397e:Skyrim.esm', 'WEAP', { editorId: 'IronDagger', name: 'Iron Dagger' });
w.record('65c97:Skyrim.esm', 'ALCH', { editorId: 'FoodBread01A', name: 'Bread' });
w.record('10e039:Skyrim.esm', 'ARMO', { editorId: 'dunPrisonerCuffsPlayer', name: 'Prisoner\'s Cuffs' });
w.ref(w.idOf('23592:Skyrim.esm'), { base: '1a2b3:Skyrim.esm', cell: CITY, pos: [SPOT[0] + 876, SPOT[1], SPOT[2]] });
function person(id, profileId, name, more) {
  return w.person(id, { profileId: profileId, name: name, town: HOLD, cell: CITY, pos: [SPOT[0] + (profileId % 1000 + profileId / 1000) * 20, SPOT[1], SPOT[2]],
    inventory: { entries: [{ baseId: GOLD, count: 5000 }].concat(more || []) } });
}
const BRENNA = person(0xff009000, 1000, 'Brenna', [{ baseId: DAGGER, count: 2 }, { baseId: BREAD, count: 3 }]);
const CORVIN = person(0xff009001, 1001, 'Corvin', [{ baseId: DAGGER, count: 1 }]);
const GUARD = person(0xff009002, 2000, 'Hrongar');
const STEWARD = person(0xff009003, 3000, 'Hroki');
const COURT = person(0xff009005, 4000, 'Jorleif');
const JARL = person(0xff009006, 6000, 'Brunwulf');
const ADMIN = person(0xff009004, 5000, 'Ulf');
const ALL = [BRENNA, CORVIN, GUARD, STEWARD, COURT, JARL, ADMIN];

yes('the whole gamemode loads', w.boot());
if (!w.loaded()) { t.done(w); }
attachScenarioReservation(w);
ALL.forEach(w.arrive);
w.run(30000);
const P = () => w.box().__thornswoodProperty;
const PID = { [BRENNA]: 1000, [CORVIN]: 1001, [GUARD]: 2000, [STEWARD]: 3000, [COURT]: 4000, [JARL]: 6000, [ADMIN]: 5000 };
const gold = who => w.count(who, GOLD);
const rows = () => (w.readPrivate('property.json').notices || {})[HOLD] || [];
const panel = who => P().boardPanel(who, PID[who]);
function say(who, line) { w.say(who, line); w.run(2200); return w.heard(who).at(-1) || ''; }
const post = (who, fields) => say(who, '/board-post-v1 ' + JSON.stringify(fields));
let serial = 0;
function submit(who, kind, fields) {
  const mp = w.mp(), id = (++serial).toString(16).padStart(32, '0');
  return say(who, '/board-submit-v1 ' + JSON.stringify([kind, id, HOLD, [PID[who], mp.getDescFromId(who), mp.getActorRuntimeIdentity(who)]].concat(fields)));
}
say(GUARD, '/office hold guard ' + HOLD);
say(STEWARD, '/office hold steward ' + HOLD);
say(COURT, '/office hold court ' + HOLD);
say(JARL, '/office hold jarl ' + HOLD);
w.run(8000);
yes('the guard and the Steward hold their offices', panel(GUARD).guard === true && panel(STEWARD).steward === true);

yes('the board has the paper that names the hold\'s active dungeons, from the rumours', (function () {
  const R = w.box().__thornswoodDungeonRumours;
  return Array.isArray(panel(BRENNA).trouble) && JSON.stringify(panel(BRENNA).trouble) === JSON.stringify(R.trouble(HOLD));
})());

// ------------------------------------------------------------ A. wanted
let had = gold(BRENNA);
let said = post(BRENNA, ['wanted', 75, 'Hjalti', 'Took three horses.', HOLD, true]);
yes('A1 somebody who is no guard cannot pin a wanted poster, and pays nothing (' + said + ')', rows().length === 0 && gold(BRENNA) === had);
had = gold(JARL);
said = post(JARL, ['wanted', 75, 'Hjalti', 'Took three horses.', HOLD, true]);
yes('A1b nor can the hold\'s own Jarl (' + said + ')', P().isJarlOf(6000, HOLD) === true && rows().length === 0 && gold(JARL) === had);
had = gold(GUARD);
post(GUARD, ['wanted', 75, 'Hjalti', 'Took three horses.', HOLD, true]);
const bounty = rows()[0] || {};
yes('A2 a guard pins one, in the hold\'s name, for the board\'s fee and no reward held',
  bounty.wanted === true && bounty.alive === true && bounty.bounty === 75 && /Guard$/.test(bounty.name) && gold(GUARD) === had - 30);
yes('A3 the board says it is for them alive', panel(BRENNA).wall[0].alive === true && panel(BRENNA).wall[0].reward === 75);

// ------------------------------------------------------------ B. reopen
say(CORVIN, '/take 1');
yes('B1 a taken bounty names nobody to somebody without an office, and who it was to a guard',
  panel(BRENNA).wall[0].taken === 'Taken' && panel(GUARD).wall[0].taken === 'Corvin');
const reopen = '/board reopen ' + HOLD + ' 1 ' + bounty.at;
say(CORVIN, reopen);
yes('B2 whoever took it cannot put it back up that way', rows()[0].taken === 1001);
say(GUARD, '/board reopen ' + HOLD + ' 1 ' + (bounty.at + 1));
yes('B3 nor does a stale paper', rows()[0].taken === 1001);
say(GUARD, reopen);
yes('B4 a guard does, and it is open again', !rows()[0].taken && !rows()[0].down && w.heard(CORVIN).some(m => /back on the board/.test(m)));

// ------------------------------------------------------- C. proclamation
post(COURT, ['proclamation', 0, 'Curfew', 'Nobody out after the tenth bell.', HOLD, 7]);
const law = rows().length;
yes('C1 the court posts a proclamation', !!rows()[law - 1].office);
for (let i = 0; i < 41; i++) { w.say(CORVIN, '/notice Note ' + i + ' :: Words ' + i); w.run(400); }
w.run(4000);
let wall = panel(BRENNA).wall;
yes('C2 forty newer notes are up and the proclamation still shows, with the rest counted as older',
  rows().length === law + 41 && wall.length === 41 && wall.some(r => r.n === law && r.office) && panel(BRENNA).older === 2);
const lawLine = '/board-unpin-v1 ' + JSON.stringify([HOLD, law, rows()[law - 1].at]);
say(GUARD, lawLine);
yes('C3 a Guard cannot take the court\'s paper down', !rows()[law - 1].down);
say(STEWARD, lawLine);
yes('C4 the Steward can', !!rows()[law - 1].down);

// --------------------------------------------------- D. fees and takings
say(BRENNA, '/board fees ' + HOLD + ' 1,1,1,1,1');
yes('D1 nobody but the Steward sets the fees', panel(BRENNA).fees.notice === 20);
say(STEWARD, '/board fees ' + HOLD + ' 5,6,7,8');
yes('D2 a list short of one fee sets none', panel(STEWARD).fees.notice === 20);
say(STEWARD, '/board fees ' + HOLD + ' 5,6,7,8,9');
yes('D3 the five are set in one press', JSON.stringify(['notice', 'job', 'letter', 'parcel', 'haul'].map(k => panel(BRENNA).fees[k])) === '[5,6,7,8,9]');
const takings = panel(STEWARD).takings || [], notes = takings.filter(r => r.kind === 'notice')[0] || {};
yes('D4 the Steward sees the week\'s takings by kind: how many, the fees, and the court\'s share',
  notes.count === 41 && notes.fees === 41 * 20 && notes.court === 41 * 10 && takings.some(r => r.kind === 'wanted' && r.fees === 30));
yes('D5 and nobody else is sent them', panel(BRENNA).takings === null && panel(GUARD).takings === null);

// ---------------------------------------------------- E. business papers
say(BRENNA, '/group-v1 ' + JSON.stringify(['found', 'business', 'The Bee']));
const bee = (panel(BRENNA).submit || [])[0] || {};
yes('E1 whoever keeps a business\'s prices is offered it at the board', bee.name === 'The Bee');
had = gold(BRENNA);
post(BRENNA, ['job', 40, 'Turn the hives', 'Six of them.', HOLD, String(bee.id)]);
let last = rows().at(-1);
yes('E2 a job for the business carries its name, and is paid from the pack of whoever posts it',
  last.name === 'The Bee' && last.title === 'Turn the hives' && last.pay === 40 && gold(BRENNA) === had - 46);
let count = rows().length; had = gold(CORVIN);
post(CORVIN, ['job', 40, 'Turn the hives', 'Six of them.', HOLD, String(bee.id)]);
yes('E3 somebody outside the business posts nothing in its name, and pays nothing', rows().length === count && gold(CORVIN) === had);
submit(BRENNA, 'haul', ['60', 'whiterun', 'Ten jars of honey', String(bee.id)]);
last = rows().at(-1);
yes('E4 a haul for the business carries its name', last.haul === true && last.name === 'The Bee' && last.pay === 60);
count = rows().length;
submit(CORVIN, 'haul', ['60', 'whiterun', 'Ten jars of honey', String(bee.id)]);
yes('E5 and nobody else\'s does', rows().length === count);
submit(CORVIN, 'haul', ['60', 'whiterun', 'Timber', '']);
yes('E6 anybody asks for a haul of their own, in their own name', rows().length === count + 1 && rows().at(-1).name === 'Corvin');
yes('E7 My jobs lists what she has up', panel(BRENNA).posted.length === 2 && panel(BRENNA).posted.some(j => j.haul) && panel(CORVIN).posted.length === 1);

// ------------------------------------------------------ F. the price list
say(BRENNA, '/group-v1 ' + JSON.stringify(['price', 'book:' + bee.id, 'Honey', '5', '8']));
said = say(BRENNA, '/book pin ' + bee.id + ' ' + JSON.stringify([['Honey', '9', '4']]));
let honey = panel(BRENNA).submit[0].prices.filter(p => p.name === 'Honey')[0] || {};
yes('F1 a price bought for more than it sells for pins nothing (' + said + ')', honey.buy === 5 && honey.sell === 8 && !panel(CORVIN).pricePapers.length);
say(BRENNA, '/book pin ' + bee.id + ' ' + JSON.stringify([['Honey', '6', '9']]));
const paper = panel(CORVIN).pricePapers[0] || { prices: [] };
yes('F2 a good one goes up with its new prices', paper.name === 'The Bee' && paper.prices.some(p => p.name === 'Honey' && p.buy === 6 && p.sell === 9));

// ----------------------------------------------------- G, H. what is sent
const soc = w.box().__thornswoodSocial;
soc.befriend(BRENNA, CORVIN);
w.run(2200);
const slot = panel(BRENNA).pack.filter(p => /Bread/.test(p.what))[0] || {};
had = gold(BRENNA);
submit(BRENNA, 'parcel', ['1001', 'Eat well.', '15', String(slot.mark), '2']);
last = rows().at(-1);
yes('G1 a parcel goes up from the board, and its gold and goods leave the pack (#9818)',
  last.parcel && last.parcel.count === 2 && last.toPid === 1001 && gold(BRENNA) === had - 23 && w.count(BRENNA, BREAD) === 1);
submit(BRENNA, 'letter', ['1001', 'L'.repeat(600)]);
yes('G2 a letter may say 600 characters', rows().at(-1).text === 'L'.repeat(600));
const letters = who => P().lettersView(PID[who], who);
const parcelAt = rows().length - 1, letterAt = rows().length;
yes('H1 nobody has a letter before it is handed over', letters(CORVIN).list.length === 0);
say(GUARD, '/take ' + parcelAt); say(GUARD, '/take ' + letterAt);
say(GUARD, '/deliver ' + CORVIN.toString(16)); w.run(4000);
say(GUARD, '/deliver ' + CORVIN.toString(16)); w.run(4000);
let kept = letters(CORVIN).list;
yes('H2 both are kept for whoever they were handed to: from whom, by a stranger they do not know, and what came with them',
  kept.length === 2 && kept.every(l => l.from === 'Brenna' && l.by === 'a stranger' && l.at > 0) && kept.some(l => /^2 /.test(l.parcel)) && kept.some(l => l.parcel === ''));
yes('H3 the list carries no words, and nobody else has it', !JSON.stringify(letters(CORVIN)).includes('Eat well') &&
  letters(BRENNA).list.length === 0 && letters(GUARD).list.length === 0);
const bread = kept.filter(l => l.parcel)[0];
say(CORVIN, '/board letter ' + bread.id);
yes('H4 opening one sends its words', (letters(CORVIN).open || {}).text === 'Eat well.' && soc.view(CORVIN).letters.open.text === 'Eat well.');
say(GUARD, '/board letter ' + bread.id);
yes('H5 the courier cannot open it', letters(GUARD).open === null);
w.reload(); attachScenarioReservation(w);
yes('H6 they are there after a restart', letters(CORVIN).list.length === 2);
P().release({ profile: pid => pid === 1000 });
kept = letters(CORVIN).list;
yes('H7 and after the sender\'s character ends', kept.length === 2 && kept.every(l => l.from === 'Brenna'));
say(CORVIN, '/board forget ' + bread.id);
yes('H8 deleting one takes it and its words away, and leaves the other', letters(CORVIN).list.length === 1 &&
  !fs.readFileSync(path.join(w.dir || '', 'private', 'property.json'), 'utf8').includes('Eat well.'));

// ---------------------------------------------------------- I. take all
const put = panel(CORVIN) && w.count(CORVIN, DAGGER);
say(CORVIN, '/dropbox gold 30'); say(CORVIN, '/dropbox gold 20'); w.run(3000);
say(CORVIN, '/dropbox open'); w.run(1000);
let box = w.prop(CORVIN, 'thornswoodBoxView');
const mine = box.rows.filter(r => r.mine).map(r => r.n);
yes('I1 the box says what kind of thing each row is, what he carries and the fee', put === 1 && mine.length === 2 &&
  box.rows.every(r => r.cat === 'gold') && box.pack.some(p => p.cat === 'weapon') && box.fee === 20 && box.carried >= 0);
had = gold(CORVIN);
say(CORVIN, '/dropbox all ' + mine.concat(mine).join(',')); w.run(4000);
yes('I2 Take all shown takes each once', gold(CORVIN) === had + 50 && w.prop(CORVIN, 'thornswoodBoxView').rows.filter(r => r.mine).length === 0);

// ------------------------------------------- K. the stack picked (#9826)
const carry = entries => { w.mp().set(CORVIN, 'inventory', { entries: [{ baseId: GOLD, count: 500 }].concat(entries) }); w.run(500); };
const daggers = () => w.mp().get(CORVIN, 'inventory').entries.filter(e => e.baseId === DAGGER).map(e => e.health || 1).join();
const left = () => (w.readPrivate('property.json').dropbox[HOLD].items || []).filter(x => x.baseId === DAGGER);
carry([{ baseId: BREAD, count: 1 }, { baseId: DAGGER, count: 1 }, { baseId: DAGGER, count: 1, health: 1.2 }]);
say(CORVIN, '/dropbox open'); w.run(1000);
const drawn = w.prop(CORVIN, 'thornswoodBoxView').pack.filter(p => /Dagger/.test(p.what)).map(p => p.mark);
yes('K1 two daggers that differ have marks of their own', drawn.length === 2 && drawn[0] !== drawn[1]);
carry([{ baseId: DAGGER, count: 1 }, { baseId: DAGGER, count: 1, health: 1.2 }]);
said = say(CORVIN, '/dropbox leave ' + drawn[0] + ' 1 Brenna'); w.run(4000);
yes('K2 with the bread eaten, the plain dagger picked is the one that goes in (' + said + ')', daggers() === '1.2' && left().length === 1 && !(left()[0].entry || {}).health);
had = gold(CORVIN);
say(CORVIN, '/dropbox leave ' + drawn[0] + ' 1 Brenna'); said = w.prop(CORVIN, 'thornswoodBoxView').said; w.run(4000);
yes('K3 once it is gone nothing takes its place, and no fee is taken (' + said + ')', /Your pack changed/.test(said) && daggers() === '1.2' && left().length === 1 && gold(CORVIN) === had);
say(CORVIN, '/dropbox leave 2 1 Brenna'); said = w.prop(CORVIN, 'thornswoodBoxView').said; w.run(4000);
yes('K4 a place in the pack is no name for a stack (' + said + ')', daggers() === '1.2' && left().length === 1 && gold(CORVIN) === had);
submit(CORVIN, 'parcel', ['1000', 'Yours.', '15', drawn[0], '1']); w.run(4000);
yes('K5 nor does a parcel take another', daggers() === '1.2' && gold(CORVIN) === had);

// -------------------------------------------------------- J. watching
const T = () => w.box().__thornswoodTrade;
const seen = who => w.prop(who, 'thornswoodTrade') || {};
// The two sides' gold as a window shows it. The record also holds random ids,
// so a search of its text finds any short number now and then (#10086).
const golds = who => [seen(who).myGold, seen(who).theirGold].sort((a, b) => a - b).join();
const log = () => { try { return fs.readFileSync(path.join(w.dir, 'for-bot', 'moderation.log'), 'utf8').trim().split('\n').map(l => JSON.parse(l)); } catch (e) { return []; } };
w.moveTo(BRENNA, CITY, [SPOT[0] + 100, SPOT[1], SPOT[2]]); w.moveTo(CORVIN, CITY, [SPOT[0] + 160, SPOT[1], SPOT[2]]); w.run(1000);
yes('J1 a trade opens', T().begin(BRENNA, CORVIN) === '');
said = say(GUARD, '/watchtrade Corvin');
yes('J2 somebody without the permission watches nothing (' + said + ')', !seen(GUARD).watching);
const heard = [w.heard(BRENNA).length, w.heard(CORVIN).length];
say(ADMIN, '/watchtrade Corvin');
yes('J3 an admin does, by both names', seen(ADMIN).watching === true && [seen(ADMIN).you, seen(ADMIN).them].sort().join() === 'Brenna,Corvin');
say(BRENNA, '/trade gold 25');
yes('J4 and it follows the offer', golds(ADMIN) === '0,25' && golds(BRENNA) === '0,25');
yes('J5 the two are not told', w.heard(BRENNA).slice(heard[0]).concat(w.heard(CORVIN).slice(heard[1])).every(m => !/watch|staff/i.test(m)) &&
  !seen(BRENNA).watching && !JSON.stringify(seen(BRENNA)).includes('Ulf'));
const rec = log().filter(r => r.did === 'watchtrade');
yes('J6 the watch is on the staff record once, with who and with whom', rec.length === 1 && rec[0].by === 5000 && rec[0].who === 1001 && /Brenna/.test(rec[0].why));
const version = seen(ADMIN).offerVersion;
say(ADMIN, '/trade agree ' + version); say(ADMIN, '/trade gold 900');
yes('J7 a watcher changes nothing in it', !T().tradeOf(BRENNA).okA && !T().tradeOf(BRENNA).okB && golds(BRENNA) === '0,25' && golds(CORVIN) === '0,25');
say(ADMIN, '/trade unwatch');
yes('J8 closing the window stops it, and the trade goes on', seen(ADMIN).open === false && !!T().tradeOf(BRENNA));
say(ADMIN, '/watchtrade Brenna');
T().cancel(BRENNA); w.run(500);
yes('J9 and it closes with the trade', seen(ADMIN).open === false);
yes('J10 nobody trading is said so', /not trading/.test(say(ADMIN, '/watchtrade Brenna')));
t.done(w);
