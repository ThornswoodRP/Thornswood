'use strict';
/*
  test-9567-delete-at-once.js

      node game/tests/test-9567-delete-at-once.js

  #9567. Patrick, 20 Dec 2026: a character deleted at the character choice
  should be let go of at once, not at the server's next start. The release
  block's releaseNow (game/tests/test-2351-release-registers.js, N) runs
  every block's release in the running world, and then asks two blocks of
  their own for what server-log.js used to take out of their files at a
  start, and the spoils block for the starting purse mark. This runs those
  three, the real blocks out of game/gamemode.js, in a scratch server folder:

    P  the spoils block: purseGone adds the profiles to
       deleted-purse-marks.json, keeps the marks already there, and the
       account's next character is read against the new marks at once;
       marks that are not a list are left as they are and it answers no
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
const SPOILS = slice('// ==== thornswood spoils ====', '// ==== end thornswood spoils ====');
const ROSTER = slice('// ==== thornswood character roster ====', '// ==== end thornswood character roster ====');
yes('the spoils and roster blocks are in gamemode.js where this harness looks', !!SPOILS && !!ROSTER);

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-9567-'));
function inDir(f) { const was = process.cwd(); process.chdir(scratch); try { return f(); } finally { process.chdir(was); } }
fs.mkdirSync(path.join(scratch, 'private'), { recursive: true });
fs.writeFileSync(path.join(scratch, 'server-settings.json'), JSON.stringify({ privDir: 'private', dataDir: 'data', thornswoodServer: 'dev' }));
const MARKS = path.join(scratch, 'private', 'deleted-purse-marks.json');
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
  // ------------------------------------------------------------------ P
  {
    const c = context();
    let loaded = true;
    try { inDir(function () { vm.runInContext(SPOILS, c.box, { filename: 'gamemode.js (spoils)' }); }); }
    catch (e) { loaded = false; console.log('      ' + (e && e.stack || e)); }
    const S = c.box.__thornswoodSpoils;
    yes('P0 the spoils block loads and puts purseGone on globalThis', loaded && !!S && typeof S.purseGone === 'function');
    if (S) {
      fs.writeFileSync(MARKS, JSON.stringify([4001]));
      const ok = inDir(function () { return S.purseGone([5001]); });
      yes('P1 a deleted character\'s profile is added to the marks, the ones there kept',
          ok === true && JSON.stringify(JSON.parse(fs.readFileSync(MARKS, 'utf8')).sort()) === JSON.stringify([4001, 5001]));
      const again = inDir(function () { return S.purseGone([5001, 5002]); });
      yes('P2 a profile already marked is not marked twice',
          again === true && JSON.stringify(JSON.parse(fs.readFileSync(MARKS, 'utf8')).sort()) === JSON.stringify([4001, 5001, 5002]));
      fs.writeFileSync(MARKS, JSON.stringify({ not: 'a list' }));
      const bad = inDir(function () { return S.purseGone([5003]); });
      yes('P3 marks that are not a list are left as they are, and it answers no',
          bad === false && JSON.stringify(JSON.parse(fs.readFileSync(MARKS, 'utf8'))) === JSON.stringify({ not: 'a list' }));
      fs.unlinkSync(MARKS);
      const fresh = inDir(function () { return S.purseGone([5004]); });
      yes('P4 with no marks yet, the file is made with the one profile',
          fresh === true && JSON.stringify(JSON.parse(fs.readFileSync(MARKS, 'utf8'))) === JSON.stringify([5004]));
    }
  }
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
