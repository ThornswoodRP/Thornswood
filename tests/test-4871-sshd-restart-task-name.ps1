<#
  test-4871-sshd-restart-task-name.ps1

      pwsh -NoProfile -File .\tests\test-4871-sshd-restart-task-name.ps1

  #4871. scripts\vps\vps-harden.ps1 set $RestartTask to the sshd restart
  task's name, 'Thornswood sshd restart', and further down set it again to a
  table naming Windows Update's Reboot_AC task. Start-SshdRestart registers,
  starts and unregisters the task by $RestartTask, so it got the table's text
  form, System.Collections.Hashtable, and never the name the script gives it.

  This reads vps-harden.ps1 with PowerShell's parser and runs nothing of the
  box: it runs the script's top-level assignments to $RestartTask in their
  order, as a run of the whole script does before it calls anything, then
  the real Start-SshdRestart with stand-ins for the scheduled task commands,
  which write down the names they are handed.

    A  Start-SshdRestart registers and starts 'Thornswood sshd restart';
    B  and the task it registers unregisters itself by that same name;
    C  the Reboot_AC read has a variable of its own, so nothing sets
       $RestartTask to anything but the name;
    D  the check sees the old state: with the table back in $RestartTask, A
       names the table's text.

  Reads files only.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$L = [System.Management.Automation.Language.Parser]

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

$path = Join-Path $repo 'scripts\vps\vps-harden.ps1'
$src = [IO.File]::ReadAllText($path)
$want = 'Thornswood sshd restart'

# What Start-SshdRestart hands the scheduled task commands, for a text of
# vps-harden.ps1.
function Registered([string]$text) {
    $ast = $L::ParseInput($text, [ref]$null, [ref]$null)
    $sets = @($ast.EndBlock.Statements | Where-Object {
        $_ -is [System.Management.Automation.Language.AssignmentStatementAst] -and $_.Left.Extent.Text -eq '$RestartTask' })
    $fn = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Start-SshdRestart' }, $true))
    if (-not $fn.Count) { return $null }
    $log = New-Object System.Collections.Generic.List[string]
    $savedPf = $env:ProgramFiles
    try {
        $env:ProgramFiles = [IO.Path]::GetTempPath()   # a folder every machine has; Join-Path off Windows takes no C:
        $run = {
            param($sets, $fnText, $log)
            function New-ScheduledTaskAction { param($Execute, $Argument) return [pscustomobject]@{ Argument = $Argument } }
            function New-ScheduledTaskPrincipal { param($UserId, $LogonType, $RunLevel) return 'principal' }
            function Register-ScheduledTask { param($TaskName, $Action, $Principal, [switch]$Force) $log.Add('register|' + [string]$TaskName + '|' + $Action.Argument) }
            function Start-ScheduledTask { param($TaskName) $log.Add('start|' + [string]$TaskName) }
            foreach ($s in $sets) { . ([scriptblock]::Create($s)) }
            . ([scriptblock]::Create($fnText))
            Start-SshdRestart
        }
        & $run @($sets | ForEach-Object { $_.Extent.Text }) $fn[0].Extent.Text $log
    } finally { $env:ProgramFiles = $savedPf }
    $reg = @($log | Where-Object { $_ -like 'register|*' })
    $start = @($log | Where-Object { $_ -like 'start|*' })
    return [pscustomobject]@{
        Sets = $sets.Count
        Register = $(if ($reg.Count) { $reg[0].Split('|')[1] } else { '' })
        Argument = $(if ($reg.Count) { $reg[0].Split('|', 3)[2] } else { '' })
        Start = $(if ($start.Count) { $start[0].Split('|')[1] } else { '' })
    }
}

# ---- A, B -------------------------------------------------------------------
$r = Registered $src
Yes ("A  Start-SshdRestart registers '" + $want + "' (it registered '" + $r.Register + "')") ($r.Register -eq $want)
Yes '   and starts that task' ($r.Start -eq $want)
Yes '   and the task unregisters itself by the same name' ($r.Argument.Contains("Unregister-ScheduledTask -TaskName '" + $want + "'"))

# ---- C ----------------------------------------------------------------------
Yes ('C  $RestartTask is set once, to the name (' + $r.Sets + ' assignment(s))') ($r.Sets -eq 1)
Yes '   and the Reboot_AC read has its own variable' ($src -match "\`$UpdateRestartTask = @\{ Path = '\\Microsoft\\Windows\\UpdateOrchestrator\\'; Name = 'Reboot_AC' \}" -and
    $src.Contains('Get-TaskNextRun $UpdateRestartTask.Path $UpdateRestartTask.Name'))

# ---- D ----------------------------------------------------------------------
$old = $src.Replace('$UpdateRestartTask = @{', '$RestartTask = @{')
$o = Registered $old
Yes ("D  with the table back in `$RestartTask, A sees it ('" + $o.Register + "')") ($o.Register -ne $want -and $o.Register -match 'Hashtable')

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
