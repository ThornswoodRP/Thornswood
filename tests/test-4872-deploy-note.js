'use strict';
/*
  test-4872-deploy-note.js

      node tests/test-4872-deploy-note.js

  #4872. Grant-BoxAccess.ps1 warns "-MakeKey makes a key here, for the cloud
  environment; it is named <name>" for any -MakeKey run that is not
  -NoticesOnly and not named cloud. A -Deploy key never goes to the cloud
  environment: it goes into a GitHub environment (-ToEnvironment) or into
  deploy-access.txt for a runner on the box. So the release desk's run,
  -Name desk -Deploy -MakeKey -ToEnvironment desk, was told its key was for
  the cloud environment.

    A  the key's ends, read from the script: -ToEnvironment, then -Deploy,
       then -NoticesOnly, and cloud-access.txt only when none of them;
    B  the warning, run in PowerShell for every set of switches the script
       takes, shows exactly when the key goes to cloud-access.txt under a
       name other than cloud;
    C  the check sees the old line.

  Read only; it runs one if-condition from the script, not the script.
*/
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'scripts/vps/Grant-BoxAccess.ps1'), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

// ---- A: where the key goes --------------------------------------------------
const chain = /\n        if \(\$ToEnvironment\) \{[\s\S]*?\n        \} elseif \(\$Deploy\) \{[\s\S]*?deploy-access\.txt[\s\S]*?\n        \} elseif \(\$NoticesOnly\) \{[\s\S]*?notice-access\.txt[\s\S]*?\n        \} else \{[\s\S]*?cloud-access\.txt/.test(src);
yes('A  the key goes to a GitHub environment, deploy-access.txt, notice-access.txt, or else cloud-access.txt, in that order', chain);
yes('A  -ToEnvironment is refused without -Deploy', /if \(\$ToEnvironment -and -not \$Deploy\) \{ Die /.test(src));

// ---- B: the warning ---------------------------------------------------------
const line = (/^if \((.*)\) \{ Say "  -MakeKey makes a key here, for the cloud environment; it is named \$Name\." 'Yellow' \}$/m.exec(src) || [])[1];
yes('B  the warning is found', !!line);

function warns(cond) {
  const cases = [];
  for (const MakeKey of [0, 1]) for (const NoticesOnly of [0, 1]) for (const Deploy of [0, 1]) for (const ToEnv of [0, 1]) for (const Name of ['cloud', 'desk', 'djinn']) {
    if (ToEnv && !Deploy) { continue; }          // refused before it
    if (NoticesOnly && Deploy) { continue; }     // the script takes one kind of key
    cases.push({ MakeKey, NoticesOnly, Deploy, ToEnv, Name });
  }
  const ps = cases.map((c) => '$MakeKey=$' + !!c.MakeKey + ';$NoticesOnly=$' + !!c.NoticesOnly + ';$Deploy=$' + !!c.Deploy +
    ';$ToEnvironment=' + (c.ToEnv ? "'desk'" : "''") + ";$Name='" + c.Name + "';if (" + cond + ") { 'R:1' } else { 'R:0' }").join('\n');
  let out = '';
  for (const exe of ['pwsh', 'powershell']) {
    const r = cp.spawnSync(exe, ['-NoProfile', '-NonInteractive', '-Command', '-'], { input: ps, encoding: 'utf8' });
    if (r.status === 0) { out = r.stdout; break; }
  }
  // Read the answers, not the terminal codes pwsh may write around them.
  const got = (out.match(/R:[01]/g) || []).map((m) => m.slice(2));
  return cases.map((c, i) => ({ c, got: got[i] === '1' }));
}

function wrongFor(cond) {
  return warns(cond).filter(({ c, got }) => got !== (!!c.MakeKey && !c.ToEnv && !c.Deploy && !c.NoticesOnly && c.Name !== 'cloud'));
}
if (line) {
  const wrong = wrongFor(line);
  yes('B  it shows exactly when the key goes to cloud-access.txt under another name', wrong.length === 0,
    wrong.map(({ c }) => JSON.stringify(c)).join('; '));
  const desk = warns(line).find(({ c }) => c.MakeKey && c.Deploy && c.ToEnv && c.Name === 'desk');
  yes('B  the release desk\'s run is not told its key is for the cloud environment', !!desk && desk.got === false);
}

// ---- C: the old line --------------------------------------------------------
const OLD = "$MakeKey -and -not $NoticesOnly -and $Name -ne 'cloud'";
yes('C  the old condition is gone', line !== OLD);
yes('C  the check sees it', wrongFor(OLD).length > 0);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
