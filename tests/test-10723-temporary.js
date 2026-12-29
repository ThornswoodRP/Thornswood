// test-10723-temporary.js
//
//     node tests/test-10723-temporary.js
//
// A test, a log line or a one-time change put in for a while comes out with
// its issue.
//
// WHY THIS EXISTS. #10723. On 28 Dec 2026, 38 tests and logs for solved
// problems still ran in the game, the launcher and on the servers, and
// nothing said so. This runs scripts/dev/Check-Temporary.js over made up
// files, diffs and pull requests, over a small repository of its own, and
// over this tree, and holds that the pull request check, the merge queue and
// the nightly run it.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const { marksOf, finished, newLogs, judge, stale, pull, check } = require(path.join(root, 'scripts', 'dev', 'Check-Temporary.js'));
let passed = 0, failed = 0;
function yes(what, ok, saw) { console.log((ok ? 'PASS ' : 'FAIL ') + what + (ok || saw === undefined ? '' : ': ' + JSON.stringify(saw))); if (ok) passed++; else failed++; }

// ---------------------------------------------------------------- the marks
let got = marksOf('a\n  // TEMPORARY #12, #13: who hits whom\n  log(1);\n  // END TEMPORARY #12, #13\nb');
yes('a mark is read with its issues, its lines and what it is for',
  got.bad.length === 0 && got.marks.length === 1 && got.marks[0].issues.join() === '12,13' && got.marks[0].from === 2 && got.marks[0].to === 4 && got.marks[0].what === 'who hits whom', got);
for (const [name, text] of [['PowerShell and Python', '# TEMPORARY #5: the timer\nx\n# END TEMPORARY #5'], ['a block comment', '/*\n  TEMPORARY #5: the timer\n  END TEMPORARY #5\n*/'],
  ['a one line block', '/* TEMPORARY #5: the timer */\nx\n/* END TEMPORARY #5 */'], ['Windows line ends', '// TEMPORARY #5: the timer\r\nx\r\n// END TEMPORARY #5\r\n'],
  ['the engine fork', '// TEMPORARY Thornswood #5: the timer\nx\n// END TEMPORARY Thornswood #5'], ['a one-time change', '// ONE-TIME #5: moves the gold\nx\n// END ONE-TIME #5']]) {
  got = marksOf(text);
  yes('  in ' + name, got.bad.length === 0 && got.marks.length === 1 && got.marks[0].issues[0] === 5 && got.marks[0].to > 0, got);
}
got = marksOf('// TEMPORARY #1: outer one\n// TEMPORARY #2: inner one\n// END TEMPORARY #2\n// END TEMPORARY #1');
yes('one mark inside another', got.bad.length === 0 && got.marks[0].to === 4 && got.marks[1].to === 3, got);
yes('a mark with no issue, no reason or no end is refused',
  marksOf('// TEMPORARY: the timer\n// END TEMPORARY').bad.length === 1 && marksOf('// TEMPORARY #5:\n// END TEMPORARY #5').bad.length === 1 && marksOf('// TEMPORARY #5: the timer\n').bad.length === 1);
yes('an end with no start, or of another issue, is refused', marksOf('// END TEMPORARY #5').bad.length === 1 && marksOf('// TEMPORARY #5: the timer\n// END TEMPORARY #6').bad.length === 2);
yes('words that only say temporary are no mark', marksOf('// This is TEMPORARY #5: no\nconst a = "TEMPORARY #5: x"; // a temporary file').marks.length === 0);

// ------------------------------------------------------- what a body finishes
const done = (b) => [...finished(b)].sort((a, b) => a - b).join();
yes('a body finishes an issue by closing it or by its test task', done('Closes #1\nFixes: #2 and resolves #3\nTest task for #4: The door\nNo test task for #5: nobody would notice this fix.') === '1,2,3,4,5');
yes('  and the engine fork names Thornswood', done('Closes Thornswood #8\nNo test task for Thornswood #9: nobody') === '8,9');
yes('Refs, More to come and a comment finish nothing', done('Refs #1\nMore to come on #1: the rest\n<!-- Closes #2 -->\n```\nCloses #3\n```') === '');

