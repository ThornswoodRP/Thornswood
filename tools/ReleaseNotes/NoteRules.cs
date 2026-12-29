// The release note rules, the only copy (#5179, #5354). Two things build
// this file: tools/ReleaseNotes (thornswood-notes, the "Release note" check
// on every pull request), and PowerShell 7 itself, which compiles it with
//
//     Add-Type -Path <repo>/tools/ReleaseNotes/NoteRules.cs
//
// in Ship.ps1, Rollback-Feed.ps1, Deploy-DevGamemode.ps1,
// Collect-ReleaseNotes.ps1 and EnginePin.ps1. Those run where there is no
// .NET SDK (the box runs Ship), and pwsh carries its own C# compiler, so
// they read these rules and not a second copy. That is why the file names
// every namespace it uses and says #nullable itself: Add-Type has neither
// the project's implicit usings nor its Nullable setting.
// scripts/tests/test-note-rules.ps1 loads it the way the scripts do.
#nullable enable
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;

namespace Thornswood.ReleaseNotes;

/// <summary>
/// What release notes may say, and the release note a pull request carries
/// (#5179).
///
/// WHY IT EXISTS. Release notes are read by customers in three places: the
/// launcher's News tab, the site's News page and Discord. Ship checked only
/// that there was a title and a detail line (25 September), so on 26 and 27
/// September these went out anyway: "This is what players actually got from
/// demoting 1.1.92.1 through 1.1.95.4", "Place no longer throws walked is not
/// defined (fireWalked / PR #239)", "Server load order is kept after Fix
/// PutInServerOrder", "Autoplay uses WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS
/// instead of EnvironmentOptions that faulted CreateAsync on One", "Bar covers
/// whole run; every stop says why.#617 #618", and "Launcher 1.1.101" twice in
/// one list. A version in the title says nothing to the person reading it, and
/// a four-part dev number reads as a server address, which the News page check
/// (tests/test-public-news.ps1) refuses.
///
/// In the title, the body and every detail line it refuses: the word player
/// or players; an em dash; an issue or pull request number, "PR", "pull
/// request"; a code file name; our own shop words (demoting, worktree,
/// cherry-pick, squash, CI); an environment variable; a code identifier
/// (camelCase, or two or more joined capitalised words, such as
/// EnvironmentOptions or CreateAsync) unless it is one of
/// <see cref="AllowedNames"/>; a version number in the title, and a four-part
/// number anywhere; the same line twice; and a picture line none of the three
/// would draw (docs/NEWS-PICTURES.md). Each problem is one line saying what and
/// where.
///
/// The patterns came from PowerShell's -match, which ignores case, except
/// where it was -cmatch (CI, camelCase, joined capitalised words); each keeps
/// that, so the answers in tests/fixtures/note-rules-cases.json stand.
/// </summary>
public static class NoteRules
{
    public static readonly string[] AllowedNames =
    [
        "SkyUI", "SkyMP", "SkyrimPlatform", "GitHub", "YouTube", "TikTok", "VirusTotal",
        "WebView", "NirnLab", "SunHelm", "RaceMenu", "MaxOnline", "PayPal", "JContainers",
        "BodySlide", "QuickLoot", "SmartScreen",
    ];

    const RegexOptions I = RegexOptions.IgnoreCase;
    static readonly Regex LineBreak = new(@"\r?\n");
    static readonly Regex Space = new(@"\s+");
    static readonly Regex Bullet = new(@"^\s*-\s*\S", I);
    static readonly Regex BulletLead = new(@"^\s*-\s*", I);
    static readonly Regex Blank = new(@"^[\W_]*$", I);
    static readonly Regex Placeholder = new(@"^(test|testing|wip|update|updates|fix|fixes|changes|stuff|dev|build|misc)\W*$", I);
    static readonly Regex Version = new(@"\b\d+\.\d+\.\d+\b", I);
    static readonly Regex FourPart = new(@"\b\d{1,3}(\.\d{1,3}){3}\b", I);
    static readonly Regex Player = new(@"(?i)\bplayers?\b", I);
    static readonly Regex Hash = new(@"#\d+", I);
    static readonly Regex Pr = new(@"\bPR\b", I);
    static readonly Regex PullRequest = new(@"(?i)\bpull request", I);
    static readonly Regex CodeFile = new(@"(?i)\b[\w-]+\.(cs|ps1|psm1|js|ts|dll|json|exe|xaml|py|bat|cmd|pdb|txt|log)\b", I);
    static readonly Regex ShopWord = new(@"(?i)\b(demot(e|ed|ing)|worktrees?|cherry-?pick(ed)?|squash(ed)?)\b", I);
    static readonly Regex Ci = new(@"\bCI\b");
    static readonly Regex Variable = new(@"\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b", I);
    static readonly Regex Word = new(@"\b[A-Za-z][A-Za-z0-9]*\b");
    static readonly Regex Camel = new(@"^[a-z]+[A-Z][A-Za-z0-9]*$");
    static readonly Regex Pascal = new(@"^[A-Z][a-z]+([A-Z][a-z0-9]+)+$");

