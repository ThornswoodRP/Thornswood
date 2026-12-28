'use strict';
/*
  test-5027-crop-waits.js

      node tests/test-5027-crop-waits.js

  #5027. The Farmer, Gatherer and orchard work pages gave every crop a
  75 minute wait for a Novice and wheat 135, which is harvests.json's own
  arithmetic. The server uses CROP_RULES in game/gamemode/scripted-activators.ts,
  20 to 45 minutes, capped under the engine's hour, times
  TUNING.farming.growByRank at sowing. The pages now give those waits.

    A  the server's numbers are read: CROP_RULES and growByRank;
    B  farmer.md's rank table gives each crop's wait times each multiplier,
       and "no" where the rank cannot sow it;
    C  gatherer.md gives wheat's wait, and merchant-orchard-work.md the
       apple's, for Expert and Master;
    D  none of the three pages gives the old 75 or 135 minute waits.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}
const num = (n) => String(Math.round(n * 100) / 100);

// A: the server's numbers.
const sa = read('game/gamemode/scripted-activators.ts');
const block = (/var CROP_RULES = \{([\s\S]*?)\n\};/.exec(sa) || [])[1] || '';
const rules = [];
const re = /'([^']+)': \{ rank: '(\w+)', growMinutes: (\d+)(?:,\s*produce: '[^']+', name: '([^']+)')?/g;
let m;
while ((m = re.exec(block))) rules.push({ base: m[1], rank: m[2], minutes: Number(m[3]), name: m[4] || '' });
const by = JSON.parse(((/growByRank: (\[[^\]]+\])/.exec(read('game/gamemode/progression.ts')) || [])[1]) || 'null');
const cap = Number((/var ENGINE_RELOOT_MINUTES = (\d+);/.exec(sa) || [])[1]) - 5;
// 16 since revision 7 took JKs Skyrim.esp's five out (#9569).
yes('A  CROP_RULES is read (' + rules.length + ' crops)', rules.length >= 16);
yes('A  growByRank is read (' + JSON.stringify(by) + ')', Array.isArray(by) && by.length === 4);
yes('A  every wait is under the cap of ' + cap, rules.every((r) => r.minutes <= cap));

// The wait and rank of a crop by its name, which the rules agree on.
function crop(name) {
  const rs = rules.filter((r) => r.name === name);
  const ok = rs.length > 0 && rs.every((r) => r.minutes === rs[0].minutes && r.rank === rs[0].rank);
  return ok ? rs[0] : null;
}
// Ash yam and tomato carry no name in CROP_RULES: they are the advanced crops
// that are not wheat, the Dragonborn.esm yam and the Whiterun Outskirts tomato.
const wheat = crop('Wheat');
const others = rules.filter((r) => r.rank === 'advanced' && !(wheat && r.minutes === wheat.minutes));
const yamTomato = others.length && others.every((r) => r.minutes === others[0].minutes) ? { rank: 'advanced', minutes: others[0].minutes } : null;
const columns = [
  ['Cabbage, leek, potato, carrot', ['Cabbage', 'Leek', 'Potato', 'Carrot'].map(crop)],
  ['Gourd', [crop('Gourd')]],
  ['Ash yam, tomato', [yamTomato]],
  ['Wheat', [wheat]],
  ['Apples', [crop('Red Apple'), crop('Green Apple')]]
];
yes('A  the named crops agree with themselves in CROP_RULES', columns.every((c) => c[1].every(Boolean)));
const ranks = ['novice', 'advanced', 'expert', 'master'];

// B: the Farmer page's table.
const farmer = read('docs/systems/classes/farmer.md');
const rows = {};
farmer.split('\n').filter((l) => /^\| (Novice|Advanced|Expert|Master) \| [\d.]+ \|/.test(l)).forEach((l) => {
  // The rank table, not the yield table under it, which has two columns.
  const cells = l.split('|').slice(1, -1).map((c) => c.trim());
  if (cells.length === 2 + columns.length) rows[cells[0].toLowerCase()] = cells;
});
const head = farmer.split('\n').find((l) => /^\| Rank \| Multiplier \|/.test(l)) || '';
yes('B  farmer.md has the rank table with a column for each crop group',
  head === '| Rank | Multiplier | ' + columns.map((c) => c[0]).join(' | ') + ' |', head);
ranks.forEach((rank, step) => {
  const cells = rows[rank];
  const want = [rank[0].toUpperCase() + rank.slice(1), num(by[step])].concat(columns.map((c) => {
    const r = c[1][0];
    if (!r) return '?';
    return step >= ranks.indexOf(r.rank) ? num(r.minutes * by[step]) : 'no';
  }));
  yes('B  the ' + rank + ' row is ' + want.join(', '), !!cells && cells.join('|') === want.join('|'), cells && cells.join(', '));
});
const prose = (n) => new RegExp('\\b' + n + '\\b');
yes('B  and its prose names each base wait', columns.every((c) => c[1][0] && prose(c[1][0].minutes).test(farmer.slice(farmer.indexOf('The base wait is on the crop'), farmer.indexOf(head)))));

// C: the gatherer and orchard pages.
const gatherer = read('docs/systems/classes/gatherer.md');
yes('C  gatherer.md gives wheat a ' + wheat.minutes + ' minute grow', new RegExp('a crop with a ' + wheat.minutes + ' minute grow').test(gatherer));
const orchard = read('docs/systems/merchant-orchard-work.md');
const apple = crop('Red Apple');
yes('C  merchant-orchard-work.md gives the apple ' + apple.minutes + ' minutes, ' + num(apple.minutes * by[2]) + ' for Expert and ' + num(apple.minutes * by[3]) + ' for Master',
  orchard.includes("The crop's base growth is " + apple.minutes + ' minutes') &&
  orchard.includes('Expert ' + by[2] + ' gives ' + num(apple.minutes * by[2]) + ' minutes, Master ' + by[3] + ' gives ' + num(apple.minutes * by[3]) + ' minutes'));

// D: the old waits.
for (const [f, t] of [['farmer.md', farmer], ['gatherer.md', gatherer], ['merchant-orchard-work.md', orchard]]) {
  yes('D  ' + f + ' gives no 75 or 135 minute wait', !/\b(75|135)[ -]minute/.test(t) && !/\b(63\.75|114\.75|52\.5|94\.5|41\.25|74\.25)\b/.test(t));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
