'use strict';
/*
  test-merchant-roster-laid.js

      node tests/test-merchant-roster-laid.js

  The guild roster (game/data/merchant-roster.json, scripts/dev/MerchantRoster.py)
  over the NPC population the content build lays, game/data/npc-population.json.
  tests/merchant-roster-laid.py holds the checks; this hands it the laid
  population on stdin:

    R1  the roster applies over the population and keeps exactly 60 traders
    R2  the guild activation keeps 60, one of each role in each hold, and
        changes no row the roster does not name
    R3  a roster naming an actor the population lacks is refused, and
        nothing changes

  The population is not committed (#5191): it is the box's build of the
  content inputs, the roster among them. So these checks say something only
  over a build of this checkout's own inputs, and this is a gate content
  check (scripts/dev/Run-Gate.ps1 -Content): left out where the newest build
  is of older inputs, run by the merge release over the merge's own build.
  Until #9569 they were python unit tests in the build's tree checks, which
  ran them over main's build on every pull request, so a pull request that
  moved nine traders to Skyrim's own people failed them though the roster
  and the builder agreed.

  Prints a PASS or FAIL line per check and exits 1 when any fails.
*/
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const POPULATION = path.join(ROOT, 'game', 'data', 'npc-population.json');
const CHECKS = path.join(__dirname, 'merchant-roster-laid.py');

// Ends by setting process.exitCode, never by node's exit call (#6036).
function main() {
  if (!fs.existsSync(POPULATION)) {
    console.log('FAIL  the content build is not laid: no game/data/npc-population.json (scripts/release/Get-ContentBuild.ps1 lays it)');
    return 1;
  }
  const laid = fs.readFileSync(POPULATION, 'utf8');
  let run = null;
  for (const exe of ['python', 'py', 'python3']) {
    const p = spawnSync(exe, [CHECKS], { input: laid, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (!p.error) { run = p; break; }
  }
  if (!run) {
    console.log('FAIL  no python on this machine to run tests/merchant-roster-laid.py');
    return 1;
  }
  process.stdout.write(run.stdout);
  if (run.stderr) { process.stdout.write(run.stderr); }
  const lines = run.stdout.split(/\r?\n/);
  const fails = lines.filter((l) => l.startsWith('FAIL')).length;
  const passes = lines.filter((l) => l.startsWith('PASS')).length;
  if (run.status !== 0 || fails || passes !== 3) {
    if (!fails) { console.log('FAIL  tests/merchant-roster-laid.py ended with ' + run.status + ' after ' + passes + ' of 3 checks'); }
    return 1;
  }
  console.log(passes + ' passed, 0 failed');
  return 0;
}
process.exitCode = main();
