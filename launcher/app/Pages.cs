using System;
using System.Collections.Generic;
using System.IO;
using System.Threading;
using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Styling;
using Avalonia.Threading;
using Ellipse = Avalonia.Controls.Shapes.Ellipse;

namespace Thornswood
{
    // Diagnostics: what the launcher can see about this machine, and the
    // report it builds. It lives apart from Shell.cs because it shares
    // nothing with the pages that do work, and Shell.cs was long enough. The
    // other read-only pages, Server and What is installed, were cut with
    // the rest of what #599 had taken off the rail (#3146), and the controls
    // page went into the game as Settings (#3126).
    static partial class Shell
    {
        static TextBlock txtDiagNote, txtDiagHolds;
        static StackPanel diagReadings;
        static Grid diagCollection;
        static Button btnDiagBundle, btnDiagOpen;
        static DateTime scanAt;
        static bool showChecks, showScanMore;
        static List<Issue> shownScanIssues = new List<Issue>();
        static string builtReport;

        // The last server test: its round trip in ms, -1 when nothing
        // answered, -2 before the first. The Server page drew the last forty
        // as bars; Diagnostics names only the last (#3146).
        static long lastPing = -2;
        static bool serverUp;
        static int pingTicks;

        static void BindPages()
        {
            txtDiagNote = win.TxtDiagNote; txtDiagHolds = win.TxtDiagHolds;
            diagReadings = win.DiagReadings;
            diagCollection = win.DiagCollection;
            btnDiagBundle = win.BtnDiagBundle; btnDiagOpen = win.BtnDiagOpen;
        }

        static void WirePages()
        {
            txtDiagHolds.Text = Diag.WhatTheReportHolds();
            ToolTip.SetTip(btnDiagBundle, txtDiagHolds.Text);
            btnDiagOpen.Click += delegate
            {
                Directory.CreateDirectory(Diag.ReportDir);
                Open(Diag.ReportDir);
            };
            btnDiagBundle.Click += delegate { MakeReport(); };
            win.BtnVerifyMore.Click += delegate { showScanMore = !showScanMore; DrawScanLines(); };
            win.BtnFoldChecks.Click += delegate { showChecks = false; DrawStatus(); };
            win.BtnDiagKeep.Click += delegate { win.DiagReportActions.IsVisible = false; txtDiagNote.Text = "Kept on this PC · " + Path.GetFileName(builtReport); };
            win.BtnDiagSend.Click += async delegate
            {
                if (string.IsNullOrEmpty(builtReport) || !File.Exists(builtReport)) { Log("Build a report first."); return; }
                if (!Discord.Linked)
                {
                    Reveal(builtReport);
                    Open(Discord.Site + "/report");
                    txtDiagNote.Text = "Sign in or use the report page to share your zip.";
                    return;
                }
                if (!await Ask.YesNoAsync("The summary and the launcher's recent log go. The zip stays on this PC.", "Send the report to staff?", Ask.Icon.Question, yes: "Send it", no: "Keep it here")) return;
                string path = builtReport, ticket = Discord.Ticket, note = win.DiagSupportNote.Text ?? "";
                win.BtnDiagSend.IsEnabled = win.BtnDiagKeep.IsEnabled = btnDiagBundle.IsEnabled = false;
                txtDiagNote.Text = "Sending report…";
                ThreadPool.QueueUserWorkItem(delegate
                {
                    string id = null, error = null;
                    try { id = SupportReport.Submit(ticket, "Launcher support report", SupportReport.FromZip(path, cfg), note, out error); }
                    catch (Exception ex) { error = Failure.Why("Support report", ex); }
                    Dispatcher.UIThread.Post(delegate
                    {
                        win.BtnDiagSend.IsEnabled = win.BtnDiagKeep.IsEnabled = btnDiagBundle.IsEnabled = true;
                        txtDiagNote.Text = id != null ? "Sent · Ticket " + id : (error ?? "The report was not sent.");
                        if (id != null) win.DiagReportActions.IsVisible = false;
                    });
                });
            };
            var timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
            timer.Tick += delegate { DrawScanAt(); };
            timer.Start();
        }

        static void DrawScanAt()
        {
            if (scanAt == default(DateTime) || win == null) return;
            int seconds = Math.Max(0, (int)(DateTime.UtcNow - scanAt).TotalSeconds);
            win.TxtScanAt.Text = "Last scan " + (seconds < 5 ? "just now" : seconds < 60 ? seconds + " s ago" : seconds / 60 + " min ago");
        }

