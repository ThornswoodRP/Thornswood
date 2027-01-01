using System.Text.Json.Nodes;
using Thornswood.DeployAgent;
using Xunit;

namespace Thornswood.DeployAgent.Tests;

// ---- a server runs the load order its Release was built for (#6209) ---------
//
// 15 Nov 2026: build-1.3.72's catalogue, the first the box built, names
// collection revision 8's 107 plugins (Improved Eyes Skyrim.esp among them),
// and dev ran revision 7's 106, so the gamemode started no NPC runtime and
// the bot pass refused the Deployment at merchants.

public sealed partial class AgentTests
{
    const string Eyes = "Improved Eyes Skyrim.esp";
    static readonly byte[] EyesEsp = B("plugin eyes");

    static string Catalogue(params string[] plugins) =>
        new JsonObject { ["version"] = 1, ["plugins"] = new JsonArray(plugins.Select(p => (JsonNode)JsonValue.Create(p)!).ToArray()), ["keep"] = new JsonObject() }.ToJsonString();

    static byte[] CollectionRecord(params (string name, byte[] bytes)[] rows) => B(new JsonObject
    {
        ["version"] = 1, ["collection"] = "7essxf", ["revision"] = 8,
        ["plugins"] = new JsonArray(rows.Select(r => (JsonNode)new JsonObject { ["name"] = r.name, ["size"] = r.bytes.Length, ["sha256"] = Sha(r.bytes) }).ToArray()),
    }.ToJsonString());

    /// <summary>MakeWithPass's dev, on a server build of its own, with the
    /// box's store of revision 8 holding Improved Eyes and the record of the
    /// Release's commit naming it; the pass, when it runs, passes and keeps
    /// the copy's settings.</summary>
    (Agent a, FakeGitHub gh, FakeServer s, BotPass bp, string store, Func<JsonObject?> seen) MakeOrder()
    {
        JsonObject? copy = null;
        var (a, gh, s, bp, cfg) = MakeWithPassAndConfig(bp =>
        {
            copy = JsonNode.Parse(File.ReadAllText(Path.Combine(bp.ServerDir, "server-settings.json")))!.AsObject();
            return WriteResult(bp, true);
        });
        var (files, rec) = Build(ForkA);
        Install(s, files, rec);
        var store = Temp();
        Directory.CreateDirectory(Path.Combine(store, "7essxf-8"));
        File.WriteAllBytes(Path.Combine(store, "7essxf-8", Eyes), EyesEsp);
        cfg.CollectionStore = store;
        GivePart(cfg);
        gh.Contents[ServerOrder.Record + "@" + Commit] = CollectionRecord(("Skyrim.esm", B("plugin Skyrim.esm")), ("Thornswood.esp", B("plugin Thornswood.esp")), (Eyes, EyesEsp));
        return (a, gh, s, bp, store, () => copy);
    }

    static List<string> OrderOf(FakeServer s) =>
        ServerOrder.Entries(JsonNode.Parse(s.Read("server-settings.json"))!);

    [Fact]
    public async Task ANewOrderGoesInWithTheReleaseAndTheBotPassRunsOnIt()
    {
        var (a, gh, s, bp, _, seen) = MakeOrder();
        BotRelease(gh, "build-1", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", "Thornswood.esp", Eyes) });
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        var log = s.Read(Path.Join("data", $"deploy-{id}.log"));
        Assert.Contains("this Release's gamemode runs on 3 plugins, and dev loads 2", log);
        Assert.Contains($"{Eyes} from the box's store of 7essxf revision 8", log);
        Assert.Contains("on its load order of 3 plugins", log);

        // The bot pass ran on the new order, with the plugin from the store.
        var copy = seen()!;
        Assert.Equal(new[] { "Skyrim.esm", "Thornswood.esp", Eyes }, copy["loadOrder"]!.AsArray().Select(x => Path.GetFileName(x!.GetValue<string>())));
        Assert.Equal(EyesEsp, File.ReadAllBytes(Path.Combine(bp.PluginDir, Eyes)));

        // Dev: the order the gamemode runs on, the plugin in its plugins
        // folder, its other settings as they were, one restart.
        var order = OrderOf(s);
        Assert.Equal(new[] { "Skyrim.esm", "Thornswood.esp" }, order.Take(2));
        Assert.Equal(Path.Combine(s.Root, "plugins").Replace('\\', '/') + "/" + Eyes, order[2]);
        Assert.Equal(EyesEsp, File.ReadAllBytes(Path.Combine(s.Root, "plugins", Eyes)));
        Assert.Contains("dev-secret-pw", s.Read("server-settings.json"));
        Assert.Equal("// new gamemode\n", s.Read("gamemode.js"));
        Assert.True(s.Running);
        var prev = Assert.Single(Directory.GetDirectories(s.Root, ".prev-*"));
        Assert.Equal(2, ServerOrder.Entries(JsonNode.Parse(File.ReadAllText(Path.Combine(prev, "server-settings.json")))!).Count);
    }

    // The Last plugin's recipe reads a plugin the same Release's order adds
    // (#10056): 22 Dec 2026, build-1.3.272 was the first with Fish.esm in its
    // order, and dev refused it, "Fish.esm is not on this machine".
    [Fact]
    public async Task TheLastPluginIsMadeFromAPluginTheSameReleaseAdds()
    {
        var (a, gh, s, bp, store, _) = MakeOrder();
        var eyes = OneRecord("CELL", "eyes cell");
        File.WriteAllBytes(Path.Combine(store, "7essxf-8", Eyes), eyes);
        gh.Contents[ServerOrder.Record + "@" + Commit] = CollectionRecord(("Skyrim.esm", B("plugin Skyrim.esm")), ("Thornswood.esp", B("plugin Thornswood.esp")), (Eyes, eyes));
        PutPlugin(s, ServerPlugins.Content, OldContent);
        PutPlugin(s, ServerPlugins.Last, B("the last release's"));
        var want = new[] { "Skyrim.esm", "Thornswood.esp", Eyes, ServerPlugins.Content, ServerPlugins.Last };
        var (recipe, made) = Recipe((ServerPlugins.Content, NewContent), (Eyes, eyes));
        BotRelease(gh, "build-7", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue(want) }, game: GamePart(NewContent, recipe));
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-7\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.Equal(made, File.ReadAllBytes(Path.Combine(bp.PluginDir, ServerPlugins.Last)));
        Assert.Equal(made, PluginOf(s, ServerPlugins.Last));
        Assert.Equal(NewContent, PluginOf(s, ServerPlugins.Content));
        Assert.Equal(eyes, PluginOf(s, Eyes));
        Assert.Equal(want, OrderOf(s).Select(ServerOrder.NameOf));
    }

