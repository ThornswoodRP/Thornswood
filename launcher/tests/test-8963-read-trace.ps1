<#
  test-8963-read-trace.ps1

      pwsh -NoProfile -File .\launcher\tests\test-8963-read-trace.ps1

  A failed read of the game server says how far it got (#8963).

  The online count (Online.cs) and the mod list (Verify.cs) are read through
  Http.GetOrNull, whose one wait covers the connect and the answer together,
  so a failed read said only "did not answer within 2500 ms" and could not
  be put down to the route, the connection or the server. ReadTrace.cs now
  watches each such read through the events .NET's own HTTP client writes,
  and a failed one is said in launcher.log with its route (direct, or the
  proxy's host and port, never its credentials), whether its connection was
  new or reused, and the connect and answer times. It only listens.

  WHAT THIS HOLDS.
    Read from the code:
      1. Online.AskPort and Verify.Manifest watch their read and say a failed
         one's trace; Online says it when its shape changes, not every ask.
      2. Http.cs is not touched by any of it: it names no ReadTrace and no
         listener, and nothing but Online.cs and Verify.cs watches a read, so
         the update downloads go through Http exactly as before.
    Built and run (the .NET SDK the launcher builds with), against servers
    on this machine:
      3. a server that takes the complete request and never answers: direct, a new
         connection, the request sent, no answer started;
      4. a server that answers once and then goes quiet on the same
         connection: the second read says it reused that connection;
      5. a port nothing listens on: no connection;
      6. through a proxy that names a user and password: the proxy's host and
         port, and neither the user nor the password;
      7. an https address is never watched;
      8. the update path: a download through Http.Send and Http.CopyBody, in
         a process with no read ever watched and in one where reads were
         watched and failed, sends the same request, gets the same bytes, and
         writes no trace.
    The built half SKIPs, never passes, without the .NET SDK.
#>
[CmdletBinding()]
param([string]$Repo)

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
if (-not $Repo) { $Repo = Split-Path -Parent (Split-Path -Parent $Here) }

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond, [string]$why = '') {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host ("FAIL  $what" + $(if ($why) { ' | ' + $why } else { '' })) }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail -gt 0) { exit 1 }
    exit 0
}
function Body([string]$text, [string]$signature) {
    $at = $text.IndexOf($signature)
    if ($at -lt 0) { return '' }
    $open = $text.IndexOf('{', $at); $depth = 0
    for ($i = $open; $i -lt $text.Length; $i++) {
        if ($text[$i] -eq '{') { $depth++ } elseif ($text[$i] -eq '}') { $depth--; if ($depth -eq 0) { return $text.Substring($at, $i - $at + 1) } }
    }
    return ''
}

$App = Join-Path (Join-Path $Repo 'launcher') 'app'
function Src([string]$name) { $p = Join-Path $App $name; if (Test-Path -LiteralPath $p) { [IO.File]::ReadAllText($p).Replace("`r", '') } else { '' } }

# ---- 1. the two reads watch, and say a failed one --------------------------------
$online = Src 'Online.cs'
$ask = Body $online 'static Count AskPort('
Yes '1. ReadTrace.cs is in the launcher' ((Src 'ReadTrace.cs').Length -gt 0)
Yes '1. Online.AskPort watches its read and keeps a failed one''s trace' (
    $ask -match 'using \(ReadTrace trace = ReadTrace\.Watch\(url\)\)' -and $ask -match 'Http\.GetOrNull\(url, 2500, Http\.DefaultReadMs, out why\)' -and
    $ask -match 'if \(raw == null && trace != null\) \{ traced = trace\.Line\(\); tracedShape = trace\.Shape; \}')
Yes '1. and says it once per shape, after the reason' (
    $ask -match '(?s)SayWhenItChanges\(resourcePort, url, why, error\);\s*(?://[^\n]*\s*)?SayTraceWhenItChanges\(resourcePort, url, traced, tracedShape\);' -and
    (Body $online 'static void SayTraceWhenItChanges(') -match 'if \(string\.Equals\(was, shape, StringComparison\.Ordinal\)\) return;')
$manifest = Body (Src 'Verify.cs') 'static ServerMod[] Manifest(Config cfg)'
Yes '1. Verify.Manifest watches its read and says a failed one''s trace with its reason' (
    $manifest -match 'using \(ReadTrace trace = ReadTrace\.Watch\(url\)\)' -and $manifest -match 'Http\.GetOrNull\(url, 4000, 4000, out why\)' -and
    $manifest -match 'if \(traced != null\) Swallow\.Say\("Verify\.Manifest", "the read of " \+ url \+ " " \+ traced \+ "\."\);')

