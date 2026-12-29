// PapyrusEventList.js
//
//     node scripts\dev\PapyrusEventList.js            say whether the record is the fork's list at the pin
//     node scripts\dev\PapyrusEventList.js --write    write the record from the fork at the pin
//     node scripts\dev\PapyrusEventList.js --commit <sha> --fork <folder>
//
// The fork's event list, both halves, read out of the fork's source at one
// commit (issue #503). A game script fires only where both halves let it:
//
//   THE CLIENT. skyrim-platform's FridaHooks.cpp, OnSendEventEnter, hooks the
//   game's Papyrus SendEvent on each person's machine. With the blocker on
//   (skymp5-client's blockPapyrusEventsService.ts turns it on) it blanks every
//   event name but the ones it compares against, unless a script on the same
//   object carries one of the exempt names. A script that runs here runs on
//   that one machine, and nobody else sees what it does.
//
//   THE SERVER. The server's own Papyrus machine is sent the names every
//   SendPapyrusEvent call in skymp5-server\cpp spells out. It attaches a
//   script to a placed reference, from that reference's record and its base
//   record, and since fork #282 (issues #8191, #8192) to a quest, its aliases
//   and a magic effect on an actor, each sent the events its own code names
//   and an alias or effect also the events of what it is on. It attaches a
//   script only when its script storage has it:
//   ScriptStorageFactory.cpp builds that storage from the built in scripts
//   (skymp5-server\standard_scripts, compiled into the binary), the data\scripts
//   folder (the fork's skymp5-scripts\pex, which the server build copies there)
//   any archive the "archives" setting names and, once the fork reads it (issue
//   #5035), any folder the "scriptFolders" setting names. InitScripts drops a
//   few scripts by name and, while the fork still had it, every script but
//   Sweet* on a form below 05000000 in an exterior with
//   disableVanillaScriptsInExterior on.
//
// records\papyrus-events.json is the list. scripts\dev\Audit-PapyrusEvents.py
// judges the load order against it, and game\tests\test-papyrus-event-list.js holds
// it to the fork at the pin the repository names. The fork is read from git's
// objects at that commit (git show), never from the working tree, so a fork
// checked out at another commit reads the same.
//
// What the source says in a shape this does not know (a new string in the
// blocker, a SendPapyrusEvent whose name it cannot read, a new storage) is an
// error, not a guess. The parts too intricate to read as a list (the blocker's
// body, the storage factory, InitScripts) are also held by a fingerprint of
// their code with comments and spacing taken out, so any change to them shows.
//
// Read only, apart from the record --write writes. Exit codes: 0 the record is
// the list (or was written), 1 it is not, 2 the fork cannot be read at the
// commit.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const REPO = path.resolve(__dirname, '..', '..');
const RECORD = path.join(REPO, 'records', 'papyrus-events.json');

const FILES = {
  blocker: 'skyrim-platform/src/platform_se/skyrim_platform/FridaHooks.cpp',
  service: 'skymp5-client/src/services/services/blockPapyrusEventsService.ts',
  clientIndex: 'skymp5-client/src/index.ts',
  storage: 'skymp5-server/cpp/server_guest_lib/script_storages/ScriptStorageFactory.cpp',
  serverCmake: 'skymp5-server/CMakeLists.txt',
  refr: 'skymp5-server/cpp/server_guest_lib/MpObjectReference.cpp',
  worldState: 'skymp5-server/cpp/server_guest_lib/WorldState.h',
  worldStateCpp: 'skymp5-server/cpp/server_guest_lib/WorldState.cpp',
  quests: 'skymp5-server/cpp/server_guest_lib/Quests.cpp',
  effects: 'skymp5-server/cpp/server_guest_lib/MagicEffectScripts.cpp',
};
const STANDARD_DIR = 'skymp5-server/standard_scripts';
const DATA_PEX_DIR = 'skymp5-scripts/pex';
const SERVER_CPP = 'skymp5-server/cpp';
// Game natives that put a bounty on somebody, jail them, report a crime or
// take a bounty off. A script that calls one the server has not registered
// does nothing there, so the record says which of them it has (#8866).
const BOUNTY_NATIVES = ['ModCrimeGold', 'PayCrimeGold', 'PlayerPayCrimeGold', 'SendAssaultAlarm',
  'SendPlayerToJail', 'SendStealAlarm', 'SendTrespassAlarm', 'SetCrimeGold', 'SetCrimeGoldViolent'];
// Where a native is registered: a script class by AddMethod or AddStatic,
// which IPapyrusClass.h hands to RegisterFunction, a script class that calls
// RegisterFunction itself (registeredDirectly), and the gamemode's own.
const REGISTERS = ['AddMethod(', 'AddStatic(', 'RegisterFunction('];
const REGISTER_FILES = {
  helper: 'skymp5-server/cpp/server_guest_lib/script_classes/IPapyrusClass.h',
  addon: 'skymp5-server/cpp/addon/ScampServer.cpp',
};
// The searches readClient and readServer make, read together up front.
const SEARCHES = [
  ['blockPapyrusEvents(false)', 'skymp5-client/src'],
  ['SendPapyrusEvent', SERVER_CPP],
  ['AddObject(', SERVER_CPP],
  ['disableVanillaScriptsInExterior', 'skymp5-server'],
].concat(REGISTERS.map(function (n) { return [n, SERVER_CPP]; }));

