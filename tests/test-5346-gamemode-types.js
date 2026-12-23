'use strict';
/*
  test-5346-gamemode-types.js

      node tests/test-5346-gamemode-types.js

  #5346. The gamemode's parts (game/gamemode/*.ts) are TypeScript, but the
  build only strips their types, so a type written in a part was never
  checked. scripts/dev/Check-GamemodeTypes.js runs the pinned compiler over
  them; this harness is how a pull request goes red on a type error.

    M  the real parts pass: main has no error from a written type
    T  a copy of the real parts with scratch parts added fails, naming each:
       a value of the wrong type, and a typed function called wrongly from
       an untyped part
    U  untyped JavaScript the parts are written in (a function reading
       arguments, a property set on {}) is left alone, and right types pass
    P  the compiler is pinned: the check refuses another version, and the
       CI install puts that same version where the check looks

  Needs typescript 7.0.2, from THORNSWOOD_TSC (scripts/dev/Install-HarnessTools.ps1
  sets it on a CI runner, from Install-Tsc.ps1's install) or gamemode-tsc in the temp folder. Without it this
  says SKIP and exits 2, which is never a pass. Read only: the copies are in
  the temp folder and removed after.
*/
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CHECK = path.join(ROOT, 'scripts', 'dev', 'Check-GamemodeTypes.js');
const SOURCE = path.join(ROOT, 'game', 'gamemode');
const TSC = process.env.THORNSWOOD_TSC
  || path.join(os.tmpdir(), 'gamemode-tsc', 'node_modules', 'typescript', 'bin', 'tsc');

let pass = 0, fail = 0;
function yes(what, ok, detail) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (detail ? '\n      ' + String(detail).trim().split('\n').slice(0, 8).join('\n      ') : '')); }
}
function run(args, env) {
  const r = spawnSync(process.execPath, [CHECK].concat(args || []), { encoding: 'utf8', env: Object.assign({}, process.env, env || {}) });
  return { code: r.status, out: String(r.stdout || '') + String(r.stderr || '') };
}

// A source folder of its own: the given parts, in that order.
function folder(work, name, parts) {
  const dir = path.join(work, name);
  fs.mkdirSync(dir);
  for (const p of parts) fs.writeFileSync(path.join(dir, p.name), p.text);
  fs.writeFileSync(path.join(dir, 'order.json'), JSON.stringify({ parts: parts.map((p) => p.name) }, null, 2) + '\n');
  return dir;
}
function realParts() {
  const order = JSON.parse(fs.readFileSync(path.join(SOURCE, 'order.json'), 'utf8')).parts;
  return order.map((name) => ({ name, text: fs.readFileSync(path.join(SOURCE, name), 'utf8') }));
}

