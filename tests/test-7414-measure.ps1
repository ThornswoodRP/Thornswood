# test-7414-measure.ps1
#
# NIGHTLY CLOCK: 1500 seconds
#
# A measurement for #7414, on a branch that is never merged. Several
# harnesses register a scratch scheduled task, unregister it with
# -ErrorAction SilentlyContinue, and now and then find it still there. The
# first run of this found Unregister-ScheduledTask saying "The system cannot
# find the file specified" with the task still there, only while other tasks
# in the same folder came and went. This runs the same churn in four ways, to
# tell which part matters:
#   alone   one worker, root folder, Unregister-ScheduledTask
#   root    12 workers, root folder, Unregister-ScheduledTask
#   folders 12 workers, each in its own folder, Unregister-ScheduledTask -TaskPath
#   com     12 workers, root folder, deleted by name through Schedule.Service
. (Join-Path $PSScriptRoot 'Windows.ps1')
if (-not $OnWindows) { Write-Host 'NOT RUN  scheduled tasks are Windows only'; exit 0 }

$worker = {
    param([int]$w, [int]$rounds, [string]$mode)
    $out = New-Object System.Collections.Generic.List[string]
    $path = $(if ($mode -eq 'folders') { '\TW-7414-' + $w + '\' } else { '\' })
    $svc = $null
    if ($mode -eq 'com') { $svc = New-Object -ComObject Schedule.Service; $svc.Connect() }
    for ($r = 0; $r -lt $rounds; $r++) {
        $name = 'TW-7414-{0}-{1}-{2}' -f $mode, $w, $r
        try {
            $a = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c exit 0'
            $t = New-ScheduledTaskTrigger -AtStartup
            $p = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
            Register-ScheduledTask -TaskName $name -TaskPath $path -Action $a -Trigger $t -Principal $p -ErrorAction Stop | Out-Null
        } catch { $out.Add(('SETUP {0}: {1}' -f $name, $_.Exception.Message.Trim())); continue }
        $said = ''
        try {
            if ($mode -eq 'com') { $svc.GetFolder($path).DeleteTask($name, 0) }
            elseif ($mode -eq 'folders') { Unregister-ScheduledTask -TaskName $name -TaskPath $path -Confirm:$false -ErrorAction Stop }
            else { Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction Stop }
        } catch { $said = $_.Exception.Message.Trim() }
        $file = Test-Path -LiteralPath (Join-Path $env:SystemRoot ('System32\Tasks' + $path + $name))
        if ($mode -eq 'com') {
            $seen = $true
            try { $null = $svc.GetFolder($path).GetTask($name) } catch { if ($_.Exception.HResult -eq -2147024894) { $seen = $false } else { $out.Add('GETTASK ' + $_.Exception.Message.Trim()) } }
        } else { $seen = [bool](Get-ScheduledTask -TaskName $name -TaskPath $path -ErrorAction SilentlyContinue) }
        if ($file -or $said) {
            $out.Add(('STAYED {0} file {1} Get-ScheduledTask {2}; said: {3}' -f $name, $file, $seen, $(if ($said) { $said } else { 'nothing' })))
            & schtasks.exe /delete /tn ($path + $name) /f 2>&1 | Out-Null
        } else {
            if ($seen) { $out.Add(('GHOST {0}: gone from disk, Get-ScheduledTask still finds it' -f $name)) }
            $out.Add('GONE ' + $name)
        }
    }
    if ($mode -eq 'folders') { try { (New-Object -ComObject Schedule.Service | ForEach-Object { $_.Connect(); $_ }).GetFolder('\').DeleteFolder($path.Trim('\'), 0) } catch { } }
    return $out
}

# A second kind of miss: Get-ScheduledTask for a task that is there, while
# other tasks in the folder come and go.
$looker = {
    param([string]$name, [int]$times, [string]$mode)
    $miss = 0; $errs = @{}
    $svc = New-Object -ComObject Schedule.Service; $svc.Connect()
    for ($i = 0; $i -lt $times; $i++) {
        try {
            if ($mode -eq 'com') { $null = $svc.GetFolder('\').GetTask($name) }
            elseif (-not (Get-ScheduledTask -TaskName $name -ErrorAction Stop)) { $miss++ }
        }
        catch { $miss++; $m = $_.Exception.Message.Trim(); $errs[$m] = 1 + [int]$errs[$m] }
    }
    return ('LOOK {0} misses of {1}; said: {2}' -f $miss, $times, (@($errs.Keys | ForEach-Object { $_ + ' x' + $errs[$_] }) -join ' | '))
}

$bad = 0
foreach ($mode in 'root', 'com') {
    $workers = $(if ($mode -eq 'alone') { 1 } else { 12 })
    $rounds = $(if ($mode -eq 'alone') { 100 } else { 20 })
    $steady = 'TW-7414-steady-' + $mode
    Register-ScheduledTask -TaskName $steady -Action (New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c exit 0') -Principal (New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount) -Force | Out-Null
    $jobs = @(for ($w = 0; $w -lt $workers; $w++) { Start-ThreadJob -ScriptBlock $worker -ArgumentList $w, $rounds, $mode -ThrottleLimit 16 })
    $look = Start-ThreadJob -ScriptBlock $looker -ArgumentList $steady, 300, $mode -ThrottleLimit 16
    $lines = @($jobs | Wait-Job | Receive-Job)
    $lookSaid = $look | Wait-Job | Receive-Job
    $jobs + $look | Remove-Job -Force
    & schtasks.exe /delete /tn $steady /f 2>&1 | Out-Null
    $stayed = @($lines | Where-Object { $_ -like 'STAYED *' })
    $ghost = @($lines | Where-Object { $_ -like 'GHOST *' })
    $setup = @($lines | Where-Object { $_ -like 'SETUP *' })
    $gone = @($lines | Where-Object { $_ -like 'GONE *' })
    Write-Host ''
    Write-Host ('== {0}: {1} workers, {2} gone, {3} stayed, {4} gone but still listed, {5} not registered' -f $mode, $workers, $gone.Count, $stayed.Count, $ghost.Count, $setup.Count)
    Write-Host ('   ' + $lookSaid)
    foreach ($l in @($stayed + $setup | Select-Object -First 4)) { Write-Host ('   ' + $l) }
    if ($mode -ne 'root') { $bad += $stayed.Count }
}
Write-Host ''
Write-Host ('{0} passed, {1} failed' -f $(if ($bad) { 0 } else { 1 }), $(if ($bad) { 1 } else { 0 }))
exit $(if ($bad) { 1 } else { 0 })
