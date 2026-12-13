<#
  test-8908-server-reach.ps1

      pwsh -NoProfile -File .\launcher\tests\test-8908-server-reach.ps1

  The launcher tells a game server name this PC cannot look up apart from a
  server address that does not answer, on Play and in launcher.log (#8908).

  WHY THIS EXISTS. On 13 Dec 2026 a tester's Play page said "no reply" on
  Main and Dev and the game never got in, while Patrick and another tester
  joined both. The tester's launcher.log showed this PC's own name lookups
  failing at times ("No such host is known" for the game server's name, and in
  the same bouts for GitHub, Discord and Google), and the game's own log on
  the box showed its server info read timing out and its connection to
  the game port failing. The launcher's ping looked the name up
  and connected in one step on one two second wait, so a failed lookup read
  as a server that was down, and nothing in the log said which. Testers then
  changed things in Vortex until it worked.

  What it proves:
    1. a name that cannot be looked up comes back as not found, with the
       reason in words, and the Play page's short word for it is
       "lookup failed", not "no reply";
    2. an address written as numbers is taken as it is, a port that listens
       answers at it, and a port that does not comes back as -1;
    3. the log line says which step failed: the lookup, or the address for
       one server while the other answered, or that everything answers;
    4. the key the ping writes a line on changes with the step, not with the
       times, so the log gets one line per change and not one per ping;
    5. Shell.StartPing and SkyMp.Up (which ShellPlay.EnsureServer asks off
       the window's thread) go through ServerReach, the
       ping's own one step lookup and connect is gone, and ServerReach looks
       a name up only through Windows and never asks twice.

  HOW. Builds launcher\app as it is with a small program of its own
  (Build-LauncherCode -Launcher, tests\Launcher-Csc.ps1) and runs it against
  a listener of its own on 127.0.0.1 and a name under .invalid, which no
  name lookup anywhere answers (RFC 6761). Nothing leaves this machine but
  that one lookup, and nothing under C:\Thornswood is read or written. Runs
  on Linux and Windows alike.
#>
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path (Join-Path $repo 'tests') 'Launcher-Csc.ps1')   # the build's SDK and settings
$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}

$app = Join-Path (Join-Path $repo 'launcher') 'app'
# Read with LF line ends: a Windows checkout holds these files CRLF, and the
# method bodies below are cut at a newline and the closing brace.
function Source([string]$name) { (Get-Content -Raw -LiteralPath (Join-Path $app $name)) -replace "`r`n", "`n" }
$shell = Source 'Shell.cs'
$play = Source 'ShellPlay.cs'
$reach = Source 'ServerReach.cs'

# 5. The callers, read from the source.
$ping = [regex]::Match($shell, '(?s)static void StartPing\(\).*?\n        \}\n').Value
Yes 'Shell.StartPing looks the name up through ServerReach' ($ping -match 'ServerReach\.Lookup\(host')
Yes 'Shell.StartPing connects to each port at the address the lookup gave' (([regex]::Matches($ping, 'ServerReach\.Connect\(look,')).Count -ge 2)
Yes 'Shell.StartPing pings the address the lookup gave, not the name' ($ping -match 'ping\.Send\(look\.Addresses\[0\]' -and $ping -notmatch 'ping\.Send\(host')
Yes 'the ping''s own one step lookup and connect (TcpMs) is gone' ($shell -notmatch '\bTcpMs\(')
Yes 'the ping writes what it found to launcher.log through SayReach' ($ping -match 'SayReach\(ServerReach\.Key\(look, asked\), ServerReach\.Said\(look, asked\)\)')
Yes 'the Play page word for a miss comes from ServerReach.Short' ($ping -match 'string missed = ServerReach\.Short\(look\)' -and $ping -notmatch '[?:]\s*"no reply"')
$ensure = [regex]::Match($play, '(?s)static async Task<bool> EnsureServer\(\).*?\n        \}\n').Value
$skymp = Source 'SkyMp.cs'
$upOut = [regex]::Match($skymp, '(?s)public static bool Up\(Config cfg, out ServerReach\.Look look\).*?\n        \}\n').Value
Yes 'SkyMp.Up looks the name up through ServerReach and asks the port at the address it gave' ($upOut -match 'ServerReach\.Lookup\(cfg\.ServerAddress' -and $upOut -match 'ServerReach\.Connect\(look, ResourcePortFor\(cfg\)' -and $skymp -notmatch 'BeginConnect')
Yes 'ShellPlay.EnsureServer asks SkyMp.Up off the window''s thread, keeping what the lookup gave' ($ensure -match 'await OffThread\(delegate \{ up = SkyMp\.Up\(cfg, out look\); \}\);' -and $ensure -notmatch 'SkyMp\.Up\(cfg\)\)')
Yes 'ShellPlay.EnsureServer says which step failed before starting anyway' ($ensure -match 'ServerReach\.Said\(look' -and $ensure -match 'This PC could not look up the server''s name\.')
Yes 'ServerReach looks names up only through Windows (Dns.GetHostAddressesAsync), once' (([regex]::Matches($reach, 'Dns\.')).Count -eq 1 -and $reach -match 'Dns\.GetHostAddressesAsync\(look\.Host\)')
Yes 'ServerReach has no loop that asks again' ($reach -notmatch '\bwhile\s*\(' -and $reach -notmatch '\bfor\s*\(\s*int')

