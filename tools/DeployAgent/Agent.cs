#nullable enable
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Thornswood.DeployAgent;

/// <summary>A newer agent is in place; the service ends so the service
/// manager starts it (Install-DeployAgent.ps1 sets the service to be started
/// again when it ends with an error code).</summary>
public sealed class RestartException() : Exception("a newer signed agent is in place; ending so the service starts it");

/// <summary>The agent: applying one Release by its tag (the gate's
/// Deploy-Release verb), applying each environment's newest Deployment (the
/// service), and updating itself.</summary>
public sealed class Agent(Config cfg, GitHub gh, IVerifier verify, Dictionary<string, Server> servers, string version, string exe, Action<string> log)
{
    public string Host { get; set; } = System.Environment.MachineName;
    /// <summary>Task Scheduler, for the bot pass's task. A test stands one in.</summary>
    public ITasks Tasks { get; set; } = new WindowsTasks();
    /// <summary>Makes the bot pass for a server. A test stands in its ports.</summary>
    public Func<EnvConfig, BotPass>? MakeBotPass { get; set; }
    /// <summary>The apps beside the servers the agent looks after, by the
    /// environment's name: the site and the Discord bot (#5190, #5187).</summary>
    public Dictionary<string, App> Apps { get; set; } = new();
    /// <summary>Each server's voice service, by the server's environment
    /// (#5187): a Release's voice part goes in with that server's Deployment.</summary>
    public Dictionary<string, App> Voices { get; set; } = new();
    /// <summary>The deploy gate on this box (#2841), which the steps after a
    /// dev Deployment go through, the parity check among them. null leaves
    /// them out (a test, a deploy by tag).</summary>
    public IGate? Gate { get; set; }
    /// <summary>GitHub with a token that may open issues, for the parity
    /// check's rows; minted apart from the service's own (AppTokens.IssuesWrite).</summary>
    public GitHub? IssuesGh { get; set; }
    /// <summary>The content build (#5191), for Deployments to Content; null
    /// when the agent does not look after it, or runs no gate (a deploy by
    /// tag, a single look).</summary>
    public ContentBuild? Content { get; set; }
    /// <summary>The environment the steps after a Deployment run for: the dev
    /// server, the one Deploy-DevGamemode.ps1 deploys to.</summary>
    public const string DevEnv = "dev";
    /// <summary>The live server's environment, and GitHub's name for the one a
    /// hotfix is tried in before Patrick is asked (#9810, PassHotfix).</summary>
    public const string MainEnv = "main";
    public const string HotfixEnvironment = "Hotfix";
    const string HotfixTurn = "hotfix";
    /// <summary>GitHub's name for the environment a merge's Release is tried
    /// in while it is still a draft (#10109, PassTrial).</summary>
    public const string TrialEnvironment = "Trial";
    const string TrialTurn = "trial";
    /// <summary>GitHub with a token a draft Release is shown to, the one the
    /// content build puts its drafts up with (AppTokens.ContentsWrite); null
    /// where nothing is tried (a deploy by tag, a single look).</summary>
    public GitHub? DraftGh { get; set; }
    /// <summary>A Release tried on a copy of a server and never put in: env
    /// is the server's, with the bot pass's folder and task. Draft is the
    /// Release's id while it is not published yet (a merge's, before it goes
    /// out to dev); 0 is a hotfix, which is published before it is tried.</summary>
    public sealed record Try(EnvConfig Env, long Draft = 0);
    /// <summary>What the last bot pass that passed on dev ran, file by file
    /// (BotPass.Listing). In the agent's own folder, which only SYSTEM and
    /// Administrators write: the pass runs the Release's code, and must not be
    /// able to say of itself that it passed.</summary>
    string PassedPath => Path.Combine(cfg.Home, "state", "bot-pass-passed-dev.json");
    /// <summary>One bot pass at a time: dev's Deployments and a hotfix's try
    /// use one folder and one task (BotPass), each from a loop of its own.</summary>
    readonly SemaphoreSlim passTurn = new(1, 1);
    /// <summary>How long a step after a deploy (#5186) waits for the gate's
    /// turn; a step the gate never took runs with the next Deployment.</summary>
    public static readonly TimeSpan StepWait = TimeSpan.FromMinutes(30);
    static readonly Regex ReviewRow = new(@"^REVIEW  (\S+) (.+?): expected (.*?), found (.*)$");
    /// <summary>The record of the Deployment an environment is part way
    /// through, one per environment because each has its own loop (Run).</summary>
    string StatePath(string env) => Path.Combine(cfg.Home, "state", $"working-{env}.json");
    static readonly Regex BuildTag = new(@"^build-[A-Za-z0-9._-]{1,80}$");
    static readonly Regex AgentTag = new(@"^agent-v(\d+)\.(\d+)\.(\d+)$");

    // ---- one Release, applied -------------------------------------------------

