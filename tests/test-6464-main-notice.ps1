<#
  test-6464-main-notice.ps1

      pwsh -NoProfile -File tests/test-6464-main-notice.ps1

  #6464. THIRD-PARTY.md's "On our servers" says which engine Main runs, with
  its source link. A promotion changes what Main runs without a commit here,
  and the line was read back from the page itself (Get-EnginePinMain), so
  every automatic pin kept the engine it named last: on 29 Nov 2026 Main ran
  build-1.3.140, built with engine 1dd82331, and the page still said Main
  remains on 0714e444. This holds the fix:

    1. Get-EngineMainRuns, over stand-in answers: the newest Deployment to
       Main that names a Release and whose newest status is success, and the
       engine records\server-build.json names at its commit; a newer one that
       failed or is still going, or one with no Release, does not count;
    2. Get-EngineNoticeStep: pinned when the page names that engine; notice
       when it does not and engine-pin/next does not carry it; notice-ready
       when engine-pin/next is one commit that names it, unless it is behind
       main and its pull request conflicts;
    3. the workflows: engine-pin.yml's look reads what Main runs (with
       deployments: read and no write it did not have), make writes the
       notice with Update-EngineNotice.ps1 and every pin with -MainCommit,
       open runs for notice-ready too, and promote-main.yml starts a look
       once Main runs the Release, from a job that may only start a workflow;
    4. Update-EngineNotice.ps1 writes the line on a planted checkout, and
       Open-EnginePinPr.ps1 takes its commit's title.

  Read only, apart from a planted folder under TEMP, which it removes. Asks
  GitHub nothing.
#>
[CmdletBinding()]
param()
$env:THORNSWOOD_HARNESS = '1'
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$root = Split-Path -Parent $Here
. (Join-Path $root 'scripts/release/ForkEngineBuild.ps1')
. (Join-Path $root 'scripts/release/EnginePin.ps1')

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function B64([string]$t) { return [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($t)) }

$E1 = 'e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1'
$E2 = 'e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2'
$C1 = 'c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1'
$C2 = 'c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2'
$C3 = 'c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3'

# ---- 1. what Main runs ---------------------------------------------------------
function New-Main {
    return @{
        deps = @(); states = @{}
        records = @{ $C1 = $E1; $C2 = $E2; $C3 = $E2 }
        branch = $null; ahead = 1; behind = 0; prs = @(); mergeable = $null; check = $null
    }
}
function Get-Fake($w) {
    return {
        param([string]$path)
        $T = 'repos/ThornswoodRP/Thornswood'
        if ($path -match "^$T/deployments\?environment=Main&per_page=100(?:&page=(\d+))?$") {
            $page = if ($Matches[1]) { [int]$Matches[1] } else { 1 }
            return , @($w.deps | Select-Object -Skip (($page - 1) * 100) -First 100)
        }
        if ($path -match "^$T/deployments/(\d+)/statuses\?per_page=1$") { $s = $w.states[[int]$Matches[1]]; if ($s) { return , @([pscustomobject]@{ state = $s }) } ; return , @() }
        if ($path -match "^$T/contents/records/server-build\.json\?ref=([0-9a-f]{40})$") {
            return [pscustomobject]@{ content = (B64 (([ordered]@{ source = [ordered]@{ commit = $w.records[$Matches[1]] } }) | ConvertTo-Json)) }
        }
        if ($path -eq "$T/compare/main...engine-pin%2Fnext") { if ($null -eq $w.branch) { throw 'Not Found (HTTP 404)' } ; return [pscustomobject]@{ ahead_by = $w.ahead; behind_by = $w.behind } }
        if ($path -eq "$T/contents/THIRD-PARTY.md?ref=engine-pin%2Fnext") { return [pscustomobject]@{ content = (B64 ("x`n  claim. Main remains on ``$($w.branch)`` until this goes`n")) } }
        if ($path -like "$T/pulls?state=open&head=ThornswoodRP:engine-pin%2Fnext") { return , @($w.prs) }
        if ($path -match "^$T/pulls/(\d+)$") { return [pscustomobject]@{ number = [int]$Matches[1]; mergeable = $w.mergeable } }
        if ($path -eq "$T/branches/engine-pin%2Fnext") { return [pscustomobject]@{ commit = [pscustomobject]@{ sha = '6666666666666666666666666666666666666666' } } }
        if ($path -like "$T/commits/*/check-runs*") { return [pscustomobject]@{ check_runs = @($w.check | Where-Object { $_ }) } }
        throw "the stand-in has no answer for $path"
    }.GetNewClosure()
}
function Dep([long]$id, [string]$sha, $payload) { return [pscustomobject]@{ id = $id; sha = $sha; payload = $payload } }

