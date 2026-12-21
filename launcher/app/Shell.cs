using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.NetworkInformation;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Controls.Primitives;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Avalonia.Platform;
using Avalonia.Platform.Storage;
using Avalonia.Styling;
using Avalonia.Threading;
using Avalonia.VisualTree;
using Ellipse = Avalonia.Controls.Shapes.Ellipse;   // not the namespace: Avalonia.Controls.Shapes.Path would collide with System.IO.Path
using AutomationProperties = Avalonia.Automation.AutomationProperties;   // the name a screen reader says (#4329), without the rest of that namespace

namespace Thornswood
{
    /// <summary>
    /// The launcher itself: Main, the window, every button, and the Play
    /// sequence. The window is MainWindow.axaml, compiled with the launcher,
    /// and holds no logic of its own: Run makes it, Bind takes the named
    /// controls from its generated fields and Wire attaches every handler. So
    /// this is one static class, not a Window subclass, split across Shell.cs
    /// and every other file that declares partial class Shell.
    ///
    /// launcher\app\ARCHITECTURE.md walks through it: the startup order, what
    /// each of the other classes owns on disk, and every step between the
    /// Play button and the game starting, with the file and line of each.
    /// Whoever changes one of those steps changes that page in the same pull
    /// request; launcher\tests\test-architecture.js fails when the page names a step
    /// that is gone or out of order.
    /// </summary>
    static partial class Shell
    {
        // The compiled window (MainWindow.axaml). Its named controls are
        // generated fields, so win.BtnPlay and the rest are checked when the
        // launcher is built.
        static MainWindow win;
        static Config cfg;
        static bool playing;
        // An update waiting means this build no longer matches what the
        // server expects. Playing anyway is how someone gets turned away at
        // the door, or worse, gets in with a different mod list.
        /*
          Play starts blocked, not allowed, and reads CHECKING until the
          launcher's channel on GitHub has answered once (updateAnswered).
          Decided by Patrick on 20 September: nobody plays on a build that is
          not known to be current. An answer with a newer launcher keeps Play
          shut (UPDATE FIRST) until it is in.

          Patrick, 11 Nov 2026 (#5608): "the updates should not be held on
          thornswood.net or the VPS but on GitHub, this should block play but
          not updates". The update check asks GitHub alone. A check GitHub
          does not answer no longer holds Play: the site is what holds Play,
          and it lets in only the launchers its channel names (the join pass),
          so a launcher behind is turned away there, and one that is current
          is not kept out because GitHub had a bad minute. The old update
          feed's hold and its word above Play went with the feed.
        */
        static bool updatePending = true;
        static bool updateAnswered;
        // When this session's game started: on the monotonic clock (a
        // Stopwatch timestamp) for how long it ran, and as a UTC instant for
        // the crash log written since (#4954). Local time jumps an hour when
        // the clocks change, so a span timed on it was an hour off.
        static long playStartedAt;
        static DateTime playStartedUtc;
        // When the last session's game closed, for PlayPressedBy (#2215);
        // a Stopwatch timestamp, 0 before any has.
        static long gameClosedAt;
        // The last key that went down on this window, for PlayPressedBy.
        static Key lastKeyDown = Key.None;
        static long lastKeyDownAt;
        static KeyModifiers lastKeyModifiers = KeyModifiers.None;
        // What was used last on this window: "mouse", "keyboard", "pen" or
        // "touch", or null while nothing has been. Avalonia keeps no record of
        // the last input device, so Wire notes it on the way in.
        static string lastInput;
        // Whether the mouse's left button went down on this window and has not
        // come up yet.
        static bool leftButtonDown;

        static DispatcherTimer timer;

        // The character bar (charBar, charRow, txtCharNote, charPickerOpen)
        // went on 20 September; the person picks at the game's main menu.
        // This is who they picked, read out of the plugin's choice file while
        // the game runs, and 0 until they have.
        static int chosenId;

        static TextBlock txtServer, txtPing, txtStatus, txtStatusRight, txtVersion, txtBuildLine,
                         txtUpdateTitle, txtUpdateNote,
                         txtPageTitle, txtHeroLine, txtVerifyTitle,
                         txtDisplayNote,
                         txtReadyTitle;
        static Ellipse dotServer, dotVerify, dotReady;
        static StackPanel statusList, themeRow, themeEditor, pathRows, displayModeRow, quickKeys;
        // Glass cards on Play (round seven); only IsVisible is touched.
        static Control firstRunCard, quickKeysCard;
        // Play hero stats strip: three equal columns (Played / Sessions / Last played).
        static UniformGrid statRow;
        // GalleryCard is the backdrop controls at the foot of Play.
        static Control galleryCard;
        // The two picture layers of the backdrop, so one fades into the next.
        static GalleryPicture galleryImage, galleryImageNext; static TextBlock galleryBy;
        // The pictures /api/public is showing and where the card is in turning
        // through them. Null until the feed has answered with at least one.
        static List<Gallery.Shot> galleryShots, galleryApproved;
        static int galleryAt = -1;
        static DispatcherTimer galleryTimer;
        // Gallery page tools (#731). Play keeps the rotating spotlight only.
        // galleryWho is what /api/gallery/who answered at start up, null until
        // it has; galleryReporting is the picture an open report on the Gallery
        // page is about.
        static Gallery.Who galleryWho;
        static Gallery.Shot galleryReporting;
        static List<string> galleryChosenPaths = new List<string>();
        static Button btnGalleryChoose, btnGallerySend, btnGalleryRefresh,
                      btnGalleryReportSend, btnGalleryReportCancel;
        static ComboBox boxGalleryBy, boxGalleryReason;
        static TextBox boxGalleryNote, boxGalleryWhy;
        static string galleryAccount;
        static bool galleryLoading, gallerySending;
        static List<Gallery.Pending> galleryPending, galleryMine;
        static string galleryPendingError = "";
        // Each chosen picture's own description, by its path (#4575): the
        // picture's alt text on the site, typed in its row on the Gallery page.
        static readonly Dictionary<string, string> galleryAlts = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        static TextBlock txtGalleryChosen, txtGalleryPageSaid,
                         txtGalleryApprovedEmpty;
        static Control galleryPageReportRow;
        static Border galleryDrop;
        static StackPanel galleryChosenList;
        static WrapPanel galleryApprovedList;
        static ComboBox boxResolution, boxFrameLimit;
        static CheckBox chkAutoUpdate, chkVSync, chkKeepOpen, chkLockRes;
        static CheckBox chkCrashSnapshots; static TextBlock txtCrashFolder; static Button btnCrashFolder;
        static CheckBox chkMusic; static Slider sldMusic; static TextBlock txtMusic;
        static CheckBox chkDeleteMods;
        static Button btnUninstall;
        static Button btnServerMain, btnServerDev, btnCheckDiagnostics;
        static TextBlock txtBrandSmall, txtBrandBig;
        // The realm list's rows: the ping (Meta) and how many are awake, each
        // in a column of its own (round seven).
        static TextBlock txtServerMainMeta, txtServerDevMeta, txtServerMainAwake, txtServerDevAwake;
        static Ellipse dotServerMain, dotServerDev, radioServerMain, radioServerDev;
        static Control tagDevStaff;
        static StackPanel readyList;
        static TextBlock txtPlayWhy;
        static string awakeOtherText = "";
        // Per-server chip lines for the dropdown (Main and Dev each once).
        static string pingMainText = "";
        static string pingDevText = "";
        static string awakeMainText = "";
        static string awakeDevText = "";
        static string dotMainKey = "Faint";
        static string dotDevKey = "Faint";
        static Border updateBar;
        static Border downgradeBar;
        static TextBlock txtDowngradeNote, txtDowngradeTitle;
        static Button btnDowngrade;
        static ProgressBar prgDowngrade;
        static Button buttonDiscord;
        static Button buttonDiscordOut;
        static TextBlock labelDiscord;
        static Ellipse discordAvatar;
        static Button btnPlay, btnUpdate, btnMin, btnMax, btnClose,
                      btnCheckNow, btnFolder, btnOpenLog,
                      btnIcons, btnScan, btnFix, btnInstallNow, btnSaveDisplay,
                      btnQuitGame;
        static Button[] navButtons;
        static Control[] pages;

        // What Velo.LeaveCurrentFolder said, for launcher.log (#6129).
        static string leftCurrentFolder;

        [STAThread]
        static void Main(string[] args)
        {
            // Velopack first (#4825): when it runs the exe about an install, an
            // update or an uninstall, this answers and the process ends here.
            Velo.Start(args, Uninstall.FromVelopack);
            // Out of the folder an update moves aside, before anything is
            // started from here (#6129). Said in launcher.log once it is open.
            leftCurrentFolder = Velo.LeaveCurrentFolder();

            // PerMonitorV2 is in the application manifest (#463), and Avalonia
            // rescales on WM_DPICHANGED by itself; WindowFit keeps the window
            // inside the work area when the scale changes.
            bool fresh;
            using (var mutex = new Mutex(true, MutexName(args), out fresh))
            {
                // A second copy used to return here in silence, which from the
                // outside is indistinguishable from the launcher being broken:
                // you double click it, nothing happens, forever. Usually it is
                // a copy that crashed without releasing the mutex, or one
                // sitting behind another window.
                if (!fresh)
                {
                    try
                    {
                        var mine = System.Diagnostics.Process.GetCurrentProcess();
                        foreach (var p in System.Diagnostics.Process.GetProcessesByName(mine.ProcessName))
                        {
                            if (p.Id == mine.Id) continue;
                            if (p.MainWindowHandle != IntPtr.Zero)
                            {
                                // There is a real window somewhere. Say so
                                // rather than doing nothing at all.
                                Ask.Tell(
                                    "Thornswood is already open.\n\nLook for it in the taskbar. " +
                                    "If you cannot find it, end Thornswood.exe in Task Manager and try again.",
                                    "Thornswood", Ask.Icon.Info);
                                return;
                            }
                        }
                        Ask.Tell(
                            "Another copy of Thornswood is running but has no window, which means " +
                            "it did not shut down properly last time.\n\nOpen Task Manager, end " +
                            "every Thornswood.exe, then start it again.",
                            "Thornswood", Ask.Icon.Warning);
                    }
                    catch (Exception ex) { Swallow.Note("Shell.Main", ex); }
                    return;
                }

                try { Run(args); }
                catch (Exception ex)
                {
                    // Into the log as well as onto the screen. A message box
                    // gets closed and then nobody can say what it said, and
                    // "it will not open" is not something anybody can act on.
                    //
                    // The install's own log, Root\Profile\launcher.log. This
                    // used to make Paths again first with no root given,
                    // which set Root to the folder above the exe's: under Velopack that is
                    // %LocalAppData%\Thornswood, which has no Profile, so the
                    // line was refused and the crash of 2 Nov is in no log on
                    // the machine it happened on. Paths is made only when Run
                    // did not get that far, and then from the recorded install.
                    if (Paths.Root == null)
                    {
                        try { Paths.Init(Velo.InstallRoot); }
                        catch (Exception initEx) { Swallow.Note("Shell.Main, paths", initEx); }
                    }
                    Action<string> log = delegate (string line) { LauncherLog.Line(line); };
                    log("COULD NOT START: " + ex.ToString());
                    // The update check is otherwise asked from the window, so a
                    // launcher that cannot open its window asks here, unless the
                    // window's own check already put one by (Velo.Staged).
                    string update = Velo.Staged
                        ? "A newer launcher was already downloaded and checked."
                        : Updater.AfterFailedStart(cfg, log);
                    log(update);
                    // With a newer launcher waiting, no message box: it would
                    // hold this process open, and the newer launcher goes in
                    // only once this process has ended (ExitApply, below). On
                    // 2 Nov the box stood open while the fix sat downloaded
                    // behind it, and the setup run over it threw the fix away.
                    // So the newer one goes in now and starts by itself, and
                    // the box is for a start that nothing newer can mend.
                    if (!Velo.Staged)
                        Ask.Tell(update + Environment.NewLine + Environment.NewLine + ex.ToString(), "Thornswood could not start", Ask.Icon.Error);
                }
            }

            // The very last thing: an update downloaded and checked while the
            // launcher ran goes in now that the window has closed, everything
            // it put back is back and the lock is let go (Velo.ExitApply).
            HandOverUpdate(Velo.StagedVersion);
            Velo.ExitApply();
        }

        /// <summary>
        /// The single-instance lock, one per install. It used to be one name
        /// for every copy on the machine, which was right when there was one
        /// copy. The dev build lives in its own folder beside the main one and
        /// both may be open at once, so the folder is part of the name: the
        /// install's (Velo.InstallRoot), else the one given with -root, else
        /// the folder above the exe's, as Run picks it for Paths.Init.
        /// </summary>
        static string MutexName(string[] args)
        {
            string root = null;
            try
            {
                root = Velo.InstallRoot;
                if (string.IsNullOrEmpty(root))
                    for (int i = 0; i < args.Length - 1; i++)
                        if (args[i].Equals("-root", StringComparison.OrdinalIgnoreCase)) root = args[i + 1];
                if (string.IsNullOrEmpty(root))
                    root = Path.GetDirectoryName(Path.GetDirectoryName(Environment.ProcessPath));
                root = Path.GetFullPath(root).TrimEnd('\\').ToLowerInvariant();
            }
            catch { root = ""; }
            uint h = 2166136261;
            foreach (char c in root) { h ^= c; h *= 16777619; }
            return "ThornswoodLauncher-" + h.ToString("x8");
        }

        /// <summary>
        /// Windows sent us here from Installed apps, so open on the page that
        /// does it. The entry in Settings points at this rather than deleting
        /// anything itself, because the uninstall asks two questions that
        /// matter and puts the Windows Skyrim folders back first.
        /// </summary>
        static bool askedToUninstall;

        /// <summary>
        /// How long the mod check on the way in took, for the start line
        /// (LogStartTime). -1 until it has run.
        /// </summary>
        static double startScanSeconds = -1;

        /// <summary>
        /// One line in launcher.log once the window has drawn: how long after
        /// Windows started the process, and how much of that the mod check
        /// on the way in took (#3534). Nothing measured the launcher's start
        /// before, so the weekly review had no number for it. The line goes to
        /// the site with the session's launcher.log like every other line, and
        /// scripts\vps\Read-LauncherStarts.ps1 totals a week of them on the box.
        /// Its words are what that script reads: change both together.
        /// </summary>
        static void LogStartTime()
        {
            double window;
            using (var me = Process.GetCurrentProcess())
                window = (DateTime.UtcNow - me.StartTime.ToUniversalTime()).TotalSeconds;
            var inv = System.Globalization.CultureInfo.InvariantCulture;
            LogOnly("Launcher start: the window was on screen " + window.ToString("F1", inv) + " s after the launcher started" +
                    (startScanSeconds >= 0 ? ", " + startScanSeconds.ToString("F1", inv) + " s of it the mod check" : "") +
                    ", on launcher " + Updater.Version + ".");
            if (leftCurrentFolder != null) LogOnly(leftCurrentFolder);
        }

        static void Run(string[] args)
        {
            string root = null;
            for (int i = 0; i < args.Length - 1; i++)
                if (args[i].Equals("-root", StringComparison.OrdinalIgnoreCase)) root = args[i + 1];
            for (int i = 0; i < args.Length; i++)
                if (args[i].Equals("-uninstall", StringComparison.OrdinalIgnoreCase)) askedToUninstall = true;

            // Avalonia first: the terms window below and the uninstall are
            // Avalonia windows, and no window can be made before the platform
            // is set up. The launcher runs its own message loop at the end of
            // Run, until its window closes.
            AppBuilder.Configure<App>().UsePlatformDetect().SetupWithoutStarting();

            // Where Thornswood is: the folder the install recorded (Velo.
            // InstallRoot), else the one given with -root, else the folder
            // above the exe's, which is a launcher built into a test root
            // (Paths.Init), the same order as the lock in MutexName.
            //
            // The first start after Velopack's Setup.exe put the launcher down
            // is the install (#4824): Velopack installed it, no folder is
            // recorded and none was given, so the install window asks where
            // and puts Thornswood there. Closed without installing, the
            // launcher ends. After success, setup keeps its next steps on
            // screen until it is closed, then hands the folder to the launcher
            // and stays up, saying what the launcher is doing, until the
            // launcher's own window is shown (#7152).
            // Somebody sent here by Windows Settings to
            // uninstall is not asked to install.
            string recorded = Velo.InstallRoot;
            // A launcher from before Velopack handed its folder over and ran
            // this setup (InstallPlace.TakeHandover, launcher\move): that
            // folder is the install, already made, and nothing is asked.
            if (recorded == null && root == null && Velo.Installed && !askedToUninstall) recorded = InstallPlace.TakeHandover();
            if (recorded != null) root = recorded;
            else if (root == null && Velo.Installed && !askedToUninstall)
            {
                RunSetup(new InstallWindow(), RunLauncher);
                return;
            }

            RunLauncher(root);
        }

        // First startup has no launcher loop yet. Wait for Close and only
        // hand off when setup returned an installed root. The install window
        // stays up through the hand-off, saying what the launcher is doing,
        // until RunLauncher has its own window on screen (#7152); if the
        // launcher ends before that, it goes here.
        static void RunSetup(InstallWindow installing, Action<string> openLauncher)
        {
            installing.Show();
            string installed = Pump(installing.Done);
            if (installed == null) return;
            handedOver = installing;
            try { openLauncher(installed); }
            finally
            {
                handedOver = null;
                installing.LetGo();
            }
        }

        /// <summary>
        /// The install window RunSetup handed the folder over from, still on
        /// screen while RunLauncher fetches the settings and draws its own
        /// window (#7152). Null on any other start.
        /// </summary>
        static InstallWindow handedOver;

        static void RunLauncher(string root)
        {
            InstallWindow setup = handedOver;
            Paths.Init(root);
            // Discord.cs keeps the ticket beside launcher.log rather than in
            // config.json, so a config that gets copied between machines does
            // not carry somebody else's account with it. Set here, the moment
            // Profile is known, because the settings fetch below already asks
            // whether this copy is linked (Discord.Folder says what asking
            // before this did).
            Discord.Folder = Paths.ProfileDir;
            // The log and the support zips are kept for LocalKeep.Days days on
            // this PC, and the privacy page says so (#3679). Here, inside this
            // install's mutex and before anything else in it writes the log.
            LocalKeep.Tidy(DateTime.Now);
            // Profile\accepted.json is the install window's record of the terms,
            // the privacy policy and the rules (issue #1009). An install made
            // before that has no file. Play waits for the acceptance check;
            // the rest of the launcher remains available.
            termsAccepted = false;
            cfg = Config.Load(Paths.CfgFile);
            Stats.Load();
            Keep.BuildName = cfg.BuildName;
            Icons.BuildName = cfg.BuildName;
            Icons.Dev = cfg.IsDev;
            Art.Dev = cfg.IsDev;
            Discord.Channel = cfg.Channel;
            // The person's launcher choices are kept with their Discord account
            // (#5939), so they come down before the window is drawn in them.
            // Four seconds at most: the window waits on it, and a window says
            // so meanwhile (TakeSettings, #7152, #8483).
            string tookSettings = null;
            Config.Saved = YourSettings.Noted;
            try { tookSettings = Pump(TakeSettings(setup, () => YourSettings.TakeLauncher(cfg, 4000), Discord.Linked)); }
            catch (Exception ex) { Swallow.Note("Shell.Run, the launcher's choices from the site", ex); }

            win = new MainWindow();

            Bind();
            Themes.Apply(win, Themes.Resolve(cfg.Theme, cfg.CustomColors, cfg.CustomLight));
            Wire();
            BuildThemeRow();
            BuildThemeEditor();
            BuildDisplay();
            BuildStatRow();
            BuildPathRows();

            // Windows Settings sends people here with -uninstall. The window
            // and the Settings page above are what the uninstall is made of;
            // everything below is a launcher starting up to play, and none of
            // it belongs on the way out. ShellUninstall.cs says what still runs.
            if (askedToUninstall) { OpenForUninstall(); return; }

            RefreshDiscord();
            // Linked tickets from before the site sent avatar still need a hash.
            // Join answers with it; paint once it lands so the sidebar is not stuck on Clyde.
            PullDiscordAvatarIfNeeded();
            ShowPage(PagePlay);

            // And put Thornswood in Installed apps, or bring the entry up to
            // date. Done here rather than in the installer so that every
            // install that already exists gets one on its next launch.
            try { Register.Ensure(cfg); } catch (Exception ex) { Swallow.Note("Shell.Run", ex); }

            // So the session report can run the readiness checks against the
            // same config this launcher is using, without reaching in here.
            try { Discord.UseConfig(cfg); } catch (Exception ex) { Swallow.Note("Shell.Run", ex); }

            // The client settings file, made here if this install has none.
            // Nothing ships it, the client does not create it, and without it
            // a character cannot be chosen. From startup, so the log says so
            // before Play or a character choice can trip over its absence.
            try { AutoJoin.Ensure(Log); } catch (Exception ex) { Swallow.Note("Shell.Run", ex); }

            // A launcher killed mid-session and opened again finds the game
            // still up. Taking the redirect off now would send the rest of
            // that session's settings and saves into the real Windows folders,
            // and putting other servers' plugins back would hand them to
            // SkyrimPlatform while it is loading them. So the session is picked
            // up where it was, and the two second tick does all of it properly
            // once the game has actually closed.
            playing = Checks.GameStillRunning();
            if (playing)
            {
                Discord.ResumePendingSession();
                // Only the part of the session this launcher can see is
                // counted. Stats.StartedPlaying already ran in the instance
                // that started the game, so it is not run again here.
                playStartedAt = Stopwatch.GetTimestamp();
                playStartedUtc = DateTime.UtcNow;
                btnPlay.Content = "RUNNING";
                Log("Skyrim is still running, so this session is taken over rather than pulled apart under it. Your Windows folders stay pointed at this build until the game closes.");
                int holding = 0;
                try { holding = Hold.Take(PresenceLog); } catch (Exception ex) { Swallow.Note("Shell.Run, dispose", ex); }
                if (holding > 0) Log("Holding " + holding + " of " + cfg.BuildName + "'s game files again, so nothing else can change them under the running game.");
            }
            else
            {
                // Recover logs from an ended game before a new game can
                // truncate them. A running game sends its final logs at close.
                sessionLogCapture = Task.Run(() => Discord.CapturePendingLogs());
                Begin(SendCapturedSessionLogs(sessionLogCapture));
                if (Swap.Restore()) Log("Cleaned up a redirect left behind by a crash.");
                Keep.TakeNote();
            }
            try { string leak = Leaks.Clean(cfg); if (leak != null) Log(leak); } catch (Exception ex) { Swallow.Note("Shell.Run", ex); }
            if (tookSettings != null) Log(tookSettings);
            // Once the own folder is made, Thornswood's files come out of the Steam copy, once (OwnGameClean.cs, #1226). Off the window's thread: it deletes.
            ThreadPool.QueueUserWorkItem(delegate
            {
                string cleaned = null;
                try { cleaned = OwnGame.CleanSteamCopy(cfg); } catch (Exception ex) { Swallow.Note("Shell.Run, taking Thornswood's files out of the Steam copy", ex); }
                if (cleaned == null) return;
                try { Dispatcher.UIThread.Post((Action)delegate { Log(cleaned); }); } catch (Exception ex) { Swallow.Note("Shell.Run, saying what came out of the Steam copy", ex); }
            });
            try { string ini = ThornIni.Ensure(); if (ini != null) Log(ini); } catch (Exception ex) { Swallow.Note("Shell.Run", ex); }
            // Steam's Updates setting for the Steam copy of Skyrim: logged, and set when it does not hold the version (ShellSteamUpdates.cs, #493), only until the own folder is made (#1226).
            try { if (SteamUpdates.LooksAtStart(!Paths.Collection, Downgrade.Needed(cfg))) HoldSteamUpdatesOnStart(); } catch (Exception ex) { Swallow.Note("Shell.Run, Steam's Updates setting", ex); }
            {
                int parked = playing ? 0 : Keep.Unpark();
                if (parked > 0) Log("Put back " + parked + " parked " + (parked == 1 ? "plugin" : "plugins") + " from another server or build left behind by the last session.");
                // Packs go in before the launcher updates itself, so the first
                // launcher with Keep finds files it never saw arrive.
                int seeded = Keep.Seed();
                if (seeded > 0) Log("Kept " + seeded + " of " + cfg.BuildName + "'s own game files from earlier updates, to put back if another server or build changes them.");
            }

            // Same check the Play button does, run on the way in as well, so
            // somebody who changed monitor sees it corrected before they get
            // as far as pressing anything.
            if (!cfg.LockResolution)
            {
                string failed;
                string res = Display.MatchScreen(out failed);
                if (res != null) Log("Set the game to " + res + " to match your screen.");
                if (failed != null) Log(failed);
            }

            // The shortcut points at whatever icon file the last build wrote,
            // and an update brings a new one. Quiet unless it actually had to
            // move something. A launcher that changed since the last pass (an
            // update, a rebuild) rewrites the icons even when the path string
            // did not change (Icons.Due), so blank desktop icons do not stick
            // until someone opens Settings.
            ThreadPool.QueueUserWorkItem(delegate
            {
                int moved = 0;
                try { moved = Icons.Ensure(); } catch (Exception ex) { Swallow.Note("Shell.Run", ex); }
                if (moved > 0)
                    Dispatcher.UIThread.Post((Action)delegate { Log("Shortcut icon brought up to date."); });
            });

            // Chars.Adopt and Chars.Sync ran here until 20 September. Adopt
            // made the two slot folders on every start; Sync asked the voice
            // service which characters this Steam account owned, off the UI
            // thread, and always came back with nothing, because that route
            // wants the server secret and the launcher never sent one. The
            // list is kept by the site under the Discord account (#5938) and
            // the person picks at the game's main menu now.
            // Off the window's thread. Ending a stuck game waits on it, and at
            // this point the window has not even been shown yet.
            ThreadPool.QueueUserWorkItem(delegate
            {
                string said = null;
                try { said = ClearLeftovers(); } catch (Exception ex) { Swallow.Note("Shell.Run", ex); }
                if (string.IsNullOrEmpty(said)) return;
                try { Dispatcher.UIThread.Post((Action)delegate { Log(said); DrawStatus(); }); } catch (Exception ex) { Swallow.Note("Shell.Run", ex); }
            });

            // The installer unpacks into Thornswood-setup at the root of the
            // drive and nothing has ever deleted it, so a folder of leftovers
            // has been sitting on every machine that installed this, somewhere
            // nobody would think to look. Clearing it here means the space
            // comes back on the next start rather than only if somebody
            // uninstalls. Off the UI thread, because it is a recursive delete.
            ThreadPool.QueueUserWorkItem(delegate
            {
                long freed = 0;
                try { freed = Uninstall.DropScratch(null); } catch (Exception ex) { Swallow.Note("Shell.Run", ex); }
                if (freed <= 0) return;
                try
                {
                    Dispatcher.UIThread.Post((Action)delegate
                    {
                        Log("Cleared " + (freed / (1024 * 1024)) +
                            " MB the installer left behind on your drive.");
                    });
                }
                catch (Exception ex) { Swallow.Note("Shell.Run", ex); }
            });

            // Scan asks the server for its plugin list. The server having a bad
            // night is not a reason for the launcher to stop halfway through
            // starting, with the window built and nothing on it.
            var scanClock = Stopwatch.StartNew();
            try { RunScan(); }
            catch (Exception ex) { Log("Could not check the mod list on the way in: " + Failure.Say("Shell.Run, the mod list on the way in", ex)); }
            startScanSeconds = scanClock.Elapsed.TotalSeconds;
            if (DrawStatus()) Log("Ready."); else Log("Something needs attention before you can play.");
            // Nobody should have to press anything to get a client file back.
            // This does nothing at all when the six are the recorded build,
            // which is every start but the one that needed it.
            HealClientBackground();
            AutoDisplayOnce();
            StartPing();
            StartGallery();
            WirePlayPauses();
            // Always: config.json cannot switch the check off (#937), and Play
            // reads CHECKING until GitHub has answered or could not be asked.
            ThreadPool.QueueUserWorkItem(delegate { CheckUpdatesBackground(false); });
            StartLauncherPoll();

            // Chat and queue tokens use the bridge as soon as Skyrim launches.
            // Native audio waits for the game to choose a character.
            Voice.Start(delegate (string m) { Log(m); }, cfg);

            // The theme starts once the window is on screen: ApplicationIdle
            // is after the first frame, so the track never holds the window
            // back. It plays from this process (MenuMusic.cs, #3207).
            Dispatcher.UIThread.Post(new Action(StartMenuMusic), DispatcherPriority.ApplicationIdle);

            // The rest of an update to the launcher itself, once its window is
            // up. Velopack started this launcher straight after putting the
            // update in (Velo.Restarted), so the shortcut icons are redrawn,
            // which is when blank ones show up, and the same Fix Install an
            // update that needs no restart runs follows (#3201), after the
            // icon pass so the two never race.
            win.ContentRendered += delegate
            {
                try { LogStartTime(); } catch (Exception ex) { Swallow.Note("Shell.Run, saying how long the start took", ex); }
                try { SayHandedUpdate(); } catch (Exception ex) { Swallow.Note("Shell.Run, the update the last launcher handed over", ex); }
                if (Velo.Restarted)
                    ThreadPool.QueueUserWorkItem(delegate
                    {
                        int moved = 0;
                        try { moved = Icons.Ensure(true); } catch (Exception ex) { Swallow.Note("Shell.Run, refreshing shortcut icons after the update", ex); }
                        if (moved > 0)
                            try { Dispatcher.UIThread.Post((Action)delegate { Log("Shortcut icon brought up to date after the update."); }); } catch (Exception ex) { Swallow.Note("Shell.Run, saying shortcut icons were refreshed", ex); }
                        // Not without a folder of our own, where the offer to
                        // make one (OwnGameAtStart) is the thing to answer first.
                        if (!Paths.Collection)
                            try { Dispatcher.UIThread.Post((Action)delegate { RunFix(true); }); } catch (Exception ex) { Swallow.Note("Shell.Run, the scan after the launcher update", ex); }
                    });
                // Message boxes belong to the window from here on, so they
                // stay in front of it and keep it from being used meanwhile.
                try { Ask.Owner = win.TryGetPlatformHandle().Handle; } catch (Exception ex) { Swallow.Note("Shell.Run, giving message boxes the window", ex); }
                // And from here on they are drawn in it, in its colours (round
                // seven, R188); Windows' own still shows where this cannot.
                try { AskBox.Attach(win, win.AskLayer, win.LookBody, new AskBox.Look()); } catch (Exception ex) { Swallow.Note("Shell.Run, the launcher's own message box", ex); }
            };

            // Inside the screen at any display scale, before it is centred (#463).
            try { WindowFit.Keep(win); } catch (Exception ex) { Swallow.Note("Shell.Run, fitting the window to the screen", ex); }
            CentreOnMainScreen();

            /*
              The launcher's life is this window's, and no other window's.

              The application used to close when the LAST window closed. The
              voice host was a real Window that was deliberately never shown,
              so the launcher window closing left the message loop running
              against an invisible window: no UI, process alive, and the
              ThornswoodLauncher mutex still held. Every later launch then hit
              "if (!fresh) return" and vanished without a word, which reads as
              the launcher simply refusing to open.

              So the loop at the end of Run runs until this window has closed
              and then stops, whatever else is open, which is what anyone
              closing it means. What has to be let go on the way out is let go
              after the loop.
            */
            var closed = new CancellationTokenSource();
            win.Closed += delegate { closed.Cancel(); };

            // A fault on the launcher's own thread used to take the window
            // down with no line in the log, or leave it standing and deaf.
            // Now the fault is written down, stack and all, and the launcher
            // stays up. A button that failed once is better than no launcher,
            // and the log line is the only evidence anyone will have.
            Dispatcher.UIThread.UnhandledException += delegate (object faultSender, DispatcherUnhandledExceptionEventArgs fault)
            {
                try { Log("Fault on the launcher's own thread: " + fault.Exception.GetType().Name + ": " + fault.Exception.Message); } catch (Exception ex) { Swallow.Note("Shell.Run", ex); }
                LauncherLog.Text(fault.Exception.ToString() + Environment.NewLine);
                // The launcher is native code with no symbols on the customer's
                // machine, so each frame is also written as its method and its
                // offset into the exe. The pdb the native build writes, kept on
                // the shipping machine, maps that offset to a source line
                // (issue #462) without shipping symbols.
                try
                {
                    StackTrace st = new StackTrace(fault.Exception, false);
                    StringBuilder at = new StringBuilder();
                    at.AppendLine("Native offsets:");
                    for (int fi = 0; fi < st.FrameCount; fi++)
                    {
                        StackFrame fr = st.GetFrame(fi);
                        if (fr == null) continue;
                        string name = "?";
                        DiagnosticMethodInfo mi = DiagnosticMethodInfo.Create(fr);
                        if (mi != null)
                            name = string.IsNullOrEmpty(mi.DeclaringTypeName) ? mi.Name : mi.DeclaringTypeName + "." + mi.Name;
                        long ip = fr.GetNativeIP().ToInt64(), image = fr.GetNativeImageBase().ToInt64();
                        at.Append("  ");
                        at.Append(name);
                        at.Append(ip != 0 && image != 0 ? " +0x" + (ip - image).ToString("x8") : " (no native offset)");
                        at.AppendLine();
                    }
                    LauncherLog.Text(at.ToString());
                }
                catch (Exception atEx) { Swallow.Note("Shell.UnhandledException, native offsets", atEx); }
                fault.Handled = true;
            };
            StartStallWatch();
            win.Show();
            if (!askedToUninstall) CheckTerms();
            // The install or start window stayed up until now, saying what
            // the launcher was doing (#7152, #8483).
            OwnWindowUp();
            Dispatcher.UIThread.MainLoop(closed.Token);

            StopLauncherPoll(); Voice.Stop(); try { Presence.Stop(); } catch (Exception ex) { Swallow.Note("Shell.Run, dispose", ex); } try { Hold.Release(); } catch (Exception ex) { Swallow.Note("Shell.Run, dispose", ex); }
        }

