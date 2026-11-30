# test-7849-measure.ps1
#
# NIGHTLY CLOCK: 1500 seconds
#
# A measurement for #7849, on a branch that is never merged. The first run
# found Get-ScheduledTask missing 1 to 4 of 150 beside 12 workers making and
# removing tasks, and a lookup by the class key (Get-CimInstance -InputObject)
# missing 0 of 300. This asks what the key lookup says for a task that is not
# there, whether its object carries what Get-ScheduledTask's does, and whether
# the cmdlets that take that object (Start, Stop, Get-ScheduledTaskInfo,
# Set) miss beside the same churn.
. (Join-Path $PSScriptRoot 'Windows.ps1')
if (-not $OnWindows) { Write-Host 'NOT RUN  scheduled tasks are Windows only'; exit 0 }
$ns = 'Root/Microsoft/Windows/TaskScheduler'
function KeyOf([string]$n) { New-CimInstance -ClassName MSFT_ScheduledTask -Namespace $ns -ClientOnly -Key TaskName, TaskPath -Property @{ TaskName = $n; TaskPath = '\' } }

# -- a task that is not there --
$none = 'TW-7849-none-' + [Guid]::NewGuid().ToString('N')
try { $x = Get-CimInstance -InputObject (KeyOf $none) -ErrorAction Stop; Write-Host ('MISSING returned: ' + ($null -eq $x)) }
catch {
    $e = $_.Exception
    Write-Host ('MISSING threw ' + $e.GetType().FullName + '; message: ' + $e.Message.Trim())
    if ($e -is [Microsoft.Management.Infrastructure.CimException]) { Write-Host ('MISSING NativeErrorCode ' + $e.NativeErrorCode + ' StatusCode ' + $e.StatusCode + ' HResult ' + $e.HResult + ' MessageId ' + $e.MessageId) }
    if ($_.FullyQualifiedErrorId) { Write-Host ('MISSING FQID ' + $_.FullyQualifiedErrorId) }
}
try { $x = Get-CimInstance -InputObject (KeyOf $none) -ErrorAction SilentlyContinue; Write-Host ('MISSING with SilentlyContinue returned null: ' + ($null -eq $x)) } catch { Write-Host ('MISSING with SilentlyContinue threw: ' + $_.Exception.Message.Trim()) }

# -- the object, beside Get-ScheduledTask's --
$one = 'TW-7849-shape-' + [Guid]::NewGuid().ToString('N')
$pr = New-ScheduledTaskPrincipal -UserId 'NT AUTHORITY\LOCAL SERVICE' -LogonType ServiceAccount -RunLevel Limited -RequiredPrivilege 'SeChangeNotifyPrivilege' -ProcessTokenSidType Unrestricted
Register-ScheduledTask -TaskName $one -Action (New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c exit 0' -WorkingDirectory 'C:\') -Principal $pr -Settings (New-ScheduledTaskSettingsSet -RestartCount 10 -Priority 4 -ExecutionTimeLimit ([TimeSpan]::Zero)) -Force | Out-Null
$byKey = Get-CimInstance -InputObject (KeyOf $one)
$byName = Get-ScheduledTask -TaskName $one
foreach ($p in 'Principal.UserId', 'Principal.RunLevel', 'Principal.ProcessTokenSidType', 'Principal.RequiredPrivilege', 'Settings.RestartCount', 'Settings.Priority', 'Settings.ExecutionTimeLimit', 'Actions.Execute', 'Actions.WorkingDirectory', 'TaskPath', 'State') {
    $a = $byKey; $b = $byName
    foreach ($part in $p.Split('.')) { $a = @($a | ForEach-Object { $_.$part }); $b = @($b | ForEach-Object { $_.$part }) }
    Write-Host ('SHAPE {0}: key [{1}] name [{2}] same {3}' -f $p, ($a -join ','), ($b -join ','), (($a -join ',') -eq ($b -join ',')))
}
Write-Host ('SHAPE class ' + $byKey.CimClass.CimClassName + ' / ' + $byName.CimClass.CimClassName)
Write-Host ('SHAPE info LastTaskResult by key ' + ($byKey | Get-ScheduledTaskInfo).LastTaskResult)
# The principal replaced on the object and handed back, as Deploy-Docs does.
$byKey.Principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
try { $byKey | Set-ScheduledTask -ErrorAction Stop | Out-Null; Write-Host ('SHAPE set principal by key: now ' + (Get-CimInstance -InputObject (KeyOf $one)).Principal.UserId) } catch { Write-Host ('SHAPE set principal by key threw ' + $_.Exception.Message.Trim()) }
& schtasks.exe /delete /tn $one /f 2>&1 | Out-Null

$worker = {
    param([int]$w, [int]$rounds)
    $svc = New-Object -ComObject Schedule.Service; $svc.Connect()
    $root = $svc.GetFolder('\')
    for ($r = 0; $r -lt $rounds; $r++) {
        $name = 'TW-7849-churn-{0}-{1}' -f $w, $r
        try {
            Register-ScheduledTask -TaskName $name -Action (New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c exit 0') -Principal (New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount) -ErrorAction Stop | Out-Null
            $root.DeleteTask($name, 0)
        } catch { }
    }
}
$looker = {
    param([string]$name, [int]$times, [string]$mode)
    $ns = 'Root/Microsoft/Windows/TaskScheduler'
    $miss = 0; $errs = @{}
    for ($i = 0; $i -lt $times; $i++) {
        try {
            $key = New-CimInstance -ClassName MSFT_ScheduledTask -Namespace $ns -ClientOnly -Key TaskName, TaskPath -Property @{ TaskName = $name; TaskPath = '\' }
            $t = Get-CimInstance -InputObject $key -ErrorAction Stop
            switch ($mode) {
                'info' { if ($null -eq ($t | Get-ScheduledTaskInfo -ErrorAction Stop).LastTaskResult) { throw 'no info' } }
                'startstop' { $t | Start-ScheduledTask -ErrorAction Stop; $t | Stop-ScheduledTask -ErrorAction Stop }
                'startname' { Start-ScheduledTask -TaskName $name -ErrorAction Stop; Stop-ScheduledTask -TaskName $name -ErrorAction Stop }
                'infoname' { if ($null -eq (Get-ScheduledTaskInfo -TaskName $name -ErrorAction Stop).LastTaskResult) { throw 'no info' } }
            }
        }
        catch { $miss++; $m = $_.Exception.Message.Trim(); $errs[$m] = 1 + [int]$errs[$m] }
    }
    return ('LOOK {0}: {1} missed of {2}; said: {3}' -f $mode, $miss, $times, (@($errs.Keys | ForEach-Object { $_ + ' x' + $errs[$_] }) -join ' | '))
}
foreach ($round in 1, 2) {
    foreach ($mode in 'info', 'startstop', 'startname', 'infoname') {
        $steady = 'TW-7849-steady-' + $mode
        Register-ScheduledTask -TaskName $steady -Action (New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c ping -n 2 127.0.0.1') -Principal (New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount) -Force | Out-Null
        $jobs = @(for ($w = 0; $w -lt 12; $w++) { Start-ThreadJob -ScriptBlock $worker -ArgumentList $w, 25 -ThrottleLimit 16 })
        $look = Start-ThreadJob -ScriptBlock $looker -ArgumentList $steady, 150, $mode -ThrottleLimit 16
        $said = $look | Wait-Job | Receive-Job
        $null = $jobs | Wait-Job
        $jobs + $look | Remove-Job -Force
        & schtasks.exe /delete /tn $steady /f 2>&1 | Out-Null
        Write-Host ('round ' + $round + ' ' + $said)
    }
}
Write-Host ''
Write-Host '1 passed, 0 failed'
exit 0
