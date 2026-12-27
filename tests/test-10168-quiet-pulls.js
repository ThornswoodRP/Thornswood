#!/usr/bin/env node
/*
  test-10168-quiet-pulls.js

      node tests\test-10168-quiet-pulls.js

  A pull request nobody moves drifts from main until it cannot merge, and
  nothing gave it to anybody (#10168). Once a day quiet-pulls.yml runs
  scripts\ops\Quiet-Pulls.js, which names the quiet ones on the pull request a
  Claude session is subscribed to.

  What is held here:
    1. the script as the workflow runs it, a process of its own, against a
       stand-in GitHub on a loopback port that writes down each call:
       - one with no change for two days is named with its thread, or its
         branch when its body has no thread link; a newer one is not; a draft,
         a held one and one on auto-merge are, and say so; every page is read;
       - one that waits for something open is left alone however old it is, and
         one whose wait ended is named the same day, once every part is closed,
         unless it changed since;
       - a Bot's and Dependabot's is named after seven days, not two;
       - the standing pull request and Djinn's are never named;
       - the engine fork's and the Bots' repository's are named with where
         they are;
       - all of it is one comment on the standing pull request, and none at
         all when nothing is quiet or it is a dry run;
       - no standing pull request, and anything GitHub refuses, is exit 1;
    2. how a "Waits for:" line is read;
    3. the wiring: the schedule, the token, main's script, no secret.

  Nothing reaches GitHub.
*/
'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const REPO = path.join(__dirname, '..');
const SCRIPT = path.join(REPO, 'scripts', 'ops', 'Quiet-Pulls.js');
const Q = require(SCRIPT);
let pass = 0, fail = 0;
function yes(what, ok, saw) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (saw === undefined ? '' : '  saw: ' + JSON.stringify(saw))); }
}
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8').split('\r\n').join('\n');

const HOME = 'ThornswoodRP/Thornswood', FORK = 'ThornswoodRP/skymp', BOTS = 'ThornswoodRP/TWHermesAgents';
const ago = days => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
const LINK = 'https://claude.ai/code/project/chan_01Ab?thread=cmsg_01Cd';
const pull = (number, days, more) => Object.assign({
  number, title: 'Work ' + number, draft: false, auto_merge: null, labels: [], body: '', updated_at: ago(days),
  user: { login: 'EvilPatrick06' }, head: { ref: 'claude/w' + number }
}, more);
const standing = pull(8249, 30, { title: 'Main approval waits', labels: [{ name: Q.STANDING }] });

// Runs the script against a stand-in GitHub: `pulls` by repository, `issues`
// by owner/repo#number, `refuse` a path it answers 500 to.
async function run(pulls, issues, more) {
  const { refuse, args } = Object.assign({ args: [] }, more);
  const calls = [], comments = [];
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const p = u.pathname.replace('/repos/', '');
    calls.push(req.method + ' ' + p + u.search);
    let sent = '';
    req.on('data', d => { sent += d; });
    req.on('end', () => {
      const say = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      if (req.headers.authorization !== 'Bearer t') { return say(401, { message: 'Bad credentials' }); }
      if (refuse && p === refuse) { return say(500, { message: 'Server Error' }); }
      let m = /^([^/]+\/[^/]+)\/pulls$/.exec(p);
      if (m) {
        const page = Number(u.searchParams.get('page'));
        return say(200, (pulls[m[1]] || []).slice((page - 1) * 100, page * 100));
      }
      m = /^([^/]+\/[^/]+)\/issues\/(\d+)\/comments$/.exec(p);
      if (m && req.method === 'POST') { comments.push({ on: m[1] + '#' + m[2], body: JSON.parse(sent).body }); return say(201, {}); }
      m = /^([^/]+\/[^/]+)\/issues\/(\d+)$/.exec(p);
      const i = m && (issues || {})[m[1] + '#' + m[2]];
      return i ? say(200, i) : say(404, { message: 'Not Found' });
    });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const env = Object.assign({}, process.env, { GITHUB_API_URL: 'http://127.0.0.1:' + srv.address().port, GITHUB_REPOSITORY: HOME, GH_TOKEN: 't' });
  delete env.NODE_OPTIONS;
  const got = await new Promise(done => {
    const p = spawn(process.execPath, [SCRIPT, ...args], { env });
    let out = '';
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { out += d; });
    p.on('close', code => done({ code, out: out.trim() }));
  });
  await new Promise(r => srv.close(r));
  const body = comments.length ? comments[0].body : '';
  return Object.assign(got, { calls, comments, body, names: n => new RegExp('^- (\\S*)#' + n + ' ', 'm').test(body), of: n => (body.split('\n').find(l => l.includes('#' + n + ' ')) || '') });
}

