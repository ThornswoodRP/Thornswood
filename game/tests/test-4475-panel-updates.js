'use strict';
// test-4475-panel-updates.js
//
// An update from the server changes what changed in a panel and keeps the
// rest (#4475). The panels used to put every update in with innerHTML, which
// threw away the field somebody was typing in: focus fell to the page and the
// text went back to what the server last said, every second or so. Measured in
// Chromium on 26 Nov before the change: the trader's and the ship's counts
// went back to 1 and 5 with focus on the page, and the drop box lost a row's
// count. Now they are kept, a count stays with its item when the list moves,
// a press meant for a gone row never lands on another, the P panel is left
// alone when only positions move, and Join now and Choose another character
// answer Enter and Space while waiting in line.
//
// Runs the real pages and the real bridge in tests/fixtures/panel-page.js.
//
//   node game/tests/test-4475-panel-updates.js
//
// Read only.
const fs = require('fs'), path = require('path');
const makePage = require('../../tests/fixtures/panel-page');
const root = path.join(__dirname, '../..');
const ui = name => fs.readFileSync(path.join(root, 'game/ui/thornswood-' + name + '.js'), 'utf8');
let pass = 0, fail = 0;
function yes(what, ok) { console.log((ok ? 'PASS ' : 'FAIL ') + what); ok ? pass++ : fail++; }
const copy = v => JSON.parse(JSON.stringify(v));
function page(name, word, view) {
  const p = makePage();
  p.run('bridge', ui('bridge'));
  p.run(name, ui(name));
  p.api = p.win['thornswood' + word];
  p.view = copy(view);
  p.feed = change => { if (change) change(p.view); p.api.setData(copy(p.view)); };
  p.feed();
  if (!p.api.isOpen()) p.api.open();
  p.byLabel = label => p.doc.querySelectorAll('input').find(n => n.getAttribute('aria-label') === label) || null;
  p.type = (node, text) => { node.focus(); node.value = text; node.selectionStart = 1; node.selectionEnd = 1; if (node.oninput) node.oninput.call(node); };
  return p;
}

// ------------------------------------------------------ the trader --
const trader = { open: true, sessionId: 'm1', trader: 'Smith', place: 'Whiterun', canTrade: true, purse: 100, quests: [],
  offers: [{ name: 'Iron Ingot', buy: 5, sell: 10, maxSell: 3, carried: 3, stock: 4 },
           { name: 'Steel Ingot', buy: 8, sell: 16, maxSell: 2, carried: 2, stock: 6 }] };
{
  const p = page('merchant', 'Merchant', trader);
  // It opens on guild work: Trade is on its head, and Sell and Buy are tabs of it.
  const to = side => { const trade = p.doc.querySelector('[data-mode="trade"]'); if (trade) trade.click(); p.doc.querySelector('[data-page="' + side + '"]').click(); };
  to('sell');
  const field = p.byLabel('Sell count for Steel Ingot');
  p.type(field, '2');
  p.feed(v => { v.purse = 90; });
  yes('trader: a count being typed is the same field after an update', p.byLabel('Sell count for Steel Ingot') === field);
  const now = p.byLabel('Sell count for Steel Ingot');
  yes('trader: it keeps its focus, its text and its caret', !!now && p.doc.activeElement === now && now.value === '2' && now.selectionStart === 1);
  p.feed(v => { v.offers.shift(); });
  yes('trader: when a line above it goes, the count stays with its item', p.byLabel('Sell count for Steel Ingot') === field && field.value === '2' && p.doc.activeElement === field);
  const sell = p.doc.querySelector('[data-verb="sell"]');
  yes('trader: the button is the one of the line that is left', sell.getAttribute('data-name') === 'Steel Ingot');
  field.max = field.getAttribute('max'); field.setCustomValidity = () => { }; field.reportValidity = () => { };
  sell.click();
  yes('trader: Sell sends the count typed for that item', p.sent.at(-1) === '/merchant sell 2 @8 Steel Ingot');
  sell.focus();
  p.feed(v => { v.offers = []; });
  const dialog = p.doc.querySelector('[role="dialog"]');
  yes('trader: a focused button whose line is gone hands focus to the dialog, not to another line', p.doc.activeElement === dialog);
  p.feed(v => { v.offers = copy(trader.offers); });
  to('buy');
  p.type(p.byLabel('Buy count for Iron Ingot'), '4');
  p.feed(v => { v.sessionId = 'm2'; });
  to('buy');
  const fresh = p.byLabel('Buy count for Iron Ingot');
  yes('trader: another session gets new fields, with nothing typed for the last one', !!fresh && fresh.value !== '4');
}

