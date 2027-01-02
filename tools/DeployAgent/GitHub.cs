#nullable enable
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Runtime.CompilerServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Thornswood.DeployAgent;

public sealed class Deployment
{
    [JsonPropertyName("id")] public long Id { get; set; }
    [JsonPropertyName("sha")] public string Sha { get; set; } = "";
    [JsonPropertyName("task")] public string Task { get; set; } = "";
    [JsonPropertyName("environment")] public string Environment { get; set; } = "";
    [JsonPropertyName("payload")] public JsonElement Payload { get; set; }
    [JsonPropertyName("creator")] public Login? Creator { get; set; }
    public sealed class Login { [JsonPropertyName("login")] public string Name { get; set; } = ""; }
}

public sealed class DeploymentStatus
{
    [JsonPropertyName("state")] public string State { get; set; } = "";
    [JsonPropertyName("description")] public string Description { get; set; } = "";
}

public sealed class WorkflowRun
{
    [JsonPropertyName("id")] public long Id { get; set; }
    [JsonPropertyName("path")] public string Path { get; set; } = "";
    [JsonPropertyName("head_branch")] public string HeadBranch { get; set; } = "";
    [JsonPropertyName("event")] public string Event { get; set; } = "";
    /// <summary>The run's own title; promote-main.yml's names the build it promotes.</summary>
    [JsonPropertyName("display_title")] public string Title { get; set; } = "";
}

public sealed class RunApproval
{
    [JsonPropertyName("state")] public string State { get; set; } = "";
    [JsonPropertyName("user")] public Deployment.Login? User { get; set; }
    [JsonPropertyName("environments")] public List<Named> Environments { get; set; } = new();
    public sealed class Named { [JsonPropertyName("name")] public string Name { get; set; } = ""; }
}

/// <summary>A Release. The tag lookup never returns a draft, so a draft can
/// never be deployed; it is only ever read by its id, to be tried on a copy
/// before it is published (#10109, Agent.PassTrial).</summary>
public sealed class Release
{
    [JsonPropertyName("id")] public long Id { get; set; }
    [JsonPropertyName("upload_url")] public string UploadUrl { get; set; } = "";
    [JsonPropertyName("created_at")] public DateTimeOffset CreatedAt { get; set; }
    [JsonPropertyName("tag_name")] public string TagName { get; set; } = "";
    [JsonPropertyName("name")] public string Name { get; set; } = "";
    [JsonPropertyName("body")] public string Body { get; set; } = "";
    [JsonPropertyName("html_url")] public string HtmlUrl { get; set; } = "";
    [JsonPropertyName("draft")] public bool Draft { get; set; }
    [JsonPropertyName("assets")] public List<Asset> Assets { get; set; } = new();
    public Asset? Asset(string name) => Assets.FirstOrDefault(a => a.Name == name);
}

public sealed class Asset
{
    [JsonPropertyName("name")] public string Name { get; set; } = "";
    [JsonPropertyName("size")] public long Size { get; set; }
    [JsonPropertyName("url")] public string Url { get; set; } = "";
}

/// <summary>GitHub answered with something other than 2xx.</summary>
public sealed class GitHubException(string method, string path, int status, string message)
    : Exception($"{method} {path}: HTTP {status}" + (message == "" ? "" : ": " + message))
{
    public int Status { get; } = status;
    // A token refresh can also fail with a 403 before the draft request goes out.
    public bool RefusedDraft(string repo) => Status == 403 && method == "POST" && path == $"/repos/{repo}/releases";
}

/// <summary>Hands out the bearer token for GitHub calls; "" asks with none.</summary>
public interface ITokenSource { Task<string> TokenAsync(CancellationToken ct); }

public sealed class StaticToken(string token) : ITokenSource
{
    public Task<string> TokenAsync(CancellationToken ct) => Task.FromResult(token);
}

