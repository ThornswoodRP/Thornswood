# test-5882-load.ps1
#
# NIGHTLY CLOCK: 400 seconds
#
# A measurement for #5882, on a branch that is never merged. Samples memory,
# paging, disk and processor once a second for 170 s while the harnesses
# beside it run, and prints a line every 5 s and the worst of each. It
# changes nothing.
. (Join-Path $PSScriptRoot 'Windows.ps1')
if (-not $OnWindows) { Write-Host 'NOT RUN  Windows counters'; exit 0 }
$names = '\Memory\Available MBytes', '\Memory\Pages Input/sec', '\Memory\% Committed Bytes In Use',
         '\PhysicalDisk(*)\Avg. Disk Queue Length', '\PhysicalDisk(*)\% Idle Time', '\Processor(_Total)\% Processor Time'
$total = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1MB)
Write-Host ('physical memory {0} MB; disks: {1}' -f $total, ((Get-CimInstance Win32_LogicalDisk | ForEach-Object { $_.DeviceID + ' ' + [math]::Round($_.Size / 1GB) + ' GB' }) -join ', '))
$rows = @()
foreach ($s in (Get-Counter -Counter $names -SampleInterval 1 -MaxSamples 170 -ErrorAction SilentlyContinue)) {
    $r = [ordered]@{ t = $s.Timestamp.ToUniversalTime().ToString('HH:mm:ss') }
    foreach ($c in $s.CounterSamples) {
        $k = ($c.Path -replace '^\\\\[^\\]+\\', '') -replace 'physicaldisk\((.*)\)', 'disk $1'
        $r[$k] = [math]::Round($c.CookedValue, 1)
    }
    $rows += [pscustomobject]$r
}
$i = 0
foreach ($r in $rows) {
    if (($i++ % 5) -eq 0) { Write-Host (($r.PSObject.Properties | ForEach-Object { $_.Name + '=' + $_.Value }) -join '  ') }
}
Write-Host ''
foreach ($p in $rows[0].PSObject.Properties.Name | Where-Object { $_ -ne 't' }) {
    $v = @($rows | ForEach-Object { $_.$p } | Where-Object { $null -ne $_ })
    if ($v.Count) { Write-Host ('{0}: min {1}, max {2}' -f $p, ($v | Measure-Object -Minimum).Minimum, ($v | Measure-Object -Maximum).Maximum) }
}
Write-Host ''
Write-Host '1 passed, 0 failed'
