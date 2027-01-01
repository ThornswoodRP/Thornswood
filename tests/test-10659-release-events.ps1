<#
  pwsh -NoProfile -File tests/test-10659-release-events.ps1

  Two Content successes for one merge on 28 Dec 2026 both started nine
  shares. At 01:17:14 UTC the second run took the build, the first had
  finished its pick and Linux 3 of 4 had yet to fail (01:19:43). Replay
  the overlap with the full merge and key from the two logs. No network.
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $root 'scripts/release/MergeRelease.ps1')
$pass = 0
function Check($what, $ok) {
    if (-not $ok) { throw "FAIL  $what" }
    $script:pass++
    Write-Host "PASS  $what"
}

$merge = '9cf6df05b858f1002d15303cb518d5eddac7024f'
$key = '63d5797a64747a2b9a86824993990d075c1233c3fa15d04242d28f81c22f6050'
$first = 52200132863
$second = 52200703793
$run = @{
    id = $first; run_attempt = 1; status = 'in_progress'; conclusion = $null
    path = '.github/workflows/merge-release.yml'; event = 'deployment_status'
    head_branch = 'main'; head_sha = $merge
}
$pick = @{
    name = "Pick the content checks for $merge"; run_id = $first; run_attempt = 1
    status = 'completed'; conclusion = 'success'
    steps = @(@{ name = "Pick and split the checks for $key"; status = 'completed'; conclusion = 'success' })
}
$share = @{
    name = 'Content checks on Linux (3 of 4)'; run_id = $first; run_attempt = 1
    status = 'in_progress'; conclusion = $null
}
$list = @{ total_count = 1; workflow_runs = @($run) }
$jobs = @{ total_count = 2; jobs = @($pick, $share) }
$latest = $run.Clone()
$calls = [Collections.Generic.List[string]]::new()
$read = {
    param($path)
    $calls.Add($path)
    switch ($path) {
        'workflows/merge-release.yml/runs?branch=main&status=in_progress&per_page=100' { $list }
        "runs/$first/attempts/1/jobs?per_page=100" { $jobs }
        "runs/$first" { $latest }
        default { throw "unexpected read $path" }
    }
}
$argsForRun = @{ Merge = $merge; Key = $key; RunId = $second; Event = 'deployment_status'; Attempt = '1'; Read = $read }
function Owner { Find-ActiveContentCheck @argsForRun }
Check '52200703793 leaves the checks to 52200132863 while it runs them' ((Owner) -eq $first -and $calls.Count -eq 3)
$run.head_sha = 'c41181bf59c18a2b775a4cc4936cb3819b44dc58'
$latest.head_sha = $run.head_sha
$argsForRun.Event = 'push'
Check 'a push and a Content success can select the same pair from different event heads' ((Owner) -eq $first)
$argsForRun.RunId = $first - 1
Check 'the run that actually got through the pick first wins even when its run id is higher' ((Owner) -eq $first)
$argsForRun.RunId = $first
Check 'a run never sits out for itself' (-not (Owner))
$argsForRun.RunId = $second
$calls.Clear()
$argsForRun.Event = 'workflow_dispatch'
Check 'by hand, always run' (-not (Owner) -and !$calls.Count)
$argsForRun.Event = 'deployment_status'
$argsForRun.Attempt = '2'
Check 'another attempt always runs' (-not (Owner) -and !$calls.Count)
$argsForRun.Attempt = '1'

# The two runs in the report actually checked different builds. The head
# of 52293842006 was the merge 52296117745 selected.
$pick.name = 'Pick the content checks for a6f56e1b9e0b2425e1aa94b9720239149ba11766'
$pick.steps[0].name = 'Pick and split the checks for a61f186702d48b9c600f8d8f1082c983dd89515540a884d1ef860bea7fa73521'
$run.head_sha = $argsForRun.Merge = '8053eec40d11050a45134ddfe1dced2ffb99c043'
$argsForRun.Key = '408f08dab85c867618c0bbf715de83bf1d28bead486d737010a2cf56ee871ae4'
Check '52293842006 and 52296117745 must each run' (-not (Owner))
$argsForRun.Merge = $run.head_sha = $merge
$argsForRun.Key = $key
$pick.name = "Pick the content checks for $merge"
$pick.steps[0].name = "Pick and split the checks for $key"
$latest.head_sha = $merge

