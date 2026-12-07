using System;
using System.Collections.Generic;
using System.Threading;

namespace Thornswood
{
    /// <summary>
    /// What turns one phrase of the speaker's own voice into words. In the
    /// launcher it is whisper.cpp with an English model, on this PC
    /// (VoiceWhisper.cs); the voice harnesses hand in one of their own.
    /// Both run on the words thread below and nowhere else.
    /// </summary>
    interface IHearWords : IDisposable
    {
        /// <summary>
        /// Gets ready to hear: fetches and loads what it needs. Called once,
        /// before the first phrase. Throws, with the reason in words a person
        /// can read, when it cannot; say is for what it is doing meanwhile,
        /// and stop is set when sharing goes off before it is done.
        /// </summary>
        void Ready(Action<string> say, CancellationToken stop);

        /// <summary>The words in one phrase: count samples at 16 kHz, one channel. Empty when nothing was said.</summary>
        string Hear(float[] samples, int count);
    }

    /// <summary>
    /// The speaker's own voice as words, for the captions over their head
    /// (#7844, #4605).
    ///
    /// Decided on 18 Oct for #2475: the audio never leaves the speaker's PC,
    /// and your own voice as words is off until you turn it on. So the words
    /// are made here, in the launcher that holds the microphone, and only
    /// while the voice service has said this person shares them
    /// ({ t: 'captions', share: true, on: true }, #7843). VoiceSession makes
    /// one of these when that arrives and drops it when sharing goes off, so
    /// with sharing off nothing here exists to take a sample.
    ///
    /// A PHRASE is what is said while the talk key is held, cut where the
    /// speaker pauses: once it holds a second, 600 ms under an eighth of its
    /// loudest 20 ms ends it, and so does letting the key go. Whisper hears
    /// at most 30 seconds at a time and the words for a phrase are only any
    /// use while they can still go out (two seconds after the key comes up,
    /// voice-server.js CAPTION_TAIL_MS), so a phrase held past 15 seconds
    /// with no pause in it is cut there and the rest is the next one. A
    /// phrase shorter than 300 ms, or with nothing in it louder than about
    /// -54 dBFS, was not speech, and is not heard: whisper reads silence as
    /// words that were never said.
    ///
    /// The microphone's thread cuts the phrases (Frame) and hands each to
    /// the words thread, which hears them one at a time, in order, and hands
    /// the words back (heard). A phrase whose words could no longer go out
    /// is not heard at all (wanted), so a slow PC falls behind by nothing.
    ///
    /// NOTHING IS KEPT. The samples live in memory until their phrase is
    /// heard, and the words go to heard and nowhere else: never to the log,
    /// never to a file. What this says (say) is only ever what it is doing.
    /// </summary>
    sealed class VoiceWords : IDisposable
    {
        /// <summary>Whisper hears 16 kHz.</summary>
        public const int Rate = 16000;
        const int Step = VoiceMix.Rate / Rate;
        const int FrameAt16k = VoiceMix.Frame / Step;          // 320, 20 ms
        const int PhraseMost = 15 * Rate;
        const int PhraseLeast = Rate * 3 / 10;
        const int PauseAfter = Rate;                            // a second in, pauses count
        const int PauseFrames = 30;                             // 600 ms
        const float PauseShare = 1f / 8;                        // of the loudest 20 ms
        const float Speech = 0.002f;                            // RMS, about -54 dBFS

        readonly IHearWords ear;
        readonly Action<string> heard;
        readonly Func<bool> wanted;
        readonly Action<string> say;
        readonly Down down = new Down();

        // The microphone's thread only.
        float[] phrase = new float[PhraseMost];
        int length, quietFrames;
        float loudest;

        // The words thread's queue, under gate.
        readonly object gate = new object();
        readonly Queue<Cut> queue = new Queue<Cut>();
        bool stop;
        readonly CancellationTokenSource stopping = new CancellationTokenSource();
        readonly Thread thread;

        struct Cut
        {
            public float[] Samples;
            public int Count;
        }

        /// <param name="ear">Hears each phrase; this owns it from here on.</param>
        /// <param name="heard">The words of one phrase, on the words thread.</param>
        /// <param name="wanted">Whether words made now could still go out, asked on the words thread before each phrase.</param>
        /// <param name="say">What it is doing, for the log; never the words.</param>
        public VoiceWords(IHearWords ear, Action<string> heard, Func<bool> wanted, Action<string> say)
        {
            if (VoiceMix.Rate % Rate != 0) throw new InvalidOperationException("the microphone's rate is not a whole multiple of 16 kHz");
            this.ear = ear;
            this.heard = heard;
            this.wanted = wanted;
            this.say = say;
            thread = new Thread(Run) { IsBackground = true, Name = "voice words", Priority = ThreadPriority.BelowNormal };
            thread.Start();
        }

        /// <summary>
        /// One 20 ms frame of the microphone, on its thread, and whether the
        /// talk key is held for it. Only held frames go into a phrase; the
        /// first frame after the key comes up ends the phrase it was in.
        /// </summary>
        public void Frame(float[] pcm, bool holding)
        {
            if (!holding)
            {
                if (length > 0) Finish();
                return;
            }
            if (length + FrameAt16k > phrase.Length) Finish();
            int at = length;
            down.Take(pcm, phrase, ref length);
            float sum = 0;
            for (int i = at; i < length; i++) sum += phrase[i] * phrase[i];
            float rms = length > at ? (float)Math.Sqrt(sum / (length - at)) : 0;
            if (rms > loudest) loudest = rms;
            quietFrames = rms < loudest * PauseShare ? quietFrames + 1 : 0;
            if (length >= PauseAfter && quietFrames >= PauseFrames) Finish();
            else if (length + FrameAt16k > PhraseMost) Finish();
        }

