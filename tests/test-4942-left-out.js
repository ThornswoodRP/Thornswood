'use strict';
/*
  test-4942-left-out.js

      node tests/test-4942-left-out.js

  #4942. The header of scripts/mods/Rebuild-ContentTables.ps1 said
  content-tables.json lists "the three that are left out and why", while its
  notInChain held six, and holds more as builders are added. The header now
  gives no count, so it cannot drift from the list.

    A  the header names the left-out builders with no number;
    B  content-tables.json does list left-out builders, each with its reason;
    C  the check sees the old line.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const flat = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n').replace(/\s+/g, ' ');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

const NUMBER = /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b(?: \w+)? that are left out/i;
const header = (/^<#([\s\S]*?)#>/.exec(fs.readFileSync(path.join(ROOT, 'scripts/mods/Rebuild-ContentTables.ps1'), 'utf8')) || ['', ''])[1].replace(/\s+/g, ' ');
yes('A  the header names the builders that are left out, and why', /and the builders that are left out and why/.test(header));
yes('A  and gives no count of them', !NUMBER.test(header), (NUMBER.exec(header) || [''])[0]);

const chain = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/mods/content-tables.json'), 'utf8'));
const out = Object.keys(chain.notInChain || {});
yes('B  content-tables.json leaves out ' + out.length + ' builders, each with its reason',
  out.length > 0 && out.every((t) => String(chain.notInChain[t]).length > 40));
yes('B  its own what line gives no count either', !NUMBER.test(chain.what));

yes('C  the check sees the old line', NUMBER.test('with what each reads and writes, and the three that are left out and why.'));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