        /// <summary>
        /// True once Quit has been asked for: the window then closes without
        /// asking anything, the way the launcher always closed when it ended
        /// itself (after an uninstall, or a changed page that was declined).
        /// </summary>
        static bool quitting;

        /// <summary>
        /// Ends the launcher: the window's Closing handler puts things back
        /// as it does when somebody closes the window, without its questions,
        /// and then the loop at the end of Run stops.
        /// </summary>
        internal static void Quit()
        {
            quitting = true;
            if (win != null) win.Close();
        }


        /// <summary>
        /// Centres the window on the primary monitor's work area. Centring on
        /// the whole desktop puts it in the gap between two monitors. The
        /// primary monitor's work area is what people mean by the middle of
        /// their screen, and it already excludes the taskbar.
        /// </summary>
        static void CentreOnMainScreen()
        {
            try
            {
                Screen main = win.Screens.Primary;
                if (main == null) return;
                double scale = main.Scaling > 0 ? main.Scaling : 1;
                PixelRect work = main.WorkingArea;
                double w = win.Width, h = win.Height;
                if (double.IsNaN(w) || w <= 0) w = win.Bounds.Width;
                if (double.IsNaN(h) || h <= 0) h = win.Bounds.Height;

                int pw = (int)Math.Round(w * scale), ph = (int)Math.Round(h * scale);
                win.Position = new PixelPoint(work.X + Math.Max(0, (work.Width - pw) / 2),
                                              work.Y + Math.Max(0, (work.Height - ph) / 2));
            }
            catch (Exception ex) { Swallow.Note("Shell.CentreOnMainScreen", ex); }   // a bad monitor layout is not worth refusing to start over
        }

        static void Bind()
        {
            txtServer = win.TxtServer; txtPing = win.TxtPing;
            txtStatus = win.TxtStatus; txtStatusRight = win.TxtStatusRight;
            txtVersion = win.TxtVersion; txtBuildLine = win.TxtBuildLine;
            txtUpdateTitle = win.TxtUpdateTitle; txtUpdateNote = win.TxtUpdateNote;
            txtPageTitle = win.TxtPageTitle; txtHeroLine = win.TxtHeroLine;
            txtVerifyTitle = win.TxtVerifyTitle;
            txtDisplayNote = win.TxtDisplayNote;
            newsList = win.NewsList; statRow = win.StatRow;
            displayModeRow = win.DisplayModeRow;
            boxResolution = win.BoxResolution; boxFrameLimit = win.BoxFrameLimit;
            chkVSync = win.ChkVSync; chkKeepOpen = win.ChkKeepOpen;
            btnSaveDisplay = win.BtnSaveDisplay;
            btnQuitGame = win.BtnQuitGame;
            chkLockRes = win.ChkLockRes;
            chkCrashSnapshots = win.ChkCrashSnapshots; txtCrashFolder = win.TxtCrashFolder;
            btnCrashFolder = win.BtnCrashFolder;
            chkMusic = win.ChkMusic; sldMusic = win.SldMusic; txtMusic = win.TxtMusic;
            dotServer = win.DotServer; dotVerify = win.DotVerify;
            dotReady = win.DotReady;
            txtReadyTitle = win.TxtReadyTitle;
            statusList = win.StatusList;
            themeRow = win.ThemeRow; themeEditor = win.ThemeEditor;
            pathRows = win.PathRows;
            chkAutoUpdate = win.ChkAutoUpdate;
            updateBar = win.UpdateBar;
            downgradeBar = win.DowngradeBar; txtDowngradeNote = win.TxtDowngradeNote; btnDowngrade = win.BtnDowngrade;
            prgDowngrade = win.PrgDowngrade;
            txtDowngradeTitle = win.TxtDowngradeTitle;

            btnPlay = win.BtnPlay; txtPlayWhy = win.TxtPlayWhy;
            btnUpdate = win.BtnUpdate; btnMin = win.BtnMin; btnMax = win.BtnMax;
            btnClose = win.BtnClose;
            btnCheckNow = win.BtnCheckNow; btnInstallNow = win.BtnInstallNow;
            btnFolder = win.BtnFolder;
            btnOpenLog = win.BtnOpenLog;
            btnIcons = win.BtnIcons;
            btnServerMain = win.BtnServerMain; btnServerDev = win.BtnServerDev;
            txtServerMainMeta = win.TxtServerMainMeta;
            txtServerDevMeta = win.TxtServerDevMeta;
            txtServerMainAwake = win.TxtServerMainAwake;
            txtServerDevAwake = win.TxtServerDevAwake;
            radioServerMain = win.RadioServerMain;
            radioServerDev = win.RadioServerDev;
            tagDevStaff = win.TagDevStaff;
            readyList = win.ReadyList;
            dotServerMain = win.DotServerMain;
            dotServerDev = win.DotServerDev;
            btnCheckDiagnostics = win.BtnCheckDiagnostics;
            txtBrandSmall = win.TxtBrandSmall; txtBrandBig = win.TxtBrandBig;
            btnUninstall = win.BtnUninstall;
            chkDeleteMods = win.ChkDeleteMods;
            btnScan = win.BtnScan; btnFix = win.BtnFix;

            firstRunCard = win.FirstRunCard;
            quickKeysCard = win.QuickKeysCard;
            quickKeys = win.QuickKeys;
            galleryCard = win.GalleryCard;
            galleryImage = win.GalleryImage;
            galleryImageNext = win.GalleryImageNext;
            galleryBy = win.GalleryBy;
            btnGalleryChoose = win.BtnGalleryChoose;
            btnGallerySend = win.BtnGallerySend;
            btnGalleryRefresh = win.BtnGalleryRefresh;
            btnGalleryReportSend = win.BtnGalleryReportSend;
            btnGalleryReportCancel = win.BtnGalleryReportCancel;
            boxGalleryBy = win.BoxGalleryBy;
            boxGalleryReason = win.BoxGalleryReason;
            boxGalleryNote = win.BoxGalleryNote;
            boxGalleryWhy = win.BoxGalleryWhy;
            txtGalleryChosen = win.TxtGalleryChosen;
            txtGalleryPageSaid = win.TxtGalleryPageSaid;
            txtGalleryApprovedEmpty = win.TxtGalleryApprovedEmpty;
            galleryPageReportRow = win.GalleryPageReportRow;
            galleryDrop = win.GalleryDrop;
            galleryChosenList = win.GalleryChosenList;
            galleryApprovedList = win.GalleryApprovedList;
            boxGalleryReason.ItemsSource = new[] { "Inappropriate content", "Harassment or abuse", "Privacy concern", "Copyright", "Other" };

            // Same order as the PageXxx constants, and as PageTitles.
            navButtons = new Button[] {
                win.NavPlay, win.NavNews, win.NavDiag,
                win.NavSettings, win.NavGallery };
            pages = new Control[] {
                win.PagePlay, win.PageNews, win.PageDiag,
                win.PageSettings, win.PageGallery };

            /*
              What the launcher keeps once settings and keys are in the game
              (#3146, Patrick's A, 22 Oct): Play, News, the update, Diagnostics,
              the Discord account and the display settings that need a restart.
              Everything else moved into the game or was cut:
              - Controls went into the game as Settings (#3126).
              - Help is F7 in the game and help.md on the site. The rail's Help
                opens the site's page; it is not a page here (Wire).
              - Server, Mods, What is installed, Saves and Logs had been off
                the rail since #599 and were kept as collapsed Grids, because
                renumbering these arrays by hand once sent people to the wrong
                page for weeks. They are cut out now, and every use goes
                through the PageXxx names, never a number. Server's voice line
                is a Diagnostics reading; Logs' newest crash is in the report
                Diagnostics builds; the add-ons and the collection card were
                already on Diagnostics (#1170).
              Gallery stays a page: Patrick kept it in the launcher on
              26 Oct (#3146).

              A blocked Play sends people to Diagnostics (ShowPage(PageDiag)),
              where Scan and Fix are since #607.
            */
            buttonDiscord  = win.ButtonDiscord;
            buttonDiscordOut = win.ButtonDiscordOut;
            labelDiscord   = win.LabelDiscord;
            discordAvatar  = win.DiscordAvatar;

            BindPages();
        }

        /// <summary>
        /// Linking Discord, from either button that offers it.
        ///
        /// Discord.Connect runs on a pool thread and used to be called bare. If
        /// anything in it threw after the listener was up, saving the ticket
        /// for instance, the exception killed that thread with the callback
        /// never fired, and the button it had just disabled stayed grey for the
        /// rest of the session. The only way back to it was restarting the
        /// launcher, which is not something anybody guesses.
        ///
        /// So the button is put back on every path out of here, including the
        /// ones nobody thought of.
        /// </summary>
        static void ConnectDiscord()
        {
            if (linkingDiscord) return;
            linkingDiscord = true;
            SetLinkButtons(false);
            if (labelDiscord != null) labelDiscord.Text = "Waiting…";
            Log("Waiting for your browser. Sign in to Discord and it closes itself.");

            ThreadPool.QueueUserWorkItem(delegate
            {
                bool answered = false;
                try
                {
                    Discord.Connect(delegate (bool ok, string who)
                    {
                        answered = true;
                        Dispatcher.UIThread.Post(new Action(delegate
                        {
                            linkingDiscord = false;
                            SetLinkButtons(true);
                            Door.Forget();          // re-ask with the new ticket
                            if (!ok)
                            {
                                if (labelDiscord != null) labelDiscord.Text = who;
                                Log("Discord: " + who);
                                DrawStatus();       // so the collection card offers it again
                            }
                            else
                            {
                                RefreshDiscord();
                                DrawStatus();
                                Log("Linked as " + (who.Length > 0 ? who : "your Discord account") + ".");
                            }
                        }));
                    });
                }
                catch (Exception ex)
                {
                    string why = Failure.Why("Shell.ConnectDiscord", ex, "Discord") + ".";
                    Dispatcher.UIThread.Post(new Action(delegate
                    {
                        linkingDiscord = false;
                        SetLinkButtons(true);
                        RefreshDiscord();
                        DrawStatus();
                        Log("Connecting Discord failed: " + why + "  Press it again.");
                    }));
                    return;
                }

                // Belt to the braces above: a Connect that returns without ever
                // calling back is still not allowed to leave the button dead.
                if (!answered)
                {
                    Dispatcher.UIThread.Post(new Action(delegate
                    {
                        linkingDiscord = false;
                        SetLinkButtons(true);
                        RefreshDiscord();
                        DrawStatus();
                    }));
                }
            });
        }

        static bool linkingDiscord = false;

        /// <summary>The button that starts a link. The collection bar used to be
        /// a second one; since #428 it only ever opens the collection.</summary>
        static void SetLinkButtons(bool on)
        {
            if (buttonDiscord != null) buttonDiscord.IsEnabled = on;
            if (buttonDiscordOut != null) buttonDiscordOut.IsEnabled = on;
        }

        /// <summary>
        /// Sign out (#4794): what Connect Discord kept on this PC goes, the
        /// sign-in, the name, the picture and the site's last answers for that
        /// account (Discord.Forget, which deletes Discord.AccountFiles), and the
        /// card says Not linked. Until this nothing called Forget, so the only
        /// way to take a Discord name and picture off a shared PC was to
        /// uninstall.
        ///
        /// Not while a game is running: the game's join pass is renewed from
        /// this sign-in every minute (JoinPass), so signing out then would take
        /// the character off the server part way through.
        /// </summary>
        static void SignOutDiscord()
        {
            if (linkingDiscord || !Discord.Linked) return;
            if (playing)
            {
                Log("Close the game first, then sign out of Discord.");
                return;
            }
            Discord.Forget();
            Door.Forget();          // the site's last answer was for that account
            RefreshDiscord();
            DrawStatus();
            Log("Signed out of Discord on this PC. Press Connect Discord to sign in again.");
        }

        /// <summary>The Discord account block above Settings. Called whenever it changes.</summary>
        static void RefreshDiscord()
        {
            if (labelDiscord == null) return;
            // This function is what says the card is now correct, so it is also
            // what puts the button back. Nothing else gets to leave it grey.
            if (buttonDiscord != null) buttonDiscord.IsEnabled = !linkingDiscord;
            if (buttonDiscordOut != null)
            {
                buttonDiscordOut.IsEnabled = !linkingDiscord;
                buttonDiscordOut.IsVisible = Discord.Linked;
            }
            if (Discord.Linked)
            {
                string who = Discord.Name;
                labelDiscord.Text = (who != null && who.Length > 0) ? who : "Linked";
                if (buttonDiscord != null) buttonDiscord.Content = "Reconnect";
                SayDiscordInitial(labelDiscord.Text, false);
                LoadDiscordAvatar();
            }
            else
            {
                labelDiscord.Text = "Not linked";
                if (buttonDiscord != null) buttonDiscord.Content = "Connect Discord";
                SayDiscordInitial(null, false);
                ClearDiscordAvatar();
            }
            // Linking or unlinking is what decides whether the gallery card can
            // offer Report, and whether the site's last word made this account
            // staff. A report half written under the account that has just gone
            // is closed rather than sent under the new one.
            if (GalleryReportOpen && !Discord.Linked) CloseGalleryReport();
            if (galleryAccount != Discord.Ticket)
            {
                galleryAccount = Discord.Ticket;
                galleryWho = null;
                galleryPending = galleryMine = null;
                galleryPendingError = "";
                CloseGalleryReport();
                galleryChosenPaths.Clear();
                galleryAlts.Clear();
                PaintGalleryChosen();
                if (boxGalleryNote != null) boxGalleryNote.Text = "";
                if (boxGalleryBy != null) boxGalleryBy.ItemsSource = null;
                if (galleryApprovedList != null) FillGalleryGrid(galleryApproved, null, "");
                if (pages != null && pages[PageGallery].IsVisible) BuildGalleryPage();
            }
            PaintGalleryPage();
            // Staff roles on the Dev row follows who the site calls staff.
            if (btnServerDev != null) PaintServerChip();
        }

        /// <summary>Empty circle while unlinked, or while a picture is still loading.</summary>
        static void ClearDiscordAvatar()
        {
            if (discordAvatar == null) return;
            discordAvatar.Fill = Res("Line");
        }

        /// <summary>
        /// When linked but no avatar hash is on disk yet, ask /api/play/join once
        /// so the site can hand back Discord's avatar field, then paint it.
        /// </summary>
        static void PullDiscordAvatarIfNeeded()
        {
            if (!Discord.Linked) return;
            string have = "";
            try { have = Discord.Avatar; } catch (Exception ex) { Swallow.Note("Shell.PullDiscordAvatar", ex); }
            if (have != null && have.Length > 0) return;
            ThreadPool.QueueUserWorkItem(delegate
            {
                try { Discord.Join(); }
                catch (Exception ex) { Swallow.Note("Shell.PullDiscordAvatar", ex); }
                try
                {
                    Dispatcher.UIThread.Post(new Action(delegate
                    {
                        try { LoadDiscordAvatar(); }
                        catch (Exception ex) { Swallow.Note("Shell.PullDiscordAvatar", ex); }
                    }));
                }
                catch (Exception ex) { Swallow.Note("Shell.PullDiscordAvatar", ex); }
            });
        }

        /// <summary>
        /// Discord profile picture into the sidebar circle. Fetched off the UI
        /// thread so a slow CDN does not freeze the window; a miss leaves the
        /// empty circle.
        /// </summary>
        static void LoadDiscordAvatar()
        {
            if (discordAvatar == null) return;
            string url = "";
            try { url = Discord.AvatarUrl; }
            catch (Exception ex) { Swallow.Note("Shell.LoadDiscordAvatar", ex); url = ""; }
            if (string.IsNullOrEmpty(url)) { ClearDiscordAvatar(); return; }
            string want = url;
            ThreadPool.QueueUserWorkItem(delegate
            {
                Bitmap bi = null;
                try
                {
                    byte[] raw = null;
                    try
                    {
                        // TLS 1.2 and later are the default on .NET 10; #1360
                        // had to add 1.2 by hand on the old framework. The
                        // waits are WebClient's: 100 seconds for an answer.
                        using (var ask = new HttpRequestMessage(HttpMethod.Get, want))
                        {
                            ask.Headers.TryAddWithoutValidation("User-Agent", "ThornswoodLauncher/" + Updater.Version);
                            using (HttpResponseMessage got = Http.Send(ask, 100000))
                            {
                                got.EnsureSuccessStatusCode();
                                raw = Http.Body(got, Http.DefaultReadMs);
                            }
                        }
                    }
                    catch (Exception ex) { Swallow.Note("Shell.LoadDiscordAvatar", ex); raw = null; }
                    if (raw == null || raw.Length == 0) return;
                    using (var ms = new MemoryStream(raw)) bi = new Bitmap(ms);
                }
                catch (Exception ex) { Swallow.Note("Shell.LoadDiscordAvatar", ex); bi = null; }
                if (bi == null) return;
                Bitmap pic = bi;
                try
                {
                    Dispatcher.UIThread.Post(new Action(delegate
                    {
                        if (discordAvatar == null || !Discord.Linked) return;
                        // Stale answer: Reconnect or Forget may have changed the account.
                        string now = "";
                        try { now = Discord.AvatarUrl; } catch (Exception ex) { Swallow.Note("Shell.LoadDiscordAvatar", ex); }
                        if (now != want) return;
                        var brush = new ImageBrush(pic);
                        brush.Stretch = Stretch.UniformToFill;
                        brush.AlignmentX = AlignmentX.Center;
                        brush.AlignmentY = AlignmentY.Center;
                        discordAvatar.Fill = brush;
                        SayDiscordInitial(Discord.Name, true);
                    }));
                }
                catch (Exception ex) { Swallow.Note("Shell.LoadDiscordAvatar", ex); }
            });
        }

        static IBrush Res(string key) { return (IBrush)win.Resources[key]; }

        static void Log(string m)
        {
            lastLogged = m;
            txtStatus.Text = m;
            LauncherLog.Line(m);
        }

        /// <summary>
        /// One line in launcher.log and nothing on the status line, for
        /// something whoever reads a report needs and whoever is playing does
        /// not. Safe from any thread, which Log is not: Log writes to a control.
        /// </summary>
        static void LogOnly(string m)
        {
            LauncherLog.Line(m);
        }

        /// <summary>
        /// One line saying what pressed Play (#2215): the mouse (and whether its
        /// left button is still down), the keyboard (and the last key down on
        /// this window, and how long ago), or neither, which is UI Automation or
        /// a program; whether the window was the active one; and how long after
        /// the last game closed.
        /// </summary>
        static string PlayPressedBy()
        {
            try
            {
                string by;
                if (lastInput == "mouse")
                    by = "the mouse (left button " + (leftButtonDown ? "still down" : "up") + ")";
                else if (lastInput == "keyboard")
                    by = "the keyboard (last key " + lastKeyDown + ", " +
                         (lastKeyDownAt == 0 ? "never" : (int)Stopwatch.GetElapsedTime(lastKeyDownAt).TotalMilliseconds + " ms ago") +
                         (lastKeyModifiers != KeyModifiers.None ? ", " + lastKeyModifiers + " held" : "") + ")";
                else
                    by = lastInput == null ? "no input device (UI Automation or a program)" : lastInput;
                string when = gameClosedAt == 0 ? "no game closed yet this run"
                    : Stopwatch.GetElapsedTime(gameClosedAt).TotalSeconds.ToString("0.0") + " s after the last game closed";
                return "Play pressed by " + by + ", window " + (win != null && win.IsActive ? "active" : "not active") + ", " + when + ".";
            }
            catch (Exception ex) { return "Play pressed (what pressed it could not be read: " + Failure.Why("Shell, what pressed Play", ex) + ")."; }
        }

        // ------------------------------------------------------------- pages
        // Named, because these are the index into three parallel arrays and a
        // bare number in the middle of Play() sent people to the wrong page for
        // weeks without anyone noticing.
        const int PagePlay = 0, PageNews = 1, PageDiag = 2, PageSettings = 3, PageGallery = 4;

        static readonly string[] PageTitles = {
            "Play", "News", "Diagnostics", "Settings", "Gallery" };

        static void ShowPage(int i)
        {
            for (int k = 0; k < pages.Length; k++)
            {
                pages[k].IsVisible = k == i;
                navButtons[k].Tag = (k == i) ? "on" : "off";
            }
            txtPageTitle.Text = PageTitles[i];
            // Play's heading is the picture itself; every other page names
            // itself over a hairline, on the picture blurred and darkened.
            if (win.PageHead != null) win.PageHead.IsVisible = i != PagePlay && i != PageGallery && i != PageNews;
            BackdropDecide();

            // Each page is rebuilt as it is opened rather than kept up to date
            // in the background. The folders behind them change while the
            // launcher sits there, so anything cached goes stale.
            if (i == PagePlay) DrawStatus();
            else if (i == PageNews) BuildNews();
            else if (i == PageDiag) BuildDiag();
            else if (i == PageGallery) BuildGalleryPage();
            else if (i == PageSettings)
            {
                BuildMicrophoneSettings();
                BuildOutputSettings();
            }

            // The Play spotlight turns only on the Play page, so a page
            // change starts or stops it, the way the title video follows
            // what is on screen.
            GalleryDecide();
        }

