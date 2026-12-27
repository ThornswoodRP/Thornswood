<#
  test-4758-launcher-open-first.ps1

      pwsh -NoProfile -File tests\test-4758-launcher-open-first.ps1

  Issue #4758. Installing by hand with the launcher open stopped part way.
  Install-Thornswood.ps1 wrote the content, the client and the gamemode, and
  only its last step, the launcher's, closed the launcher, without asking; a
  program that could still not be written stopped the run there, the new
  game files beside the old launcher. Since #4824 the setup program has no
  such step: Velopack's Setup.exe asks, then stops the launcher running from
  its own folder before it unpacks, and the first-run window is that launcher.

  So the by-hand install looks for a launcher open on this install folder
  beside its Skyrim check, before any step writes. A copy of the real
  Install-Thornswood.ps1 runs in a scratch tree laid out like the real one,
  with stand-ins for the launcher steps and for Close-Launcher.ps1 that write
  down what they were asked:
    1. a launcher open and nobody to ask (-NoPause): it stops, exit 1, with
       nothing built, installed or closed;
    2. a launcher open and the answer no: it asks once and stops the same way;
    3. the answer yes: it closes the launcher, then runs the steps, exit 0;
    4. yes, and the launcher does not close: it stops before any step;
    5. no launcher open: nothing is asked and the steps run;
    6. a run whose steps write nothing (the preflight alone) asks nothing.

  Nothing is closed and nothing leaves the machine. Under ten seconds.
#>
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$ok, [string]$why = '') {
    if ($ok) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red; if ($why) { Write-Host ('      ' + ($why -replace "`n", "`n      ")) } }
}

