// test-11010-role-tier.js
//
//     node game\tests\test-11010-role-tier.js
//
// #11010. A choice saved on the staff Roles page is the field at its own
// tier, the same thing the page's default is. Before the fix a saved
// "allowed" answered every tier asked of that field, so a staff role whose
// World toggle was saved as allowed (the page had shown "allowed" by default
// all along) could use World's admin-only parts.
//
// Runs the real staff permissions block over a fake mp. Read only.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const source = fs.readFileSync(path.join(__dirname, '../gamemode/staff-permissions.ts'), 'utf8');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

let disk = null;
const facts = { 1: { roles: ['Owner'] }, 2: { roles: ['Moderator'] }, 3: { roles: ['Support'] }, 4: { roles: ['Developer'] } };
const catalog = [{ name: 'Owner', tier: 'admin', council: true }, { name: 'Moderator', tier: 'staff', council: false },
                 { name: 'Support', tier: 'member', council: false }, { name: 'Developer', tier: 'admin', council: false }];
function boot() {
  const context = vm.createContext({
    console: { log() {} },
    require(name) {
      if (name === 'path') { return require('path'); }
      return { readFileSync() { if (disk === null) { const e = new Error(); e.code = 'ENOENT'; throw e; } return disk; } };
    },
    mp: standInEngine({ getServerSettings: () => ({}), writeFileWhole(p, data) { disk = data; } }),
    __thornswoodRoleCatalog: () => catalog, __thornswoodPassTrusts: () => true,
    __thornswoodPermissionRoleFacts: pid => facts[pid], __thornswoodPermissionAccountFacts: account => facts[Number(account)],
    __thornswoodCommandRoles: {}
  });
  vm.runInContext(source, context);
  return context.__thornswoodStaffPermissions;
}

let api = boot();
yes('D1 by default a staff role has World at its own tier', api.allows(2, 'world', 'staff'));
yes('D2 but not World\'s admin-only parts', !api.allows(2, 'world', 'admin'));
yes('D3 the page shows World as allowed by default for it', api.view(1).defaults.Moderator.world === true);
yes('D4 a member role is no staff by default', !api.canStaff(3));

const saved = api.save(1, 0, [['Moderator', 'world', true], ['Support', 'items', true], ['Moderator', 'trade', true],
                              ['Developer', 'rules', false]]);
yes('S1 the Council saves the choices', saved.ok === true);
yes('S2 a saved allowed World still opens World at its tier', api.allows(2, 'world', 'staff'));
yes('S3 and does not open World\'s admin-only parts (#11010)', !api.allows(2, 'world', 'admin'));
yes('S4 nor does the site answer for them', !api.siteAllows('2', 'world', 'admin') && api.siteAllows('2', 'world', 'staff'));
yes('S5 a saved allowed Give an item opens it at its own tier for a member role', api.allows(3, 'items', 'playtester'));
yes('S6 but not the staff-only part of it', !api.allows(3, 'items', 'staff'));
yes('S7 and does not make that role staff', !api.canStaff(3));
yes('S8 a saved allowed on a field above the role\'s tier still opens it there', api.allows(2, 'trade', 'admin'));
yes('S9 a saved not allowed closes every part of a field, the admin part too',
    !api.allows(4, 'rules', 'staff') && !api.allows(4, 'rules', 'admin'));
yes('S10 an admin role keeps World\'s admin-only parts', api.allows(4, 'world', 'admin'));
api = boot();
yes('S11 after a restart the same answers', !api.allows(2, 'world', 'admin') && api.allows(2, 'world', 'staff') && !api.canStaff(3));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