$w = New-Main
$w.deps = @((Dep 30 $C3 ([pscustomobject]@{})), (Dep 29 $C2 ([pscustomobject]@{ release = 'build-1.3.140'; run = 9 })), (Dep 28 $C1 ([pscustomobject]@{ release = 'build-1.3.136'; run = 8 })))
$w.states = @{ 29 = 'success'; 28 = 'success' }
$m = Get-EngineMainRuns (Get-Fake $w)
Yes '1. the newest Deployment to Main of a Release that ended in success is what Main runs' ($m.Release -eq 'build-1.3.140' -and $m.Commit -eq $C2 -and $m.Deployment -eq 29)
Yes '   and its engine is the one records\server-build.json names at its commit' ($m.Engine -eq $E2)
Yes '   a Deployment that names no Release (the environment''s own) is passed over' ($m.Deployment -ne 30)
$w.deps = @((Dep 31 $C1 '{"release":"build-1.3.141","run":10}'), (Dep 29 $C2 ([pscustomobject]@{ release = 'build-1.3.140'; run = 9 })))
$w.states = @{ 31 = 'failure'; 29 = 'success' }
$m = Get-EngineMainRuns (Get-Fake $w)
Yes '   a newer one that failed does not count: Main still runs the one before' ($m.Release -eq 'build-1.3.140' -and $m.Engine -eq $E2)
$w.states = @{ 31 = 'in_progress'; 29 = 'success' }
Yes '   nor one still going' ((Get-EngineMainRuns (Get-Fake $w)).Release -eq 'build-1.3.140')
$w.states = @{ 31 = 'success'; 29 = 'inactive' }
$m = Get-EngineMainRuns (Get-Fake $w)
Yes '   a payload GitHub gives as text is read, and a promotion back to an older engine is followed' ($m.Release -eq 'build-1.3.141' -and $m.Engine -eq $E1)
$w.states = @{}
$threw = $false; try { $null = Get-EngineMainRuns (Get-Fake $w) } catch { $threw = $_.Exception.Message -match 'no Deployment to Main' }
Yes '   with no Deployment that ended in success it stops, naming none' $threw

# The hotfix base must be the build Main still runs, even when a whole
# page of waits and a superseded successful build come before it (#9810).
$w.deps = @(1..100 | ForEach-Object { Dep (100 + $_) $C3 ([pscustomobject]@{}) }) + $w.deps
$w.states = @{ 31 = 'inactive'; 29 = 'success' }
$found = $null
try { $found = Get-EngineMainRuns (Get-Fake $w) }
catch { Write-Host $_.Exception.Message }
Yes '   on page two an inactive Deployment is skipped for the current Main commit' ($found -and $found.Deployment -eq 29 -and $found.Commit -eq $C2 -and $found.Engine -eq $E2)

