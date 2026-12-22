'use strict';

// Check the UI Automation declaration and the words in the actual render paths.
// What Windows Narrator speaks still needs a person on Windows.
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', 'app', file), 'utf8');
const window = read('MainWindow.axaml');
const shell = read('Shell.cs');
const pages = read('Pages.cs');
let passed = 0, failed = 0;
function yes(what, ok) {
  if (ok) passed++; else failed++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + what);
}
const title = window.match(/<TextBlock\b[^>]*\bx:Name="TxtUpdateTitle"[^>]*>/)?.[0] || '';
yes('the existing banner title is a polite live region', title.includes('AutomationProperties.LiveSetting="Polite"'));
const bar = shell.split('static void ShowCollectionBar(int revision = -1)')[1]?.split('static string CollectionLink()')[0] || '';
yes('the collection warning makes the banner visible before changing its live title', /updateBar\.IsVisible = true;[\s\S]*txtUpdateTitle\.Text = "Your mods need updating"/.test(bar));
yes('Diagnostics renders each reading through ReadingRow', /diagReadings\.Children\.Add\(ReadingRow\(r\)\)/.test(pages));
const row = pages.split('static Control ReadingRow(Reading r)')[1]?.split('internal static ControlTheme Look')[0] || '';
yes('the reading title puts its result in a shape and in words for a screen reader, as well as colour',
  /string result = r\.Level == 0 \? "Passed" : r\.Level == 1 \? "Warning" : "Problem";/.test(row) &&
  /AutomationProperties\.SetName\(t, result \+ ": " \+ r\.Title\);/.test(row) && /sp\.Children\.Add\(t\)/.test(row) &&
  /Data = StreamGeometry\.Parse\(r\.Level == 0 \? "[^"]+"\s*: r\.Level == 1 \? "[^"]+"\s*: "[^"]+"\)/.test(row) &&
  /Fill = Res\(r\.Level == 0 \? "Ok" : r\.Level == 1 \? "Warn" : "Bad"\)/.test(row));
console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
