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
       ping's own one step lookup and connect is gone, and ServerReach asks
       Windows and Cloudflare's resolver once each and never again;
    6. a name this PC's own lookup cannot answer still looks up when
       Cloudflare's resolver answers it, a CNAME row is passed by, a name
       Windows answers (localhost) is taken from Windows, and both failing is
       said with both reasons;
    7. every launcher request through Http.cs connects to the address
       ServerReach gives (a request to a name only the stand-in resolver
       knows reaches a listener here), and Play writes that address, with
       the name and the address beside it, into the game's client settings,
       so the game needs no lookup of its own.

  HOW. Builds launcher\app as it is with a small program of its own
  (Build-LauncherCode -Launcher, tests\Launcher-Csc.ps1) and runs it against
  a listener of its own on 127.0.0.1, names under .invalid, which no name
  lookup anywhere answers (RFC 6761), and a stand-in for Cloudflare's resolver
  on 127.0.0.1 (ServerReach.ResolverUrl) that answers those names the way
  Cloudflare's JSON API does. Nothing leaves this machine but this PC's own
  lookups of those names, and nothing under C:\Thornswood is read or
  written. Runs on Linux and Windows alike.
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
Yes 'ServerReach asks Windows (Dns.GetHostAddressesAsync) once and nothing else of Dns' (([regex]::Matches($reach, 'Dns\.')).Count -eq 1 -and $reach -match 'Dns\.GetHostAddressesAsync\(host, stop\)')
Yes 'ServerReach asks Cloudflare''s resolver by its numbers, over HTTPS' ($reach -match 'internal static string ResolverUrl = "https://1\.1\.1\.1/dns-query";')
Yes 'Lookup asks both at the same moment and waits for the second only when the first gave nothing' ($reach -match '(?s)Task<Answer> pc = AskWindows\(.*?Task<Answer> cf = AskCloudflare\(.*?await Task\.WhenAny\(pc, cf\).*?if \(!a\.Found\)\s*\{\s*Answer b = await other')
$httpCs = Source 'Http.cs'
Yes 'every launcher request through Http.cs connects through ServerReach.Open' ($httpCs -match 'new SocketsHttpHandler \{ UseCookies = false, ConnectCallback = ServerReach\.Open \}')
Yes 'Play looks the name up off the window''s thread and points the game at the address it gave' ($play -match '(?s)await OffThread\(delegate \{ joinLook = ServerReach\.Lookup\(cfg\.ServerAddress, ServerReach\.LookupWaitMs\); \}\);\s*string join = AutoJoin\.Apply\(cfg, ServerReach\.ForGame\(joinLook\)')
$autoJoin = Source 'AutoJoin.cs'
Yes 'AutoJoin writes the address as server-ip and master, the name and the address beside it' ($autoJoin -match 'SetString\(before, "server-ip", target\)' -and $autoJoin -match 'SetString\(after, "thornswood-name", host\)' -and $autoJoin -match 'SetString\(after, "thornswood-address", target\)' -and $autoJoin -match '"master", "http://" \+ target \+')
$frontJs = (Get-Content -Raw -LiteralPath (Join-Path (Join-Path (Join-Path $repo 'game') 'plugins') 'thornswood-front.js')) -replace "`r`n", "`n"
Yes 'the front plugin reads the server''s own HTTP at the address and goes by the name for which server it is' ($frontJs -match "const RESOURCE_URL = ADDRESS \?" -and $frontJs -match "ADDRESS === String\(client\['thornswood-address'\]")
$diagCs = Source 'Diag.cs'
Yes 'the Diagnostics page''s server reading says the ping''s step, not that hosts drop the packet' ($diagCs -notmatch 'Plenty of hosts drop' -and $diagCs -match 'string\.IsNullOrEmpty\(reach\) \?' -and (Source 'Pages.cs') -match 'VoiceKey\(\), reachSaid\)' -and $shell -match 'reachSaid = line;')
$onlineCs = Source 'Online.cs'
Yes 'the server line shows a headcount only as the server said it, never seats beside no reply' ($onlineCs -match 'if \(c == null \|\| !c\.Known\) return "";' -and $onlineCs -notmatch '"room for "')
Yes 'ServerReach has no loop that asks again' ($reach -notmatch '\bwhile\s*\(' -and $reach -notmatch '\bfor\s*\(\s*int')

