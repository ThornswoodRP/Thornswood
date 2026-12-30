using System;
using System.Buffers.Binary;
using System.Collections;
using System.Collections.Generic;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Threading;

namespace Thornswood {
static class TurnPermissionCases {
    sealed class Trace {
        readonly System.Diagnostics.Stopwatch elapsed = System.Diagnostics.Stopwatch.StartNew();
        readonly List<string> lines = new List<string>();
        public void Add(string line) {
            lock (lines) lines.Add($"+{elapsed.ElapsedMilliseconds} ms {line}");
        }
        // The ICE reader can finish a refusal as soon as SendTo returns.
        // A snapshot of that result must include the relay's reply.
        public void Send(Socket socket, byte[] bytes, EndPoint to, string line) {
            lock (lines) {
                socket.SendTo(bytes, to);
                lines.Add($"+{elapsed.ElapsedMilliseconds} ms {line}");
            }
        }
        public string Snapshot() {
            lock (lines) return string.Join(Environment.NewLine, lines);
        }
    }
    static int passed, failed;
    const BindingFlags Private = BindingFlags.Instance | BindingFlags.NonPublic;
    static void Check(string name, bool ok) { Console.WriteLine((ok ? "PASS " : "FAIL ") + name); if (ok) passed++; else failed++; }
    static void Tick(VoiceIce ice) { typeof(VoiceIce).GetMethod("Tick", Private).Invoke(ice, null); }
    static bool Wait(Func<bool> condition) { return SpinWait.SpinUntil(condition, 3000); }
    static bool Idle(VoiceIce ice) {
        lock (typeof(VoiceIce).GetField("gate", Private).GetValue(ice))
            return ((IDictionary)typeof(VoiceIce).GetField("serverWaits", Private).GetValue(ice)).Count == 0;
    }
    static long RefreshAt(VoiceIce ice) {
        lock (typeof(VoiceIce).GetField("gate", Private).GetValue(ice))
            return (long)typeof(VoiceIce).GetField("turnRefreshAt", Private).GetValue(ice);
    }

