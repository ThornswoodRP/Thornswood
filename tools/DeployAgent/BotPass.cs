#nullable enable
using System.Text;
// The bot pass a dev Deployment waits on (#5196). Before the agent puts a
// new gamemode on dev, it makes a throwaway copy of the dev server with that
// gamemode, in a folder of its own on ports of its own, and starts the
// scheduled task "Thornswood Bot Pass", which runs scripts/bot/Bot-Pass.js
// from the same signed Release in that copy. The task runs as LOCAL SERVICE
// with a SID of its own and rights in its own folder only, like the game
// servers (scripts/deploy/ServiceAccount.ps1), below normal for the
// processor only (Bot-Pass.js lowers itself, #10762), so
// the gamemode and the engine run there with no more reach than dev's own
// server has, and the agent itself never runs node or loads the engine. The
// agent only reads the result the task wrote. A FAIL there, or a pass that
// does not end in time, fails the Deployment and dev keeps what it runs.
//
// What goes into the copy, and what never does:
//  - the engine (dist_back, scam_native.node, package.json, the DLLs beside
//    it) from dev's folder, and gamemode.js and its stamp from the Release,
//    with the gamemode's tables folder (#5191): the Release's, else dev's;
//  - dev's data folder, which the server serves to anybody on its resources
//    port, so nothing in it is private; but not the plugins and archives,
//    which are read where they are kept for the bot pass (plugins\, copied
//    from dev's only when they change) by their full paths;
//  - dev's settings with the keys that reach outside taken out
//    (including the database connection and its file), loopback only, no
//    master server, offline login, no join pass hold, a password of its own,
//    and ports from 7900 that nothing else holds;
//  - dev's merchant ledger and its first-start mark (merchant-ledger.json
//    and merchant-ledger.initialized in its private folder), copies, so the
//    gamemode's NPC runtime starts as it does on dev and the copy's trades
//    never touch dev's purses. Without them it says "Saved merchant ledger
//    or initialization evidence is missing" and stands up no NPC (the load
//    copy found the same, #5557), so a pass could never reach a trader;
//  - never the rest of dev's private folder (door.json and the join pass
//    key, the registers), its world, its logs or its deploy records. The
//    world starts empty.
// docs/DEPLOY-AGENT.md has the whole design.
using System.Diagnostics;
using System.Net.NetworkInformation;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Thornswood.DeployAgent;

/// <summary>What Task Scheduler says about a task.</summary>
public sealed record TaskInfo(string State, DateTime LastRun, int LastResult);

/// <summary>Starts and reads a scheduled task. On the box it is WindowsTasks;
/// a test stands one in.</summary>
public interface ITasks
{
    void Start(string name);
    TaskInfo Info(string name);
    void End(string name);
    bool HasServer(string serverDir) => false;
}

/// <summary>Task Scheduler through PowerShell 7's ScheduledTasks module,
/// the way the installers register the tasks.</summary>
public sealed class WindowsTasks : ITasks
{
    static string Ps(string command, string task)
    {
        var ps = WindowsServerControl.Pwsh;
        var psi = new ProcessStartInfo(ps, ["-NoProfile", "-NonInteractive", "-Command", "$ErrorActionPreference = 'Stop'; " + command])
        {
            RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false,
            CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden
        };
        psi.Environment["TW_TASK"] = task;
        using var p = Process.Start(psi) ?? throw new InvalidOperationException("PowerShell 7 did not start");
        var outText = p.StandardOutput.ReadToEnd().Trim();
        var err = p.StandardError.ReadToEnd().Trim();
        p.WaitForExit();
        if (p.ExitCode != 0) throw new InvalidOperationException($"the task {task}: {(err != "" ? err : outText)}");
        return outText;
    }

    public void Start(string name) => Ps("Start-ScheduledTask -TaskName $env:TW_TASK", name);

    public void End(string name) => Ps("Stop-ScheduledTask -TaskName $env:TW_TASK", name);

