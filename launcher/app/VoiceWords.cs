using System;
using System.Collections.Generic;
using System.Threading;

namespace Thornswood
{
    /// <summary>
    /// What turns 16 kHz mono speech into words: the words engine
    /// (VoiceWordsEngine.cs, whisper.cpp on this PC) in the launcher, a
    /// stand-in in the voice harnesses.
    /// </summary>
    interface IWordsEngine : IDisposable
    {
        /// <summary>
        /// The words said in <paramref name="count"/> samples of
        /// <paramref name="pcm"/> (16 kHz, mono, -1 to 1), or "" when nothing
        /// was said. Throws when the engine failed.
        /// </summary>
        string Make(float[] pcm, int count);
    }

    /// <summary>
    /// A PERSON'S OWN VOICE AS WORDS, MADE ON THEIR OWN PC (#7844, for the
    /// captions of #4605). The voice service shows somebody's words over
    /// their head to whoever could hear them, but it never has the audio: the
    /// audio goes between people's machines, and the decision on #4605
    /// (18 Oct) is that it never leaves the speaker's PC. So the words are
    /// made here, where the microphone is, and only the words go to the
    /// service, as { t: 'caption', text } on this launcher's voice
    /// connection. Until this, nothing anywhere made them, and the service's
    /// captions had nothing to pass on.
    ///
    /// ONLY WHILE THE SERVICE SAYS SHARING IS ON. "Show my voice as words" is
    /// off until the person turns it on in P, and the service tells every
    /// connection of the profile { t: 'captions', share, see, on } when it
    /// joins and when that changes (#7843). Want(true) only when share and
    /// on are both true; while it is false nothing is kept from the
    /// microphone, nothing is turned into words, and the engine is not even
    /// downloaded.
    ///
    /// A PHRASE is what the microphone took while the talk key was held (the
    /// session's micPress, which staff silence closes too), up to a pause of
    /// half a second after something loud enough to be speech, the key
    /// coming up, or six seconds, whichever is first. The service shows one
    /// line of 80 characters at most, which is about six seconds of speech,
    /// and takes three captions at once and then one a second. Only the last
    /// third of a second before the first sound is kept, so the start of the
    /// first word is not cut off and a held key with nothing said makes no
    /// phrase at all.
    ///
    /// THE ENGINE RUNS ON A THREAD OF ITS OWN, one phrase at a time in the
    /// order they were said: never on the microphone's thread, which has
    /// 20 ms for each frame, and never on the session's loop. The words come
    /// back through made, which the session posts to its loop and sends.
    ///
    /// THE ENGINE IS OPENED THE FIRST TIME THE TALK KEY IS HELD while sharing
    /// is on, not when sharing goes on: both switches start on for a new
    /// character, so opening it at the switch would download it for everybody
    /// who ever hears voice, the ones who never speak too.
    ///
    /// THE WORDS AND THE AUDIO ARE WRITTEN NOWHERE. Nothing here logs a
    /// word or keeps a sample once its phrase is made; say carries only what
    /// happened to the engine (downloaded, loaded, failed and why).
    /// </summary>
    sealed class VoiceWords : IDisposable
    {
        /// <summary>The rate the engine takes, and the microphone's (VoiceMix.Rate) is three times it.</summary>
        public const int Rate = 16000;
        const int Down = VoiceMix.Rate / Rate;

        // In 20 ms frames of the microphone.
        const int PauseFrames = 25;      // half a second under the pause line ends a phrase
        const int LongestFrames = 300;   // six seconds, a line's worth
        const int LeadFrames = 16;       // a third of a second kept before the first sound

        /*
          What counts as sound. A frame is speech when its RMS is at least
          Voiced, about -50 dBFS, which every microphone's own hiss is under
          and quiet speech is well over. A pause is a frame under a tenth of
          the loudest frame of this phrase (20 dB down), and never under
          Voiced: a loud microphone's room noise is not a pause, and a quiet
          one's is. A microphone whose noise is louder than its speech's
          pauses still ends its phrases at six seconds or at the key.
        */
        const float Voiced = 0.003f;

        readonly Func<Action<string>, IWordsEngine> open;
        readonly Action<int, int, string> made;
        readonly Action<string> say;

        // ------------------------------------------------ the microphone's thread
        readonly float[] phrase = new float[LongestFrames * VoiceMix.Frame];
        int had;
        bool voiced;
        int held;   // the press the phrase is of, 0 with the key up
        int quietRun;
        float loudest;
        int heard;

