<#
  test-4309-backup-own-places.ps1

      pwsh -NoProfile -File .\tests\test-4309-backup-own-places.ps1

  Issue #4309. The nightly backup runs as LOCAL SERVICE (#2612), and every
  LOCAL SERVICE task on the box, the game servers, voice and Caddy among
  them, shares that account's one profile: one temp folder, and one module
  folder that PowerShell looks in before its own. The backup took modules
  from that folder and staged the server's credentials in that temp folder,
  in a folder it made first and locked only afterwards.

  Read from vps-nightly-backup.ps1's syntax tree, on any machine:
    1. PSModulePath and TEMP and TMP are set before the script runs any
       command, so nothing is looked up in the shared profile;
    2. PSModulePath names only PowerShell's own folder and the machine's,
       nothing under a profile;
    3. the temp folder is one in the backup's own folder, and no line reads
       $env:TEMP or [IO.Path]::GetTempPath();
    4. the stage is made in that folder, with its rules, by
       [IO.FileSystemAclExtensions]::Create, and no New-Item or Set-Acl makes
       or locks it afterwards.
  On Windows, also: a folder made that way has the rules it was given and
  takes none from the folder above, from the moment it exists.

  Each of 1 to 4 fails on the script before #4309.
#>
[CmdletBinding()]
param([string]$Script)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent $Here
. (Join-Path $PSScriptRoot 'Windows.ps1')
if (-not $Script) { $Script = [IO.Path]::Combine($Repo, 'scripts', 'vps', 'vps-nightly-backup.ps1') }

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

$tokens = $null; $errors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($Script, [ref]$tokens, [ref]$errors)
Yes 'vps-nightly-backup.ps1 parses' (@($errors).Count -eq 0)

# Commands the script runs itself, not those inside a function it defines,
# which run only once it calls them.
function InFunction($node) {
    for ($p = $node.Parent; $p; $p = $p.Parent) { if ($p -is [System.Management.Automation.Language.FunctionDefinitionAst]) { return $true } }
    return $false
}
$commands = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.CommandAst] }, $true) | Where-Object { -not (InFunction $_) } | Sort-Object { $_.Extent.StartOffset })
$firstCommand = if ($commands.Count) { $commands[0].Extent.StartOffset } else { [int]::MaxValue }

function Assigned([string]$name) {
    return @($ast.FindAll({ param($n)
        $n -is [System.Management.Automation.Language.AssignmentStatementAst] -and
        $n.Left -is [System.Management.Automation.Language.VariableExpressionAst] -and
        $n.Left.VariablePath.UserPath -eq $name }, $true) | Sort-Object { $_.Extent.StartOffset })
}

# 1. Set before the first command.
$modPath = @(Assigned 'env:PSModulePath')
$temp = @(Assigned 'env:TEMP')
$tmp = @(Assigned 'env:TMP')
Yes ('PSModulePath is set before the script runs its first command' + $(if ($commands.Count) { ' (' + $commands[0].GetCommandName() + ')' })) ($modPath.Count -ge 1 -and $modPath[0].Extent.StartOffset -lt $firstCommand)
Yes 'TEMP and TMP are set before the script runs its first command' ($temp.Count -ge 1 -and $tmp.Count -ge 1 -and $temp[0].Extent.StartOffset -lt $firstCommand -and $tmp[0].Extent.StartOffset -lt $firstCommand)

# 2. PowerShell's own folder and the machine's, nothing in a profile.
$modText = if ($modPath.Count) { $modPath[0].Right.Extent.Text } else { '' }
Yes 'PSModulePath names $PSHOME''s modules and the machine''s' ($modText.Contains('$PSHOME') -and $modText.Contains('$env:ProgramFiles') -and $modText.Contains("'WindowsPowerShell', 'v1.0', 'Modules'"))
Yes '  and nothing under a profile, nor the PSModulePath it was started with' ($modText -and $modText -notmatch '(?i)USERPROFILE|\$HOME|LOCALAPPDATA|APPDATA|Documents|MyDocuments|GetFolderPath|\$env:PSModulePath')

# 3. A temp folder of its own, in the backup's folder, and nothing reads the shared one.
$ownTemp = @(Assigned 'ownTemp')
$ownText = if ($ownTemp.Count) { $ownTemp[0].Right.Extent.Text } else { '' }
Yes 'the temp folder is one in the backup''s own folder ($Out)' ($ownText -match '\$Out\b' -and $temp.Count -and $temp[0].Right.Extent.Text -eq '$ownTemp' -and $tmp.Count -and $tmp[0].Right.Extent.Text -eq '$ownTemp')
$tempReads = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.VariableExpressionAst] -and $n.VariablePath.UserPath -match '^env:(TEMP|TMP)$' }, $true) |
    Where-Object { -not ($_.Parent -is [System.Management.Automation.Language.AssignmentStatementAst] -and $_.Parent.Left -eq $_) })
$tempCalls = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.InvokeMemberExpressionAst] -and "$($n.Member)" -eq 'GetTempPath' }, $true))
Yes ('no line reads $env:TEMP, $env:TMP or GetTempPath()' + $(if ($tempReads.Count + $tempCalls.Count) { ': line ' + ((@($tempReads) + @($tempCalls) | ForEach-Object { $_.Extent.StartLineNumber }) -join ', ') })) ($tempReads.Count -eq 0 -and $tempCalls.Count -eq 0)

