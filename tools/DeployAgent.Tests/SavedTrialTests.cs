using System.Text.Json;
using System.Text.Json.Nodes;
using Thornswood.DeployAgent;
using Xunit;

namespace Thornswood.DeployAgent.Tests;

public sealed partial class AgentTests
{
    static Task<Outcome> FakeSaved(TrialRequest _, CancellationToken ct) =>
        Task.FromResult(new Outcome("success", "test stand-in for the saved-world start"));

    static string? TrialReceipt(BotPass pass, string step = "ready", bool stale = false)
    {
        var plan = JsonNode.Parse(File.ReadAllText(Path.Combine(pass.RunDir, "start.json")))!;
        var nonce = stale ? "old" : (string)plan["nonce"]!;
        File.WriteAllText(pass.ResultPath, JsonSerializer.Serialize(new { schema = 1, nonce, ok = step == "ready", step }));
        return null;
    }

    static Task<Outcome> DeployCopy(Agent a, string name, CancellationToken ct = default) =>
        a.ApplyRelease("dev", "build-1", Commit, name, _ => { }, (_, _) => { }, ct, botPass: true);

    [Fact]
    public async Task SavedStartReadsTheWholeCopyBeforeTheCleanPassAndEveryCacheHit()
    {
        var loaded = new List<string>();
        var files = new List<string>();
        int clean = 0;
        var (a, gh, s, pass, cfg) = MakeWithPassAndConfig(bp =>
        {
            if (!File.Exists(Path.Combine(bp.RunDir, "start.json")))
            {
                clean++;
                return WriteResult(bp, true);
            }
            var script = File.ReadAllText(Path.Combine(bp.BotDir, BotPass.Runs));
            string Read(string rel) => File.ReadAllText(Path.Combine(bp.ServerDir, rel));
            var plan = JsonNode.Parse(File.ReadAllText(Path.Combine(bp.RunDir, "start.json")))!;
            var conf = JsonNode.Parse(Read("server-settings.json"))!;
            loaded.Add(Read("world/changeForms/1.json"));
            files.Add(string.Join("|", new[] {
                Read("world/changeForms/2.json"), Read("private/property.json"), Read("private/records/nested.json"),
                Read("gamemode.js"), (string)plan["driver"]!, plan["count"]!.ToString(),
                (string)conf["listenHost"]!, (string)conf["uiListenHost"]!,
                script.Contains("AttachSaveStorage") ? "signed" : "wrong",
                File.Exists(Path.Combine(bp.ServerDir, "private", "door.json")) ? "door leaked" : "no door",
                File.Exists(Path.Combine(bp.ServerDir, "private", "door.json.old")) ? "backup leaked" : "no backup",
                File.Exists(Path.Combine(bp.ServerDir, "private", "backup.uri")) ? "uri leaked" : "no uri",
            }));
            File.WriteAllText(Path.Combine(bp.ServerDir, "private", "property.json"), "updated by trial");
            File.WriteAllText(bp.PassLogPath, "SECRET from trial");
            return TrialReceipt(bp);
        });
        a.CheckSavedWorld = null;
        BotRelease(gh, "build-1", "// saved version\n");
        Directory.CreateDirectory(Path.Combine(s.Root, "private", "records"));
        File.WriteAllText(Path.Combine(s.Root, "private", "records", "nested.json"), "{}");
        File.WriteAllText(Path.Combine(s.Root, "private", "door.json.old"), "SECRET");
        File.WriteAllText(Path.Combine(s.Root, "private", "backup.uri"), "SECRET");
        File.WriteAllText(Path.Combine(s.Root, "world", "changeForms", "2.json"), "{}");
        var old = s.Read("private/property.json");
        var first = await DeployCopy(a, "saved-first");
        Assert.Equal("success", first.State);
        File.WriteAllText(Path.Combine(s.Root, "world", "changeForms", "1.json"), "{\"profileId\":6}");
        var second = await DeployCopy(a, "saved-second");
        Assert.Equal("success", second.State);
        Assert.Equal(new[] { "{\"profileId\":5}", "{\"profileId\":6}" }, loaded);
        Assert.Equal(1, clean);
        Assert.All(files, t => Assert.Equal("{}|" + old + "|{}|// saved version\n|file|2|127.0.0.1|127.0.0.1|signed|no door|no backup|no uri", t));
        Assert.Equal(old, s.Read("private/property.json"));
        Assert.False(Directory.Exists(Path.Combine(pass.ServerDir, "world")));
        Assert.False(File.Exists(Path.Combine(pass.RunDir, "start.json")));
        Assert.False(Directory.Exists(Path.Combine(cfg.Home, "saved-trial")));
        if (Directory.Exists(pass.KeptDir))
            foreach (var f in Directory.GetFiles(pass.KeptDir, "*", SearchOption.AllDirectories))
                Assert.DoesNotContain("SECRET", File.ReadAllText(f));
    }

