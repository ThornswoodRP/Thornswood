using System;

namespace Thornswood
{
    /// <summary>
    /// Checks Thornswood's animation, body and outfit files on this computer;
    /// it never builds them. Patrick, 14 Dec 2026: "every pc does not keep
    /// building, we do it". The machine that ships builds them once, in the
    /// ship root, with the collection's Pandora and BodySlide
    /// (GeneratedBuild.cs, run by scripts\mods\Build-Generated.ps1 from
    /// Ship.ps1), and every release carries them as Thornswood's own files
    /// (Ship-Rules.ps1 Test-ShipGenerated). From 27 Oct 2026 (#3715) until
    /// then every launcher built them before Play, which took minutes and came
    /// back after every change to the mod list.
    ///
    /// Shipped, they arrive and are put back like any file of a release (the
    /// packs, OursLost). What is left to ask here is the one thing that must
    /// stop Play (#405): a body in the folder that is nude, or cannot be read.
    /// Without the shipped bodies the collection's prebuilt CBBE 3BA body,
    /// which has no underwear, is what every woman wears. Play asks before it
    /// starts the game (ShellPlay), and Scan shows it as a card whose Fix puts
    /// the release's files back from the installed package (Upkeep).
    /// </summary>
    static class GeneratedHere
    {
        /// <summary>
        /// Why the game must not start on the bodies in Thornswood's own
        /// folder, or null when every one is covered (or this install has no
        /// folder of its own). Reads the six bodies; writes nothing.
        /// </summary>
        public static string Problem()
        {
            if (!OwnGame.Active) return null;
            CoveredResult r;
            try { r = CoveredBodies.Check(Paths.Game, true, null); }
            catch (Exception ex) { return "Thornswood's bodies in its game folder could not be read (" + Failure.Why("GeneratedHere, the bodies", ex) + ")."; }
            if (r.Nude == 0 && r.Unread == 0) return null;
            string which = "";
            foreach (string line in r.Lines)
            {
                string t = line.Trim();
                if (t.StartsWith("NUDE ", StringComparison.Ordinal) || t.StartsWith("UNREAD ", StringComparison.Ordinal))
                {
                    string[] w = t.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
                    if (w.Length > 1) { which = " (" + w[1] + ")"; break; }
                }
            }
            return "A body in Thornswood's game folder is nude, or cannot be read" + which + ", so the game does not start on it (issue #405). " +
                   "Thornswood's own covered bodies come with each release.";
        }
    }
}