    /// <summary>A note has a title of three words or more that is not a placeholder, and a "- " line of 12 characters or more.</summary>
    public static string[] ShapeProblems(string? notes)
    {
        var problems = new List<string>();
        var lines = LineBreak.Split(notes ?? "");
        var title = (lines.FirstOrDefault(l => l.Trim().Length > 0) ?? "").Trim();
        var bullets = lines.Count(l => Bullet.IsMatch(l) && !NotePictures.IsPicture(l) && BulletLead.Replace(l, "").Trim().Length >= 12);
        var placeholder = Blank.IsMatch(title) || Placeholder.IsMatch(title);
        if (placeholder || Space.Split(title).Count(w => w.Length > 0) < 3)
            problems.Add($"the title '{title}' is too short to say what changed.");
        if (bullets < 1)
            problems.Add("there is no detail line: at least one line starting with \"- \".");
        return [.. problems];
    }

    /// <summary>What a note's words break, one line each.</summary>
    public static string[] Problems(string? notes)
    {
        var problems = new List<string>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var lines = LineBreak.Split(notes ?? "").Select(l => l.Trim()).Where(l => l.Length > 0);
        int n = 0;
        foreach (var raw in lines)
        {
            n++;
            var line = BulletLead.Replace(raw, "").Trim();
            var where = n == 1 ? "the title" : $"line {n}";
            var shortLine = line.Length > 60 ? line[..57] + "..." : line;

            if (!seen.Add(line.ToLowerInvariant())) { problems.Add($"{where} repeats an earlier line: '{shortLine}'"); continue; }

            if ((line.Contains("![") || line.Contains("](https://thornswood.net/news-")) && !(n > 1 && NotePictures.IsPicture(raw))) problems.Add($"{where} is a picture line nothing would draw; it is a line of its own under the headline, '- [what it shows](https://thornswood.net/news-<name>.webp)': '{shortLine}'");
            if (n == 1 && Version.IsMatch(line)) problems.Add($"the title names a version; say what changed instead: '{shortLine}'");
            if (FourPart.IsMatch(line)) problems.Add($"{where} has a four-part number, which reads as a server address: '{shortLine}'");
            if (Player.IsMatch(line)) problems.Add($"{where} says player; the people in the world are customers, testers or people: '{shortLine}'");
            if (line.Contains('—')) problems.Add($"{where} has an em dash; use a comma or a full stop: '{shortLine}'");
            if (Hash.IsMatch(line) || Pr.IsMatch(line) || PullRequest.IsMatch(line)) problems.Add($"{where} names an issue or pull request; say what changed for the person instead: '{shortLine}'");
            if (CodeFile.IsMatch(line)) problems.Add($"{where} names a code file: '{shortLine}'");
            var shop = ShopWord.Match(line);
            if (!shop.Success) shop = Ci.Match(line);
            if (shop.Success) problems.Add($"{where} uses a word from how we work, not from the game ({shop.Value}): '{shortLine}'");
            var variable = Variable.Match(line);
            if (variable.Success) problems.Add($"{where} names a setting or variable ({variable.Value}): '{shortLine}'");
            foreach (Match m in Word.Matches(line))
            {
                var w = m.Value;
                if (AllowedNames.Contains(w, StringComparer.OrdinalIgnoreCase)) continue;
                var camel = Camel.IsMatch(w);
                var pascal = Pascal.IsMatch(w);
                if (camel || pascal) { problems.Add($"{where} names something in the code ({w}): '{shortLine}'"); break; }
            }
        }
        return [.. problems];
    }

