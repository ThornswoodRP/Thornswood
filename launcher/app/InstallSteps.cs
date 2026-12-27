using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Win32.SafeHandles;

namespace Thornswood
{
    /// <summary>
    /// What the install window hands the install: the folder, the own folder
    /// card and the Skyrim it found. Read on the window's thread when Install
    /// is pressed, so the steps on their own thread never touch a control.
    /// </summary>
    sealed class InstallChoice
    {
        /// <summary>The install folder, Root: Profile, Game and config.json go under it.</summary>
        public string Root = "";
        /// <summary>The own folder card's tick (issue #906).</summary>
        public bool MakeOwnGame;
        /// <summary>Choose Vortex's folder, from the same card. "" when none was chosen.</summary>
        public string VortexGame = "";
        /// <summary>Steam's own folder, "" when Steam is not installed.</summary>
        public string SteamRoot = "";
        /// <summary>Steam's copy of Skyrim Special Edition, "" when none was found.</summary>
        public string SteamGame = "";
        /// <summary>
        /// The folder the launcher was installed into with its package: the
        /// launcher, and beside it Game, Thornswood's own game files, and the
        /// rest of what the old payload carried (InstallSteps.PackageGame).
        /// </summary>
        public string Package = "";
        internal Func<string, long> AvailableSpace;
    }

    /// <summary>
    /// A stop: the install cannot carry on. Its message is the sentence the
    /// window shows, as the script's Die said it.
    /// </summary>
    sealed class InstallStop : Exception
    {
        public InstallStop(string message) : base(message) { }
    }

    /// <summary>
    /// Every step the install takes, in compiled code (issue #4824). Until
    /// then this was installer\Setup-Thornswood.ps1, which Thornswood-Setup.exe
    /// ran hidden in its window and Setup.bat and Install.bat ran in a
    /// console. Decided 27 Oct: the installer is compiled code plus Velopack,
    /// and the script and both batch files retire. A hidden script is what
    /// antivirus reads hardest, and the install was written in two languages
    /// for one job.
    ///
    /// Velopack's Setup.exe puts the launcher and Thornswood's own game files
    /// on the PC. The launcher's first start then shows InstallWindow, which
    /// asks what Thornswood-Setup.exe asked (the drive, the own folder, the
    /// four boxes) and runs this. Every line it says goes into the window and
    /// into Profile\setup-log.txt, except its own bookkeeping, which goes to
    /// the log only (#4738); a stop is an InstallStop with the reason.
    ///
    /// It puts Thornswood on this machine. It does not put the game folder
    /// Thornswood plays out of on it. That is Root\Game, and the launcher
    /// builds it itself out of the Steam copy of Skyrim and what Vortex has
    /// deployed into it, most of it as hard links so the collection is not on
    /// the disk twice (OwnGame.cs).
    ///
    /// Where Thornswood's own content goes is the person's choice in the
    /// window (#1226, Patrick, 29 Sep):
    ///   - Thornswood's own folder chosen (MakeOwnGame): into Root\Profile\Payload.
    ///     Nothing at all is written into the Steam copy; the launcher makes
    ///     Root\Game from the Steam copy's game, what Vortex deployed and
    ///     Payload, and removes Payload.
    ///   - Not chosen: where Vortex deploys the collection, which is the Steam
    ///     copy, with a list of what it wrote there so an uninstall, or turning
    ///     the own folder on later, can take it back out again.
    ///
    /// A second run over a folder the launcher already made (Root\Game, with
    /// Profile\OwnGame\files.txt beside it) does not park that folder. It
    /// writes Thornswood's own files into it. A file there that is a hard link
    /// loses that name first, so the write does not go through to the other
    /// name.
    ///
    /// A Profile\Payload an earlier install left is taken out before anything
    /// is copied, whatever this run's shape, so only this build's files wait
    /// there for the folder (#4180, DropOldPayload).
    ///
    /// Bethesda's own files are never renamed or deleted.
    ///
    /// WHAT THE SCRIPT DID THAT THIS DOES NOT, and why. The script had a
    /// second shape, for a payload built with every mod in it and no
    /// collection.txt (the old installer's builder made one with -NoVortex
    /// until #4824): a copy of the base
    /// game under Root, the depot download to 1.6.1170, the SHA-1 check of the
    /// three files Steam's copy could have had patched, and taking the
    /// Creation Club files out of the copy. No package carries that shape
    /// now: the Velopack package's game files are the release's
    /// (Build-GameFiles.ps1), which never held the collection's files. The
    /// launcher does those three jobs itself for the folder it makes: the
    /// Downgrade card fetches 1.6.1170 (Downgrade.cs), and OwnGameKinds.cs
    /// holds Skyrim's own files to records\skyrim-files.json by the same
    /// SHA-1. The launcher exe is not copied into Root\Launcher and no desktop
    /// shortcut is made here either: Velopack installs the launcher and makes
    /// its shortcuts.
    /// </summary>
    sealed partial class InstallSteps
    {
        readonly InstallChoice choice;
        readonly Action<string> say;
        readonly Action<double> progress;
        readonly Func<string, bool> askYesNo;
        readonly Func<bool> stopAsked;
        readonly Action<string> onStep;
        readonly Action<string> note;

        /// <summary>
        /// <paramref name="askYesNo"/> puts a question in a Yes or No box and
        /// says whether the answer was Yes. The steps ask it before they move
        /// anything of the person's that the setup did not make (#4705).
        /// <paramref name="stopAsked"/> says whether Stop was pressed: the
        /// steps stop at the start of the next step, or before the next file
        /// of the copy, the points where a failure already stops them, so a
        /// Stop leaves nothing a failure would not (#5272).
        /// <paramref name="onStep"/> is told each step's name as it starts.
        /// <paramref name="note"/> takes the install's own bookkeeping (what
        /// was recorded for uninstalling, how long the copy took), which is
        /// for staff reading the log and means nothing to the person watching
        /// (#4738). The install window gives its log; a caller with one place
        /// for lines gets these with the rest.
        /// </summary>
        public InstallSteps(InstallChoice choice, Action<string> say, Action<double> progress, Func<string, bool> askYesNo,
                            Func<bool> stopAsked = null, Action<string> onStep = null, Action<string> note = null)
        {
            this.choice = choice;
            this.say = say;
            this.progress = progress;
            this.askYesNo = askYesNo;
            this.stopAsked = stopAsked;
            this.onStep = onStep;
            this.note = note ?? say;
        }

        /// <summary>The step that copies Thornswood's own files, nearly all of an install's time.</summary>
        public const string CopyStep = "Installing the mods";

        /// <summary>
        /// What a Stop says happened, for the step it came in: the copy, or
        /// the step about to start. StopIfAsked adds the next step.
        /// </summary>
        public static string StoppedLine(string step)
        {
            string where = step == CopyStep ? "while it copied Thornswood's own files" : "before \"" + step + "\"";
            return "You pressed Stop, so the install stopped " + where + ".";
        }

        void StopIfAsked(string step)
        {
            if (stopAsked != null && stopAsked())
                throw Die(StoppedLine(step) + $" Run {InstallPlace.SetupName} again to install Thornswood; it starts again from the beginning.");
        }

        /// <summary>Told after each file of the copy: how many are done, and of how many.</summary>
        public Action<int, int> OnFiles;

        /// <summary>The parts of the install in the order they run, by the name each says as it starts (Head).</summary>
        public static readonly string[] Parts = { "Finding Skyrim", "The base game", CopyStep, "Settings", "Thornswood's own Skyrim folder", "Checking" };

