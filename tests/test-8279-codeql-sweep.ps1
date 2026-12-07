<#
  test-8279-codeql-sweep.ps1

      pwsh -NoProfile -File .\tests\test-8279-codeql-sweep.ps1

  Issue #8279. Main's ruleset holds a pull request until it has a CodeQL
  result for every category main has, and CodeQL reads a pull request only
  when it is pushed. codeql.yml's sweep job starts a scan by hand for every
  open pull request that misses one. Its first run on 7 Dec read the whole
  list of open pull requests as one item (Read-All returned the list wrapped
  in an array, and the caller wrapped it again), so it started one scan for
  "#System.Object[]" and none for the 60 that needed one.

  This runs the sweep step's own script, taken from codeql.yml, against a
  stand-in gh that answers from a planted GitHub, and holds:
    1. it starts a scan for each open pull request that misses a category
       main has, by its number alone, at the run's ref, and for no other;
    2. results on either refs/pull/N/merge or refs/pull/N/head count;
    3. it reads every page of open pull requests (more than 100);
    4. a pull request with every category gets no scan, and the summary line
       counts both kinds;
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
function Invoke-Sweep($World, [string]$Refuse = '') {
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
    if ($path -like '*/pulls?state=open') {
        $page = [int]$f['page']; $per = [int]$f['per_page']
        $all = @($global:World.prs)
        return (ConvertTo-Json -Compress -Depth 4 -InputObject @($all | Select-Object -Skip (($page - 1) * $per) -First $per | ForEach-Object { @{ number = $_.number } }))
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
        $out = & pwsh -NoProfile -File (Join-Path $dir 'run.ps1') 2>&1 | Out-String
        $code = $LASTEXITCODE
        $made = @()
        if (Test-Path -LiteralPath $calls) { $made = @(Get-Content -LiteralPath $calls) }
        return [pscustomobject]@{ Out = $out; Code = $code; Calls = $made }
    } finally {
        Remove-Item -Recurse -Force -LiteralPath $dir -ErrorAction SilentlyContinue
        Remove-Item Env:T8279_WORLD, Env:T8279_CALLS, Env:T8279_REFUSE -ErrorAction SilentlyContinue
    }
}

$four = @('/language:actions', '/language:csharp', '/language:javascript-typescript', '/language:python')
# 130 open pull requests, so the list runs to a second page. Number 1001 has
# all four on its merge ref, 1002 on its head ref, 1003 two on each, 1004 one,
# and the rest none.
$prs = @(1..130 | ForEach-Object { @{ number = 1000 + $_ } })
$analyses = @(
    @{ ref = 'refs/heads/main'; categories = $four },
    @{ ref = 'refs/pull/1001/merge'; categories = $four },
    @{ ref = 'refs/pull/1002/head'; categories = $four },
    @{ ref = 'refs/pull/1003/merge'; categories = @($four[0], $four[1]) },
    @{ ref = 'refs/pull/1003/head'; categories = @($four[2], $four[3]) },
    @{ ref = 'refs/pull/1004/merge'; categories = @($four[2]) }
)
$r = Invoke-Sweep @{ prs = $prs; analyses = $analyses }
$posts = @($r.Calls | Where-Object { $_ -like 'api -X POST *' })
$scanned = @($posts | ForEach-Object { if ($_ -match 'inputs\[pr\]=(\S+)') { $Matches[1] } })
$owed = @(1004..1130 | ForEach-Object { "$_" })
Yes '1. it exits 0' ($r.Code -eq 0)
Yes '1. it starts one scan for each pull request that misses a category, by its number alone' (
    $scanned.Count -eq $owed.Count -and -not (Compare-Object $scanned $owed))
Yes '1. each scan is started on codeql.yml at the run''s ref' (
    $posts.Count -gt 0 -and @($posts | Where-Object { $_ -notlike '*repos/ThornswoodRP/Thornswood/actions/workflows/codeql.yml/dispatches -f ref=refs/heads/main -f inputs`[pr`]=*' }).Count -eq 0)
Yes '2. results on the merge ref or the head ref count, and halves on each make a whole' (
    $scanned -notcontains '1001' -and $scanned -notcontains '1002' -and $scanned -notcontains '1003')
Yes '3. it reads the second page of open pull requests' ($scanned -contains '1130')
Yes '4. the summary counts both kinds' ($r.Out -match '3 pull requests have every result, 127 scans started')

$r = Invoke-Sweep @{ prs = $prs; analyses = $analyses } -Refuse 'refs/pull/1005/head'
Yes '5. GitHub refusing a read stops it, red, naming the ref' ($r.Code -ne 0 -and $r.Out -match 'refused the analyses of refs/pull/1005/head')
$r = Invoke-Sweep @{ prs = $prs; analyses = $analyses } -Refuse 'inputs[pr]=1004'
Yes '5. GitHub refusing a scan stops it, red, naming the pull request' ($r.Code -ne 0 -and $r.Out -match 'refused to start the scan of #1004')
$r = Invoke-Sweep @{ prs = $prs; analyses = @() }
Yes '5. main with no result stops it, red' ($r.Code -ne 0 -and $r.Out -match 'main has no CodeQL result')

Write-Host ""
Write-Host "$($script:pass) passed, $($script:fail) failed"
if ($script:fail -gt 0) { exit 1 }
exit 0
