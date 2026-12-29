using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;

namespace Thornswood
{
    /// <summary>
    /// Everything Scan finds wrong with this install that is not the plugin
    /// list, and what Fix does about each (#2627). Verify holds the plugin
    /// list against the server; this holds the rest: a launcher update waiting
    /// on GitHub, Thornswood's own folder behind Vortex or missing files, this
    /// build's own files changed, Windows' Skyrim folders left pointed at
    /// Thornswood, the shortcut icon, the client runtime, Steam, and the
    /// Skyrim build.
    ///
    /// Patrick, 16 Oct, with a screenshot of Fix failing: "the scan fix button
    /// should scan for anything wrong if something is found it gets fix upon
    /// clicking fix", and "the fix should fix everything its great it will
    /// tell you what is still wrong but I want it to fix everything we can
    /// predicate". Until then each of these had a button of its own on
    /// Diagnostics, or none, and Scan looked at none of them.
    ///
    /// Look reads and writes nothing in the game folder, and asks nothing of
    /// GitHub: the update check's own answer is what it goes by. Fix's
    /// steps are FixOnDisk here, for everything that writes files, and the
    /// rest, which asks something or restarts the launcher, is the shell's
    /// (ShellScanFix.cs). Nothing here is a retry or a wait: each step runs
    /// once, and Scan afterwards says what is still wrong and why.
    /// </summary>
    static class Upkeep
    {
        // Which check found an issue: IssueKind, in Verify.cs.

        /// <summary>What the last Look found, for the card and Ready to launch to share. Null until the first.</summary>
        public static List<Issue> LastIssues;

        /// <summary>
        /// The launcher waiting on this install's Velopack channel, by its
        /// number, or null when there is none (#4825). Set by the shell from
        /// the launcher check's own answer (LauncherAnswer in ShellUpdate.cs),
        /// so the card and the update card above Play go by the same check.
        /// </summary>
        public static volatile string LauncherWaiting;

        /// <summary>
        /// Why the last launcher check could not be made (GitHub did not
        /// answer, or this address had spent its hour's requests), or null
        /// when it answered (#5608). Set by the shell with LauncherWaiting.
        /// </summary>
        public static volatile string LauncherUnknown;

        /// <summary>
        /// Takes one kind off LastIssues once the shell has put it right some
        /// other way: the bring-up-to-date that finished, the update that went
        /// in. The next Look finds it again if it is still there.
        /// </summary>
        public static void Forget(string kind)
        {
            List<Issue> l = LastIssues;
            if (l == null) return;
            var kept = new List<Issue>();
            foreach (Issue i in l) if (i.Kind != kind) kept.Add(i);
            LastIssues = kept;
        }

