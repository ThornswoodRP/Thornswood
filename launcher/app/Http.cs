using System;
using System.IO;
using System.Net.Http;
using System.Threading;

namespace Thornswood
{
    /// <summary>
    /// The launcher's own HTTP requests (Online, Roster, Verify, Discord and
    /// the release downloads in Sync), through one HttpClient.
    ///
    /// They went through HttpWebRequest and WebClient until the move to .NET
    /// 10 (#4823), where both are obsolete and are HttpClient underneath
    /// anyway. The two waits each request had are kept as they were, because
    /// they are what keeps a server that accepts the connection and then says
    /// nothing from looking like a hung launcher:
    ///
    ///   waitMs, how long the answer may take to start, was the request's
    ///   Timeout (sending the request and waiting for the status line);
    ///   readMs, how long any one read of the body may take, was its
    ///   ReadWriteTimeout, 300000 ms unless set. A large download still takes
    ///   as long as it needs, as long as bytes keep arriving.
    ///
    /// The client follows redirects and uses Windows' proxy settings, as the
    /// old requests did. Callers run on worker threads and wait for the
    /// answer, so these are synchronous.
    /// </summary>
    static class Http
    {
        /// <summary>HttpWebRequest's ReadWriteTimeout when nothing set it.</summary>
        public const int DefaultReadMs = 300000;

        // No MaxConnectionsPerServer, on purpose (#4518). The .NET Framework
        // kept two connections to a host, a request waited for a free one
        // inside its own timeout, and in October a character's check-in ran
        // out its 15 seconds in that queue behind the feed watch and the
        // gallery, so the character was never linked to its owner.
        // launcher\tests\test-4518-checkin-not-queued.ps1 holds it.
        //
        // Each connection goes to the address ServerReach.Lookup gives, which
        // asks Windows and Cloudflare's resolver at once, so a request does
        // not stop when this PC's own lookup (DNS) fails alone (#8908).
        static readonly HttpClient Client = new HttpClient(new SocketsHttpHandler { UseCookies = false, ConnectCallback = ServerReach.Open })
        {
            // The waits are the caller's, below; the client's own would be a
            // third, for the whole body, which the old requests never had.
            Timeout = Timeout.InfiniteTimeSpan
        };

#if THORNSWOOD_SMOKE
        // Compiled only into the scratch executable built by the start check.
        // Answer at the transport boundary so normal endpoint selection still
        // runs, but the test cannot fall through to the real feed.
        static readonly string SmokeFeedDir = Environment.GetEnvironmentVariable("THORNSWOOD_SMOKE_FEED_DIR");
        static readonly object smokeFeedLog = new object();

        static HttpResponseMessage SmokeAnswer(HttpRequestMessage request)
        {
            Uri uri = request.RequestUri;
            string path = uri.AbsolutePath;
            // Pin the expected repository independently of the caller so a
            // change to the launcher's repository cannot also move the fixture.
            const string repo = "/repos/ThornswoodRP/Thornswood";
            const string deployments = repo + "/deployments";
            const string releases = repo + "/releases";
            bool api = uri.Host == "api.github.com";
            bool update = api && (path.Equals(deployments, StringComparison.OrdinalIgnoreCase) ||
                path.Equals(releases, StringComparison.OrdinalIgnoreCase) ||
                path.StartsWith(deployments + "/", StringComparison.OrdinalIgnoreCase) ||
                path.StartsWith(releases + "/", StringComparison.OrdinalIgnoreCase));
            bool feed = uri.Host == "thornswood.net" &&
                (path.Equals("/feed", StringComparison.OrdinalIgnoreCase) ||
                 path.Equals("/feed-dev", StringComparison.OrdinalIgnoreCase) ||
                 path.StartsWith("/feed/", StringComparison.OrdinalIgnoreCase) ||
                 path.StartsWith("/feed-dev/", StringComparison.OrdinalIgnoreCase));
            string fixture = null;
            if (api && uri.Scheme == Uri.UriSchemeHttps && uri.IsDefaultPort && request.Method == HttpMethod.Get)
            {
                if (path == deployments) fixture = "deployments";
                if (path == releases) fixture = "releases";
            }
            if (fixture != null)
            {
                byte[] bytes = File.ReadAllBytes(Path.Combine(SmokeFeedDir, fixture + ".json"));
                SmokeNote("fixture " + (Thread.CurrentThread.Name == "launcher update poll" ? "poll" : "startup") + " " + fixture);
                return new HttpResponseMessage(System.Net.HttpStatusCode.OK) { Content = new ByteArrayContent(bytes) };
            }
            if (!update && !feed) return null;
            SmokeNote("refused " + request.Method + " " + uri.Host + path);
            return new HttpResponseMessage(System.Net.HttpStatusCode.ServiceUnavailable);
        }

