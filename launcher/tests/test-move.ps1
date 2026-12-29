<#
  test-move.ps1

      pwsh -NoProfile -File .\launcher\tests\test-move.ps1

  The old launcher moves itself to the new one (2 Nov 2026). Patrick: "is
  there not a way to from the current launchers people have have it update to
  the new one or install the new one and delete the old". A launcher from
  before Velopack takes launcher\move as its last update (the site names it
  in the old feed, site\lib\feed.js feedMove; merge-release.yml builds, signs
  and publishes it beside each channel's Setup.exe), and it installs the new
  launcher for the install's channel, hands it the install's folder, and
  removes the old launcher's folder.

  Checks:
    - launcher\move builds as it is, with the .NET SDK the launcher builds with.
    - Its Channel() reads config.json the way the old launcher did: "dev" in
      Channel or UpdateBranch is dev, anything else or no file is main.
    - Its signer is the launcher's own Updater.ExpectedSigner, read from
      Updater.cs at its build and read back out of the built program.
    - Its steps run in the order Program.cs gives: the swap script's .old goes
      first, the download is held to the signature before the handover is
      written or anything runs, the handover is written before the setup
      runs, and the old folder goes last, from a cmd that is not in it.
    - The new launcher takes the handover only on its first start after
      Velopack's setup, before the install window would ask, and only a
      folder with config.json in it.
    - merge-release.yml builds and signs it once and puts it beside each
      channel's Setup.exe under the names the site looks for.
    - A step that fails says why in the launcher's own plain words
      (launcher\app\Failure.cs, compiled in), never the exception's Message
      (#8399): its Said(), run from the built program with the exceptions
      Windows and WebClient really throw, names the file or the thing and
      says what to do next, its own sentences pass as written, and the whole
      exception goes to Profile\launcher.log, which the box names only when
      it was written.

  Builds under out\harness\ (which git ignores) and deletes its own folder.
#>
$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')   # the build's SDK and settings
$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}
function Before([string]$text, [string]$a, [string]$b) {
    $i = $text.IndexOf($a); $j = $text.IndexOf($b)
    return ($i -ge 0 -and $j -ge 0 -and $i -lt $j)
}

$repo = $launcherRepo
$program = Get-Content -LiteralPath (Join-Path $repo 'launcher\move\Program.cs') -Raw
$main = $program.Substring($program.IndexOf('static int Main('))
$main = $main.Substring(0, $main.IndexOf('public static string Channel('))
$updater = Get-Content -LiteralPath (Join-Path $repo 'launcher\app\Updater.cs') -Raw
$place = Get-Content -LiteralPath (Join-Path $repo 'launcher\app\InstallPlace.cs') -Raw
$shell = Get-Content -LiteralPath (Join-Path $repo 'launcher\app\Shell.cs') -Raw
. ([IO.Path]::Combine($PSScriptRoot, '..', '..', 'tests', 'Merge-Release-Text.ps1'))
$wf = Get-MergeReleaseText

# ---- the build, and Channel() as the old launcher read it
Yes ('the .NET SDK the launcher builds with is on this machine (' + $LauncherDotnet + ')') (Test-Path -LiteralPath $LauncherDotnet)
if (Test-Path -LiteralPath $LauncherDotnet) {
    $work = Join-Path $repo (Join-Path 'out' (Join-Path 'harness' ('move-' + [Guid]::NewGuid().ToString('N').Substring(0, 12))))
    $null = New-Item -ItemType Directory -Force -Path $work
    try {
        $sep = [IO.Path]::DirectorySeparatorChar
        $bin = Join-Path $work 'bin'
        $proj = Join-Path $repo (Join-Path 'launcher' (Join-Path 'move' 'Move.csproj'))
        $said = & $LauncherDotnet build $proj -c Release ('-p:OutDir=' + $bin + $sep) ('-p:BaseIntermediateOutputPath=' + (Join-Path $work 'obj') + $sep) ('-p:BaseOutputPath=' + (Join-Path $work 'out') + $sep) '-p:EnableSourceControlManagerQueries=false' -nologo -v:q '-clp:NoSummary;ErrorsOnly' --disable-build-servers 2>&1 | Out-String
        $exe = Join-Path $bin 'Thornswood.exe'
        $built = ($LASTEXITCODE -eq 0 -and (Test-Path -LiteralPath $exe))
        if (-not $built) { Write-Host ('      ' + $said.Trim()) }
        Yes 'the move program builds as it is' $built
        if ($built) {
            # Channel() is plain file and Regex work, which this PowerShell's
            # .NET runs from the .NET Framework build as it is.
            $move = [Reflection.Assembly]::LoadFile($exe).GetType('Thornswood.Move', $true)
            $channel = $move.GetMethod('Channel')
            $cfgDir = Join-Path $work 'cfg'
            $null = New-Item -ItemType Directory -Force -Path $cfgDir
            $cases = @(
                @('{"Channel": "dev"}', 'dev', 'Channel dev'),
                @('{"UpdateBranch":"DEV","Channel":""}', 'dev', 'UpdateBranch DEV'),
                @('{"Channel": "main"}', 'main', 'Channel main'),
                @('{"UpdateBranch": "main"}', 'main', 'UpdateBranch main'),
                @('{}', 'main', 'neither field')
            )
            $i = 0
            foreach ($c in $cases) {
                $f = Join-Path $cfgDir ("config-$i.json"); $i++
                Set-Content -LiteralPath $f -Value $c[0] -NoNewline
                Yes ("Channel() reads " + $c[2] + " as " + $c[1]) ($channel.Invoke($null, [object[]]@([string]$f)) -eq $c[1])
            }
            Yes 'Channel() reads no config.json as main' ($channel.Invoke($null, [object[]]@([string](Join-Path $cfgDir "none.json"))) -eq "main")
            # The signer it holds, read back out of the built program: Move.csproj
            # takes it from Updater.cs, the one file that writes the name.
            $theirs = [regex]::Match((Get-Content -LiteralPath (Join-Path $repo 'launcher\app\Updater.cs') -Raw), 'public const string ExpectedSigner = "([^"]+)"').Groups[1].Value
            $field = $move.GetField('ExpectedSigner', [Reflection.BindingFlags]'NonPublic, Static')
            $mine = if ($field) { [string]$field.GetRawConstantValue() } else { '' }
            Yes 'the move program holds the download to the launcher''s own signer, read from Updater.cs at its build' ($mine.Length -gt 0 -and $mine -eq $theirs)

            # What the box says when a step fails (#8399), from the built
            # program's Said() and its Swallow, with a scratch install's log.
            $said = $move.GetMethod('Said')
            $swallow = [Reflection.Assembly]::LoadFile($exe).GetType('Thornswood.Swallow', $true)
            $logField = $swallow.GetField('LogFile')
            $writtenField = $swallow.GetField('Written')
            $install = Join-Path $work 'install'
            $log = Join-Path (Join-Path $install 'Profile') 'launcher.log'
            $null = New-Item -ItemType Directory -Force -Path (Split-Path $log -Parent)
            $logField.SetValue($null, $log)
            $gone = Join-Path $install 'Thornswood-moved-from.txt'
            $cases = @(
                @{ Name = 'a file not there'; What = $null; Ex = (New-Object IO.FileNotFoundException ("Could not find file '" + $gone + "'."), $gone); Words = @(($gone + ' is not there')) },
                @{ Name = 'a folder not there'; What = $null; Ex = (New-Object IO.DirectoryNotFoundException ("Could not find a part of the path '" + $gone + "'.")); Words = @(($gone + ' is not there')) },
                @{ Name = 'a setup Windows would not start'; What = "the new launcher's setup"; Ex = (New-Object ComponentModel.Win32Exception 5); Words = @("Windows refused the launcher access to the new launcher's setup") },
                @{ Name = 'a setup antivirus took away'; What = "the new launcher's setup"; Ex = (New-Object ComponentModel.Win32Exception 2); Words = @("The new launcher's setup is not there") },
                @{ Name = 'no network'; What = $null; Ex = (New-Object Net.WebException ("The remote name could not be resolved: 'thornswood.net'"), ([Net.WebExceptionStatus]::NameResolutionFailure)); Words = @('The server could not be reached') },
                @{ Name = 'a download the drive had no room for'; What = $null; Ex = (New-Object Net.WebException ('An exception occurred during a WebClient request.', (& { $e = New-Object IO.IOException ("There is not enough space on the disk. : '" + $gone + "'"); $e.HResult = [int]0x80070070; $e }))); Words = @(('The drive ' + $gone + ' is on is full')) }
            )
            foreach ($c in $cases) {
                $text = [string]$said.Invoke($null, [object[]]@(([Exception]$c.Ex.psobject.BaseObject), $c.What))
                Write-Host ('      ' + $c.Name + ': ' + ($text -replace "`n", ' | '))
                $windows = @($c.Ex.Message)
                if ($c.Ex.InnerException) { $windows += $c.Ex.InnerException.Message }
                $own = $true
                foreach ($w in $windows) { if ($text.Contains($w)) { $own = $false } }
                Yes ('the box for ' + $c.Name + ' carries no exception''s Message') $own
                $named = $true
                foreach ($w in $c.Words) { if (-not $text.Contains($w)) { $named = $false } }
                Yes ('the box for ' + $c.Name + ' says what it was in plain words') $named
                Yes ('the box for ' + $c.Name + ' says what to do next') ($text.Contains('Start Thornswood again to try once more, or install the new launcher from thornswood.net/downloads.'))
                $logged = [IO.File]::ReadAllText($log)
                Yes ('the whole exception for ' + $c.Name + ' goes to Profile\launcher.log, and the box names it') ($logged.Contains($c.Ex.ToString()) -and [bool]$writtenField.GetValue($null) -and $text.Contains($log))
            }
            $ours = "The new launcher's setup ended with code 1603, so it may not have installed."
            $text = [string]$said.Invoke($null, [object[]]@(([Exception](New-Object Exception $ours).psobject.BaseObject), "the new launcher's setup"))
            Yes 'the move program''s own sentence is said as written' ($text.Contains($ours))
            # An install with no Profile folder: nothing is made, and the box
            # does not point at a log that is not there.
            $logField.SetValue($null, (Join-Path (Join-Path (Join-Path $work 'no-install') 'Profile') 'launcher.log'))
            $text = [string]$said.Invoke($null, [object[]]@(([Exception](New-Object IO.FileNotFoundException ("Could not find file '" + $gone + "'."), $gone).psobject.BaseObject), $null))
            Yes 'with no Profile folder the box names no log, and no folder is made' (-not [bool]$writtenField.GetValue($null) -and -not $text.Contains('launcher.log') -and -not (Test-Path -LiteralPath (Join-Path $work 'no-install')))
        }
    } finally {
        Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
    }
}

# ---- what a failure says (#8399): Failure's words, never a Message
$moveProj = Get-Content -LiteralPath (Join-Path $repo 'launcher\move\Move.csproj') -Raw
Yes 'the move program compiles the launcher''s own Failure.cs' ($moveProj.Contains('<Compile Include="..\app\Failure.cs"'))
Yes 'its message box shows Said(), and Said() asks Failure' ($main.Contains('MessageBox.Show(Said(ex, what)') -and $program.Contains('Failure.Why('))
Yes 'no line of the move program reads an exception''s Message' (-not [regex]::IsMatch($program, '\.Message\b'))

# ---- the signer and the order of the steps
Yes 'the move program writes no signer name of its own' (-not [regex]::IsMatch($program, 'ExpectedSigner = "'))
Yes 'its build reads the signer from Updater.cs' ((Get-Content -LiteralPath (Join-Path $repo 'launcher\move\Move.csproj') -Raw).Contains("'app', 'Updater.cs'"))
Yes 'it is the launcher''s own signature check, the same file' ($program.Length -gt 0 -and (Get-Content -LiteralPath (Join-Path $repo 'launcher\move\Move.csproj') -Raw).Contains('<Compile Include="..\app\Signature.cs"'))
Yes 'the swap script''s .old goes before anything else' (Before $main 'ClearOld(exe + ".old")' 'string local =')
Yes 'the setup is held to the signature before the handover is written' (Before $main 'Signature.Refusal(setup, ExpectedSigner' 'Thornswood-moved-from.txt')
Yes 'a setup that fails the signature is deleted and nothing runs' ([regex]::IsMatch($main, 'if \(why\.Length > 0\)\s*\{\s*TryDelete\(setup\);\s*throw'))
Yes 'the handover is written before the setup runs' (Before $main 'Thornswood-moved-from.txt' 'Process.Start(run)')
Yes 'the setup it downloads is the site''s link for the channel' ($main.Contains('"https://thornswood.net/file/" + name') -and $main.Contains('channel == "dev" ? "Thornswood-Dev-Setup.exe" : "Thornswood-Setup.exe"'))
Yes 'a setup that ends with a failure stops the move before the old folder goes' ($main.IndexOf('p.ExitCode != 0') -gt 0 -and $main.LastIndexOf('RemoveAfterExit(launcherDir);') -gt $main.IndexOf('p.ExitCode != 0'))
Yes 'the setup and the new launcher are started outside the old folder' ($main.Contains('run.WorkingDirectory = Path.GetTempPath();') -and $main.Contains('start.WorkingDirectory = Path.GetDirectoryName(newExe);'))
Yes 'the cmd that removes the old folder runs from the temp folder and waits for this one to end' ($program.Contains('psi.WorkingDirectory = Path.GetTempPath();') -and $program.Contains('tasklist /fi \"PID eq " + me'))
Yes 'a launcher already installed for the account is started, not installed over' (Before $main 'install-root.txt' 'Download(')
Yes 'the handover file is the one the new launcher reads' ($place.Contains('"Thornswood-moved-from.txt"') -and $main.Contains('"Thornswood-moved-from.txt"'))

# ---- the new launcher's half
Yes 'the new launcher takes the handover only on a Velopack first start with nothing recorded or given' ($shell.Contains('if (recorded == null && root == null && Velo.Installed && !askedToUninstall) recorded = InstallPlace.TakeHandover();'))
Yes 'it takes the handover before the install window would ask' (Before $shell 'recorded = InstallPlace.TakeHandover();' 'RunSetup(new InstallWindow(), RunLauncher);')
Yes 'the handover is removed only after the install folder is saved' (Before $place 'Record(root);' 'File.Delete(f);')
Yes 'only a full folder path with config.json is adopted' ($place.Contains('if (!File.Exists(Path.Combine(root, "config.json"))) return null;') -and $place.Contains('Path.IsPathFullyQualified(root)'))

# Run the real handover and record methods with paths in a scratch folder.
$handoverMethod = [regex]::Match($place, '(?ms)^        public static string TakeHandover\(\)\r?\n.*?^        \}')
$recordEntry = [regex]::Match($place, '(?m)^        public static void Record\(string root\) => Record\(root, RecordFile\);')
$recordWriter = [regex]::Match($place, '(?ms)^        internal static void Record\(string root, string file\)\r?\n.*?^        \}')
$foundMethods = $handoverMethod.Success -and $recordEntry.Success -and $recordWriter.Success
Yes 'the handover and record methods are found' $foundMethods
if (Test-Path -LiteralPath $LauncherDotnet) {
    if ($foundMethods) {
        $source = @'
using System.IO;
using System.Text;
public static class MoveHandoverProbe
{
    public static string HandoverFile { get; set; }
    public static string RecordFile { get; set; }
__METHODS__
}
'@
        $methods = @($handoverMethod.Value, $recordEntry.Value, $recordWriter.Value)
        $probe = (Add-LauncherType -Source ($source.Replace('__METHODS__', ($methods -join "`n")))).GetType('MoveHandoverProbe', $true)
        $work = Join-Path ([IO.Path]::GetTempPath()) ('move-handover-' + [Guid]::NewGuid().ToString('N'))
        $root = Join-Path $work 'old-install'
        $handover = Join-Path $work 'handover.txt'
        $record = Join-Path $work 'install-root.txt'
        try {
            $null = [IO.Directory]::CreateDirectory($root)
            [IO.File]::WriteAllText((Join-Path $root 'config.json'), '{}')
            [IO.File]::WriteAllText($handover, $root)
            $probe::HandoverFile = $handover
            $probe::RecordFile = Join-Path (Join-Path $work 'missing-parent') 'install-root.txt'
            $failed = $false
            try { $null = $probe::TakeHandover() }
            catch { if ($_.Exception.GetBaseException() -isnot [IO.DirectoryNotFoundException]) { throw }; $failed = $true }
            Yes 'a failed save leaves the handover intact' ($failed -and [IO.File]::Exists($handover) -and [IO.File]::ReadAllText($handover) -ceq $root)
            # Use a fresh handover for the independent success case.
            [IO.File]::WriteAllText($handover, $root)
            $probe::RecordFile = $record
            Yes 'a successful save returns and records the old folder' ($probe::TakeHandover() -ceq $root -and [IO.File]::ReadAllText($record).Trim() -ceq $root)
            Yes 'a successful save consumes the handover' (-not [IO.File]::Exists($handover) -and $null -eq $probe::TakeHandover())
        } finally {
            if ([IO.Directory]::Exists($work)) { [IO.Directory]::Delete($work, $true) }
        }
    }
}

# ---- the release
Yes 'merge-release.yml builds the move program and signs it' ($wf.Contains('dotnet build launcher\move\Move.csproj') -and (Before $wf 'dotnet build launcher\move\Move.csproj' './scripts/release/Sign-OnRunner.ps1 -Path $moveExe'))
Yes 'it goes beside dev''s Setup.exe as Thornswood-Dev-Move.exe and main''s as Thornswood-Move.exe' ($wf.Contains("'Thornswood-Dev-Move.exe' } else { 'Thornswood-Move.exe' }") -and (Before $wf '$files += Get-Item -LiteralPath $download' '$files += Get-Item -LiteralPath $move'))
$feed = Get-Content -LiteralPath (Join-Path $repo 'site\lib\feed.js') -Raw
Yes 'the site looks for the same names' ($feed.Contains("move: 'Thornswood-Move.exe'") -and $feed.Contains("move: 'Thornswood-Dev-Move.exe'"))

Write-Host ''
Write-Host "$($script:pass) passed, $($script:fail) failed"
if ($script:fail -gt 0) { exit 1 }
exit 0