        /// <summary>
        /// Everything this class can find. <paramref name="pressed"/> is true
        /// when somebody pressed Scan or Fix: the game folder's record is
        /// walked for lost files, and the shortcuts are read. At startup and
        /// before Play the quick checks run alone, because the icon pass and
        /// the folder's own refresh run then anyway. Runs on a pool thread;
        /// never throws.
        /// </summary>
        public static List<Issue> Look(Config cfg, bool pressed)
        {
            var l = new List<Issue>();
            try { Update(l); } catch (Exception ex) { Swallow.Note("Upkeep.Look, the launcher update", ex); }
            bool behind = false, stuck = false;
            if (OwnGame.Active)
            {
                try { behind = Folder(cfg, l, out stuck); } catch (Exception ex) { Swallow.Note("Upkeep.Look, the own folder", ex); }
                try { LostFiles(cfg, pressed, behind, l); } catch (Exception ex) { Swallow.Note("Upkeep.Look, lost files", ex); }
            }
            if (!Paths.Collection)
            {
                try { BuildFiles(l); } catch (Exception ex) { Swallow.Note("Upkeep.Look, this build's files", ex); }
            }
            // Not while the own folder chosen at install is still to be made:
            // Game is Profile\Payload then, which holds no Skyrim, so every
            // file read as not makeable ("Skyrim.esm is not on this machine",
            // #5937) when they are made in the folder by the first start in it.
            if (!Paths.OwnFirst)
            {
                try { Made(l); } catch (Exception ex) { Swallow.Note("Upkeep.Look, the files made from the game", ex); }
            }
            // Not while the folder is behind Vortex and cannot be brought up
            // to date: the build reads Vortex's record in the folder the own
            // folder was last brought up to date from, so what it would say
            // is about that folder and not the one Vortex deploys into now,
            // and Folder has said what stops the folder catching up. The
            // files are judged again once it has.
            if (OwnGame.Active && !stuck)
            {
                try { Built(l); } catch (Exception ex) { Swallow.Note("Upkeep.Look, the bodies", ex); }
            }
            try { WindowsFolders(l); } catch (Exception ex) { Swallow.Note("Upkeep.Look, Windows' Skyrim folders", ex); }
            if (pressed)
            {
                try { Icon(l); } catch (Exception ex) { Swallow.Note("Upkeep.Look, the shortcut icon", ex); }
            }
            if (!Paths.Collection)
            {
                try { Client(l); } catch (Exception ex) { Swallow.Note("Upkeep.Look, the client runtime", ex); }
            }
            if (!Paths.OwnFirst)
            {
                try { Distribution(cfg, l); } catch (Exception ex) { Swallow.Note("Upkeep.Look, the client runtime dependencies", ex); }
            }
            try { SteamUp(l); } catch (Exception ex) { Swallow.Note("Upkeep.Look, Steam", ex); }
            try { GameBuild(cfg, l); } catch (Exception ex) { Swallow.Note("Upkeep.Look, the Skyrim build", ex); }
            LastIssues = l;
            return l;
        }

        /// <summary>
        /// The launcher check's own answer, into what the card shows, so the
        /// Fix button knows about an update waiting without Scan being
        /// pressed: the start, the half hourly check and Check now all land
        /// here through Shell.LauncherAnswer. Replaces the update lines of the
        /// last look and keeps the rest.
        /// </summary>
        public static void UpdateSays()
        {
            var l = new List<Issue>();
            try { Update(l); } catch (Exception ex) { Swallow.Note("Upkeep.UpdateSays", ex); return; }
            List<Issue> was = LastIssues;
            if (was != null)
                foreach (Issue i in was) if (i.Kind != IssueKind.Update && i.Kind != IssueKind.UpdateCheck) l.Add(i);
            LastIssues = l;
        }

        // ------------------------------------------------------------ checks

        /// <summary>A newer launcher on this install's channel, or a launcher check that could not be made.</summary>
        static void Update(List<Issue> l)
        {
            string launcher = LauncherWaiting;
            if (!string.IsNullOrEmpty(launcher))
            {
                l.Add(Issue.Of(IssueKind.Update, "An update is waiting: launcher " + launcher + ", and this one is " + Updater.Version + ".",
                    "Fix takes it last, after everything else, and the launcher restarts into the new one.",
                    "Install now, on the card above Play, takes it too. When the update itself failed, its line in the log says why.", true));
                return;
            }
            string why = LauncherUnknown;
            if (!string.IsNullOrEmpty(why))
                l.Add(Issue.Of(IssueKind.UpdateCheck, "GitHub did not answer the update check (" + why.TrimEnd('.') + "), so it is not known whether this launcher is current.", null,
                    "Updates come from GitHub, and the launcher asks again by itself. Play is not held for it.", false));
        }

