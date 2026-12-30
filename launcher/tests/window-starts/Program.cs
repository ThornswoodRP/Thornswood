using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Runtime.ExceptionServices;
using System.Threading;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Shapes;
using Avalonia.Headless;
using Avalonia.Input;
using Avalonia.Media;
using Avalonia.Styling;
using Avalonia.Threading;
using Avalonia.VisualTree;

namespace Thornswood.Tests
{
    /// <summary>
    /// Starts the launcher's window with no screen and draws it, the way it is
    /// drawn at start, then asks for every style and theme the window and the
    /// app hold, so one only a hidden page uses is built too. Prints a PASS or
    /// FAIL line per check and exits 1 on any failure.
    ///
    /// Why (2 Nov 2026): a scroll bar theme with two /template/ steps in one
    /// selector compiled, and every check passed, but Avalonia refused it the
    /// first time a scroll bar was drawn, so the launcher stopped at start
    /// with "ControlTemplate styles cannot contain multiple template
    /// selectors". Avalonia builds a theme only when something first asks for
    /// it, so nothing short of building them finds that.
    /// </summary>
    static class Program
    {
        static int fails;

        static void Check(string what, Action run)
        {
            try { run(); Console.WriteLine("PASS  " + what); }
            catch (Exception e)
            {
                fails++;
                Console.WriteLine("FAIL  " + what);
                Console.WriteLine("      " + e.GetType().FullName + ": " + e.Message);
            }
        }

        [STAThread]
        static int Main()
        {
            string[] argv = Environment.GetCommandLineArgs();

            if (argv.Length > 2 && (argv[1] == "setup-screens" || argv[1] == "launcher-screens"))
            {
                AppBuilder.Configure<App>()
                    .UseSkia()
                    .UseHeadless(new AvaloniaHeadlessPlatformOptions { UseHeadlessDrawing = false })
                    .SetupWithoutStarting();
                return argv[1] == "setup-screens" ? SetupScreens.Run(argv[2]) : LauncherScreens.Run(argv[2]);
            }

            // launcher\tests\test-4409-setup-look.ps1: the install window in a
            // contrast theme and at Windows' text sizes, and nothing else. Its
            // text is shaped by Skia with this machine's fonts, as the launcher
            // draws it: headless drawing's stand-in makes every letter about as
            // wide as the text is high, so whether text fits would be measured
            // on text nobody sees.
            if (argv.Length > 1 && argv[1] == "setup-look")
            {
                AppBuilder.Configure<App>()
                    .UseSkia()
                    .UseHeadless(new AvaloniaHeadlessPlatformOptions { UseHeadlessDrawing = false })
                    .SetupWithoutStarting();
                return SetupLook.Run();
            }
            // launcher\tests\test-6390-setup-focus.ps1: the install window's
            // keyboard focus mark, and nothing else. Drawn with Skia, as the
            // launcher draws it, like setup-look.
            if (argv.Length > 1 && argv[1] == "setup-focus")
            {
                AppBuilder.Configure<App>()
                    .UseSkia()
                    .UseHeadless(new AvaloniaHeadlessPlatformOptions { UseHeadlessDrawing = false })
                    .SetupWithoutStarting();
                return SetupFocus.Run();
            }
            // launcher\tests\test-4754-install-log.ps1: what the install says
            // is in sight while it installs, and nothing else. Its text is
            // shaped by Skia too, for the same reason.
            if (argv.Length > 1 && argv[1] == "setup-log")
            {
                AppBuilder.Configure<App>()
                    .UseSkia()
                    .UseHeadless(new AvaloniaHeadlessPlatformOptions { UseHeadlessDrawing = false })
                    .SetupWithoutStarting();
                return SetupLog.Run();
            }

            bool pictures = argv.Length > 1 && (argv[1] == "news-pictures" || argv[1] == "gallery-pictures");
            var builder = AppBuilder.Configure<App>();
            if (pictures) builder.UseSkia();
            builder.UseHeadless(new AvaloniaHeadlessPlatformOptions { UseHeadlessDrawing = !pictures })
                .SetupWithoutStarting();

            if (pictures)
            {
                if (argv[1] == "gallery-pictures") GalleryPictureChecks.Run(Check);
                else NewsPictureChecks.Run(Check);
                return fails == 0 ? 0 : 1;
            }

            if (argv.Length > 1 && argv[1] == "microphone-picker")
            {
                MicrophoneChecks.Run(Check);
                return fails == 0 ? 0 : 1;
            }

            if (argv.Length > 1 && argv[1] == "display-card")
            {
                DisplayCard.Run(Check);
                return fails == 0 ? 0 : 1;
            }

            // launcher\tests\test-4459-setup-keys.ps1: the install window
            // worked from the keyboard, and nothing else.
            if (argv.Length > 1 && argv[1] == "setup-keys") return SetupKeys.Run();
            if (argv.Length > 1 && argv[1] == "setup-handoff")
            {
                SetupHandoff.Run(Check);
                return fails == 0 ? 0 : 1;
            }
            // launcher\tests\test-4550-play-after-quit.ps1: a key as the game
            // closes does not press Play, and nothing else. The repository is
            // the third argument, for the source the harness also reads.
            if (argv.Length > 2 && argv[1] == "play-after-quit") return PlayAfterQuit.Run(argv[2]);
            // launcher\tests\test-4693-setup-reader.ps1: the install window as
            // a screen reader finds it, and nothing else.
            if (argv.Length > 1 && argv[1] == "setup-reader") return SetupReader.Run();
            // launcher\tests\test-4708-disabled-tooltips.ps1: a greyed
            // control's tooltip shows when hovered, and nothing else.
            if (argv.Length > 1 && argv[1] == "disabled-tips") return DisabledTips.Run();

            MainWindow win = null;
            Check("the window is made from its markup", () => win = new MainWindow());
            if (win == null) return 1;
            Check("the window is shown and laid out, as at start", () =>
            {
                win.Show();
                Dispatcher.UIThread.RunJobs();
                win.UpdateLayout();
                Dispatcher.UIThread.RunJobs();
            });

            var hosts = new List<(string, IResourceHost)> { ("the app", Application.Current), ("the window", win) };
            foreach (var (name, host) in hosts)
            {
                var keys = new List<object>();
                IResourceDictionary own = host is Application a ? a.Resources : ((StyledElement)host).Resources;
                Collect(own, keys);
                foreach (object key in keys)
                {
                    Check(name + "'s resource " + key + " is built", () =>
                    {
                        if (!host.TryFindResource(key, out object value))
                            throw new InvalidOperationException("it is listed but not found");
                        if (value is ControlTheme theme) BuildTheme(theme);
                    });
                }
            }

            // Every page and panel, not only the first one shown: each control
            // in the window is made visible in turn and laid out again.
            Check("every part of the window lays out when shown", () =>
            {
                foreach (Visual v in Descendants(win))
                {
                    if (v is Control c && !c.IsVisible) { c.IsVisible = true; }
                }
                win.UpdateLayout();
                Dispatcher.UIThread.RunJobs();
            });

            PlayBarRuns(win);
            Check("Dev News keeps its version line without posts, and Main stays empty", () => EmptyNews(win));

            win.Close();

            MusicSliderKeys();

            Console.WriteLine(fails == 0 ? "the window starts" : fails + " check(s) failed");
            return fails == 0 ? 0 : 1;
        }

