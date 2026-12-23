'use strict';
/*
  test-10087-done-world.js

      node tests/test-10087-done-world.js

  #10087: the Gate map went red on main with "the harness share changed the
  repository root: thornswood.log (added)". About 60 harnesses in game\tests
  end their checks with t.done(w) when the gamemode does not load and then
  carry on. done() takes the process back to the folder the harness started
  in, the checkout's root, and deletes the world's folder, but the world
  stayed usable: the next w.restart() loaded the gamemode again from the
  root, and its first log line made thornswood.log there.

  A world that is done is over now (tests\stand-in-server.js). This runs a
  stand-in world over a tiny gamemode beside it, which writes thornswood.log
  by its relative name the way the real one does, from a scratch folder that
  stands for the checkout's root:
    1 a gamemode that logs and then fails to load writes only in the world's
      own folder;
    2 once the world is done, a restart, a boot, a reload, the clock, an
      event, a login and the server object each stop with an error that says
      the world is done and that its gamemode did not load;
    3 nothing of it is written in the folder the harness started in;
    4 a world whose gamemode loaded refuses a restart after done the same
      way, saying its checks ended.

  Read only, apart from its own temp folders, which it removes.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const { world } = require('./stand-in-server.js');

let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

const before = process.cwd();
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-10087-'));
const root = path.join(scratch, 'root');
const gmDir = path.join(scratch, 'gm');
fs.mkdirSync(root);
fs.mkdirSync(path.join(gmDir, 'gamemode-tables'), { recursive: true });

// The real gamemode logs its own blob before it reads its tables, and a
// missing table stops it there (#10087's run). These two do the same, short.
const failing = path.join(gmDir, 'failing.js');
fs.writeFileSync(failing, "require('fs').appendFileSync('thornswood.log', 'loaded once\\n');\n" +
  "throw new Error('planted: a table this build lacks');\n");
const working = path.join(gmDir, 'working.js');
fs.writeFileSync(working, "require('fs').appendFileSync('thornswood.log', 'loaded once\\n');\n");

function stops(what, fn, why) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  const said = err ? String(err.message) : '';
  yes(what + (err ? '' : ': it ran'), !!err && /stand-in world is done/.test(said) && said.indexOf(why) >= 0);
}
function rootClean(what) {
  yes(what + ' (found: ' + (fs.readdirSync(root).join(', ') || 'nothing') + ')', fs.readdirSync(root).length === 0);
}

try {
  process.chdir(root);
  // ---- 1 to 3: the gamemode does not load ---------------------------------
  const w = world({ name: '10087-failing', gm: failing, settings: { thornswoodServer: 'test' }, loadOrder: ['Skyrim.esm'] });
  const booted = w.boot();
  yes('1 the planted gamemode fails to load', booted === false && /planted/.test(w.loadError()));
  yes('1 its log line is in the world\'s own folder', fs.existsSync(path.join(w.dir, 'thornswood.log')));
  rootClean('1 the starting folder has nothing in it');
  w.done();
  yes('2 done takes the process back to the starting folder', fs.realpathSync(process.cwd()) === fs.realpathSync(root));
  const why = 'its gamemode did not load';
  stops('2 a restart after done stops, saying why', function () { w.restart(); }, why);
  stops('2 a boot after done stops', function () { w.boot(); }, why);
  stops('2 a reload after done stops', function () { w.reload(); }, why);
  stops('2 the clock after done stops', function () { w.run(1000); }, why);
  stops('2 an event after done stops', function () { w.fire('onActivate', [1, 2]); }, why);
  stops('2 a login after done stops', function () { w.arrive(0x14); }, why);
  stops('2 the server object after done is not handed out', function () { w.mp(); }, why);
  stops('2 the gamemode\'s scope after done is not handed out', function () { w.box(); }, why);
  rootClean('3 nothing was written in the starting folder');

  // ---- 4: the gamemode loaded -----------------------------------------------
  const v = world({ name: '10087-working', gm: working, settings: { thornswoodServer: 'test' }, loadOrder: ['Skyrim.esm'] });
  yes('4 the working gamemode loads', v.boot() === true);
  v.done();
  stops('4 a restart after done stops, saying the checks ended', function () { v.restart(); }, 'its checks ended');
  rootClean('4 nothing was written in the starting folder');
} catch (e) {
  yes('the harness itself: ' + (e && e.stack ? e.stack : e), false);
} finally {
  process.chdir(before);
  fs.rmSync(scratch, { recursive: true, force: true });
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
