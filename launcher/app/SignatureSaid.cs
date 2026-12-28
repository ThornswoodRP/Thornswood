using System;
using System.IO;

namespace Thornswood
{
    /// <summary>
    /// Signature.Refusal, said the launcher's way (#6168).
    ///
    /// When the file cannot even be opened to check it, Signature.Refusal
    /// hands the exception back and its sentence only says so. Signature.cs
    /// cannot say more itself: the publish scripts (Assert-PublishSigned.ps1,
    /// Sign-OnGitHub.ps1), Install-DeployAgent.ps1 and the box's deploy agent
    /// compile it without the rest of the launcher, so it has no Failure. Here
    /// Failure says why and what to do next, and the whole exception goes to
    /// launcher.log, the way every other catch in the launcher does (#4633).
    ///
    /// Every check the launcher makes asks through here: each program in an
    /// update package (VeloPackage.cs), Velopack's Update.exe (VeloUpdate.cs)
    /// and each release record's catalog (VeloRecord.cs).
    /// launcher/tests/test-6168-signature-unopened.ps1 holds it to that.
    /// </summary>
    static class SignatureSaid
    {
        /// <summary>
        /// Empty when the file is signed by Thornswood; otherwise the rest of
        /// a sentence that starts with the file's name. what names the file
        /// for the sentence: the program in a package, not the temp copy it
        /// was checked as.
        /// </summary>
        public static string Refusal(string path, string expectedSigner, string what, out string said)
        {
            Exception unopened;
            string why = Signature.Refusal(path, expectedSigner, out said, out unopened);
            if (unopened == null) return why;
            return "could not be opened to check its signature: " +
                   Failure.Why("Signature check of " + what, unopened, what) + ".";
        }
    }
}
