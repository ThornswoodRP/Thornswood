using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

namespace Thornswood
{
    /// <summary>
    /// The Display card's choices, written where the game reads them.
    ///
    /// SSE Display Tweaks makes the game's window, so its SSEDisplayTweaks.ini
    /// holds most of them; exclusive full screen takes its size from Skyrim's
    /// own SkyrimPrefs.ini instead. One choice often needs several lines, and
    /// some lines only count in one mode, so all of them are worked out
    /// together from the four choices and written together, before every Play
    /// (#10481). The choices themselves are kept in config.json: a refresh of
    /// the game folder can put the collection's own ini back over this one.
    ///
    /// Several lines ship commented out with a '#', so setting one has to
    /// uncomment the existing line rather than append a duplicate.
    /// </summary>
    static partial class Display
    {
        public const string Borderless = "Borderless", Fullscreen = "Fullscreen", Windowed = "Windowed";

        /// <summary>What the person picked on the Display card.</summary>
        public sealed class Choice
        {
            public string Mode = Borderless;
            /// <summary>The size they picked, or null to follow the screen.</summary>
            public ScreenMode Size;
            /// <summary>Frames a second, 0 for no limit.</summary>
            public int FrameLimit;
            public bool VSync = true;
        }

        public static string IniPath
        {
            get { return Path.Combine(Paths.Game, "Data\\SKSE\\Plugins\\SSEDisplayTweaks.ini"); }
        }

        public static bool Available { get { return File.Exists(IniPath); } }

        // ---- reading ----------------------------------------------------------

        /// <summary>A live line of [Render], or null when it is commented out or not there: then the game's own default holds.</summary>
        public static string Get(string key)
        {
            try
            {
                if (!Available) return null;
                string found = null, section = "";
                foreach (IniLine l in IniFile.Read(IniPath).Lines)
                {
                    section = SectionOf(l) ?? section;
                    if (!Same(section, "Render") || !Same(IniFile.KeyOf(l), key)) continue;
                    found = l.Text.Substring(l.Text.IndexOf('=') + 1).Trim();
                }
                return found;
            }
            catch (Exception ex) { Swallow.Note("Display.Get, reading " + IniPath, ex); }
            return null;
        }

        static bool GetBool(string key, bool fallback)
        {
            string v = Get(key);
            return v == null ? fallback : Same(v, "true") || v == "1";
        }

        static bool Same(string a, string b) { return string.Equals(a, b, StringComparison.OrdinalIgnoreCase); }

        static string SectionOf(IniLine line)
        {
            string t = line.Text.Trim();
            return t.StartsWith("[") && t.EndsWith("]") ? t.Substring(1, t.Length - 2).Trim() : null;
        }

        /// <summary>The mode the ini says now: two flags of Display Tweaks', three modes to a person.</summary>
        public static string Mode
        {
            get
            {
                if (GetBool("Fullscreen", false)) return Fullscreen;
                return GetBool("Borderless", true) ? Borderless : Windowed;
            }
        }

        /// <summary>
        /// What the ini says now, for a launcher nobody has chosen in yet: the
        /// collection's own settings, or what an older launcher wrote there.
        /// </summary>
        public static Choice InFile()
        {
            int limit;
            return new Choice {
                Mode = Mode,
                Size = ScreenMode.Parse(Get("Resolution")),
                FrameLimit = int.TryParse(Get("FramerateLimit"), out limit) && limit > 0 ? limit : 0,
                VSync = GetBool("EnableVSync", true)
            };
        }

        // ---- what the choices come to -----------------------------------------

        /// <summary>
        /// Whether a window of this size, with its frame, has room on the
        /// screen. Display Tweaks sizes the window itself, so one as big as the
        /// screen puts its title bar and its edges off it.
        /// </summary>
        public static bool FitsWindow(ScreenMode size, ScreenMode screen)
        {
            return screen == null || (size.Width < screen.Width && size.Height * 10 <= screen.Height * 9);
        }

