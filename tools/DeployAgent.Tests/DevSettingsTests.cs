using System.Text.Json.Nodes;
using Thornswood.DeployAgent;
using Xunit;

namespace Thornswood.DeployAgent.Tests;

public sealed partial class AgentTests
{
    // Synthetic values. No defaults are inferred for a Release without this record.
    const string DevRecord = """
        {"schema":1,"thornswoodRequirePass":true,"npcEnabled":false,"thornswoodLoadOrderRefuse":true,
         "equipmentSlotCheckEnabled":false,"equipmentSpellCheckEnabled":true,"equipmentInventoryCheckEnabled":false,
         "npcAllowCrimeFaction":true,"npcAllowEssential":false,
         "thornswoodVoicePort":7901,"thornswoodMostOnline":20,"maxPlayers":24}
        """;

    static void SettingsRelease(FakeGitHub gh, string? record, string body = "// new gamemode\n")
    {
        var part = new Dictionary<string, byte[]> { ["gamemode.js"] = B(body), ["thornswood-build.json"] = B("{\"commit\":\"new\"}") };
        if (record != null) part[DevSettings.Name] = B(record);
        gh.AddRelease("build-1", ReleaseFiles("build-1", Commit, "", new() { ["gamemode"] = part, ["bot"] = BotPart }));
    }

    static void MatchRecord(FakeServer s)
    {
        var settings = JsonNode.Parse(s.Read(ServerOrder.Settings))!.AsObject();
        DevSettings.CopyFields(JsonNode.Parse(DevRecord)!.AsObject(), settings);
        // Keep a visibly different representation to catch unnecessary rewrites.
        File.WriteAllText(Path.Combine(s.Root, ServerOrder.Settings), settings.ToJsonString() + "\r\n");
    }

    [Theory]
    [InlineData("main", "malformed")]
    [InlineData("dev", null)]
    [InlineData("dev", DevRecord)]
    public async Task MainLegacyDevAndAnUnchangedRecordOnlyReload(string env, string? record)
    {
        Agent a;
        FakeGitHub gh;
        FakeServer s;
        if (env == "main") (a, gh, s, _) = MakeMain();
        else (a, gh, s, _, _) = Make();
        if (record == DevRecord) MatchRecord(s);
        var original = s.Read(ServerOrder.Settings);
        SettingsRelease(gh, record);
        var result = await a.ApplyRelease(env, "build-1", Commit, "settings", said.Add, (_, _) => { }, default);
        Assert.Equal("success", result.State);
        Assert.Equal("// new gamemode\n", s.Read("gamemode.js"));
        Assert.Equal(original, s.Read(ServerOrder.Settings));
        Assert.Equal(0, ((FakeControl)made!.Control).Starts);
    }

    [Theory]
    [InlineData("\"schema\":1", "\"schema\":2")]
    [InlineData("\"schema\":1", "\"schema\":\"1\"")]
    [InlineData("\"npcEnabled\":false,", "")]
    [InlineData("\"npcEnabled\":false", "\"NpcEnabled\":false")]
    [InlineData("\"npcEnabled\":false", "\"npcEnabled\":\"false\"")]
    [InlineData("\"npcEnabled\":false", "\"npcEnabled\":null")]
    [InlineData("\"npcEnabled\":false", "\"npcEnabled\":false,\"npcEnabled\":false")]
    [InlineData("7901", "0")]
    [InlineData("7901", "7778")]
    [InlineData("7901", "65536")]
    [InlineData("7901", "12.5")]
    [InlineData("7901", "\"7901\"")]
    [InlineData(":20,", ":0,")]
    [InlineData(":20,", ":25,")]
    [InlineData(":24}", ":1001}")]
    [InlineData("}", ",\"SECRET-KEY\":\"SECRET-PASSWORD\"}")]
    [InlineData("}", ",\"SECRET-KEY\":SECRET-PASSWORD}")]
    public async Task InvalidDevRecordFailsBeforeRestartWithoutQuotingIt(string replace, string with)
    {
        var (a, gh, s, server, _) = Make();
        var original = s.Read(ServerOrder.Settings);
        SettingsRelease(gh, DevRecord.Replace(replace, with));
        var result = await a.ApplyRelease("dev", "build-1", Commit, "settings", said.Add, (_, _) => { }, default);
        Assert.Equal("failure", result.State);
        Assert.Contains(DevSettings.Name, result.Summary);
        Assert.DoesNotContain("SECRET", result.Summary + string.Join("\n", said));
        Assert.Equal(original, s.Read(ServerOrder.Settings));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.Equal(0, ((FakeControl)server.Control).Stops);
    }

