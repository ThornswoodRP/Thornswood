#nullable enable
using Thornswood.DeployAgent;
using Xunit;

namespace Thornswood.DeployAgent.Tests;

/// <summary>The note a swap leaves so its put-back can be finished later (#9605).</summary>
public sealed class SwapNoteTests : IDisposable
{
    readonly string root = Directory.CreateTempSubdirectory("tw-note-").FullName;
    readonly List<string> said = new();
    static readonly SwapNote Note = new(".prev-1", ".agent-stage-1", 7787,
        [new("tables", "tables", true), new("a.js", "a.js", true), new("new.js", "new.js", false), new("dist/b.js", "dist/b.js", true)]);

    public void Dispose() => Directory.Delete(root, true);

    void Put(string rel, string text)
    {
        var p = Path.Join(root, rel);
        Directory.CreateDirectory(Path.GetDirectoryName(p)!);
        File.WriteAllText(p, text);
    }

    string Has(string rel) => File.Exists(Path.Join(root, rel)) ? File.ReadAllText(Path.Join(root, rel)) : "(none)";

    /// <summary>The folder with the first steps of the swap done: each item is
    /// two, the old one out and the new one in.</summary>
    void SwappedAsFarAs(int steps)
    {
        var n = 0;
        foreach (var (rel, had) in new[] { ("tables/t.json", true), ("a.js", true), ("new.js", false), ("dist/b.js", true) })
        {
            var gone = n++ < steps;
            var placed = n++ < steps;
            if (had) Put(gone ? ".prev-1/" + rel : rel, "old");
            if (placed) Put(rel, "new");
        }
    }

    void IsAsBefore()
    {
        Assert.Equal(("old", "old", "(none)", "old"), (Has("tables/t.json"), Has("a.js"), Has("new.js"), Has("dist/b.js")));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    [InlineData(4)]
    [InlineData(5)]
    [InlineData(6)]
    [InlineData(7)]
    [InlineData(8)]
    public void ASwapCutShortAnywhereIsPutBackFromItsNote(int steps)
    {
        SwappedAsFarAs(steps);
        Note.Write(root);
        Assert.Equal("", SwapNote.Read(root)!.PutBack(root, said.Add));
        IsAsBefore();
        // Again, as after an agent that ended before it cleared the note.
        Assert.Equal("", SwapNote.Read(root)!.PutBack(root, said.Add));
        IsAsBefore();
        SwapNote.Clear(root);
        Assert.Null(SwapNote.Read(root));
    }

    [Fact]
    public void AnOldFileThatIsNowhereIsSaidAndTheRestGoesBack()
    {
        SwappedAsFarAs(8);
        File.Delete(Path.Join(root, ".prev-1/a.js"));
        File.Delete(Path.Join(root, "a.js"));
        Assert.Contains("a.js", Note.PutBack(root, said.Add));
        Assert.Equal(("old", "(none)", "old"), (Has("tables/t.json"), Has("new.js"), Has("dist/b.js")));
        Assert.Contains(said, l => l.Contains("THE OLD a.js IS NOWHERE"));
    }

    [Theory]
    [InlineData("{")]
    [InlineData("{}")]
    [InlineData("{\"Prev\":\".prev-1\",\"Stage\":\".s\",\"Port\":7787,\"Items\":[{\"At\":\"../x\",\"Kept\":\"x\",\"Had\":true}]}")]
    [InlineData("{\"Prev\":\"..\",\"Stage\":\".s\",\"Port\":7787,\"Items\":[]}")]
    [InlineData("{\"Prev\":\".prev-1\",\"Stage\":\".s\",\"Items\":[]}")]
    public void ANoteThatCannotBeTrustedMovesNothing(string text)
    {
        Put(SwapNote.Name, text);
        Assert.Throws<InvalidDataException>(() => SwapNote.Read(root));
    }

    [Fact]
    public void ANoteThatNamesAPlaceOutsideTheFolderIsNotWritten()
    {
        Assert.Throws<InvalidDataException>(() => (Note with { Items = [new("../x", "x", true)] }).Write(root));
        Assert.Null(SwapNote.Read(root));
    }

    [Fact]
    public void APutBackThatFailsIsFinishedByTheNextOne()
    {
        SwappedAsFarAs(8);
        // A file where the stage should be: nothing new can be moved out.
        Put(".agent-stage-1", "in the way");
        Assert.Contains("not put back", Note.PutBack(root, said.Add));
        Assert.Contains(said, l => l.Contains("COULD NOT PUT THE OLD a.js BACK"));
        File.Delete(Path.Join(root, ".agent-stage-1"));
        Assert.Equal("", Note.PutBack(root, said.Add));
        IsAsBefore();
    }
}
