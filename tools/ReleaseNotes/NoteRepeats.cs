using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Thornswood.ReleaseNotes;

/// <summary>One line people have been told, and where: "build-1.3.290", or "pull request 10263".</summary>
public sealed record ToldLine(string Where, string Line);

/// <summary>
/// Whether a pull request's note tells people something they were already told
/// (#10489).
///
/// WHY. A feature lands in several pull requests, and each wrote its own note:
/// swimming in heavy armour was announced in two posts, the second bow in two,
/// staff announcements in three, the fishing file in three, each time in other
/// words. Nothing compared a new note with what had gone out. So the check does
/// while the note can still be changed: against the published builds' notes and
/// the notes of pull requests merged or on their way in (told.js gathers them).
///
/// HOW TWO LINES ARE COMPARED. By the words that carry meaning, cut to their
/// stem, each counted for how rare it is among everything told: "rabbit" says
/// more than "opens". Two lines are one thing told twice when they share
/// three such words or more and those are half the weight of both. Tried on the
/// 248 notes of builds 1.3.230 to 1.3.306 before it was turned on.
///
/// It can be wrong, since two changes can be about one thing: the author then
/// says so on a line, "Not a repeat: why".
/// </summary>
public static class NoteRepeats
{
    const double Alike = 0.5;
    const int SharedWords = 3;

    static readonly Regex Comment = new(@"(?s)<!--.*?-->");
    static readonly Regex Excuse = new(@"(?m)^[ \t]*Not a repeat:[ \t]*(.*?)[ \t]*\r?$", RegexOptions.IgnoreCase);
    static readonly Regex Link = new(@"\]\(http[^)]*\)");
    static readonly Regex Owner = new(@"['’]s\b");
    static readonly Regex Word = new(@"[a-z0-9]{2,}");
    static readonly Regex Bullet = new(@"^\s*-\s*");
    static readonly HashSet<string> Small = [.. ("a an the and or of to in on at for with by from it its is are was were be been now no not that this they " +
        "their them you your who when where what which while as so than then into out up off over after before still can could will would has have had do " +
        "does did only own one each every any all more most also instead again there here if but between longer same other others somebody anybody people person")
        .Split(' ', StringSplitOptions.RemoveEmptyEntries)];
    static readonly string[] Endings = ["ings", "ing", "ied", "ies", "ed", "es", "s", "ly"];

    static string Stem(string w)
    {
        var end = Endings.FirstOrDefault(e => w.EndsWith(e, StringComparison.Ordinal) && w.Length - e.Length >= 3);
        if (end is not null) w = w[..^end.Length];
        if (w.Length > 3 && w[^1] == w[^2]) w = w[..^1];
        return w.TrimEnd('e');
    }

    internal static HashSet<string> Words(string line) =>
        [.. Word.Matches(Owner.Replace(Link.Replace(line, "").ToLowerInvariant(), "")).Select(m => m.Value).Where(w => !Small.Contains(w)).Select(Stem)];

    /// <summary>The lines of a note that tell something: its headline and its details, no picture, heading or title made of areas.</summary>
    static IEnumerable<string> Telling(IEnumerable<string> lines) =>
        lines.Select(l => NewsArea.OfLine(l, "").Line.Trim()).Where(l => l.Length > 0 && !l.StartsWith("### ", StringComparison.Ordinal) && !NotePictures.IsPicture(l) && !NewsArea.IsTitle(l))
            .Select(l => Bullet.Replace(l, ""));

    /// <summary>What told.js wrote: { "releases": [{ "tag", "body" }], "pulls": [{ "number", "body" }] }.</summary>
    public static ToldLine[] Read(string json)
    {
        using var doc = JsonDocument.Parse(json);
        var told = new List<ToldLine>();
        foreach (var r in doc.RootElement.GetProperty("releases").EnumerateArray())
            told.AddRange(Telling((r.GetProperty("body").GetString() ?? "").Split('\n')).Select(l => new ToldLine(r.GetProperty("tag").GetString() ?? "", l)));
        foreach (var p in doc.RootElement.GetProperty("pulls").EnumerateArray())
        {
            var n = PrNote.Read(p.GetProperty("body").GetString());
            if (n.Found && !n.None) told.AddRange(Telling(n.Text.Split('\n')).Select(l => new ToldLine($"pull request {p.GetProperty("number").GetInt32()}", l)));
        }
        return [.. told];
    }

    /// <summary>Each line of the body's note that was already told, with where and how it was said there.</summary>
    public static (string Line, ToldLine Told)[] Find(string? body, IReadOnlyCollection<ToldLine> told)
    {
        var note = PrNote.Read(body);
        if (!note.Found || note.None || told.Count == 0) return [];
        var before = told.Select(t => (Told: t, Words: Words(t.Line))).ToArray();
        var mine = Telling(note.Text.Split('\n')).Select(l => (Line: l, Words: Words(l))).ToArray();
        var count = before.Select(b => b.Words).Concat(mine.Select(m => m.Words)).SelectMany(w => w).GroupBy(w => w).ToDictionary(g => g.Key, g => g.Count());
        double lines = before.Length + mine.Length;
        double Weight(IEnumerable<string> words) => words.Sum(w => Math.Pow(Math.Log(1 + lines / count[w]), 2));
        double Likeness(HashSet<string> a, HashSet<string> b)
        {
            var shared = a.Where(b.Contains).ToArray();
            return shared.Length < SharedWords ? 0 : Weight(shared) / Math.Sqrt(Weight(a) * Weight(b));
        }
        return [.. mine.Select(m => (m.Line, Best: before.Select(b => (b.Told, Like: Likeness(m.Words, b.Words))).MaxBy(x => x.Like)))
            .Where(x => x.Best.Like >= Alike).Select(x => (x.Line, x.Best.Told))];
    }

    /// <summary>The repeats, one line each, or none when the body says why it is no repeat.</summary>
    public static string[] Problems(string? body, IReadOnlyCollection<ToldLine> told)
    {
        var why = Excuse.Match(Comment.Replace(body ?? "", ""));
        if (why.Success && why.Groups[1].Value.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length < 3) return ["the \"Not a repeat:\" line does not say why."];
        return why.Success ? [] : [.. Find(body, told).Select(r => $"'{r.Line}' looks like what people were already told by {r.Told.Where}: '{r.Told.Line}'")];
    }
}