    [Theory]
    [InlineData(7901, 7901, false)]
    [InlineData(7778, 7789, false)]
    [InlineData(7778, 7901, true)]
    public async Task CheckTheVoiceServicesEvenWhenNoRestartIsNeeded(int mainPort, int devPort, bool valid)
    {
        var (a, gh, s, server, cfg) = Make();
        cfg.Environments["main"] = Config.DefaultMain();
        var main = cfg.Environments["main"].Voice = Config.DefaultMainVoice();
        var dev = cfg.Environments["dev"].Voice = Config.DefaultDevVoice();
        main.Health = $"http://127.0.0.1:{mainPort}/health";
        dev.Health = $"http://localhost:{devPort}/health";
        MatchRecord(s);
        var before = s.Read(ServerOrder.Settings);
        SettingsRelease(gh, DevRecord);
        var result = await a.ApplyRelease("dev", "build-1", Commit, "settings", said.Add, (_, _) => { }, default);
        Assert.Equal(valid ? "success" : "failure", result.State);
        Assert.Equal(valid ? "// new gamemode\n" : "// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.Equal(before, s.Read(ServerOrder.Settings));
        Assert.Equal(0, ((FakeControl)server.Control).Stops);
    }

    [Theory]
    [InlineData("main")]
    [InlineData(null)]
    public async Task AnOtherwiseCurrentDevRecordRepairsTheLoginPassAudience(string? old)
    {
        var (a, gh, s, server, _) = Make();
        // Repairing only the audience still needs a real swap. Give the
        // running fixture the build record required for a safe put-back.
        var (files, build) = Build(ForkA);
        Install(s, files, build);
        MatchRecord(s);
        var settings = JsonNode.Parse(s.Read(ServerOrder.Settings))!.AsObject();
        if (old == null) settings.Remove("thornswoodServer");
        else settings["thornswoodServer"] = old;
        File.WriteAllText(Path.Combine(s.Root, ServerOrder.Settings), settings.ToJsonString());
        SettingsRelease(gh, DevRecord);
        var result = await a.ApplyRelease("dev", "build-1", Commit, "settings", said.Add, (_, _) => { }, default);
        Assert.True(result.State == "success", result.Summary);
        Assert.Equal("dev", JsonNode.Parse(s.Read(ServerOrder.Settings))!["thornswoodServer"]!.GetValue<string>());
        Assert.Equal(1, ((FakeControl)server.Control).Starts);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task DevSettingsUseTheTrialAndOneSwapIncludingAnyScriptChanges(bool repairScripts)
    {
        var (a, gh, s, bp) = MakeWithPass(copy => WriteResult(copy, true));
        var (files, build) = Build(ForkA);
        Install(s, files, build);
        var original = JsonNode.Parse(s.Read(ServerOrder.Settings))!.AsObject();
        original["npcSettings"] = new JsonObject { ["default"] = new JsonObject { ["spawnInExterior"] = false } };
        if (repairScripts) original["thornswoodServer"] = "main";
        else original.Remove("thornswoodServer");
        var expected = original.DeepClone().AsObject();
        expected["thornswoodServer"] = "dev";
        if (repairScripts) original.Remove(ServerScripts.Setting);
        var before = original.ToJsonString();
        File.WriteAllText(Path.Combine(s.Root, ServerOrder.Settings), before);
        SettingsRelease(gh, DevRecord);
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");

        var trial = JsonNode.Parse(File.ReadAllText(Path.Combine(bp.ServerDir, ServerOrder.Settings)))!;
        foreach (var (key, value) in JsonNode.Parse(DevRecord)!.AsObject())
        {
            if (key == "schema") continue;
            expected[key] = value!.DeepClone();
            if (key is not ("thornswoodRequirePass" or "thornswoodVoicePort"))
                Assert.True(JsonNode.DeepEquals(value, trial[key]), key);
        }
        Assert.Equal("dev", trial["thornswoodServer"]!.GetValue<string>());
        Assert.False(trial["thornswoodRequirePass"]!.GetValue<bool>());
        Assert.NotEqual(7901, trial["thornswoodVoicePort"]!.GetValue<int>());
        Assert.NotEqual(7901, trial["port"]!.GetValue<int>());
        Assert.Equal(ServerScripts.Dir, trial[ServerScripts.Setting]![0]!.GetValue<string>());
        Assert.True(JsonNode.DeepEquals(expected, JsonNode.Parse(s.Read(ServerOrder.Settings))));
        Assert.Equal(1, ((FakeControl)made!.Control).Starts);
        var prev = Assert.Single(Directory.GetDirectories(s.Root, ".prev-*"));
        Assert.Equal(before, File.ReadAllText(Path.Combine(prev, ServerOrder.Settings)));
        Assert.DoesNotContain("SECRET", s.Read(Path.Combine("data", $"deploy-{id}.log")));
        Assert.False(File.Exists(Path.Combine(s.Root, DevSettings.Name)));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task SettingsEditedDuringTheTrialRefuseBothTheRestartAndTheReload(bool alreadyMatched)
    {
        string path = "";
        var (a, gh, s, _) = MakeWithPass(bp =>
        {
            var edited = JsonNode.Parse(File.ReadAllText(path))!;
            edited["password"] = "SECRET-CHANGED";
            File.WriteAllText(path, edited.ToJsonString());
            return WriteResult(bp, true);
        });
        var (files, build) = Build(ForkA);
        Install(s, files, build);
        if (alreadyMatched) MatchRecord(s);
        path = Path.Combine(s.Root, ServerOrder.Settings);
        SettingsRelease(gh, DevRecord);
        var result = await a.ApplyRelease("dev", "build-1", Commit, "settings", said.Add, (_, _) => { }, default, botPass: true);
        Assert.Equal("failure", result.State);
        Assert.Equal(DevSettings.Changed, result.Summary);
        Assert.Contains("SECRET-CHANGED", File.ReadAllText(path));
        Assert.DoesNotContain("SECRET-CHANGED", string.Join("\n", said));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.Equal(0, ((FakeControl)made!.Control).Stops);
        Assert.Empty(Directory.GetDirectories(s.Root, ".agent-stage-*"));
    }

    [Fact]
    public void ARecordBelongsToTheSignedGamemodePartAlone()
    {
        var dir = Temp();
        var path = Path.Combine(dir, DevSettings.Name);
        File.WriteAllText(path, DevRecord);
        var manifest = new Manifest();
        manifest.Parts["gamemode"] = [new() { Name = "gamemode.js" }];
        manifest.Parts["bot"] = [new() { Name = DevSettings.Name }];
        var release = new Fetched(manifest, dir, new() { [DevSettings.Name] = path });
        Assert.Null(DevSettings.Read(release, dir, new Config()));
        manifest.Parts["gamemode"].Add(new() { Name = DevSettings.Name });
        manifest.Parts["bot"][0].Name = "DEV-SETTINGS.JSON";
        Assert.Throws<InvalidDataException>(() => DevSettings.Read(release, dir, new Config()));

        manifest.Parts.Remove("bot");
        manifest.Parts["gamemode"][1].Name = "DEV-SETTINGS.JSON";
        Assert.Throws<InvalidDataException>(() => DevSettings.Read(release, dir, new Config()));
        manifest.Parts["gamemode"][1].Name = DevSettings.Name;
        manifest.Hotfix = new HotfixOn { Of = "build-1" };
        Assert.Throws<InvalidDataException>(() => DevSettings.Read(release, dir, new Config()));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task TheServerRechecksTheSnapshotOnceItHasTheTurn(bool restart)
    {
        var (_, _, s, server, _) = Make();
        var (files, build) = Build(ForkA);
        Install(s, files, build);
        var inputs = Temp();
        var gamemode = Server.ReloadFiles.ToDictionary(name => name, name => Path.Combine(inputs, name));
        foreach (var (name, path) in gamemode) File.WriteAllText(path, name == "gamemode.js" ? "// new\n" : "{}");
        var settings = Path.Combine(s.Root, ServerOrder.Settings);
        var sha = ReleaseFetch.FileSha256(settings);
        var staged = Path.Combine(inputs, ServerOrder.Settings);
        File.Copy(settings, staged);
        File.AppendAllText(settings, "\n");
        var result = restart
            ? await server.ApplyServerBuild(null, build, gamemode, "build-1", "settings", said.Add, (_, _) => { }, default,
                plugins: new Dictionary<string, string> { [ServerOrder.Settings] = staged }, settingsSha: sha)
            : await server.ApplyGamemode(gamemode, "build-1", "settings", said.Add, (_, _) => { }, default, settingsSha: sha);
        Assert.Equal("failure", result.State);
        Assert.Equal(DevSettings.Changed, result.Summary);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.Equal(0, ((FakeControl)server.Control).Stops);
        Assert.Empty(Directory.GetDirectories(s.Root, ".agent-stage-*"));
    }

    [Fact]
    public async Task SettingsEditedDuringTheCountdownCancelBothNoticesBeforeTheStop()
    {
        var (a, gh, s, server, cfg) = Make();
        var (files, build) = Build(ForkA);
        Install(s, files, build);
        SettingsRelease(gh, DevRecord);
        var request = Path.Combine(server.DataDir(), "restart.json");
        var edit = JsonNode.Parse(s.Read(ServerOrder.Settings))!;
        edit["dataDir"] = "other-data";
        edit["password"] = "SECRET-CHANGED";
        var edited = edit.ToJsonString();
        string? id = null;
        server.Wait = (_, _) =>
        {
            var notice = Notice(cfg, "dev");
            Assert.Equal(RestartNotice.Coming, (string?)notice["state"]);
            id = (string?)notice["id"];
            Assert.Equal("notice", (string?)JsonNode.Parse(File.ReadAllText(request))!["mode"]);
            File.WriteAllText(Path.Combine(s.Root, ServerOrder.Settings), edited);
            return Task.CompletedTask;
        };

        var result = await a.ApplyRelease("dev", "build-1", Commit, "settings", said.Add, (_, _) => { }, default);
        Assert.Equal("failure", result.State);
        Assert.Equal(DevSettings.Changed, result.Summary);
        Assert.NotNull(id);
        var final = Notice(cfg, "dev");
        Assert.Equal(id, (string?)final["id"]);
        Assert.Equal(RestartNotice.Off, (string?)final["state"]);
        Assert.True(JsonNode.Parse(File.ReadAllText(request))!["cancel"]!.GetValue<bool>());
        Assert.False(File.Exists(Path.Combine(s.Root, "other-data", "restart.json")));
        Assert.Equal(edited, s.Read(ServerOrder.Settings));
        Assert.DoesNotContain("SECRET-CHANGED", string.Join("\n", said));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        var control = (FakeControl)server.Control;
        Assert.Empty(control.SavedStops);
        Assert.Equal((0, 0), (control.Stops, control.Starts));
        Assert.True(s.Running);
        Assert.Null(SwapNote.Read(s.Root));
        Assert.Empty(Directory.GetDirectories(s.Root, ".agent-stage-*"));
    }

    [Fact]
    public async Task AFailedRestartRestoresDevSettingsAlongWithTheGamemode()
    {
        var (a, gh, s, server, _) = Make();
        var (files, build) = Build(ForkA);
        Install(s, files, build);
        var original = s.Read(ServerOrder.Settings);
        var starts = new List<string>();
        ((FakeControl)server.Control).OnStart = () => starts.Add(s.Read(ServerOrder.Settings));
        SettingsRelease(gh, DevRecord, "BROKEN gamemode\n");
        var result = await a.ApplyRelease("dev", "build-1", Commit, "settings", said.Add, (_, _) => { }, default);
        Assert.Equal("failure", result.State);
        Assert.Equal(2, starts.Count);
        Assert.Equal(24, JsonNode.Parse(starts[0])!["maxPlayers"]!.GetValue<int>());
        Assert.Equal(original, starts[1]);
        Assert.Equal(original, s.Read(ServerOrder.Settings));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.True(s.Running);
    }
}