# ---- 2. Http.cs and the update path are untouched -----------------------------------
$http = Src 'Http.cs'
Yes '2. Http.cs names no ReadTrace and no listener' ($http.Length -gt 0 -and $http -notmatch 'ReadTrace|EventListener|DiagnosticListener|ActivityListener')
$watchers = @(Get-ChildItem -LiteralPath $App -Filter '*.cs' -File | Where-Object { $_.Name -ne 'ReadTrace.cs' -and [IO.File]::ReadAllText($_.FullName) -match 'ReadTrace\.Watch\(' } | ForEach-Object { $_.Name } | Sort-Object)
Yes ('2. only Online.cs and Verify.cs watch a read (' + ($watchers -join ', ') + ')') (($watchers -join ',') -eq 'Online.cs,Verify.cs')
$trace = Src 'ReadTrace.cs'
Yes '2. a read that is not plain http is never watched' ($trace -match 'u\.Scheme != Uri\.UriSchemeHttp\) return null;')
Yes '2. ReadTrace sets nothing on a client, a handler or a request' ($trace -notmatch '\bnew (HttpClient|SocketsHttpHandler|HttpClientHandler)\b|DefaultProxy\s*=|\.Timeout\s*=|Headers\.')

# ---- 3 to 8, built and run -------------------------------------------------------------
$driver = @'
using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Reflection;
using System.Threading.Tasks;
using Thornswood;

namespace Thornswood
{
    static class Updater { public const string Version = "0.0.0"; }
    static class Failure { public static string Why(string where, Exception ex) => ex.Message; }
    static class Swallow { public static void Note(string where, Exception e) { Console.WriteLine("NOTE " + where + ": " + e.Message); } }
}

static class TraceDriver
{
    // A guard against a broken test, not the event that ends a read.
    const int GuardMs = 30000;

    static TcpListener Listen() { var l = new TcpListener(IPAddress.Loopback, 0); l.Start(); return l; }
    static int Port(TcpListener l) => ((IPEndPoint)l.LocalEndpoint).Port;

    static string Head(Stream s)
    {
        var b = new StringBuilder();
        int c;
        while ((c = s.ReadByte()) >= 0)
        {
            b.Append((char)c);
            if (b.Length >= 4 && b.ToString(b.Length - 4, 4) == "\r\n\r\n") return b.ToString();
        }
        throw new EndOfStreamException("Connection closed before the last request header");
    }

