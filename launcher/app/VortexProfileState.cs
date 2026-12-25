using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace Thornswood
{
    // Read-only metadata from LevelDB's current manifest, tables and WAL.
    // No database handle, lock or write is opened. Formats:
    // https://github.com/google/leveldb/blob/main/doc/table_format.md
    // https://github.com/google/snappy/blob/main/format_description.txt
    public static class VortexProfileState
    {
        const int Limit = 64 * 1024 * 1024;
        sealed class Value { public ulong Sequence; public string Text; }
        sealed class Entry { public byte[] Key, Data; }
        static byte[] Read(string path)
        {
            using (var file = new FileStream(path, FileMode.Open, FileAccess.Read,
                                            FileShare.ReadWrite | FileShare.Delete))
            {
                if (file.Length > Limit) throw new InvalidDataException("Vortex state file exceeds limit");
                var data = new byte[(int)file.Length]; int at = 0;
                while (at < data.Length) {
                    int n = file.Read(data, at, data.Length - at);
                    if (n == 0) throw new EndOfStreamException(); at += n;
                }
                return data;
            }
        }
        static ulong Var(byte[] data, ref int at)
        {
            ulong value = 0;
            for (int shift = 0; shift < 64; shift += 7) {
                if (at >= data.Length) throw new InvalidDataException("Truncated varint");
                byte b = data[at++];
                if (shift == 63 && b > 1) throw new InvalidDataException("Varint overflow");
                value |= (ulong)(b & 127) << shift;
                if (b < 128) return value;
            }
            throw new InvalidDataException("Varint overflow");
        }
        static int Size(ulong value) {
            if (value > Limit) throw new InvalidDataException("Vortex block exceeds limit");
            return (int)value;
        }
        static byte[] Slice(byte[] data, ref int at, int n) {
            if (n < 0 || at < 0 || n > data.Length - at) throw new InvalidDataException("Truncated block");
            var result = new byte[n]; Buffer.BlockCopy(data, at, result, 0, n); at += n; return result;
        }
        static byte[] Bytes(byte[] data, ref int at) { int n = Size(Var(data, ref at)); return Slice(data, ref at, n); }
        static uint Crc(byte[] data, int at, int length, int prefix) {
            uint crc = 0xffffffff;
            if (prefix >= 0) crc = CrcByte(crc, (byte)prefix);
            for (int i = 0; i < length; i++) crc = CrcByte(crc, data[at + i]);
            return ~crc;
        }
        static readonly uint[] CrcTable = MakeCrcTable();
        static uint[] MakeCrcTable() {
            var table = new uint[256];
            for (uint i = 0; i < 256; i++) {
                uint value = i;
                for (int j = 0; j < 8; j++) value = (value >> 1) ^ ((value & 1) != 0 ? 0x82f63b78U : 0);
                table[i] = value;
            }
            return table;
        }
        static uint CrcByte(uint crc, byte value) { return (crc >> 8) ^ CrcTable[(crc ^ value) & 255]; }
        static uint Mask(uint crc) { return unchecked(((crc >> 15) | (crc << 17)) + 0xa282ead8U); }
        static byte[] Unsnappy(byte[] input)
        {
            int at = 0, written = 0; var output = new byte[Size(Var(input, ref at))];
            while (at < input.Length) {
                int tag = input[at++], type = tag & 3, length, offset;
                if (type == 0) {
                    length = tag >> 2;
                    if (length >= 60) {
                        int count = length - 59; uint n = 0;
                        for (int j = 0; j < count; j++) {
                            if (at >= input.Length) throw new InvalidDataException("Truncated literal");
                            n |= (uint)input[at++] << (8 * j);
                        }
                        length = Size(n);
                    }
                    length++;
                    if (length > output.Length - written || length > input.Length - at) throw new InvalidDataException("Invalid literal");
                    Buffer.BlockCopy(input, at, output, written, length); at += length; written += length;
                } else {
                    if (type == 1) {
                        if (at >= input.Length) throw new InvalidDataException("Truncated copy");
                        length = 4 + ((tag >> 2) & 7); offset = ((tag & 224) << 3) | input[at++];
                    } else {
                        length = 1 + (tag >> 2); int count = type == 2 ? 2 : 4; uint n = 0;
                        for (int j = 0; j < count; j++) {
                            if (at >= input.Length) throw new InvalidDataException("Truncated copy");
                            n |= (uint)input[at++] << (8 * j);
                        }
                        offset = Size(n);
                    }
                    if (offset <= 0 || offset > written || length > output.Length - written) throw new InvalidDataException("Invalid copy");
                    for (int j = 0; j < length; j++) { output[written] = output[written - offset]; written++; }
                }
            }
            if (written != output.Length) throw new InvalidDataException("Truncated compressed block");
            return output;
        }
        static byte[] Block(byte[] file, ulong offset, ulong size) {
            int at = Size(offset), n = Size(size);
            if (at > file.Length - 5 || n > file.Length - at - 5) throw new InvalidDataException("Invalid block handle");
            byte kind = file[at + n];
            if (Mask(Crc(file, at, n + 1, -1)) != BitConverter.ToUInt32(file, at + n + 1)) throw new InvalidDataException("Block checksum mismatch");
            byte[] data = Slice(file, ref at, n);
            if (kind == 0) return data;
            if (kind == 1) return Unsnappy(data);
            throw new InvalidDataException("Unknown block compression");
        }
        static IEnumerable<Entry> Entries(byte[] block) {
            if (block.Length < 4) throw new InvalidDataException("Missing restart array");
            int restarts = Size(BitConverter.ToUInt32(block, block.Length - 4));
            if (restarts > (block.Length - 4) / 4) throw new InvalidDataException("Invalid restart count");
            int end = block.Length - 4 - restarts * 4, at = 0; byte[] previous = new byte[0];
            while (at < end) {
                int shared = Size(Var(block, ref at)), tail = Size(Var(block, ref at)), value = Size(Var(block, ref at));
                if (shared > previous.Length || tail > end - at || value > end - at - tail) throw new InvalidDataException("Invalid table entry");
                var key = new byte[shared + tail]; Buffer.BlockCopy(previous, 0, key, 0, shared);
                Buffer.BlockCopy(block, at, key, shared, tail); at += tail;
                byte[] data = Slice(block, ref at, value); previous = key;
                yield return new Entry { Key = key, Data = data };
            }
        }
        static IEnumerable<byte[]> Records(byte[] file) {
            var fragments = new MemoryStream(); bool assembling = false;
            int at = 0;
            for (; at + 7 <= file.Length;) {
                int remain = 32768 - at % 32768;
                if (remain < 7) { at += remain; continue; }
                int length = BitConverter.ToUInt16(file, at + 4), kind = file[at + 6];
                if (kind == 0 && length == 0) { at += remain; continue; }
                if (length > remain - 7) throw new InvalidDataException("Invalid log fragment");
                if (length > file.Length - at - 7) throw new InvalidDataException("Incomplete log tail");
                if (Mask(Crc(file, at + 7, length, kind)) != BitConverter.ToUInt32(file, at)) throw new InvalidDataException("Log checksum mismatch");
                int pos = at + 7; byte[] data = Slice(file, ref pos, length); at = pos;
                if (kind == 1) { if (assembling) throw new InvalidDataException("Interrupted fragmented record"); yield return data; }
                else if (kind == 2) {
                    if (assembling) throw new InvalidDataException("Interrupted fragmented record");
                    fragments.SetLength(0); fragments.Position = 0; fragments.Write(data, 0, data.Length); assembling = true;
                }
                else if (kind == 3 || kind == 4) {
                    if (!assembling) throw new InvalidDataException("Unpaired log fragment");
                    if (fragments.Length + data.Length > Limit) throw new InvalidDataException("Log record exceeds limit");
                    fragments.Write(data, 0, data.Length);
                    if (kind == 4) { assembling = false; yield return fragments.ToArray(); }
                } else throw new InvalidDataException("Unknown log fragment");
            }
            if (assembling) throw new InvalidDataException("Incomplete fragmented record");
            for (; at < file.Length; at++) if (file[at] != 0) throw new InvalidDataException("Incomplete log header");
        }
        static void Keep(Dictionary<string, Value> values, byte[] key, byte[] data, ulong sequence, int kind, Func<string, bool> include) {
            if (kind != 0 && kind != 1) throw new InvalidDataException("Unknown table value kind");
            string name = Encoding.UTF8.GetString(key);
            if (!include(name)) return;
            Value old;
            string text = kind == 1 ? Encoding.UTF8.GetString(data) : null;
            if (values.TryGetValue(name, out old) && sequence == old.Sequence && text != old.Text)
                throw new InvalidDataException("Conflicting profile sequence");
            if (!values.TryGetValue(name, out old) || sequence > old.Sequence)
                values[name] = new Value { Sequence = sequence, Text = text };
        }
        static Dictionary<string, Value> CurrentValues(string stateDir, Func<string, bool> include)
        {
            bool open;
            return CurrentValues(stateDir, include, false, out open);
        }

        // Vortex open (#7484 measured it): Vortex's database is LevelDB, and
        // the build current Vortex loads (Nexus-Mods/duckdb-level-pivot, on
        // vcpkg's google/leveldb) opens every file it writes with no sharing
        // at all: util/env_windows.cc, NewWritableFile and NewAppendableFile,
        // share_mode = 0 // Exclusive access. Those are the MANIFEST and the
        // current .log, so while Vortex runs no other program can open them,
        // whatever sharing it asks for. The tables it only reads it opens
        // with FILE_SHARE_READ, so they stay readable.
        //
        // LevelDB writes the last session's log into a table every time it
        // opens (db/db_impl.cc, RecoverLogFile: reuse_logs is off), so the
        // tables hold all of Vortex's state as it was when Vortex opened, and
        // later writes too once they pass 4 MB. Only what Vortex changed since
        // it opened is out of reach, and it reaches the tables the next time
        // Vortex opens.
        //
        // With asOpened, a held MANIFEST reads that: every table and every
        // log that opens, newest sequence first as always. A file that is
        // held is one LevelDB is writing right now (the current log, or a
        // table a compaction is building), whose rows are still in the files
        // it was made from, so it is left out. A file that went away between
        // the listing and the read is not left out: it throws, because a
        // compaction moved its rows into a table the listing may not have
        // had, and the next read takes a new listing. open says the answer
        // is the one Vortex had when it opened.
        static Dictionary<string, Value> CurrentValues(string stateDir, Func<string, bool> include, bool asOpened, out bool open)
        {
            open = false;
            if (!File.Exists(Path.Combine(stateDir, "CURRENT"))) return new Dictionary<string, Value>(StringComparer.Ordinal);
            string current = Encoding.ASCII.GetString(Read(Path.Combine(stateDir, "CURRENT")));
            if (!current.EndsWith("\n", StringComparison.Ordinal)) throw new InvalidDataException("Incomplete current manifest pointer");
            string manifest = current.Trim();
            if (!System.Text.RegularExpressions.Regex.IsMatch(manifest, "^MANIFEST-[0-9]+$")) throw new InvalidDataException("Invalid manifest name");
            byte[] manifestFile = asOpened ? ReadUnlessHeld(Path.Combine(stateDir, manifest)) : Read(Path.Combine(stateDir, manifest));
            var values = new Dictionary<string, Value>(StringComparer.Ordinal);
            if (manifestFile == null) {
                open = true;
                var tables = new List<string>(Directory.GetFiles(stateDir, "*.ldb"));
                tables.AddRange(Directory.GetFiles(stateDir, "*.sst"));
                foreach (string path in tables) {
                    byte[] table = ReadUnlessHeld(path);
                    if (table != null) Table(values, table, include);
                }
                foreach (string path in Directory.GetFiles(stateDir, "*.log")) {
                    ulong number;
                    if (!ulong.TryParse(Path.GetFileNameWithoutExtension(path), out number)) continue;
                    byte[] written = ReadUnlessHeld(path);
                    if (written != null) Log(values, written, include);
                }
                return values;
            }
            var files = new HashSet<ulong>(); ulong log = 0, previousLog = 0;
            bool hasLog = false, hasNextFile = false, hasSequence = false;
            foreach (byte[] record in Records(manifestFile)) {
                int at = 0;
                while (at < record.Length) {
                    ulong tag = Var(record, ref at);
                    if (tag == 1) Bytes(record, ref at);
                    else if (tag == 2) { log = Var(record, ref at); hasLog = true; }
                    else if (tag == 3) { Var(record, ref at); hasNextFile = true; }
                    else if (tag == 4) { Var(record, ref at); hasSequence = true; }
                    else if (tag == 5) { Var(record, ref at); Bytes(record, ref at); }
                    else if (tag == 6) { Var(record, ref at); files.Remove(Var(record, ref at)); }
                    else if (tag == 7) { Var(record, ref at); files.Add(Var(record, ref at)); Var(record, ref at); Bytes(record, ref at); Bytes(record, ref at); }
                    else if (tag == 9) previousLog = Var(record, ref at);
                    else throw new InvalidDataException("Unknown manifest field");
                }
            }
            if (!hasLog || !hasNextFile || !hasSequence) throw new InvalidDataException("Incomplete manifest metadata");
            foreach (ulong number in files) {
                string path = Path.Combine(stateDir, number.ToString("D6") + ".ldb");
                if (!File.Exists(path)) path = Path.Combine(stateDir, number.ToString("D6") + ".sst");
                Table(values, Read(path), include);
            }
            foreach (string path in Directory.GetFiles(stateDir, "*.log")) {
                ulong number;
                if (!ulong.TryParse(Path.GetFileNameWithoutExtension(path), out number) || (number < log && number != previousLog)) continue;
                Log(values, Read(path), include);
            }
            return values;
        }
        static void Table(Dictionary<string, Value> values, byte[] file, Func<string, bool> include) {
            if (file.Length < 48 || BitConverter.ToUInt64(file, file.Length - 8) != 0xdb4775248b80fb57UL) throw new InvalidDataException("Invalid table footer");
            int at = file.Length - 48; Var(file, ref at); Var(file, ref at);
            ulong offset = Var(file, ref at), size = Var(file, ref at);
            foreach (Entry index in Entries(Block(file, offset, size))) {
                at = 0; offset = Var(index.Data, ref at); size = Var(index.Data, ref at);
                foreach (Entry row in Entries(Block(file, offset, size))) {
                    if (row.Key.Length < 8) throw new InvalidDataException("Invalid internal key");
                    ulong tag = BitConverter.ToUInt64(row.Key, row.Key.Length - 8); at = 0;
                    Keep(values, Slice(row.Key, ref at, row.Key.Length - 8), row.Data, tag >> 8, (int)(tag & 255), include);
                }
            }
        }
        static void Log(Dictionary<string, Value> values, byte[] file, Func<string, bool> include) {
            foreach (byte[] batch in Records(file)) {
                if (batch.Length < 12) throw new InvalidDataException("Invalid write batch");
                ulong sequence = BitConverter.ToUInt64(batch, 0); uint count = BitConverter.ToUInt32(batch, 8); int at = 12;
                for (uint i = 0; i < count; i++) {
                    if (at >= batch.Length) throw new InvalidDataException("Truncated write batch");
                    int kind = batch[at++]; byte[] key = Bytes(batch, ref at);
                    byte[] data = kind == 1 ? Bytes(batch, ref at) : new byte[0];
                    if (kind != 0 && kind != 1) throw new InvalidDataException("Unknown write kind");
                    Keep(values, key, data, checked(sequence + i), kind, include);
                }
                if (at != batch.Length) throw new InvalidDataException("Write batch trailing bytes");
            }
        }
        // The file's bytes, or null when another program holds it open with no
        // sharing. Windows refuses that open with its sharing or lock
        // violation (32, 33). .NET on Linux and macOS keeps FileShare with a
        // lock (flock) and refuses it with EWOULDBLOCK (11 on Linux, 35 on
        // macOS), which is how the harnesses hold a file the way Vortex does.
        // Every other failure throws as Read does.
        static byte[] ReadUnlessHeld(string path) {
            try { return Read(path); }
            catch (IOException ex) {
                if (ex is FileNotFoundException || ex is DirectoryNotFoundException) throw;
                bool windows = Environment.OSVersion.Platform == PlatformID.Win32NT;
                int code = ex.HResult & 0xFFFF;
                if (windows ? code == 32 || code == 33 : ex.HResult == 11 || ex.HResult == 35) return null;
                throw;
            }
        }
        public sealed class DuplicateProfileException : InvalidOperationException
        {
            public DuplicateProfileException() : base("More than one Vortex profile has this name") { }
        }

        /// <summary>
        /// The folder of the Skyrim Special Edition profile with this name,
        /// whether or not Vortex has written its plugins.txt yet, or null when
        /// there is none. Two with the name throw DuplicateProfileException.
        /// The launcher's bake says each of those in its own words (#4613);
        /// Find is this and the plugins.txt in it.
        /// </summary>
        public static string Named(string stateDir, string profilesRoot, string name)
        {
            var values = CurrentValues(stateDir, delegate(string key) {
                return key.StartsWith("persistent###profiles###", StringComparison.Ordinal) &&
                    (key.EndsWith("###name", StringComparison.Ordinal) || key.EndsWith("###gameId", StringComparison.Ordinal));
            });
            string found = null;
            foreach (var pair in values) {
                if (!pair.Key.EndsWith("###name", StringComparison.Ordinal) || pair.Value.Text == null) continue;
                // These two metadata values are JSON strings. Decode through the
                // framework serializer rather than treating an escaped name as raw text.
                if (JsonString(pair.Value.Text) != name) continue;
                string prefix = pair.Key.Substring(0, pair.Key.Length - 7); Value game;
                if (!values.TryGetValue(prefix + "###gameId", out game) || game.Text == null || JsonString(game.Text) != "skyrimse") continue;
                string id = prefix.Substring("persistent###profiles###".Length);
                if (!System.Text.RegularExpressions.Regex.IsMatch(id, "^[A-Za-z0-9_-]+$")) continue;
                string dir = Path.Combine(profilesRoot, id);
                if (found != null) throw new DuplicateProfileException();
                found = dir;
            }
            return found;
        }

        public static string Find(string stateDir, string profilesRoot, string name)
        {
            string found = Named(stateDir, profilesRoot, name);
            return found != null && File.Exists(Path.Combine(found, "plugins.txt")) ? found : null;
        }

        /// <summary>
        /// The launcher's answer for a profile name, from either shape of
        /// Vortex's state: Named when state.v2 has its CURRENT file, and
        /// otherwise the older state, read as text for profileId and
        /// profileName pairs. The older state refuses two profiles with the
        /// name as Named does (#4613); it used to take whichever it met first.
        /// The folder comes back whether or not it has a plugins.txt yet.
        /// </summary>
        public static string Profile(string stateDir, string profilesRoot, string name)
        {
            if (File.Exists(Path.Combine(stateDir, "CURRENT")))
                return Named(stateDir, profilesRoot, name);
            var ids = new HashSet<string>(StringComparer.Ordinal);
            if (Directory.Exists(stateDir))
            {
                var pairRe = new System.Text.RegularExpressions.Regex(
                    "\"profileId\"\\s*:\\s*\"([^\"]+)\"\\s*,\\s*\"profileName\"\\s*:\\s*\"" +
                    System.Text.RegularExpressions.Regex.Escape(name) + "\"");
                var pairRe2 = new System.Text.RegularExpressions.Regex(
                    "\"profileName\"\\s*:\\s*\"" + System.Text.RegularExpressions.Regex.Escape(name) +
                    "\"\\s*,\\s*\"profileId\"\\s*:\\s*\"([^\"]+)\"");
                foreach (string f in Directory.GetFiles(stateDir))
                {
                    string txt = Latin1(f);
                    foreach (System.Text.RegularExpressions.Match m in pairRe.Matches(txt)) ids.Add(m.Groups[1].Value);
                    foreach (System.Text.RegularExpressions.Match m in pairRe2.Matches(txt)) ids.Add(m.Groups[1].Value);
                }
            }
            if (ids.Count > 1) throw new DuplicateProfileException();
            foreach (string id in ids)
            {
                string p = Path.Combine(profilesRoot, id);
                if (Directory.Exists(p)) return p;
            }
            return null;
        }

        /// <summary>
        /// A state file as text, one character per byte. Same as
        /// Get-VortexStateText in scripts\mods\LoadOrder.ps1.
        /// </summary>
        static string Latin1(string path)
        {
            byte[] raw = File.ReadAllBytes(path);
            var sb = new StringBuilder(raw.Length);
            foreach (byte b in raw) sb.Append((char)b);
            return sb.ToString();
        }
        const string Mods = "persistent###mods###skyrimse###";
        const string Revisions = "persistent###collections###revisions###";
        static string Text(Dictionary<string, Value> values, string key) {
            Value value;
            return values.TryGetValue(key, out value) ? value.Text : null;
        }
        static int Positive(string json) {
            int value;
            return json != null && System.Text.RegularExpressions.Regex.IsMatch(json.Trim(' ', '\t', '\r', '\n'), "\\A[1-9][0-9]{0,9}\\z") &&
                int.TryParse(json.Trim(' ', '\t', '\r', '\n'), out value) ? value : 0;
        }
        static string StringValue(string json) { return json == null ? null : JsonString(json); }
        static bool CollectionKey(string key) {
            bool mod = key.StartsWith(Mods, StringComparison.Ordinal);
            if (!mod && !key.StartsWith(Revisions, StringComparison.Ordinal)) return false;
            int start = mod ? Mods.Length : Revisions.Length;
            int end = key.IndexOf("###", start, StringComparison.Ordinal);
            if (end <= start || key.Substring(start, end - start).IndexOf('#') >= 0) return false;
            string field = key.Substring(end + 3);
            return mod ? field == "attributes###collectionSlug" || field == "attributes###revisionNumber" ||
                field == "attributes###newestFileId" || field == "attributes###newestVersion" :
                field == "info###collection###slug" || field == "info###revisionNumber";
        }
        // A revision Vortex stores either as a bare number or as a JSON string.
        static int Revision(string json) {
            int number = Positive(json);
            return number > 0 ? number : Positive(StringValue(json));
        }
        // One installed mod tied to a slug: Prefix is its attributes###, and
        // Revision is the cached revision's info### it links to when the mod
        // was authored here, or null when it was subscribed to.
        sealed class Tie { public string Mod, Prefix, Revision; }
        // The installed revision, the newest one and the mod ids all read
        // through this one tie, so the folder Check-CollectionRules opens is
        // the mod whose revision is reported (#1902).
        static List<Tie> Ties(Dictionary<string, Value> values, string slug) {
            var ties = new List<Tie>();
            foreach (var pair in values) {
                if (!pair.Key.StartsWith(Mods, StringComparison.Ordinal) ||
                    !pair.Key.EndsWith("###collectionSlug", StringComparison.Ordinal) || pair.Value.Text == null) continue;
                if (StringValue(pair.Value.Text) != slug) continue;
                string prefix = pair.Key.Substring(0, pair.Key.Length - "collectionSlug".Length);
                ties.Add(new Tie { Mod = ModId(prefix), Prefix = prefix });
            }
            if (ties.Count > 0) return ties;
            // Locally authored collections lack subscriber attributes. Only their
            // explicit cache link counts, never an ordinary mod or cached download.
            foreach (var pair in values) {
                if (!pair.Key.StartsWith(Mods + "vortex_collection_", StringComparison.Ordinal) ||
                    !pair.Key.EndsWith("###newestFileId", StringComparison.Ordinal) || pair.Value.Text == null) continue;
                string prefix = pair.Key.Substring(0, pair.Key.Length - "newestFileId".Length);
                if (Text(values, prefix + "collectionSlug") != null) continue;
                int id = Positive(pair.Value.Text);
                if (id <= 0) continue;
                string revision = Revisions + id.ToString(System.Globalization.CultureInfo.InvariantCulture) + "###info###";
                if (StringValue(Text(values, revision + "collection###slug")) != slug) continue;
                ties.Add(new Tie { Mod = ModId(prefix), Prefix = prefix, Revision = revision });
            }
            return ties;
        }
        static string ModId(string prefix) {
            return prefix.Substring(Mods.Length, prefix.Length - Mods.Length - "###attributes###".Length);
        }
        static int Installed(Dictionary<string, Value> values, string slug) {
            int best = 0;
            foreach (Tie tie in Ties(values, slug)) {
                if (tie.Revision == null) {
                    best = Math.Max(best, Positive(Text(values, tie.Prefix + "revisionNumber")));
                    continue;
                }
                string cachedNumber = Text(values, tie.Revision + "revisionNumber");
                int number = Positive(cachedNumber);
                if (number <= 0 && cachedNumber == null) number = Revision(Text(values, tie.Prefix + "newestVersion"));
                best = Math.Max(best, number);
            }
            return best;
        }
        // Vortex's setting for where it keeps downloads (settings.downloads.path),
        // as Vortex wrote it, placeholders and all; null when it was never
        // changed, which means Vortex's own default. ModlistFetch.VortexDownloads
        // works the folder out from it (#6244).
        public static string DownloadsSetting(string stateDir)
        {
            const string key = "settings###downloads###path";
            return StringValue(Text(CurrentValues(stateDir, delegate(string k) { return k == key; }), key));
        }
        public static int CollectionRevision(string stateDir, string slug)
        {
            if (string.IsNullOrEmpty(slug)) return 0;
            return Installed(CurrentValues(stateDir, CollectionKey), slug);
        }
        // The same revision for the launcher, which also reads it while Vortex
        // is open: then it is the revision Vortex had when it opened, and
        // open says so (see CurrentValues). The publishing scripts keep the
        // overload above, which stops when Vortex holds the database.
        public static int CollectionRevision(string stateDir, string slug, out bool open)
        {
            open = false;
            if (string.IsNullOrEmpty(slug)) return 0;
            return Installed(CurrentValues(stateDir, CollectionKey, true, out open), slug);
        }
        // The newest revision Vortex knows of for a slug: the newestVersion it
        // records against the tied mod, any cached revision of the slug, and
        // the installed revision as the floor. Read from current state, so
        // compaction cannot hide it and a superseded or deleted value does
        // not count (#1902). Another mod's newestVersion is its own version,
        // never this collection's revision.
        public static int CollectionNewest(string stateDir, string slug)
        {
            if (string.IsNullOrEmpty(slug)) return 0;
            var values = CurrentValues(stateDir, CollectionKey);
            int best = Installed(values, slug);
            foreach (Tie tie in Ties(values, slug))
                best = Math.Max(best, Revision(Text(values, tie.Prefix + "newestVersion")));
            foreach (var pair in values) {
                if (!pair.Key.StartsWith(Revisions, StringComparison.Ordinal) ||
                    !pair.Key.EndsWith("###info###collection###slug", StringComparison.Ordinal) || pair.Value.Text == null) continue;
                if (StringValue(pair.Value.Text) != slug) continue;
                string prefix = pair.Key.Substring(0, pair.Key.Length - "collection###slug".Length);
                best = Math.Max(best, Positive(Text(values, prefix + "revisionNumber")));
            }
            return best;
        }
        // The installed collection's mod ids, which name its staging folder
        // now that the folder is not named for the slug. Empty when no mod is
        // tied to it (#1902).
        public static string[] CollectionModIds(string stateDir, string slug)
        {
            var ids = new List<string>();
            if (string.IsNullOrEmpty(slug)) return ids.ToArray();
            foreach (Tie tie in Ties(CurrentValues(stateDir, CollectionKey), slug))
                if (!ids.Contains(tie.Mod)) ids.Add(tie.Mod);
            ids.Sort(StringComparer.Ordinal);
            return ids.ToArray();
        }
        // VORTEX'S NEXUS SIGN-IN (#8936). Vortex installs, updates and
        // resumes a collection only for a signed-in account, and it decides
        // that from two things it keeps in this database:
        //
        //   confidential###account###nexus###OAuthCredentials (or ###APIKey):
        //     the sign-in itself. Vortex's isLoggedIn is only these. With
        //     neither, a Nexus link makes Vortex ask to log in first.
        //   persistent###nexus###userInfo: the account Nexus said the sign-in
        //     belongs to. Resuming a collection checks only this, and with
        //     none says "You have to be logged in with Nexus Mods to install
        //     collections" and stops (collections/index.ts, resume-collection).
        //
        // Vortex up to 2.6.3 cleared userInfo whenever it could not check the
        // sign-in with Nexus as it started, so a Vortex started while
        // api.nexusmods.com could not be reached kept the sign-in, lost the
        // account, showed no account and no Log in button, and refused every
        // collection (nexus_integration/util.ts, updateToken). Vortex 2.7.0
        // (Nexus-Mods/Vortex #24142) keeps the account then. A tester on
        // 13 Dec met that dialog straight after Vortex's ENOTFOUND for
        // api.nexusmods.com.
        //
        // Only whether a sign-in is there is used: no token or key leaves this
        // method, and none is written anywhere.
        public enum NexusSignIn { Unknown, SignedOut, NoAccount, SignedIn }
        const string NexusCredentials = "confidential###account###nexus###";
        const string NexusAccount = "persistent###nexus###userInfo###";
        const string VortexVersion = "app###appVersion";
        static bool SignInKey(string key) {
            return key == NexusCredentials + "APIKey" ||
                key == NexusCredentials + "OAuthCredentials" ||
                key.StartsWith(NexusCredentials + "OAuthCredentials###", StringComparison.Ordinal) ||
                key == NexusAccount + "userId" || key == VortexVersion;
        }
        // A value Vortex counts as there: written, and not null or "".
        static bool Truthy(string json) {
            if (json == null) return false;
            string t = json.Trim(' ', '\t', '\r', '\n');
            return t.Length > 0 && t != "null" && t != "\"\"" && t != "false" && t != "0";
        }
        /// <summary>
        /// Whether Vortex is signed in to Nexus Mods (see above), and the
        /// Vortex version that last wrote its state ("" when it never said).
        /// Unknown when there is no state.v2 to read. open says Vortex was
        /// running, so this is how it was when Vortex opened (CurrentValues).
        /// </summary>
        public static NexusSignIn Nexus(string stateDir, out bool open, out string version)
        {
            open = false; version = "";
            if (!File.Exists(Path.Combine(stateDir, "CURRENT"))) return NexusSignIn.Unknown;
            var values = CurrentValues(stateDir, SignInKey, true, out open);
            string v = Text(values, VortexVersion);
            if (OneJsonString(v)) version = JsonString(v);
            bool signedIn = false;
            foreach (var pair in values)
                if (pair.Key.StartsWith(NexusCredentials, StringComparison.Ordinal) && Truthy(pair.Value.Text)) signedIn = true;
            if (!signedIn) return NexusSignIn.SignedOut;
            string id = Text(values, NexusAccount + "userId");
            return Positive(id) > 0 || (OneJsonString(id) && Positive(JsonString(id)) > 0) ? NexusSignIn.SignedIn : NexusSignIn.NoAccount;
        }
        /// <summary>
        /// True for a Vortex version before 2.7.0, which loses the account
        /// whenever it starts without reaching Nexus Mods (see above). False
        /// when the version is not a plain one this can read.
        /// </summary>
        public static bool DropsAccountOffline(string version)
        {
            if (string.IsNullOrEmpty(version)) return false;
            var m = System.Text.RegularExpressions.Regex.Match(version, "\\A([0-9]{1,4})\\.([0-9]{1,4})\\.");
            if (!m.Success) return false;
            int major = int.Parse(m.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture);
            int minor = int.Parse(m.Groups[2].Value, System.Globalization.CultureInfo.InvariantCulture);
            return major < 2 || (major == 2 && minor < 7);
        }
        // Whether json is one JSON string token, every escape in it whole, of
        // a length JsonString takes. False for null.
        static bool OneJsonString(string json) {
            if (json == null) return false;
            json = json.Trim(' ', '\t', '\r', '\n');
            return json.Length <= 4096 && System.Text.RegularExpressions.Regex.IsMatch(json,
                "\\A\"(?:[^\"\\\\\\x00-\\x1f]|\\\\(?:[\"\\\\/bfnrt]|u[0-9a-fA-F]{4}))*\"\\z");
        }
        static string JsonString(string json) {
            if (!OneJsonString(json))
                throw new InvalidDataException("Profile metadata is not one JSON string");
            json = json.Trim(' ', '\t', '\r', '\n');
            // The pattern above has made sure it is one string token and every
            // escape in it is whole, so the escapes are read here by hand.
            // Not a JSON library: scripts\mods\LoadOrder.ps1 compiles this file
            // with Add-Type in Windows PowerShell 5.1 too, which has none.
            var text = new StringBuilder(json.Length);
            for (int i = 1; i < json.Length - 1; i++) {
                char c = json[i];
                if (c != '\\') { text.Append(c); continue; }
                char e = json[++i];
                switch (e) {
                    case 'b': text.Append('\b'); break;
                    case 'f': text.Append('\f'); break;
                    case 'n': text.Append('\n'); break;
                    case 'r': text.Append('\r'); break;
                    case 't': text.Append('\t'); break;
                    case 'u':
                        text.Append((char)Convert.ToInt32(json.Substring(i + 1, 4), 16));
                        i += 4;
                        break;
                    default: text.Append(e); break; // \" \\ \/
                }
            }
            return text.ToString();
        }
    }
}