        /// <summary>How many checks at the end failed, and how many come from the collection next.</summary>
        public int Bad, Later;

        /// <summary>
        /// Every check at the end by its name in Checks, and whether what it
        /// looks for is in place. The window's Installed page is drawn from
        /// these, never out of the lines the steps say.
        /// </summary>
        public readonly List<KeyValuePair<string, bool>> Results = new List<KeyValuePair<string, bool>>();

        /// <summary>The checks at the end that failed, by their names in Checks (#5274).</summary>
        public readonly List<string> Missed = new List<string>();

        /// <summary>
        /// What an install whose checks at the end failed stops on, naming
        /// each one (#5274), or null when none did. The log ends with this line, and the window shows it. Until #5274 both said only how
        /// many failed, and which was left to the lines above.
        /// </summary>
        public string FailedLine()
        {
            if (Missed.Count == 0) return null;
            return FailedWords(Missed);
        }

        /// <summary>
        /// Thornswood's own game files, in the launcher's package: the folder
        /// merge-release.yml packs beside Thornswood.exe as Game. The script's
        /// payload folder, under the name the package gives it.
        /// </summary>
        public static string PackageGame(string package) { return Path.Combine(package, "Game"); }

        string Root { get { return choice.Root; } }
        string ProfileDir { get { return Path.Combine(Root, "Profile"); } }

        // Where Thornswood's own files go, and the Skyrim the build is read
        // from: the game folder, except with Thornswood's own folder chosen,
        // where the files go to Profile\Payload and the game it will be made
        // from is the Steam copy (#1226).
        string gameDir, exeDir;
        bool madeOwn, ownFirst;

        void Say(string s) { say(s); }

        /// <summary>A line for the log only (the constructor's note).</summary>
        void Note(string s) { note(s); }

        void Head(string m)
        {
            StopIfAsked(m);
            onStep?.Invoke(m);
            say("");
            say(m);
            say(new string('-', m.Length));
        }

        static InstallStop Die(string m) { return new InstallStop(m); }

        /// <summary>
        /// The name an old Game folder is moved aside under: Game-old- and
        /// the minute it was moved. Uninstall.Parked finds them by this shape,
        /// so the uninstall knows them as Thornswood's (#5821).
        /// </summary>
        internal const string ParkedPrefix = "Game-old-";
        internal const string ParkedStamp = "yyyyMMdd-HHmm";

        public static string ParkedName(DateTime when)
        {
            return ParkedPrefix + when.ToString(ParkedStamp, CultureInfo.InvariantCulture);
        }

        /// <summary>
        /// The question before an old Game folder is moved: where it is,
        /// where it goes, why, and what each answer does.
        /// </summary>
        public static string MoveOldGameQuestion(string from, string to)
        {
            return "Move the old Game folder? The launcher would read it instead of your Steam copy of Skyrim. Nothing in it is deleted.\n\n" +
                   "From:\n" + from + "\n" +
                   "To:\n" + to + "\n\n" +
                   "Not now stops the install and leaves the folder where it is.";
        }

        /// <summary>
        /// The size of SkyrimSE.exe at 1.6.1170, the build the server runs,
        /// from records\skyrim-files.json, which the launcher carries inside
        /// itself (Thornswood.csproj). The script had the number typed in; the
        /// record is where every other check of the build reads it.
        /// </summary>
        static long TargetExeBytes()
        {
            using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("skyrim-files.json"))
            {
                if (s == null) throw Die("This launcher was built without the list of Skyrim's own files (records\\skyrim-files.json), so it cannot tell which build of Skyrim is the server's. " +
                                       "Send staff a screenshot of this window in " + Failure.StaffDiscord + ".");
                using (JsonDocument doc = JsonDocument.Parse(s))
                    return doc.RootElement.GetProperty("files").GetProperty("SkyrimSE.exe").GetProperty("bytes").GetInt64();
            }
        }

        long ExeBytes()
        {
            string p = Path.Combine(exeDir, "SkyrimSE.exe");
            return File.Exists(p) ? new FileInfo(p).Length : 0;
        }

