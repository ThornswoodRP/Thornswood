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

    // ---- the agent ending while the gate swaps items in the saves (#9569) ----

    /// <summary>A gate that says these lines and then has the agent end.</summary>
    sealed class GateTheAgentEndsIn(params string[] says) : IGate
    {
        public Task<GateRun> Run(string line, TimeSpan wait, Action<string> log, CancellationToken ct)
        {
            foreach (var l in says) log("  gate: " + l);
            throw new AgentEnded();
        }
    }

    const string SaveRun = "20261228-180000-abc123";
    static string Hold9605(Server srv) => Hold.FileFor(srv.Env.Watch, srv.Env.Task);

    /// <summary>Dev with a Release that swaps items in the saves, and the
    /// gate's record, empty, at a place of the test's own.</summary>
    (Agent a, FakeGitHub gh, FakeServer s, Server srv, long id) WithSaveSwap(IGate gate)
    {
        var (a, gh, s, _, _, _) = MakeOrder();
        var srv = made!;
        srv.GateRecord = Path.Join(Temp(), "gate.log");
        File.WriteAllText(srv.GateRecord, "");
        a.Gate = gate;
        gh.Contents[ServerOrder.DroppedRecord + "@" + Commit] = DroppedWithSwap("18042:Skyrim.esm");
        BotRelease(gh, "build-57", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", Eyes) });
        return (a, gh, s, srv, gh.AddDeployment("Dev", Commit, "{\"release\":\"build-57\"}"));
    }

    static void GateWrites(Server srv, params string[] lines) =>
        File.AppendAllText(srv.GateRecord, string.Concat(lines.Select(l => DateTime.UtcNow.ToString(GateLog.When) + " " + l + "\r\n")));

    [Theory]
    [InlineData("still going", false)]
    [InlineData("ended", true)]
    [InlineData("no record", false)]
    [InlineData("a record that does not name it", false)]
    [InlineData("ended, its id never heard", true)]
    [InlineData("still going, its id never heard", false)]
    [InlineData("an older run of the same line ended", false)]
    [InlineData("in line, and passed over", true)]
    [InlineData("in line still", false)]
    public async Task TheServerIsStartedOnlyOnceTheSaveSwapHasEnded(string how, bool starts)
    {
        var begins = $"START {SaveRun} [{SwapLine}]";
        var ends = $"END {SaveRun} 0 main {Commit} 60s, the caller went away before the end";
        var (a, _, s, srv, _) = WithSaveSwap(new GateTheAgentEndsIn(
            how.StartsWith("in line") ? ["waits its turn: the gate runs Build-Content"] : how.EndsWith("never heard") || how.StartsWith("an older") ? [] : [$"gate run {SaveRun}: {SwapLine}"]));
        if (how.StartsWith("an older")) File.WriteAllText(srv.GateRecord, $"2026-12-01T00:00:00Z {begins}\r\n2026-12-01T00:01:00Z {ends}\r\n");
        await Assert.ThrowsAsync<AgentEnded>(() => a.Pass("dev", default));
        if (how.StartsWith("still going") || how.StartsWith("ended")) GateWrites(srv, begins);
        if (how.StartsWith("ended")) GateWrites(srv, ends);
        if (how == "no record") File.Delete(srv.GateRecord);
        if (how == "in line, and passed over") GateWrites(srv, "GONE a caller went away while it waited its turn; nothing was run for it");
        var ctl = (FakeControl)srv.Control;
        var before = ctl.Starts;
        await a.Start(default);
        Assert.Equal(starts, s.Running);
        Assert.Equal(starts ? before + 1 : before, ctl.Starts);
        Assert.Equal(!starts, Noted(s));
        // Held back too, so the watchdog does not start it either.
        Assert.Equal(!starts, File.Exists(Hold9605(srv)));
        Assert.Equal(starts ? "// old gamemode\r\n" : "// new gamemode\n", s.Read("gamemode.js"));
        if (starts) return;
        Assert.Contains(said, l => l.Contains("the saves may still be being swapped"));
    }

    [Fact]
    public async Task ASaveSwapStillGoingHoldsTheNextReleaseUntilItEnds()
    {
        var (a, gh, s, srv, _) = WithSaveSwap(new GateTheAgentEndsIn($"gate run {SaveRun}: {SwapLine}"));
        await Assert.ThrowsAsync<AgentEnded>(() => a.Pass("dev", default));
        GateWrites(srv, $"START {SaveRun} [{SwapLine}]");
        GamemodeRelease(gh, "build-58", "// after it\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-58\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,error");
        Assert.False(s.Running);
        GateWrites(srv, $"END {SaveRun} 1 main {Commit} 60s");
        await a.Start(default);
        Assert.True(s.Running);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.False(Noted(s));
        Assert.False(File.Exists(Hold9605(srv)));
    }

    /// <summary>A gate that does this and then has the agent end.</summary>
    sealed class GateDoing(Action<Action<string>> during) : IGate
    {
        public Task<GateRun> Run(string line, TimeSpan wait, Action<string> log, CancellationToken ct)
        {
            during(log);
            throw new AgentEnded();
        }
    }

    /// <summary>The wait in the gate's line can outlast the swap's own hold,
    /// so a whole one is set as the gate is asked, and again as it says that
    /// the caller waits and that the run begins.</summary>
    [Fact]
    public async Task TheWatchdogIsHeldBackAfreshAsTheSaveSwapIsAskedForAndBegins()
    {
        Server? srv = null;
        var held = new List<long>();
        void Read()
        {
            using var d = System.Text.Json.JsonDocument.Parse(File.ReadAllText(Hold9605(srv!)));
            held.Add((d.RootElement.GetProperty("until").GetInt64() - d.RootElement.GetProperty("set").GetInt64()) / 60);
        }
        var w = WithSaveSwap(new GateDoing(log =>
        {
            Read();
            foreach (var l in new[] { "waits its turn: the gate runs Build-Content", $"gate run {SaveRun}: {SwapLine}", "a line of the verb's own" })
            {
                Hold.Set(srv!.Env.Watch, srv.Env.Task, "nearly run out", "a test", 1, _ => { });
                log("  gate: " + l);
                Read();
            }
        }));
        srv = w.srv;
        await Assert.ThrowsAsync<AgentEnded>(() => w.a.Pass("dev", default));
        Assert.Equal(new long[] { 120, 120, 120, 1 }, held);
    }

    /// <summary>A gate that ended during the run never writes its end, so a
    /// put-back by hand has to be enough.</summary>
    [Fact]
    public async Task APutBackByHandIsTheWayOutOfASaveSwapNobodyKnowsTheEndOf()
    {
        var (a, _, s, srv, _) = WithSaveSwap(new GateTheAgentEndsIn($"gate run {SaveRun}: {SwapLine}"));
        await Assert.ThrowsAsync<AgentEnded>(() => a.Pass("dev", default));
        GateWrites(srv, $"START {SaveRun} [{SwapLine}]");
        await a.Start(default);
        Assert.True(Noted(s));
        Directory.CreateDirectory(Path.Join(s.Root, ".undone-99999999-000000"));
        File.WriteAllText(Path.Join(s.Root, "gamemode.js"), "// put back by hand\n");
        await a.Start(default);
        Assert.False(Noted(s));
        Assert.Equal("// put back by hand\n", s.Read("gamemode.js"));
        Assert.Equal(0, ((FakeControl)srv.Control).Starts);
    }

    /// <summary>The gate went away mid-run with the agent still there: what it
    /// started may still run, so the put-back waits for the record as well.</summary>
    [Fact]
    public async Task AGateThatGoesAwayDuringTheSaveSwapLeavesTheServerStopped()
    {
        var gate = new FakeGate();
        gate.Answers[SwapLine] = new GateRun(65, [$"gate run {SaveRun}: {SwapLine}", "the gate broker went away before it said how the verb ended"], Ended: false);
        var (a, gh, s, srv, id) = WithSaveSwap(gate);
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,error");
        Assert.Equal(0, ((FakeControl)srv.Control).Starts);
        Assert.False(s.Running);
        Assert.True(Noted(s));
        Assert.True(File.Exists(Hold9605(srv)));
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
