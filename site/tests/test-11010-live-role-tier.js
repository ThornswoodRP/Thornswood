'use strict';
/*
  test-11010-live-role-tier.js

      node site\tests\test-11010-live-role-tier.js

  #11010. The staff site's live actions go by the game's role policy. A
  choice saved on the Roles page is the permission at its own tier, the same
  as the game: before the fix a saved "allowed" Progression on a staff role
  opened the admin-only heal, which that role's default never did.

  The real site\lib\staff-policy.js runs with its four requires stood in
  (requiring them reads the site's config). It also checks that each
  permission's tier here is the tier the game's staff permissions block
  gives it, so the two cannot drift.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

const ROOT = path.join(__dirname, '..', '..');
const source = fs.readFileSync(path.join(ROOT, 'site', 'lib', 'staff-policy.js'), 'utf8');
const roles = [{ name: 'Owner', tier: 'admin', council: true }, { name: 'Moderator', tier: 'staff', council: false },
               { name: 'Support', tier: 'member', council: false }];
const stand = {
  './base': { DATA: '/nowhere' },
  './config': { cfg: { access: {} } },
  './store': { putJson: () => true },
  './members': { staffRoleCatalog: () => roles.map((r) => ({ ...r })) },
  fs: { readFileSync() { const e = new Error('none'); e.code = 'ENOENT'; throw e; } },
  path
};
const mod = { exports: {} };
vm.runInNewContext(source, { module: mod, exports: mod.exports, require: (n) => stand[n], Object, JSON, Set, Map, Number, Date });
const policy = mod.exports;

const now = 1000000;
function who(name) { return { id: '7', play: true, banned: false, lookupFailed: false, roleCheckedAt: now - 1000, roles: [name] }; }
const sent = { version: 1, revision: 3, roles: roles.map((r) => ({ ...r })),
  overrides: { Moderator: { progression: true, world: true }, Support: { items: true } } };
yes('P1 the policy is taken', policy.receivePolicy('main', { rolePolicy: sent }, now) === true);

yes('L1 a saved allowed Progression still lets a staff role do the staff part', policy.allowed('main', who('Moderator'), 'progression', now, 'staff'));
yes('L2 but not the admin-only heal (#11010)', !policy.actionAllowed('main', who('Moderator'), 'heal', now));
yes('L3 a saved allowed World still lets it announce', policy.actionAllowed('main', who('Moderator'), 'announce', now));
yes('L4 a member role with Give an item allowed may not give to someone else, a staff part',
    !policy.actionAllowed('main', who('Support'), 'give', now));
policy.receivePolicy('main', { rolePolicy: { ...sent, revision: 4, overrides: { Moderator: { progression: false } } } }, now);
yes('L5 a saved not allowed closes the staff part', !policy.allowed('main', who('Moderator'), 'progression', now, 'staff'));
yes('L6 and the admin part', !policy.actionAllowed('main', who('Moderator'), 'heal', now));

const whole = fs.readFileSync(path.join(ROOT, 'game', 'gamemode', 'staff-permissions.ts'), 'utf8');
const at = whole.indexOf('var fields = [');
const game = at < 0 ? '' : whole.slice(at, whole.indexOf('];', at));
const fields = {};
for (const m of game.matchAll(/\['([a-z]+)','[^']*','([a-z]+)'\]/g)) fields[m[1]] = m[2];
yes('T1 the game has its fifteen permissions', Object.keys(fields).length === 15);
yes('T2 each tier here is the game\'s', JSON.stringify(Object.keys(fields).sort().map((k) => [k, fields[k]])) ===
    JSON.stringify(Object.keys(policy.PERMISSION_TIER).sort().map((k) => [k, policy.PERMISSION_TIER[k]])));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
