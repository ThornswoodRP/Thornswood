'use strict';
/*
  test-7498-wipe-lists.js

      node tests\test-7498-wipe-lists.js

  Issue #7498: scripts\ops\Wipe-Saves.ps1 set a server's world aside and
  left the site's lists of that server's characters (linked.json, one list
  per account per server, site\lib\characters.js) as they were, so after a
  wipe the launcher's menu offered every wiped character with its old play
  time and the door let each one into a world where it was gone. The wipe
  now leaves a request in the site's data\wipe-requests, and the site takes
  it (site\lib\wipes.js). This holds:

    C  characters.wipe: every account's list for that server is emptied,
       the numbers of its characters, retired ids and spare kept under the
       wipe's stamp and nothing else of them (no slot, no play time);
       the other server's list and the account's profiles are untouched; a
       character picked after the wipe stays; the same stamp twice changes
       nothing; the menu then shows no character and a new spare, the door
       lets in only that spare, the purse list (retiredIds) is empty, no
       wiped id is minted again, and picking one is refused on both servers
    S  the site's block, run against a stand-in data folder: a request is
       taken, written once and deleted, and the log names counts and never an
       id; two requests are taken oldest first; a file that is not a request
       is said once and left; a linked.json that cannot be written keeps the
       requests; no folder is nothing
    W  where it runs: server.js takes the requests before it listens, and the
       site takes them again as an ask comes in for either door
       (/api/allowed, /dev/api/allowed) or the menu (/api/play/characters),
       before any route is answered

  Nothing leaves this machine. The scratch folder goes at the end.
*/
const fs = require('fs');
const path = require('path');
const os = require('os');
const siteFiles = require('./site-files');
const chars = require('../site/lib/characters');

const REPO = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
const clone = (o) => JSON.parse(JSON.stringify(o));
const none = { slots: 3, pk: () => false, revived: () => false };

const ME = '111111111111111111', YOU = '222222222222222222';
const AT = Date.UTC(2026, 11, 13, 21, 0, 0);
const STAMP = '20261213-140000';
function world() {
  return {
    [ME]: { id: ME, profiles: [5001, 5002, 5003, 5009, 6001],
            chars: [{ id: 5001, slot: 1, played: AT - 1000, seconds: 7200 }, { id: 5002, slot: -1, played: AT - 5000, seconds: 60 }],
            spare: 5003, retired: [5009],
            dev: { chars: [{ id: 6001, slot: 1, played: AT - 1000, seconds: 300 }], spare: 6002, retired: [] } },
    [YOU]: { id: YOU, profiles: [7001],
             chars: [{ id: 7001, slot: 2, played: AT - 1, seconds: 100 }], spare: 7002, retired: [] }
  };
}

