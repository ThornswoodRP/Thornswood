// test-9210-mod-menu-files.js
//
// Nobody keeps their own mod settings any more (#9210).
//
// WHY. Patrick, 16 Dec 2026: the server sets every mod's settings, and
// nobody changes them (#9209). #9209 took the menus away, but two copies of
// one person's mod settings were still kept, and each mod reads its file over
// its own defaults at every start:
//   - the launcher sent MCM Helper's Data\MCM\Settings\*.ini and QuickLoot's
//     DefaultConfig.json to thornswood.net with the person's settings, and
//     put them back before every Play, on any PC (YourSettings.cs, #5939);
//   - the front plugin wrote QuickLoot's DefaultConfig.json from QuickLoot's
//     menu each time the journal closed (#4511).
// So the launcher and the site keep neither, the front plugin writes neither,
// and Play takes the ones already in Thornswood's own folder back out
// (ModMenuFiles.cs). The site's side, merge dropping what an account kept
// under those names, is run in tests/test-your-settings.js.
//
// Read only.
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
let failed = 0;
function yes(what, ok) {
  console.log((ok ? 'PASS  ' : 'FAIL  ') + what);
  if (!ok) { failed++; }
}
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split(CR).join('');
// Code only: comments and strings say what used to be.
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

// ---- the front plugin
const front = code(read('game/plugins/thornswood-front.js'));
yes('the front plugin no longer writes QuickLoot\'s file when the journal closes',
    !/ExportSettings_|QuickLootIEMCM|DefaultConfig\.json|JsonUtil'\s*,\s*'Save'/.test(front));
yes('  and runs none of QuickLoot\'s menu script', !/runScriptFunction\(/.test(front));

// ---- the launcher keeps only the person's own files
const ys = read('launcher/app/YourSettings.cs');
const names = [];
const re = /all\["([^"]+)"\]/g;
let m;
while ((m = re.exec(ys))) { names.push(m[1]); }
yes('the launcher keeps four game files with the account (' + names.join(', ') + ')',
    JSON.stringify(names.sort()) === JSON.stringify(['game/Thornswood.ini', 'game/favourite-groups.json',
      'game/thornswood-emote-slots.json', 'game/thornswood-intro.txt']));
const ysCode = code(ys);
yes('  and no mod menu file: nothing under Data\\MCM, no mcm/ name, no QuickLoot file',
    !/MCM|"mcm\/|QuickLootIE/.test(ysCode));
yes('a name from the site is put in place only when it is one of those',
    /static string PlaceOf\(string name\)\s*\{\s*string p;\s*return GameFiles\(\)\.TryGetValue\(name, out p\) \? p : null;\s*\}/.test(ys));
yes('what goes back to the site is the same list', /foreach \(var kv in GameFiles\(\)\)/.test(ys));

// ---- the site keeps no name for them
const site = read('site/lib/your-settings.js');
const namesBlock = (site.match(/const NAMES = \[([\s\S]*?)\];/) || [])[1] || '';
yes('the site has its list of names', namesBlock.length > 0);
yes('  and keeps no mod menu name in it', !/mcm|quickloot/i.test(code(namesBlock)));
yes('an account\'s files kept under a name the site no longer keeps are not handed back by merge',
    /new Map\(Object\.entries\([^;]*\)\s*\.filter\(\(\[n\]\) => nameOk\(n\)\)\)/.test(site));

// ---- Play takes the old files out of the own folder
const mm = read('launcher/app/ModMenuFiles.cs');
const mmCode = code(mm);
yes('ModMenuFiles names MCM Helper\'s folder and QuickLoot\'s file',
    /SettingsDir = "Data\\\\MCM\\\\Settings";/.test(mm) &&
    /QuickLoot = "Data\\\\SKSE\\\\Plugins\\\\QuickLootIE\\\\DefaultConfig\.json";/.test(mm));
yes('  takes every .ini in the folder and the QuickLoot file', /Directory\.GetFiles\(settings, "\*\.ini"\)/.test(mmCode) &&
    /File\.Exists\(quickloot\)\) gone\.Add\(quickloot\)/.test(mmCode));
yes('  only in Thornswood\'s own folder, never the Steam copy', /if \(!OwnGame\.Active\) return null;\s*return TakeOutOf\(Paths\.Game\);/.test(mmCode));
yes('  by this folder\'s name only (DropName), so a hard link\'s Steam name stays', /OwnGame\.DropName\(f\)/.test(mmCode) &&
    !/File\.Delete\(/.test(mmCode));
yes('  and a file it could not take is logged, not dropped silently',
    (mmCode.match(/catch \(Exception ex\) \{ Swallow\.Note\(/g) || []).length === 2);
const play = read('launcher/app/ShellPlay.cs');
const enforceAt = play.indexOf('int held = Enforce.Apply();');
const outAt = play.indexOf('string menus = ModMenuFiles.TakeOut();');
const putAt = play.indexOf('YourSettings.PutInPlace()');
yes('Play takes them out, after the settings it holds in place and before the account\'s are put in place',
    enforceAt >= 0 && outAt > enforceAt && putAt > outAt && /if \(menus != null\) Log\(menus\);/.test(play));

// ---- nothing of Thornswood's own is in either place
const rules = read('scripts/release/Ship-Rules.ps1');
yes('Ship never puts a file in Data\\MCM\\Settings', /if \(\$rel\.StartsWith\('Data\\MCM\\Settings\\', 'OrdinalIgnoreCase'\)\) \{ return \$true \}/.test(rules));
yes('  nor in QuickLoot\'s folder', /if \(\$rel\.StartsWith\('Data\\SKSE\\Plugins\\QuickLootIE\\', 'OrdinalIgnoreCase'\)\) \{ return \$true \}/.test(rules));
yes('QuickLoot\'s DLL settings, which are Thornswood\'s, sit beside that folder and stay',
    fs.existsSync(path.join(ROOT, 'game', 'ours', 'Data', 'SKSE', 'Plugins', 'QuickLootIE.json')));

console.log(failed ? failed + ' failed' : 'all passed');
process.exitCode = failed ? 1 : 0;
