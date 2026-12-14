<#
  test-ship-launcher-temps.ps1

  Ship and Install-Thornswood stage the launcher under the temps folder, not
  %TEMP%. Issue #1272.

  Patrick, 28 September: every build scratch root goes under the temps
  folder, never [IO.Path]::GetTempPath(). Since #2900 (20 Oct) that is the
  repository's own temp\<task>, the main checkout's from a worktree; until
  then it was C:\ThornswoodTemps&Worktrees\temp\<task> on One.
  Until #1272 both scripts joined GetTempPath() for Thornswood-launcher-*,
  and Ship also did for Thornswood-setup-*, so a Ship could write under the
  system temp folder and two Ships for the same Root could share one folder.

  Since #4825 (2 Nov) Ship builds no launcher and no setup stub: the
  launcher goes out through Velopack, built by Build-Launcher.ps1 from
  merge-release.yml. So Ship.ps1 has no launcher build or stub folder left to
  place, and #5761 found this harness still asking for the two lines that made
  them.

  HOW. Reads the real Ship.ps1, Build-Launcher.ps1, Install-Thornswood.ps1 and
  Get-ScratchDir.ps1, with comments taken out. Asserts Ship.ps1 builds no
  launcher (no dotnet, no vpk, no $buildOut or $stubDir) and names GetTempPath
  nowhere, and that its scratch folders come from Get-ScratchDir.ps1; that
  Build-Launcher.ps1's publish folder and Install-Thornswood.ps1's launcher
  build do too; that Ship.ps1 as it was before #4825 fails those checks; and
  that Get-ScratchDir itself prefers the temps folder (or
  THORNSWOOD_SCRATCH_ROOT) and never returns a path under the system temp when
  the temps folder (or the override) is in use.

  Then drives Get-ScratchDir with a sandboxed THORNSWOOD_SCRATCH_ROOT and
  proves a launcher build folder named the way Install-Thornswood names it
  would land there, not under GetTempPath(). Nothing is built or shipped.

  Read only apart from files under its own scratch folder, which it removes.
#>
[CmdletBinding()]
param(
    [string]$ShipPath,
    [string]$BuildPath,
    [string]$InstallPath,
    [string]$ScratchHelper
)
# Scripts this runs whole go to a stand-in box, so the freshness guard lets them be (#2118).
$env:THORNSWOOD_HARNESS = '1'

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent $Here
if (-not $ShipPath) { $ShipPath = Join-Path $Repo 'scripts\release\Ship.ps1' }
if (-not $BuildPath) { $BuildPath = Join-Path $Repo 'scripts\release\Build-Launcher.ps1' }
if (-not $InstallPath) { $InstallPath = Join-Path $Repo 'scripts\dev\Install-Thornswood.ps1' }
if (-not $ScratchHelper) { $ScratchHelper = Join-Path $Repo 'scripts\release\Get-ScratchDir.ps1' }

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 }
    exit 0
}

Yes 'Ship.ps1 is present' (Test-Path -LiteralPath $ShipPath)
Yes 'Build-Launcher.ps1 is present' (Test-Path -LiteralPath $BuildPath)
Yes 'Install-Thornswood.ps1 is present' (Test-Path -LiteralPath $InstallPath)
Yes 'Get-ScratchDir.ps1 is present' (Test-Path -LiteralPath $ScratchHelper)
if (-not ((Test-Path -LiteralPath $ShipPath) -and (Test-Path -LiteralPath $BuildPath) -and (Test-Path -LiteralPath $InstallPath) -and (Test-Path -LiteralPath $ScratchHelper))) { Done }

$ship = [IO.File]::ReadAllText($ShipPath)
$build = [IO.File]::ReadAllText($BuildPath)
$inst = [IO.File]::ReadAllText($InstallPath)
$help = [IO.File]::ReadAllText($ScratchHelper)

Yes 'Ship.ps1 parses' ([bool]([System.Management.Automation.Language.Parser]::ParseInput($ship, [ref]$null, [ref]$null)))
Yes 'Build-Launcher.ps1 parses' ([bool]([System.Management.Automation.Language.Parser]::ParseInput($build, [ref]$null, [ref]$null)))
Yes 'Install-Thornswood.ps1 parses' ([bool]([System.Management.Automation.Language.Parser]::ParseInput($inst, [ref]$null, [ref]$null)))
Yes 'Get-ScratchDir.ps1 parses' ([bool]([System.Management.Automation.Language.Parser]::ParseInput($help, [ref]$null, [ref]$null)))