    // allocated: the lifetime the relay grants on Allocate. refreshMax: the
    // most it grants on any Refresh, whatever was asked (RFC 8656 8.3).
    // firstDue: when the first refresh is due. cadence: the bound every later
    // refresh must keep after a refreshMax grant.
    static void Run(uint allocated, uint refreshMax, long firstDue, long cadence, bool refuseAllocation = false, bool lastOnly = false) {
        long now = 1000000;
        Func<long> clock = () => Interlocked.Read(ref now);
        // Windows cannot route from VoiceIce's concrete default-source bind
        // to loopback. Use the same local interface, as test-1821 does: no
        // external endpoint or wildcard listener, and no production override.
        var local = (IPAddress)typeof(VoiceIce).GetMethod("DefaultLocal", BindingFlags.Static | BindingFlags.NonPublic).Invoke(null, null);
        var trace = new Trace();
        using var relay = new Relay(allocated, refreshMax, clock, local, trace, refuseAllocation, lastOnly);
        using var ice = new VoiceIce(true, clock);
        ice.Debug = line => trace.Add("VoiceIce: " + line.Replace(local.ToString(), "<fixture address>"));
        Check("fixture and native socket share the same concrete local address", ((IPAddress)typeof(VoiceIce).GetField("bound", Private).GetValue(ice)).Equals(local));
        // Retain the real reader, Allocate, Tick and authenticated TURN wire
        // paths; only stop the periodic timer so this clock has one owner.
        using (var drained = new ManualResetEvent(false)) {
            ((Timer)typeof(VoiceIce).GetField("timer", Private).GetValue(ice)).Dispose(drained);
            if (!drained.WaitOne(3000)) throw new Exception("The periodic ICE timer did not drain.");
        }
        bool gotRelay = false;
        ice.OnCandidate = line => { if (line.Contains(" typ relay ")) gotRelay = true; };
        var server = new IceServer { Turn = true, Host = local.ToString(), Port = relay.Port, User = Relay.User, Pass = Relay.Password };
        trace.Add("fixture called Gather");
        ice.Gather(new List<IceServer> { server });
        // #10165. Allocate calls Gathered in finally, after OnCandidate or
        // the reason it refused. Its lock publishes the callback's result.
        // Only a stuck worker needs a guard: each of the two Ask rounds
        // can use six seconds on top of waiting for a thread to run.
        var gate = typeof(VoiceIce).GetField("gate", Private).GetValue(ice);
        var gathered = typeof(VoiceIce).GetField("gathered", Private);
        bool ended = SpinWait.SpinUntil(() => {
            if (relay.Failure != null) return true;
            lock (gate) return (bool)gathered.GetValue(ice);
        }, TimeSpan.FromSeconds(30));
        if (!ended || relay.Failure != null || !gotRelay) {
            // Only a completed refusal can satisfy the wrapper's negative case.
            string result = !ended ? "ICE gathering did not finish." : relay.Failure != null
                ? "The isolated relay stopped reading." : "The isolated relay did not allocate.";
            throw new Exception(result + Environment.NewLine +
                "Relay Failure: " + (relay.Failure ?? "none recorded") + Environment.NewLine + trace.Snapshot());
        }
        if (refuseAllocation) throw new Exception("The fixture unexpectedly allocated.");
        if (lastOnly) {
            Check("the fourth copy of the same signed Allocate still yields a relay candidate",
                relay.SignedAllocates == 4 && relay.AllocationAlive && relay.BadAuthentication == 0 && relay.Failure == null);
            return;
        }
        // Candidates arrive after Allocate. Equal timestamps hid the missed
        // renewal when the candidate throttle was also four minutes.
        const long permissionDelay = 1000;
        Interlocked.Exchange(ref now, 1000000 + permissionDelay);
        ice.AddRemote("candidate:fixture 1 udp 1 127.0.0.2 45678 typ host", null);
        ice.AddRemote("candidate:other-port 1 udp 1 127.0.0.2 45679 typ host", null);
        // Connectivity checks are independent of this permission deadline.
        // The peer is loopback-only; no media/DTLS or external traffic is sent.
        lock (typeof(VoiceIce).GetField("gate", Private).GetValue(ice))
            ((IList)typeof(VoiceIce).GetField("pairs", Private).GetValue(ice)).Clear();
        ice.SetRemote("fixture", "fixture-ice-password");
        if (!Wait(() => relay.Permissions == 1 && Idle(ice))) throw new Exception("The initial authenticated permission transaction did not finish.");
        string label = "allocation " + allocated + "s, refresh grants " + refreshMax + "s: ";
        Check(label + "delayed permission coalesces candidates sharing an IP", relay.PermissionAlive && relay.Permissions == 1);
        long scheduled = RefreshAt(ice);
        Interlocked.Exchange(ref now, 1000000 + firstDue - 1); Tick(ice);
        // Tick updates its deadline synchronously before queueing wire work.
        // Check that too: counters alone could miss an unstarted early worker.
        Check(label + "no early refresh", RefreshAt(ice) == scheduled && Idle(ice) && relay.Refreshes == 0 && relay.Permissions == 1);
        Interlocked.Exchange(ref now, 1000000 + firstDue); Tick(ice);
        // Scheduled renewal is distinct from normal candidate suppression,
        // and still sends only one permission request per unique peer IP.
        int firstPermissions = 2;
        bool refreshed = Wait(() => relay.Refreshes == 1 && relay.Permissions == firstPermissions && Idle(ice));
        Check(label + "first due tick refreshes the allocation and due permissions", refreshed);
        // The next deadline comes from what this Refresh answer granted, not
        // from the Allocate grant or a fixed four minutes.
        Check(label + "first refresh answer sets the next deadline from its grant", Wait(() => RefreshAt(ice) == 1000000 + firstDue + cadence));
        if (firstDue == 240000) {
            // No Tick here: prove the permission survived its original expiry
            // before a later renewal could conceal an interruption.
            Interlocked.Exchange(ref now, 1000000 + permissionDelay + 300001);
            Check(label + "permission survives its original expiry without a later renewal", relay.PermissionAlive && relay.Permissions == firstPermissions);
        }
        // Successive refreshes: at each deadline the allocation and the peer
        // permission are still alive on the relay, nothing goes early, and
        // the deadline after it follows the grant again.
        bool early = false, lapsed = false, refreshedEach = true, followed = true;
        long due = firstDue;
        for (int round = 2; round <= 6; round++) {
            scheduled = RefreshAt(ice);
            Interlocked.Exchange(ref now, 1000000 + due + cadence - 1); Tick(ice);
            if (RefreshAt(ice) != scheduled || !Idle(ice) || relay.Refreshes != round - 1) early = true;
            due += cadence;
            Interlocked.Exchange(ref now, 1000000 + due);
            if (!relay.AllocationAlive || !relay.PermissionAlive) lapsed = true;
            Tick(ice);
            int permissions = firstPermissions + round - 1;
            if (!Wait(() => relay.Refreshes == round && relay.Permissions == permissions && Idle(ice))) refreshedEach = false;
            if (!Wait(() => RefreshAt(ice) == 1000000 + due + cadence)) followed = false;
        }
        Check(label + "later refreshes are not early", !early);
        Check(label + "allocation and permission are alive at every refresh", !lapsed);
        Check(label + "every later deadline refreshes the allocation and permissions", refreshedEach);
        Check(label + "every refresh answer sets the next deadline from its grant", followed);
        Check(label + "the relay never refused a request for a lapsed allocation", relay.Lapsed == 0);
        Check(label + "all requests use fixture authentication", relay.BadAuthentication == 0 && relay.Failure == null);
    }

