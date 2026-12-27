using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace Thornswood
{
    /// <summary>
    /// Fix moving Thornswood onto the drive Vortex uses (29 November 2026).
    ///
    /// Thornswood's own Skyrim folder, Root\Game, is mostly hard links to
    /// Vortex's files, and a hard link cannot cross a drive. A tester with
    /// Skyrim and Vortex on D: had Thornswood in C:\Thornswood, so the folder
    /// could not follow Vortex there (OwnGame.Behind, DriveToFollow). The way
    /// out used to be a sentence: run the setup again and choose D:. Patrick:
    /// "it would be nice for a way to fix this other than just documentation".
    ///
    /// So Fix does what that reinstall did, from the launcher: the install's
    /// own steps (InstallSteps, the same code the install window runs) put
    /// Thornswood in the new folder with its own folder chosen, the person's
    /// config.json, Profile and Your Mods go with it, the record of where
    /// Thornswood is (InstallPlace) names the new folder, and the launcher
    /// restarts into it, where it makes its own Skyrim folder from what Vortex
    /// deployed as on any first start. The launcher itself does not move:
    /// Velopack keeps it under the person's profile on every drive layout.
    /// Once the new folder is made, the next start removes what the old one
    /// held (TidyOld), so the old drive gets its room back.
    /// </summary>
    static class InstallMove
    {
        /// <summary>In the new Profile: the folder Thornswood moved from, until TidyOld has removed it.</summary>
        public const string MovedFromName = "moved-from.txt";

        /// <summary>
        /// The folder on <paramref name="drive"/> ("D:") a move goes to: the
        /// folder the install window would start on there (InstallPlace.
        /// StartRoot), or the first of "Thornswood (2)", "Thornswood (3)" and
        /// so on that is not there or is empty, so nothing already on that
        /// drive is written over or mixed in. An empty one another account on
        /// the PC made is passed over too (InstallRights, #4699).
        /// </summary>
        public static string Target(string drive)
        {
            string first = InstallPlace.StartRoot(drive.TrimEnd('\\') + "\\");
            if (Free(first)) return first;
            for (int n = 2; n < 100; n++)
            {
                string next = first + " (" + n + ")";
                if (Free(next)) return next;
            }
            return first + " (" + Guid.NewGuid().ToString("N").Substring(0, 8) + ")";
        }

        static bool Free(string dir)
        {
            if (File.Exists(dir)) return false;
            if (!Directory.Exists(dir)) return true;
            if (!InstallRights.Ours(dir)) return false;
            using (IEnumerator<string> e = Directory.EnumerateFileSystemEntries(dir).GetEnumerator()) return !e.MoveNext();
        }

        /// <summary>
        /// Whether this launcher can move its install: it was installed by
        /// Velopack, so the folder it reads is the one InstallPlace records
        /// (Shell.Run). A launcher run from a test root or a release folder
        /// reads the folder above its own exe, which a record cannot move.
        /// </summary>
        public static bool CanMove { get { return Velo.Installed; } }

        /// <summary>
        /// Moves Thornswood from Paths.Root to <paramref name="to"/>. Throws
        /// InstallStop, or what a copy threw, when it cannot; then the new
        /// folder is taken away again and Thornswood stays where it was, its
        /// record untouched. Returns the sentence for the log. The caller holds
        /// the folder (OwnGame.Alone) and restarts the launcher afterwards.
        /// </summary>
        public static string Run(Config cfg, string to, Action<string> say)
        {
            if (say == null) say = delegate(string m) { };
            if (!CanMove) throw new InstallStop("This launcher was not installed by Thornswood's setup, so it cannot move where Thornswood is.");
            string from = Paths.Root.TrimEnd('\\');
            to = Path.GetFullPath(to).TrimEnd('\\');
            if (string.Equals(from, to, StringComparison.OrdinalIgnoreCase)) throw new InstallStop("Thornswood is already in " + to + ".");
            if (!Free(to)) throw new InstallStop(to + " has files in it now, or another account on this PC made it, so Thornswood was not moved there. Press Scan, then Fix, and it picks a folder of its own.");

            say("Moving Thornswood from " + from + " to " + to + ", on the drive Vortex uses.");
            // Made so that only this account, the system and administrators
            // can change what is in it, as the install window makes it (#4699).
            if (!InstallRights.Make(to))
                throw new InstallStop(to + " was made by another account on this PC a moment ago, so Thornswood was not moved there. Press Scan, then Fix, and it picks a folder of its own.");
            try
            {
                CopyOver(from, to, say);
                var choice = new InstallChoice
                {
                    Root = to,
                    MakeOwnGame = true,
                    VortexGame = cfg == null || cfg.VortexGame == null ? "" : cfg.VortexGame,
                    SteamRoot = Steam.Path_(),
                    SteamGame = OwnGame.Source(cfg),
                    Package = AppContext.BaseDirectory.TrimEnd('\\', '/'),
                };
                var steps = new InstallSteps(choice, say, delegate(double p) { }, delegate(string question) { return false; });
                steps.Run();
                if (steps.Bad > 0)
                    throw new InstallStop(steps.Bad + " check" + (steps.Bad == 1 ? "" : "s") + " at the end of putting Thornswood in " + to + " failed: " + string.Join(", ", steps.Missed) + ".");
                File.WriteAllText(Path.Combine(to, "Profile", MovedFromName), from + "\r\n", new UTF8Encoding(false));
                InstallPlace.Record(to);
            }
            catch (Exception)
            {
                // Taken away whole: it is a folder this move made a moment
                // ago, and leaving half of it would have the next Scan pick
                // "Thornswood (2)" beside it.
                try { Uninstall.DeleteTree(to); }
                catch (Exception ex) { Swallow.Note("InstallMove.Run, taking away " + to, ex); }
                throw;
            }
            return "Thornswood is in " + to + " now. The launcher restarts there and makes its own Skyrim folder from what Vortex deployed, then removes the old one in " + from + ".";
        }

        // What of the old folder goes with Thornswood: the person's settings,
        // Discord sign-in, logs and their own mods. Not Game, which is made
        // again on the new drive, and not Profile\OwnGame (that folder's
        // records) or Profile\Payload, which the install lays again from this
        // launcher's package.
        static readonly string[] Taken = { "config.json", "Profile", "Your Mods" };
        static readonly string[] Left = { Path.Combine("Profile", "OwnGame"), Path.Combine("Profile", "Payload") };

        static void CopyOver(string from, string to, Action<string> say)
        {
            int files = 0;
            foreach (string name in Taken)
            {
                string src = Path.Combine(from, name);
                string dst = Path.Combine(to, name);
                if (File.Exists(src)) { CopyFile(src, dst); files++; }
                else if (Directory.Exists(src)) files += CopyTree(from, src, dst);
            }
            say("  " + files + " files of settings, sign-in and your own mods copied to " + to + ".");
        }

        static int CopyTree(string root, string src, string dst)
        {
            string rel = Path.GetRelativePath(root, src);
            foreach (string skip in Left) if (string.Equals(rel, skip, StringComparison.OrdinalIgnoreCase)) return 0;
            // A link inside is not followed: what it points at is not
            // Thornswood's to copy.
            if ((new DirectoryInfo(src).Attributes & FileAttributes.ReparsePoint) != 0) return 0;
            Directory.CreateDirectory(dst);
            int n = 0;
            foreach (string f in Directory.GetFiles(src)) { CopyFile(f, Path.Combine(dst, Path.GetFileName(f))); n++; }
            foreach (string d in Directory.GetDirectories(src)) n += CopyTree(root, d, Path.Combine(dst, Path.GetFileName(d)));
            return n;
        }

        // Read with every share, so the launcher's own log, which it holds
        // open between lines, is copied too.
        static void CopyFile(string src, string dst)
        {
            using (var i = new FileStream(src, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            using (var o = new FileStream(dst, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                i.CopyTo(o);
            File.SetLastWriteTimeUtc(dst, File.GetLastWriteTimeUtc(src));
        }

        /// <summary>
        /// After a move, once Thornswood's own folder is made in the new place
        /// (OwnGame.Active): removes what the old folder held, the names
        /// Thornswood put there and nothing else, then the folder itself when
        /// that leaves it empty. Removing Game removes its names for Vortex's
        /// files and Skyrim's, never the files under their other names. What
        /// cannot go yet (a file another program holds) is said, and the next
        /// start tries again, since the note stays until it has all gone.
        /// Null when there was nothing to do, else a sentence for the log.
        /// </summary>
        public static string TidyOld()
        {
            if (!OwnGame.Active) return null;
            string note = Path.Combine(Paths.ProfileDir, MovedFromName);
            if (!File.Exists(note)) return null;
            string old = File.ReadAllText(note, Encoding.UTF8).Trim().TrimEnd('\\');
            if (old.Length == 0 || !Path.IsPathFullyQualified(old) || string.Equals(old, Paths.Root.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase))
            {
                File.Delete(note);
                return null;
            }
            if (!Directory.Exists(old))
            {
                File.Delete(note);
                return null;
            }
            var stuck = new List<string>();
            foreach (string name in new[] { "Game", "Profile", "Your Mods", "config.json", "Thornswood.lnk" })
            {
                string p = Path.Combine(old, name);
                try
                {
                    if (File.Exists(p)) { File.SetAttributes(p, FileAttributes.Normal); File.Delete(p); }
                    else if (Directory.Exists(p)) Uninstall.DeleteTree(p);
                }
                catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException)
                {
                    stuck.Add(p + " (" + Failure.Why("InstallMove.TidyOld, " + name, ex) + ")");
                }
            }
            if (stuck.Count > 0)
                return "The old Thornswood folder " + old + " is not all removed yet: " + string.Join("; ", stuck) +
                       ". Close whatever has it open; the launcher removes the rest the next time it starts.";
            bool empty;
            using (IEnumerator<string> e = Directory.EnumerateFileSystemEntries(old).GetEnumerator()) empty = !e.MoveNext();
            if (empty) Directory.Delete(old, false);
            File.Delete(note);
            return empty
                ? "Removed the old Thornswood folder " + old + ", now that Thornswood runs from " + Paths.Root + "."
                : "Removed Thornswood's files from the old folder " + old + ", now that Thornswood runs from " + Paths.Root + ". What else is in that folder is not Thornswood's and is left as it is.";
        }
    }
}
