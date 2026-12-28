<#
  test-10708-two-launchers.ps1

      pwsh -NoProfile -File .\launcher\tests\test-10708-two-launchers.ps1

  Two Thornswood launchers on one PC leave each other's shortcuts and
  uninstall entry alone (#10708).

  Icons.Ensure made a shortcut named for its channel over any file of that
  name, so of two dev launchers the last one started had "Thornswood Dev.lnk".
  And the uninstall of either ended in Velopack's own, which deletes the
  Windows entry named for the app id, the same in every Thornswood launcher,
  without reading whose it is.

  WHAT THIS RUNS. The shipped Icons.cs and Register.cs, and the methods of
  Uninstall.cs that choose what the handover script does, built with the .NET
  SDK the launcher builds with. Three things are swapped in the copies built:
  the Uninstall key for a scratch key, and the running program's path, twice,
  for the stand-in launcher's. The Desktop, Start menu and taskbar folders are
  scratch folders handed to the methods Ensure, OutOfDate and Drop do their
  work in. No launcher is started, Velopack's Update.exe is never run, and
  nothing on the real Desktop, Start menu or Uninstall key is written.

    1. By text: the public methods work through the ones run here.
    2. Which folder the script may delete, and what the script says.
    Windows only, since shortcuts and the registry are:
    3. One install: its shortcuts are made, kept through an update, follow a
       moved folder, and replace one to Velopack's starter, as before.
    4. A second launcher starts: the first's shortcuts and pin are byte for
       byte as they were, and the second has its own. Neither changes the
       other's on later starts, nor does Scan report them.
    5. Either one uninstalled: only its own shortcuts and entries go.
    6. The faults put back: copies without each guard fail 4 and 5.
  Off Windows 3 to 6 print SKIP, which is not a pass.
#>
[CmdletBinding()]
param([string]$Repo)

$ErrorActionPreference = 'Stop'
$tests = Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests'
. (Join-Path $tests 'Launcher-Csc.ps1')
. (Join-Path $tests 'Windows.ps1')
if (-not $Repo) { $Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot) }

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond, [string]$why = '') {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host ("FAIL  $what" + $(if ($why) { ' | ' + $why } else { '' })) }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail -gt 0) { exit 1 }
    exit 0
}

$App = Join-Path (Join-Path $Repo 'launcher') 'app'
function Read([string]$name) { [IO.File]::ReadAllText((Join-Path $App $name)).Replace("`r", '') }
$icons = Read 'Icons.cs'
$register = Read 'Register.cs'
$uninstall = Read 'Uninstall.cs'

# From the start of the signature's line to the brace that closes it.
function Lift([string]$text, [string]$signature) {
    $at = $text.IndexOf($signature)
    if ($at -lt 0) { return '' }
    $lineStart = $text.LastIndexOf("`n", $at) + 1
    $depth = 0
    for ($i = $text.IndexOf('{', $at); $i -lt $text.Length; $i++) {
        if ($text[$i] -eq '{') { $depth++ }
        elseif ($text[$i] -eq '}') { $depth--; if ($depth -eq 0) { return $text.Substring($lineStart, $i + 1 - $lineStart) } }
    }
    return ''
}
# One swap, which has to be there to make.
function Swap([string]$text, [string]$from, [string]$to) {
    if (-not $text.Contains($from)) { throw "not in the code any more: $from" }
    $text.Replace($from, $to)
}

# ---- 1. by text --------------------------------------------------------------------
Yes '1. Ensure works in the real places, for the running launcher' ($icons.Contains('return Ensure(force, Places(), LauncherExe, true);'))
Yes '1. OutOfDate and Drop too' ($icons.Contains('return OutOfDate(Places(), LauncherExe);') -and $icons.Contains('return Drop(exe, Everywhere());'))
$parts = @('static string AppUninstaller()', 'static string AppFolder()', 'public static string FencedAppFolder(string root, string exe)', 'static bool EntryIsAnothers()',
    'public static string Script(string[] targets, int waitFor, string note, string updateExe = null, string rootRecord = null, string appFolder = null)')
