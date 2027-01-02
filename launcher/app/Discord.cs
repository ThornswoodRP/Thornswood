// Discord.cs
//
// Linking a copy of Thornswood to a Discord account, and asking the site
// whether that account is still allowed in.
//
// Why it exists: the server password used to live in version.json, which meant
// everybody who had ever installed the game kept a copy of it forever and
// there was no way to take it back off one person. Now the launcher holds a
// signed ticket instead, the site holds the password, and every launch asks
// whether this ticket is still somebody who is allowed in. Leaving the Discord
// or being given the Banned role stops the next launch, with nothing to
// remember to change anywhere else.
//
// Only the base class library, so it compiles against the same reference set
// the rest of the launcher already uses.
//
//   Discord.Folder  = profile folder, set once at startup
//   Discord.Ticket  != null  -> this copy is linked
//   Discord.Connect(...)     -> opens the browser, waits, saves the ticket
//   Discord.Join()           -> ask the site: allowed in, and the password
//   Discord.Forget()         -> unlink
//   Discord.AccountId        -> the Discord id the ticket is for
//   Discord.AvatarUrl        -> CDN URL for the profile picture
//   Discord.NewSession()     -> one id for this Play
//   Discord.SessionStart/End -> both ends of a session, for the site's log

using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using Microsoft.Win32;

namespace Thornswood
{
    public class Standing
    {
        public bool Ok;
        public string Name = "";
        public string Password = "";
        public string Why = "";        // link, guild, banned, role, offline
        // With offline: what the request ran into and how long it waited
        // (Discord.LastFailure), for the log line that reports it.
        public string NetFailure = "";
        public string Message = "";
        public string Invite = "";
        // With banned: staff's reason, and when it ends in milliseconds since
        // 1970, 0 for no end. Known only for a ban on staff's list (Listed);
        // the Banned role on its own carries neither.
        public string Reason = "";
        public long Until;
        public bool Listed;
        public bool Admin;
        // Allowed on the dev build. The site decides: the staff roles in its
        // access.dev list (site/config.example.json holds the default). Patrick's call on 27 September for the install gate (#605).
        public bool Dev;
        // Character slots at the game's main menu. Two, or three for a
        // Patreon tier or a Gamemaster; the site decides from the roles.
        public int Slots = 2;
    }

    public static class Discord
    {
        public const string Site = "https://thornswood.net";

        /// <summary>
        /// This install's Profile folder, where the sign-in is kept. Set by
        /// Shell.Run the moment Paths knows it, before anything asks whether
        /// this copy is linked.
        ///
        /// It used to start as C:\Thornswood\Profile and was set only when the
        /// window's controls were bound, and the ticket read first was kept
        /// for the whole session. Since #5960 (13 Nov) the launcher asks
        /// Linked before that, to fetch the person's settings
        /// (YourSettings.TakeLauncher), so an install anywhere but
        /// C:\Thornswood looked for its ticket in a folder that was not its
        /// own, found none, and said Not linked for the whole session, every
        /// session: Connect Discord again at each start. A tester whose Fix
        /// moved Thornswood to D: on 29 Nov had to reconnect twice.
        ///
        /// So there is no folder until it is set, nothing is read or kept
        /// before then, and setting it drops whatever was read from another.
        /// </summary>
        public static string Folder
        {
            get { return folder; }
            set
            {
                lock (AccountLock)
                {
                    folder = value;
                    ticket = null;
                    name = null;
                    avatar = null;
                    RanOut = null;
                }
            }
        }
        // Keep account writes together. Never hold this while asking the site.
        static readonly object AccountLock = new object();
        static string folder;
        const string TicketName = "discord.txt", NameName = "discord-name.txt",
                     AvatarName = "discord-avatar.txt", DevName = "dev-allowed.txt";
        static string TicketFile { get { return Path.Combine(Folder, TicketName); } }
        static string NameFile   { get { return Path.Combine(Folder, NameName); } }
        static string AvatarFile { get { return Path.Combine(Folder, AvatarName); } }
        static string DevFile    { get { return Path.Combine(Folder, DevName); } }

        /// <summary>Which build is asking: "" for the main build, "dev" for the dev build. Set by the shell.</summary>
        public static string Channel = "";

        /// <summary>
        /// Whether the site last said this person may use the dev build. Kept
        /// on disk so the Settings card can show before the first check in of
        /// a session. False until the site has said yes once.
        /// </summary>
        public static bool DevAllowed
        {
            get { try { return File.Exists(DevFile); } catch { return false; } }
        }

        static void NoteDev(bool allowed)
        {
            try
            {
                if (allowed) { Directory.CreateDirectory(Folder); WholeFile.WriteText(DevFile, "yes"); }
                else if (File.Exists(DevFile)) File.Delete(DevFile);
            }
            catch (Exception ex) { Swallow.Note("Discord.NoteDev", ex); }
        }

        static string ticket;
        static string name;
        static string avatar;

        public static string Ticket
        {
            get
            {
                lock (AccountLock) return CurrentTicket();
            }
        }

        static string CurrentTicket()
        {
            // Wait for the install's Profile folder before reading its link.
            if (folder == null) return null;
            if (ticket == null)
            {
                // Unprotect also reads tickets saved before encryption.
                try { ticket = File.Exists(TicketFile) ? Secrets.Unprotect(File.ReadAllText(TicketFile).Trim()) : ""; }
                catch { ticket = ""; }
            }
            if (ticket.Length == 0) return null;
            // Match the site's expiry so the launcher can explain the link prompt.
            DateTime? end = RunsOut(ticket);
            RanOut = end.HasValue && end.Value <= DateTime.UtcNow ? end : null;
            if (RanOut.HasValue) return null;
            return ticket;
        }

        /// <summary>
        /// When the sign-in on this PC ran out, in UTC, while that is why this
        /// copy is not linked; null otherwise. Said where the launcher asks for
        /// Connect Discord, so the person knows it ran out rather than broke.
        /// </summary>
        public static DateTime? RanOut { get; private set; }

        /// <summary>
        /// When a ticket stops being good, in UTC, out of its own body: the
        /// site's makeTicket writes tk1.body.signature with the end in x, unix
        /// milliseconds. Null for anything that is not a ticket or names no end.
        /// </summary>
        public static DateTime? RunsOut(string t)
        {
            if (string.IsNullOrEmpty(t)) return null;
            string[] parts = t.Split('.');
            if (parts.Length != 3 || parts[0] != "tk1" || parts[1].Length == 0) return null;
            try
            {
                string b = parts[1].Replace('-', '+').Replace('_', '/');
                while (b.Length % 4 != 0) b += "=";
                using (var doc = System.Text.Json.JsonDocument.Parse(Convert.FromBase64String(b)))
                {
                    System.Text.Json.JsonElement x;
                    if (!doc.RootElement.TryGetProperty("x", out x) || x.ValueKind != System.Text.Json.JsonValueKind.Number) return null;
                    long ms;
                    if (!x.TryGetInt64(out ms)) return null;
                    return DateTimeOffset.FromUnixTimeMilliseconds(ms).UtcDateTime;
                }
            }
            catch { return null; }
        }

        public static string Name
        {
            get
            {
                if (folder == null) return "";
                if (name == null)
                {
                    try { name = File.Exists(NameFile) ? File.ReadAllText(NameFile).Trim() : ""; }
                    catch { name = ""; }
                }
                return name;
            }
        }

        public static bool Linked { get { return Ticket != null; } }

        /// <summary>
        /// Why this copy is not linked, in the words every refusal uses: the
        /// sign-in ran out on a day, or there never was one.
        /// </summary>
        public static string NotLinked()
        {
            lock (AccountLock)
            {
                if (CurrentTicket() == null && RanOut.HasValue)
                    return "The Discord sign-in on this PC ran out on " + RanOut.Value.ToLocalTime().ToString("d MMMM", CultureInfo.InvariantCulture) +
                           " (a sign-in runs out 30 days after the last Play). Press Connect Discord to sign in again.";
                return "This copy is not linked to a Discord account yet.";
            }
        }
        /// <summary>
        /// Discord avatar hash last saved for this ticket, or "" when unknown.
        /// Used with AccountId to build AvatarUrl. Empty means the default
        /// Discord portrait for that id.
        /// </summary>
        public static string Avatar
        {
            get
            {
                if (folder == null) return "";
                if (avatar == null)
                {
                    try
                    {
                        avatar = File.Exists(AvatarFile) ? File.ReadAllText(AvatarFile).Trim() : "";
                        // A quoted hash from an older hand-edit or JSON paste must not fail HashOk.
                        if (avatar.Length >= 2 && avatar[0] == '"' && avatar[avatar.Length - 1] == '"')
                            avatar = avatar.Substring(1, avatar.Length - 2).Trim();
                    }
                    catch (Exception ex) { Swallow.Note("Discord.Avatar", ex); avatar = ""; }
                }
                return avatar;
            }
        }

        /// <summary>
        /// HTTPS address of the profile picture for the linked account, or ""
        /// when not linked. A saved hash uses the custom avatar CDN; otherwise
        /// Discord's default portrait for that id.
        /// </summary>
        public static string AvatarUrl
        {
            get
            {
                string id = AccountId;
                if (id.Length == 0) return "";
                string hash = Avatar;
                if (hash != null && hash.Length > 0 && HashOk(hash))
                {
                    // Animated Discord hashes begin with a_; those need .gif.
                    bool anim = hash.Length > 2 && (hash[0] == 'a' || hash[0] == 'A') && hash[1] == '_';
                    string ext = anim ? ".gif" : ".png";
                    return "https://cdn.discordapp.com/avatars/" + id + "/" + hash + ext + "?size=64";
                }
                return DefaultAvatarUrl(id);
            }
        }

        /// <summary>
        /// Discord avatar hashes are hex, or a_ plus hex for animated ones.
        /// Anything else must not become a CDN URL.
        /// </summary>
        static bool HashOk(string hash)
        {
            if (hash == null || hash.Length == 0) return false;
            int i = 0;
            if (hash.Length > 2 && (hash[0] == 'a' || hash[0] == 'A') && hash[1] == '_') i = 2;
            if (i >= hash.Length) return false;
            for (; i < hash.Length; i++)
            {
                char c = hash[i];
                if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')))
                    return false;
            }
            return true;
        }

