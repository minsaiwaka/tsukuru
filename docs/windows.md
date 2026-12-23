# Building Tsukuru on Windows

[README](../README.md) · [Changelog](../CHANGELOG.md) · [Windows x64 preview](https://github.com/minsaiwaka/tsukuru/releases/tag/v0.9.0)

## Run from source

Use 64-bit Python 3.11 or later. The preview was built with Python 3.12. Run these commands from the repository root in PowerShell.

~~~powershell
py -3.12 -m venv .venv
$python = (Resolve-Path .\.venv\Scripts\python.exe).Path
& $python -m pip install -r requirements.txt
& $python .\rma\server.py --demo
~~~

The Python server opens a loopback URL in the browser. Press **Ctrl+C** to stop it. The requirements include Node.js 24 for the engine worker. Pass the project path in place of `--demo` to open your game.

## Build the desktop executable

Install Visual Studio 2022 Build Tools with Roslyn and .NET Framework 4.8 build support. Set `TSUKURU_CSC` to the path of `csc.exe` if the build cannot find the compiler. The desktop app uses the Microsoft Edge WebView2 Runtime.

Copy the official Windows binaries below directly into `desktop/deps/`. Keep the license files in that directory. [build.py](../desktop/build.py) verifies each input against a pinned SHA-256 digest. The browser server can use the Node.js wheel. The desktop build uses the official Windows executable.

| Package | Files |
| --- | --- |
| [Node.js 24.14.1 Windows x64](https://nodejs.org/dist/v24.14.1/) | `node.exe` from the Windows distribution or the matching installation in `%ProgramFiles%\nodejs` |
| [Microsoft.Web.WebView2 1.0.3537.50](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3537.50) | `lib/net462/Microsoft.Web.WebView2.Core.dll` and `lib/net462/Microsoft.Web.WebView2.WinForms.dll` |
| Same WebView2 package | `runtimes/win-x64/native/WebView2Loader.dll` |

~~~powershell
& $python -m pip install pyinstaller typing-extensions
& $python -X utf8 .\desktop\build.py
.\desktop\build\Tsukuru.exe
~~~

The build creates a private Python host with PyInstaller, checks JavaScript syntax, compiles the WebView2 shell and bundles the runtime, project tools and licenses. It prints the executable size and SHA-256. The launcher extracts the app to `%LOCALAPPDATA%\Tsukuru`. The optional `desktop/install.ps1` adds a shortcut to the current user's Startup folder.

For media conversion, install FFmpeg on PATH or set `TSUKURU_FFMPEG` to the executable. The release uses external FFmpeg. For a local build with `--with-ffmpeg`, supply the matching `ffmpeg.exe` listed in [Components.txt](../desktop/deps/Components.txt).

## Run tests

Use Node.js 24 on PATH. The complete media suite also uses FFmpeg. Set `TSUKURU_PYTHON` to the virtual environment's interpreter for Node tests that launch the server.

~~~powershell
$env:TSUKURU_PYTHON = $python
& $python -X utf8 -m unittest discover -s rma/test -v
node --test rma/test/*.test.mjs
node continuity-sim.mjs
~~~

The browser test uses Google Chrome. The desktop test needs a completed build, WebView2 and a Windows desktop session. Both create disposable accounts.

~~~powershell
& $python -m pip install playwright psutil
& $python -X utf8 rma/test/web.py
& $python -X utf8 desktop/qa.py
~~~

The [new-project test](../desktop/world-ui.py) needs an installed copy of MV and its NewData template. For a live quest test, save pending edits in MV, start the editor from Tsukuru and request a run from New Game. Check the active event page, observed state changes and stopping point in the report. See [XP and VX Ace](rgss.md) for the F12 checks.
