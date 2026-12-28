using System;
using System.Collections.Generic;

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
    /// They come from thornswood.net and are put back from there, at Play and
    /// by Fix (LockedFiles). What is left to ask here is the one thing that
    /// must stop Play (#405): a body in the folder that is nude, or cannot be
    /// read. Play asks before it starts the game (ShellPlay), and Scan shows it
    /// as a card (Upkeep). Fix can put it right only when the release names a
    /// covered body that is not in the folder, so nothing here promises it
    /// otherwise (#10587). At Play every file the release names is already in
    /// place, so there it is never Fix.
    /// </summary>
    static class GeneratedHere
    {
        /// <summary>What Look found: the problem alone, and what puts it right.</summary>
        internal sealed class Found
        {
            public string Problem;
            // This release names a covered body for each one that is wrong, and
            // it is not in the folder, so Fix asks thornswood.net for it.
            public bool FixAsks;
            public string WhatWill;
            // WhatWill is something done in Vortex (Issue.InVortex).
            public bool InVortex;
        }

        /// <summary>
        /// Why the game must not start on the bodies in Thornswood's own
        /// folder, and what puts it right, in words for Play's box; null when
        /// every one is covered (or this install has no folder of its own).
        /// </summary>
        public static string Problem()
        {
            Found f = Look();
            return f == null ? null : f.Problem + " " + f.WhatWill;
        }

        /// <summary>Problem, in its parts, for Scan. Reads the bodies in the game folder and writes nothing in it.</summary>
        internal static Found Look()
        {
            if (!OwnGame.Active) return null;
            CoveredResult r;
            try { r = CoveredBodies.Check(Paths.Game, true, null); }
            catch (Exception ex)
            {
                return new Found
                {
                    Problem = "Thornswood's bodies in its game folder could not be read (" + Failure.Why("GeneratedHere, the bodies", ex) + ").",
                    WhatWill = "Close Skyrim, Vortex and anything else that has them open, then press Play again. If it says this again, send the launcher log to staff in the Discord."
                };
            }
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
            var f = new Found { Problem = "A body in Thornswood's game folder is nude, or cannot be read" + which + ", so the game does not start on it (issue #405)." };
            var named = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (LockedList.Entry e in LockedList.Listed()) named.Add(e.Rel);
            if (LockedFiles.WouldFetch(r.Bad))
            {
                f.FixAsks = true;
                f.WhatWill = "Fix on the Diagnostics page asks thornswood.net for the covered one this release names.";
            }
            else if (r.Bad.Count > 0 && r.Bad.TrueForAll(named.Contains))
                f.WhatWill = "It is the one this release names, so Fix has no other to fetch. Tell staff in the Discord.";
            else
            {
                f.WhatWill = "This release names no covered one for Fix to fetch. If you added a body mod in Vortex, take it out of the Thornswood profile, press Deploy Mods, then press Scan on Diagnostics. If you did not, tell staff in the Discord.";
                f.InVortex = true;
            }
            return f;
        }
    }
}