// ------------------------------------------------------------- reading git --

function gitIn(dir, args) {
  return execFileSync('git', ['-C', dir].concat(args),
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
}

// The commit engine\skymp is pinned to in HEAD's tree.
function pinOf(repo) {
  return gitIn(repo || REPO, ['rev-parse', 'HEAD:engine/skymp']).trim();
}

// The fork folder: SKYMP when set, else the submodule.
function forkDir(repo) {
  return process.env.SKYMP || path.join(repo || REPO, 'engine', 'skymp');
}

// Whether the fork folder's git has this commit's objects.
function hasCommit(fork, commit) {
  try {
    if (!fs.existsSync(fork)) { return false; }
    return gitIn(fork, ['cat-file', '-t', commit]).trim() === 'commit';
  } catch (e) {
    return false;
  }
}

// What the reader reads at one commit. Each git started on the build box is
// a process, two behind Git's cmd\git.exe, and a Defender scan, and one list
// was about fifteen of them, a git show for every file and a git grep for
// every name (#3835). So the files, the folder listings and the searches a
// list needs are each read in one git (prefetch), and kept; a read nothing
// asked for beforehand still works, in a git of its own.
function Source(fork, commit) {
  this.fork = fork;
  this.commit = commit;
  this.blobs = {};   // path -> text, or null where the commit has no file there
  this.listed = {};  // folder -> its file names
  this.found = {};   // needle + '\0' + folder -> the files that hold it
}
const has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

// Files' text at the commit, from one git cat-file --batch.
Source.prototype.read = function (rels) {
  const self = this;
  const want = rels.filter(function (r) { return !has(self.blobs, r); });
  if (!want.length) { return; }
  const out = execFileSync('git', ['-C', this.fork, 'cat-file', '--batch'], {
    input: want.map(function (r) { return self.commit + ':' + r + '\n'; }).join(''),
    stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 });
  let at = 0;
  want.forEach(function (r) {
    const nl = out.indexOf(10, at);
    const head = out.toString('utf8', at, nl);
    at = nl + 1;
    // "<object> <type> <size>", or "<what was asked> missing".
    const m = /^[0-9a-f]{40,64} (\w+) (\d+)$/.exec(head);
    if (!m) { self.blobs[r] = null; return; }
    const size = Number(m[2]);
    self.blobs[r] = m[1] === 'blob' ? out.toString('utf8', at, at + size) : null;
    at += size + 1;
  });
};
Source.prototype.show = function (rel) {
  this.read([rel]);
  if (this.blobs[rel] === null) { throw new Error(rel + ' is not a file at ' + this.commit); }
  return this.blobs[rel].split('\r').join('');
};

// The names in folders at the commit, from one git ls-tree.
Source.prototype.list = function (dirs) {
  const self = this;
  const want = dirs.filter(function (d) { return !has(self.listed, d); });
  if (!want.length) { return; }
  want.forEach(function (d) { self.listed[d] = []; });
  gitIn(this.fork, ['ls-tree', '--name-only', this.commit].concat(want.map(function (d) { return d + '/'; })))
    .split('\n').map(function (s) { return s.trim(); }).filter(Boolean).forEach(function (p) {
      want.forEach(function (d) {
        if (p.indexOf(d + '/') === 0) { self.listed[d].push(p.split('/').pop()); }
      });
    });
};
Source.prototype.names = function (dir) {
  this.list([dir]);
  return this.listed[dir].slice();
};

// Files under folders whose text holds fixed strings at the commit, for
// every [needle, folder] pair, from one git grep that prints each matching
// line, which is then put on the needles it holds.
Source.prototype.search = function (pairs) {
  const self = this;
  const want = pairs.filter(function (p) { return !has(self.found, p[0] + '\0' + p[1]); });
  if (!want.length) { return; }
  want.forEach(function (p) { self.found[p[0] + '\0' + p[1]] = []; });
  const needles = sortedUnique(want.map(function (p) { return p[0]; }));
  const dirs = sortedUnique(want.map(function (p) { return p[1]; }));
  let out = '';
  try {
    out = gitIn(this.fork, ['grep', '-z', '-a', '-n', '-F']
      .concat([].concat.apply([], needles.map(function (n) { return ['-e', n]; })))
      .concat([this.commit, '--']).concat(dirs));
  } catch (e) {
    if (e.status !== 1) { throw e; }   // 1: no line holds any of them
  }
  // "<commit>:<path>\0<line>\0<text>", a line each.
  out.split('\n').forEach(function (line) {
    const f = line.split('\0');
    if (f.length < 3) { return; }
    const file = f[0].slice(f[0].indexOf(':') + 1);
    const text = f.slice(2).join('\0');
    want.forEach(function (p) {
      const hits = self.found[p[0] + '\0' + p[1]];
      if (file.indexOf(p[1] + '/') === 0 && text.indexOf(p[0]) >= 0 && hits.indexOf(file) < 0) { hits.push(file); }
    });
  });
};
Source.prototype.grepFiles = function (needle, dir) {
  this.search([[needle, dir]]);
  return this.found[needle + '\0' + dir].slice();
};

// ---------------------------------------------------------- reading C++ --

// Code with its comments taken out. Strings are kept whole.
function stripComments(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const c = text[i], n = text[i + 1];
    if (c === '/' && n === '/') {
      while (i < text.length && text[i] !== '\n') { i++; }
    } else if (c === '/' && n === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) { i++; }
      i += 2;
    } else if (c === '"' || (c === '\'' && !/[0-9A-Za-z_]/.test(text[i - 1] || ''))) {
      const q = c;
      out += c; i++;
      while (i < text.length && text[i] !== q) {
        if (text[i] === '\\') { out += text[i]; i++; }
        out += text[i]; i++;
      }
      out += q; i++;
    } else {
      out += c; i++;
    }
  }
  return out;
}