        /// <summary>
        /// Runs every step. Throws InstallStop when it cannot carry on; Bad
        /// above zero afterwards means a check at the end failed, which stops
        /// the install the same way.
        /// </summary>
        public void Run()
        {
            long targetExe = TargetExeBytes();
            string payload = PackageGame(choice.Package);

            Say("");
            Say($"  {InstallPlace.SetupName}");

            if (!Directory.Exists(payload))
                throw Die($"Thornswood's own game files are not beside {InstallPlace.LauncherName} in {payload}. Run {InstallPlace.SetupName} again to put them back.");

            // ------------------------------------------------- agreements
            // The window locks Install until the age box and the three
            // agreement boxes are ticked, and writes Profile\accepted.json
            // before it starts this (issue #1009). The note must be there, or
            // nothing is installed: an install with no note is what #1018
            // closed.
            string accepted = Path.Combine(ProfileDir, InstallAgreements.AcceptedFile);
            if (!File.Exists(accepted))
                throw Die($"{InstallPlace.SetupName} found no note that you accepted the terms, the privacy policy and the rules, so nothing was installed. " +
                          $"Close and reopen {InstallPlace.SetupName} to answer them.");

            // ------------------------------------------------- find steam
            Head("Finding Skyrim");
            // Steam's own folder is what finds Skyrim. InstallWindow finds
            // both the way the launcher does (Steam.cs).
            if (choice.SteamRoot.Length == 0 && choice.SteamGame.Length == 0) throw Die("Steam is not installed on this PC. Install Steam and Skyrim Special Edition in it, then run this again.");
            if (choice.SteamGame.Length == 0) throw Die("Skyrim Special Edition was not found in any Steam library. Install it in Steam, then run this again.");
            string steamGame = Path.GetFullPath(choice.SteamGame);
            Say("  " + steamGame);

            // ---- which shape of install this is ---------------------------
            //
            // The package is built with the collection's files left out, so
            // it cannot stand up its own Skyrim: most of that Skyrim is what
            // was left out. It goes into the Steam copy instead, which is
            // where Vortex deploys the collection.
            //
            // The launcher settles this the same way and has to agree:
            // Paths.Collection is true only when Root\Game does not exist.
            // Build one here and the launcher reads its own empty profile,
            // counts zero plugins, and reports a broken install over a
            // collection that installed perfectly.
            //
            // A folder the launcher has already made is not that first
            // install (#1233). Root\Game with Profile\OwnGame\files.txt beside
            // it is the working folder. Parking it as Game-old-<date> threw it
            // aside and left the launcher to build another one, and the
            // parked one stayed on the disk. This run writes the files into
            // the folder that is already there.
            string ownGame = Path.Combine(Root, "Game");
            madeOwn = InstallPlace.MadeOwn(Root);
            ownFirst = choice.MakeOwnGame && !madeOwn;

            if (madeOwn)
            {
                gameDir = ownGame;
                exeDir = gameDir;
                Say("  Thornswood's own Skyrim folder is already here.");
                Say("  This updates Thornswood's own files in it and does not move it.");
                Say("  Your Steam copy stays yours.");
            }
            else if (ownFirst)
            {
                gameDir = Path.Combine(ProfileDir, "Payload");
                exeDir = steamGame;
                Say("  Thornswood's own Skyrim folder is chosen, so nothing is written into");
                Say("  this copy. The launcher makes the folder from it and from what Vortex");
                Say("  deploys into it, and your Steam copy stays yours.");
            }
            else
            {
                gameDir = steamGame;
                exeDir = gameDir;
                Say("  Thornswood installs into this copy. The mods come from the collection");
                Say("  in Vortex, which deploys into it too.");
            }

            // A Game folder left over from an older install is not harmless.
            // The launcher decides which Skyrim it is looking at by whether
            // that folder exists, so one sitting there sends it back to a
            // build that now has no mods in it, and the collection just
            // installed is never counted.
            //
            // Moved rather than deleted. It is twenty gigabytes of somebody's
            // disk and not this program's to throw away, and a rename is
            // undone in a second if any of this turns out to be wrong.
            //
            // Not a folder the launcher made. That one has
            // Profile\OwnGame\files.txt and madeOwn above leaves it where it
            // is (#1233).
            //
            // And never without asking (#4705). It is the person's folder, not
            // the setup's, so the move is named in a Yes or No box first: No
            // stops the install with the folder where it is, and Yes moves it
            // whole, nothing in it changed.
            if (!madeOwn && Directory.Exists(ownGame))
            {
                string parked = Path.Combine(Root, ParkedName(DateTime.Now));
                Say("");
                Say("  There is an old Game folder here from a previous install.");
                Say("  The launcher reads that one instead of your Steam copy, so it has to");
                Say("  move out of the way. Nothing is deleted.");
                if (!askYesNo(MoveOldGameQuestion(ownGame, parked)))
                {
                    Say("  Left where it is.");
                    throw Die("The old Game folder was left where it is, so nothing was installed. " +
                              "Move or delete " + ownGame + " yourself, or run this again and let it be moved.");
                }
                try
                {
                    Directory.Move(ownGame, parked);
                }
                catch (Exception e) when (e is IOException || e is UnauthorizedAccessException)
                {
                    Say("");
                    Say("  It would not move: " + Failure.Say("InstallSteps, moving it aside", e));
                    throw Die($"The old Game folder is in the way and {InstallPlace.LauncherName} will read it instead. " +
                              "Close Skyrim, Vortex and the launcher, then run this again.");
                }
                Say("  moved to " + parked);
                Say("  Delete that yourself once Thornswood starts properly.");
                Say("");
            }

            // No downgrade here: the exe belongs to Steam and is not ours to
            // replace, and the launcher never replaces it either (#1218). Say
            // so now rather than at the end.
            string exeNow = Path.Combine(steamGame, "SkyrimSE.exe");
            long bytesNow = File.Exists(exeNow) ? new FileInfo(exeNow).Length : 0;
            if (bytesNow != targetExe)
            {
                Say("");
                Say("  This Skyrim is not build 1.6.1170, which is the one the server runs.");
                Say($"  Thornswood installs anyway. Open {InstallPlace.LauncherName} and press Downgrade:");
                Say("  Steam downloads 1.6.1170's files and Thornswood makes its own game");
                Say("  folder from them. Your Steam copy stays on the build it is on.");
                Say("");
            }

            // ------------------------------------------------- space
            // The launcher, Thornswood's own content and the script extender,
            // and nothing else: the fifteen gigabytes of Bethesda archives are
            // already on the disk and stay where they are. The drives and the
            // room each needs are InstallPlace.Rooms, the rule the window's
            // line says and its Install button refuses by, so this never stops
            // what the window let through (#4681). An unreadable drive stops
            // here with its reason, since this is about to write to it.
            List<InstallPlace.Room> rooms = InstallPlace.Rooms(InstallPlace.DriveOf(Root), InstallPlace.DriveOf(steamGame), !ownFirst && !madeOwn, InstallPlace.Leftover(Root));
            Func<string, long> freeOn = choice.AvailableSpace ?? (d => new DriveInfo(d).AvailableFreeSpace);
            Say("  Installing to " + Root);
            foreach (InstallPlace.Room r in rooms)
                Say("  " + InstallPlace.Gb(freeOn(r.Drive)) + " free on " + InstallPlace.Letter(r.Drive) + (r.Steam ? ", where Steam keeps Skyrim" : ""));
            InstallPlace.Room shortOn;
            string refused = InstallPlace.Short(rooms, freeOn, out shortOn);
            if (refused != null) throw Die(refused + $" Close and reopen {InstallPlace.SetupName} to choose the install location again.");

            // ------------------------------------------------- the base game
            // Copying Bethesda's files into the Steam folder they are already
            // in would be fifteen gigabytes of writing a file over itself.
            Head("The base game");
            if (madeOwn) Say("  Already made. Thornswood's own files are updated in it.");
            else if (ownFirst) Say("  Your Steam copy. Thornswood's own folder is made from it by the launcher.");
            else Say("  Already here, this is your Steam copy.");
            Directory.CreateDirectory(ProfileDir);

            // ------------------------------------------------- the files
            Head(CopyStep);
            List<string> files = PayloadFiles(payload);
            CopyPayload(payload, files, gameDir);
            Say("  Done");

            // ------------------------------------------------- profile
            Settings();

            // ------------------------------------------------- own folder and config.json
            Dictionary<string, JsonNode> ownCard = OwnFolderCard();
            MergeConfig(ownCard);

            Shortcut();

            // ------------------------------------------------- verify
            Checks(targetExe);
            progress(1);
        }

        // ---------------------------------------------------------------- files

        /// <summary>
        /// Every file in the package's game files, as a path relative to it,
        /// hidden and system ones too, as robocopy /E took them.
        /// </summary>
        static List<string> PayloadFiles(string payload)
        {
            var opts = new EnumerationOptions { RecurseSubdirectories = true, AttributesToSkip = 0, IgnoreInaccessible = false };
            var list = new List<string>();
            foreach (string f in Directory.EnumerateFiles(payload, "*", opts))
                list.Add(Path.GetRelativePath(payload, f));
            list.Sort(StringComparer.OrdinalIgnoreCase);
            return list;
        }

