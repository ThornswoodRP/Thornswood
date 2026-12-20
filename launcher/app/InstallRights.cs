using System;
using System.IO;

namespace Thornswood
{
    /// <summary>
    /// The install folder is the installing account's own: only that account,
    /// the system and administrators may change anything in it (#4699).
    ///
    /// The cause: setup made the install folder, by default at the root of a
    /// drive, with the rights it inherits there, and a folder made at a drive
    /// root lets every signed-in account change the files in it. Another
    /// account on the same PC could swap a file the game or the launcher runs
    /// from Thornswood's folder. So the folder setup makes is made with its
    /// own rights and inherits none, and a folder that is already there is
    /// used only when this account, the system or administrators own it: one
    /// another account made first stays theirs to change.
    ///
    /// Only a folder made here gets those rights. A folder that is already
    /// there keeps the rights it has, because setting them reaches every file
    /// in it, and Game is hard links to the Steam copy's and Vortex's files,
    /// whose rights would change with them.
    ///
    /// InstallWindow.Work and InstallMove.Run make the folder with it.
    /// launcher\tests\test-4699-install-rights.ps1 holds it to this.
    /// </summary>
    static class InstallRights
    {
        /// <summary>
        /// Makes <paramref name="root"/> with only this account, the system and
        /// administrators allowed in it, when it is not there yet. False when
        /// it is there and another account owns it, so the install does not go
        /// into it.
        /// </summary>
        public static bool Make(string root)
        {
            if (!OperatingSystem.IsWindows())
            {
                Directory.CreateDirectory(root);
                return true;
            }
            var dir = new DirectoryInfo(root);
            if (!dir.Exists)
            {
                dir.Parent?.Create();
                // Nothing is done when another account made it a moment ago;
                // Ours below is what decides then.
                FileSystemAclExtensions.Create(dir, OnlyOurs());
            }
            return Ours(root);
        }

        /// <summary>Whether this account, the system or administrators own <paramref name="dir"/>.</summary>
        public static bool Ours(string dir)
        {
            if (!OperatingSystem.IsWindows()) return true;
            System.Security.Principal.SecurityIdentifier owner;
            try
            {
                owner = new DirectoryInfo(dir).GetAccessControl(System.Security.AccessControl.AccessControlSections.Owner)
                                              .GetOwner(typeof(System.Security.Principal.SecurityIdentifier)) as System.Security.Principal.SecurityIdentifier;
            }
            catch (UnauthorizedAccessException)
            {
                // A folder whose owner this account may not even read is
                // another account's: the answer is no, not a failure to say.
                return false;
            }
            return OwnedBy(owner, System.Security.Principal.WindowsIdentity.GetCurrent().User);
        }

        /// <summary>The owners an install folder may have: <paramref name="me"/>, the system or administrators.</summary>
        internal static bool OwnedBy(System.Security.Principal.SecurityIdentifier owner, System.Security.Principal.SecurityIdentifier me)
        {
            if (owner == null) return false;
            return owner.Equals(me) ||
                   owner.IsWellKnown(System.Security.Principal.WellKnownSidType.LocalSystemSid) ||
                   owner.IsWellKnown(System.Security.Principal.WellKnownSidType.BuiltinAdministratorsSid);
        }

        /// <summary>Full control for this account, the system and administrators, passed down to everything in the folder, and nothing taken from the folder above.</summary>
        internal static System.Security.AccessControl.DirectorySecurity OnlyOurs()
        {
            var rights = new System.Security.AccessControl.DirectorySecurity();
            rights.SetAccessRuleProtection(true, false);
            var allowed = new[]
            {
                System.Security.Principal.WindowsIdentity.GetCurrent().User,
                new System.Security.Principal.SecurityIdentifier(System.Security.Principal.WellKnownSidType.LocalSystemSid, null),
                new System.Security.Principal.SecurityIdentifier(System.Security.Principal.WellKnownSidType.BuiltinAdministratorsSid, null),
            };
            foreach (var who in allowed)
            {
                rights.AddAccessRule(new System.Security.AccessControl.FileSystemAccessRule(
                    who,
                    System.Security.AccessControl.FileSystemRights.FullControl,
                    System.Security.AccessControl.InheritanceFlags.ContainerInherit | System.Security.AccessControl.InheritanceFlags.ObjectInherit,
                    System.Security.AccessControl.PropagationFlags.None,
                    System.Security.AccessControl.AccessControlType.Allow));
            }
            return rights;
        }
    }
}
