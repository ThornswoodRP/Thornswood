"""The install in compiled code holds the rules the setup script and the setup program were held to (#4824).

    python tests/test-4824-install.py

Until #4824 the install was installer/Setup-Thornswood.ps1, run hidden by
Thornswood-Setup.exe (installer/setup/Bootstrap.cs) and in a console by
Setup.bat and Install.bat. Decided 27 Oct: the installer is compiled code plus
Velopack, and the script and both batch files retire. The install is now the
launcher's first start: launcher/app/InstallWindow.cs asks, InstallSteps.cs
installs. The harnesses that read the script and the setup program
(test-setup-*.ps1, test-own-folder-first.ps1 and -again.ps1, test-payload-hash.ps1
and the rest) held these rules; this holds the compiled install to them.

What this holds:
  - the script, both batch files and the setup program are gone, and nothing
    in the launcher starts PowerShell or a .ps1 to install;
  - the steps, built with the .NET SDK into a small runner and run against
    stand-in folders (a pretend Steam copy, a pretend package, a temp
    install folder; no Steam, no network, no install):
      * not chosen: Thornswood's own files go into the Steam copy with
        Profile/installed-into-game.txt listing them, and config.json gets
        MakeOwnGame false, because an absent one reads as ticked (#1226;
        Patrick, 12 Nov, the own folder is the default);
      * own folder chosen: the files go into Profile/Payload, nothing is
        written into the Steam copy, no list is written, MakeOwnGame and a good
        Vortex folder go into config.json and a folder Vortex never deployed
        into does not (#906, #1226);
      * a folder the launcher made (Game with Profile/OwnGame/files.txt) is
        written into and not parked; an old Game folder with no record is
        parked as Game-old-<date> and nothing in it is deleted (#1233);
      * no Profile/accepted.json stops before anything is written (#1018);
      * no Steam copy stops with the script's words;
      * config.json: what was on the disk stays, a blank field in the package
        never wipes a filled one, the package's new fields come in, UTF-8
        with no byte order mark;
      * the profile folders, SOURCE CODE.txt, the licence texts, and
        licences/ replaced whole (#421, #3099), and no applied.txt, which
        nothing reads since #5796 (#7234);
      * the checks at the end, in plain words (#4738): the script extender
        and the address library come with the collection, a wrong build is
        the Downgrade button's, a missing online client fails the install
        and the last line names it;
      * the bar ends full;
  - the agreements: Install is on for exactly one of the sixteen ways the
    four boxes can be ticked; Profile/accepted.json has the time, each page's
    address and hash and nothing about the person; only the site's own pages
    open (#1009);
  - the Vortex folder check refuses what OwnGame.PointAt refuses, with its
    sentences;
  - the window: four boxes that start unticked with the agreed words, a link
    to each page, Install off until all four are ticked, no close while
    installing, Skyrim's drive first and C:\\Thornswood only without one, a
    second ask on another drive, the own folder card in Settings' own words,
    no colour of its own (#2851);
  - the launcher reads what the card writes (Config.cs), reads no MakeOwnGame
    as ticked, and makes the folder without its question when MakeOwnGame is
    set (ShellOwnGame.cs); the card's box starts ticked;
  - Skyrim still running: closed politely first, then a Yes or No before
    anything is ended, and No stops with nothing installed;
  - no em dash, and never the word the project does not use.

The runner needs the .NET SDK (dotnet on the PATH or in ~/.dotnet); without it
those checks print SKIP. Everything it makes is under a temp folder it removes.
"""
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
APP = ROOT / 'launcher' / 'app'

# What the checks at the end say (InstallSteps.CheckWords and FailedWords, #4738).
GAME_LATER = "  Skyrim is on another build than 1.6.1170, the one the server runs. The launcher's Downgrade button fixes this."
SKSE_LATER = '  The script extender, which lets Skyrim load Thornswood, is not here yet. The mod collection brings it.'
ADDR_LATER = '  The address library, which the script extender needs, is not here yet. The mod collection brings it.'
CLIENT_OK = "  Thornswood's online client is in place."
CLIENT_MISS = "  Thornswood's online client is missing."
LOAD_OK = "  Skyrim's list of mods to load is in place."
LOAD_LATER = "  Skyrim's list of mods to load is not here yet. Vortex writes it when it installs the mod collection."
LOAD_MISS = "  Skyrim's list of mods to load is missing. Vortex writes it when it deploys the mod collection."
CLIENT_FAILED = ("Thornswood is installed but not ready to play: Thornswood's online client is missing. "
                 'Send staff a screenshot of this window in the Thornswood Discord (join it at thornswood.net/discord).')
COLLECTION_STEP = ('  2. Install the Thornswood mod collection, the set of mods the server runs, from the card the launcher shows. '
                   'It installs with Vortex, a free mod manager from Nexus Mods and a separate program: if you do not have it yet, '
                   'download it from nexusmods.com/site/mods/1 first. Then switch Vortex to the profile the collection makes. '
                   'The script extender and the address library come with it.')

passed = 0
failed = 0


