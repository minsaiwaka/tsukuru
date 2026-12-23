"""Run installed XP / VX Ace editors on a private Windows desktop."""

import os
import re
import subprocess
import tempfile
import time
import uuid
import zlib
from contextlib import suppress
from pathlib import Path

import psutil

from .player import PROFILES, clean_env, copy_tree, install
from .store import ROOT, check, sha


def editor_task(version, root, nonce=None):
    check(
        os.name == "nt" and version in ("XP", "VXAce"), "需要 Windows 版 XP 或 VX Ace。"
    )
    import pywintypes
    import win32con
    import win32gui as gui
    import win32process as proc
    import win32service

    home = install(version)
    exe = home / PROFILES[version][1]
    xp = version == "XP"
    check(exe.is_file(), "未找到编辑器。")
    marker = root / ("Game.rxproj" if xp else "Game.rvproj2")
    check(
        marker.is_file() if nonce else (not root.exists() and root.parent.is_dir()),
        "工程路径无效。",
    )
    name = "Tsukuru" + uuid.uuid4().hex
    desk = win32service.CreateDesktop(name, 0, win32con.MAXIMUM_ALLOWED, None)
    si = proc.STARTUPINFO()
    si.lpDesktop = name
    process = child = frame = None
    try:
        args = [str(exe)] + ([str(marker)] if nonce else [])
        h, t, pid, _ = proc.CreateProcess(
            str(exe),
            subprocess.list2cmdline(args),
            None,
            None,
            False,
            0,
            clean_env(),
            str(root if nonce else home),
            si,
        )
        process = psutil.Process(pid)

        def wait(fn, limit=20):
            end = time.monotonic() + limit
            while time.monotonic() < end:
                check(process.is_running(), "编辑器已退出。")
                if result := fn():
                    return result
                time.sleep(0.2)
            raise ValueError("等待编辑器超时。")

        def windows():
            try:
                handles = desk.EnumDesktopWindows()
            except pywintypes.error:
                return
            for handle in handles:
                w = int(handle)
                if (
                    gui.IsWindow(w)
                    and gui.IsWindowVisible(w)
                    and proc.GetWindowThreadProcessId(w)[1] == pid
                ):
                    yield w

        frame = wait(
            lambda: next(
                (
                    w
                    for w in windows()
                    if gui.GetClassName(w).startswith("Afx:")
                    and gui.IsWindowEnabled(w)
                    and gui.GetWindowText(w)
                ),
                None,
            )
        )
        if not nonce:
            gui.PostMessage(frame, 273, 33001 if xp else 6001, 0)

            def dialogue():
                for w in windows():
                    if gui.GetClassName(w) != "#32770":
                        continue
                    edits = []
                    gui.EnumChildWindows(
                        w,
                        lambda hwnd, _: (
                            edits.append(hwnd)
                            if gui.GetClassName(hwnd) == "Edit"
                            else None
                        ),
                        None,
                    )
                    if len(edits) == 3:
                        return w, sorted(edits, key=lambda h: gui.GetWindowRect(h)[1])

            dialog, fields = wait(dialogue)
            values = [root.name, root.name, str(root)]
            for w, v in zip(fields, values):
                gui.SendMessage(w, win32con.WM_SETTEXT, 0, v)
            time.sleep(0.3)

            def read(w):
                buf = gui.PyMakeBuffer(4096)
                n = gui.SendMessage(w, win32con.WM_GETTEXT, 2048, buf)
                return bytes(buf)[: 2 * n].decode("utf-16-le")

            check(
                [read(w) for w in fields] == values and not root.exists(),
                "编辑器目标路径不一致。",
            )
            button = gui.GetDlgItem(dialog, 1)
            check(gui.IsWindowEnabled(button), "无法新建工程。")
            gui.PostMessage(button, 245, 0, 0)
            wait(lambda: marker.is_file() and gui.IsWindowEnabled(frame), 65)
            gui.PostMessage(frame, 273, 0xE103, 0)
            time.sleep(0.6)
            return
        time.sleep(0.6)
        gui.PostMessage(frame, 256, 123, 0x580001)
        gui.PostMessage(frame, 257, 123, 0xC0580001)

        def game():
            return next(
                (
                    c
                    for c in process.children()
                    if Path(c.exe()).resolve() == (root / "Game.exe").resolve()
                ),
                None,
            )

        try:
            child = wait(game, 6)
        except ValueError:
            check(process.is_running(), "编辑器已退出。")
            gui.PostMessage(frame, 273, 65536 + (33601 if xp else 6051), 0)
            child = wait(game)
        receipt = root / f"Tsukuru-{nonce}.log"

        def read_log():
            if not receipt.is_file():
                return
            log = receipt.read_text("utf8")
            check("ERROR " not in log, log[-300:])
            if f"READY {nonce} {child.pid}" in log:
                return log

        log = wait(read_log, 50)
        check(
            re.search(rf"^BOOT {child.pid},[^,]+,true,{nonce}$", log, re.M)
            and "TITLE new_game" in log
            and "MAP " in log,
            "试玩回执不完整。",
        )
        return log, child.pid
    finally:
        if child and child.is_running():
            with suppress(psutil.Error):
                child.terminate()
                child.wait(3)
        if process and process.is_running():
            if frame and gui.IsWindow(frame):
                gui.PostMessage(frame, 16, 0, 0)
            try:
                process.wait(3)
            except psutil.TimeoutExpired:
                with suppress(psutil.Error):
                    process.terminate()
        desk.CloseDesktop()


