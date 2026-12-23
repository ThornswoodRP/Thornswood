using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Threading;
using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Threading;

namespace Thornswood
{
    // The collection card that names where the mods come from, drawn on
    // Diagnostics (#1170). It lives apart from Shell.cs because it is one
    // self-contained page slice, and Shell.cs was long enough (#500). The
    // optional add-on packs that shared this file were read from the old
    // update feed and went with it (#5608).
    static partial class Shell
    {
        /// <summary>
        /// The collection card for the Diagnostics page (Djinn, 2 Oct): where
        /// the mods come from, a way to get there, and what the launcher found.
        /// Since #599 took the Mods page off the rail, the Mods page's card was
        /// the only way to the collection and nobody could reach it.
        ///
        /// Built here rather than in the window's XAML, from when the window
        /// was read at run time: a named control the C# looked up and the
        /// xaml did not have came back null and took the whole page with it,
        /// and this is the one row that must not be the thing that breaks.
        /// MainWindow.axaml is compiled now, so a missing name is a build
        /// error instead, and the card stays here because nothing needs it
        /// moved.
        /// </summary>
        static Control CollectionStatusCard()
        {
            // The launcher's own install, once it has started (#6244):
            // ShellModlist.cs.
            if (OwnGame.FromMods) return ModlistStatusCard();
            int have = 0;
            try { have = Checks.CollectionRevision(cfg); }
            catch (Exception ex) { Swallow.Note("Shell.CollectionStatusCard", ex); }
            int wants = Updater.ServerCollectionRevision;
            // Vortex open: what it had when it opened, which confirms the
            // server's revision and leaves any other to be read once it closes.
            if (Checks.CollectionStateLocked && (have <= 0 || (wants > 0 && have != wants)))
                return CollectionCard("Your mods: not confirmed while Vortex is open", VortexOpenNote(have));
            if (have <= 0)
                return CollectionCard("Your mods: not confirmed",
                    "The launcher could not read which revision of the Thornswood collection " +
                          "Vortex has installed, so it cannot confirm your mods. If you have not " +
                          "installed the collection, or are not sure, open it and let Vortex install " +
                          "or update it.");
            if (wants > 0 && have < wants)
                return CollectionCard("Your mods need updating",
                    "Vortex has collection revision " + have + " and the server was built against " +
                    "revision " + wants + ". In Vortex, press Update on the Thornswood collection, which puts revision " +
                    wants + " in its place. Installing revision " + wants + " from Nexus instead adds a second copy beside it.");
            // No button for ahead (#4115): nothing needs installing, and the
            // collection's pages lead to the same revision or a newer one.
            if (wants > 0 && have > wants)
                return CollectionCard("Your mods are ahead of the server",
                    "Vortex has collection revision " + have + " and the server was built against " +
                    "revision " + wants + ". Nothing is wrong with your install and nothing needs " +
                    "installing; Play opens once the server is rebuilt on your revision.", false);
            return CollectionCard("Your mods: collection revision " + have,
                "Vortex has the Thornswood collection installed" +
                (wants > 0 ? ", the same revision the server was built against."
                           : ". The server's revision was not known just now, so it was not compared."));
        }

        static Control CollectionCard(string title, string body, bool button = true)
        {
            var g = new Grid();
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            var left = new StackPanel();
            Grid.SetColumn(left, 0); g.Children.Add(left);

            var name = new TextBlock();
            name.Text = title;
            name.FontSize = 13.5;
            name.Foreground = Res("Ink");
            left.Children.Add(name);

            var note = new TextBlock();
            note.Text = body;
            note.FontSize = 11.5;
            note.Foreground = Res("Faint");
            note.TextWrapping = TextWrapping.Wrap;
            note.Margin = new Thickness(0, 3, 12, 0);
            left.Children.Add(note);

            if (button)
            {
                var b = new Button();
                // The revision the server was built against, not the
                // collection's front page, which is always its newest (#4115).
                b.Content = CollectionButtonText();
                b.Theme = Look("Solid");
                b.VerticalAlignment = VerticalAlignment.Center;
                b.MinWidth = 96;
                Grid.SetColumn(b, 1); g.Children.Add(b);

                b.Click += delegate { OpenCollection(); };
            }

            // Open to everybody (#428): anyone can download in the alpha, and
            // the same link is on the public Downloads page. It used to say
            // "Apply first" until Discord was linked, which kept nothing from
            // anybody. The application in the Discord unlocks Play, not this.

            var card = new Border();
            card.Padding = new Thickness(14, 12, 14, 12);
            card.Background = Res("Panel");
            card.Margin = new Thickness(0, 0, 8, 10);
            card.Child = g;
            return card;
        }

        /// <summary>
        /// Vortex's download page on Nexus Mods. The older address,
        /// nexusmods.com/site/mods/1, answers 301 to this one (measured 13 Dec).
        /// </summary>
        const string VortexPage = "https://www.nexusmods.com/vortex";

