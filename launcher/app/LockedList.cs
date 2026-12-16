using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;

namespace Thornswood
{
    /// <summary>
    /// The list of the locked files (#4571): the animation, body and outfit
    /// files the signed game-files.json names under "locked", which only
    /// thornswood.net sends (LockedFiles.cs fetches them). A sync keeps the
    /// list of the release it wrote (Updater.WriteSync), and counts its paths
    /// among the release's own files. Apart from LockedFiles, so whatever
    /// builds Sync.cs without the sign-in (scripts\release\ShipRoot) builds
    /// this too.
    ///
    /// Profile\locked-files.txt: "release &lt;sha256&gt; &lt;id&gt;", then a
    /// line a file, "&lt;size&gt; &lt;sha256&gt; &lt;path&gt;".
    /// </summary>
    static class LockedList
    {
        internal sealed class Entry
        {
            public string Rel;
            public long Bytes;
            public string Sha;
        }

        static string ListFile { get { return Path.Combine(Paths.ProfileDir, "locked-files.txt"); } }

        /// <summary>
        /// A path from a signed list as one under the game folder, with
        /// backslashes, or null when it would leave the folder.
        /// </summary>
        internal static string RelOf(string path)
        {
            if (string.IsNullOrEmpty(path)) return null;
            string full;
            try { full = Path.GetFullPath(Path.Combine(Paths.Game, path.Replace('/', '\\'))); }
            catch (Exception ex) { Swallow.Note("LockedList.RelOf, " + path, ex); return null; }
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
            OwnGame.WriteRecord(ListFile, lines);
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
            catch (Exception ex) { Swallow.Note("LockedList.Listed", ex); }
            return list;
        }
    }
}
