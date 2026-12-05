using System;
using System.Buffers.Binary;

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
}