/// <summary>The few REST calls the agent makes. Every call goes out from the box.</summary>
public sealed class GitHub(string api, string repo, ITokenSource tokens, HttpClient http,
    HttpClient? uploads = null, TimeProvider? clock = null)
{
    public string Repo => repo;
    public ITokenSource Tokens => tokens;
    string RepoPath => "/repos/" + repo;

    // Keep the ordinary request deadline, including for the installation token.
    // Only the method and path are safe to include in the deployment log.
    internal static async Task<HttpResponseMessage> SendMetadata(HttpClient client, HttpRequestMessage req, CancellationToken ct)
    {
        try { return await client.SendAsync(req, ct); }
        catch (OperationCanceledException e) when (!ct.IsCancellationRequested)
        {
            throw new HttpRequestException($"GitHub {req.Method} {req.RequestUri!.AbsolutePath} timed out", e);
        }
    }

    async Task<HttpRequestMessage> Request(HttpMethod method, string urlOrPath, string accept, CancellationToken ct)
    {
        var url = urlOrPath.StartsWith("http") ? urlOrPath : api.TrimEnd('/') + urlOrPath;
        var req = new HttpRequestMessage(method, url);
        req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue(accept));
        req.Headers.Add("X-GitHub-Api-Version", "2022-11-28");
        req.Headers.UserAgent.ParseAdd("thornswood-deploy-agent");
        var tok = await tokens.TokenAsync(ct);
        if (tok != "") req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", tok);
        return req;
    }

    async Task<T> Call<T>(HttpMethod method, string path, object? body, CancellationToken ct)
    {
        using var req = await Request(method, path, "application/vnd.github+json", ct);
        if (body != null) req.Content = JsonContent.Create(body);
        using var res = await SendMetadata(http, req, ct);
        var text = await res.Content.ReadAsStringAsync(ct);
        if (!res.IsSuccessStatusCode)
        {
            string msg = "";
            try { using var d = JsonDocument.Parse(text); if (d.RootElement.TryGetProperty("message", out var m)) msg = m.GetString() ?? ""; } catch (JsonException) { }
            throw new GitHubException(method.Method, path, (int)res.StatusCode, msg);
        }
        if (typeof(T) == typeof(bool)) return (T)(object)true;
        return JsonSerializer.Deserialize<T>(text) ?? throw new InvalidDataException($"{method} {path}: the answer is empty");
    }

    string DeploymentPath(string env) => $"{RepoPath}/deployments?environment={Uri.EscapeDataString(env)}";
    string StatusPath(long id) => $"{RepoPath}/deployments/{id}/statuses";

    /// <summary>The newest Deployments to one environment, newest first.</summary>
    public Task<List<Deployment>> Deployments(string env, int n, CancellationToken ct) =>
        Call<List<Deployment>>(HttpMethod.Get, $"{DeploymentPath(env)}&per_page={n}", null, ct);

    /// <summary>Makes a Deployment of a ref to one environment, shaped the
    /// way merge-release.yml makes a Release's: task deploy, nothing merged,
    /// no commit statuses waited on (the Release is built already), never
    /// transient. A deploy by tag makes one so GitHub says what the box runs
    /// (#8475).</summary>
    public Task<Deployment> CreateDeployment(string gitRef, string env, IReadOnlyDictionary<string, string> payload, string description, bool production, CancellationToken ct) =>
        Call<Deployment>(HttpMethod.Post, $"{RepoPath}/deployments", new Dictionary<string, object>
        {
            ["ref"] = gitRef, ["task"] = "deploy", ["environment"] = env, ["auto_merge"] = false,
            ["required_contexts"] = Array.Empty<string>(), ["production_environment"] = production,
            ["transient_environment"] = false, ["payload"] = payload, ["description"] = description,
        }, ct);

    public Task<List<DeploymentStatus>> Statuses(long id, CancellationToken ct) =>
        Call<List<DeploymentStatus>>(HttpMethod.Get, $"{StatusPath(id)}?per_page=10", null, ct);

    // A rollback can name any earlier build. Only the approval check needs the
    // history. Ordinary polling still asks for just the newest records.
    public IAsyncEnumerable<Deployment> DeploymentHistory(string env, CancellationToken ct) =>
        History<Deployment>($"{DeploymentPath(env)}&", ct);

    public IAsyncEnumerable<DeploymentStatus> StatusHistory(long id, CancellationToken ct) =>
        History<DeploymentStatus>($"{StatusPath(id)}?", ct);

    async IAsyncEnumerable<T> History<T>(string path, [EnumeratorCancellation] CancellationToken ct)
    {
        const int size = 100;
        for (var page = 1; ; page++)
        {
            var rows = await Call<List<T>>(HttpMethod.Get, $"{path}per_page={size}&page={page}", null, ct);
            foreach (var row in rows) yield return row;
            if (rows.Count < size) yield break;
        }
    }

    /// <summary>Puts a status on a Deployment. GitHub keeps 140 characters of
    /// the description, so the line is cut there and the whole story is in the
    /// log the log URL names, or for a content build the one Get-Logs
    /// -Deployment brings (ContentBuild.PointToLog).</summary>
    public Task SetStatus(long id, string state, string description, string logUrl, CancellationToken ct)
    {
        if (description.Length > 140) description = description[..137] + "...";
        var body = new Dictionary<string, object> { ["state"] = state, ["description"] = description };
        if (logUrl != "") body["log_url"] = logUrl;
        // The Deployment before this one is no longer what runs there.
        if (state == "success") body["auto_inactive"] = true;
        return Call<bool>(HttpMethod.Post, $"{RepoPath}/deployments/{id}/statuses", body, ct);
    }

    /// <summary>One workflow run: which workflow, on which branch, started how.</summary>
    public Task<WorkflowRun> Run(long id, CancellationToken ct) =>
        Call<WorkflowRun>(HttpMethod.Get, $"{RepoPath}/actions/runs/{id}", null, ct);

    /// <summary>Who approved or rejected a run's wait on an environment's
    /// required reviewers (#5181). Needs Actions: read.</summary>
    public Task<List<RunApproval>> RunApprovals(long id, CancellationToken ct) =>
        Call<List<RunApproval>>(HttpMethod.Get, $"{RepoPath}/actions/runs/{id}/approvals", null, ct);

    public Task<Release> ReleaseByTag(string tag, CancellationToken ct) =>
        Call<Release>(HttpMethod.Get, $"{RepoPath}/releases/tags/{Uri.EscapeDataString(tag)}", null, ct);

    /// <summary>One Release by its id, a draft too, which only a token that may
    /// write Contents is shown.</summary>
    public Task<Release> ReleaseById(long id, CancellationToken ct) =>
        Call<Release>(HttpMethod.Get, $"{RepoPath}/releases/{id}", null, ct);

    /// <summary>The newest commit two commits both stand on, or null when
    /// GitHub knows no such commit or they share none.</summary>
    public async Task<string?> MergeBase(string a, string b, CancellationToken ct)
    {
        Compare c;
        try { c = await Call<Compare>(HttpMethod.Get, $"{RepoPath}/compare/{Uri.EscapeDataString(a)}...{Uri.EscapeDataString(b)}", null, ct); }
        catch (GitHubException e) when (e.Status is 404 or 422) { return null; }
        return c.Base?.Sha is { Length: > 0 } s ? s : null;
    }

    /// <summary>One file of the repository as it is at a commit, its bytes
    /// (Contents: read). A commit id names its tree for good, so what this
    /// reads at a Release's commit is what that commit holds.</summary>
    public async Task<byte[]> FileAt(string path, string commit, CancellationToken ct)
    {
        var at = $"{RepoPath}/contents/{string.Join('/', path.Split('/').Select(Uri.EscapeDataString))}?ref={Uri.EscapeDataString(commit)}";
        using var req = await Request(HttpMethod.Get, at, "application/vnd.github.raw", ct);
        using var res = await SendMetadata(http, req, ct);
        var b = await res.Content.ReadAsByteArrayAsync(ct);
        if (!res.IsSuccessStatusCode) throw new GitHubException("GET", at, (int)res.StatusCode, "");
        return b;
    }

    sealed class Compare
    {
        [JsonPropertyName("merge_base_commit")] public CompareCommit? Base { get; set; }
    }
    sealed class CompareCommit { [JsonPropertyName("sha")] public string Sha { get; set; } = ""; }

    /// <summary>The open issues that carry a label.</summary>
    public Task<List<Issue>> OpenIssues(string label, CancellationToken ct) =>
        Call<List<Issue>>(HttpMethod.Get, $"{RepoPath}/issues?state=open&labels={Uri.EscapeDataString(label)}&per_page=100", null, ct);

    /// <summary>Makes the label when the repository has none by that name.</summary>
    public async Task EnsureLabel(string name, string color, string description, CancellationToken ct)
    {
        try { await Call<bool>(HttpMethod.Post, $"{RepoPath}/labels", new Dictionary<string, object> { ["name"] = name, ["color"] = color, ["description"] = description }, ct); }
        // 422 is GitHub saying a label by that name is there already.
        catch (GitHubException e) when (e.Status == 422) { return; }
    }

    public Task OpenIssue(string title, string body, string label, CancellationToken ct) =>
        Call<bool>(HttpMethod.Post, $"{RepoPath}/issues", new Dictionary<string, object> { ["title"] = title, ["body"] = body, ["labels"] = new[] { label } }, ct);

    public Task EditIssue(int number, string body, CancellationToken ct) =>
        Call<bool>(HttpMethod.Patch, $"{RepoPath}/issues/{number}", new Dictionary<string, object> { ["body"] = body }, ct);

    public Task CloseIssue(int number, CancellationToken ct) =>
        Call<bool>(HttpMethod.Patch, $"{RepoPath}/issues/{number}", new Dictionary<string, object> { ["state"] = "closed", ["state_reason"] = "completed" }, ct);

    public Task Comment(int number, string body, CancellationToken ct) =>
        Call<bool>(HttpMethod.Post, $"{RepoPath}/issues/{number}/comments", new Dictionary<string, object> { ["body"] = body }, ct);

    public sealed class Issue
    {
        [JsonPropertyName("number")] public int Number { get; set; }
        [JsonPropertyName("title")] public string Title { get; set; } = "";
        [JsonPropertyName("body")] public string? Body { get; set; }
    }

    /// <summary>The names of every tag that starts with prefix. GitHub's list
    /// of Releases is a page of them in its own order (a Release's created_at
    /// is its commit's date, so one made today can sit far down), so the
    /// newest of a kind is found from the tags, all of them, and then fetched
    /// by its tag.</summary>
    public async Task<List<string>> TagNames(string prefix, CancellationToken ct)
    {
        var refs = await Call<List<Ref>>(HttpMethod.Get, $"{RepoPath}/git/matching-refs/tags/{Uri.EscapeDataString(prefix)}", null, ct);
        return refs.Select(r => r.Name).Where(n => n.StartsWith("refs/tags/", StringComparison.Ordinal)).Select(n => n["refs/tags/".Length..]).ToList();
    }

    /// <summary>The commits of the merge groups the merge queue holds now:
    /// the heads of its branches under refs/heads/gh-readonly-queue/main/
    /// (Contents: read), as the gate reads them (GateRules.ps1). Only a
    /// readable answer can say that a group is gone, so anything else throws.</summary>
    public async Task<HashSet<string>> QueueHeads(CancellationToken ct)
    {
        const string heads = "heads/gh-readonly-queue/main/";
        const string prefix = "refs/" + heads;
        List<Ref> refs;
        try { refs = await Call<List<Ref>>(HttpMethod.Get, $"{RepoPath}/git/matching-refs/{heads}", null, ct); }
        catch (Exception e) when (e is InvalidDataException or JsonException or InvalidOperationException)
        {
            throw new IOException("Could not read the merge queue heads: " + e.Message, e);
        }
        var held = new HashSet<string>(StringComparer.Ordinal);
        foreach (var r in refs)
        {
            if (string.IsNullOrEmpty(r?.Name) || r.Target?.Type != "commit" ||
                r.Target.Sha is not { Length: 40 } sha || !sha.All(char.IsAsciiHexDigitLower))
                throw new IOException("GitHub returned an invalid merge queue head");
            if (r.Name.StartsWith(prefix, StringComparison.Ordinal) && r.Name.Length > prefix.Length) held.Add(sha);
        }
        return held;
    }

    /// <summary>Check the current heads, as the build gate does. A group can
    /// leave while the box builds its files (#10693).</summary>
    public async Task<bool> HoldsQueuedMerge(string commit, CancellationToken ct) =>
        (await QueueHeads(ct)).Contains(commit);

    sealed class Ref
    {
        [JsonPropertyName("ref")] public string Name { get; set; } = "";
        [JsonPropertyName("object")] public RefTarget? Target { get; set; }
    }
    sealed class RefTarget
    {
        [JsonPropertyName("type")] public string Type { get; set; } = "";
        [JsonPropertyName("sha")] public string Sha { get; set; } = "";
    }

    /// <summary>Every draft Release whose tag starts with prefix (#5191: the
    /// content builds). A draft has no tag, so the tag lookup never finds one
    /// and only the list does, and only for a token that may write Contents.
    /// Pages of 100 until a short one.</summary>
    public async Task<List<Release>> Drafts(string prefix, CancellationToken ct)
    {
        var all = new List<Release>();
        for (var page = 1; page <= 50; page++)
        {
            var one = await Call<List<Release>>(HttpMethod.Get, $"{RepoPath}/releases?per_page=100&page={page}", null, ct);
            all.AddRange(one.Where(r => r.Draft && r.TagName.StartsWith(prefix, StringComparison.Ordinal)));
            if (one.Count < 100) break;
        }
        return all;
    }

    /// <summary>Makes a draft Release: never published, so it has no tag and
    /// no reader but a writer of this repository sees it.</summary>
    public Task<Release> CreateDraft(string tag, string commit, string name, string body, CancellationToken ct) =>
        Call<Release>(HttpMethod.Post, $"{RepoPath}/releases",
            new Dictionary<string, object> { ["tag_name"] = tag, ["target_commitish"] = commit, ["name"] = name, ["body"] = body, ["draft"] = true }, ct);

    public Task DeleteRelease(long id, CancellationToken ct) =>
        Call<bool>(HttpMethod.Delete, $"{RepoPath}/releases/{id}", null, ct);

    /// <summary>Puts one file on a Release, at the upload address GitHub gave
    /// with it (its {?name,label} template cut off).</summary>
    public async Task Upload(Release r, string name, string path, CancellationToken ct)
    {
        var at = r.UploadUrl;
        var brace = at.IndexOf('{');
        if (brace >= 0) at = at[..brace];
        if (at == "") throw new InvalidDataException($"the Release {r.TagName} has no upload address");
        using var req = await Request(HttpMethod.Post, at + "?name=" + Uri.EscapeDataString(name), "application/vnd.github+json", ct);
        await using var file = File.OpenRead(path);
        // #10896. A large zip can take longer than the metadata deadline.
        // Start the idle timer before connecting and leave it armed for the reply.
        var limit = TimeSpan.FromSeconds(100);
        using var idle = new CancellationTokenSource(limit, clock ?? TimeProvider.System);
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(ct, idle.Token);
        long sent = 0;
        req.Content = new UploadContent(file, stop.Token, count =>
        {
            Interlocked.Add(ref sent, count);
            idle.CancelAfter(limit);
        });
        req.Content.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        try
        {
            using var res = await (uploads ?? http).SendAsync(req, stop.Token);
            if (!res.IsSuccessStatusCode) throw new GitHubException("POST", new Uri(at).AbsolutePath, (int)res.StatusCode, await res.Content.ReadAsStringAsync(ct));
        }
        catch (OperationCanceledException e)
        {
            ct.ThrowIfCancellationRequested();
            var reason = idle.IsCancellationRequested ? "no progress for 100 seconds" : "request timed out";
            throw new HttpRequestException($"GitHub POST {name}: {reason} ({Interlocked.Read(ref sent)} of {file.Length} bytes written)", e);
        }
    }

    // Count completed transport writes, never reads from the local file.
    sealed class UploadContent(FileStream file, CancellationToken stop, Action<int> wrote) : HttpContent
    {
        protected override bool TryComputeLength(out long length)
        {
            length = file.Length;
            return true;
        }

        protected override Task SerializeToStreamAsync(Stream stream, TransportContext? context) =>
            SerializeToStreamAsync(stream, context, stop);

        protected override async Task SerializeToStreamAsync(Stream stream, TransportContext? context, CancellationToken ct)
        {
            using var cancel = CancellationTokenSource.CreateLinkedTokenSource(stop, ct);
            var buffer = new byte[64 * 1024];
            int count;
            while ((count = await file.ReadAsync(buffer.AsMemory(), cancel.Token)) > 0)
            {
                await stream.WriteAsync(buffer.AsMemory(0, count), cancel.Token);
                wrote(count);
            }
        }
    }

    /// <summary>Saves one asset to a file, refusing more bytes than the asset
    /// says it has. GitHub answers with a redirect to its file store, and
    /// HttpClient drops the Authorization header when a redirect leaves the
    /// host, so the token never goes there.</summary>
    public async Task Download(Asset a, string to, CancellationToken ct)
    {
        using var req = await Request(HttpMethod.Get, a.Url, "application/octet-stream", ct);
        using var res = await http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
        if (res.StatusCode != HttpStatusCode.OK) throw new IOException($"downloading {a.Name}: HTTP {(int)res.StatusCode}");
        await using var src = await res.Content.ReadAsStreamAsync(ct);
        await using (var dst = File.Create(to))
        {
            var buf = new byte[81920];
            long total = 0;
            int n;
            while ((n = await src.ReadAsync(buf, ct)) > 0)
            {
                total += n;
                if (total > a.Size) throw new IOException($"downloading {a.Name}: more than the {a.Size} bytes the Release says");
                await dst.WriteAsync(buf.AsMemory(0, n), ct);
            }
            if (total != a.Size) throw new IOException($"downloading {a.Name}: got {total} bytes, the Release says {a.Size}");
        }
    }
}

