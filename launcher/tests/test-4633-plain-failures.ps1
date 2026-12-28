<#
  #4633: a caught exception never reaches a person in Windows' own words.

  1. Every catch in launcher/app, and in launcher/move, the old launcher's
     last step, which compiles Failure.cs in (#8399), hands its exception to
     Failure, the one place that turns it into what a person reads: no catch
     puts its exception's Message into a line, a box or a string it returns.
     Read from the source on any machine.
  2. Failure, compiled with a stand-in Swallow, given the exceptions Windows
     really throws for a file in use, access denied and a path or file not
     there: the sentence names the file and says what to do next, never
     Windows' own words, and the whole exception goes to launcher.log
     (Swallow.Note). The file in use and access denied cases need Windows'
     own file sharing and read-only rules, so they run on Windows alone.
  3. A port another program holds (#6378): what HttpListener and a socket
     throw for it is said as the port already in use, naming the port, and
     never as Windows failing to start a file, which is what Failure said
     because HttpListenerException and SocketException are Win32Exceptions.

  Never starts the launcher.
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
. (Join-Path (Join-Path $root 'tests') 'Launcher-Csc.ps1')
$app = Join-Path $root 'launcher/app'
$failed = 0
$passed = 0
function Yes([string]$name, [bool]$ok) {
    Write-Host (($(if ($ok) { 'PASS ' } else { 'FAIL ' })) + $name)
    if ($ok) { $script:passed++ } else { $script:failed++ }
}

# ---- 1. no catch shows its exception's Message ------------------------------
# Failure.cs is the one reader. Swallow.cs writes the whole exception to
# launcher.log, which is where Windows' words belong.
# Signature.cs is held to it too since #6168: it hands back the exception
# and the launcher's side (SignatureSaid.cs) has Failure say it.
$readers = @('Failure.cs', 'Swallow.cs')
$shown = New-Object System.Collections.Generic.List[string]
$scanned = @(Get-ChildItem -LiteralPath $app -Filter '*.cs' -File | Where-Object { $readers -notcontains $_.Name })
# The move program's own Swallow.cs is its log writer, as launcher/app's is.
$scanned += @(Get-ChildItem -LiteralPath (Join-Path $root 'launcher/move') -Filter '*.cs' -File | Where-Object { $_.Name -ne 'Swallow.cs' })
Yes ('launcher/move is read too (' + @($scanned | Where-Object { $_.DirectoryName -like '*move' }).Count + ' files)') (@($scanned | Where-Object { $_.Name -eq 'Program.cs' }).Count -eq 1)
foreach ($f in $scanned) {
    $text = [IO.File]::ReadAllText($f.FullName)
    $names = @([regex]::Matches($text, 'catch\s*\(\s*[\w.]+\s+(\w+)\s*\)') | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique)
    if ($names.Count -eq 0) { continue }
    $pattern = '\b(' + ($names -join '|') + ')(\.InnerException|\.GetBaseException\(\))?\.Message\b'
    $n = 0
    foreach ($line in $text -split "`n") {
        $n++
        if ($line -match $pattern) { $shown.Add((Split-Path $f.DirectoryName -Leaf) + '/' + $f.Name + ':' + $n + ': ' + $line.Trim()) }
    }
}
foreach ($s in ($shown | Select-Object -First 40)) { Write-Host ('      ' + $s) }
if ($shown.Count -gt 40) { Write-Host ('      and ' + ($shown.Count - 40) + ' more') }
Yes ('no catch in launcher/app or launcher/move shows its exception''s Message (' + $shown.Count + ' do)') ($shown.Count -eq 0)

# ---- 2. what Failure says for what Windows throws -----------------------------
$failure = Join-Path $app 'Failure.cs'
Yes 'launcher/app/Failure.cs is the one place a caught exception becomes words' (Test-Path -LiteralPath $failure)
if (-not (Test-Path -LiteralPath $failure)) { Write-Host "$passed passed, $failed failed"; exit 1 }

$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
namespace Thornswood
{
    static class Swallow
    {
        public static readonly List<Exception> Noted = new List<Exception>();
        public static void Note(string where, Exception e) { Noted.Add(e); }
    }
    public static class FailureTest
    {
        static int failed, passed, skipped;
        static void Yes(string name, bool ok)
        {
            Console.WriteLine((ok ? "PASS " : "FAIL ") + name);
            if (ok) passed++; else failed++;
        }
        static Exception Caught(Action a)
        {
            try { a(); } catch (Exception ex) { return ex; }
            return null;
        }
        // What a person reads for ex: never Windows' words, the file named,
        // a next step, and the whole exception in launcher.log.
        static void Case(string what, Exception ex, string file, string next)
        {
            if (ex == null) { Yes(what + ": Windows threw something", false); return; }
            Swallow.Noted.Clear();
            string said = Failure.Say("FailureTest", ex);
            Console.WriteLine("      " + ex.GetType().Name + " " + ex.HResult.ToString("X8") + ": " + ex.Message);
            Console.WriteLine("      says: " + said);
            Yes(what + ": not Windows' own words", said.IndexOf(ex.Message, StringComparison.Ordinal) < 0);
            Yes(what + ": names the file", said.IndexOf(file, StringComparison.OrdinalIgnoreCase) >= 0);
            Yes(what + ": says what to do next", said.IndexOf(next, StringComparison.Ordinal) >= 0);
            Yes(what + ": the whole exception goes to launcher.log", Swallow.Noted.Count == 1 && Swallow.Noted[0] == ex);
            string why = Failure.Why("FailureTest", ex);
            Yes(what + ": the reason alone is not Windows' words either (" + why + ")", why.Length > 0 && why.IndexOf(ex.Message, StringComparison.Ordinal) < 0);
        }
        // What a person reads when a port is held: the port, that another
        // program has it, a next step, never Windows' words or a file.
        static void Port(string what, Exception ex, int port)
        {
            if (ex == null) { Yes(what + ": the listener refused the held port", false); return; }
            Swallow.Noted.Clear();
            string said = Failure.Say("FailureTest", ex, "port " + port);
            Console.WriteLine("      " + ex.GetType().Name + " " + ex.HResult.ToString("X8") + ": " + ex.Message);
            Console.WriteLine("      says: " + said);
            Yes(what + ": says another program has the port", said.StartsWith("another program on this PC is already using port " + port + ".", StringComparison.Ordinal));
            Yes(what + ": not a file Windows could not start", said.IndexOf("could not start", StringComparison.Ordinal) < 0 && said.IndexOf("file", StringComparison.Ordinal) < 0);
            Yes(what + ": not Windows' own words", said.IndexOf(ex.Message, StringComparison.Ordinal) < 0);
            Yes(what + ": says what to do next", said.IndexOf("then try again", StringComparison.Ordinal) >= 0);
            Yes(what + ": the whole exception goes to launcher.log", Swallow.Noted.Count == 1 && Swallow.Noted[0] == ex);
        }
        public static int Main(string[] args)
        {
            string dir = args[0];
            Directory.CreateDirectory(dir);
            bool windows = OperatingSystem.IsWindows();

            string held = Path.Combine(dir, "held.esp");
            if (windows)
            {
                using (var hold = new FileStream(held, FileMode.Create, FileAccess.ReadWrite, FileShare.None))
                    Case("file in use", Caught(delegate { File.WriteAllText(held, "x"); }), "held.esp", "Close Skyrim, Vortex");

                string locked = Path.Combine(dir, "readonly.ini");
                File.WriteAllText(locked, "x");
                File.SetAttributes(locked, FileAttributes.ReadOnly);
                Case("access denied", Caught(delegate { File.WriteAllText(locked, "y"); }), "readonly.ini", "read-only");
                File.SetAttributes(locked, FileAttributes.Normal);
            }
            else { Console.WriteLine("SKIP file in use and access denied: Windows' own sharing and read-only rules"); skipped++; }

            string noFolder = Path.Combine(Path.Combine(dir, "no-such-folder"), "plugins.txt");
            Case("path not found", Caught(delegate { File.ReadAllText(noFolder); }), "plugins.txt", "Press Fix on Diagnostics");
            string noFile = Path.Combine(dir, "no-such-file.json");
            Case("file not found", Caught(delegate { File.ReadAllText(noFile); }), "no-such-file.json", "Press Fix on Diagnostics");

            // A port another program holds (#6378): what the listener throws.
            var holder = new TcpListener(IPAddress.Loopback, 0);
            holder.Start();
            int taken = ((IPEndPoint)holder.LocalEndpoint).Port;
            try
            {
                var http = new HttpListener();
                http.Prefixes.Add("http://127.0.0.1:" + taken + "/nexus/");
                Port("an HTTP listener on a held port", Caught(delegate { http.Start(); }), taken);
                try { http.Close(); } catch (Exception) { }
                var second = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp);
                second.ExclusiveAddressUse = OperatingSystem.IsWindows();
                Port("a socket on a held port", Caught(delegate { second.Bind(new IPEndPoint(IPAddress.Loopback, taken)); }), taken);
                second.Dispose();
            }
            finally { holder.Stop(); }
            // Planted, so each one listeners throw is held whichever this
            // machine gives: Windows' two, Linux's and macOS's, and another
            // listen failure, which names its error and is not a port in use.
            foreach (int code in new[] { 32, 183, 98, 48 })
                Yes("HttpListenerException " + code + " is a port in use", Failure.Plain(new HttpListenerException(code), "port 1").StartsWith("another program on this PC is already using port 1", StringComparison.Ordinal));
            string other = Failure.Plain(new HttpListenerException(87), "port 1");
            Yes("HttpListenerException 87 is not a port in use, nor a file that did not start, and names its error (" + other + ")",
                other.IndexOf("already using", StringComparison.Ordinal) < 0 && other.IndexOf("could not start", StringComparison.Ordinal) < 0 &&
                other.IndexOf("port 1", StringComparison.Ordinal) >= 0 && other.IndexOf("87", StringComparison.Ordinal) >= 0);
            Yes("a socket that could not reach a server is still offline", Failure.Plain(new SocketException((int)SocketError.ConnectionRefused), "the server").IndexOf("could not be reached", StringComparison.Ordinal) >= 0);

            // The launcher's own sentence is already written for a person.
            var own = new Exception("This launcher's copy of records\\ui-gone.json is empty. Update the launcher.");
            Yes("the launcher's own sentence is said as written", Failure.Say("FailureTest", own) == own.Message);

            Console.WriteLine(passed + " passed, " + failed + " failed" + (skipped > 0 ? ", " + skipped + " skipped" : ""));
            return failed == 0 ? 0 : 1;
        }
    }
}
'@
$work = Join-Path ([IO.Path]::GetTempPath()) ('tw-4633-' + [Guid]::NewGuid().ToString('N'))
$result = 1
try {
    $exe = Build-LauncherCode -File $failure -Source $driver -Exe -Main 'Thornswood.FailureTest'
    $compiled = @(Invoke-LauncherExe $exe $work)
    $result = $LASTEXITCODE
    $compiled | ForEach-Object { Write-Host $_ }
} finally {
    if (Test-Path $work) { Remove-Item -LiteralPath $work -Recurse -Force }
}
# The compiled part ends on its own count; the whole harness ends on both parts'.
$part = [regex]::Match(($compiled -join "`n"), '(?m)^(\d+) passed, (\d+) failed(, \d+ skipped)?')
if ($part.Success) { $passed += [int]$part.Groups[1].Value; $failed += [int]$part.Groups[2].Value }
Write-Host ("$passed passed, $failed failed" + $part.Groups[3].Value)
if ($failed -gt 0) { exit 1 }
exit $result
