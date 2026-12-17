# Building Tsukuru on Windows

[Back to the README](../README.md) · [Changelog](../CHANGELOG.md)

For the browser UI, run `node .\rma\server.mjs --demo` from the repository root. The steps below are for the standalone Windows x64 desktop app.

## Build inputs

Use Python 3.11 or newer, Visual Studio 2022 Build Tools with Roslyn and .NET Framework 4.8 build support. Set `TSUKURU_CSC` to the path of `csc.exe` if the build cannot find your compiler. Running the app requires the WebView2 Runtime.

Place the following files in `desktop/deps/`. The [component list](../desktop/deps/Components.txt) records the upstream packages. [build.py](../desktop/build.py) verifies SHA-256 hashes before compiling.

| Package | Files to copy |
| --- | --- |
| Node.js 24.14.1, Windows x64 | `node.exe` |
| Microsoft.Web.WebView2 1.0.3537.50 | `lib/net462/Microsoft.Web.WebView2.Core.dll` and `lib/net462/Microsoft.Web.WebView2.WinForms.dll` |
| Same WebView2 package | `runtimes/win-x64/native/WebView2Loader.dll` |
| FFmpeg 2025-03-31-git-35c091f4b7-full_build from gyan.dev | `ffmpeg.exe` |

Copy the files directly into the directory. Keep the license files already there. If you use a different build, check the version, file origin and license before updating the pinned digest.

~~~powershell
python.exe -X utf8 .\desktop\build.py
.\desktop\build\Tsukuru.exe
~~~

The build generates the icon from the SVG, checks the JavaScript files and bundles the runtime. It runs offline once the inputs are available. The optional `desktop/install.ps1` script installs the executable under the current Windows user and adds a shortcut to the Startup folder.

## Checks

Run from the repository root with Node.js and FFmpeg on PATH.

~~~powershell
node --test rma/test/*.test.mjs
node continuity-sim.mjs
~~~

The browser test uses Python Playwright and Chrome. The desktop test also needs psutil and a completed build. Both use temporary accounts.

~~~powershell
python.exe -X utf8 rma/test/web.py
python.exe -X utf8 desktop/qa.py
~~~

The [new-project test](../desktop/world-ui.py) needs an installed copy of MV and its NewData template. For a live quest test, start the editor from Tsukuru and request a run from New Game. Save any pending edits in MV beforehand. A report should identify the event page, observed state changes and where the run stopped.

## Account recovery

Keep the recovery code from account creation. Close Tsukuru and run `rma\config\reset.cmd` in a source checkout or `%LOCALAPPDATA%\Tsukuru\config\reset.cmd` after launching the desktop build. The script asks for the account ID and recovery code. Save the replacement code after resetting the password.
