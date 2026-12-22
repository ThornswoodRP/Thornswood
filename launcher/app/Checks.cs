using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace Thornswood
{
    class Check
    {
        public string Name, Detail;
        public bool Ok;
        // A row that is shown, and turns amber when it fails, but does not
        // shut Play. A new row starts this way until it has been seen to be
        // right on every tester's machine, because a row that blocks and is
        // wrong locks everybody out on the day it ships.
        public bool Advisory;
        // What the Ready card on Play says when this row is what keeps Play
        // shut: the problem in a few words ("Steam not running"), so nobody
        // has to open Diagnostics to find out what is wrong (#3203). Detail
        // is the row's own column on Diagnostics and reads next to Name;
        // this stands alone. Every row that can block sets it where it is
        // made, because that is where the specifics are known.
        public string Problem;
        public Check(string n, bool ok, string d) { Name = n; Ok = ok; Detail = d; }
        public Check(string n, bool ok, string d, bool advisory) { Name = n; Ok = ok; Detail = d; Advisory = advisory; }

        /// <summary>Whether this row, as it stands, keeps Play shut.</summary>
        public bool Blocks { get { return !Ok && !Advisory; } }
    }

    static class Checks
    {
        /// <summary>
        /// The Address Library row on the Play page.
        ///
        /// Script extender plugins look the game's addresses up in this file,
        /// and one that needs it and cannot find it does not load: EngineFixes
        /// says "failed to locate an appropriate address library" and stays
        /// out (see the working directory note in Shell.Play). Until
        /// 24 September nothing on this page asked, so a missing file read as
        /// all green while those plugins quietly stayed out of the game.
        /// Setup-Thornswood.ps1 has checked for it all along; the launcher
        /// was the one that forgot.
        ///
        /// Advisory: it turns amber and does not shut Play. It is a new row,
        /// and a new row that blocks and is wrong on somebody's machine locks
        /// them out of the game with nothing they can press.
        ///
        /// buildRight is the Game build row's answer. While the exe is the
        /// wrong build the fix is the downgrade, not Vortex: DrawStatus keeps
        /// the collection card down until the build is right, so sending
        /// somebody to Vortex from here would contradict the one card on the
        /// page that helps them.
        /// </summary>
        public static Check AddressLibraryRow(string game, bool buildRight)
        {
            string build;
            string file = AddressLibraryFile(game, out build);
            bool ok = file.Length > 0 && File.Exists(file);
            string detail = ok ? "versionlib " + build
                          : file.Length == 0 ? "cannot tell, SkyrimSE.exe gives no version"
                          : !buildRight ? "missing for " + build + ", downgrade first"
                          : "missing for " + build + ", install the collection in Vortex";
            return new Check("Address Library", ok, detail, true);
        }

        /// <summary>
        /// The Script Extender row on the Play page and Diagnostics: green
        /// when the script extender's runtime for 1.6.1170 is in the game
        /// folder, and its detail is the version that file says it is
        /// (#6448). It said "skse64 2.2.6" whatever was there, while the
        /// collection installs 2.2.8.
        /// </summary>
        public static Check ScriptExtenderRow(string game)
        {
            string dll = string.IsNullOrEmpty(game) ? "" : Path.Combine(game, "skse64_1_6_1170.dll");
            bool ok = dll.Length > 0 && File.Exists(dll);
            return new Check("Script Extender", ok, ok ? ScriptExtenderVersion(dll) : "skse64_1_6_1170.dll not found")
                   { Problem = "Script Extender missing" };
        }

        /// <summary>
        /// The script extender's version, as "skse64 2.2.8", read from the
        /// version its runtime file carries. SKSE builds that file with
        /// skse_version.rc, whose FILEVERSION is 0, then its major, minor and
        /// beta numbers, the same numbers its log's first line prints. A file
        /// with no version in it says so rather than naming one.
        /// </summary>
        public static string ScriptExtenderVersion(string dll)
        {
            try
            {
                FileVersionInfo v = FileVersionInfo.GetVersionInfo(dll);
                if (v.FileMajorPart == 0 && (v.FileMinorPart | v.FileBuildPart | v.FilePrivatePart) != 0)
                    return "skse64 " + v.FileMinorPart + "." + v.FileBuildPart + "." + v.FilePrivatePart;
            }
            catch (Exception ex) { Swallow.Note("Checks.ScriptExtenderVersion", ex); }
            return "installed, version not readable";
        }

        /// <summary>
        /// The Address Library file the game in this folder will open, as a
        /// full path, with the build it is for ("1.6.1170") in build. Both
        /// are "" when SkyrimSE.exe is missing or carries no version.
        ///
        /// Named from the exe's own version rather than from a second copy
        /// of the pin, because the plugins name it the same way when the game
        /// starts: the build that actually runs decides which file they open.
        /// Measured on 24 September: C:\Thornswood\Game\SkyrimSE.exe reads
        /// 1.6.1170.0, and versionlib-1-6-1170-0.bin is the file beside it
        /// that Setup-Thornswood.ps1 tests for. So this follows the pin
        /// wherever it moves without anybody editing it.
        /// </summary>
        public static string AddressLibraryFile(string game, out string build)
        {
            build = "";
            try
            {
                string exe = Path.Combine(game, "SkyrimSE.exe");
                if (!File.Exists(exe)) return "";
                FileVersionInfo v = FileVersionInfo.GetVersionInfo(exe);
                string name = AddressLibraryName(v.FileMajorPart, v.FileMinorPart, v.FileBuildPart, v.FilePrivatePart);
                if (name.Length == 0) return "";
                build = v.FileMajorPart + "." + v.FileMinorPart + "." + v.FileBuildPart;
                return Path.Combine(game, "Data\\SKSE\\Plugins\\" + name);
            }
            catch { build = ""; return ""; }
        }

        /// <summary>
        /// Address Library's file name for one build of the game. The mod
        /// ships one file per build, side by side: version-1-5-97-0.bin for
        /// the 1.5 builds and versionlib-1-6-1170-0.bin for 1.6 and after.
        /// </summary>
        public static string AddressLibraryName(int major, int minor, int build, int rev)
        {
            if (major <= 0) return "";
            string stem = (major == 1 && minor < 6) ? "version-" : "versionlib-";
            return stem + major + "-" + minor + "-" + build + "-" + rev + ".bin";
        }

        /// <summary>
        /// Which revision of the collection this machine has installed, or 0.
        ///
        /// This replaces asking whether one named file exists, which is what
        /// decided "your collection is behind" until 22 September. That test
        /// was wrong in both directions. It named one mod's file, which a
        /// script put into a build BY HAND and which the collection did not
        /// carry then, so anybody who installed the collection correctly and
        /// never ran that script read as behind, and
        /// anybody genuinely two revisions behind read as fine as long as the
        /// file was there.
        ///
        /// WHERE THE NUMBER COMES FROM, and why this was rewritten on
        /// 27 September. The first version read the revision out of the name
        /// Vortex gave the mod folder, here the old ombo2a collection's
        /// revision 2:
        ///
        ///     %APPDATA%\Vortex\skyrimse\mods\collection_ombo2a_2_2026-09-15T21-08-00Z
        ///                                               slug  ^ revision
        ///
        /// Current Vortex does not name the folder that way any more. It names
        /// it for the mod id it made up, with no slug and no number in it:
        ///
        ///     %APPDATA%\Vortex\skyrimse\mods\vortex_collection_ZRT7NjhN_
        ///
        /// So the folder name stopped being able to answer, Have went to 0 on
        /// every up to date machine, and Deploy-Gamemode's revision gate
        /// refused every deploy unless -IgnoreRevision.
        ///
        /// The honest source is Vortex's own state.v2, where it records the
        /// slug and the revision NUMBER against the collection's mod. That is
        /// independent of the folder name, so it answers for both eras. Use
        /// the old folder name only when there is no database. The same rule as
        /// Get-CollectionRevision in scripts\mods\LoadOrder.ps1.
        /// </summary>
        public static int CollectionRevision(Config cfg)
        {
            CollectionStateLocked = false;
            try
            {
                // Once the modlist installs into Mod Organizer 2 the revision
                // is the one its last whole install put in (#6244), and
                // Vortex's state is not read again.
                // Its modlist names the revision in the records' numbering,
                // main's; on the Dev collection (#7193) the revision this is
                // held to is Dev's own, so it is given in Dev's numbering.
                if (OwnGame.FromMods)
                {
                    int mods = OwnGame.ModsRevision();
                    int offset = Updater.ServerRecordRevision > 0 && Updater.ServerCollectionRevision > 0 ? Updater.ServerRecordRevision - Updater.ServerCollectionRevision : 0;
                    return mods > 0 ? mods - offset : mods;
                }
                string slug = CollectionSlug(cfg);
                if (slug.Length == 0) return 0;
                // Only a missing CURRENT makes this a legacy install. An
                // unreadable database must leave the revision unconfirmed.
                try { File.GetAttributes(Path.Combine(VortexStateDir(), "CURRENT")); }
                catch (IOException ex) when (ex is FileNotFoundException || ex is DirectoryNotFoundException)
                {
                    return CollectionRevisionFromFolder(slug); // No database pointer, so the legacy folder is the source.
                }
                return CollectionRevisionFromState(slug);
            }
            catch (Exception ex) { CollectionReadFailed("Checks.CollectionRevision", ex); return 0; }
        }

        // The last reason a collection read gave 0 for, so the status that
        // redraws every two seconds (Shell.cs) writes it once and not each
        // time: "not confirmed" on the card with no line saying why was #4690.
        static string lastCollectionWhy;
        static readonly object collectionWhyGate = new object();

        /// <summary>
        /// True when Vortex was open and holding its database, so the revision
        /// CollectionRevision read is the one Vortex had when it opened, not
        /// any change made in Vortex since (VortexProfileState.CurrentValues
        /// says why that is all another program can read). A revision read
        /// this way confirms a collection that matches the server's, and
        /// never calls one behind or ahead (RevisionProblem).
        /// </summary>
        public static bool CollectionStateLocked { get; private set; }

        /// <summary>Optional Vortex state.v2 directory override used by isolated tests.</summary>
        public static string VortexStateDirForTest = null;

        /// <summary>True when Vortex is running on this machine.</summary>
        public static bool VortexRunning()
        {
            try { return Process.GetProcessesByName("Vortex").Length > 0; }
            catch (Exception ex) { Swallow.Note("Checks.VortexRunning", ex); return false; }
        }

        static void CollectionReadFailed(string where, Exception ex)
        {
            // Failure.Plain: the reason as Why says it, without noting it, so
            // the same failure on every redraw is compared, not written (#4350).
            string why = where + ": " + Failure.Plain(ex, null);
            lock (collectionWhyGate)
            {
                if (why == lastCollectionWhy) return;
                lastCollectionWhy = why;
            }
            Swallow.Note(where + ", so the installed collection revision reads as 0", ex);
        }

        /// <summary>
        /// Installed revision from current compressed LevelDB metadata, or 0.
        /// collectionSlug and revisionNumber are tied to one installed mod id.
        /// The shared reader honors CURRENT, sequences, tombstones and CRCs.
        /// Locally authored vortex_collection_* mods use their newestFileId
        /// link to a matching cached slug, never an unrelated cached revision.
        /// The publisher uses this same read-only helper.
        /// </summary>
        public static int CollectionRevisionFromState(string slug)
        {
            try {
                if (string.IsNullOrEmpty(slug)) { CollectionStateLocked = false; return 0; }
                string dir = VortexStateDir();
                bool open;
                int revision = VortexProfileState.CollectionRevision(dir, slug, out open);
                CollectionStateLocked = open;
                return revision;
            }
            catch (Exception ex)
            {
                CollectionStateLocked = false;
                CollectionReadFailed("Checks.CollectionRevisionFromState, Vortex's state.v2", ex);
                return 0;
            }
        }
        /// <summary>
        /// The legacy fallback: the revision out of the old folder name, or 0.
        /// Kept for a machine that still has collection_&lt;slug&gt;_&lt;rev&gt;_&lt;when&gt;
        /// folders and no database. Current Vortex does not write these
        /// any more; see CollectionRevision above.
        /// </summary>
        public static int CollectionRevisionFromFolder(string slug)
        {
            try
            {
                if (string.IsNullOrEmpty(slug)) return 0;
                string dir = Path.Combine(Path.GetDirectoryName(VortexStateDir()), "skyrimse", "mods");
                if (!Directory.Exists(dir)) return 0;

                int best = 0;
                foreach (string d in Directory.GetDirectories(dir, "collection_" + slug + "_*"))
                {
                    string name = Path.GetFileName(d);
                    // collection_<slug>_<rev>_<when>
                    string rest = name.Substring(("collection_" + slug + "_").Length);
                    int cut = rest.IndexOf('_');
                    if (cut <= 0) continue;
                    int n = 0;
                    if (!int.TryParse(rest.Substring(0, cut), out n)) continue;
                    if (n > best) best = n;
                }
                return best;
            }
            catch (Exception ex) { CollectionReadFailed("Checks.CollectionRevisionFromFolder, Vortex's mods folder", ex); return 0; }
        }

        /// <summary>
        /// The collection's slug out of its address, "7essxf" from
        /// .../collections/7essxf. Read from the config so a machine pointed at
        /// a different collection still answers about its own.
        ///
        /// A dev install whose config names the collection the launcher ships
        /// with is on the Dev collection the signed record names instead
        /// (Updater.ServerCollectionSlug, #7193), so every revision it is held
        /// to, and every page and link it opens, is Dev's own.
        /// </summary>
        public static string CollectionSlug(Config cfg)
        {
            try
            {
                string s = SlugIn(cfg == null ? "" : cfg.CollectionUrl);
                string dev = Updater.ServerCollectionSlug ?? "";
                if (dev.Length > 0 && IsSlug(dev) && string.Equals(s, SlugIn(Config.Collection), StringComparison.OrdinalIgnoreCase)) return dev;
                return s;
            }
            catch { return ""; }
        }

        /// <summary>The slug in a collection's address, or "".</summary>
        static string SlugIn(string url)
        {
            url = url ?? "";
            int at = url.LastIndexOf("/collections/", StringComparison.OrdinalIgnoreCase);
            if (at < 0) return "";
            string s = url.Substring(at + "/collections/".Length).Trim();
            int q = s.IndexOfAny(new char[] { '/', '?', '#' });
            if (q >= 0) s = s.Substring(0, q);
            return IsSlug(s) ? s : "";
        }

        /// <summary>Whether this is a collection's slug: letters and digits, at least one.</summary>
        public static bool IsSlug(string s)
        {
            if (string.IsNullOrEmpty(s)) return false;
            foreach (char c in s) { if (!char.IsLetterOrDigit(c)) return false; }
            return true;
        }

        /// <summary>
        /// The address every collection button opens (#4115): the page of the
        /// revision the server was built against, .../collections/7essxf/revisions/2.
        ///
        /// The buttons used to open the collection's own page, which names no
        /// revision, so Nexus showed its newest and Vortex installed that. On
        /// 30 October Nexus was on revision 5 and both feeds on 2, so following
        /// the "your mods need updating" card, or installing fresh, took a copy
        /// straight past the server and Play shut again on the ahead card.
        /// Nexus keeps every published revision on a page of its own, and
        /// Vortex installs the one on the page it is opened from.
        ///
        /// No revision known (0, the release record not read yet) or an address that is
        /// not a collection's: the address as it is, the only page there is.
        /// </summary>
        public static string CollectionRevisionUrl(Config cfg, int revision)
        {
            string url = cfg == null ? "" : (cfg.CollectionUrl ?? "");
            try
            {
                string slug = CollectionSlug(cfg);
                if (revision <= 0 || slug.Length == 0) return url;
                int at = url.LastIndexOf("/collections/", StringComparison.OrdinalIgnoreCase);
                return url.Substring(0, at + "/collections/".Length) + slug + "/revisions/" + revision;
            }
            catch { return url; }
        }

        /// <summary>
        /// Nexus's own link to one revision of the collection, the one its
        /// site's "Add to Vortex" button hands Windows (#5200):
        /// nxm://skyrimspecialedition/collections/7essxf/revisions/6. Vortex
        /// reads it (NXMUrl in Vortex's source, the pattern
        /// /collections/(\w+)/revisions/(\d+|latest)) and opens that revision
        /// to install or update to, with no page in between.
        ///
        /// The game is the path part before /collections/ in the configured
        /// address, which both of Nexus's address shapes have
        /// (.../games/skyrimspecialedition/collections/7essxf and
        /// next.nexusmods.com/skyrimspecialedition/collections/7essxf).
        ///
        /// Empty when no revision is known or the address is not a
        /// collection's: there is no revision to name, and the page
        /// (CollectionRevisionUrl) is what opens instead.
        /// </summary>
        public static string CollectionNxmUrl(Config cfg, int revision)
        {
            try
            {
                string slug = CollectionSlug(cfg);
                if (revision <= 0 || slug.Length == 0) return "";
                string url = cfg.CollectionUrl;
                int at = url.LastIndexOf("/collections/", StringComparison.OrdinalIgnoreCase);
                string before = url.Substring(0, at).TrimEnd('/');
                string game = before.Substring(before.LastIndexOf('/') + 1).ToLowerInvariant();
                if (game.Length == 0) return "";
                foreach (char c in game) { if (!char.IsLetterOrDigit(c)) return ""; }
                return "nxm://" + game + "/collections/" + slug + "/revisions/" + revision;
            }
            catch { return ""; }
        }

        /// <summary>
        /// Whether the command Windows runs for an nxm link starts Vortex
        /// (#5200). Vortex writes it when it is set to handle Nexus links,
        /// as "C:\...\Vortex.exe" -d "%1". Another manager can hold nxm links
        /// instead (Mod Organizer 2 does), and none but Vortex installs a
        /// collection, so the launcher only hands the link over when Vortex
        /// is the one that answers it.
        /// </summary>
        public static bool NxmStartsVortex(string command)
        {
            return VortexExe(command).Length > 0;
        }

        /// <summary>
        /// The program an nxm command starts when it is Vortex.exe, the path
        /// out of "C:\...\Vortex.exe" -d "%1", or empty when it is another
        /// program or nothing. The collection buttons start Vortex itself
        /// with it when a revision is already installed (#5546), since Vortex
        /// keeps one window and a second start brings that one forward.
        /// </summary>
        public static string VortexExe(string command)
        {
            try
            {
                string c = (command ?? "").Trim();
                if (c.Length == 0) return "";
                string exe;
                if (c[0] == '"')
                {
                    int end = c.IndexOf('"', 1);
                    if (end < 0) return "";
                    exe = c.Substring(1, end - 1);
                }
                else
                {
                    int end = c.IndexOf(' ');
                    exe = end < 0 ? c : c.Substring(0, end);
                }
                string name = exe.Substring(exe.LastIndexOfAny(new char[] { '\\', '/' }) + 1);
                return string.Equals(name, "Vortex.exe", StringComparison.OrdinalIgnoreCase) ? exe : "";
            }
            catch { return ""; }
        }

        /// <summary>
        /// Whether Vortex is signed in to Nexus Mods, read from its state.v2
        /// (VortexProfileState.Nexus, #8936): Unknown when there is no state
        /// to read or it did not read. open and version as there.
        /// </summary>
        public static VortexProfileState.NexusSignIn VortexNexusSignIn(out bool open, out string version)
        {
            open = false; version = "";
            try { return VortexProfileState.Nexus(VortexStateDir(), out open, out version); }
            // What the reader throws: a file it could not open or read, or
            // bytes that are not the LevelDB it expects.
            catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException || ex is InvalidDataException)
            {
                Swallow.Note("Checks.VortexNexusSignIn, Vortex's state.v2", ex);
                open = false; version = "";
                return VortexProfileState.NexusSignIn.Unknown;
            }
        }

        /// <summary>
        /// The command Windows runs for an nxm link, from the classes the
        /// signed-in account sees (HKEY_CLASSES_ROOT, which is the account's
        /// own over the machine's). Empty when nothing handles them.
        /// </summary>
        public static string NxmCommand()
        {
            try
            {
                using (var k = Microsoft.Win32.Registry.ClassesRoot.OpenSubKey(@"nxm\shell\open\command"))
                {
                    return k == null ? "" : (k.GetValue("") as string ?? "");
                }
            }
            catch (Exception ex) { Swallow.Note("Checks.NxmCommand", ex); return ""; }
        }

        /// <summary>
        /// At or below this many enabled plugins the collection counts as not
        /// installed. Two things on screen ask it: the Mods row on the checks
        /// list and the "not installed yet" card above Play, which is
        /// Shell.CollectionProblem answering "none". Until 24 September each
        /// had its own 40 written into it, so moving one and not the other
        /// would have put a green Mods row under a card saying the mods are
        /// not installed.
        ///
        /// Nothing recorded says where 40 came from; it has been the number
        /// since the first launcher. It sits well under the 94 plugins the
        /// shipped reference list enables, counted on 24 September, so a full
        /// install clears it easily and an empty list does not come near it.
        /// </summary>
        public const int MostPluginsWithoutCollection = 40;

        static string VortexStateDir()
        {
            if (!string.IsNullOrEmpty(VortexStateDirForTest)) return VortexStateDirForTest;
            return Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                "Vortex", "state.v2");
        }

        /// <summary>
        /// Vortex profile folder named <paramref name="name"/> (default
        /// Thornswood), whether or not Vortex has written its plugins.txt yet,
        /// or null when Vortex has no such profile (VortexProfileState.Profile,
        /// both shapes of Vortex's state). Throws when Vortex's state cannot be
        /// read, which is not the same answer: on 15 November a tester's log
        /// said "Vortex profile Thornswood was not found" while this had
        /// swallowed "MANIFEST-000565 is being used by another process" from a
        /// Vortex that was deploying (#6229). Two profiles with the name throw
        /// DuplicateProfileException, and a profile with no plugins.txt is the
        /// caller's to say, so none of the three reads as no profile (#4613).
        /// </summary>
        public static string VortexProfileDir(string name)
        {
            if (string.IsNullOrEmpty(name)) name = "Thornswood";
            string profilesRoot = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                "Vortex\\skyrimse\\profiles");
            if (!Directory.Exists(profilesRoot)) return null;
            return VortexProfileState.Profile(VortexStateDir(), profilesRoot, name);
        }

        public static int EnabledPlugins()
        {
            try
            {
                string p = Path.Combine(Paths.Live, "plugins.txt");
                if (!File.Exists(p)) return 0;
                int n = 0;
                foreach (string line in File.ReadAllLines(p))
                    if (line.StartsWith("*")) n++;
                return n;
            }
            catch { return 0; }
        }

        /// <summary>
        /// Another server's client, sitting in the Steam game's SKSE folder.
        ///
        /// These are not plugins and not mods, so nothing about the plugin list
        /// notices them. Every check on the Play page can be green while Daedric
        /// Online's client draws the main menu and asks somebody to log in to a
        /// server that is not this one, and Skyrim then will not close, so the
        /// launcher cannot update either.
        ///
        /// Vortex does not take them out. It only tracks what it deployed, and
        /// these were dropped in by somebody else's installer, so Purge Mods
        /// leaves them exactly where they are.
        /// </summary>
        ///
        /// NirnLabUIPlugin.dll WAS on this list and must never go back on it.
        /// Listing it here meant every press of Fix deleted the plugin that
        /// drew the whole in game interface on a machine whose
        /// Data\SKSE\Plugins\SkyrimPlatform.ini said BackendName = nirnlab, so
        /// the overlay never booted and nothing put anybody into the creation
        /// hall.
        ///
        /// Which browser backend runs is not decided here, and this note does
        /// not say which one it is. It used to say this build ran on nirnlab;
        /// on 24 Sep the ini on Patrick's machine read BackendName = tilted and
        /// his thornswood-front.log from 23 Sep said "browser backend: tilted".
        /// Chars.WriteBrowserBackend chooses on every Play from what is in the
        /// game folder, and thornswood-front.js asks SkyrimPlatform at startup
        /// and writes the answer to Data\Platform\thornswood-front.log. Those
        /// two are the record. Keeping NirnLab out of Thornswood's own folder
        /// is OwnGame.Foreign's job: it leaves out Data\NirnLabUIPlatform and
        /// NirnLabUIPlugin.dll when the folder is built, the same rule as
        /// Test-ShipOtherServer in scripts\release\Ship-Rules.ps1.
        // Empty since 20 September. It held the file names of another
        // server's client probe, and Thornswood no longer looks for other
        // servers' files at all: its own folder is built from what belongs,
        // and anything else is simply left out. The array stays because Fix
        // walks it; an empty walk is nothing.
        public static readonly string[] ForeignNames = {
        };

        /// <summary>
        /// The rest of another server's client, as exact paths under the game
        /// folder. The two swf files are the other server's main menu, which
        /// is what shows their logo and their sign in box in place of
        /// Skyrim's.
        ///
        /// Data\\NirnLabUIPlatform is deliberately NOT here. See the note on
        /// ForeignNames above: keeping it out of Thornswood's own folder is
        /// OwnGame.Foreign's job when the folder is built, not Fix's.
        ///
        /// Exact paths only. Never a pattern, and never the bare word daedric,
        /// which is a vanilla Skyrim material that names thousands of ordinary
        /// armour, weapon and texture files.
        /// </summary>
        //
        // Data\Interface\startmenu.swf and loadwaitspinner.swf are NOT here any
        // more. From 2026-09-16 Thornswood ships its own copies of both, a main
        // menu with no Bethesda logo and no button list so the backdrop stands
        // alone, and an empty spinner. The pack overwrites another server's copy
        // on the way in, so nothing has to be moved aside, and listing them here
        // would make Fix quarantine our own files on every scan.
        public static readonly string[] ForeignPaths = {
            "Data\\Video\\Interface\\startmenu.swf",
            "Data\\Video\\Interface\\loadwaitspinner.swf",
        };

        /// <summary>What is left behind after something is moved aside, so the
        /// checks do not keep reporting a file that is already disabled.</summary>
        public const string OffSuffix = ".thornswood-off";

        public static string[] ForeignClients()
        {
            var found = new List<string>();
            try
            {
                string dir = Path.Combine(Paths.Game, "Data\\SKSE\\Plugins");
                foreach (string n in ForeignNames)
                {
                    string f = Path.Combine(dir, n);
                    if (File.Exists(f)) found.Add(f);
                }
                foreach (string rel in ForeignPaths)
                {
                    string f = Path.Combine(Paths.Game, rel);
                    if (File.Exists(f) || Directory.Exists(f)) found.Add(f);
                }
            }
            catch (Exception ex) { Swallow.Note("Checks.ForeignClients", ex); }
            return found.ToArray();
        }

        // The ESL flag in a plugin's header. The launcher only reads it: which
        // plugins are light is the collection's to install (#2979), and a copy
        // whose flag is not the server's is Vortex's to put right (#3022).
        const uint LightFlag = 0x200;

        /// <summary>The ESL flag in the TES4 header, or null when the file is
        /// not there, is not a plugin or cannot be read.</summary>
        static bool? HeaderLight(string path)
        {
            try
            {
                using (var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                {
                    var b = new byte[12];
                    if (fs.Read(b, 0, 12) < 12) return null;
                    if (b[0] != (byte)'T' || b[1] != (byte)'E' || b[2] != (byte)'S' || b[3] != (byte)'4') return null;
                    uint flags = BitConverter.ToUInt32(b, 8);
                    return (flags & LightFlag) != 0;
                }
            }
            catch { return null; }
        }

        /// <summary>True when the TES4 header carries the ESL flag. A file that
        /// cannot be read answers true, so nothing is reported for it.</summary>
        static bool IsLight(string path)
        {
            return HeaderLight(path) ?? true;
        }

        /// <summary>The ESL flag of a plugin in Data, or null when it cannot be
        /// read, so a file open elsewhere is never reported either way.</summary>
        public static bool? FlaggedLight(string name)
        {
            return HeaderLight(Path.Combine(Paths.Game, "Data", name));
        }

        /// <summary>
        /// Moves another server's files aside. It never deletes anything.
        ///
        /// Somebody who plays Thornswood may also play another server or
        /// another server, and their install is theirs. Two steps, because the
        /// game can sit on a different drive from the launcher:
        ///
        ///   1. Rename in place with .thornswood-off. Always on the same
        ///      volume, so it always works, and a renamed dll is not loaded by
        ///      the script extender and a renamed swf is not read by Skyrim.
        ///   2. Move the renamed item into Profile\Isolated, best effort. If
        ///      that fails it stays renamed where it is, still disabled.
        ///
        /// Either way restore.txt in the Isolated folder records where each
        /// item came from and where it went, so it can be put back by hand.
        ///
        /// Named files and exact paths only, nothing matched by pattern.
        /// </summary>
        public static int IsolateForeign(Action<string> say)
        {
            int n = 0;
            string stamp = DateTime.Now.ToString("yyyyMMdd-HHmm");
            string bin = Path.Combine(Paths.Isolated, stamp);

            foreach (string f in ForeignClients())
            {
                string name = Path.GetFileName(f);
                try
                {
                    string landed = MoveAside(f, bin, stamp);
                    n++;
                    if (say != null)
                        say(name + " belongs to another server. Moved aside to " + landed +
                            ". Nothing was deleted, and it can be put back.");
                }
                catch (Exception ex)
                {
                    if (say != null)
                        say("Could not move " + name + " aside: " + Failure.Why("Checks.IsolateForeign, " + name, ex, name) + "." +
                            "  Close Skyrim and try again.");
                }
            }
            return n;
        }

        /// <summary>
        /// The two steps IsolateForeign describes, for one file or folder.
        /// Returns where it ended up; throws when even the rename fails.
        /// </summary>
        static string MoveAside(string f, string bin, string stamp)
        {
            bool isDir = Directory.Exists(f);
            string off = f + OffSuffix;
            if (File.Exists(off) || Directory.Exists(off)) off = off + "-" + stamp;

            if (isDir)
            {
                Directory.Move(f, off);
            }
            else
            {
                try { File.SetAttributes(f, FileAttributes.Normal); } catch (Exception ex) { Swallow.Note("Checks.MoveAside, attributes", ex); }
                File.Move(f, off);
            }

            string landed = off;
            try
            {
                Directory.CreateDirectory(bin);
                string dest = Path.Combine(bin, Path.GetFileName(off));
                if (isDir) Directory.Move(off, dest); else File.Move(off, dest);
                landed = dest;
            }
            catch (Exception ex) { Swallow.Note("Checks.MoveAside", ex); }

            NoteIsolated(bin, f, landed);
            return landed;
        }

        static void NoteIsolated(string bin, string from, string to)
        {
            try
            {
                Directory.CreateDirectory(bin);
                File.AppendAllText(Path.Combine(bin, "restore.txt"),
                    DateTime.Now.ToString("s") + "  was: " + from + Environment.NewLine +
                    "                     now: " + to + Environment.NewLine);
            }
            catch (Exception ex) { Swallow.Note("Checks.NoteIsolated", ex); }
        }

        /// <summary>
        /// Creation Club plugins the game will load without being asked, and
        /// that <paramref name="wanted"/>, the reference list, does not name.
        ///
        /// Skyrim.ccc in the game's root lists the Creation Club's plugins, and
        /// the game loads every one of them it finds in Data straight after the
        /// five masters, whatever plugins.txt says. So they are in no plugin
        /// list and every other row of the scan passes them.
        ///
        /// Measured on 19 Sep. Another server's launcher put the free ones back
        /// into Data, Thornswood's folder took them in, and the game loaded two
        /// full masters the server does not have. Every plugin after
        /// Dragonborn.esm was two places off, the game showed LOAD ORDER ERROR,
        /// and this scan said everything checks out.
        /// </summary>
        public static List<string> StrayCreations(ICollection<string> wanted)
        {
            return StrayCreations(wanted, null);
        }

        /// <summary>
        /// StrayCreations, against a server that loads light plugins and
        /// publishes their order (<paramref name="serverLight"/>, #1715). Then
        /// a light one counts too: the game loads it straight after the five
        /// masters, so it takes light index 0 or 1 and every light plugin after
        /// it is one light index off the server's, which moves every stored
        /// light form id. One the server's light order names (_ResourcePack.esl,
        /// its light index 0) is not stray. Null or empty is a server that
        /// counts no light plugin, and the answer is the old one.
        /// </summary>
        public static List<string> StrayCreations(ICollection<string> wanted, ICollection<string> serverLight)
        {
            var l = new List<string>();
            if (wanted == null || wanted.Count == 0) return l;
            bool lightCounts = serverLight != null && serverLight.Count > 0;
            var theirs = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (lightCounts) foreach (string s in serverLight) if (s != null) theirs.Add(s.Trim());
            try
            {
                string ccc = Path.Combine(Paths.Game, "Skyrim.ccc");
                if (!File.Exists(ccc)) return l;
                string data = Path.Combine(Paths.Game, "Data");
                // Only a plugin that takes a place in the load order counts.
                // A light one loaded this way is no different to the server
                // from the forty odd light plugins in the list itself: the
                // server's list never holds a light plugin, so none of them
                // is "content the server has", and none of those draws a
                // card. Until 20 September _ResourcePack.esl drew one on
                // every machine: Bethesda's own update 1.6.1130 put it and
                // its archive in every Data folder and Skyrim.ccc names it,
                // it is light, and it holds no placed content (statics,
                // textures and four quests, "additional resources for
                // Creations"). A card about a file nobody installed, that
                // changes nothing anyone can touch, was an alarm with no fire.
                foreach (string raw in File.ReadAllLines(ccc))
                {
                    string n = raw.Trim();
                    if (n.Length == 0 || n.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0) continue;
                    // A paid one is stray even when a list names it: only the
                    // four free ones are allowed (LoadOrder.FreeCreation).
                    bool paid = LoadOrder.IsCreation(n) && !LoadOrder.IsFreeCreation(n);
                    if ((wanted.Contains(n) && !paid) || l.Contains(n)) continue;
                    if (!File.Exists(Path.Combine(data, n))) continue;
                    if (TakesNoPlace(n) && (!lightCounts || theirs.Contains(n))) continue;
                    l.Add(n);
                }
            }
            catch (Exception ex) { Swallow.Note("Checks.StrayCreations", ex); }
            return l;
        }

        /// <summary>True when a plugin in Data takes no place in the load
        /// order: an .esl, or the ESL flag in its header.</summary>
        public static bool TakesNoPlace(string name)
        {
            if (name.EndsWith(".esl", StringComparison.OrdinalIgnoreCase)) return true;
            return IsLight(Path.Combine(Paths.Game, "Data\\" + name));
        }

        /// <summary>
        /// Moves each of StrayCreations aside, the same two steps as
        /// IsolateForeign, never deleting anything. Steam put these there and
        /// another server may want them, so each one goes into the Isolated
        /// folder with a line in restore.txt saying where it came from.
        /// </summary>
        public static int IsolateCreations(ICollection<string> wanted, Action<string> say)
        {
            return IsolateCreations(wanted, null, say);
        }

        /// <summary>IsolateCreations against a server's light order (StrayCreations).</summary>
        public static int IsolateCreations(ICollection<string> wanted, ICollection<string> serverLight, Action<string> say)
        {
            int n = 0;
            string stamp = DateTime.Now.ToString("yyyyMMdd-HHmm");
            string bin = Path.Combine(Paths.Isolated, stamp);
            string data = Path.Combine(Paths.Game, "Data");

            foreach (string name in StrayCreations(wanted, serverLight))
            {
                try
                {
                    string landed = MoveAside(Path.Combine(data, name), bin, stamp);
                    n++;
                    if (say != null)
                        say(name + " is a Creation Club plugin the server does not have. Moved aside to " + landed +
                            ". Nothing was deleted, and it can be put back.");
                }
                catch (Exception ex)
                {
                    if (say != null)
                        say("Could not move " + name + " aside: " + Failure.Why("Checks.IsolateCreations, " + name, ex, name) + "." +
                            "  Close Skyrim and try again.");
                }
            }
            return n;
        }

        /// <summary>
        /// The SkyMP client bundle. Not MpClientPlugin.dll, which is the SKSE
        /// side: this is the JavaScript that actually dials the server.
        /// </summary>
        public static string ClientBundle
        {
            get { return Path.Combine(Paths.Game, "Data\\Platform\\Plugins\\skymp5-client.js"); }
        }

        // ClientPatched WAS HERE until 24 September: it searched the bundle's
        // text for "THORNSWOOD PATCH" or "Thornswood:" and called any bundle
        // carrying either one ours. Nothing had called it since a4acb90 (#108)
        // moved the Client row to ClientRuntime, which compares all six files
        // with the recorded sha256, and a test that passes because of
        // something we wrote into the file is not a test (To Do entry 128).

        /// <summary>What the Client row says, green or red.</summary>
        /// <remarks>
        /// IT NO LONGER TELLS ANYBODY TO REINSTALL, and that sentence was the
        /// worst part of this row. The remedy used to be chosen from whether
        /// Profile\Keep held a copy, and a fresh install never does, so a
        /// brand new tester was always told to reinstall Thornswood. On
        /// 22 September one of them did, got the same screen, and only got in
        /// after purging Vortex twice, running another server's launcher
        /// repair and logging in to a character there. The installer they
        /// reinstalled from is a suspect in the same fault, so that advice
        /// sent them round the loop it came from.
        ///
        /// The launcher puts it back itself now. See ClientRuntime.Heal, which
        /// takes the recorded files out of the kept copies or out of the
        /// installed launcher's package. This row only has to say what is true while that happens.
        /// </remarks>
        public static string ClientDetail()
        {
            try
            {
                // The record is the check now, not a text search for our name.
                // See ClientRuntime for why the old one could not tell you
                // WHICH build you had.
                if (ClientRuntime.Recorded().Count > 0)
                {
                    List<string> missing;
                    List<string> wrong = ClientRuntime.Wrong(out missing);
                    int bad = missing.Count + wrong.Count;
                    if (bad == 0) return "client bundle";
                    // What is wrong, and nothing more: the line that carries
                    // this says what puts it right (Upkeep's Fix line, the
                    // repair at the start), since that depends on whether
                    // the installed package has the files (#5608).
                    string state = wrong.Count == 0 ? "missing" : missing.Count == 0 ? "not this build's" : "missing or not this build's";
                    if (bad == 1) return Path.GetFileName(missing.Count > 0 ? missing[0] : wrong[0]) + " is " + state;
                    return bad + " of its " + ClientRuntime.Recorded().Count + " files are " + state;
                }

                // No record embedded. That is a build fault rather than
                // anything wrong with this machine, so it says so plainly and
                // falls back to asking whether the bundle is there at all.
                if (!File.Exists(ClientBundle))
                    return "skymp5-client.js is missing, and this launcher has no client record to fix it from";
            }
            catch { return "client bundle"; }
            return "client bundle";
        }

        /// <summary>
        /// The Client row's few words for the Ready card (#3203), the same
        /// split ClientDetail makes: files that are not there, or files that
        /// are there and are not this build's. Only read when the row fails,
        /// which ClientRuntime.Good says happens only with a record to judge by,
        /// so the files are not read a third time on a pass where it is right.
        /// </summary>
        static string ClientProblem()
        {
            List<string> missing;
            List<string> wrong = ClientRuntime.Wrong(out missing);
            return (missing.Count > 0 && wrong.Count == 0) ? "Client files missing" : "Client files not this build's";
        }

        /// <summary>
        /// The rows. collectionRevision is the revision of the collection
        /// Vortex installed, when the caller has already read it: DrawStatus
        /// reads it once a draw and hands it in, so the Mods row and the card
        /// above Play judge the same reading (#6944). Left at -1 it is read
        /// here.
        /// </summary>
        /// <summary>
        /// Third-party client runtime files (CEF and Node libraries) shipped by
        /// the Thornswood Client Runtime mod under Data\Platform\Distribution that
        /// SkyrimPlatformImpl.dll needs to load.
        /// </summary>
        public static readonly string[] DistributionFiles = {
            "Data\\Platform\\Distribution\\RuntimeDependencies\\libcef.dll",
            "Data\\Platform\\Distribution\\RuntimeDependencies\\libnode.dll",
            "Data\\Platform\\Distribution\\RuntimeDependencies\\chrome_elf.dll",
            "Data\\Platform\\Distribution\\RuntimeDependencies\\d3dcompiler_47.dll",
            "Data\\Platform\\Distribution\\RuntimeDependencies\\libEGL.dll",
            "Data\\Platform\\Distribution\\RuntimeDependencies\\libGLESv2.dll",
            "Data\\Platform\\Distribution\\RuntimeDependencies\\icudtl.dat",
            "Data\\Platform\\Distribution\\RuntimeDependencies\\snapshot_blob.bin",
            "Data\\Platform\\Distribution\\RuntimeDependencies\\v8_context_snapshot.bin",
            "Data\\Platform\\Distribution\\CEF\\chrome_100_percent.pak",
            "Data\\Platform\\Distribution\\CEF\\chrome_200_percent.pak",
            "Data\\Platform\\Distribution\\CEF\\resources.pak",
            "Data\\Platform\\Distribution\\CEF\\locales\\en-US.pak",
        };

        /// <summary>
        /// Relative paths in DistributionFiles missing from <paramref name="game"/>
        /// while SkyrimPlatform is installed there.
        /// </summary>
        public static List<string> MissingDistribution(string game)
        {
            var missing = new List<string>();
            if (string.IsNullOrEmpty(game)) return missing;
            bool hasPlatform = File.Exists(Path.Combine(game, "Data\\SKSE\\Plugins\\SkyrimPlatform.dll"))
                || File.Exists(Path.Combine(game, "Data\\Platform\\Distribution\\RuntimeDependencies\\SkyrimPlatformImpl.dll"));
            if (!hasPlatform) return missing;
            foreach (string rel in DistributionFiles)
                if (!File.Exists(Path.Combine(game, rel))) missing.Add(rel);
            return missing;
        }

        public static List<Check> All(Config cfg, int collectionRevision = -1)
        {
            // The game these rows are about. With the own folder chosen and not
            // made yet (#1226) Paths.Game is Profile\Payload, Thornswood's own
            // files only, and the game and the script extender it will be made
            // with are the Steam copy's and Vortex's, so those are read there.
            string game = Paths.OwnFirst ? Paths.SteamCopy : Paths.Game;
            string exe = Path.Combine(game, "SkyrimSE.exe");
            long bytes = 0;
            try { if (File.Exists(exe)) bytes = new FileInfo(exe).Length; } catch (Exception ex) { Swallow.Note("Checks.All, exe size", ex); }
            int plugins = EnabledPlugins();

            var l = new List<Check>();
            l.Add(new Check("Game build", bytes == cfg.ExpectedExeBytes, Downgrade.Describe(cfg, exe))
                  { Problem = File.Exists(exe) ? "Wrong Skyrim build" : "Skyrim not found" });
            l.Add(ScriptExtenderRow(game));
            // Advisory, so it warns and never shuts Play. See AddressLibraryRow.
            l.Add(AddressLibraryRow(game, bytes == cfg.ExpectedExeBytes));
            bool mpOk = File.Exists(Paths.MpClient);
            bool depsOk = Paths.OwnFirst || MissingDistribution(game).Count == 0;
            l.Add(new Check("Multiplayer", mpOk && depsOk, !mpOk ? "SkyMP client" : !depsOk ? "client dependencies missing" : "SkyMP client")
                  { Problem = !mpOk ? "Multiplayer client missing" : "Client runtime dependencies missing" });
            // The other half of the client, and the half that connects.
            // See ClientRuntime: every row above this one asks whether a
            // file exists, and a bundle that is present but not ours is
            // what leaves somebody sitting on the backdrop.
            bool client = ClientRuntime.Good();
            l.Add(new Check("Client", client, ClientDetail()) { Problem = client ? null : ClientProblem() });
            // Mods and Mod list share Verify.LastIssues (filled by Scan, Fix,
            // Play, and Diagnostics open) so they cannot disagree with the
            // Scan and Fix card. A fresh Run(cfg) here would freeze the UI on
            // the server round trip every page change; LastIssues is that
            // same Run, remembered. Until the first Run, fall back to a
            // local-only pass so the rows still say something.
            List<Issue> issues;
            if (Verify.LastUsedServer && Verify.LastIssues != null)
                issues = Verify.LastIssues;
            else
            {
                try { issues = Verify.Run(null); }
                catch { issues = new List<Issue>(); }
            }
            // The collection revision, for the Mods row (#6944). Without it
            // the row said "94 plugins" in green while Play was held for a
            // collection one revision behind the server, and so did the Ready
            // card: "Everything checks out" over UPDATE THE MODS FIRST.
            int mine = 0;
            if (!string.IsNullOrEmpty(cfg.CollectionUrl))
            {
                try { mine = collectionRevision < 0 ? CollectionRevision(cfg) : collectionRevision; }
                catch (Exception ex) { Swallow.Note("Checks.All, collection revision", ex); }
            }
            l.Add(ModsRow(plugins, issues, mine));
            l.Add(ModListRow(issues));

            string[] foreign = ForeignClients();
            l.Add(new Check("Other servers",
                            foreign.Length == 0,
                            foreign.Length == 0
                                ? "none"
                                : (foreign.Length == 1
                                    ? Path.GetFileName(foreign[0])
                                    : foreign.Length + " client files"))
                  { Problem = "Another server's client found" });

            // The detail said "running" whether Steam was or not, so a red
            // row read "Steam  running" (#3204).
            bool steam = SteamRunning();
            l.Add(new Check(SteamRow, steam, steam ? "running" : "not running") { Problem = "Steam not running" });
            return l;
        }

        /// <summary>
        /// Ready to launch Mods row. Names the plugin files that are in the
        /// list but not in Data (Verify FileMissing), because the Mods page
        /// is gone and "94 plugins" / "1 missing" without names was not enough.
        /// Falls back to the enabled-plugin count when nothing is missing.
        ///
        /// Then the collection revision (#6944): mine is the one Vortex
        /// installed, and a full list of plugins from an older or newer
        /// revision than the server's fails here, because Play is held for it
        /// (Shell.CollectionProblem) and a green row beside a shut Play said
        /// nothing was wrong. Only past MostPluginsWithoutCollection, where
        /// Shell.CollectionProblem asks the revision too, so the row and the
        /// card above Play give the same answer.
        /// </summary>
        static Check ModsRow(int plugins, List<Issue> issues, int mine)
        {
            var missing = new List<string>();
            if (issues != null)
            {
                foreach (Issue i in issues)
                {
                    if (!i.FileMissing) continue;
                    string name = i.Plugin;
                    if (string.IsNullOrEmpty(name) && !string.IsNullOrEmpty(i.Text))
                    {
                        int cut = i.Text.IndexOf(' ');
                        if (cut > 0) name = i.Text.Substring(0, cut);
                    }
                    if (string.IsNullOrEmpty(name)) continue;
                    if (!missing.Contains(name)) missing.Add(name);
                }
            }
            if (missing.Count > 0)
                return new Check("Mods", false, MissingDetail(missing))
                       { Problem = missing.Count == 1 ? "1 mod missing" : missing.Count + " mods missing" };
            int wants = Updater.ServerCollectionRevision;
            string off = plugins > MostPluginsWithoutCollection ? RevisionProblem(mine, wants) : "";
            if (off == "stale")
                return new Check("Mods", false, "revision " + mine + ", the server's is " + wants) { Problem = "Mods need updating" };
            if (off == "ahead")
                return new Check("Mods", false, "revision " + mine + ", the server's is " + wants) { Problem = "Mods ahead of the server" };
            if (plugins <= MostPluginsWithoutCollection)
                return new Check("Mods", false, plugins + " plugins") { Problem = "Mods not installed" };
            return new Check("Mods", true, plugins + " plugins");
        }

        /// <summary>
        /// Which way the collection revision installed here (mine) is off
        /// from the one the server was built against (wants, #5767): "stale"
        /// behind it, "ahead" in front of it, and "" when they match or either
        /// reads as 0. The one comparison, for the Mods row and for
        /// Shell.CollectionProblem, which holds Play on it (#6944).
        /// </summary>
        public static string RevisionProblem(int mine, int wants)
        {
            // Read while Vortex was open, mine is the revision Vortex had when
            // it opened, and an update made in Vortex since cannot be seen
            // until it closes, so a different number is not proof of either.
            if (CollectionStateLocked) return "";
            if (mine > 0 && wants > 0)
            {
                if (mine < wants) return "stale";
                if (mine > wants) return "ahead";
            }
            return "";
        }

        /// <summary>
        /// Ready to launch Mod list row. Same Issue list as Scan and Fix, so
        /// a green Scan cannot sit next to a red Mod list (or the reverse).
        /// Names the problems; does not say "open Mods" (that page is gone).
        /// </summary>
        static Check ModListRow(List<Issue> issues)
        {
            var blocking = new List<Issue>();
            if (issues != null)
                foreach (Issue i in issues) if (i.Blocking) blocking.Add(i);
            if (blocking.Count == 0)
                return new Check("Mod list", true, "matches the server");
            return new Check("Mod list", false, ProblemDetail(blocking)) { Problem = "Mod list does not match the server" };
        }

        static string MissingDetail(List<string> missing)
        {
            const int show = 3;
            var shown = new List<string>();
            for (int i = 0; i < missing.Count && i < show; i++) shown.Add(missing[i]);
            string names = string.Join(", ", shown.ToArray());
            if (missing.Count == 1) return "1 missing: " + names;
            if (missing.Count <= show) return missing.Count + " missing: " + names;
            return missing.Count + " missing: " + names + " and " + (missing.Count - show) + " more";
        }

        static string ProblemDetail(List<Issue> blocking)
        {
            // Prefer plugin file names when the issue carries them; otherwise
            // the first short clause of the issue text.
            var bits = new List<string>();
            foreach (Issue i in blocking)
            {
                if (bits.Count >= 3) break;
                if (!string.IsNullOrEmpty(i.Plugin)) { bits.Add(i.Plugin); continue; }
                if (string.IsNullOrEmpty(i.Text)) continue;
                string t = i.Text;
                int dot = t.IndexOf('.');
                if (dot > 0 && dot < 80) t = t.Substring(0, dot);
                if (t.Length > 70) t = t.Substring(0, 67) + "...";
                bits.Add(t);
            }
            string joined = string.Join("; ", bits.ToArray());
            if (blocking.Count == 1) return joined;
            if (bits.Count >= blocking.Count) return blocking.Count + " problems: " + joined;
            return blocking.Count + " problems: " + joined + " and more";
        }

        /// <summary>
        /// The Steam row's name. Shell finds the row by it to show the Open
        /// Steam button and to know what the card last said about Steam.
        /// </summary>
        public const string SteamRow = "Steam";

        public static bool SteamRunning()
        {
            try { return Process.GetProcessesByName("steam").Length > 0; }
            catch { return false; }
        }

        /// <summary>
        /// SteamRunning for the launcher's two second tick, which redraws the
        /// Ready card when Steam starts or closes (#3204). The rows were drawn
        /// on a page change, a scan or a recheck and at no other time, so
        /// Steam closed after that still read "running", and Steam started by
        /// the Open Steam button or by hand left "Steam not running" up until
        /// somebody changed page. Asks the steam.exe the last look found
        /// whether it is still up, by the handle it already has, and lists
        /// the machine's processes again only once it is not, the way
        /// GameStillRunning does for the game (#978). Called from the
        /// window's thread only.
        /// </summary>
        public static bool SteamStillRunning()
        {
            return steamUp.Any();
        }

        static bool steamAskRefused;

        static readonly Watched<Process> steamUp = new Watched<Process>(
            SteamProcesses,
            delegate (Process p)
            {
                // One that cannot be asked is not provably up, so the watch
                // looks again. Said once a session, as GameStillRunning does.
                try { return !p.HasExited; }
                catch (Exception ex)
                {
                    if (!steamAskRefused) { steamAskRefused = true; Swallow.Note("Checks.SteamStillRunning, has exited", ex); }
                    return false;
                }
            },
            delegate (Process p)
            {
                try { p.Dispose(); } catch (Exception ex) { Swallow.Note("Checks.SteamStillRunning, dispose", ex); }
            });

        /// <summary>Every steam.exe running now. The watch above owns what comes back.</summary>
        static List<Process> SteamProcesses()
        {
            try { return new List<Process>(Process.GetProcessesByName("steam")); }
            catch (Exception ex) { Swallow.Note("Checks.SteamProcesses", ex); return new List<Process>(); }
        }

        /// <summary>
        /// Which Skyrim last ran, read back from the script extender's own log.
        /// Empty until the game has been started at least once.
        ///
        /// Worth knowing because the multiplayer client will happily start a
        /// different copy of Skyrim than the one it is sitting in, and when it
        /// does, nothing about this build applies and nothing says so.
        /// </summary>
        public static string LastRunFrom()
        {
            const string key = "plugin directory =";
            const string tail = "\\Data\\SKSE\\Plugins";
            try
            {
                string log = Path.Combine(Paths.LiveMyGames, "SKSE\\skse64.log");
                if (!File.Exists(log)) return "";
                foreach (string line in File.ReadAllLines(log))
                {
                    int at = line.IndexOf(key, StringComparison.OrdinalIgnoreCase);
                    if (at < 0) continue;
                    string p = line.Substring(at + key.Length).Trim();
                    int cut = p.IndexOf(tail, StringComparison.OrdinalIgnoreCase);
                    return (cut > 0 ? p.Substring(0, cut) : p).TrimEnd('\\');
                }
            }
            catch (Exception ex) { Swallow.Note("Checks.LastRunFrom", ex); }
            return "";
        }

        /// <summary>False only when we know for certain it ran somewhere else.</summary>
        public static bool RanFromBuild()
        {
            string from = LastRunFrom();
            if (from.Length == 0) return true;
            return string.Equals(from, Paths.Game.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>
        /// True only while Skyrim itself is up, or something it left behind in
        /// this build's folder is still holding files open.
        /// </summary>
        public static bool GameRunning()
        {
            List<Process> ps = GameProcesses();
            int n = ps.Count;
            Release(ps);
            return n > 0;
        }

        /// <summary>
        /// GameRunning for the launcher's two second tick while the game runs.
        /// Asks the processes the last look found whether they are still up,
        /// by the handle each already has, and lists the machine's processes
        /// again only once none of them is (#978). See Watched. Called from
        /// the window's thread only.
        /// </summary>
        public static bool GameStillRunning()
        {
            return inPlay.Any();
        }

        // Browser helpers can outlive Skyrim itself. Reuse the same build
        // detection, but only the game can keep the voice room open.
        public static bool SkyrimStillRunning()
        {
            return skyrimForVoice.Any();
        }

        // Voice needs the actual Skyrim process from this installation. The
        // broader file-lock checks also recognize games that can block Play.
        public static Process FindVoiceGame()
        {
            if (string.IsNullOrEmpty(Paths.Game)) return null;
            var expected = Path.GetFullPath(Path.Combine(Paths.Game, "SkyrimSE.exe"));
            Process owned = null;
            Process[] candidates = Process.GetProcessesByName("SkyrimSE");
            try
            {
                foreach (Process candidate in candidates)
                {
                    try
                    {
                        if (candidate.HasExited || !string.Equals(candidate.MainModule?.FileName,
                            expected, StringComparison.OrdinalIgnoreCase)) continue;
                    }
                    catch (Exception ex) when (ex is InvalidOperationException || ex is System.ComponentModel.Win32Exception)
                    {
                        continue; // No verified path for this process.
                    }
                    if (owned != null) { owned = null; return null; }
                    owned = candidate;
                }
                return owned;
            }
            finally
            {
                foreach (Process candidate in candidates)
                    if (candidate != owned) candidate.Dispose();
            }
        }

        static bool stillAskRefused;
        static Process watchedSkyrim;
        // Held from the moment the watch finds Skyrim until its exit code is
        // read, because the Process object of a game this launcher did not
        // start cannot give the code once the game has gone (#8889).
        static SafeProcessHandle watchedSkyrimHandle;
        static string skyrimExceptionExit = "";

        static readonly Watched<Process> inPlay = WatchProcesses(WatchGameProcesses, RememberSkyrimExit);
        static readonly Watched<Process> skyrimForVoice = WatchProcesses(() => GameProcesses(true));

        public static string TakeSkyrimExceptionExit()
        {
            string result = skyrimExceptionExit;
            skyrimExceptionExit = "";
            return result;
        }

        static List<Process> WatchGameProcesses()
        {
            var processes = GameProcesses();
            foreach (var process in processes)
            {
                try
                {
                    // A process with an unreadable path can keep files in use,
                    // but it cannot establish a crash of this installation.
                    if (string.Equals(process.ProcessName, "SkyrimSE", StringComparison.OrdinalIgnoreCase) && Where(process) == true)
                    {
                        watchedSkyrim = process;
                        HoldWatchedSkyrim(process.Id);
                        break;
                    }
                }
                catch (Exception ex) { Swallow.Note("Checks.WatchGameProcesses, identify Skyrim", ex); }
            }
            return processes;
        }

        static string SkyrimExceptionExit(int status)
        {
            uint code = unchecked((uint)status);
            switch (code)
            {
                case 0xC0000005: // STATUS_ACCESS_VIOLATION
                case 0xC000001D: // STATUS_ILLEGAL_INSTRUCTION
                case 0xC0000094: // STATUS_INTEGER_DIVIDE_BY_ZERO
                case 0xC00000FD: // STATUS_STACK_OVERFLOW
                case 0xC0000374: // STATUS_HEAP_CORRUPTION
                case 0xC0000409: // STATUS_STACK_BUFFER_OVERRUN (also used for fast fail)
                    return "Skyrim ended with Windows exception 0x" + code.ToString("X8") + ".";
                default:
                    return "";
            }
        }

        static void HoldWatchedSkyrim(int processId)
        {
            watchedSkyrimHandle?.Dispose();
            watchedSkyrimHandle = ProcessExit.Hold(processId, out string why);
            if (watchedSkyrimHandle == null) Swallow.Say("Checks.WatchGameProcesses, hold Skyrim", why);
        }

        static void RememberSkyrimExit(Process process)
        {
            if (!ReferenceEquals(process, watchedSkyrim)) return;
            watchedSkyrim = null;
            SafeProcessHandle handle = watchedSkyrimHandle;
            watchedSkyrimHandle = null;
            // No handle: the watch said why when Windows refused it.
            if (handle == null) return;
            using (handle)
            {
                // Null while Skyrim still runs (the watch let go of it early
                // and finds it again on its next look), and then why is empty.
                int? code = ProcessExit.Code(handle, out string why);
                if (code == null)
                {
                    if (why.Length > 0) Swallow.Say("Checks.GameStillRunning, exit status", why);
                    return;
                }
                string status = SkyrimExceptionExit(code.Value);
                if (status.Length > 0) skyrimExceptionExit = status;
            }
        }

        static Watched<Process> WatchProcesses(Func<List<Process>> find, Action<Process> rememberExit = null)
        {
            return new Watched<Process>(
            find,
            delegate (Process p)
            {
                // A process that cannot be asked (access refused) is not
                // provably up, so the watch looks again, as GameRunning would.
                // Said once a session: a game run as administrator refuses
                // every tick, and one line says it as well as a thousand.
                try { return !p.HasExited; }
                catch (Exception ex)
                {
                    if (!stillAskRefused) { stillAskRefused = true; Swallow.Note("Checks.GameStillRunning, has exited", ex); }
                    return false;
                }
            },
            delegate (Process p)
            {
                if (rememberExit != null) rememberExit(p);
                try { p.Dispose(); } catch (Exception ex) { Swallow.Note("Checks.GameStillRunning, dispose", ex); }
            });
        }

        /// <summary>
        /// The in game browser's helpers. Each one is started by Skyrim and
        /// usually dies with it, but after a crash they stay behind with no
        /// window, holding Data\Platform and Data\NirnLabUIPlatform open. Task
        /// Manager's Processes tab files them under background processes with
        /// no Skyrim name on them, so they are one way "Skyrim is running" can
        /// be true with nothing on screen that looks like Skyrim (reported on
        /// 16 Sep). Counted only when they run out of this build's folder.
        /// </summary>
        static readonly string[] Helpers = { "CEFSubprocess", "SkyrimPlatformCEF" };

        /// <summary>
        /// Everything currently running that counts as the game. The caller owns
        /// what comes back and should pass it to Release when finished.
        ///
        /// The launcher's own name is not on the list any more. It was there
        /// from the old multiplayer mod's days, when its client was an exe of
        /// the launcher's old name; SkyMP has no client exe. Left on, another copy of this
        /// launcher (the dev build beside the main one) counted as a running
        /// game, which blocked updates and deleting characters, and Clear then
        /// tried to close that launcher.
        /// </summary>
        public static List<Process> GameProcesses()
        {
            return GameProcesses(false);
        }

        static List<Process> GameProcesses(bool skyrimOnly)
        {
            var l = new List<Process>();
            int mine = Process.GetCurrentProcess().Id;

            var names = new List<string> { "SkyrimSE" };
            if (!skyrimOnly)
            {
                names.Add("skse64_loader");
                names.AddRange(Helpers);
            }

            // One list of the machine's processes, not one per name. Each
            // GetProcessesByName lists them all and keeps the matches, so
            // asking for four names was four lists (#978).
            Process[] all;
            try { all = Process.GetProcesses(); }
            catch (Exception ex) { Swallow.Note("Checks.GameProcesses, list", ex); return l; }
            var byName = new Dictionary<string, List<Process>>(StringComparer.OrdinalIgnoreCase);
            foreach (string n in names) byName[n] = new List<Process>();
            foreach (Process p in all)
            {
                string pn = null;
                try { pn = p.ProcessName; } catch (Exception ex) { Swallow.Note("Checks.GameProcesses, name", ex); }
                List<Process> into;
                if (pn != null && byName.TryGetValue(pn, out into)) into.Add(p);
                else { try { p.Dispose(); } catch (Exception ex) { Swallow.Note("Checks.GameProcesses, dispose other", ex); } }
            }

            foreach (string n in names)
            {
                bool helper = Array.IndexOf(Helpers, n) >= 0;
                foreach (Process p in byName[n])
                {
                    bool skip = p.Id == mine;
                    // A helper only counts when it provably runs from this
                    // build. One from another folder is another server's.
                    if (!skip && helper && Where(p) != true) skip = true;
                    // SkyrimSE.exe is what every Skyrim install on the machine
                    // is called. Matching the name alone meant another modlist's
                    // game counted as this one: Play stayed blocked while it was
                    // up, and Clear would try to kill somebody else's session
                    // and then tell them to restart the PC when it could not.
                    //
                    // Only skip it when the path says, in as many words, that it
                    // lives somewhere else. A path we cannot read is the state a
                    // game that has already fallen over is usually in, and those
                    // are exactly the ones that need closing: one of them left
                    // holding the profile folder is what makes the next launch
                    // fail with access denied.
                    //
                    // But a path we cannot read is also every process of another
                    // Windows account. The build runners on the box are eight
                    // accounts, and one runner's stand-in Skyrim made another
                    // runner's Scan see a running game (#2856). So an unreadable
                    // one counts only while this build's own file of that name is
                    // running, which is told from the folder's side and needs no
                    // access to the process. A game of ours that fell over but is
                    // still there still has that file open, so it still counts.
                    if (!skip)
                    {
                        bool? at = Where(p);
                        if (at == false || (at == null && !OwnImageRunning(n))) skip = true;
                    }
                    if (skip) { try { p.Dispose(); } catch (Exception ex) { Swallow.Note("Checks.GameProcesses, dispose", ex); } }
                    else l.Add(p);
                }
            }
            return l;
        }

        /// <summary>
        /// False only when this build's own Game\name.exe is provably not
        /// running, told from the folder's side: Windows will not open a
        /// running program's file for writing, which is how the scripts tell
        /// the same thing (#2233, #2412). Needs no access to the process, so it
        /// answers for a game whose path cannot be read. A file that is gone is
        /// not running. A file that is there and cannot be opened for writing
        /// is running, or says nothing either way, and then the game counts, as
        /// every unreadable one did before #2856.
        /// </summary>
        static bool OwnImageRunning(string name)
        {
            if (string.IsNullOrEmpty(Paths.Game)) return false;
            string path = Path.Combine(Paths.Game, name + ".exe");
            try
            {
                if (!File.Exists(path)) return false;
                using (new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.ReadWrite)) { }
                return false;
            }
            catch (FileNotFoundException) { return false; }
            catch (DirectoryNotFoundException) { return false; }
            catch (IOException) { return true; }
            catch (UnauthorizedAccessException) { return true; }
            catch (Exception ex) { Swallow.Note("Checks.OwnImageRunning", ex); return true; }
        }

        static void Release(List<Process> ps)
        {
            foreach (Process p in ps) { try { p.Dispose(); } catch (Exception ex) { Swallow.Note("Checks.Release, dispose", ex); } }
        }

        /// <summary>
        /// True when at least one of them has a window on screen, which is the
        /// difference between a game somebody is playing and the leftovers of
        /// one that crashed. Skyrim does not always exit cleanly, and the
        /// multiplayer client's browser helpers outlive it more often than not,
        /// so a process with no window is the common case, not the odd one.
        /// </summary>
        public static bool GameVisible()
        {
            List<Process> ps = GameProcesses();
            bool seen = false;
            foreach (Process p in ps)
            {
                try { if (p.MainWindowHandle != IntPtr.Zero) { seen = true; break; } }
                catch (Exception ex) { Swallow.Note("Checks.GameVisible", ex); }
            }
            Release(ps);
            return seen;
        }

        /// <summary>
        /// Closes everything GameProcesses found and waits for it to actually
        /// go. Anything with a window is asked first and given six seconds;
        /// anything without one never had a window to ask, so it is ended
        /// straight away. Returns how many were closed.
        ///
        /// Both waits are on the processes' own exit (WaitForExit on each
        /// handle), so this returns the moment the last one has gone, and by
        /// then Windows has closed every handle they held, the folders Swap
        /// moves among them (#4628). Until then it looked again every 250 ms,
        /// up to 24 times after asking and 12 after ending them, so a game that
        /// had already gone still cost the rest of each quarter second, and
        /// Swap.MoveAside tried its move ten more times on top in case the
        /// handles were still open.
        /// </summary>
        public static int CloseGame()
        {
            List<Process> ps = GameProcesses();
            if (ps.Count == 0) return 0;
            int count = ps.Count;

            bool asked = false;
            foreach (Process p in ps)
            {
                try
                {
                    if (p.MainWindowHandle == IntPtr.Zero) continue;
                    p.CloseMainWindow();
                    asked = true;
                }
                catch (Exception ex) { Swallow.Note("Checks.CloseGame, close", ex); }
            }

            // Six seconds to save and go, for a game that was asked.
            if (asked) WaitForExits(ps, AskedToClose);

            foreach (Process p in ps)
            {
                int id = -1;
                try
                {
                    id = p.Id;
                    if (p.HasExited) continue;
                    p.Kill();
                    lock (ended) { ended[id] = DateTime.Now; refused.Remove(id); }
                }
                catch (Exception ex)
                {
                    // What Windows answered, kept for StuckReport: only a
                    // refusal here is Windows not letting the launcher end it.
                    if (id >= 0) lock (refused) { refused[id] = Failure.Why("Checks.CloseGame, kill", ex, "the game"); }
                    else Swallow.Note("Checks.CloseGame, kill", ex);
                }
            }

            // Ended, it goes as soon as Windows has torn it down, and a
            // stuck game is slow to tear down (EndedToGo). The wait is on its
            // exit, so a game that goes sooner costs no more than that.
            WaitForExits(ps, EndedToGo);
            Release(ps);
            return count;
        }

        static readonly TimeSpan AskedToClose = TimeSpan.FromSeconds(6);

        // How long an ended game may take to go before StuckReport says it
        // has not. It was three seconds, and that told Patrick on 15 Nov 2026
        // that Windows would not let the launcher end Skyrim when it had: the
        // game, stopped at the character page at 3440x1440 with the full mod
        // list, was ended at 11:13:33 and Windows had it gone by 11:13:55,
        // 22 seconds later, while the box said to use Task Manager. A minute
        // is nearly three times what that took; one still there after it is
        // held in Windows itself (a driver call it is stuck in, or a crash
        // report being written), which StuckReport says.
        static readonly TimeSpan EndedToGo = TimeSpan.FromSeconds(60);

        // What happened when CloseGame ended each process, by process id:
        // when Windows took the end, and what it said when it would not. A
        // process id is only reused once its process has gone, and StuckReport
        // reads these only for processes still running.
        static readonly Dictionary<int, DateTime> ended = new Dictionary<int, DateTime>();
        static readonly Dictionary<int, string> refused = new Dictionary<int, string>();

        /// <summary>Waits on each process's own exit, all of them within one deadline.</summary>
        static void WaitForExits(List<Process> ps, TimeSpan within)
        {
            DateTime until = DateTime.UtcNow + within;
            foreach (Process p in ps)
            {
                TimeSpan left = until - DateTime.UtcNow;
                if (left < TimeSpan.Zero) left = TimeSpan.Zero;
                try { p.WaitForExit(left); }
                catch (Exception ex) { Swallow.Note("Checks.WaitForExits", ex); }
            }
        }

        /// <summary>
        /// What is still running and why it might not go, as a sentence for a
        /// person to act on. "Skyrim would not close. Restart your PC" named
        /// nothing, and with no Skyrim window anywhere nobody could tell what
        /// the launcher was looking at. Empty when nothing is running.
        /// </summary>
        public static string StuckReport()
        {
            List<Process> ps = GameProcesses();
            if (ps.Count == 0) { Release(ps); return ""; }
            var names = new List<string>();
            var refusedSaid = new List<string>();
            DateTime endedAt = DateTime.MinValue;
            foreach (Process p in ps)
            {
                try
                {
                    int id = p.Id;
                    string name = p.ProcessName + ".exe (process " + id + ")";
                    names.Add(name);
                    lock (refused)
                    {
                        string why;
                        if (refused.TryGetValue(id, out why)) refusedSaid.Add(name + ": " + why);
                        DateTime at;
                        if (ended.TryGetValue(id, out at) && at > endedAt) endedAt = at;
                    }
                }
                catch (Exception ex) { Swallow.Note("Checks.StuckReport, name", ex); }
            }
            Release(ps);

            // Windows writes a crash report for a game that hung, and the game
            // cannot be ended until that report is finished. With a big mod
            // list the report is a memory dump of several gigabytes.
            bool reporting = false;
            foreach (string n in new string[] { "WerFault", "WerFaultSecure" })
            {
                try
                {
                    Process[] w = Process.GetProcessesByName(n);
                    if (w.Length > 0) reporting = true;
                    foreach (Process x in w) { try { x.Dispose(); } catch (Exception ex) { Swallow.Note("Checks.StuckReport, dispose", ex); } }
                }
                catch (Exception ex) { Swallow.Note("Checks.StuckReport", ex); }
            }

            string said = "Still running: " + string.Join(", ", names.ToArray()) + ".";
            // Said as it happened: a refusal only when Windows refused, with
            // its own words, and an end Windows took but has not finished only
            // as that (#6124: the old line said Windows refused every time the
            // game had not gone within three seconds).
            if (reporting)
                said += " Windows is still writing a crash report for it, and it cannot be ended until that finishes. That usually takes a few minutes.";
            else if (refusedSaid.Count > 0)
                said += " Windows would not let the launcher end it (" + string.Join("; ", refusedSaid.ToArray()) + "). In Task Manager, open the Details tab, end it there, and try again. If it will not end there either, restart the PC.";
            else if (endedAt != DateTime.MinValue)
                said += " The launcher ended it at " + endedAt.ToString("h:mm:ss tt") + " and Windows has still not finished taking it down a minute later. Something in Windows itself is holding it, so restart the PC.";
            return said;
        }

        /// <summary>
        /// True when the process is running out of this build's folder, false
        /// when it is positively somewhere else, and null when the path cannot
        /// be read at all. The three answers are not the same and the caller
        /// has to tell them apart: treating "cannot read" as "somebody else's"
        /// leaves a crashed game running, and a crashed game still holding the
        /// profile folder is what breaks the next launch.
        /// </summary>
        // Asking a hung process for its own path is allowed to take forever,
        // and this is read from the UI thread on every redraw, so one wedged
        // Skyrim froze the entire launcher. It gets one bounded attempt per
        // process and the answer is kept, so a stuck game costs a second and
        // a half once instead of the window every time it is drawn.
        static readonly Dictionary<int, string> pathCache = new Dictionary<int, string>();

        static string PathOf(Process p)
        {
            int id;
            try { id = p.Id; } catch { return null; }
            lock (pathCache)
            {
                string had;
                if (pathCache.TryGetValue(id, out had)) return had;
            }

            string got = null;
            try
            {
                var t = new Thread(delegate() { try { got = p.MainModule.FileName; } catch (Exception ex) { Swallow.Note("Checks.PathOf, MainModule", ex); } });
                t.IsBackground = true;
                t.Start();
                if (!t.Join(1500)) got = null;
            }
            catch { got = null; }

            lock (pathCache)
            {
                if (pathCache.Count > 256) pathCache.Clear();
                pathCache[id] = got;
            }
            return got;
        }

        static bool? Where(Process p)
        {
            string path = PathOf(p);
            if (string.IsNullOrEmpty(path)) return null;
            try
            {
                string full = Path.GetFullPath(path);

                // Two roots, not one. This tested Paths.Root alone, which is
                // right for an install that built its own copy of the game
                // underneath it, and wrong for every collection install: the
                // game runs out of the Steam folder, which is nowhere near
                // Root, so the running Skyrim was judged to be somebody else's.
                //
                // Everything downstream then went wrong at once. GameRunning
                // said no while the game was plainly on screen, Close Skyrim
                // closed nothing and reported nothing to close, the update
                // refused to start because it could not clear a game it could
                // not see, and the only thing that did fire was the warning
                // about a different Skyrim running from another folder.
                //
                // The launcher lives under Root. The game lives under
                // Paths.Game, which is Root\Game in an old install and the
                // Steam copy in a collection one. Either counts as ours.
                foreach (string r in new string[] { Paths.Root, Paths.Game })
                {
                    if (string.IsNullOrEmpty(r)) continue;
                    string root = Path.GetFullPath(r).TrimEnd('\\') + "\\";
                    if (root.Length < 4) continue;
                    if (full.StartsWith(root, StringComparison.OrdinalIgnoreCase)) return true;
                }
                return false;
            }
            catch { return null; }
        }

        /// <summary>
        /// A Skyrim that is not this one. Two at once is a losing fight with
        /// Steam whoever started them, so it is worth saying, but it is not
        /// ours to close.
        /// </summary>
        public static bool OtherSkyrimRunning()
        {
            string[] names = { "SkyrimSE", "skse64_loader" };
            foreach (string n in names)
            {
                Process[] found;
                try { found = Process.GetProcessesByName(n); } catch { continue; }
                foreach (Process p in found)
                {
                    // Only a path we could actually read counts as somebody
                    // else's game. One we cannot read is ours while this
                    // build's own file of that name runs (GameProcesses), and
                    // otherwise another Windows account's (#2856), which runs
                    // under that account's Steam, not this player's.
                    bool foreign = Where(p) == false;
                    try { p.Dispose(); } catch (Exception ex) { Swallow.Note("Checks.OtherSkyrimRunning, dispose", ex); }
                    if (foreign) return true;
                }
            }
            return false;
        }
    }
}