    /// <summary>Both: what a release's whole note is held to.</summary>
    public static string[] AllProblems(string? notes) => [.. ShapeProblems(notes), .. Problems(notes)];
}

/// <summary>
/// The pictures in a release note, and which pull request needs one.
///
/// WHY. Since 17 November 2026 a release can show pictures in Discord, on the
/// site and in the launcher, and until 23 December one release in 180 did. The new
/// menus went out on 23 December as thirteen lines of text: nothing where a note is
/// written said a picture could go in it, and nothing asked for one.
///
/// So a pull request that changes a file people look at, and has a note, brings
/// a picture of what changed, or says on a "No picture:" line why nothing
/// looks different. A picture the note names is in site/public at that commit:
/// the news post waits for the site to serve it, so a name with a slip in it
/// would hold every post after it.
/// </summary>
public static class NotePictures
{
    /// <summary>Earlier pull requests were written, and many queued, before the rule.</summary>
    public const int FirstPullRequest = 10250;
    const int MaxBytes = 4 * 1024 * 1024;   // what the launcher reads of one (NewsPictures.cs)

    // As site/public/news-pictures.js, bot_news.py and NewsPictures.cs read it.
    // A picture's line is a link to it. The "!" that makes a link a picture on
    // GitHub is optional: a cloud session's way to GitHub takes it off, so the
    // first release with pictures, on 23 December, showed four links.
    static readonly Regex Line = new(@"^\s*-\s+!?\[[^\]\r\n]*[^\]\s\uFEFF][^\]\r\n]*\]\(https://thornswood\.net/(news-[a-z0-9][a-z0-9-]{0,119}\.(?:png|jpg|webp))\)\s*$");
    static readonly Regex Caption = new(@"\[([^\]]*)\]");
    static readonly Regex Comment = new(@"(?s)<!--.*?-->");
    static readonly Regex Without = new(@"(?m)^[ \t]*No picture:[ \t]*(.*?)[ \t]*\r?$", RegexOptions.IgnoreCase);

    // The files whose own look people see: the game's pages, the launcher's and
    // the installer's windows, and the site's pages. What a change does to the
    // world itself is not read off a file's name.
    static readonly Regex Screen = new(@"^(game/ui/[^/]+\.(js|html|webp)|launcher/app/[^/]+\.axaml(\.cs)?|launcher/app/(Shell\w*|InstallWindow|StartWindow|AskBox|CardGrid|NavButton|MediaStrip|Themes|SystemLook)\.cs|site/public/(?!news-)[^/]+\.(js|css|html))$");

    public static bool IsPicture(string line) => Line.IsMatch(line) && Caption.Match(line).Groups[1].Length <= 160;

    /// <summary>The names of the pictures a note shows, in order.</summary>
    public static string[] Names(PrNote note) => [.. note.Details.Where(IsPicture).Select(d => Line.Match(d).Groups[1].Value)];

    /// <summary>What is wrong with a pull request's pictures, one line each. files is what it changed, forward
    /// slashes; sizeOf is a picture's size in bytes by its name in site/public, or -1 when it is not there.</summary>
    public static string[] Problems(string? body, IEnumerable<string> files, int number, Func<string, long> sizeOf)
    {
        var note = PrNote.Read(body);
        if (!note.Found || note.None) return [];
        var problems = new List<string>();
        var names = Names(note);
        foreach (var name in names)
        {
            var size = sizeOf(name);
            if (size < 0) problems.Add($"the picture {name} is not in site/public, so the news post would wait for it for ever. python scripts/dev/News-Picture.py puts one there.");
            else if (size > MaxBytes) problems.Add($"the picture {name} is {size:N0} bytes, and the launcher shows none over {MaxBytes:N0}. python scripts/dev/News-Picture.py makes it smaller.");
        }
        var why = Without.Match(Comment.Replace(body ?? "", ""));
        if (names.Length > 0 && why.Success) problems.Add("the note has a picture and a \"No picture:\" line; keep the one that is true.");
        else if (why.Success && why.Groups[1].Value.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length < 3) problems.Add("the \"No picture:\" line does not say why.");
        var screens = files.Where(f => Screen.IsMatch(f)).ToArray();
        if (number >= FirstPullRequest && screens.Length > 0 && names.Length == 0 && !why.Success)
            problems.Add($"this changes what people look at ({string.Join(", ", screens.Take(3))}{(screens.Length > 3 ? $" and {screens.Length - 3} more" : "")}) and its note has no picture. Put one under the headline (docs/NEWS-PICTURES.md says how), or, when nothing looks different, a line \"No picture: <why>\".");
        return [.. problems];
    }
}

