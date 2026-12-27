// test-5045-manifest-utc.js
//
//     node tests/test-5045-manifest-utc.js
//
// Issue #5045. The installer's manifest gave its build time as the build
// machine's local time with a UTC mark (Z), so it was hours off, and anyone
// matching an installer to a build by that time picked the wrong one. Main
// writes it from UTC now (New-SignedManifest.ps1, the package's signed
// manifest, and Release-Manifest.ps1, the release's), and nothing held it.
// This does, two ways:
//   1. From the source: each manifest's "made" line takes its time from UTC
//      ([DateTime]::UtcNow or .ToUniversalTime()) before the Z goes on, and
//      the same rule turns away a planted local time with a Z.
//   2. Run: each "made" expression, evaluated in a child PowerShell whose
//      clock is set to Mountain time, gives the UTC time of the moment, not
//      the local one. Where the child cannot be put on another clock (Windows
//      reads no TZ), it says so, and part 1 still holds the line.
//
// Writes nothing, and connects to nothing.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO = path.join(__dirname, '..');
const CR = String.fromCharCode(13);
let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

const MANIFESTS = ['scripts/release/New-SignedManifest.ps1', 'scripts/release/Release-Manifest.ps1'];

// The time a "made" line writes: everything after the = up to the end of the
// line (a hashtable entry, so no trailing separator).
function madeOf(text) {
  const m = /^[ \t]*made[ \t]*=[ \t]*(.+?)[ \t]*$/m.exec(text);
  return m ? m[1] : null;
}
// The rule: a time written with a Z is taken from UTC first.
function fromUtc(expr) {
  const zMarked = /ssZ'|ss'Z'"|ssZ"/.test(expr);
  const utc = /\[DateTime\]::UtcNow\b|\.ToUniversalTime\(\)/i.test(expr);
  return zMarked && utc;
}

// ---- 1. from the source ------------------------------------------------------
const made = {};
for (const rel of MANIFESTS) {
  const text = fs.readFileSync(path.join(REPO, rel), 'utf8').split(CR).join('');
  const expr = madeOf(text);
  made[rel] = expr;
  yes('1. ' + rel + ' writes a made time', expr !== null);
  if (expr === null) continue;
  yes('1.   from UTC, with its Z (' + expr + ')', fromUtc(expr));
}
yes('1. the rule turns away local time with a Z, as the installer manifest wrote it',
  !fromUtc("(Get-Date).ToString('yyyy-MM-ddTHH:mm:ssZ')") && !fromUtc("[DateTime]::Now.ToString(\"yyyy-MM-dd'T'HH:mm:ss'Z'\")"));

// ---- 2. run on another clock -------------------------------------------------
const pwsh = process.platform === 'win32' ? 'pwsh.exe' : 'pwsh';
const env = Object.assign({}, process.env, { TZ: 'America/Denver' });
function ask(script) {
  const r = spawnSync(pwsh, ['-NoProfile', '-NonInteractive', '-Command', script], { env, encoding: 'utf8' });
  return { code: r.status, out: String(r.stdout || '').trim(), err: String(r.stderr || '').trim() };
}
const offset = ask('[TimeZoneInfo]::Local.GetUtcOffset([DateTime]::UtcNow).TotalMinutes');
if (offset.code !== 0) {
  yes('2. PowerShell runs here', false, offset.err);
} else if (Number(offset.out) === 0) {
  console.log('NOTE  2. this machine cannot put a child PowerShell on another clock (offset 0), so the run half tells nothing here; part 1 holds the line');
} else {
  yes('2. the child PowerShell runs on Mountain time (' + offset.out + ' minutes from UTC)', Number(offset.out) < 0);
  for (const rel of MANIFESTS) {
    const expr = made[rel];
    if (!expr) continue;
    const r = ask('$before = [DateTime]::UtcNow; $said = ' + expr + '; $after = [DateTime]::UtcNow; ' +
      "$at = [DateTime]::ParseExact($said, 'yyyy-MM-ddTHH:mm:ssZ', [Globalization.CultureInfo]::InvariantCulture, " +
      "[Globalization.DateTimeStyles]'AssumeUniversal,AdjustToUniversal'); " +
      "if ($at -ge $before.AddSeconds(-1) -and $at -le $after.AddSeconds(1)) { 'utc ' + $said } else { 'off ' + $said + ' at ' + $before.ToString('o') }");
    yes('2. ' + rel + "'s made time, run on Mountain time, is the UTC time of the moment", r.code === 0 && r.out.startsWith('utc '), r.out || r.err);
  }
  const planted = ask("$before = [DateTime]::UtcNow; $said = (Get-Date).ToString('yyyy-MM-ddTHH:mm:ssZ'); " +
    "$at = [DateTime]::ParseExact($said, 'yyyy-MM-ddTHH:mm:ssZ', [Globalization.CultureInfo]::InvariantCulture, " +
    "[Globalization.DateTimeStyles]'AssumeUniversal,AdjustToUniversal'); " +
    "if ([Math]::Abs(($at - $before).TotalMinutes) -gt 30) { 'off' } else { 'same' }");
  yes('2. and a local time with a Z, run the same way, is hours off, so this would catch it', planted.out === 'off', planted.out || planted.err);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