// ---- C: the pure step ---------------------------------------------------------
{
  const L = world();
  const n = chars.wipe(L, 'main', STAMP, AT);
  const me = L[ME], you = L[YOU];
  yes('C1 a wipe of main empties every account\'s main list: no characters, retired ids or spare (' + JSON.stringify(n) + ')',
      me.chars.length === 0 && me.retired.length === 0 && me.spare === 0 && you.chars.length === 0 && you.spare === 0 &&
      n.accounts === 2 && n.characters === 3);
  yes('C2 what went is kept under the wipe\'s stamp: the numbers, and the list as it was, slots and play time too (#8959) (' + JSON.stringify(me.wiped) + ')',
      JSON.stringify(me.wiped) === JSON.stringify([{ stamp: STAMP, at: AT, ids: [5001, 5002, 5009, 5003],
        chars: [{ id: 5001, slot: 1, played: AT - 1000, seconds: 7200 }, { id: 5002, slot: -1, played: AT - 5000, seconds: 60 }],
        retired: [5009], spare: 5003, deleting: [] }]));
  yes('C3 dev\'s list is not touched, and neither are the ids the account holds',
      JSON.stringify(me.dev.chars.map((c) => c.id)) === '[6001]' && me.dev.spare === 6002 && me.dev.wiped.length === 0 &&
      JSON.stringify(me.profiles) === '[5001,5002,5003,5009,6001]');
  const again = clone(L);
  const n2 = chars.wipe(again, 'main', STAMP, AT);
  yes('C4 the same request taken twice changes nothing the second time', n2.accounts === 0 && JSON.stringify(again) === JSON.stringify(L));

  const said = chars.settle(L, ME, 'main', Object.assign({}, none, { rand: (() => { const seq = [5001 - 1000, 5003 - 1000, 5009 - 1000, 6001 - 1000, 8000 - 1000]; let i = 0; return () => seq[Math.min(i++, seq.length - 1)]; })() }));
  const menu = chars.answer(L, ME, 'main', 3);
  yes('C5 the menu then shows no character and a new spare, never a wiped or held id (' + menu.spare + ')',
      menu.chars.length === 0 && menu.spare === 8000 && said.length === 0);
  yes('C6 the main door lets in only that spare, and dev\'s door still has dev\'s',
      JSON.stringify(chars.doorIds(L[ME], 'main')) === '[8000]' && JSON.stringify(chars.doorIds(L[ME], 'dev')) === '[6001,6002]');
  yes('C7 no retired id is left for the new world, so it pays the starting purse once more (#4670)',
      chars.retiredIds(L[ME], 'main').length === 0);
  yes('C8 picking a wiped character is refused on the server it was wiped from',
      /wipe/.test(String(chars.choose(L, ME, 'main', 5001, AT + 10))) && /wipe/.test(String(chars.choose(L, ME, 'main', 5003, AT + 10))) &&
      L[ME].chars.length === 0);
  yes('C9 and on the other server too', /wipe/.test(String(chars.choose(L, ME, 'dev', 5009, AT + 10))) && L[ME].dev.chars.length === 1);
  yes('C10 every wiped id stays taken, so none is minted for anybody again',
      [5001, 5002, 5003, 5009, 7001, 7002].every((id) => !(chars.mintId(L, () => id - 1000) === id)));
}
{
  // A character picked at the menu after the wipe is the new world's.
  const L = world();
  L[ME].chars.push({ id: 5004, slot: 2, played: AT + 500, seconds: 0 });
  chars.wipe(L, 'main', STAMP, AT);
  yes('C11 a character picked after the wipe stays on the list', JSON.stringify(L[ME].chars.map((c) => c.id)) === '[5004]');
}
{
  const L = world();
  const n = chars.wipe(L, 'dev', STAMP, AT);
  yes('C12 a wipe of dev empties dev\'s lists only (' + JSON.stringify(n) + ')',
      n.accounts === 1 && L[ME].dev.chars.length === 0 && L[ME].dev.spare === 0 && L[ME].chars.length === 2 && L[YOU].chars.length === 1 &&
      L[YOU].dev && L[YOU].dev.wiped.length === 0);
  const after = clone(L);
  chars.wipe(after, 'dev', '20261214-090000', AT + 86400000);
  yes('C13 a second wipe of the same server adds its own record beside the first',
      after[ME].dev.wiped.length === 1 && L[ME].dev.wiped.length === 1);
  const bad = { 'not an id': { chars: [{ id: 9, slot: 1 }] }, '333333333333333333': 'not a row' };
  chars.wipe(bad, 'main', STAMP, AT);
  yes('C14 a key that is not a Discord id, or a row that is not one, is left as it is',
      JSON.stringify(bad) === JSON.stringify({ 'not an id': { chars: [{ id: 9, slot: 1 }] }, '333333333333333333': 'not a row' }));
}

