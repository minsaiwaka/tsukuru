"""Launch disposable local RPG Maker copies. Verify revision, command and event receipts."""

import asyncio
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
import uuid
from pathlib import Path

from .project import exists_link
from .routes import Grid, route
from .store import ROOT, atomic, check, child, dump, now, sha

PROFILES = {
    "MV": ("RPG Maker MV", "RPGMV.exe"),
    "XP": ("RPGXP", "RPGXP.exe"),
    "VXAce": ("RPGVXAce", "RPGVXAce.exe"),
    "MZ": ("RPG Maker MZ", "RPGMZ.exe"),
}


def install(version):
    folder, exe = PROFILES[version]
    override = os.environ.get(
        "RMA_MV_HOME" if version == "MV" else "TSUKURU_" + version.upper() + "_HOME"
    )
    if override:
        return Path(override)
    steam = (
        Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Steam"
    )
    roots = [steam]
    try:
        vdf = (steam / "steamapps/libraryfolders.vdf").read_text("utf8")
        roots.extend(
            Path(s.replace("\\\\", "\\"))
            for s in re.findall(r'"path"\s+"([^"]+)"', vdf)
        )
    except OSError:
        pass
    dirs = [p / "steamapps/common" / folder for p in roots]
    return next(
        (p for p in dirs if (p / exe).is_file()),
        next((p for p in dirs if (p / "nwjs-win-test/game.exe").is_file()), dirs[0]),
    )


def runtime():
    return Path(
        os.environ.get("RMA_MV_RUNTIME") or install("MV") / "nwjs-win-test/game.exe"
    )


def clean_env():
    return {
        k: v
        for k, v in os.environ.items()
        if not re.search(
            "SECRET|TOKEN|KEY|PASS|COOKIE|CRED|NODE_|PYTHON|^_PYI", k, re.I
        )
    }


def copy_tree(src, dest):
    check(not exists_link(src), "试玩副本不接受链接。")
    if src.is_file():
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dest)
    else:
        dest.mkdir(parents=True, exist_ok=True)
        for f in src.iterdir():
            copy_tree(f, dest / f.name)


def stock(folder):
    home = install("MV") / "NewData"
    check((home / "data/System.json").exists(), "请设置 RMA_MV_HOME。")
    check(not folder.exists() and folder.parent.is_dir(), "请选择新的工程文件夹。")
    check(
        not folder.resolve().is_relative_to(home.resolve()), "请选择模板之外的文件夹。"
    )
    copy_tree(home, folder)
    if not list(folder.glob("*.rpgproject")):
        (folder / "Game.rpgproject").write_text("RPGMV 1.6.1", "ascii")
    (folder / ".tsukuru-template").write_text("MV", "ascii")
    return str(folder)


def variables_match(s, expected):
    """Use zero only for a known numeric slot in a complete sparse snapshot."""
    return isinstance(expected, dict) and all(
        str(i).isascii()
        and str(i).isdecimal()
        and len(str(i)) <= 8
        and 0 < int(i) <= s.get("variableCount", 0)
        and int(i) not in s.get("nonNumeric", [])
        and type(v) in (int, float)
        and s["variables"].get(str(int(i)), 0) == v
        for i, v in expected.items()
    )


