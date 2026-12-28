<#
  New-WindowlessAction.ps1

      . scripts\dev\New-WindowlessAction.ps1
      $action = New-WindowlessAction -Pwsh $pwsh -Argument '-NoProfile -File "C:\a b\c.ps1"' -WorkingDirectory $folder

  The action of a scheduled task that runs PowerShell on somebody's own
  desktop and shows nothing there. Every task here that runs as the person
  signed in (New-ScheduledTaskPrincipal -LogonType Interactive) is made with
  it; tests\test-windowless-tasks.ps1 holds them to that.

  WHY. pwsh is a console program, so when Task Scheduler starts it on the
  desktop Windows opens a console window for it before a line of PowerShell
  runs. -WindowStyle Hidden is PowerShell's own switch: it hides that window
  only once PowerShell is up, so the window flashes at every run. In December
  2026 the real game run's task did that every five minutes on One (#10248).

  conhost.exe --headless is Windows' console host with no window at all. It
  starts the program it is given on a console nobody sees, and everything
  that program starts (git, gh, a second pwsh) shares that console. A program
  with windows of its own, the launcher or the game, opens them as ever.

  WHAT IT COSTS. conhost.exe ends with 0 whatever the program ended with, so
  the task's last result says only that it ran. The script it runs keeps its
  own log of what went wrong: watch.log, clone-report.log, fetch.log.

  Assert-OwnShell stops a task being made from an administrator's prompt. It
  would belong to Administrators, and the person it runs as could neither
  change it nor take it off: the real game run's task was made that way, and
  an ordinary session on One could not turn it off.
#>

function New-WindowlessAction([string]$Pwsh, [string]$Argument, [string]$WorkingDirectory) {
    $conhost = [IO.Path]::Combine([Environment]::SystemDirectory, 'conhost.exe')
    return New-ScheduledTaskAction -Execute $conhost -Argument ('--headless "' + $Pwsh + '" ' + $Argument) -WorkingDirectory $WorkingDirectory
}

function Assert-OwnShell {
    $me = New-Object Security.Principal.WindowsPrincipal ([Security.Principal.WindowsIdentity]::GetCurrent())
    if ($me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        throw 'This is an administrator''s PowerShell, and a task made here could not be changed from an ordinary one. Run the same line in an ordinary PowerShell.'
    }
}