        /// <summary>
        /// Thornswood's own folder against Vortex's deployment: refused when
        /// Vortex deploys into a Thornswood folder, behind when Vortex has
        /// deployed since the folder was last brought up to date, or deploys
        /// into another folder now. True when it is behind, so the lost files
        /// are not judged on the old record; <paramref name="stuck"/> when it
        /// is behind and cannot be brought up to date, which is said with
        /// what stops it (OwnGame.Behind) instead of nothing (29 November).
        /// </summary>
        static bool Folder(Config cfg, List<Issue> l, out bool stuck)
        {
            stuck = false;
            string refused = OwnGame.RefusedSource(cfg);
            if (refused != null)
            {
                l.Add(Issue.Of(IssueKind.VortexInto, refused, null, "Only Vortex's own settings can change where it deploys, so Fix cannot.", false, true));
                return false;
            }
            bool due;
            string src, cannot;
            try { due = OwnGame.Behind(cfg, out src, out cannot); }
            catch (Exception ex)
            {
                // Not knowing is said, and Fix brings the folder up to date
                // anyway, because the refresh itself says what is in the way.
                l.Add(Issue.Of(IssueKind.Behind, "Thornswood could not tell whether its own Skyrim folder matches what Vortex has deployed (" + Failure.Why("Upkeep, comparing with Vortex", ex) + ").",
                    "Fix brings the folder up to date from Vortex, which says what is in the way if it cannot.", Upkeep.CloseAndRetry, false));
                return true;
            }
            if (!due) return false;
            if (cannot != null)
            {
                stuck = true;
                // Two drives is the one refusal Fix can put right itself: it
                // moves Thornswood onto the drive Vortex uses (InstallMove).
                string drive = "";
                try { drive = OwnGame.DriveToFollow(cfg, src); }
                catch (Exception ex) { Swallow.Note("Upkeep.Folder, the drive Vortex uses", ex); }
                if (drive.Length > 0 && InstallMove.CanMove)
                {
                    string to = InstallMove.Target(drive);
                    var move = Issue.Of(IssueKind.MoveDrive, OwnGame.BehindWords(src) + " It cannot be brought up to date from " + Paths.Root +
                        ": a hard link cannot cross a drive, and Vortex keeps the collection on " + drive + ".",
                        "Fix moves Thornswood to " + to + ", on " + drive + ", and makes its own Skyrim folder there; your settings and Discord sign-in go with it, the launcher restarts, and the old folder is removed once the new one is made.",
                        "Press Fix on Diagnostics.", true);
                    move.MoveTo = to;
                    l.Add(move);
                    return true;
                }
                l.Add(Issue.Of(IssueKind.Behind, OwnGame.BehindWords(src) + " It cannot be brought up to date: " + cannot, null,
                    "Fix cannot do this: do what that says, then press Scan, and the folder is brought up to date.", true));
                return true;
            }
            l.Add(Issue.Of(IssueKind.Behind, OwnGame.BehindWords(src),
                "Fix brings it up to date from Vortex first.", "The bring-up-to-date's own line in the log says what stopped it.", true));
            return true;
        }

        const string CloseAndRetry = "Close Skyrim and Vortex, then press Fix again; if it is still here after that, send the launcher log to the Discord.";

