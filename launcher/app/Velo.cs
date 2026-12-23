using System;
using System.IO;
using Velopack;
using Velopack.Locators;

namespace Thornswood
{
    /// <summary>
    /// VELOPACK INSTALLS AND UPDATES THE LAUNCHER (#4825). Decided by Patrick
    /// on 27 Oct 2026 (docs/studies/launcher-stack.md, Decided 4 and 5):
    /// the install is Velopack's Setup, and the launcher updates through
    /// Velopack reading this repository's GitHub Releases directly. Every merge
    /// that changes the launcher or the game files publishes one Velopack
    /// package of both (.github/workflows/merge-release.yml, #5305).
    ///
    /// THE LAYOUT. Velopack keeps an app in one folder of its own, under the
    /// person's profile (%LocalAppData%\Thornswood): Update.exe, a small
    /// Thornswood.exe that starts the real one, current\ with the package's
    /// files (the launcher, Game and the files the install reads beside it),
    /// and packages\ with the package it came from. Root, the folder Profile,
    /// Game and config.json go under, is apart from it, on Skyrim's drive,
    /// chosen in the install window on the first start and recorded beside
    /// Velopack's folder (InstallPlace.cs, #4824), because a hard link cannot
    /// cross a drive. InstallRoot reads that record.
    ///
    /// The update itself, with every check made before it is applied, is
    /// VeloUpdate.cs; the signed release record it is held to, VeloRecord.cs;
    /// what is checked in the package, VeloPackage.cs.
    /// </summary>
    static class Velo
    {
        /// <summary>The repository whose Releases carry the packages.</summary>
        public const string Repo = "ThornswoodRP/Thornswood";
        public const string RepoUrl = "https://github.com/" + Repo;

        /// <summary>
        /// WHERE THE RELEASES ARE READ FROM (#5608): GitHub's API, by the
        /// launcher itself (GitHub.cs), never thornswood.net. Patrick, 11 Nov
        /// 2026: the site or the box being down may stop Play, never an
        /// update. What arrives is held to the signed record and Velopack's
        /// sha256 as before.
        /// </summary>

        // The arguments this launcher was started with, handed back to it when
        // Velopack restarts it after an update.
        static string[] startArgs = new string[0];

        /// <summary>
        /// Velopack's start: the first line of Main, before the mutex, any
        /// window or anything is read from disk. When Velopack runs the exe to
        /// tell it about an install, an update or an uninstall, this answers
        /// and ends the process; otherwise it returns at once.
        ///
        /// Auto apply is off. A package that was downloaded and not yet applied
        /// (a launcher that closed before its update went in) would otherwise
        /// be applied here, at the next start, before the checks in
        /// VeloUpdate.cs have passed it. Left off, the next update check finds
        /// it on disk and checks it like any other.
        /// </summary>
        /// <param name="uninstalling">
        /// What runs when Velopack's own uninstall runs without Thornswood's
        /// (Uninstall.FromVelopack, #5932). Handed in by Shell.Main rather
        /// than named here, so this file still builds alone in ShipRoot.
        /// </param>
        public static void Start(string[] args, Action uninstalling)
        {
            startArgs = args ?? new string[0];
            VelopackApp.Build()
                .SetArgs(startArgs)
                .SetAutoApplyOnStartup(false)
                .OnRestarted(delegate { Restarted = true; })
                // Velopack's own uninstall run some other way than through
                // Thornswood's (Register.HideVelopackEntry, #5932): the rest
                // of Thornswood goes with it.
                .OnBeforeUninstallFastCallback(delegate { if (uninstalling != null) uninstalling(); })
                .Run();
        }

        /// <summary>
        /// True when Velopack started this launcher straight after applying an
        /// update to it. Shell runs the rest of the update then (the icon pass
        /// and Fix, #3201), the way it did when the swap script's
        /// Thornswood.exe.old said so before #4825.
        /// </summary>
        public static bool Restarted { get; private set; }

        /// <summary>Velopack's answer about this install, or null before Start.</summary>
        public static IVelopackLocator Locator
        {
            get { return VelopackLocator.IsCurrentSet ? VelopackLocator.Current : null; }
        }

        /// <summary>
        /// True when Velopack installed this launcher. A launcher started from
        /// a build folder (a developer's Build-Launcher.ps1 into a test root)
        /// is not, and never updates itself.
        /// </summary>
        public static bool Installed
        {
            get
            {
                IVelopackLocator l = Locator;
                return l != null && l.CurrentlyInstalledVersion != null && !string.IsNullOrEmpty(l.RootAppDir);
            }
        }

        /// <summary>
        /// Root, the folder that holds Profile, Game and config.json, when
        /// Velopack installed this launcher and the install window recorded
        /// one (InstallPlace.Recorded); null when not, and then the first
        /// start is the install. Paths.Init and the single-instance lock read
        /// it before they fall back on the folder above the exe's, which is
        /// Root only for a launcher built into a test root.
        /// </summary>
        public static string InstallRoot
        {
            get { return Installed ? InstallPlace.Recorded() : null; }
        }