        // #11216. Give the real News page the two answers separately, without
        // starting a launcher session or asking GitHub for either one.
        static void EmptyNews(MainWindow win)
        {
            const BindingFlags any = BindingFlags.Static | BindingFlags.NonPublic | BindingFlags.Public;
            var assembly = typeof(App).Assembly;
            var shell = assembly.GetType("Thornswood.Shell", true);
            var draw = shell.GetMethod("DrawNews", any);
            var answer = shell.GetMethod("MainVersionRead", any);
            var list = win.FindControl<StackPanel>("NewsList");
            var count = win.FindControl<TextBlock>("TxtNewsCount");
            var version = (string)assembly.GetType("Thornswood.Updater", true).GetField("Version", any).GetValue(null);
            string mine = version == "0.0.0" ? "This is the dev build." : "This is the dev build, on " + version + ".";
            string both = mine + " Main is on 1.3.12.";

            void Draw(bool dev, params NewsItem[] items) =>
                draw.Invoke(null, new object[] { items, dev, DateTime.MinValue });
            void Expect(string posts, params string[] lines)
            {
                var shown = list.GetVisualDescendants().OfType<TextBlock>().Where(t => t.IsVisible).Select(t => t.Text).ToArray();
                if (count.Text != posts || !shown.SequenceEqual(lines))
                    throw new InvalidOperationException("News showed " + count.Text + " / " + string.Join(" / ", shown));
            }

            var saved = new[] { "win", "newsList", "newsHead", "mainLive", "mainReading", "mainFailSaid" }
                .Select(name => shell.GetField(name, any)).ToDictionary(field => field, field => field.GetValue(null));
            try
            {
                shell.GetField("win", any).SetValue(null, win);
                shell.GetField("newsList", any).SetValue(null, list);
                // The failure log is checked in test-2434-main-version-live.
                // Treat it as already written so this check writes no log.
                shell.GetField("mainFailSaid", any).SetValue(null, true);
                Draw(true);
                Expect("", mine, "Release notes are unavailable.");
                answer.Invoke(null, new object[] { "1.3.12", null });
                Expect("", both, "Release notes are unavailable.");
                Draw(true);
                Expect("", both, "Release notes are unavailable.");
                answer.Invoke(null, new object[] { null, "offline" });
                Expect("", mine, "Release notes are unavailable.");
                Draw(true, new NewsItem { title = "New artwork" });
                Expect("1 post", mine, "Nothing here that Main lacks.", "New artwork");
                var devPost = new NewsItem { title = "New settings", channel = "dev" };
                Draw(true, devPost);
                Expect("1 post", mine, "1 note marked DEV: on this build, not on Main yet.", "DEV", devPost.title);
                Draw(false);
                Expect("0 posts", "Nothing posted yet.");
                Draw(false, devPost);
                answer.Invoke(null, new object[] { "1.3.12", null });
                Expect("0 posts", "Nothing posted yet.");
            }
            finally
            {
                foreach (var pair in saved) pair.Key.SetValue(null, pair.Value);
            }
        }

