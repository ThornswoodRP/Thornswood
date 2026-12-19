namespace Thornswood
{
    /// <summary>
    /// Play waits for the terms recheck (#4921). With a record of the terms,
    /// the privacy policy and the rules already on disk, Shell.Run asks the
    /// site off the window thread whether any page changed since it was
    /// accepted (Acceptance.Recheck), up to three eight second fetches, and
    /// shows the window meanwhile. Nothing in the Play gate knew about it, so
    /// Play could start the game before the question that should stop it.
    /// termsChecking is set before the recheck starts and cleared with its
    /// answer; the button (DrawStatus), StartPlay and Play all read it. A
    /// decline closes the launcher and leaves it set. A recheck that throws
    /// gave no answer, so it leaves it set too (TermsFailed): nobody knows
    /// whether a page changed that the person has not accepted.
    /// </summary>
    static partial class Shell
    {
        /// <summary>True from the start of the terms recheck until it has answered.</summary>
        static bool termsChecking;

        /// <summary>True when the recheck threw: Play stays held, and the line says why.</summary>
        static bool termsCheckFailed;

        /// <summary>Said when Play is pressed before the recheck has answered, or after it failed.</summary>
        static string TermsHeldLine => termsCheckFailed
            ? "The launcher could not finish checking whether the terms, the privacy policy or the rules changed, so Play stays off. The log says what went wrong. Close the launcher and open it again to check again."
            : "Checking whether the terms, the privacy policy or the rules changed. Play comes back when that is done.";

        /// <summary>The recheck answered and nothing is left to accept: Play is drawn again.</summary>
        static void TermsChecked()
        {
            termsChecking = false;
            DrawStatus();
        }

        /// <summary>The recheck threw before it answered: Play stays held, and the log says why.</summary>
        static void TermsFailed()
        {
            termsCheckFailed = true;
            Log(TermsHeldLine);
            DrawStatus();
        }
    }
}
