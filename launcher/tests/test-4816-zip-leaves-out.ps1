<#
  test-4816-zip-leaves-out.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4816-zip-leaves-out.ps1

  Issue #4816. The support report's summary names the server only as main or
  dev (#3565), because a zip posted to Discord is a page too. But Report()
  copied launcher.log into the same zip whole, and the log writes the
  server's address and port each time voice is set up ("Voice: on for
  <address>:<port> as profile <n>"), the profile number with it, and the
  address again in the server check's URL. Now the zip's copy has both left
  out (Diag.LeaveOut, Diag.LeftOut), the log on the PC is untouched (the
  privacy page says what it holds), and the Diagnostics words say so.

  WHAT THIS HOLDS THE LAUNCHER TO.
    1. From the code: Report runs LeaveOut on the zip's launcher.log after
       the refused lines are added and before the zip is made, with the
       server address from the config; the Diagnostics words say it.
    2. The real launcher, built with its SDK: LeftOut takes the address out
       of the line Voice writes and the server check's URL, takes every
       "profile <n>" out, leaves the rest of each line as it was, and leaves
       a log with neither alone.

  Changes nothing outside its own compile.
#>
$ErrorActionPreference = 'Stop'
$Here = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $Here 'tests/Launcher-Csc.ps1')
$pass = 0; $fail = 0
function Yes([string]$what, [bool]$ok) { if ($ok) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" } }
function Done { Write-Host ''; Write-Host "$pass passed, $fail failed"; if ($fail) { exit 1 } else { exit 0 } }

$diag = [IO.File]::ReadAllText((Join-Path $Here 'launcher/app/Diag.cs')) -replace "`r`n", "`n"

# ---- 1. from the code ----------------------------------------------------------
$grab = $diag.IndexOf('Grab(work, "launcher.log", Paths.LogFile);')
$refused = $diag.IndexOf('LauncherLog.AppendRefusedToReport(Path.Combine(work, "launcher.log"));')
$leave = $diag.IndexOf('LeaveOut(Path.Combine(work, "launcher.log"), cfg.ServerAddress);')
$zip = $diag.IndexOf('ZipFile.CreateFromDirectory(work, zip')
Yes '1. Report leaves the address and profile numbers out of the zip''s launcher.log' ($leave -ge 0)
Yes '1. after the log and its refused lines are in the copy, and before the zip is made' ($grab -ge 0 -and $refused -gt $grab -and $leave -gt $refused -and $zip -gt $leave)
Yes '1. the Diagnostics words say the copy leaves them out' ($diag.Contains('"The zip''s copy of the launcher log leaves out the server''s address and your profile number. "'))

Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet)
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

# ---- 2. the real launcher ---------------------------------------------------------
$asm = Add-LauncherAssembly
$m = $asm.GetType('Thornswood.Diag', $true).GetMethod('LeftOut')
function LeftOut([string]$t, [string]$a) { return [string]$m.Invoke($null, @($t, $a)) }

$addr = 'play.example.invalid'
$voice = '2026-11-30 09:12:01  Voice: on for ' + $addr + ':7778 as profile 4417'
$got = LeftOut $voice $addr
Yes '2. the voice line loses the address and the profile number' (-not $got.Contains($addr) -and -not ($got -match 'profile\s+\d'))
Yes '2.   and keeps the rest of the line as it was' ($got -eq '2026-11-30 09:12:01  Voice: on for (the server):7778 as profile (number left out)')
$url = 'Server check: http://' + $addr.ToUpperInvariant() + ':7779/online.json did not answer'
Yes '2. the server check''s URL loses the address, whatever its case' ((LeftOut $url $addr) -eq 'Server check: http://(the server):7779/online.json did not answer')
$two = 'Auto join wrote profile 5 instead of profile 7. Could not check profile 12 in with thornswood.net'
Yes '2. every profile number in a line goes' ((LeftOut $two $addr) -eq 'Auto join wrote profile (number left out) instead of profile (number left out). Could not check profile (number left out) in with thornswood.net')
$plain = "2026-11-30 09:12:00  Launcher 1.3.140 started`r`nMicrophone: Headset`r`n"
Yes '2. a log with neither is left exactly as it was' ((LeftOut $plain $addr) -eq $plain)
Yes '2. no address in the config leaves the text alone but the profile numbers' ((LeftOut ('on for ' + $addr + ' as profile 3') '') -eq ('on for ' + $addr + ' as profile (number left out)'))
Yes '2. an empty log stays empty' ((LeftOut '' $addr) -eq '')
Done
