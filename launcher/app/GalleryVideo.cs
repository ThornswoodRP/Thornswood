using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Platform;
using Avalonia.Threading;

namespace Thornswood
{
    static class GalleryVideo
    {
        public static bool IsVideo(string name)
        {
            return MediaType(name).Length > 0;
        }

        static string MediaType(string name)
        {
            if (name == null) return "";
            if (name.EndsWith(".mp4", StringComparison.OrdinalIgnoreCase)) return "video/mp4";
            if (name.EndsWith(".webm", StringComparison.OrdinalIgnoreCase)) return "video/webm";
            return "";
        }

        // Build from the site's existing file-name contract, never a URL from
        // the public feed. A waiting video is opened with the code the site
        // hands staff for that one file (#9903), never the sign-in: a video
        // element cannot send a header, so whatever opens it sits in the
        // address. Anything that is not such a code builds no address.
        public static Uri Address(string name, bool pending, string code)
        {
            if (!IsVideo(name) || !Regex.IsMatch(name, @"\A[A-Za-z0-9._ -]+\z") ||
                (pending && !IsCode(code))) return null;

            return new Uri(Discord.Site + (pending ? "/up/" : "/shot/") + Uri.EscapeDataString(name) +
                (pending ? "?code=" + Uri.EscapeDataString(code) : ""));
        }

        /// <summary>The shape the site's video code has: vc1.&lt;body&gt;.&lt;signature&gt;.</summary>
        internal static bool IsCode(string code)
        {
            return code != null && Regex.IsMatch(code, @"\Avc1\.[A-Za-z0-9_-]+\.[0-9a-f]+\z");
        }

        /// <summary>
        /// Blocking. Call it off the UI thread. Asks the site for the code that
        /// opens one waiting video, with the sign-in in the Authorization
        /// header, where no address holds it. The code, or null and a sentence
        /// to show.
        /// </summary>
        internal static string FetchCode(string name, string ticket, out string error)
        {
            error = "";
            if (string.IsNullOrEmpty(ticket))
            {
                error = "Connect Discord first, so the site knows who is asking.";
                return null;
            }
            try
            {
                using var request = new HttpRequestMessage(HttpMethod.Post, Discord.Site + "/api/gallery/video-code");
                request.Headers.TryAddWithoutValidation("Authorization", "Ticket " + ticket);
                request.Content = new StringContent("{\"name\":\"" + Discord.Escape(name) + "\"}", Encoding.UTF8, "application/json");
                using var response = Http.Send(request, 15000);
                using var doc = JsonDocument.Parse(Http.Body(response, 15000));
                if (response.IsSuccessStatusCode && doc.RootElement.TryGetProperty("code", out var code) &&
                    code.ValueKind == JsonValueKind.String && IsCode(code.GetString()))
                    return code.GetString();
                error = doc.RootElement.TryGetProperty("error", out var why) && why.ValueKind == JsonValueKind.String
                    ? why.GetString()
                    : "The site would not open that video. Refresh Gallery and try again.";
            }
            catch (JsonException ex)
            {
                Swallow.Note("GalleryVideo, reading the video code", ex);
                error = "The site's answer could not be read. Refresh Gallery and try again.";
            }
            catch (Exception ex)
            {
                Swallow.Note("GalleryVideo, asking for the video code", ex);
                error = "Could not reach thornswood.net to open that video.";
            }
            return null;
        }

        public static string Page(Uri source, string name)
        {
            return """
                <!doctype html>
                <html lang="en">
                <meta charset="utf-8">
                <meta name="referrer" content="no-referrer">
                <meta http-equiv="Content-Security-Policy" content="default-src 'none'; media-src https://thornswood.net; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
                <title>Gallery video</title>
                <style>
                html,body { width:100%; height:100%; margin:0; background:#151310; color:white; font:16px system-ui; }
                video { width:100%; height:100%; }
                p { padding:1rem; }
                </style>
                <video controls preload="metadata" controlslist="nodownload" disablepictureinpicture aria-label="{0}">
                  <source src="{1}" type="{2}">
                </video>
                <p id="failure" role="status" hidden>This video could not be played. It may have been removed or use an unsupported codec.</p>
                <script>
                document.querySelector('source').addEventListener('error', () => {
                    document.querySelector('video').hidden = true;
                    document.querySelector('#failure').hidden = false;
                });
                </script>
                </html>
                """.Replace("{2}", MediaType(name))
                   .Replace("{1}", WebUtility.HtmlEncode(source.AbsoluteUri))
                   .Replace("{0}", WebUtility.HtmlEncode(name));
        }