# ---- 2. the notice step ----------------------------------------------------------
$main = [pscustomobject]@{ Release = 'build-1.3.140'; Commit = $C2; Engine = $E2; Deployment = 29 }
$w = New-Main
$n = Get-EngineNoticeStep $E2 $main (Get-Fake $w)
Yes '2. pinned: the page names the engine Main runs' ($n.Step -eq 'pinned')
$n = Get-EngineNoticeStep $E1 $main (Get-Fake $w)
Yes '   notice: the page names another and there is no engine-pin/next' ($n.Step -eq 'notice' -and $n.Why -match 'build-1\.3\.140')
$w.branch = $E1
Yes '   notice: engine-pin/next names another engine too' ((Get-EngineNoticeStep $E1 $main (Get-Fake $w)).Step -eq 'notice')
$w.branch = $E2; $w.ahead = 2
Yes '   notice: engine-pin/next is not one commit on main' ((Get-EngineNoticeStep $E1 $main (Get-Fake $w)).Step -eq 'notice')
$w.ahead = 1
$n = Get-EngineNoticeStep $E1 $main (Get-Fake $w)
Yes '   notice-ready: engine-pin/next is one commit naming it, with no pull request open' ($n.Step -eq 'notice-ready' -and $null -eq $n.Pr)
$w.prs = @([pscustomobject]@{ number = 7600 })
$n = Get-EngineNoticeStep $E1 $main (Get-Fake $w)
Yes '   notice-ready: and its open pull request is named' ($n.Step -eq 'notice-ready' -and $n.Pr -eq 7600)
$w.behind = 3
Yes '   behind main alone is no reason to make it again' ((Get-EngineNoticeStep $E1 $main (Get-Fake $w)).Step -eq 'notice-ready')
$w.mergeable = $false
$n = Get-EngineNoticeStep $E1 $main (Get-Fake $w)
Yes '   behind main with a pull request that conflicts, it is made again on main''s head' ($n.Step -eq 'notice' -and $n.Why -match 'conflicts')

# ---- 3. the workflows ------------------------------------------------------------
function Read-Code([string]$f) {
    $t = [IO.File]::ReadAllText((Join-Path $root $f)).Replace("`r`n", "`n")
    return (@($t -split "`n" | Where-Object { $_ -notmatch '^\s*#' }) -join "`n")
}
$code = Read-Code '.github/workflows/engine-pin.yml'
$jobsText = $code.Substring([Math]::Max(0, $code.IndexOf("`njobs:")))
function Get-Job([string]$text, [string]$name) { return [regex]::Match($text, "(?ms)^  ${name}:\n.*?(?=^  \S|\z)").Value }
$look = Get-Job $jobsText 'look'; $make = Get-Job $jobsText 'make'; $push = Get-Job $jobsText 'push'
Yes '3. look reads what Main runs with deployments: read, and writes nothing more than before' ($look -match '(?m)^    permissions:\n      contents: read\n      actions: write\n      pull-requests: read\n      deployments: read\n(?!      )')
Yes '   for a pin and once the pin needs nothing, and hands the engine and Release to make' (
    $look -match "if \(\`$s\.Step -eq 'pin' -or \`$s\.Step -eq 'pinned'\)" -and $look -match '\$mr = Get-EngineMainRuns \$get' -and
    $look -match 'Get-EngineNoticeStep \(Get-EnginePinMain \$PWD\.Path\) \$mr \$get' -and
    $look -match '(?m)^      main_engine: \$\{\{ steps\.look\.outputs\.main_engine \}\}$' -and $look -match '(?m)^      main_release: \$\{\{ steps\.look\.outputs\.main_release \}\}$')
Yes '   open runs for a notice the branch already carries, as for a pin' ($look -match "\(\`$s\.Step -eq 'ready' -or \`$s\.Step -eq 'notice-ready'\) -and -not \`$s\.Pr")
Yes '   make runs for a pin or a notice, and only a pin sets up Node' ($make -match "(?m)^    if: needs\.look\.outputs\.step == 'pin' \|\| needs\.look\.outputs\.step == 'notice'$" -and $make -match "(?m)^      - name: Set up Node\n        if: needs\.look\.outputs\.step == 'pin'\n")
Yes '   a notice is written by Update-EngineNotice.ps1, and every pin writes the Main line from Main' (
    $make -match 'Update-EngineNotice\.ps1 -MainCommit \$env:MAIN_ENGINE -Release \$env:MAIN_RELEASE' -and
    $make -match 'Update-EnginePin\.ps1 -Commit \$env:HEAD_COMMIT -Run \$env:ENGINE_RUN -MainCommit \$env:MAIN_ENGINE')
