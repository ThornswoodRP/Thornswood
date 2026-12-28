<#
  test-4743-connect-listener.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4743-connect-listener.ps1

  Connect Discord listens on 127.0.0.1 for the site's answer, and takes it
  only when it is from this machine, carries this attempt's nonce and a
  one-time code, and the site trades that code for the sign-in (#4701).
  Nothing ran that listener (#4743), so a change that dropped the nonce check
  passed every build, and a web page open at the wrong moment could then link
  the launcher to its own account.

  Drives the real listener, Discord.Listen, the half of Connect that does not
  open a browser, against a stand-in for the site's exchange door on a
  loopback port of its own. Discord.Site is a constant, so the copy built here
  has only that one line changed to the stand-in's address. In order:
    1. this attempt's answer with no code, the shape an old site sends with
       the sign-in in the address, is refused and ends the attempt, with
       nothing saved and nothing asked of the site;
    2. this attempt's answer with a code the site will not take (spent, run
       out or lost to a restart) is refused and ends the attempt, with nothing
       saved and the person asked to sign in again;
    3. an answer with another nonce is refused and the listener keeps waiting,
       and then this attempt's answer with a code the site takes is saved,
       after one ask of the site with that code and this nonce.
  Saved means what Discord.Save keeps (Discord.Ticket and Name) on every
  machine, and on Windows also what it wrote, read back from the disk: the
  ticket file is encrypted with DPAPI, which only Windows has.

  Then it proves itself: it builds Discord.cs again with the nonce check taken
  out, and again with the exchange's answer ignored, and holds that the same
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

# The lines that decide, as Discord.cs has them. The copies below are made
# from them, so each has to be there as it is.
$siteLine = 'public const string Site = "https://thornswood.net";'
$nonceCheck = 'if (!local || string.IsNullOrEmpty(nonce) || !string.Equals(saw, nonce, StringComparison.Ordinal))'
$exchangeCheck = 'if (code != null && !Exchange(code, nonce, out gotTicket, out gotName, out gotAvatar, out why)) code = null;'
Yes 'CodeFrom takes an answer only from this machine with this attempt''s nonce' ($discord.Contains($nonceCheck))
Yes 'and Discord.Listen takes it only when the site trades its code for the sign-in' ($discord.Contains($exchangeCheck))
Yes 'and Connect hands its listener and its nonce to Discord.Listen' ($discord.Contains('Listen(listener, nonce, TimeSpan.FromMinutes(2), onDone);'))
Yes 'Discord.cs names the site in the one constant the stand-in replaces' ($discord.Contains($siteLine))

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

# The stand-in site's port: one the system hands out, well apart from
# Connect's own twenty.
$probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
$probe.Start(); $sitePort = ([Net.IPEndPoint]$probe.LocalEndpoint).Port; $probe.Stop()
$standInSite = 'public const string Site = "http://127.0.0.1:' + $sitePort + '";'

$driver = @'
using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Text;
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
        const string Nonce = "5e1f0c7a5e1f0c7a5e1f0c7a5e1f0c7a5e1f0c7a5e1f0c7a";
        const string Good = "good-code-good-code-good-code-01";
        const string Spent = "spent-code-spent-code-spent-code";

        static int fail;
        static int asks;
        static string lastAsk = "";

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

        // The site's exchange door, as test-7023-launcher-code.js holds the
        // real one: this nonce and the good code give the sign-in, anything
        // else is 400 {"why":"code"}.
        static void StandInSite(HttpListener site)
        {
            while (true)
            {
                HttpListenerContext ctx;
                try { ctx = site.GetContext(); }
                catch { return; }
                string body;
                using (var rd = new StreamReader(ctx.Request.InputStream, Encoding.UTF8)) body = rd.ReadToEnd();
                bool door = ctx.Request.HttpMethod == "POST" && ctx.Request.Url.AbsolutePath == "/api/launcher/exchange";
                if (door) { Interlocked.Increment(ref asks); lastAsk = body; }
                bool good = door && body == "{\"code\":\"" + Good + "\",\"nonce\":\"" + Nonce + "\"}";
                byte[] reply = Encoding.UTF8.GetBytes(good
                    ? "{\"ticket\":\"made-up-this-account\",\"name\":\"Right\",\"avatar\":\"\"}"
                    : "{\"why\":\"code\"}");
                ctx.Response.StatusCode = good ? 200 : 400;
                ctx.Response.ContentType = "application/json";
                ctx.Response.ContentLength64 = reply.Length;
                ctx.Response.OutputStream.Write(reply, 0, reply.Length);
                ctx.Response.Close();
            }
        }

        // One attempt: a listener as Connect opens it, Listen on it, the asks
        // made in turn, and what Listen ended with.
        static bool Attempt(string what, string[] queries, int[] statuses, out bool ok, out string said)
        {
            ok = false; said = null;
            int port;
            var listener = Discord.OpenLoopback(out port);
            Yes(what + ": Discord.OpenLoopback starts on one of 127.0.0.1:" + Discord.FirstPort + " to " + (Discord.FirstPort + Discord.PortCount - 1) + " (" + port + ")",
                listener != null && port >= Discord.FirstPort && port < Discord.FirstPort + Discord.PortCount);
            if (listener == null) return false;

            bool called = false, gotOk = false;
            string gotSaid = null;
            var run = new Thread(delegate ()
            {
                Discord.Listen(listener, Nonce, TimeSpan.FromSeconds(60),
                               delegate (bool o, string who) { called = true; gotOk = o; gotSaid = who; });
            });
            run.IsBackground = true;
            run.Start();

            string at = "http://127.0.0.1:" + port + "/thornswood?";
            using (var http = new HttpClient())
            {
                http.Timeout = TimeSpan.FromSeconds(20);
                for (int i = 0; i < queries.Length; i++) statuses[i] = Ask(http, at + queries[i]);
            }
            bool ended = run.Join(TimeSpan.FromSeconds(20));
            ok = gotOk; said = gotSaid;
            return ended && called;
        }

        static int Main(string[] args)
        {
            string dir = args[0];
            int sitePort = int.Parse(args[1]);
            Discord.Folder = dir;

            var site = new HttpListener();
            site.Prefixes.Add("http://127.0.0.1:" + sitePort + "/");
            site.Start();
            var siteRun = new Thread(delegate () { StandInSite(site); });
            siteRun.IsBackground = true;
            siteRun.Start();

            bool ok; string said;
            int[] st;

            // 1. This attempt's answer with no code: what an old site sends.
            st = new int[1];
            bool ended = Attempt("an old site's answer", new[] { "nonce=" + Nonce + "&ticket=made-up-old-site&name=Old" }, st, out ok, out said);
            Yes("this attempt's answer with no code is refused (400)", st[0] == 400);
            Yes("  and ends the attempt, saying the site may be older", ended && !ok && said != null && said.Contains("older than this launcher"));
            Yes("  and nothing is saved, and nothing asked of the site", Discord.Ticket == null && asks == 0);

            // 2. This attempt's answer with a code the site will not take.
            st = new int[1];
            ended = Attempt("a spent code", new[] { "nonce=" + Nonce + "&code=" + Spent }, st, out ok, out said);
            Yes("a code the site will not take is refused (400)", st[0] == 400);
            Yes("  and ends the attempt, asking to sign in again", ended && !ok && said != null && said.Contains("sign in again"));
            Yes("  and nothing is saved", Discord.Ticket == null && asks == 1);

            // 3. Another nonce is ignored, then this attempt's good code is taken.
            st = new int[2];
            ended = Attempt("the right answer", new[] { "nonce=0123456789abcdef&code=" + Good, "nonce=" + Nonce + "&code=" + Good }, st, out ok, out said);
            Yes("an answer with another nonce is refused (400)", st[0] == 400);
            Yes("this attempt's nonce with a code the site takes is taken (200)", st[1] == 200);
            Yes("  the site was asked once more, with that code and this nonce in the body", asks == 2 &&
                lastAsk == "{\"code\":\"" + Good + "\",\"nonce\":\"" + Nonce + "\"}");
            Yes("  the listener ends once it has taken one, and says it linked, with the name that came back", ended && ok && said == "Right");
            Yes("what Save kept is the sign-in and name the site gave", Discord.Ticket == "made-up-this-account" && Discord.Name == "Right");

            if (OperatingSystem.IsWindows())
            {
                // Setting the folder again drops what Save kept, so this is the disk.
                Discord.Folder = dir;
                Yes("and what it wrote, read back from the disk, is the right one", Discord.Ticket == "made-up-this-account" && Discord.Name == "Right");
            }
            else Console.WriteLine("SKIP  the read back from the disk: the ticket file is encrypted with DPAPI, which only Windows has");

            site.Stop();
            return fail == 0 ? 0 : 1;
        }
    }
}
'@