    // A stopped task can leave its child running. The older Bot-Pass.js and
    // the real game servers use the same relative script name. The server
    // loads scam_native.node from its working directory (scampNative.ts),
    // so its module identifies that folder even after its parent has gone.
    public bool HasServer(string serverDir)
    {
        const string query = """
            $scriptPath = Join-Path $env:TW_TASK 'dist_back\skymp5-server.js'
            $native = Join-Path $env:TW_TASK 'scam_native.node'
            $absolute = '(?:^|[\s"])' + [regex]::Escape($scriptPath) + '(?=[\s"]|$)'
            $relative = '^\s*(?:"[^"]+"|\S+)\s+"?(?:\.\\)?dist_back\\skymp5-server\.js"?(?:\s|$)'
            foreach ($node in Get-CimInstance Win32_Process -Filter "Name='node.exe'" -Property ProcessId,CommandLine) {
                if ([string]::IsNullOrWhiteSpace($node.CommandLine)) { throw 'unreadable process' }
                $line = $node.CommandLine.Replace('/', '\')
                if ($line -match $absolute) { return 'busy' }
                if ($line -notmatch $relative) { continue }
                $paths = @((Get-Process -Id $node.ProcessId).Modules | Where-Object ModuleName -eq 'scam_native.node' | ForEach-Object FileName)
                if (!$paths.Count -or $paths -contains $native) { return 'busy' }
            }
            'idle'
            """;
        try
        {
            return Ps(query, Path.GetFullPath(serverDir)) switch
            {
                "idle" => false,
                "busy" => true,
                _ => throw new InvalidOperationException()
            };
        }
        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            throw new InvalidOperationException("could not check whether the trial server is still running");
        }
    }

    public TaskInfo Info(string name)
    {
        var said = Ps("$t = Get-ScheduledTask -TaskName $env:TW_TASK; $i = $t | Get-ScheduledTaskInfo; " +
                      "'{0}|{1}|{2}' -f $t.State, $i.LastRunTime.ToUniversalTime().ToString('o'), $i.LastTaskResult", name);
        var p = said.Split('|');
        if (p.Length != 3) throw new InvalidOperationException($"the task {name}: Task Scheduler said \"{said}\"");
        var last = DateTime.TryParse(p[1], null, System.Globalization.DateTimeStyles.RoundtripKind, out var t) ? t.ToUniversalTime() : DateTime.MinValue;
        return new TaskInfo(p[0], last, int.TryParse(p[2], out var r) ? r : -1);
    }
}

/// <summary>One line of a pass, as Bot-Pass.js wrote it.</summary>
public sealed class PassLine
{
    public string Step { get; set; } = "";
    public bool Ok { get; set; }
    public string Detail { get; set; } = "";
}

public sealed class PassResult
{
    public int Schema { get; set; }
    public bool Ok { get; set; }
    public List<PassLine> Lines { get; set; } = new();
    public string Blob { get; set; } = "";
    public List<string> Tail { get; set; } = new();
}

public sealed class BotPass(EnvConfig env, ITasks tasks)
{
    /// <summary>The file of the bot part the task runs. The rest of the part
    /// is whatever that file needs beside it, and the copy takes the part
    /// whole, so the bot can carry more (the voice service it joins, #5196)
    /// without this agent having to know each file by name.</summary>
    public const string Runs = "Bot-Pass.js";

    /// <summary>Settings that reach outside the box or hold a secret, which a
    /// throwaway copy has no use for.</summary>
    public static readonly string[] Dropped = ["discordAuth", "metricsAuth", "masterKey", "additionalServerSettings", "gamemodePath", "databaseUri", "databaseUriFile"];

    public static readonly string[] FiveMasters = ["Skyrim.esm", "Update.esm", "Dawnguard.esm", "HearthFires.esm", "Dragonborn.esm"];
    static readonly string[] GameFileKinds = [".esm", ".esp", ".esl", ".bsa"];
    /// <summary>What the agent and the server write in a data folder, which
    /// the copy makes for itself or has no use for.</summary>
    static bool AgentOrServerMade(string name) =>
        name.Equals("stop.json", StringComparison.OrdinalIgnoreCase) ||
        name.Equals("manifest.json", StringComparison.OrdinalIgnoreCase) ||
        name.Equals("thornswood-deploy.json", StringComparison.OrdinalIgnoreCase) ||
        (name.StartsWith("deploy-", StringComparison.OrdinalIgnoreCase) && name.EndsWith(".log", StringComparison.OrdinalIgnoreCase));

    public TimeSpan Tick { get; set; } = TimeSpan.FromSeconds(2);
    /// <summary>The ports in use on this machine: UDP, then TCP. A test stands one in.</summary>
    public Func<(HashSet<int> udp, HashSet<int> tcp)> InUse { get; set; } = () =>
    {
        var ip = IPGlobalProperties.GetIPGlobalProperties();
        return (ip.GetActiveUdpListeners().Select(e => e.Port).ToHashSet(), ip.GetActiveTcpListeners().Select(e => e.Port).ToHashSet());
    };

    public string Root => env.BotPassRoot;
    public string RunDir => Path.Combine(Root, "run");
    public string ServerDir => Path.Combine(RunDir, "server");
    public string BotDir => Path.Combine(RunDir, "bot");
    public string ResultPath => Path.Combine(RunDir, "result.json");
    public string PluginDir => Path.Combine(Root, "plugins");

