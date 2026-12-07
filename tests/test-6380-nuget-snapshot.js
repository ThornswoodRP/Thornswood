/*
  test-6380-nuget-snapshot.js

      node .\tests\test-6380-nuget-snapshot.js

  #6380: main's NuGet packages go to the dependency graph from a workflow of
  ours that sends from main alone, not from GitHub's automatic submission,
  which ran on every branch. Drives scripts\dev\NuGet-Snapshot.js over
  made-up restore results, as .github\workflows\dependency-snapshot.yml runs
  it, and holds the workflow's shape: the job that restores holds a read
  only token, and only the job that sends, from main, may write.

  Nothing here reaches GitHub, NuGet or the network. The made-up files are in
  a temp folder, removed after.
*/
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'dev', 'NuGet-Snapshot.js');
const { CORRELATOR, purl, manifest, readList, snapshot, assetsPath } = require(SCRIPT);

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function throws(fn, words) {
  try { fn(); return false; } catch (e) { return e.snapshot === true && e.message.indexOf(words) >= 0; }
}

// A restore of a project that names Alpha itself, references another
// project, and runs on win-x64, so it has a second, runtime target.
function assets() {
  return {
    version: 3,
    targets: {
      'net10.0': {
        'Alpha/1.2.0': { type: 'package', dependencies: { Beta: '2.0.0', 'System.Pruned': '4.3.0' } },
        'Beta/2.0.1': { type: 'package' },
        'Gamma/3.0.0': { type: 'package', dependencies: { beta: '2.0.0' } },
        'Sibling/1.0.0': { type: 'project', dependencies: { Gamma: '3.0.0' } },
      },
      'net10.0/win-x64': {
        'Alpha/1.2.0': { type: 'package', dependencies: { Beta: '2.0.0', 'runtime.win-x64.Delta': '5.0.0' } },
        'Beta/2.0.1': { type: 'package' },
        'Gamma/3.0.0': { type: 'package', dependencies: { Beta: '2.0.0' } },
        'runtime.win-x64.Delta/5.0.0': { type: 'package' },
        'Sibling/1.0.0': { type: 'project' },
      },
    },
    libraries: {},
    project: {
      frameworks: {
        'net10.0': {
          dependencies: {
            alpha: { target: 'Package', version: '[1.2.0, )' },
            'Microsoft.NET.ILLink.Tasks': { target: 'Package', version: '[10.0.15, )', autoReferenced: true },
          },
          downloadDependencies: [
            { name: 'Microsoft.NETCore.App.Runtime.win-x64', version: '[10.0.15, 10.0.15]' },
            { name: 'Microsoft.AspNetCore.App.Ref', version: '[10.0.15]' },
          ],
        },
      },
    },
  };
}

const m = manifest('tools/Thing/Thing.csproj', assets());
const r = m.resolved;
const A = purl('Alpha', '1.2.0'), B = purl('Beta', '2.0.1'), G = purl('Gamma', '3.0.0'), D = purl('runtime.win-x64.Delta', '5.0.0');
const RT = purl('Microsoft.NETCore.App.Runtime.win-x64', '10.0.15'), REF = purl('Microsoft.AspNetCore.App.Ref', '10.0.15');

yes('a package url is pkg:nuget/Name@version', A === 'pkg:nuget/Alpha@1.2.0');
yes('the manifest is named by the project\'s path, and so is its file', m.name === 'tools/Thing/Thing.csproj' && same(m.file, { source_location: 'tools/Thing/Thing.csproj' }));
yes('every package of every target is in it, once', same(Object.keys(r), [A, REF, RT, B, G, D].sort()));
yes('each is at the version restore resolved, not the one asked for', !!r[B] && !r[purl('Beta', '2.0.0')]);
yes('a package the project names itself is direct, whatever its case', r[A].relationship === 'direct');
yes('a package only another package brings is indirect', r[B].relationship === 'indirect' && r[D].relationship === 'indirect');
yes('a package another project brings is indirect', r[G].relationship === 'indirect');
yes('a project reference is no package', !Object.keys(r).some((k) => /Sibling/.test(k)));
yes('the runtime and reference packs the SDK downloads are direct, at their one version', r[RT] && r[RT].relationship === 'direct' && r[REF] && r[REF].relationship === 'direct');
yes('a package\'s dependencies are the resolved packages, from every target', same(r[A].dependencies, [B, D].sort()));
yes('a dependency the SDK pruned is no package', !r[A].dependencies.some((d) => /Pruned/.test(d)) && !Object.keys(r).some((k) => /Pruned/.test(k)));
yes('a dependency named in another case is found', same(r[G].dependencies, [B]));
yes('a package with no dependencies lists none', same(r[B].dependencies, []));
yes('an auto-referenced package restore did not resolve adds nothing', !Object.keys(r).some((k) => /ILLink/.test(k)));
yes('the same restore gives the same manifest', same(manifest('tools/Thing/Thing.csproj', assets()), m));

