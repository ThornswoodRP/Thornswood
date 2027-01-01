# #9968. Compile the whole launcher, including the real Diag.LeftOut.
# This entry point only reads a synthetic archive. It never opens the UI or sends a report.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests/Launcher-Csc.ps1')
$driver = @"
using System;
using System.IO;
using System.IO.Compression;
using System.Text;

namespace Thornswood
{
    static class ReportZipTest
    {
        static int passed;

        static void Put(ZipArchive zip, string name, string text)
        {
            using var writer = new StreamWriter(zip.CreateEntry(name).Open(), new UTF8Encoding(false));
            writer.Write(text);
        }

        static void Check(string file, string summary, string log, string expected, string what)
        {
            using (var zip = ZipFile.Open(file, ZipArchiveMode.Create))
            {
                Put(zip, "profile.json", "private settings");
                Put(zip, "Papyrus.0.log", "private game log");
                Put(zip, "skyrim-platform.log", "private platform log");
                Put(zip, "other/summary.txt", "a private summary");
                Put(zip, "Launcher.log", "a different log");
                Put(zip, "other/launcher.log", "a private log");
                if (log != null) Put(zip, "launcher.log", log);
                if (summary != null) Put(zip, "summary.txt", summary);
                Put(zip, "crash.log", "private crash details");
            }
            string sent = SupportReport.FromZip(file, new Config { ServerAddress = "sample.invalid" });
            if (sent != expected) throw new InvalidOperationException(what);
            Console.WriteLine("PASS  " + what);
            passed++;
        }

        public static void Main(string[] args)
        {
            string file = Path.Combine(args[0], "report.zip");
            string nl = Environment.NewLine;
            Check(file, "Summary SAMPLE.invalid", "Log sample.invalid profile 123",
                  "summary.txt" + nl + "Summary (the server)" + nl +
                  "launcher.log" + nl + "Log (the server) profile (number left out)" + nl,
                  "Only the top-level summary and launcher log go out, scrubbed and in order");
            File.Delete(file);
            const string address = "sample.invalid";
            string kept = new string('x', 4000 - address.Length);
            string end = kept + address;
            Check(file, null, "early lines" + new string('y', 6000) + end,
                  "launcher.log" + nl + kept + "(the server)" + nl,
                  "The last four thousand characters survive reads across several buffers");
            File.Delete(file);
            Check(file, "old summary" + end, null, "summary.txt" + nl + kept + "(the server)" + nl,
                  "The summary also drops text outside the limit and hides its address");
            File.Delete(file);
            Check(file, "sample.invalid", null, "summary.txt" + nl + "(the server)" + nl,
                  "A missing log adds nothing");
            File.Delete(file);
            Check(file, null, null, "", "Other entries cannot stand in for missing files");
            Console.WriteLine(passed + " passed, 0 failed");
        }
    }
}
"@
$dll = Build-LauncherCode -Launcher -Exe -Main 'Thornswood.ReportZipTest' -Source $driver
$work = Join-Path ([IO.Path]::GetTempPath()) ('tw-report-9968-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($work)
try {
    Invoke-LauncherExe $dll $work
    if ($LASTEXITCODE -ne 0) { throw 'The support report selected or exposed the wrong text.' }
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force
}
