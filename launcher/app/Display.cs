using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;

namespace Thornswood
{
    /// <summary>
    /// Reads and writes the handful of SSE Display Tweaks settings worth having
    /// in a launcher. Several ship commented out with a '#', so setting one has
    /// to uncomment the existing line rather than append a duplicate the game
    /// would ignore.
    /// </summary>
    static partial class Display
    {
        public static string IniPath
        {
            get { return Path.Combine(Paths.Game, "Data\\SKSE\\Plugins\\SSEDisplayTweaks.ini"); }
        }

        public static bool Available { get { return File.Exists(IniPath); } }

        public static string Get(string key)
        {
            try
            {
                if (!Available) return null;
                var rx = new Regex("^\\s*" + Regex.Escape(key) + "\\s*=\\s*(.*?)\\s*$", RegexOptions.IgnoreCase);
                foreach (IniLine l in IniFile.Read(IniPath).Lines)
                {
                    string line = l.Text;
                    string t = line.TrimStart();
                    if (t.StartsWith("#") || t.StartsWith(";")) continue;   // commented out means "game default"
                    Match m = rx.Match(line);
                    if (m.Success) return m.Groups[1].Value;
                }
            }
            catch (Exception ex) { Swallow.Note("Display.Get, reading " + IniPath, ex); }
            return null;
        }

        public static bool GetBool(string key, bool fallback)
        {
            string v = Get(key);
            if (v == null) return fallback;
            return v.Trim().Equals("true", StringComparison.OrdinalIgnoreCase) || v.Trim() == "1";
        }

        public static int GetInt(string key, int fallback)
        {
            int n;
            string v = Get(key);
            if (v != null && int.TryParse(v.Trim(), out n)) return n;
            return fallback;
        }

        /// <summary>
        /// Writes key=value into Display Tweaks' ini. Null when the line is
        /// written; otherwise why it was not, as a person reads it, for the
        /// caller to show (#8268). A bool here read the same for "written"
        /// and "the file was locked", and every caller but one dropped it,
        /// so a setting that never reached the file looked saved. What threw
        /// goes to launcher.log whole, with the file, through Failure.Say.
        /// </summary>
        public static string Set(string key, string value)
        {
            if (!Available) return NotThere(IniPath);
            try
            {
                IniFile file = IniFile.Read(IniPath);
                List<IniLine> lines = file.Lines;
                var live = new Regex("^(\\s*)" + Regex.Escape(key) + "\\s*=", RegexOptions.IgnoreCase);
                var dead = new Regex("^(\\s*)[#;]\\s*" + Regex.Escape(key) + "\\s*=", RegexOptions.IgnoreCase);

                for (int i = 0; i < lines.Count; i++)
                {
                    if (live.IsMatch(lines[i].Text)) { lines[i].Text = key + "=" + value; file.Write(IniPath); return null; }
                }
                for (int i = 0; i < lines.Count; i++)
                {
                    if (dead.IsMatch(lines[i].Text)) { lines[i].Text = key + "=" + value; file.Write(IniPath); return null; }
                }

                // Not mentioned at all, so add it under [Render].
                int render = lines.FindIndex(l => l.Text.Trim().Equals("[Render]", StringComparison.OrdinalIgnoreCase));
                file.Insert(render >= 0 ? render + 1 : lines.Count, key + "=" + value);
                file.Write(IniPath);
                return null;
            }
            catch (Exception ex)
            {
                // Locked, read-only, gone: the line is not written. The
                // exception goes in launcher.log with the file, and the
                // caller shows the person why.
                return Failure.Say("Display.Set " + key + ", writing " + IniPath, ex, IniPath);
            }
        }

        static string NotThere(string file)
        {
            return file + " is not there. Press Fix on Diagnostics to put back what the launcher needs, then try again.";
        }

        // ---- the three display modes, expressed as the two flags the mod uses
        public static string Mode
        {
            get
            {
                if (GetBool("Fullscreen", false)) return "Fullscreen";
                if (GetBool("Borderless", true)) return "Borderless";
                return "Windowed";
            }
        }

        /// <summary>Null when both lines are written; otherwise why not, as Set says it.</summary>
        public static string SetMode(string mode)
        {
            bool full = mode == "Fullscreen", borderless = !full && mode != "Windowed";
            return Set("Fullscreen", full ? "true" : "false") ?? Set("Borderless", borderless ? "true" : "false");
        }

