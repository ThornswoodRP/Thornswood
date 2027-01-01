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
/// WHAT. The scripts come from the script pack in two parts (scripts\mods\
/// New-ScriptPack.py, #4155): the base part, the game's own pinned archives,
/// papyrus-scripts-base.zip in the game archive store, which changes only
/// with the game build; and the collection part of the revision the
/// Release's commit records, papyrus-scripts-collection.zip in the box's
/// store of that revision (CollectionStore.ps1, scripts\), made from that
/// revision's own mods (#9908). Until 23 Dec 2026 they came from one pack,
/// made only on a PC with the game and sent by hand, so dev ran the pack of
/// 26 Oct through every revision since, without PapyrusUtil and five more
/// scripts the collection placed. Each part holds
/// archives\&lt;archive&gt;\&lt;path&gt; for each archive and loose\&lt;name&gt;.pex
/// for Data\Scripts; an archive in both is the collection's, as a mod's file
/// of a name takes the place of the game's. The folder is the one script per name
/// the game itself would load on the server's load order, picked the way
/// scripts\dev\Audit-PapyrusEvents.py's script_index picks it: the archives
/// in the order of the plugins they belong to (an archive is a plugin's when
/// its name is the plugin's, or the plugin's followed by " - "), a later one
/// winning, then the loose files over all of them. A stamp in the folder
/// names the two parts and the order it was laid from, so a deploy that
/// changes none of them leaves the folder alone.
///
/// The folder is &lt;data&gt;\game-scripts, beside the fork's own data\scripts,
/// which the engine reads first, so the fork's ActiveMagicEffect is still the
/// one used. A full install carries every file of the data folder its payload
/// did not bring (Install-ThornswoodServer.ps1, Carry), so the folder outlives
/// one.</summary>
public static class ServerScripts
{
    /// <summary>The base part in the game archive store (New-ScriptPack.py --base, BASE_PACK).</summary>
    public const string BasePack = "papyrus-scripts-base.zip";
    /// <summary>The collection part in the store of a revision
    /// (New-ScriptPack.py --collection, COLLECTION_PACK; CollectionStore.ps1).</summary>
    public const string CollectionPart = "papyrus-scripts-collection.zip";
    /// <summary>The folder of a revision's store that holds it.</summary>
    public const string StoreFolder = "scripts";
    /// <summary>The folder under the server's data folder.</summary>
    public const string Dir = "game-scripts";
    /// <summary>The stamp inside it.</summary>
    public const string Stamp = "thornswood-scripts.json";
    /// <summary>The engine's setting, which names folders relative to dataDir.</summary>
    public const string Setting = "scriptFolders";
    /// <summary>The way the folder is laid out. A change to Lay changes it,
    /// so every server lays its folder again.</summary>
    const int Rule = 2;

    /// <summary>The collection part of a revision, in the box's store of it.</summary>
    public static string PartIn(string storeRoot, string slug, int revision) =>
        Path.Combine(storeRoot, slug + "-" + revision, StoreFolder, CollectionPart);

