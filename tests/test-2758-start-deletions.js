'use strict';
/*
  test-2758-start-deletions.js

      node tests\test-2758-start-deletions.js

  Issue #2758: a deletion request stops nothing. Delete-Person.ps1 writes it
  into each service's folder, and the service takes it out of its own files
  as it next starts (Patrick, 18 Oct 2026: "it should just fully apply the
  rest upon a server restart"). This runs the two start steps that are code
  of their own, in a scratch folder:

    - server-log.js, which the game servers and voice start under, run for
      real with a stand-in program that only exits:
        a game server's list, change forms and files are left as they are:
        the gamemode lets them go in the running world (#9567)
        voice loses their chat lines, keeps the ones inside a kept window and
        everybody else's, and deletes the request
        the log says counts and never an id
    - the site's block (site\server.js, between its markers), run against a
      stand-in data folder: everything of theirs goes, the kept session, the
      reports and the reported picture stay, a character made since the
      request goes too, and the request is deleted; a store that will not
      parse leaves it waiting and changes nothing
    - the site's /api/roster after that start (#3677): a game server that has
      not started since sends their old rows, and they stay off; a row it
      wrote after the deletion goes in; the marks go once every server has
      sent a book without them

  The bot's start step is tested by bot\tests\test-2758-deletion-requests.py.
  Nothing leaves this machine.
*/
const fs = require('fs');
const path = require('path');
const os = require('os');
const cp = require('child_process');
const siteFiles = require('./site-files');

const REPO = path.resolve(__dirname, '..');
const WRITER = path.join(REPO, 'scripts', 'vps', 'Server-Log.js');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
const rd = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return null; } };
const J = (p) => JSON.parse(rd(p));
function put(p, v) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, typeof v === 'string' ? v : JSON.stringify(v));
}

const ME = '111111111111111111', YOU = '222222222222222222';
const P1 = 5001, P2 = 5002, PY = 6001;
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-2758-'));

// One start under server-log.js, of a program that only exits.
function start(root, env) {
  put(path.join(root, 'exit.js'), 'process.exitCode = 0;');
  const r = cp.spawnSync(process.execPath, [WRITER, '--log', path.join(root, 'server.log'), 'exit.js'],
    { cwd: root, env: Object.assign({}, process.env, env || {}), encoding: 'utf8' });
  return { code: r.status, log: rd(path.join(root, 'server.log')) || '' };
}

