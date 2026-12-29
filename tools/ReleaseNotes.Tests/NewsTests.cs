using Xunit;

namespace Thornswood.ReleaseNotes.Tests;

/// <summary>A post of the news tells each change once, under the heading of its
/// area and to the people it is for, and a note that tells people something
/// again is caught (#10489). The lines are from real notes of December 2026.</summary>
public class NewsTests
{
    const string Cave = "Release note: The road camp no longer blocks Whiterun's cave\n- The road camp no longer takes places away from the bandits inside the cave.\n\nNews area: Dungeons";
    const string Setup = "Release note: Setup says which check failed\n- When a check at the end of the install fails, setup says which one.\n- [Trade] The market board shows the price of each thing.\n\nNews area: Launcher";
    const string Hall = "Release note: Staff can reach Sovngarde\n- Staff typing /tp sovngarde now land on the steps outside the Hall of Valor.\n\nNews area: Staff only";
    const string Dev = "Release note: Dev starts again\n- The Dev server starts again after its update.\n\nNews area: Dev only";
    const string None = "Release note: none";

    static string Lines(params string[] l) => string.Join("\n", l);

    [Fact]
    public void OneChangeKeepsItsHeadline() => Assert.Equal(
        Lines("The road camp no longer blocks Whiterun's cave", "### Dungeons", "- The road camp no longer takes places away from the bandits inside the cave."),
        PrNote.Join([None, Cave]));

    [Fact]
    public void SeveralAreNamedByTheirAreasAndTellNoHeadline() => Assert.Equal(
        Lines("Dungeons, trade and launcher",
            "### Dungeons", "- The road camp no longer takes places away from the bandits inside the cave.",
            "### Trade", "- The market board shows the price of each thing.",
            "### Launcher", "- When a check at the end of the install fails, setup says which one.",
            "### Staff only", "- Staff typing /tp sovngarde now land on the steps outside the Hall of Valor."),
        PrNote.Join([Setup, Hall, Cave]));

    [Theory]
    [InlineData("Magic, combat and trade", "Trade", "Magic", "Magic", "Combat")]
    [InlineData("Magic, dungeons, combat and more", "Trade", "Magic", "Magic", "Combat", "Dungeons")]
    [InlineData("Discord and launcher", "Discord", "Discord", "Launcher")]
    [InlineData("Launcher and Discord", "Discord", "Launcher", "Launcher")]
    [InlineData("Changes to the world", "World", "World", "Other", "Staff only")]
    [InlineData("Changes to the game", "Other", "Other")]
    [InlineData("Changes to staff tools", "Staff only", "Staff only")]
    [InlineData("Repairs on Dev", "Dev only")]
    public void ATitleNamesThreeAreasAtMostTheMostToldFirst(string title, params string[] areas)
    {
        Assert.Equal(title, NewsArea.Title(areas));
        Assert.True(NewsArea.IsTitle(title));
        Assert.Empty(NoteRules.Problems(title + "\n- A line that says what changed."));
    }

    [Theory]
    [InlineData("Setup says which check failed")]
    [InlineData("Dungeons and their bosses are harder")]
    [InlineData("Magic")]
    public void AHeadlineIsNoTitleOfAreas(string line) => Assert.False(NewsArea.IsTitle(line));

    [Fact]
    public void ALineThatLeansOnItsHeadlineKeepsIt() => Assert.Equal(
        Lines("Menus and dungeons", "### Dungeons", "- The road camp no longer takes places away from the bandits inside the cave.",
            "### Menus", "- The storage window opens faster", "- It opens by itself."),
        PrNote.Join([Cave, "Release note: The storage window opens faster\n- It opens by itself.\n\nNews area: Menus"]));

