using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Linq.Expressions;
using System.Reflection;
using System.Runtime.ExceptionServices;
using System.Threading;
using System.Threading.Tasks;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Input;
using Avalonia.Threading;
using Avalonia.VisualTree;

namespace Thornswood.Tests
{
    /// <summary>
    /// The install window from the keyboard (#4459), for
    /// launcher\tests\test-4459-setup-keys.ps1. It placed focus nowhere when
    /// it opened, Enter and Esc did nothing of the window's own, and when an
    /// install stopped nothing moved to Close, so a person on the keyboard or
    /// a screen reader had to hunt for every step.
    ///
    /// The real window, out of the launcher's own Thornswood.dll, on
    /// Avalonia's headless platform, worked with key presses the way a
    /// keyboard works it. The stop is planted: an install folder no path can
    /// be made of (it holds a NUL), so the install's own thread stops at its
    /// first step and says why in this window, as every stop does, and
    /// nothing is written anywhere. One PASS or FAIL line a check.
    /// </summary>
    static class SetupKeys
    {
        static int fails;
        static Type winType;
        const BindingFlags Any = BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic;

        static void Check(string what, Action run)
        {
            try { run(); Console.WriteLine("PASS  " + what); }
            catch (Exception e)
            {
                if (e is TargetInvocationException t && t.InnerException != null) e = t.InnerException;
                fails++;
                // The reason on the FAIL line itself, so the gate's annotation,
                // which keeps only FAIL lines, says why and not just what.
                string why = (e.GetType().FullName + ": " + e.Message).Replace("\r", " ").Replace("\n", " ");
                if (why.Length > 1500) why = why.Substring(0, 1500) + "...";
                Console.WriteLine("FAIL  " + what + " | " + why);
            }
        }

        public static int Run()
        {
            winType = typeof(App).Assembly.GetType("Thornswood.InstallWindow", false);
            Check("the launcher has its install window", () =>
            {
                if (winType == null) throw new InvalidOperationException("there is no Thornswood.InstallWindow");
            });
            if (winType != null)
            {
                Opens();
                EscCloses();
                EnterInstallsAndStops();
                SuccessWaitsForClose();
            }
            Console.WriteLine(fails == 0 ? "the setup window works from the keyboard" : fails + " check(s) failed");
            return fails == 0 ? 0 : 1;
        }

        // ------------------------------------------------------------ opening

        static void Opens()
        {
            Check("as it opens, focus is on its first control, top to bottom", () =>
            {
                Window w = Open();
                try
                {
                    Control first = Descendants(w).OfType<Control>().FirstOrDefault(Acts);
                    if (first == null) throw new InvalidOperationException("the window has no button or box to act on");
                    object now = Focused(w);
                    if (!ReferenceEquals(now, first))
                        throw new InvalidOperationException("focus is on " + Name(now) + ", and the first control is " + Name(first));
                }
                finally { w.Close(); }
            });
        }

        static void EscCloses()
        {
            Check("Esc does what Not now does: the window closes, with no install", () =>
            {
                Window w = Open();
                Task<string> done = Done(w);
                var painted = typeof(App).Assembly.GetType("Thornswood.Ask").GetField("Painted", BindingFlags.Static | BindingFlags.Public);
                object previous = painted.GetValue(null);
                try
                {
                    painted.SetValue(null, Reply(painted.FieldType, 1));
                    Press(w, PhysicalKey.Escape);
                    if (done.IsCompleted) throw new InvalidOperationException("cancel did not keep the window open");
                    painted.SetValue(null, Reply(painted.FieldType, 0));
                    Press(w, PhysicalKey.Escape);
                    if (!done.IsCompleted) throw new InvalidOperationException("the window is still open");
                    if (done.Result != null) throw new InvalidOperationException("it closed with a folder, " + done.Result);
                }
                finally { painted.SetValue(null, previous); if (!done.IsCompleted) w.Close(); }
            });
        }

        // ------------------------------------------------- Install, and a stop

