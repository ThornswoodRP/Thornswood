using System.Net;
using Thornswood.DeployAgent;
using Xunit;

namespace Thornswood.DeployAgent.Tests;

public sealed partial class AgentTests
{
    const string UploadAsset = "content build.zip";
    const string UploadToken = "test-token-must-not-be-logged";
    const int UploadChunk = 64 * 1024;

    // #10896. One resettable, one-shot timer. Only the stand-in transport
    // moves time, even when the file read resumes on a different thread.
    sealed class UploadClock : TimeProvider, ITimer
    {
        TimerCallback? callback;
        object? state;
        TimeSpan remaining;

        public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period)
        {
            Assert.Null(this.callback);
            this.callback = callback;
            this.state = state;
            Change(dueTime, period);
            return this;
        }

        public bool Change(TimeSpan dueTime, TimeSpan period)
        {
            Assert.Equal(Timeout.InfiniteTimeSpan, period);
            remaining = dueTime;
            return true;
        }

        public void Advance(int seconds)
        {
            if (remaining == Timeout.InfiniteTimeSpan) return;
            remaining -= TimeSpan.FromSeconds(seconds);
            if (remaining > TimeSpan.Zero) return;
            remaining = Timeout.InfiniteTimeSpan;
            callback?.Invoke(state);
        }

        public void Stall(CancellationToken ct)
        {
            Advance(99);
            Assert.False(ct.IsCancellationRequested);
            Advance(1);
            Assert.True(ct.IsCancellationRequested);
            ct.ThrowIfCancellationRequested();
        }

        public void Dispose() => callback = null;
        public ValueTask DisposeAsync() { Dispose(); return ValueTask.CompletedTask; }
    }

    sealed class UploadStream(Action<long, CancellationToken> writing) : MemoryStream
    {
        public override ValueTask WriteAsync(ReadOnlyMemory<byte> buffer, CancellationToken ct = default)
        {
            writing(Length, ct);
            ct.ThrowIfCancellationRequested();
            Write(buffer.Span);
            return ValueTask.CompletedTask;
        }

        public override Task WriteAsync(byte[] buffer, int offset, int count, CancellationToken ct) =>
            WriteAsync(buffer.AsMemory(offset, count), ct).AsTask();
    }

    sealed class UploadHandler(UploadStream sink, Action<CancellationToken>? waiting) : HttpMessageHandler
    {
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            Assert.Equal(HttpMethod.Post, r.Method);
            Assert.Equal("https://uploads.test/assets?name=content%20build.zip", r.RequestUri!.AbsoluteUri);
            Assert.Equal(UploadToken, r.Headers.Authorization?.Parameter);
            Assert.Equal("application/octet-stream", r.Content!.Headers.ContentType?.MediaType);
            Assert.Equal(UploadChunk * 2L + 17, r.Content.Headers.ContentLength);
            await r.Content.CopyToAsync(sink, ct);
            waiting?.Invoke(ct);
            return new HttpResponseMessage(HttpStatusCode.Created);
        }
    }

    async Task<(GitHub Client, Release Release, string Path, byte[] Bytes)> PrepareUpload(
        UploadClock clock, UploadStream sink, Action<CancellationToken>? waiting = null)
    {
        var metadata = new HttpClient(new Stub(r =>
        {
            Assert.Equal(HttpMethod.Get, r.Method);
            Assert.Equal("/repos/O/R/releases/7", r.RequestUri!.AbsolutePath);
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("""{"id":7,"upload_url":"https://uploads.test/assets{?name,label}"}""")
            });
        }));
        var uploads = new HttpClient(new UploadHandler(sink, waiting)) { Timeout = Timeout.InfiniteTimeSpan };
        owned.Add(metadata);
        owned.Add(uploads);
        var client = new GitHub(FakeGitHub.Api, "O/R", new StaticToken(UploadToken), metadata, uploads, clock);
        var release = await client.ReleaseById(7, CancellationToken.None);
        Assert.Equal(TimeSpan.FromSeconds(100), metadata.Timeout);
        var bytes = new byte[UploadChunk * 2 + 17];
        new Random(10896).NextBytes(bytes);
        var path = Path.Combine(Temp(), "private-build-path.zip");
        File.WriteAllBytes(path, bytes);
        return (client, release, path, bytes);
    }

    [Fact]
    public async Task AMetadataTimeoutNamesTheOperationWithoutTheQueryOrToken()
    {
        using var metadata = new HttpClient(new Stub(_ =>
            Task.FromCanceled<HttpResponseMessage>(new CancellationToken(true))));
        var client = new GitHub(FakeGitHub.Api, "O/R", new StaticToken(UploadToken), metadata);
        var error = await Assert.ThrowsAsync<HttpRequestException>(() =>
            client.FileAt("docs/record.json", "private-ref", CancellationToken.None));
        Assert.Contains("GET /repos/O/R/contents/docs/record.json timed out", error.Message);
        Assert.DoesNotContain("private-ref", error.Message);
        Assert.DoesNotContain(UploadToken, error.Message);
    }

    [Fact]
    public async Task UploadKeepsGoingPastOneHundredSecondsWhileBytesAreMoving()
    {
        var clock = new UploadClock();
        int writes = 0;
        using var sink = new UploadStream((_, _) => { writes++; clock.Advance(60); });
        var (client, release, path, bytes) = await PrepareUpload(clock, sink);
        await client.Upload(release, UploadAsset, path, CancellationToken.None);
        Assert.True(writes >= 3); // At least 180 seconds of writing.
        Assert.Equal(bytes, sink.ToArray());
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task UploadReportsBytesWhenAWriteOrTheReplyStalls(bool awaitingReply)
    {
        var clock = new UploadClock();
        using var sink = new UploadStream((written, ct) =>
        {
            if (!awaitingReply && written > 0) clock.Stall(ct);
            clock.Advance(60);
        });
        var (client, release, path, bytes) = await PrepareUpload(clock, sink, awaitingReply ? clock.Stall : null);
        var error = await Assert.ThrowsAsync<HttpRequestException>(
            () => client.Upload(release, UploadAsset, path, CancellationToken.None));
        Assert.Equal(awaitingReply ? bytes.LongLength : UploadChunk, sink.Length);
        Assert.Contains("POST", error.Message);
        Assert.Contains(UploadAsset, error.Message);
        Assert.Contains("no progress", error.Message, StringComparison.OrdinalIgnoreCase);
        Assert.Matches($@"\b{sink.Length}\b.*\b{bytes.Length}\b", error.Message);
        Assert.DoesNotContain(UploadToken, error.ToString());
        Assert.DoesNotContain("private-build-path", error.ToString());
    }

    [Fact]
    public async Task StoppingAnUploadIsNotAnIdleTimeout()
    {
        using var stop = new CancellationTokenSource();
        using var sink = new UploadStream((written, _) => { if (written > 0) stop.Cancel(); });
        var (client, release, path, _) = await PrepareUpload(new UploadClock(), sink);
        var canceled = await Assert.ThrowsAnyAsync<OperationCanceledException>(
            () => client.Upload(release, UploadAsset, path, stop.Token));
        Assert.Equal(stop.Token, canceled.CancellationToken);
        Assert.Equal(UploadChunk, sink.Length);
    }
}
