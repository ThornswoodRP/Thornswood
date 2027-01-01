using System;
using System.Diagnostics;
using System.Threading.Tasks;
using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Layout;
using Avalonia.Threading;

namespace Thornswood
{
    // The mods installed by the launcher itself into its own Mod Organizer 2
    // (#6244): the card on Diagnostics that starts the install, shows how it
    // goes and stops it, and the Nexus sign in beside it. The install is
    // ModlistSetup.FromRelease, the modlist of the Release this channel is on;
    // the game folder takes its mods from there once it starts (OwnGame.FromMods),
    // and the collection bar's button runs it from then on (OpenCollection).
    // Vortex's own path stays as it was until a fresh machine has installed,
    // played and updated this way (Ops issues/6244.md, step 6).
    static partial class Shell
    {
        static bool modlistRunning;
        static volatile bool modlistStop;
        static string modlistLine = "";

        /// <summary>The collection's cards on Diagnostics, drawn again as the install goes.</summary>
        static void DrawCollectionCards()
        {
            if (diagCollection == null) return;
            diagCollection.Children.Clear();
            var vortex = VortexDiagnosticCard();
            var mo2 = OwnGame.FromMods || modlistRunning ? ModlistStatusCard() : ModlistOfferCard();
            Grid.SetColumn(vortex, 0); Grid.SetColumn(mo2, 1);
            diagCollection.Children.Add(vortex);
            diagCollection.Children.Add(mo2);
        }

        static Control DiagnosticModCard(string title, string status, string button, Action click, bool nexus = false)
        {
            var content = new StackPanel { Spacing = 10 };
            content.Children.Add(new TextBlock { Text = title, Theme = Look("CardTitle") });
            content.Children.Add(new TextBlock { Text = status, Theme = Look("Small"), TextWrapping = Avalonia.Media.TextWrapping.Wrap });
            if (nexus)
            {
                Control account = NexusRow();
                if (account != null) content.Children.Add(account);
            }
            if (button != null)
            {
                var action = new Button { Content = button, Theme = Look("Solid"), HorizontalAlignment = HorizontalAlignment.Left };
                action.Click += delegate { click(); };
                content.Children.Add(action);
            }
            return new Border { Theme = Look("Slab"), Child = content };
        }

        static Control VortexDiagnosticCard()
        {
            // Preserve the original collection status wording as accessible
            // detail for the condensed Vortex card, including why deployment
            // cannot be confirmed while Vortex has its database open.
            Control source = OwnGame.FromMods ? null : CollectionStatusCard();
            int have = 0;
            try { if (!OwnGame.FromMods) have = Checks.CollectionRevision(cfg); } catch (Exception ex) { Swallow.Note("VortexDiagnosticCard", ex); }
            int wanted = Updater.ServerCollectionRevision;
            string status = OwnGame.FromMods ? "Using the Mod Organizer 2 installation." : have > 0 ? "Collection revision " + have + (wanted <= 0 ? " · server revision unknown" : have == wanted ? " · same as the server" : " · server revision " + wanted) : "Collection revision not confirmed";
            var card = DiagnosticModCard("Vortex", status, "Open Vortex", delegate
            {
                if (!OwnGame.FromMods) OpenCollection();
                else
                {
                    string exe = Checks.VortexExe(Checks.NxmCommand());
                    if (exe.Length > 0) Open(exe); else Open(cfg.CollectionUrl);
                }
            });
            if (source is Border old && old.Child is Grid grid && grid.Children[0] is StackPanel text && text.Children.Count > 1 && text.Children[1] is TextBlock detail)
                ToolTip.SetTip(card, detail.Text);
            return card;
        }