        /// <summary>
        /// Files the own folder had and lost (OwnGame.Lost), and the script
        /// extender, whose two files the Ready to launch rows ask for by name.
        /// The record is walked when somebody pressed Scan or Fix, or when one
        /// of those two files is missing; otherwise it is three megabytes read
        /// for nothing at every start.
        /// </summary>
        static void LostFiles(Config cfg, bool pressed, bool behind, List<Issue> l)
        {
            string loader = Paths.Loader;
            string skse = Path.Combine(Paths.Game, "skse64_1_6_1170.dll");
            bool skseGone = !File.Exists(loader) || !File.Exists(skse);
            if (!pressed && !skseGone) return;

            OwnGame.LostFiles lost = OwnGame.Lost(!behind);
            if (lost.Vortex.Count > 0)
            {
                bool blocks = Has(lost.Vortex, "skse64_loader.exe") || Has(lost.Vortex, "skse64_1_6_1170.dll");
                l.Add(Issue.Of(IssueKind.Lost, Count(lost.Vortex.Count, "of Vortex's files") + " missing from Thornswood's own folder: " + Some(lost.Vortex) + ".",
                    "Fix puts " + (lost.Vortex.Count == 1 ? "it" : "them") + " back from Vortex's own copies.",
                    "Vortex does not have " + (lost.Vortex.Count == 1 ? "it" : "them") + " any more: in Vortex, press Deploy Mods, then press Scan.", blocks, true));
            }
            if (lost.Skyrim.Count > 0)
                l.Add(Issue.Of(IssueKind.Skyrim, Count(lost.Skyrim.Count, "of Skyrim's own files") + " missing from Thornswood's own folder: " + Some(lost.Skyrim) + ".",
                    "Fix starts the Downgrade, which asks first: Steam downloads 1.6.1170's own files under your account and they go into Thornswood's folder.",
                    DowngradeNeeds, true));
            // The release names the locked files among its own, but the package
            // Fix puts those back from never carries one (#4571), so they are
            // counted apart: missing or not the bytes the release names, as
            // Play counts them, and fetched as Play fetches them (#10587).
            var locked = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (LockedList.Entry e in LockedList.Listed()) locked.Add(e.Rel);
            lost.Ours.RemoveAll(locked.Contains);
            var fetch = new List<string>();
            foreach (LockedList.Entry e in LockedFiles.Missing()) fetch.Add(e.Rel);
            if (fetch.Count > 0)
            {
                Issue i = Issue.Of(IssueKind.Locked, Count(fetch.Count, "of Thornswood's animation, body and outfit files") + " missing from its game folder, or not the " +
                    (fetch.Count == 1 ? "one" : "ones") + " this release names: " + Some(fetch) + ".",
                    "Fix asks thornswood.net for " + (fetch.Count == 1 ? "it" : "them") + ", as Play does.", LockedWhy(), true);
                i.AskAgain = true;
                l.Add(i);
            }
            if (lost.Ours.Count > 0)
            {
                string what = Count(lost.Ours.Count, "of Thornswood's own files") + " missing from its game folder: " + Some(lost.Ours) + ".";
                bool waiting = false;
                foreach (Issue i in l) if (i.Kind == IssueKind.Update) waiting = true;
                if (waiting)
                    l.Add(Issue.Of(IssueKind.OursLost, what, "The update Fix takes puts them back.", "Install now, on the card above Play, puts them back.", true));
                else if (Updater.CanResync(cfg))
                    l.Add(Issue.Of(IssueKind.OursLost, what, "Fix checks every file of this release against the installed launcher's package and puts back the ones that are missing or changed.",
                        "The package's files could not be read; its line in the log says why.", true));
                else
                    l.Add(Issue.Of(IssueKind.OursLost, what, null, "This launcher was not installed by Thornswood's setup, so it has no package to put them back from. Reinstall it from thornswood.net.", true));
            }
            if (skseGone && !Has(lost.Vortex, "skse64_loader.exe") && !Has(lost.Vortex, "skse64_1_6_1170.dll"))
                l.Add(Issue.Of(IssueKind.ScriptExtender, "The script extender is not in Thornswood's own folder (" + (!File.Exists(loader) ? "skse64_loader.exe" : "skse64_1_6_1170.dll") +
                    " is missing), and Vortex's record of the folder never listed it.", null,
                    "Vortex deploys the script extender with the collection: in Vortex, enable the Thornswood profile and press Deploy, then press Scan, and Fix brings the folder up to date.", true, true));
        }

        /// <summary>Why the last fetch of the locked files left one out, word for word, for the card after a Fix that could not.</summary>
        static string LockedWhy()
        {
            string why = LockedFiles.LastWhy;
            return string.IsNullOrEmpty(why) ? "Its line in the launcher log says why." : why;
        }

        const string DowngradeNeeds = "The Downgrade needs Steam open and signed in to the account that owns Skyrim. Its card on the Play page says how far it got and why it stopped.";

        /// <summary>This build's own files: the kept ones under Data\Platform, Thornswood.ini and the shipped settings files.</summary>
        static void BuildFiles(List<Issue> l)
        {
            var names = new List<string>();
            foreach (string rel in Keep.Changed()) names.Add(Path.GetFileName(rel));
            if (!File.Exists(ThornIni.File_)) names.Add("Thornswood.ini");
            foreach (string c in Swap.MissingConfigs()) names.Add(c);
            if (names.Count == 0) return;
            l.Add(Issue.Of(IssueKind.BuildFiles, Count(names.Count, "of this build's own files") + " missing or not as this build shipped " + (names.Count == 1 ? "it" : "them") + ": " + Some(names) +
                ". Another server's launcher, or a session that fell over, can leave them like that.",
                "Fix puts them back.", CloseAndRetry, false));
        }

