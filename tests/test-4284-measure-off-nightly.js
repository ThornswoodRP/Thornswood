'use strict';
/*
  test-4284-measure-off-nightly.js

      node tests/test-4284-measure-off-nightly.js

  #4284. scripts\tests\test-2932-ssh-proxy-speed.ps1 was a one-time
  measurement for #2932, not a check. It was off the gate, but every
  test-*.ps1 in a product's tests folder is a harness (Harness-Files.ps1), so
  the nightly ran it every night: a throwaway sshd, a 32 MB file and sixteen
  copies, red whenever ssh was missing. It is now
  scripts\dev\Measure-SshProxySpeed.ps1, run by hand.

    A  no harness name is left for it: nothing in a harness folder is named
       for the measurement, and gate-excluded.txt has no line for it;
    B  the measurement is in scripts\dev under a name Harness-Files.ps1 does
       not take, and its help says how it is run and that no harness runs it;
    C  scripts\README.md lists it by its synopsis;
    D  the bridge's own check, test-2932-bridge-throughput.js, is still a
       harness;
    E  the check sees the old state.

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

// The harness folders, as Harness-Files.ps1 finds them: tests\ and every
// top folder's own tests\, but for the ones it passes over.
const SKIP = (/\$script:HarnessSkipTop = @\(([^)]*)\)/.exec(read('scripts/dev/Harness-Files.ps1')) || ['', ''])[1]
  .split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
const isHarness = (n) => /^test-.*\.(js|ps1)$/.test(n);
function harnesses() {
  const out = [];
  for (const f of fs.readdirSync(path.join(ROOT, 'tests'))) if (isHarness(f)) out.push(f);
  for (const d of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (!d.isDirectory() || SKIP.includes(d.name)) continue;
    const t = path.join(ROOT, d.name, 'tests');
    if (!fs.existsSync(t)) continue;
    for (const f of fs.readdirSync(t)) if (isHarness(f)) out.push(d.name + '/tests/' + f);
  }
  return out;
}
const MEASURE = /ssh-proxy-speed/i;
const all = harnesses();
yes('Harness-Files.ps1 passes over the folders it names (' + SKIP.join(', ') + ')', SKIP.includes('tests') && SKIP.includes('node_modules'));

// ---- A ----------------------------------------------------------------------
const left = all.filter((n) => MEASURE.test(n));
yes('A  no harness is named for the ssh proxy measurement (' + all.length + ' harnesses)', all.length > 500 && left.length === 0, left.join(', '));
const excluded = read('tests/gate-excluded.txt');
yes('A  and gate-excluded.txt has no line for it', !MEASURE.test(excluded));

// ---- B ----------------------------------------------------------------------
const F = 'scripts/dev/Measure-SshProxySpeed.ps1';
const there = fs.existsSync(path.join(ROOT, F));
yes('B  ' + F + ' is there, under a name no harness folder takes', there && !isHarness(path.basename(F)));
const help = there ? read(F).split('#>')[0] : '';
yes('B  its help says how it is run, by hand', /\.SYNOPSIS/.test(help) &&
  /pwsh -NoProfile -File \.\\scripts\\dev\\Measure-SshProxySpeed\.ps1/.test(help) && /Run it by hand/.test(help));
yes('B  and that no harness runs it, the gate and the nightly included', /no harness runs it, the gate and the nightly\s+included/.test(help));
yes('B  it still measures the three ways and says NOT RUN off Windows', there &&
  /connect\.js/.test(read(F)) && /relay\.js/.test(read(F)) && /NOT RUN {2}this measures Windows/.test(read(F)));

// ---- C ----------------------------------------------------------------------
yes('C  scripts/README.md lists it', /^\| \[dev\/Measure-SshProxySpeed\.ps1\]\(dev\/Measure-SshProxySpeed\.ps1\) \| Times copies by Windows' own scp/m.test(read('scripts/README.md')));

// ---- D ----------------------------------------------------------------------
yes('D  test-2932-bridge-throughput.js is still a harness', all.includes('scripts/tests/test-2932-bridge-throughput.js'));

// ---- E ----------------------------------------------------------------------
yes('E  the check sees the old harness', ['scripts/tests/test-2932-ssh-proxy-speed.ps1'].filter((n) => MEASURE.test(n) && isHarness(path.basename(n))).length === 1);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
