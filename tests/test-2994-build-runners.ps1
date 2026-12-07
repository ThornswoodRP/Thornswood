<#
  test-2994-build-runners.ps1

      pwsh -NoProfile -File .\tests\test-2994-build-runners.ps1

  Held the cap on how many heavy jobs ran on the box at once (#2994). On
  21 October seven builds ran on the VPS together and the 40-minute limit
  cancelled three passing builds, so the heavy jobs asked for the label
  thornswood-build, which only the runners records\build-runners.json listed
  carried. Every workflow here has run on GitHub's runners since 31 October
  (#5119) and no box job of the ops repository asks for it (#5270), so the
  record and the label went (#7528).

  This now holds that they stay gone: no build record, no workflow asking for
  a box label, Install-Runner.ps1 registering no build label, and the pull
  request record keeping its own label. Since #3107 the labels are put right
  by the box's admin service (scripts\vps\admin\admin.js), which
  github-admin.yml asks and Set-BuildRunners.ps1 starts; it takes any label no
  record names off every runner, held by scripts\tests\test-3107-admin.js.
  Asks GitHub nothing. A few seconds.
#>
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent $Here

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Under([string[]]$parts) { [IO.Path]::Combine([string[]](@($Repo) + $parts)) }

# ---- 1. the records --------------------------------------------------------------
Yes 'no records\build-runners.json: no build runs on the box (#5119, #7528)' (-not (Test-Path -LiteralPath (Under @('records', 'build-runners.json'))))
$pr = Get-Content -LiteralPath (Under @('records', 'pr-build-runners.json')) -Raw | ConvertFrom-Json
Yes "the pull request record names its own label ($($pr.label))" ($pr.label -eq 'thornswood-pr-build')
Yes '  and no longer ties its runners to the build record' ("$($pr.about)" -notmatch '(?<!pr-)build-runners\.json')

# ---- 2. which jobs ask for it -----------------------------------------------------
# None here (#4983). The box's runners serve Thornswood-Ops alone since the
# flip (#4013), and since #5270 no job there asks for the build label: the
# gate under a trace (#3114) is gate-map.yml here, on GitHub's runner. Every
# workflow of this repository runs on GitHub's runners, the pull request
# build and main's build with no VPS fallback.
$wfDir = Under @('.github', 'workflows')
foreach ($l in @('thornswood-build', $pr.label, 'thornswood-vps')) {
    $on = @(Get-ChildItem -LiteralPath $wfDir -Filter *.yml | Where-Object { [IO.File]::ReadAllText($_.FullName) -match ('(?m)^\s*runs-on:.*\b' + [regex]::Escape($l) + '\b') } | ForEach-Object { $_.Name })
    Yes ("no workflow here asks for $l (" + ($on -join ', ') + ")") ($on.Count -eq 0)
}

# ---- 3. Install-Runner.ps1 registers no build label --------------------------------
$ir = [IO.File]::ReadAllText((Under @('scripts', 'deploy', 'Install-Runner.ps1')))
Yes 'Install-Runner.ps1 reads no build record and names no build label' ($ir -notmatch '(?<!pr-)build-runners\.json' -and $ir -notmatch 'thornswood-build')
Yes '  and registers with the labels it worked out' ($ir -match [regex]::Escape("--labels '`$registerLabels'"))
Yes '  and reads the pull request record, for a box runner by number and an off-box one by name' ($ir -match [regex]::Escape('records\pr-build-runners.json') -and $ir -match [regex]::Escape("@(`$prRecord.offBox) -contains `$RunnerName") -and $ir -match [regex]::Escape("@(`$prRecord.runners | ForEach-Object { [int]`$_ }) -contains `$Number"))

# ---- 4. who puts it on GitHub ------------------------------------------------------
# Set-BuildRunners.ps1 calls no runner API itself: it starts github-admin.yml,
# whose run the box's admin service answers (#3107). The planning rules are
# in admin.js and run by tests\test-3107-admin.js.
$set = [IO.File]::ReadAllText((Under @('scripts', 'deploy', 'Set-BuildRunners.ps1')))
Yes 'Set-BuildRunners.ps1 starts github-admin.yml' ($set.Contains("`$workflow = 'github-admin.yml'") -and $set.Contains('Start-ThornswoodWorkflow'))
Yes '  and changes no label itself' ($set -notmatch 'actions/runners/|/labels')
Yes 'scripts\tests\test-3107-admin.js holds the rules' ((Test-Path -LiteralPath (Under @('scripts', 'tests', 'test-3107-admin.js'))) -and
    ([IO.File]::ReadAllText((Under @('scripts', 'tests', 'test-3107-admin.js')))).Contains('a record whose runners GitHub has none of is refused'))

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
