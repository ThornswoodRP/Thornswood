using Microsoft.Win32.SafeHandles;
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

namespace Thornswood
{
    /// <summary>
    /// Settings this build insists on, re-applied every time you press Play.
    ///
    /// Several of these mods keep their settings in memory and write their own
    /// ini back over the top when Skyrim exits. That means a fix written into
    /// one of those files does not survive the next session: the mod simply
    /// puts its own value back on the way out. Shipping the file in an update
    /// has the same problem, because the very next quit undoes it.
    ///
    /// So rather than editing those files once and hoping, the launcher writes
    /// them immediately before it starts the game, every time. The mod can
    /// write whatever it likes on the way out; the next launch puts it back.
    ///
    /// Only settings that fix a real fault belong here. Anything a person might
    /// reasonably want to change for themselves does not, or the launcher ends
    /// up arguing with them every time they play.
    /// </summary>
    static partial class Enforce
    {
        class Rule
        {
            public string File, Key, Value, Why;
            // The [Section] the key lives under, for files where the key may
            // not exist yet and has to be added rather than replaced. Null
            // means replace only, which is right for a file that always
            // carries the key.
            public string Section;
            // What goes between the key and the value when the line is
            // written. Skyrim's own ini files carry none, key=value, and a
            // rule for one of those keeps its file's style.
            public string Sep = " = ";
            // Only a file that is already there is edited; a missing one is
            // left for whatever makes it, rather than made here with one line.
            public bool Existing;
            // The Nexus id, in records/collection.json, of the mod whose ini
            // this is; 0 for a file of SkyrimPlatform's (the client build
            // ships it) or of Skyrim's own. A mod the collection drops takes
            // its rules with it (#4691).
            public int Mod;
            public Rule(string f, string k, string v, string why) { File = f; Key = k; Value = v; Why = why; }
            public Rule(string f, string section, string k, string v, string why) { File = f; Section = section; Key = k; Value = v; Why = why; }
        }

        /// <summary>
        /// How far away people and NPCs are drawn, the same for everybody:
        /// Skyrim's fLODFadeOutMultActors, written into SkyrimPrefs.ini before
        /// every Play, and held there in the game by the front plugin, whose
        /// ACTOR_FADE must say the same number (tests\test-963-perf-settings.ps1
        /// checks the two agree).
        ///
        /// Patrick, 28 September (#963): lower it for everyone, one value we
        /// set, not left to each person's settings. Skyrim's presets are Low 5,
        /// Medium 7, High 9 and Ultra 15, and his main profile was Low
        /// everywhere else and Ultra here. 10 is just past High: a market
        /// square or an inn is still drawn wall to wall, so a town reads the
        /// same, and because the distance is a radius the ground it covers is
        /// (10/15)^2, under half of Ultra's, which is where the far NPCs cost
        /// frames. SkyMP only sends actors in the squares next to you anyway
        /// (4096 units each), so Ultra's extra reach was mostly drawing nobody.
        /// </summary>
        public const string ActorFade = "10";

        static string P(string name) { return Path.Combine(Paths.Game, "Data\\SKSE\\Plugins\\" + name); }

