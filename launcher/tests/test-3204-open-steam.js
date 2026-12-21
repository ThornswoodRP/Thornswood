// test-3204-open-steam.js
//
//     node .\launcher\tests\test-3204-open-steam.js
//
// The Ready card on the launcher's Play page has an Open Steam button while
// Steam is not running, and notices Steam starting or closing by itself (#3204).
//
// WHAT HAPPENED. Patrick, 21 Oct 2026, 6:30 PM: "when steam isn't running it
// needs to say not running instead of running and a button to open steam".
// The wording was fixed with #3203. Two things were left. Nothing on the card
// opened Steam. And the rows were drawn on a page change, a scan or a recheck
// and at no other time, so Steam closed after that still read "running", and
// Steam started by hand left "Steam not running" up until somebody changed
// page.
//
// The failed Steam check has its own Open Steam action, alongside each other
// failed check on the Ready card. It opens steam://open/main through
// Downgrade.AskSteam. The window's two-second watch redraws the list when
// Steam starts or stops. Check the card's action routing and watch.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const CR = String.fromCharCode(13);
const REPO_DIR = path.join(__dirname, '..', '..');
function read(rel) { return fs.readFileSync(path.join(REPO_DIR, rel), 'utf8').split(CR).join(''); }
const checksCs = read('launcher/app/Checks.cs');
const shellCs = read('launcher/app/Shell.cs');
const xaml = read('launcher/app/MainWindow.axaml');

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

// The member that starts with head, through its closing brace.
function lift(text, head) {
  const a = text.indexOf(head);
  if (a < 0) return null;
  let i = text.indexOf('{', a);
  let depth = 0;
  for (; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') { depth--; if (depth === 0) break; }
  }
  return text.slice(text.lastIndexOf('\n', a) + 1, i + 1);
}

// ============================================== A. the button on the card
const cardAt = xaml.indexOf('x:Name="DotReady"');
const cardEnd = xaml.indexOf('</Border>', cardAt);
const card = cardAt >= 0 && cardEnd > cardAt ? xaml.slice(cardAt, cardEnd) : '';
yes('the window has the Ready card', card.length > 0);
const list = (/<StackPanel x:Name="ReadyList"[^>]*\/>/.exec(card) || [''])[0];
yes('the Ready card starts with a hidden list of actionable checks', list.includes('IsVisible="False"'));
yes('the Ready card no longer duplicates the Steam action at the bottom', !card.includes('BtnOpenSteam'));

// ============================================== B. pressing the row opens Steam
const labels = lift(shellCs, 'static string CheckAction(Check check)');
const actions = lift(shellCs, 'static void ActOnCheck(Check check)');
yes('the Steam check says Open Steam', !!labels && labels.includes('if (check.Name == Checks.SteamRow) return "Open Steam";'));
yes('pressing it runs OpenSteam', !!actions && actions.includes('case "Open Steam": OpenSteam();'));
const open = lift(shellCs, 'static void OpenSteam()');
yes('Shell has OpenSteam', !!open);
yes('OpenSteam opens Steam\'s window through its link, falling back to steam.exe (Downgrade.AskSteam)',
    !!open && open.includes('Downgrade.AskSteam("steam://open/main", Log)'));
yes('and says what happened either way', !!open && (open.match(/Log\("/g) || []).length === 2);
const summary = lift(shellCs, 'static void UpdateReadySummary(List<Check> blocking)');
yes('UpdateReadySummary includes an actionable row for every failed check, including Steam',
    !!summary && summary.includes('for (int i = 0; i < blocking.Count; i++)') &&
    summary.includes('FillActionRow((Grid)readyList.Children[i], check, ProblemWords(check), CheckAction(check)') &&
    summary.includes('ActOnCheck((Check)selected)'));

// ============================================== C. Steam starting or closing redraws
const draw = lift(shellCs, 'static bool DrawStatus()');
yes('DrawStatus records what the Steam row said', !!draw && draw.includes('if (c.Name == Checks.SteamRow) steamShown = c.Ok;'));
yes('Shell keeps it in steamShown', /static bool steamShown;/.test(shellCs));
const tick = (function () {
  const a = shellCs.indexOf('timer.Tick += delegate');
  return a < 0 ? '' : shellCs.slice(a, shellCs.indexOf('if (Checks.GameStillRunning())', a));
})();
// Other idle work may follow the Steam line before the return, such as the
// look at Vortex for a finished collection update (#5136).
yes('the two second tick redraws the rows when Steam\'s answer differs from what they say, while not playing',
    /if \(!playing\)\s*\{\s*if \(Checks\.SteamStillRunning\(\) != steamShown\) DrawStatus\(\);[^{}]*?return;\s*\}/.test(tick));

// ============================================== D. Checks
const all = lift(checksCs, 'public static List<Check> All(Config cfg, int collectionRevision = -1)');
yes('the Steam row is named by Checks.SteamRow', !!all && all.includes('new Check(SteamRow, steam,'));
yes('SteamRow is "Steam"', /public const string SteamRow = "Steam";/.test(checksCs));
const still = lift(checksCs, 'public static bool SteamStillRunning()');
yes('SteamStillRunning asks the watch', !!still && still.includes('return steamUp.Any();'));
yes('the watch is a Watched over steam.exe, which asks the kept handle before listing again',
    /static readonly Watched<Process> steamUp = new Watched<Process>\(\s*SteamProcesses,/.test(checksCs) &&
    /try \{ return !p\.HasExited; \}/.test(lift(checksCs, 'static readonly Watched<Process> steamUp') || ''));
const procs = lift(checksCs, 'static List<Process> SteamProcesses()');
yes('SteamProcesses lists steam.exe', !!procs && procs.includes('Process.GetProcessesByName("steam")'));

done();
