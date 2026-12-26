using System.IO.Compression;
using System.Text.Json.Nodes;
using Thornswood.DeployAgent;
using Xunit;

namespace Thornswood.DeployAgent.Tests;

// ---- a server runs the game's and the mods' scripts (#5035, #8189) ----------
//
// The three days to 6 Dec 2026 the dev server logged 923 "Script '...' not
// found in the script storage" lines for 45 of Skyrim's own scripts: no
// server was given the game's scripts. The engine reads them from the folders
// its scriptFolders setting names (skymp #267); each deploy lays the folder
// out from the box's script pack on the server's load order and names it.
// The pack is in two parts (#9908): the game's own, in the game archive
// store, and the collection revision's, in the box's store of the revision
// the Release's commit records, so a revision's scripts follow it.

public sealed partial class AgentTests
{
    /// <summary>A script pack the way New-ScriptPack.py writes it.</summary>
    static byte[] ScriptPack(params (string path, string text)[] entries)
    {
        using var ms = new MemoryStream();
        using (var za = new ZipArchive(ms, ZipArchiveMode.Create, true))
            foreach (var (p, t) in entries)
                using (var e = za.CreateEntry(p).Open()) e.Write(B(t));
        return ms.ToArray();
    }

    static readonly (string, string)[] SmallPack =
    [
        ("archives/Skyrim - Misc.bsa/scripts/traplever.pex", "the game's lever"),
        ("archives/Skyrim - Misc.bsa/scripts/nirnrootactivatorscript.pex", "the game's nirnroot"),
    ];

    static readonly (string, string)[] SmallPart =
    [
        ("loose/PapyrusUtil.pex", "a mod's PapyrusUtil"),
    ];

    /// <summary>The collection record every commit has unless a test names
    /// one: 7essxf revision 8, with the two plugins the stand-in servers load.</summary>
    public static readonly byte[] DefaultRecord = B(new JsonObject
    {
        ["version"] = 1, ["collection"] = "7essxf", ["revision"] = 8,
        ["plugins"] = new JsonArray(new[] { "Skyrim.esm", "Thornswood.esp" }.Select(n => (JsonNode)new JsonObject { ["name"] = n, ["size"] = B("plugin " + n).Length, ["sha256"] = Sha(B("plugin " + n)) }).ToArray()),
    }.ToJsonString());

    /// <summary>Puts a script part in the box's store of a revision, the way
    /// CollectionStore.ps1 leaves it.</summary>
    static string GivePart(Config cfg, (string, string)[]? part = null, string slug = "7essxf", int revision = 8)
    {
        var at = ServerScripts.PartIn(cfg.CollectionStore, slug, revision);
        Directory.CreateDirectory(Path.GetDirectoryName(at)!);
        File.WriteAllBytes(at, ScriptPack(part ?? SmallPart));
        return at;
    }

    static List<string> RunsOn(FakeServer s)
    {
        var e = ServerOrder.Entries(JsonNode.Parse(s.Read("server-settings.json"))!);
        return e.Count > 0 ? e : [.. BotPass.FiveMasters];
    }

    /// <summary>Gives a stand-in server what a deploy leaves on it: the
    /// script pack's base part in the box's game archive store, revision 8's
    /// part in the box's store of it, the folder laid out from both on the
    /// server's load order, and its settings naming the folder. A test that
    /// rewrites the settings calls it again.</summary>
    void GiveScripts(FakeServer s, EnvConfig env, Config cfg)
    {
        // Never the box's own stores, which the gate's machine may hold.
        if (!temp.Contains(env.GameData))
        {
            env.GameData = Temp();
            File.WriteAllBytes(Path.Combine(env.GameData, ServerScripts.BasePack), ScriptPack(SmallPack));
        }
        var part = ServerScripts.PartIn(cfg.CollectionStore, "7essxf", 8);
        if (!File.Exists(part)) GivePart(cfg);
        string[] packs = [Path.Combine(env.GameData, ServerScripts.BasePack), part];
        var dir = Path.Combine(s.Root, "data", ServerScripts.Dir);
        if (Directory.Exists(dir)) Directory.Delete(dir, true);
        var order = RunsOn(s);
        ServerScripts.Lay(packs, order, dir, ServerScripts.Want(packs, order));
        var settings = JsonNode.Parse(s.Read("server-settings.json"))!;
        settings[ServerScripts.Setting] = new JsonArray(ServerScripts.Dir);
        File.WriteAllText(Path.Combine(s.Root, "server-settings.json"), settings.ToJsonString());
    }

