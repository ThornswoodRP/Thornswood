using System;
using System.IO;
using System.Reflection;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Media;
using Avalonia.Threading;

namespace Thornswood.Tests
{
    // Draws the compiled launcher with local fixture text and the embedded art.
    // No launcher startup, update, account, game, or installed profile is used.
    static class LauncherScreens
    {
        const BindingFlags Static = BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic;

        public static int Run(string destination)
        {
            Directory.CreateDirectory(destination);
            var w = new MainWindow { Width = 1480, Height = 900 };
            var assembly = typeof(App).Assembly;
            Type art = assembly.GetType("Thornswood.Art", true);
            Type themes = assembly.GetType("Thornswood.Themes", true);
            object theme = themes.GetMethod("Resolve", Static).Invoke(null, new object[] { "Forge", null, false });
            themes.GetMethod("Apply", Static, null, new[] { typeof(Window), theme.GetType() }, null).Invoke(null, new[] { (object)w, theme });
            var picture = (ImageBrush)art.GetMethod("Header", Static).Invoke(null, null);
            w.FindControl<Border>("HeaderArtPicture").Background = picture;
            w.FindControl<Grid>("HeaderArt").IsVisible = picture != null;
            var logo = (Avalonia.Media.Imaging.Bitmap)art.GetMethod("RailLogo", Static).Invoke(null, null);
            var emblem = w.FindControl<Image>("EmblemSmall");
            emblem.Source = logo;
            emblem.IsVisible = logo != null;
            string[] names = { "PagePlay", "PageGallery", "PageNews", "PageDiag", "PageSettings" };
            void SetText(string name, string text)
            {
                if (w.FindControl<TextBlock>(name) is TextBlock control) control.Text = text;
            }
            SetText("TxtServerMainMeta", "42 ms");
            SetText("TxtServerDevMeta", "47 ms");
            SetText("TxtServerMainAwake", "8 of 40");
            SetText("TxtServerDevAwake", "1 of 40");
            SetText("TxtReadyTitle", "All 9 checks pass");
            SetText("TxtDiscordInitial", "?");
            SetText("TxtVersion", "1.3.220"); SetText("TxtBuildLine", "game\n1.6.1170");
            var shell = assembly.GetType("Thornswood.Shell", true);
            shell.GetField("win", Static).SetValue(null, w);
            shell.GetField("cfg", Static).SetValue(null, new Config());
            shell.GetMethod("Bind", Static).Invoke(null, null);
            shell.GetMethod("BuildThemeRow", Static).Invoke(null, null);
            shell.GetMethod("BuildThemeEditor", Static).Invoke(null, null);
            GalleryScreens.Populate(w, false);
            foreach (string name in new[] { "BoxMicrophone", "BoxAudioOutput" })
            {
                var combo = w.FindControl<ComboBox>(name);
                combo.ItemsSource = new[] { "Windows default" }; combo.SelectedIndex = 0;
            }
            w.FindControl<CheckBox>("ChkMusic").IsChecked = true;
            w.FindControl<Slider>("SldMusic").Value = 50;
            w.FindControl<CheckBox>("ChkCrashSnapshots").IsChecked = true;
            SetText("TxtNowPlaying", "Now playing: Thornswood theme · 0:12");
            SetText("TxtCrashFolder", @"C:\Thornswood\Profile\Crashes");
            shell.GetMethod("FillDisplayChoices", Static).Invoke(null, new object[] { "1920x1080", 144 });
            var display = w.FindControl<StackPanel>("DisplayModeRow");
            foreach (var mode in new[] { "Borderless", "Fullscreen", "Windowed" })
                display.Children.Add(new Button { Content = mode, Theme = (Avalonia.Styling.ControlTheme)w.FindResource("Ghost") });
            SetText("TxtOwnGameState", "Game folder ready");
            w.FindControl<CheckBox>("ChkVSync").IsChecked = true;
            DiagScreens.Populate(w, shell, false);
            var news = new NewsItem[] { new NewsItem { date = "12-18-2026", title = "The fixes from our latest playtest", body = "Character creation, travel and game stability.", details = new[] { "Improved character appearance", "Fixed several dungeon encounters" } }, new NewsItem { date = "12-16-2026", title = "An update to the world", body = "The latest changes to the holds and their services." } };
            shell.GetMethod("DrawNews", Static)?.Invoke(null, new object[] { news, false, DateTime.MinValue });
            w.FindControl<Button>("BtnServerMain").Tag = "on";
            w.FindControl<Control>("RadioServerMain").IsVisible = true;
            w.Show();
            try
            {
                foreach (string name in names)
                {
                    foreach (string page in names)
                        if (w.FindControl<Control>(page) is Control control) control.IsVisible = page == name;
                    bool play = name == "PagePlay";
                    w.FindControl<Control>("BackdropDim").IsVisible = !play;
                    w.FindControl<Grid>("HeaderArt").Effect = play ? null : new BlurEffect { Radius = 26 };
                    w.FindControl<Control>("PageHead").IsVisible = !play && name != "PageGallery" && name != "PageNews" && name != "PageDiag";
                    SetText("TxtPageTitle", name.Substring(4) == "Diag" ? "Diagnostics" : name.Substring(4));
                    foreach (var navName in new[] { "Play", "Gallery", "News", "Diag", "Settings" })
                        w.FindControl<Button>("Nav" + navName).Tag = name == "Page" + navName ? "on" : "off";
                    Dispatcher.UIThread.RunJobs();
                    w.UpdateLayout();
                    Dispatcher.UIThread.RunJobs();
                    using var frame = w.CaptureRenderedFrame();
                    if (frame == null) throw new InvalidOperationException("No launcher frame for " + name);
                    frame.Save(Path.Combine(destination, "launcher-" + name.Substring(4).ToLowerInvariant() + ".png"), new Avalonia.Media.Imaging.PngBitmapEncoderOptions());
                }
            }
            finally { w.Close(); }
            return 0;
        }
    }
}
