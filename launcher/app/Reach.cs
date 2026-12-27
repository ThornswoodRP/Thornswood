using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace Thornswood
{
    /// <summary>
    /// Whether this PC reaches the game server, and where it stops (#8908).
    ///
    /// The server test passed the server's name straight to the ping and to
    /// each port it tried, so each of them looked the name up on its own, and
    /// a lookup that failed read as "no reply", the same as a server that was
    /// down. On 13 Dec a tester's PC failed to look up the game server's name
    /// (and GitHub, Discord and Google) at times, and the Play page said the
    /// server did not answer while it was up for everybody else.
    ///
    /// Now the name is looked up once, first, and the address it gives is
    /// what is pinged and connected to. So a failed lookup and an address that
    /// does not answer are told apart, and each gets its own words and its
    /// own thing to do.
    ///
    /// And joining no longer hangs on this PC's own lookup (DNS) alone. Every
    /// name is asked of two resolvers at the same moment: Windows, and
    /// Cloudflare's public resolver over HTTPS, which is reached by its
    /// numbers (1.1.1.1), so no lookup stands in front of it, and which is
    /// the company that serves thornswood.net's own records. The first
    /// address either gives is used; neither waits for the other or is asked
    /// again. Http.cs connects every launcher request to the address this
    /// gives (Open), and Play writes the address, not the name, into the
    /// game's client settings (AutoJoin, ForGame), so the game connects
    /// without a lookup of its own.
    ///
    /// Nothing here touches the window or the log, so a harness compiles it
    /// alone (launcher\tests\test-8908-name-lookup.ps1).
    /// </summary>
    static class Reach
    {
        public enum Where
        {
            Answers,        // the port took a connection
            MachineOnly,    // the address answers a ping, the port does not
            NoAnswer,       // the name gave an address, and nothing there answered
            NoName,         // this PC could not look the name up
        }

        public sealed class Result
        {
            public string Host = "";
            public IPAddress Address;       // null when the lookup failed
            public string LookupWhy = "";   // why the lookup failed, in the launcher's words
            public string PcMissed = "";    // this PC's own lookup's failure when Cloudflare's resolver gave the address
            public long Ping = -1;          // round trip in ms, or -1
            public int[] Ports = new int[0];
            public long[] Tcp = new long[0]; // connect ms for each port, or -1

            public long TcpFor(int port)
            {
                for (int i = 0; i < Ports.Length; i++)
                    if (Ports[i] == port) return Tcp[i];
                return -1;
            }

            public Where At(int port)
            {
                if (Address == null) return Where.NoName;
                if (TcpFor(port) >= 0) return Where.Answers;
                if (Ping >= 0) return Where.MachineOnly;
                return Where.NoAnswer;
            }
        }

        /// <summary>What a name lookup gave.</summary>
        public sealed class Resolved
        {
            public string Host = "";
            public IPAddress[] Addresses = new IPAddress[0];
            /// <summary>How long the lookup took, in milliseconds.</summary>
            public long Ms;
            /// <summary>Why it gave no address, in the launcher's words; empty when it gave one.</summary>
            public string Why = "";
            /// <summary>Which resolver gave the address: "this PC" or "Cloudflare's resolver"; empty for numbers or none.</summary>
            public string By = "";
            /// <summary>This PC's own lookup's failure, when it had failed by the time Cloudflare's resolver gave the address; else empty.</summary>
            public string PcMissed = "";
            public bool Found { get { return Addresses.Length > 0; } }
        }

        /// <summary>One resolver's answer: addresses, or why none.</summary>
        sealed class Answer
        {
            public IPAddress[] Addresses = new IPAddress[0];
            public string Why = "";
            public bool Found { get { return Addresses.Length > 0; } }
        }

        /// <summary>How long a lookup gets, for both resolvers together: Windows asks its DNS server again after one second and then each of them, so four seconds covers a lost answer or two.</summary>
        public const int LookupWaitMs = 4000;

        /// <summary>
        /// Cloudflare's resolver, by its numbers, answering in JSON
        /// (https://developers.cloudflare.com/1.1.1.1/encryption/dns-over-https/make-api-requests/dns-json/).
        /// A harness points it at a stand-in of its own.
        /// </summary>
        public static string ResolverUrl = "https://1.1.1.1/dns-query";

        /// <summary>The resolver's own client: its address is numbers, so it never comes back through Lookup.</summary>
        static readonly HttpClient resolver = new HttpClient(new SocketsHttpHandler { UseCookies = false })
        {
            Timeout = Timeout.InfiniteTimeSpan
        };

        /// <summary>
        /// Blocking: one lookup, then one connect to each port and a ping of
        /// the address, each given waitMs. Call it off the UI thread. With
        /// pingAlways false the address is pinged only when a port did not
        /// answer, which is all At() reads it for.
        /// </summary>
        public static Result Look(string host, int[] ports, int waitMs, bool pingAlways = true)
        {
            var r = new Result();
            r.Host = host ?? "";
            r.Ports = ports ?? new int[0];
            r.Tcp = new long[r.Ports.Length];
            for (int i = 0; i < r.Tcp.Length; i++) r.Tcp[i] = -1;

            Resolved name = Lookup(r.Host, LookupWaitMs);
            r.Address = Pick(name.Addresses);
            r.PcMissed = name.PcMissed;
            if (r.Address == null) { r.LookupWhy = name.Why.Length > 0 ? name.Why : "the name has no address"; return r; }

            bool missed = false;
            for (int i = 0; i < r.Ports.Length; i++)
            {
                // Main and this server can be the same port; it is tried once.
                int same = Array.IndexOf(r.Ports, r.Ports[i]);
                r.Tcp[i] = same < i ? r.Tcp[same] : Connect(r.Address, r.Ports[i], waitMs);
                if (r.Tcp[i] < 0) missed = true;
            }
            if (!pingAlways && !missed) return r;

            try
            {
                using (var ping = new Ping())
                {
                    PingReply reply = ping.Send(r.Address, waitMs);
                    if (reply != null && reply.Status == IPStatus.Success) r.Ping = reply.RoundtripTime;
                }
            }
            // A ping that cannot be sent is a ping with no reply: many hosts and
            // networks drop it, and the ports above decide whether the server
            // is up, so the reason is not worth a line.
            catch (PingException) { /* no reply, as above */ r.Ping = -1; }
            catch (InvalidOperationException) { /* no reply, as above */ r.Ping = -1; }
            return r;
        }

        /// <summary>
        /// Looks <paramref name="host"/> up, waiting at most
        /// <paramref name="waitMs"/>. For worker threads: it waits.
        /// </summary>
        public static Resolved Lookup(string host, int waitMs)
        {
            return LookupAsync(host, waitMs, CancellationToken.None).GetAwaiter().GetResult();
        }

        /// <summary>
        /// Asks Windows and Cloudflare's resolver for <paramref name="host"/>
        /// at the same moment and keeps the first address either gives. An
        /// address written as numbers is taken as it is.
        /// </summary>
        public static async Task<Resolved> LookupAsync(string host, int waitMs, CancellationToken stop)
        {
            var name = new Resolved { Host = (host ?? "").Trim() };
            if (name.Host.Length == 0) { name.Why = "no server name is set"; return name; }
            IPAddress literal;
            if (IPAddress.TryParse(name.Host, out literal))
            {
                name.Addresses = new[] { literal };
                return name;
            }
            var sw = Stopwatch.StartNew();
            using (var both = CancellationTokenSource.CreateLinkedTokenSource(stop))
            {
                // Each ask ends by this wait whatever its resolver does, and
                // says so in its answer, so the two awaits below end by it too.
                both.CancelAfter(waitMs);
                Task<Answer> pc = AskWindows(name.Host, waitMs, both.Token);
                Task<Answer> cf = AskCloudflare(name.Host, waitMs, both.Token);
                Task<Answer> first = await Task.WhenAny(pc, cf).ConfigureAwait(false);
                Answer a = await first.ConfigureAwait(false);
                Task<Answer> other = first == pc ? cf : pc;
                if (!a.Found)
                {
                    Answer b = await other.ConfigureAwait(false);
                    if (b.Found) { a = b; first = other; }
                    else name.Why = (first == pc ? a.Why : b.Why) + ", and " + (first == pc ? b.Why : a.Why);
                }
                if (a.Found)
                {
                    name.Addresses = a.Addresses;
                    name.By = first == pc ? "this PC" : "Cloudflare's resolver";
                    if (first == cf && pc.IsCompleted && !pc.Result.Found) name.PcMissed = pc.Result.Why;
                }
                // The one still asking has nothing left to give.
                both.Cancel();
            }
            name.Ms = sw.ElapsedMilliseconds;
            return name;
        }

        /// <summary>Windows' own lookup, the one every program on this PC uses.</summary>
        static async Task<Answer> AskWindows(string host, int waitMs, CancellationToken stop)
        {
            try
            {
                var a = new Answer { Addresses = await Dns.GetHostAddressesAsync(host, stop).ConfigureAwait(false) ?? new IPAddress[0] };
                if (!a.Found) a.Why = "this PC's own lookup failed (the name has no address)";
                return a;
            }
            catch (OperationCanceledException) when (stop.IsCancellationRequested)
            {
                // The wait ran out, or the other resolver answered first:
                // that is the whole of it, said in words.
                return new Answer { Why = "this PC's own lookup gave no answer in " + Seconds(waitMs) };
            }
            // Windows' error code, in the launcher's words: its own sentence is
            // never what a person reads (Failure.cs, #4633).
            catch (SocketException ex) { return new Answer { Why = "this PC's own lookup failed (" + Said(ex.SocketErrorCode) + ")" }; }
            catch (ArgumentException ex) { return new Answer { Why = "this PC's own lookup failed (the name is not one Windows can look up: " + ex.ParamName + ")" }; }
        }

        /// <summary>
        /// Cloudflare's resolver over HTTPS: its A records (IPv4) for
        /// <paramref name="host"/>. The game server's names have no others.
        /// </summary>
        static async Task<Answer> AskCloudflare(string host, int waitMs, CancellationToken stop)
        {
            try
            {
                using var ask = new HttpRequestMessage(HttpMethod.Get, ResolverUrl + "?name=" + Uri.EscapeDataString(host) + "&type=A");
                ask.Headers.Accept.ParseAdd("application/dns-json");
                using (HttpResponseMessage res = await resolver.SendAsync(ask, stop).ConfigureAwait(false))
                {
                    if (!res.IsSuccessStatusCode)
                        return new Answer { Why = "Cloudflare's resolver answered HTTP " + (int)res.StatusCode };
                    return FromJson(await res.Content.ReadAsStringAsync(stop).ConfigureAwait(false));
                }
            }
            catch (OperationCanceledException) when (stop.IsCancellationRequested)
            {
                // As above: the wait ran out, or this PC answered first.
                return new Answer { Why = "Cloudflare's resolver gave no answer in " + Seconds(waitMs) };
            }
            catch (HttpRequestException ex)
            {
                return new Answer { Why = "Cloudflare's resolver could not be reached (" + ex.HttpRequestError + ")" };
            }
            catch (JsonException ex)
            {
                return new Answer { Why = "Cloudflare's resolver gave an answer that could not be read (at byte " + ex.BytePositionInLine + ")" };
            }
        }

        /// <summary>
        /// The addresses in a resolver's JSON answer: Status 0 is an answer,
        /// 3 is no such name; each Answer row of type 1 is an IPv4 address.
        /// Rows of other types (the CNAME a name goes through) are passed by.
        /// </summary>
        static Answer FromJson(string json)
        {
            using (JsonDocument doc = JsonDocument.Parse(json))
            {
                JsonElement root = doc.RootElement, status, rows;
                int code = root.TryGetProperty("Status", out status) && status.ValueKind == JsonValueKind.Number ? status.GetInt32() : -1;
                if (code == 3) return new Answer { Why = "Cloudflare's resolver said there is no such name" };
                if (code != 0) return new Answer { Why = "Cloudflare's resolver could not answer (DNS status " + code + ")" };
                var found = new List<IPAddress>();
                if (root.TryGetProperty("Answer", out rows) && rows.ValueKind == JsonValueKind.Array)
                {
                    foreach (JsonElement row in rows.EnumerateArray())
                    {
                        JsonElement type, data;
                        IPAddress ip;
                        if (row.TryGetProperty("type", out type) && type.ValueKind == JsonValueKind.Number && type.GetInt32() == 1 &&
                            row.TryGetProperty("data", out data) && data.ValueKind == JsonValueKind.String &&
                            IPAddress.TryParse(data.GetString(), out ip))
                            found.Add(ip);
                    }
                }
                var a = new Answer { Addresses = found.ToArray() };
                if (!a.Found) a.Why = "Cloudflare's resolver has no address for it";
                return a;
            }
        }

        /// <summary>
        /// The address the game is given for a lookup: its first IPv4 one,
        /// since the game's connection speaks IPv4, else its first; null when
        /// the name did not look up.
        /// </summary>
        public static string ForGame(Resolved name)
        {
            IPAddress a = name == null ? null : Pick(name.Addresses);
            return a == null ? null : a.ToString();
        }

        /// <summary>
        /// Http.cs's ConnectCallback: every launcher request connects to the
        /// address Lookup gives for its host, so none of them waits on this
        /// PC's own lookup alone. A name that does not look up stops the
        /// request with the reason in words.
        /// </summary>
        public static async ValueTask<Stream> Open(SocketsHttpConnectionContext context, CancellationToken stop)
        {
            DnsEndPoint to = context.DnsEndPoint;
            Resolved name = await LookupAsync(to.Host, LookupWaitMs, stop).ConfigureAwait(false);
            if (!name.Found) throw new HttpRequestException("could not look up " + to.Host + ": " + name.Why);
            var s = new Socket(SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
            try
            {
                await s.ConnectAsync(name.Addresses, to.Port, stop).ConfigureAwait(false);
                return new NetworkStream(s, true);
            }
            catch (Exception)
            {
                s.Dispose();
                throw;
            }
        }

        // The game connects over IPv4, so an IPv4 address comes first.
        static IPAddress Pick(IPAddress[] all)
        {
            if (all == null) return null;
            foreach (IPAddress a in all) if (a.AddressFamily == AddressFamily.InterNetwork) return a;
            return all.Length > 0 ? all[0] : null;
        }

        static string Said(SocketError code)
        {
            switch (code)
            {
                case SocketError.HostNotFound: return "the name was not found";
                case SocketError.TryAgain: return "the name server did not answer";
                case SocketError.NoData: return "the name has no address";
                case SocketError.NoRecovery: return "the name server refused the lookup";
                case SocketError.NetworkDown:
                case SocketError.NetworkUnreachable: return "this PC is not on a network";
            }
            return "Windows stopped the lookup (" + code + ")";
        }

        static string Seconds(int ms)
        {
            return ms % 1000 == 0 ? (ms / 1000) + " seconds" : (ms / 1000.0).ToString("0.#", System.Globalization.CultureInfo.InvariantCulture) + " seconds";
        }

        /// <summary>Connect time to one port of the address, or -1 when it does not take the connection.</summary>
        static long Connect(IPAddress address, int port, int waitMs)
        {
            if (address == null || port <= 0) return -1;
            var sw = Stopwatch.StartNew();
            using (var c = new TcpClient(address.AddressFamily))
            {
                try
                {
                    IAsyncResult ar = c.BeginConnect(address, port, null, null);
                    if (ar.AsyncWaitHandle.WaitOne(waitMs) && c.Connected)
                    {
                        c.EndConnect(ar);
                        return sw.ElapsedMilliseconds;
                    }
                }
                catch (SocketException) { /* the port refused or could not be reached: it did not answer */ return -1; }
            }
            return -1;
        }

        /// <summary>The few words on the Play page's server chip and dropdown rows.</summary>
        public static string Short(Result r, int port)
        {
            switch (r.At(port))
            {
                case Where.Answers: return (r.Ping >= 0 ? r.Ping : r.TcpFor(port)) + " ms";
                case Where.NoName: return "name not found";
                default: return "no reply";
            }
        }

        /// <summary>
        /// What happened and what to do, for the status line and launcher.log.
        /// The same words come back while nothing changes, so a caller can say
        /// it once per change. Which resolver won is left out for that reason:
        /// it is only said when this PC's own lookup failed.
        /// </summary>
        public static string Line(Result r, int port)
        {
            string pc = r.PcMissed.Length > 0
                ? " The address came from Cloudflare's resolver, because " + r.PcMissed + "."
                : "";
            switch (r.At(port))
            {
                case Where.NoName:
                    return "This PC could not look up " + r.Host + ", so the server was never asked: " + r.LookupWhy + ". " +
                        NoNameAdvice;
                case Where.NoAnswer:
                    return r.Host + " is " + r.Address + ", and nothing there answered on port " + port + " or to a ping." + pc + " " +
                        NoAnswerAdvice;
                case Where.MachineOnly:
                    return r.Host + " is " + r.Address + " and its machine answers a ping, but nothing answered on port " + port +
                        "." + pc + " The server is probably not running. It is not something on this PC.";
                default:
                    return r.Host + " is " + r.Address + " and the server answers on port " + port + "." + pc;
            }
        }

        public const string NoNameAdvice =
            "The launcher asks this PC's own lookup and Cloudflare's resolver at the same time, so both failing means this PC " +
            "has no way out to the internet just now, or a firewall, VPN or router blocks both. If websites also fail to open, " +
            "restart your router and then this PC. If they open, check that no firewall or VPN on this PC blocks the launcher, " +
            "then press Play again. Vortex and the mods have nothing to do with it.";

        public const string NoAnswerAdvice =
            "The name lookup worked, so the server is down or restarting, or something between here and it blocks the port. " +
            "Wait a few minutes and look for a notice on the Discord. If everyone else can play, check that no firewall or VPN on this PC blocks the launcher.";
    }
}
