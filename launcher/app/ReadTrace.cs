using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Diagnostics.Tracing;
using System.Net;
using System.Net.Http;

namespace Thornswood
{
    /// <summary>
    /// How far a plain HTTP read of the game server got before it failed
    /// (#8963), for launcher.log and nothing else.
    ///
    /// The server's online count (Online.cs) and mod list (Verify.cs) are
    /// read through Http.GetOrNull, whose one wait covers the connect and the
    /// answer together, so a read that failed said only "did not answer
    /// within 2500 ms". On 13 Dec a tester's launcher could not read either
    /// port for minutes while their game played, and nothing in the log could
    /// say whether the read went through a proxy, opened its own connection or
    /// reused one, or which half of the wait it spent where.
    ///
    /// This watches one read at a time on the thread that makes it, through
    /// the events .NET's own HTTP client writes (the System.Net.Http event
    /// source), and says after a failed read: the route (direct, or the
    /// proxy's host and port, never its credentials), whether the connection
    /// was new or reused, how long the connection took, and how long the
    /// answer had been waited for. It only listens: Http.cs, its client, its
    /// handler, its waits and its requests are exactly as they were, and a
    /// read that is not plain http, such as every update download, is never
    /// watched (Watch hands back null).
    /// </summary>
    sealed class ReadTrace : IDisposable
    {
        // ---- one read ------------------------------------------------------

        readonly Uri uri;
        readonly long started;
        bool requestSeen;
        long requestAt;
        long connectionId = -1;
        long sentAt;
        long answerAt;
        double queuedMs = -1;
        string failed;

        /// <summary>The kind of failure, without its times: the route, the connection and how far the read got.</summary>
        public string Shape { get; private set; }

        ReadTrace(Uri uri)
        {
            this.uri = uri;
            started = Stopwatch.GetTimestamp();
        }

        /// <summary>
        /// Starts watching a read of <paramref name="url"/> on this thread,
        /// until the trace is disposed. Null for anything but plain http.
        /// </summary>
        public static ReadTrace Watch(string url)
        {
            Uri u;
            if (!Uri.TryCreate(url, UriKind.Absolute, out u) || u.Scheme != Uri.UriSchemeHttp) return null;
            Listener.Start();
            var t = new ReadTrace(u);
            current = t;
            return t;
        }

        public void Dispose()
        {
            if (ReferenceEquals(current, this)) current = null;
        }

        /// <summary>
        /// What the read went through and how far it got, said as the end of
        /// a sentence that starts "the read of &lt;url&gt; ". Sets Shape.
        /// </summary>
        public string Line()
        {
            long now = Stopwatch.GetTimestamp();
            string route = Route(uri);
            string routeShape = route == "went direct" ? "direct" : "proxy";
            string gaveUp = "it gave up " + Ms(started, now) + " ms after it started";
            if (!requestSeen)
            {
                Shape = routeShape + "|unseen";
                return route + "; the HTTP client wrote no events for it, so how far it got is not known; " + gaveUp;
            }
            string queue = queuedMs >= 0 ? ", after " + Math.Round(queuedMs) + " ms waiting for a connection" : "";
            if (connectionId < 0)
            {
                Shape = routeShape + "|no connection";
                return route + "; it had no connection yet" + Failed() + "; " + gaveUp;
            }
            Opened o;
            lock (connections) connections.TryGetValue(connectionId, out o);
            string conn;
            string connShape;
            if (o != null && o.At >= requestAt)
            {
                connShape = "new";
                conn = "it opened a new connection" + (string.IsNullOrEmpty(o.Remote) ? "" : " to " + o.Remote) +
                       " in " + Ms(requestAt, o.At) + " ms";
            }
            else if (o != null)
            {
                connShape = "reused";
                conn = "it reused a connection" + (string.IsNullOrEmpty(o.Remote) ? "" : " to " + o.Remote) +
                       " opened " + Ms(o.At, requestAt) + " ms before";
            }
            else
            {
                connShape = "reused";
                conn = "it reused a connection opened before the launcher started watching its reads";
            }
            conn += queue + ", and sent the request " + Ms(started, sentAt) + " ms after it started";
            if (answerAt == 0)
            {
                Shape = routeShape + "|" + connShape + "|no answer";
                return route + "; " + conn + "; no answer had started " + Ms(sentAt, now) + " ms after the request went" +
                       Failed() + "; " + gaveUp;
            }
            Shape = routeShape + "|" + connShape + "|answered";
            return route + "; " + conn + "; the answer started " + Ms(sentAt, answerAt) + " ms after the request went" +
                   Failed() + "; " + gaveUp;
        }

        string Failed()
        {
            return string.IsNullOrEmpty(failed) ? "" : " (the client said: " + failed + ")";
        }

