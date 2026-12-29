'use strict';
/*
  test-4336-long-docs-contents.js

      node tests/test-4336-long-docs-contents.js

  #4336. A long doc with no contents and few headings means scrolling to
  find anything. Every Markdown page people write, in docs/ and at the top of
  the repo, that runs past LONG lines has a ## Contents before its first
  section, linking every ## heading on it, and none runs more than GAP lines
  without a heading. tests/doc-headings.js has the rule.

  A page a content builder writes is held to it by
  tests/test-6103-built-contents.js, and this harness opens none and names
  none. It did until 28 December 2026, and so the gate took it for a check of
  the content build: on a pull request or in the merge queue, over a build of
  other inputs, it was left for the release. Pages people had written broke the
  rule, merged that way, and stopped the Dev release.
  tests/test-3114-affected-harnesses.js holds that it is not left out again.

  A page that fails names each heading its Contents lacks, as the link to
  paste. Read only.
*/
const fs = require('fs');
const path = require('path');
const H = require('./doc-headings.js');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const built = H.builtPages(ROOT);
yes('scripts/mods/content-tables.json names the docs its builders write (' + built.length + ')', built.length > 0);
const files = H.pages(ROOT, (r) => H.isBuilt(built, r));
yes('the pages people write are found (' + files.length + ')', files.length > 100 && files.indexOf('Developer-Guide.md') >= 0);
for (const r of files) { H.checkPage(r, fs.readFileSync(path.join(ROOT, r), 'utf8'), yes); }

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
