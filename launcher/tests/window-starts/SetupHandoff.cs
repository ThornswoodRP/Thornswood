using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Threading;
using Avalonia.VisualTree;

namespace Thornswood.Tests
{
    static class SetupHandoff
    {
        const BindingFlags Instance = BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic;
        static readonly Assembly Launcher = typeof(App).Assembly;
        static Type TypeOf(string name) => Launcher.GetType("Thornswood." + name, true);

        public static void Run(Action<string, Action> check)
        {
            check("Install writes the scratch install and Close hands its root to the launcher", () => Case(true));
            check("a failed multiplayer check keeps setup open with its reason and never hands off", () => Case(false));
        }

        static void Case(bool success)
        {
            string scratch = Directory.CreateTempSubdirectory("ts-6275-").FullName;
            try
            {
                string root = Path.Combine(scratch, "Chosen install");
                string package = Path.Combine(scratch, "package");
                string steam = Path.Combine(scratch, "Steam");
                string game = Path.Combine(steam, "steamapps", "common", "Skyrim Special Edition");
                string record = Path.Combine(scratch, "install-root.txt");
                const string plugin = "Data/Fixture.esp";
                const string client = "Data/SKSE/Plugins/MpClientPlugin.dll";
                Put(game, "SkyrimSE.exe", "fixture executable bytes, not a program");
                Put(game, "Data/Skyrim.esm", "original Steam bytes");
                Put(package, "Game/" + plugin, "packaged plugin");
                if (success) Put(package, "Game/" + client, "packaged client");
                Put(package, "config.json", "{\"Channel\":\"dev\"}");

                Type choiceType = TypeOf("InstallChoice");
                object choice = Activator.CreateInstance(choiceType, true);
                foreach (var (name, value) in new[] { ("Root", root), ("Package", package), ("SteamRoot", steam), ("SteamGame", game) })
                    choiceType.GetField(name).SetValue(choice, value);
                Type windowType = TypeOf("InstallWindow");
                Type lookType = TypeOf("SystemLook");
                var ctor = windowType.GetConstructor(Instance, null, new[] { lookType, choiceType, typeof(string), typeof(Func<string, long>) }, null)
                    ?? throw new InvalidOperationException("the scratch setup inputs are not wired");
                var window = (Window)ctor.Invoke(new[] { Activator.CreateInstance(lookType, true), choice, record, (Func<string, long>)(_ => long.MaxValue) });
                var handoff = TypeOf("Shell").GetMethod("RunSetup", BindingFlags.Static | BindingFlags.NonPublic)
                    ?? throw new InvalidOperationException("Shell has no isolated setup handoff");
                var done = (Task<string>)windowType.GetProperty("Done").GetValue(window);
                string openedRoot = null;
                int opens = 0;
                Exception fault = null;
                // Watch Close becoming available, then read the completed
                // window on the dispatcher's next turn. The gate bounds a
                // worker that never posts a result.
                window.Opened += (_, _) => Dispatcher.UIThread.Post(Start);
                handoff.Invoke(null, new object[] { window, (Action<string>)(p => { opens++; openedRoot = p; }) });
                if (fault != null) throw fault;
                Require(done.IsCompletedSuccessfully && !window.IsVisible, "Close did not complete setup");
                Require(opens == (success ? 1 : 0) && openedRoot == (success ? root : null), "wrong launcher-window handoff");

                void Start()
                {
                    try
                    {
                        ((CheckBox)Field("chkOwn")).IsChecked = true;
                        windowType.GetMethod("ShowReady", Instance).Invoke(window, null);
                        ((CheckBox)Field("chkAge")).IsChecked = true;
                        foreach (var box in (CheckBox[])Field("agree")) box.IsChecked = true;
                        var install = (Button)Field("btnGo");
                        Require(install.IsEffectivelyEnabled && install.IsEffectivelyVisible, "Install is not available");
                        var close = (Button)Field("btnClose");
                        // The button is Stop for the whole install (#5272), so
                        // the install has finished when it says Open Thornswood,
                        // and has not when it says Close.
                        close.PropertyChanged += (_, e) =>
                        {
                            if (e.Property == Button.ContentProperty && (Equals(close.Content, "Open Thornswood") || Equals(close.Content, "Close")))
                                Dispatcher.UIThread.Post(VerifyAndClose);
                        };
                        install.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                        Require(close.IsEnabled && Equals(close.Content, "Stop") && ((Button)Field("btnLog")).IsVisible && !((TextBox)Field("txtLog")).IsVisible, "the Install button did not start the worker with Stop on and the log optional");
                    }
                    catch (Exception e) { fault = e; Shut(); }
                }

                void VerifyAndClose()
                {
                    try
                    {
                        Require((bool)Field("finished"), "the last button showed before the worker finished");
                        Require(Equals(((Button)Field("btnClose")).Content, success ? "Open Thornswood" : "Close"), "the last button says " + ((Button)Field("btnClose")).Content);
                        Require(window.IsVisible && !done.IsCompleted && opens == 0, "setup did not wait for Close");
                        string log = ((TextBox)Field("txtLog")).Text;
                        // What the window shows holds no check codes and none
                        // of the install's bookkeeping, which goes to the log
                        // file only (#4738).
                        Require(!Regex.IsMatch(log, @"\[(ok|next|MISS)\]"), "a check code reached the window: " + log);
                        Require(!log.Contains("installing the mods, ", StringComparison.Ordinal), "the copy's timing reached the window: " + log);
                        Require(File.ReadAllText(Path.Combine(root, "Profile", "setup-log.txt")).Contains("  installing the mods, ", StringComparison.Ordinal),
                                "the copy's timing is not in setup-log.txt");
                        if (success)
                        {
                            var page = (StackPanel)Field("followUp");
                            string shown = string.Join("\n", page.GetVisualDescendants().OfType<TextBlock>().Select(b => b.Text));
                            Require(page.IsVisible && shown.Contains("1. ") && shown.Contains("Play") && shown.Contains("Unchanged") && shown.Contains("Made after Vortex deploys") && shown.Contains("Address library") && shown.Contains("Collection") && shown.Contains("Multiplayer") && shown.Contains("Install the collection in Vortex") && !((TextBox)Field("txtLog")).IsVisible, "the checks or the next steps are not shown: " + shown);
                            Require(File.ReadAllText(record) == root + "\r\n", "the install record does not name the scratch root");
                            Require(File.Exists(Path.Combine(root, "Profile/accepted.json")), "the agreements were not recorded");
                            Require(!File.Exists(Path.Combine(root, "Profile/applied.txt")), "setup still lays down applied.txt, which nothing reads (#7234)");
                            Bytes(root, "Profile/Payload/" + plugin, "packaged plugin");
                            Bytes(root, "Profile/Payload/" + client, "packaged client");
                            using var config = JsonDocument.Parse(File.ReadAllText(Path.Combine(root, "config.json")));
                            Require(config.RootElement.GetProperty("MakeOwnGame").GetBoolean(), "the window's own-folder choice was not saved");
                        }
                        else
                        {
                            string why = ((TextBlock)Field("txtWhy")).Text;
                            Require(why.StartsWith("Thornswood is installed but not ready to play: Thornswood's online client is missing. Send staff a screenshot", StringComparison.Ordinal)
                                    && log.Contains("  Thornswood's online client is missing.", StringComparison.Ordinal), "the failed check is not explained: " + why);
                            Require(!File.Exists(record), "a refused install wrote the root record");
                        }
                        Bytes(game, "Data/Skyrim.esm", "original Steam bytes");
                        Require(!File.Exists(Path.Combine(game, plugin)), "the own-folder install wrote into Steam");
                    }
                    catch (Exception e) { fault = e; }
                    finally
                    {
                        if (!(bool)Field("installing"))
                        {
                            var close = (Button)Field("btnClose");
                            if (close.IsEffectivelyEnabled && (bool)Field("finished"))
                                close.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                            else Shut();
                        }
                    }
                }

                // Past the window's own question about closing, which nobody
                // here would answer.
                void Shut()
                {
                    windowType.GetField("finished", Instance).SetValue(window, true);
                    window.Close();
                }

                object Field(string name) => windowType.GetField(name, Instance).GetValue(window);
            }
            finally { Directory.Delete(scratch, true); }
        }

        static void Put(string root, string relative, string text)
        {
            string path = Path.Combine(root, relative);
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            File.WriteAllText(path, text);
        }

        static void Bytes(string root, string relative, string expected) =>
            Require(File.ReadAllText(Path.Combine(root, relative)) == expected, "unexpected bytes in " + relative);

        static void Require(bool condition, string reason)
        {
            if (!condition) throw new InvalidOperationException(reason);
        }
    }
}
