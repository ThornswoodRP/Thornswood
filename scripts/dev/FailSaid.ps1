<#
.SYNOPSIS
  What a failed harness's check-run annotation says after "harness failed
  (exit n)": the harness's own FAIL lines (#5660). Dot-sourced by
  Nightly-Harnesses.ps1 and Run-BotHarnesses.ps1, so a gate share, the
  nightly and the bot harnesses say a failure the same way (#5712).

.DESCRIPTION
      . (Join-Path $PSScriptRoot 'FailSaid.ps1')
      "::error file={0}::harness failed (exit {1}){2}" -f $file, $code, (Get-FailSaid $printed)

  $printed is the harness's whole output, stdout and stderr. What comes back
  starts with ": " and is ready to go on the end of a workflow command.

  It decides no harness's result and no harness's choice, only what a failed
  one's annotation says, so it is not among the runner's files whose change
  runs every harness (Affected-Harnesses.js FORCE): a change here runs the
  harnesses that read it, tests\test-5660-fail-lines.ps1 first.

  tests\test-5660-fail-lines.ps1 holds this.
#>

# What a failed harness's annotation carries after "harness failed (exit n)"
# (#5660): its own FAIL lines, or when it printed none, its last lines. The
# annotation is what the checks page and the API's annotations show; the
# job log, where the harness's whole output is, is too big for a Bot to
# read (Ops #266), so a failure named there without its FAIL lines could be
# understood only by someone who opened the log. At most FAIL_LINES lines
# of at most FAIL_LINE_CHARS each, and a line saying how many more there
# were, so one harness that fails a thousand checks cannot fill the run's
# annotations. Each line is its own line of the message: a workflow
# command's message takes %0A for a new line, and % itself as %25.
$FAIL_LINES = 10
$FAIL_LINE_CHARS = 300
# A harness says why a check failed on indented lines under its FAIL line
# (#6137: test-4389 prints its site copy's own output there). The annotation
# is the only part of a failed run a Bot can read, so up to this many of
# those lines go with each FAIL line shown.
$FAIL_REASON_LINES = 8
# A child process that dies prints how, and then the harness prints a FAIL
# line about what it did not get (#5752): exit 139 on Linux share 2 of
# 4 for #5781, where the FAIL lines alone said only that a child was gone.
# So up to DEATH_LINES of the lines the runtime or the OS write as a
# process dies go in after the FAIL lines: .NET's "Unhandled exception.",
# "Process terminated." (a fail fast), "Fatal error." and "Stack
# overflow.", and a shell's "Segmentation fault" and "Aborted", with
# "(core dumped)" or without. Only what the harness printed: a child's
# output that the harness kept to itself is not here to carry.
$DEATH_LINES = 5
$DEATH_SAYS = '^(Unhandled exception\.|Process terminated\.|Fatal error\.|Stack overflow\.|Aborted\b)|Segmentation fault|\(core dumped\)'
function Get-FailSaid([string]$printed) {
    $raw = @($printed -split "`r?`n")
    $lines = @($raw | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    $cut = { param($s) if ($s.Length -gt $FAIL_LINE_CHARS) { $s.Substring(0, $FAIL_LINE_CHARS) + '...' } else { $s } }
    # Each FAIL line, with the indented lines straight under it. A line that
    # is not indented ends what belongs to the FAIL line above; a blank one
    # does not.
    $fails = New-Object System.Collections.Generic.List[object]
    $open = $null
    foreach ($line in $raw) {
        $t = $line.Trim()
        if (-not $t) { continue }
        if ($t -match '^FAIL\b') { $open = [pscustomobject]@{ Line = $t; Why = New-Object System.Collections.Generic.List[string] }; $fails.Add($open); continue }
        if ($null -ne $open -and $line -match '^\s') { $open.Why.Add($t); continue }
        $open = $null
    }
    $head = 'its FAIL lines'
    if (-not $fails.Count) {
        $show = @($lines | Select-Object -Last $FAIL_LINES | ForEach-Object { & $cut $_ })
        if (-not $show.Count) { return ': it printed nothing' }
        $text = ': no FAIL line; its last lines' + "`n" + ($show -join "`n")
        return $text.Replace('%', '%25').Replace("`r", '%0D').Replace("`n", '%0A')
    }
    $more = $fails.Count - $FAIL_LINES
    $show = New-Object System.Collections.Generic.List[string]
    $shown = New-Object System.Collections.Generic.List[string]
    foreach ($f in @($fails | Select-Object -First $FAIL_LINES)) {
        $show.Add((& $cut $f.Line)); $shown.Add($f.Line)
        foreach ($w in @($f.Why | Select-Object -First $FAIL_REASON_LINES)) { $show.Add('    ' + (& $cut $w)); $shown.Add($w) }
        $over = $f.Why.Count - $FAIL_REASON_LINES
        if ($over -gt 0) { $show.Add(('    and {0} more line(s) under it, in the job log' -f $over)) }
    }
    if ($more -gt 0) { $show.Add(('and {0} more FAIL line(s), in the job log' -f $more)) }
    # A header that ends at its full stop (.NET 10 prints "Process
    # terminated." and the fail fast's message on the next line, measured on
    # #5785's Linux share) takes that next line with it, unless it is a line
    # of the stack or a harness's own.
    $deaths = [System.Collections.Generic.List[string]]::new()
    for ($i = 0; $i -lt $lines.Count; $i++) {
        $d = $lines[$i]
        if ($d -cnotmatch $DEATH_SAYS -or $shown -ccontains $d) { continue }
        if ($d -cmatch '^(Unhandled exception|Process terminated|Fatal error)\.$' -and $i + 1 -lt $lines.Count -and $lines[$i + 1] -cnotmatch '^(at |FAIL\b|PASS\b|SKIP\b|NOT RUN\b)') { $d += ' ' + $lines[$i + 1] }
        if (-not $deaths.Contains($d)) { $deaths.Add($d) }
    }
    if ($deaths.Count) {
        $show.Add('and what it printed of a process dying')
        foreach ($d in @($deaths | Select-Object -First $DEATH_LINES)) { $show.Add((& $cut $d)) }
        if ($deaths.Count -gt $DEATH_LINES) { $show.Add(('and {0} more such line(s), in the job log' -f ($deaths.Count - $DEATH_LINES))) }
    }
    $text = ': ' + $head + "`n" + ($show -join "`n")
    return $text.Replace('%', '%25').Replace("`r", '%0D').Replace("`n", '%0A')
}
