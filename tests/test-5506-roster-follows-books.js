'use strict';
/*
  test-5506-roster-follows-books.js

      node tests\test-5506-roster-follows-books.js

  Issue #5506: the site's roster.json kept every character a game server had
  ever reported, name, race, trade, town and last place, for ever. Each push
  only added or overwrote rows in its merged view, who, so a character a
  wipe, a reset or a restore replaced stayed here long after the game server
  deleted it (the privacy page gives 30 days). who is now built from the
  servers' books on every push, and each book is that server's whole book as
  it last sent it. This runs the real /api/roster route, cut from the site's
  source, against a scratch roster.json:

    1. who holds every server's characters;
    2. a character a server's book no longer has leaves who at that push;
    3. a row in who that no book holds (as the old route left them) goes at
       the next push of any server;
    4. a number both books hold is named by the server pushing now;
    5. the answer's total is what who holds.

  Writes only under os.tmpdir(). Starts no site and reads no settings.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const siteFiles = require('./site-files');

let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + String(why).slice(0, 400) : '')); }
}

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-5506-'));
const RO = path.join(scratch, 'roster.json');
const J = () => JSON.parse(fs.readFileSync(RO, 'utf8'));
const ids = (o) => Object.keys(o || {}).sort().join(',');

(async () => {
try {
  const LF = siteFiles.source();
  const a = LF.indexOf("  if ((route === '/api/roster' || route === '/dev/api/roster') && req.method === 'POST') {");
  const b = a < 0 ? -1 : LF.indexOf('\n  }\n', a);
  yes('the site has the /api/roster route', a >= 0 && b > a);
  const ROUTE = new Function('route', 'o_body', 'ROSTER', 'fs',
    'const req = { method: "POST", headers: { "x-thornswood-key": "k" } }, res = {}, cfg = { botKey: "k" };\n' +
    'async function bodyObject() { const v = JSON.parse(o_body); if (!v || typeof v !== "object" || Array.isArray(v)) throw new SyntaxError("not an object"); return v; }\n' +
    'function passBodyFailure() {}\n' +
    'function sameSecret(x, y) { return x === y; }\n' +
    'function jsonFile(p, d) { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch (e) { return d; } }\n' +
    'function putJson(p, v) { fs.writeFileSync(p, JSON.stringify(v)); return true; }\n' +
    'function sendJson(r, code, obj) { r.code = code; r.obj = obj; return r; }\n' +
    'return (async function () {\n' + LF.slice(a, b + 4) + '\n return null; })();');
  const row = (name) => ({ name, race: 'Nord', female: false, trade: 'miner', town: 'Whiterun', where: 'the Drunken Huntsman', at: Date.now() });
  const push = (srv, who) => ROUTE(srv === 'dev' ? '/dev/api/roster' : '/api/roster',
    JSON.stringify({ key: 'k', server: srv, who }), RO, fs);

  // 1
  await push('main', { 101: row('Asta'), 102: row('Brand') });
  let r = await push('dev', { 201: row('Cira') });
  let st = J();
  yes('who holds every server\'s characters', ids(st.who) === '101,102,201', JSON.stringify(st.who));

  // 2
  r = await push('main', { 101: row('Asta') });
  st = J();
  yes('a character a server\'s book no longer has leaves who at that push (102, replaced by a wipe)',
      !st.who[102] && !!st.who[101] && !!st.who[201], ids(st.who));
  yes('  and leaves no other part of roster.json', !/Brand/.test(fs.readFileSync(RO, 'utf8')));
  r = await push('dev', {});
  st = J();
  yes('a server that sends an empty book takes its characters out of who', ids(st.who) === '101', ids(st.who));

  // 3
  st.who[999] = row('Old Row');
  fs.writeFileSync(RO, JSON.stringify(st));
  r = await push('dev', {});
  st = J();
  yes('a row no book holds goes at the next push of any server', !st.who[999] && ids(st.who) === '101', ids(st.who));

  // 4
  await push('main', { 101: row('Asta'), 300: row('Main Three') });
  r = await push('dev', { 300: row('Dev Three') });
  st = J();
  yes('a number both books hold is named by the server pushing now (dev)', st.who[300] && st.who[300].name === 'Dev Three', JSON.stringify(st.who[300]));
  yes('  and each book keeps its own', st.books.main[300].name === 'Main Three' && st.books.dev[300].name === 'Dev Three');
  await push('main', { 101: row('Asta'), 300: row('Main Three') });
  yes('  and then by main, when main pushes', J().who[300].name === 'Main Three');
  r = await push('main', { 101: row('Asta') });
  st = J();
  yes('  once main lets it go, dev\'s character still names it', st.who[300] && st.who[300].name === 'Dev Three', JSON.stringify(st.who[300]));

  // 5
  yes('the answer\'s total is what who holds', r.code === 200 && r.obj.total === Object.keys(st.who).length && r.obj.merged === 1, JSON.stringify(r.obj));
} catch (e) {
  yes('the harness ran to the end: ' + (e && e.stack || e), false);
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}
console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
})();