$lifted = @($parts | ForEach-Object { Lift $uninstall $_ })
Yes '1. Uninstall.cs has the methods that choose what the script does' (@($lifted | Where-Object { -not $_ }).Count -eq 0)
$finish = Lift $uninstall 'public static string Finish('
Yes '1. Finish gives the script what they choose' ($finish -match '(?s)string folder = appToo \? AppFolder\(\) : null;.*Script\(.*appToo \? AppUninstaller\(\) : null, InstallPlace\.RecordFile, folder\);')
if ($script:fail) { Done }

# ---- the build -----------------------------------------------------------------------
if (-not (Test-Path -LiteralPath $LauncherDotnet)) {
    Write-Host 'SKIP  2 to 6, built and run: the .NET SDK the launcher builds with is not on this machine'
    Done
}
$tag = [Guid]::NewGuid().ToString('N').Substring(0, 8)
$top = 'Software\Thornswood-test-10708-' + $tag
$under = $top + '\Uninstall'

$stand = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using Microsoft.Win32;

namespace Thornswood
{
    static class Paths { public static string Root = "", LauncherDir = "", ProfileDir = ""; }
    static class Swallow { public static void Note(string where, Exception e) { } }
    public class Config { public string BuildName = "Thornswood Dev"; public string SiteUrl = ""; }
    static class Velo
    {
        public static bool Installed = true;
        public class Where { public string AppId = "Thornswood"; public string UpdateExePath = ""; public string RootAppDir = ""; }
        public static Where Locator = new Where();
    }

    public static class Stand
    {
        public static string Exe = "";
        const BindingFlags Hidden = BindingFlags.NonPublic | BindingFlags.Static;

        /// <summary>From here on, the launcher in home is the one running.</summary>
        public static void Be(string home)
        {
            Paths.Root = Path.Combine(home, "root");
            Paths.LauncherDir = Path.Combine(Paths.Root, "Launcher");
            Paths.ProfileDir = Path.Combine(Paths.Root, "Profile");
            Velo.Locator.RootAppDir = Path.Combine(home, "app");
            Velo.Locator.UpdateExePath = Path.Combine(home, "app", "Update.exe");
            Exe = Path.Combine(home, "app", "current", "Thornswood.exe");
            Icons.BuildName = "Thornswood Dev";
        }
        public static void UpdateExe(string at) { Velo.Locator.UpdateExePath = at; }

        // The kinds of place Icons.Places gives, in its order.
        static object Spots(string desktop, string menu, string pins)
        {
            Type place = typeof(Icons).GetNestedType("Place", BindingFlags.NonPublic);
            var l = (System.Collections.IList)Activator.CreateInstance(typeof(List<>).MakeGenericType(place));
            l.Add(Activator.CreateInstance(place, desktop, true));
            l.Add(Activator.CreateInstance(place, Paths.Root, true));
            l.Add(Activator.CreateInstance(place, pins, false));
            l.Add(Activator.CreateInstance(place, menu, false, true));
            return l;
        }
        static object Call(string name, params object[] with)
        {
            foreach (MethodInfo m in typeof(Icons).GetMethods(Hidden))
                if (m.Name == name && m.GetParameters().Length == with.Length) return m.Invoke(null, with);
            throw new MissingMethodException(name);
        }
        public static int Start(string desktop, string menu, string pins) { return (int)Call("Ensure", false, Spots(desktop, menu, pins), Exe, false); }
        public static string[] Scan(string desktop, string menu, string pins) { return ((List<string>)Call("OutOfDate", Spots(desktop, menu, pins), Exe)).ToArray(); }
        public static int Drop(string[] dirs) { return (int)Call("Drop", Exe, new List<string>(dirs)); }
        public static string Link(string lnk, string exe) { return InstallShortcut.Make(lnk, exe); }
        public static string Runs(string lnk) { var a = new object[] { lnk, null }; return (bool)Call("TargetOf", a) ? (string)a[1] : ""; }

