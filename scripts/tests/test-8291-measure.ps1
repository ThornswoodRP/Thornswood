<#
  test-8291-measure.ps1 (a measurement, not for merging)
  Starts and stops one scratch task 100 times each with Start-ScheduledTask and
  Stop-ScheduledTask -EA Stop, and 100 times each through Schedule.Service by
  name, while 8 workers make and remove tasks beside it. Prints MEASURE lines.
#>
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path (Join-Path $Repo 'tests') 'Windows.ps1')
. (Join-Path (Join-Path $Repo 'tests') 'ScratchTask.ps1')
if (-not $OnWindows) { 'SKIP  needs Windows'; '0 passed, 0 failed'; exit 0 }
Import-Module ScheduledTasks
$tag = [guid]::NewGuid().ToString('N').Substring(0, 8)
$Task = 'Thornswood 8291 measure ' + $tag
$cmdExe = Get-WindowsPath 'System32\cmd.exe'
$me = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$a = New-ScheduledTaskAction -Execute $cmdExe -Argument '/c exit 0'
$p = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive
Register-ScheduledTask -TaskName $Task -Action $a -Principal $p -Settings (New-ScheduledTaskSettingsSet -MultipleInstances Parallel) | Out-Null
$helper = Join-Path (Join-Path $Repo 'tests') 'ScratchTask.ps1'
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
  param([string]$task, [string]$how, [int]$times)
  Import-Module ScheduledTasks
  $bad = 0; $first = ''
  for ($i = 0; $i -lt $times; $i++) {
    try {
      if ($how -eq 'get') {
        if (-not (Get-ScheduledTask -TaskName $task -ErrorAction Stop)) { throw 'found nothing' }
      } elseif ($how -eq 'cmdlet') {
        Start-ScheduledTask -TaskName $task -ErrorAction Stop
        Stop-ScheduledTask -TaskName $task -ErrorAction Stop
      } else {
        $s = New-Object -ComObject Schedule.Service; $s.Connect()
        $t = $s.GetFolder('\').GetTask($task)
        $null = $t.Run($null)
        $t.Stop(0)
      }
    } catch { $bad++; if (-not $first) { $first = $_.Exception.Message.Trim() } }
  }
  'BAD ' + $bad + ' ' + $first
}
$made = @()
try {
  foreach ($how in 'get', 'cmdlet', 'service', 'cmdlet') {
    $churn = 'Thornswood 8291 churn ' + $how + ' ' + [guid]::NewGuid().ToString('N').Substring(0, 6)
    $jobs = @(for ($w = 0; $w -lt 8; $w++) { Start-ThreadJob -ScriptBlock $worker -ArgumentList $helper, $churn, $cmdExe, $w, 12 -ThrottleLimit 9 })
    $lookJob = Start-ThreadJob -ScriptBlock $looker -ArgumentList $Task, $how, 100 -ThrottleLimit 9
    $m = @($jobs | Wait-Job | Receive-Job | ForEach-Object { "$_" } | Where-Object { $_ -like 'MADE *' } | ForEach-Object { $_.Substring(5) })
    $made += $m
    $r = [string]($lookJob | Wait-Job | Receive-Job)
    $jobs + $lookJob | Remove-Job -Force
    'MEASURE ' + $how + ': 100 tries, ' + $r + ' (beside ' + $m.Count + ' tasks made and removed)'
  }
} finally { Remove-ScratchTask (@($Task) + $made) }
'1 passed, 0 failed'
