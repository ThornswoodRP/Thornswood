using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using Microsoft.Win32;

namespace Thornswood
{
    /// <summary>
    /// Puts Thornswood in Windows Settings, under Installed apps.
    ///
    /// It was never there, and the reason had nothing to do with how the
    /// launcher is compiled or how the installer is packaged. Windows lists
    /// whatever is registered under the Uninstall key and nothing here had ever
    /// written one. An MSI would appear in that list because MSI writes this
    /// key; a hand written installer appears for exactly the same reason.
    ///
    /// Written by the launcher rather than by the installer, on purpose:
    ///
    ///   - It fixes every install that already exists, on the next launch,
    ///     instead of only the ones made from here on.
    ///   - The launcher knows its own version, and rewriting the entry each
    ///     time keeps DisplayVersion honest as the launcher updates itself.
    ///     An installer writes the version it shipped with and then goes stale.
    ///   - The dev build is a second install in its own folder, and it gets its
    ///     own entry under its own name rather than fighting over one.
    ///
    /// HKEY_CURRENT_USER, because the launcher does not run as administrator
    /// and should not start. A per user entry is what Windows expects from a
    /// per user install and it shows up in the same list.
    /// </summary>
    public static class Register
    {
        const string Root = @"Software\Microsoft\Windows\CurrentVersion\Uninstall";

        /// <summary>
        /// One key per install folder, so the main build and the dev build do
        /// not overwrite each other's entry and uninstalling one leaves the
        /// other listed. The folder is what makes an install distinct.
        /// </summary>
        static string KeyName()
        {
            string root = "";
            try { root = Paths.Root; }
            catch (Exception ex) { Swallow.Note("Register.KeyName, Paths.Root", ex); }
            return KeyName(root);
        }

        internal static string KeyName(string root)
        {
            if (string.IsNullOrEmpty(root)) return "Thornswood";

            // A short stable hash of the folder, the same shape MutexName uses.
            uint h = 2166136261;
            foreach (char c in root.TrimEnd('\\').ToLowerInvariant())
            {
                h ^= c;
                h *= 16777619;
            }
            return "Thornswood-" + h.ToString("x8");
        }

        static string Exe()
        {
            // The exe's own path; Assembly.Location is empty in a native build.
            return Environment.ProcessPath ?? "";
        }

        static string Version()
        {
            try
            {
                Version v = Assembly.GetExecutingAssembly().GetName().Version;
                if (v != null) return v.ToString();
            }
            catch (Exception ex) { Swallow.Note("Register.Version", ex); }
            return "";
        }

        /// <summary>
        /// Writes the entry, or brings it up to date, and first takes out any
        /// Thornswood entry whose folder is gone (Prune). Never throws: being
        /// absent from a list is not worth stopping a launch over.
        /// </summary>
        public static void Ensure(Config cfg)
        {
            try
            {
                string exe = Exe();
                Ensure(Registry.CurrentUser, Root, cfg, Paths.Root, exe, Path.GetTempPath());
            }
            catch (Exception ex) { Swallow.Note("Register.Ensure", ex); }
            HideVelopackEntry();
        }

