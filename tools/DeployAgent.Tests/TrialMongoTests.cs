using System.Text.Json;
using Thornswood.DeployAgent;
using Xunit;

namespace Thornswood.DeployAgent.Tests;

// #10949. No database, credentials or processes. The plans are the same JSON
// the agent gives mongosh; the export stand-in writes a synthetic world.
public sealed class TrialMongoTests : IDisposable
{
    const string Backup = @"C:\Thornswood-Mongo\access\backup.uri";
    const string Trial = @"C:\Thornswood-Mongo\access\trial.uri";
    const string Db = "thornswood-trial";
    readonly string root = Directory.CreateTempSubdirectory("tw-trial-").FullName;
    string Forms => Path.Combine(root, "changeForms");
    readonly List<JsonElement> plans = [];
    static readonly string Password = new('a', 64);
    static readonly string TrialUri = $"mongodb://trial:{Password}@127.0.0.1:27017/{Db}?authSource={Db}&directConnection=true";
    static readonly string BackupUri = $"mongodb://backup:{Password}@127.0.0.1:27017/admin?authSource=admin&directConnection=true";

    public void Dispose() => Directory.Delete(root, true);

    TrialMongo Agent(Func<JsonElement, string> run, Func<string, string>? read = null) => new(root)
    {
        ReadUri = read ?? (path => path switch { Trial => TrialUri, Backup => BackupUri, _ => throw new InvalidOperationException() }),
        RunPlan = (json, _) =>
        {
            var plan = JsonSerializer.Deserialize<JsonElement>(json);
            plans.Add(plan);
            return Task.FromResult(run(plan));
        }
    };

    static string Export(JsonElement plan, string fault = "")
    {
        var db = plan.GetProperty("db").GetString();
        var target = Directory.CreateDirectory(plan.GetProperty("to").GetString()!).FullName;
        var files = new Dictionary<string, string>();
        if (fault != "empty")
        {
            string path = Path.Combine(target, "abc.json");
            File.WriteAllText(path, """{"formDesc":"abc","inv":{"entries":[{"baseId":"1:Test.esp","count":2}]}}""");
            files["abc.json"] = ReleaseFetch.FileSha256(path);
            if (fault == "changed") File.AppendAllText(path, " ");
            if (fault == "missing") File.Delete(path);
            if (fault == "extra") File.WriteAllText(Path.Combine(target, "def.json"), "{}");
        }
        if (fault == "source") db = Db;
        int count = fault == "count" ? 2 : files.Count;
        if (fault != "manifest")
            File.WriteAllText(plan.GetProperty("manifest").GetString()!, JsonSerializer.Serialize(new { db, count, forms = files }));
        return fault == "receipt" ? "EXPORTED|2" : $"EXPORTED|{files.Count}";
    }

    [Theory]
    [InlineData("thornswood-dev")]
    [InlineData("thornswood-live")]
    public async Task CopiesOnlyWithBackupAndRestoresOnlyToTrial(string source)
    {
        var agent = Agent(p => p.GetProperty("op").GetString() switch
        {
            "export" => Export(p), "empty" => "EMPTIED|3", "apply" => "APPLIED|1|0|0|1", "swap" => "SWAPPED",
            _ => throw new InvalidOperationException()
        });
        var count = await agent.Copy(source, Forms, default);
        Assert.Equal(1, count);
        var priv = Directory.CreateDirectory(Path.Combine(root, "private")).FullName;
        const string swaps = "1:Test.esp=2:Kept.esp";
        await agent.Swap(Forms, priv, swaps, default);
        await agent.Restore(Forms, count, default);
        await agent.Clear(default);
        Assert.Equal(new[] { "export", "swap", "empty", "apply", "empty" }, plans.Select(p => p.GetProperty("op").GetString()));
        Assert.Equal(Backup, plans[0].GetProperty("uri").GetString());
        Assert.Equal(source, plans[0].GetProperty("db").GetString());
        Assert.True(plans[0].GetProperty("live").GetBoolean());
        Assert.Equal(Forms, plans[1].GetProperty("forms").GetString());
        Assert.Equal(priv, plans[1].GetProperty("priv").GetString());
        Assert.Equal(swaps, plans[1].GetProperty("swaps").GetString());
        Assert.Equal(root, Path.GetDirectoryName(plans[1].GetProperty("aside").GetString()));
        Assert.Equal("replace", plans[3].GetProperty("mode").GetString());
        Assert.Equal(Forms, plans[3].GetProperty("from").GetString());
        Assert.All(plans.Skip(2), p =>
        {
            Assert.Equal(Trial, p.GetProperty("uri").GetString());
            Assert.Equal(Db, p.GetProperty("db").GetString());
        });
        Assert.All(plans, p => Assert.DoesNotContain(Password, p.GetRawText()));
    }

    [Fact]
    public async Task ReportsAnEmptyExportToTheCaller()
    {
        var agent = Agent(p => Export(p, "empty"));
        Assert.Equal(0, await agent.Copy("thornswood-dev", Forms, default));
    }

    [Theory]
    [InlineData("changed")]
    [InlineData("missing")]
    [InlineData("extra")]
    [InlineData("source")]
    [InlineData("manifest")]
    [InlineData("count")]
    [InlineData("receipt")]
    public async Task RefusesAnUnverifiedExport(string fault)
    {
        var agent = Agent(p => Export(p, fault));
        await Assert.ThrowsAsync<InvalidDataException>(() => agent.Copy("thornswood-dev", Forms, default));
        Assert.Single(plans);
    }