        /// <summary>
        /// Puts the moving strip over the still one on the Play page.
        ///
        /// The frames come out of the exe as an animated WebP (Art.HeaderVideo)
        /// and are painted through the same brush as the still picture, with
        /// the same crop, so the two line up. A brush asks for no room at all,
        /// so the band keeps the height the title gives it: a video control
        /// asking for room at the video's own shape once took the band from
        /// 135 to 195 high.
        ///
        /// The frames are decoded on a thread of their own, in order, each at
        /// its own time, and the window's thread only puts the finished frame
        /// on screen: a frame takes about a third of its time on screen to
        /// decode (HeaderFrames says what was measured), which is too much to
        /// take from the thread that answers the mouse. After the last frame
        /// comes the first, with no pause at the join.
        ///
        /// It plays only while somebody can see it: stopped while the window is
        /// minimised or another page is open, and carried on from the same
        /// frame when the Play page is back. Stopped, the thread waits and
        /// costs nothing. If it will not play (no video in this build, a frame
        /// that will not decode) it is hidden and the still picture shows
        /// exactly as before.
        ///
        /// Stopped while the game runs as well, the way the music is. With Keep
        /// Launcher Open ticked the window is never minimised, so until 24
        /// September the video went on decoding behind the game for the whole
        /// session, 3 to 14% of one core that the game could have had. Every
        /// place that changes playing calls headerVideoDecide straight after,
        /// except the check at startup, which runs before the window is shown;
        /// showing it decides then.
        /// </summary>
        static Action headerVideoDecide = delegate { };
        static void StartHeaderVideo()
        {
            var layer = win.HeaderArtVideo;
            var page = win.PagePlay;
            if (layer == null || page == null) return;

            HeaderFrames frames;
            try { frames = Art.HeaderVideo(); }
            catch (Exception ex) { Stamp("Title band: the video did not play (" + Failure.Why("Shell, the title band video", ex) + "), the still picture stays"); return; }
            if (frames == null) return;

            // The frame on screen. The decoding thread copies each finished
            // frame in under the bitmap's own lock, which is the lock drawing
            // it takes, so a frame is never drawn half copied.
            var shown = new WriteableBitmap(new PixelSize(frames.Width, frames.Height), new Vector(96, 96),
                                            PixelFormat.Bgra8888, AlphaFormat.Premul);
            // Set while somebody can see the strip; the thread waits on it.
            var seenNow = new ManualResetEventSlim(false);
            bool gone = false;
            Action<string> drop = delegate(string why)
            {
                if (gone) return;
                gone = true;
                seenNow.Reset();
                layer.IsVisible = false;
                layer.Background = null;
                Stamp("Title band: the video did not play (" + why + "), the still picture stays");
            };
            Action decide = delegate
            {
                if (gone) return;
                bool seen = win.IsVisible && page.IsVisible && win.WindowState != WindowState.Minimized && !playing && !galleryPaused && shotUp == null;
                if (seen) seenNow.Set(); else seenNow.Reset();
            };

            var decoding = new Thread(delegate()
            {
                bool first = true;
                Stopwatch clock = Stopwatch.StartNew();
                TimeSpan due = TimeSpan.Zero;
                while (true)
                {
                    // Put away: wait, then carry on from this frame on its own
                    // time, not from where the clock got to meanwhile.
                    if (!seenNow.IsSet) { seenNow.Wait(); due = clock.Elapsed; }
                    TimeSpan lasts;
                    try
                    {
                        lasts = frames.Next();
                        using (ILockedFramebuffer to = shown.Lock()) frames.CopyTo(to.Address, to.RowBytes);
                    }
                    catch (Exception ex)
                    {
                        string why = Failure.Why("Shell, a title band frame", ex);
                        Dispatcher.UIThread.Post(delegate { drop(why); });
                        frames.Dispose();
                        return;
                    }
                    bool putUp = first;
                    first = false;
                    Dispatcher.UIThread.Post(delegate
                    {
                        if (gone) return;
                        if (putUp) { layer.Background = Art.BandBrush(shown); layer.IsVisible = true; }
                        else layer.InvalidateVisual();
                    }, DispatcherPriority.Render);

                    due += lasts;
                    TimeSpan left = due - clock.Elapsed;
                    if (left > TimeSpan.Zero) Thread.Sleep(left);
                    // More than a frame behind (the machine was busy): go on
                    // from now at the strip's own speed rather than racing
                    // through the frames that were missed.
                    else if (-left > lasts) due = clock.Elapsed;
                }
            });
            decoding.IsBackground = true;
            decoding.Name = "Title video";
            decoding.Start();

            decide();
            win.StateChanged += delegate { decide(); };
            win.Opened += delegate { decide(); };
            page.PropertyChanged += delegate(object s, AvaloniaPropertyChangedEventArgs e)
            {
                if (e.Property == Visual.IsVisibleProperty) decide();
            };
            headerVideoDecide = decide;
        }

        /// <summary>
        /// The theme, for the launcher, the game's main menu and the loading
        /// screen. Asked for by Patrick on 20 September, and held to the dev
        /// build until 22 September out of respect for the artist, because the
        /// track was not the final one. He supplied the final version that day
        /// and said it goes to main, so the dev-only rule is gone: the file is
        /// Data\Platform\UI\thornswood-theme.mp3, every pack and the installer
        /// carry it, and it plays on every build.
        ///
        /// It plays from the same file the game's menu plays, so there is one
        /// track on disk and not two.
        ///
        /// On a loop while the launcher is open and the game is not running:
        /// the game's own menu takes over the moment Play is pressed, and the
        /// launcher picks it up again when the game closes. Paused while the
        /// window is minimised, because music from a window nobody can see is
        /// a puzzle rather than a mood. Off entirely when the person has turned
        /// it off in Settings, which is what MusicDecide reads.
        /// </summary>
        // Menu theme plays through MenuMusic, from this process, so the
        // Windows Volume Mixer lists it under this build's name (#3207).
        static void StartMenuMusic()
        {
            // Not for somebody who opened this from Windows Settings to
            // uninstall. The theme playing is the loudest way to say the
            // launcher has started up to play when that is not why it opened.
            if (cfg == null || askedToUninstall) return;
            string src = Path.Combine(Paths.Game, "Data\\Platform\\UI\\thornswood-theme.mp3");
            if (!File.Exists(src))
            {
                string alt = Path.Combine(Paths.Game, "Data\\Platform\\UI\\thornswood-dev-theme.mp3");
                if (File.Exists(alt)) src = alt;
                else return;
            }

            // Played from a copy under Profile, never from the game folder. The
            // copy is refreshed from the game folder on every start, so an
            // updated track is heard the next time the launcher opens, and a
            // pack install is not blocked by a held file handle.
            string file;
            try
            {
                string dir = Path.Combine(Paths.ProfileDir, "Music");
                Directory.CreateDirectory(dir);
                file = Path.Combine(dir, Path.GetFileName(src));
                var a = new FileInfo(src);
                var b = new FileInfo(file);
                if (!b.Exists || b.Length != a.Length || b.LastWriteTimeUtc != a.LastWriteTimeUtc)
                    File.Copy(src, file, true);
            }
            catch (Exception ex)
            {
                Stamp("Menu music: could not copy the track out of the game folder (" + Failure.Why("Shell, copying the menu track", ex) + ")");
                return;
            }
            try
            {
                double vol = Math.Max(0, Math.Min(100, cfg.MusicVolume)) / 100.0;
                MenuMusic.Start(file, vol, cfg.BuildName, Icons.IconFile(), Stamp, cfg.AudioOutputId);
                MusicDecide();
                win.StateChanged += delegate { MusicDecide(); };
            }
            catch (Exception ex)
            {
                Stamp("Menu music: " + Failure.Why("Shell, starting the menu music", ex));
            }
        }

        /// <summary>
        /// Plays or pauses the track for the moment: not when it is switched off
        /// in Settings, not while the game runs, not while minimised. The volume
        /// is the Settings slider, 0 to 100.
        /// </summary>
        static void MusicDecide()
        {
            // While the game runs the browser behind the theme is closed, not
            // paused (#963). The first call after the game closes makes it again.
            if (playing) { try { MenuMusic.Close(); } catch (Exception ex) { Swallow.Note("Shell.MusicDecide, close", ex); } return; }
            bool want = cfg != null && cfg.MusicOn && cfg.MusicVolume > 0 && !playing
                && win != null && win.WindowState != WindowState.Minimized;
            double vol = cfg == null ? 0 : Math.Max(0, Math.Min(100, cfg.MusicVolume)) / 100.0;
            try { MenuMusic.Decide(want, vol); } catch (Exception ex) { Swallow.Note("Shell.MusicDecide", ex); }
        }

        static void MusicLabel()
        {
            if (txtMusic == null) return;
            int v = Math.Max(0, Math.Min(100, cfg.MusicVolume));
            txtMusic.Text = v + "%";
            SetMusicStatus();
        }

        static void SetMusicStatus()
        {
            if (win?.TxtNowPlaying == null || cfg == null) return;
            string text = MenuMusic.NowPlaying;
            win.TxtNowPlaying.Text = text.Length > 0 ? text : cfg.MusicOn ? "Music paused or unavailable" : "Music off";
            if (sldMusic != null) sldMusic.IsEnabled = cfg.MusicOn;
        }

        /// <summary>
        /// The pictures the site is showing, turned through on the Play page
        /// as a spotlight of approved pictures only. Upload, Report, Accept
        /// and Delete live on the Gallery page (#731).
        ///
        /// Gallery.Load asks /api/public. The list is fetched once on a pool
        /// thread at start up with /api/gallery/who, so the Gallery page knows
        /// whether the site has the doors at all.
        ///
        /// The Play card stays hidden until the first picture has loaded.
        /// </summary>
        static void StartGallery()
        {
            if (galleryCard == null) return;
            string requestAccount = Discord.Ticket;
            ThreadPool.QueueUserWorkItem(delegate
            {
                List<Gallery.Shot> shots = Gallery.Load();
                Gallery.Who who = Gallery.AskWho();
                Dispatcher.UIThread.Post(new Action(delegate
                {
                    if (requestAccount == Discord.Ticket && !galleryLoading)
                        galleryWho = who;
                    if (galleryApproved != null) Gallery.KeepLoaded(shots, galleryApproved);
                    if (shots == null) return;
                    galleryApproved = shots;
                    galleryShots = shots?.FindAll(shot => !GalleryVideo.IsVideo(shot.Name));
                    if (galleryShots?.Count == 0) galleryShots = null;
                    galleryAt = -1;
                    BackdropDecide();
                    PaintGalleryPage();
                    if (!galleryLoading && pages != null && pages[PageGallery].IsVisible)
                        FillGalleryGrid(galleryApproved, galleryPending, galleryPendingError);
                    if (galleryShots == null) return;

                    // The banner stays up first; the first turn brings in the
                    // first picture.
                    MakeGalleryTimer();
                    GalleryDecide();
                }));
            });
        }

        /// <summary>
        /// True when the site's last word on this Discord account was that it
        /// is staff: the access.dev roles, which is the same set the site calls
        /// staff at /api/gallery/who.
        ///
        /// Read from the door rather than from who, because who only knows
        /// browser sessions and the launcher has none. Door.Last is this
        /// session's answer when Play has been pressed; Discord.DevAllowed is
        /// the last answer written down, which is what there is before the
        /// first check in of a session.
        /// </summary>
        static bool GalleryStaff()
        {
            if (!Discord.Linked) return false;
            if (Door.Last != null && Door.Last.Dev) return true;
            return Discord.DevAllowed;
        }

        static bool GalleryReportOpen
        {
            get { return galleryPageReportRow != null && galleryPageReportRow.IsVisible; }
        }

        /// <summary>
        /// One line on the Gallery page, or nothing when there is nothing to say.
        /// </summary>
        static void SayGallery(string line)
        {
            if (txtGalleryPageSaid == null) return;
            if (string.IsNullOrEmpty(line))
            {
                txtGalleryPageSaid.Text = "";
                txtGalleryPageSaid.IsVisible = false;
                return;
            }
            txtGalleryPageSaid.Text = line;
            txtGalleryPageSaid.IsVisible = true;
        }

        /// <summary>
        /// Staff block visibility and whether upload is offered, from who and
        /// Discord link state. Called when the Gallery page is built and when
        /// Discord link state changes.
        /// </summary>
        static void PaintGalleryPage()
        {
            bool doors = galleryWho != null && galleryWho.Answered && galleryWho.Signed && galleryWho.CanSubmit;
            bool linked = Discord.Linked;
            if (win != null)
            {
                win.GallerySignIn.IsVisible = !linked;
                win.GalleryUploadPanel.IsVisible = linked;
            }
            if (boxGalleryBy != null && linked)
            {
                string old = boxGalleryBy.SelectedItem as string;
                var names = galleryWho?.Credits ?? Array.Empty<string>();
                if (!ReferenceEquals(boxGalleryBy.ItemsSource, names))
                {
                    boxGalleryBy.ItemsSource = names;
                    boxGalleryBy.SelectedItem = old != null && Array.IndexOf(names, old) >= 0 ? old : names.Length > 0 ? names[0] : null;
                }
            }
            if (boxGalleryBy != null) boxGalleryBy.IsEnabled = linked && doors && !gallerySending;
            if (boxGalleryNote != null) boxGalleryNote.IsEnabled = linked && doors && !gallerySending;
            if (galleryChosenList != null) galleryChosenList.IsEnabled = !gallerySending;
            if (btnGallerySend != null)
                btnGallerySend.IsEnabled = doors && linked && !gallerySending && boxGalleryBy?.SelectedItem is string &&
                    galleryChosenPaths != null && galleryChosenPaths.Count > 0;
            if (btnGalleryChoose != null)
                btnGalleryChoose.IsEnabled = doors && linked && !gallerySending;
            if (galleryDrop != null)
                galleryDrop.IsEnabled = doors && linked && !gallerySending;
        }

        /// <summary>
        /// Rebuilds the Gallery page lists from the public feed and, for staff,
        /// the pending queue. Call on the UI thread after a pool trip, or from
        /// ShowPage which kicks the trip itself.
        /// </summary>
        static void BuildGalleryPage()
        {
            if (galleryLoading) return;
            galleryLoading = true;
            string requestAccount = Discord.Ticket;
            PaintGalleryPage();
            if (btnGalleryRefresh != null) btnGalleryRefresh.IsEnabled = false;
            ThreadPool.QueueUserWorkItem(delegate
            {
                List<Gallery.Shot> shots = Gallery.Load();
                Gallery.Who who = Gallery.AskWho();
                string pendingBad = "";
                List<Gallery.Pending> pending = null;
                List<Gallery.Pending> mine = null;
                // The site's account reply is the authority for each queue.
                bool staff = who.Signed && who.Staff && requestAccount != null;
                if (staff) pending = Gallery.Queue(out pendingBad);
                else if (who.CanSubmit && requestAccount != null) mine = Gallery.Mine(out pendingBad);
                Dispatcher.UIThread.Post(new Action(delegate
                {
                    galleryLoading = false;
                    if (btnGalleryRefresh != null) btnGalleryRefresh.IsEnabled = true;
                    if (requestAccount != Discord.Ticket) { BuildGalleryPage(); return; }
                    galleryWho = who;
                    // A list that could not be read leaves the pictures as
                    // they are rather than hiding Play's card; one that was
                    // read keeps every picture already loaded.
                    if (shots == null) shots = galleryApproved;
                    else Gallery.KeepLoaded(shots, galleryApproved);
                    galleryApproved = shots;
                    // Keep Play's rotation in step with what the Gallery page
                    // just learnt, without forcing a turn mid-page.
                    galleryShots = shots?.FindAll(shot => !GalleryVideo.IsVideo(shot.Name));
                    if (galleryShots?.Count > 0)
                    {
                        if (galleryAt < 0 || galleryAt >= galleryShots.Count) galleryAt = -1;
                        MakeGalleryTimer();
                        GalleryDecide();
                        BackdropDecide();
                    }
                    else
                    {
                        galleryShots = null;
                        galleryAt = -1;
                        if (galleryTimer != null) galleryTimer.Stop();
                        ShowBanner();
                    }

                    PaintGalleryPage();
                    if (Discord.Linked && (!who.Answered || !who.CanSubmit || who.Credits.Length == 0))
                        SayGallery(!who.Answered ? "Could not check your gallery access. Refresh to try again."
                            : !who.CanSubmit ? "This account cannot submit gallery media."
                            : "Credit names unavailable. Refresh to try again.");
                    galleryPending = pending;
                    galleryMine = mine;
                    galleryPendingError = pendingBad;
                    FillGalleryGrid(shots, pending, pendingBad);
                }));
            });
        }

﻿
        /// <summary>
        /// Approved media for everyone, separate waiting rows for eligible
        /// accounts, and staff-only moderation.
        /// </summary>
        static void FillGalleryGrid(List<Gallery.Shot> shots, List<Gallery.Pending> pending, string pendingBad)
        {
            if (galleryApprovedList == null) return;
            galleryApprovedList.Children.Clear();

            bool doors = galleryWho != null && galleryWho.Answered && galleryWho.Signed;
            bool staff = doors && galleryWho.Staff;
            bool anyApproved = shots != null && shots.Count > 0;
            bool anyPending = staff && pending != null && pending.Count > 0;
            var waiting = win.GalleryWaitingList;
            var own = win.GalleryMineList;
            waiting.Children.Clear();
            own.Children.Clear();
            win.GalleryWaitingSection.IsVisible = staff;
            win.GalleryMineSection.IsVisible = !staff && Discord.Linked && galleryMine?.Count > 0;
            win.TxtGalleryCount.Text = (shots == null ? "Gallery unavailable" : shots.Count + " on the gallery") +
                (staff ? " · " + (pending?.Count ?? 0) + " waiting" : "");

            if (!string.IsNullOrEmpty(pendingBad))
                SayGallery(pendingBad);

            if (txtGalleryApprovedEmpty != null)
            {
                txtGalleryApprovedEmpty.Text = anyApproved
                    ? ""
                    : shots == null ? "Could not load the gallery. Refresh to try again." : "Nothing is on the gallery yet.";
                txtGalleryApprovedEmpty.IsVisible = !anyApproved;
            }

            if (anyApproved)
            {
                for (int i = 0; i < shots.Count; i++)
                {
                    Gallery.Shot shot = shots[i];
                    if (shot == null) continue;
                    int filter = win.BoxGalleryFilter.SelectedIndex;
                    bool video = GalleryVideo.IsVideo(shot.Name);
                    if (filter == 1 && video || filter == 2 && !video) continue;
                    galleryApprovedList.Children.Add(BuildApprovedCard(shot, doors, staff));
                }
            }

            // Pending only for staff. Play never sees these.
            if (anyPending)
            {
                for (int i = 0; i < pending.Count; i++)
                {
                    Gallery.Pending item = pending[i];
                    if (item == null || item.Name == null || item.Name.Length == 0) continue;
                    waiting.Children.Add(BuildPendingCard(item));
                }
            }
            if (staff && !anyPending && string.IsNullOrEmpty(pendingBad)) waiting.Children.Add(GalleryText("Nothing waiting.", "Muted", 12));
            if (win.GalleryMineSection.IsVisible)
                foreach (var item in galleryMine) own.Children.Add(BuildMineCard(item));
            if (anyApproved && galleryApprovedList.Children.Count == 0)
            {
                txtGalleryApprovedEmpty.Text = "Nothing matches this filter.";
                txtGalleryApprovedEmpty.IsVisible = true;
            }
        }

        static Border BuildApprovedCard(Gallery.Shot shot, bool doors, bool staff)
        {
            var card = new Border();
            card.Theme = Look("Slab");
            card.Padding = new Thickness(0);
            card.Margin = new Thickness(0, 0, 14, 14);
            card.Width = 250;
            card.ClipToBounds = true;

            var stack = new StackPanel();

            var frame = new Border();
            frame.Height = 156;
            frame.Background = Res("Line");
            frame.ClipToBounds = true;

            if (GalleryVideo.IsVideo(shot.Name))
            {
                frame.Child = GalleryVideoButton(shot.Name, shot.By, false);
            }
            else
            {
                var img = new GalleryPicture();
                AutomationProperties.SetName(img, shot.Alt.Length > 0 ? shot.Alt : GalleryPictureName(shot.Name, shot.By));
                img.HorizontalAlignment = HorizontalAlignment.Stretch;
                img.VerticalAlignment = VerticalAlignment.Stretch;
                if (shot.Image != null) img.Source = shot.Image;
                var imageButton = new Button { Content = img, Padding = new Thickness(0), Background = Brushes.Transparent, BorderThickness = new Thickness(0), HorizontalAlignment = HorizontalAlignment.Stretch, HorizontalContentAlignment = HorizontalAlignment.Stretch, VerticalContentAlignment = VerticalAlignment.Stretch };
                AutomationProperties.SetName(imageButton, "Open " + GalleryPictureName(shot.Name, shot.By));
                imageButton.Click += delegate { if (!string.IsNullOrEmpty(shot.ImageUrl)) Open(shot.ImageUrl); };
                frame.Child = imageButton;
                if (shot.Image == null && !string.IsNullOrEmpty(shot.ImageUrl))
                {
                    ThreadPool.QueueUserWorkItem(delegate
                    {
                        Bitmap bi = Gallery.Fetch(shot);
                        if (bi != null) Dispatcher.UIThread.Post(() => img.Source = bi);
                    });
                }
            }
            stack.Children.Add(frame);

            var meta = new StackPanel();
            meta.Margin = new Thickness(12, 10, 12, 12);

            var label = new TextBlock();
            label.Theme = Look("Body");
            label.TextWrapping = TextWrapping.Wrap;
            string by = (shot.By != null && shot.By.Length > 0) ? shot.By : "";
            label.Text = by.Length > 0 ? ("By " + by) : "";
            if (!string.IsNullOrWhiteSpace(shot.Alt))
                meta.Children.Add(GalleryText(shot.Alt, "Ink", 15));
            meta.Children.Add(label);

            if (doors && Discord.Linked && shot.Name != null && shot.Name.Length > 0)
            {
                var acts = new StackPanel();
                acts.Orientation = Orientation.Horizontal;
                acts.Margin = new Thickness(0, 8, 0, 0);

                var report = new Button();
                report.Theme = Look("Ghost");
                report.Content = "Report";
                AutomationProperties.SetName(report, "Report " + GalleryPictureName(shot.Name, by));
                report.Padding = new Thickness(10, 4, 10, 4);
                Gallery.Shot holdShot = shot;
                report.Click += delegate { OpenGalleryReport(holdShot); };
                acts.Children.Add(report);

                if (staff)
                {
                    var del = new Button();
                    del.Theme = Look("Ghost");
                    del.Content = "Delete";
                    AutomationProperties.SetName(del, "Delete " + GalleryPictureName(shot.Name, by));
                    del.Padding = new Thickness(10, 4, 10, 4);
                    del.Margin = new Thickness(8, 0, 0, 0);
                    string name = shot.Name;
                    del.Click += delegate { GalleryTakeDown(name); };
                    acts.Children.Add(del);
                }
                meta.Children.Add(acts);
            }

            stack.Children.Add(meta);
            card.Child = stack;
            return card;
        }

        /// <summary>
        /// How a screen reader names one picture on a button that acts on it
        /// (#4329): its name on the site, and who sent it when that is known.
        /// The buttons themselves say only Report, Delete or Accept, the same
        /// on every card.
        /// </summary>
        static string GalleryPictureName(string name, string by)
        {
            string what = (GalleryVideo.IsVideo(name) ? "the video " : "the picture ") + (name ?? "");
            return string.IsNullOrEmpty(by) ? what : what + " by " + by;
        }

        static Button GalleryVideoButton(string name, string by, bool pending)
        {
            var button = new Button
            {
                Theme = Look("Solid"),
                Content = "Play video",
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center
            };
            AutomationProperties.SetName(button, "Play " + GalleryPictureName(name, by));
            button.Click += delegate
            {
                try
                {
                    if (!GalleryVideo.TryShow(win, name, pending, out string error)) SayGallery(error);
                }
                catch (Exception ex)
                {
                    Swallow.Note("Shell, opening a gallery video", ex);
                    SayGallery("Could not open the video player. Try again or play approved videos on the Gallery website.");
                }
            };
            return button;
        }

        static Border BuildPendingCard(Gallery.Pending item)
        {
            var card = new Border();
            card.Theme = Look("Slab");
            card.Padding = new Thickness(0);
            card.Margin = new Thickness(0, 0, 14, 14);
            card.Width = 250;
            card.BorderBrush = Res("Warn");
            card.ClipToBounds = true;

            var stack = new StackPanel();

            var frame = new Border();
            frame.Height = 156;
            frame.Background = Res("Line");
            frame.ClipToBounds = true;

            Gallery.Pending holdItem = item;
            if (GalleryVideo.IsVideo(item.Name))
            {
                frame.Child = GalleryVideoButton(item.Name, item.By, true);
            }
            else
            {
                var img = new GalleryPicture();
                AutomationProperties.SetName(img, item.Alt.Length > 0 ? item.Alt : GalleryPictureName(item.Name, item.By));
                if (item.Image != null) img.Source = item.Image;
                frame.Child = img;
                if (item.Image == null) ThreadPool.QueueUserWorkItem(delegate
                {
                    Bitmap bi = Gallery.FetchPending(holdItem);
                    if (bi != null) Dispatcher.UIThread.Post(() => img.Source = bi);
                });
            }
            stack.Children.Add(frame);

            var meta = new StackPanel();
            meta.Margin = new Thickness(12, 10, 12, 12);

            var label = new TextBlock();
            label.Theme = Look("Body");
            label.TextWrapping = TextWrapping.Wrap;
            string by = (item.By != null && item.By.Length > 0) ? item.By : "somebody";
            label.Text = "By " + by;
            if (!string.IsNullOrWhiteSpace(item.Alt)) meta.Children.Add(GalleryText(item.Alt, "Ink", 15));
            meta.Children.Add(label);
            meta.Children.Add(GalleryText("Waiting", "Warn", 12));

            // Its smaller copies (#3218), which most screens are shown in its
            // place once it is accepted, so staff see them before Accept, and
            // Accept puts out only these.
            int[] copies = item.Copies ?? new int[0];
            if (copies.Length > 0)
            {
                var said = new TextBlock();
                said.Theme = Look("Small");
                said.TextWrapping = TextWrapping.Wrap;
                said.Margin = new Thickness(0, 6, 0, 4);
                said.Text = "Preview sizes";
                meta.Children.Add(said);

                var strip = new WrapPanel();
                foreach (int width in copies)
                {
                    var small = new Border();
                    small.Width = 100;
                    small.Height = 56;
                    small.Margin = new Thickness(0, 0, 8, 0);
                    small.Background = Res("Line");
                    small.ClipToBounds = true;
                    ToolTip.SetTip(small, "The " + width + " pixel copy");
                    var smallImg = new GalleryPicture();
                    small.Child = smallImg;
                    strip.Children.Add(small);

                    int holdWidth = width;
                    GalleryPicture holdSmall = smallImg;
                    ThreadPool.QueueUserWorkItem(delegate
                    {
                        Bitmap copy = Gallery.FetchCopy(holdItem, holdWidth);
                        if (copy == null) return;
                        Dispatcher.UIThread.Post(new Action(delegate { holdSmall.Source = copy; }));
                    });
                }
                meta.Children.Add(strip);
            }

            if (item.Note != null && item.Note.Length > 0)
            {
                var note = new TextBlock();
                note.Theme = Look("Small");
                note.TextWrapping = TextWrapping.Wrap;
                note.Margin = new Thickness(0, 4, 0, 0);
                note.Text = item.Note;
                meta.Children.Add(note);
            }

            // Staff-only: this card is only built when GalleryStaff is true.
            var buttons = new StackPanel();
            buttons.Orientation = Orientation.Horizontal;
            buttons.Margin = new Thickness(0, 10, 0, 0);

            var accept = new Button();
            accept.Theme = Look("Solid");
            accept.Content = "Accept";
            AutomationProperties.SetName(accept, "Accept " + GalleryPictureName(item.Name, item.By));
            accept.Padding = new Thickness(14, 6, 14, 6);
            string name = item.Name;
            accept.Click += delegate { GalleryAccept(name, copies); };
            buttons.Children.Add(accept);

            var del = new Button();
            del.Theme = Look("Ghost");
            del.Content = "Delete";
            AutomationProperties.SetName(del, "Delete " + GalleryPictureName(item.Name, item.By));
            del.Padding = new Thickness(12, 6, 12, 6);
            del.Margin = new Thickness(8, 0, 0, 0);
            del.Click += delegate { GalleryDeletePending(name); };
            buttons.Children.Add(del);

            meta.Children.Add(buttons);
            stack.Children.Add(meta);
            card.Child = stack;
            return card;
        }

        static TextBlock GalleryText(string text, string ink, double size)
        {
            return new TextBlock { Text = text, Foreground = Res(ink), FontSize = size, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 0, 0, 5) };
        }

        static Border BuildMineCard(Gallery.Pending item)
        {
            var card = new Border { Theme = Look("Slab"), Width = 250, Margin = new Thickness(0, 0, 14, 14), BorderBrush = Res("Warn"), Padding = new Thickness(12) };
            var content = new StackPanel();
            content.Children.Add(GalleryText(string.IsNullOrEmpty(item.Alt) ? (GalleryVideo.IsVideo(item.Name) ? "Video" : "Picture") : item.Alt, "Ink", 15));
            if (!string.IsNullOrEmpty(item.By)) content.Children.Add(GalleryText("By " + item.By, "Muted", 12));
            if (item.When != DateTime.MinValue) content.Children.Add(GalleryText(item.When.ToString("g"), "Muted", 12));
            content.Children.Add(GalleryText("Waiting", "Warn", 12));
            var withdraw = new Button { Theme = Look("Ghost"), Content = "Withdraw" };
            AutomationProperties.SetName(withdraw, "Withdraw " + GalleryPictureName(item.Name, item.By));
            withdraw.Click += async delegate
            {
                if (!await Ask.YesNoAsync("Withdraw your submission?", "Thornswood", Ask.Icon.Question, true, "Withdraw", "Keep it")) return;
                withdraw.IsEnabled = false;
                ThreadPool.QueueUserWorkItem(delegate
                {
                    string bad = Gallery.Withdraw(item.Name);
                    Dispatcher.UIThread.Post(delegate
                    {
                        withdraw.IsEnabled = true;
                        SayGallery(bad.Length == 0 ? "Submission withdrawn." : bad);
                        if (bad.Length == 0) BuildGalleryPage();
                    });
                });
            };
            content.Children.Add(withdraw);
            card.Child = content;
            return card;
        }

