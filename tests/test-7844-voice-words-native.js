// test-7844-voice-words-native.js
//
//     node tests\test-7844-voice-words-native.js
//
// The launcher makes your own voice into words with whisper.cpp, the four
// native libraries of the Whisper.net.Runtime package beside Thornswood.exe
// (#7844). whisper_full takes its parameters by value, a struct of 304
// bytes, and the launcher lays that struct out itself
// (launcher\app\VoiceWhisperNative.cs, FullParams), naming the fields it
// sets. A field at the wrong offset would be a setting written into another
// one, which no compile can see and no test of the session would show. So
// this has the voice driver read whisper's own defaults out of the
// package's libraries through that very struct (tests\voice-launcher\
// WhisperDefaults.cs) and holds every named field to the default whisper.h
// gives it: only a struct where whisper keeps them reads all of them right.
// Off Windows it reads the package's linux-x64 libraries, built from the
// same whisper.cpp, whose struct is the same on both (no field is a long).
//
// It also holds the package version to one place: the launcher's project,
// which the driver reads it from.
//
// Needs the .NET 10 SDK (DOTNET names one). Read only, but for the voice
// driver's build in the temp folder.
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const VL = require('./voice-launcher');

const REPO = path.join(__dirname, '..');
let pass = 0, fail = 0;
function yes(what, cond, more) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (more !== undefined ? '  (' + more + ')' : '')); }
}
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8').replace(/\r\n/g, '\n');

const proj = read('launcher/app/Thornswood.csproj');
const ver = /<PackageDownload Include="Whisper\.net\.Runtime" Version="\[([^\]]+)\]" \/>/.exec(proj);
yes('Thornswood.csproj downloads Whisper.net.Runtime at one version (' + (ver ? ver[1] : 'none') + ')', !!ver);
const dlls = ['whisper.dll', 'ggml-whisper.dll', 'ggml-base-whisper.dll', 'ggml-cpu-whisper.dll'];
dlls.forEach(function (d) {
  const re = new RegExp('<None Include="\\$\\(NuGetPackageRoot\\)whisper\\.net\\.runtime/' + (ver ? ver[1].replace(/\./g, '\\.') : 'x') +
    '/build/win-x64/' + d.replace(/\./g, '\\.') + '" Link="' + d.replace(/\./g, '\\.') + '" CopyToOutputDirectory="PreserveNewest" CopyToPublishDirectory="PreserveNewest"');
  yes('  and puts its win-x64 ' + d + ' beside the exe, from that version', re.test(proj));
});
yes('  and references nothing else of Whisper.net', !/<PackageReference Include="Whisper\.net/.test(proj));
const driverProj = read('tests/voice-launcher/VoiceDriver.csproj');
yes('the voice driver takes the package\'s version from the launcher\'s project', /<WhisperRuntimeVersion>\$\(\[System\.Text\.RegularExpressions\.Regex\]::Replace\(\$\(LauncherProject\), '\(\?s\)\^\.\*\?Include="Whisper\.net\.Runtime"/.test(driverProj) &&
  /<PackageDownload Include="Whisper\.net\.Runtime" Version="\[\$\(WhisperRuntimeVersion\)\]" \/>/.test(driverProj));
const bl = read('scripts/release/Build-Launcher.ps1');
yes('Build-Launcher.ps1 puts the Visual C++ runtime whisper.cpp needs beside the exe, and stops when it cannot',
  ['msvcp140.dll', 'vcruntime140.dll', 'vcruntime140_1.dll', 'vcomp140.dll'].every(function (f) { return bl.indexOf("Name = '" + f + "'") >= 0; }) &&
  /if \(-not \$from\) \{ Die/.test(bl));

const b = VL.build();
const r = cp.spawnSync(b.dotnet, [b.dll, '--whisper-defaults'], { encoding: 'utf8', timeout: 120000 });
let d = null;
(r.stdout || '').split(/\r?\n/).forEach(function (l) {
  try { const e = JSON.parse(l); if (e.ev === 'whisper-defaults') { d = e; } } catch (e) { /* not a line of the driver's */ }
});
yes('the driver read whisper\'s defaults out of the package\'s libraries', r.status === 0 && !!d, (r.stderr || '').slice(0, 400) + (r.error ? String(r.error) : ''));
if (d) {
  const want = {
    size: 304, contextSize: 48,
    strategy: 0, maxTextContext: 16384,
    noContext: 1, noTimestamps: 0, singleSegment: 0, printSpecial: 0,
    printProgress: 1, printRealtime: 0, printTimestamps: 1,
    language: 'en', detectLanguage: 0, suppressBlank: 1, suppressNonSpeech: 0,
    temperature: 0, maxInitialTs: 1, lengthPenalty: -1, temperatureInc: 0.2,
    entropyThreshold: 2.4, logProbThreshold: -1, noSpeechThreshold: 0.6,
    useVad: 0, vadThreshold: 0.5, vadMinSpeechMs: 250, vadSpeechPadMs: 30,
    gpuDevice: 0, dtwTokenTimestamps: 0, dtwMemSize: 1024 * 1024 * 128
  };
  Object.keys(want).forEach(function (k) {
    const got = d[k], w = want[k];
    const ok = typeof w === 'number' ? Math.abs(got - w) < 1e-6 : got === w;
    yes(k + ' reads whisper\'s default ' + JSON.stringify(w), ok, 'read ' + JSON.stringify(got));
  });
  yes('threads reads whisper\'s default, at most four and at least one', d.threads >= 1 && d.threads <= 4, 'read ' + d.threads);
  yes('the GPU switch reads 0 or 1, a bool where whisper keeps it', d.useGpu === 0 || d.useGpu === 1, 'read ' + d.useGpu);
  yes('a model whisper will not load is an error with the file named, not a null carried on',
    /^whisper would not load the speech model .*no-such-whisper-model-/.test(d.loadMissing || ''), d.loadMissing);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
