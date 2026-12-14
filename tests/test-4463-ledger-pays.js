'use strict';
/*
  test-4463-ledger-pays.js

      node tests/test-4463-ledger-pays.js

  #4463. The pages that say what leaves a hold's ledger left a job's reward
  out, though the server holds it there and pays it out of it (payHeld), and
  the Trading Company page said the server pays nothing for an ordinary job
  and that the company's tenth stays in the box. The Gold page's opening
  and its table missed coin from chests, bodies and guild work, the table
  missed a job's reward, and it put rent on the ledger, which its own
  Where this is puts in the drop box.

    A  the server: a job's reward goes onto the ledger when it is posted,
       payHeld pays it out of the ledger, and a withdrawal keeps back what
       jobs hold;
    B  every page that lists what leaves the ledger names a job's reward,
       and the withdrawal floor names jobs;
    C  no page says the server pays nothing for an ordinary job, or that
       the tenth is in the box;
    D  the Gold page's opening names every source its sections name, and
       its table has a row for each, for a job's reward, and puts rent
       where the page and Property do;
    E  GAMEMODE.md no longer says coin enters the world in one place.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const flat = (f) => read(f).replace(/\s+/g, ' ');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

// ---- A: the server ----------------------------------------------------------
const gm = read('game/gamemode.js');
const payHeld = (/function payHeld\(hold, n, actorId\) \{([\s\S]*?)\n  \}/.exec(gm) || ['', ''])[1];
yes('A  payHeld pays a job\'s reward, not a haul\'s, out of the ledger',
  /n\.job && !n\.haul/.test(payHeld) && /funds\[hold\] = \(Number\(funds\[hold\]\) \|\| 0\) - amount;/.test(payHeld));
const may = (/function mayWithdraw\(hold, amount, releasing\) \{([\s\S]*?)\n  \}/.exec(gm) || ['', ''])[1];
yes('A  a withdrawal keeps back what letters, hauls and jobs hold', /heldOn\(key/.test(may) && /letters, hauls and jobs/.test(may));
yes('A  a job\'s reward is held until its poster says it is done', /gold reward is held until ' \+ n\.name \+ ' says it is done/.test(gm));

// ---- B: every list of what leaves the ledger --------------------------------
const lists = [
  ['docs/systems/trading-company.md', /The ledger goes down only for (.*?)\.(?= |$)/],
  ['docs/systems/property.md', /Nothing withdraws from the ledger except (.*?)\.(?= |$)/],
  ['docs/systems/property.md', /The company payouts that withdraw from the ledger are built: [^.]*\. (So is .*?)\.(?= |$)/],
  ['docs/systems/offices.md', /a record only: only ([^.]*) leave it\./],
  ['docs/systems/gold.md', /The payouts are (.*?)\.(?= |$)/]
];
for (const [f, re] of lists) {
  const m = re.exec(flat(f));
  yes('B  ' + f + ' names a job\'s reward among what leaves the ledger', !!m && /a job's reward/.test(m[1]), m ? m[1].slice(0, 140) : 'no such line');
}
for (const f of ['docs/systems/trading-company.md', 'docs/systems/property.md']) {
  yes('B  ' + f + '\'s withdrawal floor names jobs', /than the open letters, jobs and hauls still hold/.test(flat(f)));
}
yes('B  the Gold page counts a job\'s reward on the ledger', /job fees, a job's reward, letter fees/.test(flat('docs/systems/gold.md')));

// ---- C: the old lines -------------------------------------------------------
function pages(dir) {
  const out = [];
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = dir + '/' + e.name;
    if (e.isDirectory()) { if (rel !== 'docs/systems/lists') { out.push(...pages(rel)); } } else if (/\.md$/.test(e.name)) { out.push(rel); }
  }
  return out;
}
const all = pages('docs').concat(pages('site/data'));
const nothing = all.filter((f) => /pays nothing for an ordinary job/i.test(flat(f)));
yes('C  no page says the server pays nothing for an ordinary job (' + all.length + ' pages)', nothing.length === 0, nothing.join(', '));
const box = all.filter((f) => /tenth[^.]{0,40}\b(?:in|stays in|kept in) the (?:drop )?box/i.test(flat(f)));
yes('C  no page puts the company\'s tenth in the box', box.length === 0, box.join(', '));
yes('C  the Trading Company page keeps the tenth on the ledger', /tenth of the pay that stays on the hold's ledger when the haul is confirmed/.test(flat('docs/systems/trading-company.md')));
yes('C  the rules check sees the old lines',
  /pays nothing for an ordinary job/i.test('and the server still pays nothing for an ordinary job.') &&
  /tenth[^.]{0,40}\b(?:in|stays in|kept in) the (?:drop )?box/i.test('The company is the tenth that stays in the box when the haul is confirmed.'));

// ---- D: the Gold page -------------------------------------------------------
const gold = read('docs/systems/gold.md');
const opening = gold.split('\n\n')[1].replace(/\s+/g, ' ');
const sources = [
  ['the 40', /the 40/, /^\| The first purse \|/m],
  ['a trader\'s 250', /a trader's 250/, /^\| A guild trader's purse \|/m],
  ['a scene quest', /scene quest/, /^\| A scene quest \|[^\n]*Created/m],
  ['guild work', /guild work/, /^\| Guild work \|[^\n]*Created/m],
  ['a dungeon chest', /dungeon chest/, /^\| A dungeon chest \|[^\n]*Created/m],
  ['a body', /on a body/, /^\| A body \|[^\n]*Created/m]
];
for (const [name, said, row] of sources) {
  yes('D  the opening and the table both have ' + name, said.test(opening) && row.test(gold));
}
yes('D  the page\'s sections do give chests and bodies coin', /A chest in a dungeon, a cave, or a sewer/.test(gold) && /A dead body can also create a little coin/.test(gold));
yes('D  the table has a job\'s reward, through the ledger', /^\| A job's reward \| Whatever was posted \| The hold's ledger, then out to whoever took it/m.test(gold));
const rent = (/^\| Rent \|[^\n]*$/m.exec(gold) || [''])[0];
yes('D  the table puts rent in the drop box, as its Where this is and Property do',
  /drop box/.test(rent) && !/ledger/.test(rent) && /rent among it, are real gold in the hold's drop box/.test(flat('docs/systems/gold.md')) &&
  /Rent is handed to a steward, or put in the hold's drop box/.test(flat('docs/systems/property.md')));

// ---- E: GAMEMODE.md ---------------------------------------------------------
const g = flat('docs/GAMEMODE.md');
yes('E  GAMEMODE.md no longer says coin enters the world in one place', !/Coin enters the world in one place/.test(g) && /guild work's pay and a dungeon chest's or a body's coin/.test(g));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
