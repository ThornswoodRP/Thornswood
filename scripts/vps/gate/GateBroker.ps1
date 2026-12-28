<#
  GateBroker.ps1

  The deploy gate's broker (#2841). The task "Thornswood Gate" runs it as
  SYSTEM from boot, out of C:\Thornswood-Gate, which only SYSTEM and
  Administrators may change (scripts\deploy\Install-Gate.ps1 puts it there
  and registers the task).

  It listens on the named pipe \\.\pipe\thornswood-gate, which only the
  thornswood-deploy account (its forced command, Gate.ps1) and SYSTEM may
  open, and which is closed to every other machine. Each connection hands it
  one line. It holds the line to GateRules.ps1, the copy installed beside
  it, and to main's own scripts/vps/gate/verbs.json once it has fetched main
  (Patrick's A, 30 Oct 2026: a merged verb needs no install on the box, since
  main's scripts already run as Administrator), and never to anything the
  caller sent along, then:

    1. brings its own checkout, C:\Thornswood-Gate\repo, to the tip of
       main on GitHub, read with a key that may only read the repository
       (a deploy key). What runs is main as it is now, or for a live verb
       the commit of main Patrick gave his word for: a verb cannot name a
       branch, a file, or a commit that is not on main;
    2. runs the verb's script from that checkout with PowerShell 7, with the
       verb's fixed words and the parameters the line gave, each held to its
       rule. A live verb (verbs.json "build") runs only from the exact
       commit the line named with -Build, the build on Patrick's live Main
       card. When main has moved past it since he answered, the checkout
       goes to that commit, once it is shown to be on main, and the verb
       runs from there, held to that commit's own verbs.json; a commit that
       is not on main is refused (Ops #379: the merge queue moved main
       between his answer and the run, twice on 15 Nov, and his yes could
       never run). It never runs a commit he did not name. Any other verb
       runs from main as it is, or, when its line names a commit with -Commit,
       from that commit in the same way, so a box-step card's yes is not
       outrun by a merge between the card and the run (#5620). The script
       reaches the
       box the way it does from One, as
       Administrator over ssh, here over loopback with the gate's own key
       (from="127.0.0.1", thornswood-gate), because the deploy scripts'
       box halves need administrator (the ops repo's DEPLOY-IDENTITIES.md,
       section 2a);
    3. sends every line the script prints back as it comes, the files of a
       verb that writes some (Get-Logs, Rebuild-ContentTables), and its exit
       code.

  HANDOVER (#5178). A ping names the copies loaded when the broker started.
  When an update replaces them, finish the current read and close both
  listeners before answering. Other callers already in line for the same
  plain Update-Gate share its result. Each still checks the new broker's
  files before asking for its own verb. A pinned request cannot join.

  TURNS (#6242). The pipe above runs one verb at a time, in the order its
  callers came. It takes every caller as it comes, whatever runs: a lane of
  this process (-Lane accept) listens on it at all times and puts each
  caller in line, telling one that has to wait what runs and how many wait
  before it, and the broker runs the line one caller after another. A
  caller that went away before its turn has nothing run for it.
  WHY. Until 30 Nov 2026 the pipe had one instance, which the broker made
  again only after a run ended, and Gate.ps1 gives up connecting after 20
  seconds. So a Deploy-DevGamemode, Load-Test or Rebuild-ContentTables
  asked from the cloud while the deploy agent's content build ran (about
  six minutes after each merge to main) was refused, not run after it.

  A TRIAL STEPS BEHIND A RELEASE'S BUILD (#10053). Build-Content -Stations
  measures the crafting stations for a pull request, takes about 20 minutes,
  and no release waits for it. When its turn comes while a release waits for
  its content build (main's, or a hotfix's), it steps behind that build, is
  told so, and has the next turn once that build's has ended. It is held to
  the same question again then, so a newer ask goes before it too. What a
  release waits for is read in two places: the callers in line here, and,
  because the deploy agent brings its asks here one at a time, the newest
  Deployments to Content on GitHub that have no status yet. When GitHub does
  not say, the trial is refused with that reason: whether it would hold up a
  release is then not known.
  WHY. On 22 Dec 2026 a trial came 11 seconds after main asked for its build,
  while a queued merge's build ran. The agent could bring main's ask here only
  a minute after that build ended, behind the trial, so the release waited 18
  minutes for a measurement.
  A LIMITED MEASUREMENT IS A TRIAL TOO (#7624). Build-Content -Limited builds
  main a second time to compare the two accounts, and no release waits for
  it. Until 27 Dec 2026 it counted as a release's own build here, so it gave
  way to nothing: on 29 Nov 2026 one held this lane for 43 minutes and a Dev
  release's build waited behind it.
  A MERGE GROUP WAITS TOO, AND A RUNNING TRIAL GIVES WAY (#9130). A merge
  group's checks wait for the box's build of that merge (#6879), so the build
  of a merge the queue holds now goes before a trial as a release's does: its
  ask on GitHub, while its commit heads a branch of the merge queue, and its
  caller in line here. A trial that runs when a release's build, or such a
  merge's, comes into line here is ended with everything it started, told
  why, and has the next turn once that build has ended; it starts again from
  the beginning, since it keeps nothing until its end. The line is looked at
  every five seconds while it runs.
  WHY. On 23 Dec 2026 a trial took the lane at 12:15 PM Mountain and held it
  for 45 minutes. Four queued merges' builds waited behind it, a merge group
  waited 50 minutes for its build and was dropped from the queue, and the
  build at the head of that line was refused three seconds after its turn
  came, its group having left the queue meanwhile.
  WHAT IS LEFT. The agent says in_progress on GitHub a moment before it
  connects here. A trial whose turn comes inside that moment sees an ask that
  is taken and no caller for it, as it does while a finished build is put up,
  and runs; once the agent's caller is in line, it gives way as above.

  TWO LANES (#6231). Beside that pipe the read lane listens on \\.\pipe\thornswood-gate-read, in a
  runspace of this same process, with a checkout of its own,
  C:\Thornswood-Gate\repo-read. It answers a ping, saying what the
  other lane runs, and runs a verb main's verbs.json marks onlyReads, one
  read at a time. Any other line it answers with @CHANGE and what the other
  lane runs, and Gate.ps1 takes the line there. The deploy agent (Gate.cs)
  asks the first pipe for everything, and takes its turn there.
  The read pipe takes its callers in turn the same way as the first one
  (a lane of its own, -Lane readaccept): a caller that comes while a read
  runs is told what runs and how many wait before it, and is answered when
  its turn comes.
  WHY. Until 13 Dec 2026 the read lane made its pipe again only after a
  read ended, so any caller, a ping or a verb that changes the box included
  (every line goes to this pipe first), that came while a read ran was
  refused after Gate.ps1's 20 seconds. Measured 13 Dec 18:20-18:35 UTC in
  the ops repository's Box runs: a Read-SessionLogs held the read lane from
  18:23:06 to 18:24:38 and three Box runs asked at 18:23:07, 18:23:18 and
  18:23:22 were each refused 21 seconds later; another held it from
  18:28:14 to 18:30:02 and the three asked inside that time were refused
  the same way. Every run asked while no read ran answered.
  WHY. Measured 15 Nov 2026: all 30 Box-Runs refused that day with "the
  gate broker did not answer in 20 seconds" asked while a Build-Content run
  held this pipe, the one the deploy agent starts for each merge to main's
  Content deployment (about six minutes each); every run that answered
  asked between two of them, or within 20 seconds of one's end. A ping and
  a log read waited behind a build they have nothing to do with, past
  Gate.ps1's 20 seconds, so on a day of merges the box could not be read.

  A run that outlives its verb's timeoutMinutes is ended, with its whole
  process tree. A caller that goes away does not end the run: a deploy
  stopped half way through a swap is worse than one nobody watched end, and
  the log says how it ended.

  THE RECORD. C:\Thornswood-Gate\log\gate.log, one line per request: when,
  the line, main's commit, the exit code and how long it took; a read
  lane's line says "read" after its run's id. Each run's whole output is
  runs\<id>\output.txt; the newest 30 runs are kept.

  PowerShell 7 (pwsh), which its task starts since #5356 (Update-Gate.ps1).
#>
# -Lane and -Shared are this file's own: the change lane starts the read
# lane and the lanes that take each one's callers with them (TURNS and TWO
# LANES above). The task passes neither.
param([string]$Root = 'C:\Thornswood-Gate', [ValidateSet('change', 'read', 'accept', 'readaccept')][string]$Lane = 'change', [hashtable]$Shared = $null)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
. (Join-Path $Root 'GateRules.ps1')

$Cfg = [IO.File]::ReadAllText((Join-Path $Root 'gate.json')) | ConvertFrom-Json
# Each lane its own checkout, so a read never finds the files of a build
# being thrown away under it.
$Repo = Join-Path $Root $(if ($Lane -eq 'read') { 'repo-read' } else { 'repo' })
$PipeName = if ($Lane -eq 'read' -or $Lane -eq 'readaccept') { 'thornswood-gate-read' } else { 'thornswood-gate' }
$LaneTag = if ($Lane -eq 'read') { ' read' } else { '' }
# What the lanes share: whether the process is handing over, what the change
# lane runs now (a ping says it), the callers in line for it, how many
# callers it has taken and not yet answered (Owed, under TurnLock), the same
# three for the read lane (ReadHolds, ReadLine, ReadOwed), how many trials
# stand behind a release's build (Behind), and one lock for gate.log.
if (-not $Shared) { $Shared = [hashtable]::Synchronized(@{ Stop = $false; Draining = $false; Holds = ''; Owed = 0; TurnLock = (New-Object object); Line = (New-Object 'Collections.Concurrent.BlockingCollection[object]'); Behind = 0; ReadHolds = ''; ReadOwed = 0; ReadLine = (New-Object 'Collections.Concurrent.BlockingCollection[object]'); LogLock = (New-Object object) }) }
# One change to Owed (or ReadOwed), under its lock; returns what it was before.
function Step-Owed([int]$By, [string]$Key = 'Owed') {
    [Threading.Monitor]::Enter($Shared.TurnLock)
    try { $was = [int]$Shared[$Key]; $Shared[$Key] = $was + $By; return $was }
    finally { [Threading.Monitor]::Exit($Shared.TurnLock) }
}
$Runs = Join-Path $Root 'runs'
$LogDir = Join-Path $Root 'log'
foreach ($d in $Runs, $LogDir) { if (-not (Test-Path -LiteralPath $d)) { New-Item -ItemType Directory -Path $d -Force | Out-Null } }
$Utf8 = New-Object Text.UTF8Encoding($false)

# git reads the repository with the deploy key only, the GitHub host keys
# pinned at install, and no config of any account's.
$env:GIT_SSH_COMMAND = ('"' + $Cfg.ssh + '" -F none -i "' + (Join-Path $Root 'keys\github_ed25519') + '" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="' + (Join-Path $Root 'keys\github_known_hosts') + '"').Replace('\', '/')
$env:GIT_TERMINAL_PROMPT = '0'
$env:THORNSWOOD_GATE = '1'
# The GitHub CLI Install-Gate pinned, first on the verbs' PATH, for the Ship
# verbs' signing (Ship-OnBox.ps1). It holds no sign in: a run that needs
# GitHub brings its own short token.
# The read lane runs in the change lane's process, which has done this.
if ($Lane -eq 'change' -and $Cfg.PSObject.Properties['gh'] -and $Cfg.gh) { $env:PATH = (Split-Path -Parent ([string]$Cfg.gh)) + ';' + $env:PATH }

# Both lanes write it, so one at a time.
function Log([string]$m) {
    [Threading.Monitor]::Enter($Shared.LogLock)
    try { [IO.File]::AppendAllText((Join-Path $LogDir 'gate.log'), ((Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ') + ' ' + $m + "`r`n"), $Utf8) }
    finally { [Threading.Monitor]::Exit($Shared.LogLock) }
}

# The pipe, for thornswood-deploy and SYSTEM, and for no other machine.
# Windows itself refuses every other machine: the pipe is made with
# PIPE_REJECT_REMOTE_CLIENTS, which .NET's own constructor does not set, so
# it is made here and handed to .NET. Its access list allows SYSTEM and the
# deploy account and denies nothing. Until 30 Oct it denied NETWORK
# (S-1-5-2) to keep other machines out, but sshd logs a key in as a network
# logon, which puts NETWORK in thornswood-deploy's token too, and a deny
# beats an allow: the first ping through the gate was "Access to the path
# is denied". FILE_FLAG_FIRST_PIPE_INSTANCE: nothing else may hold the name
# first. The pipe that runs one verb at a time has as many instances as
# callers in line (TURNS above): the first is made with that flag, and the
# lane that takes callers makes the next before it hands one on, so the
# name is never free while the broker runs. Making another instance needs
# FILE_CREATE_PIPE_INSTANCE, which the access list gives SYSTEM alone.
$GatePipeCode = @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
namespace ThornswoodGate {
    public static class Pipe {
        [StructLayout(LayoutKind.Sequential)]
        struct SecurityAttributes { public int Length; public IntPtr Descriptor; public int Inherit; }
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern IntPtr CreateNamedPipeW(string name, uint openMode, uint pipeMode, uint instances, uint outSize, uint inSize, uint timeout, ref SecurityAttributes sa);
        const uint Duplex = 0x3, FirstInstance = 0x80000, Overlapped = 0x40000000, RejectRemote = 0x8;
        public static IntPtr Create(string name, byte[] descriptor, uint instances, bool first) {
            GCHandle pinned = GCHandle.Alloc(descriptor, GCHandleType.Pinned);
            try {
                SecurityAttributes sa = new SecurityAttributes();
                sa.Length = Marshal.SizeOf(typeof(SecurityAttributes));
                sa.Descriptor = pinned.AddrOfPinnedObject();
                IntPtr h = CreateNamedPipeW(@"\\.\pipe\" + name, Duplex | (first ? FirstInstance : 0u) | Overlapped, RejectRemote, instances, 4096, 4096, 0, ref sa);
                if (h == new IntPtr(-1)) { throw new Win32Exception(Marshal.GetLastWin32Error()); }
                return h;
            } finally { pinned.Free(); }
        }
    }
}
'@
# -Instances 255 is PIPE_UNLIMITED_INSTANCES; every instance of one name is
# made with the same number.
function New-GatePipe([string]$Name = 'thornswood-gate', [uint32]$Instances = 1, [bool]$First = $true) {
    if (-not ('ThornswoodGate.Pipe' -as [type])) { Add-Type -TypeDefinition $GatePipeCode }
    $sec = New-Object IO.Pipes.PipeSecurity
    $sec.AddAccessRule((New-Object IO.Pipes.PipeAccessRule((New-Object Security.Principal.SecurityIdentifier('S-1-5-18')), [IO.Pipes.PipeAccessRights]::FullControl, [Security.AccessControl.AccessControlType]::Allow)))
    $sec.AddAccessRule((New-Object IO.Pipes.PipeAccessRule((New-Object Security.Principal.SecurityIdentifier([string]$Cfg.deploySid)), [IO.Pipes.PipeAccessRights]::ReadWrite, [Security.AccessControl.AccessControlType]::Allow)))
    # The account that makes the pipe's next instance needs
    # FILE_CREATE_PIPE_INSTANCE on it. On the box that is SYSTEM, above. A
    # broker run as another account (tests\test-6242-gate-turns.ps1 runs the
    # real one as the runner's) holds the same right for itself, or its
    # second instance is refused; it lets no other account in.
    $self = [Security.Principal.WindowsIdentity]::GetCurrent().User
    if ($self.Value -ne 'S-1-5-18') { $sec.AddAccessRule((New-Object IO.Pipes.PipeAccessRule($self, [IO.Pipes.PipeAccessRights]::FullControl, [Security.AccessControl.AccessControlType]::Allow))) }
    $handle = New-Object Microsoft.Win32.SafeHandles.SafePipeHandle([ThornswoodGate.Pipe]::Create($Name, $sec.GetSecurityDescriptorBinaryForm(), $Instances, $First), $true)
    return (New-Object IO.Pipes.NamedPipeServerStream([IO.Pipes.PipeDirection]::InOut, $true, $false, $handle))
}

# Sending to a caller that may have gone: once a write fails, the run goes
# on and only the record keeps what it said.
$script:Writer = $null
$script:Gone = $false
$script:Transcript = $null
function Send([string]$m) {
    if ($script:Transcript) { [IO.File]::AppendAllText($script:Transcript, ($m + "`r`n"), $Utf8) }
    if ($script:Gone) { return }
    try { $script:Writer.WriteLine($m) } catch { $script:Gone = $true }
}

# A short program's lines, its errors among them, and its exit code. The
# exit code decides, not a line on stderr, so 'Continue' holds here alone
# (under Windows PowerShell, which ran the broker until #5356, such a line
# under 'Stop' ended the script before the exit code was read, 29 Oct).
function Invoke-Short([string]$File, [string[]]$Words) {
    $ErrorActionPreference = 'Continue'
    $o = @(& $File @Words 2>&1 | ForEach-Object { "$_" })
    return [pscustomobject]@{ Out = $o; Code = $LASTEXITCODE }
}

# A child the gate ends, with everything it started: its own tree, and the
# limited run's scheduled task (scripts/mods/OnBox.ps1, THE LIMITED RUN),
# which runs outside that tree and whose own run would have taken it away
# had it ended by itself. Only the change lane runs a content tool, so a
# limited run left when its child is ended is that child's.
function Stop-Child($Process) {
    Invoke-Short "$env:SystemRoot\System32\taskkill.exe" @('/T', '/F', '/PID', [string]$Process.Id) | Out-Null
    $Process.WaitForExit(30000) | Out-Null
    if ($Lane -ne 'change') { return }
    foreach ($t in @(Get-ScheduledTask -TaskName 'Thornswood Limited Build' -ErrorAction SilentlyContinue)) {
        try { Stop-ScheduledTask -InputObject $t -ErrorAction Stop } catch { <# one not running cannot be stopped; it is taken away next #> }
        Unregister-ScheduledTask -InputObject $t -Confirm:$false
        Send '| and the limited run it had started'
    }
}

# One program to its end, its output sent line by line as it comes and its
# errors after it. Returns its exit code; -1 when it outlived $Minutes and
# was ended with everything it started.
function Invoke-Child([string]$File, [string[]]$Words, [string]$Dir, [double]$Minutes, [scriptblock]$Yield = $null) {
    $script:Yielded = ''
    $si = New-Object Diagnostics.ProcessStartInfo
    $si.FileName = $File
    $si.Arguments = Join-ThornswoodGateArgs $Words
    $si.WorkingDirectory = $Dir
    $si.UseShellExecute = $false
    $si.CreateNoWindow = $true
    $si.RedirectStandardInput = $true
    $si.RedirectStandardOutput = $true
    $si.RedirectStandardError = $true
    $si.StandardOutputEncoding = $Utf8
    $si.StandardErrorEncoding = $Utf8
    # How long each child ran goes in gate.log, so a run that was slow says
    # which step it waited on (#8859: a checkout once took 35 s where it
    # takes 2 to 3, and nothing said which of its git steps was slow).
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $p = [Diagnostics.Process]::Start($si)
    # Nothing on its input: a script that would ask a question reads the end.
    $p.StandardInput.Close()
    $errs = $p.StandardError.ReadToEndAsync()
    $until = (Get-Date).AddMinutes($Minutes)
    $next = $p.StandardOutput.ReadLineAsync()
    # The clock is read on every pass, a line or no line: a verb that prints
    # at least once a second never left the read without a line, so it was
    # never stopped and held the pipe for as long as it ran (#4868).
    $looked = [Diagnostics.Stopwatch]::StartNew()
    while ($true) {
        if ((Get-Date) -gt $until) {
            Send ('| the gate ended it: it ran past its ' + $Minutes + ' minutes')
            Stop-Child $p
            Log ('STEP ' + (Get-ThornswoodGateStepName $File $Words) + ' ended -1, past its ' + $Minutes + ' minutes, after ' + $clock.ElapsedMilliseconds + ' ms')
            return -1
        }
        # A trial gives the lane to a build a release or a merge group waits
        # for (#9130), looked for every five seconds.
        if ($Yield -and $looked.Elapsed.TotalSeconds -ge 5) {
            $looked.Restart()
            $to = & $Yield
            if ($to) {
                Send ('| the gate ended it: ' + $to + ' goes first')
                Stop-Child $p
                Log ('STEP ' + (Get-ThornswoodGateStepName $File $Words) + ' ended -2, for ' + $to + ', after ' + $clock.ElapsedMilliseconds + ' ms')
                $script:Yielded = $to
                return -2
            }
        }
        if ($next.Wait(1000)) {
            if ($null -eq $next.Result) { break }
            Send ('| ' + $next.Result)
            $next = $p.StandardOutput.ReadLineAsync()
        }
    }
    $p.WaitForExit()
    if ($errs.Wait(30000)) { foreach ($e in @($errs.Result -split "\r?\n" | Where-Object { $_.Trim() })) { Send ('| ' + $e) } }
    Log ('STEP ' + (Get-ThornswoodGateStepName $File $Words) + ' ended ' + $p.ExitCode + ' after ' + $clock.ElapsedMilliseconds + ' ms')
    return $p.ExitCode
}

# Main fetched from GitHub, its tip as refs/remotes/origin/main. Returns the
# commit, or '' with what went wrong sent. Nothing is checked out: a line the
# read lane hands on is run from the change lane's own checkout, so the read
# lane checks out only for a verb it runs itself (#8859).
function Update-Main {
    $git = [string]$Cfg.git
    # The first run clones, as SYSTEM, so the checkout is SYSTEM's own and
    # git's ownership check never stops a later run.
    if (-not (Test-Path -LiteralPath (Join-Path $Repo '.git'))) {
        if (Test-Path -LiteralPath $Repo) { Remove-Item -LiteralPath $Repo -Recurse -Force }
        $c = Invoke-Child $git @('clone', '--quiet', '--depth', '1', '--no-tags', '--branch', 'main', ([string]$Cfg.remote), $Repo) $Root 20
        if ($c -ne 0) { Send ('| git clone ended ' + $c + ', so main could not be read'); return '' }
    }
    foreach ($step in @(
        # The checkout's origin is gate.json's remote, which Update-Gate.ps1
        # keeps to the name GitHub gives the repository now: the deploy agent
        # and Ship read owner/name from this origin, and a clone made before
        # the move to ThornswoodRP kept the old one (#5184).
        @('-C', $Repo, 'remote', 'set-url', 'origin', ([string]$Cfg.remote)),
        @('-C', $Repo, 'fetch', '--quiet', '--depth', '1', '--no-tags', 'origin', '+refs/heads/main:refs/remotes/origin/main'))) {
        $c = Invoke-Child $git $step $Root 10
        if ($c -ne 0) { Send ('| git ' + $step[2] + ' ended ' + $c + ', so main could not be read'); return '' }
    }
    $o = Invoke-Short $git @('-C', $Repo, 'rev-parse', 'refs/remotes/origin/main')
    if ($o.Code -ne 0 -or ($o.Out -join '') -notmatch '^[0-9a-f]{40}$') { return '' }
    return ($o.Out -join '')
}

# The checkout moved to one fetched commit, with its submodules. Returns
# $true, or $false with what went wrong sent.
function Set-Checkout([string]$Commit) {
    $git = [string]$Cfg.git
    $steps = @(
        @('-C', $Repo, 'checkout', '--quiet', '--force', '--detach', $Commit),
        @('-C', $Repo, 'clean', '-ffdxq'))
    # A checkout moves its submodules only when told to, so a fetched
    # engine\skymp stayed at the pin before and every verb's freshness
    # check refused the checkout once main moved the pin (31 Oct, b21c4eb9
    # left behind by befb8364). This brings each fetched submodule to the
    # commit main pins; one never fetched here stays unfetched. Each
    # fetched one is first pointed at the address main's .gitmodules gives
    # it, so a moved fork is fetched under its new name (#5184).
    # Both steps touch only a submodule fetched here, whose url is in the
    # checkout's own config. With none, they change nothing and were two
    # thirds of each checkout's time on a busy Windows runner, 2.8 s of 4.1 s
    # (#8859), so they run only when there is one.
    $fetched = Invoke-Short $git @('-C', $Repo, 'config', '--local', '--get-regexp', '^submodule\..*\.url$')
    if ($fetched.Code -eq 0) {
        $steps += ,@('-C', $Repo, 'submodule', 'sync', '--quiet')
        $steps += ,@('-C', $Repo, 'submodule', 'update', '--checkout', '--force', '--depth', '1')
    }
    foreach ($step in $steps) {
        $c = Invoke-Child $git $step $Root 10
        if ($c -ne 0) { Send ('| git ' + $step[2] + ' ended ' + $c + ' on ' + $Commit); return $false }
    }
    $o = Invoke-Short $git @('-C', $Repo, 'rev-parse', 'HEAD')
    return ($o.Code -eq 0 -and ($o.Out -join '') -ceq $Commit)
}

# One file of a fetched commit, written to $Path byte for byte, without
# checking the commit out. Returns $true, or $false with what went wrong sent.
function Save-CommitFile([string]$Commit, [string]$File, [string]$Path) {
    $si = New-Object Diagnostics.ProcessStartInfo
    $si.FileName = [string]$Cfg.git
    $si.Arguments = Join-ThornswoodGateArgs @('-C', $Repo, 'cat-file', 'blob', ($Commit + ':' + $File))
    $si.WorkingDirectory = $Root
    $si.UseShellExecute = $false
    $si.CreateNoWindow = $true
    $si.RedirectStandardOutput = $true
    $si.RedirectStandardError = $true
    $p = [Diagnostics.Process]::Start($si)
    $errs = $p.StandardError.ReadToEndAsync()
    $out = New-Object IO.MemoryStream
    $p.StandardOutput.BaseStream.CopyTo($out)
    $p.WaitForExit()
    if ($p.ExitCode -ne 0) { Send ('| git cat-file ended ' + $p.ExitCode + ' for ' + $File + ' at ' + $Commit + ': ' + $errs.Result.Trim()); return $false }
    [IO.File]::WriteAllBytes($Path, $out.ToArray())
    return $true
}

# The checkout moved to the commit of main a live line named, when main has
# moved past it since Patrick answered (Ops #379). The commit must be on main:
# main's last 300 commits are fetched and the named one must be among their
# ancestors, or nothing moves. Returns the commit checked out, or '' with the
# reason sent.
function Use-NamedBuild([string]$Build) {
    $git = [string]$Cfg.git
    $c = Invoke-Child $git @('-C', $Repo, 'fetch', '--quiet', '--deepen=300', '--no-tags', 'origin', '+refs/heads/main:refs/remotes/origin/main') $Root 10
    if ($c -ne 0) { Send ('| git fetch ended ' + $c + ', so it is not known whether ' + $Build + ' is on main'); return '' }
    $on = Invoke-Short $git @('-C', $Repo, 'merge-base', '--is-ancestor', $Build, 'refs/remotes/origin/main')
    if ($on.Code -ne 0) { Send ('| ' + $Build + ' is not one of main''s last 300 commits'); return '' }
    if (-not (Set-Checkout $Build)) { return '' }
    return $Build
}

# A file the verb wrote, in pieces small enough for one line each.
function Send-File([string]$Path, [string]$Name) {
    $bytes = [IO.File]::ReadAllBytes($Path)
    $b64 = [Convert]::ToBase64String($bytes)
    for ($i = 0; $i -lt $b64.Length; $i += 3000) { Send ('@FILE ' + $Name + ' ' + $b64.Substring($i, [Math]::Min(3000, $b64.Length - $i))) }
    $sha = [BitConverter]::ToString((New-Object Security.Cryptography.SHA256Managed).ComputeHash($bytes)).Replace('-', '').ToLowerInvariant()
    Send ('@FILEEND ' + $Name + ' ' + $sha)
}

# How the gate asks GitHub: the repository's API and the headers. gate.json
# names no api on the box; a harness names its own. The repository is
# public, so this carries no sign in.
function Get-GateApi {
    if ($Cfg.PSObject.Properties['api']) { return [string]$Cfg.api }
    if ([string]$Cfg.remote -match '^ssh://git@ssh\.github\.com:443/([A-Za-z0-9-]+/[A-Za-z0-9._-]+?)(?:\.git)?$') { return 'https://api.github.com/repos/' + $Matches[1] }
    throw ('gate.json''s remote is no GitHub repository: ' + $Cfg.remote)
}
$GateAsk = @{ UseBasicParsing = $true; TimeoutSec = 30; Headers = @{ 'User-Agent' = 'thornswood-gate'; Accept = 'application/vnd.github+json' } }

# The commits of the merge groups the queue holds now. Throws when GitHub does
# not answer.
function Get-QueueHeads {
    return @(Get-ThornswoodGateQueueHeads (Invoke-RestMethod @GateAsk -Uri ((Get-GateApi) + '/git/matching-refs/heads/gh-readonly-queue/main/')))
}

# What a caller in line here asks for that goes before a trial, in words, or
# '' when none does: a release's content build, or the build of a merge the
# queue holds, $Heads (#9130). A queued merge's build whose group has left
# the queue is refused unbuilt, so it holds nothing up.
function Get-LineBuildWait([string[]]$Heads) {
    foreach ($t in $Shared.Line.ToArray()) {
        if ($t.Read.Status -ne 'RanToCompletion') { continue }
        $line = Read-RequestLine $t.Read.Result
        $part = Get-ThornswoodGateContentPart $line
        if ($part -ceq 'release') { return 'the content build a release waits for, which is in line here' }
        if ($part -ceq 'queued' -and $Heads -ccontains (Get-ThornswoodGateQueuedCommit $line)) { return 'the content build of a merge the merge queue holds, which is in line here' }
    }
    return ''
}

# What goes before a trial, in words, or '' when nothing does (A TRIAL STEPS
# BEHIND above): a content build a release or a merge group waits for.
# GitHub is asked before the line is read, so an ask the agent takes between
# the two is seen in line. Throws when GitHub does not answer.
function Get-ReleaseWait {
    $api = Get-GateApi
    $heads = Get-QueueHeads
    $asks = Invoke-RestMethod @GateAsk -Uri ($api + '/deployments?environment=Content&per_page=100')
    foreach ($d in @(Get-ThornswoodGateReleaseAsks $asks $heads)) {
        $said = Invoke-RestMethod @GateAsk -Uri ($api + '/deployments/' + [long]$d.id + '/statuses?per_page=1')
        if (-not @($said | Where-Object { $_.state }).Count) {
            $p = $d.payload
            if ($p -is [string]) { try { $p = $p | ConvertFrom-Json } catch { $p = $null } }
            $what = if ($p -and $p.queued) { 'the content build of a merge the merge queue holds' } else { 'the content build a release asked for' }
            return ($what + ' (Deployment ' + [long]$d.id + '), which the deploy agent has yet to bring here')
        }
    }
    return (Get-LineBuildWait $heads)
}

# While a trial runs: what in line goes before it, or ''. The queue's heads
# are read from GitHub at most every 30 seconds, and only while a queued
# merge's build is in line; when GitHub does not answer, that build goes
# first, since a merge group may be waiting for it.
function Get-YieldTo {
    $queuedInLine = $false
    foreach ($t in $Shared.Line.ToArray()) {
        if ($t.Read.Status -ne 'RanToCompletion') { continue }
        $part = Get-ThornswoodGateContentPart (Read-RequestLine $t.Read.Result)
        if ($part -ceq 'release') { return 'the content build a release waits for, which is in line here' }
        if ($part -ceq 'queued') { $queuedInLine = $true }
    }
    if (-not $queuedInLine) { return '' }
    if (-not $script:HeadsAt -or ((Get-Date) - $script:HeadsAt).TotalSeconds -ge 30) {
        try { $script:Heads = @(Get-QueueHeads) } catch { return ('the content build of a merge the merge queue may hold, which is in line here (GitHub did not say which merges it holds: ' + $_.Exception.Message + ')') }
        $script:HeadsAt = Get-Date
    }
    return (Get-LineBuildWait $script:Heads)
}

# The line a caller's request holds, or $null when it is not one LINE.
function Read-RequestLine([string]$First) {
    if ($First -notmatch '^LINE ([A-Za-z0-9+/=]{0,1200})$') { return $null }
    try { return $Utf8.GetString([Convert]::FromBase64String($Matches[1])) } catch { return $null }
}

# Stop accepting connections before an updater can send its follow-up ping.
# The read worker can already be inside a long read. Finish it before the
# caller starts its 20-second connect to the new broker. A worker in the
# middle of taking a caller puts it in line before returning.
function Stop-GateListeners {
    # A read already in progress can take minutes. Keep both listeners
    # available to take callers until that read ends, then close them.
    $Shared.Draining = $true
    Log 'BROKER finishing the current read before handover'
    $stopped = $readRun.AsyncWaitHandle.WaitOne([TimeSpan]::FromMinutes(20))
    if (-not $stopped) { Log 'ERROR the read lane was still busy after 20 minutes' }
    $Shared.Stop = $true
    foreach ($listener in $acceptRun, $readAcceptRun) {
        if (-not $listener.AsyncWaitHandle.WaitOne([TimeSpan]::FromSeconds(30))) {
            Log 'ERROR a gate listener did not stop within 30 seconds'
            $stopped = $false
        }
    }
    return $stopped
}

# One caller's turn: $Turn is its pipe, whether it waited, and the read of
# its request, begun as it came in line. Sets $Turn.Behind when it is a
# trial that steps behind a release's content build.
function Invoke-Request($Turn) {
    $Pipe = $Turn.Pipe
    $Waited = $Turn.Waited
    $script:Gone = $false
    $script:Transcript = $null
    $script:Writer = New-Object IO.StreamWriter($Pipe, $Utf8, 4096, $true)
    $script:Writer.NewLine = "`n"
    $script:Writer.AutoFlush = $true
    # A caller that waited its turn is told it has come. One that went away
    # meanwhile cannot be told, and nothing is run for it: what it asked for
    # was never started, so nobody is left to read how it would end.
    if ($Waited) {
        Send '| its turn has come'
        if ($script:Gone) { Log 'GONE a caller went away while it waited its turn; nothing was run for it'; return }
    }
    # A pipe can close between connecting and sending LINE. A reader which
    # never supplies that one line must not hold up a handover indefinitely.
    if (-not $Turn.Read.Wait(20000)) {
        Log 'REFUSED no request arrived in 20 seconds'
        # There need not be a reader to drain the pipe.
        $Pipe.Disconnect()
        return
    }
    $line = Read-RequestLine $Turn.Read.GetAwaiter().GetResult()
    if ($null -eq $line) { Send '@REFUSED the request was not one LINE.'; Send '@END 64'; Log 'REFUSED a request that was not one LINE'; return }

    # The line's shape first, before git is asked anything; which verbs there
    # are is main's verbs.json, read once main is fetched below.
    $shown = $line.Replace("`r", ' ').Replace("`n", ' ')
    $words = @()
    try { $words = Split-ThornswoodGateLine $line } catch { Send ('@REFUSED ' + $_.Exception.Message); Send '@END 64'; Log ('REFUSED [' + $shown + '] ' + $_.Exception.Message); return }
    if (-not $words.Count) { $why = 'the line is empty: it names no verb. Nothing was run.'; Send ('@REFUSED ' + $why); Send '@END 64'; Log ('REFUSED [' + $shown + '] ' + $why); return }
    if ($words[0] -ceq 'ping') {
        if ($words.Count -gt 1) { $why = 'ping takes nothing after it. Nothing was run.'; Send ('@REFUSED ' + $why); Send '@END 64'; Log ('REFUSED [' + $shown + '] ' + $why); return }
        # It also reads main's tip with the deploy key, so a ping proves the
        # way to GitHub as well as the pipe.
        $tip = Invoke-Short ([string]$Cfg.git) @('ls-remote', ([string]$Cfg.remote), 'refs/heads/main')
        $main = if ($tip.Code -eq 0 -and ($tip.Out -join ' ') -match '([0-9a-f]{40})\s+refs/heads/main') { $Matches[1] } else { '' }
        if (-not $main) { Send ('| GATE BROKEN: GitHub did not answer with the deploy key: ' + (($tip.Out | Select-Object -Last 2) -join ' ')); Send '@END 66'; Log 'PING main unreadable'; return }
        Send ('| GATE READY, installed from ' + $Cfg.commit + ', main at ' + $main + ', runs the verbs of main''s scripts/vps/gate/verbs.json')
        # The copies it runs from, so Box-Run.ps1 can tell whether main's gate
        # has moved past them (GateRules.ps1, Get-ThornswoodGateFileLine).
        Send ('| GATE FILES ' + $Shared.StartedOn)
        # What holds the lane that runs one verb at a time, so a caller that
        # finds it busy knows what for and since when (#6231).
        $holds = [string]$Shared.Holds
        $inLine = $Shared.Line.Count
        Send ('| GATE RUNS ' + $(if ($holds) { $holds } else { 'nothing that changes the box now' }) + $(if ($inLine) { ', and ' + $inLine + ' more wait their turn' } else { '' }) + $(if ($Shared.Behind) { ', and ' + $Shared.Behind + ' behind a release''s content build' } else { '' }))
        Send '@END 0'
        Log ('PING' + $LaneTag)
        return
    }

    $id = (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss') + '-' + [Guid]::NewGuid().ToString('N').Substring(0, 6)
    $run = Join-Path $Runs $id
    New-Item -ItemType Directory -Path $run -Force | Out-Null
    $script:Transcript = Join-Path $run 'output.txt'
    $started = Get-Date
    Log ('START ' + $id + $LaneTag + ' [' + $shown + ']')
    $holding = $shown + ' (run ' + $id + ', since ' + $started.ToUniversalTime().ToString('HH:mm:ss') + ' UTC)'
    if ($Lane -eq 'change') { $Shared.Holds = $holding } else { $Shared.ReadHolds = $holding }
    Send ('| gate run ' + $id + ': ' + $shown)
    $commit = Update-Main
    if (-not $commit) { Send '@END 66'; Log ('END ' + $id + ' 66 main could not be read'); return }
    Send ('| main at ' + $commit)
    # The verbs as main has them now, from the commit just fetched, never
    # from anything the caller sent. The change lane reads them from its
    # checkout of that commit. The read lane reads the same file straight
    # from the commit and checks out only for a verb it runs itself: a line
    # it hands on runs from the change lane's checkout, so checking one out
    # here as well only kept the caller waiting (#8859).
    $verbsAt = Join-Path $Repo 'scripts\vps\gate\verbs.json'
    if ($Lane -eq 'read') {
        $verbsAt = Join-Path $run 'verbs.json'
        if (-not (Save-CommitFile $commit 'scripts/vps/gate/verbs.json' $verbsAt)) { Send '@END 66'; Log ('END ' + $id + ' 66 main''s verbs.json could not be read'); return }
    } elseif (-not (Set-Checkout $commit)) { Send '@END 66'; Log ('END ' + $id + ' 66 main could not be checked out'); return }
    try { $req = Test-ThornswoodGateRequest -Line $line -Verbs (Read-ThornswoodGateVerbs $verbsAt) }
    catch { $req = [pscustomobject]@{ Ok = $false; Why = ('main''s verbs.json could not be read: ' + $_.Exception.Message + ' Nothing was run.') } }
    if (-not $req.Ok) { Send ('@REFUSED ' + $req.Why); Send '@END 64'; Log ('END ' + $id + ' 64 REFUSED [' + $shown + '] ' + $req.Why); return }
    # The read lane runs only what main marks onlyReads; anything else goes
    # to the lane that runs one verb at a time, with what that lane runs now.
    if ($Lane -eq 'read' -and $req.Lane -ne 'read') { Send ('@CHANGE ' + [string]$Shared.Holds); Log ('END ' + $id + ' handed to the change lane, which runs ' + $(if ($Shared.Holds) { [string]$Shared.Holds } else { 'nothing' })); return }
    if ($Lane -eq 'read') {
        if (-not (Set-Checkout $commit)) { Send '@END 66'; Log ('END ' + $id + ' 66 main could not be checked out'); return }
        $verbsAt = Join-Path $Repo 'scripts\vps\gate\verbs.json'
    }
    # A live verb runs only from the build it was named for (GateRules.ps1,
    # Build). A merge that landed after Patrick gave his word is not that
    # build, so when main has moved on, the checkout goes back to the named
    # commit, once it is shown to be on main, and the line is held again to
    # that commit's own verbs.json (Ops #379).
    # Any other verb whose line names a commit with -Commit is held to it the
    # same way (#5620): a box-step card's yes names the commit it covers.
    $named = Get-ThornswoodGateNamedCommit $req
    if ($named -and $named -cne $commit) {
        Send ('| main is at ' + $commit + ' now; this ' + $(if ($req.Build) { 'live ' } else { '' }) + 'line runs from ' + $named + ', the commit it was named for')
        if (-not (Use-NamedBuild $named)) { Send ('@REFUSED ' + $named + ', the commit this run was named for, is not a commit of main that could be checked out. Nothing was run.'); Send '@END 64'; Log ('END ' + $id + ' 64 named commit ' + $named + ' not on main'); return }
        $commit = $named
        try { $req = Test-ThornswoodGateRequest -Line $line -Verbs (Read-ThornswoodGateVerbs $verbsAt) }
        catch { $req = [pscustomobject]@{ Ok = $false; Why = ('verbs.json at ' + $commit + ' could not be read: ' + $_.Exception.Message + ' Nothing was run.') } }
        if (-not $req.Ok) { Send ('@REFUSED ' + $req.Why); Send '@END 64'; Log ('END ' + $id + ' 64 REFUSED at the named commit [' + $shown + '] ' + $req.Why); return }
        if ((Get-ThornswoodGateNamedCommit $req) -cne $commit) { Send ('@REFUSED the line at ' + $commit + ' does not name that commit there. Nothing was run.'); Send '@END 64'; Log ('END ' + $id + ' 64 not named at the commit'); return }
        Send ('| main at ' + $commit + ', the named commit')
    }

    # A trial steps behind the content build a release waits for (#10053).
    if ($Lane -eq 'change' -and (Get-ThornswoodGateContentPart $line) -ceq 'trial') {
        try { $before = Get-ReleaseWait }
        catch { Send ('@REFUSED GitHub did not say whether a release waits for its content build, which goes before this measurement: ' + $_.Exception.Message + ' Nothing was run.'); Send '@END 66'; Log ('END ' + $id + ' 66 GitHub did not say what a release waits for: ' + $_.Exception.Message); return }
        if ($before) {
            Send ('| steps behind ' + $before + '; it has the next turn once that build has ended')
            Log ('BEHIND ' + $id + ' steps behind ' + $before)
            $Turn.Behind = $true
            return
        }
    }

    $script = Join-Path $Repo ($req.Script.Replace('/', '\'))
    if (-not (Test-Path -LiteralPath $script)) { Send ('@REFUSED main has no ' + $req.Script + ' now. Nothing was run.'); Send '@END 64'; Log ('END ' + $id + ' 64 no script'); return }
    $words = @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', $script) + @($req.Args)
    $outDir = ''
    if ($req.Out) {
        $outDir = Join-Path $run 'out'
        New-Item -ItemType Directory -Path $outDir -Force | Out-Null
        $words += @($req.Out, $outDir)
    }
    $yield = if ($Lane -eq 'change' -and (Get-ThornswoodGateContentPart $line) -ceq 'trial') { { Get-YieldTo } } else { $null }
    $code = Invoke-Child ([string]$Cfg.pwsh) $words $Repo $req.Minutes $yield
    if ($code -eq -2) {
        Send ('| steps behind ' + $script:Yielded + '; it has the next turn once that build has ended, and starts again from the beginning')
        Log ('BEHIND ' + $id + ' ended for ' + $script:Yielded)
        $Turn.Behind = $true
        return
    }
    if ($outDir) {
        $all = @(Get-ChildItem -LiteralPath $outDir -Recurse -File)
        $size = ($all | Measure-Object -Property Length -Sum).Sum
        if ($size -gt 64MB) { Send ('| the verb wrote ' + [Math]::Round($size / 1MB) + ' MB, over the 64 MB the gate sends back; they stay in ' + $outDir) }
        # A name is one word on the line, so a space in it becomes an underscore.
        else { foreach ($f in $all) { Send-File $f.FullName ($f.FullName.Substring($outDir.Length + 1).Replace('\', '/').Replace(' ', '_')) } }
    }
    if ($Lane -eq 'change' -and $req.Verb -ceq 'Update-Gate' -and
        (Get-ThornswoodGateFileLine $Root) -cne $StartedOn) {
        if (-not (Stop-GateListeners)) {
            Send '@REFUSED the previous gate could not finish handing over its pipes'
            $code = 65
        } elseif ($line -ceq 'Update-Gate') {
            # Only the unpinned, parameterless request can have identical
            # callers. A failed update must never give another caller success.
            $script:SharedUpdate = [pscustomobject]@{ Id = $id; Code = $code; Commit = $commit }
        }
    }
    Send ('@END ' + $code)
    Log ('END ' + $id + ' ' + $code + ' main ' + $commit + ' ' + [int]((Get-Date) - $started).TotalSeconds + 's' + $(if ($script:Gone) { ', the caller went away before the end' } else { '' }))

    # The newest 30 runs stay.
    @(Get-ChildItem -LiteralPath $Runs -Directory | Sort-Object Name -Descending | Select-Object -Skip 30) |
        ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }
}

# The lane that takes callers for the pipe that runs one verb at a time
# (TURNS above), and the same for the read lane's pipe (-Lane readaccept,
# TWO LANES above): an instance listens at all times, and each caller that
# connects is put in line, told first what it waits for when it has to wait.
# Until the change lane hands over (below).
if ($Lane -eq 'accept' -or $Lane -eq 'readaccept') {
    $ForRead = $Lane -eq 'readaccept'
    # By key: an if that returned the collection itself would enumerate it.
    $InLine = $Shared[$(if ($ForRead) { 'ReadLine' } else { 'Line' })]
    $OwedKey = if ($ForRead) { 'ReadOwed' } else { 'Owed' }
    $HoldsKey = if ($ForRead) { 'ReadHolds' } else { 'Holds' }
    $Taker = if ($ForRead) { 'the read lane''s lane that takes callers' } else { 'the lane that takes callers' }
    Log $(if ($ForRead) { 'BROKER read lane takes callers in turn' } else { 'BROKER takes callers in turn' })
    $next = $null
    # The caller taken and not yet in line: if this lane ends before it is,
    # the catch below tells it so, rather than leaving it on a pipe nobody
    # answers (#7922).
    $came = $null
    try {
        $next = New-GatePipe $PipeName 255 $true
        while (-not $Shared.Stop) {
            $wait = $next.WaitForConnectionAsync()
            while (-not $wait.Wait(1000)) { if ($Shared.Stop) { break } }
            if (-not $wait.IsCompleted) { break }
            $came = $next
            $next = $null
            $next = New-GatePipe $PipeName 255 $false
            # Callers taken before this one and not yet answered: the one
            # that runs, if one does, and those in line.
            $before = Step-Owed 1 $OwedKey
            $busy = $before -gt 0
            if ($busy) {
                $holds = [string]$Shared[$HoldsKey]
                $ahead = $before - 1
                $said = '| waits its turn: ' + $(if ($ForRead) { 'the read lane runs ' } else { 'the gate runs ' }) + $(if ($holds) { $holds } else { $(if ($ForRead) { 'another read' } else { 'another verb' }) }) + $(if ($ahead -gt 0) { ', and ' + $ahead + ' more wait before this one' } else { '' })
                try {
                    $w = New-Object IO.StreamWriter($came, $Utf8, 4096, $true)
                    $w.NewLine = "`n"
                    $w.WriteLine($said)
                    $w.Flush()
                } catch { [void](Step-Owed -1 $OwedKey); Log 'GONE a caller went away as it came; nothing was run for it'; $came.Dispose(); $came = $null; continue }
            }
            # Its request is read as it comes, so the change lane knows what
            # those still in line ask for (#10053).
            $read = (New-Object IO.StreamReader($came, $Utf8, $false, 4096, $true)).ReadLineAsync()
            $InLine.Add([pscustomobject]@{ Pipe = $came; Waited = $busy; Read = $read; Behind = $false })
            $came = $null
            if ($Shared.Draining) { Log 'BROKER queued a caller during handover' }
        }
    }
    catch {
        # The lane ends here, so gate.log says why now, not only when the
        # change lane next looks between turns (a verb holding it hid this),
        # and the caller it had taken is told nothing ran. The error goes on,
        # so the change lane still ends the broker and its task starts it.
        $ended = $_
        $why = $ended.Exception.Message
        Log ('ERROR ' + $Taker + ' ended: ' + $why)
        if ($came) {
            try {
                $w = New-Object IO.StreamWriter($came, $Utf8, 4096, $true)
                $w.NewLine = "`n"
                $w.WriteLine('@REFUSED the gate''s ' + $Taker.Substring(4) + ' ended as this verb came: ' + $why + '. Nothing was run; ask again once the gate has started again.')
                $w.WriteLine('@END 65')
                $w.Flush()
                Log 'REFUSED the caller it had taken: the lane ended before it was in line, and nothing was run for it'
                $came.WaitForPipeDrain()
            } catch { Log ('REFUSED the caller it had taken, which may not have read why: ' + $_.Exception.Message) }
            $came.Dispose()
            $came = $null
        }
        throw $ended
    }
    finally { if ($next) { $next.Dispose() } }
    Log $(if ($ForRead) { 'BROKER read lane takes no more callers' } else { 'BROKER takes no more callers' })
    return
}

# The read lane: the same requests, from the callers its own lane takes in
# turn (readaccept above), with its own checkout, until the change lane
# hands over (below).
if ($Lane -eq 'read') {
    Log 'BROKER read lane started'
    while (-not $Shared.Draining) {
        $turn = $null
        if (-not $Shared.ReadLine.TryTake([ref]$turn, 1000)) { continue }
        if ($Shared.Draining) { $Shared.ReadLine.Add($turn); break }
        $pipe = $turn.Pipe
        try { Invoke-Request $turn }
        catch { Log ('ERROR read lane: ' + $_.Exception.Message) }
        finally {
            $Shared.ReadHolds = ''
            [void](Step-Owed -1 'ReadOwed')
            try { if ($pipe.IsConnected) { $pipe.WaitForPipeDrain(); $pipe.Disconnect() } } catch { Log ('HUNG UP before the answer was read: ' + $_.Exception.Message) }
            $pipe.Dispose()
        }
    }
    Log 'BROKER read lane ended'
    return
}

Log ('BROKER started, installed from ' + $Cfg.commit)
# The copies of its own files it started on. When a request changes them on
# disk (Update-Gate, #5178), this broker answers that request, ends, and
# opens the pipe no more, so no caller reaches the old code after that
# answer; Update-Gate's one-time task starts the task again on the new files.
$StartedOn = Get-ThornswoodGateFileLine $Root
$Shared.StartedOn = $StartedOn
$script:SharedUpdate = $null
# The read lane, in a runspace of this process: the type of the pipe is made
# here first, once, and the lane runs this file with -Lane read.
if (-not ('ThornswoodGate.Pipe' -as [type])) { Add-Type -TypeDefinition $GatePipeCode }
$readState = [Management.Automation.Runspaces.InitialSessionState]::CreateDefault()
$readState.ExecutionPolicy = [Microsoft.PowerShell.ExecutionPolicy]::Bypass
$readSpace = [runspacefactory]::CreateRunspace($readState)
$readSpace.Open()
$readLane = [powershell]::Create()
$readLane.Runspace = $readSpace
[void]$readLane.AddCommand($PSCommandPath).AddParameter('Root', $Root).AddParameter('Lane', 'read').AddParameter('Shared', $Shared)
$readRun = $readLane.BeginInvoke()
# The lane that takes callers, the same way.
$acceptSpace = [runspacefactory]::CreateRunspace($readState)
$acceptSpace.Open()
$acceptLane = [powershell]::Create()
$acceptLane.Runspace = $acceptSpace
[void]$acceptLane.AddCommand($PSCommandPath).AddParameter('Root', $Root).AddParameter('Lane', 'accept').AddParameter('Shared', $Shared)
$acceptRun = $acceptLane.BeginInvoke()
# And the lane that takes the read lane's callers.
$readAcceptSpace = [runspacefactory]::CreateRunspace($readState)
$readAcceptSpace.Open()
$readAcceptLane = [powershell]::Create()
$readAcceptLane.Runspace = $readAcceptSpace
[void]$readAcceptLane.AddCommand($PSCommandPath).AddParameter('Root', $Root).AddParameter('Lane', 'readaccept').AddParameter('Shared', $Shared)
$readAcceptRun = $readAcceptLane.BeginInvoke()
function Why-Ended($lane) { ((@($lane.Streams.Error | ForEach-Object { $_.ToString() }) -join ' ') + ' ' + $(if ($lane.InvocationStateInfo.Reason) { $lane.InvocationStateInfo.Reason.Message })).Trim() }
$exit = 0
# The trials that stepped behind a release's content build, in the order they
# came (A TRIAL STEPS BEHIND above). Each is Behind until such a build's turn
# has ended, however it ended, and then goes before the line.
$Trials = New-Object 'Collections.Generic.List[object]'
while ($true) {
    # The next caller in line, as it came.
    $turn = $Trials | Where-Object { -not $_.Behind } | Select-Object -First 1
    if ($turn) { [void](Step-Owed 1) }
    while (-not $turn -and -not $Shared.Line.TryTake([ref]$turn, 1000)) {
        # A lane that takes no callers leaves every caller at Gate.ps1's
        # connect, so the broker ends and its task starts it again. Every
        # line comes to the read lane's pipe first, so the same holds for
        # the lane that takes the read lane's callers.
        # The read lane too: the callers its lane takes would wait for it
        # for ever.
        if ($acceptRun.IsCompleted -or $readAcceptRun.IsCompleted -or $readRun.IsCompleted) { break }
    }
    if (-not $turn) {
        if ($readRun.IsCompleted) { Log ('ERROR the read lane ended: ' + (Why-Ended $readLane)) }
        elseif ($readAcceptRun.IsCompleted) { Log ('ERROR the read lane''s lane that takes callers ended: ' + (Why-Ended $readAcceptLane)) }
        else { Log ('ERROR the lane that takes callers ended: ' + (Why-Ended $acceptLane)) }
        $exit = 1
        break
    }
    $pipe = $turn.Pipe
    try { Invoke-Request $turn }
    catch { Log ('ERROR ' + $_.Exception.Message) }
    finally {
        $Shared.Holds = ''
        [void](Step-Owed -1)
        if ($turn.Behind) {
            $turn.Waited = $true
            if (-not $Trials.Contains($turn)) { $Trials.Add($turn) }
        } else {
            [void]$Trials.Remove($turn)
            if ($turn.Read.Status -eq 'RanToCompletion' -and (Get-ThornswoodGateContentPart (Read-RequestLine $turn.Read.Result)) -cin 'release', 'queued') { foreach ($t in $Trials) { $t.Behind = $false } }
            try { if ($pipe.IsConnected) { $pipe.WaitForPipeDrain(); $pipe.Disconnect() } } catch { Log ('HUNG UP before the answer was read: ' + $_.Exception.Message) }
            $pipe.Dispose()
        }
        $Shared.Behind = $Trials.Count
    }
    $onDisk = Get-ThornswoodGateFileLine $Root
    if ($Shared.Stop -or $onDisk -cne $StartedOn) { Log ('BROKER handing over: its files on disk are now ' + $onDisk); break }
    # A read lane that ended on its own leaves the callers its lane takes
    # waiting for ever, so the broker ends and its task starts it again.
    if ($readRun.IsCompleted) { Log ('ERROR the read lane ended: ' + (Why-Ended $readLane)); $exit = 1; break }
}
# The lanes open their pipes no more: the one that takes callers stops, and
# the read lane ends its read, if it runs one; then the process ends, and
# Update-Gate's task (or the task's own restart) starts the broker again.
if (-not $Shared.Stop) { [void](Stop-GateListeners) }

# The other plain Update-Gate requests that arrived during the change
# have no work of their own left. They may be waiting on either pipe.
function Complete-GateWaiter($Waiting, $Output) {
    # Gate.ps1 writes LINE before waiting for an answer. A connection
    # without a request may have nobody reading the pipe at all.
    if ($Waiting.Read.Status -ne 'RanToCompletion' -or $null -eq $Waiting.Read.Result) {
        Log 'REFUSED no complete request at handover'
        return $true
    }
    if (-not $script:SharedUpdate -or
        (Read-RequestLine $Waiting.Read.Result) -cne 'Update-Gate') { return $false }
    $update = $script:SharedUpdate
    $Output.WriteLine('| shared Update-Gate run ' + $update.Id)
    $Output.WriteLine('| main at ' + $update.Commit)
    $Output.WriteLine('@END ' + $update.Code)
    $Output.Flush()
    $Waiting.Pipe.WaitForPipeDrain()
    Log ('JOIN Update-Gate ' + $update.Id + ' ' + $update.Code)
    return $true
}

# Other callers still in line were never started. The files that would have
# answered them are gone from disk, so nothing old runs for them: each is
# told so and asks the new broker, which Gate.ps1's connect reaches. So are
# the trials behind a release's build.
$left = $null
foreach ($t in $Trials) { $Shared.Line.Add($t) }
while ($Shared.Line.TryTake([ref]$left)) {
    $p = $left.Pipe
    try {
        $w = New-Object IO.StreamWriter($p, $Utf8, 4096, $true)
        $w.NewLine = "`n"
        if (Complete-GateWaiter $left $w) { $p.Dispose(); continue }
        $w.WriteLine('@REFUSED the gate stopped before this verb''s turn came: ' + $(if ($exit) { 'the lane that takes callers ended, and the task starts the gate again' } else { 'its own files changed (Update-Gate), and the gate starts again on them' }) + '. Nothing was run; ask again.')
        $w.WriteLine('@END 65')
        $w.Flush()
        $p.WaitForPipeDrain()
        Log 'REFUSED a caller in line: the gate stopped before its turn came'
    } catch { Log ('REFUSED a caller in line: the gate stopped before its turn came, and the caller could not be told so: ' + $_.Exception.Message) }
    $p.Dispose()
}
# The same for callers in line for the read lane.
$left = $null
while ($Shared.ReadLine.TryTake([ref]$left)) {
    $p = $left.Pipe
    try {
        $w = New-Object IO.StreamWriter($p, $Utf8, 4096, $true)
        $w.NewLine = "`n"
        if (Complete-GateWaiter $left $w) { $p.Dispose(); continue }
        $w.WriteLine('@REFUSED the gate stopped before this line''s turn on the read lane came. Nothing was run; ask again.')
        $w.WriteLine('@END 65')
        $w.Flush()
        $p.WaitForPipeDrain()
        Log 'REFUSED a caller in line for the read lane: the gate stopped before its turn came'
    } catch { Log ('REFUSED a caller in line for the read lane: the gate stopped before its turn came, and the caller could not be told so: ' + $_.Exception.Message) }
    $p.Dispose()
}
exit $exit