        static void DrawScanLines()
        {
            int count = shownScanIssues.Count;
            int visible = showScanMore ? count : Math.Min(4, count);
            StackPanel rows = win.VerifyRows;
            while (rows.Children.Count > visible)
                rows.Children.RemoveAt(rows.Children.Count - 1);
            for (int i = 0; i < visible; i++)
            {
                if (i == rows.Children.Count)
                    rows.Children.Add(ActionRow(delegate(object selected) { ActOnIssue((Issue)selected); }, false));
                Issue issue = shownScanIssues[i];
                string action = IssueAction(issue);
                FillActionRow((Grid)rows.Children[i], issue, Says(issue), action, issue.Blocking ? "Bad" : "Warn",
                    action == "Fix" ? "Run Scan and Fix for the detected problems." : null);
            }
            rows.IsEnabled = !fixing && !scanning;
            win.BtnVerifyMore.IsVisible = count > 4;
            win.BtnVerifyMore.Content = showScanMore ? "Show 4" : (count - 4) + " more";
        }

        // Both the Play checklist and Scan and Fix use these aligned rows.
        static Grid ActionRow(Action<object> selected, bool bold)
        {
            var row = new Grid { ColumnDefinitions = new ColumnDefinitions("10,*,Auto"), ColumnSpacing = 10 };
            row.Children.Add(new Ellipse { Width = 8, Height = 8, VerticalAlignment = VerticalAlignment.Center });
            var words = new TextBlock { FontSize = 13, FontWeight = bold ? FontWeight.SemiBold : FontWeight.Normal, Foreground = Res("Ink"), TextWrapping = TextWrapping.Wrap, VerticalAlignment = VerticalAlignment.Center };
            Grid.SetColumn(words, 1);
            row.Children.Add(words);
            var action = new Button { Theme = Look("GhostSmall"), VerticalAlignment = VerticalAlignment.Center };
            action.Click += delegate { if (action.Tag != null) selected(action.Tag); };
            Grid.SetColumn(action, 2);
            row.Children.Add(action);
            return row;
        }

        static void FillActionRow(Grid row, object target, string problem, string label, string colour, string tip)
        {
            var dot = (Ellipse)row.Children[0];
            IBrush fill = Res(colour);
            if (!ReferenceEquals(dot.Fill, fill)) dot.Fill = fill;
            var text = (TextBlock)row.Children[1];
            if (text.Text != problem) text.Text = problem;
            if (!ReferenceEquals(text.Foreground, Res("Ink"))) text.Foreground = Res("Ink");
            var action = (Button)row.Children[2];
            action.Tag = target;
            if (!Equals(action.Content, label)) action.Content = label;
            string name = label + ": " + problem;
            if (AutomationProperties.GetName(action) != name) AutomationProperties.SetName(action, name);
            if (!Equals(ToolTip.GetTip(action), tip)) ToolTip.SetTip(action, tip);
        }

        /// <summary>What a row's button does for its issue. ActOnIssue does what this says.</summary>
        static string IssueAction(Issue issue)
        {
            if (issue.Kind == IssueKind.Steam) return "Open Steam";
            if (issue.Fixable && !triedByFix.Contains(FixKey(issue))) return "Fix";
            if (issue.Fixable && issue.AskAgain) return "Fix";
            if (issue.Kind == IssueKind.UpdateCheck) return "Check now";
            // What is put right in Vortex, once Fix has nothing left to do for
            // it (Issue.InVortex). Mods that come from the launcher's own
            // Mod Organizer 2 are put right by its install instead.
            if (issue.InVortex) return OwnGame.FromMods ? "Open collection" : "Open Vortex";
            return "What to do";
        }

        static void ActOnIssue(Issue issue)
        {
            if (issue == null || fixing || scanning) return;
            switch (IssueAction(issue))
            {
                case "Open Steam": OpenSteam(); break;
                case "Fix": RunFix(); break;
                case "Check now": CheckUpdatesBackground(true); break;
                case "Open Vortex":
                case "Open collection": OpenCollection(); break;
                default: Ask.Tell(Says(issue), "What to do", Ask.Icon.Info); break;
            }
        }

        // serving: the resources port accepted a connection, which is the only
        // thing that proves a server is actually running rather than the host
        // merely being switched on.
        static bool serverServing;

        // The server test whole, for what Diagnostics says about a name this
        // PC could not look up or an address that did not answer (#8908).
        static Reach.Result lastReach;
        static int lastReachPort;

        static void RecordPing(long ms, bool serving, Reach.Result reach, int port)
        {
            lastPing = ms;
            serverUp = ms >= 0;
            serverServing = serving;
            lastReach = reach;
            lastReachPort = port;
        }