        static string DefaultAvatarUrl(string id)
        {
            // New Discord usernames: (user_id >> 22) % 6.
            try
            {
                ulong n = ulong.Parse(id);
                int idx = (int)((n >> 22) % 6UL);
                return "https://cdn.discordapp.com/embed/avatars/" + idx + ".png";
            }
            catch (Exception ex) { Swallow.Note("Discord.DefaultAvatarUrl", ex); return "https://cdn.discordapp.com/embed/avatars/0.png"; }
        }

        /// <summary>
        /// The Discord id inside the ticket this copy holds, or "" when it is
        /// not linked or the ticket cannot be read.
        ///
        /// Which account the launcher is acting for, for the picture's
        /// address (AvatarUrl). Not a check of the
        /// ticket: the site checks the signature on every call, and nothing
        /// here is let in or kept out on this.
        /// </summary>
        public static string AccountId { get { return AccountIdOf(Ticket); } }

        /// <summary>
        /// The Discord id out of a ticket, "" for anything that is not one.
        /// The site's makeTicket writes tk1.body.signature, the body being
        /// base64url JSON with the id in d.
        /// </summary>
        public static string AccountIdOf(string ticket)
        {
            if (string.IsNullOrEmpty(ticket)) return "";
            string[] parts = ticket.Split('.');
            if (parts.Length != 3 || parts[0] != "tk1" || parts[1].Length == 0) return "";
            try
            {
                string b = parts[1].Replace('-', '+').Replace('_', '/');
                while (b.Length % 4 != 0) b += "=";
                string d = Field(Encoding.UTF8.GetString(Convert.FromBase64String(b)), "d");
                if (d.Length == 0 || d.Length > 32) return "";
                // A Discord id is a string of digits and nothing else.
                foreach (char c in d) if (c < '0' || c > '9') return "";
                return d;
            }
            catch { return ""; }
        }

        /// <summary>
        /// Every file this account leaves in folder: the sign-in ticket, the
        /// name and picture kept beside it, the site's last staff answer and
        /// the door's last yes or no. Forget deletes them, and an uninstall
        /// removes them with the rest of Profile (#3679). Each comes with the
        /// .new it is written under first (WholeFile, #4702): a launcher
        /// stopped mid-save leaves one, and a forgotten ticket must not stay
        /// behind under that name.
        /// </summary>
        public static string[] AccountFiles(string folder)
        {
            string[] files =
            {
                Path.Combine(folder, TicketName),
                Path.Combine(folder, NameName),
                Path.Combine(folder, AvatarName),
                // The site's last staff answer for this account. Left on disk,
                // DevAllowed stays true for the next account until that
                // account's first check-in, and the staff queue can show in
                // between (#1208).
                Path.Combine(folder, DevName),
                // door.txt is the last yes or no the site gave for this ticket
                // (Door.AnswerFile, kept beside the ticket).
                Path.Combine(folder, "door.txt"),
            };
            var all = new string[files.Length * 2];
            for (int i = 0; i < files.Length; i++)
            {
                all[2 * i] = files[i];
                all[2 * i + 1] = WholeFile.Next(files[i]);
            }
            return all;
        }

        public static void Forget()
        {
            lock (AccountLock)
            {
                foreach (string f in AccountFiles(Folder))
                {
                    try { if (File.Exists(f)) File.Delete(f); }
                    catch (Exception ex) { Swallow.Note("Discord.Forget, " + Path.GetFileName(f), ex); }
                }
                ticket = ""; name = ""; avatar = ""; RanOut = null;
            }
        }

        // Both callers hold AccountLock until the account files are updated.
        static void Save(string t, string who, string pic)
        {
            // Only a real Discord hash is kept. Empty or junk must not leave a
            // bad file that blocks the default portrait, and must not paint
            // the Clyde-style embed avatar when a custom one exists.
            if (pic != null && pic.Length > 0 && !HashOk(pic)) pic = "";
            try
            {
                Directory.CreateDirectory(Folder);
                // The ticket is as good as the password: anything holding it
                // can ask the site for the real one. Nobody else on this PC
                // gets to read the file, which is locked before it takes the
                // ticket's name. Each is written whole or not at all (#4702),
                // so a launcher stopped here never leaves a sign-in cut short.
                WholeFile.WriteText(TicketFile, Secrets.Protect(t ?? ""), new UTF8Encoding(false), Secrets.LockDown);
                WholeFile.WriteText(NameFile, who ?? "");
                WholeFile.WriteText(AvatarFile, pic ?? "");
            }
            catch (Exception ex) { Swallow.Note("Discord.Save", ex); }
            ticket = t ?? ""; name = who ?? ""; avatar = pic ?? ""; RanOut = null;
        }

        /// <summary>Remember a fresh avatar hash from the site without touching the ticket.</summary>
        public static void NoteAvatar(string pic)
        {
            if (pic == null) pic = "";
            // Same hash guard as AvatarUrl (hex, or a_ + hex for animated).
            if (!HashOk(pic)) return;
            try
            {
                Directory.CreateDirectory(Folder);
                WholeFile.WriteText(AvatarFile, pic);
            }
            catch (Exception ex) { Swallow.Note("Discord.NoteAvatar", ex); }
            avatar = pic;
        }

        // ------------------------------------------------------------ link --
        //
        // The standard way a desktop program does this: listen on a spare port
        // on this machine only, send the browser out to the site, and let the
        // site send the answer back to that port. Nothing is typed, nothing is
        // pasted, and the ticket never goes through the clipboard.
        //
        // onDone is called on a thread pool thread. Marshal it yourself.
        public static void Connect(Action<bool, string> onDone)
        {
            // The loopback listener below is reachable from any browser tab and
            // from anything else running on this machine, and the port range is
            // twenty numbers wide, so it is guessable by definition. Without
            // this, a web page open at the wrong moment could fire a request at
            // all twenty ports carrying its own ticket, win the race against a
            // human finishing a Discord login, and quietly link this launcher to
            // somebody else's account. The nonce rides out with the request and
            // has to come back on the answer, so a request that did not start
            // here is dropped and the listener keeps waiting.
            string nonce;
            {
                byte[] nb = RandomNumberGenerator.GetBytes(24);
                var sb = new StringBuilder();
                foreach (byte b in nb) sb.Append(b.ToString("x2"));
                nonce = sb.ToString();
            }

            int port;
            HttpListener listener = OpenLoopback(out port);
            if (listener == null)
            {
                if (onDone != null) onDone(false, "Could not open a port to listen on.");
                return;
            }

            try
            {
                Process_Start(Site + "/auth/discord?back=%2Flink&port=" + port + "&nonce=" + nonce);
            }
            catch
            {
                try { listener.Stop(); } catch (Exception ex) { Swallow.Note("Discord.Connect, stopping listener after browser fail", ex); }
                if (onDone != null) onDone(false, "Could not open your browser.");
                return;
            }

            // Two minutes is long enough to sign in to Discord and short enough
            // that a forgotten browser tab does not leave a port open all night.
            Listen(listener, nonce, TimeSpan.FromMinutes(2), onDone);
        }

        /// <summary>
        /// The twenty ports Connect listens on, 127.0.0.1:18160 to 18179. They
        /// sit below 49152, where Windows hands out ports for its own use:
        /// there Windows keeps whole blocks of 100 for TCP on a machine with
        /// Hyper-V, WSL or Docker, and a block over the old 53120 to 53139
        /// left none of them to open (#9689). Beside the Nexus sign-in's 18150.
        /// </summary>
        internal const int FirstPort = 18160;
        internal const int PortCount = 20;

        /// <summary>
        /// A listener on the first of the twenty ports from FirstPort that it
        /// can start on, and that port; null when none would. The site sends
        /// the answer back to the port Connect names, so the port is never one
        /// the system picks. Held from the moment it starts, so a test that
        /// drives Listen opens its listener here too (#9106).
        /// </summary>
        internal static HttpListener OpenLoopback(out int port)
        {
            port = 0;
            for (int tryPort = FirstPort; tryPort < FirstPort + PortCount; tryPort++)
            {
                try
                {
                    var l = new HttpListener();
                    l.Prefixes.Add("http://127.0.0.1:" + tryPort + "/");
                    l.Start();
                    port = tryPort;
                    return l;
                }
                catch (Exception ex) { Swallow.Note("Discord.Connect, binding port", ex); }
            }
            return null;
        }

        /// <summary>
        /// The listening half of Connect: answers every request that reaches
        /// listener, takes the first that is from this machine, carries nonce
        /// and carries a ticket, saves it and calls onDone. Anything else is
        /// answered and ignored, and the wait goes on until wait runs out. It
        /// stops listener before it returns.
        ///
        /// Apart from Connect so a test can drive the real listener without a
        /// browser (launcher/tests/test-4743-connect-listener.ps1): until then
        /// nothing ran this loop, and a change that dropped the nonce check
        /// passed every build.
        /// </summary>
        internal static void Listen(HttpListener listener, string nonce, TimeSpan wait, Action<bool, string> onDone)
        {
            var done = new ManualResetEvent(false);
            string gotTicket = null, gotName = null, gotAvatar = null, error = null;

            // A loop rather than one shot, so a stray or hostile request is
            // answered and ignored instead of ending the attempt. The listener
            // being stopped below is what breaks it out.
            var worker = new Thread(delegate ()
            {
                while (true)
                {
                    HttpListenerContext ctx;
                    try { ctx = listener.GetContext(); }
                    catch { return; }

                    bool good = false;
                    try
                    {
                        var q = ctx.Request.QueryString;
                        var ep = ctx.Request.RemoteEndPoint;

                        bool local = ep != null && IPAddress.IsLoopback(ep.Address);
                        string sawNonce = q["nonce"] ?? "";
                        bool mine = string.Equals(sawNonce, nonce, StringComparison.Ordinal);
                        string t = q["ticket"];

                        good = local && mine && !string.IsNullOrEmpty(t);
                        if (good)
                        {
                            gotTicket = t;
                            gotName = q["name"];
                            gotAvatar = q["avatar"] ?? "";
                        }

                        string page = good
                            ? Page("Linked", "You can close this and go back to the launcher.")
                            : Page("Not this one", "That did not come from the Connect Discord button, so it was ignored. Close this and press it again.");
                        var bytes = Encoding.UTF8.GetBytes(page);
                        ctx.Response.StatusCode = good ? 200 : 400;
                        ctx.Response.ContentType = "text/html; charset=utf-8";
                        ctx.Response.ContentLength64 = bytes.Length;
                        ctx.Response.OutputStream.Write(bytes, 0, bytes.Length);
                        ctx.Response.Close();
                    }
                    catch (Exception e) { if (!good) error = Failure.Why("Discord, the sign in", e); }

                    if (good) { done.Set(); return; }
                }
            });
            worker.IsBackground = true;
            worker.Start();

            bool answered = done.WaitOne(wait);
            try { listener.Stop(); } catch (Exception ex) { Swallow.Note("Discord.Connect, stopping listener", ex); }

            if (!answered)
            {
                if (onDone != null) onDone(false, "Timed out waiting for the browser.");
                return;
            }
            if (string.IsNullOrEmpty(gotTicket))
            {
                if (onDone != null) onDone(false, error ?? "No ticket came back.");
                return;
            }

            lock (AccountLock) Save(gotTicket, gotName, gotAvatar);
            if (onDone != null) onDone(true, gotName ?? "");
        }

