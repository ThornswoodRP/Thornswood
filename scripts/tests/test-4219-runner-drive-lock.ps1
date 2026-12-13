<#
  test-4219-runner-drive-lock.ps1

      pwsh -NoProfile -File .\scripts\tests\test-4219-runner-drive-lock.ps1

  #4219. New-RunnerDrive.ps1 took Users, Everyone and Creator Owner off the
  drive's root without checking it, then said the root was locked. icacls
  run with /C exits 0 even when it could not change a path ("Failed
  processing 1 files"), so its exit code could not have told either. The
  script now reads each lock back and says locked only when the rules there
  are the ones it meant.

  This lifts the read-back out of the script and holds:
    1. rules that are just the ones meant give no gap; a Users, Everyone or
       Creator Owner rule left, an inherited one, or a meant one missing,
       each gives a gap naming it;
    2. the script says each "is locked" only after the read-back of that
       lock found no gap, and no icacls answer is thrown away;
    3. on Windows, the script's own folder lock and root lock run on a
       folder under ProgramData read back clean, one with Users still
       there names it, and a path that is not there is not taken as
       locked although icacls exits 0.
  Reads only, apart from scratch folders it removes; nothing leaves this
  machine.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path (Join-Path $Repo 'tests') 'Windows.ps1')   # $OnWindows (#2957)
$script = [IO.Path]::Combine($Repo, 'scripts', 'deploy', 'New-RunnerDrive.ps1')

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

$src = [IO.File]::ReadAllText($script)
$ast = [System.Management.Automation.Language.Parser]::ParseInput($src, [ref]$null, [ref]$null)
$lifted = $true
foreach ($v in '$FolderLock', '$RootLock') {
    $a = $ast.Find({ param($n) $n -is [System.Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq $v }, $true)
    if ($a) { . ([scriptblock]::Create($a.Extent.Text)) } else { $lifted = $false }
}
foreach ($name in 'Get-RuleLines', 'Get-LockGaps', 'Test-Lock') {
    $fn = $ast.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true)
    if ($fn) { . ([scriptblock]::Create($fn.Extent.Text)) } else { $lifted = $false }
}
Yes 'the script says which rules each lock means and has its read-back' $lifted
if (-not $lifted) { Write-Host ''; Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail); exit 1 }

# ---- 1. the read-back on rules made up here -------------------------------
function Rule([string]$sid, [string]$rights, [string]$inh = 'ContainerInherit, ObjectInherit', [string]$prop = 'None', [bool]$inherited = $false) {
    [pscustomobject]@{ IdentityReference = $sid; AccessControlType = 'Allow'; FileSystemRights = $rights; InheritanceFlags = $inh; PropagationFlags = $prop; IsInherited = $inherited }
}
$sys = Rule 'S-1-5-18' 'FullControl'
$adm = Rule 'S-1-5-32-544' 'FullControl'
$auth = Rule 'S-1-5-11' 'ReadAndExecute, Synchronize' 'None'
Yes 'the folder''s two meant rules give no gap' (@(Get-LockGaps (Get-RuleLines @($sys, $adm)) $FolderLock).Count -eq 0)
Yes 'the root''s three meant rules give no gap' (@(Get-LockGaps (Get-RuleLines @($auth, $sys, $adm)) $RootLock).Count -eq 0)
$g = @(Get-LockGaps (Get-RuleLines @($auth, $sys, $adm, (Rule 'S-1-5-32-545' 'CreateDirectories' 'ContainerInherit'))) $RootLock)
Yes 'Users left on the root is named as staying' ($g.Count -eq 1 -and $g[0] -eq 'stays: S-1-5-32-545 Allow CreateDirectories ContainerInherit/None')
$g = @(Get-LockGaps (Get-RuleLines @($auth, $sys, $adm, (Rule 'S-1-1-0' 'ReadAndExecute, Synchronize' 'None'), (Rule 'S-1-3-0' '268435456' 'ContainerInherit, ObjectInherit' 'InheritOnly'))) $RootLock)
Yes 'Everyone and Creator Owner left are each named' ($g.Count -eq 2 -and ($g -join '|') -match 'stays: S-1-1-0 ' -and ($g -join '|') -match 'stays: S-1-3-0 ')
$g = @(Get-LockGaps (Get-RuleLines @($sys, $adm, (Rule 'S-1-5-32-545' 'ReadAndExecute, Synchronize' 'ContainerInherit, ObjectInherit' 'None' $true))) $FolderLock)
Yes 'an inherited rule left on the folder is named, as inherited' ($g.Count -eq 1 -and $g[0] -match '^stays: S-1-5-32-545 .* inherited$')
$g = @(Get-LockGaps (Get-RuleLines @($sys)) $FolderLock)
Yes 'Administrators missing is named' ($g.Count -eq 1 -and $g[0] -eq 'missing: S-1-5-32-544 Allow FullControl ContainerInherit, ObjectInherit/None')
$g = @(Get-LockGaps (Get-RuleLines @($sys, $adm, (Rule 'S-1-5-11' 'FullControl'))) $RootLock)
Yes 'signed-in accounts with more than a look are named, and their look as missing' ($g.Count -eq 2 -and $g[0] -like 'stays: S-1-5-11 Allow FullControl*' -and $g[1] -like 'missing: S-1-5-11 *')

