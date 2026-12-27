<#
  test-4743-connect-listener.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4743-connect-listener.ps1

  Connect Discord listens on 127.0.0.1 for the site to send the sign-in back,
  and takes it only when it carries the one-time code (the nonce) this
  attempt sent out and a ticket. Nothing ran that listener (#4743), so a
  change that dropped the code check passed every build, and a web page open
  at the wrong moment could then link the launcher to its own account.

  Drives the real listener, Discord.Listen, the half of Connect that does not
  open a browser: on a port of its own it sends a wrong code with a ticket,
  the right code with no ticket, and the right code with a ticket, and holds
  that the first two are refused and nothing is saved, and only the last is
  saved. Saved means what Discord.Save keeps (Discord.Ticket and Name) on
  every machine, and on Windows also what it wrote, read back from the disk:
  the ticket file is encrypted with DPAPI, which only Windows has.

  Then it proves itself: it builds Discord.cs again with the code check taken
  out, and again with the ticket check taken out, and holds that the same
  driver fails on each.

  Compiles the real Discord.cs with the stand-ins test-discord-forget.ps1
  uses, with the .NET SDK the launcher builds with. Opens no browser, sends
  nothing off this machine, and writes only under its own temp folder.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Windows.ps1')      # $OnWindows and the Windows folder (#2957)
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')   # the .NET SDK the launcher builds with (#498, #4823)
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent (Split-Path -Parent $Here)

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 } else { exit 0 }
}

$app = [IO.Path]::Combine($Repo, 'launcher', 'app')
$discordPath = Join-Path $app 'Discord.cs'
$discord = [IO.File]::ReadAllText($discordPath)

# The one line that decides. The two copies below are made from it, so it
# has to be there as it is.
$check = 'good = local && mine && !string.IsNullOrEmpty(t);'
Yes 'Discord.Listen takes an answer only when it is from this machine, carries this code and carries a ticket' ($discord.Contains($check))
Yes 'and Connect hands its listener and its code to Discord.Listen' ($discord.Contains('Listen(listener, nonce, TimeSpan.FromMinutes(2), onDone);'))

# The twenty ports Connect listens on, as Discord.cs names them (#9689).
$firstM = [regex]::Match($discord, 'internal const int FirstPort = (\d+);')
$countM = [regex]::Match($discord, 'internal const int PortCount = (\d+);')
Yes 'Discord.cs names the first of its ports and how many there are' ($firstM.Success -and $countM.Success)
if (-not ($firstM.Success -and $countM.Success)) { Done }
$first = [int]$firstM.Groups[1].Value
$last = $first + [int]$countM.Groups[1].Value - 1

