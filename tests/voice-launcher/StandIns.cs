using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Text.Json;
using System.Threading;

namespace Thornswood
{
    /*
      Stand-ins for the launcher files the voice session touches but that are
      not voice: Config, which the session only hands to VoiceAudio, Paths,
      where Swallow writes, and VoiceAudio itself, which is WASAPI and only
      runs on Windows.
    */

    sealed class Config { }

    static class Paths
    {
        // Swallow.Note's lines go to the file the harness names (--log), so a
        // swallowed exception is something a harness can read and fail on.
        public static string LogFile = "";
    }

    /// <summary>
    /// The microphone and the speakers, as the session sees VoiceAudio: Start,
    /// OnFrame with each 20 ms of the microphone, OnEvent with what it would
    /// say, and Dispose. The microphone is a tone of this driver's own pitch
    /// (--tone), so whoever hears it can tell whose voice it is; the speakers
    /// are the session's own mixer, rendered every 20 ms as VoiceAudio's
    /// playback thread renders it, into the last half second or the fresh
    /// window a harness asks about (Hear). Only with the real clock: on the clock a harness moves
    /// by hand there is no audio, only the session's words.
    /// </summary>
    sealed class VoiceAudio : IDisposable
    {
        public static double Tone = 440;
        public static bool Running = true;
        public static VoiceAudio Last;
        public static Action BeforeStart, BeforeDispose;

        public Action<float[]> OnFrame = delegate { };
        public Action<string, string> OnEvent = delegate { };

        readonly VoiceMix mix;
        // The harness's own readers of the meter (#9627): the session's
        // report every 25 s reads the meter's own, and a read of that one in
        // the middle of a fresh window would leave the window only what was
        // decoded after it.
        readonly VoiceMeter.Reader windowReader, statusReader, voicesReader;
        internal VoiceMix Mixer => mix;
        // The last half second, each ear on its own: left, right, left, ...
        readonly float[] heard = new float[VoiceMix.Rate];
        int at;
        // A fresh window (#9627) is the playback while every voice in the mix
        // has half a second of its audio decoded, and the most the mix holds
        // back (VoiceMix's 200 ms) after it, so that audio has been played.
        // Half a second of the clock was not that: on GitHub's Windows runner
        // with the gate's harnesses beside it, the five sessions' 20 ms loops
        // fell behind, and 24 of 153 half seconds held no audio at all of the
        // voice a check was about (run 50841138918, 21 Dec 2026).
        const int WindowSamples = VoiceMix.Rate / 2, HeldBack = VoiceMix.Rate * 200 / 1000;
        List<float> capture;
        int captureFrames, captureTail;
        Dictionary<int, long> captureDecoded;
        float[] captureSamples;
        string captureStatus;
        readonly object gate = new object();
        volatile bool stop;
        Thread thread;

        public VoiceAudio(VoiceMix mix, Config cfg)
        {
            this.mix = mix;
            windowReader = mix.Meter.NewReader();
            statusReader = mix.Meter.NewReader();
            voicesReader = mix.Meter.NewReader();
            Last = this;
        }

        public void Filter(bool on) { }
        public void MicrophoneChosen() { }

        public void Start()
        {
            BeforeStart?.Invoke();
            OnEvent("log", "microphone open: harness tone " + Tone + " Hz");
            OnEvent("status", "mic ready");
            if (!Running) return;
            thread = new Thread(Loop) { IsBackground = true, Name = "harness audio" };
            thread.Start();
        }

        void Loop()
        {
            var clock = Stopwatch.StartNew();
            long n = 0;
            var stereo = new float[VoiceMix.Frame * 2];
            while (!stop)
            {
                var frame = new float[VoiceMix.Frame];
                for (int i = 0; i < frame.Length; i++)
                    frame[i] = 0.3f * (float)Math.Sin(2 * Math.PI * Tone * (n * VoiceMix.Frame + i) / VoiceMix.Rate);
                OnFrame(frame);
                mix.Render(stereo, VoiceMix.Frame);
                lock (gate)
                {
                    for (int i = 0; i < 2 * VoiceMix.Frame; i++)
                    {
                        heard[at] = stereo[i];
                        at = (at + 1) % heard.Length;
                    }
                    if (capture != null && captureSamples == null)
                    {
                        capture.AddRange(stereo);
                        captureFrames += VoiceMix.Frame;
                        if (captureTail < 0 && captureFrames >= WindowSamples && EveryVoiceHasAWindow())
                            captureTail = HeldBack;
                        else if (captureTail > 0 && (captureTail -= VoiceMix.Frame) <= 0)
                        {
                            captureSamples = capture.ToArray();
                            captureStatus = mix.AudioSummary(windowReader, 0);
                            Monitor.PulseAll(gate);
                        }
                    }
                }
                n++;
                long due = n * 20 - clock.ElapsedMilliseconds;
                if (due > 0) Thread.Sleep((int)due);
            }
        }

        public string MixStatus() { return mix.AudioSummary(statusReader, 0); }

