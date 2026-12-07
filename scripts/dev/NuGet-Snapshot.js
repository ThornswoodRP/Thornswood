/*
  NuGet-Snapshot.js

      node scripts/dev/NuGet-Snapshot.js --projects <list file> --sha <commit> --ref <ref> --run <run id> > snapshot.json

  Builds the NuGet part of the repository's dependency graph from what
  dotnet restore resolved, as the snapshot GitHub's dependency submission
  API takes (#6380). .github\workflows\dependency-snapshot.yml restores
  every project, runs this, and sends what it prints from main alone.

  Before this, GitHub's own "Automatic Dependency Submission (NuGet)" sent
  the snapshot. It runs on every push to every branch, merge queue and pull
  request branches included, where a snapshot does nothing for Dependabot's
  alerts, which read main's graph alone. On 30 Nov 2026, all 40 of its
  failures in two weeks were on such branches, and each marked that pull
  request or queue run red. It is GitHub's dynamic workflow, so no file here
  could change where it ran; Patrick ruled on 6 Dec 2026 that it is turned
  off once this runs from main.

  The list file has one project a line: the project's path from the
  repository root, a tab, then its project.assets.json, as MSBuild's
  ProjectAssetsFile names it after the restore. Each project is one
  manifest, named by its path. Every package any of its restore targets
  resolved is in it, at the version resolved, with the packages it depends on
  in that same target; a package the project names itself, and every
  runtime or targeting pack the SDK downloads for it (downloadDependencies),
  is direct, and the rest are indirect. Project references are not packages
  and are left out; their packages come in through the projects that
  reference them. A dependency the target does not hold as a package was
  pruned by the SDK because the framework itself supplies it, so it is no
  package of this project's either.

  Prints the snapshot as JSON. Exits 1, naming the project, when a project's
  assets file is not there or does not read as a restore's, since a
  snapshot without it would tell GitHub that project's packages are gone.
  Reads only. tests\test-6380-nuget-snapshot.js runs it.
*/
'use strict';
const fs = require('fs');

const DETECTOR = {
  name: 'Thornswood NuGet snapshot',
  version: '1',
  url: 'https://github.com/ThornswoodRP/Thornswood/blob/main/scripts/dev/NuGet-Snapshot.js',
};
const CORRELATOR = 'dependency-snapshot nuget';

function fail(why) {
  const e = new Error(why);
  e.snapshot = true;
  throw e;
}

function purl(name, version) {
  return 'pkg:nuget/' + encodeURIComponent(name) + '@' + encodeURIComponent(version);
}

// "[10.0.15, 10.0.15]" or "[10.0.15]": the one version a download names.
function exactVersion(range, project, name) {
  const m = /^\[\s*([^,\]\s]+)\s*(?:,\s*([^,\]\s]+)\s*)?\]$/.exec(String(range || ''));
  if (!m || (m[2] !== undefined && m[2] !== m[1])) { fail(project + ': the download of ' + name + ' names "' + range + '", not one version'); }
  return m[1];
}

