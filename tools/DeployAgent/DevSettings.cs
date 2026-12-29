#nullable enable
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Thornswood.DeployAgent;

/// <summary>The small public part of Dev's settings a signed Release may
/// carry (#9605). The rest, including credentials, stays on the server.</summary>
internal sealed class DevSettings(JsonObject wanted, string originalSha)
{
    internal const string Name = "dev-settings.json";
    internal const string Changed = "not applied: Dev's server settings changed while the Release was staged. Try it again.";
    internal string OriginalSha => originalSha;

    static readonly string[] Flags = ["thornswoodRequirePass", "npcEnabled", "thornswoodLoadOrderRefuse",
        "equipmentSlotCheckEnabled", "equipmentSpellCheckEnabled", "equipmentInventoryCheckEnabled",
        "npcAllowCrimeFaction", "npcAllowEssential"];
    static readonly string[] Fields = [.. Flags, "thornswoodVoicePort", "thornswoodMostOnline", "maxPlayers"];

    static JsonObject ReadObject(string path, string name)
    {
        try
        {
            return JsonNode.Parse(File.ReadAllText(path).TrimStart('\uFEFF'), documentOptions:
                new JsonDocumentOptions { AllowDuplicateProperties = false }) as JsonObject
                ?? throw new InvalidDataException($"{name} must be an object");
        }
        catch (Exception e) when (e is JsonException or ArgumentException)
        {
            // A parser error can quote a private value or name a private key.
            throw new InvalidDataException($"{name} must be valid JSON without repeated keys");
        }
    }

    internal static DevSettings? Read(Fetched release, string root, Config config)
    {
        // ReleaseFetch has checked the files against the signed manifest.
        // The download directory is shared across parts on Windows.
        var gamemode = release.Manifest.Parts["gamemode"];
        if (!gamemode.Any(x => Name.Equals(x.Name, StringComparison.OrdinalIgnoreCase))) return null;
        if (release.Manifest.Hotfix != null)
            throw new InvalidDataException($"a hotfix cannot supply {Name}");
        if (!gamemode.Any(x => x.Name == Name) ||
            release.Manifest.Parts.Values.SelectMany(part => part)
                .Count(x => Name.Equals(x.Name, StringComparison.OrdinalIgnoreCase)) != 1 ||
            !release.Files.TryGetValue(Name, out var path))
            throw new InvalidDataException($"the Release must carry {Name} once, in its gamemode part");

        var record = ReadObject(path, Name);
        int Number(string key) => record[key] is JsonValue v && v.TryGetValue<int>(out var n) ? n :
            throw new InvalidDataException($"{Name} needs an integer for {key}");
        if (Number("schema") != 1) throw new InvalidDataException($"{Name} needs schema 1");
        foreach (var key in Flags)
            if (record[key] is not JsonValue v || !v.TryGetValue<bool>(out _))
                throw new InvalidDataException($"{Name} needs a boolean for {key}");
        var port = Number("thornswoodVoicePort");
        if (port is < 1 or > 65535)
            throw new InvalidDataException($"{Name} needs a voice port from 1 to 65535");

        // The trial replaces this port. Check the signed value against
        // the local voice services here, even on a gamemode-only reload.
        int? LocalVoicePort(string env)
        {
            var voice = config.Environments.GetValueOrDefault(env)?.Voice;
            return Uri.TryCreate(voice?.Health, UriKind.Absolute, out var address) && address.IsLoopback
                ? address.Port : null;
        }
        if (port == 7778 || port == LocalVoicePort(Agent.MainEnv))
            throw new InvalidDataException($"{Name} cannot use Main's voice port");
        if (LocalVoicePort(Agent.DevEnv) is int devPort && port != devPort)
            throw new InvalidDataException($"{Name} does not match Dev's voice service");
        var people = Number("thornswoodMostOnline");
        var seats = Number("maxPlayers");
        if (people < 1 || people > seats || seats > 1000)
            throw new InvalidDataException($"{Name} needs 1 <= thornswoodMostOnline <= maxPlayers <= 1000");
        if (record.Count != Fields.Length + 1)
            throw new InvalidDataException($"{Name} has an unrecognized setting");

        // Take the fingerprint before the load order and scripts start
        // editing their copies. The swap checks it again under the turn.
        var settings = Path.Combine(root, ServerOrder.Settings);
        var sha = ReleaseFetch.FileSha256(settings);
        ReadObject(settings, ServerOrder.Settings);
        return new DevSettings(record, sha);
    }

    internal static bool Unchanged(string root, string? expected)
    {
        if (expected == null) return true;
        try { return ReleaseFetch.FileSha256(Path.Combine(root, ServerOrder.Settings)) == expected; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
    }

    internal string? Stage(string from, string dir)
    {
        var settings = ReadObject(from, ServerOrder.Settings);
        if (JsonNode.DeepEquals(settings["thornswoodServer"], Agent.DevEnv) &&
            Fields.All(key => JsonNode.DeepEquals(settings[key], wanted[key]))) return null;
        CopyFields(wanted, settings);
        var path = Path.Combine(dir, ServerOrder.Settings);
        Files.WriteWhole(path, JsonSerializer.SerializeToUtf8Bytes(settings, new JsonSerializerOptions { WriteIndented = true }));
        return path;
    }

    internal static void CopyFields(JsonObject source, JsonObject settings)
    {
        foreach (var key in Fields) settings[key] = source[key]!.DeepClone();
        // The destination decides the pass audience. Without it join-pass
        // assumes Main. The public settings cannot choose another server.
        settings["thornswoodServer"] = Agent.DevEnv;
    }
}
