// test-bard-instruments.js
//
// The tester note says what is actually wrong with the instruments, and what
// it says is still true of the code and of the plugin.
//
// From the To Do List, entry 306: "Bard instruments render badly and nobody
// has looked at why... Worth half an hour to find out which mod owns them and
// whether it is one of the scripted ones". The Do not report these list on
// the Test These page said only "Bard instruments look wrong.", which tells a
// tester nothing and the next developer less.
//
// Measured on 24 Sep: the flute, lute and drum that equipped and looked wrong
// were PlayFluteLuteDrum.esp's weapons, whose scripts never fire here. That
// mod left the collection on 20 Dec 2026 (#9569, Patrick: "we dont want the
// weapons version"). The instruments are Skyrim's own plain records now: a
// Woodwright makes them, and the Lute, Flute and Drum emotes play when the
// instrument is in the pack. So the note no longer sends anybody away from a
// weapon, and nothing names the mod.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..'); // the tests are in tests\, the repository is one folder up
const fs = require('fs');
const path = require('path');
const CR = String.fromCharCode(13);
const read = (p) => fs.readFileSync(p, 'utf8').split(CR).join('');

const TESTS = process.env.TESTS_MD || path.join(REPO_DIR, 'site', 'data', 'tests.md');
const EMOTES = path.join(REPO_DIR, 'game', 'plugins', 'thornswood-emotes.js');
const INI = path.join(REPO_DIR, 'launcher', 'Thornswood.ini');
const GM = process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js');
const PLUGIN = 'PlayFluteLuteDrum.esp';

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// ------------------------------------------------------------ the note
const tests = read(TESTS);
const at = tests.indexOf('## Do not report these');
const next = at < 0 ? -1 : tests.indexOf('\n## ', at + 1);
const note = at < 0 ? '' : tests.slice(at, next < 0 ? tests.length : next);
yes('the Do not report these list is on the Test These page', at >= 0);

yes('the vague line is gone', note.indexOf('Bard instruments look wrong') < 0);
yes('it no longer names the weapons mod, which left the collection (#9569)', note.indexOf(PLUGIN) < 0);
yes('it no longer sends anybody away from an instrument that equips', !/looks wrong when you equip it/.test(note));
yes('the rest of the list is still there',
    note.indexOf('Typing in another window') >= 0 &&
    note.indexOf('chfshVariousActions keep theirs') >= 0 &&
    note.indexOf('NPCs keep moving') >= 0 &&
    note.indexOf('You cannot save') >= 0);

const EM = String.fromCharCode(0x2014);
yes('no em dash in it', note.indexOf(EM) < 0);
yes('it never says player', !/player/i.test(note));

// ------------------------------------------------------------ the wheel
/*
  The wheel's key. The plugin reads WheelKey out of Thornswood.ini, and a
  machine with no ini is given launcher\Thornswood.ini by
  ThornIni.Ensure, so the template's WheelKey is the key a tester has unless
  they rebound it. The 48 in the plugin is only a fallback for a file with no
  WheelKey line, and it is out of date: the wheel moved from B to G on 13 Sep,
  and B is the voice range key now (TEST 11). The first version of this note
  said B because it read that fallback, so this reads the template.
*/
const emotes = read(EMOTES);
yes('the plugin takes the wheel key from WheelKey in the ini',
    /(?:const|let) OPEN_KEY\s*=\s*key\('WheelKey', \d+\);/.test(emotes));

let section = '', wheelCode = NaN;
read(INI).split('\n').forEach(function (line) {
  const t = line.trim();
  const s = /^\[(.+)\]$/.exec(t);
  if (s) { section = s[1]; return; }
  const m = /^WheelKey\s*=\s*(\d+)$/.exec(t);
  if (section === 'Emotes' && m) wheelCode = parseInt(m[1], 10);
});
yes('the ini template sets WheelKey', !isNaN(wheelCode));

