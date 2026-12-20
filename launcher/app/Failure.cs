using System;
using System.ComponentModel;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Net.WebSockets;
#if !NETFRAMEWORK
using System.Text.Json;
#endif

namespace Thornswood
{
    /// <summary>
    /// What a person reads when something the launcher tried fails (#4633).
    ///
    /// Every catch in launcher/app that shows, returns or passes on what went
    /// wrong comes here instead of reading the exception's Message. Windows'
    /// own sentence ("The process cannot access the file ... because it is
    /// being used by another process") says what happened in Windows' terms
    /// and nothing about what to do, so it is never what a person reads. It
    /// goes to launcher.log whole, with the stack, through Swallow.Note, and
    /// the person reads which file it was and the next step.
    ///
    /// The launcher's own sentences pass through as written: a plain
    /// Exception, or one of the launcher's own kinds (InstallStop,
    /// GeneratedStop), is only ever thrown by this code with words meant for
    /// a person. Windows and .NET never throw a bare Exception.
    ///
    /// Why is the reason alone, for a line that already says what to do
    /// next. Say is the reason and the next step. Both write the exception to
    /// launcher.log, so a caller never notes it a second time.
    /// launcher/tests/test-4633-plain-failures.ps1 holds every catch to this.
    ///
    /// The move program (launcher/move, #8399) compiles this same file, so
    /// the old launcher's last step says a failure in these words too. It is
    /// .NET Framework 4.8 with nothing beside its exe, which has no
    /// System.Text.Json: it reads no JSON with it, so a JsonException cannot
    /// reach it, and that one kind is left out of its build. Its own Swallow
    /// writes to the same Profile\launcher.log.
    /// </summary>
    static class Failure
    {
        enum Kind { Ours, InUse, Denied, Missing, Full, TooLong, Offline, NotStarted, Unreadable, PortTaken, NoListen, Other }

        /// <summary>
        /// Where a stop sends people for help, with the link that gets them
        /// there (#4739). Someone stuck at setup may not be in the Discord
        /// yet, so "the Discord" alone leaves them nowhere to go. The site's
        /// /discord opens the invite. launcher/tests/test-4739-setup-stops.ps1
        /// holds every setup stop to this.
        /// </summary>
        internal const string StaffDiscord = "the Thornswood Discord (join it at thornswood.net/discord)";

        /// <summary>The reason and the next step, in full sentences. The exception goes to launcher.log.</summary>
        public static string Say(string where, Exception ex) { return Say(where, ex, null); }

        /// <param name="what">The file, folder or thing the caller was working on, when it knows it better than the exception does.</param>
        public static string Say(string where, Exception ex, string what)
        {
            Swallow.Note(where, ex);
            return Words(ex, what, true);
        }

        /// <summary>The reason alone, with no full stop, for a line that already says what to do next. The exception goes to launcher.log.</summary>
        public static string Why(string where, Exception ex) { return Why(where, ex, null); }

        public static string Why(string where, Exception ex, string what)
        {
            Swallow.Note(where, ex);
            return Words(ex, what, false).TrimEnd('.');
        }

        /// <summary>
        /// The reason alone, as Why says it, without writing the exception to
        /// launcher.log. Only for a catch whose failure is an outcome the code
        /// expects and already writes itself: a voice socket the server
        /// closed, which is looked for again, or Online.AskPort, which writes
        /// once per change and notes the exception then (#4350). Noting those
        /// on every ask or every reconnect would fill the log with the same
        /// exception. Anything else uses Why or Say.
        /// </summary>
        public static string Plain(Exception ex, string what)
        {
            return Words(ex, what, false).TrimEnd('.');
        }

        /// <summary>True when Windows refused access because another process holds the file open.</summary>
        public static bool IsInUse(Exception ex)
        {
            ex = Inner(ex);
            return ex != null && KindOf(ex) == Kind.InUse;
        }

        static string Words(Exception ex, string what, bool next)
        {
            ex = Inner(ex);
            if (ex == null) return next ? "It stopped without saying why. If it happens again, send your launcher log to staff in " + StaffDiscord + "." : "it stopped without saying why";
            Kind kind = KindOf(ex);
            if (kind == Kind.Ours) return next ? ex.Message.Trim() : ex.Message.Trim().TrimEnd('.');
            string name = kind == Kind.PortTaken || kind == Kind.NoListen ? (what ?? "the port it listens on") : Name(ex, what);
            switch (kind)
            {
                case Kind.InUse:
                    return name + " is open in another program, so Windows would not let the launcher change it" +
                        (next ? ". Close Skyrim, Vortex and anything else that has it open, then try again." : "");
                case Kind.Denied:
                    return "Windows refused the launcher access to " + name +
                        (next ? ". Check that it is not marked read-only and that your antivirus is not blocking Thornswood, then try again." : "");
                case Kind.Missing:
                    return name + " is not there" +
                        (next ? ". Press Fix on Diagnostics to put back what the launcher needs, then try again." : "");
                case Kind.Full:
                    return "the drive " + name + " is on is full" +
                        (next ? ". Free some space on it, then try again." : "");
                case Kind.TooLong:
                    return "the path to " + name + " is longer than Windows allows" +
                        (next ? ". Move the Thornswood folder somewhere with a shorter path, such as C:\\Thornswood, then try again." : "");
                case Kind.Offline:
                    return (what ?? "the server") + " could not be reached" +
                        (next ? ". Check your internet connection, then try again." : "");
                case Kind.NotStarted:
                    return "Windows could not start " + name +
                        (next ? ". Check that it is still installed, then try again." : "");
                case Kind.PortTaken:
                    return "another program on this PC is already using " + name +
                        (next ? ". Close the program that uses it, or restart your PC, then try again." : "");
                case Kind.NoListen:
                    return "Windows would not let the launcher listen on " + name + " (error " + ((HttpListenerException)ex).ErrorCode + ")" +
                        (next ? ". Restart your PC, then try again, and if it happens again, send your launcher log to staff in " + StaffDiscord + "." : "");
                case Kind.Unreadable:
                    return name + " could not be read, because what is in it is not what the launcher expects" +
                        (next ? ". Press Fix on Diagnostics to put it back, then try again." : "");
                default:
                    return "Windows stopped it while the launcher worked on " + name +
                        (next ? ". Try again, and if it happens again, send your launcher log to staff in " + StaffDiscord + "." : "");
            }
        }

