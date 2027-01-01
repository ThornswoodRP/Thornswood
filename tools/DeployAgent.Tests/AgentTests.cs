using System.Diagnostics;
using System.IO.Compression;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Thornswood.DeployAgent;
using Xunit;

namespace Thornswood.DeployAgent.Tests;

// ---- a stand-in GitHub, and the health address of a stand-in server ---------

sealed class FakeGitHub : HttpMessageHandler
{
    public const string Api = "https://gh.test";
    readonly object gate = new();
    long nextId = 1000;
    public readonly List<JsonObject> Deps = new();
    public readonly Dictionary<long, List<JsonObject>> StatusesById = new();
    public readonly Dictionary<string, JsonObject> Releases = new();
    public readonly Dictionary<long, byte[]> Files = new();
    public readonly Dictionary<long, string> Names = new();
    public readonly List<string> Downloaded = new();
    /// <summary>Tags with no published Release.</summary>
    public readonly List<string> BareTags = new();
    /// <summary>The merge groups the merge queue holds, by their commits;
    /// for the pass's own read and for any read when QueueRefs is not set.</summary>
    public List<string>? QueueHeads { get; set; }
    public int QueueReads;
    /// <summary>Asked first at every read of the queue; null leaves the
    /// answer to the rest.</summary>
    public Func<HttpResponseMessage?>? AtQueueRead { get; set; }
    bool atPassStart;
    /// <summary>Workflow runs and their approvals (#5181), by run id.</summary>
    public readonly Dictionary<long, JsonObject> Runs = new();
    public readonly Dictionary<long, JsonArray> Approvals = new();
    /// <summary>The answer to a run or approvals read, when not 200 (an App without Actions: read).</summary>
    public HttpStatusCode? RunsAnswer { get; set; }
    public Func<HttpRequestMessage, HttpResponseMessage>? Other { get; set; }
    /// <summary>Each Deployment the agent asked GitHub to make (#8475), as
    /// asked, and what making one answers when not 201.</summary>
    public readonly List<JsonObject> Made = new();
    public HttpStatusCode MakeAnswer { get; set; } = HttpStatusCode.Created;
    /// <summary>The commit a ref given to a made Deployment names.</summary>
    public const string TagCommit = "fedcba9876543210fedcba9876543210fedcba98";
    /// <summary>Awaited before a list of an environment's Deployments is
    /// answered, with that environment: a test holds one environment's pass
    /// here to stand for an apply that takes a long time.</summary>
    public Func<string, Task>? BeforeDeployments { get; set; }
    /// <summary>The repository's files at a commit, by "path@commit" (#6209).</summary>
    public readonly Dictionary<string, byte[]> Contents = new();
    /// <summary>The collection record of any commit Contents does not name,
    /// null for none: every deploy reads whose scripts the server runs from
    /// it (#9908).</summary>
    public byte[]? AnyRecord = AgentTests.DefaultRecord;
    /// <summary>What a compare of two commits names; null answers 404.</summary>
    public List<string>? Changed { get; set; } = new();
    public readonly List<string> Compared = new();
    /// <summary>The commit a compare says the two stand on.</summary>
    public string? MergeBase { get; set; }
    /// <summary>The repository's issues, as opened.</summary>
    public readonly List<JsonObject> Issues = new();
    public readonly List<string> Labels = new();
    public readonly List<string> IssueComments = new();
    /// <summary>What opening an issue answers, for a token that may not.</summary>
    public HttpStatusCode IssueAnswer { get; set; } = HttpStatusCode.Created;
    /// <summary>Draft Releases (#5191, the content builds), oldest first, and
    /// each one's uploaded files by name.</summary>
    public readonly List<JsonObject> DraftList = new();
    public readonly Dictionary<long, Dictionary<string, byte[]>> Uploaded = new();
    public int DraftsMade { get; set; }
    public int DraftListsRead { get; private set; }
    public Func<HttpResponseMessage>? QueueRefs { get; set; }
    public readonly List<string> DraftTargets = new();
    public HttpStatusCode DraftAnswer { get; set; } = HttpStatusCode.Created;
    /// <summary>What an upload answers, for one that fails part way.</summary>
    public HttpStatusCode UploadAnswer { get; set; } = HttpStatusCode.Created;

    public JsonObject AddDraft(string tag, DateTimeOffset made, params string[] assets)
    {
        lock (gate)
        {
            var id = nextId++;
            var d = new JsonObject
            {
                ["id"] = id, ["tag_name"] = tag, ["draft"] = true, ["created_at"] = made.ToString("o"),
                ["upload_url"] = $"{Api}/uploads/O/R/releases/{id}/assets{{?name,label}}",
                ["assets"] = new JsonArray(assets.Select(a => (JsonNode)new JsonObject { ["id"] = nextId++, ["name"] = a, ["size"] = 1, ["url"] = "" }).ToArray()),
            };
            DraftList.Add(d);
            Uploaded[id] = new();
            return d;
        }
    }

    public void AddRelease(string tag, Dictionary<string, byte[]> files)
    {
        lock (gate)
        {
            var assets = new JsonArray();
            foreach (var (name, b) in files)
            {
                var id = nextId++;
                Files[id] = b;
                Names[id] = name;
                assets.Add(new JsonObject { ["id"] = id, ["name"] = name, ["size"] = b.Length, ["url"] = $"{Api}/repos/O/R/releases/assets/{id}" });
            }
            Releases[tag] = new JsonObject { ["id"] = nextId++, ["tag_name"] = tag, ["draft"] = false, ["assets"] = assets };
        }
    }

    /// <summary>The Release as merge-release.yml has it before it is tried
    /// (#10109): a draft, with no tag, shown only to a token that may write
    /// Contents. Returns its id; Publish puts it out as it is.</summary>
    public long Unpublish(string tag)
    {
        lock (gate)
        {
            var r = Releases[tag];
            Releases.Remove(tag);
            r["draft"] = true;
            DraftList.Add(r);
            return (long)r["id"]!;
        }
    }

    public void Publish(string tag)
    {
        lock (gate)
        {
            var r = DraftList.Single(d => (string)d["tag_name"]! == tag);
            DraftList.Remove(r);
            r["draft"] = false;
            Releases[tag] = r;
        }
    }

    /// <summary>The token a draft is shown to.</summary>
    public const string Writer = "writes-contents";

    /// <summary>Changes one asset's bytes after the Release was made, the way
    /// somebody would tamper with it.</summary>
    public void Replace(string tag, string name, byte[] b)
    {
        lock (gate)
        {
            foreach (var a in Releases[tag]["assets"]!.AsArray())
            {
                if ((string)a!["name"]! != name) continue;
                Files[(long)a["id"]!] = b;
                a["size"] = b.Length;
            }
        }
    }

    public long AddDeployment(string env, string sha, string payloadJson) => AddDeployment(env, sha, payloadJson, "github-actions[bot]");

    public long AddDeployment(string env, string sha, string payloadJson, string creator)
    {
        lock (gate)
        {
            var id = nextId++;
            Deps.Insert(0, new JsonObject
            {
                ["id"] = id, ["sha"] = sha, ["task"] = "deploy", ["environment"] = env,
                ["payload"] = JsonNode.Parse(payloadJson), ["creator"] = new JsonObject { ["login"] = creator },
            });
            return id;
        }
    }

    public List<string> States(long id)
    {
        lock (gate)
        {
            if (!StatusesById.TryGetValue(id, out var l)) return new();
            return l.AsEnumerable().Reverse().Select(s => (string)s["state"]!).ToList();
        }
    }

    public JsonObject? Last(long id)
    {
        lock (gate) return StatusesById.TryGetValue(id, out var l) && l.Count > 0 ? l[0] : null;
    }

    static HttpResponseMessage Json(HttpStatusCode code, string body) =>
        new(code) { Content = new StringContent(body, Encoding.UTF8, "application/json") };

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
    {
        // A request that was called off gets no answer, before it is sent or
        // while it is answered, as on a real connection (#10700).
        ct.ThrowIfCancellationRequested();
        if (r.RequestUri!.Host != "gh.test")
        {
            var answer = Other?.Invoke(r) ?? new HttpResponseMessage(HttpStatusCode.NotFound);
            ct.ThrowIfCancellationRequested();
            return answer;
        }
        var raw = r.Content == null ? [] : await r.Content.ReadAsByteArrayAsync(ct);
        var body = Encoding.UTF8.GetString(raw);
        var p = r.RequestUri.AbsolutePath;
        var q = System.Web.HttpUtility.ParseQueryString(r.RequestUri.Query);
        IEnumerable<JsonObject> Page(IEnumerable<JsonObject> rows)
        {
            var size = int.Parse(q["per_page"] ?? "30");
            var page = int.Parse(q["page"] ?? "1");
            return rows.Skip((page - 1) * size).Take(size);
        }
        if (r.Method == HttpMethod.Get && p == "/repos/O/R/deployments" && BeforeDeployments is { } before) await before(q["environment"] ?? "");
        lock (gate)
        {
            const string ar = "/repos/O/R/actions/runs/";
            if (r.Method == HttpMethod.Get && p.StartsWith(ar))
            {
                if (RunsAnswer is { } code) return Json(code, "{\"message\":\"Resource not accessible by integration\"}");
                var rest = p[ar.Length..];
                var approvals = rest.EndsWith("/approvals");
                var rid = long.Parse(approvals ? rest[..^"/approvals".Length] : rest);
                if (approvals) return Json(HttpStatusCode.OK, (Approvals.TryGetValue(rid, out var ap) ? ap : new JsonArray()).ToJsonString());
                return Runs.TryGetValue(rid, out var run) ? Json(HttpStatusCode.OK, run.ToJsonString()) : Json(HttpStatusCode.NotFound, "{\"message\":\"Not Found\"}");
            }
            const string dp = "/repos/O/R/deployments/";
            if (r.Method == HttpMethod.Post && p == "/repos/O/R/deployments")
            {
                if (MakeAnswer != HttpStatusCode.Created) return Json(MakeAnswer, "{\"message\":\"Resource not accessible by integration\"}");
                var asked = JsonNode.Parse(body)!.AsObject();
                Made.Add(asked);
                var mid = nextId++;
                var made = new JsonObject
                {
                    ["id"] = mid, ["sha"] = TagCommit, ["task"] = asked["task"]!.DeepClone(), ["environment"] = asked["environment"]!.DeepClone(),
                    ["payload"] = asked["payload"]!.DeepClone(), ["creator"] = new JsonObject { ["login"] = "box-admin[bot]" },
                };
                Deps.Insert(0, made);
                return Json(HttpStatusCode.Created, made.ToJsonString());
            }
            if (r.Method == HttpMethod.Get && p == "/repos/O/R/deployments")
            {
                atPassStart = true;
                var env = q["environment"];
                return Json(HttpStatusCode.OK, new JsonArray(Page(Deps.Where(d => (string)d["environment"]! == env)).Select(d => d.DeepClone()).ToArray()).ToJsonString());
            }
            if (p.StartsWith(dp) && p.EndsWith("/statuses"))
            {
                var id = long.Parse(p[dp.Length..^"/statuses".Length]);
                if (!StatusesById.TryGetValue(id, out var l)) StatusesById[id] = l = new();
                if (r.Method == HttpMethod.Post)
                {
                    l.Insert(0, JsonNode.Parse(body)!.AsObject());
                    return Json(HttpStatusCode.Created, "{}");
                }
                return Json(HttpStatusCode.OK, new JsonArray(Page(l).Select(s => (JsonNode)new JsonObject { ["state"] = s["state"]!.DeepClone(), ["description"] = s["description"]!.DeepClone() }).ToArray()).ToJsonString());
            }
            if (p.StartsWith("/repos/O/R/releases/tags/"))
            {
                return Releases.TryGetValue(Uri.UnescapeDataString(p["/repos/O/R/releases/tags/".Length..]), out var rel)
                    ? Json(HttpStatusCode.OK, rel.ToJsonString())
                    : Json(HttpStatusCode.NotFound, "{\"message\":\"Not Found\"}");
            }
            // No list of Releases is served: GitHub's is one page in its own
            // order, so the agent finds the newest of a kind from the tags.
            if (r.Method == HttpMethod.Get && p == "/repos/O/R/git/matching-refs/heads/gh-readonly-queue/main/")
            {
                // The pass's own read comes after the Deployments list and before
                // any draft list: QueueHeads answers it, or else every queued merge
                // a Deployment names is held. A content build's read after its
                // build is QueueRefs', or QueueHeads' when that is not set.
                Interlocked.Increment(ref QueueReads);
                if (AtQueueRead?.Invoke() is { } first) return first;
                if (!atPassStart && QueueRefs != null) return QueueRefs();
                var heads = QueueHeads ?? (atPassStart ? Deps.Select(d => d["payload"] is JsonObject o && o["queued"] is JsonValue v && v.TryGetValue<string>(out var c) ? c : "")
                    .Where(c => c != "").Distinct().ToList() : null);
                if (heads != null)
                    return Json(HttpStatusCode.OK, new JsonArray(heads.Select((c, i) => (JsonNode)new JsonObject
                    {
                        ["ref"] = $"refs/heads/gh-readonly-queue/main/pr-{i + 1}-{c}",
                        ["object"] = new JsonObject { ["sha"] = c, ["type"] = "commit" },
                    }).ToArray()).ToJsonString());
            }
            const string mr = "/repos/O/R/git/matching-refs/tags/";
            if (p.StartsWith(mr))
            {
                var prefix = Uri.UnescapeDataString(p[mr.Length..]);
                return Json(HttpStatusCode.OK, new JsonArray(Releases.Keys.Concat(BareTags).Where(t => t.StartsWith(prefix, StringComparison.Ordinal))
                    .Select(t => (JsonNode)new JsonObject { ["ref"] = "refs/tags/" + t }).ToArray()).ToJsonString());
            }
            if (p.StartsWith("/repos/O/R/releases/assets/"))
            {
                if (r.Headers.Accept.ToString() != "application/octet-stream") return new HttpResponseMessage(HttpStatusCode.UnsupportedMediaType);
                var aid = long.Parse(p["/repos/O/R/releases/assets/".Length..]);
                if (r.Headers.Authorization?.Parameter != Writer && DraftList.Any(d => d["assets"]!.AsArray().Any(x => (long)x!["id"]! == aid)))
                    return Json(HttpStatusCode.NotFound, "{\"message\":\"Not Found\"}");
                Downloaded.Add(Names[aid]);
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(Files[aid]) };
            }
            const string cn = "/repos/O/R/contents/";
            if (r.Method == HttpMethod.Get && p.StartsWith(cn))
            {
                if (r.Headers.Accept.ToString() != "application/vnd.github.raw") return new HttpResponseMessage(HttpStatusCode.UnsupportedMediaType);
                var cpath = Uri.UnescapeDataString(p[cn.Length..]);
                return Contents.TryGetValue(cpath + "@" + q["ref"], out var cb) || (cpath == ServerOrder.Record && (cb = AnyRecord) != null)
                    ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(cb) }
                    : Json(HttpStatusCode.NotFound, "{\"message\":\"Not Found\"}");
            }
            const string cp = "/repos/O/R/compare/";
            if (p.StartsWith(cp))
            {
                Compared.Add(Uri.UnescapeDataString(p[cp.Length..]));
                return Changed == null ? Json(HttpStatusCode.NotFound, "{\"message\":\"No common ancestor\"}")
                    : Json(HttpStatusCode.OK, new JsonObject { ["files"] = new JsonArray(Changed.Select(f => (JsonNode)new JsonObject { ["filename"] = f }).ToArray()), ["merge_base_commit"] = MergeBase == null ? null : new JsonObject { ["sha"] = MergeBase } }.ToJsonString());
            }
            if (p == "/repos/O/R/labels" && r.Method == HttpMethod.Post)
            {
                var name = (string)JsonNode.Parse(body)!["name"]!;
                if (Labels.Contains(name)) return Json(HttpStatusCode.UnprocessableEntity, "{\"message\":\"Validation Failed\"}");
                Labels.Add(name);
                return Json(HttpStatusCode.Created, "{}");
            }
            if (p == "/repos/O/R/issues" && r.Method == HttpMethod.Get)
            {
                var label = q["labels"];
                return Json(HttpStatusCode.OK, new JsonArray(Issues.Where(i => (string)i["state"]! == q["state"] && i["labels"]!.AsArray().Any(l => (string)l! == label))
                    .Select(i => i.DeepClone()).ToArray()).ToJsonString());
            }
            if (p == "/repos/O/R/issues" && r.Method == HttpMethod.Post)
            {
                if (IssueAnswer != HttpStatusCode.Created) return Json(IssueAnswer, "{\"message\":\"Resource not accessible by integration\"}");
                var i = JsonNode.Parse(body)!.AsObject();
                i["state"] = "open";
                i["number"] = 900 + Issues.Count;
                Issues.Add(i);
                return Json(HttpStatusCode.Created, "{}");
            }
            if (p.StartsWith("/repos/O/R/issues/") && (r.Method == HttpMethod.Patch || r.Method == HttpMethod.Post))
            {
                var at = p["/repos/O/R/issues/".Length..].Split('/');
                var i = Issues.Single(x => (int)x["number"]! == int.Parse(at[0]));
                if (at.Length == 2 && at[1] == "comments") IssueComments.Add($"{at[0]} {(string)i["state"]!}: {(string)JsonNode.Parse(body)!["body"]!}");
                else foreach (var kv in JsonNode.Parse(body)!.AsObject()) i[kv.Key] = kv.Value!.DeepClone();
                return Json(HttpStatusCode.OK, "{}");
            }
            if (p == "/repos/O/R/releases" && r.Method == HttpMethod.Get)
            {
                atPassStart = false;
                DraftListsRead++;
                // Drafts first, the way GitHub lists them; one page here.
                var page = int.Parse(q["page"] ?? "1");
                var all = DraftList.AsEnumerable().Reverse().Concat(Releases.Values).Select(x => x.DeepClone()).ToArray();
                return Json(HttpStatusCode.OK, (page == 1 ? new JsonArray(all) : new JsonArray()).ToJsonString());
            }
            if (p == "/repos/O/R/releases" && r.Method == HttpMethod.Post)
            {
                var b = JsonNode.Parse(body)!;
                if ((bool?)b["draft"] != true) return Json(HttpStatusCode.UnprocessableEntity, "{\"message\":\"the stand-in makes drafts only\"}");
                DraftTargets.Add((string)b["target_commitish"]!);
                if (DraftAnswer != HttpStatusCode.Created) return Json(DraftAnswer, "{\"message\":\"draft refused\"}");
                DraftsMade++;
                return Json(HttpStatusCode.Created, AddDraft((string)b["tag_name"]!, DateTimeOffset.UtcNow).ToJsonString());
            }
            const string rp = "/repos/O/R/releases/";
            if (r.Method == HttpMethod.Get && p.StartsWith(rp) && long.TryParse(p[rp.Length..], out var byId))
            {
                var one = Releases.Values.FirstOrDefault(d => (long)d["id"]! == byId)
                    ?? (r.Headers.Authorization?.Parameter == Writer ? DraftList.FirstOrDefault(d => (long)d["id"]! == byId) : null);
                return one == null ? Json(HttpStatusCode.NotFound, "{\"message\":\"Not Found\"}") : Json(HttpStatusCode.OK, one.ToJsonString());
            }
            if (r.Method == HttpMethod.Delete && p.StartsWith(rp))
            {
                var id = long.Parse(p[rp.Length..]);
                return DraftList.RemoveAll(d => (long)d["id"]! == id) == 1 ? new HttpResponseMessage(HttpStatusCode.NoContent) : Json(HttpStatusCode.NotFound, "{\"message\":\"Not Found\"}");
            }
            const string up = "/uploads/O/R/releases/";
            if (r.Method == HttpMethod.Post && p.StartsWith(up) && p.EndsWith("/assets"))
            {
                if (UploadAnswer != HttpStatusCode.Created) return Json(UploadAnswer, "{\"message\":\"upload refused\"}");
                var id = long.Parse(p[up.Length..^"/assets".Length]);
                var d = DraftList.Single(x => (long)x["id"]! == id);
                var name = q["name"]!;
                Uploaded[id][name] = raw;
                d["assets"]!.AsArray().Add(new JsonObject { ["id"] = nextId++, ["name"] = name, ["size"] = raw.Length, ["url"] = "" });
                return Json(HttpStatusCode.Created, "{}");
            }
            return Json(HttpStatusCode.NotFound, $"{{\"message\":\"no such path in the stand-in: {p}\"}}");
        }
    }
}

// ---- a stand-in gate ----------------------------------------------------------

/// <summary>The deploy gate, answering each verb line with what it was told
/// to, and keeping the lines it was asked for.</summary>
sealed class FakeGate : IGate
{
    public readonly List<string> Asked = new();
    public readonly Dictionary<string, GateRun> Answers = new();
    /// <summary>What a test looks at while the verb runs.</summary>
    public Action? During;
    public Task<GateRun> Run(string line, TimeSpan wait, Action<string> log, CancellationToken ct)
    {
        Asked.Add(line);
        During?.Invoke();
        var a = Answers.TryGetValue(line, out var got) ? got : new GateRun(0, []);
        foreach (var l in a.Lines) log("  gate: " + l);
        return Task.FromResult(a);
    }
}

// ---- a stand-in signer ------------------------------------------------------

/// <summary>"Signs" a catalog by holding the sha256 of the one file it covers,
/// so a manifest changed after signing does not hold.</summary>
sealed class FakeVerifier(bool badFile = false) : IVerifier
{
    public void Catalog(string cat, string dir)
    {
        var want = System.IO.File.ReadAllText(cat);
        var files = Directory.GetFiles(dir);
        if (files.Length != 1) throw new SignatureException($"the catalog covers one file and the folder has {files.Length}");
        if (ReleaseFetch.FileSha256(files[0]) != want) throw new SignatureException("the catalog does not hold the files as they are");
    }

    public void File(string path)
    {
        if (badFile) throw new SignatureException("the signature is NotSigned");
    }
}

// ---- a stand-in game server ------------------------------------------------

