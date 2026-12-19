<#
  test-4425-install-ship-root.ps1

      pwsh -NoProfile -File .\tests\test-4425-install-ship-root.ps1

  #4425. Install-Thornswood.ps1 (Install-Everything.cmd) installs into the
  play install unless -Root names another folder, and it handed that folder
  to its dev Ship as -Root every time. Ship then skipped the dev folder
  ship-roots.json records for this machine and its dev build check, and built
  the dev release in the folder Patrick plays from (decided 15 Oct: those
  stay apart from the build folders).

  This runs the real Install-Thornswood.ps1 in a scratch tree, with stand-ins
  for the launcher build, its install and Ship, and holds that:

    A  with no -Root, the run installs into the play install
       (THORNSWOOD_INSTALL here) and its Ship is given no -Root, so Ship reads
       the recorded dev folder itself;
    B  with -Root given, Ship is given that same folder;
    C  either way the Ship is a dev one;
    D  the check sees the old state: the publish block as it was hands Ship
       the play install with no -Root given.

  Nothing leaves the machine. Under ten seconds.
#>
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$ok, [string]$why = '') {
    if ($ok) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red; if ($why) { Write-Host ('      ' + ($why -replace "`n", "`n      ")) } }
}

$work = [IO.Path]::Combine([IO.Path]::GetTempPath(), 'ts-4425-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$dev = [IO.Path]::Combine($work, 'scripts', 'dev')
$rel = [IO.Path]::Combine($work, 'scripts', 'release')
$vps = [IO.Path]::Combine($work, 'scripts', 'vps')
$play = [IO.Path]::Combine($work, 'play')
$other = [IO.Path]::Combine($work, 'other')
$calls = [IO.Path]::Combine($work, 'calls.log')
$saved = @{ TS_4425_CALLS = $env:TS_4425_CALLS; THORNSWOOD_SCRATCH_ROOT = $env:THORNSWOOD_SCRATCH_ROOT; THORNSWOOD_INSTALL = $env:THORNSWOOD_INSTALL }

$stubBuild = @'
param([string]$Root, [string]$OutDir, [switch]$NoPause)
exit 0
'@
$stubInstall = @'
param([string]$Root, [string]$From, [switch]$NoPause)
Add-Content -LiteralPath $env:TS_4425_CALLS -Value ('install ' + $Root)
exit 0
'@
$stubShip = @'
param([Parameter(Position = 0)][string]$Notes, [string]$Root, [switch]$NoPause, [string]$Channel)
$given = if ($PSBoundParameters.ContainsKey('Root')) { 'root ' + $Root } else { 'no root' }
Add-Content -LiteralPath $env:TS_4425_CALLS -Value ('ship ' + $Channel + ' ' + $given)
exit 0
'@
$stubClose = @'
function Test-GameRunning { param([string]$Root) return $false }
'@

function Invoke-Install([string]$script, [string[]]$more) {
    if (Test-Path -LiteralPath $calls) { Remove-Item -LiteralPath $calls -Force }
    $pwsh = (Get-Process -Id $PID).Path
    $args0 = @('-NoProfile', '-File', $script, '-Only', 'launcher', '-NoPause', '-Notes', 'test',
               '-Server', $work, '-Client', $work, '-ServerIp', '127.0.0.1') + $more
    $out = (& $pwsh @args0 2>&1 | Out-String)
    $code = $LASTEXITCODE
    $log = @(if (Test-Path -LiteralPath $calls) { Get-Content -LiteralPath $calls })
    return [pscustomobject]@{ Code = $code; Out = $out; Calls = $log }
}

try {
    foreach ($d in $dev, $rel, $vps, $play, $other) { $null = New-Item -ItemType Directory -Force -Path $d }
    $install = [IO.Path]::Combine($dev, 'Install-Thornswood.ps1')
    Copy-Item -LiteralPath ([IO.Path]::Combine($Repo, 'scripts', 'dev', 'Install-Thornswood.ps1')) -Destination $install
    foreach ($f in 'Vps.ps1', 'vps.json') { Copy-Item -LiteralPath ([IO.Path]::Combine($Repo, 'scripts', 'vps', $f)) -Destination $vps }
    foreach ($f in 'Get-ScratchDir.ps1', 'Where.ps1') { Copy-Item -LiteralPath ([IO.Path]::Combine($Repo, 'scripts', 'release', $f)) -Destination $rel }
    Set-Content -LiteralPath ([IO.Path]::Combine($rel, 'Build-Launcher.ps1')) -Value $stubBuild -Encoding ASCII
    Set-Content -LiteralPath ([IO.Path]::Combine($rel, 'Install-Launcher.ps1')) -Value $stubInstall -Encoding ASCII
    Set-Content -LiteralPath ([IO.Path]::Combine($rel, 'Ship.ps1')) -Value $stubShip -Encoding ASCII
    Set-Content -LiteralPath ([IO.Path]::Combine($dev, 'Close-Launcher.ps1')) -Value $stubClose -Encoding ASCII
    $env:TS_4425_CALLS = $calls
    $env:THORNSWOOD_SCRATCH_ROOT = [IO.Path]::Combine($work, 'scratch')
    $env:THORNSWOOD_INSTALL = $play

    Write-Host 'A. no -Root:'
    $r = Invoke-Install $install @()
    $ships = @($r.Calls | Where-Object { $_ -like 'ship *' })
    Yes "the run exits 0 ($($r.Code))" ($r.Code -eq 0) $r.Out
    Yes "it installs into the play install ($($r.Calls -join '; '))" ($r.Calls -contains ('install ' + $play)) $r.Out
    Yes 'and its Ship is given no -Root, so Ship reads the recorded dev folder' ($r.Calls -contains 'ship dev no root') ($r.Calls -join '; ')

    Write-Host ''
    Write-Host 'B. -Root given:'
    $r = Invoke-Install $install @('-Root', $other)
    $ships += @($r.Calls | Where-Object { $_ -like 'ship *' })
    Yes "the run exits 0 ($($r.Code))" ($r.Code -eq 0) $r.Out
    Yes "it installs into that folder ($($r.Calls -join '; '))" ($r.Calls -contains ('install ' + $other)) $r.Out
    Yes 'and its Ship is given that same folder' ($r.Calls -contains ('ship dev root ' + $other)) ($r.Calls -join '; ')

    Write-Host ''
    Write-Host 'C. the Ship is a dev one:'
    Yes "both runs shipped once each, to dev ($($ships -join '; '))" ($ships.Count -eq 2 -and @($ships | Where-Object { $_ -notlike 'ship dev *' }).Count -eq 0)

    Write-Host ''
    Write-Host 'D. the old publish block:'
    $text = [IO.File]::ReadAllText($install)
    $fixed = [regex]::Match($text, "if \(\`$PSBoundParameters\.ContainsKey\('Root'\) -and \`$shipCmd\.Parameters\.ContainsKey\('Root'\)\) \{ \`$shipArgs\['Root'\] = \`$Root \}")
    Yes 'the publish block names -Root as given before it passes it' $fixed.Success
    $old = $text.Replace($fixed.Value, "if (`$shipCmd.Parameters.ContainsKey('Root'))    { `$shipArgs['Root'] = `$Root }")
    $oldFile = [IO.Path]::Combine($dev, 'Install-Thornswood-old.ps1')
    [IO.File]::WriteAllText($oldFile, $old)
    $r = Invoke-Install $oldFile @()
    Yes "as it was, Ship is handed the play install with no -Root given ($($r.Calls -join '; '))" ($r.Calls -contains ('ship dev root ' + $play)) $r.Out
}
catch {
    Yes ('the harness ran to the end: ' + $_.Exception.Message) $false
}
finally {
    foreach ($k in $saved.Keys) { [Environment]::SetEnvironmentVariable($k, $saved[$k]) }
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
exit ([int]($script:fail -gt 0))