        static void EnterInstallsAndStops()
        {
            Window w = null;
            bool started = false;
            Check("with every box ticked, Enter on a tick box starts the install, as Install does", () =>
            {
                w = Open();
                // Skyrim's drive is cleared, so no question about another
                // drive is asked, and the folder is the planted one.
                Set(w, "skyrimDrive", "");
                Set(w, "earlier", null);
                // Supply the discovery result without pointing at a real Steam install.
                Set(w, "skyrimPath", Path.Combine(Path.GetTempPath(), "skyrim-fixture"));
                Set(w, "installRoot", "C:\\Thornswood\0planted");
                winType.GetMethod("ShowReady", Any).Invoke(w, null);
                var age = (CheckBox)Field(w, "chkAge");
                age.IsChecked = true;
                foreach (CheckBox c in (CheckBox[])Field(w, "agree")) c.IsChecked = true;
                Settle(w);
                if (!((Button)Field(w, "btnGo")).IsEnabled) throw new InvalidOperationException("Install stayed off with every box ticked");
                if (!age.Focus(NavigationMethod.Tab)) throw new InvalidOperationException("the tick box took no focus");
                Settle(w);
                Press(w, PhysicalKey.Enter);
                started = ((Control)Field(w, "btnLog")).IsVisible && !((Control)Field(w, "txtLog")).IsVisible;
                if (age.IsChecked != true) throw new InvalidOperationException("Enter unticked the box instead");
                if (!started) throw new InvalidOperationException("the install did not start with an optional log");
            });
            if (w == null) return;
            try
            {
                Check("once the install has started, focus is on what it is doing, not on nothing", () =>
                {
                    if (!started) throw new InvalidOperationException("the install never started");
                    object now = Focused(w);
                    if (!ReferenceEquals(now, Field(w, "btnLog")) && !ReferenceEquals(now, Field(w, "btnClose")))
                        throw new InvalidOperationException("focus is on " + Name(now));
                });
                Check("when the install stops, focus moves to Close", () =>
                {
                    if (!started) throw new InvalidOperationException("the install never started");
                    // The stop comes from the install's own thread, posted to
                    // this one: run what is posted until it has come.
                    DateTime until = DateTime.UtcNow.AddSeconds(30);
                    while (!(bool)Field(w, "finished"))
                    {
                        if (DateTime.UtcNow > until) throw new InvalidOperationException("the planted stop never reached the window");
                        Thread.Sleep(20);
                        Dispatcher.UIThread.RunJobs();
                    }
                    Settle(w);
                    var close = (Button)Field(w, "btnClose");
                    if (!close.IsEnabled) throw new InvalidOperationException("Close is still off");
                    object now = Focused(w);
                    if (!ReferenceEquals(now, close)) throw new InvalidOperationException("focus is on " + Name(now));
                });
                Check("after the stop, Esc closes the window", () =>
                {
                    if (!started) throw new InvalidOperationException("the install never started");
                    Task<string> done = Done(w);
                    Press(w, PhysicalKey.Escape);
                    if (!done.IsCompleted) throw new InvalidOperationException("the window is still open");
                });
            }
            finally { if (!Done(w).IsCompleted && !(bool)Field(w, "installing")) w.Close(); }
        }

