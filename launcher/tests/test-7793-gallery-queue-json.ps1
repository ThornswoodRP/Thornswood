$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $repo 'tests/Launcher-Csc.ps1')
$app = Join-Path $repo 'launcher/app'

# Compile the real gallery against a stand-in for its HTTP transport.
$fixture = @'
using System;
using System.Linq;

namespace Thornswood
{
    static class Discord
    {
        public const string Site = "https://localhost";
        public static string Ticket = "fixture";
        public static bool Linked => Ticket != null;
        public static int ResponseCode = 200;
        public static string Response;
        public static string Escape(string value) => value;
        public static int PostJson(string url, string body, out string reply) => throw new NotSupportedException();
        public static string SubmitSignIn;
        public static int PostBytes(string url, byte[] data, string type, int timeout, bool signed, out string reply)
            => PostBytes(url, data, type, timeout, signed ? Ticket : null, out reply);
        public static int PostBytes(string url, byte[] data, string type, int timeout, string ticket, out string reply)
        {
            if (!url.StartsWith(Site + "/api/gallery/submit?", StringComparison.Ordinal)) throw new InvalidOperationException("Wrong upload request");
            SubmitSignIn = ticket;
            reply = "{}";
            return 200;
        }
        public static System.Net.Http.HttpRequestMessage Signed(System.Net.Http.HttpMethod method, string url) => throw new NotSupportedException();
        // The sign-in goes in a header (#4701): the queue is asked for signed,
        // at an address with nothing after the door's name.
        public static int Send(string method, string url, string body, bool signed, out string reply)
        {
            if (method != "GET" || !signed || (url != Site + "/api/gallery/pending" && url != Site + "/api/gallery/mine")) throw new InvalidOperationException("Wrong queue request");
            reply = Response;
            return ResponseCode;
        }
    }

    static class Swallow
    {
        public static string Where;
        public static void Note(string where, Exception ex) { Where = where; }
    }

    static class Updater { public const string Version = "fixture"; }
    static class MediaStrip
    {
        public static byte[] Clean(byte[] data, string ext, out Exception error)
        {
            // Submit has already accepted the selected account by this point.
            Discord.Ticket = "fixture-account-two";
            error = null;
            return data;
        }
    }

    public static class GalleryQueueFixture
    {
        public static bool SubmitKeepsSelectedAccount(string path)
        {
            Discord.Ticket = "fixture-account-one";
            Discord.SubmitSignIn = null;
            string result = Gallery.Submit(path, "Fixture", "", "A fixture picture", out _, Discord.Ticket);
            return result == "" && Discord.Ticket == "fixture-account-two" &&
                Discord.SubmitSignIn == "fixture-account-one";
        }

        public static bool PreservesEntries()
        {
            Discord.Response = """
            {"pending":[{"name":"square.png","by":"Aela","note":"A sign read \"town hall\". The carving was shaped like }.","alt":"A courtyard with a }-shaped arch.","at":1700000000000,"from":"launcher","copies":[800,1200,1600,800]},{"name":"road.png","by":"Vilkas"}],"other":{"name":"elsewhere.png"}}
            """;
            var queue = Gallery.Queue(out string bad);
            return bad == "" && queue.Count == 2 &&
                queue[0].Name == "square.png" && queue[0].By == "Aela" &&
                queue[0].Note == "A sign read \"town hall\". The carving was shaped like }." &&
                queue[0].Alt == "A courtyard with a }-shaped arch." &&
                queue[0].From == "launcher" &&
                queue[0].When == DateTimeOffset.FromUnixTimeMilliseconds(1700000000000).LocalDateTime &&
                queue[0].Copies.SequenceEqual(new[] { 800, 1600 }) &&
                queue[1].Name == "road.png" && queue[1].By == "Vilkas" &&
                queue[1].When == DateTime.MinValue && queue[1].Copies.Length == 0;
        }

        public static bool EmptyQueue()
        {
            Discord.Response = "{\"pending\":[]}";
            return Gallery.Queue(out string bad).Count == 0 && bad == "";
        }

        public static bool OwnPending()
        {
            Discord.Response = "{\"pending\":[{\"name\":\"mine.png\",\"by\":\"Aela\",\"alt\":\"A forest\"}]}";
            var mine = Gallery.Mine(out string bad);
            return bad == "" && mine.Count == 1 && mine[0].Alt == "A forest";
        }

        public static bool BadResponse()
        {
            Discord.Response = "Thornswood is updating";
            return Gallery.Queue(out string bad).Count == 0 && bad.Length > 0 && Swallow.Where == "Gallery.Queue";
        }

        public static bool Refusal()
        {
            Discord.Response = "{\"error\":\"Queue is unavailable.\"}";
            Discord.ResponseCode = 403;
            return Gallery.Queue(out string bad).Count == 0 && bad == "Queue is unavailable.";
        }
    }
}
'@

$sources = @('Gallery.cs', 'GalleryAlt.cs', 'GalleryUpload.cs') | ForEach-Object { Join-Path $app $_ }
$assembly = Add-LauncherType -File $sources -Source $fixture
$driver = $assembly.GetType('Thornswood.GalleryQueueFixture', $true)
$fail = 0
$checks = [ordered]@{
    PreservesEntries = 'A note and description containing a closing brace preserve both pending entries and their fields'
    OwnPending = 'Your own pending list reads the same submission fields'
    EmptyQueue = 'An empty pending array comes back without an error'
    BadResponse = 'An unreadable response is distinguished from an empty queue'
    Refusal = 'A site refusal retains its message'
}
foreach ($check in $checks.GetEnumerator()) {
    if ($driver.GetMethod($check.Key).Invoke($null, @())) { Write-Host "PASS  $($check.Value)" }
    else { $fail++; Write-Host "FAIL  $($check.Value)" }
}
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('gallery-account-' + [Guid]::NewGuid().ToString('N') + '.gif')
try {
    [IO.File]::WriteAllBytes($scratch, [byte[]]@(1))
    if ($driver.GetMethod('SubmitKeepsSelectedAccount').Invoke($null, @($scratch.PSObject.BaseObject))) {
        Write-Host 'PASS  Submit keeps the checked sign-in after the account changes during file preparation'
    } else {
        $fail++
        Write-Host 'FAIL  Submit did not send with the checked sign-in after the account changed'
    }
} finally {
    [IO.File]::Delete($scratch)
}
if ($fail) { exit 1 }
