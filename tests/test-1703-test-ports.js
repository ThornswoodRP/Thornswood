// test-1703-test-ports.js
//
//     node tests\test-1703-test-ports.js
//
// #1703. Since #1690 the VPS runs several "Launcher builds" jobs at once, and
// they share one 127.0.0.1. Harnesses started the voice service on fixed
// ports (7931 in test-deploy-records.js and test-staff-commands.js, 7911 and
// 7912 in test-command-ack.js, 7901 to 7921 in voice\), so one run's /health
// was answered by another run's service: on 5 Oct, twice, a run read "deploy"
// off the other run's copy, the one with a record beside it, or found the
// port held and got nothing.
//
// Now each harness asks the system for a port nothing holds, starts the
// service on it, and asks nothing of it until that service has said
// "[voice] listening on ...:port" itself. If the service stops first, the
// port was taken in between, and the harness fails saying so.
//
// This checks:
//   1. no .js harness in tests\ or voice\ gives a service a fixed port, by
//      environment or by listen();
//   2. every harness that starts voice-server.js waits for its own line, and
//      that wait, lifted out of each one, refuses a port somebody else holds
//      and takes one the service does hold;
//   3. three copies of test-deploy-records.js started at the same moment all
//      pass, which is what failed on the VPS. Before the change, two copies
//      at once failed in three runs of six on one machine.
//
// #1727, the same for the site. Twelve harnesses took a port from the system,
// let it go, started site\server.js on it and polled the port until
// something answered, so in that moment another run could take the port and
// answer as their site. This also checks:
//   4. every harness that starts server.js waits for its own site's line
//      before asking the port anything, and none polls the port to find out;
//   5. the wait in each of the twelve, lifted out, refuses a port somebody
//      else holds and takes one its site does hold;
//   6. three copies of test-staff-bans.js started at the same moment all pass.
//
// #1755, the same for the five PowerShell harnesses that start the site
// (test-feed-store, test-record-sync, test-release-baseline, test-scrub-feed,
// test-site-assets). Each read the child's output away with ReadToEndAsync()
// and polled the port. This also checks:
//   7. every .ps1 harness that starts server.js has Wait-OwnLine, waits on the
//      site's own line with it, and neither polls the port nor drains the
//      site's output before that line; the GitHub stand-in and the game
//      server stand-in say their own line and are waited on the same way;
//   8. Wait-OwnLine, lifted out of each and run in pwsh, refuses a port
//      somebody else holds and takes one its site does hold.
//
// #1816, the port the site checks for the game. The site calls the game up
// when a connect to cfg.gameCheckPort succeeds (pollGame in server.js), and
// seven site harnesses handed it a port they took from the system and let
// go, so another run that took the port made the game read as up. This also
// checks:
//   9. every harness that starts the site and sets its gameCheckPort sets it
//      to 1, which the system never hands out for a listen on 0 and which no
//      harness listens on (1. above), so no run can take it.
//
// #5547, where the site asks GitHub about Releases. A copy asked the live
// api.github.com, so once main had a Release with a move program a copy that
// heard back in time answered main's feed as the move, and
// test-feed-store.ps1 read another launcherVersion in some runs. This also
// checks:
//  10. every harness that starts the site gives every copy it starts
//      THORNSWOOD_GITHUB_API on 127.0.0.1:1, where nothing answers, so no
//      copy's answers depend on what the repository's Releases hold.
//
// #6136, the site's port itself. The site harnesses still took a port from
// the system, let it go and started the site on it, so on the Linux gate,
// with four to six harnesses at once, another socket took the port in that
// moment and the copy exited with EADDRINUSE. Now every copy is started on
// port 0, the system hands it a free port as it listens, and site\server.js
// says which on its "listening on" line. The harness reads the port from
// that line (tests\site-files.js listening() and saidPort()), so there is no
// moment in which the port is free. This replaces 4, 5, 7 and 8 above with:
//   4. every harness that starts server.js starts each copy on port 0 and
//      reads its port from the site's own line, with no waitUp() poll;
//   5. a copy on port 0 says a real port, and what answers there is that
//      copy; a copy that stops before its line is reported, with what it
//      printed; a line that has not ended yet names no port;
//   7. every .ps1 harness that starts server.js starts it on port 0 and
//      takes its port from Wait-OwnLine, which reads it off the site's own
//      line; the GitHub stand-in in test-site-assets.ps1 does the same;
//   8. Wait-OwnLine, lifted out of each and run in pwsh, gives the port a
//      copy on 0 said, and the site answers there.
//
// #7364, the voice service's port itself, as #6136 was for the site. The
// voice harnesses still took a port from the system, let it go and started
// voice-server.js on it, so on the Linux gate another socket took the port in
// that moment and the copy stopped with EADDRINUSE: copy 2 of the three below
// failed so on 30 Nov, on port 38205. Now every copy is started on port 0,
// and the wait reads the port off the service's own "listening on" line. This
// replaces 2 above with:
//   2. every harness that starts voice-server.js starts each copy on port 0
//      and takes its port from its wait on that copy's own line, with no port
//      taken from the system first; that wait, lifted out of each one, given
//      0 gives the port the service said, and what answers there is that
//      service; given a port somebody else holds, it still refuses it.
//
// HARNESS_ROOT points it at another copy of the repository, which is how it
// was shown to fail on the harnesses before the change.
//
// Writes only to temp folders.
const REPO_DIR = process.env.HARNESS_ROOT || require('path').join(__dirname, '..');
const fs = require('fs');
const os = require('os');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const siteFiles = require('./site-files');
const CR = String.fromCharCode(13);
const read = (p) => fs.readFileSync(p, 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// ------------------------------------------------------------ the harnesses
const files = [];
// And each product's own tests folder, beside its code (plan line 42).
const beside = fs.readdirSync(REPO_DIR, { withFileTypes: true })
  .filter(d => d.isDirectory() && d.name !== 'tests' && d.name !== 'node_modules' && fs.existsSync(path.join(REPO_DIR, d.name, 'tests')))
  .map(d => d.name + '/tests').sort();
for (const dir of ['tests'].concat(beside)) {
  for (const n of fs.readdirSync(path.join(REPO_DIR, dir)).sort()) {
    if (/^test-.*\.js$/.test(n)) { files.push(dir + '/' + n); }
  }
}
const text = {};
for (const f of files) { text[f] = read(path.join(REPO_DIR, f)); }

/*
  A value is fixed when it is a number other than 0, or a name the file sets
  to one (const PORT = 7931). The port reaches a service two ways: an
  environment entry whose name ends in _PORT (THORNSWOOD_VOICE_PORT,
  THORNSWOOD_DOCS_PORT, FAKE_DISCORD_PORT), or listen() in this process.
*/
function fixed(src, expr) {
  let v = String(expr).trim();
  const s = /^String\(\s*([\w$.]+)\s*\)$/.exec(v);
  if (s) { v = s[1]; }
  v = v.replace(/^['"]|['"]$/g, '');
  if (/^\d+$/.test(v)) { return Number(v) !== 0; }
  if (!/^[A-Za-z_$][\w$]*$/.test(v)) { return false; }
  return new RegExp('\\b(?:const|let|var)\\s+' + v + '\\s*=\\s*[\'"]?[1-9]\\d*\\b').test(src);
}
const hits = [];
for (const f of files) {
  const src = text[f];
  let m;
  const env = /\b([A-Z][A-Z0-9_]*_PORT)\s*:\s*([^,}\n]+)/g;
  while ((m = env.exec(src))) {
    if (fixed(src, m[2])) { hits.push(f + ': ' + m[1] + ' is ' + m[2].trim()); }
  }
  const lis = /\.listen\(\s*([^,)\n]+)/g;
  while ((m = lis.exec(src))) {
    if (fixed(src, m[1])) { hits.push(f + ': listen(' + m[1].trim() + ')'); }
  }
}
console.log('fixed ports:');
yes('the scan reads the harnesses (' + files.length + ')', files.length > 250);
yes('and finds the services they start (' +
    files.filter((f) => /_PORT\s*:/.test(text[f]) || /\.listen\(/.test(text[f])).length + ' that start one)',
    files.filter((f) => /_PORT\s*:/.test(text[f]) || /\.listen\(/.test(text[f])).length >= 30);
// The scan itself, on the lines this issue took out.
yes('it would have caught const PORT = 7931 handed over as THORNSWOOD_VOICE_PORT',
    fixed('const PORT = 7931;\n', 'String(PORT)'));
yes('and listen(FAKE) with const FAKE = 7912', fixed('const FAKE = 7912;\n', 'FAKE'));
yes('and leaves a port the system named alone', !fixed('let PORT = 0;\nPORT = await freePort();\n', 'String(PORT)') &&
    !fixed('', '0') && !fixed('const port = await freePort();\n', 'String(port)'));
yes('no harness gives a service a fixed port' + (hits.length ? ': ' + hits.join('; ') : ''), hits.length === 0);

// ------------------------------------------------- the voice service's own word
const SELF = 'tests/' + path.basename(__filename);
const starters = files.filter((f) => f !== SELF && /spawn\(/.test(text[f]) && /'voice-server\.js'/.test(text[f]));
console.log('\nthe harnesses that start the voice service (' + starters.length + '):');
yes('there are the twelve this issue found, and test-local-chat.js',
    ['voice/tests/test-command-ack.js', 'tests/test-deploy-records.js', 'tests/test-staff-commands.js',
     'voice/tests/test-auth.js', 'voice/tests/test-backpressure.js', 'voice/tests/test-chat-limit.js', 'voice/tests/test-cull.js',
     'voice/tests/test-ice.js', 'voice/tests/test-keepalive.js', 'voice/tests/test-line-close.js', 'voice/tests/test-local-chat.js',
     'voice/tests/test-moved.js', 'voice/tests/test-turn-key.js'].every((f) => starters.indexOf(f) >= 0));
function lift(src) {
  const a = src.indexOf('function listening(srv, port) {');
  if (a < 0) { return null; }
  const b = src.indexOf('\n}\n', a);
  if (b < 0) { return null; }
  try { return new Function('return ' + src.slice(a, b + 2))(); } catch (e) { return null; }
}
// The value each copy is handed: every THORNSWOOD_VOICE_PORT a harness sets,
// in an env object or on one.
function voicePorts(src) {
  const out = [];
  const re = /\bTHORNSWOOD_VOICE_PORT\s*[:=]\s*([^,}\n;]+)/g;
  let m;
  while ((m = re.exec(src))) { out.push(m[1].trim()); }
  return out;
}
yes('the check would have caught a copy handed a port the harness took from the system (#7364)',
    voicePorts("env: { THORNSWOOD_VOICE_PORT: String(port) }").some((v) => v !== "'0'") &&
    voicePorts("env.THORNSWOOD_VOICE_PORT = String(port);").some((v) => v !== "'0'") &&
    voicePorts("env: { THORNSWOOD_VOICE_PORT: '0' }\nenv.THORNSWOOD_VOICE_PORT = '0';").every((v) => v === "'0'"));
const waits = {};
for (const f of starters) {
  waits[f] = lift(text[f]);
  const vs = voicePorts(text[f]);
  yes(f + ' starts each copy on port 0 (' + vs.join(', ') + ') and takes its port from that copy\'s own line before asking it anything',
      !!waits[f] && vs.length > 0 && vs.every((v) => v === "'0'") &&
      /= await listening\(\w+, 0\)/.test(text[f]) && !/\bfreePort\(/.test(text[f]));
}
// The bot pass starts the service through scripts/bot/relay.js (#5196), on
// the port its copy's settings name, and asks it nothing (not /token) until
// that copy has said it is listening there. Given port 0 it takes the port
// the service says it bound (#6050), and given one it holds the service to it.
{
  const relay = fs.readFileSync(path.join(REPO_DIR, 'scripts', 'bot', 'relay.js'), 'utf8');
  yes('scripts/bot/relay.js waits for its own service to say it is listening on its port before asking it anything',
      relay.indexOf("const said = /\\[voice\\] listening on 127\\.0\\.0\\.1:(\\d+)\\b/;") >= 0 &&
      relay.indexOf("if (this.port === 0) { this.port = got; return ''; }") >= 0 &&
      relay.indexOf("if (got === this.port) { return ''; }") >= 0);
  const voice = fs.readFileSync(path.join(REPO_DIR, 'voice', 'voice-server.js'), 'utf8');
  yes('voice/voice-server.js says the port it bound, so a copy started on 0 can be found (#6050)',
      /console\.log\('\[voice\] listening on ' \+ BIND \+ ':' \+ server\.address\(\)\.port/.test(voice));
}

// ------------------------------------------------------ the site's own word
const sites = files.filter((f) => f !== SELF && /spawn\(/.test(text[f]) && /THORNSWOOD_DOCS_PORT/.test(text[f]));
const TWELVE = ['tests/test-bans-pk.js', 'site/tests/test-discord-callback-hang.js', 'site/tests/test-for-bot-folder.js',
  'tests/test-help-report.js', 'site/tests/test-home-html.js', 'site/tests/test-report-limits.js', 'tests/test-site-auth.js',
  'site/tests/test-site-discovery.js', 'site/tests/test-site-hangs.js', 'site/tests/test-site-render.js', 'site/tests/test-staff-bans.js',
  'site/tests/test-submit-answers.js'];
console.log('\nthe harnesses that start the site (' + sites.length + '):');
yes('there are the twelve #1727 found, and the five that already waited for the site\'s line',
    TWELVE.concat(['tests/test-deploy-records.js', 'site/tests/test-gallery.js', 'site/tests/test-hub-staff-gallery.js',
                   'site/tests/test-site-headers.js', 'tests/test-site-local.js']).every((f) => sites.indexOf(f) >= 0));
// The value each copy is handed: every THORNSWOOD_DOCS_PORT a harness sets.
function docsPorts(src) {
  const out = [];
  const re = /\bTHORNSWOOD_DOCS_PORT\s*:\s*([^,}\n]+)/g;
  let m;
  while ((m = re.exec(src))) { out.push(m[1].trim()); }
  return out;
}
yes('the check would have caught a copy handed a port the harness chose',
    docsPorts("env: { THORNSWOOD_DOCS_PORT: String(port) }").some((v) => v !== "'0'") &&
    docsPorts("env: { THORNSWOOD_DOCS_PORT: '0' }").every((v) => v === "'0'"));
// Reading the port off the site's own line is siteFiles.listening() or
// siteFiles.saidPort() on what the copy printed. A harness that asks its
// copy nothing and only reads the files it wrote waits for the ready line,
// which the site says after its first sweep (#4082), through
// siteFiles.saying() since #5882. waitUp() was the connect loop six of the
// twelve polled the port with before #1727.
for (const f of sites) {
  const vs = docsPorts(text[f]);
  yes(f + ' starts each copy on port 0 (' + vs.join(', ') + ')', vs.length > 0 && vs.every((v) => v === "'0'"));
  const reads = /siteFiles\.(listening|saidPort|saying)\(/.test(text[f]) ||
                text[f].indexOf('/\\[thornswood-docs\\] (ready|NOT READY): /.test(out)') >= 0;
  yes(f + ' waits for its own site\'s line, with no waitUp() poll of a port',
      reads && !/function waitUp\(/.test(text[f]) &&
      !/function listening\(srv, port\)[\s\S]{0,400}thornswood-docs/.test(text[f]));
}
{
  const srvSrc = read(path.join(REPO_DIR, 'site', 'server.js'));
  yes('site/server.js says the port it got, not the one it was handed',
      /}\)\.once\('error', listenFailed\)\.listen\(PORT, BIND, function \(\) \{\s*this\.off\('error', listenFailed\);(\s*\/\*[\s\S]*?\*\/)?\s*const port = this\.address\(\)\.port;\s*console\.log\('\[thornswood-docs\] listening on ' \+ BIND \+ ':' \+ port\);/.test(srvSrc));
}
yes('saidPort() reads the port off a whole line, and nothing off half of one',
    siteFiles.saidPort('[thornswood-docs] listening on 127.0.0.1:4567\n') === 4567 &&
    siteFiles.saidPort('[thornswood-docs] listening on 127.0.0.1:45') === 0 &&
    siteFiles.saidPort('[voice] listening on 127.0.0.1:4567\n') === 0);

// ------------------------------------------ the PowerShell harnesses (#1755)
const psFiles = ['tests'].concat(beside).reduce((all, dir) => all.concat(
  fs.readdirSync(path.join(REPO_DIR, dir)).filter((n) => /^test-.*\.ps1$/.test(n)).sort().map((n) => dir + '/' + n)), []);
const psText = {};
for (const f of psFiles) { psText[f] = read(path.join(REPO_DIR, f)).replace(/^\uFEFF/, ''); }
const psSites = psFiles.filter((f) => /THORNSWOOD_DOCS_PORT/.test(psText[f]));
// test-record-sync.ps1 and test-scrub-feed.ps1 went with the launcher's
// update feed (#5608).
const FIVE = ['tests/test-deployed-build.ps1', 'tests/test-feed-store.ps1', 'tests/test-release-baseline.ps1',
  'site/tests/test-site-assets.ps1'];
console.log('\nthe PowerShell harnesses that start the site (' + psSites.length + '):');
yes('they are the three #1755 found that are left, and test-deployed-build.ps1', psSites.length === FIVE.length && FIVE.every((f) => psSites.indexOf(f) >= 0));
// The function, from its line to the brace that closes it at the margin.
function psLift(src) {
  const m = /^function Wait-OwnLine\([\s\S]*?\n\}\n/m.exec(src);
  return m ? m[0] : null;
}
const psWaits = {};
for (const f of psSites) {
  const fn = psLift(psText[f]);
  psWaits[f] = fn;
  const rest = fn ? psText[f].replace(fn, '') : psText[f];
  yes(f + ' has Wait-OwnLine and takes the site\'s port from its own line with it',
      !!fn && /Wait-OwnLine \$\w+ \$[\w:]+(\[\$\w+\.Id\])? '\[thornswood-docs\]' \(\[ref\]\$\w+\) 'the site'/.test(rest));
  yes(f + ' starts the site on port 0',
      /EnvironmentVariables\['THORNSWOOD_DOCS_PORT'\] = '0'|THORNSWOOD_DOCS_PORT = '0'/.test(rest) &&
      !/EnvironmentVariables\['THORNSWOOD_DOCS_PORT'\] = (?!'0')|THORNSWOOD_DOCS_PORT = (?!'0')/.test(rest));
  yes(f + ' neither polls the port nor drains the site\'s output before its line',
      !/function Up\(/.test(rest) && !/for \(\$i = 0; \$i -lt 100/.test(rest) && rest.indexOf('StandardOutput.ReadToEndAsync()') < 0);
}
yes('they all carry the same Wait-OwnLine', psSites.every((f) => psWaits[f] && psWaits[f] === psWaits[psSites[0]]));
{
  const sa = psText['site/tests/test-site-assets.ps1'] || '';
  yes('test-site-assets.ps1: the GitHub stand-in listens on 0, says the port it got, and is waited on for it',
      /server\.listen\(0, '127\.0\.0\.1', \(\) => console\.log\('\[github\] listening on 127\.0\.0\.1:' \+ server\.address\(\)\.port\)\)/.test(sa) &&
      /Wait-OwnLine \$ghProc \$script:errOf\[\$ghProc\.Id\] '\[github\]' \(\[ref\]\$ghPort\)/.test(sa));
}

// ------------------------------------- the game port the site checks (#1816)
// The value each harness gives gameCheckPort: `gameCheckPort: X` in a .js
// config, `gameCheckPort = X` in a .ps1 one. X is port 1 when it is 1, or a
// name the file only ever sets to 1.
function gamePorts(src, ps) {
  const out = [];
  const re = ps ? /\bgameCheckPort\s*=\s*([^;\s}]+)/g : /\bgameCheckPort\s*:\s*([^,}\n]+)/g;
  let m;
  while ((m = re.exec(src))) { out.push(m[1].trim()); }
  return out;
}
function portOne(src, v, ps) {
  if (v === '1') { return true; }
  const n = (ps ? /^\$(\w+)$/ : /^([A-Za-z_$][\w$]*)$/).exec(v);
  if (!n) { return false; }
  const sets = [];
  const re = new RegExp((ps ? '\\$' : '\\b') + n[1].replace(/\$/g, '\\$') + '\\s*=(?!=)\\s*([^;\\n]+)', 'g');
  let m;
  while ((m = re.exec(src))) { sets.push(m[1].trim()); }
  return sets.length > 0 && sets.every((x) => x === '1');
}
const gameSites = sites.filter((f) => /\bgameCheckPort\b/.test(text[f]))
  .concat(psSites.filter((f) => /\bgameCheckPort\b/.test(psText[f])));
const SEVEN = ['site/tests/test-site-assets.ps1', 'tests/test-feed-store.ps1',
  'tests/test-release-baseline.ps1', 'site/tests/test-report-limits.js', 'site/tests/test-for-bot-folder.js'];
console.log('\nthe game port each site harness gives its site (' + gameSites.length + '):');
yes('they include the seven #1816 found, but the two that went with the update feed (#5608)', SEVEN.every((f) => gameSites.indexOf(f) >= 0));
// The check itself, on the lines this issue took out.
yes('it would have caught $dead from a listener let go, and DEAD from freePort()',
    !portOne('$l.Start(); $dead = $l.LocalEndpoint.Port; $l.Stop()\n', '$dead', true) &&
    !portOne('const DEAD = await freePort();\n', 'DEAD', false) &&
    portOne('$dead = 1\n', '$dead', true) && portOne('const DEAD = 1;\n', 'DEAD', false));
for (const f of gameSites) {
  const ps = /\.ps1$/.test(f);
  const vs = gamePorts(ps ? psText[f] : text[f], ps);
  yes(f + ' gives its site port 1 to check for the game (' + vs.join(', ') + ')',
      vs.length > 0 && vs.every((v) => portOne(ps ? psText[f] : text[f], v, ps)));
}

// ------------------------------------ where the site asks GitHub (#5547)
// One THORNSWOOD_GITHUB_API on 127.0.0.1:1 for every THORNSWOOD_DOCS_PORT a
// harness hands a copy it starts.
function githubFor(src, ps) {
  const port = ps ? /EnvironmentVariables\['THORNSWOOD_DOCS_PORT'\]|THORNSWOOD_DOCS_PORT = /g : /THORNSWOOD_DOCS_PORT\s*:/g;
  const gh = ps ? /EnvironmentVariables\['THORNSWOOD_GITHUB_API'\] = 'http:\/\/127\.0\.0\.1:1'|THORNSWOOD_GITHUB_API = 'http:\/\/127\.0\.0\.1:1'/g
    : /THORNSWOOD_GITHUB_API:\s*'http:\/\/127\.0\.0\.1:1'/g;
  return { port: (src.match(port) || []).length, gh: (src.match(gh) || []).length };
}
console.log('\nwhere each site harness has its site ask GitHub (' + (sites.length + psSites.length) + '):');
yes('it would have caught a copy started with only its port',
    githubFor("env: { THORNSWOOD_DOCS_PORT: '0' }", false).gh === 0 && githubFor("env: { THORNSWOOD_DOCS_PORT: '0' }", false).port === 1 &&
    githubFor("$psi.EnvironmentVariables['THORNSWOOD_DOCS_PORT'] = '0'\n", true).gh === 0 &&
    githubFor("$psi.EnvironmentVariables['THORNSWOOD_DOCS_PORT'] = '0'\n", true).port === 1);
for (const f of sites.concat(psSites)) {
  const ps = /\.ps1$/.test(f);
  const n = githubFor(ps ? psText[f] : text[f], ps);
  yes(f + ' gives each copy it starts THORNSWOOD_GITHUB_API on 127.0.0.1:1 (' + n.gh + ' of ' + n.port + ')',
      n.port > 0 && n.gh === n.port);
}

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-1703-'));
for (const n of ['voice-server.js', 'headlines.js']) {
  fs.copyFileSync(path.join(REPO_DIR, 'voice', n), path.join(scratch, n));
}
const siteDir = path.join(scratch, 'site');
fs.mkdirSync(siteDir);
siteFiles.copy(siteDir);
function site(port) {
  const srv = spawn(process.execPath, ['server.js'], { cwd: siteDir,
    env: Object.assign({}, process.env, { THORNSWOOD_DOCS_PORT: String(port), THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1', THORNSWOOD_DOCS_LOCAL: '1' }) });
  srv.stdout.on('data', () => {}); srv.stderr.on('data', () => {});
  return srv;
}
function voice(port) {
  const srv = spawn(process.execPath, ['voice-server.js'], { cwd: scratch,
    env: Object.assign({}, process.env, { THORNSWOOD_VOICE_PORT: String(port), THORNSWOOD_VOICE_BIND: '127.0.0.1',
                                          THORNSWOOD_SITE: '', THORNSWOOD_CHAT_DIR: path.join(scratch, 'chat') }) });
  srv.stdout.on('data', () => {}); srv.stderr.on('data', () => {});
  return srv;
}
function gone(srv) {
  return new Promise((ok) => {
    if (srv.exitCode !== null || srv.signalCode !== null) { ok(); return; }
    srv.once('exit', () => ok());
    srv.kill();
  });
}
function get(port, where) {
  return new Promise((ok) => {
    const req = http.get({ host: '127.0.0.1', port: port, path: where, agent: false }, (res) => {
      let b = ''; res.on('data', (d) => { b += d; }); res.on('end', () => ok({ status: res.statusCode, body: b }));
    });
    req.on('error', () => ok({ status: 0, body: '' }));
  });
}

/*
  Copies of one harness at the same moment, the way two runners on the VPS
  reached test-deploy-records.js in the same second. Each must pass.
*/
function runHarness(rel) {
  return new Promise((ok) => {
    const c = spawn(process.execPath, [path.join(REPO_DIR, rel)], { cwd: REPO_DIR });
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { out += d; });
    c.on('exit', (code) => ok({ code: code, out: out }));
  });
}

(async () => {
  // Somebody else on the port: a server that answers /health the way a voice
  // service with a deploy record would.
  const other = http.createServer((q, r) => {
    r.writeHead(200, { 'content-type': 'application/json' });
    r.end('{"ok":true,"build":"not this run","deploy":{"commit":"another run"}}');
  });
  await new Promise((r) => other.listen(0, '127.0.0.1', r));
  const held = other.address().port;
  for (const f of starters) {
    if (!waits[f]) { continue; }
    const srv = voice(held);
    let said = '';
    try { await waits[f](srv, held); said = 'took it'; } catch (e) { said = e.message.split('\n')[0]; }
    await gone(srv);
    yes(f + ': with another server on its port, the wait fails and says so ("' + said + '")',
        said.indexOf('something else already holds port ' + held) === 0);
  }
  other.close();

  // The same for each PowerShell harness's Wait-OwnLine, run in pwsh.
  const pwsh = await new Promise((ok) => {
    const c = spawn('pwsh', ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.Major']);
    c.on('error', () => ok(false)); c.on('exit', (code) => ok(code === 0));
  });
  yes('pwsh is on this machine, so the PowerShell waits can be run', pwsh);
  function psWait(f) {
    const driver = path.join(scratch, 'wait-' + path.basename(f, '.ps1') + '.ps1');
    fs.writeFileSync(driver, psWaits[f] + [
      '$port = 0',
      '$psi = New-Object Diagnostics.ProcessStartInfo',
      '$psi.FileName = $env:WAIT_NODE; $psi.Arguments = \'"server.js"\'; $psi.WorkingDirectory = $env:WAIT_SITE',
      '$psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true',
      '$psi.EnvironmentVariables[\'THORNSWOOD_DOCS_PORT\'] = \'0\'',
      '$psi.EnvironmentVariables[\'THORNSWOOD_GITHUB_API\'] = \'http://127.0.0.1:1\'',
      '$psi.EnvironmentVariables[\'THORNSWOOD_DOCS_LOCAL\'] = \'1\'',
      '$p = [Diagnostics.Process]::Start($psi); $e = $p.StandardError.ReadToEndAsync()',
      '$why = Wait-OwnLine $p $e \'[thornswood-docs]\' ([ref]$port) \'the site\'',
      'Write-Output (\'WHY:\' + $why)',
      'Write-Output (\'PORT:\' + $port)',
      'if (-not $why) {',
      '  try { $r = [Net.HttpWebRequest]::Create("http://127.0.0.1:$port/api/public").GetResponse(); $b = (New-Object IO.StreamReader($r.GetResponseStream())).ReadToEnd(); Write-Output (\'STATUS:\' + [int]$r.StatusCode + \' \' + $b.Contains(\'not this run\')); $r.Close() }',
      '  catch { Write-Output (\'STATUS:0 \' + $_.Exception.Message) }',
      '}',
      'if (-not $p.HasExited) { $p.Kill() }',
      ''].join('\n'));
    return new Promise((ok) => {
      const c = spawn('pwsh', ['-NoProfile', '-File', driver], {
        env: Object.assign({}, process.env, { WAIT_NODE: process.execPath, WAIT_SITE: siteDir }) });
      let out = '';
      c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; });
      c.on('exit', () => ok(out));
    });
  }
  if (pwsh) {
    // Somebody else answers on a port of the system's: a copy on 0 is never
    // handed it, so what answers on the port Wait-OwnLine gives is this copy.
    const psOther = http.createServer((q, r) => { r.writeHead(200); r.end('not this run'); });
    await new Promise((r) => psOther.listen(0, '127.0.0.1', r));
    for (const f of psSites) {
      if (!psWaits[f]) { continue; }
      const out = await psWait(f);
      const got = Number((/PORT:(\d+)/.exec(out) || [])[1] || 0);
      yes(f + ': Wait-OwnLine gives the port a copy on 0 said, and the site answers there (' +
          out.trim().split(/\r?\n/).join(' | ') + ')',
          /WHY:\s*(\r?\n|$)/.test(out) && got > 0 && got !== psOther.address().port && /STATUS:200 False/.test(out));
    }
    psOther.close();
  }

  // A copy on port 0: listening() gives the port it said, and what answers
  // there is that copy, not a server somebody else started first.
  {
    const someone = http.createServer((q, r) => { r.writeHead(200); r.end('not this run'); });
    await new Promise((r) => someone.listen(0, '127.0.0.1', r));
    const srv = site(0);
    let got = null;
    try { got = await siteFiles.listening(srv); } catch (e) { console.log('      ' + e.message); }
    const h = got ? await get(got.port, '/api/public') : { status: 0, body: '' };
    yes('a copy on port 0 says a real port (' + (got && got.port) + '), and that copy answers there',
        !!got && got.port > 0 && got.port !== someone.address().port && h.status === 200 && h.body.indexOf('not this run') < 0);
    await gone(srv);
    // A copy handed a port somebody holds stops before its line, and
    // listening() says so with what it printed rather than waiting it out.
    const held = spawn(process.execPath, ['server.js'], { cwd: siteDir,
      env: Object.assign({}, process.env, { THORNSWOOD_DOCS_PORT: String(someone.address().port),
                                            THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1', THORNSWOOD_DOCS_LOCAL: '1' }) });
    let why = '';
    try { await siteFiles.listening(held); why = 'it said it was listening'; } catch (e) { why = e.message; }
    await gone(held);
    yes('a copy that stops before its line is reported, with what it printed ("' + why.split('\n')[0] + '")',
        /^the site stopped \(exit \d+\) before it was listening/.test(why) && /EADDRINUSE/.test(why));
    someone.close();
  }

  // And a copy on port 0 (#7364): each harness's wait gives the port the
  // service said, a real one, and what answers there is this service.
  for (const f of starters) {
    if (!waits[f]) { continue; }
    const srv = voice(0);
    let port = 0;
    try { port = await waits[f](srv, 0); } catch (e) { console.log('      ' + e.message.split('\n')[0]); }
    const h = port > 0 ? await get(port, '/health') : { status: 0, body: '' };
    let j = null; try { j = JSON.parse(h.body); } catch (e) { j = null; }
    await gone(srv);
    yes(f + ': on port 0, the wait gives the port the service took (' + port + ') and /health there is this service\'s own',
        typeof port === 'number' && port > 0 && h.status === 200 && !!j && j.ok === true && j.build !== 'not this run');
  }

  console.log('\nbuilds at once:');
  const runs = await Promise.all([1, 2, 3].map(() => runHarness('tests/test-deploy-records.js')));
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i];
    const tail = (r.out.trim().split(/\r?\n/).pop() || '');
    yes('test-deploy-records.js, copy ' + (i + 1) + ' of ' + runs.length + ' started together, passes (' + tail + ')',
        r.code === 0 && / 0 failed$/.test(tail));
    if (r.code !== 0) {
      for (const l of r.out.split(/\r?\n/).filter((x) => /^FAIL|^ {6}\S/.test(x))) { console.log('      copy ' + (i + 1) + ' said: ' + l.trim()); }
    }
  }

  const siteRuns = await Promise.all([1, 2, 3].map(() => runHarness('site/tests/test-staff-bans.js')));
  for (let i = 0; i < siteRuns.length; i++) {
    const r = siteRuns[i];
    const tail = (r.out.trim().split(/\r?\n/).pop() || '');
    yes('test-staff-bans.js, copy ' + (i + 1) + ' of ' + siteRuns.length + ' started together, passes (' + tail + ')',
        r.code === 0 && / 0 failed$/.test(tail));
    if (r.code !== 0) {
      for (const l of r.out.split(/\r?\n/).filter((x) => /^FAIL/.test(x))) { console.log('      copy ' + (i + 1) + ' said: ' + l.trim()); }
    }
  }

  try { fs.rmSync(scratch, { recursive: true, force: true }); } catch (e) { }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.log('FAIL  ' + String(e && e.stack || e).replace(/\n/g, '\n      ')); process.exitCode = 1; });
