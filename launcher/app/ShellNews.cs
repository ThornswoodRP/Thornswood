using System;
using System.Linq;
using System.Globalization;
using System.Threading;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Threading;

namespace Thornswood
{
    // The news list page. It lives apart from Shell.cs because it is one
    // self-contained page slice, and Shell.cs was long enough (#500).
    static partial class Shell
    {
        static StackPanel newsList;

        // What main is on, for the dev header (#2434, #5385). The header used
        // to name mainVersion out of the dev feed as it was at the launcher's
        // last update check, so a dev launcher open since before
        // a main Ship named the old main for as long as it stayed open:
        // Patrick, 12 Oct, "dev says main is on 1.2.3 even tho it's on
        // 1.2.4". Now the tab asks main's newest Release when it is shown
        // (Updater.MainLauncherVersion, MainVersion.cs). This build is
        // Updater.Version, and while main has not answered, or could not be
        // read, the header names only this build.
        //
        // All four are only touched on the window's thread. newsHead is the
        // header line, so an answer can be put in without rebuilding the list
        // under somebody reading it.
        static TextBlock newsHead;
        static string mainLive = "";
        static bool mainReading;
        static bool mainFailSaid;
        static bool olderNewsOpen;

        static string DevHeadText()
        {
            string mine = Updater.Version == "0.0.0" ? "" : Updater.Version;
            string on = mine.Length == 0 ? "This is the dev build." : "This is the dev build, on " + mine + ".";
            if (mainLive.Length > 0) return on + " Main is on " + mainLive + ".";
            return on;
        }

        static void ReadMainVersion()
        {
            if (mainReading) return;
            mainReading = true;
            ThreadPool.QueueUserWorkItem(delegate
            {
                string got = null, why = null;
                try { got = Updater.MainLauncherVersion(cfg); }
                catch (Exception ex) { why = Failure.Why("ShellNews", ex, "GitHub"); }
                Dispatcher.UIThread.Post(delegate { MainVersionRead(got, why); });
            });
        }

        /// <summary>
        /// The answer from main's newest Release, on the window's thread. A
        /// read that failed leaves the header naming only this build, and says
        /// why once a session in launcher.log.
        /// </summary>
        static void MainVersionRead(string got, string why)
        {
            mainReading = false;
            if (got != null)
            {
                mainLive = got;
            }
            else
            {
                mainLive = "";
                if (!mainFailSaid)
                {
                    mainFailSaid = true;
                    LogOnly("The News tab could not read what main is on from " + Updater.MainSource + " (" + why +
                            "), so it names only this build. This is said once a session.");
                }
            }
            if (newsHead != null) newsHead.Text = DevHeadText();
        }

        // ------------------------------------------------------------- news
        static void BuildNews()
        {
            if (cfg == null || newsList == null) return;
            DrawNews(Updater.News, cfg.IsDev, Stats.NewsRead > Stats.LastPlayed ? Stats.NewsRead : Stats.LastPlayed);
            if (cfg.IsDev)
            {
                if (pages != null && pages[PageNews].IsVisible) ReadMainVersion();
            }
        }

        static void MarkNewsRead()
        {
            Stats.NewsRead = DateTime.UtcNow;
            Stats.Save();
            BuildNews();
        }

        /// <summary>"18 DEC", and the year with it when it is not this one. A date that cannot be read stays as it came.</summary>
        static string NewsStamp(string text)
        {
            DateTime at;
            if (!DateTime.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out at)) return text.ToUpperInvariant();
            return at.ToString(at.Year == DateTime.Now.Year ? "d MMM" : "d MMM yyyy", CultureInfo.InvariantCulture).ToUpperInvariant();
        }

        static bool IsNewPost(NewsItem item, DateTime since)
        {
            if (since == DateTime.MinValue) return false;
            return DateTime.TryParse(item.DateText, CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out DateTime at) &&
                at.ToUniversalTime() > since.ToUniversalTime();
        }

