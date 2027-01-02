using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;

namespace Thornswood
{
    /// <summary>One line of an ini file: its text, and the end it had (CRLF, LF, CR, or none on the last line).</summary>
    internal sealed class IniLine
    {
        public string Text = "";
        public string End = "";
    }

    /// <summary>
    /// An ini file of somebody else's, written back as it was read except for
    /// the lines the launcher changes.
    ///
    /// The ini files the launcher writes into belong to the person and their
    /// mods: Display Tweaks' and Skyrim's (Display.cs, #5692), and the game's
    /// Thornswood.ini, whose keys Settings in the game writes (Mics.cs,
    /// #5693). The launcher owns only the lines it sets. File.ReadAllLines and
    /// WriteAllLines rewrote every other line too: each line end became this
    /// machine's, a last line with none gained one, a byte order mark was
    /// dropped, and bytes that were not UTF-8 came back as U+FFFD. Here each
    /// line keeps its own end, the mark is written back when it was there, and
    /// the text is read byte for byte (Latin-1 maps every byte to one character
    /// and back), so a line the launcher does not change comes back exactly as
    /// it was. What the launcher writes into a line is ASCII.
    /// </summary>
    internal sealed class IniFile
    {
        static readonly byte[] Mark = { 0xEF, 0xBB, 0xBF };
        public readonly List<IniLine> Lines = new List<IniLine>();
        bool marked;

        public static IniFile Read(string path)
        {
            byte[] bytes = File.ReadAllBytes(path);
            var f = new IniFile();
            f.marked = bytes.Length >= 3 && bytes[0] == Mark[0] && bytes[1] == Mark[1] && bytes[2] == Mark[2];
            int at = f.marked ? 3 : 0;
            string text = Encoding.Latin1.GetString(bytes, at, bytes.Length - at);
            int start = 0;
            for (int i = 0; i < text.Length; i++)
            {
                if (text[i] != '\n' && text[i] != '\r') continue;
                int endLen = text[i] == '\r' && i + 1 < text.Length && text[i + 1] == '\n' ? 2 : 1;
                f.Lines.Add(new IniLine { Text = text.Substring(start, i - start), End = text.Substring(i, endLen) });
                i += endLen - 1;
                start = i + 1;
            }
            if (start < text.Length) f.Lines.Add(new IniLine { Text = text.Substring(start) });
            return f;
        }

        /// <summary>
        /// A new line at <paramref name="index"/>, ended the way the line
        /// before it is. At the end of a file whose last line has no end,
        /// that line takes the file's own line end first, so the two do not
        /// run together.
        /// </summary>
        public void Insert(int index, string text)
        {
            string end = "\r\n";
            foreach (IniLine l in Lines) if (l.End.Length > 0) { end = l.End; break; }
            string before = index > 0 ? Lines[index - 1].End : end;
            if (before.Length == 0) Lines[index - 1].End = end;
            // The new line ends as the one before it did: with nothing when
            // that one was the file's unended last line.
            Lines.Insert(index, new IniLine { Text = text, End = before });
        }

        /// <summary>The key of a line that is key = value, trimmed, or null for a comment, a section or anything else.</summary>
        public static string KeyOf(IniLine line)
        {
            string t = line.Text.TrimStart();
            if (t.StartsWith(";") || t.StartsWith("#") || t.StartsWith("[")) return null;
            int eq = t.IndexOf('=');
            return eq <= 0 ? null : t.Substring(0, eq).Trim();
        }

        static bool Same(string a, string b) { return string.Equals(a, b, StringComparison.OrdinalIgnoreCase); }

        public static string SectionOf(IniLine line)
        {
            string t = line.Text.Trim();
            return t.StartsWith("[") && t.EndsWith("]") ? t.Substring(1, t.Length - 2).Trim() : null;
        }

        /// <summary>One line into its own section: over the live one, else over the commented one, else new under the section's name.</summary>
        public bool Put(string sectionName, string key, string value)
        {
            var dead = new Regex("^\\s*[#;]\\s*" + Regex.Escape(key) + "\\s*=", RegexOptions.IgnoreCase);
            string text = key + "=" + value, section = "";
            int head = -1, commented = -1;
            bool live = false, edited = false;
            for (int i = 0; i < Lines.Count; i++)
            {
                IniLine l = Lines[i];
                string name = SectionOf(l);
                if (name != null)
                {
                    section = name;
                    if (head < 0 && Same(name, sectionName)) head = i;
                    continue;
                }
                if (!Same(section, sectionName)) continue;
                if (commented < 0 && dead.IsMatch(l.Text)) commented = i;
                if (!Same(KeyOf(l), key)) continue;
                // Every live one: the game would take the last.
                live = true;
                if (l.Text.Substring(l.Text.IndexOf('=') + 1).Trim() == value) continue;
                l.Text = text;
                edited = true;
            }
            if (live) return edited;
            if (commented >= 0) { Lines[commented].Text = text; return true; }
            if (head < 0)
            {
                head = Lines.Count;
                Insert(head, "[" + sectionName + "]");
            }
            Insert(head + 1, text);
            return true;
        }

        public void Write(string path)
        {
            var sb = new StringBuilder();
            foreach (IniLine l in Lines) sb.Append(l.Text).Append(l.End);
            byte[] body = Encoding.Latin1.GetBytes(sb.ToString());
            // Whole, through WholeFile (#10960): written in place, a launcher
            // stopped between emptying the file and filling it left the
            // person's ini empty, Thornswood.ini's key binds with it, and an
            // empty ini is not a missing one, so nothing put it back.
            byte[] mark = marked ? Mark : new byte[0];
            var all = new byte[mark.Length + body.Length];
            System.Buffer.BlockCopy(mark, 0, all, 0, mark.Length);
            System.Buffer.BlockCopy(body, 0, all, mark.Length, body.Length);
            WholeFile.Write(path, all);
        }
    }
}
