'use strict';
/*
  test-esc-staff-look-browser.js

  The Esc menu's pages of numbers, routes, stages and dungeons under Staff, and
  the Steward's, Guard's and Court member's pages under Office, in a real
  browser with the sheet the game's own page puts under them:

    A  every one of them draws, in the menu's own font and colours: no box,
       button or list has the browser's look, no word is under 12 pixels, and
       nothing is wider than the page, on the smallest screen the game has,
       1280 by 720
    B  the buttons under Staff send the lines the server knows, and what is
       wrong is said on the page and not sent
    C  the same for the buttons under Office

  The made-up data is tests/fixtures/esc-staff.js. The pages under Staff, People
  are test-staff-people-browser.js's, time, spawns and announcements
  test-9361-world-pages-browser.js's, groups and courts test-office-*-browser.js's.

      node game\tests\test-esc-staff-look-browser.js
*/
const path = require('path');
const C = require('../../tests/chrome-audio');
const ui = function (name) { return path.join(__dirname, '../ui/thornswood-' + name + '.js'); };
const scripts = [ui('bridge'), ui('scale'), ui('kit')].concat(require('../../tests/fixtures/esc-menu').paths, ['skills', 'ride', 'ship', 'dungeons'].map(ui)).map(C.fileUrl);
const browser = C.find();
if (!browser) { console.log('SKIP no Chrome'); console.log('0 passed, 0 failed, 1 skipped'); process.exitCode = 0; return; }