# A script's code with its comments taken out, so a word in a comment is
# never read as code: <# ... #> blocks, then the rest of a line after a #
# that starts it or follows a space.
function Code([string]$src) {
    $src = [regex]::Replace($src, '(?s)<#.*?#>', '')
    return [regex]::Replace($src, '(?m)(^|\s)#.*$', '$1')
}

# What Ship.ps1 must hold since #4825: no launcher build, no setup stub, no
# folder under the system temp, and its scratch folders from Get-ScratchDir.
function ShipChecks([string]$src) {
    $c = Code $src
    return [pscustomobject]@{
        NoBuild   = -not [regex]::IsMatch($c, '(?i)\bdotnet\b|\bvpk\b|\.csproj\b') -and
                    -not [regex]::IsMatch($c, '\$buildOut\b|\$stubDir\b')
        NoTemp    = -not [regex]::IsMatch($c, 'GetTempPath\s*\(')
        Scratch   = [regex]::IsMatch($c, '&\s*\(Join-Path\s+\$(Here|PSScriptRoot)\s+''Get-ScratchDir\.ps1''\)')
    }
}
$now = ShipChecks $ship
Yes 'Ship.ps1 builds no launcher and no setup stub (#4825): no dotnet, no vpk, no $buildOut or $stubDir' $now.NoBuild
Yes 'Ship.ps1 names GetTempPath nowhere in its code' $now.NoTemp
Yes 'Ship.ps1 takes its scratch folders from Get-ScratchDir.ps1' $now.Scratch

# Ship.ps1's launcher lines as they were before #4825 (and #1272 before them).
$before = @'
$here = Split-Path -Parent $MyInvocation.MyCommand.Definition
$buildOut = Join-Path ([IO.Path]::GetTempPath()) ('Thornswood-launcher-' + (Split-Path -Leaf $Root))
& dotnet build (Join-Path $Repo 'launcher\app\Thornswood.csproj') -o $buildOut
$stubDir = Join-Path ([IO.Path]::GetTempPath()) ('Thornswood-setup-' + (Split-Path -Leaf $Root))
'@
$was = ShipChecks $before
Yes 'a Ship.ps1 that still builds the launcher under the system temp fails all three' (-not $was.NoBuild -and -not $was.NoTemp -and -not $was.Scratch)
$commented = ShipChecks ($ship + "`n# dotnet build into `$buildOut under [IO.Path]::GetTempPath()`n")
Yes 'and words in a comment are not read as code' ($commented.NoBuild -and $commented.NoTemp)

# Build-Launcher.ps1 builds the launcher now: its publish folder is scratch.
$b = Code $build
Yes 'Build-Launcher.ps1 publishes into a folder from Get-ScratchDir.ps1' ($b -match '\$pubDir\s*=\s*&\s*\(Join-Path \$PSScriptRoot ''Get-ScratchDir\.ps1''\)')
Yes 'Build-Launcher.ps1 names GetTempPath nowhere in its code' ($b -notmatch 'GetTempPath\s*\(')

Yes 'Install-Thornswood.ps1 launcherBuild does not use GetTempPath' ($inst -notmatch '\$launcherBuild\s*=\s*Join-Path\s*\(\[IO\.Path\]::GetTempPath\(\)\)')
Yes 'Install-Thornswood.ps1 launcherBuild calls Get-ScratchDir.ps1' ($inst -match '\$launcherBuild\s*=\s*&\s*\(Join-Path \$Here ''\.\.\\release\\Get-ScratchDir\.ps1''\)')

Yes 'Get-ScratchDir takes the temps folder from the main checkout' ($help -match 'commondir')
Yes 'Get-ScratchDir honours THORNSWOOD_SCRATCH_ROOT' ($help -match 'THORNSWOOD_SCRATCH_ROOT')
Yes 'Get-ScratchDir falls back to GetTempPath only outside a checkout' ($help -match 'GetTempPath\(\)')

