using System;
using System.Diagnostics;
using System.IO;
using System.Threading;
using Avalonia.Threading;

namespace Thornswood
{
    /// <summary>
    /// The Discord check that stands in front of Play.
    ///
    /// Kept out of Shell.cs because it is the one thing in the launcher that
    /// can refuse to start the game, and burying that in a two thousand line
    /// file is how it ends up accidentally bypassed.
    ///
    /// It asks the site rather than deciding anything itself. The site asks
    /// Discord. So removing somebody's role, or removing them from the server,
    /// stops their next launch with nothing to remember to change anywhere.
    ///
    /// The answer is held for a few minutes so pressing Play twice is not two
    /// round trips, and not longer than that, because the whole point is that a
    /// ban lands without waiting for anybody to restart anything.
    ///
    /// A site that did not answer used to be a yes, which made the whole check
    /// optional for anybody willing to put thornswood.net in a hosts file. So
    /// the last answer the site actually gave is written down, and an
    /// unreachable site now stands on that: a yes from the last few days still
    /// opens the door, an older one or a no does not. Nothing signs that note
    /// and nothing needs to, because the lock is the game server's own allowed
    /// list; this only decides whether the launcher starts the game at all.
    /// </summary>
    public static class Door
    {
        const int HoldSeconds = 300;

        /// <summary>
        /// How long a yes from the site is worth something once the site cannot
        /// be reached. Long enough that a weekend of the site being down stops
        /// nobody playing, short enough that somebody who was removed from the
        /// Discord cannot unplug the network and carry on for a month.
        /// </summary>
        const int GraceHours = 72;

        // When the site last said yes, on the monotonic clock (a
        // Stopwatch timestamp, 0 for never). Local time jumps an hour when
        // the clocks change, and a hold timed on it could last 65 minutes
        // (#4954).
        static long clearedAt;

        /// <summary>The last answer the site gave, kept beside the Discord ticket it was given for.</summary>
        static string AnswerFile
        {
            get { return Path.Combine(Discord.Folder, "door.txt"); }
        }

        /// <summary>
        /// Writes down what the site said, so the next launch has something to
        /// go on when the site cannot be reached.
        /// </summary>
        static void Remember(bool ok)
        {
            try
            {
                Directory.CreateDirectory(Discord.Folder);
                WholeFile.WriteText(AnswerFile, (ok ? "yes" : "no") + "|" + DateTime.UtcNow.Ticks);
            }
            catch (Exception ex) { Swallow.Note("Door.Remember", ex); }
        }

        /// <summary>
        /// True only when the site said yes inside the grace period. A note
        /// that is missing, unreadable, a no, too old or dated in the future is
        /// a no: everything this cannot answer has to be a no, or the grace is
        /// not a grace, it is the way round the door.
        /// </summary>
        static bool RecentYes()
        {
            try
            {
                if (!File.Exists(AnswerFile)) return false;
                string[] bits = File.ReadAllText(AnswerFile).Trim().Split('|');
                if (bits.Length != 2 || bits[0] != "yes") return false;
                long ticks;
                if (!long.TryParse(bits[1], out ticks)) return false;
                if (ticks <= 0 || ticks > DateTime.MaxValue.Ticks) return false;
                double hours = (DateTime.UtcNow - new DateTime(ticks, DateTimeKind.Utc)).TotalHours;
                return hours >= 0 && hours < GraceHours;
            }
            catch { return false; }
        }

        public static bool RecentlyCleared
        {
            get { return clearedAt != 0 && Stopwatch.GetElapsedTime(clearedAt).TotalSeconds < HoldSeconds; }
        }

        /// <summary>
        /// The last yes the site gave, whole, for whoever needs more than the
        /// fact of it: Chars.Prepare reads the slot count off it.
        /// </summary>
        public static Standing Last;

        public static void Forget() { clearedAt = 0; }

        /// <summary>
        /// Asks, off the UI thread, then calls onAllowed back ON the UI thread
        /// if the answer is yes. If the answer is no it says why and calls
        /// nothing. onRefused runs on the UI thread either way it finishes, so
        /// a disabled button can be put back.
        /// </summary>
        public static void Check(Action<string> log,
                                 Action<Standing> shout, Action onAllowed, Action onDone)
        {
            if (RecentlyCleared)
            {
                if (onAllowed != null) onAllowed();
                if (onDone != null) onDone();
                return;
            }

            log("Asking Discord whether you are still allowed in...");

            ThreadPool.QueueUserWorkItem(delegate
            {
                Standing st;
                try { st = Discord.Join(); }
                catch (Exception ex)
                {
                    st = new Standing();
                    st.Ok = false;
                    st.Why = "offline";
                    st.Message = "Could not reach thornswood.net: " + Failure.Say("Door, checking in", ex, "thornswood.net");
                }

                Dispatcher.UIThread.Post(delegate
                {
                    try
                    {
                        if (st.Ok)
                        {
                            Remember(true);
                            clearedAt = Stopwatch.GetTimestamp();
                            Last = st;
                            if (st.Name != null && st.Name.Length > 0) log("Discord says yes. " + st.Name + ".");
                            else log("Discord says yes.");
                            // A yes can still say something: that the world is
                            // full and there will be a wait in line at the
                            // game's menu (#481).
                            if (st.Message != null && st.Message.Length > 0) log(st.Message);
                            if (onAllowed != null) onAllowed();
                            return;
                        }

                        // The site being down is not the person's fault, and a
                        // yes it gave in the last few days still stands. What no
                        // longer stands is an unreachable site on its own, since
                        // that is also exactly what blocking thornswood.net in a
                        // hosts file looks like from here.
                        //
                        // The site answering "could not ask Discord" is the same
                        // case one step further along: the site is up and Discord
                        // did not answer it, usually a rate limit in the restart
                        // wave after a release. Until 24 September the site said
                        // 'guild' for that, which put up "not in the Thornswood
                        // Discord" and wrote a remembered no over the grace. It is
                        // an outage, so it takes the outage path and never the
                        // Remember(false) one below.
                        bool noDiscord = st.Why == "could not ask Discord";
                        if (st.Why == "offline" || noDiscord)
                        {
                            if (RecentYes())
                            {
                                log(noDiscord
                                    ? "thornswood.net could not ask Discord just now, so the last answer it gave stands and you are let in."
                                    : "thornswood.net did not answer, so the last answer it gave stands and you are let in.");
                                clearedAt = Stopwatch.GetTimestamp();
                                if (onAllowed != null) onAllowed();
                                return;
                            }
                            // What actually went wrong stays in the log. The box
                            // gets the plain version.
                            if (st.Message != null && st.Message.Length > 0) log(st.Message);
                            st.Message = noDiscord
                                ? "Thornswood could not ask Discord about your account just now, so it cannot say yet whether you are in. Try again in a minute."
                                : "Could not reach thornswood.net, and it has not checked this copy in recently enough to go on that. Check your internet connection and try again.";
                        }
                        else if (st.Why == "banned" || st.Why == "role" || st.Why == "guild")
                        {
                            // A no the site actually gave is worth writing down
                            // as much as a yes: it is what the next launch falls
                            // back on when the site cannot be reached. Only
                            // those three, because a reply the launcher could
                            // not make sense of is not the site saying no, and a
                            // bad gateway on a Sunday should not follow somebody
                            // around for three days. Not being linked yet is not
                            // an answer from the site either.
                            Remember(false);
                        }

                        log(st.Message ?? "Discord said no.");
                        shout(st);
                    }
                    finally { if (onDone != null) onDone(); }
                });
            });
        }