(async () => {
try {
  // ---- a game server: nothing here any more (#9567)
  // The gamemode lets go of a game server's list in the running world, the
  // saves included; server-log.js leaves the list, the change forms and the
  // private files exactly as they were.
  const SL = require(WRITER);
  yes('server-log.js no longer carries the game server\'s start steps or the site\'s queue',
      SL.RELEASE_PARTS === undefined && SL.takeCharacterDeletions === undefined && !/character-deletions|takeReleaseList|changeForms', '/.test(rd(WRITER)));
  const G = path.join(scratch, 'server');
  put(path.join(G, 'server-settings.json'), { privDir: 'private' });
  const CF = path.join(G, 'world', 'changeForms');
  put(path.join(CF, 'a01.json'), { formDesc: 'a01', profileId: P1 });
  const PV = path.join(G, 'private');
  put(path.join(PV, 'take-limit.json'), { counts: { [P1 + '|1a2b3']: { n: 1 } } });
  put(path.join(PV, 'deleted-characters.json'), { profiles: [P1], actors: [4278192641] });
  const keepList = rd(path.join(PV, 'deleted-characters.json'));
  const g1 = start(G);
  yes('the program still starts and its exit code is the task\'s', g1.code === 0);
  yes('a game server\'s list, change forms and files are left for the gamemode, untouched',
      rd(path.join(PV, 'deleted-characters.json')) === keepList && fs.existsSync(path.join(CF, 'a01.json')) &&
      !!J(path.join(PV, 'take-limit.json')).counts[P1 + '|1a2b3'] && !/deletions:/.test(g1.log));

  // ---- voice
  const V = path.join(scratch, 'voice');
  const mine = JSON.stringify({ at: 1, profileId: P1, text: 'hello' });
  const yours = JSON.stringify({ at: 2, profileId: PY, text: 'hi' });
  const kept = JSON.stringify({ at: 150000, profileId: P1, text: 'kept' });
  put(path.join(V, 'chat', '2026-10-01.jsonl'), [mine, yours, kept, mine].join('\n') + '\n');
  put(path.join(V, 'chat', '2026-10-02.jsonl'), yours + '\n');
  put(path.join(V, 'deletion-requests.json'), { people: [{ discordId: ME, profiles: [P1] }], kept: [{ profile: P1, from: 99000, to: 201000 }] });
  const day2 = rd(path.join(V, 'chat', '2026-10-02.jsonl'));
  const v1 = start(V);
  yes('voice loses their chat lines and keeps the one in a kept session and everybody else\'s',
      rd(path.join(V, 'chat', '2026-10-01.jsonl')) === yours + '\n' + kept + '\n');
  yes('  a day with none of theirs is left byte for byte', rd(path.join(V, 'chat', '2026-10-02.jsonl')) === day2);
  yes('  the request is deleted and the log says counts',
      !fs.existsSync(path.join(V, 'deletion-requests.json')) &&
      /deletions: chat: chat lines 2, days edited 1, chat lines kept with a session staff marked kept 1; the request is done, and gone/.test(v1.log) &&
      !/5001|111111111111111111/.test(v1.log));
  const VC = path.join(scratch, 'voice-chat-elsewhere');
  put(path.join(VC, 'elsewhere', '2026-10-01.jsonl'), mine + '\n');
  put(path.join(VC, 'deletion-requests.json'), { people: [{ discordId: ME, profiles: [P1] }] });
  start(VC, { THORNSWOOD_CHAT_DIR: path.join(VC, 'elsewhere') });
  yes('  and it reads the chat folder voice reads, THORNSWOOD_CHAT_DIR when it is set', rd(path.join(VC, 'elsewhere', '2026-10-01.jsonl')) === '');

  // ---- the site
  const SRC = siteFiles.source();
  const cut = /\/\/ ==== thornswood deletion requests ====([\s\S]*?)\/\/ ==== end thornswood deletion requests ====/.exec(SRC);
  // The block is in site\lib\deletion.js since the split (#5357), and
  // server.js still calls it the line before it listens.
  yes('the site has the deletion block between its markers, and server.js calls it before it listens',
      !!cut && /\napplyDeletionRequests\(\);\r?\n\r?\nhttp\.createServer/.test(fs.readFileSync(path.join(REPO, 'site', 'server.js'), 'utf8')));
  const S = path.join(scratch, 'site'), D = path.join(S, 'data'), UP = path.join(S, 'uploads'), FB = path.join(D, 'for-bot');
  function site() {
    fs.rmSync(S, { recursive: true, force: true });
    put(path.join(D, 'linked.json'), { [ME]: { profiles: [P1, P2, 5003] }, [YOU]: { profiles: [PY, P2] } });
    put(path.join(D, 'rules-accepted.json'), { [ME]: 1, [YOU]: 1 });
    put(path.join(D, 'signins.json'), [{ id: ME, ip: '203.0.113.1' }, { id: YOU, ip: '203.0.113.2' }]);
    put(path.join(D, 'logos.json'), [{ id: '1', key: 'book:a', account: ME, state: 'sent' }, { id: '2', key: 'book:b', account: YOU, state: 'asked' }]);
    put(path.join(D, 'pcs.json'), [{ id: ME, pc: 'a'.repeat(32), at: 1 }, { id: YOU, pc: 'a'.repeat(32), at: 1 }]);
    put(path.join(D, 'sessions.json'), [{ session: 's1', who: ME, profile: P1 }, { session: 's2', who: ME, profile: P1, keep: true }, { session: 's3', who: YOU }]);
    put(path.join(D, 'session-logs', 's1.json'), { session: 's1', who: ME });
    put(path.join(D, 'session-logs', 's2.json'), { session: 's2', who: ME });
    put(path.join(D, 'session-logs', 's3.json'), { session: 's3', who: YOU });
    put(path.join(FB, 'trouble.json'), [{ session: 's1', who: ME }, { session: 's2', who: ME }, { session: 's3', who: YOU }]);
    put(path.join(D, 'roster.json'), { who: { [P1]: {}, 5003: {}, [P2]: {}, [PY]: {} }, servers: { main: { checked: [P1, PY], held: [P1] } } });
    put(path.join(FB, 'prayers.json'), [{ id: 'mine', profileId: P1 }, { id: 'yours', profileId: PY }]);
    put(path.join(FB, 'inbox.json'), [{ kind: 'ticket', discordId: ME }, { kind: 'help', profileId: P1 }, { kind: 'report', profileId: P1 }, { kind: 'ticket', discordId: YOU }]);
    put(path.join(D, 'gallery-pending.json'), [{ name: 'mine.png', discordId: ME }, { name: 'yours.png', discordId: YOU }]);
    put(path.join(D, 'gallery.json'), [{ name: 'approved.png' }, { name: 'reported.png' }, { name: 'yours2.png' }]);
    put(path.join(D, 'gallery-reports.json'), [{ name: 'reported.png', discordId: YOU }]);
    for (const n of ['mine.png', 'yours.png', 'approved.png', 'reported.png', 'yours2.png']) put(path.join(UP, n), n);
    put(path.join(UP, 'uploads.json'), { 'mine.png': { discordId: ME }, 'yours.png': { discordId: YOU }, 'approved.png': { discordId: ME },
      'reported.png': { discordId: ME }, 'yours2.png': { discordId: YOU } });
    put(path.join(D, 'bans.json'), { [ME]: { why: 'x' } });
    // Each account's settings (#5939).
    put(path.join(D, 'settings.json'), { [ME]: { at: 1, files: { 'launcher.json': '{}' } }, [YOU]: { at: 1, files: { 'launcher.json': '{}' } } });
    put(path.join(D, 'deletion-requests.json'), { people: [{ discordId: ME, profiles: [P1] }] });
  }
  function runSite() {
    const logged = [];
    const putJson = (p, o) => { try { fs.writeFileSync(p, JSON.stringify(o, null, 2)); return true; } catch (e) { return false; } };
    // This fixture only checks ownership and original files. The real gallery
    // cleanup, including resized copies, runs in test-7373-delete-stops.js.
    const deleteUpload = (name) => {
      try { fs.unlinkSync(path.join(UP, name)); return { ok: true }; }
      catch (e) { return { ok: e.code === 'ENOENT', code: e.code }; }
    };
    const fn = new Function('fs', 'path', 'console', 'putJson', 'deleteUpload', 'freshGalleryReports', 'GALLERY_HOLD_DAYS', 'DATA', 'UP', 'LINKED', 'RULES_OK', 'ATTEMPTS', 'SESSIONS', 'SLOGS',
      'TROUBLE_FILE', 'ROSTER', 'INBOX', 'PRAYERS', 'GPENDING', 'GALLERY', 'GREPORTS', 'UPMETA', 'SETTINGS', 'PCS', 'LOGOS', cut[1] + '\napplyDeletionRequests();');
    fn(fs, path, { log: (l) => logged.push(l), error: (l) => logged.push(l) }, putJson, deleteUpload, rows => rows, 30, D, UP,
      path.join(D, 'linked.json'), path.join(D, 'rules-accepted.json'), path.join(D, 'signins.json'), path.join(D, 'sessions.json'),
      path.join(D, 'session-logs'), path.join(FB, 'trouble.json'), path.join(D, 'roster.json'), path.join(FB, 'inbox.json'), path.join(FB, 'prayers.json'),
      path.join(D, 'gallery-pending.json'), path.join(D, 'gallery.json'), path.join(D, 'gallery-reports.json'), path.join(UP, 'uploads.json'),
      path.join(D, 'settings.json'), path.join(D, 'pcs.json'), path.join(D, 'logos.json'));
    return logged.join('\n');
  }
  if (cut) {
    site();
    const bans = rd(path.join(D, 'bans.json'));
    const said = runSite();
    const lk = J(path.join(D, 'linked.json'));
    const kept = J(path.join(D, 'settings.json'));
    yes('the site: their settings go, the others\' stay (#5939)', !(ME in kept) && (YOU in kept));
    yes('the site: their Discord link, rules answer and sign-in rows go, the others stay',
        !lk[ME] && !!lk[YOU] && J(path.join(D, 'rules-accepted.json'))[ME] === undefined &&
        J(path.join(D, 'signins.json')).length === 1 && J(path.join(D, 'signins.json'))[0].id === YOU &&
        J(path.join(D, 'pcs.json')).length === 1 && J(path.join(D, 'pcs.json'))[0].id === YOU);
    yes('  the logo picture they sent that is waiting goes, and nobody else\'s (#9838)', J(path.join(D, 'logos.json')).map((x) => x.account).join() === YOU);
    yes('  their session row and its logs and alert go; the kept session\'s stay',
        J(path.join(D, 'sessions.json')).map((x) => x.session).join(',') === 's2,s3' &&
        !fs.existsSync(path.join(D, 'session-logs', 's1.json')) && fs.existsSync(path.join(D, 'session-logs', 's2.json')) &&
        J(path.join(FB, 'trouble.json')).map((x) => x.session).join(',') === 's2,s3');
    const ro = J(path.join(D, 'roster.json'));
    yes('  their roster rows go, a character made since the request too, the shared one stays',
        !ro.who[P1] && !ro.who[5003] && !!ro.who[P2] && ro.servers.main.checked.join(',') === String(PY) && ro.servers.main.held.length === 0);
    yes('  their ticket and call for help go, their report stays',
        J(path.join(FB, 'inbox.json')).map((x) => x.kind).join(',') === 'report,ticket');
    yes('  their shrine prayer goes and the other prayer stays',
        J(path.join(FB, 'prayers.json')).map((x) => x.id).join(',') === 'yours');
    yes('  their waiting and approved pictures go; the reported one is held off the gallery',
        J(path.join(D, 'gallery-pending.json')).length === 1 && !fs.existsSync(path.join(UP, 'mine.png')) && !fs.existsSync(path.join(UP, 'approved.png')) &&
        J(path.join(D, 'gallery.json')).map((g) => g.name).join(',') === 'yours2.png' && fs.existsSync(path.join(UP, 'reported.png')) &&
        !J(path.join(UP, 'uploads.json'))['approved.png'] && J(path.join(UP, 'uploads.json'))['reported.png'].deletionHold === true);
    yes('  staff\'s records are not touched', rd(path.join(D, 'bans.json')) === bans);
    yes('  the request is deleted, and the log says counts and never an id',
        !fs.existsSync(path.join(D, 'deletion-requests.json')) && /done, and the request is gone/.test(said) && !/111111111111111111|5001/.test(said));

    // ---- a game server that has not started since (#3677)
    const mk = ro.deleted || {};
    yes('  their character numbers are marked in roster.json with the time and nothing else',
        Object.keys(mk).sort().join(',') === [P1, 5003].sort().join(',') &&
        Object.values(mk).every((m) => Object.keys(m).sort().join(',') === 'at,clear' && m.at > 0 && m.clear.length === 0));
    // A Windows checkout has server.js with CRLF; the route is cut at LF.
    const LF = SRC.split('\r').join('');
    const a = LF.indexOf("  if ((route === '/api/roster' || route === '/dev/api/roster') && req.method === 'POST') {");
    const b = a < 0 ? -1 : LF.indexOf('\n  }\n', a);
    yes('server.js has the /api/roster route', a >= 0 && b > a);
    const ROUTE = new Function('route', 'o_body', 'ROSTER', 'fs',
      'const req = { method: "POST" }, res = {}, cfg = { botKey: "k" };\n' +
      'function body() { return Promise.resolve(o_body); }\n' +
      // What lib/http.js bodyObject does (#4382): JSON, and an object.
      'async function bodyObject() { const v = JSON.parse(o_body); if (!v || typeof v !== "object" || Array.isArray(v)) throw new SyntaxError("the body is JSON, but not an object"); return v; }\n' +
      'function passBodyFailure() {}\n' +
      'function sameSecret(x, y) { return x === y; }\n' +
      'function jsonFile(p, d) { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch (e) { return d; } }\n' +
      'function putJson(p, v) { fs.writeFileSync(p, JSON.stringify(v)); return true; }\n' +
      'function sendJson(r, code, obj) { r.code = code; r.obj = obj; return r; }\n' +
      'return (async function () {\n' + LF.slice(a, b + 4) + '\n return null; })();');
    const RO = path.join(D, 'roster.json');
    const push = (srv, o) => ROUTE(srv === 'dev' ? '/dev/api/roster' : '/api/roster', JSON.stringify(Object.assign({ key: 'k', server: srv }, o)), RO, fs);
    const T = mk[P1] ? mk[P1].at : 0;
    let r = await push('main', { who: { [P1]: { name: 'Mine', at: T - 1000 }, [PY]: { name: 'Yours', at: T - 500 }, 5003: { name: 'Mine too' } },
      checked: [P1, PY, 5003], held: [P1, PY, 5003] });
    let st = J(RO);
    yes('a running server\'s book with their old rows does not put them back; everybody else\'s goes in',
        r.code === 200 && r.obj.merged === 1 && !st.who[P1] && !st.who[5003] && st.who[PY].name === 'Yours');
    yes('  a row with no time is not taken as new', !st.who[5003]);
    yes('  and they are not reported held or checked', st.servers.main.held.join(',') === String(PY) && st.servers.main.checked.join(',') === String(PY));
    yes('  and the marks stay', !!st.deleted[P1] && st.deleted[P1].clear.length === 0);
    await push('dev', { who: { [PY]: { name: 'Yours', at: T - 500 } }, checked: [PY], held: [PY] });
    st = J(RO);
    yes('a server whose book never had them clears its part, and the marks stay for the one that has',
        st.deleted[P1].clear.join(',') === 'dev' && st.deleted[5003].clear.join(',') === 'dev');
    await push('main', { who: { [PY]: { name: 'Yours', at: T - 500 } }, checked: [PY], held: [PY] });
    st = J(RO);
    yes('once every server has sent a book without them, the marks are gone', st.deleted === undefined && !st.who[P1]);
    r = await push('main', { who: { [P1]: { name: 'Mine', at: T - 1000 } } });
    yes('  after which the roster takes rows for that number again', r.obj.merged === 1 && J(RO).who[P1].name === 'Mine');

    site();
    runSite();
    const T2 = J(RO).deleted[P1].at;
    r = await push('main', { who: { [P1]: { name: 'New', at: T2 + 1 }, 5003: { name: 'Mine too', at: T2 - 1 } } });
    st = J(RO);
    yes('a row the server wrote after the deletion is a character played since, and goes in',
        r.obj.merged === 1 && st.who[P1].name === 'New' && !st.who[5003] && !st.deleted[P1] && !!st.deleted[5003]);
    r = await push('main', { who: { 5003: { name: 'Mine too', at: T2 - 1 } }, checked: [5003], held: [] });
    yes('  and an old row for another of their numbers is still refused',
        r.obj.merged === 0 && !J(RO).who[5003]);
    await push('main', { who: {}, checked: [], held: [5003] });
    yes('  while a server that still holds the character keeps the mark, with no row in its book',
        !!J(RO).deleted && !!J(RO).deleted[5003] && J(RO).deleted[5003].clear.indexOf('main') < 0);

    site();
    put(path.join(D, 'sessions.json'), '[{"session":');
    const linkedBefore = rd(path.join(D, 'linked.json'));
    const said2 = runSite();
    yes('a store that will not parse leaves the request waiting and changes nothing',
        fs.existsSync(path.join(D, 'deletion-requests.json')) && rd(path.join(D, 'linked.json')) === linkedBefore &&
        /sessions\.json will not parse/.test(said2) && /waits for the next start/.test(said2));
  }
} catch (e) {
  yes('the harness ran to the end: ' + (e && e.stack || e), false);
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}
console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
})();
