using System;

namespace Thornswood
{
    /// <summary>
    /// How many people are on the server right now.
    ///
    /// There is no way to ask a SkyMP server directly: its networking carries
    /// no status packet, and the first thing it will discuss is a connection.
    /// This used to read the old multiplayer mod's public server list, which is the
    /// right answer for a build that is not this one: SkyMP never reports to
    /// it, so the count sat at nothing forever and the Play page said so.
    ///
    /// The server does serve its own resources folder over HTTP, and the
    /// gamemode writes the count into it. So the answer comes from the server
    /// itself, over a port that is already open, with nothing new to install.
    /// </summary>
    static class Online
    {
        // The resources folder. Game traffic is UDP on its own port; this is
        // the little HTTP server beside it.
        public class Count
        {
            public bool Known;      // false when the server has not said yet
            public int Now;
            public int Max;
        }

        static Count cached;
        static DateTime cachedAt = DateTime.MinValue;

        /// <summary>
        /// Blocking. Call it off the UI thread. The answer is cached for a few
        /// seconds, because nobody needs this more often than that.
        /// </summary>
        public static Count Ask(Config cfg)
        {
            if (cached != null && (DateTime.UtcNow - cachedAt).TotalSeconds < 10) return cached;
            Count got = AskPort(cfg, SkyMp.ResourcePortFor(cfg), cfg != null && cfg.MaxOnline > 0 ? cfg.MaxOnline : 0);
            cached = got;
            cachedAt = DateTime.UtcNow;
            return got;
        }

        /// <summary>
        /// Who is awake on the other build's server (Main from Dev, or Dev from
        /// Main). Not cached with Ask, so the dropdown can refresh both sides.
        /// </summary>
        public static Count AskOther(Config cfg)
        {
            if (cfg == null) return new Count();
            int mine = SkyMp.ResourcePortFor(cfg);
            // Main resources are on 3000; Dev is game-port+1 (7788 when Dev is 7787).
            int other = mine == 3000 ? 7788 : 3000;
            // No fallback number: cfg.MaxOnline is this build's own server's,
            // and main and dev seat differently since 12 Oct (30 and 5), so
            // the other server's number is only ever the one it announces.
            return AskPort(cfg, other, 0);
        }

        // fallbackMax is config.json's copy of this server's seats, shown
        // until the server says its own.
        static Count AskPort(Config cfg, int resourcePort, int fallbackMax)
        {
            var got = new Count();
            got.Max = fallbackMax;
            string url = "";
            string why = null;
            // TEMPORARY #8963: how far a failed read of the server got
            string traced = null, tracedShape = null;
            // END TEMPORARY #8963
            Exception error = null;
            try
            {
                if (cfg != null && !string.IsNullOrEmpty(cfg.ServerAddress) && resourcePort > 0)
                {
                    url = "http://" + cfg.ServerAddress + ":" + resourcePort + "/online.json";
                    // A server that is up but has not written the file yet
                    // should not hold the page for thirty seconds: the answer
                    // has 2.5 seconds to start (Http).
                    byte[] raw;
                    // TEMPORARY #8963: how far a failed read of the server got
                    using (ReadTrace trace = ReadTrace.Watch(url))
                    {
                        raw = Http.GetOrNull(url, 2500, Http.DefaultReadMs, out why);
                        if (raw == null && trace != null) { traced = trace.Line(); tracedShape = trace.Shape; }
                    }
                    // END TEMPORARY #8963
                    if (raw != null)
                    {
                        int at = 0;
                        if (raw.Length >= 3 && raw[0] == 0xEF && raw[1] == 0xBB && raw[2] == 0xBF) at = 3;
                        string text = System.Text.Encoding.UTF8.GetString(raw, at, raw.Length - at);
                        var m = System.Text.RegularExpressions.Regex.Match(text, "\"now\"\\s*:\\s*(\\d+)");
                        if (m.Success)
                        {
                            got.Known = true;
                            got.Now = int.Parse(m.Groups[1].Value);
                        }
                        else why = "its online.json has no count in it";
                        // The most the server holds at once, in its own
                        // words (#481), over the feed's copy of it.
                        var mx = System.Text.RegularExpressions.Regex.Match(text, "\"max\"\\s*:\\s*(\\d+)");
                        int most;
                        if (mx.Success && int.TryParse(mx.Groups[1].Value, out most) && most > 0) got.Max = most;
                    }
                }
            }
            catch (Exception ex) { why = Failure.Plain(ex, null); error = ex; }
            SayWhenItChanges(resourcePort, url, why, error);
            // TEMPORARY #8963: how far a failed read of the server got
            SayTraceWhenItChanges(resourcePort, url, traced, tracedShape);
            // END TEMPORARY #8963
            return got;
        }