        /// <summary>
        /// A Vortex older than 2.7 is asked to be updated before the
        /// collection buttons hand it anything (#8936), because it loses the
        /// Nexus Mods account every time it starts without reaching Nexus
        /// Mods and then refuses every collection (VortexProfileState.Nexus).
        /// The tester who met "Not logged in" on 13 Dec runs 2.6.3.
        ///
        /// Such a Vortex does not update itself, so the box says how. Read in
        /// Vortex 2.6.3's source (src/main/src/extensions/autoupdater.ts and
        /// src/renderer/src/extensions/updater): it downloads a patch release
        /// by itself (2.6.x) but a minor or major one only when the
        /// "Vortex ... is available" notice's Install is pressed, and that
        /// notice is raised once, 15 seconds after Vortex starts, from a check
        /// made 5 seconds after it starts, so a check that could not reach
        /// GitHub then, or a notice closed, leaves it as it is. Its Settings,
        /// Vortex, Update, Check now checks again and shows nothing. 2.7.0
        /// reworked that (Nexus-Mods/Vortex 23994). Vortex's installer from
        /// its page installs over the old one; Vortex's state is in
        /// %APPDATA%\Vortex, which the installer leaves alone.
        ///
        /// True when the person chose to open the download page, so the
        /// button does not also hand the old Vortex the collection.
        /// </summary>
        static async System.Threading.Tasks.Task<bool> OldVortexBox(VortexProfileState.NexusSignIn signIn, string version)
        {
            string text = OldVortexWords(signIn, version);
            if (text.Length == 0) return false;
            LogOnly(text.Replace("\n\n", " "));
            if (!await Ask.YesNoAsync(text, "Update Vortex first", Ask.Icon.Warning, true, "Update Vortex", "Not now")) return false;
            try { Process.Start(new ProcessStartInfo(VortexPage) { UseShellExecute = true }); }
            catch (Exception ex) { Log("Could not open " + VortexPage + ": " + Failure.Say("Shell.OldVortexBox, opening the page", ex)); return false; }
            Log("Opened Vortex's download page. Run what it downloads, then press this button again.");
            return true;
        }

        /// <summary>The update box's words, or "" when Vortex is 2.7 or later or not known (OldVortexBox).</summary>
        internal static string OldVortexWords(VortexProfileState.NexusSignIn signIn, string version)
        {
            if (signIn == VortexProfileState.NexusSignIn.Unknown || !VortexProfileState.DropsAccountOffline(version)) return "";
            return "This is Vortex " + version + ". Older than 2.7, it can lose your Nexus Mods sign-in.\n\n" +
                   "Vortex before 2.7 forgets your Nexus Mods account every time it starts " +
                   "without reaching Nexus Mods, and then says \"You have to be logged in with Nexus Mods to install collections\" " +
                   "with no way to log in again. Vortex 2.7 and later keep the account.\n\n" +
                   "This Vortex will not update itself to a new version on its own: it offers one only in a notice shortly after it starts, " +
                   "and its Check now button shows nothing. Download the newest Vortex from " + VortexPage + " and run it. " +
                   "It installs over this one and keeps your mods, profiles and sign-in.\n\n" +
                   "Not now carries on with this Vortex.";
        }

        /// <summary>
        /// Says how to sign Vortex in to Nexus Mods before the collection
        /// buttons hand Vortex anything (#8936), when what Vortex would do
        /// next is stop at its own "Not logged in" box. On 13 Dec a tester met
        /// that box ("You have to be logged in with Nexus Mods to install
        /// collections.", with Continue as its only button) and nothing
        /// before it had said a word.
        ///
        /// Vortex answers the two halves of a sign-in differently
        /// (VortexProfileState.Nexus says where each is kept):
        ///
        ///   Signed out, with a Nexus link on its way (handsLink): Vortex asks
        ///   to log in first and then goes on with the collection, so the
        ///   status line says so and no box is needed.
        ///   Signed out, with Vortex only brought forward (a revision already
        ///   there, or Vortex open): pressing Update or Resume there is what
        ///   meets "Not logged in", so the box says to log in first.
        ///   A sign-in with no account: Vortex counts itself logged in, shows
        ///   no Log in button, and still refuses every collection. Vortex up
        ///   to 2.6.3 leaves itself like that each time it starts without
        ///   reaching Nexus Mods (OldVortexBox says to update it first); it
        ///   reads the account again the next time it starts and can reach it.
        ///
        /// Vortex open: its state reads as it was when it opened, so the box
        /// says that, since a sign-in made in Vortex since is not readable yet.
        /// </summary>
        static void VortexSignInBox(VortexProfileState.NexusSignIn signIn, bool open, string version, bool handsLink)
        {
            string text = VortexSignInWords(signIn, open, version, handsLink);
            if (text.Length == 0) return;
            LogOnly(text.Replace("\n\n", " "));
            Ask.Tell(text, "Sign Vortex in to Nexus Mods", Ask.Icon.Warning);
        }

        /// <summary>The box's words, or "" when there is no box (VortexSignInBox).</summary>
        internal static string VortexSignInWords(VortexProfileState.NexusSignIn signIn, bool open, string version, bool handsLink)
        {
            const string Refuses = "Without it, Vortex says \"You have to be logged in with Nexus Mods to install collections\" and stops.";
            if (signIn == VortexProfileState.NexusSignIn.SignedOut && !handsLink)
                return (open
                        ? "When Vortex opened it was not signed in to Nexus Mods, and it installs, updates and goes on with a collection only for a signed-in account. "
                        : "Vortex is not signed in to Nexus Mods, and it installs, updates and goes on with a collection only for a signed-in account. ") +
                       Refuses + "\n\n" +
                       (open ? "If it still is not signed in, press Log in at the top right of Vortex " : "Press Log in at the top right of Vortex ") +
                       "and finish on the Nexus Mods page it opens in your browser. Then do the Thornswood collection in Vortex.";
            if (signIn == VortexProfileState.NexusSignIn.NoAccount)
                return "Vortex holds your Nexus Mods sign-in but has lost the account it belongs to, which happens when Vortex " +
                       (VortexProfileState.DropsAccountOffline(version) ? version + " " : "") +
                       "starts and cannot reach Nexus Mods. It then shows no account and no Log in button. " + Refuses + "\n\n" +
                       "Vortex reads the account again when it starts and can reach Nexus Mods, so check that https://www.nexusmods.com opens in your browser, then " +
                       (open ? "close Vortex and press this button again." : "press OK and Vortex opens.");
            return "";
        }
    }
}