        /// <summary>The window that follows the screen: three quarters of it each way.</summary>
        public static ScreenMode WindowFor(ScreenMode screen)
        {
            return screen == null ? null : new ScreenMode { Width = screen.Width * 3 / 4 & ~1, Height = screen.Height * 3 / 4 & ~1 };
        }

        /// <summary>The size the game gets: the pick, or the one that follows the screen. Null when neither is known.</summary>
        public static ScreenMode SizeOf(Choice c, ScreenMode screen)
        {
            if (c.Mode != Windowed) return c.Size ?? screen;
            return c.Size != null && FitsWindow(c.Size, screen) ? c.Size : WindowFor(screen);
        }

        // ---- writing ----------------------------------------------------------

        sealed class Line
        {
            public readonly string Section, Key, Value;
            public Line(string section, string key, string value) { Section = section; Key = key; Value = value; }
        }

        static string Flag(bool on) { return on ? "true" : "false"; }

        /// <summary>
        /// Every line of Display Tweaks' the choices need. Each comment says
        /// what the line does without the others (read in its 0.5.25 source).
        /// </summary>
        static List<Line> TweaksLines(Choice c, ScreenMode screen)
        {
            bool full = c.Mode == Fullscreen, borderless = c.Mode == Borderless;
            ScreenMode size = SizeOf(c, screen);
            var l = new List<Line>();
            // Always both, live. Commented out, as the collection ships them,
            // Display Tweaks takes Skyrim's bFull Screen instead, and the game
            // ran in exclusive full screen while the launcher said borderless,
            // where a hang leaves a black screen nothing comes in front of
            // (#5946).
            l.Add(new Line("Render", "Fullscreen", Flag(full)));
            l.Add(new Line("Render", "Borderless", Flag(borderless)));
            if (size != null)
            {
                // Read in Borderless and Windowed only; SkyrimPrefs.ini has
                // the size exclusive full screen uses.
                l.Add(new Line("Render", "Resolution", size.ToString()));
                // Without it a smaller picture is a small window in the corner.
                if (screen != null)
                    l.Add(new Line("Render", "BorderlessUpscale", Flag(borderless && size.ToString() != screen.ToString())));
            }
            l.Add(new Line("Render", "EnableVSync", Flag(c.VSync)));
            // VSync off does nothing outside exclusive full screen without it:
            // Windows still holds each frame for the screen.
            l.Add(new Line("Render", "EnableTearing", Flag(!c.VSync)));
            l.Add(new Line("Render", "FramerateLimit", c.FrameLimit.ToString()));
            // The fastest screen mode exclusive full screen may ask for, not a
            // frame limit: the limit used to be written here too, so 30 asked
            // for a 30 Hz screen and None left Skyrim's own 60. One more than
            // the screen says, because Windows says 59 for 59.94.
            if (screen != null && screen.Hz > 1) l.Add(new Line("Render", "MaximumRefreshRate", (screen.Hz + 1).ToString()));
            // A window opens at the top left corner of the screen otherwise.
            l.Add(new Line("Window", "AutoCenter", Flag(!full && !borderless)));
            return l;
        }

        /// <summary>
        /// Writes the choices into both files, each read and written once and
        /// only when a line of it changes.
        ///
        /// Null when they are written; otherwise why not, as a person reads it,
        /// for the caller to show (#8268): "written" and "the file was locked"
        /// must not read the same. What threw goes to launcher.log with the
        /// file, through Failure.Say. <paramref name="changed"/> is true when
        /// either file changed. A file that is not there is not a failure: a
        /// build with no Display Tweaks has nothing to tell, and the game makes
        /// SkyrimPrefs.ini on its first start.
        /// </summary>
        public static string Write(Choice c, ScreenMode screen, out bool changed)
        {
            bool prefsChanged = false;
            string why = WriteLines(IniPath, TweaksLines(c, screen), out changed);
            ScreenMode size = SizeOf(c, screen);
            if (size != null)
            {
                // The space in "iSize W" is Bethesda's, and a key written
                // without it is ignored.
                string prefs = WriteLines(Path.Combine(Paths.LiveMyGames, "SkyrimPrefs.ini"), new List<Line> {
                    new Line("Display", "iSize W", size.Width.ToString()),
                    new Line("Display", "iSize H", size.Height.ToString())
                }, out prefsChanged);
                if (prefs != null) why = why == null ? prefs : why + " " + prefs;
            }
            changed |= prefsChanged;
            return why;
        }