    public string PassLogPath => Path.Combine(RunDir, "bot-pass.log");
    /// <summary>Where each pass's logs are kept once the next pass needs the
    /// run folder: passes\&lt;when it last wrote&gt;-&lt;its Deployment&gt;.</summary>
    public string KeptDir => Path.Combine(Root, "passes");
    /// <summary>How many kept passes stay, the newest; and how much of each
    /// log, its end, so a server that wrote without end cannot fill the disk.</summary>
    public const int KeepPasses = 30;
    public const long KeepBytes = 8L << 20;
    /// <summary>The file in the run folder naming the pass's Deployment.</summary>
    public const string PassName = "pass.txt";
    static readonly string[] PassFiles = ["bot-pass.log", "server/bot-pass-server.log", "result.json", PassName];

    static string PlainName(string name) => new(name.Where(c => char.IsAsciiLetterOrDigit(c) || c == '-').Take(64).ToArray());

    /// <summary>Copies the last pass's logs out of the run folder before it is
    /// emptied, so no pass's measurement is lost to the next one: Deployment
    /// 7480554210's copy held the only record of where its pass hung, and the
    /// next pass would have emptied it. A pass made before pass.txt is kept
    /// as "unnamed". Returns the folder, or null when there was nothing.</summary>
    public string? KeepLast(Action<string> log)
    {
        // A saved-world check left behind by a service stop is private.
        if (File.Exists(Path.Combine(RunDir, "start.json"))) return null;
        var present = PassFiles.Select(r => (r, at: Path.Combine(RunDir, r.Replace('/', Path.DirectorySeparatorChar)))).Where(x => File.Exists(x.at)).ToList();
        if (present.Count == 0 || present.All(x => x.r == PassName)) return null;
        var named = Path.Combine(RunDir, PassName);
        var name = File.Exists(named) ? PlainName(File.ReadAllText(named).Trim()) : "";
        var when = present.Max(x => File.GetLastWriteTimeUtc(x.at));
        var dir = Path.Combine(KeptDir, $"{when:yyyyMMdd-HHmmss}-{(name == "" ? "unnamed" : name)}");
        foreach (var (r, at) in present)
        {
            var to = Path.Combine(dir, Path.GetFileName(r));
            Directory.CreateDirectory(dir);
            using var src = Files.OpenShared(at);
            using var dst = new FileStream(to, FileMode.Create, FileAccess.Write, FileShare.None);
            if (src.Length > KeepBytes)
            {
                dst.Write(Encoding.UTF8.GetBytes($"[the first {src.Length - KeepBytes} bytes of {src.Length} were left out; this is its end]\n"));
                src.Seek(src.Length - KeepBytes, SeekOrigin.Begin);
            }
            src.CopyTo(dst);
            dst.Flush(true);
        }
        foreach (var old in Directory.GetDirectories(KeptDir).OrderByDescending(Path.GetFileName, StringComparer.Ordinal).Skip(KeepPasses))
            Directory.Delete(old, true);
        log($"the last pass's logs are kept in {dir}");
        return dir;
    }
    public string ServerLogPath => Path.Combine(ServerDir, "bot-pass-server.log");

    /// <summary>What a running server writes at the top of its data folder,
    /// beside AgentOrServerMade: who is on, its log's state, the timeline, a
    /// restart, stop or profile asked for. It changes with every minute dev
    /// runs, and the copy's own server writes its own over it.</summary>
    static readonly string[] RunningServerMade = ["online.json", "thornswood-log.json", "lore-timeline.json", "restart.json", "stop.json", "profile.json", "profiles", "api"];

