<#
  test-9755-harness-failures.ps1

      pwsh -NoProfile -File .\tests\test-9755-harness-failures.ps1

  #9755: scripts\dev\Find-HarnessFailures.ps1 lists every gate share where
  one harness failed since a date, run and job, with its FAIL lines, read
  from the shares' annotations so no log is opened.

  Against a stand-in gh that answers as gh api -i does and writes down each
  call, over two days of planted runs:
    - each day is asked on its own, as a failed-run search of that day, for
      every workflow named;
    - only a failed job that runs harnesses has its annotations read, so a
      failed "Release note" job or a passed share costs no read;
    - a failure annotation on the harness's path is printed with its run,
      job, the job's link, the time in Mountain time and every FAIL line;
    - a warning on the same path, a failure on another harness and a
      failure of the share itself (.github) are not;
    - a name with no slash is in tests\, a name with no extension matches
      both kinds, and a product harness goes by its path;
    - a list of 100 rows asks for the next page, and a shorter one is the
      last;
    - the last line counts the shares found and the reads made;
    - a name that is no harness, or a date after today, stops with why and
      reads nothing;
    - a refused read stops with what GitHub said.

  Read only. Nothing here reaches GitHub or the network.
#>
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
$script = Join-Path $repo 'scripts/dev/Find-HarnessFailures.ps1'
Yes 'read scripts/dev/Find-HarnessFailures.ps1' (Test-Path -LiteralPath $script)