    static void Reply(Stream s, byte[] body, bool keep)
    {
        string type = keep ? "application/json" : "application/octet-stream";
        byte[] head = Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: " + type +
            "\r\nContent-Length: " + body.Length + (keep ? "" : "\r\nConnection: close") + "\r\n\r\n");
        s.Write(head, 0, head.Length);
        s.Write(body, 0, body.Length);
        s.Flush();
    }

    // #10615. Cancel the one in-flight read when its complete request
    // arrives. Closing the socket first makes HttpClient retry the GET on
    // a fresh connection, losing the reuse this test needs to observe.
    // Only the isolated test process holds this client.
    static Task<string> Serve(TcpListener listener, bool answerFirst = false, byte[] file = null)
    {
        // A blocking listener must not take the only worker available to HttpClient.
        return Task.Factory.StartNew(() =>
        {
            using var client = listener.AcceptTcpClient();
            client.ReceiveTimeout = GuardMs;
            Stream s = client.GetStream();
            if (answerFirst)
            {
                Head(s);
                Reply(s, Encoding.ASCII.GetBytes("{\"now\":3}"), true);
            }
            string request = Head(s);
            if (file == null)
            {
                var field = typeof(Http).GetField("Client", BindingFlags.Static | BindingFlags.NonPublic);
                ((HttpClient)field.GetValue(null)).CancelPendingRequests();
            }
            else Reply(s, file, false);
            return request;
        }, TaskCreationOptions.LongRunning);
    }

    static string Received(Task<string> server)
    {
        return server.WaitAsync(TimeSpan.FromMilliseconds(GuardMs)).GetAwaiter().GetResult();
    }

    static void Read(string name, string url)
    {
        string why, line = null, shape = null;
        byte[] raw;
        using (ReadTrace t = ReadTrace.Watch(url))
        {
            if (name == "https") Console.WriteLine("WATCHED https " + (t != null));
            try { raw = Http.GetOrNull(url, GuardMs, GuardMs, out why); }
            catch (OperationCanceledException) { raw = null; } // Serve received the headers
            if (raw == null && t != null) { line = t.Line(); shape = t.Shape; }
        }
        // Tab between the fields: a shape is itself parts joined by '|' (direct|new|no answer).
        Console.WriteLine("CASE " + name + "\t" + (raw != null ? "read" : "failed") + "\t" + (shape ?? "-") + "\t" + (line ?? "no trace"));
    }

    static string Sha(byte[] b) { using (var h = SHA256.Create()) return Convert.ToHexString(h.ComputeHash(b)); }

    static int Main(string[] a)
    {
        // Keep the loopback servers local even on a runner with a system
        // proxy. The proxy case sets its own listener before the first read.
        HttpClient.DefaultProxy = new WebProxy();
        string mode = a[0];
        if (mode == "trace")
        {
            using var silent = Listen();
            var direct = Serve(silent);
            Read("silent", "http://127.0.0.1:" + Port(silent) + "/online.json");
            Console.WriteLine("DIRECTGOT " + Received(direct).Split('\r')[0]);
            using var once = Listen();
            var second = Serve(once, answerFirst: true);
            Read("first", "http://127.0.0.1:" + Port(once) + "/online.json");
            Read("reused", "http://127.0.0.1:" + Port(once) + "/online.json");
            Console.WriteLine("REUSEDGOT " + Received(second).Split('\r')[0]);
            // Reserve a port without listening. Another test cannot take it.
            using var gone = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp);
            gone.Bind(new IPEndPoint(IPAddress.Loopback, 0));
            int goneAt = ((IPEndPoint)gone.LocalEndPoint).Port;
            Read("closed", "http://127.0.0.1:" + goneAt + "/online.json");
            Read("https", "https://127.0.0.1:" + goneAt + "/online.json");
            return 0;
        }
        if (mode == "proxy")
        {
            using var proxy = Listen();
            using var target = Listen();
            var proxied = Serve(proxy);
            HttpClient.DefaultProxy = new WebProxy(new Uri("http://127.0.0.1:" + Port(proxy)))
            {
                BypassProxyOnLocal = false,
                Credentials = new NetworkCredential("proxyuser8963", "proxysecret8963")
            };
            Console.WriteLine("PROXY " + Port(proxy) + " TARGET " + Port(target));
            Read("proxy", "http://127.0.0.1:" + Port(target) + "/online.json");
            Console.WriteLine("PROXYGOT " + Received(proxied).Split('\r')[0]);
            Console.WriteLine("TARGETGOT " + (target.Pending() ? 1 : 0));
            return 0;
        }
        // The update path: Http.Send and Http.CopyBody, as the downloads use them.
        if (mode == "update-traced")
        {
            using var silent = Listen();
            var before = Serve(silent);
            Read("before", "http://127.0.0.1:" + Port(silent) + "/online.json");
            Received(before);
        }
        var file = new byte[1 << 20];
        new Random(8963).NextBytes(file);
        using var server = Listen();
        var download = Serve(server, file: file);
        string url = "http://127.0.0.1:" + Port(server) + "/update.bin";
        var got = new MemoryStream();
        using (var req = new HttpRequestMessage(HttpMethod.Get, url))
        using (HttpResponseMessage res = Http.Send(req, GuardMs))
            Http.CopyBody(res, got, GuardMs, null);
        string head = Received(download);
        // The port differs between runs; the rest of the request must not.
        head = head.Replace(":" + Port(server), ":PORT");
        Console.WriteLine("BODY " + Sha(got.ToArray()) + " " + (Sha(got.ToArray()) == Sha(file)));
        Console.WriteLine("REQUEST " + Convert.ToBase64String(Encoding.ASCII.GetBytes(head)));
        return 0;
    }
}
'@

if (-not (Test-Path -LiteralPath $LauncherDotnet)) {
    Write-Host 'SKIP  3 to 8, the reads run against servers on this machine: the .NET SDK the launcher builds with is not on this machine'
    Done
}

$dll = $null
try {
    $dll = Build-LauncherCode -Exe -Source $driver -File @((Join-Path $App 'ReadTrace.cs'), (Join-Path $App 'Reach.cs'), (Join-Path $App 'Http.cs'))
} catch { Yes 'ReadTrace and Http build with a driver' $false $_.Exception.Message; Done }
Yes 'ReadTrace and Http build with a driver' ($null -ne $dll)

