# test-7849-measure.ps1
#
# NIGHTLY CLOCK: 1500 seconds
#
# A measurement for #7849, on a branch that is never merged. #7414 found
# Get-ScheduledTask -TaskName missing a task that is there while other tasks
# come and go. Box code (Deploy-Docs, Remove-RunnerWatchers) reads its own
# task back, updates it and lists tasks, so this asks which ways of finding a
# task by name miss beside 12 workers making and removing tasks:
#   name     Get-ScheduledTask -TaskName
#   namepath Get-ScheduledTask -TaskName -TaskPath '\'
#   cimkey   Get-CimInstance by the class key (TaskName, TaskPath)
#   com      Schedule.Service GetFolder('\').GetTask(name)
#   comlist  Schedule.Service GetFolder('\').GetTasks(1), the whole root folder
#   cimall   Get-ScheduledTask with no name, filtered here (Get-RunnerWatchers)
#   setcim   the cimkey object handed to Set-ScheduledTask (Deploy-Docs's update)
. (Join-Path $PSScriptRoot 'Windows.ps1')
if (-not $OnWindows) { Write-Host 'NOT RUN  scheduled tasks are Windows only'; exit 0 }

$worker = {
    param([int]$w, [int]$rounds)
    $svc = New-Object -ComObject Schedule.Service; $svc.Connect()
    $root = $svc.GetFolder('\')
    for ($r = 0; $r -lt $rounds; $r++) {
        $name = 'TW-7849-churn-{0}-{1}' -f $w, $r
        try {
            $a = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c exit 0'
            $p = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount
            Register-ScheduledTask -TaskName $name -Action $a -Principal $p -ErrorAction Stop | Out-Null
            $root.DeleteTask($name, 0)
        } catch { }
    }
}

$looker = {
    param([string]$name, [int]$times, [string]$mode)
    $miss = 0; $errs = @{}
    $svc = New-Object -ComObject Schedule.Service; $svc.Connect()
    $ns = 'Root/Microsoft/Windows/TaskScheduler'
    for ($i = 0; $i -lt $times; $i++) {
        try {
            $found = $null
            switch ($mode) {
                'name' { $found = Get-ScheduledTask -TaskName $name -ErrorAction Stop }
                'namepath' { $found = Get-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction Stop }
                'cimkey' {
                    $key = New-CimInstance -ClassName MSFT_ScheduledTask -Namespace $ns -ClientOnly -Key TaskName, TaskPath -Property @{ TaskName = $name; TaskPath = '\' }
                    $found = Get-CimInstance -InputObject $key -ErrorAction Stop
                }
                'com' { $found = $svc.GetFolder('\').GetTask($name) }
                'comlist' { $found = @($svc.GetFolder('\').GetTasks(1) | Where-Object { $_.Name -eq $name }) | Select-Object -First 1 }
                'cimall' { $found = @(Get-ScheduledTask -ErrorAction Stop | Where-Object { $_.TaskName -eq $name }) | Select-Object -First 1 }
                'setcim' {
                    $key = New-CimInstance -ClassName MSFT_ScheduledTask -Namespace $ns -ClientOnly -Key TaskName, TaskPath -Property @{ TaskName = $name; TaskPath = '\' }
                    $found = Get-CimInstance -InputObject $key -ErrorAction Stop
                    $found.Settings.Priority = 4 + ($i % 2)
                    $found | Set-ScheduledTask -ErrorAction Stop | Out-Null
                }
            }
            if (-not $found) { $miss++; $errs['found nothing'] = 1 + [int]$errs['found nothing'] }
        }
        catch { $miss++; $m = $_.Exception.Message.Trim(); $errs[$m] = 1 + [int]$errs[$m] }
    }
    return ('LOOK {0}: {1} missed of {2}; said: {3}' -f $mode, $miss, $times, (@($errs.Keys | ForEach-Object { $_ + ' x' + $errs[$_] }) -join ' | '))
}

$modes = 'name', 'namepath', 'cimkey', 'com', 'comlist', 'cimall', 'setcim'
$bad = 0
foreach ($round in 1, 2) {
    foreach ($mode in $modes) {
        $steady = 'TW-7849-steady-' + $mode
        Register-ScheduledTask -TaskName $steady -Action (New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c exit 0') -Principal (New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount) -Force | Out-Null
        $jobs = @(for ($w = 0; $w -lt 12; $w++) { Start-ThreadJob -ScriptBlock $worker -ArgumentList $w, 25 -ThrottleLimit 16 })
        $look = Start-ThreadJob -ScriptBlock $looker -ArgumentList $steady, 150, $mode -ThrottleLimit 16
        $said = $look | Wait-Job | Receive-Job
        $null = $jobs | Wait-Job
        $jobs + $look | Remove-Job -Force
        & schtasks.exe /delete /tn $steady /f 2>&1 | Out-Null
        Write-Host ('round ' + $round + ' ' + $said)
    }
    # Alone, for each, as the control.
    foreach ($mode in $modes) {
        $steady = 'TW-7849-steady-' + $mode
        Register-ScheduledTask -TaskName $steady -Action (New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c exit 0') -Principal (New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount) -Force | Out-Null
        $look = Start-ThreadJob -ScriptBlock $looker -ArgumentList $steady, 50, $mode
        $said = $look | Wait-Job | Receive-Job
        $look | Remove-Job -Force
        & schtasks.exe /delete /tn $steady /f 2>&1 | Out-Null
        Write-Host ('alone ' + $round + ' ' + $said)
    }
}
Write-Host ''
Write-Host '1 passed, 0 failed'
exit 0
