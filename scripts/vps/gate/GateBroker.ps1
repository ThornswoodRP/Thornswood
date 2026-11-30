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
       never run). It never runs a commit he did not name. The script
       reaches the
       box the way it does from One, as
       Administrator over ssh, here over loopback with the gate's own key
       (from="127.0.0.1", thornswood-gate), because the deploy scripts'
       box halves need administrator (the ops repo's DEPLOY-IDENTITIES.md,
       section 2a);
    3. sends every line the script prints back as it comes, the files of a
       verb that writes some (Get-Logs, Rebuild-ContentTables), and its exit
       code.

  TWO LANES (#6231). The pipe above runs one verb at a time: it takes one
  connection, and a second caller waits for it or is told the gate is busy.
  Beside it the read lane listens on \\.\pipe\thornswood-gate-read, in a
  runspace of this same process, with a checkout of its own,
  C:\Thornswood-Gate\repo-read. It answers a ping at once, saying what the
  other lane runs, and runs a verb main's verbs.json marks onlyReads, one
  read at a time. Any other line it answers with @CHANGE and what the other
  lane runs, and Gate.ps1 takes the line there. The deploy agent (Gate.cs)
  asks the first pipe for everything, as before.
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
# lane with them (TWO LANES above). The task passes neither.
param([string]$Root = 'C:\Thornswood-Gate', [ValidateSet('change', 'read')][string]$Lane = 'change', [hashtable]$Shared = $null)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
. (Join-Path $Root 'GateRules.ps1')

$Cfg = [IO.File]::ReadAllText((Join-Path $Root 'gate.json')) | ConvertFrom-Json
# Each lane its own checkout, so a read never finds the files of a build
# being thrown away under it.
$Repo = Join-Path $Root $(if ($Lane -eq 'read') { 'repo-read' } else { 'repo' })
$PipeName = if ($Lane -eq 'read') { 'thornswood-gate-read' } else { 'thornswood-gate' }
$LaneTag = if ($Lane -eq 'read') { ' read' } else { '' }
# What the lanes share: whether the process is handing over, what the change
# lane runs now (a ping says it), and one lock for gate.log.
if (-not $Shared) { $Shared = [hashtable]::Synchronized(@{ Stop = $false; Holds = ''; LogLock = (New-Object object) }) }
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
# first.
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
        public static IntPtr Create(string name, byte[] descriptor) {
            GCHandle pinned = GCHandle.Alloc(descriptor, GCHandleType.Pinned);
            try {
                SecurityAttributes sa = new SecurityAttributes();
                sa.Length = Marshal.SizeOf(typeof(SecurityAttributes));
                sa.Descriptor = pinned.AddrOfPinnedObject();
                IntPtr h = CreateNamedPipeW(@"\\.\pipe\" + name, Duplex | FirstInstance | Overlapped, RejectRemote, 1, 4096, 4096, 0, ref sa);
                if (h == new IntPtr(-1)) { throw new Win32Exception(Marshal.GetLastWin32Error()); }
                return h;
            } finally { pinned.Free(); }
        }
    }
}
'@
function New-GatePipe([string]$Name = 'thornswood-gate') {
    if (-not ('ThornswoodGate.Pipe' -as [type])) { Add-Type -TypeDefinition $GatePipeCode }
    $sec = New-Object IO.Pipes.PipeSecurity
    $sec.AddAccessRule((New-Object IO.Pipes.PipeAccessRule((New-Object Security.Principal.SecurityIdentifier('S-1-5-18')), [IO.Pipes.PipeAccessRights]::FullControl, [Security.AccessControl.AccessControlType]::Allow)))
    $sec.AddAccessRule((New-Object IO.Pipes.PipeAccessRule((New-Object Security.Principal.SecurityIdentifier([string]$Cfg.deploySid)), [IO.Pipes.PipeAccessRights]::ReadWrite, [Security.AccessControl.AccessControlType]::Allow)))
    $handle = New-Object Microsoft.Win32.SafeHandles.SafePipeHandle([ThornswoodGate.Pipe]::Create($Name, $sec.GetSecurityDescriptorBinaryForm()), $true)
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

# One program to its end, its output sent line by line as it comes and its
# errors after it. Returns its exit code; -1 when it outlived $Minutes and
# was ended with everything it started.
function Invoke-Child([string]$File, [string[]]$Words, [string]$Dir, [double]$Minutes) {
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
    $p = [Diagnostics.Process]::Start($si)
    # Nothing on its input: a script that would ask a question reads the end.
    $p.StandardInput.Close()
    $errs = $p.StandardError.ReadToEndAsync()
    $until = (Get-Date).AddMinutes($Minutes)
    $next = $p.StandardOutput.ReadLineAsync()
    # The clock is read on every pass, a line or no line: a verb that prints
    # at least once a second never left the read without a line, so it was
    # never stopped and held the pipe for as long as it ran (#4868).
    while ($true) {
        if ((Get-Date) -gt $until) {
            Send ('| the gate ended it: it ran past its ' + $Minutes + ' minutes')
            Invoke-Short "$env:SystemRoot\System32\taskkill.exe" @('/T', '/F', '/PID', [string]$p.Id) | Out-Null
            $p.WaitForExit(30000) | Out-Null
            return -1
        }
        if ($next.Wait(1000)) {
            if ($null -eq $next.Result) { break }
            Send ('| ' + $next.Result)
            $next = $p.StandardOutput.ReadLineAsync()
        }
    }
    $p.WaitForExit()
    if ($errs.Wait(30000)) { foreach ($e in @($errs.Result -split "\r?\n" | Where-Object { $_.Trim() })) { Send ('| ' + $e) } }
    return $p.ExitCode
}

# The checkout, at the tip of main on GitHub. Returns the commit, or '' with
# what went wrong sent.
function Update-Checkout {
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
        @('-C', $Repo, 'fetch', '--quiet', '--depth', '1', '--no-tags', 'origin', '+refs/heads/main:refs/remotes/origin/main'),
        @('-C', $Repo, 'checkout', '--quiet', '--force', '--detach', 'refs/remotes/origin/main'),
        @('-C', $Repo, 'clean', '-ffdxq'),
        # A checkout moves its submodules only when told to, so a fetched
        # engine\skymp stayed at the pin before and every verb's freshness
        # check refused the checkout once main moved the pin (31 Oct, b21c4eb9
        # left behind by befb8364). This brings each fetched submodule to the
        # commit main pins; one never fetched here stays unfetched. Each
        # fetched one is first pointed at the address main's .gitmodules gives
        # it, so a moved fork is fetched under its new name (#5184).
        @('-C', $Repo, 'submodule', 'sync', '--quiet'),
        @('-C', $Repo, 'submodule', 'update', '--checkout', '--force', '--depth', '1'))) {
        $c = Invoke-Child $git $step $Root 10
        if ($c -ne 0) { Send ('| git ' + $step[2] + ' ended ' + $c + ', so main could not be read'); return '' }
    }
    $o = Invoke-Short $git @('-C', $Repo, 'rev-parse', 'HEAD')
    if ($o.Code -ne 0 -or ($o.Out -join '') -notmatch '^[0-9a-f]{40}$') { return '' }
    return ($o.Out -join '')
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
    foreach ($step in @(
        @('-C', $Repo, 'checkout', '--quiet', '--force', '--detach', $Build),
        @('-C', $Repo, 'clean', '-ffdxq'),
        @('-C', $Repo, 'submodule', 'sync', '--quiet'),
        @('-C', $Repo, 'submodule', 'update', '--checkout', '--force', '--depth', '1'))) {
        $c = Invoke-Child $git $step $Root 10
        if ($c -ne 0) { Send ('| git ' + $step[2] + ' ended ' + $c + ' on ' + $Build); return '' }
    }
    $o = Invoke-Short $git @('-C', $Repo, 'rev-parse', 'HEAD')
    if ($o.Code -ne 0 -or ($o.Out -join '') -cne $Build) { return '' }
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

