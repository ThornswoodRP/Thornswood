using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Security.Cryptography;
using System.Text;

namespace Thornswood
{
    // Mods can also hold someone's own mods, settings and saves. The list
    // arrives before the first archive on a new install. Updates keep the
    // active list until the old deployment record is set aside (#11035).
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
                Names.Equals(p[0], Receipt.Name) || Names.Equals(p[0], ModlistSetup.ModlistName) || Names.Equals(p[0], OwnGame.ModsRecordName) ||
                Names.Equals(p[0], ModlistSetup.LastRecordName) || Names.Equals(p[0], OwnGame.ModsRecordName + ".part"))
                return false;
            if (Names.Equals(f.To, "ModOrganizer.ini")) return f.Kind == "RemappedInlineFile";
            if (Names.Equals(f.To, "portable.txt")) return f.Kind == "InlineFile";
            return f.Kind == "FromArchive" && m.Archive(f.ArchiveHash)?.Kind == "http" && Names.Equals(f.To, f.InArchive);
        }

        internal static bool Valid(CollectionModlist m) =>
            m.Name == "Thornswood" && Version.TryParse(m.Version, out var version) && version.Major >= 1 &&
            m.Files.All(f => InstallFile(f, m)) && m.Files.Any(f => f.Kind == "InlineFile" &&
                Names.Equals(f.To, @"profiles\" + ModlistSetup.Profile + @"\modlist.txt"));

        static (long Size, ulong Hash) Expected(CollectionModlist m, ModlistFile f, string mods)
        {
            if (f.Kind != "RemappedInlineFile") return (f.Size, f.Hash);
            string remapped = ModlistInstall.Remap(Encoding.UTF8.GetString(m.Data(f.DataId)),
                Paths.SteamCopy, mods, Path.Combine(mods, "downloads"));
            byte[] bytes = Encoding.UTF8.GetBytes(remapped);
            return (bytes.LongLength, XxHash64.OfBytes(bytes));
        }

        // A list describes a release, not which files reached disk. Keep one
        // entry per name actually put there, including across a stopped update.
        // Protect it for this Windows user and install. A list dropped into
        // Mods or a cache hit cannot add entries. The remover still verifies
        // each file by its open handle before unlinking it.
        internal sealed class Receipt : IDisposable
        {
            internal const string Name = "thornswood-install.dat";
            readonly string file;
            readonly byte[] scope;
            internal readonly Dictionary<string, (long Size, ulong Hash)> Files = new(Names);
            internal string List, LastRecord;
            byte[] stored;
            bool changed;

            internal Receipt(string mods)
            {
                file = Path.Combine(mods, Name);
                scope = Encoding.UTF8.GetBytes("Thornswood install 1\n" + Path.GetFullPath(mods).ToUpperInvariant());
                FileAttributes attributes;
                try { attributes = File.GetAttributes(file); }
                catch (FileNotFoundException)
                {
                    // A first install or a deployment from before receipts has no record yet.
                    return;
                }
                if ((attributes & (FileAttributes.ReparsePoint | FileAttributes.Directory)) != 0)
                    throw new InvalidDataException("The mod install receipt is a link.");
                stored = File.ReadAllBytes(file);
                using var bytes = new MemoryStream(ProtectedData.Unprotect(stored, scope, DataProtectionScope.CurrentUser));
                using var zip = new DeflateStream(bytes, CompressionMode.Decompress);
                using var reader = new BinaryReader(zip);
                List = reader.ReadString();
                LastRecord = reader.ReadString();
                int count = reader.ReadInt32();
                for (int i = 0; i < count; i++)
                {
                    string rel = reader.ReadString();
                    if (CollectionModlist.InsidePath(rel) != rel) throw new InvalidDataException("Invalid mod install path.");
                    Files.Add(rel, (reader.ReadInt64(), reader.ReadUInt64()));
                }
            }

            string previous;
            internal void Begin(string mods, string list, string digest, bool restoring)
            {
                if (list == null)
                {
                    // Without the installed list no previous ownership
                    // carries over, even when installing the same release.
                    Files.Clear();
                    List = null;
                    LastRecord = "";
                    Published(digest);
                    Save();
                    return;
                }
                if ((File.GetAttributes(list) & FileAttributes.ReparsePoint) != 0)
                    throw new InvalidDataException("The installed modlist is a link.");
                using var input = File.OpenRead(list);
                string old = VeloRecord.Sha256(input);
                string active = Path.Combine(mods, OwnGame.ModsRecordName);
                if (List != null && List != old && digest != old)
                    throw new InvalidDataException("The installed modlist does not match its receipt.");
                // Only an intact deployment can carry forward an older
                // launcher's mod files. Its downloads have no such proof.
                if (restoring || (File.Exists(active) && (old != digest || List != old)))
                {
                    var prior = CollectionModlist.Read(list);
                    if (!Valid(prior) || (File.GetAttributes(active) & FileAttributes.ReparsePoint) != 0 ||
                        !File.ReadLines(active).SequenceEqual(ModlistSetup.Deployment(prior, old)))
                        throw new InvalidDataException("The installed modlist does not match its deployment.");
                    using var record = File.OpenRead(active);
                    previous = VeloRecord.Sha256(record);
                    if (List == null)
                    {
                        foreach (var f in prior.Files) Files.Add(f.To, Expected(prior, f, mods));
                        // Record the migration once, even if the new list
                        // needed no writes. Its cache remains unproven.
                        List = old;
                        LastRecord = "";
                        changed = true;
                    }
                }
                // An interrupted rename can leave the new signed list in
                // place before its receipt. Restore only what was recorded.
                if (List != old) Published(old);
            }

            internal void Published(string digest)
            {
                if (List == digest) return;
                List = digest;
                LastRecord = previous ?? LastRecord ?? "";
                changed = true;
            }

            internal void Wrote(string rel, long size, ulong hash)
            {
                Files[rel] = (size, hash);
                changed = true;
            }

            // Forget a retired name even if someone has already replaced
            // or removed the file. Uninstall cannot claim a later copy.
            internal bool Retire(string rel, string path, byte[] buffer)
            {
                if (!Files.TryGetValue(rel, out var item)) return false;
                bool removed = false, replaced = false;
                using var folders = new Folders();
                try
                {
                    if (folders.Hold(Path.GetDirectoryName(path)))
                    {
                        var attrs = File.GetAttributes(path);
                        if ((attrs & (FileAttributes.ReparsePoint | FileAttributes.Directory)) == 0)
                            removed = OwnGame.DeleteIfMatching(path, s =>
                            {
                                replaced = s.Length != item.Size || XxHash64.OfStream(s, buffer) != item.Hash;
                                return !replaced;
                            });
                    }
                }
                catch (IOException ex) when (ex is FileNotFoundException || ex is DirectoryNotFoundException)
                {
                    // A missing parent also proves the retired file is gone.
                    // A sharing violation must keep the entry for a retry.
                    replaced = true;
                }
                if (!removed && !replaced)
                    throw new ModlistStop("Could not remove " + rel + ". Close anything using it and press Install again.");
                Files.Remove(rel);
                changed = true;
                return removed;
            }

            public void Dispose() => Save();

            void Save()
            {
                if (!changed) return;
                using var bytes = new MemoryStream();
                using (var zip = new DeflateStream(bytes, CompressionLevel.Fastest, true))
                using (var writer = new BinaryWriter(zip))
                {
                    writer.Write(List);
                    writer.Write(LastRecord);
                    writer.Write(Files.Count);
                    foreach (var pair in Files)
                    {
                        writer.Write(pair.Key);
                        writer.Write(pair.Value.Size);
                        writer.Write(pair.Value.Hash);
                    }
                }
                byte[] next = ProtectedData.Protect(bytes.ToArray(), scope, DataProtectionScope.CurrentUser);
                string part = file + "." + Guid.NewGuid().ToString("N") + ".part";
                try
                {
                    using (var output = new FileStream(part, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                    {
                        output.Write(next);
                        output.Flush(true);
                    }
                    if (stored != null && ((File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0 ||
                        !WholeFile.Holds(file, stored)))
                        throw new IOException("The mod install receipt changed during installation.");
                    File.Move(part, file, stored != null);
                    stored = next;
                    changed = false;
                }
                finally { if (File.Exists(part)) File.Delete(part); }
            }

            internal bool Remove() => OwnGame.DeleteIfMatching(file, s => s.Length == stored.Length &&
                SHA256.HashData(s).AsSpan().SequenceEqual(SHA256.HashData(stored)));
        }

        internal sealed class Folders : IDisposable
        {
            readonly Stack<IDisposable> held = new();
            internal bool Hold(string folder, bool readOnly = false, bool create = false)
            {
                var chain = new Stack<DirectoryInfo>();
                for (var dir = new DirectoryInfo(folder); dir.Parent != null; dir = dir.Parent) chain.Push(dir);
                foreach (var dir in chain)
                {
                    if (!dir.Exists && create) dir.Create();
                    if ((File.GetAttributes(dir.FullName) & FileAttributes.ReparsePoint) != 0) return false;
                    if (readOnly) continue;
                    var handle = OwnGame.HoldPlainFolder(dir.FullName);
                    if (handle == null) return false;
                    held.Push(handle);
                }
                return true;
            }
            internal void ReleaseLast() => held.Pop().Dispose();
            public void Dispose() { while (held.Count != 0) ReleaseLast(); }
        }

        static bool Inspect(bool remove)
        {
            using var folders = new Folders();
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
                if (!folders.Hold(mods, readOnly: !remove)) return false;

                string list = Path.Combine(mods, ModlistSetup.ModlistName);
                if (!File.Exists(list) || (File.GetAttributes(list) & FileAttributes.ReparsePoint) != 0) return false;
                using var receipt = new Receipt(mods);
                byte[] digest;
                using (var input = File.OpenRead(list))
                {
                    CollectionModlist m = CollectionModlist.Read(list);
                    if (!Valid(m)) return false;
                    digest = SHA256.HashData(input);
                    // Before the first install or between updates the active
                    // record can be absent. If it exists it must agree with
                    // the list before anything goes, not just at cleanup.
                    string active = Path.Combine(mods, OwnGame.ModsRecordName);
                    string sha = Convert.ToHexString(digest).ToLowerInvariant();
                    if (receipt.List != null && receipt.List != sha) return false;
                    var lines = ModlistSetup.Deployment(m, sha);
                    if (Directory.Exists(active) || (File.Exists(active) &&
                        ((File.GetAttributes(active) & FileAttributes.ReparsePoint) != 0 ||
                         !File.ReadLines(active).SequenceEqual(lines)))) return false;
                    if (!remove || !RemoveFiles(mods, m, lines, receipt)) return true;
                }
                // Leave the list in place for a retry if any file was busy
                // or the uninstall was interrupted. Never blindly delete a
                // replacement that arrived since the read above.
                if (OwnGame.DeleteIfMatching(list, s => SHA256.HashData(s).AsSpan().SequenceEqual(digest)))
                {
                    if (receipt.List != null && !receipt.Remove()) return false;
                    folders.ReleaseLast();
                    DropEmpty(mods);
                }
                return true;
            }
            catch (Exception ex) { Swallow.Note("ModlistUninstall, checking the instance", ex); return false; }
        }

        static bool RemoveFiles(string mods, CollectionModlist m, List<string> lines, Receipt receipt)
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

            if (receipt.List != null)
            {
                foreach (var pair in receipt.Files)
                    Listed(pair.Key, pair.Value.Size, pair.Value.Hash);
            }
            else
            {
                // An older launcher left only its current list.
                foreach (var f in m.Files)
                {
                    if (f.Kind == "RemappedInlineFile" && string.IsNullOrEmpty(Paths.SteamCopy)) Add(f.To, _ => false);
                    else
                    {
                        var expected = Expected(m, f, mods);
                        Listed(f.To, expected.Size, expected.Hash);
                    }
                }
                foreach (var a in m.Archives) Listed(Path.Combine("downloads", a.Name), a.Size, a.Hash);
            }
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

            // Last may be the preceding deployment, if Stop came after
            // the first replacement. Never interpret its lines as paths.
            byte[] record = Encoding.UTF8.GetBytes(string.Join(Environment.NewLine, lines) + Environment.NewLine);
            ulong hash = XxHash64.OfBytes(record);
            foreach (var name in new[] { ModlistSetup.LastRecordName, OwnGame.ModsRecordName + ".part", OwnGame.ModsRecordName })
            {
                string path = Path.Combine(mods, name);
                if (File.Exists(path) && !OwnGame.DeleteIfMatching(path, s =>
                {
                    if (s.Length == record.LongLength && XxHash64.OfStream(s, buffer) == hash) return true;
                    if (name != ModlistSetup.LastRecordName || string.IsNullOrEmpty(receipt.LastRecord)) return false;
                    s.Position = 0;
                    return VeloRecord.Sha256(s) == receipt.LastRecord;
                })) return false;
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
