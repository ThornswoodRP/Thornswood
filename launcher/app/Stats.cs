using System;
using System.Globalization;
using System.IO;

namespace Thornswood
{
    /// <summary>How much this build has actually been played. Local only.</summary>
    static class Stats
    {
        public static int Sessions;
        public static double Minutes;
        // When it was last played, as a UTC instant, shown in local time
        // (#4954). Older stats files wrote local time with its offset, which
        // Load reads back to the same instant.
        public static DateTime LastPlayed = DateTime.MinValue;
        public static DateTime NewsRead = DateTime.MinValue;
        public static string LastUpdate = "";

        static string File_ { get { return Path.Combine(Paths.ProfileDir, "stats.txt"); } }

        public static void Load()
        {
            try
            {
                if (!File.Exists(File_)) return;
                foreach (string line in File.ReadAllLines(File_))
                {
                    int eq = line.IndexOf('=');
                    if (eq < 1) continue;
                    string k = line.Substring(0, eq).Trim(), v = line.Substring(eq + 1).Trim();
                    if (k == "sessions") int.TryParse(v, out Sessions);
                    else if (k == "minutes") double.TryParse(v, NumberStyles.Any, CultureInfo.InvariantCulture, out Minutes);
                    else if (k == "lastPlayed")
                    {
                        // MinValue when it is not a time, as before.
                        DateTime at;
                        DateTime.TryParse(v, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out at);
                        LastPlayed = at.Kind == DateTimeKind.Local ? at.ToUniversalTime() : at;
                    }
                    else if (k == "lastUpdate") LastUpdate = v;
                    else if (k == "newsRead")
                    {
                        DateTime.TryParse(v, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out DateTime at);
                        NewsRead = at.Kind == DateTimeKind.Local ? at.ToUniversalTime() : at;
                    }
                }
            }
            catch (Exception ex) { Swallow.Note("Stats.Load", ex); }
        }

        public static void Save()
        {
            try
            {
                Directory.CreateDirectory(Paths.ProfileDir);
                File.WriteAllText(File_,
                    "sessions=" + Sessions + Environment.NewLine +
                    "minutes=" + Minutes.ToString("F1", CultureInfo.InvariantCulture) + Environment.NewLine +
                    "lastPlayed=" + (LastPlayed == DateTime.MinValue ? "" : LastPlayed.ToString("o")) + Environment.NewLine +
                    "lastUpdate=" + LastUpdate + Environment.NewLine +
                    "newsRead=" + (NewsRead == DateTime.MinValue ? "" : NewsRead.ToString("o")) + Environment.NewLine);
            }
            catch (Exception ex) { Swallow.Note("Stats.Save", ex); }
        }

        public static void StartedPlaying()
        {
            Sessions++;
            LastPlayed = DateTime.UtcNow;
            Save();
        }

        /// <summary>
        /// Adds a session's length, measured by the caller on the monotonic
        /// clock (#4954): a span taken from two local times was an hour short,
        /// or nothing, across the night the clocks go back.
        /// </summary>
        public static void StoppedPlaying(TimeSpan ran)
        {
            double m = ran.TotalMinutes;
            if (m > 0 && m < 60 * 24) Minutes += m;
            Save();
        }

        public static string PlayedText
        {
            get
            {
                // "not yet" beside a session count that says otherwise reads as a
                // bug, so a played build never claims it has not been played.
                if (Minutes < 1) return Sessions > 0 ? "under a minute" : "not yet";
                if (Minutes < 60) return ((int)Minutes) + " min";
                double h = Minutes / 60.0;
                return h.ToString(h < 10 ? "F1" : "F0", CultureInfo.InvariantCulture) + " hours";
            }
        }

        public static string LastPlayedText
        {
            get
            {
                if (LastPlayed == DateTime.MinValue) return "never";
                TimeSpan ago = DateTime.UtcNow - LastPlayed;
                if (ago.TotalMinutes < 90) return ((int)Math.Max(1, ago.TotalMinutes)) + " min ago";
                if (ago.TotalHours < 36) return ((int)ago.TotalHours) + " hours ago";
                if (ago.TotalDays < 14) return ((int)ago.TotalDays) + " days ago";
                return LastPlayed.ToLocalTime().ToString("d MMM");
            }
        }
    }
}
