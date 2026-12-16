using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;

namespace Thornswood
{
    /// <summary>
    /// THE LOCKED FILES (#4571, Patrick, 15 Dec 2026). The animation, body
    /// and outfit files are built once on the machine that ships, and part of
    /// each is Bethesda's or built over it. They go out on Patrick's decision
    /// as owner, only from thornswood.net and only to a launcher the site
    /// would give a join pass to: never on GitHub, so never in the Velopack
    /// package this launcher updates from. The signed game-files.json names
    /// each under "locked" with its size and sha256 (Build-GameFiles.ps1),
    /// a sync records that list here (Updater.WriteSync), and once the person
    /// has signed in with Discord each file is fetched from the site
    /// (Discord.LockedFile, POST /api/play/locked), checked against the
    /// sha256 the signed list gives it, and put into the game folder.
    ///
    /// Play waits for them (ShellPlay): it fetches what is missing, and does
    /// not start the game while any is still missing, because without them
    /// the bodies are the collection's nude ones and the animations miss the
    /// behaviour patches. The sync lists them among the release's own files
    /// (release-files.txt), so the folder counts them as Thornswood's own.
    ///
    /// Profile\locked-files.txt: "release &lt;sha256&gt; &lt;id&gt;", then a
    /// line a file, "&lt;size&gt; &lt;sha256&gt; &lt;path&gt;".
    /// Profile\locked-seen.txt: "&lt;sha256&gt; &lt;identity&gt; &lt;path&gt;"
    /// for each file found or put right, so Play does not read every one
    /// again while nothing has touched it (OwnGame.Identity).
    /// </summary>
    static class LockedFiles
    {
        internal sealed class Entry
        {
            public string Rel;
            public long Bytes;
            public string Sha;
        }

        static readonly object gate = new object();

        /// <summary>One file from the site, as Discord.LockedFile fetches it.</summary>
        internal delegate bool Getter(string sha, string dest, out string why);

        /// <summary>
        /// How a file is fetched, and whether this copy is signed in: the
        /// site and the stored ticket, which launcher\tests\test-4571-locked-files.ps1
        /// stands in for. Nothing else sets them.
        /// </summary>
        internal static Getter Get = Discord.LockedFile;
        internal static Func<bool> SignedIn = () => Discord.Linked;

        static string ListFile { get { return Path.Combine(Paths.ProfileDir, "locked-files.txt"); } }
        static string SeenFile { get { return Path.Combine(Paths.ProfileDir, "locked-seen.txt"); } }
        static string Stage { get { return Path.Combine(Paths.ProfileDir, "Locked"); } }

        /// <summary>
        /// A path from a signed list as one under the game folder, with
        /// backslashes, or null when it would leave the folder.
        /// </summary>
        internal static string RelOf(string path)
        {
            if (string.IsNullOrEmpty(path)) return null;
            string full;
            try { full = Path.GetFullPath(Path.Combine(Paths.Game, path.Replace('/', '\\'))); }
            catch { return null; }
            if (!PathFence.Inside(full, Paths.Game)) return null;
            return full.Substring(Paths.Game.TrimEnd('\\', '/').Length).TrimStart('\\', '/');
        }

        /// <summary>
        /// Keeps the list of the release a sync wrote (Updater.WriteSync), or
        /// an empty one for a release that has none.
        /// </summary>
        internal static void Record(string releaseSha, string releaseId, IEnumerable<VeloRecord.GameFile> files)
        {
            var lines = new List<string>();
            lines.Add("release " + releaseSha + " " + releaseId);
            if (files != null)
            {
                foreach (VeloRecord.GameFile f in files)
                {
                    string rel = f == null ? null : RelOf(f.Path);
                    string sha = f == null ? "" : (f.Sha256 ?? "").ToLowerInvariant();
                    if (rel == null || !Updater.IsSha(sha) || f.Size < 0) continue;
                    lines.Add(f.Size.ToString(CultureInfo.InvariantCulture) + " " + sha + " " + rel);
                }
            }
            lock (gate) OwnGame.WriteRecord(ListFile, lines);
        }

        /// <summary>The paths the kept list names, for the sync's list of the release's own files.</summary>
        internal static IEnumerable<string> Rels(IEnumerable<VeloRecord.GameFile> files)
        {
            if (files == null) yield break;
            foreach (VeloRecord.GameFile f in files)
            {
                string rel = f == null ? null : RelOf(f.Path);
                if (rel != null) yield return rel;
            }
        }

        /// <summary>Every file the kept list names; none when there is no list.</summary>
        public static List<Entry> Listed()
        {
            var list = new List<Entry>();
            try
            {
                if (!File.Exists(ListFile)) return list;
                foreach (string raw in File.ReadAllLines(ListFile))
                {
                    string[] w = raw.Split(new[] { ' ' }, 3);
                    if (w.Length < 3 || w[0] == "release") continue;
                    long bytes;
                    if (!long.TryParse(w[0], NumberStyles.None, CultureInfo.InvariantCulture, out bytes)) continue;
                    string sha = w[1].ToLowerInvariant();
                    string rel = RelOf(w[2]);
                    if (!Updater.IsSha(sha) || rel == null) continue;
                    list.Add(new Entry { Rel = rel, Bytes = bytes, Sha = sha });
                }
            }
            catch (Exception ex) { Swallow.Note("LockedFiles.Listed", ex); }
            return list;
        }

        static Dictionary<string, string> ReadSeen()
        {
            var seen = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            try
            {
                if (!File.Exists(SeenFile)) return seen;
                foreach (string raw in File.ReadAllLines(SeenFile))
                {
                    string[] w = raw.Split(new[] { ' ' }, 3);
                    if (w.Length == 3) seen[w[2]] = w[0] + " " + w[1];
                }
            }
            catch (Exception ex) { Swallow.Note("LockedFiles.ReadSeen", ex); }
            return seen;
        }

