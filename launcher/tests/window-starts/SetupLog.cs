using System;
using System.Globalization;
using System.Linq;
using System.Reflection;
using System.Runtime.ExceptionServices;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Threading;
using Avalonia.VisualTree;

namespace Thornswood.Tests
{
    /// <summary>
    /// What the install says, once Install is pressed (#4754), for
    /// launcher\tests\test-4754-install-log.ps1. The log sat under the
    /// window's text in the same scroll viewer, 330 high whatever the window:
    /// at the usual size only its oldest lines were in sight and the line
    /// being written was below them, at the smallest size none of it was, and
    /// a tall window did not grow it.
    ///
    /// The real window, out of the launcher's own Thornswood.dll, on
    /// Avalonia's headless platform with Skia shaping the text as the
    /// launcher draws it, switched by its own ShowInstalling, which is what
    /// Start does to it, and written to by its own Line, as the install's
    /// steps write. One PASS or FAIL line a check.
    /// </summary>
    static class SetupLog
    {
        static int fails;
        static Type winType, lookType;
        static ConstructorInfo make;
        static MethodInfo show, line;
        const BindingFlags Any = BindingFlags.Instance | BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic;
        const string Newest = "The newest line the install wrote";

        static void Check(string what, Action run)
        {
            try { run(); Console.WriteLine("PASS  " + what); }
            catch (Exception e) when (!Fatal(e))
            {
                if (e is TargetInvocationException t && t.InnerException != null) e = t.InnerException;
                fails++;
                string why = (e.GetType().FullName + ": " + e.Message).Replace("\r", " ").Replace("\n", " ");
                if (why.Length > 1500) why = why.Substring(0, 1500) + "...";
                Console.WriteLine("FAIL  " + what + " | " + why);
            }
        }

        /// <summary>
        /// What no check reports as its own failure: the process cannot go on
        /// after it, so it ends the run rather than becoming one FAIL line.
        /// </summary>
        static bool Fatal(Exception e)
        {
            if (e is TargetInvocationException t && t.InnerException != null) e = t.InnerException;
            return e is OutOfMemoryException || e is StackOverflowException || e is AccessViolationException || e is AppDomainUnloadedException;
        }

        public static int Run()
        {
            Assembly launcher = typeof(App).Assembly;
            winType = launcher.GetType("Thornswood.InstallWindow", false);
            lookType = launcher.GetType("Thornswood.SystemLook", false);
            Check("the launcher has its install window, made with the look it is handed", () =>
            {
                if (winType == null) throw new InvalidOperationException("there is no Thornswood.InstallWindow");
                if (lookType == null) throw new InvalidOperationException("there is no Thornswood.SystemLook");
                make = winType.GetConstructor(Any, null, new Type[] { lookType }, null);
                if (make == null) throw new InvalidOperationException("InstallWindow takes no SystemLook");
            });
            Check("what Install does to the window is one method of its own (ShowInstalling), and each line of the install comes through Line", () =>
            {
                if (winType == null) throw new InvalidOperationException("there is no window to read");
                show = winType.GetMethod("ShowInstalling", Any, null, Type.EmptyTypes, null);
                line = winType.GetMethod("Line", Any, null, new Type[] { typeof(string) }, null);
                if (show == null) throw new InvalidOperationException("there is no ShowInstalling: Start shows the log as it always did, under the text at a fixed height");
                if (line == null) throw new InvalidOperationException("there is no Line(string)");
            });
            if (make == null || show == null || line == null) return Done();

            foreach (double s in new double[] { 1.0, 1.5, 2.25 })
                foreach (var (width, height) in new (double, double)[] { (700, 800), (560, 520), (900, 1300) })
                    Check("at " + Percent(s) + " in a window " + width + " by " + height + ", once Install is pressed the log is in sight, with its newest line", () => InSight(s, width, height));

            Check("at 100%, a window 200 taller gives the log 200 more, and in the usual 700 by 800 the window does not scroll as a whole", () =>
            {
                double at800 = LogHeight(700, 800, out bool scrolls800);
                double at1000 = LogHeight(700, 1000, out bool _);
                if (scrolls800) throw new InvalidOperationException("in 700 by 800 the window scrolls as a whole once it installs");
                if (Math.Abs(at1000 - at800 - 200) > 1)
                    throw new InvalidOperationException("the log is " + Num(at800) + " high in 700 by 800 and " + Num(at1000) + " in 700 by 1000");
            });
            return Done();
        }

        static int Done()
        {
            Console.WriteLine(fails == 0 ? "the install log is in sight while it installs" : fails + " check(s) failed");
            return fails == 0 ? 0 : 1;
        }