        static void OpenGalleryReport(Gallery.Shot shot)
        {
            if (shot == null || shot.Name == null || shot.Name.Length == 0) return;
            if (!Discord.Linked)
            {
                SayGallery("Connect Discord first, so the site knows who is reporting this.");
                return;
            }

            galleryReporting = shot;
            SayGallery("Report " + (string.IsNullOrWhiteSpace(shot.Alt) ? GalleryPictureName(shot.Name, shot.By) : shot.Alt));
            if (boxGalleryWhy != null) boxGalleryWhy.Text = "";
            boxGalleryReason.SelectedIndex = -1;
            btnGalleryReportSend.IsEnabled = false;
            if (galleryPageReportRow != null) galleryPageReportRow.IsVisible = true;
            boxGalleryReason.Focus();
        }

        static void CloseGalleryReport()
        {
            galleryReporting = null;
            if (galleryPageReportRow != null) galleryPageReportRow.IsVisible = false;
            if (boxGalleryWhy != null) boxGalleryWhy.Text = "";
            if (boxGalleryReason != null) boxGalleryReason.SelectedIndex = -1;
            if (btnGalleryReportSend != null) btnGalleryReportSend.IsEnabled = false;
        }

        static void SendGalleryReport()
        {
            Gallery.Shot shot = galleryReporting;
            if (shot == null) { CloseGalleryReport(); return; }

            string name = shot.Name;
            string reason = boxGalleryReason.SelectedItem as string;
            if (string.IsNullOrEmpty(reason)) { SayGallery("Choose a report reason."); return; }
            string details = boxGalleryWhy?.Text?.Trim();
            string why = reason + (string.IsNullOrEmpty(details) ? "" : ": " + details);
            if (btnGalleryReportSend != null) btnGalleryReportSend.IsEnabled = false;
            SayGallery("Sending that to staff...");

            ThreadPool.QueueUserWorkItem(delegate
            {
                string bad = Gallery.Report(name, why);
                Dispatcher.UIThread.Post(new Action(delegate
                {
                    if (bad.Length == 0)
                    {
                        CloseGalleryReport();
                        SayGallery("Sent. Staff will look at it; the picture stays up until one of them takes it down.");
                    }
                    else
                    {
                        if (btnGalleryReportSend != null) btnGalleryReportSend.IsEnabled = true;
                        SayGallery(bad);
                    }
                }));
            });
        }

        static async void GalleryChooseFile()
        {
            var ask = new FilePickerOpenOptions();
            ask.Title = "Choose pictures or videos for the gallery";
            ask.AllowMultiple = true;
            ask.FileTypeFilter = new[] {
                new FilePickerFileType("Pictures and videos") { Patterns = GalleryUpload.PickerPatterns() },
                new FilePickerFileType("All files") { Patterns = new[] { "*.*" } } };
            IReadOnlyList<IStorageFile> picked;
            try { picked = await win.StorageProvider.OpenFilePickerAsync(ask); }
            catch (Exception ex) { Swallow.Note("Shell.GalleryChooseFile", ex); return; }
            if (picked == null || picked.Count == 0) return;
            GalleryAddChosen(GalleryLocalPaths(picked));
        }

        static IEnumerable<(string Path, string Name)> GalleryLocalPaths(IEnumerable<IStorageItem> items)
        {
            foreach (IStorageItem item in items)
                yield return (item.TryGetLocalPath(), item.Name);
        }

        static void GalleryAddChosen(IEnumerable<(string Path, string Name)> items)
        {
            if (galleryChosenPaths == null) galleryChosenPaths = new List<string>();
            var problems = new List<string>();
            foreach (var item in items)
            {
                string path = item.Path;
                string problem = GalleryUpload.FileProblem(path);
                if (problem.Length > 0)
                {
                    problems.Add(item.Name + ": " + problem);
                    continue;
                }
                bool have = false;
                for (int i = 0; i < galleryChosenPaths.Count; i++)
                    if (string.Equals(galleryChosenPaths[i], path, StringComparison.OrdinalIgnoreCase))
                    { have = true; break; }
                if (!have) galleryChosenPaths.Add(path);
            }
            PaintGalleryChosen();
            PaintGalleryPage();
            SayGallery(string.Join(Environment.NewLine, problems));
        }

        static void GalleryRemoveChosen(string path)
        {
            if (galleryChosenPaths == null) return;
            for (int i = galleryChosenPaths.Count - 1; i >= 0; i--)
                if (string.Equals(galleryChosenPaths[i], path, StringComparison.OrdinalIgnoreCase))
                    galleryChosenPaths.RemoveAt(i);
            PaintGalleryChosen();
            PaintGalleryPage();
        }

        static void PaintGalleryChosen()
        {
            if (galleryChosenList == null) return;
            galleryChosenList.Children.Clear();
            int n = galleryChosenPaths == null ? 0 : galleryChosenPaths.Count;
            if (txtGalleryChosen != null)
                txtGalleryChosen.Text = n == 0 ? "No file chosen"
                    : (n == 1 ? Path.GetFileName(galleryChosenPaths[0])
                              : (n + " files chosen"));
            if (n == 0) return;

            for (int i = 0; i < galleryChosenPaths.Count; i++)
            {
                string path = galleryChosenPaths[i];
                bool video = GalleryUpload.IsVideo(path);
                var row = new Border();
                row.Theme = Look("Slab");
                row.Padding = new Thickness(8, 8, 8, 8);
                if (i > 0) row.Margin = new Thickness(0, 8, 0, 0);

                var grid = new Grid();
                grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                grid.ColumnDefinitions.Add(new ColumnDefinition());
                grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

                var thumb = new Border();
                thumb.Width = 56; thumb.Height = 56;
                thumb.ClipToBounds = true;
                thumb.Background = Res("Line");
                if (video)
                {
                    var kind = new TextBlock();
                    kind.Theme = Look("Small");
                    kind.Text = "Video";
                    kind.HorizontalAlignment = HorizontalAlignment.Center;
                    kind.VerticalAlignment = VerticalAlignment.Center;
                    thumb.Child = kind;
                }
                else
                {
                    var img = new GalleryPicture();
                    try
                    {
                        using (FileStream fs = File.OpenRead(path))
                            img.Source = Bitmap.DecodeToWidth(fs, 112);
                    }
                    catch (Exception ex) { Swallow.Note("Shell.PaintGalleryChosen thumb", ex); }
                    thumb.Child = img;
                }
                Grid.SetColumn(thumb, 0);
                grid.Children.Add(thumb);

                var meta = new StackPanel();
                meta.Margin = new Thickness(12, 0, 0, 0);
                meta.VerticalAlignment = VerticalAlignment.Center;
                var name = new TextBlock();
                name.Theme = Look("Body");
                name.Text = Path.GetFileName(path);
                name.TextTrimming = TextTrimming.CharacterEllipsis;
                meta.Children.Add(name);
                try
                {
                    long len = new FileInfo(path).Length;
                    var size = new TextBlock();
                    size.Theme = Look("Small");
                    size.Margin = new Thickness(0, 2, 0, 0);
                    if (len < 1024) size.Text = len + " B";
                    else if (len < 1024 * 1024) size.Text = (len / 1024) + " KB";
                    else size.Text = (len / (1024.0 * 1024.0)).ToString("0.0") + " MB";
                    meta.Children.Add(size);
                }
                catch (Exception ex) { Swallow.Note("Shell.PaintGalleryChosen size", ex); }
                // Its own description (#4575): the picture's alt text on the
                // site, which staff read at Accept. Kept by path, so a row
                // drawn again keeps what was typed.
                var alt = new TextBox();
                alt.Theme = Look("Field");
                alt.Margin = new Thickness(0, 6, 0, 0);
                alt.Padding = new Thickness(10, 6, 10, 6);
                alt.MaxLength = GalleryAlt.Most;
                alt.PlaceholderText = video ? "What the video shows, in a few words" : "What the picture shows, in a few words";
                AutomationProperties.SetName(alt, "Description of " + Path.GetFileName(path) + ", required");
                string had;
                alt.Text = galleryAlts.TryGetValue(path, out had) ? had : "";
                string altFor = path;
                alt.TextChanged += delegate { galleryAlts[altFor] = alt.Text ?? ""; };
                meta.Children.Add(alt);
                Grid.SetColumn(meta, 1);
                grid.Children.Add(meta);

                var rem = new Button();
                rem.Theme = Look("Ghost");
                rem.Content = "Remove";
                AutomationProperties.SetName(rem, "Remove " + Path.GetFileName(path) + " from the files to send");
                rem.Padding = new Thickness(10, 4, 10, 4);
                rem.VerticalAlignment = VerticalAlignment.Center;
                string hold = path;
                rem.Click += delegate { GalleryRemoveChosen(hold); };
                Grid.SetColumn(rem, 2);
                grid.Children.Add(rem);

                row.Child = grid;
                galleryChosenList.Children.Add(row);
            }
        }

        static void WireGalleryDrop()
        {
            if (galleryDrop == null) return;
            galleryDrop.AddHandler(DragDrop.DragEnterEvent, GalleryDropOver);
            galleryDrop.AddHandler(DragDrop.DragOverEvent, GalleryDropOver);
            galleryDrop.AddHandler(DragDrop.DragLeaveEvent, delegate (object s, DragEventArgs e)
            {
                galleryDrop.BorderBrush = Res("Edge");
                galleryDrop.Background = Res("Deep");
            });
            galleryDrop.AddHandler(DragDrop.DropEvent, delegate (object s, DragEventArgs e)
            {
                galleryDrop.BorderBrush = Res("Edge");
                galleryDrop.Background = Res("Deep");
                IStorageItem[] files = e.DataTransfer == null ? null : e.DataTransfer.TryGetFiles();
                if (files == null || files.Length == 0) return;
                GalleryAddChosen(GalleryLocalPaths(files));
            });
            galleryDrop.PointerReleased += delegate (object s, PointerReleasedEventArgs e)
            {
                if (e.InitialPressMouseButton != MouseButton.Left) return;
                Visual from = e.Source as Visual;
                if (from != null && from.FindAncestorOfType<Button>(true) != null) return;
                GalleryChooseFile();
            };
        }

        static void GalleryDropOver(object s, DragEventArgs e)
        {
            if (e.DataTransfer != null && e.DataTransfer.Contains(DataFormat.File))
            {
                e.DragEffects = DragDropEffects.Copy;
                galleryDrop.BorderBrush = Res("Accent");
                galleryDrop.Background = Res("AccentSoft");
            }
            else e.DragEffects = DragDropEffects.None;
            e.Handled = true;
        }

        static void GallerySendChosen()
        {
            if (!Discord.Linked)
            {
                SayGallery("Connect Discord first, so the site knows who is sending this.");
                return;
            }
            if (galleryChosenPaths == null || galleryChosenPaths.Count == 0)
            {
                SayGallery("Choose a picture or video to send first.");
                return;
            }
            string account = Discord.Ticket;
            string[] paths = galleryChosenPaths.ToArray();
            if (!(boxGalleryBy.SelectedItem is string by)) { SayGallery("Choose a credit name."); return; }
            // Every file needs its own description before anything goes (#4575).
            string[] alts = new string[paths.Length];
            for (int i = 0; i < paths.Length; i++)
            {
                string typed, why;
                galleryAlts.TryGetValue(paths[i], out typed);
                alts[i] = GalleryAlt.Clean(typed, out why);
                if (alts[i] == null)
                {
                    SayGallery(Path.GetFileName(paths[i]) + ": " + why);
                    return;
                }
            }
            string note = boxGalleryNote == null ? "" : boxGalleryNote.Text;
            gallerySending = true;
            PaintGalleryPage();
            SayGallery(paths.Length == 1
                ? "Sending that to thornswood.net..."
                : ("Sending " + paths.Length + " files to thornswood.net..."));

            ThreadPool.QueueUserWorkItem(delegate
            {
                int ok = 0;
                string firstBad = "";
                string firstCopy = "";
                for (int i = 0; i < paths.Length; i++)
                {
                    string copyBad;
                    if (Discord.Ticket != account) break;
                    string bad = Gallery.Submit(paths[i], by, note, alts[i], out copyBad, account);
                    if (bad.Length == 0) ok++;
                    else if (firstBad.Length == 0) firstBad = Path.GetFileName(paths[i]) + ": " + bad;
                    if (copyBad.Length > 0 && firstCopy.Length == 0) firstCopy = copyBad;
                }
                // A smaller copy that did not go (#3218) is said after the rest.
                string copyNote = firstCopy.Length > 0 ? " " + firstCopy : "";
                Dispatcher.UIThread.Post(new Action(delegate
                {
                    gallerySending = false;
                    if (Discord.Ticket != account) { PaintGalleryPage(); return; }
                    if (ok == paths.Length)
                    {
                        galleryChosenPaths.Clear();
                        galleryAlts.Clear();
                        PaintGalleryChosen();
                        if (boxGalleryNote != null) boxGalleryNote.Text = "";
                        SayGallery((ok == 1
                            ? "Sent. It is waiting for staff to Accept it onto the gallery."
                            : ("Sent " + ok + " files. They are waiting for staff to Accept.")) + copyNote);
                        BuildGalleryPage();
                    }
                    else if (ok > 0)
                    {
                        galleryChosenPaths.Clear();
                        galleryAlts.Clear();
                        PaintGalleryChosen();
                        SayGallery("Sent " + ok + " of " + paths.Length + ". " + firstBad + copyNote);
                        BuildGalleryPage();
                    }
                    else
                    {
                        SayGallery(firstBad.Length > 0 ? firstBad : "Nothing was sent.");
                        PaintGalleryPage();
                    }
                }));
            });
        }

        /// <summary>shown is the smaller copies the card showed (#3218).</summary>
        static void GalleryAccept(string name, int[] shown)
        {
            SayGallery("Accepting " + name + "...");
            ThreadPool.QueueUserWorkItem(delegate
            {
                string bad = Gallery.Approve(name, shown);
                Dispatcher.UIThread.Post(new Action(delegate
                {
                    if (bad.Length == 0)
                    {
                        SayGallery("Accepted. It is on the gallery and will show on Play.");
                        BuildGalleryPage();
                    }
                    else SayGallery(bad);
                }));
            });
        }

        static async void GalleryDeletePending(string name)
        {
            if (!await Ask.YesNoAsync("Delete this waiting submission?", "Thornswood", Ask.Icon.Warning, true, "Delete", "Keep it")) return;
            SayGallery("Deleting " + name + "...");
            ThreadPool.QueueUserWorkItem(delegate
            {
                // Same staff queue door as the old Reject; UI no longer says Reject.
                string bad = Gallery.Reject(name);
                Dispatcher.UIThread.Post(new Action(delegate
                {
                    if (bad.Length == 0)
                    {
                        SayGallery("Deleted. It is off the gallery queue.");
                        BuildGalleryPage();
                    }
                    else SayGallery(bad);
                }));
            });
        }

        static async void GalleryTakeDown(string name)
        {
            if (!await Ask.YesNoAsync("Delete this gallery submission?", "Thornswood", Ask.Icon.Warning, true, "Delete", "Keep it")) return;
            SayGallery("Taking " + name + " down...");
            ThreadPool.QueueUserWorkItem(delegate
            {
                string bad = Gallery.TakeDown(name);
                Dispatcher.UIThread.Post(new Action(delegate
                {
                    if (bad.Length == 0)
                    {
                        SayGallery("Taken down. It is no longer on the gallery or on Play.");
                        BuildGalleryPage();
                    }
                    else SayGallery(bad);
                }));
            });
        }

        /// <summary>
        /// How long the banner and each picture stay up on Play before the
        /// next fades in (round seven: about 14 seconds, a slow turn).
        /// </summary>
        static readonly TimeSpan GalleryTurn = TimeSpan.FromSeconds(14);

        /// <summary>
        /// The gallery picture that is the backdrop now, or null while the
        /// banner is. The banner's moving copy stops while a picture covers it.
        /// </summary>
        static Gallery.Shot shotUp;

        static void MakeGalleryTimer()
        {
            if (galleryTimer != null) return;
            galleryTimer = new DispatcherTimer();
            galleryTimer.Interval = GalleryTurn;
            galleryTimer.Tick += delegate { ShowNextShot(); };
            win.StateChanged += delegate { GalleryDecide(); };
            win.Opened += delegate { GalleryDecide(); };
        }

        /// <summary>
        /// Turns the backdrop on Play: the banner, then each approved picture
        /// in turn, then the banner again (round seven). A picture's image is
        /// fetched on a pool thread the first time it is shown and kept after
        /// that; a picture that will not load leaves what is up in place and
        /// the next tick turns past it.
        /// </summary>
        static void ShowNextShot() { TurnGallery(1); }

        /// <summary>One step on (1) or back (-1) through the banner and the pictures.</summary>
        static void TurnGallery(int step)
        {
            if (galleryShots == null || galleryShots.Count == 0) { ShowBanner(); return; }
            // -1 is the banner, then 0 to Count - 1 the pictures.
            int slots = galleryShots.Count + 1;
            int at = shotUp == null ? -1 : galleryAt;
            int next = ((at + 1 + step) % slots + slots) % slots - 1;
            if (next < 0) { galleryAt = -1; ShowBanner(); return; }
            galleryAt = next;
            Gallery.Shot shot = galleryShots[galleryAt];

            if (shot.Image != null) { ShowShot(shot); return; }

            ThreadPool.QueueUserWorkItem(delegate
            {
                Bitmap bi = Gallery.Fetch(shot);
                if (bi == null) return;
                Dispatcher.UIThread.Post(new Action(delegate { ShowShot(shot); }));
            });
        }

        /// <summary>
        /// Fades the picture in over the whole backdrop, on whichever of the
        /// two layers is not showing, and puts its credit up.
        /// </summary>
        static void ShowShot(Gallery.Shot shot)
        {
            if (shot == null || shot.Image == null) return;
            if (galleryImage != null)
            {
                GalleryPicture back = galleryImageNext;
                GalleryPicture to = galleryImage, from = back;
                if (back != null && galleryImage.Opacity > 0.5) { to = back; from = galleryImage; }
                to.Source = shot.Image;
                to.Opacity = 1;
                if (from != null) from.Opacity = 0;
            }
            if (galleryBy != null)
                galleryBy.Text = (shot.By != null && shot.By.Length > 0)
                    ? "By " + shot.By
                    : "";
            shotUp = shot;
            BackdropDecide();
            headerVideoDecide();
        }

        /// <summary>The banner back as the backdrop: both picture layers fade out and the credit goes.</summary>
        static void ShowBanner()
        {
            if (galleryImage != null) galleryImage.Opacity = 0;
            if (galleryImageNext != null) galleryImageNext.Opacity = 0;
            shotUp = null;
            BackdropDecide();
            headerVideoDecide();
        }

        /// <summary>
        /// The backdrop for the page that is open: on Play the banner or the
        /// gallery picture, sharp, and the picture's credit while one is up;
        /// on every other page the picture blurred and darkened under the
        /// cards (round seven).
        /// </summary>
        static void BackdropDecide()
        {
            if (win == null || pages == null || pages[PagePlay] == null) return;
            bool onPlay = pages[PagePlay].IsVisible;
            if (galleryCard != null)
            {
                bool hasPictures = galleryShots != null && galleryShots.Count > 0;
                galleryCard.IsVisible = onPlay && (hasPictures || win.HeaderArtVideo.IsVisible);
                win.BtnGalleryPrev.IsVisible = win.BtnGalleryNext.IsVisible = hasPictures;
                if (galleryBy != null) galleryBy.IsVisible = shotUp != null;
            }
            var art = win.HeaderArt;
            var dim = win.BackdropDim;
            if (dim != null && dim.IsVisible == onPlay) dim.IsVisible = !onPlay;
            if (art != null)
            {
                bool blurred = art.Effect != null;
                if (blurred == onPlay) art.Effect = onPlay ? null : new BlurEffect { Radius = 26 };
            }
        }

        /// <summary>
        /// Runs the Play spotlight rotation only when the Play page is up, the
        /// window is not minimised and no game is running, and never while the
        /// person paused it or has the pointer or keyboard focus on it (#4133,
        /// ShellPlayPause.cs).
        /// </summary>
        static void GalleryDecide()
        {
            if (galleryTimer == null || galleryShots == null) return;
            bool seen = win.IsVisible && pages != null && pages[PagePlay] != null &&
                        pages[PagePlay].IsVisible &&
                        win.WindowState != WindowState.Minimized && !playing &&
                        !galleryPaused && !GalleryHeld();
            if (seen) { if (!galleryTimer.IsEnabled) galleryTimer.Start(); }
            else { if (galleryTimer.IsEnabled) galleryTimer.Stop(); }
        }

        /// <summary>Back or next on the credit: turns now, and the next turn is a full 14 seconds away.</summary>
        static void StepGallery(int step)
        {
            TurnGallery(step);
            if (galleryTimer != null && galleryTimer.IsEnabled) { galleryTimer.Stop(); galleryTimer.Start(); }
        }

