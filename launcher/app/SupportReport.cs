using System;
using System.IO;
using System.IO.Compression;
using System.Net.Http;
using System.Text;
using System.Text.Json;

namespace Thornswood
{
    internal static class SupportReport
    {
        const int Limit = 8000;
        public static string FromZip(string path, Config config)
        {
            // Only the explicitly listed report's summary and tail of its launcher log are sent.
            using var zip = ZipFile.OpenRead(path);
            var text = new StringBuilder();
            foreach (string name in new[] { "summary.txt", "launcher.log" })
            {
                var entry = zip.GetEntry(name);
                if (entry == null) continue;
                using var reader = new StreamReader(entry.Open());
                var tail = new StringBuilder();
                char[] buffer = new char[2048];
                for (int n; (n = reader.Read(buffer, 0, buffer.Length)) > 0; )
                {
                    tail.Append(buffer, 0, n);
                    if (tail.Length > 4000) tail.Remove(0, tail.Length - 4000);
                }
                text.AppendLine(name).AppendLine(Diag.LeftOut(tail.ToString(), config.ServerAddress));
            }
            return text.ToString();
        }

        public static string Submit(string ticket, string subject, string details, string note, out string error)
        {
            error = null;
            if (string.IsNullOrEmpty(ticket)) { error = "Sign in with Discord first."; return null; }
            try
            {
                string cleaned = Discord.Scrub((note ?? "") + "\n" + (details ?? ""));
                if (cleaned.Length > Limit) cleaned = cleaned.Substring(0, Limit);
                var body = "{\"consent\":true,\"subject\":\"" + Discord.Escape(Discord.Scrub(subject)) + "\",\"details\":\"" + Discord.Escape(cleaned) + "\"}";
                using var request = new HttpRequestMessage(HttpMethod.Post, Discord.Site + "/api/support/launcher");
                request.Headers.TryAddWithoutValidation("Authorization", "Ticket " + ticket);
                request.Content = new StringContent(body, Encoding.UTF8, "application/json");
                using var response = Http.Send(request, 15000);
                using var doc = JsonDocument.Parse(Http.Body(response, Http.DefaultReadMs));
                if (response.IsSuccessStatusCode && doc.RootElement.TryGetProperty("ok", out var ok) && ok.ValueKind == JsonValueKind.True &&
                    doc.RootElement.TryGetProperty("id", out var id) && id.ValueKind == JsonValueKind.String && !string.IsNullOrEmpty(id.GetString()))
                    return id.GetString();
                error = doc.RootElement.TryGetProperty("error", out var reason) && reason.ValueKind == JsonValueKind.String ? reason.GetString() : "The server did not save the report.";
            }
            catch (Exception ex) { Swallow.Note("Support report", ex); error = "The server could not confirm the report. Your copy is still on this PC."; }
            return null;
        }
    }
}
