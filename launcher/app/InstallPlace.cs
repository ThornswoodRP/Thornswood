using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace Thornswood
{
    /// <summary>
    /// Where Thornswood is installed, and the drive questions the install
    /// window asks about it.
    ///
    /// Velopack installs the launcher under the person's own profile
    /// (%LocalAppData%\Thornswood, with the launcher in its current folder),
    /// and that is not where Thornswood's game files can go: the launcher
    /// builds Root\Game out of the Steam copy of Skyrim with hard links, and a
    /// hard link cannot cross a drive (issue #473). So the install folder,
    /// Root, is still the person's choice in the install window, on Skyrim's
    /// drive, and this records it beside Velopack's folder, which Velopack
    /// keeps across updates and removes on an uninstall.
    /// </summary>
    static class InstallPlace
    {
        internal const string SetupName = "Thornswood Setup";
        internal const string LauncherName = "Thornswood";

        /// <summary>
        /// The record: one line, the install folder. In the folder above the
        /// launcher's own, which under Velopack is %LocalAppData%\Thornswood.
        /// </summary>
        public static string RecordFile
        {
            get
            {
                string exeDir = Path.GetDirectoryName(Environment.ProcessPath ?? "") ?? "";
                string above = Path.GetDirectoryName(exeDir.TrimEnd('\\', '/')) ?? exeDir;
                return Path.Combine(above, "install-root.txt");
            }
        }

        /// <summary>
        /// The install folder the install window recorded once it finished, or
        /// null when there is none yet: then the launcher has not been
        /// installed for this account, and its first start is the install.
        /// </summary>
        public static string Recorded()
        {
            string f = RecordFile;
            if (!File.Exists(f)) return null;
            string root = File.ReadAllText(f, Encoding.UTF8).Trim();
            if (root.Length == 0 || !Path.IsPathFullyQualified(root)) return null;
            return root;
        }

        /// <summary>
        /// The handover from a launcher from before Velopack (launcher\move,
        /// 2 Nov 2026): its last update writes the folder it was installed in
        /// here, then runs this launcher's setup, so the first start of the
        /// new launcher carries on in that folder with nothing asked. Beside
        /// Velopack's folder, not in it, so nothing Velopack's setup does to
        /// its own folder can touch it.
        /// </summary>
        public static string HandoverFile
        {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Thornswood-moved-from.txt"); }
        }

        /// <summary>
        /// The folder an old launcher handed over (HandoverFile), recorded as
        /// this install's and the handover removed, or null when there is none
        /// or it names no Thornswood install: a folder that exists with
        /// config.json in it. The handover is only removed after its folder
        /// is recorded, so a failed write leaves it for the next start.
        /// </summary>
        public static string TakeHandover()
        {
            string f = HandoverFile;
            if (!File.Exists(f)) return null;
            string root = File.ReadAllText(f, Encoding.UTF8).Trim().TrimEnd('\\');
            if (root.Length == 0 || !Path.IsPathFullyQualified(root)) return null;
            if (!File.Exists(Path.Combine(root, "config.json"))) return null;
            Record(root);
            File.Delete(f);
            return root;
        }

        /// <summary>Writes the record. Only once the install finished, so a stopped one is asked again.</summary>
        public static void Record(string root) => Record(root, RecordFile);

        internal static void Record(string root, string file)
        {
            File.WriteAllText(file, root.TrimEnd('\\') + "\r\n", new UTF8Encoding(false));
        }

        // ------------------------------------------------------- Skyrim's drive
        //
        // The launcher builds Thornswood its own game folder out of the Steam
        // copy of Skyrim, most of it as hard links so the collection is not on
        // the disk twice, and a hard link cannot cross a drive. So an install
        // on a different drive from Skyrim is an install that cannot play:
        // OwnGame.WhyNot names it and Play stops there. Issue #473.
        //
        // Skyrim is found the way the rest of the launcher finds it, by
        // Steam.cs: Steam's own folder out of the registry, then every path in
        // config\libraryfolders.vdf, and the first library holding
        // steamapps\common\Skyrim Special Edition with SkyrimSE.exe in it.
        //
        // Nothing here is a refusal. It steers, and says plainly what a
        // different drive costs, because whether the launcher may fall back
        // to copies instead is not the installer's to decide.

        /// <summary>The drive a folder is on, as "D:\", or "" when it has none to read.</summary>
        public static string DriveOf(string path)
        {
            if (string.IsNullOrEmpty(path)) return "";
            try { return Path.GetPathRoot(Path.GetFullPath(path)) ?? ""; }
            catch (Exception e) when (e is ArgumentException || e is NotSupportedException || e is PathTooLongException) { return ""; }
        }

        public static bool SameDrive(string a, string b)
        {
            if (string.IsNullOrEmpty(a) || string.IsNullOrEmpty(b)) return false;
            return string.Equals(a.TrimEnd('\\'), b.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>"D:" rather than "D:\", for the middle of a sentence.</summary>
        public static string Letter(string driveRoot)
        {
            return driveRoot == null ? "" : driveRoot.TrimEnd('\\');
        }

        /// <summary>
        /// The drive a folder's path names by its letter, as "D:\", or "" when
        /// it names none: a network share (\\server\share) or a path that is
        /// not whole. Read from the text alone, so it says the same on any PC.
        /// </summary>
        public static string LetterDrive(string path)
        {
            if (string.IsNullOrEmpty(path) || path.Length < 3) return "";
            char c = char.ToUpperInvariant(path[0]);
            if (c < 'A' || c > 'Z' || path[1] != ':' || (path[2] != '\\' && path[2] != '/')) return "";
            return c + ":\\";
        }

        /// <summary>
        /// Null when Thornswood can be installed in <paramref name="root"/>,
        /// else the sentence that turns it away, said before anything is
        /// written (#4750). It has to be a drive of this PC with a letter:
        /// its own game folder is hard links to the Steam copy, which a share
        /// or a network drive cannot hold, and the install's own steps read
        /// the folder by its drive letter. <paramref name="kindOf"/> says what
        /// Windows reports for a drive (DriveInfo.DriveType), or null when it
        /// cannot read it, which is not a reason to refuse.
        /// </summary>
        public static string FolderProblem(string root, Func<string, DriveType?> kindOf)
        {
            string drive = LetterDrive(root);
            if (drive.Length == 0)
                return "Thornswood cannot go in " + (root ?? "") + ", because that folder is not on a drive of this PC with a letter, " +
                       "like C: or D:. A network folder cannot hold the game folder Thornswood builds out of your Steam copy. " +
                       "Pick a drive with one of the buttons, or a folder on one.";
            if (kindOf(drive) == DriveType.Network)
                return "Thornswood cannot go on " + Letter(drive) + ", because it is a network drive. A network drive cannot hold " +
                       "the game folder Thornswood builds out of your Steam copy. Pick a drive of this PC with one of the buttons.";
            return null;
        }

        /// <summary>
        /// Whether a drive gets a button in the install window: every ready
        /// fixed drive, and the drive Skyrim is on when it is removable, the
        /// window starting on it (StartRoot) and it being the one drive this
        /// install can play from (#4750). Other removable drives, network
        /// drives and drives with no disk in them get none.
        /// </summary>
        public static bool Offered(string driveName, DriveType kind, bool ready, string skyrimDrive)
        {
            if (!ready) return false;
            if (kind == DriveType.Fixed) return true;
            return kind == DriveType.Removable && SameDrive(driveName, skyrimDrive);
        }

        public static string Gb(long bytes)
        {
            return (bytes / 1073741824.0).ToString("0.0", System.Globalization.CultureInfo.InvariantCulture) + " GB";
        }

        /// <summary>
        /// What the install needs free on the install folder's drive: the
        /// launcher's own files are Velopack's, so this is Thornswood's own
        /// content and the profile, and the Bethesda archives stay where they
        /// are. InstallSteps stops below it.
        /// </summary>
        public const long Needed = 6L * 1024 * 1024 * 1024;

        /// <summary>
        /// What Thornswood's own files need on the drive Steam keeps Skyrim
        /// on, when they go into the Steam copy and that is not the install
        /// folder's drive.
        /// </summary>
        public const long NeededOnSteam = 3L * 1024 * 1024 * 1024;

        /// <summary>
        /// The bytes a setup of <paramref name="root"/> that stopped part way
        /// left in Profile\Payload-next, its copies not yet moved into place,
        /// which InstallSteps removes before it copies (CopyPayload), so they
        /// count as room (Rooms, #4757). An earlier install's Profile\Payload
        /// is not counted: it stays until every new file is copied (#5598). 0
        /// when there is none. A link inside it is not followed: RemoveTree
        /// takes a link away as a link, which frees nothing it points at. A
        /// folder that cannot be read is passed over, so only bytes sure to be
        /// freed are counted. Text that cannot name a whole folder, which the
        /// window's folder box can hold while a person types, has no earlier
        /// install in it and counts 0, as StartRoot and Earlier read it.
        /// </summary>
        public static long Leftover(string root)
        {
            if (string.IsNullOrEmpty(root) || root.IndexOfAny(Path.GetInvalidPathChars()) >= 0 || !Path.IsPathFullyQualified(root)) return 0;
            var dir = new DirectoryInfo(Path.Combine(root, "Profile", "Payload-next"));
            if (!dir.Exists || (dir.Attributes & FileAttributes.ReparsePoint) != 0) return 0;
            var opts = new EnumerationOptions { RecurseSubdirectories = true, AttributesToSkip = FileAttributes.ReparsePoint, IgnoreInaccessible = true };
            long n = 0;
            foreach (FileInfo f in dir.EnumerateFiles("*", opts)) n += f.Length;
            return n;
        }

        /// <summary>One drive the install writes to, and the room it needs there.</summary>
        public sealed class Room
        {
            public string Drive = "";
            public long Need;
            /// <summary>The drive Steam keeps Skyrim on, not the install folder's.</summary>
            public bool Steam;
        }

        /// <summary>
        /// Every drive the install writes to and the room it needs on each:
        /// the one rule the window's room line, its Install button and
        /// InstallSteps all read, so what the window says is what the install
        /// refuses (#4681). The install folder's drive needs Needed. When
        /// Thornswood's own files go into the Steam copy (<paramref
        /// name="intoSteam"/>: its own folder neither chosen nor made) and
        /// Steam keeps Skyrim on another drive, that drive needs
        /// NeededOnSteam too.
        ///
        /// <paramref name="leftover"/> is what a setup of this folder that
        /// stopped part way left in Profile\Payload-next (Leftover), which
        /// InstallSteps takes away before it copies anything (CopyPayload).
        /// Those bytes are free by the time the copy starts, so the install
        /// folder's drive needs that much less. Until #4757 they were counted
        /// as used, and an install stopped part way could be refused the room
        /// to run again.
        /// </summary>
        public static List<Room> Rooms(string rootDrive, string steamDrive, bool intoSteam, long leftover)
        {
            var rooms = new List<Room> { new Room { Drive = rootDrive ?? "", Need = Math.Max(0, Needed - Math.Max(0, leftover)) } };
            if (intoSteam && !string.IsNullOrEmpty(steamDrive) && !SameDrive(steamDrive, rootDrive))
                rooms.Add(new Room { Drive = steamDrive, Need = NeededOnSteam, Steam = true });
            return rooms;
        }

        /// <summary>
        /// Null when every drive in <paramref name="rooms"/> has the room it
        /// needs, else the sentence that refuses the first one short of it,
        /// with what to do. The comparison is in bytes, as read. A drive whose
        /// room cannot be read (below 0) is not refused here; SayRoom says so.
        /// </summary>
        public static string Short(List<Room> rooms, Func<string, long> free, out Room room)
        {
            foreach (Room r in rooms)
            {
                long f = free(r.Drive);
                if (f < 0 || f >= r.Need) continue;
                room = r;
                if (r.Steam)
                    return "Only " + Gb(f) + " free on " + Letter(r.Drive) + ", where Steam keeps Skyrim, and Thornswood's own files need about " +
                           Gb(r.Need) + " there. Free some room on " + Letter(r.Drive) + ", or choose Thornswood's own Skyrim folder, which keeps them in the install folder.";
                return "Only " + Gb(f) + " free on " + Letter(r.Drive) + ", and this needs about " + Gb(r.Need) + " there. Pick another drive.";
            }
            room = null;
            return null;
        }

        /// <summary>
        /// Whether Thornswood's own Skyrim folder is already made under
        /// <paramref name="root"/>: Root\Game, with the record the launcher
        /// writes when it makes it. An install then writes nothing into the
        /// Steam copy.
        /// </summary>
        public static bool MadeOwn(string root)
        {
            if (string.IsNullOrEmpty(root)) return false;
            return Directory.Exists(Path.Combine(root, "Game")) && File.Exists(Path.Combine(root, "Profile", "OwnGame", "files.txt"));
        }

        /// <summary>
        /// The Steam copy of Skyrim the install reads, and in <paramref
        /// name="drive"/> the drive Thornswood goes on. Thornswood's own folder
        /// is hard links to the files of the folder Vortex deploys into
        /// (<paramref name="vortex"/>, OwnGame.VortexFolderAtInstall), so that
        /// folder's drive is the one, and when it is a Steam copy (<paramref
        /// name="isSteamCopy"/>) it is also the copy the game is taken from.
        /// With no Vortex folder found yet, the first Steam copy (<paramref
        /// name="firstSteam"/>) and its drive, as before. Until 29 November it
        /// was always the first Steam copy, which put Thornswood on C: for a
        /// tester whose Vortex deploys into a copy on D:, beside an old one on
        /// C: that Steam lists first.
        /// </summary>
        public static string SkyrimForInstall(string firstSteam, string vortex, Func<string, bool> isSteamCopy, out string drive)
        {
            firstSteam = firstSteam ?? "";
            if (string.IsNullOrEmpty(vortex))
            {
                drive = DriveOf(firstSteam);
                return firstSteam;
            }
            drive = DriveOf(vortex);
            return isSteamCopy(vortex) ? vortex : firstSteam;
        }

        /// <summary>
        /// The folder the window starts on: Thornswood on the drive Skyrim is
        /// on. It is the only drive this install can play from, and it is not
        /// something a person can put right with a button afterwards: it is a
        /// reinstall, or moving a Steam library. C:\Thornswood is only the
        /// answer when there is no Steam copy to find.
        /// </summary>
        public static string StartRoot(string skyrimDrive)
        {
            if (string.IsNullOrEmpty(skyrimDrive)) return @"C:\Thornswood";
            return Path.Combine(skyrimDrive, "Thornswood").TrimEnd('\\');
        }

        // ------------------------------------------------ an install made before
        //
        // Issue #4751. The record of where Thornswood is (RecordFile) lives in
        // Velopack's folder, and Velopack's Setup.exe run again over an install
        // renames that whole folder away and installs into an empty one
        // (Velopack's commands/install.rs). So setup run a second time finds no
        // record and opens this window, which started on StartRoot and never
        // looked for the install already there. Picking another folder then
        // made a second install, and the first kept its settings, its sign-in,
        // its own entry in Installed apps and, in the Steam copy, its list of
        // files, so uninstalling it later offered to delete files the new one
        // uses. What survives Velopack's folder going is Register's entry in
        // Installed apps, one per install folder: the window reads those.

        /// <summary>A folder is an install of Thornswood when its config.json is there, the test TakeHandover uses.</summary>
        public static bool IsInstall(string root)
        {
            return File.Exists(Path.Combine(root, "config.json"));
        }

        /// <summary>
        /// The install already on this PC: the first folder Installed apps
        /// lists for Thornswood (Register.Installs) that is still an install
        /// (isInstall), or null when there is none. An entry whose folder has
        /// gone, or that names no full path, is not one.
        /// </summary>
        public static string Earlier(IEnumerable<string> registered, Func<string, bool> isInstall)
        {
            if (registered == null) return null;
            foreach (string r in registered)
            {
                if (string.IsNullOrEmpty(r) || !Path.IsPathFullyQualified(r)) continue;
                string root = r.TrimEnd('\\');
                if (isInstall(root)) return root;
            }
            return null;
        }

        /// <summary>True when the two are the same folder, whatever the case or a closing backslash.</summary>
        public static bool SameFolder(string a, string b)
        {
            if (string.IsNullOrEmpty(a) || string.IsNullOrEmpty(b)) return false;
            return string.Equals(a.TrimEnd('\\'), b.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>
        /// The line under the folder about the install already there, or ""
        /// when there is none. Installing into it again keeps its settings
        /// (InstallSteps.Merge); anywhere else is a second install.
        /// </summary>
        public static string SayEarlier(string earlier, string root, out string colour)
        {
            if (string.IsNullOrEmpty(earlier))
            {
                colour = "Faint";
                return "";
            }
            if (SameFolder(earlier, root))
            {
                colour = "Faint";
                return "Thornswood is already installed in this folder. Installing again here keeps its settings.";
            }
            colour = "Warn";
            return "Thornswood is already installed in " + earlier + ". Installing in another folder makes a second install beside it.";
        }

        /// <summary>What Install asks before it makes a second install beside the earlier one.</summary>
        public static string OtherFolderQuestion(string earlier, string root)
        {
            return "Thornswood is already installed in " + earlier + ".\n\n" +
                   "Installing in " + root + " makes a second install. The first stays as it is, with its own settings and its own entry in Installed apps, and uninstalling it later can remove files this one uses.\n\n" +
                   "Install a second copy in " + root + "? No goes back, with the folder set to " + earlier + ".";
        }

        /// <summary>
        /// The folder a picked folder becomes: a folder called Thornswood
        /// inside it, unless that is the one picked. Picking the folder it is
        /// already in should not nest another one inside it every time.
        /// </summary>
        public static string RootFromPick(string chosen)
        {
            if (chosen.TrimEnd('\\').EndsWith("Thornswood", StringComparison.OrdinalIgnoreCase)) return chosen.TrimEnd('\\');
            return Path.Combine(chosen, "Thornswood");
        }

        /// <summary>
        /// Install is on only with every box ticked and Steam's copy of
        /// Skyrim found (#4704). The boxes alone used to turn it on, so with
        /// no Steam copy the window wrote its record of the answers and
        /// started, and the install stopped at its first real step, "not found
        /// in any Steam library", with nothing said about other stores.
        /// </summary>
        public static bool CanInstall(string skyrimPath, bool allTicked)
        {
            return allTicked && !string.IsNullOrEmpty(skyrimPath);
        }

        /// <summary>
        /// The line under the drive buttons: where Skyrim is against where
        /// this is about to install, and whether that is the warning colour.
        /// A different drive is said in full, because it is the one choice
        /// here that cannot be undone with a button afterwards.
        /// </summary>
        public static string SaySkyrim(string sky, string root, out string colour)
        {
            if (sky.Length == 0)
            {
                // Install stays off while this is said (CanInstall, #4704).
                // Only Steam's copy can be built into Thornswood's folder and
                // downgraded to the server's build, so a copy from another
                // store is said not to work, here, before anything is written.
                colour = "Warn";
                return "Thornswood needs Skyrim Special Edition from Steam on this PC, and Steam's copy was not found. " +
                       "Copies from GOG, the Microsoft Store, Game Pass or Epic do not work. " +
                       $"Install Skyrim Special Edition in Steam, then open {LauncherName} again.";
            }
            // A path with no drive root to read is not a drive to warn about,
            // but Skyrim's is still worth naming.
            if (string.IsNullOrEmpty(root))
            {
                colour = "Warn";
                return "Skyrim is on " + Letter(sky) + ", and Thornswood has to go on that same drive. " +
                       "It builds its game folder out of your Steam copy with hard links, and a link " +
                       "cannot cross a drive.";
            }
            if (SameDrive(sky, root))
            {
                colour = "Faint";
                return "Skyrim is on " + Letter(sky) + ", which is this drive. Thornswood builds its game " +
                       "folder out of your Steam copy with hard links, which take no extra space, and that " +
                       "only works on one drive.";
            }
            colour = "Bad";
            return "Skyrim is on " + Letter(sky) + " and this would put Thornswood on " + Letter(root) +
                   ". Thornswood has to share Skyrim's drive: it builds a game folder of its own out of " +
                   "your Steam copy with hard links, and a link cannot cross a drive. Installed here, the " +
                   "launcher cannot build that folder and will not let you play. Pick " + Letter(sky) + ".";
        }

        /// <summary>
        /// Said once more when Install is pressed on another drive, because
        /// the line under the drive buttons can be scrolled past and this is
        /// the last moment it costs nothing. It asks rather than refuses:
        /// whether the launcher may build the folder some other way on a
        /// second drive is a decision for Patrick and Djinn, not for the
        /// installer to take by blocking it here (issue #473).
        /// </summary>
        public static string OtherDriveQuestion(string sky, string root)
        {
            return "Skyrim is on " + Letter(sky) + " and this would install Thornswood on " +
                   Letter(root) + ".\n\nThornswood builds a game folder of its own out of your " +
                   "Steam copy of Skyrim, with hard links, and a link cannot cross a drive. On " +
                   Letter(root) + " the launcher cannot build that folder, and it will not let " +
                   "you play until Thornswood and Skyrim are on one drive.\n\nNo goes back so you " +
                   "can pick " + Letter(sky) + ". Yes installs on " + Letter(root) + " anyway.";
        }

        /// <summary>
        /// The line about room on the drives the install writes to
        /// (Rooms). Whatever Short refuses is said as that refusal, in the
        /// warning colour, so the line and Install never disagree (#4681).
        /// Within two gigabytes of what the install folder's drive needs is
        /// said as close.
        /// </summary>
        public static string SayRoom(List<Room> rooms, Func<string, long> freeOn, out string colour)
        {
            Room ignore;
            string refused = Short(rooms, freeOn, out ignore);
            if (refused != null) { colour = "Bad"; return refused; }
            long free = freeOn(rooms[0].Drive);
            if (free < 0) { colour = "Warn"; return "Could not read how much room is on that drive."; }
            string steam = "";
            for (int i = 1; i < rooms.Count; i++)
            {
                long s = freeOn(rooms[i].Drive);
                steam += s < 0
                    ? " Could not read how much room is on " + Letter(rooms[i].Drive) + ", where Steam keeps Skyrim."
                    : " " + Gb(s) + " free on " + Letter(rooms[i].Drive) + ", where Steam keeps Skyrim, which needs about " + Gb(rooms[i].Need) + ".";
            }
            if (free < rooms[0].Need + 2L * 1024 * 1024 * 1024)
            {
                colour = "Warn";
                return Gb(free) + " free, and this needs about " + Gb(rooms[0].Need) + ". That is close, so it may not fit." + steam;
            }
            colour = "Faint";
            return Gb(free) + " free, and this needs about " + Gb(rooms[0].Need) + "." + steam;
        }

        // --------------------------------------- Thornswood's own Skyrim folder

        /// <summary>
        /// Null when the launcher's OwnGame.PointAt would take this folder,
        /// else its sentence saying why not. <paramref name="full"/> is the
        /// folder as it is saved: quotes off, the full path, no trailing
        /// backslash.
        /// </summary>
        public static string VortexFolderProblem(string folder, out string full)
        {
            full = (folder ?? "").Trim().Trim('"').Trim();
            string f = full;
            try { f = Path.GetFullPath(f).TrimEnd('\\'); }
            catch (Exception e) when (e is ArgumentException || e is NotSupportedException || e is PathTooLongException)
            {
                return f + " is not a folder Thornswood can read, so nothing changed.";
            }
            full = f;
            if (!File.Exists(Path.Combine(f, "SkyrimSE.exe")))
                return f + " has no SkyrimSE.exe in it, so it is not a Skyrim folder and nothing changed. Choose the folder that Open Game Folder opens in Vortex.";
            if (!File.Exists(Path.Combine(f, "Data", "vortex.deployment.json")))
                return "Vortex has not deployed into " + f + ": it has no Data\\vortex.deployment.json, the record Vortex leaves in every folder it deploys to, so nothing changed. Choose the folder that Open Game Folder opens in Vortex.";
            return null;
        }

        /// <summary>
        /// The line under the own folder tick: on or off, where the folder
        /// goes and what it is made from, whether the drive picked can hold
        /// it, and the chosen Vortex folder (issue #906).
        /// </summary>
        public static string SayOwnGame(bool on, string root, string sky, string vortexGame, out bool apart)
        {
            string text;
            if (on)
            {
                text = "On. Thornswood will run from " + Path.Combine(root, "Game") +
                       ", made from what Vortex has deployed" + (vortexGame.Length > 0 ? " in " + vortexGame : "") +
                       ". The launcher makes it by itself once Vortex has deployed the Thornswood collection, " +
                       "and restarts when it is done. Nothing is written into your Steam copy of Skyrim: " +
                       "Thornswood's own files wait in the install folder until the folder is made.";
            }
            else
            {
                text = "Off. Thornswood's own files go into your Steam copy of Skyrim, and the launcher asks " +
                       "before it makes the folder; Settings, Maintenance has the button, and once the folder is made " +
                       "the launcher takes Thornswood's files back out of the Steam copy. Thornswood will not start out " +
                       "of a Skyrim shared with other servers, so Play asks for it too. Tick the box to have the " +
                       "launcher make it without asking.";
            }
            // The same drive logic as the line under the drive buttons: the
            // folder is mostly hard links out of the Steam copy.
            string drive = DriveOf(root);
            apart = sky.Length > 0 && drive.Length > 0 && !SameDrive(sky, drive);
            if (apart)
                text += "\nIt cannot be made on " + Letter(drive) + ", because Skyrim is on " + Letter(sky) +
                        " and a link cannot cross a drive.";
            if (vortexGame.Length > 0)
                text += "\nVortex's folder is set to " + vortexGame + ". Forget the chosen folder to have Thornswood look for it again.";
            return text;
        }
    }
}