/// <summary>The "Release note:" line of a pull request body (#5179), outside any HTML comment.</summary>
public sealed record PrNote(bool Found, bool None, string Headline, string[] Details, string Text, int Count)
{
    static readonly Regex Comment = new(@"(?s)<!--.*?-->");
    static readonly Regex LineBreak = new(@"\r?\n");
    static readonly Regex Label = new(@"^\s*(\*\*)?Release note:(\*\*)?\s*(.*?)\s*$", RegexOptions.IgnoreCase);
    static readonly Regex NoneWord = new(@"^(?i)none\.?$", RegexOptions.IgnoreCase);
    static readonly Regex Detail = new(@"^\s*-\s+\S", RegexOptions.IgnoreCase);

    public static PrNote Read(string? body)
    {
        var lines = LineBreak.Split(Comment.Replace(body ?? "", ""));
        var at = Enumerable.Range(0, lines.Length).Where(i => Label.IsMatch(lines[i])).ToArray();
        if (at.Length == 0) return new(false, false, "", [], "", 0);
        var headline = Label.Match(lines[at[0]]).Groups[3].Value.Trim();
        if (NoneWord.IsMatch(headline)) return new(true, true, headline, [], "", at.Length);
        var details = lines.Skip(at[0] + 1).TakeWhile(l => Detail.IsMatch(l)).Select(l => l.Trim()).ToArray();
        return new(true, false, headline, details, string.Join("\n", new[] { headline }.Concat(details)), at.Length);
    }

    /// <summary>What is wrong with a body's release note, one line each; none when it is right.
    /// Dependabot's pull requests only move the versions of what we build with, so they say none by rule.</summary>
    public static string[] Problems(string? body, string? author = "")
    {
        if (string.Equals(author, "dependabot[bot]", StringComparison.OrdinalIgnoreCase)) return [];
        var n = Read(body);
        var problems = new List<string>();
        if (!n.Found)
        {
            problems.Add("there is no \"Release note:\" line. Add one under \"For the Thornswood team\": \"Release note: none\" when nobody would notice the change, otherwise a headline people read and a \"- \" line under it.");
            return [.. problems];
        }
        if (n.Count > 1) problems.Add($"there are {n.Count} Release note lines; keep one, so the release says one thing for this change.");
        if (n.None) return [.. problems];
        if (n.Headline.Length == 0) problems.Add("the Release note line is empty: write a headline, or \"none\".");
        problems.AddRange(NoteRules.ShapeProblems(n.Text));
        problems.AddRange(NoteRules.Problems(n.Text));
        return [.. problems];
    }

    /// <summary>The notes of the pull requests a release carries, in merge order, joined into the release's note
    /// (<see cref="NewsPost"/>). A body whose note is none, or that has none, is left out; "" when none of them has
    /// a note. files is what each of the same pull requests changed, for the area of one that names none.</summary>
    public static string Join(IEnumerable<string?> bodies, IEnumerable<string[]?>? files = null) => NewsPost.Of(bodies, files).Text;
}

/// <summary>
/// The "News area:" line of a pull request (#10489): what its note is about.
///
/// WHY. A release's title was the first merged change's headline, whatever came
/// after it: on 27 December 2026 eighteen changes went out as "Old installs
/// leave Installed apps". And its lines stood in the order of the merges, with
/// repairs only Dev needed and tools only staff have among the rest. So each
/// note says what it is about, and from that one line come the title, the
/// headings, and who is told (Patrick's answers of 27 December, docs/DECIDED.md).
///
/// Two of the names are about who, not what. "Staff only": only staff can use
/// it, so only #staff-news is told. "Dev only": it repairs what only Dev ever
/// had, so Main is never told.
/// </summary>
public static class NewsArea
{
    /// <summary>Earlier pull requests were written, and many queued, before the line was asked for.</summary>
    public const int FirstPullRequest = 10750;
    public const string Other = "Other";
    public const string StaffOnly = "Staff only";
    public const string DevOnly = "Dev only";