    [Fact]
    public void TheFolderHoldsTheScriptTheGameLoads()
    {
        var gameData = Temp();
        var basePack = Path.Combine(gameData, ServerScripts.BasePack);
        File.WriteAllBytes(basePack, ScriptPack(
            ("archives/Skyrim - Misc.bsa/scripts/a.pex", "misc a"),
            ("archives/Skyrim - Misc.bsa/scripts/b.pex", "misc b"),
            ("archives/Skyrim - Misc.bsa/scripts/d.pex", "misc d"),
            ("archives/Skyrim - Misc.bsa/meshes/x.nif", "not a script"),
            ("archives/Update.bsa/scripts/e.pex", "the game's update e"),
            ("archives/Update.bsa/scripts/f.pex", "the game's update f")));
        var part = Path.Combine(Temp(), ServerScripts.CollectionPart);
        File.WriteAllBytes(part, ScriptPack(
            ("archives/ModB.bsa/scripts/a.pex", "modb a"),
            ("archives/ModA.bsa/scripts/a.pex", "moda a"),
            ("archives/ModA - Textures.bsa/scripts/d.pex", "moda textures d"),
            ("archives/Unloaded.bsa/scripts/c.pex", "unloaded c"),
            ("archives/Unloaded.bsa/scripts/b.pex", "unloaded b"),
            // A mod's Update.bsa takes the game's place, all of it.
            ("archives/Update.bsa/scripts/e.pex", "a mod's update e"),
            ("loose/B.pex", "loose b")));
        string[] packs = [basePack, part];
        var order = new List<string> { "Skyrim.esm", "Update.esm", "C:/Server/plugins/ModB.esp", "ModA.esp" };
        var dir = Path.Combine(Temp(), ServerScripts.Dir);
        var want = ServerScripts.Want(packs, order);
        Assert.Equal(5, ServerScripts.Lay(packs, order, dir, want));

        string Of(string n) => File.ReadAllText(Path.Combine(dir, n + ".pex"));
        // ModA loads after ModB, so its archive wins, whatever their names.
        Assert.Equal("moda a", Of("a"));
        // A loose file wins over every archive, its name read in lower case.
        Assert.Equal("loose b", Of("b"));
        // An archive no plugin of the order owns goes first, as script_index has it.
        Assert.Equal("unloaded c", Of("c"));
        // "ModA - Textures.bsa" is ModA's.
        Assert.Equal("moda textures d", Of("d"));
        Assert.Equal("a mod's update e", Of("e"));
        Assert.False(File.Exists(Path.Combine(dir, "f.pex")));
        Assert.False(File.Exists(Path.Combine(dir, "x.pex")));
        Assert.Equal(want, ServerScripts.Has(dir));

        // Another order is another stamp, and so is another revision's part.
        Assert.NotEqual(want, ServerScripts.Want(packs, ["Skyrim.esm", "Update.esm", "ModA.esp", "ModB.esp"]));
        var other = Path.Combine(Temp(), ServerScripts.CollectionPart);
        File.WriteAllBytes(other, ScriptPack(("loose/B.pex", "loose b, the next revision's")));
        Assert.NotEqual(want, ServerScripts.Want([basePack, other], order));
        // Parts with no script lay nothing.
        File.WriteAllBytes(basePack, ScriptPack(("archives/Skyrim - Misc.bsa/meshes/x.nif", "not a script")));
        File.WriteAllBytes(part, ScriptPack(("archives/ModA.bsa/meshes/y.nif", "not a script")));
        var empty = Path.Combine(Temp(), ServerScripts.Dir);
        Assert.Contains("hold no script", Assert.Throws<InvalidDataException>(() => ServerScripts.Lay(packs, order, empty, want)).Message);
    }

