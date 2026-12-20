using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Reflection;
using System.Runtime.ExceptionServices;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Presenters;
using Avalonia.Controls.Primitives;
using Avalonia.Input;
using Avalonia.Media;
using Avalonia.Threading;
using Avalonia.VisualTree;

namespace Thornswood.Tests
{
    /// <summary>
    /// The install window's keyboard focus mark (#6390), for
    /// launcher\tests\test-6390-setup-focus.ps1. Forge named no colour for
    /// the mark Fluent draws round the control with focus, so Fluent drew it
    /// in its own colours, about 1.1 to 1 against the window's ground, cards
    /// and panels: focus could not be seen on the tick boxes, the links or
    /// Not now.
    ///
    /// The real window, out of the launcher's own Thornswood.dll, on
    /// Avalonia's headless platform, in Forge and in a planted contrast
    /// theme. Each control the keyboard can reach is given focus as Tab gives
    /// it, and the mark drawn round it is measured against what it sits on.
    /// One PASS or FAIL line a check.
    /// </summary>
    static class SetupFocus
    {
        static int fails;
        static Type winType, lookType;
        static ConstructorInfo make;
        const BindingFlags Any = BindingFlags.Instance | BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic;

        // WCAG 2.2's least contrast for what shows a control's state (1.4.11).
        const double Least = 3.0;

        static readonly Dictionary<string, string> Planted = new Dictionary<string, string>
        {
            { "Window", "#102030" }, { "WindowText", "#F0E040" }, { "Highlight", "#30F0A0" }, { "HighlightText", "#200010" },
            { "ButtonFace", "#182838" }, { "ButtonText", "#F8E848" }, { "GrayText", "#A0A0F0" }, { "HotLight", "#F080F0" },
        };

        static void Check(string what, Action run)
        {
            try { run(); Console.WriteLine("PASS  " + what); }
            catch (Exception e)
            {
                if (e is TargetInvocationException t && t.InnerException != null) e = t.InnerException;
                fails++;
                string why = (e.GetType().FullName + ": " + e.Message).Replace("\r", " ").Replace("\n", " ");
                if (why.Length > 2000) why = why.Substring(0, 2000) + "...";
                Console.WriteLine("FAIL  " + what + " | " + why);
            }
        }

        public static int Run()
        {
            Assembly launcher = typeof(App).Assembly;
            winType = launcher.GetType("Thornswood.InstallWindow", false);
            lookType = launcher.GetType("Thornswood.SystemLook", false);
            Check("the launcher has its install window, and it takes a SystemLook", () =>
            {
                if (winType == null || lookType == null) throw new InvalidOperationException("there is no InstallWindow or no SystemLook");
                make = winType.GetConstructor(Any, null, new Type[] { lookType }, null);
                if (make == null) throw new InvalidOperationException("InstallWindow takes no SystemLook");
            });
            if (make == null) return Done();

            Check("the contrast measure reads black on white as 21 to 1 and a colour on itself as 1 to 1", () =>
            {
                double a = Contrast(Colors.Black, Colors.White), b = Contrast(Color.Parse("#3A3126"), Color.Parse("#3A3126"));
                if (Math.Abs(a - 21) > 0.01 || Math.Abs(b - 1) > 1e-9) throw new InvalidOperationException("read " + a + " and " + b);
            });

            foreach (bool contrast in new[] { false, true })
            {
                string look = contrast ? "in a contrast theme" : "in Forge";
                Window w = null;
                Check(look + ", the window is made and shown", () => w = Open(contrast));
                if (w == null) continue;
                try
                {
                    Check(look + ", as it opens, every control Tab reaches has a focus mark of 3 to 1 or more against what it sits on", () => Marks(w, 3, "btnPick", "btnClose"));
                    Check(look + ", with every box ticked so Install is on, the same", () =>
                    {
                        winType.GetField("skyrimPath", Any).SetValue(w, "skyrim-fixture");
                        winType.GetMethod("ShowReady", Any).Invoke(w, null);
                        ((CheckBox)Field(w, "chkAge")).IsChecked = true;
                        foreach (CheckBox c in (CheckBox[])Field(w, "agree")) c.IsChecked = true;
                        Settle(w);
                        if (!((Button)Field(w, "btnGo")).IsEnabled) throw new InvalidOperationException("Install stayed off with every box ticked");
                        Marks(w, 6, "btnGo");
                    });
                    Check(look + ", while it installs, the same, the log included", () =>
                    {
                        MethodInfo show = winType.GetMethod("ShowInstalling", Any, null, Type.EmptyTypes, null);
                        if (show == null) throw new InvalidOperationException("InstallWindow has no ShowInstalling");
                        show.Invoke(w, null);
                        winType.GetMethod("ToggleLog", Any).Invoke(w, null);
                        Settle(w);
                        Marks(w, 1, "txtLog");
                    });
                }
                finally { w.Close(); }
            }
            return Done();
        }