        static string WriteLines(string path, List<Line> lines, out bool changed)
        {
            changed = false;
            try
            {
                if (!File.Exists(path)) return null;
                IniFile file = IniFile.Read(path);
                bool edited = false;
                foreach (Line l in lines) edited |= Put(file, l);
                if (edited) file.Write(path);
                changed = edited;
                return null;
            }
            catch (Exception ex)
            {
                return Failure.Say("Display.Write, writing " + path, ex, path);
            }
        }

        /// <summary>One line into its own section: over the live one, else over the commented one, else new under the section's name.</summary>
        static bool Put(IniFile file, Line want)
        {
            var dead = new Regex("^\\s*[#;]\\s*" + Regex.Escape(want.Key) + "\\s*=", RegexOptions.IgnoreCase);
            string text = want.Key + "=" + want.Value, section = "";
            int head = -1, commented = -1;
            bool live = false, edited = false;
            for (int i = 0; i < file.Lines.Count; i++)
            {
                IniLine l = file.Lines[i];
                string name = SectionOf(l);
                if (name != null)
                {
                    section = name;
                    if (head < 0 && Same(name, want.Section)) head = i;
                    continue;
                }
                if (!Same(section, want.Section)) continue;
                if (commented < 0 && dead.IsMatch(l.Text)) commented = i;
                if (!Same(IniFile.KeyOf(l), want.Key)) continue;
                // Every live one: the game would take the last.
                live = true;
                if (l.Text.Substring(l.Text.IndexOf('=') + 1).Trim() == want.Value) continue;
                l.Text = text;
                edited = true;
            }
            if (live) return edited;
            if (commented >= 0) { file.Lines[commented].Text = text; return true; }
            if (head < 0)
            {
                head = file.Lines.Count;
                file.Insert(head, "[" + want.Section + "]");
            }
            file.Insert(head + 1, text);
            return true;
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

            /// <summary>1920x1080 as a size, or null when it is not one.</summary>
            public static ScreenMode Parse(string text)
            {
                Match m = Regex.Match(text ?? "", @"^\s*(\d{3,5})\s*x\s*(\d{3,5})\s*$", RegexOptions.IgnoreCase);
                return m.Success ? new ScreenMode { Width = int.Parse(m.Groups[1].Value), Height = int.Parse(m.Groups[2].Value) } : null;
            }
        }

        public static int LargestFirst(ScreenMode a, ScreenMode b)
        {
            return a.Width != b.Width ? b.Width - a.Width : b.Height - a.Height;
        }

        /// <summary>The sizes the primary display's driver offers, each once, in the driver's order.</summary>
        public static List<ScreenMode> Modes()
        {
            var modes = new List<ScreenMode>();
            try
            {
                for (int i = 0; i < 4096; i++)
                {
                    var dm = new DEVMODE();
                    dm.dmSize = (short)Marshal.SizeOf<DEVMODE>();
                    if (!EnumDisplaySettings(null, i, ref dm)) break;
                    if (dm.dmPelsWidth < 800 || dm.dmPelsHeight < 600 || dm.dmPelsWidth > 16384 || dm.dmPelsHeight > 16384) continue;
                    if (!modes.Exists(m => m.Width == dm.dmPelsWidth && m.Height == dm.dmPelsHeight))
                        modes.Add(new ScreenMode { Width = dm.dmPelsWidth, Height = dm.dmPelsHeight });
                }
            }
            catch (Exception ex) { Swallow.Note("Display.Modes", ex); }
            return modes;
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
