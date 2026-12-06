using System;
using System.IO;

namespace Thornswood
{
    /// <summary>
    /// What the bake on Make and Refresh says about Thornswood's profile
    /// before it copies the profile's plugin list into Profile\OwnGame
    /// (OwnGame.BakeVortexList). Issue #4613: four answers used to come out
    /// as two lines, so a log said a profile was not found when Vortex had
    /// two of that name, or had one whose plugins.txt was not written yet.
    /// Each now has its own words, and none tells anybody to make a profile
    /// when one is there.
    /// </summary>
    public static class VortexProfileWhy
    {
        /// <summary>
        /// The line to log, or null when <paramref name="dir"/> holds a
        /// plugins.txt to bake from. <paramref name="failed"/> is what finding
        /// the profile threw, and <paramref name="why"/> its reason in plain
        /// words (Failure.Why).
        /// </summary>
        public static string Line(string dir, Exception failed, string why)
        {
            const string Alone = "leaving Profile\\OwnGame plugin list alone";
            if (failed is VortexProfileState.DuplicateProfileException)
                return "OwnGame: Vortex has more than one Skyrim Special Edition profile named Thornswood, so which one holds the collection's order " +
                       "cannot be told; " + Alone + " until only one has that name.";
            if (failed != null)
                return "OwnGame: which Vortex profile is Thornswood's could not be told from Vortex's state (" + why +
                       "), which is not the same as there being none; " + Alone + " until it can be read.";
            if (dir == null)
                return "OwnGame: Vortex profile Thornswood was not found; " + Alone + " rather than copying Windows' live list from another profile.";
            if (!File.Exists(Path.Combine(dir, "plugins.txt")))
                return "OwnGame: the Thornswood profile at " + dir + " has no plugins.txt yet (Vortex writes it when it deploys that profile); " +
                       Alone + " until it has one.";
            return null;
        }
    }
}