        void Finish()
        {
            if (length >= PhraseLeast && loudest >= Speech)
            {
                lock (gate)
                {
                    queue.Enqueue(new Cut { Samples = phrase, Count = length });
                    Monitor.Pulse(gate);
                }
                phrase = new float[PhraseMost];
            }
            length = 0;
            quietFrames = 0;
            loudest = 0;
        }

        void Run()
        {
            try { ear.Ready(say, stopping.Token); }
            catch (OperationCanceledException) when (stopping.IsCancellationRequested) { return; }
            catch (Exception ex)
            {
                say("your voice as words could not start (" + Failure.Why("VoiceWords, getting ready", ex) +
                    "), so nothing you say is made into words until it is turned off and on again");
                Drain();
                return;
            }
            say("your voice as words is ready: what you say while the talk key is held is made into words on this PC");
            while (true)
            {
                Cut c;
                lock (gate)
                {
                    while (queue.Count == 0 && !stop) Monitor.Wait(gate);
                    if (stop) return;
                    c = queue.Dequeue();
                }
                if (!wanted()) continue;
                string words;
                try { words = ear.Hear(c.Samples, c.Count); }
                catch (Exception ex)
                {
                    say("a phrase could not be made into words (" + Failure.Why("VoiceWords, a phrase", ex) + ")");
                    continue;
                }
                words = Clean(words);
                if (words.Length > 0) heard(words);
            }
        }

        // When the ear cannot start, phrases still come; they are let go here
        // until the session drops this.
        void Drain()
        {
            lock (gate)
            {
                while (!stop)
                {
                    queue.Clear();
                    Monitor.Wait(gate);
                }
            }
        }

        /// <summary>
        /// What whisper wrote, as a caption: one line, single spaces, and
        /// without what it writes for sounds that are not words ("[BLANK_AUDIO]",
        /// "(wind blowing)", "*coughs*"), which nobody said.
        /// </summary>
        internal static string Clean(string text)
        {
            if (string.IsNullOrEmpty(text)) return "";
            var b = new System.Text.StringBuilder(text.Length);
            char closer = '\0';
            foreach (char ch in text)
            {
                if (closer != '\0')
                {
                    if (ch == closer) closer = '\0';
                    continue;
                }
                if (ch == '[') { closer = ']'; continue; }
                if (ch == '(') { closer = ')'; continue; }
                if (ch == '*') { closer = '*'; continue; }
                b.Append(char.IsWhiteSpace(ch) || char.IsControl(ch) ? ' ' : ch);
            }
            string s = b.ToString();
            while (s.Contains("  ")) s = s.Replace("  ", " ");
            s = s.Trim();
            // Only marks left, as "..." or "-": nothing was said.
            foreach (char ch in s) if (char.IsLetterOrDigit(ch)) return s;
            return "";
        }

        public void Dispose()
        {
            lock (gate)
            {
                stop = true;
                queue.Clear();
                Monitor.PulseAll(gate);
            }
            stopping.Cancel();
            // The ear is the words thread's: it goes once that thread is done
            // with it, which a phrase being heard can take a second or two.
            new Thread(delegate ()
            {
                thread.Join();
                ear.Dispose();
                stopping.Dispose();
            }) { IsBackground = true, Name = "voice words, closing" }.Start();
        }

        /// <summary>
        /// 48 kHz to 16 kHz: a low-pass at 7 kHz (a 47-tap windowed sinc,
        /// Blackman) and every third sample, so nothing over 8 kHz folds back
        /// into the voice. History carries from one frame to the next.
        /// </summary>
        sealed class Down
        {
            const int Taps = 47;
            static readonly float[] Kernel = MakeKernel();
            readonly float[] history = new float[Taps - 1];
            int phase;

            static float[] MakeKernel()
            {
                var k = new float[Taps];
                double cut = 7000.0 / VoiceMix.Rate, sum = 0;
                int mid = Taps / 2;
                for (int i = 0; i < Taps; i++)
                {
                    int n = i - mid;
                    double sinc = n == 0 ? 2 * cut : Math.Sin(2 * Math.PI * cut * n) / (Math.PI * n);
                    double w = 0.42 - 0.5 * Math.Cos(2 * Math.PI * i / (Taps - 1)) + 0.08 * Math.Cos(4 * Math.PI * i / (Taps - 1));
                    k[i] = (float)(sinc * w);
                    sum += k[i];
                }
                for (int i = 0; i < Taps; i++) k[i] = (float)(k[i] / sum);
                return k;
            }

            public void Take(float[] pcm, float[] into, ref int at)
            {
                for (int s = 0; s < pcm.Length; s++)
                {
                    if (phase == 0 && at < into.Length)
                    {
                        // The newest sample is pcm[s]; the Taps - 1 before it
                        // are pcm before s and then the history.
                        float acc = Kernel[0] * pcm[s];
                        for (int j = 1; j < Taps; j++)
                        {
                            int idx = s - j;
                            acc += Kernel[j] * (idx >= 0 ? pcm[idx] : history[history.Length + idx]);
                        }
                        into[at++] = acc;
                    }
                    phase = (phase + 1) % Step;
                }
                // The last Taps - 1 samples, for the next frame.
                int keep = history.Length;
                if (pcm.Length >= keep) Array.Copy(pcm, pcm.Length - keep, history, 0, keep);
                else
                {
                    Array.Copy(history, pcm.Length, history, 0, keep - pcm.Length);
                    Array.Copy(pcm, 0, history, keep - pcm.Length, pcm.Length);
                }
            }
        }
    }
}
