using System;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Text;

namespace Thornswood
{
    /// <summary>
    /// whisper.cpp, called as the C library it is (#7844). The native
    /// libraries are the four from the Whisper.net.Runtime package
    /// (whisper.dll, ggml-whisper.dll, ggml-base-whisper.dll and
    /// ggml-cpu-whisper.dll), which Thornswood.csproj puts beside
    /// Thornswood.exe; Windows finds them there, beside the program that
    /// loads them. The calls are LibraryImport, made when the launcher is
    /// built, so the native exe needs nothing at run time to make them.
    ///
    /// whisper_full takes its parameters by value, a struct of 304 bytes,
    /// so FullParams is laid out byte for byte as whisper.h has it in the
    /// whisper.cpp those libraries were built from. Only the fields this
    /// sets or reads are named; the rest are carried as whisper's own
    /// defaults, because each call starts from whisper_full_default_params.
    /// tests\test-7844-voice-words-native.js reads those defaults back out of
    /// the library at every named offset, so a library whose struct moved
    /// fails the build before it can reach anyone.
    /// </summary>
    static unsafe partial class WhisperNative
    {
        const string Lib = "whisper";

        /// <summary>whisper_full_params: 304 bytes, aligned to 8.</summary>
        [StructLayout(LayoutKind.Explicit, Size = 304)]
        public struct FullParams
        {
            [FieldOffset(0)] public int Strategy;          // 0 greedy
            [FieldOffset(4)] public int Threads;
            [FieldOffset(8)] public int MaxTextContext;
            [FieldOffset(21)] public byte NoContext;
            [FieldOffset(22)] public byte NoTimestamps;
            [FieldOffset(23)] public byte SingleSegment;
            [FieldOffset(24)] public byte PrintSpecial;
            [FieldOffset(25)] public byte PrintProgress;
            [FieldOffset(26)] public byte PrintRealtime;
            [FieldOffset(27)] public byte PrintTimestamps;
            [FieldOffset(104)] public IntPtr Language;
            [FieldOffset(112)] public byte DetectLanguage;
            [FieldOffset(113)] public byte SuppressBlank;
            [FieldOffset(114)] public byte SuppressNonSpeech;
            [FieldOffset(116)] public float Temperature;
            [FieldOffset(120)] public float MaxInitialTs;
            [FieldOffset(124)] public float LengthPenalty;
            [FieldOffset(128)] public float TemperatureInc;
            [FieldOffset(132)] public float EntropyThreshold;
            [FieldOffset(136)] public float LogProbThreshold;
            [FieldOffset(140)] public float NoSpeechThreshold;
            [FieldOffset(268)] public byte UseVad;
            [FieldOffset(280)] public float VadThreshold;
            [FieldOffset(284)] public int VadMinSpeechMs;
            [FieldOffset(296)] public int VadSpeechPadMs;
        }

        /// <summary>whisper_context_params: 48 bytes.</summary>
        [StructLayout(LayoutKind.Explicit, Size = 48)]
        public struct ContextParams
        {
            [FieldOffset(0)] public byte UseGpu;
            [FieldOffset(1)] public byte FlashAttention;
            [FieldOffset(4)] public int GpuDevice;
            [FieldOffset(8)] public byte DtwTokenTimestamps;
            [FieldOffset(40)] public UIntPtr DtwMemSize;
        }

        [LibraryImport(Lib)] public static partial FullParams* whisper_full_default_params_by_ref(int strategy);
        [LibraryImport(Lib)] public static partial void whisper_free_params(FullParams* p);
        [LibraryImport(Lib)] public static partial ContextParams* whisper_context_default_params_by_ref();
        [LibraryImport(Lib)] public static partial void whisper_free_context_params(ContextParams* p);
        [LibraryImport(Lib)] public static partial IntPtr whisper_init_from_file_with_params(byte* path, ContextParams p);
        [LibraryImport(Lib)] public static partial void whisper_free(IntPtr ctx);
        [LibraryImport(Lib)] public static partial int whisper_full(IntPtr ctx, FullParams p, float* samples, int count);
        [LibraryImport(Lib)] public static partial int whisper_full_n_segments(IntPtr ctx);
        [LibraryImport(Lib)] public static partial byte* whisper_full_get_segment_text(IntPtr ctx, int segment);
        [LibraryImport(Lib)] public static partial void whisper_log_set(delegate* unmanaged[Cdecl]<int, byte*, void*, void> callback, void* user);

