using System;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Avalonia.Platform;
using Avalonia.Threading;

namespace Thornswood.Tests
{
    static class NewsPictureChecks
    {
        sealed class Answer : HttpMessageHandler
        {
            internal HttpResponseMessage Response;
            protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            {
                // A real HTTP handler does not resume on Avalonia's UI thread.
                // This fixture is synchronously awaited there by the check.
                if (Response == null) await Task.Delay(Timeout.Infinite, cancellationToken).ConfigureAwait(false);
                return Response;
            }
        }
        sealed class Uncounted : HttpContent
        {
            readonly byte[] bytes = new byte[4 * 1024 * 1024 + 1];
            protected override bool TryComputeLength(out long length) { length = 0; return false; }
            protected override Task SerializeToStreamAsync(Stream stream, TransportContext context) => stream.WriteAsync(bytes).AsTask();
            protected override Task<Stream> CreateContentReadStreamAsync() => Task.FromResult<Stream>(new MemoryStream(bytes));
        }

        public static void Run(Action<string, Action> check)
        {
            var type = typeof(MainWindow).Assembly.GetType("Thornswood.NewsPictures");
            var view = type.GetMethod("Strip", BindingFlags.Static | BindingFlags.NonPublic);
            var read = type.GetMethod("Read", BindingFlags.Static | BindingFlags.NonPublic);
            var picture = new NewsPicture { Url = "https://thornswood.net/news-panel.png", Alt = "The new character panel" };
            Func<HttpResponseMessage, byte[]> readAnswer = response =>
            {
                using (var client = new HttpClient(new Answer { Response = response }))
                    return ((Task<byte[]>)read.Invoke(null, new object[] { picture, client, CancellationToken.None })).GetAwaiter().GetResult();
            };
            check("News screenshot reads a successful response", () =>
            {
                var bytes = readAnswer(new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(new byte[] { 1, 2, 3 }) });
                if (bytes == null || bytes.Length != 3) throw new Exception("the picture bytes were lost");
            });
            check("News screenshot refuses an oversized declared response", () =>
            {
                var content = new ByteArrayContent(new byte[] { 1 }); content.Headers.ContentLength = 4 * 1024 * 1024 + 1;
                if (readAnswer(new HttpResponseMessage(HttpStatusCode.OK) { Content = content }) != null) throw new Exception("size limit was ignored");
            });
            check("News screenshot refuses an oversized response without a length", () =>
            {
                var content = new Uncounted();
                if (readAnswer(new HttpResponseMessage(HttpStatusCode.OK) { Content = content }) != null) throw new Exception("stream limit was ignored");
            });
            check("News screenshot refuses a missing image", () =>
            {
                if (readAnswer(new HttpResponseMessage(HttpStatusCode.NotFound)) != null) throw new Exception("a failed response became a picture");
            });
            check("News screenshot cancels a delayed network response", () =>
            {
                using (var stop = new CancellationTokenSource(30))
                using (var client = new HttpClient(new Answer()))
                {
                    bool cancelled = false;
                    try { ((Task<byte[]>)read.Invoke(null, new object[] { picture, client, stop.Token })).GetAwaiter().GetResult(); }
                    catch (OperationCanceledException) { cancelled = true; }
                    if (!cancelled) throw new Exception("the delayed request ignored cancellation");
                }
            });
            var decode = type.GetMethod("Fetch", BindingFlags.Static | BindingFlags.NonPublic);
            foreach (string encoded in new[] {
                "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8DwHwQBEPgD/U6VwW8AAAAASUVORK5CYII=",
                "iVBORw0KGgoAAAANSUhEUgAAIAEAAAABCAYAAACZiUteAAAADklEQVR4nGP4z8DwHwQBEPgD/U6VwW8AAAAASUVORK5CYII=", "AAAA" })
            {
                bool valid = encoded.StartsWith("iVBORw0KGgoAAAANSUhEUgAAAAIA");
                check("News production decoder validates dimensions and encoded bytes, valid=" + valid, () =>
                {
                    using (var client = new HttpClient(new Answer { Response = new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(Convert.FromBase64String(encoded)) } }))
                    using (Bitmap decoded = Task.Run(() => (Task<Bitmap>)decode.Invoke(null, new object[] { picture, client, CancellationToken.None })).GetAwaiter().GetResult())
                    {
                        if (valid ? decoded == null || decoded.PixelSize.Width != 2 || decoded.PixelSize.Height != 1 : decoded != null)
                            throw new Exception("the production decoder accepted a bad image or lost a good one");
                    }
                });
            }
            check("News lays several screenshots side by side, and one that fails leaves no gap", () =>
            {
                var strips = type.GetMethod("Strips", BindingFlags.Static | BindingFlags.NonPublic);
                var four = new[] { "one", "two", "bad", "four" }.Select(n => new NewsPicture { Url = "https://thornswood.net/news-" + n + ".png", Alt = n }).ToArray();
                Func<NewsPicture, CancellationToken, Task<Bitmap>> fetch = (p, token) =>
                    Task.FromResult<Bitmap>(p.Alt == "bad" ? null : new WriteableBitmap(new PixelSize(1200, 750), new Vector(96, 96), PixelFormat.Bgra8888, AlphaFormat.Premul));
                var shellWin = typeof(MainWindow).Assembly.GetType("Thornswood.Shell").GetField("win", BindingFlags.Static | BindingFlags.NonPublic);
                object before = shellWin.GetValue(null);
                foreach (var pictures in new[] { new[] { four[0], four[1], four[2] }, four })
                {
                    shellWin.SetValue(null, new MainWindow());
                    var row = (Panel)strips.Invoke(null, new object[] { pictures, (Action<string>)(s => { }), fetch });
                    var win = new Window { Content = new StackPanel { Children = { row } }, Width = 900, Height = 700 }; win.Show();
                    try
                    {
                        int want = pictures.Length - 1;
                        var until = DateTime.UtcNow.AddSeconds(5);
                        while (DateTime.UtcNow < until && row.Children.Count(c => c.IsVisible) < want) { Thread.Sleep(10); Dispatcher.UIThread.RunJobs(); }
                        win.UpdateLayout(); Dispatcher.UIThread.RunJobs();
                        var shown = row.Children.Where(c => c.IsVisible).ToArray();
                        if (shown.Length != want) throw new Exception(shown.Length + " of " + want + " pictures show");
                        double width = win.ClientSize.Width / 2;
                        if (shown.Any(c => Math.Abs(c.Bounds.Width - width) > 1 || Math.Abs(c.Bounds.Height - 150) > 1)) throw new Exception("not two to a row: " + string.Join("; ", shown.Select(c => c.Bounds)));
                        if (Math.Abs(row.Bounds.Height - 150 * ((want + 1) / 2)) > 1) throw new Exception("the pictures leave a gap: " + row.Bounds);
                    }
                    finally { win.Close(); shellWin.SetValue(null, before); }
                }
            });
            foreach (bool available in new[] { false, true })
            {
                check("News screenshot lays out at desktop and narrow widths, available=" + available, () =>
                {
                    string opened = null;
                    int loads = 0;
                    int uiThread = Environment.CurrentManagedThreadId;
                    Func<NewsPicture, CancellationToken, Task<Bitmap>> fetch = (p, token) =>
                    {
                        if (Environment.CurrentManagedThreadId == uiThread) throw new Exception("image work ran on the window thread");
                        Interlocked.Increment(ref loads);
                        return Task.FromResult<Bitmap>(available ? new WriteableBitmap(new PixelSize(1200, 750), new Vector(96, 96), PixelFormat.Bgra8888, AlphaFormat.Premul) : null);
                    };
                    // The strip takes its look from the launcher's window.
                    var shellWin = typeof(MainWindow).Assembly.GetType("Thornswood.Shell").GetField("win", BindingFlags.Static | BindingFlags.NonPublic);
                    object before = shellWin.GetValue(null);
                    shellWin.SetValue(null, new MainWindow());
                    var strip = (Button)view.Invoke(null, new object[] { picture, (Action<string>)(s => opened = s), fetch });
                    var image = (Image)strip.Content;
                    var win = new Window { Content = strip, Width = 900, Height = 700 }; win.Show();
                    // A read that failed leaves the strip hidden, so its end is
                    // the queue going quiet after the read, not a word on it.
                    void Settle(int reads)
                    {
                        var until = DateTime.UtcNow.AddSeconds(available ? 5 : 1);
                        while (DateTime.UtcNow < until && (loads < reads || !strip.IsVisible)) { Thread.Sleep(10); Dispatcher.UIThread.RunJobs(); }
                    }
                    try
                    {
                        if (strip.IsVisible) throw new Exception("an empty strip shows before its picture is in");
                        Settle(1);
                        foreach (int width in new[] { 900, 360 })
                        {
                            win.Width = width; win.UpdateLayout(); Dispatcher.UIThread.RunJobs();
                            if (loads != 1 || strip.IsVisible != available || (image.Source != null) != available || image.Stretch != Stretch.UniformToFill || strip.Bounds.Height > 150 || strip.Bounds.Width > win.ClientSize.Width + 1)
                                throw new Exception("the strip did not fit, or a failed read left a gap");
                            if (available && Math.Abs(strip.Bounds.Width - win.ClientSize.Width) > 1) throw new Exception("the strip does not fill the post's width");
                        }
                        strip.RaiseEvent(new Avalonia.Interactivity.RoutedEventArgs(Button.ClickEvent));
                        if (opened != picture.Url || AutomationProperties.GetName(strip) != "Open the picture: " + picture.Alt || (string)ToolTip.GetTip(strip) != picture.Alt) throw new Exception("the full image link or its words were lost");
                        win.Content = null; Dispatcher.UIThread.RunJobs();
                        if (image.Source != null) throw new Exception("the detached image was retained");
                        win.Content = strip; win.UpdateLayout();
                        Settle(2);
                        if (loads != 2 || strip.IsVisible != available) throw new Exception("reattaching did not reload the picture");
                    }
                    finally { win.Close(); shellWin.SetValue(null, before); }
                });
            }
        }
    }
}
