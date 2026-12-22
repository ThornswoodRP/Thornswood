<#
  test-9968-support-report.ps1

      pwsh -NoProfile -File .\launcher\tests\test-9968-support-report.ps1

  What a support report sends, run (#9968, part of #4351). "Send it" on the
  Diagnostics page says the summary and the launcher's recent log go to staff
  and the zip stays on the PC. launcher\app\SupportReport.cs picks that text
  out of the zip (FromZip) and sends it (Submit). No harness named the file,
  so reading another file out of the zip passed every check.

  HOW. It builds the shipped SupportReport.cs with the .NET SDK the launcher
  builds with (Add-LauncherType, tests\Launcher-Csc.ps1), with stand-ins for
  what it calls: Config, Diag.LeftOut, Discord (Scrub and Escape), Swallow,
  and Http, which keeps the request and gives the answer a case sets, so
  nothing reaches the site. The zip is made here, in the shape Diag.Report
  writes (test-5695 holds that shape).

  WHAT IT CHECKS:
    A  FromZip takes summary.txt and the end of launcher.log, with the
       server's address left out, and no other file; a zip with no log gives
       the summary; the zip is not changed and not held open
    B  Submit sends the note and the text as JSON with the sign-in in the
       Authorization header and not in the address, everything scrubbed and
       8000 characters at most, and gives back the ticket's id
    C  with no sign-in nothing is sent; a refusal gives the site's reason; an
       answer that does not read gives a plain line and no id

  THE CHECKS BITE. The same build carries five copies, each with one thing
  broken, every one in a namespace of its own with its own stand-ins. Each
  must fail at least one case, and each break must still find its text in the
  shipped file.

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

$src = Join-Path $AppPath 'SupportReport.cs'
Yes 'launcher\app\SupportReport.cs is there' (Test-Path -LiteralPath $src)
if (-not (Test-Path -LiteralPath $src)) { Done }
$real = [IO.File]::ReadAllText($src)

# ---- the breaks ----------------------------------------------------------------
# Each: what it breaks, the text in SupportReport.cs, and what goes in its place.
$breaks = [ordered]@{
    'M1' = @('another file is read out of the zip', 'new[] { "summary.txt", "launcher.log" }', 'new[] { "summary.txt", "launcher.log", "SkyrimPrefs.ini" }')
    'M2' = @('the whole log goes instead of its end', 'if (tail.Length > 4000) tail.Remove(0, tail.Length - 4000);', '')
    'M3' = @('the server''s address is left in', 'Diag.LeftOut(tail.ToString(), config.ServerAddress)', 'tail.ToString()')
    'M4' = @('the note and the text are not scrubbed', 'Discord.Scrub((note ?? "") + "\n" + (details ?? ""))', '((note ?? "") + "\n" + (details ?? ""))')
    'M5' = @('a report goes with no sign-in', 'if (string.IsNullOrEmpty(ticket)) { error = "Sign in with Discord first."; return null; }', '')
}
$good = @()
foreach ($id in $breaks.Keys) {
    $found = $real.Contains($breaks[$id][1])
    Yes ("the break '" + $breaks[$id][0] + "' still finds its text in SupportReport.cs") $found
    if ($found) { $good += $id }
}

Yes ('the .NET SDK the launcher builds with is on this machine (' + $LauncherDotnet + ')') (Test-Path -LiteralPath $LauncherDotnet)
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

# ---- the stand-ins and the cases, one set for each namespace ---------------------
$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Thornswood
{
    class Config { public string ServerAddress = ""; }

    static class Diag
    {
        public static string LeftOut(string text, string address) { return text.Replace(address, "(the server)"); }
    }

    static class Discord
    {
        public const string Site = "https://site.invalid";
        public static string Scrub(string text) { return text.Replace("PRIVATE", "[removed]"); }
        public static string Escape(string s) { return JsonEncodedText.Encode(s).ToString(); }
    }

    static class Swallow
    {
        public static readonly List<string> Notes = new List<string>();
        public static void Note(string where, Exception ex) { Notes.Add(where + ": " + ex.GetType().Name); }
    }

    static class Http
    {
        public const int DefaultReadMs = 1000;
        public static HttpStatusCode Code;
        public static string Reply;
        public static int Asked;
        public static string Address, Auth, Sent;
        public static HttpResponseMessage Send(HttpRequestMessage request, int waitMs)
        {
            Asked++;
            Address = request.RequestUri.ToString();
            Auth = string.Join(",", request.Headers.GetValues("Authorization"));
            Sent = request.Content.ReadAsStringAsync().GetAwaiter().GetResult();
            return new HttpResponseMessage(Code) { Content = new StringContent(Reply) };
        }
        public static byte[] Body(HttpResponseMessage response, int readMs)
        {
            return response.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult();
        }
    }

    static class Cases
    {
        static readonly List<string> lines = new List<string>();
        static void Case(string name, bool ok) { lines.Add((ok ? "PASS  " : "FAIL  ") + name); }

        static string Zip(string root, string name, params string[] pairs)
        {
            string path = Path.Combine(root, name);
            using (ZipArchive z = ZipFile.Open(path, ZipArchiveMode.Create))
                for (int i = 0; i < pairs.Length; i += 2)
                    using (var w = new StreamWriter(z.CreateEntry(pairs[i]).Open(), new UTF8Encoding(false))) w.Write(pairs[i + 1]);
            return path;
        }

        static void FromZip(string root)
        {
            var cfg = new Config { ServerAddress = "203.0.113.7" };
            var log = new StringBuilder("THE FIRST LINE\n");
            for (int i = 0; i < 400; i++) log.Append("line ").Append(i).Append(" of a long log\n");
            log.Append("asked 203.0.113.7:7777\nTHE LAST LINE\n");
            string zip = Zip(root, "report.zip",
                "summary.txt", "launcher 9.9.9, server 203.0.113.7\n",
                "SkyrimPrefs.ini", "OTHER prefs",
                "skse64.log", "OTHER skse",
                "plugins.txt", "OTHER plugins",
                "crash-2026-12-01-09-30-00.log", "OTHER crash",
                "launcher.log", log.ToString());
            byte[] before = File.ReadAllBytes(zip);
            string text = SupportReport.FromZip(zip, cfg);
            Case("A the summary is in it", text.Contains("launcher 9.9.9"));
            Case("A the end of the log is in it", text.Contains("THE LAST LINE"));
            Case("A the start of a long log is not", !text.Contains("THE FIRST LINE") && !text.Contains("line 0 of"));
            Case("A no other file in the zip is in it", !text.Contains("OTHER"));
            Case("A the server's address is left out of both", !text.Contains("203.0.113.7") && text.Contains("server (the server)") && text.Contains("asked (the server):7777"));
            Case("A the zip is not changed", before.SequenceEqual(File.ReadAllBytes(zip)));
            using (new FileStream(zip, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
                Case("A and is not held open", true);

            text = SupportReport.FromZip(Zip(root, "nolog.zip", "summary.txt", "only this"), cfg);
            Case("A a zip with no log gives the summary", text.Contains("only this") && !text.Contains("launcher.log"));
        }

        static void Submit(string root)
        {
            string error;
            Http.Code = HttpStatusCode.OK;
            Http.Reply = "{\"ok\":true,\"id\":\"T-12\"}";
            string id = SupportReport.Submit("tk1.the.ticket", "Launcher support report", "details PRIVATE " + new string('d', 9000), "my \"note\" PRIVATE", out error);
            JsonNode sent = Http.Asked == 1 ? JsonNode.Parse(Http.Sent) : null;
            string details = sent == null ? "" : (string)sent["details"];
            Case("B one report is sent and its id comes back", Http.Asked == 1 && id == "T-12" && error == null);
            Case("B to the launcher's support door, with no sign-in in the address", Http.Address == "https://site.invalid/api/support/launcher");
            Case("B with the sign-in in the header, and not in the body", Http.Auth == "Ticket tk1.the.ticket" && sent != null && !Http.Sent.Contains("tk1."));
            Case("B it carries the consent and the subject", sent != null && (bool)sent["consent"] && (string)sent["subject"] == "Launcher support report");
            Case("B then the note, then the text", details.StartsWith("my \"note\" ") && details.Contains("\ndetails "));
            Case("B both are scrubbed", sent != null && !Http.Sent.Contains("PRIVATE"));
            Case("B 8000 characters at most", details.Length > 0 && details.Length <= 8000);

            Http.Asked = 0;
            foreach (string none in new string[] { null, "" })
            {
                id = SupportReport.Submit(none, "s", "d", "n", out error);
                Case("C with " + (none == null ? "no" : "an empty") + " sign-in nothing is sent, and it says so", Http.Asked == 0 && id == null && error == "Sign in with Discord first.");
            }
            Http.Code = HttpStatusCode.TooManyRequests;
            Http.Reply = "{\"ok\":false,\"error\":\"Too many reports today.\"}";
            id = SupportReport.Submit("tk1.the.ticket", "s", "d", "n", out error);
            Case("C a refusal gives the site's reason and no id", id == null && error == "Too many reports today.");
            Case("C and nothing was swallowed until now", Swallow.Notes.Count == 0);
            Http.Code = HttpStatusCode.BadGateway;
            Http.Reply = "<html>";
            id = SupportReport.Submit("tk1.the.ticket", "s", "d", "n", out error);
            Case("C an answer that does not read gives a plain line, no id, and a note in the log",
                id == null && error == "The server could not confirm the report. Your copy is still on this PC." && Swallow.Notes.Count == 1);
        }

        public static string[] Run(string root)
        {
            foreach (Action<string> part in new Action<string>[] { FromZip, Submit })
            {
                try { part(root); }
                catch (Exception ex) { Case(part.Method.Name + " ran to its end: " + ex.GetType().Name + ": " + ex.Message, false); }
            }
            return lines.ToArray();
        }
    }
}
'@

$sources = @($driver, $real)
foreach ($id in $good) {
    $sources += $driver.Replace('namespace Thornswood', 'namespace Support' + $id)
    $sources += $real.Replace($breaks[$id][1], $breaks[$id][2]).Replace('namespace Thornswood', 'namespace Support' + $id)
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

$work = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-9968-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
[void][IO.Directory]::CreateDirectory($work)
try {
    $lines = @(Run-Cases 'Thornswood' $work)
    Yes 'the cases ran' ($lines.Count -gt 0)
    foreach ($l in $lines) { Yes $l.Substring(6) ($l.StartsWith('PASS')) }

    Write-Host ''
    Write-Host 'each copy with one thing broken fails'
    foreach ($id in $good) {
        $f = @(Run-Cases ('Support' + $id) $work | Where-Object { $_.StartsWith('FAIL') } | ForEach-Object { $_.Substring(6) })
        Yes ('  ' + $breaks[$id][0] + ': ' + $(if ($f.Count) { $f -join '; ' } else { 'nothing failed' })) ($f.Count -gt 0)
    }
}
finally { Remove-Item -LiteralPath $work -Recurse -Force }
Done
