'use strict';
/*
  test-5278-no-prototypes.js

      node tests/test-5278-no-prototypes.js

  #5278. Avalonia was chosen on 26 Oct 2026, but the launcher stack study
  kept its fourteen prototypes, 39 files with their lockfiles, and
  .github/dependabot.yml watched the Electron one, whose security update
  then failed every run (security_update_not_possible for minimatch). The
  prototypes left the tree; git keeps them at the commit the study names.

    A  git tracks nothing under docs/ that a package manager reads (a
       package.json, a lockfile, a Cargo.toml, a go.mod, a pubspec.yaml, a
       CMakeLists.txt or a project file), and nothing under the study's old
       folder;
    B  dependabot.yml watches nothing under docs/;
    C  the study is one page that names the commit that still has the
       prototypes, and every page that pointed at the old folder points at
       it;
    D  the check sees the old state.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

const MANIFEST = /(^|\/)(package\.json|package-lock\.json|Cargo\.(toml|lock)|go\.(mod|sum)|pubspec\.yaml|[^/]+\.csproj|CMakeLists\.txt)$/;
const manifests = (files) => files.filter((f) => /^docs\//.test(f) && MANIFEST.test(f));

// ---- A: nothing a package manager reads under docs/ -------------------------
const tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n').filter(Boolean);
const left = manifests(tracked);
yes('A  git tracks no package manifest or lockfile under docs/ (' + tracked.length + ' files read)', tracked.length > 100 && left.length === 0, left.join(', '));
const study = tracked.filter((f) => f.startsWith('docs/studies/launcher-stack/'));
yes('A  and nothing under docs/studies/launcher-stack/', study.length === 0, study.slice(0, 5).join(', '));

// ---- B: dependabot ----------------------------------------------------------
const dep = read('.github/dependabot.yml');
const watched = [...dep.matchAll(/^\s+directory: (\S+)/gm)].map((m) => m[1]).concat(
  [...dep.matchAll(/^\s+directories:\n((?:\s+- \S+\n)+)/gm)].flatMap((m) => m[1].trim().split('\n').map((l) => l.trim().slice(2))));
yes('B  dependabot.yml names its directories (' + watched.join(', ') + ')', watched.length >= 3);
yes('B  and none is under docs/', !watched.some((d) => /^\/?docs\//.test(d)));
yes('B  and no npm entry is left', !/package-ecosystem: npm/.test(dep));

// ---- C: the study -----------------------------------------------------------
const page = fs.existsSync(path.join(ROOT, 'docs/studies/launcher-stack.md')) ? read('docs/studies/launcher-stack.md') : '';
const at = (/`git show ([0-9a-f]{8,40}):docs\/studies\/launcher-stack\/prototypes\/README\.md`/.exec(page) || [])[1];
yes('C  the study page names the commit that has the prototypes (' + at + ')', !!at);
yes('C  and links no file that left the tree', !!page && !/\]\((?:prototypes\/|Measure-Prototypes)/.test(page));
const pointers = ['docs/README.md', 'docs/guide/settled-design.md', 'launcher/app/Thornswood.csproj', 'launcher/app/Velo.cs', 'scripts/release/Build-Launcher.ps1'];
const stale = pointers.filter((f) => !/studies[\\/]launcher-stack\.md/.test(read(f)));
yes('C  every page that pointed at the old folder points at the page', stale.length === 0, stale.join(', '));

// ---- D: the old state -------------------------------------------------------
yes('D  the check sees the old prototypes', manifests(['docs/studies/launcher-stack/prototypes/electron/package.json', 'docs/studies/launcher-stack/prototypes/tauri/Cargo.lock']).length === 2);
yes('D  and the old entry', /^\s+directory: \/docs\//m.test('  - package-ecosystem: npm\n    directory: /docs/studies/launcher-stack/prototypes/electron\n'));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
