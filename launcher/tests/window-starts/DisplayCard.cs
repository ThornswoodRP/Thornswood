using System;
using System.Collections;
using System.IO;
using System.Linq;
using System.Reflection;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Interactivity;
using Avalonia.LogicalTree;
using Avalonia.Media;
using Avalonia.Threading;
using Avalonia.VisualTree;

namespace Thornswood.Tests
{
    /// <summary>
    /// The Display card on Settings, pressed the way a person presses it, then
    /// Play's half of it, on a scratch install; and an open dropdown, whose
    /// list and rows have to be the launcher's own (#10481).
    ///
    /// Each press used to go into the game's ini by a way of its own: a size
    /// was written over at Play, a mode button dropped the other picks, and a
    /// refresh of the game folder took them all.
    /// </summary>
    static class DisplayCard
    {
        const BindingFlags Any = BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic;
        static readonly Type Shell = typeof(App).Assembly.GetType("Thornswood.Shell", true);
        static readonly Type Files = Shell.Assembly.GetType("Thornswood.Paths", true);
        static readonly Type Display = Shell.Assembly.GetType("Thornswood.Display", true);
        static readonly Type Size = Display.GetNestedType("ScreenMode");

        const string Shipped = "[Render]\n#Fullscreen=false\n#Borderless=true\nBorderlessUpscale=false\n#Resolution=1920x1080\n" +
            "EnableVSync=true\nEnableTearing=false\nMaximumRefreshRate=240\nFramerateLimit=240\n[Window]\nAutoCenter=false\n";

        static object Call(string name, params object[] args) { return Shell.GetMethod(name, Any).Invoke(null, args); }

        static void Same(string what, object want, object got)
        {
            if (!Equals(want, got)) throw new InvalidOperationException(what + " is " + got + ", not " + want);
        }

        static void Line(string file, string line)
        {
            if (!File.ReadAllLines(file).Contains(line)) throw new InvalidOperationException("no line " + line + " in " + string.Join(" | ", File.ReadAllLines(file)));
        }

