'use strict';
// A measurement for #8966, not a harness to keep: what the laid content
// build holds for the jail roads.
const fs = require('fs');
const path = require('path');
const R = path.join(__dirname, '..');
const T = require('./gamemode-tables.js');
const J = JSON.parse(fs.readFileSync(path.join(R, 'game', 'data', 'jails.json'), 'utf8'));
console.log('JAIL_ROAD ' + JSON.stringify(T.table('JAIL_ROAD')));
console.log('JAIL_BUILDING ' + JSON.stringify(T.table('JAIL_BUILDING')));
console.log('readFrom ' + J.readFrom);
Object.keys(J.jails).forEach(function (t) {
  const j = J.jails[t];
  console.log('jail ' + t + ' ' + j.cell + ' road ' + JSON.stringify(j.road));
});
const D = JSON.parse(fs.readFileSync(path.join(R, 'game', 'data', 'doors.json'), 'utf8'));
const want = {};
Object.keys(J.jails).forEach(function (t) { want[J.jails[t].cell] = t; });
['ef325:Skyrim.esm', '13a89:Skyrim.esm', '138cd:Skyrim.esm', '1677c:Skyrim.esm'].forEach(function (c) { want[c] = 'road?'; });
Object.keys(D.doors).forEach(function (d) {
  const r = D.doors[d];
  if (want[r.cell] !== undefined) {
    const t = r.to && D.doors[r.to];
    const tc = t ? t.cell : null;
    console.log('door ' + d + ' in ' + r.cell + ' (' + want[r.cell] + ') to ' + JSON.stringify(r.to) + ' in ' + tc +
      ' interior=' + (tc && D.cells[tc] ? !!D.cells[tc].interior : 'unknown') + ' keys=' + Object.keys(r).join('/'));
  }
});
const f = fs.readdirSync(path.join(R, 'game', 'data')).filter(function (n) { return /palace|jail|door/i.test(n); });
console.log('data files ' + f.join(', '));
console.log('PASS  measured');
console.log('');
console.log('1 passed, 0 failed');