        // ------------------------------------------------------- diagnostics
        static void BuildDiag()
        {
            if (diagReadings == null) return;

            // Scan and Fix and Ready to launch share one Verify.Run(cfg).
            // When a server-aware LastIssues is already in hand (Scan, Fix,
            // Play, or a finished Vortex bring-up-to-date), paint from that
            // instead of Waiting on another full Run: opening Diagnostics to
            // press a button there was paying the server
            // round trip every time after #709. Fresh Run only when there is
            // no shared truth yet.
            if (Verify.LastUsedServer && Verify.LastIssues != null)
                ShowVerify(Verify.LastIssues, false);
            else
                RunScan();

            if (diagCollection != null)
            {
                // After the last Ready to launch row, before Bring it up to
                // date from Vortex. Used to sit in DiagReadings under What the
                // launcher can see right now, which put it under the Vortex
                // section. The launcher's own install is offered beside it
                // (ShellModlist.cs, #6244).
                DrawCollectionCards();
            }

            DrawReadings();
            // Voice is asked again whenever the page opens, the way its card
            // on the Server page was; the answer redraws the readings.
            CheckVoice();

            string newest = "";
            try
            {
                if (Directory.Exists(Diag.ReportDir))
                {
                    var files = Directory.GetFiles(Diag.ReportDir, "*.zip");
                    Array.Sort(files);
                    if (files.Length > 0) newest = Path.GetFileName(files[files.Length - 1]);
                }
            }
            catch (Exception ex) { Swallow.Note("Pages.BuildDiag, newest report", ex); }
            txtDiagNote.Text = newest.Length > 0
                ? "Last built: " + newest
                : "None built yet.";
        }

        /// <summary>What the launcher can see right now, one row each.</summary>
        static void DrawReadings()
        {
            if (diagReadings == null) return;
            diagReadings.Children.Clear();

            string ping = lastPing >= 0 ? lastPing + " ms" : "Not measured";

            foreach (Reading r in Diag.Readings(cfg, serverUp, serverServing, ping, lastReach, lastReachPort, voiceUp, VoiceKey()))
                diagReadings.Children.Add(ReadingRow(r));
        }

        // The key the voice reading names, as Thornswood.ini has it bound, or
        // "" when it cannot be read.
        static string VoiceKey()
        {
            try
            {
                foreach (Keys.Binding b in Keys.All())
                    if (b.Id == "ptt") return b.Value ?? "";
            }
            catch (Exception ex) { Swallow.Note("Pages.VoiceKey", ex); }
            return "";
        }

        static void MakeReport()
        {
            btnDiagBundle.IsEnabled = false;
            Log("Gathering logs.");
            ThreadPool.QueueUserWorkItem(delegate
            {
                string path = null, err = null;
                try { path = Diag.Report(cfg, Updater.Version); }
                catch (Exception ex) { err = Failure.Why("Pages", ex); }

                Dispatcher.UIThread.Post(delegate
                {
                    btnDiagBundle.IsEnabled = true;
                    if (err != null) { Log("Could not build the report: " + err); return; }
                    Log("Report written to " + path);
                    builtReport = path;
                    txtDiagNote.Text = "Built · " + Path.GetFileName(path);
                    win.DiagReportActions.IsVisible = true;
                });
            });
        }

        static Control ReadingRow(Reading r)
        {
            var g = new Grid { ColumnDefinitions = new ColumnDefinitions("10,*"), ColumnSpacing = 12 };

            // The result by its shape as well as its colour, a disc, a triangle
            // or a cross, and in words to a screen reader (#5663).
            string result = r.Level == 0 ? "Passed" : r.Level == 1 ? "Warning" : "Problem";
            var mark = new Avalonia.Controls.Shapes.Path
            {
                Width = 10, Height = 10, Stretch = Stretch.Uniform, VerticalAlignment = VerticalAlignment.Top, Margin = new Thickness(0, 5, 0, 0),
                Data = StreamGeometry.Parse(r.Level == 0 ? "M 1,5 A 4,4 0 1 1 9,5 A 4,4 0 1 1 1,5 Z"
                    : r.Level == 1 ? "M 5,0 L 10,9 L 0,9 Z"
                    : "M 0,2 L 2,0 L 5,3 L 8,0 L 10,2 L 7,5 L 10,8 L 8,10 L 5,7 L 2,10 L 0,8 L 3,5 Z"),
                Fill = Res(r.Level == 0 ? "Ok" : r.Level == 1 ? "Warn" : "Bad")
            };
            g.Children.Add(mark);

            var sp = new StackPanel();
            var t = new TextBlock { Text = r.Title, FontSize = 13.5, FontWeight = FontWeight.SemiBold, Foreground = Res("Ink"), TextWrapping = TextWrapping.Wrap };
            AutomationProperties.SetName(t, result + ": " + r.Title);
            sp.Children.Add(t);
            if (!string.IsNullOrWhiteSpace(r.Detail))
                sp.Children.Add(new TextBlock { Text = r.Detail, FontSize = 12, Foreground = Res("Muted"), TextWrapping = TextWrapping.Wrap });

            Grid.SetColumn(sp, 1); g.Children.Add(sp);
            return new Border { Theme = Look("Slab"), Padding = new Thickness(14, 10), Child = g };
        }

        /// <summary>
        /// One of the window's looks by its key in MainWindow.axaml (Slab,
        /// Ghost, Solid, Eyebrow, Body and the rest), for a control built
        /// here in code. They are control themes, the Avalonia form of the
        /// keyed styles the WPF window had, so a control takes one the way it
        /// took a Style before.
        /// </summary>
        internal static ControlTheme Look(string key)
        {
            return (ControlTheme)win.FindResource(key);
        }
    }
}