def check(what, cond, said=None):
    global passed, failed
    if cond:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)
        # What the install said, so a failure on a runner names what it saw.
        if said is not None:
            for line in (said if isinstance(said, list) else [json.dumps(said)])[-40:]:
                print('      | ' + str(line))


def skip(what):
    print('SKIP  ' + what)


def read(p):
    return pathlib.Path(p).read_text(encoding='utf-8-sig')


def code_only(text):
    """C# with its comments taken out, so a check reads what runs. Strings,
    verbatim strings and characters are kept whole, // inside them too."""
    out = []
    i, n = 0, len(text)
    while i < n:
        c = text[i]
        two = text[i:i + 2]
        if two == '//':
            j = text.find('\n', i)
            i = n if j < 0 else j
        elif two == '/*':
            j = text.find('*/', i + 2)
            i = n if j < 0 else j + 2
        elif two == '@"':
            j = i + 2
            while j < n:
                if text[j] == '"' and text[j + 1:j + 2] == '"':
                    j += 2
                elif text[j] == '"':
                    break
                else:
                    j += 1
            out.append(text[i:j + 1])
            i = j + 1
        elif c in '"\'':
            j = i + 1
            while j < n and text[j] != c:
                j += 2 if text[j] == '\\' else 1
            out.append(text[i:j + 1])
            i = j + 1
        else:
            out.append(c)
            i += 1
    return ''.join(out)


# ---------------------------------------------------------------- retired
for gone in ['installer/Setup-Thornswood.ps1', 'installer/Setup.bat', 'installer/Install.bat',
             'installer/setup/Bootstrap.cs', 'installer/setup/Setup.csproj', 'installer/setup/Setup.manifest']:
    check(gone + ' is gone', not (ROOT / gone).exists())

install_files = sorted(APP.glob('Install*.cs'))
names = [f.name for f in install_files]
for want in ['InstallSteps.cs', 'InstallWindow.cs', 'InstallAgreements.cs', 'InstallPlace.cs', 'InstallSkyrim.cs', 'InstallShortcut.cs']:
    check('launcher/app/' + want + ' is there', want in names)
src = {f.name: read(f) for f in install_files}
code = {n: code_only(t) for n, t in src.items()}
allcode = '\n'.join(code.values())
check('nothing in the install starts PowerShell or a script',
      not re.search(r'(?i)powershell|pwsh|\.ps1"|\.bat"|cmd\.exe', allcode))
check('nothing in the launcher still names the setup script as something to run',
      not any(re.search(r'"[^"]*Setup-Thornswood\.ps1', code_only(read(f))) for f in APP.glob('*.cs')))

# ---------------------------------------------------------------- words
for n, t in src.items():
    check(n + ' has no em dash', '\u2014' not in t)
    check(n + ' never says the word the project does not use', not re.search(r'(?i)\bplayers?\b', t))
readme = read(ROOT / 'installer' / 'README.md')
check('installer/README.md has no em dash', '\u2014' not in readme)
check('installer/README.md never says the word the project does not use', not re.search(r'(?i)\bplayers?\b', readme))

# ---------------------------------------------------------------- the window, read
win = code.get('InstallWindow.cs', '')
agree = code.get('InstallAgreements.cs', '')
place = code.get('InstallPlace.cs', '')
sky = code.get('InstallSkyrim.cs', '')
steps = code.get('InstallSteps.cs', '')

for words in ['I am 18 or over. Thornswood is an adult server.',
              'I have read and accept the Terms and Conditions',
              'I have read and accept the Privacy Policy',
              'I have read and agree to the Rules']:
    check('the box "' + words + '" is there', words in agree)
check('the three pages are terms, privacy and rules on the site',
      '"terms", "privacy", "rules"' in agree and re.search(r'"https://thornswood\.net"', agree) is not None)
check('every box starts unticked', 'IsChecked = false' in win)
check('Install starts switched off', re.search(r'Content = "Install", IsEnabled = false', win) is not None)
check('each box looks at the gate again on every tick and untick',
      win.count('IsCheckedChanged += delegate { Gate(); }') >= 2)
check('the gate turns Install on only when all four are ticked',
      'all[0] = chkAge.IsChecked' in win and 'InstallAgreements.AllTicked(all)' in win)
check('each page has a link beside its box that opens the site page',
      'OpenPage(InstallAgreements.Site + "/" + page)' in win and 'new HyperlinkButton' in win)
check('the one process the window starts is a site page, checked first',
      re.search(r'IsSitePage\(url\)\) return;\s*try \{ Process\.Start', win) is not None
      and win.count('Process.Start') == 1)
check('the window will not close while installing',
      re.search(r'if \(!installing\)\s*\{.*?return;.*?e\.Cancel = true;', win, re.S) is not None)
check('it starts on the drive Skyrim is on, found the way the launcher finds it',
      'Steam.SkyrimPath()' in win and 'InstallPlace.StartRoot(skyrimDrive)' in win)