        static object Look(double scale)
        {
            object look = Activator.CreateInstance(lookType, true);
            lookType.GetField("HighContrast").SetValue(look, false);
            lookType.GetField("TextScale").SetValue(look, scale);
            return look;
        }

        static void Settle(Window w)
        {
            for (int i = 0; i < 4; i++)
            {
                Dispatcher.UIThread.RunJobs();
                w.UpdateLayout();
            }
            Dispatcher.UIThread.RunJobs();
        }

        static object Field(Window w, string name)
        {
            FieldInfo f = winType.GetField(name, Any);
            if (f == null) throw new InvalidOperationException("InstallWindow has no " + name);
            return f.GetValue(w);
        }

        /// <summary>The window, shown, with Install pressed and 120 lines of the install written to it, then one more.</summary>
        static Window Installing(double scale, double width, double height)
        {
            Window w;
            try { w = (Window)make.Invoke(new object[] { Look(scale) }); }
            catch (TargetInvocationException e) { ExceptionDispatchInfo.Capture(e.InnerException).Throw(); throw; }
            w.Width = width;
            w.Height = height;
            w.Show();
            Settle(w);
            show.Invoke(w, null);
            if (((TextBox)Field(w, "txtLog")).IsVisible) throw new InvalidOperationException("The log must be optional.");
            winType.GetMethod("ToggleLog", Any).Invoke(w, null);
            Settle(w);
            for (int i = 1; i <= 120; i++)
                line.Invoke(w, new object[] { "Copying Data\\Thornswood-Content.esp, line " + i + " of what the install says, long enough to wrap at a large text size" });
            line.Invoke(w, new object[] { Newest });
            Settle(w);
            return w;
        }

        static void InSight(double scale, double width, double height)
        {
            Window w = Installing(scale, width, height);
            try
            {
                var log = (TextBox)Field(w, "txtLog");
                if (!log.IsEffectivelyVisible) throw new InvalidOperationException("the log is not shown");
                Matrix? to = log.TransformToVisual(w);
                if (to == null) throw new InvalidOperationException("the log is not in the window");
                Rect r = new Rect(log.Bounds.Size).TransformToAABB(to.Value);
                Size room = w.ClientSize;
                if (r.Y < -0.5 || r.Bottom > room.Height + 0.5)
                    throw new InvalidOperationException("the log is at " + Fmt(r) + " in a window " + Fmt(room) + ", so part of it is out of sight");
                if (r.Height < 60 * scale)
                    throw new InvalidOperationException("the log is only " + Num(r.Height) + " high");

                // Its own scroll viewer is at its end, so the newest line is in sight.
                ScrollViewer sv = log.GetVisualDescendants().OfType<ScrollViewer>().FirstOrDefault();
                if (sv == null) throw new InvalidOperationException("the log has no scroll viewer of its own");
                if (sv.Extent.Height <= sv.Viewport.Height)
                    throw new InvalidOperationException("all 121 lines fit in the log at once (" + Num(sv.Extent.Height) + " in " + Num(sv.Viewport.Height) + "), so whether the newest is in sight was not measured");
                if (sv.Offset.Y + sv.Viewport.Height < sv.Extent.Height - 1)
                    throw new InvalidOperationException("the log shows " + Num(sv.Offset.Y) + " to " + Num(sv.Offset.Y + sv.Viewport.Height) + " of " + Num(sv.Extent.Height) + ", so its newest line is below what is in sight");
                if (!(log.Text ?? "").TrimEnd().EndsWith(Newest, StringComparison.Ordinal))
                    throw new InvalidOperationException("the last line written is not the log's last");
            }
            finally { w.Close(); }
        }

        static double LogHeight(double width, double height, out bool scrollsWhole)
        {
            Window w = Installing(1.0, width, height);
            try
            {
                var whole = (ScrollViewer)Field(w, "whole");
                scrollsWhole = whole.Extent.Height > whole.Viewport.Height + 0.5;
                return ((TextBox)Field(w, "txtLog")).Bounds.Height;
            }
            finally { w.Close(); }
        }

        static string Percent(double s)
        {
            return (s * 100).ToString("0", CultureInfo.InvariantCulture) + "%";
        }

        static string Num(double d)
        {
            return d.ToString("0.#", CultureInfo.InvariantCulture);
        }

        static string Fmt(Rect r)
        {
            return "(" + Num(r.X) + ", " + Num(r.Y) + ") " + Num(r.Width) + " by " + Num(r.Height);
        }

        static string Fmt(Size s)
        {
            return Num(s.Width) + " by " + Num(s.Height);
        }
    }
}
