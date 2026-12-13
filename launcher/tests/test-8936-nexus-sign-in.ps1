<#
  test-8936-nexus-sign-in.ps1

      pwsh -NoProfile -File .\launcher\tests\test-8936-nexus-sign-in.ps1

  Issue #8936. On the 13 Dec playtest a tester met Vortex's own "Not logged
  in: You have to be logged in with Nexus Mods to install collections" box:
  the launcher handed the collection to Vortex with no Nexus Mods account
  signed in there. Vortex keeps the account's details at
  persistent.nexus.userInfo in its state.v2, empties them on log out, and
  refuses a collection while they are empty.

  Checks:
    - OpenCollection asks NexusSignInReady before it opens a link, a page or
      Vortex, and a signed-out Vortex returns before any of them;
    - signed out, it says how to sign in and opens Vortex with no link;
    - only persistent.nexus.userInfo is read: nothing in the reader or the
      check names the confidential hive or the sign-in's key;
    - compiled, with fixture databases: a signed-in Vortex reads SignedIn,
      one that never signed in or logged out reads SignedOut, no database is
      Unknown, a planted sign-in value never reaches the answer, and the
      words stop a signed-out Vortex and nothing else (SKIP without the
      launcher's .NET SDK or python).

  Read only. Prints PASS or FAIL per check and exits 1 when any check fails.
#>
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path (Join-Path $repo 'tests') 'Launcher-Csc.ps1')
$app = Join-Path $repo 'launcher/app'
function Src([string]$name) { [IO.File]::ReadAllText((Join-Path $app $name)).Replace("`r", '') }
function Code([string]$s) { (($s -split "`n") | ForEach-Object { $_ -replace '//.*$', '' }) -join "`n" }
function Method([string]$text, [string]$signature) {
    $start = $text.IndexOf($signature)
    if ($start -lt 0) { return '' }
    $at = $text.IndexOf('{', $start); $depth = 1; $end = $at + 1
    while ($depth -gt 0 -and $end -lt $text.Length) {
        if ($text[$end] -eq '{') { $depth++ }
        if ($text[$end] -eq '}') { $depth-- }
        $end++
    }
    return $text.Substring($start, $end - $start)
}
$script:fail = 0
function Yes([string]$what, [bool]$ok) {
    if ($ok) { Write-Host ('PASS  ' + $what) } else { $script:fail++; Write-Host ('FAIL  ' + $what) }
}

$shell = Src 'Shell.cs'
$coll = Src 'ShellCollection.cs'
$checks = Src 'Checks.cs'
$state = Src 'VortexProfileState.cs'

# ---- the gate, read --------------------------------------------------------
$open = Code (Method $shell 'static void OpenCollection()')
$gate = $open.IndexOf('if (!NexusSignInReady(command)) return;')
$first = @('Process.Start(', 'Checks.CollectionNxmUrl(') | ForEach-Object { $open.IndexOf($_) } | Where-Object { $_ -ge 0 } | Sort-Object | Select-Object -First 1
Yes 'OpenCollection asks whether Vortex is signed in before it opens a link, a page or Vortex' ($gate -gt 0 -and $null -ne $first -and $gate -lt $first)
$ready = Code (Method $coll 'static bool NexusSignInReady(string command)')
Yes 'a signed-out Vortex is told, opened with no link, and no install is started' (
    $ready -match '(?s)if \(stop == null\) return true;' -and
    $ready -match '(?s)Ask\.Tell\(stop,.*?Process\.Start\(new ProcessStartInfo\(exe\).*?return false;' -and
    $ready -notmatch 'CollectionNxmUrl|CollectionLink')
Yes 'with Vortex open, the person is asked, since a sign-in since it opened cannot be read' ($ready -match '(?s)if \(open\)\s*\{\s*if \(Ask\.YesNo\(stop,')
Yes 'the sign-in is read through Checks, from Vortex''s state' ($checks.Contains('VortexProfileState.NexusAccount(VortexStateDir(), out open)'))
$reader = Code (Method $state 'public static NexusSignIn NexusAccount(string stateDir, out bool open)')
Yes 'only persistent.nexus.userInfo is let through the read' ($state.Contains('const string NexusUser = "persistent###nexus###userInfo";') -and
    $reader.Contains('return key == NexusUser || key.StartsWith(NexusUser + "###", StringComparison.Ordinal);'))
Yes 'nothing reads the confidential hive or the sign-in key' ((Code $state) -notmatch '(?i)confidential|APIKey|OAuth' -and (Code $checks) -notmatch '(?i)confidential|APIKey|OAuth' -and (Code $coll) -notmatch '(?i)confidential|APIKey|OAuth')