$others = @('Secrets.cs', 'Swallow.cs', 'Failure.cs', 'Http.cs', 'Reach.cs', 'WholeFile.cs') | ForEach-Object { Join-Path $app $_ }

function Build-With([string]$text, [string]$name) {
    $copyDir = Join-Path $tmp ($name + '-src')
    New-Item -ItemType Directory -Force -Path $copyDir | Out-Null
    $copy = Join-Path $copyDir 'Discord.cs'
    [IO.File]::WriteAllText($copy, $text.Replace($siteLine, $standInSite), (New-Object Text.UTF8Encoding($false)))
    try { return Build-LauncherCode -Exe -Main 'Thornswood.ListenTest' -Source $driver -File (@($copy) + $others) }
    catch { ($_.Exception.Message -split "`n") | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" }; return $null }
}

function Run-In([string]$exe, [string]$name) {
    $dir = Join-Path $tmp $name
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $said = @(Invoke-LauncherExe $exe $dir ([string]$sitePort))
    [pscustomobject]@{ Said = $said; Exit = $LASTEXITCODE }
}

# The real listener, with only the site's address pointed at the stand-in.
$exe = Build-With $discord 'Real'
Yes 'Discord.cs compiles with Discord.Listen under the .NET SDK the launcher builds with' ($null -ne $exe)
if (-not $exe) { Done }
$real = Run-In $exe 'Real'
$real.Said | ForEach-Object { Write-Host "   $_" }
Yes 'the real listener refuses another nonce, no code and a code the site will not take, and saves only the right one' ($real.Exit -eq 0)

# The same driver against the listener with each check taken out. Each must fail.
foreach ($cut in @(
    @{ Name = 'NoNonce';    From = $nonceCheck;    To = 'if (!local)';
       What = 'the nonce check';             Want = 'FAIL  an answer with another nonce is refused (400)' },
    @{ Name = 'NoExchange'; From = $exchangeCheck; To = 'if (code != null) Exchange(code, nonce, out gotTicket, out gotName, out gotAvatar, out why);';
       What = 'the exchange''s answer';      Want = 'FAIL  a code the site will not take is refused (400)' }
)) {
    $cutExe = Build-With ($discord.Replace($cut.From, $cut.To)) $cut.Name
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
