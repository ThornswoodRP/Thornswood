// test-4733-help-logs.js
//
//     node site/tests/test-4733-help-logs.js
//
// The help's "Where the logs are" says what the support report holds and
// where the crash logs are, for both kinds of install (#4733).
//
// It used to name four of the zip's eight parts and one crash folder,
// C:\Thornswood\Profile\MyGames\SKSE\, which is right only for an install
// with Thornswood's own copy of the game. The report reads its logs from
// Paths.LiveMyGames, which for an install whose mods Vortex puts into the
// person's own Skyrim is Documents\My Games\Skyrim Special Edition.
//
// The report's one list is InTheZip in launcher\app\Diag.cs, each part with
// the words the Diagnostics page says for it (#3565, which holds the page to
// it). This holds the help to the same list:
//   - the help's list under "Build the report" is InTheZip's words, each
//     once, in its order, and nothing else;
//   - the help names the SKSE folder under each My Games folder
//     Paths.LiveMyGames can be, as Paths.cs builds them, and LiveMyGames is
//     still one of those two, so a third kind of install fails here until the
//     help names it.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const REPO = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const read = (f) => fs.readFileSync(path.join(REPO, f), 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond, got) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (got === undefined ? '' : '\n      got ' + JSON.stringify(got))); }
}

const help = read('site/data/help.md');
const diag = read('launcher/app/Diag.cs');
const paths = read('launcher/app/Paths.cs');
const files = read('launcher/app/Files.cs');

// ---- the report's parts, from InTheZip ------------------------------------
const zipAt = diag.indexOf('static readonly Part[] InTheZip');
const zipBody = zipAt < 0 ? '' : diag.slice(zipAt, diag.indexOf('};', zipAt));
const words = [];
for (const m of zipBody.matchAll(/new Part\("[^"]*",\s*"((?:[^"\\]|\\.)*)"\)/g)) {
  const w = m[1].replace(/\\"/g, '"');
  if (words.indexOf(w) < 0) words.push(w);
}
yes('Diag.cs has InTheZip, with its parts and their words (' + words.length + ')', words.length >= 8, words);

// ---- the help's section ---------------------------------------------------
const secAt = help.indexOf('## Where the logs are');
const secEnd = secAt < 0 ? -1 : help.indexOf('\n## ', secAt + 3);
const section = secAt < 0 ? '' : help.slice(secAt, secEnd < 0 ? help.length : secEnd);
yes('the help has a "Where the logs are" section', section.length > 0);

const listAt = section.indexOf('**Build the report**');
const after = listAt < 0 ? '' : section.slice(listAt);
const items = [];
for (const line of after.split('\n')) {
  if (/^- /.test(line)) items.push(line.slice(2).trim());
  else if (items.length && line.trim() === '') break;
}
yes('the help lists what the report holds, after Build the report', items.length > 0, items);
yes('  every part InTheZip says, each once, in its order, and nothing else',
    JSON.stringify(items) === JSON.stringify(words), { help: items, report: words });

// ---- the crash folders ----------------------------------------------------
const live = /LiveMyGames\s*=\s*Collection\s*\?\s*WinMyGames\s*:\s*MyGames\s*;/.test(paths);
yes('Paths.LiveMyGames is still WinMyGames for a Vortex install and MyGames for an own game folder', live);
yes('the crash logs the report takes are in LiveMyGames\\SKSE',
    /SkseLogDir\s*\{\s*get\s*\{\s*return Path\.Combine\(Paths\.LiveMyGames,\s*"SKSE"\)/.test(files));
const win = /WinMyGames\s*=\s*Path\.Combine\(\s*Environment\.GetFolderPath\(Environment\.SpecialFolder\.MyDocuments\),\s*"My Games\\\\Skyrim Special Edition"\)/.test(paths);
yes('WinMyGames is Documents\\My Games\\Skyrim Special Edition', win);
yes('MyGames is Profile\\MyGames', /MyGames\s*=\s*Path\.Combine\(ProfileDir,\s*"MyGames"\)/.test(paths));
yes('the help names the Documents one for a Vortex install',
    section.indexOf('Documents\\My Games\\Skyrim Special Edition\\SKSE\\') >= 0 && /Vortex/.test(section));
yes('and Thornswood\'s own for an install with its own copy of the game',
    section.indexOf('C:\\Thornswood\\Profile\\MyGames\\SKSE\\') >= 0 && /own copy of the game/.test(section));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