        /// <summary>
        /// The Velopack channel this install reads: "dev" for the dev server's
        /// launcher, "main" for the live one: config.json's Channel or
        /// UpdateBranch.
        ///
        /// Every merge release that makes a package packs it for both
        /// channels, from the same files, and lists both in its one signed
        /// record (merge-release.yml). Velopack writes the channel into the
        /// package, so main's is a package of its own; it is held back and
        /// published only by Patrick's approval (#5181). Until one is, a main
        /// launcher finds no update and says so.
        /// </summary>
        public static string ChannelFor(Config cfg)
        {
            // Before config.json is read (a start that failed that early,
            // Updater.AfterFailedStart), the channel Velopack installed.
            if (cfg == null)
            {
                IVelopackLocator l = Locator;
                return l != null && string.Equals(l.Channel, "dev", StringComparison.OrdinalIgnoreCase) ? "dev" : "main";
            }
            bool dev =
                       (string.Equals(cfg.Channel, "dev", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(cfg.UpdateBranch, "dev", StringComparison.OrdinalIgnoreCase));
            return dev ? "dev" : "main";
        }

        /// <summary>
        /// Moves this launcher's working directory out of the folder an update
        /// moves aside (#6129). Velopack starts the launcher in its current
        /// folder, and every program the launcher starts without a folder of
        /// its own works from there too and holds it open for as long as it
        /// runs. On 15 Nov 2026 that was the Explorer Icons.Repair restarts:
        /// from 11:15 AM it held current\, Velopack could not move it ("being
        /// used by another process") and every update after failed and started
        /// the launcher again, every 15 seconds. Velopack's own root, which
        /// holds current\ and Update.exe, is never moved by an update. Does
        /// nothing for a launcher Velopack did not install. Returns a line for
        /// the log when the folder could not be changed, else null.
        /// </summary>
        public static string LeaveCurrentFolder()
        {
            try
            {
                if (!Installed) return null;
                string root = Locator.RootAppDir;
                if (string.IsNullOrEmpty(root) || !Directory.Exists(root)) return null;
                Environment.CurrentDirectory = root;
                return null;
            }
            catch (Exception ex)
            {
                return "Could not move the launcher's working folder out of its program folder (" + Failure.Why("Velo.LeaveCurrentFolder", ex) + "), so an update may find the folder held.";
            }
        }

        /// <summary>
        /// WHERE THE GAME FILES COME FROM (#4825, #5608).
        /// True when Thornswood's game files come from the Velopack package of
        /// each launcher update (Updater, SyncPackage.cs): every launcher
        /// Velopack installed, on both channels, since one update channel
        /// carries both the launcher and the game files. A launcher Velopack
        /// did not install (a build into a test root) has no package and takes
        /// no update; the update feed it once fell back to went with #5608.
        /// </summary>
        public static bool GameFromPackage(Config cfg)
        {
            return Installed;
        }

        // The update that goes in when this launcher exits (ApplyOnExit).
        static readonly object stageGate = new object();
        static UpdateManager stagedBy;
        static VelopackAsset staged;

        /// <summary>
        /// Holds a downloaded and checked update to be applied once this
        /// launcher has closed. The caller closes the window; ExitApply, the
        /// last thing the process does, hands it to Velopack.
        /// </summary>
        public static void ApplyOnExit(UpdateManager by, VelopackAsset what)
        {
            lock (stageGate) { stagedBy = by; staged = what; }
        }

        /// <summary>True while an update waits for the launcher to close.</summary>
        public static bool Staged { get { lock (stageGate) return staged != null; } }

        /// <summary>The version of the update waiting for the launcher to close, or null.</summary>
        public static string StagedVersion { get { lock (stageGate) return staged != null && staged.Version != null ? staged.Version.ToString() : null; } }

        /// <summary>
        /// Velopack's own log, %LocalAppData%\velopack\velopack_&lt;app&gt;.log,
        /// with a time on each line. Setup's unpack, before the install
        /// window opens, is logged there and not in setup-log.txt (#4737).
        /// Empty when the app id cannot be read.
        /// </summary>
        public static string OwnLog()
        {
            try
            {
                IVelopackLocator l = Locator;
                if (l == null || string.IsNullOrEmpty(l.AppId)) return "";
                return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                                    "velopack", "velopack_" + l.AppId + ".log");
            }
            catch (Exception ex) { Swallow.Note("Velo.OwnLog", ex); return ""; }
        }

        /// <summary>
        /// The last line Velopack's own log says an error on, for the launcher
        /// to say why an update did not go in (#6129). Velopack writes it in
        /// %LocalAppData%\velopack\velopack_&lt;app&gt;.log, not beside the
        /// launcher. Empty when there is none or it cannot be read.
        /// </summary>
        public static string LastError()
        {
            try
            {
                string file = OwnLog();
                if (file.Length == 0 || !File.Exists(file)) return "";
                string last = "";
                using (var fs = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                using (var r = new StreamReader(fs))
                {
                    // Only the end matters, and the log grows for as long as
                    // the install lives.
                    if (fs.Length > 256 * 1024) fs.Seek(-256 * 1024, SeekOrigin.End);
                    string line;
                    while ((line = r.ReadLine()) != null)
                        if (line.Contains("[ERROR]")) last = line.Trim();
                }
                return last;
            }
            catch (Exception ex) { Swallow.Note("Velo.LastError, reading Velopack's log", ex); return ""; }
        }

        /// <summary>
        /// The last line of Main, after the window has closed and everything
        /// the close puts back (the swapped settings, the hold, the parked
        /// files, the client) is done. Velopack's Update.exe waits for this
        /// process to end, sixty seconds at most, puts the new launcher in and
        /// starts it with the arguments this one had. Called that late so the
        /// wait covers only the process ending: the close itself can take
        /// longer than Velopack waits. Does nothing when no update is staged.
        /// </summary>
        public static void ExitApply()
        {
            UpdateManager by;
            VelopackAsset what;
            lock (stageGate) { by = stagedBy; what = staged; staged = null; stagedBy = null; }
            if (by == null || what == null) return;
            by.WaitExitThenApplyUpdates(what, false, true, startArgs);
        }
    }
}
