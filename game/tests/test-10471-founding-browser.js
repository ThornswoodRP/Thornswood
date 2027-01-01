'use strict';
// Founding a faction on the Party page, its answers on the group's Overview,
// and what waits on staff's Businesses and Factions page (#10471), pressed in a
// real browser (game/ui/thornswood-menu-party.js, thornswood-menu-business.js,
// thornswood-menu-staff-front.js): when a button is off and why, the line each
// sends, and names and words drawn as text. The server's half is
// test-10471-founding.js and test-10471-places.js.
const path = require('path');
const C = require('../../tests/chrome-audio');
const scripts = ['theme', 'icons', 'skills', 'party', 'journal', 'help', 'settings', 'hallboard'].map((name) => path.join(__dirname, '../ui/thornswood-' + name + '.js'))
  .concat(require('../../tests/fixtures/esc-menu').paths).map(C.fileUrl);
const browser = C.find();
if (!browser) { console.log('SKIP no Chrome'); console.log('0 passed, 0 failed'); process.exitCode = 0; return; }
const expression = C.readText + ';(' + (function (sources) {
  var lines = [], results = [];
  function yes(test, ok) { results.push([test, !!ok]); }
  window.skyrimPlatform = { sendMessage: function () { } };
  window.thornswoodNet = { say: function (line) { lines.push(line); return true; } };
  sources.forEach(function (url) { (0, eval)(readText(url)); });
  var menu = window.thornswoodMenu, now = Date.now(), root;
  var NAMES = ['Ada', 'Bor', 'Cid', '<b>Dag</b>', 'Eir'];
  var WORDS = { kind: 'bandits', name: 'The Red Band', about: 'We hold the road.' };
  function F(states, more) {
    return Object.assign({ need: 5, most: 500, kinds: [['bandits', 'Bandit Gang'], ['cult', 'Daedric Cult'], ['other', 'Other']], leads: true, why: '', count: states.length + 1, ready: false,
      people: [{ pid: 41, name: '', state: 'leader' }].concat(states.map(function (s, i) { return { pid: 42 + i, name: NAMES[i + 1], state: s }; })) }, more);
  }
  function party(n) {
    window.thornswoodParty.setData({ party: NAMES.slice(0, n).map(function (x, i) { return { p: 41 + i, name: x, me: !i, leader: !i, on: true }; }), partyMost: 6, bonus: 0, partyIntent: { id: 'i1', version: 1 } });
  }
  function view(more) { menu.setGroups(Object.assign({ profile: 41, error: '', rows: [], can: {}, at: Date.now() }, more)); }
  function all(sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
  function named(text) { return all('button').filter(function (b) { return b.textContent === text; })[0]; }
  function press(text) { var b = named(text); if (!b) throw Error('no button ' + text + ' in ' + root.textContent.slice(0, 600)); b.click(); }
  function type(label, text) {
    var b = all('[aria-label]').filter(function (x) { return x.getAttribute('aria-label') === label; })[0];
    if (!b) throw Error('no field ' + label);
    b.value = text; b.dispatchEvent(new Event('input'));
  }
  function last() { return lines[lines.length - 1]; }
  function sent() { return '/group-v1 ' + JSON.stringify(Array.prototype.slice.call(arguments)); }
  menu.setCharacter({ creating: false, identity: { name: 'Ada', profile: 41 } });
  menu.open(); root = document.getElementById('ts-menu');

  // ---- the Party page
  party(4); view({ founding: F(['', '', '']) }); menu.openTab('party');
  yes('with four the button is off and says why', named('Found a Faction').disabled && /Needs 5 in the party/.test(root.textContent));
  party(5); view({ founding: F(['', '', '', ''], { why: 'You are in a faction already.' }) });
  yes('so it is for somebody who may not', named('Found a Faction').disabled && /You are in a faction already\./.test(root.textContent));
  view({});
  yes('a member who does not lead has none', !named('Found a Faction'));
  view({ founding: F(['', '', '', '']) });
  press('Found a Faction');
  yes('it asks for a kind, a name and what it is for', !!named('Bandit Gang') && !!named('Daedric Cult') && !!named('Other'));
  press('Bandit Gang'); type('Name', WORDS.name); type('What it is for', WORDS.about); press('Ask Them to Agree');
  yes('the party is asked with those words', last() === sent('gather', 'bandits', WORDS.name, WORDS.about));
  view({ founding: F(['yes', 'asked', 'no', 'far'], { words: WORDS }) });
  yes('who agreed is beside each name', /Agreed/.test(root.textContent) && /Said no/.test(root.textContent) && /Too far away/.test(root.textContent));
  yes('names are text, never page', !root.querySelector('td b') && /<b>Dag<\/b>/.test(root.textContent));
  view({ founding: F(['yes', 'yes', 'yes', 'yes'], { words: WORDS, ready: true }) });
  type('Name', 'Another');
  yes('other words are asked for anew', !!named('Ask Them to Agree') && !named('Send to Staff'));
  type('Name', WORDS.name);
  press('Send to Staff');
  yes('with five it goes to staff', last() === sent('sendask'));
  view({ founding: F(['', '', '', ''], { ask: Object.assign({ id: 'b1', what: 'found', state: 'staff', why: '', at: now, stands: true }, WORDS) }) });
  yes('sent, the page says it waits and founds no other', /Waiting for an answer/.test(root.textContent) && !named('Found a Faction') && !named('Change It'));
  view({ founding: F(['', '', '', ''], { ask: Object.assign({ id: 'b1', what: 'found', state: 'refused', why: 'Pick <i>another</i> name.', at: now, stands: true }, WORDS) }) });
  yes('refused, it says why', /Pick <i>another<\/i> name\./.test(root.textContent));
  press('Change It'); type('Name', 'The Lantern Road'); press('Send to Staff');
  yes('and goes back with another name, without the five', last() === sent('askagain', 'bandits', 'The Lantern Road', WORDS.about));

  yes('what is typed and not sent is asked about before the page goes', (function () { menu.openTab('friends'); return /Unsaved changes/.test(root.textContent); })());
  press('Keep Editing');
  view({ founding: F(['', '', '', ''], { ask: Object.assign({}, WORDS, { id: 'b1', what: 'found', state: 'staff', why: '', at: now, stands: true, name: 'The Lantern Road' }) }) });
  yes('once it is with staff the form is shut', !named('Send to Staff') && /The Lantern Road/.test(root.textContent));

  // ---- the group's Overview
  function gang(over) {
    return Object.assign({ key: 'book:a', id: 'a', kind: 'faction', name: 'The Red Band', founded: 'Bandit Gang', town: '', hall: '', halls: [], taking: 'invite',
      look: { short: '', motto: '', letter: '', sigil: '', colours: ['#d9b25f', '#8a6a34', '#1b1408'] }, read: true, speak: true, canLook: true, canRemove: true, canHand: true, owner: true, ownerName: 'Ada', role: 'Owner',
      people: [{ pid: 41, name: 'Ada', role: 'Owner', owner: true, on: true }, { pid: 42, name: 'Bor', role: 'Member', on: true }], roles: [{ name: 'Member', perms: ['Read'], locked: false }], grant: [],
      priceList: [], submitted: [], near: [], asked: [], notes: [], chat: [], places: [], newName: null }, over);
  }
  view({ rows: [gang({ newName: { id: 'n1', name: 'The Blue Band', state: 'staff', why: '' }, places: [{ id: 'p1', name: 'Fort Dunstad' }] })] });
  menu.openTab('group-book:a-overview');
  yes('a new name and a place that wait for staff are named', /The Blue Band is with staff/.test(root.textContent) && /Fort Dunstad is with staff/.test(root.textContent));
  all('button').filter(function (b) { return b.textContent === 'Take Back'; })[1].click();
  yes('and a place is taken back', last() === sent('takeback', 'p1'));
  menu.openTab('group-book:a-people'); press('Hand Over');
  root.querySelector('.menu-leave .primary').click();
  yes('Hand Over names the member', last() === sent('handover', 'book:a', 42));

  // ---- staff
  var ask = Object.assign({ id: 'b1', what: 'found', state: 'staff', why: '', at: now, by: 'Ada', was: '', holder: '', kindName: 'Bandit Gang', own: false, may: true, stops: '',
    people: NAMES.map(function (n, i) { return { name: n, discord: 'd' + i, free: i !== 2 }; }) }, WORDS);
  function staff(asks) { view({ rows: [gang({ staff: true, owner: false })], asks: asks }); menu.openTab('staff-groups'); }
  menu.setCharacter({ creating: false, staffWorld: true, identity: { name: 'Ada', profile: 41 } });
  staff([ask]);
  yes('staff read who asks, for what, and who is not free', /We hold the road\./.test(root.textContent) && /d4/.test(root.textContent) && /Not free/.test(root.textContent));
  yes('the page has its icon among the staff pages', !!all('button').filter(function (b) { return /^Businesses and Factions$/.test(b.textContent.trim()) && b.querySelector('svg'); })[0]);
  press('Approve');
  yes('Approve sends it', last() === sent('approve', 'b1'));
  press('Refuse');
  yes('a refusal waits for a reason', root.querySelector('.menu-leave .primary').disabled);
  type('Why', 'Taken.'); root.querySelector('.menu-leave .primary').click();
  yes('and sends it', last() === sent('refuse', 'b1', 'Taken.'));
  staff([Object.assign({}, ask, { stops: 'Fewer than 5 of them are still free to join.' })]);
  yes('what cannot be approved says why', named('Approve').disabled && /Fewer than 5 of them/.test(root.textContent));
  staff([Object.assign({}, ask, { may: false, own: true })]);
  yes('nobody answers their own', !named('Approve') && /You are part of this request/.test(root.textContent));
  staff([Object.assign({}, ask, { id: 'b2', what: 'place', name: 'Halted Stream Camp', was: 'The Black Reeds', holder: 'The Red Band', about: 'They kept it for 30 minutes.', people: [] })]);
  yes('a place says for whom, and who holds it now', /Halted Stream Camp/.test(root.textContent) && /The Black Reeds/.test(root.textContent) && /Held ByThe Red Band/.test(root.textContent));
  press('Approve');
  yes('and is approved the same way', last() === sent('approve', 'b2'));
  return results;
}).toString() + ')(' + JSON.stringify(scripts) + ')';
C.evaluate(browser, expression, 45000).then(function (rows) {
  rows.forEach(function (r) { console.log((r[1] ? 'PASS ' : 'FAIL ') + r[0]); });
  var bad = rows.filter(function (r) { return !r[1]; }).length;
  console.log((rows.length - bad) + ' passed, ' + bad + ' failed');
  process.exitCode = bad ? 1 : 0;
}).catch(function (e) { console.error(e); process.exitCode = 1; });