/// <summary>Installation tokens of the box admin App, whose key already lives
/// on the box and nowhere else (scripts/vps/admin/admin.js, #3107). Each is
/// asked for with only what the agent needs, on the one repository it reads,
/// so it can do nothing else even though the App can. GitHub ends it after
/// an hour, and it is kept in memory only.</summary>
public sealed class AppTokens(string api, string repo, string stateDir, HttpClient http, Func<DateTimeOffset>? now = null, IReadOnlyDictionary<string, string>? permissions = null) : ITokenSource
{
    /// <summary>All the service asks of the App: Releases to read, and
    /// Deployments to read and say how they went. A deploy by tag (the gate's
    /// Deploy-Release) asks the same: it makes its own Deployment and says
    /// how it went on it (#8475).</summary>
    public static readonly IReadOnlyDictionary<string, string> Permissions =
        new SortedDictionary<string, string> { ["contents"] = "read", ["deployments"] = "write" };

    /// <summary>The service with main to look after (#5181): also Actions to
    /// read, for who approved the run behind each Main Deployment. Asked only
    /// then, so dev keeps working on an App that does not hold it.</summary>
    public static readonly IReadOnlyDictionary<string, string> WithApprovals =
        new SortedDictionary<string, string> { ["actions"] = "read", ["contents"] = "read", ["deployments"] = "write" };