        static void Process_Start(string url)
        {
            var psi = new System.Diagnostics.ProcessStartInfo(url);
            psi.UseShellExecute = true;
            System.Diagnostics.Process.Start(psi);
        }

        static string Page(string title, string line)
        {
            return "<!doctype html><meta charset=utf-8><title>Thornswood</title>" +
                   "<body style=\"background:#12150F;color:#DDE3D5;font:15px/1.6 " +
                   "system-ui;display:grid;place-items:center;height:100vh;margin:0;" +
                   "text-align:center\"><div><h1 style=\"color:#C9A24B;font-weight:600\">" +
                   title + "</h1><p>" + line + "</p></div></body>";
        }

        // ------------------------------------------------------------ join --
        //
        // Called before connecting. Returns whether this person is still
        // allowed in, and the password to connect with if they are.
        public static Standing Join()
        {
            // The profile id goes with the check in. The site keeps it against
            // the Discord account, and the game server's door reads that list
            // to decide who it lets connect. Without it the server has no way
            // to tell one person from another: it never sees a Discord account,
            // only a profile number.
            int pid = 0;
            try { pid = AutoJoin.GetProfileId(); } catch { pid = 0; }
            return Join(pid);
        }

        /// <summary>
        /// The same check in, for one particular id.
        ///
        /// Since 20 September the person picks their character at the game's
        /// menu, so before the game starts Shell checks in once for every id
        /// this install could pick, characters and the spare alike, and once
        /// more with the one that was picked. The version above sends whatever
        /// the settings file says, which is the id played last and no longer
        /// the whole story.
        /// </summary>
        public static Standing Join(int profileId)
        {
            string askedTicket, askedFolder;
            lock (AccountLock)
            {
                askedTicket = CurrentTicket();
                if (askedTicket == null) return LinkNeeded();
                askedFolder = Folder;
            }
            int pid = profileId;
            // The sessions of the crash snapshots kept on this PC, so the
            // answer can say which of those crashes staff have looked at
            // (#2319, CrashDump.Tidy).
            string held = CrashDump.HeldSessions();
            string body = "{\"ticket\":\"" + Escape(askedTicket) + "\"" +
                          (pid > 0 ? ",\"profileId\":" + pid : "") +
                          (string.IsNullOrEmpty(Channel) ? "" : ",\"channel\":\"" + Escape(Channel) + "\"") +
                          (held.Length > 0 ? ",\"snapshots\":\"" + Escape(held) + "\"" : "") + "}";
            string reply;
            int code = PostJson(Site + "/api/play/join", body, out reply);

            lock (AccountLock)
            {
                string current = CurrentTicket();
                if (current == null) return LinkNeeded();
                if (Folder != askedFolder || current != askedTicket)
                    return new Standing { Why = "changed", Message = "Your Discord link changed while checking in. Try again." };
                return ApplyJoinReply(code, reply, askedTicket);
            }
        }

        static Standing LinkNeeded()
        {
            return new Standing { Why = "link", Message = NotLinked() };
        }

        static Standing ApplyJoinReply(int code, string reply, string askedTicket)
        {
            var st = new Standing();
            if (code == 0)
            {
                // The site could not be reached. Say so honestly rather than
                // implying the person is banned.
                st.Why = "offline";
                st.Message = "Could not reach thornswood.net to check you in.";
                st.NetFailure = LastFailure ?? "";
                return st;
            }

            st.Ok       = Field(reply, "ok") == "true";
            st.Name     = Field(reply, "name");
            st.Password = Field(reply, "password");
            st.Why      = Field(reply, "why");
            st.Message  = Field(reply, "message");
            st.Invite   = Field(reply, "invite");
            if (st.Why == "banned" && reply.Contains("\"until\""))
            {
                st.Listed = true;
                st.Reason = Field(reply, "reason");
                long until;
                if (long.TryParse(Field(reply, "until"), System.Globalization.NumberStyles.Integer, System.Globalization.CultureInfo.InvariantCulture, out until)) st.Until = until;
            }
            st.Admin    = Field(reply, "admin") == "true";
            st.Dev      = Field(reply, "dev") == "true";
            int slots;
            if (int.TryParse(Field(reply, "slots"), out slots) && slots > 0) st.Slots = slots;
            // Only an answer that carried the flag moves it. An older site
            // that says nothing about dev leaves the last answer standing.
            if (reply.Contains("\"dev\"")) NoteDev(st.Dev);
            // Likewise only an answer that carried it: which crashes staff
            // have marked looked at, whose snapshots Tidy may now delete.
            if (st.Ok && reply.Contains("\"lookedAt\"")) CrashDump.NoteLookedAt(Field(reply, "lookedAt"));

            // A yes carries a fresh ticket that runs thirty days from now
            // (#7957). Without it the ticket made at Connect Discord ran out
            // thirty days later however often it was used, and a launcher
            // left open across that day went from linked to Connect Discord
            // part way through a session. Kept only when it is the same
            // account's and runs longer than the one asked with.
            string keep = st.Ok ? Renewed(askedTicket, Field(reply, "ticket")) : askedTicket;
            bool newName = st.Ok && st.Name.Length > 0 && st.Name != Name;
            if (keep != askedTicket || newName) Save(keep, newName ? st.Name : Name, Avatar);
            string av = Field(reply, "avatar");
            if (st.Ok && av.Length > 0 && av != Avatar) NoteAvatar(av);
            if (!st.Ok && st.Message.Length == 0) st.Message = "Not allowed in.";
            return st;
        }

        /// <summary>
        /// The ticket to keep after a yes: fresh when the site handed back
        /// one for the same Discord account that runs out later than asked,
        /// asked otherwise. A reply that names another account, no end, or
        /// an earlier one changes nothing; the site checks the signature on
        /// every call, so nothing here decides who is let in.
        /// </summary>
        internal static string Renewed(string asked, string fresh)
        {
            if (string.IsNullOrEmpty(fresh) || fresh == asked) return asked;
            string id = AccountIdOf(asked);
            if (id.Length == 0 || AccountIdOf(fresh) != id) return asked;
            DateTime? was = RunsOut(asked), now = RunsOut(fresh);
            if (!now.HasValue || (was.HasValue && now.Value <= was.Value)) return asked;
            return fresh;
        }

        /// <summary>
        /// This PC, as a one-way hash of the machine id Windows gives it at
        /// install (MachineGuid), or "" when it cannot be read (Patrick's
        /// answer A on q-hwid-collect, 16 Nov 2026). Sent with each join pass
        /// so staff can see which accounts play from the same PC; the id
        /// itself never leaves the machine, and the site hashes this again
        /// with its own secret before it keeps it for 30 days (the privacy
        /// page, "This PC").
        /// </summary>
        public static string PcId()
        {
            if (!OperatingSystem.IsWindows()) return "";
            string guid = "";
            try
            {
                using (RegistryKey k = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)
                                                  .OpenSubKey(@"SOFTWARE\Microsoft\Cryptography"))
                {
                    guid = k == null ? "" : Convert.ToString(k.GetValue("MachineGuid"), CultureInfo.InvariantCulture) ?? "";
                }
            }
            catch (Exception ex) { Swallow.Note("Discord.PcId, the join pass is asked for without it", ex); return ""; }
            guid = guid.Trim().ToLowerInvariant();
            if (!Regex.IsMatch(guid, "^[0-9a-f-]{32,40}$")) return "";
            byte[] h = SHA256.HashData(Encoding.UTF8.GetBytes("thornswood-pc:" + guid));
            return Convert.ToHexString(h).ToLowerInvariant();
        }

        /// <summary>
        /// A join pass for one character, or "" with why saying why not (#937).
        ///
        /// The game server ends a session that has not shown it one, so this
        /// is what lets a character into the world at all. The site signs it
        /// only for this ticket's own character, and only when this launcher's
        /// version is one the channel's feed still lets in: from its
        /// minLauncher up to the launcher it published. why is the site's own
        /// sentence when it said no, which is written for the person.
        ///
        /// key is the pass's own key (#1320): the site gives it over https
        /// beside the pass, and the game's client proves the pass on its own
        /// connection with it (a mac over the nonce the game server sends each
        /// login), so the key itself never goes on the game's port. "" from a
        /// site that does not send one yet.
        /// </summary>
        public static string Pass(int profileId, out string key, out string why)
        {
            key = "";
            why = "";
            if (!Linked)
            {
                why = NotLinked();
                return "";
            }
            string body = "{\"ticket\":\"" + Escape(Ticket) + "\"" +
                          ",\"profileId\":" + profileId.ToString(CultureInfo.InvariantCulture) +
                          ",\"channel\":\"" + Escape(string.IsNullOrEmpty(Channel) ? "main" : Channel) + "\"" +
                          ",\"version\":\"" + Escape(Updater.Version) + "\"" +
                          ",\"pc\":\"" + PcId() + "\"}";
            string reply;
            int code = PostJson(Site + "/api/play/pass", body, out reply);
            if (code == 0)
            {
                why = "Could not reach thornswood.net for a join pass.";
                return "";
            }
            string pass = Field(reply, "pass");
            if (code == 200 && Field(reply, "ok") == "true" &&
                Regex.IsMatch(pass, "^jp1\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+$"))
            {
                string k = Field(reply, "key");
                if (Regex.IsMatch(k, "^[A-Za-z0-9_-]{16,128}$")) key = k;
                return pass;
            }
            why = Field(reply, "message");
            if (why.Length == 0) why = "thornswood.net answered " + code + " and gave no join pass.";
            return "";
        }

