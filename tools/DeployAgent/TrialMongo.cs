#nullable enable
using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Thornswood.DeployAgent;

/// <summary>The release trial's copy of the world (#10949). Only the agent
/// runs these two embedded tools. Its scratch folder, including the original
/// export and all plans, stays outside the limited task's writable folder.</summary>
internal sealed class TrialMongo(string scratch)
{
    const string Shell = @"C:\Thornswood-Mongo\bin\mongosh.exe";
    const string Backup = @"C:\Thornswood-Mongo\access\backup.uri";
    const string Trial = @"C:\Thornswood-Mongo\access\trial.uri";
    const string Database = "thornswood-trial";

    // Offline tests supply the connection file contents and stand in for mongosh.
    internal Func<string, string> ReadUri { get; init; } = ReadAccess;
    internal Func<string, CancellationToken, Task<string>>? RunPlan { get; init; }

    static string ReadAccess(string path)
    {
        NoLinks(path);
        if (new FileInfo(path).Length > 1024) throw new InvalidDataException();
        // DatabaseFactory reads raw bytes. Decoding with BOM detection
        // would accept a UTF-16 connection file that the server cannot use.
        return System.Text.Encoding.UTF8.GetString(File.ReadAllBytes(path));
    }

    string Connection(string path, string user, string db)
    {
        try
        {
            var uri = ReadUri(path).Trim(' ', '\t', '\r', '\n');
            if (Regex.IsMatch(uri, $@"\Amongodb://{user}:[0-9a-f]{{64}}@127\.0\.0\.1:27017/{db}\?authSource={db}&directConnection=true\z"))
                return uri;
        }
        catch (Exception) { /* A connection error must never quote the URI. */ }
        throw new InvalidDataException($"The release trial needs the local {user} connection file made by Install-Mongo.");
    }

    // Validate the source before using the backup reader. Otherwise a trial
    // could load the expected local database even though the real server
    // would fail at its connection file or use a different world. Never read
    // a path supplied by the settings, or hand this connection to the task.
    public void CheckSource(string target, string name, string? configured)
    {
        var user = target switch { "dev" => "dev", "main" => "live", _ => throw new InvalidDataException() };
        var file = $@"C:\Thornswood-Mongo\access\{user}.uri";
        if (name != "thornswood-" + user ||
            !string.Equals(configured?.Replace('/', '\\'), file, StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException();
        Connection(file, user, name);
    }

    public string TrialUri() => Connection(Trial, "trial", Database);

    // The running server can save during the read, as in vps-nightly-backup.
    // Verify the exact set the backup user exported, before any planned swap.
    public Task<int> Copy(string db, string forms, CancellationToken ct) => Checked("export", ct, async () =>
    {
        if (db is not ("thornswood-dev" or "thornswood-live")) throw new InvalidDataException();
        Connection(Backup, "backup", "admin");
        Inside(forms, creating: true);
        var manifest = forms + ".manifest.json";
        var reply = await Run(new { op = "export", uri = Backup, db, to = forms, manifest, live = true }, ct);
        int count = Count(reply, "EXPORTED");
        NoLinks(manifest);
        using var saved = JsonDocument.Parse(File.ReadAllBytes(manifest));
        var root = saved.RootElement;
        var hashes = root.GetProperty("forms").Deserialize<Dictionary<string, string>>();
        if (root.GetProperty("db").GetString() != db || root.GetProperty("count").GetInt32() != count ||
            hashes == null || hashes.Count != count) throw new InvalidDataException();
        foreach (var file in FormFiles(forms, count))
        {
            ct.ThrowIfCancellationRequested();
            if (hashes.GetValueOrDefault(Path.GetFileName(file)) != ReleaseFetch.FileSha256(file))
                throw new InvalidDataException();
        }
        return count;
    });

    public Task Restore(string forms, int count, CancellationToken ct) => Checked("restore", ct, async () =>
    {
        FormFiles(forms, count);
        await Clear(ct);
        var reply = await Run(new { op = "apply", uri = Trial, db = Database, from = forms, mode = "replace" }, ct);
        // In replace mode world.js reports every row as written. Added is
        // only used by the changes mode and the trial started empty.
        if (reply != $"APPLIED|{count}|0|0|{count}") throw new InvalidDataException();
        return count;
    });

    public Task Clear(CancellationToken ct) => Checked("cleanup", ct, async () =>
    {
        TrialUri();
        return Count(await Run(new { op = "empty", uri = Trial, db = Database }, ct), "EMPTIED");
    });

    public Task Swap(string forms, string priv, string swaps, CancellationToken ct) => Checked("item swap", ct, async () =>
    {
        Inside(forms);
        Inside(priv);
        foreach (var dir in new[] { forms, priv })
            foreach (var path in Directory.EnumerateFileSystemEntries(dir, "*", SearchOption.AllDirectories))
            {
                ct.ThrowIfCancellationRequested();
                RejectLink(path);
            }
        var aside = Path.Combine(scratch, "before-swap-" + Guid.NewGuid().ToString("N"));
        var reply = await Run(new { op = "swap", forms, priv, swaps, aside }, ct, swap: true);
        if (reply != "SWAPPED") throw new InvalidDataException();
        return 0;
    });

    static int Count(string reply, string expected)
    {
        var parts = reply.Split('|');
        if (parts.Length != 2 || parts[0] != expected ||
            !int.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out var n))
            throw new InvalidDataException();
        return n;
    }

    static void RejectLink(string path)
    {
        if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0) throw new InvalidDataException();
    }

