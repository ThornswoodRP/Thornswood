<#
  test-8279-codeql-sweep.ps1

      pwsh -NoProfile -File .\tests\test-8279-codeql-sweep.ps1

  Issue #8279. Main's ruleset holds a pull request until it has a CodeQL
  result for every category main has at the commit at its head, and CodeQL
  reads a pull request only when it is pushed, and only when GitHub starts
  the scan: on 22 Dec 2026 GitHub started none for three pushes. codeql.yml's
  sweep job, every hour, walks a queue of pull request numbers and starts the
  scan of the first that misses one at its head, handing it the rest of the
  queue, so a sweep holds one pull request's four jobs at a time. Its first
  version read the whole list as one item ("#System.Object[]"), its second
  started all 55 scans at once, which held the org's hosted runners and the
  merge queue behind them for over half an hour, and its third counted a
  result made at an older head.

  This runs the sweep step's own script, taken from codeql.yml, against a
  stand-in gh that answers from a planted GitHub, and holds:
    1. with no queue it walks every open pull request (more than 100, so a
       second page), passes over those with every category at their head,
       and starts exactly one scan, for the first that misses one, at the
       run's ref, naming its head and handing it the rest of the queue;
    2. a language counts when the pull request's own CodeQL job at its head
       passed or is still running (more than 100 check runs, so a second
       page), or when a scan at its head was uploaded to its head ref; a
       result at an older head and a failed job do not count;
    3. with a queue it walks that queue, passing over a pull request that is
       not open, one whose scan GitHub queued but has not started, one in
       conflict with main, and one this job is scanning or already scanned
       at that head (that last with a warning and its run's link); with
       nothing left to scan it starts nothing and says so;
    4. a queue holding what is not a pull request number stops it, red;
    5. GitHub refusing a call stops it, red, naming what was refused;
    6. a head whose results are all in but whose GitHub verdict (the check
       named CodeQL that code scanning writes) is still neutral, "1
       configuration not found", is scanned once, and warned about after
       that; a verdict that passed or found alerts, or one beside a job
       still running, is passed over.

  Reads codeql.yml only. Nothing reaches GitHub or the network.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent $Here

$script:pass = 0
$script:fail = 0
function Yes([string]$What, [bool]$Cond) {
    if ($Cond) { $script:pass++; Write-Host "PASS  $What" }
    else { $script:fail++; Write-Host "FAIL  $What" }
}

# The sweep step's script, as codeql.yml runs it.
$wf = (Get-Content -Raw -LiteralPath (Join-Path $Repo '.github/workflows/codeql.yml')) -replace "`r", ''
$m = [regex]::Match($wf, '(?s)\n  sweep:\n.*?\n        run: \|\n(?<body>(?:          .*\n|\s*\n)+)')
Yes 'codeql.yml has the sweep step''s script' $m.Success
if (-not $m.Success) { Write-Host "`n$($script:pass) passed, $($script:fail) failed"; exit 1 }
$script = (($m.Groups['body'].Value -split "`n") | ForEach-Object { if ($_.Length -ge 10) { $_.Substring(10) } else { '' } }) -join "`n"

# Runs the script with a stand-in gh in a child pwsh. $World says what the
# planted GitHub holds; every call is written to a calls file.
function Invoke-Sweep($World, [string]$Refuse = '', [string]$Queue = '') {
    $dir = Join-Path ([IO.Path]::GetTempPath()) ("t8279-" + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $dir | Out-Null
    try {
        $World | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $dir 'world.json')
        $calls = Join-Path $dir 'calls.txt'
        $stub = @'
$global:World = Get-Content -Raw -LiteralPath $env:T8279_WORLD | ConvertFrom-Json
function gh {
    $a = @($args)
    Add-Content -LiteralPath $env:T8279_CALLS -Value ($a -join ' ')
    $path = $a[3]
    if ($env:T8279_REFUSE -and ($a -join ' ').Contains($env:T8279_REFUSE)) { $global:LASTEXITCODE = 1; return }
    $global:LASTEXITCODE = 0
    $f = @{}
    for ($i = 0; $i -lt $a.Count; $i++) { if ($a[$i] -eq '-f') { $k, $v = $a[$i + 1] -split '=', 2; $f[$k] = $v } }
    if ($a[2] -eq 'POST') { return '' }
    $page = [int]$f['page']; if (-not $page) { $page = 1 }
    $per = [int]$f['per_page']
    if ($path -like '*/pulls' -and $f['state'] -eq 'open' -and $f['base'] -eq 'main') {
        $all = @($global:World.prs | Where-Object { $_.state -eq 'open' })
        return (ConvertTo-Json -Compress -Depth 4 -InputObject @($all | Select-Object -Skip (($page - 1) * $per) -First $per | ForEach-Object { @{ number = $_.number; head = @{ sha = $_.sha } } }))
    }
    if ($path -match '/pulls/(\d+)$') {
        $one = @($global:World.prs | Where-Object { $_.number -eq [int]$Matches[1] })
        if (-not $one.Count) { $global:LASTEXITCODE = 1; return }
        return (ConvertTo-Json -Compress -InputObject @{ number = $one[0].number; state = $one[0].state; mergeable = $one[0].mergeable })
    }
    if ($path -match '/commits/(\w+)/check-runs$' -and $f['filter'] -eq 'latest') {
        $sha = $Matches[1]
        $runs = @($global:World.checks | Where-Object { $_.sha -eq $sha } | ForEach-Object { @($_.runs) })
        return (ConvertTo-Json -Compress -Depth 4 -InputObject @{ total_count = $runs.Count; check_runs = @($runs | Select-Object -Skip (($page - 1) * $per) -First $per) })
    }
    if ($path -like '*/code-scanning/analyses') {
        # Answers every analysis on the ref, whatever sha it is asked for.
        $hit = @($global:World.analyses | Where-Object { $_.ref -eq $f['ref'] })
        return (ConvertTo-Json -Compress -Depth 4 -InputObject @($hit | ForEach-Object { @{ category = $_.category; commit_sha = $_.sha } }))
    }
    if ($path -like '*/actions/workflows/codeql.yml/runs') {
        if ($f['head_sha'] -and $f['event'] -eq 'pull_request') { $runs = @($global:World.prRuns | Where-Object { $_.head_sha -eq $f['head_sha'] }) }
        elseif ($f['event'] -eq 'workflow_dispatch') { $runs = @($global:World.ours) }
        else { $global:LASTEXITCODE = 1; return }
        return (ConvertTo-Json -Compress -Depth 4 -InputObject @{ total_count = $runs.Count; workflow_runs = $runs })
    }
    $global:LASTEXITCODE = 1
}
'@
        Set-Content -LiteralPath (Join-Path $dir 'run.ps1') -Value ($stub + "`n" + $script)
        $env:T8279_WORLD = Join-Path $dir 'world.json'
        $env:T8279_CALLS = $calls
        $env:T8279_REFUSE = $Refuse
        $env:REPO = 'ThornswoodRP/Thornswood'
        $env:REF = 'refs/heads/main'
        $env:QUEUE = $Queue
        $out = & pwsh -NoProfile -File (Join-Path $dir 'run.ps1') 2>&1 | Out-String
        $code = $LASTEXITCODE
        $made = @()
        if (Test-Path -LiteralPath $calls) { $made = @(Get-Content -LiteralPath $calls) }
        return [pscustomobject]@{ Out = $out; Code = $code; Calls = $made }
    } finally {
        Remove-Item -Recurse -Force -LiteralPath $dir -ErrorAction SilentlyContinue
        Remove-Item Env:T8279_WORLD, Env:T8279_CALLS, Env:T8279_REFUSE, Env:QUEUE -ErrorAction SilentlyContinue
    }
}

$four = @('/language:actions', '/language:csharp', '/language:javascript-typescript', '/language:python')
$langs = @('actions', 'csharp', 'javascript-typescript', 'python')
function Sha([int]$n) { ('{0}' -f $n).PadLeft(40, 'a') }
function Jobs([string[]]$states) {
    # One CodeQL job per language, in the state given for it, beside the
    # pull request's other checks.
    @(@{ name = 'Build check result'; status = 'completed'; conclusion = 'success' }) + @(for ($i = 0; $i -lt 4; $i++) {
        $s = $states[$i]
        if ($s -eq 'none') { continue }
        if ($s -eq 'running') { @{ name = "CodeQL ($($langs[$i]))"; status = 'in_progress'; conclusion = $null } }
        else { @{ name = "CodeQL ($($langs[$i]))"; status = 'completed'; conclusion = $s } }
    })
}
$ok = @('success', 'success', 'success', 'success')
function Verdict([string]$conclusion, [string]$title) {
    # GitHub's own check from code scanning, on what was uploaded for the head.
    @{ name = 'CodeQL'; status = 'completed'; conclusion = $conclusion; app = @{ slug = 'github-advanced-security' }; output = @{ title = $title } }
}
# 130 open pull requests, so the list runs to a second page, and one closed.
# 1001 to 1119 passed all four at their head; 1120 too, past 100 other check
# runs; 1121 has two passed and two running; 1122 two passed and two that
# this job uploaded at its head; 1123 has all four only at an older head
# (the first that misses one); 1124's scan is queued with no jobs yet; 1125
# conflicts with main; 1126 this job already scanned at its head and 1127 it
# is scanning; 1128 has a failed job; 1129 and 1130 have nothing.
$prs = @(1..134 | ForEach-Object { $n = 1000 + $_; @{ number = $n; state = 'open'; sha = (Sha $n); mergeable = ($n -ne 1125) } }) + @(@{ number = 999; state = 'closed'; sha = (Sha 999); mergeable = $true })
$checks = @(1001..1119 | ForEach-Object { @{ sha = (Sha $_); runs = (Jobs $ok) } }) + @(
    @{ sha = (Sha 1120); runs = @(@(1..120 | ForEach-Object { @{ name = "Harness $_"; status = 'completed'; conclusion = 'success' } }) + @(Jobs $ok)) },
    @{ sha = (Sha 1121); runs = (Jobs @('success', 'running', 'success', 'running')) },
    @{ sha = (Sha 1122); runs = (Jobs @('success', 'success', 'none', 'none')) },
    @{ sha = (Sha 1128); runs = (Jobs @('success', 'success', 'failure', 'success')) },
    # 1131 has all four and GitHub's verdict still neutral from before they
    # were in; 1132 the same, with this job's scan of it done; 1133 a verdict
    # that found alerts; 1134 a neutral verdict beside a job still running.
    @{ sha = (Sha 1131); runs = @(@(Jobs $ok) + @(Verdict 'neutral' '1 configuration not found')) },
    @{ sha = (Sha 1132); runs = @(@(Jobs $ok) + @(Verdict 'neutral' '1 configuration not found')) },
    @{ sha = (Sha 1133); runs = @(@(Jobs $ok) + @(Verdict 'failure' '2 new alerts including 2 high severity security vulnerabilities')) },
    @{ sha = (Sha 1134); runs = @(@(Jobs @('success', 'success', 'running', 'success')) + @(Verdict 'neutral' '1 configuration not found')) }
)
$analyses = @($four | ForEach-Object { @{ ref = 'refs/heads/main'; category = $_; sha = (Sha 1) } }) +
    @($four[2], $four[3] | ForEach-Object { @{ ref = 'refs/pull/1122/head'; category = $_; sha = (Sha 1122) } }) +
    @($four | ForEach-Object { @{ ref = 'refs/pull/1123/head'; category = $_; sha = (Sha 5) } })
$prRuns = @(@{ head_sha = (Sha 1124); status = 'queued' }, @{ head_sha = (Sha 1129); status = 'completed' })
$ours = @(
    @{ display_title = "CodeQL scan of #1126 at $(Sha 1126)"; status = 'completed'; html_url = 'https://github.invalid/runs/1126' },
    @{ display_title = "CodeQL scan of #1127 at $(Sha 1127)"; status = 'in_progress'; html_url = 'https://github.invalid/runs/1127' },
    @{ display_title = "CodeQL scan of #1128 at $(Sha 5)"; status = 'completed'; html_url = 'https://github.invalid/runs/old' },
    @{ display_title = "CodeQL scan of #1132 at $(Sha 1132)"; status = 'completed'; html_url = 'https://github.invalid/runs/1132' }
)
$world = @{ prs = $prs; checks = $checks; analyses = $analyses; prRuns = $prRuns; ours = $ours }
function Posts($r) { @($r.Calls | Where-Object { $_ -like 'api -X POST *' }) }
function Start-Line([int]$n, [string]$rest) { "api -X POST repos/ThornswoodRP/Thornswood/actions/workflows/codeql.yml/dispatches -f ref=refs/heads/main -f inputs[pr]=$n -f inputs[head]=$(Sha $n) -f inputs[queue]=$rest" }

$r = Invoke-Sweep $world
$p = @(Posts $r)
Yes '1. it exits 0' ($r.Code -eq 0)
Yes '1. it starts exactly one scan' ($p.Count -eq 1)
Yes '1. for the first open pull request that misses a category at its head, on codeql.yml at the run''s ref, naming the head, with the rest of the queue' (
    $p.Count -eq 1 -and $p[0] -eq (Start-Line 1123 ((1124..1134) -join ' ')))
Yes '1. it read the second page of open pull requests' (@($r.Calls | Where-Object { $_ -like '*/pulls *' -and $_ -like '*page=2*' }).Count -eq 1)
Yes '1. a pull request with every result costs one read' (@($r.Calls | Where-Object { $_ -like "*$(Sha 1050)*" -or $_ -like '*/1050/*' }).Count -eq 1)
Yes '2. its own job passed or still running counts, past a second page of check runs' ($r.Out -match '#1120 has every result' -and $r.Out -match '#1121 has every result')
Yes '2. a scan this job uploaded at its head counts beside its own jobs' ($r.Out -match '#1122 has every result')
Yes '2. a result at an older head does not count' ($r.Out -match '#1123 misses /language:actions, /language:csharp, /language:javascript-typescript, /language:python at aaaaaaaa')

$r = Invoke-Sweep $world -Queue '999 1124 1125 1126 1127 1128 1129'
$p = @(Posts $r)
Yes '3. with a queue it walks that queue, passing over one not open' ($r.Code -eq 0 -and $r.Out -match '#999 is not open')
Yes '3. it passes over a scan GitHub queued but has not started' ($r.Out -match '#1124 has its scan at \w+ still to start')
Yes '3. it passes over one in conflict with main' ($r.Out -match '#1125 conflicts with main')
Yes '3. it never scans one head twice, and warns with the run''s link' ($r.Out -match '::warning::#1126 still misses .* https://github\.invalid/runs/1126' -and $r.Out -match '#1127 is being scanned')
Yes '2. a failed job does not count, and a scan of an older head is not this one' ($p.Count -eq 1 -and $p[0] -eq (Start-Line 1128 '1129'))
$r = Invoke-Sweep $world -Queue '1129'
$p = @(Posts $r)
Yes '3. the last in the queue is handed an empty rest, which ends the chain' ($p.Count -eq 1 -and $p[0] -eq (Start-Line 1129 ''))
$r = Invoke-Sweep $world -Queue '999 1001 1002'
Yes '3. with nothing left to scan it starts nothing and says so' ($r.Code -eq 0 -and @(Posts $r).Count -eq 0 -and $r.Out -match 'every pull request in the queue has every result')
$r = Invoke-Sweep $world -Queue '1001 1124; rm'
Yes '4. a queue holding what is not a number stops it, red, before any scan' ($r.Code -ne 0 -and @(Posts $r).Count -eq 0 -and $r.Out -match 'not a pull request number')

$r = Invoke-Sweep $world -Refuse "commits/$(Sha 1005)/check-runs"
Yes '5. GitHub refusing a read stops it, red, naming what it read' ($r.Code -ne 0 -and @(Posts $r).Count -eq 0 -and $r.Out -match "refused .*$(Sha 1005)/check-runs")
$r = Invoke-Sweep $world -Refuse 'inputs[pr]=1123'
Yes '5. GitHub refusing a scan stops it, red, naming the pull request' ($r.Code -ne 0 -and $r.Out -match 'refused to start the scan of #1123')
$r = Invoke-Sweep $world -Queue '1133 1134 1131'
$p = @(Posts $r)
Yes '6. a head whose results are all in but whose verdict is still "configuration not found" is scanned' (
    $r.Code -eq 0 -and $p.Count -eq 1 -and $p[0] -eq (Start-Line 1131 '') -and $r.Out -match "#1131 misses GitHub's verdict, which still says: 1 configuration not found")
Yes '6. a verdict that found alerts is passed over, and so is a neutral one beside a job still running' ($r.Out -match '#1133 has every result' -and $r.Out -match '#1134 has every result')
$r = Invoke-Sweep $world -Queue '1132'
Yes '6. once this job scanned that head, a verdict still neutral is warned about, not scanned again' (
    $r.Code -eq 0 -and @(Posts $r).Count -eq 0 -and $r.Out -match "::warning::#1132 still misses GitHub's verdict.* https://github\.invalid/runs/1132")

$w2 = @{} + $world; $w2.analyses = @()
$r = Invoke-Sweep $w2
Yes '5. main with no result stops it, red' ($r.Code -ne 0 -and $r.Out -match 'main has no CodeQL result')

Write-Host ""
Write-Host "$($script:pass) passed, $($script:fail) failed"
if ($script:fail -gt 0) { exit 1 }
exit 0
