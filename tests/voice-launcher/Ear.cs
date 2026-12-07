using System;
using System.IO;
using System.Threading;

namespace Thornswood
{
    /// <summary>
    /// The driver's ear for VoiceWords (#7844), in place of whisper: what a
    /// harness wants each phrase to have said, and every phrase it is handed
    /// as an event, so a harness sees how much was heard and when. The
    /// harness sets it with {"do":"ear", "text", "delay", "fail"}.
    /// </summary>
    sealed class FakeEar : IHearWords
    {
        public static volatile string Text = "";
        public static volatile int DelayMs;
        public static volatile string Fail = "";

        public void Ready(Action<string> say, CancellationToken stop)
        {
            Driver.Emit(w => w.WriteString("ev", "ear-ready"));
            if (Fail.Length > 0) throw new IOException(Fail);
        }

        public string Hear(float[] samples, int count)
        {
            double sum = 0;
            for (int i = 0; i < count; i++) sum += samples[i] * samples[i];
            double rms = count > 0 ? Math.Sqrt(sum / count) : 0;
            Driver.Emit(w => { w.WriteString("ev", "ear-heard"); w.WriteNumber("samples", count); w.WriteNumber("rms", rms); });
            // A PC slower than the talk key: the words come this much later.
            if (DelayMs > 0) Thread.Sleep(DelayMs);
            return Text;
        }

        public void Dispose() { Driver.Emit(w => w.WriteString("ev", "ear-closed")); }
    }
}
