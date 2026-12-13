<#
  test-discord-folder-first.ps1

      pwsh -NoProfile -File .\launcher\tests\test-discord-folder-first.ps1

  An install outside C:\Thornswood said Not linked at every start, so the
  person pressed Connect Discord again each time (a tester whose Fix moved
  Thornswood to D: on 29 Nov had to twice). Discord.Folder started as
  C:\Thornswood\Profile and was set to the install's Profile only when the
  window was bound, but since #5960 the settings fetch before the window
  (YourSettings.TakeLauncher) asks Discord.Linked first. That read found no
  ticket in a folder that was not the install's and kept the empty answer
  for the whole session.

  Proves, on the real Discord.cs, that nothing is read or kept before the
  folder is set, that the ticket in the folder set afterwards is the one
  read, and that setting another folder drops what was read from the last.
  Reads Shell.cs for the order: the folder is set straight after Paths.Init
  and before the settings fetch, and nowhere else. Compiles with the stand-ins
  test-discord-ticket-runout.ps1 uses, with the .NET SDK the launcher builds
  with. Writes only under its own temp folder.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')   # the .NET SDK the launcher builds with (#498, #4823)
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent (Split-Path -Parent $Here)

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

$app = [IO.Path]::Combine($Repo, 'launcher', 'app')
$shell = Get-Content -LiteralPath (Join-Path $app 'Shell.cs') -Raw
$discord = Get-Content -LiteralPath (Join-Path $app 'Discord.cs') -Raw
$init = $shell.IndexOf('Paths.Init(root);')
$set = $shell.IndexOf('Discord.Folder = Paths.ProfileDir;')
$take = $shell.IndexOf('YourSettings.TakeLauncher(')
Yes 'Shell.Run sets Discord.Folder after Paths.Init' ($init -ge 0 -and $set -gt $init)
Yes 'and before the settings fetch asks whether this copy is linked' ($take -gt $set)
Yes 'and sets it nowhere else' ([regex]::Matches($shell, 'Discord\.Folder\s*=').Count -eq 1)
Yes 'Discord.cs names no folder of its own to read before it is told' (-not $discord.Contains('Folder = @"'))

Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet)
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('discord-folder-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$cs = @(
'using System;',
'using System.IO;',
'',
'namespace Thornswood',
'{',
'    static class Paths',
'    {',
'        public static string Game = "";',
'        public static string LogFile = "";',
'    }',
'',
'    public class Config { }',
'    public class Check',
'    {',
'        public bool Ok;',
'        public string Name = "";',
'        public string Detail = "";',
'    }',
'    static class Checks',
'    {',
'        public static Check[] All(Config c) { return new Check[0]; }',
'    }',
'',
'    static class AutoJoin { public static int GetProfileId() { return 0; } }',
'    static class Updater { public static string Version = ""; }',
'    static class Files { public static string SkseLogDir = ""; }',
'    // Since #2380 the crash log line finds its snapshot by CrashDump.Beside.',
'    // CrashDump.cs needs Enforce and a full Config, so its rule is stood in',
'    // for here, as test-log-upload.ps1 does (test-crash-snapshot.ps1 holds the real one).',
'    // Since #2319 the check in and the session logs also ask it which snapshots it holds; none here.',
'    static class CrashDump',
'    {',
'        public static string Beside(string l) { string d = Path.ChangeExtension(l, ".dmp"); return File.Exists(d) ? d : null; }',
'        public static string HeldSessions() { return ""; }',
'        public static void NoteLookedAt(string csv) { }',
'        public static void Remember(string crashLog, string session) { }',
'    }',
'    public class Issue',
'    {',
'        public string Text = "";',
'        public bool Blocking;',
'        public bool Absent;',
'        public string Plugin = "";',
'        public long WantSize;',
'        public uint WantCrc;',
'        public int WantIndex;',
'    }',
'    static class Verify { public static Issue[] Run() { return new Issue[0]; } }',
'',
'    static class Driver',
'    {',
'        static int fail;',
'        static void Yes(string what, bool cond)',
'        {',
'            if (cond) { Console.WriteLine("PASS  " + what); }',
'            else { Console.WriteLine("FAIL  " + what); fail++; }',
'        }',
'',
'        static string Ticket(long endMs)',
'        {',
'            string json = "{\"d\":\"123456789012345678\",\"n\":\"x\",\"x\":" + endMs + "}";',
'            string b = Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(json)).TrimEnd((char)61).Replace((char)43, (char)45).Replace((char)47, (char)95);',
'            return "tk1." + b + ".sig";',
'        }',
'',
'        static int Main(string[] args)',
'        {',
'            string empty = args[0], linked = args[1];',
'            long now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();',
'            File.WriteAllText(Path.Combine(linked, "discord.txt"), Ticket(now + 86400000L));',
'            File.WriteAllText(Path.Combine(linked, "discord-name.txt"), "Somebody");',
'',
'            // Asked before the folder is known, as the settings fetch did.',
'            Yes("before the folder is set, this copy is not linked yet", !Discord.Linked && Discord.Ticket == null);',
'            Yes("and has no name or picture yet", Discord.Name == "" && Discord.Avatar == "");',
'            Discord.Folder = linked;',
'            Yes("once the folder is set, the ticket in it is read: linked", Discord.Linked);',
'            Yes("with the name kept beside it", Discord.Name == "Somebody");',
'',
'            // A folder with no ticket, then the install''s own: the empty read is dropped.',
'            Discord.Folder = empty;',
'            Yes("a folder with no ticket in it is not linked", !Discord.Linked && Discord.Name == "");',
'            Discord.Folder = linked;',
'            Yes("setting the folder again drops what was read from the last one", Discord.Linked && Discord.Name == "Somebody");',
'            return fail == 0 ? 0 : 1;',
'        }',
'    }',
'}'
)
$exe = $null
try { $exe = Build-LauncherCode -Exe -Source (($cs -join "`r`n") + "`r`n") -File (Join-Path $app 'Discord.cs'), (Join-Path $app 'Secrets.cs'), (Join-Path $app 'Swallow.cs'), (Join-Path $app 'Failure.cs'), (Join-Path $app 'Http.cs'), (Join-Path $app 'ServerReach.cs'), (Join-Path $app 'WholeFile.cs') }
catch { ($_.Exception.Message -split "`n") | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" } }
Yes 'Discord.cs compiles under the .NET SDK the launcher builds with' ($null -ne $exe)
if (-not $exe) { Done }

$empty = Join-Path $tmp 'Empty'
$linked = Join-Path $tmp 'Linked'
New-Item -ItemType Directory -Force -Path $empty, $linked | Out-Null
Invoke-LauncherExe $exe $empty $linked | ForEach-Object { Write-Host $_ }
Yes 'the driver agrees: the ticket is read from the folder set, never before it' ($LASTEXITCODE -eq 0)

try { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction Stop } catch { }
Done
