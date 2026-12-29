#nullable enable
using System.IO.Pipes;
using System.Text;
using System.Text.RegularExpressions;

namespace Thornswood.DeployAgent;

/// <summary>What one gate verb printed, and how it ended. Taken is false
/// when the broker never took the line (it was busy past the wait, or its
/// pipe refused this account), so the verb never started; a step after a
/// deploy (#5186) then runs with the next Deployment instead. Ended is
/// false when the broker went away before it said how the verb ended: what it
/// started may still run (#9605).</summary>
public sealed record GateRun(int Code, List<string> Lines, bool Taken = true, bool Ended = true);

/// <summary>The gate's own record of what it ran, gate.log (GateBroker.ps1):
/// "&lt;when&gt; START &lt;run&gt; [&lt;line&gt;]" as a run begins and
/// "&lt;when&gt; END &lt;run&gt; &lt;code&gt; ..." once it has ended.</summary>
public static class GateLog
{
    public const string Default = @"C:\Thornswood-Gate\log\gate.log";
    public const string When = "yyyy-MM-ddTHH:mm:ssZ";

    /// <summary>What the broker writes for a caller that was gone when its
    /// turn came, or still in line as the broker stopped. It names no line,
    /// but one that is somebody else's does no harm: a caller that is gone
    /// has nothing run for it whenever its turn comes.</summary>
    static readonly string[] NeverRan = [" GONE a caller went away while it waited its turn", " REFUSED a caller in line: the gate stopped before its turn came"];

    /// <summary>"" when the record says the run a caller asked for with line,
    /// at begunUtc, has ended or never began; otherwise why that cannot be
    /// said. waited is whether the gate told that caller to wait its turn,
    /// and run the id it gave, "" when the caller was gone before either.</summary>
    public static string NotEnded(string path, string line, string begunUtc, bool waited, string run)
    {
        string[] since;
        try
        {
            since = Encoding.UTF8.GetString(Files.ReadShared(path)).Split('\n').Select(l => l.TrimEnd('\r'))
                .Where(l => l.Length > begunUtc.Length && string.CompareOrdinal(l[..begunUtc.Length], begunUtc) >= 0).ToArray();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return $"the gate's record does not read ({e.Message})"; }
        var start = new Regex(@"^\S+ START (\S+) \[" + Regex.Escape(line) + @"\]$");
        var runs = since.Select(l => start.Match(l)).Where(m => m.Success).Select(m => m.Groups[1].Value).ToHashSet(StringComparer.Ordinal);
        if (run != "") runs.Add(run);
        if (runs.Count == 0)
            return waited && since.Any(l => NeverRan.Any(n => l.Contains(n, StringComparison.Ordinal))) ? "" : "the gate's record does not say what became of it";
        var open = runs.FirstOrDefault(r => !since.Any(l => l.Contains($" END {r} ", StringComparison.Ordinal)));
        return open == null ? "" : $"the gate's record has no end for its run {open}";
    }
}

/// <summary>Runs a verb of the deploy gate (#2841) on this box.</summary>
public interface IGate
{
    Task<GateRun> Run(string line, TimeSpan wait, Action<string> log, CancellationToken ct);
}

/// <summary>The gate broker's pipe, \\.\pipe\thornswood-gate, which admits
/// SYSTEM, the account the agent's service runs as (GateBroker.ps1). The
/// request is one line, LINE and the verb line in base64, the way Gate.ps1
/// sends it; the answer is the verb's lines, then @END and its exit code.
/// The broker holds the line to main's verbs.json and runs main's script,
/// so the agent can ask for nothing a person at Box-Run could not.
/// The broker takes every caller as it comes and runs one verb at a time,
/// in the order they came (#6242), so a busy gate is waited for on the read,
/// after "waits its turn", and the connect's wait passes only when the
/// broker takes no callers at all.</summary>
public sealed class GatePipe(string pipeName = "thornswood-gate") : IGate
{
    static readonly Regex End = new(@"^@END (-?[0-9]+)$");

    public async Task<GateRun> Run(string line, TimeSpan wait, Action<string> log, CancellationToken ct)
    {
        var lines = new List<string>();
        using var pipe = new NamedPipeClientStream(".", pipeName, PipeDirection.InOut, PipeOptions.Asynchronous);
        try { await pipe.ConnectAsync(wait, ct); }
        catch (TimeoutException) { return new GateRun(65, [$"the gate did not take the request within {wait.TotalMinutes:0} minutes (the task Thornswood Gate is not running, or is starting the broker again)"], Taken: false); }
        catch (UnauthorizedAccessException e) { return new GateRun(65, ["the gate's pipe refused this account (" + e.Message + "); the broker admits SYSTEM and thornswood-deploy only"], Taken: false); }
        var enc = new UTF8Encoding(false);
        var gone = "";
        try
        {
            using var w = new StreamWriter(pipe, enc, 4096, true) { NewLine = "\n", AutoFlush = true };
            using var r = new StreamReader(pipe, enc, false, 4096, true);
            await w.WriteLineAsync("LINE " + Convert.ToBase64String(enc.GetBytes(line)));
            string? l;
            while ((l = await r.ReadLineAsync(ct)) != null)
            {
                var m = End.Match(l);
                if (m.Success) return new GateRun(int.Parse(m.Groups[1].Value), lines);
                // A verb's files come back as @FILE chunks; the agent reads its lines only.
                if (l.StartsWith("@FILE", StringComparison.Ordinal)) continue;
                var said = l.StartsWith("| ", StringComparison.Ordinal) ? l[2..] : l;
                lines.Add(said);
                log("  gate: " + said);
            }
        }
        // Windows says a pipe whose other end closed is broken, where Linux
        // reads its end: either way the broker is gone.
        catch (IOException e) { gone = " (" + e.Message + ")"; }
        lines.Add("the gate broker went away before it said how the verb ended" + gone + "; C:\\Thornswood-Gate\\log\\gate.log on the box says what it ran");
        return new GateRun(65, lines, Ended: false);
    }
}
