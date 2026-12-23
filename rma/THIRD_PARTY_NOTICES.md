# Third-party notices

The application includes code or reference material under the following licenses. The full licenses are distributed in vendor.

| Component | License |
|---|---|
| [CowAgent](https://github.com/zhayujie/CowAgent) | [MIT](vendor/CowAgent-LICENSE.txt) |
| [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) | [MIT](vendor/DeepSeek-LICENSE.txt) |
| [Pi](https://github.com/earendil-works/pi) | [MIT](vendor/Pi-LICENSE.txt) |
| [RPG Maker MV MCP](https://github.com/Xerolo44/RPG-Maker-MV-MCP) | [MIT](vendor/MV-MCP-LICENSE.txt) |
| [MV CoreScript](https://github.com/rpgtkoolmv/corescript) | [MIT](vendor/MV-Core-LICENSE.txt) |
| [RPG Maker Agent Skills](https://github.com/nightquill/rpgmaker-agent-skills) | [MIT](vendor/nightquill-LICENSE.txt) |

The Windows build uses CPython, aiohttp, cryptography, Pillow, pywin32, psutil, PyInstaller and their dependencies. The embedded licenses directory contains distribution notices.

Qt, PySide6 Essentials and Shiboken use the GNU Lesser General Public License version 3. See [LGPLv3](vendor/lgpl-3.0.txt), [GPLv3](vendor/gpl-3.0.txt) and [component notices](https://doc.qt.io/qtforpython-6/licenses.html). The v0.10.1 Windows build uses unmodified 6.12.1 packages. [Qt sources](https://download.qt.io/archive/qt/6.12/6.12.1/single/) and [Qt for Python sources](https://download.qt.io/official_releases/QtForPython/pyside6/) are available from Qt. For a replacement library, install the compatible wheel in the Python environment and run `python desktop/build.py`. Modification and reverse engineering for debugging those modifications are permitted.