        /// <summary>
        /// The main menu, the notice board's meshes, the mods' menus with no
        /// gold values and the weapons' models with a left-hand belt loop,
        /// which Thornswood makes from the person's own game
        /// (MadeFromGame, #2827, #3113, #9742): missing or not the bytes it makes.
        /// Made here without writing, so the line says whether Fix can make
        /// them or which of the game's or the mods' files stops it.
        /// </summary>
        static void Made(List<Issue> l)
        {
            List<string> off = MadeFromGame.OutOfDate();
            if (off.Count == 0) return;
            var names = new List<string>();
            foreach (string rel in off) names.Add(Path.GetFileName(rel));
            string why = null;
            bool mod = false;
            Exception stopped = null;
            foreach (FromGameFile f in MadeFromGame.Make(off))
                if (off.Contains(f.Rel) && f.Problem != null)
                {
                    why = MadeFromGame.Said(f);
                    mod = MadeFromGame.FromMod(f.Rel);
                    stopped = f.Stopped;
                    break;
                }
            string what = Count(names.Count, "of the files Thornswood makes from your game") + " missing or changed: " + Some(names) +
                          ". Until " + (names.Count == 1 ? "it is" : "they are") + " made, " + MadeFromGame.Shows(off) + ".";
            if (why == null)
                l.Add(Issue.Of(IssueKind.MadeFromGame, what, "Fix makes them again from your game's own files.", CloseAndRetry, false));
            else
            {
                Verify.LastNeed need = stopped != null ? Verify.LastNeeds(stopped)
                    : mod ? new Verify.LastNeed { WhatWill = "Install the collection revision Thornswood pins in Vortex, so its SkyUI, SkyHUD and moreHUD are the ones these are made from, then press Scan.", InVortex = true }
                    : new Verify.LastNeed { WhatWill = "Put the game back on the Skyrim build Thornswood pins (the Downgrade on the Play page does that), then press Scan." };
                l.Add(Issue.Of(IssueKind.MadeFromGame, what + " They cannot be made from this game: " + why + ".", need.FixDoes, need.WhatWill, false, need.InVortex));
            }
        }

        /// <summary>
        /// A nude or unreadable body in Thornswood's own folder (GeneratedHere,
        /// #405). A covered body is one of the locked files (LockedFiles), so
        /// Fix is offered only when this release names one that is not in the
        /// folder, and otherwise the card says what will put it right (#10587).
        /// </summary>
        static void Built(List<Issue> l)
        {
            GeneratedHere.Found f = GeneratedHere.Look();
            if (f == null) return;
            if (!f.FixAsks)
            {
                l.Add(Issue.Of(IssueKind.Generated, f.Problem, null, f.WhatWill, true, f.InVortex));
                return;
            }
            Issue i = Issue.Of(IssueKind.Generated, f.Problem, "Fix asks thornswood.net for the covered one this release names.", LockedWhy(), true);
            i.AskAgain = true;
            l.Add(i);
        }

        /// <summary>
        /// Windows' Skyrim folders still pointed at Thornswood while Skyrim is
        /// not running, and a real folder with its backup beside it (#4698),
        /// which Play refuses until the person keeps one: Fix has no right
        /// answer there, so it is not Fixable.
        /// </summary>
        static void WindowsFolders(List<Issue> l)
        {
            List<string> twice = Swap.BothKept();
            if (twice.Count > 0)
            {
                var pairs = new List<string>();
                foreach (string win in twice) pairs.Add(win + " and " + win + ".st-backup");
                l.Add(Issue.Of(IssueKind.BothFolders,
                    "Two copies of your Skyrim settings and saves are on this PC: " + string.Join("; ", pairs) +
                    ". Either can hold saves the other does not, so the launcher will not choose between them, and Play waits.", null,
                    "Keep the one you want under the name without .st-backup, move the other out of that folder, then press Scan.", true));
            }
            if (!Swap.LeftRedirected() || Checks.GameRunning()) return;
            l.Add(Issue.Of(IssueKind.WindowsFolders, "Windows' Skyrim settings and saves folders are still pointed at Thornswood, though Skyrim is not running, which is what a game that fell over leaves behind.",
                "Fix puts them back.", "Windows would not let go of one of them: restart the PC, then press Fix again.", false));
        }

