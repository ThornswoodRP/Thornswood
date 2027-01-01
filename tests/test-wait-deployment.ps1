<#
  test-wait-deployment.ps1

      pwsh -NoProfile -File .\tests\test-wait-deployment.ps1

  A release counts only once the box runs it. On 9 Nov the Main Deployments
  of build-20261108.5, build-1.3.0 and build-1.3.4 sat with no status at all,
  because the box deploy agent was never told to look after main, and
  promote-main.yml finished green every time. scripts/release/Wait-Deployment.ps1
  now ends those runs, and merge-release.yml's, on the agent's own status.

  What this proves, against a stand-in gh (a function of that name wins over
  the program), so nothing leaves the machine:
    1. success from the agent ends 0, and so does inactive (a newer
       Deployment of that environment was applied instead), but with -Tried
       inactive ends 1: it was never tried (#10109);
    2. failure ends 1 with the agent's own words;
    3. no status at all past the limit ends 1 and says the agent is not
       looking after that environment: the 9 Nov case;
    4. several Deployments end 0 only when every one is done, 1 when any fails;
    5. both workflows run it on the Deployments they make;
    6. the agent's success line names main on main, not dev (9 Nov);
    7. the queue reports how the wait ended, and only a successful build
       reaches the draft check, even after GitHub marks it inactive (#11034).
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent $Here
$Wait = Join-Path $Repo 'scripts/release/Wait-Deployment.ps1'

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 } else { exit 0 }
}

# $global:TwPlan (global: the stand-in gh runs inside Wait-Deployment.ps1, whose script scope is its own): deployment id -> list of answers, one per ask, the last one
# repeating. Each answer is $null (no status yet) or @(state, description).
$global:TwPlan = @{}
$global:TwAsks = @{}
function gh {
    $url = [string]$args[1]
    $m = [regex]::Match($url, 'deployments/(\d+)/statuses')
    if (-not $m.Success) { $global:LASTEXITCODE = 1; return }
    $id = [long]$m.Groups[1].Value
    if ($id -eq 42) {
        # The queue reads the newest statuses together, newest first.
        $global:LASTEXITCODE = 0
        if ($global:TwHistory[0] -eq 'bad JSON') { return 'private response was not JSON' }
        if ($global:TwHistory[0] -eq 'API error') {
            $global:LASTEXITCODE = 1
            Write-Error -ErrorAction Continue 'gh: private response text'
            return '{"message":"private response body"}'
        }
        $limit = if ($url -match 'per_page=(\d+)') { [int]$Matches[1] } else { 30 }
        return (ConvertTo-Json -Compress -InputObject @($global:TwHistory | Select-Object -First $limit))
    }
    $n = [int]$global:TwAsks[[int]$id]; $global:TwAsks[[int]$id] = $n + 1
    $list = $global:TwPlan[[int]$id]
    $a = $list[[Math]::Min($n, $list.Count - 1)]
    $global:LASTEXITCODE = 0
    if ($null -eq $a) { return '[]' }
    return (ConvertTo-Json -Compress -InputObject @([ordered]@{ state = $a[0]; description = $a[1]; creator = @{ login = 'thornswood-box-admin[bot]' } }))
}
function Run([long[]]$ids, [int]$minutes = 1, [switch]$Tried, [switch]$Queued) {
    $global:TwAsks = @{}
    $out = & $Wait -Repo 'ThornswoodRP/Thornswood' -Id $ids -Minutes $minutes -EverySeconds 0 -Tried:$Tried -Queued:$Queued *>&1 | ForEach-Object { "$_" }
    return @{ Code = $LASTEXITCODE; Text = ($out -join "`n") }
}

$global:TwPlan[1] = @($null, @('in_progress', 'the deploy agent on the box is applying this'), @('success', 'build-1.3.4: dev runs gamemode blob b011cb209405'))
$r = Run @(1)
Yes ('1. success from the agent ends 0 (exit ' + $r.Code + ')') ($r.Code -eq 0 -and $r.Text -match 'deployment 1: success by thornswood-box-admin')
$global:TwPlan[2] = @(,@('inactive', 'not applied: deployment 9 came after it and is applied instead'))
$r = Run @(2)
Yes '   inactive (a newer one applied instead) ends 0 too' ($r.Code -eq 0 -and $r.Text -match 'a newer one of its environment was applied instead')
$r = Run @(2) -Tried
Yes '   but not where the Release had to be tried (-Tried): that one was passed over' ($r.Code -eq 1 -and $r.Text -match 'deployment 2: inactive .* so it was never tried: not applied: deployment 9')
$r = Run @(1) -Tried
Yes '   and a success there ends 0' ($r.Code -eq 0)

$global:TwPlan[3] = @(,@('failure', 'not applied: the stage check refused gamemode.js'))
$r = Run @(3)
Yes '2. failure ends 1 with the agent''s words' ($r.Code -eq 1 -and $r.Text -match 'deployment 3: failure by thornswood-box-admin\[bot\]: not applied: the stage check refused gamemode\.js')

