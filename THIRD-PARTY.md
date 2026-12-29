# Third-party notices

This file lists what Thornswood hands to people that somebody else wrote, and
the files kept in this repository that somebody else wrote even though they
never ship ("Kept in the repository, not shipped"), the licence each part is
under, and where its source is. Every row was read off the
files on 24 September 2026. Licences come from each component's own licence
file or from a font's own name table. Where a file came from was checked by
comparing its sha256 with the copy it came from. Where something could not be
identified, this file says so instead of guessing.

This file does not license Thornswood's own work. Thornswood's own code is
under MIT, in `LICENSE` at the root (decided by Patrick on 26 Oct 2026,
#3688). `LICENSING.md` says what that licence does not cover, which includes
everything this file lists, and holds the terms every contributor agrees to
once (#1331).

`tests\test-third-party.js` checks this file against the build. It covers every
resource Thornswood.csproj embeds in the launcher, the header of every
file of the launcher's source, every package the project references and the
native libraries that go beside the exe, every font and minified script the site serves from
`site\public`, every fixture under `tests\fixtures` that is large or
carries somebody else's notice, the six client files and the commits in
`records\client-build.json` and `records\server-build.json`, the two
libraries the fork links that are not permissive, and the source paragraph on
the public credits page. Where Vortex's copy of the Thornswood
Client Runtime and the launcher's `Profile\OwnGame\files.txt` are on the
machine, it also holds the section on that mod to every file in it. When a
rebuild records a new commit, this file and
`site\data\site\credits.md` have to change in the same pull request,
or the build check goes red.

## Contents

- [How it reaches people](#how-it-reaches-people)
- [.NET, Avalonia, SkiaSharp and Velopack, inside the launcher](#net-avalonia-skiasharp-and-velopack-inside-the-launcher)
- [Concentus, SharpSRTP and BouncyCastle, inside the launcher](#concentus-sharpsrtp-and-bouncycastle-inside-the-launcher)
- [NLayer, inside the launcher](#nlayer-inside-the-launcher)
- [The voice's HRTF panner and its impulse responses, inside the launcher](#the-voices-hrtf-panner-and-its-impulse-responses-inside-the-launcher)
- [The voice as words engine, downloaded by the launcher](#the-voice-as-words-engine-downloaded-by-the-launcher)
- [zlib 1.3, translated into C# inside the launcher](#zlib-13-translated-into-c-inside-the-launcher)
- [The SkyMP client runtime, built from the fork](#the-skymp-client-runtime-built-from-the-fork)
- [From upstream SkyMP, not built here](#from-upstream-skymp-not-built-here)
- [SkyMP's interface, built from the fork](#skymps-interface-built-from-the-fork)
- [Thornswood's own sprite font](#thornswoods-own-sprite-font)
- [Thornswood Client Runtime, Thornswood's mod on Nexus Mods](#thornswood-client-runtime-thornswoods-mod-on-nexus-mods)
- [Thornswood Content, Thornswood's other mod on Nexus Mods](#thornswood-content-thornswoods-other-mod-on-nexus-mods)
- [Shipped today with no licence this file can name](#shipped-today-with-no-licence-this-file-can-name)
- [Built here from other people's work: behaviors and bodies](#built-here-from-other-peoples-work-behaviors-and-bodies)
- [Bethesda's own files, made on each machine](#bethesdas-own-files-made-on-each-machine)
- [The collection's menus, with no gold values](#the-collections-menus-with-no-gold-values)
- [TrueHUD, built here from Ersh's source](#truehud-built-here-from-ershs-source)
- [Made for Thornswood by somebody else](#made-for-thornswood-by-somebody-else)
- [On the site](#on-the-site)
- [Not shipped by Thornswood](#not-shipped-by-thornswood)
- [texconv, Microsoft's texture converter, used to build and not shipped](#texconv-microsofts-texture-converter-used-to-build-and-not-shipped)
- [Bethesda's master files, downloaded by the fork's build to test it and not shipped](#bethesdas-master-files-downloaded-by-the-forks-build-to-test-it-and-not-shipped)
- [Kept in the repository, not shipped](#kept-in-the-repository-not-shipped)
- [On our servers](#on-our-servers)
- [The Discord bot, on the VPS](#the-discord-bot-on-the-vps)
- [The gallery's picture makers, on the site](#the-gallerys-picture-makers-on-the-site)
- [Where the source is](#where-the-source-is)
- [What is still missing](#what-is-still-missing)
- Licence texts: [Concentus](#concentus-licence), [SharpSRTP](#sharpsrtp-licence), [SharpDTLS](#sharpdtls-licence), [BouncyCastle](#bouncycastle-licence), [NLayer](#nlayer-licence), [Chromium HRTF](#chromium-hrtf-licence), [IRCAM Listen HRTF](#ircam-listen-hrtf-terms), [.NET](#net-licence), [Avalonia](#avalonia-licence), [SkiaSharp and HarfBuzzSharp](#skiasharp-and-harfbuzzsharp-licence), [Skia](#skia-licence), [HarfBuzz](#harfbuzz-licence), [ANGLE](#angle-licence), [Velopack](#velopack-licence), [MicroCom](#microcom-licence), [libwebp](#libwebp-licence)

- [Pion native Windows relay, operator-only](#pion-native-windows-relay-operator-only)

## How it reaches people

- **The launcher**, `Thornswood.exe`, in the Velopack package that Setup.exe
  installs and every launcher update brings (#4825). Build-Launcher.ps1
  publishes it with Native AOT, so the .NET runtime and every library it uses
  are compiled into the one file, and three native libraries go beside it
  with Velopack's own `Update.exe`.
- **The client runtime**, the six files in `records\client-build.json`. They go
  out as `client-runtime-<commit>.zip` on the feed (Publish-Update.ps1), and
  in game packs and the installer. The zip carries a `README.txt` saying where
  their source is, with `GPL-3.0.txt` and `AGPL-3.0.txt` beside it, and so
  does every pack that carries a SkyMP file, as `SOURCE CODE.txt`
  (Source-Notice.ps1). Each also carries a `licences` folder with the licence
  text of every library inside the files it carries, which the note lists
  (#3099). The launcher takes only the game files out of either.
- **Game packs and the installer payload**: every file in the game folder that
  the collection did not provide and Ship-Rules.ps1 does not hold back.
- **Nexus Mods**, through the collection
  (https://www.nexusmods.com/games/skyrimspecialedition/collections/7essxf).
  Most of what Vortex installs from it is other people's mods, under their own
  terms. Two of them are Thornswood's own uploads, by EvilPatrick06, and
  Vortex installs both for everybody who installs the collection: Thornswood
  Content (mod 192001) and Thornswood Client Runtime (mod 192762). Each has
  its own section below. What the collection provides stays out of the
  installer and the packs (Get-ShipOwnGameCollection in Ship-Rules.ps1), so
  the collection is the only way these reach anybody, with one exception: since
  3 October every pack and the installer, on both channels, carry our own
  `Thornswood-Content.esp`, the repository's file at the commit the release is
  built from, over the collection's copy (`$ShipOursFiles` in Ship-Rules.ps1).
  The Thornswood Content section says which plugin each channel carries.
- **The game server** runs on the VPS. Nobody receives a copy, but the AGPL
  still asks for its source to be offered to everybody who connects.
- **The site**, thornswood.net, hands every visitor's browser the files in
  `site\public`, among them the fonts and the markdown renderer
  listed under "On the site".

The launcher's code is Thornswood's own but for one file: `FromGameDeflate.cs`
is zlib's compressor translated into C#, under zlib's licence ("zlib 1.3,
translated into C# inside the launcher", below, which also says why the other
launcher files that name outside work are not taken from it). The libraries
compiled in with it are other people's, each under its own section below. Of
the resources `launcher\app\Thornswood.csproj` embeds in the launcher,
everything is Thornswood's own: `logo.png`, `logo-192.png`, `logo-dev.png`,
`launcher-banner.jpg`, `launcher-banner.webp` (the full Play backdrop,
as a still and as an animated WebP), `app.ico`,
`app-dev.ico`, `Thornswood.ini`, `client-build.json`, `words-build.json`, the
record of the files the voice as words engine is downloaded as ("The voice as
words engine, downloaded by the launcher", below), `skyrim-files.json`, the list of
the pinned Skyrim build's own file names, sizes and SHA-1s read out of Steam's
depot manifests (no Bethesda file is in it), and `ui-gone.json`, the Daedric
menu set and unused fork assets a refresh must not copy back. `logo-dev.png` is the emblem the dev
build shows in place of `logo.png` (Art.cs) and `app-dev.ico` is the icon its
shortcuts carry in place of `app.ico` (Icons.cs); both are drawn for
Thornswood, the same as the two they stand in for. The install window
(`launcher\app\InstallWindow.cs`, #4824) is the launcher's own, with its
emblem. [@zahara_savanna](https://www.instagram.com/zahara_savanna/),
Thornswood's Lead Content Creator, drew the logo and the
three banners (`launcher\art`, #10483), and `scripts\dev\Build-Logo.py` makes
the emblems, the icons, the backdrops and the Discord pictures from them.
Djinn made the rest of Thornswood's art, under the contributor terms in `LICENSE` (Patrick,
15 Oct 2026, #2177). `records\asset-provenance.json` has each file.

## .NET, Avalonia, SkiaSharp and Velopack, inside the launcher

Since #4823 the launcher is an Avalonia program on .NET 10, published with
Native AOT and self-contained (`scripts\release\Build-Launcher.ps1`), and
since #4825 it is installed and updated by Velopack. So `Thornswood.exe`
carries code it did not carry as a .NET Framework program: the .NET runtime
and class libraries, which Windows used to provide, and every library below,
compiled into the exe with the launcher's own code. Native AOT keeps only the
code the launcher can reach, and which of these packages' code survives in
the exe was not measured, so every package the build takes code from is
credited here. Each comes from nuget.org; `launcher\app\Thornswood.csproj`
names the ones in the first table, and the others come with them.

| Package | Version | What the launcher uses it for | Licence | sha256 of the .nupkg |
|---|---|---|---|---|
| Microsoft.NETCore.App.Runtime.NativeAOT.win-x64 | 10.0.16 | The .NET class libraries, compiled into the exe | MIT, the package's `LICENSE.TXT` | `3c07afb2bfe5057887dae91609d26bb9896479b9ee124a3643b583da035e2ac6` |
| runtime.win-x64.Microsoft.DotNet.ILCompiler | 10.0.16 | The Native AOT compiler and the runtime it links into the exe (the garbage collector, threads, exceptions) | MIT | `cf244d7d2c70fde200a1e16168af1b562829284a0c20b0e62e249d31b97ae030` |
| System.Security.Cryptography.ProtectedData | 11.0.1 | DPAPI, for the keys the launcher keeps on the PC (Secrets.cs); part of the framework on .NET Framework | MIT | `0048f4590d6b83d5ba844bbfb70f0debb58816b9e9d1d674e68c0cd9e088059f` |
| Avalonia | 12.2.1 | The window, its controls and the compiled markup | MIT | `5eafe18d86b8577ee23d9e5b12cb91dc205c07d80cf0df2d07400270cae3847e` |
| Avalonia.Desktop | 12.2.1 | Picks the Windows platform at start | MIT | `c2a035d193b391188a8b3b3a1d941059826af2e00f9a1f22d561612db44f3f87` |
| Avalonia.Themes.Fluent | 12.2.1 | The controls' base look (App.axaml) | MIT | `36373679b4543bdec20a9059193755bd58d5986c514810e13077461d899e097a` |
| Avalonia.Controls.WebView | 12.1.2 | Gallery video playback on demand using the installed Windows WebView2 Runtime | [MIT](https://github.com/AvaloniaUI/Avalonia.Controls.WebView/blob/3df9183123403dfb0d079f876bed03f8c8c78353/LICENSE) | `4a6f722decc41a68174239e08f97583dbeaadd1413c517be74853ac3ddb86fce` |
| Velopack | 1.2.161 | The install's hand over at the first start, the update check, download and apply (Velo*.cs) | MIT | `d57275692b299751a12ee3e18283b5f7fe3e55339f96b1623345da095dc484ed` |

Brought in by those:

| Package | Version | What it is | Licence | sha256 of the .nupkg |
|---|---|---|---|---|
| Avalonia.Win32 | 12.2.1 | Avalonia on Windows | MIT | `ac62b49751fec9808491bf7a56aaed8b767911bea2d77301e7f2bfed99ce6699` |
| Avalonia.Skia | 12.2.1 | Avalonia's drawing, on Skia | MIT | `f2d073253c67f76ebbc4cee7490e2b0644ac76d8a4808e92b17ec5bc027baf30` |
| Avalonia.HarfBuzz | 12.2.1 | Avalonia's text shaping, on HarfBuzz | MIT | `3aa6fef22b6c77b1b0b1aa7e97db1864615d6259bee55acb44943cfbf6af0a26` |
| Avalonia.Remote.Protocol | 12.2.1 | Avalonia's designer protocol, which Avalonia names; the launcher never opens it | MIT | `af26e8857d6bb130f81c9d84f9a8f1ccb46aaeea736c68694334535171384281` |
| Avalonia.FreeDesktop | 12.2.1 | Avalonia on Linux desktops, which Avalonia.Desktop names; the launcher runs on Windows only | MIT | `184e8c111431d05d19a4c3e95f009d3ee9ae1cbc901eff47e486598e4cbaddb4` |
| Avalonia.FreeDesktop.AtSpi | 12.2.1 | Accessibility on Linux, the same | MIT | `5dfbedf28b576ff0fbc76eea375639d4f539eca9d22cbf39e480eb39f82cc25c` |
| Avalonia.X11 | 12.2.1 | Avalonia on X11, the same | MIT | `310560ab67a9adfd79753c1e2732a5e12925e61db8a0d25e0463c10977cd5c31` |
| Avalonia.Native | 12.2.1 | Avalonia on macOS, the same | MIT | `b2e80fdfa1e56b51b0871a9e0d6b530007814a644e79a697d13905d25c83346a` |
| Avalonia.Angle.Windows.Natives | 2.1.27548.20260419 | ANGLE, OpenGL ES on Direct3D, which Avalonia draws through on Windows (`av_libglesv2.dll`) | ANGLE's three-clause BSD licence, the package's `LICENSE` file | `76d67901097e9173d155efc4c2b7d2c8e3122f2c2e0415028eb0c88478a386f9` |
| SkiaSharp | 3.119.4 | Skia for .NET: Avalonia's drawing, the header strip's WebP frames (Art.cs) and the gallery's smaller copies (Gallery.cs) | MIT | `e32a449d31945c0b9d169eb5bc676e1e3f589aab69888e49d703fdc1c384c176` |
| SkiaSharp.NativeAssets.Win32 | 3.119.4 | Skia itself, built for Windows (`libSkiaSharp.dll`) | MIT, with Skia's three-clause BSD licence and the others in its `THIRD-PARTY-NOTICES.txt` | `5a5698b1b4e1fdc9ffe9868df6874db5fa69f21a4de76ba71a01a542e9b43391` |
| HarfBuzzSharp | 8.3.1.3 | HarfBuzz for .NET | MIT | `ffe644863a4eb3c078b4c3f0def0f2b90a861991c9116bf2dd668a31a0f09ab5` |
| HarfBuzzSharp.NativeAssets.Win32 | 8.3.1.3 | HarfBuzz itself, built for Windows (`libHarfBuzzSharp.dll`) | MIT, with HarfBuzz's "Old MIT" licence in its `THIRD-PARTY-NOTICES.txt` | `58d51098b595152c01293f71ed47614b3f53d8503bc226efc23b8f7b0ff7c943` |
| MicroCom.Runtime | 0.11.7 | The COM calls Avalonia makes on Windows | MIT | `5b9c78efe19f4670c324e9df1201b6ef8dce34f30786f7d776578565b6b46ae4` |
| Tmds.DBus.Protocol | 0.94.1 | D-Bus, for Avalonia on Linux; the launcher never calls it | MIT, its repository's `COPYING` | `4f71d06ac40e725ffbcf1b79853dd93218695a84f23d36fafc85f477a4c9580f` |

Launchers built with .NET 10.0.15 carry these two instead,
from https://github.com/dotnet/dotnet at commit
`8e0f8ed2312954727f8919d7d1c2f78b483b4ee7`.

| Package | Version | sha256 of the .nupkg |
| --- | --- | --- |
| Microsoft.NETCore.App.Runtime.NativeAOT.win-x64 | 10.0.15 | `5766f5e49e1061c8eec9222ad09cd68be2794fd562a4b79663db6ae8751660a7` |
| runtime.win-x64.Microsoft.DotNet.ILCompiler | 10.0.15 | `bd00ed65980895f3503c7f21cd9aaa9d8412e195860a34800001fec2a7d25b04` |

Avalonia.BuildServices 12.0.0 and Microsoft.NET.ILLink.Tasks 10.0.16
(previously 10.0.15) run only during the build.

Three of the launcher packages provide native libraries that go beside `Thornswood.exe` as files
of their own, in the folder Build-Launcher.ps1 publishes and in every
Velopack package of it, each signed for Thornswood by the build before it is
packed (VeloPackage.cs refuses an update with a program in it that
Thornswood did not sign):

| File | Where it sits in the package | sha256 |
|---|---|---|
| `av_libglesv2.dll` | Avalonia.Angle.Windows.Natives, `runtimes\win-x64\native` | `53191a77fe783cd757ca7767077c2a64a662e7043777a5b4ab74980d4a0b73e3` |
| `libSkiaSharp.dll` | SkiaSharp.NativeAssets.Win32, `runtimes\win-x64\native` | `7dec3ba900ab353491e6446f0083739924c6f8dd668832e2f09d38ebffdbbe1c` |
| `libHarfBuzzSharp.dll` | HarfBuzzSharp.NativeAssets.Win32, `runtimes\win-x64\native` | `145ade963eba427027d5e1381db5d51a0ef9e98e9fef9efbfa6074ca20da246f` |

Those are the bytes as nuget.org serves them; the signature the build adds
changes the files Thornswood hands out, not their code.

Velopack also puts programs of its own in the install, which the launcher's
build does not compile: `Update.exe` and the small `Thornswood.exe` that
starts the launcher from `current\`, which `vpk` 1.2.161 packs
(`.github\actions\build-release\action.yml`, `VPK_VERSION`), and `Setup.exe`, the
download that installs it. They are Velopack's own, written in Rust, under
the same MIT licence as the package, and built with Rust crates of others
(221, counting the ones used only while building). Velopack's repository carries no notices file for those, so
`installer\licences\Velopack-Rust-crates.txt` was made from its `Cargo.lock`
at the commit below (cargo tree for `velopack_bins` with its windows feature,
target `x86_64-pc-windows-msvc`): each crate, its version and licence, and
every licence text, which goes with the install. The licences are MIT,
Apache-2.0, BSD, ISC, Zlib, Unicode-3.0, CDLA-Permissive-2.0 and the
Unlicense, each alone or as a choice; `self_cell` offers Apache-2.0 or
GPL-2.0 and is used under Apache-2.0. `fs_at` 0.2.1 and `intl_pluralrules`
7.0.2 publish no licence file anywhere; their Cargo.toml says Apache-2.0,
whose text the file carries.

The sources from the packages’ nuspec files:

- .NET (the runtime packages), by Microsoft and the .NET Foundation:
  https://github.com/dotnet/dotnet at commit `70751fcf` (in full,
  `70751fcf866e05a69b085a8d9e233b5da81aef80`). ProtectedData 11.0.1 is from
  the same repository at commit `d203efbc` (in full,
  `d203efbcc95e6e682202de9bfe890a1bfd20a3f9`).
- Avalonia (every Avalonia package at 12.2.1), by the AvaloniaUI project:
  https://github.com/AvaloniaUI/Avalonia at commit `f82550b9` (in full,
  `f82550b9cd828c89a362de308cf57e433b6f147f`). Its ANGLE build:
  https://github.com/AvaloniaUI/angle at commit `1c898059` (in full,
  `1c89805903c1482166356d3b950d474973180e61`).
- SkiaSharp 3.119.4, by Microsoft: https://github.com/mono/SkiaSharp at
  commit `f568ac94` (in full, `f568ac94dd768ef9a2f593537cfde2dd0d348ef5`).
  HarfBuzzSharp 8.3.1.3 is from the same repository at commit `2888c737` (in
  full, `2888c737ad016d584c74525e2d35db5097ea8576`). Skia itself is Google's
  (https://github.com/google/skia) and HarfBuzz is
  https://github.com/harfbuzz/harfbuzz.
- Velopack, by Velopack Ltd, Caelan Sayler and Kevin Bost:
  https://github.com/velopack/velopack at commit `92d6a1c9` (in full,
  `92d6a1c91716729d449034df5c50307dcce39493`).
- MicroCom.Runtime, by Nikita Tsukanov: https://github.com/kekekeks/MicroCom
  at commit `cd2fa3c8` (in full, `cd2fa3c89525fbe7b46bd13f9ec8c77bd829e815`).
- Tmds.DBus.Protocol, by Tom Deseyn: https://github.com/tmds/Tmds.DBus at
  commit `b4a7fed0` (in full, `b4a7fed0b878f74cb54f7cca84d2889af4e596ba`).
  Avalonia.FreeDesktop brings it in, and the win-x64 restore lists its
  `lib\net9.0` file. Whether the native build keeps any of it in
  `Thornswood.exe` was not measured (the build runs on Windows only), so its
  text goes with the install either way.

Licences: MIT asks for its notice in all copies, and the BSD licences of
Skia and ANGLE ask for theirs with every binary copy, so the licences of
.NET, Avalonia, SkiaSharp and HarfBuzzSharp, Skia, HarfBuzz, ANGLE, Velopack
and MicroCom are reproduced in full at the end of this file and on the
public credits page. Avalonia's package carries no licence file; its text is
`licence.md` at the commit above. Velopack's and MicroCom's are `LICENSE` at
theirs. The .NET runtime, SkiaSharp and HarfBuzzSharp also carry
third-party notices. The 10.0.16 runtime adds ICU to the .NET notices.

| File in installer\licences | Source package | Version | Lines | sha256 of the file |
| --- | --- | --- | --- | --- |
| dotnet-THIRD-PARTY-NOTICES.txt | Microsoft.NETCore.App.Runtime.NativeAOT.win-x64 | 10.0.16 | 1524 | `30223b42688d7bd349b4dcf0008ee14b4f2364a6a7fc504ee2e4276f873c7e20` |
| SkiaSharp-THIRD-PARTY-NOTICES.txt | SkiaSharp.NativeAssets.Win32 and HarfBuzzSharp.NativeAssets.Win32 | See above | 2716 | `21504c46c4c58aa64c1055bd2dcbc5f9a136b4b8c412ed3cc6740e22c5b127f5` |

Tmds.DBus.Protocol's package carries no licence file; its text is `COPYING`
at its commit (MIT).

Every one of these texts, the two `THIRD-PARTY-NOTICES` files and the Rust
crates' notices also goes with the install as a file of its own beside
`SOURCE CODE.txt`: they are in `installer\licences`, whose `README.txt` says
where each is from, the Velopack package carries them (Build-SetupFiles.ps1),
the install copies them (`InstallSteps.LicenceFiles`) and Uninstall removes
them.

## Concentus, SharpSRTP and BouncyCastle, inside the launcher

Proximity voice runs in the launcher's own code since #4823 (`Voice*.cs`),
with four libraries from nuget.org. The launcher names Concentus, SharpSRTP
and BouncyCastle directly. SharpSRTP depends on SharpDTLS. Native AOT
compiles their code into
`Thornswood.exe`, so none of them is a file of its own in the install folder.
Before #4823 voice ran in a hidden WebView2 page and the launcher carried
three files of Microsoft's WebView2 SDK; it carries none of them now, and
needs no WebView2 Runtime on the machine.

| Package | Version | What voice uses it for | Licence | sha256 of the .nupkg |
|---|---|---|---|---|
| Concentus | 2.2.3 | Opus, the voice codec, written in C# | Opus's three-clause BSD licence, the package's `LICENSE` file | `48a1a1201fac2d277c3bb7f2c1be360b4183b8cc02b9d0c99bda6a93b6492907` |
| SharpSRTP | 0.7.0 | DTLS-SRTP: the handshake that keys each call, and the SRTP that encrypts each packet | MIT | `88c16e007d5c05245db14b5b9f9ff3a3ecb1d531e09cce5181da807ce46d15cb` |
| SharpDTLS | 0.1.0 | A DTLS dependency of SharpSRTP | MIT | `4e4e3a5b77d2216ca7867547dc3b2445e54a69f49ed3e330855284ad4b6cd23a` |
| BouncyCastle.Cryptography | 2.7.0 | The DTLS and cipher code SharpSRTP is built on | MIT | `f091ffccab4d03993e660bace277659a79dee0972f54d7f1f4bd46d680966241` |

The build takes these assemblies out of them:

| File | Where it sits in the package | sha256 |
|---|---|---|
| `Concentus.dll` | `lib\net8.0` | `67e934432758c6418de02463cd2a582f788efd460f2aaa60d5ee08c706fd7915` |
| `SharpSRTP.dll` | `lib\net10.0` | `8d1b178c974fa8d87cc8279959df2fc25597990e21849100a2061cae58d91035` |
| `SharpDTLS.dll` | `lib\net10.0` | `728aefb370d7e4d688d7680f6ba6a1dd3582df277a8b1bb0e42d44a9f422b35c` |
| `BouncyCastle.Cryptography.dll` | `lib\net6.0` | `ef92fc661e8d7ba8ec4d39a7cdfcdba41f14cb327f0d24fe79d0b5bb428899b5` |

The sources from the packages’ nuspec files:

- Concentus, by Logan Stromberg, a C# translation of the Opus reference
  library by Xiph.Org and the Opus contributors:
  https://github.com/lostromb/concentus at commit `9edc8dcd` (in full,
  `9edc8dcd3ae9f3fa4793c03ff3caeaec1add42c5`). The package carries only the
  C# code; the native Opus builds its repository mentions are not in it, and
  `VoicePeer.cs` and `VoiceSession.cs` turn off Concentus's search for a
  native Opus on the machine, so the launcher runs no Opus but this one.
- SharpSRTP, by Lukas Volf: https://github.com/jimm98y/SharpSRTP at commit
  `342c74c9` (in full, `342c74c95b6d1b6e4d087057adde783a4f7c9e7d`).
- SharpDTLS, by Lukas Volf: https://github.com/jimm98y/SharpDTLS at commit
  `d99c5bf7` (in full, `d99c5bf78abe47057dc639df72e1c980ec142a9a`).
- BouncyCastle.Cryptography, by the Legion of the Bouncy Castle:
  https://github.com/bcgit/bc-csharp at commit `4007498b` (in full,
  `4007498b13582d90ee1eda5d9920c324428b98b3`). SharpSRTP and SharpDTLS require
  2.7.0, which the launcher also references directly.

Licences: Concentus's `LICENSE` is the Opus licence, three-clause BSD, and
its second clause asks for the notice to go with every binary copy.
SharpSRTP, SharpDTLS and BouncyCastle are MIT. Their notices and the
Concentus licence are reproduced in full at the end of this file and on the public
credits page, and the installer puts each beside `SOURCE CODE.txt`.

## NLayer, inside the launcher

NLayer, the MP3 decoder the launcher plays its menu theme with (MenuMusic.cs,
since #3207, so the theme plays from the launcher's own process and the
Windows Volume Mixer lists it as the launcher). Since the launcher moved to
.NET 10 (#4823) it is the NuGet package `NLayer` 3.0.1, which
`launcher\app\Thornswood.csproj` references and the native build compiles
into `Thornswood.exe` with the launcher's own code. No copy of it is kept in
the repository and no file of it goes beside the exe.

| File | Where it sits in the package | sha256 |
|---|---|---|
| `NLayer.dll` | `lib\net8.0` | `44a481f08d0437b135c78e102fdaac25abe122203af87ac63528fca859f7a498` |

Version 3.0.1 (file version 3.0.1.0), as nuget.org serves it (the .nupkg's
sha256 is
`72086b1a15203d291b895fcef80ed40b669cdd34f978d5082874b466be074545`). From
26 October 2026 the launcher embedded the `netstandard2.0` file of 3.0.0, the
version before it. Its source is
https://github.com/naudio/NLayer at commit `cdd16ea2` (in full,
`cdd16ea2a389b30f99d5797ad7b09224ab29e01a`), the commit the package's nuspec
and the file's own product version name. By Mark Heath, Andrew Ward and
contributors.

Licence: MIT, which the package's nuspec names
(`<license type="expression">MIT</license>`). The MIT licence asks for its
notice to go with every copy, so the repository's `LICENSE` at that commit is
reproduced in full at the end of this file and on the public credits page,
and goes with the install as `NLayer-LICENSE.txt`.

## The voice's HRTF panner and its impulse responses, inside the launcher

Every voice the launcher plays is placed around the head the way the voice
page placed it in a browser: Web Audio's PannerNode with `panningModel`
`'HRTF'`, which Patrick settled for every voice panner on 28 September (#963
point 4). Since voice moved out of the web view (#4823) the launcher does it
itself, in `launcher\app\VoiceHrtf.cs`, compiled into `Thornswood.exe`.

The code is a C# port of Chromium's, at Chromium commit `dd2ed7a2` (in full,
`dd2ed7a22c23f9c9a85e9514c8c3308bf6ae4fbe`,
https://chromium.googlesource.com/chromium/src): Blink's `hrtf_panner.cc`,
`hrtf_database.cc`, `hrtf_elevation.cc`, `hrtf_kernel.cc`, `fft_frame.cc`,
`fft_convolver.cc` and `delay.cc` in `third_party/blink/renderer/platform/audio`,
the FFT's packing and scaling from `rustfft_ffi.rs` beside them, the azimuth
and elevation from `third_party/blink/renderer/modules/webaudio/panner_handler.cc`,
and `media/base/sinc_resampler.cc`, which brings the responses to 48 kHz.
`tests\test-voice-hrtf.js` renders one signal through it and through Chrome's
own PannerNode and compares them sample by sample.

| File | Where it is from | sha256 |
|---|---|---|
| `launcher\hrtf-composite.wav` | Chromium's `third_party/blink/renderer/platform/audio/resources/Composite.flac` at `dd2ed7a2`, decoded to 16-bit PCM unchanged | `a25fc99a6e875f659aaa9d107c791aeff250030e0d7f16458baf3a00943394e3` |
| `Composite.flac`, as Chromium has it | | `40bda2ad9170fa2bcdc2d5f20cdd98c70609ad33a94df49fe7d6007cacab2ada` |

The impulse responses are 240 stereo responses of 256 frames at 44.1 kHz,
the concatenation of Chromium's `IRC_Composite_C_R0195_T*_P*.wav`. The
launcher embeds the file and builds its filters from it on first use, off the
audio thread. Firefox ships the same samples, and says of them that they
were derived for WebKit by Chris Rogers by averaging impulse responses from
the IRCAM Listen HRTF Database, and were granted to the public domain.

Licences: the Blink files carry BSD notices from Google (two wordings, one
with Apple's no-endorsement clause), and the rest Chromium's BSD `LICENSE`;
each asks for its notice to go with the binary. The impulse responses have
no licence file in Chromium. Firefox records them as public domain, and the
IRCAM Listen HRTF Database, whose work they come from, says it "is public and
available for any use" and asks for an acknowledgment, which this section,
the credits page and the installed text give. IRCAM's own page
(http://recherche.ircam.fr/equipes/salles/listen/) could not be reached on
1 November 2026, so its words are as the Ambisonic Toolkit's licensing notes
quote them. Every text is reproduced in full at the end of this file and on
the public credits page, and goes with the install as
`Chromium-HRTF-LICENSE.txt` and `IRCAM-Listen-HRTF.txt`.

## The voice as words engine, downloaded by the launcher

The words over somebody's head when they talk are made on their own PC by
whisper.cpp (#7844). None of it is in the installer or in `Thornswood.exe`.
The first time somebody holds the talk key with their voice as words on, the
launcher downloads the files `records\words-build.json` lists from this
repository's Release `words-122a737cc0e3`, holds each to its size and sha256,
and keeps them in `Profile\Words` (`launcher\app\VoiceWordsEngine.cs`).
`.github\workflows\words.yml` builds that Release from what
`launcher\words\upstream.json` pins.

| What | Version | Licence | Which files | Its notice in the download |
|---|---|---|---|---|
| whisper.cpp and ggml, by Georgi Gerganov and the ggml authors, https://github.com/ggml-org/whisper.cpp | 1.9.6, commit `96ec4d9823e9d0211944172da35f9f29134af990` | MIT | every DLL in `thornswood-words.zip`; `thornswood-words.dll` is Thornswood's own way into them (`launcher\words\thornswood-words.c`) | `whisper.cpp-MIT.txt` |
| FUTO's English base model for short audio (ACFT), https://huggingface.co/futo-org/acft-whisper-base.en | commit `cf5dc919c1511a194dbdd3577e770dbaaf07e470` | Apache-2.0 | `ggml-base.en-acft-q8_0.bin`, as FUTO publishes it, sha256 `e9b4b7b81b8a28769e8aa9962aa39bb9f21b622cf6a63982e93f065ed5caf1c8` | `whisper-model-FUTO-Apache-2.0.txt` and `whisper-model-card.md` |
| OpenAI's Whisper, the model FUTO's is fine-tuned from, https://github.com/openai/whisper | the base English model | MIT | the same file | `whisper-model-OpenAI-MIT.txt` |

Each licence asks for its text to go with every copy. The texts are
`words-licences.zip` on the same Release. The launcher downloads it with the
engine, unpacks it into the `licences` folder beside the engine, and uses no
engine that has no such folder.

## zlib 1.3, translated into C# inside the launcher

`launcher\app\FromGameDeflate.cs` is `deflate.c` and `trees.c` of zlib 1.3
(https://github.com/madler/zlib at the `v1.3` tag), translated into C# and cut
down to level 6 with the default window, memory and strategy, so that the main
menu FromGame makes compresses to the same bytes on every machine (#2827).
Build-Launcher.ps1 compiles it into `Thornswood.exe` with the rest of the
launcher's code. A translation of a program is a work derived from it, so the
file is zlib's code under zlib's terms, not Thornswood's own work (#3668,
27 Oct 2026: the licence asks nothing that costs anything, and treating the
file as ours would claim zlib's work as Thornswood's).

| Library | Version | Licence | Where its code is | Notice |
|---|---|---|---|---|
| zlib | 1.3 | Zlib | `launcher\app\FromGameDeflate.cs`, compiled into `Thornswood.exe` | at the top of the file, and `records\client-licences\zlib.txt` |

What the licence asks, and where it is done:

- The origin must not be misrepresented: the file's first line says it is
  altered from zlib 1.3, and this section and the public credits page name
  zlib as the launcher's.
- Altered source must be plainly marked: the same first lines say it was
  translated into C# by Thornswood, cut to one setting, and is not the
  original software.
- The notice may not be removed from a source copy: zlib.h's notice for 1.3
  is at the top of the file word for word, with the copyright lines of
  `deflate.c` and `trees.c`. The licence text is the one in
  `records\client-licences\zlib.txt`, which the client's zlib 1.3.1 carries;
  only the years on its copyright line differ.

### Launcher source that names outside work

Every launcher source file whose header names a project somebody else wrote,
and whether its code is taken from that project. `tests\test-third-party.js`
reads the header of every `.cs` file under `launcher\app` (its comments
down to the first type it declares) and fails
when one names an outside project and has no row here, or when a row says a
file carries outside code and the file does not carry that project's notice.

| File | Names | Carries its code | Why |
|---|---|---|---|
| `FromGameDeflate.cs` | zlib 1.3, `deflate.c` and `trees.c` | yes: zlib | A translation of zlib's code, above. |
| `FromGameMath.cs` | numpy, OpenBLAS, LAPACK's `dgesv` | no | It does the arithmetic Build-NoticeBoard.py does with numpy in the same order and rounding, so the meshes come out the same bytes, and says what that order is. The order was measured from the results (19 Oct), not copied from their code: the inverse is a 3 by 3 LU solve written out by hand, and nothing in it is OpenBLAS's or LAPACK's source. |
| `FromGameArchive.cs` | LZ4 | no | It decodes the LZ4 frame and block format the game's archives use, written from that published format and the BSA layout. Build-NoticeBoard.py calls the lz4 package for this; the launcher has its own short decoder instead, and no code of the lz4 library is in it. |
| `ModlistFetch.cs` | 7-Zip | no | It downloads 7-Zip 25.01's own `7zr.exe` and installer from 7-Zip's GitHub release, each held to a sha256 it pins, takes `7z.exe` and `7z.dll` out of the installer with `7zr.exe`, and runs `7z.exe` to unpack the modlist's archives (#6244). It runs 7-Zip as a program; no code of 7-Zip is in it. |
| `ModlistSetup.cs` | 7-Zip | no | It runs the modlist install in order: 7-Zip and Mod Organizer 2 through `ModlistFetch.cs`, the Nexus files, then the install itself (#6244). It names 7-Zip as one of those steps; no code of 7-Zip is in it. |

## The SkyMP client runtime, built from the fork

<!-- engine-pin:fork -->
The six files recorded in `records\client-build.json` correspond to
https://github.com/ThornswoodRP/skymp, branch `thornswood/engine-changes`,
commit `5071e8fc` (in full, `5071e8fc50e564797826ae26e2b0c6cfd0b912b8`). That
is upstream skyrim-multiplayer/skymp at `2849e676` with Thornswood's changes on
top, and every one of those changes is in
https://github.com/ThornswoodRP/skymp/compare/2849e676...5071e8fc.
<!-- /engine-pin:fork -->
Check-Secrets.ps1 stops a release whose copy of any of the six is not the
recorded sha256 (client-not-recorded-build), and Sync-Client.ps1 puts in the
recorded build.

The six client files and the native server were built by the fork's own
Windows build of that commit and recorded by Thornswood's engine.yml (#459,
#3399, #5148); the pull request that moved the pin names both runs. The native server and its
JavaScript bundle were built from the same merged source, including the
atomic quest inventory and state transaction. The generated client and
server records give each file's hash and source commit. The older reuse
described in `records\merchant-runtime-provenance.md` is historical.

| File | Built from, in the fork | Licence |
|---|---|---|
| `Data\SKSE\Plugins\MpClientPlugin.dll` | `skymp5-server`, the MpClientPlugin target in `skymp5-server\cpp\CMakeLists.txt`: sources in `cpp\client`, linked with `mp_common` and `server_guest_lib` | AGPL-3.0 |
| `Data\SKSE\Plugins\SkyrimPlatform.dll` | `skyrim-platform`, target skyrim_platform_entry | GPL-3.0 |
| `Data\Platform\Distribution\RuntimeDependencies\SkyrimPlatformImpl.dll` | `skyrim-platform`, target skyrim_platform | GPL-3.0 |
| `Data\Platform\Distribution\RuntimeDependencies\SkyrimPlatformCEF.exe.hidden` | `skyrim-platform`, target SkyrimPlatformCEF | GPL-3.0 |
| `Data\Platform\Plugins\skymp5-client.js` | `skymp5-client` | GPL-3.0 |
| `Data\Scripts\TESModPlatform.pex` | `skyrim-platform`, from `src\platform_se\psc\TESModPlatform.psc` | GPL-3.0 |

MpClientPlugin.dll is the one to notice. It goes to every client, and it is
built from skymp5-server, whose licence is the AGPL, not the GPL.

The licence names are the ones each subproject's `package.json` declares:
`GPL-3.0` for skymp5-client, skyrim-platform and skymp5-front, and `AGPL-3.0`
for skymp5-server. The `LICENSE` file in the first three is the GNU General
Public License version 3 of 29 June 2007. The one in skymp5-server is the GNU
Affero General Public License version 3 of 19 November 2007. No source file in
those four subprojects carries a notice saying "only" or "or any later
version", so this file does not say either.

What is compiled into them:

- Upstream's `THIRD_PARTY_LICENSES`, at the root of the fork, names TiltedUI,
  TiltedCore, TiltedHooks and TiltedReverse: "Copyright (c) 2019 Tilted
  Phoques. All Rights Reserved.", made available "AS IS", and "Do not remove or
  modify any license notices." Their code is under `skyrim-platform\src\tilted`,
  which the fork's build makes into SkyrimPlatformImpl and SkyrimPlatformCEF.
- The fork's own libraries. SkyrimPlatformImpl links `papyrus-vm` and `viet`
  (MIT, by their LICENSE files), `savefile` (GPL-3.0) and `serialization`,
  which has no licence file of its own. MpClientPlugin links `viet`,
  `papyrus-vm`, `serialization` and libespm through `mp_common` and
  `server_guest_lib`, but its program database shows code from `viet` alone
  of those that carry a notice: none of papyrus-vm's and none of libespm's
  (whose LICENSE is MIT as well) is in it, so neither notice is owed there.
- The Tilted notice and the two MIT ones are under "The other code inside
  the client files", below, with the npm package inside `skymp5-client.js`.
- The libraries in the fork's `vcpkg.json`, linked in by the build. Among them
  is the Chromium Embedded Framework (cef-prebuilt 108.4.13), which
  SkyrimPlatformCEF and SkyrimPlatformImpl link against. CEF's own runtime
  files do not go out with these six: they are the Thornswood Client Runtime
  mod on Nexus Mods, below. vcpkg copies each
  port's licence text to `build\vcpkg_installed\x64-windows-sp\share\<port>\copyright`
  in the fork's build folder. Which of them are inside each client file, and
  their texts, are under "The libraries inside the client files", below.

### The libraries inside the client files

The fork's triplet links every vcpkg library statically, so a library's code
is inside the file that uses it, and most of these licences (MIT, BSD, Boost,
Apache 2.0, zlib) ask for their notice and text to go with every copy of
that file. Since #3099 the fork's build measures which they are: its
`misc\thornswood\Write-ClientLicences.ps1` reads each native client file's own
program database for the libraries the linker took code from and the source
files with code in the file, and keeps each such port's vcpkg licence text.
engine.yml records it as `records\client-licences.json`, with each text in
`records\client-licences\<port>.txt` byte for byte, from the same build as
`records\client-build.json` (`New-ClientLicenceRecord.ps1`; Check-Records.ps1
holds the two to each other). The client runtime zip, every pack that carries
one of the files, and the installer carry those texts in a `licences` folder
beside the note, which lists each one with the files it is in; Setup puts the
folder in the install folder. `tests\test-third-party.js` holds this table to
the record.

<!-- engine-pin:ports -->
| Library | Version | Licence, as its port declares it | In |
|---|---|---|---|
| asio | 1.32.0 | BSL-1.0 | `SkyrimPlatformImpl.dll` |
| bshoshany-thread-pool | 5.1.0 | MIT | `SkyrimPlatformImpl.dll` |
| cef-prebuilt | 108.4.13 | not declared; its text is in `cef-prebuilt.txt` | `SkyrimPlatformCEF.exe.hidden`, `SkyrimPlatformImpl.dll` |
| commonlibsse-ng-flatrim | 3.7.0-unstable-2024-09-03-b93280e8 | MIT | `SkyrimPlatform.dll`, `SkyrimPlatformImpl.dll` |
| cpp-httplib | 0.59.0 | MIT | `SkyrimPlatformImpl.dll` |
| directxmath | 2026-06-12 | MIT | `SkyrimPlatformImpl.dll` |
| directxtk | 2026-05-07 | MIT | `SkyrimPlatformImpl.dll` |
| fmt | 11.2.0 | MIT | `MpClientPlugin.dll`, `SkyrimPlatform.dll`, `SkyrimPlatformImpl.dll` |
| frida-gum | 16.0.19 | BSD-3-Clause AND LGPL-2.0-or-later AND LGPL-2.0-or-later WITH WxWindows-exception-3.1 AND LGPL-2.1-or-later AND MIT AND NCSA | `SkyrimPlatformImpl.dll` |
| makeid | 1.0.3 | not declared; its text is in `makeid.txt` | `SkyrimPlatformImpl.dll` |
| mhook | 2.5.1 | not declared; its text is in `mhook.txt` | `SkyrimPlatformImpl.dll` |
| nirnlab-ui-platform-headers | 3.1 | MIT | `SkyrimPlatformImpl.dll` |
| nlohmann-json | 3.12.0 | MIT | `MpClientPlugin.dll`, `SkyrimPlatformImpl.dll` |
| node-addon-api | 8.9.2 | MIT | `SkyrimPlatformImpl.dll` |
| node-embedder-api-prebuilt | 2 | MIT | `SkyrimPlatformImpl.dll` |
| openssl | 3.6.5 | Apache-2.0 | `SkyrimPlatformImpl.dll` |
| prometheus-cpp-lite | 2.0 | MIT | `MpClientPlugin.dll` |
| quickjs-ng | 0.16.2 | MIT AND Unicode-3.0 | `SkyrimPlatformImpl.dll` |
| robin-hood-hashing | 3.11.5 | MIT | `SkyrimPlatformImpl.dll` |
| simdjson | 5.0.2 | (Apache-2.0 OR MIT) AND BSD-3-Clause AND BSL-1.0 | `MpClientPlugin.dll` |
| simpleini | 4.27 | MIT | `SkyrimPlatformImpl.dll` |
| slikenet | 2021-06-07 | not declared; its text is in `slikenet.txt` | `MpClientPlugin.dll` |
| spdlog | 1.17.0 | MIT | `MpClientPlugin.dll`, `SkyrimPlatform.dll`, `SkyrimPlatformImpl.dll` |
| zlib | 1.3.2 | Zlib | `SkyrimPlatformImpl.dll` |
<!-- /engine-pin:ports -->

A port that declares no licence still has its text, and the text is what
goes out: cef-prebuilt's is the Chromium Embedded Framework's BSD licence,
mhook's and slikenet's are MIT, and makeid's says it is public domain.
`skymp5-client.js` and `TESModPlatform.pex` are not native files and link no
vcpkg library.

The two libraries whose licences are not permissive, measured on 5 October
against the fork at `a247ef27` and the recorded files (#1332). The fork's
triplet links every vcpkg library statically
(`overlay_triplets\x64-windows-sp.cmake`), so a library's code is inside a
file or it is not there at all.

| Library | Licence | Where its code is |
|---|---|---|
| antigo, https://github.com/nic11/antigo at `da15297955935da32e455fc1ca2a12faf564caae` (`overlay_ports\antigo`) | LGPL-3.0, by its `LICENSE` and the port's `vcpkg.json` | Only in `scam_native.node`, the game server's module |
| frida-gum 16.0.19 (`overlay_ports\frida-gum`), Frida's own built devkit, from https://github.com/frida/frida-gum at `698b356fef0ecfc3ac2818f0b387be90e93deeda`, the commit Frida 16.0.19 names for it | wxWindows Library Licence 3.1 for gum itself. The devkit's `frida-gum.lib` also holds glib, gobject, gnulib and libcharset (LGPL-2.1-or-later), proxy-libintl (LGPL-2.0-or-later), pcre2 and capstone (BSD-3-Clause) and libffi (MIT), below | In `SkyrimPlatformImpl.dll` |

antigo is a trace logging library. The build links it into
`MpClientPlugin.dll` as well (`skymp5-server\cpp\CMakeLists.txt` adds it to
every target in `VCPKG_DEPENDENT`), but nothing in the client calls it, so the
linker leaves it out. The only fork files that use it are the server's
`addon\ScampServer.cpp` and `server_guest_lib\MpObjectReference.cpp` and
`WorldState.cpp`. One more fork file names it and uses none of it:
`misc\tests\node\test_save_completion_addon.cpp`, a test fixture (fork #77)
that writes stand-ins of its own for antigo's names so the server's addon
code compiles without it, and that only the fork's own node test builds.
Nothing under `misc\tests` goes into a file anybody receives, and nor do
the fork's build scripts under `misc\thornswood`. Since #3099 the fork's
build measures it: `records\client-licences.json`, read from each client
file's program database, names antigo in none of them.
`MpClientPlugin.dll` links no server library: since fork #229 it takes the
four data types its messages carry from `server_guest_types`, and
`tests\test-third-party.js` holds the fork's `CMakeLists.txt` to that. None of
the messages in the two `server_guest_lib` files is in the recorded
`MpClientPlugin.dll`. Nor is any of antigo's own (`resolved context
with`, `stringstream error!`), while the recorded `scam_native.node` has every
one of them. So no file anybody receives carries antigo. The LGPL asks for its
notice, its text and a way to relink only where a copy is handed to somebody,
and running the server hands nobody a copy: it asks nothing of Thornswood
today. #1332 said this repository holds an `LGPL-3.0.txt`. It has none, and
none is owed. The day a client file calls antigo, the LGPL's notice and text
have to go with that file, and `tests\test-third-party.js` fails when a fork
file outside those three and the fork's tests starts using it.

frida-gum is Skyrim Platform's function hooking (`FridaHooks.cpp`,
`FridaHookHandler.cpp`), and `GumInterceptor` is in the recorded
`SkyrimPlatformImpl.dll`, so it goes to everybody. Gum's own licence, the
`COPYING` file at that commit, is the GNU Library General Public Licence with
an exception that lets a binary built with it go out under the distributor's
own terms. But the devkit's `frida-gum.lib` is not gum alone. Read on 22
October with `llvm-ar t`, 175 of its 243 objects are the libraries Frida
16.0.19's `releng/deps.mk` builds it with: glib (96), its gnulib (8) and
libcharset (1), gobject (21), proxy-libintl (1), pcre2 (27), capstone (13)
and libffi (8). The fork's build keeps 161 of the lib's objects in
`SkyrimPlatformImpl.dll`, and gum has only 68, so code from them is in the
file too. glib, gobject and proxy-libintl are the LGPL with no such
exception. Since #3099 the port's copyright file carries each one's licence
at the commit Frida pins, so their texts go with the file. The LGPL lets a
copy go out under the GPL instead, which `SkyrimPlatformImpl.dll` does, and
the GPL then asks for their source too. Each part's source, at the commit
Frida built it from, is an archive on Thornswood's own Release of them
(Patrick, C on #3287), and until this repository is public, Thornswood's own
fork of each of Frida's six repositories as well. The note beside the files
names them; "Where the source is", below, has the list.

### The other code inside the client files

Not everything inside the client files comes through vcpkg (#3751). Some of
the fork's own folders carry a notice of their own, not the GPL or AGPL
text that already goes with the files, and `skymp5-client.js` is webpack's
build of `skymp5-client`, which bundles the npm packages it uses. Until
27 October 2026 none of these was recorded, so none of their notices went
anywhere. Since then the fork's build measures them with the vcpkg ports
(fork #124, `misc\thornswood\Write-ClientLicences.ps1`): each source file
the program database says has code in a client file is placed by its
folder, and a folder that is neither one of these nor one of the GPL and
AGPL folders stops the build. `skymp5-client.js` names every module it
holds, and each npm package among them is read from the folder webpack took
it from. They are the record's `libraries`, beside `ports`, each with its
text in `records\client-licences\`, and go out the same way as the vcpkg
texts. The Tilted text is the four Tilted sections of `THIRD_PARTY_LICENSES`
as they stand, which is all the notice there is; the others are their own
licence files, byte for byte.

<!-- engine-pin:libraries -->
| Library | Version | Licence, as its folder or package gives it | In |
|---|---|---|---|
| npm-eventemitter3-5.0.1 | 5.0.1 | MIT | `skymp5-client.js` |
| papyrus-vm | the fork's | MIT | `SkyrimPlatformImpl.dll` |
| tilted | the fork's | not declared; its text is in `tilted.txt` | `SkyrimPlatformCEF.exe.hidden`, `SkyrimPlatformImpl.dll` |
| viet | the fork's | MIT | `MpClientPlugin.dll`, `SkyrimPlatformImpl.dll` |
<!-- /engine-pin:libraries -->

Measured on 27 October by fork #124's own Windows build (its head
`08a110a8`, on `ac2193e5`): the program databases show code from
`skyrim-platform\src\tilted` in SkyrimPlatformImpl (34 source files) and
SkyrimPlatformCEF (13), from `papyrus-vm` in SkyrimPlatformImpl (11), and
from `viet` in SkyrimPlatformImpl (5) and MpClientPlugin (1), and
`skymp5-client.js` holds eventemitter3 5.0.1 and no other package. The same
holds at `595d2997`, the commit the client record names, by its build files
and a Linux build of `skymp5-client` there, but no program database of
that build was read. The recorded client was measured before #3751, so
`records\client-licences.json` has no `libraries` and these texts do not
go out yet ("What is still missing"). Once a client measured since then is
recorded, `tests\test-third-party.js` holds this table to the record, row
for row, and until then holds each row to that list.

## From upstream SkyMP, not built here

These ship in packs and the installer. Each was compared by sha256 with the
fork wherever the fork has a copy.

| File | What it is | Licence |
|---|---|---|
| `Data\Scripts\MpClientPlugin.pex` | Byte for byte the fork's `client-deps\common\Data\Scripts\MpClientPlugin.pex`. | `client-deps` has no licence file of its own. Upstream's `TERMS.md` says SkyMP is "primarily distributed under the GPLv3 and AGPLv3 licenses". |
| `Data\Platform\Fonts\Tavern.ttf` and `Tavern.spritefont` | Byte for byte the fork's `client-deps\common\Data\Platform\Fonts` copies. The font calls itself Typey McTypeface, by Paul J. Miller (2016) and Dieter Steffmann (1995). | SIL Open Font License, by the font's own licence field and by upstream's `THIRD_PARTY_LICENSES`. Neither gives the version. |
| `Data\Platform\Fonts\DIN-Pro-bold.spritefont`, until #1317 | Byte for byte the fork's `client-deps` copy: a sprite font whose name says DIN Pro Bold. | None found. DIN Pro is FSI FontShop's typeface, whose own files point at FontFont's end user licence (below), and upstream names no licence for this file. It stops shipping and every pack deletes it from installs (`$ShipCommercialFonts` in Ship-Rules.ps1, and OwnGame.Foreign); the voice mark that drew in it draws in `Barlow-SemiBold.spritefont` ("Thornswood's own sprite font", below). |
| `Data\Platform\Modules\skyrimPlatform.ts` | skyrim-platform's TypeScript declarations, an older copy (136,561 bytes) than the fork builds (136,768). | GPL-3.0 |
| `Data\Platform\UI\build.js`, in main's releases up to `20261017-205912` | A development build of `skymp5-front`, dated 13 September 04:33 in the game folder. It was not built here, and nobody recorded the commit it came from. It bundles npm packages under their own licences, among them React 16.13.1 and 17.0.2, MIT by the `@license` comments inside it. Since 20 October every release carries the fork's own build in its place ("SkyMP's interface, built from the fork", below). | GPL-3.0 |
| The files beside that build.js that it names by hash | Its fonts, sounds and pictures. 26 are byte for byte files in the fork's `skymp5-front\src`. Ship parses the names from build.js at pack time (#1318); it does not keep a count by hand. | As build.js, except the fonts below. |

The fonts in that older front build, from their own name tables. All six are
byte for byte the files in upstream's `skymp5-front\src\fonts`:

| File | Font | What the file says |
|---|---|---|
| `6f802bf60c545304b09e.ttf` | Futura PT Cond Book | "ParaType Ltd", licence http://www.paratype.com/eula |
| `00e4a2200c3e5ae71d67.ttf` | Futura PT Cond Medium | "ParaType Ltd", licence http://www.paratype.com/eula |
| `268a0df3f0e2c23d1ea6.ttf` | DIN Pro Regular | "FSI FontShop International GmbH", licence http://www.fontfont.com/eula/license.html |
| `fdf086661e1600f95a34.ttf` | DIN Pro Condensed Bold Italic | "FSI FontShop International GmbH", licence http://www.fontfont.com/eula/license.html |
| `855bfaf67c57745958d3.ttf` | Bankir-Retro, by Gophmann A.L., 2006 | "Copyright (c) Gophmann A.L., 2006. All rights reserved." and "Bankir-Retro is a trademark of Gophmann A.L.", with no licence field. Upstream's `THIRD_PARTY_LICENSES` calls a modified copy, "Black Horse Courier", "free". |
| `d213051bb6f28a25fb26.ttf` | icomoon, made with the IcoMoon app | "Font generated by IcoMoon.", and no copyright or licence. |

Futura PT and DIN Pro point at their foundries' end user licences. This file
found nothing that gives SkyMP or Thornswood the right to hand them on, and
upstream names none. Upstream SkyMP ships them the same way. The fork's own
build has none of the four (below), so they left main with its release
`20261027-032719`, the first to carry that build, and `records\ui-gone.json`
lists all four, so every pack deletes them from the installs that took them
and no release carries them again (#1317).

Bankir-Retro and icomoon shipped, credited to SkyMP and to their makers
(Patrick, 15 Oct 2026, #2177), until the fork's build took them out for Big
Shoulders (fork pull request 41, below). Main's releases carried them, in the
older build.js and then in the fork's build from before that pull request, up
to `20261031-144725`; `20261031-201816` was the first without them. They came
to Thornswood with SkyMP's `skymp5-front`, where both have been in `src\fonts`
since 13 October 2021 (upstream commit 34d8ca12, #329), and the public credits
page names both. build.js draws SkyMP's buttons and text boxes in
Bankir-Retro, and the dots of a hidden password in icomoon. What each one
carries, read on 16 October:

- **Bankir-Retro** is by Gophmann A.L., 2006, by its own name table, which
  reserves all rights and names no licence. Upstream added its font notes on
  4 April 2022 (#1086); the line there is "Black Horse Courier - modified
  Bankir-Retro by A. L. Gopfmann 2006, free", about a modified copy under
  another name, and the file shipped calls itself Bankir-Retro. No licence
  text was found, so none is claimed here.
- **icomoon** was made with IcoMoon, the icon font app: its name table says
  "Font generated by IcoMoon." and nothing else about who made it. It names
  no copyright or licence, upstream's font notes do not mention it, and
  `skymp5-front`'s `package.json` gives GPL-3.0 for the package as a whole.
  Which icon set its glyphs come from is not recorded, so no licence is
  claimed here either.

## SkyMP's interface, built from the fork

Since 20 October 2026 (#2754, #2931) every Ship builds `Data\Platform\UI\build.js`
and the fonts, sounds and pictures beside it from the fork's `skymp5-front`
at the engine pin, with webpack, and holds what it built to
`records\front-build.json`:
<!-- engine-pin:front -->
67 files, 8,681,151 bytes, from commit
`5071e8fc`, the commit the client record names.
Its build.js is 2,449,706
bytes, sha256
`4da90ec689e008613cbf6822404ab44d10d76fca4acabdb30843f32058453c2c`, and every
<!-- /engine-pin:front -->
font in it is one the record names. From `b21c4eb9` to `befb8364` the one
change in what webpack builds is fork pull request 41: Big Shoulders in
place of Bankir-Retro and icomoon, and the interface's Russian button text
and perk descriptions in English. Before it, the dev feed's release
`20261021-104809-dev` (read on 21 October, #421) carried the 68-file build
from `b21c4eb9`'s source, build.js 2,448,900 bytes, sha256
`d35838544dd8c65704db86171f46d7ef7b788ec61ba6f2e0da0535db1ddc91ae`. Main's release `20261017-205912` was
the last to carry the 13 September build in the table above, and
`20261027-032719` the first main release with the fork's.

The licence is skymp5-front's, `GPL-3.0` by its `package.json`, and its source
is the fork at that commit, under "Where the source is". It bundles npm
packages under their own licences. Until #3751 the `@license` comments some
of them leave inside it were the only notice, and a minifier setting drops
those. Since 27 October Build-Front.ps1 reads which packages are in it from
build.js itself (a webpack development build names every module it holds)
and each one's licence from the folder webpack took it from, and records
them in `records\front-build.json` with each text in
`records\front-licences\`; a build that holds another set, or another text,
is refused like a build with other bytes. The installer, and every update
that carries this build.js, put those texts in the `licences` folder beside
`SOURCE CODE.txt`, which lists them (Source-Notice.ps1,
Build-SetupFiles.ps1). `tests\test-third-party.js` holds this table to the
record, row for row. React itself is 18.2.0; the 16.13.1 and 17.0.2 that
this file named before are react-is.

<!-- engine-pin:front-packages -->
| Package | Version | Licence, as its package.json declares it | Text |
|---|---|---|---|
| @babel/runtime | 7.29.19 | MIT | `npm-babel-runtime-7.29.19.txt` |
| clsx | 1.2.1 | MIT | `npm-clsx-1.2.1.txt` |
| css-loader | 6.10.0 | MIT | `npm-css-loader-6.10.0.txt` |
| hoist-non-react-statics | 3.3.2 | BSD-3-Clause | `npm-hoist-non-react-statics-3.3.2.txt` |
| object-assign | 4.1.1 | MIT | `npm-object-assign-4.1.1.txt` |
| prop-types | 15.8.1 | MIT | `npm-prop-types-15.8.1.txt` |
| react | 18.2.0 | MIT | `npm-react-18.2.0.txt` |
| react-dom | 18.2.0 | MIT | `npm-react-dom-18.2.0.txt` |
| react-draggable | 4.4.6 | MIT | `npm-react-draggable-4.4.6.txt` |
| react-is | 16.13.1 | MIT | `npm-react-is-16.13.1.txt` |
| react-is | 17.0.2 | MIT | `npm-react-is-17.0.2.txt` |
| react-redux | 7.2.9 | MIT | `npm-react-redux-7.2.9.txt` |
| react-resizable | 3.0.5 | MIT | `npm-react-resizable-3.0.5.txt` |
| react-slider | 2.0.6 | MIT | `npm-react-slider-2.0.6.txt` |
| redux | 4.2.1 | MIT | `npm-redux-4.2.1.txt` |
| scheduler | 0.23.0 | MIT | `npm-scheduler-0.23.0.txt` |
| style-loader | 3.3.4 | MIT | `npm-style-loader-3.3.4.txt` |
| tslib | 2.6.2 | 0BSD | `npm-tslib-2.6.2.txt` |
<!-- /engine-pin:front-packages -->

The fonts in it, from their own name tables:

| File | Font | What the file says |
|---|---|---|
| `4b2950a2781132b82147.ttf` | Big Shoulders, version 2.002, by Patric King (XO Type Co), a variable font from Thin to Black | "Copyright 2019 The Big Shoulders Project Authors (https://github.com/xotypeco/big_shoulders)", and in its licence field "This Font Software is licensed under the SIL Open Font License, Version 1.1." with https://openfontlicense.org. 320,800 bytes, sha256 `4b4b24aa6f799aa73cdcd5b6fa840cbcbbb38b81fa9fa82c25126a4530c1ba44`, the fork's `skymp5-front\src\fonts\BigShoulders-Variable.ttf`. |
| `dc3cbd21104d40477da6.ttf` | Barlow SemiBold, version 1.408, by Jeremy Tribby (Tribby Type) | "Copyright 2017 The Barlow Project Authors (https://github.com/jpt/barlow)", and in its licence field "This Font Software is licensed under the SIL Open Font License, Version 1.1." with http://scripts.sil.org/OFL. 108,348 bytes, sha256 `86577cb32f8abe3673db53ca0f4221e6856751a4f6730c867e00f720f8bb1fc5`, the fork's `skymp5-front\src\fonts\Barlow-SemiBold.ttf`. |

Barlow came into the fork on 9 October (fork #40, for #1317) in place of DIN
Pro, from Google Fonts' `google/fonts` at `2eb0b48d`, and the same change
took out the Futura PT and DIN Pro faces. The OFL lets a font travel with its
copyright notice and licence in its own metadata, which this one carries;
the fork keeps the full text beside it as `skymp5-front\src\fonts\OFL.txt`.

Big Shoulders came into the fork on 31 October (fork pull request 41) in
place of Bankir-Retro, which reserved all rights and named no licence, and
icomoon, which named none, from `google/fonts` at `c1339027`
(`ofl/bigshoulders`). The interface draws its buttons and text boxes in it,
and a hidden password shows the browser's own dots. The fork keeps its full
licence text as `skymp5-front\src\fonts\OFL-BigShoulders.txt`. The two
older faces, `855bfaf67c57745958d3.ttf` and `d213051bb6f28a25fb26.ttf`, are
in `records\ui-gone.json`, so every pack deletes them from the installs that
took them.

## Thornswood's own sprite font

`Data\Platform\Fonts\Barlow-SemiBold.spritefont` is Barlow SemiBold drawn
into a Skyrim Platform sprite font: printable ASCII, Latin-1, dashes, curly
quotes, the bullet and the ellipsis, at 30 pixels. The overhead voice mark
draws its dot in it (#1317), in place of `DIN-Pro-bold.spritefont`. It is in
this repository at `game\ours\Data\Platform\Fonts`, and
`scripts\mods\Build-SpriteFont.py` makes it from the fork's
`skymp5-front\src\fonts\Barlow-SemiBold.ttf`, the same file as the front's
`dc3cbd21104d40477da6.ttf` above (sha256 `86577cb3`).

A sprite font is a picture of the font, so it is a copy of Barlow as the OFL
means it, and goes out under the OFL 1.1. Barlow names no Reserved Font Name,
so the name may stay. A sprite font has no field to carry the licence in, so
`Barlow-SemiBold-OFL.txt` goes out beside it in the same folder: the fork's
`OFL.txt`, byte for byte, with Barlow's copyright line ("Copyright 2017 The
Barlow Project Authors (https://github.com/jpt/barlow)") and the licence's
full text.

## Thornswood Client Runtime, Thornswood's mod on Nexus Mods

Thornswood publishes this itself, as its own mod: Nexus Mods mod 192762,
https://www.nexusmods.com/skyrimspecialedition/mods/192762, by EvilPatrick06.
Revision 18, the newest published revision in the repository's numbering and
the one `records\collection.json` follows, carries version 1.0.1, file
823485, uploaded on 20 October, and it is not optional. Revision 3 was the
first to carry that file, and none since has moved it
(`docs\COLLECTION-REVISIONS.md`). Nexus gives that file as 152,002,702 bytes, and the archive it
serves has md5 `74ef6a9f5cf0a5ba7dbab9c00cb67491`, the md5 the collection
pins. Revisions 1 and 2 carry version
1.0.0, under "Version 1.0.0, which revisions 1 and 2 still install" below.

It is the largest thing somebody else wrote that Thornswood hands out: 67
files, 366,155,245 bytes, into `Data\Platform\Distribution`, and a README and
five licence texts into `Data\Docs\Thornswood Client Runtime`, 73 entries in
all. Read on 21 October 2026 (#421) from that archive, downloaded from Nexus
with its md5 checked, and from the record of revision 3 as
`Install-NexusRevision.ps1 -Record` laid it out (files.txt, every file of
file 823485 by sha256), which revision 4 changes only in nine plugins (#2979).
The 67 are byte for byte the 67 of 1.0.0 that, read on 24 September, were the
files the fork's build puts in `build\dist\client\Data\Platform\Distribution`.

`SkyrimPlatformImpl.dll` and `SkyrimPlatformCEF.exe.hidden` are left out of the
mod on purpose. They are two of the six recorded files above, and they come
with the launcher, which checks them against its own record.

What is in it, by path under `Data\Platform\Distribution`. Each version is the
file's own version resource, or for ICU the name inside the data, and each
agrees with the mod's README wherever the README gives one.

| Part | Version | Files | Licence | Its text in the mod |
|---|---|---|---|---|
| Chromium Embedded Framework, and Chromium | CEF 108.4.13+ga98cd4c, Chromium 108.0.5359.125 | `RuntimeDependencies\libcef.dll`, `chrome_elf.dll`, `snapshot_blob.bin` and `v8_context_snapshot.bin`; `CEF\chrome_100_percent.pak`, `chrome_200_percent.pak` and `resources.pak`; 55 `CEF\locales\*.pak` | BSD-3-Clause | `CEF-LICENSE.txt`, `Chromium-LICENSE.txt` |
| ICU data | ICU 71, by the name inside the file, `icudt71l` | `RuntimeDependencies\icudtl.dat` | Unicode's licence, as ICU 71 carries it | `ICU-LICENSE.txt` |
| ANGLE | 2.1.19724, git ceec659ac60b | `RuntimeDependencies\libEGL.dll`, `libGLESv2.dll` | BSD-3-Clause | `ANGLE-LICENSE.txt` |
| Node.js | 23.2.0 | `RuntimeDependencies\libnode.dll` | MIT, with the licences of the libraries built into it | `Node-LICENSE.txt` |
| Microsoft Direct3D HLSL Compiler | 10.0.20348.1 | `RuntimeDependencies\d3dcompiler_47.dll` | Microsoft's, handed on under the Windows SDK's terms for Distributable Code, below | None; the README says the terms |

The programs and the ICU data, by sha256:

| File | Bytes | sha256 |
|---|---|---|
| `RuntimeDependencies\libcef.dll` | 191,842,816 | `52aa8b457a5f174d0a51509da4dc8e128b6b4bb476b800bab6c7eb9c109219be` |
| `RuntimeDependencies\libnode.dll` | 109,094,912 | `f22c87fa55e3c0e8b5626fd94c801ba7f1bf581e6fa555ce702c44e553d2d210` |
| `RuntimeDependencies\icudtl.dat` | 10,462,432 | `97b978a19edd4746e9a44d9a44bb4bc519e127a203c247837ec0922f573449e3` |
| `RuntimeDependencies\libGLESv2.dll` | 7,493,120 | `49ee2a4800a8eba183169152ecd5550b8d55989785e2f44a7de04930dcb3d7ef` |
| `RuntimeDependencies\d3dcompiler_47.dll` | 4,891,080 | `e4bc3420a28069bd13dc3be725d46676a7c0e99de221026e8c43cd6f7ed45c0b` |
| `RuntimeDependencies\chrome_elf.dll` | 1,411,072 | `4f5f1dc6d998b07e3919055b6f9cc8befc626d30479c7c2d07722051650491a0` |
| `RuntimeDependencies\libEGL.dll` | 474,624 | `1100398a3fe57da76ea58b9b110be2f6a83a75a3e1863863f086d9218b46cc5a` |

Chromium and Node build other people's libraries into these files.
`Node-LICENSE.txt`, 139,053 bytes, carries the licence of every library built
into libnode.dll. For Chromium the README points at Chromium's own source at
108.0.5359.125, where each component keeps its LICENSE file. No list of those
travels with the mod.

`icudtl.dat` is ICU 71's data, and the `ICU-LICENSE.txt` beside it is ICU 71's
own text, 25,505 bytes, sha256
`af3e84c401f1a35e8d32d6eb1a33fe587c3981aa5cd206033d9527c1855b57a2`, ICU's
`icu4c/LICENSE` at its tag `release-71-1`. Until 1.0.1 the mod carried the
Unicode License V3 of a far later ICU in its place.

### d3dcompiler_47.dll, Microsoft's shader compiler

Read on 20 October 2026 (#421). The file is Microsoft's and unmodified: its
Authenticode signature is valid, signed by Microsoft Corporation, its version
resource says "Direct3D HLSL Compiler for Redistribution", version
10.0.20348.1, "© Microsoft Corporation. All rights reserved.", and its sha256
is the one in the table above. It is the copy the Chromium Embedded
Framework's own binary download carries beside `libEGL.dll` and
`libGLESv2.dll`, for ANGLE. It is not the copy a newer Windows SDK carries:
the 10.0.26100 SDK's `Redist\D3D\x64\d3dcompiler_47.dll` on the shipping
machine has another sha256 (`3e56c1a0`).

Its terms are the Windows SDK's licence. Microsoft's list of the SDK's
redistributable files, which the licence's "Distributable Code" section
points at (https://learn.microsoft.com/en-us/legal/windows-sdk/redist,
"Windows SDK redist lists", updated 21 October 2024), names
`Redist\D3D\x64\d3dcompiler_47.dll` among the files that "may only be
redistributed with your Classic Windows applications". The licence itself
(`sdk_license.rtf` in the 10.0.26100 SDK, section 2.a) lets that code be
copied and handed on in its object code form, with these conditions, read
from that file:

- Add significant primary functionality to it in your programs, and hand it
  on only with them. Here it goes out with the client the Thornswood
  collection installs, which loads it through Chromium.
- Do not alter any copyright, trademark or patent notice in it, and do not
  use Microsoft's trademarks in a program's name or in a way that suggests
  Microsoft made or endorses it. It goes out byte for byte as Microsoft
  signed it.
- Only for Windows, and never in a malicious, deceptive or unlawful program.
- Never modify or hand it on so that any part of it falls under a licence
  that requires its source to be disclosed or lets others modify it. It goes
  out as its own file beside GPL code, not built into it, so the GPL does not
  reach it.
- Display your own valid copyright notice on your programs.
- Indemnify Microsoft against claims arising from handing it on or using the
  programs it goes out with.
- Require distributors and external end users to agree to terms that
  protect it at least as much as the licence does. Patrick decided on
  20 October 2026 (#421, option A) that the Client Runtime's README says so,
  and the README of 1.0.1, the version every revision since 3 installs, does: by
  installing the file you accept Microsoft's terms for it, use it only with
  the Thornswood client, keep its copyright and other notices as they are,
  do not hand it on apart from the mod, and Microsoft gives no warranty for
  it and it remains Microsoft's property.

No licence text travels with it, and the SDK licence does not ask for one.
Windows 8.1 and later carry their own `d3dcompiler_47.dll` in `System32`
(the shipping machine's is 10.0.26100.9711), and Steam, which the game runs
through, has needed Windows 10 or later since 1 January 2024. Whether Chromium in the game draws the same
without the copy in `RuntimeDependencies` has not been measured.

### Version 1.0.0, which revisions 1 and 2 still install

Version 1.0.0, file 809366, uploaded on 22 September, is archived on Nexus
and still served: revisions 1 and 2 of the collection pin it, and Nexus gave
a download for it on 21 October. Revision 2 records it as 148,896,610 bytes, md5
`c515679068f6563750b1ca1f9260031f`.
It is 1.0.1 with two more files and two older ones. Its README names the fork
and its branch but no commit, and says nothing of Microsoft's terms for
`d3dcompiler_47.dll`; its `ICU-LICENSE.txt` is the later ICU's text above.
The two more are `___systemPolyfill.js` and
`Data\Docs\Thornswood Client Runtime\licences\SkyrimPlatform-LICENSE.txt`,
which Patrick dropped from the mod on 28 September because nothing in the
client loads the script.

`___systemPolyfill.js`, 2,605 bytes, sha256
`38320fb897314ae7471bdab749f00442c00913f14d7b8f82bc793b3c2b669188`, is the
SystemJS module loader that Skyrim Platform used to run before a plugin's
`index.js`. Line endings aside, it is upstream's
`skyrim-platform/tools/system_polyfill/dist/___systemPolyfill.js`, which did
not change from 28 June 2023 until upstream removed that folder on 1 June 2026
(commit `ceba28bc`, "drop system-polyfill, multifile plugins & other
deprecated features", #2711). That removal comes before `2849e676`, the
upstream commit the fork starts from, so the fork at the recorded commit has
no such file. It is part of skyrim-platform, whose `package.json` says
`GPL-3.0`, and 1.0.0's `SkyrimPlatform-LICENSE.txt` is byte for byte
skyrim-platform's `LICENSE`, the GNU General Public License version 3, 35,149
bytes. While 1.0.0 is served, its source stays offered, under "Where the
source is".

## Thornswood Content, Thornswood's other mod on Nexus Mods

Nexus Mods mod 192001,
https://www.nexusmods.com/skyrimspecialedition/mods/192001, by EvilPatrick06.
Its one main file is version 1.2, Nexus file 811029, an archive of 660,022
bytes uploaded on 26 September; 1.0 and 1.1 are old files. Collection revision
2 (`7essxf`, published 3 October) pins that exact file and carries a patch of
its own for the plugin, `patches\Thornswood Content\Thornswood-Content.esp.diff`
(207 bytes, bsdiff), which Vortex applies after it installs the mod. Read on
12 October from the 1.2 archive Vortex downloaded, the installed revision 2
collection and Vortex's staging folder on the shipping machine:

| File | Bytes | sha256 |
|---|---|---|
| `Thornswood-Content.esp`, as the 1.2 archive has it | 141,442 | `988b6d00e86d9e58b67a0da5f6ea145976a33a4ecee6bc814505fc98b6fcc112` |
| `Thornswood-Content.esp`, as the collection installs it | 141,023 | `4b004dce782573445381ef013be7e6984c4df09c31a3af7234242f6f2acc7f58` |
| `SKSE\Plugins\SkyrimSoulsRE.ini` | 7,009 | `a787ecc3e13ec6ca55719ff25e544fa8b5bcee09734e2c19d5cf5defebf3815a` |
| `SKSE\Plugins\OpenAnimationReplacer.ini` | 1,165 | `328ce7e0412685bb8cab1fa0d81b5bdbf9f805b6d8f3f76e92662ca2b418403c` |
| `meshes\actors\character\facegendata\facegeom\FishingInSkyrim.esp\00025905.nif` | 286,140 | `5353f567eb73684f48e085e31276db2d33ec5bdbe9cd17d2f1ff264e22f21ba5` |
| `meshes\actors\character\facegendata\facegeom\FishingInSkyrim.esp\0002a07c.nif` | 247,584 | `82d7309d6997cc6cdc63c396ecc18dde35e7b438dc96b756c66491e29120b0cc` |
| `textures\actors\character\facegendata\facetint\FishingInSkyrim.esp\00025905.dds` | 1,048,704 | `0fd4584d9f06ffde6d77adbf1037c4143dde3fca2d082473e73c0536ac109d3c` |
| `textures\actors\character\facegendata\facetint\FishingInSkyrim.esp\0002a07c.dds` | 1,048,704 | `31b0fee7b2aba7d1d6ad26df96995698603a5d021cc35d14fb52a05cfb6b85fb` |

- `Thornswood-Content.esp`, Thornswood's own plugin. The collection's
  `collection.json` patches only the file whose crc32 is `023593E0`, which is
  the archive's copy. Applying the patch to that copy gives the 141,023 bytes
  above exactly, and Vortex's staging copy is the same bytes. That is the
  collection's base: the plugin #954 rebuilt, 382 records, with no Execution
  Block and no editor id or script named for another server (#400). Its
  header's description still names the SkyMP server the records were
  salvaged from, and so does the description of the release plugins in the
  table below. The repository's plugin carries Thornswood's own description
  since 15 October (#400, Patrick: the name is mentioned nowhere), and since
  21 October (#2993) `scripts\mods\Add-ContentRecords.py` builds it from the
  records the plugin holds, so it names what is in it and nothing that left.
  The collection's copy keeps the old one until a later revision patches it.
  Since 16 October (#2553, Patrick, 15 October, option B on #2177) the
  repository's plugin is remade as Thornswood's own; its bytes and sha256 are
  the ones `records\asset-provenance.json` registers, which
  `tests\test-asset-provenance.js` holds to the file. `scripts\mods\Add-ContentRecords.py` writes every record of it from
  its own numbers, or copies Bethesda's own, and places the kiln, the salt
  quarry, the hive and the alchemy lab where `scripts\dev\Build-StationSites.py`
  measured Thornswood's own spots (`game\data\station-sites.json`). The other
  server's placements, its 57 of those stations included, and its changes to
  Skyrim's own are gone.
  `scripts\mods\content-salvaged.json` lists every salvaged record and what
  became of it. The collection's copy and the release plugins in the table
  below still carry the salvaged records until they carry this one. Until 12 October this
  section gave the 1.1 file as read on 24 September, 141,234 bytes, sha256
  `3b3ecb3bda4b97e312df10a61191cdd2949286007ab03a948b323d4a749af2ae`.
- `SKSE\Plugins\SkyrimSoulsRE.ini`: Skyrim Souls RE's own settings file (mod
  27859) with one line changed, `bTweenMenu = false`. Read on 27 October
  against the mod's own files: it is the 7,009-byte ini Skyrim Souls RE 3.1.2
  ships (Nexus file 754726), with its byte order mark taken off and a blank
  line added under the first line. Revision 2 removed Skyrim Souls RE itself
  (docs\COLLECTION-REVISION-2.md), so nothing in the collection reads this
  file now.
- `SKSE\Plugins\OpenAnimationReplacer.ini`: the settings file Open Animation
  Replacer (mod 92109) writes, holding the values Thornswood
  wanted. Patrick took the mod out of the collection on 20 Dec 2026 (#9569). It is not one of that mod's files: its archives (3.1.6, and 3.2.1,
  Nexus file 798222, in revision 5) hold only `OpenAnimationReplacer.dll` and
  its `.pdb`. Until the mod left, the launcher wrote the two values Thornswood
  needed into it on every Play.
- The four face files: the face meshes and face tints the Creation Kit exports
  for two people Fishing In Skyrim Special Edition (mod 47618, in the
  collection) adds, Rybek Kupiecski (`FishingVendorPolish`, 00025905) and
  Lillani (`FISLillani`, 0002A07C). The four are dated 26 September and
  are made from that mod's records. The mod's own archive (Nexus file
  194634, 1.0) carries its own four for the same two people, dated 27 March
  2021, and Vortex deploys these over them.

What those mods' pages say, read on 26 October (#2793), and what becomes of
each file:

- Skyrim Souls RE: 3.2.0 and later under GPL-3.0 with the modding exception,
  and "Version 3.1.2 and earlier is released under the MIT License". The MIT
  licence asks for its notice to go with the file, and Thornswood Content 1.2
  carries none. The next Thornswood Content file leaves the ini out.
- Open Animation Replacer: modifying its files needs its author's permission,
  its assets may be used with credit, and it may not be uploaded elsewhere.
  No part of its archive is in the ini. The next Thornswood Content file
  leaves the ini out all the same, so the launcher is the one place those two
  values come from.
- Fishing In Skyrim Special Edition: "You must get permission from me before
  you are allowed to use any of the assets in this file", the same for
  modifying its files, and no upload to other sites. No permission is
  recorded, and faces made from its records cannot be rebuilt as Thornswood's
  own, so the next Thornswood Content file leaves the four out for good
  (Patrick, 26 October, #2793).
- The plugin: the next Thornswood Content file carries the repository's
  `game\content\Thornswood-Content.esp` in place of the copy from before
  #2553, and the collection revision that pins it drops the patch.

`records\asset-provenance.json` registers each of these files by its sha256,
and `tests\test-asset-provenance.js` fails while a file in the table above has
no entry there.

### The plugin each channel carries

The game does not run the collection's copy of the plugin. Every pack and the
installer put the repository's `game\content\Thornswood-Content.esp`, as it
was at the commit the release was built from, into Thornswood's own game
folder in place of the collection's (How it reaches people). The launcher
refuses Play while a copy differs from the one its server holds, and a Ship
whose plugin changed stops until that channel's server holds the same file
(#2308). Both channels carry the same plugin. Read on 12 October from the
feeds, the release tags, the dev and main game folders on the shipping machine,
both servers' manifests (the size and crc32 each lists match the file below)
and the servers' own copies:

| Channel | Release | Built from | Bytes | sha256 | Records |
|---|---|---|---|---|---|
| main | every main release from `20261012-115531` (launcher 1.2.4, 12 October 11:55 AM); the live server has held it since 11:42 AM | `e34bf423` on | 146,941 | `d05679e76d8dc930b236ebd906274a4c26b7959228d5ebca727cf5800469bf31` | 419 |
| dev | every dev release from `20261012-004958-dev` (12 October 12:49 AM); the dev server has held it since 12:43 AM | `9ec48194` on | 146,941 | `d05679e76d8dc930b236ebd906274a4c26b7959228d5ebca727cf5800469bf31` | 419 |

The repository has held this file since `f8527daa` (#2336). Before it, every
main release from `20261005-125929` (5 October 12:59 PM) to `20261011-175014`
(11 October 5:50 PM), built from `4eebb138` to `7cece557`, carried a
146,446-byte plugin, sha256
`b34abac05c6341087d7df35b095c52b7c8b79b9c6bb5f527cea607e653667e91`, 415
records, which the live server held from 1:00 PM on 5 October. It was the
plugin below without the four HearthFires records, and with the key and the
key mold as they were in the base.

How the release plugin differs from the collection's 141,023-byte base, record
by record. Both name the same five masters, and the release plugin removes no
record of the base. It adds 37 records and changes two:

- Five override Skyrim.esm's Dwarven scrap smelting recipes
  (`RecipeIngotDwarvenScrapBent`, `RecipeIngotDwarvenScrapLarge`,
  `RecipeIngotDwarvenScrapLarge02`, `RecipeIngotDwarvenScrapLarge03`,
  `RecipeIngotDwarvenScrapPlateMetalSmall`), which collapses the scrap smelts
  to one (#613).
- Fourteen are fishing: three poles and a fish trap with their four recipes,
  and six catches (#1379).
- Six are the weapon, armor and sewing kits and their recipes (#1384).
- Eight are the bandage, splint, poultice and remedy and their recipes (#1383).
- Four override HearthFires.esm's house part recipes (`BYOHRecipeFittings`,
  `BYOHRecipeNails`, `BYOHRecipeHinge`, `BYOHRecipeLock`, #2258).
- Two records of the base changed, the key and the key mold
  (`ThornswoodMiscKey`, `ThornswoodMiscKeyMold`), which got their own meshes
  (#2255).

## Shipped today with no licence this file can name

These are neither Thornswood's nor traceable to SkyMP. They ship because they
sit in the game folder and the rules in Ship-Rules.ps1 count them as ours.
Under `Data\Platform\UI` only `index.html`, `build.js`, `thornswood-*` files
and the hashed assets build.js names count as ours (#1318). In `Fonts` and
`Images` only the five files below that nothing uses are held back (#2177).
The installer built on 23 September carried the files below that still have
no licence this file can name.

- `Data\Platform\UI`: 37 files from Daedric Online's menu (11 .jpg, 22 .png,
  3 EB Garamond fonts whose name table says SIL Open Font License, and
  `menu_theme.mp3`), 16.2 MB, dated 14 September 14:51 to 14:56. Neither
  build.js nor any Thornswood file names them, and none is in the fork.
  Removed and deleted from every install by every pack (#1318). They never
  ship again. A renamed copy still counts, by sha256. The 41 unused
  skymp5-front svgs and `bg.png` beside them (the old "42 more files" row)
  are gone the same way.
- `Data\Platform\Fonts\ChainLink.spritefont`, `Futura.spritefont`,
  `NoticeIcon.spritefont` and `VoiceIcon.spritefont`, dated 14 September
  14:44. skyrim-platform loads every .spritefont in that folder
  (DX11RenderHandler.cpp), but neither skymp5-client nor any Thornswood script
  asks for these by name. Nothing in them says what font they were made from
  or under what licence. ChainLink, NoticeIcon and VoiceIcon, icon fonts of
  four, one and one glyphs, stop shipping and every pack deletes them from
  installs (Patrick, 15 Oct 2026, #2177; `$ShipPlatformUnused` in
  Ship-Rules.ps1, and OwnGame.Foreign so a refresh cannot bring them back).
  Futura.spritefont, by its name ParaType's Futura PT, goes the same way with
  DIN-Pro-bold.spritefont (#1317, `$ShipCommercialFonts`).
- `Data\Platform\Images\lock.png` and `speaking.png`, dated 12 September 13:40.
  They are not in the fork, and nothing names them. They stop shipping and
  every pack deletes them from installs the same way (#2177).
- Files from other people's mods (loose textures, meshes, scripts and interface
  files). That is To Do List entry 168. A notices file does not give anybody
  the right to hand them on, and this one does not try. Since #1178 packs,
  release records and the installer carry none of them: outside
  `Data\Platform` only what Ship-Rules.ps1 names as Thornswood's ships
  (Test-ShipNotOurs). The files of four Nexus mods the collection does not have
  yet (male face morphs, fitted hoods and robes, children's clothes, a mesh
  fix) shipped until collection revision 2 carried them
  (docs\COLLECTION-REVISION-2.md). The message board Thornswood-Content.esp
  places ships for as long as that plugin names it, since no revision carries
  it (#2298). The 122 outfit meshes built in BodySlide on another machine (the
  travel clothes and More Craftable Equipment's executioner) are still the
  ones releases name (#10680). The ship root's build of all the outfits is to
  take their place ("Built here from other people's work" below, #10582). The 18 Bosmer
  armour morphs left in the release after 17 Oct (#2454). What each mod's page
  permits for that built output is in `records\asset-provenance.json`. Packs
  and records already on the site, and the installer there, still carry the
  rest until they are scrubbed.
- Bethesda's `MarketplaceTextures.bsa` went out in every pack and in the
  23 September installer. Ship-Rules.ps1 now holds it back from both
  (Test-ShipBethesdaLeftAlone) without deleting anybody's copy, so builds made
  after that change no longer carry it.

## Built here from other people's work: behaviors and bodies

The machine that ships builds these files once, in the ship root, with the
collection's own Pandora and BodySlide, from the recipe in
`records\generated.json` (`launcher\app\GeneratedBuild.cs`, run by
`scripts\mods\Build-Generated.ps1` from `Ship.ps1`, #1247), and every pack
the launcher downloads carries them as Thornswood's (Ship-Rules.ps1
`Test-ShipGenerated`; Patrick, 14 Dec 2026: "every pc does not keep building,
we do it", #4571). They are the 45 behavior files and bodies below and the
1,481 outfit files `records\generated-outfits.txt` lists. They are never in
this repository and never on Nexus. From 27 October 2026 (option A on #3715)
until then every launcher built the 45 on each computer and no release carried
them; before that every release carried them as the shipping machine built
them.

Every one of them is made from somebody else's work. The body and outfit
authors (CBBE, CBBE 3BA, Common Clothes and Armors, Immersive Armours) said
yes to Patrick on 14 Dec 2026, by word or in messages; nothing is written down
yet (`agreed-not-written` in `records\asset-provenance.json`). HIMBO and More
Craftable Equipment go out under their own open licences, which cannot cover
the part of the Executioner's Robes that looks to be Bethesda's (#7876). The
files made from Bethesda's own (the behavior files, Astrid's body, and the refits of Skyrim's,
Dawnguard's and Dragonborn's own armour and clothes) go out on Patrick's own
decision as owner, with no leave from Bethesda, and only in the launcher's
packs (`docs\DECIDED.md`, `owner-decision`). So does Ersh's part of the
behavior files, and the Unofficial Skyrim Special Edition Patch's part of four
outfit sets, whose makers were not asked.

What follows is whose. The 45 were read on 27 October 2026 (#3715) from the
installer on thornswood.net (76,735,000 bytes, sha256 starting eefa15c5,
payload built 26 October 18:24 UTC), the same 45 files and 18,928,662 bytes the
18 October installer carried. `tests\fixtures\3715-generated.txt` lists each
with its sha256. Which mod deploys each slider set, patch and Pandora was read
from the collection's Vortex deployment record of 21 October.

- **Behavior files, 39 files, 10,543,930 bytes.** 18 behavior files in
  `Data\meshes\actors\character\behaviors`, 17 in
  `_1stperson\behaviors`, `characters\defaultmale.hkx`,
  `characters female\defaultfemale.hkx`, and
  `Data\meshes\animationdatasinglefile.txt` and
  `animationsetdatasinglefile.txt`. Pandora Behaviour Engine+ 5.0.0-beta
  (Nexus SE 133232, by the Pandora Behaviour Engine Team) writes them from the
  game's own animation graphs, character files and animation data, with four
  patches merged in: `colis` from Precision 2.0.6 (Nexus SE 72347) and
  `tdmh`, `tdmlen` and `tdmv` from True Directional Movement 2.3.1 (Nexus SE
  51614), both by Ersh. Pandora writes each graph whole, so each file is the
  game's graph with the patches added. Bethesda's terms for mods grant no right
  to hand on ZeniMax's own files, edited or not ("Bethesda's own files, made on
  each machine" below), the reading on which #2827 stopped shipping three
  other files. Precision's and True Directional Movement's pages set the
  same permissions: their assets may be used without asking, with credit to
  Ersh and never in anything sold, the files may not be uploaded elsewhere,
  and modifying them needs Ersh's permission. Pandora is under the GNU GPL
  v3, which covers the program, run from the collection, not what it
  writes.
  `Data\Scripts\FNIS.pex` is allowed by the same pattern and was not in the
  installer read.
- **The women's body, `femalebody_0.nif` and `femalebody_1.nif`, 3,840,722
  bytes**, in `Data\meshes\actors\character\character assets`. BodySlide
  builds it from the set CBBE 3BBB Amazing NeverNude of CBBE 3BA (3BBB) 2.48
  (Nexus SE 30174, by Acro), which is built on CBBE (Nexus SE 198, by Ousnius,
  Caliente and Jeir). 3BA's page lets its assets be used without asking,
  with credit to Acro and never in anything sold, forbids uploading the file
  elsewhere, and asks for the author's OK for a body mesh edited so its
  vertex order or count changes. CBBE's own terms are below.
- **Astrid's body, `femalebodyastrid_0.nif` and `femalebodyastrid_1.nif`,
  2,555,688 bytes.** BodySlide builds it from the set CBBE Vanilla - Body -
  Astrid of CBBE 2.0.3 (Nexus SE 198), over Bethesda's Astrid outfit. CBBE's
  page sets no permission lines; its author's instructions let the body be
  used for outfits and NPCs with credit and a link back, and say "Distribution
  by, or sub-licensing to, parties not expressly given permission is
  disallowed." Handing a CBBE body on would have needed Ousnius' permission.
- **The men's body, `malebody_0.nif` and `malebody_1.nif`, 1,988,322 bytes.**
  BodySlide builds it from the set HIMBO Body - Vanilla Nevernude of
  Highly Improved Male Body Overhaul (HIMBO) 5.8 (Nexus SE 46311, by Kreiste
  and Novelyst). HIMBO's description, under Permission: "The main body mesh
  along with the undies meshes are licensed CC-BY-SA-4.0." and "You are
  allowed to make refits and/or original armors/clothings using HIMBO body as
  long as you credit me and your files are available for free and not behind
  any kind of paywalls." So these two are under the Creative Commons
  Attribution-ShareAlike 4.0 licence
  (https://creativecommons.org/licenses/by-sa/4.0/), as HIMBO built in
  BodySlide, credited on the public credits page. LICENSE's all rights
  reserved does not cover them.

- **The outfits, 1,481 files.** BodySlide builds every set of the
  collection's outfit projects that `records\generated.json` names, at each
  set's own slider defaults with the underwear kept on (#405), one set for
  each file: CBBE's refits of Skyrim's, Dawnguard's and Dragonborn's own
  armour and clothes (Nexus SE 198, with their Physics and 1st Person sets),
  over Bethesda's meshes; the 3BA refits in XXX 3BA Vanilla and XXX 3BA and
  Common Clothes and Armors' own outfits (CCA 3BA, Nexus SE 83980 by JamesDogg,
  over Nexus SE 21305 by Franklin Zunge and thetrader, which the collection
  installs as Nexus SE 5063 by FranklinZunge); Immersive Armours
  (Nexus SE 3479 by Hothtrooper44, its CBBE conversion Nexus SE 22382 by
  Jeir); and More Craftable Equipment (Nexus SE 44666 by Parapets, CC
  BY-NC-SA 4.0). `records\asset-provenance.json` has an entry for each.

The Permissions and credits sections of 30174, 198, 72347, 51614 and 133232
were read on 27 October 2026 on One, in a signed-in browser, onto #3715 (Nexus
answers a cloud session with a Cloudflare 403, and its API has no permissions
field).
`records\asset-provenance.json` has an entry for each group, and
`tests\test-third-party.js` holds every path Ship-Rules.ps1 names as built,
every outfit file `records\generated-outfits.txt` lists, and every file in the
stand-in record, to an entry there.

## Bethesda's own files, made on each machine

`Data\Interface\startmenu.swf` is Skyrim's own `interface\startmenu.swf` from
`Skyrim - Interface.bsa`, edited so the main menu shows no Bethesda logo and
no button list. Compared on 15 October: the same 871 SWF tags in the same
order, only DefineShape tags differing, by a byte or two each, and no strings
added or removed. It is Bethesda's work, edited, and recorded as that
(Patrick, 15 Oct 2026, #2177); who edited it is not recorded. The notice
board and drop box meshes, `Data\meshes\thornswood\noticeboard01.nif` and
`dropbox01.nif`, are not the game's files but are put together from pieces of
them (`scripts\mods\Build-NoticeBoard.py`, #2502).

Until #2827 every pack and the installer carried all three, from
`game\ours`. Since #2827 none of them ships (Patrick, 19 Oct 2026, option 2):
the launcher makes them before every Play from the person's own game
archives, byte for byte the files that shipped (`launcher\app\FromGame.cs` and
`MadeFromGame.cs`), and `scripts\release\Go.ps1` does the same for a hand-run
install. What the repository holds is the recipe, not the files: for the menu
the bytes the edit changes (`FromGameMenu.cs`), for the meshes which game
meshes they are put together from and where each piece goes, with
Thornswood's own collision (`FromGameBoard.cs`). `Ship-Rules.ps1`
`$ShipMadeFromGame` keeps the three out of every pack, release record and
installer, and the terms page says Thornswood ships no game files.

The launcher makes Skyrim's one-handed weapons that hang from a belt loop the
same way (#9742). A model only carries a loop for the right hip, so one held in
the left hand left its loop floating beside the left one. Each model is the
game's own with that loop put in a second time, turned over for the left hip,
which is where Simple Dual Sheath looks for it. The repository holds the paths,
sizes and sha256s (`FromGameLoopList.cs`, written by
`scripts\mods\Build-HandLoops.py`) and the code that adds the loop
(`FromGameLoops.cs`), and `$ShipMadeGameLoops` keeps the models out the same way.

Bethesda's terms for Skyrim Special Edition mods are the Creation Kit End User
License Agreement (https://store.steampowered.com/eula/1946180_eula_0, Steam
app 1946180), read on 19 October 2026 for #2792. What it says that bears on
these files:

- Its preamble: "Any rights not granted to You in this Agreement are reserved
  by ZeniMax."
- 1.D.a: a mod goes out free, and "only ... to users who have purchased the
  Product through authorized and legitimate distribution channels, solely for
  use with such users' own authorized copies". Thornswood is free and needs
  the game.
- 2.B: every mod says ZeniMax is not its author and carries "THIS MOD IS NOT
  MADE, GUARANTEED OR SUPPORTED BY ZENIMAX OR ITS AFFILIATES." The site's
  terms and credits pages carry it; the two Nexus pages are #2829.
- 3: whoever releases a mod represents "that each Game Mod is originally
  created by You".

No clause grants a right to hand on ZeniMax's own files, edited or not, or
meshes put together from them. Free mods hand on edited game files all the
time and ZeniMax does not act against them, but that is tolerance, not a
written grant, so Thornswood stopped handing the three on (#2827), and
`records\asset-provenance.json` records them as made from the game. The same section 1.D.a forbids
crowd funding for making mods, which is #2828.

The other main menu files beside it are Thornswood's own:
`game\menu\logo.nif`, the plate the backdrop is drawn on, which
`scripts\dev\Build-Backdrop.py --logo` has built since 16 October in place of
a wallpaper replacer's plate whose maker was never found, `logo01ae.nif`
made from it, and `Data\music\special\mus_maintheme.xwm`, made new as
silence.

## The collection's menus, with no gold values

An item on Thornswood has no gold price (#3113), and five files of three of
the collection's mods draw one: SkyUI's item lists and item card
(`interface\skyui\config.txt` and `itemcard.swf` in `SkyUI_SE.bsa`, Nexus
Mods mod 12604, file 749043), SkyHUD 0.90B's line under an item somebody
looks at (`interface\hudmenu.swf` in `SkyHUD.bsa`, mod 463, file 61422), and
moreHUD 5.4.5's value to weight beside it (`interface\ahzhudinfo.swf` and its
copy under `exported` in `AHZmoreHUD.bsa`, mod 12688, file 803483), the
files collection 7essxf installs in revisions 4 and 5. They are their authors'
work, and each mod's page, read on 26 October (#3800), says this about them:

- SkyUI: "Upload: not allowed to upload to other sites"; modification is
  allowed "so long as you credit me as the original creator"; asset use is
  "allowed without permission with credit; not in sold mods"; and the author
  notes say "You may release any patches that require the original file",
  while changing its icon files needs the further permission of Psychosteve
  and Jeledity.
- SkyHUD: modification and asset use are allowed with credit, and the
  permission note lets anybody share a preset, which is how Thornswood's
  `Data\Interface\skyhud\skyhud.txt` goes out, but "The rest of the mod must
  not be included".
- moreHUD: the page shows no permission list and no author instructions.

Patrick decided on 26 October that these terms change nothing (#3800). So
none of the five ships: the launcher makes the five before every Play from
the person's own copy of each mod, out of its archive, the same way as
Bethesda's files above (`launcher\app\FromGame.cs`, `MadeFromGame.cs`), and
`scripts\release\Go.ps1` does the same for a hand-run install. What the
repository holds is the edit, as the bytes that change, each pinned to the
sha256 of the collection's version of the file
(`launcher\app\FromGameModMenus.cs`, written by
`scripts\mods\Build-ModMenus.py`), not the files. `Ship-Rules.ps1`
`$ShipMadeFromMods` keeps the five out of every pack, release record and
installer.

SkyUI's journal (`interface\quest_journal.swf` in the same `SkyUI_SE.bsa`),
the book Escape opens, is made the same way with six entries taken off its
System page that Thornswood does not use (#3127): Quick Save, Save and Load,
because a character lives on the server and not in a save; Help, Skyrim's own,
which Thornswood's help panel replaced; and Creations and Installed Content,
the Creation Club, since Thornswood is Special Edition plus the four free
Creation Club plugins every copy has, and takes nothing from its store. It ships no more
than the five above do, and `$ShipMadeFromMods` keeps it out the same way.

The SkyUI Team's inventory menu (`interface\inventorymenu.swf` in
`SkyUI_SE.bsa`) uses the mapped inventory key to close (#7008). The launcher
applies the recipe to the original from SkyUI 6.11 SE (Nexus Mods file 749043).
`$ShipMadeFromMods` keeps the movie out of packs.

expired6978's RaceMenu SE 0.4.20 (Nexus Mods mod 19080) draws the character
creation menu, `interface\racesex_menu.swf` in `RaceMenu.bsa`. Its page
says "You may not redistribute any files under any circumstances", and none
is: the launcher makes the menu from the person's own `RaceMenu.bsa` the same
way, without its four tabs, its ALL, MAKEUP and overlay paint categories, and
the sliders Papyrus adds other than Height (#7087), and with each color slider
in one category (#8018, #9531). Its list of extra face sliders, `human.ini` in
the same archive, is made the same way without the lines that name no shape
and the one that is there twice (#10406). `$ShipMadeFromMods` keeps both out of
packs.

`Data\SKSE\Plugins\QuickLootIE.json` does ship: QuickLoot IE 4.1.3's own
settings file (Nexus Mods mod 120075, file 806802, which revisions 4 and 5
both install) with one line added, which sets its loot menu's columns to
weight only, and its own log set to warnings and errors only (#10741). QuickLoot IE is "Released under the GPL-3.0-or-later license", by
its page, and its 4.1.0 changelog says "Changed the project license to
GPL-3.0-or-later". That lets a changed copy go out under the same licence when
it says what was changed and when; the file says both in its first lines, and
the collection installs the licence text beside it as `Data\QLIE-LICENSE.md`,
which in file 806802 is the GNU General Public License version 3 unchanged,
byte for byte `installer\licences\GPL-3.0.txt` (sha256 3972dc97, read 27
October).

## TrueHUD, built here from Ersh's source

`Data\SKSE\Plugins\TrueHUD.dll` in every pack and the installer is
TrueHUD - HUD Additions 1.1.10, by Ersh, built by Thornswood from its source
with two changes of Thornswood's, one patch each in `game\truehud`:

- `0001-recent-loot-anchor-and-width.patch` (#4555): its recent loot widget,
  the popup that shows what went into somebody's pack, is anchored on the
  visible screen instead of the 16:9 stage in its middle, and each of its
  bands is sized to the item's name.
- `0002-no-bars-over-others.patch`: the health, magicka and stamina bars,
  names and floating numbers it would draw over any other person, enemy or
  boss are switched off, its boss bars too, and Skyrim's own enemy bar stays
  hidden.

It goes in place of the TrueHUD.dll the collection installs (Nexus Mods,
Skyrim Special Edition mod 62775, file 798218), whose widget files, plugin and
settings stay as they are.

TrueHUD's source, https://github.com/ersh1/TrueHUD, is licensed "GPL-3.0-or-later
WITH Modding Exception AND GPL-3.0 Linking Exception (with Corresponding
Source)" (its README, `COPYING` and `EXCEPTIONS`, read 6 December 2026), and so
is this build. Its Nexus Mods page asks for the author's permission before his
files are changed and lets nobody upload them elsewhere; Thornswood hands out
none of his files from Nexus Mods, only this build of the GPL source, which
Patrick chose on 6 December 2026 (#4555). The source of the build is the
commit `game\truehud\upstream.json` names with the patches beside it, all
public, and it is built against CommonLibSSE-NG (GPL-3.0-or-later with the same
two exceptions since its 7.0.0, on code first under the MIT licence, and with
Valve's OpenVR, BSD-3-Clause, built in) and the vcpkg libraries
TrueHUD asks for (DirectXTK, fmt, rapidcsv, rsm-binary-io, simpleini, spdlog
and xbyak, with DirectXMath), at the commits the same file names.
`.github\workflows\truehud.yml` builds it on GitHub's runner and collects
TrueHUD's `EXCEPTIONS`, CommonLibSSE-NG's exceptions and the MIT notice it
keeps, OpenVR's licence and each vcpkg library's notice as vcpkg installed it; `records\truehud-build.json` names the Release it comes
from, its sha256 and those notices, which are kept in `records\truehud-licences`.
Every download that carries the file carries `SOURCE CODE.txt`, which says
where all of that source is, the licence text (`installer\licences\GPL-3.0.txt`)
and the notices, in `licences\TrueHUD` (`scripts\release\Source-Notice.ps1`).

## Made for Thornswood by somebody else

- `Data\Platform\UI\thornswood-theme.mp3` (in the repo as
  `game\ui\thornswood-theme.mp3`) is the theme. Copyright its composer,
  who is not named here. All rights reserved. Its composer gave Thornswood,
  in writing on 28 October 2026, the right to use it, change it and earn
  from it, with no fee and no credit asked (the grant is on #1333). That
  right is Thornswood's only: the theme is not under the licence that
  covers Thornswood's art, and nobody else may copy, change, share or use it,
  even for free, from this repository, from a pack or from the installer.
- `Data\Platform\UI\thornswood-thorns.webp` (in the repo as
  `game\ui\thornswood-thorns.webp`) is the thorn border round the character
  select menu. Credit: D'ren, who gave it for that menu on 25 December 2026.
  Patrick says D'ren agreed to it going out, 27 December 2026. It is not under
  the licence that covers Thornswood's art.

## On the site

Since entry 247 (#271) the site serves its fonts and its markdown renderer
itself, from `site\public`, instead of sending every visitor to
Google Fonts and cdnjs.cloudflare.com. So each browser that opens a page gets
these from Thornswood, and server.js runs marked to draw the written pages
before it sends them.

| File | What it is | Licence | sha256 |
|---|---|---|---|
| `marked-12.0.2.min.js` | marked 12.0.2, the markdown renderer, by Christopher Jeffrey, https://github.com/markedjs/marked | MIT, by the notice at the top of the file | `15fabce5b65898b32b03f5ed25e9f891a729ad4c0d6d877110a7744aa847a894` |
| `cinzel.woff2` | Cinzel, one variable file for weights 400 to 700 | OFL-1.1 | `09941fb1c169c38fd414536b37690057fc01b3117a5c63dd6571186540c8f370` |
| `spectral-300.woff2` | Spectral Light | OFL-1.1 | `3ff652c63672dac64699f04465d7e679045d8cdddfb2a2a1a8762d28866e2891` |
| `spectral-300-italic.woff2` | Spectral Light Italic | OFL-1.1 | `b1dc3c4e4bebc0768c8bc9b4662ea2ad7f9fb2b19f98b3b023cf2fbb6e8e362e` |
| `spectral-400.woff2` | Spectral | OFL-1.1 | `cf8daee3b83c1e662196c6e34e444bc41344d54bfeb4fb5351e197de6ce94539` |
| `spectral-400-italic.woff2` | Spectral Italic | OFL-1.1 | `db397149a9f73fd6a41dd2fdf3314cf8a9daf0485134465cc268cac578766b71` |
| `spectral-600.woff2` | Spectral SemiBold | OFL-1.1 | `33faca8b5795a0de1af77cbc43a050a3655c4b1e03e04847fdef4d19d2e361d2` |

The hash for marked is of the file as git stores it, with LF line endings. A
Windows checkout adds a CR to each of its six lines, which changes the hash
but not the file. When #271 added it, it was the same file cdnjs served and
npm publishes for 12.0.2.

The fonts are the latin set Google Fonts served on 24 September. Each file's
own name table gives its copyright, "Copyright 2020 The Cinzel Project Authors
(https://github.com/NDISCOVER/Cinzel)" or "Copyright 2017 The Spectral Project
Authors (https://github.com/productiontype/Spectral)", and the licence's
address: https://scripts.sil.org/OFL in Cinzel and https://openfontlicense.org
in the five Spectral files. The name tables give no version. `home.css` and
`hub.css`, which declare them, name the SIL Open Font License, Version 1.1.

The licence texts are served beside them, since 21 October 2026 (#421), each
the copy the project's own Google Fonts folder keeps with its copyright line:

| File | What it is | sha256 |
|---|---|---|
| `marked-LICENSE.txt` | marked's `LICENSE.md` at its tag `v12.0.2`: the MIT licence for marked, and the BSD-style licence of the original Markdown it names | `8e3a3f82f59a60958f56ca08f445647c32a4733dc7ca6c2c46f6eb898471ab9c` |
| `cinzel-OFL.txt` | `ofl/cinzel/OFL.txt` in https://github.com/google/fonts, the OFL 1.1 under Cinzel's copyright line | `f2b3029aba64c378bf0963b62945eee15e564fe4330b934c8f2eb058282b5e83` |
| `spectral-OFL.txt` | `ofl/spectral/OFL.txt` there, the OFL 1.1 under Spectral's copyright line | `501d6ceca8e552630fe3aa9442b9a818565680a1a2f79f3fb8c13d6f309a9e98` |

## Not shipped by Thornswood

- The rest of the collection. Each person installs every mod from Nexus Mods
  through Vortex, under its author's own terms. The launcher lists every one
  with a link to its page (`launcher\app\Links.cs`), and the public credits page
  says so. The two mods in it that Thornswood uploads itself are not in this
  group: they have their own sections above. The mod files the installer
  carries anyway are entry 168, above. What each mod's own page says about
  being put in a collection is read and kept, with the page's words, in
  `records\collection-permissions.json`, and `New-NexusRevision.ps1` makes
  and publishes no revision that carries a mod whose page nobody has read or
  whose page says no (#3649).
- SKSE, which is in the collection, and Skyrim Special Edition, which each
  person owns.
- 7-Zip and Mod Organizer 2, for the install from the collection's modlist
  (#6244, not used by Play yet). The launcher downloads each from its own
  release on GitHub on the person's machine and holds it to a hash it pins:
  7-Zip 25.01 (Igor Pavlov, GNU LGPL with the unRAR restriction,
  https://github.com/ip7z/7zip) in `launcher\app\ModlistFetch.cs`, and Mod
  Organizer 2 2.5.2 (GPL-3.0, https://github.com/ModOrganizer2/modorganizer)
  as `records\mo2.json` and the modlist pin it. Thornswood carries neither.
- texconv, the tool the main menu picture is built with (next section).
- Bethesda's five master files, which the fork's build downloads to run its
  unit tests (the section after texconv's).

## texconv, Microsoft's texture converter, used to build and not shipped

`scripts\dev\Build-Backdrop.py` uses texconv to write the main menu picture,
`game\menu\Mainmenuwallpaper.dds`, as BC7 (issue #994), because Pillow cannot
write that format. The picture ships; texconv does not. It is not in the
repository either: the script fetches this one file the first time it runs,
into `local\texconv\may2026` (ignored by git), and refuses to run any copy
whose sha256 is not the one below.

| File | Release | Download | sha256 |
|---|---|---|---|
| `texconv.exe` | DirectXTex `may2026`, file version 2026.5.8.1, 966,480 bytes | https://github.com/microsoft/DirectXTex/releases/download/may2026/texconv.exe | `dcfdec10244e02cf5037fba089c55fb7e1326b1c8181742d77d15fa5cb5eef06` |

The sha256 is the one GitHub publishes for that release asset, and the file
downloaded on 28 September matched it. Its Authenticode signature is valid,
signed by Microsoft Corporation ("Microsoft 3rd Party Application Component").
Source: https://github.com/microsoft/DirectXTex, tag `may2026`.

Licence: MIT, by the `LICENSE` file at that tag, "Copyright (c) Microsoft
Corporation." Nobody is handed a copy, so its notice has nothing to travel
with.

## Bethesda's master files, downloaded by the fork's build to test it and not shipped

The fork's build, `.github/workflows/thornswood-pr-windows.yml` on
`thornswood/engine-changes` of https://github.com/ThornswoodRP/skymp, runs on
every pull request into that branch and every push to it. Through upstream's
`pr_base` action it configures with `-DUNIT_DATA_DIR=skyrim_data_files
-DDOWNLOAD_SKYRIM_DATA=ON`, and `cmake/download_skyrim_data.cmake` then
downloads the five masters below from https://gitlab.com/pospelov/se-data
(main), a copy under the GitLab account pospelov (Leonid Pospelov), for the
unit tests that read game records. The download is upstream's: skyrim-multiplayer/skymp
has the same file and the same two flags. The files stay on GitHub's runner
for the run and are thrown away with it. None of them is uploaded (every
artifact the run keeps is under `build\` or vcpkg), none is in the fork or in
this repository, and none reaches anybody (issue #3728).

| File | Bytes | sha256 |
|---|---|---|
| `Skyrim.esm` | 249,753,573 | `9ec6b3818bbd002487bdc4104add07f814cc067e70c79ea2d164108a6c960f04` |
| `Update.esm` | 18,557,306 | `8502f3975a84fc4fd62c9781e867df5bb661972887c93f017db0857b20dc90f2` |
| `Dawnguard.esm` | 25,189,548 | `501bbcf0c61c8f28396a13a2ca877f904803ef9c0002b329edde7fb741119023` |
| `HearthFires.esm` | 3,978,606 | `30d319a8e439dbd1c5dec03860a60aaec9142642f2c9168419b424c897f592d1` |
| `Dragonborn.esm` | 64,564,304 | `4f2fe839956db8807e07b1a0feb805130487899ce337e60ad43f15ed9f8cb988` |

The sizes and sha256 values are what se-data serves on 26 October 2026
(GitLab's own size and content sha256 for each file), and a download of
HearthFires.esm that day hashed to the same value. Since fork pull request
#120 the build holds each file to its sha256 and stops when one differs. They
are an older release of the game's masters than the one Thornswood plays on:
`records\skyrim-files.json` has Skyrim.esm at 249,753,412 bytes and Update.esm
at 18,874,041.

Licence: none. They are ZeniMax's files, and the Creation Kit End User License
Agreement (the section "Bethesda's own files, made on each machine" above)
reserves every right it does not grant; it grants no right to copy the game's
own files from anywhere but the person's own copy. Whether the fork's build
keeps downloading them is Patrick's decision on #3728.

The load test (`.github/workflows/load-test.yml` in this repository, #4623)
downloads the same five files from the same address on GitHub's runner,
through `scripts\bot\New-LoadServer.js`, which holds each to the sha256 above
and stops when one differs, for the server the bots log in to. The same rules
hold there: they stay on the runner for the run and go with it, they are not
cached, and the artifact the run keeps holds only the result, the server's log
and its samples. The same decision on #3728 covers it.

## Kept in the repository, not shipped

These files sit in the repository for its tests and are never handed to
anybody. `tests\test-third-party.js` fails when a file under `tests\fixtures`
is over 100 KB, or carries "@license", "Copyright", "certifi" or a
certificate, and has no row here (#3761).

| File | What it is | Where it came from | Licence | Read by |
|---|---|---|---|---|
| `tests\fixtures\ui-front-build.js` | The 64 asset modules of the shipped `Data\Platform\UI\build.js`, verbatim: the stub webpack writes for each picture, sound and font, with the hashed name it was given and the source path it came from. 53,999 bytes. | First cut on 26 October 2026 (#3761) from the whole development build of `skymp5-front` that was the fixture until then (2,451,499 bytes, sha256 `5e70e4d7de167fac71522416c59ee4e1f7d5274ecfe30161cbedc46d8a4e9ea2`), and cut again the same way on 31 October from the fork's build at `befb8364` (2,444,820 bytes, sha256 `a67a1a146f104891d879d360c06d40e7c9051aac859bd6fd4d207f432be4416f`), the build "SkyMP's interface, built from the fork" describes. The cut leaves out the front's own code and the npm code bundled with it (React, Redux and the rest, under MIT and BSD notices); `tests\fixtures\ui-front-build.assets.txt` names its sha256. | GNU General Public License version 3, `skymp5-front`'s, as the build it was cut from | `tests\fixtures\ui-front.ps1`, `tests\test-ship-rules.ps1` (#1318) |
| `tests\fixtures\3111-roots.pem` | Eight public root certificates and their comment lines, no key. 223 lines. | Copied from certifi 2026.7.22's `cacert.pem` (#3111): four of eMudhra's emSign roots and the four the bot needs. | Mozilla Public License 2.0, certifi's, as "The Discord bot, on the VPS" gives it | `tests\test-3111-emudhra-trust.js` |

The whole 2.4 MB build is still in the repository's history until the history
rewrite takes it out (#3684).

## On our servers

<!-- engine-pin:servers -->
- The game server's native module, `scam_native.node`, recorded in
  `records\server-build.json`, is AGPL-3.0. That record and the client record
  name `5071e8fc50e564797826ae26e2b0c6cfd0b912b8` on the public fork. The
  server module and the six client files were built from that commit, which
  is upstream at `2849e676` with every change in
  https://github.com/ThornswoodRP/skymp/compare/2849e676...5071e8fc. Each change
  is a merged pull request of the fork, and the pull request here that moved
  the pin lists the ones it brought in.
  The server module's SHA256
  is `2796c37e33db6db181facce3d6040e6a637e562fd6cb2a381db37781601d61d8`, built
  2026-12-29T00:57:26Z. This is the recorded next release, not a deployment
  claim. Main remains on `fea6ecdcf8768dfca7f6bd6aa5ae4eece46f7e08` until this goes
  out.
  <!-- /engine-pin:servers -->
  It goes to the dev server (Publish-Server -Channel dev) and to the dev
  feed's client files (a dev Ship) first.
  Section 13 of the AGPL asks that everybody who connects to a modified server
  over a network be offered its source. The next section is that offer.
  `scam_native.node` is also the one file that carries antigo, under the
  LGPL-3.0 (above). The fork at that commit names antigo's source by commit
  and SHA512 in `overlay_ports\antigo\portfile.cmake`.

## The Discord bot, on the VPS

The bot in `bot\` runs on the VPS (`scripts\deploy\Install-Bot.ps1`). Its
Python packages stay on the server; nobody downloads them with the game or
the launcher. Versions are pinned in `bot\requirements.txt`. Transitive
dependencies of discord.py (aiohttp and friends) come in through pip at those
pin points and are not listed separately here.

| Package | Version | Licence | Source |
|---|---|---|---|
| `discord.py` | 2.7.1 | MIT | https://pypi.org/project/discord.py/2.7.1/ |
| `Pillow` | 13.0.0 | MIT-CMU | https://pypi.org/project/Pillow/13.0.0/ |
| `certifi` | 2026.10.19 | MPL-2.0 | https://pypi.org/project/certifi/2026.10.19/ |

discord.py is by Rapptz. Pillow is by Jeffrey A. Clark (Alex) and contributors
(the Historical Permission Notice and Disclaimer / MIT-CMU text on PyPI).
certifi is the Certifi project (Mozilla CA bundle as an MPL-2.0 package).

## The gallery's picture makers, on the site

Since #5279 the site makes a gallery picture's 800 and 1600 pixel wide copies
itself (`site\lib\picture-copies.js`), with four packages of jSquash, by Jamie
Sinclair, https://github.com/jamsinclair/jSquash, which build Google
Squoosh's codecs for WebAssembly. They run only on the site's server, in a
worker of its own; nobody downloads them. `scripts\dev\Build-PictureCodecs.js`
takes eight of the ten files below out of the four npm packages, refuses a
package whose sha512 is not the one it names, and writes them into
`site\lib\picture-codecs.js`, which gives each file's sha256 again.

The other two, the WebP decoder, are not the package's (#9101): its decoder is
libwebp 1.1.0, older than the fix for CVE-2023-4863 in libwebp's lossless
decoder. `scripts\dev\Build-WebPDecoder.sh` builds jSquash's same decoder
(its `packages/webp/codec/dec/webp_dec.cpp` and `pre.js` at commit `da47a2be`,
Apache-2.0) on Google's libwebp 1.6.0 release with Emscripten 4.0.21, each
input held to its sha256, and `Build-PictureCodecs.js` holds the two files it
writes to theirs. So the site opens lossless WebP and WebP with see-through
parts too.

| Package | Licence | Files | Codec inside, and its licence |
|---|---|---|---|
| `@jsquash/jpeg` 1.6.0 | Apache-2.0 | `codec/dec/mozjpeg_dec.js`, `mozjpeg_dec.wasm` | MozJPEG (libjpeg-turbo): the IJG licence, BSD-3-Clause and zlib, in the package's `codec/LICENSE.codec.md` |
| `@jsquash/png` 3.1.1 | Apache-2.0 | `codec/pkg/squoosh_png.js`, `squoosh_png_bg.wasm` | Squoosh's PNG codec, Rust's png crate: BSD-3-Clause, Google, in `codec/LICENSE.codec.md` |
| `@jsquash/webp` 1.5.0 | Apache-2.0 | `codec/enc/webp_enc.js`, `webp_enc.wasm` | libwebp 1.1.0's encoder: BSD-3-Clause, Google, in `codec/LICENSE.codec.md` |
| jSquash's WebP decoder, built by `Build-WebPDecoder.sh` | Apache-2.0 | `webp_dec.js`, `webp_dec.wasm` | libwebp 1.6.0: BSD-3-Clause, Google, with Google's patent grant, in "libwebp licence" below |
| `@jsquash/resize` 2.1.1 | Apache-2.0 | `lib/resize/pkg/squoosh_resize.js`, `squoosh_resize_bg.wasm` | the resize crate: MIT, PistonDevelopers, in `lib/resize/LICENSE.codec.md` |

| File | sha256 |
|---|---|
| `mozjpeg_dec.js` | `a6836b2d03d4fdda64b4aef380e6298d7421c070e7e1e4cf13ec129df7aa0b5e` |
| `mozjpeg_dec.wasm` | `a7c4b12169817e779ff4af137981393ae924944e167ad1bd95747c9199162d3e` |
| `squoosh_png.js` | `65ebe1192f970c46263d52a122edf6bd01be81174c6bf1736a16f1e6f0e9b411` |
| `squoosh_png_bg.wasm` | `263d6e658808a74b72a1a99c5cc1d619237e70c150db6e41d5d84d3d117ab9be` |
| `webp_dec.js` | `8e7d86deff3815b2eafbb4be4156a3fab6ab5e316a47343df597436442215bb5` |
| `webp_dec.wasm` | `48662466c70aa8d39bce72169f075d352cf3257f4594b0b32ddffeae50f029c6` |
| `webp_enc.js` | `5fd62301662e37785aec38e38807926f72933d4c8b919018a43faf1b1ca760f6` |
| `webp_enc.wasm` | `b6085bb6702f144e9dc6016d58d230b34a84976bf0d080b7390b4b4b137d6ab7` |
| `squoosh_resize.js` | `e974c442bb6a7f2b57a7c86a879f55a008ffd6fccea5f9ed9fee14900ae56225` |
| `squoosh_resize_bg.wasm` | `5b1f702d502c4d0a70b99f78691bd554d566ba95859e4c57af5435955a1d74a5` |

## Where the source is

For the six recorded client files and the recorded game server module, the
Corresponding Source is the fork at the commit each record names. The six
client files and the game server module, at the one commit both records name:

<!-- engine-pin:source -->
https://github.com/ThornswoodRP/skymp/tree/5071e8fc50e564797826ae26e2b0c6cfd0b912b8

For the engine Main runs until then:

https://github.com/ThornswoodRP/skymp/tree/fea6ecdcf8768dfca7f6bd6aa5ae4eece46f7e08
<!-- /engine-pin:source -->

It is on the branch `thornswood/engine-changes`, it is public, and the branch
answered an anonymous request on 24 September. It builds with CMake and
vcpkg from the fork's `vcpkg.json`. The licence texts are in that tree:
`skymp5-client/LICENSE`, `skyrim-platform/LICENSE` and `skymp5-server/LICENSE`.

What Frida built and the fork links in is not in that tree: frida-gum's
devkit, with the libraries inside its `frida-gum.lib` ("The SkyMP client
runtime, built from the fork"). Their source, at the commits Frida 16.0.19
built them from, is one archive each on Thornswood's own Release of them,
which stays as long as the launcher ships frida-gum (Patrick, C on #3287):

https://github.com/ThornswoodRP/Thornswood/releases/tag/frida-sources-16.0.19

| Inside `frida-gum.lib` | Archive | Frida's repository, at |
|---|---|---|
| gum | `frida-gum-698b356fef0ecfc3ac2818f0b387be90e93deeda.tar` | frida/frida-gum `698b356fef0ecfc3ac2818f0b387be90e93deeda` |
| glib, gobject, gnulib, libcharset | `frida-glib-f3af6c29d39eb7590425d1b22bae29ff6a0ebb6f.tar` | frida/glib `f3af6c29d39eb7590425d1b22bae29ff6a0ebb6f` |
| proxy-libintl | `frida-proxy-libintl-c03e1a74b17fa7ec467e110130775409e4828a4c.tar` | frida/proxy-libintl `c03e1a74b17fa7ec467e110130775409e4828a4c` |
| pcre2 | `frida-pcre2-b47486922fdc3486499b310dc9cf903449700474.tar` | frida/pcre2 `b47486922fdc3486499b310dc9cf903449700474` |
| capstone | `frida-capstone-22d317042ee4d251280d2960f5cf294433977db4.tar` | frida/capstone `22d317042ee4d251280d2960f5cf294433977db4` |
| libffi | `frida-libffi-938b07aa8280bcc4f92f08a0fdbb4ad81024bde0.tar` | frida/libffi `938b07aa8280bcc4f92f08a0fdbb4ad81024bde0` |

`records\frida-sources.json` holds each archive's sha256 and size, and
`scripts\release\Publish-FridaSources.ps1` makes the Release from it and checks
it every night. Until this repository went public on 30 October 2026 the same
commits were also in Thornswood's own forks of Frida's repositories; every
note offered since names the Release, so the forks are gone and the Release
is the one place the source is.

That covers what Thornswood built, and since 20 October that includes
`Data\Platform\UI\build.js` and the files beside it: `records\front-build.json`
names the same commit. It does not cover the older build.js main's releases
carried up to `20261017-205912`. Its source is upstream's `skymp5-front`, at
https://github.com/skyrim-multiplayer/skymp, but nobody recorded which commit
it was built from.

Nor does it cover `___systemPolyfill.js`, which version 1.0.0 of the
Thornswood Client Runtime carries (revisions 1 and 2 of the collection still
install it; 1.0.1 does not), because the fork no longer has it at the
recorded commit. Its source is the TypeScript it was compiled from,
`src/___systemPolyfill.ts`, in the same fork at the last commit before
upstream removed it:

https://github.com/ThornswoodRP/skymp/tree/43eedb568e72d3ea2f04b946b7cf14cbd1139750/skyrim-platform/tools/system_polyfill

That commit is upstream's, the parent of `ceba28bc`. It is an ancestor of the
recorded commit, so it is in the history of the branch above, and the clone
here showed `origin/thornswood/engine-changes` containing it on 24 September.
The licence text is `skyrim-platform/LICENSE` in the same tree.

The rest of that mod, and all of 1.0.1, is CEF, Chromium, ANGLE, ICU and
Node, under permissive licences that ask for no source offer, and Microsoft's
compiler. The mod's README gives the source of CEF (https://github.com/chromiumembedded/cef),
Chromium (https://chromium.googlesource.com/chromium/src) and Node
(https://github.com/nodejs/node).

The fork says it is modified (GPL and AGPL section 5(a)): its README on
`thornswood/engine-changes` opens with a dated notice that the branch is
SkyMP as changed by Thornswood since 17 September 2026, with a link to every
change since upstream's `2849e676` (#421).

The offer is also made where the server is used (AGPL section 13), not only
where files are handed out (#421). The launcher's sidebar has Source code
under its version lines, which opens the fork at the commit the launcher's
own `client-build.json` names (`ClientRuntime.SourceUrl`), and the game's
help panel says under Getting help where the source is.
`launcher\tests\test-421-source-offer-ui.js` holds both.

The directions reach people in four places. The installer carries
`SOURCE CODE.txt`, which Build-SetupFiles.ps1 writes from the two build
records and the launcher's install (`launcher\app\InstallSteps.cs`) copies
into the install folder (entry 170).
The public credits page has them under "Source code", at
https://thornswood.net/credits#source, which the download page links beside
the installer (entry 170). `tests\test-source-offer.ps1` holds both to the
records. The update feed's own downloads carry them too: the client runtime
zip has a `README.txt` and every pack that carries a SkyMP file has a
`SOURCE CODE.txt`, each naming the recorded commit and the files it carries,
with the GPL and AGPL texts beside it (Source-Notice.ps1, written by
Publish-Update.ps1 from `records\client-build.json`). And the Thornswood
Client Runtime's own README, installed as
`Data\Docs\Thornswood Client Runtime\README.txt`, names the fork, its branch,
upstream SkyMP and https://thornswood.net/credits#source. It names no commit,
and since 1.0.1 it needs none: nothing in that version is built from the
fork.

The GPL and AGPL texts go with the files they cover. The installer hands
`GPL-3.0.txt` and `AGPL-3.0.txt` into the install folder beside
`SOURCE CODE.txt`, and with them the licence texts of every library inside
the launcher or shipped with it: the three voice libraries, NLayer, the
voice's HRTF code and data, .NET,
Avalonia, SkiaSharp and HarfBuzzSharp with Skia's and HarfBuzz's notices,
ANGLE, MicroCom, Tmds.DBus and Velopack with its Rust crates (the Velopack
package carries them from `installer\licences`, Build-SetupFiles.ps1; the
install in the launcher's first start copies them,
`InstallSteps.LicenceFiles`; Uninstall removes them). The update
feed's client runtime zip and every pack that carries a SkyMP file hand the
GPL and AGPL texts with a note naming the recorded commit (Source-Notice.ps1).
Updates stopped going to GitHub release pages on 28 September (#907) and
came back to this repository's Releases with Velopack (#4825), whose notes
point at https://thornswood.net/credits#source. Version 1.0.0 of the Client Runtime
also installs
`Data\Docs\Thornswood Client Runtime\licences\SkyrimPlatform-LICENSE.txt`
beside its `___systemPolyfill.js`.

## What is still missing

- The packs and the installer published up to 27 October 2026 carry the 39
  behavior files and the four women's body meshes, which nothing then let
  Thornswood hand on ("Built here from other people's work: behaviors and
  bodies"; CBBE's terms disallow distribution without permission). From
  #3715 the launcher made them on each computer; the installer on
  thornswood.net carried them until the first main release after #3715
  replaced it. Since 14 Dec 2026 every pack carries them again, on the
  authors' word and Patrick's decision (#4571).
- The authors' yes for the bodies and outfits (CBBE, CBBE 3BA, Common Clothes
  and Armors, Immersive Armours) is not written down yet. Patrick keeps their
  messages; `records\asset-provenance.json` cites them once he says where.
- The client record (`595d2997`) was measured before #3751, so
  `records\client-licences.json` has no `libraries`, and the notices of
  npm-eventemitter3-5.0.1, papyrus-vm, tilted and viet ("The other
  code inside the client files") do not go with the client files yet. The
  fork's build measures them from fork #124 on, and New-ClientLicenceRecord.ps1
  refuses a build that did not, so the first engine pin recorded from a fork
  commit that has #124 brings them.
- Main's older build.js, and packs already on the feeds that carry the
  fork's build.js, were made before #3751 and carry no text of the npm
  packages inside them. The next pack that carries build.js, and every
  installer from now on that carries the recorded build, do.
- Main's releases up to `20261017-205912` carried the older build.js, with no
  recorded source commit; from `20261027-032719` they carry the fork's own
  (#2754).
- The Bankir-Retro and icomoon fonts shipped with no licence found in main's
  releases up to `20261031-144725`; the fork's build has neither since fork
  pull request 41, main's `20261031-201816` was the first release without
  them, and every pack deletes both from installs. The
  37 Daedric Online menu
  files do not: they are removed and deleted from installs (#1318), and so
  are the two pictures in `Images` and the ChainLink, NoticeIcon and
  VoiceIcon sprite fonts (#2177), and the Futura PT and DIN Pro faces, as the
  four ttf files in main's older build.js and as `DIN-Pro-bold.spritefont` and
  `Futura.spritefont` (#1317).
- `Data\Interface\startmenu.swf` is Bethesda's file, edited, and the notice
  board and drop box meshes are built from Bethesda's ("Bethesda's own files,
  made on each machine"). Bethesda's terms for mods were read on 19 October
  and grant no right to hand any of the three on, so since #2827 none ships:
  the launcher makes them from each person's own game.

## Concentus licence

The text of `LICENSE` in Concentus 2.2.3, as the package carries it (the same
file as in https://github.com/lostromb/concentus at commit `9edc8dcd`).

```
Copyright (c) by various holding parties, including (but not limited to): 
Skype Limited, Xiph.Org Foundation, CSIRO, Microsoft Corporation,
Jean-Marc Valin, Gregory Maxwell, Mark Borgerding, Timothy B. Terriberry,
Logan Stromberg. All rights are reserved by their respective holders.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

* Neither the name of Internet Society, IETF or IETF Trust, nor the
   names of specific contributors, may be used to endorse or promote
   products derived from this software without specific prior written
   permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.


This repository and its redistributable packages contain independently compiled
versions of the Opus C reference library, which is maintained by Xiph.org and the
Opus open-source contributors. The source code for these libraries is freely available
at https://gitlab.xiph.org/xiph/opus/-/tags/v1.5.2, and all binaries are being
redistributed to you under the same terms of the general Opus license dictated above.
```

## SharpSRTP licence

The text of `LICENSE` in https://github.com/jimm98y/SharpSRTP at commit
`342c74c9`, the commit SharpSRTP 0.7.0's nuspec names.

```
MIT License

Copyright (c) 2025 Lukas Volf

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## SharpDTLS licence

The text of `LICENSE` in https://github.com/jimm98y/SharpDTLS at commit
`d99c5bf7`, the commit SharpDTLS 0.1.0's nuspec names.

```text
MIT License

Copyright (c) 2026 Lukas Volf

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## BouncyCastle licence

The text of `LICENSE.md` in BouncyCastle.Cryptography 2.7.0, as the package
carries it.

```
MIT License (https://opensource.org/licenses/MIT)

Copyright (c) 2000-2026 The Legion of the Bouncy Castle Inc. (https://www.bouncycastle.org).
Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction,
including without limitation the rights to use, copy, modify, merge, publish, distribute,
sub license, and/or sell copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions: The above copyright notice and this
permission notice shall be included in all copies or substantial portions of the Software.

**THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT
OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.**
```

## NLayer licence

The text of `LICENSE` in https://github.com/naudio/NLayer at commit `cdd16ea2`.

```
MIT License

Copyright (c) 2018 Mark Heath, Andrew Ward & Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Chromium HRTF licence

The notices of the Chromium files the launcher's HRTF panner is ported from,
at Chromium commit `dd2ed7a2`. `hrtf_panner.cc` and `delay.cc`:

```
Copyright (C) 2010, Google Inc. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:
1.  Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer.
2.  Redistributions in binary form must reproduce the above copyright
   notice, this list of conditions and the following disclaimer in the
   documentation and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY APPLE INC. AND ITS CONTRIBUTORS ``AS IS'' AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED. IN NO EVENT SHALL APPLE INC. OR ITS CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT
LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY
OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH
DAMAGE.
```

`hrtf_elevation.cc`, `hrtf_kernel.cc`, `hrtf_database.cc`, `fft_frame.cc` and
`fft_convolver.cc`:

```
Copyright (C) 2010 Google Inc. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:

1.  Redistributions of source code must retain the above copyright
    notice, this list of conditions and the following disclaimer.
2.  Redistributions in binary form must reproduce the above copyright
    notice, this list of conditions and the following disclaimer in the
    documentation and/or other materials provided with the distribution.
3.  Neither the name of Apple Computer, Inc. ("Apple") nor the names of
    its contributors may be used to endorse or promote products derived
    from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY APPLE AND ITS CONTRIBUTORS "AS IS" AND ANY
EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL APPLE OR ITS CONTRIBUTORS BE LIABLE FOR ANY
DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND
ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF
THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

`media/base/sinc_resampler.cc`, `rustfft_ffi.rs` and `panner_handler.cc`, under
Chromium's `LICENSE` at that commit:

```
// Copyright 2015 The Chromium Authors
//
// Redistribution and use in source and binary forms, with or without
// modification, are permitted provided that the following conditions are
// met:
//
//    * Redistributions of source code must retain the above copyright
// notice, this list of conditions and the following disclaimer.
//    * Redistributions in binary form must reproduce the above
// copyright notice, this list of conditions and the following disclaimer
// in the documentation and/or other materials provided with the
// distribution.
//    * Neither the name of Google LLC nor the names of its
// contributors may be used to endorse or promote products derived from
// this software without specific prior written permission.
//
// THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
// "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
// LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
// A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
// OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
// SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
// LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
// DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
// THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
// (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
// OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## IRCAM Listen HRTF terms

What Firefox's copy of the impulse responses says of them
(`dom/media/webaudio/blink/IRC_Composite_C_R0195-incl.cpp`):

```
"The sample data in the arrays here was derived for Webkit by Chris Rogers
through averaging of impulse responses from the IRCAM Listen HRTF
Database. The responses here are half the length of the Listen responses.
This sample data has been granted to the Public Domain."
```

The IRCAM Listen HRTF Database's terms, as the Ambisonic Toolkit's licensing
notes quote them (IRCAM's own page could not be reached on 1 November 2026):

```
"Copyright (c) 2002 IRCAM (Institut de Recherche et Coordination
Acoustique/Musique). All Rights Reserved"

"Use of Materials: The Listen database is public and available for any
use. We would however appreciate an acknowledgment of the database
somewhere in the description of your work (e.g. paper) or in your
development."
```

## .NET licence

The text of `LICENSE.TXT` in Microsoft.NETCore.App.Runtime.NativeAOT.win-x64 10.0.16, unchanged from 10.0.15, as the package carries it; the other .NET packages above name the same licence.

```
The MIT License (MIT)

Copyright (c) .NET Foundation and Contributors

All rights reserved.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Avalonia licence

The text of `licence.md` in https://github.com/AvaloniaUI/Avalonia at commit `f82550b9`, the commit every Avalonia 12.2.1 package names.

```
The MIT License (MIT)

Copyright (c) AvaloniaUI OÜ
All Rights Reserved

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## SkiaSharp and HarfBuzzSharp licence

The text of `LICENSE.txt` in SkiaSharp 3.119.4, as the package carries it; HarfBuzzSharp 8.3.1.3 and the two native packages carry the same file.

```
Copyright (c) 2015-2016 Xamarin, Inc.
Copyright (c) 2017-2018 Microsoft Corporation.

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR 
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## Skia licence

Skia's notice as `THIRD-PARTY-NOTICES.txt` in SkiaSharp.NativeAssets.Win32 3.119.4 gives it.

```
// Copyright (c) 2011 Google Inc. All rights reserved.
//
// Redistribution and use in source and binary forms, with or without
// modification, are permitted provided that the following conditions are
// met:
//
//    * Redistributions of source code must retain the above copyright
// notice, this list of conditions and the following disclaimer.
//    * Redistributions in binary form must reproduce the above
// copyright notice, this list of conditions and the following disclaimer
// in the documentation and/or other materials provided with the
// distribution.
//    * Neither the name of Google Inc. nor the names of its
// contributors may be used to endorse or promote products derived from
// this software without specific prior written permission.
//
// THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
// "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
// LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
// A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
// OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
// SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
// LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
// DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
// THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
// (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
// OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## HarfBuzz licence

HarfBuzz's notice as `THIRD-PARTY-NOTICES.txt` in HarfBuzzSharp.NativeAssets.Win32 8.3.1.3 gives it.

```
HarfBuzz is licensed under the so-called "Old MIT" license.  Details follow.
For parts of HarfBuzz that are licensed under different licenses see individual
files names COPYING in subdirectories where applicable.

Copyright © 2010,2011,2012  Google, Inc.
Copyright © 2012  Mozilla Foundation
Copyright © 2011  Codethink Limited
Copyright © 2008,2010  Nokia Corporation and/or its subsidiary(-ies)
Copyright © 2009  Keith Stribley
Copyright © 2009  Martin Hosken and SIL International
Copyright © 2007  Chris Wilson
Copyright © 2006  Behdad Esfahbod
Copyright © 2005  David Turner
Copyright © 2004,2007,2008,2009,2010  Red Hat, Inc.
Copyright © 1998-2004  David Turner and Werner Lemberg

For full copyright notices consult the individual files in the package.


Permission is hereby granted, without written agreement and without
license or royalty fees, to use, copy, modify, and distribute this
software and its documentation for any purpose, provided that the
above copyright notice and the following two paragraphs appear in
all copies of this software.

IN NO EVENT SHALL THE COPYRIGHT HOLDER BE LIABLE TO ANY PARTY FOR
DIRECT, INDIRECT, SPECIAL, INCIDENTAL, OR CONSEQUENTIAL DAMAGES
ARISING OUT OF THE USE OF THIS SOFTWARE AND ITS DOCUMENTATION, EVEN
IF THE COPYRIGHT HOLDER HAS BEEN ADVISED OF THE POSSIBILITY OF SUCH
DAMAGE.

THE COPYRIGHT HOLDER SPECIFICALLY DISCLAIMS ANY WARRANTIES, INCLUDING,
BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS FOR A PARTICULAR PURPOSE.  THE SOFTWARE PROVIDED HEREUNDER IS
ON AN "AS IS" BASIS, AND THE COPYRIGHT HOLDER HAS NO OBLIGATION TO
PROVIDE MAINTENANCE, SUPPORT, UPDATES, ENHANCEMENTS, OR MODIFICATIONS.
```

## ANGLE licence

The text of `LICENSE` in Avalonia.Angle.Windows.Natives 2.1.27548.20260419, as the package carries it.

```
// Copyright 2018 The ANGLE Project Authors.
// All rights reserved.
//
// Redistribution and use in source and binary forms, with or without
// modification, are permitted provided that the following conditions
// are met:
//
//     Redistributions of source code must retain the above copyright
//     notice, this list of conditions and the following disclaimer.
//
//     Redistributions in binary form must reproduce the above
//     copyright notice, this list of conditions and the following
//     disclaimer in the documentation and/or other materials provided
//     with the distribution.
//
//     Neither the name of TransGaming Inc., Google Inc., 3DLabs Inc.
//     Ltd., nor the names of their contributors may be used to endorse
//     or promote products derived from this software without specific
//     prior written permission.
//
// THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
// "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
// LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS
// FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE
// COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT,
// INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING,
// BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
// LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
// CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT
// LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN
// ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
// POSSIBILITY OF SUCH DAMAGE.
```

## Velopack licence

The text of `LICENSE` in https://github.com/velopack/velopack at commit `92d6a1c9`, the commit Velopack 1.2.161's nuspec names.

```
Copyright © 2021 Caelan Sayler
Copyright © 2024 Velopack Ltd.

Permission is hereby granted,  free of charge,  to any person obtaining a
copy of this software and associated documentation files (the "Software"),
to deal in the Software without restriction, including without limitation
the rights to  use, copy, modify, merge, publish, distribute, sublicense,
and/or sell copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
DEALINGS IN THE SOFTWARE.
```

## MicroCom licence

The text of `LICENSE` in https://github.com/kekekeks/MicroCom at commit `cd2fa3c8`, the commit MicroCom.Runtime 0.11.7's nuspec names.

```
MIT License

Copyright (c) 2021 Nikita Tsukanov

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## libwebp licence

The texts of `COPYING` and `PATENTS` in Google's libwebp 1.6.0 release
(`libwebp-1.6.0.tar.gz`, sha256
`e4ab7009bf0629fd11982d4c2aa83964cf244cffba7347ecd39019a9e38c4564`), which the
site's WebP decoder is built on (#9101).

```
Copyright (c) 2010, Google Inc. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

  * Redistributions of source code must retain the above copyright
    notice, this list of conditions and the following disclaimer.

  * Redistributions in binary form must reproduce the above copyright
    notice, this list of conditions and the following disclaimer in
    the documentation and/or other materials provided with the
    distribution.

  * Neither the name of Google nor the names of its contributors may
    be used to endorse or promote products derived from this software
    without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

```
Additional IP Rights Grant (Patents)
------------------------------------

"These implementations" means the copyrightable works that implement the WebM
codecs distributed by Google as part of the WebM Project.

Google hereby grants to you a perpetual, worldwide, non-exclusive, no-charge,
royalty-free, irrevocable (except as stated in this section) patent license to
make, have made, use, offer to sell, sell, import, transfer, and otherwise
run, modify and propagate the contents of these implementations of WebM, where
such license applies only to those patent claims, both currently owned by
Google and acquired in the future, licensable by Google that are necessarily
infringed by these implementations of WebM. This grant does not include claims
that would be infringed only as a consequence of further modification of these
implementations. If you or your agent or exclusive licensee institute or order
or agree to the institution of patent litigation or any other patent
enforcement activity against any entity (including a cross-claim or
counterclaim in a lawsuit) alleging that any of these implementations of WebM
or any code incorporated within any of these implementations of WebM
constitute direct or contributory patent infringement, or inducement of
patent infringement, then any patent rights granted to you under this License
for these implementations of WebM shall terminate as of the date such
litigation is filed.
```

## Pion native Windows relay, operator-only

The operator-only Windows relay builds official Pion TURN v5.1.3 (MIT), source `f00fda475f1eb3eaa20daac3cd1c0f6a101b9db8`, with the SHA256-pinned official Go toolchain. Supplier source/module checksum pins are in `records/turn/pion-windows.json`; the transitive modules and their checksum-database hashes are locked in `tools/turn-relay/go.mod` and `go.sum`. Pion modules use MIT licences; Go and golang.org/x modules use BSD-3-Clause. Source/module licence files remain in the retained module cache and must accompany any separate redistribution. This package is not a launcher, mod or game dependency and contains no coturn/OpenSSL/DB/admin runtime. See [Windows TURN operations](docs/WINDOWS-TURN.md) for the narrowly permitted network mode and measured capacity/acceptance limits.
