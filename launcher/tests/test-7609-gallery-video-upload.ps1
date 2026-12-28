$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $repo 'tests/Launcher-Csc.ps1')
$app = Join-Path $repo 'launcher/app'

# Build the real launcher. Give the picker and drop handlers the same test
# files through their normal storage-item path without sending any uploads.
$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;

namespace Thornswood
{
    static class GalleryVideoUploadFixture
    {
        const long MiB = 1024L * 1024L;
        static int failed, passed;

        static void Yes(string message, bool condition)
        {
            Console.WriteLine((condition ? "PASS  " : "FAIL  ") + message);
            if (condition) passed++; else failed++;
        }

        static string FileAt(string folder, string name)
        {
            string path = Path.Combine(folder, name);
            File.WriteAllBytes(path, new byte[] { 1 });
            return path;
        }

        public static int Main(string[] args)
        {
            string mp4 = FileAt(args[0], "ridge.MP4");
            string webm = FileAt(args[0], "hall.WebM");
            string picture = FileAt(args[0], "river.png");
            string unrelated = FileAt(args[0], "notes.txt");
            string empty = Path.Combine(args[0], "empty.webm");
            File.WriteAllBytes(empty, Array.Empty<byte>());

            Yes("the picker lists both recording types and every supported image",
                GalleryUpload.PickerPatterns().SequenceEqual(new[] { "*.png", "*.jpg", "*.jpeg", "*.webp", "*.gif", "*.mp4", "*.webm" }));
            Yes("MP4, WebM and images are accepted regardless of extension case",
                GalleryUpload.FileProblem(mp4) == "" && GalleryUpload.FileProblem(webm) == "" && GalleryUpload.FileProblem(picture) == "" &&
                GalleryUpload.IsVideo(mp4) && GalleryUpload.IsVideo(webm) && !GalleryUpload.IsVideo(picture));
            Yes("unsupported, empty, missing and nonlocal selections each give a reason",
                GalleryUpload.FileProblem(unrelated).Contains("MP4") && GalleryUpload.FileProblem(empty).Contains("empty") &&
                GalleryUpload.FileProblem(Path.Combine(args[0], "missing.mp4")).Contains("missing") &&
                GalleryUpload.FileProblem(null).Contains("stored on this PC"));
            Yes("images take 25 MiB and reject one byte over",
                GalleryUpload.SizeProblem(picture, 25 * MiB) == "" && GalleryUpload.SizeProblem(picture, 25 * MiB + 1).Contains("25 MB"));
            Yes("both video types take 100 MiB and reject one byte over",
                GalleryUpload.SizeProblem(mp4, 100 * MiB) == "" && GalleryUpload.SizeProblem(mp4, 100 * MiB + 1).Contains("100 MB") &&
                GalleryUpload.SizeProblem(webm, 100 * MiB) == "" && GalleryUpload.SizeProblem(webm, 100 * MiB + 1).Contains("100 MB"));

            const BindingFlags privateStatic = BindingFlags.Static | BindingFlags.NonPublic;
            var shell = typeof(Shell);
            var paths = (List<string>)shell.GetField("galleryChosenPaths", privateStatic).GetValue(null);
            paths.Clear();
            var picked = new[] { mp4, webm, picture, unrelated, mp4 }.Select(path => (path, Path.GetFileName(path)));
            shell.GetMethod("GalleryAddChosen", privateStatic).Invoke(null,
                new object[] { picked });
            Yes("the pick and drop handler retains both videos and a still picture exactly once",
                paths.SequenceEqual(new[] { mp4, webm, picture }));
            Console.WriteLine(passed + " passed, " + failed + " failed");
            return failed == 0 ? 0 : 1;
        }
    }
}
'@

$shell = [IO.File]::ReadAllText((Join-Path $app 'Shell.cs'))
if (!$shell.Contains('GalleryAddChosen(GalleryLocalPaths(picked))') -or !$shell.Contains('GalleryAddChosen(GalleryLocalPaths(files))') -or
    !$shell.Contains('Patterns = GalleryUpload.PickerPatterns()')) {
    throw 'Picker and drop must call the same selection path and show the supported formats.'
}

$scratch = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-gallery-video-' + [guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $scratch
try {
    $dll = Build-LauncherCode -Launcher -Source $driver -Exe -Main 'Thornswood.GalleryVideoUploadFixture'
    Invoke-LauncherExe $dll $scratch | Write-Host
    if ($LASTEXITCODE -ne 0) { throw 'Gallery video selection checks failed.' }
}
finally {
    Remove-Item -LiteralPath $scratch -Recurse -Force
}