        public static string NameIn(string place) { return (string)Call("NameIn", place, Exe) ?? "(none)"; }

        public static string Register_(string under) { return Register.Ensure(Registry.CurrentUser, under, new Config(), Paths.Root, Exe, Path.Combine(Paths.Root, "no-temp")); }
        public static bool Forget() { return Register.Forget(); }
    }

    static class Uninstall
    {
LIFTED
        public static string Runs() { return AppUninstaller(); }
        public static string Deletes() { return AppFolder(); }
    }
}
'@

$iconsRun = Swap $icons 'get { return Environment.ProcessPath; }' 'get { return Stand.Exe; }'
$registerRun = Swap $register 'const string Root = @"Software\Microsoft\Windows\CurrentVersion\Uninstall";' ('const string Root = @"' + $under + '";')
$body = Swap ($lifted -join "`n") 'Environment.ProcessPath' 'Stand.Exe'
$beside = @('InstallShortcut.cs', 'Failure.cs', 'WholeFile.cs', 'CmdFile.cs' | ForEach-Object { Join-Path $App $_ })
function Build([string]$i, [string]$u) {
    $uses = "using System;`nusing System.IO;`nusing System.Text;`n"
    $asm = Add-LauncherType -Source $i, $registerRun, ($uses + $stand.Replace("using System;`n", '').Replace("using System.IO;`n", '').Replace('LIFTED', $u)) -File $beside
    [pscustomobject]@{ S = $asm.GetType('Thornswood.Stand'); U = $asm.GetType('Thornswood.Uninstall') }
}
$it = $null
try { $it = Build $iconsRun $body }
catch { ($_.Exception.Message -split "`n") | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" } }
Yes 'the shipped code builds with the stand-ins' ($null -ne $it)
if (-not $it) { Done }
# Invoke takes no value PowerShell has wrapped, so each goes in bare.
function Un($built, [string]$method, [object[]]$with = @()) {
    $bare = [object[]]::new($with.Count)
    for ($i = 0; $i -lt $with.Count; $i++) { $bare[$i] = if ($null -eq $with[$i]) { $null } elseif ($with[$i] -is [array]) { , [string[]]$with[$i] } else { $with[$i].PSObject.BaseObject } }
    $built.U.GetMethod($method).Invoke($null, $bare)
}

# ---- 2. what the script may delete, and what it says --------------------------------
# A real root of its own, not under temp, where Register writes no entry.
$work = Join-Path $Repo (Join-Path 'out' (Join-Path 'harness' ('10708-' + $tag)))
$sep = [IO.Path]::DirectorySeparatorChar
$appA = Join-Path $work (Join-Path 'x' 'app')
Yes '2. the folder above the running launcher''s current folder may go' ((Un $it 'FencedAppFolder' @($appA, ($appA + $sep + 'current' + $sep + 'Thornswood.exe'))) -ceq $appA)
$no = @(
    @($appA, ($appA + $sep + 'Thornswood.exe')), @($work, ($appA + $sep + 'current' + $sep + 'Thornswood.exe')),
    @($appA, ($appA + '2' + $sep + 'current' + $sep + 'Thornswood.exe')), @('', ($appA + $sep + 'current' + $sep + 'Thornswood.exe')),
    @([IO.Path]::GetPathRoot($work), ([IO.Path]::GetPathRoot($work) + 'current' + $sep + 'Thornswood.exe')))
Yes '2. no other folder may: not one above it, beside it, a whole drive or none' (@($no | Where-Object { $null -ne (Un $it 'FencedAppFolder' $_) }).Count -eq 0)
$it.S::Be((Join-Path $work 'x'))
$with = [string](Un $it 'Script' @([string[]]@(), 1, $null, ($appA + $sep + 'Update.exe'), $null, $null))
$without = [string](Un $it 'Script' @([string[]]@(), 1, $null, $null, $null, $appA))
Yes '2. told to run Velopack''s uninstall, the script deletes no launcher folder itself' ($with.Contains('--uninstall --silent') -and -not $with.Contains('rmdir /s /q "' + $appA))
Yes '2. told to delete the folder, it runs no Velopack uninstall' ($without.Contains('rmdir /s /q "' + $appA + '"') -and -not $without.Contains('--uninstall'))

if (-not $OnWindows) {
    Write-Host 'SKIP  3 to 6: shortcuts are the shell''s and the entries are in the registry, which only Windows has'
    Done
}

# ---- 3 to 6, on Windows ----------------------------------------------------------------
$hk = [Microsoft.Win32.Registry]::CurrentUser
$cmdExe = Get-WindowsPath 'System32\cmd.exe'
$desk = Join-Path $work 'Desktop'; $menu = Join-Path $work 'Programs'; $pins = Join-Path $work 'TaskBar'
$dirs = [string[]]@($desk, $menu, $pins)

# A stand-in install: a real program under the launcher's name, never run,
# since the shell may refuse a shortcut to one that is not a program.
function New-Install([string]$name) {
    $dir = Join-Path $work $name
    foreach ($d in 'app\current', 'root\Profile') { $null = New-Item -ItemType Directory -Force -Path (Join-Path $dir $d) }
    foreach ($f in 'app\current\Thornswood.exe', 'app\Thornswood.exe', 'app\Update.exe') { Copy-Item -LiteralPath $cmdExe -Destination (Join-Path $dir $f) }
    $dir
}
function Clear-All {
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
    $hk.DeleteSubKeyTree($top, $false)
    $null = New-Item -ItemType Directory -Force -Path $dirs
}
function Exe([string]$dir) { Join-Path $dir 'app\current\Thornswood.exe' }
function Start-It($b, [string]$dir) { $b.S::Be($dir); $b.S::Start($desk, $menu, $pins) }
function Scan-It($b, [string]$dir) { $b.S::Be($dir); @($b.S::Scan($desk, $menu, $pins)) }
# What is in the three folders: each name and what it runs.
function Shown($b) {
    (@(foreach ($d in $dirs) { Get-ChildItem -LiteralPath $d -File | Sort-Object Name | ForEach-Object {
        (Split-Path -Leaf $d) + '\' + $_.Name + ' = ' + $b.S::Runs($_.FullName).Replace($work + '\', '') } }) -join '; ')
}
function Bytes([string]$f) { if (Test-Path -LiteralPath $f) { (Get-FileHash -LiteralPath $f).Hash } else { 'none' } }
function Set-Entry([string]$program) {
    $k = $hk.CreateSubKey($under + '\Thornswood')
    try { $k.SetValue('UninstallString', '"' + $program + '" --uninstall'); $k.SetValue('InstallLocation', (Split-Path -Parent $program)) } finally { $k.Dispose() }
}
function Get-Entry { $k = $hk.OpenSubKey($under + '\Thornswood'); if (-not $k) { return '' }; try { [string]$k.GetValue('UninstallString') } finally { $k.Dispose() } }
$plain = 'Thornswood Dev.lnk'; $second = 'Thornswood Dev (2).lnk'
$one = { param($n) "Desktop\$plain = $n\app\current\Thornswood.exe; Programs\$plain = $n\app\current\Thornswood.exe" }

try {
    # ---- 3. one install ---------------------------------------------------------------
    Clear-All
    $a = New-Install 'A'
    $null = Start-It $it $a
    Yes '3. one install: a shortcut on the Desktop and in the Start menu, under the plain name' ((Shown $it) -ceq (& $one 'A')) (Shown $it)
    Yes '3. its next start changes nothing' ((Start-It $it $a) -eq 0)
    $f = [IO.File]::OpenWrite((Exe $a)); try { $null = $f.Seek(0, 'End'); $f.WriteByte(0) } finally { $f.Dispose() }
    $n = Start-It $it $a
    # Three with the one in the install folder.
    Yes '3. after an update each is redrawn, with the same names and nothing beside them' ($n -eq 3 -and (Shown $it) -ceq (& $one 'A')) "$n, $(Shown $it)"
    $moved = Join-Path $work 'Moved'
    Move-Item -LiteralPath $a -Destination $moved
    $null = Start-It $it $moved
    Yes '3. from a moved folder both run the launcher where it is now, with nothing beside them' ((Shown $it) -ceq (& $one 'Moved')) (Shown $it)
    Clear-All
    $a = New-Install 'A'
    $null = $it.S::Link((Join-Path $desk $plain), (Join-Path $a 'app\Thornswood.exe'))
    $null = Start-It $it $a
    Yes '3. a shortcut to its own starter, beside current, is replaced as before' ((Shown $it) -ceq (& $one 'A')) (Shown $it)
    $null = $it.S::Link((Join-Path $desk 'Old name.lnk'), (Exe $a))
    $null = Start-It $it $a
    Yes '3. a leftover under an old name goes when the right one is beside it' ((Shown $it) -ceq (& $one 'A')) (Shown $it)
    Remove-Item -LiteralPath (Join-Path $desk $plain)
    [IO.File]::WriteAllBytes((Join-Path $desk $plain), [byte[]]@())
    $null = Start-It $it $a
    Yes '3. an empty file under its name is written over' ((Shown $it) -ceq (& $one 'A')) (Shown $it)

    [IO.File]::WriteAllBytes((Join-Path $desk $plain), [byte[]]::new(200))
    $null = Start-It $it $a
    Yes '3. so is a longer file that is no shortcut' ((Shown $it) -ceq (& $one 'A')) (Shown $it)

    # ---- 4. a second launcher -----------------------------------------------------------
    function Two($b) {
        Clear-All
        $script:a = New-Install 'A'; $script:b2 = New-Install 'B'
        $null = Start-It $b $script:a
        $null = $b.S::Link((Join-Path $pins $plain), (Exe $script:a))
        $null = Start-It $b $script:a
    }
    function First-Kept { (@($dirs | ForEach-Object { Bytes (Join-Path $_ $plain) }) -join '|') }
    Two $it
    $before = First-Kept
    $null = Start-It $it $b2
    Yes '4. a second launcher started: the first one''s shortcuts and pin are byte for byte as they were' ((First-Kept) -ceq $before) (Shown $it)
    $both = "Desktop\$second = B\app\current\Thornswood.exe; Desktop\$plain = A\app\current\Thornswood.exe; " +
        "Programs\$second = B\app\current\Thornswood.exe; Programs\$plain = A\app\current\Thornswood.exe; TaskBar\$plain = A\app\current\Thornswood.exe"
    Yes '4. and it has its own beside them' (((Shown $it) -split '; ' | Sort-Object) -join '; ' -ceq (($both -split '; ' | Sort-Object) -join '; ')) (Shown $it)
    $was = Shown $it
    $n = (Start-It $it $a) + (Start-It $it $b2) + (Start-It $it $a)
    Yes '4. started in turn after that, neither changes anything' ($n -eq 0 -and (Shown $it) -ceq $was) "$n, $(Shown $it)"
    $off = @(Scan-It $it $a) + @(Scan-It $it $b2)
    Yes '4. and Scan finds nothing out of date for either' ($off.Count -eq 0) ($off -join '; ')
    $other = Join-Path $desk $second
    Remove-Item -LiteralPath $other; Remove-Item -LiteralPath (Join-Path $desk $plain)
    $null = $it.S::Link((Join-Path $desk $plain), $cmdExe)
    $kept = Bytes (Join-Path $desk $plain)
    $null = Start-It $it $b2
    Yes '4. a shortcut of that name to another program altogether is left too' ((Bytes (Join-Path $desk $plain)) -ceq $kept -and $it.S::Runs($other) -ceq (Exe $b2)) (Shown $it)

    # One that cannot be read, held open here, may be anybody's.
    Two $it
    $before = First-Kept
    $held = [IO.File]::Open((Join-Path $desk $plain), 'Open', 'Read', 'None')
    try {
        $it.S::Be($b2)
        $named = $it.S::NameIn($desk)
        $null = Start-It $it $b2
    } finally { $held.Dispose() }
    Yes '4. while the first one''s cannot be read, the second takes no name there' ($named -ceq '(none)') $named
    Yes '4. and leaves it as it was, with none made beside it' ((First-Kept) -ceq $before -and -not (Test-Path -LiteralPath (Join-Path $desk $second))) (Shown $it)
    $null = Start-It $it $b2
    Yes '4. its next start, able to read it, makes its own' ($it.S::Runs((Join-Path $desk $second)) -ceq (Exe $b2) -and (First-Kept) -ceq $before) (Shown $it)

    # ---- 5. either one uninstalled --------------------------------------------------------
    function Entries($b) { foreach ($d in $a, $b2) { $b.S::Be($d); $b.S::Register_($under) } }
    # The uninstall's part on Windows, as Uninstall.Begin and Finish do it, with
    # the script run. What Velopack's own would do is said, not run.
    function Remove-It($b, [string]$dir) {
        $b.S::Be($dir)
        $gone = $b.S::Drop($dirs)
        $null = $b.S::Forget()
        $folder = Un $b 'Deletes'; $runs = Un $b 'Runs'
        if ($null -eq $runs) {
            $ended = Start-Process -FilePath $cmdExe -ArgumentList '/c', 'exit' -PassThru -WindowStyle Hidden
            $ended.WaitForExit()
            $file = Join-Path $work 'handover.cmd'
            [IO.File]::WriteAllText($file, [string](Un $b 'Script' @([string[]]@(), $ended.Id, $null, $null, $null, $folder)), [Text.UTF8Encoding]::new($false))
            $p = Start-Process -FilePath $cmdExe -ArgumentList '/c', ('"' + $file + '"') -WorkingDirectory $work -PassThru -WindowStyle Hidden
            $p.WaitForExit()
        }
        [pscustomobject]@{ Shortcuts = $gone; Runs = [string]$runs; Folder = [string]$folder }
    }
    Two $it
    $null = Start-It $it $b2
    $keys = @(Entries $it)
    Set-Entry (Join-Path $a 'app\Update.exe')
    $entry = Get-Entry; $before = First-Kept
    $did = Remove-It $it $b2
    Yes '5. the second uninstalled: its two shortcuts go' ($did.Shortcuts -eq 2 -and (Shown $it) -notmatch 'B\\app') "$($did.Shortcuts), $(Shown $it)"
    Yes '5. the first one''s shortcuts and pin are byte for byte as they were' ((First-Kept) -ceq $before) (Shown $it)
    Yes '5. Velopack''s uninstall is not run, and its entry still names the first' ($did.Runs -ceq '' -and (Get-Entry) -ceq $entry -and $entry) "$($did.Runs) | $(Get-Entry)"
    Yes '5. the second''s launcher folder is gone and the first''s is whole' (-not (Test-Path -LiteralPath (Join-Path $b2 'app')) -and (Test-Path -LiteralPath (Exe $a)) -and (Test-Path -LiteralPath (Join-Path $a 'app\Update.exe')))
    $left = $hk.OpenSubKey($under); $names = @($left.GetSubKeyNames()); $left.Dispose()
    Yes '5. of Thornswood''s own entries only the second''s went' ($keys.Count -eq 2 -and $names -contains $keys[0] -and $names -notcontains $keys[1]) ($names -join ', ')

    Two $it
    $null = Start-It $it $b2
    $keys = @(Entries $it)
    Set-Entry (Join-Path $a 'app\Update.exe')
    $theirs = (Bytes (Join-Path $desk $second)) + (Bytes (Join-Path $menu $second))
    $did = Remove-It $it $a
    Yes '5. the first uninstalled: its shortcuts and pin go, the second''s stay byte for byte' ($did.Shortcuts -eq 3 -and ((Bytes (Join-Path $desk $second)) + (Bytes (Join-Path $menu $second))) -ceq $theirs) "$($did.Shortcuts), $(Shown $it)"
    Yes '5. the entry is its own, so Velopack''s uninstall runs as before and the script deletes no folder' ($did.Runs -ceq (Join-Path $a 'app\Update.exe') -and $did.Folder -ceq '') "$($did.Runs) | $($did.Folder)"
    $left = $hk.OpenSubKey($under); $names = @($left.GetSubKeyNames()); $left.Dispose()
    Yes '5. of Thornswood''s own entries only the first''s went' ($names -notcontains $keys[0] -and $names -contains $keys[1]) ($names -join ', ')
    Remove-Item -LiteralPath $a -Recurse -Force
    $null = Start-It $it $b2
    Yes '5. the second''s next start takes the plain name on the Desktop, free now' ($it.S::Runs((Join-Path $desk $plain)) -ceq (Exe $b2) -and -not (Test-Path -LiteralPath (Join-Path $desk $second))) (Shown $it)

    # What one install's uninstall reads.
    $it.S::Be($b2)
    $mine = Join-Path $b2 'app\Update.exe'
    $hk.DeleteSubKeyTree($under + '\Thornswood', $false)
    Yes '5. with no entry, Velopack''s uninstall runs as before' ((Un $it 'Runs') -ceq $mine -and $null -eq (Un $it 'Deletes'))
    Set-Entry (Join-Path $work 'Was here\app\Update.exe')
    Yes '5. with the entry a moved install left, it runs as before' ((Un $it 'Runs') -ceq $mine -and $null -eq (Un $it 'Deletes'))
    Set-Entry $mine.ToUpperInvariant()
    Yes '5. with its own entry in other capitals, it runs as before' ((Un $it 'Runs') -ceq $mine -and $null -eq (Un $it 'Deletes'))
    $out = @(68..90 | ForEach-Object { [string][char]$_ + ':\' } | Where-Object { -not (Test-Path -LiteralPath $_) })[0]
    if ($out) {
        Set-Entry ($out + 'Thornswood\Update.exe')
        Yes "5. with an entry on a drive that is out ($out), it does not" ($null -eq (Un $it 'Runs') -and (Un $it 'Deletes') -ceq (Join-Path $b2 'app'))
    } else { Write-Host 'SKIP  5. an entry on a drive that is out: every letter from D to Z is in use here' }
    Set-Entry $mine
    $a = New-Install 'A'
    $it.S::UpdateExe((Join-Path $a 'app\Update.exe'))
    Yes '5. given an Update.exe in another folder, it does not run that one' ($null -eq (Un $it 'Runs') -and (Un $it 'Deletes') -ceq (Join-Path $b2 'app'))

    # ---- 6. the faults put back ------------------------------------------------------------
    $bad = Build (Swap $iconsRun 'for (int n = 2; RunsAnother(Path.Combine(place, name), exe); n++)' 'for (int n = 2; n < 2; n++)') `
        (Swap $body 'string.IsNullOrEmpty(exe) || EntryIsAnothers() ? null : exe' 'string.IsNullOrEmpty(exe) ? null : exe')
    Two $bad
    $before = First-Kept
    $null = Start-It $bad $b2
    Yes '6. without the name check, the second start takes the first one''s shortcut, and 4 sees it' ((First-Kept) -cne $before -and $bad.S::Runs((Join-Path $desk $plain)) -ceq (Exe $b2)) (Shown $bad)
    Set-Entry (Join-Path $a 'app\Update.exe')
    $bad.S::Be($b2)
    Yes '6. without the entry check, the second''s uninstall runs Velopack''s, and 5 sees it' ((Un $bad 'Runs') -ceq (Join-Path $b2 'app\Update.exe'))
}
finally {
    $hk.DeleteSubKeyTree($top, $false)
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
}
Yes 'the scratch key and folder are gone afterwards' ($null -eq $hk.OpenSubKey($top) -and -not (Test-Path -LiteralPath $work))

Done
