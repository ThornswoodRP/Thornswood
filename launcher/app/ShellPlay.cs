using System;
using System.Collections.Generic;
using System.Globalization;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Avalonia.Controls;
using Avalonia.Threading;

namespace Thornswood
{
    // Play and its unwind: the checks on the way in, the launch, the wait
    // for the game to close, and clearing a Skyrim that will not let go.
    // They live apart from Shell.cs because they are one session slice, and
    // Shell.cs was long enough (#500).
    static partial class Shell
    {
        /// <summary>
        /// Clears a Skyrim that is still holding on. A crash, an Alt-F4, or one
        /// of the multiplayer client's browser helpers leaves a process behind
        /// with no window on screen: invisible to the person sitting there, and
        /// in the way of everything that comes next. Those are closed without
        /// asking, because there is nothing to lose and nothing to look at. A
        /// game that is actually on screen is somebody's session, so that one
        /// is asked about first. Returns false when the way is still blocked.
        /// </summary>
        static async Task<bool> ClearStuckGame(bool askIfVisible)
        {
            if (!Checks.GameRunning())
            {
                // Somebody else's Skyrim, from another folder. Not ours to
                // close, and Steam will not run two at once, so the only
                // useful thing is to say which one is in the way.
                if (Checks.OtherSkyrimRunning())
                {
                    if (!askIfVisible) return true;
                    bool other = await Ask.YesNoAsync(
                        "Steam runs one Skyrim at a time. Close it first.",
                        "A different Skyrim is running", Ask.Icon.Warning, yes: "Try again", no: "Leave it");
                    if (!other || Checks.OtherSkyrimRunning()) { Log("Left the other Skyrim alone."); return false; }
                }
                if (playing && !Checks.GameStillRunning()) FinishGameSession();
                return true;
            }

            if (Checks.GameVisible())
            {
                if (!askIfVisible) return false;
                bool close = await Ask.YesNoAsync(
                    "Anything not saved there is lost.",
                    "Skyrim is already open", Ask.Icon.Warning, yes: "Close Skyrim", no: "Leave it");
                if (!close) { Log("Left the game where it was."); return false; }
            }

            Log("Closing what is left of Skyrim...");
            var gone = await CloseGameAway();
            int n = gone.closed;
            string still = gone.still;
            if (still.Length > 0)
            {
                Log("Skyrim would not close. " + still);
                if (askIfVisible) await SayWouldNotClose(still);
                return false;
            }
            if (n > 0) Log("Closed " + n + " Skyrim process" + (n == 1 ? "" : "es") + " that was still open.");
            if (playing && !Checks.GameStillRunning()) FinishGameSession();
            return true;
        }

        /// <summary>
        /// Ends the game and whatever it left behind, off the window's thread
        /// (OffThread). Gives back how many processes closed and what is
        /// still running afterwards, as a sentence, or "" when everything went.
        /// </summary>
        static async Task<(int closed, string still)> CloseGameAway()
        {
            int n = 0;
            string still = "";
            stallDoing = "closing Skyrim";
            try
            {
                await OffThread(delegate
                {
                    n = Checks.CloseGame();
                    still = Checks.StuckReport();
                });
            }
            finally { stallDoing = null; }
            return (n, still ?? "");
        }

        /// <summary>What is left of Skyrim and will not go, with Task Manager one press away.</summary>
        static async Task SayWouldNotClose(string still)
        {
            if (await Ask.YesNoAsync(still, "Skyrim would not close", Ask.Icon.Warning, yes: "Open Task Manager", no: "OK")) OpenTaskManager();
        }

        /// <summary>
        /// What a box's button starts, once the Play that put the box up has
        /// ended: each of these checks for a Play still going.
        /// </summary>
        static void AfterThisPlay(Action start) { Dispatcher.UIThread.Post(start); }