// ------------------------------------------------------ the dock --
{
  const dock = { open: true, mode: 'dock', port: { name: 'Solitude' },
    holds: [{ id: 'S1', used: 2, max: 24, lines: [{ line: 1, count: 5, item: 'Ore', forName: 'A', canCollect: true },
                                                   { line: 2, count: 3, item: 'Hide', forName: 'A', canCollect: true }] }] };
  const p = page('ship', 'Ship', dock);
  const field = p.doc.getElementById('ts-ship-c-S1-2');
  p.type(field, '2');
  p.feed(v => { v.holds[0].lines.shift(); v.holds[0].used = 1; });
  yes('dock: a count stays typed and focused when the line above it is collected', p.doc.getElementById('ts-ship-c-S1-2') === field && field.value === '2' && p.doc.activeElement === field);
}

// ------------------------------------------------------ the drop box --
{
  const box = { open: true, hold: 'whiterun', where: 'Whiterun', packGold: 50,
    rows: [{ n: 1, count: 3, what: 'Bread', mine: true }, { n: 2, count: 4, what: 'Apple', mine: true }],
    pack: [{ mark: 'aa', what: 'Leek', count: 2 }, { mark: 'bb', what: 'Salt', count: 5 }] };
  const p = page('box', 'Box', box);
  const row = key => p.doc.querySelector('[data-row-key="' + key + '"]');
  const press = verb => p.doc.querySelector('[data-do="' + verb + '"]').click();
  const apple = row('row:2');
  apple.click(); press('act');
  const count = p.doc.getElementById('ts-box-n');
  p.type(count, '3');
  p.feed(v => { v.rows.shift(); });
  yes('drop box: a count being typed is kept when the row above it is taken', p.doc.getElementById('ts-box-n') === count && count.value === '3' && p.doc.activeElement === count && row('row:2') === apple);
  press('take');
  yes('drop box: and Take sends it for its own row', p.sent.at(-1) === '/dropbox take 2 3');
  row('item:bb:1').click(); press('act');
  p.type(p.doc.getElementById('ts-box-for'), 'Hulda');
  p.feed(v => { v.pack.shift(); });
  yes('drop box: who it is for is kept when the pack above it changes', p.doc.getElementById('ts-box-for').value === 'Hulda');
  press('leave');
  yes('drop box: and it leaves the thing that was picked', p.sent.at(-1) === '/dropbox leave bb 5 Hulda');
  p.feed(v => { v.hold = 'windhelm'; v.where = 'Windhelm'; });
  yes('drop box: another hold\'s box gets new rows', row('row:2') !== apple);
  p.feed(v => { v.steward = true; v.officer = true; v.records = [{ at: 1000, act: 'in', by: 'Carriage and ferry fares', count: 5 }];
    v.fareGroups = [{ key: 'carriage:whiterun', driver: 'Bjorlam', total: 5, rows: [{ at: 1000, route: 'Whiterun to Riverwood', count: 5 }] }]; });
  const group = () => row('fare:carriage:whiterun');
  yes('drop box: fares are the court\'s, so the box itself lists none', !group());
  press('records'); p.doc.querySelector('[data-do="recordfilter"][data-n="fare"]').click();
  yes('drop box: a Steward reads each driver\'s total and fares in the records', group() && /Bjorlam5gold/.test(group().textContent) && /Whiterun to Riverwood/.test(p.doc.getElementById('ts-box-body').innerHTML));
  p.feed(v => { v.fareGroups[0].total = 9; });
  yes('drop box: a refresh keeps them up, with the new total', group() && /Bjorlam9gold/.test(group().textContent));
}

