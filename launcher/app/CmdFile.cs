namespace Thornswood
{
    /// <summary>
    /// How every .cmd file the launcher writes and hands to cmd begins, and
    /// how a path goes into one. The uninstall's handover (Uninstall.Script),
    /// the dev build's removal (DevBuild.RemoveSelf), the restart after the
    /// game folder moves (ShellOwnGame) and the move's removal of the old
    /// launcher (launcher\move) all delete or start what a path names, so a
    /// path has to reach rmdir, del and start exactly as it was checked,
    /// whatever cmd on that PC is set to do with the text around it.
    /// </summary>
    static class CmdFile
    {
        /// <summary>
        /// The first lines of every such file.
        ///
        /// setlocal DisableDelayedExpansion (#6324): cmd starts with delayed
        /// expansion as the PC has it, and
        /// HKCU or HKLM\Software\Microsoft\Command Processor\DelayedExpansion
        /// set to 1 turns it on for every cmd, ours too. Then cmd reads
        /// !...! in each line as a variable and drops a lone !, so an install
        /// path with ! in it reached rmdir and del changed: nothing removed,
        /// or the folder another name gave. A bare setlocal keeps whatever
        /// cmd started with, so the file says which it wants. It comes before
        /// any line that names a path.
        ///
        /// chcp 65001: cmd reads a .cmd file in the console's OEM code page,
        /// not the UTF-8 it is written in, so a path with any character
        /// outside ASCII reached rmdir, del and start as different bytes.
        /// </summary>
        public const string Head = "@echo off\r\nsetlocal DisableDelayedExpansion\r\nchcp 65001 >nul\r\n";

        /// <summary>
        /// A path as such a file must write it (#4683). cmd expands %...% in
        /// a .cmd file, inside quotes too, and setlocal does not stop it: a
        /// path with one % reached rmdir and del with the sign dropped, and
        /// one with two reached them with the part between read as a
        /// variable, another folder than the one that was checked. In a .cmd
        /// file %% is read as one %, so every path goes in with each %
        /// doubled and reaches the command exactly as it was checked.
        /// </summary>
        public static string Literal(string path)
        {
            return path.Replace("%", "%%");
        }
    }
}
