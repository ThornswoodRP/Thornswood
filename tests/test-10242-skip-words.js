// test-10242-skip-words.js
//
// A pull request whose merge would tell GitHub to start no workflow is
// refused, on the pull request and in the merge queue.
//
// WHY THIS EXISTS. #10242. Pull request 10235's first commit held a skip
// instruction, the squash copied it into main's commit 97d3204f, and GitHub
// started no push run for it: no Dev release, and nothing red. This runs
// scripts/dev/Skip-Words.js over that merge's own message and over a made up
// pull request, and holds that the required job "Release note" runs it in
// both places.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const script = path.join(root, 'scripts', 'dev', 'Skip-Words.js');
const { WORDS, found, check } = require(script);
let passed = 0, failed = 0;
function yes(what, ok) { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (ok) passed++; else failed++; }

const REAL = 'The engine pin moves to fork commit fea6ecdc (Refs #10233, #10234) (#10235)\n\n'
  + '* Hold the engine pin for the horse and reconnect fixes [skip ci]\n\n'
  + '* The engine pin moves to fork commit fea6ecdc\n\nRefs #10233, #10234.';
const CLEAN = REAL.replace(' [skip ci]', '');

// GitHub, as far as this asks it: one pull request and its commits.
function world(title, messages) {
  const commits = messages.map((m, i) => ({ sha: String(i).padStart(40, 'a'), commit: { message: m } }));
  return async (p) => {
    const u = new URL('https://x' + p);
    if (u.pathname === '/repos/o/r/pulls') return u.searchParams.get('head') === 'o:pin/next' ? [{ number: 7 }] : [];
    if (u.pathname === '/repos/o/r/pulls/7') return { number: 7, title };
    if (u.pathname === '/repos/o/r/pulls/7/commits') {
      const n = Number(u.searchParams.get('page')), per = Number(u.searchParams.get('per_page'));
      return commits.slice((n - 1) * per, n * per);
    }
    throw new Error('asked for ' + p);
  };
}
async function ask(api, env) {
  const said = [];
  try { return { code: await check(api, Object.assign({ REPO: 'o/r' }, env), (l) => said.push(l)), said: said.join('\n') }; }
  catch (e) { return { code: 'stopped', said: e.message }; }
}

(async () => {
  for (const w of ['[skip ci]', '[ci skip]', '[no ci]', '[skip actions]', '[actions skip]']) {
    yes(`${w} is found anywhere in a message, in any case`, WORDS.includes(w) && found('a\n\n* b ' + w.toUpperCase() + ' c') === w);
  }
  yes('a skip-checks line is found, with a space, without one and with a Windows line end',
    !!found('a\n\n\nskip-checks: true') && !!found('a\n\n\nskip-checks:true\r\n'));
  yes('words that only talk about it are not', !found('Skip the CI step when nothing changed') && !found('the skip-checks: true trailer') && !found(''));

  const none = async (p) => { throw new Error('asked GitHub for ' + p); };
  let r = await ask(none, { QUEUED: 'true', QUEUE_MESSAGE: REAL });
  yes("the merge queue refuses 10235's own message, and names the word", r.code === 1 && r.said.includes('[skip ci]'));
  r = await ask(none, { QUEUED: 'true', QUEUE_MESSAGE: CLEAN });
  yes('  and takes the same message without it', r.code === 0);
  r = await ask(none, { QUEUED: 'true', QUEUE_MESSAGE: '' });
  yes('  and stops when the event gives no message', r.code === 'stopped');

  r = await ask(world('Title', ['Hold the pin [skip ci]', 'The pin']), { PR_NUMBER: '7' });
  yes('a pull request whose first commit holds one is refused, and the commit is named', r.code === 1 && r.said.includes('commit aaaaaaaaa "Hold the pin'));
  r = await ask(world('Title [no ci]', ['The pin']), { PR_NUMBER: '7' });
  yes('one whose title holds one is refused', r.code === 1 && r.said.includes('title'));
  r = await ask(world('Title', ['The pin', 'More\n\nof it']), { PR_NUMBER: '7' });
  yes('one with neither passes', r.code === 0);
  const many = Array.from({ length: 130 }, (_, i) => 'commit ' + i);
  many[120] += ' [ci skip]';
  r = await ask(world('Title', many), { PR_NUMBER: '7' });
  yes('a commit past the first hundred is read too', r.code === 1);
  r = await ask(world('Title', ['x [skip ci]']), { HEAD_REF: 'pin/next' });
  yes("started by hand, it reads the branch's open pull request", r.code === 1);
  r = await ask(world('Title', ['x']), { HEAD_REF: 'other' });
  yes('  and stops when the branch heads none', r.code === 'stopped');

  const run = spawnSync(process.execPath, [script], { encoding: 'utf8', env: Object.assign({}, process.env, { REPO: 'o/r', GH_TOKEN: 'x', QUEUED: 'true', QUEUE_MESSAGE: REAL }) });
  yes('the program itself exits 1 on that message', run.status === 1);

  const wf = fs.readFileSync(path.join(root, '.github', 'workflows', 'pr-body.yml'), 'utf8').replace(/\r\n/g, '\n');
  const job = wf.slice(wf.indexOf('\njobs:'));
  const step = (/\n      - name: Check that the merge starts its workflows\n([\s\S]*?)(?=\n      - name: )/.exec(job) || [])[1] || '';
  yes('the job "Release note" runs it, on every event the workflow starts on', /\n    name: Release note\n/.test(job)
    && /run: node scripts\/dev\/Skip-Words\.js/.test(step) && !/\n        if:/.test(step) && /\n  merge_group:/.test(wf) && /\n  pull_request:/.test(wf));
  yes("  with the queue's own commit message, through the environment", step.includes('QUEUE_MESSAGE: ${{ github.event.merge_group.head_commit.message }}')
    && step.includes("QUEUED: ${{ github.event_name == 'merge_group' }}") && step.includes('PR_NUMBER: ${{ github.event.pull_request.number }}'));
  yes('  and has the script checked out', /sparse-checkout: \|[\s\S]*?\/scripts\/dev\/Skip-Words\.js\n/.test(job));

  console.log('');
  console.log(`${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})();