// What it refuses rather than send a graph with a project's packages missing.
const bad = (change) => { const a = assets(); change(a); return a; };
yes('an assets file with no targets is refused', throws(() => manifest('p.csproj', bad((a) => { delete a.targets; })), 'not a restore'));
yes('an assets file with no project frameworks is refused', throws(() => manifest('p.csproj', bad((a) => { delete a.project; })), 'not a restore'));
yes('nothing at all is refused', throws(() => manifest('p.csproj', null), 'not a restore'));
yes('a download with a version range is refused', throws(() => manifest('p.csproj', bad((a) => { a.project.frameworks['net10.0'].downloadDependencies[0].version = '[10.0.15, 10.0.16]'; })), 'not one version'));
yes('a download with no version is refused', throws(() => manifest('p.csproj', bad((a) => { a.project.frameworks['net10.0'].downloadDependencies[0].version = ''; })), 'not one version'));
yes('a library that is not Name/Version is refused', throws(() => manifest('p.csproj', bad((a) => { a.targets['net10.0'].Alpha = { type: 'package' }; })), 'not Name/Version'));

// The list the workflow writes.
yes('the list is a project, a tab and its assets file a line', same(readList('a/A.csproj\t/r/a/obj/project.assets.json\r\n\nb\\B.csproj\t/r/out/obj/B/project.assets.json\n'),
  [{ project: 'a/A.csproj', assets: '/r/a/obj/project.assets.json' }, { project: 'b/B.csproj', assets: '/r/out/obj/B/project.assets.json' }]));
yes('an empty list is refused', throws(() => readList('\n\n'), 'no project'));
yes('a line with no assets file is refused', throws(() => readList('a/A.csproj\n'), 'not a project, a tab'));
yes('a line with nothing after the tab is refused', throws(() => readList('a/A.csproj\t\n'), 'not a project, a tab'));
yes('on Linux, MSBuild\'s backslashes are separators', assetsPath('/r/out\\obj\\launcher\\project.assets.json', 'linux') === '/r/out/obj/launcher/project.assets.json');
yes('on Windows, the path is left as it is', assetsPath('C:\\r\\obj\\project.assets.json', 'win32') === 'C:\\r\\obj\\project.assets.json');

// The snapshot as the API takes it.
const opts = { sha: 'a'.repeat(40), ref: 'refs/heads/main', run: 42, scanned: '2026-12-07T00:00:00.000Z' };
const s = snapshot([{ project: 'x/X.csproj' }, { project: 'y/Y.csproj' }], () => assets(), opts);
yes('the snapshot carries the commit, the ref and version 0', s.version === 0 && s.sha === opts.sha && s.ref === 'refs/heads/main');
yes('its job is the run, under one correlator for every run', same(s.job, { correlator: CORRELATOR, id: '42' }));
yes('its detector is this script', s.detector.name && s.detector.version && /NuGet-Snapshot\.js$/.test(s.detector.url));
yes('it has one manifest a project', same(Object.keys(s.manifests), ['x/X.csproj', 'y/Y.csproj']));
yes('a project listed twice is refused', throws(() => snapshot([{ project: 'x/X.csproj' }, { project: 'x/X.csproj' }], () => assets(), opts), 'listed twice'));

