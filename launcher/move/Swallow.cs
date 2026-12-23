using System;
using System.Globalization;
using System.IO;
using System.Text;

namespace Thornswood
{
    /// <summary>
    /// Where launcher\app\Failure.cs, which the move program compiles as it
    /// is (#8399), writes the whole exception it turned into plain words.
    /// The launcher's own Swallow writes through LauncherLog, which needs the
    /// rest of the launcher; this one appends the same kind of line to the
    /// install's Profile\launcher.log (Paths.LogFileFor), the log the new
    /// launcher keeps writing once it carries on in this folder, so the log
    /// a person sends holds what stopped the move.
    ///
    /// Like the launcher's writer, it never makes the log's folder (#4630).
    /// Written says whether the last exception reached the log, so the
    /// message box names the log only when it is there to read.
    /// </summary>
    static class Swallow
    {
        public static string LogFile;
        public static bool Written;

        public static void Note(string where, Exception e)
        {
            Written = false;
            if (string.IsNullOrEmpty(LogFile) || !Directory.Exists(Path.GetDirectoryName(LogFile))) return;
            string line = DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture) +
                "  Swallowed in " + where + ": " + (e == null ? "no exception given" : e.ToString()) + Environment.NewLine;
            try
            {
                File.AppendAllText(LogFile, line, new UTF8Encoding(false));
                Written = true;
            }
            // A log another program holds, or one Windows refuses: the
            // message box still says what stopped and what to do, and says
            // nothing about a log that does not hold it.
            catch (IOException) { Written = false; }
            catch (UnauthorizedAccessException) { Written = false; }
        }
    }
}