        // The Settings music slider from the keyboard, the way a person uses
        // it: Tab from the music tick box, then the arrow keys. Why (#4327):
        // the slider's theme set Focusable to False, so Tab went straight past
        // it, the arrow keys never reached it, and it had no focus ring to
        // show. A window of its own, so nothing above has shown every hidden
        // part of it, the ring included, before this looks.
        static void MusicSliderKeys()
        {
            MainWindow win = null;
            Slider sld = null;
            Check("a second window is made and its Settings page shown", () =>
            {
                win = new MainWindow();
                Control page = win.FindControl<Control>("PageSettings") ?? throw new InvalidOperationException("the window has no PageSettings");
                page.IsVisible = true;
                win.Show();
                Dispatcher.UIThread.RunJobs();
                win.UpdateLayout();
                Dispatcher.UIThread.RunJobs();
                sld = win.FindControl<Slider>("SldMusic") ?? throw new InvalidOperationException("the window has no SldMusic");
            });
            if (sld == null) { win?.Close(); return; }

            Func<Rectangle> ring = () =>
            {
                foreach (Visual v in Descendants(sld))
                    if (v is Rectangle r && r.Name == "ring") return r;
                throw new InvalidOperationException("the slider's template has no ring");
            };
            Action<PhysicalKey> press = key =>
            {
                win.KeyPressQwerty(key, RawInputModifiers.None);
                win.KeyReleaseQwerty(key, RawInputModifiers.None);
                Dispatcher.UIThread.RunJobs();
            };

            Check("the music slider shows no focus ring before it has focus", () =>
            {
                if (ring().IsVisible) throw new InvalidOperationException("the ring is up already");
            });
            Check("Tab from the music tick box lands on the music slider", () =>
            {
                CheckBox chk = win.FindControl<CheckBox>("ChkMusic") ?? throw new InvalidOperationException("the window has no ChkMusic");
                if (!chk.Focus(NavigationMethod.Tab)) throw new InvalidOperationException("the tick box took no focus");
                Dispatcher.UIThread.RunJobs();
                press(PhysicalKey.Tab);
                object now = win.FocusManager?.GetFocusedElement();
                if (!ReferenceEquals(now, sld))
                    throw new InvalidOperationException("focus went to " + (now is Control c ? c.GetType().Name + " " + c.Name : "nothing"));
            });
            Check("the music slider shows the buttons' focus ring when Tab reaches it", () =>
            {
                win.UpdateLayout();
                Dispatcher.UIThread.RunJobs();
                if (!ring().IsVisible) throw new InvalidOperationException("the ring stayed hidden");
            });
            Check("the right arrow turns the music up", () =>
            {
                sld.Value = 50;
                press(PhysicalKey.ArrowRight);
                if (!(sld.Value > 50)) throw new InvalidOperationException("the value is " + sld.Value + ", it was 50");
                if (!ReferenceEquals(win.FocusManager?.GetFocusedElement(), sld)) throw new InvalidOperationException("the key moved focus away instead");
            });
            Check("the left arrow turns the music down", () =>
            {
                sld.Value = 50;
                press(PhysicalKey.ArrowLeft);
                if (!(sld.Value < 50)) throw new InvalidOperationException("the value is " + sld.Value + ", it was 50");
                if (!ReferenceEquals(win.FocusManager?.GetFocusedElement(), sld)) throw new InvalidOperationException("the key moved focus away instead");
            });
            win.Close();
        }

