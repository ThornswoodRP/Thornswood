// test-7112-regression-asks.js
//
// The rules and the pull request template ask a fix for something that used
// to work to name the change that broke it, with the last build where it
// worked and the first where it did not, and to carry a harness for that case.
//
// WHY THIS EXISTS. Issue #7112: the creation hall face menu showed the
// character's back (#6979) because fork #170 on 17 Nov unpaused every menu.
// The earlier report of it (#6591) was answered with a different fix, and
// fork #188 was a second fix on a wrong cause. Nothing asked a fix for a
// regression to name the change that broke it, so fixes landed on top of
// the cause and the cause came back.
//
// This fails when docs/guide/rules.md, "Fix the cause, no band-aids", or
// .github/pull_request_template.md stops asking for any of the three: the
// last good build, the first bad build and the change that broke it, or the
// harness that fails on the first bad build.
//
//     node tests/test-7112-regression-asks.js
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..'); // the tests are in tests\, the repository is one folder up
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function read(rel) { return fs.readFileSync(path.join(REPO_DIR, rel), 'utf8').replace(/^﻿/, '').replace(/\r/g, ''); }
// Words wrapped over lines read as one line.
function flat(text) { return text.replace(/\s+/g, ' '); }

// ------------------------------------------------------------ the rules
const rules = read('docs/guide/rules.md');
const sec = /\n## Fix the cause, no band-aids\n([\s\S]*?)(\n## |$)/.exec(rules);
yes('docs/guide/rules.md has "Fix the cause, no band-aids"', sec !== null);
const fix = flat(sec ? sec[1] : '');
const ask = /When something used to work and stopped[^.]*\.[^.]*\./.exec(fix);
yes('A  it says what a fix for something that used to work names', ask !== null);
const said = ask ? ask[0] : '';
yes('A  the last build where it worked', /last build where it worked/.test(said));
yes('A  the first build where it did not', /first build where it did not/.test(said));
yes('A  the change between them that broke it', /between them that broke it/.test(said));
yes('B  the fix carries a harness that fails on the first bad build',
    /carries a harness[^.]*fails on the first bad build/.test(fix));

// ------------------------------------------------------------ the template
const tpl = read('.github/pull_request_template.md');
const what = /## What changed\n([\s\S]*?)\n## /.exec(tpl);
yes('the template has its "What changed" part', what !== null);
const whatText = flat(what ? what[1] : '');
yes('C  "What changed" asks for the last build where it worked, the first where it did not and the change that broke it',
    /used to work, name the last build where it worked, the first where it did not, and the change between them that broke it/.test(whatText));

const read4 = /### Before asking for a read\n([\s\S]*?)(\n#{2,3} |$)/.exec(tpl);
yes('the template has its "Before asking for a read" list', read4 !== null);
const box = (read4 ? read4[1] : '').split('\n').filter(function (l) { return /^- \[ \] .*used to work/.test(l); });
yes('D  one line of that list is for a fix of something that used to work', box.length === 1);
const line = box[0] || '';
yes('D  that line asks for the last good build, the first bad build and the change that broke it',
    /last build where it worked/.test(line) && /first where it did not/.test(line) && /change that broke it/.test(line));
yes('D  and for a harness that fails on that first bad build', /harness that fails on that first bad build/.test(line));
yes('D  and points at the rule', /docs\/guide\/rules\.md, "Fix the cause, no band-aids"/.test(line));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
