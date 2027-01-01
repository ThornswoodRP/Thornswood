using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;

namespace Thornswood
{
    /// <summary>
    /// Removing the build, in the one order that is safe.
    ///
    /// The dangerous part is not deleting the game folder, it is the profile
    /// redirect. While this build is running, Windows' own Skyrim settings and
    /// saves folders are junctions pointing into Profile, and the real ones are
    /// sitting next to them renamed .st-backup. Delete Profile with those
    /// junctions live and Windows follows them: your saves go with it, and the
    /// backup is left orphaned under a name nothing looks for. So Swap.Restore
    /// runs first, every time, and nothing else happens until it has.
    ///
    /// Nothing here touches the Skyrim you own on Steam. An install made
    /// before 1.1 keeps its own copy of the game under Root and that copy is
    /// what goes. Mods deployed into Steam belong to Vortex. With Mod
    /// Organizer 2 the launcher's own files are under Root\Mods, checked
    /// one by one against its modlist. The last step here only ever
    /// deletes paths under Root, and that is checked rather than assumed.
    ///
    /// The launcher cannot delete the folder it is running from, so the last
    /// step hands a small script to cmd, which waits for this process to exit
    /// and then finishes the job.
    /// </summary>
    static class Uninstall
    {
        /// <summary>
        /// Refuses anything that does not look like one of our installs. A
        /// wrong Root here would be a very bad afternoon, and the check costs
        /// nothing.
        /// </summary>
        public static string WhyNot()
        {
            string root = Paths.Root;
            if (string.IsNullOrEmpty(root)) return "The install folder is not set.";
            if (!Directory.Exists(root)) return "The install folder is already gone.";

            try
            {
                var di = new DirectoryInfo(root);
                if (di.Parent == null) return "The install folder is a drive root, which this will not touch.";
            }
            catch { return "The install folder could not be read."; }

            // Under the collection Paths.Game is the Steam copy of Skyrim,
            // which exists on every machine that can run any of this, so it
            // proves nothing about Root and must not be what this check looks
            // at. Profile and Launcher are ours either way.
            bool looksRight = Directory.Exists(Paths.ProfileDir) || Directory.Exists(Paths.LauncherDir)
                              || (!Paths.Collection && Directory.Exists(Paths.Game));
            if (!looksRight)
                return "That folder does not contain a Launcher or Profile folder, so it is not this build.";

            // Somebody pointing Root at their Steam library would be the one
            // mistake worth refusing outright.
            string steam = Environment.GetEnvironmentVariable("ProgramFiles(x86)");
            if (!string.IsNullOrEmpty(steam) &&
                root.StartsWith(Path.Combine(steam, "Steam"), StringComparison.OrdinalIgnoreCase))
                return "That is inside your Steam folder. This will not remove it.";

            return null;
        }

        /// <summary>
        /// The scratch folder the setup program before #4824 unpacked into,
        /// which nothing ever deleted.
        ///
        /// That installer made Thornswood-setup at the root of whichever drive
        /// the install was going to, unzipped the whole payload into it, and
        /// ran Setup.bat out of it. Setup moved the mods from there into the
        /// game, so the big part emptied, but the folder, the scripts and a
        /// copy of the launcher stayed behind for good. Velopack's setup and
        /// the launcher's own install make no such folder, and Setup.bat is
        /// gone, but machines that ran the old one still have it. It is not
        /// under Root, so the fence in Finish correctly refuses to touch it.
        /// That is most of the difference somebody sees when they uninstall
        /// and the disk does not go back to where it was.
        ///
        /// Found by looking rather than remembered, because an install can be
        /// moved and the scratch stays on the drive it was made on.
        /// </summary>
        public static string[] Scratch()
        {
            var found = new System.Collections.Generic.List<string>();
            var seen  = new System.Collections.Generic.List<string>();
            var roots = new System.Collections.Generic.List<string>();

            try { roots.Add(Path.GetPathRoot(Paths.Root)); } catch (Exception ex) { Swallow.Note("Uninstall.Scratch, path root", ex); }
            try { roots.Add(Path.GetTempPath()); } catch (Exception ex) { Swallow.Note("Uninstall.Scratch, temp path", ex); }
            try
            {
                foreach (DriveInfo d in DriveInfo.GetDrives())
                {
                    try { if (d.DriveType == DriveType.Fixed && d.IsReady) roots.Add(d.RootDirectory.FullName); }
                    catch (Exception ex) { Swallow.Note("Uninstall.Scratch, drive ready", ex); }
                }
            }
            catch (Exception ex) { Swallow.Note("Uninstall.Scratch, listing drives", ex); }

            foreach (string r in roots)
            {
                if (string.IsNullOrEmpty(r)) continue;
                string full;
                try { full = Path.GetFullPath(Path.Combine(r, "Thornswood-setup")); }
                catch { continue; }

                // Belt and braces before a recursive delete: whatever the path
                // in front of it turned out to be, the last element has to be
                // exactly that name.
                if (!string.Equals(Path.GetFileName(full.TrimEnd('\\')), "Thornswood-setup",
                                   StringComparison.OrdinalIgnoreCase)) continue;
                string key = full.ToLowerInvariant();
                if (seen.Contains(key)) continue;
                seen.Add(key);
                if (Directory.Exists(full)) found.Add(full);
            }
            return found.ToArray();
        }

        /// <summary>
        /// Removes them, and says how much that got back. Safe to call on a
        /// working install at any time: once setup has run, nothing in there
        /// is ever read again.
        /// </summary>
        /// <summary>
        /// A recursive delete that stops at junctions instead of walking
        /// through them.
        ///
        /// Directory.Delete(path, true) on .NET Framework follows a reparse
        /// point and deletes what is on the far side of it. This build makes
        /// junctions at Windows' own Skyrim folders pointing into Profile, so
        /// one junction anywhere under a folder being cleared is the whole
        /// install, or somebody's saves, going with it. Measure already refuses
        /// to walk them for exactly this reason and a delete is the half where
        /// it actually costs something.
        ///
        /// A junction found here has the link removed and its target left
        /// alone, which is what deleting a shortcut should mean.
        ///
        /// One thing that will not go stops only itself and the folders it is
        /// in. Everything beside it still goes, and the throw from the top
        /// folder, which cannot be removed with it there, comes at the end.
        /// A folder that could not be removed used to throw straight out of
        /// the walk: on 12 Nov 2026 one held file in Profile\Music, the first
        /// folder in Profile, left the rest of Profile on the PC untouched,
        /// the Discord sign-in among it.
        /// </summary>
        internal static void DeleteTree(string dir)
        {
            foreach (string sub in Directory.GetDirectories(dir))
            {
                bool link = false;
                try { link = (new DirectoryInfo(sub).Attributes & FileAttributes.ReparsePoint) != 0; }
                catch { link = true; }   // unreadable is treated as do not enter

                if (link) { try { Directory.Delete(sub, false); } catch (Exception ex) { Swallow.Note("Uninstall.DeleteTree, delete dir", ex); } }
                else { try { DeleteTree(sub); } catch (Exception ex) { Swallow.Note("Uninstall.DeleteTree, " + sub, ex); } }
            }
            foreach (string f in Directory.GetFiles(dir))
            {
                try { File.SetAttributes(f, FileAttributes.Normal); } catch (Exception ex) { Swallow.Note("Uninstall.DeleteTree, attributes", ex); }
                try { File.Delete(f); } catch (Exception ex) { Swallow.Note("Uninstall.DeleteTree, delete", ex); }
            }
            Directory.Delete(dir, false);
        }

