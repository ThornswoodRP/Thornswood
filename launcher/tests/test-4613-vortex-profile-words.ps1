# test-4613-vortex-profile-words.ps1
#
#     pwsh -NoProfile -File launcher/tests/test-4613-vortex-profile-words.ps1
#
# Issue #4613. The bake on Make and Refresh copies Thornswood's Vortex
# profile list into Profile\OwnGame (OwnGame.BakeVortexList), and its log
# line is all anybody has to go on when that does not happen. Four answers
# came out as two lines: a profile whose plugins.txt Vortex had not written
# yet read as "was not found", two profiles named Thornswood read as Vortex's
# state that "could not be told", and the older state (no CURRENT file) took
# whichever of two such profiles it met first rather than refusing, as the
# main reader does.
#
# Built the way the launcher builds (Launcher-Csc.ps1) from
# VortexProfileState.cs and VortexProfileWhy.cs, and run on the fixtures
# tests/test-vortex-profile-state.ps1 uses, plus two older-state folders made
# here:
#   1. a profile with its plugins.txt is found and baked from, with no line;
#   2. one with no plugins.txt yet is found, and the line says that;
#   3. two of the name throw DuplicateProfileException, and the line says two;
#   4. state that does not read throws something else, and the line says so;
#   5. no profile of the name is null, and the line says not found;
#   6. the older state refuses two of the name, and finds one;
#   7. Find, which Ship and Check-ShipReady read, answers as before;
#   8. no line tells anybody to make a profile;
#   9. the launcher's own callers use these (Checks.VortexProfileDir and
#      BakeVortexList).
param([string]$Scratch)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. ([IO.Path]::Combine($repo, 'tests', 'Launcher-Csc.ps1'))
$app = [IO.Path]::Combine($repo, 'launcher', 'app')
$script:fail = 0; $script:pass = 0
function Yes([string]$what, [bool]$ok) {
    if ($ok) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}