    [Theory]
    [InlineData("Launcher", "launcher/app/Forge.cs", "docs/x.md")]
    [InlineData("Website", "site/public/home.js", "tests/test-x.js")]
    [InlineData("Discord", "bot/bot.py")]
    [InlineData("Other", "site/public/home.js", "game/gamemode/forge.ts")]
    [InlineData("Other")]
    public void ANoteWithNoAreaIsReadOffItsFiles(string area, params string[] files) => Assert.Equal(area, NewsArea.Of(None, files));

    [Fact]
    public void AMainUpdateTellsEachLineOnceAndNothingOnlyDevHad()
    {
        var builds = new[] { PrNote.Join([Cave]), PrNote.Join([Dev]), NewsPost.Quiet, PrNote.Join([Cave, Setup, Hall]) };
        Assert.Equal(
            Lines("Dungeons, trade and launcher",
                "### Dungeons", "- The road camp no longer takes places away from the bandits inside the cave.",
                "### Trade", "- The market board shows the price of each thing.",
                "### Launcher", "- When a check at the end of the install fails, setup says which one.",
                "### Staff only", "- Staff typing /tp sovngarde now land on the steps outside the Hall of Valor."),
            NewsPost.OfBuilds(builds, true));
        Assert.Contains("### Dev only\n- The Dev server starts again after its update.", NewsPost.OfBuilds(builds, false));
        Assert.DoesNotContain("road camp", NewsPost.OfBuilds(builds, true, [builds[0]]));
    }

    [Fact]
    public void AMainUpdateOfNothingButStaffToolsNamesNoneInItsTitle()
    {
        Assert.StartsWith(NewsPost.Quiet + "\n### Staff only\n", NewsPost.OfBuilds([PrNote.Join([Hall])], true));
        Assert.Equal("", NewsPost.OfBuilds([PrNote.Join([Dev]), NewsPost.Quiet], true));
    }

    [Fact]
    public void ADaysPostIsOneForEverybodyAndOneForStaff()
    {
        var site = "Release note: The map opens on phones\n- The map on the site can be moved with one finger.\n- [Staff only] The hub shows who wrote a note.\n\nNews area: Website";
        Assert.Equal("The map opens on phones\n### Website\n- The map on the site can be moved with one finger.", NewsPost.OfDay([site, None], null, false));
        Assert.EndsWith("### Staff only\n- The hub shows who wrote a note.", NewsPost.OfDay([site, None], null, true));
        Assert.Equal("", NewsPost.OfDay([None], null, false));
        Assert.Equal("", NewsPost.OfDay([Hall], null, false));
    }

    [Fact]
    public void ThePinsNoteSaysEachAreaThatIsNotItsOwn()
    {
        var (note, area) = NewsPost.AsOneNote([Setup, Cave, "Release note: The installer is quicker\n- Setup copies its files in half the time.\n\nNews area: Launcher"]);
        Assert.Equal("Launcher", area);
        Assert.Equal(Lines("Launcher, dungeons and trade", "- When a check at the end of the install fails, setup says which one.", "- [Trade] The market board shows the price of each thing.",
            "- [Dungeons] The road camp no longer takes places away from the bandits inside the cave.", "- Setup copies its files in half the time."), note);
        Assert.Empty(PrNote.Problems("Release note: " + note + "\n\nNews area: " + area));
        Assert.Equal(("", "Other"), NewsPost.AsOneNote([None]));
    }

    [Fact]
    public void TheAreaIsAskedForFromItsFirstPullRequest()
    {
        var bare = "Release note: The map opens on phones\n- The map on the site can be moved with one finger.";
        Assert.Contains("there is no \"News area:\" line", Assert.Single(NewsArea.Problems(bare, NewsArea.FirstPullRequest)));
        Assert.Empty(NewsArea.Problems(bare, NewsArea.FirstPullRequest - 1));
        Assert.Empty(NewsArea.Problems(None, NewsArea.FirstPullRequest));
        Assert.Empty(NewsArea.Problems(bare + "\n\nNews area: website", NewsArea.FirstPullRequest));
        Assert.Contains("\"Site\" is no news area", Assert.Single(NewsArea.Problems(bare + "\n\nNews area: Site", 1)));
        Assert.Contains("\"[Maps]\" is no news area", Assert.Single(NewsArea.Problems(bare.Replace("- The", "- [Maps] The") + "\n\nNews area: Website", 1)));
        Assert.Contains("pointing at the headline", Assert.Single(NewsArea.Problems("Release note: The map opens\n- It can be moved.\n\nNews area: Website", NewsArea.FirstPullRequest)));
    }

