using System;
using System.Collections;
using System.Reflection;
using Avalonia.Controls;
using Avalonia.Media;

namespace Thornswood.Tests
{
    // The real launcher renderers receive deterministic observations here,
    // without reading the installed profile or running a scan on this PC.
    static class DiagScreens
    {
        const BindingFlags Static = BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic;

        public static void Populate(MainWindow w, Type shell, bool healthy = false)
        {
            var assembly = typeof(App).Assembly;
            void Text(string name, string value) => w.FindControl<TextBlock>(name).Text = value;
            object Call(string name, params object[] args) => shell.GetMethod(name, Static).Invoke(null, args);

            Type issue = assembly.GetType("Thornswood.Issue", true);
            IList issues = (IList)Activator.CreateInstance(typeof(System.Collections.Generic.List<>).MakeGenericType(issue));
            if (!healthy)
                foreach (string line in new[] {
                    "Windows' Skyrim folders point at Thornswood's.", "Profile settings file has the old resolution.",
                    "Desktop shortcut points at the old icon.", "Crash folder has 3 snapshots, 2 are kept.",
                    "An old launcher log is over 50 MB."
                }) issues.Add(Activator.CreateInstance(issue, line, false));
            shell.GetField("shownScanIssues", Static).SetValue(null, issues);
            shell.GetField("showScanMore", Static).SetValue(null, false);
            shell.GetField("scanAt", Static).SetValue(null, DateTime.UtcNow.AddSeconds(-12));
            Text("TxtVerifyTitle", healthy ? "Everything matches" : "5 worth putting right · Fix puts all right");
            Text("TxtVerifyCount", healthy ? "✓" : "5");
            Text("TxtIconState", "Shortcut icon · " + (healthy ? "up to date" : "out of date"));
            var color = (IBrush)Call("Res", healthy ? "Ok" : "Warn");
            w.FindControl<Avalonia.Controls.Shapes.Ellipse>("DotVerify").Stroke = color;
            w.FindControl<Avalonia.Controls.Shapes.Ellipse>("DotIcon").Fill = color;
            w.FindControl<TextBlock>("TxtVerifyCount").Foreground = color;
            w.FindControl<Button>("BtnFix").IsEnabled = !healthy;
            Call("DrawScanAt"); Call("DrawScanLines");

            Type check = assembly.GetType("Thornswood.Check", true);
            IList checks = (IList)Activator.CreateInstance(typeof(System.Collections.Generic.List<>).MakeGenericType(check));
            string[][] values = {
                new[] {"Game build","Skyrim 1.6.1170"}, new[] {"Script Extender","SKSE 2.2.6"}, new[] {"Address Library","versionlib 1.6.1170"},
                new[] {"Multiplayer","SkyMP client"}, new[] {"Client","Runtime ready"}, new[] {"Mods","214 plugins"},
                new[] {"Mod list","matches the server"}, new[] {"Other servers","none"}, new[] {"Steam","running"}
            };
            foreach (var value in values) checks.Add(Activator.CreateInstance(check, value[0], true, value[1]));
            shell.GetField("showChecks", Static).SetValue(null, false);
            Call("DrawDiagnosticChecks", checks);

            var mods = w.FindControl<Grid>("DiagCollection");
            mods.Children.Clear();
            var vortex = (Control)Call("DiagnosticModCard", "Vortex", "Collection revision 41 · same as the server", "Open Vortex", (Action)(() => { }), false);
            var mo2 = (Control)Call("DiagnosticModCard", "Mod Organizer 2", @"Into C:\Thornswood\Mods, without Vortex", "Install with Mod Organizer 2", (Action)(() => { }), false);
            Grid.SetColumn(vortex, 0); Grid.SetColumn(mo2, 1); mods.Children.Add(vortex); mods.Children.Add(mo2);

            var readings = w.FindControl<StackPanel>("DiagReadings"); readings.Children.Clear();
            Type reading = assembly.GetType("Thornswood.Reading", true);
            (int severity, string title, string detail)[] observed = {
                (1,"Not run from here yet", ""), (0,"Mod list matches the server","214 plugins, in order"), (0,"No crash logs",""),
                (0,"The server answers","42 ms round trip"), (0,"Voice answers","Hold V to talk"), (0,"Steam is running",""), (0,"Disk space","412.3 GB free on C:")
            };
            foreach (var row in observed) readings.Children.Add((Control)Call("ReadingRow", Activator.CreateInstance(reading, row.severity, row.title, row.detail)));
            Text("TxtDiagNote", "None built yet.");
        }
    }
}