        /// <summary>
        /// Ensure's work under <paramref name="under"/> in <paramref
        /// name="hive"/>, apart from it so a test can point it at a scratch
        /// key (#9103). The key it wrote, or null when it wrote none.
        ///
        /// Until #9103 every launch wrote an entry for the folder it ran from,
        /// a test's or a proof's folder under temp included, and only the
        /// launcher's own uninstall (Forget) took one out. So an entry outlived
        /// its folder, and Installed apps listed Thornswood installs that were
        /// no longer there (two dead "Thornswood Dev" entries on one PC, 13
        /// Dec). Now a root under <paramref name="temp"/> writes none
        /// (Throwaway), and every launch takes out the entries whose folder is
        /// gone, this root's own excepted.
        /// </summary>
        public static string Ensure(RegistryKey hive, string under, Config cfg, string root, string exe, string temp)
        {
            string mine = KeyName(root);
            try { Prune(hive, under, mine, FolderMayExist); }
            catch (Exception ex) { Swallow.Note("Register.Ensure, taking out entries whose folder is gone", ex); }

            if (Throwaway(root, temp)) return null;
            if (string.IsNullOrEmpty(exe) || !File.Exists(exe)) return null;

            string name = (cfg != null) ? cfg.BuildName : "Thornswood";

            using (RegistryKey k = hive.CreateSubKey(under + "\\" + mine))
            {
                if (k == null) return null;

                k.SetValue("DisplayName", name);
                k.SetValue("DisplayVersion", Version());
                k.SetValue("Publisher", "Thornswood");
                k.SetValue("InstallLocation", root);
                k.SetValue("DisplayIcon", exe);

                // The button in Settings opens the launcher on the page that
                // does it, rather than doing it behind the person's back.
                // Thornswood's uninstall asks two questions that matter,
                // whether to keep the game files and whether to keep the
                // characters, and it puts the Windows Skyrim folders back
                // before it deletes anything. None of that survives being
                // reduced to one button in a list.
                k.SetValue("UninstallString",
                           "\"" + exe + "\" -root \"" + root.TrimEnd('\\') + "\" -uninstall");

                // Nothing here answers a Modify or a Repair from Windows, so
                // it says so rather than offering buttons that do nothing.
                // Repair lives in the launcher, where it can close the game
                // first and report what it put back.
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);

                if (cfg != null && !string.IsNullOrEmpty(cfg.SiteUrl))
                    k.SetValue("URLInfoAbout", cfg.SiteUrl);

                // EstimatedSize in KB from OwnGame's build record (copied= in
                // Profile\OwnGame\made.txt), plus this launcher exe. That is the
                // bytes Thornswood holds as its own copies, not the Game folder
                // walk (Vortex hard-links would inflate it) and not a number
                // invented here. When the record is absent, write nothing.
                long copied;
                if (TryReadCopied(out copied))
                {
                    long exeBytes = 0;
                    try { exeBytes = new FileInfo(exe).Length; } catch (Exception ex) { Swallow.Note("Register.Ensure, measuring the launcher", ex); }
                    long kb = (copied + exeBytes + 1023L) / 1024L;
                    if (kb > 0 && kb <= int.MaxValue)
                        k.SetValue("EstimatedSize", (int)kb, RegistryValueKind.DWord);
                }
            }
            return mine;
        }

        /// <summary>
        /// True when <paramref name="root"/> is <paramref name="temp"/> or
        /// inside it: a folder a test or a proof made to run the launcher from
        /// once, which no person installs Thornswood in, so it gets no entry
        /// in Installed apps (#9103).
        /// </summary>
        public static bool Throwaway(string root, string temp)
        {
            if (string.IsNullOrEmpty(root) || string.IsNullOrEmpty(temp)) return false;
            if (!Path.IsPathFullyQualified(root) || !Path.IsPathFullyQualified(temp)) return false;
            string r = Path.GetFullPath(root).TrimEnd('\\', '/');
            string t = Path.GetFullPath(temp).TrimEnd('\\', '/');
            if (t.Length == 0 || !r.StartsWith(t, StringComparison.OrdinalIgnoreCase)) return false;
            return r.Length == t.Length || r[t.Length] == '\\' || r[t.Length] == '/';
        }

        // Directory.Exists also returns false for a denied or unavailable
        // path. Only a confirmed missing path justifies removing the entry.
        static bool FolderMayExist(string path)
        {
            try { File.GetAttributes(path); return true; }
            catch (FileNotFoundException ex) { Swallow.Note("Register.FolderMayExist", ex); return false; }
            catch (DirectoryNotFoundException ex) { Swallow.Note("Register.FolderMayExist", ex); return false; }
            catch (UnauthorizedAccessException ex) { Swallow.Note("Register.FolderMayExist", ex); return true; }
            catch (IOException ex) { Swallow.Note("Register.FolderMayExist", ex); return true; }
        }

