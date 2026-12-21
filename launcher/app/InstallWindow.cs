using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Avalonia;
using Avalonia.Automation;
using Avalonia.Automation.Peers;
using Avalonia.Automation.Provider;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Input.Platform;
using Avalonia.Interactivity;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Avalonia.Platform.Storage;
using Avalonia.Styling;
using Avalonia.Threading;

namespace Thornswood
{
    /// <summary>
    /// The install, in the launcher's first start (issue #4824).
    ///
    /// WHERE THE INSTALL RUNS, and why here. Velopack's Setup.exe installs the
    /// launcher and Thornswood's own game files and then starts the launcher.
    /// Until then Thornswood-Setup.exe (installer\setup\Bootstrap.cs) asked
    /// the questions and ran installer\Setup-Thornswood.ps1 hidden in its
    /// window. The questions and the steps now live in the launcher itself,
    /// shown before anything else on a start that finds no install recorded
    /// (InstallPlace.Recorded): one program, one install path, and nothing for
    /// Velopack's Setup.exe to run but the launcher it just put down. A second
    /// small program would have been one more exe to sign, update and keep in
    /// step with the launcher's own Steam, own folder and agreement code,
    /// which this uses directly.
    ///
    /// Shell's start calls it: when InstallPlace.Recorded() is null (and no
    /// -root was given), it shows this window as the main window and awaits
    /// Done. Null means the person closed it, or the install stopped and they
    /// closed it after reading why: the launcher then exits. A folder means
    /// it installed there: Shell runs Paths.Init on it, shows its own main
    /// window, and then closes this one. This window never closes itself
    /// after a finished install, so the app is never without a window.
    ///
    /// What the window asks is Thornswood-Setup.exe's, with its words: the
    /// drive, starting on Skyrim's (issue #473); Thornswood's own Skyrim
    /// folder (#906); and the four boxes that lock Install (#1009). Its
    /// colours are the launcher's Forge (#2851), so it holds no colour of its
    /// own. The steps are InstallSteps, on a thread of their own, every line
    /// of them in the window and in Profile\setup-log.txt, with the bar on the
    /// bytes copied.
    /// </summary>
    sealed class InstallWindow : Window
    {
        const string Title_ = InstallPlace.SetupName;

        readonly TaskCompletionSource<string> done = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);

        /// <summary>The install folder once it is installed; null when closed without one.</summary>
        public Task<string> Done { get { return done.Task; } }

        TextBlock intro, txtBody, txtRoot, txtEarlier, txtRoom, txtSkyrim, txtOwn, txtStat, stepTitle, readySummary;
        TextBlock[] stepNames;
        Border[] seals;
        WrapPanel driveRow;
        Border rootBox, ownBox;
        StackPanel readyPanel, followUp, stepPath;
        Grid book, boxLayer;
        Border spine;
        TextBox txtLog;
        ProgressBar bar;
        Button btnGo, btnClose, btnPick, btnVortexPick, btnVortexForget, btnLog, btnCopyLog, btnSendLog;
        TextBox supportNote;
        enum Stage { Choices, Ready, Installing, Installed }
        Stage stage;
        CheckBox chkOwn, chkAge;
        CheckBox[] agree;
        readonly List<DriveButton> driveButtons = new List<DriveButton>();

        string installRoot;
        // What an earlier install of installRoot left in Profile\Payload, read
        // when the folder is set (#4757).
        long leftover;
        // The install already on this PC, or null (#4751, InstallPlace.Earlier).
        readonly string earlier;
        string vortexGame = "";
        readonly string steamRoot, skyrimPath, skyrimDrive;

        // What Windows asks of the window's look (#4409), and the frame the
        // window's own scroll viewer holds.
        readonly SystemLook look;
        IBrush waxHighlight;
        ScrollViewer whole;
        Border frame;

        // The middle, between the head and the foot: the text and the cards
        // in row 0, what the install says in row 1, the bar and the status
        // line in row 2. ShowInstalling hands row 1 the room once Install is
        // pressed (#4754).
        Grid middle;

        // The most the middle asks for, at 100%, when the window measures how
        // tall it wants to be: a few lines of the text. Below that the window
        // scrolls as a whole rather than squeezing the middle further.
        const double MiddleAtLeast = 120;

        // The same for what the install says, once it shows: eight lines or
        // so. Below that the window scrolls as a whole, and the log, which
        // has focus, is scrolled into sight (ShowFocused).
        const double LogAtLeast = 140;

        // Once the steps are moving files, stopping half way leaves half of
        // them moved. Nothing in them waits for ever: their one question,
        // Skyrim still running, comes to this window, so they end by
        // themselves.
        bool installing;
        bool finished;
        string installedRoot;
        // After a finished install, Close hands the folder to the launcher and
        // the window stays up, saying what the launcher is doing, until Shell
        // has its own window on screen and lets this one go (#7152).
        bool handedOver, letGo;
        StreamWriter logFile;
        readonly object logLock = new object();

        public InstallWindow() : this(SystemLook.Read()) { }

        /// <summary>
        /// The window as Windows asks for it to look (#4409): in the person's
        /// contrast theme when one is on, and with every text size at its
        /// size here times their Windows text size. A test hands in a planted
        /// look; the launcher reads this PC's.
        /// </summary>
        public InstallWindow(SystemLook look) : this(look, null, null, null) { }

        readonly InstallChoice fixture;
        readonly string recordFile;
        readonly Func<string, long> availableSpace;

        // Explicit scratch inputs for the headless driver, not a startup mode.
        internal InstallWindow(SystemLook look, InstallChoice fixture, string recordFile, Func<string, long> availableSpace)
        {
            if (fixture != null)
            {
                ArgumentException.ThrowIfNullOrEmpty(recordFile);
                ArgumentNullException.ThrowIfNull(availableSpace);
            }
            this.fixture = fixture;
            this.recordFile = recordFile;
            this.availableSpace = availableSpace;
            if (look == null) throw new ArgumentNullException(nameof(look));
            this.look = look;
            Title = Title_;
            Width = 940;
            Height = 720;
            MinWidth = 560;
            MinHeight = 520;
            CanResize = true;
            WindowStartupLocation = WindowStartupLocation.CenterScreen;
            FontFamily = new FontFamily("Segoe UI");
            FontSize = S(14);

            // Every colour is the launcher's, by its name in Themes.cs (Ink,
            // Faint, Bad and the rest), never a literal: the window is drawn
            // in Forge from there (#2851), so the first window a new tester
            // sees reaches the launcher's 4.5 to 1 text and cannot fall
            // behind it. With a Windows contrast theme on, the same names are
            // the person's own colours instead (Themes.Contrast, #4409), and
            // the parts Fluent draws follow the theme's light or dark.
            if (look.HighContrast)
            {
                Theme contrast = Themes.Contrast(look.Colours);
                Themes.Apply(this, contrast);
                RequestedThemeVariant = contrast.Light ? ThemeVariant.Light : ThemeVariant.Dark;
            }
            else
            {
                Themes.Apply(this, "Forge");
                // The log is the one control Fluent marks with focus by its
                // own border, not the white ring round the rest, and Forge
                // names no colour for it, so Fluent drew it in Windows' accent
                // colour: whatever the person picked, as dark as the ground if
                // they picked dark (#6390). Ink is the launcher's focus colour
                // (#4725). The contrast theme names its own (Themes.Contrast).
                ApplyBookColours();
                RequestedThemeVariant = ThemeVariant.Light;
            }

            steamRoot = fixture == null ? Steam.Path_() : fixture.SteamRoot;
            // The drive Thornswood goes on is the one Vortex deploys into,
            // since its own folder is hard links to Vortex's files. It used
            // to be the first Steam copy of Skyrim found, and on 29 November
            // a tester whose Skyrim and Vortex are on D: had Thornswood in
            // C:\Thornswood, where its folder could not follow Vortex
            // (InstallPlace.SkyrimForInstall).
            if (fixture == null)
            {
                skyrimPath = InstallPlace.SkyrimForInstall(Steam.SkyrimPath(), OwnGame.VortexFolderAtInstall(), Steam.IsSkyrimCopy, out skyrimDrive);
                installRoot = InstallPlace.StartRoot(skyrimDrive);
                // Start on the earlier install when there is one (#4751).
                earlier = Earlier();
                if (earlier != null) installRoot = earlier;
            }
            else
            {
                skyrimPath = fixture.SteamGame;
                skyrimDrive = InstallPlace.DriveOf(skyrimPath);
                installRoot = fixture.Root;
            }

            Content = Build();
            Background = B("Bg");
            // What Avalonia draws under the window when it cannot see through
            // it: the same ground, so no other colour is ever behind it (#4409).
            TransparencyBackgroundFallback = Background;

            if (fixture == null) BuildDrives();
            SetRoot(installRoot);
            SayOwnGame();
            ShowChoices();

            Bitmap art = Emblem();
            if (art != null) Icon = new WindowIcon(art);

            Opened += delegate
            {
                // Message boxes sit over this window and block it.
                Avalonia.Platform.IPlatformHandle h = TryGetPlatformHandle();
                if (h != null) Ask.Owner = h.Handle;
                KeepOnScreen();
                UpdateBookLayout();
                // Focus on the first control, so the keyboard and a screen
                // reader start somewhere and not on nothing (#4459).
                btnPick.Focus(NavigationMethod.Tab);
            };
            SizeChanged += delegate { UpdateBookLayout(); };
            Opened += delegate
            {
                AskBox.Attach(this, boxLayer, whole, new AskBox.Look
                {
                    Surface = "Vellum", Edge = "VellumMuted", Head = "VellumInk", Text = "VellumInk", Muted = "VellumMuted",
                    Primary = "Seal", PrimaryInk = "SealInk", Button = "Card", ButtonInk = "Ink", ButtonEdge = "Line",
                    Info = "Seal", Scale = look.TextScale
                });
            };
            Closing += OnClosing;
            Closed += delegate
            {
                Ask.Owner = IntPtr.Zero;
                AskBox.Detach(this);
                done.TrySetResult(installedRoot);
            };
            // What takes focus is scrolled into sight (#4409).
            GotFocus += (s, e) => { if (e.Source is Control c) ShowFocused(c); };
            // Enter and Esc, before the control with focus sees them (#4459).
            AddHandler(KeyDownEvent, OnKeys, RoutingStrategies.Tunnel);
        }