function braceBody(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') { depth++; }
    else if (text[i] === '}') { depth--; if (depth === 0) { return text.slice(open + 1, i); } }
  }
  return null;
}

// The body of the function whose header is `header`, comments out.
function functionBody(code, header, where) {
  const a = code.indexOf(header);
  if (a < 0) { throw new Error(where + ': ' + header + ' is not there'); }
  const open = code.indexOf('{', a + header.length);
  const body = open < 0 ? null : braceBody(code, open);
  if (body === null) { throw new Error(where + ': the body of ' + header + ' does not close'); }
  return body;
}

function firstArg(text, start) {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      i++;
      while (i < text.length && text[i] !== '"') { if (text[i] === '\\') { i++; } i++; }
    } else if (c === '(') { depth++; }
    else if (c === ')') { if (depth === 0) { return text.slice(start, i).trim(); } depth--; }
    else if (c === ',' && depth === 0) { return text.slice(start, i).trim(); }
  }
  return null;
}

function literals(code) {
  const out = [];
  const re = /"((?:[^"\\]|\\.)*)"/g;
  let m;
  while ((m = re.exec(code)) !== null) { out.push(m[1]); }
  return out;
}

// A fingerprint of code that ignores comments and spacing.
function fingerprint(code) {
  const flat = stripComments(code).replace(/\s+/g, ' ').trim();
  return crypto.createHash('sha256').update(flat, 'utf8').digest('hex');
}

function sortedUnique(list) {
  return list.filter(function (n, i, a) { return a.indexOf(n) === i; })
    .sort(function (a, b) { return a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0; });
}

// ------------------------------------------------------------ the client --