    [Fact]
    public async Task AnOrderTheServerRunsAlreadyIsNotTouched()
    {
        var (a, gh, s, _, _, seen) = MakeOrder();
        var before = s.Read("server-settings.json");
        BotRelease(gh, "build-2", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", "Thornswood.esp") });
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-2\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.Contains("dev loads the 2 plugins this Release's gamemode runs on", s.Read(Path.Join("data", $"deploy-{id}.log")));
        Assert.Equal(before, s.Read("server-settings.json"));
        Assert.Equal(2, seen()!["loadOrder"]!.AsArray().Count);
    }

    /// <summary>MakeOrder's dev, loading Improved Eyes already at the bytes of
    /// the revision before, which the Release's record no longer names.</summary>
    (Agent a, FakeGitHub gh, FakeServer s, BotPass bp, string store, Func<JsonObject?> seen) MakeStale()
    {
        var made = MakeOrder();
        PutPlugin(made.s, Eyes, OldEyes);
        var at = Path.Combine(made.s.Root, "server-settings.json");
        var settings = JsonNode.Parse(File.ReadAllText(at))!.AsObject();
        settings["loadOrder"]!.AsArray().Add((JsonNode)JsonValue.Create(Path.Combine(made.s.Root, "plugins").Replace('\\', '/') + "/" + Eyes)!);
        File.WriteAllText(at, settings.ToJsonString());
        return made;
    }

    static readonly byte[] OldEyes = B("plugin eyes of the revision before");

    // #10491: an approved Main promotion has no Dev bot pass. The name,
    // position and size of the plugin all stay the same across revisions.
    static readonly byte[] PreviousEyes = B("plugin EYES");

    (Agent a, FakeGitHub gh, FakeServer s, long id) MainWithChangedPlugin(string body, bool inStore = true)
    {
        var (a, gh, s, cfg) = MakeMain();
        var (files, rec) = Build(ForkA);
        Install(s, files, rec);
        PutPlugin(s, Eyes, PreviousEyes);
        var settings = JsonNode.Parse(s.Read(ServerOrder.Settings))!.AsObject();
        settings["loadOrder"] = new JsonArray("Skyrim.esm", Path.Combine(s.Root, ServerPlugins.Dir, Eyes).Replace('\\', '/'));
        File.WriteAllText(Path.Combine(s.Root, ServerOrder.Settings), settings.ToJsonString());
        GiveScripts(s, cfg.Environments["main"], cfg);
        if (inStore) File.WriteAllBytes(Path.Combine(cfg.CollectionStore, "7essxf-8", Eyes), EyesEsp);
        gh.Contents[ServerOrder.Record + "@" + Commit] = CollectionRecord(("Skyrim.esm", B("plugin Skyrim.esm")), (Eyes, EyesEsp));
        gh.Contents[ServerOrder.SkyrimFiles + "@" + Commit] = GameList("Skyrim.esm");
        BotRelease(gh, "build-91", body, tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", Eyes) });
        return (a, gh, s, Promoted(gh, "build-91", 91));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task MainPromotionReplacesAChangedOrMissingPluginWithoutChangingTheOrder(bool missing)
    {
        var (a, gh, s, id) = MainWithChangedPlugin("// new gamemode\n");
        if (missing) File.Delete(Path.Combine(s.Root, ServerPlugins.Dir, Eyes));
        var order = OrderOf(s);
        await a.Pass("main", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.Equal(EyesEsp, PluginOf(s, Eyes));
        Assert.Equal(order, OrderOf(s));
        var prev = Assert.Single(Directory.GetDirectories(s.Root, ".prev-*"));
        var old = Path.Combine(prev, ServerPlugins.Dir, Eyes);
        if (missing) Assert.False(File.Exists(old));
        else Assert.Equal(PreviousEyes, File.ReadAllBytes(old));
        Assert.True(s.Running);
    }

    [Fact]
    public async Task MainPromotionRestoresThePreviousPluginWhenTheReleaseDoesNotLoad()
    {
        var (a, gh, s, id) = MainWithChangedPlugin("BROKEN gamemode\n");
        var before = s.Read(ServerOrder.Settings);
        await a.Pass("main", default);
        HasStates(gh, s, id, "in_progress,failure");
        var log = s.Read(Path.Combine("data", $"deploy-{id}.log"));
        Assert.Contains($"{Eyes} changed, 2 plugins", log);
        Assert.Contains("the previous server build is back and answering", log);
        Assert.Equal(PreviousEyes, PluginOf(s, Eyes));
        Assert.Equal(before, s.Read(ServerOrder.Settings));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.True(s.Running);
    }

    [Fact]
    public async Task MainPromotionStopsBeforeTheSwapIfTheChangedPluginIsMissing()
    {
        var (a, gh, s, id) = MainWithChangedPlugin("// new gamemode\n", inStore: false);
        var gate = WithStoreBuilder(a, gh);
        await a.Pass("main", default);
        Assert.Empty(gate.Asked);
        HasStates(gh, s, id, "in_progress,failure");
        Assert.Contains($"changes {Eyes}, which is not on the server or in the box's store", s.Read(Path.Combine("data", $"deploy-{id}.log")));
        Assert.Equal(PreviousEyes, PluginOf(s, Eyes));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.Empty(Directory.GetDirectories(s.Root, ".prev-*"));
        Assert.True(s.Running);
    }

    // #9605: a retained entry needs its file even when the order also changes.
    [Theory]
    [InlineData(false, false)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task AChangedOrMissingPluginGoesInWithTheRelease(bool missing, bool reorder)
    {
        var (a, gh, s, bp, _, seen) = MakeStale();
        if (missing) File.Delete(Path.Combine(s.Root, ServerPlugins.Dir, Eyes));
        var order = OrderOf(s);
        if (reorder) order.Reverse(1, 2);
        BotRelease(gh, "build-20", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue(order.Select(ServerOrder.NameOf).ToArray()) });
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-20\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.NotNull(seen());
        Assert.Equal(EyesEsp, File.ReadAllBytes(Path.Combine(bp.PluginDir, Eyes)));
        Assert.Equal(EyesEsp, PluginOf(s, Eyes));
        Assert.Equal(order, OrderOf(s));
        Assert.True(s.Running);
        var prev = Assert.Single(Directory.GetDirectories(s.Root, ".prev-*"));
        var old = Path.Combine(prev, ServerPlugins.Dir, Eyes);
        if (missing) Assert.False(File.Exists(old));
        else Assert.Equal(OldEyes, File.ReadAllBytes(old));
        Assert.Contains($"{Eyes} changed, 3 plugins, collection 7essxf revision 8", s.Read(Path.Combine("data", $"deploy-{id}.log")));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task AFailedReleaseRestoresTheOldPluginOrItsAbsence(bool missing)
    {
        var (a, gh, s, _, _, _) = MakeStale();
        var live = Path.Combine(s.Root, ServerPlugins.Dir, Eyes);
        if (missing) File.Delete(live);
        PutPlugin(s, ServerPlugins.Content, OldContent);
        var before = s.Read("server-settings.json");
        BotRelease(gh, "build-21", "BROKEN gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", "Thornswood.esp", Eyes) });
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-21\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,failure");
        var log = s.Read(Path.Combine("data", $"deploy-{id}.log"));
        Assert.Contains("swapped in", log);
        Assert.Contains("the previous server build is back and answering", log);
        if (missing) Assert.False(File.Exists(live));
        else Assert.Equal(OldEyes, PluginOf(s, Eyes));
        Assert.Equal(OldContent, PluginOf(s, ServerPlugins.Content));
        Assert.Equal(before, s.Read("server-settings.json"));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.True(s.Running);
    }

    // A store that lost the plugin is not a plugin of the game's own: Dev
    // would keep the old one and the Deployment say success.
    [Theory]
    [InlineData("other bytes in the store", false)]
    [InlineData("not in the store", false)]
    [InlineData("no store", false)]
    [InlineData("not in the store, and the commit lists the game's files", false)]
    [InlineData("other bytes in the store", true)]
    [InlineData("not in the store", true)]
    public async Task AChangedOrMissingPluginTheStoreCannotGiveStopsTheDeployment(string how, bool missing)
    {
        var (a, gh, s, _, store, seen) = MakeStale();
        var live = Path.Combine(s.Root, ServerPlugins.Dir, Eyes);
        if (missing) File.Delete(live);
        var before = s.Read("server-settings.json");
        var at = Path.Combine(store, "7essxf-8", Eyes);
        if (how == "other bytes in the store") File.WriteAllBytes(at, PreviousEyes);
        else if (how == "no store") Directory.Delete(Path.Combine(store, "7essxf-8"), true);
        else File.Delete(at);
        if (how.EndsWith("game's files", StringComparison.Ordinal)) gh.Contents[ServerOrder.SkyrimFiles + "@" + Commit] = GameList("Skyrim.esm");
        BotRelease(gh, "build-22", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", "Thornswood.esp", Eyes) });
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-22\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,failure");
        Assert.Contains($"changes {Eyes}, which is not on the server or in the box's store", s.Read(Path.Combine("data", $"deploy-{id}.log")));
        Assert.Null(seen());
        if (missing) Assert.False(File.Exists(live));
        else Assert.Equal(OldEyes, PluginOf(s, Eyes));
        Assert.Equal(before, s.Read("server-settings.json"));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.True(s.Running);
        Assert.Empty(Directory.GetDirectories(s.Root, ".prev-*"));
    }

    // The way back to an older Release whose revision's store is gone.
    [Fact]
    public async Task ADeployByTagWhoseStoreIsGoneStopsBeforeAnythingIsTouched()
    {
        var (a, gh, s, _, store, _) = MakeStale();
        var gate = WithStoreBuilder(a, gh);
        var before = s.Read("server-settings.json");
        Directory.Delete(Path.Combine(store, "7essxf-8"), true);
        BotRelease(gh, "build-24", "// older gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", "Thornswood.esp", Eyes) });
        var outc = await a.DeployTag("dev", "build-24", default);
        Assert.Empty(gate.Asked);
        Assert.Equal("failure", outc.State);
        Assert.Contains($"changes {Eyes}, which is not on the server or in the box's store", outc.Summary);
        Assert.Equal(OldEyes, PluginOf(s, Eyes));
        Assert.Equal(before, s.Read("server-settings.json"));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.True(s.Running);
    }

    void TryDrafts(Agent a, FakeGitHub gh)
    {
        var http = new HttpClient(gh);
        owned.Add(http);
        a.DraftGh = new GitHub(FakeGitHub.Api, "O/R", new StaticToken(FakeGitHub.Writer), http);
    }

    // A draft's trial (#10109) is on what its Deployment to Dev will run, the
    // changed plugin with it, so that Deployment plays no second pass.
    [Fact]
    public async Task ADraftIsTriedWithTheChangedPluginAndItsDeploymentPutsThatIn()
    {
        var (a, gh, s, bp, _, seen) = MakeStale();
        TryDrafts(a, gh);
        var before = s.Read("server-settings.json");
        var id = Trial(gh, "build-25", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", "Thornswood.esp", Eyes) });
        await a.PassTrial(default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.NotNull(seen());
        Assert.Equal(EyesEsp, File.ReadAllBytes(Path.Combine(bp.PluginDir, Eyes)));
        Assert.Equal(OldEyes, PluginOf(s, Eyes));
        Assert.Equal(before, s.Read("server-settings.json"));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));

        gh.Publish("build-25");
        var dep = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-25\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, dep, "in_progress,success");
        Assert.Contains($"this copy is the one deployment-{id} passed on", s.Read(Path.Combine("data", $"deploy-{dep}.log")));
        Assert.Equal(EyesEsp, PluginOf(s, Eyes));
        Assert.Equal("// new gamemode\n", s.Read("gamemode.js"));
        Assert.True(s.Running);
    }

    [Fact]
    public async Task ADraftWhoseChangedPluginTheStoreLostFailsItsTrial()
    {
        var (a, gh, s, _, store, seen) = MakeStale();
        TryDrafts(a, gh);
        Directory.Delete(Path.Combine(store, "7essxf-8"), true);
        var id = Trial(gh, "build-26", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", "Thornswood.esp", Eyes) });
        await a.PassTrial(default);
        HasStates(gh, s, id, "in_progress,failure");
        Assert.Contains($"changes {Eyes}, which is not on the server or in the box's store", s.Read(Path.Combine("data", $"deploy-{id}.log")));
        Assert.Null(seen());
        Assert.Equal(OldEyes, PluginOf(s, Eyes));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    // A complete content draft on GitHub can outlive the box's store. A
    // service can have the gate put that revision back before the bot pass.
    const string RepairLine = "Build-Content -Server dev -Commit " + Commit;

    FakeGate WithStoreBuilder(Agent a, FakeGitHub gh)
    {
        TryDrafts(a, gh);
        var gate = new FakeGate();
        var env = Config.DefaultContent();
        env.Root = Temp();
        a.Gate = gate;
        a.Content = new ContentBuild(env, a.DraftGh!, gate, Temp());
        return gate;
    }

    static GateRun ReusedStore(string at = Commit) => new(0,
        [$"inputs: 17 files at {at}, against the dev server's plugins; key {KeyA}", $"REUSED {KeyA}", $"FROM {BuiltFrom}"]);

    static string PutStorePart(string root, byte[] pack, int revision = 8)
    {
        var part = ServerScripts.PartIn(root, "7essxf", 8);
        Directory.CreateDirectory(Path.GetDirectoryName(part)!);
        File.WriteAllBytes(part, pack);
        File.WriteAllText(Path.ChangeExtension(part, ".json"), new JsonObject
        {
            ["part"] = "collection", ["file"] = ServerScripts.CollectionPart, ["revision"] = revision,
            ["bytes"] = pack.Length, ["sha256"] = Sha(pack),
        }.ToJsonString());
        File.WriteAllText(Path.Combine(root, "7essxf-8", "store.json"), new JsonObject
        {
            ["version"] = 3, ["collection"] = "7essxf", ["revision"] = 8,
            ["scripts"] = new JsonObject { ["sha256"] = Sha(pack), ["size"] = pack.Length, ["file"] = "scripts\\" + ServerScripts.CollectionPart },
        }.ToJsonString());
        return part;
    }

    [Theory]
    [InlineData("empty")]
    [InlineData("same-size")]
    [InlineData("new")]
    [InlineData("healthy")]
    [InlineData("already-live")]
    [InlineData("after-trial")]
    public async Task ADevDraftOnlyAsksForItsOwnMissingStoreFiles(string how)
    {
        var (a, gh, s, bp, store, seen) = how == "new" ? MakeOrder() : MakeStale();
        var gate = WithStoreBuilder(a, gh);
        var pack = ScriptPack(SmallPart);
        PutStorePart(store, pack);
        var path = Path.Combine(store, "7essxf-8", Eyes);
        if (how == "empty") Directory.Delete(Path.GetDirectoryName(path)!, true);
        if (how == "same-size") File.WriteAllBytes(path, PreviousEyes);
        if (how is "new" or "already-live") File.Delete(path);
        if (how == "already-live") PutPlugin(s, Eyes, EyesEsp);
        var before = s.Read(ServerOrder.Settings);
        gate.Answers[RepairLine] = ReusedStore();
        gate.During = () =>
        {
            if (gate.Asked.Last() != RepairLine) return;
            PutStorePart(store, pack);
            File.WriteAllBytes(path, EyesEsp);
        };
        var id = Trial(gh, "build-27", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", "Thornswood.esp", Eyes) });
        await a.PassTrial(default);
        await a.PassTrial(default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.NotNull(seen());
        Assert.Equal(EyesEsp, File.ReadAllBytes(Path.Combine(bp.PluginDir, Eyes)));
        Assert.Equal(before, s.Read(ServerOrder.Settings));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        if (how == "new") Assert.False(File.Exists(Path.Combine(s.Root, ServerPlugins.Dir, Eyes)));
        else Assert.Equal(how == "already-live" ? EyesEsp : OldEyes, PluginOf(s, Eyes));
        if (how is "healthy" or "already-live" or "after-trial") Assert.Empty(gate.Asked);
        else Assert.Equal(RepairLine, Assert.Single(gate.Asked));

        if (how == "after-trial") File.Delete(path);
        gh.Publish("build-27");
        var dep = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-27\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, dep, "in_progress,success");
        Assert.Equal(EyesEsp, PluginOf(s, Eyes));
        var asks = gate.Asked.Where(x => x.StartsWith("Build-Content", StringComparison.Ordinal));
        if (how is "healthy" or "already-live") Assert.Empty(asks);
        else Assert.Equal(RepairLine, Assert.Single(asks));
    }

    [Theory]
    [InlineData("no-catalogue")]
    [InlineData("script-hash")]
    [InlineData("script-revision")]
    [InlineData("index")]
    public async Task ADevDraftChecksTheScriptPartEvenWithoutAPluginChange(string how)
    {
        var (a, gh, s, _, store, seen) = MakeStale();
        PutPlugin(s, Eyes, EyesEsp);
        var gate = WithStoreBuilder(a, gh);
        var pack = ScriptPack(SmallPart);
        var part = PutStorePart(store, pack, how == "script-revision" ? 7 : 8);
        if (how == "no-catalogue") File.Delete(part);
        if (how == "script-hash") File.WriteAllBytes(part, new byte[pack.Length]);
        if (how == "index") File.WriteAllText(Path.Combine(store, "7essxf-8", "store.json"), "{");
        gate.Answers[RepairLine] = new GateRun(0, [ReusedStore().Lines[0], $"BUILT {KeyA}", $"FROM {Commit}"]);
        gate.During = () => PutStorePart(store, pack);
        var id = Trial(gh, "build-28", "// new gamemode\n", tables: how == "no-catalogue" ? null : new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", "Thornswood.esp", Eyes) });
        await a.PassTrial(default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.NotNull(seen());
        Assert.Equal(RepairLine, Assert.Single(gate.Asked));
    }

    [Theory]
    [InlineData("wrong-checkout")]
    [InlineData("wrong-key")]
    [InlineData("wrong-build")]
    [InlineData("silent")]
    [InlineData("wrong-plugin")]
    [InlineData("wrong-script")]
    [InlineData("no-answer")]
    [InlineData("cut-short")]
    [InlineData("failed")]
    public async Task ADevDraftNeverUsesAnUnconfirmedStoreRepairOrTriesItAgain(string how)
    {
        var (a, gh, s, _, store, seen) = MakeStale();
        var gate = WithStoreBuilder(a, gh);
        var path = Path.Combine(store, "7essxf-8", Eyes);
        File.Delete(path);
        gate.Answers[RepairLine] = how switch
        {
            "wrong-checkout" => ReusedStore(BuiltFrom),
            "wrong-key" => new GateRun(0, [ReusedStore().Lines[0], $"REUSED {KeyB}", $"FROM {BuiltFrom}"]),
            "wrong-build" => new GateRun(0, [ReusedStore().Lines[0], $"BUILT {KeyA}", $"FROM {BuiltFrom}"]),
            "silent" => new GateRun(0, []),
            "no-answer" => new GateRun(0, [], Taken: false),
            "cut-short" => ReusedStore() with { Ended = false },
            "failed" => new GateRun(1, ["STOP. private diagnostic"]),
            _ => ReusedStore(),
        };
        gate.During = () =>
        {
            PutStorePart(store, ScriptPack(SmallPart), how == "wrong-script" ? 7 : 8);
            File.WriteAllBytes(path, how == "wrong-plugin" ? PreviousEyes : EyesEsp);
        };
        var id = Trial(gh, "build-29", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", "Thornswood.esp", Eyes) });
        await a.PassTrial(default);
        await a.PassTrial(default);
        HasStates(gh, s, id, "in_progress,failure");
        Assert.Equal(RepairLine, Assert.Single(gate.Asked));
        Assert.DoesNotContain("private diagnostic", s.Read(Path.Combine("data", $"deploy-{id}.log")));
        Assert.Null(seen());
        Assert.Equal(OldEyes, PluginOf(s, Eyes));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    [Fact]
    public async Task ADevDraftCancelledDuringTheRepairIsAnsweredOnRestartWithoutReplayingTheGate()
    {
        var (a, gh, s, _, store, seen) = MakeStale();
        var gate = WithStoreBuilder(a, gh);
        using var stop = new CancellationTokenSource();
        File.Delete(Path.Combine(store, "7essxf-8", Eyes));
        gate.Answers[RepairLine] = ReusedStore();
        gate.During = stop.Cancel;
        var id = Trial(gh, "build-30", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", "Thornswood.esp", Eyes) });
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => a.PassTrial(stop.Token));
        await a.Start(default);
        await a.PassTrial(default);
        HasStates(gh, s, id, "in_progress,error");
        Assert.Equal(RepairLine, Assert.Single(gate.Asked));
        Assert.Null(seen());
        Assert.Equal(OldEyes, PluginOf(s, Eyes));
    }

    static byte[] GameList(params string[] names)
    {
        var files = new JsonObject();
        foreach (var n in names) files["Data\\" + n] = new JsonObject { ["bytes"] = 1, ["sha1"] = Sha1(B(n)) };
        return B(new JsonObject { ["files"] = files }.ToJsonString());
    }

    // The commit has no creation record here, and its list of the game's own
    // files is read all the same.
    [Fact]
    public async Task AGameMasterAtOtherBytesIsLeftAndNamedInTheLog()
    {
        var (a, gh, s, _, _, _) = MakeOrder();
        var old = B("another build's Skyrim.esm");
        PutPlugin(s, "Skyrim.esm", old);
        gh.Contents[ServerOrder.SkyrimFiles + "@" + Commit] = GameList("Skyrim.esm");
        BotRelease(gh, "build-23", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", "Thornswood.esp") });
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-23\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.Contains("Skyrim.esm on the server is not the record's bytes; it is one of the game's own files", s.Read(Path.Combine("data", $"deploy-{id}.log")));
        Assert.Equal(old, PluginOf(s, "Skyrim.esm"));
        Assert.Equal("// new gamemode\n", s.Read("gamemode.js"));
    }

    [Fact]
    public void APluginAtOtherBytesIsStaleUnlessItIsTheGamesOwn()
    {
        var root = Temp();
        var store = Temp();
        Directory.CreateDirectory(Path.Combine(root, ServerPlugins.Dir));
        Directory.CreateDirectory(Path.Combine(store, "7essxf-8"));
        string[] order = ["Skyrim.esm", "Same.esp", Eyes, "Lost.esp", ServerPlugins.Content];
        foreach (var n in order) File.WriteAllBytes(Path.Combine(root, ServerPlugins.Dir, n), n == "Same.esp" ? B("same") : B("old " + n));
        File.WriteAllBytes(Path.Combine(store, "7essxf-8", "Same.esp"), B("same"));
        File.WriteAllBytes(Path.Combine(store, "7essxf-8", Eyes), EyesEsp);
        var record = ServerOrder.ReadRecord(CollectionRecord(("Skyrim.esm", B("the game's")), ("Same.esp", B("same")), (Eyes, EyesEsp), ("Lost.esp", B("lost"))));
        var game = ServerOrder.ReadGameOwn(GameList("Skyrim.esm"));
        var log = new List<string>();
        List<string> Ask(params string[] loads) => ServerOrder.Stale(root, loads, order, record, store, [ServerPlugins.Content], new Dictionary<string, ServerOrder.Creation>(), game, log.Add);
        // Lost.esp is in no store and is not the game's, so it is not passed over.
        Assert.Equal([Eyes, "Lost.esp"], Ask(order));
        Assert.DoesNotContain(log, l => l.Contains("Lost.esp"));
        Assert.Contains(log, l => l.Contains("Skyrim.esm on the server is not the record's bytes") && l.Contains("left as it is"));
        // One the server does not load yet is added, not changed.
        Assert.Empty(Ask("Skyrim.esm", "Same.esp"));
    }

    [Fact]
    public void AMissingPluginIsRepairedOnlyAtTheManagedEntry()
    {
        var root = Temp();
        var plugins = Path.Combine(root, ServerPlugins.Dir);
        var store = Temp();
        var elsewhere = Path.Combine(root, "data");
        Directory.CreateDirectory(elsewhere);
        File.WriteAllBytes(Path.Combine(elsewhere, Eyes), EyesEsp);
        string[] want = ["Skyrim.esm", Eyes, ServerPlugins.Content, ServerPlugins.Last];
        var record = ServerOrder.ReadRecord(CollectionRecord(("Skyrim.esm", B("game")), (Eyes, EyesEsp), (ServerPlugins.Content, OldContent), (ServerPlugins.Last, B("last"))));
        var entries = want.Select(n => Path.Combine(plugins, n)).ToArray();
        // A file in the collection store cannot stand in for a missing game master.
        Directory.CreateDirectory(Path.Combine(store, "7essxf-8"));
        File.WriteAllBytes(Path.Combine(store, "7essxf-8", "Skyrim.esm"), B("game"));
        List<string> Ask() => ServerOrder.Stale(root, entries, want, record, store,
            [ServerPlugins.Content, ServerPlugins.Last], new Dictionary<string, ServerOrder.Creation>(), ServerOrder.ReadGameOwn(GameList("Skyrim.esm")), _ => { });
        // The same name under data is no replacement for a missing managed file.
        Assert.Equal([Eyes], Ask());
        entries[1] = Eyes;
        Assert.Empty(Ask());
        entries[1] = Path.Combine(elsewhere, Eyes);
        Assert.Empty(Ask());
    }

    [Theory]
    [InlineData("drop")]
    [InlineData("not in the store")]
    [InlineData("other bytes in the store")]
    [InlineData("not in the record")]
    public async Task AnOrderThatCannotBeTheServersLeavesItAsItWas(string how)
    {
        var (a, gh, s, bp, store, seen) = MakeOrder();
        var before = s.Read("server-settings.json");
        if (how == "not in the store") File.Delete(Path.Combine(store, "7essxf-8", Eyes));
        if (how == "other bytes in the store") File.WriteAllBytes(Path.Combine(store, "7essxf-8", Eyes), B("plugin other eyes"));
        if (how == "not in the record") gh.Contents[ServerOrder.Record + "@" + Commit] = CollectionRecord(("Skyrim.esm", B("plugin Skyrim.esm")));
        var want = how == "drop" ? Catalogue("Skyrim.esm", Eyes) : Catalogue("Skyrim.esm", "Thornswood.esp", Eyes);
        BotRelease(gh, "build-3", "// new gamemode\n", tables: new() { [ServerOrder.Table] = want });
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-3\"}");
        await a.Pass("dev", default);
        var last = gh.Last(id)!;
        Assert.Equal("failure", (string)last["state"]!);
        Assert.StartsWith("not applied: the load order: ", (string)last["description"]!);
        var log = s.Read(Path.Join("data", $"deploy-{id}.log"));
        Assert.Contains(how switch
        {
            "drop" => "leaves out Thornswood.esp, which the server loads",
            "not in the record" => $"names {Eyes}, which the collection record of its commit",
            _ => $"adds {Eyes}, which is not on the server or in the box's store of 7essxf revision 8",
        }, log);
        Assert.Null(seen());
        Assert.Equal(before, s.Read("server-settings.json"));
        Assert.False(File.Exists(Path.Combine(s.Root, "plugins", Eyes)));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    static byte[] DroppedRecord(int revision, string name, string why) => B(new JsonObject
    {
        ["version"] = 1, ["collection"] = "7essxf", ["revision"] = revision,
        ["dropped"] = new JsonArray(new JsonObject { ["name"] = name, ["mod"] = 1, ["why"] = why }),
    }.ToJsonString());

    // A revision that takes a plugin out (#4069): the Release commit's
    // records/collection-dropped.json names it for that commit's revision,
    // so the order may leave it out, and no other (27 Nov 2026: revision 13
    // took McmRecorder.esp out, and every drop had been refused).
    [Fact]
    public async Task APluginTheRevisionTakesOutLeavesTheOrder()
    {
        var (a, gh, s, _, _, seen) = MakeOrder();
        gh.Contents[ServerOrder.DroppedRecord + "@" + Commit] = DroppedRecord(8, "Thornswood.esp", "its forms are its menu");
        BotRelease(gh, "build-5", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", Eyes) });
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-5\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        var log = s.Read(Path.Join("data", $"deploy-{id}.log"));
        Assert.Contains("Thornswood.esp leaves the server's order: records/collection-dropped.json takes it out with 7essxf revision 8", log);
        Assert.Equal(new[] { "Skyrim.esm", Eyes }, OrderOf(s).Select(ServerOrder.NameOf));
        Assert.Equal(new[] { "Skyrim.esm", Eyes }, seen()!["loadOrder"]!.AsArray().Select(x => ServerOrder.NameOf(x!.GetValue<string>())));
        Assert.Equal("// new gamemode\n", s.Read("gamemode.js"));
        // The engine is told its forms can go, so a save naming one loads.
        Assert.Contains("Thornswood.esp goes in forgetPlugins", log);
        Assert.Equal(new[] { "Thornswood.esp" }, ForgetOf(s));
        Assert.Equal(new[] { "Thornswood.esp" }, seen()!["forgetPlugins"]!.AsArray().Select(x => x!.GetValue<string>()));
    }

    // The one-time swap of a forgotten plugin's items (#9569): a row's
    // becomes names them, and the Deployment that first forgets the plugin
    // has the gate rewrite the saves between its stop and its start.
    static byte[] DroppedWithSwap(string becomes) => B(new JsonObject
    {
        ["version"] = 1, ["collection"] = "7essxf", ["revision"] = 8,
        ["dropped"] = new JsonArray(new JsonObject { ["name"] = "Thornswood.esp", ["mod"] = 1, ["why"] = "its water becomes Skyrim's", ["becomes"] = new JsonObject { ["13f598:Thornswood.esp"] = becomes } }),
    }.ToJsonString());
    const string SwapLine = "Swap-ForgottenForms -Server dev -Swap 13f598:Thornswood.esp=18042:Skyrim.esm";

    [Fact]
    public async Task TheDeploymentThatForgetsAPluginSwapsItsItemsInTheSavesWhileTheServerIsStopped()
    {
        var (a, gh, s, _, _, _) = MakeOrder();
        var gate = new FakeGate();
        gate.Answers[SwapLine] = new GateRun(0, ["SWAPPED 3 forms, 1 registers, 9 items", "SWAP DONE on dev"]);
        a.Gate = gate;
        gh.Contents[ServerOrder.DroppedRecord + "@" + Commit] = DroppedWithSwap("18042:Skyrim.esm");
        BotRelease(gh, "build-5", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", Eyes) });
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-5\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        var log = s.Read(Path.Join("data", $"deploy-{id}.log"));
        Assert.Contains("every 13f598:Thornswood.esp in dev's saves becomes 18042:Skyrim.esm while the server is stopped", log);
        Assert.Single(gate.Asked, SwapLine);
        Assert.True(log.IndexOf("the saves first: " + SwapLine, StringComparison.Ordinal) > log.IndexOf("swapped in ", StringComparison.Ordinal));
        Assert.Equal(new[] { "Thornswood.esp" }, ForgetOf(s));

        // The next Deployment finds it forgotten already, and swaps nothing.
        BotRelease(gh, "build-6", "// newer gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", Eyes) });
        var id2 = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-6\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id2, "in_progress,success");
        Assert.Single(gate.Asked, SwapLine);
    }

    [Theory]
    [InlineData("stops")]
    [InlineData("no gate")]
    public async Task ASwapThatDoesNotHappenLeavesTheServerOnItsOldOrder(string how)
    {
        var (a, gh, s, _, _, _) = MakeOrder();
        var gate = new FakeGate();
        gate.Answers[SwapLine] = new GateRun(1, ["LEFT register ledger.json: names 13f598:thornswood.esp after the swap", "STOP 1 thing(s) above keep a swapped item, so nothing was written"]);
        if (how == "stops") a.Gate = gate;
        gh.Contents[ServerOrder.DroppedRecord + "@" + Commit] = DroppedWithSwap("18042:Skyrim.esm");
        var before = s.Read("server-settings.json");
        BotRelease(gh, "build-5", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", Eyes) });
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-5\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,failure");
        var log = s.Read(Path.Join("data", $"deploy-{id}.log"));
        Assert.Contains(how == "stops" ? "the saves were not swapped: STOP 1 thing(s) above keep a swapped item" : "this agent runs no gate", log);
        Assert.Equal(before, s.Read("server-settings.json"));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    [Theory]
    [InlineData("13f598:Skyrim.esm", "18042:Skyrim.esm", "is not an item of Thornswood.esp")]
    [InlineData("13f598:Thornswood.esp", "18042:Thornswood.esp", "not an item of a plugin the revision keeps")]
    [InlineData("13f598:Thornswood.esp", "water", "not an item of a plugin the revision keeps")]
    public void ASwapIsAnItemOfTheRowsPluginForOneOfAPluginKept(string from, string to, string refusal)
    {
        var doc = B(new JsonObject
        {
            ["version"] = 1, ["collection"] = "7essxf", ["revision"] = 8,
            ["dropped"] = new JsonArray(new JsonObject { ["name"] = "Thornswood.esp", ["mod"] = 1, ["why"] = "x", ["becomes"] = new JsonObject { [from] = to } }),
        }.ToJsonString());
        var record = ServerOrder.ReadRecord(CollectionRecord(("Skyrim.esm", B("plugin Skyrim.esm")), ("Thornswood.esp", B("plugin Thornswood.esp"))));
        var e = Assert.Throws<InvalidDataException>(() => ServerOrder.Becomes(doc, record));
        Assert.Contains(refusal, e.Message);
        Assert.Empty(ServerOrder.Becomes(DroppedRecord(8, "Thornswood.esp", "x"), record));
    }

    // The way back past a Release that added a plugin (#10059): the Release
    // before never had it, so no record of its own takes it out.
    [Theory]
    [InlineData("the build before")]
    [InlineData("a hotfix of the build before")]
    [InlineData("a newer build")]
    [InlineData("a plugin no build names")]
    [InlineData("no build GitHub knows")]
    public async Task AReleaseFromBeforeAPluginCameInGoesBackPastIt(string how)
    {
        var (a, gh, s, _, _, _) = MakeOrder();
        var older = new string('a', 40);
        var parted = how == "a hotfix of the build before" ? new string('b', 40) : how == "a newer build" ? Commit : older;
        byte[] Order(params string[] names) => B(new JsonObject { ["loadOrder"] = new JsonArray(names.Select(n => (JsonNode)JsonValue.Create(n)!).ToArray()) }.ToJsonString());
        void Release(string tag, string commit, params string[] order) =>
            gh.AddRelease(tag, ReleaseFiles(tag, commit, "", new()
            {
                ["gamemode"] = new() { ["gamemode.js"] = B("// " + tag + "\n"), ["thornswood-build.json"] = B("{\"commit\":\"new\"}"), [Tables.Zip] = TablesZip(new() { [ServerOrder.Table] = Catalogue(order) }) },
            }));
        var before = CollectionRecord(("Skyrim.esm", B("plugin Skyrim.esm")), ("Thornswood.esp", B("plugin Thornswood.esp")));
        foreach (var c in new[] { older, parted }.Where(c => c != Commit))
        {
            gh.Contents[ServerOrder.Record + "@" + c] = before;
            gh.Contents[ServerOrder.OrderRecord + "@" + c] = Order("Skyrim.esm", "Thornswood.esp");
        }
        if (how == "a plugin no build names") gh.Contents[ServerOrder.OrderRecord + "@" + Commit] = Order("Skyrim.esm", "Thornswood.esp");
        else gh.Contents[ServerOrder.OrderRecord + "@" + Commit] = Order("Skyrim.esm", "Thornswood.esp", Eyes);
        Release("build-1", older, "Skyrim.esm", "Thornswood.esp");
        Release("build-2", Commit, "Skyrim.esm", "Thornswood.esp", Eyes);
        Assert.Equal("success", (await a.DeployTag("dev", "build-2", default)).State);
        Assert.Equal(3, OrderOf(s).Count);
        if (how == "a plugin no build names") gh.Contents[ServerOrder.Record + "@" + Commit] = before;

        if (how == "no build GitHub knows") gh.Changed = null;
        gh.MergeBase = parted;
        var back = await a.DeployTag("dev", "build-1", default);
        if (!how.EndsWith("build before"))
        {
            Assert.Equal("failure", back.State);
            Assert.Contains($"leaves out {Eyes}, which the server loads", back.Summary);
            Assert.Equal(3, OrderOf(s).Count);
            Assert.Equal("// build-2\n", s.Read("gamemode.js"));
            return;
        }
        Assert.Equal("success", back.State);
        Assert.Equal(Commit + "..." + older, gh.Compared[^1]);
        Assert.Equal("// build-1\n", s.Read("gamemode.js"));
        Assert.Equal(new[] { "Skyrim.esm", "Thornswood.esp" }, OrderOf(s));
        // A save that names one of its forms loads without it, and the way
        // forward again takes it back in.
        Assert.Equal(new[] { Eyes }, ForgetOf(s));
        Assert.True(s.Running);
        Assert.Equal("success", (await a.DeployTag("dev", "build-2", default)).State);
        Assert.Equal(3, OrderOf(s).Count);
        Assert.Empty(ForgetOf(s));
    }

    static List<string> ForgetOf(FakeServer s) =>
        JsonNode.Parse(s.Read("server-settings.json"))!["forgetPlugins"] is JsonArray a ? a.Select(x => x!.GetValue<string>()).ToList() : new();

    [Fact]
    public void ForgetPluginsKeepsWhatWasForgottenAndLetsGoOfWhatLoadsAgain()
    {
        var root = Temp(); var stage = Temp(); var store = Temp();
        Directory.CreateDirectory(Path.Combine(root, ServerPlugins.Dir));
        foreach (var n in new[] { "Skyrim.esm", "A.esp", "B.esp" }) File.WriteAllBytes(Path.Combine(root, ServerPlugins.Dir, n), B("plugin " + n));
        File.WriteAllText(Path.Combine(root, ServerOrder.Settings), new JsonObject
        {
            ["loadOrder"] = new JsonArray("Skyrim.esm", "A.esp", "B.esp"),
            ["forgetPlugins"] = new JsonArray("Old.esp", "A.esp"),
        }.ToJsonString());
        var record = ServerOrder.ReadRecord(CollectionRecord(("Skyrim.esm", B("plugin Skyrim.esm")), ("A.esp", B("plugin A.esp")), ("B.esp", B("plugin B.esp"))));
        var lines = new List<string>();
        var move = ServerOrder.Stage(root, new[] { "Skyrim.esm", "A.esp" }, record, store, stage, Array.Empty<string>(), lines.Add, new[] { "B.esp" });
        var staged = JsonNode.Parse(File.ReadAllText(move.Files[ServerOrder.Settings]))!;
        Assert.Equal(new[] { "Old.esp", "B.esp" }, staged["forgetPlugins"]!.AsArray().Select(x => x!.GetValue<string>()));
        Assert.Contains(lines, l => l.Contains("A.esp leaves forgetPlugins"));
    }

    // A Skyrim.ccc plugin the order adds (docs/LOAD-ORDER-MOVE.md) is a file
    // of Skyrim itself: no collection store holds it, and the box has no
    // Skyrim. It and its archive come from the box's game archive store,
    // where Send-GameArchives.ps1 puts them, held to the records.
    const string Fish = "ccBGSSSE001-Fish.esm";
    const string FishBsa = "ccBGSSSE001-Fish.bsa";
    static readonly byte[] FishEsm = B("the game's fish"), FishArchive = B("its archive");

    static byte[] CreationDoc(byte[] esm) => B(new JsonObject
    {
        ["version"] = 1,
        ["plugins"] = new JsonArray(new JsonObject { ["name"] = Fish, ["size"] = esm.Length, ["sha256"] = Sha(esm), ["sha1"] = Sha1(esm) }),
    }.ToJsonString());

    static byte[] SkyrimFilesDoc(byte[] esm, byte[] bsa) => B(new JsonObject
    {
        ["files"] = new JsonObject
        {
            ["Data\\" + Fish] = new JsonObject { ["bytes"] = esm.Length, ["sha1"] = Sha1(esm) },
            ["Data\\" + FishBsa] = new JsonObject { ["bytes"] = bsa.Length, ["sha1"] = Sha1(bsa) },
        },
    }.ToJsonString());

    static string Sha1(byte[] b) => Convert.ToHexStringLower(System.Security.Cryptography.SHA1.HashData(b));

    (string root, string game, ServerOrder.Collection record, Dictionary<string, ServerOrder.Creation> creation) FishServer()
    {
        var root = Temp(); var game = Temp();
        Directory.CreateDirectory(Path.Combine(root, ServerPlugins.Dir));
        foreach (var n in new[] { "Skyrim.esm", "A.esp" }) File.WriteAllBytes(Path.Combine(root, ServerPlugins.Dir, n), B("plugin " + n));
        var plugins = Path.Combine(root, ServerPlugins.Dir).Replace('\\', '/');
        File.WriteAllText(Path.Combine(root, ServerOrder.Settings), new JsonObject { ["loadOrder"] = new JsonArray(plugins + "/Skyrim.esm", plugins + "/A.esp") }.ToJsonString());
        Directory.CreateDirectory(Path.Combine(game, ServerOrder.CreationFolder));
        File.WriteAllBytes(Path.Combine(game, ServerOrder.CreationFolder, Fish), FishEsm);
        File.WriteAllBytes(Path.Combine(game, ServerOrder.CreationFolder, FishBsa), FishArchive);
        var record = ServerOrder.ReadRecord(CollectionRecord(("Skyrim.esm", B("plugin Skyrim.esm")), ("A.esp", B("plugin A.esp"))));
        return (root, game, record, ServerOrder.ReadCreation(CreationDoc(FishEsm), SkyrimFilesDoc(FishEsm, FishArchive)));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void AListedCreationGetsItsMissingFileFromTheGameStore(bool missingPlugin)
    {
        var (root, game, record, creation) = FishServer();
        var settings = Path.Combine(root, ServerOrder.Settings);
        var doc = JsonNode.Parse(File.ReadAllText(settings))!;
        doc["loadOrder"]!.AsArray().Insert(1, JsonValue.Create(Path.Combine(root, ServerPlugins.Dir, Fish)));
        File.WriteAllText(settings, doc.ToJsonString());
        var entries = ServerOrder.Entries(doc);
        var want = entries.Select(ServerOrder.NameOf).ToArray();
        var missing = missingPlugin ? Fish : FishBsa;
        var kept = missingPlugin ? FishBsa : Fish;
        File.Copy(Path.Combine(game, ServerOrder.CreationFolder, kept), Path.Combine(root, ServerPlugins.Dir, kept));
        var store = Temp();
        var stale = ServerOrder.Stale(root, entries, want, record, store, [], creation, ServerOrder.ReadGameOwn(GameList(Fish)), _ => { });
        Assert.Equal([Fish], stale);
        var move = ServerOrder.Stage(root, want, record, store, Temp(), [], _ => { }, creation: creation, gameData: game, stale: stale);
        Assert.Empty(move.Added);
        Assert.Equal(entries, move.Entries);
        Assert.Equal(missingPlugin ? FishEsm : FishArchive, File.ReadAllBytes(move.Files[ServerPlugins.Dir + "/" + missing]));
        Assert.DoesNotContain(move.Files, pair => pair.Key == ServerPlugins.Dir + "/" + kept);
        Assert.False(File.Exists(Path.Combine(root, ServerPlugins.Dir, missing)));
    }

    [Fact]
    public void ASkyrimCccPluginTheOrderAddsComesFromTheGameStoreWithItsArchive()
    {
        var (root, game, record, creation) = FishServer();
        var lines = new List<string>();
        var move = ServerOrder.Stage(root, new[] { "Skyrim.esm", Fish, "A.esp" }, record, Temp(), Temp(), Array.Empty<string>(), lines.Add, null, creation, game);
        Assert.Equal(FishEsm, File.ReadAllBytes(move.Files[ServerPlugins.Dir + "/" + Fish]));
        Assert.Equal(FishArchive, File.ReadAllBytes(move.Files[ServerPlugins.Dir + "/" + FishBsa]));
        Assert.Equal(new[] { "Skyrim.esm", Fish, "A.esp" }, move.Entries.Select(ServerOrder.NameOf));
        Assert.Equal(Path.Combine(root, ServerPlugins.Dir).Replace('\\', '/') + "/" + Fish, move.Entries[1]);
        Assert.Contains(lines, l => l.Contains($"{Fish} from the box's store of the game's own files"));
        // A server that holds them already at those bytes takes nothing.
        File.WriteAllBytes(Path.Combine(root, ServerPlugins.Dir, Fish), FishEsm);
        File.WriteAllBytes(Path.Combine(root, ServerPlugins.Dir, FishBsa), FishArchive);
        var again = ServerOrder.Stage(root, new[] { "Skyrim.esm", Fish, "A.esp" }, record, Temp(), Temp(), Array.Empty<string>(), _ => { }, null, creation, game);
        Assert.Equal(new[] { ServerOrder.Settings }, again.Files.Keys.ToArray());
    }

    // The recipe reads Fish.esm's names too, and they are in no loose table
    // and no archive the server has: only in the archive that comes with the
    // plugin the same Release's order adds (#10056).
    [Fact]
    public async Task TheLastPluginReadsAStringTableOutOfAnArchiveTheSameReleaseAdds()
    {
        var (a, gh, s, bp, cfg) = MakeWithPassAndConfig(bp => WriteResult(bp, true));
        var (files, rec) = Build(ForkA);
        Install(s, files, rec);
        const string table = "ccbgssse001-fish_english.strings";
        var names = StringsTable(7, "Salmon");
        var esm = OneRecord("TES4", "a salmon");
        var bsa = Archive("strings", table, names);
        var store = Path.Combine(cfg.Environments["dev"].GameData, ServerOrder.CreationFolder);
        Directory.CreateDirectory(store);
        File.WriteAllBytes(Path.Combine(store, Fish), esm);
        File.WriteAllBytes(Path.Combine(store, FishBsa), bsa);
        gh.Contents[ServerOrder.Record + "@" + Commit] = CollectionRecord(("Skyrim.esm", B("plugin Skyrim.esm")), ("Thornswood.esp", B("plugin Thornswood.esp")));
        gh.Contents[ServerOrder.CreationRecord + "@" + Commit] = CreationDoc(esm);
        gh.Contents[ServerOrder.SkyrimFiles + "@" + Commit] = SkyrimFilesDoc(esm, bsa);
        PutPlugin(s, ServerPlugins.Content, OldContent);
        PutPlugin(s, ServerPlugins.Last, B("the last release's"));
        var want = new[] { "Skyrim.esm", Fish, "Thornswood.esp", ServerPlugins.Content, ServerPlugins.Last };
        var (recipe, made) = RecipeWithText((table, names, 7, "Salmon"), (ServerPlugins.Content, NewContent), (Fish, esm));
        BotRelease(gh, "build-8", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue(want) }, game: GamePart(NewContent, recipe));
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-8\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.EndsWith("Salmon", System.Text.Encoding.UTF8.GetString(made));
        Assert.Equal(made, File.ReadAllBytes(Path.Combine(bp.PluginDir, ServerPlugins.Last)));
        Assert.Equal(made, PluginOf(s, ServerPlugins.Last));
        Assert.Equal(bsa, PluginOf(s, FishBsa));
        Assert.Equal(want, OrderOf(s).Select(ServerOrder.NameOf));
    }

    // 22 Dec 2026: Fish.esm is a full plugin the order adds among the
    // masters, so every full plugin after it moves up one, and the settings
    // keep where a new character starts as a plain form id.
    [Fact]
    public async Task WhereANewCharacterStartsMovesWithTheOrder()
    {
        JsonObject? copy = null;
        var (a, gh, s, _, cfg) = MakeWithPassAndConfig(bp =>
        {
            copy = JsonNode.Parse(File.ReadAllText(Path.Combine(bp.ServerDir, "server-settings.json")))!.AsObject();
            return WriteResult(bp, true);
        });
        var (files, rec) = Build(ForkA);
        Install(s, files, rec);
        // Dev before: the masters, a light plugin, which takes no place among
        // the full ones, and the content plugin at 01 with the cellar.
        File.WriteAllBytes(Path.Combine(s.Root, "data", "Skyrim.esm"), OneRecord("TES4", "the masters"));
        var light = OneRecord("TES4", "a light one");
        light[9] = 2;
        PutPlugin(s, "Light.esp", light);
        PutPlugin(s, ServerPlugins.Content, OneRecord("TES4", "the content"));
        var settings = JsonNode.Parse(s.Read("server-settings.json"))!;
        var at = Path.Combine(s.Root, ServerPlugins.Dir).Replace('\\', '/') + "/";
        settings["loadOrder"] = new JsonArray("Skyrim.esm", at + "Light.esp", at + ServerPlugins.Content);
        settings["startPoints"] = new JsonArray(new JsonObject { ["pos"] = new JsonArray(1568, -224, 0), ["worldOrCell"] = "0x0102A000", ["angleZ"] = 180 });
        File.WriteAllText(Path.Combine(s.Root, "server-settings.json"), settings.ToJsonString());
        var esm = OneRecord("TES4", "a salmon");
        var store = Path.Combine(cfg.Environments["dev"].GameData, ServerOrder.CreationFolder);
        Directory.CreateDirectory(store);
        File.WriteAllBytes(Path.Combine(store, Fish), esm);
        File.WriteAllBytes(Path.Combine(store, FishBsa), FishArchive);
        gh.Contents[ServerOrder.Record + "@" + Commit] = CollectionRecord(("Light.esp", light));
        gh.Contents[ServerOrder.CreationRecord + "@" + Commit] = CreationDoc(esm);
        gh.Contents[ServerOrder.SkyrimFiles + "@" + Commit] = SkyrimFilesDoc(esm, FishArchive);
        gh.Contents[ServerOrder.Chargen + "@" + Commit] = B("{\"hall\":{\"desc\":\"2a000:Thornswood-Content.esp\",\"pos\":[1568,-224,0],\"rot\":[0,0,180]}}");
        BotRelease(gh, "build-272", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", Fish, "Light.esp", ServerPlugins.Content) });
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-272\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.Equal(new[] { "Skyrim.esm", Fish, "Light.esp", ServerPlugins.Content }, OrderOf(s).Select(ServerOrder.NameOf));
        // The cellar's plugin is at 02 now, on dev and on the bot pass's copy.
        foreach (var on in new[] { JsonNode.Parse(s.Read("server-settings.json"))!, copy! })
            Assert.Equal("[{\"pos\":[1568,-224,0],\"worldOrCell\":\"0x0202A000\",\"angleZ\":180}]", on["startPoints"]!.ToJsonString());
        Assert.Contains("a new character starts in 2a000:Thornswood-Content.esp, 0x0202A000 in this order", s.Read(Path.Join("data", $"deploy-{id}.log")));
        Assert.True(s.Running);
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("{\"hall\":{\"desc\":\"2a000\",\"pos\":[1,2,3],\"rot\":[0,0,180]}}")]
    [InlineData("{\"hall\":{\"desc\":\"2a000:Thornswood-Content.esp\",\"pos\":[1,2],\"rot\":[0,0,180]}}")]
    public void AHallThatDoesNotReadIsRefused(string body) =>
        Assert.Throws<InvalidDataException>(() => ServerOrder.ReadStart(B(body)));

    [Theory]
    [InlineData("not in the order")]
    [InlineData("light")]
    public void AnOrderWhoseStartIsNotAFullPluginIsRefused(string how)
    {
        var (root, game, record, creation) = FishServer();
        foreach (var n in new[] { "Skyrim.esm", "A.esp" })
        {
            var b = OneRecord("TES4", n);
            if (n == "A.esp") b[9] = 2;
            File.WriteAllBytes(Path.Combine(root, ServerPlugins.Dir, n), b);
        }
        var start = new ServerOrder.Start(0x2a000, how == "light" ? "A.esp" : "B.esp", [1, 2, 3], 180);
        var e = Assert.Throws<InvalidDataException>(() => ServerOrder.Stage(root, new[] { "Skyrim.esm", Fish, "A.esp" }, record, Temp(), Temp(), Array.Empty<string>(), _ => { }, null, creation, game, start));
        Assert.Contains("is not a full plugin of the Release's order", e.Message);
    }

    [Theory]
    [InlineData("no plugin in the store")]
    [InlineData("no archive in the store")]
    [InlineData("other bytes in the store")]
    public void ASkyrimCccPluginTheStoreLacksIsRefusedSayingWhy(string how)
    {
        var (root, game, record, creation) = FishServer();
        var dir = Path.Combine(game, ServerOrder.CreationFolder);
        if (how == "no plugin in the store") File.Delete(Path.Combine(dir, Fish));
        if (how == "no archive in the store") File.Delete(Path.Combine(dir, FishBsa));
        if (how == "other bytes in the store") File.WriteAllBytes(Path.Combine(dir, Fish), B("another fish"));
        var e = Assert.Throws<InvalidDataException>(() => ServerOrder.Stage(root, new[] { "Skyrim.esm", Fish, "A.esp" }, record, Temp(), Temp(), Array.Empty<string>(), _ => { }, null, creation, game));
        Assert.Contains($"the Release's order adds {Fish}, a file of Skyrim itself, and {(how == "no archive in the store" ? FishBsa : Fish)} is not on the server or in the box's store", e.Message);
        Assert.Contains("Send-GameArchives.ps1", e.Message);
        Assert.False(File.Exists(Path.Combine(root, ServerPlugins.Dir, Fish)));
    }

    [Fact]
    public void TheCreationRecordIsHeldToTheGamesOwnBytes()
    {
        Assert.Empty(ServerOrder.ReadCreation(null, null));
        Assert.Empty(ServerOrder.ReadCreation(B("{\"version\":1,\"plugins\":[]}"), null));
        var c = ServerOrder.ReadCreation(CreationDoc(FishEsm), SkyrimFilesDoc(FishEsm, FishArchive))[Fish];
        Assert.True(c.Plugin.Sha256);
        Assert.Equal(FishBsa, c.Archive!.Name);
        Assert.Throws<InvalidDataException>(() => ServerOrder.ReadCreation(CreationDoc(FishEsm), null));
        Assert.Throws<InvalidDataException>(() => ServerOrder.ReadCreation(CreationDoc(FishEsm), SkyrimFilesDoc(B("another fish"), FishArchive)));
        Assert.Throws<InvalidDataException>(() => ServerOrder.ReadCreation(B("{\"version\":1,\"plugins\":[{\"name\":\"Other.esm\",\"size\":1}]}"), SkyrimFilesDoc(FishEsm, FishArchive)));
    }

    [Theory]
    [InlineData("another revision")]
    [InlineData("no why")]
    public async Task ADropTheRecordDoesNotLetGoLeavesItAsItWas(string how)
    {
        var (a, gh, s, _, _, seen) = MakeOrder();
        var before = s.Read("server-settings.json");
        gh.Contents[ServerOrder.DroppedRecord + "@" + Commit] = how == "another revision"
            ? DroppedRecord(7, "Thornswood.esp", "its forms are its menu")
            : DroppedRecord(8, "Thornswood.esp", " ");
        BotRelease(gh, "build-6", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", Eyes) });
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-6\"}");
        await a.Pass("dev", default);
        var last = gh.Last(id)!;
        Assert.Equal("failure", (string)last["state"]!);
        Assert.StartsWith("not applied: the load order: ", (string)last["description"]!);
        Assert.Contains(how == "another revision" ? "leaves out Thornswood.esp, which the server loads" : "without a plugin's file name and why it can go",
            s.Read(Path.Join("data", $"deploy-{id}.log")));
        Assert.Null(seen());
        Assert.Equal(before, s.Read("server-settings.json"));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    [Fact]
    public async Task ARecordThatCannotBeReadIsAnErrorAndNothingMoves()
    {
        var (a, gh, s, _, _, seen) = MakeOrder();
        gh.Contents.Clear();
        gh.AnyRecord = null;
        BotRelease(gh, "build-4", "// new gamemode\n", tables: new() { [ServerOrder.Table] = Catalogue("Skyrim.esm", "Thornswood.esp", Eyes) });
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-4\"}");
        await a.Pass("dev", default);
        var last = gh.Last(id)!;
        Assert.Equal("error", (string)last["state"]!);
        Assert.Contains("records/collection-plugins.json could not be read", (string)last["description"]!);
        Assert.Null(seen());
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    [Fact]
    public void TheOrderIsTheCataloguesAndOnlyFileNames()
    {
        var dir = Temp();
        string Zip(string body)
        {
            var z = Path.Combine(dir, Guid.NewGuid().ToString("n") + ".zip");
            File.WriteAllBytes(z, TablesZip(new() { [ServerOrder.Table] = body }));
            return z;
        }
        Assert.Equal(new[] { "Skyrim.esm", Eyes }, ServerOrder.Of(Zip(Catalogue("Skyrim.esm", Eyes))));
        var none = Path.Combine(dir, "none.zip");
        File.WriteAllBytes(none, TablesZip(new() { ["WEATHER.json"] = "{}" }));
        Assert.Null(ServerOrder.Of(none));
        Assert.Throws<InvalidDataException>(() => ServerOrder.Of(Zip(Catalogue("..\\x.esp"))));
        Assert.Throws<InvalidDataException>(() => ServerOrder.Of(Zip(Catalogue("a.esp", "A.esp"))));
        Assert.Throws<InvalidDataException>(() => ServerOrder.Of(Zip("{\"version\":1}")));
        var root = Temp();
        File.WriteAllText(Path.Combine(root, ServerOrder.Settings), "{\"loadOrder\":[]}");
        var rec = ServerOrder.ReadRecord(CollectionRecord(("a.esp", B("a"))));
        foreach (var bad in new[] { "/etc/x.esp", "..", "sub/a.esp", "C:\\x.esp" })
            Assert.Throws<InvalidDataException>(() => ServerOrder.Stage(root, [bad], rec, Temp(), Path.Combine(root, "stage"), [], _ => { }));
        Assert.True(ServerOrder.Same(["C:/S/plugins/a.esp", "b.esp"], ["a.esp", "b.esp"]));
        Assert.False(ServerOrder.Same(["b.esp", "a.esp"], ["a.esp", "b.esp"]));
    }
}
