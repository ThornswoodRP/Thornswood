<#
  test-5438-moved-fork-study.ps1

      pwsh -NoProfile -File tests/test-5438-moved-fork-study.ps1

  A measurement for #5438, on a study branch only, never merged. It runs
  test-2841's moved-fork steps 25 times and prints each git command's code
  and output, the lock files Copy-Item carries into the moved fork, and the
  git processes still running when it copies.
#>
param([int]$Times = 25)
$ErrorActionPreference = 'Stop'
Write-Host ('git: ' + ((& git --version) -join ' '))
function G([string]$dir) {
    $a = @('-c', 'protocol.file.allow=always', '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-C', $dir) + $args
    $o = & git @a 2>&1
    return [pscustomobject]@{ Code = $LASTEXITCODE; Out = @($o | ForEach-Object { [string]$_ }); Args = ($args -join ' ') }
}
function Say([string]$what, $r) {
    $text = ($r.Out -join ' | ')
    if ($r.Code -ne 0 -or $text) { Write-Host ("    {0}: git {1} -> {2} {3}" -f $what, $r.Args, $r.Code, $text) }
}
$bad = 0
for ($i = 1; $i -le $Times; $i++) {
    $sm = Join-Path ([IO.Path]::GetTempPath()) ('tw-5438-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
    New-Item -ItemType Directory -Path $sm -Force | Out-Null
    $seen = New-Object System.Collections.Generic.List[string]
    try {
        $fork = Join-Path $sm 'fork'; $up = Join-Path $sm 'up'; $gate = Join-Path $sm 'gate'
        New-Item -ItemType Directory -Path $fork, $up -Force | Out-Null
        Say 'fork init' (G $fork init -q); Say 'fork config' (G $fork config uploadpack.allowAnySHA1InWant true)
        Set-Content -LiteralPath (Join-Path $fork 'a.txt') -Value 'one'; Say 'fork add' (G $fork add -A); Say 'fork one' (G $fork commit -qm one)
        Say 'up init' (G $up init -q); Say 'up submodule add' (G $up submodule add -q $fork engine/skymp); Say 'up pinA' (G $up commit -qm pinA)
        Say 'gate clone' (G $sm clone -q --depth 1 --no-tags --branch main ('file://' + $up.Replace('\', '/')) $gate)
        Say 'gate init' (G $gate submodule update --init --depth 1)
        Set-Content -LiteralPath (Join-Path $fork 'a.txt') -Value 'two'; Say 'fork two' (G $fork commit -qam two)
        $pinB = ((G $fork rev-parse HEAD).Out -join '').Trim()
        Say 'up sub fetch' (G (Join-Path $up 'engine/skymp') fetch -q origin); Say 'up sub checkout B' (G (Join-Path $up 'engine/skymp') checkout -q $pinB)
        Say 'up add B' (G $up add engine/skymp); Say 'up pinB' (G $up commit -qm pinB)
        $steps = @(
            @('fetch', '--quiet', '--depth', '1', '--no-tags', 'origin', '+refs/heads/main:refs/remotes/origin/main'),
            @('checkout', '--quiet', '--force', '--detach', 'refs/remotes/origin/main'),
            @('clean', '-ffdxq'))
        foreach ($st in $steps) { Say 'gate step' (G $gate @st) }
        Say 'gate update B' (G $gate submodule update --checkout --force --depth 1)
        $locks = @(Get-ChildItem -LiteralPath $fork -Recurse -Force -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -like '*.lock' -or $_.Name -eq 'gc.pid' } | ForEach-Object { $_.FullName.Substring($fork.Length) })
        $procs = @(if (Get-Command Get-CimInstance -ErrorAction SilentlyContinue) { Get-CimInstance Win32_Process -Filter "Name='git.exe'" -ErrorAction SilentlyContinue | ForEach-Object { $_.CommandLine } } else { Get-Process git -ErrorAction SilentlyContinue | ForEach-Object { $_.CommandLine } })
        if ($locks.Count) { $seen.Add('locks in the fork at the copy: ' + ($locks -join ', ')) }
        if ($procs.Count) { $seen.Add('git running at the copy: ' + ($procs -join ' || ')) }
        $moved = Join-Path $sm 'moved-fork'
        try { Copy-Item -LiteralPath $fork -Destination $moved -Recurse } catch { $seen.Add('Copy-Item threw: ' + $_.Exception.Message) }
        Set-Content -LiteralPath (Join-Path $moved 'a.txt') -Value 'three'
        $c3 = G $moved commit -qam three; Say 'moved three' $c3
        $pinC = ((G $moved rev-parse HEAD).Out -join '').Trim()
        Say 'up set url' (G $up config -f .gitmodules submodule.engine/skymp.url $moved)
        Say 'up sync' (G $up submodule sync -q); Say 'up sub fetch C' (G (Join-Path $up 'engine/skymp') fetch -q origin); Say 'up sub checkout C' (G (Join-Path $up 'engine/skymp') checkout -q $pinC)
        Say 'up add C' (G $up add .gitmodules engine/skymp); Say 'up moved' (G $up commit -qm moved)
        foreach ($st in $steps) { Say 'gate step 2' (G $gate @st) }
        $sync = G $gate submodule sync --quiet; Say 'gate sync' $sync
        $r3 = G $gate submodule update --checkout --force --depth 1; Say 'gate update C' $r3
        $url = ((G (Join-Path $gate 'engine/skymp') remote get-url origin).Out -join '').Trim()
        $at = ((G (Join-Path $gate 'engine/skymp') rev-parse HEAD).Out -join '').Trim()
        $why = @()
        if ($pinC -eq $pinB) { $why += "pinC is pinB ($pinB): the commit in the moved fork made nothing (code $($c3.Code))" }
        if ($sync.Code -ne 0) { $why += "sync ended $($sync.Code)" }
        if ($r3.Code -ne 0) { $why += "update ended $($r3.Code)" }
        if ($url -ne $moved) { $why += "url '$url', not '$moved'" }
        if ($at -ne $pinC) { $why += "at $at, not $pinC" }
        if ($why.Count) { $bad++; Write-Host ("RUN {0} FAILED: {1}" -f $i, ($why -join '; ')) } else { Write-Host ("RUN {0} ok" -f $i) }
        foreach ($s in $seen) { Write-Host ('    ' + $s) }
    } finally { Remove-Item -LiteralPath $sm -Recurse -Force -ErrorAction SilentlyContinue }
}
Write-Host ("{0} of {1} runs failed" -f $bad, $Times)
if ($bad) { exit 1 }
exit 0
