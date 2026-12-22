'use strict';
/*
  test-4545-farmer-season.js

      node tests/test-4545-farmer-season.js

  #4545. docs/systems/classes/farmer.md said a crop grows or not by the
  temperature, the weather and the kind of place, and that spring, summer
  and autumn still need the temperature and the weather. The crop clock
  (season.ts grownMs, which farming.ts asks) reads the season and nothing
  else: winter stops every crop and autumn an expert one.

    A  the server: grownMs counts time only where allows(rank, season) does,
       allows reads the rank and the season alone, and season.ts and
       farming.ts's grow clock read no temperature or weather for a crop;
    B  the page says only the season decides today, leaves the temperature
       and the weather as planned, and no longer says either decides.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const flat = (t) => t.replace(/\s+/g, ' ');

let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

// A: the server.
const season = read('game/gamemode/season.ts');
const allows = /function allows\(rank, season\) \{([\s\S]*?)\n  \}/.exec(season);
yes('A  allows(rank, season) stops every rank in winter and an expert or master crop in autumn',
  !!allows && /if \(season === 'winter'\) \{ return false; \}/.test(allows[1]) &&
  /if \(season === 'autumn'\) \{ return rank === 'novice' \|\| rank === 'advanced'; \}/.test(allows[1]));
yes('A  and reads nothing but the rank and the season', !!allows && !/temp|weather|warm|cold|interior|place/i.test(allows[1]));
const grown = /function grownMs\(from, to, rank\) \{([\s\S]*?)\n  \}/.exec(season);
yes('A  grownMs adds time only where allows says the crop grows', !!grown && /if \(allows\(rank, name\)\) \{ total \+= end - t; \}/.test(grown[1]));
yes('A  and reads no temperature or weather', !!grown && !/temp|weather|warm|cold/i.test(grown[1]));
const farming = read('game/gamemode/farming.ts');
const clock = /var S = g\.__thornswoodSeason;[\s\S]{0,400}?S\.grownMs\(plot\.at, Date\.now\(\), rank\)/.exec(farming);
yes('A  farming.ts grows a plot by S.grownMs', !!clock);
yes('A  and farming.ts reads no temperature or weather anywhere', !/__thornswoodTemperature|temperatureAt|weatherAt|\.exposure\(/.test(farming));

// B: the page.
const page = flat(read('docs/systems/classes/farmer.md'));
yes('B  the page says only the season decides whether a crop grows today',
  /Only the season decides whether a crop grows today\. The crop clock reads the season and nothing else: not the temperature, not the weather, and not the kind of place\./.test(page));
yes('B  and leaves the temperature and the weather as planned', /stop a crop is planned, not built\./.test(page));
yes('B  it no longer says a crop grows by the temperature, the weather and the kind of place',
  !/A crop grows or it does not by the temperature/.test(page));
yes('B  nor that spring, summer and autumn still need the temperature and the weather',
  !/still need the temperature and the weather/.test(page) &&
  /In spring, summer, and autumn a crop grows whatever the temperature and the weather/.test(page));
yes('B  the season table still says winter stops every rank and autumn an expert crop',
  /\| Autumn \| Novice and advanced\. An expert crop waits\./.test(page) && /\| Winter \| No rank\./.test(page));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