    // #11146. The relay waits in its read until a datagram comes or its
    // socket is closed, and being closed there is its end, not a failure.
    static void Closes() {
        var trace = new Trace();
        var relay = new Relay(600, 600, () => 1000000, IPAddress.Loopback, trace, false, false);
        Check("the relay's read has no timeout to lose a datagram to", relay.ReadTimeout == 0);
        using (var sender = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp))
            sender.SendTo(new byte[] { 1 }, new IPEndPoint(IPAddress.Loopback, relay.Port));
        // Once it has answered for that datagram it is on its way back into
        // the read, with nothing else to come.
        bool read = Wait(() => trace.Snapshot().Contains("relay ignored a datagram"));
        relay.Dispose();   // Throws when the reader does not end.
        Check("closing the relay ends its reader and is not recorded as a failure", read && relay.Failure == null && !trace.Snapshot().Contains("relay reader stopped"));
    }

    static int Main(string[] args) {
        try {
            if (args.Length == 1 && args[0] == "refuse-allocation") {
                Run(600, 600, 240000, 240000, refuseAllocation: true);
                return 0;
            }
            Closes();
            // Normal grants keep the bounded four-minute cadence.
            Run(600, 600, 240000, 240000);
            Run(3600, 3600, 240000, 240000);
            // A relay that grants 120 seconds every time (#6578).
            Run(120, 120, 60000, 60000);
            // A relay that grants 600 on Allocate and shortens every Refresh
            // to 120: only the Refresh answer says so.
            Run(600, 120, 240000, 60000);
            // #10165. Let VoiceIce.Ask make its own last transmission
            // (after 0.5 + 1 + 2 seconds), without a sleep in the test.
            Run(600, 600, 240000, 240000, lastOnly: true);
        }
        catch (Exception ex) { Console.WriteLine("FAIL fixture: " + ex); failed++; }
        Console.WriteLine(passed + " passed, " + failed + " failed");
        return failed == 0 ? 0 : 1;
    }

