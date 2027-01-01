# #10438. Compile the real launcher with a different entry point. This only
# writes the audio preference in a disposable game tree. No audio device or
# launcher window is opened.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests/Launcher-Csc.ps1')

$driver = @"
using System;
using System.IO;
using System.Text;

namespace Thornswood
{
    static class AudioOutputTest
    {
        public static void Main(string[] args)
        {
            string game = args[0];
            string plugins = Path.Combine(game, "Data", "SKSE", "Plugins");
            Directory.CreateDirectory(plugins);
            string file = Path.Combine(plugins, "ThornswoodAudioOutput.txt");

            int passed = 0;
            void Check(string expected, string step)
            {
                if (!File.ReadAllBytes(file).AsSpan().SequenceEqual(Encoding.UTF8.GetBytes(expected)))
                    throw new InvalidDataException(step + ": wrong audio preference bytes");
                if (Directory.GetFileSystemEntries(plugins).Length != 1)
                    throw new InvalidDataException(step + ": staging file left behind");
                Console.WriteLine("PASS  " + step);
                passed++;
            }

            const string device = "{0.0.0.00000000}.{019521aa-a145-45db-bc07-e98399aef505}";
            AudioOutput.PrepareGame(game, device);
            Check(device, "Play writes the exact endpoint ID without a newline");
            AudioOutput.PrepareGame(game, null);
            Check("", "Windows default replaces the old choice with an empty file");

            if (!OperatingSystem.IsWindows())
            {
                Console.WriteLine("SKIP  Only Windows enforces delete sharing on rename");
                Console.WriteLine(passed + " passed, 0 failed, 1 skipped");
                return;
            }
            AudioOutput.PrepareGame(game, device);
            // A reader permits another read, but refuses replacement. Hold it
            // through the whole call so the failure never depends on timing.
            using (var held = File.Open(file, FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                bool refused = false;
                try { AudioOutput.PrepareGame(game, "another output"); }
                catch (IOException) { refused = true; }
                catch (UnauthorizedAccessException) { refused = true; }
                if (!refused) throw new InvalidOperationException("The locked write was not reported");
                Check(device, "A refused replacement preserves the old choice and removes the staged file");
            }
            Console.WriteLine(passed + " passed, 0 failed");
        }
    }
}
"@
$dll = Build-LauncherCode -Launcher -Exe -Main 'Thornswood.AudioOutputTest' -Source $driver
$scratchRoot = Join-Path ([IO.Path]::GetTempPath()) ('tw-audio-10438-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($scratchRoot)
try {
    Invoke-LauncherExe $dll $scratchRoot
    if ($LASTEXITCODE -ne 0) { throw 'The audio file check failed.' }
} finally {
    Remove-Item -LiteralPath $scratchRoot -Recurse -Force
}