        /// <summary>A shortcut to this launcher that Icons.Ensure would change.</summary>
        static void Icon(List<Issue> l)
        {
            List<string> off = Icons.OutOfDate();
            if (off.Count == 0) return;
            l.Add(Issue.Of(IssueKind.Icon, "The shortcut icon is out of date: " + Some(off) + ".",
                "Fix points the shortcuts at the current icon, and when that is not enough it asks to restart Explorer so Windows draws them again.",
                "Unpin the launcher from the taskbar and pin it again: Windows keeps its own note of a pinned item, which nothing else can reach.", false));
        }

        /// <summary>The six client runtime files against the record compiled into the launcher.</summary>
        static void Client(List<Issue> l)
        {
            if (ClientRuntime.Recorded().Count == 0 || ClientRuntime.Good()) return;
            l.Add(Issue.Of(IssueKind.Client, "The multiplayer client does not match this build: " + Checks.ClientDetail() + ".",
                "Fix puts the recorded files back, from the kept copies or the installed launcher's package.",
                "Neither had the recorded build: reinstall the launcher from thornswood.net, and send the launcher log to the Discord if it says this again.", true));
        }

        /// <summary>Third-party CEF and Node runtime dependencies under Data\Platform\Distribution (Thornswood Client Runtime).</summary>
        static void Distribution(Config cfg, List<Issue> l)
        {
            List<string> missing = Checks.MissingDistribution(Paths.Game);
            if (missing.Count == 0) return;
            var names = new List<string>(missing.Count);
            foreach (string rel in missing) names.Add(Path.GetFileName(rel));
            bool inStaging = OwnGame.AllInStaging(cfg, missing);
            string what = Count(missing.Count, "of the client runtime dependency files") + " missing from Data\\Platform\\Distribution: " + Some(names) +
                          ". Without them, SkyrimPlatformImpl.dll fails to load.";
            l.Add(Issue.Of(IssueKind.ClientDeps, what,
                inStaging ? "Fix puts " + (missing.Count == 1 ? "it" : "them") + " back from Vortex's own copies." : null,
                "Open Vortex, make sure Thornswood Client Runtime is enabled and installed on the Mods page, press Deploy Mods, then press Scan.", true, true));
        }

        /// <summary>Steam, which the game checks ownership through.</summary>
        static void SteamUp(List<Issue> l)
        {
            if (Checks.SteamRunning()) return;
            l.Add(Issue.Of(IssueKind.Steam, "Steam is not running, and the game checks through it that you own Skyrim.", "Fix starts Steam.",
                "Start Steam yourself, signed in to the account that owns Skyrim, then press Scan.", true));
        }

        /// <summary>The game Thornswood runs is not 1.6.1170, or archives it shares with the Steam copy changed there.</summary>
        static void GameBuild(Config cfg, List<Issue> l)
        {
            if (cfg == null || !Downgrade.Needed(cfg)) return;
            string what = "The Skyrim Thornswood runs is not 1.6.1170, the build the server runs: " + Downgrade.Describe(cfg) + ".";
            if (Downgrade.Busy)
                l.Add(Issue.Of(IssueKind.Skyrim, what, null, "The Downgrade is running; its card on the Play page says how far it has got.", true));
            else
                l.Add(Issue.Of(IssueKind.Skyrim, what,
                    "Fix starts the Downgrade, which asks first: Steam downloads 1.6.1170's own files under your account and they go into Thornswood's own folder. The Steam copy is not changed.",
                    DowngradeNeeds, true));
        }

