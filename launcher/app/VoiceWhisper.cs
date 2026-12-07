using System;
using System.IO;
using System.Net.Http;
using System.Security.Cryptography;
using System.Threading;

namespace Thornswood
{
    /// <summary>
    /// The launcher's ear for VoiceWords (#7844): whisper.cpp
    /// (VoiceWhisperNative.cs) with OpenAI's base English model, as
    /// whisper.cpp's own authors convert and quantise it
    /// (ggml-base.en-q5_1.bin, 59.7 MB).
    ///
    /// The model is not in the launcher: most people never share their voice
    /// as words, and 60 MB in every update would be theirs to download for
    /// nothing. It is fetched the first time somebody turns sharing on,
    /// from whisper.cpp's model page on Hugging Face at one fixed commit,
    /// into Profile\Voice, and kept only when its sha256 is the one below,
    /// so a changed or damaged file is never loaded. The fetch is a plain
    /// download of a public file: nothing about the person or what they say
    /// goes with it.
    ///
    /// Base rather than tiny, because tiny gets too many words wrong to be
    /// worth showing over somebody's head; base rather than small, because
    /// small takes several seconds a phrase on a PC that is also running
    /// Skyrim, and the words for a phrase only go out within two seconds of
    /// the talk key coming up. Half the PC's threads, at most four, for the
    /// same reason: the game keeps the rest.
    /// </summary>
    sealed class WhisperEar : IHearWords
    {
        public const string ModelName = "ggml-base.en-q5_1.bin";
        public const long ModelSize = 59721011;
        public const string ModelSha256 = "4baf70dd0d7c4247ba2b81fafd9c01005ac77c2f9ef064e00dcf195d0e2fdd2f";
        public const string ModelUrl = "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/" + ModelName;

        readonly string folder;
        IntPtr ctx;
        readonly int threads = Math.Clamp(Environment.ProcessorCount / 2, 1, 4);

        public WhisperEar(string folder) { this.folder = folder; }

        /// <summary>The ear the launcher's voice uses, with its model in Profile\Voice.</summary>
        public static IHearWords Make() { return new WhisperEar(Path.Combine(Paths.ProfileDir, "Voice")); }

        public void Ready(Action<string> say, CancellationToken stop)
        {
            string file = Path.Combine(folder, ModelName);
            if (!Held(file))
            {
                say("fetching the speech model your voice is made into words with (" + (ModelSize / 1000000) +
                    " MB, once); it runs on this PC, and nothing you say goes with it");
                Fetch(file, stop);
            }
            ctx = WhisperNative.Load(file);
        }

        /// <summary>True when file is there and is the model, byte for byte.</summary>
        static bool Held(string file)
        {
            if (!File.Exists(file) || new FileInfo(file).Length != ModelSize) return false;
            using (FileStream s = File.OpenRead(file))
                return Convert.ToHexStringLower(SHA256.HashData(s)) == ModelSha256;
        }

        static void Fetch(string file, CancellationToken stop)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(file));
            string next = WholeFile.Next(file);
            using (var req = new HttpRequestMessage(HttpMethod.Get, ModelUrl))
            {
                req.Headers.TryAddWithoutValidation("User-Agent", "ThornswoodLauncher/" + Updater.Version);
                using (HttpResponseMessage res = Http.Send(req, 30000))
                {
                    if (!res.IsSuccessStatusCode)
                        throw new IOException("the model's page answered " + (int)res.StatusCode + " " + res.ReasonPhrase);
                    using (var to = new FileStream(next, FileMode.Create, FileAccess.Write, FileShare.None))
                        Http.CopyBody(res, to, 60000, delegate { stop.ThrowIfCancellationRequested(); });
                }
            }
            if (!Held(next))
            {
                File.Delete(next);
                throw new IOException("the speech model that arrived is not the one this launcher was built for, so it was not kept");
            }
            File.Move(next, file, true);
        }

        public string Hear(float[] samples, int count)
        {
            return WhisperNative.Hear(ctx, samples, count, threads);
        }

        public void Dispose()
        {
            if (ctx == IntPtr.Zero) return;
            WhisperNative.whisper_free(ctx);
            ctx = IntPtr.Zero;
        }
    }
}
