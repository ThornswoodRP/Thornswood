using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.Json;

namespace Thornswood
{
    // Levels and counts only. Never retains samples, identities or packets.
    // One lock per audio buffer, never per render sample; formatting is outside it.
    //
    // Each reader counts on its own (#9627). A summary reports what came in
    // since that reader's last one and starts it again, so two readers that
    // shared one set of counts cut each other's windows short: a report the
    // session made every 25 s, landing inside the voice harness's half
    // second, left that half second only what was decoded after it, and when
    // it landed in the window's last packet the peer under test read as
    // having sent nothing. That report is gone (#10723); the harnesses read
    // the meter, and each one measuring a window of its own takes a reader
    // with NewReader.
    sealed class VoiceMeter
    {
        internal sealed class Level
        {
            public long Samples, Nonfinite;
            public double Squares, Peak;
            public void Add(ReadOnlySpan<float> pcm)
            {
                Samples += pcm.Length;
                foreach (float f in pcm)
                {
                    if (!float.IsFinite(f)) { Nonfinite++; continue; }
                    Peak = Math.Max(Peak, Math.Abs((double)f));
                    Squares += (double)f * f;
                }
            }
            public void Add(Level l)
            {
                Samples += l.Samples; Nonfinite += l.Nonfinite; Squares += l.Squares;
                Peak = Math.Max(Peak, l.Peak);
            }
            public void Clear() { Samples = Nonfinite = 0; Squares = Peak = 0; }
        }
        internal sealed class Heard
        {
            public readonly Level Decoded = new Level(), Accepted = new Level();
        }
        sealed class Source
        {
            public int Id;
            public bool Audible = true;
            public double Target = 1, Gain = 1, Metres;
            public string Reason = "unplaced";
            public Source Copy() { return (Source)MemberwiseClone(); }
        }
        /// <summary>One window's counts, its own to read and start again.</summary>
        public sealed class Reader
        {
            internal Level capture = new Level(), decoded = new Level(), accepted = new Level(), rendered = new Level();
            internal long captureFrames, captureLiveFrames, encodedPackets, encodedBytes, protectedPackets, sendCalls, unknownChunks;
            internal readonly Dictionary<int, Heard> peers = new Dictionary<int, Heard>();
        }
        readonly object gate = new object();
        readonly Dictionary<int, Source> sources = new Dictionary<int, Source>();
        readonly List<Reader> readers = new List<Reader>(2);
        readonly Reader own;
        // One chunk's level, worked out once and added to every reader.
        readonly Level chunk = new Level(), take = new Level();

        public VoiceMeter() { own = NewReader(); }

        /// <summary>
        /// A reader that counts from now on, for whoever measures windows of
        /// their own; reading it never touches another reader's counts.
        /// </summary>
        public Reader NewReader()
        {
            var r = new Reader();
            lock (gate)
            {
                foreach (int id in sources.Keys) r.peers[id] = new Heard();
                readers.Add(r);
            }
            return r;
        }

        public void Add(int id, bool silent)
        {
            lock (gate)
            {
                sources[id] = new Source { Id = id, Audible = !silent, Target = silent ? 0 : 1, Gain = silent ? 0 : 1 };
                foreach (Reader r in readers) r.peers[id] = new Heard();
            }
        }
        public void Remove(int id)
        {
            lock (gate)
            {
                sources.Remove(id);
                foreach (Reader r in readers) r.peers.Remove(id);
            }
        }
        public void State(int id, double target, bool audible, double gain, double metres, string reason)
        {
            lock (gate)
            {
                Source s;
                if (!sources.TryGetValue(id, out s)) return;
                s.Target = target; s.Audible = audible; s.Gain = gain; s.Metres = metres; s.Reason = reason;
            }
        }
        public void Capture(float[] pcm, bool live)
        {
            lock (gate)
            {
                chunk.Clear(); chunk.Add(pcm);
                foreach (Reader r in readers) { r.captureFrames++; if (live) r.captureLiveFrames++; r.capture.Add(chunk); }
            }
        }
        public void Encoded(int bytes)
        {
            lock (gate) foreach (Reader r in readers) { r.encodedPackets++; r.encodedBytes += bytes; }
        }
        public void Protected() { lock (gate) foreach (Reader r in readers) r.protectedPackets++; }
        // Counts handoffs to ICE, not delivery: UDP has no delivery acknowledgement.
        public void SendCall() { lock (gate) foreach (Reader r in readers) r.sendCalls++; }
        public void Decoded(int id, ReadOnlySpan<float> pcm, int acceptedSamples)
        {
            lock (gate)
            {
                chunk.Clear(); chunk.Add(pcm);
                take.Clear(); take.Add(pcm.Slice(0, acceptedSamples));
                foreach (Reader r in readers)
                {
                    r.decoded.Add(chunk);
                    r.accepted.Add(take);
                    Heard h;
                    if (!r.peers.TryGetValue(id, out h)) { r.unknownChunks++; continue; }
                    h.Decoded.Add(chunk); h.Accepted.Add(take);
                }
            }
        }
        public void Rendered(ReadOnlySpan<float> pcm)
        {
            lock (gate)
            {
                chunk.Clear(); chunk.Add(pcm);
                foreach (Reader r in readers) r.rendered.Add(chunk);
            }
        }

