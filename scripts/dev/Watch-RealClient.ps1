<#
  Watch-RealClient.ps1

      pwsh scripts\dev\Watch-RealClient.ps1 -Now -Root <Dev install> [-Steps <file>]

  Starts the real game run (Run-RealClient.ps1, #5197) on One when somebody
  asks for one with -Now, and only then: the game starts on One only after
  Patrick's tick for that run (his answer A on q-one-standing-rule, 21 Dec).
  It starts the run when all of these hold, and otherwise says which does
  not, writes it in watch.log and stops:

  - the newest Dev Deployment succeeded;
  - no Thornswood launcher and no Skyrim is running, so it never takes over
    somebody's game;
  - the PC is not on the lock screen, where the game can read no key (Patrick
    chose on 26 Nov to keep One unlocked for this, q-5197-locked-one);
  - no run it started is still going.

  The run is made from the Deployment's own commit, in a worktree of its own
  that goes afterwards, so its steps are the ones that build's plugin knows.
  Each ask is a line or more in temp\real-client\watch.log of the clone.
  Whoever asks keeps off the keyboard and mouse while it runs. -Steps names
  the steps file it runs, a path in the repository such as
  tests\real-client\test-tasks.json; left out, it is the dev release's own.

  FROM INSIDE AN APP, THROUGH A TASK. A run started inside an app package's
  container, as everything started from the Claude app's Remote Control on
  One is, cannot move Windows' Skyrim folders (Run-RealClient.ps1 says why
  and stops). Patrick chose on 27 Nov that such a run goes through Windows'
  Task Scheduler, which runs it outside any app (q-5197-sandbox-exit, B). So
  -Now from inside a container writes what was asked to
  temp\real-client\now.json, makes the task 'Thornswood real game run' and
  starts it. The task has no times of its own. It runs this script with no
  arguments, which takes the request, runs it and takes the task off again.

  WHY THE TASK DOES NOT STAY. Until 26 Dec 2026 it did, and looked for a
  request every five minutes, all day. Each look opened a window on Patrick's
  desktop for about three seconds (#10248), and he had it deleted. So the
  task is there only while a run he ticked is, and New-WindowlessAction.ps1
  starts it with no window.

  The task runs this script from worktrees\real-client-watcher, a worktree
  -Now makes when it is not there and moves to origin/main, so a run is
  always started by today's rule and never by the copy in the shared clone,
  which other work moves and may leave days behind.

  Windows only.
#>
[CmdletBinding()]
param(
    [string]$Root = '',
    [string]$Repo = 'ThornswoodRP/Thornswood',
    [switch]$Now,
    [string]$Steps = ''
)

$ErrorActionPreference = 'Stop'
$taskName = 'Thornswood real game run'

# What decides a run somebody asked for, apart from Windows, so a harness
# can ask it anywhere. $deployment: { id; state }.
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

$dir = Join-Path $repoRoot 'temp\real-client'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$watchLog = Join-Path $dir 'watch.log'
$lockFile = Join-Path $dir 'watch.pid'
function Note([string]$text) { Add-Content -LiteralPath $watchLog -Value ((Get-Date).ToString('yyyy-MM-dd HH:mm:ss') + ' ' + $text) }
$nowFile = Join-Path $dir 'now.json'

# Asked for here, or by the -Now that made the task this is running in.
# Nobody asked: each game run on One is asked for, after Patrick's tick for
# it, so this starts nothing and stops before it reads GitHub.
$asked = $null
$container = ''
if ($Now) {
    . (Join-Path $PSScriptRoot 'Get-AppContainerStore.ps1')
    $container = Get-AppContainerStore
    $asked = [pscustomobject]@{ steps = $Steps; root = $Root; asked = (Get-Date).ToString('o') }
} elseif (Test-Path -LiteralPath $nowFile) {
    $asked = Get-Content -Raw -LiteralPath $nowFile | ConvertFrom-Json
    if ($asked.steps) { $Steps = [string]$asked.steps }
    if ($asked.root) { $Root = [string]$asked.root }
}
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
    if ($verdict -ne 'run') { throw ("no run now, $verdict" + $(if ($dep) { " (Deployment $($dep.id), $($dep.payload.release))" } else { '' }) + '. Ask again with -Now once that has changed.') }

    # Inside an app's container the run goes to the task (FROM INSIDE AN APP,
    # above), made here and taken off by the run it starts.
    if ($container) {
        . (Join-Path $PSScriptRoot 'New-WindowlessAction.ps1')
        Assert-OwnShell
        git -C $repoRoot fetch -q origin main
        if ($LASTEXITCODE -ne 0) { throw 'Could not fetch origin main' }
        if (Test-Path -LiteralPath $watcher) { git -C $watcher checkout -q --detach origin/main } else { git -C $repoRoot worktree add -q --detach $watcher origin/main }
        if ($LASTEXITCODE -ne 0) { throw "Could not put the worktree $watcher at origin/main" }
        $action = New-WindowlessAction -Pwsh (Get-Command pwsh).Source -Argument ('-NoProfile -NonInteractive -File "' + (Join-Path $watcher 'scripts\dev\Watch-RealClient.ps1') + '"') -WorkingDirectory $repoRoot
        # As the person signed in, only while they are: the game needs their
        # desktop, and their gh sign-in publishes the run.
        $principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
        $settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 45)
        Register-ScheduledTask -TaskName $taskName -Action $action -Principal $principal -Settings $settings -Force | Out-Null
        [IO.File]::WriteAllText($nowFile, ($asked | ConvertTo-Json -Compress))
        Start-ScheduledTask -TaskName $taskName
        Note ("Asked the task for a run now" + $(if ($Steps) { " with $Steps" } else { '' }) + ", since this is inside the app container of $container.")
        Write-Host "The task '$taskName' starts the run now; temp\real-client\watch.log says when it starts and how it ends."
        return
    }

    [IO.File]::WriteAllText($lockFile, [string]$PID)
    Note ("Took the run asked for at $($asked.asked)" + $(if ($Steps) { " with $Steps" } else { '' }) + '.')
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
} finally {
    # The task's own run: the request is spent and its task goes, however the
    # run ended. Windows lets a task's last run finish once the task is off.
    if (-not $Now) {
        Remove-Item -LiteralPath $nowFile -Force -ErrorAction SilentlyContinue
        Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
    }
}
