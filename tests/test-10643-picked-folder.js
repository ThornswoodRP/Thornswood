'use strict';
// test-10643-picked-folder.js
//
//     node tests/test-10643-picked-folder.js
//
// The install window's folder picker says "A folder called Thornswood is made
// inside whatever you pick." InstallPlace.RootFromPick took any path that
// ended in "Thornswood" as the Thornswood folder itself, so a picked folder
// named MyThornswood or OldThornswood got the install straight into it,
// beside whatever was already there (#10643). Only the picked folder's own
// name counts now.
//
// The real launcher/app/InstallPlace.cs is compiled with the build's compiler
// (tests/launcher-csc.js) beside a small driver that prints what each picked
// folder becomes. Path.Combine joins with / on Linux, and adds one even after
// a trailing \, which only Windows takes as a separator, so the answer is read
// with / turned back into \ and a doubled \ made single before it is compared.
//
// Read only. The build goes under out/harness/, which git ignores.
const fs = require('fs');
const path = require('path');
const lc = require('./launcher-csc');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

const CASES = [
  ['D:\\Thornswood', 'D:\\Thornswood'],
  ['D:\\Games\\Thornswood\\', 'D:\\Games\\Thornswood'],
  ['D:\\Games\\thornswood', 'D:\\Games\\thornswood'],
  ['D:\\Games', 'D:\\Games\\Thornswood'],
  ['D:\\Games\\MyThornswood', 'D:\\Games\\MyThornswood\\Thornswood'],
  ['E:\\OldThornswood\\', 'E:\\OldThornswood\\Thornswood'],
  ['E:\\NotThornswood', 'E:\\NotThornswood\\Thornswood'],
  ['E:\\Thornswood\\Games', 'E:\\Thornswood\\Games\\Thornswood'],
];

if (!lc.dotnet) {
  console.log('SKIP  no .NET SDK here to compile launcher/app/InstallPlace.cs');
  console.log('');
  console.log('0 passed, 0 failed, 1 skipped');
} else {
  const driver = [
    'using System;',
    'public static class PickDriver {',
    '    public static void Main(string[] args) {',
    '        foreach (string a in args) Console.WriteLine(Thornswood.InstallPlace.RootFromPick(a));',
    '    }',
    '}',
  ].join('\n');
  let lines = null;
  try {
    const dll = lc.build({ sources: [driver], files: [path.join(ROOT, 'launcher', 'app', 'InstallPlace.cs')], exe: true, main: 'PickDriver' });
    const r = lc.run(dll, CASES.map(c => c[0]));
    lines = String(r.stdout || '').split(/\r?\n/).filter(l => l.length);
    yes('the driver runs (exit ' + r.status + ')', r.status === 0 && lines.length === CASES.length);
  } catch (e) {
    yes('InstallPlace.cs and the driver compile: ' + String(e.message || e).split('\n')[0], false);
  }
  if (lines) {
    CASES.forEach((c, i) => {
      const got = (lines[i] || '').split('/').join('\\').split('\\\\').join('\\');
      yes('picking ' + c[0] + ' installs in ' + c[1] + (got === c[1] ? '' : ' (got ' + got + ')'), got === c[1]);
    });
  }
  done();
}
