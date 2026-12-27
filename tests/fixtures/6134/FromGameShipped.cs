// tests\test-6134-mod-tools-pass.ps1 puts this beside the launcher's FromGame
// code in a scratch copy of the repository, with tests\fixtures\2827's
// FixtureMenu.cs and FixtureBoard.cs as its FromGameMenu.cs and
// FromGameBoard.cs, so the recipes Check-FromGame.ps1 builds by their
// shipped names are the made-up game's (#6134). A property, not a field: the
// order fields of a partial class start in across files is not fixed.
namespace Thornswood
{
    public sealed partial class MenuRecipe
    {
        public static MenuRecipe Shipped { get { return Fixture; } }
    }

    public sealed partial class BoardRecipe
    {
        public static BoardRecipe Shipped { get { return Fixture; } }
    }
}