        [LibraryImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static partial bool GetFileInformationByHandle(SafeFileHandle file, out BY_HANDLE_FILE_INFORMATION info);

        [StructLayout(LayoutKind.Sequential)]
        struct BY_HANDLE_FILE_INFORMATION
        {
            public uint Attributes, CreatedLow, CreatedHigh, AccessedLow, AccessedHigh;
            public uint WrittenLow, WrittenHigh, SerialNumber, SizeHigh, SizeLow, Links;
            public uint IndexHigh, IndexLow;
        }

        static bool Shared(SafeFileHandle handle)
        {
            if (!GetFileInformationByHandle(handle, out var info))
                throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
            if (info.Links == 0) throw new IOException("Cannot tell whether this settings file is shared.");
            return info.Links > 1;
        }

        // A deployment could have changed the name since MakeItOurs.
        // Check the handle we will actually write through before truncating it.
        static void WritePrivate(string file, List<string> lines, bool existing)
        {
            using var stream = new FileStream(file, existing ? FileMode.Open : FileMode.CreateNew,
                                              FileAccess.Write, FileShare.Read);
            if (Shared(stream.SafeFileHandle)) throw new IOException("This settings file is still shared.");
            stream.SetLength(0);
            using var writer = new StreamWriter(stream);
            foreach (string line in lines) writer.WriteLine(line);
        }

        /// <summary>
        /// Anything worth saying from the last Apply, for the caller to log.
        /// Enforce runs before the window is up on one of its two paths, so it
        /// collects rather than logs.
        /// </summary>
        public static readonly List<string> Said = new List<string>();

        /// <summary>
        /// Make this file ours alone before a line of it is rewritten.
        ///
        /// The game folder is built of hard links so the collection is not on
        /// the disk twice, and a hard link is the same file under a second
        /// name: writing a line into one writes it into Vortex's copy, and
        /// through that into every other server's deployment. That happened.
        /// Thornswood pinned Skyrim Souls' favourites menu to paused in
        /// September while it still ran from the Steam copy, the write landed
        /// in Vortex's own file, and the Q menu went on pausing the world in
        /// another server long after Thornswood stopped asking for it (Djinn, 20
        /// September). The folder copies these files now rather than linking
        /// them, so this is the belt rather than the braces, and it is cheap:
        /// one handle, and nothing to do in the normal case.
        ///
        /// A failed check or swap must reach Set or SetOrAdd. Continuing
        /// with the old name could write directly into another game (#10795).
        /// </summary>
        static void MakeItOurs(string file)
        {
            using (var handle = File.OpenHandle(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            {
                if (!Shared(handle)) return;
            }
            // One rename over the shared name, never a delete first (#2599).
            OwnGame.SwapCopyIn(file, file + ".mine");
            Said.Add("A setting this build writes was the same file as another launcher's copy of " +
                     Path.GetFileName(file) + ". It has its own copy now, so nothing outside " +
                     Paths.Game + " is written.");
        }

        static List<Rule> Rules()
        {
            var l = new List<Rule>();

            // Each rule for a mod's own ini names that mod by its Nexus id in
            // records/collection.json (Mod), so a mod the collection drops
            // cannot leave its rule behind writing a file nothing reads.
            // Skyrim Souls RE's two rules did exactly that from revision 2
            // until #4691; launcher\tests\test-4691-rules-follow-collection.ps1
            // holds every rule here to the record.

            // SKSE Menu Framework's window, where TrueHUD, Precision and the
            // other newer mods keep their settings, never opens. Patrick, 16
            // December 2026 (#9209): nobody, staff included, opens or changes
            // a mod's settings; the server sets them. OFF takes the binding
            // away on the keyboard and on a gamepad, and nothing else in this
            // build opens the window. The file is the mod's own (its archive
            // ships it with the key on F1), so it is written in under
            // [General] where it is missing.
            l.Add(new Rule(P("SKSEMenuFramework.ini"), "General", "ToggleMode", "OFF", "no key opens the mod settings window") { Mod = 120352 });
            l.Add(new Rule(P("SKSEMenuFramework.ini"), "General", "ToggleModeGamePad", "OFF", "no gamepad button opens the mod settings window") { Mod = 120352 });

            // SkyrimPlatform's own log at its normal level, and no text window
            // beside the game. Patrick, 28 September (#963). Both installs here
            // had trace (0) and the window on: 16,324 lines in six minutes,
            // every one also drawn in a console window. Info (2) keeps every
            // line the client and our plugins print (printConsole is info),
            // which is what anybody reads when something goes wrong; only the
            // engine's trace and debug chatter goes. Replace only: a file
            // without the line is at SkyrimPlatform's own default, which is
            // already info and no window, and the file itself is
            // SkyrimPlatform's to make, with its browser and plugin folder
            // lines in it.
            l.Add(new Rule(P("SkyrimPlatform.ini"), "LogLevel", "2", "the in-game client's log at its normal level, not every trace line"));
            l.Add(new Rule(P("SkyrimPlatform.ini"), "Cmd", "false", "no text window open beside the game"));

            // How far people and NPCs are drawn, one number for everybody. See
            // ActorFade. SkyrimPrefs.ini is Skyrim's own, so it is edited
            // only when it is there, and in its own key=value style.
            var fade = new Rule(Path.Combine(Paths.LiveMyGames, "SkyrimPrefs.ini"), "LOD", "fLODFadeOutMultActors", ActorFade,
                                "how far away people and NPCs are drawn, the same for everybody");
            fade.Sep = "=";
            fade.Existing = true;
            l.Add(fade);

            return l;
        }

        // Neither private override may follow a junction into another
        // profile. Only the Saves folder underneath MyGames is redirected.
        static bool PrivateProfile()
        {
            if (Paths.Collection) return false;
            var profile = new DirectoryInfo(Paths.MyGames);
            return profile.Exists && (profile.Attributes & FileAttributes.ReparsePoint) == 0;
        }

        // #9494. The Ultra preset can leave distant terrain on top of
        // Whiterun's roads after a move from the open world. Use the
        // documented 57000 distance only for the affected 60000 setting.
        // https://dyndolod.info/Messages/fBlockLevel0Distance-Set-To-60000
        static bool FixTerrainDistance()
        {
            string path = Path.Combine(Paths.MyGames, "SkyrimPrefs.ini");
            try
            {
                if (!PrivateProfile() || !File.Exists(path)) return false;
                IniFile prefs = IniFile.Read(path);
                bool terrain = false, changed = false;
                foreach (IniLine line in prefs.Lines)
                {
                    if (line.Text.TrimStart().StartsWith("["))
                        terrain = string.Equals(IniFile.SectionOf(line), "TerrainManager", StringComparison.OrdinalIgnoreCase);
                    if (!terrain || !string.Equals(IniFile.KeyOf(line), "fBlockLevel0Distance", StringComparison.OrdinalIgnoreCase))
                        continue;

                    // Keep indentation, decimal places, comments and the file's encoding.
                    string adjusted = Regex.Replace(line.Text,
                        @"^([^=]*=\s*)60000(?=(?:\.0*)?\s*(?:[;#].*)?$)", "${1}57000");
                    if (adjusted == line.Text) continue;
                    line.Text = adjusted;
                    changed = true;
                }
                if (!changed) return false;
                MakeItOurs(path);
                prefs.Write(path);
                Said.Add("Changed the distant scenery setting from 60000 to 57000 to keep Whiterun's streets clear after travel.");
                return true;
            }
            catch (Exception ex) { Swallow.Note("Enforce.FixTerrainDistance, " + path, ex); }
            return false;
        }

        /// <summary>
        /// Writes every rule. Returns how many values it had to change, so a
        /// launch that changed nothing can stay quiet.
        /// </summary>
        public static int Apply()
        {
            int changed = 0;
            Said.Clear();
            if (SkipStartupMovie()) changed++;
            foreach (Rule r in Rules())
            {
                if (r.Existing && !File.Exists(r.File)) continue;
                if (r.Section == null) { if (Set(r.File, r.Key, r.Value, r.Sep)) changed++; }
                else if (SetOrAdd(r.File, r.Section, r.Key, r.Value, r.Sep)) changed++;
            }

            if (FixTerrainDistance()) changed++;
            return changed;
        }

        // #7763. On a quick start Skyrim waits for its Bink logo behind the
        // character picker before the first mouse read. This override belongs
        // only in the redirected Thornswood profile. The scroll, animated menu
        // and loading screen are all drawn by the browser.
        static bool SkipStartupMovie()
        {
            string path = Path.Combine(Paths.MyGames, "SkyrimCustom.ini");
            try
            {
                if (!PrivateProfile()) return false;
                IniFile file = File.Exists(path) ? IniFile.Read(path) : new IniFile();
                if (!file.Put("General", "sIntroSequence", "0")) return false;
                file.Write(path);
                return true;
            }
            catch (Exception ex) { Swallow.Note("Enforce.SkipStartupMovie, " + path, ex); }
            return false;
        }

        /// <summary>
        /// Like Set, but for a key that may not be in the file yet. Replaces
        /// the first live occurrence when there is one; otherwise adds the
        /// line under [section], creating the section at the end of the file,
        /// and the file itself, when they are missing. Returns true only when
        /// something actually changed.
        /// </summary>
        internal static bool SetOrAdd(string file, string section, string key, string value, string sep)
        {
            return Change(file, section, key, value, sep);
        }

        /// <summary>
        /// Replaces the first live occurrence of a key, leaving any later one
        /// alone: these files repeat the same key under several headings and a
        /// rule owns the first of them. Commented out lines are not live.
        /// Returns true only when something actually changed.
        /// </summary>
        internal static bool Set(string file, string key, string value, string sep)
        {
            return Change(file, null, key, value, sep);
        }

        static bool Change(string file, string section, string key, string value, string sep)
        {
            try
            {
                bool existing = File.Exists(file);
                if (!existing && section == null) return false;
                if (existing) MakeItOurs(file);
                var lines = existing ? new List<string>(File.ReadAllLines(file)) : new List<string>();
                var rx = new Regex("^(\\s*)" + Regex.Escape(key) + "\\s*=\\s*(.*?)\\s*$", RegexOptions.IgnoreCase);

                for (int i = 0; i < lines.Count; i++)
                {
                    string t = lines[i].TrimStart();
                    if (t.StartsWith(";") || t.StartsWith("#")) continue;
                    Match m = rx.Match(lines[i]);
                    if (!m.Success) continue;

                    if (string.Equals(m.Groups[2].Value, value, StringComparison.OrdinalIgnoreCase)) return false;

                    lines[i] = key + sep + value;
                    WritePrivate(file, lines, true);
                    return true;
                }
                if (section == null) return false;

                // Find the section header; insert right after it, or append a
                // new section when the file has none.
                int at = -1;
                for (int i = 0; i < lines.Count; i++)
                    if (string.Equals(lines[i].Trim(), "[" + section + "]", StringComparison.OrdinalIgnoreCase)) { at = i; break; }
                if (at < 0)
                {
                    if (lines.Count > 0 && lines[lines.Count - 1].Trim().Length > 0) lines.Add("");
                    lines.Add("[" + section + "]");
                    lines.Add(key + sep + value);
                }
                else
                {
                    lines.Insert(at + 1, key + sep + value);
                }
                Directory.CreateDirectory(Path.GetDirectoryName(file));
                WritePrivate(file, lines, existing);
                return true;
            }
            catch (Exception ex) { Swallow.Note((section == null ? "Enforce.Set, " : "Enforce.SetOrAdd, ") + file, ex); }
            return false;
        }
    }
}
