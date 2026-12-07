# Compiles the actual gallery video implementation without opening a window.
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $repo 'tests/Launcher-Csc.ps1')

$driver = @'
using System;
using System.Text;

namespace Thornswood
{
    static class GalleryVideoTest
    {
        static void Check(string name, bool condition)
        {
            Console.WriteLine((condition ? "PASS  " : "FAIL  ") + name);
            if (!condition) Environment.ExitCode = 1;
        }

        static void Main()
        {
            Uri published = GalleryVideo.Address("on the road.MP4", false, "not-for-public");
            Check("approved MP4 uses the public site and no ticket",
                published?.AbsoluteUri == "https://thornswood.net/shot/on%20the%20road.MP4");
            Uri pending = GalleryVideo.Address("windhelm.webm", true, "test&a");
            Check("staff WebM uses the pending site endpoint and an encoded credential",
                pending?.AbsoluteUri == "https://thornswood.net/up/windhelm.webm?ticket=test%26a");
            Check("no staff credential means no pending video address",
                GalleryVideo.Address("windhelm.webm", true, null) == null);
            Check("only supported video filenames are passed to playback",
                GalleryVideo.Address("shot.png", false, null) == null &&
                GalleryVideo.Address("https://example.com/clip.mp4", false, null) == null &&
                GalleryVideo.Address("../clip.mp4", false, null) == null);
            var page = GalleryVideo.Page(pending, "<Windhelm>.webm");
            Check("player shows controls for one site video and waits for a play action",
                page.Contains("<video controls") && !page.Contains("autoplay") &&
                page.Contains("type=\"video/webm\"") &&
                page.Contains("src=\"https://thornswood.net/up/windhelm.webm?ticket=test%26a\""));
            Check("the name is accessible and treated as text in the player",
                page.Contains("aria-label=\"&lt;Windhelm&gt;.webm\"") && !page.Contains("<Windhelm>"));
            Uri address = GalleryVideo.PageAddress(page);
            int delimiter = address.AbsoluteUri.IndexOf(',');
            Check("the allowed navigation exactly represents the generated player",
                address.AbsoluteUri.StartsWith("data:text/html;charset=utf-8;base64,") &&
                Encoding.UTF8.GetString(Convert.FromBase64String(address.AbsoluteUri.Substring(delimiter + 1))) == page);
        }
    }
}
'@
$built = Build-LauncherCode -Launcher -Source $driver -Exe -Main 'Thornswood.GalleryVideoTest'
Invoke-LauncherExe $built
exit $LASTEXITCODE