        /// <summary>
        /// True when the folder at <paramref name="at"/> is gone: its drive is
        /// there and the folder is not. A folder on a drive that is not there,
        /// such as a removable drive Skyrim is kept on while it is out, is not
        /// gone, so its entry stays for when the drive is back.
        /// </summary>
        public static bool Gone(string at, Func<string, bool> folderExists)
        {
            if (string.IsNullOrEmpty(at) || !Path.IsPathFullyQualified(at)) return false;
            string drive = Path.GetPathRoot(at);
            if (string.IsNullOrEmpty(drive) || !folderExists(drive)) return false;
            return !folderExists(at.TrimEnd('\\', '/'));
        }

        /// <summary>
        /// Takes out every Thornswood entry under <paramref name="under"/>
        /// (the keys Installs reads) whose folder is Gone, except <paramref
        /// name="keep"/>, this root's own. An entry that names no folder is
        /// left as it is. The names taken out, for a test.
        /// </summary>
        public static List<string> Prune(RegistryKey hive, string under, string keep, Func<string, bool> folderExists)
        {
            var gone = new List<string>();
            using (RegistryKey u = hive.OpenSubKey(under, true))
            {
                if (u == null) return gone;
                foreach (string name in u.GetSubKeyNames())
                {
                    if (name != "Thornswood" && !name.StartsWith("Thornswood-", StringComparison.Ordinal)) continue;
                    if (string.Equals(name, keep, StringComparison.OrdinalIgnoreCase)) continue;
                    string at;
                    using (RegistryKey k = u.OpenSubKey(name))
                        at = k == null ? null : k.GetValue("InstallLocation") as string;
                    if (string.IsNullOrEmpty(at) || !string.Equals(name, KeyName(at), StringComparison.OrdinalIgnoreCase)) continue;
                    if (!Gone(at, folderExists)) continue;
                    u.DeleteSubKeyTree(name, false);
                    gone.Add(name);
                }
            }
            return gone;
        }

        /// <summary>
        /// OwnGame's copied= figure from Profile\OwnGame\made.txt, or false when
        /// the record is missing or unreadable. No invented number.
        /// </summary>
        static bool TryReadCopied(out long copied)
        {
            copied = 0;
            try
            {
                string path = Path.Combine(Paths.ProfileDir, "OwnGame", "made.txt");
                if (!File.Exists(path)) return false;
                foreach (string line in File.ReadAllLines(path))
                {
                    if (!line.StartsWith("copied=", StringComparison.Ordinal)) continue;
                    long v;
                    if (!long.TryParse(line.Substring(7), out v) || v < 0) return false;
                    copied = v;
                    return true;
                }
            }
            catch (Exception ex) { Swallow.Note("Register.TryReadCopied, reading OwnGame record", ex); }
            return false;
        }


        /// <summary>
        /// Keeps this entry the only Thornswood in Installed apps under
        /// Velopack (#5932).
        ///
        /// Velopack's setup writes an entry of its own for the app it
        /// installs, Uninstall\{its app id}, whose button runs Update.exe
        /// --uninstall. Beside the one Ensure writes, a Velopack install showed
        /// Thornswood twice, and Velopack's half of the pair removed only the
        /// launcher's own folder: not Root, and not before Windows' Skyrim
        /// folders were pointed back, which Uninstall.Begin will not skip.
        /// Velopack has no setting to leave its entry out (vpk pack has none),
        /// so the entry stays, for Velopack's own uninstall to remove, and is
        /// marked SystemComponent, which Windows does not list. Thornswood's
        /// uninstall, the one listed, runs Velopack's at its end
        /// (Uninstall.AppUninstaller), so nothing is lost by hiding it.
        /// </summary>
        static void HideVelopackEntry()
        {
            try
            {
                if (!Velo.Installed) return;
                var l = Velo.Locator;
                if (string.IsNullOrEmpty(l.AppId) || string.IsNullOrEmpty(l.UpdateExePath)) return;
                HideEntry(Registry.CurrentUser, Root + "\\" + l.AppId, l.UpdateExePath);
            }
            catch (Exception ex) { Swallow.Note("Register.HideVelopackEntry", ex); }
        }

