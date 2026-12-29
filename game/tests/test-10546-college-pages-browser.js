'use strict';
// The College's pages in the Esc menu, pressed in a real browser: Office, The
// College (game/ui/thornswood-menu-college.js, #10546), and the lessons and
// the spells to teach on Spells and recipes (thornswood-menu-spells.js,
// #10541, #10543). The server's half is test-10540-mage-ranks.js.
const path = require('path');
const C = require('../../tests/chrome-audio');
const scripts = ['theme', 'icons', 'skills', 'party', 'journal', 'help', 'settings'].map((name) => path.join(__dirname, '../ui/thornswood-' + name + '.js'))
  .concat(require('../../tests/fixtures/esc-menu').paths).map(C.fileUrl);
const browser = C.find();
if (!browser) { console.log('SKIP no Chrome'); console.log('0 passed, 0 failed'); process.exitCode = 0; return; }
const expression = C.readText + ';(' + (function (sources) {
  var lines = [], results = [];
  function yes(test, ok) { results.push([test, !!ok]); }
  window.skyrimPlatform = { sendMessage: function () { } };
  window.thornswoodNet = { say: function (line) { lines.push(line); return true; } };
  sources.forEach(function (url) { (0, eval)(readText(url)); });
  var menu = window.thornswoodMenu, now = Date.now(), KEY = 'college:winterhold';
  function row(over) {
    return Object.assign({ key: KEY, kind: 'college', name: 'The College', town: 'Winterhold', error: '', role: 'Archmage', names: true, member: false,
      look: { letter: 'C', sigil: 'book', colours: ['#7aa7d9', '#1f3a5c', '#0c1622'] }, archmage: 'Ada', people: [{ pid: 42, name: 'Bjorn', on: true, school: 'restoration' }, { pid: 43, name: 'Hroth <x>', on: false, school: '' }],
      schools: ['alteration', 'conjuration', 'destruction', 'illusion', 'restoration'].map(function (s) { return s === 'restoration' ? { school: s, pid: 42, name: 'Bjorn' } : { school: s, pid: 0, name: '' }; }),
      halls: [{ name: 'the Hall of the Elements', held: true, ours: true }, { name: 'the Arcanaeum', held: true, ours: false }, { name: 'the Hall of Attainment', held: false, ours: false }],
      lessons: [{ hall: 'the Arcanaeum', school: 'destruction', teacher: 'Selene', mine: false, people: 3, ready: 0 }], near: [{ pid: 44, name: 'Dagny' }] }, over);
  }
  function view(rows) { menu.setGroups({ profile: 41, error: '', rows: rows, can: {}, at: Date.now() }); }
  var root;
  function all(sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
  function named(text) { return all('button').filter(function (b) { return b.textContent === text; })[0]; }
  function press(text) { var b = named(text); if (!b) throw Error('no button ' + text + ' in ' + root.textContent.slice(0, 900)); b.click(); }
  function field(label) { return all('[aria-label]').filter(function (x) { return x.getAttribute('aria-label') === label; })[0]; }
  function line(text) { return all('tr').filter(function (r) { return r.textContent.indexOf(text) >= 0; })[0]; }
  function on(text, button) { Array.prototype.filter.call(line(text).querySelectorAll('button'), function (b) { return b.textContent === button; })[0].click(); }
  function agree() { root.querySelector('.menu-leave .primary').click(); }
  function last() { return lines[lines.length - 1]; }
  function sent(verb) { return '/group-v1 ' + JSON.stringify([verb, KEY].concat(Array.prototype.slice.call(arguments, 1))); }
  function tabs() { return menu.availableTabs().filter(function (t) { return t.key.indexOf('group-') === 0; }).map(function (t) { return t.label; }).join(' '); }
  function words() { return root.textContent.replace(/\s+/g, ' '); }
  function mage(over) {
    return Object.assign({ creating: false, identity: { name: 'Ada', profile: 41 }, profession: 'mage', schools: ['destruction', 'restoration'], ranks: { destruction: 'master', restoration: 'advanced' },
      book: [{ name: 'Flames', school: 'destruction', rank: 'novice' }], spells: { points: 1, known: ['Flames'] }, spellPoints: 1,
      college: { opens: 0, gain: 2, halls: ['the Arcanaeum'], schools: ['destruction', 'restoration'], taken: [], cheaper: { destruction: 30, restoration: 10 },
        lessons: { minutes: 15, extra: 1, teach: ['destruction', 'restoration'], rows: [] } } }, over);
  }
  menu.setCharacter(mage()); menu.open();
  root = document.getElementById('ts-menu');

  // ---- the Archmage's page
  view([row()]);
  yes('the College is one page under Office', tabs() === 'College');
  menu.openTab('group-' + KEY + '-college');
  yes('its head says who you are to it', words().indexOf('you are the Archmage') >= 0);
  yes('it says who the Archmage is, and has a line for each of the five schools', /ArchmageAda/.test(words()) && ['Alteration', 'Conjuration', 'Destruction', 'Illusion', 'Restoration'].every(line) && /Empty/.test(line('Illusion').textContent));
  on('Illusion', 'Name');
  field('Master Wizard of Illusion').value = '43'; press('Name Them');
  yes('Name sends the school and who', last() === sent('wizard', 'illusion', 43));
  yes('and puts the list away', !field('Master Wizard of Illusion'));
  var before = lines.length; on('Restoration', 'Remove');
  yes('Remove asks first', !!root.querySelector('.menu-leave') && lines.length === before);
  agree(); yes('then sends the school', last() === sent('unwizard', 'restoration'));
  on('Hroth', 'Remove'); agree();
  yes('a member is removed by their number', last() === sent('remove', 43));
  press('Invite'); yes('Invite sends who stands beside them', last() === sent('invite', 44));
  yes('the halls say which open to members', /Yes/.test(line('Hall of the Elements').textContent) && /somebody else/.test(line('Arcanaeum').textContent) && /Nobody/.test(line('Hall of Attainment').textContent));
  yes('and the open lessons are listed', !!all('tr').filter(function (r) { return /Arcanaeum.*Destruction.*Selene.*3/.test(r.textContent); })[0]);
  yes('names are text, never page', !root.querySelector('td x'));
  yes('every list on it says what it is for', all('input, textarea, select').every(function (b) { return b.getAttribute('aria-label') || b.closest('label'); }));

  // ---- a member's
  view([row({ names: false, member: true, role: 'member', near: undefined })]);
  yes('a member names, removes and invites nobody', !named('Name') && !named('Remove') && !named('Invite') && !named('Change'));
  press('Leave the College'); agree();
  yes('and leaves with one button, asked first', last() === sent('leave'));
  view([row({ people: [], archmage: 'Ada', near: [], lessons: [], schools: row().schools.map(function (s) { return { school: s.school, pid: 0, name: '' }; }) })]);
  yes('with no members nobody can be named, and it draws', !named('Name') && /Nobody is beside you/.test(words()));

  // ---- the lessons and teaching, on Spells and recipes
  menu.openTab('skill-spells'); if (named('College')) press('College');
  yes('the College part says what each rank takes off the price', /30% less/.test(line('Destruction').textContent) && /10% less/.test(line('Restoration').textContent));
  yes('nobody near is said so', /Nobody near you can learn one from you/.test(words()));
  press('Destruction');
  yes('a master opens a lesson in a school with one press', last() === '/pick lesson open destruction');
  var c = mage(); c.college.lessons = { minutes: 15, extra: 1, teach: [], rows: [{ hall: 'the Arcanaeum', school: 'destruction', teacher: '', mine: true, people: 2, ready: 0 }] };
  menu.setCharacter(c); before = lines.length; press('End');
  yes('ending it is asked twice', lines.length === before);
  press('Press Again to End'); yes('and then sent', last() === '/pick lesson end');
  c = mage(); c.college.lessons = { minutes: 15, extra: 1, teach: [], rows: [{ hall: 'the Arcanaeum', school: 'destruction', teacher: 'Selene', mine: false, people: 2, ready: now + 10 * 60000 }] };
  menu.setCharacter(c);
  yes('whoever sits in one sees when their semester comes', /Selene ?(9|10):/.test(words()));
  window.thornswoodParty.setData({ me: { p: 41 }, online: [], near: [{ id: 'ff000002', p: 45, name: 'Imani', teach: ['Flames'] }], friends: [], party: null, offers: [] });
  menu.setCharacter(mage());
  press('Offer');
  yes('a spell somebody near could learn is offered with one press', last() === '/pick teach ff000002 Flames');
  return results;
}).toString() + ')(' + JSON.stringify(scripts) + ')';
C.evaluate(browser, expression, 45000).then(function (rows) {
  rows.forEach(function (r) { console.log((r[1] ? 'PASS ' : 'FAIL ') + r[0]); });
  var failed = rows.filter((r) => !r[1]).length;
  console.log((rows.length - failed) + ' passed, ' + failed + ' failed');
  process.exitCode = failed ? 1 : 0;
}).catch(function (e) { console.error(e); console.log('0 passed, 1 failed'); process.exitCode = 1; });
