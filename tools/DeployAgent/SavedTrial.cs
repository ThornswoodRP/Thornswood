#nullable enable
using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Thornswood.DeployAgent;

internal sealed record TrialRequest(string Target, EnvConfig Env, BotPass Pass,
    IReadOnlyDictionary<string, string> Parts, string? ServerZip, string Name,
    IReadOnlyDictionary<string, string>? Staged, IReadOnlyList<string>? Order,
    string? Scripts, string? Swaps, Action<string> Log);

/// <summary>Load the release over a disposable copy of the target's actual
/// saves (#10949). The normal bot pass still needs an unclaimed world. Its
/// cached answer tells us nothing about saves that have changed since.</summary>
internal sealed class SavedTrial(string home, ITasks tasks)
{
    const string Marker = "saved-trial.json";
    const string Mongo = "mongodb";
    string Scratch => Path.Combine(home, "saved-trial");
    string Pending => Path.Combine(home, Marker);
    internal Func<string, TrialMongo> Database { get; init; } = root => new TrialMongo(root);
    internal TimeSpan Limit { get; init; } = TimeSpan.FromSeconds(400);

    // A deployment by tag is a different process from the agent service.
    // Hold the same slot across both copies. The lock file never moves.
    public static FileStream? Reserve(string home)
    {
        try { return File.Open(Path.Combine(home, "trial.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
    }

    static void Require(bool ok)
    {
        if (!ok) throw new InvalidDataException();
    }

    static void Plain(string path)
    {
        var p = new DirectoryInfo(Path.GetFullPath(path));
        for (; p != null; p = p.Parent)
            Require(!File.GetAttributes(p.FullName).HasFlag(FileAttributes.ReparsePoint));
    }

    // Reject a link before enumerating it. Keep the installer-owned run
    // directory itself and the ACL that confines the scheduled task.
    static void CheckTree(string folder)
    {
        foreach (var child in new DirectoryInfo(folder).EnumerateFileSystemInfos())
        {
            Require(!child.Attributes.HasFlag(FileAttributes.ReparsePoint));
            if (child is DirectoryInfo sub) CheckTree(sub.FullName);
        }
    }

    static void Empty(string folder)
    {
        Plain(folder);
        CheckTree(folder);
        foreach (var child in Directory.EnumerateDirectories(folder)) Directory.Delete(child, true);
        foreach (var file in Directory.EnumerateFiles(folder)) File.Delete(file);
    }

    static bool Secret(string name) =>
        name.StartsWith("door.json", StringComparison.OrdinalIgnoreCase) ||
        name.StartsWith(".door.json", StringComparison.OrdinalIgnoreCase) ||
        Path.GetExtension(name).ToLowerInvariant() is ".uri" or ".key" or ".pem" or ".pfx" or ".p12";

    // Copy the data, never the live ACL. Allow a writer to replace a file
    // while this read is in progress. A partial form cannot count as a save.
    static int Copy(string from, string to, bool forms, CancellationToken ct)
    {
        Plain(from);
        Require(!Path.Exists(to));
        // The file driver would replay this journal on its next start.
        // Never present a partial batch as a completed save.
        var journal = Path.Combine(from, ".pending-batch");
        Require(!forms || !Path.Exists(journal));
        Directory.CreateDirectory(to);
        int count = 0;
        foreach (var file in new DirectoryInfo(from).EnumerateFileSystemInfos())
        {
            ct.ThrowIfCancellationRequested();
            Require(!file.Attributes.HasFlag(FileAttributes.ReparsePoint));
            var dest = Path.Combine(to, file.Name);
            if (!forms && Secret(file.Name)) continue;
            if (file is DirectoryInfo)
            {
                Require(!forms);
                count += Copy(file.FullName, dest, false, ct);
                continue;
            }
            if (forms)
            {
                Require(file.Name != ".pending-batch");
                if (!file.Name.EndsWith(".json", StringComparison.Ordinal)) continue;
            }
            using var source = Files.OpenShared(file.FullName);
            using var output = File.Open(dest, FileMode.CreateNew, FileAccess.Write, FileShare.None);
            source.CopyTo(output);
            count++;
        }
        Require(!forms || !Path.Exists(journal));
        return count;
    }

    static void Forms(string dir, int count)
    {
        int seen = 0;
        foreach (var file in Directory.EnumerateFileSystemEntries(dir))
        {
            Require(file.EndsWith(".json", StringComparison.Ordinal) &&
                !File.GetAttributes(file).HasFlag(FileAttributes.ReparsePoint));
            using var doc = JsonDocument.Parse(File.ReadAllText(file));
            Require(doc.RootElement.ValueKind == JsonValueKind.Object);
            seen++;
        }
        Require(seen == count && count > 0);
    }

    static JsonObject Settings(string root) =>
        JsonNode.Parse(File.ReadAllText(Path.Combine(root, ServerOrder.Settings)))!.AsObject();

    TaskInfo Idle(EnvConfig env, BotPass pass)
    {
        var before = tasks.Info(env.BotPassTask);
        Require(before.State == "Ready" && !tasks.HasServer(pass.ServerDir));
        return before;
    }

    // The trusted marker lives beside the agent, never in a task-writable
    // folder. No path supplied by the marker is used for removal.
    sealed record Owner(string Run, string TaskName, bool UsesMongo);

    async Task Clean(EnvConfig env, BotPass pass)
    {
        if (!File.Exists(Pending)) { Require(!Path.Exists(Scratch)); return; }
        Plain(Pending);
        var marker = JsonSerializer.Deserialize<Owner>(File.ReadAllBytes(Pending));
        Require(marker != null && marker.Run == pass.RunDir && marker.TaskName == env.BotPassTask);
        Idle(env, pass);
        // A failed Mongo cleanup leaves only the trusted marker for
        // another attempt. It must not retain a second set of saves.
        try
        {
            Empty(pass.RunDir);
            if (marker!.UsesMongo)
            {
                Directory.CreateDirectory(Scratch);
                Plain(Scratch);
                await Database(Scratch).Clear(CancellationToken.None);
            }
        }
        finally
        {
            if (Directory.Exists(Scratch))
            {
                Empty(Scratch);
                Directory.Delete(Scratch);
            }
        }
        File.Delete(Pending);
    }

    public async Task Recover(EnvConfig env, Action<string> log)
    {
        if (!File.Exists(Pending)) return;
        using var slot = Reserve(home);
        if (slot == null) return;
        try
        {
            await Clean(env, new BotPass(env, tasks));
            log("removed the previous saved-world trial copy");
        }
        catch (Exception) { log("the previous trial still needs cleanup before another release can start"); }
    }

    // An old result or an old scheduler stamp must never satisfy a new
    // trial. Only short, known stage names can leave this private folder.
    async Task<string> Start(TrialRequest r, string nonce, TaskInfo before, JsonObject settings, CancellationToken ct)
    {
        var pass = r.Pass;
        Require(Idle(r.Env, pass).LastRun == before.LastRun && !Path.Exists(pass.ResultPath));
        ct.ThrowIfCancellationRequested();
        // The export, item swaps and restore can outlast our first probe.
        // In particular, a listener on 1234 changes how the UI binds.
        var (udp, tcp) = pass.InUse();
        int port = settings["port"]!.GetValue<int>(), voice = settings["thornswoodVoicePort"]!.GetValue<int>();
        if (tcp.Contains(1234) || udp.Contains(port) || tcp.Contains(port) ||
            tcp.Contains(port + 1) || tcp.Contains(voice)) return "ports";
        var name = r.Env.BotPassTask;
        tasks.Start(name);
        var elapsed = Stopwatch.StartNew();
        bool started = false;
        try
        {
            while (elapsed.Elapsed < Limit)
            {
                await Task.Delay(pass.Tick, ct);
                var info = tasks.Info(name);
                if (info.LastRun <= before.LastRun) continue;
                started = true;
                if (info.State is "Running" or "Queued") continue;
                Require(info.State == "Ready");
                var file = new FileInfo(pass.ResultPath);
                Require(file.Exists && file.Length <= 512 && !file.Attributes.HasFlag(FileAttributes.ReparsePoint));
                var receipt = JsonNode.Parse(File.ReadAllBytes(file.FullName))!.AsObject();
                Require(receipt["schema"]!.GetValue<int>() == 1 && receipt["nonce"]!.GetValue<string>() == nonce);
                var step = receipt["step"]!.GetValue<string>();
                if (step is "config" or "start" or "world" or "gamemode" or "health" or "stop") return step;
                Require(step == "ready" && receipt["ok"]!.GetValue<bool>() && info.LastResult == 0);
                return "ready";
            }
            return started ? "timeout" : "start";
        }
        finally
        {
            // Only the task this start actually ran can be stopped. Require
            // its child to be gone before any copy is cleaned or reused.
            var last = tasks.Info(name);
            if (last.LastRun > before.LastRun && last.State is "Running" or "Queued")
                tasks.End(name);
        }
    }

    static string Child(string root, string? name, string fallback)
    {
        if (string.IsNullOrEmpty(name)) name = fallback;
        var full = Path.TrimEndingDirectorySeparator(Path.GetFullPath(name, root));
        Require(string.Equals(full, Path.Combine(root, Path.GetFileName(full)), StringComparison.OrdinalIgnoreCase));
        Plain(full);
        return full;
    }

    static void WriteRunner(BotPass pass)
    {
        Directory.CreateDirectory(pass.BotDir);
        using var code = typeof(SavedTrial).Assembly.GetManifestResourceStream("SavedStart.js") ?? throw new InvalidDataException();
        using var file = File.Open(Path.Combine(pass.BotDir, BotPass.Runs), FileMode.CreateNew, FileAccess.Write, FileShare.None);
        code.CopyTo(file);
    }

    public async Task<Outcome> Run(TrialRequest r, CancellationToken ct)
    {
        var pass = r.Pass;
        var env = r.Env;
        var db = Database(Scratch);
        var forms = Path.Combine(Scratch, "changeForms");
        var priv = Path.Combine(Scratch, "private");
        string driver, nonce = Guid.NewGuid().ToString("N"), stage = "setup";
        int count = 0;
        bool owns = false;
        try
        {
            if (string.IsNullOrEmpty(env.BotPassRoot))
                return new Outcome("failure", "not applied: the saved-world trial needs the bot pass task from Install-DeployAgent");
            Require(r.Target is "dev" or "main" && Path.IsPathFullyQualified(env.Root) &&
                Path.IsPathFullyQualified(env.BotPassRoot) && Directory.Exists(env.Turn));
            Plain(pass.RunDir);
            Plain(env.Root);
            // Do not accept overlapping source, agent or task directories.
            var roots = new[] { env.Root, env.BotPassRoot, home }.Select(x =>
                Path.TrimEndingDirectorySeparator(Path.GetFullPath(x)) + Path.DirectorySeparatorChar).ToArray();
            for (int i = 0; i < roots.Length; i++)
                for (int j = 0; j < roots.Length; j++)
                    if (i != j) Require(!roots[i].StartsWith(roots[j], StringComparison.OrdinalIgnoreCase));
            stage = "previous trial cleanup";
            await Clean(env, pass);
            stage = "trial task";
            var before = Idle(env, pass);
            CheckTree(pass.RunDir);
            if (Directory.Exists(pass.PluginDir)) { Plain(pass.PluginDir); CheckTree(pass.PluginDir); }
            Require(!pass.InUse().tcp.Contains(1234));
            stage = "server copy";
            using (Turn.Take(env.Turn, "the saved-world trial", TimeSpan.FromSeconds(env.TurnSeconds), _ => { }))
            {
                ct.ThrowIfCancellationRequested();
                var live = Settings(env.Root);
                driver = live["databaseDriver"]?.GetValue<string>() ?? "file";
                if (driver == "") driver = "file";
                Require(driver is Mongo or "file");
                var name = live["databaseName"]?.GetValue<string>() ?? "";
                // No data, plugins or scripts may redirect the task to an
                // untrusted folder. Check the source before Prepare copies.
                var data = Child(env.Root, live["dataDir"]?.GetValue<string>(), "data");
                Require(Path.GetFileName(data).Equals("data", StringComparison.OrdinalIgnoreCase));
                CheckTree(data);
                var sourcePrivate = Child(env.Root, live["privDir"]?.GetValue<string>(), "private");
                Require(Path.GetFileName(sourcePrivate).Equals("private", StringComparison.OrdinalIgnoreCase));
                CheckTree(sourcePrivate);
                if (driver == Mongo)
                {
                    stage = "source database settings";
                    db.CheckSource(r.Target, name, live["databaseUriFile"]?.GetValue<string>());
                    stage = "trial account (check Install-Mongo -Status)";
                    db.TrialUri();
                }
                stage = "server copy";
                // Keep the prior synthetic pass as usual. Save no logs from
                // a private trial, including one interrupted by a restart.
                Require(Idle(env, pass).LastRun == before.LastRun);
                Require(pass.Prepare(r.Parts, [], _ => { }, r.ServerZip, r.Name, r.Staged, r.Order, r.Scripts) == "");
                Files.WriteWhole(Pending, JsonSerializer.SerializeToUtf8Bytes(new Owner(pass.RunDir, env.BotPassTask, driver == Mongo)));
                owns = true;
                Directory.CreateDirectory(Scratch);
                Plain(Scratch);
                stage = "private records";
                Require(Copy(sourcePrivate, priv, false, ct) > 0);
                stage = "world export";
                if (driver == Mongo) count = await db.Copy(name, forms, ct);
                else count = Copy(Path.Combine(Child(env.Root, name, "world"), "changeForms"), forms, true, ct);
                // Both deployment targets already have characters. A zero
                // here would silently turn this back into an empty bot pass.
                Require(count > 0);
            }
            if (!string.IsNullOrEmpty(r.Swaps))
            {
                stage = "saved item swap";
                await db.Swap(forms, priv, r.Swaps, ct);
            }
            stage = "trial world";
            var settings = Settings(pass.ServerDir);
            var dest = Path.Combine(pass.ServerDir, "private");
            Empty(dest);
            Directory.Delete(dest);
            Copy(priv, dest, false, ct);
            settings["databaseDriver"] = driver;
            settings["logLevel"] = "info";
            if (driver == Mongo)
            {
                await db.Restore(forms, count, ct);
                settings["databaseName"] = "thornswood-trial";
                settings["databaseUriFile"] = "trial.uri";
                using var file = File.Open(Path.Combine(pass.ServerDir, "trial.uri"), FileMode.CreateNew, FileAccess.Write, FileShare.None);
                file.Write(System.Text.Encoding.UTF8.GetBytes(db.TrialUri()));
            }
            else
            {
                var target = Path.Combine(pass.ServerDir, "world", "changeForms");
                Require(Copy(forms, target, true, ct) == count);
                Forms(target, count);
            }
            Files.WriteWhole(Path.Combine(pass.ServerDir, ServerOrder.Settings), JsonSerializer.SerializeToUtf8Bytes(settings));
            var gm = Path.Combine(pass.ServerDir, "gamemode.js");
            var plan = new
            {
                schema = 1, nonce, driver, count, blob = Files.GamemodeBlob(gm),
                tree = Tables.Reads(gm) ? Tables.Tree(Path.Combine(pass.ServerDir, Tables.Dir)) : ""
            };
            Files.WriteWhole(Path.Combine(pass.RunDir, "start.json"), JsonSerializer.SerializeToUtf8Bytes(plan));
            WriteRunner(pass);
            stage = "start";
            r.Log($"starting the release on a private copy of {r.Target}'s saves");
            stage = await Start(r, nonce, before, settings, ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch (Exception) { /* A path, connection string or server line can contain private data. */ }
        finally
        {
            if (owns)
            {
                try { await Clean(env, pass); }
                catch (Exception) { stage = "cleanup"; r.Log("the saved-world trial still needs cleanup before another start"); }
            }
        }
        return stage == "ready"
            ? new Outcome("success", $"the release loaded {r.Target}'s saved world and private records on a copy, answered and shut down cleanly")
            : new Outcome("failure", $"not applied: the saved-world trial stopped at {stage}");
    }
}