        // ------------------------------------------------------------ fixing

        /// <summary>
        /// Fix's steps that write files, for the issues in <paramref name="found"/>,
        /// on a pool thread. Everything that writes into the game folder runs
        /// with the folder to itself (OwnGame.Alone), after any refresh or
        /// update under way. What each step did, or why it could not, goes to
        /// <paramref name="say"/>. The Downgrade, making the own folder, the
        /// bring-up-to-date and the update are the shell's, because they ask
        /// something or restart the launcher.
        /// </summary>
        public static void FixOnDisk(Config cfg, List<Issue> found, Action<string> say)
        {
            if (say == null) say = delegate(string m) { };
            var kinds = new HashSet<string>(StringComparer.Ordinal);
            foreach (Issue i in found) if (i.Fixable) kinds.Add(i.Kind);

            if (kinds.Contains(IssueKind.WindowsFolders))
            {
                bool put = false;
                try { put = Swap.Restore(); } catch (Exception ex) { say("Windows' Skyrim folders could not be put back: " + Failure.Say("Upkeep.FixOnDisk, Windows' Skyrim folders", ex)); }
                if (put) say("Windows' Skyrim settings and saves folders are back to normal.");
            }
            if (kinds.Contains(IssueKind.Steam)) StartSteam(say);

            OwnGame.Alone(delegate
            {
                // Restore the installed package before its recipes are read.
                // An older first setup could discard the recipe and other
                // shipped files, so Scan had no MadeFromGame issue yet (#6457).
                bool restored = false;
                if (kinds.Contains(IssueKind.OursLost) && Updater.CanResync(cfg))
                {
                    try
                    {
                        restored = Updater.Resync(cfg, say);
                        if (!restored) say("This launcher has no installed package to put Thornswood's own files back from.");
                    }
                    catch (Exception ex) { say("Thornswood's own files could not be put back: " + Failure.Say("Upkeep.FixOnDisk, the release's files", ex)); }
                }
                // After the package, which records this release's list of them.
                if (restored || kinds.Contains(IssueKind.Locked) || kinds.Contains(IssueKind.Generated))
                {
                    string why = LockedFiles.Fetch(say);
                    if (why.Length > 0) say(why);
                }
                if (kinds.Contains(IssueKind.Lost))
                {
                    try { OwnGame.PutBackLost(cfg, OwnGame.Lost(true).Vortex, say); }
                    catch (Exception ex) { say("Vortex's files could not be put back: " + Failure.Say("Upkeep.FixOnDisk, putting back Vortex's files", ex)); }
                }
                if (kinds.Contains(IssueKind.BuildFiles)) PutBackBuildFiles(say);
                if (restored || kinds.Contains(IssueKind.MadeFromGame))
                {
                    try { string made = MadeFromGame.Ensure(); if (!string.IsNullOrEmpty(made)) say(made); }
                    catch (Exception ex) { say("The files made from your game could not be written: " + Failure.Say("Upkeep.FixOnDisk, the files made from the game", ex)); }
                }
                if (kinds.Contains(IssueKind.ClientDeps))
                {
                    try { OwnGame.RestoreStaged(cfg, Checks.MissingDistribution(Paths.Game), say); }
                    catch (Exception ex) { say("The client runtime dependencies could not be put back: " + Failure.Say("Upkeep.FixOnDisk, client runtime dependencies", ex)); }
                }
                if (kinds.Contains(IssueKind.Client))
                {
                    try { ClientRuntime.Heal(cfg, say); }
                    catch (Exception ex) { say("The client runtime could not be put back: " + Failure.Say("Upkeep.FixOnDisk, the client runtime", ex)); }
                }
                if (kinds.Contains(IssueKind.Plugins) || kinds.Contains(IssueKind.Personal) || kinds.Contains(IssueKind.OwnFolder))
                {
                    try { Verify.Fix(cfg, say, Updater.ReleaseCopy(cfg)); }
                    catch (Exception ex) { say("The plugin list could not be put right: " + Failure.Say("Upkeep.FixOnDisk, the plugin list", ex, "plugins.txt")); }
                }
            }, delegate { say("An update or a bring-up-to-date is writing into the game folder. Fix goes on as soon as that is done."); });

            if (kinds.Contains(IssueKind.Icon))
            {
                int moved = Icons.Ensure(true);
                if (moved > 0) say(moved + (moved == 1 ? " shortcut points" : " shortcuts point") + " at the current icon now.");
            }
        }

