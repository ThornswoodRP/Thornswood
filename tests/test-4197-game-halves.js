'use strict';
// test-4197-game-halves.js
//
//     node tests/test-4197-game-halves.js
//
// Issue #4197. About forty harnesses have a part that reads the game's own
// files: the Data folder and its load order, Thornswood-Last.esp made from
// its recipe, or the launcher's installed game. No gate or nightly machine
// has the game, so that part only ever ran its skip path, and nobody had
// written down how to run it where the game is. Three of them (1896, 1909
// and 502) did not even say SKIP, so the nightly counted them passed whole.
//
// tests/README.md "Parts that need the game's own files" now runs each of
// them, with the variables that point them at the game. This holds that:
//   1. every harness in its block is there, and can say SKIP, so a run
//      without the game is listed as skipped and never counted as checked;
//   2. every harness that reads one of the variables that point at the game,
//      or makes Thornswood-Last.esp, is in the block;
//   3. every such variable a listed harness reads is set in the block, and
//      the block sets none that no listed harness reads;
//   4. the readers work on planted text, so one that finds nothing fails.
// Read only.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function yes(what, ok) {
  if (ok) { passed++; console.log('PASS  ' + what); } else { failed++; console.log('FAIL  ' + what); }
}

const TITLE = "## Parts that need the game's own files";
// The variables a harness here reads to find the game, its records or the
// built server: the ones the section's block sets.
const GAME_VARS = ['THORNSWOOD_DATA', 'THORNSWOOD_PLUGINS', 'TS_DATA', 'TS_PLUGINS', 'GAME_DATA',
  'THORNSWOOD_GAME_DATA', 'SKYRIM_ESM', 'THORNSWOOD_GAME', 'THORNSWOOD_SERVER_DIST'];
// The folders the gate finds harnesses in.
const FOLDERS = ['tests', 'game/tests', 'launcher/tests', 'scripts/tests', 'site/tests', 'bot/tests', 'voice/tests'];

// The section's code blocks, as { harnesses, sets }.
function section(readme) {
  const at = readme.indexOf('\n' + TITLE + '\n');
  if (at < 0) return { harnesses: [], sets: [] };
  const rest = readme.slice(at + 1);
  const next = rest.indexOf('\n## ', 1);
  const text = next < 0 ? rest : rest.slice(0, next);
  const harnesses = [], sets = [];
  for (const block of text.match(/```[^\n]*\n[\s\S]*?```/g) || []) {
    for (const m of block.matchAll(/^(?:node|pwsh -NoProfile -File)\s+(\S+)/gm)) {
      const p = m[1].replace(/\\/g, '/');
      if (harnesses.indexOf(p) < 0) harnesses.push(p);
    }
    for (const m of block.matchAll(/^\$env:([A-Z_]+)\s*=/gm)) sets.push(m[1]);
  }
  return { harnesses, sets };
}

// The game variables a harness's source reads, from node or from pwsh.
function readsVars(src) {
  return GAME_VARS.filter((v) => new RegExp('process\\.env\\.' + v + '\\b|\\$env:' + v + '\\b').test(src));
}
// Whether it makes Thornswood-Last.esp through tests/last-plugin-made.js.
function makesLast(src) {
  return /require\([^)]*last-plugin-made(\.js)?['"]\)/.test(src) && /\.made\(\)/.test(src);
}
// Whether it can say SKIP: a line it prints that starts with SKIP, which is
// what the nightly counts as a check skipped.
function saysSkip(src) {
  return /['"`]SKIP {2}/.test(src);
}

const block = section(read('tests/README.md'));
yes('tests/README.md has "' + TITLE.slice(3) + '" running harnesses (' + block.harnesses.length + ')', block.harnesses.length >= 30);

// ---- 1. each one listed is there and can say SKIP ------------------------------
const listed = new Set(block.harnesses);
for (const p of block.harnesses) {
  const there = fs.existsSync(path.join(ROOT, p));
  yes(p + ' is there and can say SKIP for the part it cannot run', there && saysSkip(read(p)));
}

// ---- 2. every harness that reads the game is listed ------------------------------
const all = [];
for (const dir of FOLDERS) {
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) continue;
  for (const name of fs.readdirSync(full)) {
    if (/^test-[^/]+\.(js|ps1)$/.test(name)) all.push(dir + '/' + name);
  }
}
yes('harnesses found to look through (' + all.length + ')', all.length > 500);
const missing = all.filter((p) => p !== 'tests/test-4197-game-halves.js' && !listed.has(p) &&
  (readsVars(read(p)).length || makesLast(read(p))));
yes('every harness that reads a game variable or makes Thornswood-Last.esp is listed' +
  (missing.length ? ' (not: ' + missing.join(', ') + ')' : ''), missing.length === 0);

// ---- 3. the variables -------------------------------------------------------------
const set = new Set(block.sets);
const read_ = new Set();
for (const p of block.harnesses) {
  if (!fs.existsSync(path.join(ROOT, p))) continue;
  const src = read(p);
  for (const v of readsVars(src)) read_.add(v);
  if (makesLast(src)) read_.add('THORNSWOOD_DATA');
  const unset = readsVars(src).filter((v) => !set.has(v));
  if (unset.length) yes(p + ' reads ' + unset.join(', ') + ', which the block does not set', false);
}
yes('the block sets every game variable its harnesses read (' + [...read_].sort().join(', ') + ')',
  [...read_].every((v) => set.has(v)));
const unread = block.sets.filter((v) => !read_.has(v));
yes('and none that they do not read' + (unread.length ? ' (not read: ' + unread.join(', ') + ')' : ''), unread.length === 0);

// ---- 4. the readers on planted text ---------------------------------------------
const planted = '# T\n\n## Run by hand\n\n```\nnode tests/test-x.js\n```\n\n' + TITLE + '\n\n```\n$env:THORNSWOOD_DATA = \'C:\\D\'\nnode game/tests/test-a.js\npwsh -NoProfile -File tests\\test-b.ps1\n```\n\n## Next\n\n```\nnode tests/test-c.js\n```\n';
const pb = section(planted);
yes('planted: the section\'s harnesses and variables are read, and not the sections around it',
  pb.harnesses.join() === 'game/tests/test-a.js,tests/test-b.ps1' && pb.sets.join() === 'THORNSWOOD_DATA');
yes('planted: a harness reading THORNSWOOD_DATA from node or pwsh is found, and THORNSWOOD_DATA_X is not',
  readsVars('process.env.THORNSWOOD_DATA').join() === 'THORNSWOOD_DATA' &&
  readsVars('$env:THORNSWOOD_DATA').join() === 'THORNSWOOD_DATA' && readsVars('process.env.THORNSWOOD_DATA_X').length === 0);
yes('planted: one that makes Thornswood-Last.esp is found, and one that only borrows a reader from it is not',
  makesLast("const lp = require('../../tests/last-plugin-made.js');\nconst m = lp.made();") &&
  !makesLast("const { doorReferenceOverrides } = require('./last-plugin-made.js');"));
yes('planted: a SKIP line from node or pwsh counts, and an indented note does not',
  saysSkip("console.log('SKIP  no Data folder');") && saysSkip("Write-Host 'SKIP  no game'") &&
  !saysSkip("console.log('      not read again');"));

console.log('');
console.log(passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
