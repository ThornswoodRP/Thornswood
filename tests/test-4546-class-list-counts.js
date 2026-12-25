'use strict';
/*
  test-4546-class-list-counts.js

      node tests/test-4546-class-list-counts.js

  #4546. The Gatherer page opened with "46 names, 105 placed plants", and
  classes.md's class table gave the same, while the list and the server's
  harvest table had 47 names and 107 placed plants. Since #5191 the lists
  under docs/systems/lists are written by scripts/dev/Write-SystemLists.js
  with every content build and are not committed, and each opens with its
  own count; the class pages are written by hand. A count copied by hand
  onto a class page goes stale with the next build that changes the table.

    A  classes.md's class table links each class to its generated list and
       gives no count of names, placed records, veins, bodies or crops;
    B  the Gatherer, Hunter and Miner pages give no such count, and each
       links its generated list;
    C  Write-SystemLists.js still opens each class list with its rows and
       placed records, so the list is where the count is;
    D  the gamemode source's comment over the plant table gives no count of
       plants or rows per rung.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const flat = (s) => s.replace(/\s+/g, ' ');

let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// A number followed by what a generated list counts.
const COUNT = /\b\d+\s+(names|placed|veins|bodies|plants|crops|water records|plot forms)\b/i;

// A: the class table.
const classes = read('docs/systems/classes.md');
const table = classes.split('\n').filter((l) => /^\| \[(Hunter|Fisher|Gatherer|Miner|Farmer)\]/.test(l));
yes('A  classes.md has the five class rows', table.length === 5);
for (const row of table) {
  const name = row.match(/^\| \[(\w+)\]/)[1];
  const file = name.toLowerCase() + '.md';
  yes('A  ' + name + "'s row links lists/" + file, row.includes('(lists/' + file + ')'));
  yes('A  ' + name + "'s row gives no count", !COUNT.test(row));
}

// B: the class pages that opened with a count.
for (const name of ['gatherer', 'hunter', 'miner']) {
  const text = flat(read('docs/systems/classes/' + name + '.md'));
  yes('B  classes/' + name + '.md links ../lists/' + name + '.md', text.includes('(../lists/' + name + '.md)'));
  const m = text.match(COUNT);
  yes('B  classes/' + name + '.md gives no count of the list' + (m ? ' (has "' + m[0] + '")' : ''), !m);
}

// C: the list carries the count.
const writer = read('scripts/dev/Write-SystemLists.js');
yes('C  Write-SystemLists.js opens a class list with its rows and placed records',
  /rows\.length \+ ' rows, ' \+\s*Object\.keys\(bag\)\.length \+ ' placed records\. '/.test(writer));
yes('C  and writes the gatherer, hunter and miner lists',
  ["['gatherer.md'", "['hunter.md'", "['miner.md'"].every((s) => writer.includes(s)));

// D: the plant table's comment.
const src = read('game/gamemode/scripted-activators.ts');
const block = src.slice(src.indexOf('EVERY PLANT IN THE LOAD ORDER'), src.indexOf("var HARVESTS_BY_BASE = table('HARVESTS_BY_BASE');"));
yes('D  scripted-activators.ts holds the plant table comment', block.length > 0);
yes('D  it gives no count of plants', !/\b\d+ plants\b/.test(block));
yes('D  it gives no count of rows per rung', !/\b\d+ novice\b/.test(block));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
