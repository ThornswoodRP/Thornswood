#nullable enable
using System.Net;
using System.Text.Json;
using Thornswood.DeployAgent;
using Xunit;

namespace Thornswood.DeployAgent.Tests;

// The file the agent keeps of the asks to Content for the gate (#10818).
public sealed partial class AgentTests
{
    static JsonElement AsksFile(Agent a)
    {
        using var d = JsonDocument.Parse(Files.ReadShared(a.Asks.At));
        return d.RootElement.Clone();
    }

    static bool SaysAnswered(Agent a, long id) =>
        AsksFile(a).GetProperty("asks").EnumerateArray().Single(x => x.GetProperty("id").GetInt64() == id).GetProperty("answered").GetBoolean();

    [Fact]
    public async Task TheAsksFileHoldsWhatTheGateAsksGitHubFor()
    {
        var (a, gh, _, _) = MakeContent();
        a.Asks.Now = () => new DateTime(2026, 12, 28, 23, 0, 5, DateTimeKind.Utc);
        var main = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyB));
        var queued = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
        gh.StatusesById[main] = [new() { ["state"] = "success", ["description"] = "built" }];
        gh.AddDeployment("Dev", BuiltFrom, "{\"release\":\"build-1\"}");
        await a.Asks.Read(default);

        var f = AsksFile(a);
        Assert.Equal(Path.Join(HomeOf(a), "state", "content-asks.json"), a.Asks.At);
        Assert.Equal("O/R", f.GetProperty("repo").GetString());
        Assert.Equal("2026-12-28T23:00:05Z", f.GetProperty("read").GetString());
        Assert.Equal(60, f.GetProperty("everySeconds").GetInt32());
        Assert.Equal([Queued], f.GetProperty("heads").EnumerateArray().Select(h => h.GetString()!));
        var asks = f.GetProperty("asks").EnumerateArray().ToList();
        Assert.Equal([queued, main], asks.Select(x => x.GetProperty("id").GetInt64()));
        Assert.Equal([false, true], asks.Select(x => x.GetProperty("answered").GetBoolean()));
        Assert.All(asks, x => Assert.Equal("deploy", x.GetProperty("task").GetString()));
        Assert.Equal(Queued, asks[0].GetProperty("payload").GetProperty("queued").GetString());
    }

    // A trial has its turn the moment the build ends, long before the next
    // read, so the ask has to be answered in the file by then.
    [Fact]
    public async Task AnAskIsAnsweredInTheFileBeforeTheGateIsAskedForItsBuild()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyB);
        Builds(gate, KeyB);
        var older = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyB));
        var id = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyB));
        await a.Asks.Read(default);
        Assert.False(SaysAnswered(a, id));
        Assert.False(SaysAnswered(a, older));
        var seen = new List<bool>();
        gate.During = () => seen.AddRange([SaysAnswered(a, id), SaysAnswered(a, older)]);
        await a.Pass(ContentBuild.Kind, default);
        HasContentStates(gh, id, "in_progress,success");
        Assert.Equal([true, true], seen);
    }

    [Fact]
    public async Task AnAnswerGivenWhileGitHubIsReadIsNotWrittenOver()
    {
        var (a, gh, _, _) = MakeContent();
        var id = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyA));
        // The heads are read last: GitHub has said by now that the ask is open.
        gh.AtQueueRead = () => { a.Asks.Gave(id, inactive: false); return null; };
        await a.Asks.Read(default);
        Assert.Equal(1, gh.QueueReads);
        Assert.True(SaysAnswered(a, id));
    }

    // The pass that answers an ask the queue let go (#10713) puts it in the
    // file as well. No build follows here, so nothing else writes the file.
    [Fact]
    public async Task AnAskTheQueueLetGoIsAnsweredInTheFileInTheSamePass()
    {
        const string gone1 = "6666666666666666666666666666666666666666";
        const string gone2 = "7777777777777777777777777777777777777777";
        var (a, gh, gate, _) = MakeContent();
        gh.QueueHeads = [gone1, gone2];
        var first = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA, gone1));
        var second = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyB, gone2));
        await a.Asks.Read(default);
        Assert.False(SaysAnswered(a, first));
        Assert.False(SaysAnswered(a, second));
        gh.QueueHeads = [];
        await a.Pass(ContentBuild.Kind, default);
        HasContentStates(gh, first, "inactive");
        HasContentStates(gh, second, "inactive");
        Assert.True(SaysAnswered(a, first));
        Assert.True(SaysAnswered(a, second));
        Assert.Empty(gate.Asked);
    }

    [Theory]
    [InlineData("refused")]
    [InlineData("malformed")]
    public async Task AReadThatFailsLeavesTheFileWithItsOwnTime(string how)
    {
        var (a, gh, _, _) = MakeContent();
        a.Asks.Now = () => new DateTime(2026, 12, 28, 23, 0, 0, DateTimeKind.Utc);
        await a.Asks.Read(default);
        var before = File.ReadAllBytes(a.Asks.At);
        a.Asks.Now = () => new DateTime(2026, 12, 28, 23, 1, 0, DateTimeKind.Utc);
        gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyA));
        gh.AtQueueRead = () => how == "refused" ? new HttpResponseMessage(HttpStatusCode.Forbidden)
            : new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("[{}]") };
        await Assert.ThrowsAnyAsync<Exception>(() => a.Asks.Read(default));
        Assert.Equal(before, File.ReadAllBytes(a.Asks.At));
    }

    /// <summary>A gate whose verb runs until the test ends it.</summary>
    sealed class HeldGate : IGate
    {
        public readonly TaskCompletionSource Asked = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public readonly TaskCompletionSource<GateRun> Ends = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public Task<GateRun> Run(string line, TimeSpan wait, Action<string> log, CancellationToken ct) { Asked.TrySetResult(); return Ends.Task; }
    }

    // The content loop polls nothing while its build runs, so the file is
    // read by a loop of its own.
    [Fact]
    public async Task TheFileIsReadOnWhileABuildRuns()
    {
        var gh = new FakeGitHub { QueueRefs = () => QueueHead(Queued) };
        var http = new HttpClient(gh);
        owned.Add(http);
        var env = Config.DefaultContent();
        env.Root = Temp();
        var cfg = new Config { Repo = "O/R", Api = FakeGitHub.Api, Home = Temp(), PollSeconds = 1, Environments = { [ContentBuild.Kind] = env } };
        var git = new GitHub(FakeGitHub.Api, "O/R", new StaticToken("t"), http);
        var gate = new HeldGate();
        var a = new Agent(cfg, git, new FakeVerifier(), new(), "1.0.0", "", l => { lock (said) said.Add(l); }) { Host = "box", Gate = gate, Content = new ContentBuild(env, git, gate, Temp()) };
        var id = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyA));
        using var stop = new CancellationTokenSource();
        var run = a.Run(stop.Token);
        try
        {
            await gate.Asked.Task.WaitAsync(TimeSpan.FromSeconds(30));
            // Asked for while the build runs, so only a later read lists it.
            var next = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
            var until = DateTime.UtcNow.AddSeconds(30);
            while (!(File.Exists(a.Asks.At) && AsksFile(a).GetProperty("asks").GetArrayLength() == 2))
            {
                Assert.True(DateTime.UtcNow < until, "the file was not read again while the build ran");
                await Task.Delay(100);
            }
            Assert.False(gate.Ends.Task.IsCompleted);
            Assert.True(SaysAnswered(a, id));
            Assert.False(SaysAnswered(a, next));
        }
        finally
        {
            stop.Cancel();
            gate.Ends.TrySetResult(new GateRun(1, ["STOP. The test ended it."]));
            await run;
        }
    }
}
