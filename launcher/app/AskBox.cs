using System;
using Avalonia.VisualTree;
using System.Linq;
using System.Collections.Generic;
using System.Threading.Tasks;
using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Threading;

namespace Thornswood
{
    /// <summary>
    /// The launcher's own message box (round seven, R188 and R189, Patrick on
    /// 18 Dec 2026): drawn over the window that asked, in that window's
    /// colours, with buttons that say what they do, and the detail of a long
    /// box behind More.
    ///
    /// Callers await the answer. The background is disabled while the box is
    /// open; the dispatcher continues normally and no nested frame is needed.
    /// The native box is available before a window is attached or when the
    /// window cannot display an overlay.
    /// </summary>
    static class AskBox
    {
        /// <summary>
        /// Which of the window's colours each part of the box takes, by the
        /// names in Themes.cs: the launcher's glass and gold over its picture,
        /// or the install window's vellum.
        /// </summary>
        public sealed class Look
        {
            public string Veil = "Shade", Surface = "GlassHi", Edge = "Hair", Head = "GoldHi", Text = "Ink", Muted = "Muted";
            public string Primary = "Accent", PrimaryInk = "AccentInk", Button = "Card", ButtonInk = "Ink", ButtonEdge = "Line";
            public string Info = "Gold", Warn = "Warn", Bad = "Bad";
            public string Display = "Constantia, Georgia, Times New Roman";
            public double Scale = 1;
            /// <summary>The ring with ?, ! or i beside the heading. The install window's boxes have none.</summary>
            public bool Ring = true;
        }

        static Window host;
        static Panel layer;
        static Control behind;
        static Look look = new Look();
        static TaskCompletionSource<bool> overlayClosed;

        /// <summary>
        /// Boxes go over <paramref name="window"/> from now on, into
        /// <paramref name="boxLayer"/>, a panel over the whole window, with
        /// <paramref name="content"/>, everything else, off while one is up.
        /// </summary>
        public static void Attach(Window window, Panel boxLayer, Control content, Look colours)
        {
            host = window;
            layer = boxLayer;
            behind = content;
            look = colours ?? new Look();
            Ask.Painted = Show;
        }

        /// <summary>Boxes stop going over <paramref name="window"/>; Windows' own shows until another is attached.</summary>
        public static void Detach(Window window)
        {
            if (!ReferenceEquals(host, window)) return;
            host = null;
            layer = null;
            behind = null;
            Ask.Painted = null;
        }

        /// <summary>The words a box shows, split for the box: a heading, the first paragraph and the rest, behind More.</summary>
        internal static void Split(Ask.Box box, out string head, out string body, out string more)
        {
            string text = (box.Text ?? "").Replace("\r\n", "\n").Trim();
            int gap = text.IndexOf("\n\n", StringComparison.Ordinal);
            string first = gap < 0 ? text : text.Substring(0, gap).Trim();
            more = gap < 0 ? "" : text.Substring(gap + 2).Trim();
            string title = (box.Title ?? "").Trim();
            if (title.Length > 0 && !Generic(title))
            {
                head = title;
                body = first;
                return;
            }
            // A box titled only Thornswood says what happened in its first
            // sentence: that is the heading, and the rest is under it.
            int end = SentenceEnd(first);
            if (end > 0 && end <= 110)
            {
                head = first.Substring(0, end).Trim();
                body = first.Substring(end).Trim();
            }
            else
            {
                head = title.Length > 0 ? title : "Thornswood";
                body = first;
            }
        }

        static bool Generic(string title)
        {
            return title == "Thornswood" || title == "Thornswood Dev" || title == InstallPlace.SetupName || title == InstallPlace.LauncherName;
        }

        /// <summary>Where the first sentence ends, the stop included, or -1.</summary>
        static int SentenceEnd(string s)
        {
            for (int i = 0; i < s.Length; i++)
            {
                char c = s[i];
                if (c == '\n') return i;
                if ((c == '.' || c == '?' || c == '!' || c == ':') && (i + 1 == s.Length || s[i + 1] == ' ' || s[i + 1] == '\n'))
                {
                    // Not the stop of a number or a short name such as 1.6.1170 or e.g.
                    if (c == '.' && i > 0 && char.IsDigit(s[i - 1]) && i + 1 < s.Length && char.IsDigit(s[i + 1])) continue;
                    return c == ':' ? i : i + 1;
                }
            }
            return -1;
        }

        static IBrush B(string name)
        {
            object v;
            if (host != null && host.TryFindResource(name, out v) && v is IBrush b) return b;
            return Brushes.Transparent;
        }

        static double S(double size) { return size * (look.Scale > 0 ? look.Scale : 1); }