        /// <summary>
        /// Removes them, and says how much that got back. Safe to call on a
        /// working install at any time: once setup has run, nothing in there
        /// is ever read again.
        /// </summary>
        public static long DropScratch(Action<string> say, List<string> removed = null)
        {
            long freed = 0;
            foreach (string dir in Scratch())
            {
                // Never step into one that is itself a link to somewhere else.
                try
                {
                    if ((new DirectoryInfo(dir).Attributes & FileAttributes.ReparsePoint) != 0)
                    {
                        try { Directory.Delete(dir, false); } catch (Exception ex) { Swallow.Note("Uninstall.DropScratch, delete dir", ex); }
                        continue;
                    }
                }
                catch { continue; }

                int n = 0;
                long bytes = Measure(dir, ref n);
                try
                {
                    DeleteTree(dir);
                    freed += bytes;
                    Went(removed, "the setup leftovers in " + dir);
                    if (say != null) say("Removed the setup leftovers in " + dir + ".");
                }
                catch (Exception ex)
                {
                    if (say != null)
                        say("Could not remove " + dir + ": " + Failure.Why("Uninstall, removing " + dir, ex, dir) + "." +
                            "  Nothing uses that folder, so it is safe to delete by hand.");
                }
            }
            return freed;
        }

        public static long Measure(string dir, ref int files)
        {
            long total = 0;
            try
            {
                foreach (string f in Directory.GetFiles(dir)) { try { total += new FileInfo(f).Length; files++; } catch (Exception ex) { Swallow.Note("Uninstall.Measure, file length", ex); } }
                foreach (string d in Directory.GetDirectories(dir))
                {
                    // Never walk through a junction while measuring either.
                    try { if ((new DirectoryInfo(d).Attributes & FileAttributes.ReparsePoint) != 0) continue; } catch { continue; }
                    total += Measure(d, ref files);
                }
            }
            catch (Exception ex) { Swallow.Note("Uninstall.Measure", ex); }
            return total;
        }

        /// <summary>
        /// The files a collection install put into the person's own Skyrim, and
        /// how many bytes they come to.
        ///
        /// Setup and launcher updates record the files they put there. Nothing is
        /// guessed from what happens to be in the game folder, because most of
        /// what is in there belongs to Bethesda or to Vortex, and the one thing
        /// this must never do is delete either.
        /// </summary>
        public static string[] OurGameFiles(Config cfg, out long bytes, out int count)
        {
            bytes = 0; count = 0;
            var outp = new System.Collections.Generic.List<string>();
            string into = InstalledInto(cfg);
            if (into.Length == 0) return outp.ToArray();

            string list = Path.Combine(Paths.ProfileDir, "installed-into-game.txt");
            if (!File.Exists(list)) return outp.ToArray();

            // Anything Vortex is deploying is the collection's, whatever our
            // own list says. A mod that happens to ship a file at a path we
            // also wrote would otherwise be taken out from under it.
            //
            // Read through OwnGame, which knows both of Vortex's records: the
            // one under Data and the one in the game's root. The root record is
            // where the script extender's loader and its dlls are listed, so
            // reading only the Data one counted those as ours and offered to
            // delete files that belong to a mod.
            System.Collections.Generic.HashSet<string> vortex;
            try { vortex = OwnGame.DeployedIn(into); }
            catch { vortex = new System.Collections.Generic.HashSet<string>(StringComparer.OrdinalIgnoreCase); }

            string game;
            try { game = Path.GetFullPath(into).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar; }
            catch { return outp.ToArray(); }

            foreach (string raw in SetupOwnership.PathsIn(list, into))
            {
                string rel = (raw ?? "").Trim();
                if (rel.Length == 0) continue;
                if (vortex.Contains(rel)) continue;

                string full;
                try { full = Path.GetFullPath(Path.Combine(into, rel)); }
                catch { continue; }
                // A relative path with .. in it would escape the game folder.
                if (!full.StartsWith(game, StringComparison.OrdinalIgnoreCase)) continue;
                if (!File.Exists(full)) continue;

                try { bytes += new FileInfo(full).Length; } catch (Exception ex) { Swallow.Note("Uninstall.OurGameFiles, file length", ex); }
                count++;
                outp.Add(full);
            }
            return outp.ToArray();
        }

        /// <summary>
        /// Deletes those files and then any folder under the game that our own
        /// removal left empty. Runs in process rather than in the handover
        /// script, because the script's last fence refuses anything outside
        /// Root and that fence is worth keeping exactly as it is.
        /// </summary>
        /// <summary>
        /// The Skyrim the installer wrote into. Under the collection that is the
        /// Steam copy. With Thornswood's own folder (OwnGame) it is the Steam
        /// copy the folder was made from: an install that did not choose the
        /// folder in the setup window put its files in there before the folder
        /// existed, and the first start after the folder is made takes them
        /// back out (OwnGame.CleanSteamCopy, #1226), which empties the list.
        /// One that chose it wrote nothing there and has no list. Empty for an
        /// install that never wrote into a Steam copy at all, which is an own
        /// Game folder from an installer older than the collection. Not
        /// Paths.Game under the collection: with the folder chosen and not
        /// made yet that is Profile\Payload.
        /// </summary>
        static string InstalledInto(Config cfg)
        {
            if (Paths.Collection) return Paths.SteamCopy;
            try
            {
                if (OwnGame.Active) return OwnGame.Source(cfg);
            }
            catch (Exception ex) { Swallow.Note("Uninstall.InstalledInto, OwnGame source", ex); }
            return "";
        }