    [Fact]
    public async Task RequiresTheCorrectAccountAndDatabaseBeforeStartingTheTool()
    {
        var agent = Agent(_ => "", path => path == Trial ? BackupUri : TrialUri);
        await Assert.ThrowsAsync<InvalidDataException>(() => agent.Copy("thornswood-live", Forms, default));
        await Assert.ThrowsAsync<InvalidDataException>(() => agent.Clear(default));
        foreach (var bad in new[] { TrialUri.Replace("127.0.0.1", "192.0.2.1"), TrialUri.Replace("27017", "27018"),
                                    TrialUri.Replace("authSource=" + Db, "authSource=admin"), TrialUri + "&authSource=admin" })
        {
            var failure = Assert.Throws<InvalidDataException>(() => Agent(_ => "", _ => bad).TrialUri());
            Assert.DoesNotContain(Password, failure.ToString());
        }
        Assert.Empty(plans);
    }

    [Theory]
    [InlineData("dev", "dev", "live")]
    [InlineData("main", "live", "dev")]
    public void CheckOnlyTheTargetConnectionBeforeReadingTheBackup(string target, string user, string other)
    {
        var name = "thornswood-" + user;
        var source = $@"C:\Thornswood-Mongo\access\{user}.uri";
        var uri = $"mongodb://{user}:{Password}@127.0.0.1:27017/{name}?authSource={name}&directConnection=true";
        var reads = new List<string>();
        var agent = Agent(_ => "", path => { reads.Add(path); return uri + "\r\n"; });
        foreach (var path in new string?[] { null, "", "SECRET", Trial, Backup, source.Replace(user, other) })
            Assert.Throws<InvalidDataException>(() => agent.CheckSource(target, name, path));
        Assert.Throws<InvalidDataException>(() => agent.CheckSource(target, "thornswood-" + other, source));
        Assert.Empty(reads);
        agent.CheckSource(target, name, source);
        Assert.Equal(source, Assert.Single(reads));
        foreach (var bad in new[] { TrialUri, BackupUri, "\ufeff" + uri, uri.Replace(user, other), uri.Replace("27017", "27018") })
        {
            var failure = Assert.Throws<InvalidDataException>(() => Agent(_ => "", _ => bad).CheckSource(target, name, source));
            Assert.DoesNotContain(Password, failure.ToString());
        }
        Assert.Empty(plans);
    }

    [Fact]
    public async Task RefusesOtherWorldsOrPathsBeforeAnyWrite()
    {
        var agent = Agent(_ => "");
        await Assert.ThrowsAsync<InvalidDataException>(() => agent.Copy(Db, Forms, default));
        await Assert.ThrowsAsync<InvalidDataException>(() => agent.Copy("thornswood-dev", root + "-other", default));
        Directory.CreateDirectory(Forms);
        await Assert.ThrowsAsync<InvalidDataException>(() => agent.Copy("thornswood-dev", Forms, default));
        await Assert.ThrowsAsync<InvalidDataException>(() => agent.Restore(Forms, 1, default));
        await Assert.ThrowsAsync<InvalidDataException>(() => agent.Swap(Forms, root, "a=b", default));
        Assert.Empty(plans);
    }

    [Theory]
    [InlineData("EMPTIED|-1", "APPLIED|1|0|0|1")]
    [InlineData("EMPTIED|0", "APPLIED|0|0|0|0")]
    [InlineData("EMPTIED|0", "APPLIED|1|0|0|2")]
    [InlineData("EMPTIED|0", "APPLIED|1|0|0|1\nWORLD FAILED: private text")]
    public async Task RejectsIncompleteOrMixedReceipts(string empty, string apply)
    {
        Directory.CreateDirectory(Forms);
        File.WriteAllText(Path.Combine(Forms, "abc.json"), "{}");
        var agent = Agent(p => p.GetProperty("op").GetString() == "empty" ? empty : apply);
        var failure = await Assert.ThrowsAsync<InvalidDataException>(() => agent.Restore(Forms, 1, default));
        Assert.DoesNotContain("private text", failure.ToString());
        if (empty == "EMPTIED|-1") Assert.Single(plans);
    }

    [Fact]
    public async Task DoesNotRepeatErrorsOrLoseTheCallerCancellation()
    {
        var agent = Agent(_ => throw new IOException(TrialUri));
        var failure = await Assert.ThrowsAsync<InvalidDataException>(() => agent.Clear(default));
        Assert.DoesNotContain(Password, failure.ToString());
        using var stop = new CancellationTokenSource();
        var cancelling = Agent(_ => { stop.Cancel(); throw new OperationCanceledException(); });
        var cancelled = await Assert.ThrowsAnyAsync<OperationCanceledException>(() => cancelling.Clear(stop.Token));
        Assert.Equal(stop.Token, cancelled.CancellationToken);
    }

    [Fact]
    public async Task RejectsAnUnconfirmedSwapAndBoundsItsFailureMessage()
    {
        Directory.CreateDirectory(Forms);
        var priv = Directory.CreateDirectory(Path.Combine(root, "private")).FullName;
        var agent = Agent(_ => "SWAPPED\nSTOP private text");
        var failure = await Assert.ThrowsAsync<InvalidDataException>(
            () => agent.Swap(Forms, priv, "1:Test.esp=2:Kept.esp", default));
        Assert.Single(plans);
        Assert.DoesNotContain("private text", failure.ToString());
    }
}