check('C:\\Thornswood only when there is no Skyrim', '@"C:\\Thornswood"' in place
      and re.search(r'IsNullOrEmpty\(skyrimDrive\)\) return @"C:\\Thornswood"', place) is not None)
check('another drive asks once more and does not refuse',
      'Ask.YesNoAsync(InstallPlace.OtherDriveQuestion(skyrimDrive, root)' in win and 'Yes installs on' in place)
check('another drive is said in the colour for what will not work', 'colour = "Bad";' in place)
check('the window holds no colour of its own (#2851)',
      not re.search(r'#[0-9A-Fa-f]{6}\b|Colors\.|Color\.From|Color\.Parse|new SolidColorBrush', win)
      and 'Themes.Apply(this, "Forge")' in win)
check('Install writes what was accepted before the steps run',
      win.find('InstallAgreements.Record(') != -1 and win.find('InstallAgreements.Record(') < win.find('steps.Run()'))
check('the steps refuse to install with no note of what was accepted',
      'Thornswood Setup' in place and '{InstallPlace.SetupName} found no note that you accepted the terms, the privacy policy and the rules, so nothing was installed.' in steps)
check('the install folder is recorded only once it finished',
      re.search(r'if \(steps\.Bad > 0\)[^;]*;\s*else\s*InstallPlace\.Record\(choice\.Root, recordFile \?\? InstallPlace\.RecordFile\);', win) is not None)
check('a stop is said, and where its log is', 'InstallLog.Where(log, written, ' in win and 'Open Show the log to read everything it said. The log is saved in ' in code.get('InstallLog.cs', '') and '"STOP. "' in win)

# The own folder card says what the launcher's Settings says.
about = 'Runs Thornswood from a Skyrim folder of its own, made from what Vortex has deployed while the Thornswood profile is on.'
settings = [p for p in list((ROOT / 'launcher').glob('*.xaml')) + list((ROOT / 'launcher').rglob('*.axaml')) if about in read(p)]
check('the own folder card has the words of Settings, Maintenance', 'InstallPlace.SayOwnGame' in win and 'The launcher makes' in place and len(settings) > 0)
check('the tick box says what Settings says', 'Give Thornswood a Skyrim folder of its own' in win)
check('the own folder box starts ticked (Patrick, 12 Nov)',
      re.search(r'chkOwn = Box\("Give Thornswood a Skyrim folder of its own"[^;]*;\s*chkOwn\.IsChecked = true;', win) is not None)

# What the card writes is what the launcher reads and acts on (#906).
cfgcs = code_only(read(APP / 'Config.cs'))
check('the launcher reads MakeOwnGame and VortexGame from config.json',
      re.search(r'\bbool MakeOwnGame\b', cfgcs) is not None and re.search(r'\bstring VortexGame\b', cfgcs) is not None)
shellown = code_only(read(APP / 'ShellOwnGame.cs'))
check('the launcher makes the folder without its question when MakeOwnGame is set, and a tick outweighs an earlier no',
      'cfg.MakeOwnGame' in shellown and '(!OwnGame.Declined || c.MakeOwnGame)' in shellown)
check('a config.json with no MakeOwnGame reads as ticked: only an explicit false asks first',
      re.search(r'JsonPropertyName\("MakeOwnGame"\)\]\s*public bool\? MakeOwnGameSetting = true;', cfgcs) is not None
      and 'return MakeOwnGameSetting != false;' in cfgcs)

# Skyrim still running.
check('Skyrim and the script extender loader are looked for', '"SkyrimSE", "skse64_loader"' in sky)
check('the game is asked before anything is sent to it (#4705)', sky.find('askYesNo(CloseRequestQuestion(') != -1 and sky.find('askYesNo(CloseRequestQuestion(') < sky.find('p.CloseMainWindow()'))
check('every Kill sits after the Yes or No', sky.find('.Kill(') > sky.find('askYesNo(') > 0)
check('No stops with nothing installed', 'Skyrim is still open, so nothing was installed and nothing was ' in sky)
check('the question names what runs and what each answer does',
      all(w in sky for w in ['Skyrim is still running (', 'Yes ends it', 'No stops the install and changes nothing']))
check('the question is a Yes or No box with action labels on the window', 'Ask.YesNoAsync(q, Title_, Ask.Icon.Warning, true, "Close Skyrim", "Not now")' in win)
check('no anti-debug call', not re.search(r'IsDebuggerPresent|CheckRemoteDebugger|Debugger\.IsAttached', allcode))

# A copy that fails stops, naming both folders (#2201).
check('a file that will not copy stops the install, naming both',
      re.search(r'throw CopyFailed\(from, dest, e\)', steps) is not None
      and re.search(r'Die\("Could not copy " \+ from \+ " to " \+ dest', steps) is not None)
check('a hard-linked name in a made folder is replaced only once every new copy is whole (#1233, #5598)',
      'RemoveSharedNames' not in steps
      and re.search(r'if \(owned == null\) PublishStaged\(staged, files, to\);\s*else DropOldPayload\(\);', steps) is not None
      and re.search(r'File\.Move\(from, dest, true\)', steps) is not None
      and steps.find('DropOldPayload();') > steps.find('CopyPayload(payload, files, gameDir)'))