$work = [IO.Path]::Combine([IO.Path]::GetTempPath(), 'ts-4758-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$dev = [IO.Path]::Combine($work, 'scripts', 'dev')
$rel = [IO.Path]::Combine($work, 'scripts', 'release')
$ops = [IO.Path]::Combine($work, 'scripts', 'ops')
$vps = [IO.Path]::Combine($work, 'scripts', 'vps')
$root = [IO.Path]::Combine($work, 'root')
$calls = [IO.Path]::Combine($work, 'calls.log')
$closed = [IO.Path]::Combine($work, 'closed')
$names = 'TS_4758_CALLS', 'TS_4758_OPEN', 'TS_4758_STAYS', 'TS_4758_ANSWER', 'TS_4758_CLOSED', 'TS_4758_LOCKED', 'THORNSWOOD_SCRATCH_ROOT'
$saved = @{}; foreach ($n in $names) { $saved[$n] = [Environment]::GetEnvironmentVariable($n) }

$stubBuild = @'
param([string]$Root, [string]$OutDir, [switch]$NoPause)
Add-Content -LiteralPath $env:TS_4758_CALLS -Value 'build'
exit 0
'@
$stubInstall = @'
param([string]$Root, [string]$From, [switch]$NoPause)
Add-Content -LiteralPath $env:TS_4758_CALLS -Value 'install'
exit 0
'@
$stubCheck = @'
param([string]$Root, [string]$Dist, [switch]$NoPause)
Add-Content -LiteralPath $env:TS_4758_CALLS -Value 'check'
exit 0
'@
# The launcher is open while TS_4758_OPEN is 1 and Stop-Launcher has not
# closed it; with TS_4758_STAYS it stays open whatever is done to it. Read-Host
# is a function here, so the script's question is answered by TS_4758_ANSWER.
$stubClose = @'
function Test-GameRunning { param([string]$Root) return $false }
function Get-LauncherProcesses {
    param([string]$Root)
    $exe = Join-Path $Root 'Launcher\Thornswood.exe'
    $open = ($env:TS_4758_OPEN -eq '1') -and -not (Test-Path -LiteralPath $env:TS_4758_CLOSED)
    $mine = @(if ($open) { [pscustomobject]@{ Id = 4758; ProcessName = 'Thornswood' } })
    return [pscustomobject]@{ Mine = $mine; Unknown = 0; Exe = $exe }
}
function Stop-Launcher {
    param([string]$Root)
    Add-Content -LiteralPath $env:TS_4758_CALLS -Value 'stop'
    if ($env:TS_4758_STAYS -ne '1') { Set-Content -LiteralPath $env:TS_4758_CLOSED -Value 'closed' }
    return $true
}
function Test-LauncherExeWritable { param([string]$Path) return ($env:TS_4758_LOCKED -ne '1') }
function Read-Host {
    param([Parameter(Position = 0)][string]$Prompt)
    if ($Prompt -match 'Close the launcher') { Add-Content -LiteralPath $env:TS_4758_CALLS -Value 'asked'; return $env:TS_4758_ANSWER }
    return ''
}
'@

function Invoke-Install([string[]]$more) {
    foreach ($f in $calls, $closed) { if (Test-Path -LiteralPath $f) { Remove-Item -LiteralPath $f -Force } }
    $pwsh = (Get-Process -Id $PID).Path
    $args0 = @('-NoProfile', '-File', [IO.Path]::Combine($dev, 'Install-Thornswood.ps1'),
               '-Root', $root, '-NoShip', '-Server', $root, '-Client', $root, '-ServerIp', '127.0.0.1') + $more
    $out = (& $pwsh @args0 2>&1 | Out-String)
    $code = $LASTEXITCODE
    $log = @(if (Test-Path -LiteralPath $calls) { Get-Content -LiteralPath $calls })
    return [pscustomobject]@{ Code = $code; Out = $out; Calls = ($log -join ',') }
}

try {
    foreach ($d in $dev, $rel, $ops, $vps, $root) { $null = New-Item -ItemType Directory -Force -Path $d }
    Copy-Item -LiteralPath ([IO.Path]::Combine($Repo, 'scripts', 'dev', 'Install-Thornswood.ps1')) -Destination $dev
    foreach ($f in 'Vps.ps1', 'vps.json') { Copy-Item -LiteralPath ([IO.Path]::Combine($Repo, 'scripts', 'vps', $f)) -Destination $vps }
    foreach ($f in 'Get-ScratchDir.ps1', 'Where.ps1') { Copy-Item -LiteralPath ([IO.Path]::Combine($Repo, 'scripts', 'release', $f)) -Destination $rel }
    Set-Content -LiteralPath ([IO.Path]::Combine($rel, 'Build-Launcher.ps1')) -Value $stubBuild -Encoding ASCII
    Set-Content -LiteralPath ([IO.Path]::Combine($rel, 'Install-Launcher.ps1')) -Value $stubInstall -Encoding ASCII
    Set-Content -LiteralPath ([IO.Path]::Combine($ops, 'Check-Chargen.ps1')) -Value $stubCheck -Encoding ASCII
    Set-Content -LiteralPath ([IO.Path]::Combine($dev, 'Close-Launcher.ps1')) -Value $stubClose -Encoding ASCII
    $env:TS_4758_CALLS = $calls
    $env:TS_4758_CLOSED = $closed
    $env:THORNSWOOD_SCRATCH_ROOT = [IO.Path]::Combine($work, 'scratch')

    Write-Host '1. a launcher open, nobody to ask:'
    $env:TS_4758_OPEN = '1'; $env:TS_4758_STAYS = '0'; $env:TS_4758_ANSWER = ''
    $r = Invoke-Install @('-Only', 'launcher', '-NoPause')
    Yes "the run exits 1 ($($r.Code))" ($r.Code -eq 1) $r.Out
    Yes "and builds, installs and closes nothing ($($r.Calls))" ($r.Calls -eq '')
    Yes 'it says the launcher is open and nothing was changed' ($r.Out -match 'launcher is open from' -and $r.Out -match 'Nothing was changed') $r.Out

    Write-Host ''
    Write-Host '2. a launcher open, the answer no:'
    $env:TS_4758_ANSWER = 'n'
    $r = Invoke-Install @('-Only', 'launcher')
    Yes "the run exits 1 ($($r.Code))" ($r.Code -eq 1) $r.Out
    Yes "it asked once and did nothing else ($($r.Calls))" ($r.Calls -eq 'asked')
    Yes 'and says nothing was changed' ($r.Out -match 'Nothing was changed') $r.Out

    Write-Host ''
    Write-Host '3. a launcher open, the answer yes:'
    $env:TS_4758_ANSWER = 'y'
    $r = Invoke-Install @('-Only', 'launcher')
    Yes "the run exits 0 ($($r.Code))" ($r.Code -eq 0) $r.Out
    Yes "it asked, closed the launcher, then built and installed ($($r.Calls))" ($r.Calls -eq 'asked,stop,build,install')

    Write-Host ''
    Write-Host '4. the answer yes, and the launcher does not close:'
    $env:TS_4758_STAYS = '1'
    $r = Invoke-Install @('-Only', 'launcher')
    Yes "the run exits 1 ($($r.Code))" ($r.Code -eq 1) $r.Out
    Yes "it asked and tried to close it, and ran no step ($($r.Calls))" ($r.Calls -eq 'asked,stop')
    Yes 'and says the launcher did not close and nothing was changed' ($r.Out -match 'did not close, so nothing was changed') $r.Out

    Write-Host ''
    Write-Host '4b. the launcher closed but the file is locked:'
    $env:TS_4758_STAYS = '0'
    $env:TS_4758_LOCKED = '1'
    $r = Invoke-Install @('-Only', 'launcher')
    Yes 'a locked file stops the install before the build' ($r.Code -eq 1 -and $r.Calls -eq 'asked,stop') $r.Out
    Yes 'the reason distinguishes a held file from a running launcher' ($r.Out -match 'file is still in use' -and $r.Out -notmatch 'did not close') $r.Out
    $env:TS_4758_LOCKED = '0'

    Write-Host '5. no launcher open:'
    $env:TS_4758_OPEN = '0'; $env:TS_4758_STAYS = '0'
    $r = Invoke-Install @('-Only', 'launcher', '-NoPause')
    Yes "the run exits 0 ($($r.Code))" ($r.Code -eq 0) $r.Out
    Yes "nothing is asked and the steps run ($($r.Calls))" ($r.Calls -eq 'build,install')

    Write-Host ''
    Write-Host '6. a launcher open, and only the preflight, which writes nothing:'
    $env:TS_4758_OPEN = '1'
    $r = Invoke-Install @('-Only', 'check', '-NoPause')
    Yes "the run exits 0 ($($r.Code))" ($r.Code -eq 0) $r.Out
    Yes "nothing is asked or closed and the preflight runs ($($r.Calls))" ($r.Calls -eq 'check')
}
catch {
    Yes ('the harness ran to the end: ' + $_.Exception.Message) $false
}
finally {
    foreach ($k in $saved.Keys) { [Environment]::SetEnvironmentVariable($k, $saved[$k]) }
    # A scratch folder left behind is a failure of this run, not something to
    # pass over: the error is written and the check below counts it.
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction Continue }
    Yes 'the scratch folder is removed' (-not (Test-Path -LiteralPath $work)) "$work is still there"
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
exit ([int]($script:fail -gt 0))
