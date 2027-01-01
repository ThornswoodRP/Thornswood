#nullable enable
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Thornswood.DeployAgent;

/// <summary>How an apply went, in the words a Deployment status takes:
/// success; failure (refused or did not take, and the server runs what it ran
/// before); error (the server may not run what it ran before, or the agent
/// could not finish).</summary>
public sealed record Outcome(string State, string Summary, string Blob = "", string Prev = "");

/// <summary>One game server folder the agent applies a gamemode to.</summary>
public sealed class Server(EnvConfig env, HttpClient http)
{
    public EnvConfig Env => env;
    public TimeSpan Tick { get; set; } = TimeSpan.FromMilliseconds(500);
    public Func<DateTime> Now { get; set; } = () => DateTime.Now;

    /// <summary>The files a reload puts in, in order: the stamp first, so the
    /// gamemode is never loaded beside a stamp naming the one before it.</summary>
    public static readonly string[] ReloadFiles = ["thornswood-build.json", "gamemode.js"];

    string Root => env.Root;

    /// <summary>The server this applies to, in its success line: "dev" or
    /// "main". Every Outcome said "dev runs ..." until 9 Nov, the live
    /// server's first Main Deployment included.</summary>
    string Which => env.GitHubEnvironment.ToLowerInvariant();

    JsonElement Settings()
    {
        var text = File.ReadAllText(Path.Combine(Root, "server-settings.json")).TrimStart('﻿');
        using var d = JsonDocument.Parse(text);
        return d.RootElement.Clone();
    }

    /// <summary>Where the server keeps what it serves on its resources port.</summary>
    public string DataDir()
    {
        var d = "data";
        try { if (Settings().TryGetProperty("dataDir", out var v) && v.GetString() is { Length: > 0 } s) d = s; } catch (Exception e) when (e is IOException or JsonException) { }
        return Path.IsPathRooted(d) ? d : Path.Combine(Root, d);
    }