        /// <summary>
        /// A reason Play stopped that Diagnostics can do something about, with
        /// the page one press away.
        /// </summary>
        static async Task SayStopped(string head, string why)
        {
            if (await Ask.YesNoAsync(why, head, Ask.Icon.Warning, yes: "Go to Diagnostics", no: "Close")) ShowPage(PageDiag);
        }

        /// <summary>
        /// Quit game, once the person has said yes (Shell.cs, btnQuitGame):
        /// the game closed off the window's thread, and what would not close
        /// said.
        /// </summary>
        static async Task QuitGameNow()
        {
            Log("Closing Skyrim...");
            var gone = await CloseGameAway();
            if (gone.still.Length > 0)
            {
                Log("Skyrim would not close. " + gone.still);
                await SayWouldNotClose(gone.still);
                DrawStatus();
                return;
            }
            Log(gone.closed > 0 ? "Closed Skyrim." : "Skyrim was already gone.");
            // The two second tick does the rest: puts the Windows folders
            // back, records the session and turns Play on again.
            DrawStatus();
        }

        /// <summary>
        /// Makes sure something is actually listening before the game starts.
        ///
        /// This is the failure everyone hits and nobody recognises. Without a
        /// server, SkyMP never sends the message that creates your character,
        /// so the client never loads a world: you get a long wait, a black
        /// screen, and then single player with no creation menus and no
        /// character on the server. It reads as the game being broken. It is
        /// one window nobody opened.
        /// </summary>
        static async Task<bool> EnsureServer()
        {
            try
            {
                // Off the window's thread, since the name is looked up on its
                // own wait first (#8908): the game connects by the same name, so
                // a name this PC cannot look up stops the game too, and that is
                // said, not "the server is not answering".
                Reach.Result reach = null;
                bool up = false;
                await OffThread(delegate { up = SkyMp.Up(cfg, out reach); });
                if (up) return true;

                if (!SkyMp.IsLocal(cfg))
                {
                    // What the check says is the box's words: a name this PC
                    // could not look up is not a server that did not answer
                    // (#8908). Asked again on each Try again, off the window's
                    // thread, until it answers or the person closes the box.
                    int port = SkyMp.ResourcePortFor(cfg);
                    string track = cfg.IsDev ? "Dev" : "Main";
                    string still = "";
                    while (true)
                    {
                        bool noName = reach.At(port) == Reach.Where.NoName;
                        string said = Reach.Line(reach, port);
                        Log((noName ? "This PC " + still + "could not look up the server's name. " : "The server is " + still + "not answering. ") + said);
                        if (!await Ask.YesNoAsync(
                            said + "\n\nChecked " + DateTime.Now.ToString("h:mm tt", CultureInfo.InvariantCulture) + ". Nothing starts until it answers.",
                            noName ? "This PC could not look up " + track + "'s name" : track + " is not answering", Ask.Icon.Warning, yes: "Try again", no: "Close"))
                        {
                            return false;
                        }
                        await OffThread(delegate { up = SkyMp.Up(cfg, out reach); });
                        if (up) return true;
                        still = "still ";
                    }
                }

                // Up to forty eight seconds of waiting on the server to answer,
                // off the window's thread, or Windows offers to close the
                // launcher instead. SafeLog, because what Start says now
                // comes from another thread.
                string why = null;
                await OffThread(delegate { why = SkyMp.Start(cfg, SafeLog); });
                if (why == null) { Log("The server is up."); return true; }

                Log(why);
                Ask.Tell(why, "The server did not start", Ask.Icon.Warning);
                return false;
            }
            catch (Exception ex)
            {
                Log("Could not check the server: " + Failure.Say("ShellPlay, checking the server", ex, "the server"));
                return true;
            }
        }

        /// <summary>Play, from the button, a game coming back and StartPlay's callbacks: starts PlayAsync (Begin).</summary>
        static void Play() { Begin(PlayAsync()); }

        static Task<Action> sessionLogCapture = Task.FromResult<Action>(null);