# No status at all, ever: -Minutes 0 makes the limit already passed on the first look.
$global:TwPlan[4] = @($null)
$r = Run @(4) 0
Yes '3. no status past the limit ends 1 (the 9 Nov case)' ($r.Code -eq 1 -and $r.Text -match 'deployment 4 has no status at all after 0 minutes')
Yes '   and says the agent is not looking after that environment' ($r.Text -match 'not looking after its environment' -and $r.Text -match 'agent\.json')
Yes '   and says the box had not started it, never that it failed (#9130)' ($r.Text -match 'deployment 4 has no status at all after 0 minutes: the box had not started it\.' -and $r.Text -match 'still busy with Deployments ahead of it' -and $r.Text -notmatch 'deployment 4: failure')
$global:TwPlan[7] = @(,@('in_progress', 'building'))
$r = Run @(7) 0
Yes '   one the box began and had not ended says it had not finished it' ($r.Code -eq 1 -and $r.Text -match 'deployment 7 has only "in_progress" \(building\) after 0 minutes: the box had not finished it\.')

# The last read can be the first one with a result. Use it, even at the deadline.
$global:TwPlan[8] = @(@('in_progress', 'building'), @('inactive', 'the queue let go of the merge'))
$r = Run @(8) 0 -Queued
Yes 'a drop on the last read is still a drop' ($r.Code -eq 2 -and $r.Text -match 'deployment 8: inactive .*the queue let go' -and $r.Text -notmatch 'had not finished')
$global:TwPlan[9] = @($null, @('success', 'built the queued merge'))
$r = Run @(9) 0 -Queued
Yes 'the last read can confirm a successful build' ($r.Code -eq 0 -and $r.Text -match 'deployment 9: success')
$global:TwPlan[10] = @(@('in_progress', 'building'), @('failure', 'the builder stopped'))
$r = Run @(10) 0 -Queued
Yes 'a failed build on the last read keeps its reason' ($r.Code -eq 1 -and $r.Text -match 'deployment 10: failure .*the builder stopped' -and $r.Text -notmatch 'had not finished')

