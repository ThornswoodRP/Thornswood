<#
  Copy-LockedFiles.ps1

      pwsh scripts/vps/Box-Run.ps1 -Line 'Copy-LockedFiles -Release build-1.3.300 -Build <main commit>'   from any session with gh, a cloud thread included

  Puts every file a Release's signed list calls locked in both of the site's
  locked folders, from a copy the site already has. Issue #4571.

  WHY THIS EXISTS. A merge release names the locked files and does not carry
  them, and only a Ship sends them to the box (Publish-Update.ps1). So a
  locked folder can lack a file that a Release names, and then a new install
  cannot finish Play. Check-LockedFiles.ps1 says whether that is so; this puts
  it right without a Ship.

  WHAT IT DOES. It reads the list exactly as Check-LockedFiles.ps1 does, and
  stops before it looks at the box when the signature chain does not hold.
  Then, for each channel, Feed-Store.ps1 Copy-FeedStoreLocked, in the store's
  own script: a file already there with the right bytes is left alone; any
  other is copied from the first of the site's four folders that has the right
  bytes, to <sha256>.part, hashed there, and renamed into place only when it
  is the file its name says. A copy with other bytes is replaced the same way.
  Last, every file is read again from both locked folders, and the rules on
  each say whether the site's own account can read it too.

  WHAT IT NEVER DOES. It takes no file out of any folder, open or locked, and
  changes no feed, baseline or record. A second run finds nothing to do.

  PowerShell 7, on the box through the gate. tests/test-4571-locked-copy.ps1
  runs it on a stand-in site folder.

  Exits 0 when both locked folders hold every file with the right bytes and
  the site can read them all, and 1 when not or the list could not be trusted.
