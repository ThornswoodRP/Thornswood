'use strict';
/*
  test-4275-staff-roles.js

      node tests/test-4275-staff-roles.js

  #4275. The game, the launcher, the hub and the docs each carried a copy of
  the site's staff roles (Owner, Dev, Gamemaster, Moderator, Loremaster).
  Since #3317 the default list, access.dev in site/config.example.json, has
  no Moderator and adds Co-Owner, Lead Dev, Lead Gamemaster, Trial Gamemaster
  and Lead Loremaster, so every copy read wrong: a Moderator looked like
  staff and a Trial Gamemaster did not. The launcher's dev-build refusal
  told people the old list.

  Every one now points to access.dev instead of copying it, so the list has
  one home. This holds that:

    A  site/config.example.json's access.dev is the list, and has no Moderator;
    B  no file outside the bot (whose lists are Discord channel permissions,
       not access.dev) names the old five as the staff roles;
    C  each place that spoke of the roles now names access.dev, or says the
       staff roles with no list;
    D  the check sees the old wording.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const flat = (f) => read(f).replace(/\s+/g, ' ').replace(/ ?\/\/\/? ?| ?\* /g, ' ');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

const dev = JSON.parse(read('site/config.example.json')).access.dev;
yes('A  access.dev is the staff list (' + dev.join(', ') + ')', Array.isArray(dev) && dev.includes('Trial Gamemaster') && !dev.includes('Moderator'));

const OLD = /Owner,? Dev,? Gamemaster,? Moderator,? (?:and )?Loremaster/;
function files(dir) {
  const out = [];
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = dir + '/' + e.name;
    if (e.isDirectory()) {
      if (!/node_modules|^bot$|^\.git$/.test(e.name) && rel !== 'docs/systems/lists') { out.push(...files(rel)); }
    } else if (/\.(js|ts|cs|md|py|ps1|axaml)$/.test(e.name) && rel !== 'tests/test-4275-staff-roles.js') { out.push(rel); }
  }
  return out;
}
const all = ['game', 'launcher', 'site', 'docs', 'scripts'].flatMap((d) => files(d));
const back = all.filter((f) => OLD.test(flat(f)));
yes('B  no file names the old five as the staff roles (' + all.length + ' files read)', back.length === 0, back.join(', '));

const places = [
  ['game/gamemode.js', /staff roles \(access\.dev in site\/config\.example\.json, which folds access\.admin in\)/],
  ['game/gamemode/seats.ts', /staff roles \(access\.dev in site\/config\.example\.json, which folds access\.admin in\)/],
  ['game/gamemode/property.ts', /roles \(the access\.dev list in site\/config\.example\.json, by devProfiles/],
  ['game/gamemode/teleport.ts', /Discord staff roles \(listed in site\/config\.example\.json; #605\)/],
  ['game/gamemode/staff.ts', /access\.dev roles \(listed in site\/config\.example\.json\) by way of devProfiles/],
  ['game/gamemode.js', /roles \(the access\.dev list in site\/config\.example\.json, by devProfiles/],
  ['game/gamemode.js', /Discord staff roles \(listed in site\/config\.example\.json; #605\)/],
  ['game/gamemode.js', /access\.dev roles \(listed in site\/config\.example\.json\) by way of devProfiles/],
  ['launcher/app/Gallery.cs', /the access\.dev set in site\/config\.example\.json/],
  ['launcher/app/Discord.cs', /access\.dev list \(site\/config\.example\.json holds the default\)/],
  ['launcher/app/Shell.cs', /The dev build is for the staff roles, and your account does not have one\./],
  ['site/public/hub.js', /'staff' is the access\.dev roles \(site\/config\.example\.json\)/],
  ['docs/GLOSSARY.md', /open to the staff roles \(the site's access\.dev list/],
  ['docs/systems/property.md', /\(the site's staff roles and the admins\)/],
  ['docs/systems/commands.md', /Staff: the site's staff roles \(access\.dev in `site\/config\.example\.json`\)/],
  ['docs/guide/staff-commands.md', /Discord staff roles \(the site's access\.dev list/],
  ['docs/guide/the-system.md', /Staff roles only \(the site's access\.dev list/]
];
for (const [f, re] of places) { yes('C  ' + f + ' points to access.dev', re.test(flat(f))); }

yes('D  the check sees the old wording', OLD.test('(Owner, Dev, Gamemaster, Moderator, Loremaster)') && OLD.test('Owner, Dev, Gamemaster, Moderator and Loremaster'));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