# ---- 2. the script's order -------------------------------------------------
$fl = $src.IndexOf("icacls.exe `$Folder /inheritance:r")
$fc = $src.IndexOf('Test-Lock $Folder $FolderLock', [Math]::Max(0, $fl))
$fs = $src.IndexOf("Say (`$Folder + ' is locked")
Yes 'the folder is said locked only after its read-back' ($fl -gt 0 -and $fc -gt $fl -and $fs -gt $fc -and $src.Substring($fc, $fs - $fc) -match 'if \(\$why\) \{ Die')
$rl = $src.IndexOf("icacls.exe (`$Letter + ':\') /inheritance:r")
$rr = $src.IndexOf("icacls.exe (`$Letter + ':\') /remove:g")
$rc = $src.IndexOf("Test-Lock (`$Letter + ':\') `$RootLock")
$rs = $src.IndexOf("Say (`$Letter + ':\ is locked")
Yes 'the root is said locked only after the removal and the read-back' ($rl -gt 0 -and $rr -gt $rl -and $rc -gt $rr -and $rs -gt $rc -and $src.Substring($rc, $rs - $rc) -match 'if \(\$why\) \{ Die')
Yes 'no icacls answer is thrown away' ($src -notmatch '\$null = & icacls')

# ---- 3. on Windows, the locks themselves ---------------------------------
if ($OnWindows) {
    $me = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
    if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Write-Host 'skipped: the locks need an administrator' }
    else {
        # The script's own lines, as it runs them.
        $folderLine = [regex]::Match($src, "(?m)^\`$out = & icacls\.exe \`$Folder /inheritance:r[^\r\n]*").Value
        $rootLines = @([regex]::Matches($src, "(?m)^\`$out \+?= @\(& icacls\.exe \(\`$Letter \+ ':\\'\)[^\r\n]*") | ForEach-Object { $_.Value })
        $base = Join-Path $env:ProgramData ('Thornswood-T4219-' + [Guid]::NewGuid().ToString('N').Substring(0, 6))
        try {
            $Folder = Join-Path $base 'folder'; $null = New-Item -ItemType Directory -Path $Folder -Force
            . ([scriptblock]::Create($folderLine))
            Yes 'the script''s folder lock, run under ProgramData, reads back clean' ((Test-Lock $Folder $FolderLock $out) -eq '')
            $null = & icacls.exe $Folder /grant '*S-1-5-32-545:(RX)' /C /Q 2>&1
            $why = Test-Lock $Folder $FolderLock @()
            Yes '  with Users granted after, the read-back names Users' ($why -match 'stays: S-1-5-32-545 ')

            # A folder standing in for the root, with the three grants a new
            # volume's root has.
            $root = Join-Path $base 'root'; $null = New-Item -ItemType Directory -Path $root -Force
            $null = & icacls.exe $root /grant '*S-1-5-32-545:(OI)(CI)RX' '*S-1-1-0:(RX)' '*S-1-3-0:(OI)(CI)(IO)F' /C /Q 2>&1
            $Letter = 'X'
            foreach ($l in $rootLines) { . ([scriptblock]::Create($l.Replace("(`$Letter + ':\')", "'" + $root + "'"))) }
            Yes 'the script''s root lock and removal, run on a folder with Users, Everyone and Creator Owner, read back clean' ($rootLines.Count -eq 2 -and (Test-Lock $root $RootLock $out) -eq '')

            $gone = Join-Path $base 'not-there'
            $said = @(& icacls.exe $gone /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' /C /Q 2>&1)
            $code = $LASTEXITCODE
            $why = Test-Lock $gone $FolderLock $said
            Yes ("a path that is not there is not taken as locked (icacls exit $code)") ($why -match 'cannot be read back')
        } finally {
            if (Test-Path -LiteralPath $base) { $null = & icacls.exe $base /reset /T /C /Q 2>&1; Remove-Item -LiteralPath $base -Recurse -Force -ErrorAction SilentlyContinue }
        }
    }
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
exit ([int]($script:fail -gt 0))