        static int RemoveOurGameFiles(Config cfg, Action<string> say)
        {
            long bytes; int count;
            string[] ours = OurGameFiles(cfg, out bytes, out count);
            if (ours.Length == 0) return 0;

            say("Taking Thornswood's files back out of your Skyrim...");
            var dirs = new System.Collections.Generic.HashSet<string>(StringComparer.OrdinalIgnoreCase);
            int gone = 0;
            foreach (string f in ours)
            {
                try
                {
                    string d = Path.GetDirectoryName(f);
                    File.SetAttributes(f, FileAttributes.Normal);
                    File.Delete(f);
                    gone++;
                    if (!string.IsNullOrEmpty(d)) dirs.Add(d);
                }
                catch (Exception ex) { Swallow.Note("Uninstall.RemoveOurGameFiles", ex); }
            }

            // Deepest first, so a folder that only held other empty folders goes
            // too. Never recursive, never forced: a directory with anything left
            // in it stays, which is what keeps this away from Vortex's files.
            string game;
            try { game = Path.GetFullPath(InstalledInto(cfg)).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar; }
            catch { return gone; }
            var ordered = new System.Collections.Generic.List<string>(dirs);
            ordered.Sort(delegate(string a, string b) { return b.Length.CompareTo(a.Length); });
            foreach (string d in ordered)
            {
                string cur = d;
                while (!string.IsNullOrEmpty(cur) &&
                       cur.StartsWith(game, StringComparison.OrdinalIgnoreCase))
                {
                    try
                    {
                        if (Directory.GetFileSystemEntries(cur).Length != 0) break;
                        Directory.Delete(cur, false);
                        cur = Path.GetDirectoryName(cur);
                    }
                    catch { break; }
                }
            }
            return gone;
        }

        static void Kill()
        {
            try { Checks.CloseGame(); } catch (Exception ex) { Swallow.Note("Uninstall.Kill, process", ex); }
        }

        /// <summary>
        /// Every shortcut to this launcher, the pinned taskbar copy and the one
        /// in the install folder among them (Icons.Drop, #3205). A pin left
        /// behind keeps its name, and the next install's pin becomes
        /// "Thornswood (2)".
        /// </summary>
        static int DropShortcuts()
        {
            try { return Icons.Drop(Icons.Exe); } catch (Exception ex) { Swallow.Note("Uninstall.DropShortcuts", ex); return 0; }
        }

        /// <summary>
        /// Everything that can be done from inside a running launcher. Returns
        /// what is left for the handover script, or an empty array if nothing
        /// is.
        ///
        /// What it takes away is added to <paramref name="removed"/> as it
        /// goes, in words for the person, so the one message the uninstall
        /// ends with can say truly what went (#5271). It used to end a stop
        /// with "Nothing was removed" whatever had gone before it: the
        /// shortcut and the Installed apps entry go early, and a stop after
        /// them still said so.
        /// </summary>
        public static string[] Begin(Config cfg, bool deleteMods, Action<string> say, List<string> removed = null)
        {
            say("Closing the game...");
            Kill();

            // Hold still has our files open, and Keep has other servers'
            // plugins moved into Profile\Parked. Moved, not copied. With saves
            // not kept, Profile is one of the folders this hands to the
            // removal script, so uninstalling while the game was up took
            // somebody else's plugin with it and left that launcher with
            // nothing to put back. Both calls are safe whether or not the game
            // ever ran, and neither throws.
            Hold.Release();
            // The menu theme plays from Profile\Music, and a file this process
            // has open is one Windows will not delete. On One on 12 Nov 2026
            // that one file stopped all of Profile going, the Discord sign-in
            // and the log with it. End returns once the track is let go, and
            // nothing plays it again before the launcher closes.
            MenuMusic.End();
            int back = Keep.Unpark();
            if (back > 0)
                say(back + (back == 1 ? " plugin" : " plugins") + " from another server or build put back.");

            say("Putting the Windows Skyrim folders back...");
            Swap.Restore();

            // Refusing to continue while a junction is still live is the whole
            // safety property of this. Better a failed uninstall than a deleted
            // saves folder.
            foreach (string win in new[] { Paths.WinMyGames, Paths.WinLocalAD })
            {
                try
                {
                    if (Directory.Exists(win) &&
                        (new DirectoryInfo(win).Attributes & FileAttributes.ReparsePoint) != 0)
                    {
                        throw new Exception(
                            "Windows' Skyrim folder is still redirected at this build:\n\n    " + win +
                            "\n\nClose Skyrim, press Scan and then Fix on Diagnostics, which puts it back, and try again.");
                    }
                }
                catch (Exception ex) when (ex.GetType() != typeof(Exception)) { Swallow.Note("Uninstall, reading whether " + win + " is redirected", ex); }
            }

            // A leftover backup folder means the person's own My Games or
            // LocalAppData is still parked beside where Windows looks for it
            // and Restore could not put it back. Taking this build away now
            // would remove the launcher that knows about that folder and leave
            // them with a name nothing reads. Better a failed uninstall.
            foreach (string win in new[] { Paths.WinMyGames, Paths.WinLocalAD })
            {
                string bak = win + ".st-backup";
                if (Directory.Exists(bak))
                {
                    throw new Exception(
                        "Your own Skyrim folder is still set aside at:\n\n    " + bak +
                        "\n\nClose Skyrim, press Scan and then Fix on Diagnostics, which puts it back, and try again. " +
                        "If it still will not go back, move what is in that folder into\n\n    " + win +
                        "\n\nyourself, delete the empty one it came from, and run this again.");
                }
            }

            say("Removing the shortcut...");
            int shortcuts = DropShortcuts();
            if (shortcuts > 0) Went(removed, shortcuts == 1 ? "the launcher's shortcut" : shortcuts + " shortcuts to the launcher");

            // And the entry in Windows Settings, Installed apps. Before the
            // files go, so a half finished uninstall never leaves a listing
            // whose uninstall button points at a launcher that is not there.
            if (Register.Forget()) Went(removed, "its entry in Installed apps");

            say("Clearing the setup leftovers...");
            DropScratch(say, removed);

            // A collection install has no Game folder of ours, but it did write
            // our own content into the person's Steam copy. That comes back out
            // here, from the list the installer left, and nothing else in that
            // folder is touched. The same for an install that began that way
            // and then made Thornswood's own folder: the folder goes with the
            // rest in Targets, and what the installer left in the Steam copy
            // goes here.
            if (deleteMods && InstalledInto(cfg).Length > 0)
            {
                int gone = RemoveOurGameFiles(cfg, say);
                if (gone > 0)
                {
                    say(gone.ToString("n0") + " files removed from your Skyrim on Steam.");
                    Went(removed, gone.ToString("n0") + " of its files in your Skyrim on Steam");
                }
            }

            return Targets(deleteMods);
        }

        static void Went(List<string> removed, string what)
        {
            if (removed != null) removed.Add(what);
        }