        static void Wire()
        {
            // The Play page names the server rather than addressing it. See the
            // note on BtnSrvCopy in Pages.cs.
            txtServer.Text = "Thornswood";
            chkAutoUpdate.IsChecked = cfg.AutoUpdate;
            // The rail is 92 wide (round seven): the version on a line of its
            // own, with its name in the hover and for a screen reader.
            txtVersion.Text = Updater.Version;
            ToolTip.SetTip(txtVersion, "launcher " + Updater.Version);
            AutomationProperties.SetName(txtVersion, "launcher " + Updater.Version);
            // The logo says Thornswood; under it the rail says Dev on the dev
            // build and nothing on main. The version line is not tagged as
            // well; that leftover truncated as "dev bu".
            if (cfg.IsDev)
            {
                txtServer.Text = "Thornswood Dev";
                if (txtBrandSmall != null) { txtBrandSmall.Text = "Dev"; txtBrandSmall.IsVisible = true; }
                if (txtBrandBig != null) txtBrandBig.Text = "Thornswood Dev";
                try { win.Title = "Thornswood Dev"; } catch (Exception ex) { Swallow.Note("Shell.ApplyConfig", ex); }
            }
            DrawServerPick();

            DrawBuildLine();
            // Source code, under the version lines: the fork at the commit the
            // six files beside this launcher were built from, or the credits
            // page's source section when the exe carries no record (#421).
            Button btnSource = win.BtnSource;
            string source = ClientRuntime.SourceUrl;
            if (string.IsNullOrEmpty(source)) source = cfg.SiteUrl.TrimEnd('/') + "/credits#source";
            ToolTip.SetTip(btnSource, "SkyMP is free software. This opens its source, with every change Thornswood made: " + source);
            btnSource.Click += delegate { Open(source); };
            txtStatusRight.Text = Paths.Root;
            chkKeepOpen.IsChecked = cfg.KeepLauncherOpen;
            chkCrashSnapshots.IsChecked = cfg.CrashSnapshots;
            DrawCrashFolder();
            if (chkMusic != null) chkMusic.IsChecked = cfg.MusicOn;
            if (sldMusic != null) sldMusic.Value = Math.Max(0, Math.Min(100, cfg.MusicVolume));
            MusicLabel();
            // The address, the port, the update source and the voice port are
            // not on this page any more. They are not settings: they are facts
            // about the server everybody connects to, they arrive in the update
            // and the launcher applies them. A box that lets somebody change
            // where the server is can only ever be wrong.
            //
            // Auto join is forced rather than offered for the same reason.
            // Unticking it left the person at a main menu with no way in and
            // nothing on screen saying why.
            if (!cfg.AutoJoin) { cfg.AutoJoin = true; cfg.Save(Paths.CfgFile); }
            // A request to the voice service. Somebody who came to uninstall
            // is not waiting on its answer, and Diagnostics asks again.
            if (!askedToUninstall) CheckVoice();

            // The emblem travels inside the exe rather than beside it, so the
            // update that replaces the launcher carries its artwork with it and
            // there is no second file to lose.
            Bitmap emblem = Art.Emblem();
            if (emblem != null)
            {
                win.Icon = new WindowIcon(emblem);
                var big = win.Emblem;
                if (big != null) { big.Source = emblem; big.IsVisible = true; }
                var small = win.EmblemSmall;
                if (small != null) { small.Source = Art.RailLogo(); small.IsVisible = true; }
            }
            else
            {
                WindowIcon own = Art.AppIcon();
                if (own != null) win.Icon = own;
            }

            // The landscape behind the title travels the same way. Without it
            // the band stays collapsed and keeps its pattern.
            ImageBrush headerArt = Art.Header();
            if (headerArt != null)
            {
                var band = win.HeaderArt;
                var picture = win.HeaderArtPicture;
                if (band != null && picture != null) { picture.Background = headerArt; band.IsVisible = true; }
                StartHeaderVideo();
            }
            // Menu music starts from the ApplicationIdle callback in Run.

            // Dragging the title bar, a double click on it and snapping are
            // Windows' own: the bar is the window's caption (TitleBar's
            // ElementRole in MainWindow.axaml), and a maximised window fits the
            // screen it is on with nothing hanging past the edges.
            btnMin.Click += delegate { win.WindowState = WindowState.Minimized; };
            btnMax.Click += delegate { win.WindowState = win.WindowState == WindowState.Maximized ? WindowState.Normal : WindowState.Maximized; };
            btnClose.Click += delegate { win.Close(); };

            for (int i = 0; i < navButtons.Length; i++)
            {
                int k = i;
                navButtons[i].Click += delegate { ShowPage(k); };
            }
            // Help is the site's, in the browser: the game has it on F7, and a
            // third copy here is the one that goes stale (#3146).
            Button navHelp = win.NavHelp;
            if (navHelp != null) navHelp.Click += delegate { Open(cfg.SiteUrl.TrimEnd('/') + "/help"); };

            WirePlayWhy();
            WireDiscordMenu();

            // For PlayPressedBy: the last key that went down on this window,
            // and whether the mouse or the keyboard was used last. Seen on the
            // way down to the control, before anything can handle it.
            win.AddHandler(InputElement.KeyDownEvent, delegate (object s, KeyEventArgs e)
            {
                lastKeyDown = e.Key;
                lastKeyDownAt = Stopwatch.GetTimestamp();
                lastKeyModifiers = e.KeyModifiers;
                lastInput = "keyboard";
            }, RoutingStrategies.Tunnel, true);
            win.AddHandler(InputElement.PointerPressedEvent, delegate (object s, PointerPressedEventArgs e)
            {
                lastInput = e.Pointer.Type == PointerType.Mouse ? "mouse" : e.Pointer.Type.ToString().ToLowerInvariant();
                if (e.GetCurrentPoint(win).Properties.IsLeftButtonPressed) leftButtonDown = true;
            }, RoutingStrategies.Tunnel, true);
            win.AddHandler(InputElement.PointerReleasedEvent, delegate (object s, PointerReleasedEventArgs e)
            {
                if (e.InitialPressMouseButton == MouseButton.Left) leftButtonDown = false;
            }, RoutingStrategies.Tunnel, true);
            btnPlay.Click += delegate
            {
                // What pressed it, into the log (#2215). Since 20 September the
                // game has started again within three seconds of closing 17
                // times on One, the person saying they quit with the mouse
                // through Steam's overlay, and only this button reaches
                // StartPlay from outside. Nothing said which input pressed it,
                // so the cause could not be measured; this line is that
                // measurement.
                LogOnly(PlayPressedBy());
                // Play means Play. Until 20 September this opened a bar of two
                // character slots and the slot's own button started the game;
                // the person picks at the game's main menu now.
                if (playing) { Play(); return; }
                StartPlay();
            };
            if (buttonDiscord != null) buttonDiscord.Click += delegate { ConnectDiscord(); };
            if (buttonDiscordOut != null) buttonDiscordOut.Click += delegate { SignOutDiscord(); };

            // The card above Play and Settings' button are one button in two
            // places (#3201). The card's used to run the update whatever the
            // card said, so under "Your mods are not installed yet" it ran an
            // update with nothing in it instead of opening the collection.
            btnUpdate.Click += delegate { InstallNowPressed(); };
            if (btnDowngrade != null) btnDowngrade.Click += delegate { RunDowngrade(); };
            btnInstallNow.Click += delegate { InstallNowPressed(); };

            if (chkMusic != null) chkMusic.Click += delegate
            {
                cfg.MusicOn = chkMusic.IsChecked == true;
                SetMusicStatus();
                cfg.Save(Paths.CfgFile);
                MusicDecide();
            };
            if (sldMusic != null) sldMusic.ValueChanged += delegate
            {
                cfg.MusicVolume = (int)Math.Round(sldMusic.Value);
                MusicLabel();
                MusicDecide();
                cfg.Save(Paths.CfgFile);
            };
            chkKeepOpen.Click += delegate
            {
                cfg.KeepLauncherOpen = chkKeepOpen.IsChecked == true;
                cfg.Save(Paths.CfgFile);
            };

            // A dev build copied beside Root before #5608 removes itself,
            // never with the main uninstaller: that one deletes Thornswood's
            // files out of the shared game folder, which would take the main
            // build down too. An install on the dev channel is the one
            // install, and uninstalls like any other.
            if (DevBuild.IsOldCopy(cfg))
            {
                btnUninstall.Content = "Remove the dev build";
                if (chkDeleteMods != null) chkDeleteMods.IsVisible = false;
                btnUninstall.Click += async delegate
                {
                    bool r = await Ask.YesNoAsync(
                        "Remove the dev build?\n\nThis launcher and its folder go. The main build, the game and your characters on the dev server are not touched.",
                        "Thornswood Dev", Ask.Icon.Question, yes: "Remove Dev", no: "Keep Dev");
                    if (!r) return;
                    try { Log(DevBuild.RemoveSelf()); }
                    catch (Exception ex) { Log("Could not remove the dev build: " + Failure.Say("Shell, removing the dev build", ex)); return; }
                    try { Voice.Stop(); } catch (Exception ex) { Swallow.Note("Shell.Wire", ex); }
                    Quit();
                };
            }
            else
            {
                btnUninstall.Click += delegate { DoUninstall(); };
            }
            if (btnServerDev != null) btnServerDev.Click += delegate { SwitchToDev(); };
            if (btnServerMain != null) btnServerMain.Click += delegate { SwitchToMain(); };
            if (btnCheckDiagnostics != null) btnCheckDiagnostics.Click += delegate { ShowPage(PageDiag); };

            btnSaveDisplay.Click += delegate { SaveDisplay(); };
            btnQuitGame.Click += async delegate
            {
                if (!Checks.GameRunning()) { Log("Skyrim is not running."); DrawStatus(); return; }
                bool r = await Ask.YesNoAsync(
                    "Close Skyrim now?\n\nAnything since your last save in that session is lost, and on a shared world "
                    + "the others will see you vanish.",
                    "Thornswood", Ask.Icon.Warning, yes: "Quit Skyrim", no: "Keep playing");
                if (!r) return;

                Begin(QuitGameNow());
            };
            chkCrashSnapshots.Click += delegate
            {
                // R185: on by default, with the person's saved choice retained. Crash Logger's own
                // switch follows at the next Play (CrashDump.Apply).
                cfg.CrashSnapshots = chkCrashSnapshots.IsChecked == true;
                try { cfg.Save(Paths.CfgFile); } catch (Exception ex) { Swallow.Note("Shell.Wire, cfg save", ex); }
                Log(cfg.CrashSnapshots
                    ? "Crash snapshots on. From the next Play, a crash saves one in " + CrashDump.KeptIn(cfg) + ". One can be 9 GB or more; each is kept until staff have looked at that crash, two at most."
                    : "Crash snapshots off. From the next Play none are written. Any already saved are left where they are.");
            };
            btnCrashFolder.Click += delegate { PickCrashFolder(); };
            chkLockRes.Click += delegate
            {
                cfg.LockResolution = chkLockRes.IsChecked == true;
                try { cfg.Save(Paths.CfgFile); } catch (Exception ex) { Swallow.Note("Shell.Wire, cfg save", ex); }
                Log(cfg.LockResolution
                    ? "Resolution locked. Play will leave it exactly as you set it."
                    : "Resolution unlocked. Play will match it to your screen.");
            };

            // Scan looks at everything and Fix puts right what it found, then
            // looks again and says what is left (#2627, ShellScanFix.cs).
            btnScan.Click += delegate { RunScan(true); };
            btnFix.Click += delegate { RunFix(); };

            chkAutoUpdate.Click += delegate
            {
                cfg.AutoUpdate = chkAutoUpdate.IsChecked == true;
                cfg.Save(Paths.CfgFile);
            };
            btnCheckNow.Click += delegate
            {
                Log("Checking for updates...");
                ThreadPool.QueueUserWorkItem(delegate { CheckUpdatesBackground(true); });
            };


            // Gallery page (#731): upload, refresh, report send/cancel.
            WireGalleryDrop();
            if (btnGalleryChoose != null) btnGalleryChoose.Click += delegate { GalleryChooseFile(); };
            win.BtnGalleryConnect.Click += delegate { ConnectDiscord(); };
            boxGalleryBy.SelectionChanged += delegate { PaintGalleryPage(); };
            boxGalleryReason.SelectionChanged += delegate { btnGalleryReportSend.IsEnabled = boxGalleryReason.SelectedIndex >= 0; };
            win.BoxGalleryFilter.SelectionChanged += delegate { FillGalleryGrid(galleryApproved, galleryPending, galleryPendingError); };
            win.BtnNewsRead.Click += delegate { MarkNewsRead(); };
            if (btnGallerySend != null) btnGallerySend.Click += delegate { GallerySendChosen(); };
            if (btnGalleryRefresh != null) btnGalleryRefresh.Click += delegate { BuildGalleryPage(); };
            if (btnGalleryReportCancel != null) btnGalleryReportCancel.Click += delegate { CloseGalleryReport(); };
            if (btnGalleryReportSend != null) btnGalleryReportSend.Click += delegate { SendGalleryReport(); };
            if (boxGalleryWhy != null)
                boxGalleryWhy.KeyDown += delegate (object s, KeyEventArgs e)
                {
                    if (e.Key == Key.Enter) { e.Handled = true; SendGalleryReport(); }
                    else if (e.Key == Key.Escape) { e.Handled = true; CloseGalleryReport(); }
                };

            WirePages();
            WireProgress();
            WireOwnGame();
            btnFolder.Click += delegate { Open(Paths.Root); };
            btnOpenLog.Click += delegate
            {
                if (File.Exists(Paths.LogFile)) Open(Paths.LogFile); else Log("Nothing has been logged yet.");
            };
            // Repair and Restore Windows folders were buttons here until
            // 17 Oct (#2627). Scan finds this build's own files changed or
            // missing and Windows' Skyrim folders left pointed at Thornswood,
            // and Fix runs the same steps (Upkeep.FixOnDisk).
            btnIcons.Click += async delegate
            {
                // Explorer goes away for a second, so this one says so first
                // rather than leaving somebody watching their taskbar vanish.
                bool r = await Ask.YesNoAsync(
                    "This throws away the pictures Windows has remembered for the shortcut and redraws them.\n\n" +
                    "The desktop and taskbar will blink once while Explorer restarts. Nothing is lost.\n\nGo ahead?",
                    "Thornswood", Ask.Icon.Question, yes: "Refresh icons", no: "Not now");
                if (!r) return;

                btnIcons.IsEnabled = false;
                Log("Refreshing the shortcut icon...");
                ThreadPool.QueueUserWorkItem(delegate
                {
                    string said;
                    try { said = Icons.Repair(); }
                    catch { said = "Could not refresh the icon."; }
                    Dispatcher.UIThread.Post((Action)delegate
                    {
                        btnIcons.IsEnabled = true;
                        Log(said);
                    });
                });
            };

            win.Closing += async delegate(object s, WindowClosingEventArgs e)
            {
                if (win.AskLayer.IsVisible) { e.Cancel = true; return; }
                // Not while Skyrim is being closed. Play or the update that
                // asked for it carries on once it is gone, window or no window.
                // The launcher ending itself (Quit) is not asked either.
                // What is running is said as it is: the line used to blame
                // Skyrim for every wait, the scan after an update among them
                // (#6129). An update that has to close the launcher closes it
                // the moment the last wait ends (LetWindowGo); before, its
                // close was dropped here and the launcher sat on Updating.
                if (!quitting && waitDepth > 0)
                {
                    e.Cancel = true;
                    string doing = stallDoing;
                    if (Velo.Staged)
                    {
                        closeWhenWaitsEnd = true;
                        Log("The update goes in as soon as the launcher has finished " + (string.IsNullOrEmpty(doing) ? "what it is doing" : doing) + ".");
                    }
                    else
                        Log("Wait for the launcher to finish " + (string.IsNullOrEmpty(doing) ? "what it is doing" : doing) + ", then close it.");
                    return;
                }
                if (!quitting && playing)
                {
                    e.Cancel = true;
                    bool r = await Ask.YesNoAsync(
                        "Skyrim is still running. Quit the game first, otherwise this session's saves end up in the wrong folder.\n\nClose the launcher anyway?",
                        "Thornswood", Ask.Icon.Warning, yes: "Close launcher", no: "Keep open");
                    if (r) Quit();
                    return;
                }
                if (timer != null) timer.Stop();
                Swap.Restore();
                try { Hold.Release(); } catch (Exception ex) { Swallow.Note("Shell.Wire, dispose", ex); }
                if (!playing) { try { Keep.Unpark(); } catch (Exception ex) { Swallow.Note("Shell.Wire", ex); } }
                if (cfg.StopServerOnExit && SkyMp.Stop()) Log("Stopped the server.");
            };

            timer = new DispatcherTimer();
            timer.Interval = TimeSpan.FromSeconds(2);
            timer.Tick += delegate
            {
                SetMusicStatus();
                // Every fifteenth two second tick, so the Server page has a
                // history to draw rather than one lonely bar.
                if (++pingTicks >= 15) { pingTicks = 0; StartPing(); }

                // Steam starting or closing redraws the Ready card, so it never
                // says "running" about a Steam that has closed or keeps "Steam
                // not running" up after Open Steam has started it (#3204).
                // Nothing else redraws the rows between page changes and scans.
                if (!playing)
                {
                    if (Checks.SteamStillRunning() != steamShown) DrawStatus();
                    // A collection update finished in Vortex takes the card
                    // down and asks for the updates that waited on it, with
                    // nothing pressed (#5136, ShellVortexWatch.cs).
                    WatchVortex();
                    return;
                }
                // Asks the game processes the last look found whether they are
                // still up, and lists the machine's processes only when none is
                // (#978). Same answer as GameRunning, on the same tick.
                if (Checks.GameStillRunning())
                {
                    // Who was picked at the game's menu, every tick. One file
                    // read, and nothing when the file says what it said last.
                    PollChoice();
                    return;
                }
                FinishGameSession();
            };
            timer.Start();
        }

        // Called on the window thread by the timer or when Play clears the prior game.
        static void FinishGameSession()
        {
            if (!playing) return;
            playing = false;
            Voice.GameEnded();
            MusicDecide();
            headerVideoDecide();
            GalleryDecide();
            // The log upload can use an exception exit even if Crash Logger did not write a report.
            string exceptionExit = Checks.TakeSkyrimExceptionExit();
            if (exceptionExit.Length > 0) LogOnly(exceptionExit);
            try { Presence.Stop(); } catch (Exception ex) { Swallow.Note("Shell.Wire, dispose", ex); }
            try { Hold.Release(); } catch (Exception ex) { Swallow.Note("Shell.Wire, dispose", ex); }
            Keep.TakeNote();
            Swap.Restore();
            {
                int parked = Keep.Unpark();
                if (parked > 0) Log("Put back " + parked + " parked " + (parked == 1 ? "plugin" : "plugins") + " from another server or build now that " + cfg.BuildName + " has closed.");
            }
            Stats.StoppedPlaying(Stopwatch.GetElapsedTime(playStartedAt));
            // The other end of the session for the site's log: how long it
            // ran, who was played, and why it stopped (a quit: the launcher
            // closes no game for an update since #5608). Off this thread and wrapped: the game has already closed and
            // nothing here is worth a wait on a network.
            double ranFor = Stopwatch.GetElapsedTime(playStartedAt).TotalMinutes;
            int playedAs = chosenId;
            string endBody = Discord.SessionEndBody(playedAs, ranFor, "quit");
            string endedSession = Discord.SessionId;
            Task<Action> capture = Task.Run(() => Discord.CaptureSessionLogs(endedSession));
            sessionLogCapture = capture;
            // Against the character, not just the install. Skyrim keeps its
            // own play time inside the save, and under SkyMP the character
            // is a change form on the server with no save here at all, so
            // the launcher is the only thing in a position to count, and
            // the site keeps the count with the account (#5938). The
            // character is whoever the menu's choice file named this
            // session; 0 when it never did, and then nothing is counted.
            // Since its pick, when Change character came first (#3128).
            TimeSpan counted = Stopwatch.GetElapsedTime(PlayCountedFrom());
            ThreadPool.QueueUserWorkItem(delegate
            {
                try { Chars.AddPlaytime(playedAs, counted); }
                catch (Exception ex) { PresenceLog("Could not add the play time of character " + playedAs + ": " + Failure.Say("Shell, play time of " + playedAs, ex, "thornswood.net")); }
                // The settings as the game left them, to the Discord
                // account that keeps them (#5939).
                try { YourSettings.SendBack(); }
                catch (Exception ex) { PresenceLog("Your settings were not sent to your Discord account: " + Failure.Say("Shell, sending settings", ex, "thornswood.net")); }
                try { Discord.SessionEnd(endBody); } catch (Exception ex) { Swallow.Note("Shell.Wire, dispose", ex); }
                // Then the logs, on the same thread so they go after the
                // row they attach to exists. This is the only moment they
                // can be collected: the game truncates its own logs under
                // Data\Platform at every game start, so anything not taken
                // now is gone. Until 22 September every report began by
                // asking the person to go and find four files themselves.
                Begin(SendCapturedSessionLogs(capture));
            });
            BuildStatRow();
            btnPlay.Content = "PLAY";
            btnQuitGame.IsVisible = false;
            gameClosedAt = Stopwatch.GetTimestamp();
            Log("Game closed after " + (int)Stopwatch.GetElapsedTime(playStartedAt).TotalMinutes + " minutes. Your Windows Skyrim folders are back to normal.");
            {
                // Where the crash log is, and the snapshot when the
                // person turned snapshots on (#2626). A snapshot is shown
                // with its size and they are asked whether to keep it,
                // since it can be 9 GB or more.
                // What Crash Logger was told at Play, not the box as it is
                // now, and off the window's thread: moving a 9 GB
                // snapshot to a folder on another drive is a copy that
                // takes minutes.
                bool keptAtPlay = CrashDump.AppliedAtPlay;
                string keptIn = CrashDump.KeptIn(cfg);
                DateTime crashSince = playStartedUtc;
                ThreadPool.QueueUserWorkItem(delegate
                {
                    string snapshot = null, crashed = null;
                    try { crashed = CrashDump.AfterSession(crashSince, keptAtPlay, keptIn, out snapshot); }
                    catch (Exception ex) { Swallow.Note("Shell.Wire, crash snapshot", ex); }
                    try
                    {
                        Dispatcher.UIThread.Post(new Action(delegate
                        {
                            if (crashed != null) Log(crashed);
                            if (snapshot != null) AskKeepSnapshot(snapshot, keptIn);
                        }));
                    }
                    catch (Exception ex) { Swallow.Note("Shell.Wire, crash snapshot", ex); }
                });
            }

            // The one failure that looks like everything else: a session
            // that ran the wrong Skyrim. Nothing else in here can be trusted
            // if this is wrong, so it is checked first and said plainly.
            string ranFrom = Checks.LastRunFrom();
            if (ranFrom.Length > 0 && !Checks.RanFromBuild())
                Log("That session ran Skyrim from " + ranFrom + ", not this build, so none of the mod list was in play.");

            // Skyrim rewrites the plugin list every time it runs, and it has
            // been known to drop entries. Better to say so the moment it
            // happens than to let it turn up as a refused connect later.
            // Off the window's thread, because Run now asks the server for
            // its manifest and the server is often mid restart at exactly
            // this moment, after an update.
            ThreadPool.QueueUserWorkItem(delegate
            {
                int broke = 0;
                try { foreach (Issue i in Verify.Run(cfg)) if (i.Blocking) broke++; } catch (Exception ex) { Swallow.Note("Shell.Wire", ex); }
                if (broke == 0) return;
                try
                {
                    Dispatcher.UIThread.Post(new Action(delegate
                    {
                        Log("Skyrim changed your plugin list on the way out, " + broke +
                            (broke == 1 ? " problem" : " problems") + ". Mods, then Fix.");
                    }));
                }
                catch (Exception ex) { Swallow.Note("Shell.Wire", ex); }
            });

            DrawStatus();
            win.WindowState = WindowState.Normal;
            win.Activate();

            // A launcher update found while the game ran waited for it
            // (the half hourly check skips a session). The check's answer
            // takes it now when automatic updates are on (UpdateBySelf,
            // #3202), as it takes any update it finds; LauncherCheckDue
            // keeps it from asking GitHub again so soon after the last.
            ThreadPool.QueueUserWorkItem(delegate { CheckUpdatesBackground(false); });
        }

        /// <summary>
        /// At startup, from a pool thread: a game with no window left over from a
        /// crash is ended quietly, because there is nothing on screen to lose. A
        /// game somebody is looking at is left alone. Returns a line for the log,
        /// or null when there was nothing to do.
        /// </summary>
        static string ClearLeftovers()
        {
            if (!Checks.GameRunning() || Checks.GameVisible()) return null;
            // A game that is still starting has no window yet either. With this
            // mod list Skyrim takes the better part of a minute to put one up
            // and skse64_loader hands over well before that, so a launcher
            // opened in those seconds reads a session that is loading in as the
            // leftovers of a crashed one and kills it. Anything younger than
            // three minutes is left alone; a crash worth clearing is older than
            // that by the time somebody has opened the launcher again, and
            // Clear is there for the rest.
            if (JustStarted(180)) return null;
            int n = Checks.CloseGame();
            string still = Checks.StuckReport();
            if (still.Length > 0) return "Something Skyrim left behind would not close. " + still;
            return n > 0 ? "Closed " + n + " Skyrim process" + (n == 1 ? "" : "es") + " left over from the last session." : null;
        }

        /// <summary>
        /// True when one of the game's processes started fewer than this many
        /// seconds ago. A start time that cannot be read counts as old, the same
        /// call Checks.GameProcesses makes about a path it cannot read: a
        /// process that has already fallen over is the one that hides its own
        /// details, and those are the ones worth closing.
        /// </summary>
        static bool JustStarted(int seconds)
        {
            List<Process> ps = Checks.GameProcesses();
            bool young = false;
            foreach (Process p in ps)
            {
                DateTime started;
                try { started = p.StartTime; }
                catch { continue; }
                if ((DateTime.UtcNow - started.ToUniversalTime()).TotalSeconds < seconds) { young = true; break; }
            }
            foreach (Process p in ps) { try { p.Dispose(); } catch (Exception ex) { Swallow.Note("Shell.JustStarted, dispose", ex); } }
            return young;
        }

        static void Open(string path)
        {
            try { Process.Start(new ProcessStartInfo(path) { UseShellExecute = true }); }
            catch (Exception ex) { Log("Could not open it: " + Failure.Say("Shell, opening a file", ex)); }
        }

        // ------------------------------------------------------------- checks
        static bool DrawStatus()
        {
            // The checklist now lives on the Diagnostics page and Play shows a
            // one line summary of it (UpdateReadySummary). See #607.
            //
            // The rows are updated in place rather than cleared and rebuilt
            // every time. Rebuilding them on every scan, recheck and update
            // check made the list flash and re-say itself even when nothing had
            // changed, which #607 asked to stop: "it shouldn't say checking
            // every time it checks, it should just update in place if numbers
            // change". Only a row whose text or colour actually differs is
            // touched now, so an unchanged pass moves nothing on screen.
            //
            // The build and the collection revision come first, so the rows
            // judge the same reading the card above Play does (#6944): the
            // Mods row fails for a collection behind or ahead of the server,
            // which holds Play, and the Ready card says so. The comment where
            // they are used, below, says why each is read the way it is.
            bool wrongBuild = Downgrade.Needed(cfg);
            // One current observation per draw, with no stale cache between draws.
            int collectionRevision = updateBar != null && btnInstallNow != null && !wrongBuild ? Checks.CollectionRevision(cfg) : 0;
            List<Check> checks = Checks.All(cfg, collectionRevision);
            bool all = true;
            var blocking = new List<Check>();
            foreach (Check c in checks)
            {
                // An advisory row that fails is drawn amber and leaves Play
                // alone. See Check.Advisory.
                if (c.Blocks) { all = false; blocking.Add(c); }
                // What the rows now say about Steam, for the tick to compare.
                if (c.Name == Checks.SteamRow) steamShown = c.Ok;
            }

            DrawDiagnosticChecks(checks);

            readyCount = checks.Count;
            UpdateReadySummary(blocking);

            // No card here. It said the same thing as the bar above Play, which
            // lives in its own grid row below the scroller, so the two stacked
            // and the bar sat on top of the card. One message, in the louder
            // of the two places.

            // Connect Discord is put back here as well as in RefreshDiscord.
            //
            // Being refused for a role greyed it out and left it that way, so
            // somebody who was given the role a minute later had no way to
            // reconnect without closing the whole launcher and opening it
            // again. DrawStatus runs on every page change, every scan and every
            // recheck, so pinning the button's state to whether a link is
            // actually in flight means it comes back on its own.
            if (buttonDiscord != null) buttonDiscord.IsEnabled = !linkingDiscord;

            // Whether the mods are on this machine is a fact about this
            // machine, so it decides this, not the timing of a web request.
            // The collection bar went up only inside the update check, which
            // meant anybody whose check had not landed yet, or who could not
            // reach the site at all, got a red "Mods  32 plugins" row on this
            // page and nothing whatsoever to press. A link to the collection
            // is the single thing somebody in that state needs.
            // Guarded, because DrawStatus has always been safe to call before
            // the update card's own controls are resolved and this is the
            // first thing in it that touches them.
            //
            // The wrong Skyrim build comes before the mods. The downgrade needs
            // nothing from the collection, and Vortex deploying onto files the
            // downgrade then copies over is the same work twice, so while the
            // exe is wrong the collection card stays down and the downgrade
            // card is the one thing on this page to press. The collection card
            // comes up by itself once the build is right. A real update still
            // outranks both, below, because an update can carry a new expected
            // build and settle the question by itself.
            //
            // Only the game Thornswood runs counts (#1218). A Steam copy that
            // moved on after Thornswood's own folder was made no longer brings
            // the card up: the folder holds 1.6.1170 itself and follows Vortex
            // whatever build the Steam copy is on.
            //
            // wrongBuild and collectionRevision are read at the top, before the
            // rows (#6944).
            if (updateBar != null && btnInstallNow != null && ModsMissing(collectionRevision) && !wrongBuild)
            {
                ShowCollectionBar(collectionRevision);
            }
            else if (collectionBarUp && updateBar != null && btnInstallNow != null)
            {
                collectionBarUp = false;
                InstallLabel("Install now");
                updateBar.IsVisible = false;
                InstallShown(false);
            }

            // Mods that could not be confirmed (Djinn, 2 Oct). CollectionProblem
            // answers "" when it cannot read the revision Vortex installed, which
            // left no card and no way to the collection on this page at all.
            // This is a note, not a hold: Play is not shut for it, because a
            // revision that cannot be read is not proof the mods are wrong.
            if (updateBar != null && btnInstallNow != null && !collectionBarUp && !updatePending &&
                !wrongBuild && !playing && !playBar.Active)
            {
                bool unsure = CollectionUnconfirmed(collectionRevision);
                if (unsure && (collectionNoteUp || !updateBar.IsVisible))
                {
                    txtUpdateTitle.Text = "Your mods could not be confirmed";
                    txtUpdateNote.Text = Checks.CollectionStateLocked
                        ? VortexOpenNote(collectionRevision)
                        : "The launcher could not read which revision of the Thornswood collection " +
                          "Vortex has installed. If you have not installed it, or are not sure, open " +
                          "the collection and let Vortex install or update it. Play is not held for this.";
                    InstallLabel(CollectionButtonText(collectionRevision));
                    btnInstallNow.IsEnabled = true;
                    updateBar.IsVisible = true;
                    InstallShown(true);
                    collectionNoteUp = true;
                }
                else if (!unsure && collectionNoteUp)
                {
                    collectionNoteUp = false;
                    InstallLabel("Install now");
                    updateBar.IsVisible = false;
                    InstallShown(false);
                }
            }
            else if (collectionNoteUp)
            {
                // An update or the collection card took the bar, or the game is
                // running: the note steps aside and leaves the bar to them.
                collectionNoteUp = false;
                if (!collectionBarUp && !updatePending && updateBar != null && btnInstallNow != null)
                {
                    InstallLabel("Install now");
                    updateBar.IsVisible = false;
                    InstallShown(false);
                }
            }
            // What the card or note was just drawn from, for the tick's look at
            // Vortex (ShellVortexWatch.cs, #5136), which draws it again only
            // when Vortex's answer moves away from this.
            collectionDrawn = CollectionKey(collectionRevision, CollectionProblem(collectionRevision));
            SayCollectionHold(collectionRevision);

            // Wrong Skyrim build: the one thing on this page with a button that
            // fixes it. Below the update bar in priority, because an update can
            // carry a new expected build and settle the question by itself.
            if (downgradeBar != null)
            {
                bool updateUp = updateBar != null && updateBar.IsVisible;
                downgradeBar.IsVisible = wrongBuild && !updateUp && !playing;
                if (btnDowngrade != null) btnDowngrade.IsEnabled = !Downgrade.Busy && !ownGameBusy;
                if (txtDowngradeTitle != null)
                    txtDowngradeTitle.Text = Paths.Collection ? "Skyrim on Steam is not on the server's build"
                        : OwnGame.Active && OwnGame.Changed().Count > 0 ? "Some of Skyrim's own files in Thornswood's folder changed"
                        : "Skyrim is on the wrong build";
            }

            bool working = playBar.Active;
            btnPlay.IsEnabled = termsAccepted && all && !playing && !updatePending && !collectionBarUp && !ownGameBusy && !working;
            if (win.BtnReviewTerms != null)
            {
                win.BtnReviewTerms.IsVisible = !termsAccepted && !playing && !termsChecking;
                win.BtnReviewTerms.IsEnabled = !termsChecking;
            }
            if (!working) HidePlayFill();
            // Only worth offering while there is something to quit, and it is
            // the one control on this page that stays live during a session.
            if (btnQuitGame != null)
                btnQuitGame.IsVisible = Checks.GameRunning();

            // Missing mods outrank everything else here. The collection path
            // sets updatePending false, so the old order fell through to the
            // last branch and put PLAY back on a button that could not play:
            // the bar said install the mods and the button said go.
            // Work that reports how far it has got (#1145): the button is the
            // progress bar, and says what is going on and how much is left.
            // ShellProgress.cs paints the fill; this keeps the words when
            // anything else redraws the button in the meantime.
            if (!termsAccepted && !playing)
            {
                btnPlay.Content = "PLAY";
                ToolTip.SetTip(btnPlay, termsChecking ? "Checking terms" : "Terms not accepted");
            }
            else if (working && !playing)
            {
                btnPlay.Content = PlayBarCaption(playBar.Text);
                ToolTip.SetTip(btnPlay, "Play comes back when this is done.");
            }
            // The game folder itself is being made or brought up to date, so
            // there is nothing complete to start yet.
            else if (ownGameBusy && !playing)
            {
                btnPlay.Content = "PREPARING THE GAME FOLDER";
                ToolTip.SetTip(btnPlay, "Thornswood's own Skyrim folder is being brought up to date from Vortex. Play comes back when it is done.");
            }
            // Ahead is the server's to fix, not the person's (#4115). It used to
            // read INSTALL THE MODS FIRST and say to open the collection, which
            // cannot help and, from the newest revision, can only lead further on.
            else if (collectionBarUp && !playing && CollectionProblem(collectionRevision) == "ahead")
            {
                btnPlay.Content = "WAITING FOR THE SERVER";
                ToolTip.SetTip(btnPlay, "The server was built against collection revision " + Updater.ServerCollectionRevision +
                                  " and this copy is on " + collectionRevision + ". Nothing needs installing. " +
                                  "Play opens once the server is rebuilt on your revision.");
            }
            else if (collectionBarUp && !playing)
            {
                btnPlay.Content = CollectionProblem(collectionRevision) == "stale" ? "UPDATE THE MODS FIRST" : "INSTALL THE MODS FIRST";
                ToolTip.SetTip(btnPlay, "Open the collection from the card above, install the revision it opens in Vortex, then come back.");
            }
            else if (updatePending && !playing)
            {
                btnPlay.Content = updateAnswered ? "UPDATE FIRST" : "CHECKING...";
                ToolTip.SetTip(btnPlay, updateAnswered
                    ? "There is an update waiting. Install it and Play comes back."
                    : "Asking GitHub for updates before letting anybody in. A moment.");
            }
            else if (wrongBuild && !playing && !collectionBarUp)
            {
                btnPlay.Content = Downgrade.Busy ? "DOWNGRADING..." : "DOWNGRADE FIRST";
                ToolTip.SetTip(btnPlay, ModsMissing()
                    ? "This Skyrim is not build 1.6.1170. The card above puts it right; the mods come after that."
                    : "This Skyrim is not build 1.6.1170. The card above puts it right.");
            }
            // A shared Skyrim is not an install this supports, so the button
            // says the thing that fixes it rather than saying PLAY and then
            // refusing. Pressing it goes to OwnGameRequired in ShellOwnGame.cs,
            // which offers the folder when it can be made and names the one
            // thing in the way when it cannot.
            //
            // Ranked BELOW the four above on purpose. Every one of them is also
            // a reason OwnGame.WhyNot gives for the folder not being makeable
            // yet: the mods have to be deployed, the build has to be right.
            // Putting this first would tell somebody to make a folder that
            // cannot be made, and hide the step that actually unblocks them.
            else if (Paths.Collection && !playing)
            {
                btnPlay.Content = "MAKE THORNSWOOD'S OWN FOLDER";
                ToolTip.SetTip(btnPlay, NoOwnFolderYet() + " This gives Thornswood a folder " +
                    "of its own. It takes a few minutes and the launcher restarts when it is done.");
            }
            else if (!playing)
            {
                ToolTip.SetTip(btnPlay, null);
                btnPlay.Content = "PLAY";
            }
            return all;
        }

