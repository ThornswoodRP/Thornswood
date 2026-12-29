using System;
using System.IO;
using System.Linq;

namespace Thornswood.ReleaseNotes;

/// <summary>thornswood-notes. Exit codes: 0 the note is right, 1 it is not (each
/// problem on a STOP line), 2 a usage mistake or a file that cannot be read.</summary>
public static class Program
{
    const string Usage = """
        thornswood-notes pr --body-file <file> [--author <login>]
                            [--files-from <file> --root <checkout> [--number <n>]]
                            [--area] [--told <file>]

        pr     the "Release note:" line of a pull request body, as the
               "Release note" check (.github/workflows/pr-body.yml) holds it:
               there is one, and it says none or is a note a release can
               carry as written. With the paths the pull request changed, one
               to a line, and its checkout, its pictures and its "News area:"
               line too (NotePictures.Problems, NewsArea.Problems); with no
               number it is a new one. --area asks for the "News area:" line
               without the paths, as the engine's own check does. With what people were already told
               (told.js), whether it tells them again (NoteRepeats.Problems).
        """;

    public static int Main(string[] args) => Run(args, Console.Out);

    internal static int Run(string[] args, TextWriter o)
    {
        if (args.Length == 0 || args[0] is "-h" or "--help" or "help") { o.WriteLine(Usage); return args.Length == 0 ? 2 : 0; }
        var verb = args[0];
        var rest = args[1..];
        try
        {
            return verb switch
            {
                "pr" => Pr(rest, o),
                _ => UsageMistake(o, $"not understood: {string.Join(' ', args)}"),
            };
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            o.WriteLine($"STOP  {e.Message}");
            return 2;
        }
    }

    static int UsageMistake(TextWriter o, string what) { o.WriteLine($"{what}\n\n{Usage}"); return 2; }

    static int Pr(string[] rest, TextWriter o)
    {
        string? bodyFile = null, author = "", filesFrom = null, root = null, toldFile = null;
        int number = int.MaxValue;
        bool area = false;
        for (int i = 0; i < rest.Length; i++)
        {
            if (rest[i] == "--body-file" && i + 1 < rest.Length) bodyFile = rest[++i];
            else if (rest[i] == "--author" && i + 1 < rest.Length) author = rest[++i];
            else if (rest[i] == "--files-from" && i + 1 < rest.Length) filesFrom = rest[++i];
            else if (rest[i] == "--root" && i + 1 < rest.Length) root = rest[++i];
            else if (rest[i] == "--area") area = true;
            else if (rest[i] == "--told" && i + 1 < rest.Length) toldFile = rest[++i];
            else if (rest[i] == "--number" && i + 1 < rest.Length && int.TryParse(rest[i + 1], out number)) i++;
            else return UsageMistake(o, $"not understood: {rest[i]}");
        }
        if (filesFrom is null != root is null) return UsageMistake(o, "--files-from and --root go together");
        if (bodyFile is null) return UsageMistake(o, "pr needs --body-file");
        if (!File.Exists(bodyFile)) { o.WriteLine($"STOP  no body file at {bodyFile}"); return 1; }
        var body = File.ReadAllText(bodyFile);

        var problems = PrNote.Problems(body, author);
        if (filesFrom is not null)
        {
            var site = Path.Join(root!, "site", "public");
            if (!Directory.Exists(site)) { o.WriteLine($"STOP  no site/public under {root}"); return 2; }
            problems = [.. problems, .. NotePictures.Problems(body, File.ReadAllLines(filesFrom).Select(f => f.Trim().Replace('\\', '/')), number,
                name => new FileInfo(Path.Join(site, name)) is { Exists: true } f ? f.Length : -1), .. NewsArea.Problems(body, number)];
        }
        else if (area) problems = [.. problems, .. NewsArea.Problems(body, number)];
        if (toldFile is not null)
        {
            var again = NoteRepeats.Problems(body, NoteRepeats.Read(File.ReadAllText(toldFile)));
            if (again.Length > 0 && number >= NewsArea.FirstPullRequest)
                problems = [.. problems, .. again, "take out what was told before; when nothing is left, the note is \"none\". When it only sounds alike, say why on a line of its own: \"Not a repeat: <why>\"."];
            else foreach (var a in again) o.WriteLine($"      {a}");
        }
        if (problems.Length > 0)
        {
            foreach (var p in problems) o.WriteLine($"STOP  release note: {p}");
            o.WriteLine("Edit the pull request body and this check runs again by itself. docs/guide/release-to-dev.md, \"Say so, then write the note\", has the shape.");
            return 1;
        }
        var n = PrNote.Read(body);
        if (string.Equals(author, "dependabot[bot]", StringComparison.OrdinalIgnoreCase)) o.WriteLine("PASS  release note: none, by rule for a Dependabot pull request");
        else if (n.None) o.WriteLine("PASS  release note: none (nobody would notice this change)");
        else
        {
            o.WriteLine("PASS  release note, as the release will carry it:");
            foreach (var l in n.Text.Split('\n')) o.WriteLine($"      {l}");
        }
        return 0;
    }
}