    /// <summary>What filing the parity check's rows asks (#5180): issues to
    /// read and open, and nothing else, minted apart from the service's own
    /// token so an App without Issues write costs only the filing.</summary>
    public static readonly IReadOnlyDictionary<string, string> IssuesWrite =
        new SortedDictionary<string, string> { ["issues"] = "write" };

    /// <summary>What a draft Release asks: Contents to write, and nothing else,
    /// minted apart from the service's own token. The content build puts its
    /// drafts up with it (#5191, Patrick's B on q-5191-box-build-upload, 12 Nov
    /// 2026), and a merge's Release is read with it while it is a draft
    /// (#10109): GitHub shows a draft to nobody who may only read.</summary>
    public static readonly IReadOnlyDictionary<string, string> ContentsWrite =
        new SortedDictionary<string, string> { ["contents"] = "write" };

    readonly IReadOnlyDictionary<string, string> asks = permissions ?? Permissions;

    readonly SemaphoreSlim gate = new(1, 1);
    string token = "";
    DateTimeOffset expires;
    DateTimeOffset Now => now?.Invoke() ?? DateTimeOffset.UtcNow;

    public async Task<string> TokenAsync(CancellationToken ct)
    {
        await gate.WaitAsync(ct);
        try
        {
            if (token != "" && Now.AddMinutes(5) < expires) return token;
            (token, expires) = await Mint(ct);
            return token;
        }
        finally { gate.Release(); }
    }

