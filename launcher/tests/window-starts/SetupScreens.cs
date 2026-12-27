using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Threading;

namespace Thornswood.Tests
{
    // Captures the compiled setup window in scratch states. No installation,
    // account, browser or live server is used by the fixture.
    static class SetupScreens
    {
        const BindingFlags Any = BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic;

        public static int Run(string destination)
        {
            Directory.CreateDirectory(destination);
            Assembly a = typeof(App).Assembly;
            Type windowType = a.GetType("Thornswood.InstallWindow", true);
            Type lookType = a.GetType("Thornswood.SystemLook", true);
            Type choiceType = a.GetType("Thornswood.InstallChoice", true);
            var create = windowType.GetConstructor(Any, null, new[] { lookType, choiceType, typeof(string), typeof(Func<string, long>) }, null);

            // One window in each of its steps. A name after the step says what
            // is planted: the text size, the window's size, a contrast theme.
            void Shots(string named, double scale, double width, double height, bool contrast)
            {
                object look = Activator.CreateInstance(lookType, true);
                lookType.GetField("TextScale").SetValue(look, scale);
                if (contrast)
                {
                    lookType.GetField("HighContrast").SetValue(look, true);
                    var colours = (Dictionary<string, string>)lookType.GetField("Colours").GetValue(look);
                    foreach (var c in new (string, string)[] { ("Window", "#000000"), ("WindowText", "#FFFFFF"), ("Highlight", "#1AEBFF"), ("HighlightText", "#000000"),
                                                                ("ButtonFace", "#000000"), ("ButtonText", "#FFFFFF"), ("GrayText", "#3FF23F"), ("HotLight", "#FFFF00") })
                        colours[c.Item1] = c.Item2;
                }
                object choice = Activator.CreateInstance(choiceType, true);
                choiceType.GetField("Root").SetValue(choice, @"C:\Thornswood");
                choiceType.GetField("SteamRoot").SetValue(choice, @"C:\Steam");
                choiceType.GetField("SteamGame").SetValue(choice, @"C:\Program Files (x86)\Steam\steamapps\common\Skyrim Special Edition");
                var w = (Window)create.Invoke(new object[] { look, choice, Path.Combine(destination, "fixture-record.json"), new Func<string, long>(d => (d.StartsWith("E", StringComparison.Ordinal) ? 88L : 412L) * 1024 * 1024 * 1024) });
                object Field(string name) => windowType.GetField(name, Any).GetValue(w);
                void Call(string name, params object[] args) => windowType.GetMethod(name, Any).Invoke(w, args);
                void Settle()
                {
                    for (int i = 0; i < 4; i++) { Dispatcher.UIThread.RunJobs(); w.UpdateLayout(); }
                }
                void Capture(string name)
                {
                    Settle();
                    Dispatcher.UIThread.RunJobs();
                    using var frame = w.CaptureRenderedFrame();
                    if (frame == null) throw new InvalidOperationException("The setup has no rendered frame.");
                    frame.Save(Path.Combine(destination, "installer-" + name + named + ".png"), new Avalonia.Media.Imaging.PngBitmapEncoderOptions());
                }
                try
                {
                    w.Width = width;
                    w.Height = height;
                    Call("AddDrive", "C:\\", 412L * 1024 * 1024 * 1024);
                    Call("AddDrive", "E:\\", 88L * 1024 * 1024 * 1024);
                    Call("AddDrive", "Z:\\", -1L);
                    Call("SetRoot", @"C:\Thornswood");
                    w.Show();
                    Capture("choices");
                    Call("SetRoot", @"E:\Thornswood");
                    ((CheckBox)Field("chkOwn")).IsChecked = false;
                    Capture("choices-wrong");
                    ((CheckBox)Field("chkOwn")).IsChecked = true;
                    Call("SetRoot", @"C:\Thornswood");
                    Call("ShowReady");
                    ((CheckBox)Field("chkAge")).IsChecked = true;
                    Capture("ready");
                    // The flag Start sets, so what the steps say moves the page.
                    windowType.GetField("installing", Any).SetValue(w, true);
                    Call("ShowInstalling");
                    foreach (string step in new[] { "Finding Skyrim", "The base game", "Installing the mods" }) Call("OnStep", step);
                    windowType.GetField("filesOf", Any).SetValue(w, 2418);
                    windowType.GetField("filesDone", Any).SetValue(w, 1244);
                    Call("Line", "Installing the mods");
                    Call("Line", "  1244 files");
                    Call("Progress", 0.62);
                    Settle();
                    Call("DrawClock");
                    Capture("installing");
                    Call("ToggleLog");
                    Capture("installing-log");
                    Call("ShowStopped", "The mods could not be written to C:\\Thornswood\\Profile\\Payload: there is not enough room on the disk.\n\nThe log is at C:\\Thornswood\\Profile\\setup-log.txt.");
                    Capture("stopped");
                    windowType.GetField("results", Any).SetValue(w, new[] { ("Game 1.6.1170", true), ("Script Extender", false), ("Multiplayer", true), ("Address library", false), ("Load order", false), ("Launcher", true) }
                        .Select(c => new KeyValuePair<string, bool>(c.Item1, c.Item2)).ToArray());
                    ((TextBox)Field("txtLog")).Text = string.Join("\n", new[] {
                        "Checking", "--------",
                        "  Skyrim is on build 1.6.1170, the one the server runs.",
                        "  The script extender, which lets Skyrim load Thornswood, is not here yet. The mod collection brings it.",
                        "  Thornswood's online client is in place.",
                        "  The address library, which the script extender needs, is not here yet. The mod collection brings it.",
                        "  Skyrim's list of mods to load is not here yet. Vortex writes it when it installs the mod collection.",
                        "  The launcher is in place.",
                        "", "Installed.", "", "Next, in Thornswood:",
                        "  1. Install the Thornswood mod collection, the set of mods the server runs, from the card the launcher shows.",
                        "  2. Press Connect Discord at the bottom of the left sidebar.",
                        "  3. Press Play.", "",
                        "Nothing was written into your Steam copy of Skyrim.",
                    });
                    Call("ShowInstalled", @"C:\Thornswood");
                    Capture("installed");
                }
                finally { Call("LetGo"); }
            }

            Shots("", 1.0, 940, 660, false);
            Shots("-small", 1.0, 560, 520, false);
            Shots("-large", 2.25, 940, 660, false);
            Shots("-contrast", 1.0, 940, 660, true);
            return 0;
        }
    }
}
