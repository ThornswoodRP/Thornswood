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

        public bool Watch()
        {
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
