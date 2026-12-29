<#
  test-5181-promote-main.ps1

      pwsh -NoProfile -File .\tests\test-5181-promote-main.ps1

  Issue #5181. A main release is a Deployment of a Release dev ran, made only
  after Patrick approves it on GitHub (.github\workflows\promote-main.yml).
  The agent's side of it (who approved, dev ran it, one Deployment per run,
  the live port) is held by tools\DeployAgent.Tests; this holds the
  workflow and the agent's constants it must agree with:
    - started by hand on main only, with a tag that reaches the script
      through env;
    - the check job holds the tag to a published build Release with its
      signed manifest and a Deployment of it to Dev that ended in success,
      or, for a hotfix, one to Hotfix (#9810; what a hotfix may stand on is
      tests\test-9810-hotfix.ps1's), and builds nothing;
    - the check also finds main's launcher package (#4825): the one the
      Release runs with, through MergeRelease.ps1's Find-MainPackage (which
      tests\test-5179-merge-release.ps1 drives), and the GitHub Package
      merge-release.yml kept it as, held to the build's signed record;
    - a job waits in the Main environment for Patrick, needing the check and
      holding no token; the collection job (#7193) needs it, runs in the desk
      environment with the Nexus key, from the build's own commit, and copies
      the Release's revision to main's collection (Promote-Collection.ps1);
    - the job that makes the Deployment needs the collection job, has
      deployments: write, and contents: write and packages: read for main's
      package, nothing else, and names the Release and its own run in the
      payload, to Main;
    - once approved, and before the Deployment, it puts main's package out
      on main-<build tag>, the Release VeloRecord.MainRelease names, each
      file held to the signed record of the build that made it, from a draft
      published only when whole;
    - the agent names this workflow and the Main environment for main, and
      the gate never puts a tag on main.

  Read only. Exit 1 when any check fails.
#>
[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}

$wf = [IO.File]::ReadAllText((Join-Path $Repo '.github/workflows/promote-main.yml'))
$i = $wf.IndexOf("`n  promote:")
$j = $wf.IndexOf("`n  collection:")
$k = $wf.IndexOf("`n  deploy:")
$check = if ($i -gt 0) { $wf.Substring(0, $i) } else { '' }
$wait = if ($i -gt 0 -and $j -gt $i) { $wf.Substring($i, $j - $i) } else { '' }
$coll = if ($j -gt 0 -and $k -gt $j) { $wf.Substring($j, $k - $j) } else { '' }
# The deploy job runs to the board jobs after it (test-promote-waits.ps1).
$w = $wf.IndexOf("`n  # THE BOARD")
$promote = if ($k -gt 0 -and $w -gt $k) { $wf.Substring($k, $w - $k) } elseif ($k -gt 0) { $wf.Substring($k) } else { '' }

Yes 'promote-main.yml is started by hand only' ($wf -match '(?m)^on:\s*\n\s+workflow_dispatch:' -and $wf -notmatch '(?m)^\s+(push|pull_request|schedule|workflow_run):')
Yes '  on main only, one at a time' ($wf.Contains("if: `${{ github.ref == 'refs/heads/main' }}") -and $wf -match '(?m)^\s+cancel-in-progress: false\s*$')
Yes '  and the tag reaches the scripts through env, never pasted into them' ($wf.Contains('TAG: ${{ inputs.tag }}') -and -not ($wf -match '(?m)^\s+run:.*\$\{\{ inputs\.tag'))
Yes 'the check holds the tag to a build Release tag' ($check.Contains("'^build-1\.3\.\d{1,5}$'"))
Yes '  published, with its signed manifest, naming itself' ($check.Contains('if ($rel.draft)') -and $check.Contains("'manifest.json'") -and $check.Contains("'manifest.cat'") -and $check.Contains('[string]$m.tag -ne $tag'))
$hp = [IO.File]::ReadAllText((Join-Path $Repo 'scripts/release/HotfixPromotion.ps1'))
Yes '  that dev ran: a Deployment of it to Dev ended in success' ($check.Contains('. ./scripts/release/HotfixPromotion.ps1') -and $check.Contains("} elseif (-not (Test-ReleaseRan -Tag `$tag -Environment 'Dev')) { Stop-Promote `"dev has not run") -and
    $hp.Contains('deployments?environment=$Environment&per_page=100') -and $hp.Contains("`$_.state -eq 'success'"))
Yes '  or, for a hotfix and nothing else, that the box passed it on a copy of the live server (#9810)' ($check.Contains('$of = Get-HotfixReleaseOf $rel') -and
    $check -match "(?s)if \(\`$of\) \{\s*if \(-not \(Test-ReleaseRan -Tag \`$tag -Environment 'Hotfix'\)\) \{ Stop-Promote")
Yes '  that a hotfix stands on what Main runs, and that no other build takes a hotfix''s fix away' ($check.Contains('$why = Get-HotfixPromotionProblem -Release $rel -Manifest $m -Package $pkg -Repo $repo') -and $check.Contains('if ($why) { Stop-Promote $why }') -and
    $check.IndexOf('Get-HotfixPromotionProblem') -gt $check.IndexOf('$pkg = Find-MainPackage'))
$n = $wf.IndexOf("`n  next:")
$next = if ($n -gt 0) { $wf.Substring($n) } else { '' }
Yes 'once a hotfix is decided, whichever way, the build Dev runs is asked for (#9810)' ($next -match '(?m)^    needs: \[check, promote, collection, deploy\]\s*$' -and $next.Contains("if: `${{ always() && needs.check.outputs.hotfix_of != '' }}") -and
    $next.Contains('actions/workflows/promote-on-dev.yml/dispatches') -and $next.Contains('inputs[after]=$env:GITHUB_RUN_ID') -and
    $check.IndexOf('("hotfix_of=" + $of)') -lt $check.IndexOf('if ($rel.draft)'))
Yes '  and reads only' ($check -match '(?m)^\s+deployments: read\s*$' -and $check -match '(?m)^\s+packages: read\s*$' -and $check -notmatch 'actions: read' -and $check -notmatch ':\s*write' -and $check -notmatch '--method POST' -and $check -notmatch 'gh release (create|upload|edit)')
Yes 'the check finds main''s launcher package before anybody is asked (#4825)' ($check.Contains('$pkg = Find-MainPackage -Tag $tag -Manifest $m -Repo $repo') -and
    $check.Contains('$kept = Save-MainPackage -Tag $pkg.From -Commit $pkg.Commit -Look') -and $check.Contains('Get-MainPackageProblem -Record $pkg.Record -Have $kept') -and
    $check.Contains('("main_package=" + $ref)') -and $check -notmatch 'actions/artifacts')
Yes 'the promotion needs the check and waits in the Main environment, with no token' ($wait -match '(?m)^\s+needs: check\s*$' -and $wait -match '(?m)^    environment:\s*\n      name: Main\s*$' -and $wait -match '(?m)^\s+permissions: \{\}\s*$' -and $wait -notmatch 'secrets\.')
Yes '  and the wait makes no Deployment, which would name no build among Main''s (#10106)' ($wait -match '(?m)^      name: Main\s*\n      deployment: false\s*$')
Yes 'once approved, the collection job puts the revision on main''s collection (#7193)' ($coll -match '(?m)^\s+needs: \[check, promote\]\s*$' -and $coll -match '(?m)^    environment:\r?\n      name: desk\r?\n      deployment: false\r?$' -and
    $coll -match '(?m)^\s+permissions:\s*\n\s+contents: read\s*\n\s+steps:' -and $coll.Contains('ref: ${{ needs.check.outputs.commit }}') -and
    $coll.Contains('THORNSWOOD_NEXUS_API_KEY: ${{ secrets.NEXUS_API_KEY }}') -and $coll.Contains("scripts/release/Promote-Collection.ps1') -Manifest `$file"))
Yes '  and the Deployment waits for it, outside the Main environment' ($promote -match '(?m)^\s+needs: \[check, collection\]\s*$' -and $promote -notmatch '(?m)^\s+environment:' -and $promote -notmatch 'secrets\.')
Yes '  and only the collection job reads a secret' (([regex]::Matches($wf, 'secrets\.')).Count -eq 1)
Yes '  with deployments: write, and contents: write and packages: read for main''s package, nothing else' ($promote -match '(?m)^\s+permissions:\s*\n\s+deployments: write\s*\n\s+contents: write\s*\n\s+packages: read\s*\n\s+steps:')
Yes '  and makes a Deployment to Main of the Release, naming its own run' ($promote.Contains("environment = 'Main'") -and $promote.Contains('payload = [ordered]@{ release = $env:TAG; run = [long]$env:GITHUB_RUN_ID }') -and $promote.Contains('ref = $env:COMMIT'))
$pubAt = $promote.IndexOf("- name: Put main's launcher package out")
$depAt = $promote.IndexOf('- name: Ask the live server for it (a Deployment to Main)')
$pub = if ($pubAt -gt 0 -and $depAt -gt $pubAt) { $promote.Substring($pubAt, $depAt - $pubAt) } else { '' }
Yes 'once approved, main''s package goes out before the Deployment, only when the check found one to put out' ($pub.Length -gt 0 -and $pub.Contains("if: `${{ needs.check.outputs.main_package != '' }}"))
Yes '  from the GitHub Package the check found, every file held to the signed record of the build that made it' ($pub.Contains('$have = Save-MainPackage -Tag $env:MAIN_FROM -Commit $env:MAIN_COMMIT -Into $dir') -and -not $pub.Contains('gh run download') -and
    $pub.Contains('[string]$record.tag -ne $env:MAIN_FROM -or [string]$record.commit -ne $env:MAIN_COMMIT') -and $pub.Contains('$why = Get-MainPackageProblem -Record $record -Have $have') -and
    $pub.Contains('if ($why) {'))
# 3 Nov 2026: the first promotion's token was refused the new tag
# main-build-20261103.2 (HTTP 403), because main's workflow files had moved
# past that build's commit. The tag is made by the build's own run instead.
Yes '  the check holds the package''s tag main-<build tag> to the commit that built it, made by merge-release.yml' ($check.Contains('git/ref/tags/$($pkg.MainTag)') -and
    $check.Contains("('commit ' + `$pkg.Commit)") -and $check.IndexOf('git/ref/tags/$($pkg.MainTag)') -lt $check.IndexOf('Save-MainPackage'))
Yes '  on that tag, a draft published only once every file is on it, making no ref of its own' ($pub.Contains('gh release create $env:MAIN_TAG --draft --verify-tag') -and -not $pub.Contains('--target') -and
    $pub.IndexOf('gh release upload $env:MAIN_TAG') -gt $pub.IndexOf('gh release create') -and $pub.IndexOf('gh release edit $env:MAIN_TAG --draft=false') -gt $pub.IndexOf('gh release upload'))
$mr = [IO.File]::ReadAllText((Join-Path $Repo 'scripts/release/MergeRelease.ps1'))
$vr = [IO.File]::ReadAllText((Join-Path $Repo 'launcher/app/VeloRecord.cs'))
Yes '  which is the Release a main launcher reads main''s files from (VeloRecord.MainRelease)' ($mr.Contains("`$mainTag = 'main-' + `$t") -and $vr -match 'return "main-" \+ buildTag;')
Yes 'no step in it builds or signs anything, and none takes a build Release''s own files' (-not ($wf -cmatch 'Build-[A-Z]|Sign-OnRunner|vpk |release download'))

$agent = [IO.File]::ReadAllText((Join-Path $Repo 'tools/DeployAgent/Agent.cs'))
$cfg = [IO.File]::ReadAllText((Join-Path $Repo 'tools/DeployAgent/AgentConfig.cs'))
Yes 'the agent holds a Main Deployment to a run of this workflow' ($agent.Contains('public const string PromoteWorkflow = ".github/workflows/promote-main.yml";') -and $agent.Contains('a.Environments.Any(x => x.Name == "Main")'))
Yes '  and main to the Main environment and the live port' ($cfg -match 'DefaultMain\(\) => new\(\)\s*\{\s*GitHubEnvironment = "Main",' -and $cfg.Contains('RequirePort = 7777,') -and $cfg.Contains('Approved = true,'))
$verbs = Get-Content -Raw (Join-Path $Repo 'scripts/vps/gate/verbs.json') | ConvertFrom-Json
$dr = $verbs.verbs.'Deploy-Release'
Yes 'the gate''s Deploy-Release never puts a tag on main' ($null -ne $dr -and -not ('main' -match $dr.params.Environment) -and ('dev' -match $dr.params.Environment) -and (@($dr.fixed) -notcontains 'main'))

Write-Host ''
Write-Host "$script:pass passed, $script:fail failed"
if ($script:fail -gt 0) { exit 1 }
exit 0
