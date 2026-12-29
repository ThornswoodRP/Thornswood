#nullable enable
using System.Text.Json;

namespace Thornswood.DeployAgent;

/// <summary>What a swap of a server's files is about to do, written in the
/// server's folder before the first file moves and removed once the server
/// runs one whole set of files again (#9605). Until then the list of what had
/// moved was only in the agent's memory, so a put-back that failed, or an
/// agent that ended part way, left a folder only a person could put right.
///
/// It holds what was there before and not how far the swap got: the folder
/// says that. Prev holds the old files, moved there or copied, so an old file
/// that is in Prev has to come back, one that is not never left or is back
/// already, and a file that was not there before has to go. PutBack can
/// therefore be cut short and run again. Port is the server's own, since its
/// settings can be one of the files that moved.</summary>
public sealed record SwapNote(string Prev, string Stage, int Port, List<SwapNote.Item> Items, SwapNote.SaveSwap? Saves = null)
{
    /// <summary>A swap of items in the saves (#9569) the gate was asked for
    /// and has not answered: the line, when it was asked, whether the gate
    /// said it waits its turn, and the id the gate gave the run ("" until it
    /// did). It is the gate's run, so it goes on when the agent ends.</summary>
    public sealed record SaveSwap(string Line, string BegunUtc, bool Waited, string Run);

    /// <summary>One file or folder of the swap: its place under the server's
    /// folder, its place under Prev, and whether it was there before.</summary>
    public sealed record Item(string At, string Kept, bool Had);

    public const string Name = ".agent-swap.json";

    static string PathIn(string root) => Path.Join(root, Name);

    /// <summary>Throws when it cannot be written, or would not be taken back
    /// by Read: a swap with no note must not start.</summary>
    public void Write(string root)
    {
        Check(root);
        Files.WriteWhole(PathIn(root), JsonSerializer.SerializeToUtf8Bytes(this));
    }

    public static void Clear(string root) => File.Delete(PathIn(root));

    /// <summary>The note of a swap that did not end, or null when there is
    /// none. Throws InvalidDataException for one that does not read or names
    /// a place outside the server's folder.</summary>
    public static SwapNote? Read(string root)
    {
        if (!File.Exists(PathIn(root))) return null;
        SwapNote? n;
        try { n = JsonSerializer.Deserialize<SwapNote>(File.ReadAllBytes(PathIn(root))); }
        catch (JsonException e) { throw new InvalidDataException($"{Name} does not read: {e.Message}"); }
        if (n?.Prev == null || n.Stage == null || n.Items == null) throw new InvalidDataException($"{Name} does not say what was swapped");
        n.Check(root);
        return n;
    }

    void Check(string root)
    {
        if (Port <= 0) throw new InvalidDataException($"{Name} names no port");
        if (Saves != null && (string.IsNullOrEmpty(Saves.Line) || string.IsNullOrEmpty(Saves.BegunUtc) || Saves.Run == null)) throw new InvalidDataException($"{Name} does not say which swap of the saves was asked for");
        if (!Prev.StartsWith(".prev-", StringComparison.Ordinal)) throw new InvalidDataException($"{Name} names {Prev}, which is not a folder a swap keeps");
        foreach (var p in Items.SelectMany(i => new[] { i.At, Path.Join(Prev, i.Kept) }).Append(Prev).Append(Stage))
            if (!Inside(root, p)) throw new InvalidDataException($"{Name} names {p}, which is not in the server's folder");
    }

    /// <summary>Whether another swap or put-back was made after this one: its
    /// folder has a later stamp. The files are then that one's.</summary>
    public bool Overtaken(string root)
    {
        var mine = Prev[".prev-".Length..];
        return Directory.EnumerateDirectories(root).Select(d => Path.GetFileName(d)!)
            .Any(n => new[] { ".prev-", ".undone-" }.Any(k => n.StartsWith(k, StringComparison.Ordinal) && string.CompareOrdinal(n[k.Length..], mine) > 0));
    }

    static bool Inside(string root, string rel)
    {
        if (string.IsNullOrEmpty(rel) || Path.IsPathRooted(rel)) return false;
        var r = Path.GetRelativePath(Path.GetFullPath(root), Path.GetFullPath(Path.Join(root, rel)));
        return r != "." && r != ".." && !r.StartsWith(".." + Path.DirectorySeparatorChar) && !Path.IsPathRooted(r);
    }

    /// <summary>Puts every old file back, the server being stopped, and moves
    /// what the swap put in to the stage. "" when the folder is as it was
    /// before the swap; otherwise what could not be moved, with the rest put
    /// back and the note left to finish from.</summary>
    public string PutBack(string root, Action<string> log)
    {
        var left = new List<string>();
        foreach (var i in Enumerable.Reverse(Items))
        {
            var at = Path.Join(root, i.At);
            var kept = Path.Join(root, Prev, i.Kept);
            var there = Exists(kept);
            // Never moved, or back already.
            if (i.Had && !there)
            {
                if (!Exists(at)) { left.Add(i.At); log($"THE OLD {i.At} IS NOWHERE: it is not in {Prev} and not in its place"); }
                continue;
            }
            try
            {
                if (Exists(at)) Move(at, FreeIn(Path.Join(root, Stage, "undone"), i.At));
                if (there) Move(kept, at);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { left.Add(i.At); log($"COULD NOT PUT THE OLD {i.At} BACK: {e.Message}"); }
        }
        return left.Count == 0 ? "" : $"{left.Count} of {Items.Count} not put back: {string.Join(", ", left.Take(3))}";
    }

    static bool Exists(string p) => File.Exists(p) || Directory.Exists(p);

    static void Move(string from, string to)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(to)!);
        if (Directory.Exists(from)) Directory.Move(from, to); else File.Move(from, to);
    }

    /// <summary>A place no earlier try has used, so a put-back run again never
    /// stops on what the one before it took out.</summary>
    static string FreeIn(string dir, string rel)
    {
        for (var n = 1; ; n++)
        {
            var p = Path.Join(dir, n.ToString(), rel);
            if (!Exists(p)) return p;
        }
    }
}
