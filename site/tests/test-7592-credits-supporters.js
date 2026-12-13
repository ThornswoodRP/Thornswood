/*
  test-7592-credits-supporters.js

      node .\site\tests\test-7592-credits-supporters.js

  Issue #7592. Every Patreon tier says your name goes on the credits page,
  and Thalmor Boot-Licker says under its own heading (docs/PATREON.md), and
  the credits page named nobody. Checked:

    A  fillCreditsSupporters puts each tier's names under its heading, top
       tier first, sorted, each name once and escaped for markdown, leaves
       out a heading nobody is under, says so when nobody is on the Patreon
       at all, and keeps the page's own words when the list was not read;
    B  supportersByRole, the real one out of the site's source, sorts people
       by the role names Discord gives their role ids, puts somebody with
       two tiers under the higher, uses the name the Discord shows, leaves
       out bots and people with no tier, and is null when the member list
       cannot be read;
    C  the credits page holds the words the fill replaces, the page as served
       renders the names, the privacy page says the names are public, and
       the tier names are the roles bot/Apply-Discord.py makes and the ones
       docs/PATREON.md names;
    D  the credits route fills them.

  The site's modules run from a copy in the temp folder, so the checkout's
  own site/config.json is never made or changed.

  Reads files and runs functions. Never connects to anything.
*/
const path = require('path');
const fs = require('fs');
const os = require('os');
const siteFiles = require('../../tests/site-files');

const ROOT = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// The site's modules run from a copy in the temp folder: site/lib/config.js
// makes and keeps a config.json beside the site it is loaded from, so a
// require of the checkout's own lib wrote the checkout's site/config.json
// while test-site-local.js and test-2551 were holding it unchanged (#8895).
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-7592-'));
process.on('exit', () => { try { fs.rmSync(scratch, { recursive: true, force: true }); } catch (e) { } });
siteFiles.copy(scratch);
fs.mkdirSync(path.join(scratch, 'public'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'site', 'public', 'marked-12.0.2.min.js'), path.join(scratch, 'public', 'marked-12.0.2.min.js'));
// Nothing it loads asks GitHub: the address every copy a harness runs is given.
process.env.THORNSWOOD_GITHUB_API = 'http://127.0.0.1:1';
const pages = require(path.join(scratch, 'lib', 'pages'));
const fill = pages.fillCreditsSupporters;
const HAND = 'The names could not be read just now.';
const MD = '# Credits\n\n## Patreon supporters\n\nWords.\n\n' + HAND + '\n\n## Next\n';