    [Theory]
    [InlineData("missing", "start")]
    [InlineData("stale", "start")]
    [InlineData("malformed", "start")]
    [InlineData("world", "world")]
    [InlineData("gamemode", "gamemode")]
    [InlineData("health", "health")]
    [InlineData("stop", "stop")]
    [InlineData("private name SECRET", "start")]
    public async Task FailedStartCannotTouchTheServerOrPublishPrivateOutput(string problem, string stage)
    {
        var (a, gh, s, bp, cfg) = MakeWithPassAndConfig(p =>
        {
            if (problem == "missing") return null;
            if (problem == "malformed") { File.WriteAllText(p.ResultPath, "SECRET"); return null; }
            return problem == "stale" ? TrialReceipt(p, stale: true) : TrialReceipt(p, problem);
        });
        a.CheckSavedWorld = null;
        BotRelease(gh, "build-1", "// not ready");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,failure");
        var log = s.Read($"data/deploy-{id}.log");
        Assert.DoesNotContain("SECRET", log);
        Assert.DoesNotContain("profileId", log);
        Assert.Contains("saved-world trial stopped at " + stage, (string)gh.Last(id)!["description"]!);
        Assert.Equal(1, ((FakeTasks)a.Tasks).Starts);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.Empty(Directory.GetFileSystemEntries(bp.RunDir));
        Assert.False(File.Exists(Path.Combine(cfg.Home, "saved-trial.json")));
    }

    [Theory]
    [InlineData("empty")]
    [InlineData("broken")]
    [InlineData("missing")]
    [InlineData("unknown")]
    [InlineData("wrong server")]
    [InlineData("wrong path")]
    [InlineData("no trial account")]
    [InlineData("busy port")]
    [InlineData("busy task")]
    [InlineData("busy child")]
    [InlineData("no task")]
    [InlineData("other process")]
    public async Task MissingEvidenceNeverFallsBackToTheCleanWorld(string problem)
    {
        var (a, gh, s, bp, cfg) = MakeWithPassAndConfig(_ => null);
        a.CheckSavedWorld = null;
        var env = cfg.Environments["dev"];
        var tasks = (FakeTasks)a.Tasks;
        var held = Path.Combine(bp.RunDir, "in-use");
        File.WriteAllText(held, "do not touch");
        var test = JsonNode.Parse(s.Read(ServerOrder.Settings))!.AsObject();
        var forms = Path.Combine(s.Root, "world", "changeForms");
        switch (problem)
        {
            case "empty": File.Delete(Path.Combine(forms, "1.json")); break;
            case "broken": File.WriteAllText(Path.Combine(forms, "1.json"), "{\"partial\":"); break;
            case "missing": Directory.Delete(forms, true); break;
            case "unknown": test["databaseDriver"] = "zip"; break;
            case "wrong server": test["databaseDriver"] = "mongodb"; test["databaseName"] = "thornswood-live"; break;
            case "wrong path": test["privDir"] = "../private"; break;
            case "no trial account":
                test["databaseDriver"] = "mongodb"; test["databaseName"] = "thornswood-dev";
                test["databaseUriFile"] = "SECRET";
                a.CheckSavedWorld = new SavedTrial(cfg.Home, tasks)
                {
                    Database = root => new TrialMongo(root) { ReadUri = _ => throw new IOException("SECRET") }
                }.Run;
                break;
            case "busy port": bp.InUse = () => ([], [1234]); break;
            case "busy task": tasks.AlreadyRunning(DateTime.UtcNow); break;
            case "busy child": tasks.Child = true; break;
            case "no task": env.BotPassRoot = ""; break;
        }
        File.WriteAllText(Path.Combine(s.Root, ServerOrder.Settings), test.ToJsonString());
        using var slot = problem == "other process" ? SavedTrial.Reserve(cfg.Home) : null;
        BotRelease(gh, "build-1", "// new");
        var result = await DeployCopy(a, "blocked");
        Assert.Equal("failure", result.State);
        Assert.DoesNotContain("SECRET", result.Summary);
        Assert.Equal(0, tasks.Starts);
        Assert.Equal(0, tasks.Ends);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        if (problem is "busy task" or "busy child" or "other process") Assert.Equal("do not touch", File.ReadAllText(held));
    }

    [Fact]
    public async Task ApprovedMainStillNeedsItsOwnSavesAndNeverDevs()
    {
        var (a, gh, dev, live, bp) = MakeBoth(_ => null);
        BotRelease(gh, "build-2", "// replacement", withBot: false);
        TrialRequest? requested = null;
        a.CheckSavedWorld = (r, _) =>
        {
            requested = r;
            return Task.FromResult(new Outcome("failure", "saved world failed"));
        };
        var answer = await a.ApplyRelease("main", "build-2", Commit, "check-main", _ => { }, (_, _) => { }, default);
        Assert.Equal("failure", answer.State);
        Assert.NotNull(requested);
        Assert.Equal(live.Root, requested.Env.Root);
        Assert.NotEqual(dev.Root, requested.Env.Root);
        Assert.Equal(bp.Root, requested.Pass.Root);
        Assert.Equal(0, ((FakeTasks)a.Tasks).Starts);
        Assert.Equal("// old gamemode\r\n", live.Read("gamemode.js"));
    }
}