function Different($what, $record, $field, $value) {
    $old = $record[$field]
    $record[$field] = $value
    try { Check $what (-not (Owner)) } finally { $record[$field] = $old }
}
Different 'same key, different last digit of the chosen merge' $pick name ("Pick the content checks for " + $merge.Substring(0,39) + '0')
Different 'same merge, different last digit of the key' $pick.steps[0] name ("Pick and split the checks for " + $key.Substring(0,63) + '1')
Different 'no earlier winner yet' $pick status in_progress
Different 'failed pick' $pick conclusion failure
Different 'an earlier duplicate cannot win' $pick.steps[0] conclusion skipped
Different 'the job alone does not prove a pick' $pick steps @()
Different 'cleanup still running after an earlier failure' $share steps @(@{ conclusion = 'failure' })
Different 'a job from a different attempt' $pick run_attempt 2
Different 'a job from a different run' $pick run_id $second
Different 'no active checks' $share name 'Say on the board whether the release reached Dev'
Different 'incomplete jobs list' $jobs total_count 3
Different 'incomplete runs list' $list total_count 2
Different 'a dispatch cannot suppress an automatic run' $run event workflow_dispatch
Different 'a rerun cannot suppress an automatic run' $run run_attempt 2
Different 'another branch' $run head_branch work
Different 'another workflow' $run path '.github/workflows/hotfix.yml'
Different 'a run finished during the read' $latest status completed
Different 'a run retried during the read' $latest run_attempt 2
Different 'a different run returned during the read' $latest id $second
$run.event = $latest.event = 'push'
$argsForRun.Event = 'push'
Check 'two automatic pushes for the same pair share the checks' ((Owner) -eq $first)
$argsForRun.Event = 'deployment_status'
foreach ($work in 'Content checks (1 of 5)','Starting save against the content build','Build, sign and release the merge') {
    $share.name = $work
    Check "a Content success leaves a push to finish $work" ((Owner) -eq $first)
}
$run.event = $latest.event = 'deployment_status'
$share.name = 'Content checks on Linux (3 of 4)'
$other = $run.Clone()
$other.id = $first - 3
$list.total_count++
$list.workflow_runs += $other
$argsForRun.Read = {
    param($path)
    if ($path -ceq "runs/$($other.id)/attempts/1/jobs?per_page=100") {
        return @{ total_count = 1; jobs = @(@{ run_id = $other.id; run_attempt = 1; status = 'completed'; conclusion = 'failure' }) }
    }
    & $script:read $path
}
Check 'a failure on an unrelated run cannot hide the real winner' ((Owner) -eq $first)
$argsForRun.Read = $read
$list.total_count--
$list.workflow_runs = @($run)
$share.status = 'queued'
Check 'the winner is waiting on a runner' ((Owner) -eq $first)
$jobs.total_count++
$jobs.jobs += $share.Clone()
$share.status = 'completed'
foreach ($result in 'failure','cancelled','timed_out') {
    $share.conclusion = $result
    Check "a $result beside a queued share leaves the checks on" (-not (Owner))
}
$list.total_count = 0
$list.workflow_runs = @()
Check 'a later event runs when the earlier failure is complete' (-not (Owner))
$argsForRun.Read = { throw 'read failed' }
Check 'GitHub unavailable, run the checks' (-not (Owner))

$wf = [IO.File]::ReadAllText((Join-Path $root '.github/workflows/merge-release.yml')).Replace("`r", '')
function Job($name) { [regex]::Match($wf, "(?ms)^  $name`:\n.*?(?=^  [\w-]+:|\z)").Value }
$picker = Job 'checks-pick'
Check 'the lookup sees the chosen merge and key, under existing read permissions' (
    $picker.Contains('MERGE: ${{ needs.content.outputs.merge }}') -and
    $picker.Contains('CONTENT_KEY: ${{ needs.content.outputs.key }}') -and
    $picker.Contains('Find-ActiveContentCheck -Merge $env:MERGE -Key $env:CONTENT_KEY -Event ') -and
    $picker -match '\n      actions: read\n' -and $picker -notmatch ': write\b')
Check 'only matching automatic picks wait together, and no new pick cancels one waiting' (
    $picker.Contains('group: merge-checks-${{ needs.content.outputs.merge }}-${{ needs.content.outputs.key }}-') -and
    $picker.Contains("github.event_name == 'workflow_dispatch' || github.run_attempt > 1") -and
    $picker.Contains("&& github.run_id || 'auto'") -and $picker -match 'cancel-in-progress: false\n      queue: max')
Check 'the real pick carries the full pair and only runs without a confirmed owner' (
    $picker.Contains('name: Pick the content checks for ${{ needs.content.outputs.merge }}') -and
    $picker.Contains('name: Pick and split the checks for ${{ needs.content.outputs.key }}') -and
    $picker.Contains('picked: ${{ steps.pick.outcome }}') -and
    $picker -match "(?s)id: overlap.*?Find-ActiveContentCheck.*?id: pick\n        if: .*?steps\.overlap\.outputs\.owner == ''.*?Run-Gate\.ps1 -Pick")
foreach ($name in 'checks','checks-linux','starting-save','release') {
    Check "$name needs a successful pick, even if a job output goes missing" (
        (Job $name) -match "(?m)^    needs: \[.*checks-pick.*\]\n(?:    #.*\n)*    if: .*needs\.checks-pick\.outputs\.picked == 'success'")
}
Write-Host "$pass passed, 0 failed"
