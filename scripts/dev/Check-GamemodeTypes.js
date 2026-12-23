'use strict';
// Check-GamemodeTypes.js: type checks the gamemode's TypeScript parts (#5346).
//
//   node scripts/dev/Check-GamemodeTypes.js                 the parts in game/gamemode
//   node scripts/dev/Check-GamemodeTypes.js --source <dir>  another source folder (a harness's)
//
// WHY. Since #5343 the gamemode is written as TypeScript parts that
// Build-Gamemode.js joins into game/gamemode.js, and the build only strips
// their types (scripts/dev/gamemode-source.js), so a type written in a part
// was never checked by anything.
//
// HOW. The pinned TypeScript compiler, tsc --noEmit, over every part in
// order.json order as one program of global scripts, which is what they
// are: no import, no export, one shared scope. It runs twice, over the parts
// and over the same parts with their types stripped the way the build strips
// them, which puts spaces where the types were, so every error keeps its file,
// line and column. An error the stripped run also reports does not come
// from any type written in a part; one that only the parts' run reports
// does, and fails this check.
//
// WHY NOT A LOOSER tsconfig. Measured on main 2a3b819 (7 Dec 2026): no part
// carries a type yet, and tsc over them with strict, noImplicitAny and
// every other strictness off still reports 3,576 errors. Every one is a rule
// for TypeScript files applied to plain JavaScript: a function that reads
// `arguments` takes no parameters to tsc (1,301), a property set on an object
// made as {} is not there (528), and mp, require, console and the timers are
// not declared (about 1,700). No compiler option turns those off for .ts
// files, so the line is drawn at the types themselves, which is the cause
// #5346 names.
//
// THE COMPILER. typescript 7.0.2, installed by scripts/dev/Install-HarnessTools.ps1
// on a CI runner and named in THORNSWOOD_TSC (its bin/tsc). Elsewhere it is
// looked for in gamemode-tsc under the temp folder:
//   npm install --prefix <temp>/gamemode-tsc --no-save typescript@7.0.2
// A compiler of any other version is refused. With none found this says
// SKIP and exits 2, which is never a pass.
//
// Exit 0 when no written type has an error, 1 when one does (each printed
// as FAIL with its part, line and column), 2 when it could not check.
// Read only: the stripped copies go to a folder of the temp folder that is
// removed after.
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { stripTypeScriptTypes } = require('node:module');
const source = require('./gamemode-source.js');

const TYPESCRIPT = '7.0.2';
// The options are what makes the parts one program of scripts for Node:
// the language Node runs, none of the browser's names, and no types from
// node_modules. Strictness stays at tsc's defaults; the two runs, not the
// options, are what leaves the untyped code alone.
const OPTIONS = { noEmit: true, target: 'es2024', lib: ['es2024'], types: [], skipLibCheck: true };

class Stop extends Error { constructor(message, code) { super(message); this.code = code; } }

function compiler() {
  const tsc = process.env.THORNSWOOD_TSC
    || path.join(os.tmpdir(), 'gamemode-tsc', 'node_modules', 'typescript', 'bin', 'tsc');
  if (!fs.existsSync(tsc)) {
    throw new Stop('SKIP  no TypeScript compiler at ' + tsc + ' (npm install --prefix '
      + path.join(os.tmpdir(), 'gamemode-tsc') + ' --no-save typescript@' + TYPESCRIPT + ', or set THORNSWOOD_TSC)', 2);
  }
  const v = spawnSync(process.execPath, [tsc, '--version'], { encoding: 'utf8' });
  if (v.error || v.status !== 0 || String(v.stderr || '').trim()) {
    throw new Stop('FAIL  tsc --version failed: ' + (v.error ? v.error.message
      : String(v.stderr || '').trim() || v.signal || 'exit ' + v.status), 2);
  }
  const said = String(v.stdout || '').trim();
  if (said !== 'Version ' + TYPESCRIPT) {
    throw new Stop('FAIL  ' + tsc + ' says "' + said + '", and the check is pinned to TypeScript ' + TYPESCRIPT, 2);
  }
  return tsc;
}

