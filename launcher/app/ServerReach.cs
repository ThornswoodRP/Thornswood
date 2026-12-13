using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace Thornswood
{
    /// <summary>
    /// How the launcher finds the game server's address, and which step of
    /// reaching it failed: the name not looking up, or the address it gave
    /// not answering (#8908).
    ///
    /// WHY THIS EXISTS. On 13 Dec 2026 a tester's Play page said "no reply"
    /// on Main and Dev and the game never got in, while Patrick and another
    /// tester joined both. Their launcher.log from 15 Nov to 13 Dec shows the
    /// PC's own name lookups failing at times: "No such host is known" for
    /// the game server's name (19 and 27 Nov), and in the same bouts for
    /// api.github.com, cdn.discordapp.com and stun.l.google.com, none of them
    /// ours. Every read of the game server here, and the game's own
    /// connection, went there by that name (Config.ServerAddress) through
    /// that one lookup, so when it failed all of it stopped, while
    /// thornswood.net, another name the launcher already held a connection
    /// to, kept answering. Testers then changed things in Vortex until it
    /// worked, which changed nothing on the network.
    ///
    /// So joining no longer hangs on this PC's own lookup (DNS) alone. Every
    /// name is asked of two resolvers at the same moment: Windows, and
    /// Cloudflare's public resolver over HTTPS, which is reached by its
    /// numbers (1.1.1.1), so no lookup stands in front of it, and which is
    /// the company that serves thornswood.net's own records. The first
    /// address either gives is used; neither waits for the other or is asked
    /// again. Http.cs connects every launcher request to the address this
    /// gives, and Play writes the address, not the name, into the game's
    /// client settings (AutoJoin), so the game connects without a lookup of
    /// its own. When both fail, the Play page and launcher.log say so and
    /// what it means.
    /// </summary>
    static class ServerReach
    {
        /// <summary>How long a lookup gets, for both resolvers together: Windows asks its DNS server again after one second and then each of them, so four seconds covers a lost answer or two.</summary>
        public const int LookupWaitMs = 4000;

        /// <summary>
        /// Cloudflare's resolver, by its numbers, answering in JSON
        /// (https://developers.cloudflare.com/1.1.1.1/encryption/dns-over-https/make-api-requests/dns-json/).
        /// A harness points it at a stand-in of its own.
        /// </summary>
        internal static string ResolverUrl = "https://1.1.1.1/dns-query";

        /// <summary>The resolver's own client: its address is numbers, so it never comes back through Lookup.</summary>
        static readonly HttpClient resolver = new HttpClient(new SocketsHttpHandler { UseCookies = false })
        {
            Timeout = Timeout.InfiniteTimeSpan
        };

        /// <summary>What the name lookup gave.</summary>
        public sealed class Look
        {
            public string Host = "";
            public IPAddress[] Addresses = new IPAddress[0];
            /// <summary>How long the lookup took, in milliseconds.</summary>
            public long Ms;
            /// <summary>Why it gave no address, in plain words; empty when it gave one.</summary>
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

        /// <summary>
        /// Looks <paramref name="host"/> up, waiting at most
        /// <paramref name="waitMs"/>. For worker threads: it waits.
        /// </summary>
        public static Look Lookup(string host, int waitMs)
        {
            return LookupAsync(host, waitMs, CancellationToken.None).GetAwaiter().GetResult();
        }

        /// <summary>
        /// Asks Windows and Cloudflare's resolver for <paramref name="host"/>
        /// at the same moment and keeps the first address either gives. An
        /// address written as numbers is taken as it is.
        /// </summary>
        public static async Task<Look> LookupAsync(string host, int waitMs, CancellationToken stop)
        {
            var look = new Look { Host = (host ?? "").Trim() };
            if (look.Host.Length == 0) { look.Why = "no server name is set"; return look; }
            IPAddress literal;
            if (IPAddress.TryParse(look.Host, out literal))
            {
                look.Addresses = new[] { literal };
                return look;
            }
            var sw = Stopwatch.StartNew();
            using (var both = CancellationTokenSource.CreateLinkedTokenSource(stop))
            {
                // Each ask ends by this wait whatever its resolver does, and
                // says so in its answer, so the two awaits below end by it too.
                both.CancelAfter(waitMs);
                Task<Answer> pc = AskWindows(look.Host, waitMs, both.Token);
                Task<Answer> cf = AskCloudflare(look.Host, waitMs, both.Token);
                Task<Answer> first = await Task.WhenAny(pc, cf).ConfigureAwait(false);
                Answer a = await first.ConfigureAwait(false);
                Task<Answer> other = first == pc ? cf : pc;
                if (!a.Found)
                {
                    Answer b = await other.ConfigureAwait(false);
                    if (b.Found) { a = b; first = other; }
                    else look.Why = (first == pc ? a.Why : b.Why) + ", and " + (first == pc ? b.Why : a.Why);
                }
                if (a.Found)
                {
                    look.Addresses = a.Addresses;
                    look.By = first == pc ? "this PC" : "Cloudflare's resolver";
                    if (first == cf && pc.IsCompleted && !pc.Result.Found) look.PcMissed = pc.Result.Why;
                }
                // The one still asking has nothing left to give.
                both.Cancel();
            }
            look.Ms = sw.ElapsedMilliseconds;
            return look;
        }

        /// <summary>Windows' own lookup, the one every program on this PC uses.</summary>
        static async Task<Answer> AskWindows(string host, int waitMs, CancellationToken stop)
        {
            try
            {
                var a = new Answer { Addresses = await Dns.GetHostAddressesAsync(host, stop).ConfigureAwait(false) ?? new IPAddress[0] };
                if (!a.Found) a.Why = "this PC's own lookup (DNS) gave no address for it";
                return a;
            }
            catch (OperationCanceledException) when (stop.IsCancellationRequested)
            {
                // The wait ran out, or the other resolver answered first:
                // that is the whole of it, said in words.
                return new Answer { Why = "this PC's own lookup (DNS) gave no answer in " + Seconds(waitMs) };
            }
            catch (Exception ex) { return new Answer { Why = Words(ex) }; }
        }

        /// <summary>
        /// Cloudflare's resolver over HTTPS: its A records (IPv4) for
        /// <paramref name="host"/>. The game server's names have no others.
        /// </summary>
        static async Task<Answer> AskCloudflare(string host, int waitMs, CancellationToken stop)
        {
            try
            {
                var ask = new HttpRequestMessage(HttpMethod.Get, ResolverUrl + "?name=" + Uri.EscapeDataString(host) + "&type=A");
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
            catch (Exception ex)
            {
                return new Answer { Why = "Cloudflare's resolver could not be reached: " + Failure.Why("ServerReach, Cloudflare's resolver", ex) };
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
                var found = new System.Collections.Generic.List<IPAddress>();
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
        /// since the game's connection speaks IPv4, else its first.
        /// </summary>
        public static string ForGame(Look look)
        {
            if (look == null || !look.Found) return null;
            foreach (IPAddress ip in look.Addresses)
                if (ip.AddressFamily == AddressFamily.InterNetwork) return ip.ToString();
            return look.Addresses[0].ToString();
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
            Look look = await LookupAsync(to.Host, LookupWaitMs, stop).ConfigureAwait(false);
            if (!look.Found) throw new HttpRequestException("could not look up " + to.Host + ": " + look.Why);
            var s = new Socket(SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
            try
            {
                await s.ConnectAsync(look.Addresses, to.Port, stop).ConfigureAwait(false);
                return new NetworkStream(s, true);
            }
            catch (Exception)
            {
                s.Dispose();
                throw;
            }
        }

        /// <summary>
        /// A TCP connect to <paramref name="port"/> on the addresses a lookup
        /// gave: how many milliseconds it took, or -1 when nothing answered in
        /// <paramref name="waitMs"/>.
        /// </summary>
        public static long Connect(Look look, int port, int waitMs)
        {
            if (look == null || !look.Found || port <= 0) return -1;
            var sw = Stopwatch.StartNew();
            try
            {
                // Both kinds of address on one socket where Windows has IPv6,
                // and IPv4 alone where it does not.
                using (var s = new Socket(SocketType.Stream, ProtocolType.Tcp))
                {
                    Task connect = s.ConnectAsync(look.Addresses, port);
                    Task.WhenAny(connect, Task.Delay(waitMs)).Wait();
                    if (connect.Status == TaskStatus.RanToCompletion && s.Connected) return sw.ElapsedMilliseconds;
                    // A refused or unreachable port is the answer here, not a
                    // fault of this code: it is the -1 the caller says in words.
                    if (!connect.IsCompleted)
                        connect.ContinueWith(t => { var seen = t.Exception; }, TaskContinuationOptions.OnlyOnFaulted);
                    else if (connect.IsFaulted) { var seen = connect.Exception; }
                }
            }
            catch (Exception ex) { Swallow.Note("ServerReach.Connect", ex); }
            return -1;
        }

        /// <summary>
        /// The words for the server line on Play when nothing answered:
        /// "lookup failed" when the name did not look up, else "no reply".
        /// </summary>
        public static string Short(Look look)
        {
            return look != null && !look.Found ? "lookup failed" : "no reply";
        }

        /// <summary>
        /// One line for launcher.log that says what this PC's way to the
        /// game server looks like now. <paramref name="answered"/> lists, for
        /// each server asked, its name, its port and the connect time (-1 for
        /// none).
        /// </summary>
        public static string Said(Look look, params Tuple<string, int, long>[] answered)
        {
            string host = look == null ? "" : look.Host;
            if (look == null || !look.Found)
            {
                return "This PC could not look up " + host + ", the game server's name: " +
                    (look == null ? "it was not asked" : look.Why) + ". " +
                    "The launcher asks this PC's own lookup (DNS) and Cloudflare's resolver over HTTPS at the same " +
                    "time, so both failing means this PC has no way out to the internet just now, or something on it " +
                    "or on its network blocks both: a firewall, a VPN, or the router. Until one of them answers, " +
                    "nothing reaches the game server from this PC. Vortex and the mods have nothing to do with it.";
            }
            var up = new System.Collections.Generic.List<string>();
            var down = new System.Collections.Generic.List<string>();
            foreach (var a in answered)
            {
                if (a == null) continue;
                string part = a.Item1 + " (port " + a.Item2 + ")";
                if (a.Item3 >= 0) up.Add(part + " in " + a.Item3 + " ms"); else down.Add(part);
            }
            string lookup = host + " looked up in " + look.Ms + " ms" + (look.By.Length > 0 ? " by " + look.By : "");
            if (look.PcMissed.Length > 0)
                lookup += " (" + look.PcMissed + ", so the game is given the address Cloudflare's resolver gave)";
            if (down.Count == 0)
                return "The game server answers from this PC: " + lookup + ", and " + string.Join(", ", up) + " answered.";
            string said = lookup + ", and the address it gave did not answer for " + string.Join(" or ", down) +
                " in " + Seconds(PingWaitMs) + ".";
            if (up.Count > 0)
                said += " " + string.Join(", ", up) + " answered, so the way from this PC to the server is open, and " +
                    string.Join(" and ", down.ConvertAll(d => d.Substring(0, d.IndexOf(" (")))) + " is not answering on its own.";
            else
                said += " Either the server is down, or something between this PC and the server drops its traffic: " +
                    "a firewall, a VPN, or the router.";
            return said;
        }

        /// <summary>The key of a ping where every server asked answered.</summary>
        public const string AllAnswer = "answers";

        /// <summary>
        /// Which way the ping came out, without its times: the same key twice
        /// in a row is nothing new to say.
        /// </summary>
        public static string Key(Look look, params Tuple<string, int, long>[] answered)
        {
            if (look == null || !look.Found) return "lookup";
            var down = new System.Collections.Generic.List<string>();
            foreach (var a in answered) if (a != null && a.Item3 < 0) down.Add(a.Item1);
            // This PC's own lookup failing while Cloudflare's answered is
            // worth one line of its own, even with every server answering.
            string pc = look.PcMissed.Length > 0 ? ", this PC's lookup missed" : "";
            return (down.Count == 0 ? AllAnswer : "silent " + string.Join(",", down)) + pc;
        }

        /// <summary>How long the Play page's connect to each server gets.</summary>
        public const int PingWaitMs = 2000;

        static string Words(Exception ex)
        {
            var se = ex as SocketException;
            if (se != null)
            {
                switch (se.SocketErrorCode)
                {
                    case SocketError.HostNotFound:
                        return "this PC's name lookup (DNS) said there is no such name";
                    case SocketError.TryAgain:
                        return "this PC's name lookup (DNS) could not get an answer and said to try again";
                    case SocketError.NoData:
                        return "this PC's name lookup (DNS) has no address for it";
                    case SocketError.NoRecovery:
                        return "this PC's name lookup (DNS) failed";
                }
            }
            return "this PC's name lookup (DNS) failed: " + Failure.Why("ServerReach.Lookup", ex);
        }

        static string Seconds(int ms)
        {
            return ms % 1000 == 0 ? (ms / 1000) + " seconds" : (ms / 1000.0).ToString("0.#", System.Globalization.CultureInfo.InvariantCulture) + " seconds";
        }
    }
}