        /// <summary>What changed, one line each, behind a small diamond.</summary>
        static StackPanel NewsLines(string[] lines)
        {
            var box = new StackPanel { Margin = new Thickness(0, 7, 0, 0) };
            foreach (string line in lines)
            {
                if (string.IsNullOrEmpty(line)) continue;
                var row = new Grid { ColumnDefinitions = new ColumnDefinitions("16,*") };
                row.Margin = new Thickness(0, 0, 0, 4);

                row.Children.Add(new Avalonia.Controls.Shapes.Path
                {
                    Data = StreamGeometry.Parse("M 3.5,0 L 7,3.5 L 3.5,7 L 0,3.5 Z"), Fill = Res("Accent"),
                    HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Top, Margin = new Thickness(1, 6, 0, 0)
                });

                var dt = new TextBlock();
                dt.Text = line;
                dt.FontSize = 12.5;
                dt.Foreground = Res("Muted");
                dt.TextWrapping = TextWrapping.Wrap;
                Grid.SetColumn(dt, 1);
                row.Children.Add(dt);

                box.Children.Add(row);
            }
            return box;
        }

        // The fixture can supply released notes through the same renderer.
        static void DrawNews(NewsItem[] published, bool dev, DateTime readSince)
        {
            newsList.Children.Clear();
            newsList.Spacing = 18;
            newsHead = null;
            NewsItem[] items = published.Where(n => n != null && (dev || !n.IsDev)).ToArray();
            int unread = items.Count(n => IsNewPost(n, readSince));
            // Dev reads Main's version separately. Before the first successful
            // notes read an empty list tells us nothing about the difference.
            win.TxtNewsCount.Text = dev && items.Length == 0 ? "" :
                items.Length + (items.Length == 1 ? " post" : " posts") + (unread > 0 ? " · " + unread + " new since your last session" : "");
            win.BtnNewsRead.IsEnabled = unread > 0;
            Badge(win.NavNews, win.BadgeNews, win.TxtBadgeNews, unread, "News", unread == 1 ? "new post" : "new posts");

            if (!dev && items.Length == 0)
            {
                var empty = new TextBlock();
                empty.Text = "Nothing posted yet.";
                empty.Foreground = Res("Faint"); empty.FontSize = 12.5;
                empty.TextWrapping = TextWrapping.Wrap;
                newsList.Children.Add(empty);
                return;
            }

            // What this build has that main does not.
            //
            // The dev tab is main's whole history with the dev notes on top,
            // so the tab used to read as one long list with no seam in it. The
            // seam is the useful part: it is the difference between the build
            // in front of you and the build everybody plays, which is the list
            // of what wants testing before this one becomes that one.
            int ahead = 0;
            for (int i = 0; i < items.Length; i++) { if (items[i].IsDev) ahead++; }

            if (dev)
            {
                var head = new StackPanel();

                var ht = new TextBlock();
                ht.Text = DevHeadText();
                ht.FontSize = 13.5; ht.FontWeight = FontWeight.SemiBold;
                ht.Foreground = Res("Ink"); ht.TextWrapping = TextWrapping.Wrap;
                head.Children.Add(ht);
                newsHead = ht;

                // Main's version from main's newest Release, each time the tab
                // is shown (#2434, #5385). BuildNews also runs when a check lands and
                // after a theme change; the read goes out only while the tab is
                // the page in front of somebody.
                var hb = new TextBlock();
                if (items.Length == 0)
                {
                    hb.Text = "Release notes are unavailable.";
                }
                else if (ahead == 0)
                {
                    hb.Text = "Nothing here that Main lacks.";
                }
                else
                {
                    hb.Text = ahead + (ahead == 1 ? " note" : " notes") + " marked DEV: on this build, not on Main yet.";
                }
                hb.FontSize = 12; hb.Foreground = Res("Muted");
                hb.TextWrapping = TextWrapping.Wrap;
                hb.Margin = new Thickness(0, 4, 0, 0);
                head.Children.Add(hb);

                var hc = new Border();
                hc.BorderBrush = Res("Warn");
                hc.BorderThickness = new Thickness(3, 0, 0, 0);
                hc.Padding = new Thickness(18, 14);
                hc.Child = head;
                newsList.Children.Add(new Border { Theme = Look("Slab"), Padding = new Thickness(0), ClipToBounds = true, Child = hc });
            }

            foreach (NewsItem n in olderNewsOpen ? items : items.Take(10))
            {
                var sp = new StackPanel { Spacing = 3 };

                if (!string.IsNullOrEmpty(n.DateText) || n.IsDev)
                {
                    var stamp = new StackPanel();
                    stamp.Orientation = Orientation.Horizontal;
                    stamp.Spacing = 10;
                    stamp.Margin = new Thickness(0, 0, 0, 3);

                    if (!string.IsNullOrEmpty(n.DateText))
                    {
                        var d = new TextBlock();
                        d.Text = NewsStamp(n.DateText);
                        d.FontSize = 12; d.LetterSpacing = 1.7;
                        d.Foreground = Res("Gold");
                        d.VerticalAlignment = VerticalAlignment.Center;
                        stamp.Children.Add(d);
                    }

                    // Only a dev launcher ever has one of these, on the notes of
                    // the Releases main's Deployment has not reached yet.
                    if (n.IsDev)
                    {
                        var ct = new TextBlock();
                        ct.Text = "DEV";
                        ct.FontSize = 12; ct.LetterSpacing = 0.7;
                        ct.Foreground = Res("Warn");

                        var chip = new Border();
                        chip.BorderBrush = Res("Warn");
                        chip.BorderThickness = new Thickness(1);
                        chip.CornerRadius = new CornerRadius(3);
                        chip.Padding = new Thickness(6, 0);
                        chip.VerticalAlignment = VerticalAlignment.Center;
                        chip.Child = ct;
                        stamp.Children.Add(chip);
                    }

                    if (IsNewPost(n, readSince))
                    {
                        var fresh = new TextBlock { Text = "New", FontSize = 12, LetterSpacing = 0.7, Foreground = Res("AccentInk") };
                        stamp.Children.Add(new Border { Child = fresh, Background = Res("Accent"), VerticalAlignment = VerticalAlignment.Center, Padding = new Thickness(6, 1), CornerRadius = new CornerRadius(3) });
                    }

                    sp.Children.Add(stamp);
                }

                var t = new TextBlock();
                t.Text = n.title; t.FontSize = 21; t.FontFamily = new FontFamily("Constantia, Georgia");
                t.Foreground = Res("GoldHi"); t.TextWrapping = TextWrapping.Wrap;
                sp.Children.Add(t);

                if (!string.IsNullOrEmpty(n.body))
                {
                    var bd = new TextBlock();
                    bd.Text = n.body; bd.FontSize = 13.5; bd.Foreground = Res("Muted");
                    bd.TextWrapping = TextWrapping.Wrap; bd.LineHeight = 20;
                    bd.Margin = new Thickness(0, 3, 0, 0);
                    sp.Children.Add(bd);
                }

                if (n.groups != null)
                {
                    foreach (NewsGroup g in n.groups)
                    {
                        if (g.Area.Length > 0)
                            sp.Children.Add(new TextBlock { Text = g.Area, FontSize = 13.5, FontWeight = FontWeight.SemiBold, Foreground = Res("Ink"), Margin = new Thickness(0, 12, 0, 0) });
                        sp.Children.Add(NewsLines(g.Details));
                    }
                }
                else if (n.details != null && n.details.Length > 0) sp.Children.Add(NewsLines(n.details));

                var b = new Border();
                b.Theme = Look("Slab");
                b.Padding = new Thickness(0);
                b.ClipToBounds = true;
                sp.Margin = new Thickness(20, 16, 20, 18);
                // The post's own pictures as a strip over it; pressing one opens
                // the whole picture. None while it loads, or if it cannot.
                var post = new StackPanel();
                if (n.images != null) post.Children.Add(NewsPictures.Strips(n.images, Open));
                post.Children.Add(sp);
                b.Child = post;
                newsList.Children.Add(b);
            }
            if (items.Length > 10)
            {
                var fold = new Button { Theme = Look("Ghost"), Content = olderNewsOpen ? "Fold the older posts" : (items.Length - 10) + (items.Length == 11 ? " older post" : " older posts"), HorizontalAlignment = HorizontalAlignment.Center };
                fold.Click += delegate { olderNewsOpen = !olderNewsOpen; DrawNews(published, dev, readSince); };
                newsList.Children.Add(fold);
            }
        }
    }
}
