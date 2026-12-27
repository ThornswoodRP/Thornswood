<#
  test-release-notes-paging.ps1

      pwsh -NoProfile -File tests\test-release-notes-paging.ps1

  Collect-ReleaseNotes.ps1 over more commits than one GitHub answer holds
  (#9173). On 15 Dec 2026 the Dev release had been stuck since 4 Dec, 558
  commits had merged, and the notes step stopped at "more than GitHub gives in
  one answer (250)", so no release could be made. A stand-in gh on PATH
  answers the compare a page of 100 at a time over 260 commits, writes a tip
  to stderr as the real gh does, and counts what it is asked:

    1. every commit is read, over three pages, and the run says 260
    2. the notes of the pull requests on the first and the last page are both
       in the note
    3. a pull request's files are asked for only when its note is one people
       read, so 258 that say none cost no second request each
    4. a tip gh writes to stderr is not read as part of the answer

  Read only: everything it writes is under a temporary folder.
#>
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'Windows.ps1')
$pass = 0; $fail = 0
function Yes([string]$what, [bool]$ok) {
    if ($ok) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('notes-paging-' + [guid]::NewGuid().ToString('n'))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    $log = Join-Path $tmp 'asked.txt'
    $js = @'
const fs = require('fs');
const path = require('path');
const log = process.env.NOTES_PAGING_LOG;
const args = process.argv.slice(2);
const p = args[1] || '';
const field = function (k) { for (let j = 0; j < args.length - 1; j++) { if (args[j] === '-f' && args[j + 1].indexOf(k + '=') === 0) { return args[j + 1].slice(k.length + 1); } } return null; };
fs.appendFileSync(log, p + (field('page') ? ' page=' + field('page') : '') + '\n');
process.stderr.write('hint: a tip the real gh writes to stderr\n');
const TOTAL = 260;
let m;
if (/\/compare\//.test(p) && args.indexOf('GET') !== -1 && field('per_page') && field('page')) {
  const per = Number(field('per_page')), page = Number(field('page'));
  const commits = [];
  for (let i = (page - 1) * per + 1; i <= Math.min(TOTAL, page * per); i++) {
    commits.push({ commit: { message: 'Change ' + i + ' (#' + i + ')\n\nbody' } });
  }
  process.stdout.write(JSON.stringify({ total_commits: TOTAL, commits: commits }));
} else if ((m = /\/pulls\/(\d+)\/files/.exec(p))) {
  process.stdout.write(JSON.stringify([{ filename: 'game/gamemode/x.ts' }]));
} else if ((m = /\/pulls\/(\d+)$/.exec(p))) {
  const n = Number(m[1]);
  const body = n === 1 ? 'Release note: Fish bite at dawn\n- Rivers fill with fish at first light.'
    : n === TOTAL ? 'Release note: Lanterns burn longer\n- A lantern lasts the whole night.'
    : 'Release note: none';
  process.stdout.write(JSON.stringify({ number: n, title: 'Change ' + n, body: body, user: { login: 'someone' } }));
} else {
  process.stderr.write('not stood in for: ' + p + '\n');
  process.exitCode = 1;
}
'@
    [IO.File]::WriteAllText((Join-Path $tmp 'gh.js'), $js)
    [IO.File]::WriteAllText((Join-Path $tmp 'gh.cmd'), "@node `"%~dp0gh.js`" %*`r`n")
    [IO.File]::WriteAllText((Join-Path $tmp 'gh'), "#!/bin/sh`nexec node `"`$(dirname `"`$0`")/gh.js`" `"`$@`"`n")
    if (-not $OnWindows) { & chmod +x (Join-Path $tmp 'gh') }

    $out = Join-Path $tmp 'notes.md'
    $env:NOTES_PAGING_LOG = $log
    $oldPath = $env:PATH
    $env:PATH = $tmp + [IO.Path]::PathSeparator + $env:PATH
    try {
        $said = @(& (Get-BoxPowerShell) -NoProfile -File (Join-Path $Repo 'scripts\release\Collect-ReleaseNotes.ps1') -Since 'from-here' -Until 'to-here' -Repo 'owner/repo' -OutFile $out 2>&1 | ForEach-Object { "$_" })
        $code = $LASTEXITCODE
    } finally { $env:PATH = $oldPath; Remove-Item Env:NOTES_PAGING_LOG -ErrorAction SilentlyContinue }

    $asked = @(if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log })
    $pages = @($asked | Where-Object { $_ -match '/compare/' })
    $files = @($asked | Where-Object { $_ -match '/pulls/\d+/files' })
    $note = if (Test-Path -LiteralPath $out) { [IO.File]::ReadAllText($out) } else { '' }

    Yes ('it ends 0 with a note (exit ' + $code + ')') ($code -eq 0)
    if ($code -ne 0) { $said | Select-Object -Last 5 | ForEach-Object { Write-Host "    $_" } }
    Yes ('1 it reads the commits in three pages of 100 (' + $pages.Count + ')') ($pages.Count -eq 3)
    Yes '1 and says all 260' (@($said | Where-Object { $_ -match 'Since from-here: 260 commit\(s\) to to-here' }).Count -eq 1)
    Yes '2 the note of the first page''s pull request is in the note' ($note.Contains('Fish bite at dawn') -and $note.Contains('Rivers fill with fish at first light.'))
    Yes '2 and the note of the last page''s' ($note.Contains('Lanterns burn longer') -and $note.Contains('A lantern lasts the whole night.'))
    Yes ('3 files are asked for only for the two notes people read (' + $files.Count + ')') ($files.Count -eq 2)
    Yes '4 the tip gh writes to stderr did not stop the run' (-not @($said | Where-Object { $_ -match '^STOP' }).Count)
} finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host "$pass passed, $fail failed"
exit $(if ($fail) { 1 } else { 0 })
