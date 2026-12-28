#nullable enable
using Thornswood.DeployAgent;
using Xunit;

namespace Thornswood.DeployAgent.Tests;

/// <summary>A swap or a reload that did not end is finished by the agent (#9605).</summary>
public sealed partial class AgentTests
{
    /// <summary>What ends the agent in the middle of a swap here: nothing in
    /// it catches this, so no line of the put-back runs.</summary>
    sealed class AgentEnded : Exception;

    static bool Noted(FakeServer s) => File.Exists(Path.Join(s.Root, SwapNote.Name));

    /// <summary>Dev with a swap to server build B cut short once its files
    /// were in and before the server was up.</summary>
    async Task<(Agent a, FakeGitHub gh, FakeServer s, FakeControl ctl, Config cfg, byte[] oldRec)> CutShort()
    {
        var (a, gh, s, server, cfg) = Make();
        var (oldFiles, oldRec) = Build(ForkA, scripts: ["Actor.pex", "Gone.pex"]);
        Install(s, oldFiles, oldRec);
        var (newFiles, newRec) = Build(ForkB, scripts: ["Actor.pex", "Came.pex"]);
        PinRelease(gh, "build-50", "// gamemode for B\n", newFiles, newRec);
        gh.AddDeployment("Dev", Commit, "{\"release\":\"build-50\"}");
        var ctl = (FakeControl)server.Control;
        ctl.OnStart = () => throw new AgentEnded();
        await Assert.ThrowsAsync<AgentEnded>(() => a.Pass("dev", default));
        ctl.OnStart = null;
        Assert.Equal(newRec, File.ReadAllBytes(Path.Join(s.Root, "server-build.json")));
        return (a, gh, s, ctl, cfg, oldRec);
    }

    static void RunsTheOldBuild(FakeServer s, byte[] oldRec)
    {
        Assert.Equal(oldRec, File.ReadAllBytes(Path.Join(s.Root, "server-build.json")));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.True(File.Exists(Path.Join(s.Root, "data", "scripts", "Gone.pex")));
        Assert.False(File.Exists(Path.Join(s.Root, "data", "scripts", "Came.pex")), "a file of the new build was left beside the old one");
        Assert.True(s.Running);
        Assert.False(Noted(s));
    }

    [Fact]
    public async Task ASwapTheAgentEndedInIsPutBackAsItStarts()
    {
        var (a, _, s, _, cfg, oldRec) = await CutShort();
        await a.Start(default);
        RunsTheOldBuild(s, oldRec);
        Assert.Empty(Directory.GetDirectories(s.Root, ".agent-stage-*"));
        Assert.Equal(RestartNotice.Back, (string?)Notice(cfg, "dev")["state"]);
        Assert.Empty(Directory.GetFiles(Path.Join(cfg.Environments["dev"].Watch, "holds")));
    }

    /// <summary>The agent told to stop as it finishes one still finishes it (#10700).</summary>
    [Fact]
    public async Task AStopWhileASwapIsFinishedWaitsForIt()
    {
        var (a, _, s, ctl, _, oldRec) = await CutShort();
        using var stop = new CancellationTokenSource();
        ctl.OnStart = stop.Cancel;
        await a.Start(stop.Token);
        Assert.True(stop.IsCancellationRequested);
        RunsTheOldBuild(s, oldRec);
    }

    [Fact]
    public async Task ASwapThatDidNotEndIsPutBackBeforeTheNextReleaseGoesIn()
    {
        var (a, gh, s, _, _, oldRec) = await CutShort();
        GamemodeRelease(gh, "build-51", "// after it\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-51\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.Equal(oldRec, File.ReadAllBytes(Path.Join(s.Root, "server-build.json")));
        Assert.Equal("// after it\n", s.Read("gamemode.js"));
        Assert.False(Noted(s));
    }

    [Fact]
    public async Task APutBackWhoseServerDoesNotStartIsFinishedLater()
    {
        var (a, gh, s, server, _) = Make();
        var (oldFiles, oldRec) = Build(ForkA, scripts: ["Actor.pex", "Gone.pex"]);
        Install(s, oldFiles, oldRec);
        var (newFiles, newRec) = Build(ForkB);
        PinRelease(gh, "build-52", "// gamemode for B\n", newFiles, newRec);
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-52\"}");
        var ctl = (FakeControl)server.Control;
        ctl.OnStart = () => throw new ControlException("the task is refused");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,error");
        Assert.True(Noted(s));
        // Still refused: said, and the note stays.
        await a.Start(default);
        Assert.True(Noted(s));
        Assert.Contains(said, l => l.Contains("COULD NOT BE PUT BACK"));
        ctl.OnStart = null;
        await a.Start(default);
        RunsTheOldBuild(s, oldRec);
    }

    [Fact]
    public async Task AReloadTheAgentEndedInIsPutBackWithARestart()
    {
        var (a, gh, s, server, _) = Make();
        GamemodeRelease(gh, "build-53", "// new gamemode\n");
        gh.AddDeployment("Dev", Commit, "{\"release\":\"build-53\"}");
        s.SickWhen = () => s.Read("gamemode.js") == "// new gamemode\n" ? throw new AgentEnded() : false;
        await Assert.ThrowsAsync<AgentEnded>(() => a.Pass("dev", default));
        s.SickWhen = null;
        Assert.Equal("// new gamemode\n", s.Read("gamemode.js"));
        await a.Start(default);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.Equal("{\"commit\":\"old\"}", s.Read("thornswood-build.json"));
        Assert.Equal(1, ((FakeControl)server.Control).Starts);
        Assert.False(Noted(s));
    }

    [Fact]
    public async Task ANoteOlderThanFilesPutInByHandIsDroppedAndTheyStay()
    {
        var (a, _, s, ctl, _, _) = await CutShort();
        Directory.CreateDirectory(Path.Join(s.Root, ".prev-99999999-000000"));
        var starts = ctl.Starts;
        await a.Start(default);
        Assert.Equal("// gamemode for B\n", s.Read("gamemode.js"));
        Assert.Equal(starts, ctl.Starts);
        Assert.False(Noted(s));
    }

    [Fact]
    public async Task ASwapThatEndedLeavesNoNote()
    {
        var (a, gh, s, server, _) = Make();
        GamemodeRelease(gh, "build-54", "// new gamemode\n");
        GamemodeRelease(gh, "build-55", "BROKEN gamemode\n");
        Assert.Equal("success", (await a.DeployTag("dev", "build-54", default)).State);
        Assert.False(Noted(s));
        Assert.Equal("failure", (await a.DeployTag("dev", "build-55", default)).State);
        Assert.False(Noted(s));
        await a.Start(default);
        Assert.Equal(0, ((FakeControl)server.Control).Stops);
    }

    /// <summary>Finishing restarts the server, which on the live one is never
    /// the agent's own to start.</summary>
    [Fact]
    public async Task MainKeepsNoNoteAndIsNeverRestartedAsTheAgentStarts()
    {
        var (a, gh, s, _) = MakeMain();
        var (oldFiles, oldRec) = Build(ForkA);
        Install(s, oldFiles, oldRec);
        var (newFiles, newRec) = Build(ForkB);
        PinRelease(gh, "build-56", "// gamemode for B\n", newFiles, newRec);
        Promoted(gh, "build-56", 58);
        var ctl = (FakeControl)made!.Control;
        ctl.OnStart = () => throw new AgentEnded();
        await Assert.ThrowsAsync<AgentEnded>(() => a.Pass("main", default));
        Assert.False(Noted(s));
        var starts = ctl.Starts;
        await a.Start(default);
        Assert.Equal(starts, ctl.Starts);
    }
}