# Windows hands out ports for its own use from 49152 up, and keeps whole
# blocks of them for TCP on a machine with Hyper-V, WSL or Docker (#2457). A
# block over all twenty left Connect nothing to open (#9689), so they sit
# below that range and in no block this machine keeps.
$dynamicStart = 49152
$kept = @()
if ($OnWindows) {
    $netsh = Get-WindowsPath 'System32\netsh.exe'
    $dyn = @(& $netsh int ipv4 show dynamicport tcp 2>$null) -join "`n"
    $dm = [regex]::Match($dyn, 'Start Port\s*:\s*(\d+)')
    if ($dm.Success) { $dynamicStart = [int]$dm.Groups[1].Value }
    foreach ($line in @(& $netsh int ipv4 show excludedportrange protocol=tcp 2>$null)) {
        $km = [regex]::Match([string]$line, '^\s*(\d+)\s+(\d+)')
        if ($km.Success) { $kept += , @([int]$km.Groups[1].Value, [int]$km.Groups[2].Value) }
    }
    Write-Host ('      this machine keeps for TCP: ' + $(if ($kept.Count) { ($kept | ForEach-Object { '{0}-{1}' -f $_[0], $_[1] }) -join ', ' } else { 'nothing' }) + '; it hands out ports from ' + $dynamicStart)
}
Yes ("its ports, $first to $last, sit below the ports Windows hands out, from $dynamicStart") ($last -lt $dynamicStart)
$over = @($kept | Where-Object { $_[0] -le $last -and $_[1] -ge $first })
Yes ('and none of them is in a block of ports this machine keeps' + $(if ($over.Count) { ' (' + (($over | ForEach-Object { '{0}-{1}' -f $_[0], $_[1] }) -join ', ') + ')' } else { '' })) ($over.Count -eq 0)

Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet)
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('connect-listener-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null

$driver = @'
using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Threading;

namespace Thornswood
{
    static class Paths
    {
        public static string Game = "";
        public static string LogFile = "";
    }

    public class Config { }
    public class Check
    {
        public bool Ok;
        public string Name = "";
        public string Detail = "";
    }
    static class Checks
    {
        public static Check[] All(Config c) { return new Check[0]; }
    }

    static class AutoJoin { public static int GetProfileId() { return 0; } }
    static class Updater { public static string Version = ""; }
    static class Files { public static string SkseLogDir = ""; }
    // As test-discord-forget.ps1 stands it in (test-crash-snapshot.ps1 holds the real one).
    static class CrashDump
    {
        public static string Beside(string l) { string d = Path.ChangeExtension(l, ".dmp"); return File.Exists(d) ? d : null; }
        public static string HeldSessions() { return ""; }
        public static void NoteLookedAt(string csv) { }
        public static void Remember(string crashLog, string session) { }
    }
    public class Issue
    {
        public string Text = "";
        public bool Blocking;
        public bool Absent;
        public string Plugin = "";
        public long WantSize;
        public uint WantCrc;
        public int WantIndex;
    }
    static class Verify { public static Issue[] Run() { return new Issue[0]; } }

    static class ListenTest
    {
        static int fail;
        static void Yes(string what, bool cond)
        {
            if (cond) { Console.WriteLine("PASS  " + what); }
            else { Console.WriteLine("FAIL  " + what); fail++; }
        }

        // The status the listener answered with, or -1 when nothing answered.
        static int Ask(HttpClient http, string url)
        {
            try
            {
                using (var r = http.GetAsync(url).GetAwaiter().GetResult()) return (int)r.StatusCode;
            }
            catch (Exception e) { Console.WriteLine("      no answer: " + e.GetType().Name); return -1; }
        }

        static int Main(string[] args)
        {
            string dir = args[0];
            Discord.Folder = dir;

            // The listener Connect opens, on the first of its twenty ports it
            // can start on, held from then on (#9106).
            int port;
            var listener = Discord.OpenLoopback(out port);
            Yes("Discord.OpenLoopback starts on one of 127.0.0.1:" + Discord.FirstPort + " to " + (Discord.FirstPort + Discord.PortCount - 1) + " (" + port + ")",
                listener != null && port >= Discord.FirstPort && port < Discord.FirstPort + Discord.PortCount);
            if (listener == null) return 1;

            const string code = "5e1f0c7a5e1f0c7a5e1f0c7a5e1f0c7a5e1f0c7a5e1f0c7a";
            bool called = false, ok = false;
            string said = null;
            var run = new Thread(delegate ()
            {
                Discord.Listen(listener, code, TimeSpan.FromSeconds(60),
                               delegate (bool o, string who) { called = true; ok = o; said = who; });
            });
            run.IsBackground = true;
            run.Start();

            string at = "http://127.0.0.1:" + port + "/thornswood?";
            using (var http = new HttpClient())
            {
                http.Timeout = TimeSpan.FromSeconds(20);

                int wrong = Ask(http, at + "nonce=0123456789abcdef&ticket=made-up-other-account&name=Other");
                Yes("a sign-in with the wrong one-time code is refused (400)", wrong == 400);
                Yes("and nothing is saved from it", Discord.Ticket == null && !called);

                int none = Ask(http, at + "nonce=" + code + "&name=NoTicket");
                Yes("the right code with no ticket is refused (400)", none == 400);
                Yes("and nothing is saved from it", Discord.Ticket == null && !called);

                int right = Ask(http, at + "nonce=" + code + "&ticket=made-up-this-account&name=Right");
                Yes("the right code with a ticket is taken (200)", right == 200);
            }

            Yes("the listener ends once it has taken one", run.Join(TimeSpan.FromSeconds(20)));
            Yes("and says it linked, with the name that came back", called && ok && said == "Right");
            Yes("what Save kept is the right sign-in and name", Discord.Ticket == "made-up-this-account" && Discord.Name == "Right");

            if (OperatingSystem.IsWindows())
            {
                // Setting the folder again drops what Save kept, so this is the disk.
                Discord.Folder = dir;
                Yes("and what it wrote, read back from the disk, is the right one", Discord.Ticket == "made-up-this-account" && Discord.Name == "Right");
            }
            else Console.WriteLine("SKIP  the read back from the disk: the ticket file is encrypted with DPAPI, which only Windows has");

            return fail == 0 ? 0 : 1;
        }
    }
}
'@

$others = @('Secrets.cs', 'Swallow.cs', 'Failure.cs', 'Http.cs', 'Reach.cs', 'WholeFile.cs') | ForEach-Object { Join-Path $app $_ }

function Build-With([string]$discordFile) {
    try { return Build-LauncherCode -Exe -Main 'Thornswood.ListenTest' -Source $driver -File (@($discordFile) + $others) }
    catch { ($_.Exception.Message -split "`n") | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" }; return $null }
}

function Run-In([string]$exe, [string]$name) {
    $dir = Join-Path $tmp $name
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $said = @(Invoke-LauncherExe $exe $dir)
    [pscustomobject]@{ Said = $said; Exit = $LASTEXITCODE }
}

# The real listener.
$exe = Build-With $discordPath
Yes 'Discord.cs compiles with Discord.Listen under the .NET SDK the launcher builds with' ($null -ne $exe)
if (-not $exe) { Done }
$real = Run-In $exe 'Real'
$real.Said | ForEach-Object { Write-Host "   $_" }
Yes 'the real listener refuses the wrong code and the missing ticket, and saves only the right one' ($real.Exit -eq 0)

# The same driver against the listener with each check taken out. Each must fail.
foreach ($cut in @(
    @{ Name = 'NoCode';   Line = 'good = local && !string.IsNullOrEmpty(t);'; What = 'the one-time code check'; Want = 'FAIL  a sign-in with the wrong one-time code is refused (400)' },
    @{ Name = 'NoTicket'; Line = 'good = local && mine;';                     What = 'the ticket check';       Want = 'FAIL  the right code with no ticket is refused (400)' }
)) {
    $copyDir = Join-Path $tmp ($cut.Name + '-src')
    New-Item -ItemType Directory -Force -Path $copyDir | Out-Null
    $copy = Join-Path $copyDir 'Discord.cs'
    [IO.File]::WriteAllText($copy, $discord.Replace($check, $cut.Line), (New-Object Text.UTF8Encoding($false)))
    $cutExe = Build-With $copy
    Yes ('Discord.cs with ' + $cut.What + ' taken out still compiles') ($null -ne $cutExe)
    if (-not $cutExe) { continue }
    $r = Run-In $cutExe $cut.Name
    $r.Said | ForEach-Object { Write-Host "   [$($cut.Name)] $_" }
    Yes ('with ' + $cut.What + ' taken out, this test fails') (($r.Exit -ne 0) -and ($r.Said -contains $cut.Want))
}

# Every exe this ran is its own process and has exited, so nothing should
# hold the folder: one that cannot be removed is something still running or
# still open, and is a failure, said with what was left and why.
$left = $null
try { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction Stop }
catch { $left = $_.Exception.Message }
Yes ('its scratch folder is removed' + $(if ($left) { ', but ' + $tmp + ' is left: ' + $left } else { '' })) ($null -eq $left)
Done
