#nullable enable
// The content build (#5191, stage 3). Nothing generated is committed (Patrick's
// B on #5191, 1 Nov 2026): the content plugin and every table read out of the
// load order are built on this box, where the whole load order is, by the
// gate's Build-Content verb (scripts/mods/Build-ContentOnBox.ps1), and kept
// by their inputs. The merge release, on GitHub's runner, has no game data,
// so it takes them from a draft Release on this repository (Patrick's B on
// q-5191-box-build-upload, 12 Nov 2026), named by the inputs it was built
// from: content-<server>-<key>.
//
// A merge whose inputs have no such draft makes a Deployment to "Content"
// carrying the key it looked for. The agent has the gate build it, holds the
// kept build to its build.json, puts it on the draft, and says how it went;
// that status starts the merge release again.
//
// A MERGE THE QUEUE HOLDS (#6879, Patrick's A). A merge group whose content
// inputs have no build asks too, its payload naming the queued commit
// ("queued"). The gate builds that commit as the box's limited account
// (Build-Content -Queued, OnBox.ps1's THE LIMITED RUN), keeps it apart from
// main's, and the agent puts it on a draft of its own, content-queue-<server>-
// <key>: the merge group's content checks run over it, and a red one drops
// the pull request from the queue. No release reads that draft. Once the
// merge is on main its release asks for main's build, and for dev the gate
// answers with the queue's finished build of the same key, kept again as
// main's (#7624, Build-ContentOnBox.ps1), so this reads main's folder and puts
// up main's draft as for any build.
//
// A HOTFIX (#9810). hotfix.yml asks for the build of a commit of its own, the
// live build plus a fix main has, its payload saying so ("hotfix": true). The
// gate works that commit out again from main's commits before it builds it
// (Build-Content -Hotfix; Build-ContentOnBox.ps1 says how). Its draft is its
// own too, content-hotfix-<server>-<key>: the build's record names a commit no
// checkout of main holds, and what lays main's builds reads that commit.
//
// THE LOG (#9705). Everything a build printed is kept as deploy-<Deployment
// id>.log in the agent's own logs folder, which only SYSTEM and
// Administrators read, and a status that is not a success ends with the line
// that brings it: Get-Logs -Deployment <id>. It is never served: a queued
// merge's tools print what an unmerged commit has them print, so nobody can
// say ahead of a build that its lines are fit for anybody to read.
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Thornswood.DeployAgent;

public sealed class ContentBuild(EnvConfig env, GitHub writer, IGate gate, string workRoot)
{
    /// <summary>The environment's kind and its name in agent.json.</summary>
    public const string Kind = "content";
    /// <summary>The build's files at their repository paths, and its record.</summary>
    public const string ZipName = "content.zip";
    public const string RecordName = "content-build.json";
    /// <summary>How many drafts of each server are kept, the newest. Build-Content
    /// keeps 8 on the box; the drafts keep more, so a release of an older
    /// commit (a rerun) still finds its build.</summary>
    public const int Keep = 16;
    /// <summary>How many drafts of queued merges are kept: each is read by
    /// its merge group's checks within the hour and by nothing after.</summary>
    public const int QueueKeep = 8;
    /// <summary>How many drafts of hotfixes are kept: each is read by its own
    /// run within the hour.</summary>
    public const int HotfixKeep = 4;
    /// <summary>How many builds' logs are kept. The queue asks for several an
    /// hour, so ten, what a server keeps, would be gone the same day.</summary>
    public const int KeepLogs = 100;
    /// <summary>What a Deployment's status holds of its description.</summary>
    public const int StatusLength = 140;
    /// <summary>How long the gate's turn is waited for: it runs one verb at a time.</summary>
    public static readonly TimeSpan GateWait = TimeSpan.FromMinutes(30);

    static readonly Regex KeyShape = new("^[0-9a-f]{64}$");
    static readonly Regex CommitShape = new("^[0-9a-f]{40}$");
    static readonly Regex Made = new(@"^(BUILT|REUSED) ([0-9a-f]{64})$");
    static readonly Regex From = new(@"^FROM ([0-9a-f]{40})$");