    async Task<(string, DateTimeOffset)> Mint(CancellationToken ct)
    {
        var appPath = Path.Combine(stateDir, "app.json");
        var keyPath = Path.Combine(stateDir, "key.pem");
        if (!File.Exists(appPath) || !File.Exists(keyPath))
            throw new InvalidOperationException($"the box admin App is not set up here: there is no {appPath} and {keyPath} (Install-AdminService.ps1 -Setup makes them)");
        string appId;
        using (var d = JsonDocument.Parse(File.ReadAllText(appPath)))
        {
            var id = d.RootElement.GetProperty("id");
            appId = id.ValueKind == JsonValueKind.Number ? id.GetRawText() : id.GetString() ?? "";
        }
        if (appId == "") throw new InvalidOperationException($"{appPath} names no App id");
        var jwt = AppJwt(appId, File.ReadAllText(keyPath), Now);
        var baseUrl = api.TrimEnd('/');
        using var inst = await Send(HttpMethod.Get, $"{baseUrl}/repos/{repo}/installation", jwt, null, ct);
        var instId = inst.RootElement.GetProperty("id").GetInt64();
        var name = repo.Split('/')[1];
        try
        {
            using var tok = await Send(HttpMethod.Post, $"{baseUrl}/app/installations/{instId}/access_tokens", jwt,
                new { repositories = new[] { name }, permissions = asks }, ct);
            return (tok.RootElement.GetProperty("token").GetString() ?? "", tok.RootElement.GetProperty("expires_at").GetDateTimeOffset());
        }
        catch (GitHubException e) when (e.Status == 422)
        {
            var what = string.Join(" and ", asks.Select(kv => $"{kv.Key} {kv.Value}"));
            throw new InvalidOperationException($"GitHub gave the box admin App no token with {what} on {repo} ({e.Message}). " +
                (asks.ContainsKey("deployments")
                    ? "The App takes Deployments only once Deployments: Read and write is added on its permissions page and accepted on its installation."
                    : "The App's installation has to include this repository."));
        }
    }

