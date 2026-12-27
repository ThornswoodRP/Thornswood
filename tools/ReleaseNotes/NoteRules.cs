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

    /// <summary>The notes of the pull requests a release carries, in merge order, joined into the release's note:
    /// the first one's headline is the title, its details follow, and each later one gives its headline as a
    /// "- " line and then its own details. A line already there is not written twice; a body whose note is
    /// none, or that has none, is left out. "" when none of them has a note.</summary>
    public static string Join(IEnumerable<string?> bodies)
    {
        var lead = new Regex(@"^\s*-\s*", RegexOptions.IgnoreCase);
        var outLines = new List<string>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        void Add(string line)
        {
            if (seen.Add(lead.Replace(line, "").Trim().ToLowerInvariant())) outLines.Add(line);
        }
        foreach (var body in bodies)
        {
            var n = Read(body);
            if (!n.Found || n.None || n.Headline.Length == 0) continue;
            Add(outLines.Count == 0 ? n.Headline : "- " + n.Headline);
            foreach (var d in n.Details) Add(d);
        }
        return string.Join("\n", outLines);
    }
}