    /// <summary>Fetches a build Release, holds it to its signature, and applies
    /// its gamemode to the environment's server: by a reload when the server
    /// runs the server build the Release records, and with that build by a
    /// stop, swap and start when it does not. expectCommit, when given, is
    /// the commit the Release must be (a Deployment's). With botPass, and a
    /// bot pass set up for the environment, nothing goes in until the bot
    /// pass passed on a throwaway copy of the server with this gamemode and
    /// the server build it goes onto (#5196). Writes the record on success.
    /// With after, the Release's steps after a deploy (its part "after",
    /// #5186) are read into it, for the Deployment to run once the Release is
    /// in. With tryOnly, a try (a hotfix's, #9810, or a merge's before it is
    /// published, #10109): the bot pass runs on a copy of this server, in that
    /// environment's folder and task, and nothing goes in whatever it says.
    /// Every line goes to log, and what a game server's own log said to quote
    /// (#5268).</summary>
    public async Task<Outcome> ApplyRelease(string env, string tag, string expectCommit, string workName, Action<string> logf, Quote quote, CancellationToken ct, bool botPass = false, Dictionary<string, byte[]>? after = null, Try? tryOnly = null)
    {
        if (Apps.ContainsKey(env)) return await ApplyAppRelease(env, tag, expectCommit, workName, logf, ct);
        if (!servers.TryGetValue(env, out var srv)) return new Outcome("failure", $"not applied: this agent does not look after {env}");
        if (!BuildTag.IsMatch(tag)) return new Outcome("failure", $"not applied: \"{tag}\" is not a build-<...> Release tag");
        // A swap that did not end is finished first (#9605): what follows
        // reads the server's folder, and a try copies it.
        var half = await srv.FinishSwap($"the deploy agent, {workName}", logf, quote);
        if (half != "") return new Outcome("error", srv.Env.Approved ? half : $"not applied: the last swap on {env} did not end and could not be put back: {half}");
        // A draft is read by its id with the token it is shown to, and only
        // ever tried; anything put in is read by its tag, so it is published.
        var draft = tryOnly is { Draft: > 0 };
        var rgh = draft ? DraftGh ?? throw new InvalidOperationException("this agent has no token to read a draft Release with") : gh;
        Release rel;
        try { rel = draft ? await rgh.ReleaseById(tryOnly!.Draft, ct) : await gh.ReleaseByTag(tag, ct); }
        catch (GitHubException e) when (e.Status == 404) { return new Outcome("failure", draft ? $"not tried: there is no Release {tryOnly!.Draft}" : "not applied: there is no published Release " + tag); }
        catch (Exception e) when (e is GitHubException or HttpRequestException or TaskCanceledException) { return new Outcome("error", "the Release could not be read: " + e.Message); }
        // No token for it (AppTokens): said on the Deployment, which the
        // release waits on, and not only in this agent's log.
        catch (InvalidOperationException e) when (draft) { return new Outcome("error", "not tried: " + e.Message); }
        if (rel.TagName != tag) return new Outcome("failure", $"not tried: Release {rel.Id} is {rel.TagName}, not {tag}");
        var dir = Path.Combine(cfg.Home, "work", workName);
        try
        {
            Fetched f;
            var passEnv = tryOnly?.Env ?? srv.Env;
            var pass = botPass && passEnv.BotPassRoot != "";
            string[] parts = pass ? ["gamemode", "bot"] : ["gamemode"];
            // The server build's zip is fetched only when dev does not run it
            // already: most Releases change the gamemode alone.
            var optional = new List<string> { "server" };
            if (Voices.ContainsKey(env)) optional.Add(AppKinds.Voice);
            if (after != null) optional.Add(AfterDeploy.Part);
            // The game part for the server's own plugins (#6175): its list
            // now, game.zip below, when the list names the content plugin.
            optional.Add(ServerPlugins.Part);
            try { f = await ReleaseFetch.Fetch(rgh, verify, rel, dir, parts, logf, ct, optional: [.. optional], later: n => IsServerZip(n) || n == ServerPlugins.GameZip); }
            catch (Exception e) when (e is InvalidDataException or IOException or HttpRequestException) { return new Outcome("failure", "not applied: " + e.Message); }
            var m = f.Manifest;
            // The name, not the owner: the repositories move to an
            // organization (#5184), and a Release from before the move is
            // still this repository's. The signature is what is trusted.
            if (!string.Equals(m.Repo.Split('/')[^1], cfg.Repo.Split('/')[^1], StringComparison.OrdinalIgnoreCase))
                return new Outcome("failure", $"not applied: the Release was built from {m.Repo}, not {cfg.Repo}");
            if (expectCommit != "" && m.Commit != expectCommit)
                return new Outcome("failure", $"not applied: the Release is commit {Short(m.Commit)} and the Deployment is {Short(expectCommit)}");
            if (draft)
            {
                if (m.Hotfix != null) return new Outcome("failure", $"not tried: {tag} is a hotfix on {m.Hotfix.Of}, and {env} never runs one");
                logf($"{tag} is not published yet; it is tried on a copy of {env}, and {env} is not touched");
            }
            else if (tryOnly != null)
            {
                if (m.Hotfix == null) return new Outcome("failure", $"not tried: {tag}'s signed manifest does not say it is a hotfix");
                var runs = await Runs(cfg.Environments[env].GitHubEnvironment, ct);
                if (m.Hotfix.Of != runs) return new Outcome("failure", $"not tried: {tag} is a hotfix on {m.Hotfix.Of}, and {env} runs {(runs == "" ? "no Release GitHub knows of" : runs)}");
                logf($"{tag} is a hotfix on {m.Hotfix.Of}, which {env} runs, with {string.Join(", ", m.Hotfix.Fixes.Select(Short))}; it is tried on a copy, and {env} is not touched");
            }
            var others = m.Parts.Keys.Where(k => !parts.Contains(k) && k != "server" && k != AfterDeploy.Part && k != ServerPlugins.Part && !(k == AppKinds.Voice && Voices.ContainsKey(env))).OrderBy(k => k, StringComparer.Ordinal).ToList();
            if (others.Count > 0) logf($"the Release also carries {string.Join(", ", others)}, which this agent does not apply yet; left alone");
            if (m.Parts.TryGetValue(AfterDeploy.Part, out var afterPart))
            {
                // Read now: the work folder goes when this returns.
                if (after != null) foreach (var x in afterPart) after[x.Name] = File.ReadAllBytes(f.Files[x.Name]);
                else logf("the Release carries steps after a deploy; they run only with a merge release's Deployment, never with a deploy by tag or a rollback");
            }
            logf($"release {rel.TagName}, commit {m.Commit}");
            var who = $"the deploy agent, {workName}";
            // A Release carries the server build its commit records, so a
            // gamemode never goes onto an engine it was not written for, and
            // an engine pin reaches dev with the gamemode beside it. Which
            // build dev will run is settled first, so the bot pass checks the
            // gamemode on that build and not on the one it replaces.
            string? swapZip = null;
            byte[]? swapRecord = null;
            if (m.Parts.TryGetValue("server", out var serverPart))
            {
                if (!f.Files.TryGetValue("server-build.json", out var recPath)) return new Outcome("failure", "not applied: the Release's server part has no server-build.json");
                var zipMf = serverPart.Where(x => IsServerZip(x.Name)).ToList();
                if (zipMf.Count != 1) return new Outcome("failure", $"not applied: the Release's server part carries {zipMf.Count} server zips, not one");
                var record = File.ReadAllBytes(recPath);
                var running = srv.RunningRecordSum();
                ServerBuild.Record rec;
                try { rec = ServerBuild.Read(record); }
                catch (JsonException e) { return new Outcome("failure", "not applied: the Release's server-build.json does not read: " + e.Message); }
                if (running == ServerBuild.RecordSum(record))
                {
                    logf($"{env} already runs server build {rec.Short}, the one this Release records, so only the gamemode is reloaded");
                }
                else
                {
                    logf(running == "" ? $"{env} has no server-build.json, so it is given server build {rec.Short} with the gamemode"
                                       : $"{env} runs another server build than {rec.Short}, the one this Release records, so the server is swapped with the gamemode under a hold");
                    try { swapZip = await ReleaseFetch.FetchFile(rgh, rel, zipMf[0], f.Dir, ct); }
                    catch (Exception e) when (e is InvalidDataException or IOException or HttpRequestException) { return new Outcome("failure", "not applied: " + e.Message); }
                    logf($"server: {zipMf[0].Name}, held to the signed manifest");
                    swapRecord = record;
                }
            }
            // The server's own plugins, the Release's (#6175): the content
            // plugin out of its game files, and the Last plugin made here
            // from its recipe. Either one not the server's puts both in by
            // a stop, swap and start, with the server build kept when the
            // Release records the one it runs. They are staged below, once
            // the load order has staged the plugins it adds, since the
            // recipe reads those too (#10056).
            Dictionary<string, string>? plugins = null;
            ServerPlugins.Want? own = null;
            if (m.Parts.TryGetValue(ServerPlugins.Part, out var gamePart) && f.Files.TryGetValue(ServerPlugins.GameFiles, out var listPath))
            {
                try
                {
                    var list = File.ReadAllBytes(listPath);
                    if (ServerPlugins.Lists(list))
                    {
                        var gz = gamePart.Where(x => x.Name == ServerPlugins.GameZip).ToList();
                        if (gz.Count != 1) return new Outcome("failure", $"not applied: the Release's game part carries {gz.Count} {ServerPlugins.GameZip}, not one");
                        var gzPath = await ReleaseFetch.FetchFile(rgh, rel, gz[0], f.Dir, ct);
                        var want = ServerPlugins.Read(gzPath, list);
                        var differ = ServerPlugins.Differ(srv.Env.Root, want);
                        if (differ.Count == 0) logf($"plugins: {ServerPlugins.Content} and {ServerPlugins.Last} are already this Release's");
                        else
                        {
                            logf($"plugins: {string.Join(" and ", differ)} on {env} {(differ.Count == 1 ? "is" : "are")} not this Release's, so the Release's go in with a restart");
                            own = want;
                        }
                    }
                    else logf("plugins: the Release's game files carry no content plugin, so the server's are left alone");
                }
                catch (Exception e) when (e is InvalidDataException or IOException or JsonException or UnauthorizedAccessException or HttpRequestException)
                {
                    return new Outcome("failure", "not applied: the Release's plugins: " + e.Message);
                }
            }
            // The load order the Release's gamemode runs on (#6209): its
            // catalogue names it, and the gamemode starts no NPC runtime on
            // another. A server on another order takes it in the same restart
            // as the plugins, and the bot pass runs on it first.
            ServerOrder.Move? order = null;
            string? swapLine = null;
            // The Release commit's collection record, read once: the order and
            // the scripts are both that revision's.
            ServerOrder.Collection? commitRecord = null;
            if (f.Files.TryGetValue(Tables.Zip, out var tablesPath))
            {
                try
                {
                    var want = ServerOrder.Of(tablesPath);
                    if (want == null) logf("load order: the Release's tables carry no catalogue, so the server's order is left as it is");
                    else
                    {
                        var entries = ServerOrder.Entries(JsonNode.Parse(File.ReadAllText(Path.Combine(srv.Env.Root, ServerOrder.Settings)).TrimStart('\uFEFF'))
                            ?? throw new InvalidDataException("the server's server-settings.json is empty"));
                        var same = ServerOrder.Same(entries, want);
                        if (!same) logf($"load order: this Release's gamemode runs on {want.Count} plugins, and {env} loads {entries.Count} in another order or others, so its order goes in with it");
                        // A revision can change a plugin without changing its name
                        // or position. Check the Release's records on both servers.
                        try { commitRecord = ServerOrder.ReadRecord(await gh.FileAt(ServerOrder.Record, m.Commit, ct)); }
                        catch (Exception e) when (e is GitHubException or HttpRequestException or TaskCanceledException)
                        {
                            return new Outcome("error", $"the Release commit's {ServerOrder.Record} could not be read: " + e.Message);
                        }
                        // The Skyrim.ccc plugins the commit names (docs/LOAD-ORDER-MOVE.md):
                        // files of Skyrim itself, from the box's game archive store, held to
                        // these records. No record is no such plugin.
                        byte[]? creationDoc = null, skyrimDoc = null;
                        try
                        {
                            try { creationDoc = await gh.FileAt(ServerOrder.CreationRecord, m.Commit, ct); }
                            catch (GitHubException e) when (e.Status == 404) { }
                            // The base game list also identifies files to leave alone
                            // when this commit has no creation record.
                            try { skyrimDoc = await gh.FileAt(ServerOrder.SkyrimFiles, m.Commit, ct); }
                            catch (GitHubException e) when (e.Status == 404 && creationDoc == null) { logf($"load order: the Release commit has no {ServerOrder.SkyrimFiles}, so no plugin is taken for one of the game's own"); }
                        }
                        catch (Exception e) when (e is GitHubException or HttpRequestException or TaskCanceledException)
                        {
                            return new Outcome("error", $"the Release commit's {ServerOrder.CreationRecord} or {ServerOrder.SkyrimFiles} could not be read: " + e.Message);
                        }
                        var creation = ServerOrder.ReadCreation(creationDoc, skyrimDoc);
                        var stale = ServerOrder.Stale(srv.Env.Root, entries, want, commitRecord, cfg.CollectionStore, [ServerPlugins.Content, ServerPlugins.Last], creation, ServerOrder.ReadGameOwn(skyrimDoc), logf);
                        if (same && stale.Count == 0) logf($"load order: {env} loads the {want.Count} plugins this Release's gamemode runs on");
                        else
                        {
                            var record = commitRecord;
                            // What the record's revision takes out (#4069): no file is no drop.
                            byte[]? droppedDoc = null;
                            try { droppedDoc = await gh.FileAt(ServerOrder.DroppedRecord, m.Commit, ct); }
                            catch (GitHubException e) when (e.Status == 404) { }
                            catch (Exception e) when (e is GitHubException or HttpRequestException or TaskCanceledException)
                            {
                                return new Outcome("error", $"the Release commit's {ServerOrder.DroppedRecord} could not be read: " + e.Message);
                            }
                            var mayDrop = ServerOrder.MayDrop(droppedDoc, record);
                            // The way back (#10059): a Release from before a plugin
                            // came in has no record that takes it out, so what the
                            // running build added since is read from the two builds'
                            // own records. Anything else stays refused.
                            HashSet<string>? since = null;
                            var running = Records.Running(srv);
                            if (running != "" && ServerOrder.Dropped(entries, want).Any(x => !mayDrop.Contains(x)))
                            {
                                try
                                {
                                    async Task<HashSet<string>> Named(string at) => ServerOrder.Named(await gh.FileAt(ServerOrder.OrderRecord, at, ct), await gh.FileAt(ServerOrder.Record, at, ct));
                                    if (await gh.MergeBase(running, m.Commit, ct) is { } parted && parted != running)
                                    {
                                        since = await Named(running);
                                        since.ExceptWith(await Named(parted));
                                    }
                                }
                                catch (Exception e) when (e is GitHubException or HttpRequestException or TaskCanceledException)
                                {
                                    return new Outcome("error", $"what the running build {Short(running)} added since this Release could not be read: " + e.Message);
                                }
                            }
                            // Where a new character first stands, by its plugin.
                            byte[]? chargenDoc = null;
                            try { chargenDoc = await gh.FileAt(ServerOrder.Chargen, m.Commit, ct); }
                            catch (GitHubException e) when (e.Status == 404) { logf($"load order: the Release commit has no {ServerOrder.Chargen}, so the server's start points are left as they are"); }
                            catch (Exception e) when (e is GitHubException or HttpRequestException or TaskCanceledException)
                            {
                                return new Outcome("error", $"the Release commit's {ServerOrder.Chargen} could not be read: " + e.Message);
                            }
                            order = ServerOrder.Stage(srv.Env.Root, want, record, cfg.CollectionStore, Path.Combine(f.Dir, "order-stage"), [ServerPlugins.Content, ServerPlugins.Last], logf, mayDrop, creation, srv.Env.GameData, ServerOrder.ReadStart(chargenDoc), since, stale);
                            logf("load order: " + (order.Added.Count > 0 ? $"{string.Join(", ", order.Added)} added, " : "") + (stale.Count > 0 ? $"{string.Join(", ", stale)} changed, " : "") + $"{order.Entries.Count} plugins, collection {record.Slug} revision {record.Revision}");
                            // The items this order's newly forgotten plugins swap for kept
                            // ones (#9569): rewritten in the saves once, by the gate's
                            // Swap-ForgottenForms, between the stop and the start. ONE SHOT:
                            // this goes once Dev and Main have both run it.
                            var swaps = ServerOrder.Becomes(droppedDoc, record)
                                .Where(kv => (order.Forgotten ?? []).Contains(ServerOrder.PluginOf(kv.Key), StringComparer.OrdinalIgnoreCase))
                                .OrderBy(kv => kv.Key, StringComparer.OrdinalIgnoreCase).ToList();
                            if (swaps.Count > 0)
                            {
                                if (Gate == null) return new Outcome("failure", $"not applied: the load order takes out {string.Join(", ", swaps.Select(kv => ServerOrder.PluginOf(kv.Key)).Distinct())}, whose items are swapped in the saves by the deploy gate, and this agent runs no gate");
                                swapLine = $"Swap-ForgottenForms -Server {env} -Swap " + string.Join(",", swaps.Select(kv => kv.Key + "=" + kv.Value));
                                // A queued request must not acquire a later Deployment's hold.
                                if (srv.Env.Approved)
                                {
                                    if (!Regex.IsMatch(workName, @"\Adeployment-[1-9][0-9]{0,18}\z"))
                                        return new Outcome("failure", "not applied: the Main save swap needs its Deployment number");
                                    swapLine += " -Deployment " + workName["deployment-".Length..];
                                }
                                foreach (var (from, to) in swaps) logf($"load order: every {from} in {env}'s saves becomes {to} while the server is stopped");
                            }
                            plugins ??= new Dictionary<string, string>(StringComparer.Ordinal);
                            foreach (var (at, path) in order.Files) plugins[at] = path;
                        }
                    }
                }
                catch (Exception e) when (e is InvalidDataException or IOException or JsonException or UnauthorizedAccessException)
                {
                    return new Outcome("failure", "not applied: the load order: " + e.Message);
                }
            }
            if (own != null)
            {
                try
                {
                    plugins ??= new Dictionary<string, string>(StringComparer.Ordinal);
                    foreach (var (at, path) in ServerPlugins.Stage(srv.Env.Root, Path.Combine(f.Dir, "plugins-stage"), own, srv.Env.GameData, logf, order == null ? "" : Path.Combine(f.Dir, "order-stage", ServerPlugins.Dir)))
                        plugins[at] = path;
                }
                catch (Exception e) when (e is InvalidDataException or IOException or UnauthorizedAccessException)
                {
                    return new Outcome("failure", "not applied: the Release's plugins: " + e.Message);
                }
            }
            // The game's and the mods' scripts (#5035, #8189): the folder the
            // game's own scripts and those of the collection revision the
            // Release's commit records (#9908) lay out on the order the server
            // runs after this Deployment, and the settings naming it. Either
            // one not the server's goes in by the same stop, swap and start as
            // the plugins.
            if (commitRecord == null)
            {
                try { commitRecord = ServerOrder.ReadRecord(await gh.FileAt(ServerOrder.Record, m.Commit, ct)); }
                catch (Exception e) when (e is GitHubException or HttpRequestException or TaskCanceledException)
                {
                    return new Outcome("error", $"the Release commit's {ServerOrder.Record} could not be read, so whose scripts the server runs is not known: " + e.Message);
                }
                catch (Exception e) when (e is InvalidDataException or JsonException)
                {
                    return new Outcome("failure", $"not applied: the Release commit's {ServerOrder.Record}: " + e.Message);
                }
            }
            string? scripts = null;
            try
            {
                var settingsFrom = plugins != null && plugins.TryGetValue(ServerOrder.Settings, out var so) ? so : Path.Combine(srv.Env.Root, ServerOrder.Settings);
                var runs = order?.Entries ?? ServerOrder.Entries(JsonNode.Parse(File.ReadAllText(Path.Combine(srv.Env.Root, ServerOrder.Settings)).TrimStart('\uFEFF'))
                    ?? throw new InvalidDataException("the server's server-settings.json is empty"));
                if (runs.Count == 0) runs = [.. BotPass.FiveMasters];
                var part = ServerScripts.PartIn(cfg.CollectionStore, commitRecord.Slug, commitRecord.Revision);
                var sm = ServerScripts.Stage(srv.Env.Root, runs, srv.Env.GameData, part, commitRecord.Revision, settingsFrom, Path.Combine(f.Dir, "scripts-stage"), logf);
                if (sm.Folder != null || sm.Settings != null) plugins ??= new Dictionary<string, string>(StringComparer.Ordinal);
                if (sm.Settings != null) plugins![ServerOrder.Settings] = sm.Settings;
                scripts = sm.Folder;
            }
            catch (Exception e) when (e is InvalidDataException or IOException or JsonException or UnauthorizedAccessException)
            {
                return new Outcome("failure", "not applied: the game's scripts: " + e.Message);
            }
            if (plugins != null && swapZip == null)
            {
                // The same build stays: its record is the one the folder runs.
                var runningRec = Path.Combine(srv.Env.Root, "server-build.json");
                if (!File.Exists(runningRec)) return new Outcome("failure", "not applied: the server has no server-build.json, and the Release carries no server build to give it");
                swapRecord = Files.ReadShared(runningRec);
            }
            if (pass)
            {
                logf(swapZip == null ? "the bot pass first, on a throwaway copy of the server with this gamemode (#5196)"
                                     : "the bot pass first, on a throwaway copy of the server with this gamemode and the new server build (#5196)");
                Outcome bp;
                await passTurn.WaitAsync(ct);
                try { bp = await (MakeBotPass?.Invoke(passEnv) ?? new BotPass(passEnv, Tasks)).Run(f.Files, m.Parts["bot"].Select(x => x.Name).ToList(), logf, quote, ct, swapZip, workName, plugins, order?.Entries, scripts, env == DevEnv ? PassedPath : ""); }
                finally { passTurn.Release(); }
                if (tryOnly != null) return bp.State != "success" ? bp : bp with { Summary = $"{tag} on a copy of {env}: {bp.Summary}" };
                if (bp.State != "success") return bp;
                logf(bp.Summary);
            }
            else if (tryOnly != null) return new Outcome("failure", "not tried: no bot pass is set up on this box (Install-DeployAgent.ps1 sets it up)");
            else if (botPass)
            {
                logf("no bot pass: it is not set up on this box yet (Install-DeployAgent.ps1 sets it up)");
            }
            // Voice goes in before the gamemode that pushes positions to it,
            // after the bot pass, so a voice that does not answer leaves the
            // server as it was.
            var voiceIn = "";
            if (m.Parts.TryGetValue(AppKinds.Voice, out var voicePart) && Voices.TryGetValue(env, out var voice))
            {
                var vzip = AppKinds.ZipName(AppKinds.Voice);
                if (voicePart.Count != 1 || voicePart[0].Name != vzip || !f.Files.TryGetValue(vzip, out var vpath))
                    return new Outcome("failure", $"not applied: the Release's voice part is not the one file {vzip}");
                // A hold can arrive while we fetch and try a release. Check
                // before changing voice as well as before touching the server.
                var held = srv.MainSaveHold();
                if (held != "") return new Outcome("error", held);
                logf($"voice first, into {voice.Env.Root}");
                var vo = await voice.Apply(vpath, rel.TagName, m.Commit, $"deploy agent {version} on {Host}", logf, ct);
                if (vo.State != "success") return vo with { Summary = "voice: " + vo.Summary + "; the gamemode was not touched" };
                voiceIn = "; voice runs it too";
            }
            var outc = swapRecord != null && (swapZip != null || plugins != null)
                ? await srv.ApplyServerBuild(swapZip, swapRecord, f.Files, tag, who, logf, quote, ct, plugins: plugins, scripts: scripts,
                    beforeStart: swapLine == null ? null : (l, c) => SwapSaves(srv, swapLine, who, l, c))
                : await srv.ApplyGamemode(f.Files, tag, who, logf, quote, ct);
            if (outc.State != "success") return voiceIn == "" ? outc : outc with { Summary = outc.Summary + $"; voice already runs {rel.TagName}" };
            var gm = Path.Combine(srv.Env.Root, "gamemode.js");
            Records.Write(srv, new DeployRecord
            {
                Component = "gamemode",
                Name = rel.TagName,
                Commit = m.Commit,
                Sha256 = ReleaseFetch.FileSha256(gm),
                Size = new FileInfo(gm).Length,
                Files = Server.ReloadFiles.Length + (f.Files.ContainsKey(Tables.Zip) ? Tables.Count(Path.Combine(srv.Env.Root, Tables.Dir)) : 0),
                DeployedUtc = Records.UtcNow(),
                From = $"deploy agent {version} on {Host}",
            }, logf);
            var onOrder = order != null ? $" on its load order of {order.Entries.Count} plugins" : "";
            return outc with { Summary = rel.TagName + ": " + outc.Summary + onOrder + voiceIn };
        }
        finally
        {
            try { if (Directory.Exists(dir)) Directory.Delete(dir, true); } catch (IOException) { }
        }
    }

