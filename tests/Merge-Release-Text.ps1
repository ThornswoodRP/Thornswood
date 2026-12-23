<#
  Merge-Release-Text.ps1: merge-release.yml's text as its release job runs it,
  for a harness that holds the release to a rule. Dot-source it:
  . (Join-Path $PSScriptRoot 'Merge-Release-Text.ps1')

  The steps that build, sign and attest a Release's files moved out of the
  workflow into the action .github/actions/build-release (#9810), so a hotfix
  is built by the same ones. A harness that read the workflow alone would no
  longer see them, and one that checks something is NOT there would pass
  without looking.

  Get-MergeReleaseText is the workflow with the action's steps written where
  its one step uses the action: at a workflow step's indent, each
  ${{ inputs.<name> }} as what the workflow hands in, and each
  steps.<id>.outputs.<name> of the action as the step inside it that makes it.
  LF whatever the checkout. It throws when the workflow does not use the
  action exactly once, or hands it an input it does not take.
#>

$script:MergeReleaseRoot = Split-Path -Parent $PSScriptRoot

function Get-BuildReleaseActionText {
    return [IO.File]::ReadAllText([IO.Path]::Combine($script:MergeReleaseRoot, '.github', 'actions', 'build-release', 'action.yml')).Replace("`r", '')
}

function Get-MergeReleaseText {
    $wf = [IO.File]::ReadAllText([IO.Path]::Combine($script:MergeReleaseRoot, '.github', 'workflows', 'merge-release.yml')).Replace("`r", '')
    $act = Get-BuildReleaseActionText

    $uses = @([regex]::Matches($wf, '(?m)^      - name: [^\n]*\n        id: (?<id>[\w-]+)\n(?:        if: [^\n]*\n)?        uses: \./\.github/actions/build-release\n        with:\n(?<with>(?:          [^\n]*\n)+)'))
    if ($uses.Count -ne 1) { throw "merge-release.yml uses .github/actions/build-release $($uses.Count) times, not once" }

    # What the action takes: each input and its default.
    $inputsText = [regex]::Match($act, '(?s)\ninputs:\n(.*?)\noutputs:\n').Groups[1].Value
    $values = @{}
    foreach ($m in [regex]::Matches($inputsText, '(?m)^  ([\w-]+):\n((?:    [^\n]*(?:\n|\z))+)')) {
        $d = [regex]::Match($m.Groups[2].Value, "(?m)^    default: '?(.*?)'?`$")
        $values[$m.Groups[1].Value] = $(if ($d.Success) { $d.Groups[1].Value } else { '' })
    }
    foreach ($m in [regex]::Matches($uses[0].Groups['with'].Value, '(?m)^          ([\w-]+): (.*)$')) {
        if (-not $values.ContainsKey($m.Groups[1].Value)) { throw "merge-release.yml hands build-release '$($m.Groups[1].Value)', which it does not take" }
        $values[$m.Groups[1].Value] = $m.Groups[2].Value
    }
    # What it gives back: each output and the step inside that makes it.
    $outputsText = [regex]::Match($act, '(?s)\noutputs:\n(.*?)\nruns:\n').Groups[1].Value
    $made = @{}
    foreach ($m in [regex]::Matches($outputsText, '(?m)^  ([\w-]+):\n(?:    description:[^\n]*\n)?    value: \$\{\{ (steps\.[\w.-]+) \}\}')) { $made[$m.Groups[1].Value] = $m.Groups[2].Value }

    $at = $act.IndexOf("`n  steps:`n")
    if ($at -lt 0) { throw '.github/actions/build-release/action.yml has no steps' }
    $steps = @($act.Substring($at + "`n  steps:`n".Length).TrimEnd("`n") -split "`n" | ForEach-Object { if ($_) { '  ' + $_ } else { $_ } }) -join "`n"
    $steps = [regex]::Replace($steps, '\$\{\{ inputs\.([\w-]+) \}\}', { param($m)
            $n = $m.Groups[1].Value
            if (-not $values.ContainsKey($n)) { throw "build-release reads the input '$n', which it does not name" }
            $values[$n] })
    $steps = [regex]::Replace($steps, '\binputs\.([\w-]+)', { param($m)
            $n = $m.Groups[1].Value
            if (-not $values.ContainsKey($n)) { return $m.Value }
            $w = [regex]::Match($values[$n], '^\$\{\{ (.*) \}\}$')
            if ($w.Success) { $w.Groups[1].Value } else { "'" + $values[$n] + "'" } })

    $u = $uses[0]
    $text = $wf.Substring(0, $u.Index) + $steps + "`n" + $wf.Substring($u.Index + $u.Length)
    $id = [regex]::Escape($u.Groups['id'].Value)
    return [regex]::Replace($text, "\bsteps\.$id\.outputs\.([\w-]+)", { param($m)
            $n = $m.Groups[1].Value
            if (-not $made.ContainsKey($n)) { throw "merge-release.yml reads '$n' from build-release, which does not give it" }
            $made[$n] })
}
