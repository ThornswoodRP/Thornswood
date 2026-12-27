<#
  Watch-RealClient.ps1

      pwsh scripts\dev\Watch-RealClient.ps1 -Now [-Steps <file>] [-Root <Dev install>]
      pwsh scripts\dev\Watch-RealClient.ps1 -Install -Root <Dev install>
      pwsh scripts\dev\Watch-RealClient.ps1 -Uninstall

  Starts the real game run (Run-RealClient.ps1, #5197) on One when somebody
  asks for one with -Now, and only then. Until 22 Dec it also started one by
  itself after each dev release, once nobody had used the PC for ten
  minutes, which was #5197's Done when. Patrick's rule since 21 Dec (his
  answer A on q-one-standing-rule) is that the game starts on One only after
  his tick for that run, and the task made a run that rule forbids after
  every Dev release; Windows would not let a Remote Control session switch it
  off (22 Dec, Access is denied). So a look that nobody asked for starts
  nothing, writes nothing and reads nothing from GitHub, and the task can
  stay on between runs.

  Each time it is started (every five minutes by the task -Install makes, and
  at once by -Now) it looks once. With no request it stops there. With one,
  it starts the run only when all of these hold, and otherwise says why not
  in watch.log and keeps the request for its next look:

  - the newest Dev Deployment succeeded;
  - no Thornswood launcher and no Skyrim is running, so it never takes over
    somebody's game;
  - the PC is not on the lock screen, where the game can read no key (Patrick
    chose on 26 Nov to keep One unlocked for this, q-5197-locked-one);
  - no run it started is still going.

  The run is made from the Deployment's own commit, in a worktree of its own
  that goes afterwards, so its steps are the ones that build's plugin knows.
  Each look with a request is one line in temp\real-client\watch.log of the
  clone.

  -Now is the request. Whoever asks keeps off the keyboard and mouse while it
  runs. -Steps names the steps file it runs, a path in the repository such as
  tests\real-client\test-tasks.json; left out, it is the dev release's own.

  ONLY THROUGH THE TASK. A run started inside an app package's container,
  as everything started from the Claude app's Remote Control on One is,
  cannot move Windows' Skyrim folders (Run-RealClient.ps1 says why and
  stops). Patrick chose on 27 Nov that runs on One go only through this
  task, which runs outside any app (q-5197-sandbox-exit, B). So -Now from
  inside a container makes no run itself: it writes what was asked to
  temp\real-client\now.json and starts the task, and the task's look takes
  that request, deletes it and runs it. The task must be turned on; it says
  so when it is not.

  The task runs this script from worktrees\real-client-watcher, a worktree
  -Install makes and every look first moves to origin/main, so a look is
  always today's rule and never the copy in the shared clone, which other
  work moves and may leave days behind. -Uninstall takes it off again.

  Windows only.