function main() {
  if (!fs.existsSync(CHECK)) { yes('scripts/dev/Check-GamemodeTypes.js is there', false); return; }
  if (!fs.existsSync(TSC)) {
    console.log('SKIP  no TypeScript compiler at ' + TSC + ' (npm install --prefix '
      + path.join(os.tmpdir(), 'gamemode-tsc') + ' --no-save typescript@7.0.2, or set THORNSWOOD_TSC)');
    process.exitCode = 2;
    return 'skip';
  }
  const env = { THORNSWOOD_TSC: TSC };
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'test-5346-'));
  try {
    // ================================================================ M
    const main = run([], env);
    yes('M1 the real parts pass the check', main.code === 0 && /^PASS  /m.test(main.out), main.out);

    // ================================================================ T
    const seeded = folder(work, 'seeded', realParts().concat([
      { name: 'scratch-typed.ts', text:
        "var scratchCount: number = 'three';\n"
        + 'function scratchTwice(n: number): number { return n * 2; }\n' },
      { name: 'scratch-untyped.ts', text: "var scratchHalf = scratchTwice('four');\n" },
    ]));
    const t = run(['--source', seeded], env);
    yes('T1 a type error in a scratch part over the real parts fails the check', t.code === 1, t.out);
    yes('T2 it names the part, the line and the error: a string is not a number',
      /^FAIL  scratch-typed\.ts\(1,5\): error TS2322: /m.test(t.out), t.out);
    yes('T3 a typed function called wrongly from an untyped part fails there',
      /^FAIL  scratch-untyped\.ts\(1,\d+\): error TS2345: /m.test(t.out), t.out);
    yes('T4 and nothing in the real parts is named', !/^FAIL  (?!scratch-)[a-z0-9-]+\.ts\(/m.test(t.out), t.out);

    // ================================================================ U
    const loose = folder(work, 'loose', [
      { name: 'first.ts', text:
        'function say() { return Array.prototype.join.call(arguments, " "); }\n'
        + 'var bag = {};\n'
        + 'bag.coins = 3;\n'
        + 'say("a", bag.coins);\n'
        + 'mp.set(1, "x", require("fs"));\n' },
      { name: 'second.ts', text:
        'function weigh(n: number, unit: string): string { return n + unit; }\n'
        + 'var told: string = weigh(4, "kg") + say("b");\n' },
    ]);
    const u = run(['--source', loose], env);
    yes('U1 untyped JavaScript and right types pass', u.code === 0, u.out);
    yes('U2 and it counts the one part that carries types', /types written in 1 of the 2 parts/.test(u.out), u.out);

    // ================================================================ C
    // Both projects use the same compiler options. Simulate tsc rejecting
    // those options with the same diagnostic for either project.
    const broken = path.join(work, 'broken-tsc.js');
    fs.writeFileSync(broken, [
      "if (process.argv[2] === '--version') console.log('Version 7.0.2');",
      'else {',
      "  console.log(\"error TS5023: Unknown compiler option 'brokenOption'.\");",
      '  process.exitCode = 1;',
      '}',
    ].join('\n'));
    const c = run(['--source', loose], { THORNSWOOD_TSC: broken });
    yes('C1 the same config error in either project cannot be subtracted away',
      c.code === 2 && /^FAIL  .*error TS5023:/m.test(c.out) && !/^PASS  /m.test(c.out),
      'exit ' + c.code + '\n' + c.out);

    // ================================================================ P
    const fake = path.join(work, 'old-tsc.js');
    fs.writeFileSync(fake, "console.log('Version 5.9.3');\n");
    const p = run(['--source', loose], { THORNSWOOD_TSC: fake });
    yes('P1 a compiler of another version is refused, not used', p.code === 2 && /pinned to TypeScript 7\.0\.2/.test(p.out), p.out);
    const missing = run(['--source', loose], { THORNSWOOD_TSC: path.join(work, 'none', 'tsc') });
    yes('P2 no compiler at all is a SKIP with exit 2, never a pass', missing.code === 2 && /^SKIP  /m.test(missing.out), missing.out);
    // Install-HarnessTools.ps1 names the compiler in THORNSWOOD_TSC, and
    // Install-Tsc.ps1, which it runs, puts that version there.
    const install = fs.readFileSync(path.join(ROOT, 'scripts', 'dev', 'Install-HarnessTools.ps1'), 'utf8');
    const tscInstall = fs.readFileSync(path.join(ROOT, 'scripts', 'dev', 'Install-Tsc.ps1'), 'utf8');
    const check = fs.readFileSync(CHECK, 'utf8');
    const pinned = /const TYPESCRIPT = '([^']+)';/.exec(check);
    const installed = /\$TscVersion = '([^']+)'/.exec(tscInstall);
    yes('P3 the CI install puts the check\'s own pinned version in THORNSWOOD_TSC',
      !!pinned && !!installed && installed[1] === pinned[1] && /"typescript@\$TscVersion"/.test(tscInstall) &&
      /Install-Tsc\.ps1/.test(install) && /THORNSWOOD_TSC=/.test(install),
      'pinned ' + (pinned && pinned[1]) + ', Install-Tsc.ps1 installs ' + (installed && installed[1]));
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

try {
  if (main() !== 'skip') {
    console.log('');
    console.log(pass + ' passed, ' + fail + ' failed');
    process.exitCode = fail ? 1 : 0;
  }
} catch (e) {
  console.log('FAIL  the harness ran to the end: ' + String(e && e.stack || e).replace(/\n/g, '\n      '));
  process.exitCode = 1;
}
