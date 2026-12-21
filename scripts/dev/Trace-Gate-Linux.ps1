<#
.SYNOPSIS
  Runs one step of a gate trace on a Linux runner: the eBPF trace
  (scripts/dev/Trace-GateLinux.bt) of a Linux share of the gate, for the
  merge queue's gate map (#8975).

.DESCRIPTION
  The merge queue's run keeps a gate map of each tree it lands (#5961): the
  harnesses its change can reach run under a trace, and the rest keep their
  entries from the map it measured from. The Windows shares trace with ETW
  (scripts/dev/Trace-Gate-Here.ps1); this traces a Linux share the same
  way, so what runs on Linux keeps its reads too and the pick can put those
  harnesses on Linux.

      ./scripts/dev/Trace-Gate-Linux.ps1 -Mode selftest
      ./scripts/dev/Trace-Gate-Linux.ps1 -Mode start
      ./scripts/dev/Trace-Gate-Linux.ps1 -Mode stop
      ./scripts/dev/Trace-Gate-Linux.ps1 -Mode read -Starts <starts.jsonl> -Workspace <checkout> -OutFile <traces.jsonl.gz>

  Measured on GitHub's ubuntu-latest with 200 Linux gate harnesses run six
  at once (run 49210816225): 278 s traced, 289 s and 260 s untraced, no
  line lost, and no path strace saw that the trace missed (#8975 says
  which two paths differed, and why each was the program's own doing).

  selftest starts a trace of its own around a probe on every processor that
  goes to a folder, reads a file by a relative name, lists a folder, looks
  for a file that is not there and makes and renames a folder, and exits 1
  unless every one of those comes back from the reader. On the runners'
  kernel a probe on a syscalls:sys_enter_* tracepoint ran on processor 0
  only (Trace-GateLinux.bt says how that was found), which this sees.

  start installs bpftrace, turns io_uring off for the machine (an io_uring
  does file work with no system call to trace; node falls back to plain
  calls, as it does under strace, which refuses io_uring_setup), and traces
  everything the runner's Runner.Worker process starts from then on: the
  steps after this one, the gate's among them. The reader gives a harness
  only what the processes the start log names, and what they started, did.

  stop ends the trace, and exits 1 when bpftrace ended before it was told
  to, or said it lost lines. read writes one trace a harness to -OutFile,
  as Trace-Gate-Here.ps1 -Mode read does, and exits 1 when the reader
  refuses the trace.

  Everything is kept in -Dir, by default gate-trace/ebpf in the runner's
  temp folder. Exits 2 when it is not Linux.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][ValidateSet('selftest', 'start', 'stop', 'read')][string]$Mode,
    [string]$Starts = '',
    [string]$Workspace = '',
    [string]$OutFile = '',
    [string]$Dir = '',
    [int]$Seed = 0
)

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Bt = Join-Path $Here 'Trace-GateLinux.bt'
$Reader = Join-Path $Here 'Trace-GateLinux.js'
# The longest name the trace reads whole, set by name so the reader is told
# the same number: 1024 from bpftrace 0.25 (the runners', where names up to
# 656 bytes came up), and 200, the most an older one takes (0.20 refuses
# more: strings went on its 512-byte stack), below it. A name cut short at
# it costs only its harness's trace.
function Get-StrLen {
    $v = [string](& bpftrace --version 2>$null)
    if ($v -match 'v(\d+)\.(\d+)' -and ([int]$Matches[1] -gt 0 -or [int]$Matches[2] -ge 25)) { return 1024 }
    return 200
}

if (-not $IsLinux) { Write-Host 'STOP. This trace is eBPF, so it runs on Linux only.'; exit 2 }
if ($Mode -eq 'read' -and (-not $Starts -or -not $Workspace -or -not $OutFile)) { Write-Host 'STOP. -Mode read needs -Starts, -Workspace and -OutFile.'; exit 2 }
if (-not $Dir) {
    $Dir = if ($env:RUNNER_TEMP) { Join-Path (Join-Path $env:RUNNER_TEMP 'gate-trace') 'ebpf' }
           else { Join-Path (& (Join-Path (Join-Path (Split-Path -Parent $PSScriptRoot) 'release') 'Get-ScratchDir.ps1') 'gate-trace') 'ebpf' }
}

