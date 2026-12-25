// test-9817-panel-kit.js
//
// #9817. The kit the world panels share (thornswood-kit.js): how a time left
// is written, that it counts down on its own, that a row whose time is out
// takes its buttons with it, and that a name with markup in it stays words.
// Then the notice board's own sheets, over the real page: what the fees, the
// price list, a business's paper, a haul and a taken bounty send, what is
// refused before anything is sent, and what Escape closes first.
//
// UI=<folder> runs it over other copies of the pages.
'use strict';
const fs = require('fs'), path = require('path');
const makePage = require('../../tests/fixtures/panel-page.js');
const UI = process.env.UI || path.join(__dirname, '..', 'ui');
const read = name => fs.readFileSync(path.join(UI, name), 'utf8');
let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; } else { fail++; } console.log((ok ? 'PASS  ' : 'FAIL  ') + what); }

{
  const p = makePage(), clock = { now: 1800000000000 };
  let tick = null, asked = 0;
  p.win.Date = class extends Date { static now() { return clock.now; } };
  p.win.setInterval = fn => { tick = fn; return 7; };
  p.win.clearInterval = id => { if (id === 7) { tick = null; } };
  p.run('kit', read('thornswood-kit.js'));
  const K = p.win.thornswoodKit;
  yes('a short time is minutes and seconds', K.time(65000) === '1:05' && K.time(0) === '0:00' && K.time(-5) === '0:00');
  yes('an hour is written out', K.time(3 * 3600000 + 4 * 60000 + 5000) === '3 h 04 min 05 s');
  yes('days are written where they are asked for', K.time(2 * 86400000 + 3600000, 'dhms') === '2 d 1 h 00 min 00 s');
  yes('a name with markup in it stays words', K.esc('<b>"A" & \'B\'</b>').indexOf('<') < 0 && K.esc(0) === '0');
  const root = p.doc.createElement('div');
  p.doc.body.appendChild(root);
  root.innerHTML = '<table><tr data-row-key="a"><td id="t">' + K.until(3000) + '</td><td><button id="b" data-lapses>Take</button></td></tr>' +
    '<tr data-row-key="c"><td>' + K.until(90000) + '</td><td><button id="d" data-lapses>Take</button></td></tr></table>';
  const stop = K.live(root, () => { asked++; });
  clock.now += 1000; tick();
  const said = () => root.querySelector('[data-until]').textContent;
  yes('a time counts down with nothing sent', said() === '0:02' && asked === 0 && !p.doc.getElementById('b').disabled);
  clock.now += 2000; tick();
  yes('a row that runs out takes its button with it', said() === '0:00' && p.doc.getElementById('b').disabled);
  yes('and leaves the rows still running alone', !p.doc.getElementById('d').disabled);
  yes('and the server is asked once', asked === 1);
  tick();
  yes('not again on the next second', asked === 1);
  stop();
  yes('a closed panel stops counting', tick === null);
}