        void ApplyBookColours()
        {
            // The setup starts in Forge. Its page is light and the spine uses
            // the same theme's leather and gilt. Keep the stock controls legible
            // against the page, including their keyboard focus and pressed states.
            waxHighlight = B("Bad");
            foreach (var pair in new (string, string)[] {
                ("Panel", "Vellum"), ("Card", "Vellum"), ("CardHover", "VellumDeep"), ("Deep", "VellumDeep"),
                ("Ink", "VellumInk"), ("Muted", "VellumMuted"), ("Faint", "VellumMuted"),
                ("Line", "VellumMuted"), ("Accent", "Seal"), ("AccentInk", "SealInk"),
                ("Warn", "VellumMuted"), ("Bad", "Seal"), ("Ok", "VellumInk"),
                ("TextControlBorderBrushFocused", "VellumInk"), ("SystemControlFocusVisualPrimaryBrush", "VellumInk"),
                ("SystemControlFocusVisualSecondaryBrush", "Vellum") })
                Resources[pair.Item1] = B(pair.Item2);
            foreach (string state in new[] { "", "PointerOver", "Pressed", "Disabled" })
                foreach (string tick in new[] { "Checked", "Indeterminate", "Unchecked" })
                {
                    bool on = tick != "Unchecked";
                    bool disabled = state == "Disabled";
                    string key = tick + state;
                    Resources["CheckBoxCheckBackgroundStroke" + key] = B(disabled ? "VellumMuted" : on ? "Seal" : "VellumInk");
                    Resources["CheckBoxCheckBackgroundFill" + key] = B(disabled ? "VellumDeep" : on ? "Seal" : "Vellum");
                    Resources["CheckBoxCheckGlyphForeground" + key] = B(disabled ? "VellumInk" : on ? "SealInk" : "Vellum");
                }
        }

        IBrush B(string name)
        {
            object v;
            if (this.TryFindResource(name, out v) && v is IBrush b) return b;
            throw new InvalidOperationException("Themes.Apply left no colour named " + name + ".");
        }

        IBrush LeatherSurface()
        {
            if (look.HighContrast) return B("Leather");
            return new LinearGradientBrush
            {
                StartPoint = new RelativePoint(0, 0, RelativeUnit.Relative),
                EndPoint = new RelativePoint(0.8, 1, RelativeUnit.Relative),
                GradientStops = new GradientStops
                {
                    new GradientStop(((ISolidColorBrush)B("LeatherHi")).Color, 0),
                    new GradientStop(((ISolidColorBrush)B("Leather")).Color, 0.38),
                    new GradientStop(((ISolidColorBrush)B("Bg")).Color, 1)
                }
            };
        }

        IBrush VellumSurface()
        {
            if (look.HighContrast) return B("Vellum");
            return new RadialGradientBrush
            {
                Center = new RelativePoint(0.5, 0.4, RelativeUnit.Relative),
                GradientOrigin = new RelativePoint(0.5, 0.4, RelativeUnit.Relative),
                GradientStops = new GradientStops
                {
                    new GradientStop(((ISolidColorBrush)B("Vellum")).Color, 0.55),
                    new GradientStop(((ISolidColorBrush)B("VellumDeep")).Color, 1)
                }
            };
        }

        IBrush WaxSurface()
        {
            if (look.HighContrast) return B("Seal");
            return new RadialGradientBrush
            {
                Center = new RelativePoint(0.5, 0.5, RelativeUnit.Relative),
                GradientOrigin = new RelativePoint(0.34, 0.28, RelativeUnit.Relative),
                GradientStops = new GradientStops
                {
                    new GradientStop(((ISolidColorBrush)waxHighlight).Color, 0),
                    new GradientStop(((ISolidColorBrush)B("Seal")).Color, 0.65),
                    new GradientStop(((ISolidColorBrush)B("Leather")).Color, 1)
                }
            };
        }

        /// <summary>A text size at 100%, at the person's Windows text size.</summary>
        double S(double size)
        {
            return size * look.TextScale;
        }

        /// <summary>
        /// Whatever takes focus, as the window opens or from the keyboard, is
        /// scrolled into sight: in the middle's own scroll viewer, then in the
        /// window's. Each scroll viewer only brings its own content into view,
        /// so a control in the middle of a window that scrolls as a whole
        /// needs both (#4409, #4459).
        /// </summary>
        void ShowFocused(Control c)
        {
            if (!c.IsEffectivelyVisible) return;
            UpdateLayout();
            c.BringIntoView();
            UpdateLayout();
            Matrix? to = c.TransformToVisual(frame);
            if (to.HasValue) frame.BringIntoView(new Rect(c.Bounds.Size).TransformToAABB(to.Value));
        }

        /// <summary>
        /// Inside the window's scroll viewer the frame is measured with no
        /// height limit, so the middle's own scroll viewer would ask for all
        /// of its text and the window would always scroll as a whole. This
        /// asks for no more than Most: the window fills its height as it
        /// always has and only the middle scrolls, until the head, the foot
        /// and Most no longer fit, and then the window scrolls (#4409).
        ///
        /// A scroll viewer has to be measured with the height it is then
        /// given, or it works out its scrolling for a height it never has and
        /// its text runs out of it unscrollable. That height is only known
        /// once this is arranged, so the child is measured again with it
        /// there, just before it is arranged in it, and measured with it, or
        /// with Most when that is more, from then on. What this asks for does not depend on it, so the window
        /// around it does not move.
        /// </summary>
        sealed class AtMost : Decorator
        {
            public double Most;
            double given = double.NaN;

            protected override Size MeasureOverride(Size availableSize)
            {
                // Never less than Most. Wherever the window scrolls as a whole
                // each row is arranged at what it asked for, so the height it
                // was given is only what the child wanted last time: measured
                // with that, a child that grows is held where it was. The
                // install log, empty when Install is pressed, was one line
                // high, given that, and kept it whatever it then wrote (#4754).
                // A row is never arranged below what it asked for, so a given
                // under Most means the child wanted less, and measuring it
                // with Most asks for the same until it grows.
                double h = Math.Min(availableSize.Height, double.IsNaN(given) ? Most : Math.Max(given, Most));
                Size s = base.MeasureOverride(new Size(availableSize.Width, h));
                return new Size(s.Width, Math.Min(s.Height, Most));
            }

            protected override Size ArrangeOverride(Size finalSize)
            {
                given = finalSize.Height;
                Child?.Measure(finalSize);
                return base.ArrangeOverride(finalSize);
            }
        }

        // ---------------------------------------------------------------- layout