        // The exception that says what really happened: not the wrapper a
        // task or a list of tasks puts round it.
        // WebClient (the move program's download) puts a WebException with
        // no status round anything that is not the network's, such as the
        // file it writes being refused: the inner one says what happened.
        static Exception Inner(Exception ex)
        {
            while (ex != null && ex.InnerException != null &&
                   (ex is AggregateException || ex is System.Reflection.TargetInvocationException || ex is TypeInitializationException ||
                    (ex is WebException && ((WebException)ex).Status == WebExceptionStatus.UnknownError)))
                ex = ex.InnerException;
            return ex;
        }

        // Windows' error numbers, as HRESULTs: they say the same thing on a
        // Windows in any language, where the message is translated.
        const int FileNotFound = unchecked((int)0x80070002), PathNotFound = unchecked((int)0x80070003),
                  AccessDenied = unchecked((int)0x80070005), SharingViolation = unchecked((int)0x80070020),
                  LockViolation = unchecked((int)0x80070021), HandleDiskFull = unchecked((int)0x80070027),
                  DiskFull = unchecked((int)0x80070070), BadNetPath = unchecked((int)0x80070035);

        // A port another program holds, as each listener says it (#6378):
        // HttpListener on Windows says ERROR_SHARING_VIOLATION when a socket
        // holds the port and ERROR_ALREADY_EXISTS when another listener has
        // the same address; on Linux and macOS it says EADDRINUSE, 98 and 48;
        // a socket says WSAEADDRINUSE.
        static readonly int[] PortHeld = { 32, 183, 98, 48, 10048 };

        static Kind KindOf(Exception ex)
        {
            Type t = ex.GetType();
            if (t == typeof(Exception) || t.Namespace == "Thornswood") return Kind.Ours;
            // Before the Win32Exception below, which both of these are: a port
            // is not a file, and a listener that failed did not start one.
            var listen = ex as HttpListenerException;
            if (listen != null) return Array.IndexOf(PortHeld, listen.ErrorCode) >= 0 ? Kind.PortTaken : Kind.NoListen;
            var socket = ex as SocketException;
            if (socket != null && socket.SocketErrorCode == SocketError.AddressAlreadyInUse) return Kind.PortTaken;
            int h = ex.HResult;
            // A Win32Exception (Process.Start, Process.Kill) carries Windows'
            // own error number, not an HRESULT: the same numbers, unwrapped.
            var w32 = ex as Win32Exception;
            if (w32 != null) h = unchecked((int)0x80070000) | (w32.NativeErrorCode & 0xFFFF);
            if (h == SharingViolation || h == LockViolation) return Kind.InUse;
            if (ex is UnauthorizedAccessException || h == AccessDenied) return Kind.Denied;
            if (h == DiskFull || h == HandleDiskFull) return Kind.Full;
            if (ex is PathTooLongException) return Kind.TooLong;
            if (ex is FileNotFoundException || ex is DirectoryNotFoundException || ex is DriveNotFoundException ||
                h == FileNotFound || h == PathNotFound || h == BadNetPath) return Kind.Missing;
            if (ex is HttpRequestException || ex is SocketException || ex is WebSocketException || ex is WebException ||
                ex is TimeoutException || ex is OperationCanceledException) return Kind.Offline;
            if (ex is Win32Exception) return Kind.NotStarted;
            if (ex is InvalidDataException || ex is FormatException || ex is EndOfStreamException) return Kind.Unreadable;
#if !NETFRAMEWORK
            if (ex is JsonException) return Kind.Unreadable;
#endif
            return Kind.Other;
        }

        // Which file it was: what the caller says, else what the exception
        // carries. .NET puts the path of an I/O failure in single quotes in its
        // message; the path itself is the file's, never translated.
        static string Name(Exception ex, string what)
        {
            if (!string.IsNullOrEmpty(what)) return what;
            var fnf = ex as FileNotFoundException;
            if (fnf != null && !string.IsNullOrEmpty(fnf.FileName)) return fnf.FileName;
            string m = ex.Message ?? "";
            int open = m.IndexOf('\'');
            while (open >= 0)
            {
                int close = m.IndexOf('\'', open + 1);
                if (close < 0) break;
                string inside = m.Substring(open + 1, close - open - 1);
                if (inside.IndexOf('\\') >= 0 || inside.IndexOf('/') >= 0 || inside.IndexOf(':') >= 0) return inside;
                open = m.IndexOf('\'', close + 1);
            }
            return "a file the launcher needs";
        }
    }
}