        /// <summary>
        /// One of the locked files (#4571, LockedFiles.cs): the bytes of the
        /// file with this sha256 into <paramref name="dest"/>, from
        /// thornswood.net, which sends them only to a launcher it would give
        /// a join pass to (POST /api/play/locked). False with why, the site's
        /// own sentence when it said no. The caller checks the bytes.
        /// </summary>
        public static bool LockedFile(string sha, string dest, out string why)
        {
            why = "";
            if (!Linked)
            {
                why = NotLinked();
                return false;
            }
            string body = "{\"ticket\":\"" + Escape(Ticket) + "\"" +
                          ",\"sha256\":\"" + Escape(sha) + "\"" +
                          ",\"channel\":\"" + Escape(string.IsNullOrEmpty(Channel) ? "main" : Channel) + "\"" +
                          ",\"version\":\"" + Escape(Updater.Version) + "\"}";
            try
            {
                using (var req = new HttpRequestMessage(HttpMethod.Post, Site + "/api/play/locked"))
                {
                    req.Headers.TryAddWithoutValidation("User-Agent", "Thornswood");
                    req.Content = new ByteArrayContent(Encoding.UTF8.GetBytes(body));
                    req.Content.Headers.TryAddWithoutValidation("Content-Type", "application/json");
                    using (HttpResponseMessage res = Http.Send(req, 15000))
                    {
                        int code = (int)res.StatusCode;
                        if (code != 200)
                        {
                            string reply = ReadReply(res, "Discord.LockedFile, reading refusal body");
                            why = Field(reply, "message");
                            if (why.Length == 0) why = "thornswood.net answered " + code + " and sent none of Thornswood's animation, body and outfit files.";
                            return false;
                        }
                        using (var to = new FileStream(dest, FileMode.Create, FileAccess.Write, FileShare.None))
                            Http.CopyBody(res, to, 60000, null);
                        return true;
                    }
                }
            }
            catch (Exception ex) when (ex is HttpRequestException || ex is TimeoutException || ex is IOException)
            {
                why = "Could not fetch Thornswood's animation, body and outfit files from thornswood.net (" + FailureKind(ex) + ").";
                return false;
            }
        }

        // -------------------------------------------------------- sessions --
        //
        // Both ends of a play session, so there is a record of who tested what
        // and for how long. /api/play/join is a last played stamp: it says
        // somebody pressed Play and nothing about when they stopped. Djinn
        // asked for a checking sheet on 20 September, and this is the half of
        // it the launcher can see.
        //
        // One id per Play, made here, sent with the start and again with the
        // end. The site matches the two up and the staff console reads them.
        //
        // Nothing in here is allowed to matter. A site that is down, a ticket
        // that has run out, an answer that never comes: each is a line in the
        // log and the game plays exactly the same.

        static string session = "";
        static string sessionOwner = "";
        static DateTime sessionStartedUtc;
        // Earlier launchers saved only an id. Only the site's existing
        // account/session match on /logs can verify those reports.
        const string LegacyOwner = "legacy";

        /// <summary>The id this session is logged under. "" before the first Play.</summary>
        public static string SessionId { get { return session; } }

        /// <summary>A fresh id for one session. Made once, as the game starts.</summary>
        public static string NewSession(DateTime startedUtc)
        {
            lock (AccountLock)
            {
                session = Guid.NewGuid().ToString("N");
                sessionOwner = LogOwner(session, CurrentTicket());
                sessionStartedUtc = startedUtc;
                lock (played) played.Clear();
                MarkPending(session, startedUtc);
                return session;
            }
        }

        /// <summary>
        /// Every character picked at the game's menu in this session, in the
        /// order first picked. Change character (#3128) brings the menu back
        /// without closing the game, so one session can play several, and the
        /// end has to name each of them, not only the last (#4643). Filled from
        /// the window's two second tick, read by the end on a pool thread.
        /// </summary>
        static readonly List<int> played = new List<int>();

        /// <summary>A character was picked at the game's menu in this session.</summary>
        public static void Played(int profileId)
        {
            if (profileId <= 0) return;
            lock (played) { if (!played.Contains(profileId)) played.Add(profileId); }
        }

        /// <summary>The end's list of every character played, as JSON: "" when none was picked.</summary>
        internal static string PlayedJson()
        {
            lock (played)
            {
                if (played.Count == 0) return "";
                var sb = new StringBuilder(",\"profiles\":[");
                for (int i = 0; i < played.Count; i++)
                {
                    if (i > 0) sb.Append(",");
                    sb.Append(played[i].ToString(CultureInfo.InvariantCulture));
                }
                return sb.Append("]").ToString();
            }
        }

        /// <summary>The game has just been started. Call it from a pool thread.</summary>
        public static void SessionStart(string id, int profileId)
        {
            string body;
            lock (AccountLock)
            {
                if (!OwnsSession(id)) return;
                body = Head(id, profileId) + "}";
            }
            Send("start", Site + "/api/play/start", body);
        }

        /// <summary>
        /// The session whose logs have not been sent yet, or "".
        ///
        /// Written when a session starts and cleared when its logs are safely
        /// up. If the launcher is killed, or the machine goes down, or the
        /// game takes the launcher with it, SessionEnd never runs and the logs
        /// are still sitting on disk. This is what remembers them, so the next
        /// start can send them before anything wipes them.
        /// </summary>
        static string PendingFile { get { return Path.Combine(Folder, "logs-pending.txt"); } }
        static readonly object pendingLock = new object();