function board(extra) {
  const p = makePage();
  p.win.crypto = { getRandomValues: a => require('crypto').randomFillSync(a) };
  p.run('kit', read('thornswood-kit.js'));
  p.run('bridge', read('thornswood-bridge.js'));
  p.run('board', read('thornswood-board.js'));
  p.view = Object.assign({
    here: true, hold: 'whiterun', where: 'Whiterun', x: 0, y: 0, z: 0, wall: [], jobs: [], posted: [], dests: [{ hold: 'riften', where: 'Riften' }],
    fees: { notice: 20, job: 30, letter: 20, parcel: 20, haul: 30 }, haulCut: 10, letterTo: [], pack: [], submit: [], takings: [], road: [], arrivals: []
  }, extra);
  p.show = () => p.win.thornswoodBoard.setData({ me: 7, board: p.view, boardSubmissions: { owner: { profileId: 7, actorDesc: 'one', runtime: '1' }, results: [] } });
  p.win.thornswoodBoard.open(); p.show();
  p.go = name => { const el = p.doc.querySelector('[data-section="' + name + '"]'); if (el) { el.click(); } return !!el; };
  p.press = verb => { const el = p.doc.querySelector('[data-do="' + verb + '"]'); if (el) { el.click(); } return !!el; };
  p.put = (id, value) => { const el = p.doc.getElementById('ts-board-' + id); el.value = value; p.fire(el, 'input'); };
  p.said = () => p.doc.getElementById('ts-board-said').textContent;
  p.sheet = () => !!p.doc.querySelector('.sheet');
  p.last = () => p.sent[p.sent.length - 1] || '';
  return p;
}
{
  const p = board({});
  yes('somebody with no office has no office buttons', !['fees', 'takings', 'move', 'law', 'wanted', 'biz', 'prices'].some(s => p.doc.querySelector('[data-section="' + s + '"]')));
}
{
  const p = board({ steward: true, takings: [{ kind: 'job', count: 3, fees: 90, court: 45 }] });
  yes('a Steward opens the takings', p.go('takings') && /Jobs[\s\S]*3[\s\S]*90[\s\S]*45/.test(p.doc.querySelector('.sheet').innerHTML));
  p.press('back');
  yes('and the fees', p.go('fees'));
  p.put('fee-notice', '-5'); p.press('setfees');
  yes('a fee that is not a number of gold is refused on the page', p.sent.length === 0 && /whole number/.test(p.said()));
  p.put('fee-notice', '25'); p.put('fee-haul', '0'); p.press('setfees');
  yes('all five fees go together', p.last() === '/board fees whiterun 25,30,20,20,0' && !p.sheet());
}
{
  const p = board({ submit: [{ id: 'forge', name: 'The Forge', prices: [{ name: 'Iron Sword', buy: 10, sell: 25 }, { name: 'Nails', buy: null, sell: 2 }] }] });
  yes('a business has its price list', p.go('prices'));
  p.put('buy-0', '30'); p.press('pinprices');
  yes('buying above selling is refused on the page', p.sent.length === 0 && /Iron Sword/.test(p.said()));
  p.put('buy-0', '12'); p.press('pinprices');
  yes('only the price that changed is sent', p.last() === '/book pin forge [["Iron Sword","12","25"]]');
  yes('its job sheet opens', p.go('biz'));
  p.put('title', 'Haul ore'); p.put('text', 'Ten loads.'); p.press('send');
  yes('a job with no reward is refused on the page', p.sent.length === 1 && /reward/.test(p.said()));
  p.put('reward', '40'); p.press('send');
  yes('the job names the business', p.last() === '/board-post-v1 ["job",40,"Haul ore","Ten loads.","whiterun","forge"]');
  p.press('back'); p.go('haul');
  p.put('dest', 'riften'); p.put('haul', 'Ore, 10'); p.put('pay', '80'); p.put('h-for', 'forge'); p.press('haul');
  yes('the haul does too', /^\/board-submit-v1 \["haul",/.test(p.last()) && /"80","riften","Ore, 10","forge"\]$/.test(p.last()));
}
{
  const p = board({
    guard: true, bountyGuard: true, wall: [{ n: 4, at: 99, wanted: true, title: 'Bjorn', taken: 'Aela', reward: 100, by: 1 }],
    road: [{ from: 'riften', n: 2, goods: 'Mead', where: 'Riften', dest: 'Whiterun', driver: 'Olaf', at: 1 }],
    arrivals: [{ from: 'riften', n: 2, text: 'Mead', where: 'Riften', dest: 'Whiterun', hauler: 'Olaf', at: 1 }], company: true
  });
  yes('a Guard sees the taken bounties', p.go('bounties'));
  p.press('reopen');
  yes('and puts one back up by its number and time', p.last() === '/board reopen whiterun 4 99');
  p.press('back');
  yes('a haul that came here is one row', p.go('road') && p.doc.querySelectorAll('[data-do="done"]').length === 1);
  p.press('done');
  yes('and is said to be delivered', p.last() === '/haul done riften 2');
}
{
  const p = board({ guard: true });
  const escape = () => p.listeners.filter(l => l.type === 'keydown').forEach(l => l.fn({ key: 'Escape', target: p.doc.body, preventDefault() { }, stopPropagation() { } }));
  p.press('downmode'); p.press('compose');
  escape();
  yes('Escape closes the sheet first', !p.sheet() && p.win.thornswoodBoard.isOpen());
  escape();
  yes('then stops taking papers down', p.win.thornswoodBoard.isOpen() && !/\bdown\b/.test(p.doc.getElementById('ts-board').className));
  escape();
  yes('then closes the board', !p.win.thornswoodBoard.isOpen());
}
{
  const p = makePage();
  ['kit', 'bridge', 'ship'].forEach(n => p.run(n, read('thornswood-' + n + '.js')));
  const line = (n, item, who) => ({ line: n, count: 5, item: item, forName: who, byName: 'you', canReturn: true });
  const dock = { open: true, mode: 'dock', port: { name: 'Windhelm docks' }, holds: [{ id: 'Cog-1', used: 2, max: 24, lines: [line(1, 'Iron Ingot', 'Vex'), line(2, 'Firewood', 'Corvus')] }], incoming: [], outbound: [], pack: [], people: [] };
  p.win.thornswoodShip.setData(dock);
  const row = n => p.doc.querySelector('[data-row-key="cargo:Cog-1:' + n + '"]'), find = p.doc.getElementById('ts-ship-find');
  find.value = 'iron'; p.fire(find, 'input');
  yes('the hold finds cargo by name', !row(1).hidden && row(2).hidden === true);
  p.win.thornswoodShip.setData(Object.assign({}, dock));
  yes('and keeps to it when the server sends the hold again', !row(1).hidden && row(2).hidden === true);
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
