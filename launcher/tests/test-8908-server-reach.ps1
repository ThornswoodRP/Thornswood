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

  What it proves (test-8908-name-lookup.ps1 holds the server test's words,
  the Play page and Diagnostics):
    1. a name this PC's own lookup cannot answer still looks up when
       Cloudflare's resolver answers it, a CNAME row is passed by, a name
       Windows answers (localhost) is taken from Windows, both failing is
       said with both reasons, a resolver that does not answer is said as no
       answer in its wait, and one that cannot be reached is said as such;
    2. the game is given an IPv4 address before an IPv6 one, and nothing
       when the name did not look up;
    3. when this PC's own lookup failed and Cloudflare's resolver gave the
       address, the server test's line says so;
    4. every launcher request through Http.cs connects to the address Reach
       gives (a request to a name only the stand-in resolver knows reaches a
       listener here), and a name neither knows stops it with both reasons;
    5. read from the source: Reach asks Windows and Cloudflare's resolver
       once each, at the same moment, and never again; SkyMp.Up (which
       ShellPlay.EnsureServer asks off the window's thread) goes through
       Reach.Look; Play points the game at the address, with the name and the
       address beside it in the client settings, so the game needs no lookup
       of its own; the front plugin goes by the name for which server it is;
       and the server line shows a headcount only as the server said it.

  HOW. Builds launcher\app as it is with a small program of its own
  (Build-LauncherCode -Launcher, tests\Launcher-Csc.ps1) and runs it against
  a listener of its own on 127.0.0.1, names under .invalid, which no name
  lookup anywhere answers (RFC 6761), and a stand-in for Cloudflare's resolver
  on 127.0.0.1 (Reach.ResolverUrl) that answers those names the way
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
$play = Source 'ShellPlay.cs'
$reach = Source 'Reach.cs'

# 5. The callers, read from the source.
$ensure = [regex]::Match($play, '(?s)static async Task<bool> EnsureServer\(\).*?\n        \}\n').Value
$skymp = Source 'SkyMp.cs'
$upOut = [regex]::Match($skymp, '(?s)public static bool Up\(Config cfg, out Reach\.Result reach\).*?\n        \}\n').Value
Yes 'SkyMp.Up looks the name up and asks the port at the address it gave, through Reach.Look' ($upOut -match 'Reach\.Look\(cfg\.ServerAddress, new int\[\] \{ port \}, 2000, false\)' -and $skymp -notmatch 'BeginConnect')
Yes 'ShellPlay.EnsureServer asks SkyMp.Up off the window''s thread, keeping the whole test' ($ensure -match 'await OffThread\(delegate \{ up = SkyMp\.Up\(cfg, out reach\); \}\);' -and $ensure -notmatch 'SkyMp\.Up\(cfg\)\)')
Yes 'ShellPlay.EnsureServer says which step failed before starting anyway' ($ensure -match 'Reach\.Line\(reach, port\)' -and $ensure -match 'This PC could not look up the server''s name\.')
Yes 'Reach asks Windows (Dns.GetHostAddressesAsync) once and nothing else of Dns' (([regex]::Matches($reach, 'Dns\.')).Count -eq 1 -and $reach -match 'Dns\.GetHostAddressesAsync\(host, stop\)')
Yes 'Reach asks Cloudflare''s resolver by its numbers, over HTTPS' ($reach -match 'public static string ResolverUrl = "https://1\.1\.1\.1/dns-query";')
Yes 'Lookup asks both at the same moment and waits for the second only when the first gave nothing' ($reach -match '(?s)Task<Answer> pc = AskWindows\(.*?Task<Answer> cf = AskCloudflare\(.*?await Task\.WhenAny\(pc, cf\).*?if \(!a\.Found\)\s*\{\s*Answer b = await other')
Yes 'Reach.Look looks the name up through both resolvers' ($reach -match 'Resolved name = Lookup\(r\.Host, LookupWaitMs\);')
$httpCs = Source 'Http.cs'
Yes 'every launcher request through Http.cs connects through Reach.Open' ($httpCs -match 'new SocketsHttpHandler \{ UseCookies = false, ConnectCallback = Reach\.Open \}')
Yes 'Play looks the name up off the window''s thread and points the game at the address it gave' ($play -match '(?s)await OffThread\(delegate \{ joinName = Reach\.Lookup\(cfg\.ServerAddress, Reach\.LookupWaitMs\); \}\);\s*string join = AutoJoin\.Apply\(cfg, Reach\.ForGame\(joinName\)')
$autoJoin = Source 'AutoJoin.cs'
Yes 'AutoJoin writes the address as server-ip and master, the name and the address beside it' ($autoJoin -match 'SetString\(before, "server-ip", target\)' -and $autoJoin -match 'SetString\(after, "thornswood-name", host\)' -and $autoJoin -match 'SetString\(after, "thornswood-address", target\)' -and $autoJoin -match '"master", "http://" \+ target \+')
$frontJs = (Get-Content -Raw -LiteralPath (Join-Path (Join-Path (Join-Path $repo 'game') 'plugins') 'thornswood-front.js')) -replace "`r`n", "`n"
Yes 'the front plugin reads the server''s own HTTP at the address and goes by the name for which server it is' ($frontJs -match "const RESOURCE_URL = ADDRESS \?" -and $frontJs -match "ADDRESS === String\(client\['thornswood-address'\]")
$onlineCs = Source 'Online.cs'
Yes 'the server line shows a headcount only as the server said it, never seats beside no reply' ($onlineCs -match 'if \(c == null \|\| !c\.Known\) return "";' -and $onlineCs -notmatch '"room for "')
Yes 'Reach has no loop that asks again' ($reach -notmatch '\bwhile\s*\(' -and $reach -notmatch '\bfor\s*\(\s*;')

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
            Reach.ResolverUrl = "http://127.0.0.1:" + Serve(Resolve) + "/dns-query";

            // 1. Two resolvers, the first address either gives.
            Reach.Resolved none = Reach.Lookup("no-such-server.thornswood-harness.invalid", Reach.LookupWaitMs);
            Yes("a name neither resolver knows is not found", !none.Found && none.Addresses.Length == 0);
            Yes("the reason gives this PC's own lookup and Cloudflare's resolver (" + none.Why + ")",
                none.Why.StartsWith("this PC's own lookup ") && none.Why.Contains(", and Cloudflare's resolver said there is no such name"));
            Yes("no name at all is said as such", Reach.Lookup("  ", 100).Why == "no server name is set");
            Reach.Resolved here = Reach.Lookup("127.0.0.1", Reach.LookupWaitMs);
            Yes("an address written as numbers is taken as it is, with no lookup", here.Found && here.Addresses.Length == 1 && here.Ms == 0 && here.Why == "");
            Reach.Resolved cf = Reach.Lookup("game.reach-harness.invalid", Reach.LookupWaitMs);
            Yes("a name this PC's lookup cannot answer looks up when Cloudflare's resolver answers it (" + cf.Why + ")",
                cf.Found && cf.Addresses.Length == 1 && cf.Addresses[0].Equals(IPAddress.Loopback) && cf.By == "Cloudflare's resolver");
            Reach.Resolved local = Reach.Lookup("localhost", Reach.LookupWaitMs);
            Yes("a name only Windows answers (localhost) is taken from this PC (" + local.By + ")", local.Found && local.By == "this PC" && local.PcMissed == "");
            Reach.Resolved slow = Reach.Lookup("slow.reach-harness.invalid", 1500);
            Yes("a resolver that does not answer is said as no answer in its wait (" + slow.Why + ")",
                !slow.Found && slow.Why.Contains("Cloudflare's resolver gave no answer in 1.5 seconds") && slow.Ms < 2900);
            string saved = Reach.ResolverUrl;
            var gone = new TcpListener(IPAddress.Loopback, 0);
            gone.Start();
            int nobody = ((IPEndPoint)gone.LocalEndpoint).Port;
            gone.Stop();
            Reach.ResolverUrl = "http://127.0.0.1:" + nobody + "/dns-query";
            Reach.Resolved cut = Reach.Lookup("game.reach-harness.invalid", Reach.LookupWaitMs);
            Yes("a resolver that cannot be reached is said as such (" + cut.Why + ")", !cut.Found && cut.Why.Contains("Cloudflare's resolver could not be reached"));
            Reach.ResolverUrl = saved;

            // 2. The address the game is given.
            Yes("the game is given the address Cloudflare's resolver gave", Reach.ForGame(cf) == "127.0.0.1");
            Yes("the game is given localhost's IPv4 address", Reach.ForGame(local) == "127.0.0.1");
            var mixed = new Reach.Resolved { Host = "x", Addresses = new[] { IPAddress.IPv6Loopback, IPAddress.Parse("203.0.113.9") } };
            Yes("an IPv4 address goes to the game before an IPv6 one", Reach.ForGame(mixed) == "203.0.113.9");
            Yes("no address gives the game nothing to point at", Reach.ForGame(none) == null && Reach.ForGame(null) == null);

            // 3. The server test's line when this PC's own lookup missed.
            var missed = new Reach.Result { Host = "x", Address = IPAddress.Loopback, Ports = new[] { 3000 }, Tcp = new long[] { 40 },
                PcMissed = "this PC's own lookup failed (the name was not found)" };
            string missedLine = Reach.Line(missed, 3000);
            Yes("the line says the address came from Cloudflare's resolver and why (" + missedLine + ")",
                missedLine.EndsWith("The address came from Cloudflare's resolver, because this PC's own lookup failed (the name was not found)."));
            missed.PcMissed = "";
            Yes("and says nothing of resolvers when this PC's own lookup answered", Reach.Line(missed, 3000) == "x is 127.0.0.1 and the server answers on port 3000.");

            // 4. A launcher request to a name only the stand-in resolver
            // knows reaches the listener at the address it gave.
            int site = Serve(path => "hello " + path);
            string got;
            try
            {
                using (var http = new HttpClient(new SocketsHttpHandler { ConnectCallback = Reach.Open }))
                    got = http.GetStringAsync("http://game.reach-harness.invalid:" + site + "/feed").GetAwaiter().GetResult();
            }
            catch (Exception ex) { got = "threw " + ex.GetType().Name + ": " + ex.Message; }
            Yes("a request connects to the address the lookup gave, not this PC's own lookup (" + got + ")", got == "hello /feed");
            string refused;
            try
            {
                using (var http = new HttpClient(new SocketsHttpHandler { ConnectCallback = Reach.Open }))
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
    Yes 'the program ran to its end with every check' ($code -eq 0 -and @($lines | Where-Object { $_ -match '^(PASS|FAIL)  ' }).Count -eq 16)
}

Write-Host ''
Write-Host "$($script:pass) passed, $($script:fail) failed"
if ($script:fail -gt 0) { exit 1 }
exit 0
