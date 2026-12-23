#nullable enable
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Thornswood.DeployAgent;

/// <summary>The game's and the mods' compiled scripts a game server runs
/// (Thornswood #5035, #8189).
///
/// WHY. The server's script storage held its built in scripts and its own
/// data\scripts, and nothing else: on the dev server, the three days to 6 Dec
/// 2026 logged 923 "Script '...' not found in the script storage" lines for
/// 45 of Skyrim's own scripts, because no server was given the game's
/// scripts. The fork reads them from the folders its "scriptFolders" setting
/// names (skymp #267); this lays that folder out and names it.
///
/// WHAT. The box keeps every script of the collection in its script pack,
/// papyrus-scripts.zip in the game archive store (scripts\mods\
/// New-ScriptPack.py): archives\&lt;archive&gt;\&lt;path&gt; for each archive and
/// loose\&lt;name&gt;.pex for Data\Scripts. The folder is the one script per name
/// the game itself would load on the server's load order, picked the way
/// scripts\dev\Audit-PapyrusEvents.py's script_index picks it: the archives
/// in the order of the plugins they belong to (an archive is a plugin's when
/// its name is the plugin's, or the plugin's followed by " - "), a later one
/// winning, then the loose files over all of them. A stamp in the folder
/// names the pack and the order it was laid from, so a deploy that changes
/// neither leaves the folder alone.
///
/// The folder is &lt;data&gt;\game-scripts, beside the fork's own data\scripts,
/// which the engine reads first, so the fork's ActiveMagicEffect is still the
/// one used. A full install carries every file of the data folder its payload
/// did not bring (Install-ThornswoodServer.ps1, Carry), so the folder outlives
/// one.</summary>
public static class ServerScripts
{
    /// <summary>The script pack in the game archive store (New-ScriptPack.py, PACK).</summary>
    public const string Pack = "papyrus-scripts.zip";
    /// <summary>The folder under the server's data folder.</summary>
    public const string Dir = "game-scripts";
    /// <summary>The stamp inside it.</summary>
    public const string Stamp = "thornswood-scripts.json";
    /// <summary>The engine's setting, which names folders relative to dataDir.</summary>
    public const string Setting = "scriptFolders";
    /// <summary>The way the folder is laid out. A change to Lay changes it,
    /// so every server lays its folder again.</summary>
    const int Rule = 1;

    /// <summary>The data folder a server's settings name.</summary>
    public static string DataDir(string root, JsonNode settings)
    {
        var d = settings["dataDir"]?.GetValue<string>() ?? "data";
        return Path.IsPathRooted(d) ? d : Path.Combine(root, d);
    }

    /// <summary>The stamp a folder laid from this pack on this order carries.</summary>
    public static string Want(string pack, IReadOnlyList<string> order)
    {
        string sum;
        using (var f = File.OpenRead(pack)) sum = Convert.ToHexStringLower(SHA256.HashData(f));
        var o = new JsonObject
        {
            ["rule"] = Rule,
            ["pack"] = sum,
            ["order"] = new JsonArray(order.Select(e => (JsonNode)ServerOrder.NameOf(e)).ToArray()),
        };
        return o.ToJsonString();
    }

    /// <summary>The stamp of the folder a server has, "" when it has none.</summary>
    public static string Has(string dir)
    {
        var at = Path.Combine(dir, Stamp);
        return File.Exists(at) ? File.ReadAllText(at) : "";
    }

    /// <summary>Whether a server's settings name the folder, and only it.</summary>
    public static bool Named(JsonNode settings) =>
        settings[Setting] is JsonArray a && a.Count == 1 && a[0] is JsonValue v && v.TryGetValue<string>(out var s) && s == Dir;

