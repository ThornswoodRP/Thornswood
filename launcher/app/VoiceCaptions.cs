using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;

namespace Thornswood
{
    /// <summary>
    /// Speech recognition on Windows' installed desktop recognizer. It reads
    /// only the already-open voice stream and is never given the microphone,
    /// a network address, a player identifier or a path to an audio file.
    /// </summary>
    sealed class VoiceCaptions : IDisposable
    {
        readonly Action<string, long> result;
        readonly Func<long> now;
        readonly Action<string> unavailable;
        readonly Func<Process> open;
        readonly Channel<(byte[] audio, long until)> batches = Channel.CreateBounded<(byte[] audio, long until)>(new BoundedChannelOptions(1)
        {
            FullMode = BoundedChannelFullMode.Wait,
            SingleReader = false,
            SingleWriter = true
        });
        readonly CancellationTokenSource stop = new CancellationTokenSource();
        readonly object input = new object();
        readonly byte[] buffer = new byte[16000 * 2 * 2]; // 2 seconds at 16kHz PCM16
        readonly Task worker;
        int filled, generation;
        bool collecting, dead, disposed;
        static readonly TimeSpan ResultLimit = TimeSpan.FromSeconds(2);

        // Windows PowerShell's full framework hosts its local SAPI recognizer
        // without loading a reflection-dependent speech assembly inside the
        // NativeAOT launcher. Only a bounded anonymous pipe carries PCM.
        const string Recognizer = @"
$ErrorActionPreference='Stop'
try {
  Add-Type -AssemblyName System.Speech
  $engines=[System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()
  $culture=[Globalization.CultureInfo]::CurrentUICulture.Name
  $engine=$engines | Where-Object {$_.Culture.Name -eq $culture} | Select-Object -First 1
  if(!$engine){$engine=$engines | Select-Object -First 1}
  if(!$engine){[Console]::WriteLine('unavailable');exit 1}
  $sr=New-Object System.Speech.Recognition.SpeechRecognitionEngine($engine)
  $sr.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
  $format=New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
  $stdin=[Console]::In
  [Console]::WriteLine('ready')
  while(($line=$stdin.ReadLine()) -ne $null){
    try {
      $audio=[Convert]::FromBase64String($line)
      $stream=New-Object IO.MemoryStream(,$audio)
      try {
        $sr.SetInputToAudioStream($stream,$format)
        $found=$sr.Recognize([TimeSpan]::FromSeconds(2))
        if($found -and $found.Confidence -ge 0.4){[Console]::WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($found.Text)))}
        else{[Console]::WriteLine('-')}
      } finally { $sr.SetInputToNull();$stream.Dispose();[Array]::Clear($audio,0,$audio.Length) }
    } catch {[Console]::WriteLine('-')}
  }
  $sr.Dispose()
} catch {[Console]::WriteLine('unavailable');exit 1}
";
        static Process Open()
        {
            if (!OperatingSystem.IsWindows()) return null;
            string exe = Path.Combine(Environment.SystemDirectory, "WindowsPowerShell", "v1.0", "powershell.exe");
            var psi = new ProcessStartInfo(exe)
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardInput = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true
            };
            psi.ArgumentList.Add("-NoLogo");
            psi.ArgumentList.Add("-NoProfile");
            psi.ArgumentList.Add("-NonInteractive");
            psi.ArgumentList.Add("-EncodedCommand");
            psi.ArgumentList.Add(Convert.ToBase64String(Encoding.Unicode.GetBytes(Recognizer)));
            return Process.Start(psi);
        }

        public VoiceCaptions(Action<string, long> result, Action<string> unavailable, Func<long> now, Func<Process> open = null)
        {
            this.result = result;
            this.now = now;
            this.unavailable = unavailable;
            this.open = open ?? Open;
            worker = Task.Run(Recognize);
        }

        public void Talking(bool on)
        {
            lock (input)
            {
                if (dead || collecting == on) return;
                collecting = on;
                if (!on) Flush();
            }
        }

        /// <summary>48kHz mono frames from the normal microphone callback.</summary>
        public void Frame(float[] pcm)
        {
            lock (input)
            {
                if (!collecting || dead) return;
                for (int i = 0; i + 2 < pcm.Length; i += 3)
                {
                    // Small three-sample averaging filter before decimation.
                    double sample = Math.Clamp((pcm[i] + pcm[i+1] + pcm[i+2]) / 3.0, -1.0, 1.0);
                    short value = double.IsFinite(sample) ? (short)(sample * 32767) : (short)0;
                    buffer[filled++] = (byte)value;
                    buffer[filled++] = (byte)(value >> 8);
                    if (filled == buffer.Length) Flush();
                }
            }
        }

        // Caller owns the input lock. A short press still supplies enough
        // audio to recognize; a stuck worker cannot queue more than one chunk.
        void Flush()
        {
            if (filled >= 6400) // 200 ms of speech
            {
                byte[] copy = new byte[filled + 4];
                BitConverter.TryWriteBytes(copy, generation);
                Buffer.BlockCopy(buffer, 0, copy, 4, filled);
                // A second press must not renew the previous phrase's send
                // window while the recognizer is starting or busy (#7844).
                if (!batches.Writer.TryWrite((copy, now() + 2000))) Array.Clear(copy);
            }
            Array.Clear(buffer, 0, filled);
            filled = 0;
        }

        public void Reset()
        {
            lock (input)
            {
                collecting = false;
                generation++;
                Array.Clear(buffer, 0, filled);
                filled = 0;
                while (batches.Reader.TryRead(out var discarded)) { Array.Clear(discarded.audio); }
            }
        }

        async Task Recognize()
        {
            Process process = null;
            try
            {
                process = open();
                if (process == null) { unavailable("Local speech recognition is unavailable."); return; }
                _ = process.StandardError.ReadToEndAsync();
                string ready = await process.StandardOutput.ReadLineAsync(stop.Token).AsTask()
                    .WaitAsync(TimeSpan.FromSeconds(8), stop.Token);
                if (ready != "ready") { unavailable("Install a Windows desktop speech recognition language for captions."); return; }
                await foreach (var (batch, until) in batches.Reader.ReadAllAsync(stop.Token))
                {
                    int stamp = BitConverter.ToInt32(batch, 0);
                    try
                    {
                        // A disabled or changed profile cannot get an old result.
                        lock (input) { if (dead || stamp != generation || now() > until) continue; }
                        await process.StandardInput.WriteLineAsync(Convert.ToBase64String(batch, 4, batch.Length - 4).AsMemory(), stop.Token);
                        string line = await process.StandardOutput.ReadLineAsync(stop.Token).AsTask().WaitAsync(ResultLimit, stop.Token);
                        if (line == null) break;
                        if (line == "-" || line == "unavailable" || line.Length > 4096) continue;
                        string text = Encoding.UTF8.GetString(Convert.FromBase64String(line)).Trim();
                        if (text.Length == 0) continue;
                        lock (input)
                        {
                            if (!dead && generation == stamp && now() <= until) result(text.Length > 300 ? text.Substring(0, 300) : text, until);
                        }
                    }
                    finally { Array.Clear(batch); }
                }
            }
            catch (OperationCanceledException ex) { Swallow.Say("VoiceCaptions.Recognize", ex.GetType().Name); }
            catch (Exception ex) when (ex is IOException || ex is InvalidOperationException || ex is TimeoutException || ex is FormatException || ex is System.ComponentModel.Win32Exception)
            {
                Swallow.Say("VoiceCaptions.Recognize", "Worker failed: " + ex.GetType().Name);
                unavailable("Local speech recognition is unavailable.");
            }
            finally
            {
                if (process != null)
                {
                    try { if (!process.HasExited) process.Kill(); }
                    catch (InvalidOperationException ex) { Swallow.Say("VoiceCaptions.Stop", ex.GetType().Name); }
                    catch (System.ComponentModel.Win32Exception ex) { Swallow.Say("VoiceCaptions.Stop", ex.GetType().Name); }
                    process.Dispose();
                }
                lock (input)
                {
                    dead = true;
                    Reset();
                }
            }
        }

        public void Dispose()
        {
            lock (input)
            {
                if (disposed) return;
                disposed = true;
                dead = true;
                Reset();
                batches.Writer.TryComplete();
            }
            stop.Cancel();
            _ = worker.ContinueWith(_ => stop.Dispose(), TaskScheduler.Default);
        }
    }
}

