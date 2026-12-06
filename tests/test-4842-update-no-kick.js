'use strict';
/*
  test-4842-update-no-kick.js

      node tests/test-4842-update-no-kick.js

  #4842. scripts/vps/Request-Restart.ps1 said, in its mode list, that an
  update "Ends with a kick", in its closing comment that update and restart
  "both end in everybody being disconnected", and in its first line (which
  scripts/README.md copies) that it warns everybody "and then" clears them
  out. Its default mode is update, and the server has not kicked for an update
  since 17 September: gamemode.js returns for update after one chat line,
  "nobody disconnected". The same file said so elsewhere.

    A  the server: update returns before the kick, and only restart kicks;
    B  the script's first line, its mode list and its closing comment say an
       update disconnects nobody and only a restart clears people out;
    C  scripts/README.md carries the new first line;
    D  the check sees the old lines.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const flat = (s) => s.replace(/^\s*#\s?/gm, '').replace(/\s+/g, ' ');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

const gm = read('game/gamemode.js');
yes('A  gamemode.js returns for update before anybody is put out',
  /if \(restart\.mode === 'update'\) \{\s*broadcast\(parting\(\)\);\s*log\('update: told', online\.length, 'people, nobody disconnected[^']*'\);\s*return;/.test(gm));

const src = read('scripts/vps/Request-Restart.ps1');
const all = flat(src);
yes('B  the default mode is update', /\[string\]\$Mode = 'update'/.test(src));
yes('B  the first line says only a restart clears people out',
  /Tells the live server to warn everybody of an update, a blink or a restart \(only a restart clears them out\)/.test(all));
yes('B  the mode list says an update disconnects nobody',
  /update a pack has been published, so everyone has to quit to the launcher to pick it up\. Nobody is disconnected/.test(all));
yes('B  the closing comment says only restart disconnects',
  /Only 'restart' ends in everybody being disconnected; 'update' and 'notice' disconnect nobody/.test(all));

const OLD = [/update[^.]*\. Ends with a kick/i, /'update' and 'restart' both end in everybody being disconnected/, /warn everybody and then clear them out/];
const back = OLD.filter((re) => re.test(all));
yes('B  none of the old lines is left in the script', back.length === 0, back.join(' | '));

const idx = (read('scripts/README.md').split('\n').find((l) => l.includes('(vps/Request-Restart.ps1)')) || '');
yes('C  scripts/README.md carries the new first line', /only a restart clears them out/.test(idx) && !OLD[2].test(idx));

yes('D  the check sees the old lines',
  OLD[0].test('update   a pack has been published, so everyone has to quit to the launcher to pick it up. Ends with a kick.') &&
  OLD[1].test("'update' and 'restart' both end in everybody being disconnected.") &&
  OLD[2].test('Tells the live server to warn everybody and then clear them out'));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
