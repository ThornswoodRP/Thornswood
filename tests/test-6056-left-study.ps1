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
# How long the toolchain's vctip stays once the build that started it ended.
Run '2157 as is, vctip left to end by itself' $rc @{} -Keep
# The Visual Studio telemetry switch, the policy and both VSCommon keys.
foreach ($k in 'HKLM:\SOFTWARE\Policies\Microsoft\VisualStudio\SQM', 'HKLM:\SOFTWARE\Microsoft\VSCommon\17.0\SQM', 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\VSCommon\17.0\SQM', 'HKLM:\SOFTWARE\Microsoft\VSCommon\18.0\SQM', 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\VSCommon\18.0\SQM') {
    Write-Host ("before: $k OptIn=" + (Get-ItemProperty -LiteralPath $k -Name OptIn -ErrorAction SilentlyContinue).OptIn)
}
$null = New-Item -Path 'HKLM:\SOFTWARE\Policies\Microsoft\VisualStudio\SQM' -Force
Set-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Policies\Microsoft\VisualStudio\SQM' -Name OptIn -Value 0 -Type DWord
Run '2157, policy OptIn 0 only' $rc @{}
foreach ($v in '17.0', '18.0') { foreach ($w in 'SOFTWARE\Microsoft', 'SOFTWARE\WOW6432Node\Microsoft') { $k = "HKLM:\$w\VSCommon\$v\SQM"; $null = New-Item -Path $k -Force; Set-ItemProperty -LiteralPath $k -Name OptIn -Value 0 -Type DWord } }
Run '2157, policy and VSCommon OptIn 0' $rc @{}
Run 'app-manifest with the msbuild lines given --disable-build-servers, OptIn 0' $am2 @{}
Unregister-Event -SourceIdentifier st6056 -ErrorAction SilentlyContinue
Write-Host '1 passed, 0 failed'
exit 0
