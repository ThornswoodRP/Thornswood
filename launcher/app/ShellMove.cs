using System;
using System.Collections.Generic;
using System.Threading;
using Avalonia.Threading;

namespace Thornswood
{
    /// <summary>
    /// Fix's move of Thornswood onto the drive Vortex uses (InstallMove,
    /// 29 November 2026): Scan's MoveDrive issue, run before anything else
    /// Fix does, because everything else is judged on the folder it makes.
    /// </summary>
    static partial class Shell
    {
        /// <summary>
        /// Starts the move when <paramref name="found"/> has a MoveDrive issue
        /// Fix can do. True when it started: the launcher restarts in the new
        /// folder when it is done, or <paramref name="failed"/> runs, on the
        /// window's thread, after the failure is said. False when there is no
        /// move to make or it cannot start now, which is said.
        /// </summary>
        static bool StartMove(List<Issue> found, Action failed)
        {
            Issue move = null;
            foreach (Issue i in found)
                if (i.Kind == IssueKind.MoveDrive && i.Fixable && !string.IsNullOrEmpty(i.MoveTo)) { move = i; break; }
            if (move == null) return false;
            if (ownGameBusy) { Log("Thornswood's own Skyrim folder is being prepared. Press Fix again when that is done, and Thornswood moves to " + move.MoveTo + "."); return false; }
            if (playing || Checks.GameRunning())
            {
                Log("Close Skyrim first, then press Fix: Thornswood moves to " + move.MoveTo + ". " + Checks.StuckReport());
                return false;
            }

            ownGameBusy = true;
            DrawStatus();
            DrawOwnGame();
            string to = move.MoveTo;
            Config c = cfg;
            Log("Moving Thornswood to " + to + ", on the drive Vortex uses. The launcher restarts there when it is done, and makes its own Skyrim folder.");
            ThreadPool.QueueUserWorkItem(delegate
            {
                Action<string> say = delegate(string m)
                {
                    try { Dispatcher.UIThread.Post(delegate { Log(m); }); } catch (Exception ex) { Swallow.Note("Shell.StartMove, say", ex); }
                };
                // One writer at a time (#2210): an update putting its files in
                // finishes first.
                OwnGame.Alone(delegate
                {
                    string said = null, fail = null;
                    try { said = InstallMove.Run(c, to, say); }
                    catch (Exception ex) { fail = Failure.Why("Shell.StartMove", ex); }
                    try
                    {
                        Dispatcher.UIThread.Post(delegate
                        {
                            ownGameBusy = false;
                            if (fail != null)
                            {
                                Log("Thornswood could not be moved to " + to + ": " + fail + " It is still in " + Paths.Root + ", as it was.");
                                DrawStatus();
                                DrawOwnGame();
                                if (failed != null) failed();
                                return;
                            }
                            Log(said);
                            RestartLauncher();
                        });
                    }
                    catch (Exception ex) { Swallow.Note("Shell.StartMove, the finish", ex); }
                }, delegate { say("An update is putting its files into the game folder. Thornswood moves as soon as that is done."); });
            });
            return true;
        }
    }
}
