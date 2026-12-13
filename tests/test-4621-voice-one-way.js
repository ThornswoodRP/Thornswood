// test-4621-voice-one-way.js
//
//     node tests/test-4621-voice-one-way.js
//
// Voice reaches the box one way: Install-Voice.ps1, which the gate's
// Install-Voice verb runs (#4621).
//
// Run without -SkipServer, Go.ps1 used to scp voice\voice-server.js alone over
// C:\Thornswood-Voice\voice-server.js and restart voice itself. That skipped
// every check Install-Voice.ps1 makes (the staged copy, the hashes, the
// environment the task is given), left behind headlines.js, which
// voice-server.js requires at its top, and stopped every node on the box whose
// command line held "voice-server", so the dev service at
// C:\Thornswood-Voice-Dev went down with the live one. The voice README
// described that copy as a way voice is updated.
//
// This holds:
//   1. Go.ps1 copies nothing to the box and stops nothing there: no scp, no
//      voice-server.js, no task stopped or started, no process stopped.
//   2. No script outside scripts\tests copies voice-server.js to the box but
//      Install-Voice.ps1 (a retired script that throws before anything runs
//      is let off), so a second copy cannot come back somewhere else.
//   3. No script stops every node running voice-server, the match that took
//      the dev service down, but a retired one.
//   4. Install-Voice.ps1 still sends both files voice-server.js needs.
//   5. The voice README says Install-Voice is the only way and no README or
//      guide says Go.ps1 copies voice.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const REPO = path.join(__dirname, '..');
const CR = String.fromCharCode(13);
const read = (f) => fs.readFileSync(path.join(REPO, f), 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond, got) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (got === undefined ? '' : '\n      got ' + JSON.stringify(got))); }
}

// Every .ps1 under scripts, not the harnesses in scripts\tests.
function scripts(dir, out) {
  for (const e of fs.readdirSync(path.join(REPO, dir), { withFileTypes: true })) {
    const rel = dir + '/' + e.name;
    if (e.isDirectory()) { if (rel !== 'scripts/tests') scripts(rel, out); }
    else if (e.name.endsWith('.ps1')) out.push(rel);
  }
  return out;
}
const all = scripts('scripts', []);
// A retired script whose first statement throws, so none of it can run.
function retired(t) {
  const body = t.replace(/<#[\s\S]*?#>/g, '').replace(/^\s*#.*$/gm, '');
  const afterParam = body.replace(/^[\s\S]*?\bparam\s*\([\s\S]*?\n\)\s*/i, '');
  return /^\s*throw\b/.test(afterParam);
}

// ---- 1. Go.ps1 ------------------------------------------------------------
const go = read('scripts/release/Go.ps1');
const code = go.replace(/<#[\s\S]*?#>/g, '').replace(/^\s*#.*$/gm, '');
yes('Go.ps1 is there', go.length > 1000);
yes('Go.ps1 sends no file to the box (no scp)', !/\bscp\b/.test(code));
yes('Go.ps1 names no voice-server.js to copy', code.indexOf('voice-server.js') < 0 && code.indexOf('Thornswood-Voice') < 0);
yes('Go.ps1 stops and starts no scheduled task and no process',
    !/Stop-ScheduledTask|Start-ScheduledTask|Stop-Process/.test(code));
yes('Go.ps1 no longer holds anything, since it stops nothing (ServerHold.ps1)',
    !/ServerHold\.ps1|Set-ThornswoodHold|Get-ThornswoodHoldScript/.test(code));
yes('  and still reads voice\'s health through the public name',
    code.indexOf("'https://thornswood.net/voice/health'") >= 0);

// ---- 2. one copy to the box -----------------------------------------------
const copiers = all.filter((f) => {
  const t = read(f);
  return /\bscp\b/.test(t) && t.indexOf('voice-server.js') >= 0 && !retired(t);
});
yes('only Install-Voice.ps1 sends voice-server.js to the box', JSON.stringify(copiers) === JSON.stringify(['scripts/deploy/Install-Voice.ps1']), copiers);

// ---- 3. nothing stops every voice on the box ------------------------------
const broad = all.filter((f) => {
  const t = read(f);
  return /CommandLine\s+-like\s+'\*voice-server\*'/.test(t) && !retired(t);
});
yes('no script stops every node running voice-server (dev included)', broad.length === 0, broad);

// ---- 4. Install-Voice sends both files ------------------------------------
const iv = read('scripts/deploy/Install-Voice.ps1');
yes('Install-Voice.ps1 builds its copy from voice-server.js and headlines.js',
    /-Paths 'voice\/voice-server\.js', 'voice\/headlines\.js'/.test(iv));
yes('  and sends both', iv.indexOf("$send['voice-server.js']") >= 0 && iv.indexOf("$send['headlines.js']") >= 0);
yes('voice-server.js still needs headlines.js beside it', read('voice/voice-server.js').indexOf("require('./headlines')") >= 0);

// ---- 5. the words ---------------------------------------------------------
const voiceReadme = read('voice/README.md');
yes('the voice README says Install-Voice is the only way voice reaches the box',
    /It is the only way voice reaches the box/.test(voiceReadme));
const says = ['voice/README.md', 'game/ui/README.md', 'game/plugins/README.md', 'docs/guide/tools.md', 'game/README.md']
  .filter((f) => /Go\.ps1`?[^.]{0,80}(copies|copy)[^.]{0,40}(voice|this file)/i.test(read(f).replace(/\n/g, ' ')) ||
                 /without it,? (Go\.ps1|the same script) also copies/i.test(read(f).replace(/\n/g, ' ')));
yes('no README or guide says Go.ps1 copies voice', says.length === 0, says);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
