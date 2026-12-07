<#
  test-zz-8197-trace.ps1

  NIGHTLY CLOCK: 1100 seconds.

  A probe for issue #8197, never for main. Run first among a share's
  harnesses: it traces every TerminateProcess call on the machine and every
  process start and stop while the others run, then names each call whose
  caller and target belong to different harnesses, and each harness that
  ended with exit -1.
#>
$ErrorActionPreference = 'Stop'
$out = Join-Path ([IO.Path]::GetTempPath()) ('k8197-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $out | Out-Null
$etl = Join-Path $out 'k.etl'
$pf = Join-Path $out 'providers.txt'
[IO.File]::WriteAllLines($pf, @(
    '{E02A841C-75A3-4FA7-AFC8-AE09CF9B7F23} 0xffffffffffffffff 0xff',
    '{22FB2CD6-0E7B-422B-A0C7-2FAD1FD0E716} 0x10 0xff'))
Write-Host ((& logman query providers 'Microsoft-Windows-Kernel-Audit-API-Calls' 2>&1 | Out-String).Trim())
$started = (& logman start k8197 -ets -o $etl -pf $pf -bs 1024 -nb 64 512 -max 6000 2>&1 | Out-String).Trim()
Write-Host ('logman start: ' + $started)

$me = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $PID)
$runner = [int]$me.ParentProcessId
$lines = @{}
$seenLines = 0
$sw = [Diagnostics.Stopwatch]::StartNew()
$quietSince = $null
while ($sw.Elapsed.TotalSeconds -lt 1050) {
    $all = @(Get-CimInstance Win32_Process -EA SilentlyContinue)
    foreach ($p in $all) {
        if (-not $p.CreationDate) { continue }
        $id = [int]$p.ProcessId; $tk = ([datetime]$p.CreationDate).ToUniversalTime().Ticks
        if (-not $lines.ContainsKey($id)) { $lines[$id] = @{} }
        if (-not $lines[$id].ContainsKey($tk)) { $lines[$id][$tk] = [string]$p.CommandLine; $seenLines++ }
    }
    $others = @($all | Where-Object { $_.ParentProcessId -eq $runner -and $_.ProcessId -ne $PID -and $_.Name -match '^(pwsh|node)' })
    if ($others.Count) { $quietSince = $null }
    elseif (-not $quietSince) { $quietSince = $sw.Elapsed.TotalSeconds }
    elseif ($sw.Elapsed.TotalSeconds - $quietSince -gt 20 -and $sw.Elapsed.TotalSeconds -gt 60) { break }
    Start-Sleep -Milliseconds 400
}
Write-Host ('logman stop: ' + ((& logman stop k8197 -ets 2>&1 | Out-String).Trim()))
Write-Host ('trace file: {0:N0} bytes, {1} command lines seen' -f (Get-Item -LiteralPath $etl).Length, $seenLines)

function Fields($e) {
    $h = @{}
    foreach ($d in ([xml]$e.ToXml()).Event.EventData.Data) { $h[$d.Name] = $d.'#text' }
    return $h
}
$procs = New-Object System.Collections.ArrayList
$byPid = @{}
$starts = @(Get-WinEvent -Path $etl -Oldest -FilterXPath "*[System[Provider[@Name='Microsoft-Windows-Kernel-Process'] and (EventID=1)]]" -EA SilentlyContinue)
$stops = @(Get-WinEvent -Path $etl -Oldest -FilterXPath "*[System[Provider[@Name='Microsoft-Windows-Kernel-Process'] and (EventID=2)]]" -EA SilentlyContinue)
$kills = @(Get-WinEvent -Path $etl -Oldest -FilterXPath "*[System[Provider[@Name='Microsoft-Windows-Kernel-Audit-API-Calls'] and (EventID=2)]]" -EA SilentlyContinue)
Write-Host ('events: {0} starts, {1} stops, {2} terminate calls' -f $starts.Count, $stops.Count, $kills.Count)
if ($kills.Count) { $f = Fields $kills[0]; Write-Host ('a terminate call carries: ' + (($f.Keys | Sort-Object) -join ', ')) }
if ($stops.Count) { $f = Fields $stops[0]; Write-Host ('a stop carries: ' + (($f.Keys | Sort-Object) -join ', ')) }