    /// <summary>The one-time swap of a forgotten plugin's items in the saves
    /// (#9569), run by the gate while the Deployment has the server stopped:
    /// "" when it is done, otherwise why not, which puts the old files back.
    /// The run is the gate's and goes on without this agent, so the swap's
    /// note says it has begun until the gate has answered (#9605).</summary>
    async Task<(string Why, bool Uncertain)> SwapSaves(Server srv, string line, string who, Action<string> logf, CancellationToken ct)
    {
        logf("the saves first: " + line);
        var unsaid = srv.SavesBegin(line, who, logf);
        if (unsaid != "") return ("the saves were not swapped: " + unsaid, false);
        GateRun run;
        try { run = await srv.RunSaveSwap(Gate!, line, who, logf, ct); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or OperationCanceledException or FormatException or OverflowException)
        {
            return ("the gate did not say how the save swap ended: " + e.Message, true);
        }
        // A confirmed refusal and a broken pipe can both have code 65.
        // Even SWAP DONE is just output until the gate answers with @END.
        if (run.Taken && !run.Ended) return ("the gate went away during the save swap", true);
        // A timeout reports an attempted tree stop. The broker doesn't
        // verify the wait's result, so Main has no proof that writing ended.
        if (srv.Env.Approved && run.Taken && run.Code == -1) return ("the gate timed out during the save swap", true);
        if (srv.Env.Approved && run.Taken && run.Code == 75) return ("the writer could not confirm its Main save hold or the write", true);
        srv.SavesEnded(logf);
        if (!run.Taken) return ("the saves were not swapped: " + (run.Lines.LastOrDefault() ?? "the gate did not take the line"), false);
        if (run.Code != 0) return ("the saves were not swapped: " + (run.Lines.LastOrDefault(x => x.StartsWith("STOP", StringComparison.Ordinal)) ?? $"Swap-ForgottenForms ended with exit {run.Code} and gave no reason"), false);
        if (!run.Lines.Any(x => x.StartsWith("SWAP DONE", StringComparison.Ordinal))) return ("the saves were not swapped: Swap-ForgottenForms did not say SWAP DONE", false);
        return ("", false);
    }

