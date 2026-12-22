'use strict';
/*
  test-4395-own-folder-words.js

      node tests\test-4395-own-folder-words.js

  #4395. The Downloads, join and help pages said Thornswood leaves the Skyrim
  you already have alone and builds a game folder of its own, at a fixed
  C:\Thornswood\Game. What the setup window does is different. Its box "Give
  Thornswood a Skyrim folder of its own" starts ticked since 12 Nov (Patrick:
  the own folder is the default for everyone; launcher\app\InstallWindow.cs,
  chkOwn). Ticked, nothing is written into the Steam copy and the launcher
  builds the folder by itself once Vortex has deployed. Unticked, Thornswood's
  own files go into the Steam copy and the launcher asks before it builds the
  folder, and Play asks for it too.
  The folder is Game in the install folder, which the setup window puts on
  Skyrim's own drive, not on C: (launcher\app\InstallPlace.cs).
  installer\README.md said both things at once.

  This reads the setup window for the box's words and its default, holds
  the window's own words to that default (#5798: its opening text and the
  line under the box, which once said "Off for now"), then holds the join and
  help pages and the installer's read me to them. Each must:

    1. name the box in the setup window's own words;
    2. say it starts ticked, and never that it starts unticked;
    3. say what ticking it does: nothing is written into the Steam copy;
    4. say what leaving it does: Thornswood's own files go into the Steam copy;
    5. say the launcher builds the folder, and never that the installer does;
    6. name no fixed C:\Thornswood\Game;
    7. never say your own Skyrim is left alone without saying it is with
       the box ticked.

  Read only. Nothing leaves the machine.
*/
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
// A file that is not there fails by name rather than reading as empty text,
// so a moved page is a FAIL line here, not a quiet pass on nothing.
const read = (...p) => {
  const f = path.join(ROOT, ...p);
  const there = fs.existsSync(f);
  yes('reads ' + path.join(...p), there);
  return there ? fs.readFileSync(f, 'utf8').split('\r\n').join('\n') : '';
};

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

/* ---- what the setup window does ------------------------------------------ */
const win = read('launcher', 'app', 'InstallWindow.cs');
const box = /chkOwn = Box\("([^"]+)"/.exec(win);
const LABEL = box ? box[1] : '';
yes('the setup window has the own folder box ("' + LABEL + '")', LABEL.length > 0);
const boxAt = win.indexOf('chkOwn = Box(');
const wired = win.indexOf('chkOwn.IsCheckedChanged', boxAt);
yes('and it starts ticked: chkOwn.IsChecked = true straight after the box is made, before anything listens to it',
  boxAt >= 0 && wired > boxAt && /chkOwn\.IsChecked = true;/.test(win.slice(boxAt, wired)));
yes('and nothing unticks it before Install', !/chkOwn\.IsChecked = (?:false|null)/.test(win));

/* ---- the window's own words ---------------------------------------------- */
const place = read('launcher', 'app', 'InstallPlace.cs');
yes('the line under the box no longer says the folder is off for now', !/Off for now/i.test(place));
yes('the choice shows current own-folder consequences', /txtOwn\.Text = InstallPlace\.SayOwnGame/.test(win));
yes('  ticking leaves the Steam copy untouched and the launcher builds the folder', /Nothing is written into your Steam copy/.test(place) && /The launcher makes/.test(place));
yes('  unticking puts the content into the Steam copy', /Off\. Thornswood's own files go into your Steam copy/.test(place));
/* ---- the texts ------------------------------------------------------------- */
const flat = (s) => String(s).replace(/`/g, '').replace(/\*\*/g, '').replace(/\s+/g, ' ');
const TEXTS = [
  ['the help page (site\\data\\help.md)', flat(read('site', 'data', 'help.md'))],
  ['the join page (site\\data\\site\\join.md)', flat(read('site', 'data', 'site', 'join.md'))],
  ['the installer\'s read me (installer\\README.md)', flat(read('installer', 'README.md'))]
];
for (const [name, t] of TEXTS) {
  console.log('\n' + name);
  yes('1 names the box: "' + LABEL + '"', LABEL.length > 0 && t.indexOf(LABEL) >= 0);
  yes('2 says it starts ticked', /starts ticked|ticked, which is the default|ticked by default/i.test(t));
  yes('  and never that it starts unticked', !/starts unticked|unticked, which is the default|unticked by default/i.test(t));
  yes('3 says ticked, Thornswood writes nothing of its own into the Steam copy',
    /(?:writes nothing of its own|nothing is written) into (?:your Steam copy|the Steam copy|the Skyrim you already have on Steam)/i.test(t));
  yes('4 says left unticked, Thornswood\'s own files go into the Steam copy',
    /unticked[^.]*?(?:files|they) go into (?:your|the) Steam copy/i.test(t));
  yes('5 says the launcher builds the folder', /the launcher (?:builds|makes) (?:it|the folder|a game folder|Thornswood)/i.test(t));
  yes('  and never that the installer or the setup does',
    !/(?:installer|setup|install)\s+(?:builds|makes)\s+(?:a|the|its|Thornswood)/i.test(t));
  yes('6 names no fixed C:\\Thornswood\\Game', t.indexOf('C:\\Thornswood\\Game') < 0);
  const alone = t.split(/(?<=[.!?])\s+/).filter((s) => ((/\balone\b/.test(s) && /Skyrim/.test(s)) || /runs from its own game folder/i.test(s)) && !/\bticked\b/.test(s));
  yes('7 says your Skyrim is left alone, or that Thornswood runs from its own folder, only with the box ticked' + (alone.length ? ' (not: "' + alone[0].slice(0, 120) + '")' : ''),
    alone.length === 0);
}

/* The Downloads page gives each step a line and its buttons (#9206), so it
   says nothing of the folder. It must not come back saying it wrong, and it
   must send people to the join page, which says it. */
console.log('\nthe Downloads page (site\\lib\\downloads.js)');
const dl = read('site', 'lib', 'downloads.js');
const page = dl.slice(dl.indexOf('function downloadsBody(')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
yes('sends people to the join page for the long version', /button\('\/join', 'The long version'\)/.test(page));
yes('and says nothing of its own about the game folder or the Steam copy', page.length > 500 && !/Steam copy|game folder|folder of its own|C:\\/i.test(page));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
