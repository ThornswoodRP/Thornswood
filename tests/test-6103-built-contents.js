'use strict';
/*
  test-6103-built-contents.js

      node tests/test-6103-built-contents.js

  #6103. The pages the content builders write had no ## Contents and one
  long table each: docs/systems/cut-items.md ran 3,429 lines and
  docs/NPC-POPULATION.md 1,981 lines without a heading, past the 150 that
  tests/doc-headings.js holds every page to, and tests/test-4336-long-docs-contents.js
  skipped them. Each builder now writes its pages through one layout,
  scripts/dev/DocSections.js for the Node builders and
  scripts/dev/doc_sections.py for the Python one.

    A  the two layouts give the same page, byte for byte, on fixtures and on
       the committed built pages, and the committed pages are already laid
       out (the layout leaves them as they are);
    B  the layout splits a long table or list into parts under headings
       named for their rows, so no stretch runs past GAP, and opens a page
       past LONG with a ## Contents; a short page is left alone;
    C  its numbers are doc-headings.js's, in both layouts;
    D  every builder writes its pages through it: Write-CutItems.js,
       Write-SystemLists.js, Check-Makers.js (the page it compares) and
       Build-NpcPopulation.py (both pages), and the NPC page groups its
       places by hold;
    E  the harnesses that run a builder in a copy copy the layout with it;
    F  every built page on disk keeps the rule of doc-headings.js. The ones
       left out of git are there once a content build is laid.

  Read only; it runs Python on fixtures in a temporary folder.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const D = require(path.join(ROOT, 'scripts', 'dev', 'DocSections.js'));
const H = require('./doc-headings.js');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

// The longest stretch of lines between two headings, outside code fences.
function gap(md) {
  let fence = false, last = 0, most = 0;
  md.split('\n').forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; return; }
    if (!fence && /^#{1,6}\s/.test(l)) { most = Math.max(most, i - last); last = i; }
  });
  return Math.max(most, md.split('\n').length - last);
}

// Fixtures.
const table = (n, name) => ['| Name | Count |', '|---|---:|']
  .concat(Array.from({ length: n }, (_, i) => '| ' + (name || 'Row ' + String(i).padStart(3, '0')) + ' | ' + i + ' |'));
const fixtures = {
  short: ['# Short', '', '## One', '', 'Some text.', ''].concat(table(20)).join('\n') + '\n',
  longTable: ['# Long', '', 'Intro.', '', '## Rows', ''].concat(table(300)).concat(['', '## After', '', 'End.']).join('\n') + '\n',
  sameName: ['# Same', '', '## Ground', ''].concat(table(250, 'open ground in Tamriel')).join('\n') + '\n',
  longList: ['# List', '', '## Items', ''].concat(Array.from({ length: 260 }, (_, i) => '- Item ' + String(i).padStart(3, '0') + ' (note)')).join('\n') + '\n',
  fenced: ['# Fenced', '', '## Code', '', '```'].concat(table(200)).concat(['```', '']).join('\n'),
  hasContents: ['# Has', '', '## Contents', '', '- [Rows](#rows)', '', '## Rows', ''].concat(table(400)).join('\n') + '\n',
  deep: ['# Deep', '', '## Top', '', '### Inner', ''].concat(table(130)).join('\n') + '\n',
  crlf: ['# CRLF', '', '## Rows', ''].concat(table(10)).join('\r\n') + '\r\n'
};
const pages = ['docs/NPC-POPULATION.md', 'docs/systems/cut-items.md', 'docs/systems/merchant-traders.md'];

// The Python layout of each input, in one run.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-6103-'));
let py = null;
try {
  const inputs = Object.assign({}, fixtures);
  pages.forEach((p) => { inputs[p] = read(p); });
  fs.writeFileSync(path.join(tmp, 'in.json'), JSON.stringify(inputs));
  const code = 'import json, sys\nsys.path.insert(0, sys.argv[1])\nfrom doc_sections import layout, LONG, GAP, CHUNK\n' +
    'd = json.load(open(sys.argv[2], encoding="utf-8"))\n' +
    'out = {k: layout(v) for k, v in d.items()}\nout["__numbers"] = [LONG, GAP, CHUNK]\n' +
    'open(sys.argv[3], "w", encoding="utf-8").write(json.dumps(out))\n';
  fs.writeFileSync(path.join(tmp, 'run.py'), code);
  for (const exe of ['python3', 'python', 'py']) {
    const r = cp.spawnSync(exe, ['-I', path.join(tmp, 'run.py'), path.join(ROOT, 'scripts', 'dev'), path.join(tmp, 'in.json'), path.join(tmp, 'out.json')], { encoding: 'utf8' });
    if (r.status === 0) { py = JSON.parse(fs.readFileSync(path.join(tmp, 'out.json'), 'utf8')); break; }
  }
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

// A: the same page from both, and the committed pages already laid out.
yes('A  Python ran doc_sections.py', py !== null);
for (const k of Object.keys(fixtures)) {
  yes('A  both layouts give the same page for the ' + k + ' fixture', py && py[k] === D.layout(fixtures[k]));
}
for (const p of pages) {
  const text = read(p);
  yes('A  ' + p + ' is already laid out, in JS', D.layout(text) === text);
  yes('A  and in Python', py && py[p] === text);
}

// B: what the layout does.
const lt = D.layout(fixtures.longTable);
yes('B  a 300-row table is split into parts under ### headings, ' + gap(lt) + ' lines at most without one',
  /^### Row 000 to Row 099$/m.test(lt) && /^### Row 200 to Row 299$/m.test(lt) && gap(lt) <= D.GAP);
yes('B  each part repeats the table head', (lt.match(/^\| Name \| Count \|$/gm) || []).length === 3);
yes('B  every row is still there, once', table(300).slice(2).every((r) => lt.split('\n').filter((l) => l === r).length === 1));
yes('B  the page opens with a ## Contents linking each ## heading, before the first',
  /^## Contents\n\n- \[Rows\]\(#rows\)\n- \[After\]\(#after\)\n\n## Rows$/m.test(lt) && lt.indexOf('## Contents') < lt.indexOf('## Rows'));
const sn = D.layout(fixtures.sameName);
yes('B  parts whose rows share one name say which part they are',
  /^### open ground in Tamriel, part 1 of 3$/m.test(sn) && /^### open ground in Tamriel, part 3 of 3$/m.test(sn));
const ll = D.layout(fixtures.longList);
yes('B  a long list is split the same way, named by the text before " ("', /^### Item 000 to Item 086$/m.test(ll) && gap(ll) <= D.GAP);
yes('B  a page under LONG lines with short tables is left as it is', D.layout(fixtures.short) === fixtures.short);
yes('B  a table in a code fence is left as it is', D.layout(fixtures.fenced) === fixtures.fenced);
yes('B  a page that has a ## Contents gets no second one', (D.layout(fixtures.hasContents).match(/^## Contents$/gm) || []).length === 1);
yes('B  a part under a ### heading gets a #### heading', /^#### Row 000 to Row 064$/m.test(D.layout(fixtures.deep)));
yes('B  CRLF comes out as LF', D.layout(fixtures.crlf) === fixtures.crlf.replace(/\r\n/g, '\n'));

// C: the numbers.
yes('C  DocSections.js holds pages to doc-headings.js\'s LONG and GAP (' + D.LONG + ', ' + D.GAP + ')',
  D.LONG === H.LONG && D.GAP === H.GAP);
yes('C  doc_sections.py has the same LONG, GAP and CHUNK', py && JSON.stringify(py.__numbers) === JSON.stringify([D.LONG, D.GAP, D.CHUNK]));
yes('C  a part (CHUNK rows, a heading and the table head) fits under GAP', D.CHUNK + 4 <= D.GAP);

// D: every builder writes through it.
const cut = read('scripts/dev/Write-CutItems.js');
yes('D  Write-CutItems.js writes cut-items.md through layout()',
  /require\('\.\/DocSections\.js'\)/.test(cut) && /writeFileSync\(path\.join\(dir, 'cut-items\.md'\), layout\(md\)/.test(cut));
const lists = read('scripts/dev/Write-SystemLists.js');
yes('D  Write-SystemLists.js writes every page through layout()',
  /require\('\.\/DocSections\.js'\)/.test(lists) && /function write\(file, body\) \{[^}]*layout\(body\)/.test(lists));
const makers = read('scripts/dev/Check-Makers.js');
yes('D  Check-Makers.js writes and compares who-makes-it.md through layout()',
  /require\('\.\/DocSections\.js'\)/.test(makers) && /const want = layout\(page\(result\)\)/.test(makers));
const npc = read('scripts/dev/Build-NpcPopulation.py');
yes('D  Build-NpcPopulation.py writes NPC-POPULATION.md and merchant-traders.md through layout()',
  /^from doc_sections import layout$/m.test(npc) && /page = layout\('\\n'\.join\(lines\) \+ '\\n'\)/.test(npc) &&
  /output\.write\(layout\('\\n'\.join\(lines\) \+ '\\n'\)\)/.test(npc));
const pop = read('docs/NPC-POPULATION.md');
const holds = (pop.match(/^\| ([^|]+) \| [\d,]+ \|$/gm) || []).map((l) => l.split('|')[1].trim());
yes('D  the NPC page has a ### heading for each hold in its hold table (' + holds.length + ')',
  holds.length > 5 && holds.every((h) => new RegExp('^### ' + h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'm').test(pop)));
yes('D  and the built pages run no more than GAP lines without a heading (' + pages.map((p) => gap(read(p))).join(', ') + ')',
  pages.every((p) => gap(read(p)) <= D.GAP));

// E: the harnesses.
for (const f of ['game/tests/test-1714-cut-file.js', 'game/tests/test-1766-fishing-mod-poles.js',
  'game/tests/test-1590-hunter-lists.js', 'game/tests/test-3132-makers.js', 'game/tests/test-4398-fishing-pages.js']) {
  yes('E  ' + f + ' copies DocSections.js with the builder', /DocSections\.js/.test(read(f)));
}

// F: the rule itself, on every built page that is here.
const built = H.builtPages(ROOT);
const here = H.pages(ROOT, () => false).filter((p) => H.isBuilt(built, p));
yes('F  the committed built pages are among the ' + here.length + ' here', pages.every((p) => here.indexOf(p) >= 0));
for (const p of here) { H.checkPage(p, read(p), (what, ok) => yes('F  ' + what, ok)); }

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
