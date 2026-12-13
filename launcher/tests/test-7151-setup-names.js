'use strict';
// Check the names in first-run setup copy without starting setup or the launcher.
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', 'app', file), 'utf8');
const window = read('InstallWindow.cs');
const steps = read('InstallSteps.cs');
const place = read('InstallPlace.cs');
const names = new Map([...place.matchAll(/const string (SetupName|LauncherName) = "([^"\r\n]+)";/g)].map(m => [m[1], m[2]]));
const copy = source => source.replace(/\{(?:InstallPlace\.)?(SetupName|LauncherName)\}/g,
  (token, name) => names.get(name) ?? token);
const title = window.match(/const string Title_ = ([^;]+);/)?.[1];
let failed = 0;
function yes(name, ok) {
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name);
  if (!ok) failed++;
}
yes('the setup title and saved log use Thornswood Setup',
  title === 'InstallPlace.SetupName' && names.get('SetupName') === 'Thornswood Setup' && window.includes('Log(InstallLog.Header(InstallPlace.SetupName, '));
yes('the visible progress heading uses Thornswood Setup, not the split banner',
  copy(steps).includes('Say($"  Thornswood Setup");') && !steps.includes('Say("  THORNSWOOD");') && !steps.includes('Say("  Setup");'));
yes('the package and acceptance refusals call the installer Thornswood Setup',
  copy(steps).includes('Run Thornswood Setup again') && copy(steps).includes('Thornswood Setup found no note'));
yes('acceptance recovery tells you to reopen Thornswood Setup',
  copy(steps).includes('Close and reopen Thornswood Setup to answer them.'));
yes('install location recovery tells you to reopen Thornswood Setup',
  copy(steps).includes('Close and reopen Thornswood Setup to choose the install location again.'));
yes('the close and downgrade directions name the installed program Thornswood',
  names.get('LauncherName') === 'Thornswood' && copy(window).includes('press Close to open Thornswood.') &&
  copy(steps).includes('Open Thornswood and press Downgrade') &&
  copy(window).includes('Thornswood opens by itself when it is done.') &&
  copy(steps).includes('Next, in Thornswood:') && copy(steps).includes('Opening Thornswood now.'));
yes('the missing Steam copy direction names the program to reopen',
  copy(place).includes('then open Thornswood again.') && place.includes('then open {LauncherName} again.'));
process.exitCode = failed ? 1 : 0;
