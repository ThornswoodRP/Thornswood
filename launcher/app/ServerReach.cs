using System;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Threading.Tasks;

namespace Thornswood
{
    /// <summary>
    /// Which step of reaching the game server failed: this PC looking up the
    /// server's name, or the address the lookup gave not answering (#8908).
    ///
    /// WHY THIS EXISTS. On 13 Dec 2026 a tester's Play page said "no reply"
    /// on Main and Dev and the game never got in, while Patrick and another
    /// tester joined both. Their launcher.log from 15 Nov to 13 Dec shows the
    /// PC's own name lookups failing at times: "No such host is known" for
    /// the game server's name (19 and 27 Nov), and in the same bouts for
    /// api.github.com, cdn.discordapp.com and stun.l.google.com, none of them
    /// ours. Every read of the game server here, and the game's own
    /// connection, goes there by that name (Config.ServerAddress), so a lookup that fails
    /// stops all of it, while thornswood.net, another name the launcher
    /// already holds a connection to, keeps answering. The ping looked the
    /// name up and connected in one step with one two second wait, so a
    /// failed lookup and a server that is down both came out as "no reply",
    /// and nothing in the log said which. Testers then changed things in
    /// Vortex until it worked, which changed nothing on the network.
    ///
    /// So the lookup is its own step with its own wait, and the connection
    /// goes to the address it gave. The Play page and launcher.log say which
    /// step failed and what to do about it. Nothing is looked up any other way
    /// and nothing is tried again: a lookup that fails is said, not stepped
    /// around.
    /// </summary>
    static class ServerReach
    {
        /// <summary>How long this PC's name lookup gets: Windows asks its DNS server again after one second and then each of them, so four seconds covers a lost answer or two.</summary>
        public const int LookupWaitMs = 4000;

        /// <summary>What the name lookup gave.</summary>
        public sealed class Look
        {
            public string Host = "";
            public IPAddress[] Addresses = new IPAddress[0];
            /// <summary>How long the lookup took, in milliseconds.</summary>
            public long Ms;
            /// <summary>Why it gave no address, in plain words; empty when it gave one.</summary>
            public string Why = "";
            public bool Found { get { return Addresses.Length > 0; } }
        }

        /// <summary>
        /// Looks <paramref name="host"/> up through Windows, waiting at most
        /// <paramref name="waitMs"/>. An address written as numbers is taken as
        /// it is.
        /// </summary>
        public static Look Lookup(string host, int waitMs)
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
            Task<IPAddress[]> ask = null;
            try { ask = Dns.GetHostAddressesAsync(look.Host); }
            catch (Exception ex) { look.Why = Failure.Why("ServerReach.Lookup", ex, look.Host); }
            if (ask != null)
            {
                // Waits for the lookup or the time, whichever is first, and
                // reads how the lookup ended without throwing it.
                Task.WhenAny(ask, Task.Delay(waitMs)).Wait();
                if (ask.Status == TaskStatus.RanToCompletion) look.Addresses = ask.Result ?? new IPAddress[0];
                else if (ask.IsFaulted) look.Why = Words(ask.Exception.InnerException ?? ask.Exception);
                else
                {
                    look.Why = "this PC's name lookup (DNS) gave no answer in " + Seconds(waitMs);
                    // It ends on its own later; how it ended is read then, so a
                    // failure is not raised unobserved.
                    ask.ContinueWith(t => Swallow.Note("ServerReach.Lookup, after its wait", t.Exception), TaskContinuationOptions.OnlyOnFaulted);
                }
            }
            look.Ms = sw.ElapsedMilliseconds;
            if (look.Addresses.Length == 0 && look.Why.Length == 0)
                look.Why = "this PC's name lookup (DNS) gave no address for it";
            return look;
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
                    "Until it looks up, nothing reaches the game server from this PC: not this launcher's " +
                    "server check and not the game's own connection, which shows as no reply on Play and " +
                    "the game never getting in. Vortex and the mods have nothing to do with it. The lookup " +
                    "is this PC's DNS, which the router or the internet provider sets; thornswood.net answering " +
                    "does not show it works, because that is another name the launcher already holds a " +
                    "connection to. Restarting the router can put a stuck one right, and Windows can be set to " +
                    "use another DNS server in the network adapter's settings.";
            }
            var up = new System.Collections.Generic.List<string>();
            var down = new System.Collections.Generic.List<string>();
            foreach (var a in answered)
            {
                if (a == null) continue;
                string part = a.Item1 + " (port " + a.Item2 + ")";
                if (a.Item3 >= 0) up.Add(part + " in " + a.Item3 + " ms"); else down.Add(part);
            }
            string lookup = host + " looked up in " + look.Ms + " ms";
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
            return down.Count == 0 ? AllAnswer : "silent " + string.Join(",", down);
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
