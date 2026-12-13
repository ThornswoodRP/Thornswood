<#
  test-4175-access-expiry.ps1

      pwsh -NoProfile -File .\tests\test-4175-access-expiry.ps1

  Issue #4175. The automation's tokens had no end date written anywhere, and
  the outside watcher learned its own token was gone only after it stopped
  working. records\access-expiry.json now holds every token by name and place,
  with when it runs out and how it is replaced, and Watch-Outside.ps1's
  tokens check reads it once a day and tells staff when a written date is 14
  days off or less, or when one is not written. (The files say access, not
  token: Check-Secrets.ps1 takes a file named for a token for a credential.)

    R  the record: every secret a workflow here names (secrets.NAME) and every
       secret records\github-settings.json lists has an entry, and so does
       THORNSWOOD_PIN_WAKE, the fork's token engine-pin.yml names; every
       entry says where it is and how it is replaced, and its end is a
       date, 'never' or 'each run' with why, or not written with who reads it;
       no token Patrick deleted on 6 Dec 2026 (#6073) is in it;
    W  the watcher, its real functions dot-sourced with the clock stood in:
       the record is read from the repository, a date 30 days off is fine,
       14 days off is wrong and named, a date gone by is wrong, a date not
       written is wrong and says who reads it, a record that will not parse
       could not be checked; the check is asked once a day, and it never
       asks a token (no HTTP in it).

  Read only; nothing leaves the machine.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function P([string]$rel) { return (Join-Path $Root ($rel.Replace('/', [IO.Path]::DirectorySeparatorChar))) }

# ---- R: the record -------------------------------------------------------------
$recPath = P 'records/access-expiry.json'
$rec = $null
if (Test-Path -LiteralPath $recPath) { try { $rec = Get-Content -LiteralPath $recPath -Raw | ConvertFrom-Json } catch { $rec = $null } }
Yes 'R1 records\access-expiry.json is there and parses' ($null -ne $rec -and @($rec.tokens).Count -gt 0)
$names = @(if ($rec) { @($rec.tokens) | ForEach-Object { '' + $_.name } })

$want = @{}
foreach ($f in Get-ChildItem -LiteralPath (P '.github/workflows') -File) {
    foreach ($m in [regex]::Matches((Get-Content -LiteralPath $f.FullName -Raw), 'secrets\.([A-Za-z0-9_]+)')) { $want[$m.Groups[1].Value] = $f.Name }
}
$gs = Get-Content -LiteralPath (P 'records/github-settings.json') -Raw | ConvertFrom-Json
foreach ($s in @($gs.secrets)) { $want['' + $s] = 'github-settings.json' }
foreach ($e in $gs.environments.PSObject.Properties) { foreach ($s in @($e.Value.secrets)) { $want['' + $s] = 'github-settings.json (' + $e.Name + ')' } }
$pinYml = Get-Content -LiteralPath (P '.github/workflows/engine-pin.yml') -Raw
if ($pinYml -match 'THORNSWOOD_PIN_WAKE') { $want['THORNSWOOD_PIN_WAKE'] = 'engine-pin.yml, the fork''s secret' }
$missing = @($want.Keys | Where-Object { $names -notcontains $_ } | Sort-Object)
Yes ('R2 every secret a workflow names or github-settings.json lists has an entry (' + $want.Count + ' named; missing: ' + ($missing -join ', ') + ')') ($want.Count -gt 0 -and $missing.Count -eq 0)

$bad = @()
foreach ($t in @(if ($rec) { $rec.tokens })) {
    $ok = ('' + $t.name) -and ('' + $t.where) -and ('' + $t.replace)
    $x = $t.expires
    # read_at is who reads it and where, one clause: the alert puts it in
    # brackets after the name (#8333).
    if ($null -eq $x) { $ok = $ok -and ('' + $t.read_at) -and ('' + $t.read_at) -notmatch '\.\s+\S' }
    elseif (('' + $x) -in @('never', 'each run')) { $ok = $ok -and ('' + $t.why) }
    else { $ok = $ok -and ('' + $x) -match '^\d{4}-\d{2}-\d{2}$' }
    if (-not $ok) { $bad += ('' + $t.name) }
}
Yes ('R3 every entry has where and replace, and a date, never or each run with why, or not written with who reads it (' + ($bad -join ', ') + ')') ($rec -and $bad.Count -eq 0)

# Deleted by Patrick on 6 Dec 2026 (#6073): nothing may still be written as held.
$gone = @('Thornswood launcher read', 'Thornswood bot known issues', 'Edit Cloudflare Workers', 'RUNNER_TOKEN')
$recText = $(if (Test-Path -LiteralPath $recPath) { Get-Content -LiteralPath $recPath -Raw } else { '' })
$still = @($gone | Where-Object { $names -contains $_ -or $recText.Contains($_) })
Yes ('R4 no token deleted on 6 Dec is in the record (' + ($still -join ', ') + ')') ($rec -and $still.Count -eq 0)

# ---- W: the watcher's tokens check ---------------------------------------------
$env:WATCH_WEBHOOK = ''
$env:WATCH_RUNNER_TOKEN = ''
. (P 'scripts/vps/Watch-Outside.ps1')
$ErrorActionPreference = 'Stop'

$S = Read-Settings $Root
Yes 'W1 the watcher reads the record from the repository' ($S.ContainsKey('Tokens') -and @($S.Tokens).Count -eq @($names).Count -and $S.TokenDays -eq 14)
$checks = @(Get-Checks $S)
$tc = @($checks | Where-Object { $_.Name -eq 'tokens' })
Yes 'W2 tokens is one of its checks, asked once a day' ($tc.Count -eq 1 -and $tc[0].Every -eq 1440)
Yes 'W3 the check reads the written dates and never asks a token: no HTTP in it' (
    (Get-Command Check-Tokens -ErrorAction SilentlyContinue) -and ((Get-Command Check-Tokens).Definition -notmatch 'Get-Http|Invoke-|api\.github|cloudflare\.com'))

$script:now = [datetime]::new(2026, 11, 13, 12, 0, 0, [DateTimeKind]::Utc)
function Get-Now { return $script:now }
function Tok($name, $exp, $readAt = '') {
    return [pscustomobject]@{ name = $name; where = 'here'; replace = 'so'; expires = $exp; why = 'w'; read_at = $readAt }
}
function Run($list) {
    $s2 = @{} + $S
    $s2.Tokens = $list
    $s2.TokenError = ''
    try { return (Check-Tokens $s2) } catch { return @{ Threw = $_.Exception.Message } }
}

$r = Run @((Tok 'A' '2026-12-13'), (Tok 'B' 'never'), (Tok 'C' 'each run'))
Yes ('W4 a date 30 days off, never and each run are fine (' + $r.Line + ')') (-not $r.Bad -and -not $r.Unknown -and -not $r.Threw)
$r = Run @((Tok 'A' '2026-11-27'), (Tok 'B' 'never'))
Yes ('W5 a date 14 days off is wrong and names it (' + $r.Why + ')') ($r.Bad -and $r.Why -match '\bA\b' -and $r.Why -match '27 November 2026' -and $r.Why -notmatch '\bB\b')
$r = Run @((Tok 'A' '2026-11-01'))
Yes ('W6 a date gone by is wrong and says so (' + $r.Why + ')') ($r.Bad -and $r.Why -match 'ran out')
$r = Run @((Tok 'A' $null 'Patrick, at a page'))
Yes ('W7 a date not written is wrong and says who reads it (' + $r.Why + ')') ($r.Bad -and $r.Why -match 'no end date written' -and $r.Why -match '\(to be read by Patrick, at a page\)$')
# #8333: a read_at of two clauses was put in a sentence of its own and read
# 'Patrick, on Nexus's page ... #6073 did not read it reads it'.
$r = Run @((Tok 'A' $null 'Patrick, at a page: whether it shows a date. Nobody read it.'))
Yes ('W9 whatever read_at holds stays in its brackets, and no word is added after it (' + $r.Why + ')') ($r.Bad -and $r.Why -match '\(to be read by Patrick, at a page: whether it shows a date\. Nobody read it\)$' -and $r.Why -notmatch 'reads it')
$s3 = @{} + $S; $s3.Tokens = @(); $s3.TokenError = 'records/access-expiry.json will not parse'
$r = $null; try { $r = Check-Tokens $s3 } catch { $r = @{} }
Yes ('W8 a record that will not parse could not be checked, never fine (' + $r.Why + ')') ($r.Unknown -and -not $r.Bad)

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
