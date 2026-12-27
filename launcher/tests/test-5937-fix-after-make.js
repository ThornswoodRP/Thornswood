// test-5937-fix-after-make.js
//
//     node launcher/tests/test-5937-fix-after-make.js
//
// A fresh install finishes without a press of Fix (#5937). On 12 Nov a fresh
// install with the collection already deployed made Thornswood's own folder
// by itself and restarted, and the start after that only scanned:
// Thornswood-Last.esp and the other files made from the game, the light
// plugin order and (until 14 Dec 2026, #4571, when the launcher stopped
// building them) the Pandora and BodySlide build all waited for a press of
// Fix. The restart after the make is the launcher's own, not Velopack's, so
// Velo.Restarted (which runs Fix after an update) never said it happened.
//
// What this holds, by the launcher's source:
//   1. the make's finish leaves a note in the profile, after Paths point at
//      the new folder and before Fix runs in it (the note is for a launcher
//      that closes before that Fix; test-5937-one-restart.js holds the rest);
//   2. the first start in the folder reads that note and runs Fix whole,
//      after a bring-up-to-date from Vortex when one is due, whether that
//      succeeds or not; the note is taken when that Fix ends, so a launcher
//      shut while it runs runs it again at the next start (#6086), and a
//      Fix that ends with something still wrong is not run at every start;
//   3. that Fix waits for a folder being prepared, as Fix after an update
//      does, and the folder's finish runs it as the Fix after a make;
//   4. the scan before the folder is made does not judge the files made from
//      the game against Profile\Payload, which holds no Skyrim.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
function read(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8').split(CR).join(''); }
const app = 'launcher/app/';
const own = read(app + 'ShellOwnGame.cs');
const sf = read(app + 'ShellScanFix.cs');
const og = read(app + 'OwnGame.cs');
const upkeep = read(app + 'Upkeep.cs');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function body(src, sig) {
  const at = src.indexOf(sig);
  if (at < 0) return '';
  const open = src.indexOf('{', at + sig.length - 1);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(open, i + 1);
  }
  return '';
}
// Comments quote code on purpose; only the code is read.
function code(src) { return src.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n'); }

// 1. the note
const work = code(body(own, 'static void FolderWork('));
const init = work.indexOf('Paths.Init(Paths.Root);');
const note = work.indexOf('OwnGame.NoteFixAfterMake();');
const firstFix = work.indexOf('RunFix(false, false, true);');
yes('the make leaves the note once Paths name the new folder, before Fix runs in it',
  init > 0 && note > init && firstFix > note);
yes('only when the make succeeded', /if \(make && fail == null\)\s*\{[^}]*Paths\.Init\(Paths\.Root\);[\s\S]*?OwnGame\.NoteFixAfterMake\(\);/.test(work));
yes('the note lives in the profile beside the folder\'s other records',
  /static string FixAfterMakeFile \{ get \{ return Path\.Combine\(Dir, "fix-after-make\.txt"\); \} \}/.test(og));
const take = code(body(og, 'public static bool TakeFixAfterMake()'));
yes('taking the note deletes it',
  /if \(!File\.Exists\(f\)\) return false;\s*File\.Delete\(f\);\s*return true;/.test(take));
yes('and a note that cannot be deleted is said in the log',
  /catch \(Exception ex\)\s*\{\s*Swallow\.Note\([^)]*\);\s*return false;\s*\}/.test(take));
const waiting = code(body(og, 'public static bool FixAfterMakeWaiting'));
yes('reading whether it is there leaves it in place (#6086)',
  /return File\.Exists\(FixAfterMakeFile\);/.test(waiting) && !/Delete/.test(waiting));

// 2. the first start in the folder
const start = code(body(own, 'static void OwnGameAtStart()'));
yes('the first start in the folder reads the note and leaves it for that Fix\'s end (#6086)',
  /if \(active\) fixAfterMake = OwnGame\.FixAfterMakeWaiting;/.test(start) && !/TakeFixAfterMake/.test(start));
