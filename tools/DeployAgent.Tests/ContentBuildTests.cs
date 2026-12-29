#nullable enable
using System.IO.Compression;
using System.Net;
using System.Text;
using System.Text.Json;
using Thornswood.DeployAgent;
using Xunit;

namespace Thornswood.DeployAgent.Tests;

// The content build (#5191, stage 3): a Deployment to Content is built by the
// gate's Build-Content verb and put on a draft Release named by its inputs.
public sealed partial class AgentTests
{
    const string KeyA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const string KeyB = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    const string BuiltFrom = "1111111111111111111111111111111111111111";

    static string ContentPayload(string key, string server = "dev") => $"{{\"content\":\"{key}\",\"server\":\"{server}\"}}";

    readonly Dictionary<Agent, string> contentHomes = new();
    string HomeOf(Agent a) => contentHomes[a];

    /// <summary>An agent looking after the content build alone, its gate a
    /// stand-in, and Build-Content's kept builds in a folder of the test's.</summary>
    (Agent agent, FakeGitHub gh, FakeGate gate, EnvConfig env) MakeContent(bool service = true, ITokenSource? tokens = null)
    {
        var gh = new FakeGitHub { QueueRefs = () => QueueHead(Queued) };
        var http = new HttpClient(gh);
        owned.Add(http);
        var home = Temp();
        var env = Config.DefaultContent();
        env.Root = Temp();
        var cfg = new Config { Repo = "O/R", Api = FakeGitHub.Api, Home = home, Environments = { [ContentBuild.Kind] = env } };
        var gate = new FakeGate();
        var gh2 = new GitHub(FakeGitHub.Api, "O/R", tokens ?? new StaticToken("t"), http);
        var a = new Agent(cfg, gh2, new FakeVerifier(), new(), "1.0.0", "", l => { lock (said) said.Add(l); }) { Host = "box", Gate = service ? gate : null };
        if (service) a.Content = new ContentBuild(env, gh2, gate, Path.Combine(home, "work"));
        contentHomes[a] = home;
        return (a, gh, gate, env);
    }

    /// <summary>A build as Build-Content keeps it: files\ at repository paths,
    /// and build.json naming each one's sha256.</summary>
    static Dictionary<string, byte[]> KeepBuild(EnvConfig env, string key, string server = "dev", string commit = BuiltFrom, string root = "")
    {
        var files = new Dictionary<string, byte[]>
        {
            ["game/content/Thornswood-Content.esp"] = B("TES4 the plugin"),
            ["game/data/last-plugin.recipe"] = B("recipe"),
            ["game/gamemode-tables/Recipes.json"] = B("{\"r\":1}"),
        };
        var dir = Path.Combine(env.Root, root == "" ? server : root, key);
        foreach (var (n, b) in files)
        {
            var p = Path.Combine(dir, "files", n.Replace('/', Path.DirectorySeparatorChar));
            Directory.CreateDirectory(Path.GetDirectoryName(p)!);
            File.WriteAllBytes(p, b);
        }
        var rec = new { issue = 5191, server, key, commit, built = "2026-11-12T23:00:00Z", files = files.ToDictionary(kv => kv.Key, kv => Sha(kv.Value)) };
        File.WriteAllBytes(Path.Combine(dir, "build.json"), JsonSerializer.SerializeToUtf8Bytes(rec));
        return files;
    }

    static void Builds(FakeGate gate, string key, string server = "dev", string commit = BuiltFrom) =>
        gate.Answers[$"Build-Content -Server {server}"] = new GateRun(0, [$"inputs: 40 files at {commit}", $"BUILT {key}", $"FROM {commit}", "3 files"]);

    void HasContentStates(FakeGitHub gh, long id, string want)
    {
        var got = string.Join(",", gh.States(id));
        if (got != want) Assert.Fail($"Deployment {id}: expected {want}, got {got}: {(string?)gh.Last(id)?["description"]}\n" + string.Join("\n", said));
    }

    [Fact]
    public async Task AContentDeploymentIsBuiltByTheGateAndPutUpAsADraftNamedByItsInputs()
    {
        var (a, gh, gate, env) = MakeContent();
        var files = KeepBuild(env, KeyA);
        Builds(gate, KeyA);
        var id = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);