        public static void Run(Action<string, Action> check)
        {
            string root = Path.Combine(Path.GetTempPath(), "display-card-" + Guid.NewGuid().ToString("N").Substring(0, 8));
            var win = new MainWindow();
            try
            {
                void Put(string field, string value) { Files.GetField(field, Any).SetValue(null, value); }
                Put("Game", Path.Combine(root, "Game")); Put("LiveMyGames", Path.Combine(root, "MyGames"));
                Put("ProfileDir", root); Put("CfgFile", Path.Combine(root, "config.json")); Put("LogFile", Path.Combine(root, "launcher.log"));
                string ini = (string)Display.GetProperty("IniPath").GetValue(null), saved = Path.Combine(root, "config.json"), prefs = Path.Combine(root, "MyGames", "SkyrimPrefs.ini");
                Directory.CreateDirectory(Path.GetDirectoryName(ini)); Directory.CreateDirectory(Path.GetDirectoryName(prefs));
                File.WriteAllText(ini, Shipped); File.WriteAllText(prefs, "[Display]\niSize W=1280\niSize H=720\n");

                var cfg = new Config();
                Shell.GetField("win", Any).SetValue(null, win); Shell.GetField("cfg", Any).SetValue(null, cfg);
                Call("Bind"); Call("WireDisplay"); Call("BuildDisplay");
                win.FindControl<Control>("PageSettings").IsVisible = true;
                win.Show(); Dispatcher.UIThread.RunJobs();

                ComboBox sizes = win.FindControl<ComboBox>("BoxResolution"), limits = win.FindControl<ComboBox>("BoxFrameLimit");
                CheckBox vsync = win.FindControl<CheckBox>("ChkVSync");
                Button Mode(string name) { return win.FindControl<StackPanel>("DisplayModeRow").Children.OfType<Button>().First(b => (string)b.Content == name); }
                void Press(Button b) { b.RaiseEvent(new RoutedEventArgs(Button.ClickEvent)); Dispatcher.UIThread.RunJobs(); }
                object Of(int w, int h)
                {
                    object s = Activator.CreateInstance(Size);
                    Size.GetField("Width").SetValue(s, w); Size.GetField("Height").SetValue(s, h);
                    return s;
                }
                // The card for a 2560x1440 screen: this machine has its own, or none.
                void Fill()
                {
                    var modes = (IList)Activator.CreateInstance(typeof(System.Collections.Generic.List<>).MakeGenericType(Size));
                    foreach (var (w, h) in new[] { (1280, 720), (2560, 1440), (1920, 1080), (2560, 1080) }) modes.Add(Of(w, h));
                    Call("FillDisplay", Call("DisplayChoice"), Of(2560, 1440), modes);
                }

                check("before anybody has chosen, the card shows what the game's file says and saves nothing", () =>
                {
                    Same("the mode", "on", Mode("Borderless").Tag);
                    Same("the size", 0, sizes.SelectedIndex);
                    Same("the frame limit", "240", limits.SelectedItem);
                    Same("VSync", true, vsync.IsChecked);
                    Same("config.json being there", false, File.Exists(saved));
                });
                check("the size list is the screen's own first, then the rest, largest first", () =>
                {
                    Fill();
                    Same("the list", "Screen size (2560x1440), 2560x1080, 1920x1080, 1280x720", string.Join(", ", sizes.Items));
                });
                check("a picked size is saved, with nothing else to tick or press", () =>
                {
                    sizes.SelectedIndex = 2;
                    Config again = Config.Load(saved);
                    Same("the saved size", "1920x1080", again.Resolution);
                    Same("the saved pick", true, again.LockResolution);
                    Same("the saved mode", "Borderless", again.DisplayMode);
                    Same("the saved frame limit", 240, again.FrameLimit);
                });
                check("the frame limit and VSync are saved as they are changed", () =>
                {
                    limits.SelectedItem = "60";
                    vsync.IsChecked = false; vsync.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                    Config again = Config.Load(saved);
                    Same("the saved frame limit", 60, again.FrameLimit);
                    Same("the saved VSync", false, again.VSync);
                    Same("the saved size", "1920x1080", again.Resolution);
                });
                check("pressing a mode keeps the other three choices", () =>
                {
                    Press(Mode("Fullscreen"));
                    Config again = Config.Load(saved);
                    Same("the saved mode", "Fullscreen", again.DisplayMode);
                    Same("the saved size", "1920x1080", again.Resolution);
                    Same("the saved frame limit", 60, again.FrameLimit);
                    Same("the saved VSync", false, again.VSync);
                    Same("Fullscreen", "on", Mode("Fullscreen").Tag);
                    Same("Borderless", "off", Mode("Borderless").Tag);
                    Same("the frame limit shown", "60", limits.SelectedItem);
                });
                check("the game's file is not touched until Play", () => Same("the ini", Shipped, File.ReadAllText(ini)));
                check("Play writes the choices where the game reads them", () =>
                {
                    Call("WriteDisplay");
                    foreach (string l in new[] { "Fullscreen=true", "Borderless=false", "Resolution=1920x1080", "FramerateLimit=60", "EnableVSync=false", "EnableTearing=true" }) Line(ini, l);
                    Line(prefs, "iSize W=1920"); Line(prefs, "iSize H=1080");
                });
                check("the next Play writes them again over the collection's own file", () =>
                {
                    File.WriteAllText(ini, Shipped);
                    Call("BuildDisplay");
                    Same("Fullscreen", "on", Mode("Fullscreen").Tag);
                    Call("WriteDisplay");
                    foreach (string l in new[] { "Fullscreen=true", "Resolution=1920x1080", "FramerateLimit=60", "EnableVSync=false" }) Line(ini, l);
                });
                check("a window's list leaves out the sizes with no room for one, and keeps the pick for the other modes", () =>
                {
                    cfg.Resolution = "2560x1080"; cfg.DisplayMode = "Windowed";
                    Fill();
                    Same("the list", "Fit the screen (1920x1080), 1920x1080, 1280x720", string.Join(", ", sizes.Items));
                    Same("the size", 0, sizes.SelectedIndex);
                    limits.SelectedItem = "90";
                    Same("the saved size", "2560x1080", Config.Load(saved).Resolution);
                });
                check("the first row follows the screen again", () =>
                {
                    cfg.DisplayMode = "Borderless";
                    Fill();
                    Same("the size", 1, sizes.SelectedIndex);
                    sizes.SelectedIndex = 0;
                    Same("the saved pick", false, Config.Load(saved).LockResolution);
                });
                check("drawing the card again, as a theme change does, saves nothing", () =>
                {
                    string before = File.ReadAllText(saved);
                    File.Delete(saved);
                    Fill(); Call("BuildDisplay");
                    Same("config.json being there", false, File.Exists(saved));
                    File.WriteAllText(saved, before);
                });

                foreach (ComboBox box in win.GetLogicalDescendants().OfType<ComboBox>().ToList().Append(new ComboBox { ItemsSource = new[] { "one", "two" }, SelectedIndex = 0 }))
                    check("the list of " + (box.Name ?? "a dropdown with no look named") + " opens in the launcher's colours", () => Ours(win, box));
            }
            finally
            {
                win.Close();
                if (Directory.Exists(root)) Directory.Delete(root, true);
            }
        }

        // Its list on the launcher's own panel, and the picked row on the
        // accent, both the brushes of the theme that is on.
        static void Ours(MainWindow win, ComboBox box)
        {
            var row = win.FindControl<Panel>("DisplayControls");
            bool mine = box.Name == null;
            if (mine) row.Children.Add(box);
            if (box.ItemCount == 0) box.ItemsSource = new[] { "one", "two" };
            if (box.SelectedIndex < 0) box.SelectedIndex = 0;
            for (ILogical v = box; v != null; v = v.LogicalParent) if (v is Control c) c.IsVisible = true;
            win.UpdateLayout(); Dispatcher.UIThread.RunJobs();
            box.IsDropDownOpen = true;
            Dispatcher.UIThread.RunJobs(); win.UpdateLayout(); Dispatcher.UIThread.RunJobs();
            try
            {
                var popup = box.GetVisualDescendants().OfType<Avalonia.Controls.Primitives.Popup>().First();
                Same("the list's background", Brush(win, "Panel"), ((Border)popup.Child).Background);
                var item = (ComboBoxItem)box.ContainerFromIndex(box.SelectedIndex) ?? throw new InvalidOperationException("the picked row is not drawn");
                Same("the picked row's background", Brush(win, "AccentSoft"), item.GetVisualDescendants().OfType<Border>().First().Background);
                Same("the picked row's words", Brush(win, "GoldHi"), item.Foreground);
            }
            finally { box.IsDropDownOpen = false; Dispatcher.UIThread.RunJobs(); if (mine) row.Children.Remove(box); }
        }

        static object Brush(MainWindow win, string key) { return win.FindResource(key); }
    }
}
