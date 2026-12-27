using System;
using System.Collections.Generic;
using System.IO;

namespace Thornswood
{
    /// <summary>
    /// Takes a person's saved mod menu values out of Thornswood's own game
    /// folder before every Play (#9210), so every mod runs on the values
    /// Thornswood gives it.
    ///
    /// Patrick, 16 Dec: the server sets every mod's settings, and nobody
    /// changes them (#9209). The menus are gone, but two kinds of file still
    /// held one person's old choices, and each mod reads its file over its
    /// own defaults at every start:
    ///   - Data\MCM\Settings\*.ini, what MCM Helper saved from a mod's menu
    ///     (TrueHUD, Precision and the rest). The mod's own defaults are its
    ///     Data\MCM\Config\(mod)\settings.ini, which stays.
    ///   - Data\SKSE\Plugins\QuickLootIE\DefaultConfig.json, which the front
    ///     plugin wrote from QuickLoot's menu (#4511) and QuickLoot imports at
    ///     each session's start. QuickLoot's archive ships no such file, so
    ///     without it QuickLoot is at its own defaults.
    /// Until #9210 the launcher also put both back from the account's copy on
    /// thornswood.net before every Play (YourSettings), so they followed a
    /// person to any PC. What Thornswood sets is its own and is never in
    /// either place: the classic menus' values are the server's table
    /// (game/data/mod-settings.json), QuickLoot's DLL settings are
    /// game/ours/Data/SKSE/Plugins/QuickLootIE.json, and Ship never puts a
    /// file under Data\MCM\Settings or Data\SKSE\Plugins\QuickLootIE
    /// (Ship-Rules.ps1).
    ///
    /// Only in Thornswood's own folder, the way Leaks.CleanSynced works: the
    /// Steam copy's files are the person's own Skyrim's, which they may play
    /// without Thornswood. DropName takes this folder's name only, so a file
    /// shared with the Steam copy by hard link stays there.
    /// </summary>
    static class ModMenuFiles
    {
        /// <summary>The files, under the game folder.</summary>
        public const string SettingsDir = "Data\\MCM\\Settings";
        public const string QuickLoot = "Data\\SKSE\\Plugins\\QuickLootIE\\DefaultConfig.json";

        /// <summary>Takes them out. Returns a line for the log, or null when there were none.</summary>
        public static string TakeOut()
        {
            if (!OwnGame.Active) return null;
            return TakeOutOf(Paths.Game);
        }

        /// <summary>The same in the folder given, which TakeOut has found to be Thornswood's own.</summary>
        internal static string TakeOutOf(string game)
        {
            var gone = new List<string>();
            string settings = Path.Combine(game, SettingsDir);
            try
            {
                if (Directory.Exists(settings)) gone.AddRange(Directory.GetFiles(settings, "*.ini"));
            }
            catch (Exception ex) { Swallow.Note("ModMenuFiles.TakeOut, listing " + settings, ex); }
            string quickloot = Path.Combine(game, QuickLoot);
            if (File.Exists(quickloot)) gone.Add(quickloot);
            int n = 0;
            foreach (string f in gone)
            {
                try { OwnGame.DropName(f); n++; }
                catch (Exception ex) { Swallow.Note("ModMenuFiles.TakeOut, deleting " + f, ex); }
            }
            return n == 0 ? null
                : "Took out " + n + " saved mod menu file" + (n == 1 ? "" : "s") +
                  ", so every mod runs on the settings Thornswood gives it.";
        }
    }
}