    public static string Tag(string server, string key) => $"content-{server}-{key}";
    public static string QueueTag(string server, string key) => $"content-queue-{server}-{key}";
    public static string HotfixTag(string server, string key) => $"content-hotfix-{server}-{key}";

    /// <summary>A status's description that ends with the Get-Logs line that
    /// brings the build's whole log, the reason cut to make room for it.</summary>
    public static string PointToLog(string summary, long id)
    {
        var at = $" (Get-Logs -Deployment {id})";
        var room = StatusLength - at.Length;
        return (summary.Length > room ? summary[..(room - 3)] + "..." : summary) + at;
    }

    /// <summary>Whether a Deployment to Content asks for one commit's build, a
    /// queued merge's or a hotfix's, and not for main's as it is; false for any
    /// payload that does not read, which Apply refuses.</summary>
    public static bool IsOwnCommit(JsonElement payload)
    {
        try { var a = Payload(payload); return a.Queued != "" || a.Hotfix != ""; }
        catch (Exception e) when (e is InvalidDataException or JsonException) { return false; }
    }

    /// <summary>The queued merge's commit a Deployment to Content asks for,
    /// or "" for any other ask and for a payload that does not read.</summary>
    public static string QueuedCommit(JsonElement payload)
    {
        try { return Payload(payload).Queued; }
        catch (Exception e) when (e is InvalidDataException or JsonException) { return ""; }
    }

    /// <summary>The key and the server a Deployment to Content asks for, and
    /// the queued merge's or the hotfix's commit when it asks for one (both ""
    /// for main's).</summary>
    public static (string Key, string Server, string Queued, string Hotfix) Payload(JsonElement payload)
    {
        var p = payload;
        if (p.ValueKind == JsonValueKind.String)
        {
            using var d = JsonDocument.Parse(p.GetString() ?? "");
            p = d.RootElement.Clone();
        }
        string S(string n) => p.ValueKind == JsonValueKind.Object && p.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()! : "";
        var key = S("content");
        var server = S("server");
        if (!KeyShape.IsMatch(key)) throw new InvalidDataException("the Deployment has no payload naming a content key (64 hex)");
        if (server is not ("dev" or "main")) throw new InvalidDataException($"the Deployment's server is \"{server}\", not dev or main");
        var queued = S("queued");
        if (queued != "" && !CommitShape.IsMatch(queued)) throw new InvalidDataException($"the Deployment's queued merge \"{queued}\" is not a commit (40 hex)");
        var hotfix = "";
        if (p.TryGetProperty("hotfix", out var h) && h.ValueKind == JsonValueKind.True)
        {
            hotfix = S("commit");
            if (!CommitShape.IsMatch(hotfix)) throw new InvalidDataException($"the Deployment's hotfix \"{hotfix}\" is not a commit (40 hex)");
            if (queued != "") throw new InvalidDataException("the Deployment asks for a queued merge and a hotfix at once");
        }
        return (key, server, queued, hotfix);
    }

    // A whole content draft on GitHub avoids a Content Deployment. It
    // supplies generated files but neither the plugins Stage copies nor
    // the script pack. The box can have lost either since the build (#9605).
    static readonly Regex Inputs = new(@"^inputs: [0-9]+ files at ([0-9a-f]{40}), against the dev server's plugins; key ([0-9a-f]{64})$");