    /// <summary>Fetches a build Release, holds it to its signature, and puts the
    /// app's zip in (App.Apply): the site's or the Discord bot's part, one zip
    /// each (scripts/release/App-Part.ps1). expectCommit, when given, is the
    /// commit the Release must be (a Deployment's).</summary>
    public async Task<Outcome> ApplyAppRelease(string env, string tag, string expectCommit, string workName, Action<string> logf, CancellationToken ct)
    {
        var app = Apps[env];
        var kind = app.Env.Kind;
        if (!BuildTag.IsMatch(tag)) return new Outcome("failure", $"not applied: \"{tag}\" is not a build-<...> Release tag");
        Release rel;
        try { rel = await gh.ReleaseByTag(tag, ct); }
        catch (GitHubException e) when (e.Status == 404) { return new Outcome("failure", "not applied: there is no published Release " + tag); }
        catch (Exception e) when (e is GitHubException or HttpRequestException or TaskCanceledException) { return new Outcome("error", "the Release could not be read: " + e.Message); }
        var dir = Path.Combine(cfg.Home, "work", workName);
        try
        {
            var part = AppKinds.Part(kind);
            Fetched f;
            try { f = await ReleaseFetch.Fetch(gh, verify, rel, dir, [part], logf, ct); }
            catch (Exception e) when (e is InvalidDataException or IOException or HttpRequestException) { return new Outcome("failure", "not applied: " + e.Message); }
            var m = f.Manifest;
            if (!string.Equals(m.Repo.Split('/')[^1], cfg.Repo.Split('/')[^1], StringComparison.OrdinalIgnoreCase))
                return new Outcome("failure", $"not applied: the Release was built from {m.Repo}, not {cfg.Repo}");
            if (expectCommit != "" && m.Commit != expectCommit)
                return new Outcome("failure", $"not applied: the Release is commit {Short(m.Commit)} and the Deployment is {Short(expectCommit)}");
            var zipName = AppKinds.ZipName(kind);
            if (m.Parts[part].Count != 1 || !f.Files.TryGetValue(zipName, out var zip))
                return new Outcome("failure", $"not applied: the Release's {part} part is not the one file {zipName}");
            logf($"release {rel.TagName}, commit {m.Commit}");
            return await app.Apply(zip, rel.TagName, m.Commit, $"deploy agent {version} on {Host}", logf, ct);
        }
        finally
        {
            try { if (Directory.Exists(dir)) Directory.Delete(dir, true); } catch (IOException) { }
        }
    }

    /// <summary>What a deploy quotes from a game server's own log (#5268):
    /// into quoted, under what it is and when, and only a line in the
    /// deploy's log saying how many lines and where they are kept. The
    /// deploy's log is served to anybody; a server's lines carry Discord ids,
    /// character and game data, and addresses, so they stay where only the
    /// gate reads them (Records.PublishQuotes, Get-Logs).</summary>
    static Quote Quoter(string id, List<string> quoted, Action<string> logf) => (what, said) =>
    {
        if (said.Count == 0) return;
        quoted.Add($"{DateTime.Now:h:mm:ss tt}  --- {what} ---");
        foreach (var l in said) quoted.Add("  " + l);
        logf($"{what}: {said.Count} line{(said.Count == 1 ? "" : "s")}, kept on the box in the server's {Records.PrivateDir} folder as {Records.QuotesName(id)}, not here (Get-Logs brings it)");
    };

    /// <summary>Writes what the deploy quoted before its log is published, so
    /// a file that could not be written is said in that log.</summary>
    void KeepQuotes(string env, string id, List<string> quoted, Action<string> logf)
    {
        if (quoted.Count == 0 || !servers.TryGetValue(env, out var srv)) return;
        var why = Records.PublishQuotes(srv, id, quoted);
        if (why != "") logf($"THE SERVER'S LINES NAMED ABOVE WERE NOT KEPT: {Records.QuotesName(id)} could not be written: {why}");
    }

    /// <summary>Leaves a deploy's log where the outside can read it and hands
    /// back its address: a server's data folder, or an app's LogDir.</summary>
    string PublishLog(string env, string id, List<string> lines)
    {
        if (servers.TryGetValue(env, out var srv)) return Records.PublishLog(srv, id, lines);
        if (Apps.TryGetValue(env, out var app)) return Records.PublishLog(app.Env.LogDir, app.Env.LogBase, id, lines);
        return "";
    }

    /// <summary>The gate's Deploy-Release verb: one Release by its tag.
    /// Rollback is this with the Release before. It does not wait on a bot
    /// pass: a rollback puts back a gamemode dev has already run, and is
    /// wanted at once.
    ///
    /// It makes a Deployment of the tag to the environment's GitHub
    /// environment first and says how it went on it, the way the service
    /// answers a merge release's (#8475). Launchers (#6210), the News tab,
    /// promote-main.yml and the site read what an environment runs from its
    /// Deployments, so a deploy that left GitHub out had them all naming the
    /// Release before it. The payload says "by": "tag", and the service
    /// never applies such a Deployment (Pass): this verb answers its own.
    /// Nothing is applied when GitHub makes no Deployment, since the box
    /// would then run what GitHub does not say.</summary>
    public async Task<Outcome> DeployTag(string env, string tag, CancellationToken ct)
    {
        var id = $"{tag}-{DateTime.Now:yyyyMMdd-HHmmss}";
        var lines = new List<string>();
        void Logf(string s) { lines.Add($"{DateTime.Now:h:mm:ss tt}  {s}"); log(s); }
        var quoted = new List<string>();
        var quote = Quoter(id, quoted, Logf);
        Logf($"deploy agent {version} on {Host}: {tag} to {env}, by the deploy gate");
        Deployment? dep = null;
        Outcome outc;
        // Main takes only a Deployment Patrick approved (#5181); putting main
        // back is promoting the Release before through promote-main.yml.
        if (servers.TryGetValue(env, out var s0) && s0.Env.Approved)
            outc = new Outcome("failure", $"not applied: {env} takes only a Deployment Patrick approved (promote-main.yml), never a tag by the gate");
        else if (!servers.ContainsKey(env) && !Apps.ContainsKey(env))
            outc = new Outcome("failure", $"not applied: this agent does not look after {env}");
        else if (!BuildTag.IsMatch(tag))
            outc = new Outcome("failure", $"not applied: \"{tag}\" is not a build-<...> Release tag");
        else
        {
            var where = cfg.Environments[env].GitHubEnvironment;
            var payload = new SortedDictionary<string, string> { ["release"] = tag, ["by"] = ByTag };
            if (Apps.TryGetValue(env, out var app)) payload["part"] = AppKinds.Part(app.Env.Kind);
            Outcome? unmade = null;
            try
            {
                // The live site and bot are production, as merge-release.yml
                // makes theirs; a server's is not.
                dep = await gh.CreateDeployment(tag, where, payload, $"Release {tag} to {where}, by tag (Deploy-Release)", Apps.ContainsKey(env), ct);
                await gh.SetStatus(dep.Id, "in_progress", "the deploy agent on the box is applying this, by tag", "", ct);
                Logf($"deployment {dep.Id} of {Short(dep.Sha)} to {where} says how this goes");
            }
            catch (Exception e) when (e is GitHubException or HttpRequestException or TaskCanceledException or JsonException or InvalidDataException)
            {
                // A Deployment made but not marked in_progress is said on below.
                unmade = new Outcome("error", $"not applied: GitHub {(dep == null ? "made no Deployment" : $"took no status on deployment {dep.Id}")} of {tag} to {where}, so it could not say {env} runs it: {e.Message}");
            }
            outc = unmade ?? await ApplyRelease(env, tag, "", "tag-" + id, Logf, quote, ct);
        }
        Logf(outc.State.ToUpperInvariant() + ": " + outc.Summary);
        KeepQuotes(env, id, quoted, Logf);
        var url = PublishLog(env, id, lines);
        if (url != "") log("the log: " + url);
        if (dep == null) return outc;
        try { await gh.SetStatus(dep.Id, outc.State, outc.Summary, url, ct); }
        catch (Exception e) when (e is GitHubException or HttpRequestException or TaskCanceledException)
        {
            // The box runs what it ran; GitHub still says in_progress, which
            // nothing reads as running, so the verb fails and says so.
            log($"deployment {dep.Id}: its {outc.State} could not be said on GitHub: {e.Message}");
            return new Outcome("error", $"{outc.State} on the box, but GitHub was not told on deployment {dep.Id}: {e.Message}");
        }
        return outc;
    }

    /// <summary>The payload's "by" on a Deployment a deploy by tag made (#8475).</summary>
    public const string ByTag = "tag";

