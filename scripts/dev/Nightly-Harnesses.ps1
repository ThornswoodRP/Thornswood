<#
.SYNOPSIS
  Runs one share of the test harnesses for the nightly checks, or the ones it is named, one at a time or a few side by side, each on a clock, and always ends by naming every harness that failed and the ten slowest, inside the time it is given.

.DESCRIPTION
  Run by .github/workflows/nightly.yml once for each of its harness jobs,
  with two shares:

      .\scripts\dev\Nightly-Harnesses.ps1 -Shard 1 -Of 2
      .\scripts\dev\Nightly-Harnesses.ps1 -Shard 2 -Of 2

  The harnesses are every test-*.js and test-*.ps1 in tests\ and in each
  product's own tests folder (launcher\tests\, voice\tests\), as
  scripts\dev\Harness-Files.ps1 lists and names them, in name order. Harness number n (from 0) belongs to share
  (n mod Of) + 1, so every harness is in exactly one share and the slow ones
  spread out by name.

  ONE AT A TIME, timed, within a share. Run in parallel inside one step on
  25 September the step hung for twenty minutes where one at a time it
  finished in five and a half: every harness's output went through one pipe,
  and a process one of them left running held it open. Each harness here is
  a process of its own with its output in files of its own, so the shares run
  side by side on separate runners (separate accounts, separate TEMP), the
  way several Launcher builds jobs have run side by side since #1690; the
  harnesses take their ports from the system for that reason (#1703, #1727,
  #1755, #1973).

  EACH ON A CLOCK, and printed the moment it ends. On 26 and 28 September the
  step ran until the job's 45 minutes were up and was cancelled with nothing
  in the log, because every harness's output was held until all of them had
  finished, and one never did. Each harness gets 300 seconds; past that it
  and everything it started are killed and it is named as timed out, and the
  rest still run. A harness whose own cases take longer says so in its
  header, with its measured time beside it ("NIGHTLY CLOCK: 600 seconds"),
  and gets that clock instead, never more than 600 (#1273).

  The longer clock off the box (#4981), which a few heavy harnesses had on
  One's runners, went with those runners (#9098, #9159): every machine that
  runs the harnesses now gives each one the clock above.

  What a harness leaves running when it ends is killed too, named, and
  fails it (#6056): a process left running holds files and ports another
  harness then meets (#5925), and as a warning it was read past for weeks.

  INSIDE ITS TIME (#2357). The job that runs this has 45 minutes and is
  cancelled past them, and a cancelled step prints nothing more: no list of
  what failed, no ten slowest. On 12 Oct the one harness step that ran them
  all took 43 minutes of the 45. So this is given a budget (-BudgetSeconds)
  and starts a harness only when its whole clock still fits inside it. A
  harness that does not fit is not run and is named as a failure, "not run,
  out of time", so a night that runs short is red and says which ones, and
  the summary is always printed. The cure for that line is another share in
  nightly.yml, not a longer budget.

  TO ITS OWN END (#10531). A harness that stops part way with exit 0 used
  to count as passed: on 28 Dec 2026 tests\test-10428-relay-launcher.ps1
  ran 4 of its 33 checks, printed no count, and the Windows gate was green
  (run 52216404313). Exit 0 says only that nothing threw, so every harness
  ends what it prints to its output on its count, `N passed, M failed`
  (tests\README.md), which only its last line can print. One that exits 0
  with any other last line, or whose count says something failed, has not
  passed: it fails here, says the line it ended on, and is a failing check
  in the report.

  WHAT WAS RUNNING (#8485). A harness's output is printed when it ends, so
  each one also says when it starts: "started <name>, on a <n> s clock". A
  step that is stopped part way then still names, in what it printed, every
  harness that started and never reached its "---" line.

  SIDE BY SIDE WHEN ASKED (#3114). -Throttle N runs up to N harnesses at
  once, each still a process of its own with its output in files of its own
  and printed the moment it ends, so no pipe is shared and nothing one leaves
  running can hold the step. The pull request gate (build-pr.yml, generated
  from build.yml, "Run the gate harnesses", through Run-Gate.ps1) runs its
  list this way through -Only: one at a time, its 550
  harnesses took 26 of a 28 minute build on 21 Oct 2026, most of it waiting
  on timers and child processes rather than working. Harnesses side by side
  share the runner's account, so its TEMP, its profile and the checkout. One
  that writes where another reads says so in its header, with why
  ("RUNS ALONE: it builds the launcher into the checkout's out folder"), and
  runs after the rest with nothing of this run beside it.

  THE GATE'S SIDE BY SIDE, THE REST ALONE (#6088). The nightly runs every
  harness, and ran them one at a time until 30 Nov 2026, so its two shares
  held what one at a time fits in 2400 s and no more: on 29 Nov 2026 (run
  46288488976) the 1140 that ran took 4251 s of the shares' clocks, the 4
  cores 35.5% busy, and 481 of the 1621 were not run, out of time. The
  gate harnesses among them run side by side on every pull request, so the
  nightly runs them side by side too. A harness tests\gate-excluded.txt
  names has never been shown to run beside another, so it runs as one whose
  header says RUNS ALONE does: after the rest, with nothing beside it.

  On Windows each harness is in a job object of its own, so the summary also
  says how much processor time the harnesses and all their children used and
  how many processes they started, and the machine's processor is read over
  the whole run.

  A SHARE, AND MORE ONLY INTO FREE CORES (#3114, 22 Oct 2026). Up to -Share
  run at once whatever the machine is doing: that is this run's part of the
  cores beside the other builds the machine runs at once. Past it, up to
  -Throttle, another starts only into a core the machine has free: the
  processor is read every half second, and after each reading no more of
  those start than it had cores idle. So a build alone on the box uses the
  cores the others would have, and once another build arrives and the cores
  fill, this one is back to its share as its extra harnesses end, and
  neither takes the other's. #3106's build at 519b986 on 21 Oct ran 3 at a
  time beside #3190's at 6 and others, with the box 99.9% busy: #3106's
  harnesses got 1472 s of processor in 1592 s, under one core, #3190's 1475 s
  in 737 s, and 30 of #3106's never started inside its 1800 s. The summary
  says how many ran at once, at most and on average.

  NAMED HARNESSES ON DEMAND (#2970). .github/workflows/harnesses.yml runs
  the harnesses somebody names, on the same Windows runners and the same
  way, so a harness that needs Windows PowerShell is run from a cloud
  session by dispatching that workflow, with no login on the box:

      .\scripts\dev\Nightly-Harnesses.ps1 -Only 'test-deploy-swaps.ps1 voice/tests/test-most.js'

  -Only takes the names as the nightly prints them, split by spaces or
  commas, and runs those in place of a share. A name that is no harness here
  is refused before anything runs (exit 2), so a typo is never a green run.

  ONE REPORT, A TEST CASE PER CHECK (#5295). With -Report it also writes a
  JUnit file: a test suite for each harness, and in it a test case for each
  line the harness printed starting PASS, FAIL, SKIP or NOT RUN, the
  contract every harness keeps (tests\README.md). A harness that failed
  with no FAIL line of its own (it threw, it timed out, it was not run, out
  of time) gets one failing case saying so, with the end of what it
  printed, so the report holds every failure the summary names.
  scripts\dev\Merge-HarnessReports.ps1 merges every share's into one report
  for the run and writes the failing checks, by name, to the run's summary.
  Before this a red run named a file, and the reader looked through its log
  for the line. Measured on 1 Nov 2026, the gate's 453 .js harnesses four
  at once took 157 s under node --test and 156 s here, so the runner stays
  and only the results gained a structure.

  With -Summary (build.yml's gate, nightly.yml and harnesses.yml pass
  GITHUB_STEP_SUMMARY) it also hands its report to
  Merge-HarnessReports.ps1, which writes how many checks ran and every
  failing one, by harness, on the run's page: one section a share, all on
  the one page. Asked for by name, never read from the environment, since
  harnesses that run this against stand-ins run inside a real run, and
  their stand-in results must not reach its page. No artifact is kept: the
  builds keep none (#3399), and the page is where a reader looks.

  tests\test-nightly-harnesses.ps1 runs this against stand-in harnesses.

.PARAMETER Shard
  Which share to run, from 1.

.PARAMETER Of
  How many shares there are. nightly.yml passes its matrix's length
  (strategy.job-total), and the matrix is the list its "shares" job makes,
  so the shares are counted in one place (#4298).

.PARAMETER BudgetSeconds
  How long this may take in all. A harness starts only when the time used so
  far plus its clock is no more than this. nightly.yml gives 2400 seconds of a
  45 minute job.

.PARAMETER Only
  Harness names to run in place of a share, split by spaces or commas
  (test-x.ps1, test-y.js, voice/test-z.js), started in the order given.
  Every one must be a harness here, or nothing runs and the exit is 2.

.PARAMETER Unjudged
  Harness names, split by spaces or commas, that run here but whose result
  is not this run's (#8873): content checks over a content build that is not
  of this checkout's inputs, which Run-Gate.ps1 names for gate-map.yml's
  trace. Each still runs and is traced, and says what it said, but a failure
  of one is a warning, not a failed harness, and does not make the exit 1.
  -Report and -Summary count its failed checks as not judged and list it
  apart (#11039). One that leaves a process running still fails.
  Every one must be a harness here, or nothing runs and the exit is 2.

.PARAMETER MeasuredSkips
  A JSON file, {"name": ["SKIP ..."]}, from Run-Gate.ps1 on a Linux share
  (#10734): each harness named can load a test helper that changed, and may
  say no SKIP or NOT RUN line but the ones listed, which its measured run
  said. One that passes and says another fails: the part it skipped ran
  nowhere, since the harness is on Linux only because it left nothing out.

.PARAMETER Throttle
  The most harnesses at once, 1 to 16. 1, one at a time, unless asked.

.PARAMETER Share
  How many of those run at once whatever the machine is doing, 1 to
  -Throttle; the rest start only into free cores. -Throttle, all of them,
  unless asked. build.yml gives the box's cores over the builds it runs at
  once.

.PARAMETER StartLog
  A file to which a line of JSON is added as each harness starts (its name,
  its process id and when Windows says it started, in UTC) and as it ends
  (its exit code, its seconds, whether it said SKIP or NOT RUN, and since
  #5293 each such line it said, once, and how many lines it began with PASS
  or ok). A trace of the gate (gate-map.yml through
  scripts\dev\Trace-Gate-Here.ps1, #3114) reads it to know which process tree
  was which harness's; gate-map.yml compares a Windows run's lines with a
  Linux run's to know which harnesses Linux runs as fully as Windows.

.PARAMETER BusyFrom
  A file holding how busy the machine is, 0 to 100, read in place of its
  processor. Only tests\test-nightly-harnesses.ps1 sets it, to run the
  throttle against a machine it decides.

.PARAMETER Root
  The repository whose harnesses run. The one this script is in, unless a
  test points it at a copy.

.PARAMETER OutDir
  Where each harness's output is kept while it runs. harness-out-<share>
  under the runner's temp folder, or under TEMP off a runner.

.PARAMETER Report
  A JUnit file to write when the run ends: a test case for each check every
  harness printed, as above. None unless asked, or report.xml in -OutDir
  with -Summary.

.PARAMETER Summary
  A Markdown file to add the run's checks to, as above: GITHUB_STEP_SUMMARY
  on a runner. None unless asked.

.PARAMETER Title
  The heading of that section. "Harnesses, share n of m", or "Harnesses"
  with -Only, unless asked.
#>
[CmdletBinding()]
param(
    [int]$Shard = 1,
    [int]$Of = 1,
    [int]$BudgetSeconds = 2400,
    [string]$Only = '',
    [string]$Unjudged = '',
    [string]$MeasuredSkips = '',
    [int]$Throttle = 1,
    [string]$Root = '',
    [string]$OutDir = '',
    [int]$Share = 0,
    [string]$BusyFrom = '',
    [string]$StartLog = '',
    [string]$Report = '',
    [string]$Summary = '',
    [string]$Title = ''
)

$ErrorActionPreference = 'Stop'
# No PowerShell this run starts rewrites the shared start-up profile (#5752).
# Every pwsh reads StartupProfileData-NonInteractive (~/.cache/powershell,
# or LOCALAPPDATA\Microsoft\PowerShell) as it starts and, as it exits,
# writes it again in place: opened with O_TRUNC and written in about two
# hundred small writes, with no lock and no rename (strace of pwsh 7.6.9 on
# 15 Nov 2026). With harnesses side by side, one pwsh starts while another
# is halfway through that write and reads a torn assembly name, and .NET's
# start-up JIT thread aborts on it (exit 134, "The given assembly name was
# invalid", 'PublicKeyToken=b03f5f7f11d' cut short) or crashes (exit 139).
# That is PowerShell/PowerShell#26528 and dotnet/runtime#121977, open
# upstream. The Linux gate lost #5750's and #5996's merge queue runs and a
# share of #6098's to it between 10 and 15 Nov. With this setting each pwsh still reads
# the profile but never writes it, so there is nothing torn to read; the
# harnesses and all they start inherit it.
$env:DOTNET_MultiCoreJitNoProfileGather = '1'
if ($Of -lt 1 -or $Shard -lt 1 -or $Shard -gt $Of) { Write-Host "::error::-Shard $Shard -Of $Of names no share"; exit 2 }
if ($Throttle -lt 1 -or $Throttle -gt 16) { Write-Host "::error::-Throttle $Throttle is not 1 to 16"; exit 2 }
if ($Share -eq 0) { $Share = $Throttle }
if ($Share -lt 1 -or $Share -gt $Throttle) { Write-Host "::error::-Share $Share is not 1 to -Throttle ($Throttle)"; exit 2 }
if ($StartLog) { $StartLog = [IO.Path]::GetFullPath($StartLog) }
$measured = @{}
if ($MeasuredSkips) {
    $measuredRead = [IO.File]::ReadAllText([IO.Path]::GetFullPath($MeasuredSkips)) | ConvertFrom-Json
    foreach ($measuredOne in $measuredRead.PSObject.Properties) { $measured[$measuredOne.Name] = @($measuredOne.Value) }
}
if (-not $Root) { $Root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot) }
$Root = [IO.Path]::GetFullPath($Root)
function Get-RootEntries([string]$path) {
    $entries = @{}
    if (Test-Path -LiteralPath $path) {
        foreach ($item in @(Get-ChildItem -LiteralPath $path -File -Force)) {
            $entries[$item.Name] = "$($item.Length)|$($item.LastWriteTimeUtc.Ticks)"
        }
    }
    return $entries
}
$rootBefore = Get-RootEntries $Root
if (-not $OutDir) {
    $OutDir = $(if ($env:RUNNER_TEMP) { Join-Path $env:RUNNER_TEMP ('harness-out-' + $Shard) } else { & (Join-Path (Join-Path (Split-Path -Parent $PSScriptRoot) 'release') 'Get-ScratchDir.ps1') ('harness-out-' + $Shard) })
}
if ($Summary -and -not $Report) { $Report = Join-Path $OutDir 'report.xml' }
if ($Report) { $Report = [IO.Path]::GetFullPath($Report) }
if ($Summary) { $Summary = [IO.Path]::GetFullPath($Summary) }
if (-not $Title) { $Title = $(if ($Only.Trim()) { 'Harnesses' } else { 'Harnesses, share {0} of {1}' -f $Shard, $Of }) }

$PER_HARNESS = 300
# The line a harness ends on once it has run all its checks (#10531,
# tests\README.md): its count, which its name may lead.
$COUNT_LINE = '(?<![\d.])(\d+) passed, (\d+) failed\b'
$MAX_CLOCK = 600
function Head-Of($path) {
    $head = [IO.File]::ReadAllText($path)
    if ($head.Length -gt 8000) { $head = $head.Substring(0, 8000) }
    $head
}
function Clock-Of($head) {
    $m = [regex]::Match($head, '(?im)^[\s#/*<]*NIGHTLY CLOCK:\s*(\d+) seconds')
    if ($m.Success) { [Math]::Min([int]$m.Groups[1].Value, $MAX_CLOCK) } else { $PER_HARNESS }
}
function Alone-Of($head) { [regex]::IsMatch($head, '(?im)^[\s#/*<]*RUNS ALONE:\s*\S') }
# The harnesses the gate leaves out (#6088): tests\gate-excluded.txt, "name
# reason" a line, as scripts\dev\Gate-Harnesses.ps1 reads it. Only the gate's
# have run beside others, so these run alone.
function Read-OffGate([string]$root) {
    $off = @{}
    $file = Join-Path $root 'tests/gate-excluded.txt'
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { return $off }
    foreach ($line in [IO.File]::ReadAllLines($file)) {
        $t = $line.Trim()
        if (-not $t -or $t.StartsWith('#')) { continue }
        $off[($t -split '\s+', 2)[0]] = $true
    }
    $off
}
# -StartLog: one line of JSON a start or an end, added as it happens.
function Write-StartLog($fields) {
    if (-not $StartLog) { return }
    [IO.File]::AppendAllText($StartLog, ((New-Object psobject -Property $fields) | ConvertTo-Json -Compress) + "`n")
}

New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
# An empty file for stdin: no harness reads it, and one that tried would
# otherwise wait on the runner's for ever.
$nothing = Join-Path $OutDir 'stdin.empty'
Set-Content -Path $nothing -Value $null -NoNewline

# On Windows each harness runs in a job object of its own (#3114). Every
# process it starts is in that job however it was started and whether or not
# its parent is still there, so what it left running is the job's list, read
# once, and the job's accounting is the processor time the harness and all of
# its children used and how many processes it started. Walking parent ids
# from the harness's own id, which this did before, misses a child whose
# parent ended first, and with harnesses side by side could follow an id
# Windows had handed on to another harness's process.
#
# Off Windows (a cloud session running the harnesses, #2989) there is no job
# object, and a process whose parent ends is handed to init. There each
# harness is started with a mark of its own in its environment, which every
# process it starts inherits and no re-parenting takes away, and /proc says
# which processes hold it.
$onWindows = [Environment]::OSVersion.Platform -eq [PlatformID]::Win32NT
if ($onWindows) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class HarnessJob {
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool QueryInformationJobObject(IntPtr job, int infoClass, IntPtr info, int length, IntPtr returned);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool TerminateJobObject(IntPtr job, uint exitCode);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool GetSystemTimes(out long idle, out long kernel, out long user);

    public static IntPtr Create() {
        IntPtr job = CreateJobObject(IntPtr.Zero, null);
        if (job == IntPtr.Zero) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
        return job;
    }
    public static bool Assign(IntPtr job, IntPtr process) { return AssignProcessToJobObject(job, process); }
    // JOBOBJECT_BASIC_ACCOUNTING_INFORMATION (class 1): processor time in
    // 100 ns ticks, user and kernel, and the processes the job has held.
    public static long[] Accounting(IntPtr job) {
        IntPtr b = Marshal.AllocHGlobal(48);
        try {
            if (!QueryInformationJobObject(job, 1, b, 48, IntPtr.Zero)) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
            return new long[] { Marshal.ReadInt64(b, 0) + Marshal.ReadInt64(b, 8), Marshal.ReadInt32(b, 36) };
        } finally { Marshal.FreeHGlobal(b); }
    }
    // JOBOBJECT_BASIC_PROCESS_ID_LIST (class 3): the processes in it now.
    public static long[] Pids(IntPtr job) {
        int max = 4096, size = 8 + IntPtr.Size * max;
        IntPtr b = Marshal.AllocHGlobal(size);
        try {
            if (!QueryInformationJobObject(job, 3, b, size, IntPtr.Zero)) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
            int n = Marshal.ReadInt32(b, 4);
            long[] ids = new long[n];
            for (int i = 0; i < n; i++) ids[i] = Marshal.ReadIntPtr(b, 8 + IntPtr.Size * i).ToInt64();
            return ids;
        } finally { Marshal.FreeHGlobal(b); }
    }
    public static void Kill(IntPtr job) { TerminateJobObject(job, 1); }
    public static void Close(IntPtr job) { CloseHandle(job); }
    // The whole machine's processor time so far: idle, and all of it.
    public static long[] SystemTimes() {
        long idle, kernel, user;
        if (!GetSystemTimes(out idle, out kernel, out user)) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
        return new long[] { idle, kernel + user };
    }
}
'@
}
function Get-Marked($mark) {
    $want = 'THORNSWOOD_NIGHTLY_RUN=' + $mark
    foreach ($d in [IO.Directory]::GetDirectories('/proc')) {
        $n = [IO.Path]::GetFileName($d)
        if ($n -notmatch '^\d+$' -or [int]$n -eq $PID) { continue }
        try { $env = [Text.Encoding]::Latin1.GetString([IO.File]::ReadAllBytes($d + '/environ')) }
        catch { continue <# it ended while being listed, or is not ours to read: neither is a harness's #> }
        if ($env.Split([char]0) -notcontains $want) { continue }
        $comm = ''
        try { $comm = [IO.File]::ReadAllText($d + '/comm').Trim() } catch { $comm = '(ended)' }
        [pscustomobject]@{ Id = [int]$n; Name = $comm }
    }
}

# What each process of a harness's run is doing (Get-Marked's list), for a
# harness still running at its clock: its id, name, state and the kernel
# call it sleeps in from /proc, and its command line. The loop below ends a
# harness at its clock only when the harness itself has not ended (one that
# ended but left a child is finished then without a timeout and the child is
# killed), so this names what the harness was waiting on when it was killed
# (#5459).
function Get-RunProcesses($mark) {
    foreach ($q in @(Get-Marked $mark)) {
        $d = '/proc/' + $q.Id
        $state = ''; $wchan = ''; $wchanWhy = ''; $cmd = ''
        try { $st = [IO.File]::ReadAllText($d + '/stat'); $state = ($st.Substring($st.LastIndexOf(')') + 2) -split ' ')[0] }
        catch { $state = '(ended)' }
        try { $wchan = [IO.File]::ReadAllText($d + '/wchan').Trim() } catch { $wchanWhy = $_.Exception.Message.Trim() }
        try { $cmd = ([IO.File]::ReadAllText($d + '/cmdline') -replace "`0", ' ').Trim() } catch { <# it ended after its name was read; the name and id still say who it was #> }
        if ($cmd.Length -gt 200) { $cmd = $cmd.Substring(0, 200) + '...' }
        '{0} {1} {2} {3} ({4})' -f $q.Id, $q.Name, $state, (Get-WchanSaid $state $wchan $wchanWhy), $cmd
    }
}

# Where a process waits, as /proc/<pid>/wchan says it (#5733). The kernel
# writes the name of the call a sleeping process waits in, and 0 when it has
# none to give: the process is on a processor (state R), or the kernel will
# not name it to this reader. Each case is said in words, so the line always
# has the field, and a wchan that could not be read says why.
function Get-WchanSaid([string]$state, [string]$wchan, [string]$why) {
    if ($why) { return ('wchan not read: ' + $why) }
    if ($wchan -and $wchan -ne '0') { return ('in ' + $wchan) }
    if ($state -eq 'R') { return 'running, in no kernel call' }
    return 'in a kernel call /proc does not name (wchan 0)'
}

# The machine's processor, busy, as a share of all its cores between two
# readings: GetSystemTimes on Windows, the cpu line of /proc/stat elsewhere.
function Read-Cpu {
    if ($onWindows) { $t = [HarnessJob]::SystemTimes(); return @{ Idle = $t[0]; All = $t[1] } }
    $f = @(([IO.File]::ReadAllLines('/proc/stat')[0] -split '\s+') | Select-Object -Skip 1 | Where-Object { $_ } | ForEach-Object { [long]$_ })
    $all = 0L; foreach ($v in @($f | Select-Object -First 8)) { $all += $v }
    @{ Idle = $f[3] + $f[4]; All = $all }
}
function Busy-Between($a, $b) {
    $d = $b.All - $a.All
    if ($d -le 0) { return 0 }
    [Math]::Round(100.0 * (1 - ($b.Idle - $a.Idle) / $d), 1)
}
# How many cores were idle over the last half second or more: what another
# harness may start into. -BusyFrom stands in for the processor in a test.
$cores = [Environment]::ProcessorCount
function Idle-Cores($a, $b) {
    if ($BusyFrom) { $busy = [double]([IO.File]::ReadAllText($BusyFrom).Trim()) } else { $busy = Busy-Between $a $b }
    [Math]::Floor($cores * (100 - [Math]::Min(100, [Math]::Max(0, $busy))) / 100 + 1e-9)
}

# One git setting for every git a harness starts, through git's own
# GIT_CONFIG_COUNT / GIT_CONFIG_KEY_n / GIT_CONFIG_VALUE_n, after the ones
# already there. Hands back what was there, for Undo-GitSetting.
function Add-GitSetting([string]$Key, [string]$Value) {
    $was = $env:GIT_CONFIG_COUNT
    $n = 0
    if ($was -match '^\d+$') { $n = [int]$was }
    [Environment]::SetEnvironmentVariable(('GIT_CONFIG_KEY_' + $n), $Key)
    [Environment]::SetEnvironmentVariable(('GIT_CONFIG_VALUE_' + $n), $Value)
    $env:GIT_CONFIG_COUNT = [string]($n + 1)
    return [pscustomobject]@{ Count = $was; Index = $n }
}
function Undo-GitSetting($was) {
    [Environment]::SetEnvironmentVariable(('GIT_CONFIG_KEY_' + $was.Index), $null)
    [Environment]::SetEnvironmentVariable(('GIT_CONFIG_VALUE_' + $was.Index), $null)
    if ($null -eq $was.Count) { Remove-Item Env:\GIT_CONFIG_COUNT -ErrorAction SilentlyContinue }
    else { $env:GIT_CONFIG_COUNT = $was.Count }
}

# Start-Process joins -ArgumentList with spaces and quotes nothing, so a path
# is quoted here. $p.Handle is read at once because without it ExitCode comes
# back empty once the process is gone.
# Off Windows, Start-Process -RedirectStandardInput does not hand the harness
# the file: it starts it on a pipe and then writes the file into that pipe,
# a newline even for an empty file, so a harness that has already ended
# makes the write, and Start-Process, fail with "Broken pipe" (#8275). There
# sh opens the three files as the harness's input, output and errors and
# execs the harness in its own place, so the process started is the harness.
function Start-One($t) {
    $file = $t.Name -replace '[\\/]', '_'
    $o = Join-Path $OutDir ($file + '.out'); $e = Join-Path $OutDir ($file + '.err')
    $mark = [Guid]::NewGuid().ToString('N')
    if ($t.File.Extension -eq '.js') { $exe = 'node'; $plain = @($t.File.FullName) }
    else { $exe = 'pwsh'; $plain = @('-NoProfile', '-File', $t.File.FullName) }
    if (-not $onWindows) { $env:THORNSWOOD_NIGHTLY_RUN = $mark }
    # Git's auto maintenance off for the harness and all it starts (#3835).
    # A commit, fetch, merge or pull starts `git maintenance run --auto`
    # after it, a process of its own that a scratch clone has no use for.
    # Counted on the box on 26 Oct 2026: a commit is 3 processes with it and
    # 2 without, and each process start costs Defender about 4.5 ms of
    # processor beside its own. Added after any git settings this process
    # already carries; a harness that sets GIT_CONFIG_COUNT itself replaces
    # them for its own git.
    $gitWas = Add-GitSetting 'maintenance.auto' 'false'
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $before = [DateTime]::UtcNow
    try {
        if ($onWindows) {
            $argList = @($plain | ForEach-Object { if ($_ -eq $t.File.FullName) { '"' + $_ + '"' } else { $_ } })
            $p = Start-Process -FilePath $exe -ArgumentList $argList -NoNewWindow -PassThru -WorkingDirectory $Root `
                   -RedirectStandardInput $nothing -RedirectStandardOutput $o -RedirectStandardError $e
        } else {
            $psi = [Diagnostics.ProcessStartInfo]::new('/bin/sh')
            foreach ($a in @('-c', 'i=$1; o=$2; e=$3; shift 3; exec "$@" <"$i" >"$o" 2>"$e"', 'sh', $nothing, $o, $e, $exe) + $plain) { $psi.ArgumentList.Add($a) }
            $psi.UseShellExecute = $false
            $psi.WorkingDirectory = $Root
            $p = [Diagnostics.Process]::Start($psi)
        }
    } finally {
        Remove-Item Env:\THORNSWOOD_NIGHTLY_RUN -ErrorAction SilentlyContinue
        Undo-GitSetting $gitWas
    }
    $null = $p.Handle
    $job = [IntPtr]::Zero
    if ($onWindows) {
        # A harness spends its first few hundred milliseconds starting node
        # or pwsh before it can start anything of its own, so it is in its
        # job before its first child.
        # One that has already ended by then started nothing either.
        $job = [HarnessJob]::Create()
        if (-not [HarnessJob]::Assign($job, $p.Handle)) {
            $err = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
            [HarnessJob]::Close($job); $job = [IntPtr]::Zero
            if (-not $p.HasExited) { throw ("could not put {0} in a job of its own (Windows error {1})" -f $t.Name, $err) }
        }
    }
    # On Windows, Windows' own start time, which a trace's process events
    # carry (Trace-Gate-Box.ps1 knows the harness by it). The handle taken
    # above keeps it readable after the process ends. No trace is read
    # anywhere else, and there a process that has ended and been reaped has
    # no start time left to ask for, so it is the time just before
    # Start-Process.
    $began = $before
    if ($onWindows) { $began = $p.StartTime.ToUniversalTime() }
    Write-StartLog ([ordered]@{ name = $t.Name; pid = $p.Id; start = $began.ToString('o') })
    Write-Host ("started {0}, on a {1} s clock" -f $t.Name, $t.Clock)
    [pscustomobject]@{ T = $t; P = $p; Job = $job; Mark = $mark; Sw = $sw; Out = $o; Err = $e; Ended = $p.WaitForExitAsync() }
}

# What a failed harness's annotation carries after "harness failed (exit n)"
# (#5660), Get-FailSaid, is in FailSaid.ps1, which Run-BotHarnesses.ps1
# shares (#5712).
. (Join-Path $PSScriptRoot 'FailSaid.ps1')

# What each process a harness left running on Windows was started as, and by
# what (#10868): its id and name, its parent's, and its command line. Its name
# alone does not say where it came from. Read before the job is ended. Windows
# hands an ended process's id on, so a parent that began after its child is
# not its parent, which has ended.
function Get-LeftSaid([long[]]$ids) {
    $all = @{}
    try { foreach ($q in @(Get-CimInstance Win32_Process -ErrorAction Stop)) { $all[[long]$q.ProcessId] = $q } }
    catch { return ('what started them was not read: ' + $_.Exception.Message.Trim()) }
    foreach ($id in $ids) {
        $q = $all[$id]
        if (-not $q) { continue <# it ended by itself since the job was read #> }
        $from = [long]$q.ParentProcessId
        $by = $all[$from]
        if ($by -and $by.CreationDate -gt $q.CreationDate) { $by = $null }
        $cmd = "$($q.CommandLine)".Trim()
        if ($cmd.Length -gt 200) { $cmd = $cmd.Substring(0, 200) + '...' }
        '{0} {1}, started by {2}{3} ({4})' -f $id, $q.Name, $from, $(if ($by) { ' ' + $by.Name } else { ', which has ended' }), $cmd
    }
}

function Finish-One($r, [bool]$timedOut) {
    $t = $r.T; $p = $r.P
    $left = @()
    $cpu = $null; $procs = $null
    if ($onWindows -and $r.Job -ne [IntPtr]::Zero) {
        if ($timedOut) { [HarnessJob]::Kill($r.Job); $null = $p.WaitForExit(10000) }
        $acct = [HarnessJob]::Accounting($r.Job)
        $ids = @([HarnessJob]::Pids($r.Job) | Where-Object { $_ -ne $p.Id })
        foreach ($id in $ids) {
            $q = Get-Process -Id $id -ErrorAction SilentlyContinue
            if ($q) { $left += $q.ProcessName }
        }
        if ($ids.Count) {
            foreach ($line in @(Get-LeftSaid $ids)) { Write-Host ('left running by {0}: {1}' -f $t.Name, $line) }
            [HarnessJob]::Kill($r.Job)
        }
        [HarnessJob]::Close($r.Job)
        $cpu = [Math]::Round($acct[0] / 1e7, 1); $procs = [int]$acct[1]
    } elseif (-not $onWindows) {
        if ($timedOut) {
            $was = @(Get-RunProcesses $r.Mark)
            Write-Host ("::warning file={0}::at its clock its processes were: {1}" -f $t.File.FullName, $(if ($was.Count) { $was -join '; ' } else { 'none left' }))
            foreach ($q in @(Get-Marked $r.Mark)) { Stop-Process -Id $q.Id -Force -ErrorAction SilentlyContinue }
            $null = $p.WaitForExit(10000)
        }
        $l = @(Get-Marked $r.Mark | Where-Object { $_.Id -ne $p.Id })
        foreach ($q in $l) { Stop-Process -Id $q.Id -Force -ErrorAction SilentlyContinue }
        $left = @($l | ForEach-Object { $_.Name })
    }
    $code = if ($timedOut) { -1 } else { $p.ExitCode }
    $secs = [Math]::Round($r.Sw.Elapsed.TotalSeconds, 1)
    $said = @()
    if ($t.Clock -ne $PER_HARNESS) { $said += 'on a ' + $t.Clock + ' s clock it names' }
    if ($null -ne $cpu) { $said += ('{0}s of processor in {1} process(es)' -f $cpu, $procs) }
    Write-Host ("--- {0}  ({1}s{2})" -f $t.Name, $secs, $(if ($said.Count) { ', ' + ($said -join ', ') } else { '' }))
    $skipped = $false
    $printed = ''
    $skips = [System.Collections.Generic.List[string]]::new()
    $passes = 0
    foreach ($f in $r.Out, $r.Err) {
        if (Test-Path $f) {
            $txt = Get-Content -Raw $f
            if ($txt) {
                Write-Host $txt.TrimEnd()
                $printed += $txt.TrimEnd() + "`n"
                foreach ($m in [regex]::Matches($txt, '(?m)^\s*((?:SKIP|NOT RUN)\b[^\r\n]*)')) {
                    $skipped = $true
                    $line = $m.Groups[1].Value.Trim()
                    if (-not $skips.Contains($line)) { $skips.Add($line) }
                }
                $passes += [regex]::Matches($txt, '(?m)^\s*(?:PASS|ok)\b').Count
            }
        }
    }
    # Its count, the last count line of its own output (#10531), with no
    # check after it. What it wrote to its errors is no part of it: node's
    # warnings land there after the end. A line that is no check may follow
    # the count: a module the harness loaded can log from its own timers once
    # the checks are done (the site's setup-program lines, 28 Dec 2026).
    $endedOn = ''
    $c = [System.Text.RegularExpressions.Match]::Empty
    $afterCount = ''
    if (Test-Path $r.Out) {
        $own = @(Get-Content $r.Out | Where-Object { $_.Trim() })
        $endedOn = [string]($own | Select-Object -Last 1)
        for ($i = $own.Count - 1; $i -ge 0; $i--) {
            $m = [regex]::Match([string]$own[$i], $COUNT_LINE)
            if ($m.Success) {
                $c = $m
                if ($i -lt $own.Count - 1) { $afterCount = [string](@($own[($i + 1)..($own.Count - 1)] | Where-Object { $_ -match '^\s*(?:PASS|FAIL|ok|not ok)\b' }) | Select-Object -First 1) }
                break
            }
        }
    }
    $short = ''
    if (-not $timedOut -and $code -eq 0) {
        if (-not $c.Success) { $short = 'exited 0 before its count line, the last it prints: it ended on ' + $(if ($endedOn) { '"' + $endedOn.Trim() + '"' } else { 'nothing' }) }
        elseif ($afterCount) { $short = 'exited 0 with a check after its count line: "' + $afterCount.Trim() + '"' }
        elseif ([int]$c.Groups[2].Value -gt 0) { $short = 'exited 0 though its count says ' + $c.Groups[2].Value + ' failed' }
    }
    Write-StartLog ([ordered]@{ name = $t.Name; end = [DateTime]::UtcNow.ToString('o'); code = $code; secs = $secs; skipped = $skipped; skips = @($skips); passes = $passes })
    $path = $t.File.FullName
    if ($code -ne 0 -and $notJudged -contains $t.Name) {
        Write-Host ("::warning file={0}::harness {1} over a content build that is not of this checkout's inputs, so it is not judged here (Run-Gate.ps1 says why){2}" -f $path, $(if ($timedOut) { 'timed out after ' + $t.Clock + 's' } else { 'failed (exit ' + $code + ')' }), (Get-FailSaid $printed))
    }
    elseif ($timedOut) { Write-Host ("::error file={0}::harness timed out after {1}s and was killed" -f $path, $t.Clock) }
    elseif ($code -ne 0) { Write-Host ("::error file={0}::harness failed (exit {1}){2}" -f $path, $code, (Get-FailSaid $printed)) }
    elseif ($short) { Write-Host ("::error file={0}::harness {1}" -f $path, $short) }
    # -MeasuredSkips (#10734): what it left out here that its measured run ran.
    $newSkips = @()
    if ($code -eq 0 -and $measured.ContainsKey($t.Name)) { $newSkips = @($skips | Where-Object { @($measured[$t.Name]) -cnotcontains $_ }) }
    if ($newSkips.Count) { Write-Host ("::error file={0}::harness said on Linux what its measured run did not: {1}. A test helper it can load changed, and nothing ran this part. If the skip is meant, say so in the harness's own file: a harness whose file changes runs on Windows." -f $path, ($newSkips -join '; ')) }
    if ($left.Count) { Write-Host ("::error file={0}::harness left {1} process(es) running when it ended, now killed: {2}" -f $path, $left.Count, ($left -join ', ')) }
    [pscustomobject]@{ Name = $t.Name; Path = $path; Code = $code; TimedOut = $timedOut; Secs = $secs; Cpu = $cpu; Procs = $procs; Said = $printed; Clock = $t.Clock; Left = @($left); NewSkips = $newSkips; Short = $short }
}

# -Report (#5295): the checks a harness printed, one for each line starting
# PASS, FAIL, SKIP or NOT RUN, and when it failed with no FAIL line of its
# own, one failing check saying how it ended.
function Checks-Of($res) {
    $checks = New-Object System.Collections.Generic.List[object]
    foreach ($line in ($res.Said -split "`r?`n")) {
        $m = [regex]::Match($line, '^\s*(PASS|FAIL|SKIP|NOT RUN)\b[\s:]*(.*)$')
        if (-not $m.Success) { continue }
        $what = $m.Groups[2].Value.Trim()
        if (-not $what) { $what = '(a check with no name)' }
        $checks.Add([pscustomobject]@{ What = $what; Is = $m.Groups[1].Value })
    }
    $failedOwn = @($checks | Where-Object { $_.Is -eq 'FAIL' }).Count
    if ($res.Code -ne 0 -and -not $failedOwn) {
        $how = $(if ($res.TimedOut) { 'timed out after ' + $res.Clock + ' s and was killed' } else { 'ended with exit ' + $res.Code + ' and no FAIL line' })
        $tail = @($res.Said -split "`r?`n" | Where-Object { $_.Trim() } | Select-Object -Last 20) -join "`n"
        $checks.Add([pscustomobject]@{ What = 'the harness ' + $how; Is = 'FAIL'; Tail = $tail })
    }
    # Exit 0 short of its own end (#10531).
    if ($res.PSObject.Properties['Short'] -and $res.Short) {
        $tail = @($res.Said -split "`r?`n" | Where-Object { $_.Trim() } | Select-Object -Last 20) -join "`n"
        $checks.Add([pscustomobject]@{ What = 'the harness ' + $res.Short; Is = 'FAIL'; Tail = $tail })
    }
    # One named in -Unjudged (#11039): what it says failed is not this run's,
    # in the report as in the share's result. What it left running still is.
    if ($notJudged -contains $res.Name) {
        foreach ($c in $checks) { if ($c.Is -eq 'FAIL') { $c.Is = 'NOT JUDGED' } }
    }
    # What it left running fails it whatever it printed (#6056).
    if ($res.PSObject.Properties['Left'] -and @($res.Left).Count) {
        $checks.Add([pscustomobject]@{ What = ('the harness left {0} process(es) running when it ended: {1}' -f @($res.Left).Count, (@($res.Left) -join ', ')); Is = 'FAIL' })
    }
    if ($res.PSObject.Properties['NewSkips'] -and @($res.NewSkips).Count) {
        $checks.Add([pscustomobject]@{ What = ('the harness said on Linux what its measured run did not: ' + (@($res.NewSkips) -join '; ')); Is = 'FAIL' })
    }
    $checks
}
# XML 1.0 has no place for most control characters, which a harness's
# output can carry (a colour code, a stray byte), so they are left out.
function Xml-Text([string]$s) {
    [Security.SecurityElement]::Escape(([regex]::Replace($s, '[\x00-\x08\x0B\x0C\x0E-\x1F]', '')))
}
function Write-Report($results, $notRun) {
    $sb = New-Object System.Text.StringBuilder
    $all = 0; $bad = 0; $skip = 0; $unjudgedHere = 0; $time = 0.0
    $suites = New-Object System.Text.StringBuilder
    $rows = @(foreach ($res in $results) { $res }) + @(foreach ($n in $notRun) {
        [pscustomobject]@{ Name = $n; Code = -2; TimedOut = $false; Secs = 0; Said = ''; Clock = 0; NotRun = $true }
    })
    foreach ($res in $rows) {
        if ($res.PSObject.Properties['NotRun']) { $checks = @([pscustomobject]@{ What = 'the harness was not run, out of time'; Is = 'FAIL' }) }
        else { $checks = @(Checks-Of $res) }
        $f = @($checks | Where-Object { $_.Is -eq 'FAIL' }).Count
        $k = @($checks | Where-Object { $_.Is -in 'SKIP', 'NOT RUN' }).Count
        # A check that is not judged is written as skipped, with a mark of its
        # own, so nothing that reads the file takes it for one that passed.
        $u = @($checks | Where-Object { $_.Is -eq 'NOT JUDGED' }).Count
        $all += $checks.Count; $bad += $f; $skip += $k; $unjudgedHere += $u; $time += [double]$res.Secs
        [void]$suites.AppendFormat('  <testsuite name="{0}" tests="{1}" failures="{2}" skipped="{3}" time="{4}">', (Xml-Text $res.Name), $checks.Count, $f, ($k + $u), ([double]$res.Secs).ToString([Globalization.CultureInfo]::InvariantCulture)).Append("`n")
        foreach ($c in $checks) {
            $open = '    <testcase classname="{0}" name="{1}"' -f (Xml-Text $res.Name), (Xml-Text $c.What)
            if ($c.Is -eq 'PASS') { [void]$suites.Append($open + ' />' + "`n"); continue }
            if ($c.Is -eq 'FAIL') {
                $body = $(if ($c.PSObject.Properties['Tail']) { Xml-Text $c.Tail } else { '' })
                [void]$suites.Append($open + ">`n      <failure message=`"" + (Xml-Text $c.What) + "`">" + $body + "</failure>`n    </testcase>`n")
                continue
            }
            if ($c.Is -eq 'NOT JUDGED') { $open += ' notjudged="true"' }
            [void]$suites.Append($open + ">`n      <skipped message=`"" + (Xml-Text $c.What) + "`" />`n    </testcase>`n")
        }
        [void]$suites.Append("  </testsuite>`n")
    }
    [void]$sb.Append('<?xml version="1.0" encoding="utf-8"?>' + "`n")
    [void]$sb.AppendFormat('<testsuites name="harnesses" tests="{0}" failures="{1}" skipped="{2}" time="{3}">', $all, $bad, ($skip + $unjudgedHere), $time.ToString([Globalization.CultureInfo]::InvariantCulture)).Append("`n")
    [void]$sb.Append($suites.ToString())
    [void]$sb.Append("</testsuites>`n")
    $dir = Split-Path -Parent $Report
    if ($dir) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    [IO.File]::WriteAllText($Report, $sb.ToString(), (New-Object System.Text.UTF8Encoding $false))
    Write-Host ('report: {0} checks in {1} harnesses, {2} failed, {3} skipped, {4}in {5}' -f $all, $rows.Count, $bad, $skip, $(if ($unjudgedHere) { "$unjudgedHere not judged, " } else { '' }), $Report)
}

# Every harness, in one order every share agrees on: those in tests\ and in
# each product's tests folder (voice's among them since they moved from beside
# voice-server.js into voice\tests\), as scripts\dev\Harness-Files.ps1 lists
# and names them for the gate too.
. (Join-Path $PSScriptRoot 'Harness-Files.ps1')
$every = @(Get-Harnesses $Root)
$notJudged = @($Unjudged -split '[\s,]+' | Where-Object { $_ } | Select-Object -Unique)
if ($notJudged.Count) {
    $known = @{}; foreach ($t in $every) { $known[$t.Name] = $true }
    $unknown = @($notJudged | Where-Object { -not $known.ContainsKey($_) })
    if ($unknown.Count) { Write-Host ("::error::-Unjudged names no such harness here, so nothing was run: " + ($unknown -join ', ')); exit 2 }
}
if ($Only.Trim()) {
    $asked = @($Only -split '[\s,]+' | Where-Object { $_ } | Select-Object -Unique)
    $known = @{}; foreach ($t in $every) { $known[$t.Name] = $true }
    $unknown = @($asked | Where-Object { -not $known.ContainsKey($_) })
    if ($unknown.Count) { Write-Host ("::error::no such harness here, so nothing was run: " + ($unknown -join ', ')); exit 2 }
    # In the order asked (12 Nov 2026): Run-Gate.ps1 hands a share's names
    # longest first, so the longest start first and the share ends with
    # short ones beside each other, not with one long one alone.
    $byName = @{}; foreach ($t in $every) { $byName[$t.Name] = $t }
    $mine = @(foreach ($n in $asked) { $byName[$n] })
    $names = $(if ($mine.Count -le 20) { ': ' + (@($mine | ForEach-Object { $_.Name }) -join ', ') } else { '' })
    Write-Host ("the {0} harness(es) asked for, of the {1}, {2} s to run them in{3}" -f $mine.Count, $every.Count, $BudgetSeconds, $names)
} else {
    $mine = @(for ($i = 0; $i -lt $every.Count; $i++) { if (($i % $Of) -eq ($Shard - 1)) { $every[$i] } })
    Write-Host ("share {0} of {1}: {2} of the {3} harnesses, {4} s to run them in" -f $Shard, $Of, $mine.Count, $every.Count, $BudgetSeconds)
}

# The order they start in: those that share nothing first, in name order
# (with -Only, in the order asked), as many at once as -Throttle; then each
# one whose header says RUNS ALONE, or that the gate leaves out (#6088), with
# nothing else of this run beside it.
$offGate = Read-OffGate $Root
$order = @(foreach ($t in $mine) {
    $head = Head-Of $t.File.FullName
    $clock = Clock-Of $head
    [pscustomobject]@{ Name = $t.Name; File = $t.File; Clock = $clock; Alone = ((Alone-Of $head) -or $offGate.ContainsKey($t.Name)) }
})
$order = @(@($order | Where-Object { -not $_.Alone }) + @($order | Where-Object { $_.Alone }))
if ($Throttle -gt 1) {
    Write-Host ("{0} at a time; {1} run alone, after the rest" -f $Throttle, @($order | Where-Object { $_.Alone }).Count)
}

$clockAll = [Diagnostics.Stopwatch]::StartNew()
$cpuFirst = Read-Cpu; $cpuLast = $cpuFirst; $cpuAt = 0.0; $cpuPeak = 0.0
# The half-second reading that harnesses past -Share start from: $room is
# how many more of those may start before the next one.
$tickCpu = $cpuFirst; $tickAt = 0.0; $room = 0
$mostAtOnce = 0; $runningTime = 0.0
$results = @()
$notRun = @()
$running = New-Object System.Collections.ArrayList
$next = 0
while ($next -lt $order.Count -or $running.Count) {
    $now = $clockAll.Elapsed.TotalSeconds
    if ($now - $tickAt -ge 0.5) {
        $read = Read-Cpu
        $room = Idle-Cores $tickCpu $read
        $tickCpu = $read; $tickAt = $now
    }
    while ($next -lt $order.Count -and $running.Count -lt $Throttle) {
        $t = $order[$next]
        if ($running.Count -and ($t.Alone -or $running[0].T.Alone)) { break }
        $extra = $running.Count -ge $Share
        if ($extra -and $room -lt 1) { break }
        $next++
        if ($clockAll.Elapsed.TotalSeconds + $t.Clock -gt $BudgetSeconds) {
            $notRun += $t.Name
            Write-Host ("::error file={0}::not run, out of time: {1}s used of {2}s and its clock is {3}s" -f $t.File.FullName, [Math]::Round($clockAll.Elapsed.TotalSeconds), $BudgetSeconds, $t.Clock)
            continue
        }
        [void]$running.Add((Start-One $t))
        if ($extra) { $room-- }
        $mostAtOnce = [Math]::Max($mostAtOnce, $running.Count)
        if ($t.Alone) { break }
    }
    if (-not $running.Count) { continue }

    # Sleep until one of them ends or the nearest clock is up, whichever is
    # first, or the next reading when one more is waiting for a free core.
    $soonest = [double]::MaxValue
    foreach ($r in $running) { $soonest = [Math]::Min($soonest, $r.T.Clock * 1000 - $r.Sw.Elapsed.TotalMilliseconds) }
    if ($next -lt $order.Count -and $running.Count -lt $Throttle -and $running.Count -ge $Share) {
        $soonest = [Math]::Min($soonest, [Math]::Max(50, ($tickAt + 0.5 - $clockAll.Elapsed.TotalSeconds) * 1000))
    }
    $runningSince = $clockAll.Elapsed.TotalSeconds; $runningCount = $running.Count
    $tasks = [Threading.Tasks.Task[]]@($running | ForEach-Object { $_.Ended })
    $null = [Threading.Tasks.Task]::WaitAny($tasks, [int][Math]::Max(0, [Math]::Ceiling($soonest)))
    $runningTime += $runningCount * ($clockAll.Elapsed.TotalSeconds - $runningSince)

    foreach ($r in @($running)) {
        if ($r.P.HasExited) { $results += Finish-One $r $false; $running.Remove($r) }
        elseif ($r.Sw.Elapsed.TotalSeconds -ge $r.T.Clock) { $results += Finish-One $r $true; $running.Remove($r) }
    }
    if ($clockAll.Elapsed.TotalSeconds - $cpuAt -ge 10) {
        $now = Read-Cpu
        $cpuPeak = [Math]::Max($cpuPeak, (Busy-Between $cpuLast $now))
        $cpuLast = $now; $cpuAt = $clockAll.Elapsed.TotalSeconds
    }
}
$cpuAll = Busy-Between $cpuFirst (Read-Cpu)
$cpuPeak = [Math]::Max($cpuPeak, $cpuAll)

$failed = @($results | Where-Object { ($_.Code -ne 0 -and $notJudged -notcontains $_.Name) -or ($_.Short -and $notJudged -notcontains $_.Name) -or ($_.PSObject.Properties['Left'] -and @($_.Left).Count) -or @($_.NewSkips).Count } | ForEach-Object {
    if ($_.Code -ne 0 -and $notJudged -notcontains $_.Name) { if ($_.TimedOut) { $_.Name + ' (timed out)' } else { $_.Name } }
    elseif ($_.Short -and $notJudged -notcontains $_.Name) { $_.Name + ' (exit 0 short of its count)' }
    elseif (@($_.NewSkips).Count) { $_.Name + ' (skipped more than its measured run)' }
    else { $_.Name + ' (left ' + (@($_.Left) -join ', ') + ' running)' } })
$failedUnjudged = @($results | Where-Object { $_.Code -ne 0 -and $notJudged -contains $_.Name } | ForEach-Object { if ($_.TimedOut) { $_.Name + ' (timed out)' } else { $_.Name } })
Write-Host ''
Write-Host ('slowest: ' + ((@($results | Sort-Object Secs -Descending | Select-Object -First 10) | ForEach-Object { '{0} {1}s' -f $_.Name, $_.Secs }) -join ', '))
if ($onWindows) {
    Write-Host ('most processor: ' + ((@($results | Sort-Object Cpu -Descending | Select-Object -First 10) | ForEach-Object { '{0} {1}s' -f $_.Name, $_.Cpu }) -join ', '))
    Write-Host ('most processes: ' + ((@($results | Sort-Object Procs -Descending | Select-Object -First 10) | ForEach-Object { '{0} {1}' -f $_.Name, $_.Procs }) -join ', '))
    Write-Host ('processor used by all of them: {0}s in {1} processes' -f [Math]::Round(($results | Measure-Object Cpu -Sum).Sum), ($results | Measure-Object Procs -Sum).Sum)
}
Write-Host ('all of them, added up: {0}s, in {1}s' -f [Math]::Round(($results | Measure-Object Secs -Sum).Sum), [Math]::Round($clockAll.Elapsed.TotalSeconds))
Write-Host ('the machine''s {0} cores while they ran: {1}% busy on average, {2}% at most over 10 s' -f [Environment]::ProcessorCount, $cpuAll, $cpuPeak)
if ($Throttle -gt 1) {
    $avg = if ($clockAll.Elapsed.TotalSeconds -gt 0) { [Math]::Round($runningTime / $clockAll.Elapsed.TotalSeconds, 1) } else { 0 }
    Write-Host ('at once: {0} on average, {1} at most; {2} always, up to {3} into free cores' -f $avg, $mostAtOnce, $Share, $Throttle)
}
if ($notRun.Count) {
    Write-Host ''
    if ($Only.Trim()) { Write-Host ("{0} harness(es) not run, out of the {1} s; name fewer in one run: {2}" -f $notRun.Count, $BudgetSeconds, ($notRun -join ', ')) }
    else { Write-Host ("{0} harness(es) not run, out of this share's {1} s; nightly.yml needs another share: {2}" -f $notRun.Count, $BudgetSeconds, ($notRun -join ', ')) }
}
if ($failedUnjudged.Count) {
    Write-Host ''
    Write-Host ("{0} content check(s) failed over a content build that is not of this checkout's inputs, not judged here: {1}" -f $failedUnjudged.Count, ($failedUnjudged -join ', '))
}
if ($failed.Count) {
    Write-Host ''
    Write-Host ("{0} harness(es) failed: {1}" -f $failed.Count, ($failed -join ', '))
}
$reportBad = $false
# Concurrent harnesses share this checkout. Report a lasting change against
# the share, and leave the files available to diagnose where it came from.
$rootAfter = Get-RootEntries $Root
$rootDirty = @(
    foreach ($name in ($rootAfter.Keys | Sort-Object)) {
        if (-not $rootBefore.ContainsKey($name)) { "$name (added)" }
        elseif ($rootAfter[$name] -ne $rootBefore[$name]) { "$name (modified)" }
    }
    foreach ($name in ($rootBefore.Keys | Sort-Object)) {
        if (-not $rootAfter.ContainsKey($name)) { "$name (removed)" }
    }
)
$reportRows = $results
if ($rootDirty.Count) {
    $rootFailure = 'the harness share changed the repository root: ' + ($rootDirty -join ', ')
    Write-Host ('::error::' + $rootFailure)
    $reportRows += [pscustomobject]@{
        Name = 'harness share root audit'; Code = 1; TimedOut = $false; Secs = 0
        Said = 'FAIL  ' + $rootFailure; Clock = 0
    }
}
if ($Report) { Write-Report $reportRows $notRun }
if ($Summary) {
    & (Join-Path $PSScriptRoot 'Merge-HarnessReports.ps1') -Path $Report -Expect 1 -Summary $Summary -Title $Title
    if ($LASTEXITCODE -ne 0) { $reportBad = $true; Write-Host '::error::the report could not be written to the run''s summary' }
}
if ($failed.Count -or $notRun.Count -or $reportBad -or $rootDirty.Count) { exit 1 }
if ($failedUnjudged.Count) { Write-Host 'every harness judged here passed' } else { Write-Host 'every harness passed' }
exit 0
