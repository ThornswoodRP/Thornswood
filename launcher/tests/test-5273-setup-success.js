// The successful setup hands its folder over only when the reader closes it.
// Source checks run without starting the launcher or Skyrim.
const fs = require('node:fs');
const path = require('node:path');
const app = path.join(__dirname, '..', 'app');
const setup = fs.readFileSync(path.join(app, 'InstallWindow.cs'), 'utf8');
const shell = fs.readFileSync(path.join(app, 'Shell.cs'), 'utf8');
let fails = 0;
function check(label, ok) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) fails++;
}
const success = /^        void ShowInstalled\(string root\)\s*\{([\s\S]*?)^        \}/m.exec(setup)?.[1] || '';
check('successful worker completion shows the result on the window thread', /if \(why == null\)\s*\{\s*Dispatcher\.UIThread\.Post\(\(\) => ShowInstalled\(choice\.Root\)\);/.test(setup));
check('success leaves the next steps in the visible log and focuses an enabled Close', /txtLog\.IsVisible = true/.test(success) && /btnClose\.IsEnabled = true;\s*btnClose\.Content = "Close";\s*btnClose\.Focus\(NavigationMethod\.Tab\);/.test(success));
check('success stores the folder without completing the handoff', /installedRoot = root;/.test(success) && !/TrySetResult|\bClose\(/.test(success));
check('closing the window releases the saved folder, or null before success', /Closed \+= delegate\s*\{\s*Ask\.Owner = IntPtr\.Zero;\s*done\.TrySetResult\(installedRoot\);\s*\};/.test(setup) && (setup.match(/done\.TrySetResult/g) || []).length === 1);
check('startup waits for the window result and does not close setup itself', shell.includes('Pump(installing.Done)') && !/installing\??\.Close\(/.test(shell));
process.exitCode = fails ? 1 : 0;
