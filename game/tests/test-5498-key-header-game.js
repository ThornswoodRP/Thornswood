// test-5498-key-header-game.js
//
//     node game/tests/test-5498-key-header-game.js
//
// #5498. The site's /api/roster, /api/economy and /api/ledger read the door
// key out of the JSON body, so they read and parse up to 4 MB from anybody
// before they can check it. The site can only refuse before the body once
// every game server sends the key in X-Thornswood-Key, as the report,
// take-back and staff doors already have it. This holds the three pushes
// that call those doors, in their sources and in the built gamemode.js, to
// sending the header with the door's key. Reads files only.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// The request a push makes to a door: from the line that names the door to
// the end of its https.request options.
function requestFor(text, door) {
  const at = text.indexOf("+ '" + door + "'");
  if (at < 0) return '';
  const call = text.indexOf('https.request(', at);
  if (call < 0) return '';
  const end = text.indexOf('function (resp)', call);
  return end < 0 ? '' : text.slice(call, end);
}
const sendsKey = (req) => /headers:\s*\{[^}]*'X-Thornswood-Key':\s*String\(conf\.key\)[^}]*\}/.test(req);

const PUSHES = [
  ['game/gamemode/character-roster.ts', '/api/roster'],
  ['game/gamemode/hold-economy.ts', '/api/economy'],
  ['game/gamemode/ledger.ts', '/api/ledger'],
];
const built = read('game/gamemode.js');
for (const [file, door] of PUSHES) {
  const src = requestFor(read(file), door);
  yes(file + ' has its push to ' + door, src.length > 0);
  yes('  and it sends the door key in X-Thornswood-Key', sendsKey(src));
  yes('  the built gamemode.js sends it too', sendsKey(requestFor(built, door)));
}

// The check itself.
yes('it would catch a push with only the body key',
    !sendsKey("https.request({ path: u.pathname, headers: { 'content-type': 'application/json' } }, "));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