// ---- U: undoing a wipe (#8959) ---------------------------------------------------
const UNDO = '20261214-090000';
const UAT = AT + 86400000;
{
  const L = world();
  const was = clone(L);
  chars.wipe(L, 'main', STAMP, AT);
  // The fresh world: a new spare minted, and a character picked on it.
  L[ME].spare = 8000;
  L[ME].chars.push({ id: 8001, slot: 1, played: AT + 5000, seconds: 600 });
  const n = chars.unwipe(L, 'main', STAMP, UNDO, UAT);
  const me = L[ME], you = L[YOU];
  yes('U1 undoing the wipe puts every account\'s main list back as it was, slots and play time included (' + JSON.stringify(n) + ')',
      JSON.stringify(me.chars) === JSON.stringify(was[ME].chars) && JSON.stringify(me.retired) === '[5009]' && me.spare === 5003 &&
      JSON.stringify(you.chars) === JSON.stringify(was[YOU].chars) && you.spare === 7002 && n.accounts === 2 && n.characters === 3);
  yes('U2 what the fresh world made is kept under the undo\'s stamp, the way a wipe keeps it',
      me.wiped.length === 1 && me.wiped[0].stamp === UNDO && JSON.stringify(me.wiped[0].ids) === '[8001,8000]' &&
      JSON.stringify(me.wiped[0].chars) === JSON.stringify([{ id: 8001, slot: 1, played: AT + 5000, seconds: 600 }]));
  yes('U3 the undone wipe\'s record is gone, its ids being on the list again; the menu and the door see them',
      !me.wiped.some((w) => w.stamp === STAMP) && JSON.stringify(chars.answer(L, ME, 'main', 3).chars.map((c) => c.id)) === '[5001,5002]' &&
      chars.doorIds(me, 'main').indexOf(5001) >= 0);
  yes('U4 a fresh world\'s id is refused and never minted again',
      /wipe/.test(String(chars.choose(L, ME, 'main', 8001, UAT + 10))) && chars.mintId(L, () => 8001 - 1000) !== 8001);
  yes('U5 dev\'s list is not touched', JSON.stringify(me.dev.chars.map((c) => c.id)) === '[6001]' && me.dev.spare === 6002);
  const again = clone(L);
  const n2 = chars.unwipe(again, 'main', STAMP, UNDO, UAT);
  yes('U6 the same undo taken twice changes nothing the second time', n2.accounts === 0 && JSON.stringify(again) === JSON.stringify(L));
  const back = clone(L);
  const n3 = chars.unwipe(back, 'main', UNDO, '20261215-090000', UAT + 1000);
  yes('U7 an undo can itself be undone: the fresh world\'s list comes back',
      n3.accounts === 2 && JSON.stringify(back[ME].chars.map((c) => c.id)) === '[8001]' && back[ME].spare === 8000 &&
      JSON.stringify(back[YOU].chars) === '[]' && back[YOU].spare === 0);
}
{
  // A later wipe stands between: that list is left, and counted.
  const L = world();
  chars.wipe(L, 'main', STAMP, AT);
  L[ME].chars.push({ id: 8001, slot: 1, played: AT + 5000, seconds: 600 });
  chars.wipe(L, 'main', '20261213-200000', AT + 10000);
  const n = chars.unwipe(L, 'main', STAMP, UNDO, UAT);
  yes('U8 a list a later wipe took is not put back over it, and is counted (' + JSON.stringify(n) + ')',
      n.later === 1 && L[ME].wiped.some((w) => w.stamp === STAMP) && L[ME].chars.length === 0);
}
{
  // A wipe from before #8959 kept only the numbers.
  const L = world();
  chars.wipe(L, 'main', STAMP, AT);
  for (const k of [ME, YOU]) for (const w of L[k].wiped) { delete w.chars; delete w.retired; delete w.spare; delete w.deleting; }
  const n = chars.unwipe(L, 'main', STAMP, UNDO, UAT);
  yes('U9 a wipe that kept no list is left as it was and counted, never guessed (' + JSON.stringify(n) + ')',
      n.unkept === 2 && n.accounts === 0 && L[ME].chars.length === 0 && L[ME].wiped.some((w) => w.stamp === STAMP));
}

// ---- T: the kept list goes with the world copy, after 30 days (#8959) ------------
{
  const L = world();
  chars.wipe(L, 'main', STAMP, AT);
  chars.wipe(L, 'dev', '20261213-150000', AT + 3600000);
  yes('T1 within 30 days nothing is trimmed', chars.forgetWipeDetail(L, AT + chars.WIPE_KEEP_MS - 1) === 0 && Array.isArray(L[ME].wiped[0].chars));
  const n = chars.forgetWipeDetail(L, AT + chars.WIPE_KEEP_MS);
  yes('T2 at 30 days the main list kept goes, and only its stamp, time and ids stay (' + n + ')',
      n === 2 && JSON.stringify(L[ME].wiped[0]) === JSON.stringify({ stamp: STAMP, at: AT, ids: [5001, 5002, 5009, 5003] }) &&
      Array.isArray(L[ME].dev.wiped[0].chars));
  yes('T3 the ids stay taken after that', [5001, 5003, 5009].every((id) => chars.mintId(L, () => id - 1000) !== id));
  yes('T4 trimming again changes nothing', chars.forgetWipeDetail(L, AT + chars.WIPE_KEEP_MS) === 0);
}