function Install-Bpftrace {
    if (Get-Command bpftrace -ErrorAction SilentlyContinue) { return $true }
    & sudo apt-get install -y -q bpftrace 2>&1 | Select-Object -Last 3 | ForEach-Object { Write-Host $_ }
    if ($LASTEXITCODE -ne 0 -or -not (Get-Command bpftrace -ErrorAction SilentlyContinue)) { Write-Host 'STOP. bpftrace could not be installed (the lines above say why).'; return $false }
    return $true
}

# The trace of the process tree under $seed, its lines to $events and its
# own words to $log. Returns bpftrace's process id once it says its probes
# are attached, or 0.
function Start-Trace([int]$seed, [string]$events, [string]$log, [string]$root) {
    $STRLEN = Get-StrLen
    Set-Content -LiteralPath ($events + '.strlen') -Value $STRLEN
    $rootSlash = $root.TrimEnd('/') + '/'
    $words = @(('BPFTRACE_MAX_STRLEN=' + $STRLEN), 'BPFTRACE_PERF_RB_PAGES=8192', 'BPFTRACE_MAX_MAP_KEYS=65536',
        'setsid', 'bpftrace', '-o', $events, $Bt, [string]$seed, $rootSlash, [string]$rootSlash.Length, '/tmp/', '5')
    $line = 'sudo ' + (($words | ForEach-Object { "'" + ($_ -replace "'", "'\''") + "'" }) -join ' ') + ' > ' + "'" + $log + "'" + ' 2>&1 < /dev/null &'
    & bash -c $line
    for ($i = 0; $i -lt 90; $i++) {
        Start-Sleep -Seconds 1
        $said = (Get-Content -LiteralPath $log -Raw -ErrorAction SilentlyContinue) + (Get-Content -LiteralPath $events -Raw -ErrorAction SilentlyContinue)
        if ($said -match 'Attached \d+ probes') { break }
        if ($said -match '(?m)^ERROR') { break }
    }
    $said = (Get-Content -LiteralPath $log -Raw -ErrorAction SilentlyContinue) + (Get-Content -LiteralPath $events -Raw -ErrorAction SilentlyContinue)
    if ($said -notmatch 'Attached \d+ probes') {
        Write-Host 'STOP. bpftrace did not attach its probes. What it said:'
        ($said -split "`n" | Where-Object { $_ -notmatch 'WARNING|expanded from|^\s|^tracepoint|^\}' } | Select-Object -First 15) | ForEach-Object { Write-Host ('  ' + $_) }
        return 0
    }
    # bpftrace itself, not the sudo above it, by its name and its output file.
    $found = @(Get-ChildItem -LiteralPath /proc -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^\d+$' } | Where-Object {
        $c = Get-Content -LiteralPath (Join-Path $_.FullName 'comm') -Raw -ErrorAction SilentlyContinue
        $a = Get-Content -LiteralPath (Join-Path $_.FullName 'cmdline') -Raw -ErrorAction SilentlyContinue
        $c -and $c.Trim() -eq 'bpftrace' -and $a -and $a.Contains($events)
    } | ForEach-Object { [int]$_.Name })
    if ($found.Count -ne 1) { Write-Host ('STOP. ' + $found.Count + ' bpftrace processes write ' + $events + ', not one.'); return 0 }
    return $found[0]
}