        static void Finite(Utf8JsonWriter w, string name, double value)
        {
            if (double.IsFinite(value)) w.WriteNumber(name, value); else w.WriteNull(name);
        }
        static void Write(Utf8JsonWriter w, string name, Level l)
        {
            w.WriteStartObject(name);
            w.WriteNumber("samples", l.Samples); w.WriteNumber("nonfinite", l.Nonfinite);
            Finite(w, "peak", l.Peak);
            long finite = l.Samples - l.Nonfinite;
            Finite(w, "rms", finite > 0 ? Math.Sqrt(l.Squares / finite) : 0);
            w.WriteEndObject();
        }
        /// <summary>The meter's own reader.</summary>
        public string Summary(long intervalMs) { return Summary(own, intervalMs); }

        public string Summary(Reader reader, long intervalMs)
        {
            Level c, d, a, r;
            long cf, cl, ep, eb, pp, sc, unknown;
            int peers;
            var rows = new List<Source>(8);
            var heard = new List<Heard>(8);
            lock (gate)
            {
                c = reader.capture; d = reader.decoded; a = reader.accepted; r = reader.rendered;
                cf = reader.captureFrames; cl = reader.captureLiveFrames; ep = reader.encodedPackets; eb = reader.encodedBytes;
                pp = reader.protectedPackets; sc = reader.sendCalls; unknown = reader.unknownChunks; peers = sources.Count;
                reader.capture = new Level(); reader.decoded = new Level(); reader.accepted = new Level(); reader.rendered = new Level();
                reader.captureFrames = reader.captureLiveFrames = reader.encodedPackets = reader.encodedBytes = 0;
                reader.protectedPackets = reader.sendCalls = reader.unknownChunks = 0;
                foreach (Source s in sources.Values)
                {
                    Heard h;
                    if (!reader.peers.TryGetValue(s.Id, out h)) h = reader.peers[s.Id] = new Heard();
                    if (rows.Count < 8) { rows.Add(s.Copy()); heard.Add(h); }
                    reader.peers[s.Id] = new Heard();
                }
            }
            using (var bytes = new MemoryStream())
            {
                using (var w = new Utf8JsonWriter(bytes))
                {
                    w.WriteStartObject(); w.WriteNumber("intervalMs", Math.Max(0, intervalMs));
                    w.WriteNumber("captureFrames", cf); w.WriteNumber("captureLiveFrames", cl);
                    w.WriteNumber("encodedPackets", ep); w.WriteNumber("encodedBytes", eb);
                    w.WriteNumber("protectedPackets", pp); w.WriteNumber("sendCalls", sc);
                    w.WriteNumber("unknownChunks", unknown); w.WriteNumber("peers", peers); w.WriteNumber("omitted", peers - rows.Count);
                    Write(w, "capture", c); Write(w, "decoded", d); Write(w, "accepted", a); Write(w, "rendered", r);
                    w.WriteStartArray("sources");
                    for (int i = 0; i < rows.Count; i++)
                    {
                        Source s = rows[i];
                        w.WriteStartObject(); w.WriteNumber("peer", s.Id); w.WriteBoolean("audible", s.Audible);
                        Finite(w, "target", s.Target); Finite(w, "gain", s.Gain); Finite(w, "metres", s.Metres);
                        w.WriteString("reason", s.Reason); Write(w, "decoded", heard[i].Decoded); Write(w, "accepted", heard[i].Accepted);
                        w.WriteEndObject();
                    }
                    w.WriteEndArray(); w.WriteEndObject();
                }
                return Encoding.UTF8.GetString(bytes.ToArray());
            }
        }
    }

    /// <summary>
    /// Whether the microphone sends any sound while push to talk is held
    /// (#6470).
    ///
    /// The Dev playtest of 19 Nov 2026 that reproduced one way voice: one PC's
    /// Windows communications microphone was a headset's "Game" endpoint,
    /// which gave the launcher digital silence. Its capture peaked at 6.7e-11
    /// over more than 5,000 frames with push to talk held, and the launcher
    /// encoded and sent every one of them, so the other side decoded Opus
    /// silence (3.05e-5) and heard nothing. Nobody was told. The indicator
    /// lights from push to talk, not from sound, so both people saw it lit.
    /// Every working microphone in the 71 uploaded log sets since 18 Nov
    /// peaked between 0.08 and 1.0 while held.
    ///
    /// So a held microphone whose every sample stays under Floor for Frames
    /// frames in a row is silent, and the first frame over it is not. Frames
    /// not held are not counted: a microphone is only expected to carry a
    /// voice while somebody is talking into it.
    /// </summary>
    sealed class MicSilence
    {
        // About -100 dBFS, far under any microphone's own noise and far over
        // the 6.7e-11 the silent endpoint gave.
        public const float Floor = 1e-5f;
        // Five seconds of 20 ms frames held with nothing in them.
        public const int Frames = 250;

        int quiet;
        public bool Silent { get; private set; }

        /// <summary>
        /// One 20 ms frame taken while push to talk is held. Says +1 when
        /// this frame makes the microphone silent, -1 when it ends a silence,
        /// and 0 when nothing changed.
        /// </summary>
        public int Held(float[] pcm)
        {
            bool sound = false;
            foreach (float f in pcm)
            {
                if (f >= Floor || f <= -Floor) { sound = true; break; }
            }
            if (sound)
            {
                quiet = 0;
                if (!Silent) return 0;
                Silent = false;
                return -1;
            }
            if (Silent || ++quiet < Frames) return 0;
            Silent = true;
            return 1;
        }
    }
}
