using System;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;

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
            public string LookupWhy = "";   // why the lookup failed, from Windows' error code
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

        /// <summary>
        /// Blocking: one lookup, then one ping and one connect to each port,
        /// each given waitMs. Call it off the UI thread.
        /// </summary>
        public static Result Look(string host, int[] ports, int waitMs)
        {
            var r = new Result();
            r.Host = host ?? "";
            r.Ports = ports ?? new int[0];
            r.Tcp = new long[r.Ports.Length];
            for (int i = 0; i < r.Tcp.Length; i++) r.Tcp[i] = -1;

            IPAddress[] all = null;
            try { all = Dns.GetHostAddresses(r.Host); }
            // Windows' error code, in the launcher's words: its own sentence is
            // never what a person reads (Failure.cs, #4633). A failed lookup
            // is an outcome this expects every half minute while it lasts, and
            // the caller writes the line once per change, so nothing is noted
            // here.
            catch (SocketException ex) { r.LookupWhy = Said(ex.SocketErrorCode); return r; }
            catch (ArgumentException) { /* a name Windows will not take is a failed lookup, said in LookupWhy */ r.LookupWhy = "the name is not one Windows can look up"; return r; }
            r.Address = Pick(all);
            if (r.Address == null) { r.LookupWhy = "the name has no address"; return r; }

            try
            {
                using (var ping = new Ping())
                {
                    PingReply reply = ping.Send(r.Address, waitMs);
                    if (reply != null && reply.Status == IPStatus.Success) r.Ping = reply.RoundtripTime;
                }
            }
            // A ping that cannot be sent is a ping with no reply: many hosts and
            // networks drop it, and the ports below decide whether the server
            // is up, so the reason is not worth a line.
            catch (PingException) { /* no reply, as above */ r.Ping = -1; }
            catch (InvalidOperationException) { /* no reply, as above */ r.Ping = -1; }

            for (int i = 0; i < r.Ports.Length; i++)
            {
                // Main and this server can be the same port; it is tried once.
                int same = Array.IndexOf(r.Ports, r.Ports[i]);
                r.Tcp[i] = same < i ? r.Tcp[same] : Connect(r.Address, r.Ports[i], waitMs);
            }
            return r;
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

        /// <summary>Connect time to one port of the address, or -1 when it does not take the connection.</summary>
        static long Connect(IPAddress address, int port, int waitMs)
        {
            if (address == null || port <= 0) return -1;
            var sw = System.Diagnostics.Stopwatch.StartNew();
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
        /// it once per change.
        /// </summary>
        public static string Line(Result r, int port)
        {
            switch (r.At(port))
            {
                case Where.NoName:
                    return "This PC could not look up " + r.Host + " (" + r.LookupWhy + "), so the server was never asked. " +
                        NoNameAdvice;
                case Where.NoAnswer:
                    return r.Host + " is " + r.Address + ", and nothing there answered on port " + port + " or to a ping. " +
                        NoAnswerAdvice;
                case Where.MachineOnly:
                    return r.Host + " is " + r.Address + " and its machine answers a ping, but nothing answered on port " + port +
                        ". The server is probably not running. It is not something on this PC.";
                default:
                    return r.Host + " is " + r.Address + " and the server answers on port " + port + ".";
            }
        }

        public const string NoNameAdvice =
            "That is this PC's or its network's name lookup, not the server. If websites also fail to open, restart your router and then this PC. " +
            "If only the server's name fails, set this PC's DNS server to your router's or a public one in Windows network settings, then press Play again.";

        public const string NoAnswerAdvice =
            "The name lookup worked, so the server is down or restarting, or something between here and it blocks the port. " +
            "Wait a few minutes and look for a notice on the Discord. If everyone else can play, check that no firewall or VPN on this PC blocks the launcher.";
    }
}
