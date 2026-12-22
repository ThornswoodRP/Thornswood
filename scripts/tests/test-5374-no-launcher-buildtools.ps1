<#
  test-5374-no-launcher-buildtools.ps1
      pwsh -NoProfile -File .\scripts\tests\test-5374-no-launcher-buildtools.ps1

  Issue #5374. Until the flip (#4013, #4983) the launcher was built with
  MSBuild on the box's runners whenever GitHub's runner was refused, so
  Bootstrap-VPS.ps1 -IncludeBuildTools put MSBuild and the .NET Framework 4.8.1
  targeting pack there (#498), and Install-Runner.ps1 refused a box without
  them or WPF. Since then the launcher is .NET 10 and Native AOT (#4823) and
  builds only on GitHub's hosted runners, and no workflow runs on the box but
  the ops repository's box jobs, none of which builds anything. So the box
  runners never build the launcher, and the option goes.

  What it holds:
    1. Every workflow here runs on GitHub's hosted runners: no runs-on names
       self-hosted or a box label (the reason the option can go).
    2. Bootstrap-VPS.ps1 has no -IncludeBuildTools and installs no MSBuild
       workload and no 4.8.1 targeting pack, and its header says why.
    3. With -IncludeEngineTools gone too (#8517), Bootstrap-VPS.ps1 puts no
       part of Visual Studio on the box: no vswhere look, no bootstrapper, no
       setup.exe.
    4. Install-Runner.ps1 asks the box for pwsh, node, python and git, and no
       longer for MSBuild, the 4.8.1 reference assemblies or WPF.
    5. Nothing in the scripts, the docs or the engine page tells anyone to
       run -IncludeBuildTools.

  Read only.
#>
[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$ok) {
    if ($ok) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

$Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
function ReadLf([string]$rel) { ([IO.File]::ReadAllText((Join-Path $Repo $rel))) -replace "`r`n", "`n" }
$boot = ReadLf 'scripts\vps\Bootstrap-VPS.ps1'
$runner = ReadLf 'scripts\deploy\Install-Runner.ps1'

foreach ($f in 'scripts\vps\Bootstrap-VPS.ps1', 'scripts\deploy\Install-Runner.ps1') {
    $errs = $null
    [void][Management.Automation.Language.Parser]::ParseFile((Join-Path $Repo $f), [ref]$null, [ref]$errs)
    Yes "$f parses" (@($errs).Count -eq 0)
}

# ---- 1. no workflow builds on the box ----------------------------------------
$wfDir = Join-Path $Repo '.github\workflows'
$onBox = @(Get-ChildItem -LiteralPath $wfDir -Filter '*.yml' -File | Where-Object {
    [IO.File]::ReadAllText($_.FullName) -match '(?m)^[^#\n]*runs-on:[^#\n]*(self-hosted|thornswood-(vps|pr|build))' } | ForEach-Object { $_.Name })
Yes ('every workflow runs on GitHub''s hosted runners, none on the box' + $(if ($onBox.Count) { ' (on the box: ' + ($onBox -join ', ') + ')' })) ($onBox.Count -eq 0)

# ---- 2. Bootstrap-VPS.ps1 puts nothing on the box for the launcher -------------
Yes 'Bootstrap-VPS.ps1 has no -IncludeBuildTools' ($boot -notmatch '\$IncludeBuildTools')
Yes '  installs no MSBuild workload and no .NET Framework 4.8.1 targeting pack' (
    $boot -notmatch 'Microsoft\.VisualStudio\.Workload\.MSBuildTools' -and $boot -notmatch 'Microsoft\.Net\.Component\.4\.8\.1\.TargetingPack' -and $boot -notmatch 'Test-BuildTools')
Yes '  and its header says the box runners never build the launcher (#5374)' ($boot -match '#5374' -and $boot -match 'never build the launcher')

# ---- 3. no part of Visual Studio at all (#8517 took the engine tools) ----------
Yes 'Bootstrap-VPS.ps1 has no -IncludeEngineTools, no vswhere look, no bootstrapper and no setup.exe' (
    $boot -notmatch '\$IncludeEngineTools' -and $boot -notmatch 'vswhere' -and $boot -notmatch 'vs_buildtools' -and $boot -notmatch 'Installer\\setup\.exe')

# ---- 4. Install-Runner.ps1 asks for what the box jobs run ----------------------
Yes 'Install-Runner.ps1 still asks the box for pwsh, node, python and git' ($runner -match 'foreach \(`\$c in ''pwsh'',''node'',''python'',''git''\)')
Yes '  and no longer for MSBuild, the 4.8.1 reference assemblies or WPF' (
    $runner -notmatch "MISSING msbuild|MISSING net481refs|MISSING wpf|PresentationFramework|Microsoft\.Component\.MSBuild")
Yes '  and never names -IncludeBuildTools' ($runner -notmatch 'IncludeBuildTools')

# ---- 5. nobody is told to run it ------------------------------------------------
$told = @()
foreach ($d in 'scripts', 'docs', 'engine\README.md') {
    $p = Join-Path $Repo $d
    if (-not (Test-Path -LiteralPath $p)) { continue }
    $files = if (Test-Path -LiteralPath $p -PathType Leaf) { @(Get-Item -LiteralPath $p) } else { @(Get-ChildItem -LiteralPath $p -Recurse -File -Include '*.ps1', '*.md', '*.js', '*.json') }
    foreach ($f in $files) {
        if ($f.Name -eq 'test-5374-no-launcher-buildtools.ps1') { continue }
        if ([IO.File]::ReadAllText($f.FullName) -match 'IncludeBuildTools') { $told += $f.FullName.Substring($Repo.Length + 1) }
    }
}
Yes ('no script or page names -IncludeBuildTools' + $(if ($told.Count) { ' (' + ($told -join ', ') + ')' })) ($told.Count -eq 0)

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
