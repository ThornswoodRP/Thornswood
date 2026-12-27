using System;
using System.IO;
using System.Diagnostics;
using System.Net.Http;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Controls.Primitives;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Avalonia.Threading;
using SkiaSharp;

namespace Thornswood
{
    static class NewsPictures
    {
        // The "!" is optional: a cloud session's way to GitHub takes it off (#10144).
        static readonly Regex Line = new Regex(@"^!?\[([^\]\r\n]{1,160})\]\((https://thornswood\.net/news-[a-z0-9][a-z0-9-]{0,119}\.(?:png|jpg|webp))\)$");
        static readonly Regex Controls = new Regex(@"[\x00-\x1f\x7f]");
        // ECMAScript's trim set, shared with Python and the browser parser.
        static readonly char[] CaptionSpace = "\u0009\u000a\u000b\u000c\u000d \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff".ToCharArray();
        const int MaxBytes = 4 * 1024 * 1024;
        static readonly HttpClient web = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
        { Timeout = TimeSpan.FromSeconds(8) };

        internal static NewsPicture Parse(string line)
        {
            Match m = Line.Match(line ?? "");
            if (!m.Success) return null;
            string alt = m.Groups[1].Value.Trim(CaptionSpace);
            return alt.Length == 0 || Controls.IsMatch(alt) ? null : new NewsPicture { Url = m.Groups[2].Value, Alt = alt };
        }

        // Kept separate from decoding and the view so the response size and
        // timeout are checked even when a server omits Content-Length.
        internal static async Task<byte[]> Read(NewsPicture picture, HttpClient client, CancellationToken cancelled)
        {
            if (picture == null || Parse("![" + picture.Alt + "](" + picture.Url + ")") == null) return null;
            using (var stop = CancellationTokenSource.CreateLinkedTokenSource(cancelled))
            {
                stop.CancelAfter(TimeSpan.FromSeconds(8));
                using (HttpResponseMessage response = await client.GetAsync(picture.Url, HttpCompletionOption.ResponseHeadersRead, stop.Token).ConfigureAwait(false))
                {
                    if (!response.IsSuccessStatusCode || response.Content.Headers.ContentLength > MaxBytes) return null;
                    using (Stream body = await response.Content.ReadAsStreamAsync(stop.Token).ConfigureAwait(false))
                    using (var bytes = new MemoryStream())
                    {
                        byte[] buffer = new byte[16384];
                        int count;
                        while ((count = await body.ReadAsync(buffer.AsMemory(), stop.Token).ConfigureAwait(false)) > 0)
                        {
                            if (bytes.Length + count > MaxBytes) return null;
                            bytes.Write(buffer, 0, count);
                        }
                        return bytes.ToArray();
                    }
                }
            }
        }

        internal static async Task<Bitmap> Fetch(NewsPicture picture, HttpClient client, CancellationToken cancelled)
        {
            var elapsed = Stopwatch.StartNew();
            using (var stop = CancellationTokenSource.CreateLinkedTokenSource(cancelled))
            {
                stop.CancelAfter(TimeSpan.FromSeconds(8));
                byte[] bytes = await Read(picture, client, stop.Token).ConfigureAwait(false);
                if (bytes == null || bytes.Length == 0) return null;
                stop.Token.ThrowIfCancellationRequested();
                if (elapsed.Elapsed >= TimeSpan.FromSeconds(8)) throw new TimeoutException("News screenshot deadline");
                // Read dimensions before allocating pixels. Both source and
                // displayed dimensions are bounded, including tall pictures.
                using (var codec = SKCodec.Create(new MemoryStream(bytes)))
                {
                    if (codec == null) return null;
                    int w = codec.Info.Width, h = codec.Info.Height;
                    if (w <= 0 || h <= 0 || w > 8192 || h > 8192 || (long)w * h > 16000000) return null;
                    stop.Token.ThrowIfCancellationRequested();
                    if (elapsed.Elapsed >= TimeSpan.FromSeconds(8)) throw new TimeoutException("News screenshot deadline");
                    Bitmap decoded;
                    using (var stream = new MemoryStream(bytes))
                        decoded = (double)h / w > 600.0 / 960
                            ? Bitmap.DecodeToHeight(stream, Math.Min(h, 600))
                            : Bitmap.DecodeToWidth(stream, Math.Min(w, 960));
                    if (stop.IsCancellationRequested || elapsed.Elapsed >= TimeSpan.FromSeconds(8))
                    {
                        decoded.Dispose(); stop.Token.ThrowIfCancellationRequested();
                        throw new TimeoutException("News screenshot deadline");
                    }
                    return decoded;
                }
            }
        }

        /// <summary>
        /// A post's pictures over it, up to three side by side. One that has
        /// not loaded takes no room, so the others share the width.
        /// </summary>
        internal static UniformGrid Strips(NewsPicture[] pictures, Action<string> open, Func<NewsPicture, CancellationToken, Task<Bitmap>> fetch = null)
        {
            var row = new UniformGrid { Rows = (pictures.Length + 2) / 3 };
            foreach (NewsPicture picture in pictures) row.Children.Add(Strip(picture, open, fetch));
            return row;
        }

        /// <summary>
        /// The picture as a strip over its post: a button that fills the
        /// post's width, cut to 150 high, whose press opens the whole picture.
        /// It is not there until the picture has loaded, so a slow or failed
        /// read leaves no gap, and it is asked again the next time the page is
        /// shown.
        /// </summary>
        internal static Button Strip(NewsPicture picture, Action<string> open, Func<NewsPicture, CancellationToken, Task<Bitmap>> fetch = null)
        {
            var image = new Image { Stretch = Stretch.UniformToFill, Height = 150, HorizontalAlignment = HorizontalAlignment.Stretch };
            var strip = new Button
            {
                Theme = Shell.Look("Tile"), Content = image, Height = 150, IsVisible = false,
                HorizontalAlignment = HorizontalAlignment.Stretch, HorizontalContentAlignment = HorizontalAlignment.Stretch
            };
            AutomationProperties.SetName(strip, "Open the picture: " + picture.Alt);
            ToolTip.SetTip(strip, picture.Alt);
            strip.Click += delegate { open(picture.Url); };
            int generation = 0;
            CancellationTokenSource loading = null;
            strip.DetachedFromVisualTree += delegate
            {
                generation++;
                loading?.Cancel(); loading?.Dispose(); loading = null;
                (image.Source as Bitmap)?.Dispose(); image.Source = null;
                strip.IsVisible = false;
            };
            strip.AttachedToVisualTree += delegate
            {
                int mine = ++generation;
                loading = new CancellationTokenSource();
                CancellationToken token = loading.Token;
                _ = Task.Run(async delegate
                {
                    Bitmap loaded = null;
                    try { loaded = await (fetch != null ? fetch(picture, token) : Fetch(picture, web, token)).ConfigureAwait(false); }
                    catch (Exception ex)
                    {
                        // Leaving the page cancels its work normally. A
                        // timeout while it is still attached is a failed load.
                        if (!(ex is OperationCanceledException) || !token.IsCancellationRequested) Swallow.Note("News picture", ex);
                    }
                    Dispatcher.UIThread.Post(delegate
                    {
                        if (mine != generation) { loaded?.Dispose(); return; }
                        image.Source = loaded; strip.IsVisible = loaded != null;
                    });
                });
            };
            return strip;
        }
    }
}