        static void SuccessWaitsForClose()
        {
            Window w = null;
            const string root = @"C:\Thornswood";
            Check("successful setup holds its next steps and gives Close the keyboard", () =>
            {
                w = Open();
                const string next = "Installed.\n\nNext, in the launcher:\n1. Press Play.";
                winType.GetMethod("ShowInstalling", Any).Invoke(w, null);
                var log = (TextBox)Field(w, "txtLog");
                log.Text = next;
                winType.GetMethod("ShowInstalled", Any).Invoke(w, new object[] { root });
                Settle(w);
                Task<string> done = Done(w);
                var close = (Button)Field(w, "btnClose");
                if (done.IsCompleted || log.IsEffectivelyVisible || log.Text != next || !((StackPanel)Field(w, "followUp")).GetVisualDescendants().OfType<TextBlock>().Any(x => x.Text == "1. Play"))
                    throw new InvalidOperationException("the next steps did not stay on screen");
                if (!Acts(close) || !Equals(close.Content, "Open Thornswood") || !ReferenceEquals(Focused(w), close))
                    throw new InvalidOperationException("Open Thornswood did not take focus");
                Press(w, PhysicalKey.Enter);
                if (!done.IsCompletedSuccessfully || done.Result != root)
                    throw new InvalidOperationException("Enter did not return the installed folder");
            });
            // #7152: the window stayed closed while the launcher fetched the
            // person's settings from the site, so nothing was on screen.
            Check("after Close the window stays up and says Thornswood is opening, until the launcher lets it go", () =>
            {
                if (w == null) throw new InvalidOperationException("the success case did not open the window");
                var close = (Button)Field(w, "btnClose");
                var body = (TextBlock)Field(w, "txtBody");
                if (!w.IsVisible) throw new InvalidOperationException("the window closed before the launcher's own window was up");
                if (close.IsEffectivelyEnabled) throw new InvalidOperationException("Close is still live after it opened Thornswood");
                if (body.Text != "Opening Thornswood.") throw new InvalidOperationException("the window says \"" + body.Text + "\"");
                Press(w, PhysicalKey.Escape);
                w.Close();
                Settle(w);
                if (!w.IsVisible) throw new InvalidOperationException("Esc or the window's X closed it while Thornswood was opening");
            });
            Check("while the launcher fetches the settings from a slow stand-in site, the window says it is fetching them", () =>
            {
                if (w == null || !w.IsVisible) throw new InvalidOperationException("the window is not up");
                Type shell = typeof(App).Assembly.GetType("Thornswood.Shell", true);
                MethodInfo take = shell.GetMethod("TakeSettings", BindingFlags.Static | BindingFlags.NonPublic);
                if (take == null) throw new InvalidOperationException("Shell has no TakeSettings");
                // Shell.Run pumps what TakeSettings hands back; so does this.
                MethodInfo pump = shell.GetMethod("Pump", BindingFlags.Static | BindingFlags.NonPublic);
                if (pump == null) throw new InvalidOperationException("Shell has no Pump");
                pump = pump.MakeGenericMethod(typeof(string));
                var body = (TextBlock)Field(w, "txtBody");
                var bar = (ProgressBar)Field(w, "bar");
                // Not linked: the site is not asked, so nothing changes.
                bool askedHere = false;
                Func<string> notAsked = () => { askedHere = Dispatcher.UIThread.CheckAccess(); return null; };
                var straight = (Task<string>)take.Invoke(null, new object[] { w, notAsked, false });
                if (!straight.IsCompleted) throw new InvalidOperationException("an unlinked copy's fetch was not done when TakeSettings returned");
                if (body.Text != "Opening Thornswood.") throw new InvalidOperationException("an unlinked copy said \"" + body.Text + "\"");
                if (!askedHere) throw new InvalidOperationException("an unlinked copy's fetch did not run straight away");
                // Linked: the stand-in site answers only after the window has
                // been read from the window's own thread while it waits.
                string said = null;
                bool spinning = false, offThread = false;
                Func<string> slowSite = () =>
                {
                    offThread = !Dispatcher.UIThread.CheckAccess();
                    Dispatcher.UIThread.Invoke(() => { said = body.Text; spinning = bar.IsEffectivelyVisible && bar.IsIndeterminate; });
                    return "Took your launcher settings from your Discord account.";
                };
                string got = (string)pump.Invoke(null, new object[] { take.Invoke(null, new object[] { w, slowSite, true }) });
                if (got != "Took your launcher settings from your Discord account.") throw new InvalidOperationException("the fetch's line came back as " + (got ?? "null"));
                if (!offThread) throw new InvalidOperationException("the fetch ran on the window's thread, so the window could not draw while it waited");
                if (said == null || !said.Contains("Fetching your launcher settings from thornswood.net"))
                    throw new InvalidOperationException("while the site was slow the window said \"" + (said ?? "nothing") + "\"");
                if (!spinning) throw new InvalidOperationException("the bar did not show the wait");
            });
            Check("an ordinary start shows the start window while it fetches the settings, and it goes once the launcher's window is up (#8483)", () =>
            {
                Type shell = typeof(App).Assembly.GetType("Thornswood.Shell", true);
                MethodInfo take = shell.GetMethod("TakeSettings", BindingFlags.Static | BindingFlags.NonPublic);
                MethodInfo pump = shell.GetMethod("Pump", BindingFlags.Static | BindingFlags.NonPublic).MakeGenericMethod(typeof(string));
                MethodInfo up = shell.GetMethod("OwnWindowUp", BindingFlags.Static | BindingFlags.NonPublic);
                FieldInfo standIn = shell.GetField("standIn", BindingFlags.Static | BindingFlags.NonPublic);
                if (up == null || standIn == null) throw new InvalidOperationException("Shell has no OwnWindowUp or standIn");
                // Not linked: no site, so no window.
                var straight = (Task<string>)take.Invoke(null, new object[] { null, (Func<string>)(() => null), false });
                if (!straight.IsCompleted || standIn.GetValue(null) != null) throw new InvalidOperationException("an unlinked start put a window up or did not fetch straight away");
                // Linked: the stand-in site answers only after the start
                // window has been read from the window's own thread.
                string said = null, title = null;
                bool shown = false, spinning = false, offThread = false;
                Func<string> slowSite = () =>
                {
                    offThread = !Dispatcher.UIThread.CheckAccess();
                    Dispatcher.UIThread.Invoke(() =>
                    {
                        var start = standIn.GetValue(null) as Window;
                        if (start == null || start.GetType().Name != "StartWindow") return;
                        shown = start.IsVisible;
                        title = start.Title;
                        said = start.GetVisualDescendants().OfType<TextBlock>().Select(t => t.Text).FirstOrDefault(t => t != null && t.Length > 0);
                        ProgressBar bar = start.GetVisualDescendants().OfType<ProgressBar>().FirstOrDefault();
                        spinning = bar != null && bar.IsEffectivelyVisible && bar.IsIndeterminate;
                    });
                    return null;
                };
                pump.Invoke(null, new object[] { take.Invoke(null, new object[] { null, slowSite, true }) });
                if (!offThread) throw new InvalidOperationException("the fetch ran on the window's thread, so the start window could not draw while it waited");
                if (!shown) throw new InvalidOperationException("no start window was on screen while the site was slow");
                if (title != "Thornswood") throw new InvalidOperationException("the start window is titled \"" + title + "\"");
                if (said == null || !said.Contains("Fetching your launcher settings from thornswood.net"))
                    throw new InvalidOperationException("while the site was slow the start window said \"" + (said ?? "nothing") + "\"");
                if (!spinning) throw new InvalidOperationException("the start window's bar did not show the wait");
                var left = (Window)standIn.GetValue(null);
                up.Invoke(null, null);
                Settle(left);
                if (left.IsVisible) throw new InvalidOperationException("the start window stayed up after the launcher's window was");
                if (standIn.GetValue(null) != null) throw new InvalidOperationException("OwnWindowUp kept the start window");
            });
            Check("once the launcher's window is up, it lets the install window go", () =>
            {
                if (w == null) throw new InvalidOperationException("the window is not up");
                winType.GetMethod("LetGo", Any).Invoke(w, null);
                Settle(w);
                if (w.IsVisible) throw new InvalidOperationException("LetGo did not close the window");
            });
            if (w != null && w.IsVisible) winType.GetMethod("LetGo", Any).Invoke(w, null);
        }