// ------------------------------------------------------ a market stall --
{
  const stall = { open: true, id: 'whiterun-1', mine: true, place: 'Whiterun', max: 24, found: [],
    lines: [{ n: 1, count: 3, what: 'Bread', words: '2 gold' }, { n: 2, count: 2, what: 'Leek', words: '1 gold' }],
    pack: [{ base: 'a', mark: 'aa', what: 'Apple', count: 3 }] };
  const p = page('stall', 'Stall', stall);
  const back = p.doc.getElementById('ts-stall-back-2');
  p.type(back, '1');
  p.feed(v => { v.lines.shift(); });
  yes('stall: a count to take back stays with its line', p.doc.getElementById('ts-stall-back-2') === back && back.value === '1' && p.doc.activeElement === back);
  p.api.setData(Object.assign({}, stall, { refresh: true, id: 'riften-1' }));
  yes('stall: a refresh from another stall cannot replace the open stall', p.doc.getElementById('ts-stall-back-2') === back);
  p.api.close();
  p.api.setData(Object.assign({}, stall, { refresh: true }));
  yes('stall: a late periodic view cannot reopen a closed panel', !p.api.isOpen());
  p.api.setData(stall);
  yes('stall: a new explicit view opens the panel', p.api.isOpen());
  const beforeClose = p.sent.length;
  p.api.setData({ open: false });
  yes('stall: server close does not send a redundant close request', !p.api.isOpen() && p.sent.length === beforeClose);
}

// ------------------------------------------------------ the P panel --
{
  const p = page('party', 'Party', { me: 1000, party: [{ p: 1000, name: 'Aldis', me: true, leader: true, on: true }, { p: 1001, name: 'Brenna', on: true }],
    friends: [], near: [], muted: [] });
  const body = p.doc.getElementById('ts-party-body');
  const first = body.childNodes[0];
  let writes = 0;
  const kick = p.doc.querySelector('[data-do="kick"]');
  const patch = p.win.thornswoodDialog.patch;
  p.win.thornswoodDialog.patch = function (host) { if (host === body) writes++; return patch.apply(this, arguments); };
  for (let i = 0; i < 10; i++) p.api.setWhere([{ p: 1001, x: i, y: 0, z: 0, cell: 1 }]);
  yes('P: positions moving redraw the strip and leave the panel as it was', writes === 0 && body.childNodes[0] === first && p.doc.querySelector('[data-do="kick"]') === kick);
  p.api.setData({ me: 1000, party: [], friends: [], near: [], muted: [],
    offer: { kind: 'book', from: 1001, name: 'Brenna', about: 'The "Red" Book\' x="1' } });
  const ask = p.doc.querySelector('.ask');
  yes('P: a request\'s key stays one attribute when its book\'s name has quotes', !!ask &&
    ask.getAttribute('data-row-key') === 'offer:book:1001:The "Red" Book\' x="1' && ask.getAttribute('x') === null);
}

