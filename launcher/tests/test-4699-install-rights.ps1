<#
  test-4699-install-rights.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4699-install-rights.ps1

  Issue #4699. Setup made the install folder, by default at the root of a
  drive, with the rights it inherits there, and a folder made at a drive root
  lets every signed-in account change the files in it. Another account on the
  same PC could swap a file the game or the launcher runs from Thornswood's
  folder. Now the folder setup makes lets in only the account that installs,
  the system and administrators, and a folder another account already owns is
  refused (launcher\app\InstallRights.cs).

  What it holds the launcher to:
    1. from the source: the install window makes the install folder with
       InstallRights.Make before Profile or its log, and stops with a next step
       when Make refuses; Fix's move (InstallMove) makes its new folder the
       same way and passes over a folder another account made.
    2. built, the real InstallRights.cs: a folder it makes, under a folder
       that is not there yet either, lets in only this account, the system and
       administrators, with full control passed down and nothing taken from
       the folder above, and a file made in it gets the same; a folder of this
       account's that is already there is taken and its rights left as they
       are; Windows' own folder, which TrustedInstaller owns, is refused and
       left as it is; and the owners it takes are this account, the system and
       administrators, never Users or another account.

  Windows only for 2, where folder rights are. Read only apart from its
  scratch folder and its build under out\harness. Nothing leaves this machine.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')   # the build's compiler and C# version (#498, #4823)
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Windows.ps1')        # $OnWindows (#2957)
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent (Split-Path -Parent $Here)
$App = Join-Path $Repo (Join-Path 'launcher' 'app')

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 } else { exit 0 }
}
function Read-App([string]$name) {
    $p = Join-Path $App $name
    if (-not (Test-Path -LiteralPath $p)) { return '' }
    return [IO.File]::ReadAllText($p).Replace("`r`n", "`n")
}

# ---- 1. from the source ------------------------------------------------------
$window = Read-App 'InstallWindow.cs'
$move = Read-App 'InstallMove.cs'
$rights = Read-App 'InstallRights.cs'
Yes 'launcher\app\InstallRights.cs is there' ($rights.Length -gt 0)

$work = $window.IndexOf('void Work(InstallChoice choice, DateTime acceptedAt)')
$make = $window.IndexOf('if (!InstallRights.Make(choice.Root))', [Math]::Max(0, $work))
$profileAt = $window.IndexOf('Directory.CreateDirectory(profile);', [Math]::Max(0, $work))
$logAt = $window.IndexOf('Paths.LogFile = Paths.LogFileFor(choice.Root);', [Math]::Max(0, $work))
Yes '1. the install window makes the install folder with InstallRights.Make before Profile and its log' (
    $work -ge 0 -and $make -gt $work -and $make -lt $profileAt -and $profileAt -lt $logAt)
$stop = if ($make -ge 0) { $window.Substring($make, [Math]::Min(400, $window.Length - $make)) } else { '' }
Yes '1. and a folder another account made stops the install with what to do next' (
    $stop -match 'throw new InstallStop\(choice\.Root \+ " was made by another account on this PC' -and $stop -match 'Close and reopen')

$run = $move.IndexOf('public static string Run(Config cfg, string to, Action<string> say)')
$moveMake = $move.IndexOf('if (!InstallRights.Make(to))', [Math]::Max(0, $run))
$copy = $move.IndexOf('CopyOver(from, to, say);', [Math]::Max(0, $run))
Yes '1. Fix''s move makes its new folder with InstallRights.Make before it copies anything into it' (
    $run -ge 0 -and $moveMake -gt $run -and $moveMake -lt $copy -and $move.IndexOf('Directory.CreateDirectory(to);') -lt 0)
Yes '1. and passes over an empty folder another account made' ($move -match 'if \(!InstallRights\.Ours\(dir\)\) return false;')

if ($rights.Length -eq 0) { Done }
if (-not $OnWindows) {
    Write-Host 'SKIP  2. folder rights are Windows'' own; this is not Windows'
    Done
}

# ---- 2. built --------------------------------------------------------------------
$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Security.AccessControl;
using System.Security.Principal;

namespace Thornswood
{
    static class RightsTest
    {
        static int fail;
        static void Yes(string what, bool ok)
        {
            if (ok) Console.WriteLine("PASS  " + what);
            else { fail++; Console.WriteLine("FAIL  " + what); }
        }

        static string Me { get { return WindowsIdentity.GetCurrent().User.Value; } }
        static readonly string[] Three = { "S-1-5-18", "S-1-5-32-544" };

        // Who the rules on a folder or file name, and whether any is inherited
        // or denies, and whether the rules from the folder above are shut out.
        static HashSet<string> Who(FileSystemSecurity acl, out bool inherited, out bool denies, out bool full)
        {
            var who = new HashSet<string>();
            inherited = denies = false;
            full = true;
            foreach (FileSystemAccessRule r in acl.GetAccessRules(true, true, typeof(SecurityIdentifier)))
            {
                who.Add(r.IdentityReference.Value);
                if (r.IsInherited) inherited = true;
                if (r.AccessControlType == AccessControlType.Deny) denies = true;
                if ((r.FileSystemRights & FileSystemRights.FullControl) != FileSystemRights.FullControl) full = false;
            }
            return who;
        }

