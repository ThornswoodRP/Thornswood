// test-4818-dev-build-close.js
//
//     node launcher/tests/test-4818-dev-build-close.js
//
// Issue #4818. DevBuild.Remove closed every running Thornswood.exe whose path
// started with DevBuild.Root, <Root>-DevBuild, with no folder separator after
// it, so a launcher in a sibling folder such as <Root>-DevBuild2 matched and
// was killed. Nothing had called Remove since #5608 made the dev build a
// channel of the one install: an old dev copy removes itself from its own
// Settings (RemoveSelf), which deletes only its own Paths.Root. So the method
// was taken away rather than fenced, and this holds the launcher to it:
//   1. DevBuild has no Remove, and closes no process;
//   2. any launcher file that looks for running Thornswood launchers decides
//      which are inside a folder with PathFence.Inside, never a bare prefix;
//   3. RemoveSelf still removes only the copy's own folder, written as cmd
//      reads it back (CmdFile.Literal, #6324);
//   4. ARCHITECTURE.md no longer says Remove takes the old copy.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const REPO = path.join(__dirname, '..', '..');
const APP = path.join(REPO, 'launcher', 'app');
const CR = String.fromCharCode(13);
const read = (f) => fs.readFileSync(f, 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const dev = read(path.join(APP, 'DevBuild.cs'));

// ---- 1. no closer left in DevBuild ------------------------------------------
yes('1. DevBuild has no Remove (nothing called it since #5608)', !/public static string Remove\(\)/.test(dev));
yes('1. DevBuild closes no process', !/\.Kill\(/.test(dev) && !/GetProcessesByName\(/.test(dev));

// ---- 2. the rule for every launcher file that looks for launchers ------------
const lookers = fs.readdirSync(APP).filter((f) => f.endsWith('.cs')).sort()
  .filter((f) => /GetProcessesByName\("Thornswood"\)/.test(read(path.join(APP, f))));
const bare = lookers.filter((f) => !/PathFence\.Inside\(/.test(read(path.join(APP, f))));
yes('2. a launcher file that looks for running launchers by path fences it with PathFence.Inside' +
    (bare.length ? ' (not: ' + bare.join(', ') + ')' : ' (' + lookers.length + ' look)'), bare.length === 0);

// ---- 3. RemoveSelf -------------------------------------------------------------
const at = dev.indexOf('public static string RemoveSelf()');
const self = at >= 0 ? dev.slice(at, dev.indexOf('Process.Start(psi);', at)) : '';
yes('3. RemoveSelf is still there, and removes only its own folder (Paths.Root)',
    self.length > 0 && /string root = Paths\.Root;/.test(self) && /rmdir \/s \/q \\"" \+ CmdFile\.Literal\(root\) \+ "\\"/.test(self));

// ---- 4. the architecture page ----------------------------------------------------
const arch = read(path.join(APP, 'ARCHITECTURE.md'));
yes('4. ARCHITECTURE.md no longer says Remove takes the old copy', arch.indexOf('`RemoveSelf` and `Remove` take it') < 0 &&
    /`RemoveSelf`, from its own Settings, takes it/.test(arch));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
