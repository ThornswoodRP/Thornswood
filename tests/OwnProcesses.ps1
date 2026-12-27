<#
  OwnProcesses.ps1
  Dot-sourced by a harness that stops processes it started, and by the
  stand-ins it hands to a child shell, so that it stops those and nothing
  else (#8130).

      . (Join-Path $PSScriptRoot 'OwnProcesses.ps1')

  WHY. Windows gives a process number that has come free to the next process
  that starts, and on a gate machine running six harnesses at once that is
  within seconds. A harness that writes a number down and stops it later
  stops whatever holds that number then. Measured on the Windows gate on
  6 Dec 2026 (run 47705504908, Gate harnesses 2 of 4): voice/tests/test-urls.js
  ended with exit -1, the code Stop-Process ends a process with, half a
  second in and between two of its checks, while the only PowerShell harness
  running beside it was test-deploy-bot-swaps.ps1, whose stand-in scheduler
  stopped a service by the number it had written down when the service
  started, after that service had ended. The check that the process began
  after the harness did let any later process through, so it named no one.

  So a process is known here by a mark: its number and the moment it began,
  which no later holder of the number shares. It is stopped through a handle
  opened before that moment is compared, and while a handle is open Windows
  gives its number to nobody else.

    Get-ProcessMark <p>      The mark of a Process, of a Win32_Process from
                             CIM, or of the process holding a number now
                             (one just read off a port). '' when there is none.
    Find-MarkedProcess <m>   The process with that mark, still running, its
                             handle held; $null when it has ended.
    Stop-MarkedProcess <m>   Stops that process, if it is still running.
    Enter-RunJob             Windows only: puts this harness in a job object
                             of its own, so every process it starts from here
                             on, and every one those start, is in it.
    Stop-RunJob <job>        Stops every process in that job but this one,
                             the oldest first, so a loop that starts a
                             process again (the bot's run.ps1) goes before
                             what it started.

  A process from CIM carries its start to the microsecond, and one from .NET
  to a tenth of one, so two marks agree within a microsecond. A number cannot
  come free and be given again inside one.
#>

function Get-ProcessMark {
    param($Process)
    if ($null -eq $Process) { return '' }
    if ($Process -is [int] -or $Process -is [long]) {
        if ($Process -le 0) { return '' }
        $Process = Get-Process -Id $Process -ErrorAction SilentlyContinue
        if (-not $Process) { return '' }
    }
    if ($Process -is [Diagnostics.Process]) {
        try {
            $null = $Process.Handle
            return ('{0}@{1}' -f $Process.Id, $Process.StartTime.ToUniversalTime().Ticks)
        } catch { return '' }
    }
    $id = $Process.PSObject.Properties['ProcessId']; $began = $Process.PSObject.Properties['CreationDate']
    if ($id -and $began -and $id.Value -and $began.Value) {
        return ('{0}@{1}' -f $id.Value, ([datetime]$began.Value).ToUniversalTime().Ticks)
    }
    return ''
}

function Find-MarkedProcess {
    param([string]$Mark)
    if ($Mark -notmatch '^(\d+)@(\d+)$') { return $null }
    $id = [int]$Matches[1]; $began = [long]$Matches[2]
    $q = Get-Process -Id $id -ErrorAction SilentlyContinue
    if (-not $q) { return $null }
    try {
        # The handle first: from here the number is this process's for as
        # long as $q is held, whatever happens to it.
        $null = $q.Handle
        if ([Math]::Abs($q.StartTime.ToUniversalTime().Ticks - $began) -gt 10) { return $null }
        if ($q.HasExited) { return $null }
    } catch { return $null }
    return $q
}

function Stop-MarkedProcess {
    param([string]$Mark)
    $q = Find-MarkedProcess $Mark
    if (-not $q) { return }
    try { $q.Kill() } catch { }   # it ended by itself after it was found
}

function Enter-RunJob {
    if (-not ('ThornswoodRunJob' -as [type])) {
        Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public static class ThornswoodRunJob {
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool IsProcessInJob(IntPtr process, IntPtr job, out bool result);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool QueryInformationJobObject(IntPtr job, int infoClass, IntPtr info, int length, IntPtr returned);
    [DllImport("kernel32.dll")]
    static extern IntPtr GetCurrentProcess();

    // A job of its own for this process. One already in a job (the gate's)
    // is put in this one inside it, which Windows allows since Windows 8.
    public static IntPtr Enter() {
        IntPtr job = CreateJobObject(IntPtr.Zero, null);
        if (job == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error());
        if (!AssignProcessToJobObject(job, GetCurrentProcess())) throw new Win32Exception(Marshal.GetLastWin32Error());
        return job;
    }
    // JOBOBJECT_BASIC_PROCESS_ID_LIST (class 3): the numbers in it now.
    public static long[] Pids(IntPtr job) {
        int max = 4096, size = 8 + IntPtr.Size * max;
        IntPtr b = Marshal.AllocHGlobal(size);
        try {
            if (!QueryInformationJobObject(job, 3, b, size, IntPtr.Zero)) throw new Win32Exception(Marshal.GetLastWin32Error());
            int n = Marshal.ReadInt32(b, 4);
            long[] ids = new long[n];
            for (int i = 0; i < n; i++) ids[i] = Marshal.ReadIntPtr(b, 8 + IntPtr.Size * i).ToInt64();
            return ids;
        } finally { Marshal.FreeHGlobal(b); }
    }
    // Whether the process behind this handle is in the job: asked of the
    // process itself, not of its number.
    public static bool Holds(IntPtr job, IntPtr process) {
        bool r;
        if (!IsProcessInJob(process, job, out r)) throw new Win32Exception(Marshal.GetLastWin32Error());
        return r;
    }
}
'@
    }
    return [ThornswoodRunJob]::Enter()
}

function Stop-RunJob {
    param([IntPtr]$Job)
    if ($Job -eq [IntPtr]::Zero) { return }
    $own = @(foreach ($id in [ThornswoodRunJob]::Pids($Job)) {
        if ($id -eq $PID) { continue }
        $q = Get-Process -Id $id -ErrorAction SilentlyContinue
        if (-not $q) { continue }
        try {
            $null = $q.Handle
            if (-not $q.HasExited -and [ThornswoodRunJob]::Holds($Job, $q.Handle)) { $q }
        } catch { }
    })
    foreach ($q in @($own | Sort-Object StartTime)) { try { $q.Kill() } catch { } }
    # Each one gone, its files let go, before the caller takes its folder.
    foreach ($q in $own) { try { $null = $q.WaitForExit(10000) } catch { } }
}