        /// <summary>
        /// Keep the healthy checklist folded unless its reader opens it.
        /// </summary>
        static void DrawDiagnosticChecks(List<Check> checks)
        {
            if (statusList == null) return;
            bool everyCheckPasses = checks.TrueForAll(c => c.Ok);
            win.BtnFoldChecks.IsVisible = everyCheckPasses && showChecks;
            if (everyCheckPasses && !showChecks)
            {
                if (statusList.Children.Count != 1 || statusList.Children[0].Tag as string != "folded")
                {
                    statusList.Children.Clear();
                    Border folded = StatusRow(); folded.Tag = "folded";
                    statusList.Children.Add(folded);
                    var row = (Grid)folded.Child;
                    var more = (Button)row.Children[3];
                    more.Content = "Show them"; more.IsVisible = true;
                    more.Click += delegate { showChecks = true; DrawStatus(); };
                }
                var line = (Grid)((Border)statusList.Children[0]).Child;
                ((Ellipse)line.Children[0]).Fill = Res("Ok");
                ((TextBlock)line.Children[1]).Text = "All " + checks.Count + " checks pass";
                return;
            }
            if (statusList.Children.Count != checks.Count || (statusList.Children.Count > 0 && statusList.Children[0].Tag as string == "folded"))
            {
                statusList.Children.Clear();
                for (int i = 0; i < checks.Count; i++) statusList.Children.Add(StatusRow());
            }
            for (int i = 0; i < checks.Count; i++) FillStatusRow((Border)statusList.Children[i], checks[i]);
        }