    static void NoLinks(string path)
    {
        for (string? at = path; at != null; at = Path.GetDirectoryName(at)) RejectLink(at);
    }

    void Inside(string path, bool creating = false)
    {
        if (!Path.IsPathFullyQualified(path) || !Path.IsPathFullyQualified(scratch) ||
            Path.GetFullPath(path) != path) throw new InvalidDataException();
        var relative = Path.GetRelativePath(scratch, path);
        if (Path.IsPathRooted(relative) || relative is "." or ".." || relative.StartsWith(".." + Path.DirectorySeparatorChar, StringComparison.Ordinal))
            throw new InvalidDataException();
        if (creating ? Path.Exists(path) : !Directory.Exists(path)) throw new InvalidDataException();
        NoLinks(creating ? Path.GetDirectoryName(path)! : path);
    }

    string[] FormFiles(string forms, int count)
    {
        Inside(forms);
        var files = Directory.GetFileSystemEntries(forms);
        if (files.Length != count) throw new InvalidDataException();
        foreach (var path in files)
            if (!path.EndsWith(".json", StringComparison.Ordinal) ||
                (File.GetAttributes(path) & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != 0)
                throw new InvalidDataException();
        return files;
    }

    // Nothing from the private folder, a driver exception or the child
    // process is suitable for the Deployment log.
    static async Task<int> Checked(string step, CancellationToken ct, Func<Task<int>> run)
    {
        ct.ThrowIfCancellationRequested();
        try { return await run(); }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw new OperationCanceledException(ct); }
        catch (OperationCanceledException) { throw new InvalidDataException($"The release trial {step} timed out."); }
        catch (Exception) { throw new InvalidDataException($"The release trial {step} failed."); }
    }

    // Use the very swap code the gate runs, in mongosh's bundled runtime.
    // Never interpolate paths or descriptors into executable text.
    const string SwapScript = """
        const p = JSON.parse(require('fs').readFileSync(process.env.THORNSWOOD_WORLD_PLAN, 'utf8'));
        const swap = require(require('path').join(process.cwd(), 'SwapForgottenForms.js'));
        const code = swap.run({ forms: p.forms, private: p.priv, aside: p.aside, map: swap.parseSwap(p.swaps) }, () => {});
        if (code !== 0) quit(1);
        print('SWAPPED');
        """;

    async Task<string> Run(object plan, CancellationToken ct, bool swap = false)
    {
        ct.ThrowIfCancellationRequested();
        var json = JsonSerializer.Serialize(plan);
        if (RunPlan != null) return (await RunPlan(json, ct)).Trim();
        NoLinks(Shell);

        var dir = Path.Combine(scratch, "mongosh-" + Guid.NewGuid().ToString("N"));
        Inside(dir, creating: true);
        Directory.CreateDirectory(dir);
        try
        {
            var resource = swap ? "SwapForgottenForms.js" : "world.js";
            var script = Path.Combine(dir, resource);
            using (var source = typeof(TrialMongo).Assembly.GetManifestResourceStream(resource) ?? throw new InvalidDataException())
            using (var dest = File.Open(script, FileMode.CreateNew, FileAccess.Write))
                source.CopyTo(dest);
            if (swap)
            {
                script = Path.Combine(dir, "swap.js");
                File.WriteAllText(script, SwapScript);
            }
            var file = Path.Combine(dir, "plan.json");
            File.WriteAllText(file, json);
            var psi = new ProcessStartInfo(Shell, ["--nodb", "--norc", "--quiet", "--file", script])
            {
                WorkingDirectory = dir, CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden, UseShellExecute = false,
                RedirectStandardOutput = true, RedirectStandardError = true
            };
            psi.Environment.Remove("NODE_OPTIONS");
            psi.Environment.Remove("NODE_PATH");
            psi.Environment["THORNSWOOD_WORLD_PLAN"] = file;
            foreach (var name in new[] { "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "TEMP", "TMP" }) psi.Environment[name] = dir;
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromMinutes(5));
            using var child = Process.Start(psi) ?? throw new InvalidDataException();
            try
            {
                var output = child.StandardOutput.ReadToEndAsync(timeout.Token);
                var errors = child.StandardError.BaseStream.CopyToAsync(Stream.Null, timeout.Token);
                await child.WaitForExitAsync(timeout.Token);
                await errors;
                var reply = await output;
                if (child.ExitCode != 0) throw new InvalidDataException();
                return reply.Trim();
            }
            finally
            {
                if (!child.HasExited)
                {
                    try { child.Kill(); } catch (InvalidOperationException) when (child.HasExited) { }
                    child.WaitForExit();
                }
            }
        }
        finally { Directory.Delete(dir, true); }
    }
}
