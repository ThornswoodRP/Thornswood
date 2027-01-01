#nullable enable
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Thornswood.DeployAgent;

/// <summary>The load order a Release's gamemode runs on, put on the server
/// with the Release (#6209).
///
/// WHY. Since #6182 the NPC catalogue is a table the box's content build
/// writes (NPC_POPULATION_DATA), and since 13 Nov 2026 the box builds it, the
/// Last plugin's recipe and every other table against the load order the
/// commit's collection record names (ContentPaths.ps1,
/// Get-ThornswoodContentOrder), moved to that record's revision. The
/// gamemode starts no NPC runtime on a server whose loadOrder is not the
/// catalogue's plugin list, name for name (npc-server-startup.ts, "Merchant
/// catalogue does not match the installed load order"). On 15 Nov 2026
/// build-1.3.72 was the first Release whose catalogue came from the box: it
/// names collection revision 8's 107 plugins, Improved Eyes Skyrim.esp among
/// them, and dev ran revision 7's 106, so the bot pass refused it at
/// merchants (Deployment 7810823306) and every dev launcher already had its
/// files.
///
/// WHAT. The order is the plugin list of the Release's own catalogue, the
/// one list the gamemode holds the server to. When the server's order is
/// another, the new order goes in with the Release, in the same stop, swap
/// and start as its plugins (Server.ApplyServerBuild), and the bot pass runs
/// on it first. A plugin the order adds is the collection's, at the bytes
/// the Release commit's records/collection-plugins.json names: on the server
/// already, or copied from the box's store of that revision
/// (CollectionStore.ps1 fills it, C:\Thornswood-Deploys\collection). A
/// plugin the order leaves out goes only when the Release commit's
/// records/collection-dropped.json names it for the revision that commit's
/// record is, with why its forms can go, the same rule the gate's
/// Deploy-DevGamemode -LoadOrder -FromRecord and Deploy-Server hold to
/// (Test-ThornswoodLoadOrderDrop). Any other is refused. Before 27 Nov 2026
/// every drop was refused here, so the first Release of a revision that took
/// a plugin out (13, without McmRecorder.esp) could reach neither server.
///
/// Both Dev and Main check the bytes of plugins the order keeps against the
/// Release's records (Stale, #9605 and #10491).</summary>
public static class ServerOrder
{
    /// <summary>The catalogue table in the Release's gamemode-tables.zip.</summary>
    public const string Table = "NPC_POPULATION_DATA.json";
    /// <summary>The collection record a plugin the order adds is held to.</summary>
    public const string Record = "records/collection-plugins.json";
    public const string Settings = "server-settings.json";
    /// <summary>The plugins a collection revision takes out, and why.</summary>
    public const string DroppedRecord = "records/collection-dropped.json";
    /// <summary>The Skyrim.ccc plugins the servers load (docs/LOAD-ORDER-MOVE.md):
    /// files of Skyrim itself, which no collection store holds.</summary>
    public const string CreationRecord = "records/creation-plugins.json";
    /// <summary>The game's own bytes, which holds a Skyrim.ccc plugin's archive.</summary>
    public const string SkyrimFiles = "records/skyrim-files.json";
    /// <summary>The folder of the box's game archive store (OnBox.ps1,
    /// $ThornswoodCreationFolder) Send-GameArchives.ps1 puts them in.</summary>
    public const string CreationFolder = "Creation";
    /// <summary>The creation settings of a commit, whose "hall" is where a
    /// new character first stands.</summary>
    public const string Chargen = "game/data/chargen.json";

    /// <summary>Where a new character first stands: a cell by its own id and
    /// its plugin, the spot in it and the way they face.</summary>
    public sealed record Start(uint Cell, string Plugin, double[] Pos, double AngleZ);

    /// <summary>The Release commit's hall, or null when it has no
    /// game/data/chargen.json (null). Throws InvalidDataException when the
    /// file names no hall.</summary>
    public static Start? ReadStart(byte[]? chargen)
    {
        if (chargen == null) return null;
        using var d = JsonDocument.Parse(chargen);
        if (d.RootElement.ValueKind == JsonValueKind.Object && d.RootElement.TryGetProperty("hall", out var h) && h.ValueKind == JsonValueKind.Object &&
            h.TryGetProperty("desc", out var dv) && dv.ValueKind == JsonValueKind.String &&
            h.TryGetProperty("pos", out var pv) && Three(pv) is { } pos && h.TryGetProperty("rot", out var rv) && Three(rv) is { } rot)
        {
            var m = System.Text.RegularExpressions.Regex.Match(dv.GetString() ?? "", @"^([0-9a-fA-F]{1,6}):([^/\\:]+)$");
            if (m.Success) return new Start(Convert.ToUInt32(m.Groups[1].Value, 16), m.Groups[2].Value, pos, rot[2]);
        }
        throw new InvalidDataException($"{Chargen} names no hall, so where a new character first stands is not known");

        static double[]? Three(JsonElement e) =>
            e.ValueKind == JsonValueKind.Array && e.GetArrayLength() == 3 && e.EnumerateArray().All(x => x.ValueKind == JsonValueKind.Number)
                ? e.EnumerateArray().Select(x => x.GetDouble()).ToArray() : null;
    }