    [Fact]
    public void AServerWithNoFolderGetsOneAndItsSettingsNameIt()
    {
        var root = Temp();
        Directory.CreateDirectory(Path.Combine(root, "data"));
        File.WriteAllText(Path.Combine(root, "server-settings.json"), """{"port":7787,"dataDir":"data","loadOrder":["Skyrim.esm"],"name":"Dev"}""");
        var gameData = Temp();
        var told = new List<string>();
        var settings = Path.Combine(root, "server-settings.json");
        var part = Path.Combine(Temp(), "7essxf-8", ServerScripts.StoreFolder, ServerScripts.CollectionPart);
        Assert.Contains("no base part of the script pack", Assert.Throws<InvalidDataException>(() =>
            ServerScripts.Stage(root, ["Skyrim.esm"], gameData, part, 8, settings, Temp(), told.Add)).Message);
        File.WriteAllBytes(Path.Combine(gameData, ServerScripts.BasePack), ScriptPack(SmallPack));
        Assert.Contains("store of collection revision 8 has no script part", Assert.Throws<InvalidDataException>(() =>
            ServerScripts.Stage(root, ["Skyrim.esm"], gameData, part, 8, settings, Temp(), told.Add)).Message);

        Directory.CreateDirectory(Path.GetDirectoryName(part)!);
        File.WriteAllBytes(part, ScriptPack(SmallPart));
        var stage = Temp();
        var m = ServerScripts.Stage(root, ["Skyrim.esm"], gameData, part, 8, settings, stage, told.Add);
        Assert.Equal(3, m.Count);
        Assert.Equal("the game's lever", File.ReadAllText(Path.Combine(m.Folder!, "traplever.pex")));
        Assert.Equal("a mod's PapyrusUtil", File.ReadAllText(Path.Combine(m.Folder!, "papyrusutil.pex")));
        var put = JsonNode.Parse(File.ReadAllText(m.Settings!))!;
        Assert.Equal(ServerScripts.Dir, (string)put[ServerScripts.Setting]![0]!);
        Assert.Equal("Dev", (string)put["name"]!);
        Assert.Contains(told, l => l.Contains("has no game-scripts"));

        // Put in, it is the server's, and the next deploy leaves both alone.
        Directory.Move(m.Folder!, Path.Combine(root, "data", ServerScripts.Dir));
        File.Copy(m.Settings!, Path.Combine(root, "server-settings.json"), true);
        var again = ServerScripts.Stage(root, ["Skyrim.esm"], gameData, part, 8, settings, Temp(), told.Add);
        Assert.Equal(new ServerScripts.Move(null, null, 0), again);

        // Another load order lays it out again.
        var other = ServerScripts.Stage(root, ["Skyrim.esm", "Update.esm"], gameData, part, 8, settings, Temp(), told.Add);
        Assert.NotNull(other.Folder);
        Assert.Null(other.Settings);
        Assert.Contains(told, l => l.Contains("was laid from other scripts or another load order"));
    }

