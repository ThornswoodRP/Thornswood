// test-5050-steam-wait.js
//
//     node launcher/tests/test-5050-steam-wait.js
//
// Issue #5050. After Yes to the Steam updates question the launcher asks
// Steam to exit, waits for it to go, writes the setting and starts Steam
// again. The wait (SteamUpdates.WaitClosed) listed steam.exe again after each
// exit and waited on whatever it found, with no limit once a minute had
// passed, so a Steam the person started meanwhile was waited on too, and once
// they closed that one, hours later, the launcher started Steam again.
//
// Now the Steam running when Yes asks it to exit is taken first
// (SteamUpdates.Running), the wait is on those processes alone
// (SteamUpdates.WaitGone), and a steam.exe running once they have gone is a
// new one (Reopened): nothing is written under it, and Steam is started again
// only when none runs. This holds that from the source; the waits themselves
// are driven on child processes in test-steam-updates.ps1, which needs the
// .NET SDK.
//
// Reads two files, writes nothing, starts nothing.
'use strict';
const fs = require('fs');
const path = require('path');

const APP = path.join(__dirname, '..', 'app');
const CR = String.fromCharCode(13);
let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}
function read(name) { return fs.readFileSync(path.join(APP, name), 'utf8').split(CR).join(''); }
// A method's body, from its head to the brace that closes it.
function body(text, head) {
  const at = text.indexOf(head);
  if (at < 0) return '';
  let depth = 0;
  for (let i = text.indexOf('{', at); i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(at, i + 1);
  }
  return '';
}

const su = read('SteamUpdates.cs');
const shell = read('ShellSteamUpdates.cs');

yes('the wait that listed steam.exe again after each exit is gone (WaitClosed)', su.indexOf('WaitClosed(') < 0 && shell.indexOf('WaitClosed(') < 0);
const wait = body(su, 'public static Closing WaitGone(List<Process> asked, int seconds)');
yes('SteamUpdates.WaitGone waits on the Steam it is given', wait.length > 0);
yes('  on those processes alone, each once, with no loop that lists Steam again',
  /foreach \(Process p in asked\)/.test(wait) && !/while \(/.test(wait) && wait.indexOf('GetProcessesByName') < 0);
yes('  and no clock of its own between looks (no Sleep)', !/Thread\.Sleep|Task\.Delay/.test(wait));
yes('  once they have gone, a steam.exe running is a new one: Reopened, not waited on',
  /List<Process> now = Running\(\);/.test(wait) && /return other \? Closing\.Reopened : Closing\.Gone;/.test(wait) &&
  wait.indexOf('Running()') > wait.indexOf('foreach (Process p in asked)'));
yes('SteamUpdates.Running lists the Steam to wait on, said when it cannot be',
  /public static List<Process> Running\(\)/.test(su) && /Swallow\.Note\("SteamUpdates\.Running", ex\); return null;/.test(su));

const close = body(shell, 'static string CloseSteamAndHold(string manifest)');
const taken = close.indexOf('List<Process> steam = SteamUpdates.Running();');
const exit = close.indexOf('Downgrade.AskSteam("steam://exit", LogOnly)');
yes('Yes takes the running Steam before it asks it to exit', taken >= 0 && exit > taken);
yes('  waits on that Steam, a minute and then with no limit',
  close.indexOf('SteamUpdates.WaitGone(steam, 60)') > exit && close.indexOf('SteamUpdates.WaitGone(steam, SteamUpdates.NoLimit)') > close.indexOf('SteamUpdates.WaitGone(steam, 60)'));
yes('  writes only when it is Gone, and says Reopened when Steam was started meanwhile',
  /said = ended == SteamUpdates\.Closing\.Gone\s+\? SteamUpdates\.Hold\(manifest, false\)\s+: ended == SteamUpdates\.Closing\.Reopened\s+\? SteamUpdates\.Reopened/.test(close));
yes('  and starts Steam again only when it asked it to exit and none runs now',
  /if \(asked && !SteamUpdates\.SteamRunning\(\)\)\s*\{\s*try \{ StartSteamAgain\(\); \}/.test(close) && !/if \(asked\)\s*\{/.test(close));
yes('  and lets go of the processes it took', /finally \{ if \(steam != null\) foreach \(Process p in steam\) p\.Dispose\(\); \}/.test(close));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