        // ------------------------------------------------------------ helpers

        static Delegate Reply(Type callback, int result)
        {
            return Expression.Lambda(callback, Expression.Constant(Task.FromResult(result)), Expression.Parameter(callback.GetGenericArguments()[0])).Compile();
        }

        static Window Open()
        {
            Window w;
            try { w = (Window)Activator.CreateInstance(winType, true); }
            catch (TargetInvocationException e) { ExceptionDispatchInfo.Capture(e.InnerException).Throw(); throw; }
            w.Show();
            Settle(w);
            return w;
        }

        static void Settle(Window w)
        {
            for (int i = 0; i < 4; i++)
            {
                Dispatcher.UIThread.RunJobs();
                if (w.IsVisible) w.UpdateLayout();
            }
            Dispatcher.UIThread.RunJobs();
        }

        /// <summary>A key pressed and let go, the way a keyboard sends it.</summary>
        static void Press(Window w, PhysicalKey key)
        {
            w.KeyPressQwerty(key, RawInputModifiers.None);
            Dispatcher.UIThread.RunJobs();
            if (w.IsVisible) w.KeyReleaseQwerty(key, RawInputModifiers.None);
            Dispatcher.UIThread.RunJobs();
        }

        static object Focused(Window w)
        {
            return w.FocusManager?.GetFocusedElement();
        }

        static Task<string> Done(Window w)
        {
            return (Task<string>)winType.GetProperty("Done", Any).GetValue(w);
        }

        static object Field(Window w, string name)
        {
            FieldInfo f = winType.GetField(name, Any);
            if (f == null) throw new InvalidOperationException("InstallWindow has no " + name);
            return f.GetValue(w);
        }

        static void Set(Window w, string name, object value)
        {
            FieldInfo f = winType.GetField(name, Any);
            if (f == null) throw new InvalidOperationException("InstallWindow has no " + name);
            f.SetValue(w, value);
        }

        /// <summary>A control a person acts on with the keyboard: a button, a link or a box, shown and on, and not a part of another control.</summary>
        static bool Acts(Control c)
        {
            return (c is Button || c is TextBox) && c.TemplatedParent == null && c.Focusable && c.IsTabStop
                   && c.IsEffectivelyVisible && c.IsEffectivelyEnabled;
        }

        static string Name(object o)
        {
            if (o == null) return "nothing";
            string s = o.GetType().Name;
            if (o is StyledElement e && !string.IsNullOrEmpty(e.Name)) s += "#" + e.Name;
            if (o is ContentControl cc && cc.Content is string text) s += " \"" + text + "\"";
            return s;
        }

        /// <summary>Top to bottom, in the order the window lays them out.</summary>
        static IEnumerable<Visual> Descendants(Visual root)
        {
            var stack = new Stack<Visual>();
            stack.Push(root);
            while (stack.Count > 0)
            {
                Visual v = stack.Pop();
                yield return v;
                foreach (Visual child in v.GetVisualChildren().Reverse()) stack.Push(child);
            }
        }
    }
}
