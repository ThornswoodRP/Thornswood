<#
  test-swap-task-priority.ps1

      pwsh -NoProfile -File .\scripts\tests\test-swap-task-priority.ps1

  A deploy says when the game server's task is not the one the installer
  makes, and changes nothing in it (#2491).

  WHY. Install-ThornswoodServer.ps1 registers the server's task at priority
  1 with node started through cmd's start /high, so the server runs High
  (Patrick, 12 Oct 2026, #2491). Deploy-Server and Deploy-DevGamemode start
  the server through Swap.ps1's $swapBlock. From 5 Oct (#2015) the block set
  the task's priority to 4 before each start, repairing tasks an older install
  had registered at the default of 7; against the installer's task at 1 it
  would have put the server back to Normal. The installer is the one place the
  task is made, and Publish-Server.ps1 -TaskOnly registers an old one again,
  so the block now says so and leaves the task alone.

  HOW. Swap.ps1 is dot-sourced for $swapBlock. Its TaskShape function is read
  out of it and run against a task registered for the person running this,
  with $Task and $Root set as SwapVars sets them: once at Task Scheduler's
  default priority with a plain action, where it must say the task is not the
  installer's, name the command, and leave the priority and the action as they
  were; and once at priority 1 with the installer's start /high in its action,
  where it must say nothing. NormalTask must be gone, and every start of the
  task in the block (StartOurTask) must come straight after a TaskShape.

  The stop and the starts read what Windows answers and say a refusal
  (#8291): no Start-ScheduledTask or Stop-ScheduledTask in the block passes
  SilentlyContinue, and StartOurTask and StopOurTask, run against a task name
  that is not there, each say one COULD NOT line with Windows' answer.

  TaskShape reads the task through Schedule.Service, never Get-ScheduledTask,
  and says its line every one of 100 times while 8 workers make and remove
  tasks beside it, as other harnesses on a gate share do (#8273).

  Registers and removes one task named Thornswood swap priority harness <guid>,
  and for the churn up to 80 named Thornswood swap priority churn <guid> ...
  (not 'Thornswood Test...', which test-deploy-swaps and test-install-server
  clear away, #1135). Nothing is started.
#>
[CmdletBinding()]
param([string]$Swap)

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent (Split-Path -Parent $Here)
if (-not $Swap) { $Swap = [IO.Path]::Combine($Repo, 'scripts', 'deploy', 'Swap.ps1') }

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 }
    exit 0
}

. $Swap
Yes 'Swap.ps1 gives $swapBlock' ([bool]$swapBlock)
$t = $null; $e = $null
$ast = [System.Management.Automation.Language.Parser]::ParseInput($swapBlock, [ref]$t, [ref]$e)
Yes 'the swap block parses' (-not $e -or $e.Count -eq 0)
$fn = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'TaskShape' }, $true))
Yes 'it has a TaskShape step' ($fn.Count -eq 1)
$old = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'NormalTask' }, $true))
Yes 'and no NormalTask, which set the task to priority 4 before every start' ($old.Count -eq 0)
$sets = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.CommandAst] -and $n.GetCommandName() -in 'Set-ScheduledTask', 'Register-ScheduledTask', 'Unregister-ScheduledTask' }, $true))
Yes ('the swap block changes no task (' + $sets.Count + ' Set-, Register- or Unregister-ScheduledTask)') ($sets.Count -eq 0)
$lines = @($swapBlock -split "`r?`n" | ForEach-Object { $_.Trim() })
$starts = @(); for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -eq 'StartOurTask') { $starts += $i } }
Yes ('every start of the task comes straight after TaskShape (' + $starts.Count + ' start(s))') (
    $starts.Count -ge 2 -and @($starts | Where-Object { $_ -gt 0 -and $lines[$_ - 1] -eq 'TaskShape' }).Count -eq $starts.Count)
