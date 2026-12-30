'use strict';
/*
  test-5292-builds-ask-no-git.js

      node tests/test-5292-builds-ask-no-git.js

  Issue #5292. A pull request that changed only the bot, PR #9415, started
  four Windows gate shares (run 50581959795): 66 harnesses, every one of them
  "always" in the gate map, none reached by the change. Most said "asks git
  about the tree (.git/info/exclude)": they build launcher code through
  tests/Launcher-Csc.ps1, tests/launcher-csc.js or tests/voice-launcher.js,
  each a dotnet build of a project inside the checkout, and the .NET SDK's
  Source Link asks git about that checkout (the commit, and its ignore rules
  for EmbedUntrackedSources). Nothing a harness checks rests on that answer,
  but the gate map cannot clear a harness that asks git, so each of them ran
  on Windows for every change, a docs-only one too.

  The same rule applies to the helpers and to harnesses that build a
  project directly (EnableSourceControlManagerQueries false):

    1. tests/launcher-csc.js build() writes it into the project it builds,
       and buildProject() passes it to dotnet;
    2. tests/Launcher-Csc.ps1 Build-LauncherCode does the same in the
       project it builds, run in pwsh with a stand-in dotnet first on PATH,
       and Build-LauncherProject passes it;
    3. tests/voice-launcher.js passes it to its dotnet build.
    4. The setup and window checks build WindowStarts.csproj directly. The
       project sets it for every caller. The move and ShipRoot checks build
       shipping projects, so only their test commands pass the flag.
    5. The manifest check publishes the launcher. On Windows its unsigned
       publisher inherits the setting, while the caller keeps its own.
       On Linux the publish command passes the flag directly.

  The stand-in dotnet refuses every build, so nothing is built and nothing
  in out/ is touched; a build each run is told apart by a source of its own,
  so no cached build can stand in for the one asked. Writes only under its
  own temp folder. Never connects to anything.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const crypto = require('crypto');

const REPO = path.join(__dirname, '..');
const OFF = '<EnableSourceControlManagerQueries>false</EnableSourceControlManagerQueries>';
const FLAG = '-p:EnableSourceControlManagerQueries=false';
const onWindows = process.platform === 'win32';

let pass = 0, fail = 0;
function yes(w, c) { if (c) { pass++; console.log('PASS  ' + w); } else { fail++; console.log('FAIL  ' + w); } }

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-5292-'));
const bin = path.join(work, 'bin');
fs.mkdirSync(bin);
const calls = path.join(work, 'calls.jsonl');

// The stand-in dotnet: keeps each call's arguments and, for a build of a
// project, that project's text; answers --info with a RID; refuses the rest.
const capture = path.join(bin, 'capture.js');
fs.writeFileSync(capture, [
  "const fs = require('fs');",
  'const a = process.argv.slice(2);',
  "const proj = a[0] === 'build' && /\\.csproj$/i.test(a[1] || '') && fs.existsSync(a[1]) ? fs.readFileSync(a[1], 'utf8') : null;",
  "fs.appendFileSync(process.env.TS5292_CALLS, JSON.stringify({ args: a, proj: proj }) + '\\n');",
  "if (a[0] === '--info') { console.log(' RID:         ' + (process.platform === 'win32' ? 'win-x64' : 'linux-x64')); process.exitCode = 0; }",
  "else { console.log('stand-in dotnet: no build here'); process.exitCode = 1; }",
].join('\n') + '\n');
if (onWindows) {
  fs.writeFileSync(path.join(bin, 'dotnet.cmd'), '@"' + process.execPath + '" "' + capture + '" %*\r\n');
} else {
  fs.writeFileSync(path.join(bin, 'dotnet'), '#!/bin/sh\nexec "' + process.execPath + '" "' + capture + '" "$@"\n', { mode: 0o755 });
}
function taken() {
  if (!fs.existsSync(calls)) { return []; }
  return fs.readFileSync(calls, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}
function builds() { return taken().filter((c) => c.args[0] === 'build'); }
function fresh() { fs.rmSync(calls, { force: true }); }
const env = Object.assign({}, process.env, { TS5292_CALLS: calls, PATH: bin + path.delimiter + (process.env.PATH || '') });

try {
  // ---- 1. launcher-csc.js ---------------------------------------------------
  // Its own spawnSync is the one this process has, so the stand-in is run
  // through it with the stand-in's environment.
  const real = cp.spawnSync;
  cp.spawnSync = (exe, args, opts) => real(process.execPath, [capture].concat(args || []), Object.assign({}, opts || {}, { env: env, encoding: 'utf8', windowsHide: true }));
  const pathWas = process.env.PATH;
  // findDotnet looks for the file by name on PATH: dotnet beside it here,
  // dotnet.exe on Windows, made for this part alone (pwsh below would take
  // an empty dotnet.exe before dotnet.cmd).
  const exeName = path.join(bin, 'dotnet.exe');
  if (onWindows) { fs.writeFileSync(exeName, ''); }
  process.env.PATH = bin + path.delimiter + (pathWas || '');
  process.env.TS5292_CALLS = calls;
  let lc = null;
  try { lc = require('./launcher-csc'); } catch (e) { console.log('      ' + e.message); }
  yes('launcher-csc.js loads and finds the stand-in dotnet', !!lc && !!lc.dotnet);
  if (lc && lc.dotnet) {
    fresh();
    const tag = crypto.randomBytes(8).toString('hex');
    let said = '';
    try { lc.build({ sources: ['// ts-5292 ' + tag + '\nnamespace Thornswood { public static class Ts5292 { } }\n'] }); } catch (e) { said = e.message; }
    const b = builds();
    yes('1. build() ran dotnet build on a project of its own, which the stand-in refused', b.length === 1 && !!b[0].proj && /refused it/.test(said));
    yes('1. and that project asks git nothing: ' + OFF, b.length === 1 && !!b[0].proj && b[0].proj.indexOf(OFF) >= 0);
    fresh();
    const projectDll = (() => { try { return lc.buildProject(); } catch (e) { return null; } })();
    const p = builds();
    if (projectDll) {
      // A build of this state of launcher/app was kept in out/harness by an
      // earlier harness, so buildProject ran no dotnet: its command is read
      // from its text instead.
      const text = fs.readFileSync(path.join(__dirname, 'launcher-csc.js'), 'utf8');
      const fn = text.slice(text.indexOf('function buildProject('), text.indexOf('function run('));
      yes('1. buildProject() passes ' + FLAG + ' to dotnet (read from its text: a kept build answered)', fn.indexOf("'" + FLAG + "'") >= 0);
    } else {
      yes('1. buildProject() passes ' + FLAG + ' to dotnet build', p.length === 1 && p[0].args.indexOf(FLAG) >= 0);
    }
  }
  cp.spawnSync = real;
  process.env.PATH = pathWas;
  fs.rmSync(exeName, { force: true });

  // ---- 2. Launcher-Csc.ps1 --------------------------------------------------
  const ps = path.join(work, 'drive.ps1');
  const tag = crypto.randomBytes(8).toString('hex');
  // Exercise both manifest publish paths on either OS. A distinct refusal
  // proves the child saw the settings and its exit reached the caller.
  // The only publisher under this scratch root is the stand-in.
  const manifest = path.join(REPO, 'launcher/tests/test-app-manifest.ps1');
  const release = path.join(work, 'scripts/release');
  fs.mkdirSync(release, { recursive: true });
  fs.writeFileSync(path.join(release, 'Build-Launcher.ps1'), [
    'param($Root, $Version, [switch]$NoPause, [switch]$NoSign)',
    'if ($env:EnableSourceControlManagerQueries -cne "false" -or !$NoPause -or !$NoSign) { exit 7 }',
    'if ($Root -cne "test folder" -or $Version -cne "1.2.3") { exit 8 }',
    'exit 17',
  ].join('\n') + '\n');
  fs.writeFileSync(ps, [
    "$ErrorActionPreference = 'Stop'",
    ". '" + path.join(__dirname, 'Launcher-Csc.ps1').replace(/'/g, "''") + "'",
    "Write-Host ('DOTNET ' + $LauncherDotnet)",
    "try { $null = Build-LauncherCode -Source '// ts-5292 " + tag + "' } catch { Write-Host ('REFUSED ' + ($_.Exception.Message -split \"`n\")[0]) }",
    "$ast = [Management.Automation.Language.Parser]::ParseFile('" + manifest.replace(/'/g, "''") + "', [ref]$null, [ref]$null)",
    '$publish = $ast.Find({ param($n) $n -is [Management.Automation.Language.IfStatementAst] -and $n.Clauses[0].Item1.Extent.Text -eq \'$OnWindows\' }, $true)',
    'if (!$publish) { throw "No manifest publish branch" }',
    '$runPublish = [scriptblock]::Create($publish.Extent.Text)',
    '$repo = $PSScriptRoot; $Root = "test folder"; $want = @("1.2.3", "1.2.3.0")',
    '$OnWindows = $true; $env:EnableSourceControlManagerQueries = "true"',
    'function Yes($what, $ok) { if ($ok) { throw "Unexpected success from the stand-in" } }',
    '& $runPublish',
    'if ($LASTEXITCODE -eq 17 -and $env:EnableSourceControlManagerQueries -ceq "true") { Write-Host "MANIFEST isolated" }',
    '$OnWindows = $false; $projPath = Join-Path $repo "Thornswood.csproj"',
    '$LauncherDotnet = Join-Path $repo "bin/' + (onWindows ? 'dotnet.cmd' : 'dotnet') + '"',
    '& $runPublish',
    'if ($env:EnableSourceControlManagerQueries -cne "true") { throw "The publish changed the calling environment" }',
  ].join('\n') + '\n');
  fresh();
  let pw = null;
  for (const exe of ['pwsh', 'pwsh.exe']) {
    const r = cp.spawnSync(exe, ['-NoProfile', '-NonInteractive', '-File', ps], { encoding: 'utf8', env: env, maxBuffer: 1 << 24, windowsHide: true });
    if (!r.error) { pw = r; break; }
  }
  yes('pwsh runs Build-LauncherCode with the stand-in dotnet', !!pw && /^DOTNET .*dotnet/m.test(pw.stdout || '') && /^REFUSED Build-LauncherCode: the \.NET SDK refused it/m.test(pw.stdout || ''));
  if (pw && pw.status !== 0) { console.log(((pw.stdout || '') + (pw.stderr || '')).trim()); }
  const c = builds();
  yes('2. Build-LauncherCode ran dotnet build on a project of its own', c.length === 1 && !!c[0].proj);
  yes('2. and that project asks git nothing: ' + OFF, c.length === 1 && !!c[0].proj && c[0].proj.indexOf(OFF) >= 0);
  // Build-LauncherProject is kept by the state of launcher/app, which an
  // earlier harness may already have built, so its command is read.
  const pst = fs.readFileSync(path.join(__dirname, 'Launcher-Csc.ps1'), 'utf8');
  const lp = pst.slice(pst.indexOf('function Build-LauncherProject'), pst.indexOf('function Invoke-LauncherExe'));
  const line = lp.split('\n').find((l) => /& \$LauncherDotnet build /.test(l)) || '';
  yes("2. Build-LauncherProject's dotnet build passes " + FLAG, line.indexOf("'" + FLAG + "'") >= 0);

  // ---- 3. voice-launcher.js -------------------------------------------------
  // Its build is kept in the temp folder by the hash of its sources, so its
  // command is read from its text, the one dotnet build in it.
  const vt = fs.readFileSync(path.join(__dirname, 'voice-launcher.js'), 'utf8');
  const vb = vt.slice(vt.indexOf("cp.spawnSync(dotnet, ['build'"));
  const va = vb.slice(0, vb.indexOf(']'));
  yes('3. voice-launcher.js has one dotnet build', (vt.match(/cp\.spawnSync\(dotnet, \['build'/g) || []).length === 1);
  yes("3. and it passes " + FLAG, va.indexOf("'" + FLAG + "'") >= 0);

  // ---- 4. Direct builds outside the helpers ---------------------------------
  const windowProject = path.join(REPO, 'launcher/tests/window-starts/WindowStarts.csproj');
  const { noComments } = require('./html-comments');
  const windowXml = noComments(fs.readFileSync(windowProject, 'utf8'));
  yes('4. WindowStarts.csproj disables git queries for every window check', windowXml.split(/\r?\n/).some((line) => line.trim() === OFF));
  for (const file of ['launcher/tests/test-move.ps1', 'tests/test-2019-ship-roots.ps1']) {
    const lines = fs.readFileSync(path.join(REPO, file), 'utf8').split('\n')
      .filter((l) => /&\s+\$LauncherDotnet\s+build\b/i.test(l));
    yes('4. each direct build in ' + file + ' passes ' + FLAG,
      lines.length > 0 && lines.every((l) => l.split('#')[0].includes("'" + FLAG + "'")));
  }

  // ---- 5. Manifest publish --------------------------------------------------
  yes('5. only the Windows test publisher disables Git queries and its failure reaches the harness',
    !!pw && pw.status === 0 && /^MANIFEST isolated$/m.test(pw.stdout || ''));
  const publish = taken().filter((c) => c.args[0] === 'publish');
  yes('5. the Linux test publish passes ' + FLAG,
    publish.length === 1 && publish[0].args.includes(FLAG) && publish[0].args.includes('-p:PublishAot=false'));
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
