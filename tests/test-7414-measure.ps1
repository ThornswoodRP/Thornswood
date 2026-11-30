# test-7414-measure.ps1
#
# A measurement for #7414, on a branch that is never merged. Several
# harnesses register a scratch scheduled task, unregister it with
# -ErrorAction SilentlyContinue, and now and then find it still there. This
# does the same many times at once, the way a busy gate share does, and keeps
# what Windows said when the task stayed: the error from Unregister, what
# Get-ScheduledTask and schtasks see after it, at once and a little later,
# and the Task Scheduler's own log lines for that task.
. (Join-Path $PSScriptRoot 'Windows.ps1')
if (-not $OnWindows) { Write-Host 'NOT RUN  scheduled tasks are Windows only'; exit 0 }

$workers = 12
$rounds = 40
& wevtutil sl Microsoft-Windows-TaskScheduler/Operational /e:true 2>&1 | Out-Null
$since = Get-Date

$worker = {
    param([int]$w, [int]$rounds)
    $out = New-Object System.Collections.Generic.List[string]
    for ($r = 0; $r -lt $rounds; $r++) {
        $name = 'TW-7414-{0}-{1}-{2}' -f $PID, $w, $r
        $started = ($r % 2) -eq 1
        $step = 'register'
        try {
            $a = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c ping -n 30 127.0.0.1 >nul'
            $t = New-ScheduledTaskTrigger -AtStartup
            $s = New-ScheduledTaskSettingsSet -RestartCount 10 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero)
            $p = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
            Register-ScheduledTask -TaskName $name -Action $a -Trigger $t -Settings $s -Principal $p -ErrorAction Stop | Out-Null
            $step = 'update'
            $cut = New-ScheduledTaskPrincipal -UserId 'NT AUTHORITY\LOCAL SERVICE' -LogonType ServiceAccount -RunLevel Limited -RequiredPrivilege 'SeChangeNotifyPrivilege' -ProcessTokenSidType Unrestricted
            Set-ScheduledTask -TaskName $name -Principal $cut -ErrorAction Stop | Out-Null
            Set-ScheduledTask -TaskName $name -Principal $p -ErrorAction Stop | Out-Null
            Set-ScheduledTask -TaskName $name -Principal $cut -Action $a -ErrorAction Stop | Out-Null
            if ($started) { $step = 'start'; Start-ScheduledTask -TaskName $name -ErrorAction Stop }
        } catch {
            $out.Add(('SETUP {0} {1}: {2} [{3}] HResult 0x{4:X8}' -f $name, $step, $_.Exception.Message.Trim(), $_.Exception.GetType().FullName, $_.Exception.HResult))
        }
        $stopSaid = ''
        if ($started) {
            try { Stop-ScheduledTask -TaskName $name -ErrorAction Stop }
            catch { $stopSaid = ('{0} [{1}] HResult 0x{2:X8}' -f $_.Exception.Message.Trim(), $_.Exception.GetType().FullName, $_.Exception.HResult) }
        }
        $said = ''
        $at = Get-Date
        try { Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction Stop }
        catch {
            $e = $_.Exception
            $native = ''
            if ($e.PSObject.Properties['ErrorData'] -and $e.ErrorData) { $native = ' native ' + [string]$e.ErrorData.CimInstanceProperties['error_Code'].Value + ' ' + [string]$e.ErrorData.CimInstanceProperties['Message'].Value }
            $said = ('{0} [{1}] HResult 0x{2:X8} StatusCode {3}{4}' -f $e.Message.Trim(), $e.GetType().FullName, $e.HResult, $(if ($e.PSObject.Properties['StatusCode']) { $e.StatusCode } else { '' }), $native)
        }
        $took = [int]((Get-Date) - $at).TotalMilliseconds
        $now = [bool](Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue)
        if ($said -or $now) {
            $sch = (& schtasks.exe /query /tn $name 2>&1 | Out-String).Trim() -replace '\s+', ' '
            $file = Test-Path -LiteralPath (Join-Path $env:SystemRoot ('System32\Tasks\' + $name))
            $later = @()
            foreach ($ms in 250, 1000, 5000) {
                Start-Sleep -Milliseconds $ms
                $later += ('{0}ms {1}' -f $ms, [bool](Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue))
            }
            $out.Add(('STAYED {0} started={1} unregister took {2} ms; Unregister said: {3}; Stop said: {4}; Get-ScheduledTask at once: {5}; schtasks: {6}; task file there: {7}; later: {8}' -f
                $name, $started, $took, $(if ($said) { $said } else { 'nothing' }), $(if ($stopSaid) { $stopSaid } else { 'nothing' }), $now, $sch, $file, ($later -join ', ')))
            Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
            & schtasks.exe /delete /tn $name /f 2>&1 | Out-Null
        } else {
            $out.Add(('GONE {0} started={1} unregister took {2} ms' -f $name, $started, $took))
        }
    }
    return $out
}

$jobs = @(for ($w = 0; $w -lt $workers; $w++) { Start-ThreadJob -ScriptBlock $worker -ArgumentList $w, $rounds -ThrottleLimit $workers })
$lines = @($jobs | Wait-Job | Receive-Job)
$jobs | Remove-Job -Force

$stayed = @($lines | Where-Object { $_ -like 'STAYED *' })
$setup = @($lines | Where-Object { $_ -like 'SETUP *' })
$gone = @($lines | Where-Object { $_ -like 'GONE *' })
foreach ($l in $setup) { Write-Host $l }
foreach ($l in $stayed) { Write-Host ('FAIL  ' + $l) }
$times = @($gone | ForEach-Object { [int]([regex]::Match($_, 'took (\d+) ms').Groups[1].Value) } | Sort-Object)
if ($times.Count) { Write-Host ('unregister times when the task went: median {0} ms, slowest {1} ms' -f $times[[int]($times.Count / 2)], $times[-1]) }
Write-Host ('{0} tasks: {1} gone, {2} stayed, {3} setup errors' -f $lines.Count, $gone.Count, $stayed.Count, $setup.Count)

if ($stayed.Count) {
    $names = @($stayed | ForEach-Object { ($_ -split ' ')[1] })
    $ev = @(Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-TaskScheduler/Operational'; StartTime = $since } -ErrorAction SilentlyContinue)
    foreach ($n in $names) {
        Write-Host ('events for ' + $n + ':')
        foreach ($x in @($ev | Where-Object { $_.Message -match [regex]::Escape($n) } | Sort-Object TimeCreated)) {
            Write-Host ('  {0:HH:mm:ss.fff} {1} {2}' -f $x.TimeCreated, $x.Id, ($x.Message -replace '\s+', ' '))
        }
    }
}
Write-Host ('{0} passed, {1} failed' -f ($gone.Count), ($stayed.Count))
exit $(if ($stayed.Count) { 1 } else { 0 })
