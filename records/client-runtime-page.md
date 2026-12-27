# Thornswood Client Runtime

THIS MOD IS NOT MADE, GUARANTEED OR SUPPORTED BY ZENIMAX OR ITS AFFILIATES.

The Chromium Embedded Framework and Node.js runtime loaded in game by the Thornswood client, a fork of SkyMP and Skyrim Platform. The Thornswood collection installs it into `Data\Platform\Distribution`. It does nothing on its own.

## What is in it

Version 1.0.1, Nexus file 823485, contains these unmodified upstream runtime files:

- Chromium Embedded Framework 108.4.13+ga98cd4c and Chromium 108.0.5359.125: `libcef.dll`, `chrome_elf.dll`, `snapshot_blob.bin`, `v8_context_snapshot.bin`, `chrome_100_percent.pak`, `chrome_200_percent.pak`, `resources.pak`, and 55 locale files (`*.pak`).
- ICU 71 (`icudt71l`): `icudtl.dat`.
- ANGLE 2.1.19724: `libEGL.dll` and `libGLESv2.dll`.
- Node.js 23.2.0: `libnode.dll`.
- Microsoft Direct3D HLSL Compiler for Redistribution 10.0.20348.1: `d3dcompiler_47.dll`.

The fork-built `SkyrimPlatformImpl.dll` and `SkyrimPlatformCEF.exe.hidden` come with the Thornswood launcher, not this download.

## Credits and licences

The upstream terms govern reuse. The download includes a README and five licence texts under `Data\Docs\Thornswood Client Runtime`:

- Chromium Embedded Framework (Marshall A. Greenblatt and the CEF authors) and Chromium (The Chromium Authors): BSD-3-Clause, in `CEF-LICENSE.txt` and `Chromium-LICENSE.txt`.
- ICU (Unicode, Inc.): ICU 71's Unicode licence, in `ICU-LICENSE.txt`.
- ANGLE (The Chromium Authors and Google): BSD-3-Clause, in `ANGLE-LICENSE.txt`.
- Node.js (Node.js contributors): MIT and the licences of its bundled libraries, in `Node-LICENSE.txt`.

`d3dcompiler_47.dll` remains Microsoft's property. The unmodified compiler is distributed with the Thornswood client under the Windows SDK's terms for Distributable Code. See [Microsoft's Windows SDK redistributable list](https://learn.microsoft.com/en-us/legal/windows-sdk/redist). No Microsoft licence text is included in the archive; its README states the terms for this file.

## Source code

- [Thornswood's SkyMP and Skyrim Platform fork](https://github.com/ThornswoodRP/skymp/tree/thornswood/engine-changes) and [upstream SkyMP](https://github.com/skyrim-multiplayer/skymp).
- [Chromium Embedded Framework](https://github.com/chromiumembedded/cef) and [Node.js](https://github.com/nodejs/node).