// ------------------------------------------------------------- new log lines
const diff = (file, lines, at) => `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -1,0 +${at || 10},9 @@\n${lines.join('\n')}\n`;
const FRONT = 'game/plugins/thornswood-front.js';
const count = (file, lines, marks) => newLogs(diff(file, lines), marks || []).length;
yes('a new log line is seen in each part', count(FRONT, ["+  say('x');"]) === 1 && count(FRONT, ["+  log('x');"]) === 1 && count('game/gamemode/needs.ts', ["+  nlog(1); console.log('x');"]) === 1 &&
  count('launcher/app/Shell.cs', ['+  Swallow.Say("a", "b");']) === 1 && count('bot/bot.py', ['+    print("x")']) === 1 && count('skymp5-server/cpp/a.cpp', ['+  spdlog::info("x");']) === 1);
yes('a script that prints to whoever runs it, a harness and a comment are not', count('scripts/ops/a.js', ["+console.log('x')"]) === 0 && count('game/tests/test-a.js', ["+console.log('x')"]) === 0 && count(FRONT, ["+  // log('x')"]) === 0);
yes('a line that says something failed is not', count(FRONT, ["+  } catch (e) { log('x', e); }"]) === 0 && count(FRONT, ['+  } catch (e) {', "+    log('x', e);"]) === 0 && count(FRONT, ['+  } catch (e) {', '+    a();', "+    log('x', e);"]) === 1);
yes('one that only moved or changed its words is not', count(FRONT, ["-  log('x');", "+  log('y');"]) === 0 && count(FRONT, ["-  log('x');", "+  log('y');", "+  log('z');"]) === 2);
yes('one inside a TEMPORARY mark is not, and one after it is', count(FRONT, ["+  log('x');"], [{ kind: 'TEMPORARY', file: FRONT, from: 9, to: 11 }]) === 0 &&
  count(FRONT, ["+  log('x');"], [{ kind: 'TEMPORARY', file: FRONT, from: 7, to: 9 }]) === 1 && count(FRONT, ["+  log('x');"], [{ kind: 'ONE-TIME', file: FRONT, from: 9, to: 11 }]) === 1);

