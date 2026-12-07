'use strict';
/*
  test-7628-outfit-log.js

  #7628: the launcher sends skyrim-platform.log and thornswood-front.log by
  their tail, so in a session of half an hour or more the login's outfit
  check was gone from both, and #6723 was left with a whole session whose
  failed check nobody could explain. The engine now queues every step of
  each outfit check in storage (ownerOutfitChecks, in the skymp fork's
  remoteServer.ts), each naming what it was still waiting for, and the front
  plugin writes them to a small log of their own, thornswood-outfit.log,
  which the launcher sends third.

  The front's block is lifted from the plugin and run against a stand-in
  for Skyrim Platform:
  A. every queued step is written, in order, one line each, and the queue
     is emptied;
  B. two steps queued in the same frame are both written;
  C. no queue, or an empty one, writes nothing;
  D. a file that cannot be written stops the log and says so once, and the
     queue is still emptied so it does not grow;
  E. the plugin starts the file afresh, and drains the queue every frame;
  F. the launcher sends the file and the site keeps it, third, and the
     privacy page names it (tests\test-session-logs.js holds the order).
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const FRONT = fs.readFileSync(path.join(ROOT, 'game/plugins/thornswood-front.js'), 'utf8').split('\r\n').join('\n');
let pass = 0, fail = 0;
function yes(w, c) { if (c) { pass++; console.log('PASS  ' + w); } else { fail++; console.log('FAIL  ' + w); } }

const from = FRONT.indexOf('  function logOwnerOutfitChecks() {');
const to = FRONT.indexOf("  let lastOwnerOutfitNote = '';");
yes('0 the outfit check block is in the front plugin', from > 0 && to > from);
const block = FRONT.slice(from, to);

function run(storage, failWrites) {
  const files = {};
  const logged = [];
  const outfitFs = {
    appendFileSync(p, text) {
      if (failWrites) { throw new Error('the disk is full'); }
      files[p] = (files[p] || '') + text;
    },
  };
  const box = {
    sp: { storage }, outfitFs, OUTFIT_FILE: 'Data/Platform/thornswood-outfit.log', Array,
    clock: () => '18:29:41.000', log: (...a) => logged.push(a.join(' ')),
  };
  vm.runInNewContext(block + '\nthis.tick = logOwnerOutfitChecks;', box);
  return { tick: () => box.tick(), files, logged, get text() { return files['Data/Platform/thornswood-outfit.log'] || ''; } };
}

const ready = JSON.stringify({ stage: 'outfit-ready', epoch: 1 });
const failed = JSON.stringify({ stage: 'outfit-failed', epoch: 2,
  waiting: { why: 'worn-piece-not-in-pack', entry: { baseId: 0x13961, count: 1, worn: true, wornLeft: false } } });

// A and B
const storage = { ownerOutfitChecks: [JSON.stringify({ stage: 'spawn-snapshot', epoch: 1 }), ready] };
const a = run(storage);
a.tick();
const lines = a.text.split('\n').filter(Boolean);
yes('A1 every queued step is written, one line each', lines.length === 2);
yes('A2 in order, with the clock and the record whole',
    lines[0] === '[outfit] 18:29:41.000 {"stage":"spawn-snapshot","epoch":1}' && lines[1] === '[outfit] 18:29:41.000 ' + ready);
yes('A3 and the queue is emptied, in place, so the engine pushes onto the same one', storage.ownerOutfitChecks.length === 0);
storage.ownerOutfitChecks.push(failed);
a.tick();
yes('B1 a later step is written after them', a.text.split('\n').filter(Boolean).length === 3);
yes('B2 and a failed step keeps what it was waiting for',
    a.text.split('\n').filter(Boolean)[2] === '[outfit] 18:29:41.000 ' + failed);
a.tick();
yes('B3 nothing new, nothing written', a.text.split('\n').filter(Boolean).length === 3);

// C: the engine's storage answers an unset key with a function (#3333).
const c = run({ ownerOutfitChecks: () => undefined });
c.tick();
yes('C1 no queue writes nothing', c.text === '' && c.logged.length === 0);
const c2 = run({ ownerOutfitChecks: [] });
c2.tick();
yes('C2 an empty queue writes nothing', c2.text === '');

// D
const dStorage = { ownerOutfitChecks: [ready] };
const d = run(dStorage, true);
d.tick();
yes('D1 a file that cannot be written says so in the front log', d.logged.length === 1 && /could not be written/.test(d.logged[0]));
dStorage.ownerOutfitChecks.push(failed);
d.tick();
yes('D2 once, and the queue is still emptied', d.logged.length === 1 && dStorage.ownerOutfitChecks.length === 0);

// E
yes('E1 the plugin names the file under Data/Platform, never Plugins (a write there reloads every plugin)',
    FRONT.indexOf("const OUTFIT_FILE = 'Data/Platform/thornswood-outfit.log';") > 0);
yes('E2 and starts it afresh when it starts, once a game, after the second-load return',
    /outfitFs = require\('fs'\); outfitFs\.writeFileSync\(OUTFIT_FILE, ''\);/.test(FRONT) &&
    FRONT.indexOf("outfitFs.writeFileSync(OUTFIT_FILE, '')") > FRONT.indexOf('if (T.front) return;'));
const pulse = FRONT.indexOf("sp.on('update', guard('pulse', () => {");
const pulseHead = pulse < 0 ? '' : FRONT.slice(pulse, FRONT.indexOf('frameWent();', pulse));
yes('E3 the pulse drains the queue every frame, before its five-second wait', /logOwnerOutfitChecks\(\);/.test(pulseHead));

// F
const discord = fs.readFileSync(path.join(ROOT, 'launcher/app/Discord.cs'), 'utf8');
yes('F1 the launcher sends thornswood-outfit.log, third, after the crash log',
    /new string\[\] \{ "crash\.log",[^\n]*\n(?:\s*\/\/[^\n]*\n)*\s*new string\[\] \{ "thornswood-outfit\.log",\s+Path\.Combine\(plat, "thornswood-outfit\.log"\) \}/.test(discord));
const sessions = fs.readFileSync(path.join(ROOT, 'site/lib/sessions.js'), 'utf8');
yes('F2 the site keeps it, in the same place', /'launcher\.log', 'crash\.log', 'thornswood-outfit\.log',/.test(sessions));
const reader = fs.readFileSync(path.join(ROOT, 'scripts/vps/Read-SessionLogs.ps1'), 'utf8');
yes('F3 the box reader reads it', /'crash\.log', 'thornswood-outfit\.log',/.test(reader));
const privacy = fs.readFileSync(path.join(ROOT, 'site/data/site/privacy.md'), 'utf8');
yes('F4 the privacy page names it and what it can hold', /\*\*thornswood-outfit\.log\*\*, how the game put your character's pack/.test(privacy));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
