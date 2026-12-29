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
    [InlineData("pending")]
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
            case "pending": File.WriteAllText(Path.Combine(forms, ".pending-batch"), "partial"); break;
            case "broken": File.WriteAllText(Path.Combine(forms, "1.json"), "{\"partial\":"); break;
            case "missing": Directory.Delete(forms, true); break;
            case "unknown": test["databaseDriver"] = "zip"; break;
            case "wrong server": test["databaseDriver"] = "mongodb"; test["databaseName"] = "thornswood-live"; break;
            case "wrong path": test["privDir"] = "../private"; break;
            case "no trial account":
                test["databaseDriver"] = "mongodb"; test["databaseName"] = "thornswood-dev";
                test["databaseUriFile"] = @"C:\Thornswood-Mongo\access\dev.uri";
                a.CheckSavedWorld = new SavedTrial(cfg.Home, tasks)
                {
                    Database = root => new TrialMongo(root)
                    {
                        ReadUri = path => path == @"C:\Thornswood-Mongo\access\dev.uri"
                            ? $"mongodb://dev:{new string('a', 64)}@127.0.0.1:27017/thornswood-dev?authSource=thornswood-dev&directConnection=true"
                            : throw new IOException("SECRET")
                    }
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
        if (problem == "no trial account") Assert.Contains("trial account", result.Summary);
        Assert.Equal(0, tasks.Starts);
        Assert.Equal(0, tasks.Ends);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        if (problem is "busy task" or "busy child" or "other process") Assert.Equal("do not touch", File.ReadAllText(held));
    }

    [Theory]
    [InlineData("ui")]
    [InlineData("game")]
    [InlineData("manifest")]
    [InlineData("voice")]
    public async Task APortTakenDuringTheExportBlocksTheTask(string conflict)
    {
        var (a, gh, s, bp, cfg) = MakeWithPassAndConfig(_ => null);
        a.CheckSavedWorld = null;
        BotRelease(gh, "build-1", "// proposed");
        bp.InUse = () =>
        {
            if (!File.Exists(Path.Combine(bp.RunDir, "start.json"))) return ([], []);
            var copy = JsonNode.Parse(File.ReadAllText(Path.Combine(bp.ServerDir, ServerOrder.Settings)))!;
            var game = (int)copy["port"]!;
            var voice = (int)copy["thornswoodVoicePort"]!;
            return conflict switch
            {
                "game" => ([game], []),
                "manifest" => ([], [game + 1]),
                "voice" => ([], [voice]),
                _ => ([], [1234])
            };
        };
        var result = await DeployCopy(a, "late-port");
        Assert.Equal("failure", result.State);
        Assert.Contains("stopped at ports", result.Summary);
        Assert.Equal(0, ((FakeTasks)a.Tasks).Starts);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.Empty(Directory.GetFileSystemEntries(bp.RunDir));
        Assert.False(File.Exists(Path.Combine(cfg.Home, "saved-trial.json")));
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

    // Exercise both the account boundary and the staging boundary. The
    // limited task must see exactly the staged copy, never the backup URI,
    // the source connection or the agent's private plans.
    [Theory]
    [InlineData("ok")]
    [InlineData("load failure")]
    [InlineData("cleanup failure")]
    [InlineData("cancel")]
    public async Task MongoStartUsesOnlyTheStagedWorldAndCleansUpEvenAfterAnInterruption(string problem)
    {
        const string mapping = "1:Old.esp=2:New.esp";
        string secret = new('b', 64);
        string trialUri = $"mongodb://trial:{secret}@127.0.0.1:27017/thornswood-trial?authSource=thornswood-trial&directConnection=true";
        string backupUri = $"mongodb://backup:{secret}@127.0.0.1:27017/admin?authSource=admin&directConnection=true";
        var operations = new List<string>();
        var seen = new List<string>();
        using var stop = new CancellationTokenSource();
        var (a, gh, s, bp, cfg) = MakeWithPassAndConfig(p =>
        {
            string At(string rel) => Path.Combine(p.ServerDir, rel);
            if (!File.Exists(Path.Combine(p.RunDir, "start.json"))) return WriteResult(p, true);
            var settings = JsonNode.Parse(File.ReadAllText(At(ServerOrder.Settings)))!;
            seen.Add((string)settings["databaseDriver"]!);
            seen.Add((string)settings["databaseName"]!);
            seen.Add((string)settings["databaseUriFile"]!);
            seen.Add(File.ReadAllText(At("trial.uri")) == trialUri ? "right account" : "wrong account");
            seen.Add(File.ReadAllText(At("private/property.json")));
            seen.Add(Directory.Exists(At("world")) ? "wrong driver" : "no file world");
            seen.Add(Directory.GetFiles(p.ServerDir, "*", SearchOption.AllDirectories)
                .Any(f => File.ReadAllText(f).Contains("SECRET") || File.ReadAllText(f).Contains("mongodb://backup:") ||
                          File.ReadAllText(f).Contains("mongodb://dev:"))
                ? "leak" : "private");
            if (problem == "cancel") { stop.Cancel(); return "hang"; }
            return TrialReceipt(p, problem == "load failure" ? "world" : "ready");
        });
        BotRelease(gh, "build-1", "// staged", withBot: false);
        var settings = JsonNode.Parse(s.Read(ServerOrder.Settings))!;
        settings["databaseDriver"] = "mongodb";
        settings["databaseName"] = "thornswood-dev";
        settings["databaseUriFile"] = @"C:\Thornswood-Mongo\access\dev.uri";
        File.WriteAllText(Path.Combine(s.Root, ServerOrder.Settings), settings.ToJsonString());
        string old = s.Read("private/property.json");
        bool refuse = problem == "cleanup failure";
        TrialMongo Mongo(string root) => new(root)
        {
            ReadUri = path => path switch
            {
                @"C:\Thornswood-Mongo\access\dev.uri" => $"mongodb://dev:{secret}@127.0.0.1:27017/thornswood-dev?authSource=thornswood-dev&directConnection=true",
                @"C:\Thornswood-Mongo\access\backup.uri" => backupUri,
                @"C:\Thornswood-Mongo\access\trial.uri" => trialUri,
                _ => throw new InvalidDataException()
            },
            RunPlan = (text, _) =>
            {
                var plan = JsonNode.Parse(text)!;
                var op = (string)plan["op"]!;
                operations.Add(op);
                switch (op)
                {
                    case "export":
                        var dir = Directory.CreateDirectory((string)plan["to"]!).FullName;
                        string one = Path.Combine(dir, "1.json");
                        File.WriteAllText(one, "{}");
                        var checksums = new Dictionary<string, string> { ["1.json"] = ReleaseFetch.FileSha256(one) };
                        File.WriteAllText((string)plan["manifest"]!, JsonSerializer.Serialize(new
                        {
                            db = (string)plan["db"]!, count = 1, forms = checksums
                        }));
                        return Task.FromResult("EXPORTED|1");
                    case "swap":
                        if ((string)plan["swaps"]! != mapping) throw new InvalidDataException();
                        File.WriteAllText(Path.Combine((string)plan["priv"]!, "property.json"), "swapped");
                        return Task.FromResult("SWAPPED");
                    case "apply": return Task.FromResult("APPLIED|1|0|0|1");
                    case "empty":
                        if (refuse && operations.Count > 3) throw new IOException("SECRET");
                        return Task.FromResult("EMPTIED|0");
                    default: throw new InvalidDataException();
                }
            },
        };
        var trial = new SavedTrial(cfg.Home, a.Tasks) { Database = Mongo };
        a.CheckSavedWorld = (r, ct) => trial.Run(r with { Swaps = mapping }, ct);
        var messages = new List<string>();
        var run = a.ApplyRelease("dev", "build-1", Commit, "with-saves", messages.Add, (_, _) => { }, stop.Token);
        if (problem == "cancel")
        {
            await Assert.ThrowsAnyAsync<OperationCanceledException>(() => run);
            Assert.Equal(1, ((FakeTasks)a.Tasks).Ends);
        }
        else
        {
            var result = await run;
            Assert.Equal(problem == "ok" ? "success" : "failure", result.State);
            Assert.DoesNotContain("SECRET", result.Summary);
        }
        Assert.Equal(new[] { "export", "swap", "empty", "apply", "empty" }, operations);
        Assert.Equal(new[] { "mongodb", "thornswood-trial", "trial.uri", "right account", "swapped", "no file world", "private" }, seen);
        Assert.Equal(old, s.Read("private/property.json"));
        Assert.Equal(problem == "ok" ? "// staged" : "// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.DoesNotContain("SECRET", string.Join("\n", messages));
        Assert.Empty(Directory.GetFileSystemEntries(bp.RunDir));
        Assert.False(Directory.Exists(Path.Combine(cfg.Home, "saved-trial")));
        string marker = Path.Combine(cfg.Home, "saved-trial.json");
        Assert.Equal(refuse, File.Exists(marker));
        if (refuse)
        {
            refuse = false;
            await trial.Recover(cfg.Environments["dev"], messages.Add);
            Assert.False(File.Exists(marker));
            Assert.Equal(6, operations.Count);
            Assert.Equal("empty", operations.Last());
        }
    }

    [Fact]
    public async Task RecoveryOnlyRemovesTheRecordedIdleCopyAndNeverArchivesIt()
    {
        var (a, _, _, bp, cfg) = MakeWithPassAndConfig(_ => null);
        var tasks = (FakeTasks)a.Tasks;
        var env = cfg.Environments["dev"];
        var marker = Path.Combine(cfg.Home, "saved-trial.json");
        var privateFile = Path.Combine(bp.RunDir, "start.json");
        File.WriteAllText(privateFile, "{}");
        File.WriteAllText(bp.PassLogPath, "SECRET");
        Assert.Null(bp.KeepLast(_ => { }));
        void Mark(string dir) => File.WriteAllText(marker, JsonSerializer.Serialize(new
        {
            Run = dir, TaskName = env.BotPassTask, UsesMongo = false
        }));
        var trial = new SavedTrial(cfg.Home, tasks);
        Mark(Temp());
        await trial.Recover(env, _ => { });
        Assert.True(File.Exists(privateFile));
        Mark(bp.RunDir);
        tasks.Child = true;
        await trial.Recover(env, _ => { });
        Assert.True(File.Exists(privateFile));
        tasks.Child = false;
        await trial.Recover(env, _ => { });
        Assert.Empty(Directory.GetFileSystemEntries(bp.RunDir));
        Assert.False(File.Exists(marker));
        Assert.False(Directory.Exists(bp.KeptDir));
        Assert.Equal(0, tasks.Starts + tasks.Ends);
    }
}