    /// <summary>Everything the made copy will run, each file by its path with
    /// its sha256: the engine, the gamemode and its tables, the settings, the
    /// data folder, the plugins and archives in the order the settings name
    /// them, and the bot. Left out is what differs between two copies of the
    /// same Release on the same dev and is not what a pass is about: the
    /// copy's own ports and password, dev's merchant ledger, which a trade on
    /// dev changes, and what a running server writes in its data folder.</summary>
    public SortedDictionary<string, string> Listing()
    {
        var all = new SortedDictionary<string, string>(StringComparer.Ordinal);
        void Add(string root, string under)
        {
            foreach (var f in Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories))
            {
                var parts = Path.GetRelativePath(root, f).Replace('\\', '/').Split('/');
                if (under == "server" && (parts[0] == "private" || parts is ["server-settings.json"])) continue;
                if (under == "server" && parts[0] == "data" && parts.Length > 1 &&
                    (RunningServerMade.Contains(parts[1], StringComparer.OrdinalIgnoreCase) || parts[1].EndsWith(".after.json", StringComparison.OrdinalIgnoreCase))) continue;
                all[under + "/" + string.Join('/', parts)] = ReleaseFetch.FileSha256(f);
            }
        }
        Add(ServerDir, "server");
        Add(BotDir, "bot");
        var settings = JsonNode.Parse(File.ReadAllText(Path.Combine(ServerDir, "server-settings.json")))!.AsObject();
        foreach (var k in new[] { "loadOrder", "archives" })
            if (settings[k] is JsonArray a)
                foreach (var p in a.Select(x => x!.GetValue<string>())) all["plugins/" + Path.GetFileName(p)] = ReleaseFetch.FileSha256(p);
        foreach (var k in new[] { "port", "thornswoodVoicePort", "password" }) settings.Remove(k);
        all["server/server-settings.json"] = Convert.ToHexStringLower(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(settings)));
        return all;
    }

    /// <summary>The copy that last passed: which pass it was, what it said,
    /// and its Listing.</summary>
    sealed class Passed
    {
        public string By { get; set; } = "";
        public string Summary { get; set; } = "";
        public Dictionary<string, string> Files { get; set; } = new();
    }

    static Passed? ReadPassed(string at, Action<string> log)
    {
        if (!File.Exists(at)) return null;
        try { return JsonSerializer.Deserialize<Passed>(File.ReadAllBytes(at)); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            log($"what last passed could not be read, so the pass is played: {e.Message}");
            return null;
        }
    }

    /// <summary>For a pass that wrote no result: where Bot-Pass.js had got to
    /// (bot-pass.log, which it writes as each step starts and ends), in the
    /// Deployment's log, and what the copy's server said last, quoted (#5268):
    /// a game server's own lines go where only the gate reads them, and the
    /// Deployment's log says where.</summary>
    void SayWhereItGot(Action<string> log, Quote quote)
    {
        SayTail(log, PassLogPath, 20, "the pass's own lines, last 20 (bot-pass.log)",
            "Bot-Pass.js wrote nothing to bot-pass.log, so node never ran it (or it stopped before its first line)",
            (what, tail) => { log($"--- {what} ---"); foreach (var l in Server.Redact(tail)) log("  " + l); });
        SayTail(log, ServerLogPath, 40, "the copy's server said, last 40 lines (bot-pass-server.log)",
            "the copy's server wrote nothing to bot-pass-server.log, so it was never started", quote);
    }

    static void SayTail(Action<string> log, string at, int n, string what, string none, Quote say)
    {
        List<string> tail;
        try
        {
            tail = [];
            if (File.Exists(at))
            {
                // Its last 64 KiB: the log of a pass that ran on can be long.
                using var f = Files.OpenShared(at);
                f.Seek(Math.Max(0, f.Length - (64 << 10)), SeekOrigin.Begin);
                using var ms = new MemoryStream();
                f.CopyTo(ms);
                tail = Encoding.UTF8.GetString(ms.ToArray()).Replace("\r\n", "\n").Split('\n').Where(l => l != "").TakeLast(n).ToList();
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log($"{Path.GetFileName(at)} could not be read: {e.Message}"); return; }
        if (tail.Count == 0) { log(none); return; }
        say(what, tail);
    }

    /// <summary>Makes the copy, runs the task, reads what it wrote. files are
    /// the Release's gamemode and bot parts, each held to the signed manifest;
    /// bot names the files of the bot part, which go into the copy's bot
    /// folder, every one of them.
    /// serverZip, when given, is the server build the Deployment swaps dev
    /// onto (#5219), held to the signed manifest too: the copy runs that
    /// engine and not dev's, so the pass checks what dev will run.
    /// passedAt, when given, is the file the last copy that passed is written
    /// down in, and a copy that is that one, file for file, has its answer
    /// already: a merge's Release is tried before it is published, and its
    /// Deployment to Dev a minute later plays the same pass again only when
    /// something in the copy is another (#10109).</summary>
    public async Task<Outcome> Run(IReadOnlyDictionary<string, string> files, IReadOnlyCollection<string> bot, Action<string> log, Quote quote, CancellationToken ct, string? serverZip = null, string name = "",
        IReadOnlyDictionary<string, string>? staged = null, IReadOnlyList<string>? order = null, string? scripts = null, string passedAt = "")
    {
        if (!bot.Contains(Runs)) return new Outcome("failure", $"not applied: the Release's bot part has no {Runs}, and dev's deploys wait on the bot pass");
        foreach (var n in bot.Concat(Server.ReloadFiles))
            if (!files.ContainsKey(n)) return new Outcome("failure", $"not applied: the Release has no {n}, and dev's deploys wait on the bot pass");
        string why;
        TaskInfo before;
        using (var turn = TakeTurn(log, out why))
        {
            if (turn == null) return new Outcome("failure", "not applied: " + why);
            // A previous agent may have stopped while its task was still
            // using the folder. Check before archiving, clearing or reusing it.
            try
            {
                before = tasks.Info(env.BotPassTask);
                if (before.State != "Ready")
                {
                    log($"the bot pass task is still {before.State} from {before.LastRun:yyyy-MM-dd HH:mm:ss}Z; nothing was started");
                    return new Outcome("failure", $"not applied: the bot pass task is still {before.State} from {before.LastRun:HH:mm}Z");
                }
                if (tasks.HasServer(ServerDir))
                    return new Outcome("failure", "not applied: the previous trial server is still running");
            }
            catch (InvalidOperationException e) { return new Outcome("failure", "not applied: the bot pass could not be read: " + e.Message); }
            try { why = Prepare(files, bot, log, serverZip, name, staged, order, scripts); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or InvalidDataException) { why = e.Message; }
        }
        if (why != "") return new Outcome("failure", "not applied: the bot pass copy could not be made: " + why);

        // Read before the task starts, which may write in the copy.
        SortedDictionary<string, string>? made = null;
        if (passedAt != "")
        {
            try { made = Listing(); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return new Outcome("failure", "not applied: the bot pass copy could not be read back: " + e.Message); }
            if (ReadPassed(passedAt, log) is { } last)
            {
                var other = made.Where(kv => last.Files.GetValueOrDefault(kv.Key) != kv.Value).Select(kv => kv.Key).Concat(last.Files.Keys.Where(k => !made.ContainsKey(k))).ToList();
                if (other.Count == 0)
                {
                    log($"this copy is the one {last.By} passed on, all {made.Count} files the same, so the pass is not played again");
                    return new Outcome("success", $"{last.Summary}, by {last.By} on this same copy");
                }
                log($"the copy is not the one that last passed ({last.By}): {other.Count} file(s) differ, {string.Join(", ", other.Take(5))}{(other.Count > 5 ? " and others" : "")}");
            }
        }

        // Task Scheduler ignores a second start (IgnoreNew). A task that
        // ran during preparation could also have written its own result.
        try
        {
            var now = tasks.Info(env.BotPassTask);
            if (now.State != "Ready" || now.LastRun != before.LastRun)
                return new Outcome("failure", "not applied: the bot pass task changed while the copy was made; nothing was started");
        }
        catch (InvalidOperationException e) { return new Outcome("failure", "not applied: the bot pass could not be read: " + e.Message); }
        var started = DateTime.UtcNow;
        try { tasks.Start(env.BotPassTask); }
        catch (InvalidOperationException e) { return new Outcome("failure", "not applied: the bot pass did not start: " + e.Message); }
        log($"the task {env.BotPassTask} started; waiting up to {env.BotPassSeconds} s for it to end");

        var deadline = started + TimeSpan.FromSeconds(env.BotPassSeconds);
        TaskInfo info;
        while (true)
        {
            try { info = tasks.Info(env.BotPassTask); }
            catch (InvalidOperationException e) { return new Outcome("failure", "not applied: the bot pass could not be read: " + e.Message); }
            // Ended: Task Scheduler has a run newer than the one it had before
            // the start, and it is not running now. Its own record is set
            // against its own record, never against the agent's clock: on the
            // box it writes a run down 13 to 15 s before the time the agent
            // read just before starting it, so "began at or after the start"
            // never held, and a pass that ended OK in 15 s was waited on for
            // the whole limit (Deployments 7480554210 and 7482471512, #5380).
            // The run before is settled: a running task is refused above.
            var ran = info.LastRun > before.LastRun;
            if (info.State is not ("Running" or "Queued") && ran) break;
            if (DateTime.UtcNow > deadline)
            {
                // What it had got to, so a pass that runs out says where
                // (Deployment 7480554210 said only that it ran out).
                log($"Task Scheduler at the limit: {info.State}, last run {info.LastRun:yyyy-MM-dd HH:mm:ss}Z" + (ran ? ", this run" : $", the run it had before this start ({before.LastRun:yyyy-MM-dd HH:mm:ss}Z), so this start never ran"));
                try { tasks.End(env.BotPassTask); log("the bot pass was still running at its time limit and was stopped"); }
                catch (InvalidOperationException e) { log("the bot pass was still running at its time limit and could not be stopped: " + e.Message); }
                SayWhereItGot(log, quote);
                return new Outcome("failure", $"not applied: the bot pass did not end within {env.BotPassSeconds} s");
            }
            try { await Task.Delay(Tick, ct); } catch (OperationCanceledException) { tasks.End(env.BotPassTask); throw; }
        }

        PassResult? r = null;
        try
        {
            var fi = new FileInfo(ResultPath);
            if (fi.Exists && fi.Length <= 1 << 20) r = JsonSerializer.Deserialize<PassResult>(Files.ReadShared(ResultPath), new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
            else if (fi.Exists) why = "its result.json is over 1 MB";
        }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { why = "its result.json does not read: " + e.Message; }
        if (r == null || r.Schema != 1)
        {
            why = why != "" ? why : r == null ? "it wrote no result.json" : $"its result.json is schema {r.Schema}, and this agent reads 1";
            SayWhereItGot(log, quote);
            return new Outcome("failure", $"not applied: the bot pass ended (Task Scheduler says {info.LastResult}) and {why}; its log is {ServerLogPath}");
        }
        // Network addresses stay on the box, as in a server log (Server.Redact).
        foreach (var l in r.Lines) l.Detail = Server.Redact([l.Detail]).First();
        foreach (var l in r.Lines) log($"  {(l.Ok ? "PASS" : "FAIL")}  {l.Step}: {l.Detail}");
        var bad = r.Lines.FirstOrDefault(l => !l.Ok);
        if (r.Ok && bad == null && r.Lines.Count > 0)
        {
            var ok = new Outcome("success", $"bot pass: {r.Lines.Count} of {r.Lines.Count} passed");
            if (made != null)
            {
                try { Files.WriteWhole(passedAt, JsonSerializer.SerializeToUtf8Bytes(new Passed { By = PlainName(name), Summary = ok.Summary, Files = new(made) })); }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log($"that this copy passed could not be written down, so the next pass is played whatever it is on: {e.Message}"); }
            }
            return ok;
        }
        quote("the copy's server said, last lines", r.Tail);
        return new Outcome("failure", bad != null ? $"not applied: the bot pass failed at {bad.Step}: {bad.Detail}" : "not applied: the bot pass says it failed and names no step");
    }

    Turn? TakeTurn(Action<string> log, out string why)
    {
        why = "";
        try { return Turn.Take(env.Turn, "the deploy agent's bot pass copy", TimeSpan.FromSeconds(env.TurnSeconds), log); }
        catch (Exception e) when (e is TimeoutException or IOException or UnauthorizedAccessException) { why = e.Message; return null; }
    }

    /// <summary>The copy, made fresh: "" when it is ready, else why not.
    /// staged is what the Deployment puts in beside the gamemode, by its path
    /// under the server's root ("plugins/Thornswood-Content.esp", ServerPlugins
    /// and ServerOrder): each plugin of it is read from there, not from dev.
    /// order, when given, is the load order the Deployment writes (#6209),
    /// read in place of dev's.</summary>
    public string Prepare(IReadOnlyDictionary<string, string> files, IReadOnlyCollection<string> bot, Action<string> log, string? serverZip = null, string passName = "",
        IReadOnlyDictionary<string, string>? staged = null, IReadOnlyList<string>? order = null, string? scripts = null)
    {
        if (!Directory.Exists(RunDir)) return $"{RunDir} is not there; Install-DeployAgent.ps1 makes it with the task";
        // The folder stays, with the rights the installer gave the task on it;
        // what is in it is the last pass's and goes, once its logs are kept.
        KeepLast(log);
        foreach (var d in Directory.EnumerateDirectories(RunDir)) Directory.Delete(d, true);
        foreach (var f in Directory.EnumerateFiles(RunDir)) File.Delete(f);
        File.WriteAllText(Path.Combine(RunDir, PassName), PlainName(passName));

        var dev = env.Root;
        var settings = JsonNode.Parse(File.ReadAllText(Path.Combine(dev, "server-settings.json")).TrimStart('﻿'))?.AsObject()
            ?? throw new InvalidDataException("dev's server-settings.json is not an object");

        // The engine: dev's, or the server build the Deployment swaps dev
        // onto, whose fork files (data\scripts among them) go in after the
        // data folder below.
        if (serverZip == null)
        {
            foreach (var name in new[] { "scam_native.node", "package.json" })
            {
                var at = Path.Combine(dev, name);
                if (File.Exists(at)) Files.Copy(at, Path.Combine(ServerDir, name));
                else if (name == "scam_native.node") return "dev has no scam_native.node";
            }
            var back = Path.Combine(dev, "dist_back");
            if (!File.Exists(Path.Combine(back, "skymp5-server.js"))) return "dev has no dist_back\\skymp5-server.js";
            CopyTree(back, Path.Combine(ServerDir, "dist_back"), _ => true);
        }
        foreach (var dll in Directory.EnumerateFiles(dev, "*.dll")) Files.Copy(dll, Path.Combine(ServerDir, Path.GetFileName(dll)));
        foreach (var n in Server.ReloadFiles) Files.Copy(files[n], Path.Combine(ServerDir, n));
        foreach (var n in bot) Files.Copy(files[n], Path.Combine(BotDir, n));
        // The tables the gamemode reads beside it (#5191): the Release's, or,
        // when it carries none, dev's own, which the Deployment leaves in place.
        var devTables = Path.Combine(dev, Tables.Dir);
        if (files.TryGetValue(Tables.Zip, out var tablesZip)) Tables.Expand(tablesZip, Path.Combine(ServerDir, Tables.Dir));
        else if (Directory.Exists(devTables)) Tables.CopyDir(devTables, Path.Combine(ServerDir, Tables.Dir));

        // The data folder, without the game files, which are read where the
        // bot pass keeps them.
        var dataSetting = settings["dataDir"]?.GetValue<string>() ?? "data";
        var devData = Path.IsPathRooted(dataSetting) ? dataSetting : Path.Combine(dev, dataSetting);
        if (!Directory.Exists(devData)) return $"dev's data folder {devData} is not there";
        var devScripts = Path.Combine(devData, "scripts") + Path.DirectorySeparatorChar;
        CopyTree(devData, Path.Combine(ServerDir, "data"), f =>
            !GameFileKinds.Contains(Path.GetExtension(f).ToLowerInvariant()) && !AgentOrServerMade(Path.GetFileName(f)) &&
            !(serverZip != null && f.StartsWith(devScripts, StringComparison.OrdinalIgnoreCase)));
        // The game's scripts (#8189): the folder the Deployment lays out, in
        // place of dev's, which the data folder above brought.
        if (scripts != null)
        {
            var copyScripts = Path.Combine(ServerDir, "data", ServerScripts.Dir);
            if (Directory.Exists(copyScripts)) Directory.Delete(copyScripts, true);
            ServerScripts.CopyDir(scripts, copyScripts);
            log($"the copy runs the game's scripts the Deployment lays out, not dev's");
        }
        if (serverZip != null)
        {
            var sums = ServerBuild.Expand(serverZip, ServerDir, out _);
            if (!sums.ContainsKey("scam_native.node") || !sums.ContainsKey("dist_back/skymp5-server.js"))
                return "the new server build has no scam_native.node or dist_back\\skymp5-server.js";
            log($"the copy runs the new server build ({sums.Count} fork file(s)), not dev's");
        }

        string Resolve(string entry) => Path.IsPathRooted(entry) || entry.Contains(":\\") ? entry : Path.Combine(devData, entry);
        var loads = order?.ToList() ?? (settings["loadOrder"] is JsonArray lo ? lo.Select(x => x!.GetValue<string>()).ToList() : FiveMasters.ToList());
        if (order != null) log($"the copy loads the {loads.Count} plugins of the order the Deployment writes, not dev's");
        var copied = 0;
        var placed = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        string Cache(string entry, string what)
        {
            var from = Resolve(entry);
            var name = Path.GetFileName(from.Replace('\\', '/').TrimEnd('/'));
            // What the Deployment puts in is read from its stage (#6175, #6209).
            if (staged != null && staged.TryGetValue(ServerPlugins.Dir + "/" + name, out var put)) from = put;
            if (!File.Exists(from)) throw new InvalidDataException($"{entry} is in dev's {what} but not on disk at {from}");
            if (placed.TryGetValue(name, out var other) && !string.Equals(other, from, StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException($"dev's {what} names two files called {name} ({other} and {from})");
            placed[name] = from;
            var to = Path.Combine(PluginDir, name);
            var src = new FileInfo(from);
            var have = new FileInfo(to);
            if (!have.Exists || have.Length != src.Length || have.LastWriteTimeUtc != src.LastWriteTimeUtc)
            {
                Files.Copy(from, to);
                File.SetLastWriteTimeUtc(to, src.LastWriteTimeUtc);
                copied++;
            }
            return to;
        }
        var newOrder = new JsonArray();
        foreach (var p in loads) newOrder.Add(Cache(p, "load order"));
        settings["loadOrder"] = newOrder;
        // The plugins whose forms the Deployment's settings let go go with
        // its order, so the copy loads dev's saves the way the server will.
        if (staged != null && staged.TryGetValue(ServerOrder.Settings, out var stagedSettings))
        {
            var put = JsonNode.Parse(File.ReadAllText(stagedSettings).TrimStart('\uFEFF'));
            var forget = put?["forgetPlugins"];
            if (forget is JsonArray) settings["forgetPlugins"] = forget.DeepClone();
            else settings.Remove("forgetPlugins");
            // The folders the engine reads the game's scripts from (#8189),
            // as the Deployment writes them.
            var folders = put?[ServerScripts.Setting];
            if (folders is JsonArray) settings[ServerScripts.Setting] = folders.DeepClone();
            else settings.Remove(ServerScripts.Setting);
            // Where a new character starts is a form id of that order.
            if (put?["startPoints"] is JsonArray starts) settings["startPoints"] = starts.DeepClone();
        }
        if (settings["archives"] is JsonArray ar)
        {
            var newAr = new JsonArray();
            foreach (var a in ar) newAr.Add(Cache(a!.GetValue<string>(), "archives"));
            settings["archives"] = newAr;
        }
        log($"the copy reads {placed.Count} plugin and archive file(s) from {PluginDir}; {copied} were new or changed on dev");

        // Its ports, away from every server's and from what is in use now.
        var (udp, tcp) = InUse();
        var reserved = new HashSet<int> { 7777, 7778, 3000, 7787, 7788, 7789 };
        foreach (var k in new[] { "port", "thornswoodVoicePort" })
            if (settings[k] is JsonValue v && v.TryGetValue<int>(out var n)) { reserved.Add(n); reserved.Add(n + 1); }
        int port = 0, voice = 0;
        for (var c = 7900; c <= 7996 && port == 0; c++)
        {
            if (reserved.Contains(c) || reserved.Contains(c + 1) || udp.Contains(c) || tcp.Contains(c) || tcp.Contains(c + 1)) continue;
            port = c;
        }
        if (port == 0) return "no free port from 7900 to 7996 for the copy";
        for (var c = port + 2; c <= 7998 && voice == 0; c++)
            if (!reserved.Contains(c) && !tcp.Contains(c)) voice = c;
        if (voice == 0) return $"no free voice port above {port}";

        // Dev's private folder, read before the copy's settings name its own.
        var privSetting = settings["privDir"]?.GetValue<string>() ?? "private";
        var devPrivate = Path.IsPathRooted(privSetting) ? privSetting : Path.Combine(dev, privSetting);

        foreach (var k in Dropped) settings.Remove(k);
        settings["listenHost"] = "127.0.0.1";
        settings["uiListenHost"] = "127.0.0.1";
        settings["port"] = port;
        settings["thornswoodVoicePort"] = voice;
        settings["thornswoodRequirePass"] = false;
        settings["offlineMode"] = true;
        settings["master"] = "";
        settings["password"] = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(16));
        settings["name"] = (settings["name"]?.GetValue<string>() ?? "Thornswood") + " (bot pass)";
        settings["dataDir"] = "data";
        settings["privDir"] = "private";
        settings["databaseDriver"] = "file";
        settings["databaseName"] = "world";
        Directory.CreateDirectory(Path.Combine(ServerDir, "private"));
        var ledger = 0;
        foreach (var name in Ledger)
        {
            var at = Path.Combine(devPrivate, name);
            if (!File.Exists(at)) continue;
            Files.Copy(at, Path.Combine(ServerDir, "private", name));
            ledger++;
        }
        log(ledger == Ledger.Length
            ? "the copy has dev's merchant ledger and its mark, so its NPC runtime starts as dev's does"
            : $"dev has {ledger} of the merchant ledger's {Ledger.Length} files in {devPrivate}, so the copy's NPC runtime does not start, as dev's would not");
        Files.WriteWhole(Path.Combine(ServerDir, "server-settings.json"),
            JsonSerializer.SerializeToUtf8Bytes(settings, new JsonSerializerOptions { WriteIndented = true }));
        log($"the copy is ready in {ServerDir}: game port {port}, resources {port + 1}, voice {voice}, an empty world, and of dev's private folder only the merchant ledger");
        return "";
    }

    /// <summary>The merchant ledger and its first-start mark, the only files
    /// of dev's private folder the copy gets (npc-merchant-purses.ts,
    /// requireMerchantEvidence).</summary>
    public static readonly string[] Ledger = ["merchant-ledger.json", "merchant-ledger.initialized"];

    static void CopyTree(string from, string to, Func<string, bool> take)
    {
        Directory.CreateDirectory(to);
        foreach (var f in Directory.EnumerateFiles(from))
            if (take(f)) Files.Copy(f, Path.Combine(to, Path.GetFileName(f)));
        foreach (var d in Directory.EnumerateDirectories(from))
            CopyTree(d, Path.Combine(to, Path.GetFileName(d)), take);
    }
}