Yes '   push still holds it to a pin''s paths and the pin main has, which a notice keeps' ($push -match 'THIRD-PARTY\\\.md' -and $push -match '\$gitlink -ne \$env:HEAD_COMMIT')
$pm = Read-Code '.github/workflows/promote-main.yml'
$pjobs = $pm.Substring([Math]::Max(0, $pm.IndexOf("`njobs:")))
$notice = Get-Job $pjobs 'notice'
Yes '   promote-main.yml starts a look once the live server runs the Release' ($notice -match '(?m)^    needs: deploy$' -and $notice -match 'gh workflow run engine-pin\.yml --repo \$env:GITHUB_REPOSITORY --ref main')
Yes '   from a job whose token may only start a workflow, with no secret and no checkout' ($notice -match '(?m)^    permissions:\n      actions: write\n(?!      )' -and $notice -notmatch 'secrets\.|actions/checkout|environment:')

# ---- 4. the scripts on a planted checkout ----------------------------------------
$plant = Join-Path ([IO.Path]::GetTempPath()) ('test-6464-' + [Guid]::NewGuid().ToString('N').Substring(0, 10))
try {
    foreach ($d in 'records', 'site/data/site', 'scripts/release', 'tests') { $null = New-Item -ItemType Directory -Force -Path (Join-Path $plant $d) }
    foreach ($f in 'records/server-build.json', 'records/client-build.json', 'records/front-build.json', 'records/client-licences.json', 'site/data/site/credits.md', 'THIRD-PARTY.md') {
        Copy-Item -LiteralPath (Join-Path $root $f) -Destination (Join-Path $plant $f)
    }
    $was = Get-EnginePinMain $plant
    $other = if ($was -eq $E1) { $E2 } else { $E1 }
    $out = @(Update-EnginePinText -Repo $plant -Main $other)
    Yes '4. Write-EnginePinText''s -MainCommit writes the Main line, and it is read back' ($out -contains 'THIRD-PARTY.md' -and (Get-EnginePinMain $plant) -eq $other)
    $t = [IO.File]::ReadAllText((Join-Path $plant 'THIRD-PARTY.md'))
    Yes '   with its source link, and the older engine named nowhere' ($t.Contains("https://github.com/ThornswoodRP/skymp/tree/$other") -and -not $t.Contains($was))
    Yes '   and the blocks still match the records' (@(Update-EnginePinText -Repo $plant -Check).Count -eq 0)
} finally {
    Remove-Item -LiteralPath $plant -Recurse -Force -ErrorAction SilentlyContinue
}
$un = [IO.File]::ReadAllText((Join-Path $root 'scripts/release/Update-EngineNotice.ps1'))
Yes '   Update-EngineNotice.ps1 writes with -MainCommit, checks, and stages the two pages by exact path' (
    $un.Contains("Write-EnginePinText.ps1') -MainCommit `$MainCommit") -and $un.Contains("Write-EnginePinText.ps1') -Check") -and
    $un.Contains("git -C `$repo add -- 'THIRD-PARTY.md' 'site/data/site/credits.md'") -and $un -notmatch 'git (commit|push)')
Yes '   its title is one Open-EnginePinPr.ps1 takes' ($un.Contains('$title = "The engine source notice names') -and
    [IO.File]::ReadAllText((Join-Path $root 'scripts/release/Open-EnginePinPr.ps1')).Contains("`$title.StartsWith('The engine source notice names')"))
$up = [IO.File]::ReadAllText((Join-Path $root 'scripts/release/Update-EnginePin.ps1'))
Yes '   Update-EnginePin.ps1 hands -MainCommit to Write-EnginePinText.ps1' ($up.Contains("Write-EnginePinText.ps1') @textArgs") -and $up.Contains("`$textArgs = @('-MainCommit'"))

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
