// test-8366-starting-save.js
//
//     node tests/test-8366-starting-save.js
//
// #7515, #8365, #8366: every starting save is built from the engine's
// template save (engine/skymp, skyrim-platform's assets/template.ess), a new
// game of the base game. Skyrim applies a save's change forms over the
// plugins, so a change form there for a record Thornswood-Last.esp or
// Thornswood-Content.esp changes undoes the plugin: on 7 Dec 2026 the template
// turned 14 cut actors back on, ran 379 quests the Last plugin stops (the
// Whiterun gate guard's stop talk among them), and carried 1104 more actor
// and 110 cell states over the plugins. The fork cut those out against one
// content build and keeps that list. Each new content build changes other
// records (the leveled spot picks of #7482 override kept actors the template
// still holds a drawn leveled actor for), so this holds the template at the
// pin to the content build laid here, read from its own recipe and content
// plugin: the fork's skymp5-client/test-template-save-plugin-records.js with
// THORNSWOOD set to this checkout.
//
// It needs the engine checked out at its pin (git submodule update --init
// engine/skymp) and a content build laid over the checkout
// (game/data/last-plugin.recipe). Without either it says SKIP. The merge
// release runs it over the content build it takes, with the fork fetched at
// the pin, and the nightly over the newest one; both set
// THORNSWOOD_FORK_REQUIRED=1, so a fork or a build that is not there is a
// failure there, because a check that did not happen is not a pass.
//
// When it fails, the template at the pin carries state over a record the
// content build changes. In the fork, with this checkout's build laid:
//   node misc/thornswood/plugin-records.js --write <this checkout>
//   node misc/thornswood/template-save.js --write
// then a fork pull request, and the pin.
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const harness = path.join(root, 'engine', 'skymp', 'skymp5-client', 'test-template-save-plugin-records.js');
const recipe = path.join(root, 'game', 'data', 'last-plugin.recipe');
const required = process.env.THORNSWOOD_FORK_REQUIRED === '1';

function missing(what) {
  if (required) {
    console.log('FAIL  ' + what + ' (THORNSWOOD_FORK_REQUIRED is set, so not having it is a failure)');
    process.exitCode = 1;
  } else {
    console.log('SKIP  ' + what + '; the merge release and the nightly run this with both');
    console.log('\n0 passed, 0 failed, 1 skipped');
  }
}

if (!fs.existsSync(path.join(root, 'engine', 'skymp', 'skymp5-client'))) {
  missing('engine/skymp is not checked out here');
} else if (!fs.existsSync(recipe)) {
  missing('no content build is laid here (game/data/last-plugin.recipe)');
} else if (!fs.existsSync(harness)) {
  console.log('FAIL  engine/skymp is checked out but its pin is older than the fork\'s #8365 check: ' + harness);
  process.exitCode = 1;
} else {
  const r = spawnSync(process.execPath, [harness], { stdio: 'inherit', env: { ...process.env, THORNSWOOD: root } });
  process.exitCode = r.status === null ? 1 : r.status;
}