(async () => {
  let r = await run({ [HOME]: [standing, pull(1, 3, { body: 'x\n_Requested by_ [thread](' + LINK + ')' }), pull(2, 1.9), pull(3, 5, { draft: true }), pull(4, 5, { labels: [{ name: 'held' }], auto_merge: {} })] });
  yes('one comment, on the standing pull request, exit 0', r.code === 0 && r.comments.length === 1 && r.comments[0].on === HOME + '#8249', r);
  yes('  one quiet for two days is named, with its thread', r.of(1).includes('Work 1') && r.of(1).includes('nothing on it since') && r.of(1).includes('its thread is ' + LINK), r.body);
  yes('  one that moved since is not', !r.names(2));
  yes('  a draft is, and says so, with its branch when there is no thread', r.of(3).includes('(a draft)') && r.of(3).includes('its branch is `claude/w3`'), r.of(3));
  yes('  a held one on auto-merge is, and says so', r.of(4).includes('(held, on auto-merge)'), r.of(4));
  yes('  the standing pull request is not', !r.names(8249));
  yes('  and it says what is done with each', r.body.includes('Waits for: #<number>') && r.body.startsWith('For the threads behind the pull requests that went quiet, 3 today.'), r.body);

  const wait = body => ({ body });
  const open = { state: 'open', closed_at: null }, shut = days => ({ state: 'closed', closed_at: ago(days) });
  r = await run({ [HOME]: [standing,
    pull(1, 20, wait('Waits for: #100')), pull(2, 20, wait('Waits for: #100, ThornswoodRP/skymp#5')), pull(3, 1, wait('Waits for: ThornswoodRP/skymp#5')),
    pull(4, 1, wait('Waits for: #101')), pull(5, 20, wait('Waits for: Patrick')), pull(6, 3, wait('Waits for: #101'))] },
  { [HOME + '#100']: open, [HOME + '#101']: shut(8), [FORK + '#5']: shut(0.2) });
  yes('one that waits for something open is left alone, however old', !r.names(1), r.body);
  yes('  also while only one part of it is closed', !r.names(2));
  yes('  one whose wait ended is named that day, though it moved yesterday', r.of(3).includes('what it waited for (ThornswoodRP/skymp#5) is closed since'), r.body);
  yes('  one that changed after its wait ended is not, until it is quiet again', !r.names(4) && r.of(6).includes('nothing on it since'));
  yes('  a line that names nothing GitHub can answer for holds nothing back', r.names(5));

  const by = (ref, login) => ({ head: { ref }, user: { login } });
  r = await run({ [HOME]: [standing, pull(1, 6, by('sprocket/7259-x', 'thornswood-workers[bot]')), pull(2, 8, by('sprocket/7260-x', 'thornswood-workers[bot]')), pull(3, 6, by('dependabot/npm/x', 'dependabot[bot]')), pull(4, 50, by('my-work', 'WiccanDjinn')), pull(5, 3, by('codex/x', 'EvilPatrick06'))],
    [FORK]: [pull(6, 9)], [BOTS]: [pull(7, 9)] });
  yes('a Bot\'s is Bramble\'s for seven days, then named', !r.names(1) && r.names(2) && !r.names(3), r.body);
  yes('  Djinn\'s is never named, and Codex\'s is', !r.names(4) && r.names(5));
  yes('  the fork\'s and the Bots\' repository\'s say where they are', r.of(6).startsWith('- ' + FORK + '#6 ') && r.of(7).startsWith('- ' + BOTS + '#7 '), r.body);

  const many = [standing].concat(Array.from({ length: 130 }, (_, i) => pull(i + 1, i === 129 ? 4 : 0)));
  r = await run({ [HOME]: many });
  yes('every page is read', r.names(130) && r.comments.length === 1 && r.calls.some(c => c.endsWith('page=2')));

  r = await run({ [HOME]: [standing, pull(1, 1)] });
  yes('nothing quiet is no comment, exit 0', r.code === 0 && !r.comments.length && r.out.includes('no open pull request has gone quiet'), r.out);
  r = await run({ [HOME]: [standing, pull(1, 9)] }, {}, { args: ['-DryRun'] });
  yes('a dry run prints it and comments nowhere', r.code === 0 && !r.comments.length && r.out.includes('#1 Work 1'));
  r = await run({ [HOME]: [pull(1, 9)] });
  yes('no standing pull request to tell: exit 1, and says which were not handed over', r.code === 1 && !r.comments.length && r.out.startsWith('::error') && r.out.includes('#1 Work 1'), r.out);
  r = await run({ [HOME]: [standing, pull(1, 9)] }, {}, { refuse: FORK + '/pulls' });
  yes('a repository that cannot be read: exit 1, nobody told half of it', r.code === 1 && !r.comments.length && r.out.includes('HTTP 500 (Server Error)'), r.out);
  r = await run({ [HOME]: [standing, pull(1, 9, wait('Waits for: #404'))] });
  yes('a wait on something that is not there: exit 1, and names it', r.code === 1 && r.out.includes('/issues/404'), r.out);

  yes('a "Waits for:" line: several, each kind of reference, once each', JSON.stringify(Q.waitsFor('Refs #9\r\nWaits for: #1, ThornswoodRP/skymp#2 and https://github.com/ThornswoodRP/skymp/pull/3, #1\r\n- waits for: #4', HOME)) ===
    JSON.stringify([HOME + '#1', FORK + '#2', FORK + '#3', HOME + '#4']), Q.waitsFor('Waits for: #1', HOME));
  yes('  not the same words inside a sentence, and an empty body is nothing', !Q.waitsFor('This waits for: #1', HOME).length && !Q.waitsFor(null, HOME).length);

  yes('the label is the one Promote-Waits.ps1 looks for', read('scripts/release/Promote-Waits.ps1').includes("'" + Q.STANDING + "'"));
  const y = read('.github/workflows/quiet-pulls.yml').split('\n').filter(l => !/^\s*#/.test(l)).join('\n');
  yes('quiet-pulls.yml runs on a schedule and by hand, on main only', /\non:\n  schedule:\n    - cron: '40 14 \* \* \*'\n  workflow_dispatch:\npermissions:/.test(y) && y.includes("if: github.ref == 'refs/heads/main'"));
  yes('  its token comments on pull requests and reads, nothing else', y.includes('permissions:\n      contents: read\n      issues: read\n      pull-requests: write\n    steps:') && y.includes('\npermissions:\n  contents: read\njobs:'));
  yes('  no secret, no token kept by the checkout, main\'s script', !y.includes('secrets.') && y.includes('persist-credentials: false') && y.trimEnd().endsWith('run: node scripts/ops/Quiet-Pulls.js'));
  yes('the guide says how a pull request names what it waits for', read('docs/guide/how-work-moves.md').includes('`Waits for: #'));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
