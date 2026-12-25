<#
  test-7682-conditional-reads.ps1

      pwsh -NoProfile -File .\tests\test-7682-conditional-reads.ps1

  #7682: every cloud thread's GitHub call goes out as Patrick and spends his
  5,000 calls an hour, and the cloud proxy puts his sign-in on every call, so
  no other token can carry a thread's reads. A read GitHub answers 304 Not
  Modified costs none of them. scripts\ops\WorkflowRun.ps1's reader keeps
  each path's ETag and asks the next read of it with If-None-Match, so the
  waits that read a run every 5 seconds (Box-Run.ps1, Set-Ref.ps1,
  Read-Board.ps1 and the rest) spend a call only when the run changed.

  Against a stand-in gh that answers as gh api -i does (the status line, the
  headers, an empty line, the body) and writes down each call:
    - a first read is asked plainly, and its body and ETag are kept;
    - the next read of that path carries If-None-Match with that ETag, and a
      304 gives back the body kept, also when gh's own "gh: HTTP 304"
      line (its standard error) comes ahead of the status line, as on 30 Nov;
    - a 200 with a new ETag replaces what was kept;
    - an answer with no ETag is not kept, so the next read is plain;
    - a 404 is NotFound with gh's own line as the reason;
    - an answer with no status line (an older stand-in) is read as the body;
    - Read-ThornswoodRunAnswer's wait over a run queued, then still queued,
      then completed asks every read after the first conditionally;
    - Read-Board.ps1 reads through this reader.

  Read only. Nothing here reaches GitHub or the network.
#>
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

. (Join-Path $repo 'scripts/ops/WorkflowRun.ps1')

# The stand-in: $global:TSAnswers maps a path to a queue of answers, each
# @{ Status; Etag; Body }; every call is written down with its If-None-Match.
$global:TSCalls = @()
$global:TSAnswers = @{}
function gh {
    $a = @($args | ForEach-Object { [string]$_ })
    $p = @($a | Where-Object { $_ -match '^repos/' }) | Select-Object -First 1
    $inm = ''
    for ($i = 0; $i -lt $a.Count - 1; $i++) { if ($a[$i] -eq '-H' -and $a[$i + 1] -match '^If-None-Match: (.+)$') { $inm = $Matches[1] } }
    $global:TSCalls += ,[pscustomobject]@{ Path = $p; IfNoneMatch = $inm; Headers = ($a -contains '-i') }
    $q = $global:TSAnswers[$p]
    # gh's own line is its standard error, which 2>&1 can put ahead of the
    # answer: a 304 is written that way round, as measured on 30 Nov.
    if (-not $q -or -not $q.Count) { $global:LASTEXITCODE = 1; Write-Error 'gh: Not Found (HTTP 404)'; return @('HTTP/2.0 404 Not Found', 'Content-Type: application/json', '', '{"message":"Not Found"}') }
    $ans = $q[0]
    if ($q.Count -gt 1) { $global:TSAnswers[$p] = @($q | Select-Object -Skip 1) }
    if ($ans.ContainsKey('Plain')) { $global:LASTEXITCODE = 0; return $ans.Plain }
    if ($inm -and $ans.Etag -eq $inm) { Write-Error 'gh: HTTP 304'; $global:LASTEXITCODE = 1; return @('HTTP/2.0 304 Not Modified', ('Etag: ' + $ans.Etag), '') }
    $out = @(('HTTP/2.0 ' + $ans.Status + ' OK'), 'Content-Type: application/json; charset=utf-8')
    if ($ans.Etag) { $out += ('ETag: ' + $ans.Etag) }
    $global:LASTEXITCODE = 0
    return @($out + @('', $ans.Body))
}
function Reset { $script:ThornswoodSeen = @{}; $global:TSCalls = @(); $global:TSAnswers = @{} }

$p = 'repos/x/y/actions/runs/5'
Reset
$global:TSAnswers[$p] = @(@{ Status = 200; Etag = 'W/"a1"'; Body = '{"status":"queued","id":5}' })
$g1 = Get-ThornswoodGitHub $p
$g2 = Get-ThornswoodGitHub $p
Yes 'a first read is asked plainly, with the headers asked for' ($global:TSCalls[0].IfNoneMatch -eq '' -and $global:TSCalls[0].Headers)
Yes '  and gives its body' ($g1.Body.status -eq 'queued' -and $g1.Body.id -eq 5 -and $g1.Why -eq '')
Yes 'the next read of it carries If-None-Match with its ETag' ($global:TSCalls[1].IfNoneMatch -eq 'W/"a1"')
Yes '  and its 304 gives back the body kept, as a success, with gh''s own line ahead of the status line' ($null -ne $g2.Body -and $g2.Body.status -eq 'queued' -and $g2.Why -eq '' -and -not $g2.NotFound)