# Ends the trace; $false when it had ended already or said it lost lines.
function Stop-Trace([int]$id, [string]$events, [string]$log) {
    $ok = $true
    if (-not (Test-Path -LiteralPath ('/proc/' + $id))) { Write-Host 'STOP. bpftrace had ended before it was told to, so the trace is not whole.'; $ok = $false }
    else {
        & sudo kill -INT $id
        for ($i = 0; $i -lt 120 -and (Test-Path -LiteralPath ('/proc/' + $id)); $i++) { Start-Sleep -Milliseconds 500 }
        if (Test-Path -LiteralPath ('/proc/' + $id)) { Write-Host 'STOP. bpftrace did not end within a minute of being told to.'; $ok = $false }
    }
    & sudo chown ([string](& id -u)) $events $log 2>$null
    $said = Get-Content -LiteralPath $log -Raw -ErrorAction SilentlyContinue
    if ($said -match 'Lost (\d+) events') { Write-Host ('STOP. bpftrace says it lost ' + $Matches[1] + ' lines.'); $ok = $false }
    return $ok
}

function Read-Trace([string]$events, [string]$log, [string]$starts, [string]$root, [string]$out) {
    $strlen = [int](Get-Content -LiteralPath ($events + '.strlen') -Raw)
    # Said, not returned: the reader's lines would be this function's output.
    & node $Reader read --events $events --log $log --starts $starts --root $root --temp /tmp --strlen $strlen --out $out | ForEach-Object { Write-Host $_ }
    return $LASTEXITCODE
}

$null = New-Item -ItemType Directory -Force -Path $Dir
$events = Join-Path $Dir 'events.tsv'
$log = Join-Path $Dir 'bpftrace.log'
$pidFile = Join-Path $Dir 'bpftrace.pid'

