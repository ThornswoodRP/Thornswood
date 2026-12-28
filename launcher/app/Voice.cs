using System;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace Thornswood
{
    /// <summary>
    /// Proximity voice, moved out of the game and into the launcher.
    ///
    /// Everything here exists because of where the audio used to run. The voice
    /// page lived inside SkyrimPlatform's in-game CEF overlay, which is a
    /// browser with no permission UI, an autoplay policy that refuses to start
    /// playback without a click nobody can give it, and a focus flag that takes
    /// the keyboard away from the game. Positions, names and distances all
    /// worked there, because that is signalling. Audio never once did.
    ///
    /// Another server does not do it that way. Their in-game voice service only tracks
    /// push to talk, the socket and the HUD, and reports a launcher status of
    /// connected / micOk / talking. The microphone and the audio pipeline live
    /// in their launcher, which is Electron and therefore a real browser.
    ///
    /// This launcher held its audio in a hidden WebView2 page until #4823
    /// (voice-host.html), which needed Edge's runtime on the machine and, for
    /// its audio, the Windows Media components the N editions of Windows do
    /// not have. It has no browser now. VoiceSession.cs is that page in C#,
    /// with the same protocol to the same voice service: the microphone and
    /// speakers through WASAPI (VoiceAudio.cs), the connections through ICE
    /// and DTLS-SRTP (VoiceIce.cs, VoicePeer.cs), Opus through Concentus, and
    /// the page's panner and gain in our own mixer (VoiceMix.cs). This class
    /// is what it always was: the launcher's side, which hands voice its
    /// config and join tokens, and carries push to talk, the mute list and
    /// the status between voice and the game.
    /// </summary>
    static class Voice
    {
        static volatile VoiceSession session;
        static VoiceGameProcess voiceGame;
        public static bool Playing => session != null;
        static Action<string> logger = delegate { };

        /// <summary>
        /// Straight to launcher.log, never to the status line.
        ///
        /// Voice reports things that matter when voice is broken and
        /// matter to nobody the rest of the time: which stage of the connection
        /// each pair of people is at, several times a minute, named by peer id.
        /// That belongs in the file somebody sends me when it goes wrong, not on
        /// the one line they are actually reading.
        /// </summary>
        static void Quiet(string m)
        {
            LauncherLog.Line(m);
        }

        /// <summary>
        /// Every line goes through here, and this is not tidiness.
        ///
        /// The launcher's Log writes to a control in the window, so calling it
        /// from any thread but the window's throws. Almost everything here runs
        /// off that thread: the voice thread, the token fetches and the push to
        /// talk listener. An unhandled exception on a threadpool thread does not
        /// show a dialog or write a line, it takes the whole process down
        /// without a word, which is a launcher that opens and vanishes a few
        /// seconds later with a log that simply stops. So a line from anywhere
        /// else is handed to the window's thread (Avalonia's dispatcher).
        /// </summary>
        static void Say(string m)
        {
            try
            {
                var d = Avalonia.Threading.Dispatcher.UIThread;
                if (!d.CheckAccess())
                {
                    d.Post(delegate
                    {
                        try { logger(m); } catch (Exception ex) { Swallow.Note("Voice.Say, invoke logger", ex); }
                    });
                    return;
                }
                logger(m);
            }
            catch (Exception ex) { Swallow.Note("Voice.Say", ex); }
        }

        // Held by reference, not copied. The launcher rewrites these in place
        // when version.json says the server moved, and voice should follow.
        static Config conf;
        static string lastPeers = "", lastStatus = "";

        // What the game's indicator asks about. It has no microphone and no
        // peer connections any more, so the only honest answer comes from here.
        static volatile bool micOk;
        // The microphone is open and push to talk held, but it gives nothing
        // but digital silence, so nobody hears a word (#6470, MicSilence).
        static volatile bool micSilent;
        static volatile bool talking;
        static volatile int peerCount;
        static volatile string voiceMode = "local";

        static bool started;

        /// <summary>
        /// Ends voice on the way out: every connection closed, the relay's
        /// addresses handed back, the microphone and speakers let go.
        /// </summary>
        public static void Stop()
        {
            GameEnded();
        }

        /// <summary>
        /// Start the game bridge. It also carries chat and queue tokens, so it
        /// is available before a character enters the world.
        /// </summary>
        public static void Start(Action<string> log, Config config)
        {
            if (started) return;
            started = true;
            conf = config;
            logger = log;

            try
            {
                StartFileChannel();
            }
            catch (Exception ex)
            {
                Say("Voice: did not start: " + Failure.Say("Voice, starting", ex));
            }
        }

        /// <summary>Start or retarget native voice after the game chooses a character.</summary>
        public static void PlayCharacter(int profile, long pickedAt)
        {
            if (profile <= 0 || conf == null) return;
            string host = conf.ServerAddress;
            if (string.IsNullOrEmpty(host)) return;
            string port = string.IsNullOrEmpty(conf.VoicePort) ? "7778" : conf.VoicePort;
            string want = host + ":" + port + ":" + profile;

            try
            {
                lock (tokenLock)
                {
                    if (want == lastConfig && session != null) return;
                    if (session == null)
                    {
                        var process = Checks.FindVoiceGame();
                        if (process == null) return;
                        var watch = new VoiceGameProcess(process, EndGameVoice);
                        try
                        {
                            if (!watch.Watch(pickedAt)) return;
                            VoiceSession opened = null;
                            // With the engine that turns this person's own voice into
                            // words, for the captions over their head (#7844).
                            opened = new VoiceSession((kind, text) => OnSessionEvent(opened, kind, text), conf,
                                                      new VoiceSession.World { Words = VoiceWordsEngine.Open });
                            session = opened;
                            voiceGame = watch;
                            mutedSeen = null;
                            // After it is the session, so a change made on the
                            // channel's thread meanwhile reaches it one way or
                            // the other.
                            opened.Choices(VoicePage.Gain(volume), noiseFilter);
                        }
                        finally { if (voiceGame != watch) watch.Dispose(); }
                    }
                    lastConfig = want;
                    int seq = ++configSeq;
                    VoiceSession active = session;
                    ThreadPool.QueueUserWorkItem(delegate
                    {
                        try { SendConfig(active, seq, host, port, profile); }
                        catch (Exception ex) { Swallow.Note("Voice.PlayCharacter, send", ex); }
                    });
                }
            }
            catch (Exception ex) { Say("Voice: did not start: " + Failure.Say("Voice, character choice", ex)); }
        }

        /// <summary>Leave the voice room and release audio when Skyrim exits.</summary>
        public static void GameEnded() { EndGameVoice(null); }

        static void EndGameVoice(VoiceGameProcess ending)
        {
            VoiceSession old;
            VoiceGameProcess game;
            lock (tokenLock)
            {
                old = session;
                if (old == null || (ending != null && ending != voiceGame)) return;
                old.Silence();
                game = voiceGame;
                voiceGame = null;
                configSeq++;
                session = null;
                lastConfig = "";
                tokenHost = tokenPort = "";
                tokenProfile = 0;
                micOk = micSilent = talking = false;
                peerCount = 0;
                voiceMode = "local";
                lastPeers = lastStatus = "";
                WriteChannel("voice-ptt.txt", "0 local");
                PublishStatus();
            }
            try { game.Dispose(); }
            catch (Exception ex) { Swallow.Note("Voice.GameEnded, game watch", ex); }
            try { old.Dispose(); }
            catch (Exception ex) { Swallow.Note("Voice.GameEnded, session", ex); }
        }

        /// <summary>
        /// A short lived token saying which profile this launcher may join as.
        /// </summary>
        /// <remarks>
        /// The voice port used to believe whatever the join message said its
        /// profile was, and that number is the whole of somebody's identity
        /// here. Anybody who could reach the port was anybody they liked: they
        /// heard every conversation in the world, spoke as somebody else, and
        /// read every person's position off the roster.
        ///
        /// The Discord ticket is what proves anything. The voice service asks
        /// the site whether that ticket owns this profile and signs the answer,
        /// and voice sends what comes back instead of a bare number.
        ///
        /// Empty on any failure, deliberately. The service refuses a
        /// connection without one (#1303, #1337), so this is the difference
        /// between voice and no voice, and the caller says which.
        ///
        /// One token opens one connection and is good for two minutes
        /// (#1322), so this is called for each connection, just before it
        /// opens: PageToken for the launcher's voice, PassTokenAsk for the game.
        /// </remarks>
        static string FetchToken(string host, string port, long profile, Action<string> log)
        {
            string ticket = "";
            try { ticket = Discord.Ticket; } catch { ticket = ""; }
            if (ticket == null) ticket = "";
            if (ticket.Length == 0)
            {
                if (log != null) log("Voice: not linked to Discord, so no join token. " + Discord.NotLinked());
                return "";
            }

            // Through Caddy, the only way in (#1304). With no config yet there
            // is no address at all, so no token.
            if (conf == null)
            {
                if (log != null) log("Voice: no voice address yet, so no join token.");
                return "";
            }
            string url = conf.VoiceBase() + "/token";

            // The ticket only ever goes over https (To Do 144). It is a thirty
            // day credential, as good as this person's Discord account to the
            // site, and it sits under DPAPI on disk; every other place that
            // sends it goes to Discord.Site, which is https. This one follows
            // VoiceBase, which fell back to http://address:port whenever
            // VoiceUrl was empty: a new install until its first update check
            // had filled it in, and the rollback the feed could order by
            // sending voiceUrl empty. Both would have posted the ticket here in
            // the clear. VoiceBase is always https since #1304, and this check
            // stays so nothing but https ever carries the ticket.
            if (!url.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            {
                if (log != null) log("Voice: no join token, because the voice address is not https and the Discord ticket only goes over https. Voice may be refused.");
                return "";
            }

            string body = "{\"profileId\":" + profile.ToString(CultureInfo.InvariantCulture) +
                          ",\"ticket\":\"" + JsonEscape(ticket) + "\"}";
            try
            {
                using (var req = new HttpRequestMessage(HttpMethod.Post, url))
                {
                    req.Content = new StringContent(body, Encoding.UTF8, "application/json");
                    using (HttpResponseMessage resp = TokenHttp.Send(req))
                    {
                        if (resp.StatusCode == HttpStatusCode.Forbidden)
                        {
                            string why;
                            using (var r = new StreamReader(resp.Content.ReadAsStream(), Encoding.UTF8))
                            {
                                why = r.ReadToEnd();
                            }
                            if (log != null) log("Voice: no join token: " + Refusal(why, profile));
                            return "";
                        }
                        if (!resp.IsSuccessStatusCode)
                        {
                            if (log != null) log("Voice: could not get a join token (the server answered " + (int)resp.StatusCode + ").");
                            return "";
                        }
                        string text;
                        using (var r = new StreamReader(resp.Content.ReadAsStream(), Encoding.UTF8))
                        {
                            text = r.ReadToEnd();
                        }
                        Match m = Regex.Match(text, "\"token\"\\s*:\\s*\"([^\"]+)\"");
                        if (!m.Success)
                        {
                            if (log != null) log("Voice: the service answered without a token.");
                            return "";
                        }
                        // Never the token itself. It is what somebody would need to
                        // join as this person, and the log is a file on disk.
                        if (log != null) log("Voice: got a join token for profile " + profile);
                        return m.Groups[1].Value;
                    }
                }
            }
            catch (Exception e)
            {
                if (log != null) log("Voice: could not get a join token (" + Failure.Why("Voice, the join token", e, "thornswood.net") + ").");
                return "";
            }
        }

        /// <summary>
        /// The voice service's 403 in words. It carries the site's why
        /// (owns() in voice-server.js); this said "this Discord account does
        /// not own profile" for every one of them, which on One on 8 Nov was a
        /// profile nobody held and a sign-in the site no longer took.
        /// </summary>
        public static string Refusal(string why, long profile)
        {
            switch ((why ?? "").Trim())
            {
                case "ticket":
                    return "the site no longer accepts the Discord sign-in on this PC. Press Connect Discord to sign in again.";
                case "role":
                    return "the site says this Discord account is not allowed in: not accepted yet, or banned.";
                case "somebody else":
                    return "profile " + profile + " belongs to another Discord account.";
                case "a ticket only goes over https":
                    return "the voice address is not https, and the Discord sign-in only goes over https.";
                default:
                    return "the voice service refused profile " + profile + " and gave no reason the launcher knows.";
            }
        }

        /// <summary>
        /// One client for every token fetch, with the five seconds the old
        /// request had, in place of a client per fetch.
        /// </summary>
        static readonly HttpClient TokenHttp = new HttpClient { Timeout = TimeSpan.FromSeconds(5) };

        /// <summary>Quote anything that would end a JSON string early.</summary>
        static string JsonEscape(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            var b = new StringBuilder(s.Length + 8);
            for (int i = 0; i < s.Length; i++)
            {
                char c = s[i];
                if (c == '"' || c == '\\') { b.Append('\\'); b.Append(c); }
                else if (c < ' ') { b.Append(' '); }
                else { b.Append(c); }
            }
            return b.ToString();
        }

        /*
          Who voice's tokens are for: the host, port and profile of
          the last config sent. Written when a config goes out and read when
          voice asks for a token, on different threads, hence the lock.
        */
        static string tokenHost = "";
        static string tokenPort = "";
        static long tokenProfile = 0;
        static int tokenConfigSeq;
        static readonly object tokenLock = new object();

        /// <summary>
        /// A join token for the launcher's voice, which is about to connect.
        /// </summary>
        /// <remarks>
        /// Issue #1322. A token opens one connection and is good for two
        /// minutes, so voice asks for one before every try instead of
        /// keeping one. The renewal every half hour and the fetch after a
        /// refusal (#409) went with the hour long token they kept alive.
        /// Voice always gets an answer, an empty token and why when the fetch
        /// failed, so it never waits on one that is not coming, and its own
        /// backoff decides when to ask again.
        /// </remarks>
        static void PageToken(VoiceSession active, int seq)
        {
            string token = "";
            string why = "";
            try
            {
                string host, port;
                long profile;
                lock (tokenLock)
                {
                    if (session != active || seq != configSeq || seq != tokenConfigSeq) return;
                    host = tokenHost;
                    port = tokenPort;
                    profile = tokenProfile;
                }
                if (profile <= 0 || host.Length == 0) { why = "no character yet"; }
                else
                {
                    token = FetchToken(host, port, profile, Quiet);
                    if (token.Length == 0) { why = "the launcher could not get one, launcher.log says why"; }
                }
            }
            finally
            {
                lock (tokenLock)
                {
                    if (session == active && seq == configSeq && seq == tokenConfigSeq) active.Token(token, why);
                }
            }
        }

        /// <summary>
        /// A join token for the game, which asked for one by writing
        /// voice-token-ask.txt, "&lt;profile id&gt; &lt;stamp&gt;", and reads it
        /// back out of voice-token.txt.
        /// </summary>
        /// <remarks>
        /// Issue #1322. The game's chat holds its own connection to the voice
        /// service and has no Discord ticket. It used to be handed this
        /// launcher's own hour long token in voice-token.txt and present it on
        /// every reconnect. Now it asks, through the folder push to talk
        /// already uses, at the moment it is about to connect. The profile is
        /// the game's word, and that is enough: the service asks the site
        /// whether this Discord account owns it, so asking for somebody else's
        /// gets nothing. Fetched off the channel's thread, because the fetch
        /// can take seconds and push to talk cannot wait behind it. A failed
        /// fetch writes nothing; the game asks again on its own next try.
        /// </remarks>
        static volatile string askSeen;

        static void PassTokenAsk(string[] dirs)
        {
            string now = FromGame(dirs, "voice-token-ask.txt")?.Trim();
            if (string.IsNullOrEmpty(now) || now == askSeen) return;
            askSeen = now;

            long profile = 0;
            Match m = Regex.Match(now, "^([0-9]+)");
            if (m.Success) { long.TryParse(m.Groups[1].Value, NumberStyles.None, CultureInfo.InvariantCulture, out profile); }
            if (profile <= 0)
            {
                Quiet("Voice: the game asked for a join token without saying for whom");
                return;
            }
            string host = conf == null ? "" : conf.ServerAddress;
            string port = conf == null ? "" : conf.VoicePort;
            if (string.IsNullOrEmpty(port)) port = "7778";
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    string token = FetchToken(host, port, profile, Quiet);
                    if (token.Length > 0) { WriteChannel("voice-token.txt", token); }
                }
                catch (Exception ex) { Swallow.Note("Voice.PassTokenAsk", ex); }
            });
        }

        // Guarded by tokenLock along with the session and token destination.
        static string lastConfig = "";
        static int configSeq;

        static void SendConfig(VoiceSession active, int seq, string host, string port, long profile)
        {
            // The ticket stays in the launcher, and the fetch must not hold
            // the session open if Skyrim closes while the request is running.
            string token = FetchToken(host, port, profile, Say);
            string vbase = conf.VoiceBase();
            string vsock = conf.VoiceSocket();
            lock (tokenLock)
            {
                if (session != active || seq != configSeq) return;
                tokenHost = host;
                tokenPort = port;
                tokenProfile = profile;
                tokenConfigSeq = seq;
                active.Configure(profile, "", token, vbase, vsock);
            }
        }

        /// <summary>
        /// What voice reports, as the page's host(kind, text) reported it:
        /// talking, debug, token, peers, status, and everything else a line
        /// for the log. Called on the voice thread.
        /// </summary>
        static void OnSessionEvent(VoiceSession active, string kind, string text)
        {
            lock (tokenLock)
            {
                if (active == null || session != active) return;
                HandleSessionEvent(active, kind, text);
            }
        }

        static void HandleSessionEvent(VoiceSession active, string kind, string text)
        {
            if (text == null) text = "";
            // Push to talk flips many times a minute and the peer count
            // repeats itself constantly. Neither belongs in a log a person
            // reads, and an unlabelled "Voice: 0" belongs there least of all.
            if (kind == "talking") { talking = text == "1"; PublishStatus(); return; }

            if (kind == "debug") { Quiet("Voice: " + text); return; }

            // Voice is about to connect and needs a token of its own
            // (#1322). Fetched off this thread, and always answered.
            if (kind == "token")
            {
                int seq = configSeq;
                if (seq != tokenConfigSeq) return;
                ThreadPool.QueueUserWorkItem(delegate
                {
                    try { PageToken(active, seq); } catch (Exception ex) { Swallow.Note("Voice.OnSessionEvent, token", ex); }
                });
                return;
            }

            if (kind == "peers")
            {
                int n; int.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out n); peerCount = n;
                PublishStatus();
                if (text == lastPeers) return;
                lastPeers = text;
                Say("Voice: " + text + (text == "1" ? " peer connected" : " peers connected"));
                return;
            }

            if (kind == "micsilent")
            {
                bool now = text == "1";
                if (now == micSilent) return;
                micSilent = now;
                PublishStatus();
                Say(now ? "Voice: your microphone is sending no sound, so nobody can hear you. Choose another " +
                          "microphone under Microphone in the launcher's settings, then restart the launcher."
                        : "Voice: your microphone is sending sound again");
                return;
            }

            if (kind == "status")
            {
                if (text == "mic ready") micOk = true;
                if (text == "no microphone") micOk = false;
                PublishStatus();
                if (text == lastStatus) return;
                lastStatus = text;
                Say("Voice: " + text);
                return;
            }

            Say("Voice: " + text);
        }


        // ------------------------------------------------------------------
        // The file channel, the one way the game and this launcher talk.
        //
        // The game's voice page is loaded from file://, an opaque origin, so
        // a fetch from it to a port on this machine is a private network
        // request that Chromium may refuse with nothing in any log. Until
        // #4667 the launcher also listened on a loopback port for that page
        // (voice-port.txt, /ptt, /mode, /status), as a second route beside
        // these files. Since #7002 the game holds no voice client and asks no
        // port, so the port went. These three carry the rest, beside the
        // join token files (PassTokenAsk):
        //
        //   voice-status.txt   written here, read by the game
        //                      "<mic> <peers> <talking> <mode> <silent>"
        //   voice-ptt.txt      written by the game, read here
        //                      "<on> <mode>"
        //   voice-muted.txt    written by the game, read here
        //                      "<profileId> <profileId> ...", who is muted
        //
        // And two for the Voice page of the game's Settings, voice-settings.txt
        // and voice-mics.txt, which VoicePage.cs describes.
        // ------------------------------------------------------------------

        /// <summary>
        /// Where the three voice files live: Data\Platform inside the game
        /// folder first, then the Profile folder.
        ///
        /// The Profile folder was the only home, and the game plugin reached
        /// it as "../Profile" from the game folder. That is right when the
        /// game is Root\Game and nowhere else. On a collection install the
        /// game is the Steam copy, "../Profile" from there does not exist, and
        /// the plugin never found voice-status.txt: the game's indicator sat on
        /// LISTENING ONLY while this launcher was connected with the
        /// microphone open. Push to talk went the same way, into a file
        /// nothing read.
        ///
        /// Data\Platform is the one place both ends find without knowing
        /// anything about the other: the plugin runs with the game folder as
        /// its working directory, and this side knows Paths.Game. Both are
        /// written, so an older plugin on the old layout still works.
        /// </summary>
        static string[] ChannelDirs()
        {
            string game = "";
            try { game = Path.Combine(Paths.Game, "Data\\Platform"); } catch (Exception ex) { Swallow.Note("Voice.ChannelDirs, game path", ex); }
            if (game.Length > 0 && Directory.Exists(game)) return new string[] { game, Paths.ProfileDir };
            return new string[] { Paths.ProfileDir };
        }

        // The game writes and reads these files whenever it likes, and writes
        // a line once. File.ReadAllText and WriteAllText refuse other writers
        // while they hold a file, so the game's write was the one that failed
        // when both met on one. Neither of these refuses anybody.
        static FileStream Shared(string file, FileMode mode, FileAccess access)
        {
            return new FileStream(file, mode, access, FileShare.ReadWrite | FileShare.Delete);
        }

        internal static string ReadShared(string file)
        {
            using (var r = new StreamReader(Shared(file, FileMode.Open, FileAccess.Read))) return r.ReadToEnd();
        }

        internal static void WriteShared(string file, string text)
        {
            byte[] all = Encoding.UTF8.GetBytes(text);
            using (FileStream w = Shared(file, FileMode.Create, FileAccess.Write)) w.Write(all, 0, all.Length);
        }

        static void WriteChannel(string name, string text)
        {
            foreach (string d in ChannelDirs())
            {
                try { WriteShared(Path.Combine(d, name), text); } catch (Exception ex) { Swallow.Note("Voice.WriteChannel, write", ex); }
            }
        }

        static string lastStatusLine = "";

        /// <summary>
        /// Puts the current state where the game can read it. Cheap enough to
        /// call on every change, and it writes nothing when nothing moved.
        /// </summary>
        static void PublishStatus()
        {
            try
            {
                // The fifth word came with #6470; a game older than that reads
                // the first four and leaves it.
                string line = (micOk ? "1" : "0") + " " +
                              peerCount.ToString(CultureInfo.InvariantCulture) + " " +
                              (talking ? "1" : "0") + " " +
                              (voiceMode ?? "local") + " " +
                              (micSilent ? "1" : "0");
                if (line == lastStatusLine) return;
                lastStatusLine = line;
                WriteChannel("voice-status.txt", line);
            }
            catch (Exception ex) { Swallow.Note("Voice.PublishStatus", ex); }
        }

        /// <summary>
        /// The slow tick's half of PublishStatus: puts the line back in any
        /// folder whose copy is missing or says something else, and writes
        /// nothing when both already say it. It used to write both copies
        /// every two seconds whatever they said (#963, #977); a read of an
        /// eleven byte file is all an unchanged one costs now.
        /// </summary>
        static void RepublishIfLost()
        {
            string line = lastStatusLine;
            if (string.IsNullOrEmpty(line)) PublishStatus();
            else PutBack("voice-status.txt", line);
            if (lastOffer != null) PutBack(VoicePage.MicsFile, lastOffer);
        }

        static void PutBack(string name, string line)
        {
            foreach (string d in ChannelDirs())
            {
                string f = Path.Combine(d, name);
                string there = null;
                try { if (File.Exists(f)) there = ReadShared(f); }
                catch (Exception ex) { Swallow.Note("Voice.PutBack, read", ex); there = null; }
                if (there == line) continue;
                try { WriteShared(f, line); } catch (Exception ex) { Swallow.Note("Voice.PutBack, write", ex); }
            }
        }

        /// <summary>
        /// The last mute line handed to voice, or null when voice has not been
        /// given one. Written when voice is configured and from the file
        /// channel's thread, hence volatile.
        /// </summary>
        static volatile string mutedSeen;

        /// <summary>
        /// Set when another program held a file the game writes, so the
        /// file channel looks again in 100 ms instead of waiting for a change.
        /// </summary>
        static volatile bool readAgain;

        /// <summary>
        /// What the game last wrote into one of its files, out of the first
        /// folder that has it, or null when none has it or it cannot be read.
        /// </summary>
        static string FromGame(string[] dirs, string name)
        {
            foreach (string d in dirs)
            {
                string f = Path.Combine(d, name);
                if (!File.Exists(f)) continue;
                try { return ReadShared(f); }
                catch (IOException)
                {
                    // Another program, a virus scanner say, holds the file.
                    // The next look is 100ms on.
                    readAgain = true;
                }
                catch (Exception ex) { Swallow.Note("Voice.FromGame, " + name, ex); }
            }
            return null;
        }

        /// <summary>
        /// Who this person has muted, from the game to the launcher's voice,
        /// which plays the audio.
        ///
        /// The mute from #133 reached the game's own page and stopped there.
        /// That page carries no audio once the launcher has it, so the voice
        /// page here went on playing a muted person at full level: measured on
        /// 23 September, profile 123 muted in the game and beside you, gain 1
        /// here. The server's list reaches the game's page, the voice plugin
        /// writes it into voice-muted.txt, and this passes it on whenever it
        /// changes. VoiceSession.Muted reads the ids out of the line itself
        /// and drops anything that is not one.
        /// </summary>
        static void PassMuted(string[] dirs)
        {
            string text = FromGame(dirs, "voice-muted.txt");
            // The game's line ends in a new line, also when nobody is muted.
            // A file without one is still being written, and its write wakes
            // the channel again.
            if (text == null || !text.EndsWith('\n')) return;
            string now = text.Trim();
            if (now == mutedSeen) return;
            mutedSeen = now;
            VoiceSession s = session;
            if (s != null) s.Muted(now);
            int n = Regex.Matches(now, "\\d+").Count;
            Quiet("Voice: the game says " + n + (n == 1 ? " person is" : " people are") + " muted");
        }

        // ------------------------------------------------ the Voice page

        // The channel's thread reads the file; a session opened on another
        // thread starts from what it last said.
        static volatile int volume = VoicePage.PlainVolume;
        static volatile bool noiseFilter = true;
        // The last pick taken from the game, by its number.
        static string pickSeen;
        static string lastOffer;
        // What Windows says there is, which a harness answers for itself.
        internal static Func<System.Collections.Generic.List<string>> Microphones = Mics.All;
        internal static Func<Config, bool> FilterCanGoOff = Mics.FilterCanGoOff;
        // Something that voice-mics.txt says may have changed.
        static volatile bool offerDue;
        static ChannelWait channel;

        /// <summary>
        /// Told the microphone somebody picked in the game, "" for the
        /// Windows default. The launcher sets it: it owns the settings file
        /// and the picker beside it.
        /// </summary>
        public static Action<string> OnMicrophone;

        /// <summary>
        /// The microphone in the settings is another one, picked here or in
        /// the game: voice opens it, and the game is told.
        /// </summary>
        public static void MicrophoneChosen()
        {
            session?.MicrophoneChosen();
            offerDue = true;
            channel?.Wake();
        }

        /// <summary>
        /// Takes what the game's Voice page asks for. At the first look a pick
        /// already in the file is one from before this launcher started, so it
        /// is noted and not taken: it would undo a later pick made here.
        /// </summary>
        static void PassChoices(string[] dirs, bool first)
        {
            string text = FromGame(dirs, VoicePage.SettingsFile);
            if (text == null) return;

            VoicePage.Asked asked = VoicePage.Read(text);
            int loud = asked.Volume ?? volume;
            bool filter = asked.Noise ?? noiseFilter;
            if (loud != volume || filter != noiseFilter)
            {
                volume = loud;
                noiseFilter = filter;
                session?.Choices(VoicePage.Gain(loud), filter);
            }

            if (asked.Microphone == null || asked.Pick == null || asked.Pick == pickSeen) return;
            pickSeen = asked.Pick;
            if (first) return;
            Quiet("Voice: the game chose the microphone " + (asked.Microphone.Length > 0 ? asked.Microphone : "Windows default"));
            OnMicrophone?.Invoke(asked.Microphone);
        }

        /// <summary>Tells the game's Voice page which microphones there are, which one is chosen and what it can set.</summary>
        static void PublishMics()
        {
            string offer = VoicePage.Offer(conf.MicrophoneName, FilterCanGoOff(conf), Microphones());
            if (offer == lastOffer) return;
            lastOffer = offer;
            WriteChannel(VoicePage.MicsFile, offer);
        }

        /// <summary>
        /// Has Windows wake the channel when a device comes, goes or becomes
        /// the default. The caller keeps the result for as long as it wants
        /// to be told.
        /// </summary>
        static VoiceDefaultDevices WatchDevices(ChannelWait wake, out VoiceCom.IMMDeviceEnumerator en)
        {
            en = null;
            try
            {
                VoiceCom.Enter();
                en = VoiceCom.Enumerator(out int hr);
                if (en == null) { Quiet("Voice: Windows named no audio devices (0x" + hr.ToString("X8") + ")"); return null; }
                return new VoiceDefaultDevices(en, null, delegate { offerDue = true; wake.Wake(); });
            }
            catch (Exception ex) { Swallow.Note("Voice.WatchDevices", ex); return null; }
        }

        /// <summary>
        /// Watches for push to talk and mode changes written by the game, and
        /// republishes our own state on a slow tick so a game that starts late
        /// still finds something to read.
        /// </summary>
        static void StartFileChannel()
        {
            ThreadPool.QueueUserWorkItem(delegate
            {
                string[] dirs = ChannelDirs();
                string seen = null;
                VoiceSession pttSession = null;
                DateTime republished = DateTime.UtcNow;

                // Clear anything left behind by the last session, or a key held
                // down when the game was closed would be read back as held.
                WriteChannel("voice-ptt.txt", "0 local");
                // And the game's last token and ask: the token is spent or past
                // its two minutes, and the ask was for a game that has gone.
                WriteChannel("voice-token.txt", "");
                WriteChannel("voice-token-ask.txt", "");

                lastStatusLine = "";
                PublishStatus();

                // Woken by the game writing push to talk or the mute list,
                // not by a 100 ms poll (#977). See ChannelWait.
                ChannelWait wake = new ChannelWait(dirs, "voice-ptt.txt", "voice-muted.txt", "voice-token-ask.txt", VoicePage.SettingsFile);
                channel = wake;
                offerDue = true;
                PassChoices(dirs, true);
                // Before the first list, so a device that comes between the
                // two is not missed. Both live as long as this loop.
                VoiceDefaultDevices devices = WatchDevices(wake, out VoiceCom.IMMDeviceEnumerator enumerator);
                Say("Voice: talking to the game through " + string.Join(" and ", dirs) +
                    (wake.Watching ? ", woken when the game writes" : ", read every " + ChannelWait.Poll + " ms"));

                while (true)
                {
                    try
                    {
                        if (offerDue) { offerDue = false; PublishMics(); }

                        // Push to talk is read the moment Windows says the
                        // file changed. The two second timeout is the slow
                        // tick below; with no watcher this is the old 100 ms
                        // sleep. A read another program refused is tried
                        // again in 100 ms, as before, rather than waiting on
                        // a change Windows has already reported.
                        bool again = readAgain;
                        readAgain = false;
                        wake.Wait(again ? ChannelWait.Poll : 2000);

                        // Republished on a slow tick as well as on change,
                        // because the game may have started after the last
                        // change and a file it never sees is no better than no
                        // file. Two seconds, and only a copy that is missing
                        // or says something else is written: this used to
                        // rewrite both copies every two seconds, and before
                        // that ten times a second, game or no game.
                        if ((DateTime.UtcNow - republished).TotalMilliseconds >= 2000)
                        {
                            republished = DateTime.UtcNow;
                            RepublishIfLost();
                        }
                        PublishStatus();

                        // Before push to talk, whose unchanged line ends the
                        // pass with a continue.
                        PassMuted(dirs);
                        PassChoices(dirs, false);
                        PassTokenAsk(dirs);

                        // The game folder copy is read first: it is the one a
                        // plugin on a collection install can write.
                        string now = FromGame(dirs, "voice-ptt.txt")?.Trim();
                        VoiceSession s = session;
                        if (now == null || now.Length == 0 || (now == seen && s == pttSession)) continue;
                        seen = now;
                        bool changedSession = s != pttSession;
                        pttSession = s;

                        string[] bits = now.Split(' ');
                        bool on = bits.Length > 0 && bits[0] == "1";
                        if (s != null) s.Ptt(on);

                        if (bits.Length > 1 && bits[1].Length > 0 && (changedSession || bits[1] != voiceMode))
                        {
                            voiceMode = bits[1];
                            if (s != null) s.Mode(voiceMode);
                        }
                    }
                    catch (Exception ex) { Swallow.Note("Voice.StartFileChannel", ex); }
                    GC.KeepAlive(devices);
                    GC.KeepAlive(enumerator);
                }
            });
        }
    }
}
