#nullable enable
using System.Text.Json;
using System.Text.Json.Nodes;
using Thornswood.DeployAgent;
using Xunit;

namespace Thornswood.DeployAgent.Tests;

// A real Main Deployment through the agent, using the stub signer, server, gate
// and approved promotion. No automatic put-back on agent startup on Main.
public sealed partial class AgentTests
{
    static readonly string MainSwap = SwapLine.Replace("-Server dev", "-Server main");

    (Agent a, FakeGitHub gh, FakeServer s, Server srv, long id) MainSaveSwap(IGate gate)
    {
        var (a, gh, s, cfg) = MakeMain();
        var (files, rec) = Build(ForkA);
        Install(s, files, rec);
        var settings = JsonNode.Parse(s.Read(ServerOrder.Settings))!.AsObject();
        settings["loadOrder"] = new JsonArray("Skyrim.esm", "Thornswood.esp");
        File.WriteAllText(Path.Combine(s.Root, ServerOrder.Settings), settings.ToJsonString());
        foreach (var n in new[] { "Skyrim.esm", "Thornswood.esp" })
            File.WriteAllText(Path.Combine(s.Root, "data", n), "plugin " + n);
        GiveScripts(s, cfg.Environments["main"], cfg);
        File.WriteAllBytes(Path.Combine(cfg.CollectionStore, "7essxf-8", Eyes), EyesEsp);
        gh.Contents[ServerOrder.Record + "@" + Commit] = CollectionRecord(("Skyrim.esm", B("plugin Skyrim.esm")), (Eyes, EyesEsp));
        gh.Contents[ServerOrder.SkyrimFiles + "@" + Commit] = GameList("Skyrim.esm");
        gh.Contents[ServerOrder.DroppedRecord + "@" + Commit] = DroppedWithSwap("18042:Skyrim.esm");
        BotRelease(gh, "build-75", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", Eyes) });
        a.Gate = gate;
        var id = Promoted(gh, "build-75", 75);
        if (gate is MainGate main)
        {
            main.Deployment = id;
            main.Working = Path.Join(cfg.Home, "state", "working-main.json");
            main.Hold = Hold9605(made!);
        }
        return (a, gh, s, made!, id);
    }

    static long HeldMinutes(Server server)
    {
        using var doc = JsonDocument.Parse(Files.ReadShared(Hold9605(server)));
        var h = doc.RootElement;
        return (h.GetProperty("until").GetInt64() - h.GetProperty("set").GetInt64()) / 60;
    }

    sealed class MainGate(Func<Action<string>, Task<GateRun>> run) : IGate
    {
        public long Deployment;
        public string Working = "", Hold = "";
        public Task<GateRun> Run(string line, TimeSpan wait, Action<string> log, CancellationToken ct)
        {
            Assert.Equal($"{MainSwap} -Deployment {Deployment}", line);
            // The writer compares these files with the original gate line.
            using var active = JsonDocument.Parse(Files.ReadShared(Working));
            Assert.Equal("main", active.RootElement.GetProperty("Env").GetString());
            Assert.Equal(Deployment.ToString(), active.RootElement.GetProperty("Deployment").GetString());
            using var held = JsonDocument.Parse(Files.ReadShared(Hold));
            Assert.Equal("Thornswood Server", held.RootElement.GetProperty("target").GetString());
            Assert.Equal($"the deploy agent, deployment-{Deployment}", held.RootElement.GetProperty("by").GetString());
            Assert.InRange(held.RootElement.GetProperty("set").GetInt64(), 1L, DateTimeOffset.UtcNow.ToUnixTimeSeconds());
            return run(log);
        }
    }

    static void ShortenHold(Server server)
    {
        var file = Hold9605(server);
        var h = JsonNode.Parse(Files.ReadShared(file))!.AsObject();
        h["until"] = h["set"]!.GetValue<long>() + 60;
        Files.WriteWhole(file, JsonSerializer.SerializeToUtf8Bytes(h));
    }

    // A retry after an interrupted swap need not request another conversion.
    // An operator can renew the hold while its five-minute countdown runs.
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task MainRespectsASaveHoldWrittenDuringTheRestartCountdown(bool running)
    {
        var (a, gh, s, cfg) = MakeMain();
        var (oldFiles, oldRec) = Build(ForkA);
        Install(s, oldFiles, oldRec);
        var (newFiles, newRec) = Build(ForkB);
        PinRelease(gh, "build-30", "// gamemode for B\n", newFiles, newRec);
        var id = Promoted(gh, "build-30", 58);
        var srv = made!;
        s.Running = running;
        byte[] renewed = [];
        srv.Wait = (_, _) =>
        {
            Assert.Equal(RestartNotice.Coming, (string?)Notice(cfg, "main")["state"]);
            Assert.True(Hold.Set(srv.Env.Watch, srv.Env.Task, "the gate may still be swapping items in the saves", "operator", 120, _ => { }));
            renewed = Files.ReadShared(Hold9605(srv));
            return Task.CompletedTask;
        };

        await a.Pass("main", default);
        HasStates(gh, s, id, "in_progress,error");
        Assert.Contains("the server stays as it is", (string?)gh.Last(id)!["description"]);
        Assert.NotEmpty(renewed);
        Assert.Equal(renewed, Files.ReadShared(Hold9605(srv)));
        var control = (FakeControl)srv.Control;
        Assert.Empty(control.SavedStops);
        Assert.Equal(0, control.Stops);
        Assert.Equal(0, control.Starts);
        Assert.Equal(running, s.Running);
        Assert.Equal(oldRec, File.ReadAllBytes(Path.Join(s.Root, "server-build.json")));
        Assert.Empty(Directory.GetDirectories(s.Root, ".agent-stage-*"));
        Assert.Equal(RestartNotice.Off, (string?)Notice(cfg, "main")["state"]);
        using var request = JsonDocument.Parse(s.Read(Path.Combine("data", "restart.json")));
        Assert.True(request.RootElement.GetProperty("cancel").GetBoolean());
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task MainKeepsRunningWhenTheInitialWatchdogHoldCannotBeWritten(bool blockedWrite)
    {
        var gate = new FakeGate();
        var (a, gh, s, srv, id) = MainSaveSwap(gate);
        var settings = s.Read(ServerOrder.Settings);
        if (blockedWrite)
        {
            // A failed replacement must not clear someone else's hold.
            Assert.True(Hold.Set(srv.Env.Watch, srv.Env.Task, "maintenance", "test", 15, _ => { }));
            Directory.CreateDirectory(Hold9605(srv) + ".agent-new");
        }
        else srv.Env.Watch = Path.Combine(Temp(), "missing");

        await a.Pass("main", default);
        HasStates(gh, s, id, "in_progress,failure");
        Assert.Contains("watchdog hold", (string?)gh.Last(id)!["description"]);
        Assert.Empty(gate.Asked);
        var control = (FakeControl)srv.Control;
        Assert.Empty(control.SavedStops);
        Assert.Equal(0, control.Stops);
        Assert.Equal(0, control.Starts);
        Assert.True(s.Running);
        Assert.Equal(settings, s.Read(ServerOrder.Settings));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.Empty(Directory.GetDirectories(s.Root, ".prev-*"));
        Assert.Empty(Directory.GetDirectories(s.Root, ".agent-stage-*"));
        Assert.False(Noted(s));
        if (blockedWrite) Assert.Equal(15L, HeldMinutes(srv));
        Assert.Equal(RestartNotice.Off, RestartNotice.Read(srv.Env.Store, "main")?.State);
        using var request = JsonDocument.Parse(s.Read(Path.Combine("data", "restart.json")));
        Assert.True(request.RootElement.GetProperty("cancel").GetBoolean());
    }

    [Fact]
    public async Task MainRestoresTheOldBuildWhenTheHoldCannotBeExtendedBeforeTheGate()
    {
        var gate = new FakeGate();
        var (a, gh, s, srv, id) = MainSaveSwap(gate);
        var settings = s.Read(ServerOrder.Settings);
        var control = (FakeControl)srv.Control;
        control.BeforeSavedStop = () =>
        {
            Assert.Equal(30L, HeldMinutes(srv));
            Directory.CreateDirectory(Hold9605(srv) + ".agent-new");
        };
        await a.Pass("main", default);
        HasStates(gh, s, id, "in_progress,failure");
        Assert.Contains("watchdog hold", (string?)gh.Last(id)!["description"]);
        Assert.Empty(gate.Asked);
        Assert.Single(control.SavedStops);
        Assert.Equal(1, control.Starts);
        Assert.True(s.Running);
        Assert.Equal(settings, s.Read(ServerOrder.Settings));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.False(File.Exists(Hold9605(srv)));
        Assert.False(Noted(s));
    }

    [Fact]
    public async Task MainHasAWholeWatchdogHoldWhenAskingWaitingAndStarting()
    {
        Server? srv = null;
        var time = new List<long>();
        var gate = new MainGate(log =>
        {
            time.Add(HeldMinutes(srv!));
            foreach (var l in new[] { "waits its turn: the gate runs Build-Content", "its turn has come", $"gate run {SaveRun}: {MainSwap}" })
            {
                ShortenHold(srv!);
                log("  gate: " + l);
                time.Add(HeldMinutes(srv!));
            }
            return Task.FromResult(new GateRun(0, ["SWAP DONE on main"]));
        });
        var w = MainSaveSwap(gate);
        srv = w.srv;
        await w.a.Pass("main", default);
        HasStates(w.gh, w.s, w.id, "in_progress,success");
        Assert.Equal(new long[] { 120, 120, 120, 120 }, time);
        Assert.True(w.s.Running);
        Assert.False(Noted(w.s));
        Assert.False(File.Exists(Hold9605(srv)));
        Assert.Equal("// new gamemode\n", w.s.Read("gamemode.js"));
    }

    [Fact]
    public async Task ALongSilentWaitRenewsMainHoldAndEndsWithTheReply()
    {
        Server? srv = null;
        var gate = new MainGate(async log =>
        {
            log("  gate: waits its turn: the gate runs Build-Content");
            ShortenHold(srv!);
            // No further broker lines. Wait for an actual renewal.
            using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            while (HeldMinutes(srv!) != 120) await Task.Delay(10, deadline.Token);
            return new GateRun(0, ["SWAP DONE on main"]);
        });
        var w = MainSaveSwap(gate);
        srv = w.srv;
        srv.RenewSaveHoldEvery = TimeSpan.FromMilliseconds(20);
        await w.a.Pass("main", default);
        HasStates(w.gh, w.s, w.id, "in_progress,success");
        Assert.False(File.Exists(Hold9605(srv)));
    }

    [Theory]
    [InlineData("lost")]
    [InlineData("lost after output")]
    [InlineData("exception")]
    [InlineData("timeout")]
    public async Task NoBuildStartsOnMainWhenTheGateHasNotAnswered(string how)
    {
        var gate = new MainGate(log =>
        {
            log($"  gate: gate run {SaveRun}: {MainSwap}");
            if (how == "exception") throw new IOException("the gate went away");
            if (how == "timeout") return Task.FromResult(new GateRun(-1, ["the gate ended it: it ran past its 10 minutes"]));
            if (how == "lost after output") return Task.FromResult(new GateRun(0, ["SWAP DONE on main"], Ended: false));
            return Task.FromResult(new GateRun(65, [], Ended: false));
        });
        var (a, gh, s, srv, id) = MainSaveSwap(gate);
        await a.Pass("main", default);
        HasStates(gh, s, id, "in_progress,error");
        var warning = (string?)gh.Last(id)!["description"];
        Assert.Contains("Main stays stopped for up to two hours", warning);
        Assert.Contains("before the watchdog restarts Main", warning);
        Assert.False(s.Running);
        Assert.False(Noted(s));
        Assert.Equal(120L, HeldMinutes(srv));
        Assert.Equal("// new gamemode\n", s.Read("gamemode.js"));
        var prev = Assert.Single(Directory.GetDirectories(s.Root, ".prev-*"));
        Assert.Equal("// old gamemode\r\n", File.ReadAllText(Path.Combine(prev, "gamemode.js")));

        // The watchdog may have taken a renewed hold to check its expiry.
        var file = Hold9605(srv);
        if (how == "lost after output")
        {
            File.Move(file, file + ".checking");
            file += ".checking";
        }
        await a.Start(default);
        var next = Promoted(gh, "build-75", 76);
        await a.Pass("main", default);
        HasStates(gh, s, next, "in_progress,error");
        Assert.Contains("watchdog hold", (string?)gh.Last(next)!["description"]);
        Assert.False(s.Running);
        Assert.Equal(0, ((FakeControl)srv.Control).Starts);
        Assert.True(File.Exists(file));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task MainReportsAnUnconfirmedHoldWhenTheLastRenewalFails(bool timeout)
    {
        Server? server = null;
        var gate = new MainGate(log =>
        {
            log($"  gate: gate run {SaveRun}: {MainSwap}");
            server!.Env.Watch = Path.Combine(Temp(), "missing");
            if (timeout) return Task.FromResult(new GateRun(-1, ["the gate ended it: it ran past its 10 minutes"]));
            return Task.FromResult(new GateRun(65, [], Ended: false));
        });
        var (a, gh, s, srv, id) = MainSaveSwap(gate);
        server = srv;
        var watch = srv.Env.Watch;
        await a.Pass("main", default);
        srv.Env.Watch = watch;
        HasStates(gh, s, id, "in_progress,error");
        var warning = (string?)gh.Last(id)!["description"];
        Assert.Contains("Watchdog hold renewal failed", warning);
        Assert.Contains("immediately", warning);
        Assert.DoesNotContain("two hours", warning);
        Assert.False(s.Running);
        Assert.Equal(0, ((FakeControl)srv.Control).Starts);
        Assert.True(File.Exists(Hold9605(srv)));
        Assert.Equal("// new gamemode\n", s.Read("gamemode.js"));
    }

    [Theory]
    [InlineData("lost")]
    [InlineData("answered")]
    [InlineData("absent")]
    [InlineData("expired")]
    [InlineData("invalid")]
    [InlineData("other reason")]
    [InlineData("second hold")]
    [InlineData("operator after success")]
    [InlineData("checking")]
    public async Task MainCannotRenewOrClearAHoldThatItNoLongerOwns(string how)
    {
        string file = "";
        byte[]? expected = null;
        var gate = new MainGate(log =>
        {
            var h = JsonNode.Parse(Files.ReadShared(file))!.AsObject();
            if (how == "absent") File.Delete(file);
            else
            {
                if (how == "expired")
                {
                    var expired = DateTimeOffset.UtcNow.ToUnixTimeSeconds() - 1;
                    h["set"] = expired - 7200;
                    h["until"] = expired;
                }
                else if (how == "other reason") h["why"] = "maintenance";
                else if (how == "second hold") File.WriteAllText(file + ".checking", "operator");
                else if (how == "operator after success") h["by"] = "operator";
                else h["by"] = "the deploy agent, deployment-999999";
                if (how == "checking") { File.Move(file, file + ".checking"); file += ".checking"; }
                File.WriteAllText(file, how == "invalid" ? "{" : h.ToJsonString());
                if (how != "expired") expected = File.ReadAllBytes(file);
            }
            log("  gate: its turn has come");
            log($"  gate: gate run {SaveRun}: {MainSwap}");
            if (how == "operator after success") return Task.FromResult(new GateRun(0, ["SWAP DONE on main"]));
            return Task.FromResult(how == "lost" ? new GateRun(65, [], Ended: false) : new GateRun(75, ["STOP Main save hold lost."]));
        });
        var (a, gh, s, srv, id) = MainSaveSwap(gate);
        file = Hold9605(srv);
        await a.Pass("main", default);
        HasStates(gh, s, id, "in_progress,error");
        Assert.Equal(0, ((FakeControl)srv.Control).Starts);
        Assert.False(s.Running);
        if (expected != null) Assert.Equal(expected, File.ReadAllBytes(file));
        if (how == "checking") Assert.False(File.Exists(Hold9605(srv)));
        if (how == "second hold") Assert.Equal("operator", File.ReadAllText(file + ".checking"));
        if (how is "absent" or "expired")
        {
            // The watchdog would remove an expired file and start Main.
            // Only a check is permitted now. The old writer cannot resume.
            Assert.Equal(120L, HeldMinutes(srv));
            Assert.Contains("(check saves)", File.ReadAllText(file));
        }
    }

    [Fact]
    public async Task MainDoesNotRestartWhenAWriterLosesItsHoldEvenIfRenewalSucceededLater()
    {
        var gate = new MainGate(_ => Task.FromResult(new GateRun(75, ["STOP Main save hold lost."])));
        var (a, gh, s, srv, id) = MainSaveSwap(gate);
        await a.Pass("main", default);
        HasStates(gh, s, id, "in_progress,error");
        Assert.Equal(0, ((FakeControl)srv.Control).Starts);
        Assert.False(s.Running);
        Assert.Equal(120L, HeldMinutes(srv));
    }

    [Theory]
    [InlineData("refused")]
    [InlineData("old gate")]
    [InlineData("ended")]
    [InlineData("no receipt")]
    public async Task MainCanRestoreWhenTheGateNeverTookTheSwapOrHasAnswered(string how)
    {
        var gate = new FakeGate();
        var (a, gh, s, srv, id) = MainSaveSwap(gate);
        var line = $"{MainSwap} -Deployment {id}";
        gate.Answers[line] = how switch
        {
            "refused" => new GateRun(65, ["busy"], Taken: false),
            "old gate" => new GateRun(64, ["@REFUSED unknown parameter -Deployment"]),
            "ended" => new GateRun(65, ["STOP the swap was refused"]),
            _ => new GateRun(0, []),
        };
        await a.Pass("main", default);
        HasStates(gh, s, id, "in_progress,failure");
        Assert.Single(gate.Asked, line);
        Assert.True(s.Running);
        Assert.Equal(1, ((FakeControl)srv.Control).Starts);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.False(File.Exists(Hold9605(srv)));
        Assert.False(Noted(s));
    }
}