# queue-content.yml's Step says these words in refused.txt, which the merge
# group's pick stops with: every stream, so Write-Host's lines are in it, and
# "failed" only for a Deployment that failed (#9130: a wait that ran out was
# read as "the box's build (Deployment 8800928436) failed.").
$qc = Get-Content -LiteralPath (Join-Path $Repo '.github/workflows/queue-content.yml') -Raw
$stepText = [regex]::Match($qc, '(?ms)^( *)function Step\(.*?^\1\}').Value
$stepOut = Join-Path ([IO.Path]::GetTempPath()) ('wait-step-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stepOut | Out-Null
function Refused([scriptblock]$Run) {
    $env:OUT = $stepOut; $env:QUEUED = 'q' * 40
    Remove-Item -LiteralPath (Join-Path $stepOut 'refused.txt') -Force -ErrorAction SilentlyContinue
    # The Step ends the step with exit 0 once refused.txt is written; a
    # child pwsh keeps that exit from ending this harness.
    $script = ". ([scriptblock]::Create(@'`n" + $stepText + "`n'@)); Step 'the box''s build (Deployment 42)' { " + $Run.ToString() + " }"
    $null = & pwsh -NoProfile -Command $script *>&1
    return (Get-Content -LiteralPath (Join-Path $stepOut 'refused.txt') -Raw -ErrorAction SilentlyContinue)
}
$said = Refused { Write-Host '::error::deployment 42 has no status at all after 50 minutes: the box had not started it.'; $global:LASTEXITCODE = 1 }
Yes '7. a wait that ran out before the box began says so in refused.txt, with the wait''s own words' ([string]$said -match ': the box had not started the box''s build \(Deployment 42\) when the wait for it ended\. deployment 42 has no status at all after 50 minutes' -and [string]$said -notmatch 'failed\.')
$said = Refused { Write-Host '::error::deployment 42: failure by thornswood-box-admin[bot]: not built: Build-Content ended with exit 1'; $global:LASTEXITCODE = 1 }
Yes '   and a Deployment that failed is said to have failed, with the agent''s words' ([string]$said -match ': the box''s build \(Deployment 42\) failed\. deployment 42: failure by thornswood-box-admin\[bot\]: not built')

# #11034. Run the workflow's wait and take together. A script file keeps
# Step's exit local to the fixture. The stand-in draft is deliberately absent.
$tail = [regex]::Match($qc, '(?ms)^ +if \(\$asked\) \{.*?^ +Step ''taking the build''[^\r\n]+').Value
$tail = $tail.Replace('./scripts/release/Wait-Deployment.ps1', '& $Wait').Replace('$env:GITHUB_REPOSITORY', "'ThornswoodRP/Thornswood'")
$tail = $tail.Replace('./scripts/release/Get-ContentBuild.ps1', 'TakeDraft').Replace('-Minutes 50', '-Minutes 0')
if (!$tail.Contains('TakeDraft') -or !$tail.Contains('& $Wait')) { throw 'The queue wait or draft step changed' }
$driver = Join-Path $stepOut 'queue.ps1'
Set-Content -LiteralPath $driver -Value @($stepText, '$asked = 42', $tail)
function TakeDraft {
    $global:TwTakes++
    Write-Host 'STOP. there is no whole draft to take'
    $global:LASTEXITCODE = 1
}
function Status([string]$state, [string]$description) {
    @{ state = $state; description = $description; creator = @{ login = 'thornswood-box-admin[bot]' } }
}
function QueueResult {
    $global:TwHistory = @($args)
    $global:TwTakes = 0
    $refusal = Join-Path $stepOut 'refused.txt'
    Remove-Item -LiteralPath $refusal -Force -ErrorAction SilentlyContinue
    try { $lines = & $driver *>&1 | ForEach-Object { "$_" } }
    catch { $lines = "$_" }
    $why = [string](Get-Content -LiteralPath $refusal -Raw -ErrorAction SilentlyContinue)
    return @{ Took = $global:TwTakes; Why = $why; Log = $lines -join "`n" }
}
foreach ($reason in @('not built: the merge queue no longer holds 9657569e8b70, so its merge group waits on nothing',
                      'the merge queue let go of ad0c251 after the build started. Kept b78a5fb549a1 on the box')) {
    $result = QueueResult (Status inactive $reason)
    Yes "   the gate gets the agent's reason without asking for a draft ($reason)" (
        $result.Took -eq 0 -and $result.Why.Contains($reason) -and $result.Why -match 'deployment 42' -and
        ($result.Log + $result.Why) -notmatch 'applied instead|failed\.|no whole draft|never tried')
}
$built = Status success 'built the queued merge'
$auto = Status inactive ''
$result = QueueResult $auto $built
Yes '   a blank auto-inactivation after success still requires the draft' (
    $result.Took -eq 1 -and $result.Why -match 'no whole draft' -and $result.Log -match 'deployment 42: success')
$result = QueueResult (Status inactive 'the queue let go of this merge') $built
Yes '   an explicit release still wins over an older success' ($result.Took -eq 0 -and $result.Why.Contains('the queue let go of this merge'))
$result = QueueResult $built
Yes '   a current success still fails the gate on a missing draft' ($result.Took -eq 1 -and $result.Why -match 'taking the build failed.*no whole draft')
$result = QueueResult $auto
Yes '   a blank inactive without a success does not authorize a take' ($result.Took -eq 0 -and $result.Why -match 'inactive')
$result = QueueResult (Status failure 'not built: Build-Content ended with exit 1') $built
Yes '   an actual failure stays a failure even with an earlier success' ($result.Took -eq 0 -and $result.Why -match 'failed\. deployment 42: failure.*not built')
$result = QueueResult $auto (Status error 'not built: the input is missing')
Yes '   a blank inactive cannot hide an earlier error' ($result.Took -eq 0 -and $result.Why -match 'deployment 42: error.*input is missing')
foreach ($fault in 'API error', 'bad JSON') {
    $result = QueueResult $fault
    Yes "   a failed status read refuses the build without copying the response ($fault)" (
        $result.Took -eq 0 -and $result.Why -match 'deployment 42' -and $result.Why -notmatch 'failed\.' -and
        ($result.Log + $result.Why) -notmatch 'private response')
}
Remove-Item -LiteralPath $stepOut -Recurse -Force -ErrorAction SilentlyContinue

$global:TwPlan[5] = @($null, @('success', 'site build-1.3.4'))
$global:TwPlan[6] = @($null, $null, @('success', 'bot build-1.3.4'))
$r = Run @(5, 6)
Yes '4. several end 0 once every one is done' ($r.Code -eq 0 -and $r.Text -match 'deployment 5: success' -and $r.Text -match 'deployment 6: success')
$r = Run @(5, 3)
Yes '   and 1 when any one fails' ($r.Code -eq 1 -and $r.Text -match 'deployment 3: failure')

. (Join-Path $PSScriptRoot 'Merge-Release-Text.ps1')
$mr = Get-MergeReleaseText
$pm = Get-Content -LiteralPath (Join-Path $Repo '.github/workflows/promote-main.yml') -Raw
Yes '5. merge-release.yml waits on its Deployments to Dev, Site and Discord bot' ($mr.Contains('name: The box ran it') -and $mr.Contains('steps.devdeploy.outputs.id') -and $mr.Contains('steps.appdeploy.outputs.ids') -and $mr.Contains('./scripts/release/Wait-Deployment.ps1'))
Yes '   and promote-main.yml on its Deployment to Main' ($pm.Contains('name: The live server ran it') -and $pm.Contains('steps.deploy.outputs.id') -and $pm.Contains('./scripts/release/Wait-Deployment.ps1'))
$srv = Get-Content -LiteralPath (Join-Path $Repo 'tools/DeployAgent/Server.cs') -Raw
Yes '6. the agent''s success line names the server it ran on, not "dev" on main too' ($srv.Contains('string Which => env.GitHubEnvironment.ToLowerInvariant();') -and $srv.Contains('$"{Which} runs gamemode blob') -and $srv.Contains('$"{Which} runs server build') -and -not $srv.Contains('$"dev runs '))
Done