function readClient(src) {
  const frida = stripComments(src.show(FILES.blocker));
  const body = functionBody(frida, 'void OnSendEventEnter(GumInvocationContext* ic)', FILES.blocker);

  const letsThrough = [];
  let m;
  const pass = /strcmp\(\s*\*eventName\s*,\s*"([^"]+)"\s*\)\s*!=\s*0/g;
  while ((m = pass.exec(body)) !== null) { letsThrough.push(m[1]); }

  // The SkyUI test: a pointer named for the prefix, then its characters
  // compared one by one, with case.
  const prefixes = [];
  const pre = /const\s+char\s*\*\s*(\w+)\s*=\s*"([^"]+)"\s*;/g;
  while ((m = pre.exec(body)) !== null) {
    const v = m[1], lit = m[2];
    const len = new RegExp('strlen\\(\\s*name\\s*\\)\\s*>=\\s*' + lit.length + '\\b').test(body);
    let every = true;
    for (let i = 0; i < lit.length; i++) {
      if (!new RegExp('name\\[' + i + '\\]\\s*==\\s*' + v + '\\[' + i + '\\]').test(body)) { every = false; }
    }
    if (!len || !every) { throw new Error(FILES.blocker + ': "' + lit + '" is not compared as a prefix of the script name in a way this reads'); }
    prefixes.push(lit);
  }

  const exemptNames = [];
  const named = /stricmp\(\s*name\s*,\s*"([^"]+)"\s*\)/g;
  while ((m = named.exec(body)) !== null) { exemptNames.push(m[1]); }

  // Every string in the hook has to be one of those, or the empty name it
  // blanks with.
  const known = letsThrough.concat(prefixes, exemptNames, ['']);
  const unknown = literals(body).filter(function (s) { return known.indexOf(s) < 0; });
  if (unknown.length) {
    throw new Error(FILES.blocker + ': OnSendEventEnter has strings this cannot place: ' +
      unknown.map(function (s) { return '"' + s + '"'; }).join(', '));
  }
  if (!/gum_invocation_context_replace_nth_argument\(\s*ic\s*,\s*2\s*,/.test(body)) {
    throw new Error(FILES.blocker + ': OnSendEventEnter no longer replaces the event name');
  }
  // Since fork 7f3ab90c (Thornswood #9073) the hook first marks, for its own
  // leave half, that nothing was told yet (*EnterTold(ic) = false); that
  // mark lets no event through and blocks none, so it is read past.
  if (!/^\s*(?:\*\s*\w+\(\s*ic\s*\)\s*=\s*false\s*;\s*)*if\s*\(\s*Override::IsOverriden\(\)\s*\)\s*\{\s*return\s*;\s*\}/.test(body)) {
    throw new Error(FILES.blocker + ': OnSendEventEnter no longer starts by returning during a Skyrim Platform call');
  }

  // Who turns it on, and that nothing in the client turns it off.
  const service = src.show(FILES.service);
  const index = stripComments(src.show(FILES.clientIndex));
  const on = /blockPapyrusEvents\(\s*true\s*\)/.test(stripComments(service)) &&
             /new\s+BlockPapyrusEventsService\s*\(/.test(index);
  const offIn = src.grepFiles('blockPapyrusEvents(false)', 'skymp5-client/src');

  return {
    blockerOn: on && offIn.length === 0,
    letsThrough: sortedUnique(letsThrough),
    exemptPrefixes: sortedUnique(prefixes),
    exemptPrefixCase: 'kept',
    exemptNames: sortedUnique(exemptNames),
    exemptNameCase: 'ignored',
    neverBlanksDuringASkyrimPlatformCall: true,
    blockerFingerprint: fingerprint(body),
    serviceFingerprint: fingerprint(service),
  };
}

// ------------------------------------------------------------ the server --

function readServer(src) {
  // Every name a Papyrus event is sent under, read off every call.
  const sends = [], unread = [];
  const sending = src.grepFiles('SendPapyrusEvent', SERVER_CPP);
  src.read(sending.filter(function (f) { return /\.cpp$/.test(f); }));
  sending.forEach(function (file) {
    if (!/\.cpp$/.test(file)) { return; }
    const read = papyrusSends(stripComments(src.show(file)), path.basename(file));
    read.names.forEach(function (n) { sends.push(n); });
    read.unread.forEach(function (n) { unread.push(n); });
  });
  if (unread.length) {
    throw new Error('a SendPapyrusEvent call sends a name this cannot read: ' + unread.join('; '));
  }

  // Where scripts are loaded from.
  const storage = stripComments(src.show(FILES.storage));
  const kinds = ['DirectoryScriptStorage', 'BsaArchiveScriptStorage', 'AssetsScriptStorage'];
  const made = [];
  const mk = /make_shared<(\w+ScriptStorage)>/g;
  let m;
  while ((m = mk.exec(storage)) !== null) { made.push(m[1]); }
  const odd = made.filter(function (k) { return k !== 'CombinedScriptStorage' && kinds.indexOf(k) < 0; });
  if (odd.length) { throw new Error(FILES.storage + ': a script storage this does not know: ' + odd.join(', ')); }
  kinds.forEach(function (k) {
    if (made.indexOf(k) < 0) { throw new Error(FILES.storage + ': no ' + k + ' any more'); }
  });
  if (!/\/\s*"scripts"\s*\)/.test(storage)) { throw new Error(FILES.storage + ': the folder is no longer dataDir/scripts'); }
  if (!/"archives"/.test(storage)) { throw new Error(FILES.storage + ': archives no longer come from the "archives" setting'); }
  // Folders of loose game scripts the "scriptFolders" setting names (fork
  // #267, issue #5035). Read only when the factory makes a folder storage
  // for that setting, not merely names it.
  const foldersSetting = /"scriptFolders"/.test(storage);

  // CMake comments start with #; a C reader would take standard_scripts/* for one.
  const cmake = src.show(FILES.serverCmake).replace(/#[^\n]*/g, '');
  if (!/file\(\s*GLOB_RECURSE\s+standard_scripts[\s\S]*?standard_scripts\/\*/.test(cmake) ||
      !/cmrc_add_resource_library\(\s*server_standard_scripts\s+\$\{standard_scripts\}/.test(cmake)) {
    throw new Error(FILES.serverCmake + ': the built in scripts are no longer every file in standard_scripts');
  }
  const stem = function (f) { return f.replace(/\.pex$/i, ''); };
  const builtIn = sortedUnique(src.names(STANDARD_DIR).filter(function (f) { return /\.pex$/i.test(f); }).map(stem));
  const dataScripts = sortedUnique(src.names(DATA_PEX_DIR).filter(function (f) { return /\.pex$/i.test(f); }).map(stem));

  // What gets attached, and what is dropped.
  const refr = stripComments(src.show(FILES.refr));
  const init = functionBody(refr, 'void MpObjectReference::InitScripts()', FILES.refr);
  if (!/for\s*\(\s*auto\s+record\s*:\s*\{\s*base\.rec\s*,\s*refr\.rec\s*\}\s*\)/.test(init)) {
    throw new Error(FILES.refr + ': InitScripts no longer reads a reference\'s own record and its base record');
  }
  // Every place that hands the machine an object to attach scripts to, and
  // what each one attaches them to. A placed reference (InitScripts), and
  // since fork #282 (issues #8191 and #8192) a quest and its aliases
  // (Quests.cpp) and a magic effect on an actor (MagicEffectScripts.cpp).
  // Any other place is a shape this does not know.
  const ATTACHERS = {};
  ATTACHERS[FILES.refr] = { kinds: ['references'], functions: ['void MpObjectReference::InitScripts()'] };
  ATTACHERS[FILES.quests] = {
    kinds: ['aliases', 'quests'],
    functions: ['void QuestGameObject::AttachQuestScripts()',
                'void QuestGameObject::AttachAliasScripts('],
  };
  ATTACHERS[FILES.effects] = {
    kinds: ['magicEffects'],
    functions: ['void MagicEffectScripts::OnEffectApplied('],
  };
  const attachers = src.grepFiles('AddObject(', SERVER_CPP).filter(function (f) { return /\.cpp$/.test(f); });
  const unknown = attachers.filter(function (f) { return !has(ATTACHERS, f); });
  if (unknown.length || attachers.indexOf(FILES.refr) < 0) {
    throw new Error('scripts are attached somewhere this does not know: ' + attachers.join(', '));
  }
  const attachesTo = [];
  let attachCode = init;
  attachers.sort().forEach(function (file) {
    ATTACHERS[file].kinds.forEach(function (k) { attachesTo.push(k); });
    if (file === FILES.refr) { return; }
    const code = stripComments(src.show(file));
    ATTACHERS[file].functions.forEach(function (sig) {
      attachCode += '\n' + functionBody(code, sig, file);
    });
  });
  const drops = [];
  const dn = /stricmp\(\s*val\.data\(\)\s*,\s*"([^"]+)"\s*\)/g;
  while ((m = dn.exec(init)) !== null) { drops.push(m[1]); }
  const sweet = /kPrefix\s*=\s*"([^"]+)"/.exec(init);
  const below = /GetFormId\(\)\s*<\s*(0x[0-9A-Fa-f]+)/.exec(init);
  const ws = stripComments(src.show(FILES.worldState));
  const flag = /bool\s+disableVanillaScriptsInExterior\s*=\s*(true|false)\s*;/.exec(ws);
  // The exterior rule (upstream's hack that kept only Sweet* scripts on a
  // reference outdoors) is either all there or all gone: the fork took it
  // out for issue #5035. Any piece of it without the rest is a shape this
  // does not know.
  const anyOfRule = !!sweet || !!flag || /disableVanillaScriptsInExterior/.test(init);
  let exterior;
  if (!anyOfRule) {
    exterior = { on: false };
  } else {
    if (!sweet || !below || !flag) { throw new Error(FILES.refr + ': the exterior rule in InitScripts is not in a shape this reads'); }
    const setters = src.grepFiles('disableVanillaScriptsInExterior', 'skymp5-server')
      .filter(function (f) { return f !== FILES.refr && f !== FILES.worldState; });
    exterior = {
      on: flag[1] === 'true' && setters.length === 0,
      formIdBelow: below[1].toLowerCase(),
      keepsPrefix: sweet[1],
    };
  }

  // What each script object other than a reference is sent. Quests and their
  // aliases get the events Quests.cpp sends them by name (OnInit, OnUpdate),
  // a magic effect the ones MagicEffectScripts.cpp sends (OnEffectStart,
  // OnEffectFinish, OnUpdate). WorldState::SendPapyrusEvent passes a
  // reference's events on to the aliases that hold it and an actor's to the
  // effects on it, all but the names it keeps back.
  const objectSends = {};
  const OWN_SENDERS = { quests: FILES.quests, aliases: FILES.quests, magicEffects: FILES.effects };
  sortedUnique(attachesTo).forEach(function (kind) {
    if (!has(OWN_SENDERS, kind)) { return; }
    const code = stripComments(src.show(OWN_SENDERS[kind]));
    const names = [];
    const re = /SendEvent\([^;]*?"(On[A-Za-z]+)"/g;
    let n;
    while ((n = re.exec(code)) !== null) { names.push(n[1]); }
    if (!names.length) { throw new Error(OWN_SENDERS[kind] + ': no event sent by name to ' + kind); }
    objectSends[kind] = sortedUnique(names);
  });
  const forwards = { to: [], except: [] };
  let forwardCode = '';
  if (Object.keys(objectSends).length) {
    const wsCpp = stripComments(src.show(FILES.worldStateCpp));
    forwardCode = functionBody(wsCpp, 'void WorldState::SendPapyrusEvent(', FILES.worldStateCpp);
    if (/AliasesHolding\(/.test(forwardCode)) { forwards.to.push('aliases'); }
    if (/EffectsOn\(/.test(forwardCode)) { forwards.to.push('magicEffects'); }
    const kept = /stricmp\(\s*eventName\s*,\s*"([A-Za-z]+)"\s*\)/g;
    while ((m = kept.exec(forwardCode)) !== null) { forwards.except.push(m[1]); }
    forwards.except = sortedUnique(forwards.except);
  }

  return {
    sends: sortedUnique(sends),
    attachesTo: sortedUnique(attachesTo),
    objectSends: objectSends,
    forwards: forwards,
    dropsByName: sortedUnique(drops),
    exterior: exterior,
    bountyNatives: readBountyNatives(src),
    loads: { builtIn: builtIn, dataScripts: dataScripts, foldersSetting: foldersSetting },
    storageFingerprint: fingerprint(storage),
    attachFingerprint: fingerprint(attachCode + '\n' + forwardCode),
  };
}

// The for loops that go over a list of names written out in the loop: the
// variable each gives its name to, the names, and where its body is.
function writtenLoops(code, file) {
  const loops = [];
  const head = /\bfor\s*\(([^(){};:]*):\s*\{([^{}]*)\}\s*\)\s*\{/g;
  let m;
  while ((m = head.exec(code)) !== null) {
    const open = m.index + m[0].length - 1;
    const body = braceBody(code, open);
    if (body === null) { throw new Error(file + ': a loop over names does not close'); }
    // A list with anything in it but written out names is not a list of names.
    const items = m[2].trim().replace(/,$/, '').split(',').map(function (n) { return /^"([^"\\]+)"$/.exec(n.trim()); });
    if (items.indexOf(null) >= 0) { continue; }
    loops.push({
      variable: m[1].trim().split(/[\s*&]+/).pop(), names: items.map(function (n) { return n[1]; }),
      from: open, to: open + body.length,
    });
  }
  return loops;
}
// The names a variable has at one place in the code: those of the innermost
// such loop round it that has the variable, or null.
function namesOf(loops, variable, at) {
  const from = loops.filter(function (l) { return l.variable === variable && at > l.from && at < l.to; }).pop();
  return from ? from.names : null;
}

// The names one C++ file's SendPapyrusEvent calls send an event under, and
// the calls whose name this cannot read. A name is written out in the call,
// or it is the variable of a loop over written out names, as WorldState.cpp
// sends OnInit and OnReset to what it puts back (fork #504). The one call
// allowed neither is the hand-off to the scripts in PapyrusEventEvent.cpp,
// which takes the form first and the name second.
function papyrusSends(code, base) {
  const names = [], unread = [], loops = writtenLoops(code, base);
  const re = /(^|[^\w:])SendPapyrusEvent\s*\(/g;
  let m;
  while ((m = re.exec(code)) !== null) {
    const arg = firstArg(code, m.index + m[0].length);
    const written = ((arg || '').match(/"([A-Za-z]+)"/g) || []).map(function (s) { return s.replace(/"/g, ''); });
    const found = written.length ? written : namesOf(loops, arg, m.index);
    if (found) { found.forEach(function (n) { names.push(n); }); }
    else if (!(base === 'PapyrusEventEvent.cpp' && arg === 'form')) { unread.push(base + ' ' + arg); }
  }
  return { names: names, unread: unread };
}

// The names a script class hands to RegisterFunction itself, as PapyrusActor.cpp
// does for the CritStage properties (fork #450). The name is written out in the
// call, or it is the variable of a loop over written out names round the call.
// Any other name stops the reader.
function registeredDirectly(code, file) {
  const loops = writtenLoops(code, file);
  const names = [];
  const call = /\bRegisterFunction\s*\(/g;
  let m;
  while ((m = call.exec(code)) !== null) {
    const start = m.index + m[0].length;
    const script = firstArg(code, start);
    const comma = script === null ? -1 : code.indexOf(',', code.indexOf(script, start) + script.length);
    const name = comma < 0 ? null : firstArg(code, comma + 1);
    const written = /^"([^"\\]+)"$/.exec(name || '');
    if (written) { names.push(written[1]); continue; }
    const from = namesOf(loops, name, m.index);
    if (!from) { throw new Error(file + ': a script function is registered under a name this cannot read'); }
    from.forEach(function (n) { names.push(n); });
  }
  return names;
}

// Which of BOUNTY_NATIVES the server has registered. A registration whose name
// is not written out, or one made somewhere new, stops the reader.
function readBountyNatives(src) {
  const files = sortedUnique([].concat.apply([], REGISTERS.map(function (n) { return src.grepFiles(n, SERVER_CPP); })));
  src.read(files);
  const registered = [];
  let seen = 0;
  files.forEach(function (file) {
    if (file === REGISTER_FILES.helper) { return; }
    const code = stripComments(src.show(file));
    if (file !== REGISTER_FILES.addon) {
      registeredDirectly(code, file).forEach(function (n) { registered.push(n.toLowerCase()); });
    }
    const re = /\bAdd(?:Method|Static)\s*\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*,/g;
    const calls = (code.match(/\bAdd(?:Method|Static)\s*\(/g) || []).length;
    let m, read = 0;
    while ((m = re.exec(code)) !== null) {
      // A property is registered as "get Value", with a space in it.
      const name = /^"([^"\\]+)"$/.exec(m[2]);
      if (!name) { break; }
      read++;
      registered.push(name[1].toLowerCase());
    }
    if (read !== calls) { throw new Error(file + ': a script function is registered under a name this cannot read'); }
    seen += read;
  });
  if (!seen) { throw new Error('no script function is registered in ' + SERVER_CPP + ' any more'); }
  return {
    asked: BOUNTY_NATIVES.slice(),
    registered: BOUNTY_NATIVES.filter(function (n) { return registered.indexOf(n.toLowerCase()) >= 0; }),
  };
}

// The list at one commit of one fork folder.
function readList(fork, commit) {
  const src = new Source(fork, commit);
  src.read(Object.keys(FILES).map(function (k) { return FILES[k]; }));
  src.list([STANDARD_DIR, DATA_PEX_DIR]);
  src.search(SEARCHES);
  return { client: readClient(src), server: readServer(src) };
}

// ------------------------------------------------------- the repository --

// Every file here that writes or edits the server's settings, and whether
// any of them names an "archives" setting (or, with name, another setting).
// Comments are left out. The deploy agent (tools/DeployAgent) names a setting
// it writes by a constant, const string Setting = "scriptFolders" (#8189).
function archivesWriters(repo, name) {
  const key = name || 'archives';
  const named = new RegExp('(^|[^\\w-])[\'"]?' + key + '[\'"]?\\s*(=|:)(?!=)');
  const constant = new RegExp('\\bconst\\s+string\\s+\\w+\\s*=\\s*"' + key + '"\\s*;');
  const dirs = ['scripts/deploy', 'installer', 'tools/DeployAgent'];
  const hits = [];
  dirs.forEach(function (d) {
    const full = path.join(repo, d);
    if (!fs.existsSync(full)) { return; }
    (function walk(dir) {
      fs.readdirSync(dir, { withFileTypes: true }).forEach(function (e) {
        const p = path.join(dir, e.name);
        // A build's output (bin, obj) is not a writer.
        if (e.isDirectory()) { if (!/^(bin|obj)$/.test(e.name)) { walk(p); } return; }
        if (!/\.(ps1|psm1|js|json|cmd|bat|cs)$/i.test(e.name)) { return; }
        const lines = fs.readFileSync(p, 'utf8').split('\n');
        lines.forEach(function (line, i) {
          const code = line.replace(/(^|\s)#.*$/, '').replace(/\/\/.*$/, '');
          if (/\.cs$/i.test(e.name) ? constant.test(code) : named.test(code)) {
            hits.push(path.relative(repo, p).split(path.sep).join('/') + ':' + (i + 1));
          }
        });
      });
    })(full);
  });
  return hits;
}

function readRecord(file) {
  return JSON.parse(fs.readFileSync(file || RECORD, 'utf8'));
}

// The parts of the record the fork decides, as one comparable object.
function forkPart(rec) {
  const c = rec.client || {}, s = rec.server || {};
  return {
    client: {
      blockerOn: c.blockerOn, letsThrough: c.letsThrough, exemptPrefixes: c.exemptPrefixes,
      exemptPrefixCase: c.exemptPrefixCase, exemptNames: c.exemptNames, exemptNameCase: c.exemptNameCase,
      neverBlanksDuringASkyrimPlatformCall: c.neverBlanksDuringASkyrimPlatformCall,
      blockerFingerprint: c.blockerFingerprint, serviceFingerprint: c.serviceFingerprint,
    },
    server: {
      sends: s.sends, attachesTo: s.attachesTo, objectSends: s.objectSends, forwards: s.forwards,
      dropsByName: s.dropsByName, exterior: s.exterior, bountyNatives: s.bountyNatives,
      loads: {
        builtIn: (s.loads || {}).builtIn, dataScripts: (s.loads || {}).dataScripts,
        foldersSetting: (s.loads || {}).foldersSetting,
      },
      storageFingerprint: s.storageFingerprint, attachFingerprint: s.attachFingerprint,
    },
  };
}

// Each place the record and the fork's list differ, in words.
function differences(rec, list) {
  const a = forkPart(rec), b = forkPart(list);
  const out = [];
  (function walk(x, y, at) {
    if (Array.isArray(x) || Array.isArray(y)) {
      const xs = Array.isArray(x) ? x : [], ys = Array.isArray(y) ? y : [];
      const gone = xs.filter(function (n) { return ys.indexOf(n) < 0; });
      const added = ys.filter(function (n) { return xs.indexOf(n) < 0; });
      if (gone.length || added.length || !Array.isArray(x) || !Array.isArray(y)) {
        out.push(at + ': ' + (added.length ? 'the fork adds ' + added.join(', ') : '') +
          (added.length && gone.length ? '; ' : '') + (gone.length ? 'the fork no longer has ' + gone.join(', ') : '') +
          (!added.length && !gone.length ? 'missing from the record' : ''));
      }
      return;
    }
    if (x && y && typeof x === 'object' && typeof y === 'object') {
      Object.keys(Object.assign({}, x, y)).forEach(function (k) { walk(x[k], y[k], at ? at + '.' + k : k); });
      return;
    }
    if (x !== y) {
      out.push(at + ': the record says ' + JSON.stringify(x) + ', the fork says ' + JSON.stringify(y) +
        (/Fingerprint$/.test(at) ? ' (that code changed: read it at the pin before rewriting the record)' : ''));
    }
  })(a, b, '');
  return out;
}

const NOTE = 'The fork\'s Papyrus event list, both halves, read out of the fork\'s source at readAt by ' +
  'scripts\\dev\\PapyrusEventList.js (issue #503). A game script fires only where both halves let it. ' +
  'client: what the blocker in skyrim-platform FridaHooks.cpp (OnSendEventEnter) lets through on each ' +
  'person\'s machine, where a script that runs is seen by that one machine only. server: the event names ' +
  'the server\'s own Papyrus machine is sent, and which scripts it can load and what it attaches them to ' +
  '(attachesTo: placed references and, since fork #282, quests, their aliases and magic effects on actors; ' +
  'objectSends: the events each of those is sent by name; forwards: the kinds a reference\'s or an actor\'s ' +
  'events are passed on to, all but the names in except). bountyNatives: the game\'s functions that add, report ' +
  'or pay off a crime (asked), and which of them the server has (registered); a script that calls one it does ' +
  'not have does nothing there (issue #8866). loads.foldersSetting says whether the fork reads the "scriptFolders" setting (folders of ' +
  'loose game scripts, issue #5035). loads.archives and loads.scriptFolders are not the fork\'s: they are ' +
  'the "archives" and "scriptFolders" settings Thornswood writes. exterior.on false with nothing else: the ' +
  'fork has no exterior rule. The fingerprints hold the code too intricate to read as a list. ' +
  'game\\tests\\test-papyrus-event-list.js holds this to the fork at the pin; when the fork changes the list, ' +
  'run node scripts\\dev\\PapyrusEventList.js --write and commit what it writes.';

function build(list, commit, archives, scriptFolders) {
  return {
    _note: NOTE,
    readAt: commit,
    client: list.client,
    server: Object.assign({}, list.server, {
      loads: {
        builtIn: list.server.loads.builtIn, dataScripts: list.server.loads.dataScripts,
        foldersSetting: list.server.loads.foldersSetting,
        archives: archives || [], scriptFolders: scriptFolders || [],
      },
    }),
  };
}

function main(argv) {
  const args = argv.slice(2);
  const opt = function (name) { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
  const write = args.indexOf('--write') >= 0;
  const fork = opt('--fork') || forkDir(REPO);
  let commit = opt('--commit');
  try { commit = commit || pinOf(REPO); } catch (e) {
    console.log('STOP. Cannot read the engine pin from this checkout: ' + e.message);
    return 2;
  }
  if (!hasCommit(fork, commit)) {
    console.log('STOP. ' + fork + ' does not have the fork commit ' + commit + '.');
    console.log('  git submodule update --init engine/skymp   fetches it at the pin.');
    return 2;
  }
  let list;
  try { list = readList(fork, commit); } catch (e) {
    console.log('STOP. The fork at ' + commit.slice(0, 8) + ' cannot be read as a list: ' + e.message);
    console.log('  Read the code it names, then teach this script the new shape.');
    return 1;
  }
  let rec = null;
  try { rec = readRecord(); } catch (e) { rec = null; }
  if (write) {
    const had = rec && rec.server && rec.server.loads ? rec.server.loads : {};
    const archives = Array.isArray(had.archives) ? had.archives : [];
    const scriptFolders = Array.isArray(had.scriptFolders) ? had.scriptFolders : [];
    const out = build(list, commit, archives, scriptFolders);
    fs.writeFileSync(RECORD, JSON.stringify(out, null, 2) + '\n');
    const was = rec ? differences(rec, list) : ['there was no record'];
    console.log('Wrote records\\papyrus-events.json from the fork at ' + commit.slice(0, 8) + '.');
    if (was.length) {
      console.log('What changed in the list:');
      was.forEach(function (d) { console.log('  ' + d); });
      console.log('Rerun py scripts\\dev\\Audit-PapyrusEvents.py and put what it says on the issue this record is written for.');
    } else {
      console.log('The list itself is the same; only readAt moved.');
    }
    return 0;
  }
  if (!rec) { console.log('There is no records\\papyrus-events.json. Write it with --write.'); return 1; }
  const diff = differences(rec, list);
  if (diff.length) {
    console.log('records\\papyrus-events.json is not the fork\'s list at ' + commit.slice(0, 8) + ':');
    diff.forEach(function (d) { console.log('  ' + d); });
    console.log('Write it again: node scripts\\dev\\PapyrusEventList.js --write');
    return 1;
  }
  console.log('records\\papyrus-events.json is the fork\'s list at ' + commit.slice(0, 8) +
    (rec.readAt === commit ? '.' : ' (read at ' + String(rec.readAt).slice(0, 8) + ', the same list).'));
  return 0;
}

module.exports = {
  RECORD: RECORD, FILES: FILES, pinOf: pinOf, forkDir: forkDir, hasCommit: hasCommit,
  readList: readList, readRecord: readRecord, differences: differences, archivesWriters: archivesWriters,
  stripComments: stripComments, papyrusSends: papyrusSends, fingerprint: fingerprint, build: build,
};

if (require.main === module) { process.exitCode = main(process.argv); }