// The script as the workflow runs it.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'test-6380-'));
try {
  const file = path.join(tmp, 'project.assets.json');
  fs.writeFileSync(file, '\uFEFF' + JSON.stringify(assets()));
  const list = path.join(tmp, 'projects.tsv');
  fs.writeFileSync(list, 'tools/Thing/Thing.csproj\t' + file + '\n');
  const argv = (l, sha) => [SCRIPT, '--projects', l, '--sha', sha || opts.sha, '--ref', 'refs/heads/main', '--run', '7', '--scanned', opts.scanned];
  const out = JSON.parse(execFileSync(process.execPath, argv(list), { encoding: 'utf8' }));
  yes('it prints the snapshot, reading an assets file that starts with a byte order mark', same(out.manifests['tools/Thing/Thing.csproj'], m) && out.job.id === '7');

  const missing = path.join(tmp, 'missing.tsv');
  fs.writeFileSync(missing, 'tools/Gone/Gone.csproj\t' + path.join(tmp, 'nope', 'project.assets.json') + '\n');
  const gone = spawnSync(process.execPath, argv(missing), { encoding: 'utf8' });
  yes('a project whose assets file is not there fails, naming it, and prints no snapshot', gone.status === 1 && /tools\/Gone\/Gone\.csproj/.test(gone.stderr) && !gone.stdout);

  const broken = path.join(tmp, 'broken.json');
  fs.writeFileSync(broken, '{ not json');
  const brokenList = path.join(tmp, 'broken.tsv');
  fs.writeFileSync(brokenList, 'b/B.csproj\t' + broken + '\n');
  const unread = spawnSync(process.execPath, argv(brokenList), { encoding: 'utf8' });
  yes('an assets file that is not JSON fails, naming it', unread.status === 1 && /b\/B\.csproj/.test(unread.stderr));

  const short = spawnSync(process.execPath, argv(list, 'abc'), { encoding: 'utf8' });
  yes('a commit that is not a full id fails', short.status === 1 && /--sha/.test(short.stderr));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// The workflow.
const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'dependency-snapshot.yml'), 'utf8').split(String.fromCharCode(13)).join('');
const job = (name) => { const at = wf.indexOf('\n  ' + name + ':\n'); if (at < 0) { return ''; } const rest = wf.slice(at + 1); const next = rest.slice(1).search(/\n  [a-z]+:\n/); return next < 0 ? rest : rest.slice(0, next + 1); };
const build = job('build'), send = job('send');
yes('the workflow holds no permission at the top', /\npermissions: \{\}\n/.test(wf));
yes('it runs on a push to main and by hand, and on a pull request only for its own files', /\n  push:\n    branches: \[main\]\n/.test(wf) && /\n  workflow_dispatch:\n/.test(wf) &&
  /\n  pull_request:\n    paths:\n      - '\.github\/workflows\/dependency-snapshot\.yml'\n      - 'scripts\/dev\/NuGet-Snapshot\.js'\n  workflow_dispatch:/.test(wf));
yes('a push to main runs it for a project, props, targets or lock file change', ['**/*.csproj', '**/*.props', '**/*.targets', '**/packages.lock.json'].every((p) => wf.indexOf("      - '" + p + "'") >= 0));
yes('the restore job reads with a read only token', /\n    permissions:\n      contents: read\n/.test(build) && !/write/.test(build));
yes('it restores every project git tracks and asks MSBuild for its assets file', /git ls-files -z -- '\*\.csproj'/.test(build) && /dotnet restore "\$project"/.test(build) && /-getProperty:ProjectAssetsFile/.test(build));
yes('it builds the snapshot with the script', /node scripts\/dev\/NuGet-Snapshot\.js --projects "\$RUNNER_TEMP\/projects\.tsv"/.test(build));
yes('only the send job may write, and only contents', /\n    permissions:\n      contents: write\n/.test(send) && wf.split('\n').filter((l) => !/^\s*#/.test(l) && /: write/.test(l)).length === 1);
yes('it sends from main alone, never from a pull request', /if: github\.event_name != 'pull_request' && github\.ref == 'refs\/heads\/main'/.test(send) && /needs: build/.test(send));
yes('the send job checks out nothing and restores nothing', !/checkout|dotnet|setup-/.test(send));
yes('it sends to the dependency submission API with the run\'s token', /gh api -X POST "repos\/\$REPO\/dependency-graph\/snapshots" --input/.test(send) && /GH_TOKEN: \$\{\{ github\.token \}\}/.test(send));
yes('it holds no secret and runs only in this repository', !/secrets\./.test(wf) && /if: github\.repository_id == '1365246621'/.test(build));
yes('no credentials stay in the checkout', /persist-credentials: false/.test(build));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
