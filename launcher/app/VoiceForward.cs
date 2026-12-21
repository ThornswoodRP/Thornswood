using System;
using System.Buffers.Binary;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;

namespace Thornswood
{
    /// <summary>
    /// Voice through the voice service (#4665, #7887). With
    /// THORNSWOOD_VOICE_FORWARD on, the service's roster ('peers') says
    /// forward: true, and the launcher opens no connection of its own to
    /// anybody: it sends each 20 ms Opus packet to the service on the socket it
    /// already holds, and the service hands it on, undecoded, only to those
    /// who may hear it now (range, personal mutes, staff silence:
    /// voice\voice-server.js, forwardAudio). Nobody's address goes to anybody
    /// else. One binary WebSocket frame per packet:
    ///
    ///     up    [0x01] [seq, u16 big endian] [Opus, 1 to 1275 bytes]
    ///     down  [0x01] [speaker's peer id, u32 big endian] [seq, u16] [Opus]
    ///
    /// The speaker's peer id is the service's own, the `peer` of its welcome
    /// and of each roster row, which is what VoiceSession keys its people by.
    /// </summary>
    static class VoiceForward
    {
        public const byte Audio = 0x01;
        public const int MostOpus = 1275;

        /// <summary>The frame that carries one of this microphone's packets up.</summary>
        public static byte[] Up(ushort seq, ReadOnlySpan<byte> opus)
        {
            var b = new byte[3 + opus.Length];
            b[0] = Audio;
            BinaryPrimitives.WriteUInt16BigEndian(b.AsSpan(1), seq);
            opus.CopyTo(b.AsSpan(3));
            return b;
        }

        /// <summary>
        /// A frame the service handed down: false for anything that is not one
        /// speaker's packet of the shape above, which is let go unplayed.
        /// </summary>
        public static bool Down(ReadOnlySpan<byte> frame, out int from, out ushort seq, out int at)
        {
            from = 0; seq = 0; at = 7;
            if (frame.Length < 8 || frame.Length > 7 + MostOpus || frame[0] != Audio) return false;
            uint id = BinaryPrimitives.ReadUInt32BigEndian(frame.Slice(1));
            if (id == 0 || id > int.MaxValue) return false;
            from = (int)id;
            seq = BinaryPrimitives.ReadUInt16BigEndian(frame.Slice(5));
            return true;
        }
    }

    /// <summary>
    /// What one socket to the voice service has yet to write, which a
    /// WebSocket takes one send at a time (VoiceSession.Write). The service's
    /// JSON messages and, with forward, this microphone's packets.
    ///
    /// They were one unbounded queue (#7887 review). A socket that wrote
    /// slower than the microphone made frames, on a slow or stalled link,
    /// kept every packet, 50 a second for as long as it lasted, and each
    /// message after them (the talk key, a mute, the ping that tells the
    /// service the launcher is there) waited behind all of that audio. A
    /// packet that waited longer than the voice service's jitter allows is
    /// one nobody can play, so holding it only made the next message late.
    ///
    /// So a message is never let go and always goes before audio, and at
    /// most AudioBacklog packets wait: a newer one lets the oldest go, and
    /// the socket's summary counts them as dropped.
    /// </summary>
    sealed class VoiceOutbox
    {
        /// <summary>Packets that may wait to be written: 10 of 20 ms, 200 ms of speech.</summary>
        public const int AudioBacklog = 10;

        readonly Channel<string> text = Channel.CreateUnbounded<string>();
        readonly Channel<byte[]> audio;
        // One wake for the writer, whichever queue was written: at most one
        // waits, since one says as much as many. The writer awaits it as the
        // channel's own ValueTask, which posts the wake to the writer's
        // context (the voice loop) as Text or Audio is called, so a message
        // queued in one job of the loop is written before that loop is idle.
        // Waiting on the two queues at once through AsTask and Task.WhenAny
        // gave that up: those Tasks finish on a pool thread, and the writer
        // came back to the loop from there, after the job that queued the
        // message had ended (#7920: a ping or a failed write the voice
        // harness's step never saw).
        readonly Channel<bool> wake = Channel.CreateBounded<bool>(
            new BoundedChannelOptions(1) { FullMode = BoundedChannelFullMode.DropWrite });
        int dropped;

        public VoiceOutbox()
        {
            audio = Channel.CreateBounded<byte[]>(
                new BoundedChannelOptions(AudioBacklog) { FullMode = BoundedChannelFullMode.DropOldest },
                delegate (byte[] gone) { Interlocked.Increment(ref dropped); });
        }

        /// <summary>Packets let go because AudioBacklog newer ones were waiting.</summary>
        public int AudioDropped { get { return Volatile.Read(ref dropped); } }

        /// <summary>A JSON message. False once the socket is closing.</summary>
        public bool Text(string message)
        {
            if (!text.Writer.TryWrite(message)) return false;
            wake.Writer.TryWrite(true);
            return true;
        }

        /// <summary>One packet, VoiceForward.Up's frame. False once the socket is closing.</summary>
        public bool Audio(byte[] frame)
        {
            if (!audio.Writer.TryWrite(frame)) return false;
            wake.Writer.TryWrite(true);
            return true;
        }

        /// <summary>Nothing more is taken; what is waiting can still be read.</summary>
        public void Complete()
        {
            text.Writer.TryComplete();
            audio.Writer.TryComplete();
            wake.Writer.TryComplete();
        }

        /// <summary>The next thing to write, a string or a byte[]: any message before any packet.</summary>
        public bool TryRead(out object next)
        {
            string t;
            if (text.Reader.TryRead(out t)) { next = t; return true; }
            byte[] a;
            if (audio.Reader.TryRead(out a)) { next = a; return true; }
            next = null;
            return false;
        }

        /// <summary>
        /// True when there is something to read; false once Complete has
        /// been called and both queues are empty. For one reader at a time.
        /// Its wait comes back on the caller's context (see wake).
        /// </summary>
        public async Task<bool> WaitToReadAsync()
        {
            while (true)
            {
                // Read after the wake is taken, so a message queued between
                // the two is seen here or leaves a wake for the next wait.
                if (text.Reader.Count > 0 || audio.Reader.Count > 0) return true;
                if (!await wake.Reader.WaitToReadAsync()) return text.Reader.Count > 0 || audio.Reader.Count > 0;
                bool took;
                while (wake.Reader.TryRead(out took)) { }
            }
        }
    }
}