        /// <summary>Repair's steps, on what Scan found: the kept files, Thornswood.ini, the shipped settings files, and the mod settings Play writes.</summary>
        static void PutBackBuildFiles(Action<string> say)
        {
            try { int seeded = Keep.Seed(); if (seeded > 0) say("Kept a copy of " + seeded + " of this build's file" + (seeded == 1 ? "" : "s") + " to put back from."); }
            catch (Exception ex) { Swallow.Note("Upkeep.PutBackBuildFiles, Keep.Seed", ex); }
            string back = Keep.PutBack();
            if (!string.IsNullOrEmpty(back)) say(back);
            try { string ini = ThornIni.Ensure(); if (!string.IsNullOrEmpty(ini)) say(ini); }
            catch (Exception ex) { Swallow.Note("Upkeep.PutBackBuildFiles, Thornswood.ini", ex); }
            int cfgs = Swap.PutBackMissingConfigs();
            if (cfgs > 0) say("Put back " + cfgs + " of the settings file" + (cfgs == 1 ? "" : "s") + " this build shipped.");
            // The settings two mods rewrite on the way out, the same write
            // Play makes. Scan does not count those as wrong, because those
            // mods rewrite them at every exit by design and Play writes them
            // back every time; here they are written with the rest.
            try { int rules = Enforce.Apply(); if (rules > 0) say("Put back " + rules + " mod setting" + (rules == 1 ? "" : "s") + " this build holds in place."); }
            catch (Exception ex) { Swallow.Note("Upkeep.PutBackBuildFiles, Enforce", ex); }
        }

        /// <summary>
        /// Starts Steam, in the tray the way it usually runs (-silent), rather
        /// than opening its window over the launcher; through its steam://
        /// link when steam.exe is not where Steam's install says. True when
        /// one of the two was started.
        /// </summary>
        public static bool StartSteam(Action<string> say)
        {
            if (say == null) say = delegate(string m) { };
            string root = "";
            try { root = Steam.Path_() ?? ""; } catch (Exception ex) { Swallow.Note("Upkeep.StartSteam, finding Steam", ex); }
            string exe = root.Length > 0 ? Path.Combine(root, "steam.exe") : "";
            if (exe.Length > 0 && File.Exists(exe))
            {
                try { Process.Start(new ProcessStartInfo(exe, "-silent") { UseShellExecute = false }); say("Started Steam."); return true; }
                catch (Exception ex) { say("steam.exe would not start (" + Failure.Why("Upkeep, starting steam.exe", ex, "steam.exe") + "), so Steam's link is asked instead."); }
            }
            if (Downgrade.AskSteam("steam://open/main", say)) { say("Asked Windows to start Steam."); return true; }
            say("Steam could not be started. Start it yourself.");
            return false;
        }

        // ------------------------------------------------------------ words

        static bool Has(List<string> rels, string name)
        {
            foreach (string r in rels) if (string.Equals(Path.GetFileName(r), name, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        /// <summary>"One of X is" or "N of X are".</summary>
        static string Count(int n, string ofWhat)
        {
            return (n == 1 ? "One " : n.ToString("n0") + " ") + ofWhat + (n == 1 ? " is" : " are");
        }

        /// <summary>The first three, then how many more.</summary>
        static string Some(List<string> items)
        {
            const int show = 3;
            var l = new List<string>();
            for (int i = 0; i < items.Count && i < show; i++) l.Add(items[i]);
            string s = string.Join(", ", l.ToArray());
            return items.Count > show ? s + " and " + (items.Count - show).ToString("n0") + " more" : s;
        }
    }
}
