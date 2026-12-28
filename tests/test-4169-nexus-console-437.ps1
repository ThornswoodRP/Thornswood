<#
  test-4169-nexus-console-437.ps1

      pwsh -NoProfile -File .\tests\test-4169-nexus-console-437.ps1

  tests\test-2914-nexus-scripts.ps1 holds nexus-collection.js to a mod name
  with a letter outside ASCII. Node writes UTF-8, and PowerShell decodes a
  program's output in [Console]::OutputEncoding, which is code page 437 on an
  English Windows console, so the name came back as other letters and the
  check failed there unless the console had been set to UTF-8 (#4169).

  HOW. The Nexus test runs the accented patch-output case in a child whose
  console encoding is code page 437, as on an English Windows machine. The
  full Nexus stand-in test runs separately.

  The child has a console of its own. The gate starts its harnesses on one
  console, and a code page set on it stays after the process that set it has
  ended: every harness started later wrote and read its text in 437, and
  test-5958-bot-runner.ps1 got its check mark back as a square root sign
  whenever it ran after this one (#5438, 20 and 23 Dec 2026). So this also
  reads the shared console's code page before and after, each time in a new
  process, since a running one keeps the encoding it read first.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$Shell = (Get-Process -Id $PID).Path
$Nexus = Join-Path (Join-Path $Repo 'tests') 'test-2914-nexus-scripts.ps1'

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

$check = 'nexus-collection.js gives two entries their file lists, adds a patch to an entry with none and to one that has one, and says each'
$child = "[Console]::OutputEncoding = [Text.Encoding]::GetEncoding(437); 'CODEPAGE ' + [Console]::OutputEncoding.CodePage; & '" + $Nexus.Replace("'", "''") + "' -ConsoleEncodingOnly; exit " + '$LASTEXITCODE'
function Get-SharedCodePage { (& $Shell -NoProfile -NonInteractive -Command '[Console]::OutputEncoding.CodePage' | Out-String).Trim() }
$sharedBefore = Get-SharedCodePage
$psi = New-Object Diagnostics.ProcessStartInfo
$psi.FileName = $Shell
foreach ($a in @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', $child)) { [void]$psi.ArgumentList.Add($a) }
# CreateNoWindow gives the child a console of its own, with no window.
$psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
$p = [Diagnostics.Process]::Start($psi)
$err = $p.StandardError.ReadToEndAsync()
$out = $p.StandardOutput.ReadToEnd()
$p.WaitForExit()
$childExit = $p.ExitCode
$out += "`n" + $err.GetAwaiter().GetResult()
$sharedAfter = Get-SharedCodePage

Yes 'the child''s console decodes in code page 437' ($out -match '(?m)^CODEPAGE 437\s*$')
Yes "the console this harness shares keeps its code page ($sharedBefore before, $sharedAfter after)" ($sharedBefore -match '^\d+$' -and $sharedAfter -eq $sharedBefore)
Yes 'the accent case exits successfully' ($childExit -eq 0)
Yes ('under it, the check on the accented mod name passes: ' + $check) ($out.Contains('PASS  ' + $check) -and -not $out.Contains('FAIL  ' + $check))
if ($script:fail) { $out.TrimEnd() -split "`r?`n" | Where-Object { $_ -match '^(FAIL|CODEPAGE)|passed, \d+ failed' } | ForEach-Object { Write-Host ('      ' + $_) } }

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