    internal async Task<string> DevPart(string commit, string storeRoot, ServerOrder.Collection record, string work,
        string? missingPlugin, Action<string> logf, CancellationToken ct)
    {
        var part = Path.Combine(work, "collection", ServerScripts.CollectionPart);
        if (missingPlugin == null && ServerScripts.CopyPart(storeRoot, record, part)) return part;

        // Only the signed Release commit, which the broker must also find
        // on main. Do not post a Deployment the same service must answer,
        // or publish or remove any draft. One request even on a lost pipe.
        if (commit.Length != 40 || !CommitShape.IsMatch(commit)) throw new InvalidDataException("the Release has no commit to build from");
        var which = $"{record.Slug} revision {record.Revision}";
        logf($"collection: {which} needs {missingPlugin ?? ServerScripts.CollectionPart}, asking Build-Content for Dev at {commit}");
        // A deploy log is public. Keep the builder's private output out of it.
        var run = await gate.Run($"Build-Content -Server dev -Commit {commit}", GateWait, _ => { }, ct);
        ct.ThrowIfCancellationRequested();
        if (!run.Taken || !run.Ended || run.Code != 0)
        {
            var why = !run.Taken ? "the gate did not take the request" : !run.Ended ? "the gate lost contact" : $"exit {run.Code}";
            throw new InvalidDataException($"Build-Content did not finish successfully for {which} at {Short(commit)} ({why})");
        }

        // REUSED may be FROM another commit with identical inputs. Check
        // the checkout and its key, then the actual files, never FROM alone.
        var inputs = run.Lines.Select(l => Inputs.Match(l)).LastOrDefault(m => m.Success);
        var made = run.Lines.Select(l => Made.Match(l)).LastOrDefault(m => m.Success);
        var from = run.Lines.Select(l => From.Match(l)).LastOrDefault(m => m.Success);
        if (inputs == null || made == null || from == null || inputs.Groups[1].Value != commit ||
            inputs.Groups[2].Value != made.Groups[2].Value || (made.Groups[1].Value == "BUILT" && from.Groups[1].Value != commit))
            throw new InvalidDataException($"Build-Content did not confirm Dev's inputs at {Short(commit)}");
        if (!ServerScripts.CopyPart(storeRoot, record, part))
            throw new InvalidDataException($"the script pack for {which} is missing or does not match its records after Build-Content");
        return part;
    }

