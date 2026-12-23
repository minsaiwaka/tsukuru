"""Freeze the native Windows app from an isolated Python environment."""

import os
import shutil
import subprocess
import sys
from importlib import metadata
from pathlib import Path

from PIL import Image
from PySide6.QtGui import QIcon
from PySide6.QtSvg import QSvgRenderer
from PySide6.QtWidgets import QApplication

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "rma"))
from tsukuru import __version__


def build():
    if os.name != "nt" or sys.maxsize <= 2**32:
        raise SystemExit("Use Windows with 64-bit Python.")
    out = ROOT / "desktop/build/native"
    out.mkdir(parents=True, exist_ok=True)
    lic = out / "licenses"
    lic.mkdir(exist_ok=True)
    shutil.copyfile(Path(sys.base_prefix) / "LICENSE.txt", lic / "Python.txt")
    for pkg in metadata.distributions():
        name = pkg.metadata["Name"]
        if name.lower() in ["pip", "setuptools", "wheel"]:
            continue
        for f in pkg.files or []:
            if (
                ".dist-info/" in str(f)
                and f.name.lower().startswith(("license", "copying", "notice"))
                and "Commercial" not in f.name
            ):
                shutil.copyfile(pkg.locate_file(f), lic / (name + "-" + f.name))
    _app = QApplication([])
    src = ROOT / "rma/resources/Tsukuru.svg"
    assert QSvgRenderer(str(src)).isValid()
    assert QIcon(str(src)).pixmap(256).save(str(out / "icon.png"))
    Image.open(out / "icon.png").save(
        out / "app.ico", sizes=[(n, n) for n in (16, 24, 32, 48, 64, 128, 256)]
    )
    version = tuple(map(int, __version__.split("."))) + (0,)
    fields = dict(
        ProductName="Tsukuru",
        FileDescription="Tsukuru | RPG Maker",
        FileVersion=__version__,
        ProductVersion=__version__,
        OriginalFilename="Tsukuru.exe",
    )
    values = ",".join(f"StringStruct({k!r},{v!r})" for k, v in fields.items())
    vf = out / "version.txt"
    vf.write_text(
        f"VSVersionInfo(ffi=FixedFileInfo(filevers={version},prodvers={version},mask=63,flags=2,OS=262148,fileType=1,subtype=0,date=(0,0)),kids=[StringFileInfo([StringTable('040904B0',[{values}])]),VarFileInfo([VarStruct('Translation',[1033,1200])])])",
        "utf8",
    )
    command = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--windowed",
        "--clean",
        "--onefile",
        "--noconfirm",
        "--noupx",
        "--name",
        "Tsukuru",
        "--specpath",
        str(out),
        "--distpath",
        str(out),
        "--workpath",
        str(out / "work"),
        "--icon",
        str(out / "app.ico"),
        "--version-file",
        str(vf),
        "--paths",
        str(ROOT / "rma"),
        "--hidden-import",
        "PySide6.QtSvg",
        "--exclude-module",
        "tkinter",
    ]
    for key in ("resources", "skills", "vendor", "SYSTEM.md", "THIRD_PARTY_NOTICES.md"):
        source = ROOT / "rma" / key
        command += ["--add-data", str(source) + ":" + (key if source.is_dir() else ".")]
    command += ["--add-data", str(lic) + ":licenses", str(ROOT / "desktop/entry.py")]
    subprocess.run(command, cwd=ROOT, check=True)
    print(out / "Tsukuru.exe")


if __name__ == "__main__":
    build()
