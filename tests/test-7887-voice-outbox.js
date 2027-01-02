// test-7887-voice-outbox.js
//
//     node tests/test-7887-voice-outbox.js
//
// With forward on (#7887) the launcher sends its microphone up the socket it
// holds to the voice service, and that socket takes one send at a time
// (VoiceSession.Write). The packets and the service's JSON messages went into
// one unbounded queue, so a socket that wrote slower than the microphone made
// frames kept every packet, 50 a second, and the talk key, a mute or a ping
// waited behind all of them (the review of #7920).
//
// launcher\app\VoiceForward.cs, VoiceOutbox, built the way the launcher is
// built (tests\launcher-csc.js) with a driver whose writer does not read, then
// reads:
//   1. with the writer stalled, 500 packets leave at most AudioBacklog
//      waiting, the newest, and count the rest as dropped;
//   2. a message queued after them is read before any of them, and no
//      message is ever dropped: 1000 of them come out whole and in order,
//      ahead of every packet;
//   3. a writer waiting on an empty outbox wakes for a message alone and for
//      a packet alone, and once the outbox is completed and read empty its
//      wait ends with false rather than hanging;
//   4. a writer that takes 20 ms per send, against a packet every 2 ms and a
//      message every 25 packets, never has more than AudioBacklog packets
//      waiting, and each message waits for at most the one send under way:
//      no packet is taken between the message being queued and read. It is
//      counted under one lock with the taking, not timed, since a busy
//      runner's thread pool and timers stretch every send past 20 ms
//      (#9778: 301 and 410 ms on gate shares whose 4 cores were at 100%);
//   5. a writer waiting on the voice loop is woken in the same step of the
//      loop that queued the message or packet, by a job posted from the
//      loop's own thread, never from a pool thread after the step has ended.
//      tests\voice-launcher steps the session's loop the same way
//      (ManualLoop), and reads what was sent once a step is drained, so a
//      wake that comes late is a ping or a failed write it never sees.
// VoiceSession.cs is read for its use of it: the microphone's packets go in
// through Audio, the messages through Text, and Write reads it.
//
// Writes only to the build folder tests\launcher-csc.js uses.
'use strict';
const fs = require('fs');
const path = require('path');
const lc = require('./launcher-csc');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'launcher', 'app');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// ---- VoiceSession uses it ------------------------------------------------------
const session = fs.readFileSync(path.join(APP, 'VoiceSession.cs'), 'utf8');
yes('the socket\'s outbox is a VoiceOutbox, not one unbounded queue', /public readonly VoiceOutbox Out = new VoiceOutbox\(\);/.test(session) && !/Channel\.CreateUnbounded<object>/.test(session));
yes('the microphone\'s packets go in through Audio', /up\.Out\.Audio\(VoiceForward\.Up\(/.test(session));
yes('messages and pings go through the same text queue',
    /QueueText\(Encoding\.UTF8\.GetString\(/.test(session) && /QueueText\(PingFrame\)/.test(session) &&
    /ws\.Out\.Text\(message\)/.test(session));
yes('Write reads it through WaitToReadAsync and TryRead', /while \(await s\.Out\.WaitToReadAsync\(\)\)/.test(session) && /while \(s\.Out\.TryRead\(out m\)\)/.test(session));
yes('the socket\'s summary counts the packets let go', /"audioDropped", s\.Out\.AudioDropped/.test(session));

// ---- built and run -------------------------------------------------------------
const driver = String.raw`
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;

namespace Thornswood
{
    static class OutboxTest
    {
        static void Yes(string what, bool ok) { Console.WriteLine((ok ? "PASS  " : "FAIL  ") + what); }
        static byte[] Packet(int n) { return new byte[] { VoiceForward.Audio, (byte)(n >> 8), (byte)n, 7 }; }
        static int Seq(byte[] p) { return (p[1] << 8) | p[2]; }

        static int Main()
        {
            int most = VoiceOutbox.AudioBacklog;

            // 1. the writer stalled: nothing is read while 500 packets come.
            var o = new VoiceOutbox();
            bool all = true;
            for (int i = 0; i < 500; i++) all &= o.Audio(Packet(i));
            Yes("1. every packet is taken while the writer is stalled", all);
            Yes("1. and " + (500 - most) + " of them are let go, counted as dropped (" + o.AudioDropped + ")", o.AudioDropped == 500 - most);

            // 2. a message queued after them goes first.
            o.Text("{\"t\":\"talk\",\"on\":false}");
            object first;
            Yes("2. a message queued after the packets is read before any of them", o.TryRead(out first) && first is string);
            var waiting = new List<int>();
            object m;
            while (o.TryRead(out m)) waiting.Add(m is byte[] ? Seq((byte[])m) : -1);
            Yes("1. at most " + most + " packets were waiting (" + waiting.Count + ")", waiting.Count == most);
            bool newest = waiting.Count == most;
            for (int i = 0; i < waiting.Count && newest; i++) newest = waiting[i] == 500 - most + i;
            Yes("1. and they are the newest, in order", newest);

            var o2 = new VoiceOutbox();
            for (int i = 0; i < 1000; i++) { o2.Audio(Packet(i)); o2.Text("m" + i); }
            int texts = 0; bool inOrder = true, beforeAudio = true, sawAudio = false;
            while (o2.TryRead(out m))
            {
                string s = m as string;
                if (s == null) { sawAudio = true; continue; }
                if (sawAudio) beforeAudio = false;
                if (s != "m" + texts) inOrder = false;
                texts++;
            }
            Yes("2. no message is dropped: 1000 come out (" + texts + ")", texts == 1000);
            Yes("2. in the order they were queued", inOrder);
            Yes("2. every one ahead of every packet", beforeAudio);

            // 3. waking, and ending.
            var o3 = new VoiceOutbox();
            Task<bool> w = o3.WaitToReadAsync();
            Thread.Sleep(50);
            Yes("3. a writer with nothing to read waits", !w.IsCompleted);
            o3.Text("hello");
            Yes("3. a message alone wakes it", w.Wait(2000) && w.Result);
            o3.TryRead(out m);
            w = o3.WaitToReadAsync();
            Thread.Sleep(50);
            o3.Audio(Packet(1));
            Yes("3. a packet alone wakes it", w.Wait(2000) && w.Result);
            o3.TryRead(out m);
            o3.Text("last");
            o3.Complete();
            Yes("3. once completed, nothing more is taken", !o3.Text("late") && !o3.Audio(Packet(2)));
            w = o3.WaitToReadAsync();
            Yes("3. what was waiting can still be read", w.Wait(2000) && w.Result && o3.TryRead(out m) && (string)m == "last");
            w = o3.WaitToReadAsync();
            Yes("3. and read empty, the wait ends with false rather than hanging", w.Wait(2000) && !w.Result);

            // 4. a slow writer against the microphone.
            var o4 = new VoiceOutbox();
            int maxWaiting = 0, queuedAudio = 0, written = 0;
            // Packets the writer has taken, and how many it had taken when
            // each message was queued. One lock orders the taking and the
            // queueing, so each count is exact; the packet already taken is
            // the send under way, and none may be taken after it.
            var gate = new object();
            var takenAt = new Dictionary<string, int>();
            int mostAhead = 0;
            Task writer = Task.Run(async delegate
            {
                while (await o4.WaitToReadAsync())
                {
                    while (true)
                    {
                        object next;
                        bool got;
                        int ahead = 0;
                        lock (gate)
                        {
                            got = o4.TryRead(out next);
                            if (got)
                            {
                                string s = next as string;
                                if (s != null) ahead = written - takenAt[s];
                                else written++;
                            }
                        }
                        if (!got) break;
                        if (ahead > mostAhead) mostAhead = ahead;
                        await Task.Delay(20);
                    }
                }
            });
            for (int i = 0; i < 400; i++)
            {
                o4.Audio(Packet(i));
                queuedAudio++;
                int now;
                lock (gate) now = queuedAudio - written - o4.AudioDropped;
                if (now > maxWaiting) maxWaiting = now;
                if (i % 25 == 0)
                {
                    string key = "msg" + i;
                    lock (gate) { takenAt[key] = written; o4.Text(key); }
                }
                Thread.Sleep(2);
            }
            o4.Complete();
            bool ended = writer.Wait(10000);
            Yes("4. the slow writer finishes once the outbox is completed", ended);
            // One may be in the writer's hands, between TryRead and its count.
            Yes("4. at most " + most + " packets wait at once (" + maxWaiting + ")", maxWaiting <= most + 1);
            Yes("4. packets were let go rather than kept (" + o4.AudioDropped + " of 400)", o4.AudioDropped > 0);
            Yes("4. each message waits for at most the send under way: no packet is taken between its queueing and its reading (" + mostAhead + ")", mostAhead == 0);

            // 5. the voice loop, stepped as tests\voice-launcher steps it.
            var loop = new StepLoop();
            var o5 = new VoiceOutbox();
            int read = 0;
            Task reader = null;
            loop.Step(delegate { reader = Read(o5, delegate { read++; }); });
            Yes("5. a writer with nothing to read waits on the loop", read == 0 && !reader.IsCompleted);
            loop.Step(delegate { o5.Text("{\"t\":\"ping\"}"); });
            Yes("5. a message queued in one step of the loop is read in that step (" + read + ")", read == 1);
            loop.Step(delegate { o5.Audio(Packet(1)); });
            Yes("5. and so is a packet (" + read + ")", read == 2);
            loop.Step(delegate { o5.Complete(); });
            Yes("5. completed, the writer ends in that step", reader.IsCompleted);
            Yes("5. every wake came to the loop from the loop's own thread, none from a pool thread (" + loop.OffThread + " did)", loop.OffThread == 0);

            Console.WriteLine("driver: done");
            return 0;
        }

        static async Task Read(VoiceOutbox o, Action took)
        {
            while (await o.WaitToReadAsync())
            {
                object next;
                while (o.TryRead(out next)) took();
            }
        }
    }

    /// <summary>
    /// The voice loop the way tests\voice-launcher's ManualLoop runs it: jobs
    /// on this thread, a step drained until nothing is queued. Counts every
    /// job posted from another thread, which would come after its step.
    /// </summary>
    sealed class StepLoop : SynchronizationContext
    {
        readonly Queue<Action> jobs = new Queue<Action>();
        readonly int thread = Environment.CurrentManagedThreadId;
        public int OffThread;

        public override void Post(SendOrPostCallback d, object state)
        {
            lock (jobs)
            {
                if (Environment.CurrentManagedThreadId != thread) OffThread++;
                jobs.Enqueue(delegate { d(state); });
            }
        }

        public void Step(Action job)
        {
            lock (jobs) jobs.Enqueue(job);
            SynchronizationContext was = Current;
            SetSynchronizationContext(this);
            try
            {
                while (true)
                {
                    Action next;
                    lock (jobs) { if (jobs.Count == 0) break; next = jobs.Dequeue(); }
                    next();
                }
            }
            finally { SetSynchronizationContext(was); }
        }
    }
}
`;

if (!lc.dotnet) {
  yes('the .NET SDK the launcher builds with is on this machine', false);
} else {
  let out = '';
  try {
    const dll = lc.build({ sources: [driver], files: [path.join(APP, 'VoiceForward.cs')], exe: true, main: 'Thornswood.OutboxTest' });
    yes('VoiceForward.cs builds with the driver, the way the launcher builds', true);
    out = lc.run(dll, []).stdout;
  } catch (e) {
    yes('VoiceForward.cs builds with the driver, the way the launcher builds', false);
    console.log('      ' + String(e.message).split('\n').slice(0, 12).join('\n      '));
  }
  for (const line of out.split(/\r?\n/)) {
    if (line.startsWith('PASS  ')) { pass++; console.log(line); }
    else if (line.startsWith('FAIL  ')) { fail++; console.log(line); }
  }
  if (out) yes('the driver ran to its end', /driver: done/.test(out));
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
