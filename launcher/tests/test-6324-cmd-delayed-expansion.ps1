<#
  test-6324-cmd-delayed-expansion.ps1

  The launcher hands deletes and restarts to .cmd files it writes: the
  uninstall's handover (Uninstall.Script), the dev build's removal
  (DevBuild.RemoveSelf), the restart after the game folder moves
  (ShellOwnGame.RestartLauncher) and the move's removal of the old launcher
  (launcher\move RemoveAfterExit). cmd starts with delayed expansion as the
  PC has it, and HKCU or HKLM\Software\Microsoft\Command Processor\
  DelayedExpansion set to 1 turns it on: then cmd reads !...! in a line as a
  variable and drops a lone !. Until #6324 the handover opened with a bare
  setlocal, which keeps that, so an install path with ! in it reached rmdir
  and del changed; the other three set nothing at all.

  This holds:
    1. CmdFile.Head, which every one of them begins with, turns delayed
       expansion off on its second line, before any line that names a path,
       and has no ! or % of its own
    2. each of the four writes CmdFile.Head and no head of its own, and every
       value it puts between quotes goes through CmdFile.Literal (#4683), bar
       a process id; no other .cs file in launcher\ writes a .cmd head, so a
       new script has one place to begin from; the move program compiles
       CmdFile.cs
    3. Uninstall.Script, built with the build's compiler, begins with
       CmdFile.Head
    4. on Windows, the handover script run by cmd with delayed expansion on
       (cmd /v:on, as the registry value turns it on) removes exactly the
       folder it was given, and leaves the folder cmd's expansion would have
       reached:
         - an install folder with one !, beside the same name without it
         - an install folder named !TW6324DECOY!, with that variable set to
           the name of a decoy folder beside it
       and, so the run is known to have had delayed expansion on, the same
       script with a bare setlocal in place of the head's misses the ! folder
       and removes the one without it, as the uninstall did before #6324

  Off Windows, part 4 says SKIP: a SKIP is not a pass. Read only apart from
  its own scratch folder, which it removes.
#>
[CmdletBinding()]
param([string]$Root)
$env:THORNSWOOD_HARNESS = '1'
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
if (-not $Root) { $Root = Split-Path -Parent (Split-Path -Parent $Here) }

. (Join-Path (Join-Path $Root 'tests') 'Launcher-Csc.ps1')   # the build's compiler and C# version (#2821)
. (Join-Path (Join-Path $Root 'tests') 'Windows.ps1')        # $OnWindows (#2957)

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host "$script:pass passed, $script:fail failed"
    exit $(if ($script:fail) { 1 } else { 0 })
}

$launcher = Join-Path $Root 'launcher'
$app = Join-Path $launcher 'app'
function Read([string]$path) { [IO.File]::ReadAllText($path) }

# From the start of the signature's line to the brace that closes it.
function Lift([string]$text, [string]$signature) {
    $at = $text.IndexOf($signature)
    if ($at -lt 0) { return $null }
    $lineStart = $text.LastIndexOf("`n", $at) + 1
    $open = $text.IndexOf('{', $at)
    $depth = 0
    for ($i = $open; $i -lt $text.Length; $i++) {
        if ($text[$i] -eq '{') { $depth++ }
        elseif ($text[$i] -eq '}') { $depth--; if ($depth -eq 0) { return $text.Substring($lineStart, $i + 1 - $lineStart) } }
    }
    return $null
}

# ---- 1. the head ----------------------------------------------------------------
$cmdFile = Join-Path $app 'CmdFile.cs'
Yes 'launcher\app\CmdFile.cs is there' (Test-Path -LiteralPath $cmdFile)
if (-not (Test-Path -LiteralPath $cmdFile)) { Done }
$cmdSrc = Read $cmdFile
$headMatch = [regex]::Match($cmdSrc, 'public const string Head = "((?:[^"\\]|\\.)*)";')
Yes 'CmdFile.Head is one string the code can be read for' $headMatch.Success
if (-not $headMatch.Success) { Done }
$headLines = @($headMatch.Groups[1].Value -split '\\r\\n' | Where-Object { $_ -ne '' })
Yes ('its first line is @echo off (' + ($headLines -join ' | ') + ')') ($headLines.Count -ge 2 -and $headLines[0] -eq '@echo off')
Yes 'its second line turns delayed expansion off: setlocal DisableDelayedExpansion' ($headLines.Count -ge 2 -and $headLines[1] -ceq 'setlocal DisableDelayedExpansion')
Yes 'and no line of it has a ! or a % that cmd could read' (@($headLines | Where-Object { $_.Contains('!') -or $_.Contains('%') }).Count -eq 0)