function manifest(project, assets) {
  if (!assets || typeof assets !== 'object' || !assets.targets || typeof assets.targets !== 'object' ||
      !assets.project || !assets.project.frameworks || typeof assets.project.frameworks !== 'object') {
    fail(project + ': its assets file has no targets or no project frameworks, so it is not a restore\'s');
  }
  const direct = new Set();
  const downloads = [];
  for (const fw of Object.values(assets.project.frameworks)) {
    for (const [name, dep] of Object.entries((fw && fw.dependencies) || {})) {
      if (!dep || dep.target === undefined || String(dep.target).toLowerCase() === 'package') { direct.add(name.toLowerCase()); }
    }
    for (const d of (fw && fw.downloadDependencies) || []) {
      downloads.push({ name: d.name, version: exactVersion(d.version, project, d.name) });
    }
  }

  const resolved = {};
  const add = (name, version, relationship) => {
    const key = purl(name, version);
    if (!resolved[key]) { resolved[key] = { package_url: key, relationship: relationship, dependencies: [] }; }
    else if (relationship === 'direct') { resolved[key].relationship = 'direct'; }
    return resolved[key];
  };

  for (const [target, libs] of Object.entries(assets.targets)) {
    if (!libs || typeof libs !== 'object') { fail(project + ': target ' + target + ' is not a list of libraries'); }
    const byName = new Map();
    for (const [id, lib] of Object.entries(libs)) {
      if (!lib || lib.type !== 'package') { continue; }
      const at = id.lastIndexOf('/');
      if (at <= 0 || at === id.length - 1) { fail(project + ': target ' + target + ' holds "' + id + '", not Name/Version'); }
      byName.set(id.slice(0, at).toLowerCase(), { name: id.slice(0, at), version: id.slice(at + 1), lib: lib });
    }
    for (const p of byName.values()) {
      const node = add(p.name, p.version, direct.has(p.name.toLowerCase()) ? 'direct' : 'indirect');
      for (const depName of Object.keys(p.lib.dependencies || {})) {
        const dep = byName.get(depName.toLowerCase());
        if (!dep) { continue; }
        const key = purl(dep.name, dep.version);
        if (node.dependencies.indexOf(key) < 0) { node.dependencies.push(key); }
      }
    }
  }
  for (const d of downloads) { add(d.name, d.version, 'direct'); }

  for (const node of Object.values(resolved)) { node.dependencies.sort(); }
  const sorted = {};
  for (const key of Object.keys(resolved).sort()) { sorted[key] = resolved[key]; }
  return { name: project, file: { source_location: project }, resolved: sorted };
}

function readList(text) {
  const projects = [];
  for (const raw of String(text).split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (!line.trim()) { continue; }
    const tab = line.indexOf('\t');
    if (tab <= 0 || tab === line.length - 1) { fail('the list line "' + line + '" is not a project, a tab and its assets file'); }
    projects.push({ project: line.slice(0, tab).replace(/\\/g, '/'), assets: line.slice(tab + 1) });
  }
  if (!projects.length) { fail('the list names no project'); }
  return projects;
}

function snapshot(projects, readAssets, opts) {
  const manifests = {};
  for (const p of projects) {
    if (manifests[p.project]) { fail(p.project + ' is listed twice'); }
    manifests[p.project] = manifest(p.project, readAssets(p));
  }
  return {
    version: 0,
    sha: opts.sha,
    ref: opts.ref,
    job: { correlator: CORRELATOR, id: String(opts.run) },
    detector: DETECTOR,
    scanned: opts.scanned || new Date().toISOString(),
    manifests: manifests,
  };
}

// MSBuild on Linux reads a backslash in a path as a separator, and the
// launcher's Directory.Build.props writes its obj folder with them, so the
// path it names can hold both.
function assetsPath(assets, platform) {
  return platform === 'win32' ? assets : String(assets).replace(/\\/g, '/');
}

function fromDisk(p) {
  let text;
  try { text = fs.readFileSync(assetsPath(p.assets, process.platform), 'utf8'); }
  catch (e) { fail(p.project + ': its assets file ' + p.assets + ' is not there; did dotnet restore run on it?'); }
  try { return JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch (e) { fail(p.project + ': its assets file ' + p.assets + ' does not read as JSON'); }
}

module.exports = { CORRELATOR, DETECTOR, purl, manifest, readList, snapshot, assetsPath };

if (require.main === module) {
  const args = process.argv.slice(2);
  const arg = (name) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : undefined; };
  try {
    const opts = { sha: arg('--sha'), ref: arg('--ref'), run: arg('--run'), scanned: arg('--scanned') };
    if (!/^[0-9a-f]{40}$/.test(opts.sha || '')) { fail('--sha must be a full commit id'); }
    if (!/^refs\/heads\/\S+$/.test(opts.ref || '')) { fail('--ref must be refs/heads/<branch>'); }
    if (!/^\d+$/.test(opts.run || '')) { fail('--run must be the run id'); }
    const list = arg('--projects');
    if (!list) { fail('--projects names no list file'); }
    process.stdout.write(JSON.stringify(snapshot(readList(fs.readFileSync(list, 'utf8')), fromDisk, opts), null, 2) + '\n');
  } catch (e) {
    if (!e.snapshot) { throw e; }
    console.error('nuget-snapshot: ' + e.message);
    process.exitCode = 1;
  }
}
