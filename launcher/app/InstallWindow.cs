using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Avalonia;
using Avalonia.Animation;
using Avalonia.Automation;
using Avalonia.Automation.Peers;
using Avalonia.Automation.Provider;
using Avalonia.Controls;
using Avalonia.Controls.Chrome;
using Avalonia.Controls.Shapes;
using Avalonia.Input;
using Avalonia.Input.Platform;
using Avalonia.Interactivity;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Avalonia.Platform.Storage;
using Avalonia.Styling;
using Avalonia.Threading;
using Path = System.IO.Path;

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
    /// The window is four steps, drawn as a leather spine with a wax seal for
    /// each beside a parchment page (round seven, Patrick, 18 Dec 2026):
    /// Choices, the drive, starting on Skyrim's (issue #473), and
    /// Thornswood's own Skyrim folder (#906); Ready, what was chosen and the
    /// four boxes that lock Install (#1009); Installing, the steps of
    /// InstallSteps as they run, on a thread of their own, with the bar on the
    /// bytes copied, or why it stopped; and Installed, what was checked and
    /// what comes next. Every line the steps say is behind Show the log and in
    /// Profile\setup-log.txt, and their bookkeeping is in that file only
    /// (#4738). Its colours are in Themes.cs (SetupColours), so
    /// it holds none of its own.
    /// </summary>
    sealed class InstallWindow : Window
    {
        const string Title_ = InstallPlace.SetupName;
        const string Serif = "Constantia, Georgia", Mono = "Cascadia Mono, Consolas";
        const string ServerBuild = "1.6.1170";

        readonly TaskCompletionSource<string> done = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);

        /// <summary>The install folder once it is installed; null when closed without one.</summary>
        public Task<string> Done { get { return done.Task; } }

        TextBlock txtBody, txtPercent, txtRunning, txtLeft, txtFiles, txtRoot, txtEarlier, txtRoom, txtSkyrim, txtOwn, txtVortex, txtTicked, txtStat;
        TextBlock txtWhy, txtWhere, txtNothing, txtSent, stepKicker, stepTitle;
        TextBlock[] stepNames;
        Border[] seals;
        CardGrid driveRow;
        Border warnBox, ownWarn, stopBox;
        StackPanel choicesPanel, readyPanel, installingPanel, body, followUp, stepPath, vortexBox, partList;
        Grid book, boxLayer, titleBar, readyRows;
        Border spine, head, foot;
        ScrollViewer page;
        WrapPanel logRow;
        TextBox txtLog;
        ProgressBar bar;
        Button btnGo, btnClose, btnBack, btnPick, btnVortexPick, btnVortexForget, btnLog, btnCopyLog, btnCopyStop, btnSendLog, btnAgain, btnMinimise, btnShut;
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
        // The folder Vortex deploys Thornswood into when it already does
        // (OwnGame.VortexFolderAtInstall), and the Steam copy's build, or "".
        readonly string vortexFound = "", steamBuild;

        // What Windows asks of the window's look (#4409), and the frame the
        // window's own scroll viewer holds.
        readonly SystemLook look;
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
        const double MiddleAtLeast = 170;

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
            Height = 660;
            MinWidth = 560;
            MinHeight = 520;
            CanResize = true;
            // Its own title bar, the page's (TitleBar), as the launcher's own
            // window has: Windows still draws the edge, moves it by the bar
            // and sizes it.
            WindowDecorations = WindowDecorations.BorderOnly;
            ExtendClientAreaToDecorationsHint = true;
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
                vortexFound = OwnGame.VortexFolderAtInstall();
                skyrimPath = InstallPlace.SkyrimForInstall(Steam.SkyrimPath(), vortexFound, Steam.IsSkyrimCopy, out skyrimDrive);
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

            Checks.AddressLibraryFile(skyrimPath, out steamBuild);

            Content = Build();
            Background = B("Bg");
            // What Avalonia draws under the window when it cannot see through
            // it: the same ground, so no other colour is ever behind it (#4409).
            TransparencyBackgroundFallback = Background;

            if (fixture == null) BuildDrives();
            SetRoot(installRoot);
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
                    Surface = "Vellum", Edge = "VellumMuted", Head = "VellumInk", Text = "VellumInk", Muted = "VellumMuted", Veil = "VellumDeep",
                    Primary = look.HighContrast ? "Seal" : "LeatherHi", PrimaryInk = look.HighContrast ? "SealInk" : "Gilt",
                    Button = "Card", ButtonInk = "Ink", ButtonEdge = "Line",
                    Ring = false, Scale = look.TextScale
                });
            };
            Closing += OnClosing;
            Closed += delegate
            {
                clock.Stop();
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
            // The page is parchment, so the names the stock controls and the
            // boxes read are the page's: light ground, brown ink, a brown mark
            // round what has the keyboard.
            foreach (var pair in new (string, string)[] {
                ("Panel", "Vellum"), ("Card", "Vellum"), ("CardHover", "VellumDeep"), ("Deep", "VellumDeep"),
                ("Ink", "VellumInk"), ("Muted", "VellumMuted"), ("Faint", "VellumMuted"),
                ("Line", "VellumMuted"), ("Accent", "Seal"), ("AccentInk", "SealInk"),
                ("Warn", "VellumBad"), ("Bad", "VellumBad"), ("Ok", "VellumOk"),
                ("TextControlBorderBrushFocused", "VellumInk"), ("TextControlBackgroundFocused", "VellumLit"), ("TextControlBackgroundPointerOver", "VellumLit"),
                ("TextControlForegroundFocused", "VellumInk"), ("TextControlForegroundPointerOver", "VellumInk"), ("TextControlPlaceholderForegroundFocused", "VellumMuted"), ("TextControlPlaceholderForeground", "VellumMuted"), ("SystemControlFocusVisualPrimaryBrush", "VellumInk"),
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

        /// <summary>One of the window's colours by name, for a gradient or a shadow.</summary>
        Color Tone(string name) { return ((ISolidColorBrush)B(name)).Color; }

        /// <summary>From one colour to another, top to bottom or left to right; in a contrast theme the second, flat.</summary>
        IBrush Fade(string from, string to, bool across = false)
        {
            if (look.HighContrast) return B(to);
            return new LinearGradientBrush
            {
                StartPoint = new RelativePoint(0, 0, RelativeUnit.Relative),
                EndPoint = across ? new RelativePoint(1, 0, RelativeUnit.Relative) : new RelativePoint(0, 1, RelativeUnit.Relative),
                GradientStops = new GradientStops { new GradientStop(Tone(from), 0), new GradientStop(Tone(to), 1) }
            };
        }

        /// <summary>From one colour at <paramref name="x"/>, <paramref name="y"/> out to another; in a contrast theme one colour, flat.</summary>
        IBrush Glow(string middle, double hold, string edge, double x, double y, string flat)
        {
            if (look.HighContrast) return B(flat);
            return new RadialGradientBrush
            {
                Center = new RelativePoint(x, y, RelativeUnit.Relative),
                GradientOrigin = new RelativePoint(x, y, RelativeUnit.Relative),
                RadiusX = new RelativeScalar(0.75, RelativeUnit.Relative),
                RadiusY = new RelativeScalar(0.75, RelativeUnit.Relative),
                GradientStops = new GradientStops { new GradientStop(Tone(middle), hold), new GradientStop(Tone(edge), 1) }
            };
        }

        IBrush VellumSurface() { return Glow("Vellum", 0.55, "VellumDeep", 0.5, 0.4, "Vellum"); }
        IBrush WaxSurface() { return Glow("SealHi", 0, "Seal", 0.4, 0.35, "Seal"); }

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

            // The page's head: which step this is, its name, and a rule with
            // the seal's red in the middle.
            var names = new StackPanel { Spacing = 4 };
            stepKicker = new CapsText { Foreground = B("Seal"), FontSize = S(12), FontFamily = new FontFamily(Serif), LetterSpacing = S(2.9), TextWrapping = TextWrapping.Wrap };
            stepTitle = new TextBlock { Foreground = B("VellumInk"), FontSize = S(32), FontFamily = new FontFamily(Serif), TextWrapping = TextWrapping.Wrap };
            var ornament = new Grid { ColumnDefinitions = new ColumnDefinitions("*,Auto,*"), Width = 180, HorizontalAlignment = HorizontalAlignment.Left, Margin = new Thickness(0, 6, 0, 0) };
            var leftRule = new Border { Height = 1, Background = B("VellumMuted"), VerticalAlignment = VerticalAlignment.Center };
            var diamond = new Border { Width = 7, Height = 7, Margin = new Thickness(9, 2), Background = B("Seal"), RenderTransform = new RotateTransform(45) };
            var rightRule = new Border { Height = 1, Background = B("VellumMuted"), VerticalAlignment = VerticalAlignment.Center };
            Grid.SetColumn(diamond, 1); Grid.SetColumn(rightRule, 2);
            ornament.Children.Add(leftRule); ornament.Children.Add(diamond); ornament.Children.Add(rightRule);
            names.Children.Add(stepKicker);
            names.Children.Add(stepTitle);
            names.Children.Add(ornament);
            head = new Border { Child = names };
            outer.Children.Add(head);

            // The middle: the step, the log's two buttons, the log, and the
            // line the install is on. The step scrolls. On a short screen, or
            // once a warning wraps to three lines, the boxes ran off the bottom
            // of a window that could not be scrolled.
            middle = new Grid { RowDefinitions = new RowDefinitions("*,Auto,Auto,Auto") };
            body = new StackPanel { Spacing = 16 };
            BuildInstalling();
            BuildStopped();
            BuildChoices();
            BuildReady();
            followUp = new StackPanel { Spacing = 12, IsVisible = false };
            body.Children.Add(installingPanel);
            body.Children.Add(stopBox);
            body.Children.Add(choicesPanel);
            body.Children.Add(readyPanel);
            body.Children.Add(followUp);
            page = new ScrollViewer { VerticalScrollBarVisibility = Avalonia.Controls.Primitives.ScrollBarVisibility.Auto, HorizontalScrollBarVisibility = Avalonia.Controls.Primitives.ScrollBarVisibility.Disabled, Padding = new Thickness(0, 0, 8, 0), Content = body };
            middle.Children.Add(new AtMost { Most = S(MiddleAtLeast), Child = page });

            logRow = new WrapPanel { Margin = new Thickness(0, 12, 0, 0), IsVisible = false };
            btnLog = SmallButton("Show the log");
            btnLog.Margin = new Thickness(0, 0, 8, 4);
            btnLog.Click += delegate { ToggleLog(); };
            btnCopyLog = SmallButton("Copy the log");
            btnCopyLog.Margin = new Thickness(0, 0, 8, 4);
            btnCopyLog.IsVisible = false;
            btnCopyLog.Click += async delegate { await CopyLog(); };
            logRow.Children.Add(btnLog);
            logRow.Children.Add(btnCopyLog);
            Grid.SetRow(logRow, 1);
            middle.Children.Add(logRow);

            // What the install says takes the room the window has left, and
            // scrolls itself to its newest line (ToggleLog, #4754). It sat
            // under the text in the same scroll viewer, 330 high whatever the
            // window: at the usual size only its oldest lines were in sight
            // and the line being written was below them, at the smallest size
            // none of it was, and in a tall window it did not grow.
            txtLog = new TextBox
            {
                Margin = new Thickness(0, 6, 0, 0), IsVisible = false, IsReadOnly = true,
                TextWrapping = TextWrapping.Wrap, FontFamily = new FontFamily(Mono), FontSize = S(12), CornerRadius = new CornerRadius(5),
                Padding = new Thickness(12, 10), Background = B(look.HighContrast ? "Deep" : "Leather"), Foreground = B(look.HighContrast ? "Ink" : "Gilt"),
                BorderBrush = B(look.HighContrast ? "Line" : "Leather"), BorderThickness = new Thickness(2),
            };
            // Dark whether or not the pointer or the keyboard is on it; with
            // the keyboard on it, its edge is the seal's red.
            if (!look.HighContrast)
                foreach (string state in new[] { "PointerOver", "Focused" })
                {
                    txtLog.Resources["TextControlBackground" + state] = B("Leather");
                    txtLog.Resources["TextControlForeground" + state] = B("Gilt");
                    txtLog.Resources["TextControlBorderBrush" + state] = B(state == "Focused" ? "Seal" : "Leather");
                }
            // A screen reader names the log by what it is, not by nothing
            // (#4693).
            AutomationProperties.SetName(txtLog, "What the install says");
            // Measured like the step above it: the window does not grow to
            // hold all of the log, and the log is given the height it is
            // shown in, so it scrolls itself to its newest line.
            var logRoom = new AtMost { Most = S(LogAtLeast), Child = txtLog };
            Grid.SetRow(logRoom, 2);
            middle.Children.Add(logRoom);

            txtStat = new TextBlock { Foreground = B("VellumMuted"), FontSize = S(12), FontFamily = new FontFamily(Mono), Margin = new Thickness(0, 8, 0, 8), TextWrapping = TextWrapping.Wrap };
            // The status line is a live region: each new line of the install
            // is said when it comes, without moving focus. With it off, as
            // Avalonia leaves every control, Windows is told nothing changed
            // (#4693).
            AutomationProperties.SetLiveSetting(txtStat, AutomationLiveSetting.Polite);
            Grid.SetRow(txtStat, 3);
            middle.Children.Add(txtStat);
            Grid.SetRow(middle, 1);
            outer.Children.Add(middle);

            var buttons = new WrapPanel { HorizontalAlignment = HorizontalAlignment.Right };
            btnClose = BigButton("Not now", "quiet");
            btnClose.Click += delegate { NotNowOrClose(); };
            btnBack = BigButton("Back", "quiet");
            btnBack.Click += delegate { ShowChoices(); };
            btnGo = BigButton("Next", "main");
            btnGo.IsEnabled = false;
            btnGo.Click += delegate { Advance(); };
            buttons.Children.Add(btnClose);
            buttons.Children.Add(btnBack);
            buttons.Children.Add(btnGo);
            foot = new Border { BorderBrush = B("VellumLine"), BorderThickness = new Thickness(0, 1, 0, 0), Child = buttons };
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
            var host = new Grid { Background = B("Vellum") };
            // The title bar comes after the page, so the first control the
            // keyboard reaches is the page's (#4459).
            host.Children.Add(whole);
            host.Children.Add(BuildTitleBar());
            host.Children.Add(boxLayer);
            UpdateBookLayout();
            return host;
        }

        /// <summary>
        /// The strip across the top Windows moves the window by, with minimise
        /// and close at its right, as in the launcher's own window.
        /// </summary>
        Grid BuildTitleBar()
        {
            titleBar = new Grid { Height = TitleBarHeight, VerticalAlignment = VerticalAlignment.Top, Margin = new Thickness(0, 1, 1, 0), Background = Brushes.Transparent, ColumnDefinitions = new ColumnDefinitions("*,Auto,Auto") };
            WindowDecorationProperties.SetElementRole(titleBar, WindowDecorationsElementRole.TitleBar);
            btnMinimise = BarButton("M 0,5 H 10", "Minimise", 1);
            btnMinimise.Click += delegate { WindowState = WindowState.Minimized; };
            btnShut = BarButton("M 0,0 L 10,10 M 10,0 L 0,10", "Close", 2);
            btnShut.Click += delegate { if (btnClose.IsEnabled) NotNowOrClose(); };
            return titleBar;
        }

        /// <summary>Taller at a larger Windows text size, as its two signs are.</summary>
        double TitleBarHeight => Math.Round(Math.Max(30, S(17)));

        // The signs are drawn, not typed: a typed one comes out of whichever font
        // on the PC has it, each with its own height, and Windows' own was
        // taller than the strip at 225% text.
        Button BarButton(string sign, string name, int column)
        {
            var mark = new Avalonia.Controls.Shapes.Path
            {
                Data = StreamGeometry.Parse(sign), StrokeThickness = 1.3, Width = 10, Height = 10, Stretch = Stretch.None, RenderTransform = new ScaleTransform(S(9) / 10, S(9) / 10),
                HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
            };
            var b = new Button
            {
                Content = mark, Width = 40, Height = TitleBarHeight, Padding = new Thickness(0), CornerRadius = new CornerRadius(0), BorderThickness = new Thickness(0),
                HorizontalContentAlignment = HorizontalAlignment.Center, VerticalContentAlignment = VerticalAlignment.Center,
            };
            mark.Bind(Avalonia.Controls.Shapes.Shape.StrokeProperty, b.GetObservable(ForegroundProperty));
            if (look.TextScale > 1.25) b.Width = 56;
            Paint(b, "bar");
            AutomationProperties.SetName(b, name);
            WindowDecorationProperties.SetElementRole(b, WindowDecorationsElementRole.User);
            Grid.SetColumn(b, column);
            titleBar.Children.Add(b);
            return b;
        }

        // ------------------------------------------------- the four steps' pages

        /// <summary>
        /// Choices: the folder and the drives, the Steam copy found, and
        /// Thornswood's own Skyrim folder. Values and controls only; the red
        /// boxes show when something is wrong.
        /// </summary>
        void BuildChoices()
        {
            choicesPanel = new StackPanel { Spacing = 16 };

            var root = new StackPanel { Spacing = 8 };
            root.Children.Add(Heading("Install to"));
            var rootHead = new Grid { ColumnDefinitions = new ColumnDefinitions("*,Auto") };
            // The folder wraps rather than trailing off in dots, so at a large
            // Windows text size the whole of it is still there to read (#4409).
            txtRoot = new TextBlock { Foreground = B("VellumInk"), FontSize = S(14), FontFamily = new FontFamily(Mono), TextWrapping = TextWrapping.Wrap, VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(0, 0, 10, 0) };
            rootHead.Children.Add(txtRoot);
            btnPick = SmallButton("Another folder");
            btnPick.VerticalAlignment = VerticalAlignment.Center;
            btnPick.Click += async delegate { await PickFolder(); };
            Grid.SetColumn(btnPick, 1);
            rootHead.Children.Add(btnPick);
            root.Children.Add(rootHead);
            driveRow = new CardGrid { MinCard = S(136), Gap = 8 };
            root.Children.Add(driveRow);
            txtSkyrim = Warning();
            txtRoom = Warning();
            txtEarlier = Warning();
            var warnings = new StackPanel { Spacing = 4 };
            warnings.Children.Add(txtSkyrim);
            warnings.Children.Add(txtRoom);
            warnings.Children.Add(txtEarlier);
            warnBox = WarnBox(warnings);
            root.Children.Add(warnBox);
            choicesPanel.Children.Add(root);

            var sky = new StackPanel { Spacing = 8 };
            sky.Children.Add(Heading("Skyrim"));
            Grid rows = Rows();
            Row(rows, "Steam copy", skyrimPath.Length == 0 ? "Not found" : skyrimPath, true);
            if (steamBuild.Length > 0)
            {
                bool server = steamBuild == ServerBuild;
                var value = new WrapPanel();
                value.Children.Add(new TextBlock { Text = steamBuild, FontSize = S(13), Foreground = B(server ? "VellumOk" : "VellumInk"), FontWeight = server ? FontWeight.SemiBold : FontWeight.Normal, VerticalAlignment = VerticalAlignment.Center });
                if (!server)
                    value.Children.Add(new Border
                    {
                        Background = B("Seal"), CornerRadius = new CornerRadius(3), Padding = new Thickness(7, 1), Margin = new Thickness(8, 0, 0, 0),
                        Child = new TextBlock { Text = "Downgrade later", FontSize = S(12), FontWeight = FontWeight.SemiBold, Foreground = B("SealInk") },
                    });
                Row(rows, "Build", value);
            }
            sky.Children.Add(rows);
            choicesPanel.Children.Add(sky);

            // Thornswood's own Skyrim folder, offered here as well as in the
            // launcher's Settings, Maintenance (issue #906), in that panel's
            // own words, so the two say the same thing. The box starts ticked
            // (Patrick, 12 Nov): the own folder is the default for everyone.
            var own = new StackPanel { Spacing = 8 };
            own.Children.Add(Heading("Own Skyrim folder"));
            chkOwn = Box("Give Thornswood a Skyrim folder of its own", new Thickness(0));
            chkOwn.IsChecked = true;
            chkOwn.IsCheckedChanged += delegate { SayRoom(); SayOwnGame(); SayWarnings(); Gate(); };
            own.Children.Add(chkOwn);
            vortexBox = new StackPanel { Spacing = 8 };
            Grid vortexRows = Rows();
            txtVortex = Row(vortexRows, "Vortex's folder", "", true);
            vortexBox.Children.Add(vortexRows);
            // A wrap panel, so at a large text size the second button goes
            // under the first rather than off the side of the page (#4409).
            var vortexRow = new WrapPanel();
            btnVortexPick = SmallButton("Choose Vortex's folder");
            btnVortexPick.Margin = new Thickness(0, 0, 8, 4);
            btnVortexPick.Click += async delegate { await PickVortexFolder(); };
            btnVortexForget = SmallButton("Forget it");
            btnVortexForget.Margin = new Thickness(0, 0, 0, 4);
            AutomationProperties.SetName(btnVortexForget, "Forget the chosen folder");
            btnVortexForget.Click += delegate { vortexGame = ""; SayOwnGame(); };
            vortexRow.Children.Add(btnVortexPick);
            vortexRow.Children.Add(btnVortexForget);
            vortexBox.Children.Add(vortexRow);
            own.Children.Add(vortexBox);
            txtOwn = Warning();
            ownWarn = WarnBox(txtOwn);
            own.Children.Add(ownWarn);
            choicesPanel.Children.Add(own);
        }

        /// <summary>
        /// Ready: what was chosen, and the four boxes. Install stays off until
        /// all four are ticked (issue #1009 added the three pages). Each link
        /// opens that page on the site in the browser, so what a person reads
        /// is the current text and never a copy in here that goes stale. The
        /// link sits beside its box, not inside it, so opening the page does
        /// not tick it.
        /// </summary>
        void BuildReady()
        {
            readyPanel = new StackPanel { Spacing = 16, IsVisible = false };
            var summary = new StackPanel { Spacing = 8 };
            summary.Children.Add(Heading("Installing"));
            readyRows = Rows();
            summary.Children.Add(readyRows);
            readyPanel.Children.Add(summary);

            var boxes = new StackPanel { Spacing = 2 };
            boxes.Children.Add(Heading("Before you install"));
            chkAge = Box(InstallAgreements.AgeWords, new Thickness(0, 6, 0, 0));
            chkAge.IsCheckedChanged += delegate { Gate(); };
            boxes.Children.Add(chkAge);
            agree = new CheckBox[InstallAgreements.Pages.Length];
            string[] linkWords = { "Read them", "Read it", "Read them" };
            for (int i = 0; i < agree.Length; i++)
            {
                string site = InstallAgreements.Pages[i];
                var row = new Grid { ColumnDefinitions = new ColumnDefinitions("*,Auto") };
                agree[i] = Box(InstallAgreements.Words[i], new Thickness(0));
                agree[i].VerticalAlignment = VerticalAlignment.Center;
                agree[i].IsCheckedChanged += delegate { Gate(); };
                row.Children.Add(agree[i]);
                var link = new HyperlinkButton
                {
                    Content = new TextBlock { Text = linkWords[i], FontSize = S(13), Foreground = B("Seal"), TextDecorations = TextDecorations.Underline },
                    Foreground = B("Seal"), Padding = new Thickness(4, 2, 0, 2), Margin = new Thickness(14, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center,
                };
                ToolTip.SetTip(link, "Opens thornswood.net/" + site + " in your browser");
                AutomationProperties.SetName(link, InstallAgreements.LinkNames[i]);
                link.Click += delegate { OpenPage(InstallAgreements.Site + "/" + site); };
                Grid.SetColumn(link, 1);
                row.Children.Add(link);
                boxes.Children.Add(row);
            }
            txtTicked = Small(new Thickness(0));
            boxes.Children.Add(txtTicked);
            readyPanel.Children.Add(boxes);
        }

        /// <summary>Installing: the step it is on, the bar, the clock and the files, and the parts one under another.</summary>
        void BuildInstalling()
        {
            installingPanel = new StackPanel { Spacing = 12, IsVisible = false };
            var now = new Grid { ColumnDefinitions = new ColumnDefinitions("*,Auto") };
            txtBody = new TextBlock { Foreground = B("VellumInk"), FontSize = S(14), TextWrapping = TextWrapping.Wrap };
            txtPercent = new TextBlock { Foreground = B("VellumInk"), FontSize = S(13), FontFamily = new FontFamily(Mono), VerticalAlignment = VerticalAlignment.Bottom, Margin = new Thickness(12, 0, 0, 0) };
            Grid.SetColumn(txtPercent, 1);
            now.Children.Add(txtBody);
            now.Children.Add(txtPercent);
            installingPanel.Children.Add(now);
            // The bar has an edge in a contrast theme, where its empty track is
            // the window's own colour, and grows with the text (#4409).
            bar = new ProgressBar { Height = S(10), MinHeight = S(10), MinWidth = 0, Minimum = 0, Maximum = 1000, CornerRadius = new CornerRadius(S(5)), Foreground = Fade("SealHi", "Seal", true), Background = B(look.HighContrast ? "Deep" : "VellumLine"), BorderBrush = B("Line"), BorderThickness = new Thickness(look.HighContrast ? 1 : 0) };
            AutomationProperties.SetName(bar, "Install progress");
            installingPanel.Children.Add(bar);
            var times = new WrapPanel();
            txtRunning = Small(new Thickness(0, 0, 18, 0));
            txtLeft = Small(new Thickness(0, 0, 18, 0));
            txtFiles = Small(new Thickness(0));
            times.Children.Add(txtRunning);
            times.Children.Add(txtLeft);
            times.Children.Add(txtFiles);
            installingPanel.Children.Add(times);
            partList = new StackPanel { Spacing = 6 };
            installingPanel.Children.Add(partList);
            // The ring on the part it is on goes round.
            Styles.Add(new Style(x => x.OfType<Arc>().Class("turning"))
            {
                Animations =
                {
                    new Avalonia.Animation.Animation
                    {
                        Duration = TimeSpan.FromSeconds(0.9), IterationCount = IterationCount.Infinite,
                        Children =
                        {
                            new KeyFrame { Cue = new Cue(0), Setters = { new Setter(RotateTransform.AngleProperty, 0.0) } },
                            new KeyFrame { Cue = new Cue(1), Setters = { new Setter(RotateTransform.AngleProperty, 360.0) } },
                        }
                    }
                }
            });
        }

        /// <summary>Stopped: why, where the log is, and the three things to do about it.</summary>
        void BuildStopped()
        {
            txtWhy = new TextBlock { Foreground = B("VellumInk"), FontSize = S(14), LineHeight = S(20), TextWrapping = TextWrapping.Wrap };
            txtNothing = Small(new Thickness(0));
            txtWhere = Small(new Thickness(0));
            var row = new WrapPanel();
            btnAgain = BigButton("Try again", "main");
            btnAgain.Margin = new Thickness(0, 0, 8, 4);
            btnAgain.Click += delegate { Start(); };
            btnSendLog = BigButton("Send the log to staff", "seal");
            btnSendLog.Margin = new Thickness(0, 0, 8, 4);
            btnSendLog.Click += async delegate { await SendLog(); };
            btnCopyStop = SmallButton("Copy the log");
            btnCopyStop.Margin = new Thickness(0, 0, 0, 4);
            btnCopyStop.VerticalAlignment = VerticalAlignment.Center;
            btnCopyStop.Click += async delegate { await CopyLog(); };
            row.Children.Add(btnAgain);
            row.Children.Add(btnSendLog);
            row.Children.Add(btnCopyStop);
            txtSent = new TextBlock { FontSize = S(13), Foreground = B("VellumInk"), TextWrapping = TextWrapping.Wrap, IsVisible = false };
            AutomationProperties.SetLiveSetting(txtSent, AutomationLiveSetting.Polite);
            var stack = new StackPanel { Spacing = 10 };
            stack.Children.Add(txtWhy);
            stack.Children.Add(txtNothing);
            stack.Children.Add(txtWhere);
            stack.Children.Add(row);
            stack.Children.Add(txtSent);
            stopBox = WarnBox(stack);
            stopBox.Padding = new Thickness(16, 14);
        }

        /// <summary>
        /// The leather spine: the logo, the name, a seal for each step with its
        /// name, and the version. It is there while the window is wide enough
        /// (UpdateBookLayout); the page's own head says the step without it.
        /// </summary>
        Border BuildSpine()
        {
            var rail = new Grid { RowDefinitions = new RowDefinitions("Auto,*,Auto"), Margin = new Thickness(20, 26, 20, 22) };
            var brand = new StackPanel { HorizontalAlignment = HorizontalAlignment.Center, Spacing = 8 };
            Bitmap logo = Emblem();
            if (logo != null) brand.Children.Add(new Border { Width = 96, Height = 96, CornerRadius = new CornerRadius(48), ClipToBounds = true, HorizontalAlignment = HorizontalAlignment.Center, Child = new Image { Source = logo } });
            brand.Children.Add(new CapsText { Text = "Thornswood", FontFamily = new FontFamily(Serif), FontSize = S(17), LetterSpacing = S(2.8), Foreground = B("Gilt"), HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(2, 0, 0, 0) });
            brand.Children.Add(new CapsText { Text = "Setup", FontSize = S(12), LetterSpacing = S(2.2), Foreground = B("GiltMuted"), HorizontalAlignment = HorizontalAlignment.Center });
            rail.Children.Add(brand);
            stepPath = new StackPanel { Margin = new Thickness(4, 26, 0, 0) };
            seals = new Border[4];
            stepNames = new TextBlock[4];
            for (int i = 0; i < seals.Length; i++)
            {
                var row = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 12 };
                var numeral = new TextBlock { Text = Numerals[i], FontSize = S(14), FontWeight = FontWeight.SemiBold, FontFamily = new FontFamily(Serif), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
                double size = Math.Max(38, S(29));
                seals[i] = new Border { Width = size, Height = size, CornerRadius = new CornerRadius(size / 2), BorderThickness = new Thickness(1), Child = numeral };
                stepNames[i] = new TextBlock { Text = ((Stage)i).ToString(), FontFamily = new FontFamily(Serif), FontSize = S(15), VerticalAlignment = VerticalAlignment.Center };
                row.Children.Add(seals[i]);
                row.Children.Add(stepNames[i]);
                stepPath.Children.Add(row);
                if (i + 1 < seals.Length)
                {
                    var stitch = new StackPanel { Spacing = 3, HorizontalAlignment = HorizontalAlignment.Left, Margin = new Thickness(size / 2 - 1, 4, 0, 4) };
                    for (int dot = 0; dot < 3; dot++)
                        stitch.Children.Add(new Border { Width = 2, Height = 2, CornerRadius = new CornerRadius(1), Background = B("GiltMuted") });
                    stepPath.Children.Add(stitch);
                }
            }
            Grid.SetRow(stepPath, 1);
            rail.Children.Add(stepPath);
            var version = new TextBlock { Text = "Setup " + Updater.Version, FontSize = S(12), Foreground = B("GiltMuted"), TextWrapping = TextWrapping.Wrap };
            Grid.SetRow(version, 2);
            rail.Children.Add(version);
            // The stitching round the edge of the leather.
            var stitching = new Rectangle { Stroke = B("GiltMuted"), StrokeThickness = 1, StrokeDashArray = new Avalonia.Collections.AvaloniaList<double> { 4, 3 }, RadiusX = 6, RadiusY = 6, Margin = new Thickness(10), IsHitTestVisible = false };
            if (!look.HighContrast) stitching.Opacity = 0.45;
            var both = new Panel();
            both.Children.Add(stitching);
            both.Children.Add(rail);
            return new Border { Background = Fade("LeatherHi", "Leather"), Child = both };
        }

        static readonly string[] Numerals = { "I", "II", "III", "IV" };

        /// <summary>
        /// The spine goes when the window is narrow or the text is large, and
        /// the page then starts under the title bar rather than behind it,
        /// since that is when the window can scroll as a whole.
        /// </summary>
        void UpdateBookLayout()
        {
            if (book == null) return;
            bool compact = Width < 780 || look.TextScale > 1.25;
            spine.IsVisible = !compact;
            book.ColumnDefinitions[0].Width = new GridLength(compact ? 0 : 220);
            whole.Margin = new Thickness(0, compact ? TitleBarHeight : 0, 0, 0);
            double side = compact ? 24 : 40;
            frame.BorderThickness = new Thickness(compact ? 0 : 1);
            // Why it stopped comes before the parts where both do not fit.
            body.Children.Move(body.Children.IndexOf(stopBox), compact ? 0 : 1);
            head.Padding = new Thickness(side, compact ? 6 : 28, side, 6);
            middle.Margin = new Thickness(side, 12, Math.Max(0, side - 8), 0);
            logRow.Margin = new Thickness(0, 12, 8, 0);
            txtLog.Margin = new Thickness(0, 6, 8, 0);
            foot.Padding = new Thickness(side, 12, side, 12);
        }

        // ------------------------------------------------------- its small parts

        /// <summary>A part of the page's heading, in capitals, with a hairline to the edge while there is room for one.</summary>
        Control Heading(string text)
        {
            var words = new CapsText { Text = text, Foreground = B("VellumMuted"), FontSize = S(13), FontFamily = new FontFamily(Serif), LetterSpacing = S(2), TextWrapping = TextWrapping.Wrap };
            if (look.TextScale > 1.25) return words;
            var g = new Grid { ColumnDefinitions = new ColumnDefinitions("Auto,*") };
            g.Children.Add(words);
            var rule = new Border { Height = 1, Background = B("VellumLine"), VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(10, 0, 0, 0) };
            Grid.SetColumn(rule, 1);
            g.Children.Add(rule);
            return g;
        }

        TextBlock Small(Thickness margin)
        {
            return new TextBlock { Foreground = B("VellumMuted"), FontSize = S(12.5), TextWrapping = TextWrapping.Wrap, Margin = margin };
        }

        TextBlock Warning()
        {
            return new TextBlock { Foreground = B("VellumBad"), FontSize = S(13), LineHeight = S(18), TextWrapping = TextWrapping.Wrap };
        }

        Border WarnBox(Control child)
        {
            return new Border { Background = B("VellumWarn"), BorderBrush = B("VellumBad"), BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(5), Padding = new Thickness(12, 8), Child = child, IsVisible = false };
        }

        /// <summary>Rows of a name and its value, one under another.</summary>
        Grid Rows()
        {
            return new Grid { ColumnDefinitions = new ColumnDefinitions { new ColumnDefinition(new GridLength(Math.Min(S(130), 200))), new ColumnDefinition(1, GridUnitType.Star) } };
        }

        TextBlock Row(Grid rows, string name, string value, bool mono = false)
        {
            var words = new TextBlock { Text = value, Foreground = B("VellumInk"), FontSize = S(mono ? 12.5 : 13), TextWrapping = TextWrapping.Wrap, VerticalAlignment = VerticalAlignment.Center };
            if (mono) words.FontFamily = new FontFamily(Mono);
            Row(rows, name, words);
            return words;
        }

        void Row(Grid rows, string name, Control value)
        {
            int at = rows.RowDefinitions.Count;
            rows.RowDefinitions.Add(new RowDefinition(GridLength.Auto));
            var label = new TextBlock { Text = name, Foreground = B("VellumMuted"), FontSize = S(13), TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 3, 14, 3) };
            value.Margin = new Thickness(0, 3);
            Grid.SetRow(label, at);
            Grid.SetRow(value, at);
            Grid.SetColumn(value, 1);
            rows.Children.Add(label);
            rows.Children.Add(value);
        }

        Button SmallButton(string text)
        {
            var b = new Button { Content = text, Padding = new Thickness(11, 4), MinHeight = 27, FontSize = S(12.5), CornerRadius = new CornerRadius(5), BorderThickness = new Thickness(1), Cursor = new Cursor(StandardCursorType.Hand) };
            Paint(b, "quiet");
            return b;
        }

        Button BigButton(string text, string style)
        {
            var b = new Button { Content = text, Padding = new Thickness(16, 6), MinHeight = 32, FontSize = S(13), CornerRadius = new CornerRadius(5), BorderThickness = new Thickness(1), Margin = new Thickness(10, 2, 0, 2), Cursor = new Cursor(StandardCursorType.Hand) };
            Paint(b, style);
            return b;
        }

        /// <summary>
        /// A button's colours, and the same ones hovered, pressed and off:
        /// "main", the dark leather one that goes on; "seal", in wax; "drive"
        /// and "chosen", a drive's card; "bar", in the title bar; anything else
        /// the page's own ink on the page. Off, it is the same button fainter.
        /// In a contrast theme the theme says how each state looks.
        /// </summary>
        void Paint(Button b, string style)
        {
            bool main = style == "main", seal = style == "seal";
            if (look.HighContrast)
            {
                b.Background = B(main || seal ? "Accent" : "Card");
                b.Foreground = B(main || seal ? "AccentInk" : "Ink");
                b.BorderBrush = B(main || seal || style == "chosen" ? "Accent" : "Line");
                b.BorderThickness = new Thickness(style == "bar" ? 0 : style == "chosen" ? 2 : 1);
                return;
            }
            IBrush ground = main ? Fade("LeatherHi", "Leather") : seal ? WaxSurface() : style == "drive" ? B("VellumCard") : style == "chosen" ? B("VellumLit") : Brushes.Transparent;
            IBrush over = main ? B("LeatherHi") : seal ? B("SealHi") : style == "drive" || style == "chosen" ? B("VellumLit") : B("VellumDeep");
            IBrush ink = main ? B("Gilt") : seal ? B("SealInk") : B(style == "bar" ? "VellumMuted" : "VellumInk");
            IBrush edge = main ? B("Leather") : seal ? B("SealDeep") : style == "chosen" ? B("Seal") : style == "drive" ? B("VellumLine") : B("VellumMuted");
            b.Background = ground;
            b.Foreground = ink;
            b.BorderBrush = edge;
            if (style == "drive" || style == "chosen") b.BorderThickness = new Thickness(2);
            foreach (string state in new[] { "PointerOver", "Pressed", "Disabled" })
            {
                b.Resources["ButtonBackground" + state] = state == "Disabled" ? ground : over;
                b.Resources["ButtonForeground" + state] = ink;
                b.Resources["ButtonBorderBrush" + state] = edge;
            }
            if (b.Classes.Contains("faint")) return;
            b.Classes.Add("faint");
            b.Bind(OpacityProperty, b.GetObservable(IsEffectivelyEnabledProperty, on => on ? 1.0 : 0.5));
        }

        CheckBox Box(string words, Thickness margin)
        {
            return new CheckBox
            {
                Margin = margin, Padding = new Thickness(8, 0, 0, 0), MinHeight = 0, Foreground = B("Ink"), IsChecked = false,
                Content = new TextBlock { Text = words, Foreground = B("Ink"), FontSize = S(13.5), LineHeight = S(19), TextWrapping = TextWrapping.Wrap },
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
                    AddDrive(d.Name, -1);
                    continue;
                }
                if (!InstallPlace.Offered(d.Name, d.DriveType, d.IsReady, skyrimDrive)) continue;
                try { free = d.AvailableFreeSpace; }
                catch (IOException) { continue; }
                AddDrive(d.Name, free);
            }
        }

        /// <summary>
        /// One drive's card: its letter, its free space, what the install
        /// needs, and whether Skyrim is there. Pressing it installs there. The
        /// drive Skyrim is on is the one drive this install can work on
        /// (issue #473), so the others are off and say why.
        /// </summary>
        DriveButton AddDrive(string driveName, long free)
        {
            bool skyrimHere = InstallPlace.SameDrive(driveName, skyrimDrive);
            var sp = new StackPanel { Spacing = 2 };
            void Say(string words, string colour, double size, bool strong = false, bool mono = false)
            {
                var t = new TextBlock { Text = words, FontSize = S(size), Foreground = B(colour), TextWrapping = TextWrapping.Wrap };
                if (strong) t.FontWeight = FontWeight.SemiBold;
                if (mono) t.FontFamily = new FontFamily(Mono);
                sp.Children.Add(t);
            }
            string space = free < 0 ? "Network drive" : InstallPlace.Gb(free) + " free";
            string sky = free < 0 ? "Cannot install here" : skyrimHere ? "Skyrim is here" : "No Skyrim";
            Say(driveName.TrimEnd('\\'), "VellumInk", 15, true, true);
            Say(space, "VellumMuted", 12);
            if (free >= 0 && skyrimHere) Say("needs " + InstallPlace.Gb(InstallPlace.Needed), "VellumMuted", 12);
            Say(sky, skyrimHere && free >= 0 ? "VellumOk" : "VellumMuted", 12, true);

            string name = driveName;
            var b = new DriveButton
            {
                Content = sp, Padding = new Thickness(12, 10), CornerRadius = new CornerRadius(6), BorderThickness = new Thickness(1),
                HorizontalAlignment = HorizontalAlignment.Stretch, VerticalAlignment = VerticalAlignment.Stretch,
                HorizontalContentAlignment = HorizontalAlignment.Left, VerticalContentAlignment = VerticalAlignment.Top, Tag = name,
                Available = free >= 0 && skyrimHere, Cursor = new Cursor(StandardCursorType.Hand),
            };
            Paint(b, "drive");
            b.IsEnabled = b.Available;
            // What a screen reader says for it: the same words the button
            // shows. Without this Avalonia names a button whose content is a
            // panel by its first line alone, so each drive was read as only
            // its letter, with no free space and no Skyrim is here (#4693).
            AutomationProperties.SetName(b, InstallPlace.Letter(name) + ", " + space + ", " + sky);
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
                b.Chosen = on;
                Paint(b, on ? "chosen" : "drive");
            }

            string colour;
            // The same fact Install's gate reads (CanInstall): with no Steam
            // copy, a Vortex folder somewhere else still gives a drive, and
            // the line would talk about drives while Install stays off (#4704).
            txtSkyrim.Text = InstallPlace.SaySkyrim(skyrimPath.Length == 0 ? "" : skyrimDrive, root, out colour);
            // A drive of this PC with a letter comes first: nothing else about
            // the folder matters until it is on one (#4750).
            string notHere = InstallPlace.FolderProblem(installRoot, KindOf);
            if (notHere != null) { txtSkyrim.Text = notHere; colour = "Bad"; }
            txtSkyrim.Foreground = B(colour);
            wrongPlace = colour != "Faint";
            txtEarlier.Text = InstallPlace.SayEarlier(earlier, installRoot, out colour);
            txtEarlier.Foreground = B(colour);
            SayRoom();
            SayOwnGame();
            SayWarnings();
            Gate();
        }

        // Whether the folder cannot be installed in for where it is, or for
        // the room there, by the last SetRoot and SayRoom. Next is off on
        // either, and the red box under the drives says which.
        bool wrongPlace, noRoom, tightRoom;

        /// <summary>
        /// The red box under the drives, there only when there is something to
        /// say: where the folder is, before anything else about it, or the
        /// room, and the install already on this PC (#4751).
        /// </summary>
        void SayWarnings()
        {
            txtSkyrim.IsVisible = wrongPlace;
            txtRoom.IsVisible = !wrongPlace && (noRoom || tightRoom);
            txtEarlier.IsVisible = !wrongPlace && txtEarlier.Text.Length > 0;
            warnBox.IsVisible = txtSkyrim.IsVisible || txtRoom.IsVisible || txtEarlier.IsVisible;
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
            noRoom = colour == "Bad";
            tightRoom = colour == "Warn";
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
            bool on = chkOwn.IsChecked == true;
            txtOwn.Text = InstallPlace.SayOwnGame(on, Rooms());
            ownWarn.IsVisible = txtOwn.Text.Length > 0;
            vortexBox.IsVisible = on;
            txtVortex.Text = VortexWords();
            btnVortexForget.IsEnabled = vortexGame.Length > 0;
        }

        /// <summary>Vortex's folder as the window shows it: the chosen one, the one Vortex already deploys Thornswood into, or Steam's copy.</summary>
        string VortexWords()
        {
            if (vortexGame.Length > 0) return vortexGame;
            if (vortexFound.Length > 0) return vortexFound;
            return skyrimPath.Length > 0 ? "Found in the Steam library" : "Not found";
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
                if (wrongPlace || noRoom) btnGo.IsEnabled = false;
                return;
            }
            var all = new bool?[agree.Length + 1];
            all[0] = chkAge.IsChecked;
            for (int i = 0; i < agree.Length; i++) all[i + 1] = agree[i].IsChecked;
            btnGo.IsEnabled = InstallPlace.CanInstall(skyrimPath, InstallAgreements.AllTicked(all));
            int ticked = 0;
            foreach (bool? one in all) if (one == true) ticked++;
            txtTicked.Text = ticked + " of " + all.Length + " ticked";
        }

        void SetStage(Stage value, bool stopped = false)
        {
            stage = value;
            stepKicker.Text = "Step " + Numerals[(int)value];
            stepTitle.Text = stopped ? "Stopped" : value.ToString();
            for (int i = 0; i < seals.Length; i++)
            {
                bool current = i == (int)value, past = i < (int)value;
                seals[i].Background = current ? stopped ? B("SealDeep") : WaxSurface() : B(past ? "LeatherHi" : "Leather");
                seals[i].BorderBrush = B(current ? stopped ? "SealHi" : "Seal" : past ? "Gilt" : "GiltMuted");
                seals[i].BoxShadow = current && !stopped && !look.HighContrast ? new BoxShadows(new BoxShadow { Spread = 3, Color = Tone("SealDeep") }) : default;
                ((TextBlock)seals[i].Child).Foreground = B(current ? stopped ? "SealStop" : "SealInk" : past ? "Gilt" : "GiltMuted");
                stepNames[i].Foreground = B(current ? stopped && !look.HighContrast ? "SealStop" : "GiltLit" : past ? "Gilt" : "GiltMuted");
            }
            choicesPanel.IsVisible = value == Stage.Choices;
            readyPanel.IsVisible = value == Stage.Ready;
            installingPanel.IsVisible = value == Stage.Installing;
            stopBox.IsVisible = stopped;
            followUp.IsVisible = value == Stage.Installed;
            if (txtLog.IsVisible) ToggleLog();
            logRow.IsVisible = value >= Stage.Installing;
            btnCopyLog.IsVisible = value == Stage.Installed;
            btnBack.IsVisible = value == Stage.Ready || stopped;
            btnGo.IsVisible = value <= Stage.Ready;
            btnGo.Content = value == Stage.Ready ? "Install" : "Next";
            btnClose.IsEnabled = true;
            btnClose.Content = value == Stage.Installing && !stopped ? StopLabel(null) : value == Stage.Installed ? "Open Thornswood" : stopped ? "Close" : "Not now";
            Paint(btnClose, value == Stage.Installed ? "main" : "quiet");
            txtStat.Text = "";
            page.Offset = default;
        }

        void Advance()
        {
            if (stage == Stage.Choices) ShowReady();
            else if (stage == Stage.Ready) Start();
        }

        void ShowChoices()
        {
            finished = false;
            SetStage(Stage.Choices);
            SetRoot(installRoot);
            if (IsVisible) btnPick.Focus(NavigationMethod.Tab);
        }

        void ShowReady()
        {
            SetStage(Stage.Ready);
            readyRows.Children.Clear();
            readyRows.RowDefinitions.Clear();
            bool own = chkOwn.IsChecked == true;
            string drive = InstallPlace.DriveOf(installRoot);
            long free = FreeOn(drive);
            Row(readyRows, "Install to", installRoot, true);
            Row(readyRows, "Drive", InstallPlace.Letter(drive) + (free < 0 ? "" : " \u00b7 " + InstallPlace.Gb(free) + " free"), true);
            Row(readyRows, "Own Skyrim folder", own ? "On" : "Off", true);
            if (own) Row(readyRows, "Vortex's folder", VortexWords(), true);
            string space = "";
            foreach (InstallPlace.Room r in Rooms())
                space += space.Length == 0 ? "about " + InstallPlace.Gb(r.Need) : " + " + InstallPlace.Gb(r.Need) + " on " + InstallPlace.Letter(r.Drive);
            Row(readyRows, "Space", space, true);
            if (steamBuild.Length > 0 && steamBuild != ServerBuild) Row(readyRows, "Skyrim build", steamBuild + " \u00b7 the launcher downgrades it", true);
            if (earlier != null) Row(readyRows, "Already installed", earlier, true);
            Gate();
            if (IsVisible) chkAge.Focus(NavigationMethod.Tab);
        }

        /// <summary>
        /// The log, shown or put away. Shown, it takes the room the window has
        /// left, at every window size, with its newest line in sight, and the
        /// step above it keeps a few lines (#4754).
        /// </summary>
        void ToggleLog()
        {
            txtLog.IsVisible = !txtLog.IsVisible;
            btnLog.Content = txtLog.IsVisible ? "Hide the log" : "Show the log";
            partList.IsVisible = !txtLog.IsVisible;
            middle.RowDefinitions[0].Height = txtLog.IsVisible ? GridLength.Auto : new GridLength(1, GridUnitType.Star);
            middle.RowDefinitions[2].Height = txtLog.IsVisible ? new GridLength(1, GridUnitType.Star) : GridLength.Auto;
            if (txtLog.IsVisible)
            {
                // From the keyboard a text box takes focus with all of it
                // selected; the log starts at its newest line instead.
                txtLog.Focus(NavigationMethod.Tab);
                txtLog.ClearSelection();
                txtLog.CaretIndex = txtLog.Text?.Length ?? 0;
            }
        }

        /// <summary>What came of a button, where that button is: in the red box when it stopped, else on the status line.</summary>
        void Say(string words, string colour = "VellumInk")
        {
            TextBlock at = stopBox.IsVisible ? txtSent : txtStat;
            at.Text = words;
            at.Foreground = B(colour);
            at.IsVisible = true;
        }

        /// <summary>
        /// The log and a note to staff, through the site, as Diagnostics sends
        /// a report. With no Discord connected there is no account to send it
        /// from, so the log is copied and the site's own report page opened.
        /// </summary>
        async Task SendLog()
        {
            if (!Discord.Linked)
            {
                if (await CopyLog()) OpenPage(InstallAgreements.Site + "/report");
                return;
            }
            var note = new TextBox
            {
                PlaceholderText = "What you were doing (optional)", MaxLength = 400, AcceptsReturn = true, TextWrapping = TextWrapping.Wrap,
                MinHeight = S(70), FontSize = S(13), Background = B("VellumLit"), Foreground = B("VellumInk"), BorderBrush = B("VellumMuted"),
            };
            AutomationProperties.SetName(note, "What you were doing (optional)");
            if (!await Ask.FormAsync("", "Send the log to staff", new AskForm(note, true), "Send", "Cancel")) return;
            string text = txtLog.Text ?? "", words = note.Text ?? "", ticket = Discord.Ticket;
            if (text.Length > 6500) text = text.Substring(text.Length - 6500);
            btnSendLog.IsEnabled = false;
            Say("Sending\u2026");
            string id = await Task.Run(() => SupportReport.Submit(ticket, "Installer support report", text, words, out _));
            if (id != null) Say("Sent to staff \u00b7 ticket " + id, "VellumOk");
            else
            {
                btnSendLog.IsEnabled = true;
                Say("The site could not confirm the report. Copy the log instead.", "VellumBad");
            }
        }

        async Task<bool> CopyLog()
        {
            if (Clipboard == null) return false;
            try
            {
                await Clipboard.SetTextAsync(txtLog.Text ?? "");
                Say("Log copied.");
                return true;
            }
            catch (Exception e)
            {
                Say(Failure.Say("InstallWindow, copying the setup log", e), "VellumBad");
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
            string so = part >= CopyPart ? "The install is not finished." : earlier != null ? "Nothing is changed." : "Nothing is installed.";
            return await Ask.YesNoAsync(so, "Close setup?", Ask.Icon.Question, true, "Close setup", "Keep going");
        }

        async void NotNowOrClose()
        {
            if (installing) AskStop();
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
            txtBody.Text = "Stopping";
            Line("Stop pressed. The install stops before its next step, or before the next file it copies.");
        }

        void OnStep(string step)
        {
            Dispatcher.UIThread.Post(() =>
            {
                if (!installing) return;
                part = Array.IndexOf(InstallSteps.Parts, step);
                if (!stopAsked)
                {
                    btnClose.Content = StopLabel(step);
                    txtBody.Text = step;
                }
                DrawParts();
                DrawClock();
            });
        }

        void HandOver()
        {
            if (handedOver) return;
            handedOver = true;
            btnClose.IsEnabled = false;
            if (txtLog.IsVisible) ToggleLog();
            logRow.IsVisible = false;
            installingPanel.IsVisible = true;
            bar.IsVisible = false;
            txtPercent.Text = "";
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
                NotNowOrClose();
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
                Ask.Tell(InstallPlace.SaySkyrim(skyrimDrive, root, out _), Title_, Ask.Icon.Warning);
                return;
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
            finished = false;
            stopAsked = false;
            txtLog.Text = "";
            btnGo.IsEnabled = false;
            ShowInstalling();

            var t = new Thread(() => Work(choice, acceptedAt)) { IsBackground = true, Name = "Install" };
            t.Start();
        }

        // How far the install is, for its page: the part it is on, the share
        // of it done, the files copied, and how long it has run.
        const int CopyPart = 2;
        int part = -1;
        double fraction = -1;
        volatile int filesDone, filesOf;
        readonly Stopwatch ran = new Stopwatch();
        readonly DispatcherTimer clock = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(500) };

        /// <summary>
        /// The window once Install is pressed: the parts of the install, one
        /// done, one going, the rest to come, with what the install says
        /// behind Show the log (#4754).
        /// </summary>
        void ShowInstalling()
        {
            part = -1;
            fraction = -1;
            filesDone = filesOf = 0;
            SetStage(Stage.Installing);
            txtBody.Text = "Starting";
            txtPercent.Text = "";
            bar.IsVisible = true;
            bar.IsIndeterminate = true;
            DrawParts();
            ran.Restart();
            clock.Tick -= Tick;
            clock.Tick += Tick;
            clock.Start();
            DrawClock();
            btnLog.Focus(NavigationMethod.Tab);
        }

        void Tick(object sender, EventArgs e) { DrawClock(); }

        internal static string Clock(TimeSpan t)
        {
            int s = Math.Max(0, (int)Math.Round(t.TotalSeconds));
            return s / 60 + ":" + (s % 60).ToString("00", CultureInfo.InvariantCulture);
        }

        void DrawClock()
        {
            txtRunning.Text = "Running " + Clock(ran.Elapsed);
            // What is left, from the share done and the time it took: nothing
            // until there is enough of it to go by.
            txtLeft.Text = fraction > 0.05 && fraction < 1 && !stopAsked
                ? "About " + Clock(TimeSpan.FromSeconds(Math.Max(1, ran.Elapsed.TotalSeconds / fraction - ran.Elapsed.TotalSeconds))) + " left" : "";
            int of = filesOf, n = filesDone;
            txtFiles.Text = of == 0 ? "" : n.ToString("N0", CultureInfo.InvariantCulture) + " of " + of.ToString("N0", CultureInfo.InvariantCulture) + " files";
        }

        /// <summary>The parts of the install (InstallSteps.Parts): done, the one it is on, or stopped at, and those to come.</summary>
        void DrawParts(bool stopped = false)
        {
            partList.Children.Clear();
            for (int i = 0; i < InstallSteps.Parts.Length; i++)
            {
                bool past = i < part, on = i == part;
                string tone = on ? stopped ? "VellumBad" : "Seal" : past ? "VellumOk" : "VellumMuted";
                double size = S(14);
                Shape mark = on && !stopped
                    ? new Arc { StartAngle = 0, SweepAngle = 280, RenderTransform = new RotateTransform(), Classes = { "turning" } }
                    : new Ellipse { Fill = past || on ? B(tone) : null };
                mark.Width = mark.Height = size;
                mark.Stroke = B(tone);
                mark.StrokeThickness = 1.5;
                mark.VerticalAlignment = VerticalAlignment.Center;
                mark.HorizontalAlignment = HorizontalAlignment.Left;
                var name = new TextBlock
                {
                    Text = InstallSteps.Parts[i].Replace("Thornswood's own", "Own"), FontSize = S(13.5), TextWrapping = TextWrapping.Wrap,
                    Foreground = B(on && stopped ? "VellumBad" : on || past ? "VellumInk" : "VellumMuted"), FontWeight = on ? FontWeight.SemiBold : FontWeight.Normal,
                    Margin = new Thickness(10, 0),
                };
                var so = Small(new Thickness(0));
                so.Text = past ? "done" : on && stopped ? "stopped" : "";
                so.VerticalAlignment = VerticalAlignment.Center;
                var row = new Grid { ColumnDefinitions = new ColumnDefinitions("Auto,*,Auto") };
                Grid.SetColumn(name, 1);
                Grid.SetColumn(so, 2);
                row.Children.Add(mark);
                row.Children.Add(name);
                row.Children.Add(so);
                partList.Children.Add(row);
            }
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
                                             () => stopAsked, OnStep, Log);
                steps.OnFiles = (n, of) => { filesOf = of; filesDone = n; };
                steps.Run();
                results = steps.Results;
                // The checks that failed, by name, as the log's last line
                // says them (#5274).
                if (steps.Bad > 0)
                    why = steps.Failed;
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

        /// <summary>Why it stopped, in its first paragraph, and where the log is, in the rest.</summary>
        void ShowStopped(string why)
        {
            installing = false;
            finished = true;
            ran.Stop();
            clock.Stop();
            SetStage(Stage.Installing, true);
            btnGo.IsEnabled = false;
            bar.IsVisible = false;
            txtPercent.Text = txtLeft.Text = "";
            txtBody.Text = part < 0 ? "Before it started" : InstallSteps.Parts[part];
            DrawParts(true);
            int gap = why.IndexOf("\n\n", StringComparison.Ordinal);
            txtWhy.Text = gap < 0 ? why : why.Substring(0, gap);
            txtWhere.Text = gap < 0 ? "" : why.Substring(gap + 2).Trim();
            txtWhere.IsVisible = txtWhere.Text.Length > 0;
            // Until the copy starts nothing of Thornswood's has been put down.
            txtNothing.Text = part >= CopyPart ? "The install is not finished." : "Nothing was installed.";
            txtNothing.IsVisible = part >= CopyPart || why.IndexOf("nothing was installed", StringComparison.OrdinalIgnoreCase) < 0;
            txtSent.IsVisible = false;
            btnSendLog.IsEnabled = true;
            btnClose.Focus(NavigationMethod.Tab);
        }

        /// <summary>The checks of the install that just ran, for the Installed page (InstallSteps.Results).</summary>
        IReadOnlyList<KeyValuePair<string, bool>> results = Array.Empty<KeyValuePair<string, bool>>();

        /// <summary>
        /// Installed: what was checked, what comes next in Thornswood (#5273),
        /// and what became of the Steam copy and the own folder, all read from
        /// what the steps said. Only closing the window gives the successful
        /// folder to startup.
        /// </summary>
        void ShowInstalled(string root)
        {
            installedRoot = root;
            installing = false;
            finished = true;
            ran.Stop();
            clock.Stop();
            SetStage(Stage.Installed);
            string said = txtLog.Text ?? "";

            var ok = new Grid { ColumnDefinitions = new ColumnDefinitions("Auto,*,Auto") };
            foreach (KeyValuePair<string, bool> check in results) Checked(ok, check.Value, check.Key);
            var next = new StackPanel { Spacing = 6 };
            foreach (string line in said.Split('\n'))
            {
                string item = line.Trim();
                if (item.Length > 3 && char.IsDigit(item[0]) && item[1] == '.')
                    next.Children.Add(new TextBlock { Text = item.Substring(0, 2) + " " + NextStep(item.Substring(2).Trim()), Foreground = B("VellumInk"), FontSize = S(13.5), TextWrapping = TextWrapping.Wrap });
            }

            followUp.Children.Clear();
            var took = Small(new Thickness(0));
            took.Text = "Took " + Clock(ran.Elapsed);
            took.HorizontalAlignment = HorizontalAlignment.Right;
            followUp.Children.Add(took);
            var columns = new CardGrid { MinCard = S(230), Gap = 22 };
            var left = new StackPanel { Spacing = 8 };
            left.Children.Add(Heading("Checked"));
            left.Children.Add(ok);
            var right = new StackPanel { Spacing = 8 };
            right.Children.Add(Heading("Next, in Thornswood"));
            right.Children.Add(next);
            Grid rows = Rows();
            rows.Margin = new Thickness(0, 6, 0, 0);
            Row(rows, "Steam copy", said.Contains("Nothing was written into your Steam copy", StringComparison.Ordinal) ? "Unchanged" : "Thornswood files added, listed for uninstall");
            Row(rows, "Own folder", said.Contains("own folder was updated in place", StringComparison.Ordinal) ? "Updated in place" : chkOwn.IsChecked == true ? "Made after Vortex deploys" : "Off");
            right.Children.Add(rows);
            columns.Children.Add(left);
            columns.Children.Add(right);
            followUp.Children.Add(columns);
            btnClose.Focus(NavigationMethod.Tab);
        }

        /// <summary>One check of the install: a tick, or an arrow with what puts it right next.</summary>
        void Checked(Grid rows, bool good, string name)
        {
            string then = "";
            if (!good && name.StartsWith("Game ", StringComparison.Ordinal))
            {
                name = steamBuild.Length > 0 ? "Game " + steamBuild : "Game";
                then = "Downgrade in the launcher";
            }
            else if (!good) then = "Collection";
            int at = rows.RowDefinitions.Count;
            rows.RowDefinitions.Add(new RowDefinition(GridLength.Auto));
            var mark = new TextBlock { Text = good ? "\u2713" : "\u2192", Foreground = B(good ? "VellumOk" : "Seal"), FontSize = S(13.5), FontWeight = FontWeight.Bold, Margin = new Thickness(0, 3, 10, 3) };
            var what = new TextBlock { Text = name, Foreground = B("VellumInk"), FontSize = S(13.5), TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 3) };
            var by = Small(new Thickness(10, 3, 0, 3));
            by.Text = then;
            by.MaxWidth = S(110);
            by.VerticalAlignment = VerticalAlignment.Center;
            Grid.SetColumn(what, 1);
            Grid.SetColumn(by, 2);
            foreach (TextBlock t in new[] { mark, what, by }) { Grid.SetRow(t, at); rows.Children.Add(t); }
        }

        /// <summary>A next step as the page lists it: what to do, without the how, which the launcher shows at that step.</summary>
        internal static string NextStep(string said)
        {
            if (said.StartsWith("Press Downgrade", StringComparison.Ordinal)) return "Downgrade Skyrim to " + ServerBuild;
            if (said.StartsWith("Install the Thornswood mod collection", StringComparison.Ordinal)) return "Install the collection in Vortex";
            if (said.StartsWith("Press Connect Discord", StringComparison.Ordinal)) return "Connect Discord";
            if (said.StartsWith("Press Play", StringComparison.Ordinal)) return "Play";
            return said;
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
                fraction = frac;
                bar.IsIndeterminate = frac < 0;
                if (frac >= 0) bar.Value = frac * 1000;
                txtPercent.Text = frac < 0 ? "" : ((int)Math.Floor(frac * 100)).ToString(CultureInfo.InvariantCulture) + "%";
            });
        }
    }
}
