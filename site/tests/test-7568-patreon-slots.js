/*
  test-7568-patreon-slots.js

      node site\tests\test-7568-patreon-slots.js

  Issue #7568. The Patreon tiers promise one, two and four character slots
  on top of the two everybody gets (docs/PATREON.md, the words pasted into
  Patreon), but the site put every tier on slots3, so a Talos Worshiper got
  three slots, not four, and a Thalmor Boot-Licker three, not six.

  Against the real site/lib copied into a temp folder, loaded in a child
  process with a config.json of its own:

    A  with the default lists: nobody's roles give two, Milk Drinker three,
       Talos Worshiper four, Thalmor Boot-Licker six, a Gamemaster three,
       staff in the game three, and staff with a tier what the tier gives;
       somebody with two tiers gets the larger;
    B  a config.json that still holds the slots3 written before #7568 (every
       tier on it) gives the same counts, as each person gets the most any
       of their roles gives;
    C  docs/PATREON.md promises one, two and four extra slots for the three
       tiers, which is what A holds the site to, so a change to either side
       shows here;
    D  Set-DiscordLogin.ps1 can write slots4 and slots6, the lists the site
       reads.

  Read only apart from its own temp folder.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const SITE = path.join(__dirname, '..');
const REPO = path.join(SITE, '..');

let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + String(why).slice(0, 800) : '')); }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-7568-'));
let n = 0;
/* A site folder of its own with the whole of lib, the real public folder
   linked in, and config.json as given. */
function site(config) {
  const root = path.join(tmp, 'site' + (n++));
  fs.cpSync(path.join(SITE, 'lib'), path.join(root, 'lib'), { recursive: true });
  // lib reads public's scripts and pictures as it loads; nothing writes there here.
  fs.symlinkSync(path.join(SITE, 'public'), path.join(root, 'public'), 'junction');
  if (config !== null) fs.writeFileSync(path.join(root, 'config.json'), JSON.stringify(config, null, 2));
  return root;
}
/* slotsFor for each standing given, as the site works it out there. */
function slots(root, standings) {
  const out = execFileSync(process.execPath, ['-e',
    'const { slotsFor } = require(' + JSON.stringify(path.join(root, 'lib', 'roster.js')) + ');' +
    'const s = ' + JSON.stringify(standings) + ';' +
    'process.stdout.write("\\n@@" + JSON.stringify(s.map(slotsFor)));'],
    { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return JSON.parse(out.slice(out.lastIndexOf('\n@@') + 3));
}

const PEOPLE = [
  ['nobody signed in', null, 2],
  ['a Playtester', { roles: ['Playtester'] }, 2],
  ['a Milk Drinker', { roles: ['Playtester', 'Milk Drinker'] }, 3],
  ['a Talos Worshiper', { roles: ['Playtester', 'Talos Worshiper'] }, 4],
  ['a Thalmor Boot-Licker', { roles: ['Playtester', 'Thalmor Boot-Licker'] }, 6],
  ['a Gamemaster', { roles: ['Gamemaster'] }, 3],
  ['staff in the game with no tier', { roles: ['Dev'], dev: true }, 3],
  ['an admin with no tier', { roles: ['Owner'], admin: true }, 3],
  ['an admin who is a Talos Worshiper', { roles: ['Owner', 'Talos Worshiper'], admin: true }, 4],
  ['somebody on two tiers', { roles: ['Milk Drinker', 'Thalmor Boot-Licker'] }, 6]
];
function check(label, root) {
  let got;
  try { got = slots(root, PEOPLE.map((p) => p[1])); }
  catch (e) { yes(label + ': the site loads', false, (e.stderr || e.message)); return; }
  PEOPLE.forEach((p, i) => yes(label + ': ' + p[0] + ' gets ' + p[2] + ' slots (got ' + got[i] + ')', got[i] === p[2]));
}

try {
  console.log('A. the default lists:');
  check('defaults', site({ access: { play: ['Playtester'] } }));

  console.log('B. a config.json with the slots3 from before #7568:');
  check('old slots3', site({ access: { play: ['Playtester'],
    slots3: ['Thalmor Boot-Licker', 'Talos Worshiper', 'Milk Drinker', 'Gamemaster'] } }));

  console.log('C. what the Patreon page promises:');
  const page = fs.readFileSync(path.join(REPO, 'docs', 'PATREON.md'), 'utf8');
  yes('Milk Drinker promises one extra character slot', /one extra character slot/.test(page));
  yes('Talos Worshiper promises two extra character slots', /two extra character slots/.test(page));
  yes('Thalmor Boot-Licker promises four extra character slots', /four extra character slots/.test(page));

  console.log('D. Set-DiscordLogin.ps1 writes the lists the site reads:');
  const set = fs.readFileSync(path.join(REPO, 'scripts', 'deploy', 'Set-DiscordLogin.ps1'), 'utf8');
  const line = (set.match(/^\$accessLists = (.*)$/m) || [])[1] || '';
  for (const k of ['slots3', 'slots4', 'slots6']) yes('-Access takes ' + k, line.indexOf("'" + k + "'") >= 0, line);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