$ownScratch = -not $Scratch
if ($ownScratch) { $Scratch = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-4613-' + [guid]::NewGuid().ToString('N')) }
try {
    $why = [IO.Path]::Combine($app, 'VortexProfileWhy.cs')
    Yes 'VortexProfileWhy.cs, the bake''s words, is in the launcher' ([IO.File]::Exists($why))
    if (-not [IO.File]::Exists($why)) { return }
    $asm = Add-LauncherType -File @([IO.Path]::Combine($app, 'VortexProfileState.cs'), $why)
    $S = $asm.GetType('Thornswood.VortexProfileState', $true)
    $W = $asm.GetType('Thornswood.VortexProfileWhy', $true)
    $Dup = $asm.GetType('Thornswood.VortexProfileState+DuplicateProfileException', $true)

    New-Item -ItemType Directory -Path $Scratch -Force | Out-Null
    $python = if (Get-Command python -ErrorAction SilentlyContinue) { 'python' } else { 'python3' }
    & $python ([IO.Path]::Combine($repo, 'tests', 'fixtures', 'vortex-profile-state.py')) $Scratch
    if ($LASTEXITCODE) { throw 'Fixture generation failed' }
    function State($case) { [IO.Path]::Combine($Scratch, $case, 'Vortex', 'state.v2') }
    function Profiles($case) { [IO.Path]::Combine($Scratch, $case, 'Vortex', 'skyrimse', 'profiles') }
    function Ask($case) {
        $r = [pscustomobject]@{ Dir = $null; Failed = $null; Line = $null }
        try { $r.Dir = $S::Profile((State $case), (Profiles $case), 'Thornswood') }
        catch { $r.Failed = $_.Exception; while ($r.Failed -is [Management.Automation.MethodInvocationException] -and $r.Failed.InnerException) { $r.Failed = $r.Failed.InnerException } }
        # PowerShell otherwise converts a null string argument to an empty string.
        $dir = if ($null -eq $r.Dir) { [NullString]::Value } else { $r.Dir }
        $r.Line = $W::Line($dir, $r.Failed, $(if ($r.Failed) { $r.Failed.Message } else { $null }))
        return $r
    }
    $lines = @()

    # 2's folder: the found profile, with Vortex's plugins.txt not written yet.
    Copy-Item -Recurse ([IO.Path]::Combine($Scratch, 'compressed')) ([IO.Path]::Combine($Scratch, 'no-list'))
    Remove-Item ([IO.Path]::Combine((Profiles 'no-list'), 'active', 'plugins.txt'))

    $r = Ask 'compressed'
    Yes '1 a profile with its plugins.txt is found' ($r.Dir -and (Split-Path -Leaf $r.Dir) -eq 'active' -and -not $r.Failed)
    Yes '1   and the bake goes ahead with no line' ($null -eq $r.Line)

    $r = Ask 'no-list'
    $lines += $r.Line
    Yes '2 a profile with no plugins.txt yet is found, not taken for none' ($r.Dir -and (Split-Path -Leaf $r.Dir) -eq 'active' -and -not $r.Failed)
    Yes '2   and the line says it has no plugins.txt yet, and where' ($r.Line -match 'has no plugins\.txt yet' -and $r.Line.Contains($r.Dir) -and $r.Line -notmatch 'was not found|could not be told')

    foreach ($case in @('duplicate', 'duplicate-missing-list')) {
        $r = Ask $case
        $lines += $r.Line
        Yes "3 two profiles named Thornswood ($case) throw DuplicateProfileException" ($Dup.IsInstanceOfType($r.Failed))
        Yes '3   and the line says there are two, not unreadable or missing' ($r.Line -match 'more than one Skyrim Special Edition profile named Thornswood' -and $r.Line -notmatch 'was not found|could not be told')
    }

    foreach ($case in @('corrupt', 'partial', 'current-no-newline')) {
        $r = Ask $case
        $lines += $r.Line
        Yes "4 state that does not read ($case) throws, and not as two profiles" ($r.Failed -and -not $Dup.IsInstanceOfType($r.Failed))
        Yes '4   and the line says it could not be told, with the reason' ($r.Line -match 'could not be told from Vortex''s state' -and $r.Line.Contains($r.Failed.Message) -and $r.Line -notmatch 'was not found|more than one')
    }

    foreach ($case in @('renamed', 'deleted', 'different-game')) {
        $r = Ask $case
        $lines += $r.Line
        Yes "5 no profile of the name ($case) is none" ($null -eq $r.Dir -and -not $r.Failed)
        Yes '5   and the line says not found' ($r.Line -match 'Vortex profile Thornswood was not found' -and $r.Line -notmatch 'could not be told|more than one|plugins\.txt yet')
    }

    # 6: the older state, a state.v2 with no CURRENT, read as text.
    function Legacy($case, [string[]]$ids) {
        $state = State $case; $profiles = Profiles $case
        New-Item -ItemType Directory -Path $state -Force | Out-Null
        $rows = @($ids | ForEach-Object { '{"profileId":"' + $_ + '","profileName":"Thornswood","gameId":"skyrimse"}' })
        [IO.File]::WriteAllText([IO.Path]::Combine($state, '000003.log'), ($rows -join "`n"))
        foreach ($id in $ids) {
            New-Item -ItemType Directory -Path ([IO.Path]::Combine($profiles, $id)) -Force | Out-Null
            [IO.File]::WriteAllText([IO.Path]::Combine($profiles, $id, 'plugins.txt'), "*Thornswood-Content.esp`n")
        }
    }
    Legacy 'legacy-two' @('first', 'second')
    $r = Ask 'legacy-two'
    $lines += $r.Line
    Yes '6 the older state refuses two profiles of the name, as the main reader does' ($Dup.IsInstanceOfType($r.Failed) -and $null -eq $r.Dir)
    Yes '6   and the line says there are two' ($r.Line -match 'more than one')
    Legacy 'legacy-one' @('only')
    $r = Ask 'legacy-one'
    Yes '6 the older state finds the one profile of the name' ($r.Dir -and (Split-Path -Leaf $r.Dir) -eq 'only' -and $null -eq $r.Line)

    $find = $null; try { $find = $S::Find((State 'no-list'), (Profiles 'no-list'), 'Thornswood') } catch { $find = 'threw' }
    Yes '7 Find, read by Ship and Check-ShipReady, still answers none for a profile with no plugins.txt' ($null -eq $find)
    $find = $null; try { $find = $S::Find((State 'compressed'), (Profiles 'compressed'), 'Thornswood') } catch { $find = 'threw' }
    Yes '7 and still finds one that has it' ($find -and (Split-Path -Leaf $find) -eq 'active')

    Yes '8 no line tells anybody to make, add or create a profile' (@($lines | Where-Object { $_ -match '(?i)\b(make|add|create)\b[^.;]*profile' }).Count -eq 0)

    $checks = [IO.File]::ReadAllText([IO.Path]::Combine($app, 'Checks.cs'))
    $own = [IO.File]::ReadAllText([IO.Path]::Combine($app, 'OwnGame.cs'))
    $at = $checks.IndexOf('public static string VortexProfileDir(string name)')
    $vpd = if ($at -ge 0) { $checks.Substring($at, [Math]::Min(700, $checks.Length - $at)) } else { '' }
    Yes '9 Checks.VortexProfileDir reads both shapes of the state through VortexProfileState.Profile' ($vpd -match 'return VortexProfileState\.Profile\(VortexStateDir\(\), profilesRoot, name\);')
    $at = $own.IndexOf('static void BakeVortexList()')
    $bake = if ($at -ge 0) { $own.Substring($at, [Math]::Min(3000, $own.Length - $at)) } else { '' }
    Yes '9 BakeVortexList logs VortexProfileWhy''s line and bakes only without one' ($bake -match 'VortexProfileWhy\.Line\(tw, failed' -and $bake -match 'if \(said != null\)\s*\{\s*LauncherLog\.Line\(said\);')
}
finally {
    if ($ownScratch -and (Test-Path -LiteralPath $Scratch)) { Remove-Item -Recurse -Force -LiteralPath $Scratch }
    Write-Host ''
    Write-Host "$($script:pass) passed, $($script:fail) failed"
    if ($script:fail) { exit 1 }
}