# ---- 2. every .cmd the launcher writes begins with it ------------------------------
$writers = @(
    @{ File = (Join-Path $app 'Uninstall.cs'); Sig = 'public static string Script(string[] targets, int waitFor, string note, string updateExe = null, string rootRecord = null, string appFolder = null)'; Name = 'Uninstall.Script' },
    @{ File = (Join-Path $app 'DevBuild.cs'); Sig = 'public static string RemoveSelf()'; Name = 'DevBuild.RemoveSelf' },
    @{ File = (Join-Path $app 'ShellOwnGame.cs'); Sig = 'static void RestartLauncher()'; Name = 'ShellOwnGame.RestartLauncher' },
    @{ File = (Join-Path (Join-Path $launcher 'move') 'Program.cs'); Sig = 'static void RemoveAfterExit(string launcherDir)'; Name = 'the move''s RemoveAfterExit' }
)
$bodies = @{}
foreach ($w in $writers) {
    $body = Lift (Read $w.File) $w.Sig
    Yes "$($w.Name) is there" ($null -ne $body)
    if ($null -eq $body) { continue }
    $bodies[$w.Name] = $body
    Yes "  and writes CmdFile.Head" ($body.Contains('CmdFile.Head'))
    Yes "  and no @echo off, chcp or setlocal of its own" (-not ($body -match '"@echo off|"chcp |"setlocal'))
    $exprs = @([regex]::Matches($body, '\\"" \+ (.+?) \+ "\\"') | ForEach-Object { $_.Groups[1].Value.Trim() } | Where-Object { $_ -notin @('waitFor', 'pid', 'me') })
    $raw = @($exprs | Where-Object { -not $_.StartsWith('CmdFile.Literal(') })
    Yes ("  and every value it puts between quotes ($($exprs.Count)) goes through CmdFile.Literal" + $(if ($raw.Count) { ' (not: ' + ($raw -join ', ') + ')' } else { '' })) ($exprs.Count -gt 0 -and $raw.Count -eq 0)
}

# Any other .cmd head in the launcher's code is a script that skipped CmdFile.
$others = @(Get-ChildItem -LiteralPath $launcher -Recurse -File -Filter '*.cs' |
    Where-Object { $_.FullName -notmatch '[\\/](obj|bin)[\\/]' -and $_.Name -ne 'CmdFile.cs' } |
    Where-Object { (Read $_.FullName) -match '"@echo off|"setlocal' } |
    ForEach-Object { $_.FullName.Substring($launcher.Length + 1) })
Yes ('no other file in launcher\ writes a .cmd head of its own' + $(if ($others.Count) { ' (' + ($others -join ', ') + ')' } else { '' })) ($others.Count -eq 0)
$moveProj = Read (Join-Path (Join-Path $launcher 'move') 'Move.csproj')
Yes 'the move program compiles the same CmdFile.cs' ($moveProj.Contains('<Compile Include="..\app\CmdFile.cs"'))

# ---- 3. the handover script, built ------------------------------------------------
$scriptSrc = Lift (Read (Join-Path $app 'Uninstall.cs')) $writers[0].Sig
if ($null -eq $scriptSrc) { Done }
$stub = "using System;`nusing System.IO;`nusing System.Text;`nnamespace Thornswood`n{`n" +
        "    static class Paths { public static string Root; }`n" +
        "    static class Uninstall`n    {`n" + $scriptSrc + "`n    }`n}`n"
$asm = $null
try { $asm = Add-LauncherType -Source $stub -File $cmdFile }
catch { Write-Host ('      ' + $_.Exception.Message) }
Yes 'Script compiles with the compiler the build runs' ($null -ne $asm)
if ($null -eq $asm) { Done }
$PathsT = $asm.GetType('Thornswood.Paths')
$U = $asm.GetType('Thornswood.Uninstall')
$head = [string]$asm.GetType('Thornswood.CmdFile').GetField('Head').GetValue($null)
function Build([string]$root, [string[]]$targets, [int]$pid_) {
    $PathsT.GetField('Root').SetValue($null, $root)
    return [string]$U.GetMethod('Script').Invoke($null, [object[]]@([string[]]$targets, $pid_, $null, $null, $null, $null))
}
$sample = Build ('D:\Games!\Thorns!wood') @('D:\Games!\Thorns!wood\Game') 1
Yes 'the script Script writes begins with CmdFile.Head' ($null -ne $sample -and $sample.StartsWith($head))
$firstBang = $sample.IndexOf('!')
Yes '  and the first ! in it comes after delayed expansion is off' ($firstBang -gt $sample.IndexOf('setlocal DisableDelayedExpansion'))