/// <summary>A server folder and an engine that, like the real one, loads
/// gamemode.js again when it changes and says how it went in server.log. A
/// change is new bytes or a new write time, as the engine's watcher sees a
/// file put over it (chokidar compares what stat gives). A gamemode that reads
/// tables (#5191), one carrying the line that names them, logs the tree of
/// the gamemode-tables folder it read; one from before #5191 logs no tree,
/// whatever folder sits beside it. A gamemode, or a table, holding BROKEN
/// does not load.</summary>
sealed class FakeServer : IDisposable
{
    public const string EngineSays = "[thornswood] gamemode did not load; the error is above";
    public readonly string Root;
    public volatile bool Healthy = true;
    readonly CancellationTokenSource stop = new();
    readonly Task engine;
    readonly object loads = new();
    readonly string gm;
    (byte[] bytes, DateTime written) last;
    bool running = true;
    /// <summary>Stopping waits for any poll already writing to the log.</summary>
    public bool Running
    {
        get { lock (loads) return running; }
        set { lock (loads) running = value; }
    }

    public FakeServer(int port, bool manualPoll = false)
    {
        Root = Directory.CreateTempSubdirectory("tw-server-").FullName;
        Directory.CreateDirectory(Path.Combine(Root, "dist_back"));
        Directory.CreateDirectory(Path.Combine(Root, "data"));
        File.WriteAllText(Path.Combine(Root, "dist_back", "skymp5-server.js"), $"console.log('{EngineSays}')");
        File.WriteAllText(Path.Combine(Root, "server-settings.json"), $"{{\"port\":{port},\"dataDir\":\"data\"}}");
        gm = Path.Combine(Root, "gamemode.js");
        File.WriteAllText(gm, "// old gamemode\r\n");
        File.WriteAllText(Path.Combine(Root, "thornswood-build.json"), "{\"commit\":\"old\"}");
        File.WriteAllText(Path.Combine(Root, "server.log"), "started\n");
        last = ReadOnce(gm);
        engine = manualPoll ? Task.CompletedTask : Task.Run(Engine);
    }

    /// <summary>Asked at each health request: true answers 503. A test that
    /// needs a server sick only after a load says so here, from what is on
    /// disk, rather than flipping Healthy from a task of its own, which a
    /// 15.6 ms timer tick on Windows let the agent's health check overtake.</summary>
    public Func<bool>? SickWhen { get; set; }

    public HttpResponseMessage Health(HttpRequestMessage r) =>
        new(Healthy && !(SickWhen?.Invoke() ?? false) ? HttpStatusCode.OK : HttpStatusCode.ServiceUnavailable) { Content = new StringContent("{}") };

    /// <summary>What a load says in server.log, as the gamemode says it.</summary>
    string LoadLines(byte[] b)
    {
        var dir = Path.Combine(Root, Tables.Dir);
        var reads = Encoding.UTF8.GetString(b).Contains(Tables.TreeSaid);
        var broken = Encoding.UTF8.GetString(b).Contains("BROKEN") ||
                     (reads && Directory.Exists(dir) && Directory.GetFiles(dir).Any(f => File.ReadAllText(f).Contains("BROKEN")));
        if (broken) return $"SyntaxError: Unexpected token at 10.1.2.3:7787\n{EngineSays}\n";
        var tree = reads ? Tables.Tree(dir) : "";
        return $"[thornswood] gamemode.js is git blob {Thornswood.DeployAgent.Files.GamemodeBlob(b)}, {b.Length} bytes\n" +
               (tree != "" ? $"[thornswood] gamemode tables are git tree {tree}, {Tables.Count(dir)} files, in {dir}\n" : "") +
               "[thornswood] gamemode client scripts abc (3), changed since the last load\n";
    }

    async Task Engine()
    {
        while (!stop.IsCancellationRequested)
        {
            try { await Task.Delay(5, stop.Token); } catch (OperationCanceledException) { return; }
            Poll();
        }
    }

    public void Poll()
    {
        lock (loads)
        {
            try { Load(starting: false); } catch (IOException) { }
        }
    }

    // Start and the next poll share the snapshot that produced the startup
    // lines. A poll delayed across a restart must not log that load again.
    void Load(bool starting)
    {
        var current = ReadOnce(gm);
        if (!starting && !running) { last = current; return; }
        if (!starting && current.written == last.written && current.bytes.AsSpan().SequenceEqual(last.bytes)) return;
        File.AppendAllText(Path.Combine(Root, "server.log"), (starting ? "server started\n" : "") + LoadLines(current.bytes));
        last = current;
    }

    /// <summary>The bytes and the write time of one file, from one handle,
    /// as the engine loads what it was told changed. Read by path one after
    /// the other, a rename between the two paired the old bytes with the new
    /// time, and the load lines named the blob of whatever was there when
    /// they were written: a load of bytes nobody judged. With a pause put
    /// between the two reads, 21 of 25 runs of the put-back test across
    /// #5191 met that load before the real one (1 Nov).</summary>
    static (byte[] bytes, DateTime written) ReadOnce(string path)
    {
        using var f = Thornswood.DeployAgent.Files.OpenShared(path);
        var w = File.GetLastWriteTimeUtc(f.SafeFileHandle);
        using var ms = new MemoryStream();
        f.CopyTo(ms);
        return (ms.ToArray(), w);
    }

    /// <summary>Puts a gamemode.js in place the way a test sets the scene, and
    /// returns once the engine has loaded it, so its load lines are written
    /// before the agent marks server.log. Without this the engine (a 5 ms
    /// poll, a 15.6 ms timer tick on Windows) could notice the scene's
    /// gamemode after the agent's mark, and its lines were read as the
    /// deploy's load: same blob, old tables (the gate failures of 1 Nov).</summary>
    public void WriteGamemode(string text)
    {
        lock (loads)
        {
            File.WriteAllText(gm, text);
            Load(starting: false);
        }
    }

    public string Read(string rel) => File.ReadAllText(Path.Combine(Root, rel));

    /// <summary>The task started: an engine holding WONTSTART never answers;
    /// any other loads the gamemode there and says so, as a start does.</summary>
    public void Start()
    {
        lock (loads)
        {
            if (Read(Path.Combine("dist_back", "skymp5-server.js")).Contains("WONTSTART")) return;
            Load(starting: true);
            running = true;
        }
    }

    public void Dispose()
    {
        stop.Cancel();
        try { engine.Wait(); } catch (AggregateException) { }
        try { Directory.Delete(Root, true); } catch (IOException) { }
    }
}

/// <summary>Stops and starts the stand-in server the way the box's task and
/// its UDP port would, and counts what it was asked.</summary>
sealed class FakeControl(FakeServer s) : IServerControl
{
    public int Stops, Starts;
    /// <summary>Each saved stop asked (Thornswood #9056): the pid, the stop
    /// file named, and how many ends (Stop) came before it.</summary>
    public readonly List<(int Pid, string File, int StopsBefore)> SavedStops = new();
    public List<int> UdpHolders(int port) => s.Running ? [4242] : [];
    public string AskSavedStop(int pid, string stopFile, TimeSpan within)
    {
        SavedStops.Add((pid, stopFile, Stops));
        s.Running = false;
        return $"pid {pid} wrote every save and stopped";
    }
    public List<string> Stop(string task, IReadOnlyList<int> pids, TimeSpan within) { Stops++; s.Running = false; return []; }
    /// <summary>Called as the task is started, before the server answers.</summary>
    public Action? OnStart { get; set; }
    public void Start(string task) { Starts++; OnStart?.Invoke(); s.Start(); }
    public bool TcpAnswers(int port) => s.Running;
}

public sealed partial class AgentTests : IDisposable
{
    const string Commit = "0123456789abcdef0123456789abcdef01234567";
    readonly List<string> temp = new();
    readonly List<IDisposable> owned = new();
    readonly List<string> said = new();
    /// <summary>Each lead a restart was announced with (#5784), waited instantly.</summary>
    readonly List<TimeSpan> waits = new();
    /// <summary>The Server the last Make or MakeMain built.</summary>
    Server? made;

    string Temp()
    {
        var d = Directory.CreateTempSubdirectory("tw-agent-").FullName;
        temp.Add(d);
        return d;
    }

    public void Dispose()
    {
        foreach (var o in owned) o.Dispose();
        foreach (var d in temp)
        {
            // git writes its object files read only, and Windows will not
            // delete a read-only file (TablesTreeIsGitsTreeId makes a repository).
            foreach (var f in Directory.EnumerateFiles(d, "*", SearchOption.AllDirectories))
                File.SetAttributes(f, File.GetAttributes(f) & ~FileAttributes.ReadOnly);
            try { Directory.Delete(d, true); } catch (IOException) { }
        }
    }

    static string Sha(byte[] b) => Convert.ToHexStringLower(SHA256.HashData(b));
    static byte[] B(string s) => Encoding.UTF8.GetBytes(s);

    /// <summary>A Release's files: the part files, manifest.json and its stand-in catalog.</summary>
    static Dictionary<string, byte[]> ReleaseFiles(string tag, string commit, string version, Dictionary<string, Dictionary<string, byte[]>> parts, HotfixOn? hotfix = null)
    {
        var m = new Manifest { Schema = 1, Repo = "O/R", Commit = commit, Tag = tag, Version = version, Hotfix = hotfix };
        var outFiles = new Dictionary<string, byte[]>();
        foreach (var (part, files) in parts)
        {
            m.Parts[part] = files.Select(kv => new ManifestFile { Name = kv.Key, Sha256 = Sha(kv.Value), Size = kv.Value.Length }).ToList();
            foreach (var (n, b) in files) outFiles[n] = b;
        }
        var mb = JsonSerializer.SerializeToUtf8Bytes(m);
        outFiles["manifest.json"] = mb;
        outFiles["manifest.cat"] = B(Sha(mb));
        return outFiles;
    }

    static void GamemodeRelease(FakeGitHub gh, string tag, string body, Dictionary<string, string>? tables = null)
    {
        var part = new Dictionary<string, byte[]> { ["gamemode.js"] = B(body), ["thornswood-build.json"] = B("{\"commit\":\"new\"}") };
        if (tables != null) part[Tables.Zip] = TablesZip(tables);
        gh.AddRelease(tag, ReleaseFiles(tag, Commit, "", new() { ["gamemode"] = part, ["launcher"] = new() { ["Thornswood.exe"] = B("MZ") } }));
    }

    /// <summary>gamemode-tables.zip as the release workflow makes it: each table at the top.</summary>
    static byte[] TablesZip(Dictionary<string, string> tables)
    {
        using var ms = new MemoryStream();
        using (var za = new ZipArchive(ms, ZipArchiveMode.Create, true))
            foreach (var (n, t) in tables)
                using (var e = za.CreateEntry(n).Open()) e.Write(B(t));
        return ms.ToArray();
    }

    /// <summary>The Deployment's states, oldest first (or only its last one).
    /// When they are not the ones wanted, the failure carries the last
    /// description and the deploy log, so a run on the gate says why and not
    /// only that (1 Nov: a failure on the Windows gate gave "Expected success,
    /// Actual failure" and nothing more).</summary>
    static void HasStates(FakeGitHub gh, FakeServer s, long id, string want, bool last = false)
    {
        var got = last ? (string)gh.Last(id)!["state"]! : string.Join(",", gh.States(id));
        if (got == want) return;
        var log = Path.Combine(s.Root, "data", $"deploy-{id}.log");
        var said = (string?)gh.Last(id)?["description"] ?? "(no status)";
        Assert.Fail($"Deployment {id}: expected {want}, got {got}: {said}\n" + (File.Exists(log) ? File.ReadAllText(log) : "(no deploy log)"));
    }

    static void PutTables(FakeServer s, Dictionary<string, string> tables)
    {
        var d = Path.Combine(s.Root, Tables.Dir);
        Directory.CreateDirectory(d);
        foreach (var (n, t) in tables) File.WriteAllText(Path.Combine(d, n), t);
    }

    (Agent agent, FakeGitHub gh, FakeServer srv, Server server, Config cfg) Make(int port = 7787, IVerifier? v = null)
    {
        var gh = new FakeGitHub();
        var s = new FakeServer(port);
        owned.Add(s);
        gh.Other = s.Health;
        var http = new HttpClient(gh);
        var home = Temp();
        var env = Config.DefaultDev();
        env.Root = s.Root;
        env.Turn = Temp();
        env.Store = Path.Combine(home, "store");
        env.Health = "https://health.test/api/servers/thornswood/manifest.json";
        env.LogBase = "http://box.test:7788/";
        env.LoadSeconds = 10;
        env.TurnSeconds = 10;
        var cfg = new Config { Repo = "O/R", Api = FakeGitHub.Api, Home = home, CollectionStore = Path.Combine(home, "collection"), Environments = { ["dev"] = env } };
        GiveScripts(s, env, cfg);
        env.Watch = Temp();
        env.StartSeconds = 2;
        Directory.CreateDirectory(Path.Combine(env.Store, News.Folder));
        var server = new Server(env, http) { Tick = TimeSpan.FromMilliseconds(5), Control = new FakeControl(s), Wait = (t, _) => { lock (waits) waits.Add(t); return Task.CompletedTask; } };
        var gh2 = new GitHub(FakeGitHub.Api, "O/R", new StaticToken("t"), http);
        var a = new Agent(cfg, gh2, v ?? new FakeVerifier(), new() { ["dev"] = server }, "1.0.0", "", l => { lock (said) said.Add(l); }) { Host = "box" };
        made = server;
        return (a, gh, s, server, cfg);
    }


    /// <summary>An agent looking after main alone (#5181), on a stand-in live server.</summary>
    (Agent agent, FakeGitHub gh, FakeServer srv, Config cfg) MakeMain(int port = 7777)
    {
        var gh = new FakeGitHub();
        var s = new FakeServer(port);
        owned.Add(s);
        gh.Other = s.Health;
        var http = new HttpClient(gh);
        var home = Temp();
        var env = Config.DefaultMain();
        env.Root = s.Root;
        env.Turn = Temp();
        env.Store = Path.Combine(home, "store");
        env.Health = "https://health.test/api/servers/thornswood/manifest.json";
        env.LoadSeconds = 10;
        env.TurnSeconds = 10;
        env.Watch = Temp();
        env.StartSeconds = 2;
        var cfg = new Config { Repo = "O/R", Api = FakeGitHub.Api, Home = home, CollectionStore = Path.Combine(home, "collection"), Environments = { ["main"] = env } };
        GiveScripts(s, env, cfg);
        Directory.CreateDirectory(Path.Combine(env.Store, News.Folder));
        var server = new Server(env, http) { Tick = TimeSpan.FromMilliseconds(5), Control = new FakeControl(s), Wait = (t, _) => { lock (waits) waits.Add(t); return Task.CompletedTask; } };
        var gh2 = new GitHub(FakeGitHub.Api, "O/R", new StaticToken("t"), http);
        var a = new Agent(cfg, gh2, new FakeVerifier(), new() { ["main"] = server }, "1.0.0", "", l => { lock (said) said.Add(l); }) { Host = "box" };
        made = server;
        return (a, gh, s, cfg);
    }

    /// <summary>What promote-main.yml leaves: a Release dev ran, the run that
    /// Patrick approved, and the Deployment to Main it made.</summary>
    static long Promoted(FakeGitHub gh, string tag, long run, string approval = "approved", bool devRan = true, string path = Agent.PromoteWorkflow, string creator = "github-actions[bot]", string asked = "")
    {
        var dev = gh.AddDeployment("Dev", Commit, $"{{\"release\":\"{tag}\"}}");
        gh.StatusesById[dev] = new() { new JsonObject { ["state"] = devRan ? "success" : "failure", ["description"] = "x" } };
        gh.Runs[run] = new JsonObject { ["id"] = run, ["path"] = path, ["head_branch"] = "main", ["event"] = "workflow_dispatch", ["display_title"] = $"Promote {(asked == "" ? tag : asked)} to main" };
        gh.Approvals[run] = new JsonArray(new JsonObject
        {
            ["state"] = approval, ["user"] = new JsonObject { ["login"] = "EvilPatrick06" },
            ["environments"] = new JsonArray(new JsonObject { ["name"] = "Main" }),
        });
        return gh.AddDeployment("Main", Commit, $"{{\"release\":\"{tag}\",\"run\":{run}}}", creator);
    }

    [Fact]
    public async Task MainTakesAnApprovedPromotionOfAReleaseDevRan()
    {
        var (a, gh, s, _) = MakeMain();
        GamemodeRelease(gh, "build-1", "// new gamemode\n");
        var id = Promoted(gh, "build-1", 55);
        await a.Pass("main", default);
        Assert.Equal("in_progress,success", string.Join(",", gh.States(id)));
        Assert.Equal("// new gamemode\n", s.Read("gamemode.js"));
        Assert.Contains(said, l => l.Contains("approved by EvilPatrick06 in run 55"));
    }