# ---- drive the helper under a sandbox -----------------------------------------
$sysTemp = [IO.Path]::GetTempPath().TrimEnd('\', '/')
$oldScratch = $env:THORNSWOOD_SCRATCH_ROOT
$box = Join-Path $sysTemp ('ts-launcher-temps-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $box | Out-Null
try {
    $env:THORNSWOOD_SCRATCH_ROOT = Join-Path $box 'scratch'
    New-Item -ItemType Directory -Force -Path $env:THORNSWOOD_SCRATCH_ROOT | Out-Null

    $task = 'Thornswood-launcher-Thornswood'
    $got = & $ScratchHelper $task
    Yes ("Get-ScratchDir with override returns under the sandbox ($got)") (
        $got.StartsWith($env:THORNSWOOD_SCRATCH_ROOT, [StringComparison]::OrdinalIgnoreCase)
    )
    Yes 'Get-ScratchDir with override is not under the system temp root alone' (
        -not ($got.StartsWith($sysTemp, [StringComparison]::OrdinalIgnoreCase) -and
              -not $got.StartsWith($env:THORNSWOOD_SCRATCH_ROOT, [StringComparison]::OrdinalIgnoreCase))
    )
    Yes 'Get-ScratchDir joins the task name' ($got.EndsWith($task, [StringComparison]::OrdinalIgnoreCase))

    # Without override, in a checkout the answer is the main checkout's temp
    # folder, which git itself names here as a check on how the helper reads
    # git's files, and not under GetTempPath().
    Remove-Item Env:THORNSWOOD_SCRATCH_ROOT -ErrorAction SilentlyContinue
    $helperDir = Split-Path -Parent $ScratchHelper
    $common = [string](git -C $helperDir rev-parse --git-common-dir)
    if ($LASTEXITCODE -eq 0 -and $common) {
        $common = [IO.Path]::GetFullPath([IO.Path]::Combine($helperDir, $common.Trim()))
        $tempsRoot = Join-Path (Split-Path -Parent $common) 'temp'
        $live = & $ScratchHelper $task
        Yes ("Get-ScratchDir default is under the temps folder ($live)") (
            $live.StartsWith($tempsRoot, [StringComparison]::OrdinalIgnoreCase)
        )
        $sysFull = [IO.Path]::GetFullPath($sysTemp)
        $liveFull = [IO.Path]::GetFullPath($live)
        Yes 'Get-ScratchDir default is not under GetTempPath()' (
            -not $liveFull.StartsWith($sysFull, [StringComparison]::OrdinalIgnoreCase)
        )
    } else {
        Yes 'git names the main checkout of this harness''s own checkout' $false
    }

    # The launcher build folder Install-Thornswood takes: same formula it uses.
    $env:THORNSWOOD_SCRATCH_ROOT = Join-Path $box 'scratch'
    $rootLeaf = 'Play'
    $buildOut = & $ScratchHelper ('Thornswood-launcher-' + $rootLeaf)
    $sysFull = [IO.Path]::GetFullPath($sysTemp)
    $buildFull = [IO.Path]::GetFullPath($buildOut)
    $scratchFull = [IO.Path]::GetFullPath($env:THORNSWOOD_SCRATCH_ROOT)
    Yes 'a launcher build folder stays out of GetTempPath() or is under the scratch override' (
        (-not $buildFull.StartsWith($sysFull, [StringComparison]::OrdinalIgnoreCase)) -or
        $buildFull.StartsWith($scratchFull, [StringComparison]::OrdinalIgnoreCase)
    )
    Yes 'a launcher build folder is under THORNSWOOD_SCRATCH_ROOT' (
        [IO.Path]::GetFullPath($buildOut).StartsWith([IO.Path]::GetFullPath($env:THORNSWOOD_SCRATCH_ROOT), [StringComparison]::OrdinalIgnoreCase)
    )
}
finally {
    if ($null -eq $oldScratch) { Remove-Item Env:THORNSWOOD_SCRATCH_ROOT -ErrorAction SilentlyContinue }
    else { $env:THORNSWOOD_SCRATCH_ROOT = $oldScratch }
    Remove-Item -LiteralPath $box -Recurse -Force -ErrorAction SilentlyContinue
}

Done