    /// <summary>Whether a Deployment was made by a deploy by tag, which
    /// answers it itself, so the service leaves it alone.</summary>
    public static bool PayloadByTag(JsonElement payload)
    {
        var p = payload;
        if (p.ValueKind == JsonValueKind.String)
        {
            try
            {
                using var d = JsonDocument.Parse(p.GetString() ?? "");
                p = d.RootElement.Clone();
            }
            catch (JsonException) { return false; }
        }
        return p.ValueKind == JsonValueKind.Object && p.TryGetProperty("by", out var b) && b.ValueKind == JsonValueKind.String && b.GetString() == ByTag;
    }

    // ---- the service --------------------------------------------------------------

    sealed record Working(string Deployment, string Env, string Started);

    /// <summary>Once as the service starts. Each Deployment it was part way
    /// through when it last stopped (one an environment, and the one record
    /// agents before the per-environment loops kept, working.json) gets an
    /// error status naming that, and a program an update left behind is
    /// removed.</summary>
    public async Task Start(CancellationToken ct)
    {
        if (exe != "" && File.Exists(exe + ".old"))
        {
            try { File.Delete(exe + ".old"); log("removed the agent an update replaced"); } catch (IOException) { }
        }
        // A swap the agent ended in the middle of (#9605).
        foreach (var (env, srv) in servers)
        {
            var quoted = new List<string>();
            void Logf(string s) => log($"{env}: {s}");
            var id = $"finish-{DateTime.Now:yyyyMMdd-HHmmss}";
            var why = await srv.FinishSwap("the deploy agent, as it starts", Logf, Quoter(id, quoted, Logf));
            KeepQuotes(env, id, quoted, Logf);
            if (why != "") Logf("THE LAST SWAP DID NOT END AND COULD NOT BE PUT BACK: " + why);
        }
        var state = Path.Combine(cfg.Home, "state");
        if (!Directory.Exists(state)) return;
        foreach (var path in Directory.GetFiles(state, "working*.json").OrderBy(p => p, StringComparer.Ordinal))
        {
            try
            {
                var w = JsonSerializer.Deserialize<Working>(File.ReadAllText(path));
                if (w != null && long.TryParse(w.Deployment, out var id))
                {
                    await gh.SetStatus(id, "error", $"the deploy agent stopped part way through this (started {w.Started}); its log on the box says how far it got", "", ct);
                    log($"deployment {id} was cut short when the agent last stopped; marked error");
                }
            }
            catch (Exception e) when (e is JsonException or GitHubException or HttpRequestException or InvalidOperationException)
            {
                log("a deployment was cut short and its status could not be set: " + e.Message);
                continue;
            }
            File.Delete(path);
        }
    }

    /// <summary>The service's loops: one for each environment, so a site or
    /// bot change goes in while dev is still in a bot pass (up to
    /// botPassSeconds) instead of waiting behind it (#5190: on build-20261102.2
    /// the Site and Discord bot Deployments sat with no status while Dev ran).
    /// Each loop applies one Deployment of its environment at a time. A pass
    /// that fails is said in the log (once for each new reason) and the next
    /// pass looks again from GitHub's record, which is the desired state:
    /// nothing is tried again from memory. The update check takes every
    /// environment's turn first, so a restart never cuts an apply short.</summary>
    public async Task Run(CancellationToken ct)
    {
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var loops = new List<Task>();
        // Before Start, which can be a while putting a cut-short swap back:
        // the gate reads what this one keeps (#10818).
        if (Content != null) loops.Add(ContentAsksLoop(stop.Token));
        try
        {
            await Start(ct);
            var envs = cfg.Environments.Keys.OrderBy(k => k, StringComparer.Ordinal).ToList();
            // A hotfix's try has a loop of its own (#9810): Dev's and Main's
            // Deployments never wait behind it, nor an urgent fix behind them.
            if (TriesHotfixes) envs.Add(HotfixTurn);
            var turns = envs.ToDictionary(e => e, _ => new SemaphoreSlim(1, 1));
            loops.AddRange(envs.Select(e => Loop(e, turns[e], stop.Token)).Append(UpdateLoop(turns.Values.ToList(), stop.Token)));
            if (servers.Count > 0) loops.Add(WindowsRestartLoop(stop.Token));
            // The first to end is the update loop with a newer agent in place
            // (RestartException), or all of them when the service stops.
            var first = await Task.WhenAny(loops);
            stop.Cancel();
            await first;
        }
        finally
        {
            stop.Cancel();
            // Every loop has ended before Run does; what ended the first is
            // what Run says, above.
            await Task.WhenAll(loops.Select(l => l.ContinueWith(_ => { }, TaskScheduler.Default)));
        }
    }

    async Task Loop(string env, SemaphoreSlim turn, CancellationToken ct)
    {
        string said = "";
        while (!ct.IsCancellationRequested)
        {
            try { await turn.WaitAsync(ct); } catch (OperationCanceledException) { return; }
            try
            {
                // A merge's Release is tried in dev's own turn: what dev runs
                // stays as it is while its copy is made and played on.
                if (env == DevEnv && TriesReleases) await PassTrial(ct);
                await (env == HotfixTurn ? PassHotfix(ct) : Pass(env, ct));
                if (servers.TryGetValue(env, out var server)) await server.StaffRestart(log, ct);
                said = "";
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { return; }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                var s = $"{env}: {e.Message}";
                if (s != said) { said = s; log(s); }
            }
            finally { turn.Release(); }
            try { await Task.Delay(TimeSpan.FromSeconds(cfg.PollSeconds), ct); } catch (OperationCanceledException) { return; }
        }
    }

