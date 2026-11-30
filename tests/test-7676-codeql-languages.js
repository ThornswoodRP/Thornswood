/*
  test-7676-codeql-languages.js

      node .\tests\test-7676-codeql-languages.js

  #7676 (Patrick, 29 Nov 2026, answer A on q-codeql-changed-languages): a
  pull request's CodeQL reads only the languages whose files it changes, and
  a push to main reads all four. Drives scripts\dev\CodeQL-Languages.js over
  file lists of its own, as the workflow's languages job does, and checks the
  workflow hands its pick to the analyze job and starts none for an empty one.

  Read only. Nothing here reaches GitHub or the network.
*/
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'dev', 'CodeQL-Languages.js');
const { LANGUAGES, MOST_LISTED, pick } = require(SCRIPT);

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const run = (files, n) => pick(files, n === undefined ? files.length : n);

yes('a gamemode change reads JavaScript only', same(run(['game/gamemode/property.ts', 'docs/GAMEMODE.md']), ['javascript-typescript']));
yes('a launcher change reads C# only', same(run(['launcher/app/Play.cs', 'launcher/app/Thornswood.csproj']), ['csharp']));
yes('a bot change reads Python only', same(run(['bot/bot.py']), ['python']));
yes('a workflow change reads actions only', same(run(['.github/workflows/build.yml']), ['actions']));
yes('a composite action counts as actions', same(run(['.github/actions/lay-content/action.yml']), ['actions']));
yes('a site page in HTML counts as JavaScript', same(run(['site/public/index.html']), ['javascript-typescript']));
yes('a change of words alone starts no scan', same(run(['docs/guide/rules.md', 'game/data/cut-kept.json']), []));
yes('a deleted or renamed file counts by its old name too', same(run(['scripts/x.ps1', 'bot/old.py']), ['python']));
yes('several languages, in the order of the matrix', same(run(['bot/a.py', 'launcher/app/A.cs', 'site/lib/pages.js']), ['csharp', 'javascript-typescript', 'python']));
yes('Windows separators are read as GitHub\'s', same(run(['bot\\a.py']), ['python']));
yes('a change to the CodeQL workflow reads all four', same(run(['.github/workflows/codeql.yml']), LANGUAGES));
yes('a change to the picker reads all four', same(run(['scripts/dev/CodeQL-Languages.js']), LANGUAGES));
yes('more files than GitHub lists reads all four', same(run(['docs/a.md'], MOST_LISTED + 1), LANGUAGES));
yes('fewer names than the pull request changes reads all four', same(run(['docs/a.md'], 2), LANGUAGES));
yes('no count reads all four', same(pick(['docs/a.md'], NaN), LANGUAGES));

// The script as the workflow runs it.
const out = (args, input) => execFileSync(process.execPath, [SCRIPT].concat(args), { input: input || '', encoding: 'utf8' }).trim();
yes('--all prints the four for GITHUB_OUTPUT', out(['--all']) === 'list=' + JSON.stringify(LANGUAGES));
yes('--files prints the pick', out(['--files', '2'], 'bot/a.py\ndocs/b.md\n') === 'list=["python"]');
yes('--files with nothing of a language prints an empty list', out(['--files', '1'], 'docs/b.md\n') === 'list=[]');
yes('--files with no number reads all four', out(['--files'], 'docs/b.md\n') === 'list=' + JSON.stringify(LANGUAGES));

// The workflow.
const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'codeql.yml'), 'utf8').split(String.fromCharCode(13)).join('');
yes('the workflow has a languages job that runs the picker', /\n  languages:\n[\s\S]*?node scripts\/dev\/CodeQL-Languages\.js --files "\$CHANGED"/.test(wf));
yes('a push or a run by hand reads all four', /if \[ "\$EVENT" != "pull_request" \]; then\n\s+node scripts\/dev\/CodeQL-Languages\.js --all/.test(wf));
yes('the analyze job waits for the pick and takes its list', /\n  analyze:\n[\s\S]*?needs: languages\n[\s\S]*?language: \$\{\{ fromJSON\(needs\.languages\.outputs\.list\) \}\}/.test(wf));
yes('and starts no job for an empty pick', /needs\.languages\.outputs\.list != '\[\]'/.test(wf));
yes('the picker job reads with the run\'s own token, no secret', !/secrets\./.test(wf) && /GH_TOKEN: \$\{\{ github\.token \}\}/.test(wf));

console.log((fail ? 'FAIL' : 'PASS') + '  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