# ---------------------------------------------------------------- the runner
DRIVER = r'''
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Thornswood;

static class Driver
{
    static int Main(string[] a)
    {
        var o = new MemoryStream();
        using (var w = new Utf8JsonWriter(o))
        {
            w.WriteStartObject();
            if (a[0] == "install")
            {
                var c = new InstallChoice { Root = a[1], Package = a[2], SteamRoot = a[3], SteamGame = a[4], MakeOwnGame = a[5] == "1", VortexGame = a[6] };
                var lines = new List<string>();
                double last = -2;
                var s = new InstallSteps(c, lines.Add, f =>
                {
                    last = f;
                    // Make a later package file disappear after copying starts.
                    if (a.Length > 7 && f > 0.05 && f < 0.90) File.Delete(a[7]);
                }, q => true);
                try { s.Run(); w.WriteNull("stop"); }
                catch (InstallStop e) { w.WriteString("stop", e.Message); }
                w.WriteNumber("bad", s.Bad);
                w.WriteNumber("later", s.Later);
                w.WriteNumber("last", last);
                w.WriteStartArray("lines");
                foreach (string l in lines) w.WriteStringValue(l);
                w.WriteEndArray();
            }
            else if (a[0] == "agree")
            {
                w.WriteString("json", InstallAgreements.Json(new DateTime(2026, 11, 1, 12, 0, 0, DateTimeKind.Utc), new string[] { "aa", "", null }, new DateTime(2026, 11, 1, 12, 0, 4, DateTimeKind.Utc)));
                w.WriteStartArray("gate");
                for (int m = 0; m < 16; m++)
                {
                    var b = new bool?[4];
                    for (int i = 0; i < 4; i++) b[i] = (m & (1 << i)) != 0;
                    w.WriteBooleanValue(InstallAgreements.AllTicked(b));
                }
                w.WriteEndArray();
                w.WriteBoolean("site", InstallAgreements.IsSitePage("https://thornswood.net/terms"));
                w.WriteBoolean("other", InstallAgreements.IsSitePage("https://thornswood.net.example.com/terms"));
                w.WriteBoolean("http", InstallAgreements.IsSitePage("http://thornswood.net/terms"));
                w.WriteString("sha", InstallAgreements.PageSha("abc"));
            }
            else if (a[0] == "config")
            {
                // What the launcher itself reads out of a config.json.
                w.WriteBoolean("makeOwnGame", Config.Load(a[1]).MakeOwnGame);
            }
            else if (a[0] == "vortex")
            {
                string full;
                string why = InstallPlace.VortexFolderProblem(a[1], out full);
                if (why == null) w.WriteNull("why"); else w.WriteString("why", why);
                w.WriteString("full", full);
            }
            w.WriteEndObject();
        }
        Console.Out.Write(Encoding.UTF8.GetString(o.ToArray()));
        return 0;
    }
}

namespace Thornswood
{
    // Config.cs reaches these two only to log (a failure, or a collection
    // address it put back, #4729) and to lock the file down on Windows;
    // neither decides what a config.json says.
    static class Swallow
    {
        public static void Note(string where, Exception e) { }
        public static void Say(string where, string why) { }
    }
    static class Secrets { public static void LockDown(string path) { } }
}
'''


def find_dotnet():
    d = shutil.which('dotnet')
    if d:
        return d
    home = pathlib.Path.home() / '.dotnet' / 'dotnet'
    return str(home) if home.exists() else None


def write(p, text=''):
    p = pathlib.Path(p)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text, encoding='utf-8')


def tree(p):
    p = pathlib.Path(p)
    out = {}
    for f in sorted(p.rglob('*')):
        if f.is_file():
            out[str(f.relative_to(p))] = f.read_bytes()
    return out


dotnet = find_dotnet()
if not dotnet:
    skip('the steps run against stand-in folders: no .NET SDK on this machine')
