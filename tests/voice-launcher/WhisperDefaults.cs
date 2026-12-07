using System;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace Thornswood
{
    /*
      --whisper-defaults: whisper.cpp's own default parameters, read through
      the launcher's WhisperNative (VoiceWhisperNative.cs) out of the
      libraries of the Whisper.net.Runtime package the launcher ships, as
      one JSON line, then exit (#7844). whisper_full takes its parameters by
      value, so every field the launcher names must be where the library
      keeps it: tests\test-7844-voice-words-native.js compares each named
      field with whisper.h's default for it. Off Windows the libraries are
      the package's linux-x64 ones, built from the same whisper.cpp; they
      name each other by soname, so they are loaded here by path in the
      order they need each other first.
    */
    static class WhisperDefaults
    {
        public static int Run()
        {
            string root = null;
            foreach (AssemblyMetadataAttribute a in typeof(WhisperDefaults).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>())
                if (a.Key == "WhisperRuntime") root = a.Value;
            if (string.IsNullOrEmpty(root)) { Console.Error.WriteLine("the driver was built with no WhisperRuntime folder"); return 2; }
            bool win = RuntimeInformation.IsOSPlatform(OSPlatform.Windows);
            string dir = Path.Combine(root, win ? "win-x64" : "linux-x64");
            string[] order = win
                ? new[] { "ggml-base-whisper.dll", "ggml-cpu-whisper.dll", "ggml-whisper.dll", "whisper.dll" }
                : new[] { "libggml-base-whisper.so", "libggml-cpu-whisper.so", "libggml-whisper.so", "libwhisper.so" };
            IntPtr whisper = IntPtr.Zero;
            foreach (string f in order) whisper = NativeLibrary.Load(Path.Combine(dir, f));
            NativeLibrary.SetDllImportResolver(typeof(WhisperNative).Assembly,
                (name, asm, how) => name == "whisper" ? whisper : IntPtr.Zero);

            WhisperNative.FullParams p = WhisperNative.Defaults();
            WhisperNative.ContextParams c = WhisperNative.ContextDefaults();
            string loadMissing;
            try { WhisperNative.Load(Path.Combine(Path.GetTempPath(), "no-such-whisper-model-" + Guid.NewGuid().ToString("N") + ".bin")); loadMissing = ""; }
            catch (InvalidOperationException ex) { loadMissing = ex.Message; }

            Driver.Emit(w =>
            {
                w.WriteString("ev", "whisper-defaults");
                w.WriteString("dir", dir);
                w.WriteNumber("size", Marshal.SizeOf<WhisperNative.FullParams>());
                w.WriteNumber("contextSize", Marshal.SizeOf<WhisperNative.ContextParams>());
                w.WriteNumber("strategy", p.Strategy);
                w.WriteNumber("threads", p.Threads);
                w.WriteNumber("maxTextContext", p.MaxTextContext);
                w.WriteNumber("noContext", p.NoContext);
                w.WriteNumber("noTimestamps", p.NoTimestamps);
                w.WriteNumber("singleSegment", p.SingleSegment);
                w.WriteNumber("printSpecial", p.PrintSpecial);
                w.WriteNumber("printProgress", p.PrintProgress);
                w.WriteNumber("printRealtime", p.PrintRealtime);
                w.WriteNumber("printTimestamps", p.PrintTimestamps);
                w.WriteString("language", p.Language == IntPtr.Zero ? null : Marshal.PtrToStringUTF8(p.Language));
                w.WriteNumber("detectLanguage", p.DetectLanguage);
                w.WriteNumber("suppressBlank", p.SuppressBlank);
                w.WriteNumber("suppressNonSpeech", p.SuppressNonSpeech);
                w.WriteNumber("temperature", p.Temperature);
                w.WriteNumber("maxInitialTs", p.MaxInitialTs);
                w.WriteNumber("lengthPenalty", p.LengthPenalty);
                w.WriteNumber("temperatureInc", p.TemperatureInc);
                w.WriteNumber("entropyThreshold", p.EntropyThreshold);
                w.WriteNumber("logProbThreshold", p.LogProbThreshold);
                w.WriteNumber("noSpeechThreshold", p.NoSpeechThreshold);
                w.WriteNumber("useVad", p.UseVad);
                w.WriteNumber("vadThreshold", p.VadThreshold);
                w.WriteNumber("vadMinSpeechMs", p.VadMinSpeechMs);
                w.WriteNumber("vadSpeechPadMs", p.VadSpeechPadMs);
                w.WriteNumber("useGpu", c.UseGpu);
                w.WriteNumber("flashAttention", c.FlashAttention);
                w.WriteNumber("gpuDevice", c.GpuDevice);
                w.WriteNumber("dtwTokenTimestamps", c.DtwTokenTimestamps);
                w.WriteNumber("dtwMemSize", (ulong)c.DtwMemSize);
                w.WriteString("loadMissing", loadMissing);
            });
            return 0;
        }
    }
}
