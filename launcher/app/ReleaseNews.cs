using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace Thornswood
{
    /// <summary>
    /// THE NEWS TAB READS THE RELEASES (#5187, plan line 32). Every merge that
    /// changes what Thornswood ships makes one build Release on GitHub,
    /// "Release build-1.3.&lt;n&gt;", whose body is the note people
    /// read: the Release note lines of the pull requests merged since the
    /// Release before (merge-release.yml, THE NOTES). The box deploy agent
    /// puts a Release on dev by its Deployment to Dev and on the live server
    /// by its Deployment to Main, and sets the Deployment to success once the
    /// server runs it. Which release a channel has is that Deployment
    /// (DECIDED.md, q-p13-channel-from-deployment), and the bot posts the news
    /// at that same moment (q-p15-news-on-deploy).
    ///
    /// Until this the tab read the feed's news file (FeedNews.cs, #1050),
    /// which only a Ship wrote, so a release that went out through a
    /// Deployment never reached the tab: build-20261101.9 was on dev at
    /// 4:10 PM on 1 Nov and dev's news file still ended at the 2:22 PM Ship.
    /// Now the tab goes by what this channel's newest successful Deployment
    /// names.
    ///
    /// ONE ENTRY FOR EACH MAIN UPDATE (Patrick, 27 Dec 2026, #10489). Main
    /// takes many builds at once, seventy on 24 December, and the tab had an
    /// entry for each. Now New-MainNews.ps1 writes one note once Main runs a
    /// build, in a Release of its own, main-news-1.3.&lt;n&gt;, titled "Main
    /// build-1.3.&lt;n&gt; after build-1.3.&lt;m&gt;" and dated the day people
    /// got it. The tab is those, each one found by the build the one before it
    /// names, and below the first of them the build Releases from before there
    /// were any. On a dev launcher the builds Main's Deployment has not
    /// reached yet come first, each marked DEV, which is the list of what
    /// wants testing before dev goes over. The site's News page picks and
    /// reads them the same way (site/lib/news.js).
    ///
    /// What is asked, all of it from GitHub's API without a token through
    /// GitHub.cs, inside the same sixty calls an hour as the update check:
    /// the channel's Deployments, the newest status of those that name a
    /// build Release until one is success (a success is kept, since it never
    /// changes), the same for Main on a dev launcher, the Release list the
    /// update check reads too (#5608), and by its tag a Main update's note that
    /// list does not reach, once a run. The Deployments are read by
    /// DeployedRelease (VeloUpdate.cs), which the update check asks as well
    /// (#6210), so one read a minute serves both. The answer is kept and asked again at
    /// most every NewsEvery. A read that fails keeps the notes from the last
    /// one that worked and never fails the update check: the news is
    /// cosmetic.
    /// </summary>
    static partial class Updater
    {
        /// <summary>How long a read of the Releases stands before it is asked again: the update check's own half hour.</summary>
        static readonly TimeSpan NewsEvery = TimeSpan.FromMinutes(30);

        /// <summary>
        /// The note of a Release whose every change said none, merge-release.yml's
        /// QUIET_NOTE, which the bot posts too: every release is news (Patrick,
        /// 9 Nov), so the versions in the tab never jump. An empty body and the
        /// line Releases before 9 Nov carried instead read as this.
        /// </summary>
        internal const string QuietNote = "Various bug fixes and improvements";
        const string StaffOnly = "Staff only";
        static readonly Regex WasNothing = new Regex(@"^\s*nothing people would notice\b", RegexOptions.IgnoreCase);


        static readonly object newsLock = new object();
        static NewsItem[] newsHeld;
        static string newsChannel;
        static DateTime newsAsked = DateTime.MinValue;

        /// <summary>The notes the last read that worked found, newest first; empty before one.</summary>
        public static NewsItem[] News
        {
            get { lock (newsLock) return newsHeld ?? new NewsItem[0]; }
        }

        /// <summary>
        /// Reads the Releases' notes for this launcher's channel from GitHub
        /// when the last read is older than NewsEvery. Runs on the update
        /// check's own thread. Never throws.
        /// </summary>
        public static void FillNews(Config cfg)
        {
            bool dev = cfg != null && cfg.IsDev;
            string channel = dev ? "dev" : "main";
            bool ask;
            lock (newsLock)
            {
                if (newsChannel != channel) { newsHeld = null; newsAsked = DateTime.MinValue; newsChannel = channel; }
#if THORNSWOOD_SMOKE
                ask = DateTime.UtcNow - newsAsked >= NewsEvery / 1800;
#else
                ask = DateTime.UtcNow - newsAsked >= NewsEvery;
#endif
                // Set before the read, so a read that fails is not asked again
                // on every check until NewsEvery has gone by.
                if (ask) newsAsked = DateTime.UtcNow;
            }
            if (ask)
            {
                try
                {
                    NewsItem[] read = ReadReleaseNews(dev);
                    lock (newsLock) { if (newsChannel == channel) newsHeld = read; }
                }
                catch (Exception ex) { Swallow.Note("Updater.FillNews, the Releases on GitHub", ex); }
            }
        }

        /// <summary>
        /// The notes as GitHub has them now, from GitHub.Api (a server of its
        /// own in tests\test-5187-launcher-news.ps1). Throws when GitHub could
        /// not be read, which is not the same as no news.
        /// </summary>
        internal static NewsItem[] ReadReleaseNews(bool dev)
        {
            string on = DeployedRelease(dev ? "Dev" : "Main");
            if (on == null) return new NewsItem[0];
            string main = dev ? DeployedRelease("Main") : on;
            long top = BuildKey(on);
            var releases = new List<GitHubRelease>();
            foreach (GitHub.Release r in GitHub.Releases(delegate(GitHub.Release x) { long k = BuildKey(x.TagName); return k >= 0 && k <= top; }, 100))
            {
                var g = new GitHubRelease();
                g.TagName = r.TagName; g.Name = r.Name; g.Body = r.Body; g.Draft = r.Draft; g.PublishedAt = r.PublishedAt;
                releases.Add(g);
            }
            return NewsOf(releases, on, main, delegate(string tag)
            {
                GitHub.Release r = GitHub.TagIfThere(tag);
                return r == null ? null : new GitHubRelease { TagName = r.TagName, Name = r.Name, Body = r.Body, Draft = r.Draft, PublishedAt = r.PublishedAt };
            });
        }

        static readonly Regex UpdateName = new Regex(@"^Main (build-1\.3\.\d{1,5}) after (build-1\.3\.\d{1,5})$", RegexOptions.CultureInvariant);
        const string UpdateTag = "main-news-";
        /// <summary>The Main updates the tab goes back to.</summary>
        internal const int UpdatesKept = 12;

        /// <summary>
        /// The notes, newest first: the build Releases up to on that main does
        /// not have, marked dev (all of them while main is null: main has none
        /// yet), then the note of the update that put main on Main, then of the
        /// update each one names as the one before. While that newest note is
        /// not written yet, the newest there is comes first. Where the notes
        /// begin come the build Releases at or before that build. byTag asks
        /// for a Release the list does not hold, null when there is none.
        ///
        /// A build Release counts when it is published, its tag is a build tag
        /// and its title is the one merge-release.yml gives a Release with
        /// notes, "Release " and the tag; the gamemode-only builds from before
        /// #5313 carried no notes and are left out by that title, and so is a
        /// hotfix (#9810), whose note is its Main update's and which dev has
        /// with the change's own.
        /// </summary>
        internal static NewsItem[] NewsOf(List<GitHubRelease> releases, string on, string main, Func<string, GitHubRelease> byTag)
        {
            if (releases == null || BuildKey(on) < 0) return new NewsItem[0];
            var items = new List<NewsItem>();
            long mainTop = UnderHotfixes(releases, main);
            items.AddRange(Builds(releases, mainTop, UnderHotfixes(releases, on), "dev"));
            if (mainTop < 0) return items.ToArray();

            Func<string, GitHubRelease> updateOf = delegate(string build)
            {
                if (!build.StartsWith("build-1.3.", StringComparison.Ordinal)) return null;   // the first builds had days for numbers
                string tag = UpdateTag + build.Substring("build-".Length);
                GitHubRelease r = releases.Find(x => x != null && !x.Draft && x.TagName == tag) ?? byTag(tag);
                Match m = r == null ? null : UpdateName.Match(r.Name ?? "");
                return m != null && m.Success && m.Groups[1].Value == build ? r : null;
            };
            string at = main;
            GitHubRelease update = updateOf(at);
            if (update == null)
            {
                foreach (GitHubRelease r in releases)
                    if (r != null && !r.Draft && (r.TagName ?? "").StartsWith(UpdateTag, StringComparison.Ordinal) && UpdateName.IsMatch(r.Name ?? "") &&
                        (update == null || r.PublishedAt > update.PublishedAt)) update = r;
            }
            var told = new HashSet<string>(StringComparer.Ordinal);
            while (update != null && told.Count < UpdatesKept)
            {
                Match m = UpdateName.Match(update.Name);
                if (!told.Add(m.Groups[1].Value)) return items.ToArray();
                items.Add(NoteOf(update.Body, update.PublishedAt));
                at = m.Groups[2].Value;
                update = updateOf(at);
            }
            if (update == null) items.AddRange(Builds(releases, -1, UnderHotfixes(releases, at), ""));
            return items.ToArray();
        }

        /// <summary>The notes of the build Releases after one key and up to another, newest first.</summary>
        static List<NewsItem> Builds(List<GitHubRelease> releases, long after, long upTo, string channel)
        {
            var picked = new SortedDictionary<long, NewsItem>();
            foreach (GitHubRelease r in releases)
            {
                if (r == null || r.Draft) continue;
                long k = BuildKey(r.TagName);
                if (k < 0 || k <= after || k > upTo || picked.ContainsKey(k)) continue;
                if (!string.Equals(r.Name, "Release " + r.TagName, StringComparison.Ordinal)) continue;
                NewsItem n = NoteOf(r.Body, r.PublishedAt);
                n.channel = channel;
                picked.Add(k, n);
            }
            var found = new List<NewsItem>(picked.Values);
            found.Reverse();
            return found;
        }

        static readonly Regex HotfixName = new Regex(@"^Hotfix (build-1\.3\.\d{1,5}) on (build-1\.3\.\d{1,5})$", RegexOptions.CultureInvariant);

        /// <summary>The key of the build of main tag is or, for a hotfix,
        /// stands on in the end.</summary>
        static long UnderHotfixes(List<GitHubRelease> releases, string tag)
        {
            long at = BuildKey(tag);
            while (at >= 0)
            {
                GitHubRelease r = releases.Find(x => x != null && !x.Draft && string.Equals(x.TagName, tag, StringComparison.Ordinal));
                Match m = r == null ? null : HotfixName.Match(r.Name ?? "");
                if (m == null || !m.Success || m.Groups[1].Value != tag) break;
                long under = BuildKey(m.Groups[2].Value);
                if (under >= at) break;
                tag = m.Groups[2].Value;
                at = under;
            }
            return at;
        }

        /// <summary>
        /// One Release's body as a note, in the shape NewsPost in
        /// tools/ReleaseNotes/NoteRules.cs writes it: the first line is the
        /// title, "### " and an area a heading, each "- " line one line of what
        /// changed or one captioned screenshot, and any other line the note's
        /// text. What only staff have is told to staff (#staff-news), so its
        /// lines are left out here. A body with nothing in it, the old
        /// nothing-to-tell line, or nothing left is QuietNote. The date is when
        /// the Release was published, in this machine's time.
        /// </summary>
        internal static NewsItem NoteOf(string body, DateTimeOffset? published)
        {
            string text = body ?? "";
            if (text.Trim().Length == 0 || WasNothing.IsMatch(text)) text = QuietNote;
            var n = new NewsItem();
            var details = new List<string>();
            var groups = new List<KeyValuePair<string, List<string>>>();
            string area = "";
            bool left = false;
            var lines = new List<string>();
            var pictures = new List<NewsPicture>();
            foreach (string raw in text.Replace("\r\n", "\n").Split('\n'))
            {
                string line = raw.Trim();
                if (line.Length == 0) continue;
                if (n.title.Length > 0 && line.StartsWith("### ", StringComparison.Ordinal)) { area = line.Substring(4).Trim(); continue; }
                if (area == StaffOnly) { left = true; continue; }
                bool bullet = line.StartsWith("- ", StringComparison.Ordinal);
                string said = bullet ? line.Substring(2).Trim() : line;
                if (said.Length == 0) continue;
                NewsPicture picture = bullet && n.title.Length > 0 ? NewsPictures.Parse(said) : null;
                if (picture != null) { if (!pictures.Exists(p => p.Url == picture.Url)) pictures.Add(picture); continue; }
                if (n.title.Length == 0) n.title = said;
                else if (bullet)
                {
                    details.Add(said);
                    if (!groups.Exists(g => g.Key == area)) groups.Add(new KeyValuePair<string, List<string>>(area, new List<string>()));
                    groups.Find(g => g.Key == area).Value.Add(said);
                }
                else lines.Add(said);
            }
            if (left && details.Count == 0) n.title = QuietNote;
            n.body = string.Join("\n", lines);
            n.groups = groups.Count > 1 ? groups.ConvertAll(g => new NewsGroup { Area = g.Key, Details = g.Value.ToArray() }).ToArray() : null;
            n.details = details.Count > 0 ? details.ToArray() : null;
            n.images = pictures.Count > 0 ? pictures.ToArray() : null;
            n.date = published.HasValue ? published.Value.ToLocalTime().ToString("M-d-yyyy h:mm tt", CultureInfo.InvariantCulture) : "";
            return n;
        }

        /// <summary>What the tab reads of a Release in GitHub's list.</summary>
        internal sealed class GitHubRelease
        {
            [JsonPropertyName("tag_name")] public string TagName { get; set; }
            [JsonPropertyName("name")] public string Name { get; set; }
            [JsonPropertyName("body")] public string Body { get; set; }
            [JsonPropertyName("draft")] public bool Draft { get; set; }
            [JsonPropertyName("published_at")] public DateTimeOffset? PublishedAt { get; set; }
        }
    }
}