#>
[CmdletBinding()]
param(
    [string]$Root = '',
    [string]$Repo = 'ThornswoodRP/Thornswood',
    [switch]$Now,
    [string]$Steps = '',
    [switch]$Install,
    [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$taskName = 'Thornswood real game run'

# What decides a look somebody asked for, apart from Windows, so a harness
# can ask it anywhere. $deployment: { id; state }. A look nobody asked for
# never gets here: it has stopped already.
function Get-WatchVerdict($deployment, [bool]$gameOpen, [bool]$locked, [bool]$runGoing) {
    if (-not $deployment) { return 'no Dev Deployment' }
    if (-not $deployment.state) { return 'the newest Dev Deployment has no status yet' }
    if ($deployment.state -ne 'success') { return "the newest Dev Deployment is $($deployment.state), not success" }
    if ($runGoing) { return 'a run is still going' }
    if ($gameOpen) { return 'the launcher or the game is open' }
    if ($locked) { return 'the PC is on the lock screen' }
    return 'run'
}

if ($MyInvocation.InvocationName -eq '.') { return }
if (-not $IsWindows) { throw 'Watch-RealClient.ps1 starts the real game, so it runs on Windows only.' }

# The clone every worktree hangs off, also when this copy runs from the
# watcher's own worktree: the folder that holds git's shared directory.
$here = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$common = git -C $here rev-parse --git-common-dir
if ($LASTEXITCODE -ne 0) { throw "$here is not in a git clone" }
$repoRoot = Split-Path -Parent ([IO.Path]::GetFullPath([IO.Path]::Combine($here, $common)))
$watcher = Join-Path $repoRoot 'worktrees\real-client-watcher'

if ($Install -or $Uninstall) {
    $have = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    if ($have) { Unregister-ScheduledTask -TaskName $taskName -Confirm:$false; Write-Host "Took off the task '$taskName'." }
    if ($Uninstall) {
        if (Test-Path -LiteralPath $watcher) {
            git -C $repoRoot worktree remove --force $watcher
            if ($LASTEXITCODE -eq 0) { Write-Host "Took off the worktree $watcher." } else { Write-Host "Could not take off the worktree $watcher; git said why above." }
        }
        return
    }
    if (-not (Test-Path -LiteralPath $watcher)) {
        git -C $repoRoot fetch -q origin main
        if ($LASTEXITCODE -ne 0) { throw 'Could not fetch origin main' }
        git -C $repoRoot worktree add -q --detach $watcher origin/main
        if ($LASTEXITCODE -ne 0) { throw "Could not make the worktree $watcher" }
        Write-Host "Made the worktree $watcher at origin/main; every look moves it to origin/main first."
    }
    $pwsh = (Get-Command pwsh).Source
    $look = "git -C '$watcher' fetch -q origin main; git -C '$watcher' checkout -q --detach origin/main; & '" + (Join-Path $watcher 'scripts\dev\Watch-RealClient.ps1') + "'"
    if ($Root) { $look += " -Root '$Root'" }
    $taskArgs = '-NoProfile -NonInteractive -WindowStyle Hidden -Command "' + $look + '"'
    $action = New-ScheduledTaskAction -Execute $pwsh -Argument $taskArgs -WorkingDirectory $repoRoot
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
    # As the person signed in, only while they are: the game needs their
    # desktop, and their gh sign-in publishes the run.
    $who = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $who -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 45) -StartWhenAvailable
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings | Out-Null
    Write-Host "Made the task '$taskName': every five minutes, as $who while signed in, it moves $watcher to origin/main and starts a run only when somebody asked for one with -Now."
    return
}

$dir = Join-Path $repoRoot 'temp\real-client'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$watchLog = Join-Path $dir 'watch.log'
$lockFile = Join-Path $dir 'watch.pid'
function Note([string]$text) { Add-Content -LiteralPath $watchLog -Value ((Get-Date).ToString('yyyy-MM-dd HH:mm:ss') + ' ' + $text) }
$nowFile = Join-Path $dir 'now.json'

# -Now from inside an app's container hands the run to the task (see ONLY
# THROUGH THE TASK above). The request waits in now.json until a look of the
# task takes it: one already going when the task is started takes it at its
# next five-minute look.
$asked = $null
if ($Now) {
    . (Join-Path $PSScriptRoot 'Get-AppContainerStore.ps1')
    $container = Get-AppContainerStore
    if ($container) {
        $task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
        if (-not $task) { throw "This look is inside the app container of $container, so the run goes through the task '$taskName', and that task is not there: Watch-RealClient.ps1 -Install makes it." }
        if ($task.State -eq 'Disabled') { throw "This look is inside the app container of $container, so the run goes through the task '$taskName', and that task is turned off: Enable-ScheduledTask -TaskName '$taskName' turns it on." }
        [IO.File]::WriteAllText($nowFile, ([ordered]@{ steps = $Steps; asked = (Get-Date).ToString('o') } | ConvertTo-Json -Compress))
        Start-ScheduledTask -TaskName $taskName
        Note ("Asked the task for a run now" + $(if ($Steps) { " with $Steps" } else { '' }) + ", since this look is inside the app container of $container.")
        Write-Host "Asked the task '$taskName' for a run now; temp\real-client\watch.log says when it starts and how it ends."
        return
    }
    $asked = [pscustomobject]@{ steps = $Steps; asked = (Get-Date).ToString('o') }
} elseif (Test-Path -LiteralPath $nowFile) {
    # Taken off only when its run starts, so a request that finds the game
    # open or the PC locked waits for the next look rather than being lost.
    $asked = Get-Content -Raw -LiteralPath $nowFile | ConvertFrom-Json
    $Now = $true
    if ($asked.steps) { $Steps = [string]$asked.steps }
}
# Nobody asked: each game run on One is asked for, after Patrick's tick for
# it, so this look starts nothing and stops before it reads GitHub.
if (-not $asked) { return }

try {
    $dep = gh api "repos/$Repo/deployments?environment=Dev&per_page=1" | ConvertFrom-Json | Select-Object -First 1
    if ($LASTEXITCODE -ne 0) { throw 'gh could not read the Dev Deployments' }
    $seen = $null
    if ($dep) {
        $statuses = @(gh api "repos/$Repo/deployments/$($dep.id)/statuses?per_page=1" | ConvertFrom-Json)
        if ($LASTEXITCODE -ne 0) { throw "gh could not read Deployment $($dep.id)'s statuses" }
        $seen = [pscustomobject]@{ id = [string]$dep.id; state = ($statuses | Select-Object -First 1).state }
    }
    $mySession = (Get-Process -Id $PID).SessionId
    $gameOpen = [bool](@(Get-Process -Name Thornswood, SkyrimSE, skse64_loader -ErrorAction SilentlyContinue).Count)
    $locked = [bool](@(Get-Process -Name LogonUI -ErrorAction SilentlyContinue | Where-Object { $_.SessionId -eq $mySession }).Count)
    $runGoing = $false
    if (Test-Path -LiteralPath $lockFile) {
        $was = [int]([IO.File]::ReadAllText($lockFile).Trim())
        $runGoing = [bool](Get-Process -Id $was -ErrorAction SilentlyContinue)
    }
    $verdict = Get-WatchVerdict $seen $gameOpen $locked $runGoing
    if ($verdict -ne 'run') {
        if ($dep) { Note ("Deployment $($dep.id) ($($dep.payload.release)): not now, " + $verdict + '.') } else { Note ('Not now, ' + $verdict + '.') }
        return
    }

    [IO.File]::WriteAllText($lockFile, [string]$PID)
    if (Test-Path -LiteralPath $nowFile) {
        Remove-Item -LiteralPath $nowFile -Force
        Note ("Took the run asked for at $($asked.asked)" + $(if ($Steps) { " with $Steps" } else { '' }) + '.')
    }
    $tree = Join-Path $repoRoot 'worktrees\real-client-watch'
    if (Test-Path -LiteralPath $tree) { git -C $repoRoot worktree remove --force $tree | Out-Null }
    git -C $repoRoot fetch -q origin $dep.sha
    if ($LASTEXITCODE -ne 0) { git -C $repoRoot fetch -q origin main }
    git -C $repoRoot worktree add -q --detach $tree $dep.sha
    if ($LASTEXITCODE -ne 0) { throw "Could not make a worktree at $($dep.sha)" }
    Note "Deployment $($dep.id) ($($dep.payload.release)): starting the run from $($dep.sha)."
    try {
        # The runner is today's, so its checks of the Dev install hold even
        # for a build made before them (#9863). The steps and the plugin it
        # compares with are the build's own, from its worktree.
        $runArgs = @('-NoProfile', '-NonInteractive', '-File', (Join-Path $PSScriptRoot 'Run-RealClient.ps1'), '-Publish', '-Deployment', [string]$dep.id, '-BuildTree', $tree, '-Repo', $Repo, '-Out', (Join-Path $dir ((Get-Date).ToString('yyyyMMdd-HHmmss'))))
        if ($Root) { $runArgs += @('-Root', $Root) }
        if ($Steps) { $runArgs += @('-Steps', (Join-Path $tree $Steps)) }
        & (Get-Command pwsh).Source @runArgs
        Note "Deployment $($dep.id): the run ended with exit code $LASTEXITCODE."
    } finally {
        git -C $repoRoot worktree remove --force $tree | Out-Null
        Remove-Item -LiteralPath $lockFile -Force -ErrorAction SilentlyContinue
    }
} catch {
    Note ('Stopped: ' + $_.Exception.Message)
    throw
}
