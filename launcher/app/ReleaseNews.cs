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
    /// Now the tab is the notes of the build Releases at or before the one
    /// this channel's newest successful Deployment names, newest first. On a
    /// dev launcher each note main's Deployment has not reached yet is marked
    /// DEV, which is the list of what wants testing before dev goes over.
    ///
    /// What is asked, all of it from GitHub's API without a token through
    /// GitHub.cs, inside the same sixty calls an hour as the update check:
    /// the channel's Deployments, the newest status of those that name a
    /// build Release until one is success (a success is kept, since it never
    /// changes), the same for Main on a dev launcher, and the Release list the
    /// update check reads too (#5608). The Deployments are read by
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
            return NewsOf(releases, on, main);
        }

        /// <summary>
        /// The notes of the build Releases at or before on, newest first, each
        /// marked dev when it is after main (main null: main has none yet).
        /// Every one is news, a quiet one as QuietNote (NoteOf). A Release counts when it is published, its tag is a build tag and
        /// its title is the one merge-release.yml gives a Release with notes,
        /// "Release " and the tag; the gamemode-only builds from before
        /// #5313 carried no notes and are left out by that title.
        ///
        /// A hotfix (#9810) is the build Main ran plus one fix, and its Release
        /// is titled "Hotfix &lt;tag&gt; on &lt;that build&gt;". While Main is
        /// on one, on and main name it: its note is first, then the notes of the
        /// build it stands on and before. The builds of main numbered between the
        /// two are not on Main, so there they are left out, and on dev marked
        /// dev. It is not in the list of any other build, which has the fix with
        /// the change's own note.
        /// </summary>
        internal static NewsItem[] NewsOf(List<GitHubRelease> releases, string on, string main)
        {
            long top = BuildKey(on);
            long mainTop = BuildKey(main);
            var picked = new List<KeyValuePair<long, NewsItem>>();
            if (releases == null || top < 0) return new NewsItem[0];
            var hotfixes = new Dictionary<string, GitHubRelease>(StringComparer.Ordinal);
            top = UnderHotfixes(releases, on, hotfixes);
            mainTop = UnderHotfixes(releases, main, null);
            foreach (GitHubRelease h in hotfixes.Values)
            {
                NewsItem n = NoteOf(h.Body, h.PublishedAt);
                picked.Add(new KeyValuePair<long, NewsItem>(BuildKey(h.TagName), n));
            }
            var seen = new HashSet<long>();
            foreach (GitHubRelease r in releases)
            {
                if (r == null || r.Draft) continue;
                long k = BuildKey(r.TagName);
                if (k < 0 || k > top || !seen.Add(k)) continue;
                if (!string.Equals(r.Name, "Release " + r.TagName, StringComparison.Ordinal)) continue;
                NewsItem n = NoteOf(r.Body, r.PublishedAt);
                if (n == null) continue;
                if (mainTop < 0 || k > mainTop) n.channel = "dev";
                picked.Add(new KeyValuePair<long, NewsItem>(k, n));
            }
            picked.Sort((a, b) => b.Key.CompareTo(a.Key));
            var items = new NewsItem[picked.Count];
            for (int i = 0; i < items.Length; i++) items[i] = picked[i].Value;
            return items;
        }

        static readonly Regex HotfixName = new Regex(@"^Hotfix (build-1\.3\.\d{1,5}) on (build-1\.3\.\d{1,5})$", RegexOptions.CultureInvariant);

        /// <summary>The key of the build of main tag is or, for a hotfix,
        /// stands on in the end; each hotfix on the way goes in found.</summary>
        static long UnderHotfixes(List<GitHubRelease> releases, string tag, Dictionary<string, GitHubRelease> found)
        {
            long at = BuildKey(tag);
            while (at >= 0)
            {
                GitHubRelease r = releases.Find(x => x != null && !x.Draft && string.Equals(x.TagName, tag, StringComparison.Ordinal));
                Match m = r == null ? null : HotfixName.Match(r.Name ?? "");
                if (m == null || !m.Success || m.Groups[1].Value != tag) break;
                long under = BuildKey(m.Groups[2].Value);
                if (under >= at) break;
                if (found != null) found[tag] = r;
                tag = m.Groups[2].Value;
                at = under;
            }
            return at;
        }

        /// <summary>
        /// One Release's body as a note, in the shape Collect-ReleaseNotes.ps1
        /// joins it: the first line is the title, each "- " line after it is
        /// one line of what changed (later pull requests' headlines and
        /// each one's captioned screenshots among
        /// them), and any other line is the note's text. A body with nothing in
        /// it, or the old nothing-to-tell line, is QuietNote. The date is when
        /// the Release was published, in this machine's time.
        /// </summary>
        internal static NewsItem NoteOf(string body, DateTimeOffset? published)
        {
            string text = body ?? "";
            if (text.Trim().Length == 0 || WasNothing.IsMatch(text)) text = QuietNote;
            var n = new NewsItem();
            var details = new List<string>();
            var lines = new List<string>();
            var pictures = new List<NewsPicture>();
            foreach (string raw in text.Replace("\r\n", "\n").Split('\n'))
            {
                string line = raw.Trim();
                if (line.Length == 0) continue;
                bool bullet = line.StartsWith("- ", StringComparison.Ordinal);
                string said = bullet ? line.Substring(2).Trim() : line;
                if (said.Length == 0) continue;
                NewsPicture picture = bullet && n.title.Length > 0 ? NewsPictures.Parse(said) : null;
                if (picture != null) { if (!pictures.Exists(p => p.Url == picture.Url)) pictures.Add(picture); continue; }
                if (n.title.Length == 0) n.title = said;
                else if (bullet) details.Add(said);
                else lines.Add(said);
            }
            n.body = string.Join("\n", lines);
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