        /// <summary>
        /// One empty checklist row for the Ready to launch list on Diagnostics.
        /// Built once and then filled by FillStatusRow, so the list is not torn
        /// down and rebuilt on every pass (#607). The shape is a Border holding
        /// a three column Grid: a dot, the name, and the detail.
        /// </summary>
        static Border StatusRow()
        {
            var row = new Grid();
            row.Margin = new Thickness(0, 0, 0, 1);
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(2, GridUnitType.Star) });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            var back = new Border();
            back.Background = Res("Card");
            back.BorderBrush = Res("Line");
            back.BorderThickness = new Thickness(1);
            back.Padding = new Thickness(14, 7);
            back.Margin = new Thickness(0, 0, 0, 5);

            var dot = new Ellipse();
            dot.Width = 7; dot.Height = 7;
            dot.Margin = new Thickness(0, 0, 12, 0);
            dot.VerticalAlignment = VerticalAlignment.Center;
            Grid.SetColumn(dot, 0); row.Children.Add(dot);

            var t1 = new TextBlock();
            t1.FontSize = 13; t1.Foreground = Res("Ink");
            t1.VerticalAlignment = VerticalAlignment.Center;
            Grid.SetColumn(t1, 1); row.Children.Add(t1);

            var t2 = new TextBlock();
            t2.FontSize = 11.5;
            t2.VerticalAlignment = VerticalAlignment.Center;
            t2.TextWrapping = TextWrapping.Wrap;
            t2.TextAlignment = TextAlignment.Right;
            Grid.SetColumn(t2, 2); row.Children.Add(t2);

            var action = new Button { Content = "Fix", Theme = Look("Solid"), Padding = new Thickness(8, 3), Margin = new Thickness(10, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center, IsVisible = false };
            Grid.SetColumn(action, 3); row.Children.Add(action);
            action.Click += delegate
            {
                var selected = action.Tag as Check;
                if (selected == null || selected.Ok) return;
                ActOnCheck(selected);
            };

            back.Child = row;
            return back;
        }

        /// <summary>
        /// Fills one row from a check, touching only what has actually changed
        /// so an unchanged pass moves nothing on screen. Res returns the one
        /// cached brush per key, so a reference match means the colour is the
        /// same and does not need setting again.
        /// </summary>
        static void FillStatusRow(Border back, Check c)
        {
            if (back == null) return;
            var row = back.Child as Grid;
            if (row == null || row.Children.Count < 3) return;
            var dot = row.Children[0] as Ellipse;
            var t1 = row.Children[1] as TextBlock;
            var t2 = row.Children[2] as TextBlock;
            var action = row.Children[3] as Button;
            if (action != null)
            {
                action.Tag = c;
                action.IsVisible = !c.Ok;
                action.Content = CheckAction(c);
                AutomationProperties.SetName(action, CheckAction(c) + ": " + c.Name);
                if (CheckAction(c) == "Fix") ToolTip.SetTip(action, "Run Scan and Fix for the detected problems.");
                else ToolTip.SetTip(action, null);
            }

            IBrush wantDot = Res(c.Ok ? "Ok" : c.Advisory ? "Warn" : "Bad");
            if (dot != null && !ReferenceEquals(dot.Fill, wantDot)) dot.Fill = wantDot;

            if (t1 != null && t1.Text != c.Name) t1.Text = c.Name;

            if (t2 != null)
            {
                if (t2.Text != c.Detail) t2.Text = c.Detail;
                IBrush wantT2 = Res(c.Ok ? "Muted" : c.Advisory ? "Warn" : "Bad");
                if (!ReferenceEquals(t2.Foreground, wantT2)) t2.Foreground = wantT2;
            }
        }

        /// <summary>
        /// The checklist on the Play page. Each failed check shows its words
        /// and action; an unchanged pass keeps the same controls and focus.
        /// The Diagnostics button opens the full readings.
        /// </summary>
        static void UpdateReadySummary(List<Check> blocking)
        {
            bool all = blocking.Count == 0;
            if (dotReady != null)
            {
                IBrush want = Res(all ? "Ok" : "Bad");
                if (!ReferenceEquals(dotReady.Fill, want)) dotReady.Fill = want;
            }
            if (txtReadyTitle != null)
            {
                string title = blocking.Count == 0 && readyCount > 0 ? "All " + readyCount + " checks pass" : ReadyTitle(blocking);
                if (txtReadyTitle.Text != title) txtReadyTitle.Text = title;
                string tip = blocking.Count > 1 ? ReadyList(blocking) : null;
                if (!Equals(ToolTip.GetTip(txtReadyTitle), tip)) ToolTip.SetTip(txtReadyTitle, tip);
                IBrush ink = Res(all ? "Ink" : "Bad");
                if (!ReferenceEquals(txtReadyTitle.Foreground, ink)) txtReadyTitle.Foreground = ink;
            }
            if (readyList != null)
            {
                // Every failed check, including the first, has its own action.
                // Keep controls in place to preserve focus during background checks.
                while (readyList.Children.Count > blocking.Count)
                    readyList.Children.RemoveAt(readyList.Children.Count - 1);
                for (int i = 0; i < blocking.Count; i++)
                {
                    if (i == readyList.Children.Count)
                        readyList.Children.Add(ActionRow(delegate(object selected) { ActOnCheck((Check)selected); }));
                    Check check = blocking[i];
                    FillActionRow((Grid)readyList.Children[i], check, ProblemWords(check), CheckAction(check), "Bad",
                        CheckAction(check) == "Fix" ? "Run Scan and Fix for the detected problems." : null);
                }
                readyList.IsVisible = blocking.Count > 0;
            }
            if (btnCheckDiagnostics != null)
                btnCheckDiagnostics.IsVisible = !all;
        }

        /// <summary>
        /// What the Steam row said when the rows were last drawn. The two
        /// second tick redraws when Steam's answer differs from it.
        /// </summary>
        static bool steamShown;

        /// <summary>
        /// The Open Steam action while Steam is not running (#3204).
        /// Opens Steam's own window through its
        /// steam://open/main link, rather than the tray start Fix makes,
        /// because whoever presses it wants Steam in front of them to sign
        /// in. The card turns green by itself once steam.exe is up (the two
        /// second tick, above).
        /// </summary>
        static void OpenSteam()
        {
            if (Downgrade.AskSteam("steam://open/main", Log))
                Log("Opening Steam. Sign in if it asks; the Ready card turns green once Steam is running.");
            else
                Log("Steam could not be opened from here. Start Steam yourself, signed in to the account that owns Skyrim.");
        }

        /// <summary>The heading over the actionable list of problems.</summary>
        static string ReadyTitle(List<Check> blocking)
        {
            if (blocking.Count == 0) return "Everything checks out";
            return blocking.Count == 1 ? "1 problem" : blocking.Count + " problems";
        }

        static string CheckAction(Check check)
        {
            if (check.Name == Checks.SteamRow) return "Open Steam";
            if (check.Name == "Game build") return "Downgrade";
            if (check.Name == "Mods" || check.Name == "Address Library") return "Open collection";
            return "Fix";
        }

        static void ActOnCheck(Check check)
        {
            if (check == null || check.Ok || fixing || scanning) return;
            switch (CheckAction(check))
            {
                case "Open Steam": OpenSteam(); break;
                case "Downgrade": RunDowngrade(); break;
                case "Open collection": OpenCollection(); break;
                default: RunFix(false); break;
            }
        }

        /// <summary>How many checks the last pass made, for "All 9 checks pass" (R178).</summary>
        static int readyCount;

        /// <summary>Every failing row's words, one to a line, for the hover.</summary>
        static string ReadyList(List<Check> blocking)
        {
            var lines = new List<string>();
            foreach (Check c in blocking) lines.Add(ProblemWords(c));
            return string.Join("\n", lines.ToArray());
        }

        /// <summary>
        /// A row's Problem, which every row that can block sets in Checks. A
        /// row added later without one still says which row it is and what
        /// it found, rather than nothing.
        /// </summary>
        static string ProblemWords(Check c)
        {
            if (!string.IsNullOrEmpty(c.Problem)) return c.Problem;
            return c.Name + ": " + c.Detail;
        }

        /// <summary>
        /// "game 1.6.1170" in the corner and in the hero line, or what the exe
        /// actually is when it is not that. Redrawn after a downgrade.
        /// </summary>
        static void DrawBuildLine()
        {
            string build = Downgrade.Needed(cfg) ? Downgrade.Describe(cfg) : "1.6.1170";
            if (txtBuildLine != null) txtBuildLine.Text = "game " + build;
            if (txtHeroLine != null) txtHeroLine.Text = Checks.EnabledPlugins() + " plugins  ·  game " + build + "  ·  launcher " + Updater.Version;
        }

        /// <summary>
        /// The Downgrade button. Everything happens on Downgrade's own thread;
        /// its words come back here through the dispatcher, into the log and
        /// the line under the button, and the page is redrawn. The files go
        /// into Thornswood's own folder, or, before it has one, the folder is
        /// made from them. The Steam copy of Skyrim is never written (#1218).
        /// </summary>
        static async void RunDowngrade()
        {
            if (Downgrade.Busy) return;
            if (ownGameBusy) { Log("Thornswood's own Skyrim folder is being prepared. Press Downgrade when that is done."); return; }
            if (Checks.GameRunning()) { Log("Close Skyrim first, then press Downgrade."); return; }
            // Asked first because the downgrade takes over Steam's window, the mouse and the keyboard, and nobody should find that happening without having said yes to it.
            bool r = await Ask.YesNoAsync(
                "Downgrade Skyrim to 1.6.1170?\n\n" +
                "Steam only hands over an older build through its own console, so the launcher works that console for you. " +
                "Steam's window comes to the front, the launcher clicks the console's command line and types these three lines into it, one at a time, each after the one before has finished downloading:\n\n" +
                string.Join("\n", Downgrade.Commands(cfg)) + "\n\n" +
                "Steam downloads about 11 GB under your own account, and the launcher then " +
                (Paths.Collection ? "makes Thornswood's own game folder from those files. " : "puts the files into Thornswood's own game folder. ") +
                "Your Steam copy of Skyrim is not changed and can stay on any build.\n\n" +
                "Do not type or click while Steam's window is in front, or the keys go to the wrong place.",
                "Thornswood", Ask.Icon.Question, yes: "Downgrade", no: "Not now");
            if (!r) { Log("Left Skyrim on the build it is on."); return; }
            btnDowngrade.IsEnabled = false;
            btnDowngrade.Content = "Working...";
            // The bar under the note: a share while Steam downloads a part
            // whose size it has given, moving without a number while it has
            // not, and gone when the run ends. Downgrade.Progress in Downgrade.cs.
            Downgrade.OnProgress = delegate (int p)
            {
                try
                {
                    Dispatcher.UIThread.Post(new Action(delegate
                    {
                        if (prgDowngrade == null) return;
                        if (p == -1) { prgDowngrade.IsVisible = false; return; }
                        prgDowngrade.IsVisible = true;
                        prgDowngrade.IsIndeterminate = p < 0;
                        if (p >= 0) prgDowngrade.Value = Math.Min(100, p);
                    }));
                }
                catch (Exception ex) { Swallow.Note("RunDowngrade, the progress bar", ex); }
            };
            Downgrade.Start(cfg,
                PresenceLog,
                delegate (string s) { try { Dispatcher.UIThread.Post(new Action(delegate { txtDowngradeNote.Text = s; })); } catch (Exception ex) { Swallow.Note("Shell.RunDowngrade", ex); } },
                delegate (bool ok)
                {
                    try
                    {
                        Dispatcher.UIThread.Post(new Action(delegate
                        {
                            btnDowngrade.Content = ok ? "Done" : "Try again";
                            btnDowngrade.IsEnabled = !ok;
                            if (prgDowngrade != null) { prgDowngrade.IsIndeterminate = false; prgDowngrade.IsVisible = false; }
                            // Before Thornswood has a folder of its own the
                            // download is what the folder is made from, and
                            // the person already said yes to that above. With
                            // a folder, the files went straight into it, and
                            // there is nothing for Vortex to bring in. The
                            // Steam copy was not touched either way, so there
                            // is no question about Steam's updates to ask here.
                            if (ok && Paths.Collection && Downgrade.Downloaded(cfg) != null) StartOwnGame(true, true);
                            DrawStatus();
                            DrawBuildLine();
                        }));
                    }
                    catch (Exception ex) { Swallow.Note("Shell.RunDowngrade, own game source", ex); }
                });
        }

        /// <summary>Log from a background thread. Log itself touches the UI.</summary>
        static void SafeLog(string m)
        {
            try
            {
                if (Dispatcher.UIThread.CheckAccess()) Log(m);
                else Dispatcher.UIThread.Post(new Action(delegate { Log(m); }));
            }
            catch (Exception ex) { Swallow.Note("Shell.SafeLog", ex); }
        }

        // Explorer, with the file already picked out: the report Diagnostics
        // builds, where the thing worth reaching is the file itself.
        static void Reveal(string path)
        {
            try
            {
                var psi = new ProcessStartInfo("explorer.exe", "/select,\"" + path + "\"");
                psi.UseShellExecute = true;
                Process.Start(psi);
            }
            catch (Exception ex) { Log("Could not open the folder: " + Failure.Say("Shell, opening a folder", ex)); }
        }

        // ------------------------------------------------------------- settings
        // Nine of them now, so they wrap instead of running off the side, and
        // each one says what it is rather than making you click to find out.
        // DIY is a card in the same strip as the presets; its editor panel
        // shows only while that card is selected (#601 follow-up).
        static bool diyPanelOpen;
        static bool diyPanelStateReady;

        static void SyncDiyPanelOpenFromConfig()
        {
            if (diyPanelStateReady) return;
            diyPanelStateReady = true;
            diyPanelOpen = string.Equals(cfg.Theme, Themes.CustomName, StringComparison.OrdinalIgnoreCase)
                && Themes.HasCustom(cfg.CustomColors);
        }

        static void BuildThemeRow()
        {
            SyncDiyPanelOpenFromConfig();
            themeRow.Children.Clear();

            var wrap = new WrapPanel();
            themeRow.Children.Add(wrap);

            foreach (Theme t in Themes.All)
                AddThemeButton(wrap, t);

            // DIY sits after the built-ins in the same strip. Clicking it shows
            // the make-your-own panel; clicking a preset hides that panel again.
            AddDiyButton(wrap);

            if (diyPanelOpen)
                txtThemeNote.Text = "DIY. Make your own colours below.";
            else
            {
                Theme cur = Themes.Resolve(cfg.Theme, cfg.CustomColors, cfg.CustomLight);
                txtThemeNote.Text = cur.Name + ". " + cur.Note;
            }
        }

        static void AddThemeButton(WrapPanel wrap, Theme t)
        {
            Theme captured = t;
            // A preset is not lit while the DIY card is selected, even if the
            // saved theme name still matches that preset (editing before save).
            bool on = !diyPanelOpen
                && string.Equals(t.Name, cfg.Theme, StringComparison.OrdinalIgnoreCase);

            var sw = new Border();
            sw.Width = 18; sw.Height = 18;
            sw.CornerRadius = new CornerRadius(2);
            sw.Background = new SolidColorBrush(Color.Parse(t.Colors["Accent"]));
            sw.Margin = new Thickness(0, 0, 10, 0);
            sw.VerticalAlignment = VerticalAlignment.Center;

            var label = new TextBlock();
            label.Text = t.Name;
            label.VerticalAlignment = VerticalAlignment.Center;
            label.FontWeight = on ? FontWeight.SemiBold : FontWeight.Normal;

            var sp = new StackPanel();
            sp.Orientation = Orientation.Horizontal;
            sp.Children.Add(sw);
            sp.Children.Add(label);

            var b = new Button();
            b.Content = sp;
            AutomationProperties.SetName(b, t.Name + " theme" + (on ? ", in use" : ""));
            b.Theme = Look("ThemeSwatch");
            b.Margin = new Thickness(0, 0, 9, 9);
            b.Padding = new Thickness(12, 9);
            b.MinWidth = 132;
            b.HorizontalContentAlignment = HorizontalAlignment.Left;
            if (on) { b.Background = Res("AccentSoft"); b.BorderBrush = Res("Accent"); }
            b.Click += delegate
            {
                diyPanelOpen = false;
                cfg.Theme = captured.Name;
                cfg.Save(Paths.CfgFile);
                Themes.Apply(win, Themes.Resolve(cfg.Theme, cfg.CustomColors, cfg.CustomLight));
                Redraw();
                Log("Theme set to " + captured.Name + ".");
            };
            wrap.Children.Add(b);
        }

        static void AddDiyButton(WrapPanel wrap)
        {
            bool on = diyPanelOpen;

            string swatchHex;
            if (Themes.HasCustom(cfg.CustomColors))
                swatchHex = Themes.Custom(cfg.CustomColors, cfg.CustomLight).Swatch;
            else
                // No saved DIY yet: show the DIY starter accent, not the live
                // preset, so the card does not twin Dwemer (or Forge) at a glance.
                swatchHex = Themes.Custom(null, false).Swatch;

            var sw = new Border();
            sw.Width = 18; sw.Height = 18;
            sw.CornerRadius = new CornerRadius(2);
            sw.Background = new SolidColorBrush(Color.Parse(swatchHex));
            sw.Margin = new Thickness(0, 0, 10, 0);
            sw.VerticalAlignment = VerticalAlignment.Center;

            var label = new TextBlock();
            label.Text = "Your own";
            label.VerticalAlignment = VerticalAlignment.Center;
            label.FontWeight = on ? FontWeight.SemiBold : FontWeight.Normal;

            var sp = new StackPanel();
            sp.Orientation = Orientation.Horizontal;
            sp.Children.Add(sw);
            sp.Children.Add(label);

            var b = new Button();
            b.Content = sp;
            AutomationProperties.SetName(b, on ? "Make your own theme, in use" : "Make your own theme");
            b.Theme = Look("ThemeSwatch");
            b.Margin = new Thickness(0, 0, 9, 9);
            b.Padding = new Thickness(12, 9);
            b.MinWidth = 132;
            b.HorizontalContentAlignment = HorizontalAlignment.Left;
            if (on) { b.Background = Res("AccentSoft"); b.BorderBrush = Res("Accent"); }
            b.Click += delegate
            {
                diyPanelOpen = true;
                if (Themes.HasCustom(cfg.CustomColors))
                {
                    cfg.Theme = Themes.CustomName;
                    cfg.Save(Paths.CfgFile);
                    Themes.Apply(win, Themes.Resolve(cfg.Theme, cfg.CustomColors, cfg.CustomLight));
                    Redraw();
                    Log("Theme set to DIY.");
                }
                else
                {
                    BuildThemeRow();
                    BuildThemeEditor();
                }
            };
            wrap.Children.Add(b);
        }

        // The boxes the editor draws, kept so their text can be read back when
        // the person presses Use these colours. Rebuilt whenever the editor is.
        static readonly Dictionary<string, TextBox> themeBoxes = new Dictionary<string, TextBox>();
        static CheckBox themeLightBox;

        // The make-your-own editor under the strip. Shown only while the DIY
        // card is selected. It fills from whatever theme is on, so start from
        // a preset, open DIY, change what you want, then Use these colours.
        static void BuildThemeEditor()
        {
            if (themeEditor == null) return;
            themeEditor.Children.Clear();
            themeBoxes.Clear();

            if (!diyPanelOpen)
            {
                themeEditor.IsVisible = false;
                return;
            }
            themeEditor.IsVisible = true;

            Theme cur = Themes.Resolve(cfg.Theme, cfg.CustomColors, cfg.CustomLight);

            var head = new TextBlock();
            head.Text = "Make your own";
            head.FontFamily = new FontFamily("Constantia, Georgia");
            head.FontSize = 13;
            head.Foreground = Res("Faint");
            head.Margin = new Thickness(0, 2, 0, 8);
            themeEditor.Children.Add(head);

            var blurb = new TextBlock();
            blurb.Text = "Start from the colours on screen, change any to a hex value like #C8763A, "
                       + "then press Use these colours. The two soft ones put the opacity first, so "
                       + "#3CC8763A is that accent at low opacity. Pick a preset above to leave DIY.";
            blurb.FontSize = 11.5; blurb.Foreground = Res("Faint");
            blurb.TextWrapping = TextWrapping.Wrap; blurb.LineHeight = 17;
            blurb.Margin = new Thickness(0, 0, 0, 12);
            themeEditor.Children.Add(blurb);

            var grid = new WrapPanel();
            foreach (string name in Themes.Names)
            {
                string val;
                cur.Colors.TryGetValue(name, out val);

                var col = new StackPanel();
                col.Width = 152;
                col.Margin = new Thickness(0, 0, 14, 12);

                var l = new TextBlock();
                l.Text = name;
                l.FontSize = 11.5; l.Foreground = Res("Muted");
                l.Margin = new Thickness(2, 0, 0, 4);
                col.Children.Add(l);

                var box = new TextBox();
                box.Text = val == null ? "" : val;
                AutomationProperties.SetName(box, name + " colour, as a hex value");
                box.Theme = Look("Field");
                box.FontFamily = new FontFamily("Cascadia Mono, Consolas");
                col.Children.Add(box);

                themeBoxes[name] = box;
                grid.Children.Add(col);
            }
            themeEditor.Children.Add(grid);

            // Text these colours would make hard to read, said under the boxes
            // while it is so (#2771). The colours on screen are the ones
            // measured, so it updates on Use these colours.
            List<string> low = Themes.LowContrast(cur);
            if (low.Count > 0)
            {
                var warn = new TextBlock();
                warn.Text = "Some text would be hard to read with these colours: " + string.Join(", ", low.ToArray())
                          + ". Text needs at least 4.5 to 1 against what it sits on, so people with low vision can read it. "
                          + "Make that text lighter or the surface darker, the other way round for a light theme.";
                warn.FontSize = 11.5; warn.Foreground = Res("Ink");
                warn.TextWrapping = TextWrapping.Wrap; warn.LineHeight = 17;

                var bar = new Border();
                bar.BorderBrush = Res("Warn");
                bar.BorderThickness = new Thickness(3, 0, 0, 0);
                bar.Padding = new Thickness(10, 4, 0, 4);
                bar.Margin = new Thickness(2, 0, 14, 14);
                bar.Child = warn;
                themeEditor.Children.Add(bar);
            }

            themeLightBox = new CheckBox();
            themeLightBox.Content = "This is a light theme, so the launcher shades its own graphics for a light background";
            themeLightBox.IsChecked = cur.Light;
            themeLightBox.Margin = new Thickness(2, 2, 0, 14);
            themeEditor.Children.Add(themeLightBox);

            var apply = new Button();
            apply.Content = "Use these colours";
            apply.Theme = Look("Solid");
            apply.HorizontalAlignment = HorizontalAlignment.Left;
            apply.Click += delegate { ApplyCustomTheme(); };
            themeEditor.Children.Add(apply);
        }

        static void ApplyCustomTheme()
        {
            var pairs = new List<string>();
            foreach (string name in Themes.Names)
            {
                TextBox box;
                if (!themeBoxes.TryGetValue(name, out box)) continue;
                string hex = (box.Text == null ? "" : box.Text).Trim();

                bool good = false;
                try { Color.Parse(hex); good = true; }
                catch (Exception ex) { Swallow.Note("ApplyCustomTheme, reading " + name, ex); }
                if (!good)
                {
                    Log("The colour for " + name + " is not a hex value. Use something like #C8763A. Nothing changed.");
                    return;
                }
                pairs.Add(name);
                pairs.Add(hex);
            }

            cfg.CustomColors = pairs.ToArray();
            cfg.CustomLight = themeLightBox != null && themeLightBox.IsChecked == true;
            cfg.Theme = Themes.CustomName;
            diyPanelOpen = true;
            cfg.Save(Paths.CfgFile);
            Themes.Apply(win, Themes.Resolve(cfg.Theme, cfg.CustomColors, cfg.CustomLight));
            Redraw();
            Log("Your own theme is on. Change the colours any time, or pick a preset to leave DIY.");
            List<string> low = Themes.LowContrast(Themes.Resolve(cfg.Theme, cfg.CustomColors, cfg.CustomLight));
            if (low.Count > 0)
                Log("Some text is hard to read with these colours (" + string.Join(", ", low.ToArray())
                    + "). The colour editor says what to change.");
        }

        // Everything that paints itself from the theme brushes rather than
        // binding to them. Called after a theme change, and nowhere else.
        static void Redraw()
        {
            BuildThemeRow(); BuildThemeEditor(); DrawStatus(); BuildPathRows();
            BuildStatRow(); BuildNews(); BuildDisplay();
            BuildDiag(); RefreshDiscord();
        }

        static void BuildPathRows()
        {
            pathRows.Children.Clear();
            AddPathRow("Install", Paths.Root);
            AddPathRow("Game", Paths.Game);
            // No Saves row. Characters live on the server, and listing
            // Profile\MyGames\Saves told people their character was in a
            // folder it is not (#984, the same reason the Saves page is
            // hidden, #599).
            AddPathRow("Settings", Paths.LiveMyGames);
            DrawInGameBrowser();
        }

        static void AddPathRow(string label, string value)
        {
            var g = new Grid();
            g.Margin = new Thickness(0, 0, 0, 7);
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(78) });
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

            var l = new TextBlock();
            l.Text = label; l.FontSize = 12; l.Foreground = Res("Faint");
            Grid.SetColumn(l, 0); g.Children.Add(l);

            var v = new TextBlock();
            v.Text = value; v.FontSize = 11.5; v.FontFamily = new FontFamily("Cascadia Mono, Consolas");
            v.Foreground = Res("Muted"); v.TextTrimming = TextTrimming.CharacterEllipsis;
            Grid.SetColumn(v, 1); g.Children.Add(v);

            pathRows.Children.Add(g);
        }

        // ------------------------------------------------------------- stat strip
        static void BuildStatRow()
        {
            statRow.Children.Clear();
            AddStat("Played", Stats.PlayedText);
            AddStat("Sessions", Stats.Sessions.ToString());
            AddStat("Last played", Stats.LastPlayedText);
            BuildSideCard();
        }

        // The first-time note is read once and then becomes wallpaper, so once
        // this machine has played the side column hands itself over to the In
        // game card of keys, which is still worth a glance. #3146 took the card
        // off with the launcher's help pages, which Patrick had not asked for,
        // and it came back on 30 Oct.
        static void BuildSideCard()
        {
            bool played = Stats.Sessions > 0 || File.Exists(Paths.PlayedFile);
            firstRunCard.IsVisible = !played;
            quickKeysCard.IsVisible = played;
            if (!played) return;

            quickKeys.Children.Clear();

            // Read out of Thornswood.ini rather than typed here, so a row
            // appears only if its binding is really there, and it shows the
            // key it is really bound to. The six that matter first for
            // somebody joining the server: the emote wheel, and the five keys
            // that only make sense here, trade, party, friend, journal and character.
            // Settings in the game shows the rest and changes every one
            // (#3126); the launcher only reads them.
            List<Keys.Binding> keys;
            try { keys = Keys.All(); }
            catch (Exception ex) { Swallow.Note("Shell.BuildSideCard, reading the keys", ex); keys = new List<Keys.Binding>(); }

            AddKeyFor(keys, "emotewheel", "Emote wheel");
            AddKeyFor(keys, "tradewith",  "Trade");
            AddKeyFor(keys, "party",      "Friends and party");
            AddKeyFor(keys, "friendkey",  "Add a friend");
            AddKeyFor(keys, "journal",    "Journals");
            AddKeyFor(keys, "skills",     "Character");
        }

        static void AddKeyFor(List<Keys.Binding> all, string id, string what)
        {
            foreach (Keys.Binding b in all)
            {
                if (!string.Equals(b.Id, id, StringComparison.Ordinal)) continue;
                if (string.IsNullOrEmpty(b.Value) || b.Value == "not bound") return;
                AddKey(b.Value, what);
                return;
            }
        }

        static void AddKey(string key, string what)
        {
            var g = new Grid();
            g.Margin = new Thickness(0, 0, 0, 9);
            // Auto rather than a fixed 58, with a minimum so the short ones
            // still line up. A fixed width was fine until a key was called
            // "Middle mouse", which then ran straight into its own description.
            var c0 = new ColumnDefinition(); c0.Width = GridLength.Auto;
            var c1 = new ColumnDefinition(); c1.Width = new GridLength(1, GridUnitType.Star);
            g.ColumnDefinitions.Add(c0);
            g.ColumnDefinitions.Add(c1);

            var k = new TextBlock();
            k.Text = key; k.FontSize = 12; k.FontWeight = FontWeight.SemiBold;
            k.FontFamily = new FontFamily("Cascadia Mono, Consolas");
            k.Foreground = Res("Accent");
            k.TextAlignment = TextAlignment.Center;
            k.MinWidth = 22;
            k.VerticalAlignment = VerticalAlignment.Top;
            var cap = new Border { Child = k, Background = Res("Card"), BorderBrush = Res("Line"), BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(4), Padding = new Thickness(5, 2), Margin = new Thickness(0, 0, 10, 0) };
            Grid.SetColumn(cap, 0);
            g.Children.Add(cap);

            var v = new TextBlock();
            v.Text = what; v.FontSize = 12; v.Foreground = Res("Muted");
            v.TextWrapping = TextWrapping.Wrap; v.LineHeight = 17;
            Grid.SetColumn(v, 1);
            g.Children.Add(v);

            quickKeys.Children.Add(g);
        }

        static void AddStat(string label, string value)
        {
            var sp = new StackPanel();
            sp.HorizontalAlignment = HorizontalAlignment.Center;
            sp.VerticalAlignment = VerticalAlignment.Center;

            var l = new TextBlock();
            l.Text = label; l.FontSize = 11.5;
            l.FontFamily = new FontFamily("Constantia, Georgia");
            // Ink a little dimmed, not Faint: over the banner art Faint could not be read (#596).
            l.Foreground = Res("Ink"); l.Opacity = 0.78;
            sp.Children.Add(l);

            var v = new TextBlock();
            v.Text = value; v.FontSize = 16; v.Foreground = Res("Ink");
            v.FontFamily = new FontFamily("Constantia, Georgia");
            v.Margin = new Thickness(0, 3, 0, 0);
            sp.Children.Add(v);

            statRow.Children.Add(sp);
        }

        // ------------------------------------------------------------- display
        /// <summary>
        /// Matches the game to this screen, once, on a machine that has never
        /// played it.
        ///
        /// The build ships with whatever resolution it was packaged on, which
        /// is one particular ultrawide, and on anyone else's monitor that is
        /// the wrong shape. Setting it on the first run gets everybody a
        /// correct picture without ever touching it again, so a choice made in
        /// Settings afterwards is the last word.
        /// </summary>
        static void AutoDisplayOnce()
        {
            if (cfg.DisplaySet) return;

            // Written before anything else is attempted, so a failure below
            // cannot turn this into something that runs on every start.
            cfg.DisplaySet = true;
            try { cfg.Save(Paths.CfgFile); } catch (Exception ex) { Swallow.Note("Shell.AutoDisplayOnce, cfg save", ex); }

            // Somebody who has already played has settings of their own by now,
            // whether they chose them or not, and this is not the moment to
            // start moving them around.
            if (File.Exists(Paths.PlayedFile) || Stats.Sessions > 0) return;
            if (!Display.Available) return;

            Display.ScreenMode m = Display.Detect();
            if (m == null) return;

            string want = m.ToString();
            if (string.Equals(Display.Get("Resolution"), want, StringComparison.OrdinalIgnoreCase)) return;
            string why = Display.Set("Resolution", want);
            if (why != null)
            {
                Log("Could not set the display to " + want + " to match your screen: " + why);
                return;
            }

            BuildDisplay();
            Log("Display set to " + want + " to match your screen"
                + (m.Hz > 0 ? ", " + m.Hz + " Hz" : "")
                + ". Change it in Settings if you want something else.");
        }

        static void BuildDisplay()
        {
            displayModeRow.Children.Clear();

            // The field of view is not here: it is set in the game, on
            // Settings, where it can be seen while it changes (#3126).
            if (!Display.Available)
            {
                txtDisplayNote.Text = "SSE Display Tweaks is not in this build, so none of this can be set here. The field of view is on Settings in the game.";
                boxResolution.IsEnabled = false; boxFrameLimit.IsEnabled = false;
                chkVSync.IsEnabled = false; btnSaveDisplay.IsEnabled = false;
                return;
            }

            string current = Display.Mode;
            foreach (string mode in new string[] { "Borderless", "Fullscreen", "Windowed" })
            {
                string captured = mode;
                var b = new Button();
                b.Content = mode;
                AutomationProperties.SetName(b, mode + " display mode" + (mode == current ? ", in use" : ""));
                b.Theme = Look("Ghost");
                b.Margin = new Thickness(0, 0, 8, 0);
                if (mode == current) b.Background = Res("CardHover");
                b.Click += delegate
                {
                    string why = Display.SetMode(captured);
                    BuildDisplay();
                    if (why != null) Log("Display mode not set to " + captured.ToLowerInvariant() + ": " + why);
                    else Log("Display mode set to " + captured.ToLowerInvariant() + ". It applies next time the game starts.");
                };
                displayModeRow.Children.Add(b);
            }

            string res = Display.Get("Resolution");
            Display.ScreenMode screen = Display.Detect();

            // Blank is auto detect, so the box stays blank. Filling it with the
            // screen we found would look helpful and would be a value somebody
            // could then lock by accident.
            //
            // What was wrong was the wording. A blank box under a line opening
            // "Resolution as 1920x1080" reads as a field that failed to load,
            // and the old note said blank "leaves it to the game", which is not
            // what happens: unless Lock resolution is ticked, pressing Play
            // sets the game to whatever the screen is running at. Lock is what
            // pins a resolution, not typing one.
            FillDisplayChoices(res, Display.GetInt("FramerateLimit", 0));
            string scr = screen == null ? "" : " Current screen: " + screen + (screen.Hz > 0 ? " at " + screen.Hz + " Hz." : ".");
            txtDisplayNote.Text = (cfg.LockResolution ? "Resolution locked." : "Resolution follows your screen.") + scr;
            chkVSync.IsChecked = Display.GetBool("EnableVSync", true);
            chkLockRes.IsChecked = cfg.LockResolution;
        }

        /// <summary>The folder crash snapshots go in, under the setting (#2626).</summary>
        static void DrawCrashFolder()
        {
            if (txtCrashFolder == null) return;
            string chosen = (cfg.CrashSnapshotFolder ?? "").Trim();
            txtCrashFolder.Text = "Folder: " + (chosen.Length > 0 ? chosen : CrashDump.Folder);
        }

        /// <summary>Where crash snapshots go: a folder the person chooses (#2626).</summary>
        static async void PickCrashFolder()
        {
            // Windows' own folder picker, which can also make a new folder.
            var ask = new FolderPickerOpenOptions();
            ask.Title = "Choose the folder crash snapshots are saved in. One can be 9 GB or more, so pick a drive with room.";
            ask.AllowMultiple = false;
            try
            {
                string start = CrashDump.KeptIn(cfg);
                if (start.Length > 0 && Directory.Exists(start))
                    ask.SuggestedStartLocation = await win.StorageProvider.TryGetFolderFromPathAsync(start);
            }
            catch (Exception ex) { Swallow.Note("Shell.PickCrashFolder, where the picker opens (it opens at its own default instead)", ex); }
            IReadOnlyList<IStorageFolder> picked;
            try { picked = await win.StorageProvider.OpenFolderPickerAsync(ask); }
            catch (Exception ex) { Swallow.Note("Shell.PickCrashFolder", ex); return; }
            if (picked == null || picked.Count == 0) return;
            string chosen = picked[0].TryGetLocalPath();
            if (string.IsNullOrEmpty(chosen)) return;
            cfg.CrashSnapshotFolder = chosen;
            try { cfg.Save(Paths.CfgFile); } catch (Exception ex) { Swallow.Note("Shell.PickCrashFolder, cfg save", ex); }
            Log("Crash snapshots will be saved in " + chosen + ".");
            DrawCrashFolder();
        }

        /// <summary>
        /// After a crash that saved a snapshot (#2626): says where it is and
        /// how big, and asks whether to keep it. No deletes it now.
        /// </summary>
        static async void AskKeepSnapshot(string snapshot, string keptIn)
        {
            long size = 0;
            try { size = new FileInfo(snapshot).Length; } catch (Exception ex) { Swallow.Note("Shell.AskKeepSnapshot, size", ex); }
            // Owned by the launcher's window, so it opens in front of it.
            bool r = await Ask.YesNoAsync(
                "The game crashed, and a full crash snapshot was saved:\n\n" + snapshot + "\n" + CrashDump.Size(size) +
                "\n\nIt is only needed if somebody is going to look into this crash. Keep it?\n\n" +
                "Keep snapshot saves it until staff mark this crash looked at, with two kept at most. Delete snapshot removes it now.",
                "Thornswood", Ask.Icon.Question, yes: "Keep snapshot", no: "Delete snapshot", waitForOverlay: true);
            if (r)
            {
                // Only now are older ones tidied, so a No below never leaves
                // somebody with fewer than they had. This one is the newest,
                // and nobody has looked at it yet (#2319).
                int looked;
                int gone = CrashDump.Tidy(keptIn, out looked);
                string tidied = CrashDump.TidyLine(gone, looked);
                Log("Kept the crash snapshot " + snapshot + " until staff have looked at this crash." +
                    (tidied != null ? " " + tidied : ""));
                return;
            }
            try
            {
                File.Delete(snapshot);
                Log("Deleted the crash snapshot " + snapshot + ", " + CrashDump.Size(size) + " freed.");
            }
            catch (Exception ex)
            {
                Log("Could not delete the crash snapshot " + snapshot + ": " + Failure.Say("Shell, deleting a crash snapshot", ex, snapshot));
            }
        }

        static void SaveDisplay()
        {
            if (!Display.Available)
            {
                BuildDisplay();
                return;
            }

            string res = boxResolution.SelectedItem as string ?? "";
            if (res == "Auto") { res = ""; chkLockRes.IsChecked = false; cfg.LockResolution = false; cfg.Save(Paths.CfgFile); }
            if (res.Length > 0 && !System.Text.RegularExpressions.Regex.IsMatch(res, @"^\d{3,5}x\d{3,5}$"))
            {
                Log("Resolution has to look like 1920x1080, or be left blank.");
                return;
            }
            // Each line in turn, stopping at the first that is not written
            // (they are all one file, so the next would fail the same way),
            // and the person told which were and why the rest were not
            // (#8268): a bare "written" here hid a locked or read-only file.
            var lines = new List<KeyValuePair<string, string>>();
            if (res.Length > 0) lines.Add(new KeyValuePair<string, string>("Resolution", res));
            int fps;
            if (int.TryParse(boxFrameLimit.SelectedItem as string ?? "0", out fps) && fps >= 0)
            {
                lines.Add(new KeyValuePair<string, string>("FramerateLimit", fps.ToString()));
                lines.Add(new KeyValuePair<string, string>("MaximumRefreshRate", fps.ToString()));
            }
            lines.Add(new KeyValuePair<string, string>("EnableVSync", chkVSync.IsChecked == true ? "true" : "false"));

            int written = 0;
            string why = null;
            foreach (KeyValuePair<string, string> l in lines)
            {
                why = Display.Set(l.Key, l.Value);
                if (why != null) break;
                written++;
            }
            BuildDisplay();
            if (why != null)
            {
                Log((written == 0 ? "Display settings not saved: " : "Only some display settings saved: ") + why);
                return;
            }
            Log("Display settings written. They apply next time the game starts.");
        }

        // ------------------------------------------------------------- ping
        /// <summary>
        /// Is the server there, and how far away is it.
        ///
        /// These are two different questions and this used to answer only the
        /// first one, badly. It pinged, and reported the server down whenever
        /// the ping got no reply. ICMP echo is the first thing a host drops
        /// under load or on principle, so the page sat there saying "no answer"
        /// about a server that was up and serving, with a chart of green bars
        /// directly underneath contradicting it.
        ///
        /// What actually settles it is a TCP connect to the resources port. The
        /// game traffic itself is UDP with nothing to connect to, but the server
        /// serves its resources folder over TCP on 3000 and that is only open
        /// when the server is running. So: TCP decides whether it is up, and
        /// the ping is just the nicer latency number when it comes back.
        ///
        /// The name is looked up once, before either, and the address it gives
        /// is what both use (#8908). They used to look it up each on their
        /// own, so a PC that could not look the name up was told the server
        /// did not answer. Reach.cs says which of the two it was.
        /// </summary>
        static void StartPing()
        {
            // Only the first check says "checking". After that the last answer
            // stays up and changes in place when the new one lands (#596).
            if (string.IsNullOrEmpty(txtPing.Text) || txtPing.Text == "no address")
            {
                txtPing.Text = "checking";
                dotServer.Fill = Res("Faint");
            }

            string host = cfg.ServerAddress;
            if (string.IsNullOrEmpty(host)) { txtPing.Text = "no address"; return; }

            // Main resources are on 3000; Dev on 7788 (same pair Online.AskOther uses).
            int mainPort = 3000;
            int devPort = 7788;
            int minePort = SkyMp.ResourcePortFor(cfg);

            ThreadPool.QueueUserWorkItem(delegate
            {
                // One lookup of the name, then the address it gave is pinged
                // and tried on each port, so a lookup that fails is said as
                // one and not as a server that did not answer (#8908).
                Reach.Result reach = Reach.Look(host, new int[] { mainPort, devPort, minePort }, 2000);
                long icmp = reach.Ping;
                long tcpMain = reach.TcpFor(mainPort);
                long tcpMine = reach.TcpFor(minePort);

                bool up = tcpMine >= 0 || icmp >= 0;
                long ms = icmp >= 0 ? icmp : tcpMine;
                bool serving = tcpMine >= 0;

                string mainNow = Reach.Short(reach, mainPort);
                string devNow = Reach.Short(reach, devPort);
                string mainKey = tcpMain >= 0 ? "Ok" : "Warn";
                string devKey = reach.TcpFor(devPort) >= 0 ? "Ok" : "Warn";
                string line = Reach.Line(reach, minePort);
                bool trouble = reach.At(minePort) != Reach.Where.Answers;

                Dispatcher.UIThread.Post(new Action(delegate
                {
                    string now = Reach.Short(reach, minePort);
                    if (reach.At(minePort) == Reach.Where.MachineOnly) now = ms + " ms";
                    pingMainText = mainNow;
                    pingDevText = devNow;
                    dotMainKey = mainKey;
                    dotDevKey = devKey;
                    // Keep who is on until the next count comes back, so the line
                    // does not shrink and grow again every refresh.
                    string was = txtPing.Text ?? "";
                    int dot = was.IndexOf("   \u00b7   ");
                    string tail = dot >= 0 ? was.Substring(dot) : "";
                    string want = now + tail;
                    if (txtPing.Text != want) txtPing.Text = want;
                    dotServer.Fill = Res(up ? (serving ? "Ok" : "Warn") : "Warn");
                    RecordPing(up ? ms : -1, serving, reach, minePort);
                    SayReach(line, trouble);
                    PaintServerChip();
                    AskOnline();
                }));
            });
        }

        // What the server test last said, so it is said once per change.
        static string lastReachLine;

        /// <summary>
        /// The server test's outcome on the status line and in launcher.log
        /// when it changes (#8908): a name this PC could not look up, an
        /// address that did not answer, or the server answering again. While
        /// it answers as it did, nothing more is written.
        /// </summary>
        static void SayReach(string line, bool trouble)
        {
            if (string.Equals(line, lastReachLine, StringComparison.Ordinal)) return;
            bool first = lastReachLine == null;
            lastReachLine = line;
            if (trouble) Log("Server check: " + line);
            else if (first) LogOnly("Server check: " + line);
            else Log("Server check: " + line + " It answers again.");
        }

        // ------------------------------------------------------------- play
        /// <summary>
        /// Whether the voice service on the server answers, for its reading on
        /// Diagnostics.
        ///
        /// The microphone and the audio run in this launcher, in Voice.cs;
        /// this only asks whether the server's half answers, which is worth
        /// showing because it is the one part nothing on this PC can put
        /// right. It was a card on the Server page
        /// until that page was cut (#3146). The page had been off the rail
        /// since #599, so for weeks the answer went into a TextBlock nobody
        /// could see, under a comment that still said voice ran in the game.
        /// </summary>
        static bool? voiceUp;

        static void CheckVoice()
        {
            Config c = cfg;
            // The probe waits on a socket, so it does not run on the thread
            // that draws. A page that freezes for most of a second every time
            // it is opened is worse than one that fills in a moment later.
            ThreadPool.QueueUserWorkItem(delegate
            {
                // Asked at the address voice really uses, not by knocking on the
                // raw port. Since 1.1.49 the service sits behind the site's
                // certificate and listens only on the VPS's own loopback, so the
                // raw port no longer answers from outside, and the knock said
                // nobody would hear anybody while voice was working. VoiceBase is
                // config.json's voiceUrl, or the built-in address on a config
                // that has none.
                string where = c.VoiceBase();
                bool up = false;
                try
                {
                    using (var ask = new HttpRequestMessage(HttpMethod.Get, where + "/health"))
                    using (HttpResponseMessage resp = Http.Send(ask, 4000))
                        up = resp.StatusCode == HttpStatusCode.OK;
                }
                catch (Exception ex) { Swallow.Note("Shell.CheckVoice", ex); }

                bool fUp = up;
                Dispatcher.UIThread.Post(new Action(delegate
                {
                    voiceUp = fUp;
                    if (pages != null && pages[PageDiag].IsVisible) DrawReadings();
                }));
            });
        }

        /// <summary>
        /// The realm list on Play (round seven): one row per server, Main and
        /// Dev, in that order, the one this install is on chosen. Choosing the
        /// other opens or installs that build; choosing the chosen one does
        /// nothing. More servers later are more rows (#605).
        /// </summary>
        static void DrawServerPick()
        {
            if (btnServerMain == null || btnServerDev == null) return;
            btnServerMain.IsVisible = true;
            btnServerDev.IsVisible = true;
            btnServerMain.IsEnabled = true;
            btnServerDev.IsEnabled = true;
            btnServerMain.Tag = cfg.IsDev ? "off" : "on";
            btnServerDev.Tag = cfg.IsDev ? "on" : "off";
            if (radioServerMain != null) radioServerMain.IsVisible = !cfg.IsDev;
            if (radioServerDev != null) radioServerDev.IsVisible = cfg.IsDev;
            // A screen reader hears which row is chosen, and that the other
            // one switches (#4329).
            AutomationProperties.SetName(btnServerMain, cfg.IsDev ? "Main server, switch to it" : "Main server, chosen");
            AutomationProperties.SetName(btnServerDev, cfg.IsDev ? "Dev server, chosen" : "Dev server, switch to it, needs the staff roles");
            PaintServerChip();
        }

        /// <summary>
        /// Each realm row's figures: how many are awake in one column, the
        /// dot and the ping in the next. Staff roles shows on Dev for anybody
        /// the site does not call staff (R167: the site decides).
        /// </summary>
        static void PaintServerChip()
        {
            Set(txtServerMainMeta, pingMainText);
            Set(txtServerDevMeta, pingDevText);
            Set(txtServerMainAwake, awakeMainText);
            Set(txtServerDevAwake, awakeDevText);
            if (dotServerMain != null) dotServerMain.Fill = Res(dotMainKey);
            if (dotServerDev != null) dotServerDev.Fill = Res(dotDevKey);
            if (tagDevStaff != null)
            {
                bool tag = !cfg.IsDev && !GalleryStaff();
                if (tagDevStaff.IsVisible != tag) tagDevStaff.IsVisible = tag;
            }
        }

        /// <summary>A line's words, set only when they changed.</summary>
        static void Set(TextBlock t, string words)
        {
            if (t == null) return;
            words = words ?? "";
            // "8 of 40 awake" reads "8 of 40" under the column's own heading.
            if (words.EndsWith(" awake", StringComparison.Ordinal)) words = words.Substring(0, words.Length - 6);
            if (t.Text != words) t.Text = words;
        }

        /// <summary>
        /// Dev on the Server card: this install goes over to the dev channel,
        /// once the site says this account's Discord roles allow it, and the
        /// update check takes the dev package from GitHub (DevBuild.Switch,
        /// #5608, Patrick's answer B).
        /// </summary>
        static void SwitchToDev()
        {
            if (cfg.IsDev) return;
            if (!Velo.Installed)
            {
                Ask.Tell("This launcher was not installed by Thornswood's setup, so it cannot switch channels. Install Thornswood from thornswood.net and switch from there.",
                    "Thornswood", Ask.Icon.Info);
                return;
            }

            // The role check is the site asking Discord about this account, so
            // there has to be an account to ask about first.
            if (!Discord.Linked)
            {
                Ask.Tell(
                    "Connect Discord in the sidebar first. The launcher checks your Discord roles before it switches to the dev build.",
                    "Thornswood", Ask.Icon.Info);
                return;
            }

            Log("Checking whether your Discord roles allow the dev build...");
            if (btnServerDev != null) btnServerDev.IsEnabled = false;
            ThreadPool.QueueUserWorkItem(delegate
            {
                Standing st;
                try { st = Discord.Join(); }
                catch (Exception ex)
                {
                    st = new Standing();
                    st.Ok = false;
                    st.Why = "offline";
                    st.Message = "Could not reach thornswood.net: " + Failure.Say("Shell, checking in", ex, "thornswood.net");
                }

                Dispatcher.UIThread.Post(new Action(async delegate
                {
                    try
                    {
                        if (st.Why == "offline" || st.Why == "could not ask Discord")
                        {
                            Ask.Tell(
                                "Could not reach thornswood.net to check your roles just now. Try again in a minute.",
                                "Thornswood", Ask.Icon.Warning);
                            return;
                        }
                        if (st.Why == "link")
                        {
                            Ask.Tell(
                                "Connect Discord in the sidebar first, then try again.",
                                "Thornswood", Ask.Icon.Info);
                            return;
                        }
                        if (!st.Dev)
                        {
                            Ask.Tell(
                                "The dev build is for the staff roles, and your account does not have one. Ask Patrick if you need it.",
                                "Thornswood", Ask.Icon.Warning);
                            return;
                        }

                        bool r = await Ask.YesNoAsync(
                            "Your roles allow the dev build. Switch to it?\n\nThis install goes over to the dev channel: the launcher and its game files come from dev's newest release on GitHub, " +
                            "and it joins the dev server. The Server card switches it back to Main the same way.",
                            "Thornswood", Ask.Icon.Question, yes: "Switch to Dev", no: "Stay on Main");
                        if (!r) return;
                        SwitchChannel("dev");
                    }
                    finally
                    {
                        if (btnServerDev != null) btnServerDev.IsEnabled = true;
                        DrawServerPick();
                    }
                }));
            });
        }

        /// <summary>Main on the Server card: this install goes back to the main channel.</summary>
        static async void SwitchToMain()
        {
            if (!cfg.IsDev) return;
            if (DevBuild.IsOldCopy(cfg))
            {
                Ask.Tell(
                    "This dev build is a copy made before the dev build became a channel, and it no longer updates. Remove it from Settings, then switch to Dev from the main launcher's Server card.",
                    "Thornswood", Ask.Icon.Info);
                return;
            }
            bool r = await Ask.YesNoAsync(
                "Switch back to the main build?\n\nThis install goes over to the main channel: the launcher and its game files come from main's newest release on GitHub, and it joins the live server.",
                "Thornswood", Ask.Icon.Question, yes: "Switch to Main", no: "Stay on Dev");
            if (!r) return;
            SwitchChannel("main");
        }

        /// <summary>
        /// The switch itself (DevBuild.Switch), then the check of the new
        /// channel at once: its launcher goes in with Install now or by itself
        /// (UpdateBySelf), and the launcher restarts as that build.
        /// </summary>
        static void SwitchChannel(string channel)
        {
            if (playing) { Log("Quit the game first."); return; }
            try { Log(DevBuild.Switch(cfg, channel)); }
            catch (Exception ex) { Log("Could not switch to " + channel + ": " + Failure.Say("Shell, switching to " + channel, ex)); return; }
            // What the old channel offered is not this one's.
            pendingLauncher = null;
            updateTried = null;
            Upkeep.LauncherWaiting = null;
            updatePending = true;
            updateAnswered = false;
            DrawServerPick();
            DrawStatus();
            StartPing();
            CheckVoice();
            ThreadPool.QueueUserWorkItem(delegate { CheckUpdatesBackground(true); });
        }

        static async void DoUninstall()
        {
            string why = Uninstall.WhyNot();
            if (why != null)
            {
                Ask.Tell(why, "Thornswood", Ask.Icon.Warning);
                return;
            }

            // Ticked by default, which is what this always did. Unticking it is
            // the new part: the mods stay and a reinstall reuses them.
            bool dropMods = chkDeleteMods == null || chkDeleteMods.IsChecked == true;

            var goes = new StringBuilder();
            var stays = new StringBuilder();

            if (Paths.Collection)
            {
                // Paths.Game is the Skyrim they own on Steam here. Measuring
                // that and calling it "the mods" told somebody at the uninstall
                // screen that thirty gigabytes of their own game was about to
                // go. It never was: Begin refuses to delete it whatever the box
                // says. But the dialog said it, which is the worst possible
                // sentence to read at that exact moment.
                long ourBytes = 0; int ourCount = 0;
                try { Uninstall.OurGameFiles(cfg, out ourBytes, out ourCount); }
                catch { ourBytes = 0; ourCount = 0; }
                string ours = ourCount > 0
                    ? ourCount.ToString("n0") + " files, " +
                      (ourBytes / 1024.0 / 1024.0).ToString("0") + " MB"
                    : "nothing on record";

                if (dropMods) goes.AppendLine("    Thornswood's own files inside your Skyrim   (" + ours + ")");
                else          stays.AppendLine("    Thornswood's own files inside your Skyrim   (" + ours + ")");
                stays.AppendLine("    Your Skyrim on Steam. None of it is touched");
                stays.AppendLine("    The collection's mods. Purge Mods in Vortex is what removes those");
            }
            else if (OwnGame.Active)
            {
                // Made of links to Vortex's copies, so deleting it frees the
                // copied part and not the collection; the collection's files
                // stay Vortex's under their other names.
                if (dropMods) goes.AppendLine("    " + Paths.Game + "   (Thornswood's own game folder; the linked mods stay Vortex's)");
                else          stays.AppendLine("    " + Paths.Game + "   (Thornswood's own game folder)");

                // What the installer wrote into the Steam copy before the folder
                // existed comes out with it, from the installer's own list.
                long ourBytes = 0; int ourCount = 0;
                try { Uninstall.OurGameFiles(cfg, out ourBytes, out ourCount); }
                catch { ourBytes = 0; ourCount = 0; }
                string ours = ourCount > 0
                    ? ourCount.ToString("n0") + " files, " +
                      (ourBytes / 1024.0 / 1024.0).ToString("0") + " MB"
                    : "nothing on record";
                if (dropMods) goes.AppendLine("    Thornswood's own files inside your Skyrim on Steam   (" + ours + ")");
                else          stays.AppendLine("    Thornswood's own files inside your Skyrim on Steam   (" + ours + ")");
                stays.AppendLine("    Your Skyrim on Steam. None of the rest of it is touched");
                stays.AppendLine("    The collection's mods. Purge Mods in Vortex is what removes those");
            }
            else
            {
                int files = 0;
                long bytes = Uninstall.Measure(Paths.Game, ref files);
                string size = bytes > 0
                    ? (bytes / 1024.0 / 1024.0 / 1024.0).ToString("0.0") + " GB" : "some space";
                if (dropMods) goes.AppendLine("    " + Paths.Game + "   (" + size + ", the mods)");
                else          stays.AppendLine("    " + Paths.Game + "   (" + size + ", the mods)");
                stays.AppendLine("    Your own Skyrim on Steam");
            }

            // The old Game folders an earlier install moved aside, which go
            // with the game files (Uninstall.Parked, #5821). Each named with
            // its size, because it is usually the biggest thing on the list.
            // Neither Parked nor Measure throws: each notes what it could not
            // read and goes on.
            foreach (string parked in Uninstall.Parked())
            {
                int pf = 0;
                long pb = Uninstall.Measure(parked, ref pf);
                string line = "    " + parked + "   (" + (pb / 1024.0 / 1024.0 / 1024.0).ToString("0.0") +
                              " GB, the old Game folder an earlier install moved aside)";
                if (dropMods) goes.AppendLine(line); else stays.AppendLine(line);
            }

            goes.AppendLine("    " + Paths.LauncherDir);
            // The launcher itself, where Velopack's setup put it: its folder,
            // shortcuts and Installed apps entry go by Velopack's own
            // uninstall, once this launcher has closed (Uninstall.Finish).
            try
            {
                if (Velo.Installed)
                    goes.AppendLine("    " + Velo.Locator.RootAppDir + "   (the launcher itself, its shortcuts and its entry in Installed apps)");
            }
            catch (Exception ex) { Swallow.Note("Shell.DoUninstall, the launcher's own folder", ex); }
            goes.AppendLine("    " + Paths.Personal);
            // Nothing in Profile is the person's to keep: their characters and
            // settings are kept with their Discord account on the site
            // (#5938, #5939). With the game copy kept, its record stays
            // beside it (Uninstall.Targets).
            if (dropMods) goes.AppendLine("    " + Paths.ProfileDir + "   (the launcher's log, your Discord sign-in on this PC, and its records)");
            else
            {
                goes.AppendLine("    " + Paths.ProfileDir + ", all but the record of the game copy you keep");
                stays.AppendLine("    The record of Thornswood's copy of the game, in " + Paths.ProfileDir);
            }
            goes.AppendLine("    " + Paths.CfgFile);
            stays.AppendLine("    Your characters and settings, kept with your Discord account on thornswood.net");

            // Named rather than removed quietly, because it is not where
            // anybody would look for it and it is usually the biggest thing on
            // the list.
            try
            {
                foreach (string sc in Uninstall.Scratch())
                    goes.AppendLine("    " + sc + "   (what the installer left behind)");
            }
            catch (Exception ex) { Swallow.Note("Shell.DoUninstall", ex); }

            // A dev build copied before #5608 is a second install in a folder
            // of its own, beside this one, with its own launcher and its own
            // game folder. Nothing
            // here removes it and nothing here can: every path this uninstall
            // deletes has to sit under Root, and that fence is the reason a
            // wrong entry in a list can never become rmdir pointed at somebody's
            // game. So it is named instead of quietly left, because somebody who
            // has just uninstalled Thornswood and still has a Thornswood
            // launcher on their machine is owed the reason.
            try
            {
                if (Directory.Exists(DevBuild.Root))
                    stays.AppendLine("    the dev build at " + DevBuild.Root +
                                     "   (its own launcher uninstalls it)");
            }
            catch (Exception ex) { Swallow.Note("Shell.DoUninstall", ex); }

            stays.AppendLine("    Windows' own Skyrim settings and saves");

            string mods = Paths.Collection
                ? (dropMods ? "Thornswood's files come out of your Skyrim"
                            : "Thornswood's files stay in your Skyrim")
                : (dropMods ? "The mods go" : "The mods stay where they are");
            bool uninstall = await Ask.YesNoAsync(
                "Uninstall Thornswood?\n\n" + mods + ".\n\nThis removes:\n" + goes +
                "\nThis is left alone:\n" + stays +
                "\nYour Skyrim settings and saves folders are restored first. If that fails, nothing is deleted.\n\n" +
                "Your characters and settings stay with your Discord account on thornswood.net, " +
                "so connecting Discord on a reinstall, or on another PC, brings them back." +
                (Paths.Collection
                   ? "\n\nThe collection itself is Vortex's. Purge Mods there when you want it gone."
                   : "") +
                "\n\nThe launcher closes as it finishes.",
                "Uninstall Thornswood", Ask.Icon.Warning, noIsDefault: true, yes: "Uninstall", no: "Keep Thornswood");
            if (!uninstall) return;

            btnUninstall.IsEnabled = false;
            string[] rest;
            try
            {
                rest = Uninstall.Begin(cfg, dropMods, Log);
            }
            catch (Exception ex)
            {
                btnUninstall.IsEnabled = true;
                string stopped = Failure.Say("Shell, uninstall", ex);
                Log("Uninstall stopped: " + stopped);
                Ask.Tell(stopped + "\n\nNothing was removed.",
                                "Thornswood", Ask.Icon.Warning);
                return;
            }

            Begin(RemoveAndQuit(rest, dropMods));
        }

        /// <summary>
        /// Set once the uninstall starts deleting the install. From then on
        /// nothing the launcher runs by itself may start work in it (#5599).
        /// </summary>
        static bool removing;

        /// <summary>
        /// The delete, then the handover and the quit.
        ///
        /// The folders go while this launcher still holds the install's
        /// mutex, so one opened meanwhile cannot start on a half deleted
        /// install (Uninstall.RemoveNow). Off the window's thread, because a
        /// Game folder is tens of thousands of files, and as a wait like any
        /// other (OffThread), so the window's controls are off until the
        /// launcher closes. Until #5599 only Uninstall was turned off: Play,
        /// Scan and Fix, Make own folder and Install now stayed live for the
        /// minutes the delete takes, the two second timer kept watching Steam
        /// and Vortex, and the half hourly check could take an update, each
        /// writing into the install being removed, the same kind of write
        /// that rebuilt Root\Game on 8 Nov (#5538). The timer and the check
        /// stop here, and an answer already on its way is dropped
        /// (CheckUpdatesBackground). Closing the window waits for the
        /// delete, as it waits for any other (win.Closing).
        /// </summary>
        static async System.Threading.Tasks.Task RemoveAndQuit(string[] rest, bool dropMods)
        {
            removing = true;
            if (timer != null) timer.Stop();
            StopLauncherPoll();
            Log("Removing Thornswood's folders. The launcher closes when they are gone...");
            string runningFrom = Path.GetDirectoryName(Environment.ProcessPath);
            string[] later = rest;
            stallDoing = "removing Thornswood's folders";
            try
            {
                await OffThread(delegate
                {
                    try { later = Uninstall.RemoveNow(rest, runningFrom); }
                    catch (Exception ex) { Swallow.Note("Shell.DoUninstall, removing", ex); }
                });
            }
            finally { stallDoing = null; }
            try { Uninstall.Finish(later, dropMods); }
            catch (Exception ex) { Swallow.Note("Shell.DoUninstall, handing over", ex); }
            Quit();
        }

        // ------------------------------------------------------------- updates
        // ------------------------------------------------------------- who is on
        static string pingText = "";

        /// <summary>Presence speaks from its own thread; the log lives on this one.</summary>
        static void PresenceLog(string m)
        {
            try { Dispatcher.UIThread.Post(new Action(delegate { Log(m); })); } catch (Exception ex) { Swallow.Note("Shell.PresenceLog", ex); }
        }

        static void AskOnline()
        {
            pingText = txtPing.Text ?? "";
            int dot = pingText.IndexOf("   \u00b7   ");
            if (dot >= 0) pingText = pingText.Substring(0, dot);
            ThreadPool.QueueUserWorkItem(delegate
            {
                Online.Count c = null;
                Online.Count other = null;
                try { c = Online.Ask(cfg); } catch (Exception ex) { Swallow.Note("Shell.AskOnline", ex); }
                try { other = Online.AskOther(cfg); } catch (Exception ex) { Swallow.Note("Shell.AskOnline", ex); }
                Online.Count got = c;
                Online.Count gotOther = other;
                Dispatcher.UIThread.Post(new Action(delegate
                {
                    string extra = Online.Line(got);
                    awakeOtherText = Online.Line(gotOther);
                    if (cfg != null && cfg.IsDev)
                    {
                        awakeDevText = extra;
                        awakeMainText = awakeOtherText;
                    }
                    else
                    {
                        awakeMainText = extra;
                        awakeDevText = awakeOtherText;
                    }
                    string want = extra.Length > 0 ? pingText + "   \u00b7   " + extra : pingText;
                    if (txtPing.Text != want) txtPing.Text = want;
                    PaintServerChip();
                    if (playing && got != null)
                    {
                        try { Presence.Update(got.Known ? got.Now : -1, got.Max); } catch (Exception ex) { Swallow.Note("Shell.AskOnline", ex); }
                    }
                }));
            });
        }

        /// <summary>
        /// Put the client runtime back, if it is not the recorded build.
        ///
        /// THE ROW PROMISED THIS AND NOTHING DID IT. 1.1.82 shipped the check
        /// and the repair and never called the repair from anywhere, so the
        /// Client row said "the launcher will fetch it" and the launcher did
        /// not. Patrick, 22 September: "clicking scan and fix shows green and
        /// than recheck does nothing". Recheck did exactly nothing, because
        /// nothing was wired to it.
        ///
        /// Off the UI thread on purpose: this hashes six files, one of which
        /// is 15 MB, and may download a pack. Every line it produces goes to
        /// the log through the dispatcher, and the rows are redrawn at the end
        /// only when something actually changed.
        /// </summary>
        static bool healing;
        static void HealClientBackground()
        {
            if (healing) return;
            if (ClientRuntime.Recorded().Count == 0) return;
            if (ClientRuntime.Good()) return;
            healing = true;
            // One download, the client runtime, shown on the Play button (#1145).
            PlayProgress.Begin("Updating", 1);
            ThreadPool.QueueUserWorkItem(delegate
            {
                int n = 0;
                try
                {
                    n = ClientRuntime.Heal(cfg, delegate(string m)
                    {
                        string line = m;
                        Dispatcher.UIThread.Post(new Action(delegate { Log(line); }));
                    });
                }
                catch (Exception ex)
                {
                    string why = Failure.Why("Shell, uninstall step", ex);
                    Dispatcher.UIThread.Post(new Action(delegate
                    {
                        Log("Could not put the client runtime back: " + why);
                    }));
                }
                finally
                {
                    healing = false;
                    PlayProgress.End();
                    if (n > 0) Dispatcher.UIThread.Post(new Action(delegate { DrawStatus(); }));
                }
            });
        }


        /// <summary>
        /// Whether the card above Play should be the collection card, and if
        /// so which thing is wrong.
        ///
        /// Returns "none" for never installed, which is no more than
        /// Checks.MostPluginsWithoutCollection plugins enabled; "stale" when
        /// the revision Vortex installed is behind the one the server was
        /// built against; "ahead" when it is in front of it. Otherwise "",
        /// which includes having no collection address and either revision
        /// reading as 0.
        ///
        /// Two tests because a plugin count alone only catches somebody who
        /// has never installed the collection. An older revision still
        /// deploys a full list of plugins and looks perfect by that measure,
        /// so behind and ahead come from the revision numbers.
        ///
        /// ModsMissing is this answering anything but "", and while it does
        /// the mod updates wait. An update cannot succeed against a build
        /// with no mods in it, and the bar above Play used to say "Update
        /// failed" over the top of the one message somebody in that state
        /// actually needs.
        /// </summary>
        static string CollectionProblem(int revision = -1)
        {
            if (string.IsNullOrEmpty(cfg.CollectionUrl)) return "";
            try
            {
                if (Checks.EnabledPlugins() <= Checks.MostPluginsWithoutCollection) return "none";

                // THE REVISION, NOT A NAMED FILE.
                //
                // This used to ask whether one mod's file was present and
                // call the collection stale when it was not. That was wrong in
                // both directions, and on 22 September it was wrong on
                // Patrick's own machine in the quietest possible way.
                //
                // The file was not in the collection then: a script put it
                // into a build by hand. So anybody
                // who installed the collection correctly and never ran that
                // script read as behind, and Patrick, who had run it, read as
                // fine while sitting two revisions behind the collection he
                // publishes. Nothing on screen said a word.
                //
                // Vortex names the collection's own mod folder with the
                // revision, so there is a number to compare, and the signed
                // release record of the channel's Release carries the revision
                // the SERVER was built against (#5767). Behind
                // and ahead are different problems and get different words:
                // behind means update, ahead means the server has not caught
                // up with you yet and Play will refuse you on the load order.
                //
                // The comparison is Checks.RevisionProblem, which the Mods row
                // makes too (#6944), so the row cannot be green while this
                // holds Play.
                int mine = revision < 0 ? Checks.CollectionRevision(cfg) : revision;
                return Checks.RevisionProblem(mine, Updater.ServerCollectionRevision);
            }
            catch { return ""; }
        }

        static bool ModsMissing(int revision = -1)
        {
            return CollectionProblem(revision).Length > 0;
        }

        static bool collectionBarUp = false;

        /// <summary>The not-confirmed note is on the bar above Play (see DrawStatus).</summary>
        static bool collectionNoteUp = false;

        /// <summary>
        /// True when CollectionProblem found nothing wrong only because it could
        /// not read which collection revision Vortex installed (Djinn, 2 Oct).
        /// </summary>
        ///
        /// Read while Vortex is open, a revision is the one Vortex had when it
        /// opened (Checks.CollectionStateLocked): the server's own revision
        /// confirms the mods, and any other stays unconfirmed until Vortex
        /// closes, because the change may have been made in Vortex since.
        static bool CollectionUnconfirmed(int revision = -1)
        {
            if (string.IsNullOrEmpty(cfg.CollectionUrl)) return false;
            try
            {
                if (revision < 0) revision = Checks.CollectionRevision(cfg);
                if (CollectionProblem(revision).Length > 0) return false;
                int wants = Updater.ServerCollectionRevision;
                return revision <= 0 || (Checks.CollectionStateLocked && wants > 0 && revision != wants);
            }
            catch (Exception ex) { Swallow.Note("Shell.CollectionUnconfirmed", ex); return false; }
        }

        /// <summary>
        /// Turns the bar above Play into the one thing worth doing first. Same
        /// bar, same button, different job, because a second card underneath a
        /// louder one is a card nobody reads.
        /// </summary>
        static void ShowCollectionBar(int revision = -1)
        {
            if (revision < 0) revision = Checks.CollectionRevision(cfg);
            string problem = CollectionProblem(revision);
            bool stale = problem == "stale";
            // Shown before its title changes: the title is a polite live
            // region (MainWindow.axaml), and a screen reader is told of a
            // change only on a title it can see (#5663).
            updateBar.IsVisible = true;

            if (stale)
            {
                int mine = revision;
                int wants = Updater.ServerCollectionRevision;
                txtUpdateTitle.Text = "Your mods need updating";
                if (OwnGame.FromMods)
                    txtUpdateNote.Text =
                        "The server was built against collection revision " + wants + " and the mods in Mod Organizer 2 are on " + mine +
                        ", so part of what the server expects is not installed. Update installs revision " + wants + " in place of " + mine +
                        " and keeps each mod settings file you changed.";
                else txtUpdateNote.Text =
                    "The server was built against collection revision " + wants + " and this copy is on " + mine +
                    ", so part of what the server expects is not installed. The button brings Vortex " +
                    "forward: open Collections there and press Update on the Thornswood collection, which " +
                    "puts revision " + wants + " in place of " + mine + " and takes the lot in one go. " +
                    "Installing revision " + wants + " from Nexus instead adds a second copy beside this one.";
            }
            else if (problem == "ahead")
            {
                // The other direction, which nothing used to say at all. The
                // person has done everything right and is further forward than
                // the server; Play will still refuse them, on the load order,
                // and without this that reads as their fault.
                int mine = revision;
                int wants = Updater.ServerCollectionRevision;
                txtUpdateTitle.Text = "The server has not caught up with you";
                txtUpdateNote.Text =
                    "You are on collection revision " + mine + " and the server was built " +
                    "against revision " + wants + ". Nothing is wrong with your install and " +
                    "nothing needs installing. Play stays shut until the server is rebuilt on " +
                    "your revision, which is ours to do, so say so in the Discord if nobody has.";
            }
            else
            {
                txtUpdateTitle.Text = "Your mods are not installed yet";
                if (OwnGame.FromMods)
                    txtUpdateNote.Text =
                        "The install of Thornswood's mods into Mod Organizer 2 in " + OwnGame.ModsFolder + " has not finished. " +
                        "The button goes on from where it stopped; every file it has is kept.";
                else txtUpdateNote.Text =
                    "Thornswood's mods are a collection on Nexus, and Vortex installs them into a " +
                    "profile of its own, so the Skyrim you already play is left alone. Nothing else " +
                    "here comes right until that is done, updates included.";
            }
            // Ahead has no button (#4115): there is nothing to install, and
            // every collection page leads to the same revision or a newer one.
            InstallShown(problem != "ahead");
            collectionBarUp = true;

            // Open to everybody (#428). Patrick, 28 Sep: "we are in alpha so the
            // world is open by application". Anyone can download, and the
            // collection's link is on the public Downloads page, so holding it
            // back here until Discord was linked kept nothing from anybody and
            // left somebody still waiting on their application with a button
            // that only said Connect Discord, which the site refuses until they
            // are accepted. The application is what unlocks Play, not the mods.
            InstallLabel(CollectionButtonText(revision));
            btnInstallNow.IsEnabled = true;
        }

        /// <summary>
        /// The page the collection buttons open: the revision the server was
        /// built against (#4115, Checks.CollectionRevisionUrl).
        /// </summary>
        static string CollectionLink()
        {
            return Checks.CollectionRevisionUrl(cfg, Updater.ServerCollectionRevision);
        }

        /// <summary>
        /// What every collection button does.
        ///
        /// A revision of the collection already installed (#5546): Vortex
        /// itself comes forward, and the log says to press Update on the
        /// Thornswood collection there. Vortex's Update is the only way in
        /// Vortex that takes the old revision off as it puts the new one on
        /// (collectionUpdate in its collections extension removes the old
        /// collection mod). A collection that arrives by a Nexus link is
        /// installed as a collection of its own, beside the one already
        /// there: Vortex's installer leaves previous versions to Update and
        /// does not look for one. Up to now the button handed every copy
        /// that link, and before that the revision's page, whose Add to
        /// Vortex button sends the same link (#4115), so each update through
        /// the card left the old revision installed as well. On 8 Nov
        /// Patrick's Vortex had revisions 6 and 7 side by side, both enabled.
        ///
        /// No revision installed: Vortex opened straight at the revision the
        /// server was built against, through Nexus's own link to it
        /// (Checks.CollectionNxmUrl, #5200), with no page in between. The
        /// page opens instead when Vortex is not what answers nxm links on
        /// this machine (Checks.NxmStartsVortex: nothing does, or another
        /// manager does), or no revision is known yet.
        ///
        /// When Vortex is done the card comes down by itself and Scan and Fix
        /// run (ShellVortexWatch.cs, VortexChanged).
        /// </summary>
        static async void OpenCollection()
        {
            // The mods come from the launcher's own Mod Organizer 2 (#6244):
            // the button installs, updates or stops that install.
            if (OwnGame.FromMods) { InstallModlist(); return; }
            int mine = Checks.CollectionRevision(cfg);
            string command = Checks.NxmCommand();
            // Vortex's Nexus sign-in, before anything is handed to it (#8936):
            // VortexSignInBox says why and what each answer gets.
            bool vortexOpen; string vortexVersion;
            var signIn = Checks.VortexNexusSignIn(out vortexOpen, out vortexVersion);
            LogOnly("Vortex's Nexus sign-in: " + signIn + (vortexOpen ? " (as Vortex had it when it opened)" : "") +
                    (vortexVersion.Length > 0 ? ", Vortex " + vortexVersion : "") + ".");
            try
            {
                // A Vortex too old to keep the account goes first: the
                // person may update it before anything is handed over.
                if (await OldVortexBox(signIn, vortexVersion)) return;
                if (mine > 0 || Checks.CollectionStateLocked)
                {
                    VortexSignInBox(signIn, vortexOpen, vortexVersion, false);
                    Log(Checks.CollectionStateLocked
                        ? "Vortex is open, so finish the Thornswood collection there. The launcher reads it again by itself once Vortex closes."
                        : UpdateInVortexLine(mine));
                    string exe = Checks.VortexExe(command);
                    if (exe.Length > 0) Process.Start(new ProcessStartInfo(exe) { UseShellExecute = true });
                    else LogOnly("Vortex does not answer Nexus links on this machine, so the launcher does not know where it is; open it yourself.");
                    return;
                }
                string nxm = Checks.CollectionNxmUrl(cfg, Updater.ServerCollectionRevision);
                string page = CollectionLink();
                bool vortex = nxm.Length > 0 && Checks.NxmStartsVortex(command);
                if (vortex)
                {
                    VortexSignInBox(signIn, vortexOpen, vortexVersion, true);
                    Log("Opening revision " + Updater.ServerCollectionRevision + " of the collection in Vortex. " +
                        (signIn == VortexProfileState.NexusSignIn.SignedOut
                            ? "Vortex is not signed in to Nexus Mods, so it asks you to log in first: press Log in, finish on the Nexus Mods page it opens in your browser, and it goes on with the collection; "
                            : "Install it there; ") +
                        "the launcher scans and fixes by itself when Vortex is done.");
                    Process.Start(new ProcessStartInfo(nxm) { UseShellExecute = true });
                    return;
                }
                if (nxm.Length > 0)
                    LogOnly("Vortex does not answer Nexus links on this machine, so the collection opens on the site.");
                Process.Start(new ProcessStartInfo(page) { UseShellExecute = true });
            }
            catch (Exception ex) { Log("Could not open the collection: " + Failure.Say("Shell, opening the collection", ex, "Vortex")); }
        }

        /// <summary>
        /// The note above Play while Vortex is open (Checks.CollectionStateLocked):
        /// what Vortex had when it opened, and that anything done in Vortex
        /// since is read once it closes. Before this, the note said only that
        /// Vortex held its database and offered the revision's download, so
        /// somebody who had the collection installed was sent to download it
        /// again (29 Nov, #get-help).
        /// </summary>
        static string VortexOpenNote(int mine)
        {
            int wants = Updater.ServerCollectionRevision;
            string had = mine > 0
                ? "revision " + mine + " of the Thornswood collection" + (wants > 0 ? ", and the server's is revision " + wants : "")
                : "no Thornswood collection";
            return "Vortex is open, and until it closes the launcher can read only what Vortex had when it opened: " + had + ". " +
                   "If you installed or updated the collection in Vortex since, there is nothing more to do; the launcher reads it again the moment Vortex closes. " +
                   "If not, do it in Vortex. Play is not held for this.";
        }

        /// <summary>
        /// What to do in Vortex when a revision is already installed (#5546):
        /// Update on the collection it has, never the revision's link, which
        /// installs a second collection beside it.
        /// </summary>
        static string UpdateInVortexLine(int mine)
        {
            int wants = Updater.ServerCollectionRevision;
            if (wants > mine)
                return "Vortex has revision " + mine + " of the Thornswood collection. In Vortex, open Collections and press Update " +
                       "on it, which puts revision " + wants + " in its place. Installing revision " + wants +
                       " from Nexus would add it beside revision " + mine + " instead.";
            return "Vortex has revision " + mine + " of the Thornswood collection. In Vortex, open Collections and finish it there " +
                   "rather than installing it again from Nexus, which would add a second copy beside it.";
        }

        /// <summary>
        /// The button's words: Update in Vortex when an older revision is
        /// installed, Open Vortex when another is (#5546), and otherwise the
        /// revision it opens when one is known.
        /// </summary>
        static string CollectionButtonText(int revision = -1)
        {
            int mine = revision < 0 ? Checks.CollectionRevision(cfg) : revision;
            int wants = Updater.ServerCollectionRevision;
            if (OwnGame.FromMods) return ModlistButtonText(mine);
            // Vortex is open, and what it did since it opened is not readable
            // yet: the collection may be installed or updated there already,
            // so the button goes to Vortex, never to a download.
            if (Checks.CollectionStateLocked) return "Open Vortex";
            if (mine > 0) return wants > mine ? "Update in Vortex" : "Open Vortex";
            return wants > 0 ? "Open revision " + wants : "Open the collection";
        }

        /// <summary>
        /// Why the mod updates wait while the collection card is up, in two
        /// halves: what is wrong, and what they wait for (#4115). The log said
        /// "the collection is not installed yet" for all three cases, which
        /// was wrong for a copy behind the server and for one ahead of it.
        /// </summary>
        static string[] CollectionWait(int revision = -1)
        {
            int mine = revision < 0 ? 0 : revision;
            if (revision < 0)
            {
                try { mine = Checks.CollectionRevision(cfg); }
                catch (Exception ex) { Swallow.Note("Shell.CollectionWait", ex); }
            }
            int wants = Updater.ServerCollectionRevision;
            string problem = CollectionProblem(mine);
            if (problem == "stale")
                return new[] { "The collection here is on revision " + mine + " and the server's is " + wants + ".",
                               "for the collection to be updated to revision " + wants };
            if (problem == "ahead")
                return new[] { "The collection here is on revision " + mine + ", ahead of the server's " + wants + ".",
                               "for the server to be rebuilt on revision " + mine };
            return new[] { "The collection is not installed yet.", "for it to be installed" };
        }

        /// <summary>
        /// What launcher.log last said about Play waiting on the mods (#6944):
        /// the wait it named (CollectionKey and the server's revision), or ""
        /// when it named none or said the wait was over.
        /// </summary>
        static string collectionHoldSaid = "";

        /// <summary>
        /// launcher.log's account of Play waiting on the mods (#6944): a line
        /// when the wait starts, saying why and what it waits for; another when
        /// either revision moves while it waits; and one when it ends.
        ///
        /// Play is held on collectionBarUp (DrawStatus), and nothing wrote
        /// that down. On 26 Nov, on One, Play said UPDATE THE MODS FIRST for
        /// 15 minutes, with Vortex on revision 11 and the server on 12, and
        /// launcher.log had no line that said Play was held or why, so the log
        /// alone could not explain the wait. DrawStatus calls this on every
        /// draw, with its one reading of the revision, and it writes only when
        /// what it would say changes.
        ///
        /// It replaces the line VortexChanged wrote when the revision moved
        /// and the card stayed up, which said the same thing from one of the
        /// ways the wait can change.
        /// </summary>
        static void SayCollectionHold(int revision)
        {
            int wants = Updater.ServerCollectionRevision;
            string now = collectionBarUp ? CollectionKey(revision, CollectionProblem(revision)) + "|" + wants : "";
            if (now == collectionHoldSaid) return;
            collectionHoldSaid = now;
            if (now.Length > 0)
            {
                string[] wait = CollectionWait(revision);
                LogOnly(wait[0] + " Play waits " + wait[1] + ".");
                return;
            }
            LogOnly(revision > 0 && revision == wants
                ? "Play no longer waits on the mods: the collection here is on revision " + revision + ", the one the server was built against."
                : "Play no longer waits on the mods.");
        }

        /// <summary>What Play says when a press reaches it with the collection card up (#4115).</summary>
        static string CollectionHeldLine()
        {
            return CollectionWait()[0] + (CollectionProblem() == "ahead"
                ? " Nothing needs installing; Play opens once the server is rebuilt."
                : " Open the collection from the card above Play, then come back.");
        }


    }
}
