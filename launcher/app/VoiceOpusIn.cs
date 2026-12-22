using System;
using Concentus;

namespace Thornswood
{
    /// <summary>
    /// One speaker's Opus packets into the mixer, with what was lost before
    /// each filled in: the frame just before from the packet's forward error
    /// correction, and any older ones by Opus' own concealment, up to four. A
    /// longer gap is a silence, or a fresh start, not a loss: nothing is sent
    /// between words, and the voice service skips a speaker who left range, was
    /// muted or silenced, or went over its rate (#4665). A packet whose seq is
    /// behind the last one heard is late or a repeat, and is not played.
    ///
    /// The same for a speaker on its own connection (VoicePeer, RTP's seq) and
    /// for one the voice service forwards on the socket (VoiceSession, the seq
    /// in the frame), so both are heard the same way.
    /// </summary>
    sealed class VoiceOpusIn : IDisposable
    {
        readonly int id;
        readonly VoiceMix mix;
        readonly IOpusDecoder decoder = OpusCodecFactory.CreateDecoder(VoiceMix.Rate, 1);
        readonly float[] pcm = new float[5760];
        int lastSeq = -1;

        public VoiceOpusIn(int id, VoiceMix mix)
        {
            this.id = id;
            this.mix = mix;
        }

        /// <summary>The packet with seq s into the mixer. True when it played something.</summary>
        public bool Packet(ushort s, ReadOnlySpan<byte> opus)
        {
            int gap = lastSeq < 0 ? 0 : (ushort)(s - (ushort)(lastSeq + 1));
            if (gap >= 0x8000) return false;   // late, or a repeat
            lastSeq = s;
            if (gap > 0 && gap <= 5)
            {
                for (int i = 0; i < gap - 1; i++)
                {
                    int k = decoder.Decode(ReadOnlySpan<byte>.Empty, pcm.AsSpan(0, VoiceMix.Frame), VoiceMix.Frame, false);
                    if (k > 0) mix.Push(id, pcm.AsSpan(0, k));
                }
                int f = decoder.Decode(opus, pcm.AsSpan(0, VoiceMix.Frame), VoiceMix.Frame, true);
                if (f > 0) mix.Push(id, pcm.AsSpan(0, f));
            }
            int got = decoder.Decode(opus, pcm, pcm.Length, false);
            if (got <= 0) return false;
            mix.Push(id, pcm.AsSpan(0, got));
            return true;
        }

        public void Dispose() { decoder.Dispose(); }
    }
}