        /// <summary>
        /// The card for mods that come from Mod Organizer 2: the revision its
        /// last whole install put in against the server's, and the one button
        /// that installs, updates, goes on with or stops the install.
        /// </summary>
        static Control ModlistStatusCard()
        {
            if (modlistRunning)
                return DiagnosticModCard("Mod Organizer 2", modlistLine.Length > 0 ? modlistLine : "Installing the mods", "Stop", InstallModlist, true);
            int have = OwnGame.ModsRevision();
            // The modlist's own numbering, the records' (#7193).
            int wants = Updater.ServerRecordRevision > 0 ? Updater.ServerRecordRevision : Updater.ServerCollectionRevision;
            if (have <= 0)
                return DiagnosticModCard("Mod Organizer 2", "Install incomplete · " + OwnGame.ModsFolder, "Continue install", InstallModlist, true);
            if (wants > 0 && have < wants)
                return DiagnosticModCard("Mod Organizer 2", "Collection revision " + have + " · server revision " + wants, "Update the mods", InstallModlist, true);
            if (wants > 0 && have > wants)
                return DiagnosticModCard("Mod Organizer 2", "Collection revision " + have + " · server revision " + wants, null, null, true);
            return DiagnosticModCard("Mod Organizer 2", "Collection revision " + have + " · " + OwnGame.ModsFolder, "Check the mods", InstallModlist, true);
        }

        /// <summary>
        /// Beside Vortex's card while the mods still come from Vortex: the
        /// launcher's own install, which needs no Vortex. Starting it is what
        /// moves this install over.
        /// </summary>
        static Control ModlistOfferCard()
        {
            return DiagnosticModCard("Mod Organizer 2", "Into " + OwnGame.ModsFolder + ", without Vortex", "Install with Mod Organizer 2", InstallModlist, true);
        }

        /// <summary>
        /// The collection button for mods that come from Mod Organizer 2, and
        /// the offer card's: starts the install, or stops the one running.
        /// The window stays usable while it goes; each step is said in the
        /// log and on the card.
        /// </summary>
        static async void InstallModlist()
        {
            if (removing) return;
            if (modlistRunning)
            {
                modlistStop = true;
                Log("Stopping the install after the file it is on. What it has is kept.");
                return;
            }
            modlistRunning = true;
            modlistStop = false;
            modlistLine = "Starting";
            Log("Installing Thornswood's mods into Mod Organizer 2 in " + OwnGame.ModsFolder + ".");
            DrawCollectionCards();
            RefreshCollectionButton();

            var steps = new ModlistSetup.Steps();
            steps.Say = delegate (string line)
            {
                try { Dispatcher.UIThread.Post((Action)delegate { modlistLine = line; Log(line); DrawCollectionCards(); }); }
                catch (Exception ex) { Swallow.Note("Shell.InstallModlist, saying " + line, ex); }
            };
            steps.Open = delegate (string page)
            {
                try { Process.Start(new ProcessStartInfo(page) { UseShellExecute = true }); }
                catch (Exception ex) { throw new ModlistStop("Nexus's page could not be opened in your browser: " + Failure.Why("Shell.InstallModlist, opening " + page, ex) + "."); }
            };
            steps.Stop = () => modlistStop;

            string done;
            try
            {
                int written = 0;
                Velopack.SemanticVersion on = Updater.ChannelOn;
                await Task.Run(() => { written = ModlistSetup.FromRelease(on, steps); });
                done = "The mods are installed: collection revision " + OwnGame.ModsRevision() + " in Mod Organizer 2, " + written +
                       " file" + (written == 1 ? "" : "s") + " written. Thornswood's game folder takes them at the next Play.";
            }
            catch (ModlistStop stop) { done = Failure.Say("Shell.InstallModlist", stop); }
            catch (Exception ex) { done = "The mods could not be installed. " + Failure.Say("Shell.InstallModlist", ex); }
            modlistRunning = false;
            modlistLine = "";
            Log(done);
            DrawCollectionCards();
            DrawStatus();
            RefreshCollectionButton();
        }

        /// <summary>The collection bar's button, worded for the install as it is now.</summary>
        static void RefreshCollectionButton()
        {
            if (collectionBarUp && btnInstallNow != null) InstallLabel(CollectionButtonText());
        }

        /// <summary>
        /// The collection button's words while the mods come from Mod
        /// Organizer 2: Stop while the install runs, Update when the server is
        /// on a later revision, Install when no whole install is there yet.
        /// </summary>
        static string ModlistButtonText(int mine)
        {
            if (modlistRunning) return "Stop";
            int wants = Updater.ServerCollectionRevision;
            if (mine <= 0) return "Install";
            return wants > mine ? "Update" : "Check the mods";
        }

