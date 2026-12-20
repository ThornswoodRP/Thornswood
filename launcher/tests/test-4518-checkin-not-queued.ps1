<#
  test-4518-checkin-not-queued.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4518-checkin-not-queued.ps1

  A character's check-in with thornswood.net is answered at once while other
  requests to the site are still open (#4518).

  WHY THIS EXISTS. On Dev on 17 and 22 Oct 2026 a check-in got no answer
  while the game ran ("thornswood.net is not answering" at 13:16:06 and
  13:17:44 on 22 Oct, while the site answered the door and the join pass in
  the same minutes), so a new character was never linked to its owner. The
  launcher then ran on the .NET Framework, which keeps two connections to a
  host at a time (ServicePointManager.DefaultConnectionLimit), and a request
  waits for a free one inside its own timeout. From 15 Oct (#2525) the
  launcher held one of the two all the time with its /feed/watch long-poll,
  so the check-in queued behind the gallery's pictures, the voice token and
  the news on the one left, and its 15 second wait ran out in the queue.
  test-2440-watch-connection.ps1 measured that queue on Windows on 30 Oct.
  #5063 (30 Oct) moved the watch to a connection group of its own, and #5381
  (2 Nov) moved every request to one HttpClient on a SocketsHttpHandler,
  which keeps no number of connections per host unless one is set. The feed
  watch and test-2440 went with #5796 (11 Nov), and nothing held the rule
  after that. Read-CheckInFails read 177 session log sets from Dev for the 30
  days to 7 Dec 2026 and found no failed check-in.

  What it proves, against a server of its own on 127.0.0.1:
    1. the harness sees the old cause: a client keeping two connections to a
       host, with two requests held open, leaves a third waiting until its
       wait runs out
    2. the launcher's own request path (Discord.Send, which Discord.Join and
       every check-in use, through Http.Send) opens eight requests to one
       host at once, and a check-in sent while all eight are held is
       answered at once

  HOW. Builds launcher\app as it is with a small program of its own
  (Build-LauncherCode -Launcher, tests\Launcher-Csc.ps1) and runs it. Nothing
  under C:\Thornswood is read or written and nothing leaves 127.0.0.1. No
  screen is needed, so it runs on Linux and Windows alike.
#>
$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')   # the build's SDK and settings
$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}

$program = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Text;
using System.Threading;

namespace CheckinQueue
{
    // A site of its own: /hold keeps its answer until Release, anything else
    // is answered at once. Counts the requests it is holding.
    sealed class Site : IDisposable
    {
        readonly TcpListener listener = new TcpListener(IPAddress.Loopback, 0);
        readonly ManualResetEventSlim release = new ManualResetEventSlim(false);
        int holding;
        public string Base;

        public Site()
        {
            listener.Start();
            Base = "http://127.0.0.1:" + ((IPEndPoint)listener.LocalEndpoint).Port;
            new Thread(Accept) { IsBackground = true }.Start();
        }

        public int Holding { get { return Volatile.Read(ref holding); } }
        public void Release() { release.Set(); }

        void Accept()
        {
            while (true)
            {
                TcpClient c;
                try { c = listener.AcceptTcpClient(); } catch { return; }
                new Thread(delegate () { Serve(c); }) { IsBackground = true }.Start();
            }
        }

        void Serve(TcpClient c)
        {
            try
            {
                using (c)
                using (NetworkStream s = c.GetStream())
                {
                    var r = new StreamReader(s, Encoding.ASCII);
                    while (true)
                    {
                        string first = r.ReadLine();
                        if (first == null) return;
                        int length = 0;
                        string line;
                        while ((line = r.ReadLine()) != null && line.Length > 0)
                        {
                            if (line.StartsWith("Content-Length:", StringComparison.OrdinalIgnoreCase))
                                length = int.Parse(line.Substring(15).Trim());
                        }
                        if (length > 0) { var body = new char[length]; int got = 0; while (got < length) { int n = r.Read(body, got, length - got); if (n <= 0) return; got += n; } }
                        if (first.Contains(" /hold "))
                        {
                            Interlocked.Increment(ref holding);
                            release.Wait();
                            Interlocked.Decrement(ref holding);
                        }
                        byte[] answer = Encoding.ASCII.GetBytes("{\"ok\":true}");
                        byte[] head = Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: " + answer.Length + "\r\n\r\n");
                        s.Write(head, 0, head.Length);
                        s.Write(answer, 0, answer.Length);
                        s.Flush();
                    }
                }
            }
            catch { }
        }