        // ------------------------------------------------ shared
        volatile bool wanted;
        volatile int turn;
        volatile bool closed;
        readonly object gate = new object();
        /*
          The phrases waiting for the engine. The service takes three captions
          at once and refuses words that come later than two seconds after the
          key came up, so a phrase behind three others would be refused: while
          the engine is still downloading, only the last three are held.
        */
        const int Waiting = 3;
        readonly Queue<(int Turn, int Press, float[] Pcm)> todo = new Queue<(int, int, float[])>();
        bool openAsked, openDue;

        // ------------------------------------------------ the engine's thread
        readonly Thread worker;
        IWordsEngine engine;

        /// <param name="open">Opens the engine on the engine's thread, saying through its argument what it did; null when it could not, having said why.</param>
        /// <param name="made">The words of one phrase, after the Turn and the press of the talk key it was said in, on the engine's thread.</param>
        /// <param name="say">A line for launcher.log, on the engine's thread. Never a word that was said.</param>
        public VoiceWords(Func<Action<string>, IWordsEngine> open, Action<int, int, string> made, Action<string> say)
        {
            this.open = open;
            this.made = made;
            this.say = say;
            worker = new Thread(Work) { IsBackground = true, Name = "voice words" };
            worker.Start();
        }

        /// <summary>Whether the service says this person's voice is shared as words. Any thread.</summary>
        public bool Wanted { get { return wanted; } }

        /// <summary>Counts each time sharing went off, so words from before it are known as such after it is on again.</summary>
        public int Turn { get { return turn; } }

        /// <summary>
        /// Sharing on or off, as the service said. On, the engine is opened
        /// the next time the talk key is held (downloading it the first
        /// time); off drops the phrases not yet made, so nothing said before
        /// or after the switch goes off is turned into words. Any thread.
        /// </summary>
        public void Want(bool on)
        {
            lock (gate)
            {
                if (closed || on == wanted) return;
                wanted = on;
                if (on) openDue = true;
                else { turn++; openDue = false; todo.Clear(); }
            }
        }

        /// <summary>
        /// A 20 ms frame of the microphone, on its thread, and which press of
        /// the talk key it was taken in (the session's micPress), 0 with the
        /// key up. A press that ended and another that began between two
        /// frames are two phrases.
        /// </summary>
        public void Frame(float[] pcm, int press)
        {
            int now = turn;
            if (closed || !wanted || heard != now)
            {
                had = 0; voiced = false; held = 0; quietRun = 0; loudest = 0;
                heard = now;
                if (closed || !wanted) return;
            }
            if (press != held)
            {
                if (held != 0) Finish();
                held = press;
                if (press != 0) Held();
            }
            if (press == 0) return;
            int n = Math.Min(pcm.Length, phrase.Length - had);
            Array.Copy(pcm, 0, phrase, had, n);
            had += n;
            float rms = Rms(pcm);
            if (rms > loudest) loudest = rms;
            if (rms >= Voiced && !voiced) voiced = true;
            if (rms < Math.Max(Voiced, loudest * 0.1f)) quietRun++; else quietRun = 0;
            if (!voiced)
            {
                int keep = LeadFrames * VoiceMix.Frame;
                if (had > keep)
                {
                    Array.Copy(phrase, had - keep, phrase, 0, keep);
                    had = keep;
                }
                return;
            }
            if (had >= phrase.Length || quietRun >= PauseFrames) Finish();
        }

        // The talk key went down: the engine is opened now if it is not yet.
        void Held()
        {
            lock (gate)
            {
                if (!openDue) return;
                openDue = false;
                openAsked = true;
                Monitor.PulseAll(gate);
            }
        }

        // The phrase so far goes to the engine's thread, if anything in it
        // was loud enough to be speech, and the next one starts empty.
        void Finish()
        {
            if (voiced && had > 0)
            {
                var p = new float[had];
                Array.Copy(phrase, p, had);
                lock (gate)
                {
                    if (wanted && !closed && heard == turn)
                    {
                        if (todo.Count == Waiting) todo.Dequeue();
                        todo.Enqueue((heard, held, p));
                        Monitor.PulseAll(gate);
                    }
                }
            }
            had = 0; voiced = false; quietRun = 0; loudest = 0;
        }

