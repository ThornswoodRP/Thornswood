using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;

namespace Thornswood
{
    // Mods can also hold someone's own mods, settings and saves. The list
    // arrives before even the first archive, whereas the deployment record
    // names only the files that won conflicts and arrives last (#11035).
    static class ModlistUninstall
    {
        static readonly StringComparer Names = StringComparer.OrdinalIgnoreCase;

        public static bool Ours() => Inspect(false);
        public static void Remove() => Inspect(true);

        // The revision builder puts mods under mods\, four files in one
        // profile and the portable MO2 distribution beside them. A directive
        // naming a save, another profile or our own records is never valid.
        static bool InstallFile(ModlistFile f, CollectionModlist m)
        {
            string[] p = f.To.Split('\\');
            if (Names.Equals(p[0], "mods")) return p.Length >= 3;
            if (Names.Equals(p[0], "profiles"))
                return p.Length == 3 && Names.Equals(p[1], ModlistSetup.Profile) && f.Kind == "InlineFile" &&
                       (Names.Equals(p[2], "modlist.txt") || Names.Equals(p[2], "plugins.txt") ||
                        Names.Equals(p[2], "loadorder.txt") || Names.Equals(p[2], "settings.ini"));
            if (Names.Equals(p[0], "downloads") || Names.Equals(p[0], "tools") ||
                Names.Equals(p[0], "overwrite") || Names.Equals(p[0], "saves") ||
                Names.Equals(p[0], ModlistSetup.ModlistName) || Names.Equals(p[0], OwnGame.ModsRecordName) ||
                Names.Equals(p[0], ModlistSetup.LastRecordName) || Names.Equals(p[0], OwnGame.ModsRecordName + ".part"))
                return false;
            if (Names.Equals(f.To, "ModOrganizer.ini")) return f.Kind == "RemappedInlineFile";
            if (Names.Equals(f.To, "portable.txt")) return f.Kind == "InlineFile";
            return f.Kind == "FromArchive" && m.Archive(f.ArchiveHash)?.Kind == "http" && Names.Equals(f.To, f.InArchive);
        }