class Player:
    def __init__(self):
        self.process = None
        self.tmp = None
        self.rev = None

    def detect(self):
        return dict(
            runtime=runtime().is_file(),
            editor=(install("MV") / "RPGMV.exe").is_file(),
            legacy=[
                v for v in ("XP", "VXAce") if (install(v) / PROFILES[v][1]).is_file()
            ],
        )

    async def create(self, folder, version):
        if version == "MV":
            return await asyncio.to_thread(stock, Path(folder))
        from .native import editor_task

        await asyncio.to_thread(editor_task, version, Path(folder))
        return folder

    def state(self):
        if not self.tmp:
            return {}
        try:
            r = json.loads((Path(self.tmp.name) / "state.json").read_bytes())
            if (
                r.get("revision") == self.rev
                and r.get("copy") is True
                and abs(now() - r["timestamp"]) <= 5000
            ):
                return r
        except (OSError, ValueError, KeyError):
            pass
        return {}

    async def wait(self, fn, timeout=30):
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            row = self.state()
            if row.get("error"):
                raise ValueError(row["error"])
            if row and fn(row):
                return row
            await asyncio.sleep(0.12)
        raise ValueError("未收到试玩回执。")

    async def close(self):
        if self.process:
            if self.process.poll() is None:
                with __import__("contextlib").suppress(OSError):
                    atomic(
                        Path(self.tmp.name) / "request.json",
                        dump(
                            dict(
                                id=uuid.uuid4().hex,
                                at=now(),
                                control={"action": "close"},
                            )
                        ).encode(),
                    )
                try:
                    await asyncio.to_thread(self.process.wait, 1.5)
                except subprocess.TimeoutExpired:
                    self.process.terminate()
                    await asyncio.to_thread(self.process.wait, 4)
            self.process = None
        if self.tmp:
            self.tmp.cleanup()
            self.tmp = None

    def prepare(self, p):
        game = Path(self.tmp.name) / "game"
        game.mkdir()
        check(
            not game.resolve().is_relative_to(Path(p.root).resolve()),
            "工程目录不能包含临时目录。",
        )
        for name in [
            "data",
            "js",
            "img",
            "audio",
            "fonts",
            "movies",
            "css",
            "icon",
            "effects",
            "index.html",
            "package.json",
        ]:
            src = child(p.root, name)
            if src.exists():
                copy_tree(src, game / name)
        for name, h in p.files.items():
            check(sha((game / name).read_bytes()) == h, "工程已变化。")
        for rel, data in p.outputs().items():
            if rel.startswith(("data/", "img/")):
                atomic(child(game, rel), data)
        idx = game / "index.html"
        html = idx.read_text("utf-8-sig")
        check("</body>" in html.lower(), "缺少标准 MV 入口。")
        pkg = json.loads((game / "package.json").read_bytes())
        window = pkg.get("window", {})
        (game / "package.json").write_text(
            dump(
                dict(
                    name="TsukuruTest",
                    main="index.html?test",
                    window=dict(
                        show=False,
                        width=window.get("width", 816),
                        height=window.get("height", 624),
                        toolbar=False,
                    ),
                )
            ),
            "utf8",
        )
        script = (
            (ROOT / "resources/mv_playtest.js")
            .read_text("utf8")
            .replace("__LIVE_DIR__", dump(self.tmp.name))
            .replace("__LIVE_COPY__", "true")
            .replace("__REV__", dump(p.rev))
        )
        (game / "tsukuru-bridge.js").write_text(script, "utf8")
        idx.write_text(
            re.sub(
                "</body>",
                '<script src="tsukuru-bridge.js"></script></body>',
                html,
                flags=re.I,
            ),
            "utf8",
        )
        return game

    async def start(self, p):
        check(p.version == "MV" and runtime().is_file(), "需要本机 MV 试玩运行时。")
        await self.close()
        self.tmp = tempfile.TemporaryDirectory(
            prefix="Tsukuru-", ignore_cleanup_errors=True
        )
        self.rev = p.rev
        game = await asyncio.to_thread(self.prepare, p)
        self.process = subprocess.Popen(
            [
                str(runtime()),
                "--user-data-dir=" + str(game.parent / "profile"),
                "--disable-gpu",
                "--disable-renderer-backgrounding",
                "--disable-background-timer-throttling",
                "--mute-audio",
                str(game),
                "test",
            ],
            env=clean_env(),
            cwd=game,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return await self.wait(
            lambda s: s.get("scene") == "Scene_Title" and s.get("controls")
        )

    async def command(self, moves=None, **control):
        check(self.state(), "请先启动试玩副本。")
        ref = uuid.uuid4().hex
        atomic(
            Path(self.tmp.name) / "request.json",
            dump(dict(id=ref, at=now(), moves=moves, control=control or None)).encode(),
        )
        return await self.wait(
            lambda s: (
                s.get("request") == ref and s.get("status") not in ("acting", "moving")
            )
        )

    async def quest(self, p, steps):
        await self.start(p)
        s = await self.command(action="new_game")
        results = []
        for goal in steps:
            check(
                isinstance(goal, dict)
                and set(goal)
                <= set(
                    "mapId eventId page action choices choice expectedGold switchesOn expectedVariables expect outcome".split()
                ),
                "未知的试玩断言。",
            )
            mid = goal["mapId"]
            eid = goal["eventId"]
            check(s.get("mapId") == mid, "先列出前往下一张地图的传送事件。")
            ev = p.event(mid, eid)
            active_pages = {v[0]: v[3] for v in s["events"]}
            page = active_pages.get(eid)
            check(page and page == goal.get("page", page), "目标事件页未生效。")
            state = {
                **p.state(),
                "variables": s["variables"],
                "switches": s["switches"],
            }
            g = Grid(p, mid, state)
            targets = g.approaches(ev, ev["pages"][page - 1])
            before = s.get("gold", 0)
            seq = max((t["seq"] for t in s["trace"]), default=0)
            for attempt in range(3):
                r = route(p, [mid, s["x"], s["y"]], mid, targets, state)
                check(r.get("complete") and len(r["legs"]) <= 1, "角色无法接近事件。")
                moves = r["legs"][0]["moves"] if r["legs"] else []
                if r["action"] in ("bump", "front", "counter"):
                    moves = moves + [r["at"]["d"]]
                for i in range(0, len(moves), 32):
                    s = await self.command(moves=moves[i : i + 32])
                    if s["status"] not in ("finished", "triggered"):
                        break
                if s["mapId"] != mid or (s["x"], s["y"]) in targets:
                    break
            check(
                not goal.get("action") or goal["action"] == r["action"],
                "实际交互方式不匹配。",
            )
            if r["action"] not in ("touch", "bump"):
                s = await self.command(action="ok")
            started = any(
                t["seq"] > seq
                and t.get("event") == eid
                and t.get("map") == mid
                and t.get("page") == page
                and t.get("started")
                for t in s["trace"]
            )
            check(started, "未读到目标事件开始回执。")
            choices = list(
                goal.get("choices", [goal["choice"]] if "choice" in goal else [])
            )
            for _ in range(28):
                if s.get("canMove") and not s.get("eventRunning"):
                    break
                if s.get("window") and choices:
                    window = s["window"]
                    s = await self.command(
                        action="select",
                        window=window.get("name", ""),
                        index=choices.pop(0),
                    )
                elif s.get("messagePaused"):
                    s = await self.command(action="ok")
                else:
                    await asyncio.sleep(0.22)
                    s = self.state()
            check(
                s.get("canMove") and not s.get("eventRunning") and not choices,
                "未交回操作权。",
            )
            check(
                all(i in s["switches"] for i in goal.get("switchesOn", [])),
                "预期开关没有开启。",
            )
            check(
                variables_match(s, goal.get("expectedVariables", {})),
                "变量回执不匹配。",
            )
            check(
                "expectedGold" not in goal or goal["expectedGold"] == s["gold"],
                "金币回执不匹配。",
            )
            check(
                not goal.get("outcome") and not goal.get("expect"),
                "此断言需在编辑器中核实。",
            )
            results.append(
                dict(
                    mapId=mid,
                    eventId=eid,
                    page=page,
                    position=[s["mapId"], s["x"], s["y"]],
                    gold=s["gold"],
                    delta=s["gold"] - before,
                    variables=s["variables"],
                    switches=s["switches"],
                    pid=s.get("pid"),
                )
            )
        return results

    async def invoke(self, p, name, a):
        check(not p.demo, "请选择本机工程。")
        if name == "editor":
            home = install(p.version)
            exe = home / PROFILES[p.version][1]
            return dict(
                pid=subprocess.Popen(
                    [str(exe), str(p.marker)], cwd=home, env=clean_env()
                ).pid
            )
        if name == "rgss_playtest":
            from .native import rgss_test

            return await asyncio.to_thread(rgss_test, p, a.get("eventId", 0))
        if name == "live_start":
            return await self.start(p)
        if name in ("live_quest", "playtest_routes"):
            runs = []
            routes = a.get("routes", [a])
            check(
                1 <= len(routes) <= 8 and not a.get("expect") and not a.get("skills"),
                "请选择 1–8 条事件路线，战斗与演出需另行验证。",
            )
            for item in routes:
                check(
                    name != "playtest_routes"
                    or isinstance(item, dict)
                    and set(item) <= {"steps", "name"},
                    "请在 steps 中逐项指定预期值。",
                )
                check(
                    isinstance(item, dict) and 1 <= len(item.get("steps", [])) <= 16,
                    "需要 1–16 个实际交互。",
                )
                attempts = []
                runs.append(attempts)
                for _ in range(a.get("retries", 0) + 1):
                    try:
                        attempts.append(
                            dict(
                                steps=await self.quest(p, item["steps"]), verified=True
                            )
                        )
                        break
                    except (OSError, ValueError, KeyError, TypeError) as e:
                        attempts.append(
                            dict(verified=False, stop=str(e), state=self.state())
                        )
                    finally:
                        await self.close()
            ok = all(r[-1]["verified"] for r in runs)
            return dict(
                verified=ok, complete=ok, runs=runs, stop="" if ok else "有路线未通过。"
            )
        check(self.rev == p.rev and self.state(), "请重新启动试玩。")
        if name in ("live_cues", "live_state"):
            return self.state()
        return (
            await self.command(moves=a["moves"])
            if name == "live_walk"
            else await self.command(**a)
        )