Reset
$global:TSAnswers[$p] = @(@{ Status = 200; Etag = '"a1"'; Body = '{"status":"queued"}' }, @{ Status = 200; Etag = '"a2"'; Body = '{"status":"completed"}' })
$null = Get-ThornswoodGitHub $p
$g = Get-ThornswoodGitHub $p
$g3 = Get-ThornswoodGitHub $p
Yes 'a changed answer, 200 with a new ETag, is read' ($g.Body.status -eq 'completed')
Yes '  and replaces what was kept' ($global:TSCalls[2].IfNoneMatch -eq '"a2"' -and $g3.Body.status -eq 'completed')

Reset
$global:TSAnswers[$p] = @(@{ Status = 200; Etag = ''; Body = '{"status":"queued"}' })
$null = Get-ThornswoodGitHub $p
$null = Get-ThornswoodGitHub $p
Yes 'an answer with no ETag is not kept, so the next read is plain' ($global:TSCalls[1].IfNoneMatch -eq '')

Reset
$n = Get-ThornswoodGitHub 'repos/x/y/actions/runs/404'
Yes 'a 404 is NotFound, with gh''s own line as the reason' ($n.NotFound -and $null -eq $n.Body -and $n.Why -match 'gh: Not Found \(HTTP 404\)$')

Reset
$global:TSAnswers[$p] = @(@{ Plain = '{"status":"queued"}' })
$g = Get-ThornswoodGitHub $p
Yes 'an answer with no status line is read as the body' ($g.Body.status -eq 'queued' -and $g.Why -eq '')

Reset
$q = @{ Status = 200; Etag = '"q"'; Body = '{"status":"queued","path":".github/workflows/w.yml","html_url":"u"}' }
$global:TSAnswers[$p] = @($q, $q, @{ Status = 200; Etag = '"c"'; Body = '{"status":"completed","conclusion":"success","path":".github/workflows/w.yml","html_url":"u"}' })
$global:TSAnswers['repos/x/y/actions/runs/5/jobs'] = @(@{ Status = 200; Etag = '"j"'; Body = '{"jobs":[{"id":7}]}' })
$global:TSAnswers['repos/x/y/check-runs/7/annotations'] = @(@{ Status = 200; Etag = '"n"'; Body = '[{"annotation_level":"notice","title":"T","message":"DONE"}]' })
function Start-Sleep { }
$r = Read-ThornswoodRunAnswer -Repo 'x/y' -Workflow 'w.yml' -Run 5 -Title 'T' -WaitMinutes 1
Remove-Item Function:\Start-Sleep
$runReads = @($global:TSCalls | Where-Object { $_.Path -eq $p })
Yes 'the run wait reads the answer it waited for' ($r.State -eq 'answer' -and $r.Text -eq 'DONE')
Yes '  and asks every read of the run after the first conditionally' ($runReads.Count -eq 3 -and $runReads[0].IfNoneMatch -eq '' -and $runReads[1].IfNoneMatch -eq '"q"' -and $runReads[2].IfNoneMatch -eq '"q"')

Reset
$global:TSAnswers[$p] = @(@{ Status = 200; Etag = '"c"'; Body = '{"status":"completed","conclusion":"success","path":".github/workflows/w.yml","html_url":"u"}' })
$global:TSAnswers['repos/x/y/actions/runs/5/jobs'] = @(@{ Status = 200; Etag = '"j"'; Body = '{"jobs":[{"id":7}]}' })
$notesPath = 'repos/x/y/check-runs/7/annotations'
$global:TSAnswers[$notesPath] = @(@{ Status = 200; Etag = '"empty"'; Body = '[]' }, @{ Status = 200; Etag = '"published"'; Body = '[{"annotation_level":"notice","title":"T","message":"DONE"}]' })
$r = Read-ThornswoodRunAnswer -Repo 'x/y' -Workflow 'w.yml' -Run 5 -Title 'T' -WaitMinutes 0
Yes 'completion does not prove publication or a missing answer' ($r.State -eq 'unread' -and $r.Completed -and $r.Text -match 'not yet visible')
Yes 'one empty annotation response does not trigger another read' (@($global:TSCalls | Where-Object { $_.Path -eq $notesPath }).Count -eq 1)
$r = Read-ThornswoodRunAnswer -Repo 'x/y' -Workflow 'w.yml' -Run 5 -Title 'T' -WaitMinutes 0
Yes 'a later read finds the published answer for the same completed run' ($r.State -eq 'answer' -and $r.Text -eq 'DONE')

Remove-Item Function:\gh
$rb = Get-Content -Raw (Join-Path $repo 'scripts/ops/Read-Board.ps1')
Yes 'Read-Board.ps1 reads GitHub through this reader' ($rb -match "\. \(Join-Path \`$PSScriptRoot 'WorkflowRun\.ps1'\)" -and $rb -match 'Get-ThornswoodGitHub \$path' -and $rb -notmatch '& gh api \$path')

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