        Control Build()
        {
            var outer = new Grid { RowDefinitions = new RowDefinitions("Auto,*,Auto") };

            var head = new Border();
            var names = new StackPanel { Margin = new Thickness(32, 26, 32, 0), Spacing = 4 };
            stepTitle = new TextBlock { Foreground = B("Ink"), FontSize = S(32), FontFamily = new FontFamily("Constantia, Georgia"), TextWrapping = TextWrapping.Wrap };
            names.Children.Add(stepTitle);
            var ornament = new Grid { ColumnDefinitions = new ColumnDefinitions("*,Auto,*"), Width = 180, HorizontalAlignment = HorizontalAlignment.Left, Margin = new Thickness(0, 8, 0, 0) };
            var leftRule = new Border { Height = 1, Background = B("VellumMuted"), VerticalAlignment = VerticalAlignment.Center };
            var diamond = new Border { Width = 7, Height = 7, Margin = new Thickness(8, 0), Background = B("Seal"), RenderTransform = new RotateTransform(45) };
            var rightRule = new Border { Height = 1, Background = B("VellumMuted"), VerticalAlignment = VerticalAlignment.Center };
            Grid.SetColumn(diamond, 1); Grid.SetColumn(rightRule, 2);
            ornament.Children.Add(leftRule); ornament.Children.Add(diamond); ornament.Children.Add(rightRule);
            names.Children.Add(ornament);
            head.Child = names;
            Grid.SetRow(head, 0);
            outer.Children.Add(head);

            middle = new Grid { Margin = new Thickness(32, 16, 32, 0), RowDefinitions = new RowDefinitions("*,Auto,Auto") };
            // The text and the cards scroll. On a short screen, or once the
            // drive warning wraps to three lines, the boxes ran off the bottom
            // of a window that could not be scrolled.
            var scroll = new ScrollViewer { VerticalScrollBarVisibility = Avalonia.Controls.Primitives.ScrollBarVisibility.Auto, HorizontalScrollBarVisibility = Avalonia.Controls.Primitives.ScrollBarVisibility.Disabled, Padding = new Thickness(0, 0, 6, 0) };
            var body = new StackPanel { Spacing = 8 };

            txtBody = new TextBlock
            {
                Foreground = B("Muted"), FontSize = S(13), LineHeight = S(21), TextWrapping = TextWrapping.Wrap,
                IsVisible = false,
            };
            body.Children.Add(txtBody);
            intro = new TextBlock { Text = "Thornswood will install its content on your PC.", Foreground = B("Muted"), FontSize = S(12), TextWrapping = TextWrapping.Wrap };
            body.Children.Add(intro);

            // Install to: the folder, Another folder, the drive buttons, and
            // the lines on Skyrim's drive and the room.
            var rootStack = new StackPanel();
            var rootHead = new Grid { ColumnDefinitions = new ColumnDefinitions("*,Auto") };
            var rootNames = new StackPanel();
            rootNames.Children.Add(Caption("Install to"));
            // The folder wraps rather than trailing off in dots, so at a large
            // Windows text size the whole of it is still there to read (#4409).
            txtRoot = new TextBlock { Foreground = B("Ink"), FontSize = S(14), FontFamily = new FontFamily("Cascadia Mono, Consolas"), TextWrapping = TextWrapping.Wrap };
            rootNames.Children.Add(txtRoot);
            txtEarlier = Small(new Thickness(0, 6, 0, 0));
            txtEarlier.IsVisible = false;
            rootNames.Children.Add(txtEarlier);
            rootHead.Children.Add(rootNames);
            btnPick = SmallButton("Another folder");
            btnPick.VerticalAlignment = VerticalAlignment.Bottom;
            btnPick.Click += async delegate { await PickFolder(); };
            Grid.SetColumn(btnPick, 1);
            rootHead.Children.Add(btnPick);
            rootStack.Children.Add(rootHead);
            driveRow = new WrapPanel { Margin = new Thickness(0, 13, 0, 0) };
            rootStack.Children.Add(driveRow);
            txtSkyrim = Small(new Thickness(0, 11, 0, 0));
            rootStack.Children.Add(Caption("Skyrim"));
            rootStack.Children.Add(new TextBlock { Text = skyrimPath.Length == 0 ? "Steam copy not found" : skyrimPath, Foreground = B("Ink"), FontSize = S(12), TextWrapping = TextWrapping.Wrap });
            Checks.AddressLibraryFile(skyrimPath, out string build);
            if (build.Length > 0)
                rootStack.Children.Add(new TextBlock { Text = "Build " + build + (build == "1.6.1170" ? "" : " · Downgrade later"), Foreground = B("Accent"), FontSize = S(12), TextWrapping = TextWrapping.Wrap });
            rootStack.Children.Add(txtSkyrim);
            txtRoom = Small(new Thickness(0, 8, 0, 0));
            rootStack.Children.Add(txtRoom);
            rootBox = Card(rootStack, new Thickness(0));
            body.Children.Add(rootBox);

            // Thornswood's own Skyrim folder, offered here as well as in the
            // launcher's Settings, Maintenance (issue #906), in that panel's
            // own words, so the two say the same thing. The box starts ticked
            // (Patrick, 12 Nov): the own folder is the default for everyone.
            var ownStack = new StackPanel();
            ownStack.Children.Add(Caption("Thornswood's own Skyrim folder"));
            chkOwn = Box("Give Thornswood a Skyrim folder of its own", new Thickness(0));
            chkOwn.IsChecked = true;
            chkOwn.IsCheckedChanged += delegate { SayOwnGame(); SayRoom(); };
            ownStack.Children.Add(chkOwn);
            txtOwn = Small(new Thickness(0, 8, 0, 0));
            txtOwn.LineHeight = S(18);
            ownStack.Children.Add(txtOwn);
            // A wrap panel, so at a large text size the second button goes
            // under the first rather than off the side of the card (#4409).
            var vortexRow = new WrapPanel { Margin = new Thickness(0, 9, 0, 0) };
            btnVortexPick = SmallButton("Choose Vortex's folder");
            btnVortexPick.Margin = new Thickness(0, 0, 8, 6);
            btnVortexPick.Click += async delegate { await PickVortexFolder(); };
            btnVortexForget = SmallButton("Forget the chosen folder");
            btnVortexForget.Margin = new Thickness(0, 0, 0, 6);
            btnVortexForget.IsVisible = false;
            btnVortexForget.Click += delegate { vortexGame = ""; SayOwnGame(); };
            vortexRow.Children.Add(btnVortexPick);
            vortexRow.Children.Add(btnVortexForget);
            ownStack.Children.Add(vortexRow);
            ownBox = Card(ownStack, new Thickness(0));
            body.Children.Add(ownBox);

            // What the install says, shown in place of the two cards above
            // once it starts, in a row of its own under the text that takes
            // the room the window has left (ShowInstalling, #4754). It sat
            // under the text in the same scroll viewer, 330 high whatever the
            // window: at the usual size only its oldest lines were in sight
            // and the line being written was below them, at the smallest size
            // none of it was, and in a tall window it did not grow.
            txtLog = new TextBox
            {
                Margin = new Thickness(0, 16, 0, 0), IsVisible = false, IsReadOnly = true,
                TextWrapping = TextWrapping.Wrap, FontFamily = new FontFamily("Cascadia Mono, Consolas"), FontSize = S(12),
                Padding = new Thickness(10, 8), Background = B("Deep"), Foreground = B("Muted"), BorderBrush = B("Line"), BorderThickness = new Thickness(1),
            };
            // A screen reader names the log by what it is, not by nothing
            // (#4693).
            AutomationProperties.SetName(txtLog, "What the install says");

            scroll.Content = body;
            middle.Children.Add(new AtMost { Most = S(MiddleAtLeast), Child = scroll });
            // Measured like the text above it: the window does not grow to
            // hold all of the log, and the log is given the height it is
            // shown in, so it scrolls itself to its newest line.
            var logRoom = new AtMost { Most = S(LogAtLeast), Child = txtLog };
            Grid.SetRow(logRoom, 1);
            middle.Children.Add(logRoom);

            var statStack = new StackPanel { VerticalAlignment = VerticalAlignment.Bottom, Margin = new Thickness(0, 0, 0, 4), Spacing = 4 };
            // The bar has an edge in Line, so its empty track shows in a
            // contrast theme too, where Deep is the window's own colour, and
            // grows with the text (#4409).
            bar = new ProgressBar { Height = S(7), MinHeight = S(7), Minimum = 0, Maximum = 1000, Foreground = B("Accent"), Background = B("Deep"), BorderBrush = B("Line"), BorderThickness = new Thickness(1), Margin = new Thickness(0, 20, 0, 0), IsVisible = false };
            statStack.Children.Add(bar);
            AutomationProperties.SetName(bar, "Install progress");
            txtStat = new TextBlock { Foreground = B("Faint"), FontSize = S(12), FontFamily = new FontFamily("Cascadia Mono, Consolas"), Margin = new Thickness(0, 8, 0, 0), TextWrapping = TextWrapping.Wrap };
            statStack.Children.Add(txtStat);
            // The status line is a live region: each new line of the install
            // is said when it comes, without moving focus. With it off, as
            // Avalonia leaves every control, Windows is told nothing changed
            // (#4693).
            AutomationProperties.SetLiveSetting(txtStat, AutomationLiveSetting.Polite);
            Grid.SetRow(statStack, 2);
            middle.Children.Add(statStack);
            Grid.SetRow(middle, 1);
            outer.Children.Add(middle);

            // Install stays off until all four boxes are ticked (issue #1009
            // added the three pages). Each link opens that page on the site in
            // the browser, so what a person reads is the current text and
            // never a copy in here that goes stale. The link sits beside its
            // box, not inside it, so opening the page does not tick it.
            //
            // The buttons sit under the boxes, not beside them: beside, at a
            // large Windows text size, they left the boxes a column a word
            // or two wide (#4409).
            var foot = new Border { BorderBrush = B("Line"), BorderThickness = new Thickness(0, 1, 0, 0), Padding = new Thickness(32, 14) };
            var footStack = new StackPanel();
            readyPanel = new StackPanel { Spacing = 12, IsVisible = false };
            readyPanel.Children.Add(Caption("Installing"));
            readySummary = Small(new Thickness(0));
            readyPanel.Children.Add(readySummary);
            readyPanel.Children.Add(Caption("Before you install"));
            var boxes = new StackPanel();
            chkAge = Box(InstallAgreements.AgeWords, new Thickness(0));
            chkAge.IsCheckedChanged += delegate { Gate(); };
            boxes.Children.Add(chkAge);
            agree = new CheckBox[InstallAgreements.Pages.Length];
            string[] linkWords = { "Read them", "Read it", "Read them" };
            for (int i = 0; i < agree.Length; i++)
            {
                string page = InstallAgreements.Pages[i];
                var row = new WrapPanel { Margin = new Thickness(0, 7, 0, 0) };
                agree[i] = Box(InstallAgreements.Words[i], new Thickness(0));
                agree[i].VerticalAlignment = VerticalAlignment.Center;
                agree[i].IsCheckedChanged += delegate { Gate(); };
                row.Children.Add(agree[i]);
                var link = new HyperlinkButton { Content = linkWords[i], Foreground = B("Accent"), FontSize = S(12.5), Margin = new Thickness(10, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center };
                ToolTip.SetTip(link, "Opens thornswood.net/" + page + " in your browser");
                AutomationProperties.SetName(link, InstallAgreements.LinkNames[i]);
                link.Click += delegate { OpenPage(InstallAgreements.Site + "/" + page); };
                row.Children.Add(link);
                boxes.Children.Add(row);
            }
            readyPanel.Children.Add(boxes);
            body.Children.Add(readyPanel);
            followUp = new StackPanel { Spacing = 6, IsVisible = false };
            body.Children.Add(followUp);
            var buttons = new WrapPanel { HorizontalAlignment = HorizontalAlignment.Right };
            btnLog = SmallButton("Show the log");
            btnLog.IsVisible = false;
            btnLog.Margin = new Thickness(0, 0, 8, 4);
            btnLog.Click += delegate { ToggleLog(); };
            btnCopyLog = SmallButton("Copy the log");
            btnCopyLog.IsVisible = false;
            btnCopyLog.Margin = new Thickness(0, 0, 8, 4);
            btnCopyLog.Click += async delegate { await CopyLog(); };
            btnSendLog = SmallButton("Send the log to staff");
            btnSendLog.IsVisible = false;
            btnSendLog.Margin = new Thickness(0, 0, 8, 4);
            btnSendLog.Click += async delegate
            {
                if (!Discord.Linked) { if (await CopyLog()) OpenPage(InstallAgreements.Site + "/report"); return; }
                if (!await Ask.YesNoAsync("Send the recent installation log and your note to staff?", Title_, yes: "Send report", no: "Not now")) return;
                string text=txtLog.Text??"", note=supportNote.Text??"", ticket=Discord.Ticket;
                if(text.Length>6500)text=text.Substring(text.Length-6500);
                btnSendLog.IsEnabled=false;
                txtStat.Text="Sending report…";
                string id=await Task.Run(()=>SupportReport.Submit(ticket,"Installer support report",text,note,out _));
                btnSendLog.IsEnabled=true;
                txtStat.Text=id!=null?"Sent · Ticket "+id:"The server could not confirm the report. You can copy the log.";
                if(id!=null){btnSendLog.IsVisible=false;supportNote.IsVisible=false;}
            };
            buttons.Children.Add(btnLog);
            buttons.Children.Add(btnCopyLog);
            buttons.Children.Add(btnSendLog);
            btnClose = new Button { Content = "Not now", Background = B("Card"), BorderBrush = B("Line"), Foreground = B("Ink"), Margin = new Thickness(0, 0, 10, 0), Padding = new Thickness(26, 11), FontSize = S(13) };
            btnClose.Click += delegate { BackOrClose(); };
            btnGo = new Button { Content = "Install", IsEnabled = false, Background = B(look.HighContrast ? "Accent" : "Leather"), BorderBrush = B(look.HighContrast ? "Accent" : "Leather"), Foreground = B(look.HighContrast ? "AccentInk" : "Gilt"), FontWeight = FontWeight.SemiBold, Padding = new Thickness(26, 11), FontSize = S(13) };
            btnGo.Click += delegate { Advance(); };
            buttons.Children.Add(btnClose);
            buttons.Children.Add(btnGo);
            supportNote = new TextBox { PlaceholderText = "Optional note for staff", MaxLength = 1000, IsVisible = false, Margin = new Thickness(0, 0, 0, 8), FontSize = S(12) };
            footStack.Children.Add(supportNote);
            footStack.Children.Add(buttons);
            foot.Child = footStack;
            Grid.SetRow(foot, 2);
            outer.Children.Add(foot);

            book = new Grid { ColumnDefinitions = new ColumnDefinitions("220,*"), Background = VellumSurface() };
            spine = BuildSpine();
            book.Children.Add(spine);
            Grid.SetColumn(outer, 1);
            book.Children.Add(outer);
            frame = new Border { BorderBrush = B("Line"), BorderThickness = new Thickness(1), Child = book };
            whole = new ScrollViewer
            {
                VerticalScrollBarVisibility = Avalonia.Controls.Primitives.ScrollBarVisibility.Auto,
                HorizontalScrollBarVisibility = Avalonia.Controls.Primitives.ScrollBarVisibility.Disabled,
                Content = frame,
            };
            boxLayer = new Grid { IsVisible = false };
            var host = new Grid();
            host.Children.Add(whole);
            host.Children.Add(boxLayer);
            UpdateBookLayout();
            return host;
        }

        Border BuildSpine()
        {
            var rail = new Grid { RowDefinitions = new RowDefinitions("Auto,*,Auto"), Margin = new Thickness(12) };
            var brand = new StackPanel { HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(6, 12), Spacing = 6 };
            Bitmap logo = Emblem();
            if (logo != null) brand.Children.Add(new Image { Source = logo, Width = 84, Height = 84 });
            brand.Children.Add(new TextBlock { Text = "Thornswood", FontFamily = new FontFamily("Constantia, Georgia"), FontSize = S(18), Foreground = B("Gilt"), TextWrapping = TextWrapping.Wrap, TextAlignment = TextAlignment.Center });
            brand.Children.Add(new TextBlock { Text = "Setup", FontSize = S(12), Foreground = B("GiltMuted"), TextAlignment = TextAlignment.Center });
            rail.Children.Add(brand);
            stepPath = new StackPanel { Margin = new Thickness(6, 12), Spacing = 0 };
            seals = new Border[4];
            stepNames = new TextBlock[4];
            string[] numerals = { "I", "II", "III", "IV" };
            for (int i = 0; i < seals.Length; i++)
            {
                var row = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 9 };
                var numeral = new TextBlock { Text = numerals[i], Foreground = B("SealInk"), FontSize = S(13), FontFamily = new FontFamily("Constantia, Georgia"), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
                seals[i] = new Border { Width = Math.Max(38, S(29)), Height = Math.Max(38, S(29)), CornerRadius = new CornerRadius(40), BorderBrush = B("GiltMuted"), BorderThickness = new Thickness(1), Child = numeral };
                stepNames[i] = new TextBlock { Text = ((Stage)i).ToString(), FontFamily = new FontFamily("Constantia, Georgia"), FontSize = S(15), VerticalAlignment = VerticalAlignment.Center, Foreground = B("Gilt"), TextWrapping = TextWrapping.Wrap };
                row.Children.Add(seals[i]);
                row.Children.Add(stepNames[i]);
                stepPath.Children.Add(row);
                if (i + 1 < seals.Length)
                {
                    var stitch = new StackPanel { Spacing = 3, HorizontalAlignment = HorizontalAlignment.Left, Margin = new Thickness(18, 4, 0, 4) };
                    for (int dot = 0; dot < 3; dot++)
                        stitch.Children.Add(new Border { Width = 2, Height = 2, CornerRadius = new CornerRadius(1), Background = B("GiltMuted") });
                    stepPath.Children.Add(stitch);
                }
            }
            Grid.SetRow(stepPath, 1);
            rail.Children.Add(stepPath);
            var version = new TextBlock { Text = Updater.Version, FontSize = S(12), Foreground = B("GiltMuted"), HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(0, 6) };
            Grid.SetRow(version, 2);
            rail.Children.Add(version);
            return new Border { Background = LeatherSurface(), Padding = new Thickness(8), Child = new Border { BorderBrush = B("GiltMuted"), BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(6), Child = rail } };
        }

        void UpdateBookLayout()
        {
            if (book == null) return;
            bool compact = Width < 780 || look.TextScale > 1.25;
            spine.IsVisible = !compact;
            book.ColumnDefinitions[0].Width = new GridLength(compact ? 0 : 220);
        }

        TextBlock Caption(string text)
        {
            return new TextBlock { Text = text, Foreground = B("Faint"), FontSize = S(13), FontFamily = new FontFamily("Constantia, Georgia"), FontWeight = FontWeight.SemiBold, Margin = new Thickness(0, 0, 0, 6) };
        }

        TextBlock Small(Thickness margin)
        {
            return new TextBlock { Foreground = B("Faint"), FontSize = S(12), TextWrapping = TextWrapping.Wrap, Margin = margin };
        }

        Border Card(Control child, Thickness margin)
        {
            return new Border { Margin = margin, Padding = new Thickness(0, 5, 0, 5), Child = child };
        }

        Button SmallButton(string text)
        {
            return new Button { Content = text, Padding = new Thickness(16, 7), FontSize = S(12), Background = B("Deep"), BorderBrush = B("Line"), Foreground = B("Ink") };
        }

        CheckBox Box(string words, Thickness margin)
        {
            return new CheckBox
            {
                Margin = margin, Foreground = B("Ink"), IsChecked = false,
                Content = new TextBlock { Text = words, Foreground = B("Ink"), FontSize = S(12.5), LineHeight = S(18), TextWrapping = TextWrapping.Wrap, Margin = new Thickness(4, 0, 0, 0) },
            };
        }

        /// <summary>The emblem, compiled into the launcher as a resource.</summary>
        internal static Bitmap Emblem()
        {
            using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("logo.png"))
                return s == null ? null : new Bitmap(s);
        }

