'use strict';
/*
  The three pages under Staff, World that are drawn from the approved designs
  (#9361): Time and weather, Spawns and Announcements. Each is opened in the
  real Esc menu in a browser, and what its buttons send is read back.
  staff-world.ts, the other end, has test-round7-staff-world.js and
  test-round7-announcements.js.

  Usage: node game/tests/test-9361-world-pages-browser.js
*/
const path = require('path');
const C = require('../../tests/chrome-audio');
const scripts = ['theme', 'icons', 'skills', 'party', 'journal', 'help', 'settings', 'dungeons'].map(name => path.join(__dirname, '../ui/thornswood-' + name + '.js'))
  .concat(require('../../tests/fixtures/esc-menu').paths).map(C.fileUrl);
const browser = C.find();
if (!browser) { console.log('SKIP no Chrome'); console.log('0 passed, 0 failed, 1 skipped'); process.exitCode = 0; return; }
const expression = C.readText + ';(' + (function (sources) {
  var lines = [], results = [], at = 0, HOUR = 3600000;
  function yes(test, ok) { results.push([test, !!ok]); }
  window.skyrimPlatform = {sendMessage: function () {}};
  window.thornswoodNet = {say: function (line) { lines.push(line); }};
  sources.forEach(function (url) { (0, eval)(readText(url)); });
  var menu = window.thornswoodMenu;
  menu.setCharacter({creating: false, identity: {name: 'Ada', profile: 41}, staffWorld: true, staffWorldRules: true});
  menu.open();
  var root = document.getElementById('ts-menu');
  function button(words) { return Array.from(root.querySelectorAll('button')).find(function (b) { return b.textContent === words; }); }
  function press(words) { var b = button(words); if (!b) throw Error('no button ' + words + ' in ' + root.textContent.slice(0, 1500)); b.click(); }
  function field(name) { return root.querySelector('[aria-label="' + name + '"]'); }
  function type(name, value) { var b = field(name); if (!b) throw Error('no field ' + name); b.value = value; b.dispatchEvent(new Event('input')); }
  function pick(name, words) { field(name).click(); Array.from(root.querySelectorAll('.choice-list button')).find(function (b) { return b.textContent === words; }).click(); }
  function chip(name) { root.querySelector('[data-chip="' + name + '"]').click(); }
  function last() { return lines[lines.length - 1]; }
  function sent(start) { return last().indexOf(start + ' ') === 0 ? JSON.parse(decodeURIComponent(last().slice(start.length + 1))) : null; }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function has(words) { return root.querySelector('.body').textContent.indexOf(words) >= 0; }
  function foot() { return root.querySelector('.menu-status').textContent; }
  function bring(tab, view) { menu.setStaffWorld(Object.assign({profile: 41, at: ++at, tab: tab, server: 'dev', allowed: true, admin: true, ok: true, said: ''}, view)); }

  // -- time and weather
  var skies = ['clear', 'cloudy', 'rain', 'snow', 'storm'];
  function time(more) {
    return {time: Object.assign({season: 'winter', next: Date.now() + 72 * HOUR, epoch: 1000, winterCold: 6,
      clock: {editable: true, revision: 4, gameMs: Date.UTC(2026, 11, 19, 21, 40, 5), realMs: Date.now(), rate: 20},
      weather: {revision: 8, rows: [{climate: 'W', name: 'Whiterun', kind: 'clear', choices: skies, until: Date.now() + HOUR, forced: false},
        {climate: 'R', name: 'The Rift', kind: 'storm', choices: skies, until: Date.now() + HOUR / 2, forced: true}]}}, more)};
  }
  menu.openTab('staff-time');
  yes('the page asks for itself', last() === '/staffworld time view');
  bring('time', time());
  yes('it shows the time, the season, the winter cold and each hold\'s sky', has('21:40') && has('Winter, follows the calendar') && field('Winter makes everything colder by').value === '6' && has('Whiterun') && has('Storm') && has('For another'));
  type('Game minutes per real minute', '10'); type('Winter makes everything colder by', '8');
  pick('Season', 'Spring from now'); pick('Weather in Whiterun', 'Rain'); type('Minutes in Whiterun', '45'); pick('Weather in The Rift', 'Leave it');
  bring('time', time({winterCold: 5}));
  yes('a live change leaves what is typed alone', field('Winter makes everything colder by').value === '8' && field('Minutes in Whiterun').value === '45');
  press('Save');
  yes('one Save sends every change with what it was read at', same(sent('/staffworld time save'), {epoch: 1000, clock: 4, weather: 8, sky: [['W', 'rain', 45], ['R', 'normal', 0]], rate: 10, winterCold: 8, season: 'spring'}));
  bring('time', Object.assign(time({winterCold: 8}), {ok: false, said: 'Not saved: the clock.'}));
  yes('a refusal is said and what was typed stays', foot() === 'Not saved: the clock.' && field('Game minutes per real minute').value === '10');
  bring('time', Object.assign(time({winterCold: 8}), {said: 'Saved.'}));
  yes('once saved nothing is left typed', foot() === 'Saved.' && field('Game minutes per real minute').value === '20');
  var before = lines.length;
  type('Game minutes per real minute', '61'); press('Save');
  yes('a number out of range is not sent', lines.length === before && /1 to 60/.test(foot())); type('Game minutes per real minute', '20');
  type('Set the time now', '8:30'); press('Set');
  yes('the time is set at once', last() === '/staffworld time clock 4 hour 08:30');
  press('Real Time'); yes('and put back to the real one', last() === '/staffworld time clock 4 reset');
  bring('time', Object.assign(time(), {admin: false}));
  yes('staff who may not change it see it without the controls', has('Whiterun') && !button('Save') && !button('Set') && !root.querySelector('.body input'));

  // -- spawns
  var barrow = {key: 'dungeon:barrow', place: 'Bleak Falls Barrow', hold: '', habitat: 'dungeon', kind: 'dungeon', species: [], dungeon: {id: 'barrow', name: 'Bleak Falls Barrow', revision: 3, runId: 'run', runRevision: 5,
    cap: 14, backMin: 7200, backMax: 10800, tier: 1, status: 'active', required: 4, defeated: 1, alive: 9, canEdit: true, canGo: true, fill: true, clear: true, cooldownEndsAt: 0}};
  var plains = {key: 'plains [one]', place: 'North of Whiterun', hold: 'Whiterun', habitat: 'wilderness', kind: 'animal', species: ['wolf'], cap: 4, placed: 2, protected: 0, alive: 2, returnMinutes: 30,
    setting: {canGo: true, placed: 2, admitted: 2, caps: [4], returns: [30], value: {cap: null, returnMinutes: null}}};
  var inn = {key: 'inn', place: 'The Bannered Mare', hold: 'Whiterun', habitat: 'city', kind: 'trader', species: ['nord'], cap: null, placed: 1, protected: 1, alive: null, returnMinutes: 30,
    setting: {canGo: true, placed: 1, admitted: 1, caps: [], returns: [30], value: {cap: null, returnMinutes: null}}};
  function spawns(group, rows, more) { return {canGo: true, spawns: Object.assign({revision: 9, editable: true, group: group, query: '', offset: 0, size: 20, total: rows.length, rows: rows}, more)}; }
  menu.openTab('staff-spawns');
  bring('spawns', spawns('dungeons', [barrow]));
  yes('a dungeon shows its cap, who is alive, when it is back and its hunt', field('Cap in Bleak Falls Barrow').value === '14' && field('Back after at least in Bleak Falls Barrow').value === '2' && has('1 of 4 killed') && has('tier 1'));
  press('Fill It Now'); yes('Fill it now names the exact run', last() === '/staffworld spawns dungeon ["barrow",3,"run",5,"fill"]');
  before = lines.length; press('Clear It');
  yes('Clear it asks for a second press', lines.length === before); press('Press Again: Everything in It Goes');
  yes('and then clears', last() === '/staffworld spawns dungeon ["barrow",3,"run",5,"clear"]');
  type('Cap in Bleak Falls Barrow', '12'); type('Back after at most in Bleak Falls Barrow', '4');
  chip('wildlife'); yes('a kind is asked of the server', last() === '/staffworld spawns query ["wildlife","",0]');
  bring('spawns', spawns('wildlife', [plains], {total: 31}));
  press('More'); yes('and so is the next page', last() === '/staffworld spawns query ["wildlife","",20]');
  type('Back after in North of Whiterun', '15'); press('Save');
  yes('one Save has the dungeon from the page before and the wild place', same(sent('/staffworld spawns save'), {revision: 9, habitats: [['plains [one]', {cap: null, returnMinutes: 15}]], dungeons: [['barrow', 3, 'run', 5, [12, 7200, 14400]]]}));
  bring('spawns', Object.assign(spawns('wildlife', [plains]), {said: 'Saved.'}));
  before = lines.length; type('Cap in North of Whiterun', '1'); press('Save');
  yes('a cap under who is placed there is not sent', lines.length === before && /takes 2 to/.test(foot())); type('Cap in North of Whiterun', '4');
  press('Go to It'); yes('Go to it sends the place', last() === '/staffworld spawns goto "plains [one]"');
  bring('spawns', spawns('towns', [inn]));
  yes('a trader\'s place has no numbers to change', has('The Bannered Mare') && !field('Cap in The Bannered Mare') && has('Nobody near'));

  // -- announcements
  var none = {usable: true, history: [], rows: [], restart: null, outside: {targets: [], gameTargets: [], rows: []}}, open = {targets: ['main', 'dev'], gameTargets: ['main'], rows: []};
  function news(more) { return Object.assign({}, none, more); }
  menu.openTab('staff-announcements');
  bring('announcements', news());
  yes('without the site only this server is offered', !!root.querySelector('[data-chip=dev]') && !root.querySelector('[data-chip=main]') && !root.querySelector('[data-chip=discord]'));
  bring('announcements', news({outside: open}));
  before = lines.length; press('Send'); yes('nothing is sent without words', lines.length === before && /Write/.test(foot()));
  type('New announcement', 'The market is open'); chip('main'); chip('discord'); chip('banner');
  bring('announcements', news({outside: open, history: [{at: Date.now() - HOUR, by: 'Bjorn', text: 'Earlier news'}]}));
  yes('a live change keeps the words and the places', field('New announcement').value === 'The market is open' && root.querySelector('[data-chip=main]').classList.contains('on') && has('Earlier news'));
  press('Send');
  yes('the question names every place it goes', root.querySelector('.menu-leave').textContent.indexOf('Main, Dev, Discord #announcements and Discord #staff-updates now?') > 0 && lines.length === before);
  root.querySelector('.menu-leave .primary').click();
  var first = sent('/staffworld announcements post');
  yes('one Send has all of it under one id', first && /^[0-9a-f]{32}$/.test(first.id) && same([first.games, first.discord, first.banner, first.when, first.text], [['main', 'dev'], ['main', 'dev'], true, 0, 'The market is open']));
  yes('it cannot be sent twice while it is on its way', button('Sending\u2026').disabled);
  bring('announcements', news({outside: open, post: {id: first.id, when: 0, parts: [{medium: 'game', target: 'main', state: 'unknown', why: 'No answer came back.'}, {medium: 'game', target: 'dev', state: 'ok', why: ''},
    {medium: 'discord', target: 'main', state: 'ok', why: ''}, {medium: 'discord', target: 'dev', state: 'ok', why: ''}]}}));
  yes('a place that did not answer is named', /Not sent to Main/.test(foot()) && field('New announcement').value === 'The market is open');
  press('Try Again');
  var second = sent('/staffworld announcements post');
  yes('it is asked again under the same id, and nobody else is', second.id === first.id && same([second.games, second.discord], [['main'], []]) && second.again === true);
  bring('announcements', news({outside: open, post: {id: first.id, when: 0, parts: [{medium: 'game', target: 'main', state: 'ok', why: ''}]}}));
  yes('once every place has it the box is empty again', foot() === 'Sent.' && field('New announcement').value === '' && !!button('Send'));
  type('New announcement', 'Later'); pick('Send', 'Tomorrow'); type('At', '20:15'); press('Send'); root.querySelector('.menu-leave .primary').click();
  var later = new Date(sent('/staffworld announcements post').when), now = new Date();
  yes('one for a time goes with that time and an id of its own', later.getHours() === 20 && later.getMinutes() === 15 && later > now && later - now < 49 * HOUR && sent('/staffworld announcements post').id !== first.id);
  var soon = Date.now() + 5 * HOUR;
  function row(more) { return Object.assign({name: 'Ada', text: 'Later', when: soon, state: 'queued', why: '', banner: true, canCancel: true}, more); }
  bring('announcements', news({post: {id: sent('/staffworld announcements post').id, when: soon, parts: [{medium: 'game', target: 'dev', state: 'ok', why: ''}]},
    rows: [row({id: 'a1', medium: 'game', target: 'dev'})], outside: Object.assign({}, open, {rows: [row({id: 'd1', medium: 'discord', target: 'dev'})]})}));
  var table = root.querySelector('table');
  yes('the same words at the same time are one row, waiting', table.querySelectorAll('tr').length === 2 && table.textContent.indexOf('Dev, Discord') > 0 && table.textContent.indexOf('Waiting') > 0);
  press('Cancel'); press('Press Again');
  yes('its Cancel reaches each place', same(sent('/staffworld announcements cancel'), [['game', 'dev', 'a1'], ['discord', 'dev', 'd1']]));

  // -- the restart
  yes('who may not restart sees no restart', !has('Restart'));
  bring('announcements', news({restart: {ready: true, receipt: null}}));
  before = lines.length; press('Count Down'); yes('a restart needs its reason', lines.length === before && /why/i.test(foot()));
  type('Why', 'New build'); type('Restart minutes', '5'); press('Count Down'); root.querySelector('.menu-leave .primary').click();
  yes('the countdown goes with its minutes and reason', same(sent('/staffworld announcements restart'), [300, 'New build']));
  bring('announcements', news({restart: {ready: true, receipt: {state: 'countdown', message: 'Restarting in 5 minutes'}}}));
  yes('a running one is shown and not started again', has('Restarting in 5 minutes') && !button('Count Down'));
  yes('the restart has no tab of its own', !menu.availableTabs().some(function (t) { return t.key === 'staff-restart'; }));
  return results;
}).toString() + ')(' + JSON.stringify(scripts) + ')';
C.evaluate(browser, expression, 45000).then(function (rows) {
  rows.forEach(function (r) { console.log((r[1] ? 'PASS ' : 'FAIL ') + r[0]); });
  console.log(rows.filter(function (r) { return r[1]; }).length + ' passed, ' + rows.filter(function (r) { return !r[1]; }).length + ' failed');
  process.exitCode = rows.every(r => r[1]) ? 0 : 1;
}).catch(function (e) { console.error(e); process.exitCode = 1; });
