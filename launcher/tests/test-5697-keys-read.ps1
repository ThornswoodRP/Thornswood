<#
  test-5697-keys-read.ps1

      pwsh -NoProfile -File .\launcher\tests\test-5697-keys-read.ps1

  Issue #5697, part of #4351. launcher\app\Keys.cs reads the key binds out of
  Data\SKSE\Plugins\Thornswood.ini for the Play page's card and the voice
  line, and the only harness that named it (tests\test-3126-settings.js) read
  it as text. This builds the shipped Keys.cs with a driver and reads scratch
  ini files, and holds that:

    1. with no Thornswood.ini, it names no key;
    2. the template (launcher\Thornswood.ini) reads G, H, P, Y, J, K and V,
       in the order the launcher shows them;
    3. with none of the seven keys in the file, each is the template's, so the
       defaults in Keys.cs and the template agree;
    4. a rebound key reads as it is bound: a letter, a mouse button, and a
       code it has no name for; the key's name is read in any case;
    5. a commented line is not read, and the line after it is;
    6. a line it cannot read (not a number, or no value) gives the
       template's key and stops nothing.

  Read only apart from files under its own temp folder.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path (Join-Path $Repo 'tests') 'Launcher-Csc.ps1')   # the .NET SDK the launcher builds with
$keysCs = [IO.Path]::Combine($Repo, 'launcher', 'app', 'Keys.cs')
$template = [IO.Path]::Combine($Repo, 'launcher', 'Thornswood.ini')

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('keys-read-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null

# Paths and Swallow stand in for the launcher's own: Keys.cs reads the game
# folder from Paths.Game and notes what it swallows with Swallow.Note.
$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace Thornswood
{
    static class Paths { public static string Game; }
    static class Swallow
    {
        public static int Noted;
        public static void Note(string where, Exception e) { Noted++; }
    }

    static class KeysTest
    {
        static int fail;
        static void Yes(string what, bool ok)
        {
            Console.WriteLine((ok ? "PASS  " : "FAIL  ") + what);
            if (!ok) fail++;
        }

        // The ini at the path Keys.cs reads, under a game folder of its own.
        static int games;
        static string Game(string text)
        {
            string game = Path.Combine(dir, "game" + (++games));
            Directory.CreateDirectory(game);
            if (text != null)
            {
                string ini = Path.Combine(game, "Data\\SKSE\\Plugins\\Thornswood.ini");
                Directory.CreateDirectory(Path.GetDirectoryName(ini));
                File.WriteAllText(ini, text);
            }
            Paths.Game = game;
            return game;
        }
        static string dir;

        static string Shown()
        {
            return string.Join(",", Keys.All().Select(b => b.Id + "=" + b.Value));
        }

        static int Main(string[] args)
        {
            dir = args[0];
            string template = File.ReadAllText(args[1]);
            const string want = "emotewheel=G,tradewith=H,party=P,friendkey=Y,journal=J,skills=K,ptt=V";

            // 1. no file
            Game(null);
            Yes("1. no Thornswood.ini: no key is named", Keys.All().Count == 0);

            // 2. the template
            Game(template);
            string t = Shown();
            Console.WriteLine("      " + t);
            Yes("2. the template reads G, H, P, Y, J, K and V, in the launcher's order", t == want);
            Yes("   each names the key it was read from", string.Join(",", Keys.All().Select(b => b.Key)) ==
                "WheelKey,TradeWithKey,PartyKey,FriendKey,JournalKey,SkillsKey,PushToTalk");

            // 3. none of the seven in the file
            string none = string.Join("\n", template.Split('\n').Where(l =>
                !new[] { "WheelKey", "TradeWithKey", "PartyKey", "FriendKey", "JournalKey", "SkillsKey", "PushToTalk" }
                    .Any(k => l.TrimStart().StartsWith(k + " ") || l.TrimStart().StartsWith(k + "="))));
            Game(none);
            Yes("3. with none of the seven keys in the file, each is the template's", Shown() == want);

            // 4. rebound
            Game(template.Replace("WheelKey = 34", "WheelKey = 47").Replace("PushToTalk = 47", "PushToTalk = 256")
                         .Replace("FriendKey = 21", "FriendKey = 999").Replace("PartyKey = 25", "partykey=48"));
            string r = Shown();
            Console.WriteLine("      " + r);
            Yes("4. a rebound key reads as bound: the wheel on V, push to talk on the left mouse button", r.Contains("emotewheel=V") && r.Contains("ptt=Left mouse"));
            Yes("   a code it has no name for reads as its number", r.Contains("friendkey=code 999"));
            Yes("   and the key's name is read in any case, with no spaces round =", r.Contains("party=B"));

            // 5. comments
            Game("; WheelKey = 16\n# JournalKey = 16\nWheelKey = 18\n");
            string c = Shown();
            Yes("5. commented lines are not read, and the line after one is", c.Contains("emotewheel=E") && c.Contains("journal=J"));

            // 6. lines it cannot read
            int noted = Swallow.Noted;
            Game("WheelKey = G\nTradeWithKey =\n");
            string u = Shown();
            Console.WriteLine("      " + u);
            Yes("6. a value that is not a number, or none, gives the template's key", u.Contains("emotewheel=G") && u.Contains("tradewith=H"));
            Yes("   and none of it is an error", Swallow.Noted == noted);

            return fail == 0 ? 0 : 1;
        }
    }
}
'@

$exe = $null
try { $exe = Build-LauncherCode -Exe -Main 'Thornswood.KeysTest' -Source $driver -File @($keysCs) }
catch { ($_.Exception.Message -split "`n") | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" } }
Yes 'Keys.cs builds with the driver, with the .NET SDK the launcher builds with' ($null -ne $exe)
if ($exe) {
    $ErrorActionPreference = 'Continue'
    $said = @(Invoke-LauncherExe $exe $tmp $template 2>&1 | ForEach-Object { [string]$_ })
    $code = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    foreach ($l in $said) {
        if ($l -like 'PASS  *') { $script:pass++ } elseif ($l -like 'FAIL  *') { $script:fail++ }
        Write-Host $l
    }
    Yes 'the driver ran to its end without throwing' ($code -eq 0 -or @($said | Where-Object { $_ -like 'FAIL  *' }).Count -gt 0)
}

try { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction Stop } catch { }
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 } else { exit 0 }