else:
    # Resolved, so a TEMP given in its 8.3 short form, as GitHub's Windows
    # runners give it, is the long path the install says back (#5840).
    tmp = pathlib.Path(tempfile.mkdtemp(prefix='ts-4824-')).resolve()
    try:
        proj = tmp / 'runner'
        proj.mkdir()
        files = ';'.join(str(APP / n) for n in ['InstallSteps.cs', 'InstallAgreements.cs', 'InstallPlace.cs', 'InstallShortcut.cs', 'Config.cs', 'LooseString.cs', 'Failure.cs', 'PathFence.cs', 'WholeFile.cs'])
        write(proj / 'runner.csproj', f'''<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net10.0</TargetFramework>
    <Nullable>disable</Nullable>
    <ImplicitUsings>disable</ImplicitUsings>
    <AllowUnsafeBlocks>true</AllowUnsafeBlocks>
    <NoWarn>CA1416</NoWarn>
  </PropertyGroup>
  <ItemGroup>
    <Compile Include="{files}" />
    <EmbeddedResource Include="{ROOT / 'records' / 'skyrim-files.json'}"><LogicalName>skyrim-files.json</LogicalName></EmbeddedResource>
  </ItemGroup>
</Project>
''')
        write(proj / 'Driver.cs', DRIVER)
        build = subprocess.run([dotnet, 'build', str(proj), '-c', 'Release', '-o', str(proj / 'bin'), '-nologo', '-v', 'q', '--disable-build-servers'],
                               capture_output=True, text=True)
        check('the install steps build on their own with the .NET SDK', build.returncode == 0)
        if build.returncode != 0:
            print(build.stdout[-3000:])
            raise SystemExit(1)
        runner = proj / 'bin' / 'runner.dll'
        appdata = tmp / 'appdata'
        env = dict(os.environ, XDG_DATA_HOME=str(appdata), DOTNET_CLI_TELEMETRY_OPTOUT='1')
        # The install checks the load order in the person's own LocalAppData.
        # Elsewhere XDG_DATA_HOME moves that into the fixture, which writes a
        # plugins.txt there. On Windows it is the known folder, which no
        # setting of this process moves, so the harness only reads whether
        # this PC has one and never writes there (#5840): a PC where Skyrim
        # ran has one, a fresh runner does not.
        if os.name == 'nt':
            load_order = (pathlib.Path(os.environ.get('LOCALAPPDATA', '')) / 'Skyrim Special Edition' / 'plugins.txt').exists()
        else:
            load_order = True
        print('      the load order the install will find: ' + ('a plugins.txt' if load_order else 'none, as on a PC where Skyrim never ran'))

        def run(*args):
            r = subprocess.run([dotnet, str(runner)] + [str(x) for x in args], capture_output=True, text=True, env=env)
            if r.returncode != 0:
                print(r.stdout[-2000:], r.stderr[-2000:])
            return json.loads(r.stdout)

        # The Steam copy holds only Bethesda's files unless a case says
        # otherwise: setup replaces nothing there that Thornswood did not
        # install (the rule test-4697-setup-ownership.ps1 holds), so a
        # Thornswood.esp from Vortex is its own case below (#5840).
        def fixture(name, made=False, leftover=False, accepted=True, plugins=True, mp=True, vortex=False):
            base = tmp / name
            steam = base / 'Steam'
            game = steam / 'steamapps' / 'common' / 'Skyrim Special Edition'
            write(game / 'SkyrimSE.exe', 'not 1.6.1170')
            write(game / 'Data' / 'Skyrim.esm', 'bethesda')
            if vortex:
                write(game / 'Data' / 'Thornswood.esp', 'an older one, from Vortex')
            pkg = base / 'package'
            if mp:
                write(pkg / 'Game' / 'Data' / 'SKSE' / 'Plugins' / 'MpClientPlugin.dll', 'client')
            write(pkg / 'Game' / 'Data' / 'Thornswood.esp', 'this build')
            write(pkg / 'Game' / 'Data' / 'Platform' / 'UI' / 'build.js', 'front')
            write(pkg / 'SOURCE CODE.txt', 'where the source is')
            write(pkg / 'GPL-3.0.txt', 'gpl')
            write(pkg / 'licences' / 'lib-a.txt', 'a')
            write(pkg / 'config.json', json.dumps({'ServerAddress': 'thornswood.net', 'Password': '', 'Channel': 'dev'}))
            root = base / 'Thornswood'
            write(root / 'config.json', '\ufeff' + json.dumps({'Password': 'kept', 'Theme': 'Forge'}))
            write(root / 'licences' / 'old-lib.txt', 'gone after')
            if accepted:
                write(root / 'Profile' / 'accepted.json', '{}')
            if made:
                write(root / 'Game' / 'Data' / 'Thornswood.esp', 'the made folder')
                write(root / 'Profile' / 'OwnGame' / 'files.txt', 'Data/Thornswood.esp')
            if leftover:
                write(root / 'Game' / 'Data' / 'old.esp', 'old install')
            if plugins:
                write(appdata / 'Skyrim Special Edition' / 'plugins.txt', '*Skyrim.esm\n')
            elif (appdata / 'Skyrim Special Edition' / 'plugins.txt').exists():
                (appdata / 'Skyrim Special Edition' / 'plugins.txt').unlink()
            return root, pkg, steam, game

        # -- not chosen: into the Steam copy, with its list
        root, pkg, steam, game = fixture('plain')
        r = run('install', root, pkg, steam, game, '0', '')
        check('not chosen: it installs (' + str(r['stop']) + ')', r['stop'] is None and r['bad'] == 0)
        check('not chosen: the files go into the Steam copy', (game / 'Data' / 'Thornswood.esp').read_text() == 'this build'
              and (game / 'Data' / 'SKSE' / 'Plugins' / 'MpClientPlugin.dll').exists())
        listed = (root / 'Profile' / 'installed-into-game.txt').read_text(encoding='utf-8').split()
        check('not chosen: Profile/installed-into-game.txt lists exactly what went in',
              sorted(x.replace('\\', '/') for x in listed) == sorted(['Data/Platform/UI/build.js', 'Data/SKSE/Plugins/MpClientPlugin.dll', 'Data/Thornswood.esp']))
        check('not chosen: Bethesda\'s files are not touched', (game / 'Data' / 'Skyrim.esm').read_text() == 'bethesda')
        vroot, vpkg, vsteam, vgame = fixture('vortex', vortex=True)
        rv = run('install', vroot, vpkg, vsteam, vgame, '0', '')
        check('not chosen, over a Thornswood.esp Thornswood did not install: it stops and says why (' + str(rv['stop']) + ')',
              rv['stop'] is not None and 'because Thornswood did not install it' in str(rv['stop']))
        check('  and the file from Vortex is left as it was, with nothing else put in',
              (vgame / 'Data' / 'Thornswood.esp').read_text() == 'an older one, from Vortex'
              and not (vgame / 'Data' / 'SKSE').exists() and not (vroot / 'Profile' / 'installed-into-game.txt').exists())
        cfg_raw = (root / 'config.json').read_bytes()
        cfg = json.loads(cfg_raw)
        check('config.json: MakeOwnGame false when the box was unticked, and no Vortex folder', cfg.get('MakeOwnGame') is False and 'VortexGame' not in cfg)
        check('the launcher reads that unticked box as asking first', run('config', root / 'config.json')['makeOwnGame'] is False)
        write(tmp / 'nokey' / 'config.json', json.dumps({'Password': 'kept'}))
        check('the launcher reads a config.json with no MakeOwnGame as ticked (Patrick, 12 Nov)',
              run('config', tmp / 'nokey' / 'config.json')['makeOwnGame'] is True)
        check('config.json: a blank field never wipes a filled one', cfg.get('Password') == 'kept')
        check('config.json: what was on the disk stays and the package\'s new fields come in',
              cfg.get('Theme') == 'Forge' and cfg.get('ServerAddress') == 'thornswood.net' and cfg.get('Channel') == 'dev')
        check('config.json: UTF-8 with no byte order mark', not cfg_raw.startswith(b'\xef\xbb\xbf'))
        check('the profile folders are made', all((root / 'Profile' / d).is_dir() for d in ['MyGames', 'LocalAppData', 'Default', 'MyGames/Saves']))
        check('no applied.txt is laid down (#7234)', not (root / 'Profile' / 'applied.txt').exists() and not any('updates marked' in l for l in r['lines']))
        check('SOURCE CODE.txt and the licence texts go into the install folder',
              (root / 'SOURCE CODE.txt').exists() and (root / 'GPL-3.0.txt').exists() and (root / 'licences' / 'lib-a.txt').exists())
        check('licences/ is replaced whole', not (root / 'licences' / 'old-lib.txt').exists())
        check('the load order comes from Vortex when the package has none', '  Load order comes from Vortex, nothing to install here.' in r['lines'])
        check('a wrong build is said up front and is the Downgrade button\'s at the end',
              '  This Skyrim is not build 1.6.1170, which is the one the server runs.' in r['lines']
              and GAME_LATER in r['lines'])
        check('the script extender and the address library are the collection\'s, next',
              SKSE_LATER in r['lines']
              and ADDR_LATER in r['lines'] and r['later'] == (3 if load_order else 4),
              r['lines'] + ['later: ' + str(r['later'])])
        check('the online client and the load order are checked', CLIENT_OK in r['lines']
              and (LOAD_OK if load_order else LOAD_LATER) in r['lines'], r['lines'])
        check('it ends with the launcher\'s steps in the launcher\'s order, Downgrade first for a wrong build (#4496)',
              # What the first Play or the made folder builds is said after
              # the steps (#6339), so they are read from "Installed." on.
              'Installed.' in r['lines']
              and r['lines'][r['lines'].index('Installed.'):][:8] == ['Installed.', '', 'Next, in Thornswood:',
                                    '  1. Press Downgrade on the front page. Skyrim is not build 1.6.1170, and Steam downloads that build under your account.',
                                    COLLECTION_STEP,
                                    '  3. Press Connect Discord at the bottom of the left sidebar.',
                                    '  4. Press Play.', '']
              and r['lines'][-1] == 'Opening Thornswood now.')
        check('the closing lines no longer call the collection the next step, or ask for a save',
              not any('which is the next step' in l or 'save once' in l for l in r['lines']))
        check('the bar ends full', r['last'] == 1)
        check('each step is headed as the script headed it',
              all(h in r['lines'] for h in ['Finding Skyrim', 'The base game', 'Installing the mods', 'Settings', 'Checking']))

        # -- a second run over the same install goes through
        r2 = run('install', root, pkg, steam, game, '0', '')
        check('a second run over the same install goes through', r2['stop'] is None)

        # -- own folder chosen: Profile/Payload, nothing into the Steam copy
        root, pkg, steam, game = fixture('own')
        vortex = tmp / 'own' / 'VortexGame'
        write(vortex / 'SkyrimSE.exe', 'x')
        write(vortex / 'Data' / 'vortex.deployment.json', '{}')
        before = tree(steam)
        r = run('install', root, pkg, steam, game, '1', vortex)
        check('chosen: it installs (' + str(r['stop']) + ')', r['stop'] is None and r['bad'] == 0)
        check('chosen: the files go into Profile/Payload', (root / 'Profile' / 'Payload' / 'Data' / 'Thornswood.esp').read_text() == 'this build')
        check('chosen: nothing is written into the Steam copy', tree(steam) == before)
        check('chosen: no installed-into-game list', not (root / 'Profile' / 'installed-into-game.txt').exists())
        cfg = json.loads((root / 'config.json').read_text(encoding='utf-8'))
        check('chosen: MakeOwnGame and the Vortex folder go into config.json',
              cfg.get('MakeOwnGame') is True and cfg.get('VortexGame') == str(vortex))
        check('chosen: the launcher reads it as making the folder without asking', run('config', root / 'config.json')['makeOwnGame'] is True)
        check('chosen: the online client is read from Profile/Payload', CLIENT_OK in r['lines'])
        check('chosen: it says nothing was written into the Steam copy', 'Nothing was written into your Steam copy of Skyrim.' in r['lines'])

        root, pkg, steam, game = fixture('badvortex')
        notdeployed = tmp / 'badvortex' / 'NotDeployed'
        write(notdeployed / 'SkyrimSE.exe', 'x')
        r = run('install', root, pkg, steam, game, '0', notdeployed)
        cfg = json.loads((root / 'config.json').read_text(encoding='utf-8'))
        check('a folder Vortex never deployed into is said and not saved',
              'VortexGame' not in cfg and any('Vortex has not deployed into' in l for l in r['lines']) and r['stop'] is None)

        # -- a folder the launcher made: written into, not parked
        root, pkg, steam, game = fixture('made', made=True)
        before = tree(steam)
        r = run('install', root, pkg, steam, game, '0', '')
        check('made: it installs (' + str(r['stop']) + ')', r['stop'] is None)
        check('made: the files are written into Game', (root / 'Game' / 'Data' / 'Thornswood.esp').read_text() == 'this build')
        check('made: the folder is not parked', not any(p.name.startswith('Game-old-') for p in root.iterdir()))
        check('made: nothing goes into the Steam copy', tree(steam) == before)
        if load_order:
            check('made: it says the folder was updated in place', "Thornswood's own folder was updated in place." in r['lines'], r['lines'])
        else:
            # Once the own folder is made, Vortex has deployed, so no plugin
            # list is a broken install (#4680).
            check('made, with no load order on this PC: that is a failed check, said, and not called installed',
                  LOAD_MISS in r['lines'] and r['bad'] == 1 and 'Installed.' not in r['lines'], r['lines'])

        # -- replace two linked names in a made folder, with and without a copy error
        def linked_replacement(name):
            root, pkg, steam, game = fixture(name, made=True)
            vortex = root.parent / 'Vortex'
            steam_file = game / 'Data' / 'Steam.fixture'
            vortex_file = vortex / 'Vortex.fixture'
            write(steam_file, 'original Steam bytes')
            write(vortex_file, 'original Vortex bytes')
            own_data = root / 'Game' / 'Data'
            os.link(steam_file, own_data / 'A.fixture')
            os.link(vortex_file, own_data / 'B.fixture')
            write(pkg / 'Game' / 'Data' / 'A.fixture', 'new first file')
            write(pkg / 'Game' / 'Data' / 'B.fixture', 'new second file')
            write(root / 'Profile' / 'Payload' / 'old.fixture', 'previous payload')
            return root, pkg, steam, game, vortex, steam_file, vortex_file, own_data

        # Its own names, so the checks after it keep the folders they set up.
        def linked_cases():
            root, pkg, steam, game, vortex, steam_file, vortex_file, own_data = linked_replacement('made-copy-fails')
            before = tree(root)
            external = (tree(steam), tree(vortex))
            later = pkg / 'Game' / 'Data' / 'B.fixture'
            r = run('install', root, pkg, steam, game, '0', '', later)
            check('failed later copy stops without reporting success', not later.exists() and r['stop'] is not None
                  and 'B.fixture' in r['stop'] and 'Installed.' not in r['lines'])
            check('failed later copy leaves the whole install and both links intact', tree(root) == before
                  and os.path.samefile(steam_file, own_data / 'A.fixture')
                  and os.path.samefile(vortex_file, own_data / 'B.fixture'))
            check('failed later copy never writes through to Steam or Vortex', (tree(steam), tree(vortex)) == external)

            root, pkg, steam, game, vortex, steam_file, vortex_file, own_data = linked_replacement('made-copy-succeeds')
            external = (tree(steam), tree(vortex))
            r = run('install', root, pkg, steam, game, '0', '')
            installed = tree(own_data)
            check('successful replacement puts both new files in the made folder', r['stop'] is None
                  and installed.get('A.fixture') == b'new first file'
                  and installed.get('B.fixture') == b'new second file'
                  and not (root / 'Profile' / 'Payload').exists())
            check('successful replacement leaves both sources unchanged and breaks only the destination links',
                  (tree(steam), tree(vortex)) == external
                  and (own_data / 'A.fixture').is_file() and not os.path.samefile(steam_file, own_data / 'A.fixture')
                  and (own_data / 'B.fixture').is_file() and not os.path.samefile(vortex_file, own_data / 'B.fixture'))
        linked_cases()

        # -- an old Game folder with no record: parked, nothing deleted
        root, pkg, steam, game = fixture('leftover', leftover=True)
        r = run('install', root, pkg, steam, game, '0', '')
        parked = [p for p in root.iterdir() if p.name.startswith('Game-old-')]
        check('an old Game folder is parked as Game-old-<date>', len(parked) == 1 and not (root / 'Game').exists())
        check('nothing in the parked folder is deleted', len(parked) == 1 and (parked[0] / 'Data' / 'old.esp').read_text() == 'old install')

        # -- no note of what was accepted
        root, pkg, steam, game = fixture('noaccept', accepted=False)
        before = tree(steam)
        r = run('install', root, pkg, steam, game, '0', '')
        check('no accepted.json stops before anything is written',
              r['stop'] is not None and 'nothing was installed' in r['stop'] and tree(steam) == before
              and not (root / 'Profile' / 'installed-into-game.txt').exists())

        # -- no Steam copy
        root, pkg, steam, game = fixture('nosteam')
        r = run('install', root, pkg, '', '', '0', '')
        check('no Steam stops with the script\'s words', r['stop'] == 'Steam is not installed on this PC. Install Steam and Skyrim Special Edition in it, then run this again.')
        r = run('install', root, pkg, steam, '', '0', '')
        check('no Skyrim stops with the script\'s words', r['stop'] == 'Skyrim Special Edition was not found in any Steam library. Install it in Steam, then run this again.')

        # -- a missing client fails the install with a screenshot line
        root, pkg, steam, game = fixture('nomp', mp=False)
        r = run('install', root, pkg, steam, game, '0', '')
        check('a missing online client fails it, and the last line names it',
              r['bad'] == 1 and CLIENT_MISS in r['lines']
              and CLIENT_FAILED in r['lines'], r['lines'])

        # -- the agreements
        a = run('agree')
        check('Install is on for exactly one of the sixteen ways the four boxes can be ticked',
              a['gate'] == [False] * 15 + [True])
        rec = json.loads(a['json'])
        check('accepted.json has the time, the age statement, the three pages, when they were read and the about line, and nothing else',
              sorted(rec) == ['about', 'accepted', 'age', 'pages', 'pagesRead'] and rec['accepted'] == '2026-11-01T12:00:00Z'
              and sorted(rec['pages']) == ['privacy', 'rules', 'terms'] and rec['pagesRead'] == '2026-11-01T12:00:04Z')
        age_words = re.search(r'AgeWords = "([^"]+)"', agree).group(1)
        check('the age box is recorded as the statement that was ticked, when it was, with nothing about the person (#4417)',
              rec['age'] == {'statement': age_words, 'ticked': '2026-11-01T12:00:00Z'})
        terms_md = read(ROOT / 'site' / 'data' / 'site' / 'terms.md')
        check('the terms page says the installer\'s age box is kept as a record, as the record does',
              'the checkbox in the installer, are kept as a record of a statement' in terms_md)
        check('the about line says when the pages were read, not that it was when Install was pressed',
              'served it at pagesRead' in rec['about'] and 'when Install was pressed' not in rec['about'])
        check('each page is recorded with its address and hash, empty when the site did not answer',
              rec['pages']['terms'] == {'url': 'https://thornswood.net/terms', 'sha256': 'aa'}
              and rec['pages']['privacy']['sha256'] == '' and rec['pages']['rules']['sha256'] == '')
        check('only the site\'s own https pages open', a['site'] and not a['other'] and not a['http'])
        check('a page\'s version is the SHA-256 of its text', a['sha'] == 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')

        # -- the Vortex folder check, against OwnGame.PointAt's sentences
        owngame = read(APP / 'OwnGame.cs')
        v = run('vortex', tmp / 'nothing-here')
        check('a folder with no SkyrimSE.exe is refused with PointAt\'s sentence',
              v['why'] is not None and ' has no SkyrimSE.exe in it, so it is not a Skyrim folder and nothing changed. Choose the folder that Open Game Folder opens in Vortex.' in v['why']
              and ' has no SkyrimSE.exe in it, so it is not a Skyrim folder and nothing changed. Choose the folder that Open Game Folder opens in Vortex.' in owngame)
        v = run('vortex', notdeployed)
        check('a folder Vortex never deployed into is refused with PointAt\'s sentence',
              v['why'] is not None and v['why'].startswith('Vortex has not deployed into ')
              and 'the record Vortex leaves in every folder it deploys to, so nothing changed.' in owngame)
        v = run('vortex', '"' + str(vortex) + '"')
        check('a deployed folder is taken, quotes off', v['why'] is None and v['full'] == str(vortex), dict(v, expected=str(vortex)))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

print()
print(f'{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