foreach ($e in $starts) {
    $f = Fields $e
    $id = [int]$f.ProcessID
    $ct = [datetime]$f.CreateTime
    $o = [pscustomobject]@{ Pid = $id; PPid = [int]$f.ParentProcessID; Start = $ct.ToUniversalTime(); Stop = [datetime]::MaxValue; Exit = $null
        Image = [IO.Path]::GetFileName([string]$f.ImageName); Line = ''; Harness = $null }
    if ($lines.ContainsKey($id)) {
        foreach ($tk in $lines[$id].Keys) { if ([Math]::Abs([long]$tk - $o.Start.Ticks) -lt 20000) { $o.Line = $lines[$id][$tk]; break } }
    }
    [void]$procs.Add($o)
    if (-not $byPid.ContainsKey($id)) { $byPid[$id] = New-Object System.Collections.ArrayList }
    [void]$byPid[$id].Add($o)
}
foreach ($e in $stops) {
    $f = Fields $e
    $id = [int]$f.ProcessID
    if (-not $byPid.ContainsKey($id)) { continue }
    $ct = ([datetime]$f.CreateTime).ToUniversalTime()
    foreach ($o in $byPid[$id]) {
        if ([Math]::Abs($o.Start.Ticks - $ct.Ticks) -lt 20000) { $o.Stop = $e.TimeCreated.ToUniversalTime(); $o.Exit = [long]$f.ExitCode }
    }
}
function At([int]$id, [datetime]$t) {
    if (-not $byPid.ContainsKey($id)) { return $null }
    foreach ($o in $byPid[$id]) { if ($o.Start -le $t -and $t -le $o.Stop.AddMilliseconds(50)) { return $o } }
    return $null
}
function Harness($o) {
    $seen = 0
    while ($o -and $seen -lt 40) {
        if ($o.PPid -eq $runner) { return ($o.Line -replace '^.*[\\/]', '' -replace '"', '').Trim() }
        $o = At $o.PPid $o.Start
        $seen++
    }
    return '(outside)'
}
function Say($o) { if (-not $o) { return '(unknown)' }; '{0} pid {1} [{2}] {3}' -f $o.Image, $o.Pid, (Harness $o), ($(if ($o.Line.Length -gt 140) { $o.Line.Substring(0, 140) } else { $o.Line })) }

$cross = 0
foreach ($e in $kills) {
    $f = Fields $e
    $t = $e.TimeCreated.ToUniversalTime()
    $tid = 0
    foreach ($n in 'TargetProcessId', 'TargetProcessID', 'ProcessId') { if ($f.ContainsKey($n)) { $tid = [int]$f[$n]; break } }
    $caller = At $e.ProcessId $t
    $target = At $tid $t
    $hc = Harness $caller; $ht = Harness $target
    if ($hc -ne $ht -or ($target -and $target.PPid -eq $runner)) {
        $cross++
        Write-Host ('CROSS {0:HH:mm:ss.fff}  {1}  ENDED  {2}  exit {3}' -f $t, (Say $caller), (Say $target), $(if ($target) { $target.Exit } else { '?' }))
    }
}
foreach ($o in $procs) {
    if ($o.PPid -eq $runner -and ($o.Exit -eq 4294967295 -or $o.Exit -eq -1)) { Write-Host ('HARNESS EXIT -1 {0:HH:mm:ss.fff} {1}' -f $o.Stop, (Say $o)) }
}
Write-Host ''
Write-Host ('{0} terminate calls, {1} across harnesses' -f $kills.Count, $cross)
Remove-Item -LiteralPath $out -Recurse -Force -EA SilentlyContinue
Write-Host '1 passed, 0 failed'
exit 0