    /// <summary>Builds what the Deployment asks for and puts it on its draft.
    /// The gate builds from main as it is now, which may be past the
    /// Deployment's commit: what is put up is named by what was built, and
    /// the merge release of the newest commit looks for its own key.</summary>
    public async Task<Outcome> Apply(Deployment d, Action<string> logf, CancellationToken ct)
    {
        var (asked, server, queued, hotfix) = Payload(d.Payload);
        logf(hotfix != "" ? $"content build of the hotfix {Short(hotfix)} for {server}, inputs {asked[..12]}" : queued == "" ? $"content build for {server}, inputs {asked[..12]}, asked by commit {Short(d.Sha)}"
            : $"content build of the queued merge {Short(queued)} for {server}, inputs {asked[..12]}, as the box's limited account");
        var line = $"Build-Content -Server {server}" + (queued != "" ? $" -Queued {queued}" : hotfix != "" ? $" -Hotfix {hotfix}" : "");
        var run = await gate.Run(line, GateWait, logf, ct);
        if (!run.Taken) return new Outcome("error", "not built: " + run.Lines.LastOrDefault());
        if (run.Code != 0)
        {
            // The reason alone: the status has room for little more, and the
            // line that names the exit is in the log.
            var stop = run.Lines.LastOrDefault(l => l.StartsWith("STOP. ", StringComparison.Ordinal));
            return new Outcome("failure", "not built: " + (stop == null ? $"Build-Content ended with exit {run.Code} and gave no reason" : Server.Redact([stop[6..]]).First()));
        }
        var key = run.Lines.Select(l => Made.Match(l)).Where(m => m.Success).Select(m => m.Groups[2].Value).LastOrDefault() ?? "";
        var commit = run.Lines.Select(l => From.Match(l)).Where(m => m.Success).Select(m => m.Groups[1].Value).LastOrDefault() ?? "";
        if (key == "" || commit == "") return new Outcome("failure", "not built: Build-Content did not say BUILT or REUSED with its key, and FROM with its commit");
        // What is put up is held to the asked key, or the merge group or the
        // hotfix would wait on a draft never made. Its commit may be another
        // with the same inputs: the box answers with the build it keeps for a
        // key (REUSED), and the same inputs make the same build.
        if (queued != "" && key != asked)
            return new Outcome("failure", $"not put up: Build-Content built {key[..12]} from {Short(commit)}, not the queued merge {Short(queued)}'s {asked[..12]}");
        if (hotfix != "" && key != asked)
            return new Outcome("failure", $"not put up: Build-Content built {key[..12]} from {Short(commit)}, not the hotfix {Short(hotfix)}'s {asked[..12]}");

        var own = queued != "" ? "queue-" : hotfix != "" ? "hotfix-" : "";
        var dir = Path.Join(env.Root, own + server, key);
        var (files, why) = Read(dir, key, server);
        if (files == null) return new Outcome("failure", $"not put up: the build kept as {key[..12]} {why}");
        logf($"build {key[..12]} of {Short(commit)}: {files.Count} files, held to its build.json");

        var tag = queued != "" ? QueueTag(server, key) : hotfix != "" ? HotfixTag(server, key) : Tag(server, key);
        var work = Path.Combine(workRoot, "content-" + d.Id);
        if (Directory.Exists(work)) Directory.Delete(work, true);
        Directory.CreateDirectory(work);
        try
        {
            var zip = Path.Combine(work, ZipName);
            Zip(dir, files, zip);
            var record = Path.Combine(dir, "build.json");
            var drafts = await writer.Drafts($"content-{own}{server}-", ct);
            // #10693. The gate checked the group before the build. The group
            // must still be live before we change any drafts, even a partial one.
            Outcome Released() => new("inactive", $"the merge queue let go of {Short(queued)} after the build started. Kept {key[..12]} on the box");
            if (queued != "" && !await writer.HoldsQueuedMerge(queued, ct)) return Released();
            var there = drafts.FirstOrDefault(r => r.TagName == tag);
            if (there != null && there.Asset(ZipName) != null && there.Asset(RecordName) != null)
                logf($"the draft {tag} is up already");
            else
            {
                // One cut short (an upload that failed) is made again whole.
                if (there != null)
                {
                    await writer.DeleteRelease(there.Id, ct);
                    drafts.Remove(there);
                    logf($"the draft {tag} was not whole and was taken down");
                    if (queued != "" && !await writer.HoldsQueuedMerge(queued, ct)) return Released();
                }
                var rel = hotfix != ""
                    ? await writer.CreateDraft(tag, commit, $"Hotfix content build {key[..12]} ({server})",
                        $"The content build of {commit}, a hotfix on the build Main runs, built on the box against the {server} server's plugins (#9810). Never published: hotfix.yml takes it.", ct)
                    : queued == "" ? await writer.CreateDraft(tag, commit, $"Content build {key[..12]} ({server})",
                        $"The content plugin and every table read out of the load order, built on the box from the inputs of {commit} against the {server} server's plugins, kept by their inputs (#5191). {RecordName} says when, and names the queued merge when the merge queue's build of the same inputs was taken (#7624). Never published: the merge release takes it.", ct)
                    : await CreateQueuedDraft(tag, queued, commit, server, key, logf, ct);
                if (rel == null) return Released();
                logf($"uploading {ZipName} ({new FileInfo(zip).Length} bytes) to draft {rel.Id}");
                await writer.Upload(rel, ZipName, zip, ct);
                logf($"uploading {RecordName} ({new FileInfo(record).Length} bytes) to draft {rel.Id}");
                await writer.Upload(rel, RecordName, record, ct);
                rel.CreatedAt = DateTimeOffset.UtcNow;
                drafts.Add(rel);
                logf($"put up as the draft {tag}");
            }
            foreach (var old in drafts.Where(r => r.TagName != tag).OrderByDescending(r => r.CreatedAt).Skip((queued != "" ? QueueKeep : hotfix != "" ? HotfixKeep : Keep) - 1))
            {
                await writer.DeleteRelease(old.Id, ct);
                logf($"took down the older draft {old.TagName}");
            }
        }
        catch (Exception e) when (e is GitHubException or HttpRequestException or TaskCanceledException or IOException)
        {
            if (ct.IsCancellationRequested) throw;
            logf($"draft {tag}: {e.Message}");
            return new Outcome("error", $"built {key[..12]}, not put up: " + e.Message);
        }
        // What was put up stands whatever becomes of the work folder; a
        // folder left behind is said in the log.
        finally { try { Directory.Delete(work, true); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { logf($"the work folder {work} was not removed: {e.Message}"); } }
        if (queued != "") return new Outcome("success", $"built the queued merge {Short(queued)}'s {key[..12]} as the limited account");
        if (hotfix != "") return new Outcome("success", $"built the hotfix {Short(commit)}'s {key[..12]}");
        var moved = key == asked ? "" : $"; main had moved on, so its inputs are not the {asked[..12]} asked for";
        return new Outcome("success", $"built {key[..12]} from {Short(commit)}" + moved);
    }

    // A reused build can come from an earlier merge of the same inputs. Keep
    // that evidence in its record, but target the draft at the live merge.
    async Task<Release?> CreateQueuedDraft(string tag, string queued, string commit, string server, string key,
        Action<string> logf, CancellationToken ct)
    {
        try
        {
            return await writer.CreateDraft(tag, queued, $"Queued content build {key[..12]} ({server})",
                $"Built from {commit} for the queued merge {queued} by the box's limited account against the {server} server's plugins (#6879). Only the merge group's content checks read this draft. Once the merge is on main, its Dev release may carry the same build from its own draft (#7624).", ct);
        }
        catch (GitHubException refused) when (refused.RefusedDraft(writer.Repo))
        {
            // The group can leave between the check and POST /releases. A
            // failed lookup proves nothing. Preserve the original refusal.
            logf(refused.Message);
            try
            {
                if (!await writer.HoldsQueuedMerge(queued, ct)) return null;
            }
            catch (Exception check) when (!ct.IsCancellationRequested)
            {
                logf("Could not recheck the merge queue: " + check.Message);
            }
            throw;
        }
    }

    /// <summary>A kept build's files, each held to the sha256 its build.json
    /// names, or null and why not. Paths are the repository's, never rooted
    /// and never climbing out.</summary>
    public static (SortedDictionary<string, string>? Files, string Why) Read(string dir, string key, string server)
    {
        var rec = Path.Combine(dir, "build.json");
        if (!File.Exists(rec)) return (null, "has no build.json on the box");
        JsonElement b;
        try { using var doc = JsonDocument.Parse(File.ReadAllBytes(rec)); b = doc.RootElement.Clone(); }
        catch (JsonException e) { return (null, "has a build.json that does not read: " + e.Message); }
        string S(string n) => b.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()! : "";
        if (S("key") != key || S("server") != server) return (null, "has a build.json for another key or server");
        if (!CommitShape.IsMatch(S("commit"))) return (null, "has a build.json naming no commit");
        if (!b.TryGetProperty("files", out var fs) || fs.ValueKind != JsonValueKind.Object) return (null, "has a build.json naming no files");
        var files = new SortedDictionary<string, string>(StringComparer.Ordinal);
        foreach (var f in fs.EnumerateObject())
        {
            var name = f.Name;
            if (name == "" || name.StartsWith('/') || name.Contains('\\') || name.Contains(':') || name.Split('/').Any(w => w is "" or "." or "..") || Path.IsPathRooted(name))
                return (null, $"names a file \"{name}\" outside the repository");
            var want = f.Value.ValueKind == JsonValueKind.String ? f.Value.GetString()! : "";
            var p = Path.Combine(dir, "files", name.Replace('/', Path.DirectorySeparatorChar));
            if (!File.Exists(p)) return (null, $"is missing {name}");
            if (Sha256(p) != want) return (null, $"has {name} not as its build.json says");
            files[name] = want;
        }
        if (files.Count == 0) return (null, "names no files");
        return (files, "");
    }

    /// <summary>The build's files at their repository paths, in path order
    /// with one time on every entry, so the same build is the same zip.</summary>
    static void Zip(string dir, SortedDictionary<string, string> files, string to)
    {
        using var z = ZipFile.Open(to, ZipArchiveMode.Create);
        foreach (var name in files.Keys)
        {
            var e = z.CreateEntry(name, CompressionLevel.Optimal);
            e.LastWriteTime = new DateTimeOffset(2026, 11, 1, 0, 0, 0, TimeSpan.Zero);
            using var dst = e.Open();
            using var src = File.OpenRead(Path.Combine(dir, "files", name.Replace('/', Path.DirectorySeparatorChar)));
            src.CopyTo(dst);
        }
    }

    static string Sha256(string path)
    {
        using var s = File.OpenRead(path);
        return Convert.ToHexString(SHA256.HashData(s)).ToLowerInvariant();
    }

    static string Short(string sha) => sha.Length > 7 ? sha[..7] : sha;
}