    // Swimming in heavy armour went out in build-1.3.292 and again days later.
    static readonly ToldLine[] Told =
    [
        new("build-1.3.292", "Heavy armour pulls you under when you swim."),
        new("build-1.3.292", "Light armour lets you swim as before."),
        .. Enumerable.Range(0, 60).Select(i => new ToldLine("build-1.3.200", $"Thing{i} number{i} changed place{i} today{i}.")),
    ];

    [Fact]
    public void ANoteThatTellsPeopleAgainIsCaughtInOtherWordsToo()
    {
        var again = "Release note: Swimming in heavy armour is dangerous\n- Heavy armour now pulls a swimmer under.";
        var found = NoteRepeats.Problems(again, Told);
        Assert.Contains(found, f => f.Contains("already told by build-1.3.292: 'Heavy armour pulls you under when you swim.'"));
        Assert.Empty(NoteRepeats.Problems(again + "\n\nNot a repeat: this one is about creatures", Told));
        Assert.Contains("does not say why", Assert.Single(NoteRepeats.Problems(again + "\n\nNot a repeat: no", Told)));
        Assert.Empty(NoteRepeats.Problems("Release note: Rabbits can be skinned\n- Skinning a rabbit gives its pelt.", Told));
        Assert.Empty(NoteRepeats.Problems(None, Told));
    }

    [Fact]
    public void WhatWasToldIsReadWithoutTitlesHeadingsOrPictures()
    {
        var told = NoteRepeats.Read("""
            { "releases": [{ "tag": "build-1.3.9", "body": "Dungeons and trade\n### Trade\n- The board shows prices.\n- [The board](https://thornswood.net/news-board.webp)" }],
              "pulls": [{ "number": 7, "body": "Release note: Rabbits can be skinned\n- [Crafting] Skinning a rabbit gives its pelt." }, { "number": 8, "body": "Release note: none" }] }
            """);
        Assert.Equal([new ToldLine("build-1.3.9", "The board shows prices."), new ToldLine("pull request 7", "Rabbits can be skinned"), new ToldLine("pull request 7", "Skinning a rabbit gives its pelt.")], told);
    }

    [Theory]
    [InlineData(NewsArea.FirstPullRequest, 1)]
    [InlineData(NewsArea.FirstPullRequest - 1, 0)]
    public void TheCommandStopsARepeatFromTheFirstPullRequestOn(int number, int code)
    {
        string body = Path.GetTempFileName(), told = Path.GetTempFileName();
        try
        {
            File.WriteAllText(body, "Release note: Swimming in heavy armour is dangerous\n- Heavy armour pulls you under when you swim.\n\nNews area: World\n");
            File.WriteAllText(told, """{ "releases": [{ "tag": "build-1.3.292", "body": "Swim with care\n- Heavy armour pulls you under when you swim." }], "pulls": [] }""");
            var o = new StringWriter();
            Assert.Equal(code, Program.Run(["pr", "--body-file", body, "--number", number.ToString(), "--told", told], o));
            Assert.Contains("already told by build-1.3.292", o.ToString());
            File.WriteAllText(body, "Release note: Swim with care\n- Heavy armour pulls you under when you swim.\n");
            Assert.Equal(code, Program.Run(["pr", "--body-file", body, "--number", number.ToString(), "--area"], o = new StringWriter()));
            Assert.Equal(code == 1, o.ToString().Contains("there is no \"News area:\" line"));
        }
        finally { File.Delete(body); File.Delete(told); }
    }
}
