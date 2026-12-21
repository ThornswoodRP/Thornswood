using System;
using System.Threading;
using Avalonia;
using Avalonia.Controls;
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

        static void FillDisplayChoices(string savedResolution, int savedLimit)
        {
            var resolutions = Display.Modes();
            resolutions.Insert(0, "Auto");
            if (!string.IsNullOrEmpty(savedResolution) && !resolutions.Contains(savedResolution)) resolutions.Add(savedResolution);
            boxResolution.ItemsSource = resolutions;
            boxResolution.SelectedItem = string.IsNullOrEmpty(savedResolution) ? "Auto" : savedResolution;
            var limits = new System.Collections.Generic.List<string> { "0", "30", "60", "90", "120", "144", "165", "240" };
            string limit = savedLimit.ToString();
            if (!limits.Contains(limit)) limits.Add(limit);
            boxFrameLimit.ItemsSource = limits;
            boxFrameLimit.SelectedItem = limit;
        }

        /// <summary>
        /// The line under Play says why it is held, in the words its hover
        /// gives (round seven): whatever sets the hover sets the line, so the
        /// two never disagree and no caller has to set both.
        /// </summary>
        static void WirePlayWhy()
        {
            if (btnPlay == null || txtPlayWhy == null) return;
            Action say = delegate
            {
                string why = ToolTip.GetTip(btnPlay) as string;
                bool show = !string.IsNullOrEmpty(why);
                if (txtPlayWhy.Text != (why ?? "")) txtPlayWhy.Text = why ?? "";
                if (txtPlayWhy.IsVisible != show) txtPlayWhy.IsVisible = show;
            };
            btnPlay.PropertyChanged += delegate(object s, AvaloniaPropertyChangedEventArgs e)
            {
                if (e.Property == ToolTip.TipProperty) say();
            };
            say();

            Button prev = win.BtnGalleryPrev, next = win.BtnGalleryNext;
            if (prev != null) prev.Click += delegate { StepGallery(-1); };
            if (next != null) next.Click += delegate { StepGallery(1); };
            if (win.BtnReviewTerms != null) win.BtnReviewTerms.Click += delegate { CheckTerms(); };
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
            TextBlock t = win?.TxtDiscordInitial;
            if (t == null) return;
            string letter = pictureUp ? "" : !string.IsNullOrEmpty(who) ? who.Substring(0, 1).ToUpperInvariant() : "?";
            if (t.Text != letter) t.Text = letter;
            if (win.DiscordLinkDot != null) win.DiscordLinkDot.Fill = Res(Discord.Linked ? "Ok" : "Faint");
            if (win.BtnDiscordMenu != null)
                Avalonia.Automation.AutomationProperties.SetName(win.BtnDiscordMenu,
                    Discord.Linked ? "Discord account, " + (string.IsNullOrEmpty(who) ? "linked" : who) : "Discord account, not linked");
        }
    }
}
