/*
  test-7568-patreon-slots.js

      node site\tests\test-7568-patreon-slots.js

  Issue #7568. What the Patreon tiers give, Patrick on 29 Nov: Milk Drinker
  three character slots, Talos Worshiper three and the priority line, Thalmor
  Boot-Licker four and the priority line. Everybody else gets two. Before
  this every tier was on slots3, so a Thalmor Boot-Licker got three, and no
  tier had a priority line.

  Against the real site/lib copied into a temp folder, loaded in a child
  process with a config.json of its own:

    A  with the default lists: nobody's roles give two, Milk Drinker three,
       Talos Worshiper three, Thalmor Boot-Licker four, a Gamemaster three,
       staff in the game three, staff with Thalmor Boot-Licker four, and
       somebody on two tiers the larger; access.priority is the two tiers;
    B  a config.json that still holds the slots3 written before #7568 (every
       tier on it) gives the same counts, as each person gets the most any
       of their roles gives;
    C  docs/PATREON.md, the words pasted into Patreon, says the same: one
       extra slot for Milk Drinker, the priority line for Talos Worshiper, a
       second extra slot for Thalmor Boot-Licker, and no slot counts the
       site does not give;
    D  Set-DiscordLogin.ps1 can write slots3, slots4 and priority, the lists
       the site reads.

  The priority line itself is tests/test-7568-priority-line.js.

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
/* slotsFor for each standing given, and access.priority, as the site has them there. */
function load(root, standings) {
  const out = execFileSync(process.execPath, ['-e',
    'const { slotsFor } = require(' + JSON.stringify(path.join(root, 'lib', 'roster.js')) + ');' +
    'const { cfg } = require(' + JSON.stringify(path.join(root, 'lib', 'config.js')) + ');' +
    'const s = ' + JSON.stringify(standings) + ';' +
    'process.stdout.write("\\n@@" + JSON.stringify({ slots: s.map(slotsFor), priority: cfg.access.priority, front: cfg.access.front }) + "@@\\n");'],
    { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  // Between the two marks: the site may say more on stdout after it, as it
  // did on the Windows gate runner.
  const m = out.match(/\n@@(\{.*\})@@\r?\n/);
  if (!m) throw new Error('no answer between the marks in: ' + out.slice(-400));
  return JSON.parse(m[1]);
}

const PEOPLE = [
  ['nobody signed in', null, 2],
  ['a Playtester', { roles: ['Playtester'] }, 2],
  ['a Milk Drinker', { roles: ['Playtester', 'Milk Drinker'] }, 3],
  ['a Talos Worshiper', { roles: ['Playtester', 'Talos Worshiper'] }, 3],
  ['a Thalmor Boot-Licker', { roles: ['Playtester', 'Thalmor Boot-Licker'] }, 4],
  ['a Gamemaster', { roles: ['Gamemaster'] }, 3],
  ['staff in the game with no tier', { roles: ['Dev'], dev: true }, 3],
  ['an admin with no tier', { roles: ['Owner'], admin: true }, 3],
  ['an admin who is a Thalmor Boot-Licker', { roles: ['Owner', 'Thalmor Boot-Licker'], admin: true }, 4],
  ['somebody on two tiers', { roles: ['Milk Drinker', 'Thalmor Boot-Licker'] }, 4],
  ['a Sweetroll Thief (#7593)', { roles: ['Playtester', 'Sweetroll Thief'] }, 5]
];
function check(label, root) {
  let got;
  try { got = load(root, PEOPLE.map((p) => p[1])); }
  catch (e) { yes(label + ': the site loads', false, (e.stderr || e.message)); return null; }
  PEOPLE.forEach((p, i) => yes(label + ': ' + p[0] + ' gets ' + p[2] + ' slots (got ' + got.slots[i] + ')', got.slots[i] === p[2]));
  return got;
}

try {
  console.log('A. the default lists:');
  const a = check('defaults', site({ access: { play: ['Playtester'] } }));
  if (a) {
    yes('defaults: the priority line is Talos Worshiper, Thalmor Boot-Licker and Sweetroll Thief (' + JSON.stringify(a.priority) + ')',
        JSON.stringify(a.priority) === JSON.stringify(['Talos Worshiper', 'Thalmor Boot-Licker', 'Sweetroll Thief']));
    yes('defaults: the front of it is Sweetroll Thief (' + JSON.stringify(a.front) + ')',
        JSON.stringify(a.front) === JSON.stringify(['Sweetroll Thief']));
  }

  console.log('B. a config.json with the slots3 from before #7568:');
  check('old slots3', site({ access: { play: ['Playtester'],
    slots3: ['Thalmor Boot-Licker', 'Talos Worshiper', 'Milk Drinker', 'Gamemaster'] } }));

  console.log('C. what the Patreon page says:');
  const page = fs.readFileSync(path.join(REPO, 'docs', 'PATREON.md'), 'utf8');
  const tier = (name) => {
    const m = page.match(new RegExp(name + ', \\$\\d+:\\s*```\\s*([^`]*)```'));
    return m ? m[1] : '';
  };
  const milk = tier('Milk Drinker'), talos = tier('Talos Worshiper'), thalmor = tier('Thalmor Boot-Licker');
  const sweetroll = tier('Sweetroll Thief');
  yes('the four tiers are on the page', !!milk && !!talos && !!thalmor && !!sweetroll);
  yes('Milk Drinker: one extra character slot', /one extra character slot/.test(milk));
  yes('Talos Worshiper: everything in Milk Drinker and the priority line, and no more slots',
      /^Everything in Milk Drinker/.test(talos) && /priority line/.test(talos) && !/slot/.test(talos));
  yes('Thalmor Boot-Licker: everything in Talos Worshiper and a second extra character slot',
      /^Everything in Talos Worshiper/.test(thalmor) && /a second extra character slot/.test(thalmor) &&
      !/(three|four|five|six) extra/.test(thalmor));
  yes('Sweetroll Thief: everything in Thalmor Boot-Licker, a third extra character slot and the front of the priority line',
      /^Everything in Thalmor Boot-Licker/.test(sweetroll) && /a third extra character slot/.test(sweetroll) &&
      /the front of the priority line/.test(sweetroll));
  yes('the page says the counts plainly for whoever changes them',
      /Milk\s+Drinker three character slots, Talos Worshiper three and the priority line,\s+Thalmor Boot-Licker four and the priority line, Sweetroll Thief five and the\s+front of the priority line/.test(page));

  console.log('D. Set-DiscordLogin.ps1 writes the lists the site reads:');
  const set = fs.readFileSync(path.join(REPO, 'scripts', 'deploy', 'Set-DiscordLogin.ps1'), 'utf8');
  const line = (set.match(/^\$accessLists = (.*)$/m) || [])[1] || '';
  for (const k of ['slots3', 'slots4', 'slots5', 'priority', 'front']) yes('-Access takes ' + k, line.indexOf("'" + k + "'") >= 0, line);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