        /// <summary>
        /// Writes the mode the launcher shows as Display Tweaks' own two lines,
        /// before every Play.
        ///
        /// Display Tweaks takes the mode from its Fullscreen and Borderless
        /// lines only when they are written out. Commented out, as the
        /// collection ships them, it takes Skyrim's bFull Screen and
        /// bBorderless from SkyrimPrefs.ini instead, and bFull Screen is 1 on
        /// plenty of machines. Mode reads the commented lines as borderless, so
        /// the launcher's Display page and its Play line said borderless while
        /// the game ran in exclusive full screen, where a hang leaves a black
        /// screen nothing can come in front of (#5946). With the lines written,
        /// what Mode says is what Display Tweaks does.
        ///
        /// Returns the line for the log when it wrote them, or when it could
        /// not; null when they already said the mode, or there is no Display
        /// Tweaks to tell.
        /// </summary>
        public static string PinMode()
        {
            if (!Available) return null;
            string mode = Mode;
            bool full = mode == "Fullscreen", borderless = mode == "Borderless";
            if (Get("Fullscreen") != null && GetBool("Fullscreen", false) == full
                && Get("Borderless") != null && GetBool("Borderless", true) == borderless)
                return null;
            string name = mode == "Fullscreen" ? "exclusive full screen" : mode.ToLowerInvariant();
            string why = SetMode(mode);
            if (why != null)
                return "Could not write the display mode (" + name + "), so the game takes it from SkyrimPrefs.ini, which may be exclusive full screen: " + why;
            return "Wrote the display mode, " + name + ", into SSE Display Tweaks' settings, so the game runs in the mode the launcher shows and not whatever SkyrimPrefs.ini says.";
        }

        /// <summary>
        /// Skyrim's own ini decides how big a window it asks for, and Display
        /// Tweaks decides what it actually gets. Leave the two disagreeing and
        /// you get the thing that looks like a broken install: a game window
        /// that does not reach the bottom of the screen, with the desktop
        /// showing underneath.
        ///
        /// Returns what it changed it to, or null when it was already right or
        /// the screen could not be read. <paramref name="failed"/> is the line
        /// for the person when a file could not be written, else null: a
        /// write that failed is not "already right" (#8268).
        /// </summary>
        public static string MatchScreen(out string failed)
        {
            failed = null;
            ScreenMode m = Detect();
            if (m == null) return null;
            string want = m.ToString();

            bool moved = false;
            string why = null;
            if (Available && !string.Equals(Get("Resolution"), want, StringComparison.OrdinalIgnoreCase))
            {
                why = Set("Resolution", want);
                if (why == null) moved = true;
            }

            bool sized;
            string prefs = SetPrefsSize(m.Width, m.Height, out sized);
            if (sized) moved = true;
            if (prefs != null) why = why == null ? prefs : why + " " + prefs;

            if (why != null) failed = "Could not set the game to " + want + " to match your screen: " + why;
            return moved ? want : null;
        }

        static string PrefsPath { get { return Path.Combine(Paths.LiveMyGames, "SkyrimPrefs.ini"); } }

        /// <summary>
        /// iSize W and iSize H, written in place. The space in "iSize W" is
        /// Bethesda's, not a typo, and a key written without it is ignored.
        ///
        /// Null when the size is in the file; otherwise why it is not, as Set
        /// says it. <paramref name="changed"/> is true when it was written.
        /// No SkyrimPrefs.ini is not a failure: the game makes it on its first
        /// start, at the size Display Tweaks gives it.
        /// </summary>
        static string SetPrefsSize(int w, int h, out bool changed)
        {
            changed = false;
            string file = PrefsPath;
            try
            {
                if (!File.Exists(file)) return null;
                IniFile ini = IniFile.Read(file);
                List<IniLine> lines = ini.Lines;
                bool edited = false;
                var want = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                want["iSize W"] = w.ToString();
                want["iSize H"] = h.ToString();

                for (int i = 0; i < lines.Count; i++)
                {
                    string line = lines[i].Text;
                    string t = line.TrimStart();
                    if (t.StartsWith(";") || t.StartsWith("#")) continue;
                    int eq = line.IndexOf('=');
                    if (eq <= 0) continue;
                    string key = line.Substring(0, eq).Trim();
                    string val;
                    if (!want.TryGetValue(key, out val)) continue;
                    if (line.Substring(eq + 1).Trim() == val) continue;
                    lines[i].Text = key + "=" + val;
                    edited = true;
                }
                if (edited) ini.Write(file);
                changed = edited;
                return null;
            }
            catch (Exception ex)
            {
                return Failure.Say("Display.SetPrefsSize, writing " + file, ex, file);
            }
        }

        // ---- an ini file, written back as it was read ------------------------
        //
        // These files are the person's (Display Tweaks' and Skyrim's), and the
        // launcher owns only the lines it sets. File.ReadAllLines and
        // WriteAllLines rewrote every other line too: each line end became
        // this machine's, a last line with none gained one, a byte order mark
        // was dropped, and bytes that were not UTF-8 came back as U+FFFD
        // (#5692). Each line keeps its own end here, the mark is written back
        // when it was there, and the text is read byte for byte (Latin-1
        // maps every byte to one character and back), so a line the launcher
        // does not change comes back exactly as it was.

        internal sealed class IniLine
        {
            public string Text = "";
            public string End = "";
        }

        internal sealed class IniFile
        {
            static readonly byte[] Mark = { 0xEF, 0xBB, 0xBF };
            public readonly List<IniLine> Lines = new List<IniLine>();
            bool marked;