    [Theory]
    [InlineData(129, 0, true)]
    [InlineData(0, 100, true)]
    [InlineData(200, 120, true)]
    [InlineData(199, 99, false)]
    public async Task APreviousRunCountsAcrossDeploymentAndStatusPages(int newer, int laterStates, bool ran)
    {
        var (a, gh, s, _) = MakeMain();
        GamemodeRelease(gh, "build-1", "// rollback\n");
        var id = Promoted(gh, "build-1", 55, devRan: ran);
        var dev = gh.StatusesById.Single().Value;
        for (int i = 0; i < laterStates; i++)
            dev.Insert(0, new JsonObject { ["state"] = "inactive", ["description"] = "superseded" });
        for (int i = 0; i < newer; i++)
        {
            var other = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-10\"}");
            gh.StatusesById[other] = [new JsonObject { ["state"] = "success", ["description"] = "other build" }];
        }
        await a.Pass("main", default);
        Assert.Equal(ran ? "success" : "failure", (string)gh.Last(id)!["state"]!);
        Assert.Equal(ran ? "// rollback\n" : "// old gamemode\r\n", s.Read("gamemode.js"));
        if (!ran) Assert.Contains("dev has not run build-1", (string)gh.Last(id)!["description"]!);
    }

    [Theory]
    [InlineData(true, false, false)]
    [InlineData(true, true, false)]
    [InlineData(true, false, true)]
    [InlineData(false, false, false)]
    [InlineData(false, true, false)]
    public async Task FailedRollbackNamesTheReleaseAndHowThatServerRecovers(bool main, bool swap, bool longTag)
    {
        Agent a;
        FakeGitHub gh;
        FakeServer s;
        if (main) (a, gh, s, _) = MakeMain();
        else (a, gh, s, _, _) = Make();
        var tag = longTag ? "build-" + new string('x', 80) : "build-1.3.389";
        if (swap)
        {
            var (oldFiles, oldRec) = Build(ForkA);
            Install(s, oldFiles, oldRec);
            var (newFiles, newRec) = Build(ForkB);
            PinRelease(gh, tag, "// new gamemode\n", newFiles, newRec);
            ((FakeControl)made!.Control).OnStart = () => throw new ControlException("the task is refused");
        }
        else
        {
            s.WriteGamemode("BROKEN old gamemode\n");
            GamemodeRelease(gh, tag, "BROKEN new gamemode\n");
        }
        var id = main ? Promoted(gh, tag, 55) : gh.AddDeployment("Dev", Commit, $"{{\"release\":\"{tag}\"}}");
        await a.Pass(main ? "main" : "dev", default);
        HasStates(gh, s, id, "in_progress,error");
        var status = (string)gh.Last(id)!["description"]!;
        var log = s.Read(Path.Join("data", $"deploy-{id}.log"));
        Assert.Contains(swap ? "the previous server build is back and does not answer either" : "the old gamemode did not take either", log);
        Assert.Contains("ERROR: " + status, log);
        Assert.Contains(tag, log);
        Assert.Contains(longTag ? "tag in log" : tag, status);
        Assert.Contains(main ? "Main" : "Dev", status);
        Assert.Contains(swap ? "server build rollback failed" : "gamemode rollback failed", status);
        Assert.Equal(!main, Noted(s));
        if (main)
        {
            Assert.Contains("promote-main.yml", status);
            Assert.Contains("last successful Main tag", status);
            Assert.Contains("Patrick's approval", status);
            Assert.DoesNotContain("Dev", status, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("-PutBack", log);
        }
        else
        {
            Assert.Contains("agent retries", status);
            Assert.DoesNotContain("promote-main.yml", status);
        }
    }

    [Theory]
    [InlineData("nobody", "nobody approved run 55")]
    [InlineData("rejected", "EvilPatrick06 rejected run 55")]
    [InlineData("devfailed", "dev has not run build-1")]
    [InlineData("workflow", "not .github/workflows/promote-main.yml")]
    [InlineData("creator", "made by someone")]
    [InlineData("noread", "needs Actions: read")]
    [InlineData("another", "not a promotion of build-1")]
    public async Task MainRefusesWhatIsNotAnApprovedPromotion(string how, string want)
    {
        var (a, gh, s, _) = MakeMain();
        GamemodeRelease(gh, "build-1", "// new gamemode\n");
        var id = Promoted(gh, "build-1", 55, approval: how == "rejected" ? "rejected" : "approved", devRan: how != "devfailed",
            path: how == "workflow" ? ".github/workflows/merge-release.yml" : Agent.PromoteWorkflow, creator: how == "creator" ? "someone" : "github-actions[bot]", asked: how == "another" ? "build-2" : "");
        if (how == "nobody") gh.Approvals[55] = new JsonArray();
        if (how == "noread") gh.RunsAnswer = System.Net.HttpStatusCode.Forbidden;
        await a.Pass("main", default);
        var last = gh.Last(id)!;
        Assert.Equal("failure", (string)last["state"]!);
        Assert.Contains(want, (string)last["description"]!);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    /// <summary>GitHub's own Deployment for the job that waits for Patrick,
    /// read in the moment before GitHub puts "waiting" on it (23 Dec 2026,
    /// build-1.3.276): nothing is written on it and Main is left as it is.
    /// The same for one that names a build and no run.</summary>
    [Theory]
    [InlineData("{}")]
    [InlineData("\"\"")]
    [InlineData("{\"release\":\"build-1\"}")]
    [InlineData("{\"run\":55}")]
    public async Task MainLeavesAWaitForApprovalAlone(string payload)
    {
        var (a, gh, s, _) = MakeMain();
        GamemodeRelease(gh, "build-1", "// new gamemode\n");
        var id = gh.AddDeployment("Main", Commit, payload);
        await a.Pass("main", default);
        Assert.Equal("", string.Join(",", gh.States(id)));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    /// <summary>A newer build's wait never stands in front of one Patrick
    /// approved, whatever is on it.</summary>
    [Fact]
    public async Task AnApprovedPromotionGoesOnMainBehindANewerWait()
    {
        var (a, gh, s, _) = MakeMain();
        GamemodeRelease(gh, "build-1", "// new gamemode\n");
        var id = Promoted(gh, "build-1", 55);
        var wait = gh.AddDeployment("Main", Commit, "{}");
        gh.StatusesById[wait] = new() { new JsonObject { ["state"] = "waiting", ["description"] = "" } };
        await a.Pass("main", default);
        Assert.Equal("in_progress,success", string.Join(",", gh.States(id)));
        Assert.Equal("waiting", string.Join(",", gh.States(wait)));
        Assert.Equal("// new gamemode\n", s.Read("gamemode.js"));
    }

    [Fact]
    public async Task OneApprovedRunMakesOneMainDeployment()
    {
        var (a, gh, s, _) = MakeMain();
        GamemodeRelease(gh, "build-1", "// new gamemode\n");
        Promoted(gh, "build-1", 55);
        await a.Pass("main", default);
        var again = gh.AddDeployment("Main", Commit, "{\"release\":\"build-1\",\"run\":55}");
        await a.Pass("main", default);
        Assert.Contains("already made a Main Deployment", (string)gh.Last(again)!["description"]!);
    }

    [Fact]
    public async Task MainIsNeverPutInByATagAndOnlyOnTheLivePort()
    {
        var (a, gh, s, _) = MakeMain();
        GamemodeRelease(gh, "build-1", "// new gamemode\n");
        var outc = await a.DeployTag("main", "build-1", default);
        Assert.Equal("failure", outc.State);
        Assert.Contains("only a Deployment Patrick approved", outc.Summary);
        Assert.Empty(gh.Made);
        var (b, gh2, s2, _) = MakeMain(port: 7787);
        GamemodeRelease(gh2, "build-1", "// new gamemode\n");
        var id = Promoted(gh2, "build-1", 56);
        await b.Pass("main", default);
        Assert.Contains("not 7777", (string)gh2.Last(id)!["description"]!);
        Assert.Equal("// old gamemode\r\n", s2.Read("gamemode.js"));
    }

    [Fact]
    public void MainsConfigCannotBeWrittenAway()
    {
        var p = Path.Combine(Temp(), "agent.json");
        File.WriteAllText(p, "{\"repo\":\"O/R\",\"environments\":{\"dev\":{},\"main\":{\"approved\":false,\"logBase\":\"http://x:3000/\"}}}");
        var m = Config.Load(p).Environments["main"];
        Assert.Equal(("Main", @"C:\Thornswood-Server", 7777, true, 0), (m.GitHubEnvironment, m.Root, m.RequirePort, m.Approved, m.LivePort));
        foreach (var bad in new[]
        {
            "{\"repo\":\"O/R\",\"environments\":{\"main\":{\"githubEnvironment\":\"Dev\"}}}",
            "{\"repo\":\"O/R\",\"environments\":{\"main\":{\"requirePort\":0}}}",
            "{\"repo\":\"O/R\",\"environments\":{\"main\":{\"livePort\":7777}}}",
            "{\"repo\":\"O/R\",\"environments\":{\"main\":{\"botPassRoot\":\"C:\\\\p\"}}}",
            "{\"repo\":\"O/R\",\"environments\":{\"dev\":{},\"main\":{\"root\":\"C:\\\\Thornswood-Server-Dev\"}}}",
            "{\"repo\":\"O/R\",\"environments\":{\"bot\":{}}}",
        })
        {
            File.WriteAllText(p, bad);
            Assert.Throws<ConfigException>(() => Config.Load(p));
        }
    }

    // ---- a new server build (an engine pin) ---------------------------------

    const string ForkA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const string ForkB = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

    /// <summary>A server build: its fork files and the record of them, the
    /// way records/server-build.json writes it.</summary>
    static (Dictionary<string, byte[]> files, byte[] record) Build(string fork, string engineExtra = "", string[]? scripts = null, string? lie = null)
    {
        var files = new Dictionary<string, byte[]>
        {
            ["scam_native.node"] = B("native " + fork),
            ["dist_back/skymp5-server.js"] = B($"console.log('{FakeServer.EngineSays}') // {fork} {engineExtra}"),
            ["dist_back/skymp5-server.js.map"] = B("map " + fork),
            ["package.json"] = B("{}"),
            ["yarn.lock"] = B("lock"),
            ["launch_server.bat"] = B("node dist_back/skymp5-server.js"),
        };
        foreach (var n in scripts ?? ["Actor.pex"]) files["data/scripts/" + n] = B("pex " + n + fork);
        var rec = new JsonObject
        {
            ["binary"] = "scam_native.node",
            ["sha256"] = Sha(files["scam_native.node"]),
            ["source"] = new JsonObject { ["commit"] = fork },
            ["files"] = new JsonObject(files.Select(kv => KeyValuePair.Create(kv.Key, (JsonNode?)new JsonObject
            {
                ["sha256"] = lie != null && kv.Key == lie ? new string('0', 64) : Sha(kv.Value),
                ["bytes"] = kv.Value.Length,
                ["commit"] = fork,
            }))),
        };
        return (files, B(rec.ToJsonString(new JsonSerializerOptions { WriteIndented = true }).Replace("\r\n", "\n")));
    }

    static byte[] Zip(Dictionary<string, byte[]> files, byte[] record)
    {
        using var ms = new MemoryStream();
        using (var za = new System.IO.Compression.ZipArchive(ms, System.IO.Compression.ZipArchiveMode.Create, true))
        {
            foreach (var (n, b) in files.Append(KeyValuePair.Create("server-build.json", record)).OrderBy(kv => kv.Key, StringComparer.Ordinal))
            {
                using var e = za.CreateEntry(n, System.IO.Compression.CompressionLevel.NoCompression).Open();
                e.Write(b);
            }
        }
        return ms.ToArray();
    }

    /// <summary>Puts a server build into the stand-in's folder as if a deploy had.</summary>
    static void Install(FakeServer s, Dictionary<string, byte[]> files, byte[] record)
    {
        foreach (var (rel, b) in files)
        {
            var p = Path.Combine(s.Root, rel);
            Directory.CreateDirectory(Path.GetDirectoryName(p)!);
            File.WriteAllBytes(p, b);
        }
        File.WriteAllBytes(Path.Combine(s.Root, "server-build.json"), record);
    }

    static void PinRelease(FakeGitHub gh, string tag, string gamemode, Dictionary<string, byte[]> files, byte[] record, byte[]? zip = null,
        Dictionary<string, string>? tables = null)
    {
        var zipName = "server-" + Sha(record)[..12] + "-" + Sha(zip ?? Zip(files, record))[..16] + ".zip";
        var part = new Dictionary<string, byte[]> { ["gamemode.js"] = B(gamemode), ["thornswood-build.json"] = B("{\"commit\":\"new\"}") };
        if (tables != null) part[Tables.Zip] = TablesZip(tables);
        gh.AddRelease(tag, ReleaseFiles(tag, Commit, "", new()
        {
            ["gamemode"] = part,
            ["server"] = new() { ["server-build.json"] = record, [zipName] = zip ?? Zip(files, record) },
        }));
    }

    [Fact]
    public async Task AnEnginePinSwapsTheServerWithTheGamemodeUnderAHold()
    {
        var (a, gh, s, _, cfg) = Make();
        var (oldFiles, oldRec) = Build(ForkA, scripts: ["Actor.pex", "Gone.pex"]);
        Install(s, oldFiles, oldRec);
        var (newFiles, newRec) = Build(ForkB);
        PinRelease(gh, "build-7", "// gamemode for B\n", newFiles, newRec);
        File.WriteAllText(Path.Combine(s.Root, "data", "restart.json"), "{}");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-7\"}");
        await a.Pass("dev", default);
        var last = gh.Last(id)!;
        Assert.Equal("success", (string)last["state"]!);
        Assert.Contains("server build bbbbbbbbbbbb", (string)last["description"]!);
        Assert.True(s.Running);
        foreach (var (rel, b) in newFiles) Assert.Equal(Sha(b), Sha(File.ReadAllBytes(Path.Combine(s.Root, rel))));
        Assert.Equal(newRec, File.ReadAllBytes(Path.Combine(s.Root, "server-build.json")));
        Assert.Equal("// gamemode for B\n", s.Read("gamemode.js"));
        Assert.False(File.Exists(Path.Combine(s.Root, "data", "scripts", "Gone.pex")), "a fork file of the old build was left beside the new one");
        Assert.False(File.Exists(Path.Combine(s.Root, "data", "restart.json")), "a restart.json the old process never read was left for the new one");
        var prev = Assert.Single(Directory.GetDirectories(s.Root, ".prev-*"));
        Assert.Equal(oldRec, File.ReadAllBytes(Path.Combine(prev, "server-build.json")));
        Assert.True(File.Exists(Path.Combine(prev, "data", "scripts", "Gone.pex")));
        Assert.Empty(Directory.GetDirectories(s.Root, ".agent-stage-*"));
        var log = s.Read(Path.Combine("data", $"deploy-{id}.log"));
        Assert.Contains("held Thornswood Dev Server", log);
        Assert.Contains("the hold on Thornswood Dev Server is taken away", log);
        Assert.Empty(Directory.GetFiles(Path.Combine(cfg.Environments["dev"].Watch, "holds")));
        Assert.Contains("server-", string.Join(",", gh.Downloaded));
    }

    /// <summary>Thornswood #9056: the running server is asked to write every
    /// save and stop (stop.json in its data folder, naming its pid) before
    /// anything ends it, and the file is gone once it has.</summary>
    [Fact]
    public async Task ASwapAsksTheServerToWriteItsSavesBeforeItIsEnded()
    {
        var (a, gh, s, server, _) = Make();
        var (oldFiles, oldRec) = Build(ForkA);
        Install(s, oldFiles, oldRec);
        var (newFiles, newRec) = Build(ForkB);
        PinRelease(gh, "build-7", "// gamemode for B\n", newFiles, newRec);
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-7\"}");
        await a.Pass("dev", default);
        Assert.Equal("success", (string)gh.Last(id)!["state"]!);
        var ctl = (FakeControl)server.Control;
        var asked = Assert.Single(ctl.SavedStops);
        Assert.Equal(4242, asked.Pid);
        Assert.Equal(Path.Join(server.DataDir(), "stop.json"), asked.File);
        Assert.Equal(0, asked.StopsBefore);
        Assert.Contains("pid 4242 wrote every save and stopped", s.Read(Path.Join("data", $"deploy-{id}.log")));
        Assert.False(File.Exists(Path.Join(server.DataDir(), "stop.json")));
    }

    // ---- a restart is said before it happens (#5784) -------------------------

    /// <summary>restart-&lt;env&gt;.json as the bot reads it.</summary>
    static JsonObject Notice(Config cfg, string env) =>
        JsonNode.Parse(File.ReadAllText(RestartNotice.FileFor(cfg.Environments[env].Store, env)))!.AsObject();

    [Fact]
    public async Task AMainServerBuildSwapIsAnnouncedInDiscordAndTheGameBeforeTheStop()
    {
        // 11 Nov 2026: build-1.3.20 swapped the live server build at 11:12 AM
        // and nothing was said, in Discord or in the game.
        var (a, gh, s, cfg) = MakeMain();
        var (oldFiles, oldRec) = Build(ForkA);
        Install(s, oldFiles, oldRec);
        var (newFiles, newRec) = Build(ForkB);
        PinRelease(gh, "build-30", "// gamemode for B\n", newFiles, newRec);
        var srv = made!;
        string? stateAtWait = null;
        JsonObject? gameAtWait = null;
        var runningAtWait = false;
        srv.Wait = (t, _) =>
        {
            waits.Add(t);
            stateAtWait = (string?)Notice(cfg, "main")["state"];
            gameAtWait = JsonNode.Parse(File.ReadAllText(Path.Combine(s.Root, "data", "restart.json")))!.AsObject();
            runningAtWait = s.Running;
            return Task.CompletedTask;
        };
        var id = Promoted(gh, "build-30", 58);
        await a.Pass("main", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.Equal(RestartNotice.Coming, stateAtWait);
        Assert.True(runningAtWait, "the server was stopped before the restart was announced");
        Assert.Equal("notice", (string?)gameAtWait!["mode"]);
        Assert.InRange((int)gameAtWait["seconds"]!, 295, 300);
        Assert.InRange(Assert.Single(waits).TotalSeconds, 295, 300);
        var n = Notice(cfg, "main");
        Assert.Equal((RestartNotice.Back, "main"), ((string?)n["state"], (string?)n["environment"]));
        Assert.StartsWith("main-", (string?)n["id"]);
        Assert.Matches(@"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$", (string?)n["downUtc"]);
        Assert.True(s.Running);
    }

    [Fact]
    public async Task AServerBuildSwapThatCannotBeAnnouncedIsRefusedBeforeAnythingStops()
    {
        var (a, gh, s, _, cfg) = Make();
        Directory.Delete(Path.Combine(cfg.Environments["dev"].Store, News.Folder));
        var (oldFiles, oldRec) = Build(ForkA);
        Install(s, oldFiles, oldRec);
        var (newFiles, newRec) = Build(ForkB);
        PinRelease(gh, "build-31", "// gamemode for B\n", newFiles, newRec);
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-31\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,failure");
        Assert.Contains("could not be announced", (string)gh.Last(id)!["description"]!);
        Assert.True(s.Running);
        Assert.Equal(oldRec, File.ReadAllBytes(Path.Combine(s.Root, "server-build.json")));
        Assert.Empty(waits);
        Assert.Empty(Directory.GetDirectories(s.Root, ".agent-stage-*"));
    }

    [Fact]
    public async Task ASwapThatPutsTheOldBuildBackSaysTheServerIsBack()
    {
        var (a, gh, s, _, cfg) = Make();
        var (oldFiles, oldRec) = Build(ForkA);
        Install(s, oldFiles, oldRec);
        var (newFiles, newRec) = Build(ForkB, engineExtra: "WONTSTART");
        PinRelease(gh, "build-32", "// gamemode for B\n", newFiles, newRec);
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-32\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,failure");
        Assert.Equal(RestartNotice.Back, (string?)Notice(cfg, "dev")["state"]);
        Assert.InRange(Assert.Single(waits).TotalSeconds, 55, 60);
    }

    [Fact]
    public async Task StaffRestartConsumesOnceAndConfirmsTheSameBuild()
    {
        var (_, _, s, server, _) = Make();
        var folder = Path.Combine(s.Root,"private"); Directory.CreateDirectory(folder);
        var request = Path.Combine(folder,"staff-restart-request.json");
        var receipt = Path.Combine(folder,"staff-restart-receipt.json");
        string body = JsonSerializer.Serialize(new { id = new string('a',32), at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), realm = "dev", seconds = 60, by = 7, why = "Maintenance" });
        File.WriteAllText(request, body);
        await server.StaffRestart(said.Add, CancellationToken.None);
        Assert.False(File.Exists(request));
        using (var r = JsonDocument.Parse(File.ReadAllText(receipt))) Assert.Equal("complete",r.RootElement.GetProperty("state").GetString());
        var control = (FakeControl)server.Control;
        Assert.Equal(1,control.Stops); Assert.Equal(1,control.Starts); Assert.True(s.Running);
        File.WriteAllText(request,body);
        await server.StaffRestart(said.Add,CancellationToken.None);
        Assert.Equal(1,control.Stops); Assert.False(File.Exists(request));
        File.WriteAllText(request,JsonSerializer.Serialize(new { id = new string('b',32), at = DateTimeOffset.UtcNow.AddMinutes(-5).ToUnixTimeMilliseconds(), realm = "dev", seconds = 60, by = 7, why = "Expired" }));
        await server.StaffRestart(said.Add,CancellationToken.None);
        using (var r = JsonDocument.Parse(File.ReadAllText(receipt))) Assert.Equal("refused",r.RootElement.GetProperty("state").GetString());
        Assert.Equal(1,control.Stops);
    }

    [Fact]
    public async Task StaffRestartNeverProcessesAMainRequest()
    {
        var (_, _, s, _) = MakeMain();
        var folder = Path.Combine(s.Root,"private"); Directory.CreateDirectory(folder);
        var request = Path.Combine(folder,"staff-restart-request.json"); File.WriteAllText(request,"{}");
        await made!.StaffRestart(said.Add,CancellationToken.None);
        Assert.True(File.Exists(request)); Assert.True(s.Running);
        Assert.Equal(0,((FakeControl)made.Control).Stops);
    }

    [Fact]
    public async Task AGamemodeReloadIsNotARestartAndSaysNothing()
    {
        var (a, gh, s, _, cfg) = Make();
        GamemodeRelease(gh, "build-33", "// new gamemode\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-33\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.False(File.Exists(RestartNotice.FileFor(cfg.Environments["dev"].Store, "dev")));
        Assert.Empty(waits);
    }

    [Fact]
    public void TheLeadARestartIsAnnouncedWithCannotBeWrittenAway()
    {
        var p = Path.Combine(Temp(), "agent.json");
        File.WriteAllText(p, "{\"repo\":\"O/R\",\"environments\":{\"dev\":{},\"main\":{}}}");
        var c = Config.Load(p);
        Assert.Equal((60, 300), (c.Environments["dev"].AnnounceSeconds, c.Environments["main"].AnnounceSeconds));
        File.WriteAllText(p, "{\"repo\":\"O/R\",\"environments\":{\"main\":{\"announceSeconds\":600}}}");
        Assert.Equal(600, Config.Load(p).Environments["main"].AnnounceSeconds);
        File.WriteAllText(p, "{\"repo\":\"O/R\",\"environments\":{\"main\":{\"announceSeconds\":0}}}");
        Assert.Throws<ConfigException>(() => Config.Load(p));
    }

    // ---- the box's own restart for Windows updates (#5784) -------------------

    /// <summary>Reboot_AC as schtasks /query /xml gave it on 11 Nov 2026,
    /// cut to what decides when it runs.</summary>
    static string RebootXml(string start = "2026-11-11T04:20:57-07:00", bool taskOn = true, bool triggerOn = true) => $"""
        <?xml version="1.0" encoding="UTF-16"?>
        <Task version="1.6" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
          <Triggers>
            <TimeTrigger>
              <StartBoundary>{start}</StartBoundary>
              <Enabled>{(triggerOn ? "true" : "false")}</Enabled>
            </TimeTrigger>
          </Triggers>
          <Settings>
            <Enabled>{(taskOn ? "true" : "false")}</Enabled>
            <WakeToRun>true</WakeToRun>
          </Settings>
        </Task>
        """;

    [Fact]
    public void TheWindowsRestartIsReadFromReboot_ACsTimeTrigger()
    {
        Assert.Equal(new DateTime(2026, 11, 11, 11, 20, 57, DateTimeKind.Utc), WindowsRestart.RebootTime(RebootXml()));
        Assert.Null(WindowsRestart.RebootTime(RebootXml(taskOn: false)));
        Assert.Null(WindowsRestart.RebootTime(RebootXml(triggerOn: false)));
        Assert.Null(WindowsRestart.RebootTime(RebootXml(start: "")));
    }

    /// <summary>A watcher over MakeMain's server at a time of the test's own.</summary>
    (WindowsRestart w, FakeServer s, Config cfg) Watcher(DateTime now, DateTime? planned, DateTime boot)
    {
        var (_, _, s, cfg) = MakeMain();
        var w = new WindowsRestart(new Dictionary<string, Server> { ["main"] = made! }, l => { lock (said) said.Add(l); })
        {
            Planned = _ => Task.FromResult(planned),
            UtcNow = () => now,
            BootUtc = () => boot,
        };
        return (w, s, cfg);
    }

    static readonly DateTime At = new(2026, 11, 11, 11, 20, 57, DateTimeKind.Utc);

    [Fact]
    public async Task AWindowsRestartIsSaidAheadInDiscordAndTheGameThenBackOnceTheServerAnswers()
    {
        // 11 Nov 2026: Reboot_AC was set at 4:05:57 AM for 4:20:57 AM, and
        // the box restarted then with nobody told.
        var now = At - TimeSpan.FromMinutes(15);
        DateTime? planned = At;
        var boot = At - TimeSpan.FromDays(3);
        var (w, s, cfg) = Watcher(now, planned, boot);
        w.UtcNow = () => now;
        w.BootUtc = () => boot;
        await w.Pass(default);
        var n = Notice(cfg, "main");
        Assert.Equal((RestartNotice.Coming, "windows-main-20261111-112057", "2026-11-11T11:20:57Z", "yes"),
            ((string?)n["state"], (string?)n["id"], (string?)n["downUtc"], (string?)n["logOut"]));
        var rq = Path.Combine(s.Root, "data", "restart.json");
        var game = JsonNode.Parse(File.ReadAllText(rq))!.AsObject();
        Assert.Equal(("restart", 900, WindowsRestart.Why), ((string?)game["mode"], (int)game["seconds"]!, (string?)game["why"]));

        // Said once: the game's countdown is not dropped again.
        File.Delete(rq);
        now += TimeSpan.FromMinutes(1);
        await w.Pass(default);
        Assert.False(File.Exists(rq));

        // The box restarts at its time; the server is not up yet.
        boot = At + TimeSpan.FromSeconds(97);
        now = At + TimeSpan.FromMinutes(3);
        s.Healthy = false;
        await w.Pass(default);
        Assert.Equal(RestartNotice.Coming, (string?)Notice(cfg, "main")["state"]);
        s.Healthy = true;
        await w.Pass(default);
        n = Notice(cfg, "main");
        Assert.Equal((RestartNotice.Back, "windows-main-20261111-112057"), ((string?)n["state"], (string?)n["id"]));
        await w.Pass(default);
        Assert.Equal(RestartNotice.Back, (string?)Notice(cfg, "main")["state"]);
    }

    [Fact]
    public async Task AServerThatDoesNotAnswerAfterTheWindowsRestartIsSaidDown()
    {
        var now = At - TimeSpan.FromMinutes(15);
        var boot = At - TimeSpan.FromDays(3);
        var (w, s, cfg) = Watcher(now, At, boot);
        w.UtcNow = () => now;
        w.BootUtc = () => boot;
        await w.Pass(default);
        boot = At + TimeSpan.FromMinutes(2);
        s.Healthy = false;
        now = boot + WindowsRestart.DownAfter - TimeSpan.FromMinutes(1);
        await w.Pass(default);
        Assert.Equal(RestartNotice.Coming, (string?)Notice(cfg, "main")["state"]);
        now = boot + WindowsRestart.DownAfter;
        await w.Pass(default);
        Assert.Equal(RestartNotice.Down, (string?)Notice(cfg, "main")["state"]);
    }

    [Fact]
    public async Task AWindowsRestartMovedDroppedOrThatNeverCameIsSaidOff()
    {
        var now = At - TimeSpan.FromMinutes(15);
        DateTime? planned = At;
        var boot = At - TimeSpan.FromDays(3);
        var (w, _, cfg) = Watcher(now, planned, boot);
        w.UtcNow = () => now;
        w.Planned = _ => Task.FromResult(planned);

        // Moved to the next night: off, and not said again a day early.
        await w.Pass(default);
        planned = At + TimeSpan.FromDays(1);
        await w.Pass(default);
        var n = Notice(cfg, "main");
        Assert.Equal((RestartNotice.Off, "windows-main-20261111-112057"), ((string?)n["state"], (string?)n["id"]));

        // Moved ten minutes on: the old one off, the new one said.
        planned = At;
        await w.Pass(default);
        planned = At + TimeSpan.FromMinutes(10);
        await w.Pass(default);
        n = Notice(cfg, "main");
        Assert.Equal((RestartNotice.Coming, "windows-main-20261111-113057"), ((string?)n["state"], (string?)n["id"]));

        // Its time goes by and the box never restarts: off once it is plainly not coming.
        planned = null;
        now = At + TimeSpan.FromMinutes(12);
        await w.Pass(default);
        Assert.Equal(RestartNotice.Coming, (string?)Notice(cfg, "main")["state"]);
        now = At + TimeSpan.FromMinutes(10) + WindowsRestart.NeverCame;
        await w.Pass(default);
        Assert.Equal(RestartNotice.Off, (string?)Notice(cfg, "main")["state"]);
    }

    [Fact]
    public async Task AWindowsRestartWaitsForARestartAlreadyComingAndIsNotSaidADayEarly()
    {
        var now = At - TimeSpan.FromMinutes(15);
        var (w, s, cfg) = Watcher(now, At + TimeSpan.FromHours(20), At - TimeSpan.FromDays(3));
        await w.Pass(default);
        Assert.False(File.Exists(RestartNotice.FileFor(cfg.Environments["main"].Store, "main")));

        w.Planned = _ => Task.FromResult<DateTime?>(At);
        RestartNotice.Write(cfg.Environments["main"].Store, "main", "main-20261111-110000", RestartNotice.Coming, now + TimeSpan.FromMinutes(5), "an update", _ => { });
        await w.Pass(default);
        Assert.Equal("main-20261111-110000", (string?)Notice(cfg, "main")["id"]);
        Assert.False(File.Exists(Path.Combine(s.Root, "data", "restart.json")));
        RestartNotice.Write(cfg.Environments["main"].Store, "main", "main-20261111-110000", RestartNotice.Back, now + TimeSpan.FromMinutes(5), "an update", _ => { });
        await w.Pass(default);
        Assert.Equal(("windows-main-20261111-112057", RestartNotice.Coming), ((string?)Notice(cfg, "main")["id"], (string?)Notice(cfg, "main")["state"]));
    }

    [Fact]
    public async Task TheSameServerBuildIsNotFetchedAndOnlyTheGamemodeReloads()
    {
        var (a, gh, s, server, _) = Make();
        var (files, rec) = Build(ForkA);
        Install(s, files, rec);
        // The box's copy was checked out with CR LF: the same record.
        File.WriteAllText(Path.Combine(s.Root, "server-build.json"), Encoding.UTF8.GetString(rec).Replace("\n", "\r\n"));
        PinRelease(gh, "build-8", "// only the gamemode\n", files, rec);
        Assert.Equal("success", (await a.DeployTag("dev", "build-8", default)).State);
        Assert.Equal("// only the gamemode\n", s.Read("gamemode.js"));
        var ctl = (FakeControl)server.Control;
        Assert.Equal((0, 0), (ctl.Stops, ctl.Starts));
        Assert.DoesNotContain(gh.Downloaded, n => n.EndsWith(".zip"));
    }

    [Fact]
    public async Task ANewEngineThatDoesNotStartIsPutBackAndTheOldOneStarted()
    {
        var (a, gh, s, server, _) = Make();
        var (oldFiles, oldRec) = Build(ForkA);
        Install(s, oldFiles, oldRec);
        var (newFiles, newRec) = Build(ForkB, engineExtra: "WONTSTART");
        PinRelease(gh, "build-9", "// gamemode for B\n", newFiles, newRec);
        var outc = await a.DeployTag("dev", "build-9", default);
        Assert.Equal("failure", outc.State);
        Assert.Contains("previous server build is back", outc.Summary);
        Assert.True(s.Running);
        Assert.Equal(oldRec, File.ReadAllBytes(Path.Combine(s.Root, "server-build.json")));
        Assert.Equal(Sha(oldFiles["dist_back/skymp5-server.js"]), Sha(File.ReadAllBytes(Path.Combine(s.Root, "dist_back", "skymp5-server.js"))));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.Equal((2, 2), (((FakeControl)server.Control).Stops, ((FakeControl)server.Control).Starts));
        Assert.Empty(Directory.GetDirectories(s.Root, ".prev-*"));
        Assert.Empty(Directory.GetDirectories(s.Root, ".agent-stage-*"));
    }

    [Fact]
    public async Task AGamemodeThatDoesNotLoadOnTheNewEngineIsPutBackWithIt()
    {
        var (a, gh, s, _, _) = Make();
        var (oldFiles, oldRec) = Build(ForkA);
        Install(s, oldFiles, oldRec);
        var (newFiles, newRec) = Build(ForkB);
        PinRelease(gh, "build-10", "BROKEN gamemode\n", newFiles, newRec);
        var outc = await a.DeployTag("dev", "build-10", default);
        Assert.Equal("failure", outc.State);
        Assert.Contains("did not take", outc.Summary);
        Assert.Equal(oldRec, File.ReadAllBytes(Path.Combine(s.Root, "server-build.json")));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    [Fact]
    public async Task AnEnginePinSwapsTheTablesWithTheServerAndPutsThemBack()
    {
        var (a, gh, s, _, _) = Make();
        var (oldFiles, oldRec) = Build(ForkA);
        Install(s, oldFiles, oldRec);
        PutTables(s, OldTables);
        var oldTree = Tables.Tree(Path.Combine(s.Root, Tables.Dir));
        var (newFiles, newRec) = Build(ForkB);
        PinRelease(gh, "build-11", Reading("gamemode for B"), newFiles, newRec, tables: new() { ["DATA.json"] = "{\"a\":3}\n" });
        var outc = await a.DeployTag("dev", "build-11", default);
        Assert.Equal("success", outc.State);
        Assert.Contains("with tables tree", outc.Summary);
        Assert.Equal(new[] { "DATA.json" }, Directory.GetFiles(Path.Combine(s.Root, Tables.Dir)).Select(Path.GetFileName).ToArray());
        var prev = Assert.Single(Directory.GetDirectories(s.Root, ".prev-*"));
        Assert.Equal(oldTree, Tables.Tree(Path.Combine(prev, Tables.Dir)));

        // A table that stops the load on the new engine goes back with it.
        var (b2Files, b2Rec) = Build(ForkA);
        var before = Tables.Tree(Path.Combine(s.Root, Tables.Dir));
        PinRelease(gh, "build-12", Reading("gamemode for A"), b2Files, b2Rec, tables: new() { ["DATA.json"] = "BROKEN\n" });
        var bad = await a.DeployTag("dev", "build-12", default);
        Assert.Equal("failure", bad.State);
        Assert.Equal(before, Tables.Tree(Path.Combine(s.Root, Tables.Dir)));
        Assert.Equal(newRec, File.ReadAllBytes(Path.Combine(s.Root, "server-build.json")));
        Assert.True(s.Running);
    }

    [Theory]
    [InlineData("a file is not its record", "lie", "is not the build server-build.json records")]
    [InlineData("the zip's record is another", "otherzip", "not the one the signed manifest names")]
    [InlineData("no task named", "notask", "no scheduled task is named")]
    public async Task AServerBuildIsRefusedBeforeAnythingStops(string name, string how, string want)
    {
        _ = name;
        var (a, gh, s, server, cfg) = Make();
        var (oldFiles, oldRec) = Build(ForkA);
        Install(s, oldFiles, oldRec);
        var (newFiles, newRec) = Build(ForkB, lie: how == "lie" ? "yarn.lock" : null);
        byte[]? zip = null;
        if (how == "otherzip") zip = Zip(newFiles, Build(ForkB, engineExtra: "x").record);
        if (how == "notask") cfg.Environments["dev"].Task = "";
        PinRelease(gh, "build-11", "// gamemode for B\n", newFiles, newRec, zip);
        var outc = await a.DeployTag("dev", "build-11", default);
        Assert.Equal("failure", outc.State);
        Assert.Contains(want, outc.Summary);
        Assert.Equal((0, 0), (((FakeControl)server.Control).Stops, ((FakeControl)server.Control).Starts));
        Assert.Equal(oldRec, File.ReadAllBytes(Path.Combine(s.Root, "server-build.json")));
        Assert.Empty(Directory.GetDirectories(s.Root, ".agent-stage-*"));
    }

    [Fact]
    public void RecordSumReadsCrLfAsLf()
    {
        Assert.Equal(ServerBuild.RecordSum(B("{\n\"a\": 1\n}\n")), ServerBuild.RecordSum(B("{\r\n\"a\": 1\r\n}\r\n")));
        Assert.NotEqual(ServerBuild.RecordSum(B("{\"a\": 1}")), ServerBuild.RecordSum(B("{\"a\": 2}")));
    }

    [Fact]
    public async Task AppliesAGamemodeByReload()
    {
        var (a, gh, s, _, _) = Make();
        GamemodeRelease(gh, "build-1", "// new gamemode\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.Equal("// new gamemode\n", s.Read("gamemode.js"));
        Assert.Equal("{\"commit\":\"new\"}", s.Read("thornswood-build.json"));
        var rec = JsonSerializer.Deserialize<DeployRecord>(s.Read(Path.Combine("data", "thornswood-deploy.json")))!;
        Assert.Equal(("build-1", Commit, "gamemode"), (rec.Name, rec.Commit, rec.Component));
        Assert.EndsWith($"/deploy-{id}.log", (string)gh.Last(id)!["log_url"]!);
        Assert.Contains("launcher, which this agent does not apply yet", s.Read(Path.Combine("data", $"deploy-{id}.log")));
        var prevs = Directory.GetDirectories(s.Root, ".prev-*");
        Assert.Single(prevs);
        Assert.Equal("// old gamemode\r\n", File.ReadAllText(Path.Combine(prevs[0], "gamemode.js")));
        Assert.Empty(Directory.GetDirectories(s.Root, ".agent-stage-*"));
        // Applied once: the next pass sees its status and does nothing.
        await a.Pass("dev", default);
        Assert.Equal(2, gh.States(id).Count);
    }

    // ---- voice, with dev's Deployment (#5187) -------------------------------

    static readonly Dictionary<string, string> OldVoice = new()
    {
        ["voice-server.js"] = "const BUILD = 'old-1';\n", ["headlines.js"] = "// headlines\n", ["server-log.js"] = "// log writer\n",
        ["token-key.txt"] = "the service's own key",
    };

    /// <summary>Dev with its voice service beside it, running OldVoice.</summary>
    (Agent agent, FakeGitHub gh, FakeServer srv, FakeAppControl voice, string voiceRoot) MakeWithVoice()
    {
        var (a, gh, s, _, cfg) = Make();
        var vroot = Temp();
        foreach (var (n, t) in OldVoice) File.WriteAllText(Path.Combine(vroot, n), t);
        var vc = new FakeAppControl(vroot);
        var venv = Config.DefaultDevVoice();
        venv.Root = vroot;
        venv.Store = cfg.Environments["dev"].Store;
        venv.Watch = cfg.Environments["dev"].Watch;
        venv.Health = "https://voice.test/health";
        venv.WaitSeconds = 1;
        vc.Start(venv);
        var server = gh.Other!;
        gh.Other = r => r.RequestUri!.Host == "voice.test" ? vc.Health(r) : server(r);
        a.Voices["dev"] = new App(venv, new HttpClient(gh), vc) { Tick = TimeSpan.FromMilliseconds(5) };
        return (a, gh, s, vc, vroot);
    }

    static void VoiceRelease(FakeGitHub gh, string tag, string gamemode, string voiceServer)
    {
        var voice = TablesZip(new() { ["headlines.js"] = "// headlines\n", ["server-log.js"] = "// log writer\n", ["voice-server.js"] = voiceServer });
        gh.AddRelease(tag, ReleaseFiles(tag, Commit, "", new()
        {
            ["gamemode"] = new() { ["gamemode.js"] = B(gamemode), ["thornswood-build.json"] = B("{\"commit\":\"new\"}") },
            ["voice"] = new() { ["voice.zip"] = voice },
        }));
    }

    [Fact]
    public async Task VoiceGoesInWithDevsDeploymentAndAnswersWithItsNewBuild()
    {
        var (a, gh, s, vc, vroot) = MakeWithVoice();
        VoiceRelease(gh, "build-21", "// new gamemode\n", "const BUILD = 'new-2';\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-21\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.Contains("voice runs it too", (string)gh.Last(id)!["description"]!);
        Assert.Equal("const BUILD = 'new-2';\n", File.ReadAllText(Path.Combine(vroot, "voice-server.js")));
        Assert.Equal("new-2", vc.RunningBuild);
        Assert.Equal("the service's own key", File.ReadAllText(Path.Combine(vroot, "token-key.txt")));
        Assert.Equal("// new gamemode\n", s.Read("gamemode.js"));
        Assert.Contains("voice-server.js", vc.Parsed);
        var rec = JsonSerializer.Deserialize<DeployRecord>(File.ReadAllText(Path.Combine(vroot, "thornswood-deploy.json")))!;
        Assert.Equal(("build-21", Commit, "voice"), (rec.Name, rec.Commit, rec.Component));
        var log = s.Read(Path.Combine("data", $"deploy-{id}.log"));
        Assert.Contains("voice first", log);
        Assert.DoesNotContain("voice, which this agent does not apply yet", log);
    }

    [Fact]
    public async Task AVoiceThatKeepsAnsweringWithTheOldBuildIsPutBackAndTheGamemodeIsNotTouched()
    {
        var (a, gh, s, vc, vroot) = MakeWithVoice();
        VoiceRelease(gh, "build-22", "// new gamemode\n", "const BUILD = 'new-3'; // DEAD\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-22\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,failure");
        var why = (string)gh.Last(id)!["description"]!;
        Assert.StartsWith("voice: ", why);
        Assert.Equal("const BUILD = 'old-1';\n", File.ReadAllText(Path.Combine(vroot, "voice-server.js")));
        Assert.Equal("old-1", vc.RunningBuild);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.Contains("says build old-1, not the new-3 in the folder", s.Read(Path.Combine("data", $"deploy-{id}.log")));
    }

    [Fact]
    public async Task LiveVoiceGoesInWithAnApprovedPromotionToMain()
    {
        // #5610: until 9 Nov 2026 a Main Deployment left live voice as it was.
        var (a, gh, s, cfg) = MakeMain();
        var vroot = Temp();
        foreach (var (n, t) in OldVoice) File.WriteAllText(Path.Combine(vroot, n), t);
        var vc = new FakeAppControl(vroot);
        var venv = Config.DefaultMainVoice();
        venv.Root = vroot;
        venv.Store = cfg.Environments["main"].Store;
        venv.Watch = cfg.Environments["main"].Watch;
        venv.Health = "https://voice.test/health";
        venv.WaitSeconds = 1;
        vc.Start(venv);
        var server = gh.Other!;
        gh.Other = r => r.RequestUri!.Host == "voice.test" ? vc.Health(r) : server(r);
        a.Voices["main"] = new App(venv, new HttpClient(gh), vc) { Tick = TimeSpan.FromMilliseconds(5) };
        VoiceRelease(gh, "build-24", "// new gamemode\n", "const BUILD = 'new-5';\n");
        var id = Promoted(gh, "build-24", 57);
        await a.Pass("main", default);
        Assert.Equal("in_progress,success", string.Join(",", gh.States(id)));
        var desc = (string)gh.Last(id)!["description"]!;
        Assert.Contains("voice runs it too", desc);
        Assert.Contains("main runs gamemode blob", desc);
        Assert.Equal("const BUILD = 'new-5';\n", File.ReadAllText(Path.Combine(vroot, "voice-server.js")));
        Assert.Equal("new-5", vc.RunningBuild);
        Assert.Equal("the service's own key", File.ReadAllText(Path.Combine(vroot, "token-key.txt")));
        Assert.Equal("// new gamemode\n", s.Read("gamemode.js"));
    }

    [Fact]
    public async Task AReleaseWithVoiceOnABoxWithNoVoiceNamedLeavesItAlone()
    {
        var (a, gh, s, _, _) = Make();
        VoiceRelease(gh, "build-23", "// new gamemode\n", "const BUILD = 'new-4';\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-23\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.Contains("voice, which this agent does not apply yet; left alone", s.Read(Path.Combine("data", $"deploy-{id}.log")));
        Assert.DoesNotContain("voice.zip", gh.Downloaded);
    }

    // ---- the gamemode's tables (#5191) --------------------------------------

    static readonly Dictionary<string, string> OldTables = new() { ["DATA.json"] = "{\n\"a\":1\n}\n", ["WELLS.json"] = "[]\n" };

    /// <summary>A gamemode that reads its tables, as game/gamemode.js does from #5191.</summary>
    static string Reading(string name) => $"// {name}\nlog('{Tables.TreeSaid}' + t.tree);\n";

    [Fact]
    public async Task ATablesOnlyChangeIsReloadedAndHeldToItsTree()
    {
        var (a, gh, s, _, _) = Make();
        PutTables(s, OldTables);
        s.WriteGamemode(Reading("tables gamemode"));
        var oldTree = Tables.Tree(Path.Combine(s.Root, Tables.Dir));
        // The same gamemode.js the server runs: only a table changed.
        GamemodeRelease(gh, "build-1", Reading("tables gamemode"), new() { ["DATA.json"] = "{\n\"a\":2\n}\n", ["WELLS.json"] = "[]\n" });
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.Equal("{\n\"a\":2\n}\n", s.Read(Path.Combine(Tables.Dir, "DATA.json")));
        var newTree = Tables.Tree(Path.Combine(s.Root, Tables.Dir));
        Assert.NotEqual(oldTree, newTree);
        Assert.Contains($"with tables tree {newTree[..12]}", (string)gh.Last(id)!["description"]!);
        var log = s.Read(Path.Combine("data", $"deploy-{id}.log"));
        Assert.DoesNotContain($"gamemode tables are git tree {newTree}", log);
        Assert.Contains($"gamemode tables are git tree {newTree}", s.Read(Path.Combine("private", $"deploy-{id}.server.log")));
        var prevs = Directory.GetDirectories(s.Root, ".prev-*");
        Assert.Single(prevs);
        Assert.Equal("{\n\"a\":1\n}\n", File.ReadAllText(Path.Combine(prevs[0], Tables.Dir, "DATA.json")));
        Assert.Empty(Directory.GetDirectories(s.Root, ".agent-stage-*"));
        Assert.Equal(2 + 2, JsonSerializer.Deserialize<DeployRecord>(s.Read(Path.Combine("data", "thornswood-deploy.json")))!.Files);
    }

    [Fact]
    public async Task ATableThatStopsTheLoadIsPutBackWithTheOldTables()
    {
        var (a, gh, s, _, _) = Make();
        PutTables(s, OldTables);
        // The old gamemode reads tables too, so its load after the put-back
        // reads the folder, which has to be the old one by then.
        s.WriteGamemode(Reading("old tables gamemode"));
        var oldTree = Tables.Tree(Path.Combine(s.Root, Tables.Dir));
        GamemodeRelease(gh, "build-2", Reading("new gamemode"), new() { ["DATA.json"] = "BROKEN\n", ["WELLS.json"] = "[]\n" });
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-2\"}");
        await a.Pass("dev", default);
        var last = gh.Last(id)!;
        Assert.Equal("failure", (string)last["state"]!);
        Assert.Contains("previous gamemode is back", (string)last["description"]!);
        Assert.Equal(Reading("old tables gamemode"), s.Read("gamemode.js"));
        Assert.Equal(oldTree, Tables.Tree(Path.Combine(s.Root, Tables.Dir)));
        Assert.Empty(Directory.GetDirectories(s.Root, ".agent-stage-*"));
    }

    // ---- a deploy by tag says itself on GitHub (#8475) --------------------------

    [Fact]
    public async Task ADeployByTagMakesItsDeploymentAndSaysHowItWent()
    {
        var (a, gh, s, _, _) = Make();
        GamemodeRelease(gh, "build-30", "// rolled back\n");
        Assert.Equal("success", (await a.DeployTag("dev", "build-30", default)).State);
        Assert.Equal("// rolled back\n", s.Read("gamemode.js"));
        var asked = Assert.Single(gh.Made);
        Assert.Equal(("build-30", "deploy", "Dev", false, false, false, 0),
            ((string)asked["ref"]!, (string)asked["task"]!, (string)asked["environment"]!, (bool)asked["auto_merge"]!,
             (bool)asked["production_environment"]!, (bool)asked["transient_environment"]!, asked["required_contexts"]!.AsArray().Count));
        Assert.Equal("{\"by\":\"tag\",\"release\":\"build-30\"}", asked["payload"]!.ToJsonString());
        var id = (long)gh.Deps[0]["id"]!;
        Assert.Equal(new[] { "in_progress", "success" }, gh.States(id));
        var last = gh.Last(id)!;
        Assert.True((bool)last["auto_inactive"]!);
        Assert.EndsWith(".log", (string)last["log_url"]!);
        Assert.Equal("build-30", Agent.PayloadRelease(JsonDocument.Parse(gh.Deps[0]["payload"]!.ToJsonString()).RootElement));
    }

    [Fact]
    public async Task ADeployByTagThatFailsSaysSoOnItsDeployment()
    {
        var (a, gh, s, _, _) = Make();
        GamemodeRelease(gh, "build-31", "BROKEN gamemode\n");
        Assert.Equal("failure", (await a.DeployTag("dev", "build-31", default)).State);
        Assert.Equal(new[] { "in_progress", "failure" }, gh.States((long)gh.Deps[0]["id"]!));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    [Fact]
    public async Task NothingGoesInByTagWhenGitHubMakesNoDeployment()
    {
        var (a, gh, s, _, _) = Make();
        GamemodeRelease(gh, "build-32", "// never in\n");
        gh.MakeAnswer = HttpStatusCode.Forbidden;
        var outc = await a.DeployTag("dev", "build-32", default);
        Assert.Equal("error", outc.State);
        Assert.Contains("GitHub made no Deployment of build-32 to Dev", outc.Summary);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.DoesNotContain(gh.Downloaded, n => n == "gamemode.js");
    }

    [Theory]
    [InlineData("nowhere", "build-33", "does not look after nowhere")]
    [InlineData("dev", "v1.0", "is not a build-<...> Release tag")]
    public async Task ADeployByTagItWouldRefuseMakesNoDeployment(string env, string tag, string want)
    {
        var (a, gh, _, _, _) = Make();
        var outc = await a.DeployTag(env, tag, default);
        Assert.Equal("failure", outc.State);
        Assert.Contains(want, outc.Summary);
        Assert.Empty(gh.Made);
    }

    [Fact]
    public async Task TheServiceLeavesADeploymentByTagToTheVerbAnsweringIt()
    {
        var (a, gh, s, _, _) = Make();
        GamemodeRelease(gh, "build-34", "// merged\n");
        GamemodeRelease(gh, "build-35", "// by tag\n");
        var older = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-34\"}");
        // The gate's verb has made its Deployment and not yet said in_progress.
        var byTag = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-35\",\"by\":\"tag\"}");
        await a.Pass("dev", default);
        Assert.Empty(gh.States(byTag));
        Assert.Empty(gh.States(older));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        // A merge's Deployment after it is applied, and the two before it it stands for are marked so.
        GamemodeRelease(gh, "build-36", "// merged after\n");
        var newer = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-36\"}");
        await a.Pass("dev", default);
        Assert.Equal("success", (string)gh.Last(newer)!["state"]!);
        Assert.Equal(new[] { "inactive" }, gh.States(byTag));
        Assert.Equal(new[] { "inactive" }, gh.States(older));
        Assert.Equal("// merged after\n", s.Read("gamemode.js"));
    }

    [Theory]
    [InlineData("{\"release\":\"build-1\",\"by\":\"tag\"}", true)]
    [InlineData("\"{\\\"release\\\":\\\"build-1\\\",\\\"by\\\":\\\"tag\\\"}\"", true)]
    [InlineData("{\"release\":\"build-1\"}", false)]
    [InlineData("{\"release\":\"build-1\",\"by\":\"merge\"}", false)]
    [InlineData("\"not json\"", false)]
    [InlineData("null", false)]
    public void ADeploymentByTagIsToldByItsPayload(string payload, bool want) =>
        Assert.Equal(want, Agent.PayloadByTag(JsonDocument.Parse(payload).RootElement));

    [Fact]
    public async Task AReleaseFromBeforeTheTablesLeavesTheFolderAlone()
    {
        var (a, gh, s, _, _) = Make();
        PutTables(s, OldTables);
        var tree = Tables.Tree(Path.Combine(s.Root, Tables.Dir));
        GamemodeRelease(gh, "build-0", "// a gamemode with its tables inside\n");
        Assert.Equal("success", (await a.DeployTag("dev", "build-0", default)).State);
        Assert.Equal(tree, Tables.Tree(Path.Combine(s.Root, Tables.Dir)));
    }

    [Fact]
    public async Task ARollBackAcrossTheTablesLoadsTheOldGamemodeBesideTheFolder()
    {
        var (a, gh, s, _, _) = Make();
        GamemodeRelease(gh, "build-20", "// a gamemode with its tables inside\n");
        GamemodeRelease(gh, "build-21", Reading("tables gamemode"), OldTables);
        Assert.Equal("success", (await a.DeployTag("dev", "build-21", default)).State);
        Assert.True(Directory.Exists(Path.Combine(s.Root, Tables.Dir)));
        // Back to a Release from before #5191: it logs no tree and is not held to one.
        var back = await a.DeployTag("dev", "build-20", default);
        Assert.Equal("success", back.State);
        Assert.Equal("// a gamemode with its tables inside\n", s.Read("gamemode.js"));
    }

    [Fact]
    public async Task APutBackToAGamemodeFromBeforeTheTablesIsNotHeldToTheFolder()
    {
        var (a, gh, s, _, _) = Make();
        // A gamemode from before #5191 runs beside a folder a later one left.
        PutTables(s, OldTables);
        var tree = Tables.Tree(Path.Combine(s.Root, Tables.Dir));
        GamemodeRelease(gh, "build-22", Reading("new gamemode"), new() { ["DATA.json"] = "BROKEN\n" });
        var outc = await a.DeployTag("dev", "build-22", default);
        Assert.True(outc.State == "failure", outc.State + ": " + outc.Summary + "\n" + string.Join("\n", said));
        Assert.Contains("previous gamemode is back", outc.Summary);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.Equal(tree, Tables.Tree(Path.Combine(s.Root, Tables.Dir)));
    }

    [Fact]
    public void AGamemodeReadsTablesOnlyWhenItNamesThem()
    {
        var dir = Temp();
        var gm = Path.Combine(dir, "gamemode.js");
        File.WriteAllText(gm, "// a gamemode with its tables inside\n");
        Assert.False(Tables.Reads(gm));
        File.WriteAllText(gm, Reading("tables gamemode"));
        Assert.True(Tables.Reads(gm));
        Assert.False(Tables.Reads(Path.Combine(dir, "none.js")));
    }

    [Theory]
    [InlineData("sub/DATA.json")]
    [InlineData("../DATA.json")]
    [InlineData("data.json")]
    [InlineData("DATA.js")]
    public void ATablesZipWithAnythingButTablesIsRefused(string name)
    {
        var zip = Path.Combine(Temp(), Tables.Zip);
        File.WriteAllBytes(zip, TablesZip(new() { [name] = "{}" }));
        var e = Assert.Throws<InvalidDataException>(() => Tables.Expand(zip, Path.Combine(Temp(), "out")));
        Assert.Contains("not a table named like its constant", e.Message);
    }

    [Fact]
    public void TablesTreeIsGitsTreeId()
    {
        var dir = Temp();
        var t = Path.Combine(dir, Tables.Dir);
        Directory.CreateDirectory(t);
        File.WriteAllText(Path.Combine(t, "B_TABLE.json"), "[1]\n");
        File.WriteAllText(Path.Combine(t, "A.json"), "{}\n");
        File.WriteAllText(Path.Combine(t, "notes.txt"), "not a table\n");
        string Git(params string[] args)
        {
            var psi = new ProcessStartInfo("git", args) { RedirectStandardOutput = true, WorkingDirectory = dir };
            using var proc = Process.Start(psi)!;
            var o = proc.StandardOutput.ReadToEnd().Trim();
            proc.WaitForExit();
            return o;
        }
        string want;
        try
        {
            Git("init", "-q");
            Git("add", "--", Path.Combine(Tables.Dir, "A.json"), Path.Combine(Tables.Dir, "B_TABLE.json"));
            want = Git("write-tree", "--prefix=" + Tables.Dir + "/");
        }
        catch (System.ComponentModel.Win32Exception) { return; } // no git here
        Assert.Equal(want, Tables.Tree(t));
        Assert.Equal("", Tables.Tree(Path.Combine(dir, "none")));
        // An empty folder is git's empty tree, the id the gamemode works out for one too.
        var empty = Path.Combine(dir, "empty");
        Directory.CreateDirectory(empty);
        Assert.Equal("4b825dc642cb6eb9a060e54bf8d69288fbee4904", Tables.Tree(empty));
    }

    [Fact]
    public async Task TheGateVerbDeploysATagAndRollsBackToTheOneBefore()
    {
        var (a, gh, s, _, _) = Make();
        GamemodeRelease(gh, "build-1", "// first\n");
        GamemodeRelease(gh, "build-2", "// second\n");
        Assert.Equal("success", (await a.DeployTag("dev", "build-2", default)).State);
        Assert.Equal("// second\n", s.Read("gamemode.js"));
        // A rollback is the Release before, deployed the same way.
        Assert.Equal("success", (await a.DeployTag("dev", "build-1", default)).State);
        Assert.Equal("// first\n", s.Read("gamemode.js"));
        Assert.Equal("build-1", JsonSerializer.Deserialize<DeployRecord>(s.Read(Path.Combine("data", "thornswood-deploy.json")))!.Name);
        Assert.Equal(2, Directory.GetFiles(Path.Combine(s.Root, "data"), "deploy-build-*.log").Length);
        Assert.Equal("failure", (await a.DeployTag("main", "build-1", default)).State);
    }

    [Fact]
    public async Task AGamemodeThatDoesNotLoadIsPutBack()
    {
        var (a, gh, s, _, _) = Make();
        GamemodeRelease(gh, "build-2", "BROKEN gamemode\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-2\"}");
        await a.Pass("dev", default);
        var last = gh.Last(id)!;
        // A state other than failure prints the deploy log (#5373).
        HasStates(gh, s, id, "failure", last: true);
        Assert.Contains("previous gamemode is back", (string)last["description"]!);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        // The served log holds the agent's own lines and says where the
        // server's are; the server's lines, address and all, are kept in the
        // private folder, which nothing serves (#5268).
        var log = s.Read(Path.Combine("data", $"deploy-{id}.log"));
        Assert.DoesNotContain("10.1.2.3", log);
        Assert.DoesNotContain("SyntaxError", log);
        Assert.DoesNotContain(FakeServer.EngineSays, log);
        Assert.Contains($"server.log while the new gamemode loaded: 1 line, kept on the box in the server's private folder as deploy-{id}.server.log, not here (Get-Logs brings it)", log);
        Assert.Contains("server.log since the new gamemode went in, last lines: 2 lines, kept on the box", log);
        Assert.Contains("server.log while the old gamemode loaded again: 2 lines, kept on the box", log);
        var kept = s.Read(Path.Combine("private", $"deploy-{id}.server.log"));
        Assert.Contains("--- server.log while the new gamemode loaded ---\r\n  " + FakeServer.EngineSays + "\r\n", kept);
        Assert.Contains("--- server.log since the new gamemode went in, last lines ---\r\n  SyntaxError: Unexpected token at 10.1.2.3:7787\r\n", kept);
        Assert.Contains("--- server.log while the old gamemode loaded again ---", kept);
        Assert.False(File.Exists(Path.Combine(s.Root, "data", $"deploy-{id}.server.log")), "the server's lines went into the served folder");
        Assert.False(File.Exists(Path.Combine(s.Root, "data", "thornswood-deploy.json")), "a record was written for a deploy that did not take");
    }

    /// <summary>The private folder keeps the newest ten deploys' quotes, as
    /// the data folder keeps the newest ten logs, and leaves every other file
    /// in it alone (#5268).</summary>
    [Fact]
    public void TheServersLinesAreKeptForTheNewestTenDeploys()
    {
        var root = Directory.CreateTempSubdirectory("tw-quotes-").FullName;
        using var http = new HttpClient();
        var srv = new Server(new EnvConfig { Root = root }, http);
        var at = Path.Combine(root, "private");
        Directory.CreateDirectory(at);
        File.WriteAllText(Path.Combine(at, "door.log"), "the door\r\n");
        File.WriteAllText(Path.Combine(at, "deploy-x.log"), "not a quote\r\n");
        for (var i = 0; i < 12; i++)
        {
            Assert.Equal("", Records.PublishQuotes(srv, $"7{i:00}", [$"line {i}"]));
            File.SetLastWriteTimeUtc(Path.Combine(at, $"deploy-7{i:00}.server.log"), DateTime.UtcNow.AddMinutes(i - 20));
        }
        var left = Directory.GetFiles(at).Select(Path.GetFileName).Order(StringComparer.Ordinal).ToList();
        Assert.Equal(["deploy-702.server.log", "deploy-703.server.log", "deploy-704.server.log", "deploy-705.server.log", "deploy-706.server.log",
            "deploy-707.server.log", "deploy-708.server.log", "deploy-709.server.log", "deploy-710.server.log", "deploy-711.server.log",
            "deploy-x.log", "door.log"], left);
        Assert.Equal("line 11\r\n", File.ReadAllText(Path.Combine(at, "deploy-711.server.log")));
        // Nothing quoted writes nothing.
        Assert.Equal("", Records.PublishQuotes(srv, "800", []));
        Assert.False(File.Exists(Path.Combine(at, "deploy-800.server.log")));
        // An id that would make a path, not a file name, keeps nothing and says so.
        var outside = Path.Combine(root, "outside");
        Assert.NotEqual("", Records.PublishQuotes(srv, "1/../../outside", ["line"]));
        Assert.NotEqual("", Records.PublishQuotes(srv, outside, ["line"]));
        Assert.DoesNotContain(Directory.GetFiles(root, "*.server.log", SearchOption.AllDirectories), f => Path.GetDirectoryName(f) != at);
        Directory.Delete(root, true);
    }

    // The cause of AFailedHealthCheckPutsTheOldOneBack failing now and then on
    // the Windows gate (1 Nov, "could not put the new gamemode.js in place"):
    // the stand-in engine reads gamemode.js every 5 ms, sharing delete as the
    // real one does, and the swap was MoveFileEx, which Windows refuses while
    // any handle is open on the file it replaces (#2727).
    [Fact]
    public void AFileIsReplacedWhileAReaderSharingDeleteHoldsTheOldOne()
    {
        var d = Temp();
        var to = Path.Combine(d, "gamemode.js");
        var from = Path.Combine(d, "gamemode.js.new");
        File.WriteAllText(to, "// old\n");
        File.WriteAllText(from, "// new\n");
        using (var reader = Thornswood.DeployAgent.Files.OpenShared(to))
        {
            if (OperatingSystem.IsWindows())
                Assert.True(Record.Exception(() => File.Move(from, to, true)) is UnauthorizedAccessException or IOException, "MoveFileEx replaced a file a reader held open");
            Thornswood.DeployAgent.Files.Into(from, to);
            using var r = new StreamReader(reader);
            Assert.Equal("// old\n", r.ReadToEnd());
        }
        Assert.Equal("// new\n", File.ReadAllText(to));
        Assert.False(File.Exists(from));
        // A handle that does not share delete still refuses it, and nothing moves.
        File.WriteAllText(from, "// newer\n");
        using (new FileStream(to, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
            if (OperatingSystem.IsWindows()) Assert.Throws<IOException>(() => Thornswood.DeployAgent.Files.Into(from, to));
        if (OperatingSystem.IsWindows()) Assert.Equal("// new\n", File.ReadAllText(to));
    }

    [Fact]
    public async Task AFailedHealthCheckPutsTheOldOneBack()
    {
        var (a, gh, s, server, _) = Make();
        GamemodeRelease(gh, "build-3", "// new but sick\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-3\"}");
        // Healthy for the check before, sick while the new gamemode is in.
        s.SickWhen = () => Encoding.UTF8.GetString(Thornswood.DeployAgent.Files.ReadShared(Path.Combine(s.Root, "gamemode.js"))).Contains("sick");
        server.Tick = TimeSpan.FromMilliseconds(20);
        await a.Pass("dev", default);
        var last = gh.Last(id)!;
        // A state other than failure prints the deploy log (#5373).
        HasStates(gh, s, id, "failure", last: true);
        Assert.Contains("health check failed", (string)last["description"]!);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    [Theory]
    [InlineData("live port", "{\"release\":\"build-1\"}", Commit, 7777, false, false, "which is the live server")]
    [InlineData("commit differs", "{\"release\":\"build-1\"}", "ffffffffffffffffffffffffffffffffffffffff", 7787, false, false, "the Release is commit")]
    [InlineData("no release", "{\"release\":\"build-9\"}", Commit, 7787, false, false, "no published Release build-9")]
    [InlineData("not a build tag", "{\"release\":\"v1.2.3\"}", Commit, 7787, false, false, "not a build-")]
    [InlineData("manifest changed after signing", "{\"release\":\"build-1\"}", Commit, 7787, true, false, "the signature does not hold")]
    [InlineData("server not running", "{\"release\":\"build-1\"}", Commit, 7787, false, true, "reloads a running server only")]
    [InlineData("payload as a string", "\"{\\\"release\\\":\\\"build-9\\\"}\"", Commit, 7787, false, false, "no published Release build-9")]
    [InlineData("no payload", "{}", Commit, 7787, false, false, "no payload naming a Release")]
    public async Task Refusals(string name, string payload, string sha, int port, bool tamper, bool sick, string want)
    {
        _ = name;
        var (a, gh, s, _, _) = Make(port);
        GamemodeRelease(gh, "build-1", "// new gamemode\n");
        if (tamper)
        {
            var asset = gh.Releases["build-1"]["assets"]!.AsArray().First(x => (string)x!["name"]! == "manifest.json")!;
            var text = Encoding.UTF8.GetString(gh.Files[(long)asset["id"]!]);
            gh.Replace("build-1", "manifest.json", B(text.Replace("\"schema\":1", "\"schema\":1 ")));
        }
        if (sick) s.Healthy = false;
        var id = gh.AddDeployment("Dev", sha, payload);
        await a.Pass("dev", default);
        var last = gh.Last(id)!;
        Assert.Equal("failure", (string)last["state"]!);
        Assert.Contains(want, (string)last["description"]!);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    [Fact]
    public async Task OnlyTheNewestIsAppliedAndOtherEnvironmentsAreLeftAlone()
    {
        var (a, gh, _, _, _) = Make();
        GamemodeRelease(gh, "build-1", "// new gamemode\n");
        var record = gh.AddDeployment("Dev server", Commit, "{}");
        var older = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        var newest = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        Assert.Equal("inactive", string.Join(",", gh.States(older)));
        Assert.Equal("in_progress,success", string.Join(",", gh.States(newest)));
        Assert.Empty(gh.States(record));
    }

    // Record-Deployment.ps1 wrote Deployments to Dev with a success straight
    // away (#5179 retired it). The newest of them is not applied again, and
    // the unapplied older ones under it are left as they are.
    [Fact]
    public async Task AnOldRecordWithASuccessIsNotAppliedAgain()
    {
        var (a, gh, s, _, _) = Make();
        GamemodeRelease(gh, "build-1", "// new gamemode\n");
        var before = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        var record = gh.AddDeployment("Dev", Commit, "{}");
        lock (gh.StatusesById) gh.StatusesById[record] = new() { new JsonObject { ["state"] = "success", ["description"] = "Live on the dev feed" } };
        await a.Pass("dev", default);
        Assert.Equal("success", string.Join(",", gh.States(record)));
        Assert.Empty(gh.States(before));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    [Fact]
    public async Task ADeploymentCutShortIsMarkedError()
    {
        var (a, gh, s, _, cfg) = Make();
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        var state = Path.Combine(cfg.Home, "state", "working.json");
        Directory.CreateDirectory(Path.GetDirectoryName(state)!);
        File.WriteAllText(state, $"{{\"Deployment\":\"{id}\",\"Env\":\"dev\",\"Started\":\"then\"}}");
        // And the record an environment's own loop keeps (Run, #5190).
        var id2 = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-2\"}");
        var state2 = Path.Combine(cfg.Home, "state", "working-dev.json");
        File.WriteAllText(state2, $"{{\"Deployment\":\"{id2}\",\"Env\":\"dev\",\"Started\":\"then\"}}");
        await a.Start(default);
        HasStates(gh, s, id, "error", last: true);
        HasStates(gh, s, id2, "error", last: true);
        Assert.False(File.Exists(state));
        Assert.False(File.Exists(state2));
    }

    // ---- the agent told to stop part way through a Deployment (#10700) -------------

    static string[] Notes(Config cfg) => Directory.GetFiles(Path.Combine(cfg.Home, "state"), "working*.json");

    [Theory]
    [InlineData("", "success")]
    [InlineData("WONTSTART", "failure")]
    public async Task AStopWhileANewServerBuildStartsStillEndsTheSwapAndAnswersItsDeployment(string engine, string state)
    {
        var (a, gh, s, server, cfg) = Make();
        var (oldFiles, oldRec) = Build(ForkA);
        Install(s, oldFiles, oldRec);
        var (newFiles, newRec) = Build(ForkB, engineExtra: engine);
        PinRelease(gh, "build-40", "// gamemode for B\n", newFiles, newRec);
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-40\"}");
        using var stop = new CancellationTokenSource();
        ((FakeControl)server.Control).OnStart = stop.Cancel;
        await a.Pass("dev", stop.Token);
        Assert.True(stop.IsCancellationRequested);
        HasStates(gh, s, id, "in_progress," + state);
        var ok = state == "success";
        Assert.Equal(ok ? newRec : oldRec, File.ReadAllBytes(Path.Combine(s.Root, "server-build.json")));
        Assert.Equal(ok ? "// gamemode for B\n" : "// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.True(s.Running);
        Assert.Equal(RestartNotice.Back, (string?)Notice(cfg, "dev")["state"]);
        Assert.Empty(Notes(cfg));
    }

    [Fact]
    public async Task AStopAsAReloadIsCheckedKeepsTheGamemodeThatLoaded()
    {
        var (a, gh, s, _, cfg) = Make();
        GamemodeRelease(gh, "build-41", "// new gamemode\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-41\"}");
        using var stop = new CancellationTokenSource();
        // The health question that comes after the load, not the one before it.
        s.SickWhen = () => { if (s.Read("gamemode.js") == "// new gamemode\n") stop.Cancel(); return false; };
        await a.Pass("dev", stop.Token);
        Assert.True(stop.IsCancellationRequested);
        HasStates(gh, s, id, "in_progress,success");
        Assert.Equal("// new gamemode\n", s.Read("gamemode.js"));
        Assert.Empty(Notes(cfg));
    }

    [Fact]
    public async Task AStopBeforeTheSwapTouchesNothingAndTheNextStartAnswersTheDeployment()
    {
        var (a, gh, s, server, cfg) = Make();
        var (oldFiles, oldRec) = Build(ForkA);
        Install(s, oldFiles, oldRec);
        var (newFiles, newRec) = Build(ForkB);
        PinRelease(gh, "build-42", "// gamemode for B\n", newFiles, newRec);
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-42\"}");
        using var stop = new CancellationTokenSource();
        server.Wait = (_, _) => { stop.Cancel(); return Task.FromCanceled(stop.Token); };
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => a.Pass("dev", stop.Token));
        var ctl = (FakeControl)server.Control;
        Assert.Equal((0, 0), (ctl.Stops, ctl.Starts));
        Assert.Equal(oldRec, File.ReadAllBytes(Path.Combine(s.Root, "server-build.json")));
        HasStates(gh, s, id, "in_progress");
        Assert.Single(Notes(cfg));
        await a.Start(default);
        HasStates(gh, s, id, "in_progress,error");
        Assert.Empty(Notes(cfg));
    }

    // ---- after a dev Deployment: the parity check ---------------------------------

    const string Review1 = "REVIEW  firewall Thornswood Dev UDP: expected allow 7787, found missing";
    const string Review2 = "REVIEW  service Thornswood Voice: expected running on 10.1.2.3, found stopped";

    (Agent a, FakeGitHub gh, FakeServer s, FakeGate gate) MakeAfter()
    {
        var (a, gh, s, _, _) = Make();
        var gate = new FakeGate();
        a.Gate = gate;
        a.IssuesGh = new GitHub(FakeGitHub.Api, "O/R", new StaticToken("issues"), new HttpClient(gh));
        GamemodeRelease(gh, "build-1", "// new gamemode\n");
        return (a, gh, s, gate);
    }

    // The order and every plugin go in with the Release (#9605), so the gate
    // is asked for the parity check and nothing else.
    [Fact]
    public async Task ADevDeploymentAsksTheGateOnlyForTheParityCheckAndListsEveryRowOnOneIssue()
    {
        var (a, gh, s, gate) = MakeAfter();
        gate.Answers["Check-ProdParity"] = new GateRun(0, ["main at " + Commit, Review1, Review2, "40 rows, 2 to review"]);
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.Equal(["Check-ProdParity"], gate.Asked);
        Assert.Empty(gh.Compared);
        var filed = Assert.Single(gh.Issues);
        Assert.Equal(Agent.ParityTitle, (string)filed["title"]!);
        var text = (string)filed["body"]!;
        Assert.Contains("\n- firewall Thornswood Dev UDP: expected allow 7787, found missing\n- service Thornswood Voice: expected running on <address>, found stopped\n", text);
        Assert.Contains("Done when", text);
        Assert.Equal(["parity"], gh.Labels);
        var log = File.ReadAllText(Path.Combine(s.Root, "data", $"deploy-{id}.log"));
        Assert.Contains("parity: opened its issue", log);
        Assert.DoesNotContain("10.1.2.3", log);
    }

    [Fact]
    public async Task TheParityIssueFollowsTheRowsAndClosesWithItsOutputWhenNoneIsLeft()
    {
        var (a, gh, s, gate) = MakeAfter();
        // Another parity issue is not this one's to touch.
        gh.Issues.Add(new JsonObject { ["number"] = 7, ["title"] = "Parity: something a person filed", ["body"] = "x", ["state"] = "open", ["labels"] = new JsonArray("parity") });
        async Task<string> Deploy(params string[] rows)
        {
            gate.Answers["Check-ProdParity"] = new GateRun(0, [.. rows, "40 rows"]);
            var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
            await a.Pass("dev", default);
            HasStates(gh, s, id, "in_progress,success");
            return File.ReadAllText(Path.Combine(s.Root, "data", $"deploy-{id}.log"));
        }
        await Deploy(Review1, Review2);
        var one = Assert.Single(gh.Issues.Skip(1));
        var first = (string)one["body"]!;
        Assert.Contains("lists the same rows already", await Deploy(Review1, Review2));
        Assert.Equal(first, (string)one["body"]!);
        Assert.Contains("lists these rows now", await Deploy(Review2));
        Assert.DoesNotContain("firewall", (string)one["body"]!);
        Assert.Empty(gh.IssueComments);
        Assert.Contains("no row is left", await Deploy());
        Assert.Equal("closed", (string)one["state"]!);
        Assert.Equal("completed", (string)one["state_reason"]!);
        // box-step.yml opens again a box step closed with no such comment.
        Assert.StartsWith($"{(int)one["number"]!} open: Box step output: Check-ProdParity", Assert.Single(gh.IssueComments));
        // None left and none open: nothing is written; a new row opens a new one.
        await Deploy();
        Assert.Equal(2, gh.Issues.Count);
        await Deploy(Review1);
        Assert.Equal(3, gh.Issues.Count);
        Assert.Equal("open", (string)gh.Issues[0]["state"]!);
    }

    [Fact]
    public async Task ParityRowsThatCannotBeFiledLeaveTheDeploymentASuccess()
    {
        var (a, gh, s, gate) = MakeAfter();
        gh.IssueAnswer = HttpStatusCode.Forbidden;
        gate.Answers["Check-ProdParity"] = new GateRun(0, [Review1]);
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.Empty(gh.Compared);
        Assert.Equal(["Check-ProdParity"], gate.Asked);
        Assert.Contains("parity: ITS ISSUE WAS NOT PUT RIGHT", File.ReadAllText(Path.Combine(s.Root, "data", $"deploy-{id}.log")));
    }

    [Fact]
    public async Task AParityCheckThatFailsFilesNothing()
    {
        var (a, gh, s, gate) = MakeAfter();
        gate.Answers["Check-ProdParity"] = new GateRun(1, ["collecting from the VPS failed; nothing compared", Review1]);
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.Empty(gh.Issues);
        Assert.Empty(gh.Labels);
    }

    /// <summary>A broker on a pipe of its own: reads one request, answers with
    /// the lines given, and hands back the request it read.</summary>
    static async Task<string> Broker(string name, string[] answer)
    {
        using var srv = new System.IO.Pipes.NamedPipeServerStream(name, System.IO.Pipes.PipeDirection.InOut, 1, System.IO.Pipes.PipeTransmissionMode.Byte, System.IO.Pipes.PipeOptions.Asynchronous);
        await srv.WaitForConnectionAsync();
        var enc = new UTF8Encoding(false);
        using var r = new StreamReader(srv, enc, false, 4096, true);
        using var w = new StreamWriter(srv, enc, 4096, true) { NewLine = "\n", AutoFlush = true };
        var req = await r.ReadLineAsync() ?? "";
        foreach (var l in answer) await w.WriteLineAsync(l);
        return req;
    }

    [Fact]
    public async Task TheGatePipeSendsTheLineAndReadsTheVerbsLinesAndCode()
    {
        var name = "tw-gate-test-" + Guid.NewGuid().ToString("N")[..8];
        var broker = Broker(name, ["| gate run 1: Check-ProdParity", "| main at " + Commit, "@FILE report.json AAAA", "@FILEEND report.json 00", "| " + Review1, "@END 2"]);
        var logged = new List<string>();
        var run = await new GatePipe(name).Run("Check-ProdParity", TimeSpan.FromSeconds(10), logged.Add, default);
        Assert.Equal("LINE " + Convert.ToBase64String(Encoding.UTF8.GetBytes("Check-ProdParity")), await broker);
        Assert.Equal(2, run.Code);
        Assert.Equal(["gate run 1: Check-ProdParity", "main at " + Commit, Review1], run.Lines);
        Assert.Equal(3, logged.Count);
    }

    [Fact]
    public async Task ABrokerThatGoesAwayOrIsNotThereIsCode65()
    {
        var name = "tw-gate-test-" + Guid.NewGuid().ToString("N")[..8];
        var broker = Broker(name, ["| gate run 1: Check-ProdParity"]);
        var run = await new GatePipe(name).Run("Check-ProdParity", TimeSpan.FromSeconds(10), _ => { }, default);
        await broker;
        Assert.Equal(65, run.Code);
        Assert.Contains("went away", run.Lines[^1]);
        var none = await new GatePipe(name + "-none").Run("Check-ProdParity", TimeSpan.FromMilliseconds(200), _ => { }, default);
        Assert.Equal(65, none.Code);
        Assert.Contains("did not take the request", Assert.Single(none.Lines));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task SelfUpdate(bool badSignature)
    {
        var (_, gh, _, server, cfg) = Make();
        var exe = Path.Combine(cfg.Home, "thornswood-agent.exe");
        File.WriteAllText(exe, "old program");
        var a = new Agent(cfg, new GitHub(FakeGitHub.Api, "O/R", new StaticToken("t"), new HttpClient(gh)), new FakeVerifier(badSignature),
            new() { ["dev"] = server }, "1.0.0", exe, _ => { });
        foreach (var v in new[] { "0.9.9", "1.0.2", "1.0.1" })
            gh.AddRelease("agent-v" + v, ReleaseFiles("agent-v" + v, Commit, v, new() { ["agent"] = new() { ["thornswood-agent.exe"] = B("program " + v) } }));
        if (badSignature)
        {
            await Assert.ThrowsAsync<InvalidDataException>(() => a.SelfUpdate(default));
            Assert.Equal("old program", File.ReadAllText(exe));
            return;
        }
        await Assert.ThrowsAsync<RestartException>(() => a.SelfUpdate(default));
        Assert.Equal("program 1.0.2", File.ReadAllText(exe));
        Assert.Equal("old program", File.ReadAllText(exe + ".old"));
        await a.Start(default);
        Assert.False(File.Exists(exe + ".old"), "the old program was not removed at the next start");
    }

    [Fact]
    public async Task ANewerTagWithNoPublishedReleaseLeavesTheAgentAsItIs()
    {
        var (_, gh, _, server, cfg) = Make();
        var exe = Path.Combine(cfg.Home, "thornswood-agent.exe");
        File.WriteAllText(exe, "old program");
        gh.AddRelease("agent-v1.0.1", ReleaseFiles("agent-v1.0.1", Commit, "1.0.1", new() { ["agent"] = new() { ["thornswood-agent.exe"] = B("program 1.0.1") } }));
        gh.BareTags.Add("agent-v1.0.2");
        var lines = new List<string>();
        var a = new Agent(cfg, new GitHub(FakeGitHub.Api, "O/R", new StaticToken("t"), new HttpClient(gh)), new FakeVerifier(),
            new() { ["dev"] = server }, "1.0.0", exe, lines.Add);
        await a.SelfUpdate(default);
        Assert.Equal("old program", File.ReadAllText(exe));
        Assert.Contains(lines, l => l.Contains("agent-v1.0.2 has no published Release"));
    }

    // ---- the service's end ---------------------------------------------------

    [Theory]
    [InlineData("update", 3)]
    [InlineData("failure", 1)]
    [InlineData("loop ended", 1)]
    public async Task WorkThatEndsByItselfStopsTheServiceWithoutWaitingOnItself(string how, int code)
    {
        Func<CancellationToken, Task> run = how switch
        {
            "update" => _ => throw new RestartException(),
            "failure" => _ => throw new InvalidOperationException("broken"),
            _ => _ => Task.CompletedTask,
        };
        var life = new Lifetime(run, _ => { });
        var stopped = new TaskCompletionSource<(int, int)>(TaskCreationOptions.RunContinuationsAsynchronously);
        // What AgentService does: the end calls ServiceBase.Stop(), which runs
        // OnStop on the same thread, and OnStop waits for the work.
        var ended = life.Start(c => stopped.SetResult((c, life.StopAndWait(() => { }))));
        var first = await Task.WhenAny(stopped.Task, Task.Delay(TimeSpan.FromSeconds(30)));
        Assert.True(first == stopped.Task, "the stop waited on the work that asked for it");
        Assert.Equal((code, code), await stopped.Task);
        await ended;
    }

    [Fact]
    public async Task AStopThatWasAskedForEndsWithZeroAndIsNotReportedAsAnEnd()
    {
        var life = new Lifetime(ct => Task.Delay(Timeout.Infinite, ct), _ => { });
        var called = false;
        var ended = life.Start(_ => called = true);
        Assert.Equal(0, life.StopAndWait(() => { }));
        await ended;
        Assert.False(called);
    }

    [Fact]
    public async Task ALocalBuildNeverUpdatesItself()
    {
        var (_, gh, _, server, cfg) = Make();
        gh.AddRelease("agent-v9.0.0", ReleaseFiles("agent-v9.0.0", Commit, "9.0.0", new() { ["agent"] = new() { ["thornswood-agent.exe"] = B("x") } }));
        var a = new Agent(cfg, new GitHub(FakeGitHub.Api, "O/R", new StaticToken("t"), new HttpClient(gh)), new FakeVerifier(),
            new() { ["dev"] = server }, "0.0.0", Path.Combine(cfg.Home, "x.exe"), _ => { });
        await a.SelfUpdate(default);
    }

    [Fact]
    public void GamemodeBlobIsGitsBlobId()
    {
        var dir = Temp();
        var p = Path.Combine(dir, "gamemode.js");
        File.WriteAllText(p, "a\nb\n");
        string want;
        try
        {
            var psi = new ProcessStartInfo("git", ["hash-object", p]) { RedirectStandardOutput = true };
            using var proc = Process.Start(psi)!;
            want = proc.StandardOutput.ReadToEnd().Trim();
            proc.WaitForExit();
        }
        catch (System.ComponentModel.Win32Exception) { return; } // no git here
        File.WriteAllText(p, "a\r\nb\r\n");
        Assert.Equal(want, Thornswood.DeployAgent.Files.GamemodeBlob(p));
    }

    // The engine last polled a stopped, part-swapped server. Hold the next
    // poll until the old build has started and the next release marked the log.
    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public void TheFirstPollAfterARestartReportsOnlyTheNextChange(bool sameBytes, bool changeAlreadyIn)
    {
        using var s = new FakeServer(7787, manualPoll: true);
        var path = Path.Combine(s.Root, "gamemode.js");
        var restored = s.Read("gamemode.js");
        s.Running = false;
        File.WriteAllText(path, "// interrupted swap\n");
        s.Poll();

        File.WriteAllText(path, restored);
        var log = new ServerLog(s.Root);
        log.Mark();
        s.Start();
        Assert.Equal("", log.AwaitLoad(Files.GamemodeBlob(path), "", TimeSpan.Zero, TimeSpan.Zero).why);
        log.Mark();
        if (!changeAlreadyIn)
        {
            s.Poll();
            Assert.Empty(log.Lines());
        }

        // A tables-only release touches the same file. A replacement can
        // also have the old timestamp and different bytes. Either change
        // may arrive before the first poll, so it cannot simply be skipped.
        var stamp = File.GetLastWriteTimeUtc(path);
        if (!sameBytes) File.WriteAllText(path, "// next release\n");
        File.SetLastWriteTimeUtc(path, sameBytes ? stamp.AddMinutes(1) : stamp);
        s.Poll();
        Assert.Equal("", log.AwaitLoad(Files.GamemodeBlob(path), "", TimeSpan.Zero, TimeSpan.Zero).why);
        s.Poll();
        Assert.Empty(log.Lines());
    }

    [Fact]
    public void ServerLogFollowsARoll()
    {
        var dir = Temp();
        var log = Path.Combine(dir, "server.log");
        File.WriteAllText(log, "before\n");
        var sl = new ServerLog(dir);
        sl.Mark();
        File.AppendAllText(log, "one\ntw");
        Assert.Equal("one", string.Join("|", sl.Lines()));
        File.AppendAllText(log, "o\nthree\n");
        File.Move(log, log + ".20261101");
        File.WriteAllText(log, "four\n");
        Assert.Equal("two|three|four", string.Join("|", sl.Lines()));
    }

    [Fact]
    public void TheTurnIsWaitedForAndRefusedInTime()
    {
        var dir = Temp();
        var held = Turn.Take(dir, "the nightly backup", TimeSpan.FromSeconds(1), _ => { });
        var told = "";
        var e = Assert.Throws<TimeoutException>(() => Turn.Take(dir, "agent", TimeSpan.FromMilliseconds(50), s => told = s));
        Assert.Contains("the nightly backup", e.Message);
        Assert.Contains("the nightly backup", told);
        held.Dispose();
        Turn.Take(dir, "agent", TimeSpan.FromSeconds(1), _ => { }).Dispose();
    }

    [Theory]
    [InlineData(false, "{\"repositories\":[\"R\"],\"permissions\":{\"contents\":\"read\",\"deployments\":\"write\"}}")]
    [InlineData(true, "{\"repositories\":[\"R\"],\"permissions\":{\"actions\":\"read\",\"contents\":\"read\",\"deployments\":\"write\"}}")]
    public async Task AppTokensAskForOnlyWhatTheAgentNeeds(bool approvals, string want)
    {
        using var key = RSA.Create(2048);
        var state = Temp();
        File.WriteAllText(Path.Combine(state, "key.pem"), key.ExportRSAPrivateKeyPem());
        File.WriteAllText(Path.Combine(state, "app.json"), "{\"id\":42,\"slug\":\"box-admin\"}");
        string asked = "";
        var calls = 0;
        var problems = new List<string>();
        var handler = new Stub(async r =>
        {
            var parts = r.Headers.Authorization!.Parameter!.Split('.');
            static byte[] Un(string s) => Convert.FromBase64String(s.Replace('-', '+').Replace('_', '/').PadRight((s.Length + 3) / 4 * 4, '='));
            var claims = Encoding.UTF8.GetString(Un(parts[1]));
            if (!claims.Contains("\"iss\":\"42\"")) problems.Add("claims " + claims);
            if (!key.VerifyData(Encoding.ASCII.GetBytes(parts[0] + "." + parts[1]), Un(parts[2]), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1)) problems.Add("signature");
            switch (r.RequestUri!.AbsolutePath)
            {
                case "/repos/O/R/installation":
                    return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{\"id\":7}") };
                case "/app/installations/7/access_tokens":
                    calls++;
                    asked = await r.Content!.ReadAsStringAsync();
                    return new HttpResponseMessage(HttpStatusCode.Created) { Content = new StringContent($"{{\"token\":\"tok\",\"expires_at\":\"{DateTime.UtcNow.AddHours(1):yyyy-MM-ddTHH:mm:ssZ}\"}}") };
            }
            return new HttpResponseMessage(HttpStatusCode.NotFound);
        });
        using var http = new HttpClient(handler);
        var src = new AppTokens(FakeGitHub.Api, "O/R", state, http, permissions: approvals ? AppTokens.WithApprovals : null);
        Assert.Equal("tok", await src.TokenAsync(default));
        Assert.Equal("tok", await src.TokenAsync(default));
        Assert.Empty(problems);
        Assert.Equal(1, calls);
        Assert.Equal(want, asked);
    }

    [Fact]
    public async Task AppTokensSayWhatIsMissing()
    {
        var src = new AppTokens(FakeGitHub.Api, "O/R", Temp(), new HttpClient(new Stub(_ => Task.FromResult(new HttpResponseMessage(HttpStatusCode.NotFound)))));
        var e = await Assert.ThrowsAsync<InvalidOperationException>(() => src.TokenAsync(default));
        Assert.Contains("not set up here", e.Message);
    }

    [Fact]
    public void ConfigReadsDevAndRefusesTheRest()
    {
        var p = Path.Combine(Temp(), "agent.json");
        File.WriteAllText(p, "{\"repo\":\"O/R\",\"environments\":{\"dev\":{\"loadSeconds\":60}}}");
        var e = Config.Load(p).Environments["dev"];
        Assert.Equal((60, @"C:\Thornswood-Server-Dev", "Dev"), (e.LoadSeconds, e.Root, e.GitHubEnvironment));
        foreach (var bad in new[]
        {
            "{\"environments\":{\"dev\":{}}}",
            "{\"repo\":\"O/R\",\"environments\":{\"dev\":{\"githubEnvironment\":\"\"}}}",
            "{\"repo\":\"O/R\",\"environments\":{\"dev\":{\"githubEnvironment\":\"Main\"}}}",
            "{\"repo\":\"O/R\",\"api\":\"http://example.com\"}",
            "{\"repo\":\"O/R\",\"pollSeconds\":1}",
        })
        {
            File.WriteAllText(p, bad);
            Assert.Throws<ConfigException>(() => Config.Load(p));
        }
    }

    [Fact]
    public async Task ADescriptionIsCutToWhatGitHubKeeps()
    {
        var bodies = new List<string>();
        var gh = new GitHub(FakeGitHub.Api, "O/R", new StaticToken(""), new HttpClient(new Stub(async r =>
        {
            bodies.Add(await r.Content!.ReadAsStringAsync());
            return new HttpResponseMessage(HttpStatusCode.Created) { Content = new StringContent("{}") };
        })));
        await gh.SetStatus(1, "failure", new string('x', 200), "", default);
        var d = JsonNode.Parse(bodies[0])!["description"]!.GetValue<string>();
        Assert.Equal(140, d.Length);
    }
    // ---- the bot pass (#5196) --------------------------------------------------

    static readonly Dictionary<string, byte[]> BotPart = new()
    {
        ["Bot-Pass.js"] = B("// the pass"), ["bot.js"] = B("// the bot"), ["character.js"] = B("// the character"),
    };

    static void BotRelease(FakeGitHub gh, string tag, string body, bool withBot = true, Dictionary<string, string>? tables = null, Dictionary<string, byte[]>? bot = null, HotfixOn? hotfix = null, Dictionary<string, byte[]>? game = null)
    {
        var parts = new Dictionary<string, Dictionary<string, byte[]>>
        {
            ["gamemode"] = new() { ["gamemode.js"] = B(body), ["thornswood-build.json"] = B("{\"commit\":\"new\"}") },
        };
        if (tables != null) parts["gamemode"][Tables.Zip] = TablesZip(tables);
        if (game != null) parts[ServerPlugins.Part] = game;
        if (withBot) parts["bot"] = bot ?? BotPart;
        gh.AddRelease(tag, ReleaseFiles(tag, Commit, "", parts, hotfix));
    }

    /// <summary>A dev folder the way the box has one: an engine, settings
    /// with a load order, secrets and ports, a data folder with plugins and an
    /// archive, a world and a private folder that must never be copied.</summary>
    (Agent a, FakeGitHub gh, FakeServer s, BotPass bp) MakeWithPass(Func<BotPass, string?> work)
    {
        var (a, gh, s, bp, _) = MakeWithPassAndConfig(work);
        return (a, gh, s, bp);
    }

    (Agent a, FakeGitHub gh, FakeServer s, BotPass bp, Config cfg) MakeWithPassAndConfig(Func<BotPass, string?> work)
    {
        var (a, gh, s, server, cfg) = Make();
        var env = cfg.Environments["dev"];
        env.BotPassRoot = Temp();
        env.BotPassSeconds = 5;
        Directory.CreateDirectory(Path.Combine(env.BotPassRoot, "run"));
        File.WriteAllText(Path.Combine(s.Root, "scam_native.node"), "the engine");
        File.WriteAllText(Path.Combine(s.Root, "server-settings.json"), """
            {"port":7787,"thornswoodVoicePort":7789,"dataDir":"data","name":"Thornswood Dev","password":"dev-secret-pw",
             "loadOrder":["Skyrim.esm","Thornswood.esp"],"archives":["Thornswood.bsa"],
             "discordAuth":{"botToken":"SECRET-TOKEN"},"masterKey":"SECRET-KEY","metricsAuth":{"user":"u","password":"SECRET-METRICS"},
             "additionalServerSettings":[{"type":"github","repo":"x"}],"thornswoodRequirePass":true,"offlineMode":false,
             "startPoints":[{"pos":[1,2,3],"worldOrCell":"0x3c","angleZ":0}]}
            """);
        foreach (var n in new[] { "Skyrim.esm", "Thornswood.esp", "Thornswood.bsa", "Unused.esp" })
            File.WriteAllText(Path.Combine(s.Root, "data", n), "plugin " + n);
        Directory.CreateDirectory(Path.Combine(s.Root, "data", "scripts"));
        File.WriteAllText(Path.Combine(s.Root, "data", "scripts", "ActiveMagicEffect.pex"), "pex");
        File.WriteAllText(Path.Combine(s.Root, "data", "manifest.json"), "{}");
        File.WriteAllText(Path.Combine(s.Root, "data", "thornswood-deploy.json"), "{}");
        GiveScripts(s, env, cfg);
        Directory.CreateDirectory(Path.Combine(s.Root, "private"));
        File.WriteAllText(Path.Combine(s.Root, "private", "door.json"), "{\"passKey\":\"SECRET-DOOR\"}");
        File.WriteAllText(Path.Combine(s.Root, "private", "property.json"), "{\"claims\":{}}");
        File.WriteAllText(Path.Combine(s.Root, "private", "merchant-ledger.json"), "{\"version\":1,\"entries\":{}}");
        File.WriteAllText(Path.Combine(s.Root, "private", "merchant-ledger.initialized"), "1");
        Directory.CreateDirectory(Path.Combine(s.Root, "world", "changeForms"));
        File.WriteAllText(Path.Combine(s.Root, "world", "changeForms", "1.json"), "{\"profileId\":5}");
        BotPass? made = null;
        var tasks = new FakeTasks(() => work(made!));
        var bp = made = new BotPass(env, tasks) { Tick = TimeSpan.FromMilliseconds(20), InUse = () => (new() { 7900 }, new() { 7904 }) };
        a.Tasks = tasks;
        a.MakeBotPass = _ => bp;
        return (a, gh, s, bp, cfg);
    }

    static string? WriteResult(BotPass bp, bool ok, string failAt = "")
    {
        var lines = new[] { "loads", "login", "new", "face", "saved", "restart", "loads back" }
            .Select(st => new JsonObject { ["step"] = st, ["ok"] = st != failAt, ["detail"] = st == failAt ? "it went wrong at 10.0.0.5:7901" : "fine" });
        var doc = new JsonObject { ["schema"] = 1, ["ok"] = ok, ["lines"] = new JsonArray(lines.ToArray<JsonNode>()), ["tail"] = new JsonArray("the server said 10.0.0.5") };
        File.WriteAllText(bp.ResultPath, doc.ToJsonString());
        return null;
    }

    // ---- a hotfix, tried on a copy of the live server (#9810) --------------------

    /// <summary>An agent looking after dev, with its bot pass, and the live
    /// server, which runs build-1.</summary>
    (Agent a, FakeGitHub gh, FakeServer dev, FakeServer live, BotPass bp) MakeBoth(Func<BotPass, string?> work)
    {
        var (a0, gh, dev, _, cfg) = MakeWithPassAndConfig(work);
        var live = new FakeServer(7777);
        owned.Add(live);
        var e = Config.DefaultMain();
        e.Root = live.Root;
        e.Turn = Temp();
        e.Store = Temp();
        e.TurnSeconds = 10;
        e.Watch = Temp();
        File.WriteAllText(Path.Join(live.Root, "scam_native.node"), "the live engine");
        File.WriteAllText(Path.Join(live.Root, "server-settings.json"), """
            {"port":7777,"dataDir":"data","name":"Thornswood Live","password":"live-secret","loadOrder":["Skyrim.esm"],
             "discordAuth":{"botToken":"LIVE-TOKEN"},"masterKey":"LIVE-KEY","thornswoodRequirePass":true,"offlineMode":false}
            """);
        File.WriteAllText(Path.Join(live.Root, "data", "Skyrim.esm"), "the live plugin");
        GiveScripts(live, e, cfg);
        cfg.Environments["main"] = e;
        var http = new HttpClient(gh);
        owned.Add(http);
        var servers = new Dictionary<string, Server> { ["dev"] = new(cfg.Environments["dev"], http), ["main"] = new(e, http) };
        BotPass? pass = null;
        var tasks = new FakeTasks(() => work(pass!));
        var a = new Agent(cfg, new GitHub(FakeGitHub.Api, "O/R", new StaticToken("t"), http), new FakeVerifier(), servers, "1.0.0", "", l => { lock (said) said.Add(l); }) { Host = "box", Tasks = tasks };
        a.MakeBotPass = env => pass = new BotPass(env, tasks) { Tick = TimeSpan.FromMilliseconds(20), InUse = () => (new(), new()) };
        var ran = gh.AddDeployment("Main", Commit, "{\"release\":\"build-1\",\"run\":1}");
        gh.StatusesById[ran] = new() { new JsonObject { ["state"] = "success", ["description"] = "x" } };
        return (a, gh, dev, live, new BotPass(cfg.Environments["dev"], tasks));
    }

    static HotfixOn On(string of) => new() { Of = of, Fixes = ["5555555555555555555555555555555555555555"] };

    [Fact]
    public async Task AHotfixIsTriedOnACopyOfTheLiveServerWhichIsNotTouched()
    {
        JsonObject? seen = null;
        string? engine = null, gamemode = null;
        var (a, gh, dev, live, bp) = MakeBoth(bp =>
        {
            seen = JsonNode.Parse(File.ReadAllText(Path.Join(bp.ServerDir, "server-settings.json")))!.AsObject();
            engine = File.ReadAllText(Path.Join(bp.ServerDir, "scam_native.node"));
            gamemode = File.ReadAllText(Path.Join(bp.ServerDir, "gamemode.js"));
            return WriteResult(bp, true);
        });
        Assert.True(a.TriesHotfixes);
        var before = live.Read("gamemode.js");
        var devBefore = dev.Read("gamemode.js");
        BotRelease(gh, "build-3", "// the hotfix\n", hotfix: On("build-1"));
        var id = gh.AddDeployment("Hotfix", Commit, "{\"release\":\"build-3\"}");
        await a.PassHotfix(default);
        HasStates(gh, dev, id, "in_progress,success");
        Assert.Contains("on a copy of main: bot pass: 7 of 7 passed", (string)gh.Last(id)!["description"]!);
        Assert.Equal("the live engine", engine);
        Assert.Equal("// the hotfix\n", gamemode);
        Assert.Contains("Thornswood Live", (string)seen!["name"]!);
        Assert.DoesNotContain("LIVE-", seen.ToJsonString());
        Assert.DoesNotContain("live-secret", seen.ToJsonString());
        Assert.Equal(before, live.Read("gamemode.js"));
        Assert.Equal(devBefore, dev.Read("gamemode.js"));
        Assert.Empty(Directory.GetFiles(Path.Join(live.Root, "data"), "deploy-*.log"));
        // Answered once.
        await a.PassHotfix(default);
        HasStates(gh, dev, id, "in_progress,success");
    }

    [Fact]
    public async Task AHotfixTheBotPassFailsIsAFailure()
    {
        var (a, gh, dev, live, _) = MakeBoth(bp => WriteResult(bp, false, "new"));
        BotRelease(gh, "build-3", "// the hotfix\n", hotfix: On("build-1"));
        var older = gh.AddDeployment("Hotfix", Commit, "{\"release\":\"build-2\"}");
        var id = gh.AddDeployment("Hotfix", Commit, "{\"release\":\"build-3\"}");
        await a.PassHotfix(default);
        HasStates(gh, dev, id, "in_progress,failure");
        HasStates(gh, dev, older, "inactive");
        Assert.Contains("the bot pass failed at new", (string)gh.Last(id)!["description"]!);
        Assert.Equal("// old gamemode\r\n", live.Read("gamemode.js"));
    }

    [Theory]
    [InlineData("", "does not say it is a hotfix")]
    [InlineData("build-0", "a hotfix on build-0, and main runs build-1")]
    public async Task OnlyAHotfixOnWhatMainRunsIsTried(string of, string why)
    {
        var ran = false;
        var (a, gh, dev, _, _) = MakeBoth(bp => { ran = true; return WriteResult(bp, true); });
        BotRelease(gh, "build-3", "// the hotfix\n", hotfix: of == "" ? null : On(of));
        var id = gh.AddDeployment("Hotfix", Commit, "{\"release\":\"build-3\"}");
        await a.PassHotfix(default);
        HasStates(gh, dev, id, "in_progress,failure");
        Assert.Contains(why, (string)gh.Last(id)!["description"]!);
        Assert.False(ran);
    }

    [Fact]
    public void AnAgentWithNoLiveServerOrNoBotPassTriesNoHotfix()
    {
        Assert.False(Make().agent.TriesHotfixes);
        Assert.False(MakeMain().agent.TriesHotfixes);
        Assert.False(MakeWithPass(_ => null).a.TriesHotfixes);
    }

    [Theory]
    [InlineData("success", "in_progress,success")]
    [InlineData("failure", "in_progress,failure")]
    public async Task MainTakesAnApprovedHotfixOnlyOnceItPassedOnTheCopy(string tried, string want)
    {
        var (a, gh, s, _) = MakeMain();
        BotRelease(gh, "build-3", "// the hotfix\n", hotfix: On("build-1"));
        var id = Promoted(gh, "build-3", 55, devRan: false);
        var t = gh.AddDeployment("Hotfix", Commit, "{\"release\":\"build-3\"}");
        gh.StatusesById[t] = new() { new JsonObject { ["state"] = tried, ["description"] = "x" } };
        for (int i = 0; i < 100; i++)
            gh.AddDeployment("Hotfix", Commit, "{\"release\":\"build-4\"}");
        await a.Pass("main", default);
        Assert.Equal(want, string.Join(",", gh.States(id)));
        if (tried == "success") Assert.Contains(said, l => l.Contains("build-3, a hotfix, passed on a copy of the live server"));
        else Assert.Contains("dev has not run build-3", (string)gh.Last(id)!["description"]!);
    }

    // ---- a merge's Release, tried on a copy of dev before it is published (#10109) ----

    /// <summary>An agent that tries drafts, with how many passes it played.</summary>
    (Agent a, FakeGitHub gh, FakeServer s, BotPass bp, Func<int> played) MakeTrial(Func<BotPass, string?>? work = null)
    {
        var n = 0;
        var (a, gh, s, bp) = MakeWithPass(bp => { n++; return work == null ? WriteResult(bp, true) : work(bp); });
        var http = new HttpClient(gh);
        owned.Add(http);
        a.DraftGh = new GitHub(FakeGitHub.Api, "O/R", new StaticToken(FakeGitHub.Writer), http);
        return (a, gh, s, bp, () => n);
    }

    static long Trial(FakeGitHub gh, string tag, string body, HotfixOn? hotfix = null, Dictionary<string, string>? tables = null)
    {
        BotRelease(gh, tag, body, hotfix: hotfix, tables: tables);
        var draft = gh.Unpublish(tag);
        return gh.AddDeployment("Trial", Commit, $"{{\"release\":\"{tag}\",\"draft\":{draft}}}");
    }

    [Fact]
    public async Task ADraftIsTriedOnACopyOfDevAndThePassIsNotPlayedAgainForItsDeployment()
    {
        string? gamemode = null;
        var (a, gh, s, bp, played) = MakeTrial(bp => { gamemode = File.ReadAllText(Path.Combine(bp.ServerDir, "gamemode.js")); return WriteResult(bp, true); });
        Assert.True(a.TriesReleases);
        var id = Trial(gh, "build-1", "// new gamemode\n");
        await a.PassTrial(default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.Equal("build-1 on a copy of dev: bot pass: 7 of 7 passed", (string)gh.Last(id)!["description"]!);
        Assert.Equal("// new gamemode\n", gamemode);
        // Dev is as it was, and the try is answered once.
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.Empty(Directory.GetDirectories(s.Root, ".prev-*"));
        await a.PassTrial(default);
        Assert.Equal(1, played());

        // Published as it was tried. Dev ran on meanwhile: people came and
        // went, a trade was made, and the deploy's own log was written.
        gh.Publish("build-1");
        File.WriteAllText(Path.Combine(s.Root, "data", "online.json"), "{\"now\":3}");
        Directory.CreateDirectory(Path.Combine(s.Root, "data", "api", "servers"));
        File.WriteAllText(Path.Combine(s.Root, "data", "api", "servers", "x"), "y");
        File.WriteAllText(Path.Combine(s.Root, "private", "merchant-ledger.json"), "{\"version\":1,\"entries\":{\"a\":1}}");
        var dep = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, dep, "in_progress,success");
        Assert.Equal("// new gamemode\n", s.Read("gamemode.js"));
        Assert.Equal(1, played());
        var log = s.Read(Path.Combine("data", $"deploy-{dep}.log"));
        Assert.Contains($"this copy is the one deployment-{id} passed on", log);
        Assert.Contains($"bot pass: 7 of 7 passed, by deployment-{id} on this same copy", log);
    }

    [Theory]
    [InlineData("release", "server/gamemode.js")]
    [InlineData("engine", "server/scam_native.node")]
    [InlineData("plugin", "plugins/Thornswood.esp")]
    [InlineData("settings", "server/server-settings.json")]
    [InlineData("gone", "server/data/scripts/ActiveMagicEffect.pex")]
    [InlineData("new", "server/data/scripts/New.pex")]
    public async Task ThePassIsPlayedAgainWhenAnythingInTheCopyIsAnother(string what, string named)
    {
        var (a, gh, s, _, played) = MakeTrial();
        Trial(gh, "build-1", "// new gamemode\n");
        await a.PassTrial(default);
        gh.Publish("build-1");
        var tag = "build-1";
        switch (what)
        {
            case "release": BotRelease(gh, tag = "build-2", "// newer gamemode\n"); break;
            case "engine": File.WriteAllText(Path.Combine(s.Root, "scam_native.node"), "another engine"); break;
            // The same length and time, so only its bytes say so.
            case "plugin":
                var at = Path.Combine(s.Root, "data", "Thornswood.esp");
                File.WriteAllText(at, "PLUGIN Thornswood.esp");
                File.SetLastWriteTimeUtc(at, DateTime.UtcNow.AddMinutes(1));
                break;
            case "settings": File.WriteAllText(Path.Combine(s.Root, "server-settings.json"), s.Read("server-settings.json").Replace("[1,2,3]", "[1,2,4]")); break;
            case "gone": File.Delete(Path.Combine(s.Root, "data", "scripts", "ActiveMagicEffect.pex")); break;
            case "new": File.WriteAllText(Path.Combine(s.Root, "data", "scripts", "New.pex"), "new"); break;
        }
        var dep = gh.AddDeployment("Dev", Commit, $"{{\"release\":\"{tag}\"}}");
        await a.Pass("dev", default);
        HasStates(gh, s, dep, "in_progress,success");
        Assert.Equal(2, played());
        Assert.Contains($"1 file(s) differ, {named}", s.Read(Path.Combine("data", $"deploy-{dep}.log")));
    }

    [Fact]
    public async Task ADraftTheBotPassFailsIsAFailureAndNothingIsRememberedOfIt()
    {
        var ok = false;
        var (a, gh, s, _, played) = MakeTrial(bp => WriteResult(bp, ok, ok ? "" : "loads"));
        var older = gh.AddDeployment("Trial", Commit, "{\"release\":\"build-0\",\"draft\":1}");
        var id = Trial(gh, "build-1", "// new gamemode\n");
        await a.PassTrial(default);
        HasStates(gh, s, id, "in_progress,failure");
        HasStates(gh, s, older, "inactive");
        Assert.Contains("the bot pass failed at loads", (string)gh.Last(id)!["description"]!);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        // The same bytes are played again: only a pass is an answer.
        ok = true;
        gh.Publish("build-1");
        var dep = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, dep, "in_progress,success");
        Assert.Equal(2, played());
    }

    [Theory]
    [InlineData("hotfix", "is a hotfix on build-0, and dev never runs one")]
    [InlineData("nodraft", "naming a draft Release")]
    [InlineData("gone", "there is no Release 999999")]
    [InlineData("other", "not build-1")]
    public async Task ATrialThatIsNotOneIsRefused(string how, string why)
    {
        var (a, gh, s, bp, played) = MakeTrial();
        BotRelease(gh, "build-1", "// new gamemode\n", hotfix: how == "hotfix" ? On("build-0") : null);
        BotRelease(gh, "build-2", "// newer gamemode\n");
        var one = gh.Unpublish("build-1");
        var two = gh.Unpublish("build-2");
        var id = gh.AddDeployment("Trial", Commit, how switch
        {
            "nodraft" => "{\"release\":\"build-1\"}",
            "gone" => "{\"release\":\"build-1\",\"draft\":999999}",
            "other" => $"{{\"release\":\"build-1\",\"draft\":{two}}}",
            _ => $"{{\"release\":\"build-1\",\"draft\":{one}}}",
        });
        await a.PassTrial(default);
        HasStates(gh, s, id, "in_progress,failure");
        Assert.Contains(why, (string)gh.Last(id)!["description"]!);
        Assert.Equal(0, played());
    }

    /// <summary>A box with no bot pass set up tries nothing, and says so
    /// rather than leaving the release to wait.</summary>
    [Fact]
    public async Task ADraftOnABoxWithNoBotPassIsAFailure()
    {
        var (a, gh, s, _, _) = Make();
        var http = new HttpClient(gh);
        owned.Add(http);
        a.DraftGh = new GitHub(FakeGitHub.Api, "O/R", new StaticToken(FakeGitHub.Writer), http);
        var id = Trial(gh, "build-1", "// new gamemode\n");
        await a.PassTrial(default);
        HasStates(gh, s, id, "in_progress,failure");
        Assert.Contains("no bot pass is set up on this box", (string)gh.Last(id)!["description"]!);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    [Fact]
    public async Task ADraftIsNeverPutInByADeploymentToDev()
    {
        var (a, gh, s, _, played) = MakeTrial();
        BotRelease(gh, "build-1", "// new gamemode\n");
        var draft = gh.Unpublish("build-1");
        var id = gh.AddDeployment("Dev", Commit, $"{{\"release\":\"build-1\",\"draft\":{draft}}}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,failure");
        Assert.Contains("there is no published Release build-1", (string)gh.Last(id)!["description"]!);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.Equal(0, played());
    }

    [Fact]
    public void OnlyAnAgentWithATokenForDraftsTriesThem() => Assert.False(MakeWithPass(_ => null).a.TriesReleases);

    /// <summary>What a pass is told of itself is kept where its task cannot
    /// write: the agent's own folder, never the bot pass's.</summary>
    [Fact]
    public async Task WhatPassedIsKeptOutOfThePassesOwnFolder()
    {
        var (a, gh, _, bp, _) = MakeTrial();
        Trial(gh, "build-1", "// new gamemode\n");
        await a.PassTrial(default);
        Assert.Empty(Directory.GetFiles(bp.Root, "*passed*", SearchOption.AllDirectories));
    }

    [Fact]
    public async Task ADeploymentWaitsOnTheBotPassAndGoesInWhenItPasses()
    {
        JsonObject? seen = null;
        string? copyTree = null;
        var (a, gh, s, bp) = MakeWithPass(bp =>
        {
            seen = JsonNode.Parse(File.ReadAllText(Path.Join(bp.ServerDir, "server-settings.json")))!.AsObject();
            copyTree = string.Join("\n", Directory.GetFiles(bp.RunDir, "*", SearchOption.AllDirectories).Select(f => Path.GetRelativePath(bp.RunDir, f).Replace('\\', '/')).Order(StringComparer.Ordinal));
            return WriteResult(bp, true);
        });
        BotRelease(gh, "build-1", "// new gamemode\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "in_progress,success");
        Assert.Equal("// new gamemode\n", s.Read("gamemode.js"));
        Assert.Contains("bot pass: 7 of 7 passed", s.Read(Path.Combine("data", $"deploy-{id}.log")));

        // The copy: the new gamemode and the engine, the bot, dev's data
        // without its game files (its game scripts kept, #8189), of dev's
        // private folder only the merchant ledger and its mark, no world.
        Assert.NotNull(copyTree);
        Assert.Equal(string.Join("\n", new[] {
            "bot/Bot-Pass.js", "bot/bot.js", "bot/character.js", "pass.txt",
            "server/data/game-scripts/nirnrootactivatorscript.pex", "server/data/game-scripts/papyrusutil.pex", "server/data/game-scripts/thornswood-scripts.json",
            "server/data/game-scripts/traplever.pex",
            "server/data/scripts/ActiveMagicEffect.pex", "server/dist_back/skymp5-server.js",
            "server/gamemode.js", "server/private/merchant-ledger.initialized", "server/private/merchant-ledger.json",
            "server/scam_native.node", "server/server-settings.json", "server/thornswood-build.json",
        }.Order(StringComparer.Ordinal)), copyTree);
        Assert.Contains("the copy has dev's merchant ledger and its mark", s.Read(Path.Combine("data", $"deploy-{id}.log")));
        Assert.Equal("// new gamemode\n", File.ReadAllText(Path.Combine(bp.ServerDir, "gamemode.js")));

        // Its settings: its own ports, offline, no hold, no secrets, game files by full path.
        var st = seen!;
        Assert.Equal(7901, st["port"]!.GetValue<int>());
        Assert.Equal(7903, st["thornswoodVoicePort"]!.GetValue<int>());
        Assert.False(st["thornswoodRequirePass"]!.GetValue<bool>());
        Assert.True(st["offlineMode"]!.GetValue<bool>());
        Assert.Equal("", st["master"]!.GetValue<string>());
        Assert.Equal("Thornswood Dev (bot pass)", st["name"]!.GetValue<string>());
        Assert.NotEqual("dev-secret-pw", st["password"]!.GetValue<string>());
        Assert.Equal(("data", "private", "file", "world"), (st["dataDir"]!.GetValue<string>(), st["privDir"]!.GetValue<string>(), st["databaseDriver"]!.GetValue<string>(), st["databaseName"]!.GetValue<string>()));
        foreach (var k in BotPass.Dropped) Assert.False(st.ContainsKey(k), k + " was copied");
        Assert.DoesNotContain("SECRET", st.ToJsonString());
        Assert.Equal(new[] { Path.Combine(bp.PluginDir, "Skyrim.esm"), Path.Combine(bp.PluginDir, "Thornswood.esp") }, st["loadOrder"]!.AsArray().Select(x => x!.GetValue<string>()));
        Assert.Equal(Path.Combine(bp.PluginDir, "Thornswood.bsa"), st["archives"]![0]!.GetValue<string>());
        Assert.False(File.Exists(Path.Combine(bp.PluginDir, "Unused.esp")), "a plugin dev does not load was copied");
        // Dev's own folder is as it was.
        Assert.Contains("SECRET-DOOR", s.Read(Path.Combine("private", "door.json")));
        Assert.Contains("dev-secret-pw", s.Read("server-settings.json"));
    }

    [Fact]
    public async Task WithAnEnginePinTheBotPassRunsTheNewServerBuild()
    {
        string? native = null, scripts = null;
        var (a, gh, s, bp) = MakeWithPass(bp =>
        {
            native = File.ReadAllText(Path.Combine(bp.ServerDir, "scam_native.node"));
            scripts = string.Join(",", Directory.GetFiles(Path.Combine(bp.ServerDir, "data", "scripts")).Select(Path.GetFileName).Order(StringComparer.Ordinal));
            return WriteResult(bp, true);
        });
        var (oldFiles, oldRec) = Build(ForkA);
        Install(s, oldFiles, oldRec);
        var (newFiles, newRec) = Build(ForkB, scripts: ["Actor.pex", "New.pex"]);
        var zip = Zip(newFiles, newRec);
        var zipName = "server-" + Sha(newRec)[..12] + "-" + Sha(zip)[..16] + ".zip";
        gh.AddRelease("build-9", ReleaseFiles("build-9", Commit, "", new()
        {
            ["gamemode"] = new() { ["gamemode.js"] = B("// gamemode for B\n"), ["thornswood-build.json"] = B("{\"commit\":\"new\"}") },
            ["bot"] = BotPart,
            ["server"] = new() { ["server-build.json"] = newRec, [zipName] = zip },
        }));
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-9\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "success", last: true);
        // The copy ran the build dev was about to get, with its own scripts
        // and none of dev's, and then dev got it.
        Assert.Equal("native " + ForkB, native);
        Assert.Equal("Actor.pex,New.pex", scripts);
        Assert.Equal(newRec, File.ReadAllBytes(Path.Combine(s.Root, "server-build.json")));
        Assert.Equal("// gamemode for B\n", s.Read("gamemode.js"));
        var log = s.Read(Path.Combine("data", $"deploy-{id}.log"));
        Assert.Contains("the copy runs the new server build", log);
        Assert.True(log.IndexOf("bot pass: 7 of 7 passed") < log.IndexOf("held Thornswood Dev Server"), "dev was swapped before the bot pass passed");
    }

    [Theory]
    [InlineData("face", "the bot pass failed at face: it went wrong at")]
    [InlineData("hang", "the bot pass did not end within 5 s")]
    [InlineData("nothing", "it wrote no result.json")]
    [InlineData("nobot", "carries no bot")]
    public async Task AFailedBotPassLeavesDevAsItWas(string how, string want)
    {
        var (a, gh, s, bp) = MakeWithPass(bp => how switch
        {
            "hang" => "hang",
            "nothing" => null,
            _ => WriteResult(bp, false, how),
        });
        BotRelease(gh, "build-1", "// new gamemode\n", withBot: how != "nobot");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        var last = gh.Last(id)!;
        Assert.Equal("failure", (string)last["state"]!);
        Assert.Contains(want, (string)last["description"]!);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
        Assert.Empty(Directory.GetDirectories(s.Root, ".prev-*"));
        var log = s.Read(Path.Combine("data", $"deploy-{id}.log"));
        Assert.DoesNotContain("10.0.0.5", log);
        if (how == "hang") Assert.Equal(1, ((FakeTasks)a.Tasks).Ends);
        if (how == "face") Assert.Contains("FAIL  face", log);
    }

    /// <summary>A pass that runs out says where it got to: what Task
    /// Scheduler says of it and the pass's own last lines (bot-pass.log, which
    /// Bot-Pass.js writes as each step starts), redacted, and where the copy's
    /// server's last lines are kept, which only the gate reads (#5268).
    /// Deployment 7480554210 said only that it ran out.</summary>
    [Fact]
    public async Task APassThatRunsOutSaysWhereItGot()
    {
        var (a, gh, s, bp) = MakeWithPass(bp =>
        {
            File.WriteAllText(bp.PassLogPath, "2026-11-01T23:11:40.000Z  the bot pass starts in C:\\x\n2026-11-01T23:11:41.000Z  the server started; it has 600 s to say gamemode.js loaded\n");
            File.WriteAllText(bp.ServerLogPath, "[thornswood] loading plugins\r\nlistening on 10.0.0.5:7901\r\n");
            return "hang";
        });
        BotRelease(gh, "build-1", "// new gamemode\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        Assert.Contains("did not end within 5 s", (string)gh.Last(id)!["description"]!);
        var log = s.Read(Path.Combine("data", $"deploy-{id}.log"));
        Assert.Contains("Task Scheduler at the limit: Running", log);
        Assert.Contains(", this run", log);
        Assert.Contains("  2026-11-01T23:11:41.000Z  the server started; it has 600 s to say gamemode.js loaded", log);
        Assert.DoesNotContain("[thornswood] loading plugins", log);
        Assert.DoesNotContain("listening on", log);
        Assert.DoesNotContain("10.0.0.5", log);
        Assert.Contains($"the copy's server said, last 40 lines (bot-pass-server.log): 2 lines, kept on the box in the server's private folder as deploy-{id}.server.log", log);
        Assert.True(log.IndexOf("bot-pass.log") < log.IndexOf("bot-pass-server.log"), "the pass's own lines come first");
        Assert.Contains("  [thornswood] loading plugins\r\n  listening on 10.0.0.5:7901", s.Read(Path.Combine("private", $"deploy-{id}.server.log")));
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    /// <summary>Each pass's logs are kept once the next pass needs the run
    /// folder, named by the pass's Deployment, so no measurement is lost to
    /// the pass after it; a pass from before pass.txt is kept as unnamed;
    /// the newest 30 stay.</summary>
    [Fact]
    public async Task EachPassKeepsItsLogsWhenTheNextPassEmptiesTheFolder()
    {
        var n = 0;
        var (a, gh, s, bp) = MakeWithPass(bp =>
        {
            n++;
            File.WriteAllText(bp.PassLogPath, $"pass {n} said this\n");
            File.WriteAllText(bp.ServerLogPath, $"server {n} said this\n");
            return WriteResult(bp, true);
        });
        // What an agent from before left: logs and no pass.txt.
        Directory.CreateDirectory(bp.ServerDir);
        File.WriteAllText(bp.ServerLogPath, "the hung pass's server\n");
        File.SetLastWriteTimeUtc(bp.ServerLogPath, new DateTime(2026, 11, 1, 23, 41, 30, DateTimeKind.Utc));
        // Old kept passes, more than the newest 30.
        for (var i = 0; i < BotPass.KeepPasses + 2; i++) Directory.CreateDirectory(Path.Combine(bp.KeptDir, $"20200101-0000{i:00}-deployment-{i}"));

        BotRelease(gh, "build-1", "// new gamemode\n");
        var first = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, first, "success", last: true);
        var unnamed = Path.Combine(bp.KeptDir, "20261101-234130-unnamed");
        Assert.Equal("the hung pass's server\n", File.ReadAllText(Path.Combine(unnamed, "bot-pass-server.log")));
        Assert.Equal($"deployment-{first}", File.ReadAllText(Path.Combine(bp.RunDir, BotPass.PassName)));

        BotRelease(gh, "build-2", "// newer gamemode\n");
        var second = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-2\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, second, "success", last: true);
        var kept = Directory.GetDirectories(bp.KeptDir).Select(Path.GetFileName).Order(StringComparer.Ordinal).ToList();
        var mine = kept.Single(k => k!.EndsWith($"-deployment-{first}"));
        Assert.Equal("pass 1 said this\n", File.ReadAllText(Path.Combine(bp.KeptDir, mine!, "bot-pass.log")));
        Assert.Equal("server 1 said this\n", File.ReadAllText(Path.Combine(bp.KeptDir, mine!, "bot-pass-server.log")));
        Assert.True(File.Exists(Path.Combine(bp.KeptDir, mine!, "result.json")));
        Assert.Contains($"the last pass's logs are kept in {Path.Combine(bp.KeptDir, mine!)}", s.Read(Path.Combine("data", $"deploy-{second}.log")));
        Assert.Equal(BotPass.KeepPasses, kept.Count);
        Assert.Contains("20261101-234130-unnamed", kept);
        Assert.DoesNotContain("20200101-000000-deployment-0", kept);
        Assert.Equal("pass 2 said this\n", File.ReadAllText(bp.PassLogPath));
    }

    /// <summary>A log past the limit is kept by its end, saying so.</summary>
    [Fact]
    public void AKeptLogPastTheLimitKeepsItsEnd()
    {
        var root = Temp();
        var env = new EnvConfig { BotPassRoot = root };
        var bp = new BotPass(env, new FakeTasks(() => null));
        Directory.CreateDirectory(bp.ServerDir);
        using (var f = File.Create(bp.ServerLogPath)) { f.SetLength(BotPass.KeepBytes + 10); f.Seek(-4, SeekOrigin.End); f.Write("END\n"u8); }
        var dir = bp.KeepLast(_ => { });
        var text = File.ReadAllText(Path.Combine(dir!, "bot-pass-server.log"));
        Assert.StartsWith("[the first 10 bytes of " + (BotPass.KeepBytes + 10) + " were left out; this is its end]\n", text);
        Assert.EndsWith("END\n", text);
        Assert.Null(new BotPass(new EnvConfig { BotPassRoot = Temp() }, new FakeTasks(() => null)).KeepLast(_ => { }));
    }

    /// <summary>A pass that ended is read as ended at once, though Task
    /// Scheduler writes its run down before the agent's own reading of the
    /// time (#5380: 15 s on the box, so every pass was waited on to the
    /// limit and failed). A start that never runs is still told apart.</summary>
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task APassIsReadByTaskSchedulersOwnRecordNotTheAgentsClock(bool neverRuns)
    {
        var (a, gh, s, bp) = MakeWithPass(bp => WriteResult(bp, true));
        var tasks = (FakeTasks)a.Tasks;
        tasks.WrittenEarlier = TimeSpan.FromSeconds(15);
        tasks.NeverRuns = neverRuns;
        BotRelease(gh, "build-1", "// new gamemode\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        var took = System.Diagnostics.Stopwatch.StartNew();
        await a.Pass("dev", default);
        var log = s.Read(Path.Combine("data", $"deploy-{id}.log"));
        if (!neverRuns)
        {
            HasStates(gh, s, id, "success", last: true);
            Assert.True(took.Elapsed < TimeSpan.FromSeconds(4), $"the pass was waited on for {took.Elapsed}, past its end");
            Assert.Contains("bot pass: ", log);
            return;
        }
        Assert.Equal("failure", (string)gh.Last(id)!["state"]!);
        Assert.Contains("did not end within 5 s", (string)gh.Last(id)!["description"]!);
        Assert.Contains("Task Scheduler at the limit: Ready", log);
        Assert.Contains("so this start never ran", log);
    }

    /// <summary>The task takes one run at a time and Task Scheduler ignores a
    /// start while one runs (IgnoreNew), so a pass still running from before
    /// is not started over and waited on as if it were this one.</summary>
    [Fact]
    public async Task APassStillRunningFromBeforeIsNotWaitedOnAsThisOne()
    {
        var (a, gh, s, bp) = MakeWithPass(bp => WriteResult(bp, true));
        var tasks = (FakeTasks)a.Tasks;
        tasks.AlreadyRunning(DateTime.UtcNow.AddMinutes(-31));
        BotRelease(gh, "build-1", "// new gamemode\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        var d = (string)gh.Last(id)!["description"]!;
        Assert.Equal("failure", (string)gh.Last(id)!["state"]!);
        Assert.Contains("the bot pass task is still Running", d);
        Assert.Contains("nothing was started", s.Read(Path.Combine("data", $"deploy-{id}.log")));
        Assert.Equal(0, tasks.Starts);
        Assert.Equal(0, tasks.Ends);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    /// <summary>The bot part goes into the copy whole: a file the bot carries
    /// beside the three it began with (its relay client and the voice service
    /// it joins, #5196) needs no change here. Without Bot-Pass.js, the file
    /// the task runs, there is no pass, and dev keeps what it runs.</summary>
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task TheCopyTakesTheWholeBotPart(bool withPass)
    {
        string? botTree = null;
        var (a, gh, s, bp) = MakeWithPass(bp =>
        {
            botTree = string.Join(",", Directory.GetFiles(bp.BotDir).Select(Path.GetFileName).Order(StringComparer.Ordinal));
            return WriteResult(bp, true);
        });
        var part = new Dictionary<string, byte[]>(BotPart)
        {
            ["relay.js"] = B("// the relay client"), ["voice-server.js"] = B("// voice"), ["headlines.js"] = B("// headlines"),
        };
        if (!withPass) part.Remove(BotPass.Runs);
        BotRelease(gh, "build-1", "// new gamemode\n", bot: part);
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        if (withPass)
        {
            HasStates(gh, s, id, "in_progress,success");
            Assert.Equal("Bot-Pass.js,bot.js,character.js,headlines.js,relay.js,voice-server.js", botTree);
            return;
        }
        var last = gh.Last(id)!;
        Assert.Equal("failure", (string)last["state"]!);
        Assert.Contains("the Release's bot part has no Bot-Pass.js", (string)last["description"]!);
        Assert.Null(botTree);
        Assert.Equal("// old gamemode\r\n", s.Read("gamemode.js"));
    }

    [Fact]
    public async Task TheGateVerbDoesNotWaitOnABotPass()
    {
        var (a, gh, s, _) = MakeWithPass(bp => throw new InvalidOperationException("a rollback started a bot pass"));
        BotRelease(gh, "build-1", "// rolled back\n", withBot: false);
        Assert.Equal("success", (await a.DeployTag("dev", "build-1", default)).State);
        Assert.Equal("// rolled back\n", s.Read("gamemode.js"));
        Assert.Equal(0, ((FakeTasks)a.Tasks).Starts);
    }

    [Fact]
    public async Task WithNoBotPassSetUpADeploymentGoesInAndSaysSo()
    {
        var (a, gh, s, _, _) = Make();
        GamemodeRelease(gh, "build-1", "// new gamemode\n");
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "success", last: true);
        Assert.Contains("no bot pass: it is not set up on this box yet", s.Read(Path.Combine("data", $"deploy-{id}.log")));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task TheBotPassCopyHasTheTablesTheGamemodeReads(bool inRelease)
    {
        // A gamemode from #5191 on reads gamemode-tables beside it, and stops
        // loading without it, so the copy carries the folder dev will have:
        // the Release's, or dev's own when the Release carries none.
        Dictionary<string, string>? copied = null;
        var (a, gh, s, bp) = MakeWithPass(bp =>
        {
            var d = Path.Combine(bp.ServerDir, Tables.Dir);
            copied = Directory.Exists(d) ? Directory.GetFiles(d).ToDictionary(f => Path.GetFileName(f), File.ReadAllText) : new();
            return WriteResult(bp, true);
        });
        PutTables(s, new() { ["FOODS.json"] = "[\"dev\"]" });
        BotRelease(gh, "build-1", Reading("new gamemode"), tables: inRelease ? new() { ["FOODS.json"] = "[\"new\"]", ["DATA.json"] = "{}" } : null);
        var id = gh.AddDeployment("Dev", Commit, "{\"release\":\"build-1\"}");
        await a.Pass("dev", default);
        HasStates(gh, s, id, "success", last: true);
        Assert.NotNull(copied);
        Assert.Equal(inRelease ? "DATA.json={},FOODS.json=[\"new\"]" : "FOODS.json=[\"dev\"]",
            string.Join(",", copied!.OrderBy(kv => kv.Key, StringComparer.Ordinal).Select(kv => kv.Key + "=" + kv.Value)));
    }

    [Fact]
    public void WithNoLedgerOnDevTheCopyHasNoneAndSaysSo()
    {
        // Dev with no merchant ledger runs no NPCs, and neither does the copy:
        // nothing is made up for it.
        var (_, _, s, bp) = MakeWithPass(_ => null);
        File.Delete(Path.Combine(s.Root, "private", "merchant-ledger.initialized"));
        var files = new Dictionary<string, string>();
        var dir = Temp();
        foreach (var (n, b) in BotPart.Concat(new Dictionary<string, byte[]> { ["gamemode.js"] = B("// g"), ["thornswood-build.json"] = B("{}") }))
        {
            files[n] = Path.Combine(dir, n);
            File.WriteAllBytes(files[n], b);
        }
        var said = new List<string>();
        Assert.Equal("", bp.Prepare(files, BotPart.Keys, said.Add));
        Assert.Contains(said, l => l.Contains("dev has 1 of the merchant ledger's 2 files") && l.Contains("NPC runtime does not start"));
        Assert.Equal(new[] { "merchant-ledger.json" }, Directory.GetFiles(Path.Combine(bp.ServerDir, "private")).Select(Path.GetFileName));
    }

    [Fact]
    public void ThePluginsAreCopiedOnlyWhenTheyChange()
    {
        var (_, _, s, bp) = MakeWithPass(_ => null);
        var files = new Dictionary<string, string>();
        var dir = Temp();
        foreach (var (n, b) in BotPart.Concat(new Dictionary<string, byte[]> { ["gamemode.js"] = B("// g"), ["thornswood-build.json"] = B("{}") }))
        {
            files[n] = Path.Combine(dir, n);
            File.WriteAllBytes(files[n], b);
        }
        var said = new List<string>();
        Assert.Equal("", bp.Prepare(files, BotPart.Keys, said.Add));
        Assert.Contains(said, l => l.Contains("3 were new or changed on dev"));
        said.Clear();
        Assert.Equal("", bp.Prepare(files, BotPart.Keys, said.Add));
        Assert.Contains(said, l => l.Contains("0 were new or changed on dev"));
        File.WriteAllText(Path.Combine(s.Root, "data", "Thornswood.esp"), "plugin Thornswood.esp, changed");
        said.Clear();
        Assert.Equal("", bp.Prepare(files, BotPart.Keys, said.Add));
        Assert.Contains(said, l => l.Contains("1 were new or changed on dev"));
        Assert.Equal("plugin Thornswood.esp, changed", File.ReadAllText(Path.Combine(bp.PluginDir, "Thornswood.esp")));
        // A load order naming a file that is not there stops the copy.
        File.Delete(Path.Combine(s.Root, "data", "Skyrim.esm"));
        Assert.Throws<InvalidDataException>(() => bp.Prepare(files, BotPart.Keys, said.Add));
    }

    [Fact]
    public void ABotPassFolderMustBeAFullPathAndNotTheServers()
    {
        var p = Path.Combine(Temp(), "agent.json");
        foreach (var bad in new[]
        {
            "{\"repo\":\"O/R\",\"environments\":{\"dev\":{\"botPassRoot\":\"relative\"}}}",
            "{\"repo\":\"O/R\",\"environments\":{\"dev\":{\"botPassRoot\":\"C:\\\\Thornswood-Server-Dev\"}}}",
            "{\"repo\":\"O/R\",\"environments\":{\"dev\":{\"botPassRoot\":\"C:\\\\Thornswood-BotPass\",\"botPassSeconds\":5}}}",
        })
        {
            File.WriteAllText(p, bad);
            Assert.Throws<ConfigException>(() => Config.Load(p));
        }
        File.WriteAllText(p, "{\"repo\":\"O/R\",\"environments\":{\"dev\":{\"botPassRoot\":\"C:\\\\Thornswood-BotPass\"}}}");
        var c = Config.Load(p).Environments["dev"];
        Assert.Equal((@"C:\Thornswood-BotPass", "Thornswood Bot Pass", 1800), (c.BotPassRoot, c.BotPassTask, c.BotPassSeconds));
    }
}


/// <summary>Task Scheduler with one task: Start runs what the test gives it
/// (Bot-Pass.js's part, writing result.json) on a task of its own, and Info
/// says Running until that has finished.</summary>
sealed class FakeTasks(Func<string?> work) : ITasks
{
    public int Starts, Ends;
    public string? LastName;
    volatile bool running;
    DateTime last = DateTime.MinValue;
    /// <summary>How much earlier than the agent's clock the run is written
    /// down. On the box Task Scheduler wrote each run 13 to 15 s before the
    /// time the agent read just before starting it (#5380), so every test
    /// runs with that.</summary>
    public TimeSpan WrittenEarlier { get; set; } = TimeSpan.FromSeconds(15);
    /// <summary>A start Task Scheduler takes and never runs.</summary>
    public bool NeverRuns { get; set; }
    public void Start(string name)
    {
        Starts++;
        LastName = name;
        if (NeverRuns) return;
        running = true;
        last = DateTime.UtcNow - WrittenEarlier;
        Task.Run(() => { var w = work(); if (w != "hang") running = false; });
    }
    public TaskInfo Info(string name) => new(running ? "Running" : "Ready", last, 0);
    public void End(string name) { Ends++; running = false; }
    public void AlreadyRunning(DateTime since) { running = true; last = since; }
}

sealed class Stub(Func<HttpRequestMessage, Task<HttpResponseMessage>> f) : HttpMessageHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) => f(r);
}
