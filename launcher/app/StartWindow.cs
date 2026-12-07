using System;
using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Avalonia.Styling;

namespace Thornswood
{
    /// <summary>
    /// What is on screen while an ordinary start of a linked launcher fetches
    /// the person's launcher settings from thornswood.net (#8483). Shell.Run
    /// draws the launcher's window in those settings (#5939), so the window
    /// waits on the site, up to four seconds, and until #8483 nothing was on
    /// screen for that time. Straight after an install the install window
    /// says the same instead (#7152). Shell.Run shows this before the fetch,
    /// runs the fetch off this thread so this keeps drawing, and closes this
    /// once its own window is shown (Shell.OwnWindowUp).
    ///
    /// Drawn as the install window is (#4409): in Forge, or in the person's
    /// contrast theme when one is on, at their Windows text size. Nothing in
    /// it can be pressed; closing it changes nothing about the start.
    /// </summary>
    sealed class StartWindow : Window
    {
        /// <summary>What it says, the same words as the install window's (#7152).</summary>
        public const string Saying = "Opening Thornswood. Fetching your launcher settings from thornswood.net first.";

        readonly TextBlock txtBody;
        readonly ProgressBar bar;

        public StartWindow() : this(SystemLook.Read()) { }

        /// <summary>A test hands in a planted look; the launcher reads this PC's.</summary>
        public StartWindow(SystemLook look)
        {
            if (look == null) throw new ArgumentNullException(nameof(look));
            Title = "Thornswood";
            SizeToContent = SizeToContent.WidthAndHeight;
            CanResize = false;
            WindowStartupLocation = WindowStartupLocation.CenterScreen;
            FontFamily = new FontFamily("Segoe UI");
            FontSize = 14 * look.TextScale;
            if (look.HighContrast)
            {
                Theme contrast = Themes.Contrast(look.Colours);
                Themes.Apply(this, contrast);
                RequestedThemeVariant = contrast.Light ? ThemeVariant.Light : ThemeVariant.Dark;
            }
            else
                Themes.Apply(this, "Forge");

            txtBody = new TextBlock { Text = Saying, Foreground = B("Ink"), TextWrapping = TextWrapping.Wrap, MaxWidth = 420 * look.TextScale };
            // Said by a screen reader when the window opens, as the install
            // window's status line is (#4693).
            AutomationProperties.SetLiveSetting(txtBody, AutomationLiveSetting.Polite);
            bar = new ProgressBar { IsIndeterminate = true, Height = 7 * look.TextScale, MinHeight = 7 * look.TextScale, Foreground = B("Accent"), Background = B("Deep"), BorderBrush = B("Line"), BorderThickness = new Thickness(1), Margin = new Thickness(0, 18, 0, 0) };
            AutomationProperties.SetName(bar, "Fetching your launcher settings");
            var stack = new StackPanel { Margin = new Thickness(28, 24, 28, 26) };
            stack.Children.Add(txtBody);
            stack.Children.Add(bar);
            Content = stack;
            Background = B("Bg");
            TransparencyBackgroundFallback = Background;

            Bitmap art = InstallWindow.Emblem();
            if (art != null) Icon = new WindowIcon(art);
        }

        IBrush B(string name)
        {
            object v;
            if (this.TryFindResource(name, out v) && v is IBrush b) return b;
            throw new InvalidOperationException("Themes.Apply left no colour named " + name + ".");
        }
    }
}