switch ($Mode) {
    'selftest' {
        if (-not (Install-Bpftrace)) { exit 1 }
        $t = Join-Path $Dir 'selftest'
        if (Test-Path -LiteralPath $t) { & sudo rm -rf $t }
        $null = New-Item -ItemType Directory -Force -Path $t
        # The probe's folder is under /tmp, which the trace keeps as it keeps
        # the checkout, and the reader is pointed at it as the checkout.
        $root = (& mktemp -d /tmp/tw-trace-selftest-XXXXXX).Trim()
        $cpus = [int](& nproc)
        $null = New-Item -ItemType Directory -Force -Path (Join-Path $root 'sub')
        for ($n = 0; $n -lt $cpus; $n++) { Set-Content -LiteralPath (Join-Path $root ('sub/file-' + $n)) -Value 'x' }
        $go = Join-Path $t 'go'; $seedFile = Join-Path $t 'seed'; $st = Join-Path $t 'starts.jsonl'
        # One probe a processor, each a harness of its own in the start log.
        $probe = @'
echo $$ > "$1"
while [ ! -f "$2" ]; do sleep 0.1; done
n=0
while [ $n -lt "$4" ]; do
  ( cd "$5" && exec taskset -c $n sh -c 'cd "$1/sub" && cat ./file-$2 > /dev/null; ls "$1" > /dev/null; test -e "$1/missing-$2"; mkdir "$1/made-$2" && mv "$1/made-$2" "$1/moved-$2"' probe "$5" $n ) &
  p=$!
  printf '{"name":"selftest-cpu%d","pid":%d}\n' $n $p >> "$3"
  wait $p; c=$?
  printf '{"name":"selftest-cpu%d","end":"x","code":%d,"secs":0,"skipped":false}\n' $n $c >> "$3"
  n=$((n+1))
done
'@
        $probeFile = Join-Path $t 'probe.sh'
        [IO.File]::WriteAllText($probeFile, $probe)
        $runner = Start-Process -FilePath bash -ArgumentList @($probeFile, $seedFile, $go, $st, [string]$cpus, $root) -PassThru
        for ($i = 0; $i -lt 50 -and -not (Test-Path -LiteralPath $seedFile); $i++) { Start-Sleep -Milliseconds 200 }
        $seed = [int](Get-Content -LiteralPath $seedFile -Raw)
        $sev = Join-Path $t 'events.tsv'; $slog = Join-Path $t 'bpftrace.log'
        $id = Start-Trace $seed $sev $slog $root
        if ($id -eq 0) { $runner.Kill(); exit 1 }
        Set-Content -LiteralPath $go -Value ''
        $runner.WaitForExit()
        Start-Sleep -Seconds 1
        if (-not (Stop-Trace $id $sev $slog)) { exit 1 }
        $out = Join-Path $t 'traces.jsonl'
        if ((Read-Trace $sev $slog $st $root $out) -ne 0) { exit 1 }
        $got = @{}
        foreach ($l in [IO.File]::ReadAllLines($out)) { if ($l.Trim()) { $j = $l | ConvertFrom-Json; $got[$j.harness] = $j } }
        $missed = @()
        for ($n = 0; $n -lt $cpus; $n++) {
            $h = $got['selftest-cpu' + $n]
            $want = [ordered]@{ ('sub') = 'stat'; ('sub/file-' + $n) = 'read'; ('.') = 'list'; ('missing-' + $n) = 'missing'; ('moved-' + $n) = 'write' }
            foreach ($k in $want.Keys) {
                $kinds = if ($h -and $h.paths.PSObject.Properties[$k]) { [string]$h.paths.$k } else { '' }
                if (($kinds -split ',') -notcontains $want[$k]) { $missed += ('processor ' + $n + ': ' + $want[$k] + ' ' + $k) }
            }
            if ($h -and $h.always) { $missed += ('processor ' + $n + ': refused (' + $h.always + ')') }
        }
        & sudo rm -rf $root
        if ($missed.Count) {
            Write-Host ('STOP. The trace missed ' + $missed.Count + ' of the probe''s calls:')
            $missed | ForEach-Object { Write-Host ('  ' + $_) }
            exit 1
        }
        Write-Host ('The trace saw every call of the probe on all ' + $cpus + ' processors.')
        exit 0
    }
    'start' {
        if (-not (Install-Bpftrace)) { exit 1 }
        if ($Seed -eq 0) {
            # The process that starts every step of this job.
            $p = $PID
            while ($p -gt 1) {
                $comm = (Get-Content -LiteralPath ('/proc/' + $p + '/comm') -Raw -ErrorAction SilentlyContinue)
                if ($comm -and $comm.Trim() -eq 'Runner.Worker') { $Seed = $p; break }
                $stat = Get-Content -LiteralPath ('/proc/' + $p + '/stat') -Raw -ErrorAction SilentlyContinue
                if (-not $stat) { break }
                $p = [int](($stat.Substring($stat.LastIndexOf(')') + 2) -split ' ')[1])
            }
            if ($Seed -eq 0) { Write-Host 'STOP. No Runner.Worker process is above this step to trace from; pass -Seed.'; exit 1 }
        }
        & sudo sysctl -q -w kernel.io_uring_disabled=2
        if ($LASTEXITCODE -ne 0) { Write-Host 'STOP. io_uring could not be turned off, and its file work would go untraced.'; exit 1 }
        $root = if ($env:GITHUB_WORKSPACE) { $env:GITHUB_WORKSPACE } else { (Get-Location).Path }
        $id = Start-Trace $Seed $events $log $root
        if ($id -eq 0) { exit 1 }
        Set-Content -LiteralPath $pidFile -Value $id
        Write-Host ('Tracing what process ' + $Seed + ' starts, bpftrace ' + $id + '.')
        exit 0
    }
    'stop' {
        if (-not (Test-Path -LiteralPath $pidFile)) { Write-Host 'STOP. No trace was started here.'; exit 1 }
        $id = [int](Get-Content -LiteralPath $pidFile -Raw)
        if (-not (Stop-Trace $id $events $log)) { exit 1 }
        Write-Host ('The trace has ' + (Get-Item -LiteralPath $events).Length + ' bytes.')
        exit 0
    }
    'read' {
        exit (Read-Trace $events $log (Resolve-Path -LiteralPath $Starts).Path (Resolve-Path -LiteralPath $Workspace).Path $OutFile)
    }
}
