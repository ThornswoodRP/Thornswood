// test-5601-agent-push-paths.js
//
// deploy-agent.yml builds a new deploy agent on main whenever a file its
// release build reads changes.
//
// WHY THIS EXISTS. #5601. The release step reads ExpectedSigner out of
// launcher/app/Updater.cs and builds that name into the agent, but the
// workflow's push paths did not name Updater.cs. A merge that changed only
// the expected signer left the published agent trusting the old name until
// some other listed file changed. So this reads, from the files themselves,
// what the release build reads: the agent's own folder, every file its
// project compiles in from outside it, every file a release step reads with
// ReadAllText, and every script a release step runs. Then it checks that the
// push paths match each one, and that Updater.cs is named itself rather than
// caught by a pattern that would take the whole launcher.
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
let failed = 0;
function yes(what, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + what); if (!ok) failed++; }
function text(rel) { return fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n'); }

// The paths under one event's "paths:" list, as written.
function pathsOf(yml, event) {
  const lines = yml.split('\n');
  const out = [];
  let inOn = false, inEvent = false, inPaths = false;
  for (const line of lines) {
    if (/^on:\s*$/.test(line)) { inOn = true; continue; }
    if (inOn && /^\S/.test(line)) break;
    if (!inOn) continue;
    const ev = line.match(/^ {2}([\w-]+):/);
    if (ev) { inEvent = ev[1] === event; inPaths = false; continue; }
    if (!inEvent) continue;
    if (/^ {4}paths:\s*$/.test(line)) { inPaths = true; continue; }
    if (/^ {4}\S/.test(line)) { inPaths = false; continue; }
    if (!inPaths) continue;
    const m = line.match(/^ {6}- '?([^'#]+?)'?\s*$/);
    if (m) out.push(m[1]);
  }
  return out;
}

// A GitHub paths pattern as a regular expression: ** is any run of
// characters, * any run without a slash.
function matcher(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') { re += '.*'; i++; }
    else if (c === '*') re += '[^/]*';
    else re += c.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re + '$');
}

const yml = text('.github/workflows/deploy-agent.yml');
const push = pathsOf(yml, 'push').map(matcher);
const pr = pathsOf(yml, 'pull_request');
yes('the workflow has push paths and pull request paths', push.length > 0 && pr.length > 0);
const covered = (f) => push.some((re) => re.test(f));

// What the release job reads.
const release = yml.slice(yml.indexOf('\n  release:'));
yes('the workflow has its release job', release.length > 20 && /if: \$\{\{ github\.ref == 'refs\/heads\/main'/.test(release));
const reads = new Set(['.github/workflows/deploy-agent.yml', 'tools/DeployAgent/DeployAgent.csproj', 'tools/DeployAgent/packages.lock.json']);
for (const m of release.matchAll(/ReadAllText\('([^']+)'\)/g)) reads.add(m[1].replace(/\\/g, '/'));
for (const m of release.matchAll(/\.\/(scripts\/[\w/.-]+\.ps1)/g)) reads.add(m[1]);
const proj = text('tools/DeployAgent/DeployAgent.csproj');
for (const m of proj.matchAll(/<(?:Compile|EmbeddedResource) Include="([^"]+)"/g)) {
  reads.add(path.posix.normalize('tools/DeployAgent/' + m[1].replace(/\\/g, '/')));
}
for (const f of fs.readdirSync(path.join(root, 'tools', 'DeployAgent'))) {
  if (f.endsWith('.cs')) reads.add('tools/DeployAgent/' + f);
}

const inPR = pr.map(matcher);
for (const f of ['scripts/vps/world.js', 'scripts/ops/SwapForgottenForms.js', 'tools/DeployAgent/SavedStart.js']) {
  yes('the signed trial includes ' + f + ' and edits run its checks', reads.has(f) && inPR.some(re => re.test(f)));
}
yes('the release build reads launcher/app/Updater.cs for the expected signer', reads.has('launcher/app/Updater.cs'));
yes('  and compiles launcher/app/Signature.cs in', reads.has('launcher/app/Signature.cs'));
yes('  and runs the two signing scripts', reads.has('scripts/release/Sign-OnRunner.ps1') && reads.has('scripts/release/New-SignedManifest.ps1'));
for (const f of [...reads].sort()) {
  yes('  ' + f + ' is a file that exists', fs.existsSync(path.join(root, f)));
  yes('  a change to ' + f + ' on main starts a new agent build', covered(f));
}
yes('a change to the launcher elsewhere does not', !covered('launcher/app/MainWindow.cs'));
yes('the push paths name Updater.cs itself, not a wider pattern', pathsOf(yml, 'push').includes('launcher/app/Updater.cs'));

console.log(failed ? failed + ' failed' : 'all passed');
process.exitCode = failed ? 1 : 0;
