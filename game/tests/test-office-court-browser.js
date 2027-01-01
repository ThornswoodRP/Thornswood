'use strict';
// The Office pages of a hold's court (game/ui/thornswood-menu-court.js), pressed
// in a real browser: who has which tab, the line each button sends, what is
// typed kept while a view arrives, staff's Courts page and the tax limits under
// Fares and fees. The server's half is test-scenario-courts.js.
const path = require('path');
const C = require('../../tests/chrome-audio');
const scripts = ['theme', 'icons', 'skills', 'party', 'journal', 'help', 'settings'].map((name) => path.join(__dirname, '../ui/thornswood-' + name + '.js'))
  .concat(require('../../tests/fixtures/esc-menu').paths).map(C.fileUrl);
const browser = C.find();
if (!browser) { console.log('SKIP no Chrome'); console.log('0 passed, 0 failed, 1 skipped'); process.exitCode = 0; return; }
const expression = C.readText + ';(' + (function (sources) {
  var lines = [], results = [];
  function yes(test, ok) { results.push([test, !!ok]); }
  window.skyrimPlatform = { sendMessage: function () { } };
  window.thornswoodNet = { say: function (line) { lines.push(line); return true; } };
  sources.forEach(function (url) { (0, eval)(readText(url)); });
  var menu = window.thornswoodMenu, H = 3600000, now = Date.now(), KEY = 'court:whiterun';
  function person(pid, name, over) { return Object.assign({ pid: pid, name: name, on: true, chosen: true }, over); }
  /* The court as its Jarl sees it. */
  function court(over) {
    return Object.assign({ key: KEY, kind: 'hold', name: 'Whiterun Court', town: 'Dragonsreach', hold: 'whiterun', where: 'Whiterun',
      look: { letter: 'W', sigil: '', colours: ['#c9a35a', '#7a5a22', '#1b1408'] }, role: 'Jarl', hall: 'Dragonsreach', hallBoard: { up: false, here: true }, read: true, speak: true, canEvents: true,
      names: true, ranks: ['Captain', 'Guard', 'Recruit'], onGuard: false, people: [{ pid: 41 }, { pid: 42 }, { pid: 43 }],
      offer: [{ pid: 41, name: 'Ada' }, { pid: 42, name: 'Bjorn' }, { pid: 43, name: 'Hroth <x>' }, { pid: 44, name: 'Hroth <x>' }],
      seats: [{ seat: 'jarl', label: 'Jarl', held: [person(41, 'Ada')] }, { seat: 'steward', label: 'Steward', give: true, held: [person(42, 'Bjorn')] },
        { seat: 'housecarl', label: 'Housecarl', give: true, held: [] }, { seat: 'wizard', label: 'Court wizard', give: true, held: [person(45, 'Selene', { on: false })] },
        { seat: 'thane', label: 'Thane', give: true, many: true, held: [person(46, 'Corvus'), person(47, 'Imani')] }],
      guards: [{ pid: 43, name: 'Hroth <x>', on: true, rank: 'Captain', since: now - H, hours: 9 }, { pid: 48, name: 'Dagny', on: false, rank: 'Recruit', since: 0, hours: 1 }],
      picks: true, sees: true, pinner: true, notes: [{ id: 'n1', title: 'Watch', text: 'Two at the gate', name: 'Bjorn', at: now - H, hall: false }], chat: [],
      income: { tiles: [['Fares, 7 days', 412], ['Board Fees, 7 days', 180], ['Taxes, 7 days', 1310]], waiting: 0, opens: 'Jarl, Steward' },
      coffer: { place: 'a chest in Dragonsreach', here: false, takes: true, near: [], sees: true, gold: 14220, into: 0, out: 0, items: 0, locked: true,
        history: [{ at: now - H, what: 'Carriage fare, Whiterun to Riften', who: '', gold: 7 }] },
      taxes: { set: true, rates: { stalls: 10, guild: 5, building: 0, farm: 0 }, limits: { stalls: [0, 20], guild: [0, 10], building: [0, 50], farm: [0, 50] },
        owed: [{ name: 'Nazeem', gold: 1250 }], fares: { now: [10, 20, 10], usual: [10, 22, 10], set: true } },
      board: true, proclaims: true, posts: [{ at: 1001, title: 'Tax', text: 'A tenth to the hold', by: 'Torvald', until: now + 4 * 24 * H + H }, { at: 1000, title: 'Order', text: '<b>No</b> weapons', until: 0 }] }, over);
  }
  // A guard reads the seats and the guards, and nothing of the gold.
  var guard = court({ names: false, offer: undefined, ranks: undefined, role: 'Guard', onGuard: true, picks: false, sees: false, pinner: false, canEvents: false, taxes: undefined,
    income: undefined, coffer: null, proclaims: false });
  function view(rows, more) { menu.setGroups(Object.assign({ profile: 41, error: '', rows: rows, can: {}, at: Date.now() }, more)); }
  var root;
  function all(sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
  function named(text, sel) { return all(sel || 'button').filter(function (b) { return b.textContent === text; })[0]; }
  function press(text, sel) { var b = named(text, sel); if (!b) throw Error('no button ' + text + ' in ' + root.textContent.slice(0, 600)); b.click(); }
  function field(label) { var b = all('[aria-label]').filter(function (x) { return x.getAttribute('aria-label') === label; })[0]; if (!b) throw Error('no field ' + label); return b; }
  function type(label, text) { var b = field(label); b.value = text; b.dispatchEvent(new Event(b.tagName === 'SELECT' ? 'change' : 'input')); return b; }
  function agree() { root.querySelector('.menu-leave .primary').click(); }
  function last() { return lines[lines.length - 1]; }
  function sent(verb) { return '/group-v1 ' + JSON.stringify([verb, KEY].concat(Array.prototype.slice.call(arguments, 1))); }
  function line(text) { return all('.g-t tr').filter(function (r) { return r.textContent.indexOf(text) >= 0; })[0]; }
  function on(text, button) { Array.prototype.filter.call(line(text).querySelectorAll('button'), function (b) { return b.textContent === button; })[0].click(); }
  function tabs() { return menu.availableTabs().filter(function (t) { return t.key.indexOf('group-') === 0; }).map(function (t) { return t.label; }).join(' '); }
  function words() { return root.textContent.replace(/\s+/g, ' '); }

  menu.setCharacter({ creating: false, identity: { name: 'Ada', profile: 41 } });
  menu.open();
  root = document.getElementById('ts-menu');
  var before;

  // ---- who sees what
  view([court()]);
  yes('a Jarl has every page of the court', tabs() === 'Seats Guards Coffer Taxes Board Events Chat');
  view([guard]);
  yes('a guard has the seats, the guards, the board and the chat, and nothing of the gold', tabs() === 'Seats Guards Board Events Chat' || tabs() === 'Seats Guards Board Chat');

  // ---- Seats
  view([court()]); menu.openTab('group-' + KEY + '-seats');
  yes('the header is the hold and its hall', /Whiterun CourtHold \u00b7 Dragonsreach/.test(words()));
  yes('each seat has its line, an empty one too, and a Thane each', ['Jarl', 'Steward', 'Housecarl', 'Court wizard'].every(line) && /Empty/.test(line('Housecarl').textContent) && !!line('Corvus') && !!line('Imani'));
  yes('nobody takes the Jarl\'s seat here', !line('Jarl').querySelector('button'));
  on('Housecarl', 'Name Somebody');
  yes('two of one name are told apart by their number', Array.prototype.map.call(field('Housecarl').children, function (o) { return o.textContent; }).join('|') === 'Ada, 41|Bjorn, 42|Hroth <x>, 43|Hroth <x>, 44');
  type('Housecarl', '44'); press('Name Them');
  yes('Name sends the seat and the number', last() === sent('seat', 'housecarl', 44) && !root.querySelector('.g-form'));
  on('Bjorn', 'Change');
  yes('Change offers everybody but who holds it', Array.prototype.every.call(field('Steward').children, function (o) { return o.value !== '42'; }));
  type('Steward', '43');
  view([court({ role: 'Jarl and Guard' })]);
  yes('a view that arrives leaves the pick as it is', field('Steward').value === '43');
  press('Name Them');
  yes('and it is sent', last() === sent('seat', 'steward', 43));
  on('Selene', 'Remove'); before = lines.length;
  yes('Remove asks first', !!root.querySelector('.menu-leave'));
  agree();
  yes('then sends the seat and who', lines.length === before + 1 && last() === sent('unseat', 'wizard', 45));
  on('Corvus', 'Remove'); agree();
  yes('a Thane is taken back by themselves', last() === sent('unseat', 'thane', 46));

  // ---- Guards
  menu.openTab('group-' + KEY + '-guards');
  yes('a guard on shift says since when, and the hours of the week', /On since (\w+ )?\d\d:\d\d9 h/.test(line('Hroth').textContent.replace('CaptainGuardRecruit', '')) && /Off1 h/.test(line('Dagny').textContent.replace('CaptainGuardRecruit', '')));
  type('Rank of Dagny', 'Guard');
  yes('a rank is picked from the list', last() === sent('rank', 48, 'Guard'));
  press('Add a Guard'); type('Guard', '44'); press('Name Them');
  yes('Add a guard sends who', last() === sent('guard', 44));
  on('Dagny', 'Remove'); agree();
  yes('Remove', last() === sent('unguard', 48));
  yes('a Jarl who is no guard has no shift', !named('Start Shift') && !named('End Shift'));
  view([guard], { profile: 41 });
  yes('a guard names nobody', !named('Add a Guard') && !named('Remove') && !root.querySelector('.g-t select'));
  press('Start Shift');
  yes('and goes on shift with one press', last() === sent('shift', true));
  view([court(Object.assign({}, guard, { guards: [{ pid: 41, name: 'Ada', on: true, rank: 'Guard', since: now, hours: 0 }] }))]);
  press('End Shift');
  yes('and off with another', last() === sent('shift', false));

  // ---- Coffer
  view([court()]); menu.openTab('group-' + KEY + '-coffer');
  yes('the coffer shows its gold and what came in by kind', /14,220 gold/.test(words()) && /Fares, 7 Days\+412/.test(words()) && /Board Fees, 7 Days\+180/.test(words()) && /Taxes, 7 Days\+1,310/.test(words()) && /Jarl, Steward/.test(words()));
  view([court({ coffer: null, income: { tiles: [['Fares, 7 days', 24]], waiting: 24, opens: 'Jarl, Steward', rows: [{ at: now, what: 'Notice on the Whiterun board', who: '', gold: 10 }] } })]);
  yes('with no chest yet, what waits for one is said, and its history', /No coffer yet/.test(words()) && /Waiting for a Chest24 gold/.test(words()) && /Notice on the Whiterun board/.test(words()) && !!named('Make This Chest the Coffer'));

  // ---- Taxes
  view([court()]); menu.openTab('group-' + KEY + '-taxes');
  yes('the limits staff set are beside the taxes', /Limits Staff Set/.test(words()) && /Stall Sales0 to 20%/.test(words()) && /Buildings, Plots0 to 50 gold/.test(words()));
  type('Stall sales', '21'); before = lines.length; press('Save');
  yes('more than staff allow is refused before it is sent', lines.length === before && /Stall sales: 0 to 20\./.test(root.textContent));
  type('Stall sales', '12'); type('A claimed building, a week', '25');
  view([court({ chat: [{ at: now, name: 'x', text: 'y' }] })]);
  yes('a view that arrives leaves what is typed', field('Stall sales').value === '12');
  press('Save');
  yes('Save sends all four, and no fares when none is changed', last() === sent('taxes', { stalls: 12, guild: 5, building: 25, farm: 0 }) && lines.length === before + 1);
  yes('the fares say the staff default beside them', /staff default 22/.test(line('Carriage, another hold').textContent));
  type('Ferry', '14'); before = lines.length; press('Save');
  yes('and the same Save sends them by themselves', last() === sent('fares', [10, 20, 14]) && lines.length === before + 1);
  yes('who owes is listed', /Nazeem1,250/.test(words()));
  var steward = court(); steward.taxes.set = false; view([steward]);
  yes('a Steward reads the taxes and sets the fares', !all('[aria-label="Stall sales"]').length && !!field('Ferry') && all('button').filter(function (b) { return b.textContent === 'Save'; }).length === 1);
  steward.taxes.fares.set = false; view([steward]);
  yes('the rest of the court reads both', !root.querySelector('.g-t input') && !named('Save'));

  // ---- Board
  view([court()]); menu.openTab('group-' + KEY + '-board');
  yes('a proclamation says who wrote it and when it comes down', /Torvald, .*comes down in 4 days/.test(words()) && /until taken down/.test(words()));
  type('Heading', 'By order'); type('What it says', 'No weapons'); press('30 Days');
  yes('a pick of days keeps what is typed', field('Heading').value === 'By order');
  press('Post It');
  yes('Post it sends the heading, the words and the days', last() === sent('proclaim', 'By order', 'No weapons', 30) && field('Heading').value === '');
  before = lines.length; press('Post It');
  yes('nothing is posted empty', lines.length === before);
  all('.g-pin')[1].querySelector('button').click(); agree();
  yes('Take down sends which', last() === sent('takedown', 1000));
  press('Put the Hall Board Here'); yes('Put the hall board here sends it', last() === sent('hang'));
  yes('the court\'s own notes are below, with Pin a note', /Two at the gate/.test(words()) && !!named('Pin a Note'));
  yes('words are text, never page', !root.querySelector('.g-pin div b'));
  view([guard]);
  yes('a guard reads them and posts none', /A tenth to the hold/.test(words()) && !named('Post It') && !named('Take Down') && !named('Pin a Note'));

  // ---- every box says what it is for
  view([court()]);
  menu.availableTabs().filter(function (t) { return t.key.indexOf('group-') === 0; }).forEach(function (t) {
    menu.openTab(t.key);
    ['Name somebody', 'Add a Guard'].forEach(function (b) { if (named(b)) press(b); });
    yes(t.label + ' names every box and list on it', all('input, textarea, select').every(function (b) { return b.getAttribute('aria-label') || b.closest('label'); }));
    if (named('Back')) press('Back');
  });

  // ---- what an office lets them do is in the court (Patrick, 28 Dec)
  function sections() { return all('.section-nav button').map(function (b) { return b.textContent; }).join(' | '); }
  function inside() { return all('.panel > .nav button').map(function (b) { return b.textContent; }).join(' '); }
  function hall(hold, name, cell) { return { hold: hold, where: name, canLock: true, people: [], cells: [{ id: cell, name: 'Cell 1', locked: true, by: 'Dagny', in: ['Vex'], metres: 3, canLock: true }] }; }
  function at(hold, where, seat) { return { hold: hold, where: where, seat: seat }; }
  var office = { jarls: [at('whiterun', 'Whiterun', 'Jarl')], stewardOf: [], courtOf: [], guardOf: [at('riften', 'Riften', 'Guard')], toHold: [], clash: [], steward: true, staff: false, pages: [], door: null, grant: [],
    buildings: [{ id: 'a', name: 'Breezehome', hold: 'whiterun', by: null, rent: null, owing: [], free: true, kind: 'building' }],
    boards: [{ hold: 'whiterun', where: 'whiterun', near: '', facing: 0, moved: 0, fees: [] }], stand: { near: '', facing: 0 },
    jails: [hall('whiterun', 'Dragonsreach Dungeon', 'c1'), hall('riften', 'Riften Jail', 'c2')], courtBoxes: [{ hold: 'whiterun', where: 'Whiterun', rows: [], records: [], fares: [], rent: 0, gold: 0 }] };
  var book1 = { key: 'book:c', kind: 'faction', name: 'Mages of the North', faction: 'College of Winterhold', read: true, people: [], look: {}, roles: [], priceList: [], submitted: [], notes: [], chat: [] };
  var college = { key: 'college:winterhold', kind: 'college', name: 'The College', within: 'College of Winterhold', look: {}, people: [], schools: [], halls: [], lessons: [] };
  menu.setOffice(office); view([court(), book1, college], { can: { business: true } });
  menu.openTab('office-jail');
  yes('each court and faction is one entry, with New Group last (' + sections() + ')', sections() === 'Whiterun Court | Mages of the North | Riften Court | New Group');
  yes('the court has its own tabs and what the offices give, in one row (' + inside() + ')', inside() === 'Seats Guards Jails Places Coffer Taxes Drop Box Board Notice Board Events Chat');
  yes('Jails is this court\'s jail alone, and no column says how long a cell has been locked (' + all('th').map(function (h) { return h.textContent; }).join() + ')', /Dragonsreach Dungeon/.test(words()) && !/Riften Jail/.test(words()) &&
    all('th').map(function (h) { return h.textContent; }).join() === 'Cell,State,In it,Locked by,You are,');
  menu.openTab('office-jail-riften');
  yes('the jail of another hold is in that hold\'s court', /Riften Jail/.test(words()) && !/Dragonsreach Dungeon/.test(words()) && inside().indexOf('Seats') < 0);
  press('Unlock'); yes('and its button names its own cell', last() === '/jailoffice unlock c2');
  menu.openTab('group-college:winterhold-college');
  yes('the College is a tab of its faction, whatever that calls itself (' + inside() + ')', inside() === 'People Prices Board Chat College' && all('.section-nav .on').map(function (b) { return b.textContent; }).join() === 'Mages of the North');
  view([college]); menu.openTab('group-college:winterhold-college');
  yes('and somebody of the College who is not in that faction sees it by the faction\'s name', all('.section-nav .on').map(function (b) { return b.textContent; }).join() === 'College of Winterhold');
  menu.setOffice(null); view([court()]);

  // ---- staff
  var book = { key: 'book:a', kind: 'business', name: 'The Bee', ownerName: 'Ada', staff: true, read: true, people: [], look: {}, roles: [], priceList: [], submitted: [], notes: [] };
  view([court({ staff: true, role: '' }), book]);
  yes('staff have Courts and Businesses and factions, each its own list', menu.availableTabs().filter(function (t) { return /^staff-(courts|groups)$/.test(t.key); }).length === 2 && !tabs());
  menu.openTab('staff-groups');
  yes('a court is not in the list of businesses', /The Bee/.test(root.querySelector('.g-t').textContent) && !/Whiterun/.test(root.querySelector('.g-t').textContent));
  menu.openTab('staff-courts');
  yes('Courts says who is Jarl, and how many guards are on shift', /WhiterunAda21Open/.test(root.querySelector('.g-t').textContent) && !/The Bee/.test(root.querySelector('.g-t').textContent));
  press('Open'); on('Housecarl', 'Name Somebody'); type('Housecarl', '43'); press('Name Them');
  yes('and staff name somebody from it', last() === sent('seat', 'housecarl', 43));

  // ---- the limits, under Fares and fees
  var LIMITS = { stalls: [0, 20], guild: [0, 10], building: [0, 50] };
  menu.setData({ at: 1, tabs: [{ key: 'fee-rules', label: 'Fares and Fees', ready: true, via: 'fees' }], feeRules: { fares: [], boards: [], taxes: LIMITS } });
  menu.openTab('fee-rules');
  type('Stall sales, most', '15'); press('Save');
  yes('staff set what a Jarl may tax, with what they saw it was', last() === '/menustaff fees ' + encodeURIComponent(JSON.stringify(['taxes', LIMITS, { stalls: [0, 15], guild: [0, 10], building: [0, 50] }])));
  return results;
}).toString() + ')(' + JSON.stringify(scripts) + ')';
C.evaluate(browser, expression, 45000).then(function (rows) {
  rows.forEach(function (r) { console.log((r[1] ? 'PASS ' : 'FAIL ') + r[0]); });
  console.log(rows.filter(function (r) { return r[1]; }).length + ' passed, ' + rows.filter(function (r) { return !r[1]; }).length + ' failed');
  process.exitCode = rows.every((r) => r[1]) ? 0 : 1;
}).catch(function (e) { console.error(e); process.exitCode = 1; });
