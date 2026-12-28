<#
  test-4571-locked-copy.ps1

      pwsh -NoProfile -File tests/test-4571-locked-copy.ps1

  #4571. Copy-LockedFiles.ps1, a gate verb, puts the files of a Release's
  signed list in both of the site's locked folders from copies the site has.
  Checked here, on a stand-in site folder with a list of its own:
    1. the gate takes it as a live verb, with -Release and nothing else;
    2. a missing file is copied and one with other bytes replaced, from any
       folder that has the right bytes, and never from one that does not;
    3. no file leaves any folder, and no feed or record changes;
    4. a second run finds nothing to do;
    5. a file with no right copy, a copy that arrives wrong and a list that is
       not trusted each end 1;
    6. so does a file or folder there that the site's own account cannot read.
  The signed list itself is tests/test-4571-locked-folder.ps1's to check.
#>
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$pass = 0; $fail = 0
function Yes([string]$what, [bool]$ok) {
    if ($ok) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}
$utf8 = New-Object Text.UTF8Encoding($false)
function ShaOf([byte[]]$b) { return [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($b)).ToLowerInvariant() }

# ---- 1. the verb ----------------------------------------------------------------
. (Join-Path $repo 'scripts/vps/gate/GateRules.ps1')
$verbs = Read-ThornswoodGateVerbs (Join-Path $repo 'scripts/vps/gate/verbs.json')
$build = 'a' * 40
$asked = Test-ThornswoodGateRequest -Line "Copy-LockedFiles -Release build-1.3.300 -Build $build" -Verbs $verbs
Yes 'the gate runs it for a named build of main, in the lane that runs one at a time' ($asked.Ok -and $asked.Build -ceq $build -and $asked.Lane -ne 'read' -and
    $asked.Script -ceq 'scripts/vps/Copy-LockedFiles.ps1' -and ($asked.Args -join '|') -ceq '-Release|build-1.3.300')
Yes 'the gate refuses it with no build, and any other parameter' (-not (Test-ThornswoodGateRequest -Line 'Copy-LockedFiles -Release build-1.3.300' -Verbs $verbs).Ok -and
    -not (Test-ThornswoodGateRequest -Line "Copy-LockedFiles -Release build-1.3.300 -SiteDir x -Build $build" -Verbs $verbs).Ok)