// ------------------------------------------------------ the K panel --
// Its view's officePage is the Esc menu's Office tab since 14 Dec 2026: the
// K panel hands it to the menu, and the menu keeps a field being typed in.
{
  const p = makePage();
  p.run('bridge', ui('bridge'));
  p.run('skills', ui('skills'));
  p.run('menu', require('../../tests/fixtures/esc-menu').source());
  const api = p.win.thornswoodSkills;
  const menu = p.win.thornswoodMenu;
  const door = name => ({ name, by: 'Aldis', hold: 'whiterun', where: 'Whiterun', ours: true, rent: { amount: 5, every: 7, owed: 0 } });
  const building = d => ({ id: d.name, name: d.name, hold: 'whiterun', where: 'Whiterun', kind: 'building', by: d.by, profile: 5, rent: { amount: 5, every: 7, owed: 0, due: 9e15 }, owing: [], free: false });
  let hunger = 10, at = door('Breezehome');
  const feed = () => api.setData(null, { panel: { 'class': 'hunter', profession: 'smith', half: 'edgewright', ranks: {}, tree: {}, points: 0,
    body: { hunger: hunger++ }, officePage: { steward: true, stewardOf: [{ hold: 'whiterun', where: 'Whiterun' }], buildings: [building(at)], door: at } } });
  api.open();
  feed();
  menu.open();
  menu.openTab('office-door');
  const rent = () => p.doc.querySelectorAll('input').find(n => n.getAttribute('aria-label') === 'Weekly rent in gold') || null;
  const field = rent();
  yes('K: the Door page has the rent box', !!field);
  if (field) {
    field.focus(); field.value = '12';
    feed();
    yes('K: the rent being typed is kept, focused, when the Body page\'s meters move', rent() === field && field.value === '12' && p.doc.activeElement === field);
    at = door('Jorrvaskr');
    feed();
    yes('K: another building\'s door draws a new rent box', !!rent() && rent() !== field);
  }
}

// ------------------------------------------------------ the shared code --
{
  const files = fs.readdirSync(path.join(root, 'game/ui')).filter(f => /^thornswood-.*\.js$/.test(f));
  const left = files.filter(f => /thornswoodDialog\.redraw/.test(fs.readFileSync(path.join(root, 'game/ui', f), 'utf8')));
  yes('no panel still puts its focus back after a rebuild: every one updates in place', left.length === 0 && !/redraw:\s*function/.test(ui('bridge')));
}

// ------------------------------------------------------ the line at the menu --
{
  const src = ui('select').split(String.fromCharCode(13)).join('');
  const a = src.indexOf('  var keysHere = false;'), b = src.indexOf("\n  window.addEventListener('keydown', onKey, true);", a);
  const KEYS = a < 0 || b < 0 ? null : src.slice(a, b);
  yes('line: the page\'s key handling can be lifted out', !!KEYS);
  if (KEYS) {
    const rig = function () {
      const st = { now: 10000, told: [], played: 0, clicks: 0 };
      const button = { tagName: 'BUTTON', click() { st.clicks++; } };
      const doc = { activeElement: button };
      const make = new Function('root', 'introKey', 'slots', 'draw', 'play', 'forget', 'tell', 'Date', 'setTimeout', 'clearTimeout', 'frontHere', 'document',
        'var moved = false, asking = 0, at = 0, introPhase = 0, waiting = true, quitting = false, elQuit = null;\n' + KEYS + '\n' + 'return { onKey: onKey, keys: keysSay };');
      const api = make({ className: 'waiting turn', contains(n) { return n === button; } }, () => false, () => [{ id: 1, c: 1 }], () => { }, () => { st.played++; }, () => { },
        s => st.told.push(s), { now: () => st.now }, () => ({}), () => { }, () => { }, doc);
      const key = k => { let stopped = false; api.onKey({ key: k, preventDefault() { stopped = true; } }); return stopped; };
      return { st, api, key, doc };
    };
    for (const k of ['Enter', ' ']) {
      const r = rig();
      r.api.keys(true);
      const taken = r.key(k);
      yes('line: ' + JSON.stringify(k) + ' presses the focused Join now or Choose another once, and nothing plays', taken && r.st.clicks === 1 && r.st.played === 0);
    }
    {
      const r = rig();
      r.api.keys(false);
      r.key('Enter');
      yes('line: with the keyboard on another window, Enter presses nothing', r.st.clicks === 0);
    }
    {
      const r = rig();
      r.doc.activeElement = { tagName: 'DIV' };
      r.api.keys(true);
      yes('line: Enter with no button focused is left alone', r.key('Enter') === false && r.st.clicks === 0 && r.st.played === 0);
    }
  }
  yes('line: Join now takes the keyboard when the turn comes', /if \(first && elTurn\) \{ elTurn\.focus\(\);/.test(src));
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