def rgss_test(p, eid):
    from .rgss import extract, pack, string, unpack

    check(p.legacy and type(eid) is int and 0 <= eid <= 999, "请核对工程和事件编号。")
    if eid:
        p.event(p.start[0], eid)
    xp = p.version == "XP"
    home = install(p.version)
    nonce = uuid.uuid4().hex
    title = "Tsukuru-" + nonce[:12]
    with tempfile.TemporaryDirectory(
        prefix="Tsukuru-RGSS-", ignore_cleanup_errors=True
    ) as folder:
        root = Path(folder) / title
        root.mkdir()
        check(
            not root.resolve().is_relative_to(Path(p.root).resolve()),
            "工程目录不能包含临时目录。",
        )
        for key in ("Data", "Graphics", "Fonts", "Movies", p.marker.name, "Game.ini"):
            src = Path(p.root) / key
            if src.exists():
                copy_tree(src, root / key)
        if p.marker.name != "Game" + p.marker.suffix:
            (root / p.marker.name).rename(root / ("Game" + p.marker.suffix))
        for f, digest in p.files.items():
            check(sha((root / f).read_bytes()) == digest, "文件已变化。")
        for key, data in p.outputs().items():
            (root / key).write_bytes(data)
        for kind in ("BGM", "BGS", "ME", "SE"):
            (root / "Audio" / kind).mkdir(parents=True)
        copy_tree(
            home / ("System" if xp else "Projects") / "Game.exe", root / "Game.exe"
        )
        dll = "RGSS104E.dll" if xp else "RGSS301.dll"
        lib = dll if xp else "System\\" + dll
        copy_tree(home / dll, root / lib)
        ini = root / "Game.ini"
        original = ini.read_text("latin1")
        check(
            re.search(
                r"(?im)^Scripts=Data[\\/]Scripts\.(rxdata|rvdata2)\s*$", original
            ),
            "脚本路径不匹配。",
        )
        ini.write_text(
            re.sub(
                "(?im)^Library=.*",
                lambda _: "Library=" + lib,
                re.sub("(?im)^Title=.*", "Title=" + title, original),
            ),
            "latin1",
        )
        sys = root / "Data" / ("System" + p.suffix)
        data = unpack(sys.read_bytes())
        if not xp:
            data.fields["@game_title"] = string(title)
        if bgm := data.fields.get("@title_bgm"):
            bgm.fields["@name"] = string("", not xp)
        sys.write_bytes(pack(data))
        src = root / "Data" / ("Scripts" + p.suffix)
        scripts = unpack(src.read_bytes())
        index = max(i for i, r in enumerate(scripts) if extract(r[1]) == "Main")
        code = (
            f'module TsukuruPlay\n RUN_ID="{nonce}"\n XP={str(xp).lower()}\n EVENT_ID={eid}\nend\n'
            + (ROOT / "resources/rgss-check.rb").read_text("utf8")
        )
        scripts.insert(
            index,
            [
                max(r[0] for r in scripts) + 1,
                string("Tsukuru verification", not xp),
                string(zlib.compress(code.encode()), False),
            ],
        )
        src.write_bytes(pack(scripts))
        log, pid = editor_task(p.version, root, nonce)
        lines = re.search("DIALOGUE ([a-f0-9]+)", log)
        check(not eid or f"TRIGGER {eid}," in log and lines, "未读取目标对白。")
        return dict(
            verified=True,
            pid=pid,
            mapId=p.start[0],
            eventId=eid,
            dialogue=bytes.fromhex(lines[1]).decode("utf8", "replace") if lines else "",
        )
