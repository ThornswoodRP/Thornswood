'use strict';
// #4753: the setup window says any build of Skyrim installs.
//
// Its text ended "You need Steam running and Skyrim on build 1.6.1170". Setup
// installs on any build: a wrong build is a next step, not a failed install
// (InstallSteps.cs, the [next] line for Game 1.6.1170), and the launcher's
// Downgrade button gets 1.6.1170's files for Thornswood's own folder without
// writing the Steam copy (Downgrade.cs, #1218). So the first screen told most
// people, whose Skyrim is newer, that they did not qualify, and some may have
// downgraded their own Steam copy by hand. The join guide already says it
// right (site/data/site/join.md); this holds the window to the same.
//
//   node launcher/tests/test-4753-any-build-words.js
//
// Read only: it reads InstallWindow.cs, InstallSteps.cs, Downgrade.cs and
// join.md.
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '../..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let failed = 0;
function yes(name, ok, why) {
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (ok || !why ? '' : ' | ' + why));
  if (!ok) failed++;
}

// The window's opening text, as the person reads it: the string pieces of
// txtBody joined.
const win = read('launcher/app/InstallWindow.cs');
yes('the window detects and shows the Steam build', /Checks\.AddressLibraryFile\(skyrimPath, out string build\)/.test(win));
yes('an incompatible build is marked Downgrade later', /build == "1\.6\.1170" \? "" : " · Downgrade later"/.test(win));
yes('the choice needs a Steam copy, regardless of build', /InstallPlace\.CanInstall\(skyrimPath, true\)/.test(win));
yes('the choice describes how the own folder leaves Steam intact', /InstallPlace\.SayOwnGame/.test(win) && /Nothing is written into your Steam copy/.test(read('launcher/app/InstallPlace.cs')));
// What the window says has to stay true.
const steps = read('launcher/app/InstallSteps.cs');
yes('setup still installs on another build: a wrong build is a next step for the Downgrade button',
  steps.includes('Say(CheckWords(c.Key, Check.Later));') &&
  /case "Game 1\.6\.1170":[\s\S]*?: "  Skyrim is on another build than 1\.6\.1170, the one the server runs\. The launcher's Downgrade button fixes this\.";/.test(steps));
const down = read('launcher/app/Downgrade.cs');
yes('the Downgrade still gets 1.6.1170 for Thornswood\'s own folder and never writes the Steam copy',
  /Gets 1\.6\.1170, the build the server runs, for Thornswood's own game\s*\/\/\/ folder/.test(down) &&
  /The Steam copy of\s*\/\/\/ Skyrim is never written/.test(down));

// The join guide says the same, so the two never disagree.
const join = read('site/data/site/join.md').replace(/\s+/g, ' ');
yes('the join guide also says the Steam copy can stay on another build and Downgrade gets 1.6.1170',
  /Downgrade/.test(join) && /1\.6\.1170/.test(join) && !/must be on 1\.6\.1170/i.test(join));

console.log('');
console.log((failed ? 'FAIL' : 'PASS') + '  ' + (failed ? failed + ' check(s) failed' : 'every check passed'));
process.exitCode = failed ? 1 : 0;
