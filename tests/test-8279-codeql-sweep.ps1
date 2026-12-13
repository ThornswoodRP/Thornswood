<#
  test-8279-codeql-sweep.ps1

      pwsh -NoProfile -File .\tests\test-8279-codeql-sweep.ps1

  Issue #8279. Main's ruleset holds a pull request until it has a CodeQL
  result for every category main has, and CodeQL reads a pull request only
  when it is pushed. codeql.yml's sweep job walks a queue of pull request
  numbers and starts the scan of the first that misses one, handing it the
  rest of the queue, so a sweep holds one pull request's four jobs at a time.
  Its first version read the whole list as one item ("#System.Object[]"),
  and its second started all 55 scans at once, which held the org's hosted
  runners and the merge queue behind them for over half an hour.

  This runs the sweep step's own script, taken from codeql.yml, against a
  stand-in gh that answers from a planted GitHub, and holds:
    1. with no queue it walks every open pull request (more than 100, so a
       second page), passes over those with every category, and starts
       exactly one scan, for the first that misses one, at the run's ref,
       handing it the rest of the queue;
    2. results on either refs/pull/N/merge or refs/pull/N/head count;
    3. with a queue it walks that queue, passes over a closed pull request,
       and with nothing left to scan it starts nothing and says so;
    4. a queue holding what is not a pull request number stops it, red;
    5. GitHub refusing a call stops it, red, naming what was refused.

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
    if ($path -like '*/pulls' -and $f['state'] -eq 'open') {
        $page = [int]$f['page']; $per = [int]$f['per_page']
        $all = @($global:World.prs | Where-Object { $_.state -eq 'open' })
        return (ConvertTo-Json -Compress -Depth 4 -InputObject @($all | Select-Object -Skip (($page - 1) * $per) -First $per | ForEach-Object { @{ number = $_.number } }))
    }
    if ($path -match '/pulls/(\d+)$') {
        $one = @($global:World.prs | Where-Object { $_.number -eq [int]$Matches[1] })
        if (-not $one.Count) { $global:LASTEXITCODE = 1; return }
        return (ConvertTo-Json -Compress -InputObject @{ number = $one[0].number; state = $one[0].state })
    }
    if ($path -like '*/code-scanning/analyses') {
        $ref = $f['ref']
        $cats = @()
        $hit = @($global:World.analyses | Where-Object { $_.ref -eq $ref })
        if ($hit.Count) { $cats = @($hit[0].categories) }
        return (ConvertTo-Json -Compress -Depth 4 -InputObject @($cats | ForEach-Object { @{ category = $_ } }))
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
# 130 open pull requests, so the list runs to a second page, and one closed.
# 1001 to 1120 have all four on their merge ref, 1121 on its head ref, 1122
# two on each, 1123 one (the first that misses one), the rest none.
$prs = @(1..130 | ForEach-Object { @{ number = 1000 + $_; state = 'open' } }) + @(@{ number = 999; state = 'closed' })
$analyses = @(@{ ref = 'refs/heads/main'; categories = $four }) +
    @(1001..1120 | ForEach-Object { @{ ref = "refs/pull/$_/merge"; categories = $four } }) + @(
    @{ ref = 'refs/pull/1121/head'; categories = $four },
    @{ ref = 'refs/pull/1122/merge'; categories = @($four[0], $four[1]) },
    @{ ref = 'refs/pull/1122/head'; categories = @($four[2], $four[3]) },
    @{ ref = 'refs/pull/1123/merge'; categories = @($four[2]) }
)
$world = @{ prs = $prs; analyses = $analyses }
function Posts($r) { @($r.Calls | Where-Object { $_ -like 'api -X POST *' }) }

$r = Invoke-Sweep $world
$p = @(Posts $r)
$rest = (1124..1130) -join ' '
Yes '1. it exits 0' ($r.Code -eq 0)
Yes '1. it starts exactly one scan' ($p.Count -eq 1)
Yes '1. for the first open pull request that misses a category, on codeql.yml at the run''s ref, with the rest of the queue' (
    $p.Count -eq 1 -and $p[0] -eq "api -X POST repos/ThornswoodRP/Thornswood/actions/workflows/codeql.yml/dispatches -f ref=refs/heads/main -f inputs[pr]=1123 -f inputs[queue]=$rest")
Yes '1. it read the second page of open pull requests' (@($r.Calls -match 'page=2').Count -ge 1)
Yes '2. results on the merge ref or the head ref count, and halves on each make a whole' ($r.Out -match '#1121 has every result' -and $r.Out -match '#1122 has every result')

$r = Invoke-Sweep $world -Queue '999 1001 1124 1125'
$p = @(Posts $r)
Yes '3. with a queue it walks that queue, passing over a closed pull request' (
    $r.Code -eq 0 -and $r.Out -match '#999 is closed' -and $p.Count -eq 1 -and $p[0] -like '*inputs`[pr`]=1124 -f inputs`[queue`]=1125')
$r = Invoke-Sweep $world -Queue '1124'
$p = @(Posts $r)
Yes '3. the last in the queue is handed an empty rest, which ends the chain' ($p.Count -eq 1 -and $p[0] -like '*inputs`[pr`]=1124 -f inputs`[queue`]=')
$r = Invoke-Sweep $world -Queue '999 1001 1002'
Yes '3. with nothing left to scan it starts nothing and says so' ($r.Code -eq 0 -and @(Posts $r).Count -eq 0 -and $r.Out -match 'every pull request in the queue has every result')
$r = Invoke-Sweep $world -Queue '1001 1124; rm'
Yes '4. a queue holding what is not a number stops it, red, before any scan' ($r.Code -ne 0 -and @(Posts $r).Count -eq 0 -and $r.Out -match 'not a pull request number')

$r = Invoke-Sweep $world -Refuse 'ref=refs/pull/1005/head'
Yes '5. GitHub refusing a read stops it, red, naming the ref' ($r.Code -ne 0 -and $r.Out -match 'refused .*ref=refs/pull/1005/head')
$r = Invoke-Sweep $world -Refuse 'inputs[pr]=1123'
Yes '5. GitHub refusing a scan stops it, red, naming the pull request' ($r.Code -ne 0 -and $r.Out -match 'refused to start the scan of #1123')
$r = Invoke-Sweep @{ prs = $prs; analyses = @() }
Yes '5. main with no result stops it, red' ($r.Code -ne 0 -and $r.Out -match 'main has no CodeQL result')

Write-Host ""
Write-Host "$($script:pass) passed, $($script:fail) failed"
if ($script:fail -gt 0) { exit 1 }
exit 0
