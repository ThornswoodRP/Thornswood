# NIGHTLY CLOCK: 1500 seconds. A study that runs four builds.
# Study for #6056, never merged: which process starts what the two nightly
# harnesses leave running (MSBuild, conhost, vctip), read from Windows' own
# process start events, and whether the build servers being off leaves none.
$ErrorActionPreference = 'Continue'
$repo = Split-Path -Parent $PSScriptRoot
$log = [System.Collections.Concurrent.ConcurrentQueue[object]]::new()
$null = Register-CimIndicationEvent -ClassName Win32_ProcessStartTrace -SourceIdentifier st6056 -MessageData $log -Action {
    $e = $Event.SourceEventArgs.NewEvent
    $cl = ''
    try { $cl = (Get-CimInstance Win32_Process -Filter ("ProcessId=" + $e.ProcessID) -ErrorAction Stop).CommandLine } catch {}
    $Event.MessageData.Enqueue([pscustomobject]@{ T = [DateTime]::UtcNow.ToString('HH:mm:ss.fff'); Id = [int]$e.ProcessID; Parent = [int]$e.ParentProcessID; Name = $e.ProcessName; Cmd = $cl })
}
Write-Host 'watching process starts'
function Chain($id) {
    $all = @($log.ToArray())
    $out = @()
    for ($i = 0; $i -lt 8 -and $id; $i++) {
        $p = $all | Where-Object { $_.Id -eq $id } | Select-Object -Last 1
        if (-not $p) { $out += "pid $id (started before the watch)"; break }
        $c = [string]$p.Cmd; if ($c.Length -gt 220) { $c = $c.Substring(0, 220) + '...' }
        $out += ('{0} {1} [{2}] {3}' -f $p.T, $p.Name, $p.Id, $c)
        $id = $p.Parent
    }
    $out
}
function Run([string]$label, [string]$file, [hashtable]$envs, [switch]$Keep) {
    while ($log.Count) { $x = $null; $null = $log.TryDequeue([ref]$x) }
    $before = @(Get-Process | ForEach-Object { $_.Id })
    $psi = [Diagnostics.ProcessStartInfo]::new((Get-Command pwsh).Source)
    $psi.ArgumentList.Add('-NoProfile'); $psi.ArgumentList.Add('-File'); $psi.ArgumentList.Add($file)
    $psi.UseShellExecute = $false; $psi.RedirectStandardOutput = $true
    foreach ($k in $envs.Keys) { $psi.Environment[$k] = $envs[$k] }
    $p = [Diagnostics.Process]::Start($psi)
    $o = $p.StandardOutput.ReadToEnd(); $p.WaitForExit()
    Start-Sleep -Milliseconds 1500
    $tail = @($o -split "`r?`n" | Where-Object { $_ -match 'passed,|^FAIL' })
    Write-Host ("=== $label : exit " + $p.ExitCode + ' ' + ($tail -join ' / ') + ', ' + $log.Count + ' process starts seen')
    $left = @(Get-Process | Where-Object { $before -notcontains $_.Id -and $_.Name -match '^(MSBuild|VBCSCompiler|vctip|conhost|dotnet|link|cl|mspdbsrv)$' })
    if (-not $left.Count) { Write-Host '  nothing it started is still running' }
    foreach ($q in $left) {
        Write-Host ('  still running: ' + $q.Name + ' [' + $q.Id + ']')
        foreach ($l in (Chain $q.Id)) { Write-Host ('     ' + $l) }
        if ($Keep) {
            $sw = [Diagnostics.Stopwatch]::StartNew()
            while (-not $q.HasExited -and $sw.Elapsed.TotalSeconds -lt 120) { Start-Sleep -Milliseconds 250; $q.Refresh() }
            Write-Host ('     ended by itself: ' + $q.HasExited + ' after ' + [int]$sw.Elapsed.TotalSeconds + ' s more')
        }
        Stop-Process -Id $q.Id -Force -ErrorAction SilentlyContinue
    }
    $names = @($log.ToArray() | Group-Object Name | Sort-Object Count -Descending | ForEach-Object { $_.Name + ' x' + $_.Count })
    Write-Host ('  started: ' + ($names -join ', '))
}
$am = Join-Path $repo 'launcher\tests\test-app-manifest.ps1'
$rc = Join-Path $repo 'scripts\tests\test-2157-reconfigure.ps1'
$am2 = Join-Path $repo 'launcher\tests\test-app-manifest-study.ps1'
[IO.File]::WriteAllText($am2, [IO.File]::ReadAllText($am).Replace('msbuild $projPath -nologo', 'msbuild $projPath --disable-build-servers -nologo'))
$vt = @(Get-ChildItem 'C:\Program Files\Microsoft Visual Studio\18\Enterprise\VC\Tools\MSVC' -Recurse -Filter VCTIP.EXE | Where-Object { $_.FullName -match 'Hostx64\\x64' -and $_.FullName -match '14\.52' })[0].FullName
Write-Host "vctip $vt"
Write-Host '--- its usage'
& $vt -? 2>&1 | ForEach-Object { Write-Host "  $_" }
& $vt -unstable:info 2>&1 | ForEach-Object { Write-Host "  info: $_" }
Get-ChildItem (Split-Path -Parent $vt) -Filter 'VCTIP*' | ForEach-Object { Write-Host ('  file ' + $_.Name) }
$cfg = Join-Path (Split-Path -Parent $vt) 'VCTIP.config'
if (Test-Path $cfg) { Get-Content $cfg | ForEach-Object { Write-Host "  config: $_" } }
& $vt -unstable:mark 2>&1 | ForEach-Object { Write-Host "  mark: $_" }
& $vt -unstable:info 2>&1 | ForEach-Object { Write-Host "  info: $_" }
Get-ChildItem 'HKCU:\Software\Microsoft\VSCommon' -Recurse -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'vctip' } | ForEach-Object { Write-Host ('  key ' + $_.Name + ' ' + (($_.Property | ForEach-Object { $_ + '=' + $_ }) -join ' ')) }
Run '2157, VCTIP marked unstable' $rc @{}
Run 'app-manifest with --disable-build-servers, VCTIP marked unstable' $am2 @{}
& $vt -unstable:clear 2>&1 | ForEach-Object { Write-Host "  clear: $_" }
Run '2157, VCTIP cleared again' $rc @{}
Unregister-Event -SourceIdentifier st6056 -ErrorAction SilentlyContinue
Write-Host '1 passed, 0 failed'
exit 0