    /// <summary>Says the box's own restarts for Windows updates ahead
    /// (WindowsRestart, #5784), each pollSeconds. It takes no environment's
    /// turn: it writes only the restart notice and the game's countdown,
    /// never a server's files, and leaves a restart already coming alone.</summary>
    async Task WindowsRestartLoop(CancellationToken ct)
    {
        var watch = new WindowsRestart(servers, log);
        string said = "";
        while (!ct.IsCancellationRequested)
        {
            try { await watch.Pass(ct); said = ""; }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { return; }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                var s = "windows restart: " + e.Message;
                if (s != said) { said = s; log(s); }
            }
            try { await Task.Delay(TimeSpan.FromSeconds(cfg.PollSeconds), ct); } catch (OperationCanceledException) { return; }
        }
    }

    async Task UpdateLoop(List<SemaphoreSlim> turns, CancellationToken ct)
    {
        string said = "";
        while (!ct.IsCancellationRequested)
        {
            var held = new List<SemaphoreSlim>();
            try
            {
                foreach (var t in turns) { await t.WaitAsync(ct); held.Add(t); }
                await SelfUpdate(ct);
                said = "";
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { return; }
            catch (RestartException) { throw; }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                var s = "update check: " + e.Message;
                if (s != said) { said = s; log(s); }
            }
            finally { foreach (var t in held) t.Release(); }
            try { await Task.Delay(TimeSpan.FromMinutes(cfg.UpdateMinutes), ct); } catch (OperationCanceledException) { return; }
        }
    }

    /// <summary>The environment's newest Deployment, applied when nobody has
    /// said anything on it yet. Older ones with no status are marked inactive:
    /// the newest is the desired state, and applying the ones before it first
    /// would only put in what is about to be replaced. A newest one a deploy
    /// by tag made is never applied here: the gate's verb is applying it.
    /// On Main, GitHub also makes a Deployment of its own for the job that
    /// waits for Patrick, and puts "waiting" on it a moment later. Read in that
    /// moment it looked like one to apply: on 23 Dec 2026 the agent wrote
    /// in_progress and failure on build-1.3.276's, before he had answered (#10191).
    /// So only a Deployment the approved job made (ByPromotion) counts there,
    /// and nothing is written on any other.</summary>
    public async Task Pass(string env, CancellationToken ct)
    {
        // Only the service builds content, through the gate; a single look
        // (once) leaves its Deployments to it.
        if (cfg.Environments[env].Kind == ContentBuild.Kind && Content == null) return;
        if (cfg.Environments[env].Kind == ContentBuild.Kind) { await PassContent(env, ct); return; }
        var deps = await gh.Deployments(cfg.Environments[env].GitHubEnvironment, 10, ct);
        if (cfg.Environments[env].Approved) deps = deps.Where(d => ByPromotion(d.Payload)).ToList();
        if (deps.Count == 0) return;
        var newest = deps[0];
        // A deploy by tag (#8475) answers its own Deployment, and is what the
        // environment runs once it ends; one newer than any other is left to it.
        if (PayloadByTag(newest.Payload)) return;
        if ((await gh.Statuses(newest.Id, ct)).Count > 0) return;
        foreach (var d in deps.Skip(1))
        {
            if ((await gh.Statuses(d.Id, ct)).Count > 0) continue;
            await gh.SetStatus(d.Id, "inactive", $"not applied: deployment {newest.Id} came after it and is applied instead", "", ct);
            log($"{env}: deployment {d.Id} is older than {newest.Id} and was never applied; marked inactive");
        }
        await Apply(env, newest, ct);
    }

    // ---- a hotfix, tried before Patrick is asked (#9810) ---------------------------

    /// <summary>Whether this agent tries hotfixes: it looks after the live
    /// server, and has a bot pass (dev's) to play on a copy of it. Nothing in
    /// agent.json says so by itself.</summary>
    public bool TriesHotfixes => servers.ContainsKey(MainEnv) && servers.TryGetValue(DevEnv, out var dev) && dev.Env.BotPassRoot != "";

    /// <summary>The newest Deployment to Hotfix, tried when nobody has said
    /// anything on it yet: the bot pass dev's Deployments wait on, on a
    /// throwaway copy of the live server with the hotfix in it. Dev runs main's
    /// builds, which is not what the hotfix goes onto, so it is no test of it.
    /// The live server is read and never changed, whatever the pass says. Its
    /// success is what promote-on-dev.yml starts the promotion on and what
    /// NotApproved asks for in the place of dev's. Older ones nobody answered
    /// are marked inactive, as Pass marks them.</summary>
    public Task PassHotfix(CancellationToken ct) => PassTry(HotfixEnvironment, HotfixTurn, "the live server", ct,
        d => (MainEnv, new Try(servers[MainEnv].Env.WithBotPassOf(servers[DevEnv].Env))));

    // ---- a merge's Release, tried before it is published (#10109) -------------------

    /// <summary>Whether this agent tries a merge's Release: the service, on a
    /// box with a dev server.</summary>
    public bool TriesReleases => DraftGh != null && servers.ContainsKey(DevEnv);

    /// <summary>The newest Deployment to Trial, tried when nobody has said
    /// anything on it yet: a merge's Release while it is a draft, put through
    /// the bot pass on a throwaway copy of dev as its Deployment to Dev would
    /// be. Until #10109 that pass came after the Release was out, so
    /// build-1.3.273, whose server ended before its gamemode loaded, was
    /// published, and the site and the Discord bot took it, before anything
    /// had started a server with it. merge-release.yml publishes the draft
    /// only on this Deployment's success. Dev is read and never changed. The
    /// Deployment to Dev that follows plays no second pass while its copy is
    /// the one that passed here (BotPass.Run).</summary>
    public Task PassTrial(CancellationToken ct) => PassTry(TrialEnvironment, TrialTurn, "the dev server", ct,
        d => (DevEnv, new Try(servers[DevEnv].Env, PayloadDraft(d.Payload))));

    /// <summary>The newest Deployment to an environment that only tries: what
    /// says which server's copy it is tried on and how. Nothing is put in,
    /// and its status is the bot pass's answer.</summary>
    async Task PassTry(string environment, string turn, string where, CancellationToken ct, Func<Deployment, (string env, Try on)> what)
    {
        var deps = await gh.Deployments(environment, 10, ct);
        if (deps.Count == 0) return;
        var d = deps[0];
        if ((await gh.Statuses(d.Id, ct)).Count > 0) return;
        foreach (var o in deps.Skip(1))
        {
            if ((await gh.Statuses(o.Id, ct)).Count > 0) continue;
            await gh.SetStatus(o.Id, "inactive", $"not tried: deployment {d.Id} came after it and is tried instead", "", ct);
        }
        var lines = new List<string>();
        void Logf(string s) { lines.Add($"{DateTime.Now:h:mm:ss tt}  {s}"); log($"{turn} deployment {d.Id}: {s}"); }
        var quoted = new List<string>();
        var quote = Quoter(d.Id.ToString(), quoted, Logf);
        var answered = false;
        Files.WriteWhole(StatePath(turn), JsonSerializer.SerializeToUtf8Bytes(new Working(d.Id.ToString(), turn, Records.UtcNow())));
        try
        {
            await gh.SetStatus(d.Id, "in_progress", $"the deploy agent on the box is trying this on a copy of {where}", "", ct);
            Logf($"deploy agent {version} on {Host}, deployment {d.Id} of {Short(d.Sha)} by {d.Creator?.Name}");
            Outcome outc;
            try
            {
                var (env, on) = what(d);
                outc = await ApplyRelease(env, PayloadRelease(d.Payload), d.Sha, $"deployment-{d.Id}", Logf, quote, ct, botPass: true, tryOnly: on);
            }
            catch (Exception e) when (e is InvalidDataException or JsonException) { outc = new Outcome("failure", "not tried: " + e.Message); }
            Logf(outc.State.ToUpperInvariant() + ": " + outc.Summary);
            KeepQuotes(DevEnv, d.Id.ToString(), quoted, Logf);
            // On dev's page of deploy logs: the live server's folder is not
            // written to by a try.
            var url = PublishLog(DevEnv, d.Id.ToString(), lines);
            await gh.SetStatus(d.Id, outc.State, outc.Summary, url, CancellationToken.None);
            answered = true;
        }
        // As in Apply: a try stopped part way is answered at the next start.
        finally { if (answered || !ct.IsCancellationRequested) File.Delete(StatePath(turn)); }
    }

    /// <summary>The Release an environment runs, by its newest Deployment that
    /// ended in success, or "".</summary>
    async Task<string> Runs(string environment, CancellationToken ct)
    {
        foreach (var d in await gh.Deployments(environment, 30, ct))
        {
            string t;
            try { t = PayloadRelease(d.Payload); } catch (Exception e) when (e is InvalidDataException or JsonException) { continue; }
            if ((await gh.Statuses(d.Id, ct)).Any(s => s.State == "success")) return t;
        }
        return "";
    }

    ContentAsks? contentAsks;
    /// <summary>What is known of the asks to Content, kept in a file for the
    /// gate as well (#10818).</summary>
    public ContentAsks Asks => LazyInitializer.EnsureInitialized(ref contentAsks, () => new ContentAsks(gh, cfg, log));

    /// <summary>Reads the asks for the gate's file each pollSeconds. It takes
    /// no environment's turn: a content build holds its own for as long as it
    /// runs, and a trial has its turn at the gate right after one.</summary>
    async Task ContentAsksLoop(CancellationToken ct)
    {
        string said = "";
        while (!ct.IsCancellationRequested)
        {
            try { await Asks.Read(ct); said = ""; }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { return; }
            catch (Exception e)
            {
                var s = $"{ContentAsks.Name}, which the gate reads, stays as it was: {e.Message}";
                if (s != said) { said = s; log(s); }
            }
            try { await Task.Delay(TimeSpan.FromSeconds(cfg.PollSeconds), ct); } catch (OperationCanceledException) { return; }
        }
    }

    /// <summary>The content build's asks (#6879). The newest ask for main's
    /// build stands for every older one, which are marked inactive: the gate
    /// builds main as it is. It takes the place in the line of the oldest of
    /// them: with a place of its own at the end, each merge that changed the
    /// content put main's build behind every queued merge's asked before it,
    /// and on a busy evening no release got its content. Each ask for a
    /// queued merge or a hotfix is its own, since each merge group and each
    /// hotfix (#9810) waits on its own commit's build. An ask for a queued
    /// merge the queue no longer holds is answered in the same pass, unbuilt:
    /// its merge group is gone and nobody waits on it, and answering one a
    /// pass made each cost the agent's whole wait between passes (#10713: five
    /// such asks took 8:59 to 9:04 AM on 28 Dec while a release waited). The
    /// oldest ask left unanswered is applied, one a pass.</summary>
    async Task PassContent(string env, CancellationToken ct)
    {
        var deps = await gh.Deployments(cfg.Environments[env].GitHubEnvironment, 100, ct);
        var open = new List<Deployment>();
        foreach (var d in deps)
        {
            if (Asks.HasAnswer(d.Id)) continue;
            var states = await gh.Statuses(d.Id, ct);
            if (states.Count == 0) open.Add(d);
            else Asks.Found(d.Id, states);
        }
        if (open.Count == 0) return;
        // Newest first, as GitHub lists them, answered or not.
        var newestMain = deps.FirstOrDefault(d => !ContentBuild.IsOwnCommit(d.Payload));
        foreach (var d in open.Where(d => !ContentBuild.IsOwnCommit(d.Payload) && d.Id != newestMain!.Id).ToList())
        {
            await gh.SetStatus(d.Id, "inactive", $"not applied: deployment {newestMain!.Id} came after it and builds main as it is", "", ct);
            log($"{env}: deployment {d.Id} is older than {newestMain!.Id} and was never applied; marked inactive");
            open.Remove(d);
            Asks.Gave(d.Id, inactive: true);
        }
        if (open.Count == 0) return;
        var gone = open.Where(d => ContentBuild.QueuedCommit(d.Payload) != "").ToList();
        if (gone.Count > 0)
        {
            var heads = await gh.QueueHeads(ct);
            foreach (var d in gone.Where(d => !heads.Contains(ContentBuild.QueuedCommit(d.Payload))))
            {
                var c = ContentBuild.QueuedCommit(d.Payload);
                await gh.SetStatus(d.Id, "inactive", $"not built: the merge queue no longer holds {Short(c)}, so its merge group waits on nothing", "", ct);
                log($"{env}: deployment {d.Id} asks for the queued merge {Short(c)}, which the merge queue no longer holds; marked inactive, unbuilt");
                open.Remove(d);
                Asks.Gave(d.Id, inactive: true);
            }
        }
        if (open.Count == 0) return;
        var place = newestMain?.Id ?? 0;
        foreach (var d in deps.Where(d => !ContentBuild.IsOwnCommit(d.Payload)).Skip(1).TakeWhile(d => Asks.WasStoodFor(d.Id))) place = d.Id;
        await Apply(env, open.OrderBy(d => d.Id == newestMain?.Id ? place : d.Id).First(), ct);
    }

    /// <summary>Reads the payload a Deployment carries: the Release tag. GitHub
    /// hands it back as the object it was given or as a string holding it.</summary>
    public static string PayloadRelease(JsonElement payload)
    {
        var p = payload;
        if (p.ValueKind == JsonValueKind.String)
        {
            using var d = JsonDocument.Parse(p.GetString() ?? "");
            p = d.RootElement.Clone();
        }
        if (p.ValueKind != JsonValueKind.Object || !p.TryGetProperty("release", out var r) || r.ValueKind != JsonValueKind.String)
            throw new InvalidDataException("the Deployment has no payload naming a Release");
        return r.GetString()!;
    }

    /// <summary>The id of the draft Release a Deployment to Trial names beside
    /// its tag (merge-release.yml).</summary>
    public static long PayloadDraft(JsonElement payload)
    {
        var p = payload;
        if (p.ValueKind == JsonValueKind.String)
        {
            using var d = JsonDocument.Parse(p.GetString() ?? "");
            p = d.RootElement.Clone();
        }
        if (p.ValueKind != JsonValueKind.Object || !p.TryGetProperty("draft", out var r) || r.ValueKind != JsonValueKind.Number || !r.TryGetInt64(out var id) || id <= 0)
            throw new InvalidDataException("the Deployment has no payload naming a draft Release");
        return id;
    }

    /// <summary>The part a Deployment to an app's environment names, beside
    /// its Release (merge-release.yml); "" when it names none.</summary>
    public static string PayloadPart(JsonElement payload)
    {
        var p = payload;
        if (p.ValueKind == JsonValueKind.String)
        {
            using var d = JsonDocument.Parse(p.GetString() ?? "");
            p = d.RootElement.Clone();
        }
        return p.ValueKind == JsonValueKind.Object && p.TryGetProperty("part", out var r) && r.ValueKind == JsonValueKind.String ? r.GetString()! : "";
    }

    async Task Apply(string env, Deployment d, CancellationToken ct)
    {
        var lines = new List<string>();
        void Logf(string s) { lines.Add($"{DateTime.Now:h:mm:ss tt}  {s}"); log($"{env} deployment {d.Id}: {s}"); }
        var quoted = new List<string>();
        var quote = Quoter(d.Id.ToString(), quoted, Logf);
        var answered = false;
        Files.WriteWhole(StatePath(env), JsonSerializer.SerializeToUtf8Bytes(new Working(d.Id.ToString(), env, Records.UtcNow())));
        try
        {
            await gh.SetStatus(d.Id, "in_progress", "the deploy agent on the box is applying this", "", ct);
            // Before the gate is asked for the build (ContentAsks).
            if (cfg.Environments[env].Kind == ContentBuild.Kind) Asks.Gave(d.Id, inactive: false);
            Logf($"deploy agent {version} on {Host}, deployment {d.Id} of {Short(d.Sha)} by {d.Creator?.Name}");
            Outcome outc;
            var tag = "";
            var after = new Dictionary<string, byte[]>(StringComparer.Ordinal);
            var steps = new List<StepResult>();
            var content = cfg.Environments[env].Kind == ContentBuild.Kind;
            if (d.Task != "" && d.Task != "deploy") outc = new Outcome("failure", $"not applied: the Deployment's task is {d.Task}, and the agent applies deploy only");
            else if (content)
            {
                try { outc = await Content!.Apply(d, Redacted(Logf), ct); }
                catch (Exception e) when (e is InvalidDataException or JsonException) { outc = new Outcome("failure", "not built: " + e.Message); }
            }
            else
            {
                try
                {
                    tag = PayloadRelease(d.Payload);
                    var part = PayloadPart(d.Payload);
                    var approved = servers.TryGetValue(env, out var srv) && srv.Env.Approved;
                    var refused = approved ? await NotApproved(d, tag, Logf, ct) : "";
                    if (Apps.TryGetValue(env, out var app) && part != "" && part != AppKinds.Part(app.Env.Kind))
                        outc = new Outcome("failure", $"not applied: the Deployment asks for the {part} part, and {env} takes {AppKinds.Part(app.Env.Kind)}");
                    else if (refused != "") outc = new Outcome("failure", "not applied: " + refused);
                    else
                    {
                        outc = await ApplyRelease(env, tag, d.Sha, $"deployment-{d.Id}", Logf, quote, ct, botPass: !approved, after: Gate != null && servers.ContainsKey(env) ? after : null);
                        // The steps after a deploy (#5186) once the Release is
                        // wholly in, load order and all, before it is said.
                        if (outc.State == "success" && after.Count > 0)
                        {
                            steps.AddRange(await new StepRunner(Path.Combine(cfg.Home, "state"), Gate!, StepWait).Run(env, after, $"deployment-{d.Id}", d.Sha, Redacted(Logf), ct));
                            var (lead, tail) = StepRunner.Summary(steps);
                            outc = outc with { Summary = lead + outc.Summary + tail };
                        }
                    }
                }
                catch (Exception e) when (e is InvalidDataException or JsonException) { outc = new Outcome("failure", "not applied: " + e.Message); }
            }
            Logf(outc.State.ToUpperInvariant() + ": " + outc.Summary);
            KeepQuotes(env, d.Id.ToString(), quoted, Logf);
            var url = PublishLog(env, d.Id.ToString(), lines);
            var summary = outc.Summary;
            if (content)
            {
                var why = Records.KeepLog(Path.Combine(cfg.Home, "logs"), d.Id.ToString(), lines, ContentBuild.KeepLogs);
                if (why != "") Logf("THE BUILD'S LOG WAS NOT KEPT: " + why);
                else if (outc.State != "success") summary = ContentBuild.PointToLog(summary, d.Id);
            }
            // What became of each step after the deploy, for after-deploy.yml,
            // which files the in-game checks and says a failed step on its issue.
            if (steps.Count > 0 && servers.TryGetValue(env, out var stepsSrv)) Records.PublishSteps(stepsSrv, d.Id.ToString(), d.Sha, steps);
            await gh.SetStatus(d.Id, outc.State, summary, url, CancellationToken.None);
            answered = true;
            if (outc.State == "success" && !content) await LeaveNews(env, tag, d, CancellationToken.None);
            // The parity check reads the box as it is now, so it runs once the
            // Deployment is in and said; what it finds never changes how the
            // Deployment went, and its lines join the same log.
            if (outc.State == "success" && env == DevEnv && Gate != null)
            {
                await Parity(tag, Logf, ct);
                PublishLog(env, d.Id.ToString(), lines);
            }
        }
        // Stopped before it was answered, the note stays, and the next start
        // answers it (Start). Until #10700 it went, and GitHub said in
        // progress for good.
        finally { if (answered || !ct.IsCancellationRequested) File.Delete(StatePath(env)); }
    }

    // ---- after a dev Deployment ------------------------------------------------

    /// <summary>A verb's lines go into the deploy log, which the dev server's
    /// resources port serves to anybody, so addresses are taken out first.</summary>
    static Action<string> Redacted(Action<string> logf) => l => logf(Server.Redact([l]).First());

    /// <summary>The one issue the parity check keeps.</summary>
    public const string ParityTitle = "The box is not as records/prod-parity.json says";

    /// <summary>The parity check (Check-ProdParity through the gate) once dev
    /// has the Deployment, and the one issue labelled parity that lists every
    /// row it says to review: opened when there is none, put right when the
    /// rows changed, and closed when no row is left. Until then each row had
    /// an issue of its own, eighteen by 20 Dec 2026, which nothing closed when
    /// the box was put right and which came back when a person closed one.
    /// What it finds is said in the log; it never changes how the Deployment
    /// went.</summary>
    async Task Parity(string tag, Action<string> logf, CancellationToken ct)
    {
        logf("parity: Check-ProdParity through the gate");
        var run = await Gate!.Run("Check-ProdParity", TimeSpan.FromMinutes(20), Redacted(logf), ct);
        if (run.Code != 0) { logf($"parity: Check-ProdParity ended with {run.Code}, so nothing was filed"); return; }
        var rows = run.Lines.Select(l => ReviewRow.Match(l)).Where(m => m.Success)
            .Select(m => Server.Redact([m.Groups[1].Value, m.Groups[2].Value, m.Groups[3].Value, m.Groups[4].Value]).ToArray())
            .Select(r => $"- {r[0]} {r[1]}: expected {r[2]}, found {r[3]}").ToList();
        if (rows.Count == 0) logf("parity: every row is as records/prod-parity.json says");
        else logf($"parity: {rows.Count} row(s) to review");
        if (IssuesGh == null) { logf("parity: no token here that may open issues, so its issue was not touched"); return; }
        try
        {
            var open = (await IssuesGh.OpenIssues("parity", ct)).FirstOrDefault(i => i.Title == ParityTitle);
            if (rows.Count == 0)
            {
                if (open == null) return;
                // Its Done when is a step on the box, so it closes on that
                // step's output (scripts/ops/Box-Step.js).
                await IssuesGh.Comment(open.Number, $"Box step output: Check-ProdParity, after {tag} reached dev, lists no row to review.", ct);
                await IssuesGh.CloseIssue(open.Number, ct);
                logf($"parity: closed #{open.Number}, no row is left");
                return;
            }
            var body = "Check-ProdParity, run by the deploy agent after each dev release, finds these on the box not as records/prod-parity.json says. The agent keeps this list as its last run found it.\n\n" +
                       string.Join("\n", rows) + "\n\n" +
                       "For each one, either the record is out of date (fix records/prod-parity.json) or the box needs the script that owns it run, never a hand edit.\n\n" +
                       "Done when: Check-ProdParity lists no row to review. The agent closes this then.";
            if (open == null)
            {
                await IssuesGh.EnsureLabel("parity", "c5def5", "Check-ProdParity found the box not as records/prod-parity.json says", ct);
                await IssuesGh.OpenIssue(ParityTitle, body, "parity", ct);
                logf("parity: opened its issue");
            }
            else if ((open.Body ?? "").Replace("\r\n", "\n") == body) logf($"parity: #{open.Number} lists the same rows already");
            else
            {
                await IssuesGh.EditIssue(open.Number, body, ct);
                logf($"parity: #{open.Number} lists these rows now");
            }
        }
        catch (Exception e) when (e is GitHubException or HttpRequestException or TaskCanceledException or InvalidOperationException or InvalidDataException or JsonException)
        {
            logf("parity: ITS ISSUE WAS NOT PUT RIGHT: " + e.Message);
        }
    }

    /// <summary>The news of the Release a Deployment put in, for the bot
    /// (News). Its notes are read again here: a Release's body is not part
    /// of what is signed, and is what GitHub shows as its notes now. A
    /// failure is said in the agent's log and changes nothing deployed.</summary>
    async Task LeaveNews(string env, string tag, Deployment d, CancellationToken ct)
    {
        var store = servers.TryGetValue(env, out var srv) ? srv.Env.Store : Apps.TryGetValue(env, out var app) ? app.Env.Store : "";
        void Logf(string s) => log($"{env} deployment {d.Id}: {s}");
        try { News.Write(store, env, await gh.ReleaseByTag(tag, ct), d.Sha, Logf); }
        catch (Exception e) when (e is GitHubException or HttpRequestException or TaskCanceledException or JsonException)
        {
            Logf($"THE NEWS OF {tag} WAS NOT LEFT FOR THE BOT: the Release could not be read again ({e.Message})");
        }
    }

    static string Short(string s) => s.Length > 12 ? s[..12] : s;

    /// <summary>The workflow whose approved run is the only maker of a Main
    /// Deployment the agent applies (#5181).</summary>
    public const string PromoteWorkflow = ".github/workflows/promote-main.yml";
    string RunsUsedPath => Path.Combine(cfg.Home, "state", "main-runs.txt");

    /// <summary>Why a Main Deployment is not Patrick's approved promotion of a
    /// Release dev ran, or "" when it is. GitHub holds the run that makes it
    /// on the Main environment's required reviewer; nothing holds a
    /// Deployment made some other way, so each is held here to that run:
    ///  - made by GitHub Actions, naming the run in its payload;
    ///  - the run is promote-main.yml on main, started by hand, for this same
    ///    Release: its title names the build he was asked about;
    ///  - the run's wait on Main was approved, and nobody rejected it;
    ///  - no other Deployment came from the same run (main-runs.txt);
    ///  - dev applied this same Release, by a Deployment to Dev that ended in
    ///    success, so main takes the signed files dev ran; or it is a hotfix,
    ///    which dev never runs, and a Deployment of it to Hotfix did: the bot
    ///    pass passed with it on a copy of the live server (PassHotfix).</summary>
    public async Task<string> NotApproved(Deployment d, string tag, Action<string> logf, CancellationToken ct)
    {
        if (d.Creator?.Name != "github-actions[bot]") return $"a Main Deployment is made by promote-main.yml, and this one was made by {d.Creator?.Name ?? "nobody named"}";
        long run;
        try { run = PayloadRun(d.Payload); }
        catch (Exception e) when (e is InvalidDataException or JsonException) { return e.Message; }
        WorkflowRun r;
        List<RunApproval> approvals;
        try
        {
            r = await gh.Run(run, ct);
            approvals = await gh.RunApprovals(run, ct);
        }
        catch (GitHubException e) when (e.Status is 403 or 404)
        {
            // The status keeps 140 characters, so what to do comes first.
            logf($"run {run}: HTTP {e.Status} {e.Message}");
            return $"who approved run {run} could not be read (HTTP {e.Status}); the agent's token needs Actions: read from the box admin App";
        }
        if (r.Path != PromoteWorkflow || r.HeadBranch != "main" || r.Event != "workflow_dispatch")
            return $"run {run} is {r.Path} on {r.HeadBranch} ({r.Event}), not {PromoteWorkflow} started by hand on main";
        if (r.Title != $"Promote {tag} to main") return $"run {run} is \"{r.Title}\", not a promotion of {tag}";
        static bool OnMain(RunApproval a) => a.Environments.Any(x => x.Name == "Main");
        var no = approvals.FirstOrDefault(a => a.State == "rejected" && OnMain(a));
        if (no != null) return $"{no.User?.Name} rejected run {run}";
        var yes = approvals.FirstOrDefault(a => a.State == "approved" && OnMain(a));
        if (yes == null) return $"nobody approved run {run} on Main";
        var used = File.Exists(RunsUsedPath) ? File.ReadAllLines(RunsUsedPath) : [];
        if (used.Contains(run.ToString())) return $"run {run} already made a Main Deployment that was applied or refused";
        var devEnv = cfg.Environments.TryGetValue("dev", out var de) ? de.GitHubEnvironment : "Dev";
        async Task<bool> Ran(string environment)
        {
            foreach (var dd in await gh.Deployments(environment, 100, ct))
            {
                string t;
                try { t = PayloadRelease(dd.Payload); } catch (Exception e) when (e is InvalidDataException or JsonException) { continue; }
                if (t != tag) continue;
                var st = await gh.Statuses(dd.Id, ct);
                if (st.Any(x => x.State == "success")) return true;
            }
            return false;
        }
        var onDev = await Ran(devEnv);
        if (!onDev && !await Ran(HotfixEnvironment)) return $"dev has not run {tag}: no Deployment of it to {devEnv} ended in success, nor one to {HotfixEnvironment}";
        Directory.CreateDirectory(Path.GetDirectoryName(RunsUsedPath)!);
        File.AppendAllText(RunsUsedPath, run + "\r\n");
        logf($"approved by {yes.User?.Name} in run {run} of promote-main.yml; {(onDev ? $"dev ran {tag}" : $"{tag}, a hotfix, passed on a copy of the live server")}");
        return "";
    }

    /// <summary>Whether a Deployment names a Release and the run that made it,
    /// as promote-main.yml's approved job writes it. GitHub's own for a job
    /// that waits on an environment names neither.</summary>
    public static bool ByPromotion(JsonElement payload)
    {
        try { return PayloadRelease(payload) != "" && PayloadRun(payload) > 0; }
        catch (Exception e) when (e is InvalidDataException or JsonException) { return false; }
    }

    /// <summary>The promote-main.yml run a Main Deployment names in its payload.</summary>
    public static long PayloadRun(JsonElement payload)
    {
        var p = payload;
        if (p.ValueKind == JsonValueKind.String)
        {
            using var d = JsonDocument.Parse(p.GetString() ?? "");
            p = d.RootElement.Clone();
        }
        if (p.ValueKind == JsonValueKind.Object && p.TryGetProperty("run", out var r))
        {
            if (r.ValueKind == JsonValueKind.Number && r.TryGetInt64(out var n) && n > 0) return n;
            if (r.ValueKind == JsonValueKind.String && long.TryParse(r.GetString(), out var m) && m > 0) return m;
        }
        throw new InvalidDataException("the Deployment's payload names no promote-main.yml run");
    }

    /// <summary>The server build's zip, as ServerArtifact.ps1 names it: server-&lt;commit&gt;-&lt;sum&gt;.zip.</summary>
    static bool IsServerZip(string name) => name.StartsWith("server-", StringComparison.Ordinal) && name.EndsWith(".zip", StringComparison.Ordinal);

    // ---- self-update ------------------------------------------------------------

    public static int[]? ParseVersion(string v)
    {
        var parts = v.Split('.');
        if (parts.Length != 3) return null;
        var o = new int[3];
        for (int i = 0; i < 3; i++) if (!int.TryParse(parts[i], out o[i]) || o[i] < 0) return null;
        return o;
    }

    static bool Newer(int[] a, int[] b)
    {
        for (int i = 0; i < 3; i++) if (a[i] != b[i]) return a[i] > b[i];
        return false;
    }

    /// <summary>Puts a newer signed agent in place of this one and throws
    /// RestartException; returns when this is the newest. A local build
    /// (0.0.0) never updates itself. The new program is held to its Release's
    /// signed manifest and to its own signature first; the running one is
    /// renamed aside (Windows lets a running program be renamed) and removed at
    /// the next start.</summary>
    public async Task SelfUpdate(CancellationToken ct)
    {
        var own = ParseVersion(version);
        if (own == null || own.All(x => x == 0) || exe == "") return;
        string? newest = null;
        var bestV = own;
        foreach (var t in await gh.TagNames("agent-v", ct))
        {
            var m = AgentTag.Match(t);
            if (!m.Success) continue;
            var v = ParseVersion($"{m.Groups[1]}.{m.Groups[2]}.{m.Groups[3]}")!;
            if (Newer(v, bestV)) { newest = t; bestV = v; }
        }
        if (newest == null) return;
        // The tag lookup answers with published Releases only. A newer tag with
        // none (its Release taken down, or a tag somebody pushed by hand) is
        // said and left; this agent stays as it is.
        Release best;
        try { best = await gh.ReleaseByTag(newest, ct); }
        catch (GitHubException e) when (e.Status == 404)
        {
            log($"agent tag {newest} has no published Release; staying on {version}");
            return;
        }
        log($"agent {best.TagName} is out (this is {version}); fetching it");
        var dir = Path.Combine(cfg.Home, "work", "update");
        try
        {
            var f = await ReleaseFetch.Fetch(gh, verify, best, dir, ["agent"], log, ct);
            var want = best.TagName["agent-v".Length..];
            if (f.Manifest.Version != want) throw new InvalidDataException($"release {best.TagName}: its manifest says version \"{f.Manifest.Version}\"");
            if (!f.Files.TryGetValue("thornswood-agent.exe", out var newExe)) throw new InvalidDataException($"release {best.TagName} carries no thornswood-agent.exe");
            try { verify.File(newExe); }
            catch (SignatureException e) { throw new InvalidDataException($"release {best.TagName}: the program's own signature does not hold: {e.Message}"); }
            var old = exe + ".old";
            if (File.Exists(old)) File.Delete(old);
            File.Move(exe, old);
            try { File.Move(newExe, exe); }
            catch (IOException e)
            {
                File.Move(old, exe);
                throw new IOException("the new agent could not go in, and the old one is back: " + e.Message);
            }
            log($"agent {want} is in place of {version}");
        }
        finally
        {
            try { if (Directory.Exists(dir)) Directory.Delete(dir, true); } catch (IOException) { }
        }
        throw new RestartException();
    }

    /// <summary>Whether the agent can do its job: a token from the App with
    /// what it asks for, each environment's Deployments readable, each server
    /// answering. Changes nothing.</summary>
    public async Task<bool> Check(CancellationToken ct)
    {
        var ok = true;
        try { await gh.Tokens.TokenAsync(ct); log($"the box admin App gives a token with Deployments write and Contents read on {cfg.Repo}"); }
        catch (Exception e) when (e is InvalidOperationException or GitHubException or HttpRequestException) { log("NOT YET: " + e.Message); ok = false; }
        foreach (var (env, e) in cfg.Environments)
        {
            if (ok)
            {
                var deps = await gh.Deployments(e.GitHubEnvironment, 1, ct);
                if (deps.Count == 0) log($"{env}: no Deployment to \"{e.GitHubEnvironment}\" yet");
                else
                {
                    var sts = await gh.Statuses(deps[0].Id, ct);
                    log($"{env}: newest Deployment {deps[0].Id} ({Short(deps[0].Sha)}), " + (sts.Count > 0 ? $"{sts[0].State}: {sts[0].Description}" : "no status yet"));
                }
            }
            if (Apps.TryGetValue(env, out var app))
            {
                var down = await app.Unhealthy(ct);
                if (down != "") { log($"{env}: {down}"); ok = false; }
                else log($"{env}: " + (e.Kind == AppKinds.Discord ? $"the service {e.Service} is running" : $"{e.Health} answers"));
                continue;
            }
            if (e.Kind == ContentBuild.Kind)
            {
                log($"{env}: builds are kept in {e.Root}" + (Directory.Exists(e.Root) ? "" : ", which Build-Content makes with its first build"));
                continue;
            }
            var sick = await servers[env].Unhealthy(ct);
            if (sick != "") { log($"{env}: {sick}"); ok = false; }
            else log($"{env}: {e.Health} answers 200");
            if (Voices.TryGetValue(env, out var voice))
            {
                var hush = await voice.Unhealthy(ct);
                if (hush != "") { log($"{env} voice: {hush}"); ok = false; }
                else log($"{env} voice: {voice.Env.Health} answers with the build in {voice.Env.Root}");
            }
        }
        return ok;
    }
}
