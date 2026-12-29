'use strict';
/*
  test-esc-you-people.js

      node tests/test-esc-you-people.js

  The Purse, Records, Needs, Health, Claims, Party and Quests pages of the Esc
  menu (Patrick's UI redesign, December 2026).

    A  the purse's history (game/gamemode/purse.ts): every change of gold is a
       row, read off the pack (one told after it moved says how much), so
       the rows add up to the purse;
    B  the distance walked: what counts as a step on foot;
    C  each page, drawn by the real files over one whole character, shows what
       the server sent, and each button sends the line the server answers.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('./stand-in-engine');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function yes(what, ok, saw) {
  if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what + (saw === undefined ? '' : '  (' + String(saw).slice(0, 300) + ')')); }
}

// A: the purse.
{
  const kept = {}, said = [];
  let gold = 100, writes = true;
  const mp = standInEngine({
    makeProperty: () => { },
    get: (id, key) => key === 'profileId' ? 7 : key === 'inventory' ? { entries: [{ baseId: 0xf, count: gold }, { baseId: 0x12eb7, count: 1 }] } : kept[key],
    set: (id, key, value) => { if (!writes) { throw new Error('full'); } kept[key] = JSON.parse(JSON.stringify(value)); }
  });
  const box = { mp: mp, console: { log: (l) => said.push(l) } };
  box.globalThis = box;
  vm.runInNewContext(read('game/gamemode/purse.ts'), box);
  const purse = box.__thornswoodPurse, rows = () => JSON.parse(JSON.stringify(purse.view(1)));
  yes('A  what somebody already carries is where the history starts, not a row of it', rows().length === 0);
  purse.about(1, 'fare', 'The carriage'); gold -= 20;
  let r = rows();
  yes('A  a payment said beforehand is a row with its words, who with and the gold after', r.length === 1 && r[0].what === 'Fare' && r[0].with === 'The carriage' && r[0].gold === -20 && r[0].after === 80, JSON.stringify(r));
  gold += 45; purse.done(1, 'Trade', 'Selene', 45);
  r = rows();
  yes('A  one said after it is made is a row too, the newest first', r.length === 2 && r[0].what === 'Trade' && r[0].gold === 45 && r[0].after === 125, JSON.stringify(r));
  purse.about(1, 'Trade', 'Ulf');
  yes('A  a payment that was refused leaves no row', rows().length === 2);
  gold += 5; r = rows();
  yes('A  and its words are not put on the next change, which nobody named', r[0].what === 'Other' && r[0].gold === 5 && !r[0].with, JSON.stringify(r[0]));
  for (let i = 0; i < 40; i++) { gold++; purse.done(1, 'Wages', 'The Bee', 1); }
  r = rows();
  yes('A  the last thirty are kept, and they add up', r.length === 30 && r.every((x, i) => i === 29 || x.after - x.gold === r[i + 1].after) && r[0].after === gold);
  writes = false; gold -= 3;
  let threw = false;
  try { purse.done(1, 'Fare', '', -3); } catch (e) { threw = true; }
  yes('A  a history that cannot be written says so and never stops the gold', !threw && /could not write down/.test(said.join()));
}

// B: the distance walked.
{
  const src = read('game/gamemode/character.ts');
  const from = src.indexOf('  var UNITS_A_METRE='), to = src.indexOf('  /* When a character was last on', from);
  const at = { worldOrCellDesc: 'a', pos: [0, 0, 0] }, box = { mp: standInEngine({ get: (id, key) => at[key] }) };
  yes('B  the step count is found', from > 0 && to > from);
  vm.runInNewContext(src.slice(from, to) + '\nthis.walk = walk;', box);
  const session = {}, step = (cell, x, ms) => { at.worldOrCellDesc = cell; at.pos = [x, 0, 0]; box.walk(1, session, ms); return Math.round(session.walked || 0); };
  yes('B  the first look counts nothing', step('a', 0, 1000) === 0);
  yes('B  a walk counts its metres', step('a', 350, 1000) === 5);
  yes('B  so does a run', step('a', 350 + 560, 1000) === 13);
  yes('B  a gallop or a carriage does not', step('a', 910 + 1400, 1000) === 13);
  yes('B  nor a door, however near it comes out', step('b', 2320, 1000) === 13);
  yes('B  and the walk goes on from the far side of it', step('b', 2670, 1000) === 18);
}

// C: the pages.
{
  const m = require('./fixtures/esc-pages')(), last = () => m.lines[m.lines.length - 1];
  const has = (words, all) => all.every((w) => words.indexOf(w) >= 0);
  let words = m.show('purse');
  yes('C  Purse has the gold, what is owed, what came and went, and the trades', has(words, ['1,214 gold', '60 gold, The Black-Briar Meadery', 'Selene Varo-451,214', '+601,259', '45 gold3 Nightshade']), words);
  words = m.show('purse', { purse: { gold: 0, owed: [], moves: [], trades: [] } });
  yes('C  and an empty one says so', /0 gold/.test(words) && !/undefined|NaN/.test(words), words);
  words = m.show('records');
  yes('C  Records has the distance walked, the biggest fish and where the time went', has(words, ['Walked48 km', 'biggest 9.4 lb Salmon', 'The Rift4 days']), words);
  words = m.show('records', { records: { sold: 5, saleGold: 30, stallSold: 8, stallGold: 60, potions: 2, holds: { elsewhere: 7200000 } } });
  yes('C  sales by hand and from the stall are one count there', has(words, ['Potions made2', 'Things sold13 \u00b7 90 gold', 'Elsewhere2 h']), words);
  words = m.show('skill-body');
  yes('C  Needs has each need, what it costs now, and what is on them', has(words, ['Fed · 64', 'Thirsty · 41', 'Magicka -20', 'Melee damage +5%', 'Warm meal']), words);
  words = m.show('health');
  yes('C  Health has the wound, its treatment and the risk of fever', has(words, ['Left arm', 'Cut', 'Bandaged', '10%']), words);

  words = m.show('skill-property');
  yes('C  Claims has what is held, the keys carried and who they are from', has(words, ['Honeyside', 'Your farm', 'Proudspire Manor keyProudspire ManorSelene Varo', 'Due in 20 h']), words);
  m.press('Keep Up, 2 Firewood');
  yes('C  and the week\'s upkeep is one press', last() === '/upkeep wood honeyside', last());
  const before = m.lines.length;
  m.press('Give It Up');
  yes('C  Give it up asks by name first', m.lines.length === before && /Give up Honeyside\?/.test(m.box()), m.box());
  m.answer();
  yes('C  and then says which', last() === '/giveup property honeyside', last());

  words = m.show('skill-property', { property: [{ name: 'Honeyside', where: 'Riften', what: 'home', mine: true, b: 'honeyside', sleep: [], tax: 12 },
    { name: 'Tax owed to Riften', mine: false, taxOwed: 24, where: 'Riften' }] });
  yes('C  Claims has the tax a hold takes on a place, and what is owed to a hold', has(words, ['Tax12 gold a week to the hold', 'Tax You Owe', 'Riften24 goldIts drop box']), words);

  const on = require('./fixtures/esc-character')(Date.now()).party;
  on.online[1].shift = 'Whiterun';
  words = m.show('online', { party: on });
  yes('C  Online says who is on guard shift, and where', (words.match(/Guard on shift, Whiterun/g) || []).length === 1, words);

  words = m.show('party');
  yes('C  Party has where each is and their health, and nothing for somebody away', has(words, ['YouLeaderRiften100', 'Imani SaadiaThe Bee and Barb62', 'Kesh Ri\'DarAway', '+15% Experience']), words);
  m.feed(Object.assign(require('./fixtures/esc-character')(Date.now()), { members: { 41: { w: 'Riften', h: 100 }, 45: { w: 'Honeyside', h: 20 } } }));
  yes('C  and the page follows them as they move', has(m.text(), ['Imani SaadiaHoneyside20']), m.text());
  m.press('Make Leader');
  yes('C  the lead is handed over by number, not by name', last() === '/party lead 45', last());

  const inbox = m.reader(() => m.doc.querySelector('.menu-inbox-box'));
  const handed = (open) => {
    const c = Object.assign(require('./fixtures/esc-character')(Date.now()), { contracts: null, property: [] });
    c.party.letters = { list: [{ id: 'rift:3:9', from: 'Selene Varo', by: 'Ulf', at: Date.now(), parcel: '2 leather' }, { id: 'rift:2:5', from: 'Maven', by: '', at: Date.now(), parcel: '' }], open: open };
    m.feed(c);
  };
  handed(null);
  m.open('inbox');
  yes('C  the inbox lists the letters somebody was handed, under the requests', has(inbox.text(), ['Requests', 'A letter from Selene Varo', 'Brought by Ulf \u00b7 with 2 leather', 'A letter from Maven', 'Today']), inbox.text());
  inbox.press('Read');
  yes('C  Read asks for the words of that one', last() === '/board letter rift:3:9', last());
  handed({ id: 'rift:3:9', text: 'Meet me at the docks.' });
  yes('C  and they show under it', has(inbox.text(), ['Close', 'Meet me at the docks.']), inbox.text());
  inbox.press('Close');
  yes('C  Close puts them away', last() === '/board letter', last());
  inbox.press('Delete');
  yes('C  Delete asks for a second press', last() === '/board letter', last());
  inbox.press('Press Again to Delete');
  yes('C  and then says which', last() === '/board forget rift:3:9', last());

  m.feed(require('./fixtures/esc-character')(Date.now()));
  yes('C  what is about to be lost and what waits for a name are lines of their own', has(inbox.text(), ['Honeyside lapses in', 'unless you go in', 'Contract no. 4 from Torvald Grey-Mane waits for your name']), inbox.text());
  inbox.press('Claims');
  yes('C  and the button opens the page it is settled on', m.text().indexOf('Keep Up') >= 0, m.text());
  m.open('inbox');

  // A notice the server left (Patrick, 23 Dec: the settled starting points) waits in the inbox until read.
  {
    const c = Object.assign(require('./fixtures/esc-character')(Date.now()), { contracts: null, property: [] });
    c.party.letters = { list: [], open: null };
    c.notices = [{ id: 'starting-points', at: Date.now(), title: 'Your skill points', text: 'You have 5 skill points to spend on the Skill tree: Esc, then You, then Skill tree.' }];
    m.feed(c);
    const badge = m.doc.querySelector('.menu-badge');
    yes('C  an unread notice counts on the inbox button beside the two requests', !!badge && badge.textContent === '3', badge && badge.textContent);
    yes('C  and shows in the inbox with its words', has(inbox.text(), ['Your skill points', 'You have 5 skill points to spend']), inbox.text());
    inbox.press('Mark Read');
    yes('C  Mark read tells the server which', last() === '/pick notice starting-points', last());
    inbox.press('Mark All Read');
    yes('C  and Mark all read says all of them', last() === '/pick notice all', last());
    c.notices = []; m.feed(c);
    yes('C  and once read it is gone', !/Your skill points|Mark All Read/.test(inbox.text()) && badge.textContent === '2', inbox.text() + ' ' + badge.textContent);
  }
  m.show('skill-tree', { fishingLevel: 2, unlocks: [
    { id: 'fisher_1', name: 'Apprentice Angler', lets: 'Fish at a fishing spot', cost: 1, owned: true, given: true, available: true, needs: [], reason: '', blocked: '' },
    { id: 'fisher_3', name: 'Wide Net', lets: 'A wider zone', cost: 1, owned: false, given: false, available: true, needs: ['fisher_1'], reason: '', blocked: '' },
    { id: 'fisher_6', name: 'Still Waters', lets: 'A wider zone still, and a slower fish', cost: 1, owned: false, given: false, available: true, needs: ['fisher_3', 'fisher_1'], reason: '', blocked: 'Wide Net and fishing level 3' }] });
  m.press('Unlocks');
  yes('C  a Fisher has the fishing skills beside the unlocks, their own first one free, and their level',
    has(m.text(), ['Apprentice AnglerFish at a fishing spotFreeUnlocked', 'Wide NetA wider zoneApprentice Angler1 pointUnlock', 'Wide Net and Apprentice Angler1 pointNeeds Wide Net and fishing level 3', 'Fishing level 2']), m.text());
  m.press('Unlock');
  yes('C  and buys one by its name to the server', /unlock fisher_3/.test(JSON.stringify(m.lines.concat(m.told))), JSON.stringify(m.lines.slice(-2).concat(m.told.slice(-2))));

  words = m.show('quests');
  yes('C  Quests has the work taken, what was handed back, and what is finished', has(words, ['A Khajiit with a stolen ledger, alive', '7 of 10', 'Handed Back', 'Finished', 'Five bear peltsFralia Gray-Mane90']), words);
  m.press('Hand It Back'); m.answer();
  yes('C  a job off a board is handed back from anywhere, by its hold, place and post', last() === '/myquests board-leave rift 5 501', last());
  m.press(/^Guild, /);
  yes('C  Guild shows the guild\'s alone', !/Khajiit/.test(m.text()) && /Ratway/.test(m.text()) && !/Firewood for the Mare, 20 logs/.test(m.text()), m.text());
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