console.log('A. the fill:');
const got = fill(MD, {
  'Thalmor Boot-Licker': ['Lucrexiana', 'ada'],
  'Talos Worshiper': ['zed', 'Bob *bold* [x](y)'],
  'Milk Drinker': ['Cara', 'zed']
});
yes('A1 the hand text is gone', got.indexOf(HAND) < 0);
yes('A2 Thalmor Boot-Licker has its own heading, first', /### Thalmor Boot-Licker\n\nada, Lucrexiana\n/.test(got));
yes('A3 Talos Worshiper and Milk Drinker share one, under it',
    got.indexOf('### Talos Worshiper and Milk Drinker') > got.indexOf('### Thalmor Boot-Licker'));
yes('A4 sorted, each name once, and escaped', got.indexOf('Bob \\*bold\\* \\[x\\]\\(y\\), Cara, zed\n') >= 0);
yes('A5 the rest of the page is untouched', got.indexOf('Words.\n\n### ') >= 0 && /\n\n## Next\n$/.test(got));
const one = fill(MD, { 'Thalmor Boot-Licker': [], 'Talos Worshiper': [], 'Milk Drinker': ['Cara'] });
yes('A6 a heading nobody is under is left out', one.indexOf('### Thalmor') < 0 && one.indexOf('### Talos Worshiper and Milk Drinker\n\nCara') >= 0);
yes('A7 nobody at all says so', fill(MD, {}).indexOf('Nobody is on the Patreon yet.') >= 0);
yes('A8 a list that was not read keeps the hand text', fill(MD, null) === MD);
const html = pages.pageHtml(got);
yes('A9 rendered, a name is text, not a link or emphasis',
    html.indexOf('Bob *bold* [x](y)') >= 0 && html.indexOf('<em>') < 0 && html.indexOf('href="y"') < 0);
yes('A10 a name with a tag in it is escaped', pages.pageHtml(fill(MD, { 'Milk Drinker': ['<img src=x>'] })).indexOf('<img') < 0);

console.log('B. who is a supporter:');
const src = siteFiles.source(path.join(ROOT, 'site', 'server.js'));
function grab(name) {
  const at = src.indexOf('async function ' + name + '(');
  if (at < 0) throw new Error('the site has no async function ' + name);
  const b = src.indexOf('{', at);
  let d = 0;
  for (let i = b; i < src.length; i++) {
    if (src[i] === '{') d++;
    else if (src[i] === '}') { d--; if (d === 0) return src.slice(at, i + 1); }
  }
  throw new Error('unbalanced braces reading ' + name);
}
const ROLE_IDS = { r0: 'Sweetroll Thief', r1: 'Thalmor Boot-Licker', r2: 'Talos Worshiper', r3: 'Milk Drinker', r4: 'Member' };
function run(list) {
  // eslint-disable-next-line no-new-func
  const make = new Function('list', 'ROLE_IDS',
    'let membersCache = { at: 0, byId: null };\n' +
    'const cfg = { discord: { botToken: "x", guildId: "g" } };\n' +
    'async function discordGet() { return list ? { ok: true, status: 200, body: list } : { ok: false, status: 403, body: null }; }\n' +
    'async function roleNames() { return ROLE_IDS; }\n' +
    grab('guildMembers') + '\n' + grab('supportersByRole') + '\nreturn supportersByRole;');
  return make(list, ROLE_IDS)(pages.supporterRoles());
}
const member = (id, roles, extra) => Object.assign({ user: { id: id, username: 'user' + id }, roles: roles }, extra || {});
(async function () {
  const by = await run([
    member('1', ['r4', 'r3', 'r1'], { nick: 'Lucrexiana' }),
    member('6', ['r1', 'r0'], { nick: 'Sweet' }),
    member('2', ['r2'], { user: { id: '2', username: 'u2', global_name: 'Ada' } }),
    member('3', ['r3']),
    member('4', ['r4'], { nick: 'NoTier' }),
    member('5', ['r1'], { user: { id: '5', username: 'patreonbot', bot: true } })
  ]);
  yes('B1 two tiers is under the higher', by && by['Thalmor Boot-Licker'].join() === 'Lucrexiana' &&
      by['Milk Drinker'].indexOf('Lucrexiana') < 0);
  yes('B1b Sweetroll Thief is above Thalmor Boot-Licker', by && by['Sweetroll Thief'].join() === 'Sweet' &&
      by['Thalmor Boot-Licker'].indexOf('Sweet') < 0);
  yes('B2 the display name, else the username', by && by['Talos Worshiper'].join() === 'Ada' && by['Milk Drinker'].join() === 'user3');
  yes('B3 nobody with no tier, and no bots', by && JSON.stringify(by).indexOf('NoTier') < 0 && JSON.stringify(by).indexOf('patreonbot') < 0);
  yes('B4 null when the member list cannot be read', (await run(null)) === null);

  console.log('C. the pages and the names:');
  const credits = fs.readFileSync(path.join(ROOT, 'site', 'data', 'site', 'credits.md'), 'utf8');
  yes('C1 the credits page has its Patreon supporters heading', /^## Patreon supporters$/m.test(credits));
  yes('C2 and the words the fill replaces, once', credits.split(HAND).length === 2);
  const served = pages.pageHtml(fill(credits, by));
  yes('C3 the page as served names them', served.indexOf('Lucrexiana') >= 0 && served.indexOf('<h3') >= 0);
  const privacy = fs.readFileSync(path.join(ROOT, 'site', 'data', 'site', 'privacy.md'), 'utf8');
  yes('C4 the privacy page says supporters are named on the credits page', /credits page/.test(privacy) && /Patreon/.test(privacy));
  const apply = fs.readFileSync(path.join(ROOT, 'bot', 'Apply-Discord.py'), 'utf8');
  const made = new Set(Array.from(apply.matchAll(/ROLES\.append\(\('([^']+)',/g), (m) => m[1]));
  const patreon = fs.readFileSync(path.join(ROOT, 'docs', 'PATREON.md'), 'utf8');
  for (const r of pages.supporterRoles()) {
    yes('C5 ' + r + ' is a role Apply-Discord.py makes and a tier docs/PATREON.md names',
        made.has(r) && patreon.indexOf(r + ', $') >= 0);
  }
  yes('C6 the tier the Patreon page puts under its own heading has one',
      pages.SUPPORTER_TIERS.some((t) => t.heading === 'Thalmor Boot-Licker' && t.roles.length === 1));
  yes('C7 and so does Sweetroll Thief, first',
      pages.SUPPORTER_TIERS[0].heading === 'Sweetroll Thief' && pages.SUPPORTER_TIERS[0].roles.join() === 'Sweetroll Thief');

  console.log('D. the credits route:');
  const serve = fs.readFileSync(path.join(ROOT, 'site', 'lib', 'serve.js'), 'utf8');
  yes('D1 /credits fills the supporters', /route === '\/credits'[\s\S]{0,600}fillCreditsSupporters\(md, byRole\)/.test(serve) &&
      serve.indexOf('await supportersByRole(supporterRoles())') >= 0);

  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exitCode = 1; });
