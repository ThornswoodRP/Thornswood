'use strict';
/*
  test-4854-backup-tasks.js

      node tests/test-4854-backup-tasks.js

  #4854. scripts/vps/Backup-Server.ps1's "What it takes" said "the three
  scheduled tasks", while the code below it has, since 23 September, taken
  every task whose name begins Thornswood (the box runs six) and printed how
  many. Someone reading the header before a move would expect three files and
  think the backup was missing some. The header now says what the code does.

    A  the header names every Thornswood task, and that the run prints the count;
    B  the code takes every task whose name begins Thornswood, and prints the count;
    C  the header gives no number of tasks; the check sees the old line.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'vps', 'Backup-Server.ps1'), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

const takes = (/What it takes:([\s\S]*?)What it leaves:/.exec(src) || ['', ''])[1].replace(/\s+/g, ' ');
yes('A  the header names every task whose name begins Thornswood',
  /the scheduled tasks every task whose name begins Thornswood, exported as xml/.test(takes));
yes('A  and says the run prints how many it found', /the run prints how many it found/.test(takes));

yes('B  the code lists every task whose name is like Thornswood*', /\$_\.TaskName -like 'Thornswood\*'/.test(src));
yes('B  and prints the count', /'tasks     ' \+ `\$tasks\.Count \+ ' scheduled task\(s\) whose name begins Thornswood'/.test(src));

const NUMBER = /\b(?:\d+|one|two|three|four|five|six|seven|eight) scheduled tasks\b/i;
yes('C  the header gives no number of tasks', takes.length > 0 && !NUMBER.test(takes), (NUMBER.exec(takes) || [''])[0]);
yes('C  the check sees the old line', NUMBER.test('the three scheduled tasks   exported as xml'));

// The nightly log describes the next step, without promising it has finished (#5965).
const nightly = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'vps', 'vps-nightly-backup.ps1'), 'utf8');
const finish = nightly.slice(nightly.lastIndexOf('if ($Plain) {')).split('} else {');
yes('D  a plain copy stays on the box', /Note .*stays on the box/.test(finish[0]) && !/Send-Backups/.test(finish[0]));
yes('D  encrypted copies go to the Oracle VM and Google Drive after this task ends',
    /Note .*After the task ends.*Send-Backups\.ps1.*Oracle VM.*Google Drive/.test(finish[1]));
yes('D  the nightly no longer sends staff to the old backup pull', !nightly.includes('Fetch-Backups.ps1'));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