    /// <summary>Asks the health address once. The game server serves it from
    /// the process that loads the gamemode, so a 200 says that process runs and
    /// answers (Watch-Services.ps1 asks the same address).</summary>
    public async Task<string> Unhealthy(CancellationToken ct)
    {
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            cts.CancelAfter(TimeSpan.FromSeconds(15));
            using var res = await http.GetAsync(env.Health, cts.Token);
            return (int)res.StatusCode == 200 ? "" : $"{env.Health} answered HTTP {(int)res.StatusCode}";
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException)
        {
            return $"{env.Health} did not answer: {e.Message}";
        }
    }

    /// <summary>Why this server cannot take a reload, touching nothing, or ""
    /// when it can. The checks Reload.ps1 and Deploy-DevGamemode.ps1 make.</summary>
    async Task<string> Refusal(Action<string> log, CancellationToken ct)
    {
        JsonElement st;
        try { st = Settings(); }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { return "the server's settings do not read: " + e.Message; }
        var port = st.TryGetProperty("port", out var p) && p.ValueKind == JsonValueKind.Number ? p.GetInt32() : 0;
        if (env.LivePort != 0 && port == env.LivePort) return $"{Root} is on port {port}, which is the live server";
        if (env.RequirePort != 0 && port != env.RequirePort) return $"{Root} is on port {port}, not {env.RequirePort}, so it is not the server this environment names";
        var gp = "gamemode.js";
        if (Directory.Exists(Path.Combine(Root, "skymp5-gamemode"))) gp = Path.Combine("skymp5-gamemode", "gamemode.js");
        if (st.TryGetProperty("gamemodePath", out var g) && g.GetString() is { Length: > 0 } gs) gp = gs;
        if (!Path.IsPathRooted(gp)) gp = Path.Combine(Root, gp);
        if (Path.GetFullPath(gp) != Path.GetFullPath(Path.Combine(Root, "gamemode.js")))
            return $"the server loads its gamemode from {gp}, not {Path.Combine(Root, "gamemode.js")}";
        var engine = Path.Combine(Root, "dist_back", "skymp5-server.js");
        try
        {
            if (!File.ReadAllText(engine).Contains("[thornswood] gamemode did not load; the error is above"))
                return "the engine on the box does not say how a gamemode load went (it needs the fork from Thornswood #3196)";
        }
        catch (IOException e) { return $"the engine at {engine} does not read: {e.Message}"; }
        var sick = await Unhealthy(ct);
        if (sick != "")
        {
            log("health: " + sick);
            return "the server does not answer its health address, so it is not running; the agent reloads a running server only";
        }
        return "";
    }

    /// <summary>Puts a new gamemode.js and its stamp into a running server and
    /// holds the server to loading it, the way Reload.ps1 does:
    ///  - the server folders' turn first (#3247), held to the end;
    ///  - what it replaces is copied into &lt;root&gt;\.prev-&lt;stamp&gt; (gamemode.js,
    ///    thornswood-build.json, server-settings.json, the deploy record and the
    ///    gamemode-tables folder), the set a swap keeps;
    ///  - each new file is staged in &lt;root&gt;\.agent-stage-&lt;stamp&gt; and moved
    ///    over the old one in one rename: the tables folder first (#5191), then
    ///    the stamp, then gamemode.js, whose arrival is what the server reloads
    ///    on, so the reload reads the new tables;
    ///  - server.log has to say the new blob and the new tables tree loaded,
    ///    then the health address has to answer;
    ///  - when either does not happen the old files go back the same way and
    ///    the old blob has to load again. Only if that fails too is the server
    ///    left for a restart, which this slice does not make, and it says so.</summary>
    public async Task<Outcome> ApplyGamemode(IReadOnlyDictionary<string, string> files, string tag, string who, Action<string> log, Quote quote, CancellationToken ct)
    {
        foreach (var n in ReloadFiles)
            if (!files.ContainsKey(n)) return new Outcome("failure", "the Release's gamemode part has no " + n);
        var why = await Refusal(log, ct);
        if (why != "") return new Outcome("failure", "not applied: " + why);
        Turn turn;
        try { turn = Turn.Take(env.Turn, who, TimeSpan.FromSeconds(env.TurnSeconds), log); }
        catch (Exception e) when (e is TimeoutException or IOException or UnauthorizedAccessException) { return new Outcome("failure", "not applied: " + e.Message); }
        using var _ = turn;
        var held = MainSaveHold();
        if (held != "") return new Outcome("error", held);

        var stamp = Swap.FreeStamp(Root, Now());
        var prevName = ".prev-" + stamp;
        var prev = Path.Combine(Root, prevName);
        // Not .stage-*: Deploy-DevGamemode.ps1 clears every .stage-* it finds
        // before it takes the turn. Inside the root, so a file moved in carries
        // the root's permissions, which the server's account reads.
        var stage = Path.Combine(Root, ".agent-stage-" + stamp);
        var gm = Path.Combine(Root, "gamemode.js");
        var tablesAt = Path.Combine(Root, Tables.Dir);

        try
        {
            foreach (var rel in ReloadFiles.Append("server-settings.json"))
            {
                var at = Path.Combine(Root, rel);
                if (File.Exists(at)) Files.Copy(at, Path.Combine(prev, rel));
            }
            var rec = Path.Combine(DataDir(), "thornswood-deploy.json");
            var relRec = Path.GetRelativePath(Root, rec);
            if (!relRec.StartsWith("..") && File.Exists(rec)) Files.Copy(rec, Path.Combine(prev, relRec));
            if (Directory.Exists(tablesAt)) Tables.CopyDir(tablesAt, Path.Combine(prev, Tables.Dir));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            TryDelete(prev);
            return new Outcome("failure", $"not applied: the running files could not be kept in {prevName}: {e.Message}");
        }
        var withTables = files.ContainsKey(Tables.Zip);
        try
        {
            foreach (var rel in ReloadFiles) Files.Copy(files[rel], Path.Combine(stage, rel));
            if (withTables) Tables.Expand(files[Tables.Zip], Path.Combine(stage, Tables.Dir));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            TryDelete(stage);
            return new Outcome("failure", "not applied: the new files could not be staged: " + e.Message, Prev: prevName);
        }

        var oldBlob = Files.GamemodeBlob(gm);
        var newBlob = Files.GamemodeBlob(Path.Combine(stage, "gamemode.js"));
        var oldTree = Tables.Tree(tablesAt);
        // A Release from before #5191 carries no tables and leaves the folder as it is.
        var newTree = withTables ? Tables.Tree(Path.Combine(stage, Tables.Dir)) : oldTree;
        var changes = oldBlob != newBlob || oldTree != newTree;
        // A load is held to a tables tree only when the gamemode loading it
        // reads tables, which is known from that gamemode.js and not from the
        // folder: a gamemode from before #5191 beside a folder a later one
        // left logs no tree, and a Release put back across #5191 is one.
        var newHeld = Tables.Reads(Path.Combine(stage, "gamemode.js")) ? newTree : "";
        var oldHeld = Tables.Reads(gm) ? oldTree : "";
        log($"the running gamemode is git blob {oldBlob}" + (oldTree != "" ? $" with tables tree {oldTree}" : "") + $"; it, its stamp and its tables are kept in {prevName}");

        var sl = new ServerLog(Root);
        sl.Mark();
        var placed = new List<string>();
        // Written before the first file goes in (#9605).
        why = Keep(prevName, stage, (withTables ? new[] { Tables.Dir } : []).Concat(ReloadFiles).Select(r => new SwapNote.Item(r, r, Path.Exists(Path.Combine(Root, r)))));
        if (why != "") { TryDelete(stage); return new Outcome("failure", "not applied: " + why, Prev: prevName); }
        // The tables first: the running gamemode read its own once, as it
        // loaded, so the folder can change under it, and the reload that
        // gamemode.js's arrival starts reads the new one.
        if (withTables)
        {
            why = SwapTables(Path.Combine(stage, Tables.Dir), tablesAt, Path.Combine(stage, Tables.Dir + ".old"));
            if (why == "") placed.Add(Tables.Dir);
        }
        foreach (var rel in why == "" ? ReloadFiles : [])
        {
            // While the engine runs and reads gamemode.js: a rename readers
            // cannot refuse (Files.Into), not MoveFileEx, which any open
            // handle on the old file refuses.
            try { Files.Into(Path.Combine(stage, rel), Path.Combine(Root, rel)); placed.Add(rel); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { why = $"could not put the new {rel} in place: {e.Message}"; break; }
        }
        var wait = TimeSpan.FromSeconds(env.LoadSeconds);
        if (why == "" && !changes) log($"the server already runs git blob {newBlob}" + (newTree != "" ? $" with tables tree {newTree}" : "") + ", so it has nothing to load; the stamp is the new one");
        if (why == "" && changes)
        {
            log($"put in git blob {newBlob}" + (newTree != "" ? $" and tables tree {newTree} ({Tables.Count(tablesAt)} tables)" : "") + $", waiting up to {env.LoadSeconds} seconds for server.log to say they loaded");
            var (got, said) = sl.AwaitLoad(newBlob, newHeld, wait, Tick);
            quote("server.log while the new gamemode loaded", said);
            if (got != "") why = "the new gamemode did not take: " + got;
        }
        if (why == "")
        {
            // The new files are in, so a stop of the agent no longer ends this
            // (#10700): cancelled, the question read as a server that is sick.
            var sick = await Unhealthy(CancellationToken.None);
            if (sick != "") why = "the health check failed after the load: " + sick;
            else log($"health: {env.Health} answers 200");
        }
        if (why == "") why = Forget();
        if (why == "")
        {
            TryDelete(stage);
            PruneOld(log);
            return new Outcome("success", $"{Which} runs gamemode blob {newBlob[..12]}" + (newTree != "" ? $" with tables tree {newTree[..12]}" : "") + ", reloaded with nobody dropped", newBlob, prevName);
        }

        // The way back: the old files from their copies in .prev, through the
        // stage, in the reverse order, and the old gamemode has to load again.
        log(why);
        if (changes && placed.Count > 0)
        {
            quote("server.log since the new gamemode went in, last lines", [.. sl.Tail]);
        }
        log("putting the previous files back");
        var clean = true;
        sl.Mark();
        // The tables go back first, as they went in first: the old gamemode.js
        // arriving is what starts the reload, and that load reads the folder,
        // so it has to be the old one by then. The files follow in the reverse
        // of the order they went in.
        var undo = placed.Where(r => r == Tables.Dir).Concat(Enumerable.Reverse(placed).Where(r => r != Tables.Dir)).ToList();
        foreach (var rel in undo)
        {
            var kept = Path.Combine(prev, rel);
            if (rel == Tables.Dir)
            {
                // The old folder back through the stage, or none when there was none.
                var back = Path.Combine(stage, Tables.Dir + ".back");
                var off = Path.Combine(stage, Tables.Dir + ".undone");
                try { if (Directory.Exists(kept)) Tables.CopyDir(kept, back); }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log($"COULD NOT PUT THE OLD {rel} BACK: {e.Message}"); clean = false; continue; }
                var swapWhy = Directory.Exists(back) ? SwapTables(back, tablesAt, off) : MoveAside(tablesAt, off);
                if (swapWhy != "") { log($"COULD NOT PUT THE OLD {rel} BACK: {swapWhy}"); clean = false; }
                continue;
            }
            if (!File.Exists(kept)) continue;
            try
            {
                Files.Copy(kept, Path.Combine(stage, rel));
                Files.Into(Path.Combine(stage, rel), Path.Combine(Root, rel));
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                log($"COULD NOT PUT THE OLD {rel} BACK: {e.Message}");
                clean = false;
            }
        }
        TryDelete(stage);
        if (clean)
        {
            var now = Files.GamemodeBlob(gm);
            var nowTree = Tables.Tree(tablesAt);
            if (now != oldBlob) { log($"gamemode.js is git blob {now} after the put-back, not the old {oldBlob}"); clean = false; }
            else if (nowTree != oldTree) { log($"the tables are git tree {nowTree} after the put-back, not the old {oldTree}"); clean = false; }
            else if (changes && placed.Contains("gamemode.js"))
            {
                log($"the old gamemode is back on disk, waiting up to {env.LoadSeconds} seconds for the server to load it");
                var (got, said) = sl.AwaitLoad(oldBlob, oldHeld, wait, Tick);
                quote("server.log while the old gamemode loaded again", said);
                if (got != "") { log("the old gamemode did not take either: " + got); clean = false; }
            }
        }
        if (clean && Forget() is { Length: > 0 } stays) { log(stays); clean = false; }
        return clean
            ? new Outcome("failure", Trim(why) + "; the previous gamemode is back and loaded", oldBlob, prevName)
            : FailedRollback("gamemode", tag, prevName);
    }

    // The log already names the full tag, the previous files and both failures.
    // Keep the recovery instructions intact even if the tag is unusually long
    // or the agent adds the voice result before GitHub cuts the status (#11189).
    Outcome FailedRollback(string part, string tag, string prevName)
    {
        var what = $"{env.GitHubEnvironment} {part} rollback failed.";
        var next = env.Approved
            ? "Run promote-main.yml for the last successful Main tag with Patrick's approval."
            : "The agent retries at startup or before the next release.";
        var message = $"{what} Tried {tag}. {next}";
        if (message.Length > 137) message = $"{what} Failed tag in log. {next}";
        return new Outcome("error", message, Prev: prevName);
    }

    // ---- a swap that did not end (#9605) -------------------------------------

    const string FinishesLater = "the agent finishes it before the next Release goes in, or as it starts";

    /// <summary>Writes the swap's note (SwapNote). "" when it is written.
    /// The live server gets none: finishing from one restarts the server, and
    /// there that is Patrick's to say.</summary>
    string Keep(string prevName, string stage, IEnumerable<SwapNote.Item> items)
    {
        if (env.Approved) return "";
        try
        {
            var port = Settings().TryGetProperty("port", out var p) && p.ValueKind == JsonValueKind.Number ? p.GetInt32() : 0;
            new SwapNote(prevName, Path.GetFileName(stage), port, [.. items]).Write(Root);
            return "";
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidDataException or JsonException) { return "what the swap is about to move could not be written down: " + e.Message; }
    }

    /// <summary>Removes the note, one whole set of files running. Left behind,
    /// it would have the next Deployment undo this one, so why it could not
    /// be removed counts as the swap not having ended.</summary>
    string Forget()
    {
        if (env.Approved) return "";
        try { SwapNote.Clear(Root); return ""; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return $"{SwapNote.Name} could not be removed: {e.Message}"; }
    }

    /// <summary>The gate's record of its runs (GateLog). A test names its own.</summary>
    public string GateRecord { get; set; } = GateLog.Default;

    static readonly Regex GateRunId = new(@"^\s*gate: gate run (\d{8}-\d{6}-[0-9a-f]+): ");

    // The longest hold there is, over the swap's own 10 minutes: the wait in
    // the gate's line has no end of its own, and a watchdog that started the
    // server then would have it write the same saves.
    const string SaveReason = "the gate may still be swapping items in the saves";
    // The agent starts with a restart hold and extends it for the save swap.
    // A renewal may only extend this Deployment's own live hold. A later
    // Deployment or an operator may have taken its place while the gate waited.
    bool OwnsMainHold(string who, bool forRecovery = false)
    {
        var file = Hold.FileFor(env.Watch, env.Task);
        try
        {
            if (File.Exists(file + ".checking")) return false;
            using var doc = JsonDocument.Parse(Files.ReadShared(file));
            var h = doc.RootElement;
            var now = DateTimeOffset.UtcNow;
            return h.TryGetProperty("target", out var target) && target.GetString() == env.Task &&
                h.TryGetProperty("by", out var by) && by.GetString() == who &&
                h.TryGetProperty("why", out var why) && why.GetString() == SaveReason &&
                h.TryGetProperty("set", out var start) && start.TryGetInt64(out var set) && set > 0 && set <= now.ToUnixTimeSeconds() &&
                h.TryGetProperty("until", out var end) && end.TryGetInt64(out var until) && until > set && until <= set + 7200 &&
                (forRecovery || (until > now.ToUnixTimeSeconds() && File.GetLastWriteTimeUtc(file).AddMinutes(120) > now.UtcDateTime));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException or FormatException)
        {
            return false;
        }
    }

    bool SavesHold(string who, Action<string> log)
    {
        if (env.Approved && !OwnsMainHold(who))
        {
            log("The active watchdog hold cannot be confirmed as this Main Deployment's. It was left alone.");
            return false;
        }
        return Hold.Set(env.Watch, env.Task, SaveReason, who, 120, log);
    }

    // Main has no automatic put-back. After a lost reply a second approved
    // Deployment must not replace the hold and start either build (#10775).
    internal string MainSaveHold()
    {
        if (!env.Approved || env.Watch == "") return "";
        var file = Hold.FileFor(env.Watch, env.Task);
        try
        {
            if (File.Exists(file + ".checking")) return "the watchdog hold is being checked, so the server stays as it is";
            using var doc = JsonDocument.Parse(Files.ReadShared(file));
            var h = doc.RootElement;
            if (h.TryGetProperty("why", out var why) && why.GetString() == SaveReason &&
                h.TryGetProperty("until", out var until) && until.GetInt64() > DateTimeOffset.UtcNow.ToUnixTimeSeconds())
                return "the gate may still be swapping items in the saves, so the server stays as it is under its watchdog hold";
            return "";
        }
        catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException)
        {
            // The watchdog renames a candidate before rechecking its expiry.
            // It can restore a fresh hold between the failed open and this check.
            return File.Exists(file + ".checking") || File.Exists(file)
                ? "the watchdog hold is being checked, so the server stays as it is"
                : "";
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException or FormatException)
        {
            return "the watchdog hold could not be read: " + e.Message;
        }
    }

    /// <summary>Writes in the note that the gate is about to be asked to swap
    /// items in the saves, and holds the watchdog back for it. "" when it is
    /// written; without it the gate is not asked.</summary>
    public string SavesBegin(string line, string who, Action<string> log)
    {
        if (env.Approved) return SavesHold(who, log) ? "" : "the watchdog hold could not be written";
        try
        {
            var note = SwapNote.Read(Root) ?? throw new InvalidDataException("there is no " + SwapNote.Name);
            (note with { Saves = new(line, DateTime.UtcNow.ToString(GateLog.When, System.Globalization.CultureInfo.InvariantCulture), false, "") }).Write(Root);
            SavesHold(who, log);
            return "";
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidDataException) { return "that the saves are being swapped could not be written down: " + e.Message; }
    }

    /// <summary>Keeps what the gate says of that run before the verb's own
    /// lines: that it waits its turn, and its id. The hold starts again with
    /// each, so the run itself always begins under a whole one.</summary>
    public void SavesHeard(string said, string who, Action<string> log)
    {
        var id = GateRunId.Match(said);
        var waits = said.StartsWith("  gate: waits its turn: ", StringComparison.Ordinal);
        if (!(id.Success || waits || said == "  gate: its turn has come")) return;
        SavesHold(who, log);
        SavesNote(s => s.Run != "" ? s : s with { Waited = s.Waited || waits, Run = id.Success ? id.Groups[1].Value : "" }, log);
    }

    // The broker accepts callers while it is busy. Its connect timeout
    // ends there, and it sends no more lines until this caller has a turn.
    internal TimeSpan RenewSaveHoldEvery { get; set; } = TimeSpan.FromMinutes(30);

    internal async Task<GateRun> RunSaveSwap(IGate gate, string line, string who, Action<string> log, CancellationToken ct)
    {
        // Only this call owns the hold while the gate is working. Serialize
        // the timer and the pipe messages, which share the log and hold file.
        var sync = new object();
        void Heard(string said)
        {
            lock (sync) { SavesHeard(said, who, log); log(said); }
        }
        var answer = gate.Run(line, TimeSpan.FromMinutes(20), Heard, ct);
        using var timer = new PeriodicTimer(RenewSaveHoldEvery);
        while (!answer.IsCompleted)
        {
            var tick = timer.WaitForNextTickAsync().AsTask();
            if (await Task.WhenAny(answer, tick) == answer) break;
            if (!await tick) break;
            lock (sync) SavesHold(who, log);
        }
        return await answer;
    }

    /// <summary>The gate answered, so nothing of that run goes on.</summary>
    public void SavesEnded(Action<string> log) => SavesNote(_ => null, log);

    // Not written, the note says less than is known, and what decides is the
    // gate's record, so the server is never started on a guess.
    void SavesNote(Func<SwapNote.SaveSwap, SwapNote.SaveSwap?> change, Action<string> log)
    {
        if (env.Approved) return;
        try { if (SwapNote.Read(Root) is { Saves: { } s } note) (note with { Saves = change(s) }).Write(Root); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidDataException) { log($"what the gate said of the save swap could not be written in {SwapNote.Name}: {e.Message}"); }
    }

    /// <summary>"" when no swap of the saves can still be running; otherwise
    /// why that cannot be said. The watchdog is then held back for as long as
    /// it can be, since a server started now could write the same saves.</summary>
    string SavesOpen(string who, Action<string> log)
    {
        if (env.Approved) return "";
        string open;
        try { open = SwapNote.Read(Root)?.Saves is { } s ? GateLog.NotEnded(GateRecord, s.Line, s.BegunUtc, s.Waited, s.Run) : ""; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidDataException) { open = e.Message; }
        if (open == "") return "";
        SavesHold(who, log);
        return "the saves may still be being swapped, so the server stays stopped: " + open;
    }

    /// <summary>Finishes a swap or reload that did not end, from its note: the
    /// server stopped, every old file back, and the old server started and
    /// asked. "" when there was nothing to finish or it is finished; otherwise
    /// why not, with the note left. A restart and not a reload: how much of
    /// the new set the running process read is not known. A stop of the agent
    /// waits for it, as for a swap (#10700).</summary>
    public async Task<string> FinishSwap(string who, Action<string> log, Quote quote)
    {
        if (env.Approved) return MainSaveHold();
        if (!File.Exists(Path.Join(Root, SwapNote.Name))) return "";
        Turn turn;
        try { turn = Turn.Take(env.Turn, who, TimeSpan.FromSeconds(env.TurnSeconds), log); }
        catch (Exception e) when (e is TimeoutException or IOException or UnauthorizedAccessException) { return e.Message; }
        using var _ = turn;
        // Read once the turn is held: until then it can be the note of a swap
        // another run of the agent (a deploy by tag) is in the middle of.
        SwapNote? note;
        try { note = SwapNote.Read(Root); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidDataException) { return e.Message; }
        if (note == null) return "";
        // First, since it moves and starts nothing: a put-back by hand is the
        // way out when the gate's record never says how the save swap ended.
        if (note.Overtaken(Root))
        {
            log($"the swap that kept its old files in {note.Prev} did not end, and another was made since, so its files stay");
            return Forget();
        }
        // Before anything is moved or started: that run reads this folder.
        var open = SavesOpen(who, log);
        if (open != "") return open;
        if (env.Task == "") return "no scheduled task is named for this server, so it cannot be stopped and started";
        log($"the last swap did not end; putting back what it replaced, from {note.Prev}");
        Hold.Set(env.Watch, env.Task, $"the deploy agent is finishing a put-back at {Root}", who, 30, log);
        try
        {
            var why = StopServer(note.Port, log);
            if (why == "") why = note.PutBack(Root, log);
            if (why == "")
            {
                var gm = Path.Combine(Root, "gamemode.js");
                why = await StartAndCheck(note.Port, note.Port == 7777 ? 3000 : note.Port + 1, Files.GamemodeBlob(gm), Tables.Reads(gm) ? Tables.Tree(Path.Combine(Root, Tables.Dir)) : "", log, quote, CancellationToken.None);
            }
            if (why == "") why = Forget();
            if (why != "") return why;
            TryDelete(Path.Join(Root, note.Stage));
            TryDelete(Path.Join(Root, note.Prev));
            log("what the server ran before that swap is back and answering");
            // The restart that swap announced, if it did, has its end now.
            if (RestartNotice.Read(env.Store, Which) is { } said && said.Id == $"{Which}-{note.Prev[".prev-".Length..]}" && said.State != RestartNotice.Back)
                RestartNotice.Write(env.Store, Which, said.Id, RestartNotice.Back, said.DownUtc, said.Why, log);
            return "";
        }
        finally { Hold.Clear(env.Watch, env.Task, log); }
    }

    // ---- a new server build: stop, swap, start under a hold ------------------

    /// <summary>Stops and starts the server; Swap.ps1's ways, on the box.</summary>
    public IServerControl Control { get; set; } = new WindowsServerControl();
    /// <summary>How long a stopped process may take to exit (StopAndMove.ps1).</summary>
    public TimeSpan ExitWithin { get; set; } = TimeSpan.FromSeconds(30);
    /// <summary>How long the server has to write every save and stop once
    /// asked (Thornswood #9056): longer than the 25 seconds the engine gives
    /// its own drain (serverStop.ts), as StopAndMove.ps1 waits.</summary>
    public TimeSpan SavedStopWithin { get; set; } = TimeSpan.FromSeconds(40);

    /// <summary>The record of the build the server folder runs (its
    /// server-build.json, which every server deploy leaves beside the files),
    /// as its sum, or "" when there is none.</summary>
    public string RunningRecordSum()
    {
        var p = Path.Combine(Root, "server-build.json");
        return File.Exists(p) ? ServerBuild.RecordSum(Files.ReadShared(p)) : "";
    }

    /// <summary>Puts a new server build (an engine pin's) and the gamemode
    /// written for it into the server, the way Swap.ps1's swap block does:
    ///  - the stage first, while the old server runs: every fork file out of
    ///    the zip held to the record, the record the one the signed manifest
    ///    names, and the engine one that says how a gamemode load went;
    ///  - then the server folders' turn (#3247) and a hold (#5155), so the
    ///    nightly backup and the watchdog stay out until it ends;
    ///  - the stop: the process on this server's own UDP port, waited for
    ///    until it has exited, and a restart.json it never read removed;
    ///  - one rename per file, what it replaces into .prev-&lt;stamp&gt;, and any
    ///    fork file the new record does not list moved there too;
    ///  - the start, then both ports, server.log saying the new gamemode
    ///    loaded, and the health address;
    ///  - when any of that does not happen, the stop again, the old files
    ///    back the same way, and the old server started and asked again.
    /// files are the Release's gamemode part (gamemode.js, its stamp and, from
    /// #5191, gamemode-tables.zip, whose folder is swapped with the files).
    /// zip null keeps the server build the folder runs, whose record is
    /// record: the stop, swap and start then carry the gamemode and plugins
    /// alone. plugins are the server's own plugins from the Release (#6175,
    /// ServerPlugins), by their path under the root to the staged file; they
    /// are swapped and put back with the rest. scripts, when given, is the
    /// game's scripts folder laid out for the server (ServerScripts, #8189),
    /// swapped whole for &lt;data&gt;\game-scripts the way the tables folder is.</summary>
    public async Task<Outcome> ApplyServerBuild(string? zip, byte[] record, IReadOnlyDictionary<string, string> files, string tag, string who, Action<string> log, Quote quote, CancellationToken ct, string about = "an update",
        IReadOnlyDictionary<string, string>? plugins = null, string? scripts = null, Func<Action<string>, CancellationToken, Task<(string Why, bool Uncertain)>>? beforeStart = null)
    {
        plugins ??= new Dictionary<string, string>();
        foreach (var n in ReloadFiles)
            if (!files.ContainsKey(n)) return new Outcome("failure", "the Release's gamemode part has no " + n);
        if (env.Task == "") return new Outcome("failure", "not applied: no scheduled task is named for this server, so the agent cannot stop and start it for a new server build");
        JsonElement st;
        try { st = Settings(); }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { return new Outcome("failure", "not applied: the server's settings do not read: " + e.Message); }
        var port = st.TryGetProperty("port", out var pv) && pv.ValueKind == JsonValueKind.Number ? pv.GetInt32() : 0;
        if (port <= 0) return new Outcome("failure", "not applied: the server's settings name no port, so there is no telling which process is this server");
        if (env.LivePort != 0 && port == env.LivePort) return new Outcome("failure", $"not applied: {Root} is on port {port}, which is the live server");
        if (env.RequirePort != 0 && port != env.RequirePort) return new Outcome("failure", $"not applied: {Root} is on port {port}, not {env.RequirePort}, so it is not the server this environment names");
        // skymp5-server/ts/ui.ts: 3000 when the game port is 7777, the game port plus one otherwise.
        var resPort = port == 7777 ? 3000 : port + 1;
        ServerBuild.Record rec;
        try { rec = ServerBuild.Read(record); }
        catch (Exception e) when (e is JsonException or DecoderFallbackException) { return new Outcome("failure", "not applied: the Release's server-build.json does not read: " + e.Message); }

        var stamp = Swap.FreeStamp(Root, Now());
        var prevName = ".prev-" + stamp;
        var prev = Path.Combine(Root, prevName);
        var stage = Path.Combine(Root, ".agent-stage-" + stamp);

        // The stage, while the old server runs. A refusal here has touched nothing.
        Dictionary<string, string> sums;
        try
        {
            if (zip != null)
            {
                sums = ServerBuild.Expand(zip, stage, out var zipRecord);
                if (ServerBuild.RecordSum(zipRecord) != ServerBuild.RecordSum(record))
                    throw new InvalidDataException("the zip's server-build.json is not the one the signed manifest names");
                Files.WriteWhole(Path.Combine(stage, "server-build.json"), record);
            }
            else sums = new();
            foreach (var rel in ReloadFiles) Files.Copy(files[rel], Path.Combine(stage, rel));
            foreach (var (rel, from) in plugins)
            {
                Directory.CreateDirectory(Path.GetDirectoryName(Path.Combine(stage, rel))!);
                Files.Copy(from, Path.Combine(stage, rel));
            }
            if (files.ContainsKey(Tables.Zip)) Tables.Expand(files[Tables.Zip], Path.Combine(stage, Tables.Dir));
            // Into the stage inside the root, so the swap is a rename.
            if (scripts != null) ServerScripts.CopyDir(scripts, Path.Combine(stage, ServerScripts.Dir));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            TryDelete(stage);
            return new Outcome("failure", "not applied: the new server build could not be staged: " + e.Message);
        }
        var bad = zip != null ? ServerBuild.Problems(rec, sums, "the Release's server build") : new List<string>();
        if (zip != null) try
        {
            if (!File.ReadAllText(Path.Combine(stage, "dist_back", "skymp5-server.js")).Contains("[thornswood] gamemode did not load; the error is above"))
                bad.Add("the new engine does not say how a gamemode load went (it needs the fork from Thornswood #3196)");
        }
        catch (IOException e) { bad.Add("the new engine does not read: " + e.Message); }
        if (bad.Count > 0)
        {
            foreach (var b in bad) log("REFUSED: " + b);
            TryDelete(stage);
            return new Outcome("failure", "not applied: the server build is not the one its record names: " + bad[0]);
        }
        var want = (zip != null ? sums.Keys.Append("server-build.json") : []).Concat(ReloadFiles).Concat(plugins.Keys).ToList();
        // What the summary names: the plugins, not the settings a new load
        // order rides in (ServerOrder, #6209).
        var pluginFiles = plugins.Keys.Where(k => k.StartsWith(ServerPlugins.Dir + "/", StringComparison.Ordinal)).ToList();
        var newBlob = Files.GamemodeBlob(Path.Combine(stage, "gamemode.js"));
        var tablesAt = Path.Combine(Root, Tables.Dir);
        var withTables = files.ContainsKey(Tables.Zip);
        // A Release from before #5191 carries no tables and leaves the folder as it is.
        var newTree = withTables ? Tables.Tree(Path.Combine(stage, Tables.Dir)) : Tables.Tree(tablesAt);
        // Held only when the new gamemode reads tables (see ApplyGamemode).
        var newHeld = Tables.Reads(Path.Combine(stage, "gamemode.js")) ? newTree : "";
        log((zip != null ? $"the stage checks out: server build {rec.Short}, {sums.Count} file(s) held to its record, and gamemode git blob {newBlob}"
                         : $"the stage checks out: the server build it runs, {rec.Short}, kept, and gamemode git blob {newBlob}") +
            (newTree != "" ? $" with tables tree {newTree}" : "") + (plugins.Count > 0 ? $", and {string.Join(", ", plugins.Keys)}" : "") +
            (scripts != null ? $", and the game's scripts in {ServerScripts.Dir}" : ""));
        var scriptsAt = Path.Combine(DataDir(), ServerScripts.Dir);

        Turn turn;
        try { turn = Turn.Take(env.Turn, who, TimeSpan.FromSeconds(env.TurnSeconds), log); }
        catch (Exception e) when (e is TimeoutException or IOException or UnauthorizedAccessException) { TryDelete(stage); return new Outcome("failure", "not applied: " + e.Message); }
        using var _ = turn;
        var held = MainSaveHold();
        if (held != "") { TryDelete(stage); return new Outcome("error", held); }

        // Said before it happens (#5784): in Discord through the bot and in
        // the game by a notice countdown, then the wait, then the stop. On 11
        // Nov the live server was swapped at 11:12 AM with neither.
        var noticeId = $"{Which}-{stamp}";
        var downAt = Now().ToUniversalTime() + TimeSpan.FromSeconds(env.AnnounceSeconds);
        var unsaid = await Announce(noticeId, downAt, about, log, ct);
        if (unsaid != "")
        {
            TryDelete(stage);
            return new Outcome("failure", "not applied: the restart could not be announced: " + Trim(unsaid));
        }
        // Hold-Server can renew a save hold during the countdown, even on
        // a retry that no longer requests a conversion. Leave that hold intact.
        held = MainSaveHold();
        if (held != "")
        {
            TryDelete(stage);
            CancelAnnouncement(Path.Combine(DataDir(), "restart.json"), noticeId, downAt, about, log);
            return new Outcome("error", held);
        }
        // SavesBegin renews the hold after the new files are in. Main must
        // already be held when it stops or the watchdog can start it between
        // the stop and that renewal (#10775).
        var mainSwap = env.Approved && beforeStart != null;
        var reason = mainSwap ? SaveReason : zip != null ? $"the deploy agent is swapping in server build {rec.Short} at {Root}" : $"the deploy agent is putting in the Release's plugins at {Root}";
        var initialHold = Hold.Set(env.Watch, env.Task, reason, who, 30, log, onlyIfMissing: mainSwap);
        if (!initialHold && mainSwap)
        {
            TryDelete(stage);
            CancelAnnouncement(Path.Combine(DataDir(), "restart.json"), noticeId, downAt, about, log);
            return new Outcome("failure", "not applied: the watchdog hold could not be written, so Main was not stopped");
        }
        // Once the server is stopped, a stop of the agent waits for this
        // (#10700): it ends on the new build, or on the old one put back.
        // Cancelled part way, it left the new files in unchecked.
        var swapped = await SwapUnderHold(CancellationToken.None);
        RestartNotice.Write(env.Store, Which, noticeId, swapped.State == "error" ? RestartNotice.Down : RestartNotice.Back, downAt, about, log);
        return swapped;

        async Task<Outcome> SwapUnderHold(CancellationToken ct)
        {
        var keepHold = false;
        try
        {
            // The fork files the new record does not list go aside too, so the
            // folder is one build, the way a whole install leaves it.
            var stale = zip != null ? ServerBuild.FolderForkFiles(Root).Where(r => !sums.ContainsKey(r)).ToList() : [];
            // Written down before the server stops (#9605).
            var folders = new List<SwapNote.Item>();
            if (withTables) folders.Add(new(Tables.Dir, Tables.Dir, Directory.Exists(tablesAt)));
            if (scripts != null) folders.Add(new(Path.GetRelativePath(Root, scriptsAt), ServerScripts.Dir, Directory.Exists(scriptsAt)));
            var unkept = Keep(prevName, stage, folders.Concat(want.Concat(stale).Select(r => new SwapNote.Item(r, r, File.Exists(Path.Combine(Root, r))))));
            if (unkept != "")
            {
                TryDelete(stage);
                return new Outcome("failure", "not applied: " + unkept);
            }
            var stopWhy = StopServer(port, log);
            if (stopWhy != "")
            {
                if (Forget() is { Length: > 0 } stays) log(stays);
                TryDelete(stage);
                return new Outcome("error", $"not applied: {stopWhy}, so nothing was swapped; the old files are in place and the watchdog starts the server once the hold is gone");
            }

            var placed = new List<string>();
            var aside = new List<string>();
            var why = "";
            // The tables folder goes aside into .prev whole and the new one in,
            // two renames, while the server is stopped.
            var tablesAside = false;
            var tablesPlaced = false;
            if (withTables)
            {
                try
                {
                    if (Directory.Exists(tablesAt)) { Directory.CreateDirectory(prev); Directory.Move(tablesAt, Path.Combine(prev, Tables.Dir)); tablesAside = true; }
                    Directory.Move(Path.Combine(stage, Tables.Dir), tablesAt);
                    tablesPlaced = true;
                }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { why = $"could not swap {Tables.Dir}: {e.Message}"; }
            }
            // The game's scripts the same way: two renames, the old folder into .prev.
            var scriptsAside = false;
            var scriptsPlaced = false;
            if (why == "" && scripts != null)
            {
                try
                {
                    if (Directory.Exists(scriptsAt)) { Directory.CreateDirectory(prev); Directory.Move(scriptsAt, Path.Combine(prev, ServerScripts.Dir)); scriptsAside = true; }
                    Directory.CreateDirectory(Path.GetDirectoryName(scriptsAt)!);
                    Directory.Move(Path.Combine(stage, ServerScripts.Dir), scriptsAt);
                    scriptsPlaced = true;
                }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { why = $"could not swap {ServerScripts.Dir}: {e.Message}"; }
            }
            foreach (var rel in why == "" ? want.Concat(stale) : [])
            {
                var at = Path.Combine(Root, rel);
                try
                {
                    if (File.Exists(at))
                    {
                        Directory.CreateDirectory(Path.GetDirectoryName(Path.Combine(prev, rel))!);
                        File.Move(at, Path.Combine(prev, rel));
                        aside.Add(rel);
                    }
                    if (stale.Contains(rel)) continue;
                    Directory.CreateDirectory(Path.GetDirectoryName(at)!);
                    File.Move(Path.Combine(stage, rel), at);
                    placed.Add(rel);
                }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { why = $"could not swap {rel}: {e.Message}"; break; }
            }
            if (why == "")
            {
                log($"swapped in {placed.Count} file(s); the ones they replaced are in {prevName}");
                // What has to happen to the saves while the server is stopped
                // and the new settings are in (#9569, the one-time swap of a
                // forgotten plugin's items): a reason here is a failed start,
                // and the old files go back the same way.
                if (beforeStart != null)
                {
                    // Keep the hold even if the agent is interrupted in the
                    // call. Main may start neither build on a lost reply.
                    keepHold = env.Approved;
                    var saves = await beforeStart(log, ct);
                    if (env.Approved && (saves.Uncertain || !OwnsMainHold(who)))
                    {
                        // This protects a manual check without authorising a
                        // stalled worker to resume under the renewed hold.
                        bool renewed = Hold.Set(env.Watch, env.Task, SaveReason, who + " (check saves)", 120, log,
                            onlyIfMissing: !OwnsMainHold(who, forRecovery: true));
                        if (saves.Why != "") log(saves.Why);
                        var warning = renewed
                            ? "Main stays stopped for up to two hours. Check the save swap before the watchdog restarts Main."
                            : "Watchdog hold renewal failed. Check Main and the save swap immediately.";
                        return new Outcome("error", $"{warning} Previous files in {prevName}", Prev: prevName);
                    }
                    keepHold = false;
                    why = saves.Why;
                }
                if (why == "") why = await StartAndCheck(port, resPort, newBlob, newHeld, log, quote, ct);
                if (why == "") why = Forget();
            }
            if (why == "")
            {
                TryDelete(stage);
                PruneOld(log);
                return new Outcome("success", $"{Which} runs server build {rec.Short} and gamemode blob {newBlob[..12]}" + (newTree != "" ? $" with tables tree {newTree[..12]}" : "") +
                    (pluginFiles.Count > 0 ? " and the Release's " + string.Join(" and ", pluginFiles.Select(Path.GetFileName)) : "") +
                    (scripts != null ? $" and {Directory.EnumerateFiles(scriptsAt, "*.pex").Count()} game scripts" : "") + ", restarted", newBlob, prevName);
            }

            // The way back: stop what was started, the new files out, the old ones in, and the old server started.
            log(why);
            // Not while the gate may still be writing the saves (#9605): the
            // note stays, and the put-back is finished from it.
            var open = beforeStart == null ? "" : SavesOpen(who, log);
            if (open != "")
            {
                keepHold = true;
                log(open);
                return new Outcome("error", $"the saves may still be being swapped, so the server stays stopped; {FinishesLater}", Prev: prevName);
            }
            log("putting the previous server build back");
            var clean = StopServer(port, log) == "";
            for (int i = want.Count + stale.Count - 1; i >= 0; i--)
            {
                var rel = i < want.Count ? want[i] : stale[i - want.Count];
                var at = Path.Combine(Root, rel);
                try
                {
                    if (placed.Contains(rel) && File.Exists(at))
                    {
                        Directory.CreateDirectory(Path.GetDirectoryName(Path.Combine(stage, rel))!);
                        File.Move(at, Path.Combine(stage, rel), true);
                    }
                    if (aside.Contains(rel))
                    {
                        Directory.CreateDirectory(Path.GetDirectoryName(at)!);
                        File.Move(Path.Combine(prev, rel), at);
                    }
                }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log($"COULD NOT PUT THE OLD {rel} BACK: {e.Message}"); clean = false; }
            }
            try
            {
                if (tablesPlaced && Directory.Exists(tablesAt)) Directory.Move(tablesAt, Path.Combine(stage, Tables.Dir));
                if (tablesAside) Directory.Move(Path.Combine(prev, Tables.Dir), tablesAt);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log($"COULD NOT PUT THE OLD {Tables.Dir} BACK: {e.Message}"); clean = false; }
            try
            {
                if (scriptsPlaced && Directory.Exists(scriptsAt)) Directory.Move(scriptsAt, Path.Combine(stage, ServerScripts.Dir + ".undone"));
                if (scriptsAside) Directory.Move(Path.Combine(prev, ServerScripts.Dir), scriptsAt);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log($"COULD NOT PUT THE OLD {ServerScripts.Dir} BACK: {e.Message}"); clean = false; }
            if (clean)
            {
                var backGm = Path.Combine(Root, "gamemode.js");
                var back = await StartAndCheck(port, resPort, Files.GamemodeBlob(backGm), Tables.Reads(backGm) ? Tables.Tree(tablesAt) : "", log, quote, ct);
                if (back != "") { log("the previous server build is back and does not answer either: " + back); clean = false; }
                else log("the previous server build is back and answering");
            }
            if (clean && Forget() is { Length: > 0 } left) { log(left); clean = false; }
            if (clean)
            {
                TryDelete(stage);
                TryDelete(prev);
                return new Outcome("failure", Trim(why) + "; the previous server build is back and answering");
            }
            return FailedRollback("server build", tag, prevName);
        }
        finally { if (!keepHold && (!mainSwap || OwnsMainHold(who))) Hold.Clear(env.Watch, env.Task, log); }
        }
    }

    /// <summary>Consume an explicit Council request from the realm's private folder. The
    /// receipt is written before the interruption, and a consumed request is never retried.</summary>
    public async Task StaffRestart(Action<string> log, CancellationToken ct)
    {
        if (Which != "dev" || env.Task == "") return;
        var st = Settings();
        var priv = st.TryGetProperty("privDir", out var pv) ? pv.GetString() ?? "private" : "private";
        var folder = Path.IsPathRooted(priv) ? priv : Path.Combine(Root, priv);
        if (!Directory.Exists(folder)) return;
        var requestPath = Path.Combine(folder, "staff-restart-request.json");
        var receiptPath = Path.Combine(folder, "staff-restart-receipt.json");
        Files.WriteWhole(Path.Combine(folder, "staff-restart-capability.json"), JsonSerializer.SerializeToUtf8Bytes(new { version = 1, at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() }));
        if (!File.Exists(requestPath))
        {
            if (File.Exists(receiptPath))
            {
                using var previous = JsonDocument.Parse(File.ReadAllText(receiptPath));
                var row = previous.RootElement;
                if (row.GetProperty("state").GetString() is "countdown" or "restarting")
                {
                    Files.WriteWhole(receiptPath, JsonSerializer.SerializeToUtf8Bytes(new
                    {
                        id = row.GetProperty("id").GetString(), state = "error", message = "The box was interrupted before confirming this restart.",
                        downAt = 0L, at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
                    }));
                }
            }
            return;
        }
        using var json = JsonDocument.Parse(File.ReadAllText(requestPath));
        var request = json.RootElement;
        var id = request.GetProperty("id").GetString() ?? "";
        var why = request.GetProperty("why").GetString() ?? "";
        var at = request.GetProperty("at").GetInt64();
        var seconds = request.GetProperty("seconds").GetInt32();
        var by = request.GetProperty("by").GetInt64();
        if (!Regex.IsMatch(id, "^[a-f0-9]{32}$") || request.GetProperty("realm").GetString() != "dev" || by <= 0 || why.Length is < 1 or > 100 || why.Any(char.IsControl) || seconds is < 60 or > 1800)
            throw new InvalidDataException("Invalid staff restart request");
        if (File.Exists(receiptPath))
        {
            using var prior = JsonDocument.Parse(File.ReadAllText(receiptPath));
            if (prior.RootElement.GetProperty("id").GetString() == id) { File.Delete(requestPath); return; }
        }
        if (Math.Abs(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - at) > 120000)
        {
            Receipt("refused", "The request expired before the box could accept it."); File.Delete(requestPath); return;
        }
        var port = st.TryGetProperty("port", out var p) ? p.GetInt32() : 0;
        if (port <= 0 || port == env.LivePort || port != (env.RequirePort == 0 ? 7787 : env.RequirePort))
        {
            Receipt("refused", "The request did not identify the configured Dev server."); File.Delete(requestPath); return;
        }
        using var turn = Turn.Take(env.Turn, "staff restart " + id, TimeSpan.FromSeconds(env.TurnSeconds), log);
        var stands = RestartNotice.Read(env.Store, Which);
        if (stands is { State: RestartNotice.Coming } && stands.DownUtc > Now().ToUniversalTime().AddMinutes(-1))
        {
            Receipt("refused", "Another restart is already announced."); File.Delete(requestPath); return;
        }
        var refusal = await Refusal(log, ct);
        if (refusal != "") { Receipt("refused", refusal); File.Delete(requestPath); return; }
        var gamemode = Path.Combine(Root, "gamemode.js");
        var blob = Files.GamemodeBlob(gamemode);
        var tree = Tables.Reads(gamemode) ? Tables.Tree(Path.Combine(Root, Tables.Dir)) : "";
        var downAt = Now().ToUniversalTime().AddSeconds(seconds);
        Receipt("countdown", "Restart accepted by the box.", downAt);
        File.Delete(requestPath);
        var noticeId = "staff-" + id;
        string unsaid;
        try { unsaid = await Announce(noticeId, downAt, why, log, ct); }
        catch (OperationCanceledException) { Receipt("refused", "The box cancelled the countdown."); throw; }
        if (unsaid != "") { Receipt("refused", unsaid); return; }
        Receipt("restarting", "Restart in progress.", downAt);
        Hold.Set(env.Watch, env.Task, "Council requested Dev restart", "staff " + by, 10, log);
        try
        {
            var failed = StopServer(port, log);
            if (failed == "") failed = await StartAndCheck(port, port == 7777 ? 3000 : port + 1, blob, tree, log, (_, _) => { }, CancellationToken.None);
            RestartNotice.Write(env.Store, Which, noticeId, failed == "" ? RestartNotice.Back : RestartNotice.Down, downAt, why, log);
            Receipt(failed == "" ? "complete" : "error", failed == "" ? "The server restarted and its health check passed." : "Server restart failed: " + failed);
        }
        finally { Hold.Clear(env.Watch, env.Task, log); }

        void Receipt(string state, string message, DateTime? down = null) => Files.WriteWhole(receiptPath, JsonSerializer.SerializeToUtf8Bytes(new
        {
            id, state, message, downAt = down.HasValue ? new DateTimeOffset(down.Value).ToUnixTimeMilliseconds() : 0L,
            at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
        }));
    }

    /// <summary>Waits out the lead a restart is announced with. A test makes it instant.</summary>
    public Func<TimeSpan, CancellationToken, Task> Wait { get; set; } = (t, c) => Task.Delay(t, c);

    /// <summary>Says a restart is coming at downAt (#5784): the notice the
    /// bot posts in Discord (RestartNotice) and a notice countdown in the
    /// game (restart.json, which the gamemode reads, Request-Restart.ps1's
    /// mode notice: nobody is put out, the world freezes for a few seconds),
    /// then waits until downAt. "" when both were said and the wait ran out;
    /// otherwise why not, with nothing stopped and the notice called off.</summary>
    async Task<string> Announce(string id, DateTime downAt, string why, Action<string> log, CancellationToken ct)
    {
        var ahead = downAt - Now().ToUniversalTime();
        if (ahead < TimeSpan.Zero) ahead = TimeSpan.Zero;
        var no = RestartNotice.Write(env.Store, Which, id, RestartNotice.Coming, downAt, why, log);
        if (no != "") return "Discord was not told: " + no;
        var rq = Path.Combine(DataDir(), "restart.json");
        try
        {
            var body = JsonSerializer.SerializeToUtf8Bytes(new Dictionary<string, object>
            {
                ["seconds"] = (int)Math.Round(ahead.TotalSeconds),
                ["mode"] = "notice",
                ["why"] = why,
            });
            Files.WriteWhole(rq, body);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            RestartNotice.Write(env.Store, Which, id, RestartNotice.Off, downAt, why, log);
            return $"the game was not told: {rq} could not be written ({e.Message})";
        }
        log($"the restart is announced for {downAt:HH:mm:ss} UTC, in Discord and in the game; waiting {(int)ahead.TotalSeconds} seconds before the stop");
        try { await Wait(ahead, ct); }
        catch (OperationCanceledException)
        {
            CancelAnnouncement(rq, id, downAt, why, log);
            throw;
        }
        return "";
    }

    void CancelAnnouncement(string rq, string id, DateTime downAt, string why, Action<string> log)
    {
        try { Files.WriteWhole(rq, Encoding.UTF8.GetBytes("{\"cancel\":true}")); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log($"could not call off the restart notice in the game: {e.Message}"); }
        RestartNotice.Write(env.Store, Which, id, RestartNotice.Off, downAt, why, log);
    }

    /// <summary>Stops whatever holds this server's UDP port and waits for it
    /// to exit, then removes a restart.json the old process never read (the
    /// next process would count down on its own). "" when the port is free.</summary>
    string StopServer(int port, Action<string> log)
    {
        List<int> pids;
        try { pids = Control.UdpHolders(port); }
        catch (ControlException e) { return $"the UDP ports could not be listed to find what holds {port} ({e.Message})"; }
        log($"stopping whatever holds UDP {port}" + (pids.Count > 0 ? $": pid {string.Join(", ", pids)}" : ", which nothing does"));
        // Asked first to write every save and stop (Thornswood #9056): ended
        // by its task alone, the server lost what it had queued or half
        // written. Only what is still running after that is ended.
        var stopFile = Path.Join(DataDir(), "stop.json");
        foreach (var pid in pids) log(Control.AskSavedStop(pid, stopFile, SavedStopWithin));
        try { if (File.Exists(stopFile)) File.Delete(stopFile); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log($"COULD NOT REMOVE {stopFile} ({e.Message}); it names the process that was asked, so no later one stops on it"); }
        var left = Control.Stop(env.Task, pids, ExitWithin);
        foreach (var l in left) log(l);
        if (left.Count > 0) return "what the stop ended has not all exited, so its files may still be open";
        try
        {
            var still = Control.UdpHolders(port);
            if (still.Count > 0) return $"UDP {port} is still held by pid {string.Join(", ", still)} after the stop";
        }
        catch (ControlException e) { return $"the UDP ports could not be listed after the stop ({e.Message})"; }
        var rq = Path.Combine(DataDir(), "restart.json");
        try { if (File.Exists(rq)) { File.Delete(rq); log("removed a restart.json the old process never read"); } }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log($"COULD NOT REMOVE {rq}, so the new process may count down on its own: {e.Message}"); }
        return "";
    }

    /// <summary>Starts the task, then waits for both ports (UDP held, the
    /// resources port taking a connection), server.log saying the gamemode
    /// blob and its tables tree loaded, and the health address. "" when all
    /// of them did.</summary>
    async Task<string> StartAndCheck(int port, int resPort, string blob, string tree, Action<string> log, Quote quote, CancellationToken ct)
    {
        var sl = new ServerLog(Root);
        sl.Mark();
        try { Control.Start(env.Task); }
        catch (ControlException e) { return $"the task {env.Task} did not start: {e.Message}"; }
        log($"started, giving it {env.StartSeconds} seconds to answer on UDP {port} and on {resPort}");
        var until = Now() + TimeSpan.FromSeconds(env.StartSeconds);
        var listWhy = "";
        while (true)
        {
            var udp = false;
            try { udp = Control.UdpHolders(port).Count > 0; listWhy = ""; }
            catch (ControlException e) { listWhy = e.Message; }
            if (udp && Control.TcpAnswers(resPort)) break;
            if (Now() > until)
            {
                quote($"server.log, last 30 lines, nothing having answered in {env.StartSeconds} seconds", [.. sl.Lines().TakeLast(30)]);
                return $"nothing answered on UDP {port} and {resPort} within {env.StartSeconds} seconds" + (listWhy != "" ? $" (the ports could not be listed: {listWhy})" : "");
            }
            await Task.Delay(Tick, ct);
        }
        log($"answering on UDP {port} and {resPort}; waiting up to {env.LoadSeconds} seconds for server.log to say gamemode git blob {blob}" +
            (tree != "" ? $" and tables tree {tree}" : "") + " loaded");
        var (got, said) = sl.AwaitLoad(blob, tree, TimeSpan.FromSeconds(env.LoadSeconds), Tick);
        quote("server.log while the gamemode loaded on the new start", said);
        if (got != "") return "the gamemode did not take on the new start: " + got;
        var sick = await Unhealthy(ct);
        if (sick != "") return "the health check failed after the start: " + sick;
        log($"health: {env.Health} answers 200");
        return "";
    }

    static string Trim(string s) => s.Length > 90 ? s[..87] + "..." : s;

    /// <summary>Puts the tables folder from into place at to, the one at to
    /// moved to aside first: two renames on the one volume. "" when it did;
    /// when the second rename fails the first is undone.</summary>
    static string SwapTables(string from, string to, string aside)
    {
        var had = Directory.Exists(to);
        try { if (had) Directory.Move(to, aside); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return $"could not move the running {Tables.Dir} aside: {e.Message}"; }
        try { Directory.Move(from, to); return ""; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            try { if (had) Directory.Move(aside, to); }
            catch (Exception e2) when (e2 is IOException or UnauthorizedAccessException) { return $"could not put the new {Tables.Dir} in place ({e.Message}), nor the running one back ({e2.Message})"; }
            return $"could not put the new {Tables.Dir} in place: {e.Message}";
        }
    }

    static string MoveAside(string dir, string aside)
    {
        try { if (Directory.Exists(dir)) Directory.Move(dir, aside); return ""; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return $"could not take {Tables.Dir} out: {e.Message}"; }
    }

    static void TryDelete(string dir)
    {
        try { if (Directory.Exists(dir)) Directory.Delete(dir, true); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    /// <summary>Keeps the newest two .prev and .undone folders, as a swap and a reload do.</summary>
    void PruneOld(Action<string> log)
    {
        foreach (var kind in new[] { ".prev-", ".undone-" })
        {
            var names = Directory.EnumerateDirectories(Root).Select(Path.GetFileName).Where(n => n!.StartsWith(kind))
                .OrderByDescending(n => n, StringComparer.Ordinal).Skip(2);
            foreach (var n in names)
            {
                try { Directory.Delete(Path.Combine(Root, n!), true); }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log($"PRUNE FAILED: could not remove {n}, one of the old copies past the newest 2: {e.Message}"); }
            }
        }
    }

    static readonly Regex Ipv4 = new(@"\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?\b");

    /// <summary>Takes network addresses out of lines before they go in a log
    /// anybody can read, a gate verb's output and the bot pass's steps: who
    /// connects from where stays on the box. A game server's own lines never
    /// go there at all: a deploy quotes them through a Quote, into a file only
    /// the gate reads (#5268, Records.PublishQuotes).</summary>
    public static IEnumerable<string> Redact(IEnumerable<string> lines) => lines.Select(l => Ipv4.Replace(l, "<address>"));
}
