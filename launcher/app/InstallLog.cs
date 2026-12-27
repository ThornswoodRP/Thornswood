using System;
using System.Globalization;
using System.IO;
using System.Text;

namespace Thornswood
{
    /// <summary>
    /// The install's own log, Profile\setup-log.txt, and what a stop says
    /// about it (#4746).
    ///
    /// A stop tells the person to send staff the log. Each run opened
    /// setup-log.txt to write from nothing, so a second run, which is what
    /// somebody does after a stop, wrote over the log of the run that stopped
    /// before staff had it. And the stop named setup-log.txt and launcher.log
    /// whether or not either had been written: one that stopped before the log
    /// opened (Profile could not be made, the file could not be opened) sent
    /// people to look for a file that was not there.
    ///
    /// Now the last run's log is kept beside the new one as
    /// setup-log-previous.txt, and the stop names a file only when it is there
    /// and this run wrote it.
    /// </summary>
    static class InstallLog
    {
        internal const string Name = "setup-log.txt";
        internal const string PreviousName = "setup-log-previous.txt";

        /// <summary>
        /// A new log in profile, the last run's kept: what setup-log.txt holds
        /// is moved to setup-log-previous.txt first, over an older one, so the
        /// run that stopped and the run after it are both there to send.
        /// Throws with the reason when either cannot be done, and then nothing
        /// was written over.
        /// </summary>
        internal static StreamWriter Open(string profile)
        {
            string log = Path.Combine(profile, Name);
            if (File.Exists(log)) File.Move(log, Path.Combine(profile, PreviousName), true);
            return new StreamWriter(log, false, new UTF8Encoding(false)) { AutoFlush = true };
        }

        /// <summary>
        /// One line of the log as it goes in the file: the time on this PC's
        /// clock, then what the install said, so how long each step took can
        /// be read off the lines either side of it (#4737). A blank line stays
        /// blank, and each line of a text that runs over several (an
        /// exception) has its own time.
        /// </summary>
        internal static string Stamped(DateTime at, string said)
        {
            if (string.IsNullOrEmpty(said)) return "";
            string time = at.ToString("HH:mm:ss", CultureInfo.InvariantCulture);
            string[] lines = said.Replace("\r\n", "\n").Split('\n');
            for (int i = 0; i < lines.Length; i++) lines[i] = time + "  " + lines[i];
            return string.Join(Environment.NewLine, lines);
        }

        /// <summary>
        /// The log's first line: the date, the clock its times are on, and
        /// the UTC offset, so a time in it can be matched to launcher.log's
        /// UTC ones (#4737). name is the setup's own, InstallPlace.SetupName.
        /// </summary>
        internal static string Header(string name, DateTimeOffset at)
        {
            TimeSpan off = at.Offset;
            return name + ", " + at.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) +
                   ". Times are this PC's clock, UTC" + (off < TimeSpan.Zero ? "-" : "+") +
                   off.Duration().ToString(@"hh\:mm", CultureInfo.InvariantCulture) + ".";
        }

        /// <summary>
        /// The log's second line: where the time before this window is
        /// written. Setup.exe is downloaded by the browser, and Velopack
        /// unpacks it before the window opens, so this log cannot time
        /// either (#4824); Velopack's own log times the unpack. Named only
        /// when it is there (#4746).
        /// </summary>
        internal static string Before(string velopackLog)
        {
            // File.Exists answers false, never throws, for a path it cannot read.
            return !string.IsNullOrEmpty(velopackLog) && File.Exists(velopackLog)
                ? "Setup.exe was unpacked before this window opened. The unpack and its times are in " + velopackLog + "."
                : "Setup.exe was unpacked before this window opened. Velopack's log of the unpack was not found.";
        }

        /// <summary>
        /// The log's last line: whether the install finished cleanly, and
        /// how long it took from the log opening (#4737).
        /// </summary>
        internal static string Took(bool finished, TimeSpan took)
        {
            int secs = (int)Math.Round(took.TotalSeconds);
            if (secs < 0) secs = 0;
            string length = secs < 60
                ? secs + (secs == 1 ? " second" : " seconds")
                : secs / 60 + (secs / 60 == 1 ? " minute " : " minutes ") + secs % 60 + (secs % 60 == 1 ? " second" : " seconds");
            return (finished ? "Setup finished in " : "Setup ended after ") + length + ".";
        }

        /// <summary>
        /// What a stop says about the logs, after why it stopped: log only when
        /// this run wrote it (written) and it is there, and launcherLog only
        /// when it is there. A file that was never written is never named.
        /// </summary>
        internal static string Where(string log, bool written, string launcherLog)
        {
            bool hasLog = written && log != null && File.Exists(log);
            bool hasLauncher = launcherLog != null && File.Exists(launcherLog);
            if (hasLog && hasLauncher)
                return "Open Show the log to read everything it said. The log is saved in " + log + ", and what Windows said behind it is in " + launcherLog +
                       ". Send staff a screenshot of this window, or those files, in " + Failure.StaffDiscord + ".";
            if (hasLog)
                return "Open Show the log to read everything it said. The log is saved in " + log + ". Send staff a screenshot of this window, or that file, in " + Failure.StaffDiscord + ".";
            if (hasLauncher)
                return "Open Show the log to read everything it said. It could not be saved to a file of its own, and what Windows said behind it is in " + launcherLog +
                       ". Send staff a screenshot of this window, or that file, in " + Failure.StaffDiscord + ".";
            return "Open Show the log to read everything it said. It could not be saved to a file, so send staff a screenshot of this window in " + Failure.StaffDiscord + ".";
        }
    }
}