        // What the last ask of each port came back with: null when it read.
        static readonly System.Collections.Generic.Dictionary<int, string> lastWhy = new System.Collections.Generic.Dictionary<int, string>();

        /// <summary>
        /// The headcount's reason in launcher.log (#4350). It went to nothing,
        /// so "room for 30" on a server that was down, refusing or answering
        /// 404 looked the same as one that had not said yet. Asked every ten
        /// seconds and on every dropdown, so a line goes in when the answer
        /// changes (it fails, it fails another way, it reads again) and not on
        /// every ask while it stays the same. An exception the ask threw goes
        /// to launcher.log whole with that line, once, not on every ask (#4633).
        /// </summary>
        static void SayWhenItChanges(int port, string url, string why, Exception error)
        {
            string was;
            lock (lastWhy)
            {
                if (!lastWhy.TryGetValue(port, out was)) was = null;
                if (string.Equals(was, why, StringComparison.Ordinal)) return;
                lastWhy[port] = why;
            }
            if (error != null) Swallow.Note("Online.AskPort", error);
            if (why != null)
                Swallow.Say("Online.AskPort", "how many are awake could not be read from " + url + ": " + why +
                    ". The Play page shows no count until it reads. Said again when that changes.");
            else if (was != null)
                Swallow.Say("Online.AskPort", "how many are awake reads again from " + url + ".");
        }

        // TEMPORARY #8963: how far a failed read of the server got
        // What shape the last failed read of each port had (ReadTrace.Shape):
        // null when it read, or when nothing could be traced.
        static readonly System.Collections.Generic.Dictionary<int, string> lastShape = new System.Collections.Generic.Dictionary<int, string>();

        /// <summary>
        /// How far a failed read got, in launcher.log (#8963): the route,
        /// whether the connection was new or reused, and the connect and
        /// answer times, which the one wait in Http cannot tell apart. Said
        /// when the shape of the failure changes, not on every ask, as
        /// SayWhenItChanges does for the reason.
        /// </summary>
        static void SayTraceWhenItChanges(int port, string url, string traced, string shape)
        {
            lock (lastShape)
            {
                string was;
                if (!lastShape.TryGetValue(port, out was)) was = null;
                if (string.Equals(was, shape, StringComparison.Ordinal)) return;
                lastShape[port] = shape;
            }
            if (traced != null)
                Swallow.Say("Online.AskPort", "the read of " + url + " " + traced + ". Said again when that changes.");
        }
        // END TEMPORARY #8963

        /// <summary>
        /// What to put on the Play page: the server's own headcount, or
        /// nothing until it has read. It used to say "room for 30" from this
        /// launcher's own copy of the seats when the server did not answer,
        /// so the server line read "no reply · room for 30", which looked like
        /// an answer beside "no reply" (#8908). The seats are only shown as
        /// the server said them.
        /// </summary>
        public static string Line(Count c)
        {
            if (c == null || !c.Known) return "";
            return c.Now + (c.Max > 0 ? " of " + c.Max : "") + " awake";
        }
    }
}
