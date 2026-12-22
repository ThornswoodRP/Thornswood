using System;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace Thornswood
{
    /// <summary>
    /// How a process the launcher did not start ended (#8889).
    ///
    /// The launcher finds Skyrim by name, because skse64_loader starts it, so
    /// its Process object holds no handle of its own. HasExited opens one,
    /// asks and closes it, and once Skyrim is gone Windows has nothing left
    /// to read the exit code from: Process.ExitCode throws "Process was not
    /// started by this object" by design. Measured on 13 Dec 2026 in 37
    /// session logs and on One. So the launcher holds a handle from the
    /// moment it finds the game until it has read the code, which keeps the
    /// ended process's exit code readable.
    ///
    /// The handle asks for query rights only, never more than reading the
    /// code needs: PROCESS_QUERY_LIMITED_INFORMATION, which Windows grants
    /// for any process of the same user (Process.SafeHandle would ask for
    /// every right there is).
    /// </summary>
    static partial class ProcessExit
    {
        const uint QueryLimitedInformation = 0x1000;
        const uint StillActive = 259;

        [LibraryImport("kernel32.dll", SetLastError = true)]
        private static partial SafeProcessHandle OpenProcess(uint access, [MarshalAs(UnmanagedType.Bool)] bool inherit, uint processId);

        [LibraryImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static partial bool GetExitCodeProcess(SafeProcessHandle process, out uint exitCode);

        /// <summary>
        /// A handle to the running process, held until the caller disposes
        /// it, or null with why Windows refused it (a process that has
        /// already ended, for one).
        /// </summary>
        public static SafeProcessHandle Hold(int processId, out string why)
        {
            why = "";
            SafeProcessHandle handle = OpenProcess(QueryLimitedInformation, false, unchecked((uint)processId));
            if (!handle.IsInvalid) return handle;
            int error = Marshal.GetLastPInvokeError();
            handle.Dispose();
            why = "Windows refused a query handle to process " + processId + " (error " + error + ": " + Marshal.GetPInvokeErrorMessage(error) + ")";
            return null;
        }

        /// <summary>
        /// The process's exit code once it has ended. Null while it still
        /// runs (why is empty then) or when Windows will not say (why says).
        /// </summary>
        public static int? Code(SafeProcessHandle handle, out string why)
        {
            why = "";
            if (!GetExitCodeProcess(handle, out uint code))
            {
                int error = Marshal.GetLastPInvokeError();
                why = "Windows did not give the exit code (error " + error + ": " + Marshal.GetPInvokeErrorMessage(error) + ")";
                return null;
            }
            if (code == StillActive) return null;
            return unchecked((int)code);
        }
    }
}
