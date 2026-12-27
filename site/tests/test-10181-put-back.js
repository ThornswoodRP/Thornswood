'use strict';
/*
  test-10181-put-back.js

      node site/tests/test-10181-put-back.js

  #10181: the site rebuilt on 22 Dec 2026 (#9830) left out things people used,
  and Patrick picked on 23 Dec which come back. This holds each of them:
    A. Patreon and Discord are in the top bar of the site and of the hub, the
       same links in the same order, and both footers thank SkyMP, SKSE,
       Skyrim Platform and the mod authors;
    B. Download opens with What you need as a table: the adult setting on
       Nexus, and how many files a free account clicks through, read out of
       join.md with the server's build and never typed again;
    C. Hold economy has Today, and says how many of the days have counts;
    D. hub Live and Linked accounts show an account's Discord number, and
       Linked accounts the exact time it last played;
    E. the gallery's form says how big each chosen file is.
  The seats on the front page are held by test-home-status.js, the warning
  on the age gate by test-age-gate.js and the bar's fit by
  test-3293-header-fit.js. Read only.
*/
const fs = require('fs');
const path = require('path');
const SITE = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8').split(String.fromCharCode(13)).join('');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// ---- A. the bar and the footer
const nav = (html) => { const m = /<nav class="top"[\s\S]*?<\/nav>/.exec(html); return m ? m[0] : ''; };
const links = (html) => [...nav(html).matchAll(/<a [^>]*?href="([^"]+)"[^>]*>([^<]*)</g)].map((m) => m[2].trim() + ' ' + m[1]);
const home = read('public/home.html'), hubPage = read('public/index.html');
for (const [where, html] of [['the site', home], ['the hub', hubPage]]) {
  const l = links(html);
  yes(where + ': Patreon and Discord stand after News in the top bar (' + l.join(', ') + ')',
    l.indexOf('Patreon https://www.patreon.com/thornswood') === l.indexOf('News /news') + 1 && l.indexOf('News /news') > 0 &&
    l.indexOf('Discord DISCORD_URL') === l.indexOf('News /news') + 2);
  yes(where + ': its footer thanks who it stands on',
    /Built on SkyMP, SKSE and Skyrim Platform, and on the work of every mod author in the list\./.test(html.slice(html.indexOf('<footer'))));
}
const same = (html) => links(html).filter((l) => !/\/hub$|\/auth\//.test(l)).join('\n');
yes('both bars have the same links in the same order', same(home) === same(hubPage));

// ---- B. what somebody needs, on Download
// The functions as they ship, out of their files: loading the site's modules
// starts a site.
const lift = (src, name) => { const a = src.indexOf('function ' + name + '('); return src.slice(a, src.indexOf('\n}\n', a) + 3); };
const needTable = new Function(lift(read('lib/written.js'), 'needTable') + 'return needTable;')();
const join = read('data/site/join.md');
const need = needTable(join, true), long = needTable(join);
const rows = (html) => [...html.matchAll(/<tr><td>([^<]*)<\/td><td>([^<]*)<\/td><\/tr>/g)].map((m) => m[1] + ': ' + m[2]);
const files = /(\d+)\s+files,\s+from\s+\d+\s+mods/.exec(join);
const build = /\*\*(1\.\d+\.\d+)\*\*/.exec(join);
yes('join.md still says the files and the build the table reads', !!files && !!build);
yes('the table has the adult setting (' + rows(need).length + ' rows)', rows(need).some((r) => /^Adult content: Turned on in your Nexus Mods settings/.test(r)));
yes('  and the free account\'s files, as join.md counts them', !!files && rows(need).some((r) => r.startsWith('On a free Nexus account: ') && r.endsWith(' ' + files[1] + ' files')));
yes('  and the server\'s build, as join.md has it', !!build && rows(need).includes('Server build: ' + build[1]));
yes('How to join keeps its own, without those two', rows(long).length === rows(need).length - 2 && !/Adult content|free Nexus account</.test(long));
const downloads = read('lib/downloads.js');
yes('neither number is typed into the site\'s code', !files || (!new RegExp('\\b' + files[1] + ' files').test(downloads + read('lib/written.js'))));
const downloadsBody = new Function('const escAttr = String;\n' + lift(downloads, 'downloadsBody') + 'return downloadsBody;')();
const page = downloadsBody({ open: false, files: [], invite: 'https://discord.gg/x', need });
yes('Download draws it before its steps', page.indexOf('<h2>What you need</h2>') >= 0 && page.indexOf('<h2>What you need</h2>') < page.indexOf('five steps'));

// ---- C. Hold economy
const hub = read('public/hub.js');
yes('Hold economy has Today first', /picker\('espan', 'Days', \[\['1', 'Today'\], \['7', '7 days'\],\s*\['30', '30 days'\],\s*\['90', '90 days'\]\]/.test(hub));
yes('  and says how many days have counts', /el\('ecount'\)\.textContent = \(v \? v\.days\.length \+ \(v\.days\.length === 1 \? ' day' : ' days'\) \+ ' with counts'/.test(hub));
yes('  and a hold opened on Today says today, not 1 days', /EFIND\.span === '1' \? 'today' : EFIND\.span \+ ' days'/.test(hub));

// ---- D. Live and Linked accounts
yes('Live shows the Discord number beside the account', /cell\('Account', esc\(p\.accountName \|\| ''\) \+ \(p\.account \?/.test(hub));
const row = hub.slice(hub.indexOf('function linkedRow('), hub.indexOf('\n}', hub.indexOf('function linkedRow(')));
yes('Linked accounts shows it in the row', /<b>' \+ esc\(name\) \+ '<\/b>' \+ \(id && id !== name \?/.test(row));
yes('  and the exact time somebody last played', /cell\('Last played', esc\(when\(u\.played\) \|\| 'never'\)\)/.test(row));

// ---- E. the gallery's form
const js = read('public/home.js');
const src = /function fmtSize\(n\) \{[\s\S]*?\n    \}/.exec(js);
yes('the form can say a size', !!src);
if (src) {
  const fmtSize = new Function(src[0] + '\nreturn fmtSize;')();
  const got = [512, 1024, 1536, 20480, 1048575, 3.25 * 1048576, 48 * 1048576].map(fmtSize);
  yes('  in the unit a person reads (' + got.join(', ') + ')', got.join() === '512 B,1.0 KB,1.5 KB,20 KB,1024 KB,3.3 MB,48 MB');
}
yes('  and says it beside each chosen file', /size\.textContent = fmtSize\(file\.size\);\s*thumb\.appendChild\(size\);/.test(js));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