        /// <summary>
        /// No bigger than the screen's working area at any display scale,
        /// minimum included, so Install is never below its edge (#463).
        /// </summary>
        void KeepOnScreen()
        {
            Avalonia.Platform.Screen screen = Screens.ScreenFromWindow(this) ?? Screens.Primary;
            if (screen == null) return;
            double w = screen.WorkingArea.Width / screen.Scaling, h = screen.WorkingArea.Height / screen.Scaling;
            if (MinWidth > w) MinWidth = w;
            if (MinHeight > h) MinHeight = h;
            if (Width > w) Width = w;
            if (Height > h) Height = h;
        }

        // ---------------------------------------------------------------- the drive

        void BuildDrives()
        {
            driveRow.Children.Clear();
            driveButtons.Clear();
            foreach (DriveInfo d in DriveInfo.GetDrives())
            {
                long free;
                if (d.DriveType == DriveType.Network)
                {
                    var unavailable = AddDrive(d.Name, -1);
                    unavailable.Available = unavailable.IsEnabled = false;
                    continue;
                }
                if (!InstallPlace.Offered(d.Name, d.DriveType, d.IsReady, skyrimDrive)) continue;
                try { free = d.AvailableFreeSpace; }
                catch (IOException) { continue; }
                AddDrive(d.Name, free);
            }
        }