        static void WriteSeen(Dictionary<string, string> seen)
        {
            var lines = new List<string>();
            foreach (KeyValuePair<string, string> s in seen) lines.Add(s.Value + " " + s.Key);
            lines.Sort(StringComparer.Ordinal);
            OwnGame.WriteRecord(SeenFile, lines);
        }

        /// <summary>
        /// True when the file in the game folder is the one the list names:
        /// by what was seen last while nothing has touched it, otherwise by
        /// its size and sha256, which then become what was seen.
        /// </summary>
        static bool InPlace(Entry e, Dictionary<string, string> seen, ref bool changed)
        {
            string full = Path.Combine(Paths.Game, e.Rel);
            try
            {
                var fi = new FileInfo(full);
                if (!fi.Exists || fi.Length != e.Bytes) return false;
                string id = OwnGame.Identity(full);
                string had;
                if (id != null && seen.TryGetValue(e.Rel, out had) && had == e.Sha + " " + id) return true;
                if (!string.Equals(ReleaseManifest.Sha256(full), e.Sha, StringComparison.OrdinalIgnoreCase)) return false;
                if (id != null) { seen[e.Rel] = e.Sha + " " + id; changed = true; }
                return true;
            }
            catch (Exception ex) { Swallow.Note("LockedFiles.InPlace", ex); return false; }
        }

        /// <summary>Every listed file that is not in the game folder with the bytes the list names.</summary>
        public static List<Entry> Missing()
        {
            lock (gate)
            {
                var need = new List<Entry>();
                Dictionary<string, string> seen = ReadSeen();
                bool changed = false;
                foreach (Entry e in Listed()) if (!InPlace(e, seen, ref changed)) need.Add(e);
                if (changed) WriteSeen(seen);
                return need;
            }
        }

        /// <summary>
        /// Fetches every listed file that is missing or not the bytes the list
        /// names from thornswood.net, checks each, and puts it into the game
        /// folder. "" when every one is in place, otherwise why not, in words
        /// for the person. The caller holds the game folder (OwnGame.Alone).
        /// </summary>
        public static string Fetch(Action<string> log)
        {
            lock (gate)
            {
                var need = new List<Entry>();
                Dictionary<string, string> seen = ReadSeen();
                bool changed = false;
                foreach (Entry e in Listed()) if (!InPlace(e, seen, ref changed)) need.Add(e);
                if (need.Count == 0)
                {
                    if (changed) WriteSeen(seen);
                    return "";
                }
                // Never into the Steam copy, which stays the person's own
                // (Paths.Collection: no folder of Thornswood's own yet).
                if (Paths.Collection && !Paths.OwnFirst)
                {
                    if (changed) WriteSeen(seen);
                    return "Thornswood's animation, body and outfit files go only into Thornswood's own Skyrim folder, never into the Steam copy, and this computer does not have that folder yet. Press Play again and say yes when it asks to make the folder.";
                }
                if (!SignedIn())
                {
                    if (changed) WriteSeen(seen);
                    return "Thornswood's animation, body and outfit files come from thornswood.net once this copy is signed in with Discord. Sign in, then press Play again.";
                }

                long total = 0;
                foreach (Entry e in need) total += e.Bytes;
                log("Fetching " + need.Count + " of Thornswood's animation, body and outfit files" +
                    " (" + (total / 1048576.0).ToString("0.0", CultureInfo.InvariantCulture) + " MB) from thornswood.net...");
                Directory.CreateDirectory(Stage);
                long got = 0;
                PlayProgress.Bytes("Fetching", 0, total);
                try
                {
                    foreach (Entry e in need)
                    {
                        string part = Path.Combine(Stage, e.Sha + ".part");
                        string why;
                        if (!Get(e.Sha, part, out why))
                        {
                            TryDelete(part);
                            return why;
                        }
                        var fi = new FileInfo(part);
                        if (!fi.Exists || fi.Length != e.Bytes || !string.Equals(ReleaseManifest.Sha256(part), e.Sha, StringComparison.OrdinalIgnoreCase))
                        {
                            TryDelete(part);
                            return "thornswood.net sent " + e.Rel + " with bytes that do not match the checksum this release names, so it was not used. Press Play again; if it keeps happening, tell staff in the Discord.";
                        }
                        string dest = Path.Combine(Paths.Game, e.Rel);
                        Directory.CreateDirectory(Path.GetDirectoryName(dest));
                        if (File.Exists(dest))
                        {
                            // In a game folder made of links, writing over a
                            // linked file would rewrite Vortex's copy (Sync).
                            OwnGame.Unshare(dest);
                            try { if (File.Exists(dest)) File.SetAttributes(dest, FileAttributes.Normal); }
                            catch (Exception ex) { Swallow.Note("LockedFiles.Fetch, attributes", ex); }
                        }
                        File.Copy(part, dest, true);
                        TryDelete(part);
                        string id = OwnGame.Identity(dest);
                        if (id != null) { seen[e.Rel] = e.Sha + " " + id; changed = true; }
                        got += e.Bytes;
                        PlayProgress.Bytes("Fetching", got, total);
                    }
                }
                finally
                {
                    if (changed) WriteSeen(seen);
                }
                log("Every one of them is in place, each checked against its checksum.");
                return "";
            }
        }

        static void TryDelete(string path)
        {
            try { if (File.Exists(path)) File.Delete(path); }
            catch (Exception ex) { Swallow.Note("LockedFiles, delete", ex); }
        }
    }
}
