using System;
using System.IO;
using System.Linq;
using System.Reflection;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Media;
using Avalonia.Threading;
using Avalonia.VisualTree;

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
            var w = new MainWindow { Width = 1220, Height = 800 };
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
            SetText("TxtVersion", "1.3.220"); SetText("TxtBuildLine", "Game\n1.6.1170");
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
            shell.GetMethod("WireDisplay", Static).Invoke(null, null);
            FillDisplay(shell, "Borderless");
            SetText("TxtUpdateState", "Up to date with Main, 1.3.220");
            void Fact(string rows, string label, string value, bool path) =>
                shell.GetMethod("AddFactRow", Static).Invoke(null, new object[] { w.FindControl<StackPanel>(rows), label, value, path });
            Fact("CrashRows", "Up to", "9 GB each · 2 kept", false); Fact("CrashRows", "Folder", @"C:\Thornswood\Profile\Crashes", true);
            Fact("PathRows", "Install", @"C:\Thornswood", true); Fact("PathRows", "Game", @"C:\Thornswood\Game", true);
            Fact("PathRows", "Settings", @"C:\Thornswood\Profile\MyGames", true); Fact("PathRows", "Browser", "Not known yet", true);
            Fact("OwnGameRows", "State", "Not made yet", false); Fact("OwnGameRows", "Vortex", "Found in the Steam library", true);
            w.FindControl<Border>("DevBuildCard").IsVisible = true;
            Fact("DevBuildRows", "Copy", "Old copy, no longer updates", false);
            w.FindControl<CheckBox>("ChkVSync").IsChecked = true;
            DiagScreens.Populate(w, shell, false);
            var news = new NewsItem[] { new NewsItem { date = "12-18-2026", title = "Dungeons and characters", groups = new[] { new NewsGroup { Area = "Dungeons", Details = new[] { "The road camp no longer takes places away from the bandits inside the cave." } }, new NewsGroup { Area = "Characters", Details = new[] { "Pick Dance once on the wheel. It repeats until you move.", "Your hands stay bound when you speak in cuffs." } } } }, new NewsItem { date = "12-16-2026", title = "An update to the world", body = "The latest changes to the holds and their services." } };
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
                    w.FindControl<Control>("WindowPlate").IsVisible = play;
                    w.FindControl<Grid>("HeaderArt").Effect = play ? null : new BlurEffect { Radius = 26 };
                    foreach (var navName in new[] { "Play", "Gallery", "News", "Diag", "Settings" })
                        w.FindControl<Button>("Nav" + navName).Tag = name == "Page" + navName ? "on" : "off";
                    string file = "launcher-" + name.Substring(4).ToLowerInvariant();
                    Save(w, destination, file);
                    // A page longer than the window, again at its end.
                    var scroll = w.FindControl<Control>(name).GetVisualDescendants().OfType<ScrollViewer>().FirstOrDefault(v => v.Extent.Height > v.Viewport.Height + 1 && v.TemplatedParent == null);
                    if (scroll != null) { scroll.ScrollToEnd(); Save(w, destination, file + "-end"); }
                    if (name == "PageSettings") foreach (string box in new[] { "BoxResolution", "BoxFrameLimit" }) Open(w, w.FindControl<ComboBox>(box), destination, file + "-" + box.Substring(3).ToLowerInvariant());
                    if (play) States(w, shell, destination);
                }
            }
            finally { w.Close(); }
            return 0;
        }

        static void Save(MainWindow w, string destination, string name)
        {
            Dispatcher.UIThread.RunJobs();
            w.UpdateLayout();
            Dispatcher.UIThread.RunJobs();
            using var frame = w.CaptureRenderedFrame();
            if (frame == null) throw new InvalidOperationException("No launcher frame for " + name);
            frame.Save(Path.Combine(destination, name + ".png"), new Avalonia.Media.Imaging.PngBitmapEncoderOptions());
        }

        // The Display card for a 2560x1440 screen, in one of its modes.
        static void FillDisplay(Type shell, string mode)
        {
            Type display = shell.Assembly.GetType("Thornswood.Display", true), size = display.GetNestedType("ScreenMode"), choice = display.GetNestedType("Choice");
            object Of(int width, int height)
            {
                object s = Activator.CreateInstance(size);
                size.GetField("Width").SetValue(s, width); size.GetField("Height").SetValue(s, height); size.GetField("Hz").SetValue(s, 144);
                return s;
            }
            object c = Activator.CreateInstance(choice);
            choice.GetField("Mode").SetValue(c, mode); choice.GetField("FrameLimit").SetValue(c, 144);
            var modes = (System.Collections.IList)Activator.CreateInstance(typeof(System.Collections.Generic.List<>).MakeGenericType(size));
            foreach (var (width, height) in new[] { (2560, 1440), (1920, 1200), (1920, 1080), (1680, 1050), (1600, 900), (1440, 900), (1366, 768), (1280, 1024), (1280, 800), (1280, 720), (1024, 768), (800, 600) })
                modes.Add(Of(width, height));
            shell.GetMethod("FillDisplay", Static).Invoke(null, new object[] { c, Of(2560, 1440), modes });
        }

        // A dropdown open over the page it is on.
        static void Open(MainWindow w, ComboBox box, string destination, string name)
        {
            box.BringIntoView();
            Dispatcher.UIThread.RunJobs();
            w.UpdateLayout();
            box.IsDropDownOpen = true;
            Save(w, destination, name + "-open");
            box.IsDropDownOpen = false;
            Dispatcher.UIThread.RunJobs();
        }

        // Play held by three things, with both cards up, and Play once this PC
        // has played, with a gallery picture's credit. Then a box over it.
        static void States(MainWindow w, Type shell, string destination)
        {
            Type check = typeof(App).Assembly.GetType("Thornswood.Check", true);
            var held = (System.Collections.IList)Activator.CreateInstance(typeof(System.Collections.Generic.List<>).MakeGenericType(check));
            foreach (var (row, words) in new[] { ("Discord", "Discord not connected"), ("Terms", "Terms not accepted"), ("Launcher", "Launcher update waiting"), ("Game build", "Wrong Skyrim build"), ("Steam", "Steam not running") })
            {
                object c = Activator.CreateInstance(check, row, false, "");
                check.GetField("Problem").SetValue(c, words);
                held.Add(c);
            }
            shell.GetMethod("UpdateReadySummary", Static).Invoke(null, new object[] { held });
            shell.GetMethod("SayPlay", Static).Invoke(null, new object[] { held });
            w.FindControl<Button>("BtnPlay").IsEnabled = false;
            w.FindControl<TextBlock>("TxtUpdateNote").Text = "1.3.219 → 1.3.220";
            w.FindControl<TextBlock>("TxtDowngradeNote").Text = "Server 1.6.1170 · yours 1.7.104 · about 11 GB";
            w.FindControl<Control>("UpdateBar").IsVisible = w.FindControl<Control>("DowngradeBar").IsVisible = true;
            w.FindControl<Control>("TagDevStaff").IsVisible = true;
            Save(w, destination, "launcher-play-held");

            var none = (System.Collections.IList)Activator.CreateInstance(held.GetType());
            shell.GetField("readyCount", Static).SetValue(null, 9);
            shell.GetMethod("UpdateReadySummary", Static).Invoke(null, new object[] { none });
            shell.GetMethod("SayPlay", Static).Invoke(null, new object[] { none });
            w.FindControl<Button>("BtnPlay").IsEnabled = true;
            w.FindControl<Control>("UpdateBar").IsVisible = w.FindControl<Control>("DowngradeBar").IsVisible = false;
            w.FindControl<Control>("FirstRunCard").IsVisible = false;
            w.FindControl<Control>("QuickKeysCard").IsVisible = true;
            foreach (var (key, what) in new[] { ("Esc", "The menu"), ("G", "Emote wheel"), ("H", "Trade"), ("P", "Invite to your party"), ("Y", "Add a friend") })
                shell.GetMethod("AddKey", Static).Invoke(null, new object[] { key, what });
            w.FindControl<Control>("GalleryCard").IsVisible = true;
            w.FindControl<TextBlock>("GalleryTitle").Text = "Lanterns over Whiterun";
            w.FindControl<TextBlock>("GalleryBy").Text = "By Corvus";
            Save(w, destination, "launcher-play-played");

            // Shell attaches the window's own box once it is on screen, which
            // this fixture never runs, so it is attached here as Shell does.
            Type box = shell.Assembly.GetType("Thornswood.AskBox", true);
            box.GetMethod("Attach", Static).Invoke(null, new object[] { w, w.FindControl<Panel>("AskLayer"), w.FindControl<Control>("LookBody"), Activator.CreateInstance(shell.Assembly.GetType("Thornswood.AskBox+Look", true)) });
            shell.Assembly.GetType("Thornswood.Ask", true).GetMethod("YesNoAsync", Static).Invoke(null, new object[] {
                "About 11 GB from Steam. Your Steam copy is not changed.\nDo not type or click while Steam's window is in front.\n\nSteam only hands out an older build through its console, so the launcher types these there.",
                "Downgrade Skyrim to 1.6.1170?", Enum.Parse(shell.Assembly.GetType("Thornswood.Ask+Icon", true), "Question"), false, "Downgrade", "Not now", false });
            Save(w, destination, "launcher-box");
            box.GetMethod("Detach", Static).Invoke(null, new object[] { w });
            var layer = w.FindControl<Grid>("AskLayer");
            layer.Children.Clear(); layer.IsVisible = false;
            foreach (var child in ((Grid)layer.Parent).Children) child.IsEnabled = true;
            w.FindControl<Control>("LookBody").IsEnabled = true;
        }
    }
}