# ---- the stand-in list and site ---------------------------------------------------
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('test-4571-copy-' + [Guid]::NewGuid().ToString('N'))
$site = Join-Path $tmp 'site'
. (Join-Path $repo 'scripts/vps/Copy-LockedFiles.ps1') -Release 'build-1.3.301' -SiteDir $site
Yes 'the check it is built on does not reset its parameters' ($Release -ceq 'build-1.3.301' -and $SiteDir -ceq $site)
. (Join-Path $PSScriptRoot 'Windows.ps1')   # $OnWindows
# The rules on a file are stood in for but in part 6, which only Windows has.
$realRules = ${function:Get-LockedRules}
$siteSid = Get-ThornswoodTaskSidFromName 'Thornswood Docs'
function Rule([string]$sid, [string]$type, [long]$rights, [int]$flags = 0) { return [pscustomobject]@{ IdentityReference = [pscustomobject]@{ Value = $sid }; AccessControlType = $type; FileSystemRights = [int]$rights; PropagationFlags = $flags } }
$modify = 0x1301BF; $noWrite = 0x10156
$script:rules = { @((Rule $siteSid 'Allow' $modify), (Rule $siteSid 'Deny' $noWrite)) }
function Get-LockedRules([string]$Path) { return @(& $script:rules $Path) }
$folders = 'feed/locked', 'feed-dev/locked', 'feed/assets', 'feed-dev/assets'
$tag = 'build-1.3.300'
$bytes = @{}; $shaOf = @{}
foreach ($n in 'one', 'two', 'three', 'four') { $bytes[$n] = $utf8.GetBytes("the $n file"); $shaOf[$n] = ShaOf $bytes[$n] }
$script:listed = @(); $script:refuse = ''
function Get-LockedReleaseList([string]$Tag, [string]$Work) {
    if ($script:refuse) { throw $script:refuse }
    return [pscustomobject]@{ Commit = $build; Files = @($script:listed | ForEach-Object { [pscustomobject]@{ Sha = $shaOf[$_]; Path = "Data/$_.nif" } }) }
}
function Reset-Site {
    if (Test-Path -LiteralPath $site) { Remove-Item -LiteralPath $site -Recurse -Force }
    foreach ($f in $folders) { New-Item -ItemType Directory -Force -Path (Join-Path $site $f) | Out-Null }
    foreach ($c in 'feed', 'feed-dev') {
        New-Item -ItemType Directory -Force -Path (Join-Path $site "$c/version") | Out-Null
        [IO.File]::WriteAllText((Join-Path $site "$c/version/00000001.json"), '{"launcherVersion":"1"}', $utf8)
        [IO.File]::WriteAllText((Join-Path $site "$c/published.json"), ('{"Data\\one.nif":"12:' + $shaOf['one'] + '"}'), $utf8)
    }
}
function Put([string]$folder, [string]$n, [string]$text = '') {
    $b = if ($text) { $utf8.GetBytes($text) } else { $bytes[$n] }
    [IO.File]::WriteAllBytes((Join-Path (Join-Path $site $folder) $shaOf[$n]), $b)
}
function Has([string]$folder, [string]$n) { $p = Join-Path (Join-Path $site $folder) $shaOf[$n]; return ((Test-Path -LiteralPath $p) -and (ShaOf ([IO.File]::ReadAllBytes($p))) -ceq $shaOf[$n]) }
function Snapshot([string]$leaveOut = '') {
    $all = @(Get-ChildItem -LiteralPath $site -Recurse -File | Sort-Object FullName | ForEach-Object { $_.FullName.Substring($site.Length).Replace('\', '/') + '|' + $_.LastWriteTimeUtc.Ticks + '|' + (ShaOf ([IO.File]::ReadAllBytes($_.FullName))) })
    if ($leaveOut) { $all = @($all | Where-Object { $_ -notmatch $leaveOut }) }
    return ($all -join "`n")
}
function Run([string]$with = $tag) {
    $all = @(Invoke-LockedFilesCopy $with $site 6>&1)
    return [pscustomobject]@{ Code = [int]$all[-1]; Said = (@($all | Select-Object -SkipLast 1 | ForEach-Object { [string]$_ }) -join "`n") }
}

try {
    # ---- 2. and 3. what it copies, and what it leaves ---------------------------------
    $script:listed = @('one', 'two', 'three')
    Reset-Site
    Put 'feed/assets' 'one'                              # only in an open folder
    Put 'feed-dev/locked' 'two'                          # only in dev's locked folder
    Put 'feed/locked' 'three' 'other bytes'              # wrong where it is looked for first
    Put 'feed/assets' 'three' 'more other bytes'         # and wrong in the next place
    Put 'feed-dev/assets' 'three'
    [IO.File]::WriteAllText((Join-Path $site ('feed/assets/' + ('c' * 64))), 'a file the list does not name')
    $rest = Snapshot '/locked/'
    $r = Run
    $lacks = @($script:listed | Where-Object { -not (Has 'feed/locked' $_) -or -not (Has 'feed-dev/locked' $_) })
    Yes 'both locked folders hold every file with the right bytes, exit 0' ($r.Code -eq 0 -and $lacks.Count -eq 0)
    Yes 'it says what it did in each' ($r.Said.Contains('feed/locked: 0 already right, 3 copied, 0 with no right copy') -and $r.Said.Contains('feed-dev/locked: 1 already right, 2 copied, 0 with no right copy') -and $r.Said.Contains('Read again: 3 of 3'))
    Yes 'every open file, feed and baseline is as it was' ((Snapshot '/locked/') -ceq $rest)
    Yes 'a file the list does not name is not copied, and no .part is left' (@(Get-ChildItem -LiteralPath (Join-Path $site 'feed/locked') -File).Count -eq 3 -and @(Get-ChildItem -LiteralPath $site -Recurse -File -Filter '*.part').Count -eq 0)

    # ---- 4. again ----------------------------------------------------------------------
    $was = Snapshot
    $r = Run
    Yes 'a second run finds nothing to do' ($r.Code -eq 0 -and (Snapshot) -ceq $was -and $r.Said.Contains('feed/locked: 3 already right, 0 copied') -and $r.Said.Contains('feed-dev/locked: 3 already right, 0 copied'))

    Reset-Site
    Put 'feed/assets' 'one'; Put 'feed/assets' 'two'; Put 'feed/assets' 'three'
    foreach ($c in 'feed', 'feed-dev') { Remove-Item -LiteralPath (Join-Path $site "$c/locked") -Recurse -Force }
    $r = Run
    Yes 'a locked folder that is not there yet is made' ($r.Code -eq 0 -and (Has 'feed/locked' 'one') -and (Has 'feed-dev/locked' 'three'))

    # ---- 5. what it cannot put right -----------------------------------------------------
    $script:listed = @('one', 'four')
    Reset-Site
    Put 'feed/assets' 'one'
    Put 'feed/assets' 'four' 'other bytes'
    $rest = Snapshot '/locked/'
    $r = Run
    Yes 'a file with no right copy is named and ends 1, and the others still go in' ($r.Code -eq 1 -and $r.Said.Contains('Read again: 1 of 2') -and $r.Said.Contains($shaOf['four']) -and
        (Has 'feed/locked' 'one') -and (Has 'feed-dev/locked' 'one') -and -not $r.Said.Contains($shaOf['one']))
    Yes '  and wrong bytes are never copied, nor taken away' (-not (Test-Path -LiteralPath (Join-Path $site ('feed/locked/' + $shaOf['four']))) -and (Snapshot '/locked/') -ceq $rest)

    $script:listed = @('one')
    Reset-Site
    Put 'feed/assets' 'one'
    Put 'feed/locked' 'one' 'other bytes'
    function Copy-Item { param([string]$LiteralPath, [string]$Destination, [switch]$Force) [IO.File]::WriteAllText($Destination, 'cut') }
    $r = Run
    Remove-Item -LiteralPath 'function:Copy-Item'
    Yes 'a copy that does not arrive whole is not put in place, and ends 1' ($r.Code -eq 1 -and $r.Said.Contains('1 that did not arrive whole') -and
        [IO.File]::ReadAllText((Join-Path $site ('feed/locked/' + $shaOf['one']))) -ceq 'other bytes' -and @(Get-ChildItem -LiteralPath $site -Recurse -File -Filter '*.part').Count -eq 0)

    Reset-Site
    Put 'feed/assets' 'one'
    $was = Snapshot
    $script:refuse = 'the signature does not hold'
    $r = Run
    $script:refuse = ''
    Yes 'a list that is not trusted stops it before it copies anything' ($r.Code -eq 1 -and $r.Said -ceq 'STOP. the signature does not hold. Nothing was copied.' -and (Snapshot) -ceq $was)
    $r = Run 'main-build-1.3.300'
    Yes 'a tag that is not a build''s stops it' ($r.Code -eq 1 -and $r.Said.StartsWith('STOP.') -and (Snapshot) -ceq $was)
    $why = ''
    try { [void](Copy-FeedStoreLocked 'main' @($shaOf['one'], '../published.json') -SiteDir $site) } catch { $why = $_.Exception.Message }
    Yes 'the store takes sha256 names only, and copies nothing when one is not' ($why.Contains('is not a sha256') -and (Snapshot) -ceq $was)

    # ---- 6. whether the site can read them ------------------------------------------------
    $asBefore = $script:rules
    $r = Run
    Yes 'with the rules a site deploy sets, the site can read all of it' ($r.Code -eq 0 -and $r.Said.Contains('The site can read all of what is there.'))
    $script:rules = { param($p) if ($p.EndsWith($shaOf['one']) -and $p.Replace('\', '/').Contains('feed-dev/')) { Rule 'S-1-5-32-544' 'Allow' 0x1F01FF } else { & $asBefore } }
    $r = Run
    Yes 'a file only administrators may read is named, and ends 1' ($r.Code -eq 1 -and $r.Said.Contains('cannot read 1 of') -and $r.Said.Contains('feed-dev/locked/' + $shaOf['one'] + ': no rule lets the site read it'))
    $script:rules = { @(& $asBefore) + @(Rule 'S-1-5-19' 'Deny' 0x100000) }
    Yes 'a deny of what node asks for beside the data counts' ((Get-LockedReadRefusal 'x') -eq 'a rule denies the site reading it')
    $script:rules = { Rule $siteSid 'Allow' $modify 2 }
    Yes 'a rule only for what is made inside does not count for the folder' ((Get-LockedReadRefusal 'x') -eq 'no rule lets the site read it')
    $script:rules = { throw 'access denied' }
    Yes 'rules that cannot be read are not taken as fine' ((Get-LockedReadRefusal 'x').StartsWith('its rules could not be read'))
    $script:rules = $asBefore
    if (-not $OnWindows) { Write-Host 'SKIP  real rules on real files, which only Windows has' }
    else {
        ${function:Get-LockedRules} = $realRules
        Reset-Site
        Put 'feed/assets' 'one'
        foreach ($c in 'feed', 'feed-dev') { Remove-Item -LiteralPath (Join-Path $site "$c/locked") -Recurse -Force }
        $sid = New-Object Security.Principal.SecurityIdentifier($siteSid)
        $me = [Security.Principal.WindowsIdentity]::GetCurrent().User
        $tree = [Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit'
        $none = [Security.AccessControl.PropagationFlags]::None
        # As Deploy-Docs.ps1 leaves the site's folder, and feed and feed-dev in it.
        $acl = New-Object Security.AccessControl.DirectorySecurity
        $acl.SetAccessRuleProtection($true, $false)
        $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($me, 'FullControl', $tree, $none, 'Allow')))
        $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($sid, 'Modify', $tree, $none, 'Allow')))
        Set-ThornswoodServiceAcl $site $acl
        foreach ($c in 'feed', 'feed-dev') {
            $a = Get-Acl -LiteralPath (Join-Path $site $c)
            $a.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($sid, [Security.AccessControl.FileSystemRights]$noWrite, $tree, $none, 'Deny')))
            Set-ThornswoodServiceAcl (Join-Path $site $c) $a
        }
        $r = Run
        if ($r.Code -ne 0) { Write-Host $r.Said }
        Yes 'folders and files this step makes take the site''s rules, and the site can read them' ($r.Code -eq 0 -and (Has 'feed/locked' 'one') -and (Has 'feed-dev/locked' 'one') -and $r.Said.Contains('The site can read all of what is there.'))
        $file = Join-Path $site ('feed/locked/' + $shaOf['one'])
        $a = New-Object Security.AccessControl.FileSecurity
        $a.SetAccessRuleProtection($true, $false)
        $a.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($me, 'FullControl', 'Allow')))
        Set-ThornswoodServiceAcl $file $a
        $r = Run
        Yes '  and one whose rules were changed by hand is named' ($r.Code -eq 1 -and $r.Said.Contains('feed/locked/' + $shaOf['one'] + ': no rule lets the site read it'))
    }
} finally { if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force } }

Write-Host ''
Write-Host "$pass passed, $fail failed"
if ($fail) { exit 1 }
exit 0
