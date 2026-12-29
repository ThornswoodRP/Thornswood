#nullable enable
using System.Globalization;
using System.Text.Json;

namespace Thornswood.DeployAgent;

/// <summary>What the agent knows of the asks to Content, and the file it keeps
/// of it for the deploy gate on this box (#10818). The gate lets a release's
/// or a queued merge's content build go before a trial (GateBroker.ps1), so it
/// has to know which asks have no answer and which merges the queue holds. It
/// signs in to nothing, and unsigned GitHub gives this box 60 calls an hour,
/// which a trial that waited its turn used up.
///
/// The file is state\content-asks.json in the agent's own folder, which only
/// SYSTEM and Administrators write (Install-DeployAgent.ps1):
///   read          when the read of GitHub it holds began, UTC
///   everySeconds  how often it is read, so its reader can tell an old one
///   heads         the commits of the merge groups the queue holds
///   asks          the newest Deployments to Content, newest first: id, task,
///                 payload as GitHub has it, and whether it has an answer
///
/// Only this agent answers those asks, so each answer goes in as it is given
/// and not with the next read: a trial has its turn the moment a build ends,
/// and a file that still showed that build's ask as open would have it step
/// behind a build that is over.</summary>
public sealed class ContentAsks(GitHub gh, Config cfg, Action<string> log)
{
    public const string Name = "content-asks.json";
    public const string When = "yyyy-MM-ddTHH:mm:ssZ";
    public string At => Path.Join(cfg.Home, "state", Name);
    public Func<DateTime> Now { get; set; } = () => DateTime.UtcNow;

    readonly object turn = new();
    /// <summary>The asks that have an answer, so each is read from GitHub once
    /// and a pass can look past the newest few: true for an ask for main that
    /// a newer one stood for, marked inactive and never applied. An answered
    /// Deployment never goes back to unanswered.</summary>
    readonly Dictionary<long, bool> answered = new();
    List<Deployment>? asks;
    HashSet<string> heads = [];
    DateTime read;

    public bool HasAnswer(long id) { lock (turn) return answered.ContainsKey(id); }
    public bool WasStoodFor(long id) { lock (turn) return answered.GetValueOrDefault(id); }

    /// <summary>Keeps an answer GitHub had.</summary>
    public void Found(long id, List<DeploymentStatus> states) { lock (turn) answered[id] = states.All(s => s.State == "inactive"); }

    /// <summary>Keeps an answer this agent just gave, in the file too.</summary>
    public void Gave(long id, bool inactive)
    {
        lock (turn)
        {
            answered[id] = inactive;
            if (asks == null) return;
            try { Write(); }
            // The build goes on: the next read writes the file again.
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log($"the answer to deployment {id} did not go in {Name}: {e.Message}"); }
        }
    }

    /// <summary>Reads GitHub and writes the file. When any of it does not
    /// read, this throws and the file stays as it was, with its own time. The
    /// queue's heads come last, so the group of every ask listed has either
    /// been seen or left the queue.</summary>
    public async Task Read(CancellationToken ct)
    {
        var began = Now();
        var deps = await gh.Deployments(cfg.Environments[ContentBuild.Kind].GitHubEnvironment, 100, ct);
        foreach (var d in deps)
        {
            if (HasAnswer(d.Id)) continue;
            var states = await gh.Statuses(d.Id, ct);
            if (states.Count > 0) Found(d.Id, states);
        }
        var held = await gh.QueueHeads(ct);
        lock (turn)
        {
            (asks, heads, read) = (deps, held, began);
            Write();
        }
    }

    // Under the lock, so an answer given while GitHub was read is never
    // written over by what GitHub said before it.
    void Write() => Files.WriteWhole(At, JsonSerializer.SerializeToUtf8Bytes(new
    {
        repo = cfg.Repo,
        read = read.ToString(When, CultureInfo.InvariantCulture),
        everySeconds = cfg.PollSeconds,
        heads,
        asks = asks!.Select(d => new
        {
            id = d.Id,
            task = d.Task,
            payload = d.Payload.ValueKind == JsonValueKind.Undefined ? (JsonElement?)null : d.Payload,
            answered = answered.ContainsKey(d.Id),
        }),
    }));
}