        /// <summary>
        /// The old Game folders an install moved aside (InstallSteps.Run,
        /// #4705), each Root\Game-old-<minute>. Found by that exact shape and
        /// nothing looser, so a folder somebody named Game-old-mine is not
        /// one of them.
        ///
        /// The install moves one aside when it finds a Game folder the
        /// launcher did not make, and asks first: the launcher reads that
        /// folder instead of the Steam copy, so it cannot stay. Nothing here
        /// knew the name, so an uninstall left it, the install folder was
        /// never empty, and the farewell called it "not Thornswood's" though
        /// Thornswood put it there (#5821). It is the game copy an earlier
        /// install used, so it goes with the game files when the uninstall
        /// is told to remove them, named on the uninstall's first question
        /// with its size; told to keep them, it stays and the farewell says
        /// what it is.
        /// </summary>
        public static string[] Parked()
        {
            var l = new System.Collections.Generic.List<string>();
            try
            {
                if (string.IsNullOrEmpty(Paths.Root) || !Directory.Exists(Paths.Root)) return l.ToArray();
                foreach (string d in Directory.GetDirectories(Paths.Root, InstallSteps.ParkedPrefix + "*"))
                {
                    string n = Path.GetFileName(d);
                    DateTime when;
                    if (n.Length != InstallSteps.ParkedPrefix.Length + InstallSteps.ParkedStamp.Length) continue;
                    if (!n.StartsWith(InstallSteps.ParkedPrefix, StringComparison.Ordinal)) continue;
                    if (!DateTime.TryParseExact(n.Substring(InstallSteps.ParkedPrefix.Length), InstallSteps.ParkedStamp,
                                                System.Globalization.CultureInfo.InvariantCulture,
                                                System.Globalization.DateTimeStyles.None, out when)) continue;
                    l.Add(d);
                }
            }
            catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException) { Swallow.Note("Uninstall.Parked", ex); }
            l.Sort(StringComparer.OrdinalIgnoreCase);
            return l.ToArray();
        }

        /// <summary>
        /// Everything in Profile except what a kept game copy needs: its
        /// record (OwnGame) and an own folder not made yet (Payload).
        /// </summary>
        static string[] ProfileButGame()
        {
            var l = new System.Collections.Generic.List<string>();
            if (!Directory.Exists(Paths.ProfileDir)) return l.ToArray();
            foreach (string e in Directory.GetFileSystemEntries(Paths.ProfileDir))
            {
                string n = Path.GetFileName(e);
                if (n.Equals("OwnGame", StringComparison.OrdinalIgnoreCase) ||
                    n.Equals("Payload", StringComparison.OrdinalIgnoreCase)) continue;
                l.Add(e);
            }
            return l.ToArray();
        }

        /// <summary>
        /// What the handover script deletes once the launcher has exited, and
        /// nothing else: Begin has done everything that needs the launcher
        /// running by the time this is asked. Deletes nothing itself, so
        /// launcher\tests\test-3679-local-keep.ps1 runs it against a scratch install.
        /// </summary>
        public static string[] Targets(bool deleteMods)
        {
            var leave = new System.Collections.Generic.List<string>();

            // The Game folder is only ours to delete in an install that built
            // one. Under the collection Paths.Game is the Skyrim the person
            // owns on Steam, and the mods in it are Vortex's hardlinks. Adding
            // it here would hand rmdir /s /q their entire game, so it is not
            // added, whatever the box said. Purge Mods in Vortex is what takes
            // the mods out, and the launcher says so on the uninstall page.
            // With the own folder chosen and not made yet, Paths.Game is
            // Profile\Payload, Thornswood's own files under Root, and it goes
            // with the mods even when the saves in Profile stay (#1226).
            if (deleteMods && (!Paths.Collection || Paths.OwnFirst)) leave.Add(Paths.Game);
            // The old Game folders an install moved aside go with the game
            // files, under the collection too: that is where the install
            // moves one aside (Parked, #5821).
            if (deleteMods) leave.AddRange(Parked());
            // Independent of the game copy. A first download can be
            // interrupted before the launcher ever makes Root\Game.
            if (deleteMods && ModlistUninstall.Ours()) leave.Add(OwnGame.ModsFolder);

            leave.Add(Paths.Personal);
            // Profile and config.json go whole. There was a box, "Keep this
            // build's saves and settings", that kept them for a reinstall,
            // because the character list and every setting lived only here.
            // They are kept with the Discord account on the site now
            // (#5938, #5939), and a SkyMP character was never a save on
            // this PC, so nothing in Profile is the person's to keep.
            //
            // Except, when the game copy stays, the record that says what it
            // is: Paths.Init knows Root\Game as Thornswood's own folder only
            // by Profile\OwnGame\files.txt beside it, and an own folder not
            // made yet waits in Profile\Payload. Without them a reinstall
            // would not reuse the copy it was kept for.
            if (deleteMods) leave.Add(Paths.ProfileDir);
            else leave.AddRange(ProfileButGame());
            leave.Add(Paths.CfgFile);
            // The rest of what setup and updating left in the install folder.
            //
            // Finish already tries to remove the install folder itself when
            // both boxes say delete, and it only works on an empty one so that
            // anything a person put there by hand survives. It has never once
            // succeeded, because these sit beside the folders above and nothing
            // took them out: _dist alone was 1.5 GB of downloaded packs and the
            // setup exe on the machine this was found on. So a full uninstall
            // said it was done and left the folder there with most of a
            // download still in it.
            //
            // _dist is pure leftovers; DropScratch's own note says nothing in
            // there is ever read again once setup has run. tools is the handful
            // of scripts shipped beside the launcher. The shortcut in the
            // install folder went with the others in DropShortcuts.
            //
            // _quarantine is deliberately NOT here. It holds files taken out of
            // somebody's game and set aside, another server's among them, and
            // those are not ours to destroy on the way out. It keeps the folder
            // from being empty, which is the right outcome: the folder staying
            // is how anybody finds out it is still holding something.
            leave.Add(Path.Combine(Paths.Root, "_dist"));
            leave.Add(Path.Combine(Paths.Root, "tools"));
            // The note on where the SkyMP source is. The install puts it here
            // (InstallSteps.cs), beside the folders above, so without this line the
            // install folder is never empty and the farewell calls our own
            // note "not Thornswood's".
            leave.Add(Path.Combine(Paths.Root, "SOURCE CODE.txt"));
            // The licence texts the install puts beside SOURCE CODE.txt: the GPL
            // and AGPL (issue #421) and the launcher's libraries' (#4823).
            foreach (string lic in InstallSteps.LicenceFiles) leave.Add(Path.Combine(Paths.Root, lic));
            // The libraries' licence texts SOURCE CODE.txt lists (issue #3099).
            leave.Add(Path.Combine(Paths.Root, "licences"));

            leave.Add(Paths.LauncherDir);
            return leave.ToArray();
        }

