# Compiles the actual gallery video implementation without opening a window.
#
# #9903: a waiting video is opened with the code the site hands staff for
# that one file, never the sign-in. No address this builds, or hands to the
# player's page, holds the sign-in, and the one call that asks for the code
# sends the sign-in in the Authorization header.
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $repo 'tests/Launcher-Csc.ps1')

$failed = 0
$passed = 0
function Yes([string]$what, [bool]$ok) {
    if ($ok) { Write-Output ('PASS  ' + $what); $script:passed++ } else { Write-Output ('FAIL  ' + $what); $script:failed++ }
}

# What FetchCode sends, read from its source: the site's door, the header,
# and an address built from the door alone.
$src = Get-Content -Raw (Join-Path $repo 'launcher/app/GalleryVideo.cs')
$fetch = [regex]::Match($src, '(?s)internal static string FetchCode\(.*?\n        \}\r?\n')
Yes 'FetchCode asks the site''s video-code door' ($fetch.Success -and $fetch.Value.Contains('Discord.Site + "/api/gallery/video-code"'))
Yes 'with the sign-in in the Authorization header' ($fetch.Value -match 'Headers\.TryAddWithoutValidation\("Authorization", "Ticket " \+ ticket\)')
Yes 'and in no address it builds' ($fetch.Success -and -not $fetch.Value.Contains('ticket='))
Yes 'no address in the player is built with ?ticket=' (-not $src.Contains('?ticket='))
Yes 'the code is fetched off the UI thread' ($src -match 'Task\.Run\(\(\) =>\s*\{\s*string code = FetchCode\(')

$driver = @'
using System;
using System.Text;

namespace Thornswood
{
    static class GalleryVideoTest
    {
        static int passed, failed;

        static void Check(string name, bool condition)
        {
            Console.WriteLine((condition ? "PASS  " : "FAIL  ") + name);
            if (condition) passed++; else failed++;
            if (!condition) Environment.ExitCode = 1;
        }

        static void Main()
        {
            const string ticket = "tk1.eyJkIjoiNDQ0IiwibiI6IkxvcmUiLCJ4Ijo5OTk5OTk5OTk5OTk5fQ.0123456789abcdef0123456789abcdef";
            const string code = "vc1.eyJuIjoid2luZGhlbG0ud2VibSIsIngiOjF9.89abcdef0123456789abcdef01234567";

            Uri published = GalleryVideo.Address("on the road.MP4", false, ticket);
            Check("approved MP4 uses the public site and nothing else",
                published?.AbsoluteUri == "https://thornswood.net/shot/on%20the%20road.MP4");
            Uri pending = GalleryVideo.Address("windhelm.webm", true, code);
            Check("a waiting WebM uses the pending site endpoint and its code",
                pending?.AbsoluteUri == "https://thornswood.net/up/windhelm.webm?code=" + code);
            Check("the sign-in where the code goes builds no address",
                GalleryVideo.Address("windhelm.webm", true, ticket) == null);
            Check("nor does anything else that is not a video code",
                GalleryVideo.Address("windhelm.webm", true, "test&a") == null &&
                GalleryVideo.Address("windhelm.webm", true, "vc1.a.b&ticket=x") == null &&
                GalleryVideo.Address("windhelm.webm", true, "") == null);
            Check("no code means no pending video address",
                GalleryVideo.Address("windhelm.webm", true, null) == null);
            Check("only supported video filenames are passed to playback",
                GalleryVideo.Address("shot.png", false, null) == null &&
                GalleryVideo.Address("https://example.com/clip.mp4", false, null) == null &&
                GalleryVideo.Address("../clip.mp4", false, null) == null);
            var page = GalleryVideo.Page(pending, "<Windhelm>.webm");
            Check("player shows controls for one site video and waits for a play action",
                page.Contains("<video controls") && !page.Contains("autoplay") &&
                page.Contains("type=\"video/webm\"") &&
                page.Contains("src=\"https://thornswood.net/up/windhelm.webm?code=" + code + "\""));
            Check("the name is accessible and treated as text in the player",
                page.Contains("aria-label=\"&lt;Windhelm&gt;.webm\"") && !page.Contains("<Windhelm>"));
            Uri address = GalleryVideo.PageAddress(page);
            int delimiter = address.AbsoluteUri.IndexOf(',');
            Check("the allowed navigation exactly represents the generated player",
                address.AbsoluteUri.StartsWith("data:text/html;charset=utf-8;base64,") &&
                Encoding.UTF8.GetString(Convert.FromBase64String(address.AbsoluteUri.Substring(delimiter + 1))) == page);

            string[] parts = ticket.Split('.');
            string built = (published?.AbsoluteUri ?? "") + "\n" + (pending?.AbsoluteUri ?? "") + "\n" + page + "\n" + address.AbsoluteUri;
            Check("no address built or handed to the player holds the sign-in or any part of it",
                built.IndexOf(ticket, StringComparison.Ordinal) < 0 && built.IndexOf(parts[1], StringComparison.Ordinal) < 0 &&
                built.IndexOf(parts[2], StringComparison.Ordinal) < 0 && built.IndexOf("ticket", StringComparison.OrdinalIgnoreCase) < 0);

            Check("with no sign-in there is no code and a sentence why",
                GalleryVideo.FetchCode("windhelm.webm", null, out string why) == null && why.Contains("Connect Discord"));
            Console.WriteLine(passed + " passed, " + failed + " failed");
        }
    }
}
'@
$built = Build-LauncherCode -Launcher -Source $driver -Exe -Main 'Thornswood.GalleryVideoTest'
$compiled = @(Invoke-LauncherExe $built)
$code = $LASTEXITCODE
$compiled | Write-Output
# The compiled part ends on its own count; the whole harness ends on both parts'.
$part = [regex]::Match(($compiled -join "`n"), '(?m)^(\d+) passed, (\d+) failed')
if ($part.Success) { $passed += [int]$part.Groups[1].Value; $failed += [int]$part.Groups[2].Value }
if ($code -ne 0 -and -not ($part.Success -and [int]$part.Groups[2].Value -gt 0)) { $failed++ }
Write-Output "$passed passed, $failed failed"
exit ([int]($failed -gt 0))