    /// <summary>Lays the folder out in dir, which must not be there yet, from
    /// the pack on the order, with the stamp want. Returns how many scripts
    /// it wrote. A pack that holds no script lays nothing and says so: every
    /// Skyrim load order carries thousands (Skyrim - Misc.bsa alone).</summary>
    public static int Lay(string pack, IReadOnlyList<string> order, string dir, string want)
    {
        var stems = order.Select(e => Path.GetFileNameWithoutExtension(ServerOrder.NameOf(e)).ToLowerInvariant()).ToList();
        int RankOf(string archive)
        {
            var stem = archive[..^4].ToLowerInvariant();
            var rank = -1;
            for (var i = 0; i < stems.Count; i++)
                if (stem == stems[i] || stem.StartsWith(stems[i] + " - ", StringComparison.Ordinal)) rank = i;
            return rank;
        }

        using var za = ZipFile.OpenRead(pack);
        var archived = new List<(int rank, string low, ZipArchiveEntry e, string name)>();
        var loose = new List<(string file, ZipArchiveEntry e)>();
        foreach (var ze in za.Entries)
        {
            if (ze.FullName.EndsWith('/')) continue;
            var parts = ze.FullName.Split('/');
            if (parts[0] == "archives" && parts.Length >= 4 && parts[1].EndsWith(".bsa", StringComparison.OrdinalIgnoreCase))
            {
                var file = parts[^1].ToLowerInvariant();
                if (file.EndsWith(".pex", StringComparison.Ordinal))
                    archived.Add((RankOf(parts[1]), parts[1].ToLowerInvariant(), ze, file[..^4]));
            }
            else if (parts[0] == "loose" && parts.Length == 2 && parts[1].EndsWith(".pex", StringComparison.OrdinalIgnoreCase))
                loose.Add((parts[1], ze));
        }
        // script_index: archives by (rank, name) with a later one winning,
        // the loose files by name over all of them.
        var pick = new Dictionary<string, ZipArchiveEntry>(StringComparer.Ordinal);
        foreach (var a in archived.OrderBy(a => a.rank).ThenBy(a => a.low, StringComparer.Ordinal)) pick[a.name] = a.e;
        foreach (var l in loose.OrderBy(l => l.file, StringComparer.Ordinal)) pick[l.file[..^4].ToLowerInvariant()] = l.e;
        if (pick.Count == 0) throw new InvalidDataException($"{pack} holds no script, and every Skyrim load order carries thousands");

        Directory.CreateDirectory(dir);
        foreach (var (name, ze) in pick)
        {
            if (name.IndexOfAny(['/', '\\', ':']) >= 0 || name is "" or "." or "..") throw new InvalidDataException($"{pack} names a script {name}, which is not a file name");
            using var s = ze.Open();
            using var f = new FileStream(Path.Combine(dir, name + ".pex"), FileMode.CreateNew, FileAccess.Write, FileShare.None);
            s.CopyTo(f);
        }
        File.WriteAllText(Path.Combine(dir, Stamp), want, new UTF8Encoding(false));
        return pick.Count;
    }

    /// <summary>A copy of a laid folder: its scripts and its stamp.</summary>
    public static void CopyDir(string from, string to)
    {
        Directory.CreateDirectory(to);
        foreach (var f in Directory.EnumerateFiles(from)) Files.Copy(f, Path.Combine(to, Path.GetFileName(f)));
    }

    /// <summary>What a deploy puts in for the scripts: the folder laid in a
    /// stage of its own, when the server's is not the one its pack and order
    /// make, and the settings with the folder named, when they do not name it.</summary>
    public sealed record Move(string? Folder, string? Settings, int Count);

    /// <summary>Works out what a server needs for its scripts on the load
    /// order it runs after this deploy (order), from the pack in gameData.
    /// settingsFrom is the server-settings.json the deploy puts in, the
    /// server's own when it puts in none; a new one with the folder named is
    /// written in stage when that one does not name it. Nothing to put in is
    /// a Move of nulls.</summary>
    public static Move Stage(string root, IReadOnlyList<string> order, string gameData, string settingsFrom, string stage, Action<string> log)
    {
        var pack = Path.Combine(gameData, Pack);
        if (!File.Exists(pack))
            throw new InvalidDataException($"the box has no script pack at {pack}, so the server would run no game script (scripts\\mods\\Send-GameArchives.ps1 sends it)");
        var settings = JsonNode.Parse(File.ReadAllText(settingsFrom).TrimStart('﻿'))
            ?? throw new InvalidDataException("the server's server-settings.json is empty");
        var at = Path.Combine(DataDir(root, JsonNode.Parse(File.ReadAllText(Path.Combine(root, ServerOrder.Settings)).TrimStart('﻿'))
            ?? throw new InvalidDataException("the server's server-settings.json is empty")), Dir);
        var want = Want(pack, order);
        string? folder = null;
        var count = 0;
        if (Has(at) == want) log($"scripts: {Dir} is already the one the script pack lays out on this load order");
        else
        {
            folder = Path.Combine(stage, Dir);
            if (Directory.Exists(folder)) Directory.Delete(folder, true);
            count = Lay(pack, order, folder, want);
            log(Has(at) == "" ? $"scripts: the server has no {Dir}, so the {count} scripts the game loads on its {order.Count} plugins go in with a restart"
                              : $"scripts: {Dir} was laid from another script pack or load order, so the {count} scripts the game loads on its {order.Count} plugins go in with a restart");
        }
        string? staged = null;
        if (!Named(settings))
        {
            settings[Setting] = new JsonArray(Dir);
            staged = Path.Combine(stage, ServerOrder.Settings);
            Directory.CreateDirectory(stage);
            Files.WriteWhole(staged, JsonSerializer.SerializeToUtf8Bytes(settings, new JsonSerializerOptions { WriteIndented = true }));
            log($"scripts: the server's settings do not name {Dir} in {Setting}, so the settings go in naming it");
        }
        return new Move(folder, staged, count);
    }
}
