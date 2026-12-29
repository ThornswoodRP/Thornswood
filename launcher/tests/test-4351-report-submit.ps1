<#
  test-4351-report-submit.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4351-report-submit.ps1

  How a support report is sent, run (#4351). Submit in
  launcher\app\SupportReport.cs takes private details out of the subject, the
  note and the text, and sends them to the site with the person's sign-in in
  the Authorization header. test-9968-report-zip.ps1 holds what is read out of
  the zip and test-9975-report-newest-lines.ps1 the length of a long report.
  Neither would fail if Submit stopped scrubbing, put the sign-in in the
  address or sent with none.

  HOW. It builds the shipped SupportReport.cs with the .NET SDK the launcher
  builds with (Add-LauncherType, tests\Launcher-Csc.ps1), with stand-ins for
  what it calls. Scrub takes out one made-up word. Http keeps the request,
  sends nothing and gives the answer a case sets.

  WHAT IT CHECKS:
    A  the subject, the note and the text are each scrubbed; the sign-in is in
       the Authorization header and in neither the address nor the body
    B  with no sign-in, or an empty one, nothing is sent and it says so
    C  a refusal gives the site's reason and no id; an answer that does not
       read gives the plain line, no id and one note in the log

  THE CHECKS BITE. The same build carries four copies, each with one thing
  broken, in a namespace of its own with its own stand-ins. Each must fail the
  case that guards what it breaks.

  It runs on Linux as well as on Windows. Writes only the build under
  out\harness, which git ignores. Never connects to anything.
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

# Each: what it breaks, the text in SupportReport.cs, what goes in its place,
# and the cases that must fail for it.
$breaks = [ordered]@{
    'M1' = @('the note and the text are not scrubbed', 'Discord.Scrub((note ?? "") + "\n" + (details ?? ""))', '((note ?? "") + "\n" + (details ?? ""))', @('A the note is scrubbed', 'A the text is scrubbed'))
    'M2' = @('the subject is not scrubbed', 'Discord.Scrub(subject)', 'subject', @('A the subject is scrubbed'))
    'M3' = @('a report goes with no sign-in', 'if (string.IsNullOrEmpty(ticket)) { error = "Sign in with Discord first."; return null; }', '', @('B with no sign-in nothing is sent, and it says so', 'B with an empty sign-in nothing is sent, and it says so'))
    'M4' = @('the sign-in is in the address', '"/api/support/launcher"', '"/api/support/launcher?ticket=" + ticket', @('A the sign-in is not in the address'))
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
using System.Net;
using System.Net.Http;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Thornswood
{
    class Config { public string ServerAddress = ""; }
    static class Diag { public static string LeftOut(string text, string address) { return text; } }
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
        public static string Address = "", Auth = "", Sent = "";
        public static HttpResponseMessage Send(HttpRequestMessage request, int waitMs)
        {
            Asked++;
            Address = request.RequestUri.OriginalString;
            Auth = request.Headers.TryGetValues("Authorization", out var values) ? string.Join(",", values) : "";
            Sent = request.Content.ReadAsStringAsync().GetAwaiter().GetResult();
            return new HttpResponseMessage(Code) { Content = new StringContent(Reply) };
        }
        public static byte[] Body(HttpResponseMessage response, int readMs) { return response.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult(); }
    }

    static class Cases
    {
        const string SignIn = "tk1.made.up";
        static readonly List<string> lines = new List<string>();
        static void Case(string name, bool ok) { lines.Add((ok ? "PASS  " : "FAIL  ") + name); }

        static void Answer(HttpStatusCode code, string reply) { Http.Code = code; Http.Reply = reply; Http.Asked = 0; Swallow.Notes.Clear(); }

        static void Sends()
        {
            Answer(HttpStatusCode.OK, "{\"ok\":true,\"id\":\"T-12\"}");
            string error, id = SupportReport.Submit(SignIn, "subject PRIVATE end", "text PRIVATE end", "my \"note\" PRIVATE end", out error);
            Case("A one report is sent and its id comes back", Http.Asked == 1 && id == "T-12" && error == null && Swallow.Notes.Count == 0);
            JsonNode sent = JsonNode.Parse(Http.Sent);
            string[] details = ((string)sent["details"]).Split('\n');
            Case("A it carries the consent", (bool)sent["consent"]);
            Case("A the subject is scrubbed", (string)sent["subject"] == "subject [removed] end");
            Case("A the note is scrubbed", details[0] == "my \"note\" [removed] end");
            Case("A the text is scrubbed", details.Length == 2 && details[1] == "text [removed] end");
            Case("A it goes to the site's support address", Http.Address.StartsWith("https://site.invalid/api/support/launcher", StringComparison.Ordinal));
            Case("A the sign-in is in the Authorization header", Http.Auth == "Ticket " + SignIn);
            Case("A the sign-in is not in the address", !Http.Address.Contains(SignIn));
            Case("A the sign-in is not in the body", !Http.Sent.Contains(SignIn));
        }

        static void NoSignIn()
        {
            foreach (string none in new string[] { null, "" })
            {
                Answer(HttpStatusCode.OK, "{\"ok\":true,\"id\":\"T-13\"}");
                string error, id = SupportReport.Submit(none, "s", "d", "n", out error);
                Case("B with " + (none == null ? "no" : "an empty") + " sign-in nothing is sent, and it says so", Http.Asked == 0 && id == null && error == "Sign in with Discord first.");
            }
        }

        static void NotSaved()
        {
            // An id beside the refusal, so giving it back would show.
            Answer(HttpStatusCode.TooManyRequests, "{\"ok\":false,\"id\":\"T-14\",\"error\":\"Too many reports today.\"}");
            string error, id = SupportReport.Submit(SignIn, "s", "d", "n", out error);
            Case("C a refusal gives the site's reason and no id", Http.Asked == 1 && id == null && error == "Too many reports today." && Swallow.Notes.Count == 0);

            Answer(HttpStatusCode.BadGateway, "<html>");
            id = SupportReport.Submit(SignIn, "s", "d", "n", out error);
            Case("C an answer that does not read gives the plain line and no id", Http.Asked == 1 && id == null && error == "The server could not confirm the report. Your copy is still on this PC.");
            Case("C and one note in the log", Swallow.Notes.Count == 1 && Swallow.Notes[0].StartsWith("Support report: ", StringComparison.Ordinal));
        }

        public static string[] Run()
        {
            foreach (Action part in new Action[] { Sends, NoSignIn, NotSaved })
            {
                try { part(); }
                catch (Exception ex) { Case(part.Method.Name + " ran to its end: " + ex.GetType().Name + ": " + ex.Message, false); }
            }
            return lines.ToArray();
        }
    }
}
'@

$sources = @($driver, $real)
foreach ($id in $good) {
    $sources += $driver.Replace('namespace Thornswood', 'namespace Submit' + $id)
    $sources += $real.Replace($breaks[$id][1], $breaks[$id][2]).Replace('namespace Thornswood', 'namespace Submit' + $id)
}

$asm = $null
try { $asm = Add-LauncherType -Source $sources } catch { Write-Host ('      ' + $_.Exception.Message) }
Yes 'SupportReport.cs builds with its stand-ins, the way the project builds it' ($null -ne $asm)
if ($null -eq $asm) { Done }

$any = [Reflection.BindingFlags]'Static, Public, NonPublic'
function Run-Cases([string]$ns) { $asm.GetType($ns + '.Cases', $true).GetMethod('Run', $any).Invoke($null, @()) }

$lines = @(Run-Cases 'Thornswood')
Yes 'all 14 cases ran' ($lines.Count -eq 14)
foreach ($l in $lines) { Yes $l.Substring(6) ($l.StartsWith('PASS')) }

Write-Host ''
Write-Host 'each copy with one thing broken fails the case that guards it'
foreach ($id in $good) {
    $f = @(Run-Cases ('Submit' + $id) | Where-Object { $_.StartsWith('FAIL') } | ForEach-Object { $_.Substring(6) })
    $missed = @($breaks[$id][3] | Where-Object { $f -notcontains $_ })
    Yes ('  ' + $breaks[$id][0] + ': ' + $(if ($f.Count) { $f -join '; ' } else { 'nothing failed' })) ($missed.Count -eq 0)
}
Done