        static bool Inspect(bool remove)
        {
            var held = new Stack<IDisposable>();
            try
            {
                string mods = Path.GetFullPath(OwnGame.ModsFolder);
                if (!Directory.Exists(mods) || (remove && !OperatingSystem.IsWindows())) return false;
                if (!string.IsNullOrEmpty(Paths.SteamCopy))
                {
                    string steam = Path.TrimEndingDirectorySeparator(Path.GetFullPath(Paths.SteamCopy));
                    if (Names.Equals(mods, steam) ||
                        mods.StartsWith(steam + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) ||
                        steam.StartsWith(mods + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) return false;
                }
                var chain = new Stack<DirectoryInfo>();
                for (var dir = new DirectoryInfo(mods); dir.Parent != null; dir = dir.Parent) chain.Push(dir);
                foreach (var dir in chain)
                {
                    if (!dir.Exists || (dir.Attributes & FileAttributes.ReparsePoint) != 0) return false;
                    if (!remove) continue;
                    var handle = OwnGame.HoldPlainFolder(dir.FullName);
                    if (handle == null) return false;
                    held.Push(handle);
                }

                string list = Path.Combine(mods, ModlistSetup.ModlistName);
                if (!File.Exists(list) || (File.GetAttributes(list) & FileAttributes.ReparsePoint) != 0) return false;
                byte[] digest;
                using (var input = File.OpenRead(list))
                {
                    CollectionModlist m = CollectionModlist.Read(list);
                    if (m.Name != "Thornswood" || !Version.TryParse(m.Version, out var version) || version.Major < 1 ||
                        !m.Files.All(f => InstallFile(f, m)) || !m.Files.Any(f => f.Kind == "InlineFile" &&
                        Names.Equals(f.To, @"profiles\" + ModlistSetup.Profile + @"\modlist.txt"))) return false;
                    digest = SHA256.HashData(input);
                    // Before the first install or between updates the active
                    // record can be absent. If it exists it must agree with
                    // the list before anything goes, not just at cleanup.
                    string active = Path.Combine(mods, OwnGame.ModsRecordName);
                    var lines = ModlistSetup.Deployment(m, Convert.ToHexString(digest).ToLowerInvariant());
                    if (Directory.Exists(active) || (File.Exists(active) &&
                        ((File.GetAttributes(active) & FileAttributes.ReparsePoint) != 0 ||
                         !File.ReadLines(active).SequenceEqual(lines)))) return false;
                    if (!remove || !RemoveFiles(mods, m, lines)) return true;
                }
                // Leave the list in place for a retry if any file was busy
                // or the uninstall was interrupted. Never blindly delete a
                // replacement that arrived since the read above.
                if (OwnGame.DeleteIfMatching(list, s => SHA256.HashData(s).AsSpan().SequenceEqual(digest)))
                {
                    held.Pop().Dispose();
                    DropEmpty(mods);
                }
                return true;
            }
            catch (Exception ex) { Swallow.Note("ModlistUninstall, checking the instance", ex); return false; }
            finally { while (held.Count != 0) held.Pop().Dispose(); }
        }

        static bool RemoveFiles(string mods, CollectionModlist m, List<string> lines)
        {
            var files = new Dictionary<string, Func<Stream, bool>>(Names);
            var folders = new HashSet<string>(Names);
            var buffer = new byte[(1 << 20) + 32];
            void Add(string rel, Func<Stream, bool> matches)
            {
                files.Add(rel, matches);
                for (string parent = Path.GetDirectoryName(rel); !string.IsNullOrEmpty(parent) && folders.Add(parent);
                     parent = Path.GetDirectoryName(parent)) { }
            }
            void Listed(string rel, long size, ulong hash) =>
                Add(rel, s => s.Length == size && XxHash64.OfStream(s, buffer) == hash);

            foreach (var f in m.Files)
            {
                if (f.Kind != "RemappedInlineFile") Listed(f.To, f.Size, f.Hash);
                else if (string.IsNullOrEmpty(Paths.SteamCopy)) Add(f.To, _ => false);
                else
                {
                    string remapped = ModlistInstall.Remap(Encoding.UTF8.GetString(m.Data(f.DataId)),
                        Paths.SteamCopy, mods, Path.Combine(mods, "downloads"));
                    byte[] bytes = Encoding.UTF8.GetBytes(remapped);
                    Listed(f.To, bytes.LongLength, XxHash64.OfBytes(bytes));
                }
            }
            foreach (var a in m.Archives) Listed(Path.Combine("downloads", a.Name), a.Size, a.Hash);
            foreach (var pin in SevenZip.Kept)
                Add(Path.Combine("tools", SevenZip.Folder, pin.Name), s => s.Length == pin.Size &&
                    Names.Equals(Convert.ToHexString(SHA256.HashData(s)), pin.Sha256));

            // Enumerate the actual names, descending only into plain folders
            // the list names. No recursive delete, even for an empty tree.
            bool complete = true;
            void Visit(string dir)
            {
                foreach (var entry in new DirectoryInfo(dir).EnumerateFileSystemInfos())
                {
                    string path = entry.FullName;
                    string rel = Path.GetRelativePath(mods, path);
                    try
                    {
                        if (files.TryGetValue(rel, out var matches))
                        {
                            if (!OwnGame.DeleteIfMatching(path, matches)) complete = false;
                        }
                        else if (folders.Contains(rel))
                        {
                            using (var handle = OwnGame.HoldPlainFolder(path))
                            {
                                if (handle == null) { complete = false; continue; }
                                Visit(path);
                            }
                            DropEmpty(path);
                        }
                    }
                    catch (Exception ex) { complete = false; Swallow.Note("ModlistUninstall, keeping a file", ex); }
                }
            }
            Visit(mods);
            if (!complete) return false;

            // Only records this install could have produced. A changed or
            // earlier revision's record is not authority to delete files.
            byte[] record = Encoding.UTF8.GetBytes(string.Join(Environment.NewLine, lines) + Environment.NewLine);
            ulong hash = XxHash64.OfBytes(record);
            foreach (var name in new[] { ModlistSetup.LastRecordName, OwnGame.ModsRecordName + ".part", OwnGame.ModsRecordName })
            {
                string path = Path.Combine(mods, name);
                if (File.Exists(path) && !OwnGame.DeleteIfMatching(path,
                    s => s.Length == record.LongLength && XxHash64.OfStream(s, buffer) == hash)) return false;
            }
            return true;
        }

        static void DropEmpty(string folder)
        {
            if ((File.GetAttributes(folder) & FileAttributes.ReparsePoint) == 0 &&
                !Directory.EnumerateFileSystemEntries(folder).Any()) Directory.Delete(folder, false);
        }
    }
}