        // This binds a receipt to its original account across ticket renewals.
        // The site's ticket and session check still authorizes the upload.
        static string LogOwner(string id, string ticket)
        {
            string account = AccountIdOf(ticket);
            return account.Length == 0 ? "" :
                Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(id + ":" + account)));
        }

        static bool OwnsSession(string id)
        {
            return id == session && session.Length != 0 && sessionOwner.Length != 0
                && sessionOwner == LogOwner(id, CurrentTicket());
        }

        static string MarkerOwner(string marker)
        {
            if (marker.Length == 0) return "";
            return marker.Length == 32 ? LegacyOwner : marker.Substring(33);
        }

        // The local snapshot survives a ticket expiring between Play and
        // exit. A different linked account must never capture this game.
        static string CaptureOwner(string id)
        {
            if (id == null || id.Length != 32) return "";
            string owner;
            if (session.Length != 0)
            {
                if (session != id) return "";
                owner = sessionOwner;
            }
            else
            {
                string marker = PendingMarker(PendingFile);
                if (!marker.StartsWith(id, StringComparison.Ordinal)) return "";
                owner = MarkerOwner(marker);
            }
            string current = LogOwner(id, CurrentTicket() ?? ticket);
            return owner == LegacyOwner || current.Length == 0 || current == owner ? owner : "";
        }

        static bool CanSendLogs(string id, string owner, string ticket)
        {
            string current = LogOwner(id, ticket);
            return current.Length != 0 && (owner == current || owner == LegacyOwner);
        }

        static void MarkPending(string id, DateTime startedUtc)
        {
            string previous = "";
            try
            {
                string owner = sessionOwner;
                lock (pendingLock)
                {
                    previous = PendingSession(PendingFile);
                    if (owner.Length != 0)
                    {
                        Directory.CreateDirectory(Folder);
                        WholeFile.WriteText(PendingFile, id + "\n" + owner);
                        File.SetLastWriteTimeUtc(PendingFile, startedUtc);
                        return;
                    }
                }
            }
            catch (Exception ex) { Swallow.Note("Discord.MarkPending", ex); }
            // Play waited for the prior capture. Its live files are now being
            // overwritten, so a failed replacement must not leave the old id
            // pointing at this game. Its protected copy is independent.
            if (previous.Length != 0 && previous != id && !ClearPending(previous))
            {
                lock (pendingLock)
                {
                    string file = LogFileFor(previous);
                    if (!File.Exists(file)) BlockRecapture(file);
                }
            }
        }

        static bool ClearPending(string id)
        {
            try
            {
                lock (pendingLock)
                {
                    if (!File.Exists(PendingFile)) return true;
                    string pending = PendingSession(PendingFile);
                    if (pending.Length == 0) return false;
                    if (pending == id) File.Delete(PendingFile);
                    return true;
                }
            }
            catch (Exception ex) { Swallow.Note("Discord.ClearPending", ex); return false; }
        }

        static string PendingMarker(string file)
        {
            try
            {
                var info = new FileInfo(file);
                if (!info.Exists || info.Length > 128 || (info.Attributes & FileAttributes.ReparsePoint) != 0) return "";
                string marker = File.ReadAllText(file).Trim();
                return Regex.IsMatch(marker, @"\A[a-fA-F0-9]{32}(?:\n[A-F0-9]{64})?\z") ? marker : "";
            }
            catch (Exception ex) { Swallow.Note("Discord.PendingMarker", ex); return ""; }
        }

        static string PendingSession(string file)
        {
            string marker = PendingMarker(file);
            return marker.Length == 0 ? "" : marker.Substring(0, 32);
        }

        // A new launcher has taken over this installation's still-running game.
        // Keep its original marker and start time until the game actually closes.
        public static void ResumePendingSession()
        {
            lock (AccountLock)
            {
                string marker = PendingMarker(PendingFile);
                session = marker.Length == 0 ? "" : marker.Substring(0, 32);
                sessionOwner = MarkerOwner(marker);
                sessionStartedUtc = PendingSince(PendingFile, session);
                if (session.Length == 0 || sessionStartedUtc < DateTime.UtcNow.AddDays(-7) || File.Exists(LogFileFor(session)))
                {
                    // A captured game has ended. This running game cannot be it.
                    session = sessionOwner = "";
                }
            }
        }

        /// <summary>
        /// Logs from a session that ended without sending them, sent now.
        ///
        /// Called once as the launcher starts, BEFORE Play can run, because
        /// the game truncates its own logs at every game start and after that
        /// there is nothing left to send. The crash that took the launcher
        /// down is exactly the session somebody wants to read afterwards, and
        /// until now it was the one that was always lost.
        ///
        /// Call it from a pool thread.
        /// </summary>
        public static Action CapturePendingLogs()
        {
            try
            {
                List<string> waiting = WaitingLogs(LogCopies, out _);
                string id = PendingSession(PendingFile);
                // A protected snapshot is authoritative. Do not read changed
                // game files on top of it, even if we cannot open it here.
                Action recent = null;
                if (id.Length != 0 && !File.Exists(LogFileFor(id)))
                {
                    if (PendingSince(PendingFile, id) < DateTime.UtcNow.AddDays(-7)) ClearPending(id);
                    else recent = CaptureSessionLogs(id);
                }
                if (waiting.Count == 0) return recent;
                return () =>
                {
                    foreach (string saved in waiting) RetrySessionLogs(saved);
                    recent?.Invoke();
                };
            }
            catch (Exception ex) { Swallow.Note("Discord.CapturePendingLogs", ex); return null; }
        }

        /// <summary>
        /// The game has closed. Minutes is how long it ran.
        /// Keep "update" for releases and "quit" for other exits.
        /// Make the body before either the session or characters change.
        /// </summary>
        public static string SessionEndBody(string id, int profileId, double minutes, string why)
        {
            double m = minutes;
            if (m < 0 || m > 60 * 24 * 7 || double.IsNaN(m)) m = 0;
            string reason = why == "update" || why == "crash" ? why : "quit";
            lock (AccountLock)
            {
                // /end can create a row. A takeover with no proved owner
                // must never create one for whoever is linked today.
                if (!OwnsSession(id)) return "";
                return Head(session, profileId) + PlayedJson() +
                       ",\"minutes\":" + m.ToString("F1", CultureInfo.InvariantCulture) +
                       ",\"why\":\"" + reason + "\"}";
            }
        }

        public static void SessionEnd(string body)
        {
            if (body.Length == 0) return;
            Send("end", Site + "/api/play/end", body);
        }

        // #9556. Crash Logger can write this game's report without Windows
        // returning an exception code. Use the very same file the capture
        // selected, including an empty one. Freeze the end before Play can
        // change the character list. Only the returned action touches HTTP.
        public static Action CaptureSessionEnd(string id, int profileId, double minutes, bool exceptionExit)
        {
            Action sendLogs = CaptureSessionLogs(id, out bool crashFile);
            string endBody = SessionEndBody(id, profileId, minutes, exceptionExit || crashFile ? "crash" : "quit");
            return () =>
            {
                SessionEnd(endBody);
                sendLogs?.Invoke();
            };
        }

        /// <summary>
        /// The session's logs, up to the site, as the game closes.
        ///
        /// THIS MOMENT AND NO OTHER. The game truncates its own logs under
        /// Data\Platform every time it starts, so a log nobody collected here
        /// is gone for good. That is why every report so far has begun by
        /// asking the person to go and find four files and paste them, which
        /// they mostly cannot and reasonably do not want to.
        ///
        /// Sent once per session. The site writes a set once and refuses a
        /// second for the same id, because these are meant to stand up when
        /// somebody is suspended, and evidence the accused can overwrite is
        /// not evidence.
        ///
        /// These are the launcher's own log and the game's own logs, and they
        /// are read from the person's PC, so what they can hold is named file
        /// by file on the privacy page (site\data\site\privacy.md, "The logs
        /// sent when a session ends"), and tests\test-session-logs.js fails
        /// when this list names a file that page does not (#3627). Every file
        /// and every line of the scan goes through Scrub first. Capture on a
        /// pool thread before the next game starts and send after SessionEnd.
        /// </summary>
        public static Action CaptureSessionLogs(string id) => CaptureSessionLogs(id, out _);

        static Action CaptureSessionLogs(string id, out bool crashFile)
        {
            crashFile = false;
            try
            {
                string owner;
                DateTime since;
                lock (AccountLock)
                {
                    owner = CaptureOwner(id);
                    if (owner.Length == 0) return null;
                    since = id == session ? sessionStartedUtc : PendingSince(PendingFile, id);
                }
                if (File.Exists(LogFileFor(id))) return () => RetrySessionLogs(id);

                // Name, then where it is. The names are the ones the site
                // accepts; anything else it drops on the floor.
                string plat = Path.Combine(Paths.Game, "Data\\Platform");
                string[][] want = new string[][] {
                    new string[] { "launcher.log",               Path.Combine(Folder, "launcher.log") },
                    // The SKSE crash log, for a game that went down with no
                    // message (entry 105, Djinn on 20 September: "I was on the
                    // menu and alt tabbed to respond and the dev in game on K
                    // menu crashed"). Only the one this session wrote, because
                    // that folder keeps every crash there has ever been. Second
                    // in the list, so a set too big for the site loses the
                    // everyday logs before it loses this one. Sent with a
                    // first line naming it, its size and the snapshot beside
                    // it, so an empty one still arrives (CrashLogText, #2319).
                    new string[] { "crash.log",                  CrashLogSince(Files.SkseLogDir, since) },
                    new string[] { "thornswood-front.log",       Path.Combine(plat, "thornswood-front.log") },
                    new string[] { "thornswood-voice.log",       Path.Combine(plat, "thornswood-voice.log") },
                    new string[] { "thornswood-emotes.log",      Path.Combine(plat, "thornswood-emotes.log") },
                    new string[] { "thornswood-input.log",       Path.Combine(plat, "thornswood-input.log") },
                    new string[] { "thornswood-loadorder.txt",   Path.Combine(plat, "thornswood-loadorder.txt") },
                    new string[] { "thornswood-plugins-light.txt", Path.Combine(plat, "thornswood-plugins-light.txt") },
                    // How the game's start went, from SkyrimPlatform's load to
                    // the game's data load (#6200, the start trace): those
                    // lines are at the head of skyrim-platform.log, which is
                    // sent only by its tail, so the trace keeps them in a
                    // small file of their own as well.
                    new string[] { "thornswood-load.log",        Path.Combine(plat, "thornswood-load.log") },
                    // Skyrim Platform's own log: the browser, the native calls
                    // the plugins make, and any script that threw. The game
                    // starts it afresh each run, so it is this session's. Last,
                    // because it is the biggest: 1.3 MB for a session of under
                    // three minutes on Patrick's machine on 23 September, of
                    // which the tail is sent.
                    new string[] { "skyrim-platform.log",        Path.Combine(Files.SkseLogDir, "skyrim-platform.log") }
                };

                // The crash's snapshot is tied to this session here, the one
                // moment both are known, so a looked-at mark on the sessions
                // page can reach it (#2319, CrashDump.Remember).
                crashFile = want[1][1].Length != 0;
                CrashDump.Remember(want[1][1], id);

                var logs = new List<string>();
                for (int i = 0; i < want.Length; i++)
                {
                    string text = Scrub(want[i][0] == "crash.log" ? CrashLogText(want[i][1]) : ReadLogTail(want[i][1]));
                    if (text.Length > 0) logs.Add("\"" + Escape(want[i][0]) + "\":\"" + Escape(text) + "\"");
                }
                if (logs.Count == 0) return null;
                // Both scans are local. Freeze them with the logs, before the
                // next Play can change either. HTTP stays on the deferred path.
                string issues = IssuesJson(), checks = ChecksJson();
                string snapshot = LogJson(id, owner, null, issues, checks, logs, out int count);
                if (count == 0) return null;
                try
                {
                    SaveLogCopy(id, snapshot);
                }
                catch (Exception ex)
                {
                    // An unavailable disk or DPAPI must not suppress delivery
                    // of this capture or ever write the cleartext instead.
                    Swallow.Note("Discord.SaveLogCopy", ex);
                }
                return () =>
                {
                    string ticket = Ticket;
                    if (CanSendLogs(id, owner, ticket))
                        SendSessionLogs(id, ticket, issues, checks, logs, owner == LegacyOwner);
                };
            }
            catch (Exception ex)
            {
                Note("Could not collect this session's logs: " + Failure.Say("Discord, collecting the session's logs", ex, "thornswood.net"));
                return null;
            }
        }

        // A retry holds just this session's captured report. The one active
        // marker may be replaced at the next Play, independently (#11076).
        const int LogCopies = 8;
        const int SealedLimit = 1536 * 1024; // one MiB, DPAPI overhead and base64
        static string LogFileFor(string id)
        {
            if (!Regex.IsMatch(id, @"\A[0-9a-fA-F]{32}\z")) throw new InvalidDataException("Invalid session id.");
            return Path.Combine(Folder, "logs-retry-" + id + ".dat");
        }

        static bool FinishLogs(string id)
        {
            lock (pendingLock)
            {
                string file = LogFileFor(id);
                if (!ClearPending(id))
                {
                    BlockRecapture(file);
                    return false;
                }
                try
                {
                    File.Delete(file);
                    return true;
                }
                catch (Exception ex) { Swallow.Note("Discord.FinishLogs", ex); }
                return false;
            }
        }

        // An undeletable marker could otherwise capture a later game's
        // logs. Leave an empty slot until the marker can be retired.
        static void BlockRecapture(string file)
        {
            try
            {
                if (!File.Exists(file))
                {
                    if (Directory.GetFiles(Folder, "logs-retry-*.dat*").Length >= LogCopies) return;
                    using var empty = new FileStream(file, FileMode.CreateNew, FileAccess.Write, FileShare.None);
                    return;
                }
                if (new FileInfo(file).Length == 0) return;
                File.Delete(WholeFile.Next(file));
                try { WholeFile.WriteText(file, ""); }
                finally { File.Delete(WholeFile.Next(file)); }
            }
            catch (Exception ex) { Swallow.Note("Discord.BlockRecapture", ex); }
        }

        // Only names generated here. No directory traversal or following
        // links. The launcher mutex excludes other instances for this profile.
        static List<string> WaitingLogs(int capacity, out int used)
        {
            var waiting = new List<string>();
            used = 0;
            lock (pendingLock)
            {
                if (!Directory.Exists(Folder)) return waiting;
                var files = new DirectoryInfo(Folder).GetFiles("logs-retry-*.dat*");
                Array.Sort(files, (a, b) => b.LastWriteTimeUtc.CompareTo(a.LastWriteTimeUtc));
                DateTime cutoff = DateTime.UtcNow.AddDays(-7);
                foreach (var file in files)
                {
                    var match = Regex.Match(file.Name, @"\Alogs-retry-([0-9a-fA-F]{32})\.dat(\.new)?\z");
                    if (!match.Success) continue;
                    used++;
                    string id = match.Groups[1].Value;
                    try
                    {
                        if ((file.Attributes & FileAttributes.ReparsePoint) != 0) continue;
                        if (match.Groups[2].Success)
                        {
                            file.Delete(); // interrupted atomic write
                            used--;
                        }
                        else if (file.Length == 0 || file.LastWriteTimeUtc < cutoff)
                        {
                            if (FinishLogs(id)) used--;
                        }
                        else waiting.Add(id);
                    }
                    catch (Exception ex) { Swallow.Note("Discord.WaitingLogs", ex); }
                }
                // Reserve space before writing. A locked or read-only file
                // still consumes a slot, even when it is no longer eligible.
                for (int i = waiting.Count - 1; i >= 0 && used > capacity; i--)
                {
                    if (FinishLogs(waiting[i])) used--;
                    waiting.RemoveAt(i);
                }
            }
            return waiting;
        }

        static void SaveLogCopy(string id, string snapshot)
        {
            string sealedText = Secrets.Protect(snapshot);
            if (!sealedText.StartsWith("dpapi:", StringComparison.Ordinal) || sealedText.Length > SealedLimit)
                throw new InvalidDataException("Could not protect the session report.");
            lock (pendingLock)
            {
                string file = LogFileFor(id);
                if (File.Exists(file)) return;
                WaitingLogs(LogCopies - 1, out int used);
                if (used >= LogCopies) return;
                // This profile may contain an unfinished .new from a prior run.
                File.Delete(WholeFile.Next(file));
                WholeFile.WriteText(file, sealedText, new UTF8Encoding(false), Secrets.LockDown);
            }
        }

        static void RetrySessionLogs(string id)
        {
            try
            {
                string stored;
                lock (pendingLock)
                {
                    string file = LogFileFor(id);
                    if (!File.Exists(file) || (File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0) return;
                    using var input = File.OpenRead(file);
                    if (input.Length == 0 || input.Length > SealedLimit) return;
                    var bytes = new byte[(int)input.Length];
                    input.ReadExactly(bytes);
                    stored = Encoding.UTF8.GetString(bytes);
                }
                // Secrets.Unprotect accepts unencrypted legacy tickets. This
                // format has no plaintext predecessor, so refuse such files.
                if (!stored.StartsWith("dpapi:", StringComparison.Ordinal)) return;
                string clear = Secrets.Unprotect(stored);
                if (clear.Length == 0 || Encoding.UTF8.GetByteCount(clear) > LogBodyMax) return;
                using var report = JsonDocument.Parse(clear);
                var root = report.RootElement;
                if (root.GetProperty("session").GetString() != id) return;
                string owner = root.GetProperty("owner").GetString();
                var logs = new List<string>();
                foreach (var log in root.GetProperty("logs").EnumerateObject())
                    logs.Add("\"" + Escape(log.Name) + "\":" + log.Value.GetRawText());
                string ticket = Ticket;
                if (!CanSendLogs(id, owner, ticket)) return;
                SendSessionLogs(id, ticket, root.GetProperty("issues").GetRawText(),
                                root.GetProperty("checks").GetRawText(), logs, owner == LegacyOwner);
            }
            catch (Exception ex) { Swallow.Note("Discord.RetrySessionLogs", ex); }
        }

        // A local record has the owner instead of a credential. Rebuild the
        // request with the current ticket each time. Its length can change.
        static string LogJson(string id, string owner, string ticket, string issues, string checks,
                              List<string> logs, out int n)
        {
            var sb = new StringBuilder();
            sb.Append("{").Append(owner != null ? "\"owner\":\"" : "\"ticket\":\"")
              .Append(Escape(owner ?? ticket)).Append("\"");
            sb.Append(",\"session\":\"").Append(Escape(id)).Append("\"");
            sb.Append(",\"issues\":").Append(issues);
            sb.Append(",\"checks\":").Append(checks);
            sb.Append(",\"logs\":{");
            // Send writes UTF-8 and the site limits the bytes it receives.
            // Count the escaped fields and reserve the two closing braces.
            int bytes = Encoding.UTF8.GetByteCount(sb.ToString()) + 2;
            n = 0;
            foreach (string one in logs)
            {
                // Keep the other logs when this one would exceed the upload limit.
                int cost = Encoding.UTF8.GetByteCount(one) + (n > 0 ? 1 : 0);
                if (bytes + cost > LogBodyMax) continue;
                if (n > 0) sb.Append(",");
                sb.Append(one);
                bytes += cost;
                n++;
            }
            return sb.Append("}}").ToString();
        }

        // /api/play/logs can return 200 with stored:false. An intermediary
        // can also return its own 404 or 409. Only the site's receipt counts.
        static bool LogReceipt(int code, string reply, bool legacy)
        {
            if (code != 200 && code != 409 && (code != 404 || legacy)) return false;
            if (string.IsNullOrEmpty(reply)) return false;
            try
            {
                using var doc = JsonDocument.Parse(reply);
                var body = doc.RootElement;
                if (body.ValueKind != JsonValueKind.Object || !body.TryGetProperty("ok", out var ok)) return false;
                if (code == 200) return ok.ValueKind == JsonValueKind.True &&
                    body.TryGetProperty("stored", out var stored) && stored.ValueKind == JsonValueKind.True;
                return ok.ValueKind == JsonValueKind.False && body.TryGetProperty("why", out var why)
                    && why.ValueKind == JsonValueKind.String
                    && why.GetString() == (code == 409 ? "already sent" : "no such session");
            }
            catch (JsonException)
            {
                // A proxy can return a sign-in page. The caller logs the status
                // and keeps the report. Never copy the response into our logs.
                return false;
            }
        }

        static void SendSessionLogs(string id, string ticket, string issues, string checks, List<string> logs, bool legacy)
        {
            try
            {
                string body = LogJson(id, null, ticket, issues, checks, logs, out int n);
                if (n == 0) return;

                string reply;
                int code = PostJson(Site + "/api/play/logs", body, out reply);

                // A legacy 404 can mean the original account is not linked
                // today. Keep its original capture within the same limits.
                if (LogReceipt(code, reply, legacy))
                {
                    FinishLogs(id);
                    Note(code == 200 ? "Sent " + n + " log(s) from this session to thornswood.net." :
                         code == 409 ? "This session's logs were already sent; the site kept the first set." :
                                       "The site has no record of that session, so its logs were not kept.");
                    return;
                }
                Note("Could not send this session's logs: " +
                     (code == 0 ? "the site could not be reached" : "it answered " + code) +
                     ". They will be sent at the next start.");
            }
            catch (Exception ex)
            {
                Note("Could not send this session's logs: " + Failure.Say("Discord, the session's logs", ex, "thornswood.net"));
            }
        }

        /// <summary>
        /// Every blocker and warning the scan found, with MORE than the
        /// launcher's own window shows.
        ///
        /// The window shows the sentence and a Fix button. The Issue carries
        /// more than that and always has: which plugin it is about, whether
        /// the file is absent or merely wrong, and the size, CRC and manifest
        /// index the server expects. On the launcher that detail would be
        /// noise in front of somebody who only wants to press Fix. On the
        /// sessions page it is the difference between "their mods were wrong"
        /// and "SkyUI_SE.esp is 402 bytes short of the server's copy", which
        /// is the one worth reading when the person is not in the room.
        ///
        /// Read here rather than sent from the Play page, because a session
        /// ends long after Play and the scan is cheap.
        /// </summary>
        static string IssuesJson()
        {
            var sb = new StringBuilder();
            sb.Append("[");
            try
            {
                int n = 0;
                foreach (Issue i in Verify.Run())
                {
                    if (i == null) continue;
                    if (n > 0) sb.Append(",");
                    sb.Append("{\"text\":\"").Append(Escape(Scrub(i.Text))).Append("\"");
                    sb.Append(",\"blocking\":").Append(i.Blocking ? "true" : "false");
                    sb.Append(",\"absent\":").Append(i.Absent ? "true" : "false");
                    if (!string.IsNullOrEmpty(i.Plugin))
                    {
                        sb.Append(",\"plugin\":\"").Append(Escape(Scrub(i.Plugin))).Append("\"");
                        sb.Append(",\"wantSize\":").Append(i.WantSize.ToString(CultureInfo.InvariantCulture));
                        sb.Append(",\"wantCrc\":").Append(i.WantCrc.ToString(CultureInfo.InvariantCulture));
                        sb.Append(",\"wantIndex\":").Append(i.WantIndex.ToString(CultureInfo.InvariantCulture));
                    }
                    sb.Append("}");
                    n++;
                    if (n >= 100) break;   // a list this long is one fault, not a hundred
                }
            }
            catch (Exception ex) { Swallow.Note("Discord.IssuesJson", ex); }
            sb.Append("]");
            return sb.ToString();
        }

        /// <summary>
        /// The readiness rows the Play page shows, as they stood at the end of
        /// the session. A row that is not Ok is why Play was shut, and that is
        /// worth having against the session where somebody says they could not
        /// get in.
        /// </summary>
        static string ChecksJson()
        {
            var sb = new StringBuilder();
            sb.Append("[");
            try
            {
                int n = 0;
                foreach (Check c in Checks.All(cfgFor))
                {
                    if (c == null || c.Ok) continue;   // only what was wrong
                    if (n > 0) sb.Append(",");
                    sb.Append("{\"name\":\"").Append(Escape(Scrub(c.Name))).Append("\"");
                    sb.Append(",\"detail\":\"").Append(Escape(Scrub(c.Detail))).Append("\"}");
                    n++;
                    if (n >= 40) break;
                }
            }
            catch (Exception ex) { Swallow.Note("Discord.ChecksJson", ex); }
            sb.Append("]");
            return sb.ToString();
        }

        /// <summary>
        /// The config the checks are run against. Set once by the shell so
        /// this class does not have to reach into it.
        /// </summary>
        static Config cfgFor;
        public static void UseConfig(Config c) { cfgFor = c; }

        /// <summary>
        /// The last of a log, or "" when there is nothing worth sending.
        ///
        /// Most logs need only the tail. The input log also needs its first
        /// mouse reads. The game may still be releasing a file when we
        /// read it. Skip any file we cannot open.
        /// </summary>
        const int LogTailBytes = 192 * 1024;
        static string ReadLogTail(string path)
        {
            return ReadLogEnds(path, 0);
        }

        static string ReadLogEnds(string path, int keepHeadBytes)
        {
            try
            {
                if (!File.Exists(path)) return "";
                using (var fs = new FileStream(path, FileMode.Open, FileAccess.Read,
                                               FileShare.ReadWrite | FileShare.Delete))
                {
                    long len = fs.Length;
                    if (len == 0) return "";
                    if (len > LogTailBytes && keepHeadBytes == 0 && Path.GetFileName(path) == "thornswood-input.log")
                        return ReadInputExcerpt(fs);
                    bool split = len > LogTailBytes && keepHeadBytes > 0;
                    string head = "";
                    if (split)
                    {
                        var start = new byte[keepHeadBytes];
                        int read = fs.Read(start, 0, start.Length);
                        head = Encoding.UTF8.GetString(start, 0, read);
                        int nl = head.LastIndexOf('\n');
                        if (nl >= 0) head = head.Substring(0, nl + 1);
                    }
                    int take = (int)Math.Min(len, split ? LogTailBytes - keepHeadBytes : LogTailBytes);
                    fs.Seek(len - take, SeekOrigin.Begin);
                    var buf = new byte[take];
                    int got = fs.Read(buf, 0, take);
                    string s = Encoding.UTF8.GetString(buf, 0, got);
                    // A tail almost always starts mid line. Drop the fragment
                    // so the first line in the file is a whole one.
                    if (len > take)
                    {
                        int nl = s.IndexOf('\n');
                        if (nl >= 0 && nl + 1 < s.Length) s = s.Substring(nl + 1);
                    }
                    return split ? head + "\n... middle of crash log omitted ...\n" + s : s;
                }
            }
            catch { return ""; }
        }

        // #7763. Five-second meters crowd the first 40 mouse reads out of
        // a long session's tail. Reserve 24 KiB for startup, including the
        // device timings. Cut at newline bytes before decoding either end.
        static string ReadInputExcerpt(FileStream fs)
        {
            const int startBytes = 24 * 1024;
            const string gap = "... middle of input log omitted ...\n";
            var head = new byte[startBytes];
            fs.ReadExactly(head);
            int end = Array.LastIndexOf(head, (byte)'\n') + 1;

            // Include one byte before the tail to keep a line that fits exactly.
            var tail = new byte[LogTailBytes - startBytes - Encoding.UTF8.GetByteCount(gap) + 1];
            fs.Seek(-tail.Length, SeekOrigin.End);
            fs.ReadExactly(tail);
            int first = Array.IndexOf(tail, (byte)'\n') + 1;
            int last = Array.LastIndexOf(tail, (byte)'\n') + 1;
            if (end == 0 && first == last) return "";

            // A malformed byte in a device name must not expand past the cap.
            var utf8 = Encoding.GetEncoding(Encoding.UTF8.CodePage,
                EncoderFallback.ReplacementFallback, DecoderFallback.ReplacementFallback);
            return utf8.GetString(head, 0, end) + gap + utf8.GetString(tail, first, last - first);
        }

        /// <summary>
        /// The launcher's limit for the full JSON request in UTF-8 bytes.
        /// /api/play/logs in site/lib/serve.js allows another 64 KiB for
        /// metadata. Beyond that the site rejects the entire set (#9556).
        /// </summary>
        const int LogBodyMax = 1024 * 1024;

        /// <summary>
        /// When the session being sent began, or MinValue when that is not
        /// known.
        ///
        /// Read off the pending marker, which SessionStart writes as the game
        /// starts, so it is the same answer at the end of the session and at
        /// the next launcher start after a session that took the launcher down
        /// with it. Only when the marker names this session: a marker left by
        /// another one would date the wrong window.
        /// </summary>
        static DateTime PendingSince(string pendingFile, string id)
        {
            try
            {
                if (string.IsNullOrEmpty(id) || !File.Exists(pendingFile)) return DateTime.MinValue;
                if (PendingSession(pendingFile) != id) return DateTime.MinValue;
                return File.GetLastWriteTimeUtc(pendingFile);
            }
            catch { return DateTime.MinValue; }
        }

        /// <summary>
        /// The newest SKSE crash log written at or after sinceUtc, or "".
        ///
        /// CrashLogger names them crash-YYYY-MM-DD-HH-MM-SS.log and never
        /// deletes one, so an older crash is always sitting there, and sending
        /// it against this session would blame this session for it. With no
        /// start to measure from, none is sent. Whole, in practice: the two on
        /// Patrick's machine (19 and 22 September) are 45 KB and 48 KB, well
        /// under the tail ReadLogTail takes.
        /// </summary>
        static string CrashLogSince(string dir, DateTime sinceUtc)
        {
            try
            {
                if (sinceUtc == DateTime.MinValue || !Directory.Exists(dir)) return "";
                string best = "";
                DateTime bestAt = DateTime.MinValue;
                foreach (string f in Directory.GetFiles(dir, "crash-*.log"))
                {
                    DateTime at = File.GetLastWriteTimeUtc(f);
                    if (at < sinceUtc || at <= bestAt) continue;
                    best = f;
                    bestAt = at;
                }
                return best;
            }
            catch { return ""; }
        }

        /// <summary>
        /// This session's crash log as it is sent: a first line from the
        /// launcher naming the log, its size and the full crash snapshot
        /// beside it, then the log. Oversized reports keep the exception and
        /// first stack frames at the beginning as well as the tail.
        /// "" when there is no crash log.
        ///
        /// WHY THE FIRST LINE (#2319). A crash that hangs inside the crash
        /// handler leaves Crash Logger's log empty: the game's own logs stop
        /// at the second the log is named for, and the game sits until it is
        /// closed. Three dev crashes went that way between 29 Sep and 6 Oct.
        /// ReadLogTail gives "" for an empty file and an empty log is never
        /// sent, so those sessions reached the site with no crash.log, the
        /// sessions page did not mark them and the staff channel heard
        /// nothing. With this line the crash is in the set whatever the log
        /// holds, and the site marks any session whose set has a crash.log,
        /// which CrashLogSince only ever picks from this session.
        /// </summary>
        static string CrashLogText(string path)
        {
            if (string.IsNullOrEmpty(path)) return "";
            long bytes = -1;
            // The snapshot beside it, by CrashDump's own rule; only its size is read, and it is never sent.
            string dump = CrashDump.Beside(path);
            long dumpBytes = -1;
            try
            {
                if (File.Exists(path)) bytes = new FileInfo(path).Length;
                if (dump != null) dumpBytes = new FileInfo(dump).Length;
            }
            catch (Exception ex) { Swallow.Note("Discord.CrashLogText", ex); }
            string head = CrashLogHead(Path.GetFileName(path), bytes, dump == null ? "" : Path.GetFileName(dump), dumpBytes);
            return head + "\n" + (bytes > 0 ? ReadLogEnds(path, 32 * 1024) : "");
        }

        /// <summary>
        /// The launcher's first line on a crash log it sends. bytes and
        /// dumpBytes are -1 when the file could not be read or is not there.
        /// The site reads "is empty" in it as the crash with nothing in its
        /// log (server.js, crashOf).
        /// </summary>
        static string CrashLogHead(string log, long bytes, string dump, long dumpBytes)
        {
            string s = "Sent by the launcher: this session crashed. Crash Logger's log of it is " + log;
            if (bytes == 0) s += ", and it is empty: 0 bytes when the launcher read it, so nothing of the crash is in it.";
            else if (bytes < 0) s += ", and it could not be read when the launcher read it.";
            else s += ", " + bytes.ToString("N0", CultureInfo.InvariantCulture) + " bytes; what it says follows.";
            if (dumpBytes >= 0)
                s += " The full crash snapshot beside it is " + dump + ", " + dumpBytes.ToString("N0", CultureInfo.InvariantCulture) +
                     " bytes; it stays on that PC.";
            else s += " There is no crash snapshot beside it.";
            return s;
        }

        /// <summary>
        /// A log with anything shaped like a voice join token or a Discord
        /// ticket taken out, before it leaves this machine.
        ///
        /// The game holds the join token (thornswood-front.js hands it to the
        /// browser page), and a crash log dumps what was on the stack, so a
        /// crash at the wrong moment could carry one, although the plugins
        /// take care never to log it. Matched by shape rather than by the
        /// current value, because the token is renewed every few minutes and
        /// the one in a crash is whichever was live then:
        /// "v2.profile.minted.nonce.signature" from voice-server.js
        /// signToken (#1322), the older "v1.profile.until.signature", and
        /// "tk1.body.signature" from the site.
        ///
        /// And who the PC belongs to (#3627). The launcher's log names files
        /// under the Windows user folder (a .NET error names the full path of
        /// the file it failed on, and Vortex keeps everything under AppData),
        /// the voice page logs its own file:// address, and the folder's name
        /// is usually the Windows account's, often a real name. None of that
        /// helps anybody read a fault, and the privacy page promises it is
        /// taken out, so the user folder, any other folder under a Users
        /// folder, the account name as a folder and the PC's name are all
        /// replaced here, the one place every log and scan line leaves by.
        /// The values are read here and not kept, so a test can hand
        /// ScrubFor its own.
        /// </summary>
        internal static string Scrub(string text)
        {
            return ScrubFor(text, Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
                            Environment.UserName, Environment.MachineName);
        }

        static string ScrubFor(string text, string profile, string user, string machine)
        {
            if (string.IsNullOrEmpty(text)) return "";
            string s = Regex.Replace(text, @"\bv1\.[0-9]+\.[0-9]+\.[A-Za-z0-9_-]{16,}", "v1.[join token removed]");
            s = Regex.Replace(s, @"\bv2\.[0-9]+\.[0-9]+\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}", "v2.[join token removed]");
            s = Regex.Replace(s, @"\btk1\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}", "tk1.[ticket removed]");
            // The join pass (#937), "jp1.body.signature" from the site's makePass.
            s = Regex.Replace(s, @"\bjp1\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}", "jp1.[join pass removed]");

            // This PC's user folder, however a log wrote it: with backslashes,
            // doubled in JSON, with forward slashes and %20 for a space in a
            // file:// address. Not when the next letter carries the name on,
            // so a folder named Al is not taken out of one named Alba.
            string[] parts = (profile ?? "").Split(new[] { '\\', '/' }, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length >= 2)
            {
                var sep = new string[parts.Length];
                for (int i = 0; i < parts.Length; i++) sep[i] = Regex.Escape(parts[i]).Replace("\\ ", "(?: |%20)");
                s = Regex.Replace(s, string.Join(@"[\\/]{1,2}", sep) + @"(?![\w-])", "%USERPROFILE%", RegexOptions.IgnoreCase);
            }
            // Any other folder under a Users folder: another account on this
            // PC, or this one by its short 8.3 name, spaces and all, up to the
            // separator before the next folder. Public and Default belong to
            // nobody.
            s = Regex.Replace(s, @"(\b[A-Za-z]:[\\/]{1,2}Users[\\/]{1,2})(?!(?:Public|Default)[\\/])[^\\/:*?""<>|\r\n\t ]+(?: [^\\/:*?""<>|\r\n\t ]+)*(?=[\\/])",
                              "$1[user]", RegexOptions.IgnoreCase);
            // The account's name as a folder anywhere else, D:\Games\<name>\.
            if (!string.IsNullOrEmpty(user))
                s = Regex.Replace(s, @"(?<=[\\/])" + Regex.Escape(user) + @"(?=[\\/]|$|[\s""'])", "[user]",
                                  RegexOptions.IgnoreCase | RegexOptions.Multiline);
            // The PC's own name, wherever it stands as a word.
            if (!string.IsNullOrEmpty(machine))
                s = Regex.Replace(s, @"(?<![\w-])" + Regex.Escape(machine) + @"(?![\w-])", "[pc]", RegexOptions.IgnoreCase);
            return s;
        }

        /// <summary>Everything both ends send, without the closing brace.</summary>
        static string Head(string id, int profileId)
        {
            return "{\"ticket\":\"" + Escape(Ticket) + "\"" +
                   ",\"session\":\"" + Escape(id) + "\"" +
                   (profileId > 0 ? ",\"profileId\":" + profileId : "") +
                   ",\"channel\":\"" + Escape(string.IsNullOrEmpty(Channel) ? "main" : Channel) + "\"" +
                   ",\"version\":\"" + Escape(Updater.Version) + "\"";
        }

        static void Send(string what, string url, string json)
        {
            try
            {
                if (!Linked)
                {
                    Note("Did not tell thornswood.net the session " + what +
                         ": this copy is not linked to a Discord account.");
                    return;
                }
                string reply;
                int code = PostJson(url, json, out reply);
                if (code == 200) return;
                Note("thornswood.net did not record the session " + what + ": " +
                     (code == 0 ? "the site could not be reached" : "it answered " + code) + ".");
            }
            catch (Exception ex)
            {
                Note("Could not tell thornswood.net the session " + what + ": " + Failure.Say("Discord, the session " + what, ex, "thornswood.net"));
            }
        }

        /// <summary>
        /// Straight into launcher.log. Shell.Log writes the status line as well
        /// and has to be on the window's thread; these run on the pool.
        /// </summary>
        static void Note(string line)
        {
            LauncherLog.Line(line);
        }

        public static int PostJson(string url, string json, out string reply)
        {
            return Send("POST", url, json, out reply);
        }

        /// <summary>
        /// Why the last Send on this thread got no answer at all, and how long
        /// it waited, or empty when it got one. Send returns 0 for every such
        /// failure, so until 22 October a timeout, a refused connection and a
        /// name that would not resolve all reached the log as the same "not
        /// answering", and a check in that failed while the game was starting
        /// (launcher.log, 22 Oct, 13:16:06 and 13:17:44) could not say which.
        /// Per thread, because check ins run on pool threads side by side.
        /// </summary>
        [ThreadStatic] public static string LastFailure;

        /// <summary>
        /// One call to the site and whatever it answered: the status code, and
        /// the body in reply, refusals included. 0 is the site not reached at
        /// all, which is not a refusal and is never read as one.
        ///
        /// The method is the caller's, because not every door the launcher may
        /// use is a POST: the gallery queue is a GET and taking an approved
        /// picture off the gallery is a DELETE (#731). json is the body when
        /// there is one and null when there is none, so a GET asks with
        /// nothing rather than with an empty object.
        /// </summary>
        public static int Send(string method, string url, string json, out string reply)
        {
            reply = "";
            LastFailure = "";
            var took = System.Diagnostics.Stopwatch.StartNew();
            try
            {
                using (var req = new HttpRequestMessage(new HttpMethod(method), url))
                {
                    req.Headers.TryAddWithoutValidation("User-Agent", "Thornswood");
                    if (json != null)
                    {
                        req.Content = new ByteArrayContent(Encoding.UTF8.GetBytes(json));
                        req.Content.Headers.TryAddWithoutValidation("Content-Type", "application/json");
                    }
                    using (HttpResponseMessage res = Http.Send(req, 15000))
                    {
                        // A refusal is an answer, not a failure. 403 with a
                        // reason in it is exactly what this wants to read.
                        reply = ReadReply(res, "Discord.Send, reading refusal body");
                        return (int)res.StatusCode;
                    }
                }
            }
            catch (Exception ex) when (ex is HttpRequestException || ex is TimeoutException)
            {
                // The kind, in the words the log has always used for it:
                // Timeout, ConnectFailure, NameResolutionFailure,
                // SecureChannelFailure and the like.
                LastFailure = FailureKind(ex) + " after " + took.ElapsedMilliseconds + " ms";
                return 0;
            }
            catch (Exception ex)
            {
                Swallow.Note("Discord.Send", ex);
                LastFailure = ex.GetType().Name + " after " + took.ElapsedMilliseconds + " ms";
                return 0;
            }
        }

        /// <summary>
        /// What kind of failure left a request with no answer, named as
        /// .NET Framework's WebExceptionStatus named it, so the log line
        /// (Discord.LastFailure) reads as it always has.
        /// </summary>
        static string FailureKind(Exception ex)
        {
            if (ex is TimeoutException) return "Timeout";
            var h = ex as HttpRequestException;
            if (h == null) return ex.GetType().Name;
            switch (h.HttpRequestError)
            {
                case HttpRequestError.NameResolutionError: return "NameResolutionFailure";
                case HttpRequestError.ConnectionError: return "ConnectFailure";
                case HttpRequestError.SecureConnectionError: return "SecureChannelFailure";
                case HttpRequestError.ProxyTunnelError: return "ProxyNameResolutionFailure";
                case HttpRequestError.ResponseEnded: return "ConnectionClosed";
                case HttpRequestError.InvalidResponse: return "ServerProtocolViolation";
                default: return h.HttpRequestError.ToString();
            }
        }

        /// <summary>
        /// The answer's body as text, read as the old StreamReader over the
        /// response read it (UTF-8 unless a byte order mark says otherwise).
        /// A body that will not read leaves the reply empty, said in the log
        /// under where.
        /// </summary>
        static string ReadReply(HttpResponseMessage res, string where)
        {
            try
            {
                using (var r = new StreamReader(new MemoryStream(Http.Body(res, Http.DefaultReadMs)))) return r.ReadToEnd();
            }
            catch (Exception ex)
            {
                if (res.IsSuccessStatusCode) throw;
                Swallow.Note(where, ex);
                return "";
            }
        }

        /// <summary>
        /// POST raw bytes as the request body. The gallery submit path uses
        /// this: the body IS the file, and the ticket and note ride in the
        /// query, matching /api/gallery/submit on the site. timeoutMs of 0
        /// means sixty seconds, enough for a large screenshot.
        /// </summary>
        public static int PostBytes(string url, byte[] data, string contentType, int timeoutMs, out string reply)
        {
            reply = "";
            if (data == null) data = new byte[0];
            try
            {
                using (var req = new HttpRequestMessage(HttpMethod.Post, url))
                {
                    req.Headers.TryAddWithoutValidation("User-Agent", "Thornswood");
                    req.Content = new ByteArrayContent(data);
                    req.Content.Headers.TryAddWithoutValidation("Content-Type", string.IsNullOrEmpty(contentType) ? "application/octet-stream" : contentType);
                    using (HttpResponseMessage res = Http.Send(req, timeoutMs > 0 ? timeoutMs : 60000))
                    {
                        reply = ReadReply(res, "Discord.PostBytes, reading refusal body");
                        return (int)res.StatusCode;
                    }
                }
            }
            catch (Exception ex) when (ex is HttpRequestException || ex is TimeoutException)
            {
                return 0;
            }
            catch (Exception ex)
            {
                Swallow.Note("Discord.PostBytes", ex);
                return 0;
            }
        }

        // Small enough to not want a JSON library for. Flat objects only, which
        // is all either endpoint returns.
        static string Field(string json, string key)
        {
            if (string.IsNullOrEmpty(json)) return "";
            string needle = "\"" + key + "\"";
            int i = json.IndexOf(needle, StringComparison.Ordinal);
            if (i < 0) return "";
            i = json.IndexOf(':', i + needle.Length);
            if (i < 0) return "";
            i++;
            while (i < json.Length && (json[i] == ' ' || json[i] == '\t')) i++;
            if (i >= json.Length) return "";
            if (json[i] == '"')
            {
                var sb = new StringBuilder();
                for (i++; i < json.Length; i++)
                {
                    if (json[i] == '\\' && i + 1 < json.Length)
                    {
                        i++;
                        if (json[i] == 'n') sb.Append('\n');
                        else if (json[i] == 't') sb.Append('\t');
                        else if (json[i] == 'u' && i + 4 < json.Length)
                        {
                            sb.Append((char)Convert.ToInt32(json.Substring(i + 1, 4), 16));
                            i += 4;
                        }
                        else sb.Append(json[i]);
                        continue;
                    }
                    if (json[i] == '"') break;
                    sb.Append(json[i]);
                }
                return sb.ToString();
            }
            int end = i;
            while (end < json.Length && json[end] != ',' && json[end] != '}') end++;
            return json.Substring(i, end - i).Trim();
        }

        /// <summary>
        /// A string as it goes inside quotes in JSON.
        ///
        /// Line breaks and every other control character too, not just the
        /// backslash and the quote. JSON does not allow a raw line break in a
        /// string, and the site's JSON.parse refuses the whole body over one.
        /// Every log is nothing but line breaks, so until this, every set of
        /// session logs reached the site as an empty object with no ticket in
        /// it, and the site answered 401. Measured in Profile\launcher.log on
        /// Patrick's machine on 24 September: 27 uploads since 22 September,
        /// 27 answered 401, none sent. The start and the end of each session,
        /// which carry no line break, were recorded all along.
        /// </summary>
        public static string Escape(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            var sb = new StringBuilder(s.Length + 64);
            foreach (char c in s)
            {
                if (c == '\\') sb.Append("\\\\");
                else if (c == '"') sb.Append("\\\"");
                else if (c == '\n') sb.Append("\\n");
                else if (c == '\r') sb.Append("\\r");
                else if (c == '\t') sb.Append("\\t");
                else if (c < ' ') sb.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                else sb.Append(c);
            }
            return sb.ToString();
        }
    }
}