        static float Rms(float[] pcm)
        {
            double s = 0;
            foreach (float f in pcm) s += (double)f * f;
            return pcm.Length == 0 ? 0 : (float)Math.Sqrt(s / pcm.Length);
        }

        void Work()
        {
            try
            {
                while (true)
                {
                    float[] p = null;
                    int said = 0, press = 0;
                    bool openNow = false;
                    lock (gate)
                    {
                        while (!closed && !openAsked && todo.Count == 0) Monitor.Wait(gate);
                        if (closed) break;
                        if (openAsked) { openAsked = false; openNow = engine == null; }
                        else (said, press, p) = todo.Dequeue();
                    }
                    if (openNow) { Open(); continue; }
                    if (engine == null || p == null) continue;
                    int n;
                    float[] s = ToEngineRate(p, out n);
                    string text;
                    try { text = engine.Make(s, n); }
                    catch (Exception e)
                    {
                        say("voice as words: the engine failed on a phrase (" + Failure.Why("VoiceWords, a phrase", e) + "), so that phrase was not shown");
                        continue;
                    }
                    text = (text ?? "").Trim();
                    if (text.Length > 0 && wanted && said == turn && !closed) made(said, press, text);
                }
            }
            finally
            {
                IWordsEngine e = engine;
                engine = null;
                if (e != null)
                {
                    try { e.Dispose(); }
                    catch (Exception ex) { Swallow.Note("VoiceWords, closing the engine", ex); }
                }
            }
        }

        /*
          The first time the talk key is held after sharing goes on, and no
          engine is open, it is opened: the first time downloads it, a later
          time finds it on disk. One that could not be opened says why, and
          the key after the next time sharing goes on asks again: the reason (no network, GitHub's hour spent)
          may be gone by then, and nothing asks again on its own.
        */
        void Open()
        {
            IWordsEngine e = null;
            try { e = open == null ? null : open(say); }
            catch (Exception ex)
            {
                say("voice as words could not start: " + Failure.Why("VoiceWords, opening the engine", ex));
                e = null;
            }
            if (e == null) return;
            if (closed) { e.Dispose(); return; }
            engine = e;
        }

        // -------------------------------------------------------- 48 kHz to 16 kHz

        /*
          The microphone runs at 48 kHz and the engine takes 16 kHz, so every
          third sample is kept after a low-pass filter that takes out what is
          over 8 kHz, which would otherwise fold back down into the speech.
          A windowed sinc (Blackman, 95 taps, cut at 7.2 kHz): about -70 dB
          past 8 kHz, flat through the voice's own range.
        */
        const int Taps = 95;
        static readonly float[] Fir = MakeFir();

        static float[] MakeFir()
        {
            var h = new float[Taps];
            double fc = 7200.0 / VoiceMix.Rate, sum = 0;
            int m = Taps - 1;
            for (int k = 0; k < Taps; k++)
            {
                int x = k - m / 2;   // Taps is odd, so the middle tap is a whole number
                double sinc = x == 0 ? 2 * fc : Math.Sin(2 * Math.PI * fc * x) / (Math.PI * x);
                double w = 0.42 - 0.5 * Math.Cos(2 * Math.PI * k / m) + 0.08 * Math.Cos(4 * Math.PI * k / m);
                h[k] = (float)(sinc * w);
                sum += h[k];
            }
            for (int k = 0; k < Taps; k++) h[k] = (float)(h[k] / sum);
            return h;
        }

        /// <summary>48 kHz samples to the engine's 16 kHz.</summary>
        internal static float[] ToEngineRate(float[] pcm, out int count)
        {
            count = pcm.Length / Down;
            var o = new float[count];
            int half = Taps / 2;
            for (int j = 0; j < count; j++)
            {
                int c = j * Down;
                double s = 0;
                for (int k = 0; k < Taps; k++)
                {
                    int i = c + k - half;
                    if (i >= 0 && i < pcm.Length) s += Fir[k] * pcm[i];
                }
                o[j] = (float)s;
            }
            return o;
        }

        /// <summary>
        /// Stops taking frames, drops what is waiting, and lets the engine's
        /// thread close the engine once any phrase it is in the middle of is
        /// made, so the engine is never freed under a running phrase.
        /// </summary>
        public void Dispose()
        {
            lock (gate)
            {
                if (closed) return;
                closed = true;
                wanted = false;
                todo.Clear();
                Monitor.PulseAll(gate);
            }
        }
    }
}