        static bool OnlyOurs(HashSet<string> who)
        {
            var want = new HashSet<string>(Three) { Me };
            return who.SetEquals(want);
        }

        static int Main(string[] args)
        {
            string work = args[0];
            bool inherited, denies, full;

            // A folder it makes, under a folder that is not there yet either.
            string root = Path.Combine(work, "Drive", "Thornswood");
            Yes("2. a new folder is made and taken", InstallRights.Make(root) && Directory.Exists(root));
            DirectorySecurity made = new DirectoryInfo(root).GetAccessControl();
            HashSet<string> who = Who(made, out inherited, out denies, out full);
            Yes("2. it takes nothing from the folder above", made.AreAccessRulesProtected && !inherited);
            Yes("2. it lets in this account, the system and administrators, and nobody else (" + string.Join(", ", who) + ")", OnlyOurs(who));
            Yes("2. each with full control and nothing denied", full && !denies);
            bool down = true;
            foreach (FileSystemAccessRule r in made.GetAccessRules(true, true, typeof(SecurityIdentifier)))
                if (r.InheritanceFlags != (InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit) || r.PropagationFlags != PropagationFlags.None) down = false;
            Yes("2. and passes them down to every folder and file in it", down);
            Yes("2. this account owns it", InstallRights.Ours(root));

            string file = Path.Combine(root, "Profile", "launcher.log");
            Directory.CreateDirectory(Path.GetDirectoryName(file));
            File.WriteAllText(file, "x");
            HashSet<string> fileWho = Who(new FileInfo(file).GetAccessControl(), out inherited, out denies, out full);
            Yes("2. a file made in it lets in only the same three (" + string.Join(", ", fileWho) + ")", OnlyOurs(fileWho) && !denies);

            // A folder of this account's that is already there.
            string mine = Path.Combine(work, "Mine");
            Directory.CreateDirectory(mine);
            string before = new DirectoryInfo(mine).GetAccessControl().GetSecurityDescriptorSddlForm(AccessControlSections.Access);
            Yes("2. a folder of this account's that is already there is taken", InstallRights.Make(mine));
            Yes("2. and its rights are left as they were",
                new DirectoryInfo(mine).GetAccessControl().GetSecurityDescriptorSddlForm(AccessControlSections.Access) == before);

            // Windows' own folder: TrustedInstaller owns it.
            string windows = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
            string winBefore = new DirectoryInfo(windows).GetAccessControl().GetSecurityDescriptorSddlForm(AccessControlSections.Access | AccessControlSections.Owner);
            Yes("2. a folder another account owns (" + windows + ", TrustedInstaller's) is refused", !InstallRights.Make(windows) && !InstallRights.Ours(windows));
            Yes("2. and left as it is",
                new DirectoryInfo(windows).GetAccessControl().GetSecurityDescriptorSddlForm(AccessControlSections.Access | AccessControlSections.Owner) == winBefore);

            // The owners it takes.
            var me = WindowsIdentity.GetCurrent().User;
            Yes("2. owned by this account: taken", InstallRights.OwnedBy(me, me));
            Yes("2. owned by the system: taken", InstallRights.OwnedBy(new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null), me));
            Yes("2. owned by administrators: taken", InstallRights.OwnedBy(new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null), me));
            Yes("2. owned by Users: refused", !InstallRights.OwnedBy(new SecurityIdentifier(WellKnownSidType.BuiltinUsersSid, null), me));
            Yes("2. owned by another account: refused", !InstallRights.OwnedBy(new SecurityIdentifier("S-1-5-21-1000000000-2000000000-3000000000-1001"), me));
            Yes("2. no owner read: refused", !InstallRights.OwnedBy(null, me));

            Console.WriteLine();
            return fail == 0 ? 0 : 1;
        }
    }
}
'@

$exe = $null
try { $exe = Build-LauncherCode -Exe -Main 'Thornswood.RightsTest' -Source $driver -File (Join-Path $App 'InstallRights.cs') }
catch { ($_.Exception.Message -split "`n") | Where-Object { $_ -match 'error' } | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" } }
Yes 'InstallRights.cs builds the way the project builds' ($null -ne $exe)
if (-not $exe) { Done }

$scratch = Join-Path ([IO.Path]::GetTempPath()) ('ts-4699-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $scratch | Out-Null
try {
    foreach ($line in @(Invoke-LauncherExe $exe $scratch | ForEach-Object { "$_" })) {
        if ($line -like 'PASS  *') { $script:pass++; Write-Host $line }
        elseif ($line -like 'FAIL  *') { $script:fail++; Write-Host $line }
        elseif ($line.Trim().Length -gt 0) { Write-Host $line }
    }
    Yes 'the built checks finished' ($LASTEXITCODE -eq 0)
}
finally {
    Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
}
Done