        // ---- Profile\Payload holds this build's files and nothing else -----
        //
        // With Thornswood's own folder chosen and not made, its own files wait
        // in Profile\Payload, and the launcher's Make takes every file in it
        // into the folder as Thornswood's own (OwnGame.WithPayload). Its being
        // there at all is what tells the launcher the folder was chosen
        // (Paths.OwnFirst). A Root an earlier install used keeps its Payload
        // when that uninstall kept the game copy (Uninstall.Targets), so an
        // install can find an older Payload here. Copying over it kept every
        // file the newer build no longer has, for Make to take into the game,
        // and with the folder not chosen this time the launcher still ran from
        // the old Payload (#4180). So it goes once this build's files are
        // all in place, whatever this run's shape, and only this build's
        // files are left. Not before: a copy that failed part way then left
        // the install without its older files and without the new ones
        // (#5598).
        //
        // A link inside it is removed as a link and nothing it points at is
        // touched (RemoveTree). Directory.Delete(dir, true) is not used: on
        // Windows it asks DeleteVolumeMountPoint about every junction it meets,
        // and a junction that is not a volume's answers "The parameter is
        // incorrect", which stopped the whole removal.
        void DropOldPayload()
        {
            string dir = Path.Combine(ProfileDir, "Payload");
            if (!Directory.Exists(dir)) return;
            try
            {
                RemoveTree(dir);
            }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException)
            {
                throw Die("Could not take the older " + dir + " out of the way (" + Failure.Why("InstallSteps, the older Payload", e, dir) + "). " +
                          "Close Skyrim, Vortex and the launcher, then run this again.");
            }
            Say("  An older " + dir + " was here from an earlier install and was taken out,");
            Say("  so no file an older build had is left in it.");
        }

        /// <summary>
        /// Removes a folder and everything in it. A link (a junction or a
        /// symbolic link, to a file or a folder) loses only its own name; what
        /// it points at is never opened. A read-only file or folder loses that
        /// attribute first, as PublishStaged does before it replaces a name.
        /// </summary>
        static void RemoveTree(string dir)
        {
            FileAttributes self = File.GetAttributes(dir);
            if ((self & FileAttributes.ReparsePoint) == 0)
            {
                foreach (string p in Directory.EnumerateFileSystemEntries(dir))
                {
                    FileAttributes at = File.GetAttributes(p);
                    if ((at & FileAttributes.Directory) != 0 && (at & FileAttributes.ReparsePoint) == 0) { RemoveTree(p); continue; }
                    if ((at & FileAttributes.ReadOnly) != 0) File.SetAttributes(p, at & ~FileAttributes.ReadOnly);
                    // A link to a folder is a directory entry on Windows and a
                    // file name everywhere else; either way only the name goes.
                    if ((at & FileAttributes.Directory) != 0 && OperatingSystem.IsWindows()) Directory.Delete(p);
                    else File.Delete(p);
                }
            }
            if ((self & FileAttributes.ReadOnly) != 0) File.SetAttributes(dir, self & ~FileAttributes.ReadOnly);
            if ((self & FileAttributes.ReparsePoint) != 0 && !OperatingSystem.IsWindows()) File.Delete(dir);
            else Directory.Delete(dir);
        }

        // ---- a record of what we put in somebody else's game ----------------
        //
        // An install into the Steam copy of Skyrim writes into somebody
        // else's game. The uninstaller only ever deletes paths under Root, on
        // purpose, because that folder is the person's own game and Vortex's
        // hard links are in it. So without this list Thornswood's own content
        // stayed behind forever and an uninstall left the folder bigger than
        // it found it.
        //
        // Not with Thornswood's own folder chosen: nothing goes into the Steam
        // copy then, and a list an earlier install left stays as it is,
        // because it is what the launcher takes back out of the Steam copy
        // once the folder is made (OwnGame.CleanSteamCopy).
        static SortedSet<string> ReadOwnership(string manifest, string game)
        {
            var owned = new SortedSet<string>(StringComparer.OrdinalIgnoreCase);
            if (File.Exists(manifest))
                foreach (string rel in SetupOwnership.PathsIn(manifest, game))
                    owned.Add(rel.Replace(Path.AltDirectorySeparatorChar, Path.DirectorySeparatorChar));
            return owned;
        }

        void SaveOwnership(string manifest, IEnumerable<string> owned)
        {
            string staged = manifest + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                using (var stream = new FileStream(staged, FileMode.CreateNew, FileAccess.Write))
                {
                    using (var text = new StreamWriter(stream, new UTF8Encoding(false), 4096, true))
                        foreach (string entry in owned) text.WriteLine(entry);
                    stream.Flush(true);
                }
                File.Move(staged, manifest, true);
            }
            finally { if (File.Exists(staged)) File.Delete(staged); }
        }

        void SaveSetupList(string manifest, IEnumerable<string> lines)
        {
            try { SaveOwnership(manifest, lines); }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException)
            {
                throw Die("Could not write the setup ownership list " + manifest + ": " +
                          Failure.Say("InstallSteps, writing the setup ownership list", e, "it"));
            }
        }

        // Remove staging only after its records are no longer in the list.
        // In particular, deleting an unpublished source is never evidence of a move.
        static void RemovePrepared(string stage)
        {
            if (File.Exists(stage))
            {
                FileAttributes attributes = File.GetAttributes(stage);
                if ((attributes & FileAttributes.ReadOnly) != 0)
                    File.SetAttributes(stage, attributes & ~FileAttributes.ReadOnly);
                File.Delete(stage);
            }
            string dir = Path.GetDirectoryName(stage);
            if (Directory.Exists(dir)) Directory.Delete(dir, false);
        }

        void PublishPrepared(string manifest, string game, SortedSet<string> owned, List<string> prepared)
        {
            var lines = new List<string>(owned);
            lines.AddRange(prepared);
            bool listed = false;
            try
            {
                // A new destination cannot appear before the record of its
                // completed staging copy is durable.
                SaveSetupList(manifest, lines);
                listed = true;
                try
                {
                    foreach (string line in prepared)
                    {
                        if (!SetupOwnership.TryPrepared(game, line, out string rel, out string stage, out _))
                            throw Die("The setup ownership list has a line setup cannot read: " + line + ". Run this again, and if it " +
                                      "stops here again, send staff a screenshot of this window in " + Failure.StaffDiscord + ".");
                        string dest = Path.Combine(game, rel);
                        try { File.Move(stage, dest, false); }
                        catch (Exception e) when (e is IOException || e is UnauthorizedAccessException)
                        { throw CopyFailed(stage, dest, e); }
                        owned.Add(rel);
                    }
                }
                finally
                {
                    // Compact the records to plain paths. If this write fails,
                    // the prepared records still distinguish moves from failures.
                    SaveSetupList(manifest, owned);
                    listed = false;
                }
            }
            finally
            {
                if (!listed)
                    foreach (string line in prepared)
                        if (SetupOwnership.TryPrepared(game, line, out _, out string stage, out _)) RemovePrepared(stage);
            }
            Note("  " + owned.Count.ToString("n0", CultureInfo.InvariantCulture) + " files recorded, so uninstalling can take them back out");
        }

        Exception CopyFailed(string from, string dest, Exception e) =>
            Die("Could not copy " + from + " to " + dest + " (" + Failure.Why("InstallSteps, copying " + from, e, dest) + "). " +
                "Check the disk has room and nothing has those files open, then run this again.");

        // A hard link is one file under two names. A copy writes into the file
        // it finds, so copying over a linked name in the made folder would
        // change the Steam copy or Vortex's staging as well. So the new files
        // are copied whole into Profile\Payload-next first, and only then is
        // each moved over the name it replaces. A move replaces the name and
        // never writes into the file the name pointed at: the other name keeps
        // its bytes, and the file now at this name belongs here alone. The
        // launcher does the same before it writes (OwnGame.Detach).
        //
        // Taking every name off first, before the copy, did the same for the
        // links, but a copy that failed part way then left the install
        // without those files at all (#5598). Nothing the install has is
        // touched until every new file is copied (CopyPayload, PublishStaged).

        /// <summary>
        /// Copies the files into the game folder with the window's bar on the
        /// bytes copied. A file that will not copy stops the install, naming
        /// both folders: robocopy's codes 8 and above did that (#2201), and a
        /// half copied game folder that looked finished is what they caught.
        /// Copied rather than moved: the package's own folder is Velopack's,
        /// which it reads again for the next update.
        /// </summary>
        void CopyPayload(string payload, List<string> files, string to)
        {
            string manifest = Path.Combine(ProfileDir, "installed-into-game.txt");
            SortedSet<string> owned = ownFirst || madeOwn ? null : ReadOwnership(manifest, to);
            if (owned != null && File.Exists(manifest))
            {
                var previous = new List<string>();
                foreach (string line in File.ReadAllLines(manifest))
                    if (SetupOwnership.TryPrepared(to, line, out _, out string stage, out _)) previous.Add(stage);
                if (previous.Count != 0)
                {
                    SaveSetupList(manifest, owned);
                    foreach (string stage in previous) RemovePrepared(stage);
                }
            }
            if (owned != null)
                foreach (string rel in files)
                {
                    string dest = Path.Combine(to, rel);
                    if (!owned.Contains(rel) && (File.Exists(dest) || Directory.Exists(dest)))
                        throw Die($"{InstallPlace.SetupName} will not replace {dest} because Thornswood did not install it. " +
                                  $"Choose Thornswood's own folder in {InstallPlace.SetupName} to leave this Skyrim file in place.");
                }

            long total = 0;
            foreach (string rel in files) total += new FileInfo(Path.Combine(payload, rel)).Length;
            // What is about to be copied, counted in the package itself, so it
            // is always this build's and never a figure typed in for an older
            // one (#4538).
            Say(string.Format(CultureInfo.InvariantCulture, "  {0:n0} files, {1:n1} MB", files.Count, total / 1048576.0));
            long done = 0;
            int copied = 0;
            var clock = Stopwatch.StartNew();
            // Thornswood's own folder, made or chosen: every new file is
            // copied into Profile\Payload-next before anything the install
            // has is touched, and moved into place once all of them are
            // there (PublishStaged, #5598). staged is set from owned alone, so
            // the two never disagree: owned is null exactly when the files go
            // through Profile\Payload-next, and every branch below asks owned.
            string staged = owned == null ? StagingDir : null;
            if (owned == null)
            {
                // Only a run stopped part way leaves this; it holds nothing
                // the install uses (InstallPlace.Leftover).
                if (Directory.Exists(staged)) RemoveTree(staged);
                Directory.CreateDirectory(staged);
            }
            else Directory.CreateDirectory(to);
            var prepared = new List<string>();
            bool whole = false;
            try
            {
                foreach (string rel in files)
                {
                    // Before each file, where a copy that failed stops too:
                    // the finally below puts the install back the same way.
                    StopIfAsked(CopyStep);
                    string from = Path.Combine(payload, rel);
                    string dest = Path.Combine(to, rel);
                    try
                    {
                        if (owned == null)
                        {
                            string into = Path.Combine(staged, rel);
                            Directory.CreateDirectory(Path.GetDirectoryName(into));
                            File.Copy(from, into, false);
                        }
                        else if (owned.Contains(rel))
                        {
                            Directory.CreateDirectory(Path.GetDirectoryName(dest));
                            File.Copy(from, dest, true);
                        }
                        else
                        {
                            string id = Guid.NewGuid().ToString("N");
                            string stage = Path.Combine(Path.GetDirectoryName(dest), ".tw-setup-" + id, "payload");
                            Directory.CreateDirectory(Path.GetDirectoryName(stage));
                            try
                            {
                                File.Copy(from, stage, false);
                                string identity = SetupOwnership.Identity(stage) ?? throw new IOException("The staging copy is not a regular file.");
                                prepared.Add("setup|" + id + "|" + identity + "|" + rel);
                            }
                            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException)
                            { RemovePrepared(stage); throw; }
                        }
                    }
                    catch (Exception e) when (e is IOException || e is UnauthorizedAccessException)
                    {
                        throw CopyFailed(from, dest, e);
                    }
                    done += new FileInfo(from).Length;
                    // The copy is nearly all of the time an install takes, so it
                    // is nearly all of the bar: 5 to 90 percent, by bytes.
                    progress(0.05 + 0.85 * (total > 0 ? (double)done / total : 1));
                    OnFiles?.Invoke(++copied, files.Count);
                }
                whole = true;
            }
            finally
            {
                // A later staging failure does not lose the earlier completed copies.
                if (prepared.Count != 0) PublishPrepared(manifest, to, owned, prepared);
                // A copy that failed leaves the install as it was found, and
                // only the new copies made so far go.
                if (owned == null && !whole && Directory.Exists(staged)) RemoveTree(staged);
            }
            if (owned == null) PublishStaged(staged, files, to);
            else DropOldPayload();
            Note(string.Format(CultureInfo.InvariantCulture, "  installing the mods, {0:mm\\:ss}", clock.Elapsed));
        }

        string StagingDir { get { return Path.Combine(ProfileDir, "Payload-next"); } }

        /// <summary>
        /// Moves the copies CopyPayload made whole in <paramref name="staged"/>
        /// into <paramref name="to"/>, then takes away what an older build
        /// left. Profile\Payload as a whole changes places with the new one;
        /// a made folder has each file moved over the name it replaces, so a
        /// hard-linked name is replaced and its other name keeps its bytes.
        /// </summary>
        void PublishStaged(string staged, List<string> files, string to)
        {
            string payloadDir = Path.Combine(ProfileDir, "Payload");
            if (string.Equals(Path.GetFullPath(to).TrimEnd(Path.DirectorySeparatorChar), Path.GetFullPath(payloadDir).TrimEnd(Path.DirectorySeparatorChar), StringComparison.OrdinalIgnoreCase))
            {
                string aside = payloadDir + "-old";
                if (Directory.Exists(aside)) RemoveTree(aside);
                bool had = Directory.Exists(payloadDir);
                try
                {
                    if (had) Directory.Move(payloadDir, aside);
                    Directory.Move(staged, payloadDir);
                }
                catch (Exception e) when (e is IOException || e is UnauthorizedAccessException)
                {
                    // The two moves are one change: the older folder goes
                    // back under its name when the new one could not take it.
                    if (had && !Directory.Exists(payloadDir) && Directory.Exists(aside)) Directory.Move(aside, payloadDir);
                    throw CopyFailed(staged, payloadDir, e);
                }
                if (had)
                {
                    RemoveTree(aside);
                    Say("  An older " + payloadDir + " was here from an earlier install and was replaced,");
                    Say("  so no file an older build had is left in it.");
                }
                return;
            }

            int n = 0;
            foreach (string rel in files)
            {
                string from = Path.Combine(staged, rel);
                string dest = Path.Combine(to, rel);
                try
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(dest));
                    if (File.Exists(dest))
                    {
                        if (Links(dest) > 1) n++;
                        FileAttributes at = File.GetAttributes(dest);
                        if ((at & FileAttributes.ReadOnly) != 0) File.SetAttributes(dest, at & ~FileAttributes.ReadOnly);
                    }
                    File.Move(from, dest, true);
                }
                catch (Exception e) when (e is IOException || e is UnauthorizedAccessException)
                {
                    throw CopyFailed(from, dest, e);
                }
            }
            RemoveTree(staged);
            if (n > 0) Note("  " + n + " linked file(s) replaced by copies of their own, so nothing was written through them");
            DropOldPayload();
        }

        // ---------------------------------------------------------------- settings

        void Settings()
        {
            Head("Settings");
            string pMyGames = Path.Combine(ProfileDir, "MyGames");
            string pLocalAD = Path.Combine(ProfileDir, "LocalAppData");
            string golden = Path.Combine(ProfileDir, "Default");
            foreach (string d in new[] { pMyGames, pLocalAD, golden, Path.Combine(pMyGames, "Saves") })
                Directory.CreateDirectory(d);

            string src = Path.Combine(choice.Package, "profile");
            if (Directory.Exists(src))
            {
                foreach (string f in Directory.GetFiles(src)) File.Copy(f, Path.Combine(golden, Path.GetFileName(f)), true);
                foreach (string f in Directory.GetFiles(golden, "*.ini")) File.Copy(f, Path.Combine(pMyGames, Path.GetFileName(f)), true);
                foreach (string f in Directory.GetFiles(golden, "*.txt")) File.Copy(f, Path.Combine(pLocalAD, Path.GetFileName(f)), true);
                string plug = Path.Combine(pLocalAD, "plugins.txt");
                int n = 0;
                if (File.Exists(plug)) foreach (string l in File.ReadAllLines(plug)) if (l.StartsWith("*", StringComparison.Ordinal)) n++;
                Say("  Load order installed, " + n + " plugins");
            }
            else
            {
                // Expected. Vortex writes the real plugins.txt into AppData
                // and that is what the launcher reads, so there is nothing for
                // this build to lay down.
                Say("  Load order comes from Vortex, nothing to install here.");
            }

            // Where the source of the SkyMP files is. The package carries it
            // from the build records. It goes into the install folder because
            // entry 170 on the To Do List asked for it "from inside the
            // installed folder". Uninstall.cs names it among the files it
            // removes, or the install folder would never come out empty.
            CopyIfThere(Path.Combine(choice.Package, "SOURCE CODE.txt"), Path.Combine(Root, "SOURCE CODE.txt"));

            // Full GPL / AGPL texts and the launcher's libraries' licences beside
            // SOURCE CODE.txt (#421, #4823; installer\licences\README.txt lists them).
            foreach (string lic in LicenceFiles)
                CopyIfThere(Path.Combine(choice.Package, lic), Path.Combine(Root, lic));

            // The licence texts of the libraries inside the SkyMP files, which
            // SOURCE CODE.txt lists (#3099). The folder is replaced whole, so
            // a text of a library an older client had does not stay behind;
            // Uninstall.cs names it.
            string libFrom = Path.Combine(choice.Package, "licences");
            if (Directory.Exists(libFrom))
            {
                string libTo = Path.Combine(Root, "licences");
                if (Directory.Exists(libTo)) Directory.Delete(libTo, true);
                CopyTree(libFrom, libTo);
            }
        }

        /// <summary>
        /// The licence texts the package carries beside SOURCE CODE.txt and the
        /// install puts beside it in Root: the GPL and AGPL of the SkyMP files,
        /// and the texts of every library built into the launcher or shipped
        /// with it, and of the voice's HRTF code and data (#421, #4823, #963). Build-SetupFiles.ps1 packs the same names
        /// from installer\licences, whose README.txt says where each is from,
        /// and Uninstall.cs removes them.
        /// </summary>
        internal static readonly string[] LicenceFiles =
        {
            "GPL-3.0.txt", "AGPL-3.0.txt",
            "Concentus-LICENSE.txt", "SharpSRTP-LICENSE.txt", "SharpDTLS-LICENSE.txt", "BouncyCastle-LICENSE.txt",
            "dotnet-LICENSE.txt", "dotnet-THIRD-PARTY-NOTICES.txt",
            "Avalonia-LICENSE.txt", "Avalonia-WebView-LICENSE.txt", "MicroCom-LICENSE.txt", "Tmds.DBus-LICENSE.txt",
            "SkiaSharp-LICENSE.txt", "SkiaSharp-THIRD-PARTY-NOTICES.txt", "ANGLE-LICENSE.txt",
            "Velopack-LICENSE.txt", "Velopack-Rust-crates.txt", "NLayer-LICENSE.txt",
            "Chromium-HRTF-LICENSE.txt", "IRCAM-Listen-HRTF.txt",
        };

        static void CopyIfThere(string from, string to)
        {
            if (File.Exists(from)) File.Copy(from, to, true);
        }

        static void CopyTree(string from, string to)
        {
            Directory.CreateDirectory(to);
            foreach (string f in Directory.GetFiles(from)) File.Copy(f, Path.Combine(to, Path.GetFileName(f)), true);
            foreach (string d in Directory.GetDirectories(from)) CopyTree(d, Path.Combine(to, Path.GetFileName(d)));
        }

        // ---------------------------------------------------------------- own folder

        /// <summary>
        /// Thornswood's own Skyrim folder, as the window's card left it. The
        /// launcher makes the folder itself (OwnGame.Make) once Vortex has
        /// deployed, so all this does is answer its question in advance and
        /// name Vortex's folder. The tick is always written, ticked or not:
        /// an absent MakeOwnGame reads as ticked (Config.MakeOwnGame), so the
        /// box left unticked has to say so. Vortex's folder gets the same
        /// check as the launcher's OwnGame.PointAt: a Skyrim, with Vortex's
        /// record in it. Anything else is said and left out, never a stop,
        /// because the launcher's own Settings button can still set it.
        /// </summary>
        Dictionary<string, JsonNode> OwnFolderCard()
        {
            var own = new Dictionary<string, JsonNode>(StringComparer.Ordinal);
            string vortex = choice.VortexGame ?? "";
            Head("Thornswood's own Skyrim folder");
            own["MakeOwnGame"] = JsonValue.Create(choice.MakeOwnGame);
            if (choice.MakeOwnGame)
                Say("  On. The launcher makes it by itself once Vortex has deployed the Thornswood collection.");
            else
                Say("  Off. The launcher asks before it makes it.");
            if (vortex.Length > 0)
            {
                string vg = vortex.Trim().Trim('"').Trim().TrimEnd('\\');
                if (!File.Exists(Path.Combine(vg, "SkyrimSE.exe")))
                    Say("  " + vg + " has no SkyrimSE.exe in it, so it is not a Skyrim folder. Choose Vortex's folder in the launcher's Settings instead.");
                else if (!File.Exists(Path.Combine(vg, "Data", "vortex.deployment.json")))
                    Say("  Vortex has not deployed into " + vg + ", so it was not saved. Choose Vortex's folder in the launcher's Settings instead.");
                else
                {
                    own["VortexGame"] = JsonValue.Create(vg);
                    Say("  Vortex's folder is set to " + vg);
                }
            }
            return own;
        }

        // ---------------------------------------------------------------- config.json

        /// <summary>
        /// The package owns only the channel and its feed fields. Everything
        /// else comes from the existing install or the launcher's own defaults,
        /// except for choices made on this setup's folder card.
        /// </summary>
        void MergeConfig(Dictionary<string, JsonNode> ownCard)
        {
            string cfgFrom = Path.Combine(choice.Package, "config.json");
            string cfgTo = Path.Combine(Root, "config.json");
            if (!File.Exists(cfgFrom) && ownCard.Count == 0) return;

            JsonObject neu = ReadJson(cfgFrom);
            JsonObject old = ReadJson(cfgTo);
            JsonObject merged = Merge(old, neu, ownCard);
            WriteJson(cfgTo, merged);
            KeepToThisAccount(cfgTo);
        }

        /// <summary>
        /// Keep disk settings, update the fields emitted by Build-SetupFiles,
        /// then apply the folder card. The empty Channel string means Main.
        /// An explicit package channel also sets the matching update branch.
        /// Other blank feed fields do not replace a value already on disk.
        /// </summary>
        internal static JsonObject Merge(JsonObject old, JsonObject neu, Dictionary<string, JsonNode> ownCard)
        {
            var outObj = new JsonObject();
            if (old != null) foreach (KeyValuePair<string, JsonNode> kv in old) outObj[kv.Key] = kv.Value == null ? null : kv.Value.DeepClone();
            if (neu != null)
            {
                foreach (KeyValuePair<string, JsonNode> kv in neu)
                {
                    if (kv.Key is not ("ServerAddress" or "ServerPort" or "VoicePort" or
                        "VoiceUrl" or "DiscordAppId" or "SiteUrl" or "PresenceImage" or "CollectionUrl" or "Channel")) continue;
                    string packageChannel = kv.Key == "Channel" && kv.Value is JsonValue channel &&
                        channel.TryGetValue<string>(out string name) ? name : null;
                    bool emptyMainChannel = packageChannel == "";
                    if (emptyMainChannel || !Blank(kv.Value) || !outObj.ContainsKey(kv.Key))
                        outObj[kv.Key] = kv.Value == null ? null : kv.Value.DeepClone();
                    if (emptyMainChannel || string.Equals(packageChannel, "main", StringComparison.OrdinalIgnoreCase))
                        outObj["UpdateBranch"] = "main";
                    else if (string.Equals(packageChannel, "dev", StringComparison.OrdinalIgnoreCase))
                        outObj["UpdateBranch"] = "dev";
                }
            }
            foreach (KeyValuePair<string, JsonNode> kv in ownCard) outObj[kv.Key] = kv.Value.DeepClone();
            return outObj;
        }

        static bool Blank(JsonNode v)
        {
            if (v == null) return true;
            if (v is JsonArray a) return a.Count == 0;
            if (v is JsonValue jv && jv.GetValueKind() == JsonValueKind.String) return jv.GetValue<string>().Length == 0;
            return false;
        }

        /// <summary>
        /// The file as a JSON object, a byte order mark or not, or null when it
        /// is not there or is not JSON: then the merge starts from nothing, as
        /// the script's Read-Json did.
        /// </summary>
        internal static JsonObject ReadJson(string path)
        {
            if (!File.Exists(path)) return null;
            byte[] raw = File.ReadAllBytes(path);
            int skip = raw.Length >= 3 && raw[0] == 0xEF && raw[1] == 0xBB && raw[2] == 0xBF ? 3 : 0;
            try { return JsonNode.Parse(new ReadOnlySpan<byte>(raw, skip, raw.Length - skip)) as JsonObject; }
            catch (JsonException) { return null; }
        }

        static void WriteJson(string path, JsonObject o)
        {
            using (var ms = new MemoryStream())
            {
                using (var w = new Utf8JsonWriter(ms, new JsonWriterOptions { Indented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }))
                    o.WriteTo(w);
                // UTF-8 with no byte order mark: the game stops dead on one,
                // and the launcher's Config reads it either way.
                // Whole or not at all (#4702), as the launcher's own Save.
                WholeFile.Write(path, ms.ToArray());
            }
        }

        /// <summary>
        /// Nobody but this account has any business reading config.json, the
        /// settings of this person's own install. The
        /// script did this with Set-Acl; a refusal is said and the install goes
        /// on, as it did there, because the file is still only in this
        /// person's own folder.
        /// </summary>
        void KeepToThisAccount(string path)
        {
            if (!OperatingSystem.IsWindows()) return;
            try
            {
                var fi = new FileInfo(path);
                var acl = fi.GetAccessControl();
                acl.SetAccessRuleProtection(true, false);
                string me = System.Security.Principal.WindowsIdentity.GetCurrent().Name;
                acl.SetAccessRule(new System.Security.AccessControl.FileSystemAccessRule(
                    me, System.Security.AccessControl.FileSystemRights.FullControl, System.Security.AccessControl.AccessControlType.Allow));
                fi.SetAccessControl(acl);
            }
            catch (Exception e) when (e is UnauthorizedAccessException || e is IOException || e is InvalidOperationException ||
                                      e is System.Security.Principal.IdentityNotMappedException || e is PlatformNotSupportedException)
            {
                Say("  config.json could not be kept to this account only: " + Failure.Say("InstallSteps, config.json's rights", e, "config.json"));
            }
        }

        // ---------------------------------------------------------------- shortcut

        /// <summary>
        /// Thornswood.lnk in the install folder, for whoever goes looking for
        /// Thornswood there. The desktop and Start menu shortcuts are
        /// Velopack's, made when it installs the launcher.
        /// </summary>
        void Shortcut()
        {
            string exe = Environment.ProcessPath ?? "";
            if (!OperatingSystem.IsWindows() || exe.Length == 0) return;
            string why = InstallShortcut.Make(Path.Combine(Root, "Thornswood.lnk"), exe);
            if (why == null) Say("  Shortcut in " + Root);
            else Say("  No shortcut in " + Root + ": " + why);
        }

        // ---------------------------------------------------------------- checks

        /// <summary>How a check at the end came out.</summary>
        internal enum Check { Found, Later, Missing }

        /// <summary>
        /// What a check at the end says, for <paramref name="key"/> (its name
        /// in Checks, which the log and the code use). Words somebody new to
        /// modding can read, saying what the thing is and, when it is not here
        /// yet, what brings it (#4738). Until then the window said
        /// "[next] Address library  the collection installs this" and
        /// "[MISS] Launcher": codes and modding names, on the status line a
        /// screen reader reads aloud.
        /// </summary>
        internal static string CheckWords(string key, Check state)
        {
            bool found = state == Check.Found;
            switch (key)
            {
                case "Game 1.6.1170":
                    return found ? "  Skyrim is on build 1.6.1170, the one the server runs."
                                 : "  Skyrim is on another build than 1.6.1170, the one the server runs. The launcher's Downgrade button fixes this.";
                case "Script Extender":
                    return found ? "  The script extender, which lets Skyrim load Thornswood, is in place."
                                 : "  The script extender, which lets Skyrim load Thornswood, is not here yet. The mod collection brings it.";
                case "Address library":
                    return found ? "  The address library, which the script extender needs, is in place."
                                 : "  The address library, which the script extender needs, is not here yet. The mod collection brings it.";
                case "Multiplayer":
                    return found ? "  Thornswood's online client is in place."
                                 : "  Thornswood's online client is missing.";
                case "Load order":
                    if (found) return "  Skyrim's list of mods to load is in place.";
                    return state == Check.Later
                        ? "  Skyrim's list of mods to load is not here yet. Vortex writes it when it installs the mod collection."
                        : "  Skyrim's list of mods to load is missing. Vortex writes it when it deploys the mod collection.";
                case "Launcher":
                    return found ? "  The launcher is in place."
                                 : "  The launcher is missing from where it was installed.";
            }
            return "  " + key + (found ? " is in place." : " is missing.");
        }

        /// <summary>What a failed check is called in the install's last line.</summary>
        static string CheckName(string key)
        {
            switch (key)
            {
                case "Multiplayer": return "Thornswood's online client";
                case "Load order": return "Skyrim's list of mods to load";
                case "Launcher": return "the launcher";
                case "Game 1.6.1170": return "Skyrim build 1.6.1170";
                case "Script Extender": return "the script extender";
                case "Address library": return "the address library";
            }
            return key;
        }

        /// <summary>
        /// The install's last line when checks failed: what is missing, by
        /// name, and what to do. It said "1 check failed" and named nothing,
        /// so the screenshot staff asked for showed no check (#4738).
        /// </summary>
        internal static string FailedWords(List<string> missing)
        {
            List<string> names = missing.ConvertAll(CheckName);
            string list = names.Count == 1 ? names[0] : string.Join(", ", names.GetRange(0, names.Count - 1)) + " and " + names[names.Count - 1];
            return "Thornswood is installed but not ready to play: " + list + (names.Count == 1 ? " is" : " are") +
                   " missing. Send staff a screenshot of this window in " + Failure.StaffDiscord + ".";
        }
        void Checks(long targetExe)
        {
            Head("Checking");
            // SkyMP has no client exe of its own: the client is
            // MpClientPlugin.dll under SKSE\Plugins, which is what the
            // launcher itself checks.
            //
            // The load order is the one Vortex writes into the person's own
            // AppData, which is exactly what the launcher reads once there is
            // no Game folder to look at instead.
            string winLocalAD = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Skyrim Special Edition");
            // The script extender and the address library are read where the
            // game is: with the own folder chosen that is the Steam copy
            // Vortex deploys into, and the multiplayer client is Thornswood's
            // own, in Profile\Payload.
            var checks = new List<KeyValuePair<string, bool>>
            {
                new KeyValuePair<string, bool>("Game 1.6.1170", ExeBytes() == targetExe),
                new KeyValuePair<string, bool>("Script Extender", File.Exists(Path.Combine(exeDir, "skse64_1_6_1170.dll"))),
                new KeyValuePair<string, bool>("Multiplayer", File.Exists(Path.Combine(gameDir, "Data", "SKSE", "Plugins", "MpClientPlugin.dll"))),
                new KeyValuePair<string, bool>("Address library", File.Exists(Path.Combine(exeDir, "Data", "SKSE", "Plugins", "versionlib-1-6-1170-0.bin"))),
                new KeyValuePair<string, bool>("Load order", File.Exists(Path.Combine(winLocalAD, "plugins.txt"))),
                // The launcher is what runs this, from where Velopack put it.
                new KeyValuePair<string, bool>("Launcher", File.Exists(Environment.ProcessPath ?? "")),
            };
            // Two of these are not ours to install. The script extender and
            // the address library both come out of the collection, which
            // Vortex installs in the NEXT step, after this. Counting them as
            // failures here tells somebody their install is broken at the
            // exact moment they are doing it in the right order, and the line
            // underneath sends them to staff with a screenshot of a working
            // install. Checked against the collection's own manifest rather
            // than guessed: address library is "All in one (all game
            // versions)", Nexus 32444, and skse is deployed by Vortex into the
            // game root the same way.
            var fromCollection = new HashSet<string>(StringComparer.Ordinal) { "Script Extender", "Address library" };
            // The load order too, until the launcher has made its own folder
            // (#4680). With Root\Game not made yet, the plugin list in
            // AppData is the one Vortex writes when it deploys the collection,
            // which is the next step; on a PC where Skyrim and Vortex never
            // ran there is none yet, and that is no broken install. Once the
            // own folder is made, Vortex has deployed, so a missing list is.
            if (!madeOwn) fromCollection.Add("Load order");
            Bad = 0;
            Later = 0;
            Missed.Clear();
            Results.Clear();
            Results.AddRange(checks);
            foreach (KeyValuePair<string, bool> c in checks)
            {
                if (c.Value) Say(CheckWords(c.Key, Check.Found));
                else if (fromCollection.Contains(c.Key))
                {
                    Say(CheckWords(c.Key, Check.Later));
                    Later++;
                }
                else if (c.Key == "Game 1.6.1170")
                {
                    // A wrong build is not a failed install: the launcher's
                    // Downgrade button fetches 1.6.1170 for Thornswood's own
                    // folder and leaves the Steam copy as it is (#1218).
                    Say(CheckWords(c.Key, Check.Later));
                    Later++;
                }
                else
                {
                    Say(CheckWords(c.Key, Check.Missing));
                    Bad++;
                    Missed.Add(c.Key);
                }
            }

            Say("");
            if (Bad > 0)
            {
                Say(FailedLine());
                return;
            }
            Say("Installed.");
            Say("");
            // The same steps in the same order as the launcher, the help page
            // and the join page (#4496): the launcher holds the collection
            // card until Downgrade is done, so a wrong build is its own first
            // step, never "the collection is next".
            bool downgrade = !checks[0].Value;   // "Game 1.6.1170", read above
            int step = 1;
            Say($"Next, in {InstallPlace.LauncherName}:");
            if (downgrade)
                Say("  " + step++ + ". Press Downgrade on the front page. Skyrim is not build 1.6.1170, and Steam downloads that build under your account.");
            Say("  " + step++ + ". Install the Thornswood mod collection, the set of mods the server runs, from the card the launcher shows. It installs with Vortex, a free mod manager from Nexus Mods and a separate program: if you do not have it yet, download it from nexusmods.com/site/mods/1 first. Then switch Vortex to the profile the collection makes. The script extender and the address library come with it.");
            Say("  " + step++ + ". Press Connect Discord at the bottom of the left sidebar.");
            Say("  " + step + ". Press Play.");
            // Play needs Thornswood's own folder (OwnGameRequired), made
            // either by the launcher by itself or at the first Play, which
            // asks (#6339). The animation, body and outfit files come with
            // the release since 14 Dec 2026, so nothing is built in it.
            Say("");
            if (choice.MakeOwnGame)
            {
                Say("Once Vortex has deployed it, the launcher makes Thornswood's own");
                Say("Skyrim folder by itself, then makes the rest from your game:");
                Say("Thornswood-Last.esp and the plugin order.");
                Say("Then it takes a newer launcher if there is one and restarts once.");
                Say("Nothing needs a press of Fix.");
            }
            else
            {
                Say("The first Play asks to make Thornswood's own Skyrim folder.");
            }
            if (ownFirst || madeOwn) Say("Nothing was written into your Steam copy of Skyrim.");
            if (madeOwn) Say("Thornswood's own folder was updated in place.");
            Say("");
            Say($"Opening {InstallPlace.LauncherName} now.");
        }

        // ---------------------------------------------------------------- helpers

        // How many names a file has, asked with a handle that may read the
        // file's attributes and nothing else, as OwnGame.Links asks it
        // (#2210). On anything but Windows there is no such call, and nothing
        // the launcher makes is a hard link there, so the answer is one.
        static int Links(string path)
        {
            if (!OperatingSystem.IsWindows()) return 1;
            string p = path.Length >= 260 && !path.StartsWith(@"\\?\", StringComparison.Ordinal) ? @"\\?\" + Path.GetFullPath(path) : path;
            using (SafeFileHandle h = CreateFileW(p, FileReadAttributes, FileShareAll, IntPtr.Zero, OpenExisting, BackupSemantics, IntPtr.Zero))
            {
                if (h.IsInvalid) Marshal.ThrowExceptionForHR(Marshal.GetHRForLastWin32Error());
                FileInfoByHandle info;
                if (!GetFileInformationByHandle(h, out info)) return 1;
                return (int)info.NumberOfLinks;
            }
        }

        const uint FileReadAttributes = 0x80, FileShareAll = 7, OpenExisting = 3, BackupSemantics = 0x02000000;

        // BY_HANDLE_FILE_INFORMATION. Each FILETIME is two DWORDs, so the
        // struct packs on four bytes, which two uints each keep.
        [StructLayout(LayoutKind.Sequential)]
        struct FileInfoByHandle
        {
            public uint FileAttributes;
            public uint CreationLow, CreationHigh, AccessLow, AccessHigh, WriteLow, WriteHigh;
            public uint VolumeSerialNumber, FileSizeHigh, FileSizeLow, NumberOfLinks, FileIndexHigh, FileIndexLow;
        }

        [LibraryImport("kernel32.dll", EntryPoint = "CreateFileW", StringMarshalling = StringMarshalling.Utf16, SetLastError = true)]
        private static partial SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);

        [LibraryImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static partial bool GetFileInformationByHandle(SafeFileHandle h, out FileInfoByHandle info);
    }
}