        /// <summary>
        /// The message box, kept here so the wording lives in one place.
        /// connect links Discord and again asks the door once more; each is
        /// the button of the box it answers, or null where there is none.
        /// </summary>
        public static async void Explain(Standing st, Action connect, Action again)
        {
            string body = st.Message ?? "Discord said no.";

            if (st.Why == "link")
            {
                if (connect == null) Ask.Tell("Play checks your Discord roles.", "Connect Discord first", Ask.Icon.Info);
                else if (await Ask.YesNoAsync("Play checks your Discord roles.", "Connect Discord first", Ask.Icon.Info, yes: "Connect Discord", no: "Close")) connect();
                return;
            }

            if (st.Why == "offline" || st.Why == "could not ask Discord")
            {
                string who = st.Why == "offline" ? "thornswood.net" : "Discord";
                string what = (st.Why == "offline" ? "Check your connection." : "It could not be asked about your account.") + "\n\n" + body;
                if (again == null) Ask.Tell(what, who + " is not answering", Ask.Icon.Warning);
                else if (await Ask.YesNoAsync(what, who + " is not answering", Ask.Icon.Warning, yes: "Try again", no: "Close")) again();
                return;
            }

            if (st.Why == "banned" && st.Listed)
            {
                Ask.Tell(string.IsNullOrEmpty(st.Reason) ? "No reason was written." : "Reason: " + st.Reason, BannedUntil(st), Ask.Icon.Warning);
                return;
            }

            string open = InviteQuestion(st);
            if (open != null)
            {
                bool guild = st.Why == "guild";
                if (await Ask.YesNoAsync(
                    guild ? "This Discord account has not joined." : "Apply in the Discord: #tickets, Apply to be an alpha playtester.",
                    guild ? "Not in the Thornswood Discord" : "Not accepted into the alpha yet",
                    Ask.Icon.Info, yes: open, no: "Close"))
                {
                    try
                    {
                        var psi = new System.Diagnostics.ProcessStartInfo(st.Invite);
                        psi.UseShellExecute = true;
                        System.Diagnostics.Process.Start(psi);
                    }
                    catch (Exception ex) { Swallow.Note("Door.Explain, opening invite", ex); }
                }
                return;
            }

            // The Banned role, or no invite to offer. Neither is something the
            // launcher can help with, so it says so once and stops.
            Ask.Tell(body, st.Why == "banned" ? "Banned from Thornswood" : "Not let in", Ask.Icon.Warning);
        }

        /// <summary>"Banned until 24 December, 8:00 PM", in this PC's own time, or "Banned with no end date".</summary>
        public static string BannedUntil(Standing st)
        {
            if (st == null || st.Until <= 0) return "Banned with no end date";
            DateTime at = DateTimeOffset.FromUnixTimeMilliseconds(st.Until).LocalDateTime;
            return "Banned until " + at.ToString(at.Year == DateTime.Now.Year ? "d MMMM, h:mm tt" : "d MMMM yyyy, h:mm tt", System.Globalization.CultureInfo.InvariantCulture);
        }

        /// <summary>
        /// The box's button when it can open the Discord for them, or null
        /// when it cannot. 'guild' is somebody not in the Discord; 'role' is
        /// somebody in it who has not been accepted yet and applies there, so
        /// the box opens the invite the site sent rather than leaving them to
        /// find the Discord themselves (#999). Banned never gets one, and only
        /// a web address is ever handed to Windows to open.
        /// tests\test-door-invite.ps1 holds it.
        /// </summary>
        public static string InviteQuestion(Standing st)
        {
            if (st == null || st.Invite == null) return null;
            if (!st.Invite.StartsWith("https://", StringComparison.OrdinalIgnoreCase) &&
                !st.Invite.StartsWith("http://", StringComparison.OrdinalIgnoreCase)) return null;
            if (st.Why == "guild") return "Join the Discord";
            if (st.Why == "role") return "Open the Discord";
            return null;
        }
    }
}
