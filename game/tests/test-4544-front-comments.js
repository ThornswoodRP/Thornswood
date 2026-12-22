'use strict';
/*
  test-4544-front-comments.js

      node game\tests\test-4544-front-comments.js

  Issue #4544. Two comments in thornswood-front.js had stopped being true:
    A  the tree apply block said a test file in a session's scratch folder
       lifts it out by its markers, when the test that does is
       game/tests/test-1642-effects-restart.js, so somebody moving the
       markers had no way to find the test they would break;
    B  the frame cost comment said nineteen handlers run on sp.on('update')
       when there were forty-nine, so it understated the work done every
       frame. A count written into a comment goes stale as handlers are
       added, so the comment gives none.

  This checks, in every plugin in game/plugins, that each block between
  ">>> name: begin >>>" and "<<< name: end <<<" markers has both markers,
  says in the comment just above or just below its first marker which file
  lifts it out (the held down block said nothing, so it says now), and that the file
  named is in this repository and reads those same markers; that no plugin
  names a scratch folder; and that the frame cost comment gives no count of
  update handlers.

  Reads the files only. Under a second.
*/
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PLUGINS = path.join(ROOT, 'game', 'plugins');
const read = (p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + String(why).slice(0, 300) : '')); }
}

const plugins = fs.readdirSync(PLUGINS).filter((f) => f.endsWith('.js'));
yes('game/plugins holds plugins to read', plugins.length > 0);

// ---- A. every lifted block names a test that is here and reads it ----------
console.log('A. blocks lifted out by a test:');
let blocks = 0;
for (const name of plugins) {
  const text = read(path.join(PLUGINS, name));
  const lines = text.split('\n');
  const begin = /^\s*\/\/ >>> (.+): begin >>>\s*$/;
  lines.forEach((line, i) => {
    const m = begin.exec(line);
    if (!m) return;
    blocks++;
    const block = m[1];
    const where = name + ' "' + block + '" (line ' + (i + 1) + ')';
    yes(where + ' has its end marker', text.includes('// <<< ' + block + ': end <<<'));

    // The comment that closes on the line above the marker, or the one that
    // opens on the line below it.
    let comment = '';
    if (/\*\/\s*$/.test(lines[i - 1] || '')) {
      const before = lines.slice(0, i).join('\n');
      comment = before.slice(before.lastIndexOf('/*'));
    } else if (/^\s*\/\*/.test(lines[i + 1] || '')) {
      const after = lines.slice(i + 1).join('\n');
      comment = after.slice(0, after.indexOf('*/') + 2);
    }
    const named = /lifted out by\s+(\S+?),?\s/.exec(comment);
    yes(where + ' says which file lifts it out', !!named, comment.slice(-200));
    if (!named) return;
    const file = named[1];
    const full = path.join(ROOT, file);
    const here = !path.isAbsolute(file) && !file.includes('<') && fs.existsSync(full);
    yes(where + ' names ' + file + ', a file in this repository', here);
    if (!here) return;
    const test = read(full);
    yes(file + ' reads the "' + block + '" markers', test.includes('>>> ' + block + ': begin >>>') && test.includes('<<< ' + block + ': end <<<'));
  });
}
yes('the plugins hold lifted blocks, the tree apply one among them', blocks > 0
  && read(path.join(PLUGINS, 'thornswood-front.js')).includes('// >>> tree apply: begin >>>'));

// ---- no plugin names a scratch folder -------------------------------------
console.log('B. no scratch folders:');
for (const name of plugins) {
  const text = read(path.join(PLUGINS, name));
  const hit = /<scratchpad>|[\\/]scratchpad[\\/]/i.exec(text);
  yes(name + ' names no scratch folder', !hit, hit && text.slice(Math.max(0, hit.index - 80), hit.index + 80));
}

// ---- C. the frame cost comment gives no handler count ---------------------
console.log('C. the frame cost comment:');
const front = read(path.join(PLUGINS, 'thornswood-front.js'));
const updates = (front.match(/sp\.on\('update'/g) || []).length;
const at = front.indexOf("What both servers share is this plugin.");
yes('the frame cost comment is found', at >= 0);
const para = at < 0 ? '' : front.slice(at, front.indexOf('*/', at));
const NUMBER = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)(?:[- ]\w+)?\s+(?:update\s+)?handlers\b/i;
const counted = NUMBER.exec(para);
yes('it gives no count of the ' + updates + ' update handlers', !counted, counted && counted[0]);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