yes('and does not stop before running Fix when nothing else is due', /if \(!refresh && !offer && !fixAfterMake\) return;/.test(start));
yes('it runs Fix as the Fix after a make', /Action fix = fixAfterMake \? \(Action\)delegate \{ RunFix\(false, false, true\); \} : null;/.test(start));
yes('after a bring-up-to-date that is due, whether it succeeds or not',
  /if \(!StartOwnGame\(false, false, fix, fix\) && fix != null\) fix\(\);/.test(start));
yes('and straight away when none is', /else if \(offer\) AskOwnGame\(true\);\s*else fix\(\);/.test(start));

// 3. Fix itself
const runFix = code(body(sf, 'static async Task RunFixAsync(bool afterUpdate, bool afterVortex, bool afterMake)'));
yes('Fix knows it is the one after a make', runFix.length > 0);
yes('it waits for a folder being prepared and the folder\'s finish runs it',
  runFix.indexOf('if (ownGameBusy && afterMake) { fixWhenFolderReady = true; fixWhenFolderReadyAfterMake = true;') >= 0 &&
  runFix.indexOf('if (ownGameBusy && afterMake)') < runFix.indexOf('if (ownGameBusy) {') &&
  own.indexOf('else if (fixWhenFolderReadyAfterMake) { fixWhenFolderReadyAfterMake = false; RunFix(false, false, true); }') >= 0);
yes('the log says what it is doing, and names no build of Pandora or BodySlide (#4571)',
  /afterMake \? "Thornswood's own Skyrim folder is made\. Scanning everything[^"]*the files made from your game and the plugin order\."/.test(runFix) &&
  !/Pandora and BodySlide build/.test(runFix));
yes('the rest is the Fix a press runs: the folder first, then FixRest',
  /StartOwnGame\(false, true, delegate \{ Begin\(FixRest\(afterUpdate, afterVortex\)\); \}, delegate \{ Begin\(FixRest\(afterUpdate, afterVortex\)\); \}\)/.test(runFix) &&
  /await FixRest\(afterUpdate, afterVortex\);\s*\}$/.test(runFix.trim()));
yes('the Fix after a make is marked as it starts, once nothing stops it',
  /fixing = true;\s*makeFixRunning = afterMake;/.test(runFix));
const ended = code(body(sf, 'static void MakeFixEnded()'));
yes('and its end takes the note, once', /if \(!makeFixRunning\) return;\s*makeFixRunning = false;\s*OwnGame\.TakeFixAfterMake\(\);/.test(ended));
yes('a Fix that could not scan leaves the note, so the next start runs it',
  /fixing = false;\s*makeFixRunning = false;\s*Log\("Fix could not scan first/.test(runFix));
yes('a Fix that found nothing takes it before the one restart',
  /ShowVerify\(plugins, false\);\s*MakeFixEnded\(\);\s*FirstSetupRestart\(\);/.test(runFix));
const restFix = code(body(sf, 'static async Task FixRest('));
yes('and a Fix that put things right takes it after it has run, before its report and the one restart',
  /fixing = false;\s*MakeFixEnded\(\);\s*Report\(plugins\);/.test(restFix) && restFix.indexOf('MakeFixEnded();') > restFix.indexOf('Upkeep.FixOnDisk(cfg, found, say);') &&
  restFix.indexOf('MakeFixEnded();') < restFix.indexOf('FirstSetupRestart();'));
yes('nothing else takes the note', ((own + sf).match(/OwnGame\.TakeFixAfterMake\(\)/g) || []).length === 1);
const disk = code(body(upkeep, 'public static void FixOnDisk('));
yes('and Fix writes the made files and puts the plugin list in the server\'s order, and builds nothing (#4571)',
  disk.indexOf('MadeFromGame.Ensure()') > 0 && disk.indexOf('GeneratedHere.Ensure') < 0 && disk.indexOf('Verify.Fix(cfg, say, Updater.ReleaseCopy(cfg))') > 0);

// 4. the scan before the folder
const look = code(body(upkeep, 'public static List<Issue> Look(Config cfg, bool pressed)'));
yes('the scan before the folder is made does not judge the made files against Profile\\Payload',
  /if \(!Paths\.OwnFirst\)\s*\{\s*try \{ Made\(l\); \}/.test(look));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail > 0 ? 1 : 0;
