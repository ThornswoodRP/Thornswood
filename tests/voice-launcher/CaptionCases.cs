using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;

namespace Thornswood
{
    static class CaptionCases
    {
        // Fake local speech engine. It verifies the pipe carries a bounded
        // 16kHz PCM batch, never a recording path or live microphone handle.
        public static int Engine()
        {
            Console.WriteLine("ready");
            string line;
            while ((line = Console.ReadLine()) != null)
            {
                var pcm = Convert.FromBase64String(line);
                Console.WriteLine(pcm.Length >= 6400 && pcm.Length <= 64000
                    ? Convert.ToBase64String(Encoding.UTF8.GetBytes(pcm[0] == 0 ? "stale" : "fixture caption"))
                    : "-");
                Array.Clear(pcm);
            }
            return 0;
        }

        // The engine as this harness sees it: VoiceCaptions kills the process
        // it is given and disposes that object, so this one is the harness's own.
        static Process engine;
        static readonly ManualResetEventSlim engineStarted = new ManualResetEventSlim();

        // It shares the harness's console. CreateNoWindow gave it a console of
        // its own, and on Windows that is a conhost process, which ends a
        // moment after the engine it served (#9856).
        static Process OpenFixture()
        {
            var process = new ProcessStartInfo(Environment.ProcessPath)
            {
                UseShellExecute = false, RedirectStandardInput = true,
                RedirectStandardOutput = true, RedirectStandardError = true
            };
            // The harness is launched using dotnet, not its generated apphost.
            if (Path.GetFileNameWithoutExtension(Environment.ProcessPath).Equals("dotnet", StringComparison.OrdinalIgnoreCase))
                process.ArgumentList.Add(typeof(CaptionCases).Assembly.Location);
            process.ArgumentList.Add("--caption-engine-fixture");
            Process started = Process.Start(process);
            engine = Process.GetProcessById(started.Id);
            engineStarted.Set();
            return started;
        }

        // The cases, then the end of the engine they started. The gate fails a
        // harness that leaves a process running, and closing the captions only
        // asks for the kill, so the harness ends once the engine has.
        public static int Run()
        {
            int code = Cases();
            if (!engineStarted.Wait(10000) || !engine.WaitForExit(10000))
            {
                Console.WriteLine("FAIL: the captions were closed and their speech engine was still running 10 s later.");
                return 4;
            }
            if (code == 0) Console.WriteLine("Caption worker: closing the captions ends their speech engine.");
            return code;
        }

        static int Cases()
        {
            string text = "";
            using var got = new ManualResetEventSlim();
            long clock = 100, deadline = 0;
            using var allowStartup = new ManualResetEventSlim();
            using var captions = new VoiceCaptions((value, until) => { text = value; deadline = until; got.Set(); },
                _ => { text = "unavailable"; got.Set(); }, () => Interlocked.Read(ref clock), () => { allowStartup.Wait(); return OpenFixture(); });
            var sample = new float[960];
            for (int i = 0; i < 20; i++) captions.Frame(sample);
            if (got.Wait(200)) { allowStartup.Set(); return 1; } // neither capture nor caption without PTT
            captions.Talking(true);
            for (int i = 0; i < 20; i++) captions.Frame(sample);
            captions.Talking(false);
            // Hold recognition through the first release and a new press.
            // The first recording is now stale even though PTT is down.
            Interlocked.Exchange(ref clock, 2101);
            captions.Talking(true);
            allowStartup.Set();
            if (!engineStarted.Wait(5000) || got.Wait(250)) return 5;
            Array.Fill(sample, 0.5f); // the next recording has different bytes
            for (int i = 0; i < 20; i++) captions.Frame(sample);
            captions.Talking(false);
            if (!got.Wait(5000) || text != "fixture caption" || deadline != 4101) return 2;
            got.Reset();
            captions.Talking(true);
            for (int i = 0; i < 20; i++) captions.Frame(sample);
            captions.Reset(); // silence, account change or explicit off
            captions.Talking(false);
            if (got.Wait(200)) return 3;
            Console.WriteLine("Caption worker: PTT only, local bounded PCM, reset cancels a partial recording.");
            return 0;
        }
    }
}

