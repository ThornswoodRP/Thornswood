'use strict';
/*
  test-10901-ledger-kinds.js

      node tests/test-10901-ledger-kinds.js

  #10901: thefts became a kind of row in the gold and trade log (#9080), and
  the hub's Gold and trades page showed them, but the game's own staff Trade
  log kept its own list of kinds from before: no Stolen choice on the page,
  the server dropped the kind before asking the site, and the site refused
  it as an invalid filter. Three lists had to change and none did.

  This holds every list of kinds to the site's LEDGER_KINDS:
    1 the site's game trade-log search takes every kind the log keeps, and
      no list of its own;
    2 the game server asks for each of them (staff-people.ts TRADE_KINDS);
    3 the game's Trade log page offers each of them, with a name
      (thornswood-menu-staff-trades.js KINDS);
    4 the hub's Gold and trades page names each of them (hub.js).

  Read only.
*/
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(name, ok, why) {
  if (ok) { passed++; console.log('PASS  ' + name); }
  else { failed++; console.log('FAIL  ' + name + (why ? ': ' + why : '')); }
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
function same(a, b) { return JSON.stringify(a.slice().sort()) === JSON.stringify(b.slice().sort()); }

const { LEDGER_KINDS } = require(path.join(ROOT, 'site', 'lib', 'ledger.js'));
check('the site keeps a list of kinds', Array.isArray(LEDGER_KINDS) && LEDGER_KINDS.indexOf('theft') >= 0, String(LEDGER_KINDS));

// 1 The site's search for the game's page.
const serve = read('site/lib/serve.js');
const from = serve.indexOf('const gameTradeLog');
const route = from >= 0 ? serve.slice(from, serve.indexOf('const gameAnnouncement', from)) : '';
check('1 the game trade-log route is where it was', route.length > 0);
check('1 the route takes the kinds from LEDGER_KINDS', /LEDGER_KINDS\.includes\(kind\)/.test(route));
check('1 the route keeps no list of kinds of its own', !/\[\s*''\s*,\s*'trade'/.test(route));

// 2 The game server.
const people = read('game/gamemode/staff-people.ts');
const m2 = /var TRADE_KINDS = (\[[^\]]*\])/.exec(people);
const asked = m2 ? JSON.parse(m2[1].replace(/'/g, '"')) : null;
check('2 the server asks for every kind and Everything', !!asked && same(asked, [''].concat(LEDGER_KINDS)), String(asked));

// 3 The game's page.
const page = read('game/ui/thornswood-menu-staff-trades.js');
const m3 = /var KINDS = (\[\[.*?\]\]);/.exec(page);
const chips = m3 ? JSON.parse(m3[1].replace(/'/g, '"')) : null;
check('3 the page offers every kind and Everything', !!chips && same(chips.map((c) => c[0]), [''].concat(LEDGER_KINDS)), chips && chips.map((c) => c[0]).join(','));
check('3 every choice has a name', !!chips && chips.every((c) => typeof c[1] === 'string' && c[1].trim().length > 0));

// 4 The hub's page.
const hub = read('site/public/hub.js');
const m4 = /takeback: 'Taken back by staff'[^}]*\}/.exec(hub);
const start = m4 ? hub.lastIndexOf('{', m4.index) : -1;
const names = start >= 0 ? hub.slice(start, m4.index + m4[0].length) : '';
check('4 the hub names every kind', !!names && LEDGER_KINDS.every((k) => new RegExp('\\b' + k + ":\\s*'").test(names)), names.slice(0, 200));

console.log('');
console.log(passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
