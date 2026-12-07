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
    3. -IncludeEngineTools (#459) keeps working on its own: the C++ workload
       with what it recommends and Visual Studio's CMake, added to a Build
       Tools install that is there through Microsoft's installer, or put in
       fresh by the bootstrapper when none is. Either one is held to its
       Authenticode signature before it runs, and the bootstrapper is deleted
       unrun when it fails that.
    4. Install-Runner.ps1 asks the box for pwsh, node, python and git, and no
       longer for MSBuild, the 4.8.1 reference assemblies or WPF.
    5. Nothing in the scripts, the docs or the engine page tells anyone to
       run -IncludeBuildTools.
    6. The signature rule, run against a planted unsigned file (Windows only;
       SKIP elsewhere, which is not a pass).

  Read only, apart from one planted file under TEMP, which it removes.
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

# ---- 3. -IncludeEngineTools on its own ------------------------------------------
$from = $boot.IndexOf('if ($IncludeEngineTools) {')
$to = $boot.IndexOf('# --- Firewall', [Math]::Max(0, $from))
if ($to -lt 0) { $to = $boot.IndexOf('# --- report', [Math]::Max(0, $from)) }
$eng = if ($from -ge 0 -and $to -gt $from) { $boot.Substring($from, $to - $from) } else { '' }
Yes 'Bootstrap-VPS.ps1 takes -IncludeEngineTools, and its block is there' ($boot -match '\[switch\]\$IncludeEngineTools' -and $eng.Length -gt 0)
$adds = [regex]::Match($boot, '(?s)\$engineAdds = @\((.*?)\)').Groups[1].Value
Yes '  the C++ workload with what it recommends, and Visual Studio''s CMake, once, in $engineAdds' (
    "$adds" -match "'--add', 'Microsoft\.VisualStudio\.Workload\.VCTools', '--includeRecommended'" -and "$adds" -match "'--add', 'Microsoft\.VisualStudio\.Component\.VC\.CMake\.Project'" -and
    "$adds" -notmatch 'MSBuildTools|TargetingPack')
Yes '  found without asking for MSBuild: any Build Tools install vswhere lists' ($eng -notmatch 'Microsoft\.Component\.MSBuild' -and $eng -match "-latest -products '\*' -property installationPath")
Yes '  added to an install that is there through Microsoft''s setup.exe, held to its signature' (
    $eng -match "@\('modify', '--installPath'" -and $eng -match '(?s)Get-AuthenticodeSignature -LiteralPath \$setup.*?Microsoft Corporation.*?Start-Process -FilePath \$setup')
$sigAt = $eng.IndexOf('Get-AuthenticodeSignature -LiteralPath $vsBoot')
$runAt = $eng.IndexOf('Start-Process -FilePath $vsBoot')
$delAt = $eng.IndexOf('Remove-Item -LiteralPath $vsBoot', [Math]::Max(0, $sigAt))
Yes '  or put in fresh by the bootstrapper when none is, its signature checked before it runs' ($eng -match 'https://aka\.ms/vs/17/release/vs_buildtools\.exe' -and $sigAt -gt 0 -and $runAt -gt $sigAt)
Yes '  Valid and signed by Microsoft Corporation, or deleted unrun' (
    $eng -match "\.Status\)`" -ne 'Valid'" -and $eng -match "-notmatch '\^CN=Microsoft Corporation,'" -and $delAt -gt $sigAt -and $delAt -lt $runAt)
Yes '  quietly, waiting for it, with no restart, and 0 and 3010 count as done' ($eng -match "'--quiet', '--wait', '--norestart'" -and $eng -match '\$p\.ExitCode -ne 0 -and \$p\.ExitCode -ne 3010')
Yes '  and checks afterwards that the compiler and CMake are where Build-Engine.ps1 looks' ($eng -match '(?s)Start-Process.*\$et = Test-EngineTools' -and $boot -match 'Common7\\IDE\\CommonExtensions\\Microsoft\\CMake\\CMake\\bin\\cmake\.exe')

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

# ---- 6. the signature rule, run -------------------------------------------------
. (Join-Path (Join-Path $Repo 'tests') 'Windows.ps1')
if (-not $OnWindows) {
    Write-Host 'SKIP  the signature rule, run: Authenticode signatures are read only on Windows'
} else {
    $plant = Join-Path ([IO.Path]::GetTempPath()) ('ts5374-' + [guid]::NewGuid().ToString('N') + '.exe')
    try {
        [IO.File]::WriteAllBytes($plant, [byte[]](0x4D, 0x5A, 0, 0))
        $sig = Get-AuthenticodeSignature -LiteralPath $plant
        $who = if ($sig.SignerCertificate) { $sig.SignerCertificate.Subject } else { '' }
        Yes "an unsigned file is refused by that rule (status $($sig.Status))" ("$($sig.Status)" -ne 'Valid' -or $who -notmatch '^CN=Microsoft Corporation,')
        $csc = Get-WindowsPath 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
        if (Test-Path -LiteralPath $csc) {
            # Valid, but signed by "Microsoft Windows", not "Microsoft Corporation"
            # as the bootstrapper is: the rule must read the signer.
            $s2 = Get-AuthenticodeSignature -LiteralPath $csc
            $w2 = if ($s2.SignerCertificate) { $s2.SignerCertificate.Subject } else { '' }
            if ("$($s2.Status)" -eq 'Valid' -and $w2 -notmatch '^CN=Microsoft Corporation,') {
                Yes "  a validly signed file from another signer is refused too (csc.exe, '$($w2.Split(',')[0])')" ("$($s2.Status)" -ne 'Valid' -or $w2 -notmatch '^CN=Microsoft Corporation,')
            }
        }
    } finally {
        Remove-Item -LiteralPath $plant -Force -ErrorAction SilentlyContinue
    }
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
