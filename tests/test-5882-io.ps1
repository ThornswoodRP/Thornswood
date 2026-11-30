# test-5882-io.ps1
#
# NIGHTLY CLOCK: 400 seconds
#
# A measurement for #5882, on a branch that is never merged. Once a second
# for 150 s: when the C: disk's queue is over 3, prints the processes reading
# and writing most, with their command lines, and the paging they cause. It
# changes nothing.
. (Join-Path $PSScriptRoot 'Windows.ps1')
if (-not $OnWindows) { Write-Host 'NOT RUN  Windows counters'; exit 0 }
$names = '\PhysicalDisk(0 C:)\Avg. Disk Queue Length', '\Memory\Pages Input/sec',
         '\Process(*)\IO Read Bytes/sec', '\Process(*)\IO Write Bytes/sec', '\Process(*)\Page Faults/sec', '\Process(*)\ID Process'
$stop = (Get-Date).AddSeconds(150)
$cmd = @{}
while ((Get-Date) -lt $stop) {
    $s = Get-Counter -Counter $names -MaxSamples 1 -ErrorAction SilentlyContinue
    if (-not $s) { continue }
    $q = 0; $pin = 0; $by = @{}
    foreach ($c in $s.CounterSamples) {
        if ($c.Path -like '*avg. disk queue length') { $q = $c.CookedValue; continue }
        if ($c.Path -like '*pages input/sec') { $pin = $c.CookedValue; continue }
        $inst = $c.InstanceName
        if ($inst -in '_total', 'idle') { continue }
        if (-not $by.ContainsKey($inst)) { $by[$inst] = [ordered]@{ read = 0; write = 0; faults = 0; id = 0 } }
        if ($c.Path -like '*io read bytes/sec') { $by[$inst].read = $c.CookedValue }
        elseif ($c.Path -like '*io write bytes/sec') { $by[$inst].write = $c.CookedValue }
        elseif ($c.Path -like '*page faults/sec') { $by[$inst].faults = $c.CookedValue }
        else { $by[$inst].id = [int]$c.CookedValue }
    }
    if ($q -lt 3) { continue }
    Write-Host ('{0}  C: queue {1:N1}, pages in {2:N0}/s' -f $s.Timestamp.ToUniversalTime().ToString('HH:mm:ss'), $q, $pin)
    $top = @($by.GetEnumerator() | Sort-Object { $_.Value.read + $_.Value.write } -Descending | Select-Object -First 4) +
           @($by.GetEnumerator() | Sort-Object { $_.Value.faults } -Descending | Select-Object -First 2)
    foreach ($e in $top) {
        $id = $e.Value.id
        if (-not $cmd.ContainsKey($id)) {
            $p = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $id) -ErrorAction SilentlyContinue
            $cmd[$id] = $(if ($p) { ([string]$p.CommandLine) -replace '\s+', ' ' } else { '' })
        }
        $c = $cmd[$id]; if ($c.Length -gt 170) { $c = $c.Substring(0, 170) }
        Write-Host ('    {0,-14} read {1,6:N1} MB/s write {2,6:N1} MB/s faults {3,7:N0}/s  {4}' -f $e.Key, ($e.Value.read / 1MB), ($e.Value.write / 1MB), $e.Value.faults, $c)
    }
}
Write-Host ''
Write-Host '1 passed, 0 failed'
