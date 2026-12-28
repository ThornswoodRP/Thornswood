# #10442. Compile the page's actual Open button binding and click handler.
# A stand-in button fires that event. Open records the requested path instead
# of starting Explorer, and the profile points only at the test directory.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests/Launcher-Csc.ps1')
$app = Join-Path (Split-Path -Parent $PSScriptRoot) app
$pages = [IO.File]::ReadAllText((Join-Path $app 'Pages.cs'))
$diag = [IO.File]::ReadAllText((Join-Path $app 'Diag.cs'))
function OneBlock([string]$source, [string]$pattern) {
    $found = [regex]::Matches($source, $pattern)
    if ($found.Count -ne 1) { throw "Expected exactly one match for $pattern" }
    return $found[0].Value
}
$binding = OneBlock $pages 'btnDiagOpen\s*=\s*win\.BtnDiagOpen;'
$click = OneBlock $pages '(?ms)^            btnDiagOpen\.Click \+= delegate\s*\{.*?^            \};'
$folder = OneBlock $diag 'public static string ReportDir\s*\{\s*get\s*\{[^}]+\}\s*\}'
$driver = @"
using System;
using System.IO;

namespace Thornswood
{
    static class Paths { public static string ProfileDir; }
    static class Diag { $folder }
    sealed class Button
    {
        public event EventHandler Click;
        public void Press() => Click?.Invoke(this, EventArgs.Empty);
    }
    static class Shell
    {
        static readonly Button BtnDiagOpen = new Button();
        static Button btnDiagOpen;
        static int opened;
        static string expected;

        static void Open(string path)
        {
            if (path != expected || !Directory.Exists(path))
                throw new InvalidOperationException("The requested reports folder must exist before Open");
            opened++;
        }

        public static void Main(string[] args)
        {
            Paths.ProfileDir = Path.Combine(args[0], "Profile");
            Directory.CreateDirectory(Paths.ProfileDir);
            expected = Path.Combine(Paths.ProfileDir, "Reports");
            if (Directory.Exists(expected)) throw new Exception("Expected an empty profile");
            var win = new { BtnDiagOpen };
            $binding
            $click
            win.BtnDiagOpen.Press();
            if (opened != 1) throw new Exception("The button did not open the folder exactly once");
            Console.WriteLine("PASS  Open created the missing reports folder before opening it");

            string kept = Path.Combine(expected, "kept.zip");
            File.WriteAllText(kept, "keep");
            win.BtnDiagOpen.Press();
            if (opened != 2 || File.ReadAllText(kept) != "keep")
                throw new Exception("Reopening changed the saved report or missed the folder");
            Console.WriteLine("PASS  Reopening the same folder keeps the saved report");
            Console.WriteLine("2 passed, 0 failed");
        }
    }
}
"@
$dll = Build-LauncherCode -Source $driver -Exe -Main 'Thornswood.Shell'
$scratchRoot = Join-Path ([IO.Path]::GetTempPath()) ('tw-reports-10442-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($scratchRoot)
try {
    Invoke-LauncherExe $dll $scratchRoot
    if ($LASTEXITCODE -ne 0) { throw 'The reports folder button check failed.' }
} finally {
    Remove-Item -LiteralPath $scratchRoot -Recurse -Force
}