# ---- 4. cmd runs it, with delayed expansion on -------------------------------------
if (-not $OnWindows) {
    Write-Host 'SKIP  the script run by cmd with delayed expansion on: this is not Windows'
    Done
}
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('ts-6324-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $scratch | Out-Null
try {
    $cmdExe = Get-WindowsPath 'System32\cmd.exe'
    # A process that has exited, so the script's wait ends at once.
    $gone = Start-Process -FilePath $cmdExe -ArgumentList '/c', 'exit' -PassThru -WindowStyle Hidden
    $gone.WaitForExit()
    # /v:on is what DelayedExpansion = 1 in the registry gives every cmd.
    function Run([string]$text) {
        $file = Join-Path $scratch ('run-' + [Guid]::NewGuid().ToString('N') + '.cmd')
        [IO.File]::WriteAllText($file, $text, (New-Object System.Text.UTF8Encoding($false)))
        $p = Start-Process -FilePath $cmdExe -ArgumentList '/v:on', '/c', ('"' + $file + '"') -WorkingDirectory $scratch -PassThru -WindowStyle Hidden
        $p.WaitForExit()
    }
    function Put([string]$dir) { New-Item -ItemType Directory -Path $dir -Force | Out-Null; [IO.File]::WriteAllText((Join-Path $dir 'file.txt'), 'x') }
    function Has([string]$dir) { Test-Path -LiteralPath (Join-Path $dir 'file.txt') }

    # The run is only a check if cmd had delayed expansion on: the head
    # swapped for the bare setlocal the handover had before #6324 must miss.
    $old = Join-Path $scratch 'old'
    $rOld = Join-Path $old 'Thorns!wood'
    Put (Join-Path $rOld 'Game'); Put (Join-Path (Join-Path $old 'Thornswood') 'Game')
    $before = (Build $rOld @((Join-Path $rOld 'Game')) $gone.Id).Replace('setlocal DisableDelayedExpansion', 'setlocal')
    Run $before
    Yes 'cmd /v:on has delayed expansion on: a bare setlocal leaves the ! folder' (Has (Join-Path $rOld 'Game'))
    Yes '  and removes the one without the !, which the uninstall never checked' (-not (Has (Join-Path (Join-Path $old 'Thornswood') 'Game')))

    # One !: delayed expansion drops it, and Thorns!wood becomes Thornswood.
    $one = Join-Path $scratch 'one'
    $r1 = Join-Path $one 'Thorns!wood'
    Put (Join-Path $r1 'Game'); Put (Join-Path (Join-Path $one 'Thornswood') 'Game')
    Run (Build $r1 @((Join-Path $r1 'Game')) $gone.Id)
    Yes 'one !: the install''s Game folder is removed' (-not (Test-Path -LiteralPath (Join-Path $r1 'Game')))
    Yes '  and the folder of the same name without the ! is left' (Has (Join-Path (Join-Path $one 'Thornswood') 'Game'))

    # Two: !TW6324DECOY! is a variable, and cmd would read the decoy's name.
    $two = Join-Path $scratch 'two'
    $env:TW6324DECOY = 'decoy'
    try {
        $r2 = Join-Path $two '!TW6324DECOY!'
        Put (Join-Path $r2 'Game'); Put (Join-Path (Join-Path $two 'decoy') 'Game')
        Run (Build $r2 @((Join-Path $r2 'Game')) $gone.Id)
        Yes 'two !: the install''s Game folder is removed' (-not (Test-Path -LiteralPath (Join-Path $r2 'Game')))
        Yes '  and the folder the variable names is left' (Has (Join-Path (Join-Path $two 'decoy') 'Game'))
    }
    finally { Remove-Item Env:\TW6324DECOY -ErrorAction SilentlyContinue }
}
finally {
    Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
}
Done
