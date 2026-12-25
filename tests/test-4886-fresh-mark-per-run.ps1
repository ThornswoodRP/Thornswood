<#
  test-4886-fresh-mark-per-run.ps1

      pwsh -NoProfile -File .\tests\test-4886-fresh-mark-per-run.ps1

  #4886. Assert-FreshCheckout kept the commit it last passed in
  THORNSWOOD_FRESH_CHECKED, an environment variable of the process, and
  skipped the fetch and the status for a later call at that commit. A
  PowerShell window is one process for as long as it is open, so a deploy
  typed after an edit, or after a push to main, at the same commit, went out
  with no check at all.

  This runs a PowerShell session the way a window does, one typed line at a
  time (pwsh -Command - reads its lines from here), in a throwaway clone of a
  throwaway origin. deploy.ps1 stands in for a deploy script: it dot-sources
  the real Fresh-Checkout.ps1, as every caller does, and says whether
  Assert-FreshCheckout let it through. ship.ps1 stands in for Ship: it checks,
  then calls deploy.ps1 with &, as Ship calls Publish-Update.

    A  a deploy, an edit to a tracked file, the same deploy: the second is
       refused as dirty;
    B  a deploy, a push to main from elsewhere, the same deploy: the second
       is refused as behind;
    C  the same with the deploy dot-sourced, as a window can run it;
    D  inside one run the mark still holds: ship.ps1 checks, origin goes
       away, and the deploy it calls with & passes on ship's answer rather
       than fetching again;
    E  the check sees the old state: with the mark kept in the process's
       environment, as before, the second deploy in A goes through.

  Writes only under its own temp folder. Nothing leaves this machine.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$pwshExe = (Get-Process -Id $PID).Path

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Host 'SKIP  every case: no git on this machine'
    Write-Host ''
    Write-Host '0 passed, 0 failed'
    exit 0
}

$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4886-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$keep = @{}
$envs = @{ GIT_AUTHOR_NAME = 't'; GIT_AUTHOR_EMAIL = 't@t'; GIT_COMMITTER_NAME = 't'; GIT_COMMITTER_EMAIL = 't@t'; GIT_CONFIG_NOSYSTEM = '1'; THORNSWOOD_HARNESS = '' }
foreach ($k in $envs.Keys) { $keep[$k] = [Environment]::GetEnvironmentVariable($k); [Environment]::SetEnvironmentVariable($k, $envs[$k]) }
function G([string]$dir) {
    $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    & git -C $dir -c commit.gpgsign=false @args 2>&1 | Out-Null
    $c = $LASTEXITCODE; $ErrorActionPreference = $old
    if ($c -ne 0) { throw "git $($args -join ' ') failed in $dir ($c)" }
}
function Q([string]$p) { return "'" + $p.Replace("'", "''") + "'" }