        /// <summary>
        /// Marks the entry at keyPath SystemComponent when its uninstall is
        /// updateExe's, this install's Velopack, and touches nothing else.
        /// True when it is marked. Apart from Ensure so a test can point it
        /// at a scratch key.
        /// </summary>
        public static bool HideEntry(RegistryKey hive, string keyPath, string updateExe)
        {
            using (RegistryKey k = hive.OpenSubKey(keyPath, true))
            {
                if (k == null) return false;
                string un = k.GetValue("UninstallString") as string ?? "";
                if (!un.StartsWith("\"" + updateExe + "\"", StringComparison.OrdinalIgnoreCase)) return false;
                k.SetValue("SystemComponent", 1, RegistryValueKind.DWord);
                return true;
            }
        }

        /// <summary>
        /// Whether Velopack's entry for this app is another install's (#10708).
        /// Velopack names its entry by the app id alone, which every
        /// Thornswood launcher shares, and its uninstall deletes that name
        /// without reading whose it is.
        /// </summary>
        public static bool VelopackEntryIsAnothers(string appId, string updateExe)
        {
            return EntryIsAnothers(Registry.CurrentUser, Root + "\\" + appId, updateExe);
        }

        /// <summary>
        /// True when the entry at keyPath is there and its uninstall is a
        /// program outside updateExe's folder. Not when that program is gone
        /// from a drive that is there (Gone), which is what a moved install
        /// leaves. An entry that names no program is not this install's.
        /// Apart from VelopackEntryIsAnothers so a test can point it at a
        /// scratch key.
        /// </summary>
        public static bool EntryIsAnothers(RegistryKey hive, string keyPath, string updateExe)
        {
            using (RegistryKey k = hive.OpenSubKey(keyPath))
            {
                if (k == null) return false;
                string un = (k.GetValue("UninstallString") as string ?? "").Trim();
                int end = un.StartsWith("\"", StringComparison.Ordinal) ? un.IndexOf('"', 1) : -1;
                string program = end > 1 ? un.Substring(1, end - 1) : "";
                if (!Path.IsPathFullyQualified(program)) return true;
                string mine = Path.GetDirectoryName(Path.GetFullPath(updateExe)).TrimEnd('\\', '/') + Path.DirectorySeparatorChar;
                if (Path.GetFullPath(program).StartsWith(mine, StringComparison.OrdinalIgnoreCase)) return false;
                return !Gone(program, FolderMayExist);
            }
        }

        /// <summary>Takes the entry out. Called on the way through an uninstall. True when there was one and it went, for the uninstall's last message (#5271).</summary>
        public static bool Forget()
        {
            try
            {
                string key = Root + "\\" + KeyName();
                using (RegistryKey k = Registry.CurrentUser.OpenSubKey(key))
                {
                    if (k == null) return false;
                }
                Registry.CurrentUser.DeleteSubKeyTree(key, false);
                return true;
            }
            catch (Exception ex) { Swallow.Note("Register.Forget", ex); return false; }
        }

        /// <summary>
        /// The install folder of every Thornswood entry Ensure wrote under
        /// hive, one per install folder (KeyName), for the install window to
        /// find the install already on this PC (#4751). Those entries are what
        /// outlives Velopack's folder when its Setup.exe runs again, which
        /// takes the record of where Thornswood is with it. Apart from the
        /// window so a test can point it at a scratch key.
        /// </summary>
        public static List<string> Installs(RegistryKey hive, string under)
        {
            var found = new List<string>();
            using (RegistryKey u = hive.OpenSubKey(under))
            {
                if (u == null) return found;
                foreach (string name in u.GetSubKeyNames())
                {
                    if (name != "Thornswood" && !name.StartsWith("Thornswood-", StringComparison.Ordinal)) continue;
                    using (RegistryKey k = u.OpenSubKey(name))
                    {
                        string at = k == null ? null : k.GetValue("InstallLocation") as string;
                        if (!string.IsNullOrEmpty(at)) found.Add(at);
                    }
                }
            }
            return found;
        }

        /// <summary>
        /// Installs, in this account's Installed apps. Only Windows has them:
        /// elsewhere .NET's Registry is a stand-in whose CurrentUser is null,
        /// so there is none to read (the install window made headless on
        /// Linux, #4751).
        /// </summary>
        public static List<string> Installs()
        {
            if (!OperatingSystem.IsWindows()) return new List<string>();
            return Installs(Registry.CurrentUser, Root);
        }
    }
}
