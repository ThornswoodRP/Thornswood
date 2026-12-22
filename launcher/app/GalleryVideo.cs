using System;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Platform;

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
        // the public feed. The ticket is used only for the selected staff item.
        public static Uri Address(string name, bool pending, string ticket)
        {
            if (!IsVideo(name) || !Regex.IsMatch(name, @"\A[A-Za-z0-9._ -]+\z") ||
                (pending && string.IsNullOrEmpty(ticket))) return null;

            return new Uri(Discord.Site + (pending ? "/up/" : "/shot/") + Uri.EscapeDataString(name) +
                (pending ? "?ticket=" + Uri.EscapeDataString(ticket) : ""));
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
            Uri source = Address(name, pending, pending ? Discord.Ticket : null);
            if (source == null)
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

            string page = Page(source, name);
            Uri pageAddress = PageAddress(page);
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
                e.Cancel = e.Request != null && e.Request.AbsoluteUri != "about:blank" && e.Request.AbsoluteUri != pageAddress.AbsoluteUri;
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
                try
                {
                    view.Stop();
                    view.Navigate(new Uri("about:blank"));
                }
                catch (Exception ex) { Swallow.Note("GalleryVideo, closing the video player", ex); }
                finally { panel.Children.Remove(view); }
            };
            view.NavigateToString(page);
            window.Show(owner);
            error = "";
            return true;
        }
    }
}
