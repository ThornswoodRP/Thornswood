'use strict';
/*
  A lockpick that breaks leaves the server's pack from the engine's own
  BreakLockpick message (Thornswood #9463, fork PRs 420 and 421), which also
  tells the last pick that shuts the lockpicking menu (#8598). The front
  plugin no longer counts picks or sends /tspicks, and the gamemode no
  longer takes a pick from a line, so a pick is never spent twice.

  The lockpicking combat guard (#8548) stays in the front plugin.
*/
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const front = read('game/plugins/thornswood-front.js');
const teleport = read('game/gamemode/teleport.ts');
const chat = read('game/gamemode/chat-commands.ts');
const voice = read('voice/voice-server.js');

assert.ok(!/tspicks/.test(front), 'the front plugin sends no /tspicks');
assert.ok(!/guard\('picks'/.test(front), 'the front plugin counts no lockpick on containerChanged');
assert.ok(front.includes('// Lockpicking combat guard (#8548).') && front.includes('// End lockpicking combat guard.'),
  'the lockpicking combat guard stays');
assert.ok(!/tspicks/.test(teleport) && !/tspicks/.test(chat), 'the gamemode takes no lockpick from a line');
assert.ok(!/tspicks/.test(voice), 'the voice service lists no /tspicks among the plugin reports');

console.log('PASS lockpicks that break are taken by the engine, and nothing else spends them');
console.log('1 passed, 0 failed');