try {
    New-Item -ItemType Directory -Force -Path $T | Out-Null
    $fresh = Join-Path $repo 'scripts\deploy\Fresh-Checkout.ps1'

    # A throwaway origin, a clone that pushes to it, and a clone to deploy from.
    function NewPair([string]$name) {
        $origin = Join-Path $T ($name + '-origin.git')
        $seed = Join-Path $T ($name + '-seed')
        $me = Join-Path $T ($name + '-me')
        G $T init -q --bare -b main $origin
        G $T clone -q $origin $seed
        G $seed checkout -q -b main
        Set-Content -LiteralPath (Join-Path $seed 'a.txt') -Value 'a'
        G $seed add -- a.txt
        G $seed commit -q -m a
        G $seed push -q origin main
        G $T clone -q $origin $me
        return [pscustomobject]@{ Origin = $origin; Seed = $seed; Me = $me }
    }

    function Scripts([string]$freshFile) {
        $d = Join-Path $T ('s-' + [Guid]::NewGuid().ToString('N').Substring(0, 6))
        New-Item -ItemType Directory -Force -Path $d | Out-Null
        [IO.File]::WriteAllText((Join-Path $d 'deploy.ps1'), @"
param([string]`$Repo)
`$ErrorActionPreference = 'Stop'
. $(Q $freshFile)
try { Assert-FreshCheckout -RepoDir `$Repo -What 'Deploy-Test' *> `$null; 'DEPLOY PASSED' }
catch { 'DEPLOY REFUSED: ' + `$_.Exception.Message }
"@)
        [IO.File]::WriteAllText((Join-Path $d 'ship.ps1'), @"
param([string]`$Repo, [string]`$Origin)
`$ErrorActionPreference = 'Stop'
. $(Q $freshFile)
try { Assert-FreshCheckout -RepoDir `$Repo -What 'Ship-Test' *> `$null; 'SHIP PASSED' }
catch { 'SHIP REFUSED: ' + `$_.Exception.Message }
Rename-Item -LiteralPath `$Origin -NewName (Split-Path -Leaf (`$Origin + '.gone'))
& (Join-Path `$PSScriptRoot 'deploy.ps1') -Repo `$Repo
Rename-Item -LiteralPath (`$Origin + '.gone') -NewName (Split-Path -Leaf `$Origin)
"@)
        return $d
    }

    # One window: each line is typed at the prompt in turn.
    function Session([string[]]$lines) {
        $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        try { $o = @(($lines -join "`n") + "`nexit`n" | & $pwshExe -NoProfile -NonInteractive -Command - 2>&1 | ForEach-Object { [string]$_ }) }
        finally { $ErrorActionPreference = $eap }
        return @($o | ForEach-Object { [regex]::Match($_, '(DEPLOY|SHIP) (PASSED|REFUSED: .*)').Value } | Where-Object { $_ })
    }
    function Show($said) { Write-Host ('      it said: ' + ($said -join ' | ')) }

    $s = Scripts $fresh
    $deploy = Q (Join-Path $s 'deploy.ps1')

    # ---- A ------------------------------------------------------------------
    $p = NewPair 'a'
    $said = Session @(
        "& $deploy -Repo $(Q $p.Me)",
        "Set-Content -LiteralPath $(Q (Join-Path $p.Me 'a.txt')) -Value 'changed by hand'",
        "& $deploy -Repo $(Q $p.Me)")
    $ok = $said.Count -eq 2 -and $said[0] -eq 'DEPLOY PASSED' -and $said[1] -match 'REFUSED: Deploy-Test refused: checkout has 1 uncommitted change'
    Yes 'A  a deploy, an edit, the same deploy in the same window: the second is refused as dirty' $ok
    if (-not $ok) { Show $said }

    # ---- B ------------------------------------------------------------------
    $p = NewPair 'b'
    $said = Session @(
        "& $deploy -Repo $(Q $p.Me)",
        "Set-Content -LiteralPath $(Q (Join-Path $p.Seed 'b.txt')) -Value 'b'; git -C $(Q $p.Seed) add -- b.txt; git -C $(Q $p.Seed) -c commit.gpgsign=false commit -q -m b; git -C $(Q $p.Seed) push -q origin main 2>`$null",
        "& $deploy -Repo $(Q $p.Me)")
    $ok = $said.Count -eq 2 -and $said[0] -eq 'DEPLOY PASSED' -and $said[1] -match 'REFUSED: Deploy-Test refused: checkout is behind main by 1'
    Yes 'B  a deploy, a push to main, the same deploy in the same window: the second is refused as behind' $ok
    if (-not $ok) { Show $said }

    # ---- C ------------------------------------------------------------------
    $p = NewPair 'c'
    $said = Session @(
        ". $deploy -Repo $(Q $p.Me)",
        "Set-Content -LiteralPath $(Q (Join-Path $p.Me 'a.txt')) -Value 'changed by hand'",
        ". $deploy -Repo $(Q $p.Me)")
    $ok = $said.Count -eq 2 -and $said[0] -eq 'DEPLOY PASSED' -and $said[1] -match 'uncommitted change'
    Yes 'C  the same with the deploy dot-sourced: the second is refused' $ok
    if (-not $ok) { Show $said }

    # ---- D ------------------------------------------------------------------
    $p = NewPair 'd'
    $said = Session @("& $(Q (Join-Path $s 'ship.ps1')) -Repo $(Q $p.Me) -Origin $(Q $p.Origin)")
    $ok = $said.Count -eq 2 -and $said[0] -eq 'SHIP PASSED' -and $said[1] -eq 'DEPLOY PASSED'
    Yes 'D  inside one run, a script ship calls with & passes on ship''s check and does not fetch again' $ok
    if (-not $ok) { Show $said }
    $said = Session @(
        "& $(Q (Join-Path $s 'ship.ps1')) -Repo $(Q $p.Me) -Origin $(Q $p.Origin)",
        "Rename-Item -LiteralPath $(Q $p.Origin) -NewName $(Q ((Split-Path -Leaf $p.Origin) + '.gone'))",
        "& $deploy -Repo $(Q $p.Me)")
    $ok = $said.Count -eq 3 -and $said[2] -match 'REFUSED: Deploy-Test refused: could not fetch origin/main'
    Yes '   and the next line typed does fetch: with origin gone it is refused' $ok
    if (-not $ok) { Show $said }

    # ---- E ------------------------------------------------------------------
    $src = [IO.File]::ReadAllText($fresh)
    $old = $src.Replace(
        'if ($key -and $run -and $was -and $was.Key -eq $key -and [object]::ReferenceEquals($was.Run, $run)) { return }',
        'if ($key -and $env:THORNSWOOD_FRESH_CHECKED -eq $key) { return }').Replace(
        '$global:ThornswoodFreshChecked = $(if ($key -and $run) { [pscustomobject]@{ Key = $key; Run = $run } } else { $null })',
        'if ($key) { $env:THORNSWOOD_FRESH_CHECKED = $key }')
    $oldFile = Join-Path $T 'Fresh-Checkout-old.ps1'
    [IO.File]::WriteAllText($oldFile, $old)
    Yes 'E  the old mark could be put back in a copy' ($old -ne $src)
    $so = Scripts $oldFile
    $p = NewPair 'e'
    $said = Session @(
        "& $(Q (Join-Path $so 'deploy.ps1')) -Repo $(Q $p.Me)",
        "Set-Content -LiteralPath $(Q (Join-Path $p.Me 'a.txt')) -Value 'changed by hand'",
        "& $(Q (Join-Path $so 'deploy.ps1')) -Repo $(Q $p.Me)")
    $ok = $said.Count -eq 2 -and $said[0] -eq 'DEPLOY PASSED' -and $said[1] -eq 'DEPLOY PASSED'
    Yes '   and with it the second deploy in A goes through unchecked' $ok
    if (-not $ok) { Show $said }
} finally {
    foreach ($k in $keep.Keys) { [Environment]::SetEnvironmentVariable($k, $keep[$k]) }
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