# The stand-in gh and its answers go to a child pwsh, so the script runs as
# it would from a shell. Its answers are a JSON map from path to body; a path
# with no answer is GitHub's 404. Each call's path is written to a calls file.
$work = & (Join-Path $repo 'scripts/release/Get-ScratchDir.ps1') ('test-9755-' + [Guid]::NewGuid().ToString('N'))
if (-not (Test-Path -LiteralPath $work)) { $null = New-Item -ItemType Directory -Path $work }
try {
    $standIn = @'
# Keep the two days the same in every child, even across midnight (#11295).
function Get-Date {
    param([switch]$AsUTC)
    if (-not $AsUTC) { throw 'The failure search needs the UTC day' }
    [datetime]::new(2027, 1, 1, 23, 59, 59, [DateTimeKind]::Utc)
}
function gh {
    $a = @($args | ForEach-Object { [string]$_ })
    $p = @($a | Where-Object { $_ -match '^repos/' }) | Select-Object -First 1
    Add-Content -LiteralPath $env:TS9755_CALLS -Value $p
    $map = Get-Content -LiteralPath $env:TS9755_ANSWERS -Raw | ConvertFrom-Json -AsHashtable
    if ($env:TS9755_REFUSE -and $p -like ('*' + $env:TS9755_REFUSE + '*')) { $global:LASTEXITCODE = 1; Write-Error 'gh: Resource not accessible by integration (HTTP 403)'; return @('HTTP/2.0 403 Forbidden', '', '{"message":"Resource not accessible by integration"}') }
    if (-not $map.ContainsKey($p)) { $global:LASTEXITCODE = 1; Write-Error 'gh: Not Found (HTTP 404)'; return @('HTTP/2.0 404 Not Found', '', '{"message":"Not Found"}') }
    $global:LASTEXITCODE = 0
    return @('HTTP/2.0 200 OK', 'Content-Type: application/json', '', ($map[$p] | ConvertTo-Json -Depth 20 -Compress))
}
'@
    Set-Content -LiteralPath (Join-Path $work 'gh.ps1') -Value $standIn

    $slug = 'x/y'
    $d1 = '2026-12-31'
    $d2 = '2027-01-01'
    function RunsPath([string]$wf, [string]$d, [int]$page = 1) { "repos/$slug/actions/workflows/$wf/runs?status=failure&created=$d&per_page=100&page=$page" }
    function JobsPath([long]$id) { "repos/$slug/actions/runs/$id/jobs?filter=latest&per_page=100&page=1" }
    function NotesPath([long]$id) { "repos/$slug/check-runs/$id/annotations?per_page=100&page=1" }
    function Run([long]$id, [string]$at, [string]$event, $pr) {
        $r = [ordered]@{ id = $id; created_at = $at; event = $event; head_branch = 'gh-readonly-queue/main/pr-1-abc'; pull_requests = @() }
        if ($pr) { $r.pull_requests = @(@{ number = $pr }) }
        $r
    }
    function Job([long]$id, [string]$name, [string]$conclusion) { [ordered]@{ id = $id; name = $name; conclusion = $conclusion; html_url = "https://github.com/$slug/actions/runs/0/job/$id" } }
    function Note([string]$level, [string]$path, [string]$message) { [ordered]@{ annotation_level = $level; path = $path; message = $message } }

    $answers = @{}
    # Day one: run 11 has a failed share with the harness's FAIL lines, a
    # failed Release note job and a passed share; run 12's failed share has
    # only another harness's failure, a warning on ours and its own ending.
    $answers[(RunsPath 'build-pr.yml' $d1)] = @{ workflow_runs = @((Run 11 ($d1 + 'T20:15:00Z') 'pull_request' 9001), (Run 12 ($d1 + 'T21:00:00Z') 'merge_group' $null)) }
    $answers[(JobsPath 11)] = @{ jobs = @((Job 101 'Gate harnesses (2 of 9, what the change reaches)' 'failure'), (Job 102 'Release note' 'failure'), (Job 103 'Gate harnesses (3 of 9, what the change reaches)' 'success')) }
    $answers[(NotesPath 101)] = @((Note 'failure' '.github' 'Process completed with exit code 1.'), (Note 'failure' 'tests/test-2308-content-before-ship.ps1' "harness failed (exit 1): its FAIL lines`nFAIL  case a: the publisher refused for another reason`n    it said: the store is held`nFAIL  case b: the store changed"))
    $answers[(JobsPath 12)] = @{ jobs = @((Job 121 'Gate harnesses on Linux (1 of 4, what the change reaches)' 'failure')) }
    $answers[(NotesPath 121)] = @((Note 'failure' 'tests/test-other.ps1' 'harness failed (exit 1): its FAIL lines'), (Note 'warning' 'tests/test-2308-content-before-ship.ps1' 'harness failed (exit 1) over a content build that is not of this checkout''s inputs, so it is not judged here'), (Note 'failure' '.github' 'Process completed with exit code 1.'))
    # Day two: a full page of 100 runs, each failing only its Release note,
    # so the second page is asked; on it, run 300 timed out on ours.
    $page1 = @(1..100 | ForEach-Object { Run (1000 + $_) ($d2 + 'T01:00:00Z') 'pull_request' $null })
    $answers[(RunsPath 'build-pr.yml' $d2 1)] = @{ workflow_runs = $page1 }
    foreach ($i in 1..100) { $answers[(JobsPath (1000 + $i))] = @{ jobs = @((Job (5000 + $i) 'Release note' 'failure')) } }
    $answers[(RunsPath 'build-pr.yml' $d2 2)] = @{ workflow_runs = @((Run 300 ($d2 + 'T02:30:00Z') 'merge_group' $null)) }
    $answers[(JobsPath 300)] = @{ jobs = @((Job 301 'Gate harnesses (1 of 9)' 'failure')) }
    $answers[(NotesPath 301)] = @((Note 'failure' 'tests/test-2308-content-before-ship.ps1' 'harness timed out after 180s and was killed'))
    # build.yml: nothing failed on either day; a product harness's failure on
    # day one is for the path case.
    $answers[(RunsPath 'build.yml' $d1)] = @{ workflow_runs = @((Run 41 ($d1 + 'T10:00:00Z') 'push' $null)) }
    $answers[(JobsPath 41)] = @{ jobs = @((Job 411 'Gate harnesses (4 of 9)' 'failure')) }
    $answers[(NotesPath 411)] = @((Note 'failure' 'launcher/tests/test-2599-whole-swaps.ps1' "harness failed (exit 1): its FAIL lines`nFAIL  the first refusal is logged with the program that holds the file"))
    $answers[(RunsPath 'build.yml' $d2)] = @{ workflow_runs = @() }
    $answersFile = Join-Path $work 'answers.json'
    Set-Content -LiteralPath $answersFile -Value ($answers | ConvertTo-Json -Depth 20 -Compress)

    function Invoke-Find([string[]]$Arguments, [string]$Refuse = '') {
        $calls = Join-Path $work ('calls-' + [Guid]::NewGuid().ToString('N') + '.txt')
        $env:TS9755_CALLS = $calls; $env:TS9755_ANSWERS = $answersFile; $env:TS9755_REFUSE = $Refuse
        $q = { param($s) "'" + ($s -replace "'", "''") + "'" }
        $line = '. ' + (& $q (Join-Path $work 'gh.ps1')) + '; & ' + (& $q $script) + ' ' + (($Arguments | ForEach-Object { if ($_ -match '^-[A-Za-z]+$') { $_ } else { & $q $_ } }) -join ' ') + '; exit $LASTEXITCODE'
        $out = @(& pwsh -NoProfile -NonInteractive -Command $line 2>&1 | ForEach-Object { "$_" })
        $code = $LASTEXITCODE
        Remove-Item Env:\TS9755_CALLS, Env:\TS9755_ANSWERS, Env:\TS9755_REFUSE -ErrorAction SilentlyContinue
        $read = @(if (Test-Path -LiteralPath $calls) { Get-Content -LiteralPath $calls })
        [pscustomobject]@{ Code = $code; Out = $out; Text = ($out -join "`n"); Calls = $read }
    }

    $r = Invoke-Find @('-Harness', 'test-2308-content-before-ship', '-Since', $d1, '-Repo', $slug)
    Yes 'a read over two days ends 0' ($r.Code -eq 0)
    Yes '  the search stops at the last day prepared, even when the runner has moved on' (
        @($r.Calls | Where-Object { $_ -match '[?&]created=([^&]+)' -and $Matches[1] -notin $d1, $d2 }).Count -eq 0)
    Yes '  it asks each day on its own, for each workflow' (
        ($r.Calls -contains (RunsPath 'build-pr.yml' $d1)) -and ($r.Calls -contains (RunsPath 'build-pr.yml' $d2 1)) -and
        ($r.Calls -contains (RunsPath 'build.yml' $d1)) -and ($r.Calls -contains (RunsPath 'build.yml' $d2)))
    Yes '  a full page of 100 runs asks for the next page, and a shorter page is the last' (
        ($r.Calls -contains (RunsPath 'build-pr.yml' $d2 2)) -and -not ($r.Calls -contains (RunsPath 'build-pr.yml' $d2 3)) -and -not ($r.Calls -contains (RunsPath 'build-pr.yml' $d1 2)))
    Yes '  it reads the annotations of failed harness shares only' (
        ($r.Calls -contains (NotesPath 101)) -and ($r.Calls -contains (NotesPath 121)) -and ($r.Calls -contains (NotesPath 301)) -and
        -not ($r.Calls -contains (NotesPath 102)) -and -not ($r.Calls -contains (NotesPath 103)) -and
        @($r.Calls | Where-Object { $_ -match '/check-runs/50\d\d/' }).Count -eq 0)
    Yes '  run 11''s share is printed with its run, job, pull request and link' ($r.Text -match "pull_request of #9001: run 11, job 101 \(Gate harnesses \(2 of 9, what the change reaches\)\)" -and $r.Text -match [regex]::Escape("https://github.com/$slug/actions/runs/0/job/101"))
    Yes '  with every FAIL line and the reason under one' ($r.Text -match 'FAIL  case a: the publisher refused for another reason' -and $r.Text -match 'it said: the store is held' -and $r.Text -match 'FAIL  case b: the store changed')
    Yes '  in Mountain time on the 12-hour clock' ($r.Text -match '\d{1,2} \w{3} \d{1,2}:\d\d (AM|PM) MT, pull_request of #9001')
    Yes '  run 300''s time-out is printed, from the second page' ($r.Text -match 'run 300, job 301' -and $r.Text -match 'harness timed out after 180s and was killed')
    Yes '  a warning on its path, another harness''s failure and the share''s own ending are not printed' ($r.Text -notmatch 'run 12, job 121' -and $r.Text -notmatch 'not judged here' -and $r.Text -notmatch 'Process completed')
    Yes '  another harness''s failure on build.yml is not printed' ($r.Text -notmatch 'run 41, job 411')
    $last = @($r.Out | Where-Object { $_.Trim() }) | Select-Object -Last 1
    Yes '  the last line counts the shares found and the reads made' ($last -match ('^2 failed share\(s\) of tests/test-2308-content-before-ship\.ps1 or tests/test-2308-content-before-ship\.js, in 4 failed harness share\(s\) of 104 failed run\(s\) read, with {0} reads of GitHub$' -f $r.Calls.Count))

    $r = Invoke-Find @('-Harness', 'launcher/tests/test-2599-whole-swaps.ps1', '-Since', $d1, '-Repo', $slug, '-Workflow', 'build.yml')
    Yes 'a product harness goes by its path, and -Workflow names the workflows read' ($r.Code -eq 0 -and $r.Text -match 'push on gh-readonly-queue/main/pr-1-abc: run 41, job 411' -and $r.Text -match 'the first refusal is logged' -and @($r.Calls | Where-Object { $_ -match 'build-pr\.yml' }).Count -eq 0)
    $r = Invoke-Find @('-Harness', 'test-2599-whole-swaps.ps1', '-Since', $d1, '-Repo', $slug, '-Workflow', 'build.yml')
    Yes '  and its file name alone is a harness in tests\, so it is not found' ($r.Code -eq 0 -and $r.Text -notmatch 'run 41' -and (@($r.Out | Where-Object { $_.Trim() }) | Select-Object -Last 1) -match '^0 failed share')

    $r = Invoke-Find @('-Harness', 'Release-Name.ps1', '-Since', $d1, '-Repo', $slug)
    Yes 'a name that is no harness stops with why, and reads nothing' ($r.Code -eq 1 -and $r.Text -match 'STOP\. -Harness Release-Name\.ps1 names no harness' -and $r.Calls.Count -eq 0)
    $r = Invoke-Find @('-Harness', 'test-x.ps1', '-Since', '2027-01-02', '-Repo', $slug)
    Yes 'a date after today stops with why, and reads nothing' ($r.Code -eq 1 -and $r.Text -match 'STOP\. -Since .+ is after today' -and $r.Calls.Count -eq 0)
    $r = Invoke-Find @('-Harness', 'test-2308-content-before-ship', '-Since', $d1, '-Repo', $slug) 'check-runs/101/'
    Yes 'a refused read stops with what GitHub said' ($r.Code -eq 1 -and $r.Text -match 'STOP\. GitHub answered GET repos/x/y/check-runs/101/annotations\S* with: gh: Resource not accessible by integration \(HTTP 403\)')
}
finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ""
Write-Host "$script:pass passed, $script:fail failed"
if ($script:fail -gt 0) { exit 1 }
exit 0