        static async Task SendCapturedSessionLogs(Task<Action> capture)
        {
            Action send = await capture.ConfigureAwait(false);
            if (send != null) await Task.Run(send).ConfigureAwait(false);
        }

        static async Task PlayAsync()
        {
            try
            {
                if (!termsAccepted && !playing) { CheckTerms(); return; }
                // The button is not the only way in here. StartPlay, after the
                // Discord check, and a session coming back call this too, and
                // greying out btnPlay does nothing for those, so the three
                // things the button is disabled for are checked again on the
                // way in. The
                // one that bites is updatePending: an update is waiting or
                // going in, and a press in that gap starts Skyrim on a build
                // the server no longer lets in, or half written.
                if (updatePending) { Log("An update is going in. Play comes back when it is done."); return; }
                if (collectionBarUp) { Log(CollectionHeldLine()); return; }
                if (ownGameBusy) { Log("Thornswood's own Skyrim folder is being prepared. Play comes back when it is done."); return; }
                await sessionLogCapture;
                if (await OwnGameRefreshIfDue()) return;

                if (!File.Exists(Paths.Loader)) { Log("skse64_loader.exe is missing from this build."); return; }
                if (!File.Exists(Paths.MpClient)) { Log("MpClientPlugin.dll is missing, so this build has no multiplayer in it."); return; }
                if (!Paths.OwnFirst)
                {
                    List<string> missingDeps = Checks.MissingDistribution(Paths.Game);
                    if (missingDeps.Count > 0)
                    {
                        Log("Not launching. Client runtime dependencies are missing from Data\\Platform\\Distribution, so SkyrimPlatformImpl.dll cannot load.");
                        await RunScanAsync(false);
                        DrawStatus();
                        ShowPage(PageDiag);
                        if (await Ask.YesNoAsync(
                            "Enable Thornswood Client Runtime in Vortex, Deploy Mods, then Scan.\n\n" +
                            "It is missing from Data\\Platform\\Distribution, so SkyrimPlatform would fail to load (Error 126).",
                            "Client runtime is missing", Ask.Icon.Warning, yes: "Open Vortex", no: "Close")) OpenCollection();
                        return;
                    }
                }

                // Starting a second one on top of a copy that never exited is
                // how people end up staring at a launcher that says the game is
                // running while their screen says otherwise.
                if (!await ClearStuckGame(true)) return;
                await sessionLogCapture;

                // A real Skyrim settings folder and its backup both there
                // (#4698): either can hold the person's saves, so Play waits
                // for them to keep one, before anything is parked or moved.
                List<string> twice = Swap.BothKept();
                if (twice.Count > 0)
                {
                    string both = Swap.BothKeptSays(twice);
                    Log("Not launching. Two copies of your Skyrim settings and saves are on this PC; Scan on the Diagnostics page names them.");
                    await RunScanAsync(false);
                    DrawStatus();
                    ShowPage(PageDiag);
                    Ask.Tell("Keep one of each, then press Play.\n\n" + both, "Two copies of your Skyrim saves", Ask.Icon.Warning);
                    return;
                }

                // Skyrim's archives this folder shares with the Steam copy still
                // hold 1.6.1170's bytes (#1217). The change time is all that is
                // read unless it moved, so this is instant on an ordinary Play.
                // The Steam copy is the person's to mod, and a file copied over
                // one of its archives there changes the one here too, so this is
                // checked on every Play, and the game never starts on another
                // build's archives. See OwnGameShare.cs.
                if (OwnGame.Active)
                {
                    string archives = null;
                    await OffThread(delegate { archives = OwnGame.CheckShared(OwnGame.Source(cfg), PresenceLog); });
                    if (archives != null)
                    {
                        Log("Not launching. " + archives);
                        DrawStatus();
                        if (await Ask.YesNoAsync("It is not 1.6.1170's any more.\n\n" + archives, "A game archive changed", Ask.Icon.Warning, yes: "Downgrade", no: "Close"))
                            AfterThisPlay(RunDowngrade);
                        return;
                    }
                }

                // The main menu with no Bethesda logo, the notice board's
                // meshes and the mods' menus with no gold values are made from
                // this machine's own game, never shipped (#2827, #3113,
                // MadeFromGame). Only what is missing or changed is
                // written; a game that cannot make them still plays, and the
                // line says why. Before the plugin list is judged (#6181):
                // Thornswood-Last.esp is one of them and the server's list
                // names it, so judging first refused a game that had not made
                // it yet as "a mod the server needs is not installed", and
                // Play never reached the step that makes it.
                try { string made = MadeFromGame.Ensure(); if (made != null) Log(made); }
                catch (Exception ex)
                {
                    Log("The files made from your game could not be written (" + Failure.Why("Shell.Play, the files made from the game", ex) + ").");
                }

                // Checked again here, not just at startup, because the player's
                // own mods folder and the plugin list can both change in between.
                int blockers = 0, absent = 0;
                List<Issue> found = null;
                await OffThread(delegate { found = Verify.Run(cfg); });
                foreach (Issue i in found)
                {
                    if (!i.Blocking) continue;
                    blockers++;
                    if (i.Absent) absent++;
                }
                if (blockers > 0)
                {
                    // The server already runs a newer Release's plugin of ours
                    // (#7045): the box puts a Release's content plugin on its
                    // server minutes after the Release is out, so the update
                    // that carries it is asked for now and taken, rather than
                    // sending anybody to a Fix that cannot have it.
                    string ahead = null;
                    await OffThread(delegate { ahead = Verify.ServerAheadOfRelease(found, Updater.ReleaseCopy(cfg)); });
                    if (ahead != null)
                    {
                        await AskForServersRelease(ahead);
                        if (pendingLauncher != null)
                        {
                            Log("Not launching yet. The server already runs launcher " + pendingLauncher.Version + "'s " + ahead +
                                ", which this launcher, " + Updater.Version + ", does not have. Play works once that update is in.");
                            if (cfg.AutoUpdate) UpdateBySelf();
                            else if (await Ask.YesNoAsync(
                                "The server is on launcher " + pendingLauncher.Version + ".\n\nIts " + ahead + " is not the one this launcher has, so the game would not match the server.",
                                "Update the launcher first", Ask.Icon.Warning, yes: "Install now", no: "Close")) AfterThisPlay(InstallNowPressed);
                            return;
                        }
                    }

                    Log("Not launching. " + blockers + " problem" + (blockers == 1 ? "" : "s") + " with your mod list would desync everyone.");
                    await RunScanAsync(false);
                    DrawStatus();
                    // Diagnostics, where Scan and Fix are since #607 and which
                    // the rail still shows. It was the Mods page until #982,
                    // which by then had no Fix on it and no rail button back.
                    // launcher\tests\test-refused-play-page.js holds this to the page
                    // that has BtnFix in MainWindow.axaml.
                    ShowPage(PageDiag);

                    // Two different problems wearing the same coat. A list in
                    // the wrong order is Fix's job. Plugins whose files are not
                    // on disk at all is not: nothing in this launcher can put a
                    // mod back, and telling somebody to press Fix when that is
                    // what happened sends them round in circles.
                    if (absent > 0)
                    {
                        // The collection's page is the one place that can put
                        // the mods back, so the box offers it rather than
                        // naming a page the rail no longer shows (#982).
                        bool canOpen = !string.IsNullOrEmpty(cfg.CollectionUrl);
                        string head = absent == 1 ? "1 mod is not installed" : absent + " mods are not installed";
                        string missing =
                            "Usually another Vortex profile is on: Profiles, Enable under Thornswood.\n\n" +
                            "Fix repairs the plugin list but cannot install a mod." +
                            (canOpen ? " Never installed the collection? Open it and install it in Vortex." : "");
                        if (!canOpen) Ask.Tell(missing, head, Ask.Icon.Warning);
                        else if (await Ask.YesNoAsync(missing, head, Ask.Icon.Warning, yes: "Open the collection", no: "Close")) OpenCollection();
                    }
                    else
                    {
                        // Diagnostics is open behind the box, on the scan that
                        // found it, so the button is the Fix there.
                        if (await Ask.YesNoAsync("Joining like this desyncs the server.", "Your mod list does not match", Ask.Icon.Warning, yes: "Fix it", no: "Close")) AfterThisPlay(RunFix);
                    }
                    return;
                }

                // Every file in the personal folder, copied over the top on
                // every Play with nothing comparing them first, so a big one is
                // a visible stall on the window's own thread.
                int mine = 0;
                await OffThread(delegate { mine = Verify.DeployPersonal(); });
                if (mine > 0) Log("Copied in " + mine + " of your own files.");

                // Several of these mods rewrite their own ini when Skyrim
                // exits, so a fix written once does not survive the next quit.
                // Putting them back here, every launch, is what makes them
                // stick.
                // Skyrim's window size and Display Tweaks' resolution are two
                // separate settings and either one left on an old monitor's
                // numbers is what leaves the game not reaching the bottom of
                // the screen. Checked every launch, because people change
                // monitors and nobody thinks to come back here.
                if (!cfg.LockResolution)
                {
                    string failed;
                    string moved = Display.MatchScreen(out failed);
                    if (moved != null) Log("Set the game to " + moved + " to match your screen. Tick Lock resolution in Settings to stop that.");
                    if (failed != null) Log(failed);
                }
                // The mode the launcher shows, written where Display Tweaks
                // reads it, or the game's own bFull Screen decides (#5946).
                string pinned = Display.PinMode();
                if (pinned != null) Log(pinned);

                int held = Enforce.Apply();
                if (held > 0) Log("Put back " + held + " setting" + (held == 1 ? "" : "s") + " the last session overwrote.");
                // A full crash snapshot on the dev build and staff PCs only
                // (#1191). Before the Said lines, which its writes add to.
                string snapshot = CrashDump.Apply(cfg);
                if (snapshot != null) Log(snapshot);
                foreach (string note in Enforce.Said) Log(note);
                // A person's old mod menu values out of the own folder, so the
                // mods run on Thornswood's (#9210).
                string menus = ModMenuFiles.TakeOut();
                if (menus != null) Log(menus);

                // Written fresh every launch so the address and port the client
                // reads are whatever the launcher is showing. SkyMP has no join
                // screen: this file is the whole of joining. The address is the
                // one the server's name looks up to now, asked of this PC and
                // Cloudflare's resolver at once, so the game needs no lookup of
                // its own (#8908).
                Reach.Resolved joinName = null;
                await OffThread(delegate { joinName = Reach.Lookup(cfg.ServerAddress, Reach.LookupWaitMs); });
                string join = AutoJoin.Apply(cfg, Reach.ForGame(joinName), joinName == null ? null : joinName.By);
                if (join != null) Log(join);

                // Same idea, for the microphone. The game's browser opens the
                // capture device and asking it for nothing gets Chromium's
                // default, which is not the one in Windows' sound settings. It
                // has to be told a name, and the name cannot ship with the
                // build because everybody owns a different microphone, so it
                // is read off this machine and written into this machine's ini.
                // The person's settings first, from their Discord account
                // (#5939): the keys, the in-game panel, the emote wheel and the
                // favourite groups are written over the files the game reads, then a
                // PC with none gets the template, then this PC's microphone.
                // The site not handing them over stops Play: a game started
                // on this PC's old settings would send them back over the
                // account's when it closes.
                string putSettings = null, settingsWhy = null;
                await OffThread(delegate
                {
                    try { putSettings = YourSettings.PutInPlace(); }
                    catch (Exception ex) { settingsWhy = Failure.Why("ShellPlay, the game's settings", ex); }
                });
                if (settingsWhy != null)
                {
                    string stop = settingsWhy.TrimEnd('.') + ". Your settings are kept with your Discord account, so the game was not started without them.";
                    Log(stop);
                    if (await Ask.YesNoAsync(settingsWhy.TrimEnd('.') + ".\n\nYour settings are kept with your Discord account, so the game does not start without them.",
                            "Your settings could not be fetched", Ask.Icon.Warning, yes: "Try again", no: "Close"))
                        AfterThisPlay(StartPlay);
                    return;
                }
                if (putSettings != null) Log(putSettings);
                try { string ini = ThornIni.Ensure(); if (ini != null) Log(ini); } catch (Exception ex) { Swallow.Note("Shell.Play, ThornIni.Ensure", ex); }
                try
                {
                    string mic = Mics.Apply(cfg);
                    if (!string.IsNullOrEmpty(mic)) Log("Microphone: " + mic);
                }
                catch (Exception ex) { Swallow.Note("Shell.Play, Mics.Apply", ex); }

                // THE LOCKED FILES (#4571, LockedFiles.cs): the animation,
                // body and outfit files come only from thornswood.net, to a
                // launcher it lets in, never in the update package. Whatever
                // of them is missing is fetched now, and the game does not
                // start while any is still missing.
                string lockedWhy = null;
                Action<string> lockedLog = delegate (string m)
                {
                    try { Dispatcher.UIThread.Post((Action)delegate { Log(m); }); }
                    catch (Exception ex) { Swallow.Note("Shell.Play, saying what the locked files did", ex); }
                };
                await OffThread(delegate
                {
                    try
                    {
                        OwnGame.Alone(delegate { lockedWhy = LockedFiles.Fetch(lockedLog); },
                                      delegate { lockedLog("Waiting for Thornswood's own Skyrim folder to be brought up to date..."); });
                    }
                    catch (Exception ex)
                    {
                        lockedWhy = "Thornswood's animation, body and outfit files could not be fetched (" + Failure.Why("Shell.Play, the locked files", ex) + ").";
                    }
                });
                if (!string.IsNullOrEmpty(lockedWhy))
                {
                    Log("Not launching. " + lockedWhy);
                    DrawStatus();
                    await SayStopped("The game folder could not be built", lockedWhy);
                    return;
                }

                // The animation, body and outfit files come with the release,
                // built once on the machine that ships (Patrick, 14 Dec 2026;
                // GeneratedHere): nothing is built here. A nude body in the
                // folder still stops Play: without the release's covered
                // bodies the collection's prebuilt one, with no underwear, is
                // what every woman wears (#405).
                string notBuilt = null;
                await OffThread(delegate
                {
                    try { notBuilt = GeneratedHere.Problem(); }
                    catch (Exception ex)
                    {
                        notBuilt = "Thornswood's bodies could not be checked (" + Failure.Why("Shell.Play, the bodies", ex) + ").";
                    }
                    if (notBuilt != null) notBuilt += " Press Fix on the Diagnostics page: it puts Thornswood's own files back.";
                });
                if (notBuilt != null)
                {
                    Log("Not launching. " + notBuilt);
                    DrawStatus();
                    await SayStopped("The game folder could not be built", notBuilt);
                    return;
                }

                if (!await EnsureServer()) return;

                // Another SkyMP server's launcher may have rewritten the page
                // the front plugin loads, or the client, or dropped its own
                // plugin in beside ours. Ours go back and theirs step aside
                // until the game closes. See Keep. Last thing before the game
                // starts, so nothing that can still say no leaves them parked.
                //
                // These and Swap.Apply below copy, move and open the game's
                // files, so they run off the window's thread: called straight
                // from here the window stopped drawing until the disk was done
                // (#4628). A throw still reaches the catch below through the
                // await.
                string kept = null;
                int holding = 0;
                string holdWhy = null;
                await OffThread(delegate
                {
                    kept = Keep.Restore();
                    Keep.LeaveNote();

                    // And held, read only, until the game closes. Another server's
                    // launcher opened mid-session rewrote them under the game once
                    // (16 Sep, 19:08); it cannot now. See Hold. A hold that fails
                    // leaves them open to that for the whole session, so the log
                    // says so in plain words, not under a step name (#4690).
                    try { holding = Hold.Take(PresenceLog); }
                    catch (Exception ex) { holdWhy = Failure.Why("Shell.Play, Hold.Take", ex); }
                });
                if (kept != null) Log(kept);
                if (holdWhy != null)
                    Log("The game files are not held this session, so another launcher could change them while the game runs (" + holdWhy + ").");
                if (holding > 0) Log("Holding " + holding + " of " + cfg.BuildName + "'s game files while the game runs, so nothing else can change them under it.");

                Log("Pointing Skyrim settings and saves at this build.");
                await OffThread(delegate { Swap.Apply(); });
                await sessionLogCapture;
                playing = true;
                MusicDecide();
                headerVideoDecide();
                GalleryDecide();
                // Before Play turns off, so the window holds no button to give
                // the keyboard back to when the game closes (#4550).
                if (!win.FocusOffButtons()) LogOnly("The keyboard could not be moved off Play as the game started, so a key pressed as the game closes can press it.");
                btnPlay.IsEnabled = false;
                btnPlay.Content = "RUNNING";
                btnQuitGame.IsVisible = true;

                // Working directory must be the game root. Address Library
                // resolves Data/SKSE/Plugins/versionlib-*.bin relative to it,
                // and EngineFixes refuses to load with "failed to locate an
                // appropriate address library" when it is wrong, even though
                // the file is sitting right there.
                //
                // No --exePath any more. That existed because the old
                // multiplayer mod's own client looked Skyrim up through Steam's registry key and
                // would start the wrong copy. skse64_loader starts the exe
                // beside it, so the build it is sitting in is the one that runs.
                var psi = new ProcessStartInfo(Paths.Loader);
                psi.WorkingDirectory = Paths.Game;

                // No command line switches, and there is no arguing with this
                // one: skse64_loader parses its own arguments and refuses
                // anything it does not recognise. Handing it
                // --enable-media-stream got a message box saying "Couldn't
                // read arguments." and no game at all. It does not forward an
                // unknown switch to SkyrimSE.exe; it stops.
                //
                // Which is fine, because the thing that switch was for is now
                // compiled in. The browser is CEF 108 on the Alloy runtime and
                // SkyrimPlatform registered no permission handler, so every
                // getUserMedia call was denied before Windows saw it, with no
                // prompt to accept because there was nothing there to raise
                // one. MyChromiumApp::OnBeforeCommandLineProcessing appends
                // the switch itself now, inside the process where CEF reads
                // it, which is both the correct place and the only one that
                // was ever reachable.
                //
                // So the microphone travels in SkyrimPlatformImpl.dll, as a
                // mod file, to everybody. Nothing here has to know about it.
                psi.UseShellExecute = true;
                if (cfg.AudioOutputConfigured)
                {
                    try { AudioOutput.PrepareGame(Paths.Game, cfg.AudioOutputId); }
                    catch (Exception ex) { Log("Could not save Skyrim audio output: " + Failure.Why("AudioOutput.PrepareGame", ex)); }
                }
                DateTime startedUtc = DateTime.UtcNow;
                Process.Start(psi);
                string startedSession = Discord.NewSession(startedUtc);
                // Which release's game files this game runs on, in the line
                // everybody pastes: the release the install last synced to
                // (Updater.SyncedRelease), so "on the right update" is a line
                // in the log and not a question.
                string onPack = "no release synced";
                try
                {
                    string on = Updater.SyncedRelease();
                    if (on.Length > 0) onPack = "game files of " + on;
                }
                catch (Exception ex) { Swallow.Note("Shell.Play, Updater.SyncedRelease", ex); }
                // The display mode rides along because Skyrim itself is known to
                // go down on alt tab in exclusive fullscreen, and a crash report
                // with no crash log needs this line to say which mode it was.
                string mode = "";
                try { mode = ", " + Display.Mode.ToLowerInvariant(); } catch (Exception ex) { Swallow.Note("Shell.Play, Display.Mode", ex); }
                Log("Starting the game on launcher " + Updater.Version + ", " + onPack + mode + ".");

                // The site keeps a log of who played, when, and on which
                // build, so the staff console has a sheet to fill in rather
                // than a last played stamp. One id for this session, the start
                // now and the end when the game closes. Off this thread, and
                // wrapped, so a site that is down changes nothing about
                // playing. No character is picked yet: the menu does that, and
                // the end carries whoever was chosen.
                int startedAs = chosenId;
                ThreadPool.QueueUserWorkItem(delegate
                {
                    try { Discord.SessionStart(startedSession, startedAs); } catch (Exception ex) { Swallow.Note("Shell.Play, Discord.SessionStart", ex); }
                });

                // "Playing Thornswood" in Discord, with the headcount and the
                // Download and Discord buttons, for as long as the game runs.
                // Off this thread entirely; a Discord that is not running is
                // simply nothing said.
                try { Presence.Start(cfg, PresenceLog); } catch (Exception ex) { Swallow.Note("Shell.Play, Presence.Start", ex); }

                try { File.WriteAllText(Paths.PlayedFile, DateTime.UtcNow.ToString("o")); } catch (Exception ex) { Swallow.Note("Shell.Play, writing Paths.PlayedFile", ex); }
                playStartedAt = Stopwatch.GetTimestamp();
                playStartedUtc = DateTime.UtcNow;
                Stats.StartedPlaying();
                BuildStatRow();
                Thread.Sleep(1200);
                if (!cfg.KeepLauncherOpen) win.WindowState = WindowState.Minimized;
            }
            catch (Exception ex)
            {
                string reason = Failure.Why("ShellPlay, starting the game", ex);

                // The whole thing still goes to the log file, because Log
                // writes there before the bar trims anything, and the log is
                // how a report from a tester becomes something to act on.
                Log("Failed to start: " + reason);

                Swap.Restore();
                try { Hold.Release(); } catch (Exception releaseEx) { Swallow.Note("Shell.Play, Hold.Release", releaseEx); }
                try { Keep.Unpark(); } catch (Exception unparkEx) { Swallow.Note("Shell.Play, Keep.Unpark", unparkEx); }
                try { Presence.Stop(); } catch (Exception stopEx) { Swallow.Note("Shell.Play, Presence.Stop", stopEx); }
                Keep.TakeNote();
                playing = false;
                Voice.GameEnded();
                headerVideoDecide();
                GalleryDecide();
                btnPlay.Content = "PLAY";
                DrawStatus();

                // A start that failed has one job left, which is to say why in
                // a way the person can act on, and the status bar cannot do it.
                //
                // WHAT A TESTER SAW, 21 September: Swap.MoveAside could not
                // move a folder, so it threw the message it was written to
                // throw, which names the folder and then the two causes worth
                // acting on: a Skyrim or multiplayer client left over from a
                // crash, which a restart clears, and the folder sitting in
                // OneDrive, which needs moving out for good. Three lines.
                // TxtStatus is one line with TextTrimming CharacterEllipsis,
                // so they read "Failed to start: Windows would not let go of"
                // and nothing after it, and reported that it cuts off. It did.
                // Every line past the first was written for exactly the person
                // who was not shown it.
                //
                // Last, and not before the cleanup above, because this blocks
                // until it is dismissed and the folders should be back by then.
                if (reason.IndexOf('\n') >= 0)
                {
                    try
                    {
                        Ask.Tell(reason, "Thornswood could not start", Ask.Icon.Warning);
                    }
                    catch (Exception boxEx) { Swallow.Note("Shell.Play, start failed box", boxEx); }
                }
            }
        }
    }
}
