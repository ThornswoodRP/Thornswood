using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Documents;
using Avalonia.Media;
using Avalonia.Threading;

namespace Thornswood
{
    static partial class Shell
    {
        static bool termsAccepted, termsChecking;

        static void CheckTerms()
        {
            if (termsChecking || termsAccepted) return;
            termsChecking = true;
            DrawStatus();
            ThreadPool.QueueUserWorkItem(delegate
            {
                bool accepted = false;
                try
                {
                    string profile = Paths.ProfileDir;
                    if (Acceptance.NeedsAsk(Acceptance.Read(profile), null))
                        accepted = Acceptance.Settle(profile, Acceptance.FetchShas(),
                            () => Dispatcher.UIThread.Invoke(() => Acceptance.Ask(null, win)));
                    else
                        accepted = Acceptance.Recheck(profile,
                            (which, days) => Dispatcher.UIThread.Invoke(() => Acceptance.Ask(which, days, win)));
                }
                catch (Exception ex) { Swallow.Note("Shell, checking terms", ex); }
                Dispatcher.UIThread.Post(delegate
                {
                    termsAccepted = accepted;
                    termsChecking = false;
                    DrawStatus();
                });
            });
        }

        /// <summary>What the frame limit list calls 0, which is no limit.</summary>
        const string NoFrameLimit = "None";

        static void FillDisplayChoices(string savedResolution, int savedLimit)
        {
            var resolutions = Display.Modes();
            // Auto leaves it to the screen: Play sets the game to whatever the
            // screen is running at until Lock resolution is on.
            resolutions.Insert(0, "Auto");
            if (!string.IsNullOrEmpty(savedResolution) && !resolutions.Contains(savedResolution)) resolutions.Add(savedResolution);
            boxResolution.ItemsSource = resolutions;
            boxResolution.SelectedItem = string.IsNullOrEmpty(savedResolution) ? "Auto" : savedResolution;
            var limits = new List<string> { NoFrameLimit, "30", "60", "90", "120", "144", "165", "240" };
            string limit = savedLimit <= 0 ? NoFrameLimit : savedLimit.ToString();
            if (!limits.Contains(limit)) limits.Add(limit);
            boxFrameLimit.ItemsSource = limits;
            boxFrameLimit.SelectedItem = limit;
        }

        /// <summary>
        /// The line under Play: the first thing holding it, in the words of its
        /// row in the Ready card, and how many more stand there. Nothing while
        /// Play is open or at work, whose own words say it. The button's hover
        /// and what a screen reader hears carry every reason (R166).
        /// </summary>
        static void SayPlay(List<Check> held)
        {
            if (held == null || held.Count == 0) { SayUnderPlay(null, null, null); return; }
            string more = held.Count > 1 ? " and " + (held.Count - 1) + " more above" : "";
            SayUnderPlay(ProblemWords(held[0]), more, string.Join("\n", held.Select(ProblemWords)));
        }

        /// <summary>The same line while the game runs: which server it is on.</summary>
        static void SayPlaying()
        {
            SayUnderPlay(null, "Skyrim is running on " + (cfg.IsDev ? "Dev" : "Main") + ".", null);
        }

        static string underPlay;

        static void SayUnderPlay(string first, string rest, string tip)
        {
            if (btnPlay != null && !Equals(ToolTip.GetTip(btnPlay), tip)) ToolTip.SetTip(btnPlay, tip);
            if (txtPlayWhy == null) return;
            string whole = (first ?? "") + (rest ?? "");
            if (txtPlayWhy.IsVisible != whole.Length > 0) txtPlayWhy.IsVisible = whole.Length > 0;
            if (whole == underPlay) return;
            underPlay = whole;
            txtPlayWhy.Inlines.Clear();
            if (!string.IsNullOrEmpty(first))
            {
                var red = new Run(first) { FontWeight = FontWeight.SemiBold };
                red.Bind(TextElement.ForegroundProperty, txtPlayWhy.GetResourceObservable("Bad"));
                txtPlayWhy.Inlines.Add(red);
            }
            if (!string.IsNullOrEmpty(rest)) txtPlayWhy.Inlines.Add(new Run(rest));
        }

        static void WirePlayWhy()
        {
            Button prev = win.BtnGalleryPrev, next = win.BtnGalleryNext;
            if (prev != null) prev.Click += delegate { StepGallery(-1); };
            if (next != null) next.Click += delegate { StepGallery(1); };
        }

        /// <summary>
        /// The Discord picture at the foot of the rail opens the account: its
        /// name, Connect or Reconnect, and Sign out.
        /// </summary>
        static void WireDiscordMenu()
        {
            Button open = win.BtnDiscordMenu;
            var popup = win.DiscordPopup;
            if (open == null || popup == null) return;
            open.Click += delegate { popup.IsOpen = !popup.IsOpen; };
            // Connecting opens the browser, and signing out changes the card;
            // either way the menu has done its job.
            if (buttonDiscord != null) buttonDiscord.Click += delegate { popup.IsOpen = false; };
            if (buttonDiscordOut != null) buttonDiscordOut.Click += delegate { popup.IsOpen = false; };
        }

        /// <summary>The first letter of the Discord name on the picture until the picture itself has loaded.</summary>
        static void SayDiscordInitial(string who, bool pictureUp)
        {
            if (win == null) return;
            TextBlock t = win.TxtDiscordInitial;
            if (t == null) return;
            string letter = pictureUp ? "" : !string.IsNullOrEmpty(who) ? who.Substring(0, 1).ToUpperInvariant() : "?";
            if (t.Text != letter) t.Text = letter;
            if (win.TxtDiscordCardInitial != null) win.TxtDiscordCardInitial.Text = letter;
            if (win.DiscordCardAvatar != null) win.DiscordCardAvatar.Fill = pictureUp && discordAvatar != null ? discordAvatar.Fill : Res("Line");
            if (win.DiscordLinkDot != null) win.DiscordLinkDot.Fill = Res(Discord.Linked ? "Ok" : "Faint");
            if (win.BtnDiscordMenu != null)
                Avalonia.Automation.AutomationProperties.SetName(win.BtnDiscordMenu,
                    Discord.Linked ? "Discord account, " + (string.IsNullOrEmpty(who) ? "linked" : who) : "Discord account, not linked");
        }
    }
}