// ---- S: the site's block ------------------------------------------------------
const SRC = siteFiles.source();
const cut = /\/\/ ==== thornswood wipe requests ====([\s\S]*?)\/\/ ==== end thornswood wipe requests ====/.exec(SRC);
yes('S0 the site has the wipe requests block between its markers', !!cut);
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-7498-'));
try {
  const D = path.join(scratch, 'data'), W = path.join(D, 'wipe-requests'), LINKED = path.join(D, 'linked.json');
  const put = (p, v) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof v === 'string' ? v : JSON.stringify(v)); };
  let writes = 0, refuse = false;
  const jsonFile = (p, fb) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return fb; } };
  const putJson = (p, o) => { if (refuse) return false; writes++; fs.writeFileSync(p, JSON.stringify(o, null, 2)); return true; };
  const take = () => {
    const logged = [];
    const fn = new Function('fs', 'path', 'console', 'DATA', 'LINKED', 'jsonFile', 'putJson', 'chars', cut[1] + '\nreturn takeWipeRequests;');
    const t = fn(fs, path, { log: (l) => logged.push(l), error: (l) => logged.push(l) }, D, LINKED, jsonFile, putJson, chars);
    return { t, logged };
  };
  if (cut) {
    fs.mkdirSync(D, { recursive: true });
    const run0 = take(); run0.t();
    yes('S1 with no requests folder nothing is read, written or said', writes === 0 && run0.logged.length === 0);

    put(LINKED, world());
    put(path.join(W, 'main-' + STAMP + '.json'), { server: 'main', stamp: STAMP, at: AT });
    put(path.join(W, 'dev-20261213-150000.json'), { server: 'dev', stamp: '20261213-150000', at: AT + 3600000 });
    put(path.join(W, 'main-' + STAMP + '.json.writing'), 'half');
    const run1 = take(); run1.t();
    const L = jsonFile(LINKED, {});
    yes('S2 both requests are taken in one write of linked.json', writes === 1 &&
        L[ME].chars.length === 0 && L[ME].dev.chars.length === 0 && L[YOU].chars.length === 0 &&
        L[ME].wiped[0].stamp === STAMP && L[ME].dev.wiped[0].stamp === '20261213-150000');
    yes('S3 and deleted, and a file still being written is not read',
        JSON.stringify(fs.readdirSync(W)) === JSON.stringify(['main-' + STAMP + '.json.writing']));
    const text = run1.logged.join('\n');
    yes('S4 the log says what each took, in counts (' + run1.logged.length + ' line(s))',
        /the main wipe of 20261213-140000 took 3 character\(s\) off 2 account\(s\)/.test(text) && /the dev wipe of 20261213-150000 took 1 character\(s\) off 1 account\(s\)/.test(text));
    yes('S5 and never a Discord id or a profile id', !/1111|2222|5001|6001|7001/.test(text));
    run1.t();
    yes('S6 asked again with nothing waiting, it writes nothing', writes === 1);

    put(path.join(W, 'main-20261213-160000.json'), { server: 'main', stamp: '20261213-160001', at: AT });
    put(path.join(W, 'nonsense.json'), '{');
    const before = fs.readFileSync(LINKED, 'utf8');
    const run2 = take(); run2.t(); run2.t();
    yes('S7 a file that is not a request (a name and stamp that differ, or no JSON) is left, and linked.json is not written',
        fs.existsSync(path.join(W, 'nonsense.json')) && fs.existsSync(path.join(W, 'main-20261213-160000.json')) &&
        writes === 1 && fs.readFileSync(LINKED, 'utf8') === before);
    yes('S8 each is said once however often the site asks (' + run2.logged.length + ' line(s))',
        run2.logged.length === 2 && run2.logged.every((l) => /is left as it is/.test(l)));

    fs.rmSync(W, { recursive: true, force: true });
    put(LINKED, world());
    put(path.join(W, 'main-' + STAMP + '.json'), { server: 'main', stamp: STAMP, at: AT });
    refuse = true;
    const run3 = take(); run3.t();
    yes('S9 a linked.json that is not written (one that will not read, #2180) keeps the request for the next ask',
        fs.existsSync(path.join(W, 'main-' + STAMP + '.json')) && /wait for the next ask/.test(run3.logged.join('\n')) &&
        jsonFile(LINKED, {})[ME].chars.length === 2);
    refuse = false;
    run3.t();
    yes('S10 and the next ask takes it', !fs.existsSync(path.join(W, 'main-' + STAMP + '.json')) && jsonFile(LINKED, {})[ME].chars.length === 0);

    // An undo request (#8959).
    put(path.join(W, 'main-' + UNDO + '.json'), { server: 'main', stamp: UNDO, at: UAT, undoes: STAMP });
    put(path.join(W, 'main-20261214-100000.json'), { server: 'main', stamp: '20261214-100000', at: UAT, undoes: '20261214-100000' });
    const run4 = take(); run4.t();
    const U = jsonFile(LINKED, {});
    yes('S11 an undo request puts each account\'s list back and is deleted',
        JSON.stringify(U[ME].chars.map((c) => c.id)) === '[5001,5002]' && U[ME].spare === 5003 && U[YOU].chars.length === 1 &&
        !fs.existsSync(path.join(W, 'main-' + UNDO + '.json')));
    yes('S12 the log says what it put back, in counts', /the main undo of the wipe of 20261213-140000 put back 3 character\(s\) on 2 account\(s\)/.test(run4.logged.join('\n')) &&
        !/1111|2222|5001/.test(run4.logged.join('\n')));
    yes('S13 one that undoes itself is not a request, and is left',
        fs.existsSync(path.join(W, 'main-20261214-100000.json')) && /main-20261214-100000\.json is not a wipe request/.test(run4.logged.join('\n')));

    // The 30 day trim, with no request waiting.
    fs.rmSync(W, { recursive: true, force: true });
    const old = world();
    chars.wipe(old, 'main', STAMP, Date.now() - chars.WIPE_KEEP_MS - 1000);
    put(LINKED, old);
    const w0 = writes;
    const run5 = take(); run5.t();
    yes('S14 with no request waiting, the lists kept past their 30 days are trimmed in one write',
        writes === w0 + 1 && !('chars' in jsonFile(LINKED, {})[ME].wiped[0]) && /2 wiped list\(s\) past their 30 days/.test(run5.logged.join('\n')));
    run5.t();
    yes('S15 and the trim is asked at most once an hour', writes === w0 + 1);
    const fresh = world();
    chars.wipe(fresh, 'main', STAMP, Date.now());
    put(LINKED, fresh);
    const w1 = writes;
    take().t();
    yes('S16 a list still within its 30 days is not written', writes === w1 && 'chars' in jsonFile(LINKED, {})[ME].wiped[0]);
  }
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}

