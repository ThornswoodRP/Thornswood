// test-4267-tester-tools-refused.js
//
//     node game/tests/test-4267-tester-tools-refused.js
//
// #4267. /give, /spawn (keep too), /tp, /goto and /where are tester tools.
// Until 28 Nov 2026 everybody the door let in counted as a playtester, so an
// ordinary account could /give gold 100000 or /tp into a locked house. Since
// then isPlaytester is staff and the written thornswoodPlaytesters list, and
// each handler refuses anybody else. What was still missing: a refusal went
// to the person and the console only, so nothing staff read showed that
// somebody let in to play had tried a tester tool.
//
//   T  isPlaytester: somebody the door lets in to play is no tester, whatever
//      role the door gives them; staff and the named list are
//   R  each tool, typed by somebody on neither list, is refused in the
//      handler, answered once, and written to the staff log (moderation.log,
//      through the staff block's record) with the tool and the profile
//   P  the row says whether the line had proved whose it was
//   S  staff and a named tester are not refused and leave no refusal row
//   N  with no staff block loaded the refusal still stands and says so
//
// Runs the real functions and handler branches out of the built
// game/gamemode.js, with stand-ins around them; writes nothing.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const src = fs.readFileSync(process.env.GM || path.join(ROOT, 'game', 'gamemode.js'), 'utf8').split('\r').join('');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// A two-space function out of the teleport block, whole.
function fn(head) {
  const a = src.indexOf('  function ' + head + '(');
  if (a < 0) { return ''; }
  const b = src.indexOf('\n  }\n', a);
  return b < 0 ? '' : src.slice(a, b + 4);
}
// A handler branch: from its own line to the next branch at the same depth.
function branch(head) {
  const a = src.indexOf('    if (' + head + ') {');
  if (a < 0) { return ''; }
  const next = /\n    if \(word === /g;
  next.lastIndex = a + 10;
  const m = next.exec(src);
  return m ? src.slice(a, m.index) : '';
}

// ------------------------------------------------- T: who is a tester ---
const PLAY = 501, STAFF = 502, TESTER = 503, UNTRUSTED = 504;
const isPlaytesterSrc = fn('isPlaytester');
yes('T the gamemode has isPlaytester', !!isPlaytesterSrc);
const isPlaytester = new Function('passTrusts', 'isDev', 'rolelist', 'roleFromDoor',
  isPlaytesterSrc + '\nreturn isPlaytester;')(
  function (p) { return p !== UNTRUSTED; },
  function (p) { return p === STAFF; },
  function (name) { return name === 'thornswoodPlaytesters' ? [TESTER, UNTRUSTED] : []; },
  // The door lets every one of them in, with every role it has.
  function () { return true; });
yes('T somebody the door lets in to play is not a tester', isPlaytester(PLAY) === false);
yes('T staff are', isPlaytester(STAFF) === true);
yes('T somebody on the written tester list is', isPlaytester(TESTER) === true);
yes('T and the list is not enough without a pass the server trusts', isPlaytester(UNTRUSTED) === false);

// ------------------------------------------- R, P, S, N: the handlers ---
const refuseToolSrc = fn('refuseTool');
const BRANCHES = {
  '/where': branch("word === '/where'"),
  '/tp': branch("word === '/tp' || word === '/goto'"),
  '/give': branch("word === '/give' || word === '/spawn'")
};
yes('R the handler has a /where, a /tp and /goto, and a /give and /spawn branch',
    !!BRANCHES['/where'] && !!BRANCHES['/tp'] && !!BRANCHES['/give']);

const ME = 0x15;
function run(line, opts) {
  const word = line.split(' ')[0];
  const body = word === '/goto' ? BRANCHES['/tp'] : word === '/spawn' ? BRANCHES['/give'] : BRANCHES[word];
  const said = [], rows = [], logs = [];
  const staff = {
    record: function (did, by, byName, who, whoName, why, minutes, extra) {
      rows.push({ did: did, by: by, byName: byName, who: who, why: why, extra: extra || {} });
    },
    unproven: function (cmd) { return cmd.proven === true ? '' : 'not proved'; },
    nameOf: function () { return 'Brenna'; }
  };
  const g = opts.noStaff ? {} : { __thornswoodStaff: staff };
  const f = new Function('g', 'toProfile', 'log', 'actorOf', 'isPlaytester', 'rolelist', 'needCharacter',
    'cmd', 'word', 'parts', 'profileId', 'actorId', refuseToolSrc + '\n' + body);
  let threw = '';
  try {
    f(g,
      function (p, t) { said.push({ to: p, text: t }); },
      function () { logs.push(Array.prototype.join.call(arguments, ' ')); },
      function () { return ME; },
      isPlaytester,
      function () { return [TESTER]; },
      function () { return false; },
      { profileId: opts.pid, text: line, proven: opts.proven !== false },
      word, line.split(' '), opts.pid, ME);
  } catch (e) { threw = String(e); }
  return { said: said, rows: rows, logs: logs, threw: threw };
}

['/give gold 100000', '/spawn wolf 3 keep', '/tp hjerim', '/goto riften', '/where'].forEach(function (line) {
  const word = line.split(' ')[0];
  const r = run(line, { pid: PLAY });
  yes('R ' + line + ' from a play-only account is refused once, to them' + (r.threw ? ' (threw ' + r.threw + ')' : ''),
      !r.threw && r.said.length === 1 && r.said[0].to === PLAY && /not yours to run/.test(r.said[0].text));
  const row = r.rows[0];
  yes('R and it is a row in the staff log naming the tool and the profile (' + JSON.stringify(row || null) + ')',
      r.rows.length === 1 && row.did === 'refusedtool' && row.by === PLAY && row.who === PLAY &&
      row.extra.tool === word && row.byName === 'Brenna');
  yes('P and the row says the line was proved', !!row && row.extra.proven === true);
});

{
  const r = run('/give gold 100000', { pid: PLAY, proven: false });
  yes('P an unproved line is refused and its row says it was not proved (' + JSON.stringify(r.rows[0] || null) + ')',
      r.said.length === 1 && r.rows.length === 1 && r.rows[0].extra.proven === false && /not proved whose/.test(r.rows[0].why));
}

[[STAFF, 'staff'], [TESTER, 'a named tester']].forEach(function (who) {
  ['/give gold 5', '/spawn wolf keep', '/where'].forEach(function (line) {
    const r = run(line, { pid: who[0] });
    yes('S ' + line + ' from ' + who[1] + ' is not refused and leaves no refusal row',
        !r.threw && r.rows.length === 0 && r.said.every(function (s) { return !/not yours to run/.test(s.text); }));
  });
});

{
  const r = run('/give gold 100000', { pid: PLAY, noStaff: true });
  yes('N with no staff block the refusal still stands, and the console says the staff channel will not hear of it',
      r.said.length === 1 && /not yours to run/.test(r.said[0].text) &&
      r.logs.some(function (l) { return /staff log is not loaded/.test(l); }));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
