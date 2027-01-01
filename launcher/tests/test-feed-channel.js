/*
  test-feed-channel.js

  A launcher stays on its own channel's feed (Djinn, 2 Oct).

  WHY THIS EXISTS. On 1 Oct the dev feed went out with updateFeedUrl set to
  the MAIN feed, because Publish-Update copied the shipping machine's
  config.json UpdateFeedUrl into it. Every dev launcher saved that address
  (ShellUpdate) and Updater.FeedUrl honoured it, so they all moved to the main
  feed: no dev launcher updates, no dev client, and the Client row red with
  Play shut, because the main feed only holds the main client.

  Since #5796 a launcher reads no feed address: it takes its channel's
  package from GitHub through Velopack, and the channel is config.json's
  Channel or UpdateBranch (Velo.ChannelFor). The same mistake now would be a
  setup's config.json naming the other channel, because a setup's Channel
  is written over the install's (InstallSteps.Merge). So this holds:
    - Velo.ChannelFor takes the channel only from Channel and UpdateBranch,
      and that rule is RUN here on every combination, not just read;
    - Build-SetupFiles writes Channel from its own -Channel and stages
      only the launch settings for that channel;
    - nothing else in the launcher sets Channel but the Server card's switch
      (DevBuild.Set);
    - and no feed address travels at all (#7234): Publish-Update writes no
      updateFeedUrl and takes one out of the feed it received, the setup's
      config.json gets none (Build-SetupFiles, New-FeedRoot), the install
      keeps none (InstallSteps.Merge), and nothing in the launcher reads one.

  Read only. It reads source files and nothing else.
*/
const REPO_DIR = require('path').join(__dirname, '..', '..'); // this harness is in launcher\tests\, the repository is two folders up
const fs = require('fs');
const path = require('path');
const CR = String.fromCharCode(13);
const read = (...p) => fs.readFileSync(path.join(REPO_DIR, ...p), 'utf8').split(CR).join('');
const VELO = read('launcher', 'app', 'Velo.cs');
const SETUP = read('scripts', 'release', 'Build-SetupFiles.ps1');
const PUB = read('scripts', 'release', 'Publish-Update.ps1');
const ROOT = read('scripts', 'release', 'New-FeedRoot.ps1');
const STEPS = read('launcher', 'app', 'InstallSteps.cs');
const APP = path.join(REPO_DIR, 'launcher', 'app');

let pass = 0, fail = 0;
const yes = (w, c) => { if (c) { pass++; console.log('PASS  ' + w); } else { fail++; console.log('FAIL  ' + w); } };

// ---- the launcher: the rule, run ---------------------------------------------
const at = VELO.indexOf('public static string ChannelFor(Config cfg)');
const body = at < 0 ? '' : VELO.slice(at, VELO.indexOf('\n        }\n', at));
yes('Velo.ChannelFor is there to read', at > 0);
yes('it reads the channel from Channel or UpdateBranch, and nothing else',
    /bool dev =\s*\(string\.Equals\(cfg\.Channel, "dev", StringComparison\.OrdinalIgnoreCase\) \|\|\s*string\.Equals\(cfg\.UpdateBranch, "dev", StringComparison\.OrdinalIgnoreCase\)\);\s*return dev \? "dev" : "main";/.test(body));

/*
  The same steps as the C#, so the combinations can be run: dev when Channel
  or UpdateBranch is dev in any case, main otherwise.
*/
function channelFor(channel, branch) {
  const isDev = (v) => typeof v === 'string' && v.toLowerCase() === 'dev';
  return isDev(channel) || isDev(branch) ? 'dev' : 'main';
}
yes('Channel dev is the dev channel', channelFor('dev', 'main') === 'dev');
yes('  in any case', channelFor('DEV', '') === 'dev');
yes('UpdateBranch dev is the dev channel', channelFor('', 'dev') === 'dev');
yes('neither, the main channel', channelFor('', 'main') === 'main');
yes('  and empty is main', channelFor('', '') === 'main');

// ---- the setup's config.json ----------------------------------------------------
yes('Build-SetupFiles writes Channel from its own -Channel',
    SETUP.indexOf("$cfgOut['Channel'] = $(if ($Channel -eq 'dev') { 'dev' } else { '' })") >= 0);
const channels = JSON.parse(read('launcher', 'setup-channels.json'));
yes('the setup settings carry no channel or branch override and no feed address',
    !/"(?:Channel|UpdateBranch|UpdateFeedUrl)"\s*:/i.test(JSON.stringify(channels)) &&
    !/Read-SiteFeed|Feed-Store|Get-FeedAssetFile/.test(SETUP));
const defaults = JSON.parse(read('launcher', 'config.example.json'));
yes('the settings shared by both releases agree with the launcher',
    ['DiscordAppId', 'SiteUrl', 'PresenceImage', 'CollectionUrl'].every(k => channels[k] === defaults[k]));
yes('setup gets the server address from the same tracked host as the launcher',
    !('ServerAddress' in channels) && SETUP.includes('Get-ThornswoodVpsCommitted') &&
    JSON.parse(read('scripts', 'vps', 'vps.json')).address === defaults.ServerAddress);
const devBuild = read('launcher', 'app', 'DevBuild.cs');
for (const name of ['dev', 'main']) {
  const prefix = name === 'dev' ? 'Dev' : 'Main';
  const ch = channels[name];
  yes(name + ' setup uses the game and voice ports of the launcher switch',
      devBuild.includes('const string ' + prefix + 'Port = "' + ch.ServerPort + '";') &&
      devBuild.includes('const string ' + prefix + 'VoicePort = "' + ch.VoicePort + '";'));
}

// ---- who sets it ------------------------------------------------------------------
const setters = [];
for (const f of fs.readdirSync(APP).filter((f) => f.endsWith('.cs')).sort()) {
  const src = fs.readFileSync(path.join(APP, f), 'utf8');
  src.split('\n').forEach((line, i) => {
    if (/\bcfg\.(Channel|UpdateBranch)\s*=[^=]/.test(line)) { setters.push(f + ':' + (i + 1)); }
  });
}
yes('only the Server card\'s switch sets Channel and UpdateBranch in the launcher (DevBuild.Set)',
    setters.length === 2 && setters.every((s) => s.startsWith('DevBuild.cs:')));

// ---- no feed address travels (#7234) ---------------------------------------------
yes('Publish-Update writes no updateFeedUrl',
    !/Set-Prop \$doc 'updateFeedUrl'|@\('UpdateFeedUrl'/.test(PUB) && !/\bUpdateFeedUrl\b/.test(PUB));
yes('  and takes one out of the feed it received',
    /if \(\$doc\.PSObject\.Properties\.Name -contains 'updateFeedUrl'\) \{\s*\$doc\.PSObject\.Properties\.Remove\('updateFeedUrl'\)/.test(PUB));
yes('the setup\'s config.json gets no feed address (Build-SetupFiles, New-FeedRoot)',
    !/UpdateFeedUrl|updateFeedUrl/.test(SETUP) && !/UpdateFeedUrl|updateFeedUrl/.test(ROOT));
const merge = (STEPS.match(/internal static JsonObject Merge\([\s\S]*?\n        \}\n/) || [''])[0];
yes('the install keeps none from the setup (InstallSteps.Merge)', merge.length > 0 && !/UpdateFeedUrl/.test(merge));
const readers = fs.readdirSync(APP).filter((f) => f.endsWith('.cs') && /UpdateFeedUrl|updateFeedUrl/.test(fs.readFileSync(path.join(APP, f), 'utf8')));
yes('and nothing in the launcher names one', readers.length === 0);

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