        /// <summary>
        /// One drive's button: its letter, its free space, and Skyrim is here
        /// on Skyrim's. Pressing it installs there.
        /// </summary>
        DriveButton AddDrive(string driveName, long free)
        {
            var sp = new StackPanel();
            sp.Children.Add(new TextBlock { Text = driveName.TrimEnd('\\'), FontFamily = new FontFamily("Cascadia Mono, Consolas"), FontSize = S(14), Foreground = B("Ink") });
            string space = free < 0 ? "Network drive" : InstallPlace.Gb(free) + " free";
            sp.Children.Add(new TextBlock { Text = space, FontSize = S(12), Foreground = B("Muted"), Margin = new Thickness(0, 3, 0, 0) });
            if (free >= 0) sp.Children.Add(new TextBlock { Text = "Needs " + InstallPlace.Gb(InstallPlace.Needed), FontSize = S(12), Foreground = B("Muted") });
            // The one drive this install can work on gets said so on the
            // button itself, not only in the line underneath, because the
            // buttons are what a person reads before pressing one.
            bool skyrimHere = InstallPlace.SameDrive(driveName, skyrimDrive);
            if (skyrimHere)
                sp.Children.Add(new TextBlock { Text = "Skyrim is here", FontSize = S(12), Foreground = B("Accent"), Margin = new Thickness(0, 2, 0, 0) });
            else if (free >= 0)
                sp.Children.Add(new TextBlock { Text = "Other drive", FontSize = S(12), Foreground = B("Muted"), Margin = new Thickness(0, 2, 0, 0) });

            string name = driveName;
            var b = new DriveButton
            {
                Content = sp, Padding = new Thickness(15, 9), Margin = new Thickness(0, 0, 8, 8), MinWidth = 104, VerticalAlignment = VerticalAlignment.Top,
                HorizontalContentAlignment = HorizontalAlignment.Left, Tag = name,
                BorderBrush = B("Line"), Background = B("Deep"), Foreground = B("Ink"),
            };
            // What a screen reader says for it: the same words the button
            // shows. Without this Avalonia names a button whose content is a
            // panel by its first line alone, so each drive was read as only
            // its letter, with no free space and no Skyrim is here (#4693).
            AutomationProperties.SetName(b, InstallPlace.Letter(name) + ", " + space + (skyrimHere ? ", Skyrim is here" : ""));
            b.Click += delegate { SetRoot(Path.Combine(name, "Thornswood")); };
            driveRow.Children.Add(b);
            driveButtons.Add(b);
            return b;
        }

        /// <summary>
        /// A drive's button. The drives are one choice of several, so to a
        /// screen reader each is a radio button, chosen or not, and says so
        /// when that changes (#4693). On screen it is the window's Button as
        /// before, chosen shown by its edge, and Enter on it presses it.
        /// </summary>
        sealed class DriveButton : Button
        {
            bool chosen;
            public bool Available = true;

            // Drawn with Button's own look: a subclass otherwise has none.
            protected override Type StyleKeyOverride { get { return typeof(Button); } }

            public bool Chosen
            {
                get { return chosen; }
                set
                {
                    if (chosen == value) return;
                    chosen = value;
                    // Only a peer Windows has asked for has anyone to tell.
                    (ControlAutomationPeer.FromElement(this) as DrivePeer)?.SayChosen(!value, value);
                }
            }

            protected override AutomationPeer OnCreateAutomationPeer() { return new DrivePeer(this); }
        }

        /// <summary>
        /// A drive's button to UI Automation: a radio button with the
        /// SelectionItem pattern, selected when it is the install's drive.
        /// Avalonia's RadioButtonAutomationPeer needs a RadioButton, which
        /// would draw a dot and tick itself on a click; this keeps the button.
        /// </summary>
        sealed class DrivePeer : ButtonAutomationPeer, ISelectionItemProvider
        {
            public DrivePeer(DriveButton owner) : base(owner) { }

            protected override AutomationControlType GetAutomationControlTypeCore() { return AutomationControlType.RadioButton; }

            public bool IsSelected { get { return ((DriveButton)Owner).Chosen; } }

            public ISelectionProvider SelectionContainer { get { return null; } }

            public void Select() { Invoke(); }

            public void AddToSelection()
            {
                if (!IsSelected) throw new InvalidOperationException("A drive is chosen by pressing it.");
            }

            public void RemoveFromSelection()
            {
                if (IsSelected) throw new InvalidOperationException("A drive stays chosen until another is pressed.");
            }

            public void SayChosen(bool was, bool now)
            {
                RaisePropertyChangedEvent(SelectionItemPatternIdentifiers.IsSelectedProperty, was, now);
            }
        }

        void SetRoot(string path)
        {
            if (string.IsNullOrEmpty(path)) return;
            installRoot = path.TrimEnd('\\');
            bool newRoot = !string.Equals(txtRoot.Text, installRoot, StringComparison.OrdinalIgnoreCase);
            txtRoot.Text = installRoot;
            if (newRoot)
                chkOwn.IsChecked = Config.Load(Path.Combine(installRoot, "config.json")).MakeOwnGame;
            leftover = Leftover(installRoot);
            string root = InstallPlace.DriveOf(installRoot);
            foreach (DriveButton b in driveButtons)
            {
                bool on = b.Available && string.Equals((string)b.Tag, root, StringComparison.OrdinalIgnoreCase);
                b.Background = B(on ? "CardHover" : "Deep");
                b.BorderBrush = B(on ? "Accent" : "Line");
                b.Chosen = on;
            }

            string colour;
            // The same fact Install's gate reads (CanInstall): with no Steam
            // copy, a Vortex folder somewhere else still gives a drive, and
            // the line would talk about drives while Install stays off (#4704).
            txtSkyrim.Text = InstallPlace.SaySkyrim(skyrimPath.Length == 0 ? "" : skyrimDrive, root, out colour);
            txtSkyrim.Foreground = B(colour);
            txtEarlier.Text = InstallPlace.SayEarlier(earlier, installRoot, out colour);
            txtEarlier.Foreground = B(colour);
            txtEarlier.IsVisible = txtEarlier.Text.Length > 0;
            SayRoom();
            SayOwnGame();
        }

        /// <summary>
        /// The install already on this PC, from Thornswood's entries in
        /// Installed apps (#4751), or null. Entries that cannot be read are
        /// written to the log and the window starts as for a first install.
        /// </summary>
        static string Earlier()
        {
            try { return InstallPlace.Earlier(Register.Installs(), InstallPlace.IsInstall); }
            catch (Exception e) when (e is System.Security.SecurityException || e is IOException || e is UnauthorizedAccessException)
            {
                Swallow.Note("InstallWindow.Earlier, reading Thornswood's entries in Installed apps", e);
                return null;
            }
        }

