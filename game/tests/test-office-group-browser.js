'use strict';
// The Office pages of a business and a faction (game/ui/thornswood-menu-group.js
// and thornswood-menu-business.js), pressed in a real browser: who has which
// tab, the line each button sends, what is typed kept while a view arrives, and
// staff's own page. The server's half is test-scenario-office.js.
const path = require('path');
const C = require('../../tests/chrome-audio');
const scripts = ['theme', 'skills', 'party', 'journal', 'help', 'settings', 'hallboard'].map((name) => path.join(__dirname, '../ui/thornswood-' + name + '.js'))
  .concat(require('../../tests/fixtures/esc-menu').paths).map(C.fileUrl);
const browser = C.find();
if (!browser) { console.log('SKIP no Chrome'); process.exitCode = 0; return; }
const expression = C.readText + ';(' + (function (sources) {
  var lines = [], results = [];
  function yes(test, ok) { results.push([test, !!ok]); }
  window.skyrimPlatform = { sendMessage: function () { } };
  window.thornswoodNet = { say: function (line) { lines.push(line); return true; } };
  sources.forEach(function (url) { (0, eval)(readText(url)); });
  var menu = window.thornswoodMenu, H = 3600000, now = Date.now();
  var ALL = ['Read', 'Speak', 'Prices', 'Invite', 'Roles', 'Coffer', 'Gold', 'Storage', 'Board', 'Events', 'Look'];
  function bee(over) {
    return Object.assign({ key: 'book:a', id: 'a', kind: 'business', name: 'The Bee', town: 'Riften', hall: 'Bee', hallCell: 'c1',
      halls: [{ cell: 'c1', name: 'Bee', town: 'Riften' }], taking: 'invite', follows: false,
      look: { short: '', motto: 'Mead', letter: 'B', sigil: '', colours: ['#d9b25f', '#8a6a34', '#1b1408'] },
      read: true, speak: true, canPrices: true, frozen: false, invite: true, canRemove: true, canRoles: true, canLook: true, canEvents: true,
      owner: true, ownerName: 'Ada', role: 'Owner', leave: false, pinner: true, picks: true, sees: true, atBoard: false,
      people: [{ pid: 41, name: 'Ada', role: 'Owner', owner: true, on: true }, { pid: 42, name: 'Bjorn', role: 'Member', on: false, left: now - 2 * H }],
      priceList: [{ name: 'Mead', buy: 5, sell: 9 }, { name: 'Honey', buy: 2, sell: null }], submitted: ['riften'],
      roles: [{ name: 'Clerk', perms: ['Read', 'Prices'], locked: false }, { name: 'Member', perms: ['Read', 'Speak'], locked: false }], grant: ALL,
      near: [{ id: 'ff000004', name: 'Sera <x>' }], asked: [{ pid: 44, name: 'Dro', at: now - 20000 }],
      notes: [{ id: 'n1', title: 'Shut', text: 'Closed Sundas', name: 'Ada', at: now - H, hall: true, mine: true }],
      chat: [{ at: now - H, name: 'Bjorn', text: 'more honey' }],
      coffer: { place: 'a chest in Bee', here: true, takes: true, near: [{ pid: 42, name: 'Bjorn' }], sees: true, gold: 1440, into: 200, out: 60, items: 3, locked: true,
        history: [{ at: now - H, what: 'Paid in', who: 'Bjorn', gold: 200 }, { at: now - 2 * H, what: 'Gold missing', who: '', gold: -60 }] } }, over);
  }
  // A plain member of a faction whose coffer they may not see.
  var guild = bee({ key: 'book:b', id: 'b', kind: 'faction', name: 'The Night Hand', owner: false, ownerName: 'Vex', role: 'Footpad', leave: true,
    canPrices: false, invite: false, canRemove: false, canRoles: false, canLook: false, canEvents: false, pinner: false, picks: false, sees: false,
    coffer: null, near: [], asked: [], roles: [], grant: [], priceList: [], submitted: [],
    people: [{ pid: 7, name: 'Vex', role: 'Owner', owner: true, on: true }, { pid: 41, name: 'Ada', role: 'Footpad', on: true }] });
  function view(rows, can, more) { menu.setGroups(Object.assign({ profile: 41, error: '', rows: rows, can: can || {}, at: Date.now() }, more)); }
  var root;
  function all(sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
  function named(text, sel) { return all(sel || 'button').filter(function (b) { return b.textContent === text; })[0]; }
  function press(text, sel) { var b = named(text, sel); if (!b) throw Error('no button ' + text + ' in ' + root.textContent.slice(0, 600)); b.click(); }
  function field(label) { var b = all('[aria-label]').filter(function (x) { return x.getAttribute('aria-label') === label; })[0]; if (!b) throw Error('no field ' + label); return b; }
  function type(label, text) { var b = field(label); b.value = text; b.dispatchEvent(new Event(b.tagName === 'SELECT' ? 'change' : 'input')); return b; }
  function agree() { root.querySelector('.menu-leave .primary').click(); }
  function last() { return lines[lines.length - 1]; }
  function sent(verb) { return '/group-v1 ' + JSON.stringify([verb].concat(Array.prototype.slice.call(arguments, 1))); }
  function tabs(key) { return menu.availableTabs().filter(function (t) { return t.key.indexOf('group-' + key) === 0; }).map(function (t) { return t.label; }).join(' '); }

  menu.setCharacter({ creating: false, identity: { name: 'Ada', profile: 41 } });
  menu.open();
  root = document.getElementById('ts-menu');

  // ---- who sees what
  yes('opening the menu asks for the groups', lines.indexOf('/group-v1 ["view"]') !== -1);
  view([]);
  yes('nobody outside a group has an Office for one', !tabs('') && !root.querySelector('[data-group=Office]'));
  view([bee()], {}, { profile: 99 });
  yes('a view for another character draws nothing', !tabs(''));
  view([bee(), guild], { business: true });
  yes('an owner has every tab', tabs('book:a') === 'Overview People Roles Prices Coffer Board Events Chat');
  yes('a plain member has only what their role opens', tabs('book:b') === 'People Prices Board Events Chat');
  yes('each is a section under its own name', !!named('The Bee') || !!(menu.openTab('group-book:a-people'), named('The Bee') && named('The Night Hand')));
  yes('whoever may found one has New group', tabs('new') === 'New group' && !menu.availableTabs().some(function (t) { return t.key === 'staff-groups'; }));

  // ---- Overview
  menu.openTab('group-book:a-overview');
  type('Name', 'The Busy Bee'); type('Motto', 'Mead for all');
  yes('the preview follows what is typed', /The Busy Bee/.test(root.querySelector('.g-cols').lastChild.textContent) && /Mead for all/.test(root.querySelector('.g-cols').lastChild.textContent));
  press('Pick a sigil'); field('Moon').click(); press('Anybody may ask'); press('Save');
  yes('Save sends the look, the hall and who is taken', last() === sent('look', 'book:a', { name: 'The Busy Bee', short: '', motto: 'Mead for all', letter: 'B', sigil: 'moon',
    colours: ['#d9b25f', '#8a6a34', '#1b1408'], hall: 'c1', taking: 'ask' }));
  press('Disband');
  var before = lines.length; agree();
  yes('Disband asks first, then sends', lines.length === before + 1 && last() === sent('disband', 'book:a'));

  // ---- the logo's picture
  var PIC = 'data:image/webp;base64,UklGRg==', pics = function () { return root.querySelectorAll('.g-logo img').length; };
  view([bee({ logo: { state: '', has: false } })]); menu.openTab('group-book:a-overview');
  yes('with no picture there is one button, and the letter is the logo', !!named('Send a picture') && !named('Send another') && !named('Remove') && pics() === 0);
  press('Send a picture');
  yes('it asks the server', last() === sent('logo', 'book:a'));
  view([bee({ logo: { state: 'asked', has: false } })]);
  yes('then it says where the picture goes', /Send it with \/logo in Discord/.test(root.textContent) && !!named('Remove'));
  view([bee({ logo: { state: 'sent', has: false } })]);
  yes('and that staff have it', /Staff have it/.test(root.textContent));
  view([bee({ logo: { state: 'refused', has: false } })]);
  yes('or refused it, and it can be sent again', /Staff refused it/.test(root.textContent) && !!named('Send another') && !named('Remove'));
  view([bee({ logo: { state: '', has: true } })]);
  type('Motto', 'Kept'); menu.setLogos({ 'book:a': PIC });
  yes('an approved picture is the logo everywhere on the page, and nothing typed is lost', pics() === 2 && field('Motto').value === 'Kept' && root.querySelector('.g-logo img').src === PIC);
  press('Remove');
  yes('Remove takes it off', last() === sent('logooff', 'book:a'));
  menu.setLogos({});
  yes('and the letter is back', pics() === 0);
  type('Motto', bee().look.motto);

  // ---- People
  view([bee(), guild], { business: true });
  menu.openTab('group-book:a-people');
  press('Invite somebody near you'); press('Sera <x>');
  yes('Invite sends the person near by their id', last() === sent('invite', 'book:a', 'ff000004'));
  type('Role of Bjorn', 'Clerk');
  yes('a role is picked from a list', last() === sent('role', 'book:a', 42, 'Clerk'));
  press('Remove'); agree();
  yes('Remove asks first, then sends the person', last() === sent('remove', 'book:a', 42));
  press('Take back');
  yes('an invite can be taken back', last() === sent('unask', 'book:a', 44));
  yes('an owner has no Leave and no Remove beside them', !named('Leave') && all('table')[0].querySelectorAll('button').length === 1);

  // ---- Roles
  menu.openTab('group-book:a-roles');
  field('Clerk, Take gold').click();
  yes('a permission switched on is added to the role', last() === sent('perms', 'book:a', 'Clerk', ['Read', 'Prices', 'Gold']));
  field('Member, Speak').click();
  yes('one switched off is taken out', last() === sent('perms', 'book:a', 'Member', ['Read']));
  press('New role'); type('Name of the role', 'Runner'); press('Make it');
  yes('New role sends its name', last() === sent('newrole', 'book:a', 'Runner'));
  press('Rename'); type('Name of the role', 'Scribe'); press('Rename', '.g-form button');
  yes('Rename sends both names', last() === sent('renamerole', 'book:a', 'Clerk', 'Scribe'));
  view([bee({ owner: false, grant: ['Read', 'Speak', 'Roles'], roles: [{ name: 'Clerk', perms: ['Read', 'Prices'], locked: true }, { name: 'Member', perms: ['Read'], locked: false }] })]);
  yes('a permission they lack and a role above them are shut', field('Member, Take gold').disabled && !field('Member, Speak').disabled && field('Clerk, Speak').disabled);

  yes('a business has no Discord Officer role', !/Discord Officer/.test(root.textContent));
  view([bee(), bee({ key: 'book:b', id: 'b', kind: 'faction', name: 'The Night Hand', grant: ALL.concat('Officer') })]);
  menu.openTab('group-book:b-roles'); field('Clerk, Discord Officer').click();
  yes('a faction\'s Leader says which role of the book holds it', last() === sent('perms', 'book:b', 'Clerk', ['Read', 'Prices', 'Officer']));

  // ---- Hauls and Ships
  yes('no group but the Trading Company has Hauls or Ships', !/Hauls|Ships/.test(tabs('book:b')));
  view([bee({ company: { hauls: [
    { from: 'Falkreath', to: 'Dawnstar', what: 'a crate of <b>salt</b>', pay: 1072, at: now - 2 * H, taken: false, by: '', mine: false },
    { from: 'Riften', to: 'Whiterun', what: 'mead', pay: 40, at: now - 3 * H, taken: true, by: 'Bjorn', mine: false },
    { from: 'Riften', to: 'Markarth', what: 'honey', pay: 50, at: now - 4 * H, taken: true, by: 'Ada', mine: true },
    { from: 'Morthal', to: 'Markarth', what: 'peat', pay: 9, at: now - 5 * H, taken: true, by: '', mine: false }],
    ships: [{ id: 'ship-1', at: 'Solitude docks', to: '', arrives: 0, used: 3, max: 24 }, { id: 'ship-2', at: '', to: 'Windhelm docks', arrives: now + H, used: 0, max: 24 }],
    routes: [{ from: 'Solitude docks', to: 'Windhelm docks', minutes: 90 }] } })]);
  yes('the Trading Company has both, after Prices', tabs('book:a') === 'Overview People Roles Prices Hauls Ships Coffer Board Events Chat');
  menu.openTab('group-book:a-hauls');
  function cells() { return all('.g-t tr').filter(function (r) { return r.querySelector('td'); }).map(function (r) { return Array.prototype.map.call(r.children, function (c) { return c.textContent; }).join('|'); }); }
  yes('Hauls opens on the ones nobody took', cells().join() === 'a crate of <b>salt</b>|Falkreath|Dawnstar|1,072|2 h ago|Open');
  press('Mine 1');
  yes('Mine is their own', cells().join() === 'honey|Riften|Markarth|50|4 h ago|You');
  press('All 4');
  yes('All names a hauler in the company, and nobody else', cells().length === 4 && /\|Bjorn$/.test(cells()[1]) && /\|Taken$/.test(cells()[3]));
  menu.openTab('group-book:a-ships');
  yes('Ships says where each one is and what is aboard', cells()[0] === 'ship-1|Solitude docks||3 of 24' && /^ship-2\|Sailing to Windhelm docks\|.*\d\d:\d\d\|0 of 24$/.test(cells()[1]) && cells()[2] === 'Solitude docks|Windhelm docks|90 min');

  // ---- Prices
  view([bee()]);
  menu.openTab('group-book:a-prices');
  type('We sell Mead at', '12'); press('Save');
  yes('Save sends only the line that changed', last() === sent('price', 'book:a', 'Mead', '5', '12') && lines.filter(function (l) { return l.indexOf('"price"') > 0; }).length === 1);
  type('We buy Mead at', '1.5'); before = lines.length; press('Save');
  yes('part of a gold is refused before it is sent', lines.length === before && /whole number/.test(root.textContent));
  type('We buy Mead at', '5');
  press('Add a line'); type('Item', 'Wax'); type('We buy at', '3'); press('Add');
  yes('a line may have one price', last() === sent('price', 'book:a', 'Wax', '3', '-'));
  yes('the list is handed in only at a board', named('Submit at a hold\'s box').disabled);
  view([bee({ atBoard: true })]); press('Submit at a hold\'s box');
  yes('at one it is', last() === sent('submit', 'book:a'));
  view([bee({ frozen: true, atBoard: true })]);
  yes('while it is frozen the prices are only read, and the page says why', !named('Save') && !named('Add a line') && !root.querySelector('.g-t input') && /frozen, the owner no longer holds Business Owner/.test(root.textContent));
  menu.openTab('group-book:a-overview');
  yes('and so does Overview, where the owner lands', /Frozen, the owner no longer holds Business Owner/.test(root.textContent));
  menu.openTab('group-book:a-prices');

  // ---- Coffer
  view([bee()]);
  menu.openTab('group-book:a-coffer');
  yes('the coffer shows its gold and what went missing, with nobody named', /1,440 gold/.test(root.textContent) && /Gold missing-60/.test(root.textContent.replace(/\s+/g, ' ')));
  press('Pay in'); type('How much gold', '50'); press('Pay in', '.g-form button');
  yes('Pay in', last() === sent('payin', 'book:a', 50));
  press('Take out'); type('How much gold', '20'); press('Take out', '.g-form button');
  yes('Take out', last() === sent('takeout', 'book:a', 20));
  press('Pay out'); type('How much gold', '30'); press('Pay out', '.g-form button');
  yes('Pay out names who is paid', last() === sent('payout', 'book:a', 42, 30));
  press('Pay in'); type('How much gold', '0'); before = lines.length; press('Pay in', '.g-form button');
  yes('no gold sends nothing', lines.length === before);
  var away = bee(); away.coffer.here = false; view([away]);
  yes('away from the chest there is nothing to press but the chest itself', !named('Pay in') && !named('Take out') && !named('Pay out') && /1,440 gold/.test(root.textContent));

  // ---- Board
  menu.openTab('group-book:a-board');
  press('Pin a note'); type('Title', 'Dues'); type('What it says', 'Fifty a week');
  yes('the hall\'s board is ticked to begin with', field('On the board in the hall too').getAttribute('aria-checked') === 'true');
  field('On the board in the hall too').click(); press('Pin it');
  yes('Pin it sends the note and the tick', last() === sent('pin', 'book:a', 'Dues', 'Fifty a week', false));
  press('Take down'); agree();
  yes('Take down asks first', last() === sent('unpin', 'book:a', 'n1'));
  view([bee({ hallBoard: { up: false, here: false } })]);
  yes('the hall board goes up only from inside the hall', named('Put the hall board here').disabled && !named('Take the hall board down'));
  view([bee({ hallBoard: { up: false, here: true } })]); press('Put the hall board here');
  yes('and from there it is one press', last() === sent('hang', 'book:a'));
  view([bee({ hallBoard: { up: true, here: true } })]); press('Move the hall board here');
  yes('one that is up is moved', last() === sent('hang', 'book:a'));
  press('Take the hall board down'); agree();
  yes('or taken down, asked first', last() === sent('unhang', 'book:a'));
  view([bee({ hall: '', hallBoard: { up: false, here: false } })]);
  yes('with no hall there is no button for it', !named('Put the hall board here'));
  view([bee()]);
  // The board itself, as anybody reads it.
  var hall = window.thornswoodHallBoard, told = [];
  window.skyrimPlatform.sendMessage = function (who, what) { told.push(what); };
  hall.setData({ at: 1, live: true, notes: [] });
  yes('notes that changed never open the board', !hall.isOpen());
  hall.setData({ at: 2, notes: [{ title: 'Hives <b>', text: '<img src=x>', name: 'Aela', at: now }] });
  var face = document.getElementById('ts-hallboard');
  yes('E on it opens it, and its words are text', hall.isOpen() && /Hives <b>/.test(face.textContent) && !face.querySelector('img') && told.join() === 'hallboard:opened');
  hall.setData({ at: 3, live: true, notes: [] });
  yes('a note taken down goes while it is read', /Nothing is pinned/.test(face.textContent));
  hall.close();
  yes('and closing it gives the keyboard back', told[1] === 'hallboard:closed');

  // ---- Events
  menu.setEvents({ profile: 41, rows: [{ id: 'e1', revision: 3, title: 'Tasting', when: now + 5 * H, until: now + 7 * H, place: 'Bee', state: 'open', count: 6, group: 'book:a', only: true },
    { id: 'e2', revision: 1, title: 'Fair', when: now + 5 * H, until: now + 7 * H, place: 'Whiterun', state: 'open', count: 2 }] });
  menu.openTab('group-book:a-events');
  yes('only the group\'s events are here', /Tasting/.test(root.querySelector('.g-t').textContent) && !/Fair/.test(root.querySelector('.g-t').textContent));
  press('Going');
  yes('Going signs up', last() === '/event-v1 ["signup","e1",3]');
  press('New event'); type('Event', 'Hunt'); type('Where', 'Falkreath'); type('What happens', 'We hunt');
  var at = new Date(now + 48 * H); at.setSeconds(0, 0);
  type('When', new Date(at.getTime() - at.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
  press('Only the group'); press('Send to staff');
  yes('a group\'s event names its group and who may see it', last() === '/event-v1 ' + JSON.stringify(['create', { group: 'book:a', only: true, title: 'Hunt', place: 'Falkreath', details: 'We hunt', when: at.getTime(), until: at.getTime() + 2 * H, gold: 0, places: 80 }]));

  // ---- Chat, and a view that arrives while somebody types
  menu.openTab('group-book:a-chat');
  var box = type('Message', 'on my w'); box.focus(); box.setSelectionRange(3, 3);
  view([bee({ chat: [{ at: now, name: 'Bjorn', text: 'where are you' }] })]);
  box = field('Message');
  yes('a new line arrives without taking the cursor or the words', /where are you/.test(root.textContent) && box.value === 'on my w' && document.activeElement === box && box.selectionStart === 3);
  type('Message', 'on my way'); press('Send');
  yes('Send says it', last() === sent('say', 'book:a', 'on my way') && field('Message').value === '');
  view([bee({ chat: [{ at: now, name: '<b>x</b>', text: '<img src=x>' }] })]);
  yes('names and words are text, never page', !root.querySelector('.g-page b') && !root.querySelector('.g-page img'));
  view([]);
  yes('out of the group, its pages go', !tabs('book:a') && !root.querySelector('.g-chat'));

  // ---- every box says what it is for
  view([bee()], { business: true });
  menu.availableTabs().filter(function (t) { return t.key.indexOf('group-') === 0; }).forEach(function (t) {
    menu.openTab(t.key);
    ['Add a line', 'New role', 'Pin a note', 'New event'].forEach(function (b) { if (named(b)) press(b); });
    yes(t.label + ' names every box and list on it', all('input, textarea, select').every(function (b) { return b.getAttribute('aria-label') || b.closest('label'); }));
  });

  // ---- a member leaves
  view([guild]); menu.openTab('group-book:b-people'); press('Leave'); agree();
  yes('a member leaves from their own line', last() === sent('leave', 'book:b'));
  yes('and has nothing else to press there', !named('Remove') && !named('Invite somebody near you') && !root.querySelector('.g-t select'));

  // ---- New group
  view([], { business: true, faction: true }); menu.openTab('group-new');
  type('Name', 'Third House'); press('Faction'); press('Start it');
  yes('New group sends its kind and name', last() === '/group-v1 ["found","faction","Third House"]');

  // ---- staff
  view([bee({ staff: true, owner: false })], {}); menu.openTab('staff-groups');
  yes('staff have the list under Staff, not an Office of their own', !tabs('book:a') && /The Bee/.test(root.querySelector('.g-t').textContent));
  press('Open'); press('People', '.g-chip'); press('Make owner'); agree();
  yes('and hand a business on from it', last() === sent('hand', 'book:a', 42));

  // ---- the hold offices, which staff name too
  function hold(id, where, guards) { return { hold: id, where: where, offices: [{ office: 'court', role: where + ' Court', holders: [] }, { office: 'steward', role: 'Steward of ' + where, holders: [] },
    { office: 'guard', role: 'Guard of ' + where, holders: guards }] }; }
  menu.setOffice({ staff: true, offices: { people: [{ pid: 41, name: 'Ada' }, { pid: 42, name: 'Bjorn' }],
    holds: [hold('whiterun', 'Whiterun', []), hold('riften', 'Riften', [{ pid: 42, name: 'Bjorn', chosen: true }])] } });
  menu.openTab('staff-offices');
  type('Hold', 'riften');
  yes('staff pick the hold, and its three offices are there', /Riften Court/.test(root.textContent) && /Steward of Riften/.test(root.textContent) && /Bjorn/.test(root.textContent));
  var steward = all('.card').filter(function (c) { return /^Steward of Riften/.test(c.textContent); })[0];
  Array.prototype.filter.call(steward.querySelectorAll('button'), function (b) { return b.textContent === 'Name'; })[0].click();
  yes('and name somebody to one', last() === '/office steward riften 41');
  return results;
}).toString() + ')(' + JSON.stringify(scripts) + ')';
C.evaluate(browser, expression, 45000).then(function (rows) {
  rows.forEach(function (r) { console.log((r[1] ? 'PASS ' : 'FAIL ') + r[0]); });
  process.exitCode = rows.every((r) => r[1]) ? 0 : 1;
}).catch(function (e) { console.error(e); process.exitCode = 1; });