        static async Task<int> Show(Ask.Box box)
        {
            if (host == null || layer == null) return -1;
            if (!Dispatcher.UIThread.CheckAccess())
                return await Dispatcher.UIThread.InvokeAsync(() => Show(box));
            if (!host.IsVisible) return -1;
            // Information arriving during a confirmation waits for that overlay.
            // A second confirmation is declined unless it carries a pending receipt.
            Window requestedHost = host;
            if (layer.Children.Count > 0 && box.Buttons.Length != 1 && !box.WaitForOverlay) return box.Escape;
            while (layer.Children.Count > 0 && overlayClosed != null)
            {
                await overlayClosed.Task;
                if (!ReferenceEquals(host, requestedHost) || !host.IsVisible) return box.Escape;
            }
            // While the window is minimized during play, an overlay cannot
            // appear without covering the game. Use the native fallback then.
            if (host.WindowState == WindowState.Minimized) return -1;

            string head, body, more;
            Split(box, out head, out body, out more);

            var answer = new TaskCompletionSource<int>(TaskCreationOptions.RunContinuationsAsynchronously);
            var owner = host;
            var boxLayer = layer;
            var content = behind;
            IInputElement hadFocus = host.FocusManager?.GetFocusedElement();

            // The window behind, dimmed with the theme's own darkest colour.
            Color veil = B("Deep") is ISolidColorBrush deep ? deep.Color : Colors.Black;
            var overlay = new Grid { Background = new SolidColorBrush(Color.FromRgb(veil.R, veil.G, veil.B), 0.62) };
            var card = new Border
            {
                Background = B(look.Surface), BorderBrush = B(look.Edge), BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(8), Padding = new Thickness(24, 22, 24, 18),
                MaxWidth = S(480), Margin = new Thickness(20), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
                BoxShadow = new BoxShadows(new BoxShadow { OffsetY = 12, Blur = 40, Color = Color.FromArgb(0x73, 0, 0, 0) }),
            };
            var stack = new StackPanel { Spacing = 12 };
            KeyboardNavigation.SetTabNavigation(stack, KeyboardNavigationMode.Cycle);

            var top = new Grid { ColumnDefinitions = new ColumnDefinitions("Auto,*") };
            string glyph = box.Kind == Ask.Icon.Question ? "?" : box.Kind == Ask.Icon.Warning ? "!" : box.Kind == Ask.Icon.Error ? "\u00d7" : box.Kind == Ask.Icon.Info ? "i" : null;
            if (glyph != null && look.Ring)
            {
                string tone = box.Kind == Ask.Icon.Warning ? look.Warn : box.Kind == Ask.Icon.Error ? look.Bad : look.Info;
                var ring = new Border
                {
                    Width = S(42), Height = S(42), CornerRadius = new CornerRadius(S(21)), BorderThickness = new Thickness(2), BorderBrush = B(tone),
                    Margin = new Thickness(0, 0, 14, 0), VerticalAlignment = VerticalAlignment.Center,
                    Child = new TextBlock { Text = glyph, Foreground = B(tone), FontFamily = new FontFamily(look.Display), FontSize = S(19), FontWeight = FontWeight.SemiBold, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center },
                };
                top.Children.Add(ring);
            }
            var title = new TextBlock { Text = head, Foreground = B(look.Head), FontFamily = new FontFamily(look.Display), FontSize = S(20), TextWrapping = TextWrapping.Wrap, VerticalAlignment = VerticalAlignment.Center };
            Grid.SetColumn(title, 1);
            top.Children.Add(title);
            stack.Children.Add(top);

            if (body.Length > 0)
                stack.Children.Add(new TextBlock { Text = body, Foreground = B(look.Text), FontSize = S(13), LineHeight = S(19.5), TextWrapping = TextWrapping.Wrap });

            if (box.Form != null) stack.Children.Add(box.Form.Fields);

            if (more.Length > 0)
            {
                var detail = new TextBlock { Text = more, Foreground = B(look.Muted), FontSize = S(12.5), LineHeight = S(18.5), TextWrapping = TextWrapping.Wrap, IsVisible = false };
                var moreBtn = new Button
                {
                    Content = "More", Foreground = B(look.Head), Background = Brushes.Transparent, BorderThickness = new Thickness(0),
                    Padding = new Thickness(0, 2), FontSize = S(12.5), HorizontalAlignment = HorizontalAlignment.Left, Cursor = new Cursor(StandardCursorType.Hand),
                };
                AutomationProperties.SetName(moreBtn, "More, the rest of what this says");
                moreBtn.Click += delegate
                {
                    detail.IsVisible = !detail.IsVisible;
                    moreBtn.Content = detail.IsVisible ? "Less" : "More";
                };
                stack.Children.Add(moreBtn);
                var well = new Border { Background = B(look.Veil), CornerRadius = new CornerRadius(5), Padding = new Thickness(12, 10), Child = detail };
                well.Bind(Visual.IsVisibleProperty, detail.GetObservable(Visual.IsVisibleProperty));
                stack.Children.Add(well);
            }

            // Buttons right to left in the order Ask gives them, so the first,
            // the one that does the thing, is on the right, and the last, the
            // one that leaves things as they are, is leftmost.
            var row = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right, Spacing = 8, Margin = new Thickness(0, 4, 0, 0) };
            var made = new List<Button>();
            for (int i = box.Buttons.Length - 1; i >= 0; i--)
            {
                int k = i;
                bool main = i == box.Default;
                var b = new Button
                {
                    Content = box.Buttons[i], FontSize = S(12.5), Padding = new Thickness(15, 7), MinHeight = S(30),
                    Background = B(main ? look.Primary : look.Button), Foreground = B(main ? look.PrimaryInk : look.ButtonInk),
                    BorderBrush = B(main ? look.Primary : look.ButtonEdge), BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(5),
                    FontWeight = main ? FontWeight.SemiBold : FontWeight.Normal, Cursor = new Cursor(StandardCursorType.Hand),
                };
                // Hovered or pressed, the main button keeps its own two
                // colours: Fluent's are the plain button's, which its lettering
                // cannot be read on.
                if (main)
                    foreach (string state in new[] { "PointerOver", "Pressed" })
                    {
                        b.Resources["ButtonBackground" + state] = b.Background;
                        b.Resources["ButtonForeground" + state] = b.Foreground;
                        b.Resources["ButtonBorderBrush" + state] = b.BorderBrush;
                    }
                b.Click += delegate { answer.TrySetResult(k); };
                if (main && box.Form != null)
                {
                    b.IsEnabled = box.Form.Ready;
                    box.Form.Changed += delegate { b.IsEnabled = box.Form.Ready; };
                }
                row.Children.Add(b);
                made.Add(b);
            }
            stack.Children.Add(row);
            card.Child = stack;
            overlay.Children.Add(card);
            AutomationProperties.SetName(card, head);