    async Task<JsonDocument> Send(HttpMethod method, string url, string jwt, object? body, CancellationToken ct)
    {
        using var req = new HttpRequestMessage(method, url);
        req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
        req.Headers.Add("X-GitHub-Api-Version", "2022-11-28");
        req.Headers.UserAgent.ParseAdd("thornswood-deploy-agent");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", jwt);
        if (body != null) req.Content = JsonContent.Create(body);
        using var res = await GitHub.SendMetadata(http, req, ct);
        var text = await res.Content.ReadAsStringAsync(ct);
        if (!res.IsSuccessStatusCode)
        {
            string msg = "";
            try { using var d = JsonDocument.Parse(text); if (d.RootElement.TryGetProperty("message", out var m)) msg = m.GetString() ?? ""; } catch (JsonException) { }
            throw new GitHubException(method.Method, new Uri(url).AbsolutePath, (int)res.StatusCode, msg);
        }
        return JsonDocument.Parse(text);
    }

    /// <summary>The App's own ten minute token, made the way admin.js appJwt
    /// makes it: RS256, issued a minute back for clock drift, nine minutes on.</summary>
    public static string AppJwt(string appId, string keyPem, DateTimeOffset now)
    {
        using var rsa = RSA.Create();
        rsa.ImportFromPem(keyPem);
        static string B64(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        var head = B64(Encoding.UTF8.GetBytes("{\"alg\":\"RS256\",\"typ\":\"JWT\"}"));
        var claims = B64(JsonSerializer.SerializeToUtf8Bytes(new { iat = now.ToUnixTimeSeconds() - 60, exp = now.ToUnixTimeSeconds() + 540, iss = appId }));
        var sig = rsa.SignData(Encoding.ASCII.GetBytes(head + "." + claims), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        return head + "." + claims + "." + B64(sig);
    }
}
