using System;
using System.IO;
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
            object look = Activator.CreateInstance(lookType, true);
            lookType.GetField("TextScale").SetValue(look, 1.0);
            object choice = Activator.CreateInstance(choiceType, true);
            choiceType.GetField("Root").SetValue(choice, @"C:\Thornswood");
            choiceType.GetField("SteamRoot").SetValue(choice, @"C:\Steam");
            choiceType.GetField("SteamGame").SetValue(choice, @"C:\Steam\steamapps\common\Skyrim Special Edition");
            var create = windowType.GetConstructor(Any, null, new[] { lookType, choiceType, typeof(string), typeof(Func<string, long>) }, null);
            var w = (Window)create.Invoke(new object[] { look, choice, Path.Combine(destination, "fixture-record.json"), new Func<string, long>(_ => 122L * 1024 * 1024 * 1024) });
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
                frame.Save(Path.Combine(destination, name + ".png"), new Avalonia.Media.Imaging.PngBitmapEncoderOptions());
            }
            try
            {
                w.Width = 940;
                w.Height = 720;
                Call("AddDrive", "C:\\", 122L * 1024 * 1024 * 1024);
                Call("AddDrive", "D:\\", 81L * 1024 * 1024 * 1024);
                Call("SetRoot", @"C:\Thornswood");
                w.Show();
                Capture("installer-choices");
                Call("ShowReady");
                Capture("installer-ready");
                Call("ShowInstalling");
                ((TextBlock)Field("txtStat")).Text = "Installing the mods";
                ((ProgressBar)Field("bar")).IsIndeterminate = false;
                ((ProgressBar)Field("bar")).Value = 620;
                Capture("installer-installing");
                Call("ShowStopped", "Setup could not write Thornswood's files. Check that the disk is available and try again.");
                Capture("installer-stopped");
                ((TextBox)Field("txtLog")).Text = "Installed.\n\nNext, in Thornswood:\n  1. Install the collection in Vortex.\n  2. Connect Discord.\n  3. Press Play.\n";
                Call("ShowInstalled", @"C:\Thornswood");
                Capture("installer-installed");
            }
            finally { Call("LetGo"); }
            return 0;
        }
    }
}