            overlay.AddHandler(InputElement.KeyDownEvent, (object s, KeyEventArgs e) =>
            {
                if (e.Key == Key.Escape) { answer.TrySetResult(box.Escape); e.Handled = true; }
            }, RoutingStrategies.Tunnel);
            EventHandler<WindowClosingEventArgs> closing = (s, e) => { e.Cancel = true; answer.TrySetResult(box.Escape); };
            owner.Closing += closing;

            bool wasOn = content == null || content.IsEnabled;
            if (content != null) content.IsEnabled = false;
            var finished = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            overlayClosed = finished;
            boxLayer.Children.Add(overlay);
            boxLayer.IsVisible = true;
            // With fields to fill in, the first of them has the keyboard.
            if (box.Form != null)
                Dispatcher.UIThread.Post(() => stack.GetVisualDescendants().OfType<InputElement>().FirstOrDefault(c => c.Focusable && c.IsEffectivelyEnabled && c.IsEffectivelyVisible)?.Focus(NavigationMethod.Tab), DispatcherPriority.Loaded);
            Button first = box.Form != null ? null : made.Count > 0 ? made[made.Count - 1 - Math.Max(0, Math.Min(box.Default, made.Count - 1))] : null;
            // The button Enter presses has focus, as in Windows' own box.
            if (first != null) Dispatcher.UIThread.Post(() => first.Focus(NavigationMethod.Tab), DispatcherPriority.Loaded);
            try { return await answer.Task; }
            finally
            {
                owner.Closing -= closing;
                boxLayer.Children.Remove(overlay);
                boxLayer.IsVisible = boxLayer.Children.Count > 0;
                if (content != null && boxLayer.Children.Count == 0) content.IsEnabled = wasOn;
                if (hadFocus is InputElement back && back.IsEffectivelyVisible && back.IsEffectivelyEnabled) back.Focus();
                if (ReferenceEquals(overlayClosed, finished)) overlayClosed = null;
                finished.TrySetResult(true);
            }
        }
    }

    // The boxes with fields are the launcher's own only, so their half of Ask
    // is here, beside the box that draws them, and Ask.cs names no control.
    static partial class Ask
    {
        public sealed partial class Box
        {
            /// <summary>Fields to fill in under the words, or null.</summary>
            public AskForm Form;
        }

        /// <summary>
        /// A box with fields in it, over the window; true once the button
        /// that does it is pressed, which stays off until the form is ready.
        /// False too when no box can be drawn here: Windows' own has no fields.
        /// </summary>
        public static async Task<bool> FormAsync(string text, string title, AskForm form, string yes, string no, Icon icon = Icon.Question)
        {
            Func<Box, Task<int>> painted = Painted;
            if (painted == null) return false;
            var box = Make(text, title, icon, new string[] { yes, no }, 0, 1);
            box.Form = form;
            return await painted(box) == 0;
        }
    }

    /// <summary>
    /// What a box asks to be filled in (Ask.FormAsync): the fields, and
    /// whether enough of them are, which is what the box's own button waits for.
    /// </summary>
    sealed class AskForm
    {
        public readonly Avalonia.Controls.Control Fields;
        bool ready;
        public event Action Changed;

        public AskForm(Avalonia.Controls.Control fields, bool ready = false) { Fields = fields; this.ready = ready; }

        public bool Ready
        {
            get { return ready; }
            set { if (ready == value) return; ready = value; Changed?.Invoke(); }
        }
    }
}
