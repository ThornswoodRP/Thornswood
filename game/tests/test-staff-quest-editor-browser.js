// test-staff-quest-editor-browser.js
//
// The Merchant's Guild page and the quest editor (game/ui/thornswood-menu-
// guild.js, thornswood-menu-quest-editor.js) in a real Chrome, clicked the way
// staff click them: what each button sends, what is kept while it is being
// written, and what a view from the server changes. The server's half is
// test-staff-quests-page.js.
'use strict';
const C = require('../../tests/chrome-audio');
const scripts = [require('path').join(__dirname, '..', 'ui', 'thornswood-skills.js')].concat(require('../../tests/fixtures/esc-menu').paths).map(C.fileUrl);
const browser = C.find();
if (!browser) { console.log('SKIP no Chrome'); console.log('0 passed, 0 failed, 1 skipped'); process.exitCode = 0; return; }
const expression = C.readText + ';(' + (async function (sources) {
  var results = [], lines = [], told = [];
  function yes(test, ok) { results.push([test, !!ok]); }
  window.skyrimPlatform = {sendMessage: function (to, words) { told.push(words); }};
  window.thornswoodNet = {say: function (line) { lines.push(line); }};
  sources.forEach(function (url) { (0, eval)(readText(url)); });
  var menu = window.thornswoodMenu, root;
  function all(sel) { return Array.from(root.querySelectorAll(sel)); }
  function button(words, inside) { return Array.from((inside || root).querySelectorAll('button')).filter(function (b) { return b.textContent === words; })[0]; }
  function named(label) { return root.querySelector('[aria-label="' + label + '"]'); }
  function type(label, value) { var b = named(label); b.value = value; b.dispatchEvent(new Event('input')); }
  function pick(label, words) { named(label).click(); all('.choice-list button').filter(function (b) { return b.textContent === words; })[0].click(); }
  function last(start) { return lines.filter(function (l) { return l.indexOf(start) === 0; }).pop(); }
  function sent(start) { var l = last(start); return l && JSON.parse(l.slice(start.length)); }
  function wait(ms) { return new Promise(function (done) { setTimeout(done, ms); }); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  var me = {creating: false, identity: {name: 'Ada', profile: 41}, staffWorld: true, staffWorldRules: true, staffQuests: true};
  menu.setCharacter({creating: false, identity: {name: 'Ada', profile: 41}});
  menu.open();
  root = document.getElementById('ts-menu');
  yes('nobody but staff has the two pages', !menu.availableTabs().some(function (t) { return t.key === 'staff-guild' || t.key === 'staff-quests'; }));
  menu.setCharacter(clone(me));

  // ------------------------------------------------------ the Merchant's Guild --
  menu.openTab('staff-guild');
  yes('opening the page asks the server for it', last('/staffguild') === '/staffguild view');
  var A = '1a66d:Skyrim.esm', B = '1a67c:Skyrim.esm';
  var guild = {profile: 41, allowed: true, edit: true, canGo: true, quests: 21, pay: [{item: 'x:Skyrim.esm', name: 'Iron Boots', gold: 8, start: 8}],
    traders: [{ref: A, name: 'Alchemist', trade: 'Alchemist', town: 'Whiterun', hold: 'Whiterun', purse: 410, wares: 2}, {ref: B, name: 'Smith', trade: 'Smith', town: 'Riften', hold: 'The Rift', purse: 0, wares: 0}]};
  menu.setStaffGuild(clone(guild));
  yes('an empty purse says so', root.textContent.indexOf('Empty') >= 0);
  pick('Hold', 'The Rift');
  yes('the hold list leaves only its traders', all('tr').filter(function (r) { return r.textContent.indexOf('Alchemist') >= 0; }).length === 0 && root.textContent.indexOf('Riften') >= 0);
  pick('Hold', 'Every hold');
  all('tr').filter(function (r) { return r.textContent.indexOf('Alchemist') >= 0; })[0].click();
  yes('a trader is picked by its row', last('/staffguild') === '/staffguild pick "' + A + '"');
  guild.trader = {ref: A, name: 'Alchemist', trade: 'Alchemist', town: 'Whiterun', hold: 'Whiterun', purse: 410, revision: 7, pending: false, from: '4 price lists, Whiterun',
    wares: [{i: 0, name: 'Cure Disease', has: 6, buy: 30, sell: 55, from: 'hold'}, {i: 1, name: 'Deathbell', has: 14, buy: 6, sell: 10, from: 'staff'}],
    quests: [{id: 'w-3', name: 'Poultices', kind: 'bring', gold: 40, items: 0, state: 'on'}]};
  menu.setStaffGuild(clone(guild));
  yes('its shelf, prices and quests are shown, and a staff price is marked', named('Cure Disease sells at').value === '55' && root.textContent.indexOf('Staff price') >= 0 && root.textContent.indexOf('Poultices') >= 0);
  yes('Save waits for a change', button('Save').disabled);
  type('Cure Disease sells at', '60'); type('Deathbell how many', '10');
  yes('and wakes with one', !button('Save').disabled);
  guild.trader.purse = 400; menu.setStaffGuild(clone(guild));
  yes('a trade at that trader does not wipe what is typed', named('Cure Disease sells at').value === '60' && named('Deathbell how many').value === '10' && root.textContent.indexOf('400') >= 0);
  named('Add an item').focus(); type('Add an item', 'paral'); await wait(320);
  yes('the item box asks the server', last('/staffguild') === '/staffguild find "paral"');
  menu.setStaffGuild({profile: 41, allowed: true, part: true, found: {q: 'paral', rows: [{id: 'p:Skyrim.esm', name: 'Paralysis Draught'}]}});
  all('.choice-list button')[0].click();
  yes('and what is picked joins the shelf', named('Paralysis Draught how many').value === '1');
  type('Paralysis Draught how many', '2'); type('Paralysis Draught buys at', '90');
  button('Save').click();
  yes('one side of a price is refused on the page', !last('/staffguild save') && root.textContent.indexOf('needs both prices') >= 0);
  type('Paralysis Draught sells at', '120'); button('Save').click();
  yes('one Save sends the counts, the new goods and the prices, on the revision shown', JSON.stringify(sent('/staffguild save ')) === JSON.stringify([A, 7, [[1, 10]], [['Paralysis Draught', 2]], [['Cure Disease', 30, 60], ['Paralysis Draught', 90, 120]]]));
  guild.saved = A; guild.said = 'Saved.'; guild.ok = true; menu.setStaffGuild(clone(guild)); delete guild.saved; delete guild.said;
  yes('and the page is clean after it', named('Cure Disease sells at').value === '55' && button('Save').disabled);
  type('How much gold', '50'); button('Take gold').click();
  yes('gold is taken as asked', JSON.stringify(sent('/staffguild gold ')) === JSON.stringify([A, 7, -50]));
  guild.edit = false; menu.setStaffGuild(clone(guild));
  yes('without admin the purse and the counts are only read', !button('Add gold') && !named('Deathbell how many') && !!named('Deathbell buys at'));
  guild.edit = true; menu.setStaffGuild(clone(guild));
  button('Guild work pay').click(); type('Iron Boots pays', '12'); button('Save').click();
  yes('guild work pay is saved by the good\'s record', JSON.stringify(sent('/staffguild pay ')) === JSON.stringify([['x:Skyrim.esm', 12]]));
  guild.saved = 'pay'; menu.setStaffGuild(clone(guild)); delete guild.saved;
  button('Traders, 2').click();
  all('tr').filter(function (r) { return r.textContent.indexOf('Poultices') >= 0; })[0].click();
  yes('a quest on its card opens in the editor', S().tab === 'staff-quests' && last('/staffquests') === '/staffquests edit "w-3"' && lines.indexOf('/staffguild close') > 0);
  function S() { return window.thornswoodMenuKit.state; }

  // ------------------------------------------------------------ the quest list --
  var gates = [{key: 'open', label: 'Anybody', ranks: []}, {key: 'prof:warrior', label: 'Warrior', ranks: ['novice', 'advanced', 'expert']}];
  var view = {profile: 41, allowed: true, council: false, leave: 1800, mode: 'new', on: true, broken: '', testing: false, gates: gates, traders: [{ref: A, label: 'Alchemist, Whiterun'}, {ref: B, label: 'Smith, Riften'}],
    rows: [{id: 'w-3', name: 'Poultices', giver: A, by: 'Alchemist, Whiterun', kind: 'bring', who: 'Anybody', gold: 40, items: 0, hours: 6, state: 'on', own: true, rev: 2},
      {id: 'cook-01', name: 'Wolves on the road', giver: B, by: 'Smith, Riften', kind: 'kill', who: 'Novice Warrior', gold: 15, items: 0, hours: 6, state: 'off'}]};
  var quest = {id: 'w-3', rev: 2, own: true, name: 'Poultices', text: 'Bring them.', giver: A, giverName: 'Alchemist, Whiterun', gateKey: 'open', rank: '', gold: 40, items: [], hours: 6, map: true, compass: true, on: true, waits: false,
    holders: [{name: 'Imani Saadia', step: '1 of 1'}], steps: [{do: 'bring', item: 'p:Skyrim.esm', name: 'Poultice', count: 3, mark: true}]};
  menu.setStaffQuests(Object.assign({}, clone(view), {quest: clone(quest)}));
  yes('the quest asked for is on the page, with who holds it', named('Name').value === 'Poultices' && root.textContent.indexOf('Imani Saadia') >= 0);
  button('\u2039 Quests').click(); menu.setStaffQuests(clone(view));
  yes('the list has every quest and says which is off', root.textContent.indexOf('Wolves on the road') >= 0 && button('Off, 1') && button('Kill, 1') && button('Bring, 1'));
  button('Kill, 1').click();
  yes('a kind is picked by its chip', root.textContent.indexOf('Poultices') < 0);
  button('All, 2').click();
  button('Everyone, live').click();
  yes('Kill rewards is one press', JSON.stringify(sent('/staffquests set ')) === '["mode","live"]');
  type('Wait after leaving work', '1:30'); button('Save').click();
  yes('the wait after leaving is hours and minutes', JSON.stringify(sent('/staffquests set ')) === '["leave",5400]');
  type('Wait after leaving work', '90'); button('Save').click();
  yes('and nothing else', root.textContent.indexOf('hours:minutes, up to') >= 0 && JSON.stringify(sent('/staffquests set ')) === '["leave",5400]');
  named('Guild quests on').click();
  yes('all guild quests are turned off with one switch', JSON.stringify(sent('/staffquests set ')) === '["all","off"]');

  // ------------------------------------------------------------- the editor --
  button('New quest').click();
  type('Name', 'A clear road'); type('Text', 'Kill the bandit chief.');
  pick('Choose a trader', 'Alchemist, Whiterun'); pick('For', 'Warrior');
  yes('a gate with ranks offers them', named('Standing').textContent === 'Novice and up');
  button('Add a step').click();
  type('Place, step 1', 'redo'); await wait(320);
  yes('a place is looked for on the server', JSON.stringify(sent('/staffquests find ')) === '["place","redo"]');
  menu.setStaffQuests({profile: 41, allowed: true, part: true, found: {what: 'place', q: 'redo', rows: [{id: 'redoran', name: 'Redoran\'s Retreat'}]}});
  all('.choice-list button')[0].click();
  button('Add a step').click(); pick('Step 2', 'Kill');
  type('Creature, step 2', 'band'); await wait(320);
  menu.setStaffQuests({profile: 41, allowed: true, part: true, found: {what: 'creature', q: 'band', rows: [{id: 'Any Bandit', name: 'Any Bandit'}]}});
  all('.choice-list button')[0].click();
  type('How many, step 2', '4'); pick('Where, step 2', 'at Redoran\'s Retreat');
  view.leave = 5400; menu.setStaffQuests(clone(view));
  yes('a view that arrives meanwhile leaves the draft alone', named('Name').value === 'A clear road' && named('How many, step 2').value === '4');
  button('Add a step').click();
  all('.quest-step')[2].querySelectorAll('button').forEach(function (b) { if (b.textContent === 'Pick by looking') b.click(); });
  yes('"Pick by looking" shuts the menu and waits for the NPC', !menu.isOpen() && last('/staffquests') === '/staffquests look');
  menu.setStaffQuests(Object.assign({}, clone(view), {picked: {ref: 'a10', name: 'Ralof', trader: false}}));
  yes('the NPC picked opens the page again with the draft as it was', menu.isOpen() && named('Name').value === 'A clear road' && named('Who, step 3').textContent === 'Ralof');
  named('Marker, step 3').click(); named('Move step 3 up').click(); named('Move step 2 up').click();
  type('Gold', '15'); named('Compass').click();
  button('Test it on me').click();
  yes('a draft is tested without saving it', sent('/staffquests test ').name === 'A clear road' && !last('/staffquests save'));
  button('Save').click();
  var out = sent('/staffquests save ');
  yes('Save sends the whole quest in its new order', out.steps.length === 3 && out.steps[0].who === 'a10' && out.steps[0].mark === false && out.steps[1].key === 'redoran' && out.steps[2].name === 'Any Bandit' && out.steps[2].count === 4 && out.steps[2].here === true);
  yes('with its giver, its gate, its reward and where it shows', out.giver === A && out.gateKey === 'prof:warrior' && out.rank === 'novice' && out.gold === 15 && out.map === true && out.compass === false && out.id === '');
  menu.setStaffQuests(Object.assign({}, clone(view), {said: 'Step 3: choose the creature from the list.', ok: false}));
  yes('a refusal is said and the draft stays', root.textContent.indexOf('Step 3: choose') >= 0 && named('Name').value === 'A clear road');
  button('\u2039 Quests').click();
  yes('leaving an unsaved quest asks first', !!root.querySelector('.menu-leave') && !!named('Name'));
  Array.from(root.querySelectorAll('.menu-leave button')).pop().click();

  menu.setStaffQuests(clone(view));
  if (named('Name')) { button('\u2039 Quests').click(); root.querySelector('.menu-leave .primary').click(); }
  yes('and then goes', !named('Name') && root.textContent.indexOf('Wolves on the road') >= 0);
  var rich = Object.assign(clone(quest), {waits: true, gold: 5000});
  all('tr').filter(function (r) { return r.textContent.indexOf('Poultices') >= 0; })[0].querySelector('button').click();
  menu.setStaffQuests(Object.assign({}, clone(view), {quest: clone(rich)}));
  yes('a quest over 1,000 gold says it waits, and only the Council has the button', root.textContent.indexOf('Waits for Council') >= 0 && !button('Council yes'));
  menu.setStaffQuests(Object.assign({}, clone(view), {council: true, quest: clone(rich)})); button('Council yes').click();
  yes('the Council\'s yes names the save it is for', JSON.stringify(sent('/staffquests yes ')) === '["w-3",2]');
  button('Delete').click();
  yes('Delete takes two presses', !last('/staffquests remove'));
  button('Press again to delete').click();
  yes('and then deletes', JSON.stringify(sent('/staffquests remove ')) === '["w-3",2]');
  menu.setStaffQuests(Object.assign({}, clone(view), {removed: true, said: 'Poultices is deleted.', ok: true}));
  all('tr').filter(function (r) { return r.textContent.indexOf('Wolves on the road') >= 0; })[0].querySelector('button').click();
  menu.setStaffQuests(Object.assign({}, clone(view), {quest: {id: 'cook-01', own: false, name: 'Wolves on the road', text: 'Kill six.', giver: B, giverName: 'Smith, Riften', gateKey: 'prof:warrior', rank: 'novice', gold: 15, pay: {min: 10, max: 150}, hours: 6, on: false, kind: 'kill', steps: [], items: [], map: true, compass: true, holders: []}}));
  yes('a quest from the game\'s files is only read', !named('Name') && !button('Delete') && root.textContent.indexOf('Kill six.') >= 0);
  type('Gold', '200'); button('Save').click();
  yes('its pay stays inside its limits', !last('/staffquests pay') && root.textContent.indexOf('10 to 150') >= 0);
  type('Gold', '40'); button('Save').click();
  yes('and is saved', JSON.stringify(sent('/staffquests pay ')) === '["cook-01",40]');
  named('Offered').click();
  yes('and it is turned on again', JSON.stringify(sent('/staffquests on ')) === '["cook-01",0,true]');
  button('Copy to a new quest').click();
  yes('its copy is a new quest to write', named('Name').value === 'Wolves on the road' && !button('Delete'));
  menu.setStaffQuests({profile: 41, allowed: false});
  yes('losing the permission takes the page away at once', !menu.availableTabs().some(function (t) { return t.key === 'staff-quests'; }) && !named('Name'));

  // ------------------------------------- one of them on the Quests page of who holds it --
  var held = {id: 'w-3', title: 'Poultices', kind: 'bring', source: 'Guild', from: 'Alchemist, Whiterun', active: true, step: 1, progress: 'Step 1 of 2: Go to Redoran\'s Retreat.',
    gold: 40, items: [{name: 'Potion of Minor Healing', count: 2}], waitUntil: 0, position: [1, 2, 3], cell: 'aa:Skyrim.esm', canLeave: true};
  function holding(row) { menu.setCharacter(Object.assign(clone(me), {activeQuests: {board: [], guild: row ? [row] : [], finished: []}})); }
  function marks() { return told.filter(function (w) { return w.indexOf('menu:quest-marker ') === 0; }).map(function (w) { return JSON.parse(w.slice(18)); }); }
  holding(clone(held)); menu.openTab('quests');
  yes('its page says the step under way, who gave it and the whole reward', ['Step 1 of 2: Go to Redoran\'s Retreat.', 'Alchemist, Whiterun', '40, 2 Potion of Minor Healing'].every(function (w) { return root.textContent.indexOf(w) >= 0; }));
  button('Compass').click();
  var put = marks().pop();
  yes('its place is marked', put.compass && put.on && put.pos[0] === 1);
  menu.setQuestMarks([{title: put.title, cell: put.cell, pos: put.pos, quest: put.quest, map: false, compass: true}]);
  told = []; holding(clone(held));
  yes('the mark stays through the same step', marks().length === 0);
  holding(Object.assign(clone(held), {step: 2, progress: 'Step 2 of 2: Wait an hour.', position: [9, 2, 3]}));
  yes('and goes on to where the next step is', JSON.stringify(marks().map(function (m) { return [m.on, m.pos[0], m.compass]; })) === '[[false,1,true],[true,9,true]]');
  menu.setQuestMarks([]);
  holding(Object.assign(clone(held), {noMap: true, noCompass: true}));
  yes('a quest staff keep unmarked has neither button', !button('Map') && !button('Compass') && !!button('Hand it back'));
  return JSON.stringify(results);
}).toString() + ')(' + JSON.stringify(scripts) + ')';
C.evaluate(browser, expression, 120000).then(function (raw) {
  let failed = 0;
  JSON.parse(raw).forEach(function (r) { if (!r[1]) { failed++; } console.log((r[1] ? 'PASS  ' : 'FAIL  ') + r[0]); });
  console.log('\n' + (JSON.parse(raw).length - failed) + ' passed, ' + failed + ' failed');
  if (failed) { process.exitCode = 1; }
}).catch(function (e) { console.log(String(e.stack || e)); process.exitCode = 1; });