        static int Done()
        {
            Console.WriteLine(fails == 0 ? "every focus mark in the setup window can be seen" : fails + " check(s) failed");
            return fails == 0 ? 0 : 1;
        }

        static Window Open(bool contrast)
        {
            object look = Activator.CreateInstance(lookType, true);
            lookType.GetField("HighContrast").SetValue(look, contrast);
            lookType.GetField("TextScale").SetValue(look, 1.0);
            var colours = (Dictionary<string, string>)lookType.GetField("Colours").GetValue(look);
            foreach (var kv in Planted) colours[kv.Key] = kv.Value;
            Window w;
            try { w = (Window)make.Invoke(new object[] { look }); }
            catch (TargetInvocationException e) { ExceptionDispatchInfo.Capture(e.InnerException).Throw(); throw; }
            w.Width = 700;
            w.Height = 800;
            w.Show();
            Settle(w);
            return w;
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

        /// <summary>
        /// Every control Tab reaches, given focus as Tab gives it: the mark
        /// drawn round it reaches 3 to 1 against what it sits on. At least
        /// this many controls are reached, and each of these named ones.
        /// </summary>
        static void Marks(Window w, int atLeast, params string[] named)
        {
            var reached = Reached(w);
            if (reached.Count < atLeast) throw new InvalidOperationException("Tab reaches only " + reached.Count + " controls");
            foreach (string n in named)
                if (!reached.Contains((Control)Field(w, n))) throw new InvalidOperationException("Tab does not reach " + n);
            object found;
            if (!w.TryFindResource("SystemAccentColor", out found) || !(found is Color accent))
                throw new InvalidOperationException("Fluent gave no SystemAccentColor to tell Windows' accent by");
            var low = new List<string>();
            foreach (Control c in reached)
            {
                c.Focus(NavigationMethod.Tab);
                Settle(w);
                if (!c.IsFocused) { low.Add(Name(c) + " takes no focus"); continue; }
                foreach (Color under in Under(c, w))
                {
                    double best;
                    string what = Mark(c, under, accent, out best);
                    if (best < Least) low.Add(Name(c) + " " + what + " on " + Hex(under) + " is " + Ratio(best));
                }
            }
            if (low.Count > 0) throw new InvalidOperationException(low.Count + " of " + reached.Count + ": " + string.Join("; ", low));
        }

        /// <summary>The controls Tab stops on, in the window as it stands.</summary>
        static List<Control> Reached(Window w)
        {
            var list = new List<Control>();
            foreach (Visual v in Descendants(w))
            {
                if (!(v is Control c) || v is Window) continue;
                if (!c.Focusable || !c.IsTabStop || !c.IsEffectivelyVisible || !c.IsEffectivelyEnabled) continue;
                if (c is ScrollViewer || c is ScrollContentPresenter) continue;
                list.Add(c);
            }
            return list;
        }

        /// <summary>
        /// What the mark round a control is and its contrast against the
        /// ground under it: its best line two pixels wide or more, as drawn.
        /// The mark is the focus adorner put round the control, or, for a
        /// control that has none (the log, a text box), its own border as it
        /// is drawn with focus. A line in Windows' accent colour does not
        /// count: the person picks that colour, and it can be as dark as the
        /// ground, so the headless default passing says nothing.
        /// </summary>
        static string Mark(Control c, Color under, Color accent, out double best)
        {
            best = 0;
            string what = "has no focus mark";
            var lines = new List<(string, Border)>();
            AdornerLayer layer = AdornerLayer.GetAdornerLayer(c);
            if (layer != null)
                foreach (Visual a in layer.Children)
                    if (AdornerLayer.GetAdornedElement(a) == c && a.IsEffectivelyVisible)
                        foreach (Visual v in Descendants(a))
                            if (v is Border b) lines.Add(("focus mark", b));
            if (lines.Count == 0)
                foreach (Visual v in Descendants(c))
                    if (v is Border b && v.IsEffectivelyVisible) lines.Add(("own border with focus", b));
            foreach (var (kind, b) in lines)
            {
                Color line;
                if (b.BorderBrush == null || Thin(b.BorderThickness) < 2 || !Solid(b.BorderBrush, out line)) continue;
                if (line.R == accent.R && line.G == accent.G && line.B == accent.B)
                {
                    if (best == 0) what = kind + " " + Hex(line) + ", Windows' accent colour,";
                    continue;
                }
                double r = Contrast(Over(line, under), under);
                if (r > best) { best = r; what = kind + " " + Hex(line); }
            }
            return what;
        }

        /// <summary>The ground a control sits on: the first solid ground of what holds it, over the window's.</summary>
        static IEnumerable<Color> Under(Control c, Window w)
        {
            Color ground;
            if (!Solid(w.Background, out ground)) ground = Colors.Black;
            ground = Over(ground, Colors.Black);
            for (Visual p = c.GetVisualParent(); p != null && p != w; p = p.GetVisualParent())
            {
                IBrush bg = p is Border b ? b.Background : p is Panel pa ? pa.Background : p is ContentPresenter cp ? cp.Background : p is TemplatedControl tc ? tc.Background : null;
                Color col;
                if (bg != null && Solid(bg, out col) && col.A > 0) return new[] { Over(col, ground) };
                // A focus outline must be readable across all the colours of
                // the setup page's opaque gradient, even where it is darkest.
                if (bg is IGradientBrush gradient && gradient.GradientStops.Count > 0)
                    return gradient.GradientStops.Select(stop => Over(stop.Color, ground)).ToArray();
            }
            return new[] { ground };
        }

        static bool Solid(IBrush b, out Color c)
        {
            c = default(Color);
            if (!(b is ISolidColorBrush s) || b.Opacity == 0) return false;
            c = Color.FromArgb((byte)Math.Round(s.Color.A * b.Opacity), s.Color.R, s.Color.G, s.Color.B);
            return true;
        }

        static double Thin(Thickness t)
        {
            return Math.Min(Math.Min(t.Left, t.Right), Math.Min(t.Top, t.Bottom));
        }

        static Color Over(Color top, Color under)
        {
            double a = top.A / 255.0;
            return Color.FromRgb(
                (byte)Math.Round(top.R * a + under.R * (1 - a)),
                (byte)Math.Round(top.G * a + under.G * (1 - a)),
                (byte)Math.Round(top.B * a + under.B * (1 - a)));
        }

        static double Contrast(Color a, Color b)
        {
            double la = Luminance(a), lb = Luminance(b);
            return (Math.Max(la, lb) + 0.05) / (Math.Min(la, lb) + 0.05);
        }

        static double Luminance(Color c)
        {
            return 0.2126 * Linear(c.R) + 0.7152 * Linear(c.G) + 0.0722 * Linear(c.B);
        }

        static double Linear(byte v)
        {
            double s = v / 255.0;
            return s <= 0.04045 ? s / 12.92 : Math.Pow((s + 0.055) / 1.055, 2.4);
        }

        static string Ratio(double r)
        {
            return (Math.Floor(r * 100) / 100).ToString("0.00", CultureInfo.InvariantCulture) + " to 1";
        }

        static string Hex(Color c)
        {
            return "#" + c.A.ToString("X2", CultureInfo.InvariantCulture) + c.R.ToString("X2", CultureInfo.InvariantCulture)
                       + c.G.ToString("X2", CultureInfo.InvariantCulture) + c.B.ToString("X2", CultureInfo.InvariantCulture);
        }

        static string Name(Visual v)
        {
            string s = v.GetType().Name;
            if (v is StyledElement e && !string.IsNullOrEmpty(e.Name)) s += "#" + e.Name;
            if (v is ContentControl cc && cc.Content is string text)
                s += " \"" + (text.Length > 24 ? text.Substring(0, 24) + "..." : text) + "\"";
            return s;
        }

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