# 4. The stage is made locked.
$stageSet = @(Assigned 'ownedStage')
Yes 'the stage is a folder in that temp folder' ($stageSet.Count -ge 1 -and $stageSet[0].Right.Extent.Text -match '^Join-Path \$ownTemp ')
$creates = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.InvokeMemberExpressionAst] -and "$($n.Member)" -eq 'Create' -and $n.Expression.Extent.Text -match 'FileSystemAclExtensions' }, $true) |
    Where-Object { $_.Extent.Text -match '\$ownedStage' -and $_.Extent.Text -match '\$acl\b' })
$protect = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.InvokeMemberExpressionAst] -and "$($n.Member)" -eq 'SetAccessRuleProtection' }, $true))
Yes 'the stage is made by [IO.FileSystemAclExtensions]::Create with its rules' ($creates.Count -eq 1)
Yes '  rules built before it, taking nothing from above' ($creates.Count -eq 1 -and @($protect | Where-Object { $_.Extent.StartOffset -lt $creates[0].Extent.StartOffset -and $_.Extent.Text -match '\$true, \$false' }).Count -ge 1)
$late = @($commands | Where-Object { @('New-Item', 'Set-Acl', 'icacls', 'icacls.exe') -contains $_.GetCommandName() -and $_.Extent.Text -match '\$ownedStage\b' })
Yes ('  and no New-Item, Set-Acl or icacls makes or locks it afterwards' + $(if ($late.Count) { ': line ' + (($late | ForEach-Object { $_.Extent.StartLineNumber }) -join ', ') })) ($late.Count -eq 0)

# Run only the backup's environment assignments against a scratch output path.
# This never starts the backup or reads its inputs.
$root = [IO.Path]::Combine([IO.Path]::GetTempPath(), 'ts-4309-' + [Guid]::NewGuid().ToString('N'))
$prior = @($env:TEMP, $env:TMP, $env:PSModulePath, $env:ProgramFiles, $env:SystemRoot)
try {
    $Out = Join-Path $root 'backup output'
    $foreign = Join-Path $root 'shared profile'
    $env:TEMP = $foreign
    $env:TMP = $foreign
    $env:PSModulePath = $foreign
    $env:ProgramFiles = Join-Path $root 'Program Files'
    $env:SystemRoot = Join-Path $root 'Windows'
    if ($ownTemp.Count -eq 1 -and $modPath.Count -eq 1 -and $temp.Count -eq 1 -and $tmp.Count -eq 1) {
        $setup = @($ownTemp[0], $modPath[0], $temp[0], $tmp[0]) | Sort-Object { $_.Extent.StartOffset }
        & ([scriptblock]::Create(($setup.Extent.Text -join "`n")))
        $expectedTemp = [IO.Path]::Combine($Out, 'temp')
        $expectedModules = @(
            [IO.Path]::Combine($PSHOME, 'Modules')
            [IO.Path]::Combine($env:ProgramFiles, 'PowerShell', 'Modules')
            [IO.Path]::Combine($env:SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'Modules')
        ) -join [IO.Path]::PathSeparator
        Yes 'the backup replaces both inherited temp paths with its own' ($env:TEMP -ceq $expectedTemp -and $env:TMP -ceq $expectedTemp)
        Yes 'the backup replaces the inherited module path with machine paths only' ($env:PSModulePath -ceq $expectedModules)
    } else {
        Yes 'the backup has exactly one assignment for each isolated path' $false
    }
} finally {
    $env:TEMP, $env:TMP, $env:PSModulePath, $env:ProgramFiles, $env:SystemRoot = $prior
}

# On Windows run only the production ACL construction and stage creation.
if ($OnWindows -and $creates.Count -eq 1 -and $protect.Count -eq 1) {
    [void][IO.Directory]::CreateDirectory($root)
    try {
        $ownedStage = [IO.Path]::Combine($root, 'stage')
        $aclStart = @(Assigned 'acl')
        if ($aclStart.Count -ne 1 -or $aclStart[0].Extent.StartOffset -ge $creates[0].Extent.EndOffset) {
            throw 'Could not isolate the backup stage ACL statements.'
        }
        $start = $aclStart[0].Extent.StartOffset
        $text = $ast.Extent.Text.Substring($start - $ast.Extent.StartOffset, $creates[0].Extent.EndOffset - $start)
        & ([scriptblock]::Create($text))

        $got = [IO.FileSystemAclExtensions]::GetAccessControl([IO.DirectoryInfo]::new($ownedStage))
        $rules = @($got.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
        $who = @($rules | ForEach-Object { $_.IdentityReference.Value } | Sort-Object -Unique)
        $me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        $expected = @($me, 'S-1-5-18', 'S-1-5-32-544') | Sort-Object -Unique
        $wrong = @($rules | Where-Object {
            $_.IsInherited -or $_.AccessControlType -ne 'Allow' -or $_.FileSystemRights -ne 'FullControl' -or
            $_.InheritanceFlags -ne 'ContainerInherit, ObjectInherit' -or $_.PropagationFlags -ne 'None'
        })
        Yes 'the actual backup stage starts with only the expected explicit inheritable rules' (
            $got.AreAccessRulesProtected -and $wrong.Count -eq 0 -and (($who -join ',') -eq ($expected -join ',')))
    } finally {
        Remove-Item -LiteralPath $root -Recurse -Force
    }
} elseif (-not $OnWindows) {
    Write-Host 'SKIP  the folder''s rules as made: they are NTFS rules, which only Windows has'
}

Write-Host "$script:pass passed, $script:fail failed"
if ($script:fail) { exit 1 }
