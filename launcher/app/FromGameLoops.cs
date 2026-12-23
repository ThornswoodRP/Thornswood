using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace Thornswood
{
    /// <summary>
    /// Puts a left-hand belt loop into the one-handed weapons' models (#9742),
    /// each made on this machine from this machine's own game, the way
    /// FromGame makes the menu and the notice board (#2827).
    ///
    /// WHY. A one-handed weapon's model carries what holds it on the belt, a
    /// sword's sheath or an axe's leather loop, as a shape named Scb, made for
    /// the right hip. Simple Dual Sheath hangs the left hand's weapon on the
    /// left hip, and the collection's left-hand skeleton turns that side half
    /// round, so the loop faced away from the body and hung in the air beside
    /// the hip for as long as the weapon was in the hand. Simple Dual Sheath
    /// shows a shape named ScbLeft there instead when the model has one, and
    /// no model has. Each model listed in FromGameLoopList.cs gets one: its own
    /// Scb mirrored across the plane the blade lies in, hidden, because only
    /// Simple Dual Sheath shows it. The rest of the model stays as it was.
    ///
    /// The same bytes as scripts\dev\hand_loops.py, which says how the mirror
    /// is done and refuses every model it does not know how to mirror. Nothing
    /// is refused here: a model is read only when it is the very file
    /// hand_loops.py read (its sha256), and what comes out is written only when
    /// it is the very file hand_loops.py made. tests\test-9742-launcher-loops.ps1
    /// holds the two to each other.
    ///
    /// Skyrim's own models only, out of its archives. A mod's are its author's,
    /// and stay as the author made them.
    /// </summary>
    public static class HandLoops
    {
        static readonly Dictionary<string, HandLoop> byPath = ByPath();

        static Dictionary<string, HandLoop> ByPath()
        {
            var d = new Dictionary<string, HandLoop>(StringComparer.OrdinalIgnoreCase);
            foreach (string row in HandLoopList.Rows)
            {
                HandLoop r = HandLoop.Read(row);
                d.Add(r.Path, r);
            }
            return d;
        }

        /// <summary>The model at a path under the game folder, or null when this does not make it.</summary>
        public static HandLoop Find(string rel)
        {
            HandLoop r;
            return byPath.TryGetValue(rel, out r) ? r : null;
        }

        /// <summary>Whether the file at <paramref name="rel"/> under <paramref name="game"/> is the one this makes.</summary>
        public static bool IsCurrent(string game, string rel)
        {
            HandLoop r = Find(rel);
            var at = new FileInfo(Path.Combine(game, rel));
            // The size first: it tells another file apart without reading it.
            return at.Exists && at.Length == r.Size && FromGame.Sha256(File.ReadAllBytes(at.FullName)) == r.Sha256;
        }

        /// <summary>All of them, from the archives in the game's Data folder.</summary>
        public static List<FromGameFile> Build(string data) { return Build(data, HandLoopList.Files); }

        /// <summary>
        /// Makes the models named in <paramref name="rels"/> from the archives in
        /// <paramref name="data"/>. Each result carries its bytes, or the reason
        /// it could not be made; nothing is written.
        /// </summary>
        public static List<FromGameFile> Build(string data, IEnumerable<string> rels)
        {
            var archives = new Dictionary<string, GameArchives>(StringComparer.OrdinalIgnoreCase);
            var l = new List<FromGameFile>();
            foreach (string rel in rels)
            {
                HandLoop r = Find(rel);
                if (r != null) l.Add(Build(data, r, archives));
            }
            return l;
        }

        static FromGameFile Build(string data, HandLoop r, Dictionary<string, GameArchives> archives)
        {
            var f = new FromGameFile { Rel = r.Path, Expected = r.Sha256 };
            byte[] source;
            try
            {
                GameArchives a;
                if (!archives.TryGetValue(r.Archive, out a)) archives[r.Archive] = a = new GameArchives(data, new[] { r.Archive });
                source = a.Read(r.Path.Substring(5));
                if (source.Length == r.SourceSize && FromGame.Sha256(source) == r.SourceSha256) return Made(f, r, source);
            }
            catch (Exception ex)
            {
                f.Problem = "could not read " + r.Path.Substring(5) + " from " + r.Archive;
                f.Error = ex;
                return f;
            }
            f.Problem = "the game's " + r.Path.Substring(5) + " (" + source.Length + " bytes, sha256 " + FromGame.Sha256(source) +
                ") is not the one Thornswood's file is made from (" + r.SourceSize + " bytes, sha256 " + r.SourceSha256 +
                "), so the game is not on the build Thornswood pins";
            return f;
        }

        static FromGameFile Made(FromGameFile f, HandLoop r, byte[] source)
        {
            byte[] b = new LoopNif(source).WithLeft();
            string sha = FromGame.Sha256(b);
            if (sha != r.Sha256)
            {
                f.Problem = "it came out " + b.Length + " bytes with sha256 " + sha + ", not the " + r.Sha256 + " it should have, so it was not written";
                return f;
            }
            f.Bytes = b;
            f.Sha256 = sha;
            return f;
        }
    }

    /// <summary>One model of FromGameLoopList.cs: what it is made from, and what it must come out as.</summary>
    public sealed class HandLoop
    {
        /// <summary>Under the game folder.</summary>
        public string Path;
        /// <summary>The archive of Skyrim's it is in.</summary>
        public string Archive;
        public int SourceSize, Size;
        public string SourceSha256, Sha256;

        public static HandLoop Read(string row)
        {
            string[] p = row.Split('|');
            return new HandLoop
            {
                Path = p[0], Archive = p[1],
                SourceSize = int.Parse(p[2], System.Globalization.CultureInfo.InvariantCulture), SourceSha256 = p[3],
                Size = int.Parse(p[4], System.Globalization.CultureInfo.InvariantCulture), Sha256 = p[5]
            };
        }
    }

    /// <summary>
    /// A Skyrim Special Edition model, read and written again with the left
    /// loop in it: scripts\dev\hand_loops.py's made(), step for step.
    /// </summary>
    sealed class LoopNif
    {
        const ulong Normal = 0x8, Tangent = 0x10;
        // The entries of a turn that pair z with x or y.
        static readonly int[] Cross = { 2, 5, 6, 7 };

        readonly byte[] head, types, groups, foot;
        readonly int countAt;
        readonly List<string> typeNames = new List<string>();
        readonly List<ushort> kindOf = new List<ushort>();
        readonly List<byte[]> strings = new List<byte[]>();
        readonly List<byte[]> blocks = new List<byte[]>();
        uint longest;

        public LoopNif(byte[] b)
        {
            int o = Array.IndexOf(b, (byte)'\n') + 1;
            countAt = o + 9;
            int count = Int(b, countAt);
            o += 17;
            for (int i = 0; i < 3; i++) o += 1 + b[o];          // author, process, export
            head = Part(b, 0, o);
            int at = o, n = BitConverter.ToUInt16(b, o);
            o += 2;
            for (int i = 0; i < n; i++) typeNames.Add(Encoding.ASCII.GetString(Sized(b, ref o)));
            types = Part(b, at, o - at);
            for (int i = 0; i < count; i++, o += 2) kindOf.Add(BitConverter.ToUInt16(b, o));
            var sizes = new int[count];
            for (int i = 0; i < count; i++, o += 4) sizes[i] = Int(b, o);
            n = Int(b, o);
            longest = BitConverter.ToUInt32(b, o + 4);
            o += 8;
            for (int i = 0; i < n; i++) strings.Add(Sized(b, ref o));
            groups = Part(b, o, 4 + 4 * Int(b, o));
            o += groups.Length;
            foreach (int size in sizes) { blocks.Add(Part(b, o, size)); o += size; }
            foot = Part(b, o, b.Length - o);
        }

        public byte[] WithLeft()
        {
            int loop = -1, parent = -1;
            for (int i = 0; i < blocks.Count; i++)
                if ((IsNode(i) || Kind(i) == "BSTriShape") && Name(i).Equals("Scb", StringComparison.OrdinalIgnoreCase)) loop = i;
            for (int i = 0; i < blocks.Count && parent < 0; i++)
                if (IsNode(i) && Kids(blocks[i]).Contains(loop)) parent = i;
            int left = Copy(loop, true);
            Put(blocks[left], 0, StringOf("ScbLeft"));
            byte[] body = blocks[parent];
            int o = KidsAt(body), n = Int(body, o), end = o + 4 + 4 * n;
            var with = new byte[body.Length + 4];
            Buffer.BlockCopy(body, 0, with, 0, end);
            Put(with, o, n + 1);
            Put(with, end, left);
            Buffer.BlockCopy(body, end, with, end + 4, body.Length - end);
            blocks[parent] = with;
            return Bytes();
        }

        byte[] Bytes()
        {
            Put(head, countAt, blocks.Count);
            var m = new MemoryStream();
            using (var w = new BinaryWriter(m))
            {
                w.Write(head);
                w.Write(types);
                foreach (ushort k in kindOf) w.Write(k);
                foreach (byte[] x in blocks) w.Write(x.Length);
                w.Write(strings.Count);
                w.Write(longest);
                foreach (byte[] s in strings) { w.Write(s.Length); w.Write(s); }
                w.Write(groups);
                foreach (byte[] x in blocks) w.Write(x);
                w.Write(foot);
            }
            return m.ToArray();
        }

        /// <summary>The mirrored copy of a block and all that hangs on it. Its number.</summary>
        int Copy(int block, bool hidden)
        {
            var body = (byte[])blocks[block].Clone();
            int place = FlagsAt(body) + 4;
            TurnSign(body, place + 8);
            foreach (int k in Cross) TurnSign(body, place + 12 + 4 * k);
            if (hidden) body[FlagsAt(body)] |= 1;
            int o = KidsAt(body);
            if (Kind(block) != "BSTriShape")
            {
                int n = Int(body, o);
                for (int k = 0; k < n; k++)
                {
                    int child = Int(body, o + 4 + 4 * k);
                    if (child >= 0) Put(body, o + 4 + 4 * k, Copy(child, false));
                }
                return Add(block, body);
            }
            MirrorShape(body);
            // Its own shader and alpha: no two shapes of a model share one.
            for (int at = o + 20; at <= o + 24; at += 4)
            {
                int used = Int(body, at);
                if (used >= 0) Put(body, at, Add(used, (byte[])blocks[used].Clone()));
            }
            return Add(block, body);
        }

        /// <summary>A shape's bounding sphere, vertices and triangles, mirrored in place.</summary>
        static void MirrorShape(byte[] body)
        {
            int o = KidsAt(body);
            TurnSign(body, o + 8);
            o += 28;                                            // the sphere, skin, shader and alpha
            ulong desc = BitConverter.ToUInt64(body, o), attrs = (desc >> 44) & 0xFFF;
            int size = (int)(desc & 0xF) * 4, normal = (int)((desc >> 16) & 0xF) * 4, tangent = (int)((desc >> 20) & 0xF) * 4;
            int triangles = BitConverter.ToUInt16(body, o + 8), vertices = BitConverter.ToUInt16(body, o + 10);
            o += 16;
            for (int i = 0; i < vertices; i++, o += size)
            {
                TurnSign(body, o + 8);
                if ((attrs & Normal) != 0) body[o + normal + 2] = (byte)(255 - body[o + normal + 2]);
                if ((attrs & Tangent) == 0) continue;
                body[o + tangent + 2] = (byte)(255 - body[o + tangent + 2]);
                body[o + tangent + 3] = (byte)(255 - body[o + tangent + 3]);
            }
            // The corners the other way round, so each triangle still faces out.
            for (int i = 0; i < triangles; i++, o += 6)
            {
                byte a = body[o + 2], b = body[o + 3];
                body[o + 2] = body[o + 4];
                body[o + 3] = body[o + 5];
                body[o + 4] = a;
                body[o + 5] = b;
            }
        }

        int Add(int like, byte[] body)
        {
            kindOf.Add(kindOf[like]);
            blocks.Add(body);
            return blocks.Count - 1;
        }

        int StringOf(string text)
        {
            byte[] raw = Encoding.ASCII.GetBytes(text);
            for (int i = 0; i < strings.Count; i++) if (Encoding.ASCII.GetString(strings[i]) == text) return i;
            strings.Add(raw);
            longest = Math.Max(longest, (uint)raw.Length);
            return strings.Count - 1;
        }

        string Kind(int block) { return typeNames[kindOf[block] & 0x7FFF]; }

        bool IsNode(int block)
        {
            string k = Kind(block);
            return k == "NiNode" || k == "BSFadeNode" || k == "BSLeafAnimNode";
        }

        string Name(int block)
        {
            int i = Int(blocks[block], 0);
            return i >= 0 && i < strings.Count ? Encoding.ASCII.GetString(strings[i]) : "";
        }

        // Where a block's flags are: after its name, extra data and controller.
        static int FlagsAt(byte[] body) { return 12 + 4 * Int(body, 4); }

        // Where a node's children, or a shape's sphere, start: after the flags, move, turn, scale and collision.
        static int KidsAt(byte[] body) { return FlagsAt(body) + 60; }

        static List<int> Kids(byte[] body)
        {
            var l = new List<int>();
            int o = KidsAt(body), n = Int(body, o);
            for (int k = 0; k < n; k++) l.Add(Int(body, o + 4 + 4 * k));
            return l;
        }

        static void TurnSign(byte[] body, int o) { body[o + 3] ^= 0x80; }

        static int Int(byte[] b, int o) { return BitConverter.ToInt32(b, o); }

        static void Put(byte[] b, int o, int v) { Buffer.BlockCopy(BitConverter.GetBytes(v), 0, b, o, 4); }

        static byte[] Part(byte[] b, int at, int n)
        {
            var r = new byte[n];
            Buffer.BlockCopy(b, at, r, 0, n);
            return r;
        }

        static byte[] Sized(byte[] b, ref int o)
        {
            byte[] r = Part(b, o + 4, Int(b, o));
            o += 4 + r.Length;
            return r;
        }
    }
}