        // The Play button as a progress bar, driven through Shell's own code
        // the way the launcher drives it (ShellProgress.cs), in each of its
        // states. Why (8 Nov 2026): the slide for a total nobody knows yet was
        // run on the TranslateTransform, and Avalonia's transform animator
        // only takes the control the transform is on, so the launcher stopped
        // at start with "Specified cast is not valid" whenever the bar was
        // sliding as the window was first laid out. Showing the window alone
        // never runs that code: Shell paints the bar, not the markup.
        static void PlayBarRuns(MainWindow win)
        {
            Type shell = typeof(App).Assembly.GetType("Thornswood.Shell", true);
            const BindingFlags any = BindingFlags.Static | BindingFlags.NonPublic | BindingFlags.Public;
            Action<string> call = name =>
            {
                try { shell.GetMethod(name, any, null, Type.EmptyTypes, null).Invoke(null, null); }
                catch (TargetInvocationException e) { ExceptionDispatchInfo.Capture(e.InnerException).Throw(); }
            };
            Action<ProgressStep> offer = step =>
            {
                PlayProgress.Sink(step);
                Dispatcher.UIThread.RunJobs();
                call("DrawPlayBar");
                win.UpdateLayout();
                Dispatcher.UIThread.RunJobs();
            };

            bool wired = false;
            Check("Shell takes the window's Play button and wires the bar to it", () =>
            {
                shell.GetField("btnPlay", any).SetValue(null, win.FindControl<Button>("BtnPlay") ?? throw new InvalidOperationException("the window has no BtnPlay"));
                call("WireProgress");
                wired = true;
            });
            if (!wired) return;

            Check("the bar slides while nobody knows the total", () =>
                offer(new ProgressStep { Phase = "Checking files" }));
            Check("the sliding bar is redrawn when the window is resized", () =>
            {
                win.Width = win.Bounds.Width + 120;
                win.UpdateLayout();
                Dispatcher.UIThread.RunJobs();
                call("DrawPlayBar");
            });
            Check("the sliding bar moves along the button", () =>
            {
                var slide = (TranslateTransform)shell.GetField("playFillSlide", any).GetValue(null);
                double most = 0;
                for (int i = 0; i < 12; i++)
                {
                    Thread.Sleep(50);
                    AvaloniaHeadlessPlatform.ForceRenderTimerTick();
                    Dispatcher.UIThread.RunJobs();
                    most = Math.Max(most, slide.X);
                }
                if (most <= 0) throw new InvalidOperationException("it stayed at the left end");
            });
            Check("the bar fills once the total is known", () =>
                offer(new ProgressStep { Phase = "Checking files", FilesDone = 40, FilesTotal = 100 }));
            Check("the bar slides again for a new phase with no total", () =>
                offer(new ProgressStep { Phase = "Updating", BytesDone = 1024 }));
            Check("the bar is taken away", () => call("HidePlayFill"));
        }

        // A theme's own styles and those it is based on, each attached as
        // Avalonia attaches them when a control first uses the theme.
        static void BuildTheme(ControlTheme theme)
        {
            for (ControlTheme t = theme; t != null; t = t.BasedOn)
            {
                foreach (IStyle child in t.Children) { _ = child.Children; }
            }
            Type target = theme.TargetType;
            if (target != null && typeof(Control).IsAssignableFrom(target) && !target.IsAbstract &&
                target.GetConstructor(Type.EmptyTypes) != null)
            {
                var host = new Window { Content = (Control)Activator.CreateInstance(target) };
                ((Control)host.Content).Theme = theme;
                host.Show();
                Dispatcher.UIThread.RunJobs();
                host.UpdateLayout();
                host.Close();
            }
        }

        static void Collect(IResourceDictionary d, List<object> keys)
        {
            foreach (object k in d.Keys) keys.Add(k);
            foreach (IResourceProvider m in d.MergedDictionaries)
                if (m is IResourceDictionary md) Collect(md, keys);
            foreach (var pair in d.ThemeDictionaries)
                if (pair.Value is IResourceDictionary td) Collect(td, keys);
        }

        static IEnumerable<Visual> Descendants(Visual root)
        {
            var stack = new Stack<Visual>();
            stack.Push(root);
            while (stack.Count > 0)
            {
                Visual v = stack.Pop();
                yield return v;
                foreach (Visual child in v.GetVisualChildren()) stack.Push(child);
            }
        }
    }
}