        /// <summary>
        /// The drives this install writes to and the room each needs, by what
        /// the window says now: the same rule InstallSteps stops by (#4681).
        /// </summary>
        List<InstallPlace.Room> Rooms()
        {
            bool intoSteam = chkOwn.IsChecked != true && !InstallPlace.MadeOwn(installRoot);
            return InstallPlace.Rooms(InstallPlace.DriveOf(installRoot), InstallPlace.DriveOf(skyrimPath), intoSteam, leftover);
        }

        void SayRoom()
        {
            string colour;
            txtRoom.Text = InstallPlace.SayRoom(Rooms(), FreeOn, out colour);
            txtRoom.Foreground = B(colour);
        }

        /// <summary>
        /// What an earlier install of this folder left in Profile\Payload,
        /// which the install takes away before it copies, so it counts as room
        /// (InstallPlace.Leftover, #4757). A read Windows refuses part way is
        /// written to the log and counts nothing, so the window never promises
        /// room the install would not find.
        /// </summary>
        static long Leftover(string root)
        {
            try { return InstallPlace.Leftover(root); }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException || e is System.Security.SecurityException)
            {
                Swallow.Note("InstallWindow.Leftover, measuring " + Path.Combine(root, "Profile", "Payload"), e);
                return 0;
            }
        }

        long FreeOn(string driveRoot)
        {
            if (availableSpace != null) return availableSpace(driveRoot);
            if (string.IsNullOrEmpty(driveRoot)) return -1;
            try { return new DriveInfo(driveRoot).AvailableFreeSpace; }
            catch (Exception e) when (e is IOException || e is ArgumentException || e is UnauthorizedAccessException) { return -1; }
        }

        async Task PickFolder()
        {
            IReadOnlyList<IStorageFolder> got = await StorageProvider.OpenFolderPickerAsync(new FolderPickerOpenOptions
            {
                Title = "Where should Thornswood go? A folder called Thornswood is made inside whatever you pick.",
                AllowMultiple = false,
            });
            if (got.Count == 0) return;
            string chosen = got[0].TryGetLocalPath();
            if (string.IsNullOrEmpty(chosen)) return;
            string root = InstallPlace.RootFromPick(chosen);
            string why = InstallPlace.FolderProblem(root, KindOf);
            if (why != null)
            {
                Ask.Tell(why, Title_, Ask.Icon.Warning);
                return;
            }
            SetRoot(root);
        }

        /// <summary>
        /// What Windows says a drive is, or null when it cannot read it, which
        /// is not a reason to turn the folder away (InstallPlace.FolderProblem).
        /// Why it could not is written to the log.
        /// </summary>
        static DriveType? KindOf(string driveRoot)
        {
            try { return new DriveInfo(driveRoot).DriveType; }
            catch (Exception e) when (e is IOException || e is ArgumentException || e is UnauthorizedAccessException)
            {
                Swallow.Note("InstallWindow.KindOf, reading what kind of drive " + driveRoot + " is", e);
                return null;
            }
        }

        // --------------------------------------- Thornswood's own Skyrim folder
        //
        // Issue #906, Patrick on 28 September: "let's offer the own folder
        // during install as well". The launcher offers it in a box the first
        // time it opens and in Settings, Maintenance; this card asks the same
        // question with the same words before the launcher's own window opens.
        //
        // The folder is Root\Game, made by the launcher (OwnGame.Make) from
        // what Vortex has deployed, and nothing is deployed yet: the
        // collection is the step after this. So a tick is the launcher's own
        // question answered in advance, written into config.json as
        // MakeOwnGame, and the launcher then makes the folder without asking
        // once Vortex has deployed (ShellOwnGame.AskOwnGame). The box starts
        // ticked (Patrick, 12 Nov), because Thornswood will not start out of a
        // shared Skyrim (OwnGameRequired): a question whose no leaves Play
        // shut only stands between a new install and the game. Unticked, the
        // launcher asks first, and Play asks for it too.
        //
        // The tick also decides where Thornswood's own files go (#1226,
        // Patrick, 29 Sep): ticked, Profile\Payload, and nothing is written
        // into the Steam copy; not ticked, the Steam copy, and the launcher
        // takes them back out once the folder is made (OwnGame.CleanSteamCopy).
        //
        // Choose Vortex's folder is the Settings button of the same name,
        // taken early: the same check as OwnGame.PointAt, saved into
        // config.json as the same VortexGame field.

        void SayOwnGame()
        {
            if (txtOwn == null) return;
            bool apart;
            txtOwn.Text = InstallPlace.SayOwnGame(chkOwn.IsChecked == true, installRoot, skyrimDrive, vortexGame, out apart);
            txtOwn.Foreground = B(apart ? "Bad" : "Faint");
            btnVortexForget.IsVisible = vortexGame.Length > 0;
        }

        async Task PickVortexFolder()
        {
            string start = vortexGame.Length > 0 ? vortexGame : skyrimPath;
            IStorageFolder from = start.Length > 0 && Directory.Exists(start) ? await StorageProvider.TryGetFolderFromPathAsync(start) : null;
            IReadOnlyList<IStorageFolder> got = await StorageProvider.OpenFolderPickerAsync(new FolderPickerOpenOptions
            {
                Title = "Choose the Skyrim folder Vortex deploys into. In Vortex, Mods, Open, Open Game Folder opens it.",
                AllowMultiple = false,
                SuggestedStartLocation = from,
            });
            if (got.Count == 0) return;
            string chosen = got[0].TryGetLocalPath() ?? "";
            string full;
            string why = InstallPlace.VortexFolderProblem(chosen, out full);
            if (why != null)
            {
                Ask.Tell(why, Title_, Ask.Icon.Info);
                return;
            }
            vortexGame = full;
            SayOwnGame();
        }

        // ---------------------------------------------------------------- the four boxes

        /// <summary>Install is on only while every box is ticked and Steam's copy of Skyrim was found (InstallPlace.CanInstall), looked at again on each tick and untick.</summary>
        void Gate()
        {
            if (btnGo == null || installing || finished) return;
            if (stage == Stage.Choices)
            {
                btnGo.IsEnabled = InstallPlace.CanInstall(skyrimPath, true);
                return;
            }
            var all = new bool?[agree.Length + 1];
            all[0] = chkAge.IsChecked;
            for (int i = 0; i < agree.Length; i++) all[i + 1] = agree[i].IsChecked;
            btnGo.IsEnabled = InstallPlace.CanInstall(skyrimPath, InstallAgreements.AllTicked(all));
        }

        void SetStage(Stage value, bool stopped = false)
        {
            stage = value;
            stepTitle.Text = stopped ? "Installation stopped" : value.ToString();
            for (int i = 0; i < seals.Length; i++)
            {
                bool current = i == (int)value;
                seals[i].Background = current && !stopped ? WaxSurface() : B(current ? "Seal" : i < (int)value ? "LeatherHi" : "Leather");
                seals[i].BorderBrush = B(current ? "SealInk" : "GiltMuted");
                ((TextBlock)seals[i].Child).Foreground = B(current ? "SealInk" : "Gilt");
                stepNames[i].Foreground = B(current ? "Gilt" : "GiltMuted");
                stepNames[i].FontWeight = current ? FontWeight.SemiBold : FontWeight.Normal;
            }
        }

        void Advance()
        {
            if (stage == Stage.Choices) ShowReady();
            else if (stage == Stage.Ready) Start();
            else if (finished && installedRoot == null) ShowChoices();
        }

        void ShowChoices()
        {
            finished = false;
            SetStage(Stage.Choices);
            rootBox.IsVisible = ownBox.IsVisible = intro.IsVisible = true;
            readyPanel.IsVisible = followUp.IsVisible = false;
            txtBody.IsVisible = txtLog.IsVisible = bar.IsVisible = btnLog.IsVisible = btnCopyLog.IsVisible = btnSendLog.IsVisible = false;
            txtStat.Text = "";
            supportNote.IsVisible=false;
            btnGo.IsVisible = btnGo.IsEnabled = btnClose.IsEnabled = btnPick.IsEnabled = chkOwn.IsEnabled = btnVortexPick.IsEnabled = btnVortexForget.IsEnabled = true;
            chkAge.IsEnabled = true;
            foreach (CheckBox c in agree) c.IsEnabled = true;
            foreach (DriveButton b in driveButtons) b.IsEnabled = b.Available;
            btnGo.Content = "Continue";
            btnClose.Content = "Not now";
            middle.RowDefinitions[0].Height = new GridLength(1, GridUnitType.Star);
            middle.RowDefinitions[1].Height = GridLength.Auto;
            Gate();
            if (IsVisible) btnPick.Focus(NavigationMethod.Tab);
        }

        void ShowReady()
        {
            SetStage(Stage.Ready);
            rootBox.IsVisible = ownBox.IsVisible = intro.IsVisible = false;
            readyPanel.IsVisible = true;
            readySummary.Text = installRoot + "\n" + (chkOwn.IsChecked == true ? "Thornswood's own Skyrim folder" : "Steam Skyrim folder") + "\n" + txtRoom.Text;
            btnGo.Content = "Install";
            btnClose.Content = "Back";
            Gate();
            if (IsVisible) chkAge.Focus(NavigationMethod.Tab);
        }

        void ToggleLog()
        {
            txtLog.IsVisible = !txtLog.IsVisible;
            btnLog.Content = txtLog.IsVisible ? "Hide the log" : "Show the log";
            middle.RowDefinitions[0].Height = txtLog.IsVisible ? GridLength.Auto : new GridLength(1, GridUnitType.Star);
            middle.RowDefinitions[1].Height = txtLog.IsVisible ? new GridLength(1, GridUnitType.Star) : GridLength.Auto;
            if (txtLog.IsVisible)
            {
                txtLog.CaretIndex = txtLog.Text?.Length ?? 0;
                txtLog.Focus(NavigationMethod.Tab);
            }
        }

        async Task<bool> CopyLog()
        {
            if (Clipboard == null) return false;
            try
            {
                await Clipboard.SetTextAsync(txtLog.Text ?? "");
                txtStat.Text = "Log copied. Paste it into your report if you choose to send it.";
                return true;
            }
            catch (Exception e)
            {
                txtStat.Text = Failure.Say("InstallWindow, copying the setup log", e);
                return false;
            }
        }

        /// <summary>The browser, on one of the site's own pages and nothing else.</summary>
        static void OpenPage(string url)
        {
            if (!InstallAgreements.IsSitePage(url)) return;
            try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true })?.Dispose(); }
            catch (System.ComponentModel.Win32Exception)
            {
                Ask.Tell("Windows would not open your browser. The page is at " + url + ".", Title_, Ask.Icon.Info);
            }
        }

        // ---------------------------------------------------------------- closing

        async void OnClosing(object sender, WindowClosingEventArgs e)
        {
            if (boxLayer.Children.Count > 0) { e.Cancel = true; return; }
            // Closing a finished install opens Thornswood (#7152). Until 7 Dec
            // 2026 the window closed first, and the launcher then fetched the
            // person's settings from the site for up to 4 seconds with nothing
            // on screen. Close, Esc and the window's own X now hand the folder
            // over and keep the window up until LetGo.
            if (installedRoot != null && !letGo)
            {
                e.Cancel = true;
                HandOver();
                return;
            }
            if (!installing)
            {
                if (!letGo && !finished && !e.IsProgrammatic && e.CloseReason == WindowCloseReason.WindowClosing)
                {
                    e.Cancel = true;
                    if (await ConfirmClose()) Close();
                }
                return;
            }
            // The window's X and Alt+F4 are Stop while it installs (#5272):
            // the install stops before its next step or next file and the
            // window then says what it did, with Close.
            e.Cancel = true;
            AskStop();
        }

        async Task<bool> ConfirmClose()
        {
            return await Ask.YesNoAsync("Close setup?", Title_, Ask.Icon.Question, true, "Close setup", "Keep going");
        }

        async void BackOrClose()
        {
            if (installing) AskStop();
            else if (stage == Stage.Ready) ShowChoices();
            else if (finished || await ConfirmClose()) Close();
        }

        // ---------------------------------------------------------------- Stop
        //
        // Issue #5272. Not now was off for the whole install, so the only way
        // out was the window's X, which said it could not be stopped. Now the
        // same button is Stop the whole time, named for the step it is on
        // (StopLabel). A press is asked of the install thread, which stops
        // before its next step or the next file of its copy, the points where
        // a failure already stops it and puts things back (InstallSteps).

        volatile bool stopAsked;

        /// <summary>What the button says while the install is on <paramref name="step"/>.</summary>
        internal static string StopLabel(string step)
        {
            return step == InstallSteps.CopyStep ? "Stop copying" : "Stop";
        }

        void AskStop()
        {
            if (stopAsked) return;
            stopAsked = true;
            btnClose.IsEnabled = false;
            btnClose.Content = "Stopping";
            txtBody.Text = "Stopping. The install stops before its next step, or before the next file it copies, and then says what it did.";
            Line("Stop pressed. The install stops before its next step, or before the next file it copies.");
        }

        void OnStep(string step)
        {
            Dispatcher.UIThread.Post(() =>
            {
                if (installing && !stopAsked) btnClose.Content = StopLabel(step);
            });
        }

        void HandOver()
        {
            if (handedOver) return;
            handedOver = true;
            btnClose.IsEnabled = false;
            btnCopyLog.IsVisible = btnLog.IsVisible = false;
            txtLog.IsVisible = false;
            txtBody.Text = "Opening Thornswood.";
            txtStat.Text = "";
            done.TrySetResult(installedRoot);
        }

        /// <summary>
        /// Shell is fetching the person's launcher settings from the site
        /// before it draws its own window (YourSettings.TakeLauncher): this
        /// window says so while it waits (#7152).
        /// </summary>
        public void Fetching()
        {
            txtBody.Text = "Opening Thornswood. Fetching your launcher settings from thornswood.net first.";
            bar.IsVisible = true;
            bar.IsIndeterminate = true;
        }

        /// <summary>
        /// Shell's own window is on screen, or the launcher is ending without
        /// one (Shell.RunSetup): this one closes, once.
        /// </summary>
        public void LetGo()
        {
            if (letGo) return;
            letGo = true;
            Close();
        }

        // ---------------------------------------------------------------- keys
        //
        // Issue #4459. Enter and Esc work the window the way Windows' own
        // dialogs do. Esc is Not now, Stop while it installs (OnClosing turns
        // the close into the stop, #5272), or Close once an install has
        // stopped, and does nothing while the button is off (Stopping). Enter is Install, once every
        // box is ticked, unless focus is on another button: that button does
        // its own thing on Enter, as it always has. A tick box is not such a
        // button: Space ticks it, and Enter on it is Install, not a tick.

        void OnKeys(object sender, KeyEventArgs e)
        {
            if (boxLayer.Children.Count > 0 || e.KeyModifiers != KeyModifiers.None) return;
            if (e.Key == Key.Escape)
            {
                if (!btnClose.IsEnabled) return;
                e.Handled = true;
                BackOrClose();
            }
            else if (e.Key == Key.Enter)
            {
                if (FocusManager?.GetFocusedElement() is Button b && !(b is Avalonia.Controls.Primitives.ToggleButton)) return;
                if (!btnGo.IsEnabled) return;
                e.Handled = true;
                Advance();
            }
        }

        // ---------------------------------------------------------------- Install

        async void Start()
        {
            // A second install beside the one already here is asked first
            // (#4751); No goes back to that one's folder.
            if (earlier != null && !InstallPlace.SameFolder(earlier, installRoot))
            {
                if (!await Ask.YesNoAsync(InstallPlace.OtherFolderQuestion(earlier, installRoot), Title_, Ask.Icon.Warning, true, "Install here", "Use earlier folder"))
                {
                    SetRoot(earlier);
                    return;
                }
            }
            // The folder the window started on is Skyrim's drive, which can be
            // a network drive too, so Install holds the same rule the picker
            // does, before anything is written (#4750).
            string notHere = InstallPlace.FolderProblem(installRoot, KindOf);
            if (notHere != null)
            {
                Ask.Tell(notHere, Title_, Ask.Icon.Warning);
                return;
            }
            string root = InstallPlace.DriveOf(installRoot);
            if (skyrimDrive.Length > 0 && !InstallPlace.SameDrive(skyrimDrive, root))
            {
                if (!await Ask.YesNoAsync(InstallPlace.OtherDriveQuestion(skyrimDrive, root), Title_, Ask.Icon.Warning, true, "Install here", "Choose another drive")) return;
            }
            InstallPlace.Room shortOn;
            string refused = InstallPlace.Short(Rooms(), FreeOn, out shortOn);
            if (refused != null)
            {
                Ask.Tell(refused, Title_, Ask.Icon.Warning);
                return;
            }

            // What the window says now, read here on its own thread, for the
            // steps on theirs.
            var choice = new InstallChoice
            {
                Root = installRoot,
                MakeOwnGame = chkOwn.IsChecked == true,
                VortexGame = vortexGame,
                SteamRoot = steamRoot,
                SteamGame = skyrimPath,
                Package = fixture?.Package ?? AppContext.BaseDirectory.TrimEnd('\\', '/'),
                AvailableSpace = availableSpace,
            };
            // When the boxes were ticked and Install pressed, for the record
            // (issue #1009).
            DateTime acceptedAt = DateTime.UtcNow;

            installing = true;
            stopAsked = false;
            txtLog.Text = "";
            btnGo.IsEnabled = false;
            btnClose.Content = StopLabel(null);
            btnPick.IsEnabled = false;
            chkAge.IsEnabled = false;
            foreach (CheckBox c in agree) c.IsEnabled = false;
            chkOwn.IsEnabled = false;
            btnVortexPick.IsEnabled = false;
            btnVortexForget.IsEnabled = false;
            foreach (Button b in driveButtons) b.IsEnabled = false;
            ShowInstalling();

            var t = new Thread(() => Work(choice, acceptedAt)) { IsBackground = true, Name = "Install" };
            t.Start();
        }

        /// <summary>
        /// The window once Install is pressed (#4754): the two cards give way
        /// to what the install says, and it takes the room the window has
        /// left under the text, at every window size, with its newest line in
        /// sight. The text above asks only for its own height now, so it no
        /// longer holds the middle's room.
        /// </summary>
        void ShowInstalling()
        {
            SetStage(Stage.Installing);
            intro.IsVisible = false;
            rootBox.IsVisible = false;
            ownBox.IsVisible = false;
            readyPanel.IsVisible = followUp.IsVisible = false;
            txtBody.IsVisible = true;
            txtLog.IsVisible = false;
            btnLog.IsVisible = true;
            btnLog.Content = "Show the log";
            btnGo.IsVisible = false;
            middle.RowDefinitions[0].Height = new GridLength(1, GridUnitType.Star);
            middle.RowDefinitions[1].Height = GridLength.Auto;
            bar.IsVisible = true;
            bar.IsIndeterminate = true;
            txtBody.Text = "Installing";
            btnLog.Focus(NavigationMethod.Tab);
        }

        void Work(InstallChoice choice, DateTime acceptedAt)
        {
            string profile = Path.Combine(choice.Root, "Profile");
            string log = Path.Combine(profile, "setup-log.txt");
            string why = null;
            // True once this run's own log is open: only then may a stop name
            // it (InstallLog.Where, #4746).
            bool written = false;
            try
            {
                // The install folder is made so that only this account, the
                // system and administrators can change what is in it, and one
                // another account made first is not used (#4699).
                if (!InstallRights.Make(choice.Root))
                    throw new InstallStop(choice.Root + " was made by another account on this PC, which could change the files Thornswood runs from it. " +
                                          $"Close and reopen {InstallPlace.SetupName} and choose another install location.");
                Directory.CreateDirectory(profile);
                // Every reason the steps note (Failure.Say and Why, through
                // Swallow) goes to launcher.log, and before Paths.Init, which
                // runs only once this has installed, there was no launcher.log
                // to go to: a stop said its sentence and what Windows said
                // behind it was in no log at all (#4711). Its own file, from
                // the moment Profile is there.
                Paths.LogFile = Paths.LogFileFor(choice.Root);
                // The last run's log is kept beside this one, so a run after a
                // stop never writes over what staff were asked for (#4746).
                lock (logLock) logFile = InstallLog.Open(profile);
                logOpened = DateTime.UtcNow;
                written = true;
                Log(InstallLog.Header(InstallPlace.SetupName, DateTimeOffset.Now));
                // The download is the browser's and the unpack Velopack's,
                // both before this window opened, so neither is timed here.
                // Velopack's own log times the unpack (#4737).
                Log(InstallLog.Before(Velo.OwnLog()));
                Log("Install to " + choice.Root + (choice.MakeOwnGame ? ", Thornswood's own Skyrim folder on" : "") +
                    (choice.VortexGame.Length > 0 ? ", Vortex's folder " + choice.VortexGame : "") + ", from " + choice.Package);

                int stopped = fixture != null ? 0 : InstallSkyrim.Stop(q => Dispatcher.UIThread.InvokeAsync(() => Ask.YesNoAsync(q, Title_, Ask.Icon.Warning, true, "Close Skyrim", "Not now")).GetAwaiter().GetResult());
                if (stopped > 0) Line("Closed " + stopped + " Skyrim process" + (stopped == 1 ? "" : "es") + " that was still open");

                // What was accepted, and when, before anything is installed.
                Line("Noting what you accepted");
                InstallAgreements.Record(profile, acceptedAt, Line);

                var steps = new InstallSteps(choice, Line, Progress, q => Dispatcher.UIThread.InvokeAsync(() => Ask.YesNoAsync(q, Title_, Ask.Icon.Warning, true, "Move folder", "Not now")).GetAwaiter().GetResult(),
                                             () => stopAsked, OnStep);
                steps.Run();
                if (steps.Bad > 0)
                    why = steps.Bad + " check" + (steps.Bad == 1 ? "" : "s") + " failed. Send staff a screenshot of this window in " + Failure.StaffDiscord + ".";
                else
                    InstallPlace.Record(choice.Root, recordFile ?? InstallPlace.RecordFile);
            }
            catch (InstallStop stop)
            {
                Line("");
                string stopped = Failure.Say("InstallWindow, the install stopped", stop);
                Line("STOP. " + stopped);
                why = stopped;
            }
            catch (Exception e)
            {
                // Anything else that went wrong is the end of this thread, and
                // an exception left to escape it ends the launcher with no
                // word. So it is said like a stop, in full in the log.
                Line("");
                string failed = Failure.Say("InstallWindow, the install", e);
                Line("STOP. " + failed);
                Log(e.ToString());
                why = failed;
            }
            finally
            {
                // The last line, with how long it all took (#4737).
                Log(InstallLog.Took(why == null, DateTime.UtcNow - logOpened));
                lock (logLock)
                {
                    logFile?.Dispose();
                    logFile = null;
                }
            }

            if (why == null)
            {
                Dispatcher.UIThread.Post(() => ShowInstalled(choice.Root));
                return;
            }
            Dispatcher.UIThread.Post(() => ShowStopped(why + "\n\n" + InstallLog.Where(log, written, Paths.LogFileFor(choice.Root))));
        }

        void ShowStopped(string why)
        {
            installing = false;
            finished = true;
            SetStage(Stage.Installing, true);
            bar.IsVisible = false;
            txtBody.IsVisible = true;
            txtBody.Text = why;
            txtStat.Text = "";
            btnClose.IsEnabled = true;
            btnClose.Content = "Close";
            btnGo.IsVisible = btnGo.IsEnabled = true;
            btnGo.Content = "Try again";
            btnCopyLog.IsVisible = btnSendLog.IsVisible = true;
            supportNote.IsVisible=true;
            btnClose.Focus(NavigationMethod.Tab);
        }

        // The final log lines are the next steps, not just progress (#5273).
        // Only closing the window gives the successful folder to startup.
        void ShowInstalled(string root)
        {
            installedRoot = root;
            installing = false;
            finished = true;
            SetStage(Stage.Installed);
            bar.IsIndeterminate = false;
            bar.Value = 1000;
            txtLog.IsVisible = false;
            middle.RowDefinitions[0].Height = new GridLength(1, GridUnitType.Star);
            middle.RowDefinitions[1].Height = GridLength.Auto;
            txtBody.Text = root;
            txtBody.IsVisible = true;
            followUp.Children.Clear();
            followUp.Children.Add(Caption("Next steps"));
            // InstallSteps records the actual post-install checks and their
            // next steps. Show those steps outside the optional log.
            foreach (string line in (txtLog.Text ?? "").Split('\n'))
            {
                string item = line.Trim();
                if (item.Length > 3 && char.IsDigit(item[0]) && item[1] == '.')
                    followUp.Children.Add(new TextBlock { Text = item, Foreground = B("Ink"), FontSize = S(13), TextWrapping = TextWrapping.Wrap });
            }
            followUp.IsVisible = true;
            btnGo.IsVisible = false;
            btnLog.IsVisible = btnCopyLog.IsVisible = true;
            btnSendLog.IsVisible = false;
            supportNote.IsVisible=false;
            btnLog.Content = "Show the log";
            txtStat.Text = "";
            btnClose.IsEnabled = true;
            btnClose.Content = "Close";
            btnClose.Focus(NavigationMethod.Tab);
        }

        /// <summary>When this run's log opened, for its last line (InstallLog.Took).</summary>
        DateTime logOpened;

        /// <summary>One line to the log file only, with the time it was said (InstallLog.Stamped, #4737).</summary>
        void Log(string s)
        {
            lock (logLock)
            {
                if (logFile != null) logFile.WriteLine(InstallLog.Stamped(DateTime.Now, s));
            }
        }

        /// <summary>One line from the install: to the log file and to the window.</summary>
        void Line(string s)
        {
            Log(s);
            string t = s.Trim();
            Dispatcher.UIThread.Post(() =>
            {
                txtLog.Text = (txtLog.Text ?? "") + s + "\n";
                txtLog.CaretIndex = txtLog.Text.Length;
                if (t.Trim('-').Length > 0 && stage == Stage.Installing && !finished) txtStat.Text = t;
                if (txtLog.IsVisible && stage == Stage.Installing && (Height < 620 || look.TextScale > 1.5))
                    Dispatcher.UIThread.Post(() => { if (txtLog.IsVisible) ShowFocused(txtLog); }, DispatcherPriority.Background);
            });
        }

        void Progress(double frac)
        {
            Dispatcher.UIThread.Post(() =>
            {
                if (frac < 0) { bar.IsIndeterminate = true; return; }
                bar.IsIndeterminate = false;
                bar.Value = frac * 1000;
            });
        }
    }
}