function Run([string]$mode) {
    $out = @(Invoke-LauncherExe $dll $mode)
    [pscustomobject]@{ Code = $LASTEXITCODE; Lines = $out; Text = ($out -join "`n") }
}
function Case($r, [string]$name) {
    $l = @($r.Lines | Where-Object { $_ -like ('CASE ' + $name + "`t*") })
    if ($l.Count) { $p = $l[0].Split("`t"); [pscustomobject]@{ Result = $p[1].Trim(); Shape = $p[2].Trim(); Line = ($p[3..($p.Count - 1)] -join "`t").Trim() } }
    else { [pscustomobject]@{ Result = ''; Shape = ''; Line = '' } }
}

$t = Run 'trace'
Yes '   the reads ran' ($t.Code -eq 0) $t.Text
Yes '3. the direct and reused connections both received the complete GET' (
    $t.Text -match 'DIRECTGOT GET /online\.json HTTP/1\.1' -and $t.Text -match 'REUSEDGOT GET /online\.json HTTP/1\.1') $t.Text
$s = Case $t 'silent'
Yes '3. a server that never answers: direct, a new connection, the request sent, no answer' (
    $s.Result -eq 'failed' -and $s.Shape -eq 'direct|new|no answer' -and $s.Line -match '^went direct; it opened a new connection.* in \d+ ms.*sent the request \d+ ms after it started; no answer had started \d+ ms after the request went') ($s.Shape + ' / ' + $s.Line)
$f = Case $t 'first'
Yes '4. the first read of the server that answers once reads, with no trace' ($f.Result -eq 'read' -and $f.Line -eq 'no trace') ($f.Result + ' / ' + $f.Line)
$u = Case $t 'reused'
Yes '4. the second read on its connection says it reused it, and that no answer came' (
    $u.Result -eq 'failed' -and $u.Shape -eq 'direct|reused|no answer' -and $u.Line -match 'it reused a connection.* opened \d+ ms before') ($u.Shape + ' / ' + $u.Line)
$c = Case $t 'closed'
Yes '5. a port nothing listens on: no connection' ($c.Result -eq 'failed' -and $c.Shape -eq 'direct|no connection' -and $c.Line -match 'it had no connection yet') ($c.Shape + ' / ' + $c.Line)
$h = Case $t 'https'
Yes '7. an https address is never watched' ($t.Text -match 'WATCHED https False' -and $h.Line -eq 'no trace') ($h.Line)

$p = Run 'proxy'
$px = Case $p 'proxy'
$proxyPort = ([regex]::Match($p.Text, 'PROXY (\d+)')).Groups[1].Value
Yes '6. the read went to the proxy, not to the server' ($p.Code -eq 0 -and $p.Text -match 'PROXYGOT GET http://127\.0\.0\.1:\d+/online\.json' -and $p.Text -match 'TARGETGOT 0') $p.Text
Yes '6. and the trace names the proxy''s host and port' ($px.Result -eq 'failed' -and $px.Shape -like 'proxy|*' -and $px.Line.StartsWith('went through the proxy 127.0.0.1:' + $proxyPort + ';')) ($px.Shape + ' / ' + $px.Line)
Yes '6. and neither its user nor its password' ($p.Text -notmatch 'proxyuser8963|proxysecret8963')

$plain = Run 'update-plain'
$traced = Run 'update-traced'
$pb = ([regex]::Match($plain.Text, 'BODY (\w+) (\w+)')); $tb = ([regex]::Match($traced.Text, 'BODY (\w+) (\w+)'))
Yes '8. the download comes whole with no read ever watched' ($plain.Code -eq 0 -and $pb.Success -and $pb.Groups[2].Value -eq 'True') $plain.Text
Yes '8. and whole, the same bytes, after watched reads failed' ($traced.Code -eq 0 -and $tb.Success -and $tb.Groups[2].Value -eq 'True' -and $tb.Groups[1].Value -eq $pb.Groups[1].Value) $traced.Text
$pr = ([regex]::Match($plain.Text, 'REQUEST (\S*)')).Groups[1].Value; $tr = ([regex]::Match($traced.Text, 'REQUEST (\S*)')).Groups[1].Value
Yes '8. and the server got the same request, byte for byte' ($pr.Length -gt 0 -and $pr -eq $tr) ([Text.Encoding]::ASCII.GetString([Convert]::FromBase64String($pr)) + ' / ' + [Text.Encoding]::ASCII.GetString([Convert]::FromBase64String($tr)))
Yes '8. and nothing on the download wrote a trace' ((Case $traced 'before').Result -eq 'failed' -and @($traced.Lines | Where-Object { $_ -like 'CASE *' }).Count -eq 1 -and $plain.Text -notmatch 'CASE ')

Done
