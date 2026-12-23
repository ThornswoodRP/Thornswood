<#
  test-9975-report-newest-lines.ps1

      pwsh -NoProfile -File .\launcher\tests\test-9975-report-newest-lines.ps1

  A long support report keeps the newest lines of the launcher log (#9975).
  launcher\app\SupportReport.cs sends the person's note, the summary and the
  log, in that order, and the site keeps 8000 characters. The three can come
  to about 9030, and Submit used to keep the first 8000, so what was lost was
  the end of the log: the lines that say what just went wrong.

  HOW. It builds the shipped SupportReport.cs with the .NET SDK the launcher
  builds with (Add-LauncherType, tests\Launcher-Csc.ps1), with stand-ins for
  what it calls. Http keeps the request and sends nothing. The report is a
  real zip made here, with a summary and a log each longer than FromZip takes
  and a note as long as its box allows.

  THE CHECKS BITE. The same build carries two broken copies, the old cut among
  them, and each must fail at least one case.

  It runs on Linux as well as on Windows. Writes only under its own temp
  folder, and the build under out\harness, which git ignores. Never connects
  to anything.
#>
[CmdletBinding()]
param([string]$AppPath)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path (Join-Path $Repo 'tests') 'Launcher-Csc.ps1')
if (-not $AppPath) { $AppPath = Join-Path $Repo (Join-Path 'launcher' 'app') }

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail -gt 0) { exit 1 }
    exit 0
}

$real = [IO.File]::ReadAllText((Join-Path $AppPath 'SupportReport.cs'))
$window = [IO.File]::ReadAllText((Join-Path $AppPath 'MainWindow.axaml'))

# The room Fit keeps for the note is this box's limit, and the cases use it.
$box = [regex]::Match($window, '<TextBox x:Name="DiagSupportNote"[^>]*MaxLength="(\d+)"')
Yes 'the note box on Diagnostics holds 1000 characters at most' ($box.Success -and $box.Groups[1].Value -eq '1000')

# Each: what it breaks, the text in SupportReport.cs, and what goes in its place.
$breaks = [ordered]@{
    'M1' = @('the end is cut, as it was', 'return text.Substring(0, First) + Cut + text.Substring(text.Length - (Limit - First - Cut.Length));', 'return text.Substring(0, Limit);')
    'M2' = @('nothing says lines were left out', '+ Cut +', '+')
}
$good = @()
foreach ($id in $breaks.Keys) {
    $found = $real.Contains($breaks[$id][1])
    Yes ("the break '" + $breaks[$id][0] + "' still finds its text in SupportReport.cs") $found
    if ($found) { $good += $id }
}