    /// <summary>In the order their headings stand in a post.</summary>
    public static readonly string[] All =
    [
        "Dungeons", "Combat", "Magic", "Skills", "Characters", "Crafting", "Trade", "Homes", "Factions", "Quests",
        "Travel", "World", "Creatures", "Menus", "Chat", "Launcher", "Website", "Discord", "Server", Other, DevOnly, StaffOnly,
    ];

    /// <summary>How an area reads after "Changes to".</summary>
    static readonly Dictionary<string, string> Alone = new() { ["World"] = "the world", ["Launcher"] = "the launcher", ["Website"] = "the website", ["Server"] = "the server", ["Discord"] = "Discord", [Other] = "the game" };

    static readonly Regex Comment = new(@"(?s)<!--.*?-->");
    static readonly Regex Line = new(@"(?m)^[ \t]*News area:[ \t]*(.*?)[ \t]*\r?$", RegexOptions.IgnoreCase);
    // "- [Magic] A line about something else than the rest of its note."
    static readonly Regex Tagged = new(@"^\s*-\s+\[([^\]\r\n]{1,20})\]\s+(?=[^\s(])");
    static readonly Regex Leans = new(@"^\s*-\s+(it|its|they|their|them|this|these|that|those|he|she|both|so)\b", RegexOptions.IgnoreCase);

    static string? Known(string word) => All.FirstOrDefault(n => string.Equals(n, word.Trim().TrimEnd('.'), StringComparison.OrdinalIgnoreCase));

    static string? Written(string? body)
    {
        var m = Line.Match(Comment.Replace(body ?? "", ""));
        return m.Success ? m.Groups[1].Value : null;
    }

    /// <summary>The area a pull request names. One that names none is read off its files, as far as they tell.</summary>
    public static string Of(string? body, string[]? files)
    {
        if (Written(body) is { } word && Known(word) is { } named) return named;
        bool Under(params string[] folders) => files is { Length: > 0 } && files.All(f => folders.Append("docs/").Append("tests/").Any(d => f.StartsWith(d, StringComparison.Ordinal)));
        return Under("launcher/", "installer/") ? "Launcher" : Under("site/") ? "Website" : Under("bot/") ? "Discord" : Other;
    }

    /// <summary>A detail line without the area it names for itself, and that area, or its note's.</summary>
    public static (string Area, string Line) OfLine(string line, string noteArea)
    {
        var m = Tagged.Match(line);
        return m.Success && Known(m.Groups[1].Value) is { } own ? (own, "- " + line[m.Length..].Trim()) : (noteArea, line);
    }

    /// <summary>Whether a line can only be read under its note's headline.</summary>
    public static bool LeansOnHeadline(string line) => Leans.IsMatch(line);

    /// <summary>The title of a post with several changes: their areas, the ones with the most lines first, three at most.</summary>
    public static string Title(IEnumerable<string> lineAreas)
    {
        var told = lineAreas.Where(a => a != StaffOnly && a != DevOnly).ToArray();
        var order = told.Where(a => a != Other).GroupBy(a => a).OrderByDescending(g => g.Count()).ThenBy(g => Array.IndexOf(All, g.Key)).Select(g => g.Key).ToArray();
        if (order.Length == 0) return told.Length > 0 ? "Changes to " + Alone[Other] : lineAreas.Contains(StaffOnly) ? "Changes to staff tools" : "Repairs on Dev";
        if (order.Length == 1) return "Changes to " + (Alone.TryGetValue(order[0], out var said) ? said : order[0].ToLowerInvariant());
        var three = order.Take(3).Select((a, at) => at == 0 || a == "Discord" ? a : a.ToLowerInvariant()).ToArray();
        return order.Length > 3 ? string.Join(", ", three) + " and more" : string.Join(", ", three[..^1]) + " and " + three[^1];
    }

    /// <summary>Whether a line is a title <see cref="Title"/> made, which says nothing of any one change.</summary>
    public static bool IsTitle(string line)
    {
        line = line.Trim();
        if (line is "Changes to staff tools" or "Repairs on Dev") return true;
        if (line.StartsWith("Changes to ", StringComparison.Ordinal)) return All.Any(a => line[11..] == (Alone.TryGetValue(a, out var said) ? said : a.ToLowerInvariant()));
        var parts = Regex.Split(line, @"\s*,\s*|\s+and\s+");
        return parts.Length > 1 && parts.All(p => p == "more" || Known(p) is not null);
    }

