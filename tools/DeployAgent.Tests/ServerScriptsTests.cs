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

    static List<string> RunsOn(FakeServer s)
    {
        var e = ServerOrder.Entries(JsonNode.Parse(s.Read("server-settings.json"))!);
        return e.Count > 0 ? e : [.. BotPass.FiveMasters];
    }

    /// <summary>Gives a stand-in server what a deploy leaves on it: a script
    /// pack in the box's game archive store, the folder laid out from it on
    /// the server's load order, and its settings naming the folder. A test
    /// that rewrites the settings calls it again.</summary>
    void GiveScripts(FakeServer s, EnvConfig env, (string, string)[]? pack = null)
    {
        // Never the box's own store, which the gate's machine may hold.
        if (!temp.Contains(env.GameData))
        {
            env.GameData = Temp();
            File.WriteAllBytes(Path.Combine(env.GameData, ServerScripts.Pack), ScriptPack(pack ?? SmallPack));
        }
        var packPath = Path.Combine(env.GameData, ServerScripts.Pack);
        var dir = Path.Combine(s.Root, "data", ServerScripts.Dir);
        if (Directory.Exists(dir)) Directory.Delete(dir, true);
        var order = RunsOn(s);
        ServerScripts.Lay(packPath, order, dir, ServerScripts.Want(packPath, order));
        var settings = JsonNode.Parse(s.Read("server-settings.json"))!;
        settings[ServerScripts.Setting] = new JsonArray(ServerScripts.Dir);
        File.WriteAllText(Path.Combine(s.Root, "server-settings.json"), settings.ToJsonString());
    }

    [Fact]
    public void TheFolderHoldsTheScriptTheGameLoads()
    {
        var gameData = Temp();
        var pack = Path.Combine(gameData, ServerScripts.Pack);
        File.WriteAllBytes(pack, ScriptPack(
            ("archives/Skyrim - Misc.bsa/scripts/a.pex", "misc a"),
            ("archives/Skyrim - Misc.bsa/scripts/b.pex", "misc b"),
            ("archives/Skyrim - Misc.bsa/scripts/d.pex", "misc d"),
            ("archives/ModB.bsa/scripts/a.pex", "modb a"),
            ("archives/ModA.bsa/scripts/a.pex", "moda a"),
            ("archives/ModA - Textures.bsa/scripts/d.pex", "moda textures d"),
            ("archives/Unloaded.bsa/scripts/c.pex", "unloaded c"),
            ("archives/Unloaded.bsa/scripts/b.pex", "unloaded b"),
            ("archives/Skyrim - Misc.bsa/meshes/x.nif", "not a script"),
            ("loose/B.pex", "loose b")));
        var order = new List<string> { "Skyrim.esm", "C:/Server/plugins/ModB.esp", "ModA.esp" };
        var dir = Path.Combine(Temp(), ServerScripts.Dir);
        var want = ServerScripts.Want(pack, order);
        Assert.Equal(4, ServerScripts.Lay(pack, order, dir, want));

        string Of(string n) => File.ReadAllText(Path.Combine(dir, n + ".pex"));
        // ModA loads after ModB, so its archive wins, whatever their names.
        Assert.Equal("moda a", Of("a"));
        // A loose file wins over every archive, its name read in lower case.
        Assert.Equal("loose b", Of("b"));
        // An archive no plugin of the order owns goes first, as script_index has it.
        Assert.Equal("unloaded c", Of("c"));
        // "ModA - Textures.bsa" is ModA's.
        Assert.Equal("moda textures d", Of("d"));
        Assert.False(File.Exists(Path.Combine(dir, "x.pex")));
        Assert.Equal(want, ServerScripts.Has(dir));

        // Another order is another stamp.
        Assert.NotEqual(want, ServerScripts.Want(pack, ["Skyrim.esm", "ModA.esp", "ModB.esp"]));
        // A pack with no script lays nothing.
        File.WriteAllBytes(pack, ScriptPack(("archives/Skyrim - Misc.bsa/meshes/x.nif", "not a script")));
        var empty = Path.Combine(Temp(), ServerScripts.Dir);
        Assert.Contains("holds no script", Assert.Throws<InvalidDataException>(() => ServerScripts.Lay(pack, order, empty, want)).Message);
    }

    [Fact]
    public void AServerWithNoFolderGetsOneAndItsSettingsNameIt()
    {
        var root = Temp();
        Directory.CreateDirectory(Path.Combine(root, "data"));
        File.WriteAllText(Path.Combine(root, "server-settings.json"), """{"port":7787,"dataDir":"data","loadOrder":["Skyrim.esm"],"name":"Dev"}""");
        var gameData = Temp();
        var said = new List<string>();
        Assert.Contains("no script pack", Assert.Throws<InvalidDataException>(() =>
            ServerScripts.Stage(root, ["Skyrim.esm"], gameData, Path.Combine(root, "server-settings.json"), Temp(), said.Add)).Message);

        File.WriteAllBytes(Path.Combine(gameData, ServerScripts.Pack), ScriptPack(SmallPack));
        var stage = Temp();
        var m = ServerScripts.Stage(root, ["Skyrim.esm"], gameData, Path.Combine(root, "server-settings.json"), stage, said.Add);
        Assert.Equal(2, m.Count);
        Assert.Equal("the game's lever", File.ReadAllText(Path.Combine(m.Folder!, "traplever.pex")));
        var put = JsonNode.Parse(File.ReadAllText(m.Settings!))!;
        Assert.Equal(ServerScripts.Dir, (string)put[ServerScripts.Setting]![0]!);
        Assert.Equal("Dev", (string)put["name"]!);
        Assert.Contains(said, l => l.Contains("has no game-scripts"));

        // Put in, it is the server's, and the next deploy leaves both alone.
        Directory.Move(m.Folder!, Path.Combine(root, "data", ServerScripts.Dir));
        File.Copy(m.Settings!, Path.Combine(root, "server-settings.json"), true);
        var again = ServerScripts.Stage(root, ["Skyrim.esm"], gameData, Path.Combine(root, "server-settings.json"), Temp(), said.Add);
        Assert.Equal(new ServerScripts.Move(null, null, 0), again);

        // Another load order lays it out again.
        var other = ServerScripts.Stage(root, ["Skyrim.esm", "Update.esm"], gameData, Path.Combine(root, "server-settings.json"), Temp(), said.Add);
        Assert.NotNull(other.Folder);
        Assert.Null(other.Settings);
        Assert.Contains(said, l => l.Contains("another script pack or load order"));
    }

    [Fact]
    public async Task ANewScriptPackGoesInWithARestart()
    {
        var (a, gh, s, _, cfg) = Make();
        var (files, rec) = Build(ForkA);
        Install(s, files, rec);
        var env = cfg.Environments["dev"];
        File.WriteAllBytes(Path.Combine(env.GameData, ServerScripts.Pack), ScriptPack(
            ("archives/Skyrim - Misc.bsa/scripts/traplever.pex", "the game's lever, remade"),
            ("loose/MCMHelperScript.pex", "a mod's script")));
        GamemodeRelease(gh, "build-1", "// new gamemode\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");

        var log = s.Read(Path.Combine("data", $"deploy-{id}.log"));
        Assert.Contains("laid from another script pack or load order", log);
        Assert.Contains("2 game scripts", log);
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
        Assert.Contains("already the one the script pack lays out", s.Read(Path.Combine("data", $"deploy-{id2}.log")));
        Assert.Contains("reloaded with nobody dropped", (string)gh.Last(id2)!["description"]!);
    }

    [Fact]
    public async Task NoScriptPackOnTheBoxRefusesTheDeployment()
    {
        var (a, gh, s, _, cfg) = Make();
        File.Delete(Path.Combine(cfg.Environments["dev"].GameData, ServerScripts.Pack));
        GamemodeRelease(gh, "build-1", "// new gamemode\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,failure");
        Assert.Contains("no script pack", (string)gh.Last(id)!["description"]!);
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
        File.WriteAllBytes(Path.Combine(cfg.Environments["dev"].GameData, ServerScripts.Pack), ScriptPack(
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