const letters = {};
const lt = emotes.indexOf('const LETTERS = {');
const ltEnd = lt < 0 ? -1 : emotes.indexOf('};', lt);
if (lt >= 0 && ltEnd >= 0) {
  const re = /(\d+): '([a-z])'/g;
  let m;
  while ((m = re.exec(emotes.slice(lt, ltEnd))) !== null) letters[m[1]] = m[2].toUpperCase();
}
const wheelLetter = letters[wheelCode] || '';
yes('WheelKey ' + wheelCode + ' is a letter key (' + (wheelLetter || '?') + ')', wheelLetter !== '');

/*
  Lute, Flute and Drum are names on the one list. The wheel used to keep
  them in a Revelry category. The note now says to search for them.
*/
const listAt = emotes.indexOf('const EMOTES = [');
const listEnd = listAt < 0 ? -1 : emotes.indexOf('\n];', listAt);
const list = (listAt >= 0 && listEnd >= 0) ? emotes.slice(listAt, listEnd) : '';
yes('the wheel lists Lute, Flute and Drum, played by Skyrim\'s own idles',
    /name: 'Lute',\s*event: 'IdleLuteStart'/.test(list) &&
    /name: 'Flute',\s*event: 'IdleFluteStart'/.test(list) &&
    /name: 'Drum',\s*event: 'IdleDrumStart'/.test(list));
yes('those three ask for the made instrument before they play',
    /lute:\s*\{\s*forms:\s*\[\[0xdabab,\s*INSTRUMENT_FILE\]\]/.test(emotes) &&
    /flute:\s*\{\s*forms:\s*\[\[0xdaba7,\s*INSTRUMENT_FILE\]\]/.test(emotes) &&
    /drum:\s*\{\s*forms:\s*\[\[0xdaba9,\s*INSTRUMENT_FILE\]\]/.test(emotes) &&
    emotes.includes("const INSTRUMENT_FILE = 'Skyrim.esm';") &&
    /getItemCount/.test(emotes) &&
    /You need /.test(emotes));
yes('an emote idle this character did not just ask for is dropped',
    /ctx\.animEventName = (''|"")/.test(emotes));
yes('standing up still works while the wheel is open, and not while a name is being typed',
    /__stand/.test(emotes) &&
    /function standUp\(/.test(emotes) &&
    /k\.toLowerCase\(\) === standChar/.test(read(path.join(REPO_DIR, 'game', 'ui', 'thornswood-emotes.js'))));

/*
  The three playable instruments are Skyrim's plain records. The generated
  recipe table must show that the Woodwright can make each of them.
*/
const made = {};
// The gamemode reads RECIPES_BY_ID from game/gamemode-tables (#5191).
const BOOK = require('./gamemode-tables.js').table('RECIPES_BY_ID');
Object.keys(BOOK).forEach(function (k) {
  const m = /^(daba7|dabab|daba9):Skyrim\.esm$/.exec(BOOK[k].out || '');
  if (m) made[BOOK[k].name] = m[1];
});
yes('a Woodwright can make Skyrim’s plain flute, lute and drum',
    made.Flute === 'daba7' && made.Lute === 'dabab' && made.Drum === 'daba9');

// ------------------------------------- bard is RP-only, not a class privilege
/*
  Issue #391: bard is roleplay only. Chargen must not hand out instruments
  for state.class === bard, and since #9569 the weapons mod's spell is gone.
*/
{
  const gm = require('./gamemode-tables.js').joined(read(GM));
  const code = gm
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  yes('chargen no longer arms instruments for the old bard class key',
      !/if\s*\(\s*state\.class\s*===\s*['"]bard['"]/.test(code));
  // The gamemode's own code, not the generated tables joined to it, which the
  // content build writes from whatever the load order holds.
  const own = read(GM).replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
  yes('nothing hands out the weapons mod\'s instrument spell', !/armBard|INSTRUMENT_SPELL|PlayFluteLuteDrum/.test(own));
  yes('RP_ONLY lists bard', /var RP_ONLY = \{[\s\S]*?\bbard:\s*\{/.test(gm));
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