    /// <summary>Whether the plugin file is light, by the rule the engine and
    /// the game use: an .esl name, or 0x200 in the TES4 record's flags.</summary>
    static bool IsLight(string path)
    {
        if (path.EndsWith(".esl", StringComparison.OrdinalIgnoreCase)) return true;
        var b = new byte[12];
        if (!File.Exists(path)) throw new InvalidDataException($"{path} is not there, so whether it is a light plugin cannot be read");
        using (var f = Files.OpenShared(path))
            if (f.ReadAtLeast(b, 12, false) < 12 || !b.AsSpan(0, 4).SequenceEqual("TES4"u8))
                throw new InvalidDataException($"{path} is not a plugin (no TES4 header), so whether it is light cannot be read");
        return (BitConverter.ToUInt32(b, 8) & 0x200) != 0;
    }

    /// <summary>One file of Skyrim's own: its name, size and hash, a sha256
    /// when Sha256 and a sha1 otherwise.</summary>
    public sealed record GameFile(string Name, long Size, string Hash, bool Sha256);

    /// <summary>A Skyrim.ccc plugin the record names, held to the record's
    /// sha256, and the archive of the same name records/skyrim-files.json
    /// holds, to its sha1, or null when there is none.</summary>
    public sealed record Creation(GameFile Plugin, GameFile? Archive);

    /// <summary>The Release commit's Skyrim.ccc plugins by name: none when it
    /// has no records/creation-plugins.json (null) or that names none. Throws
    /// InvalidDataException when the record is not one, or names a plugin
    /// records/skyrim-files.json does not give the same bytes.</summary>
    public static Dictionary<string, Creation> ReadCreation(byte[]? creation, byte[]? skyrimFiles)
    {
        var o = new Dictionary<string, Creation>(StringComparer.OrdinalIgnoreCase);
        if (creation == null) return o;
        using var d = JsonDocument.Parse(creation);
        var r = d.RootElement;
        if (r.ValueKind != JsonValueKind.Object || !r.TryGetProperty("version", out var v) || v.ValueKind != JsonValueKind.Number || v.GetInt32() != 1)
            throw new InvalidDataException($"{CreationRecord} is not a version 1 record");
        if (!r.TryGetProperty("plugins", out var ps) || ps.ValueKind != JsonValueKind.Array) throw new InvalidDataException($"{CreationRecord} has no plugins list");
        if (ps.GetArrayLength() == 0) return o;
        if (skyrimFiles == null) throw new InvalidDataException($"{CreationRecord} names a plugin, and the Release commit has no {SkyrimFiles} to hold its archive to");
        using var fd = JsonDocument.Parse(skyrimFiles);
        if (!fd.RootElement.TryGetProperty("files", out var files) || files.ValueKind != JsonValueKind.Object) throw new InvalidDataException($"{SkyrimFiles} has no files");
        foreach (var p in ps.EnumerateArray())
        {
            string S(string k) => p.TryGetProperty(k, out var x) && x.ValueKind == JsonValueKind.String ? (x.GetString() ?? "") : "";
            var name = S("name");
            var size = p.TryGetProperty("size", out var sv) && sv.ValueKind == JsonValueKind.Number ? sv.GetInt64() : -1;
            var sha256 = S("sha256").ToLowerInvariant();
            var sha1 = S("sha1").ToLowerInvariant();
            if (!System.Text.RegularExpressions.Regex.IsMatch(name, @"^cc[a-z]{3}sse\d{3}-[A-Za-z0-9_-]+\.es[ml]$", System.Text.RegularExpressions.RegexOptions.IgnoreCase) ||
                size <= 0 || !System.Text.RegularExpressions.Regex.IsMatch(sha256, "^[0-9a-f]{64}$") || !System.Text.RegularExpressions.Regex.IsMatch(sha1, "^[0-9a-f]{40}$"))
                throw new InvalidDataException($"{CreationRecord} has a row without a Creation Club plugin's name, a size, a sha256 and a sha1");
            GameFile? Of(string file) =>
                files.TryGetProperty("Data\\" + file, out var f) && f.ValueKind == JsonValueKind.Object &&
                f.TryGetProperty("bytes", out var b) && b.ValueKind == JsonValueKind.Number && f.TryGetProperty("sha1", out var h) && h.ValueKind == JsonValueKind.String
                    ? new GameFile(file, b.GetInt64(), (h.GetString() ?? "").ToLowerInvariant(), false) : null;
            var game = Of(name);
            if (game == null || game.Size != size || game.Hash != sha1)
                throw new InvalidDataException($"{CreationRecord} gives {name} other bytes than {SkyrimFiles} does");
            var archive = Of(Path.GetFileNameWithoutExtension(name) + ".bsa");
            if (!o.TryAdd(name, new Creation(new GameFile(name, size, sha256, true), archive))) throw new InvalidDataException($"{CreationRecord} names {name} twice");
        }
        return o;
    }

