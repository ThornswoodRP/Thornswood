<#
  test-7844-words-engine.ps1

      pwsh -NoProfile -File .\tests\test-7844-words-engine.ps1

  #7844. The words over your head, made by the real engine through the
  launcher's own code. test-7844-voice-words.js holds everything around the
  engine with a stand-in, and words.yml holds the engine with a program in C;
  neither calls thornswood-words.dll the way the launcher does.

  This builds the whole launcher beside a driver, with an empty Profile folder
  of its own, and gives VoiceWords a recording of speech the way the
  microphone gives it: 48 kHz, 20 ms at a time, in real time, with the talk
  key held.
    1. The first time the key is held the launcher downloads the engine and
       the model from the Release records\words-build.json names, every file is
       the one it pins, and the engine loads.
    2. The words said come back, phrase by phrase, each with the press of
       the key it was said in, and none of them is in what goes to
       launcher.log.
    3. Each phrase is made fast enough for the voice service, which refuses
       words more than two seconds after the key came up.
    4. A held key with nothing said makes no words.
    5. Sharing off and on again uses the engine that is there, and a second
       start of the launcher finds it on disk and downloads nothing.

  The recording is whisper.cpp's own sample, at the commit
  launcher\words\upstream.json names, the one words.yml checks the engine with.

  It downloads about 83 MB through GitHub's API without a sign-in, as the
  launcher does, so it is off the gate (tests\gate-excluded.txt): run it by
  name after a change to VoiceWordsEngine.cs or records\words-build.json. The
  engine is a Windows build, so elsewhere it builds the driver and says NOT
  RUN. It writes only
  the repository's ignored folders and starts no launcher.
#>
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Launcher-Csc.ps1')
$root = Split-Path -Parent $PSScriptRoot

$up = Get-Content -LiteralPath (Join-Path $root 'launcher/words/upstream.json') -Raw | ConvertFrom-Json
$driver = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;

namespace Thornswood
{
    static class WordsEngineTest
    {
        static int failed, passed;
        static void Yes(string what, bool ok)
        {
            Console.WriteLine((ok ? "PASS  " : "FAIL  ") + what);
            if (ok) passed++; else failed++;
        }

        static readonly object gate = new object();
        static readonly List<string> log = new List<string>();
        static readonly List<string> words = new List<string>();
        static readonly List<int> of = new List<int>();   // the press each phrase came back with
        static readonly List<long> took = new List<long>();
        static int presses;   // how often the key went down, as the voice session counts it

        // The engine the launcher opens, with each phrase timed on the way through.
        sealed class Timed : IWordsEngine
        {
            public IWordsEngine Real;
            public string Make(float[] pcm, int count)
            {
                var w = Stopwatch.StartNew();
                string s = Real.Make(pcm, count);
                lock (gate) took.Add(w.ElapsedMilliseconds);
                return s;
            }
            public void Dispose() { Real.Dispose(); }
        }

        static IWordsEngine Open(Action<string> say)
        {
            IWordsEngine e = VoiceWordsEngine.Open(say);
            return e == null ? null : new Timed { Real = e };
        }

        static VoiceWords Start()
        {
            return new VoiceWords(Open, (turn, press, text) => { lock (gate) { words.Add(text); of.Add(press); } }, line =>
            {
                lock (gate) log.Add(line);
                Console.WriteLine("      log: " + line);
            });
        }

        static bool Logged(string part) { lock (gate) return log.Any(l => l.Contains(part)); }

        static bool WaitFor(Func<bool> done, int seconds)
        {
            var w = Stopwatch.StartNew();
            while (!done()) { if (w.Elapsed.TotalSeconds > seconds) return false; Thread.Sleep(50); }
            return true;
        }

        // A 16 kHz mono 16 bit WAV as the microphone's 48 kHz.
        static float[] Speech(string file)
        {
            byte[] b = File.ReadAllBytes(file);
            int at = 12;
            while (Encoding.ASCII.GetString(b, at, 4) != "data") at += 8 + BitConverter.ToInt32(b, at + 4);
            if (BitConverter.ToInt32(b, 24) != 16000 || BitConverter.ToInt16(b, 22) != 1) throw new Exception("the sample is not 16 kHz mono");
            int n = BitConverter.ToInt32(b, at + 4) / 2;
            var o = new float[n * 3];
            for (int i = 0; i < n; i++)
            {
                float a = BitConverter.ToInt16(b, at + 8 + i * 2) / 32768f;
                float c = i + 1 < n ? BitConverter.ToInt16(b, at + 10 + i * 2) / 32768f : a;
                for (int k = 0; k < 3; k++) o[i * 3 + k] = a + (c - a) * k / 3;
            }
            return o;
        }

        // The microphone's thread: a frame every 20 ms, all of one press of the
        // key, or with the key up.
        static void Say(VoiceWords v, float[] pcm, bool held)
        {
            int press = held ? ++presses : 0;
            var w = Stopwatch.StartNew();
            for (int f = 0; f * VoiceMix.Frame < pcm.Length; f++)
            {
                var frame = new float[VoiceMix.Frame];
                Array.Copy(pcm, f * VoiceMix.Frame, frame, 0, Math.Min(VoiceMix.Frame, pcm.Length - f * VoiceMix.Frame));
                v.Frame(frame, press);
                long wait = (f + 1) * 20 - w.ElapsedMilliseconds;
                if (wait > 0) Thread.Sleep((int)wait);
            }
        }

