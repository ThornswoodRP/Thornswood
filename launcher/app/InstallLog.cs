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
