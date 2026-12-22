'use strict';
/*
  test-4850-fetch-time.js

      node tests/test-4850-fetch-time.js

  #4850. scripts/vps/Fetch-Backups.ps1 said -Schedule runs "every day at
  04:15, an hour after the box takes one". That held for the box's old 03:15
  start. Install-Backup.ps1 now starts it at 08:15 UTC, so on
  Patrick's Mountain-time PC the gap is two hours in summer and three in
  winter. The help now gives the fetch's time on the machine's own clock, and
  the box's backup time and the gap as worked out here from the two scripts'
  defaults, so a change to either turns this red until the words follow.

    A  the fetch's default time and the box's backup time, read from the scripts;
    B  the help says the fetch's time, the box's time in UTC and in Mountain
       time, and the gap, each as worked out from A;
    C  the check sees the old line.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

const fetch = read('scripts/vps/Fetch-Backups.ps1');
const box = read('scripts/deploy/Install-Backup.ps1');
const at = (/\[string\]\$At\s*= '(\d\d):(\d\d)'/.exec(fetch) || []).slice(1).map(Number);
const boxAt = (/\[string\]\$At\s*= '(\d\d):(\d\d)Z'/.exec(box) || []).slice(1).map(Number);
yes('A  the fetch\'s default time is read (' + at.join(':') + ')', at.length === 2);
yes('A  the box\'s backup time in UTC is read (' + boxAt.join(':') + ')', boxAt.length === 2);

const clock = (h, m) => ((h % 12) || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' AM' : ' PM');
// The box's time in Mountain time on a summer and a winter day.
function mountain(day) {
  const d = new Date(Date.UTC(2026, day === 'summer' ? 6 : 0, 15, boxAt[0], boxAt[1]));
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Denver', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const h = Number(parts.find((p) => p.type === 'hour').value), m = Number(parts.find((p) => p.type === 'minute').value);
  return { h, m };
}
const summer = mountain('summer'), winter = mountain('winter');
const gap = (b) => ((at[0] * 60 + at[1]) - (b.h * 60 + b.m) + 1440) % 1440 / 60;
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
const help = fetch.split('#>')[0].replace(/\s+/g, ' ');

yes('B  the help gives the fetch\'s time on the machine\'s clock (' + clock(at[0], at[1]) + ')',
  help.includes('every day at ' + clock(at[0], at[1]) + ' on this machine\'s clock'));
yes('B  and the box\'s backup time in UTC', help.includes('The box takes its backup at ' + String(boxAt[0]).padStart(2, '0') + ':' + String(boxAt[1]).padStart(2, '0') + ' UTC (Install-Backup.ps1)'));
yes('B  and in Mountain time, summer and winter (' + clock(summer.h, summer.m) + ', ' + clock(winter.h, winter.m) + ')',
  help.includes('which is ' + clock(summer.h, summer.m) + ' Mountain time in summer and ' + clock(winter.h, winter.m) + ' in winter'));
yes('B  and the gap (' + gap(summer) + ' and ' + gap(winter) + ' hours)',
  Number.isInteger(gap(summer)) && Number.isInteger(gap(winter)) &&
  help.includes('the fetch comes ' + WORDS[gap(summer)] + ' hours after it in summer and ' + WORDS[gap(winter)] + ' in winter'));

const OLD = /an hour after the box takes one/;
yes('C  the old line is gone', !OLD.test(help));
yes('C  the check sees it', OLD.test('every day at 04:15, an hour after the box takes one'));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