function Invoke-Request($Pipe) {
    $script:Gone = $false
    $script:Transcript = $null
    $script:Writer = New-Object IO.StreamWriter($Pipe, $Utf8, 4096, $true)
    $script:Writer.NewLine = "`n"
    $script:Writer.AutoFlush = $true
    $reader = New-Object IO.StreamReader($Pipe, $Utf8, $false, 4096, $true)
    $first = $reader.ReadLine()
    $line = ''
    if ($first -match '^LINE ([A-Za-z0-9+/=]{0,1200})$') {
        try { $line = $Utf8.GetString([Convert]::FromBase64String($Matches[1])) } catch { $line = $null }
    } else { $line = $null }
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
        Send ('| GATE FILES ' + (Get-ThornswoodGateFileLine $Root))
        # What holds the lane that runs one verb at a time, so a caller that
        # finds it busy knows what for and since when (#6231).
        $holds = [string]$Shared.Holds
        Send ('| GATE RUNS ' + $(if ($holds) { $holds } else { 'nothing that changes the box now' }))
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
    if ($Lane -eq 'change') { $Shared.Holds = $shown + ' (run ' + $id + ', since ' + $started.ToUniversalTime().ToString('HH:mm:ss') + ' UTC)' }
    Send ('| gate run ' + $id + ': ' + $shown)
    $commit = Update-Checkout
    if (-not $commit) { Send '@END 66'; Log ('END ' + $id + ' 66 main could not be read'); return }
    Send ('| main at ' + $commit)
    # The verbs as main has them now, from the checkout just fetched, never
    # from anything the caller sent.
    $verbsAt = Join-Path $Repo 'scripts\vps\gate\verbs.json'
    try { $req = Test-ThornswoodGateRequest -Line $line -Verbs (Read-ThornswoodGateVerbs $verbsAt) }
    catch { $req = [pscustomobject]@{ Ok = $false; Why = ('main''s verbs.json could not be read: ' + $_.Exception.Message + ' Nothing was run.') } }
    if (-not $req.Ok) { Send ('@REFUSED ' + $req.Why); Send '@END 64'; Log ('END ' + $id + ' 64 REFUSED [' + $shown + '] ' + $req.Why); return }
    # The read lane runs only what main marks onlyReads; anything else goes
    # to the lane that runs one verb at a time, with what that lane runs now.
    if ($Lane -eq 'read' -and $req.Lane -ne 'read') { Send ('@CHANGE ' + [string]$Shared.Holds); Log ('END ' + $id + ' handed to the change lane, which runs ' + $(if ($Shared.Holds) { [string]$Shared.Holds } else { 'nothing' })); return }
    # A live verb runs only from the build it was named for (GateRules.ps1,
    # Build). A merge that landed after Patrick gave his word is not that
    # build, so when main has moved on, the checkout goes back to the named
    # commit, once it is shown to be on main, and the line is held again to
    # that commit's own verbs.json (Ops #379).
    if ($req.Build -and $req.Build -cne $commit) {
        Send ('| main is at ' + $commit + ' now; this live line runs from ' + $req.Build + ', the build it was named for')
        if (-not (Use-NamedBuild $req.Build)) { Send ('@REFUSED ' + $req.Build + ', the build this run was named for, is not a commit of main that could be checked out. Nothing was run.'); Send '@END 64'; Log ('END ' + $id + ' 64 named build ' + $req.Build + ' not on main'); return }
        $commit = $req.Build
        try { $req = Test-ThornswoodGateRequest -Line $line -Verbs (Read-ThornswoodGateVerbs $verbsAt) }
        catch { $req = [pscustomobject]@{ Ok = $false; Why = ('verbs.json at ' + $commit + ' could not be read: ' + $_.Exception.Message + ' Nothing was run.') } }
        if (-not $req.Ok) { Send ('@REFUSED ' + $req.Why); Send '@END 64'; Log ('END ' + $id + ' 64 REFUSED at the named build [' + $shown + '] ' + $req.Why); return }
        if ($req.Build -cne $commit) { Send ('@REFUSED the line at ' + $commit + ' is not a live line for that build. Nothing was run.'); Send '@END 64'; Log ('END ' + $id + ' 64 not live at the named build'); return }
        Send ('| main at ' + $commit + ', the named build')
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
    $code = Invoke-Child ([string]$Cfg.pwsh) $words $Repo $req.Minutes
    if ($outDir) {
        $all = @(Get-ChildItem -LiteralPath $outDir -Recurse -File)
        $size = ($all | Measure-Object -Property Length -Sum).Sum
        if ($size -gt 64MB) { Send ('| the verb wrote ' + [Math]::Round($size / 1MB) + ' MB, over the 64 MB the gate sends back; they stay in ' + $outDir) }
        # A name is one word on the line, so a space in it becomes an underscore.
        else { foreach ($f in $all) { Send-File $f.FullName ($f.FullName.Substring($outDir.Length + 1).Replace('\', '/').Replace(' ', '_')) } }
    }
    Send ('@END ' + $code)
    Log ('END ' + $id + ' ' + $code + ' main ' + $commit + ' ' + [int]((Get-Date) - $started).TotalSeconds + 's' + $(if ($script:Gone) { ', the caller went away before the end' } else { '' }))

    # The newest 30 runs stay.
    @(Get-ChildItem -LiteralPath $Runs -Directory | Sort-Object Name -Descending | Select-Object -Skip 30) |
        ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }
}

# The read lane: the same requests, on its own pipe, with its own checkout,
# until the change lane hands over (below).
if ($Lane -eq 'read') {
    Log 'BROKER read lane started'
    while (-not $Shared.Stop) {
        $pipe = New-GatePipe $PipeName
        try {
            $wait = $pipe.WaitForConnectionAsync()
            while (-not $wait.Wait(1000)) { if ($Shared.Stop) { break } }
            if ($wait.IsCompleted) { Invoke-Request $pipe }
        }
        catch { Log ('ERROR read lane: ' + $_.Exception.Message) }
        finally {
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
$readSaid = $false
while ($true) {
    $pipe = New-GatePipe
    try {
        $pipe.WaitForConnection()
        Invoke-Request $pipe
    }
    catch { Log ('ERROR ' + $_.Exception.Message) }
    finally {
        $Shared.Holds = ''
        try { if ($pipe.IsConnected) { $pipe.WaitForPipeDrain(); $pipe.Disconnect() } } catch { Log ('HUNG UP before the answer was read: ' + $_.Exception.Message) }
        $pipe.Dispose()
    }
    # A read lane that ended on its own says why here, once: its pings and
    # reads are refused until the broker starts again.
    if ($readRun.IsCompleted -and -not $readSaid) { $readSaid = $true; Log ('ERROR the read lane ended: ' + ((@($readLane.Streams.Error | ForEach-Object { $_.ToString() }) -join ' ') + ' ' + $(if ($readLane.InvocationStateInfo.Reason) { $readLane.InvocationStateInfo.Reason.Message })).Trim()) }
    $onDisk = Get-ThornswoodGateFileLine $Root
    if ($onDisk -cne $StartedOn) { Log ('BROKER handing over: its files on disk are now ' + $onDisk); break }
}
# The read lane ends its read, if it runs one, and opens its pipe no more;
# then the process ends, and Update-Gate's task starts the new files.
$Shared.Stop = $true
if (-not $readRun.AsyncWaitHandle.WaitOne([TimeSpan]::FromMinutes(20))) { Log 'the read lane still ran a read 20 minutes after the hand over, so it ends with the broker' }
exit 0