$program = @'
using System;
using System.Net;
using System.Net.Sockets;
using Thornswood;

namespace ReachCheck
{
    static class Program
    {
        static int fails;
        static void Yes(string what, bool cond)
        {
            Console.WriteLine((cond ? "PASS  " : "FAIL  ") + what);
            if (!cond) fails++;
        }

        static int Main()
        {
            // 1. A name no lookup answers.
            ServerReach.Look none = ServerReach.Lookup("no-such-server.thornswood-harness.invalid", ServerReach.LookupWaitMs);
            Yes("a name that cannot be looked up is not found", !none.Found && none.Addresses.Length == 0);
            Yes("the reason says it was this PC's name lookup (" + none.Why + ")", none.Why.Contains("name lookup"));
            Yes("the Play page says lookup failed for it", ServerReach.Short(none) == "lookup failed");
            Yes("nothing is connected to for a name that did not look up", ServerReach.Connect(none, 3000, 500) == -1);
            Yes("no name at all is said as such", ServerReach.Lookup("  ", 100).Why == "no server name is set");

            // 2. An address as numbers, a port that listens and one that does not.
            ServerReach.Look here = ServerReach.Lookup("127.0.0.1", ServerReach.LookupWaitMs);
            Yes("an address written as numbers is taken as it is, with no lookup", here.Found && here.Addresses.Length == 1 && here.Ms == 0 && here.Why == "");
            Yes("the Play page says no reply when the name looked up", ServerReach.Short(here) == "no reply");
            var listener = new TcpListener(IPAddress.Loopback, 0);
            listener.Start();
            int open = ((IPEndPoint)listener.LocalEndpoint).Port;
            var spare = new TcpListener(IPAddress.Loopback, 0);
            spare.Start();
            int shut = ((IPEndPoint)spare.LocalEndpoint).Port;
            spare.Stop();
            long openMs = ServerReach.Connect(here, open, ServerReach.PingWaitMs);
            long shutMs = ServerReach.Connect(here, shut, ServerReach.PingWaitMs);
            listener.Stop();
            Yes("a port that listens answers at the address (" + openMs + " ms)", openMs >= 0);
            Yes("a port that does not listen comes back as -1", shutMs == -1);

            // 3. The log line names the step.
            var bothUp = new[] { Tuple.Create("Main", 3000, 41L), Tuple.Create("Dev", 7788, 44L) };
            var devDown = new[] { Tuple.Create("Main", 3000, 41L), Tuple.Create("Dev", 7788, -1L) };
            var bothDown = new[] { Tuple.Create("Main", 3000, -1L), Tuple.Create("Dev", 7788, -1L) };
            string lookupLine = ServerReach.Said(none, bothDown);
            Yes("a failed lookup is said as this PC not looking the name up", lookupLine.StartsWith("This PC could not look up no-such-server.thornswood-harness.invalid, the game server's name: "));
            Yes("and that Vortex has nothing to do with it", lookupLine.Contains("Vortex and the mods have nothing to do with it"));
            string devLine = ServerReach.Said(here, devDown);
            Yes("one server silent while the other answers names the silent one (" + devLine + ")",
                devLine.Contains("did not answer for Dev (port 7788)") && devLine.Contains("Main (port 3000) in 41 ms answered") && devLine.EndsWith("Dev is not answering on its own."));
            string downLine = ServerReach.Said(here, bothDown);
            Yes("both silent says the server is down or the way to it drops traffic", downLine.Contains("did not answer for Main (port 3000) or Dev (port 7788)") && downLine.Contains("Either the server is down"));
            Yes("everything answering is said as answering", ServerReach.Said(here, bothUp).StartsWith("The game server answers from this PC: 127.0.0.1 looked up in 0 ms"));

            // 4. The key changes with the step, not the times.
            var devDownLater = new[] { Tuple.Create("Main", 3000, 97L), Tuple.Create("Dev", 7788, -1L) };
            Yes("the same step with other times is the same key", ServerReach.Key(here, devDown) == ServerReach.Key(here, devDownLater));
            Yes("a failed lookup, a silent server and all answering are three keys",
                ServerReach.Key(none, bothDown) == "lookup" && ServerReach.Key(here, devDown) == "silent Dev" && ServerReach.Key(here, bothUp) == ServerReach.AllAnswer);

            return fails == 0 ? 0 : 1;
        }
    }
}
'@

$dll = $null
try { $dll = Build-LauncherCode -Launcher -Exe -Main 'ReachCheck.Program' -Source $program } catch { Write-Host ('      ' + $_.Exception.Message) }
Yes 'the launcher builds with the harness program' ([bool]$dll)
if ($dll) {
    $lines = @(Invoke-LauncherExe $dll 2>&1 | ForEach-Object { [string]$_ })
    $code = $LASTEXITCODE
    foreach ($l in $lines) {
        if ($l -match '^PASS  (.*)$') { Yes $Matches[1] $true }
        elseif ($l -match '^FAIL  (.*)$') { Yes $Matches[1] $false }
        else { Write-Host ('      ' + $l) }
    }
    Yes 'the program ran to its end with every check' ($code -eq 0 -and @($lines | Where-Object { $_ -match '^(PASS|FAIL)  ' }).Count -eq 16)
}

Write-Host ''
Write-Host "$($script:pass) passed, $($script:fail) failed"
if ($script:fail -gt 0) { exit 1 }
exit 0
