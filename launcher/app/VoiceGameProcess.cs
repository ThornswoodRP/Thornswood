using System;
using System.Diagnostics;

namespace Thornswood
{
    // Owns the process handle for one voice session. The exit notification
    // runs off the launcher's window thread, even if that window is busy.
    sealed class VoiceGameProcess : IDisposable
    {
        readonly Process process;
        readonly Action<VoiceGameProcess> ended;

        public VoiceGameProcess(Process process, Action<VoiceGameProcess> ended)
        {
            this.process = process;
            this.ended = ended;
        }

        public bool Watch(long pickedAt)
        {
            // The installed game can be restarted before the launcher sees
            // the old one close. Only a choice made by this lifetime can
            // let a new native voice session start.
            long startedAt = new DateTimeOffset(process.StartTime).ToUnixTimeMilliseconds();
            if (pickedAt < startedAt) return false;
            process.Exited += Exited;
            process.EnableRaisingEvents = true;
            return !process.HasExited;
        }

        void Exited(object sender, EventArgs e)
        {
            ended(this);
        }

        public void Dispose()
        {
            process.Exited -= Exited;
            process.Dispose();
        }
    }
}
