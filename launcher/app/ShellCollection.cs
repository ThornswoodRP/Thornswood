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
        /// What to tell somebody before the collection is opened in Vortex
        /// when Vortex has no Nexus Mods account signed in, or null when
        /// nothing stops it. Vortex installs no collection without one and
        /// says so only in its own "Not logged in" box, part way in (13 Dec
        /// playtest, #8936). open: Vortex is running, so a sign-in since it
        /// opened cannot be read yet, and the words ask rather than stop.
        /// </summary>
        internal static string NexusSignInStop(VortexProfileState.NexusSignIn account, bool open)
        {
            if (account != VortexProfileState.NexusSignIn.SignedOut) return null;
            string how = "Vortex is not signed in to Nexus Mods, and it will not install the collection until it is.\n\n" +
                "In Vortex, press Log in at the top right, then finish signing in on the Nexus Mods page it opens in your browser.";
            if (open)
                return how + "\n\nVortex is open, so the launcher can only see how it was when it opened. " +
                    "If you have signed in since, press Yes to open the collection. Otherwise press No, sign in, and press the button again.";
            return how + "\n\nThen press the button again. The launcher opens Vortex for you now.";
        }

        /// <summary>
        /// True when the collection can be handed to Vortex. When Vortex is
        /// signed out it says how to sign in, opens Vortex with no link, and
        /// starts no install; with Vortex open it asks first (NexusSignInStop).
        /// </summary>
        static bool NexusSignInReady(string command)
        {
            bool open;
            string stop = NexusSignInStop(Checks.VortexNexusSignIn(out open), open);
            if (stop == null) return true;
            if (open)
            {
                if (Ask.YesNo(stop, "Thornswood", Ask.Icon.Warning)) return true;
                Log("The collection was not opened: Vortex is to be signed in to Nexus Mods first.");
                return false;
            }
            Log("Vortex is not signed in to Nexus Mods, so the collection was not opened. Sign in to Vortex, then press the button again.");
            Ask.Tell(stop, "Thornswood", Ask.Icon.Warning);
            string exe = Checks.VortexExe(command);
            if (exe.Length > 0) Process.Start(new ProcessStartInfo(exe) { UseShellExecute = true });
            else LogOnly("Vortex does not answer Nexus links on this machine, so the launcher does not know where it is; open it yourself.");
            return false;
        }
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
    }
}