        /// <summary>
        /// Deletes every target the running launcher is not inside, here and
        /// now, and returns the ones it is inside, which only the handover
        /// script can take once it has exited. Under Velopack the launcher runs
        /// from %LocalAppData%\Thornswood, outside Root, so nothing is left for
        /// the script but the install folder itself.
        ///
        /// Everything used to go to the script, which deleted it after this
        /// launcher had closed, with nothing stopping another launcher from
        /// opening on the same install meanwhile. On One on 8 Nov Patrick
        /// uninstalled from the launcher, opened it again, and the script went
        /// on deleting Root\Game, the Discord sign-in and the log under the
        /// launcher he had just opened: the update found 114 of its files gone
        /// part way, and what it wrote back was taken for the game folder.
        /// Deleting here, while this launcher still holds the install's mutex
        /// (Shell.MutexName), means a launcher opened meanwhile is told one is
        /// already running instead of starting on a half deleted install.
        ///
        /// Fenced to Root like the script: a target outside it is dropped.
        /// What could not be deleted stays, and the farewell names it.
        /// </summary>
        public static string[] RemoveNow(string[] targets, string runningFrom)
        {
            string root;
            try { root = Path.GetFullPath(Paths.Root).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar; }
            catch { return new string[0]; }
            if (root.Length < 4) return new string[0];
            string from = "";
            try { from = Path.GetFullPath(runningFrom ?? "").TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar; } catch (Exception ex) when (ex is ArgumentException || ex is NotSupportedException || ex is PathTooLongException || ex is System.Security.SecurityException) { Swallow.Note("Uninstall.RemoveNow, running from", ex); }

            var later = new System.Collections.Generic.List<string>();
            string mods = Path.Combine(root, "Mods");
            foreach (string t in targets)
            {
                if (string.IsNullOrEmpty(t)) continue;
                string full;
                try { full = Path.GetFullPath(t).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar); }
                catch { continue; }
                if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase)) continue;
                if (string.Equals(full, mods, StringComparison.OrdinalIgnoreCase))
                {
                    if (!from.StartsWith(mods + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                        ModlistUninstall.Remove();
                    continue;
                }
                if (full.StartsWith(mods + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) continue;
                if (from.Length > 0 && from.StartsWith(full + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) { later.Add(full); continue; }
                try
                {
                    if (Directory.Exists(full))
                    {
                        bool link = (new DirectoryInfo(full).Attributes & FileAttributes.ReparsePoint) != 0;
                        if (link) Directory.Delete(full, false); else DeleteTree(full);
                    }
                    else if (File.Exists(full))
                    {
                        File.SetAttributes(full, FileAttributes.Normal);
                        File.Delete(full);
                    }
                }
                catch (Exception ex) { Swallow.Note("Uninstall.RemoveNow, " + full, ex); }
            }
            return later.ToArray();
        }

        /// <summary>
        /// Hands the rest to cmd and returns: what RemoveNow left, the empty
        /// install folder and the farewell. The launcher has to be gone before
        /// its own folder can go, so this waits on the process id rather than
        /// guessing at a delay.
        ///
        /// Null once the script is running, which is when the launcher may
        /// close. Otherwise the reason it is not, said for the person: the
        /// caller keeps the launcher open and says what was and was not
        /// removed (#5271). Until then a script that could not be made
        /// returned here as if it had been, and the launcher closed with its
        /// folder, the install folder and the farewell all left undone and
        /// nothing said.
        /// </summary>
        public static string Finish(string[] targets, bool deleteMods, bool appToo = true, IList<string> removed = null)
        {
            // Said after the deletes in the script, so it reports what is
            // actually there rather than what was expected to be.
            // The farewell is the uninstall's last word once the launcher has
            // gone, so without it there is no handing over: the script would
            // end the uninstall with no message at all, which is what #5271
            // is about. Its reason goes back like the script's own, and the
            // launcher stays open and says what was and was not removed.
            string note;
            try { note = WriteFarewell(deleteMods, removed); }
            catch (Exception ex)
            {
                return "The launcher could not write the message the uninstall ends with, so it did not hand over the rest: " +
                       Failure.Why("Uninstall.Finish, the farewell", ex) + ".";
            }

            string folder = appToo ? AppFolder() : null;
            // Velopack's small starter beside current\, which a person may
            // have made a shortcut to. Its uninstall takes those too.
            if (folder != null) Icons.Drop(Path.Combine(folder, Path.GetFileName(Icons.Exe)));
            string text = Script(targets, Process.GetCurrentProcess().Id, note,
                                 appToo ? AppUninstaller() : null, InstallPlace.RecordFile, folder);
            string why;
            if (text == null)
            {
                // Script's fence: Root is a whole drive, or not a path at all.
                why = "The launcher will not hand over the rest of the uninstall, because the install folder it would delete is not one it can fence safely:\n\n    " + Paths.Root;
            }
            else
            {
                try
                {
                    string script = Path.Combine(Path.GetTempPath(), "thornswood-uninstall.cmd");
                    // UTF-8 with no byte order mark, to match the chcp at the top. The
                    // machine's ANSI code page cannot hold every path this may name.
                    File.WriteAllText(script, text, new UTF8Encoding(false));

                    var psi = new ProcessStartInfo("cmd.exe", "/c \"" + script + "\"");
                    psi.CreateNoWindow = true;
                    psi.UseShellExecute = false;
                    psi.WorkingDirectory = Path.GetTempPath();
                    Process.Start(psi);
                    return null;
                }
                catch (Exception ex)
                {
                    why = "The launcher could not start the rest of the uninstall: " + Failure.Why("Uninstall.Finish, the handover script", ex) + ".";
                }
            }

            try { File.Delete(note); } catch (Exception ex) { Swallow.Note("Uninstall.Finish, clearing the unused farewell", ex); }
            return why;
        }

        /// <summary>What an uninstall came to (Run).</summary>
        public sealed class Outcome
        {
            /// <summary>The handover script is running: the launcher closes now, and the farewell, read off the disk once the deletes are done, is the last word.</summary>
            public bool Handed;

            /// <summary>When it was not handed over: why, what went and what is still there, for the one message the launcher shows.</summary>
            public string Message;
        }

        /// <summary>
        /// The whole uninstall once both questions are answered, the closing
        /// of the game among it, for a thread that is not the window's
        /// (#5271). Each step is said through say as it starts, and the window
        /// posts each line back to its own thread, so it shows as it happens.
        ///
        /// Until #5271 Begin ran on the window's thread. Closing the game
        /// alone waits up to a minute for a stuck one (Checks.CloseGame), so
        /// the window froze, and none of its status lines were drawn until it
        /// was over.
        /// </summary>
        public static Outcome Run(Config cfg, bool deleteMods, Action<string> say, string runningFrom)
        {
            var removed = new List<string>();
            string[] rest;
            try { rest = Begin(cfg, deleteMods, say, removed); }
            catch (Exception ex)
            {
                string stopped = Failure.Say("Uninstall.Run", ex);
                say("Uninstall stopped: " + stopped);
                return new Outcome { Message = Stopped(stopped, removed) };
            }

            say(Array.IndexOf(rest, OwnGame.ModsFolder) >= 0
                ? "Checking Mod Organizer 2 files and removing Thornswood's copies. Large collections can take several minutes."
                : "Removing Thornswood's folders. The launcher closes when it finishes.");
            // What was there before RemoveNow, so a stop after it names only
            // what this uninstall really took away. The folders go while this
            // launcher still holds the install's mutex, so one opened
            // meanwhile cannot start on a half deleted install.
            string[] there = Present(rest);
            string[] later = rest;
            try { later = RemoveNow(rest, runningFrom); }
            catch (Exception ex) { Swallow.Note("Uninstall.Run, removing", ex); }

            string why = Finish(later, deleteMods, true, removed);
            if (why == null) return new Outcome { Handed = true };
            say("Uninstall stopped: " + why);
            return new Outcome { Message = NotHanded(why, removed, there) };
        }

        /// <summary>
        /// The message for an uninstall that stopped in Begin: why, and what
        /// it had already taken away, which is nothing only when nothing went.
        /// </summary>
        public static string Stopped(string stopped, IList<string> removed)
        {
            if (removed == null || removed.Count == 0) return stopped + "\n\nNothing was removed.";
            return stopped + "\n\nIt had already removed:\n\n" + Lines(removed) +
                   "\n\nEverything else is still there. Uninstall again once that is put right, and it carries on from where it stopped.";
        }

        /// <summary>
        /// The message for an uninstall that could not hand over to its
        /// script: why, what went (Begin's steps, and each of there that is
        /// gone now) and what is still there, read off the disk.
        /// </summary>
        public static string NotHanded(string why, IList<string> removed, string[] there)
        {
            var went = new List<string>();
            if (removed != null) went.AddRange(removed);
            var still = new List<string>();
            foreach (string p in there ?? new string[0])
            {
                if (Exists(p)) still.Add(p); else went.Add(p);
            }
            var sb = new StringBuilder(why);
            sb.Append(went.Count == 0 ? "\n\nNothing was removed." : "\n\nRemoved:\n\n" + Lines(went));
            if (still.Count > 0) sb.Append("\n\nStill there:\n\n").Append(Lines(still));
            sb.Append("\n\nThe launcher has stayed open. Uninstall again once that is put right. Check for personal files before deleting anything yourself.");
            return sb.ToString();
        }

        static string[] Present(string[] paths)
        {
            var l = new List<string>();
            foreach (string p in paths ?? new string[0])
                if (!string.IsNullOrEmpty(p) && Exists(p)) l.Add(p);
            return l.ToArray();
        }

        static bool Exists(string p)
        {
            return Directory.Exists(p) || File.Exists(p);
        }

        static string Lines(IEnumerable<string> items)
        {
            var sb = new StringBuilder();
            foreach (string s in items)
            {
                if (sb.Length > 0) sb.Append('\n');
                sb.Append("    ").Append(s);
            }
            return sb.ToString();
        }

        /// <summary>
        /// Velopack's own uninstall, when it runs without Thornswood's: its
        /// hook (Velo.Start), in a process that must show nothing and be gone
        /// within 30 seconds. Its entry in Installed apps is hidden
        /// (Register.HideVelopackEntry), but Update.exe --uninstall can still
        /// be run by hand or by a package manager, and on its own it removed
        /// only the launcher's folder: Root stayed, and Windows' Skyrim folders
        /// stayed pointed into it with nothing left that knew how to put them
        /// back (#5932).
        ///
        /// So it does what Thornswood's uninstall does with nobody to ask:
        /// everything goes, the Skyrim folders are put back first, and a
        /// failure there stops it with nothing removed (Begin throws). The
        /// script waits for this process to exit. Start it before checking
        /// Mods so even a timeout leaves the farewell to report what stayed.
        /// Only the launcher can check those files, so they never go to cmd.
        /// Velopack removes its own folder without a second call.
        ///
        /// Thornswood's own uninstall deletes the record of Root before it runs
        /// Update.exe (Script), so when it is what started Velopack's, this
        /// finds no install and does nothing.
        /// </summary>
        public static void FromVelopack()
        {
            try
            {
                string root = InstallPlace.Recorded();
                if (string.IsNullOrEmpty(root)) return;
                // This callback runs before Main takes the install lock. Do
                // not race another launcher writing a modlist into this root.
                using var mutex = new System.Threading.Mutex(true, Shell.MutexName(Array.Empty<string>(), root), out bool fresh);
                if (!fresh) { Swallow.Say("Uninstall.FromVelopack", "The launcher is still using this install."); return; }
                Paths.Init(root);
                string why = WhyNot();
                if (why != null) { Swallow.Say("Uninstall.FromVelopack", why); return; }
                Config cfg = Config.Load(Paths.CfgFile);
                string[] rest = Begin(cfg, true, delegate(string m) { Swallow.Say("Uninstall.FromVelopack", m); });
                string notHanded = Finish(rest, true, false);
                if (notHanded != null) Swallow.Say("Uninstall.FromVelopack", notHanded);
                else if (Array.IndexOf(rest, OwnGame.ModsFolder) >= 0)
                    RemoveNow(new[] { OwnGame.ModsFolder }, Path.GetDirectoryName(Environment.ProcessPath));
            }
            catch (Exception ex) { Swallow.Note("Uninstall.FromVelopack, stopped", ex); }
        }

        /// <summary>
        /// Velopack's Update.exe for this install, or null for a launcher
        /// Velopack did not install (a build into a test root).
        ///
        /// Velopack's setup puts the launcher itself in a folder of its own,
        /// %LocalAppData%\Thornswood, with Desktop and Start menu shortcuts and
        /// an entry of its own in Installed apps (Velo.cs). Nothing here took
        /// any of that away: the uninstall removed Root and its own Installed
        /// apps entry, and on One on 12 Nov 2026 the setup run afterwards said
        /// Thornswood was already installed, with the whole 1.3.20 install
        /// still in that folder. Velopack's own uninstall is what removes all
        /// three, and the handover script runs it once this launcher has gone.
        ///
        /// Null too when Velopack's entry is another install's: its uninstall
        /// would take that entry away. AppFolder is what goes then.
        /// </summary>
        static string AppUninstaller()
        {
            try
            {
                if (!Velo.Installed) return null;
                string exe = Velo.Locator.UpdateExePath;
                return string.IsNullOrEmpty(exe) || EntryIsAnothers() ? null : exe;
            }
            catch (Exception ex) { Swallow.Note("Uninstall.AppUninstaller", ex); return null; }
        }

        /// <summary>
        /// Velopack's folder for this launcher, for the handover script to
        /// delete itself when Velopack's uninstall must not run, else null
        /// (#10708). With two Thornswood launchers on one PC, Velopack's one
        /// entry is the last one's that wrote it, and its uninstall, run from
        /// the other, deleted that entry by name. The rest of what it does,
        /// the folder and the shortcuts, is done here without it.
        /// </summary>
        static string AppFolder()
        {
            try
            {
                if (!Velo.Installed || string.IsNullOrEmpty(Velo.Locator.UpdateExePath) || !EntryIsAnothers()) return null;
                return FencedAppFolder(Velo.Locator.RootAppDir, Environment.ProcessPath);
            }
            catch (Exception ex) { Swallow.Note("Uninstall.AppFolder", ex); return null; }
        }

        /// <summary>
        /// The folder root, when the launcher at exe runs from the current
        /// folder directly in it, which is the layout Velopack gives it. Null
        /// for anything else, so the script is never told to delete a folder
        /// that is not this launcher's.
        /// </summary>
        public static string FencedAppFolder(string root, string exe)
        {
            if (string.IsNullOrEmpty(root) || string.IsNullOrEmpty(exe) || !Path.IsPathFullyQualified(root)) return null;
            string full = Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            if (full.Length < 4) return null;
            string from = Path.GetDirectoryName(Path.GetFullPath(exe));
            return string.Equals(from, Path.Combine(full, "current"), StringComparison.OrdinalIgnoreCase) ? full : null;
        }

        static bool EntryIsAnothers()
        {
            var l = Velo.Locator;
            // A launcher in a folder Velopack cannot write in is given an
            // Update.exe in %LocalAppData%\{app id}, where an ordinary install
            // lives, and Update.exe uninstalls the folder it is in.
            string beside = Path.Combine(l.RootAppDir, "Update.exe");
            if (!string.Equals(Path.GetFullPath(l.UpdateExePath), Path.GetFullPath(beside), StringComparison.OrdinalIgnoreCase)) return true;
            // Unread, it may be another's, and is left.
            try { return Register.VelopackEntryIsAnothers(l.AppId, beside); }
            catch (Exception ex) { Swallow.Note("Uninstall.EntryIsAnothers", ex); return true; }
        }

        /// <summary>
        /// The handover script's text: wait for process waitFor to exit, delete
        /// the targets that are under Root, run Velopack's own uninstall when
        /// updateExe names it, or delete appFolder when that is given instead
        /// (AppFolder), then run the farewell note, when there is one.
        /// Null when Root cannot be fenced, and then nothing is deleted at all.
        /// </summary>
        public static string Script(string[] targets, int waitFor, string note, string updateExe = null, string rootRecord = null, string appFolder = null)
        {
            var sb = new StringBuilder();
            // Delayed expansion off whatever the PC sets (#6324) and the file
            // read as the UTF-8 Finish writes it in: CmdFile.Head says why.
            sb.Append(CmdFile.Head);
            sb.AppendLine(":wait");
            sb.AppendLine("tasklist /fi \"PID eq " + waitFor + "\" | find \"" + waitFor + "\" >nul 2>&1");
            sb.AppendLine("if not errorlevel 1 ( timeout /t 1 /nobreak >nul & goto wait )");

            // Last fence. Everything this script deletes has to live under
            // Root. Every caller already gets that right; this is here so that
            // one wrong path in a list somewhere can never turn into rmdir /s
            // /q pointed at somebody's game or their documents.
            //
            // Ended with the separator GetFullPath writes, not a typed
            // backslash. The same on Windows; elsewhere the typed one fenced
            // out every target, so the harnesses that run this off Windows
            // read a script with nothing in it (#8392). RemoveNow's fence is
            // written the same way.
            string root;
            try { root = Path.GetFullPath(Paths.Root).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar; }
            catch { return null; }
            if (root.Length < 4) return null;

            string mods = Path.Combine(root, "Mods") + Path.DirectorySeparatorChar;
            foreach (string t in targets)
            {
                if (string.IsNullOrEmpty(t)) continue;
                string full;
                try { full = Path.GetFullPath(t); }
                catch { continue; }
                if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase)) continue;
                // A whole-folder handover would also remove personal mods
                // and edited settings. Only ModlistUninstall may remove these.
                if ((full + Path.DirectorySeparatorChar).StartsWith(mods, StringComparison.OrdinalIgnoreCase)) continue;
                sb.AppendLine("rmdir /s /q \"" + CmdFile.Literal(full) + "\" 2>nul");
                sb.AppendLine("del /f /q \"" + CmdFile.Literal(full) + "\" 2>nul");
            }

            // An empty _quarantine is just a folder with a worrying name.
            //
            // Its contents are never deleted: they came out of somebody's game,
            // another server's among them. But once whatever was in it has been
            // put back or taken away, the folder itself is nothing. rmdir
            // without /s refuses a folder with anything at all in it, so this
            // takes the empty one and cannot touch the other.
            sb.AppendLine("rmdir \"" + CmdFile.Literal(Path.Combine(Paths.Root, "_quarantine")) + "\" 2>nul");

            // Then the install folder, on the same rule and for the same
            // reason. It used to be tried only when both boxes said delete,
            // which missed the case where somebody kept nothing but the folder
            // still had to go. rmdir refuses a folder that is not empty, so
            // trying it always is safe: anything left keeps it, which is the
            // point, and an install that really did remove everything no longer
            // leaves an empty Thornswood behind.
            sb.AppendLine("rmdir \"" + CmdFile.Literal(Paths.Root) + "\" 2>nul");

            // Then the launcher itself: Velopack's uninstall takes its folder,
            // its shortcuts and its Installed apps entry (AppUninstaller). Run
            // and waited for here, after this launcher has exited, because it
            // deletes the folder this launcher runs from. --silent, because
            // the farewell below is what says the uninstall is done.
            //
            // The record of where Root is goes first. Velopack's uninstall
            // runs this launcher's FromVelopack, and with no record that finds
            // no install to remove: a kept Profile stays kept.
            if (!string.IsNullOrEmpty(updateExe))
            {
                if (!string.IsNullOrEmpty(rootRecord))
                    sb.AppendLine("del /f /q \"" + CmdFile.Literal(rootRecord) + "\" 2>nul");
                sb.AppendLine("if exist \"" + CmdFile.Literal(updateExe) + "\" call \"" + CmdFile.Literal(updateExe) + "\" --uninstall --silent");
            }
            // The record of Root is in this folder and goes with it.
            else if (!string.IsNullOrEmpty(appFolder))
                sb.AppendLine("rmdir /s /q \"" + CmdFile.Literal(appFolder) + "\" 2>nul");

            // Last, say what survived and why. An empty note is no note: cmd
            // reads del /f /q "" as every file in its working folder (#6382).
            if (!string.IsNullOrEmpty(note))
            {
                sb.AppendLine("powershell -NoProfile -ExecutionPolicy Bypass -File \"" + CmdFile.Literal(note) + "\" >nul 2>&1");
                sb.AppendLine("del /f /q \"" + CmdFile.Literal(note) + "\" >nul 2>&1");
            }

            sb.AppendLine("del /f /q \"%~f0\" >nul 2>&1");
            return sb.ToString();
        }

        /// <summary>
        /// The note that comes up once everything has been deleted, listing what
        /// is still in the install folder and why.
        ///
        /// Written as its own PowerShell file rather than squeezed into the cmd,
        /// because the message has quotes and newlines in it and cmd's quoting
        /// rules are how the last three bugs in this file happened.
        ///
        /// It runs after the deletes, so it reports what actually survived
        /// rather than what was predicted. It is the uninstall's one last
        /// message, so it comes up when nothing is left too, saying so, with
        /// what the launcher took away outside the install folder before it
        /// handed over (removed, from Begin). It used to say nothing at all
        /// when the folder went, and an uninstall that worked ended with no
        /// word (#5271).
        /// </summary>
        public static string WriteFarewell(bool deleteMods, IList<string> removed = null)
        {
            var ps = new StringBuilder();
            ps.AppendLine("$ErrorActionPreference = 'SilentlyContinue'");
            ps.AppendLine("$root = " + PsQuote(Paths.Root));
            // Said whether or not anything is left (#5271). An install folder
            // emptied or gone used to end this with exit 0 and no word at all,
            // so an uninstall that worked was the one that said nothing.
            ps.AppendLine("$left = @()");
            ps.AppendLine("if (Test-Path -LiteralPath $root) { $left = @(Get-ChildItem -LiteralPath $root -Force | Select-Object -First 40) }");
            ps.AppendLine("if ((Test-Path -LiteralPath $root) -and -not $left) { Remove-Item -LiteralPath $root -Force }");
            // What the launcher took away outside the install folder before it
            // handed over (Begin): the shortcut, the Installed apps entry, its
            // files in the Steam copy. Gone already when this was written.
            var done = new StringBuilder();
            if (removed != null)
                foreach (string r in removed) done.Append(done.Length > 0 ? ", " : "").Append(PsQuote("    " + r));
            ps.AppendLine("$done = @(" + done + ")");
            ps.AppendLine();

            // One reason per thing that can still be there. Anything not named
            // here was not put there by Thornswood, which is itself the reason.
            ps.AppendLine("$why = @{}");
            ps.AppendLine("$why['_quarantine'] = 'files taken out of your game and set aside, another server''s among them. Not ours to delete.'");
            if (deleteMods)
                ps.AppendLine("$why['Mods'] = 'Personal files, edits and linked folders stay. If cleanup stopped early or a file was busy, review the remaining Mod Organizer 2 files here. Remove only those you no longer need.'");
            else if (ModlistUninstall.Ours())
                ps.AppendLine("$why['Mods'] = 'Thornswood''s Mod Organizer 2 files and downloads. You chose to keep them.'");
            else if (Directory.Exists(OwnGame.ModsFolder))
                ps.AppendLine("$why['Mods'] = 'You chose to keep mods, so this folder was left untouched.'");
            if (!deleteMods)
            {
                ps.AppendLine("$why['Game'] = 'Thornswood''s copy of the game. You chose to keep it, so a reinstall can reuse it.'");
                ps.AppendLine("$why['Profile'] = 'the record of Thornswood''s copy of the game, kept with it so a reinstall knows it.'");
                // Thornswood's, and kept because the game files were (#5821).
                foreach (string parked in Parked())
                    ps.AppendLine("$why[" + PsQuote(Path.GetFileName(parked)) +
                                  "] = 'Thornswood''s old game folder, which an earlier install moved aside. You chose to keep the game files, so it was kept.'");
            }
            // Whatever this uninstall set out to remove from the install folder
            // and is still there is Thornswood's and failed to go. It is said
            // so: on 12 Nov 2026 Profile could not be deleted and this called
            // it "not Thornswood's", which was wrong about the launcher's own
            // folder. Anything named nowhere is still not ours.
            foreach (string name in OursInRoot(deleteMods))
                ps.AppendLine("if (-not $why.ContainsKey(" + PsQuote(name) + ")) { $why[" + PsQuote(name) +
                              "] = 'Thornswood''s own. It should have gone, but could not be removed.' }");
            ps.AppendLine();

            // What the script was told to take out of Profile beside a kept
            // game copy and could not (a browser still closing, a file held
            // open). Named one by one, because "the record of Thornswood's
            // copy of the game" would be wrong about each of them (#3679).
            ps.AppendLine("$stuck = @()");
            if (!deleteMods)
            {
                foreach (string p in ProfileButGame())
                    ps.AppendLine("if (Test-Path -LiteralPath " + PsQuote(p) + ") { $stuck += '  ' + " + PsQuote(p) + " }");
            }
            ps.AppendLine();

            ps.AppendLine("$lines = foreach ($e in $left) {");
            ps.AppendLine("  $r = $why[$e.Name]");
            ps.AppendLine("  if (-not $r) { $r = 'not Thornswood''s, so it was left alone.' }");
            ps.AppendLine("  '  ' + $e.Name + '  -  ' + $r");
            ps.AppendLine("}");
            ps.AppendLine();

            ps.AppendLine("if ($left) {");
            ps.AppendLine("  $msg = \"Thornswood is uninstalled.`r`n`r`nThis was left at\" + \"`r`n`r`n    \" + $root + \"`r`n`r`n\" + ($lines -join \"`r`n\") + \"`r`n`r`nCheck for personal files before removing anything here.\"");
            ps.AppendLine("} else {");
            ps.AppendLine("  $msg = \"Thornswood is uninstalled. Nothing of it is left in`r`n`r`n    \" + $root");
            ps.AppendLine("}");
            ps.AppendLine("if ($stuck) { $msg += \"`r`n`r`nThese are not the record of the game copy and should have gone, but could not be removed. Delete them yourself:`r`n`r`n\" + ($stuck -join \"`r`n\") }");
            ps.AppendLine("if ($done) { $msg += \"`r`n`r`nAlso removed:`r`n`r`n\" + ($done -join \"`r`n\") }");
            ps.AppendLine("Add-Type -AssemblyName System.Windows.Forms");
            ps.AppendLine("[void][System.Windows.Forms.MessageBox]::Show($msg, 'Thornswood', 'OK', 'Information')");

            string note = Path.Combine(Path.GetTempPath(), "thornswood-farewell.ps1");
            File.WriteAllText(note, ps.ToString(), new UTF8Encoding(false));
            return note;
        }

        /// <summary>
        /// The names, in the install folder itself, of what Targets removes:
        /// the entries the farewell can find there afterwards. A target deeper
        /// down (what ProfileButGame takes out of Profile beside a kept game) is not
        /// one of them; the farewell names those by path.
        /// </summary>
        public static string[] OursInRoot(bool deleteMods)
        {
            var names = new System.Collections.Generic.List<string>();
            string root;
            try { root = Path.GetFullPath(Paths.Root).TrimEnd('\\', '/'); }
            catch (Exception ex) { Swallow.Note("Uninstall.OursInRoot, root", ex); return names.ToArray(); }
            foreach (string t in Targets(deleteMods))
            {
                if (string.IsNullOrEmpty(t)) continue;
                try
                {
                    string full = Path.GetFullPath(t).TrimEnd('\\', '/');
                    if (!string.Equals(Path.GetDirectoryName(full), root, StringComparison.OrdinalIgnoreCase)) continue;
                    string name = Path.GetFileName(full);
                    if (name.Length > 0 && !names.Contains(name)) names.Add(name);
                }
                catch (Exception ex) { Swallow.Note("Uninstall.OursInRoot, " + t, ex); }
            }
            return names.ToArray();
        }

        /// <summary>A path as a PowerShell single quoted string.</summary>
        static string PsQuote(string s)
        {
            return "'" + (s == null ? "" : s.Replace("'", "''")) + "'";
        }

    }
}