        /// <summary>
        /// The Nexus account the install downloads with, under the card, once
        /// this launcher is registered with Nexus (Nexus.ClientId), or in the
        /// Nexus review build, which also takes a personal API key
        /// (Nexus.ReviewBuild). Otherwise there is nothing to sign in to, and
        /// every file is downloaded by hand.
        /// </summary>
        static Control NexusRow()
        {
            bool browser = !string.IsNullOrEmpty(Nexus.ClientId);
            if (!browser && !Nexus.ReviewBuild) return null;
            Nexus.Account who = Nexus.Who;
            var rows = new StackPanel { Margin = new Thickness(0, 6, 0, 0), Spacing = 6 };
            var row = new StackPanel { Orientation = Orientation.Horizontal };
            rows.Children.Add(row);
            var said = new TextBlock
            {
                Text = who == null ? "Not signed in to Nexus: each file is downloaded by hand."
                     : "Signed in to Nexus as " + who.Name + (who.Premium ? ", Premium: the files download by themselves." : ": each file is downloaded by hand, as a free account's are."),
                FontSize = 11.5,
                Foreground = Res("Faint"),
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(0, 0, 10, 0),
            };
            row.Children.Add(said);
            if (who != null)
            {
                var signOut = new Button { Content = "Sign out of Nexus", Theme = Look("Ghost") };
                signOut.Click += delegate
                {
                    try { Nexus.SignOut(); Log("Signed out of Nexus."); }
                    catch (ModlistStop stop) { Log(Failure.Say("Shell.NexusRow, signing out", stop)); }
                    DrawCollectionCards();
                };
                row.Children.Add(signOut);
                return rows;
            }
            if (browser)
            {
                var b = new Button { Content = "Sign in to Nexus", Theme = Look("Ghost") };
                b.Click += async delegate
                {
                    Log("Signing in to Nexus in your browser.");
                    string done;
                    try
                    {
                        Nexus.Account a = null;
                        await Task.Run(() => { a = Nexus.SignIn(delegate (string page) { Process.Start(new ProcessStartInfo(page) { UseShellExecute = true }); }, TimeSpan.FromMinutes(5)); });
                        done = "Signed in to Nexus as " + a.Name + (a.Premium ? ", a Premium account." : ".");
                    }
                    catch (ModlistStop stop) { done = Failure.Say("Shell.NexusRow, signing in", stop); }
                    catch (Exception ex) { done = "The Nexus sign in did not finish. " + Failure.Say("Shell.NexusRow, signing in", ex); }
                    Log(done);
                    DrawCollectionCards();
                };
                row.Children.Add(b);
            }
            if (Nexus.ReviewBuild)
            {
                // The Nexus review build only (Nexus.cs, THE NEXUS REVIEW BUILD).
                var keyRow = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8 };
                var key = new TextBox { PasswordChar = '\u2022', PlaceholderText = "Personal API key", Width = 260, VerticalAlignment = VerticalAlignment.Center };
                AutomationProperties.SetName(key, "Personal API key");
                var use = new Button { Content = "Use this key", Theme = Look("Ghost") };
                use.Click += async delegate
                {
                    string typed = key.Text;
                    string done;
                    try
                    {
                        Nexus.Account a = null;
                        await Task.Run(() => { a = Nexus.UseKey(typed); });
                        done = "Signed in to Nexus with the API key of " + a.Name + (a.Premium ? ", a Premium account." : ".");
                    }
                    catch (ModlistStop stop) { done = Failure.Say("Shell.NexusRow, the API key", stop); }
                    catch (Exception ex) { done = "The API key was not taken. " + Failure.Say("Shell.NexusRow, the API key", ex); }
                    Log(done);
                    DrawCollectionCards();
                };
                keyRow.Children.Add(key);
                keyRow.Children.Add(use);
                rows.Children.Add(new TextBlock
                {
                    Text = "Nexus review build: paste a personal API key from the API Access page of your Nexus Mods account.",
                    FontSize = 11.5,
                    Foreground = Res("Faint"),
                    TextWrapping = Avalonia.Media.TextWrapping.Wrap,
                });
                rows.Children.Add(keyRow);
            }
            return rows;
        }
    }
}