        static long Ms(long from, long to)
        {
            return Math.Max(0, (to - from) * 1000 / Stopwatch.Frequency);
        }

        /// <summary>
        /// The route the shared client takes to <paramref name="u"/>: it
        /// leaves its Proxy unset and so uses HttpClient.DefaultProxy, which is
        /// Windows' proxy settings. The proxy's host and port only, never the
        /// user and password a proxy address can carry.
        /// </summary>
        static string Route(Uri u)
        {
            try
            {
                IWebProxy p = HttpClient.DefaultProxy;
                if (p == null || p.IsBypassed(u)) return "went direct";
                Uri via = p.GetProxy(u);
                if (via == null || (via.Host == u.Host && via.Port == u.Port)) return "went direct";
                return "went through the proxy " + via.Host + ":" + via.Port;
            }
            catch (Exception e)
            {
                Swallow.Note("ReadTrace.Route", e);
                return "went by a route Windows' proxy settings would not say (" + e.GetType().Name + ")";
            }
        }

        // ---- the events ----------------------------------------------------

        // The read this flow is making. The HTTP client writes a request's
        // own events on the flow that sends it (Http.Send is synchronous, and
        // an AsyncLocal follows it across any await inside the client), so
        // this is how they are told from every other request's.
        static readonly System.Threading.AsyncLocal<ReadTrace> flow = new System.Threading.AsyncLocal<ReadTrace>();
        static ReadTrace current { get { return flow.Value; } set { flow.Value = value; } }

        sealed class Opened
        {
            public long At;
            public string Remote;
        }

        // Plain http connections by the id the client gives them, so a read
        // can tell a connection it caused from one it was handed. The newest
        // few only: a reused connection older than these is said as such.
        static readonly Dictionary<long, Opened> connections = new Dictionary<long, Opened>();
        static readonly Queue<long> order = new Queue<long>();
        const int Kept = 64;

        static object P(EventWrittenEventArgs e, string name)
        {
            if (e.PayloadNames == null || e.Payload == null) return null;
            int i = e.PayloadNames.IndexOf(name);
            return i >= 0 && i < e.Payload.Count ? e.Payload[i] : null;
        }

        static string S(EventWrittenEventArgs e, string name)
        {
            object o = P(e, name);
            return o == null ? null : o.ToString();
        }

        static long L(EventWrittenEventArgs e, string name, long none)
        {
            object o = P(e, name);
            return o == null ? none : Convert.ToInt64(o, System.Globalization.CultureInfo.InvariantCulture);
        }

        static void Seen(EventWrittenEventArgs e)
        {
            long now = Stopwatch.GetTimestamp();
            if (e.EventName == "ConnectionEstablished")
            {
                if (S(e, "scheme") != Uri.UriSchemeHttp) return;
                long id = L(e, "connectionId", -1);
                if (id < 0) return;
                lock (connections)
                {
                    if (!connections.ContainsKey(id)) order.Enqueue(id);
                    connections[id] = new Opened { At = now, Remote = S(e, "remoteAddress") };
                    while (order.Count > Kept) connections.Remove(order.Dequeue());
                }
                return;
            }
            ReadTrace t = current;
            if (t == null) return;
            switch (e.EventName)
            {
                case "RequestStart":
                    if (S(e, "scheme") == Uri.UriSchemeHttp && S(e, "host") == t.uri.Host && L(e, "port", -1) == t.uri.Port)
                    {
                        t.requestSeen = true;
                        t.requestAt = now;
                    }
                    break;
                case "RequestLeftQueue":
                    if (t.requestSeen) t.queuedMs = Convert.ToDouble(P(e, "timeOnQueueMilliseconds") ?? -1.0, System.Globalization.CultureInfo.InvariantCulture);
                    break;
                case "RequestHeadersStart":
                    if (t.requestSeen) { t.connectionId = L(e, "connectionId", -1); t.sentAt = now; }
                    break;
                case "ResponseHeadersStart":
                    if (t.requestSeen && t.sentAt != 0) t.answerAt = now;
                    break;
                case "RequestFailed":
                    if (t.requestSeen) t.failed = S(e, "exceptionMessage");
                    break;
            }
        }

        /// <summary>The one listener, started by the first watched read.</summary>
        sealed class Listener : EventListener
        {
            static Listener one;
            static readonly object gate = new object();

            public static void Start()
            {
                lock (gate) { if (one == null) one = new Listener(); }
            }

            protected override void OnEventSourceCreated(EventSource source)
            {
                if (source.Name == "System.Net.Http") EnableEvents(source, EventLevel.Informational);
            }

            protected override void OnEventWritten(EventWrittenEventArgs e)
            {
                if (e.EventSource.Name == "System.Net.Http") Seen(e);
            }
        }
    }
}
