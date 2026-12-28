'use strict';
/*
  test-9567-delete-at-once.js

      node game/tests/test-9567-delete-at-once.js

  #9567. Patrick, 20 Dec 2026: a character deleted at the character choice
  should be let go of at once, not at the server's next start. The release
  block's releaseNow (game/tests/test-2351-release-registers.js, N) runs
  every block's release in the running world, and then asks two blocks of
  their own for what server-log.js used to take out of their files at a
  start. This runs the roster block in a scratch server folder:

    R  the character roster: the deleted character's row leaves the book
       and characters.json, the others stay, and the site is sent the book
       without it; a profile the book never had is answered yes with no
       write

  Nothing leaves this machine. The scratch folder goes at the end.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');

const REPO = path.join(__dirname, '..', '..');
const gm = fs.readFileSync(path.join(REPO, 'game', 'gamemode.js'), 'utf8').split(String.fromCharCode(13)).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function slice(start, end) {
  const a = gm.indexOf(start);
  const b = a < 0 ? -1 : gm.indexOf(end, a);
  return a < 0 || b < 0 ? null : gm.slice(a, b + end.length);
}
const ROSTER = slice('// ==== thornswood character roster ====', '// ==== end thornswood character roster ====');
yes('the roster block is in gamemode.js where this harness looks', !!ROSTER);

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-9567-'));
function inDir(f) { const was = process.cwd(); process.chdir(scratch); try { return f(); } finally { process.chdir(was); } }
fs.mkdirSync(path.join(scratch, 'private'), { recursive: true });
fs.writeFileSync(path.join(scratch, 'server-settings.json'), JSON.stringify({ privDir: 'private', dataDir: 'data', thornswoodServer: 'dev' }));
const BOOK = path.join(scratch, 'private', 'characters.json');

function context(extra) {
  const logged = [];
  const box = Object.assign({
    console: { log: function () { logged.push(Array.prototype.join.call(arguments, ' ')); }, error: function () { } },
    require: require, Buffer: Buffer, URL: URL,
    setInterval: function () { return 1; }, clearInterval: function () { },
    setTimeout: function () { return 1; }, clearTimeout: function () { },
    log: function () { logged.push(Array.prototype.join.call(arguments, ' ')); },
    mp: standInEngine({
      makeProperty: function () { }, get: function () { return undefined; }, set: function () { },
      writeFileWhole: function (file, text) { fs.writeFileSync(file + '.whole', text); fs.renameSync(file + '.whole', file); },
      getActorsByProfileId: function () { return []; }, lookupEspmRecordById: function () { return null; },
      getDescFromId: function (id) { return Number(id).toString(16) + ':Skyrim.esm'; }, getIdFromDesc: function () { return 0; }
    })
  }, extra || {});
  box.globalThis = box;
  vm.createContext(box);
  return { box: box, logged: logged };
}

try {
  // ------------------------------------------------------------------ R
  {
    fs.writeFileSync(BOOK, JSON.stringify({ at: 1, who: { 5001: { name: 'Mine' }, 6001: { name: 'Yours' } } }));
    fs.writeFileSync(path.join(scratch, 'private', 'door.json'), JSON.stringify({ site: 'https://example.invalid', key: 'k' }));
    const sent = [];
    const fakeHttps = {
      request: function (opts, cb) {
        return { on: function () { return this; }, end: function (body) { sent.push(JSON.parse(body)); } };
      }
    };
    const c = context({ require: function (m) { return m === 'https' ? fakeHttps : require(m); } });
    let loaded = true;
    try { inDir(function () { vm.runInContext(ROSTER, c.box, { filename: 'gamemode.js (roster)' }); }); }
    catch (e) { loaded = false; console.log('      ' + (e && e.stack || e)); }
    const forget = c.box.__thornswoodRosterForget;
    yes('R0 the roster block loads and puts its forget on globalThis', loaded && typeof forget === 'function');
    if (typeof forget === 'function') {
      const ok = inDir(function () { return forget(5001); });
      const book = JSON.parse(fs.readFileSync(BOOK, 'utf8')).who;
      yes('R1 the deleted character\'s row leaves characters.json, the other stays', ok === true && !book[5001] && !!book[6001]);
      yes('R2 and the site is sent the book without it',
          sent.length === 1 && !sent[0].who[5001] && !!sent[0].who[6001]);
      const before = fs.statSync(BOOK).mtimeMs;
      const none = inDir(function () { return forget(7001); });
      yes('R3 a profile the book never had is answered yes, with no write and nothing sent',
          none === true && fs.statSync(BOOK).mtimeMs === before && sent.length === 1);
    }
  }
} catch (e) {
  yes('the harness ran to the end: ' + (e && e.stack || e), false);
}
try { fs.rmSync(scratch, { recursive: true, force: true }); } catch (e) { }
console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