            public static IniFile Read(string path)
            {
                byte[] bytes = File.ReadAllBytes(path);
                var f = new IniFile();
                f.marked = bytes.Length >= 3 && bytes[0] == Mark[0] && bytes[1] == Mark[1] && bytes[2] == Mark[2];
                int at = f.marked ? 3 : 0;
                string text = Encoding.Latin1.GetString(bytes, at, bytes.Length - at);
                int start = 0;
                for (int i = 0; i < text.Length; i++)
                {
                    if (text[i] != '\n' && text[i] != '\r') continue;
                    int endLen = text[i] == '\r' && i + 1 < text.Length && text[i + 1] == '\n' ? 2 : 1;
                    f.Lines.Add(new IniLine { Text = text.Substring(start, i - start), End = text.Substring(i, endLen) });
                    i += endLen - 1;
                    start = i + 1;
                }
                if (start < text.Length) f.Lines.Add(new IniLine { Text = text.Substring(start) });
                return f;
            }

            /// <summary>
            /// A new line at <paramref name="index"/>, ended the way the line
            /// before it is. At the end of a file whose last line has no end,
            /// that line takes the file's own line end first, so the two do not
            /// run together.
            /// </summary>
            public void Insert(int index, string text)
            {
                string end = "\r\n";
                foreach (IniLine l in Lines) if (l.End.Length > 0) { end = l.End; break; }
                string before = index > 0 ? Lines[index - 1].End : end;
                if (before.Length == 0) Lines[index - 1].End = end;
                // The new line ends as the one before it did: with nothing when
                // that one was the file's unended last line.
                Lines.Insert(index, new IniLine { Text = text, End = before });
            }

            public void Write(string path)
            {
                var sb = new StringBuilder();
                foreach (IniLine l in Lines) sb.Append(l.Text).Append(l.End);
                byte[] body = Encoding.Latin1.GetBytes(sb.ToString());
                using (var s = new FileStream(path, FileMode.Create, FileAccess.Write))
                {
                    if (marked) s.Write(Mark, 0, Mark.Length);
                    s.Write(body, 0, body.Length);
                }
            }
        }

        // ---- what the screen is actually set to -------------------------------
        //
        // Not SystemParameters, and not Screen.Bounds. Both of those report the
        // size in device independent units, so a 3440x1440 monitor running at
        // 150% comes back as 2293x960 and the game gets told to run at a
        // resolution the screen does not have. EnumDisplaySettings asks the
        // display driver what mode it is in and answers in real pixels, whatever
        // the scaling is set to.
        //
        // The wide version, with the two names as fixed buffers, so the
        // structure is plain memory the call can be handed as it is, with no
        // marshalling code to make at run time (#4823). The answer is the same
        // mode either way.

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        unsafe struct DEVMODE
        {
            public fixed char dmDeviceName[32];
            public short dmSpecVersion, dmDriverVersion, dmSize, dmDriverExtra;
            public int dmFields;
            public short dmOrientation, dmPaperSize, dmPaperLength, dmPaperWidth,
                         dmScale, dmCopies, dmDefaultSource, dmPrintQuality;
            public short dmColor, dmDuplex, dmYResolution, dmTTOption, dmCollate;
            public fixed char dmFormName[32];
            public short dmLogPixels;
            public int dmBitsPerPel, dmPelsWidth, dmPelsHeight, dmDisplayFlags, dmDisplayFrequency;
            public int dmICMMethod, dmICMIntent, dmMediaType, dmDitherType,
                       dmReserved1, dmReserved2, dmPanningWidth, dmPanningHeight;
        }

        [LibraryImport("user32.dll", EntryPoint = "EnumDisplaySettingsW", StringMarshalling = StringMarshalling.Utf16)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static partial bool EnumDisplaySettings(string deviceName, int modeNum, ref DEVMODE devMode);

        const int ENUM_CURRENT_SETTINGS = -1;

        public class ScreenMode
        {
            public int Width, Height, Hz;
            public override string ToString() { return Width + "x" + Height; }
        }

        /// <summary>The primary display's current mode, or null if it cannot be read.</summary>
        public static ScreenMode Detect()
        {
            try
            {
                var dm = new DEVMODE();
                dm.dmSize = (short)Marshal.SizeOf<DEVMODE>();
                if (!EnumDisplaySettings(null, ENUM_CURRENT_SETTINGS, ref dm)) return null;

                // Anything outside this is a driver answering nonsense, and a
                // nonsense resolution in the ini is worse than none at all.
                if (dm.dmPelsWidth < 800 || dm.dmPelsHeight < 600) return null;
                if (dm.dmPelsWidth > 16384 || dm.dmPelsHeight > 16384) return null;

                return new ScreenMode {
                    Width = dm.dmPelsWidth,
                    Height = dm.dmPelsHeight,
                    Hz = dm.dmDisplayFrequency
                };
            }
            catch (Exception ex)
            {
                // No user32 (not Windows) or a driver that will not answer:
                // the resolution is left as it is.
                Swallow.Note("Display.Detect, asking the display driver", ex);
                return null;
            }
        }
    }
}