        static void SmokeNote(string line)
        {
            lock (smokeFeedLog) File.AppendAllText(Path.Combine(SmokeFeedDir, "requests.log"), line + Environment.NewLine);
        }

#endif

        /// <summary>
        /// Sends the request and hands back the answer once its status line
        /// and headers are in, whatever the status. Throws TimeoutException
        /// when nothing came within waitMs, and HttpRequestException when
        /// there was no answer at all.
        /// </summary>
        public static HttpResponseMessage Send(HttpRequestMessage request, int waitMs)
        {
#if THORNSWOOD_SMOKE
            HttpResponseMessage fixture = SmokeAnswer(request);
            if (fixture != null) return fixture;
#endif
            using (var wait = new CancellationTokenSource(waitMs))
            {
                try { return Client.Send(request, HttpCompletionOption.ResponseHeadersRead, wait.Token); }
                catch (OperationCanceledException ex) when (wait.IsCancellationRequested)
                {
                    throw new TimeoutException("The server did not answer within " + waitMs + " ms.", ex);
                }
            }
        }

        /// <summary>
        /// Copies the answer's body into to, each read allowed readMs, and
        /// says each time how many bytes have arrived in all. Throws
        /// TimeoutException when one read waited longer.
        /// </summary>
        public static void CopyBody(HttpResponseMessage response, Stream to, int readMs, Action<long> onBytes)
        {
            using (Stream s = response.Content.ReadAsStream())
            using (var read = new CancellationTokenSource())
            {
                var buf = new byte[81920];
                long had = 0;
                while (true)
                {
                    read.CancelAfter(readMs);
                    int n;
                    try { n = s.ReadAsync(buf, 0, buf.Length, read.Token).GetAwaiter().GetResult(); }
                    catch (OperationCanceledException ex) when (read.IsCancellationRequested)
                    {
                        throw new TimeoutException("The server stopped sending for " + readMs + " ms.", ex);
                    }
                    if (n == 0) return;
                    to.Write(buf, 0, n);
                    had += n;
                    if (onBytes != null) onBytes(had);
                }
            }
        }

        /// <summary>The whole body, each read allowed readMs.</summary>
        public static byte[] Body(HttpResponseMessage response, int readMs)
        {
            using (var ms = new MemoryStream())
            {
                CopyBody(response, ms, readMs, null);
                return ms.ToArray();
            }
        }

        /// <summary>
        /// A GET with the launcher's User-Agent: the body of a 2xx answer, or
        /// null for any other answer or none, with why saying which (#4350).
        /// Why is null when the body came back. Otherwise it is the status the
        /// server answered, or what kept it from answering, in a few words
        /// for launcher.log. Until #4350 the null came with nothing, so the
        /// headcount and the manifest check before Play could only say that
        /// they had no answer, never why, and said nothing at all.
        /// </summary>
        public static byte[] GetOrNull(string url, int waitMs, int readMs, out string why)
        {
            why = null;
            try
            {
                using (var req = new HttpRequestMessage(HttpMethod.Get, url))
                {
                    req.Headers.TryAddWithoutValidation("User-Agent", "ThornswoodLauncher/" + Updater.Version);
                    using (HttpResponseMessage res = Send(req, waitMs))
                    {
                        if (!res.IsSuccessStatusCode)
                        {
                            why = "the server answered " + (int)res.StatusCode + " " + res.ReasonPhrase;
                            return null;
                        }
                        return Body(res, readMs);
                    }
                }
            }
            catch (Exception ex) when (ex is HttpRequestException || ex is TimeoutException || ex is IOException || ex is UriFormatException || ex is InvalidOperationException)
            {
                why = Failure.Why("Http, a request", ex);
                return null;
            }
        }
    }
}
