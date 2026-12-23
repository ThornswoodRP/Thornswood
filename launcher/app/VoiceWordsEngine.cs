using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Thornswood
{
    /// <summary>
    /// THE WORDS ENGINE ON THIS PC (#7844): whisper.cpp on the CPU, with
    /// OpenAI's English base Whisper model, behind the three calls of
    /// launcher\words\thornswood-words.c. VoiceWords.cs hands it a phrase of
    /// this person's own voice and sends the words it gives back to the voice
    /// service; nothing else uses it.
    ///
    /// NOT IN THE INSTALL, AND NOT DOWNLOADED UNTIL IT IS WANTED. The engine
    /// and its model are about 83 MB, and somebody who never speaks needs
    /// neither, so the launcher fetches them the first time the talk key is
    /// held while "Show my voice as words" is on (VoiceWords.cs), and keeps
    /// them under Profile\Words\&lt;the Release&gt;. Only what this launcher pins is
    /// taken: words.yml builds the engine from launcher\words, checks on
    /// Windows that it turns speech into words, lists every file by sha256 in
    /// words-build.json and puts them on the Release words-&lt;commit&gt;.
    /// That list is records\words-build.json, embedded in this exe as
    /// client-build.json is, so the launcher that is running is the statement
    /// of which engine belongs to it. Every file is held to its size and
    /// sha256 there, on download and every time the engine is opened; a file
    /// that is not the one pinned is never loaded.
    ///
    /// Through GitHub's API like every other Release file the launcher reads
    /// (GitHub.cs): four of the hour's sixty calls, once.
    ///
    /// CPU ONLY: the game has the GPU, and a phrase of a few seconds takes
    /// well under a second on four threads. ggml picks the build for this
    /// CPU's instruction set out of the ggml-cpu-*.dll beside it.
    /// </summary>
    static class VoiceWordsEngine
    {
        internal sealed class Pin
        {
            public string Name = "";
            public string Sha = "";
            public long Bytes;
        }

        internal sealed class Record
        {
            public string Tag = "";
            public Pin Engine, Model, Licences;
            public readonly List<Pin> Files = new List<Pin>();
        }

        /// <summary>The DLLs that are loaded by name, each after what it needs: ggml loads its CPU parts itself.</summary>
        static readonly string[] LoadOrder = { "ggml-base.dll", "ggml.dll", "whisper.dll", "thornswood-words.dll" };

        /// <summary>
        /// The embedded record, or null with why. A launcher built without one
        /// is a build fault and says so, rather than downloading something it
        /// cannot check.
        /// </summary>
        internal static Record Recorded(out string why)
        {
            why = "";
            string text = null;
            try
            {
                using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("words-build.json"))
                    if (s != null) using (var sr = new StreamReader(s)) text = sr.ReadToEnd();
            }
            catch (Exception ex) { why = "words-build.json could not be read: " + Failure.Why("VoiceWordsEngine, words-build.json", ex); return null; }
            if (string.IsNullOrEmpty(text)) { why = "this launcher was built without words-build.json"; return null; }
            return Parse(text, out why);
        }

        internal static Record Parse(string text, out string why)
        {
            why = "";
            try
            {
                using (JsonDocument doc = JsonDocument.Parse(text))
                {
                    JsonElement root = doc.RootElement;
                    var r = new Record();
                    string commit = root.GetProperty("commit").GetString() ?? "";
                    if (commit.Length < 12) { why = "words-build.json names no commit"; return null; }
                    r.Tag = "words-" + commit.Substring(0, 12).ToLowerInvariant();
                    JsonElement engine = root.GetProperty("engine");
                    r.Engine = PinOf(engine);
                    foreach (JsonElement f in engine.GetProperty("files").EnumerateArray()) r.Files.Add(PinOf(f));
                    r.Model = PinOf(root.GetProperty("model"));
                    r.Licences = PinOf(root.GetProperty("licences"), false);
                    foreach (string need in LoadOrder)
                        if (r.Files.Find(p => p.Name.Equals(need, StringComparison.OrdinalIgnoreCase)) == null)
                        { why = "words-build.json lists no " + need; return null; }
                    foreach (Pin p in Every(r))
                        if (!Safe(p.Name) || p.Sha.Length != 64) { why = "words-build.json names a file the launcher will not take (" + p.Name + ")"; return null; }
                    return r;
                }
            }
            catch (Exception ex) when (ex is JsonException || ex is KeyNotFoundException || ex is InvalidOperationException)
            {
                why = "words-build.json is not the shape words.yml writes: " + Failure.Why("VoiceWordsEngine, words-build.json", ex);
                return null;
            }
        }

        static Pin PinOf(JsonElement e, bool sized = true)
        {
            var p = new Pin { Name = e.GetProperty("name").GetString() ?? "", Sha = (e.GetProperty("sha256").GetString() ?? "").ToLowerInvariant() };
            if (sized) p.Bytes = e.GetProperty("bytes").GetInt64();
            return p;
        }

        static IEnumerable<Pin> Every(Record r)
        {
            yield return r.Engine;
            yield return r.Model;
            yield return r.Licences;
            foreach (Pin p in r.Files) yield return p;
        }

        // A plain file name: no folder, nothing that climbs out of one.
        static bool Safe(string name)
        {
            if (string.IsNullOrEmpty(name) || name.Length > 200 || name == "." || name == "..") return false;
            foreach (char c in name)
                if (!(char.IsAsciiLetterOrDigit(c) || c == '.' || c == '-' || c == '_')) return false;
            return true;
        }

        static string Sha(string file)
        {
            using (var fs = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read))
                return Convert.ToHexString(SHA256.HashData(fs)).ToLowerInvariant();
        }

        static bool Holds(string file, Pin p)
        {
            return File.Exists(file) && new FileInfo(file).Length == p.Bytes && Sha(file) == p.Sha;
        }

        /// <summary>Whether the folder holds every file of the record, each the one pinned.</summary>
        static bool Whole(Record r, string dir)
        {
            if (!Directory.Exists(dir)) return false;
            foreach (Pin p in r.Files) if (!Holds(Path.Combine(dir, p.Name), p)) return false;
            if (!Holds(Path.Combine(dir, r.Model.Name), r.Model)) return false;
            string lic = Path.Combine(dir, "licences");
            return Directory.Exists(lic) && Directory.GetFiles(lic, "*", SearchOption.AllDirectories).Length > 0;
        }

        /// <summary>
        /// Opens the engine, downloading it first when this PC does not hold
        /// the one pinned. Says what it does through say, and returns null
        /// having said why when it cannot.
        /// </summary>
        public static IWordsEngine Open(Action<string> say)
        {
            string why;
            Record r = Recorded(out why);
            if (r == null) { say("voice as words cannot start: " + why); return null; }
            if (string.IsNullOrEmpty(Paths.ProfileDir)) { say("voice as words cannot start: the launcher does not know its Profile folder yet"); return null; }
            string home = Path.Combine(Paths.ProfileDir, "Words");
            string dir = Path.Combine(home, r.Tag);
            try
            {
                if (!Whole(r, dir))
                {
                    long mb = (r.Engine.Bytes + r.Model.Bytes + 524288) / 1048576;
                    say("voice as words: downloading the words engine (about " + mb + " MB) from the Release " + r.Tag + " on GitHub");
                    Fetch(r, dir);
                    say("voice as words: the words engine is downloaded and every file is the one this launcher pins");
                }
                Tidy(home, r.Tag);
            }
            catch (Exception ex)
            {
                say("voice as words cannot start: the words engine could not be downloaded (" + Failure.Why("VoiceWordsEngine, download", ex, dir) + "). Turning \"Show my voice as words\" off and on in P tries again.");
                return null;
            }
            try
            {
                IWordsEngine e = Native.Open(dir, r);
                say("voice as words: the words engine is loaded (" + r.Tag + ")");
                return e;
            }
            catch (Exception ex)
            {
                say("voice as words cannot start: the words engine did not load (" + Failure.Why("VoiceWordsEngine, load", ex, dir) + ")");
                return null;
            }
        }

        /*
          Into a folder beside the one it will be, so a download cut off half
          way is never taken for the engine: only once every file is held to
          its pin does the folder take its name.
        */
        static void Fetch(Record r, string dir)
        {
            string refused = GitHub.Refusal();
            if (refused.Length > 0) throw new Exception(refused);
            GitHub.Release rel = GitHub.TagOf(Velo.Repo, r.Tag);
            string work = dir + ".part";
            if (Directory.Exists(work)) Directory.Delete(work, true);
            Directory.CreateDirectory(work);
            try
            {
                string zip = Take(rel, r.Engine, work);
                using (ZipArchive z = ZipFile.OpenRead(zip))
                {
                    foreach (Pin p in r.Files)
                    {
                        ZipArchiveEntry e = z.GetEntry(p.Name);
                        if (e == null) throw new Exception(r.Engine.Name + " has no " + p.Name + ", which words-build.json lists.");
                        string to = Path.Combine(work, p.Name);
                        e.ExtractToFile(to, true);
                        if (!Holds(to, p)) throw new Exception(p.Name + " in " + r.Engine.Name + " is not the file words-build.json pins.");
                    }
                }
                File.Delete(zip);
                Take(rel, r.Model, work);
                string lic = Take(rel, r.Licences, work);
                // The notices go with the files they cover (MIT asks for that).
                ZipFile.ExtractToDirectory(lic, Path.Combine(work, "licences"), true);
                File.Delete(lic);
                if (Directory.Exists(dir)) Directory.Delete(dir, true);
                Directory.Move(work, dir);
            }
            finally
            {
                try { if (Directory.Exists(work)) Directory.Delete(work, true); }
                catch (Exception ex) { Swallow.Note("VoiceWordsEngine.Fetch, take away " + work, ex); }
            }
        }

        // One file of the Release into the folder, held to its pin.
        static string Take(GitHub.Release rel, Pin p, string work)
        {
            GitHub.Asset a = rel.File(p.Name);
            if (a == null) throw new Exception("the Release " + rel.TagName + " on GitHub has no " + p.Name + ".");
            string to = Path.Combine(work, p.Name);
            GitHub.SaveTo(Velo.Repo, a, to, null);
            if (Sha(to) != p.Sha || (p.Bytes > 0 && new FileInfo(to).Length != p.Bytes))
                throw new Exception(p.Name + " arrived and is not the file words-build.json pins, so it was not kept.");
            return to;
        }

        // An engine this launcher no longer pins is 83 MB nobody will use again.
        static void Tidy(string home, string keep)
        {
            foreach (string d in Directory.GetDirectories(home)
                         .Where(d => !Path.GetFileName(d).Equals(keep, StringComparison.OrdinalIgnoreCase)))
            {
                try { Directory.Delete(d, true); }
                catch (Exception ex) { Swallow.Note("VoiceWordsEngine.Tidy, " + d, ex); }
            }
        }

        // ------------------------------------------------------------ the DLL

        /// <summary>
        /// The three calls of thornswood-words.dll, through function pointers
        /// the native build can call (no marshalling stubs made at run time).
        /// The DLLs stay loaded for the life of the launcher: ggml keeps the
        /// CPU part it picked registered, so they are not let go under it.
        /// </summary>
        sealed unsafe class Native : IWordsEngine
        {
            static readonly object gate = new object();
            static string loadedFrom;
            static delegate* unmanaged[Cdecl]<byte*, void*, nuint, void*> open;
            static delegate* unmanaged[Cdecl]<void*, float*, int, int, byte*, int, int> make;
            static delegate* unmanaged[Cdecl]<void*, void> close;

            readonly byte[] said = new byte[512];
            readonly int threads = Math.Clamp(Environment.ProcessorCount / 2, 1, 4);
            void* handle;

            public static IWordsEngine Open(string dir, Record r)
            {
                lock (gate)
                {
                    if (loadedFrom == null)
                    {
                        // Each by its full path, after what it needs, so the
                        // next finds it already loaded and nothing is looked
                        // for anywhere else on the PC.
                        IntPtr words = IntPtr.Zero;
                        foreach (string name in LoadOrder) words = NativeLibrary.Load(Path.Combine(dir, name));
                        open = (delegate* unmanaged[Cdecl]<byte*, void*, nuint, void*>)NativeLibrary.GetExport(words, "tw_words_open");
                        make = (delegate* unmanaged[Cdecl]<void*, float*, int, int, byte*, int, int>)NativeLibrary.GetExport(words, "tw_words_make");
                        close = (delegate* unmanaged[Cdecl]<void*, void>)NativeLibrary.GetExport(words, "tw_words_close");
                        loadedFrom = dir;
                    }
                    else if (!string.Equals(loadedFrom, dir, StringComparison.OrdinalIgnoreCase))
                        throw new Exception("another words engine (" + loadedFrom + ") is already loaded in this launcher; it takes this one at its next start");
                }
                // From bytes read and held to the pin here, not a path:
                // whisper opens a path in the ANSI code page on Windows.
                string modelFile = Path.Combine(dir, r.Model.Name);
                byte[] model = File.ReadAllBytes(modelFile);
                if (Convert.ToHexString(SHA256.HashData(model)).ToLowerInvariant() != r.Model.Sha)
                    throw new Exception(r.Model.Name + " changed on disk after it was checked");
                byte[] folder = Encoding.UTF8.GetBytes(dir + "\0");
                void* h;
                fixed (byte* f = folder)
                fixed (byte* m = model)
                    h = open(f, m, (nuint)model.Length);
                if (h == null) throw new Exception("whisper did not take the model " + r.Model.Name);
                return new Native { handle = h };
            }

            public string Make(float[] pcm, int count)
            {
                if (handle == null) throw new ObjectDisposedException("the words engine");
                if (count <= 0) return "";
                int n;
                fixed (float* p = pcm)
                fixed (byte* o = said)
                    n = make(handle, p, Math.Min(count, pcm.Length), threads, o, said.Length);
                if (n == -2) throw new Exception("the words engine refused the phrase as given");
                if (n < 0) throw new Exception("whisper failed on the phrase");
                string text = Encoding.UTF8.GetString(said, 0, n);
                Array.Clear(said);
                return text;
            }

            public void Dispose()
            {
                void* h = handle;
                handle = null;
                if (h != null) close(h);
            }
        }
    }
}