        // Whether every voice the mix holds has had half a second of its
        // audio decoded since the window began, read off a reader of its own.
        bool EveryVoiceHasAWindow()
        {
            using (var doc = JsonDocument.Parse(mix.AudioSummary(voicesReader, 0)))
            {
                bool every = true;
                foreach (JsonElement s in doc.RootElement.GetProperty("sources").EnumerateArray())
                {
                    int peer = s.GetProperty("peer").GetInt32();
                    long got;
                    captureDecoded.TryGetValue(peer, out got);
                    captureDecoded[peer] = got += s.GetProperty("decoded").GetProperty("samples").GetInt64();
                    if (got < WindowSamples) every = false;
                }
                return every;
            }
        }

        public double[] Hear(double[] tones, bool fresh, out string status)
        {
            float[] copy = new float[heard.Length];
            int start;
            status = null;
            lock (gate)
            {
                if (fresh)
                {
                    // Measure only samples rendered after this capture began,
                    // until every voice's audio has been through (above). The
                    // per-peer decoded totals use that same window, on a
                    // reader nobody else reads.
                    mix.AudioSummary(windowReader, 0);
                    mix.AudioSummary(voicesReader, 0);
                    capture = new List<float>(4 * VoiceMix.Rate);
                    captureDecoded = new Dictionary<int, long>();
                    captureFrames = 0;
                    captureTail = -1;
                    captureSamples = null;
                    var elapsed = Stopwatch.StartNew();
                    try
                    {
                        while (captureSamples == null)
                        {
                            int remaining = 10000 - (int)elapsed.ElapsedMilliseconds;
                            if (remaining <= 0)
                                throw new TimeoutException("No fresh launcher playback window: in 10 s the voices decoded " +
                                    string.Join(", ", captureDecoded) + " samples, and each needs " + WindowSamples);
                            Monitor.Wait(gate, remaining);
                        }
                        copy = captureSamples;
                        status = captureStatus;
                        start = 0;
                    }
                    finally
                    {
                        capture = null;
                        captureSamples = null;
                        captureStatus = null;
                    }
                }
                else
                {
                    Array.Copy(heard, copy, heard.Length);
                    start = at;
                }
            }
            return Array.ConvertAll(tones, hz => Hear(hz, copy, start));
        }

        /// <summary>
        /// How loud each pitch plays: the tone's amplitude in each 40 ms of
        /// the last half second or the fresh window (Goertzel, through a Hann window), in each
        /// ear on its own, and the loudest of those. A voice heard in front
        /// at full level reads about 0.25 and a voice not heard reads about
        /// nothing (#5456).
        ///
        /// Each ear on its own, because that is how it is heard. The two
        /// ears were once averaged into one, and the panner delays the far
        /// ear of a voice to the side (VoiceMix.cs), so in the average the
        /// two ears partly cancelled by an amount that hangs on the pitch:
        /// on a quiet machine, four voices at the same level beside me read
        /// 0.148 at 500 Hz, 0.118 at 600, 0.100 at 700 and 0.133 at 800
        /// (2 Nov 2026), steady in every block.
        ///
        /// The loudest 40 ms, because the voice plays only while its audio
        /// arrives in time: the jitter buffer plays silence when it runs dry
        /// and waits 40 ms before it plays again (VoiceMix.cs). On a machine
        /// running several harnesses to a core, the five drivers' 20 ms
        /// loops fall behind, and blocks of a voice that is mixed in at its
        /// level read 0.002 between blocks of 0.13. Their average fell under
        /// the line (0.048 for a voice whose blocks reached 0.138, measured
        /// with twelve busy loops on four cores, 2 Nov 2026), and dropped
        /// #5454, #5327 and #5460 from the merge queue. Whether somebody is
        /// in the mix at their level is what the harnesses ask, not whether
        /// the machine kept up, and a voice left out of the mix reads about
        /// nothing in every block. A block holds at most one jump in the
        /// tone's phase (a drop or a refill), so the parts either side of a
        /// jump cannot cancel over the whole half second.
        /// </summary>
        static double Hear(double hz, float[] copy, int start)
        {
            // 40 ms, whose bins are 25 Hz apart: the harnesses' tones are 60 Hz or
            // more apart, outside each other's main lobe through the window.
            const int Block = VoiceMix.Rate / 25;
            int frames = copy.Length / 2, blocks = frames / Block, skip = frames - blocks * Block;
            double w = 2 * Math.PI * hz / VoiceMix.Rate, c = 2 * Math.Cos(w), loudest = 0;
            for (int b = 0; b < blocks; b++)
            {
                for (int ear = 0; ear < 2; ear++)
                {
                    double s1 = 0, s2 = 0;
                    for (int i = 0; i < Block; i++)
                    {
                        double hann = 0.5 - 0.5 * Math.Cos(2 * Math.PI * i / Block);
                        int frame = skip + b * Block + i;
                        double s0 = hann * copy[(start + 2 * frame + ear) % copy.Length] + c * s1 - s2;
                        s2 = s1; s1 = s0;
                    }
                    double power = s1 * s1 + s2 * s2 - c * s1 * s2;
                    // The Hann window sums to half the block.
                    loudest = Math.Max(loudest, 2 * Math.Sqrt(Math.Max(0, power)) / (Block / 2.0));
                }
            }
            return loudest;
        }

        public void Dispose()
        {
            BeforeDispose?.Invoke();
            stop = true;
            if (thread != null) thread.Join(1000);
        }
    }
}
