<#
  #6168: a file the signature check cannot open never shows Windows' words.

  1. Signature.cs, compiled on its own the way the publish scripts and the
     deploy agent compile it, given a file that is not there: its sentence
     says only that the file could not be opened, never the exception's
     Message, and it hands the exception back.
  2. SignatureSaid.cs, the launcher's side, compiled with Signature.cs,
     Failure.cs and a stand-in Swallow, given the same file: the sentence is
     Failure's (the file named, never Windows' words), and the whole
     exception goes to launcher.log (Swallow.Note) once.
  3. Read from the source: every check in launcher/app asks through
     SignatureSaid, and the scripts and programs that compile Signature.cs
     outside the launcher (Assert-PublishSigned.ps1, Install-DeployAgent.ps1,
     the deploy agent) log the reason. The move program sends the original
     exception through its existing Failure.Why handler (#8399).

  A file that is not there fails at the open on any machine, before Windows'
  signature check is asked, so all of it runs everywhere. Never starts the
  launcher; writes only a temp folder; sends nothing.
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
function Text([string]$rel) { [IO.File]::ReadAllText((Join-Path $root $rel)).Replace("`r`n", "`n") }

# ---- 3. the source --------------------------------------------------------------
$sig = Text 'launcher/app/Signature.cs'
Yes 'Signature.cs puts no exception''s Message in a sentence it returns' ($sig -notmatch '\b\w+\.Message\b')
Yes 'Signature.Refusal hands back the exception that stopped the open' (
    $sig.Contains('const string Unopened = "could not be opened to check its signature.";') -and
    ([regex]::Matches($sig, 'catch \([\w.]+ ex\) \{ unopened = ex; return Unopened; \}')).Count -eq 5)
$direct = @(Get-ChildItem -LiteralPath $app -Filter '*.cs' -File | Where-Object {
    $_.Name -ne 'SignatureSaid.cs' -and (([IO.File]::ReadAllText($_.FullName) -replace '(?m)//.*$', '') -match '\bSignature\.Refusal\s*\(') } | ForEach-Object { $_.Name })
Yes ('every check in launcher/app asks through SignatureSaid (' + ($(if ($direct.Count) { $direct -join ', ' } else { 'none ask Signature.Refusal itself' })) + ')') ($direct.Count -eq 0)
Yes '  each program in an update package' ((Text 'launcher/app/VeloPackage.cs').Contains('SignatureSaid.Refusal(tmp, expectedSigner, name, out signerSaid)'))
Yes '  Velopack''s Update.exe' ((Text 'launcher/app/VeloUpdate.cs').Contains('SignatureSaid.Refusal(updateExe, ExpectedSigner, "Update.exe", out exeSaid)'))
Yes '  each release record''s catalog' ((Text 'launcher/app/VeloRecord.cs').Contains('SignatureSaid.Refusal(catPath, Updater.ExpectedSigner, "the catalog of " + tag, out signedSaid)'))
Yes 'the Ship root builds SignatureSaid.cs with the Velo files' ((Text 'scripts/release/ShipRoot/ShipRoot.csproj').Contains('<Compile Include="$(ThornswoodApp)SignatureSaid.cs" />'))
$assert = Text 'scripts/release/Assert-PublishSigned.ps1'
Yes 'Assert-PublishSigned takes the exception and its Ship log still says it' (
    $assert.Contains('$t::Refusal($Path, $ExpectedSigner, [ref]$said, [ref]$unopened)') -and
    $assert.Contains("if (`$why -and `$unopened) { `$why = `$why.TrimEnd('.') + ': ' + `$unopened.Message }"))
$install = Text 'scripts/deploy/Install-DeployAgent.ps1'
Yes 'Install-DeployAgent takes the exception and still says it' (
    $install.Contains('`$t::Refusal(`$f, ''$signer'', [ref]`$said, [ref]`$unopened)') -and
    $install.Contains('if (`$why -and `$unopened) { `$why = `$why.TrimEnd(''.'') + '': '' + `$unopened.Message }'))
$agent = Text 'tools/DeployAgent/ReleaseFetch.cs'
Yes 'the deploy agent takes the exception and its log still says it' (
    $agent.Contains('Thornswood.Signature.Refusal(path, signer, out var said, out var unopened)') -and
    $agent.Contains('if (!string.IsNullOrEmpty(why) && unopened != null) why = why.TrimEnd(''.'') + ": " + unopened.Message;'))
$move = Text 'launcher/move/Program.cs'
Yes 'the move program keeps the refusal and sends an open error to its usual handler' (
    $move.Contains('Signature.Refusal(setup, ExpectedSigner, out said, out unopened)') -and
    $move.Contains('throw unopened ?? new Exception(') -and
    $move.Contains('Failure.Why("the move to the new launcher", ex, what)') -and
    -not $move.Contains('unopened.Message'))

# ---- 1 and 2, compiled ----------------------------------------------------------
$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
namespace Thornswood
{
    static class Swallow
    {
        public static readonly List<Exception> Noted = new List<Exception>();
        public static void Note(string where, Exception e) { Noted.Add(e); }
    }
    public static class SignatureUnopenedTest
    {
        static int failed, passed;
        static void Yes(string name, bool ok)
        {
            Console.WriteLine((ok ? "PASS " : "FAIL ") + name);
            if (ok) passed++; else failed++;
        }
        public static int Main(string[] args)
        {
            string gone = Path.Combine(args[0], "no-such-folder", "Update.exe");

            string said;
            Exception unopened;
            string why = Signature.Refusal(gone, "Thornswood", out said, out unopened);
            Console.WriteLine("      Signature.Refusal says: " + why);
            Yes("1. Signature.Refusal hands back the exception that stopped the open", unopened != null);
            Yes("1. its sentence says the file could not be opened, and no more", why == "could not be opened to check its signature.");
            Yes("1. its sentence never carries Windows' words", unopened == null || why.IndexOf(unopened.Message, StringComparison.Ordinal) < 0);
            Yes("1. nothing is said as passed", said == "");

            Swallow.Noted.Clear();
            string launcher = SignatureSaid.Refusal(gone, "Thornswood", "Update.exe", out said);
            Console.WriteLine("      the launcher says: " + launcher);
            Yes("2. the launcher says it could not be opened, and why", launcher.StartsWith("could not be opened to check its signature: ", StringComparison.Ordinal));
            Yes("2. in Failure's words, naming the file", launcher.IndexOf("Update.exe is not there", StringComparison.Ordinal) >= 0);
            Yes("2. never in Windows' words", unopened == null || launcher.IndexOf(unopened.Message, StringComparison.Ordinal) < 0);
            Yes("2. the whole exception goes to launcher.log once", Swallow.Noted.Count == 1 && Swallow.Noted[0] is IOException);
            Yes("2. the sentence ends once", launcher.EndsWith(".", StringComparison.Ordinal) && !launcher.EndsWith("..", StringComparison.Ordinal));

            Console.WriteLine(passed + " passed, " + failed + " failed");
            return failed == 0 ? 0 : 1;
        }
    }
}
'@
$work = Join-Path ([IO.Path]::GetTempPath()) ('tw-6168-' + [Guid]::NewGuid().ToString('N'))
$result = 1
try {
    New-Item -ItemType Directory -Path $work | Out-Null
    $exe = Build-LauncherCode -File (Join-Path $app 'Signature.cs'), (Join-Path $app 'SignatureSaid.cs'), (Join-Path $app 'Failure.cs') -Source $driver -Exe -Main 'Thornswood.SignatureUnopenedTest'
    $compiled = @(Invoke-LauncherExe $exe $work)
    $result = $LASTEXITCODE
    $compiled | ForEach-Object { Write-Host $_ }
} finally {
    if (Test-Path $work) { Remove-Item -LiteralPath $work -Recurse -Force }
}
# The compiled part ends on its own count; the whole harness ends on both parts'.
$part = [regex]::Match(($compiled -join "`n"), '(?m)^(\d+) passed, (\d+) failed')
if ($part.Success) { $passed += [int]$part.Groups[1].Value; $failed += [int]$part.Groups[2].Value }
Write-Host "$passed passed, $failed failed"
if ($failed -gt 0) { exit 1 }
exit $result