Yes ('the .NET SDK the launcher builds with is on this machine (' + $LauncherDotnet + ')') (Test-Path -LiteralPath $LauncherDotnet)
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Thornswood
{
    class Config { public string ServerAddress = ""; }
    static class Diag { public static string LeftOut(string text, string address) { return text; } }
    static class Discord
    {
        public const string Site = "https://site.invalid";
        public static string Scrub(string text) { return text; }
        public static string Escape(string s) { return JsonEncodedText.Encode(s).ToString(); }
    }
    static class Swallow { public static void Note(string where, Exception ex) { throw new InvalidOperationException(where, ex); } }
    static class Http
    {
        public const int DefaultReadMs = 1000;
        public static string Sent;
        public static HttpResponseMessage Send(HttpRequestMessage request, int waitMs)
        {
            Sent = request.Content.ReadAsStringAsync().GetAwaiter().GetResult();
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{\"ok\":true,\"id\":\"T-1\"}") };
        }
        public static byte[] Body(HttpResponseMessage response, int readMs) { return response.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult(); }
    }

    static class Cases
    {
        const string Said = "(older lines left out)";
        static readonly List<string> lines = new List<string>();
        static void Case(string name, bool ok) { lines.Add((ok ? "PASS  " : "FAIL  ") + name); }

        // Exactly as many characters as asked, with a mark at each end.
        static string Block(string mark, int size)
        {
            string first = mark + " FIRST\n", last = "\n" + mark + " LAST";
            return first + new string('.', size - first.Length - last.Length) + last;
        }

        static string Report(string root, string name, string summary, string log, string note)
        {
            string path = Path.Combine(root, name);
            using (ZipArchive z = ZipFile.Open(path, ZipArchiveMode.Create))
                foreach (var part in new[] { ("summary.txt", summary), ("launcher.log", log) })
                    using (var w = new StreamWriter(z.CreateEntry(part.Item1).Open(), new UTF8Encoding(false))) w.Write(part.Item2);
            string error, id = SupportReport.Submit("ticket", "s", SupportReport.FromZip(path, new Config()), note, out error);
            Case(name + ": it is sent", id == "T-1" && error == null);
            return (string)JsonNode.Parse(Http.Sent)["details"];
        }

        public static string[] Run(string root)
        {
            string sent = Report(root, "full", Block("SUMMARY", 4000), new string('x', 3000) + Block("LOG", 4000), Block("NOTE", 1000));
            Case("full: 8000 characters at most", sent.Length <= 8000);
            Case("full: the newest log line is in it", sent.Contains("LOG LAST"));
            Case("full: the whole note is in it", sent.Contains("NOTE FIRST") && sent.Contains("NOTE LAST"));
            Case("full: the whole summary is in it", sent.Contains("SUMMARY FIRST") && sent.Contains("SUMMARY LAST"));
            Case("full: what went is from inside the log, and it says so there", sent.IndexOf(Said, StringComparison.Ordinal) > sent.IndexOf("launcher.log", StringComparison.Ordinal));

            sent = Report(root, "short", Block("SUMMARY", 500), Block("LOG", 4000), Block("NOTE", 1000));
            Case("short: a report that fits goes whole", sent.Contains("LOG FIRST") && sent.Contains("LOG LAST") && !sent.Contains(Said));
            return lines.ToArray();
        }
    }
}
'@

$sources = @($driver, $real)
foreach ($id in $good) {
    $sources += $driver.Replace('namespace Thornswood', 'namespace Newest' + $id)
    $sources += $real.Replace($breaks[$id][1], $breaks[$id][2]).Replace('namespace Thornswood', 'namespace Newest' + $id)
}

$asm = $null
try { $asm = Add-LauncherType -Source $sources } catch { Write-Host ('      ' + $_.Exception.Message) }
Yes 'SupportReport.cs builds with its stand-ins, the way the project builds it' ($null -ne $asm)
if ($null -eq $asm) { Done }

$any = [Reflection.BindingFlags]'Static, Public, NonPublic'
function Run-Cases([string]$ns, [string]$work) {
    $dir = Join-Path $work $ns
    [void][IO.Directory]::CreateDirectory($dir)
    $asm.GetType($ns + '.Cases', $true).GetMethod('Run', $any).Invoke($null, [object[]]@([string]$dir))
}

$work = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-9975-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
[void][IO.Directory]::CreateDirectory($work)
try {
    $lines = @(Run-Cases 'Thornswood' $work)
    Yes 'the cases ran' ($lines.Count -gt 0)
    foreach ($l in $lines) { Yes $l.Substring(6) ($l.StartsWith('PASS')) }

    Write-Host ''
    Write-Host 'each copy with one thing broken fails'
    foreach ($id in $good) {
        $f = @(Run-Cases ('Newest' + $id) $work | Where-Object { $_.StartsWith('FAIL') } | ForEach-Object { $_.Substring(6) })
        Yes ('  ' + $breaks[$id][0] + ': ' + $(if ($f.Count) { $f -join '; ' } else { 'nothing failed' })) ($f.Count -gt 0)
    }
}
finally { Remove-Item -LiteralPath $work -Recurse -Force }
Done