const expression = C.readText + ';(' + (async function (sources, made, css) {
  var results = [], lines = [], errors = [];
  window.addEventListener('error', function (e) { errors.push(e.message); });
  function yes(test, ok, more) { results.push([test + (ok || more === undefined ? '' : ' (' + more + ')'), !!ok]); }
  function wait(ms) { return new Promise(function (done) { setTimeout(done, ms); }); }
  // What the engine's own page puts under every panel.
  var sheet = document.createElement('style');
  sheet.textContent = css;
  document.head.appendChild(sheet);
  document.documentElement.style.height = '100%'; document.body.style.height = '100%';
  window.skyrimPlatform = {sendMessage: function () {}};
  sources.forEach(function (url) { (0, eval)(readText(url)); });
  window.thornswoodNet = {say: function (line) { lines.push(line); return true; }};
  var madeAt = Date.now(), D = made(madeAt), menu = window.thornswoodMenu;
  function copy(x) { return JSON.parse(JSON.stringify(x)); }
  function world(kind, more) {
    var d = {profile: 2155, tab: kind, allowed: true, admin: true, server: 'main', at: Math.random()};
    d[kind] = copy(D.world[kind]);
    menu.setStaffWorld(Object.assign(d, more));
  }
  window.thornswoodTheme.set({});
  menu.setCharacter(copy(D.character)); menu.setOffice(copy(D.office)); menu.setData(copy(D.view)); menu.open();
  var root = document.getElementById('ts-menu'), body = root.querySelector('.body');
  function all(sel) { return Array.from(body.querySelectorAll(sel)); }
  function shown(e) { var r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
  function text() { return body.textContent; }
  function button(words, nth) { return all('button').filter(function (b) { return b.textContent.trim() === words; })[nth || 0]; }
  function press(words, nth) { var b = button(words, nth); if (!b) { yes('there is a button: ' + words, false, text().slice(0, 160)); return; } b.click(); }
  function inRow(name, words) {
    var r = all('tr').filter(function (x) { return x.textContent.indexOf(name) >= 0; })[0];
    var b = r && Array.from(r.querySelectorAll('button')).filter(function (x) { return x.textContent.trim() === words; })[0];
    if (!b) yes('the row of ' + name + ' has ' + words, false); else b.click();
  }
  function box(words) { return body.querySelector('[aria-label="' + words + '"]'); }
  function type(words, value) {
    var b = box(words);
    if (!b) { yes('there is a box: ' + words, false); return; }
    b.value = value; b.dispatchEvent(new Event(b.tagName === 'SELECT' ? 'change' : 'input', {bubbles: true}));
    if (b.onchange && b.tagName !== 'SELECT') b.dispatchEvent(new Event('change', {bubbles: true}));
  }
  /* A list of the menu's own: its button opens it, and the choice is pressed by its words. */
  function pick(words, choice) {
    var b = box(words);
    if (b) b.click();
    var c = b && Array.from(b.closest('.choice').querySelectorAll('button')).filter(function (x) { return x !== b && x.textContent.trim() === choice; })[0];
    if (!c) yes('the list ' + words + ' offers ' + choice, false); else c.click();
  }
  function offered(words, nth) {
    var b = all('[aria-label="' + words + '"]')[nth || 0]; b.click();
    var o = Array.from(b.closest('.choice').querySelectorAll('button')).filter(function (x) { return x !== b; }).map(function (x) { return x.textContent.trim(); });
    b.click(); return o;
  }
  function asked() { return root.querySelector('.menu-leave'); }
  function sure(why) {
    if (!asked()) { yes('it asks first', false); return; }
    var b = asked().querySelector('textarea');
    if (why) { b.value = why; b.dispatchEvent(new Event('input', {bubbles: true})); }
    asked().querySelector('.primary').click();
  }
  function last() { return lines[lines.length - 1]; }
  function sends(test, line, run) { var before = lines.length; run(); yes(test, lines.length > before && last() === line, lines.slice(before).join(' | ')); }
  function silent(test, says, run) { var before = lines.length; run(); yes(test, lines.length === before && says.test(root.textContent), lines.slice(before).join(' | ')); }
  /* The server's answers as the pages ask. */
  function answer(tab) {
    if (tab === 'staff-carts') window.thornswoodRide.setData(copy(D.rides));
    if (tab === 'staff-ships') { window.thornswoodShip.setData(copy(D.ships)); window.thornswoodShip.setData(copy(D.carts)); }
    if (tab === 'staff-dungeon-builder') window.thornswoodDungeons.setData(copy(D.builder));
    ['npcs', 'patrols', 'economy', 'dungeons', 'worldevents'].forEach(function (kind) { if (tab === 'staff-' + kind) world(kind); });
  }
  function go(tab) { menu.openTab(tab); answer(tab); }

  // Open Dungeons before the other pages start their clocks. Advance the
  // fixture clock and run the page's own interval callback, without waiting
  // for the browser to schedule a tick or drawing the row a second time.
  var realNow = Date.now, nativeInterval = window.setInterval;
  var elapsed = 9000, ticks = [];
  Date.now = function () { return madeAt + elapsed; };
  window.setInterval = function (fn, ms) {
    if (ms === 1000) ticks.push(fn);
    return nativeInterval.apply(window, arguments);
  };
  try {
    go('staff-dungeons');
    var camp = all('tr').find(function (r) { return r.cells[0].textContent === 'Halted Stream Camp'; });
    var clock = camp && camp.querySelector('.clock');
    var start = clock && clock.textContent;
    elapsed += 1000;
    ticks.forEach(function (tick) { tick(); });
    var next = clock && clock.textContent;
    yes('a cooldown counts down', start === '1:26' && next === '1:25', start + ' to ' + next);
  } finally {
    Date.now = realNow;
    window.setInterval = nativeInterval;
  }

  // ------------------------------------------------------------------- A --
  function look(name) {
    var own = getComputedStyle(document.querySelector('#ts-menu .search input,#ts-menu input')).fontFamily, menuFont = getComputedStyle(body).fontFamily;
    var boxes = all('input,select,textarea,button').filter(shown);
    var other = boxes.filter(function (b) { return (b.tagName !== 'BUTTON' || b.textContent.trim()) && getComputedStyle(b).fontFamily !== menuFont; });
    var bright = boxes.filter(function (b) { var c = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?/.exec(getComputedStyle(b).backgroundColor); return c && (c[4] === undefined || Number(c[4]) > 0.5) && Number(c[1]) + Number(c[2]) + Number(c[3]) > 480; });
    var small = all('*').filter(function (e) { return shown(e) && Array.from(e.childNodes).some(function (n) { return n.nodeType === 3 && n.textContent.trim(); }) && parseFloat(getComputedStyle(e).fontSize) < 12; });
    var wide = all('*').filter(function (e) { return shown(e) && e.getBoundingClientRect().right > body.getBoundingClientRect().right + 1 && !e.closest('svg'); });
    function names(list) { return list.slice(0, 3).map(function (e) { return e.tagName + ' ' + (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 30); }).join('; '); }
    yes(name + ' draws, in the menu\'s font, colours and width', text().trim().length > 30 && !/Reading/.test(text()) && own === menuFont && !other.length && !bright.length && !small.length && !wide.length,
      [own === menuFont ? '' : 'search ' + own, 'font: ' + names(other), 'white: ' + names(bright), 'small: ' + names(small), 'wide: ' + names(wide)].join(', '));
  }
  var staff = menu.availableTabs().filter(function (t) { return t.group === 'Staff'; }).map(function (t) { return t.key; });
  ['staff-world', 'staff-company', 'staff-down', 'staff-carts', 'staff-ships', 'staff-npcs', 'staff-patrols', 'staff-economy', 'staff-dungeons', 'staff-worldevents', 'staff-dungeon-builder', 'player-base', 'combat-rules', 'fee-rules', 'roles', 'server-health', 'gameplay']
    .forEach(function (tab) { if (staff.indexOf(tab) < 0) { yes('Staff has ' + tab, false, staff.join(' ')); return; } go(tab); look(tab); });
  go('player-base');
  yes('Base stats says what a point in the tree adds on top', /What Comes on Top \(Not Base\)/.test(text()) && /Vitality, a point/.test(text()) && !/Toughness, a point/.test(text()));

  // ------------------------------------------------------------------- B --
  // The war's stage (#513)
  go('staff-world');
  all('tr').filter(function (r) { return /Unrest/.test(r.textContent); })[0].click();
  sends('a stage is proposed', '/world propose unrest', function () { press('Propose This Stage'); });
  var office = copy(D.office); office.world.pending = {id: 'unrest', name: 'Unrest', by: 'Ada', at: 77}; menu.setOffice(office);
  yes('a proposal waits under its name and who made it', /Waiting: Unrest/.test(text()) && /by Ada/.test(text()));
  sends('it is confirmed after a question', '/world confirm unrest 77', function () { press('Confirm'); sure(); });
  sends('or dropped', '/world drop 77', function () { press('Drop'); });
  press('Add a Stage'); type('Short name', 'Bad Name'); silent('a short name with a space is not sent', /small letters/, function () { press('Save'); });
  type('Short name', 'siege'); type('Name', 'Siege'); type('What it says', 'Whiterun is under siege.');
  press('Save');
  yes('a new stage goes with what was typed', last().indexOf('/world catalogue add 3 siege ') === 0 && JSON.parse(decodeURIComponent(last().split(' ').pop())).text === 'Whiterun is under siege.', last());

  // The trading company's terms (#512)
  go('staff-company');
  silent('nothing changed is nothing proposed', /Change a term first/, function () { press('Propose'); });
  type('Posting a haul', 'lots'); silent('a term that is not a whole number is not sent', /whole number/, function () { press('Propose'); });
  type('Posting a haul', '35'); type('Company cut of a haul', '8');
  sends('Propose sends only the terms that changed', '/companyterms propose post=35 cut=8', function () { press('Propose'); });
  sends('Confirm asks, and names the proposal', '/companyterms confirm ' + D.office.company.pending.at, function () { press('Confirm'); sure(); });
  sends('Drop', '/companyterms drop ' + D.office.company.pending.at, function () { press('Drop'); });

  // How long somebody is down (#6409)
  go('staff-down');
  type('Down before waking, minutes and seconds', '45:00'); silent('past its most is not sent, and both ends are named', /0:01 to 30:00/, function () { press('Save'); });
  type('Down before waking, minutes and seconds', '12:30'); sends('the clock is saved in seconds', '/downstaff seconds 750', function () { press('Save'); });

  // Which role may do what (#9310): Owner, Co-Owner and the leads may do all of it, so they are one column with nothing to press
  go('roles');
  var heads = all('.role-grid th').map(function (h) { return h.textContent; }), rights = all('.role-grid tr').slice(1);
  yes('the Council is one column, then each role that has switches', heads.join() === 'Tab or tool,Council,Dev,Gamemaster,Trial Gamemaster,Loremaster,Moderator,Content Creator,Support', heads.join());
  yes('every row has one tick, the Council\'s, and it names who that is', rights.length === D.view.roles.fields.length && rights.every(function (r) {
    return r.cells.length === heads.length && r.textContent.split('\u2713').length === 2 && r.cells[1].textContent === '\u2713' && !r.cells[1].querySelector('button') &&
      r.cells[1].querySelector('.ok').title === 'Always: Owner, Co-Owner, Lead Dev, Lead Gamemaster, Lead Loremaster, Lead Moderator, Lead Content Creator, Lead Support';
  }), text().slice(0, 300));
  box('Moderator, Kick').click();
  sends('a switch of another role is saved for that role alone', '/menustaff roles 5 ' + encodeURIComponent(JSON.stringify([['Moderator', 'kick', true]])), function () { press('Save'); });
  var saved = copy(D.view); saved.at = Date.now() + 1; saved.roles.revision = 6; saved.roles.overrides.Moderator = {kick: true}; menu.setData(saved);
  yes('and is saved once the server says so', /Saved/.test(text()) && box('Moderator, Kick').title === 'Set to allowed' && box('Support, Kick').title === 'By default not allowed', text().slice(0, 100));

  // Drivers and fares (#1635)
  go('staff-carts');
  sends('a driver is stopped after a question', '/ride staff all stop whiterun', function () { inRow('Bjorlam', 'Stop'); sure(); });
  sends('and one who stopped is started', '/ride staff all start dawnstar', function () { inRow('Alfarinn', 'Start'); });
  sends('a hold goes back to the default', '/ride staff all hold-default rift', function () { press('Use the Default'); });

  // Ports and routes (#2700), stops and roads (#3158)
  go('staff-ships');
  sends('a port is taken out of the draft', '/ship draft unport dawnstar:pier', function () { inRow('Dawnstar pier', 'Remove'); });
  ['bad key', 'bad@key', ':key', '', new Array(66).join('a')].forEach(function (bad) {
    type('key', bad); pick('Hold', 'Whiterun'); type('name people read', 'New quay');
    silent('the key ' + JSON.stringify(bad.slice(0, 12)) + ' is not sent, and the page says what a key is', /1 to 64 small letters/, function () { press('Put in the Draft'); });
  });
  type('key', '  North:Quay_1.a-b  '); sends('a good one goes in small letters', '/ship draft port north:quay_1.a-b whiterun New quay', function () { press('Put in the Draft'); });
  pick('From', 'Windhelm docks'); pick('To', 'Windhelm docks'); silent('a route needs two places', /two different places/, function () { press('Put in the Draft', 1); });
  pick('To', 'Raven Rock'); type('minutes', '40'); sends('a route goes with its minutes', '/ship draft route windhelm:docks ravenrock:docks 40', function () { press('Put in the Draft', 1); });
  type('Windhelm docks to Solitude docks, minutes', '30'); yes('minutes changed on a route go in the draft', last() === '/ship draft route windhelm:docks solitude:docks 30', last());
  sends('Confirm asks for a reason and names the draft it read', '/ship confirm b1 New pier', function () { press('Confirm'); sure('New pier'); });
  sends('Drop the draft', '/ship draft reset', function () { press('Drop the Draft'); });
  press('Move a Ship');
  silent('a ship goes nowhere before a port is picked', /Pick where The Red Wave goes/, function () { inRow('The Red Wave', 'Move It'); });
  yes('a ship is not offered the port it lies in', offered('Pick a port').join() === 'Solitude docks,Dawnstar pier,Raven Rock', offered('Pick a port').join());
  pick('Pick a port', 'Dawnstar pier');
  yes('nor one at sea the port it left or is bound for', offered('Pick a port', 1).join() === 'Windhelm docks,Dawnstar pier', offered('Pick a port', 1).join());
  sends('Move it sends the ship and the port', '/ship move The Red Wave dawnstar:pier', function () { inRow('The Red Wave', 'Move It'); });
  var ships = copy(D.ships); ships.waiting = [{hold: 'ship-1', out: 'p7', count: 2, item: 'Iron ingot', to: 'Ada', at: Date.now()}]; window.thornswoodShip.setData(ships);
  press('Being Handed Out');
  sends('They have it', '/ship settle ship-1 p7 have', function () { press('They Have It'); });
  sends('Put it back aboard', '/ship settle ship-1 p7 back', function () { press('Put It Back Aboard'); });
  press('Cart Stops and Roads');
  yes('the carts have no crate open and a road under way', /Open a crate at a cart stop first/.test(text()) && /Imani Saadia/.test(text()));
  press('Bring It In'); sends('a cart is brought in on the second press', '/cart bring cart-3', function () { press('Press Again to Bring It In'); });

  // The dungeons people walk into (#9570)
  go('staff-dungeons');
  yes('each dungeon says what it is, how it stands and who is inside', /131 places with a tier/.test(text()) && /Bleak Falls Barrow\s*Falkreath1 to 4OpenOmenTwice as many34/.test(text()), text().slice(0, 300));
  // The page's clock is held for this, so what it says does not depend on how fast the machine is.
  var clock = Date.now, held = D.world.dungeons.rows[2].until - 95000;
  Date.now = function () { return held; };
  world('dungeons');
  yes('a cooldown says what is left of it', /Halted Stream CampWhiterun2Cooldown 1:35/.test(text()), text().slice(0, 400));
  held += 1000; await wait(1100);
  yes('and counts down', /Halted Stream CampWhiterun2Cooldown 1:34/.test(text()), text().slice(0, 400));
  Date.now = clock;
  function wire(v) { return encodeURIComponent(JSON.stringify(v)); }
  yes('one whose cooldown is over waits its turn, and the page says how many are active', /PinewatchFalkreath1 to 2Waits its turn/.test(text()) && /Active Now\s*30 of 30/.test(text()), text().slice(-600));
  sends('an empty one goes on its cooldown at once', '/staffworld dungeons cooldown ' + wire('Ironbind Barrow'), function () { inRow('Ironbind Barrow', 'Close Now'); });
  silent('one with people inside says how many first', /Press Again: 3 Inside/, function () { inRow('Bleak Falls Barrow', 'Close Now'); });
  sends('and goes on the second press', '/staffworld dungeons cooldown ' + wire('Bleak Falls Barrow'), function () { inRow('Bleak Falls Barrow', 'Press Again: 3 Inside'); });
  yes('the omen over a place somebody is in is only read', !box('Omen over Bleak Falls Barrow') && /Bleak Falls Barrow.*Twice as many/.test(all('tr').filter(function (r) { return r.cells[0].textContent === 'Bleak Falls Barrow'; })[0].textContent));
  yes('an empty place offers the omens that fit it, and says which is this week\'s', offered('Omen over Ironbind Barrow').join() === 'None,Twice as many,No light, this week,Two bosses', offered('Omen over Ironbind Barrow').join());
  sends('an admin puts another over it', '/staffworld dungeons omen ' + wire(['Ironbind Barrow', 'bosses']), function () { pick('Omen over Ironbind Barrow', 'Two bosses'); });
  sends('or takes it off', '/staffworld dungeons omen ' + wire(['Ironbind Barrow', '']), function () { pick('Omen over Ironbind Barrow', 'None'); });
  sends('Open Now', '/staffworld dungeons open ' + wire('Halted Stream Camp'), function () { inRow('Halted Stream Camp', 'Open Now'); });
  sends('Teleport goes to its door', '/staffworld dungeons goto ' + wire('Halted Stream Camp'), function () { inRow('Halted Stream Camp', 'Teleport'); });
  yes('a dungeon staff built says Custom Dungeon, open or with the time left, and has the same buttons',
    /Morvunskar\s*Custom Dungeon\s*Eastmarch2Open1/.test(text()) && /Old Hall\s*Custom Dungeon\s*Eastmarch2Cooldown 1[12]:\d\d/.test(text()) && !/builder/.test(text()));
  sends('and opens at once', '/staffworld dungeons open ' + wire('Old Hall'), function () { inRow('Old Hall', 'Open Now'); });
  silent('Shut Down asks for a second press', /Press Again/, function () { inRow('Ironbind Barrow', 'Shut Down'); });
  sends('and goes on it', '/staffworld dungeons shut ' + wire('Ironbind Barrow'), function () { inRow('Ironbind Barrow', 'Press Again'); });
  yes('one that is shut down says so, and only opens', /Kilkreath RuinsHaafingar1 to 3Shut DownOmenNoneTeleportOpen Now/.test(text()), text().slice(0, 700));
  silent('Close All says how many are inside', /Press Again: 11 Inside/, function () { press('Close All'); });
  sends('and goes on the second press', '/staffworld dungeons closeall ' + wire(''), function () { press('Press Again: 11 Inside'); });
  silent('Open All asks for a second press', /Press Again to Open All/, function () { press('Open All'); });
  sends('and goes on it', '/staffworld dungeons openall ' + wire(''), function () { press('Press Again to Open All'); });
  silent('Shut Down All, in red, says how many are inside', /Press Again: 11 Inside/, function () { yes('Shut Down All is red', /\bbad\b/.test(button('Shut Down All').className), button('Shut Down All').className); press('Shut Down All'); });
  sends('and goes on the second press', '/staffworld dungeons shutall ' + wire(''), function () { press('Press Again: 11 Inside'); });
  world('dungeons', {dungeons: Object.assign({}, D.world.dungeons, {allShut: true})});
  yes('while it is on the button reads Reopen All', !!button('Reopen All') && !button('Shut Down All'));
  silent('which asks for a second press', /Press Again to Reopen All/, function () { press('Reopen All'); });
  sends('and goes on it', '/staffworld dungeons reopenall ' + wire(''), function () { press('Press Again to Reopen All'); });
  world('dungeons');
  yes('who a door turned away is under them, with why', /Turned Away at the Door/.test(text()) && /Imani Saadia 1204Bleak Falls Barrow4Tier 4 needs 3 or more.* 2 times/.test(text()), text().slice(-900));
  sends('the next page is asked for', '/staffworld dungeons query ' + wire(['', 20]), function () { press('More'); });
  type('Find a place', 'barrow'); await wait(400);
  yes('and a place by name', last() === '/staffworld dungeons query ' + wire(['barrow', 0]), last());
  world('dungeons', {admin: false});
  yes('who is not an admin reads and goes there', !button('Open Now') && !button('Close Now') && !button('Shut Down') && !button('Open All') && !button('Close All') && !button('Shut Down All') && !!button('Teleport') && !box('Omen over Ironbind Barrow') && /Ironbind Barrow.*No light/.test(text()) && /Bleak Falls Barrow/.test(text()));

  // The world events (#9721, #9722)
  go('staff-worldevents');
  yes('each world event says whether it is on, what stands and what it holds', /1 of 2 on/.test(text()) && /The Undead Uprising/.test(text()) && /61 standing, 19 fallen, of 80/.test(text()) &&
    /31 buildings, the cities of Whiterun/.test(text()) && /74 gone/.test(text()), text().slice(0, 400));
  silent('switching one off asks a second press first', /Press Again: Its Enemies Go/, function () { inRow('The Undead Uprising', 'Switch Off'); });
  sends('and goes on the second press, with the view\'s revision', '/staffworld worldevents switch ' + wire([12, 'undead-uprising', false]), function () { inRow('The Undead Uprising', 'Press Again: Its Enemies Go'); });
  press('Switch On', 0);
  sends('one that is off is switched on, and says what people lose by it (#10494)', '/staffworld worldevents switch ' + wire([12, 'held-whiterun', true]), function () { inRow('Whiterun Held', 'Press Again: Its Enemies Stand, and the 3 Claims There and What Is Stored in Them Are Lost'); });
  press('Bring Its People Back');
  sends('a freed city\'s people are brought back', '/staffworld worldevents people ' + wire([12, 'held-whiterun']), function () { inRow('Whiterun Held', 'Press Again'); });
  press('Switch Every Event On');
  sends('every event at once', '/staffworld worldevents all ' + wire([12, true]), function () { press('Press Again: Every One Stands, and 3 Claims Are Lost'); });
  yes('the uprising, on, has no Bring Its People Back', !all('tr').filter(function (r) { return /The Undead Uprising/.test(r.textContent); })[0].textContent.includes('Bring Its People Back'));
  // A friend's prayer for somebody who dropped out and died for good (#9581).
  yes('with no prayer there is nothing about them', !/Prayers to Arkay/.test(text()));
  var prayed = copy(D.world.worldevents); prayed.mayGive = true;
  prayed.prayers = [{id: 'p', at: 1798000300000, name: 'Imani Saadia', said: 'Arkay, the line fell and Kesh fell with it.', about: [{pid: 2300, who: 'Kesh Ironhand', event: 'The Siege of Markarth', at: 1798000060000, droppedAt: 1798000000000}]}];
  world('worldevents', {worldevents: prayed, admin: false});
  yes('a prayer says who dropped out, when, where they died and who prays', /Kesh Ironhand/.test(text()) && text().indexOf(new Date(1798000000000).toLocaleString()) > 0 && /The Siege of Markarth/.test(text()) && /the line fell/.test(text()) && /Imani Saadia/.test(text()), text().slice(0, 400));
  sends('one press gives them back', '/staffworld worldevents giveback ' + wire([2300]), function () { inRow('Kesh Ironhand', 'Give Back'); });
  prayed.mayGive = false; world('worldevents', {worldevents: prayed, admin: false});
  yes('staff who may not end a character read it and press nothing', /Kesh Ironhand/.test(text()) && !button('Give Back'));
  // Which factions fight the undead and the plague (#10494).
  world('worldevents', {});
  yes('the factions that always count are named, and the event that asks for one', /Vigilants of Stendarr and Dawnguard always count/.test(text()) && /The Cleansing of Falkreath/.test(text()));
  sends('any other faction has a tick', '/staffworld worldevents fighter ' + wire([12, 'Silver Hand', true]), function () { root.querySelector('[aria-label="Silver Hand"]').click(); });
  sends('and it can be taken away', '/staffworld worldevents fighter ' + wire([12, 'The Companions', false]), function () { root.querySelector('[aria-label="The Companions"]').click(); });
  world('worldevents', {admin: false});
  yes('who is not an admin only reads the events', !root.querySelector('[aria-label="Silver Hand"]') && !button('Switch On') && !button('Switch Off') && !button('Switch Every Event On') && /Whiterun Held/.test(text()));

  // ------------------------------------------------------------------- C --
  menu.setCharacter({creating: false, identity: {name: 'Brynja Ice-Veil', profile: 2155}});
  menu.setData(null);
  var S = copy(D.steward); menu.setOffice(copy(S));
  if (!menu.isOpen()) menu.open();
  body = root.querySelector('.body');
  yes('a Jarl has the Steward\'s, the Guard\'s and the Court member\'s pages', ['office-door', 'office-board', 'office-jail', 'office-box'].every(function (k) { return menu.availableTabs().some(function (t) { return t.key === k && t.group === 'Office'; }); }),
    menu.availableTabs().map(function (t) { return t.key; }).join(' '));
  ['office-door', 'office-board', 'office-jail', 'office-box'].forEach(function (tab) { menu.openTab(tab); look(tab); });

  menu.openTab('office-door');
  yes('the door opened last is on top, with its holder, its rent and what is owed', /Breezehome/.test(text()) && /Lydia Stone-Hand/.test(text()) && /50 gold every 7 days/.test(text()) && /you opened its door/.test(text()));
  silent('Evict asks first', /What is inside stays/, function () { press('Evict'); });
  sends('and then names the building', '/evict a:S', function () { sure(); });
  type('Weekly rent in gold', 'lots'); silent('a rent that is not a whole number of gold is not sent', /whole number of gold/, function () { press('Set Rent'); });
  type('Weekly rent in gold', '45'); sends('Set Rent', '/rent building a:S 45', function () { press('Set Rent'); });
  sends('No Rent', '/rent building a:S -', function () { press('No Rent'); });
  press('Rent Paid'); asked().querySelector('input').value = 'some'; silent('gold handed over is a whole number', /whole number above 0/, function () { asked().querySelector('.primary').click(); });
  menu.setOffice(copy(S)); if (asked()) asked().querySelector('button:not(.primary)').click();
  press('Rent Paid'); yes('it starts at all that is owed', asked().querySelector('input').value === '50');
  asked().querySelector('input').value = '30'; sends('Rent paid sends who paid and how much', '/rent building a:S paid 5 30', function () { asked().querySelector('.primary').click(); });
  all('tr').filter(function (r) { return /Severio Pelagia/.test(r.textContent); })[0].click();
  sends('a free building is given to somebody near', '/office grant 7 d:S', function () { press('Give'); Array.from(asked().querySelectorAll('tr')).filter(function (r) { return /Imani Saadia/.test(r.textContent); })[0].click(); sure(); });
  all('tr').filter(function (r) { return /The Drunken Huntsman/.test(r.textContent); })[0].click();
  press('Give'); yes('whoever holds it is not on the list, and has it taken from them', !/Imani Saadia/.test(asked().querySelector('table').textContent) && /Imani Saadia loses it/.test(asked().textContent));
  asked().querySelector('button:not(.primary)').click();
  sends('it is taken back', '/office take b:S', function () { press('Take Back'); sure(); });
  function claimOf() { return all('button').filter(function (b) { return b.textContent === 'Claim'; })[0]; }
  all('tr').filter(function (r) { return /Hall of the Dead/.test(r.textContent); })[0].click();
  yes('what only the Steward claims is listed, and not claimed away from its doors', claimOf().disabled && /Stand at one of its doors to claim it/.test(text()));
  var at = copy(S); at.buildings.filter(function (b) { return b.id === 'e:S'; })[0].near = true; menu.setOffice(at);
  sends('at its door it is', '/office take e:S', function () { claimOf().click(); sure(); });
  menu.setOffice(copy(S));
  all('tr').filter(function (r) { return /Stall 1,/.test(r.textContent); })[0].click();
  type('Weekly rent in gold', '20'); sends('a stall\'s rent is the stall\'s own line', '/stall rentby st1 20', function () { press('Set Rent'); });
  sends('and so is ending its claim', '/stall endby st1', function () { press('End the Claim'); sure(); });
  var away = copy(S); away.door = {id: 'z', name: 'Riverwood Trader', where: 'Falkreath', ours: false, openedAge: 1000}; menu.setOffice(away);
  yes('a door of another hold says whose it is', /Riverwood Trader, which you opened last, answers to Falkreath/.test(text()));
  menu.setOffice(copy(S));

  menu.openTab('office-board');
  silent('moving the board shows it first', /under the Gildergreen/, function () { press('Move It Here'); });
  document.dispatchEvent(new KeyboardEvent('keydown', {key: 'z', bubbles: true, cancelable: true}));
  sends('it goes with the turn it was given', '/board move whiterun 355', function () { all('button').filter(function (b) { return /^Set It Here/.test(b.textContent); })[0].click(); });
  type('A notice, gold', 'free'); silent('a fee is a whole number', /A notice: a whole number/, function () { press('Save the Fees'); });
  type('A notice, gold', '15'); sends('every fee goes in one Save', '/board fees whiterun 15,30,20,25,30', function () { press('Save the Fees'); });

  menu.openTab('office-jail');
  yes('each cell says who is in it, who locked it and how far it is', /Dragonsreach, east cellLockedVex Morrow/.test(text()) && /Hrothmar Coal-Hand6 m/.test(text()) && /Too far/.test(text()), text().slice(0, 300));
  sends('a locked cell within reach is unlocked', '/jailoffice unlock c0', function () { inRow('Dragonsreach, east cell', 'Unlock'); });
  menu.openTab('office-box');
  yes('the drop box has the rent, the fares and the parcels, with nothing to take', /Gold: 1,395/.test(text()) && /Bjorlam/.test(text()) && /Iron Ingot/.test(text()) && !button('Take'));
  press('Records, 3'); yes('and its records', /Torvald Grey-Mane/.test(text()) && /Took/.test(text()));

  // An office is one character's (#2551), and a role two accounts hold acts for neither.
  var two = copy(S); two.toHold = [{office: 'steward', hold: 'riften', where: 'Riften', role: 'Steward of Riften', by: null}]; two.clash = [{hold: 'markarth', where: 'Markarth', seat: 'Jarl'}]; menu.setOffice(two);
  menu.openTab('office'); look('office');
  yes('an office none of the account\'s characters holds is offered', /Held by none of your characters yet/.test(text()) && !/neither of you acts as Jarl/.test(text()));
  silent('Hold it here asks first', /Hold Steward of Riften with this character/, function () { press('Hold It Here'); });
  sends('and then takes it', '/office hold steward riften', function () { sure(); });
  menu.openTab('office-markarth'); look('office-markarth');
  yes('and one held twice says in its own court why it does nothing', /neither of you acts as Jarl/.test(text()) && !/Hold It Here/.test(text()));
  menu.setOffice({staff: true, pages: []});
  yes('an office taken away takes its pages', !menu.availableTabs().some(function (t) { return t.group === 'Office'; }));
  yes('nothing on any page threw', !errors.length, errors.slice(0, 3).join(' | '));
  return results;
}).toString() + ')(' + JSON.stringify(scripts) + ',' + require('../../tests/fixtures/esc-staff.js').toString() + ',' + JSON.stringify(require('../../tests/fixtures/game-page').css) + ')';
C.evaluate(browser, expression, 45000, { width: 1280, height: 720 }).then(function (rows) {
  rows.forEach(function (r) { console.log((r[1] ? 'PASS ' : 'FAIL ') + r[0]); });
  console.log(rows.filter(function (r) { return r[1]; }).length + ' passed, ' + rows.filter(function (r) { return !r[1]; }).length + ' failed');
  process.exitCode = rows.every(function (r) { return r[1]; }) ? 0 : 1;
}).catch(function (e) { console.error(e); process.exitCode = 1; });