# #8291: the stop and the starts read what Windows answers. With
# -EA SilentlyContinue a refused start said nothing, and the swap heard of it
# only as nothing answering on its ports.
$taskCalls = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.CommandAst] -and $n.GetCommandName() -in 'Start-ScheduledTask', 'Stop-ScheduledTask' }, $true))
$quietCalls = @($taskCalls | Where-Object { $_.Extent.Text -match 'SilentlyContinue|Ignore' })
Yes ('no start or stop of the task throws its error away (' + $taskCalls.Count + ' call(s), ' + $quietCalls.Count + ' with SilentlyContinue or Ignore)') ($taskCalls.Count -eq 2 -and $quietCalls.Count -eq 0)
$own = @{}
foreach ($name in 'StartOurTask', 'StopOurTask') { $own[$name] = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }.GetNewClosure(), $true)) }
Yes '  they are StartOurTask and StopOurTask, each asking once and saying a refusal' (
    $own['StartOurTask'].Count -eq 1 -and $own['StopOurTask'].Count -eq 1 -and
    $own['StartOurTask'][0].Extent.Text -match 'COULD NOT START the task' -and $own['StopOurTask'][0].Extent.Text -match 'COULD NOT STOP the task' -and
    @($taskCalls | Where-Object { $_.Extent.Text -match '-EA Stop' }).Count -eq 2)
$stopCalls = @($lines | Where-Object { $_ -eq 'StopOurTask' })
Yes ('  and StopOurs stops the task through StopOurTask (' + $stopCalls.Count + ')') ($stopCalls.Count -eq 1)
if ($fn.Count -ne 1) { Done }
$walks = @($fn[0].FindAll({ param($n) $n -is [System.Management.Automation.Language.CommandAst] -and $n.GetCommandName() -eq 'Get-ScheduledTask' }, $true))
Yes ('TaskShape reads the task without Get-ScheduledTask, which walks every task and finds nothing when another is deleted during the walk (#8273, ' + $walks.Count + ' call(s))') ($walks.Count -eq 0)

. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Windows.ps1')
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'ScratchTask.ps1')
if (-not $OnWindows) { Write-Host 'SKIP  the task part needs Windows and its Task Scheduler'; Done }
Import-Module ScheduledTasks -ErrorAction SilentlyContinue
if (-not (Get-Module ScheduledTasks)) { Write-Host 'SKIP  the ScheduledTasks module did not load'; Done }

