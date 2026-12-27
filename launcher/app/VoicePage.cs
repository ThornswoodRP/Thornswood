using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace Thornswood
{
    /// <summary>
    /// The two files behind the Voice page of the game's own Settings: what
    /// the game asks for, and what this launcher offers it.
    ///
    ///   voice-settings.txt   written by the game, read here
    ///                          volume=0..100
    ///                          noise=0 or 1
    ///                          microphone=the name, empty for the default
    ///                          pick=a number, new with every pick
    ///                        The last two are there once somebody picked a
    ///                        microphone in the game that session.
    ///   voice-mics.txt       written here, read by the game
    ///                          takes=microphone,volume,noise
    ///                          microphone=the one chosen, empty for the default
    ///                          then one microphone's name on each line
    ///
    /// The chosen microphone is kept in the launcher's own settings and
    /// nowhere else (#4667), and both pickers change that one value. A name is
    /// never trimmed: a device's name can start or end with a space (#6587).
    /// </summary>
    static class VoicePage
    {
        public const string SettingsFile = "voice-settings.txt";
        public const string MicsFile = "voice-mics.txt";

        /// <summary>The volume that plays voices at the level they are mixed at.</summary>
        public const int PlainVolume = 80;

        /// <summary>What the game's file asks for; null where it says nothing.</summary>
        public sealed class Asked
        {
            public int? Volume;
            public bool? Noise;
            /// <summary>The microphone picked, "" for the Windows default.</summary>
            public string Microphone;
            /// <summary>The number that goes with that pick.</summary>
            public string Pick;
        }

        public static Asked Read(string text)
        {
            var asked = new Asked();
            foreach (string raw in (text ?? "").Split('\n'))
            {
                string line = raw.EndsWith('\r') ? raw.Substring(0, raw.Length - 1) : raw;
                int eq = line.IndexOf('=');
                if (eq <= 0) continue;
                string value = line.Substring(eq + 1);
                switch (line.Substring(0, eq))
                {
                    case "volume":
                        if (int.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out int n))
                            asked.Volume = Math.Min(n, 100);
                        break;
                    case "noise":
                        if (value == "0" || value == "1") asked.Noise = value == "1";
                        break;
                    case "microphone": asked.Microphone = value; break;
                    case "pick": if (value.Length > 0) asked.Pick = value; break;
                }
            }
            return asked;
        }

        /// <summary>
        /// What voice-mics.txt says. The filter is offered only when the
        /// microphone in use can go without it: an app cannot turn off what a
        /// device's driver always does.
        /// </summary>
        public static string Offer(string chosen, bool filterCanGoOff, IEnumerable<string> names)
        {
            var text = new StringBuilder("takes=microphone,volume");
            if (filterCanGoOff) text.Append(",noise");
            text.Append("\nmicrophone=").Append(chosen ?? "").Append('\n');
            var listed = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (string name in names)
                if (!string.IsNullOrWhiteSpace(name) && listed.Add(name)) text.Append(name).Append('\n');
            return text.ToString();
        }

        /// <summary>How much louder or quieter than mixed a volume is.</summary>
        public static float Gain(int volume) { return volume / (float)PlainVolume; }
    }
}