        HasContentStates(gh, id, "in_progress,success");
        Assert.Equal(["Build-Content -Server dev"], gate.Asked);
        Assert.Contains("built aaaaaaaaaaaa from 1111111", (string)gh.Last(id)!["description"]!);
        var draft = Assert.Single(gh.DraftList);
        Assert.Equal(ContentBuild.Tag("dev", KeyA), (string)draft["tag_name"]!);
        var up = gh.Uploaded[(long)draft["id"]!];
        Assert.Equal([ContentBuild.RecordName, ContentBuild.ZipName], up.Keys.Order(StringComparer.Ordinal));
        using var z = new ZipArchive(new MemoryStream(up[ContentBuild.ZipName]));
        Assert.Equal(files.Keys.Order(StringComparer.Ordinal), z.Entries.Select(e => e.FullName));
        foreach (var e in z.Entries)
        {
            using var s = e.Open();
            using var m = new MemoryStream();
            s.CopyTo(m);
            Assert.Equal(files[e.FullName], m.ToArray());
        }
        Assert.Equal(File.ReadAllBytes(Path.Combine(env.Root, "dev", KeyA, "build.json")), up[ContentBuild.RecordName]);
    }

    [Fact]
    public async Task TheSameBuildTwiceGivesTheSameZip()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA);
        Builds(gate, KeyA);
        gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        var first = gh.Uploaded[(long)gh.DraftList[0]["id"]!][ContentBuild.ZipName];
        gh.DraftList.Clear();
        gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        Assert.Equal(first, gh.Uploaded[(long)gh.DraftList[0]["id"]!][ContentBuild.ZipName]);
    }

    [Fact]
    public async Task ADraftAlreadyUpWholeIsNotMadeAgain()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA);
        Builds(gate, KeyA);
        gh.AddDraft(ContentBuild.Tag("dev", KeyA), DateTimeOffset.UtcNow.AddHours(-1), ContentBuild.ZipName, ContentBuild.RecordName);
        var id = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,success");
        Assert.Equal(0, gh.DraftsMade);
        Assert.Single(gh.DraftList);
    }

    [Fact]
    public async Task ADraftCutShortIsTakenDownAndMadeAgainWhole()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA);
        Builds(gate, KeyA);
        gh.QueueRefs = null; // No queue read for a release build.
        var cut = gh.AddDraft(ContentBuild.Tag("dev", KeyA), DateTimeOffset.UtcNow.AddHours(-1), ContentBuild.ZipName);
        var id = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,success");
        var d = Assert.Single(gh.DraftList);
        Assert.NotEqual((long)cut["id"]!, (long)d["id"]!);
        Assert.Equal(2, gh.Uploaded[(long)d["id"]!].Count);
    }

    [Fact]
    public async Task AKeptBuildNotAsItsBuildJsonSaysIsNeverPutUp()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA);
        File.WriteAllText(Path.Combine(env.Root, "dev", KeyA, "files", "game", "data", "last-plugin.recipe"), "changed");
        Builds(gate, KeyA);
        var id = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,failure");
        Assert.Contains("has game/data/last-plugin.recipe not as its build.json says", (string)gh.Last(id)!["description"]!);
        Assert.Empty(gh.DraftList);
    }

    [Fact]
    public async Task ABuildJsonNamingAPathOutsideTheRepositoryIsRefused()
    {
        var (_, _, _, env) = MakeContent();
        var dir = Path.Combine(env.Root, "dev", KeyA);
        Directory.CreateDirectory(dir);
        File.WriteAllText(Path.Combine(dir, "build.json"), $"{{\"key\":\"{KeyA}\",\"server\":\"dev\",\"commit\":\"{BuiltFrom}\",\"files\":{{\"../../x\":\"00\"}}}}");
        var (files, why) = ContentBuild.Read(dir, KeyA, "dev");
        Assert.Null(files);
        Assert.Contains("outside the repository", why);
    }

    [Fact]
    public async Task ABuildThatStopsFailsTheDeploymentWithWhatItSaid()
    {
        var (a, gh, gate, env) = MakeContent();
        gate.Answers["Build-Content -Server dev"] = new GateRun(1, ["inputs: 40 files", "STOP. Add-ContentRecords.py ended with exit 1. The chain did not run and nothing was kept."]);
        var id = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,failure");
        Assert.StartsWith("not built: Add-ContentRecords.py ended with exit 1.", (string)gh.Last(id)!["description"]!);
        Assert.Empty(gh.DraftList);
    }

    // #9705: a status holds 140 characters, so the reason was cut in the
    // middle and nothing else held it.
    [Fact]
    public async Task AFailedBuildsWholeLogIsKeptInTheAgentsFolderAndItsStatusSaysHowToReadIt()
    {
        var (a, gh, gate, env) = MakeContent();
        const string why = "Add-ContentRecords.py ended with exit 1: FileNotFoundError: No such file or directory: 'C:\\Windows\\Temp\\a-run-folder\\repo\\game\\data\\waters.json'. The chain did not run and nothing was kept.";
        gate.Answers["Build-Content -Server dev"] = new GateRun(1, ["Traceback (most recent call last):", "from 203.0.113.9:7777", "STOP. " + why]);
        var id = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);

        var said = (string)gh.Last(id)!["description"]!;
        Assert.StartsWith("not built: Add-ContentRecords.py ended with exit 1: FileNotFoundError", said);
        Assert.EndsWith($"... (Get-Logs -Deployment {id})", said);
        Assert.Equal(ContentBuild.StatusLength, said.Length);
        // Named, never served: no address to it goes on the Deployment.
        Assert.False(gh.Last(id)!.ContainsKey("log_url"));
        var log = File.ReadAllText(Path.Combine(HomeOf(a), "logs", $"deploy-{id}.log"));
        Assert.Contains("Traceback (most recent call last):", log);
        Assert.Contains("FAILURE: not built: " + why, log);
        Assert.Contains("from <address>", log);
        Assert.DoesNotContain("203.0.113.9", log);
        Assert.Empty(Directory.EnumerateFiles(env.Root, "*.log", SearchOption.AllDirectories));
    }

    [Fact]
    public async Task ABuildThatGaveNoReasonSaysSo()
    {
        var (a, gh, gate, _) = MakeContent();
        gate.Answers["Build-Content -Server dev"] = new GateRun(3, ["inputs: 40 files"]);
        var id = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        Assert.Equal($"not built: Build-Content ended with exit 3 and gave no reason (Get-Logs -Deployment {id})", (string)gh.Last(id)!["description"]!);
    }

    [Fact]
    public async Task ABuildThatWorkedKeepsItsLogAndOnlyTheNewestAreKept()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA);
        Builds(gate, KeyA);
        var logs = Path.Combine(HomeOf(a), "logs");
        Directory.CreateDirectory(logs);
        File.WriteAllText(Path.Combine(logs, "agent.log"), "the agent's own");
        for (var i = 0; i < ContentBuild.KeepLogs; i++)
        {
            var p = Path.Combine(logs, $"deploy-{i}.log");
            File.WriteAllText(p, "older");
            File.SetLastWriteTimeUtc(p, DateTime.UtcNow.AddHours(i - 200));
        }
        var id = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,success");
        Assert.DoesNotContain("Get-Logs", (string)gh.Last(id)!["description"]!);
        Assert.Contains("SUCCESS: built", File.ReadAllText(Path.Combine(logs, $"deploy-{id}.log")));
        Assert.Equal(ContentBuild.KeepLogs, Directory.GetFiles(logs, "deploy-*.log").Length);
        Assert.False(File.Exists(Path.Combine(logs, "deploy-0.log")));
        Assert.True(File.Exists(Path.Combine(logs, "agent.log")));
    }

    [Fact]
    public async Task ALogThatCouldNotBeKeptIsNotPointedAt()
    {
        var (a, gh, gate, _) = MakeContent();
        // A file where the folder goes.
        File.WriteAllText(Path.Combine(HomeOf(a), "logs"), "");
        gate.Answers["Build-Content -Server dev"] = new GateRun(1, ["STOP. The box has no store."]);
        var id = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        Assert.Equal("not built: The box has no store.", (string)gh.Last(id)!["description"]!);
        Assert.Contains(said, l => l.Contains("THE BUILD'S LOG WAS NOT KEPT"));
    }

    [Fact]
    public async Task AGateThatNeverTookTheLineIsAnErrorNotAFailure()
    {
        var (a, gh, gate, _) = MakeContent();
        gate.Answers["Build-Content -Server dev"] = new GateRun(65, ["the gate did not take the request within 30 minutes"], Taken: false);
        var id = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,error");
    }

    [Fact]
    public async Task AnUploadRefusedIsAnErrorAndLeavesTheDraftToBeMadeAgain()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA);
        Builds(gate, KeyA);
        gh.UploadAnswer = System.Net.HttpStatusCode.Forbidden;
        var id = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,error");
        Assert.Contains("built aaaaaaaaaaaa, not put up", (string)gh.Last(id)!["description"]!);
    }

    [Fact]
    public async Task WhenMainMovedOnTheBuildIsPutUpByWhatWasBuiltAndSaysSo()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyB);
        Builds(gate, KeyB);
        var id = gh.AddDeployment("Content", "2222222222222222222222222222222222222222", ContentPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,success");
        Assert.Equal(ContentBuild.Tag("dev", KeyB), (string)Assert.Single(gh.DraftList)["tag_name"]!);
        Assert.Contains("main had moved on", (string)gh.Last(id)!["description"]!);
    }

    [Fact]
    public async Task TheNewestDraftsOfAServerAreKeptAndTheOtherServersAreLeftAlone()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA);
        Builds(gate, KeyA);
        var t0 = DateTimeOffset.UtcNow.AddDays(-30);
        for (var i = 0; i < 20; i++) gh.AddDraft(ContentBuild.Tag("dev", i.ToString("x64")), t0.AddHours(i), ContentBuild.ZipName, ContentBuild.RecordName);
        gh.AddDraft(ContentBuild.Tag("main", KeyB), t0, ContentBuild.ZipName, ContentBuild.RecordName);
        gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        var dev = gh.DraftList.Where(d => ((string)d["tag_name"]!).StartsWith("content-dev-")).Select(d => (string)d["tag_name"]!).ToList();
        Assert.Equal(ContentBuild.Keep, dev.Count);
        Assert.Contains(ContentBuild.Tag("dev", KeyA), dev);
        Assert.Contains(ContentBuild.Tag("dev", 19.ToString("x64")), dev);
        Assert.DoesNotContain(ContentBuild.Tag("dev", 4.ToString("x64")), dev);
        Assert.Contains(gh.DraftList, d => (string)d["tag_name"]! == ContentBuild.Tag("main", KeyB));
    }

    [Theory]
    [InlineData("{\"release\":\"build-1\"}", "no payload naming a content key")]
    [InlineData("{\"content\":\"abc\",\"server\":\"dev\"}", "no payload naming a content key")]
    [InlineData("{\"content\":\"" + KeyA + "\",\"server\":\"live\"}", "not dev or main")]
    public async Task AContentDeploymentWithABadPayloadFailsAndRunsNothing(string payload, string why)
    {
        var (a, gh, gate, _) = MakeContent();
        var id = gh.AddDeployment("Content", BuiltFrom, payload);
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,failure");
        Assert.Contains(why, (string)gh.Last(id)!["description"]!);
        Assert.Empty(gate.Asked);
    }

    [Fact]
    public async Task ASingleLookLeavesContentDeploymentsToTheService()
    {
        var (a, gh, gate, _) = MakeContent(service: false);
        var id = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        Assert.Empty(gh.States(id));
        Assert.Empty(gate.Asked);
    }


    // A MERGE THE QUEUE HOLDS (#6879): built by the gate as the limited
    // account, kept apart and put on a draft no release takes.
    const string Queued = "3333333333333333333333333333333333333333";

    static HttpResponseMessage QueueHead(string commit) =>
        new(HttpStatusCode.OK) { Content = new StringContent(JsonSerializer.Serialize(new[] {
            new { @ref = "refs/heads/gh-readonly-queue/main/pr-1", @object = new { type = "commit", sha = commit } }
        })) };

    static string QueuedPayload(string key, string queued = Queued) => $"{{\"content\":\"{key}\",\"server\":\"dev\",\"commit\":\"{queued}\",\"queued\":\"{queued}\"}}";

    static void BuildsQueued(FakeGate gate, string key, string commit = Queued, string how = "BUILT") =>
        gate.Answers[$"Build-Content -Server dev -Queued {Queued}"] = new GateRun(0, [$"inputs: 40 files at {Queued}", $"{how} {key}", $"FROM {commit}", "3 files"]);

    [Fact]
    public async Task AQueuedMergeIsBuiltAsTheLimitedAccountAndPutOnADraftOfItsOwn()
    {
        var (a, gh, gate, env) = MakeContent();
        var files = KeepBuild(env, KeyA, commit: Queued, root: "queue-dev");
        BuildsQueued(gate, KeyA);
        var id = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);

        HasContentStates(gh, id, "in_progress,success");
        Assert.Equal([$"Build-Content -Server dev -Queued {Queued}"], gate.Asked);
        Assert.Contains("queued merge 3333333", (string)gh.Last(id)!["description"]!);
        var draft = Assert.Single(gh.DraftList);
        Assert.Equal(ContentBuild.QueueTag("dev", KeyA), (string)draft["tag_name"]!);
        Assert.DoesNotContain(gh.DraftList, d => ((string)d["tag_name"]!).StartsWith("content-dev-"));
        using var z = new ZipArchive(new MemoryStream(gh.Uploaded[(long)draft["id"]!][ContentBuild.ZipName]));
        Assert.Equal(files.Keys.Order(StringComparer.Ordinal), z.Entries.Select(e => e.FullName));
    }

    // The merge before it had the same inputs, so the box answers with the
    // build it made for that one, which names that one's commit.
    [Fact]
    public async Task AQueuedMergeWithAnEarlierOnesInputsIsAnsweredWithTheBuildKeptForThem()
    {
        const string earlier = "5555555555555555555555555555555555555555";
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA, commit: earlier, root: "queue-dev");
        BuildsQueued(gate, KeyA, earlier, "REUSED");
        var id = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,success");
        var draft = Assert.Single(gh.DraftList);
        Assert.Equal(ContentBuild.QueueTag("dev", KeyA), (string)draft["tag_name"]!);
        Assert.Equal(Queued, Assert.Single(gh.DraftTargets));
        using var record = JsonDocument.Parse(gh.Uploaded[(long)draft["id"]!][ContentBuild.RecordName]);
        Assert.Equal(earlier, record.RootElement.GetProperty("commit").GetString());
    }

    // #10693. The gate held this group when it built the files. By the
    // time the agent can post its draft the group may have left the queue.
    [Fact]
    public async Task AReleasedQueueGroupLeavesEveryDraftAlone()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA, commit: Queued, root: "queue-dev");
        BuildsQueued(gate, KeyA);
        var partial = gh.AddDraft(ContentBuild.QueueTag("dev", KeyA), DateTimeOffset.UtcNow, ContentBuild.ZipName);
        gh.DraftAnswer = HttpStatusCode.Forbidden;
        gh.QueueRefs = () =>
        {
            Assert.Equal(1, gh.DraftListsRead);
            Assert.Single(gate.Asked);
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(JsonSerializer.Serialize(new[] {
                new { @ref = "refs/heads/gh-readonly-queue/main/pr-1", @object = new { type = "commit", sha = Queued[..39] + "4" } },
                new { @ref = "refs/heads/gh-readonly-queue/main-old/pr-2", @object = new { type = "commit", sha = Queued } },
                new { @ref = "refs/heads/gh-readonly-queue/main/pr-3", @object = new { type = "commit", sha = BuiltFrom } }
            })) };
        };
        var id = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,inactive");
        Assert.Contains("queue let go of 3333333", (string)gh.Last(id)!["description"]!);
        Assert.Same(partial, Assert.Single(gh.DraftList));
        Assert.Empty(gh.DraftTargets);
        Assert.False(Directory.Exists(Path.Combine(HomeOf(a), "work", "content-" + id)));
        Assert.True(File.Exists(Path.Combine(env.Root, "queue-dev", KeyA, "build.json")));
    }

    [Fact]
    public async Task AQueueGroupCanLeaveWhileTheAgentTakesDownAPartialDraft()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA, commit: Queued, root: "queue-dev");
        BuildsQueued(gate, KeyA);
        gh.AddDraft(ContentBuild.QueueTag("dev", KeyA), DateTimeOffset.UtcNow, ContentBuild.ZipName);
        gh.QueueRefs = () => gh.DraftList.Count != 0 ? QueueHead(Queued)
            : new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("[]") };
        var id = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,inactive");
        Assert.Empty(gh.DraftList);
        Assert.Empty(gh.DraftTargets);
    }

    [Theory]
    [InlineData("gone", "inactive")]
    [InlineData("held", "error")]
    [InlineData("unreadable", "error")]
    [InlineData("malformed", "error")]
    public async Task AForbiddenQueueDraftIsInactiveOnlyIfTheGroupJustLeft(string after, string state)
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA, commit: Queued, root: "queue-dev");
        BuildsQueued(gate, KeyA);
        gh.DraftAnswer = HttpStatusCode.Forbidden;
        int reads = 0;
        gh.QueueRefs = () =>
        {
            reads++;
            if (gh.DraftTargets.Count == 0 || after == "held") return QueueHead(Queued);
            if (after == "unreadable") return new HttpResponseMessage(HttpStatusCode.ServiceUnavailable);
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(after == "gone" ? "[]" : "[{}]") };
        };
        var id = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress," + state);
        Assert.Equal(2, reads);
        Assert.Equal(Queued, Assert.Single(gh.DraftTargets));
        Assert.Empty(gh.DraftList);
        Assert.Contains(state == "inactive" ? "queue let go of 3333333" : "HTTP 403: draft refused", (string)gh.Last(id)!["description"]!);
        Assert.Contains("HTTP 403: draft refused", File.ReadAllText(Path.Combine(HomeOf(a), "logs", $"deploy-{id}.log")));
    }

    sealed class ExpiringToken : ITokenSource
    {
        public bool RefuseRefresh;
        public Task<string> TokenAsync(CancellationToken ct)
        {
            if (!RefuseRefresh) return Task.FromResult("t");
            RefuseRefresh = false;
            throw new GitHubException("POST", "/app/installations/1/access_tokens", 403, "refresh refused");
        }
    }

    [Fact]
    public async Task AForbiddenTokenRefreshBeforePostingAQueueDraftStaysAnError()
    {
        var token = new ExpiringToken();
        var (a, gh, gate, env) = MakeContent(tokens: token);
        KeepBuild(env, KeyA, commit: Queued, root: "queue-dev");
        BuildsQueued(gate, KeyA);
        int reads = 0;
        gh.QueueRefs = () =>
        {
            if (++reads > 1) return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("[]") };
            token.RefuseRefresh = true;
            return QueueHead(Queued);
        };
        var id = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,error");
        Assert.Equal(1, reads);
        Assert.Empty(gh.DraftTargets);
        Assert.Contains("HTTP 403: refresh refused", File.ReadAllText(Path.Combine(HomeOf(a), "logs", $"deploy-{id}.log")));
    }

    [Theory]
    [InlineData("read", 403)]
    [InlineData("malformed", 200)]
    [InlineData("draft", 422)]
    [InlineData("upload", 403)]
    public async Task OtherQueueUploadFailuresStayErrors(string at, int status)
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA, commit: Queued, root: "queue-dev");
        BuildsQueued(gate, KeyA);
        int reads = 0;
        gh.QueueRefs = () =>
        {
            reads++;
            if (at == "malformed") return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("[{}]") };
            return at == "read" ? new HttpResponseMessage((HttpStatusCode)status) : QueueHead(Queued);
        };
        if (at == "draft") gh.DraftAnswer = (HttpStatusCode)status;
        if (at == "upload") gh.UploadAnswer = (HttpStatusCode)status;
        var id = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,error");
        Assert.Equal(1, reads);
        Assert.Contains(at == "malformed" ? "invalid merge queue head" : $"HTTP {status}",
            File.ReadAllText(Path.Combine(HomeOf(a), "logs", $"deploy-{id}.log")));
        if (at is "read" or "malformed") Assert.Empty(gh.DraftTargets);
    }

    // #10713: five asks for merge groups the queue had let go were answered
    // one a pass, each after the agent's whole wait, while a release waited.
    [Fact]
    public async Task AsksForMergesTheQueueNoLongerHoldsAreAllAnsweredInOnePassUnbuilt()
    {
        const string gone1 = "6666666666666666666666666666666666666666";
        const string gone2 = "7777777777777777777777777777777777777777";
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA, commit: Queued, root: "queue-dev");
        BuildsQueued(gate, KeyA);
        gh.QueueHeads = [Queued];
        var first = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA, gone1));
        var second = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyB, gone2));
        var held = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);

        HasContentStates(gh, first, "inactive");
        HasContentStates(gh, second, "inactive");
        Assert.Contains("no longer holds 666666666666", (string)gh.Last(first)!["description"]!);
        HasContentStates(gh, held, "in_progress,success");
        Assert.Equal([$"Build-Content -Server dev -Queued {Queued}"], gate.Asked);
        // One read for all three asks, and the one built checks again before
        // its draft goes up (#10693).
        Assert.Equal(2, gh.QueueReads);

        // Answered once: the next pass reads neither again, and asks GitHub
        // for the queue only when an unanswered queued ask is left.
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, first, "inactive");
        Assert.Equal(2, gh.QueueReads);
    }

    // An ask for main's build never waits on the queue's list.
    [Fact]
    public async Task AnAskForMainsBuildDoesNotReadTheQueue()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA);
        Builds(gate, KeyA);
        gh.QueueHeads = [];
        var id = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,success");
        Assert.Equal(0, gh.QueueReads);
    }

    [Fact]
    public async Task AQueuedBuildOfOtherInputsIsNeverPutUp()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyB, commit: Queued, root: "queue-dev");
        BuildsQueued(gate, KeyB);
        var id = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,failure");
        Assert.Contains("not the queued merge 3333333's aaaaaaaaaaaa", (string)gh.Last(id)!["description"]!);
        Assert.Empty(gh.DraftList);
    }

    [Fact]
    public async Task AQueuedMergeIsNeverBuiltFromMainsKeptBuilds()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA, commit: Queued);
        BuildsQueued(gate, KeyA);
        var id = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,failure");
        Assert.Contains("has no build.json on the box", (string)gh.Last(id)!["description"]!);
        Assert.Empty(gh.DraftList);
    }

    // A HOTFIX (#9810): the gate builds that commit, on a draft of its own.
    const string HotfixCommit = "4444444444444444444444444444444444444444";
    static string HotfixPayload(string key) => $"{{\"content\":\"{key}\",\"server\":\"dev\",\"commit\":\"{HotfixCommit}\",\"hotfix\":true}}";
    static void BuildsHotfix(FakeGate gate, string key, string how = "BUILT", string commit = HotfixCommit) =>
        gate.Answers[$"Build-Content -Server dev -Hotfix {HotfixCommit}"] = new GateRun(0, [$"{how} {key}", $"FROM {commit}", "3 files"]);

    [Theory]
    [InlineData("BUILT", HotfixCommit)]
    [InlineData("REUSED", Queued)]
    public async Task AHotfixIsBuiltByItsCommitAndPutOnADraftOfItsOwn(string how, string from)
    {
        var (a, gh, gate, env) = MakeContent();
        gh.QueueRefs = null; // No queue read for a hotfix.
        KeepBuild(env, KeyA, commit: from, root: "hotfix-dev");
        BuildsHotfix(gate, KeyA, how, from);
        var id = gh.AddDeployment("Content", BuiltFrom, HotfixPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,success");
        Assert.Equal([$"Build-Content -Server dev -Hotfix {HotfixCommit}"], gate.Asked);
        Assert.Equal(ContentBuild.HotfixTag("dev", KeyA), (string)Assert.Single(gh.DraftList)["tag_name"]!);
    }

    [Fact]
    public async Task AHotfixsBuildOfOtherInputsIsNeverPutUp()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyB, commit: HotfixCommit, root: "hotfix-dev");
        BuildsHotfix(gate, KeyB);
        var id = gh.AddDeployment("Content", BuiltFrom, HotfixPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,failure");
        Assert.Contains("not the hotfix", (string)gh.Last(id)!["description"]!);
        Assert.Empty(gh.DraftList);
    }

    [Fact]
    public async Task ANewerAskForMainLeavesAHotfixsAskStanding()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA, commit: HotfixCommit, root: "hotfix-dev");
        KeepBuild(env, KeyB);
        BuildsHotfix(gate, KeyA);
        Builds(gate, KeyB);
        var hotfix = gh.AddDeployment("Content", BuiltFrom, HotfixPayload(KeyA));
        var main = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyB));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, hotfix, "in_progress,success");
        Assert.Empty(gh.States(main));
    }

    [Fact]
    public async Task AHotfixPayloadThatNamesNoCommitRunsNothing()
    {
        var (a, gh, gate, _) = MakeContent();
        var id = gh.AddDeployment("Content", BuiltFrom, $"{{\"content\":\"{KeyA}\",\"server\":\"dev\",\"hotfix\":true}}");
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,failure");
        Assert.Contains("is not a commit", (string)gh.Last(id)!["description"]!);
        Assert.Empty(gate.Asked);
    }

    [Fact]
    public async Task TheNewestAskForMainTakesThePlaceOfTheOldestItStandsFor()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA, commit: Queued, root: "queue-dev");
        KeepBuild(env, KeyB);
        BuildsQueued(gate, KeyA);
        Builds(gate, KeyB);
        var oldMain = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyB));
        var queued = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
        var main = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyB));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, oldMain, "inactive");
        HasContentStates(gh, main, "in_progress,success");
        Assert.Empty(gh.States(queued));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, queued, "in_progress,success");
        Assert.Equal(["Build-Content -Server dev", $"Build-Content -Server dev -Queued {Queued}"], gate.Asked);
    }

    // The place is kept from one pass to the next: a queued merge's build
    // took the pass on which the older ask was marked, and two more merges
    // asked since.
    [Fact]
    public async Task AnAskForMainKeepsThatPlaceWhileMoreMergesAsk()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA, commit: Queued, root: "queue-dev");
        KeepBuild(env, KeyB);
        BuildsQueued(gate, KeyA);
        Builds(gate, KeyB);
        var before = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
        var first = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyB));
        var queued = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
        var second = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyB));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, before, "in_progress,success");
        HasContentStates(gh, first, "inactive");
        var third = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyB));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, second, "inactive");
        HasContentStates(gh, third, "in_progress,success");
        Assert.Empty(gh.States(queued));
    }

    // Twenty newer asks do not hide an old one that has no answer.
    [Fact]
    public async Task AnUnansweredAskIsStillAnsweredHoweverManyCameAfterIt()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA, commit: Queued, root: "queue-dev");
        BuildsQueued(gate, KeyA);
        var first = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
        for (var i = 0; i < 20; i++) gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, first, "in_progress,success");
    }

    // Once main is built, the next ask for it starts at the end of the line,
    // so main's builds and the queue's take turns.
    [Fact]
    public async Task AnAskForMainAfterABuiltOneWaitsBehindTheQueuedAsks()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA, commit: Queued, root: "queue-dev");
        KeepBuild(env, KeyB);
        BuildsQueued(gate, KeyA);
        Builds(gate, KeyB);
        var built = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyB));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, built, "in_progress,success");
        var queued = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
        var main = gh.AddDeployment("Content", BuiltFrom, ContentPayload(KeyB));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, queued, "in_progress,success");
        Assert.Empty(gh.States(main));
    }

    [Fact]
    public async Task EveryQueuedAskIsBuiltOldestFirstAndNoneIsPassedOver()
    {
        var (a, gh, gate, env) = MakeContent();
        KeepBuild(env, KeyA, commit: Queued, root: "queue-dev");
        BuildsQueued(gate, KeyA);
        var first = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
        var second = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, first, "in_progress,success");
        Assert.Empty(gh.States(second));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, second, "in_progress,success");
    }

    [Fact]
    public async Task AQueuedAskNamingNoCommitFailsAndRunsNothing()
    {
        var (a, gh, gate, _) = MakeContent();
        var id = gh.AddDeployment("Content", BuiltFrom, QueuedPayload(KeyA, "main; Deploy-Server"));
        await a.Pass(ContentBuild.Kind, CancellationToken.None);
        HasContentStates(gh, id, "in_progress,failure");
        Assert.Contains("is not a commit (40 hex)", (string)gh.Last(id)!["description"]!);
        Assert.Empty(gate.Asked);
    }

    [Fact]
    public void AgentJsonNamesTheContentBuildAndItStartsFromItsDefault()
    {
        var p = Path.Combine(Temp(), "agent.json");
        File.WriteAllText(p, "{\"repo\":\"O/R\",\"environments\":{\"dev\":{},\"content\":{}}}");
        var c = Config.Load(p);
        Assert.Equal(ContentBuild.Kind, c.Environments["content"].Kind);
        Assert.Equal("Content", c.Environments["content"].GitHubEnvironment);
        Assert.Equal(@"C:\Thornswood-ContentBuilds", c.Environments["content"].Root);
        Assert.Equal(new SortedDictionary<string, string> { ["contents"] = "write" }, AppTokens.ContentsWrite);
    }
}