# ---- the reader and the words, compiled ------------------------------------
$python = @('python3', 'python') | Where-Object { Get-Command $_ -ErrorAction SilentlyContinue } | Select-Object -First 1
if (-not (Test-Path -LiteralPath $LauncherDotnet)) {
    Write-Host 'SKIP  the reader and the words compiled and run: the launcher''s .NET SDK is not on this machine'
} elseif (-not $python) {
    Write-Host 'SKIP  the reader and the words compiled and run: no python for tests/fixtures/vortex-state-rows.py'
} else {
    $work = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-8936-' + [Guid]::NewGuid().ToString('n'))
    try {
        [void][IO.Directory]::CreateDirectory($work)
        $planted = 'planted-sign-in-8936-' + [Guid]::NewGuid().ToString('n')
        $secret = [pscustomobject]@{ key = 'confidential###account###nexus###APIKey'; value = (ConvertTo-Json $planted) }
        $profileRow = [pscustomobject]@{ key = 'persistent###profiles###p8936###name'; value = '"Thornswood"' }
        $spec = [ordered]@{
            'signed-in'  = [ordered]@{ table = @($profileRow, $secret,
                              [pscustomobject]@{ key = 'persistent###nexus###userInfo###userId'; value = '8936' },
                              [pscustomobject]@{ key = 'persistent###nexus###userInfo###name'; value = '"Tester"' }); log = @() }
            'whole'      = [ordered]@{ table = @($profileRow,
                              [pscustomobject]@{ key = 'persistent###nexus###userInfo'; value = '{"userId":8936,"name":"Tester"}' }); log = @() }
            'never'      = [ordered]@{ table = @($profileRow, $secret); log = @() }
            'logged-out' = [ordered]@{ table = @($profileRow,
                              [pscustomobject]@{ key = 'persistent###nexus###userInfo###userId'; value = '8936' });
                              log = @([pscustomobject]@{ key = 'persistent###nexus###userInfo###userId'; value = $null }) }
            'other-key'  = [ordered]@{ table = @($profileRow,
                              [pscustomobject]@{ key = 'persistent###nexus###userInfoCache###userId'; value = '8936' }); log = @() }
        }
        $specPath = Join-Path $work 'spec.json'
        [IO.File]::WriteAllText($specPath, (ConvertTo-Json -Depth 6 -InputObject $spec))
        $cases = Join-Path $work 'cases'
        & $python (Join-Path $repo 'tests/fixtures/vortex-state-rows.py') $cases $specPath
        Yes 'the fixture databases were written' ($LASTEXITCODE -eq 0)

        $words = Method (Src 'ShellCollection.cs') 'internal static string NexusSignInStop('
        $probe = "namespace Thornswood { static class SignInWords {`n" + $words.Replace('internal static', 'public static') + "`n} }"
        $asm = Add-LauncherType -Source @('using System;', $probe) -File (Join-Path $app 'VortexProfileState.cs')
        $vps = $asm.GetType('Thornswood.VortexProfileState', $true)
        $kind = $asm.GetType('Thornswood.VortexProfileState+NexusSignIn', $true)
        $read = $vps.GetMethod('NexusAccount')
        function Account([string]$dir) {
            $argv = [object[]]@($dir, $false)
            $got = $read.Invoke($null, $argv)
            return [pscustomobject]@{ Account = [string]$got; Open = [bool]$argv[1] }
        }
        function Case([string]$name) { [IO.Path]::Combine($cases, $name, 'Vortex', 'state.v2') }
        $in = Account (Case 'signed-in')
        Yes 'a Vortex with an account signed in reads SignedIn' ($in.Account -eq 'SignedIn' -and -not $in.Open)
        Yes 'the details stored as one value read SignedIn too' ((Account (Case 'whole')).Account -eq 'SignedIn')
        Yes 'a Vortex that never signed in reads SignedOut, though its sign-in hive has a value' ((Account (Case 'never')).Account -eq 'SignedOut')
        Yes 'a Vortex that logged out reads SignedOut' ((Account (Case 'logged-out')).Account -eq 'SignedOut')
        Yes 'a key that only starts like the account details is not them' ((Account (Case 'other-key')).Account -eq 'SignedOut')
        Yes 'no database is Unknown, not signed out' ((Account (Join-Path $work 'nothing')).Account -eq 'Unknown')

        $stop = $asm.GetType('Thornswood.SignInWords', $true).GetMethod('NexusSignInStop')
        function Words([string]$account, [bool]$isOpen) { $stop.Invoke($null, [object[]]@([Enum]::Parse($kind, $account), $isOpen)) }
        $out = Words 'SignedOut' $false
        Yes 'signed out, the words stop the install and say how to sign in' ($out -match 'not signed in to Nexus Mods' -and $out -match 'press Log in at the top right' -and $out -match 'press the button again')
        Yes 'signed out with Vortex open, the words ask before opening' ((Words 'SignedOut' $true) -match 'press Yes to open the collection')
        Yes 'signed in, nothing stops the install' ($null -eq (Words 'SignedIn' $false) -and $null -eq (Words 'SignedIn' $true))
        Yes 'an unknown state stops nothing' ($null -eq (Words 'Unknown' $false))
        $all = ($out, (Words 'SignedOut' $true)) -join "`n"
        Yes 'the planted sign-in value is in no answer' ($all -notmatch [regex]::Escape($planted) -and $in.Account -notmatch [regex]::Escape($planted))
    } finally {
        if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
    }
}
if ($script:fail) { exit 1 }
exit 0