    /// <summary>The collection script part a Dev service can stage. Check
    /// the bytes against both records (CollectionStore.ps1) even when no
    /// plugin changed. Take a private copy so a concurrent store replacement
    /// cannot change the zip between checking, stamping and laying it.</summary>
    internal static bool CopyPart(string storeRoot, ServerOrder.Collection record, string to)
    {
        var part = PartIn(storeRoot, record.Slug, record.Revision);
        try
        {
            using var store = JsonDocument.Parse(File.ReadAllText(Path.Combine(storeRoot, record.Slug + "-" + record.Revision, "store.json")));
            using var side = JsonDocument.Parse(File.ReadAllText(Path.ChangeExtension(part, ".json")));
            var index = store.RootElement;
            var meta = side.RootElement;
            if (index.GetProperty("version").GetInt32() < 3 || index.GetProperty("collection").GetString() != record.Slug ||
                index.GetProperty("revision").GetInt32() != record.Revision ||
                meta.GetProperty("part").GetString() != "collection" || meta.GetProperty("file").GetString() != CollectionPart ||
                meta.GetProperty("revision").GetInt32() != record.Revision) return false;
            var bytes = meta.GetProperty("bytes").GetInt64();
            if (bytes <= 0 || new FileInfo(part).Length != bytes) return false;
            Files.Copy(part, to);
            var sha = ReleaseFetch.FileSha256(to);
            return new FileInfo(to).Length == bytes &&
                sha.Equals(meta.GetProperty("sha256").GetString(), StringComparison.OrdinalIgnoreCase) &&
                sha.Equals(index.GetProperty("scripts").GetProperty("sha256").GetString(), StringComparison.OrdinalIgnoreCase);
        }
        catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException or JsonException or
            KeyNotFoundException or InvalidOperationException or FormatException) { return false; }
    }

    /// <summary>The data folder a server's settings name.</summary>
    public static string DataDir(string root, JsonNode settings)
    {
        var d = settings["dataDir"]?.GetValue<string>() ?? "data";
        return Path.IsPathRooted(d) ? d : Path.Combine(root, d);
    }

    /// <summary>The stamp a folder laid from these parts on this order carries.</summary>
    public static string Want(IReadOnlyList<string> packs, IReadOnlyList<string> order)
    {
        var sums = new JsonArray();
        foreach (var pack in packs)
            using (var f = File.OpenRead(pack)) sums.Add(Convert.ToHexStringLower(SHA256.HashData(f)));
        var o = new JsonObject
        {
            ["rule"] = Rule,
            ["packs"] = sums,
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
    /// the parts, in order, on the load order, with the stamp want. An archive
    /// two parts hold is the later part's, all of it; a loose script of a
    /// later part wins too. Returns how many scripts it wrote. Parts that hold
    /// no script lay nothing and say so: every Skyrim load order carries
    /// thousands (Skyrim - Misc.bsa alone).</summary>
    public static int Lay(IReadOnlyList<string> packs, IReadOnlyList<string> order, string dir, string want)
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

        var opened = new List<ZipArchive>();
        try
        {
            // Each archive's scripts from the last part that holds it, and each
            // loose script from the last part that has it.
            var byArchive = new Dictionary<string, List<(int rank, string low, ZipArchiveEntry e, string name)>>(StringComparer.Ordinal);
            var looseBy = new Dictionary<string, (string file, ZipArchiveEntry e)>(StringComparer.Ordinal);
            foreach (var pack in packs)
            {
                var za = ZipFile.OpenRead(pack);
                opened.Add(za);
                var mine = new Dictionary<string, List<(int rank, string low, ZipArchiveEntry e, string name)>>(StringComparer.Ordinal);
                foreach (var ze in za.Entries)
                {
                    if (ze.FullName.EndsWith('/')) continue;
                    var parts = ze.FullName.Split('/');
                    if (parts[0] == "archives" && parts.Length >= 4 && parts[1].EndsWith(".bsa", StringComparison.OrdinalIgnoreCase))
                    {
                        var file = parts[^1].ToLowerInvariant();
                        var low = parts[1].ToLowerInvariant();
                        if (!mine.TryGetValue(low, out var list)) mine[low] = list = [];
                        if (file.EndsWith(".pex", StringComparison.Ordinal))
                            list.Add((RankOf(parts[1]), low, ze, file[..^4]));
                    }
                    else if (parts[0] == "loose" && parts.Length == 2 && parts[1].EndsWith(".pex", StringComparison.OrdinalIgnoreCase))
                        looseBy[parts[1].ToLowerInvariant()] = (parts[1], ze);
                }
                foreach (var (low, list) in mine) byArchive[low] = list;
            }
            var archived = byArchive.Values.SelectMany(l => l).ToList();
            var loose = looseBy.Values.ToList();
            // script_index: archives by (rank, name) with a later one winning,
            // the loose files by name over all of them.
            var pick = new Dictionary<string, ZipArchiveEntry>(StringComparer.Ordinal);
            foreach (var a in archived.OrderBy(a => a.rank).ThenBy(a => a.low, StringComparer.Ordinal)) pick[a.name] = a.e;
            foreach (var l in loose.OrderBy(l => l.file, StringComparer.Ordinal)) pick[l.file[..^4].ToLowerInvariant()] = l.e;
            if (pick.Count == 0) throw new InvalidDataException($"{string.Join(" and ", packs)} hold no script, and every Skyrim load order carries thousands");

            Directory.CreateDirectory(dir);
            foreach (var (name, ze) in pick)
            {
                if (name.IndexOfAny(['/', '\\', ':']) >= 0 || name is "" or "." or "..") throw new InvalidDataException($"the script pack names a script {name}, which is not a file name");
                using var s = ze.Open();
                using var f = new FileStream(Path.Combine(dir, name + ".pex"), FileMode.CreateNew, FileAccess.Write, FileShare.None);
                s.CopyTo(f);
            }
            File.WriteAllText(Path.Combine(dir, Stamp), want, new UTF8Encoding(false));
            return pick.Count;
        }
        finally { foreach (var za in opened) za.Dispose(); }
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
    /// order it runs after this deploy (order), from the base part in
    /// gameData and the collection part of the Release's revision (part).
    /// settingsFrom is the server-settings.json the deploy puts in, the
    /// server's own when it puts in none; a new one with the folder named is
    /// written in stage when that one does not name it. Nothing to put in is
    /// a Move of nulls.</summary>
    public static Move Stage(string root, IReadOnlyList<string> order, string gameData, string part, int revision, string settingsFrom, string stage, Action<string> log)
    {
        var basePack = Path.Combine(gameData, BasePack);
        if (!File.Exists(basePack))
            throw new InvalidDataException($"the box has no base part of the script pack at {basePack}, so the server would run none of the game's own scripts (New-ScriptPack.py --base makes it on a PC with the game, and scripts\\mods\\Send-GameArchives.ps1 -ScriptPack sends it)");
        if (!File.Exists(part))
            throw new InvalidDataException($"the box's store of collection revision {revision} has no script part at {part}, so the server would run none of that revision's mods' scripts (the box's content build of the Release's commit fills the store, scripts\\deploy\\CollectionStore.ps1)");
        string[] packs = [basePack, part];
        var settings = JsonNode.Parse(File.ReadAllText(settingsFrom).TrimStart('﻿'))
            ?? throw new InvalidDataException("the server's server-settings.json is empty");
        var at = Path.Combine(DataDir(root, JsonNode.Parse(File.ReadAllText(Path.Combine(root, ServerOrder.Settings)).TrimStart('﻿'))
            ?? throw new InvalidDataException("the server's server-settings.json is empty")), Dir);
        var want = Want(packs, order);
        string? folder = null;
        var count = 0;
        if (Has(at) == want) log($"scripts: {Dir} is already the one the game's scripts and revision {revision}'s lay out on this load order");
        else
        {
            folder = Path.Combine(stage, Dir);
            if (Directory.Exists(folder)) Directory.Delete(folder, true);
            count = Lay(packs, order, folder, want);
            log(Has(at) == "" ? $"scripts: the server has no {Dir}, so the {count} scripts the game loads on its {order.Count} plugins, with collection revision {revision}'s, go in with a restart"
                              : $"scripts: {Dir} was laid from other scripts or another load order, so the {count} scripts the game loads on its {order.Count} plugins, with collection revision {revision}'s, go in with a restart");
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
