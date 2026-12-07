<#
  ScratchTask.ps1
  Dot-sourced by every harness that registers a real scheduled task of its
  own (a scratch task) and has to take it off again, or ask whether it is
  there. Windows only: ask $OnWindows (tests\Windows.ps1) first.

      . (Join-Path $PSScriptRoot 'ScratchTask.ps1')

  It sets two functions, and nothing else:

    Remove-ScratchTask <name>...  Stops each task if it runs and deletes it,
                                  by its name in the root folder. A task that
                                  is not there is already gone. Anything else
                                  Windows says is written as COULD NOT REMOVE,
                                  so the check after it fails by name.
    Test-ScratchTask <name>       $true when the task is there, $false when it
                                  is not. Anything else Windows says throws,
                                  so an error is never read as "not there".

  A harness takes its scratch task off in its finally block, and then checks
  that it is gone:

      finally { Remove-ScratchTask $name }
      Yes 'the scratch task is gone again' (-not (Test-ScratchTask $name))

  WHY NOT THE SCHEDULEDTASKS CMDLETS (#7414, 30 Nov). Unregister-ScheduledTask,
  Get-ScheduledTask and Stop-ScheduledTask find a task by walking every task
  the Task Scheduler has. When another process deletes a task during that
  walk, the walk fails with "The system cannot find the file specified", so
  Unregister-ScheduledTask deletes nothing and Get-ScheduledTask finds
  nothing. The gate runs harnesses beside each other on one share, and
  several of them make and remove scratch tasks, so one harness's cleanup
  failed while another removed its own task, and its last check found the
  task still there. Measured on a hosted Windows runner, 12 workers making
  and removing tasks side by side: Unregister-ScheduledTask left 41 of 240
  behind; deleting by name through the Task Scheduler's own interface
  (Schedule.Service), which walks nothing, left 0 of 240.
  tests\test-7414-scratch-task.ps1 fails on a harness that takes a task off
  with the cmdlet, and runs that churn against these two functions.
#>
# HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND): the task is not there.
$script:ScratchTaskNotThere = -2147024894
function Get-ScratchTaskFolder {
    $svc = New-Object -ComObject Schedule.Service
    $svc.Connect()
    $svc.GetFolder('\')
}
function Remove-ScratchTask([string[]]$Name) {
    $folder = Get-ScratchTaskFolder
    foreach ($n in $Name) {
        if (-not $n) { continue }
        try {
            $task = $folder.GetTask($n)
            # 4 is TASK_STATE_RUNNING: stop what it started before it goes.
            if ($task.State -eq 4) { $task.Stop(0) }
            $folder.DeleteTask($n, 0)
        } catch {
            if ($_.Exception.HResult -ne $script:ScratchTaskNotThere) {
                Write-Host ('COULD NOT REMOVE the scratch task ' + $n + ': ' + $_.Exception.Message.Trim())
            }
        }
    }
}
function Test-ScratchTask([string]$Name) {
    try { $null = (Get-ScratchTaskFolder).GetTask($Name); return $true }
    catch {
        if ($_.Exception.HResult -eq $script:ScratchTaskNotThere) { return $false }
        throw ('Test-ScratchTask ' + $Name + ': ' + $_.Exception.Message.Trim())
    }
}