    /// <summary>The names of the game's own files in its Data folder, by the
    /// Release commit's records/skyrim-files.json; none when the commit has no
    /// such file (null).</summary>
    public static HashSet<string> ReadGameOwn(byte[]? skyrimFiles)
    {
        var o = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (skyrimFiles == null) return o;
        using var d = JsonDocument.Parse(skyrimFiles);
        if (d.RootElement.ValueKind != JsonValueKind.Object || !d.RootElement.TryGetProperty("files", out var files) || files.ValueKind != JsonValueKind.Object)
            throw new InvalidDataException($"{SkyrimFiles} has no files");
        const string data = "Data\\";
        foreach (var f in files.EnumerateObject())
            if (f.Name.StartsWith(data, StringComparison.OrdinalIgnoreCase)) o.Add(f.Name[data.Length..]);
        return o;
    }

    /// <summary>The order the Release's tables name, or null when they carry
    /// no catalogue (a Release from before #6182 had it in gamemode.js, made
    /// from the committed order the server already ran).</summary>
    public static List<string>? Of(string tablesZip)
    {
        using var z = ZipFile.OpenRead(tablesZip);
        var e = z.GetEntry(Table);
        if (e == null) return null;
        using var s = e.Open();
        using var d = JsonDocument.Parse(s);
        if (d.RootElement.ValueKind != JsonValueKind.Object || !d.RootElement.TryGetProperty("plugins", out var p) || p.ValueKind != JsonValueKind.Array)
            throw new InvalidDataException($"the Release's {Table} has no plugins list");
        var o = new List<string>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var x in p.EnumerateArray())
        {
            var n = x.ValueKind == JsonValueKind.String ? x.GetString() ?? "" : "";
            if (n == "" || n.IndexOfAny(['/', '\\', ':']) >= 0 || n is "." or "..")
                throw new InvalidDataException($"the Release's {Table} names a plugin that is not a file name: \"{n}\"");
            if (!seen.Add(n)) throw new InvalidDataException($"the Release's {Table} names {n} twice");
            o.Add(n);
        }
        if (o.Count == 0) throw new InvalidDataException($"the Release's {Table} names no plugin");
        return o;
    }

    /// <summary>A plugin's file name, from a loadOrder entry ("C:/Server/plugins/X.esp", "X.esp").</summary>
    public static string NameOf(string entry) => entry.Replace('\\', '/').TrimEnd('/').Split('/')[^1];

    /// <summary>The loadOrder entries of a server's settings, as written.</summary>
    public static List<string> Entries(JsonNode settings) =>
        settings["loadOrder"] is JsonArray lo ? lo.Select(x => x?.GetValue<string>() ?? "").ToList() : new();

    /// <summary>One row of the collection record: a plugin's size and sha256.</summary>
    public sealed record Row(long Size, string Sha256);

    /// <summary>The collection record's collection, revision and rows by name.</summary>
    public sealed record Collection(string Slug, int Revision, Dictionary<string, Row> Rows);

    public static Collection ReadRecord(byte[] record)
    {
        using var d = JsonDocument.Parse(record);
        var r = d.RootElement;
        var slug = r.TryGetProperty("collection", out var c) && c.ValueKind == JsonValueKind.String ? c.GetString() ?? "" : "";
        var rev = r.TryGetProperty("revision", out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var n) ? n : 0;
        if (!System.Text.RegularExpressions.Regex.IsMatch(slug, "^[a-z0-9]+$") || rev < 1)
            throw new InvalidDataException($"{Record} names no collection and revision");
        if (!r.TryGetProperty("plugins", out var ps) || ps.ValueKind != JsonValueKind.Array) throw new InvalidDataException($"{Record} has no plugins list");
        var rows = new Dictionary<string, Row>(StringComparer.OrdinalIgnoreCase);
        foreach (var p in ps.EnumerateArray())
        {
            var name = p.TryGetProperty("name", out var nv) ? nv.GetString() ?? "" : "";
            var size = p.TryGetProperty("size", out var sv) && sv.ValueKind == JsonValueKind.Number ? sv.GetInt64() : -1;
            var sha = p.TryGetProperty("sha256", out var hv) ? (hv.GetString() ?? "").ToLowerInvariant() : "";
            if (name == "" || size < 0 || !System.Text.RegularExpressions.Regex.IsMatch(sha, "^[0-9a-f]{64}$"))
                throw new InvalidDataException($"{Record} has a row without a name, a size and a sha256");
            if (!rows.TryAdd(name, new Row(size, sha))) throw new InvalidDataException($"{Record} lists {name} twice");
        }
        return new Collection(slug, rev, rows);
    }

    /// <summary>The plugins the Release commit's records/collection-dropped.json
    /// lets a server stop loading: those it names, each with why, when it is
    /// for the collection and revision of that commit's record, and none when
    /// it is for another revision or there is no such file (null).</summary>
    public static HashSet<string> MayDrop(byte[]? dropped, Collection record)
    {
        var o = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (dropped == null) return o;
        using var d = JsonDocument.Parse(dropped);
        var r = d.RootElement;
        if (r.ValueKind != JsonValueKind.Object) throw new InvalidDataException($"{DroppedRecord} is not an object");
        var slug = r.TryGetProperty("collection", out var c) && c.ValueKind == JsonValueKind.String ? c.GetString() ?? "" : "";
        var rev = r.TryGetProperty("revision", out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var n) ? n : 0;
        if (slug != record.Slug || rev != record.Revision) return o;
        if (!r.TryGetProperty("dropped", out var ds) || ds.ValueKind != JsonValueKind.Array) throw new InvalidDataException($"{DroppedRecord} has no dropped list");
        foreach (var x in ds.EnumerateArray())
        {
            var name = x.ValueKind == JsonValueKind.Object && x.TryGetProperty("name", out var nv) && nv.ValueKind == JsonValueKind.String ? nv.GetString() ?? "" : "";
            var why = x.ValueKind == JsonValueKind.Object && x.TryGetProperty("why", out var wv) && wv.ValueKind == JsonValueKind.String ? wv.GetString() ?? "" : "";
            if (name == "" || name.IndexOfAny(['/', '\\', ':']) >= 0 || name is "." or ".." || why.Trim() == "")
                throw new InvalidDataException($"{DroppedRecord} has a row without a plugin's file name and why it can go");
            o.Add(name);
        }
        return o;
    }

    static readonly System.Text.RegularExpressions.Regex Desc = new(@"^([0-9a-f]{1,8}):([A-Za-z0-9_.-]+\.es[mpl])$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

    /// <summary>The plugin a descriptor ("13f598:WindhelmSSE.esp") names.</summary>
    public static string PluginOf(string desc) => Desc.Match(desc) is { Success: true } m ? m.Groups[2].Value : "";

    /// <summary>The items a revision's dropped rows swap for kept ones (#9569):
    /// a row's "becomes" maps an item of that row's plugin to one of a plugin
    /// the revision keeps. Patrick, 27 Dec 2026: "just the clean water
    /// exchange". Rows of another revision, or none, swap nothing. ONE SHOT:
    /// this goes once Dev and Main have both run the swap.</summary>
    public static Dictionary<string, string> Becomes(byte[]? dropped, Collection record)
    {
        var o = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        if (dropped == null) return o;
        var going = MayDrop(dropped, record);
        if (going.Count == 0) return o;
        using var d = JsonDocument.Parse(dropped);
        foreach (var x in d.RootElement.GetProperty("dropped").EnumerateArray().Where(r => r.TryGetProperty("becomes", out _)))
        {
            var b = x.GetProperty("becomes");
            var name = x.GetProperty("name").GetString() ?? "";
            if (b.ValueKind != JsonValueKind.Object) throw new InvalidDataException($"{DroppedRecord}: {name}'s becomes is not an object of item to item");
            foreach (var p in b.EnumerateObject())
            {
                var to = p.Value.ValueKind == JsonValueKind.String ? p.Value.GetString() ?? "" : "";
                if (!PluginOf(p.Name).Equals(name, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException($"{DroppedRecord}: {name}'s becomes swaps {p.Name}, which is not an item of {name}");
                var keeps = PluginOf(to);
                if (keeps == "" || going.Contains(keeps))
                    throw new InvalidDataException($"{DroppedRecord}: {name}'s becomes swaps {p.Name} for \"{to}\", which is not an item of a plugin the revision keeps");
                o[p.Name] = to;
            }
        }
        return o;
    }

    /// <summary>The order a commit records for the servers, which its content
    /// build moves to that commit's collection record.</summary>
    public const string OrderRecord = "records/load-order.json";

    /// <summary>The plugins a commit's records name for the servers' order:
    /// its records/load-order.json's and its collection record's.</summary>
    public static HashSet<string> Named(byte[] orderRecord, byte[] collection)
    {
        using var d = JsonDocument.Parse(orderRecord);
        if (d.RootElement.ValueKind != JsonValueKind.Object || !d.RootElement.TryGetProperty("loadOrder", out var lo) || lo.ValueKind != JsonValueKind.Array || lo.GetArrayLength() == 0)
            throw new InvalidDataException($"{OrderRecord} has no load order");
        var o = new HashSet<string>(ReadRecord(collection).Rows.Keys, StringComparer.OrdinalIgnoreCase);
        foreach (var x in lo.EnumerateArray())
            o.Add(x.ValueKind == JsonValueKind.String ? x.GetString() ?? "" : throw new InvalidDataException($"{OrderRecord} names a plugin that is not a string"));
        return o;
    }

    /// <summary>What a move puts in: Files, by their path under the server's
    /// root (server-settings.json with the new loadOrder, and plugins/X for
    /// each plugin copied from the store), to the staged file; Entries, the
    /// new loadOrder as written; Added and the store it read.</summary>
    /// <summary>Forgotten are the plugins this order puts into forgetPlugins for
    /// the first time on this server (#9569): the Deployment that does it is the
    /// one that swaps their items (Becomes) while the server is stopped.</summary>
    public sealed record Move(Dictionary<string, string> Files, List<string> Entries, List<string> Added, string Store, List<string>? Forgotten = null);

    /// <summary>Whether the server's order is the one wanted, name for name,
    /// in the same order; the gamemode compares the same way.</summary>
    public static bool Same(IReadOnlyList<string> entries, IReadOnlyList<string> want) =>
        entries.Count == want.Count && entries.Select(NameOf).SequenceEqual(want, StringComparer.Ordinal);

    /// <summary>The plugins the server loads that want leaves out.</summary>
    public static List<string> Dropped(IReadOnlyList<string> entries, IReadOnlyList<string> want)
    {
        var w = new HashSet<string>(want, StringComparer.OrdinalIgnoreCase);
        return entries.Select(NameOf).Where(n => !w.Contains(n)).ToList();
    }

    /// <summary>Plugins listed in both orders whose file in the server's
    /// plugins folder is missing or differs from the Release's records.
    /// The name can stay the same (#9605): a new collection revision can
    /// change a plugin and leave the order as it was. Until 27 Dec 2026 only
    /// the gate's Deploy-DevGamemode, run after a dev Deployment was in, sent
    /// those. ours are the Release's own plugins, which ServerPlugins holds.
    /// game are the game's own files (ReadGameOwn), which the record lists too
    /// and no store holds: one of them is left as it is and said. Any other
    /// is changed whether the store has it or not, so a store that lost it
    /// stops the Deployment (Stage) and never passes for a game file.</summary>
    public static List<string> Stale(string root, IReadOnlyList<string> entries, IReadOnlyList<string> want, Collection record, string storeRoot, IReadOnlyCollection<string> ours, IReadOnlyDictionary<string, Creation> creation, IReadOnlySet<string> game, Action<string> log)
    {
        var plugins = Path.Combine(root, ServerPlugins.Dir);
        var store = Path.Combine(storeRoot, record.Slug + "-" + record.Revision);
        var loads = entries.ToLookup(NameOf, e => e.Replace('\\', '/'), StringComparer.OrdinalIgnoreCase);
        var o = new List<string>();
        foreach (var n in want)
        {
            if (!loads.Contains(n) || ours.Contains(n, StringComparer.OrdinalIgnoreCase)) continue;
            var on = Path.Combine(plugins, n);
            // Stage writes to this path and keeps the existing entry. A bare
            // name loads from dataDir instead. A missing file here is only
            // ours to restore when the entry actually points here (#9605).
            if (!File.Exists(on))
            {
                if (!loads[n].Contains(on.Replace('\\', '/'), StringComparer.OrdinalIgnoreCase)) continue;
                if (game.Contains(n) && !creation.ContainsKey(n)) continue;
            }
            if (creation.TryGetValue(n, out var cc))
            {
                if (!IsGame(on, cc.Plugin) || (cc.Archive != null && !IsGame(Path.Combine(plugins, cc.Archive.Name), cc.Archive))) o.Add(n);
                continue;
            }
            if (!record.Rows.TryGetValue(n, out var row) || Is(on, row)) continue;
            if (game.Contains(n) && !File.Exists(Path.Combine(store, n)))
                log($"load order: {n} on the server is not the record's bytes; it is one of the game's own files ({SkyrimFiles}), which the box's store of the collection does not hold, so it is left as it is");
            else o.Add(n);
        }
        return o;
    }

    /// <summary>Of the new or stale plugins Stage will need, the first
    /// collection file neither the server nor this revision's store has.
    /// The Release and the game's archive store supply their own files.
    /// Stage checks the bytes again, including the copy it actually puts in.</summary>
    internal static string? MissingSource(string root, string storeRoot, Collection record, IEnumerable<string> needed,
        IReadOnlyCollection<string> ours, IReadOnlyDictionary<string, Creation> creation, IReadOnlySet<string> game)
    {
        var store = Path.Combine(storeRoot, record.Slug + "-" + record.Revision);
        foreach (var n in needed)
        {
            if (ours.Contains(n, StringComparer.OrdinalIgnoreCase) || creation.ContainsKey(n) || game.Contains(n)) continue;
            if (record.Rows.TryGetValue(n, out var row) && !Is(Path.Combine(root, ServerPlugins.Dir, n), row) && !Is(Path.Combine(store, n), row)) return n;
        }
        return null;
    }

    /// <summary>Stages the move of the server at root to want: its settings
    /// with the new loadOrder, and each plugin the order adds that the server
    /// does not hold at the record's bytes, from the store. ours are the
    /// plugins the Release itself puts in (ServerPlugins), which the record
    /// does not hold. Throws InvalidDataException with the reason when the
    /// order cannot be the server's, having touched nothing of the server.
    /// mayDrop are the plugins the order may leave out (MayDrop), and since
    /// those the Release the server runs added after this one was made, which
    /// it leaves out on the way back (#10059). creation are
    /// the Release commit's Skyrim.ccc plugins (ReadCreation): one the order
    /// adds is a file of Skyrim itself, so it and its archive come from the
    /// Creation folder of gameData, the box's game archive store, which
    /// Send-GameArchives.ps1 fills, each held to its record there and again
    /// once staged, and never from the collection's store. start is where a
    /// new character first stands (ReadStart): the settings keep it as a plain
    /// form id, whose top byte is the plugin's place among the full plugins,
    /// so it is written again for each order. Every server build the agent
    /// puts in loads light plugins, which take no such place. stale are the
    /// listed plugins missing or at other bytes than the records name
    /// (Stale): each keeps its entry and is staged like one the order adds.</summary>
    public static Move Stage(string root, IReadOnlyList<string> want, Collection record, string storeRoot, string stage, IReadOnlyCollection<string> ours, Action<string> log, IReadOnlyCollection<string>? mayDrop = null,
        IReadOnlyDictionary<string, Creation>? creation = null, string gameData = "", Start? start = null, IReadOnlyCollection<string>? since = null, IReadOnlyCollection<string>? stale = null)
    {
        // Every name is joined to a folder below, so each has to be a plain
        // file name: Of holds a Release's to that, and so does any caller.
        foreach (var n in want)
            if (n == "" || n is "." or ".." || n.IndexOfAny(['/', '\\', ':']) >= 0 || Path.IsPathRooted(n) || Path.GetFileName(n) != n)
                throw new InvalidDataException($"the order names a plugin that is not a file name: \"{n}\"");
        var settingsPath = Path.Combine(root, Settings);
        var settings = JsonNode.Parse(File.ReadAllText(settingsPath).TrimStart('\uFEFF'))?.AsObject()
            ?? throw new InvalidDataException("the server's server-settings.json is not an object");
        var entries = Entries(settings);
        var dropped = Dropped(entries, want);
        var let = mayDrop ?? Array.Empty<string>();
        var back = dropped.Where(x => !let.Contains(x, StringComparer.OrdinalIgnoreCase) && since != null && since.Contains(x, StringComparer.OrdinalIgnoreCase)).ToList();
        var refused = dropped.Where(x => !let.Contains(x, StringComparer.OrdinalIgnoreCase)).Except(back).ToList();
        if (refused.Count > 0)
            throw new InvalidDataException($"the Release's order leaves out {string.Join(", ", refused)}, which the server loads; a plugin a collection revision takes out is named, with why its forms can go, in {DroppedRecord} for {record.Slug} revision {record.Revision}");
        foreach (var x in back)
            log($"load order: {x} leaves the server's order: the build it runs added it after this Release was made, and this Release never had it");
        foreach (var x in dropped.Except(refused).Except(back))
            log($"load order: {x} leaves the server's order: {DroppedRecord} takes it out with {record.Slug} revision {record.Revision}");
        var have = entries.ToDictionary(NameOf, e => e, StringComparer.OrdinalIgnoreCase);
        var plugins = Path.Combine(root, ServerPlugins.Dir);
        // A new entry is written the way the server's entries for its plugins
        // folder are (Deploy-DevGamemode.ps1 writes full paths with forward
        // slashes); a server with none gets the full path the same way.
        var prefix = entries.Where(e => e.Replace('\\', '/').EndsWith("/" + ServerPlugins.Dir + "/" + NameOf(e), StringComparison.OrdinalIgnoreCase) &&
                                        File.Exists(Path.Combine(plugins, NameOf(e))))
                            .Select(e => e[..^NameOf(e).Length]).FirstOrDefault()
            ?? plugins.Replace('\\', '/').TrimEnd('/') + "/";
        var store = Path.Combine(storeRoot, record.Slug + "-" + record.Revision);
        var files = new Dictionary<string, string>(StringComparer.Ordinal);
        var added = new List<string>();
        var newEntries = new List<string>();
        foreach (var n in want)
        {
            var does = "adds";
            if (have.TryGetValue(n, out var e))
            {
                newEntries.Add(e);
                if (stale == null || !stale.Contains(n, StringComparer.OrdinalIgnoreCase)) continue;
                does = "changes";
                log($"load order: {n} needs the Release's recorded files on the server");
            }
            else
            {
                added.Add(n);
                newEntries.Add(prefix + n);
            }
            if (ours.Contains(n, StringComparer.OrdinalIgnoreCase))
            {
                if (!File.Exists(Path.Combine(plugins, n))) throw new InvalidDataException($"the Release's order names {n}, which neither the server nor the Release has");
                continue;
            }
            if (creation != null && creation.TryGetValue(n, out var cc))
            {
                var gameStore = Path.Combine(gameData, CreationFolder);
                var gs = new List<GameFile> { cc.Plugin };
                if (cc.Archive != null) gs.Add(cc.Archive);
                foreach (var g in gs)
                {
                    var at = Path.Combine(plugins, g.Name);
                    if (IsGame(at, g)) { log($"load order: {g.Name} is on the server already, the recorded bytes of Skyrim's own"); continue; }
                    var src = Path.Combine(gameStore, g.Name);
                    if (!IsGame(src, g))
                        throw new InvalidDataException($"the Release's order {does} {n}, a file of Skyrim itself, and {g.Name} is not on the server or in the box's store of the game's own files ({gameStore}) at the recorded {(g.Sha256 ? "sha256" : "sha1")} {g.Hash[..12]}; send it from Patrick's PC with scripts/mods/Send-GameArchives.ps1 (docs/LOAD-ORDER-MOVE.md)");
                    var dst = Path.Combine(stage, ServerPlugins.Dir, g.Name);
                    Directory.CreateDirectory(Path.GetDirectoryName(dst)!);
                    Files.Copy(src, dst);
                    if (!IsGame(dst, g)) throw new InvalidDataException($"{g.Name} copied from the box's store of the game's own files is not the recorded bytes");
                    files[ServerPlugins.Dir + "/" + g.Name] = dst;
                    log($"load order: {g.Name} from the box's store of the game's own files, {g.Size:N0} bytes, {(g.Sha256 ? "sha256" : "sha1")} {g.Hash[..12]}");
                }
                continue;
            }
            if (!record.Rows.TryGetValue(n, out var row))
                throw new InvalidDataException($"the Release's order names {n}, which the collection record of its commit ({Record}, {record.Slug} revision {record.Revision}) does not");
            var on = Path.Combine(plugins, n);
            if (Is(on, row)) { log($"load order: {n} is on the server already, the record's bytes"); continue; }
            var from = Path.Combine(store, n);
            if (!Is(from, row))
                throw new InvalidDataException($"the Release's order {does} {n}, which is not on the server or in the box's store of {record.Slug} revision {record.Revision} ({store}) at the record's sha256 {row.Sha256[..12]}; the box's content build of that revision fills the store");
            var to = Path.Combine(stage, ServerPlugins.Dir, n);
            Directory.CreateDirectory(Path.GetDirectoryName(to)!);
            Files.Copy(from, to);
            if (!Is(to, row)) throw new InvalidDataException($"{n} copied from the store is not the record's bytes");
            files[ServerPlugins.Dir + "/" + n] = to;
            log($"load order: {n} from the box's store of {record.Slug} revision {record.Revision}, {row.Size:N0} bytes, sha256 {row.Sha256[..12]}");
        }
        settings["loadOrder"] = new JsonArray(newEntries.Select(x => (JsonNode)JsonValue.Create(x)!).ToArray());
        // A plugin the record lets go is one whose forms can go, and so is
        // one a build before it goes back past (it has no such form), and the
        // engine is told so by forgetPlugins: a save that still names one of
        // its forms (an item, a head part) then loads without it, where it
        // otherwise stops the server, "X is 827:McmRecorder.esp, but
        // McmRecorder.esp is not in the server's load order" (main, build-
        // 1.3.136, 27 Nov 2026). The names stay there once written, since a
        // save not loaded yet may still name them, and a plugin the order
        // loads again leaves it: the engine refuses one it loads.
        var forget = settings["forgetPlugins"] is JsonArray fa
            ? fa.Select(x => x?.GetValue<string>() ?? "").Where(x => x != "").ToList()
            : new List<string>();
        var forgotten = new List<string>();
        foreach (var x in dropped.Except(refused, StringComparer.OrdinalIgnoreCase))
            if (!forget.Contains(x, StringComparer.OrdinalIgnoreCase))
            {
                forget.Add(x);
                forgotten.Add(x);
                log($"load order: {x} goes in forgetPlugins, so a save that names one of its forms loads without it");
            }
        foreach (var x in forget.Where(x => want.Contains(x, StringComparer.OrdinalIgnoreCase)).ToList())
        {
            forget.Remove(x);
            log($"load order: {x} leaves forgetPlugins, since the order loads it again");
        }
        if (forget.Count > 0) settings["forgetPlugins"] = new JsonArray(forget.Select(x => (JsonNode)JsonValue.Create(x)!).ToArray());
        else settings.Remove("forgetPlugins");
        if (start != null)
        {
            var data = settings["dataDir"]?.GetValue<string>() ?? "data";
            string At(string entry)
            {
                if (files.TryGetValue(ServerPlugins.Dir + "/" + NameOf(entry), out var put)) return put;
                return Path.IsPathRooted(entry) || entry.Contains(":\\") ? entry : Path.Combine(root, data, entry);
            }
            var at = newEntries.FindIndex(e => string.Equals(NameOf(e), start.Plugin, StringComparison.OrdinalIgnoreCase));
            if (at < 0 || IsLight(At(newEntries[at])))
                throw new InvalidDataException($"{start.Plugin} is not a full plugin of the Release's order, so a new character has no {start.Cell:x}:{start.Plugin} to start in");
            var place = newEntries.Take(at).Count(e => !IsLight(At(e)));
            var cell = $"0x{((uint)place << 24) | start.Cell:X8}";
            settings["startPoints"] = new JsonArray(new JsonObject
            {
                ["pos"] = new JsonArray(start.Pos.Select(x => (JsonNode)JsonValue.Create(x)).ToArray()),
                ["worldOrCell"] = cell,
                ["angleZ"] = start.AngleZ,
            });
            log($"load order: a new character starts in {start.Cell:x}:{start.Plugin}, {cell} in this order");
        }
        var staged = Path.Combine(stage, Settings);
        Directory.CreateDirectory(stage);
        Files.WriteWhole(staged, JsonSerializer.SerializeToUtf8Bytes(settings, new JsonSerializerOptions { WriteIndented = true }));
        files[Settings] = staged;
        return new Move(files, newEntries, added, store, forgotten);
    }

    static bool IsGame(string path, GameFile g)
    {
        var f = new FileInfo(path);
        if (!f.Exists || f.Length != g.Size) return false;
        using var s = Files.OpenShared(path);
        return (g.Sha256 ? Convert.ToHexStringLower(SHA256.HashData(s)) : Convert.ToHexStringLower(SHA1.HashData(s))) == g.Hash;
    }

    static bool Is(string path, Row row)
    {
        var f = new FileInfo(path);
        if (!f.Exists || f.Length != row.Size) return false;
        using var s = Files.OpenShared(path);
        return Convert.ToHexStringLower(SHA256.HashData(s)) == row.Sha256;
    }
}