$Task = 'Thornswood swap priority harness ' + [guid]::NewGuid().ToString('N').Substring(0, 8)
$Root = 'C:\Thornswood-Server-Dev'
$me = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$run = [scriptblock]::Create($fn[0].Extent.Text + "`nTaskShape")
# A start and a stop Windows refuses: a task by that name is not there (#8291).
if ($own['StartOurTask'].Count -eq 1 -and $own['StopOurTask'].Count -eq 1) {
    $port = 7777
    $nowhere = $Task + ' that is not there'
    $said = @(& ([scriptblock]::Create($own['StartOurTask'][0].Extent.Text + "`n`$Task = '" + $nowhere + "'`nStartOurTask")) | ForEach-Object { "$_" })
    Yes ('a start Windows refuses is said, with its answer: ' + ($said -join ' | ')) ($said.Count -eq 1 -and $said[0] -like ('COULD NOT START the task ' + $nowhere + ', so nothing was started: ?*'))
    $said = @(& ([scriptblock]::Create($own['StopOurTask'][0].Extent.Text + "`n`$port = 7777`n`$Task = '" + $nowhere + "'`nStopOurTask")) | ForEach-Object { "$_" })
    Yes ('  and so is a stop: ' + ($said -join ' | ')) ($said.Count -eq 1 -and $said[0] -like ('COULD NOT STOP the task ' + $nowhere + ' (?*), so what holds UDP 7777 is ended by its process alone'))
}
try {
    $a = New-ScheduledTaskAction -Execute (Get-WindowsPath 'System32\cmd.exe') -Argument '/c exit 0' -WorkingDirectory ([IO.Path]::GetTempPath())
    $p = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive
    Register-ScheduledTask -TaskName $Task -Action $a -Principal $p -Settings (New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)) | Out-Null
    # Read this scratch task by name. Get-ScheduledTask enumerates other
    # tasks, which may be deleted by another Windows harness mid-read.
    $before = (Get-ScratchTaskFolder).GetTask($Task).Definition
    Yes ('a task registered with no -Priority has Task Scheduler''s default, 7 (' + $before.Settings.Priority + ')') ($before.Settings.Priority -eq 7)

    $said = @(& $run | ForEach-Object { "$_" })
    $said | ForEach-Object { Write-Host ('      ' + $_) }
    $after = (Get-ScratchTaskFolder).GetTask($Task).Definition
    Yes 'TaskShape says the task is not the installer''s, and why' (
        ($said -join ' ') -match 'not the one the installer makes' -and ($said -join ' ') -match 'priority is 7, not 1' -and ($said -join ' ') -match 'start /high')
    Yes '  and names the command that registers it again, for the dev server here' (($said -join ' ') -match 'Publish-Server\.ps1 -TaskOnly -Channel dev')
    Yes '  and changes nothing: the priority and the action are as they were' (
        $after.Settings.Priority -eq 7 -and $after.Actions.Item(1).Arguments -eq $before.Actions.Item(1).Arguments -and $after.Settings.RestartCount -eq 999)

    # Other harnesses beside this one on a gate share make and remove tasks
    # of their own (#8273): TaskShape still reads this one every time.
    $helper = Join-Path (Join-Path $Repo 'tests') 'ScratchTask.ps1'
    $cmdExe = Get-WindowsPath 'System32\cmd.exe'
    $worker = {
        param([string]$helper, [string]$prefix, [string]$cmd, [int]$w, [int]$rounds)
        . $helper
        $a = New-ScheduledTaskAction -Execute $cmd -Argument '/c exit 0'
        $p = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive
        for ($r = 0; $r -lt $rounds; $r++) {
            $name = '{0} w{1} r{2}' -f $prefix, $w, $r
            try { Register-ScheduledTask -TaskName $name -Action $a -Principal $p -ErrorAction Stop | Out-Null } catch { continue }
            Remove-ScratchTask $name 6>&1 | Out-Null
            'MADE ' + $name
        }
    }
    $looker = {
        param([string]$shape, [string]$task, [int]$times)
        $Task = $task; $Root = 'C:\Thornswood-Server-Dev'
        $f = [scriptblock]::Create($shape + "`nTaskShape")
        $quiet = 0
        for ($i = 0; $i -lt $times; $i++) { if (-not (@(& $f) -join ' ' -match 'not the one the installer makes')) { $quiet++ } }
        'QUIET ' + $quiet
    }
    $churn = 'Thornswood swap priority churn ' + [guid]::NewGuid().ToString('N').Substring(0, 8)
    $made = @()
    try {
        $jobs = @(for ($w = 0; $w -lt 8; $w++) { Start-ThreadJob -ScriptBlock $worker -ArgumentList $helper, $churn, $cmdExe, $w, 10 -ThrottleLimit 9 })
        $lookJob = Start-ThreadJob -ScriptBlock $looker -ArgumentList $fn[0].Extent.Text, $Task, 100 -ThrottleLimit 9
        $made = @($jobs | Wait-Job | Receive-Job | ForEach-Object { "$_" } | Where-Object { $_ -like 'MADE *' } | ForEach-Object { $_.Substring(5) })
        $quiet = [string]($lookJob | Wait-Job | Receive-Job)
        $jobs + $lookJob | Remove-Job -Force
    } finally { Remove-ScratchTask $made }
    Yes ('  and says so every one of 100 times while 8 workers make and remove ' + $made.Count + ' tasks beside it (' + $quiet + ')') ($quiet -eq 'QUIET 0' -and $made.Count -ge 40)

    # The installer's shape: priority 1 and node through start /high.
    Remove-ScratchTask $Task
    $a = New-ScheduledTaskAction -Execute (Get-WindowsPath 'System32\cmd.exe') -Argument '/c "start "" /b /wait /high "node.exe" dist_back/skymp5-server.js >> "server.log" 2>&1 & call exit %^errorlevel%"' -WorkingDirectory ([IO.Path]::GetTempPath())
    # Priority 1 is above what an account that is not elevated may give a
    # task: a VPS runner is refused here (#1273), the way
    # test-server-task-priority.ps1 is refused its scratch task, and says so.
    $denied = $null
    try { Register-ScheduledTask -TaskName $Task -Action $a -Principal $p -Settings (New-ScheduledTaskSettingsSet -Priority 1) -ErrorAction Stop | Out-Null }
    catch {
        if ($_.Exception.HResult -eq -2147024891 -or $_.Exception.Message -match 'Access is denied') { $denied = $_.Exception.Message } else { throw }
    }
    if ($denied) {
        Write-Host ('SKIP  the installer''s task, priority 1, could not be registered for ' + $me + ': ' + $denied)
    } else {
        $again = @(& $run | ForEach-Object { "$_" })
        Yes ('on the installer''s task, priority 1 and start /high, it says nothing (' + ($again -join ' | ') + ')') ($again.Count -eq 0)
        Yes '  and the task is still at 1' ((Get-ScratchTaskFolder).GetTask($Task).Definition.Settings.Priority -eq 1)
    }
}
catch {
    Yes ('the harness ran to the end without an error: ' + $_.Exception.Message) $false
}
finally {
    Remove-ScratchTask $Task
}
Done
