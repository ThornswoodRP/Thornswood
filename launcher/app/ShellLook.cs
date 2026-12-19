using System;
using Avalonia;
using Avalonia.Controls;

namespace Thornswood
{
    static partial class Shell
    {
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
            string letter = !pictureUp && !string.IsNullOrEmpty(who) ? who.Substring(0, 1).ToUpperInvariant() : "";
            if (t.Text != letter) t.Text = letter;
            if (win.BtnDiscordMenu != null)
                Avalonia.Automation.AutomationProperties.SetName(win.BtnDiscordMenu,
                    Discord.Linked ? "Discord account, " + (string.IsNullOrEmpty(who) ? "linked" : who) : "Discord account, not linked");
        }
    }
}