    /// <summary>What is wrong with a pull request's area line, and with a first detail that would lose its meaning
    /// beside other changes, one line each. number below FirstPullRequest is asked only that what it says is right.</summary>
    public static string[] Problems(string? body, int number)
    {
        var note = PrNote.Read(body);
        if (!note.Found || note.None) return [];
        var problems = new List<string>();
        var list = string.Join(", ", All);
        var written = Written(body);
        if (string.IsNullOrEmpty(written))
        {
            if (number >= FirstPullRequest) problems.Add($"there is no \"News area:\" line under the note. Say what the note is about, in one of these: {list}. \"{StaffOnly}\" is for what only staff can use: #staff-news is told and nobody else. \"{DevOnly}\" is for the repair of a fault only Dev ever had: Main is never told. And when people cannot use it yet, because the rest of the feature is still to come, the note is \"none\", and the pull request that lets them use it tells all of it.");
        }
        else if (Known(written) is null) problems.Add($"\"{written}\" is no news area. It is one of: {list}.");
        foreach (var d in note.Details.Where(d => !NotePictures.IsPicture(d)))
            if (Tagged.Match(d) is { Success: true } m && Known(m.Groups[1].Value) is null) problems.Add($"\"[{m.Groups[1].Value}]\" is no news area. It is one of: {list}.");
        if (number >= FirstPullRequest && note.Details.FirstOrDefault(d => !NotePictures.IsPicture(d)) is { } first && LeansOnHeadline(OfLine(first, Other).Line))
            problems.Add("the first detail line starts by pointing at the headline. Beside other changes only the detail lines are shown, so say in it what changed.");
        return [.. problems];
    }
}

/// <summary>
/// A post of the news: a title, and what changed under a heading for each area.
///
///     Launcher, dungeons and trade
///     ### Dungeons
///     - The road camp no longer takes places away from the bandits inside the cave.
///     ### Launcher
///     - When a check at the end of the install fails, setup says which one.
///
/// It is the body of a build's Release and of a Main update's, and what the bot
/// makes of several builds or of a day's website and Discord changes. The site
/// (site/lib/news.js), the bot (bot/bot_news.py) and the launcher
/// (launcher/app/ReleaseNews.cs) read it, and none of them joins or sorts.
///
/// EACH CHANGE ONCE (#10489). One change keeps its headline as the title. With
/// several, no headline is a line: it says what its own details say, so until
/// then most changes were told twice in one post (170 of the 248 notes of
/// builds 1.3.230 to 1.3.306). A headline stays only when its first detail
/// cannot be read without it ("It opens by itself"), which the "Release note"
/// check refuses from NewsArea.FirstPullRequest on. NoteRepeats.cs, in that
/// check, is what keeps two pull requests from telling one thing.
/// </summary>
public sealed class NewsPost
{
    const string Heading = "### ";
    static readonly Regex LineBreak = new(@"\r?\n");
    static readonly Regex Lead = new(@"^\s*-\s*");
    static readonly Regex WasNothing = new(@"^\s*nothing people would notice\b", RegexOptions.IgnoreCase);
    public const string Quiet = "Various bug fixes and improvements";

    public string Title { get; private set; } = "";
    public List<(string Area, string Line)> Lines { get; } = [];

    /// <summary>The post as it is written; "" when it tells nothing.</summary>
    public string Text => Lines.Count == 0 ? "" : string.Join("\n", new[] { Title }.Concat(
        NewsArea.All.Select(a => (Area: a, Its: Lines.Where(l => l.Area == a).ToArray())).Where(g => g.Its.Length > 0)
            .SelectMany(g => g.Its.Select(l => l.Line).Prepend(Heading + g.Area))));

    /// <summary>Puts changes together, each line once, in their order. One with nothing left but pictures tells nothing.</summary>
    static NewsPost Together(IEnumerable<NewsPost> changes)
    {
        var post = new NewsPost();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var from = new List<NewsPost>();
        foreach (var c in changes.Where(c => c.Lines.Any(l => !NotePictures.IsPicture(l.Line))))
        {
            var fresh = c.Lines.Where(l => seen.Add(Lead.Replace(l.Line, "").Trim().ToLowerInvariant())).ToArray();
            if (fresh.Length == 0) continue;
            from.Add(c);
            foreach (var l in fresh)
            {
                if (!NewsArea.IsTitle(c.Title) && c.Lines.First(x => !NotePictures.IsPicture(x.Line)) == l && NewsArea.LeansOnHeadline(l.Line)) post.Lines.Add((l.Area, "- " + c.Title));
                post.Lines.Add(l);
            }
        }
        if (from.Count == 0) return post;
        post.Title = from.Count == 1 ? from[0].Title : NewsArea.Title(post.Lines.Where(l => !NotePictures.IsPicture(l.Line)).Select(l => l.Area));
        if (from.Count == 1) post.Lines.RemoveAll(l => l.Line == "- " + post.Title);
        return post;
    }