        static string Plain(string s)
        {
            var o = new StringBuilder();
            foreach (char c in s.ToLowerInvariant()) o.Append(char.IsAsciiLetterOrDigit(c) ? c : ' ');
            return string.Join(" ", o.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries));
        }

        static int Count(string wanted, string got)
        {
            var have = new List<string>(Plain(got).Split(' '));
            return Plain(wanted).Split(' ').Count(w => have.Remove(w));
        }

        static int Main(string[] args)
        {
            Paths.ProfileDir = args[0];
            float[] speech = Speech(args[1]);
            string want = args[2];
            var quiet = new float[VoiceMix.Rate / 2];
            var up = new float[VoiceMix.Rate / 10];

            // 1. the first hold of the key
            VoiceWords v = Start();
            v.Want(true);
            Thread.Sleep(300);
            Yes("1. sharing going on downloads nothing", !Logged("downloading"));
            Say(v, quiet, true);
            Say(v, up, false);
            bool loaded = WaitFor(() => Logged("the words engine is loaded") || Logged("cannot start"), 240);
            Yes("1. the first hold of the key downloads the engine", Logged("downloading the words engine"));
            Yes("1. every file is the one the launcher pins", Logged("every file is the one this launcher pins"));
            Yes("1. the engine loads in the launcher's own code", loaded && Logged("the words engine is loaded"));
            if (!Logged("the words engine is loaded")) { Console.WriteLine(passed + " passed, " + failed + " failed"); return 1; }

            // 4. nothing said
            Say(v, new float[VoiceMix.Rate], true);
            Say(v, up, false);
            Thread.Sleep(1500);
            lock (gate) Yes("4. a held key with nothing said makes no words", words.Count == 0 && took.Count == 0);

            // 2 and 3. the recording
            Say(v, speech, true);
            Say(v, up, false);
            int all = Plain(want).Split(' ').Length;
            WaitFor(() => { lock (gate) return Count(want, string.Join(" ", words)) >= all; }, 5);
            string said;
            lock (gate)
            {
                foreach (string s in words) Console.WriteLine("      words: " + s);
                said = string.Join(" ", words);
                Console.WriteLine("      each phrase took: " + string.Join(", ", took) + " ms");
                Yes("2. the words come back in more than one phrase", words.Count > 1);
                Yes("2. every phrase comes back with the press it was said in", of.Count == words.Count && of.All(p => p == presses));
                // A phrase of six seconds can be cut inside a word, so two of
                // the words may be lost there and no more.
                int got = Count(want, said);
                Yes("2. " + got + " of the " + all + " words of \"" + want + "\" come back", got >= all - 2);
                Yes("2. no line for the log holds a word that was said", !log.Any(l => words.Any(s => l.Contains(s, StringComparison.OrdinalIgnoreCase))));
                Yes("3. every phrase is made in under two seconds", took.Count > 0 && took.Max() < 2000);
                words.Clear(); of.Clear(); log.Clear();
            }

            // 5. off and on again, then a second start of the launcher
            v.Want(false);
            v.Want(true);
            Say(v, speech, true);
            Say(v, up, false);
            Yes("5. off and on again still makes words", WaitFor(() => { lock (gate) return words.Count > 1; }, 5));
            Yes("5. with the engine that is there", !Logged("downloading") && !Logged("cannot start"));
            v.Dispose();
            lock (gate) { words.Clear(); log.Clear(); }
            VoiceWords again = Start();
            again.Want(true);
            Say(again, quiet, true);
            Say(again, up, false);
            Yes("5. a second start loads it from disk", WaitFor(() => Logged("the words engine is loaded"), 30) && !Logged("downloading"));
            Say(again, speech, true);
            Say(again, up, false);
            Yes("5. and makes words", WaitFor(() => { lock (gate) return words.Count > 1; }, 5));
            again.Dispose();

            Console.WriteLine(passed + " passed, " + failed + " failed");
            return failed == 0 ? 0 : 1;
        }
    }
}
'@

$exe = Build-LauncherCode -Launcher -Source $driver -Exe -Main 'Thornswood.WordsEngineTest'
if (-not $OnWindows) { Write-Host 'NOT RUN  the words engine is a Windows build, so its calls happen only on Windows'; Write-Host '0 passed, 0 failed, 1 skipped'; exit 0 }
$work = & (Join-Path $root 'scripts/release/Get-ScratchDir.ps1') ('words-engine-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path (Join-Path $work 'Profile')
try {
    $wav = Join-Path $work 'speech.wav'
    $from = $up.whisper.repository.Replace('https://github.com/', 'https://raw.githubusercontent.com/') + '/' + $up.whisper.commit + '/' + $up.check.speech
    Invoke-WebRequest -Uri $from -OutFile $wav
    Invoke-LauncherExe $exe (Join-Path $work 'Profile') $wav $up.check.words | ForEach-Object { Write-Host $_ }
    $code = $LASTEXITCODE
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
exit $code