        /// <summary>
        /// whisper and ggml write what they are doing to the process's error
        /// stream unless told otherwise. Nothing they write is the words (the
        /// one that would be, print_realtime, is off), but nothing about a
        /// phrase is written anywhere, so they are told to write nothing.
        /// </summary>
        [UnmanagedCallersOnly(CallConvs = new[] { typeof(CallConvCdecl) })]
        static void Quiet(int level, byte* text, void* user) { }

        static bool quieted;

        /// <summary>The defaults whisper_full starts from, as this library has them.</summary>
        public static FullParams Defaults()
        {
            FullParams* p = whisper_full_default_params_by_ref(0);
            if (p == null) throw new InvalidOperationException("whisper gave no default parameters");
            try { return *p; }
            finally { whisper_free_params(p); }
        }

        /// <summary>The context defaults, as this library has them.</summary>
        public static ContextParams ContextDefaults()
        {
            ContextParams* p = whisper_context_default_params_by_ref();
            if (p == null) throw new InvalidOperationException("whisper gave no context parameters");
            try { return *p; }
            finally { whisper_free_context_params(p); }
        }

        /// <summary>A model loaded from file, on the CPU. Throws when whisper will not load it.</summary>
        public static IntPtr Load(string file)
        {
            if (!quieted)
            {
                whisper_log_set(&Quiet, null);
                quieted = true;
            }
            ContextParams cp = ContextDefaults();
            cp.UseGpu = 0;
            byte[] path = Encoding.UTF8.GetBytes(file + "\0");
            IntPtr ctx;
            fixed (byte* p = path) ctx = whisper_init_from_file_with_params(p, cp);
            if (ctx == IntPtr.Zero) throw new InvalidOperationException("whisper would not load the speech model " + file);
            return ctx;
        }

        // "en", for the parameters' language: whisper keeps the pointer for
        // the length of the call, so it lives as long as the program.
        static readonly IntPtr English = Marshal.StringToCoTaskMemUTF8("en");

        /// <summary>
        /// The words in count samples at 16 kHz, from a model Load gave, on
        /// threads of the CPU's. One phrase, one segment, English, greedy,
        /// no timestamps, whisper's other defaults.
        /// </summary>
        public static string Hear(IntPtr ctx, float[] samples, int count, int threads)
        {
            FullParams fp = Defaults();
            fp.Threads = threads;
            fp.NoContext = 1;
            fp.NoTimestamps = 1;
            fp.SingleSegment = 1;
            fp.PrintSpecial = 0;
            fp.PrintProgress = 0;
            fp.PrintRealtime = 0;
            fp.PrintTimestamps = 0;
            fp.Language = English;
            fp.DetectLanguage = 0;
            fp.SuppressBlank = 1;
            fp.SuppressNonSpeech = 1;
            int rc;
            fixed (float* s = samples) rc = whisper_full(ctx, fp, s, count);
            if (rc != 0) throw new InvalidOperationException("whisper could not hear the phrase (it returned " + rc + ")");
            var b = new StringBuilder();
            int n = whisper_full_n_segments(ctx);
            for (int i = 0; i < n; i++)
            {
                byte* t = whisper_full_get_segment_text(ctx, i);
                if (t != null) b.Append(Marshal.PtrToStringUTF8((IntPtr)t));
            }
            return b.ToString();
        }
    }
}