    static IEnumerable<NewsPost> Changes(IEnumerable<string?> bodies, IEnumerable<string[]?>? files)
    {
        var paths = files?.ToArray() ?? [];
        return bodies.Select((body, i) =>
        {
            var c = new NewsPost();
            var n = PrNote.Read(body);
            if (!n.Found || n.None || n.Headline.Length == 0) return c;
            var area = NewsArea.Of(body, i < paths.Length ? paths[i] : null);
            c.Title = n.Headline;
            c.Lines.AddRange(n.Details.Select(d => NewsArea.OfLine(d, area)));
            return c;
        });
    }

    /// <summary>The post of these pull requests' notes.</summary>
    public static NewsPost Of(IEnumerable<string?> bodies, IEnumerable<string[]?>? files = null) => Together(Changes(bodies, files));

    /// <summary>The post of a day's website and Discord changes, which are live for everybody at once: what everybody
    /// is told, or what only staff are.</summary>
    public static string OfDay(IEnumerable<string?> bodies, IEnumerable<string[]?>? files, bool staff)
    {
        var changes = Changes(bodies, files).ToArray();
        foreach (var c in changes) c.Lines.RemoveAll(l => (l.Area is NewsArea.StaffOnly or NewsArea.DevOnly) != staff);
        return Together(changes).Text;
    }

    /// <summary>A post as it was written. A line under no heading, as in the Releases from before there were any, is in Other.</summary>
    public static NewsPost Read(string? body)
    {
        var post = new NewsPost();
        if (string.IsNullOrWhiteSpace(body) || WasNothing.IsMatch(body)) return post;
        var area = NewsArea.Other;
        foreach (var line in LineBreak.Split(body).Select(l => l.Trim()).Where(l => l.Length > 0))
        {
            if (post.Title.Length == 0) post.Title = line;
            else if (line.StartsWith(Heading, StringComparison.Ordinal)) area = NewsArea.All.FirstOrDefault(a => a == line[Heading.Length..]) ?? NewsArea.Other;
            else if (line.StartsWith("- ", StringComparison.Ordinal)) post.Lines.Add((area, line));
        }
        return post;
    }

    /// <summary>One post of several builds' Releases, oldest first; "" when all of them were quiet. A Main update's
    /// leaves out what was only ever wrong on Dev, and its title never speaks of what only staff have. told is
    /// the Releases whose lines went out already: a hotfix's fix is also in the next build of main.</summary>
    public static string OfBuilds(IEnumerable<string?> releases, bool main, IEnumerable<string?>? told = null)
    {
        var builds = releases.Select(Read).ToArray();
        if (main) foreach (var b in builds) b.Lines.RemoveAll(l => l.Area == NewsArea.DevOnly);
        var had = (told ?? []).SelectMany(t => Read(t).Lines.Select(l => l.Line)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var b in builds) b.Lines.RemoveAll(l => had.Contains(l.Line));
        var post = Together(builds);
        if (main && post.Lines.Count > 0 && post.Lines.All(l => l.Area == NewsArea.StaffOnly)) post.Title = Quiet;
        return post.Text;
    }

    /// <summary>One pull request's note out of several, for the engine pin, which carries the engine's: the title and
    /// "- " lines, each line saying its own area where that is not Area, and what the notes said in its favour.</summary>
    public static (string Note, string Area) AsOneNote(IEnumerable<string?> bodies)
    {
        var post = Of(bodies);
        if (post.Lines.Count == 0) return ("", NewsArea.Other);
        var area = post.Lines.GroupBy(l => l.Area).OrderByDescending(g => g.Count()).First().Key;
        return (string.Join("\n", post.Lines.Select(l => l.Area == area || NotePictures.IsPicture(l.Line) ? l.Line : $"- [{l.Area}] {Lead.Replace(l.Line, "")}").Prepend(post.Title)), area);
    }
}