    [Fact]
    public async Task ANewScriptPackGoesInWithARestart()
    {
        var (a, gh, s, _, cfg) = Make();
        var (files, rec) = Build(ForkA);
        Install(s, files, rec);
        var env = cfg.Environments["dev"];
        File.WriteAllBytes(Path.Combine(env.GameData, ServerScripts.BasePack), ScriptPack(
            ("archives/Skyrim - Misc.bsa/scripts/traplever.pex", "the game's lever, remade")));
        GivePart(cfg, [("loose/MCMHelperScript.pex", "a mod's script")]);
        GamemodeRelease(gh, "build-1", "// new gamemode\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");

        var log = s.Read(Path.Combine("data", $"deploy-{id}.log"));
        Assert.Contains("was laid from other scripts or another load order", log);
        Assert.Contains("the 2 scripts the game loads on its 5 plugins, with collection revision 8's", log);
        var dir = Path.Combine(s.Root, "data", ServerScripts.Dir);
        Assert.Equal("the game's lever, remade", File.ReadAllText(Path.Combine(dir, "traplever.pex")));
        Assert.Equal("a mod's script", File.ReadAllText(Path.Combine(dir, "mcmhelperscript.pex")));
        Assert.False(File.Exists(Path.Combine(dir, "nirnrootactivatorscript.pex")));
        Assert.Equal(ServerScripts.Dir, (string)JsonNode.Parse(s.Read("server-settings.json"))![ServerScripts.Setting]![0]!);
        Assert.Equal("// new gamemode\n", s.Read("gamemode.js"));
        Assert.True(s.Running);
        // The old folder is kept with the rest of what the restart replaced.
        var prev = Assert.Single(Directory.GetDirectories(s.Root, ".prev-*"));
        Assert.Equal("the game's lever", File.ReadAllText(Path.Combine(prev, ServerScripts.Dir, "traplever.pex")));

        // The next Release on the same pack and order only reloads.
        GamemodeRelease(gh, "build-2", "// newer gamemode\n");
        var id2 = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-2\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id2, "in_progress,success");
        Assert.Contains("already the one the game's scripts and revision 8's lay out", s.Read(Path.Combine("data", $"deploy-{id2}.log")));
        Assert.Contains("reloaded with nobody dropped", (string)gh.Last(id2)!["description"]!);
    }

    [Fact]
    public async Task ANewCollectionRevisionBringsItsOwnScripts()
    {
        // Dev ran the pack of 26 Oct through every revision after it, without
        // PapyrusUtil and five more scripts the collection placed (#10103):
        // the scripts a server runs are now the ones of the revision the
        // Release's commit records.
        var (a, gh, s, _, cfg) = Make();
        var (files, rec) = Build(ForkA);
        Install(s, files, rec);
        var next = JsonNode.Parse(DefaultRecord)!;
        next["revision"] = 9;
        gh.Contents[ServerOrder.Record + "@" + Commit] = B(next.ToJsonString());
        GivePart(cfg, [("loose/PapyrusUtil.pex", "a mod's PapyrusUtil"), ("loose/StorageUtil.pex", "revision 9's StorageUtil")], revision: 9);
        GamemodeRelease(gh, "build-1", "// new gamemode\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.Contains("with collection revision 9's, go in with a restart", s.Read(Path.Combine("data", $"deploy-{id}.log")));
        Assert.Equal("revision 9's StorageUtil", s.Read(Path.Combine("data", ServerScripts.Dir, "storageutil.pex")));
        Assert.Equal("the game's lever", s.Read(Path.Combine("data", ServerScripts.Dir, "traplever.pex")));
    }

    [Fact]
    public async Task NoScriptPartForTheRevisionRefusesTheDeployment()
    {
        var (a, gh, s, _, cfg) = Make();
        File.Delete(ServerScripts.PartIn(cfg.CollectionStore, "7essxf", 8));
        GamemodeRelease(gh, "build-1", "// new gamemode\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,failure");
        Assert.Contains("store of collection revision 8 has no script part", (string)gh.Last(id)!["description"]!);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    [Fact]
    public async Task NoCollectionRecordIsAnErrorAndNothingMoves()
    {
        var (a, gh, s, _, _) = Make();
        gh.AnyRecord = null;
        GamemodeRelease(gh, "build-1", "// new gamemode\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        Assert.Equal("error", (string)gh.Last(id)!["state"]!);
        Assert.Contains("so whose scripts the server runs is not known", (string)gh.Last(id)!["description"]!);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    [Fact]
    public async Task NoScriptPackOnTheBoxRefusesTheDeployment()
    {
        var (a, gh, s, _, cfg) = Make();
        File.Delete(Path.Combine(cfg.Environments["dev"].GameData, ServerScripts.BasePack));
        GamemodeRelease(gh, "build-1", "// new gamemode\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,failure");
        Assert.Contains("no base part of the script pack", (string)gh.Last(id)!["description"]!);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    [Fact]
    public async Task TheBotPassRunsTheScriptsTheDeploymentLaysOut()
    {
        string? lever = null;
        JsonObject? seen = null;
        var (a, gh, s, bp, cfg) = MakeWithPassAndConfig(bp =>
        {
            seen = JsonNode.Parse(File.ReadAllText(Path.Combine(bp.ServerDir, "server-settings.json")))!.AsObject();
            lever = File.ReadAllText(Path.Combine(bp.ServerDir, "data", ServerScripts.Dir, "traplever.pex"));
            return WriteResult(bp, true);
        });
        var (files, rec) = Build(ForkA);
        Install(s, files, rec);
        File.WriteAllBytes(Path.Combine(cfg.Environments["dev"].GameData, ServerScripts.BasePack), ScriptPack(
            ("archives/Skyrim - Misc.bsa/scripts/traplever.pex", "the game's lever, remade")));
        BotRelease(gh, "build-1", "// new gamemode\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.Equal("the game's lever, remade", lever);
        Assert.Equal(ServerScripts.Dir, (string)seen![ServerScripts.Setting]![0]!);
        Assert.Contains("the copy runs the game's scripts the Deployment lays out", s.Read(Path.Combine("data", $"deploy-{id}.log")));
        Assert.Equal("the game's lever, remade", s.Read(Path.Combine("data", ServerScripts.Dir, "traplever.pex")));
    }
}