        internal static Uri PageAddress(string page)
        {
            return new Uri("data:text/html;charset=utf-8;base64," + Convert.ToBase64String(Encoding.UTF8.GetBytes(page)));
        }

        public static bool TryShow(Window owner, string name, bool pending, out string error)
        {
            // The approved address checks the name for both: a waiting video
            // has the same name rules, and its own address needs its code first.
            Uri source = Address(name, false, null);
            string ticket = pending ? Discord.Ticket : null;
            if (source == null || (pending && string.IsNullOrEmpty(ticket)))
            {
                error = pending
                    ? "This pending video is unavailable. Check your Discord link and refresh Gallery."
                    : "This video is unavailable. Refresh Gallery and try again.";
                return false;
            }

            if (!WebViewAdapterInfo.GetAdapterInfo(WebViewAdapterType.WebView2).IsInstalled)
            {
                error = "Video playback needs the Microsoft Edge WebView2 Runtime. You can also play approved videos on the Gallery website.";
                return false;
            }

            // The one page this player may show, once it is made.
            Uri pageAddress = null;
            bool closed = false;
            var view = new NativeWebView { AdapterPreference = new[] { WebViewAdapterType.WebView2 } };
            view.EnvironmentRequested += (_, e) =>
            {
                e.EnableDevTools = false;
                if (e is WindowsWebView2EnvironmentRequestedEventArgs windows)
                {
                    windows.IsInPrivateModeEnabled = true;
                    windows.UserDataFolder = Path.Combine(Paths.ProfileDir, "GalleryPlayer");
                }
            };
            view.NavigationStarted += (_, e) =>
                e.Cancel = e.Request != null && e.Request.AbsoluteUri != "about:blank" &&
                           (pageAddress == null || e.Request.AbsoluteUri != pageAddress.AbsoluteUri);
            view.NewWindowRequested += (_, e) => e.Handled = true;
            var status = new TextBlock { Text = "Opening video…", Margin = new Thickness(12, 6) };
            view.NavigationCompleted += (_, e) =>
            {
                status.IsVisible = !e.IsSuccess;
                status.Text = "Could not open the player. Close this window and try again.";
            };
            view.ProcessTerminated += (_, _) =>
            {
                status.Text = "The video player closed unexpectedly. Close this window and try again.";
                status.IsVisible = true;
            };
            view.PropertyChanged += (_, e) =>
            {
                if (e.Property == NativeWebView.AdapterInfoProperty &&
                    view.AdapterInfo is DetailedWebViewAdapterInfo { UnavailableReason.Length: > 0 })
                {
                    status.Text = "Could not start the video player. Close this window and try again.";
                    status.IsVisible = true;
                }
            };
            var panel = new DockPanel();
            DockPanel.SetDock(status, Dock.Top);
            panel.Children.Add(status);
            panel.Children.Add(view);
            var window = new Window
            {
                Title = "Thornswood Gallery · " + name,
                Width = 800,
                Height = 500,
                MinWidth = 360,
                MinHeight = 240,
                WindowStartupLocation = WindowStartupLocation.CenterOwner,
                Content = panel
            };
            window.Closing += (_, _) =>
            {
                closed = true;
                try
                {
                    view.Stop();
                    view.Navigate(new Uri("about:blank"));
                }
                catch (Exception ex) { Swallow.Note("GalleryVideo, closing the video player", ex); }
                finally { panel.Children.Remove(view); }
            };
            void Play(Uri video)
            {
                string page = Page(video, name);
                pageAddress = PageAddress(page);
                view.NavigateToString(page);
            }
            if (!pending) Play(source);
            window.Show(owner);
            if (pending)
            {
                // Off the UI thread: the ask waits on the site.
                Task.Run(() =>
                {
                    string code = FetchCode(name, ticket, out string why);
                    Dispatcher.UIThread.Post(() =>
                    {
                        if (closed) return;
                        Uri video = Address(name, true, code);
                        if (video != null) { Play(video); return; }
                        status.Text = why.Length > 0 ? why : "This pending video is unavailable. Refresh Gallery and try again.";
                        status.IsVisible = true;
                    });
                });
            }
            error = "";
            return true;
        }
    }
}