$program = @'
using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Text;
using System.Threading;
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

        // A tiny HTTP server on 127.0.0.1: one answer per connection, made
        // by answer(path), then the connection is closed.
        static int Serve(Func<string, string> answer)
        {
            var l = new TcpListener(IPAddress.Loopback, 0);
            l.Start();
            var t = new Thread(() =>
            {
                for (;;)
                {
                    TcpClient c;
                    try { c = l.AcceptTcpClient(); } catch (SocketException) { return; }
                    ThreadPool.QueueUserWorkItem(_ =>
                    {
                        // A resolver ask the launcher stopped (the other
                        // resolver answered first) hangs up mid-answer.
                        try { using (c) Answer(c, answer); } catch (IOException) { }
                    });
                }
            }) { IsBackground = true };
            t.Start();
            return ((IPEndPoint)l.LocalEndpoint).Port;
        }

        static void Answer(TcpClient c, Func<string, string> answer)
        {
                        {
                            NetworkStream ns = c.GetStream();
                            var head = new StringBuilder();
                            var one = new byte[1];
                            while (!head.ToString().EndsWith("\r\n\r\n") && ns.Read(one, 0, 1) == 1) head.Append((char)one[0]);
                            string line = head.ToString().Split('\n')[0];
                            string path = line.Split(' ').Length > 1 ? line.Split(' ')[1] : "/";
                            string body = answer(path);
                            if (body == null) { Thread.Sleep(3000); return; }
                            byte[] b = Encoding.UTF8.GetBytes(body);
                            byte[] h = Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: application/dns-json\r\nContent-Length: " + b.Length + "\r\nConnection: close\r\n\r\n");
                            ns.Write(h, 0, h.Length);
                            ns.Write(b, 0, b.Length);
                        }
        }

        static string Resolve(string path)
        {
            string name = path.Contains("name=") ? Uri.UnescapeDataString(path.Split(new[] { "name=" }, StringSplitOptions.None)[1].Split('&')[0]) : "";
            if (name == "game.reach-harness.invalid")
                return "{\"Status\":0,\"Answer\":[{\"name\":\"game.reach-harness.invalid\",\"type\":5,\"TTL\":300,\"data\":\"box.reach-harness.invalid.\"},{\"name\":\"box.reach-harness.invalid\",\"type\":1,\"TTL\":300,\"data\":\"127.0.0.1\"}]}";
            if (name == "slow.reach-harness.invalid") return null;
            return "{\"Status\":3}";
        }

        static int Main()
        {
            // The stand-in for Cloudflare's resolver.
            ServerReach.ResolverUrl = "http://127.0.0.1:" + Serve(Resolve) + "/dns-query";

            // 1. A name no lookup answers.
            ServerReach.Look none = ServerReach.Lookup("no-such-server.thornswood-harness.invalid", ServerReach.LookupWaitMs);
            Yes("a name that cannot be looked up is not found", !none.Found && none.Addresses.Length == 0);
            Yes("the reason gives this PC's own lookup and Cloudflare's resolver (" + none.Why + ")",
                none.Why.Contains("name lookup") && none.Why.Contains(", and Cloudflare's resolver said there is no such name"));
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

            // 6. Two resolvers, the first address either gives.
            ServerReach.Look cf = ServerReach.Lookup("game.reach-harness.invalid", ServerReach.LookupWaitMs);
            Yes("a name this PC's lookup cannot answer looks up when Cloudflare's resolver answers it (" + cf.Why + ")",
                cf.Found && cf.Addresses.Length == 1 && cf.Addresses[0].Equals(IPAddress.Loopback) && cf.By == "Cloudflare's resolver");
            Yes("the game is given that address", ServerReach.ForGame(cf) == "127.0.0.1");
            string cfLine = ServerReach.Said(cf, bothUp);
            Yes("the log says which resolver gave it (" + cfLine + ")", cfLine.Contains("game.reach-harness.invalid looked up in ") && cfLine.Contains(" by Cloudflare's resolver"));
            ServerReach.Look local = ServerReach.Lookup("localhost", ServerReach.LookupWaitMs);
            Yes("a name only Windows answers (localhost) is taken from this PC (" + local.By + ")", local.Found && local.By == "this PC" && local.PcMissed == "");
            Yes("the game is given its IPv4 address", ServerReach.ForGame(local) == "127.0.0.1");
            var mixed = new ServerReach.Look { Host = "x", Addresses = new[] { IPAddress.IPv6Loopback, IPAddress.Parse("203.0.113.9") } };
            Yes("an IPv4 address goes to the game before an IPv6 one", ServerReach.ForGame(mixed) == "203.0.113.9");
            Yes("no address gives the game nothing to point at", ServerReach.ForGame(none) == null);
            ServerReach.Look slow = ServerReach.Lookup("slow.reach-harness.invalid", 1500);
            Yes("a resolver that does not answer is said as no answer in its wait (" + slow.Why + ")",
                !slow.Found && slow.Why.Contains("Cloudflare's resolver gave no answer in 1.5 seconds") && slow.Ms < 2900);
            var missed = new ServerReach.Look { Host = "x", Addresses = new[] { IPAddress.Loopback }, By = "Cloudflare's resolver", PcMissed = "this PC's name lookup (DNS) said there is no such name" };
            Yes("this PC's own lookup missing is a key of its own, even with every server answering", ServerReach.Key(missed, bothUp) == ServerReach.AllAnswer + ", this PC's lookup missed");
            Yes("and the line says what this PC's lookup said", ServerReach.Said(missed, bothUp).Contains("(this PC's name lookup (DNS) said there is no such name, so the game is given the address Cloudflare's resolver gave)"));
            string saved = ServerReach.ResolverUrl;
            var gone = new TcpListener(IPAddress.Loopback, 0);
            gone.Start();
            int nobody = ((IPEndPoint)gone.LocalEndpoint).Port;
            gone.Stop();
            ServerReach.ResolverUrl = "http://127.0.0.1:" + nobody + "/dns-query";
            ServerReach.Look cut = ServerReach.Lookup("game.reach-harness.invalid", ServerReach.LookupWaitMs);
            Yes("a resolver that cannot be reached is said as such (" + cut.Why + ")", !cut.Found && cut.Why.Contains("Cloudflare's resolver could not be reached"));
            ServerReach.ResolverUrl = saved;

            // 7. A launcher request to a name only the stand-in resolver
            // knows reaches the listener at the address it gave.
            int site = Serve(path => "hello " + path);
            string got;
            try
            {
                using (var http = new HttpClient(new SocketsHttpHandler { ConnectCallback = ServerReach.Open }))
                    got = http.GetStringAsync("http://game.reach-harness.invalid:" + site + "/feed").GetAwaiter().GetResult();
            }
            catch (Exception ex) { got = "threw " + ex.GetType().Name + ": " + ex.Message; }
            Yes("a request connects to the address the lookup gave, not this PC's own lookup (" + got + ")", got == "hello /feed");
            string refused;
            try
            {
                using (var http = new HttpClient(new SocketsHttpHandler { ConnectCallback = ServerReach.Open }))
                    refused = http.GetStringAsync("http://gone.reach-harness.invalid:" + site + "/").GetAwaiter().GetResult();
            }
            catch (HttpRequestException ex) { refused = ex.Message; }
            Yes("a name that does not look up stops the request with both reasons (" + refused + ")", refused.Contains("could not look up gone.reach-harness.invalid: ") && refused.Contains("Cloudflare's resolver said there is no such name"));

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
    Yes 'the program ran to its end with every check' ($code -eq 0 -and @($lines | Where-Object { $_ -match '^(PASS|FAIL)  ' }).Count -eq 29)
}

Write-Host ''
Write-Host "$($script:pass) passed, $($script:fail) failed"
if ($script:fail -gt 0) { exit 1 }
exit 0