        public void Dispose() { release.Set(); try { listener.Stop(); } catch { } }
    }

    static class Program
    {
        static void Say(bool ok, string what) { Console.WriteLine((ok ? "PASS  " : "FAIL  ") + what); }

        static bool WaitFor(Func<bool> cond, int ms)
        {
            var sw = System.Diagnostics.Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < ms) { if (cond()) return true; Thread.Sleep(20); }
            return cond();
        }

        static int Main()
        {
            // 1. The old cause, as the .NET Framework had it: two connections
            // to a host, both held, and a third request waits in the queue.
            using (var site = new Site())
            using (var two = new HttpClient(new SocketsHttpHandler { MaxConnectionsPerServer = 2 }) { Timeout = Timeout.InfiniteTimeSpan })
            {
                var held = new List<Thread>();
                for (int i = 0; i < 2; i++)
                {
                    var t = new Thread(delegate () { try { two.GetAsync(site.Base + "/hold").GetAwaiter().GetResult().Dispose(); } catch { } }) { IsBackground = true };
                    t.Start();
                    held.Add(t);
                }
                Say(WaitFor(() => site.Holding == 2, 10000), "the site holds two requests from a client that keeps two connections to a host");
                bool timedOut = false;
                using (var wait = new CancellationTokenSource(2000))
                {
                    try { two.PostAsync(site.Base + "/api/play/join", new StringContent("{}"), wait.Token).GetAwaiter().GetResult().Dispose(); }
                    catch (OperationCanceledException) { timedOut = true; }
                }
                Say(timedOut, "with both held, its check-in waits for a connection until its wait runs out (the old cause, so this harness can see it)");
                site.Release();
                foreach (var t in held) t.Join(10000);
            }

            // 2. The launcher's own path.
            using (var site = new Site())
            {
                const int Held = 8;
                var held = new List<Thread>();
                for (int i = 0; i < Held; i++)
                {
                    var t = new Thread(delegate () { string r; Thornswood.Discord.Send("GET", site.Base + "/hold", null, out r); }) { IsBackground = true };
                    t.Start();
                    held.Add(t);
                }
                Say(WaitFor(() => site.Holding == Held, 10000), "the launcher's requests hold " + Held + " connections to one host at once (the site saw " + site.Holding + ")");
                string reply;
                var took = System.Diagnostics.Stopwatch.StartNew();
                int code = Thornswood.Discord.Send("POST", site.Base + "/api/play/join", "{}", out reply);
                took.Stop();
                Say(code == 200 && reply.Contains("\"ok\":true"), "a check-in sent while they are held is answered (" + code + (code == 0 ? ", " + Thornswood.Discord.LastFailure : "") + ")");
                Say(took.ElapsedMilliseconds < 3000, "and at once, not after a wait for a connection (" + took.ElapsedMilliseconds + " ms; the check-in waits 15000)");
                site.Release();
                foreach (var t in held) t.Join(10000);
            }
            return 0;
        }
    }
}
'@

Yes ('the .NET SDK the launcher builds with is on this machine (' + $LauncherDotnet + ')') (Test-Path -LiteralPath $LauncherDotnet)
if (Test-Path -LiteralPath $LauncherDotnet) {
    $dll = $null
    try { $dll = Build-LauncherCode -Launcher -Exe -Main 'CheckinQueue.Program' -Source $program } catch { Write-Host ('      ' + $_.Exception.Message) }
    Yes 'the launcher builds with the harness program' ([bool]$dll)
    if ($dll) {
        $lines = @(Invoke-LauncherExe $dll 2>&1 | ForEach-Object { [string]$_ })
        $code = $LASTEXITCODE
        foreach ($l in $lines) {
            if ($l -match '^PASS  (.*)$') { Yes $Matches[1] $true }
            elseif ($l -match '^FAIL  (.*)$') { Yes $Matches[1] $false }
            else { Write-Host ('      ' + $l) }
        }
        Yes 'the program ran to its end with every check' ($code -eq 0 -and @($lines | Where-Object { $_ -match '^(PASS|FAIL)  ' }).Count -eq 5)
    }
}

Write-Host ''
Write-Host "$($script:pass) passed, $($script:fail) failed"
if ($script:fail -gt 0) { exit 1 }
exit 0