// ---- W: where it runs ---------------------------------------------------------
const server = fs.readFileSync(path.join(REPO, 'site', 'server.js'), 'utf8').replace(/\r\n/g, '\n');
yes('W1 server.js takes the wipe requests before it listens, just before the deletion requests',
    /\n(?:\/\/[^\n]*\n)*takeWipeRequests\(\);\napplyDeletionRequests\(\);\n\nhttp\.createServer/.test(server));
const serve = fs.readFileSync(path.join(REPO, 'site', 'lib', 'serve.js'), 'utf8').replace(/\r\n/g, '\n');
const take = /\n  const foreign = crossSite\(req\);\n[\s\S]{0,900}?\n  \}\n\n(?:  [/ ][^\n]*\n)*  if \(route === '\/api\/allowed' \|\| route === '\/dev\/api\/allowed' \|\| route === '\/api\/play\/characters' \|\| route === '\/api\/live' \|\| route === '\/dev\/api\/live'\) takeWipeRequests\(\);\n/.test(serve);
yes('W2 the site takes them as an ask comes in for either door, the launcher\'s menu or a game server\'s live turn, below the cross-site question (#1367, #9567)', take);
const at = serve.indexOf('takeWipeRequests();');
yes('W3 and before any route is answered', at > 0 && ["if ((route === '/api/allowed' || devDoor)", "if (p === '/api/play/characters'"].every((r) => serve.indexOf(r) > at) &&
    serve.lastIndexOf('takeWipeRequests();') === at);
yes('W4 server list readers include owned gallery credit names and deletion authority',
    (serve.match(/chars\.(?:doorIds|answer|settle)\(/g) || []).length === 6);

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