// tsc over the files of one folder, in the parts' order. Returns each error
// as "part(line,col): error TSn: message", the message's own lines joined.
function errorsOf(tsc, dir, parts, work, name) {
  const config = path.join(work, name + '.json');
  fs.writeFileSync(config, JSON.stringify({ compilerOptions: OPTIONS, files: parts.map((p) => path.join(dir, p)) }));
  const r = spawnSync(process.execPath, [tsc, '-p', config, '--pretty', 'false'], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.error) throw new Stop('FAIL  tsc did not run: ' + r.error.message, 2);
  const text = String(r.stdout || '');
  const stderr = String(r.stderr || '').trim();
  if (stderr || (r.status !== 0 && r.status !== 1 && r.status !== 2)) {
    throw new Stop('FAIL  tsc failed checking ' + name + ' (' + (r.signal || 'exit ' + r.status)
      + '): ' + (stderr || text).trim(), 2);
  }
  const inputs = new Set(parts.map((p) => path.resolve(dir, p)));
  const errors = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const m = /^(.*?)\((\d+),(\d+)\): error (TS\d+): (.*)$/.exec(line);
    if (m && inputs.has(path.resolve(m[1]))) {
      errors.push(path.basename(m[1]) + '(' + m[2] + ',' + m[3] + '): error ' + m[4] + ': ' + m[5]);
      continue;
    }
    if (!m && /^\s/.test(line) && errors.length) { errors[errors.length - 1] += ' ' + line.trim(); continue; }
    // Only errors in the requested parts can enter the baseline. Config
    // diagnostics can have a location too, but it won't be in a part.
    throw new Stop('FAIL  tsc could not check ' + name + ': ' + line.trim(), 2);
  }
  if (r.status !== 0 && !errors.length) throw new Stop('FAIL  tsc ended with ' + r.status + ' and printed no error', 2);
  return errors;
}

function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf('--source');
  if (args.length && !(args.length === 2 && at === 0)) throw new Stop('unknown arguments: ' + args.join(' '), 2);
  const dir = at === 0 ? path.resolve(args[1]) : source.SOURCE;
  const parts = source.order(dir);
  const tsc = compiler();
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'gamemode-types-'));
  try {
    const stripped = path.join(work, 'stripped');
    fs.mkdirSync(stripped);
    let typed = 0;
    for (const p of parts) {
      const text = fs.readFileSync(path.join(dir, p), 'utf8');
      let bare;
      try { bare = stripTypeScriptTypes(text, { mode: 'strip' }); }
      catch (e) { throw new Stop('FAIL  ' + p + ': ' + String(e.message).split('\n')[0], 1); }
      if (bare !== text) typed++;
      fs.writeFileSync(path.join(stripped, p), bare);
    }
    const untyped = new Set(errorsOf(tsc, stripped, parts, work, 'stripped'));
    const found = errorsOf(tsc, dir, parts, work, 'parts').filter((e) => !untyped.has(e));
    for (const e of found) console.log('FAIL  ' + e);
    if (found.length) {
      console.log('FAIL  ' + found.length + ' error(s) from types written in the parts of ' + path.relative(source.ROOT, dir).split(path.sep).join('/')
        + ' (TypeScript ' + TYPESCRIPT + ')');
      return 1;
    }
    console.log('PASS  the types written in ' + typed + ' of the ' + parts.length + ' parts in '
      + path.relative(source.ROOT, dir).split(path.sep).join('/') + ' check with TypeScript ' + TYPESCRIPT);
    return 0;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

try {
  process.exitCode = main();
} catch (e) {
  if (e.message) console.log(/^(SKIP|FAIL)  /.test(e.message) ? e.message : 'FAIL  ' + e.message);
  process.exitCode = e instanceof Stop ? e.code : 1;
}