// ------------------------------------------------------------- pull requests
const mark = { kind: 'TEMPORARY', issues: [12, 13], file: FRONT, from: 9, to: 11, what: 'who hits whom' };
const added = diff(FRONT, ["+  log('x');"], 40);
const refused = judge('Closes #12', [mark], '', true);
yes('a pull request that finishes the issue with its test still in is refused, by file and line', refused.length === 1 && refused[0].file === FRONT && refused[0].line === 9 && /finishes #12/.test(refused[0].why), refused);
yes('  by its test task too', judge('Test task for #13: The hit', [mark], '', true).length === 1);
yes('one with more to come is not, nor one that finishes another issue', judge('Refs #12\nMore to come on #12: the fix\nCloses #99', [mark], '', true).length === 0);
yes('a one-time change stays until Main has run it', judge('Closes #12', [Object.assign({}, mark, { kind: 'ONE-TIME' })], '', true).length === 0);
yes('a new log line with no reason is refused, and with one it is not', judge('Refs #1', [], added, true).length === 1 && judge('New log lines: the box reads them to count crashes', [], added, true).length === 0);
yes('  and a reason of one word is none, nor one left in a comment', judge('New log lines: yes', [], added, true).length === 1 && judge('<!-- New log lines: the box reads them -->', [], added, true).length === 1);
yes('a pull request from before the rule is not asked', judge('Refs #1', [], added, false).length === 0);

(async () => {
  const api = async (p) => {
    if (p === '/repos/o/r/pulls/7') return { number: 7, body: 'Closes #12' };
    if (p === '/repos/o/r/pulls?state=open&head=o%3Apin%2Fnext') return [{ number: 7, body: 'b' }];
    if (p === '/repos/o/r/issues/12') return { state: 'closed' };
    if (p === '/repos/o/r/issues/13') return { state: 'open' };
    if (p === '/repos/o/r/issues/14') return null;
    throw new Error('asked for ' + p);
  };
  const env = (more) => Object.assign({ REPO: 'o/r', ISSUES_REPO: 'o/r' }, more);
  yes('the pull request is found by its number, by the queue and by its branch', (await pull(api, env({ PR_NUMBER: '7' }))).number === 7 &&
    (await pull(api, env({ QUEUE_REF: 'refs/heads/gh-readonly-queue/main/pr-7-' + 'a'.repeat(40) }))).number === 7 && (await pull(api, env({ HEAD_REF: 'pin/next' }))).number === 7);
  let threw = '';
  try { await pull(api, env({ QUEUE_REF: 'main' })); } catch (e) { threw = e.message; }
  yes('a queue branch that names none stops it', /names no pull request/.test(threw));

  let old = await stale(api, 'o/r', [mark, Object.assign({}, mark, { issues: [13] }), Object.assign({}, mark, { issues: [14] }), Object.assign({}, mark, { kind: 'ONE-TIME', issues: [12] })]);
  yes('the nightly names a mark whose issue is closed or gone, of both kinds, and no other', old.length === 3 && /#12 is closed/.test(old[0].why) && /#14 is no longer/.test(old[1].why) && /one-time change/.test(old[2].why), old);

  // The whole script over a repository of its own.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'temporary-'));
  try {
    const git = (...a) => { const r = spawnSync('git', ['-C', tmp, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' }); if (r.status !== 0) throw new Error(r.stderr); };
    const write = (f, t) => { fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true }); fs.writeFileSync(path.join(tmp, f), t); };
    const run = async (args, e) => { const said = []; const code = await check(['--tree', tmp, ...args], env(e), api, (l) => said.push(l)); return { code, said: said.join('\n') }; };
    git('init', '-q');
    write(FRONT, '// TEMPORARY #12: the timer\nlog(1);\n// END TEMPORARY #12\n');
    git('add', '.'); git('commit', '-qm', 'one', '--no-verify');
    write(FRONT, "// TEMPORARY #12: the timer\nlog(1);\nlog(2);\n// END TEMPORARY #12\nlog('stays');\n");
    git('add', '.'); git('commit', '-qm', 'two', '--no-verify');
    let r = await run([]);
    yes('with nothing after it, well formed marks pass', r.code === 0 && /1 files read, 1 temporary marks, 0 problems/.test(r.said), r);
    r = await run(['--pr'], { PR_NUMBER: '7' });
    yes('--pr refuses the solved test and the one new line outside it', r.code === 1 && /2 problems/.test(r.said) && /finishes #12/.test(r.said) && /line=5::.*a new log line: log\('stays'\)/.test(r.said), r);
    r = await run(['--pr', '--from', '8'], { PR_NUMBER: '7' });
    yes('--from leaves the log lines of an older one alone, not its marks', r.code === 1 && /1 problems/.test(r.said) && /finishes #12/.test(r.said), r);
    r = await run(['--nightly']);
    yes('--nightly refuses it, its issue is closed', r.code === 1 && /#12 is closed/.test(r.said), r);
    write(FRONT, '// TEMPORARY #12, #13: the timer\nlog(1);\n// END TEMPORARY #12, #13\n// ONE-TIME #14: moves the gold\n// END ONE-TIME #14\n');
    r = await run(['--marked', '14,13,1']);
    yes('--marked names the issues a TEMPORARY mark still names, and no other (#11127)', r.code === 0 && r.said === '#13', r);
    fs.rmSync(path.join(tmp, 'game'), { recursive: true });
    threw = '';
    try { await run([]); } catch (e) { threw = e.message; }
    yes('a tree with nothing checked out stops it, it never passes on nothing', /no file to read/.test(threw), threw);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }

  // This tree, and who runs it.
  const said = [];
  const code = await check(['--tree', root], {}, api, (l) => said.push(l));
  yes("this tree's own marks are well formed", code === 0, said);
  const text = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
  const body = text('.github/workflows/pr-body.yml');
  yes('the required job "Release note" runs it, on the pull request and in the queue, with the commit it goes on',
    /release-note:\n {4}name: Release note\n[\s\S]*fetch-depth: 2\n[\s\S]*QUEUE_REF: [^\n]*merge_group\.head_ref[^\n]*\n[^\n]*\n {8}run: node scripts\/dev\/Check-Temporary\.js --pr --from \d+\n/.test(body) && /merge_group:/.test(body));
  const missing = ['/game/plugins/', '/game/gamemode/', '/game/ui/', '/launcher/app/', '/voice/', '/bot/', '/site/', '/scripts/', '/deploy/', '/installer/', '/tools/'].filter((d) => !body.includes('            ' + d + '\n'));
  yes('  and checks out what runs on a PC and on the servers', missing.length === 0, missing);
  const night = text('.github/workflows/nightly.yml');
  yes('the nightly runs it over this repository and the engine', /Check-Temporary\.js --nightly\n/.test(night) && /Check-Temporary\.js --nightly --tree engine\/skymp\n/.test(night));
  yes('the rule it names is in the guide', /^## Temporary tests and logs$/m.test(text('docs/guide/rules.md')));

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})();