    sealed class Relay : IDisposable {
        public const string User = "fixture-user", Password = "fixture-password";
        const string Realm = "fixture.invalid", Nonce = "fixture-nonce";
        readonly Socket socket;
        readonly Thread worker;
        readonly Func<long> clock;
        readonly uint allocated, refreshMax;
        readonly IPAddress local;
        readonly byte[] key = StunMessage.LongTermKey(User, Realm, Password);
        volatile bool closed;
        int permissions, refreshes, badAuthentication, lapsed;
        long expires, allocationExpires;
        public readonly int Port;
        public int ReadTimeout => socket.ReceiveTimeout;
        public volatile string Failure;
        readonly Trace trace;
        readonly bool refuseAllocation, lastOnly;
        int signedAllocates;
        public int SignedAllocates => Volatile.Read(ref signedAllocates);
        public int Permissions => Volatile.Read(ref permissions);
        public int Refreshes => Volatile.Read(ref refreshes);
        public int BadAuthentication => Volatile.Read(ref badAuthentication);
        public int Lapsed => Volatile.Read(ref lapsed);
        public bool PermissionAlive => clock() < Interlocked.Read(ref expires) && AllocationAlive;
        public bool AllocationAlive => clock() < Interlocked.Read(ref allocationExpires);
        public Relay(uint allocated, uint refreshMax, Func<long> clock, IPAddress local, Trace trace, bool refuseAllocation, bool lastOnly) {
            this.allocated = allocated; this.refreshMax = refreshMax; this.clock = clock; this.local = local;
            this.trace = trace; this.refuseAllocation = refuseAllocation; this.lastOnly = lastOnly;
            socket = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
            // No ReceiveTimeout (#11146): on Windows a read that times out can
            // take a datagram off the socket and still say it timed out, so
            // the next read never sees it. Dispose ends the read instead, as
            // it does VoiceIce's.
            socket.Bind(new IPEndPoint(local, 0));
            Port = ((IPEndPoint)socket.LocalEndPoint).Port;
            worker = new Thread(Read) { IsBackground = true }; worker.Start();
        }
        void Read() {
            try {
                var bytes = new byte[4096];
                byte[] allocationTid = null;
                while (!closed) {
                    EndPoint from = new IPEndPoint(IPAddress.Any, 0);
                    int count = socket.ReceiveFrom(bytes, ref from);
                    var request = StunMessage.Parse(bytes.AsSpan(0, count));
                    if (request == null || request.Class != StunMessage.Request) {
                        trace.Add("relay ignored a datagram that was not a request");
                        continue;
                    }
                    string username = request.GetString(StunMessage.AttrUsername);
                    bool authenticated = username == User;
                    string method = request.Method switch {
                        StunMessage.Allocate => "Allocate",
                        StunMessage.Refresh => "Refresh",
                        StunMessage.CreatePermission => "CreatePermission",
                        _ => "method " + request.Method
                    };
                    trace.Add("relay received " + method + " (" + (authenticated ? "with fixture username" :
                        username == null ? "without credentials" : "with unexpected username") + ")");
                    var answer = new StunMessage { Method = request.Method, Class = authenticated ? StunMessage.Success : StunMessage.Error, Tid = request.Tid };
                    if (!authenticated) {
                        answer.Add(StunMessage.AttrErrorCode, new byte[] { 0, 0, 4, 1 });
                        answer.AddString(StunMessage.AttrRealm, Realm); answer.AddString(StunMessage.AttrNonce, Nonce);
                    } else {
                        if (!request.IntegrityOk(key) || request.GetString(StunMessage.AttrNonce) != Nonce) {
                            Interlocked.Increment(ref badAuthentication);
                            trace.Add("relay dropped " + method + " (fixture authentication failed)");
                            continue;
                        }
                        if (lastOnly && request.Method == StunMessage.Allocate) {
                            allocationTid ??= request.Tid;
                            if (!allocationTid.AsSpan().SequenceEqual(request.Tid))
                                throw new Exception("Allocate changed transaction id between transmissions.");
                            int copy = Interlocked.Increment(ref signedAllocates);
                            if (copy < 4) {
                                trace.Add("relay withheld reply to signed Allocate " + copy);
                                continue;
                            }
                        }
                        if (refuseAllocation && request.Method == StunMessage.Allocate) {
                            answer.Class = StunMessage.Error;
                            answer.Add(StunMessage.AttrErrorCode, new byte[] { 0, 0, 5, 0 });
                        } else if (request.Method != StunMessage.Allocate && Interlocked.Read(ref allocationExpires) > 0 && !AllocationAlive) {
                            // The allocation expired: the relay has forgotten
                            // it and answers 437 Allocation Mismatch (RFC 8656 7).
                            Interlocked.Increment(ref lapsed);
                            answer.Class = StunMessage.Error;
                            answer.Add(StunMessage.AttrErrorCode, new byte[] { 0, 0, 4, 37 });
                        } else if (request.Method == StunMessage.Allocate) {
                            answer.AddXorAddress(StunMessage.AttrXorRelayed, new IPEndPoint(local, 34999));
                            answer.AddXorAddress(StunMessage.AttrXorMapped, (IPEndPoint)from);
                            answer.AddUInt(StunMessage.AttrLifetime, allocated);
                            Interlocked.Exchange(ref allocationExpires, clock() + allocated * 1000L);
                        } else if (request.Method == StunMessage.CreatePermission) {
                            if (request.GetXorAddress(StunMessage.AttrXorPeer) == null) throw new Exception("Missing permission peer.");
                            Interlocked.Exchange(ref expires, clock() + 300000); Interlocked.Increment(ref permissions);
                        } else if (request.Method == StunMessage.Refresh) {
                            uint requested = BinaryPrimitives.ReadUInt32BigEndian(request.Get(StunMessage.AttrLifetime));
                            uint granted = Math.Min(requested, refreshMax);
                            if (requested > 0) Interlocked.Increment(ref refreshes);
                            Interlocked.Exchange(ref allocationExpires, clock() + granted * 1000L);
                            answer.AddUInt(StunMessage.AttrLifetime, granted);
                        }
                    }
                    trace.Send(socket, answer.Write(authenticated ? key : null, true), from,
                        "relay sent " + method + (answer.Class == StunMessage.Error
                        ? " Error " + answer.ErrorCode() : " Success"));
                }
            } catch (Exception ex) {
                if (!closed) {
                    string reason = ex is SocketException se ? "SocketException (" + se.SocketErrorCode + ")" : ex.GetType().Name;
                    trace.Add("relay reader stopped: " + reason);
                    Failure = reason;
                }
            }
        }
        public void Dispose() { closed = true; socket.Dispose(); if (!worker.Join(1000)) throw new Exception("The fixture relay did not stop."); }
    }
}
}