#>
#Requires -Version 7
[CmdletBinding()]
param(
    # The Release whose locked files are put in place, by its tag.
    [string]$Release = '',
    # The site's folder, which holds feed and feed-dev. The gate never sets it.
    [string]$SiteDir = 'C:\Thornswood-Docs'
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
# The signed list, Get-LockedState, and Feed-Store.ps1 with them. Its own
# parameters have the same names, so they are handed over, not reset.
. (Join-Path $PSScriptRoot 'Check-LockedFiles.ps1') -Release $Release -SiteDir $SiteDir
# Get-ThornswoodTaskSidFromName: the account the site's task runs under.
. (Join-Path $PSScriptRoot '..\deploy\ServiceAccount.ps1')

# The access rules on a file or folder, by SID.
function Get-LockedRules([string]$Path) {
    return @((Get-Acl -LiteralPath $Path).GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
}

# '' when the site can open $Path to read it, else why not. The site runs as
# the task Thornswood Docs under LOCAL SERVICE (Deploy-Docs.ps1), and node
# asks for SYNCHRONIZE as well as the data. Any deny of either counts, which
# is stricter than Windows where a rule of the file's own would win.
function Get-LockedReadRefusal([string]$Path) {
    $who = @((Get-ThornswoodTaskSidFromName 'Thornswood Docs'), 'S-1-5-19', 'S-1-1-0', 'S-1-5-11', 'S-1-5-32-545')
    $need = [long]0x100001; $generic = [long]0x90000000
    try { $rules = @(Get-LockedRules $Path) } catch { return ('its rules could not be read: ' + $_.Exception.Message) }
    $may = [long]0
    foreach ($r in $rules) {
        if ($who -notcontains $r.IdentityReference.Value -or ([int]$r.PropagationFlags -band 2)) { continue }
        $rights = [long][int]$r.FileSystemRights
        if ($rights -band $generic) { $rights = $rights -bor $need }
        if ([string]$r.AccessControlType -eq 'Allow') { $may = $may -bor $rights }
        elseif ($rights -band $need) { return 'a rule denies the site reading it' }
    }
    if (($may -band $need) -ne $need) { return 'no rule lets the site read it' }
    return ''
}

# The whole step. Returns the exit code.
function Invoke-LockedFilesCopy([string]$Tag, [string]$Site) {
    if ($Tag -cnotmatch '^build-1\.3\.[0-9]{1,9}$') { Write-Host 'STOP. Name the Release with -Release build-1.3.<number>. Nothing was copied.'; return 1 }
    if (-not (Test-Path -LiteralPath $Site -PathType Container)) { Write-Host "STOP. There is no $Site here. Nothing was copied."; return 1 }

    $work = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-locked-files-' + [Guid]::NewGuid().ToString('N'))
    try {
        try { $list = Get-LockedReleaseList $Tag $work }
        catch { Write-Host ('STOP. ' + $_.Exception.Message + '. Nothing was copied.'); return 1 }
    } finally { if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force } }

    $files = @($list.Files)
    Write-Host ('{0}, commit {1}: {2} locked file(s) in its signed list.' -f $Tag, $list.Commit, $files.Count)
    $names = @($files | ForEach-Object { $_.Sha })
    $stopped = @()
    foreach ($channel in 'main', 'dev') {
        $place = (Get-FeedStorePrefix $channel) + '/locked'
        try {
            $r = Copy-FeedStoreLocked $channel $names -SiteDir $Site
            Write-Host ('{0}: {1} already right, {2} copied, {3} with no right copy on the site, {4} that did not arrive whole.' -f $place, $r.Same.Count, $r.Put.Count, $r.None.Count, $r.Bad.Count)
        } catch { $stopped += $place; Write-Host ('{0}: stopped. {1}' -f $place, $_.Exception.Message) }
    }

    # What is there now, read again, whatever the copy said.
    $short = @(foreach ($f in $files) {
        $has = [ordered]@{}
        foreach ($channel in 'main', 'dev') {
            $prefix = Get-FeedStorePrefix $channel
            $has["$prefix/locked"] = Get-LockedState (Join-Path (Join-Path $Site $prefix) 'locked') $f.Sha
        }
        if (@($has.Values | Where-Object { $_ -ne 'right' }).Count) { [pscustomobject]@{ Sha = $f.Sha; Path = $f.Path; Has = $has } }
    })
    Write-Host ''
    Write-Host ('Read again: {0} of {1} in both locked folders with the right bytes. No file was taken out of any folder.' -f ($files.Count - $short.Count), $files.Count)
    foreach ($s in $short) {
        Write-Host ('  {0}  {1}' -f $s.Sha, $s.Path)
        Write-Host ('    ' + (@($s.Has.Keys | ForEach-Object { $_ + ': ' + $s.Has[$_] }) -join '; '))
    }
    # This ran as the gate's account, and the site reads them as its own.
    $shut = @(foreach ($channel in 'main', 'dev') {
        $prefix = Get-FeedStorePrefix $channel
        $dir = Join-Path (Join-Path $Site $prefix) 'locked'
        foreach ($name in @('') + $names) {
            $path = if ($name) { Join-Path $dir $name } else { $dir }
            if (-not (Test-Path -LiteralPath $path)) { continue }
            $why = Get-LockedReadRefusal $path
            if ($why) { '  ' + $prefix + '/locked' + $(if ($name) { '/' + $name }) + ': ' + $why }
        }
    })
    if ($shut.Count) { Write-Host ('The site cannot read {0} of what is there:' -f $shut.Count); foreach ($s in $shut) { Write-Host $s } }
    else { Write-Host 'The site can read all of what is there.' }
    if ($short.Count -or $stopped.Count) { Write-Host ''; Write-Host 'ENDED 1: the locked folders do not both hold every file.'; return 1 }
    if ($shut.Count) { Write-Host ''; Write-Host 'ENDED 1: the files are there, and the site cannot hand all of them out.'; return 1 }
    return 0
}

# Dot-sourced by the harness, which wants the functions and not a run.
if ($MyInvocation.InvocationName -eq '.') { return }
exit (Invoke-LockedFilesCopy $Release $SiteDir)
