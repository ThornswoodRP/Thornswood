// The successful setup hands its folder over only when the reader closes it,
// and stays up until the launcher has its own window on screen (#7152).
// Source checks run without starting the launcher or Skyrim.
const fs = require('node:fs');
const path = require('node:path');
const app = path.join(__dirname, '..', 'app');
const setup = fs.readFileSync(path.join(app, 'InstallWindow.cs'), 'utf8');
const shell = fs.readFileSync(path.join(app, 'Shell.cs'), 'utf8');
const waiting = fs.readFileSync(path.join(app, 'Waiting.cs'), 'utf8');
const ownUp = /static void OwnWindowUp\(\)\s*\{([\s\S]*?)\n        \}/.exec(waiting)?.[1] || '';
let passes = 0, fails = 0;
function check(label, ok) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) fails++; else passes++;
}
const success = /^        void ShowInstalled\(string root\)\s*\{([\s\S]*?)^        \}/m.exec(setup)?.[1] || '';
check('successful worker completion shows the result on the window thread', /if \(why == null\)\s*\{\s*Dispatcher\.UIThread\.Post\(\(\) => ShowInstalled\(choice\.Root\)\);/.test(setup));
const stage = /^        void SetStage\(Stage \w+[^)]*\)\s*\{([\s\S]*?)^        \}/m.exec(setup)?.[1] || '';
check('success shows next steps independently of the optional log and focuses Open Thornswood', /SetStage\(Stage\.Installed\);/.test(success) && /followUp\.Children\.Add\(columns\);/.test(success) && /btnClose\.Focus\(NavigationMethod\.Tab\);/.test(success) && /"Open Thornswood"/.test(stage));
check('success stores the folder without completing the handoff', /installedRoot = root;/.test(success) && !/TrySetResult|\bClose\(/.test(success));
check('closing the window releases the saved folder, or null before success', /Closed \+= delegate\s*\{\s*clock\.Stop\(\);\s*Ask\.Owner = IntPtr\.Zero;\s*AskBox\.Detach\(this\);\s*done\.TrySetResult\(installedRoot\);\s*\};/.test(setup));
// #7152: after success, Close hands the folder over and the window stays up
// until the launcher's own window is on screen.
const handOver = /void HandOver\(\)\s*\{([^}]+)\}/.exec(setup)?.[1] || '';
check('after success, closing hands the folder over and keeps the window up (#7152)',
  /if \(installedRoot != null && !letGo\)\s*\{\s*e\.Cancel = true;\s*HandOver\(\);/.test(setup) && /done\.TrySetResult\(installedRoot\);/.test(handOver) &&
  (setup.match(/done\.TrySetResult/g) || []).length === 2);
check('startup waits for the window result, and lets setup go only after its own window is shown (#7152)',
  shell.includes('Pump(installing.Done)') && !/installing\??\.Close\(/.test(shell) && /win\.Show\(\);[\s\S]{0,200}OwnWindowUp\(\);/.test(shell) &&
  /standIn = setup;/.test(waiting) && /if \(w is InstallWindow setup\) setup\.LetGo\(\);/.test(ownUp));
console.log(`${passes} passed, ${fails} failed`);
process.exitCode = fails ? 1 : 0;
